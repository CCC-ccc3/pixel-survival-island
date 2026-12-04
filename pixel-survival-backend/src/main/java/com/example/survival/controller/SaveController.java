package com.example.survival.controller;

import com.example.survival.dto.SaveRequest;
import com.example.survival.dto.SaveResponse;
import com.example.survival.security.CurrentUser;
import com.example.survival.service.SaveService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import javax.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/saves")
@RequiredArgsConstructor
@Tag(name = "存档", description = "当前用户的唯一存档：读取、保存（覆盖）、删除")
public class SaveController {

    private final SaveService saveService;

    @GetMapping("/current")
    @Operation(summary = "读取当前存档", description = "无存档返回 204（空响应），前端据此置灰“继续游戏”")
    public ResponseEntity<SaveResponse> current() {
        return saveService.getCurrent(CurrentUser.id())
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PostMapping("/current")
    @Operation(summary = "保存或覆盖存档", description = "user_id 取自 JWT，禁止写入他人存档")
    public SaveResponse save(@Valid @RequestBody SaveRequest request) {
        return saveService.save(CurrentUser.id(), request);
    }

    @DeleteMapping("/current")
    @Operation(summary = "删除存档（扩展）")
    public ResponseEntity<Void> delete() {
        saveService.delete(CurrentUser.id());
        return ResponseEntity.noContent().build();
    }
}
