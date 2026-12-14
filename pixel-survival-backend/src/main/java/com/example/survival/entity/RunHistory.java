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
 * 对局历史 run_history：每打完一局记一条，用于「结局时间线」。
 *
 * 和 ending_unlocks 的区别：收录表按（user, ending）去重，只关心「解锁过没有」；
 * 这里保留每一次的具体情况（第几天、活下来几个、难度、路线），可以有重复的结局 id。
 */
@Entity
@Table(name = "run_history")
@Getter
@Setter
@NoArgsConstructor
public class RunHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "slot_no", nullable = false)
    private Integer slot = 1;

    @Column(name = "ending_id", nullable = false, length = 32)
    private String endingId;

    @Column(name = "cur_day", nullable = false)
    private Integer day;

    @Column(name = "alive_count", nullable = false)
    private Integer alive;

    @Column(nullable = false, length = 10)
    private String difficulty;

    @Column(length = 10)
    private String route;

    @Column(name = "finished_at", nullable = false)
    private Instant finishedAt = Instant.now();
}
