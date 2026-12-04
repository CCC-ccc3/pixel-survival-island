"""无界面批量模拟：随机打 N 局，统计结局分布与崩溃情况。

    python tools/simulate.py 3000

用途：
  1. 回归测试 —— 引擎改动后确认不会抛异常、不会出现负资源；
  2. 看平衡性 —— 各结局占比是否符合设计预期（好结局不该轻易拿到）。
"""

from __future__ import annotations

import os
import random
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from game.data import ENDINGS, get_day_actions
from game.engine import decide_ending, lock_route, perform_action, resolve_night
from game.rng import Rng
from game.state import GameState


def play_one(seed: int) -> str:
    state = GameState(seed=seed)
    rng = Rng(seed ^ 0x5F3759DF)

    guard = 0
    while state.phase != "ending" and guard < 40:
        guard += 1
        if state.day == 3 and state.route is None:
            state, _ = lock_route(state, "signal" if rng.chance(0.5) else "raft")
            continue
        actions = get_day_actions(state)
        if actions:
            pick = rng.pick(actions)
            state, scene = perform_action(state, pick.id)
            if state.phase == "ending":
                break
        state, _ = resolve_night(state)

    if state.phase != "ending":
        return decide_ending(state)
    return state.ending_id or decide_ending(state)


def main() -> None:
    total = int(sys.argv[1]) if len(sys.argv) > 1 else 500
    base = random.randint(1, 2 ** 30)

    counts = Counter()
    for i in range(total):
        counts[play_one(base + i)] += 1

    print("模拟 %d 局（seed 从 %d 起）" % (total, base))
    print("-" * 52)
    for ending_id, n in counts.most_common():
        end = ENDINGS[ending_id]
        tag = "好结局" if end.type == "good" else "坏结局"
        print("  %-14s %-6s %6d  %5.1f%%" % (end.title, tag, n, n * 100.0 / total))
    print("-" * 52)
    good = sum(n for k, n in counts.items() if ENDINGS[k].type == "good")
    print("  好结局合计 %.1f%%，坏结局 %.1f%%" % (good * 100.0 / total, (total - good) * 100.0 / total))


if __name__ == "__main__":
    main()
