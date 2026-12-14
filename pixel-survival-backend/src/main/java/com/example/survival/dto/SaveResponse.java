package com.example.survival.dto;

import com.example.survival.entity.SaveGame;
import lombok.AllArgsConstructor;
import lombok.Getter;

import java.time.Instant;

@Getter
@AllArgsConstructor
public class SaveResponse {

    private final Long id;
    /**
     * 槽位 1–3。
     * 契约（api.md 2.1 / GET /api/saves）要求列表里每项都带 slot，
     * 主菜单靠它把服务端存档对到 1/2/3 号槽；漏掉的话三个槽位会被全部认成 1 号槽。
     */
    private final Integer slot;
    private final Integer day;
    private final String phase;
    private final String route;
    private final String stateJson;
    private final Instant updatedAt;

    public static SaveResponse from(SaveGame save) {
        return new SaveResponse(save.getId(), save.getSlot(), save.getDay(), save.getPhase(),
                save.getRoute(), save.getStateJson(), save.getUpdatedAt());
    }
}
