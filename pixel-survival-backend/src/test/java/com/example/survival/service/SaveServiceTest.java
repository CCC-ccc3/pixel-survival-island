package com.example.survival.service;

import com.example.survival.dto.SaveRequest;
import com.example.survival.dto.SaveResponse;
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
    void 首次保存应插入新记录且绑定当前用户与槽位() {
        when(repository.findByUserIdAndSlot(7L, 2)).thenReturn(Optional.empty());
        when(repository.saveAndFlush(any(SaveGame.class))).thenAnswer(inv -> inv.getArgument(0));

        SaveResponse response = saveService.save(7L, 2, new SaveRequest(1, "day", null, "{\"day\":1}"));

        ArgumentCaptor<SaveGame> captor = ArgumentCaptor.forClass(SaveGame.class);
        verify(repository).saveAndFlush(captor.capture());
        assertThat(captor.getValue().getUserId()).isEqualTo(7L);
        assertThat(captor.getValue().getSlot()).isEqualTo(2);
        assertThat(captor.getValue().getDay()).isEqualTo(1);
        assertThat(captor.getValue().getRoute()).isNull();
        assertThat(response.getStateJson()).isEqualTo("{\"day\":1}");
    }

    @Test
    void 同槽位已存在时应覆盖而不是新增() {
        SaveGame existing = new SaveGame();
        existing.setId(3L);
        existing.setUserId(7L);
        existing.setSlot(1);
        existing.setDay(2);
        existing.setPhase("night");
        existing.setStateJson("{\"day\":2}");

        when(repository.findByUserIdAndSlot(7L, 1)).thenReturn(Optional.of(existing));
        when(repository.saveAndFlush(any(SaveGame.class))).thenAnswer(inv -> inv.getArgument(0));

        SaveResponse response = saveService.save(7L, 1, new SaveRequest(3, "day", "signal", "{\"day\":3}"));

        assertThat(response.getId()).isEqualTo(3L);
        assertThat(response.getDay()).isEqualTo(3);
        assertThat(response.getRoute()).isEqualTo("signal");
    }

    @Test
    void 无存档时读取应返回空结果() {
        when(repository.findByUserIdAndSlot(7L, 1)).thenReturn(Optional.empty());

        assertThat(saveService.getCurrent(7L)).isEmpty();
    }

    @Test
    void 空字符串路线应存为null() {
        when(repository.findByUserIdAndSlot(7L, 1)).thenReturn(Optional.empty());
        when(repository.saveAndFlush(any(SaveGame.class))).thenAnswer(inv -> inv.getArgument(0));

        SaveResponse response = saveService.save(7L, 1, new SaveRequest(1, "day", " ", "{}"));

        assertThat(response.getRoute()).isNull();
        verify(repository).findByUserIdAndSlot(7L, 1);
        verify(repository, never()).deleteByUserId(any());
    }

    @Test
    void 槽位越界直接拒绝() {
        assertThatThrownBy(() -> saveService.get(7L, 4)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> saveService.save(7L, 0, new SaveRequest(1, "day", null, "{}")))
                .isInstanceOf(ApiException.class);
    }
}
