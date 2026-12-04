"""界面冒烟测试：无头驱动整个游戏流程（模拟点击），确认不崩、能走到结局。

    python tools/smoke.py 20

从标题页开始，走"选人 → 出发 → 每天选行动 → 夜晚 → 结局"的完整链路，
所以选人页和游戏页都在覆盖范围内。
"""

from __future__ import annotations

import os
import sys
import traceback

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
os.environ.setdefault("SDL_AUDIODRIVER", "dummy")

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE)

import pygame

from game.engine import start_game
from game.roster import MEMBER_IDS
from ui.scenes import CrewScene, EndingScene, PlayScene

MAX_STEPS = 6000

HEAL_IDS = ("d2-c", "d3-raft-c", "d4-signal-c", "d4-raft-c", "d5-signal-c", "d5-raft-c", "d6-signal-c")


def click(scene, pos):
    scene.handle_event(pygame.event.Event(pygame.MOUSEBUTTONDOWN, button=1, pos=pos))


def _pick_action(state, cards):
    """简单策略：水少先取水，有伤先处理，否则推进主线/第一张可用卡。"""
    usable = [c for c in cards if c.locked is None]
    if not usable:
        raise RuntimeError("第 %d 天三张卡全部不可选" % state.day)
    if state.water <= 3:
        for c in usable:
            if "水" in c.action.title or "囤" in c.action.title:
                return c
    if state.injury or state.fever:
        for c in usable:
            if c.action.id in HEAL_IDS:
                return c
    for key in ("反光", "装置", "层", "筏", "藤", "树"):
        for c in usable:
            if key in c.action.title:
                return c
    return usable[0]


def play(app, seed: int) -> str:
    # 选人页：点两张卡再出发，顺便覆盖选人交互
    crew = CrewScene(app)
    app.scene = crew
    app._fade_dir = 0
    app._fade = 0
    first = MEMBER_IDS[seed % len(MEMBER_IDS)]
    second = MEMBER_IDS[(seed // 3 + 2) % len(MEMBER_IDS)]
    if second == first:
        second = MEMBER_IDS[(MEMBER_IDS.index(first) + 1) % len(MEMBER_IDS)]
    click(crew, crew.cards[MEMBER_IDS.index(first)].rect.center)
    click(crew, crew.cards[MEMBER_IDS.index(second)].rect.center)
    if len(crew.selected) != 2:
        raise RuntimeError("选人页没有成功选中两人")
    click(crew, crew.btn_go.rect.center)

    steps = 0
    while steps < MAX_STEPS:
        steps += 1
        app.step(0.016, [])
        current = app.scene

        if isinstance(current, EndingScene):
            app.render()
            return current.ending.id
        if not isinstance(current, PlayScene) or app._fade_dir != 0:
            continue

        if current.dialog.active:
            current.handle_event(pygame.event.Event(pygame.KEYDOWN, key=pygame.K_SPACE))
        elif current.mode == "route" and current.route_cards:
            click(current, current.route_cards[0].rect.center)
        elif current.mode == "choose" and current.cards:
            click(current, _pick_action(current.state, current.cards).rect.center)
    raise RuntimeError("流程没有在 %d 步内结束" % MAX_STEPS)


def main() -> None:
    from main import App

    count = int(sys.argv[1]) if len(sys.argv) > 1 else 10
    app = App()

    results = {}
    for i in range(count):
        seed = 1000 + i * 37
        try:
            ending = play(app, seed)
            results[ending] = results.get(ending, 0) + 1
            print("  seed %-6d -> %s" % (seed, ending))
        except Exception:
            print("  seed %-6d -> 崩溃" % seed)
            traceback.print_exc()
            sys.exit(1)

    print("-" * 46)
    print("通过 %d/%d 局，分布：%s" % (count, count, results))


if __name__ == "__main__":
    main()
