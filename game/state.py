"""GameState v3：三个人各自有士气、生命、伤病状态。

v3.0 相对 v2 的结构变化：
- 士气、生命、伤病从「队伍级」下沉到「个人级」——每个人单独一条命、一份士气。
- 新增 `statuses`：受伤 injury / 中毒 poisoned / 中暑 heatstroke / 生病 sick /
  伤残 disabled / 高烧 fever。每种状态在夜里各有代价，见 engine.resolve_night。
- 新增 `fatigue`：连续硬撑会累积，影响体力恢复。
- 队长 morale 比队员高 15（CAPTAIN_MORALE_BONUS），并且队长的士气决定
  还能不能把队员喊动（obedience）。

所有数值加减都必须走这里的函数，剧本永远不直接改数字——
否则一定会漏掉「巧手」「厚壳」「嗅探」这类加成。
"""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from .roster import CAPTAIN_MORALE_BONUS, char_name, minus_key, plus_key

TOTAL_DAYS = 12
ROUTE_LOCK_DAY = 3

CAPS = {
    "food": 40,
    "water": 40,
    "stamina": 24,
    "bandage": 12,
    "wood": 40,
    "vine": 40,
    "mirror": 4,
}

MORALE_CAP = 100
HP_CAP = 10

INITIAL = {
    "day": 1,
    "food": 18,
    "water": 18,
    "stamina": 14,
    "bandage": 2,
    "morale": 62,      # 队员个人士气；队长在此基础上 +15
    "hp": 10,
}

SCORE = {
    "signal_ready": 2,     # 装置完整（两块反光面）
    "raft_ready": 2,       # 能下水
    "raft_full": 3,        # 三层全铺
    "night_food": 1,       # 每名活人每夜的食物
    "night_water": 1,
    "night_rest": 5,       # 每夜基础体力恢复
    "obedience_warn": 35,  # 低于此值：队员开始不听话
    "obedience_steal": 30, # 低于此值：夜里可能偷东西
    "obedience_flee": 15,  # 低于此值：可能直接走人
    "captain_weak": 40,    # 队长士气低于此值：喊不动两个人
    "captain_broken": 22,  # 队长士气低于此值：连一个人都难喊动
    "bleed_out": 0,
}

RESOURCE_LABELS = {
    "food": "食物",
    "water": "淡水",
    "stamina": "体力",
    "bandage": "绷带",
    "wood": "木材",
    "vine": "藤蔓",
    "mirror": "镜面",
    "signal_progress": "信号进度",
    "raft_progress": "木筏进度",
}

STATUS_LABELS = {
    "injury": "受伤",
    "poisoned": "中毒",
    "heatstroke": "中暑",
    "sick": "生病",
    "disabled": "伤残",
    "fever": "高烧",
}

# 状态对夜间结算的影响，写在数据里方便 UI 直接展示
STATUS_EFFECTS = {
    "injury": "每晚生命 -1，直到有人包扎",
    "poisoned": "每晚生命 -1、士气 -3",
    "heatstroke": "当晚体力恢复减半，士气 -2",
    "sick": "当晚体力恢复 -2，士气 -2，可能传给别人",
    "disabled": "不能下重活，每夜士气 -3",
    "fever": "每晚生命 -2，需要人守着",
}

TEAM_FLAGS = {
    "shelter": "有棚屋",
    "signal_stable": "装置已加固",
    "raft_reinforced": "木筏已加固",
    "signal_damaged": "装置受损",
    "raft_damaged": "木筏受损",
}


@dataclass
class CrewMember:
    id: str
    morale: int = INITIAL["morale"]
    hp: int = INITIAL["hp"]
    alive: bool = True
    fatigue: int = 0
    saved: bool = False                 # 【厚壳】本局是否已经用掉保命
    fled: bool = False                  # 士气崩了自己走的，不算阵亡
    statuses: Dict[str, bool] = field(default_factory=dict)

    # ---------------------------------------------------------- 派生
    @property
    def name(self) -> str:
        return char_name(self.id)

    def has(self, key: str) -> bool:
        return bool(self.statuses.get(key))

    def wounds(self) -> List[str]:
        return [STATUS_LABELS[k] for k in STATUS_LABELS if self.has(k)]

    def to_dict(self) -> dict:
        data = dict(self.__dict__)
        data["statuses"] = {k: True for k, v in self.statuses.items() if v}
        return data

    @classmethod
    def from_dict(cls, data: dict) -> "CrewMember":
        known = {"id", "morale", "hp", "alive", "fatigue", "saved", "fled", "statuses"}
        member = cls(**{k: v for k, v in data.items() if k in known})
        member.statuses = {k: True for k, v in (member.statuses or {}).items() if v}
        return member


