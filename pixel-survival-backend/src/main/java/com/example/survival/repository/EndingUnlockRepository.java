package com.example.survival.repository;

import com.example.survival.entity.EndingUnlock;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface EndingUnlockRepository extends JpaRepository<EndingUnlock, Long> {

    /** 按解锁时间正序，前端可以直接顺序渲染；同一毫秒内用 id 兜底保证稳定 */
    List<EndingUnlock> findByUserIdOrderByUnlockedAtAscIdAsc(Long userId);

    Optional<EndingUnlock> findByUserIdAndEndingId(Long userId, String endingId);
}
