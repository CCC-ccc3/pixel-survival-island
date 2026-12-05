"""主题：调色板、字体、文本排版与通用绘制工具。"""

from __future__ import annotations

import os

import pygame

# ---------------------------------------------------------------- 尺寸
SCREEN_W, SCREEN_H = 1280, 720
HUD_H = 112
CARD_W, CARD_H = 384, 168

# ---------------------------------------------------------------- 调色板
BG_DEEP = (10, 14, 20)
PANEL = (19, 26, 37)
PANEL_SOFT = (28, 37, 50)
PANEL_LINE = (72, 102, 120)
TEXT = (234, 240, 244)
TEXT_DIM = (146, 164, 176)
TEXT_FAINT = (100, 116, 128)

ACCENT = (232, 178, 96)
ACCENT_DIM = (150, 116, 66)
GOOD = (116, 200, 158)
BAD = (226, 122, 96)
NEUTRAL = (233, 196, 106)
GRIM = (176, 112, 122)

TONE_COLORS = {
    "good": GOOD,
    "bad": BAD,
    "neutral": NEUTRAL,
    "grim": GRIM,
}

# 每次选择之后的"结论"配色：成了 / 有得有失 / 没成 / 致命
VERDICT_COLORS = {
    "success": GOOD,
    "mixed": ACCENT,
    "fail": BAD,
    "fatal": GRIM,
    "neutral": (128, 150, 166),
}

# 结局三档配色
TIER_COLORS = {
    "good": GOOD,
    "regret": NEUTRAL,
    "bad": GRIM,
}

TIER_LABEL = {
    "good": "好结局",
    "regret": "遗憾结局",
    "bad": "坏结局",
}

VERDICT_LABEL = {
    "success": "成了",
    "mixed": "有得有失",
    "fail": "没成",
    "fatal": "致命",
    "neutral": "提示",
}

# ---------------------------------------------------------------- 字体
_FONT_CANDIDATES = [
    r"C:\Windows\Fonts\msyh.ttc",
    r"C:\Windows\Fonts\msyhbd.ttc",
    r"C:\Windows\Fonts\simhei.ttf",
    r"C:\Windows\Fonts\simsun.ttc",
    r"C:\Windows\Fonts\Deng.ttf",
    "/System/Library/Fonts/PingFang.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
]

_BOLD_CANDIDATES = [
    r"C:\Windows\Fonts\msyhbd.ttc",
    r"C:\Windows\Fonts\simhei.ttf",
    r"C:\Windows\Fonts\msyh.ttc",
]

_font_cache = {}


def _first_existing(paths):
    for path in paths:
        if os.path.exists(path):
            return path
    return None


def font(size: int, bold: bool = False) -> pygame.font.Font:
    key = (size, bold)
    if key in _font_cache:
        return _font_cache[key]

    path = None
    if bold:
        path = _first_existing(_BOLD_CANDIDATES)
    if path is None:
        path = _first_existing(_FONT_CANDIDATES)

    if path:
        f = pygame.font.Font(path, size)
    else:
        # 最后兜底：系统字体里挑一个能显示中文的
        f = pygame.font.SysFont("microsoftyahei,simhei,pingfang,notosanscjksc", size, bold=bold)
    _font_cache[key] = f
    return f


# ---------------------------------------------------------------- 文本
_NO_LINE_START = "，。、；：？！）》」』】…—%”’·"


def wrap_text(text: str, f: pygame.font.Font, max_width: int):
    """按像素宽度换行：中文逐字断，英文按词断，保留段落换行。

    同时做简单的避头尾：标点不放到行首（宁可让这一行略宽一点点）。
    """
    lines = []
    for raw in text.split("\n"):
        if not raw:
            lines.append("")
            continue
        line = ""
        word = ""
        is_ascii_word = False

        def flush_word():
            nonlocal line, word
            if not word:
                return
            probe = line + word
            if f.size(probe)[0] <= max_width or not line:
                line = probe
            else:
                lines.append(line)
                line = word.lstrip()
            word = ""

        for ch in raw:
            if ch == " ":
                if is_ascii_word:
                    flush_word()
                    is_ascii_word = False
                line += ch
                continue
            if ord(ch) < 128:
                if not is_ascii_word:
                    word = ""
                    is_ascii_word = True
                word += ch
                continue
            if is_ascii_word:
                flush_word()
                is_ascii_word = False
            if f.size(line + ch)[0] > max_width and line:
                if ch in _NO_LINE_START:      # 标点不打头，硬塞回上一行
                    line += ch
                else:
                    lines.append(line)
                    line = ch
            else:
                line += ch
        if is_ascii_word:
            flush_word()
        lines.append(line)
    return lines


def draw_text(surface, text, f, color, pos, shadow=True, shadow_color=(0, 0, 0), alpha=255):
    if shadow:
        sh = f.render(text, True, shadow_color)
        sh.set_alpha(min(alpha, 160))
        surface.blit(sh, (pos[0] + 1, pos[1] + 2))
    img = f.render(text, True, color)
    if alpha < 255:
        img.set_alpha(alpha)
    surface.blit(img, pos)
    return img.get_size()


