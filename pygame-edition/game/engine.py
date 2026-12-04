"""游戏引擎：纯函数式结算，返回 (新状态, 场景)。界面只负责把场景画出来。

与网页版 `src/game/engine.ts` 逻辑一致：
    perform_action  → 白天选一个行动
    lock_route      → Day3 锁定主线
    resolve_night   → 夜晚固定消耗 + 夜间事件
    judge_final     → Day5 终局判定
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Optional, Tuple

from .data import (
    COMMON_EVENTS,
    COMMON_POOL,
    DAY_META,
    ENDINGS,
    NIGHT_POOLS,
    ROUTE_CHOICES,
    ROUTE_LABEL,
    ActionCtx,
    EventResult,
    day_intro,
    ending_text,
    get_action,
)
from .rng import Rng
from .state import (
    GameState,
    SCORE,
    append_log,
    clamp,
    diff_deltas,
    RESOURCE_LABELS,
)


@dataclass
class Scene:
    kind: str                     # action / night / route / ending / system
    day: int
    title: str
    paragraphs: List[str] = field(default_factory=list)
    deltas: List[Tuple[str, int]] = field(default_factory=list)
    notes: List[str] = field(default_factory=list)
    tone: str = "neutral"         # good / bad / neutral / grim
    ending_id: Optional[str] = None
    illust: str = "arrival"


def _scene_log(state: GameState, phase: str, kind: str, scene: Scene) -> None:
    append_log(state, {
        "day": state.day,
        "phase": phase,
        "kind": kind,
        "title": scene.title,
        "text": " ".join(scene.paragraphs),
        "deltas": list(scene.deltas),
        "notes": list(scene.notes),
        "tone": scene.tone,
    })


def decide_ending(state: GameState) -> str:
    """判定优先级：淡水 → 食物 → 重伤 → 士气 → 主线进度。"""
    if state.water <= 0:
        return "dehydration"
    if state.food <= 0:
        return "starvation"
    if state.injury and state.hp <= 0:
        return "injury_death"
    if state.morale <= SCORE["morale_break"]:
        return "split"

    if state.route == "signal":
        if state.signal_progress >= SCORE["signal_ready"] and state.signal_stable:
            return "rescue"
        return "signal_lost"
    if state.route == "raft":
        return "raft_escape" if state.raft_reinforced else "raft_lost"
    return "signal_lost"


def _ending_scene(state: GameState, ending_id: str, deltas=None) -> Scene:
    end = ENDINGS[ending_id]
    return Scene(
        kind="ending",
        day=state.day,
        title=end.title,
        paragraphs=[ending_text(ending_id, state)],
        deltas=list(deltas or []),
        notes=[end.subtitle],
        tone="good" if end.type == "good" else "grim",
        ending_id=ending_id,
        illust=end.illust,
    )


def _finalize(state: GameState, ending_id: str, deltas, notes) -> Tuple[GameState, Scene]:
    state.phase = "ending"
    state.ending_id = ending_id
    scene = _ending_scene(state, ending_id, deltas)
    scene.notes = list(notes) + scene.notes
    _scene_log(state, "night", "ending", scene)
    return state, scene


def _early_ending(state: GameState, deltas, notes) -> Optional[Tuple[GameState, Scene]]:
    if (
        state.water > 0
        and state.food > 0
        and not (state.injury and state.hp <= 0)
        and state.morale > SCORE["morale_break"]
    ):
        return None
    return _finalize(state, decide_ending(state), deltas, notes)


def perform_action(prev: GameState, action_id: str) -> Tuple[GameState, Scene]:
    action = get_action(prev, action_id)
    if action is None:
        raise ValueError("当前阶段没有该行动：%s" % action_id)

    state = prev.clone()
    rng = Rng(prev.seed, prev.rng_calls)

    def draw_common(probability: float) -> Optional[EventResult]:
        if rng.next() < probability:
            event = rng.weighted(COMMON_POOL)
            return event.run(state, rng)
        return None

    ctx = ActionCtx(rng=rng, exhausted=prev.stamina < action.stamina_cost, draw_common=draw_common)
    outcome = action.resolve(state, ctx)
    clamp(state)
    state.rng_calls = rng.used

    deltas = diff_deltas(prev, state)
    scene = Scene(
        kind="action",
        day=prev.day,
        title=outcome.title,
        paragraphs=[p for p in outcome.paragraphs if p],
        deltas=deltas,
        notes=[n for n in outcome.notes if n],
        tone=outcome.tone,
        ending_id=outcome.ending,
        illust=outcome.illust or action.illust,
    )
    state.phase = "night"
    _scene_log(state, "day", "ending" if outcome.ending else "action", scene)

    if outcome.ending:
        state.ending_id = outcome.ending
        state.phase = "ending"
        end_scene = _ending_scene(state, outcome.ending, deltas)
        end_scene.notes = scene.notes + end_scene.notes
        end_scene.kind = "ending"
        return state, end_scene

    early = _early_ending(state, deltas, scene.notes)
    if early:
        return early
    return state, scene


def lock_route(prev: GameState, route: str) -> Tuple[GameState, Scene]:
    if prev.day != 3 or prev.route is not None:
        raise ValueError("当前不可锁定路线")
    state = prev.clone()
    state.route = route
    choice = next((c for c in ROUTE_CHOICES if c["route"] == route), None)
    scene = Scene(
        kind="route",
        day=prev.day,
        title="主线锁定：%s" % ROUTE_LABEL[route],
        paragraphs=[choice["text"] if choice else ""],
        deltas=[],
        notes=["后续三天的选项与剧情将围绕%s展开，不可回退" % ROUTE_LABEL[route]],
        tone="neutral",
        illust=choice["illust"] if choice else "arrival",
    )
    _scene_log(state, "day", "system", scene)
    return state, scene


def resolve_night(prev: GameState) -> Tuple[GameState, Scene]:
    state = prev.clone()
    rng = Rng(prev.seed, prev.rng_calls)
    paragraphs: List[str] = []
    notes: List[str] = ["夜晚固定消耗：食物 -1，淡水 -1，体力 +3"]

    state.food -= 1
    state.water -= 1
    state.stamina += 3

    if state.diarrhea:
        state.diarrhea = False
        if rng.chance(0.4):
            state.stamina -= 2
            paragraphs.append("半夜有人开始腹痛，一趟趟往海边跑。生水里的东西没有放过你们，第二天所有人的腿都是软的。")
            notes.append("腹泻发作：体力额外 -2")

    if state.injury and state.bandage <= 0:
        state.hp -= 2
        paragraphs.append("伤口没有绷带可换，夜里开始发烫。奶察守到天亮，额头一直贴着伤者的额头。")
        notes.append("伤势未处理：生命 -2")

    pool = NIGHT_POOLS.get(min(state.day, 4), NIGHT_POOLS[1])
    event = rng.weighted(pool)
    result = event.run(state, rng)
    paragraphs.append(result.text)
    if event.id != "night_safe":
        notes.append("夜间事件：%s" % event.title)
    notes += result.notes

    clamp(state)
    state.rng_calls = rng.used
    deltas = diff_deltas(prev, state)

    scene = Scene(
        kind="night",
        day=prev.day,
        title="Day %d 夜晚 · %s" % (prev.day, event.title),
        paragraphs=paragraphs,
        deltas=deltas,
        notes=notes,
        tone="good" if result.good else ("neutral" if event.id == "night_safe" else "bad"),
        illust=result.illust or event.illust,
    )
    _scene_log(state, "night", "event", scene)

    early = _early_ending(state, deltas, notes)
    if early:
        return early

    state.day = prev.day + 1
    state.phase = "day"

    if state.day >= 5:
        return judge_final(state, scene)
    return state, scene


def judge_final(prev: GameState, night_scene: Optional[Scene] = None) -> Tuple[GameState, Scene]:
    state = prev.clone()
    ending_id = decide_ending(state)
    deltas = night_scene.deltas if night_scene else []
    notes = ["终局判定：按淡水 → 食物 → 生命 → 士气 → 主线进度顺序结算"]
    return _finalize(state, ending_id, deltas, notes)


def day_meta(state: GameState):
    return DAY_META[min(state.day, 5)]


def intro_text(state: GameState) -> str:
    return day_intro(state)


def night_notes_text(scene: Scene) -> str:
    return "；".join(scene.notes)


def format_delta(label: str, value: int) -> str:
    return "%s %+d" % (label, value)


__all__ = [
    "Scene",
    "perform_action",
    "lock_route",
    "resolve_night",
    "judge_final",
    "decide_ending",
    "day_meta",
    "intro_text",
    "RESOURCE_LABELS",
]
