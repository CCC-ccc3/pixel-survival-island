package com.example.survival.service;

import com.example.survival.dto.AuthResponse;
import com.example.survival.dto.LoginRequest;
import com.example.survival.dto.RegisterRequest;
import com.example.survival.dto.ResetPasswordRequest;
import com.example.survival.dto.UserResponse;
import com.example.survival.entity.User;
import com.example.survival.exception.ApiException;
import com.example.survival.repository.UserRepository;
import com.example.survival.security.JwtService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String username = request.getUsername().trim();
        String email = request.getEmail().trim().toLowerCase();

        if (userRepository.existsByUsername(username)) {
            throw ApiException.conflict("用户名已被占用");
        }
        if (userRepository.existsByEmail(email)) {
            throw ApiException.conflict("邮箱已被注册");
        }

        User user = new User(username, email, passwordEncoder.encode(request.getPassword()));
        userRepository.save(user);
        return new AuthResponse(jwtService.issue(user.getId(), user.getUsername()), UserResponse.from(user));
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest request) {
        String key = request.getUsername().trim();
        Optional<User> found = key.contains("@")
                ? userRepository.findByEmail(key.toLowerCase())
                : userRepository.findByUsername(key);
        User user = found.isPresent()
                ? found.get()
                : userRepository.findByEmail(key.toLowerCase()).orElse(null);

        // 统一提示，避免通过错误文案枚举已注册用户
        if (user == null || !passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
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

    /**
     * 忘记密码：用户名 + 注册邮箱核对通过后直接改密码。
     * 用户名不存在与邮箱不匹配返回同一句提示，避免被用来枚举账号。
     */
    @Transactional
    public void resetPassword(ResetPasswordRequest request) {
        String username = request.getUsername().trim();
        String email = request.getEmail().trim().toLowerCase();

        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> ApiException.unauthorized("用户名与注册邮箱不匹配"));
        if (!user.getEmail().equalsIgnoreCase(email)) {
            throw ApiException.unauthorized("用户名与注册邮箱不匹配");
        }

        user.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(user);
    }
}
