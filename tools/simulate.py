"""无界面批量模拟：批量打局，统计结局分布与崩溃情况。

    python tools/simulate.py 2000            # 两种打法各跑一遍
    python tools/simulate.py 2000 chain      # 只跑目标导向打法
    python tools/simulate.py 2000 random     # 只跑乱点打法

两种打法故意保留差异：
  random  完全乱点，代表"第一次玩、还没搞懂规则的人"——用来压测崩溃与死锁；
  chain   目标导向，代表"看懂要求后按主线推进的人"——用来看游戏到底能不能赢。
好结局如果连 chain 都拿不到，说明设计有死结，不是难度问题。
"""

from __future__ import annotations

import os
import random
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from game.data import ENDINGS, get_day_actions
from game.engine import auto_pair, decide_ending, lock_route, perform_action, resolve_night
from game.rng import Rng
from game.state import SCORE, GameState

# 目标导向打法用：开局前先想好走哪条线，前两天据此准备材料
_INTENT = {"route": "signal"}

HEAL_WORDS = ("救", "伤", "养", "停", "守")
SUPPLY_WORDS = ("囤", "吃", "林", "礁")

# 主线推进动作按 id 认，不按标题猜，免得"抢修/抢救"这类动作被误当成建造
SIGNAL_BUILD = ("d3-signal-a", "d4-signal-a", "d6-signal-a")
SIGNAL_STABLE = ("d4-signal-b", "d6-signal-a")
RAFT_BUILD = ("d3-raft-a", "d4-raft-a", "d5-raft-b")
RAFT_REINFORCE = ("d6-raft-b",)


def _live(state: GameState):
    return [a for a in get_day_actions(state) if not (a.lock and a.lock(state))]


def _chain_pick(state: GameState, actions):
    """目标导向：先保命，再推进主线，最后补物资。"""
    if state.water <= 3:
        for a in actions:
            if "水" in a.title or "囤" in a.title:
                return a
    if state.injury or state.fever or state.hp <= 5:
        for a in actions:
            if any(k in a.title for k in HEAL_WORDS):
                return a
    if state.morale <= 25:
        for a in actions:
            if "人心" in a.title or "停" in a.title:
                return a
    if state.route is None and _INTENT["route"] == "signal" and state.mirror < 2:
        for a in actions:
            if "礁" in a.title:
                return a
    if state.route is None and _INTENT["route"] == "raft" and state.vine < 3:
        for a in actions:
            if "雨林" in a.title or "林子" in a.title:
                return a
    if state.route == "signal":
        if state.signal_progress < SCORE["signal_ready"]:
            for a in actions:
                if a.id in SIGNAL_BUILD:
                    return a
        if not state.signal_stable:
            for a in actions:
                if a.id in SIGNAL_STABLE:
                    return a
    if state.route == "raft":
        if state.raft_progress < SCORE["raft_ready"]:
            for a in actions:
                if a.id in RAFT_BUILD:
                    return a
        if state.day >= 6 and not state.raft_reinforced:
            for a in actions:
                if a.id in RAFT_REINFORCE:
                    return a
        if state.raft_progress < SCORE["raft_full"] and state.day <= 5:
            for a in actions:
                if a.id in RAFT_BUILD:
                    return a
    for a in actions:
        if any(k in a.title for k in SUPPLY_WORDS):
            return a
    return actions[0]


def _random_pick(state: GameState, actions, rng: Rng):
    return rng.pick(actions)


def play_one(seed: int, policy: str = "chain", intent: str | None = None) -> str:
    members = auto_pair(seed)
    plan = intent or ("signal" if seed % 2 else "raft")
    _INTENT["route"] = plan
    state = GameState(seed=seed, members=members)
    rng = Rng(seed ^ 0x5F3759DF)
    picker = _random_pick if policy == "random" else _chain_pick

    guard = 0
    while state.phase != "ending" and guard < 40:
        guard += 1
        if state.day == 3 and state.route is None:
            route = ("signal" if rng.chance(0.5) else "raft") if policy == "random" else plan
            state, _ = lock_route(state, route)
            continue
        actions = _live(state)
        if not actions:
            return "stuck_day%d" % state.day
        if policy == "random":
            pick = picker(state, actions, rng)
        else:
            pick = picker(state, actions)
        state, scene = perform_action(state, pick.id)
        if state.phase == "ending":
            break
        state, _ = resolve_night(state)

    if state.phase != "ending":
        return decide_ending(state)
    return state.ending_id or decide_ending(state)


def report(total: int, policy: str) -> None:
    base = random.randint(1, 2 ** 30)
    counts = Counter()
    days = []
    for i in range(total):
        seed = base + i
        counts[play_one(seed, policy)] += 1
        days.append(seed)

    label = "乱点" if policy == "random" else "目标导向"
    print("\n[%s] %d 局" % (label, total))
    print("-" * 56)
    for ending_id, n in counts.most_common():
        end = ENDINGS.get(ending_id)
        title = end.title if end else ending_id
        tag = "好结局" if end and end.type == "good" else "坏结局"
        print("  %-16s %-6s %6d  %5.1f%%" % (title, tag, n, n * 100.0 / total))
    print("-" * 56)
    good = sum(n for k, n in counts.items() if k in ENDINGS and ENDINGS[k].type == "good")
    print("  好结局合计 %.1f%%" % (good * 100.0 / total))


def main() -> None:
    total = int(sys.argv[1]) if len(sys.argv) > 1 else 500
    which = sys.argv[2] if len(sys.argv) > 2 else "both"
    if which in ("both", "chain"):
        report(total, "chain")
    if which in ("both", "random"):
        report(total, "random")


if __name__ == "__main__":
    main()