@dataclass
class GameState:
    version: int = 3
    day: int = INITIAL["day"]
    phase: str = "day"                      # day / night / ending
    route: Optional[str] = None             # None / signal / raft
    captain: str = "naiwa"
    crew: List[CrewMember] = field(default_factory=list)
    food: int = INITIAL["food"]
    water: int = INITIAL["water"]
    stamina: int = INITIAL["stamina"]
    bandage: int = INITIAL["bandage"]
    wood: int = 0
    vine: int = 0
    mirror: int = 0
    shelter: bool = False
    signal_progress: int = 0
    raft_progress: int = 0
    signal_stable: bool = False
    raft_reinforced: bool = False
    signal_damaged: bool = False
    raft_damaged: bool = False
    seed: int = 0
    rng_calls: int = 0
    log: List[dict] = field(default_factory=list)
    ending_id: Optional[str] = None
    procs: List[str] = field(default_factory=list)
    # 最近一次夜里谁值了班 / 昨天谁被派出去干活（影响疲劳），UI 与文案要用
    night_watch: Optional[str] = None
    last_assigned: List[str] = field(default_factory=list)

    # ---------------------------------------------------------- 序列化
    def to_dict(self) -> dict:
        data = self.__dict__.copy()
        data["log"] = copy.deepcopy(self.log)
        data["crew"] = [m.to_dict() for m in self.crew]
        data["procs"] = list(self.procs)
        data["last_assigned"] = list(self.last_assigned)
        return data

    @classmethod
    def from_dict(cls, data: dict) -> "GameState":
        known = {f for f in cls().__dict__}
        payload = {k: v for k, v in data.items() if k in known}
        crew_raw = payload.pop("crew", None) or []
        state = cls(**payload)
        state.crew = [CrewMember.from_dict(m) for m in crew_raw]
        if not state.crew:
            state.crew = [CrewMember(id="naiwa"), CrewMember(id="naifen"), CrewMember(id="nacha")]
        if not state.captain:
            state.captain = state.crew[0].id
        return state

    def clone(self) -> "GameState":
        return copy.deepcopy(self)

    # ---------------------------------------------------------- 便捷
    @property
    def members(self) -> List[str]:
        """兼容旧接口：三个人的 id。"""
        return [m.id for m in self.crew]

    @property
    def morale(self) -> int:
        return team_morale(self)


# ---------------------------------------------------------------- 基本查询
def make_crew(ids: List[str], captain: str) -> List[CrewMember]:
    crew: List[CrewMember] = []
    for mid in ids:
        morale = INITIAL["morale"] + (CAPTAIN_MORALE_BONUS if mid == captain else 0)
        crew.append(CrewMember(id=mid, morale=morale, hp=INITIAL["hp"]))
    return crew


def crew_ids(state: GameState) -> List[str]:
    return [m.id for m in state.crew]


def get_member(state: GameState, member_id: str) -> Optional[CrewMember]:
    for m in state.crew:
        if m.id == member_id:
            return m
    return None


def captain_of(state: GameState) -> CrewMember:
    found = get_member(state, state.captain)
    if found is not None:
        return found
    return state.crew[0]


def alive_members(state: GameState) -> List[CrewMember]:
    return [m for m in state.crew if m.alive]


def alive_ids(state: GameState) -> List[str]:
    return [m.id for m in alive_members(state)]


def team_morale(state: GameState) -> int:
    alive = alive_members(state)
    if not alive:
        return 0
    return int(round(sum(m.morale for m in alive) / len(alive)))


def team_best_morale(state: GameState) -> int:
    alive = alive_members(state)
    return max((m.morale for m in alive), default=0)


def obedience(member: CrewMember) -> int:
    """服从度：由个人士气推出来，再被疲劳削一层。"""
    if not member.alive:
        return 0
    value = (member.morale - 5) * 1.15 - member.fatigue * 3
    if member.has("disabled"):
        value -= 8
    if member.has("sick") or member.has("poisoned"):
        value -= 5
    return max(0, min(100, int(round(value))))


def captain_obedience(state: GameState) -> int:
    return obedience(captain_of(state))


def is_weak_captain(state: GameState) -> bool:
    return captain_of(state).morale < SCORE["captain_weak"]


