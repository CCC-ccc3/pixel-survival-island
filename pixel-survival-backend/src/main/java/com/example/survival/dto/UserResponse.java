package com.example.survival.dto;

import com.example.survival.entity.User;

import java.time.Instant;

/**
 * 对外用户视图：绝不含 passwordHash。
 */
public record UserResponse(Long id, String username, String email, Instant createdAt) {

    public static UserResponse from(User user) {
        return new UserResponse(user.getId(), user.getUsername(), user.getEmail(), user.getCreatedAt());
    }
}
