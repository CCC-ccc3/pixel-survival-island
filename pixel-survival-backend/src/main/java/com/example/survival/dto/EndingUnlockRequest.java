package com.example.survival.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import javax.validation.constraints.NotBlank;
import javax.validation.constraints.Pattern;
import javax.validation.constraints.Size;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class EndingUnlockRequest {

    @NotBlank(message = "endingId 不能为空")
    @Size(max = 32, message = "endingId 最长 32 个字符")
    // 空串交给 @NotBlank 报「不能为空」；若这里也拒绝空串，两条约束同时命中，
    // 返回哪条消息取决于校验器顺序（实测会拿到「只允许…」，与接口约定不符）。
    @Pattern(regexp = "^$|^[a-z0-9_]+$", message = "endingId 只允许小写字母、数字与下划线")
    private String endingId;
}