# ---------------------------------------------------------------- 绘制
def rounded_rect(surface, rect, color, radius=12, width=0, alpha=255):
    if alpha < 255:
        layer = pygame.Surface((rect[2], rect[3]), pygame.SRCALPHA)
        pygame.draw.rect(layer, (*color, alpha), (0, 0, rect[2], rect[3]), width, border_radius=radius)
        surface.blit(layer, (rect[0], rect[1]))
    else:
        pygame.draw.rect(surface, color, rect, width, border_radius=radius)


def panel(surface, rect, fill=PANEL, line=PANEL_LINE, radius=14, alpha=236, border=2):
    """半透明面板 + 描边 + 顶部高光，做弹出层的统一质感。"""
    x, y, w, h = rect
    layer = pygame.Surface((w, h), pygame.SRCALPHA)
    pygame.draw.rect(layer, (*fill, alpha), (0, 0, w, h), border_radius=radius)
    if border:
        pygame.draw.rect(layer, (*line, 235), (0, 0, w, h), border, border_radius=radius)
    # 顶部一条淡淡的亮边
    pygame.draw.line(layer, (*[min(255, c + 26) for c in line], 90), (radius, 1), (w - radius, 1), 1)
    surface.blit(layer, (x, y))


def ease_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def ease_in_out(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def vertical_gradient(surface, rect, top, bottom):
    """竖直渐变条，用于背景压暗、卡片底衬。"""
    x, y, w, h = rect
    strip = pygame.Surface((1, max(1, h)), pygame.SRCALPHA)
    for i in range(h):
        t = i / max(1, h - 1)
        color = tuple(int(top[c] + (bottom[c] - top[c]) * t) for c in range(4))
        strip.set_at((0, i), color)
    surface.blit(pygame.transform.scale(strip, (w, h)), (x, y))


# ---------------------------------------------------------------- 小图标
def draw_icon(surface, kind, rect, color):
    """用几何形状画资源图标，省掉外部美术素材。"""
    x, y, w, h = rect
    cx, cy = x + w // 2, y + h // 2
    if kind == "food":
        pygame.draw.circle(surface, color, (cx, cy + 2), w // 2 - 1)
        pygame.draw.rect(surface, color, (cx - 1, y, 2, 5))
        pygame.draw.polygon(surface, color, [(cx + 1, y + 2), (cx + 6, y - 1), (cx + 7, y + 3)])
    elif kind == "water":
        pygame.draw.polygon(
            surface, color,
            [(cx, y), (x + w - 3, cy + 3), (x + w - 5, y + h - 2), (x + 5, y + h - 2), (x + 3, cy + 3)],
        )
    elif kind == "stamina":
        pygame.draw.polygon(
            surface, color,
            [(cx + 2, y), (x + 2, cy + 2), (cx, cy + 2), (cx - 3, y + h), (x + w - 2, cy - 2), (cx, cy - 2)],
        )
    elif kind == "bandage":
        pygame.draw.rect(surface, color, (x + 1, cy - 3, w - 2, 6), border_radius=2)
        pygame.draw.rect(surface, (0, 0, 0), (cx - 1, cy - 2, 2, 4))
        pygame.draw.rect(surface, color, (cx - 3, cy - 8, 6, 16), border_radius=2)
        pygame.draw.rect(surface, (0, 0, 0), (cx - 1, cy - 5, 2, 2))
    elif kind == "morale":
        pygame.draw.polygon(
            surface, color,
            [(cx, y), (cx + 5, cy - 2), (x + w - 1, cy), (cx + 5, cy + 3), (cx, y + h)],
        )
    elif kind == "hp":
        pygame.draw.circle(surface, color, (cx - 4, cy - 2), 4)
        pygame.draw.circle(surface, color, (cx + 4, cy - 2), 4)
        pygame.draw.polygon(surface, color, [(x + 1, cy), (x + w - 1, cy), (cx, y + h - 1)])
    elif kind == "wood":
        pygame.draw.rect(surface, color, (x + 2, cy - 4, w - 4, 8), border_radius=3)
        pygame.draw.circle(surface, (0, 0, 0, 0), (x + w - 4, cy), 2)
        pygame.draw.circle(surface, (210, 170, 120), (x + w - 4, cy), 2)
    elif kind == "vine":
        pygame.draw.lines(surface, color, False, [(x + 2, y + h), (x + 6, cy), (x + w - 4, y + 4), (x + w - 2, cy)], 3)
    elif kind == "mirror":
        pygame.draw.polygon(surface, color, [(x + 2, y + 3), (x + w - 4, y), (x + w - 2, y + h - 4), (x + 4, y + h - 2)])
        pygame.draw.line(surface, (255, 255, 255), (x + 5, y + 6), (x + w - 6, y + 9), 1)
