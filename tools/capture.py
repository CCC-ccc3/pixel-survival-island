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

from game.engine import Scene
from game.state import GameState
from ui.scenes import EndingScene, PlayScene, TitleScene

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
    app.scene = TitleScene(app)
    step(app, 30)
    snap(app, "01-title.png")

    # ---- Day1 开场弹窗 → 行动选择
    scene = PlayScene(app, GameState(seed=20261204))
    app.scene = scene
    step(app, 8)
    snap(app, "02-dialog-fade-in.png")

    step(app, 26)
    press(app, scene, 2)
    step(app, 40)
    snap(app, "03-dialog-typing.png")

    close_one_dialog(app, scene)
    step(app, 30)
    snap(app, "04-choose-day1.png")

    # ---- 行动结果弹窗
    scene._pick_action(scene.cards[0])
    step(app, 10)
    press(app, scene, 1)
    step(app, 34)
    snap(app, "05-dialog-action-result.png")

    # ---- 夜晚弹窗（关掉结果弹窗后自动进夜晚）
    close_one_dialog(app, scene)
    step(app, 40)
    snap(app, "06-dialog-night.png")

    # ---- 第二天
    close_one_dialog(app, scene)
    step(app, 40)
    snap(app, "07-choose-day2.png")

    # ---- Day3 路线选择
    st = GameState(seed=7)
    st.day = 3
    st.food, st.water, st.stamina = 6, 6, 12
    st.wood, st.vine, st.mirror = 4, 3, 1
    route_scene = PlayScene(app, st)
    app.scene = route_scene
    step(app, 10)
    close_one_dialog(app, route_scene)
    step(app, 30)
    snap(app, "08-route-choice.png")

    # ---- Day4 风暴背景 + 行动选择
    st4 = GameState(seed=11)
    st4.day, st4.route = 4, "signal"
    st4.signal_progress, st4.signal_stable = 1, True
    st4.food, st4.water, st4.stamina, st4.wood = 5, 5, 10, 3
    storm_scene = PlayScene(app, st4)
    app.scene = storm_scene
    step(app, 10)
    close_one_dialog(app, storm_scene)
    step(app, 40)
    snap(app, "09-choose-day4-storm.png")

    # ---- 结局页（好 / 坏）
    good_state = GameState(seed=9)
    good_state.day, good_state.route = 5, "signal"
    good_state.signal_progress, good_state.signal_stable = 1, True
    good_scene = Scene(
        kind="ending", day=5, title="救援抵达", ending_id="rescue", tone="good", illust="ship",
        paragraphs=["狂风和暴雨中间，短暂撕开一道缝隙，一束阳光穿透厚重乌云。高地上的反光装置闪出明亮的光点，"
                    "在灰蒙蒙的海面上格外显眼。远处一艘巡逻船的瞭望手捕捉到了信号。快艇冲破风浪驶向沙滩，"
                    "奶察看见船只的时候，忍不住红了眼眶，奶粉长长松了一口气。虽然在孤岛受尽煎熬，但是你们三个，全都活了下来。"],
        notes=["好结局 · 信号被巡逻船捕捉"],
    )
    app.scene = EndingScene(app, good_state, good_scene)
    step(app, 40)
    snap(app, "10-ending-good.png")

    bad_state = GameState(seed=12)
    bad_state.day, bad_state.route = 5, "raft"
    bad_scene = Scene(
        kind="ending", day=5, title="木筏倾覆", ending_id="raft_lost", tone="grim", illust="storm",
        paragraphs=["木筏刚被推进浪里，第一道大浪就把它抬了起来。捆扎的藤蔓在海水的反复撕扯下开始崩开，木材一根根错位，"
                    "奶粉死死拽住绳子，奶察拼命往外舀水，可木筏还是在你们脚下散开了。冰冷的海水没过肩膀，你们离沙滩越来越远，"
                    "风暴里的海面吞掉了所有声音。"],
        notes=["判定补充结局 · 木筏线失败"],
    )
    app.scene = EndingScene(app, bad_state, bad_scene)
    step(app, 40)
    snap(app, "11-ending-bad.png")

    print("截图输出目录：", SHOTS)


if __name__ == "__main__":
    main()
