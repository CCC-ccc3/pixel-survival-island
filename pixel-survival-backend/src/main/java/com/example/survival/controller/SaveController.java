package com.example.survival.controller;

import com.example.survival.dto.SaveRequest;
import com.example.survival.dto.SaveResponse;
import com.example.survival.security.CurrentUser;
import com.example.survival.service.SaveService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import javax.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/saves")
@RequiredArgsConstructor
@Tag(name = "存档", description = "三个存档槽：读取概览、按槽读写、删除；/current 等价于 1 号槽")
public class SaveController {

    private final SaveService saveService;

    @GetMapping
    @Operation(summary = "读取三个槽位的概览", description = "只返回有存档的槽位，前端按 slot 自己补空位")
    public List<SaveResponse> list() {
        return saveService.list(CurrentUser.id());
    }

    @GetMapping("/{slot}")
    @Operation(summary = "读取指定槽位", description = "无存档返回 204（空响应），前端据此置灰“继续游戏”")
    public ResponseEntity<SaveResponse> get(@PathVariable Integer slot) {
        return saveService.get(CurrentUser.id(), slot)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PostMapping("/{slot}")
    @Operation(summary = "保存或覆盖指定槽位", description = "user_id 取自 JWT，禁止写入他人存档")
    public SaveResponse save(@PathVariable Integer slot, @Valid @RequestBody SaveRequest request) {
        return saveService.save(CurrentUser.id(), slot, request);
    }

    @DeleteMapping("/{slot}")
    @Operation(summary = "删除指定槽位")
    public ResponseEntity<Void> delete(@PathVariable Integer slot) {
        saveService.delete(CurrentUser.id(), slot);
        return ResponseEntity.noContent().build();
    }

    /* ---------------- 兼容：1 号槽的旧路径 ---------------- */

    @GetMapping("/current")
    @Operation(summary = "读取当前存档（1 号槽）", description = "兼容旧前端；等价于 GET /api/saves/1")
    public ResponseEntity<SaveResponse> current() {
        return get(1);
    }

    @PostMapping("/current")
    @Operation(summary = "保存到 1 号槽", description = "兼容旧前端；等价于 POST /api/saves/1")
    public SaveResponse saveCurrent(@Valid @RequestBody SaveRequest request) {
        return saveService.saveCurrent(CurrentUser.id(), request);
    }

    @DeleteMapping("/current")
    @Operation(summary = "删除 1 号槽", description = "兼容旧前端；等价于 DELETE /api/saves/1")
    public ResponseEntity<Void> deleteCurrent() {
        saveService.deleteCurrent(CurrentUser.id());
        return ResponseEntity.noContent().build();
    }
}
