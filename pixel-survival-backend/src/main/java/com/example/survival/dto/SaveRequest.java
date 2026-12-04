package com.example.survival.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record SaveRequest(
        @NotNull(message = "day 不能为空")
        @Min(value = 1, message = "day 范围为 1–5")
        @Max(value = 5, message = "day 范围为 1–5")
        Integer day,

        @NotBlank(message = "phase 不能为空")
        @Pattern(regexp = "^(day|night|ending)$", message = "phase 只能是 day / night / ending")
        String phase,

        @Pattern(regexp = "^(signal|raft)?$", message = "route 只能是 signal / raft 或空")
        String route,

        @NotBlank(message = "stateJson 不能为空")
        @Size(max = 65535, message = "stateJson 超出 64KB 限制")
        String stateJson
) {
}
