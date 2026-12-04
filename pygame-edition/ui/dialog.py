"""剧情弹窗：插图 + 文字 + 打字机 + 淡入淡出。

淡入：0.30s 透明度 0→255，同时整体上浮 18px；
淡出：0.22s 透明度 →0 再回收。
长文本自动分页，点击/空格先补完本页文字，再翻页，最后一页关闭。
"""

from __future__ import annotations

import pygame

from . import theme

DIALOG_RECT = pygame.Rect(96, 86, 1088, 520)
ILLUSTR_RECT = pygame.Rect(122, 176, 480, 300)
TEXT_RECT = pygame.Rect(632, 176, 520, 330)
NOTES_RECT = pygame.Rect(122, 486, 480, 44)

FADE_IN = 0.30
FADE_OUT = 0.22
CHARS_PER_SEC = 46.0
LINE_H = 34


class StoryDialog:
    def __init__(self, illustrations, on_close=None):
        self.illustrations = illustrations
        self.on_close = on_close

        self.scene = None
        self.queue = []
        self.phase = "hidden"        # hidden / in / active / out
        self.elapsed = 0.0
        self.alpha = 0
        self.seq = 0                 # 每换一个场景 +1，外部可用它判断"是不是同一条"

        self.pages = []
        self.page = 0
        self.typed = 0.0
        self.page_chars = 0
        self.blink = 0.0

    # ---------------------------------------------------------- 控制
    def show(self, scene) -> None:
        # 队列要清空：否则关闭时会把自己再播一遍
        self.queue = []
        self._start(scene)

    def show_many(self, scenes) -> None:
        scenes = [s for s in scenes if s]
        if not scenes:
            return
        self.queue = list(scenes[1:])
        self._start(scenes[0])

    def _start(self, scene) -> None:
        self.scene = scene
        self.seq += 1
        self.pages = self._paginate(scene)
        self.page = 0
        self.typed = 0.0
        self.page_chars = sum(len(line) for line in self.pages[0]) if self.pages else 0
        self.elapsed = 0.0
        self.alpha = 0
        self.phase = "in"

    @property
    def active(self) -> bool:
        return self.phase != "hidden"

    @property
    def blocking(self) -> bool:
        """弹窗打开时，底层按钮不应响应点击。"""
        return self.phase in ("in", "active")

    def _paginate(self, scene):
        body_font = theme.font(20)
        max_lines = TEXT_RECT.height // LINE_H
        lines = []
        for para in scene.paragraphs:
            lines.extend(theme.wrap_text(para, body_font, TEXT_RECT.width))
            lines.append("")          # 段落间空行
        if lines and lines[-1] == "":
            lines.pop()
        if not lines:
            return [[""]]
        pages = []
        for i in range(0, len(lines), max_lines):
            pages.append(lines[i:i + max_lines])
        return pages

    # ---------------------------------------------------------- 输入
    def handle_event(self, event) -> bool:
        if not self.active:
            return False
        advance = (
            (event.type == pygame.MOUSEBUTTONDOWN and event.button == 1)
            or (event.type == pygame.KEYDOWN and event.key in (pygame.K_SPACE, pygame.K_RETURN, pygame.K_KP_ENTER))
        )
        if not advance:
            return False
        if self.phase == "out":
            return True
        if self.phase == "in":
            self.phase = "active"
            self.alpha = 255
            self.typed = self.page_chars
            return True

        if self.typed < self.page_chars:
            self.typed = self.page_chars              # 先补完这一页
            return True
        if self.page < len(self.pages) - 1:           # 还有下一页
            self.page += 1
            self.typed = 0.0
            self.page_chars = sum(len(line) for line in self.pages[self.page])
            return True
        self.close()                                   # 最后一页 → 淡出
        return True

    def close(self) -> None:
        if self.phase in ("in", "active"):
            self.phase = "out"
            self.elapsed = 0.0

    # ---------------------------------------------------------- 更新
    def update(self, dt: float) -> None:
        if self.phase == "hidden":
            return
        self.elapsed += dt
        self.blink += dt

        if self.phase == "in":
            t = min(1.0, self.elapsed / FADE_IN)
            self.alpha = int(255 * theme.ease_out_cubic(t))
            if t >= 1.0:
                self.phase = "active"
                self.elapsed = 0.0
        elif self.phase == "active":
            self.alpha = 255
            if self.typed < self.page_chars:
                self.typed = min(self.page_chars, self.typed + CHARS_PER_SEC * dt)
        elif self.phase == "out":
            t = min(1.0, self.elapsed / FADE_OUT)
            self.alpha = int(255 * (1 - t))
            if t >= 1.0:
                self.phase = "hidden"
                self.alpha = 0
                if self.queue:
                    nxt = self.queue.pop(0)
                    self._start(nxt)
                elif self.on_close:
                    cb, self.on_close = self.on_close, None
                    cb()

    # ---------------------------------------------------------- 绘制
    def draw(self, surface) -> None:
        if self.phase == "hidden":
            return

        # 背景压暗
        dim = pygame.Surface((theme.SCREEN_W, theme.SCREEN_H), pygame.SRCALPHA)
        dim.fill((4, 8, 14, int(150 * self.alpha / 255)))
        surface.blit(dim, (0, 0))

        ease = theme.ease_out_cubic(min(1.0, self.elapsed / FADE_IN)) if self.phase == "in" else 1.0
        offset = int(18 * (1 - ease))

        layer = pygame.Surface((theme.SCREEN_W, theme.SCREEN_H), pygame.SRCALPHA)
        self._draw_panel(layer, offset)

        if self.alpha < 255:
            layer.set_alpha(self.alpha)
        surface.blit(layer, (0, 0))

    def _draw_panel(self, layer, offset: int) -> None:
        rect = DIALOG_RECT.move(0, offset)
        theme.panel(layer, rect, theme.PANEL, theme.PANEL_LINE, radius=16, alpha=246, border=2)

        scene = self.scene
        tone = theme.TONE_COLORS.get(scene.tone, theme.NEUTRAL)

        # 左侧竖色条 + 标题
        pygame.draw.rect(layer, tone, (rect.x + 24, rect.y + 26, 5, 34), border_radius=3)
        theme.draw_text(layer, scene.title, theme.font(27, bold=True), theme.TEXT, (rect.x + 40, rect.y + 24))
        sub = "Day %d" % scene.day
        theme.draw_text(layer, sub, theme.font(15), theme.TEXT_FAINT, (rect.right - 84, rect.y + 34))
        pygame.draw.line(layer, (52, 74, 90), (rect.x + 26, rect.y + 76), (rect.right - 26, rect.y + 76), 1)

        # 插图 + 像素风描边
        ill_rect = ILLUSTR_RECT.move(0, offset)
        pygame.draw.rect(layer, (12, 17, 24), ill_rect.inflate(8, 8), border_radius=4)
        ill = self.illustrations.get(scene.illust, ILLUSTR_RECT.size)
        layer.blit(ill, ill_rect.topleft)
        pygame.draw.rect(layer, (58, 82, 98), ill_rect.inflate(8, 8), 2, border_radius=4)
        # 四角装饰
        for cx, cy in ((ill_rect.left - 4, ill_rect.top - 4), (ill_rect.right + 4, ill_rect.top - 4),
                       (ill_rect.left - 4, ill_rect.bottom + 4), (ill_rect.right + 4, ill_rect.bottom + 4)):
            pygame.draw.rect(layer, tone, (cx - 3, cy - 3, 7, 7))

        self._draw_deltas(layer, rect)
        self._draw_text(layer, rect)
        self._draw_footer(layer, rect)

    def _draw_deltas(self, layer, rect) -> None:
        notes_rect = NOTES_RECT.move(0, rect.y - DIALOG_RECT.y)
        f = theme.font(15)
        x, y = notes_rect.x, notes_rect.y
        for label, value in self.scene.deltas:
            text = "%s %+d" % (label, value)
            color = theme.GOOD if value > 0 else theme.BAD
            w = f.size(text)[0] + 20
            if x + w > notes_rect.right:
                x = notes_rect.x
                y += 30
            theme.rounded_rect(layer, (x, y, w, 25), (22, 30, 40), radius=7, alpha=235)
            pygame.draw.rect(layer, color, (x, y, 3, 25), border_radius=2)
            theme.draw_text(layer, text, f, color, (x + 9, y + 4), shadow=False)
            x += w + 8

    def _draw_text(self, layer, rect) -> None:
        text_rect = TEXT_RECT.move(0, rect.y - DIALOG_RECT.y)
        f = theme.font(20)
        lines = self.pages[self.page] if self.pages else [""]

        visible = int(self.typed)
        y = text_rect.y
        for line in lines:
            if visible <= 0:
                break
            piece = line[:visible]
            visible -= len(line)
            if piece:
                theme.draw_text(layer, piece, f, (222, 230, 236), (text_rect.x, y), shadow=False)
            y += LINE_H

    def _draw_footer(self, layer, rect) -> None:
        f = theme.font(14)
        page_text = "%d / %d" % (self.page + 1, len(self.pages))
        theme.draw_text(layer, page_text, f, theme.TEXT_FAINT, (rect.right - 62, rect.bottom - 30), shadow=False)

        done = self.typed >= self.page_chars
        if done:
            label = "点击 / 空格 继续" if self.page < len(self.pages) - 1 else "点击 / 空格 关闭"
            color = theme.TEXT_DIM if int(self.blink * 2) % 2 == 0 else theme.TEXT_FAINT
            theme.draw_text(layer, label, f, color, (TEXT_RECT.x, rect.bottom - 32), shadow=False)
            if int(self.blink * 2) % 2 == 0:
                ax = TEXT_RECT.x + f.size(label)[0] + 12
                pygame.draw.polygon(layer, theme.ACCENT, [(ax, rect.bottom - 26), (ax + 10, rect.bottom - 26), (ax + 5, rect.bottom - 18)])
        else:
            theme.draw_text(layer, "…", f, theme.TEXT_FAINT, (TEXT_RECT.x, rect.bottom - 32), shadow=False)
