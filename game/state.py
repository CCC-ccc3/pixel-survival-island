"""GameState 与数值工具。

上限、初始值只在这里定义一次，data 与 engine 都从这里取，避免数值散落。
队员的被动能力也在这里生效（食物、士气、受伤三条路径），
这样剧本里所有加减都自动带上能力加成，不会出现"某处忘了算"。
"""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
from typing import List, Optional, Tuple

from .roster import ability_key, member_name

TOTAL_DAYS = 7

CAPS = {
    "food": 24,
    "water": 24,
    "stamina": 18,
    "bandage": 10,
    "morale": 100,
    "hp": 10,
    "wood": 24,
    "vine": 24,
    "mirror": 3,
}

INITIAL = {
    "day": 1,
    "food": 8,
    "water": 9,
    "stamina": 12,
    "bandage": 2,
    "morale": 58,
    "hp": 10,
}

SCORE = {
    "morale_break": 10,   # 士气 <= 此值即分道扬镳
    "signal_ready": 2,    # 信号进度达到此值 = 装置完整，能打到远海
    "raft_ready": 2,      # 木筏进度达到此值 = 能下水
    "raft_full": 3,       # 三层全铺 = 不用加固也能扛风暴
    "night_food": 1,      # 每夜固定消耗
    "night_water": 1,
    "night_rest": 4,      # 每夜固定恢复体力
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
    "mirror": "镜面",
    "signal_progress": "信号进度",
    "raft_progress": "木筏进度",
}

# 只影响结算、不直接显示成数字的状态
STATUS_LABELS = {
    "injury": "受伤",
    "fever": "高烧",
    "shelter": "有棚屋",
    "signal_stable": "装置已加固",
    "raft_reinforced": "木筏已加固",
}


@dataclass
class GameState:
    version: int = 2
    day: int = INITIAL["day"]
    phase: str = "day"                      # day / night / ending
    route: Optional[str] = None             # None / signal / raft
    # 队员：固定两名，从 6 名候选人里挑/抽；主角奶娃不占位
    members: List[str] = field(default_factory=lambda: ["naifen", "nacha"])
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
    fever: bool = False
    shelter: bool = False
    signal_progress: int = 0
    raft_progress: int = 0
    high_risk_sail: bool = False
    raft_reinforced: bool = False
    diarrhea: bool = False
    signal_stable: bool = False
    tough_used: bool = False
    seed: int = 0
    rng_calls: int = 0
    log: List[dict] = field(default_factory=list)
    ending_id: Optional[str] = None
    # 本次结算里触发的被动/提示。引擎收走后就清空，不进存档语义
    procs: List[str] = field(default_factory=list)

    # ---------------------------------------------------------- 序列化
    def to_dict(self) -> dict:
        data = self.__dict__.copy()
        data["log"] = copy.deepcopy(self.log)
        data["members"] = list(self.members)
        data["procs"] = list(self.procs)
        return data

    @classmethod
    def from_dict(cls, data: dict) -> "GameState":
        known = {f for f in cls().__dict__}
        state = cls(**{k: v for k, v in data.items() if k in known})
        state.members = list(state.members or ["naifen", "nacha"])
        return state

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


# ---------------------------------------------------------------- 能力
def has_ability(state: GameState, key: str) -> bool:
    return any(ability_key(m) == key for m in state.members)


def ability_owner(state: GameState, key: str) -> Optional[str]:
    for mid in state.members:
        if ability_key(mid) == key:
            return mid
    return None


def gain_food(state: GameState, amount: int) -> Tuple[int, List[str]]:
    """获得食物。【嗅探】额外 +1，并把这份加成单独写进提示里。"""
    total = amount
    notes: List[str] = []
    if amount > 0 and has_ability(state, "forager"):
        total += 1
        line = "【嗅探】%s 循着味儿多刨出一份（食物 +1）" % member_name(ability_owner(state, "forager"))
        notes.append(line)
        state.procs.append(line)
    state.food += total
    return total, notes


