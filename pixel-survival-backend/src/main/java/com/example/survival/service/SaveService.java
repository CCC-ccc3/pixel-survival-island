package com.example.survival.service;

import com.example.survival.dto.SaveRequest;
import com.example.survival.dto.SaveResponse;
import com.example.survival.entity.SaveGame;
import com.example.survival.exception.ApiException;
import com.example.survival.repository.SaveGameRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class SaveService {

    /** 槽位数量：1–3 */
    public static final int SLOT_COUNT = 3;

    private final SaveGameRepository saveGameRepository;

    /**
     * 无存档返回 empty：HTTP 层用 204 表示，避免新账号一进菜单就在浏览器控制台留一条 404。
     */
    @Transactional(readOnly = true)
    public Optional<SaveResponse> getCurrent(Long userId) {
        return get(userId, 1);
    }

    @Transactional(readOnly = true)
    public Optional<SaveResponse> get(Long userId, Integer slot) {
        return saveGameRepository.findByUserIdAndSlot(userId, checkSlot(slot)).map(SaveResponse::from);
    }

    /** 三个槽位的概览：没有存档的槽位不返回，前端自己补空位 */
    @Transactional(readOnly = true)
    public List<SaveResponse> list(Long userId) {
        return saveGameRepository.findByUserIdOrderBySlotAsc(userId).stream()
                .sorted(Comparator.comparing(SaveGame::getSlot))
                .map(SaveResponse::from)
                .collect(Collectors.toList());
    }

    @Transactional
    public SaveResponse saveCurrent(Long userId, SaveRequest request) {
        return save(userId, 1, request);
    }

    /**
     * 每个槽位一条记录：存在则覆盖，不存在则插入。
     * userId 由 JWT 提供，请求体中的任何身份字段都被忽略。
     */
    @Transactional
    public SaveResponse save(Long userId, Integer slot, SaveRequest request) {
        Integer target = checkSlot(slot);
        SaveGame save = saveGameRepository.findByUserIdAndSlot(userId, target).orElse(null);
        if (save == null) {
            save = new SaveGame();
            save.setUserId(userId);
            save.setSlot(target);
        }
        save.touch(request.getStateJson(), request.getDay(), request.getPhase(), normalizeRoute(request.getRoute()));
        try {
            // 必须 saveAndFlush：save() 只是把 INSERT 排队，真正执行在事务提交时，
            // 那时方法已经返回，下面的 catch 永远接不到唯一键冲突，接口会直接 500。
            return SaveResponse.from(saveGameRepository.saveAndFlush(save));
        } catch (DataIntegrityViolationException ex) {
            // 并发首次保存撞上 UNIQUE(user_id, slot_no)：回读并覆盖
            SaveGame existing = saveGameRepository.findByUserIdAndSlot(userId, target)
                    .orElseThrow(() -> ApiException.conflict("存档写入冲突，请重新保存"));
            existing.touch(request.getStateJson(), request.getDay(), request.getPhase(), normalizeRoute(request.getRoute()));
            return SaveResponse.from(saveGameRepository.saveAndFlush(existing));
        }
    }

    @Transactional
    public void deleteCurrent(Long userId) {
        delete(userId, 1);
    }

    @Transactional
    public void delete(Long userId, Integer slot) {
        saveGameRepository.findByUserIdAndSlot(userId, checkSlot(slot))
                .ifPresent(saveGameRepository::delete);
    }

    private Integer checkSlot(Integer slot) {
        int value = slot == null ? 1 : slot;
        if (value < 1 || value > SLOT_COUNT) {
            throw ApiException.badRequest("槽位只能是 1–" + SLOT_COUNT);
        }
        return value;
    }

    private String normalizeRoute(String route) {
        if (route == null) {
            return null;
        }
        String trimmed = route.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
