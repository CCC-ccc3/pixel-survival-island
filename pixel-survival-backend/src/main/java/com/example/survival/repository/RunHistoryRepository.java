package com.example.survival.repository;

import com.example.survival.entity.RunHistory;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface RunHistoryRepository extends JpaRepository<RunHistory, Long> {

    /** 最近的在前；同一毫秒内用 id 兜底保证稳定 */
    List<RunHistory> findTop30ByUserIdOrderByFinishedAtDescIdDesc(Long userId);

    void deleteByUserId(Long userId);
}
