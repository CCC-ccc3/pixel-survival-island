package com.example.survival.service;

import com.example.survival.dto.SaveRequest;
import com.example.survival.entity.SaveGame;
import com.example.survival.exception.ApiException;
import com.example.survival.repository.SaveGameRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SaveServiceTest {

    @Mock
    private SaveGameRepository repository;

    @InjectMocks
    private SaveService saveService;

    @Test
    void 首次保存应插入新记录且绑定当前用户() {
        when(repository.findByUserId(7L)).thenReturn(Optional.empty());
        when(repository.save(any(SaveGame.class))).thenAnswer(inv -> inv.getArgument(0));

        var response = saveService.save(7L, new SaveRequest(1, "day", null, "{\"day\":1}"));

        ArgumentCaptor<SaveGame> captor = ArgumentCaptor.forClass(SaveGame.class);
        verify(repository).save(captor.capture());
        assertThat(captor.getValue().getUserId()).isEqualTo(7L);
        assertThat(captor.getValue().getDay()).isEqualTo(1);
        assertThat(captor.getValue().getRoute()).isNull();
        assertThat(response.stateJson()).isEqualTo("{\"day\":1}");
    }

    @Test
    void 已存在存档时应覆盖而不是新增() {
        SaveGame existing = new SaveGame();
        existing.setId(3L);
        existing.setUserId(7L);
        existing.setDay(2);
        existing.setPhase("night");
        existing.setStateJson("{\"day\":2}");

        when(repository.findByUserId(7L)).thenReturn(Optional.of(existing));
        when(repository.save(any(SaveGame.class))).thenAnswer(inv -> inv.getArgument(0));

        var response = saveService.save(7L, new SaveRequest(3, "day", "signal", "{\"day\":3}"));

        assertThat(response.id()).isEqualTo(3L);
        assertThat(response.day()).isEqualTo(3);
        assertThat(response.route()).isEqualTo("signal");
    }

    @Test
    void 无存档时读取应返回404() {
        when(repository.findByUserId(7L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> saveService.getCurrent(7L))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("暂无存档");
    }

    @Test
    void 空字符串路线应存为null() {
        when(repository.findByUserId(7L)).thenReturn(Optional.empty());
        when(repository.save(any(SaveGame.class))).thenAnswer(inv -> inv.getArgument(0));

        var response = saveService.save(7L, new SaveRequest(1, "day", " ", "{}"));

        assertThat(response.route()).isNull();
        verify(repository).findByUserId(7L);
        verify(repository, never()).deleteByUserId(any());
    }
}
