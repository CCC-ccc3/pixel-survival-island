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
 * 结局收录表 ending_unlocks。
 * (user_id, ending_id) 唯一：同一账号同一个结局只会有一条记录，重复解锁直接返回已有记录。
 * ending_id 的取值由前端剧本定义，后端只校验格式、不维护枚举，避免剧本加结局时改后端。
 */
@Entity
@Table(name = "ending_unlocks",
        uniqueConstraints = @UniqueConstraint(name = "uk_ending_unlocks_user_ending",
                columnNames = {"user_id", "ending_id"}))
@Getter
@Setter
@NoArgsConstructor
public class EndingUnlock {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "ending_id", nullable = false, length = 32)
    private String endingId;

    @Column(name = "unlocked_at", nullable = false)
    private Instant unlockedAt = Instant.now();

    public EndingUnlock(Long userId, String endingId) {
        this.userId = userId;
        this.endingId = endingId;
        this.unlockedAt = Instant.now();
    }
}
