package com.example.survival.service;

import com.example.survival.dto.AuthResponse;
import com.example.survival.dto.LoginRequest;
import com.example.survival.dto.RegisterRequest;
import com.example.survival.entity.User;
import com.example.survival.exception.ApiException;
import com.example.survival.repository.UserRepository;
import com.example.survival.security.JwtService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    /** 用真的 BCrypt 校验摘要，不能用 mock：否则无法验证“存的是摘要而不是明文” */
    @Spy
    private PasswordEncoder encoder = new BCryptPasswordEncoder(4);

    @Mock
    private UserRepository userRepository;

    @Mock
    private JwtService jwtService;

    @InjectMocks
    private AuthService authService;

    @Test
    void 用户名重复注册应返回409() {
        when(userRepository.existsByUsername("naiva")).thenReturn(true);

        assertThatThrownBy(() -> authService.register(new RegisterRequest("naiva", "a@b.com", "123456")))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("用户名已被占用");
    }

    @Test
    void 注册应写入BCrypt摘要而不是明文() {
        when(userRepository.existsByUsername(anyString())).thenReturn(false);
        when(userRepository.existsByEmail(anyString())).thenReturn(false);
        when(jwtService.issue(any(), anyString())).thenReturn("token");

        authService.register(new RegisterRequest("naiva", "Naiva@Example.com", "123456"));

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        User saved = captor.getValue();
        assertThat(saved.getPasswordHash()).isNotEqualTo("123456");
        assertThat(encoder.matches("123456", saved.getPasswordHash())).isTrue();
        assertThat(saved.getEmail()).isEqualTo("naiva@example.com");
    }

    @Test
    void 密码错误应返回401且不区分提示() {
        User user = new User("naiva", "a@b.com", encoder.encode("right-pass"));
        when(userRepository.findByUsername("naiva")).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> authService.login(new LoginRequest("naiva", "wrong-pass")))
                .isInstanceOf(ApiException.class)
                .hasMessage("用户名或密码错误");
    }

    @Test
    void 邮箱登录可用() {
        User user = new User("naiva", "a@b.com", encoder.encode("123456"));
        user.setId(9L);
        when(userRepository.findByEmail("a@b.com")).thenReturn(Optional.of(user));
        when(jwtService.issue(9L, "naiva")).thenReturn("jwt-token");

        AuthResponse response = authService.login(new LoginRequest("a@b.com", "123456"));

        assertThat(response.getToken()).isEqualTo("jwt-token");
        assertThat(response.getUser().getUsername()).isEqualTo("naiva");
    }
}
