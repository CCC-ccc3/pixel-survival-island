"""界面冒烟测试：无头驱动整个游戏流程（模拟点击），确认不崩、能走到结局。

    python tools/smoke.py 20

链路：标题页 → 选人（选 3 + 定队长）→ 出发 → 每天「选行动 → 派遣 → 值夜/分配 → 夜晚」→ 结局。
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

from game.engine import can_dispatch, start_game
from game.roster import CHARACTER_IDS
from ui.scenes import CrewScene, EndingScene, PlayScene

MAX_STEPS = 9000


def click(scene, pos):
    scene.handle_event(pygame.event.Event(pygame.MOUSEBUTTONDOWN, button=1, pos=pos))


def _pick_action(state, cards):
    """简单策略：水少先取水，其次推进主线卡，最后随便一张能点的。"""
    usable = [c for c in cards if c.locked is None]
    if not usable:
        raise RuntimeError("第 %d 天三张卡全部不可选" % state.day)
    if state.water <= 4:
        for c in usable:
            if c.action.id == "p-water":
                return c
    if state.food <= 4:
        for c in usable:
            if c.action.id == "p-food":
                return c
    for c in usable:
        if c.action.id[:1] in ("s", "r", "d"):
            return c
    return usable[0]


def play(app, seed: int) -> str:
    crew = CrewScene(app)
    app.scene = crew
    app._fade_dir = 0
    app._fade = 0

    picks = [CHARACTER_IDS[(seed + i * 2) % len(CHARACTER_IDS)] for i in range(3)]
    picks = list(dict.fromkeys(picks))
    while len(picks) < 3:
        for cid in CHARACTER_IDS:
            if cid not in picks:
                picks.append(cid)
                break
    for mid in picks:
        card = crew.cards[CHARACTER_IDS.index(mid)]
        click(crew, card.rect.center)
    if len(crew.selected) != 3:
        raise RuntimeError("选人页没有成功选中三人：%s" % crew.selected)
    # 把队长换成第二个，覆盖「点槽位换队长」
    if len(crew.slot_rects) >= 2:
        click(crew, crew.slot_rects[1][0].center)
        if crew.captain != crew.selected[1]:
            raise RuntimeError("点槽位没能换队长")
    click(crew, crew.btn_go.rect.center)

    steps = 0
    saw_verdict = False
    while steps < MAX_STEPS:
        steps += 1
        app.step(0.016, [])
        current = app.scene

        if isinstance(current, EndingScene):
            app.render()
            return "%s(%s)" % (current.scene.ending_id, current.tier)

        if not isinstance(current, PlayScene) or app._fade_dir != 0:
            continue

        if current.dialog.active:
            scene = current.dialog.scene
            if scene and scene.verdict in ("success", "mixed", "fail", "fatal") and scene.headline:
                saw_verdict = True
            current.handle_event(pygame.event.Event(pygame.KEYDOWN, key=pygame.K_SPACE))
            continue

        if current.mode == "route" and current.route_cards:
            click(current, current.route_cards[seed % 2].rect.center)
        elif current.mode == "choose" and current.cards:
            card = _pick_action(current.state, current.cards)
            click(current, card.rect.center)
        elif current.mode == "dispatch":
            action = current.pending_action
            reason = can_dispatch(current.state, action, current.assigned)
            if reason:
                for tile in current.dispatch_tiles:
                    if tile.key not in current.assigned:
                        click(current, tile.rect.center)
                        break
            reason = can_dispatch(current.state, action, current.assigned)
            if reason:
                raise RuntimeError("派遣无法成立：%s" % reason)
            if not current.confirm_rect.width:
                raise RuntimeError("派遣确认按钮没有画出来")
            click(current, current.confirm_rect.center)
        elif current.mode == "nightplan":
            click(current, current.watch_tiles[seed % 3].rect.center)
            click(current, current.ration_tiles[seed % 3].rect.center)
            click(current, current.confirm_rect.center)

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
