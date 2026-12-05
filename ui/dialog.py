"""剧情弹窗：结论条 + 插图 + 文字 + 后果清单，带淡入淡出与打字机。

布局（相对 DIALOG_RECT）：
    y+20   标题 + 天数
    y+66   结论条：成了 / 有得有失 / 没成 / 致命 + 一句话结果
    y+112  左：插图        右：正文（打字机、分页）
    y+392  左：结果与代价   右：数值变化 chips

淡入 0.30s 透明度 0→255 且整体上浮 18px；淡出 0.22s。
长文本自动分页，点击/空格先补完本页，再翻页，最后一页关闭。
"""

from __future__ import annotations

import pygame

from game.state import MORALE_CAP, STATUS_LABELS, TOTAL_DAYS

from . import theme

DIALOG_RECT = pygame.Rect(88, 56, 1104, 576)
ILLUSTR_RECT = pygame.Rect(112, 168, 480, 300)
TEXT_RECT = pygame.Rect(620, 168, 540, 300)
NOTES_RECT = pygame.Rect(112, 490, 480, 86)
DELTA_RECT = pygame.Rect(620, 502, 540, 62)

FADE_IN = 0.30
FADE_OUT = 0.22
CHARS_PER_SEC = 46.0
LINE_H = 32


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
        pygame.draw.rect(layer, tone, (rect.x + 22, rect.y + 20, 5, 34), border_radius=3)
        title = scene.title
        tf = theme.font(28, bold=True)
        while tf.size(title)[0] > rect.width - 240 and len(title) > 6:
            title = title[:-2] + "…"
        theme.draw_text(layer, title, tf, theme.TEXT, (rect.x + 38, rect.y + 18))
        theme.draw_text(layer, "Day %d / %d" % (scene.day, TOTAL_DAYS), theme.font(14), theme.TEXT_FAINT,
                        (rect.right - 108, rect.y + 30))

        self._draw_verdict(layer, rect)
        self._draw_illustration(layer, rect, tone)
        self._draw_notes(layer, rect)
        self._draw_text(layer, rect)
        self._draw_deltas(layer, rect)
        self._draw_crew(layer, rect)
        self._draw_footer(layer, rect)

    def _draw_verdict(self, layer, rect) -> None:
        scene = self.scene
        level = getattr(scene, "verdict", "neutral") or "neutral"
        color = theme.VERDICT_COLORS.get(level, theme.VERDICT_COLORS["neutral"])
        label = theme.VERDICT_LABEL.get(level, "提示")

        strip = pygame.Rect(rect.x + 24, rect.y + 66, rect.width - 48, 36)
        theme.rounded_rect(layer, strip, (16, 22, 30), radius=9, alpha=225)
        theme.rounded_rect(layer, (strip.x, strip.y, 5, strip.height), color, radius=2)

        lf = theme.font(15, bold=True)
        theme.draw_text(layer, label, lf, color, (strip.x + 16, strip.y + 9), shadow=False)
        theme.draw_text(layer, "·", lf, theme.TEXT_FAINT, (strip.x + 16 + lf.size(label)[0] + 6, strip.y + 9), shadow=False)

        hf = theme.font(17)
        x = strip.x + 16 + lf.size(label)[0] + 22
        head = getattr(scene, "headline", "") or ""
        if not head:
            head = scene.notes[0] if scene.notes else ""
        max_w = strip.right - 18 - x
        while hf.size(head)[0] > max_w and len(head) > 4:
            head = head[:-2] + "…"
        theme.draw_text(layer, head, hf, (214, 224, 230), (x, strip.y + 7), shadow=False)

    def _draw_illustration(self, layer, rect, tone) -> None:
        ill_rect = ILLUSTR_RECT.move(0, rect.y - DIALOG_RECT.y)
        pygame.draw.rect(layer, (12, 17, 24), ill_rect.inflate(8, 8), border_radius=4)
        ill = self.illustrations.get(self.scene.illust, ILLUSTR_RECT.size)
        layer.blit(ill, ill_rect.topleft)

        # 底部压暗，压住像素图下缘，让边框更稳
        shade = pygame.Surface((ill_rect.width, 46), pygame.SRCALPHA)
        for i in range(46):
            shade.fill((8, 12, 18, int(70 * (i / 46.0))), (0, i, ill_rect.width, 1))
        layer.blit(shade, (ill_rect.x, ill_rect.bottom - 46))

        pygame.draw.rect(layer, (58, 82, 98), ill_rect.inflate(8, 8), 2, border_radius=4)
        for cx, cy in ((ill_rect.left - 4, ill_rect.top - 4), (ill_rect.right + 4, ill_rect.top - 4),
                       (ill_rect.left - 4, ill_rect.bottom + 4), (ill_rect.right + 4, ill_rect.bottom + 4)):
            pygame.draw.rect(layer, tone, (cx - 3, cy - 3, 7, 7))

    def _draw_notes(self, layer, rect) -> None:
        notes = [n for n in self.scene.notes if n]
        if not notes:
            return
        nr = NOTES_RECT.move(0, rect.y - DIALOG_RECT.y)

        theme.draw_text(layer, "结果与代价", theme.font(13, bold=True), theme.TEXT_FAINT,
                        (nr.x, nr.y), shadow=False)
        pygame.draw.line(layer, (44, 62, 76), (nr.x + 78, nr.y + 9), (nr.right, nr.y + 9), 1)

        f = theme.font(14)
        y = nr.y + 22
        for note in notes[:4]:
            color = theme.ACCENT if note.startswith("【") else (188, 200, 210)
            for line in theme.wrap_text("· " + note, f, nr.width)[:2]:
                if y + 19 > nr.bottom:
                    return
                theme.draw_text(layer, line, f, color, (nr.x, y), shadow=False)
                y += 19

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

    def _draw_deltas(self, layer, rect) -> None:
        dr = DELTA_RECT.move(0, rect.y - DIALOG_RECT.y)
        deltas = list(self.scene.deltas)
        if not deltas:
            return

        # 紧跟正文下沿：正文短的时候不留一大片空白，长的时候再落到面板底部
        lines = len(self.pages[self.page]) if self.pages else 1
        flow_y = TEXT_RECT.y + lines * LINE_H + 26
        top = min(flow_y, dr.y)
        top = max(top, TEXT_RECT.y + 120)

        pygame.draw.line(layer, (44, 62, 76), (dr.x, top - 26), (dr.right, top - 26), 1)
        theme.draw_text(layer, "数值变化", theme.font(13, bold=True), theme.TEXT_FAINT,
                        (dr.x, top - 20), shadow=False)

        f = theme.font(15)
        x, y = dr.x, top
        for label, value in deltas:
            text = "%s %+d" % (label, value)
            color = theme.GOOD if value > 0 else theme.BAD
            w = f.size(text)[0] + 22
            if x + w > dr.right:
                x = dr.x
                y += 30
                if y > dr.bottom + 40:
                    return
            theme.rounded_rect(layer, (x, y, w, 25), (22, 30, 40), radius=7, alpha=235)
            pygame.draw.rect(layer, color, (x, y, 3, 25), border_radius=2)
            theme.draw_text(layer, text, f, color, (x + 10, y + 4), shadow=False)
            x += w + 8

    def _draw_crew(self, layer, rect) -> None:
        crew = getattr(self.scene, "crew_status", None) or []
        if not crew:
            return
        top = 452 + (rect.y - DIALOG_RECT.y)
        theme.draw_text(layer, "队伍状态", theme.font(13, bold=True), theme.TEXT_FAINT,
                        (TEXT_RECT.x, top), shadow=False)
        pygame.draw.line(layer, (44, 62, 76), (TEXT_RECT.x + 66, top + 9), (TEXT_RECT.right, top + 9), 1)

        x = TEXT_RECT.x
        for member in crew[:3]:
            card = pygame.Rect(x, top + 22, 172, 76)
            fill = (20, 26, 35) if member["alive"] else (26, 22, 24)
            theme.rounded_rect(layer, card, fill, radius=8, alpha=232)
            name_color = (222, 230, 236) if member["alive"] else (140, 132, 134)
            theme.draw_text(layer, member["name"], theme.font(13, bold=True), name_color,
                            (card.x + 8, card.y + 6), shadow=False)
            if member.get("captain"):
                theme.draw_text(layer, "队长", theme.font(9, bold=True), theme.ACCENT,
                                (card.x + 52, card.y + 8), shadow=False)
            hp_color = theme.BAD if member["hp"] <= 3 else (170, 184, 196)
            theme.draw_text(layer, "生命 %d" % member["hp"], theme.font(10), hp_color,
                            (card.right - 46, card.y + 8), shadow=False)

            ratio = max(0.0, min(1.0, member["morale"] / MORALE_CAP))
            mcolor = theme.GOOD if member["morale"] >= 55 else (theme.ACCENT if member["morale"] >= 35 else theme.BAD)
            pygame.draw.rect(layer, (34, 44, 58), (card.x + 8, card.y + 30, 120, 5), border_radius=2)
            pygame.draw.rect(layer, mcolor, (card.x + 8, card.y + 30, int(120 * ratio), 5), border_radius=2)
            theme.draw_text(layer, str(member["morale"]), theme.font(10, bold=True), mcolor,
                            (card.x + 134, card.y + 26), shadow=False)

            if member["statuses"]:
                sx = card.x + 8
                for label in member["statuses"][:4]:
                    w = theme.font(9, bold=True).size(label)[0] + 10
                    theme.rounded_rect(layer, (sx, card.y + 44, w, 15), (44, 24, 24), radius=4, alpha=235)
                    theme.draw_text(layer, label, theme.font(9, bold=True), (226, 150, 130),
                                    (sx + 5, card.y + 46), shadow=False)
                    sx += w + 5
            elif member["alive"]:
                theme.draw_text(layer, "状态正常", theme.font(9), (120, 146, 132),
                                (card.x + 8, card.y + 46), shadow=False)
            else:
                theme.draw_text(layer, "已离队", theme.font(9), (170, 120, 118),
                                (card.x + 8, card.y + 46), shadow=False)

            x += 184

    def _draw_footer(self, layer, rect) -> None:
        f = theme.font(14)
        page_text = "%d / %d" % (self.page + 1, len(self.pages))
        theme.draw_text(layer, page_text, f, theme.TEXT_FAINT, (rect.right - 62, rect.bottom - 30), shadow=False)

        done = self.typed >= self.page_chars
        if done:
            label = "点击 / 空格 继续" if self.page < len(self.pages) - 1 else "点击 / 空格 关闭"
            color = theme.TEXT_DIM if int(self.blink * 2) % 2 == 0 else theme.TEXT_FAINT
            tx = TEXT_RECT.x
            ty = rect.bottom - 32
            theme.draw_text(layer, label, f, color, (tx, ty), shadow=False)
            if int(self.blink * 2) % 2 == 0:
                ax = tx + f.size(label)[0] + 12
                pygame.draw.polygon(layer, theme.ACCENT, [(ax, ty + 6), (ax + 10, ty + 6), (ax + 5, ty + 14)])
        else:
            theme.draw_text(layer, "…", f, theme.TEXT_FAINT, (TEXT_RECT.x, rect.bottom - 32), shadow=False)
