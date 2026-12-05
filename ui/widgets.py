"""控件：顶部状态栏、行动卡、派遣面板、值夜面板、选人卡。"""

from __future__ import annotations

import os

import pygame

from game.roster import CHARACTERS, SKILL_LABELS, char_name, minus_of, plus_of, skill_score
from game.state import CAPS, MORALE_CAP, TOTAL_DAYS, obedience

from . import theme

ASSET_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")

STATUS_BADGE = {
    "injury": ("伤", (226, 122, 96)),
    "poisoned": ("毒", (168, 120, 214)),
    "heatstroke": ("暑", (232, 168, 92)),
    "sick": ("病", (146, 188, 126)),
    "disabled": ("残", (178, 122, 112)),
    "fever": ("烧", (228, 104, 84)),
}


class Button:
    def __init__(self, rect, label, subtitle, action, accent=theme.ACCENT, big=False, enabled=True):
        self.rect = pygame.Rect(rect)
        self.label = label
        self.subtitle = subtitle
        self.action = action
        self.accent = accent
        self.big = big
        self.enabled = enabled
        self.hover = False
        self.press = 0.0

    def update(self, dt, mouse_pos):
        self.hover = self.enabled and self.rect.collidepoint(mouse_pos)
        if self.press > 0:
            self.press = max(0.0, self.press - dt * 3)

    def hit(self, pos) -> bool:
        return self.enabled and self.rect.collidepoint(pos)

    def draw(self, surface):
        x, y, w, h = self.rect
        lift = 2 if self.hover else 0
        fill = (34, 44, 58) if self.hover else theme.PANEL_SOFT
        if not self.enabled:
            fill = (24, 30, 38)
        line = self.accent if self.hover else (theme.PANEL_LINE if self.enabled else (52, 60, 70))
        theme.panel(surface, (x, y - lift, w, h), fill, line, radius=10, alpha=240, border=2)

        f = theme.font(24 if self.big else 19, bold=True)
        color = (self.accent if self.hover else theme.TEXT) if self.enabled else theme.TEXT_FAINT
        label = f.render(self.label, True, color)
        label_y = y - lift + 12 if self.subtitle else y - lift + (h - label.get_height()) // 2
        surface.blit(label, (x + (w - label.get_width()) // 2, label_y))

        if self.subtitle:
            fs = theme.font(13)
            sub = fs.render(self.subtitle, True, theme.TEXT_DIM if self.enabled else theme.TEXT_FAINT)
            surface.blit(sub, (x + (w - sub.get_width()) // 2, y - lift + h - sub.get_height() - 12))


class ActionCard:
    """白天的三选一卡片。"""

    def __init__(self, rect, index, action, locked_reason=None):
        self.rect = pygame.Rect(rect)
        self.index = index
        self.action = action
        self.locked = locked_reason
        self.hover = False
        self.appear = 0.0

    def update(self, dt, mouse_pos):
        self.appear = min(1.0, self.appear + dt * 3.2)
        self.hover = self.locked is None and self.rect.collidepoint(mouse_pos)

    def hit(self, pos) -> bool:
        return self.locked is None and self.rect.collidepoint(pos)

    def draw(self, surface):
        x, y, w, h = self.rect
        y += int((1 - theme.ease_out_cubic(self.appear)) * 18)

        alpha = 244 if self.locked is None else 238
        fill = (38, 50, 64) if self.hover else ((22, 28, 38) if self.locked else theme.PANEL)
        line = theme.ACCENT if self.hover else ((48, 62, 76) if self.locked else theme.PANEL_LINE)
        theme.panel(surface, (x, y, w, h), fill, line, radius=12, alpha=alpha, border=2)

        badge = pygame.Rect(x + 18, y + 18, 34, 34)
        bc = theme.ACCENT if self.locked is None else theme.TEXT_FAINT
        theme.rounded_rect(surface, badge, bc, radius=8)
        letter = "ABC"[self.index % 3]
        lf = theme.font(19, bold=True)
        img = lf.render(letter, True, (18, 22, 30))
        surface.blit(img, (badge.centerx - img.get_width() // 2, badge.centery - img.get_height() // 2))

        title_color = theme.TEXT if self.locked is None else theme.TEXT_FAINT
        tf = theme.font(20, bold=True)
        title_lines = theme.wrap_text(self.action.title, tf, w - 78)[:2]
        ty = y + 14
        for line in title_lines:
            theme.draw_text(surface, line, tf, title_color, (x + 64, ty))
            ty += 26

        sf = theme.font(14)
        sub_lines = theme.wrap_text(self.action.subtitle, sf, w - 76)[:2]
        sy = ty + 4
        for line in sub_lines:
            theme.draw_text(surface, line, sf, theme.TEXT_DIM, (x + 64, sy))
            sy += 19

        cost_rect = pygame.Rect(x + 18, y + h - 42, w - 36, 28)
        theme.rounded_rect(surface, cost_rect, (16, 22, 30), radius=8, alpha=200)
        small = theme.font(13)
        if self.locked:
            theme.draw_text(surface, "× " + self.locked, small, theme.BAD, (cost_rect.x + 10, cost_rect.y + 5))
        else:
            theme.draw_icon(surface, "stamina", (cost_rect.x + 9, cost_rect.y + 6, 15, 15), theme.ACCENT)
            theme.draw_text(surface, self.action.cost_text, small, theme.ACCENT, (cost_rect.x + 31, cost_rect.y + 5))
            if self.action.skill_label:
                label = "需要：%s" % self.action.skill_label
                theme.draw_text(surface, label, small, theme.TEXT_DIM,
                                (cost_rect.right - small.size(label)[0] - 10, cost_rect.y + 5), shadow=False)


class RouteCard:
    def __init__(self, rect, choice, index):
        self.rect = pygame.Rect(rect)
        self.choice = choice
        self.index = index
        self.hover = False
        self.appear = 0.0

    def update(self, dt, mouse_pos):
        self.appear = min(1.0, self.appear + dt * 2.6)
        self.hover = self.rect.collidepoint(mouse_pos)

    def hit(self, pos) -> bool:
        return self.rect.collidepoint(pos)

    def draw(self, surface, illustrations):
        x, y, w, h = self.rect
        y += int((1 - theme.ease_out_cubic(self.appear)) * 24)
        theme.panel(surface, (x, y, w, h), (34, 46, 60) if self.hover else theme.PANEL,
                    theme.ACCENT if self.hover else theme.PANEL_LINE, radius=14, border=2)

        thumb_full = illustrations.get(self.choice["illust"], (w - 32, 300))
        thumb = thumb_full.subsurface((0, (thumb_full.get_height() - 150) // 2, thumb_full.get_width(), 150)).copy()
        surface.blit(thumb, (x + 16, y + 16))

        tf = theme.font(24, bold=True)
        theme.draw_text(surface, self.choice["title"], tf, theme.ACCENT if self.hover else theme.TEXT, (x + 20, y + 180))
        sf = theme.font(16)
        theme.draw_text(surface, self.choice["subtitle"], sf, theme.TEXT_DIM, (x + 20, y + 216))

        body = theme.font(15)
        lines = theme.wrap_text(self.choice["text"], body, w - 40)[:4]
        by = y + 248
        for line in lines:
            theme.draw_text(surface, line, body, (206, 216, 222), (x + 20, by))
            by += 22


class CrewCard:
    """开局选人卡：一名候选人，含正面 / 负面两条能力。"""

    W, H = 300, 150

    def __init__(self, rect, member_id, portrait, index):
        self.rect = pygame.Rect(rect)
        self.member_id = member_id
        self.member = CHARACTERS[member_id]
        self.plus = plus_of(member_id)
        self.minus = minus_of(member_id)
        self.portrait = portrait
        self.index = index
        self.selected = False
        self.captain = False
        self.hover = False
        self.appear = 0.0

    def update(self, dt, mouse_pos):
        self.appear = min(1.0, self.appear + dt * 3.0)
        self.hover = self.rect.collidepoint(mouse_pos)

    def hit(self, pos) -> bool:
        return self.rect.collidepoint(pos)

    def draw(self, surface):
        x, y, w, h = self.rect
        y += int((1 - theme.ease_out_cubic(self.appear)) * 16)
        color = self.member["color"]

        fill = (30, 40, 54) if (self.hover and not self.selected) else theme.PANEL
        line = theme.ACCENT if self.captain else (color if self.selected else
                                                 (theme.PANEL_LINE if not self.hover else (96, 128, 148)))
        theme.panel(surface, (x, y, w, h), fill, line, radius=12, alpha=244, border=3 if self.selected else 2)

        if self.portrait:
            img = self.portrait
            surface.blit(img, (x + 8, y + h - img.get_height() - 8))

        nf = theme.font(19, bold=True)
        theme.draw_text(surface, self.member["name"], nf, theme.TEXT, (x + 92, y + 10))
        theme.draw_text(surface, self.member["title"], theme.font(11), theme.TEXT_FAINT,
                        (x + 96 + nf.size(self.member["name"])[0], y + 16), shadow=False)

        # 正面
        py = y + 38
        theme.rounded_rect(surface, (x + 90, py, w - 100, 22), (18, 26, 34), radius=6, alpha=220)
        theme.draw_text(surface, "+", theme.font(12, bold=True), theme.GOOD, (x + 96, py + 4), shadow=False)
        theme.draw_text(surface, self.plus["name"], theme.font(12, bold=True), theme.GOOD, (x + 108, py + 4), shadow=False)
        brief = self.plus["brief"]
        bf = theme.font(10)
        while bf.size(brief)[0] > w - 150 and len(brief) > 3:
            brief = brief[:-2] + "…"
        theme.draw_text(surface, brief, bf, (186, 206, 190), (x + 152, py + 6), shadow=False)

        # 负面
        my = py + 26
        theme.rounded_rect(surface, (x + 90, my, w - 100, 22), (26, 20, 22), radius=6, alpha=220)
        theme.draw_text(surface, "−", theme.font(12, bold=True), theme.BAD, (x + 96, my + 4), shadow=False)
        theme.draw_text(surface, self.minus["name"], theme.font(12, bold=True), theme.BAD, (x + 108, my + 4), shadow=False)
        brief = self.minus["brief"]
        while bf.size(brief)[0] > w - 150 and len(brief) > 3:
            brief = brief[:-2] + "…"
        theme.draw_text(surface, brief, bf, (214, 176, 170), (x + 152, my + 6), shadow=False)

        qf = theme.font(10)
        lines = theme.wrap_text(self.member["tagline"], qf, w - 104)[:2]
        qy = my + 28
        for line in lines:
            theme.draw_text(surface, line, qf, theme.TEXT_FAINT, (x + 92, qy), shadow=False)
            qy += 14

        if self.selected:
            badge = pygame.Rect(x + w - 30, y + 10, 20, 20)
            theme.rounded_rect(surface, badge, theme.ACCENT if self.captain else color, radius=10)
            mark = "★" if self.captain else ""
            if mark:
                mf = theme.font(12, bold=True)
                img = mf.render(mark, True, (18, 22, 30))
                surface.blit(img, (badge.centerx - img.get_width() // 2, badge.centery - img.get_height() // 2))
            else:
                pygame.draw.lines(surface, (16, 20, 28), False,
                                  [(badge.x + 5, badge.centery), (badge.centerx - 1, badge.bottom - 6),
                                   (badge.right - 4, badge.y + 5)], 3)


class ChoiceTile:
    """派遣/值夜用的可点大块：带标题、副标题、可选状态。"""

    def __init__(self, rect, key, title, subtitle, detail="", enabled=True, accent=theme.ACCENT):
        self.rect = pygame.Rect(rect)
        self.key = key
        self.title = title
        self.subtitle = subtitle
        self.detail = detail
        self.enabled = enabled
        self.accent = accent
        self.selected = False
        self.hover = False
        self.portrait = None
        self.badges = []          # [(text, color)]
        self.footer = ""

    def update(self, dt, mouse_pos):
        self.hover = self.enabled and self.rect.collidepoint(mouse_pos)

    def hit(self, pos) -> bool:
        return self.enabled and self.rect.collidepoint(pos)

    def draw(self, surface):
        x, y, w, h = self.rect
        fill = (36, 48, 62) if self.selected else ((30, 40, 54) if self.hover else theme.PANEL)
        line = self.accent if (self.selected or self.hover) else (theme.PANEL_LINE if self.enabled else (50, 58, 68))
        theme.panel(surface, (x, y, w, h), fill, line, radius=11, alpha=242, border=3 if self.selected else 2)

        text_x = x + 14
        if self.portrait:
            surface.blit(self.portrait, (x + 10, y + h - self.portrait.get_height() - 8))
            text_x = x + 14 + self.portrait.get_width() + 8

        tf = theme.font(19, bold=True)
        theme.draw_text(surface, self.title, tf, theme.TEXT if self.enabled else theme.TEXT_FAINT, (text_x, y + 12))

        sf = theme.font(13)
        sy = y + 38
        for line in theme.wrap_text(self.subtitle, sf, x + w - text_x - 14)[:2]:
            theme.draw_text(surface, line, sf, theme.TEXT_DIM, (text_x, sy), shadow=False)
            sy += 17

        if self.badges:
            bx = text_x
            bf = theme.font(11, bold=True)
            for text, color in self.badges:
                bw = bf.size(text)[0] + 14
                theme.rounded_rect(surface, (bx, y + h - 30, bw, 20), (18, 24, 32), radius=6, alpha=225)
                theme.draw_text(surface, text, bf, color, (bx + 7, y + h - 26), shadow=False)
                bx += bw + 6

        if self.footer:
            theme.draw_text(surface, self.footer, theme.font(11), theme.TEXT_FAINT,
                            (text_x, y + h - 30), shadow=False)

        if self.selected:
            pygame.draw.rect(surface, self.accent, (x, y, 5, h), border_radius=3)


class HUD:
    """顶部状态栏：天数、补给、主线进度、三名角色的个人士气与伤病。"""

    SUPPLIES = [("food", "食物"), ("water", "淡水"), ("stamina", "体力"), ("bandage", "绷带")]
    INVENTORY = [("wood", "木材"), ("vine", "藤蔓"), ("mirror", "镜面")]

    def __init__(self):
        self.busts = {}
        for cid in CHARACTERS:
            path = os.path.join(ASSET_DIR, "chars", "%s-bust.png" % cid)
            if os.path.exists(path):
                img = pygame.image.load(path).convert_alpha()
                self.busts[cid] = pygame.transform.smoothscale(img, (44, 44))

    @staticmethod
    def _color_for(key, value):
        if key in ("food", "water"):
            return theme.BAD if value <= 2 else theme.TEXT
        if key == "stamina":
            return theme.BAD if value <= 3 else theme.TEXT
        if key == "bandage":
            return theme.BAD if value == 0 else theme.TEXT
        return theme.TEXT

    def draw(self, surface, state, phase_text, day_override=None):
        bar = pygame.Surface((theme.SCREEN_W, theme.HUD_H), pygame.SRCALPHA)
        bar.fill((10, 15, 22, 220))
        pygame.draw.line(bar, (52, 76, 92, 220), (0, theme.HUD_H - 1), (theme.SCREEN_W, theme.HUD_H - 1), 1)
        surface.blit(bar, (0, 0))

        # 天数
        shown_day = day_override or state.day
        theme.draw_text(surface, "DAY %d" % min(shown_day, TOTAL_DAYS), theme.font(28, bold=True), theme.ACCENT, (20, 10))
        theme.draw_text(surface, "/ %d" % TOTAL_DAYS, theme.font(14), theme.TEXT_FAINT, (126, 22))
        theme.draw_text(surface, phase_text, theme.font(13), theme.TEXT_DIM, (20, 50), shadow=False)

        # 补给（第一行）
        x = 164
        vf = theme.font(18, bold=True)
        lf = theme.font(10)
        for key, label in self.SUPPLIES:
            value = getattr(state, key)
            cap = CAPS[key]
            color = self._color_for(key, value)
            theme.rounded_rect(surface, (x, 8, 92, 46), (21, 29, 40), radius=8, alpha=228)
            theme.draw_icon(surface, key, (x + 8, 16, 14, 14), theme.ACCENT_DIM)
            theme.draw_text(surface, str(value), vf, color, (x + 27, 9))
            theme.draw_text(surface, label, lf, theme.TEXT_FAINT, (x + 29, 34), shadow=False)
            ratio = max(0.0, min(1.0, value / cap))
            pygame.draw.rect(surface, (34, 44, 58), (x + 7, 48, 78, 3), border_radius=2)
            pygame.draw.rect(surface, color, (x + 7, 48, int(78 * ratio), 3), border_radius=2)
            x += 98

        # 主线
        route = state.route
        badge = pygame.Rect(568, 8, 186, 46)
        color = theme.NEUTRAL if route else theme.TEXT_FAINT
        theme.rounded_rect(surface, badge, (21, 29, 40), radius=8, alpha=225)
        theme.rounded_rect(surface, (badge.x + 9, badge.y + 12, 5, 22), color, radius=3)
        theme.draw_text(surface, {"signal": "求救信号线", "raft": "自制木筏线"}.get(route, "路线未定"),
                        theme.font(15, bold=True), color, (badge.x + 22, badge.y + 6))
        if route == "signal":
            extra = "装置 %d/2%s" % (state.signal_progress, " · 加固" if state.signal_stable else "")
        elif route == "raft":
            extra = "木筏 %d/3%s" % (state.raft_progress, " · 加固" if state.raft_reinforced else "")
        else:
            extra = "Day 3 决定"
        theme.draw_text(surface, extra, lf, theme.TEXT_FAINT, (badge.x + 23, badge.y + 28), shadow=False)

        # 背包（第二行左）
        inv = [(k, l, getattr(state, k)) for k, l in self.INVENTORY]
        ix = 164
        small = theme.font(14, bold=True)
        tiny = theme.font(10)
        for key, label, value in inv:
            theme.rounded_rect(surface, (ix, 62, 92, 44), (15, 21, 29), radius=7, alpha=210)
            theme.draw_icon(surface, key, (ix + 8, 72, 15, 15), theme.ACCENT_DIM)
            theme.draw_text(surface, "%d" % value, small, theme.TEXT_DIM, (ix + 29, 66))
            theme.draw_text(surface, label, tiny, theme.TEXT_FAINT, (ix + 30, 87), shadow=False)
            ix += 98

        # 三名角色（第二行右）：个人士气条 + 服从度 + 状态角标
        mx = 560
        for member in state.crew[:3]:
            card = pygame.Rect(mx, 58, 236, 50)
            theme.rounded_rect(surface, card, (18, 25, 34), radius=8, alpha=228)
            img = self.busts.get(member.id)
            if img:
                if not member.alive:
                    img = img.copy()
                    img.fill((110, 110, 110, 255), special_flags=pygame.BLEND_RGBA_MULT)
                surface.blit(img, (mx + 3, 61))

            name_color = theme.TEXT if member.alive else theme.TEXT_FAINT
            theme.draw_text(surface, member.name, theme.font(12, bold=True), name_color, (mx + 50, 60), shadow=False)
            if member.id == state.captain:
                theme.draw_text(surface, "队长", theme.font(9, bold=True), theme.ACCENT, (mx + 204, 62), shadow=False)

            ratio = max(0.0, min(1.0, member.morale / MORALE_CAP))
            mcolor = theme.GOOD if member.morale >= 55 else (theme.ACCENT if member.morale >= 35 else theme.BAD)
            pygame.draw.rect(surface, (34, 44, 58), (mx + 50, 77, 120, 5), border_radius=2)
            pygame.draw.rect(surface, mcolor, (mx + 50, 77, int(120 * ratio), 5), border_radius=2)
            theme.draw_text(surface, str(member.morale), theme.font(11, bold=True), mcolor, (mx + 176, 72), shadow=False)

            ob = obedience(member)
            ob_color = theme.BAD if ob < 30 else (theme.ACCENT if ob < 60 else theme.TEXT_FAINT)
            theme.draw_text(surface, "服从 %d" % ob, theme.font(9), ob_color, (mx + 50, 88), shadow=False)
            theme.draw_text(surface, "生命 %d" % member.hp, theme.font(9),
                            theme.BAD if member.hp <= 3 else theme.TEXT_FAINT, (mx + 96, 88), shadow=False)

            sx = mx + 148
            bf = theme.font(9, bold=True)
            for key, (label, scolor) in STATUS_BADGE.items():
                if not member.has(key):
                    continue
                theme.rounded_rect(surface, (sx, 87, 14, 13), (26, 20, 22), radius=3, alpha=235)
                theme.draw_text(surface, label, bf, scolor, (sx + 4, 88), shadow=False)
                sx += 15

            mx += 240
