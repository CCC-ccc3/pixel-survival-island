package com.example.survival.dto;

import com.example.survival.entity.SaveGame;

import java.time.Instant;

public record SaveResponse(
        Long id,
        Integer day,
        String phase,
        String route,
        String stateJson,
        Instant updatedAt
) {

    public static SaveResponse from(SaveGame save) {
        return new SaveResponse(save.getId(), save.getDay(), save.getPhase(),
                save.getRoute(), save.getStateJson(), save.getUpdatedAt());
    }
}
