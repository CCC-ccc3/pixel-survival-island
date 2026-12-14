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
public class RunHistoryRequest {

    @NotBlank(message = "endingId 不能为空")
    @Size(max = 32, message = "endingId 最长 32 个字符")
    @Pattern(regexp = "^$|^[a-z0-9_]+$", message = "endingId 只允许小写字母、数字与下划线")
    private String endingId;

    @NotNull(message = "day 不能为空")
    @Min(value = 1, message = "day 范围为 1–11")
    @Max(value = 11, message = "day 范围为 1–11")
    private Integer day;

    @NotNull(message = "alive 不能为空")
    @Min(value = 0, message = "alive 范围为 0–3")
    @Max(value = 3, message = "alive 范围为 0–3")
    private Integer alive;

    @NotBlank(message = "difficulty 不能为空")
    @Pattern(regexp = "^(easy|normal|hard)$", message = "difficulty 只能是 easy / normal / hard")
    private String difficulty;

    @Pattern(regexp = "^(signal|raft)?$", message = "route 只能是 signal / raft 或空")
    private String route;

    @Min(value = 1, message = "槽位只能是 1–3")
    @Max(value = 3, message = "槽位只能是 1–3")
    private Integer slot;
}
