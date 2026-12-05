"""效果解释器：把 scenario.py 里声明的原子效果落到状态上。

剧本只声明「发生了什么」，这里统一执行，因此：
- 桌面版（Python）与网页版（TS）跑的是同一份数据、同一套语义；
- 所有数值都经过 state.py 的出口函数，加成不会漏算。

`who` 的取值：
    assigned0 / assigned1   派去干活的人（第一个 / 第二个）
    assigned                所有被派遣的人
    random                  随机一个活人
    captain                 队长
    weakest                 当前生命最低的活人
    all / *                 所有活人
"""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

from .rng import Rng
from .roster import char_name
from .state import (
    GameState,
    add_status,
    alive_members,
    captain_of,
    change_morale,
    change_morale_all,
    clamp,
    cure_status,
    gain_food,
    get_member,
    heal,
    hurt,
)


class EffectCtx:
    """结算上下文：谁在做这件事、用哪个骰子、默认走哪条主线。"""

    def __init__(self, state: GameState, assigned: List[str], rng: Rng, route: Optional[str] = None):
        self.state = state
        self.assigned = [a for a in assigned if get_member(state, a) and get_member(state, a).alive]
        self.rng = rng
        self.route = route


def _pick(ctx: EffectCtx, who: str) -> Optional[str]:
    state = ctx.state
    who = (who or "assigned0").strip()
    if who in ("assigned0", "assigned_0"):
        return ctx.assigned[0] if ctx.assigned else None
    if who in ("assigned1", "assigned_1"):
        if len(ctx.assigned) > 1:
            return ctx.assigned[1]
        return ctx.assigned[0] if ctx.assigned else None
    if who == "captain":
        return captain_of(state).id
    if who == "weakest":
        alive = alive_members(state)
        return min(alive, key=lambda m: (m.hp, m.morale)).id if alive else None
    if who in ("random", "any"):
        alive = alive_members(state)
        return ctx.rng.pick([m.id for m in alive]) if alive else None
    if who in ("all", "*"):
        return None
    return who if get_member(state, who) else None


def _targets(ctx: EffectCtx, who: str) -> List[str]:
    if (who or "") in ("assigned", "assigned_all"):
        return list(ctx.assigned)
    if (who or "") in ("all", "*"):
        return [m.id for m in alive_members(ctx.state)]
    picked = _pick(ctx, who)
    return [picked] if picked else []


def apply_effects(state: GameState, effects: List[dict], ctx: EffectCtx) -> Tuple[List[str], Optional[str]]:
    """执行一组效果，返回（提示列表, 立即触发的结局 id）。"""
    notes: List[str] = []
    forced_ending: Optional[str] = None

    for effect in effects or []:
        if not isinstance(effect, dict):
            continue

        if "add" in effect:
            for key, raw in (effect["add"] or {}).items():
                value = int(raw)
                if key == "food" and value > 0:
                    _, sub = gain_food(state, value)
                    notes.extend(sub)
                elif hasattr(state, key):
                    setattr(state, key, getattr(state, key) + value)

        elif "morale" in effect:
            _, sub = change_morale_all(state, int(effect["morale"]))
            notes.extend(sub)

        elif "morale_one" in effect:
            payload = effect["morale_one"]
            for mid in _targets(ctx, payload.get("who", "assigned0")):
                delta, sub = change_morale(state, mid, int(payload.get("value", 0)))
                notes.extend(sub)

        elif "hurt" in effect:
            payload = effect["hurt"]
            for mid in _targets(ctx, payload.get("who", "assigned0")):
                notes.extend(hurt(state, mid, int(payload.get("amount", 1)), payload.get("reason", "")))

        elif "heal" in effect:
            payload = effect["heal"]
            for mid in _targets(ctx, payload.get("who", "assigned0")):
                notes.extend(heal(state, mid, int(payload.get("amount", 1))))

        elif "status" in effect:
            payload = effect["status"]
            for mid in _targets(ctx, payload.get("who", "assigned0")):
                notes.extend(add_status(state, mid, payload.get("add", "")))

        elif "cure" in effect:
            payload = effect["cure"]
            for mid in _targets(ctx, payload.get("who", "assigned0")):
                notes.extend(cure_status(state, mid, payload.get("remove", "")))

        elif "progress" in effect:
            payload = effect["progress"]
            route = payload.get("route") or ctx.route or state.route
            value = int(payload.get("value", 1))
            if route == "signal":
                state.signal_progress += value
            elif route == "raft":
                state.raft_progress += value

        elif "flag" in effect:
            for key, value in (effect["flag"] or {}).items():
                if hasattr(state, key):
                    setattr(state, key, bool(value))

        elif "chance" in effect:
            payload = effect["chance"]
            if ctx.rng.chance(float(payload.get("p", 0.5))):
                sub, forced = apply_effects(state, payload.get("effects", []), ctx)
                notes.extend(sub)
                forced_ending = forced_ending or forced

        elif "note" in effect:
            text = str(effect["note"])
            if text and text not in notes:
                notes.append(text)

        elif "ending" in effect:
            forced_ending = str(effect["ending"])

        elif "treat_all" in effect:
            notes.extend(_treat_all(state, ctx, worst=False))

        elif "treat_worst" in effect:
            notes.extend(_treat_all(state, ctx, worst=True))

    clamp(state)
    return notes, forced_ending


def _treat_all(state: GameState, ctx: EffectCtx, worst: bool) -> List[str]:
    """集中处理伤病：有绷带就清创，没绷带只能压一压。"""
    notes: List[str] = []
    wounded = [m for m in alive_members(state) if m.wounds()]
    if not wounded:
        notes.append("没有需要处理的伤口")
        return notes
    if worst:
        wounded.sort(key=lambda m: (len(m.wounds()), -m.hp))
        wounded = wounded[:1]
    for member in wounded:
        if state.bandage > 0:
            state.bandage -= 1
            if member.has("injury"):
                cure_status(state, member.id, "injury")
                heal(state, member.id, 2)
                notes.append("%s 的伤口重新包扎了（绷带 -1，生命 +2）" % member.name)
            if member.has("poisoned"):
                cure_status(state, member.id, "poisoned")
                notes.append("%s 的毒被压下去了" % member.name)
            if member.has("fever"):
                cure_status(state, member.id, "fever")
                notes.append("%s 的烧退了" % member.name)
        else:
            notes.append("%s 没有绷带可用，只能忍着" % member.name)
    return notes
