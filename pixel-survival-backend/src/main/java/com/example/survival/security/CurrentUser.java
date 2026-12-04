package com.example.survival.security;

import com.example.survival.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/**
 * 统一从 SecurityContext 取当前登录用户 id。
 * 所有受保护接口的用户身份只信任 JWT，不读请求体里的 userId。
 */
public final class CurrentUser {

    private CurrentUser() {
    }

    public static Long id() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof Long)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "未登录或登录已过期");
        }
        return (Long) authentication.getPrincipal();
    }
}
