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

@Service
@RequiredArgsConstructor
public class SaveService {

    private final SaveGameRepository saveGameRepository;

    @Transactional(readOnly = true)
    public SaveResponse getCurrent(Long userId) {
        return saveGameRepository.findByUserId(userId)
                .map(SaveResponse::from)
                .orElseThrow(() -> ApiException.notFound("暂无存档"));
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
        save.touch(request.stateJson(), request.day(), request.phase(), normalizeRoute(request.route()));
        try {
            return SaveResponse.from(saveGameRepository.save(save));
        } catch (DataIntegrityViolationException ex) {
            // 并发首次保存撞上 UNIQUE(user_id)：回读并覆盖
            SaveGame existing = saveGameRepository.findByUserId(userId)
                    .orElseThrow(() -> ApiException.conflict("存档写入冲突，请重新保存"));
            existing.touch(request.stateJson(), request.day(), request.phase(), normalizeRoute(request.route()));
            return SaveResponse.from(saveGameRepository.save(existing));
        }
    }

    @Transactional
    public void delete(Long userId) {
        saveGameRepository.findByUserId(userId).ifPresent(saveGameRepository::delete);
    }

    private String normalizeRoute(String route) {
        return (route == null || route.isBlank()) ? null : route;
    }
}
