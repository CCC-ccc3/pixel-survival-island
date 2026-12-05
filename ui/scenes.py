"""场景：标题页 / 选人页 / 游戏主界面（派遣 + 值夜）/ 结局页。"""

from __future__ import annotations

import math
import os
import random

import pygame

from game import save as save_mod
from game.data import DAY_META, ENDINGS, RATION_OPTIONS, WATCH_OPTIONS, day_intro, get_day_actions, lock_reason, route_choices, TIER_LABEL
from game.engine import (
    Scene,
    can_dispatch,
    dispatch_options,
    lock_route,
    perform_action,
    resolve_night,
    start_game,
    success_chance,
)
from game.roster import CHARACTERS, CHARACTER_IDS, SKILL_LABELS, char_name, minus_of, plus_of
from game.state import CAPTAIN_MORALE_BONUS, INITIAL, TOTAL_DAYS, GameState, alive_members

from . import theme
from .dialog import StoryDialog
from .widgets import ActionCard, Button, ChoiceTile, CrewCard, HUD, RouteCard

ASSET_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")

DAY_ILLUSTR = {
    1: "arrival", 2: "forest", 3: "signal", 4: "raft", 5: "rift", 6: "storm",
    7: "signal", 8: "raft", 9: "storm", 10: "signal", 11: "campfire", 12: "storm",
}


def _load_characters(ids, height, subdir="chars"):
    out = {}
    for cid in ids:
        path = os.path.join(ASSET_DIR, subdir, "%s.png" % cid)
        if not os.path.exists(path):
            continue
        img = pygame.image.load(path).convert_alpha()
        ratio = height / img.get_height()
        out[cid] = pygame.transform.smoothscale(img, (max(1, int(img.get_width() * ratio)), height))
    return out


