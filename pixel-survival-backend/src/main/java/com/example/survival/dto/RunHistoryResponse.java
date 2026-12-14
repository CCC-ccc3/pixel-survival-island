package com.example.survival.dto;

import com.example.survival.entity.RunHistory;
import lombok.AllArgsConstructor;
import lombok.Getter;

import java.time.Instant;

@Getter
@AllArgsConstructor
public class RunHistoryResponse {

    private final Long id;
    private final String endingId;
    private final Integer day;
    private final Integer alive;
    private final String difficulty;
    private final String route;
    private final Integer slot;
    private final Instant finishedAt;

    public static RunHistoryResponse from(RunHistory record) {
        return new RunHistoryResponse(record.getId(), record.getEndingId(), record.getDay(),
                record.getAlive(), record.getDifficulty(), record.getRoute(), record.getSlot(),
                record.getFinishedAt());
    }
}
