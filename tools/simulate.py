"""批量压测：用两种打法各跑 N 局，看结局分布与死亡人数。

    python tools/simulate.py 400 both
    python tools/simulate.py 400 chain
    python tools/simulate.py 400 random

「目标导向」= 每天优先推主线卡、派人派最对口的、值夜、伤病优先。
「乱点」= 随机抽行动、随机派人、不守夜、平均分。
两者差距就是「这个游戏有没有策略空间」的量化答案。
"""

from __future__ import annotations

import os
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from game.data import ENDINGS, ending_tier, get_day_actions, lock_reason  # noqa: E402
from game.engine import (  # noqa: E402
    can_dispatch,
    dispatch_options,
    lock_route,
    perform_action,
    resolve_night,
    start_game,
)
from game.roster import random_trio  # noqa: E402
from game.rng import Rng  # noqa: E402
from game.state import TOTAL_DAYS, alive_members  # noqa: E402


def _pick_team(rng: Rng):
    ids = random_trio(rng)
    return ids, ids[0]


def _assign(state, action, policy, rng: Rng):
    options = dispatch_options(state, action)
    if not options:
        return []
    if policy == "random":
        size = 1 if action.max_workers < 2 else rng.randint(2) + 1
        pool = list(options)
        first = rng.pick(pool)
        picked = [first["id"]]
        if size > 1:
            rest = [o["id"] for o in pool if o["id"] != first["id"]]
            if rest and can_dispatch(state, action, picked + [rng.pick(rest)]) is None:
                picked.append(rng.pick(rest))
        return picked

    ranked = sorted(options, key=lambda o: (-o["points"], -o["obedience"]))
    best = [ranked[0]["id"]]
    if action.max_workers >= 2 and len(ranked) > 1:
        two = best + [ranked[1]["id"]]
        if can_dispatch(state, action, two) is None:
            return two
    return best


YIELD = {
    "p-water": ("water",),
    "p-food": ("food",),
    "p-scavenge": ("wood", "vine", "mirror", "bandage"),
    "p-build": ("shelter",),
    "p-treat": (),
    "p-rest": ("stamina",),
}


def _choose_action(state, policy, rng: Rng):
    all_today = get_day_actions(state)
    actions = [a for a in all_today if not lock_reason(state, a)]
    if not actions:
        return None
    if policy == "random":
        return rng.pick(actions)

    # 目标导向：能推主线就推主线；主线被材料卡住，就先去补那样材料
    story = [a for a in actions if a.id[0] in ("s", "r", "d")]
    if story:
        return story[0]

    blocked = [a for a in all_today if lock_reason(state, a)]
    missing = []
    for action in blocked:
        missing.extend(k for k, need in action.lock.items() if getattr(state, k, 0) < need)
    if missing:
        want = missing[0]
        for action in actions:
            if want in YIELD.get(action.id, ()):
                return action
    pools = [a for a in actions if a.id.startswith("p-")]
    return pools[0] if pools else actions[0]


def play_one(seed: int, policy: str = "chain") -> dict:
    rng = Rng(seed, 0)
    ids, captain = _pick_team(rng)
    state = start_game(ids, captain, seed)
    route = ("signal" if seed % 2 else "raft") if policy == "chain" else ("raft" if seed % 2 else "signal")

    steps = 0
    while state.phase != "ending" and steps < 60:
        steps += 1
        if state.day == 3 and state.route is None:
            state, _ = lock_route(state, route)

        action = _choose_action(state, policy, rng)
        if action is None:
            state, _ = resolve_night(state, "none", "fair")
            continue
        assigned = _assign(state, action, policy, rng)
        try:
            state, _ = perform_action(state, action.id, assigned)
        except ValueError:
            state, _ = resolve_night(state, "none", "fair")
            continue
        if state.phase == "ending":
            break
        if policy == "chain":
            state, _ = resolve_night(state, "watch", "weak")
        else:
            state, _ = resolve_night(state, "random", "fair")

    alive = len(alive_members(state))
    tier = ending_tier(state.ending_id, state) if state.ending_id else "none"
    return {
        "seed": seed,
        "ending": state.ending_id or "none",
        "tier": tier,
        "day": min(state.day, TOTAL_DAYS),
        "alive": alive,
        "fled": len([m for m in state.crew if m.fled]),
    }


TIER_LABEL = {"good": "好结局", "regret": "遗憾", "bad": "坏结局", "none": "未结束"}


def run(count: int, policy: str):
    results = [play_one(i + 1, policy) for i in range(count)]
    tiers = Counter(r["tier"] for r in results)
    endings = Counter(r["ending"] for r in results)
    days = [r["day"] for r in results]
    alive = Counter(r["alive"] for r in results)

    label = {"chain": "目标导向", "random": "乱点"}.get(policy, policy)
    print("=" * 58)
    print("%s · %d 局" % (label, count))
    print("  平均存活 %.1f 天（最早 %d / 最晚 %d）" % (sum(days) / len(days), min(days), max(days)))
    for tier in ("good", "regret", "bad", "none"):
        if tiers.get(tier):
            print("  %-6s %5.1f%%  (%d)" % (TIER_LABEL[tier], tiers[tier] * 100.0 / count, tiers[tier]))
    print("  活下来的人数：" + "，".join("%d 人 %d 局" % (k, v) for k, v in sorted(alive.items(), reverse=True)))
    print("  结局明细：")
    for ending_id, hits in endings.most_common():
        title = ENDINGS.get(ending_id, {}).get("title", ending_id)
        print("    %-14s %5.1f%%  %s" % (ending_id, hits * 100.0 / count, title))
    return tiers


def main():
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 300
    mode = sys.argv[2] if len(sys.argv) > 2 else "both"
    if mode in ("chain", "both"):
        run(count, "chain")
    if mode in ("random", "both"):
        run(count, "random")


if __name__ == "__main__":
    main()
