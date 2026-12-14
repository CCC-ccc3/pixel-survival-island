package com.example.survival.controller;

import com.example.survival.dto.AuthResponse;
import com.example.survival.dto.LoginRequest;
import com.example.survival.dto.RegisterRequest;
import com.example.survival.dto.ResetPasswordRequest;
import com.example.survival.dto.UserResponse;
import com.example.survival.security.CurrentUser;
import com.example.survival.service.AuthService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import javax.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
@Tag(name = "认证", description = "注册、登录、当前用户、退出")
public class AuthController {

    private final AuthService authService;

    @PostMapping("/register")
    @Operation(summary = "注册", description = "注册成功直接返回 JWT，响应不含 passwordHash")
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(authService.register(request));
    }

    @PostMapping("/login")
    @Operation(summary = "登录", description = "username 处可填用户名或邮箱")
    public AuthResponse login(@Valid @RequestBody LoginRequest request) {
        return authService.login(request);
    }

    @GetMapping("/me")
    @Operation(summary = "当前用户", description = "需 Authorization: Bearer <token>")
    public UserResponse me() {
        return authService.me(CurrentUser.id());
    }

    @PostMapping("/logout")
    @Operation(summary = "退出", description = "JWT 无状态，服务端只做校验，前端负责清除本地 token")
    public ResponseEntity<Void> logout() {
        CurrentUser.id();
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/reset-password")
    @Operation(summary = "重置密码", description = "忘记密码：用户名 + 注册邮箱核对通过后改密码，返回 204，前端回到登录")
    public ResponseEntity<Void> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        authService.resetPassword(request);
        return ResponseEntity.noContent().build();
    }
}
