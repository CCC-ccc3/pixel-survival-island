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
import javax.persistence.UniqueConstraint;
import java.time.Instant;

/**
 * 存档表 saves。
 * (user_id, slot) 唯一：每个账号最多三条存档（1–3 号槽），同槽重复保存直接覆盖。
 * state_json 原样保存前端 GameState，后端不解析业务字段。
 */
@Entity
@Table(name = "saves",
        uniqueConstraints = @UniqueConstraint(name = "uk_saves_user_slot",
                columnNames = {"user_id", "slot_no"}))
@Getter
@Setter
@NoArgsConstructor
public class SaveGame {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    /**
     * 槽位 1–3。
     *
     * columnDefinition 里的 default 1 不只是好看：单槽存档升级到三槽时，
     * Hibernate 会给已有表执行 "add column slot_no int not null"，
     * 表里只要有一行旧存档，这条 DDL 就会直接失败（H2 / MySQL 都是），
     * 之后所有存档查询都报 "Column slot_no not found"。带默认值才能平滑补列。
     */
    @Column(name = "slot_no", nullable = false, columnDefinition = "int not null default 1")
    private Integer slot = 1;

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
