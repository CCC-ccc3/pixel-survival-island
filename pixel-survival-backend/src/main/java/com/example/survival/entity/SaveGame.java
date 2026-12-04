package com.example.survival.entity;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import javax.persistence.Column;
import javax.persistence.Entity;
import javax.persistence.GeneratedValue;
import javax.persistence.GenerationType;
import javax.persistence.Id;
import javax.persistence.Table;
import java.time.Instant;

/**
 * 存档表 saves。
 * user_id 唯一：每个用户只有一条“当前存档”，重复保存直接覆盖。
 * state_json 原样保存前端 GameState，后端不解析业务字段。
 */
@Entity
@Table(name = "saves")
@Getter
@Setter
@NoArgsConstructor
public class SaveGame {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false, unique = true)
    private Long userId;

    @Column(name = "state_json", nullable = false, columnDefinition = "TEXT")
    private String stateJson;

    @Column(name = "cur_day", nullable = false)
    private Integer day;

    @Column(nullable = false, length = 10)
    private String phase;

    @Column(length = 10)
    private String route;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public void touch(String stateJson, Integer day, String phase, String route) {
        this.stateJson = stateJson;
        this.day = day;
        this.phase = phase;
        this.route = route;
        this.updatedAt = Instant.now();
    }
}