def caps_for(state: GameState) -> Dict[str, int]:
    """个人负面会改上限：奶蛋【迟缓】让团队体力上限 -2。"""
    caps = dict(CAPS)
    if any(minus_key(m.id) == "clumsy" for m in alive_members(state)):
        caps["stamina"] = max(6, caps["stamina"] - 2)
    return caps


def has_plus(state: GameState, key: str) -> bool:
    return any(plus_key(m.id) == key for m in alive_members(state))


def plus_owner(state: GameState, key: str) -> Optional[str]:
    for m in alive_members(state):
        if plus_key(m.id) == key:
            return m.id
    return None


def has_minus(state: GameState, key: str) -> bool:
    return any(minus_key(m.id) == key for m in alive_members(state))


def minus_owner(state: GameState, key: str) -> Optional[str]:
    for m in alive_members(state):
        if minus_key(m.id) == key:
            return m.id
    return None


# ---------------------------------------------------------------- 数值出口
def clamp(state: GameState) -> GameState:
    caps = caps_for(state)

    def num(value, cap):
        if value is None:
            return 0
        return max(0, min(cap, int(round(value))))

    state.food = num(state.food, caps["food"])
    state.water = num(state.water, caps["water"])
    state.stamina = num(state.stamina, caps["stamina"])
    state.bandage = num(state.bandage, caps["bandage"])
    state.wood = num(state.wood, caps["wood"])
    state.vine = num(state.vine, caps["vine"])
    state.mirror = num(state.mirror, caps["mirror"])
    state.signal_progress = num(state.signal_progress, 3)
    state.raft_progress = num(state.raft_progress, 3)
    for m in state.crew:
        m.morale = num(m.morale, MORALE_CAP)
        m.hp = num(m.hp, HP_CAP)
        m.fatigue = num(m.fatigue, 8)
    return state


def _note(state: GameState, text: str, notes: List[str]) -> None:
    notes.append(text)
    state.procs.append(text)


def gain_food(state: GameState, amount: int) -> Tuple[int, List[str]]:
    """获得食物。【嗅探】在队里就额外 +1。"""
    total = int(amount)
    notes: List[str] = []
    if amount > 0 and has_plus(state, "forager"):
        total += 1
        who = plus_owner(state, "forager")
        _note(state, "【嗅探】%s 循着味儿多刨出一份（食物 +1）" % char_name(who), notes)
    state.food += total
    return total, notes


def change_morale(state: GameState, member_id: str, amount: int) -> Tuple[int, List[str]]:
    """改某个人的士气。【厚壳】只在掉士气时生效（-40%）。"""
    member = get_member(state, member_id)
    if member is None or not member.alive:
        return 0, []
    notes: List[str] = []
    delta = int(amount)
    if delta < 0 and minus_key(member.id) != "tough" and has_plus(state, "tough"):
        owner = plus_owner(state, "tough")
        reduced = int(round(delta * 0.6))
        saved = abs(delta - reduced)
        if saved:
            _note(state, "【厚壳】%s 顶了上去，%s 的士气少掉 %d" % (char_name(owner), member.name, saved), notes)
        delta = reduced
    member.morale += delta
    return delta, notes


def change_morale_all(state: GameState, amount: int) -> Tuple[int, List[str]]:
    applied = 0
    notes: List[str] = []
    for m in alive_members(state):
        delta, sub = change_morale(state, m.id, amount)
        applied = delta
        notes.extend(sub)
    return applied, notes


def hurt(state: GameState, member_id: str, amount: int, reason: str = "") -> List[str]:
    """扣血。受伤时若队里有绷带且伤者是主力，包扎会先抵掉一半。"""
    member = get_member(state, member_id)
    if member is None or not member.alive:
        return []
    notes: List[str] = []
    damage = max(0, int(amount))
    if damage == 0:
        return notes
    member.hp -= damage
    line = "%s 生命 -%d%s" % (member.name, damage, ("（%s）" % reason) if reason else "")
    _note(state, line, notes)
    return notes


def heal(state: GameState, member_id: str, amount: int) -> List[str]:
    member = get_member(state, member_id)
    if member is None or not member.alive:
        return []
    member.hp = min(HP_CAP, member.hp + max(0, int(amount)))
    return []


def add_status(state: GameState, member_id: str, key: str) -> List[str]:
    member = get_member(state, member_id)
    if member is None or not member.alive or key not in STATUS_LABELS:
        return []
    if member.has(key):
        return []
    member.statuses[key] = True
    notes: List[str] = []
    _note(state, "%s 出现了「%s」" % (member.name, STATUS_LABELS[key]), notes)
    return notes


