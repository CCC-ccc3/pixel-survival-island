"""背景：三张像素背景 + 交叉淡入淡出 + 天气粒子。

背景图生成在 640x360，这里用最近邻放大 2 倍到 1280x720，
既保持像素颗粒，又让 UI 文字仍然清晰。
"""

from __future__ import annotations

import os
import random

import pygame

from . import theme

ASSET_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")


def load_pixel(path: str, scale: int = 2) -> pygame.Surface:
    img = pygame.image.load(path).convert()
    return pygame.transform.scale(img, (img.get_width() * scale, img.get_height() * scale))


class Particles:
    """轻量天气层：雨天落线、夜晚火星、白天浮尘。"""

    def __init__(self, kind: str, count: int = 90):
        self.kind = kind
        self.items = []
        rnd = random.Random(7)
        for _ in range(count):
            self.items.append([
                rnd.uniform(0, theme.SCREEN_W),
                rnd.uniform(0, theme.SCREEN_H),
                rnd.uniform(0.6, 1.6),
            ])

    def update(self, dt: float) -> None:
        for item in self.items:
            x, y, speed = item
            if self.kind == "rain":
                y += 900 * speed * dt
                x -= 260 * speed * dt
            elif self.kind == "ember":
                y -= 26 * speed * dt
                x += 8 * speed * dt * (1 if int(y) % 2 else -1)
            else:
                y += 8 * speed * dt
                x += 12 * speed * dt
            if y > theme.SCREEN_H + 20 or y < -20 or x < -20 or x > theme.SCREEN_W + 20:
                y = theme.SCREEN_H + 10 if self.kind != "ember" else theme.SCREEN_H - 40
                x = random.uniform(0, theme.SCREEN_W)
            item[0], item[1] = x, y

    def draw(self, surface: pygame.Surface) -> None:
        if self.kind == "rain":
            color = (150, 176, 190)
            for x, y, speed in self.items:
                length = 10 + 8 * speed
                pygame.draw.line(surface, color, (x, y), (x - 3, y + length), 1)
        elif self.kind == "ember":
            for x, y, speed in self.items:
                alpha = 90 + int(120 * (0.5 + 0.5 * (speed - 0.6)))
                size = 1 if speed < 1.1 else 2
                color = (255, 176 - int(30 * speed), 96)
                s = pygame.Surface((size * 3, size * 3), pygame.SRCALPHA)
                pygame.draw.circle(s, (*color, alpha), (size, size), size)
                surface.blit(s, (x, y))
        else:
            for x, y, speed in self.items:
                s = pygame.Surface((2, 2), pygame.SRCALPHA)
                s.fill((255, 246, 214, 40))
                surface.blit(s, (x, y))


class Background:
    def __init__(self) -> None:
        self.images = {}
        for name in ("day", "night", "storm"):
            path = os.path.join(ASSET_DIR, "bg", "%s.png" % name)
            if os.path.exists(path):
                self.images[name] = load_pixel(path, 2)

        self.current = "day"
        self.prev = None
        self.blend = 1.0
        self.speed = 1.0 / 0.9          # 0.9 秒完成过渡
        self.weather = None
        self._vignette = self._make_vignette()

    def _make_vignette(self) -> pygame.Surface:
        surf = pygame.Surface((theme.SCREEN_W, theme.SCREEN_H), pygame.SRCALPHA)
        for i in range(60):
            alpha = int(52 * (1 - i / 60.0))
            pygame.draw.rect(
                surf, (4, 8, 14, alpha),
                (i * 3, i * 2, theme.SCREEN_W - i * 6, theme.SCREEN_H - i * 4),
                3, border_radius=9,
            )
        return surf

    def set(self, name: str, instant: bool = False) -> None:
        if name == self.current and self.blend >= 1.0:
            return
        if name not in self.images:
            return
        if instant:
            self.current = name
            self.prev = None
            self.blend = 1.0
        else:
            self.prev = self.current
            self.current = name
            self.blend = 0.0
        self._set_weather(name)

    def _set_weather(self, name: str) -> None:
        if name == "storm":
            self.weather = Particles("rain", 120)
        elif name == "night":
            self.weather = Particles("ember", 40)
        else:
            self.weather = Particles("dust", 26)

    def update(self, dt: float) -> None:
        if self.blend < 1.0:
            self.blend = min(1.0, self.blend + dt * self.speed)
        if self.weather:
            self.weather.update(dt)

    def draw(self, surface: pygame.Surface) -> None:
        if self.prev and self.blend < 1.0 and self.prev in self.images:
            surface.blit(self.images[self.prev], (0, 0))
            layer = self.images[self.current].copy()
            layer.set_alpha(int(255 * self.blend))
            surface.blit(layer, (0, 0))
        else:
            surface.blit(self.images.get(self.current, surface.copy()), (0, 0))

        if self.weather:
            self.weather.draw(surface)
        surface.blit(self._vignette, (0, 0))


class IllustrationCache:
    """插图按 1.5 倍最近邻放大，缓存起来避免每帧重新缩放。"""

    def __init__(self) -> None:
        self._cache = {}

    def get(self, name: str, size=(480, 300)) -> pygame.Surface:
        key = (name, size)
        if key in self._cache:
            return self._cache[key]
        path = os.path.join(ASSET_DIR, "illust", "%s.png" % name)
        if not os.path.exists(path):
            path = os.path.join(ASSET_DIR, "illust", "arrival.png")
        img = pygame.image.load(path).convert()
        surf = pygame.transform.scale(img, size)
        self._cache[key] = surf
        return surf
