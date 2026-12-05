"""无头截图：把关键界面渲染成 PNG，便于检查排版（不弹窗口）。

    python tools/capture.py            # 输出到 shots/
"""

from __future__ import annotations

import os
import sys

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
os.environ.setdefault("SDL_AUDIODRIVER", "dummy")

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE)

import pygame

from game.engine import _ending_scene, start_game
from game.roster import CHARACTER_IDS
from ui.scenes import CrewScene, EndingScene, PlayScene, TitleScene

SHOTS = os.path.join(BASE, "shots")


def snap(app, name):
    app.render()
    os.makedirs(SHOTS, exist_ok=True)
    pygame.image.save(app.screen, os.path.join(SHOTS, name))
    print("  ", name)


def step(app, frames=1, dt=0.016):
    for _ in range(frames):
        app.step(dt, [])


def press(app, scene, times=1):
    for _ in range(times):
        scene.handle_event(pygame.event.Event(pygame.KEYDOWN, key=pygame.K_SPACE))
        step(app, 2)


def click(scene, pos):
    scene.handle_event(pygame.event.Event(pygame.MOUSEBUTTONDOWN, button=1, pos=pos))


def close_one_dialog(app, scene):
    """只关掉当前这一个弹窗：一旦换了新场景（seq 变化）就停手。"""
    start_seq = scene.dialog.seq
    guard = 0
    while scene.dialog.phase in ("in", "active") and guard < 40:
        press(app, scene, 1)
        guard += 1
        if scene.dialog.seq != start_seq:
            break
    step(app, 26)


def main():
    from main import App

    app = App()

    # ---- 标题页
    app.scene = TitleScene(app)
    step(app, 30)
    snap(app, "01-title.png")

    # ---- 选人页（选 3 人 + 换队长）
    crew = CrewScene(app)
    app.scene = crew
    for mid in ("naiwa", "naifen", "naigou"):
        click(crew, crew.cards[CHARACTER_IDS.index(mid)].rect.center)
    if len(crew.slot_rects) >= 2:
        click(crew, crew.slot_rects[1][0].center)
    step(app, 26)
    snap(app, "02-crew-select.png")

    # ---- Day1 开场弹窗（淡入中）
    scene = PlayScene(app, start_game(["naiwa", "naifen", "naigou"], "naiwa", 20261205))
    app.scene = scene
    step(app, 8)
    snap(app, "03-dialog-fade-in.png")

    step(app, 26)
    press(app, scene, 2)
    step(app, 46)
    snap(app, "04-dialog-typing.png")

    close_one_dialog(app, scene)
    step(app, 30)
    snap(app, "05-choose-day1.png")

    # ---- 派遣面板
    click(scene, scene.cards[0].rect.center)
    step(app, 18)
    snap(app, "06-dispatch.png")

    # ---- 行动结果弹窗（带结论条）
    click(scene, scene.confirm_rect.center)
    step(app, 10)
    press(app, scene, 1)
    step(app, 40)
    snap(app, "07-dialog-result.png")

    # ---- 值夜 + 分配面板
    close_one_dialog(app, scene)
    step(app, 40)
    snap(app, "08-nightplan.png")

    # ---- 夜晚结算弹窗
    click(scene, scene.confirm_rect.center)
    step(app, 10)
    press(app, scene, 1)
    step(app, 44)
    snap(app, "09-dialog-night.png")

    # ---- 第二天选择
    close_one_dialog(app, scene)
    step(app, 40)
    snap(app, "10-choose-day2.png")

    # ---- Day3 路线选择
    st = start_game(["naigou", "naiji", "naishu"], "naiji", 7)
    st.day = 3
    st.food, st.water, st.stamina = 12, 12, 14
    st.wood, st.vine, st.mirror = 6, 4, 2
    route_scene = PlayScene(app, st)
    app.scene = route_scene
    step(app, 10)
    close_one_dialog(app, route_scene)
    step(app, 30)
    snap(app, "11-route-choice.png")

    # ---- 后期：第 9 天风暴背景 + 行动选择
    st9 = start_game(["naishu", "naidan", "nacha"], "naishu", 11)
    st9.day, st9.route = 9, "signal"
    st9.signal_progress, st9.signal_stable = 2, False
    st9.food, st9.water, st9.stamina, st9.wood, st9.mirror = 9, 7, 11, 5, 1
    st9.crew[1].statuses["injury"] = True
    st9.crew[1].hp = 5
    st9.crew[2].statuses["poisoned"] = True
    st9.crew[2].morale = 26
    storm_scene = PlayScene(app, st9)
    app.scene = storm_scene
    step(app, 10)
    close_one_dialog(app, storm_scene)
    step(app, 40)
    snap(app, "12-choose-day9-storm.png")

    # ---- 结局页：好 / 遗憾 / 坏
    good = start_game(["naiwa", "naifen", "naigou"], "naiwa", 9)
    good.day, good.route = 12, "signal"
    good.signal_progress, good.signal_stable = 2, True
    app.scene = EndingScene(app, good, _ending_scene(good, "rescue"))
    step(app, 40)
    snap(app, "13-ending-good.png")

    regret = start_game(["naishu", "naidan", "nacha"], "naishu", 12)
    regret.day, regret.route = 12, "raft"
    regret.raft_progress, regret.raft_reinforced = 3, True
    regret.crew[2].alive = False
    regret.crew[1].hp = 2
    regret.crew[1].statuses["injury"] = True
    app.scene = EndingScene(app, regret, _ending_scene(regret, "raft_escape"))
    step(app, 40)
    snap(app, "14-ending-regret.png")

    bad = start_game(["naifen", "naigou", "naiji"], "naifen", 13)
    bad.day = 8
    for member in bad.crew:
        member.alive = False
    bad.food = 0
    app.scene = EndingScene(app, bad, _ending_scene(bad, "starvation"))
    step(app, 40)
    snap(app, "15-ending-bad.png")

    print("截图输出目录：", SHOTS)


if __name__ == "__main__":
    main()
