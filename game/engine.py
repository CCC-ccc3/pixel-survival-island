"""游戏引擎 v3：派遣 → 结算 → 值夜/分配 → 夜晚，全部是纯函数。

与网页版 `src/game/engine.ts` 逻辑一致：
    start_game(state)                 → 指定三人与队长
    perform_action(state, id, who)    → 队长把活派给谁去做
    lock_route(state, route)          → 第 3 天定主线
    resolve_night(state, watch, ration, watcher) → 值夜 + 分配 + 夜间事件
    judge_final(state)                → 第 12 夜之后判定

v3 的关键设计：
- 成败取决于「派谁去」。行动卡声明需要的本事，被派去的人的本事分越高、
  服从度越好，成功率越高；负面能力（莽撞、慢性子）会在同一处生效。
- 士气下沉到个人。每人每晚结算自己的伤病与服从度，服从度低会偷东西、会走人。
- 结局按「活下来几个人」分好 / 遗憾 / 坏三档。
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from .data import (
    DAY_META,
    ENDINGS,
    EVENTS,
    RATION_OPTIONS,
    ROUTE_LABEL,
    WATCH_OPTIONS,
    Action,
    day_intro,
    ending_text,
    ending_tier,
    get_action,
    get_day_actions,
    lock_reason,
    route_choices,
    TIER_LABEL,
)
from .effects import EffectCtx, apply_effects
from .rng import Rng
from .roster import CAPTAIN_MORALE_BONUS, best_for, char_name, minus_key, plus_key, random_trio, skill_score
from .state import (
    GameState,
    HP_CAP,
    SCORE,
    STATUS_LABELS,
    TOTAL_DAYS,
    add_status,
    alive_ids,
    alive_members,
    apply_tough_saves,
    captain_of,
    change_morale,
    change_morale_all,
    clamp,
    crew_ids,
    cure_status,
    diff_deltas,
    get_member,
    heal,
    hurt,
    make_crew,
    obedience,
    status_changes,
    team_morale,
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
    tier: str = ""                # 结局档位：good / regret / bad
    assigned: List[str] = field(default_factory=list)
    crew_status: List[dict] = field(default_factory=list)   # 结算后的三人状态快照


def crew_snapshot(state: GameState) -> List[dict]:
    """给弹窗右侧「队伍状态」用：三个人的士气、生命、伤病。"""
    out: List[dict] = []
    for m in state.crew:
        out.append({
            "name": m.name,
            "morale": m.morale,
            "hp": m.hp,
            "alive": m.alive,
            "captain": m.id == state.captain,
            "statuses": [STATUS_LABELS[k] for k in STATUS_LABELS if m.has(k)],
        })
    return out


# ---------------------------------------------------------------- 开局
def start_game(ids: List[str], captain: Optional[str], seed: int) -> GameState:
    """三个人 + 一名队长。队长士气比队员高 15 点（CAPTAIN_MORALE_BONUS）。"""
    crew_ids_in = list(dict.fromkeys(ids))[:3]
    if len(crew_ids_in) < 3:
        raise ValueError("需要三名角色，实际 %d 名" % len(crew_ids_in))
    cap = captain if captain in crew_ids_in else crew_ids_in[0]
    state = GameState(seed=seed, captain=cap, crew=make_crew(crew_ids_in, cap))
    state.day = 1
    state.phase = "day"
    return state


def auto_trio(seed: int) -> List[str]:
    return random_trio(Rng(seed, 0))


def auto_captain(ids: List[str]) -> str:
    return ids[0] if ids else "naiwa"


# ---------------------------------------------------------------- 派遣
def dispatch_options(state: GameState, action: Action) -> List[dict]:
    """给界面用：每个活人能不能被派、派去的加成是多少。"""
    options: List[dict] = []
    for member in alive_members(state):
        points = skill_score(member.id, action.skill)
        bad: List[str] = []
        if minus_key(member.id) == "clumsy" and action.skill in ("scavenge", "climb"):
            bad.append("干不了这种细活")
        if minus_key(member.id) == "slow":
            bad.append("体力 +1")
        options.append(
            {
                "id": member.id,
                "name": member.name,
                "points": points,
                "warn": "、".join(bad),
                "obedience": obedience(member),
            }
        )
    return options


def can_dispatch(state: GameState, action: Action, assigned: List[str]) -> Optional[str]:
    """检查这次派遣能不能成立，能就返回 None，不能返回原因。"""
    alive = alive_ids(state)
    picked = [a for a in assigned if a in alive]
    if not picked:
        return "得派至少一个人"
    if len(picked) > action.max_workers:
        return "这件事最多 %d 个人一起做" % action.max_workers
    if action.min_workers >= 2 and len(picked) < 2:
        return "这件事一个人干不了，得两个人"
    for mid in picked:
        if minus_key(mid) == "clumsy" and action.skill in ("scavenge", "climb") and len(picked) == 1:
            return "%s 干不了这种细活，得有人搭手" % char_name(mid)
    captain = captain_of(state)
    if captain.morale < SCORE["captain_broken"] and any(mid != captain.id for mid in picked):
        return "队长已经喊不动人了，只有他自己还愿意动"
    if len(picked) >= 2 and captain.morale < SCORE["captain_weak"]:
        return "队长士气太低，队员只肯听一半的话"
    return None


def success_chance(state: GameState, action: Action, assigned: List[str]) -> float:
    points = sum(skill_score(mid, action.skill) for mid in assigned)
    ob = [obedience(get_member(state, mid)) for mid in assigned if get_member(state, mid)]
    avg_ob = sum(ob) / len(ob) if ob else 50
    efficiency = 0.55 + avg_ob / 220.0
    p = (action.chance + 0.09 * points) * efficiency + 0.05
    return max(0.05, min(0.96, p))


def _dispatch_note(state: GameState, action: Action, assigned: List[str]) -> str:
    parts: List[str] = []
    for mid in assigned:
        points = skill_score(mid, action.skill)
        tag = action.skill and ("%s %+d" % (action.skill_label, points)) or "无对口"
        parts.append("%s（%s）" % (char_name(mid), tag))
    return "派遣：%s → 《%s》" % ("、".join(parts), action.title)


# ---------------------------------------------------------------- 行动
def perform_action(prev: GameState, action_id: str, assigned: Optional[List[str]] = None) -> Tuple[GameState, Scene]:
    action = get_action(action_id)
    if action is None:
        raise ValueError("没有这个行动：%s" % action_id)
    if prev.phase != "day":
        raise ValueError("现在不是白天")

    reason = lock_reason(prev, action)
    if reason:
        raise ValueError(reason)

    alive = alive_ids(prev)
    picked = [a for a in (assigned or []) if a in alive]
    if not picked:
        best = best_for(action.skill, alive) if action.skill else None
        picked = [best or alive[0]]

    blocked = can_dispatch(prev, action, picked)
    if blocked:
        raise ValueError(blocked)

    state = prev.clone()
    rng = Rng(prev.seed, prev.rng_calls)
    notes: List[str] = [_dispatch_note(state, action, picked)]
    state.last_assigned = list(picked)

    # 体力：基础消耗 + 慢性子 +1；不够就硬撑，直接走失败分支
    cost = action.stamina_cost
    if any(minus_key(mid) == "slow" for mid in picked):
        slow_name = next(char_name(mid) for mid in picked if minus_key(mid) == "slow")
        cost += 1
        notes.append("【慢性子】%s 慢，这件事多花 1 点体力" % slow_name)
    exhausted = state.stamina < cost
    state.stamina -= cost
    if exhausted:
        notes.append("体力本来就不够，硬撑着做完，手一直在抖")

    p = 0.12 if exhausted else success_chance(state, action, picked)
    good = rng.chance(p)

    ctx = EffectCtx(state, picked, rng, route=state.route)
    branch = action.ok if good else action.bad
    sub, forced = apply_effects(state, branch.get("effects", []), ctx)
    notes.extend(sub)

    # 莽撞：涉险行动额外受伤
    reckless = [mid for mid in picked if minus_key(mid) == "reckless"]
    if reckless and action.skill in ("hunt", "climb", "swim"):
        name = char_name(reckless[0])
        for _ in reckless:
            if rng.chance(0.15):
                notes.append("【莽撞】%s 冲得太靠前" % name)
                notes.extend(hurt(state, reckless[0], 1, "冲得太靠前"))
                notes.extend(add_status(state, reckless[0], "injury"))

    # 危险行动里，急救能力会自动处理一次伤口
    _auto_medic(state, picked, notes, rng)

    _reap(state, notes)
    apply_tough_saves(state)
    _reap(state, notes)
    clamp(state)
    state.rng_calls = rng.used

    deltas = diff_deltas(prev, state)
    status = status_changes(prev, state)
    state.procs = []

    scene = Scene(
        kind="action",
        day=prev.day,
        title=branch.get("headline") or action.title,
        paragraphs=[p for p in (branch.get("text") or [action.title]) if p],
        deltas=deltas,
        notes=notes,
        tone="good" if good else "bad",
        illust=branch.get("illust") or action.illust,
        verdict=branch.get("verdict", "success" if good else "fail"),
        headline=branch.get("headline", ""),
        status=status,
        assigned=list(picked),
        crew_status=crew_snapshot(state),
    )
    state.phase = "night"

    if forced:
        state.ending_id = forced
        state.phase = "ending"
        return state, _ending_scene(state, forced, deltas, notes)

    early = _early_ending(state, deltas, notes)
    if early:
        return early
    return state, scene


def _auto_medic(state: GameState, picked: List[str], notes: List[str], rng: Rng) -> None:
    """队里有【急救】且今天没人受伤，就顺手处理一个人的伤口。"""
    medic_id = next((mid for mid in crew_ids(state) if plus_key(mid) == "medic" and get_member(state, mid).alive), None)
    if not medic_id:
        return
    if rng.chance(0.25):
        return
    wounded = [m for m in alive_members(state) if m.has("injury") or m.has("poisoned")]
    if not wounded:
        return
    target = wounded[0]
    for key in ("injury", "poisoned"):
        if target.has(key):
            notes.extend(cure_status(state, target.id, key))
            notes.append("【急救】%s 把 %s 的%s处理了，绷带没动" % (char_name(medic_id), target.name, STATUS_LABELS[key]))
            if key == "injury":
                heal(state, target.id, 2)
            break


# ---------------------------------------------------------------- 路线
def lock_route(prev: GameState, route: str) -> Tuple[GameState, Scene]:
    if prev.day != 3 or prev.route is not None:
        raise ValueError("当前不可锁定路线")
    state = prev.clone()
    state.route = route
    choice = next((c for c in route_choices(state) if c["route"] == route), None)
    captain = captain_of(state)
    scene = Scene(
        kind="route",
        day=prev.day,
        title="主线锁定：%s" % ROUTE_LABEL[route],
        paragraphs=[choice["text"] if choice else ""],
        notes=["之后每一天的选项都围绕这条路，不能回头", "队长：%s" % captain.name],
        tone="neutral",
        illust=choice["illust"] if choice else "arrival",
        verdict="neutral",
        headline="方向定了：%s" % ROUTE_LABEL[route],
    )
    return state, scene


# ---------------------------------------------------------------- 夜晚
DETECTABLE = {"night_beast", "night_supply_loss", "night_rat", "night_storm"}


def resolve_night(
    prev: GameState,
    watch: str = "none",
    ration: str = "fair",
    watcher: Optional[str] = None,
) -> Tuple[GameState, Scene]:
    """一整夜：分口粮 → 伤病恶化 → 值夜 → 夜间事件 → 服从度 → 恢复 → 天亮。"""
    state = prev.clone()
    rng = Rng(prev.seed, prev.rng_calls)
    paragraphs: List[str] = []
    notes: List[str] = []
    days = min(prev.day, TOTAL_DAYS)

    alive = alive_members(state)
    if not alive:
        return judge_final(state)

    # ---------------- 1. 分配口粮
    eat_notes = _ration(state, ration, notes, rng)
    notes.extend(eat_notes)

    # ---------------- 2. 伤病恶化
    for member in alive_members(state):
        notes.extend(_status_toll(state, member, rng))

    # ---------------- 3. 值夜
    effective_watch, watcher_id, watch_notes = _resolve_watch(state, watch, watcher, rng)
    notes.extend(watch_notes)
    state.night_watch = watcher_id if effective_watch else None

    # ---------------- 4. 夜间事件
    pool = [
        e for e in EVENTS
        if e.get("night") and int(e.get("minDay", 1)) <= days <= int(e.get("maxDay", TOTAL_DAYS))
    ]
    if not pool:
        pool = [e for e in EVENTS if e["id"] == "night_safe"]
    event = rng.weighted(pool)

    detected = False
    if effective_watch and event["id"] in DETECTABLE:
        watcher_member = get_member(state, watcher_id) if watcher_id else None
        skill = bool(watcher_member and plus_key(watcher_member.id) == "watch")
        if rng.chance(0.85 if skill else 0.6):
            detected = True

    ctx = EffectCtx(state, [watcher_id] if watcher_id else [], rng, route=state.route)
    if detected:
        notes.append("【值夜】%s 提前发现了「%s」，把损失挡了下来" % (char_name(watcher_id), event["title"]))
        sub, forced = apply_effects(state, [{"morale": 1}], ctx)
    else:
        sub, forced = apply_effects(state, event.get("effects", []), ctx)
        if event["id"] != "night_safe":
            notes.append("夜里出事：%s" % event["title"])
    notes.extend(sub)
    paragraphs.append(event.get("text", ""))
    if detected:
        paragraphs.append("守夜的人听到了动静，提着棍子绕营地走了一圈。那东西没有再回来。")

    # ---------------- 5. 服从度：偷东西 / 走人
    notes.extend(_obedience_check(state, effective_watch, watcher_id, rng))

    # ---------------- 6. 恢复
    rest = SCORE["night_rest"]
    if plus_key(state.captain) == "dawn" or any(plus_key(m.id) == "dawn" for m in alive_members(state)):
        rest += 2
        notes.append("【报晓】%s 守到最后，天亮得比谁都早（体力 +2）" % char_name(_plus_owner(state, "dawn")))
    if watch == "none":
        rest += 1
    if effective_watch and watcher_id:
        watcher_member = get_member(state, watcher_id)
        if watcher_member and plus_key(watcher_member.id) == "dawn":
            notes.append("【报晓】%s 值了一夜，第二天照样精神" % watcher_member.name)
        else:
            rest -= 1
            state.stamina -= 2
    state.stamina += rest

    # 疲劳：昨天被派出去的人 +1，其余人 -1
    for member in alive_members(state):
        if member.id in (prev.last_assigned or []):
            member.fatigue = min(8, member.fatigue + 1)
        else:
            member.fatigue = max(0, member.fatigue - 1)

    _reap(state, notes)
    apply_tough_saves(state)
    _reap(state, notes)
    clamp(state)
    state.rng_calls = rng.used

    deltas = diff_deltas(prev, state)
    status = status_changes(prev, state)
    for proc in state.procs:
        if proc not in notes:
            notes.append(proc)
    state.procs = []

    if not notes:
        notes.append("一夜无事")

    verdict = "success" if event.get("tone") == "good" else ("mixed" if detected or event["id"] == "night_safe" else "fail")
    if any(not m.alive for m in state.crew) and all(not m.alive for m in prev.crew if m.alive):
        verdict = "fatal"

    scene = Scene(
        kind="night",
        day=prev.day,
        title="Day %d 夜晚 · %s" % (prev.day, "被提前发现" if detected else event["title"]),
        paragraphs=[p for p in paragraphs if p],
        deltas=deltas,
        notes=notes,
        tone="good" if event.get("tone") == "good" else ("neutral" if event["id"] == "night_safe" else "bad"),
        illust=event.get("illust", "campfire"),
        verdict=verdict,
        headline=("守夜拦下了：%s" % event["title"]) if detected else event.get("headline", "一夜无事"),
        status=status,
        crew_status=crew_snapshot(state),
    )

    if forced:
        state.ending_id = forced
        return state, _ending_scene(state, forced, deltas, notes)

    early = _early_ending(state, deltas, notes)
    if early:
        return early

    state.day = prev.day + 1
    state.phase = "day"
    if state.day > TOTAL_DAYS:
        return judge_final(state, scene)
    return state, scene


def _plus_owner(state: GameState, key: str) -> str:
    for m in alive_members(state):
        if plus_key(m.id) == key:
            return m.id
    return state.captain


def _ration(state: GameState, ration: str, notes: List[str], rng: Rng) -> List[str]:
    """分口粮：够就人人有份，不够就按优先级有人挨饿。

    fair    平均分：全员一起吃，谁也别多
    captain 队长先吃：队长一定吃饱，不够时队员先饿
    weak    伤病优先：伤得最重的先吃
    """
    out: List[str] = []
    alive = alive_members(state)
    n = len(alive)
    if n == 0:
        return out

    # 【贪凉】先扣掉额外那份水
    for m in alive:
        if minus_key(m.id) == "chill":
            if state.water > 0:
                state.water -= 1
            out.append("【贪凉】%s 半夜渴醒，又多喝了 1 份水" % m.name)

    per_food = SCORE["night_food"]
    per_water = SCORE["night_water"]
    food_portions = min(n, state.food // per_food)
    water_portions = min(n, state.water // per_water)
    state.food -= food_portions * per_food
    state.water -= water_portions * per_water

    if ration == "captain":
        order = sorted(alive, key=lambda m: 0 if m.id == state.captain else 1)
    elif ration == "weak":
        order = sorted(alive, key=lambda m: (m.hp, -len(m.wounds())))
    else:
        order = list(alive)

    hungry = order[food_portions:]
    thirsty = order[water_portions:]

    for m in hungry:
        extra = -4 if (ration == "captain" and m.id != state.captain) else (-3 if ration == "weak" else -1)
        change_morale(state, m.id, -6 + extra)
        out.extend(hurt(state, m.id, 1, "饿了一夜"))
        out.append("%s 今晚没分到食物（士气 %d，生命 -1）" % (m.name, -6 + extra))

    for m in thirsty:
        change_morale(state, m.id, -5)
        out.extend(hurt(state, m.id, 1, "渴了一夜"))
        out.append("%s 今晚没分到淡水（士气 -5，生命 -1）" % m.name)

    if not hungry and not thirsty:
        if ration == "captain":
            captain = captain_of(state)
            change_morale(state, captain.id, 3)
            for m in alive:
                if m.id != captain.id:
                    change_morale(state, m.id, -1)
            out.append("队长先吃，%s 多一份，其余人心里有数" % captain.name)
        elif ration == "weak":
            target = min(alive, key=lambda m: (m.hp, -len(m.wounds())))
            change_morale(state, target.id, 3)
            heal(state, target.id, 1)
            out.append("伤病优先：%s 多分了一份，还多喝了一口水" % target.name)
        else:
            change_morale_all(state, 1)
            out.append("人人有份，吃得不多但没人被落下")
    return out



def _status_toll(state: GameState, member, rng: Rng) -> List[str]:
    """每夜按状态扣代价。"""
    notes: List[str] = []
    if member.has("injury"):
        notes.extend(hurt(state, member.id, 1, "伤口没处理"))
    if member.has("poisoned"):
        notes.extend(hurt(state, member.id, 2, "毒没解"))
        change_morale(state, member.id, -3)
    if member.has("fever"):
        notes.extend(hurt(state, member.id, 2, "高烧"))
    if member.has("heatstroke"):
        change_morale(state, member.id, -2)
    if member.has("sick"):
        change_morale(state, member.id, -2)
        others = [m for m in alive_members(state) if m.id != member.id]
        if others and rng.chance(0.15):
            target = rng.pick(others)
            notes.extend(add_status(state, target.id, "sick"))
            notes.append("%s 咳了一夜，%s 第二天也开始咳" % (member.name, target.name))
    if member.has("disabled"):
        change_morale(state, member.id, -3)
    return notes


def _resolve_watch(state: GameState, watch: str, watcher: Optional[str], rng: Rng) -> Tuple[bool, Optional[str], List[str]]:
    notes: List[str] = []
    if watch == "none":
        notes.append("今晚没人守夜，所有人都睡死了")
        return False, None, notes
    if watch == "random":
        alive = alive_members(state)
        picked = rng.pick(alive)
        if rng.chance(0.3):
            change_morale(state, picked.id, -3)
            notes.append("轮到 %s 守夜，可他靠着棚柱睡着了（等于没人守）" % picked.name)
            return False, picked.id, notes
        notes.append("轮到 %s 守夜，他撑住了" % picked.name)
        return True, picked.id, notes
    # 指定人；没指定就挑最会守夜的
    alive = alive_members(state)
    if watcher and get_member(state, watcher) and get_member(state, watcher).alive:
        picked = get_member(state, watcher)
    else:
        ranked = sorted(alive, key=lambda m: (-skill_score(m.id, "watch"), m.fatigue))
        picked = ranked[0]
    if plus_key(picked.id) == "watch":
        notes.append("【报晓】%s 值夜，风一起他就抬头" % picked.name)
    else:
        notes.append("%s 抱着棍子守了一夜" % picked.name)
    return True, picked.id, notes


def _obedience_check(state: GameState, watching: bool, watcher_id: Optional[str], rng: Rng) -> List[str]:
    """服从度低：偷物资；更低：直接走人。"""
    notes: List[str] = []
    for member in alive_members(state):
        ob = obedience(member)
        if ob < SCORE["obedience_flee"] and rng.chance(0.45):
            member.alive = False
            member.fled = True
            take = min(1, state.food)
            state.food -= take
            notes.append("%s 半夜走了，带走了 %d 份食物。没人去追。" % (member.name, take))
            change_morale_all(state, -6)
            continue
        if ob < SCORE["obedience_steal"]:
            chance = (SCORE["obedience_steal"] - ob) / 100.0
            if minus_key(member.id) == "lightfinger":
                chance *= 2
                notes.append("【手快】%s 的手在粮袋上停了一下" % member.name)
            if not rng.chance(chance):
                continue
            if watching and watcher_id and watcher_id != member.id:
                change_morale(state, member.id, -8)
                notes.append("%s 想动粮袋，被 %s 当场抓住（士气 -8）" % (member.name, char_name(watcher_id)))
                continue
            kind = rng.pick(["food", "bandage", "water"])
            if getattr(state, kind) > 0:
                setattr(state, kind, getattr(state, kind) - 1)
                notes.append("%s 偷吃了 1 份%s" % (member.name, {"food": "食物", "bandage": "绷带", "water": "淡水"}[kind]))
    return notes


def _reap(state: GameState, notes: List[str]) -> None:
    """生命归零的人离场；其他人掉士气。"""
    for member in state.crew:
        if member.alive and member.hp <= 0:
            member.alive = False
            member.statuses = {}
            notes.append("%s 没能撑住" % member.name)
            for other in alive_members(state):
                change_morale(state, other.id, -12)
            notes.append("看着同伴不动了，剩下的人一夜没说话")


# ---------------------------------------------------------------- 结局
def decide_ending(state: GameState) -> str:
    alive = alive_members(state)
    if not alive:
        if all(m.fled for m in state.crew):
            return "split"
        if state.water <= 0:
            return "dehydration"
        if state.food <= 0:
            return "starvation"
        return "injury_death"

    if state.route == "signal":
        escaped = state.signal_progress >= SCORE["signal_ready"] and state.signal_stable
        if escaped:
            return "rescue"
    if state.route == "raft":
        escaped = state.raft_progress >= SCORE["raft_full"] or (
            state.raft_progress >= SCORE["raft_ready"] and state.raft_reinforced
        )
        if escaped:
            return "raft_escape"

    fled = [m for m in state.crew if m.fled]
    if fled and len(alive) <= 1:
        return "split"
    if team_morale(state) <= 20 and len(alive) < 3:
        return "split"
    if state.route == "raft":
        return "raft_lost"
    return "signal_lost"


def _ending_scene(state: GameState, ending_id: str, deltas=None, notes=None) -> Scene:
    end = ENDINGS[ending_id]
    tier = ending_tier(ending_id, state)
    base_tier = end.get("tier", "regret")
    subtitle = end["subtitle"]
    alive_count = len(alive_members(state))
    if base_tier == "good" and tier == "regret":
        subtitle = "只回来了 %d 个人" % alive_count if alive_count > 1 else "只有一个人回来了"
    return Scene(
        kind="ending",
        day=state.day,
        title=end["title"],
        paragraphs=[ending_text(ending_id, state)],
        deltas=list(deltas or []),
        notes=list(notes or []) + ["%s · %s" % (TIER_LABEL[tier], end["subtitle"])],
        tone="good" if tier == "good" else ("neutral" if tier == "regret" else "grim"),
        ending_id=ending_id,
        illust=end["illust"],
        verdict="success" if tier == "good" else ("mixed" if tier == "regret" else "fatal"),
        headline=subtitle,
        tier=tier,
        crew_status=crew_snapshot(state),
    )


def _early_ending(state: GameState, deltas, notes) -> Optional[Tuple[GameState, Scene]]:
    """只有「一个人都不剩」才提前收场；食物/淡水见底要靠伤病慢慢磨，
    这样分配口粮和救人还有意义。"""
    if alive_members(state):
        return None
    ending_id = decide_ending(state)
    state.phase = "ending"
    state.ending_id = ending_id
    scene = _ending_scene(state, ending_id, deltas, notes)
    return state, scene


def judge_final(prev: GameState, night_scene: Optional[Scene] = None) -> Tuple[GameState, Scene]:
    state = prev.clone()
    ending_id = decide_ending(state)
    deltas = night_scene.deltas if night_scene else []
    notes = ["终局判定：活下来的人 → 主线完成度 → 士气"]
    state.phase = "ending"
    state.ending_id = ending_id
    scene = _ending_scene(state, ending_id, deltas, notes)
    return state, scene


# ---------------------------------------------------------------- 小工具
def day_meta(state: GameState):
    return DAY_META[min(state.day, TOTAL_DAYS)]


def intro_text(state: GameState) -> str:
    return day_intro(state)


def night_notes_text(scene: Scene) -> str:
    return "；".join(scene.notes)


def format_delta(label: str, value: int) -> str:
    return "%s %+d" % (label, value)


def watch_option(option_id: str) -> Optional[dict]:
    return next((o for o in WATCH_OPTIONS if o["id"] == option_id), None)


def ration_option(option_id: str) -> Optional[dict]:
    return next((o for o in RATION_OPTIONS if o["id"] == option_id), None)


__all__ = [
    "Scene",
    "start_game",
    "auto_trio",
    "auto_captain",
    "dispatch_options",
    "can_dispatch",
    "success_chance",
    "perform_action",
    "lock_route",
    "resolve_night",
    "judge_final",
    "decide_ending",
    "day_meta",
    "intro_text",
    "watch_option",
    "ration_option",
]
