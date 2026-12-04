"""控件：顶部状态栏、行动卡片、按钮、路线卡。"""

from __future__ import annotations

import os

import pygame

from game.roster import ABILITIES, MEMBERS, ability_key
from game.state import CAPS, TOTAL_DAYS

from . import theme

ASSET_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")


class Button:
    def __init__(self, rect, label, subtitle, action, accent=theme.ACCENT, big=False):
        self.rect = pygame.Rect(rect)
        self.label = label
        self.subtitle = subtitle
        self.action = action
        self.accent = accent
        self.big = big
        self.hover = False
        self.press = 0.0

    def update(self, dt, mouse_pos):
        self.hover = self.rect.collidepoint(mouse_pos)
        if self.press > 0:
            self.press = max(0.0, self.press - dt * 3)

    def hit(self, pos) -> bool:
        return self.rect.collidepoint(pos)

    def draw(self, surface):
        x, y, w, h = self.rect
        lift = 2 if self.hover else 0
        fill = (34, 44, 58) if self.hover else theme.PANEL_SOFT
        line = self.accent if self.hover else theme.PANEL_LINE
        theme.panel(surface, (x, y - lift, w, h), fill, line, radius=10, alpha=240, border=2)

        f = theme.font(24 if self.big else 19, bold=True)
        label = f.render(self.label, True, self.accent if self.hover else theme.TEXT)
        if self.subtitle:
            label_y = y - lift + 12
        else:
            label_y = y - lift + (h - label.get_height()) // 2
        surface.blit(label, (x + (w - label.get_width()) // 2, label_y))

        if self.subtitle:
            fs = theme.font(13)
            sub = fs.render(self.subtitle, True, theme.TEXT_DIM)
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

        # 序号块
        badge = pygame.Rect(x + 18, y + 18, 34, 34)
        bc = theme.ACCENT if self.locked is None else theme.TEXT_FAINT
        theme.rounded_rect(surface, badge, bc, radius=8)
        letter = "ABC"[self.index % 3]
        lf = theme.font(19, bold=True)
        img = lf.render(letter, True, (18, 22, 30))
        surface.blit(img, (badge.centerx - img.get_width() // 2, badge.centery - img.get_height() // 2))

        title_color = theme.TEXT if self.locked is None else theme.TEXT_FAINT
        tf = theme.font(21, bold=True)
        title_lines = theme.wrap_text(self.action.title, tf, w - 78)[:2]
        ty = y + 16
        for line in title_lines:
            theme.draw_text(surface, line, tf, title_color, (x + 64, ty))
            ty += 28

        sf = theme.font(15)
        sub_lines = theme.wrap_text(self.action.subtitle, sf, w - 76)[:2]
        sy = ty + 6
        for line in sub_lines:
            theme.draw_text(surface, line, sf, theme.TEXT_DIM, (x + 64, sy))
            sy += 21

        # 底部：消耗 + 锁定提示
        cost_rect = pygame.Rect(x + 18, y + h - 44, w - 36, 30)
        theme.rounded_rect(surface, cost_rect, (16, 22, 30), radius=8, alpha=200)
        if self.locked:
            theme.draw_text(surface, "× " + self.locked, sf, theme.BAD, (cost_rect.x + 10, cost_rect.y + 5))
        else:
            theme.draw_icon(surface, "stamina", (cost_rect.x + 10, cost_rect.y + 7, 16, 16), theme.ACCENT)
            theme.draw_text(surface, self.action.cost_text, sf, theme.ACCENT, (cost_rect.x + 34, cost_rect.y + 5))


class RouteCard:
    """Day3 的两条主线选择卡。"""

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
    """开局选人卡：一名候选队员，可点选/取消。"""

    W, H = 372, 196

    def __init__(self, rect, member_id, portrait, index):
        self.rect = pygame.Rect(rect)
        self.member = MEMBERS[member_id]
        self.ability = ABILITIES[ability_key(member_id)]
        self.portrait = portrait
        self.index = index
        self.selected = False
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
        line = color if self.selected else (theme.PANEL_LINE if not self.hover else (96, 128, 148))
        theme.panel(surface, (x, y, w, h), fill, line, radius=12, alpha=244, border=3 if self.selected else 2)

        # 立绘：限宽 118，避免宽体角色压到右侧文字列
        if self.portrait:
            img = self.portrait
            surface.blit(img, (x + 12 + (118 - img.get_width()) // 2, y + h - img.get_height() - 6))

        # 名字 + 身份
        nf = theme.font(22, bold=True)
        theme.draw_text(surface, self.member["name"], nf, theme.TEXT, (x + 144, y + 14))
        tf = theme.font(12)
        theme.draw_text(surface, self.member["title"], tf, theme.TEXT_FAINT,
                        (x + 148 + nf.size(self.member["name"])[0], y + 22), shadow=False)

        # 能力条
        ab = pygame.Rect(x + 142, y + 48, w - 158, 26)
        theme.rounded_rect(surface, ab, (18, 24, 33), radius=7, alpha=230)
        theme.rounded_rect(surface, (ab.x, ab.y, 4, ab.height), color, radius=2)
        theme.draw_text(surface, self.ability["name"], theme.font(14, bold=True), color, (ab.x + 12, ab.y + 5), shadow=False)
        brief = self.ability["brief"]
        bf = theme.font(12)
        while bf.size(brief)[0] > ab.width - 84 and len(brief) > 4:
            brief = brief[:-2] + "…"
        theme.draw_text(surface, brief, bf, theme.TEXT_DIM, (ab.x + 64, ab.y + 7), shadow=False)

        # 性格一句
        qf = theme.font(12)
        lines = theme.wrap_text(self.member["tagline"], qf, w - 158)[:2]
        qy = y + 84
        for line in lines:
            theme.draw_text(surface, line, qf, theme.TEXT_DIM, (x + 144, qy), shadow=False)
            qy += 17

        # 语音：按可用宽度截断，避免顶到卡片右边
        vf = theme.font(12)
        voice = "「%s」" % self.member["voice"]
        while vf.size(voice)[0] > w - 156 and len(voice) > 4:
            voice = voice[:-2] + "」"
        theme.draw_text(surface, voice, vf, theme.TEXT_FAINT, (x + 144, y + h - 30), shadow=False)

        # 选中角标
        if self.selected:
            badge = pygame.Rect(x + w - 34, y + 12, 22, 22)
            theme.rounded_rect(surface, badge, color, radius=11)
            pygame.draw.lines(surface, (16, 20, 28), False,
                              [(badge.x + 6, badge.centery), (badge.centerx - 1, badge.bottom - 7),
                               (badge.right - 5, badge.y + 6)], 3)


class HUD:
    """顶部状态栏：天数、六项资源、主线进度、队伍（含能力标签）。"""

    CHIPS = [
        ("food", "食物"),
        ("water", "淡水"),
        ("stamina", "体力"),
        ("bandage", "绷带"),
        ("morale", "士气"),
        ("hp", "生命"),
    ]

    def __init__(self):
        self.busts = {}
        for cid in ("naiva",) + tuple(MEMBERS.keys()):
            path = os.path.join(ASSET_DIR, "chars", "%s-bust.png" % cid)
            if os.path.exists(path):
                img = pygame.image.load(path).convert_alpha()
                self.busts[cid] = pygame.transform.smoothscale(img, (52, 52))

    @staticmethod
    def _chip_color(key, value, cap):
        if key == "hp":
            return theme.BAD if value <= 3 else theme.GOOD
        if key == "morale":
            return theme.BAD if value <= 20 else theme.NEUTRAL
        if key in ("food", "water"):
            return theme.BAD if value <= 1 else theme.TEXT
        if key == "stamina":
            return theme.BAD if value <= 2 else theme.TEXT
        return theme.TEXT

    def draw(self, surface, state, phase_text, day_override=None):
        bar = pygame.Surface((theme.SCREEN_W, theme.HUD_H), pygame.SRCALPHA)
        bar.fill((10, 15, 22, 218))
        pygame.draw.line(bar, (52, 76, 92, 220), (0, theme.HUD_H - 1), (theme.SCREEN_W, theme.HUD_H - 1), 1)
        surface.blit(bar, (0, 0))

        # 天数
        df = theme.font(30, bold=True)
        shown_day = day_override or state.day
        theme.draw_text(surface, "DAY %d" % min(shown_day, TOTAL_DAYS), df, theme.ACCENT, (22, 12))
        sf = theme.font(15)
        theme.draw_text(surface, "/ %d" % TOTAL_DAYS, sf, theme.TEXT_FAINT, (132, 25))
        theme.draw_text(surface, phase_text, sf, theme.TEXT_DIM, (22, 54))

        # 资源
        values = {
            "food": state.food, "water": state.water, "stamina": state.stamina,
            "bandage": state.bandage, "morale": state.morale, "hp": state.hp,
        }
        x = 170
        vf = theme.font(22, bold=True)
        lf = theme.font(12)
        for key, label in self.CHIPS:
            value = values[key]
            cap = CAPS[key]
            color = self._chip_color(key, value, cap)
            theme.rounded_rect(surface, (x, 12, 100, 58), (21, 29, 40), radius=9, alpha=228)
            theme.draw_icon(surface, key, (x + 10, 23, 18, 18), theme.ACCENT_DIM)
            theme.draw_text(surface, str(value), vf, color, (x + 34, 16))
            theme.draw_text(surface, label, lf, theme.TEXT_FAINT, (x + 35, 42), shadow=False)
            ratio = max(0.0, min(1.0, value / cap))
            pygame.draw.rect(surface, (34, 44, 58), (x + 8, 63, 84, 3), border_radius=2)
            pygame.draw.rect(surface, color, (x + 8, 63, int(84 * ratio), 3), border_radius=2)
            x += 106

        # 主线徽章
        badge = pygame.Rect(812, 16, 160, 52)
        route = state.route
        color = theme.NEUTRAL if route else theme.TEXT_FAINT
        text = {"signal": "求救信号线", "raft": "自制木筏线"}.get(route, "路线未定")
        theme.rounded_rect(surface, badge, (21, 29, 40), radius=9, alpha=225)
        theme.rounded_rect(surface, (badge.x + 10, badge.y + 13, 6, 24), color, radius=3)
        bf = theme.font(17, bold=True)
        theme.draw_text(surface, text, bf, color, (badge.x + 26, badge.y + 7))
        if route == "signal":
            extra = "装置 %d/2%s" % (state.signal_progress, " · 已加固" if state.signal_stable else "")
        elif route == "raft":
            extra = "木筏 %d/3%s" % (state.raft_progress, " · 已加固" if state.raft_reinforced else "")
        else:
            extra = "Day 3 决定"
        theme.draw_text(surface, extra, lf, theme.TEXT_FAINT, (badge.x + 27, badge.y + 32))

        # 队伍：奶娃 + 两名队员，头像下面挂能力名
        bx = 984
        for cid in ["naiva"] + list(state.members)[:2]:
            frame = pygame.Rect(bx, 10, 52, 52)
            theme.rounded_rect(surface, frame, (21, 29, 40), radius=9, alpha=228)
            img = self.busts.get(cid)
            if img:
                if state.morale <= 25:
                    img = img.copy()
                    img.fill((150, 150, 150, 255), special_flags=pygame.BLEND_RGBA_MULT)
                surface.blit(img, (bx + 1, 11))
            pygame.draw.rect(surface, MEMBERS[cid]["color"] if cid in MEMBERS else theme.ACCENT, frame, 2, border_radius=9)

            if cid == "naiva":
                tag, tcolor = "队长", theme.ACCENT
            else:
                key = ability_key(cid)
                tag, tcolor = ABILITIES[key]["name"], MEMBERS[cid]["color"]
            tf = theme.font(11, bold=True)
            theme.draw_text(surface, tag, tf, tcolor, (bx + 26 - tf.size(tag)[0] // 2, 66), shadow=False)
            bx += 74

        # 背包（木材 / 藤蔓 / 镜面）
        inv = [("wood", "木材", state.wood), ("vine", "藤蔓", state.vine), ("mirror", "镜面", state.mirror)]
        ix = 24
        iy = 176
        small = theme.font(15, bold=True)
        tiny = theme.font(12)
        for key, label, value in inv:
            theme.rounded_rect(surface, (ix, iy, 100, 32), (12, 18, 26), radius=8, alpha=210)
            theme.draw_icon(surface, key, (ix + 8, iy + 8, 16, 16), theme.ACCENT_DIM)
            theme.draw_text(surface, "%d" % value, small, theme.TEXT_DIM, (ix + 30, iy + 5))
            theme.draw_text(surface, label, tiny, theme.TEXT_FAINT, (ix + 56, iy + 9), shadow=False)
            ix += 106
