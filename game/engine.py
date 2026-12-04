"""游戏引擎：纯函数式结算，返回 (新状态, 场景)。界面只负责把场景画出来。

与网页版 `src/game/engine.ts` 逻辑一致：
    start_game      → 定队伍、发牌
    perform_action  → 白天选一个行动
    lock_route      → Day3 锁定主线
    resolve_night   → 夜晚固定消耗 + 夜间事件
    judge_final     → Day7 终局判定

每个场景都带 verdict / headline，界面据此在顶部亮一条「结果」，
玩家不用自己算，就知道这一下成了没有、代价是什么。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Optional, Tuple

from .data import (
    DAY_META,
    ENDINGS,
    NIGHT_POOLS,
    ROUTE_LABEL,
    ActionCtx,
    EventResult,
    day_intro,
    ending_text,
    get_action,
    route_choices,
)
from .roster import member_name, random_pair
from .rng import Rng
from .state import (
    GameState,
    SCORE,
    TOTAL_DAYS,
    ability_owner,
    append_log,
    apply_tough_save,
    clamp,
    diff_deltas,
    has_ability,
    status_changes,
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
    verdict: str = "neutral"      # success / mixed / fail / fatal / neutral
    headline: str = ""
    status: List[Tuple[str, bool]] = field(default_factory=list)


def start_game(members: List[str], seed: int) -> GameState:
    """开局：两名队员 + 随机种子。members 由界面随机或玩家自选传入。"""
    state = GameState(seed=seed, members=list(members))
    state.phase = "day"
    state.day = 1
    return state


def auto_pair(seed: int) -> List[str]:
    return random_pair(Rng(seed, 0))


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
        "verdict": scene.verdict,
        "headline": scene.headline,
    })


def decide_ending(state: GameState) -> str:
    """判定优先级：淡水 → 食物 → 重伤 → 士气 → 主线完成度。"""
    if state.water <= 0:
        return "dehydration"
    if state.food <= 0:
        return "starvation"
    if (state.injury or state.fever) and state.hp <= 0:
        return "injury_death"
    if state.morale <= SCORE["morale_break"]:
        return "split"

    if state.route == "signal":
        if state.signal_progress >= SCORE["signal_ready"] and state.signal_stable:
            return "rescue"
        return "signal_lost"
    if state.route == "raft":
        if state.raft_progress >= SCORE["raft_full"] or (
            state.raft_progress >= SCORE["raft_ready"] and state.raft_reinforced
        ):
            return "raft_escape"
        return "raft_lost"
    return "signal_lost"


def _ending_scene(state: GameState, ending_id: str, deltas=None, headline: str = "") -> Scene:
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
        verdict="success" if end.type == "good" else "fatal",
        headline=headline or end.subtitle,
    )


def _finalize(state: GameState, ending_id: str, deltas, notes, headline: str = "") -> Tuple[GameState, Scene]:
    state.phase = "ending"
    state.ending_id = ending_id
    scene = _ending_scene(state, ending_id, deltas, headline)
    scene.notes = list(notes) + scene.notes
    _scene_log(state, "night", "ending", scene)
    return state, scene


def _early_ending(state: GameState, deltas, notes) -> Optional[Tuple[GameState, Scene]]:
    if (
        state.water > 0
        and state.food > 0
        and not ((state.injury or state.fever) and state.hp <= 0)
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
            from .data import COMMON_POOL
            event = rng.weighted(COMMON_POOL)
            return event.run(state, rng)
        return None

    ctx = ActionCtx(rng=rng, exhausted=prev.stamina < action.stamina_cost, draw_common=draw_common)
    outcome = action.resolve(state, ctx)
    save_note = apply_tough_save(state)
    clamp(state)
    state.rng_calls = rng.used

    deltas = diff_deltas(prev, state)
    status = status_changes(prev, state)
    notes = [n for n in outcome.notes if n]
    if save_note:
        notes.append(save_note)
    for proc in state.procs:
        if proc not in notes:
            notes.append(proc)
    state.procs = []

    scene = Scene(
        kind="action",
        day=prev.day,
        title=outcome.title,
        paragraphs=[p for p in outcome.paragraphs if p],
        deltas=deltas,
        notes=notes,
        tone=outcome.tone,
        ending_id=outcome.ending,
        illust=outcome.illust or action.illust,
        verdict=outcome.verdict,
        headline=outcome.headline,
        status=status,
    )
    state.phase = "night"
    _scene_log(state, "day", "ending" if outcome.ending else "action", scene)

    if outcome.ending:
        state.ending_id = outcome.ending
        state.phase = "ending"
        end_scene = _ending_scene(state, outcome.ending, deltas, outcome.headline)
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
    choice = next((c for c in route_choices(state) if c["route"] == route), None)
    scene = Scene(
        kind="route",
        day=prev.day,
        title="主线锁定：%s" % ROUTE_LABEL[route],
        paragraphs=[choice["text"] if choice else ""],
        deltas=[],
        notes=["之后每一天的选项都围绕这条路，不能回头"],
        tone="neutral",
        illust=choice["illust"] if choice else "arrival",
        verdict="neutral",
        headline="方向定了：%s" % ROUTE_LABEL[route],
    )
    _scene_log(state, "day", "system", scene)
    return state, scene


def resolve_night(prev: GameState) -> Tuple[GameState, Scene]:
    state = prev.clone()
    rng = Rng(prev.seed, prev.rng_calls)
    paragraphs: List[str] = []
    notes: List[str] = []

    state.food -= SCORE["night_food"]
    state.water -= SCORE["night_water"]
    rest = SCORE["night_rest"]
    if has_ability(state, "dawn"):
        rest += 2
        notes.append("【报晓】%s 轮流守夜，大家睡得更沉（体力 +2）" %
                     member_name(ability_owner(state, "dawn")))
    state.stamina += rest

    if state.diarrhea:
        state.diarrhea = False
        if rng.chance(0.4):
            state.stamina -= 2
            paragraphs.append("半夜有人开始腹痛，一趟趟往海里跑。生水里的东西没放过任何人，第二天所有人的腿都是软的。")
            notes.append("腹泻还没过去（体力 -2）")

    if state.fever:
        state.hp -= 1
        paragraphs.append("烧了一整夜。湿布换了一盆又一盆，人一直没醒透。")
        notes.append("高烧不退（生命 -1）")

    if state.injury and state.bandage <= 0 and not has_ability(state, "medic"):
        state.hp -= 2
        paragraphs.append("伤口没有绷带可换，夜里开始发烫。有人守着，一直摸伤者的额头。")
        notes.append("伤口没处理（生命 -2）")

    pool = NIGHT_POOLS.get(min(state.day, 6), NIGHT_POOLS[1])
    event = rng.weighted(pool)
    result = event.run(state, rng)
    paragraphs.append(result.text)
    if event.id != "night_safe":
        notes.append("夜里出了事：%s" % event.title)
    notes += [n for n in result.notes if n != "平安过夜"]

    save_note = apply_tough_save(state)
    if save_note:
        notes.append(save_note)
    clamp(state)
    state.rng_calls = rng.used
    deltas = diff_deltas(prev, state)
    status = status_changes(prev, state)
    for proc in state.procs:
        if proc not in notes:
            notes.append(proc)
    state.procs = []

    verdict = "success" if result.good else ("fail" if event.id != "night_safe" else "mixed")
    if state.hp <= 1 and save_note:
        verdict = "fatal"

    scene = Scene(
        kind="night",
        day=prev.day,
        title="Day %d 夜晚 · %s" % (prev.day, event.title),
        paragraphs=paragraphs,
        deltas=deltas,
        notes=notes,
        tone="good" if result.good else ("neutral" if event.id == "night_safe" else "bad"),
        illust=result.illust or event.illust,
        verdict=verdict,
        headline="夜里出事：%s" % event.title if event.id != "night_safe" else "一夜无事",
        status=status,
    )
    _scene_log(state, "night", "event", scene)

    early = _early_ending(state, deltas, notes)
    if early:
        return early

    state.day = prev.day + 1
    state.phase = "day"

    if state.day >= TOTAL_DAYS:
        return judge_final(state, scene)
    return state, scene


def judge_final(prev: GameState, night_scene: Optional[Scene] = None) -> Tuple[GameState, Scene]:
    state = prev.clone()
    ending_id = decide_ending(state)
    deltas = night_scene.deltas if night_scene else []
    notes = ["终局判定：淡水 → 食物 → 生命 → 士气 → 主线完成度"]
    head = {
        "rescue": "光斑被巡逻船看见了",
        "raft_escape": "木筏撑住了最后一道浪",
        "signal_lost": "装置没能撑过这场风暴",
        "raft_lost": "木筏在浪里散了",
    }.get(ending_id, ENDINGS[ending_id].subtitle)
    return _finalize(state, ending_id, deltas, notes, head)


def day_meta(state: GameState):
    return DAY_META[min(state.day, TOTAL_DAYS)]


def intro_text(state: GameState) -> str:
    return day_intro(state)


def night_notes_text(scene: Scene) -> str:
    return "；".join(scene.notes)


def format_delta(label: str, value: int) -> str:
    return "%s %+d" % (label, value)


__all__ = [
    "Scene",
    "start_game",
    "auto_pair",
    "perform_action",
    "lock_route",
    "resolve_night",
    "judge_final",
    "decide_ending",
    "day_meta",
    "intro_text",
    "RESOURCE_LABELS",
]
