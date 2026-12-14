package com.example.survival.service;

import com.example.survival.dto.EndingCollectionResponse;
import com.example.survival.dto.EndingUnlockResponse;
import com.example.survival.dto.RunHistoryRequest;
import com.example.survival.dto.RunHistoryResponse;
import com.example.survival.entity.EndingUnlock;
import com.example.survival.entity.RunHistory;
import com.example.survival.exception.ApiException;
import com.example.survival.repository.EndingUnlockRepository;
import com.example.survival.repository.RunHistoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class EndingService {

    private final EndingUnlockRepository endingUnlockRepository;
    private final RunHistoryRepository runHistoryRepository;

    @Transactional(readOnly = true)
    public EndingCollectionResponse list(Long userId) {
        List<EndingUnlockResponse> items = new ArrayList<>();
        for (EndingUnlock record : endingUnlockRepository.findByUserIdOrderByUnlockedAtAscIdAsc(userId)) {
            items.add(EndingUnlockResponse.from(record, false));
        }
        return new EndingCollectionResponse(items);
    }

    /**
     * 幂等解锁：已存在直接返回旧记录，不报错。
     * 这里刻意不加 @Transactional —— 并发下唯一键冲突会抛 DataIntegrityViolationException，
     * 在同一个事务里捕获它会让事务被标成 rollback-only，提交时变成 UnexpectedRollbackException；
     * 不在方法上开事务，插入和回读各自用仓库自己的事务，捕获后重查就能干净地返回已有记录。
     */
    public EndingUnlockResponse unlock(Long userId, String endingId) {
        String id = endingId == null ? "" : endingId.trim();
        if (id.isEmpty()) {
            throw ApiException.badRequest("endingId 不能为空");
        }
        Optional<EndingUnlock> existing = endingUnlockRepository.findByUserIdAndEndingId(userId, id);
        if (existing.isPresent()) {
            return EndingUnlockResponse.from(existing.get(), false);
        }
        try {
            return EndingUnlockResponse.from(endingUnlockRepository.saveAndFlush(new EndingUnlock(userId, id)), true);
        } catch (DataIntegrityViolationException ex) {
            EndingUnlock record = endingUnlockRepository.findByUserIdAndEndingId(userId, id)
                    .orElseThrow(() -> ApiException.conflict("结局收录写入冲突，请重试"));
            return EndingUnlockResponse.from(record, false);
        }
    }

    /** 记一条对局历史（结局时间线）：每局一条，允许重复结局 */
    @Transactional
    public RunHistoryResponse record(Long userId, RunHistoryRequest request) {
        RunHistory record = new RunHistory();
        record.setUserId(userId);
        record.setSlot(request.getSlot() == null ? 1 : request.getSlot());
        record.setEndingId(request.getEndingId().trim());
        record.setDay(request.getDay());
        record.setAlive(request.getAlive());
        record.setDifficulty(request.getDifficulty());
        String route = request.getRoute();
        record.setRoute(route == null || route.trim().isEmpty() ? null : route.trim());
        return RunHistoryResponse.from(runHistoryRepository.save(record));
    }

    /** 最近 30 局，新的在前 */
    @Transactional(readOnly = true)
    public List<RunHistoryResponse> history(Long userId) {
        return runHistoryRepository.findTop30ByUserIdOrderByFinishedAtDescIdDesc(userId).stream()
                .map(RunHistoryResponse::from)
                .collect(Collectors.toList());
    }
}
