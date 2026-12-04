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

from game.engine import Scene, start_game
from game.roster import MEMBER_IDS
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

    # ---- 选人页（默认选中奶粉 + 奶狗）
    crew = CrewScene(app)
    app.scene = crew
    for mid in ("naifen", "naigou"):
        click_card = crew.cards[MEMBER_IDS.index(mid)]
        crew.handle_event(pygame.event.Event(pygame.MOUSEBUTTONDOWN, button=1, pos=click_card.rect.center))
    step(app, 26)
    snap(app, "02-crew-select.png")

    # ---- Day1 开场弹窗（淡入中）
    scene = PlayScene(app, start_game(["naifen", "naigou"], 20261204))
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

    # ---- 行动结果弹窗（带结论条）
    scene._pick_action(scene.cards[0])
    step(app, 10)
    press(app, scene, 1)
    step(app, 40)
    snap(app, "06-dialog-result.png")

    # ---- 夜晚弹窗
    close_one_dialog(app, scene)
    step(app, 40)
    snap(app, "07-dialog-night.png")

    # ---- 第二天选择
    close_one_dialog(app, scene)
    step(app, 40)
    snap(app, "08-choose-day2.png")

    # ---- Day3 路线选择
    st = start_game(["naigou", "naiji"], 7)
    st.day = 3
    st.food, st.water, st.stamina = 9, 9, 13
    st.wood, st.vine, st.mirror = 5, 4, 2
    route_scene = PlayScene(app, st)
    app.scene = route_scene
    step(app, 10)
    close_one_dialog(app, route_scene)
    step(app, 30)
    snap(app, "09-route-choice.png")

    # ---- Day5 风暴背景 + 行动选择
    st5 = start_game(["naishu", "naidan"], 11)
    st5.day, st5.route = 5, "signal"
    st5.signal_progress, st5.signal_stable = 2, False
    st5.food, st5.water, st5.stamina, st5.wood, st5.mirror = 7, 6, 10, 4, 1
    storm_scene = PlayScene(app, st5)
    app.scene = storm_scene
    step(app, 10)
    close_one_dialog(app, storm_scene)
    step(app, 40)
    snap(app, "10-choose-day5-storm.png")

    # ---- 结局页（好 / 坏）
    good_state = start_game(["naifen", "naigou"], 9)
    good_state.day, good_state.route = 7, "signal"
    good_state.signal_progress, good_state.signal_stable = 2, True
    good_scene = Scene(
        kind="ending", day=7, title="救援抵达", ending_id="rescue", tone="good", illust="ship",
        paragraphs=[
            "风暴中间，云层短暂撕开一道缝，一束光落下来。高地上的反光面接住了它，把一道白亮的光斑甩到灰蒙蒙的海面上。",
            "远处巡逻船的瞭望手先看见的是那道光，然后才看见岛上的人。快艇顶着浪过来，把奶粉、奶狗一个一个接上去。",
            "船开出去很远之后，你回头看了一眼那座岛。它安静下来了，像从来没有吞过人。",
        ],
        notes=["好结局 · 光斑落在了对的人眼里"],
        verdict="success", headline="光斑被巡逻船看见了",
    )
    app.scene = EndingScene(app, good_state, good_scene)
    step(app, 40)
    snap(app, "11-ending-good.png")

    bad_state = start_game(["naishu", "naidan"], 12)
    bad_state.day, bad_state.route = 7, "raft"
    bad_scene = Scene(
        kind="ending", day=7, title="木筏倾覆", ending_id="raft_lost", tone="grim", illust="storm",
        paragraphs=[
            "木筏刚推进浪里，第一道大浪就把它抬了起来。藤在海水里反复撕扯，接缝一处接一处崩开，木头一根根错位。",
            "有人死死拽着绳子，有人拼命往外舀水。可它还是在脚下散开了。",
            "冷水没过肩膀，沙滩越来越远，风暴里的海面吞掉了所有声音。",
        ],
        notes=["判定补充结局 · 木筏线失败"],
        verdict="fatal", headline="木筏在浪里散了",
    )
    app.scene = EndingScene(app, bad_state, bad_scene)
    step(app, 40)
    snap(app, "12-ending-bad.png")

    print("截图输出目录：", SHOTS)


if __name__ == "__main__":
    main()