def lose_morale(state: GameState, amount: int) -> Tuple[int, List[str]]:
    """士气下降。【厚壳】把损失压掉 40%。"""
    if amount <= 0:
        state.morale += abs(amount)
        return 0, []
    loss = amount
    notes: List[str] = []
    if has_ability(state, "tough"):
        loss = int(round(amount * 0.6))
        saved = amount - loss
        if saved > 0:
            line = "【厚壳】%s 把话头接了过去，士气少掉 %d" % (member_name(ability_owner(state, "tough")), saved)
            notes.append(line)
            state.procs.append(line)
    state.morale -= loss
    return -loss, notes


def inflict_injury(state: GameState, reason: str = "") -> List[str]:
    """受伤：有绷带先消耗绷带；没有则进入受伤状态并掉血。

    【急救】包扎不耗绷带；没有绷带时掉血从 2 降到 1。
    """
    notes: List[str] = []
    medic = has_ability(state, "medic")
    if state.bandage > 0:
        if not medic:
            state.bandage -= 1
            notes.append("用掉 1 卷绷带处理了伤口")
        else:
            line = "【急救】%s 捏住伤口止了血，绷带一卷没动" % member_name(ability_owner(state, "medic"))
            notes.append(line)
            state.procs.append(line)
        return notes
    state.injury = True
    drip = 1 if medic else 2
    state.hp -= drip
    if medic:
        line = "没有绷带，【急救】做了简易压迫（生命 -1）"
    else:
        line = "没有绷带，伤口开始恶化（生命 -2）"
    notes.append(line)
    state.procs.append(line)
    return notes


def treat_injury(state: GameState) -> List[str]:
    """处理已有伤势。【急救】不消耗绷带。"""
    notes: List[str] = []
    if state.fever:
        if state.bandage > 0 or has_ability(state, "medic"):
            if state.bandage > 0 and not has_ability(state, "medic"):
                state.bandage -= 1
            state.fever = False
            notes.append("用湿布压了一整夜，高烧终于退了")
        else:
            notes.append("没有绷带也没有干净布，高烧只能硬扛")
    if not state.injury:
        return notes
    medic = has_ability(state, "medic")
    if state.bandage <= 0 and not medic:
        notes.append("没有绷带，伤势只能暂时忍着")
        return notes
    if not medic:
        state.bandage -= 1
        notes.append("重新包扎了伤口（绷带 -1，生命 +2）")
    else:
        line = "【急救】%s 重新清了伤口（生命 +2，不耗绷带）" % member_name(ability_owner(state, "medic"))
        notes.append(line)
        state.procs.append(line)
    state.injury = False
    state.hp = min(CAPS["hp"], state.hp + 2)
    return notes


def apply_tough_save(state: GameState) -> Optional[str]:
    """【厚壳】生命首次归零时保留 1 点。返回提示文本，未触发返回 None。"""
    if state.hp > 0 or state.tough_used or not has_ability(state, "tough"):
        return None
    state.tough_used = True
    state.hp = 1
    line = "【厚壳】%s 硬生生替你挡下了那一下，只剩最后一口气（生命 1）" % member_name(
        ability_owner(state, "tough")
    )
    state.procs.append(line)
    return line


_STAT_KEYS = ("food", "water", "stamina", "bandage", "morale", "hp")


def diff_deltas(before: GameState, after: GameState) -> List[Tuple[str, int]]:
    """对比前后状态，生成「食物 +3」这样的展示列表。"""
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


def status_changes(before: GameState, after: GameState) -> List[Tuple[str, bool]]:
    """状态位的开/关，用于结果条上显示「受伤」「装置已加固」这类变化。"""
    out: List[Tuple[str, bool]] = []
    for key, label in STATUS_LABELS.items():
        b = bool(getattr(before, key))
        a = bool(getattr(after, key))
        if a and not b:
            out.append((label, True))
        elif b and not a:
            out.append((label, False))
    return out


def append_log(state: GameState, entry: dict) -> None:
    state.log = (state.log + [entry])[-60:]
