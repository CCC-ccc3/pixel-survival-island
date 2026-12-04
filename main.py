"""像素生存岛 · Pygame 桌面版

运行：
    python main.py

操作：
    鼠标点击 / 空格   推进剧情、选择行动
    数字键 1 2 3      选择当天行动
    F11              全屏切换
    Esc              回到标题页
"""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import pygame

from ui import theme
from ui.background import Background, IllustrationCache
from ui.scenes import TitleScene


class App:
    def __init__(self, size=(theme.SCREEN_W, theme.SCREEN_H), fullscreen=False):
        pygame.init()
        pygame.display.set_caption("像素生存岛 · 七天生存抉择")
        self.windowed = size
        flags = pygame.FULLSCREEN if fullscreen else 0
        self.screen = pygame.display.set_mode(size, flags)
        self.clock = pygame.time.Clock()

        self.bg = Background()
        self.illustrations = IllustrationCache()
        self.scene = TitleScene(self)
        self.running = True

        self._pending = None
        self._fade = 0.0
        self._fade_dir = 0          # +1 变黑，-1 变亮
        self.fullscreen = fullscreen

    # ---------------------------------------------------------- 场景切换
    def goto(self, scene, fade: bool = True) -> None:
        if not fade:
            self.scene = scene
            return
        self._pending = scene
        self._fade_dir = 1

    def _update_fade(self, dt: float) -> None:
        if self._fade_dir > 0:
            self._fade = min(1.0, self._fade + dt * 3.4)
            if self._fade >= 1.0 and self._pending is not None:
                self.scene = self._pending
                self._pending = None
                self._fade_dir = -1
        elif self._fade_dir < 0:
            self._fade = max(0.0, self._fade - dt * 3.0)
            if self._fade <= 0:
                self._fade_dir = 0

    def _draw_fade(self, surface) -> None:
        if self._fade <= 0:
            return
        veil = pygame.Surface(surface.get_size(), pygame.SRCALPHA)
        veil.fill((6, 9, 14, int(255 * self._fade)))
        surface.blit(veil, (0, 0))

    def toggle_fullscreen(self) -> None:
        self.fullscreen = not self.fullscreen
        if self.fullscreen:
            self.screen = pygame.display.set_mode((0, 0), pygame.FULLSCREEN)
        else:
            self.screen = pygame.display.set_mode(self.windowed)

    # ---------------------------------------------------------- 输入
    def _handle_global(self, event) -> None:
        if event.type == pygame.QUIT:
            self.running = False
        elif event.type == pygame.KEYDOWN and event.key == pygame.K_F11:
            self.toggle_fullscreen()

    # ---------------------------------------------------------- 主循环
    def step(self, dt: float, events) -> None:
        self._update_fade(dt)
        self.bg.update(dt)

        # 转场期间不响应输入，避免连点穿透
        if self._fade_dir == 0:
            for event in events:
                self._handle_global(event)
                if self._fade_dir != 0:
                    break
                self.scene.handle_event(event)
        else:
            for event in events:
                self._handle_global(event)

        self.scene.update(dt, events)

    def render(self) -> None:
        self.scene.draw(self.screen)
        self._draw_fade(self.screen)
        pygame.display.flip()

    def run(self) -> None:
        while self.running:
            dt = min(0.05, self.clock.tick(60) / 1000.0)
            events = pygame.event.get()
            self.step(dt, events)
            self.render()
        pygame.quit()


def main() -> None:
    fullscreen = "--fullscreen" in sys.argv
    app = App(fullscreen=fullscreen)

    # --selftest：跑若干帧后自动退出，用于 CI / 冒烟，不会卡住命令行
    if "--selftest" in sys.argv:
        size = app.screen.get_size()
        for _ in range(40):
            app.step(1 / 60, pygame.event.get())
            app.render()
        pygame.quit()
        print("selftest ok: window %sx%s" % size)
        return

    app.run()


if __name__ == "__main__":
    main()
