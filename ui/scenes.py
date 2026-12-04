"""场景：标题页 / 选人页 / 游戏主界面 / 结局页。"""

from __future__ import annotations

import math
import os
import random

import pygame

from game import save as save_mod
from game.data import DAY_META, ENDINGS, day_intro, get_day_actions, route_choices
from game.engine import Scene, lock_route, perform_action, resolve_night, start_game
from game.roster import MEMBERS, MEMBER_IDS, ability_key, ABILITIES
from game.state import TOTAL_DAYS, GameState

from . import theme
from .dialog import StoryDialog
from .widgets import ActionCard, Button, CrewCard, HUD, RouteCard

ASSET_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")

DAY_ILLUSTR = {1: "arrival", 2: "forest", 3: "signal", 4: "storm", 5: "rift", 6: "storm", 7: "storm"}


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
    FEATURED = ("naiva", "naigou", "naiji")

    def __init__(self, app):
        self.app = app
        app.bg.set("day")
        self.chars = _load_characters(self.FEATURED, 320)
        self.t = 0.0
        self.has_save = save_mod.load_state() is not None

        y = 418
        self.buttons = [Button((88, y, 304, 76), "开始新游戏", "先选两个人跟你上岛", self._new_game, big=True)]
        y += 88
        if self.has_save:
            self.buttons.append(Button((88, y, 304, 66), "继续游戏", "接着上次的进度", self._continue))
            y += 76
        self.buttons.append(Button((88, y, 304, 54), "退出", "", self._quit))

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
        veil.fill((6, 10, 16, 128))
        surface.blit(veil, (0, 0))

        # 标题
        tf = theme.font(74, bold=True)
        theme.draw_text(surface, "像素生存岛", tf, (244, 236, 216), (84, 104))
        pygame.draw.rect(surface, theme.ACCENT, (88, 196, 132, 4), border_radius=2)
        sf = theme.font(21)
        theme.draw_text(surface, "七天 · 一场逼近的风暴 · 三个人的抉择", sf, (206, 218, 224), (88, 216))
        df = theme.font(16)
        theme.draw_text(surface, "白天三选一 · 夜晚结算 · 六名队员选其二 · 第三天定主线 · 第七天兑现",
                        df, theme.TEXT_DIM, (88, 254))

        # 能力说明
        ab = theme.font(14)
        theme.draw_text(surface, "六名候选队员各有一样别人替不了的本事，选错组合，路会难走很多。",
                        ab, theme.TEXT_FAINT, (88, 284))

        # 立绘：按实际宽度右对齐
        order = [c for c in self.FEATURED if c in self.chars]
        gap = 10
        widths = [self.chars[c].get_width() for c in order]
        total = sum(widths) + gap * max(0, len(widths) - 1)
        x = max(430, theme.SCREEN_W - total - 30)
        name_font = theme.font(15, bold=True)
        role_font = theme.font(12)
        for cid in order:
            img = self.chars.get(cid)
            if not img:
                continue
            bob = int(3 * math.sin(self.t * 1.6 + x * 0.01))
            shadow = pygame.Surface((img.get_width() * 0.62, 18), pygame.SRCALPHA)
            pygame.draw.ellipse(shadow, (0, 0, 0, 110), (0, 0, shadow.get_width(), 18))
            surface.blit(shadow, (x + img.get_width() * 0.2, 636))
            surface.blit(img, (x, 646 - img.get_height() + bob))

            if cid == "naiva":
                name, role, color = "奶娃", "队长 · 你", theme.ACCENT
            else:
                name = MEMBERS[cid]["name"]
                role = ABILITIES[ability_key(cid)]["name"]
                color = MEMBERS[cid]["color"]
            cx = x + img.get_width() // 2
            plate_w = max(72, name_font.size(name)[0] + 28)
            theme.rounded_rect(surface, (cx - plate_w // 2, 644, plate_w, 40), (8, 12, 18), radius=8, alpha=170)
            theme.draw_text(surface, name, name_font, color, (cx - name_font.size(name)[0] // 2, 648))
            theme.draw_text(surface, role, role_font, (168, 184, 196), (cx - role_font.size(role)[0] // 2, 668), shadow=False)
            x += img.get_width() + gap

        for btn in self.buttons:
            btn.draw(surface)

        theme.draw_text(surface, "v1.1 · 课程设计作品 · 6 名候选队员 · 7 天流程",
                       theme.font(13), theme.TEXT_FAINT, (88, 690))


class CrewScene:
    """开局选人：6 选 2，或让系统随机组队。"""

    COLS = 3

    def __init__(self, app):
        self.app = app
        app.bg.set("day")
        self.portraits = _load_characters(MEMBER_IDS, 150)
        self.selected = []
        self.cards = []
        self._build_cards()
        self.t = 0.0

        self.btn_random = Button((356, 636, 236, 60), "随机组队", "让海流决定", self._random)
        self.btn_go = Button((616, 636, 288, 60), "就这样出发", "点两个人选中", self._go, big=False)
        self.buttons = [self.btn_random, self.btn_go]

    def _build_cards(self):
        w, h = CrewCard.W, CrewCard.H
        gap_x, gap_y = 22, 18
        total_w = self.COLS * w + (self.COLS - 1) * gap_x
        start_x = (theme.SCREEN_W - total_w) // 2
        start_y = 152
        self.cards = []
        for i, mid in enumerate(MEMBER_IDS):
            col = i % self.COLS
            row = i // self.COLS
            rect = (start_x + col * (w + gap_x), start_y + row * (h + gap_y), w, h)
            card = CrewCard(rect, mid, self.portraits.get(mid), i)
            card.selected = mid in self.selected
            self.cards.append(card)

    def _toggle(self, card):
        # CrewCard 存的是角色字典，没有 id 字段，用 MEMBER_IDS 的顺序号取
        mid = MEMBER_IDS[card.index]
        if mid in self.selected:
            self.selected.remove(mid)
        elif len(self.selected) < 2:
            self.selected.append(mid)
        else:
            self.selected = [self.selected[1], mid]
        for c in self.cards:
            c.selected = MEMBER_IDS[c.index] in self.selected

    def _random(self):
        seed = random.randrange(1, 2 ** 31)
        self.app.goto(PlayScene(self.app, start_game(random.sample(MEMBER_IDS, 2), seed)))

    def _go(self):
        if len(self.selected) < 2:
            return
        seed = random.randrange(1, 2 ** 31)
        self.app.goto(PlayScene(self.app, start_game(list(self.selected), seed)))

    def update(self, dt, events):
        mouse = pygame.mouse.get_pos()
        for card in self.cards:
            card.update(dt, mouse)
        self.btn_go.subtitle = "点两个人选中" if len(self.selected) < 2 else "已选：%s" % "、".join(
            MEMBERS[m]["name"] for m in self.selected
        )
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
                self.app.goto(TitleScene(self.app))
            elif event.key == pygame.K_SPACE and len(self.selected) == 2:
                self._go()

    def draw(self, surface):
        self.app.bg.draw(surface)
        veil = pygame.Surface((theme.SCREEN_W, theme.SCREEN_H), pygame.SRCALPHA)
        veil.fill((6, 10, 16, 196))
        surface.blit(veil, (0, 0))

        tf = theme.font(34, bold=True)
        theme.draw_text(surface, "选两个人跟你上岛", tf, theme.TEXT, (66, 62))
        theme.draw_text(surface, "奶娃是队长，没有特殊能力——但他的每个决定都由你来做。",
                        theme.font(16), theme.TEXT_DIM, (68, 108))

        count = len(self.selected)
        cf = theme.font(15, bold=True)
        label = "已选 %d / 2" % count
        color = theme.GOOD if count == 2 else theme.ACCENT
        theme.draw_text(surface, label, cf, color, (theme.SCREEN_W - 168, 74))

        for card in self.cards:
            card.draw(surface)
        for btn in self.buttons:
            btn.draw(surface)

        theme.draw_text(surface, "点卡片选中 / 取消", theme.font(13), theme.TEXT_FAINT, (68, 648))
        theme.draw_text(surface, "空格 出发 · Esc 返回", theme.font(13), theme.TEXT_FAINT, (68, 668))


class PlayScene:
    def __init__(self, app, state: GameState):
        self.app = app
        self.state = state
        self.hud = HUD()
        self.dialog = StoryDialog(app.illustrations)
        self.mode = "intro"          # intro / choose / route / dialog / ending
        self.cards = []
        self.route_cards = []
        self.party = _load_characters(["naiva"] + list(state.members), 236)
        self.party_alpha = 0.0
        self._enter_day(first=True)

    def _draw_party(self, surface):
        """沙滩上的三个人：让画面不只是纯文字，也提示当前队伍状态。"""
        if self.state.day >= 6:
            return
        alpha = int(255 * theme.ease_out_cubic(self.party_alpha))
        if alpha <= 0:
            return
        order = [c for c in ["naiva"] + list(self.state.members) if c in self.party]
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
            surface.blit(shadow, (x + img.get_width() * 0.2, 492))
            surface.blit(sprite, (x, 500 - img.get_height()))
            x += img.get_width() + gap

    # ---------------------------------------------------------- 流程
    def _enter_day(self, first=False):
        state = self.state
        save_mod.save_state(state)
        # Day5 起风暴逼近，背景换成乌云压顶的版本
        self.app.bg.set("storm" if state.day >= 5 else "day")

        meta = DAY_META[min(state.day, TOTAL_DAYS)]
        scene = Scene(
            kind="system",
            day=state.day,
            title=meta.title,
            paragraphs=[day_intro(state)],
            notes=[],
            tone="neutral",
            illust=DAY_ILLUSTR.get(state.day, "arrival"),
            verdict="neutral",
            headline=meta.subtitle,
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
        total = len(actions)
        gap = 22
        width = theme.CARD_W
        start_x = (theme.SCREEN_W - (total * width + (total - 1) * gap)) // 2
        y = theme.SCREEN_H - theme.CARD_H - 26
        self.cards = []
        for i, action in enumerate(actions):
            locked = action.lock(self.state) if action.lock else None
            self.cards.append(ActionCard((start_x + i * (width + gap), y, width, theme.CARD_H), i, action, locked))

    def _build_route_cards(self):
        choices = route_choices(self.state)
        gap = 32
        width = 520
        start_x = (theme.SCREEN_W - (2 * width + gap)) // 2
        self.route_cards = []
        for i, choice in enumerate(choices):
            self.route_cards.append(RouteCard((start_x + i * (width + gap), 268, width, 380), choice, i))

    # ---------------------------------------------------------- 交互
    def _pick_action(self, card):
        self.state, scene = perform_action(self.state, card.action.id)
        save_mod.save_state(self.state)
        self.mode = "dialog"
        if scene.kind == "ending":
            self.dialog.on_close = lambda: self.app.goto(EndingScene(self.app, self.state, scene))
        else:
            self.dialog.on_close = self._after_action
        self.dialog.show(scene)

    def _after_action(self):
        self.app.bg.set("night")
        self.state, scene = resolve_night(self.state)
        save_mod.save_state(self.state)
        if scene.kind == "ending":
            ending = ENDINGS[scene.ending_id]
            self.app.bg.set("day" if ending.type == "good" else "storm")
            self.dialog.on_close = lambda: self.app.goto(EndingScene(self.app, self.state, scene))
        else:
            self.dialog.on_close = self._enter_day
        self.dialog.show(scene)

    def _pick_route(self, card):
        self.state, scene = lock_route(self.state, card.choice["route"])
        save_mod.save_state(self.state)
        self.dialog.on_close = self._after_intro
        self.dialog.show(scene)
        self.mode = "dialog"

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

    def handle_event(self, event):
        if self.dialog.handle_event(event):
            return
        if self.dialog.blocking:
            return
        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            if self.mode == "choose":
                for card in self.cards:
                    if card.hit(event.pos):
                        self._pick_action(card)
                        return
            elif self.mode == "route":
                for card in self.route_cards:
                    if card.hit(event.pos):
                        self._pick_route(card)
                        return
        if event.type == pygame.KEYDOWN:
            if event.key == pygame.K_ESCAPE:
                self.app.goto(TitleScene(self.app))
            elif event.key in (pygame.K_1, pygame.K_2, pygame.K_3) and self.mode == "choose":
                idx = event.key - pygame.K_1
                if idx < len(self.cards):
                    self._pick_action(self.cards[idx])

    def _phase_text(self):
        if self.dialog.active and self.dialog.scene:
            if self.dialog.scene.kind == "night":
                return "夜晚 · 结算"
        return "白天 · 选择今天的行动"

    def draw(self, surface):
        self.app.bg.draw(surface)
        # 夜晚弹窗期间：HUD 仍显示"这一晚"的天数，而不是已经跨过去的第二天
        override = None
        if self.dialog.active and self.dialog.scene and self.dialog.scene.kind in ("night", "ending"):
            override = self.dialog.scene.day
        self.hud.draw(surface, self.state, self._phase_text(), override)

        meta = DAY_META[min(self.state.day, TOTAL_DAYS)]

        if self.mode in ("choose", "route"):
            # 顶部日期标题：垫一块实心暗色板，任何背景（云、浪、沙滩）上都能读清
            plate = pygame.Rect(16, 92, 462, 96)
            theme.rounded_rect(surface, plate, (8, 12, 18), radius=10, alpha=180)
            pygame.draw.rect(surface, theme.ACCENT, (plate.x + 10, plate.y + 14, 4, 68), border_radius=2)

            tf = theme.font(26, bold=True)
            theme.draw_text(surface, meta.title, tf, theme.TEXT, (plate.x + 24, plate.y + 10))
            sf = theme.font(15)
            theme.draw_text(surface, meta.subtitle, sf, theme.TEXT_DIM, (plate.x + 26, plate.y + 46))
            hint = ("点击卡片，或按 1 / 2 / 3 选择今天的行动"
                    if self.mode == "choose" else "点一张卡定下方向，选定后不可回退")
            theme.draw_text(surface, hint, theme.font(13), theme.TEXT_FAINT,
                            (plate.x + 26, plate.y + 70), shadow=False)

        if self.mode == "choose":
            self._draw_party(surface)
            for card in self.cards:
                card.draw(surface)
        elif self.mode == "route":
            prompt = "第三天：选定接下来所有人努力的方向（不可回退）"
            pf = theme.font(17)
            w = pf.size(prompt)[0] + 28
            theme.rounded_rect(surface, ((theme.SCREEN_W - w) // 2, 200, w, 32), (12, 18, 26), radius=8, alpha=200)
            theme.draw_text(surface, prompt, pf, theme.ACCENT, ((theme.SCREEN_W - w) // 2 + 14, 206))
            for card in self.route_cards:
                card.draw(surface, self.app.illustrations)

        self.dialog.draw(surface)


class EndingScene:
    def __init__(self, app, state: GameState, scene: Scene):
        self.app = app
        self.state = state
        self.scene = scene
        self.ending = ENDINGS[scene.ending_id]
        self.t = 0.0
        self.reveal = 0.0
        app.bg.set("day" if self.ending.type == "good" else "storm")

        self.buttons = [
            Button((708, 604, 236, 58), "再来一次", "", self._restart),
            Button((964, 604, 236, 58), "回主菜单", "", self._menu),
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
        veil.fill((6, 10, 16, 138))
        surface.blit(veil, (0, 0))

        alpha = int(255 * theme.ease_out_cubic(self.reveal))

        # 插图
        ill = self.app.illustrations.get(self.ending.illust, (620, 388))
        frame = pygame.Rect(70, 132, 620, 388)
        pygame.draw.rect(surface, (10, 14, 20), frame.inflate(10, 10), border_radius=6)
        surface.blit(ill, frame.topleft)
        pygame.draw.rect(surface, theme.TONE_COLORS.get(self.scene.tone, theme.ACCENT),
                         frame.inflate(10, 10), 2, border_radius=6)

        # 标签
        tag = "GOOD ENDING" if self.ending.type == "good" else "BAD ENDING"
        tag_color = theme.GOOD if self.ending.type == "good" else theme.BAD
        tf = theme.font(15, bold=True)
        theme.draw_text(surface, tag, tf, tag_color, (74, 100), alpha=alpha)

        # 标题
        hf = theme.font(46, bold=True)
        theme.draw_text(surface, self.ending.title, hf, theme.TEXT, (732, 128), alpha=alpha)
        pygame.draw.rect(surface, tag_color, (734, 194, 96, 4), border_radius=2)

        sf = theme.font(17)
        theme.draw_text(surface, self.ending.subtitle, sf, theme.TEXT_DIM, (734, 210), alpha=alpha)

        body = theme.font(17)
        text = "\n\n".join(p for p in self.scene.paragraphs if p)
        lines = theme.wrap_text(text, body, 500)
        y = 252
        for line in lines[:11]:
            if line:
                theme.draw_text(surface, line, body, (226, 233, 238), (734, y), alpha=alpha)
            y += 26

        # 本局数据
        stat = theme.font(14)
        info = "存活 %d 天 · 队伍 %s · 食物 %d · 淡水 %d · 士气 %d · 主线 %s" % (
            min(self.state.day, TOTAL_DAYS),
            "、".join(MEMBERS[m]["name"] for m in self.state.members),
            self.state.food, self.state.water, self.state.morale,
            {"signal": "求救", "raft": "木筏"}.get(self.state.route, "未定"),
        )
        theme.rounded_rect(surface, (724, 556, 500, 34), (8, 12, 18), radius=8, alpha=150)
        theme.draw_text(surface, info, stat, (176, 192, 204), (738, 562), alpha=alpha, shadow=False)

        for btn in self.buttons:
            btn.draw(surface)
