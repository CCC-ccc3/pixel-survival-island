"""GameState 与数值工具。

上限、初始值只在这里定义一次，data 与 engine 都从这里取，避免数值散落。
"""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
from typing import List, Optional, Tuple

CAPS = {
    "food": 20,
    "water": 20,
    "stamina": 15,
    "bandage": 10,
    "morale": 100,
    "hp": 10,
    "wood": 20,
    "vine": 20,
    "mirror": 3,
}

INITIAL = {
    "day": 1,
    "food": 3,
    "water": 2,
    "stamina": 10,
    "bandage": 2,
    "morale": 60,
    "hp": 10,
}

SCORE = {
    "morale_break": 10,   # 士气 <= 此值即分道扬镳
    "signal_ready": 1,    # 信号进度达到此值视为装置架设完成
    "raft_ready": 2,      # 木筏进度达到此值可在 Day4 直接出发
}

RESOURCE_LABELS = {
    "food": "食物",
    "water": "淡水",
    "stamina": "体力",
    "bandage": "绷带",
    "morale": "士气",
    "hp": "生命",
    "wood": "木材",
    "vine": "藤蔓",
    "mirror": "镜面碎片",
    "signal_progress": "信号进度",
    "raft_progress": "木筏进度",
}


@dataclass
class GameState:
    version: int = 1
    day: int = INITIAL["day"]
    phase: str = "day"                      # day / night / ending
    route: Optional[str] = None             # None / signal / raft
    food: int = INITIAL["food"]
    water: int = INITIAL["water"]
    stamina: int = INITIAL["stamina"]
    bandage: int = INITIAL["bandage"]
    morale: int = INITIAL["morale"]
    hp: int = INITIAL["hp"]
    wood: int = 0
    vine: int = 0
    mirror: int = 0
    injury: bool = False
    shelter: bool = False
    signal_progress: int = 0
    raft_progress: int = 0
    high_risk_sail: bool = False
    raft_reinforced: bool = False
    diarrhea: bool = False
    signal_stable: bool = False
    seed: int = 0
    rng_calls: int = 0
    log: List[dict] = field(default_factory=list)
    ending_id: Optional[str] = None

    # ---------------------------------------------------------- 序列化
    def to_dict(self) -> dict:
        data = self.__dict__.copy()
        data["log"] = copy.deepcopy(self.log)
        return data

    @classmethod
    def from_dict(cls, data: dict) -> "GameState":
        known = {f for f in cls().__dict__}
        return cls(**{k: v for k, v in data.items() if k in known})

    def clone(self) -> "GameState":
        return copy.deepcopy(self)


def clamp(state: GameState) -> GameState:
    def clamp_num(value, cap):
        if value is None:
            return 0
        return max(0, min(cap, int(round(value))))

    state.food = clamp_num(state.food, CAPS["food"])
    state.water = clamp_num(state.water, CAPS["water"])
    state.stamina = clamp_num(state.stamina, CAPS["stamina"])
    state.bandage = clamp_num(state.bandage, CAPS["bandage"])
    state.morale = clamp_num(state.morale, CAPS["morale"])
    state.hp = clamp_num(state.hp, CAPS["hp"])
    state.wood = clamp_num(state.wood, CAPS["wood"])
    state.vine = clamp_num(state.vine, CAPS["vine"])
    state.mirror = clamp_num(state.mirror, CAPS["mirror"])
    state.signal_progress = clamp_num(state.signal_progress, 3)
    state.raft_progress = clamp_num(state.raft_progress, 3)
    return state


def inflict_injury(state: GameState) -> List[str]:
    """受伤：有绷带先消耗绷带，没有则进入受伤状态并掉血。"""
    if state.bandage > 0:
        state.bandage -= 1
        return ["奶察用掉 1 卷绷带处理了伤口"]
    state.injury = True
    state.hp -= 2
    return ["没有绷带，伤口开始恶化（生命 -2）"]


def treat_injury(state: GameState) -> List[str]:
    if not state.injury:
        return []
    if state.bandage <= 0:
        return ["没有绷带，伤势只能暂时忍着"]
    state.bandage -= 1
    state.injury = False
    state.hp = min(CAPS["hp"], state.hp + 2)
    return ["奶察重新包扎了伤口（绷带 -1，生命 +2）"]


_STAT_KEYS = ("food", "water", "stamina", "bandage", "morale", "hp")


def diff_deltas(before: GameState, after: GameState) -> List[Tuple[str, int]]:
    """对比前后状态，生成 "食物 +3" 这样的展示列表。"""
    deltas: List[Tuple[str, int]] = []
    for key in _STAT_KEYS:
        diff = getattr(after, key) - getattr(before, key)
        if diff:
            deltas.append((RESOURCE_LABELS[key], diff))
    for key in ("wood", "vine", "mirror"):
        diff = getattr(after, key) - getattr(before, key)
        if diff:
            deltas.append((RESOURCE_LABELS[key], diff))
    if before.signal_progress != after.signal_progress:
        deltas.append((RESOURCE_LABELS["signal_progress"], after.signal_progress - before.signal_progress))
    if before.raft_progress != after.raft_progress:
        deltas.append((RESOURCE_LABELS["raft_progress"], after.raft_progress - before.raft_progress))
    return deltas


def append_log(state: GameState, entry: dict) -> None:
    state.log = (state.log + [entry])[-60:]