def cure_status(state: GameState, member_id: str, key: str, note: str = "") -> List[str]:
    member = get_member(state, member_id)
    if member is None or not member.has(key):
        return []
    member.statuses.pop(key, None)
    notes: List[str] = []
    if note:
        _note(state, note, notes)
    return notes


def has_any_status(state: GameState, key: str) -> bool:
    return any(m.has(key) for m in alive_members(state))


def wounded_members(state: GameState) -> List[CrewMember]:
    return [m for m in alive_members(state) if m.wounds()]


def apply_tough_saves(state: GameState) -> List[str]:
    """【厚壳】自己生命第一次归零时保留 1 点。一局一次，按人记。"""
    notes: List[str] = []
    for m in state.crew:
        if not m.alive or m.hp > 0 or m.saved:
            continue
        if minus_key(m.id) != "tough" and not has_plus(state, "tough"):
            continue
        owner = m if minus_key(m.id) == "tough" else get_member(state, plus_owner(state, "tough"))
        m.saved = True
        m.hp = 1
        _note(state, "【厚壳】%s 硬扛住了那一下，只剩最后一口气（生命 1）" % m.name, notes)
    return notes


# ---------------------------------------------------------------- 展示
_STAT_KEYS = ("food", "water", "stamina", "bandage", "wood", "vine", "mirror")


def diff_deltas(before: GameState, after: GameState) -> List[Tuple[str, int]]:
    """生成「食物 +3」「奶粉 士气 -6」这样的展示列表。"""
    deltas: List[Tuple[str, int]] = []
    for key in _STAT_KEYS:
        diff = getattr(after, key) - getattr(before, key)
        if diff:
            deltas.append((RESOURCE_LABELS[key], diff))
    if before.signal_progress != after.signal_progress:
        deltas.append((RESOURCE_LABELS["signal_progress"], after.signal_progress - before.signal_progress))
    if before.raft_progress != after.raft_progress:
        deltas.append((RESOURCE_LABELS["raft_progress"], after.raft_progress - before.raft_progress))
    for m_after in after.crew:
        m_before = get_member(before, m_after.id)
        if m_before is None:
            continue
        if m_after.morale != m_before.morale:
            deltas.append(("%s 士气" % m_after.name, m_after.morale - m_before.morale))
        if m_after.hp != m_before.hp:
            deltas.append(("%s 生命" % m_after.name, m_after.hp - m_before.hp))
    return deltas


def status_changes(before: GameState, after: GameState) -> List[Tuple[str, bool]]:
    """状态位的开关，给结论条右侧的小标签用。"""
    out: List[Tuple[str, bool]] = []
    for key, label in TEAM_FLAGS.items():
        b = bool(getattr(before, key))
        a = bool(getattr(after, key))
        if a != b:
            out.append((label, a))
    for m_after in after.crew:
        m_before = get_member(before, m_after.id)
        if m_before is None:
            continue
        for key, label in STATUS_LABELS.items():
            had, has = m_before.has(key), m_after.has(key)
            if has and not had:
                out.append(("%s·%s" % (m_after.name, label), True))
            elif had and not has:
                out.append(("%s·%s" % (m_after.name, label), False))
        if m_before.alive and not m_after.alive:
            out.append(("%s 阵亡" % m_after.name, False))
    return out


def append_log(state: GameState, entry: dict) -> None:
    state.log = (state.log + [entry])[-80:]


__all__ = [
    "TOTAL_DAYS",
    "ROUTE_LOCK_DAY",
    "CAPS",
    "MORALE_CAP",
    "HP_CAP",
    "INITIAL",
    "SCORE",
    "RESOURCE_LABELS",
    "STATUS_LABELS",
    "STATUS_EFFECTS",
    "TEAM_FLAGS",
    "CrewMember",
    "GameState",
    "make_crew",
    "crew_ids",
    "get_member",
    "captain_of",
    "alive_members",
    "alive_ids",
    "team_morale",
    "team_best_morale",
    "obedience",
    "captain_obedience",
    "is_weak_captain",
    "caps_for",
    "has_plus",
    "plus_owner",
    "has_minus",
    "minus_owner",
    "clamp",
    "gain_food",
    "change_morale",
    "change_morale_all",
    "hurt",
    "heal",
    "add_status",
    "cure_status",
    "has_any_status",
    "wounded_members",
    "apply_tough_saves",
    "diff_deltas",
    "status_changes",
    "append_log",
]
