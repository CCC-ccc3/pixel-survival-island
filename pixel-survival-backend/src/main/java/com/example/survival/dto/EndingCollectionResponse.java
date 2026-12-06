package com.example.survival.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;

import java.util.List;

@Getter
@AllArgsConstructor
public class EndingCollectionResponse {

    private final List<EndingUnlockResponse> unlocked;
}