class TitleScene:
    FEATURED = ("naiwa", "naigou", "naiji")

    def __init__(self, app):
        self.app = app
        app.bg.set("day")
        self.chars = _load_characters(self.FEATURED, 300)
        self.t = 0.0
        self.has_save = save_mod.load_state() is not None

        y = 420
        self.buttons = [Button((76, y, 340, 74), "开始新游戏", "从 7 个人里挑 3 个，再指定队长", self._new_game, big=True)]
        y += 84
        if self.has_save:
            self.buttons.append(Button((76, y, 340, 62), "继续游戏", "接着上次的进度", self._continue))
            y += 72
        self.buttons.append(Button((76, y, 340, 52), "退出", "", self._quit))

    def _new_game(self):
        save_mod.clear_save()
        self.app.goto(CrewScene(self.app))

    def _continue(self):
        state = save_mod.load_state()
        if state:
            self.app.goto(PlayScene(self.app, state))

    def _quit(self):
        self.app.running = False

    def update(self, dt, events):
        mouse = pygame.mouse.get_pos()
        for btn in self.buttons:
            btn.update(dt, mouse)
        self.t += dt

    def handle_event(self, event):
        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            for btn in self.buttons:
                if btn.hit(event.pos):
                    btn.action()
                    return
        if event.type == pygame.KEYDOWN and event.key in (pygame.K_RETURN, pygame.K_SPACE):
            self._new_game()

    def draw(self, surface):
        self.app.bg.draw(surface)
        veil = pygame.Surface((theme.SCREEN_W, theme.SCREEN_H), pygame.SRCALPHA)
        veil.fill((6, 10, 16, 140))
        surface.blit(veil, (0, 0))

        theme.draw_text(surface, "像素生存岛", theme.font(74, bold=True), (244, 236, 216), (76, 96))
        pygame.draw.rect(surface, theme.ACCENT, (80, 190, 132, 4), border_radius=2)
        theme.draw_text(surface, "十二天 · 一场逼近的风暴 · 三个人的服从与背叛",
                        theme.font(21), (206, 218, 224), (80, 210))
        theme.draw_text(surface, "选 3 人 · 定 1 名队长 · 每天派谁去做 · 夜里谁值守 · 谁先吃饭",
                        theme.font(15), theme.TEXT_DIM, (80, 248))

        ab = theme.font(13)
        theme.draw_text(surface, "每人一个正面能力，也有一个会咬人的负面：贪凉、慢性子、莽撞、手快、迟缓、神经质、体弱。",
                        ab, theme.TEXT_FAINT, (80, 282))
        theme.draw_text(surface, "第 3 天定主线，第 12 天兑现。有人活下来，才叫结局。",
                        ab, theme.TEXT_FAINT, (80, 304))

        order = [c for c in self.FEATURED if c in self.chars]
        gap = 10
        widths = [self.chars[c].get_width() for c in order]
        total = sum(widths) + gap * max(0, len(widths) - 1)
        x = max(440, theme.SCREEN_W - total - 26)
        name_font = theme.font(15, bold=True)
        role_font = theme.font(12)
        for cid in order:
            img = self.chars.get(cid)
            if not img:
                continue
            bob = int(3 * math.sin(self.t * 1.6 + x * 0.01))
            shadow = pygame.Surface((int(img.get_width() * 0.62), 18), pygame.SRCALPHA)
            pygame.draw.ellipse(shadow, (0, 0, 0, 110), (0, 0, shadow.get_width(), 18))
            surface.blit(shadow, (x + img.get_width() * 0.2, 640))
            surface.blit(img, (x, 650 - img.get_height() + bob))

            name = CHARACTERS[cid]["name"]
            role = plus_of(cid)["name"] + " / " + minus_of(cid)["name"]
            color = CHARACTERS[cid]["color"]
            cx = x + img.get_width() // 2
            plate_w = max(96, name_font.size(name)[0] + 34)
            theme.rounded_rect(surface, (cx - plate_w // 2, 646, plate_w, 44), (8, 12, 18), radius=8, alpha=180)
            theme.draw_text(surface, name, name_font, color, (cx - name_font.size(name)[0] // 2, 650))
            theme.draw_text(surface, role, role_font, (168, 184, 196),
                            (cx - role_font.size(role)[0] // 2, 670), shadow=False)
            x += img.get_width() + gap

        for btn in self.buttons:
            btn.draw(surface)

        theme.draw_text(surface, "v3.0 · 课程设计作品 · 7 名可选角色 · 12 天流程 · 3 档结局",
                       theme.font(13), theme.TEXT_FAINT, (76, 692))


class CrewScene:
    """开局选人：7 选 3，再从 3 人里指定一名队长。"""

    COLS = 4

    def __init__(self, app):
        self.app = app
        app.bg.set("day")
        self.portraits = _load_characters(CHARACTER_IDS, 118)
        self.selected = []
        self.captain = None
        self.cards = []
        self._build_cards()
        self.t = 0.0
        self.slot_rects = []
        self.btn_random = Button((828, 618, 230, 56), "随机组队", "让海流决定", self._random)
        self.btn_go = Button((1068, 618, 176, 56), "就这样出发", "", self._go)
        self.btn_back = Button((36, 618, 168, 56), "返回", "", self._back)
        self.buttons = [self.btn_back, self.btn_random, self.btn_go]

    def _build_cards(self):
        w, h = CrewCard.W, CrewCard.H
        gap_x, gap_y = 14, 12
        cols = self.COLS
        total_w = cols * w + (cols - 1) * gap_x
        start_x = (theme.SCREEN_W - total_w) // 2
        start_y = 132
        self.cards = []
        for i, mid in enumerate(CHARACTER_IDS):
            col = i % cols
            row = i // cols
            rect = (start_x + col * (w + gap_x), start_y + row * (h + gap_y), w, h)
            card = CrewCard(rect, mid, self.portraits.get(mid), i)
            card.selected = mid in self.selected
            card.captain = mid == self.captain
            self.cards.append(card)

    # ---------------------------------------------------------- 选择
    def _toggle(self, card):
        mid = card.member_id
        if mid in self.selected:
            if self.captain == mid:
                self.selected.remove(mid)
                self.captain = None
            else:
                self.captain = mid
        elif len(self.selected) < 3:
            self.selected.append(mid)
            if self.captain is None:
                self.captain = mid
        else:
            # 满了就顶掉最早选的那个（队长不能被顶掉）
            for old in list(self.selected):
                if old != self.captain:
                    self.selected.remove(old)
                    break
            if len(self.selected) < 3:
                self.selected.append(mid)
        self._sync()

    def _sync(self):
        for c in self.cards:
            c.selected = c.member_id in self.selected
            c.captain = c.member_id == self.captain

    def _random(self):
        seed = random.randrange(1, 2 ** 31)
        picks = random.sample(CHARACTER_IDS, 3)
        self.selected = picks
        self.captain = picks[0]
        self._sync()

    def _go(self):
        if len(self.selected) < 3 or not self.captain:
            return
        seed = random.randrange(1, 2 ** 31)
        self.app.goto(PlayScene(self.app, start_game(list(self.selected), self.captain, seed)))

    def _back(self):
        self.app.goto(TitleScene(self.app))

    def update(self, dt, events):
        mouse = pygame.mouse.get_pos()
        for card in self.cards:
            card.update(dt, mouse)
        ready = len(self.selected) == 3 and bool(self.captain)
        self.btn_go.enabled = ready
        self.btn_go.subtitle = "队长：%s" % char_name(self.captain) if ready else "选满 3 人"
        for btn in self.buttons:
            btn.update(dt, mouse)
        self.t += dt

    def handle_event(self, event):
        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            for btn in self.buttons:
                if btn.hit(event.pos):
                    btn.action()
                    return
            for card in self.cards:
                if card.hit(event.pos):
                    self._toggle(card)
                    return
        if event.type == pygame.KEYDOWN:
            if event.key == pygame.K_ESCAPE:
                self._back()
            elif event.key == pygame.K_SPACE and len(self.selected) == 3:
                self._go()

    def draw(self, surface):
        self.app.bg.draw(surface)
        veil = pygame.Surface((theme.SCREEN_W, theme.SCREEN_H), pygame.SRCALPHA)
        veil.fill((6, 10, 16, 202))
        surface.blit(veil, (0, 0))

        theme.draw_text(surface, "挑三个人，再点一个人当队长", theme.font(32, bold=True), theme.TEXT, (56, 58))
        theme.draw_text(surface, "队长士气比队员高 15 点，也只有队长的士气够高，才喊得动别人。",
                        theme.font(15), theme.TEXT_DIM, (58, 100))

        count = len(self.selected)
        label = "已选 %d / 3" % count
        color = theme.GOOD if count == 3 else theme.ACCENT
        theme.draw_text(surface, label, theme.font(15, bold=True), color, (theme.SCREEN_W - 180, 72))

        for card in self.cards:
            card.draw(surface)

        # 底部：三个槽位 + 队长
        panel = pygame.Rect(36, 452, 1208, 236)
        theme.panel(surface, panel, (14, 19, 27), theme.PANEL_LINE, radius=12, alpha=238, border=2)
        theme.draw_text(surface, "队伍（点槽位换队长）", theme.font(14, bold=True), theme.TEXT_FAINT, (56, 464), shadow=False)

        self.slot_rects = []
        for i in range(3):
            rect = pygame.Rect(56 + i * 348, 490, 332, 108)
            mid = self.selected[i] if i < len(self.selected) else None
            is_cap = mid == self.captain
            fill = (24, 32, 43) if mid else (18, 22, 29)
            line = theme.ACCENT if is_cap else (theme.PANEL_LINE if mid else (44, 52, 62))
            theme.panel(surface, rect, fill, line, radius=10, alpha=240, border=3 if is_cap else 2)
            if not mid:
                theme.draw_text(surface, "空位", theme.font(15), theme.TEXT_FAINT, (rect.x + 16, rect.y + 42), shadow=False)
            else:
                name = char_name(mid)
                theme.draw_text(surface, name, theme.font(22, bold=True), theme.TEXT, (rect.x + 16, rect.y + 12))
                if is_cap:
                    theme.rounded_rect(surface, (rect.right - 78, rect.y + 12, 62, 22), theme.ACCENT, radius=6)
                    theme.draw_text(surface, "队长", theme.font(12, bold=True), (18, 22, 30),
                                    (rect.right - 68, rect.y + 16), shadow=False)
                theme.draw_text(surface, "+ " + plus_of(mid)["name"], theme.font(12, bold=True), theme.GOOD,
                                (rect.x + 16, rect.y + 46), shadow=False)
                theme.draw_text(surface, "− " + minus_of(mid)["name"], theme.font(12, bold=True), theme.BAD,
                                (rect.x + 16, rect.y + 66), shadow=False)
                morale = INITIAL["morale"] + (CAPTAIN_MORALE_BONUS if is_cap else 0)
                theme.draw_text(surface, "士气 %d · 生命 %d" % (morale, INITIAL["hp"]),
                                theme.font(11), theme.TEXT_FAINT, (rect.x + 16, rect.y + 86), shadow=False)
                self.slot_rects.append((pygame.Rect(rect), mid))

        for btn in self.buttons:
            btn.draw(surface)

        theme.draw_text(surface, "点卡片选中 / 再点一次设队长 / 满员后再点第三个人会顶掉最早选的",
                       theme.font(12), theme.TEXT_FAINT, (320, 678), shadow=False)
        theme.draw_text(surface, "空格 出发 · Esc 返回", theme.font(12), theme.TEXT_FAINT, (320, 696), shadow=False)


class PlayScene:
    def __init__(self, app, state: GameState):
        self.app = app
        self.state = state
        self.hud = HUD()
        self.dialog = StoryDialog(app.illustrations)
        self.mode = "intro"          # intro / choose / dispatch / nightplan / route / ending
        self.cards = []
        self.route_cards = []
        self.dispatch_tiles = []
        self.watch_tiles = []
        self.ration_tiles = []
        self.pending_action = None
        self.assigned = []
        self.watch = "watch"
        self.ration = "fair"
        self.party = _load_characters(CHARACTER_IDS, 224)
        self.faces = _load_characters(CHARACTER_IDS, 104)
        self.confirm_rect = pygame.Rect(0, 0, 0, 0)
        self.party_alpha = 0.0
        self._enter_day(first=True)

    # ---------------------------------------------------------- 流程
    def _enter_day(self, first=False):
        state = self.state
        save_mod.save_state(state)
        self.app.bg.set("storm" if state.day >= 9 else "day")

        meta = DAY_META[min(state.day, TOTAL_DAYS)]
        scene = Scene(
            kind="system",
            day=state.day,
            title=meta["title"],
            paragraphs=[day_intro(state)],
            notes=["今天由 %s 决定谁去做事" % char_name(state.captain)],
            tone="neutral",
            illust=DAY_ILLUSTR.get(state.day, "arrival"),
            verdict="neutral",
            headline=meta.get("subtitle", ""),
        )
        self.dialog.on_close = self._after_intro
        self.dialog.show(scene)
        self.mode = "intro"

    def _after_intro(self):
        if self.state.day == 3 and self.state.route is None:
            self._build_route_cards()
            self.mode = "route"
        else:
            self._build_cards()
            self.mode = "choose"

    def _build_cards(self):
        actions = get_day_actions(self.state)
        total = max(1, len(actions))
        gap = 22
        width = theme.CARD_W
        if total == 1:
            width = 520
        start_x = (theme.SCREEN_W - (total * width + (total - 1) * gap)) // 2
        y = theme.SCREEN_H - theme.CARD_H - 26
        self.cards = []
        for i, action in enumerate(actions):
            self.cards.append(ActionCard((start_x + i * (width + gap), y, width, theme.CARD_H),
                                         i, action, lock_reason(self.state, action)))

    def _build_route_cards(self):
        choices = route_choices(self.state)
        gap = 32
        width = 520
        start_x = (theme.SCREEN_W - (2 * width + gap)) // 2
        self.route_cards = []
        for i, choice in enumerate(choices):
            self.route_cards.append(RouteCard((start_x + i * (width + gap), 272, width, 372), choice, i))

    # ---------------------------------------------------------- 派遣
    def _open_dispatch(self, action):
        self.pending_action = action
        options = dispatch_options(self.state, action)
        # 按能力分排序，默认凑够这张卡的最低人数（有些活一个人干不了）
        ranked = sorted(options, key=lambda o: (-o["points"], -o["obedience"]))
        need = max(1, min(getattr(action, "min_workers", 1), len(ranked))) if ranked else 0
        self.assigned = [opt["id"] for opt in ranked[:need]]
        self.confirm_rect = pygame.Rect(56, 628, 1160, 48)
        self._build_dispatch_tiles()
        self.mode = "dispatch"

    def _build_dispatch_tiles(self):
        tiles = []
        x = 56
        for opt in dispatch_options(self.state, self.pending_action):
            tile = ChoiceTile((x, 486, 356, 132), opt["id"], opt["name"], "")
            tile.portrait = self.faces.get(opt["id"])
            points = opt["points"]
            skill = self.pending_action.skill
            label = SKILL_LABELS.get(skill, "通用")
            tile.subtitle = "%s %s%d · 服从 %d" % (
                label, "+" if points else "", points, opt["obedience"]
            )
            tile.badges = [(("队里最对口" if points >= 2 else "能搭把手" if points == 1 else "不对口"), theme.GOOD if points else theme.TEXT_DIM)]
            if opt["warn"]:
                tile.badges.append((opt["warn"], theme.BAD))
            tile.selected = opt["id"] in self.assigned
            tiles.append(tile)
            x += 372
        self.dispatch_tiles = tiles

    def _toggle_dispatch(self, tile):
        mid = tile.key
        if mid in self.assigned:
            if len(self.assigned) > 1:
                self.assigned.remove(mid)
        else:
            if len(self.assigned) < self.pending_action.max_workers:
                self.assigned.append(mid)
            else:
                self.assigned = [self.assigned[-1], mid]
        for t in self.dispatch_tiles:
            t.selected = t.key in self.assigned

    def _confirm_dispatch(self):
        action = self.pending_action
        reason = can_dispatch(self.state, action, self.assigned)
        if reason:
            return
        self.state, scene = perform_action(self.state, action.id, list(self.assigned))
        save_mod.save_state(self.state)
        self.mode = "dialog"
        if scene.kind == "ending":
            self.dialog.on_close = lambda: self.app.goto(EndingScene(self.app, self.state, scene))
        else:
            self.dialog.on_close = self._to_nightplan
        self.dialog.show(scene)

    # ---------------------------------------------------------- 值夜
    def _to_nightplan(self):
        self.app.bg.set("night")
        self.watch = "watch"
        self.ration = "fair"
        self.confirm_rect = pygame.Rect(56, 642, 1160, 36)
        self._build_night_tiles()
        self.mode = "nightplan"

    def _build_night_tiles(self):
        self.watch_tiles = []
        x = 56
        for opt in WATCH_OPTIONS:
            tile = ChoiceTile((x, 456, 372, 74), opt["id"], opt["title"], opt["subtitle"])
            tile.selected = opt["id"] == self.watch
            tile.footer = ""
            self.watch_tiles.append(tile)
            x += 390
        self.ration_tiles = []
        x = 56
        for opt in RATION_OPTIONS:
            tile = ChoiceTile((x, 556, 372, 74), opt["id"], opt["title"], opt["subtitle"])
            tile.selected = opt["id"] == self.ration
            self.ration_tiles.append(tile)
            x += 390

    def _confirm_night(self):
        self.state, scene = resolve_night(self.state, self.watch, self.ration)
        save_mod.save_state(self.state)
        if scene.kind == "ending":
            tier = scene.tier
            self.app.bg.set("day" if tier == "good" else "storm")
            self.dialog.on_close = lambda: self.app.goto(EndingScene(self.app, self.state, scene))
        else:
            self.dialog.on_close = self._enter_day
        self.mode = "dialog"
        self.dialog.show(scene)

    def _pick_route(self, card):
        self.state, scene = lock_route(self.state, card.choice["route"])
        save_mod.save_state(self.state)
        self.dialog.on_close = self._after_intro
        self.dialog.show(scene)
        self.mode = "dialog"

    # ---------------------------------------------------------- 更新
    def update(self, dt, events):
        mouse = pygame.mouse.get_pos()
        self.dialog.update(dt)
        target = 1.0 if (self.mode == "choose" and not self.dialog.blocking) else 0.0
        self.party_alpha += (target - self.party_alpha) * min(1.0, dt * 6)
        if self.mode == "choose":
            for card in self.cards:
                card.update(dt, mouse)
        elif self.mode == "route":
            for card in self.route_cards:
                card.update(dt, mouse)
        elif self.mode == "dispatch":
            for tile in self.dispatch_tiles:
                tile.update(dt, mouse)
        elif self.mode == "nightplan":
            for tile in self.watch_tiles + self.ration_tiles:
                tile.update(dt, mouse)

    def handle_event(self, event):
        if self.dialog.handle_event(event):
            return
        if self.dialog.blocking:
            return
        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            if self.mode == "choose":
                for card in self.cards:
                    if card.hit(event.pos):
                        self._open_dispatch(card.action)
                        return
            elif self.mode == "route":
                for card in self.route_cards:
                    if card.hit(event.pos):
                        self._pick_route(card)
                        return
            elif self.mode == "dispatch":
                for tile in self.dispatch_tiles:
                    if tile.hit(event.pos):
                        self._toggle_dispatch(tile)
                        return
                if self.confirm_rect.collidepoint(event.pos) and not can_dispatch(self.state, self.pending_action, self.assigned):
                    self._confirm_dispatch()
                    return
            elif self.mode == "nightplan":
                for tile in self.watch_tiles:
                    if tile.hit(event.pos):
                        self.watch = tile.key
                        for t in self.watch_tiles:
                            t.selected = t.key == self.watch
                        return
                for tile in self.ration_tiles:
                    if tile.hit(event.pos):
                        self.ration = tile.key
                        for t in self.ration_tiles:
                            t.selected = t.key == self.ration
                        return
                if self.confirm_rect.collidepoint(event.pos):
                    self._confirm_night()
                    return
        if event.type == pygame.KEYDOWN:
            if event.key == pygame.K_ESCAPE:
                self.app.goto(TitleScene(self.app))
            elif event.key in (pygame.K_1, pygame.K_2, pygame.K_3) and self.mode == "choose":
                idx = event.key - pygame.K_1
                if idx < len(self.cards) and not self.cards[idx].locked:
                    self._open_dispatch(self.cards[idx].action)

    # ---------------------------------------------------------- 绘制
    def _phase_text(self):
        if self.mode == "dispatch":
            return "白天 · 队长派遣"
        if self.mode == "nightplan":
            return "夜晚 · 值夜与分配"
        if self.dialog.active and self.dialog.scene:
            if self.dialog.scene.kind == "night":
                return "夜晚 · 结算中"
        return "白天 · 选择今天的行动"

    def draw(self, surface):
        self.app.bg.draw(surface)
        override = None
        if self.dialog.active and self.dialog.scene and self.dialog.scene.kind in ("night", "ending"):
            override = self.dialog.scene.day
        self.hud.draw(surface, self.state, self._phase_text(), override)

        meta = DAY_META[min(self.state.day, TOTAL_DAYS)]

        if self.mode in ("choose", "route"):
            plate = pygame.Rect(16, 124, 470, 92)
            theme.rounded_rect(surface, plate, (8, 12, 18), radius=10, alpha=180)
            pygame.draw.rect(surface, theme.ACCENT, (plate.x + 10, plate.y + 14, 4, 64), border_radius=2)
            theme.draw_text(surface, meta["title"], theme.font(25, bold=True), theme.TEXT, (plate.x + 24, plate.y + 8))
            theme.draw_text(surface, meta.get("subtitle", ""), theme.font(14), theme.TEXT_DIM,
                            (plate.x + 26, plate.y + 42))
            hint = "点卡片，或按 1 / 2 / 3 选今天的行动" if self.mode == "choose" else "点一张卡定下方向，选定后不可回退"
            theme.draw_text(surface, hint, theme.font(12), theme.TEXT_FAINT, (plate.x + 26, plate.y + 66), shadow=False)

        if self.mode == "choose":
            self._draw_party(surface)
            for card in self.cards:
                card.draw(surface)
        elif self.mode == "route":
            prompt = "第 3 天：选定接下来所有人努力的方向（不可回退）"
            pf = theme.font(16)
            w = pf.size(prompt)[0] + 28
            theme.rounded_rect(surface, ((theme.SCREEN_W - w) // 2, 206, w, 32), (12, 18, 26), radius=8, alpha=200)
            theme.draw_text(surface, prompt, pf, theme.ACCENT, ((theme.SCREEN_W - w) // 2 + 14, 212))
            for card in self.route_cards:
                card.draw(surface, self.app.illustrations)
        elif self.mode == "dispatch":
            self._draw_dispatch(surface)
        elif self.mode == "nightplan":
            self._draw_nightplan(surface)

        self.dialog.draw(surface)

    def _draw_party(self, surface):
        if not self.state.crew:
            return
        alpha = int(255 * theme.ease_out_cubic(self.party_alpha))
        if alpha <= 0:
            return
        order = [m.id for m in self.state.crew if m.alive and m.id in self.party]
        if not order:
            return
        gap = 6
        widths = [self.party[c].get_width() for c in order]
        total = sum(widths) + gap * max(0, len(widths) - 1)
        x = theme.SCREEN_W - total - 78
        for cid in order:
            img = self.party.get(cid)
            if not img:
                continue
            sprite = img.copy()
            sprite.set_alpha(alpha)
            shadow = pygame.Surface((int(img.get_width() * 0.6), 14), pygame.SRCALPHA)
            pygame.draw.ellipse(shadow, (0, 0, 0, int(90 * self.party_alpha)), (0, 0, shadow.get_width(), 14))
            surface.blit(shadow, (x + img.get_width() * 0.2, 496))
            surface.blit(sprite, (x, 504 - img.get_height()))
            x += img.get_width() + gap

    def _draw_dispatch(self, surface):
        action = self.pending_action
        panel = pygame.Rect(36, 400, 1208, 300)
        theme.panel(surface, panel, (13, 18, 26), theme.PANEL_LINE, radius=14, alpha=244, border=2)

        theme.draw_text(surface, "派谁去做：《%s》" % action.title, theme.font(22, bold=True), theme.TEXT,
                        (panel.x + 20, panel.y + 12))
        skill = SKILL_LABELS.get(action.skill, "通用")
        theme.draw_text(surface, "这件事吃「%s」的本事；对得上的人成功率更高，对不上的人只能硬撑。  Esc 退出" % skill,
                        theme.font(13), theme.TEXT_DIM, (panel.x + 22, panel.y + 48), shadow=False)

        chance = success_chance(self.state, action, self.assigned) if self.assigned else 0
        theme.draw_text(surface, "预估成功率 %d%%" % int(round(chance * 100)),
                        theme.font(18, bold=True),
                        theme.GOOD if chance >= 0.7 else (theme.ACCENT if chance >= 0.45 else theme.BAD),
                        (panel.right - 210, panel.y + 14))
        theme.draw_text(surface, "最多 %d 人 · %s" % (action.max_workers, action.cost_text),
                        theme.font(11), theme.TEXT_FAINT, (panel.right - 210, panel.y + 44), shadow=False)

        for tile in self.dispatch_tiles:
            tile.draw(surface)

        reason = can_dispatch(self.state, action, self.assigned)
        fill = (34, 46, 58) if not reason else (26, 30, 38)
        theme.panel(surface, self.confirm_rect, fill,
                    theme.ACCENT if not reason else theme.BAD, radius=10, alpha=245, border=2)
        text = "确认出发" if not reason else "× " + reason
        tw = theme.font(18, bold=True).size(text)[0]
        theme.draw_text(surface, text, theme.font(18, bold=True),
                        theme.ACCENT if not reason else theme.BAD,
                        (self.confirm_rect.centerx - tw // 2, self.confirm_rect.y + 10))



    def _draw_nightplan(self, surface):
        panel = pygame.Rect(36, 386, 1208, 310)
        theme.panel(surface, panel, (13, 18, 26), theme.PANEL_LINE, radius=14, alpha=244, border=2)

        theme.draw_text(surface, "今晚怎么过", theme.font(23, bold=True), theme.TEXT, (panel.x + 20, panel.y + 8))
        theme.draw_text(surface, "值夜会少睡一点，但野兽、偷窃、物资被冲走都能被拦下来。",
                        theme.font(13), theme.TEXT_DIM, (panel.x + 24, panel.y + 40), shadow=False)

        theme.draw_text(surface, "① 值夜安排", theme.font(12, bold=True), theme.TEXT_FAINT,
                        (panel.x + 22, panel.y + 54), shadow=False)
        for tile in self.watch_tiles:
            tile.draw(surface)

        theme.draw_text(surface, "② 口粮分配（每人每晚 1 份食物 + 1 份淡水）", theme.font(12, bold=True),
                        theme.TEXT_FAINT, (panel.x + 22, panel.y + 154), shadow=False)
        for tile in self.ration_tiles:
            tile.draw(surface)

        alive = len(alive_members(self.state))
        cost = "每人 1 份 → 需要 食物 %d / 淡水 %d · 现有 食物 %d / 淡水 %d" % (
            alive, alive, self.state.food, self.state.water)
        theme.draw_text(surface, cost, theme.font(12),
                        theme.BAD if self.state.food < alive or self.state.water < alive else theme.TEXT_FAINT,
                        (panel.right - 400, panel.y + 12), shadow=False)

        self.confirm_rect = pygame.Rect(56, 642, 1160, 36)
        theme.rounded_rect(surface, self.confirm_rect, (36, 48, 60), radius=8, alpha=242)
        label = "开 始 过 夜"
        lw = theme.font(15, bold=True).size(label)[0]
        theme.draw_text(surface, label, theme.font(15, bold=True), theme.ACCENT,
                        (self.confirm_rect.centerx - lw // 2, self.confirm_rect.y + 9), shadow=False)


class EndingScene:
    def __init__(self, app, state: GameState, scene: Scene):
        self.app = app
        self.state = state
        self.scene = scene
        self.ending = ENDINGS[scene.ending_id]
        self.tier = scene.tier or self.ending.get("tier", "regret")
        self.t = 0.0
        self.reveal = 0.0
        app.bg.set("day" if self.tier == "good" else "storm")

        self.buttons = [
            Button((708, 614, 236, 56), "再来一次", "", self._restart),
            Button((964, 614, 236, 56), "回主菜单", "", self._menu),
        ]

    def _restart(self):
        save_mod.clear_save()
        self.app.goto(CrewScene(self.app))

    def _menu(self):
        self.app.goto(TitleScene(self.app))

    def update(self, dt, events):
        mouse = pygame.mouse.get_pos()
        for btn in self.buttons:
            btn.update(dt, mouse)
        self.t += dt
        self.reveal = min(1.0, self.reveal + dt * 1.6)

    def handle_event(self, event):
        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            for btn in self.buttons:
                if btn.hit(event.pos):
                    btn.action()
                    return
        if event.type == pygame.KEYDOWN and event.key in (pygame.K_RETURN, pygame.K_SPACE):
            self._restart()

    def draw(self, surface):
        self.app.bg.draw(surface)
        veil = pygame.Surface((theme.SCREEN_W, theme.SCREEN_H), pygame.SRCALPHA)
        veil.fill((6, 10, 16, 150))
        surface.blit(veil, (0, 0))

        alpha = int(255 * theme.ease_out_cubic(self.reveal))
        tier_color = theme.TIER_COLORS.get(self.tier, theme.NEUTRAL)

        ill = self.app.illustrations.get(self.ending["illust"], (620, 388))
        frame = pygame.Rect(70, 132, 620, 388)
        pygame.draw.rect(surface, (10, 14, 20), frame.inflate(10, 10), border_radius=6)
        surface.blit(ill, frame.topleft)
        pygame.draw.rect(surface, tier_color, frame.inflate(10, 10), 2, border_radius=6)

        theme.draw_text(surface, TIER_LABEL.get(self.tier, "结局"),
                        theme.font(15, bold=True), tier_color, (74, 100), alpha=alpha)

        theme.draw_text(surface, self.ending["title"], theme.font(44, bold=True), theme.TEXT, (732, 126), alpha=alpha)
        pygame.draw.rect(surface, tier_color, (734, 190, 96, 4), border_radius=2)
        theme.draw_text(surface, self.ending["subtitle"], theme.font(16), theme.TEXT_DIM, (734, 204), alpha=alpha)

        body = theme.font(16)
        text = "\n\n".join(p for p in self.scene.paragraphs if p)
        lines = theme.wrap_text(text, body, 500)
        y = 244
        for line in lines[:12]:
            if line:
                theme.draw_text(surface, line, body, (226, 233, 238), (734, y), alpha=alpha)
            y += 24

        alive = [m for m in self.state.crew if m.alive]
        fled = [m for m in self.state.crew if m.fled]
        stat = theme.font(13)
        info = "存活 %d 天 · 活下来 %d/3 · 队长 %s · 主线 %s · 士气 %d" % (
            min(self.state.day, TOTAL_DAYS),
            len(alive),
            char_name(self.state.captain),
            {"signal": "求救", "raft": "木筏"}.get(self.state.route, "未定"),
            int(round(sum(m.morale for m in alive) / len(alive))) if alive else 0,
        )
        theme.rounded_rect(surface, (724, 556, 500, 32), (8, 12, 18), radius=8, alpha=150)
        theme.draw_text(surface, info, stat, (176, 192, 204), (736, 561), alpha=alpha, shadow=False)

        names = []
        for member in self.state.crew:
            if member.alive:
                names.append("%s 活着" % member.name)
            elif member.fled:
                names.append("%s 走了" % member.name)
            else:
                names.append("%s 死了" % member.name)
        theme.draw_text(surface, " · ".join(names), theme.font(13),
                        tier_color if self.tier == "good" else (200, 190, 186), (736, 592), alpha=alpha, shadow=False)

        for btn in self.buttons:
            btn.draw(surface)
