package com.example.survival.controller;

import com.example.survival.dto.EndingCollectionResponse;
import com.example.survival.dto.EndingUnlockRequest;
import com.example.survival.dto.EndingUnlockResponse;
import com.example.survival.security.CurrentUser;
import com.example.survival.service.EndingService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import javax.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/endings")
@RequiredArgsConstructor
@Tag(name = "结局收录", description = "当前账号已解锁的结局：读取列表、解锁一条（幂等）")
public class EndingController {

    private final EndingService endingService;

    @GetMapping
    @Operation(summary = "读取结局收录", description = "返回当前账号已解锁的结局 id 与解锁时间，按解锁时间正序")
    public EndingCollectionResponse list() {
        return endingService.list(CurrentUser.id());
    }

    @PostMapping
    @Operation(summary = "解锁一个结局", description = "重复解锁是幂等的：返回 firstUnlock=false，不会产生第二条记录")
    public EndingUnlockResponse unlock(@Valid @RequestBody EndingUnlockRequest request) {
        return endingService.unlock(CurrentUser.id(), request.getEndingId());
    }
}
