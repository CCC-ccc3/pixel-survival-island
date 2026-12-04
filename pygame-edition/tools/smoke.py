"""界面冒烟测试：无头驱动整个游戏流程（模拟点击），确认不会崩、能走到结局。

    python tools/smoke.py 20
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

from game.state import GameState
from ui.scenes import EndingScene, PlayScene

MAX_STEPS = 4000


def click(scene, pos):
    scene.handle_event(pygame.event.Event(pygame.MOUSEBUTTONDOWN, button=1, pos=pos))


def play(app, seed: int) -> str:
    scene = PlayScene(app, GameState(seed=seed))
    app.scene = scene
    app._fade_dir = 0
    app._fade = 0

    steps = 0
    while steps < MAX_STEPS:
        steps += 1
        app.step(0.016, [])
        current = app.scene

        if isinstance(current, EndingScene):
            # 结局页渲染两帧，确认绘制不炸
            app.render()
            return current.ending.id

        if not isinstance(current, PlayScene):
            continue
        if app._fade_dir != 0:
            continue

        if current.dialog.active:
            current.handle_event(pygame.event.Event(pygame.KEYDOWN, key=pygame.K_SPACE))
        elif current.mode == "route" and current.route_cards:
            click(current, current.route_cards[0].rect.center)
        elif current.mode == "choose" and current.cards:
            # 只点可选的卡：第一天优先取水，其余取第一张可用的
            usable = [c for c in current.cards if c.locked is None]
            if not usable:
                raise RuntimeError("第 %d 天三张卡全部不可选" % current.state.day)
            pick = usable[0]
            if current.state.day == 1:
                pick = next((c for c in usable if c.action.id == "d1-b"), usable[0])
            click(current, pick.rect.center)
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
