"""剧本加载层：把 scenario.py 的声明式数据包成引擎能用的对象。

v3.0 起，剧本只有一份（scenario.py），桌面版与网页版共用；
网页版读的是 `tools/build_scenario.py` 导出的 scenario.json。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional

from . import scenario as sc
from .roster import SKILL_LABELS, char_name
from .state import GameState, RESOURCE_LABELS, get_member, team_morale

ROUTE_LABEL = {"signal": "求救信号线", "raft": "自制木筏线"}

VERDICT_LABEL = {
    "success": "成了",
    "mixed": "有得有失",
    "fail": "没成",
    "fatal": "致命",
    "neutral": "中性",
}

DAYS: List[dict] = sc.DAYS
DAY_META: Dict[int, dict] = {d["day"]: d for d in DAYS}
ENDINGS: Dict[str, dict] = sc.ENDINGS
EVENTS: List[dict] = sc.EVENTS
WATCH_OPTIONS: List[dict] = sc.WATCH_OPTIONS
RATION_OPTIONS: List[dict] = sc.RATION_OPTIONS


@dataclass
class Action:
    id: str
    title: str
    subtitle: str
    stamina_cost: int
    skill: str
    illust: str
    chance: float
    ok: dict
    bad: dict
    lock: Dict[str, int] = field(default_factory=dict)
    lock_text: str = ""
    min_workers: int = 1
    max_workers: int = 2
    route: Optional[str] = None
    day: int = 0

    # ---------------------------------------------------------- 展示
    @property
    def cost_text(self) -> str:
        return "体力 -%d" % self.stamina_cost if self.stamina_cost else "无消耗"

    @property
    def skill_label(self) -> str:
        return SKILL_LABELS.get(self.skill, "")


_INDEX: Dict[str, Action] = {}


def _build_index() -> None:
    if _INDEX:
        return
    for raw in sc.ACTIONS:
        action = Action(
            id=raw["id"],
            title=raw["title"],
            subtitle=raw.get("subtitle", ""),
            stamina_cost=int(raw.get("stamina", 0)),
            skill=raw.get("skill", "") or "",
            illust=raw.get("illust", "arrival"),
            chance=float(raw.get("chance", 1.0)),
            ok=raw.get("ok", {}),
            bad=raw.get("bad", {}),
            lock={k: int(v) for k, v in (raw.get("lock") or {}).items()},
            lock_text=raw.get("lockText", ""),
            min_workers=int(raw.get("workers", 1)),
            max_workers=max(int(raw.get("workers", 2)), 1),
            route=raw.get("route"),
        )
        _INDEX[action.id] = action


def all_actions() -> Dict[str, Action]:
    _build_index()
    return _INDEX


def get_action(action_id: str) -> Optional[Action]:
    _build_index()
    return _INDEX.get(action_id)


def route_action_ids(state: GameState) -> List[str]:
    """当天可选的三张牌。Day1-2 用通用表，Day3 起按路线取。"""
    meta = DAY_META.get(min(state.day, sc.SCENARIO["totalDays"]))
    if not meta:
        return []
    if meta.get("actions"):
        return list(meta["actions"])
    route = state.route or "signal"
    table = meta.get("routeActions") or {}
    return list(table.get(route, table.get("signal", [])))


def get_day_actions(state: GameState) -> List[Action]:
    out: List[Action] = []
    for action_id in route_action_ids(state):
        action = get_action(action_id)
        if action is not None:
            out.append(action)
    return out


def lock_reason(state: GameState, action: Action) -> Optional[str]:
    """材料/进度不满足时返回一句「× 需要 …」，满足则返回 None。"""
    missing: List[str] = []
    for key, need in action.lock.items():
        have = getattr(state, key, 0)
        if have < need:
            label = RESOURCE_LABELS.get(key, key)
            missing.append("%s %d/%d" % (label, max(0, have), need))
    if missing:
        return "需要 " + "、".join(missing)
    return None


def is_locked(state: GameState, action: Action) -> bool:
    return lock_reason(state, action) is not None


# 兼容旧接口
def available_actions(state: GameState):
    return [
        {
            "action": action,
            "id": action.id,
            "title": action.title,
            "lockedReason": lock_reason(state, action),
        }
        for action in get_day_actions(state)
    ]


def day_meta(state: GameState) -> dict:
    return DAY_META[min(state.day, sc.SCENARIO["totalDays"])]


def day_intro(state: GameState) -> str:
    meta = day_meta(state)
    if not meta:
        return ""
    intro = meta.get("intro", "")
    route = state.route
    routes = meta.get("routeIntro") or {}
    if route and routes.get(route):
        return intro + "\n\n" + routes[route]
    return intro


def route_choices(state: GameState) -> List[dict]:
    """Day3 的两条主线卡。文案里会拼上队长的名字，显得是「他在说话」。"""
    captain = char_name(state.captain or "naiwa")
    return [
        {
            "route": "signal",
            "title": "爬上高地，发出求救信号",
            "subtitle": "赌有船经过",
            "illust": "signal",
            "text": (
                "%s 指向那道崖壁：「爬上去，把能反光的东西架起来。只要有船路过，就有机会。」\n\n"
                "这条路不消耗体力在砍树上，但要爬高、要镜面、要在风暴里护住它。"
                "而且——得有人愿意在雨里抱着架子站半个小时。" % captain
            ),
        },
        {
            "route": "raft",
            "title": "砍树扎筏，自己划出去",
            "subtitle": "赌自己能撑到航线",
            "illust": "raft",
            "text": (
                "%s 看着海：「不等了。砍树、扎筏、自己走。」\n\n"
                "这条路吃木材和藤蔓，吃体力，还得赌这只筏子扛得住第一道浪。"
                "但至少方向是握在自己手里的。" % captain
            ),
        },
    ]


# 兼容旧名
ROUTE_CHOICES = route_choices(GameState())


def ending_text(ending_id: str, state: GameState) -> str:
    """把结局文案里的占位符换成这一局的实际人名。"""
    ending = ENDINGS.get(ending_id)
    if not ending:
        return ""
    alive = [m for m in state.crew if m.alive]
    dead = [m for m in state.crew if not m.alive]
    survivors = "、".join(m.name for m in alive) or "没有人"
    dead_names = "、".join(m.name for m in dead) or "没有人"
    captain = char_name(state.captain or "naiwa")
    body = ending.get("body", "")
    return (
        body.replace("{survivors}", survivors)
        .replace("{dead}", dead_names)
        .replace("{captain}", captain)
        .replace("{count}", str(len(alive)))
        .replace("{day}", str(state.day))
    )


def ending_tier(ending_id: str, state: GameState) -> str:
    """好 / 遗憾 / 坏：由「活下来几个人」和「有没有逃出去」共同决定。"""
    ending = ENDINGS.get(ending_id, {})
    base = ending.get("tier", "regret")
    alive = len([m for m in state.crew if m.alive])
    if base == "good":
        return "good" if alive >= 3 else ("regret" if alive > 0 else "bad")
    if base == "bad":
        return "bad"
    return "regret"


TIER_LABEL = {"good": "好结局", "regret": "遗憾结局", "bad": "坏结局"}

__all__ = [
    "ROUTE_LABEL",
    "VERDICT_LABEL",
    "DAYS",
    "DAY_META",
    "ENDINGS",
    "EVENTS",
    "WATCH_OPTIONS",
    "RATION_OPTIONS",
    "Action",
    "all_actions",
    "get_action",
    "get_day_actions",
    "available_actions",
    "route_action_ids",
    "lock_reason",
    "is_locked",
    "day_meta",
    "day_intro",
    "route_choices",
    "ROUTE_CHOICES",
    "ending_text",
    "ending_tier",
    "TIER_LABEL",
    "team_morale",
]
