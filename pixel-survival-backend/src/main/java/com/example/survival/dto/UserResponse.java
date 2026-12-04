package com.example.survival.dto;

import com.example.survival.entity.User;
import lombok.AllArgsConstructor;
import lombok.Getter;

import java.time.Instant;

/**
 * 对外用户视图：绝不含 passwordHash。
 */
@Getter
@AllArgsConstructor
public class UserResponse {

    private final Long id;
    private final String username;
    private final String email;
    private final Instant createdAt;

    public static UserResponse from(User user) {
        return new UserResponse(user.getId(), user.getUsername(), user.getEmail(), user.getCreatedAt());
    }
}
