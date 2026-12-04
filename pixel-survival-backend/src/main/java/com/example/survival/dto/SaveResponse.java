package com.example.survival.dto;

import com.example.survival.entity.SaveGame;
import lombok.AllArgsConstructor;
import lombok.Getter;

import java.time.Instant;

@Getter
@AllArgsConstructor
public class SaveResponse {

    private final Long id;
    private final Integer day;
    private final String phase;
    private final String route;
    private final String stateJson;
    private final Instant updatedAt;

    public static SaveResponse from(SaveGame save) {
        return new SaveResponse(save.getId(), save.getDay(), save.getPhase(),
                save.getRoute(), save.getStateJson(), save.getUpdatedAt());
    }
}
