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

import java.util.Optional;

@Service
@RequiredArgsConstructor
public class SaveService {

    private final SaveGameRepository saveGameRepository;

    /**
     * 无存档返回 empty：HTTP 层用 204 表示，避免新账号一进菜单就在浏览器控制台留一条 404。
     */
    @Transactional(readOnly = true)
    public Optional<SaveResponse> getCurrent(Long userId) {
        return saveGameRepository.findByUserId(userId).map(SaveResponse::from);
    }

    /**
     * 每个用户一条记录：存在则覆盖，不存在则插入。
     * userId 由 JWT 提供，请求体中的任何身份字段都被忽略。
     */
    @Transactional
    public SaveResponse save(Long userId, SaveRequest request) {
        SaveGame save = saveGameRepository.findByUserId(userId).orElse(null);
        if (save == null) {
            save = new SaveGame();
            save.setUserId(userId);
        }
        save.touch(request.getStateJson(), request.getDay(), request.getPhase(), normalizeRoute(request.getRoute()));
        try {
            return SaveResponse.from(saveGameRepository.save(save));
        } catch (DataIntegrityViolationException ex) {
            // 并发首次保存撞上 UNIQUE(user_id)：回读并覆盖
            SaveGame existing = saveGameRepository.findByUserId(userId)
                    .orElseThrow(() -> ApiException.conflict("存档写入冲突，请重新保存"));
            existing.touch(request.getStateJson(), request.getDay(), request.getPhase(), normalizeRoute(request.getRoute()));
            return SaveResponse.from(saveGameRepository.save(existing));
        }
    }

    @Transactional
    public void delete(Long userId) {
        saveGameRepository.findByUserId(userId).ifPresent(saveGameRepository::delete);
    }

    private String normalizeRoute(String route) {
        if (route == null) {
            return null;
        }
        String trimmed = route.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
