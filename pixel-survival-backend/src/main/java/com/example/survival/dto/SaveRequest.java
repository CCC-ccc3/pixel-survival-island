package com.example.survival.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import javax.validation.constraints.Max;
import javax.validation.constraints.Min;
import javax.validation.constraints.NotBlank;
import javax.validation.constraints.NotNull;
import javax.validation.constraints.Pattern;
import javax.validation.constraints.Size;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class SaveRequest {

    /** 剧本 10 天：第 10 夜结算后 day 会进位到 11 再立刻判定结局，所以上限取 11 */
    @NotNull(message = "day 不能为空")
    @Min(value = 1, message = "day 范围为 1–11")
    @Max(value = 11, message = "day 范围为 1–11")
    private Integer day;

    @NotBlank(message = "phase 不能为空")
    @Pattern(regexp = "^(day|night|ending)$", message = "phase 只能是 day / night / ending")
    private String phase;

    @Pattern(regexp = "^(signal|raft)?$", message = "route 只能是 signal / raft 或空")
    private String route;

    @NotBlank(message = "stateJson 不能为空")
    @Size(max = 65535, message = "stateJson 超出 64KB 限制")
    private String stateJson;
}
