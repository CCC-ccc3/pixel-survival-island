package com.example.survival.dto;

import com.example.survival.entity.EndingUnlock;
import lombok.AllArgsConstructor;
import lombok.Getter;

import java.time.Instant;

@Getter
@AllArgsConstructor
public class EndingUnlockResponse {

    private final String endingId;
    private final Instant unlockedAt;
    /** true = 这次调用才首次解锁；false = 之前已经有记录（重复解锁是幂等的） */
    private final boolean firstUnlock;

    public static EndingUnlockResponse from(EndingUnlock record, boolean firstUnlock) {
        return new EndingUnlockResponse(record.getEndingId(), record.getUnlockedAt(), firstUnlock);
    }
}
