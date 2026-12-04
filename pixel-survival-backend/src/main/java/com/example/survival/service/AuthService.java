package com.example.survival.service;

import com.example.survival.dto.AuthResponse;
import com.example.survival.dto.LoginRequest;
import com.example.survival.dto.RegisterRequest;
import com.example.survival.dto.UserResponse;
import com.example.survival.entity.User;
import com.example.survival.exception.ApiException;
import com.example.survival.repository.UserRepository;
import com.example.survival.security.JwtService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String username = request.username().trim();
        String email = request.email().trim().toLowerCase();

        if (userRepository.existsByUsername(username)) {
            throw ApiException.conflict("用户名已被占用");
        }
        if (userRepository.existsByEmail(email)) {
            throw ApiException.conflict("邮箱已被注册");
        }

        User user = new User(username, email, passwordEncoder.encode(request.password()));
        userRepository.save(user);
        return new AuthResponse(jwtService.issue(user.getId(), user.getUsername()), UserResponse.from(user));
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest request) {
        String key = request.username().trim();
        User user = (key.contains("@")
                ? userRepository.findByEmail(key.toLowerCase())
                : userRepository.findByUsername(key))
                .orElseGet(() -> userRepository.findByEmail(key.toLowerCase()).orElse(null));

        // 统一提示，避免通过错误文案枚举已注册用户
        if (user == null || !passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw ApiException.unauthorized("用户名或密码错误");
        }
        return new AuthResponse(jwtService.issue(user.getId(), user.getUsername()), UserResponse.from(user));
    }

    @Transactional(readOnly = true)
    public UserResponse me(Long userId) {
        return userRepository.findById(userId)
                .map(UserResponse::from)
                .orElseThrow(() -> ApiException.unauthorized("登录状态已失效，请重新登录"));
    }
}
