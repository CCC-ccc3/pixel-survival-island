"""场景：标题页 / 游戏主界面 / 结局页。"""

from __future__ import annotations

import math
import os
import random

import pygame

from game import save as save_mod
from game.data import DAY_META, ENDINGS, ROUTE_CHOICES, day_intro, get_day_actions
from game.engine import Scene, lock_route, perform_action, resolve_night
from game.state import GameState

from . import theme
from .dialog import StoryDialog
from .widgets import ActionCard, Button, HUD, RouteCard

ASSET_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")

DAY_ILLUSTR = {1: "arrival", 2: "pool", 3: "signal", 4: "storm", 5: "storm"}


def _load_characters(ids, height):
    out = {}
    for cid in ids:
        path = os.path.join(ASSET_DIR, "chars", "%s.png" % cid)
        if not os.path.exists(path):
            continue
        img = pygame.image.load(path).convert_alpha()
        ratio = height / img.get_height()
        out[cid] = pygame.transform.smoothscale(img, (int(img.get_width() * ratio), height))
    return out


class TitleScene:
    def __init__(self, app):
        self.app = app
        self.bg_name = "day"
        app.bg.set("day")
        self.chars = _load_characters(("naiva", "naifen", "nacha"), 360)
        self.t = 0.0
        self.has_save = save_mod.load_state() is not None

        self.buttons = [Button((92, 430, 300, 78), "开始新游戏", "开一局五天的生存", self._new_game, big=True)]
        if self.has_save:
            self.buttons.append(Button((92, 520, 300, 70), "继续游戏", "接着上次的进度", self._continue))
        self.buttons.append(Button((92, 602 if self.has_save else 520, 300, 54), "退出", "", self._quit))

    def _new_game(self):
        save_mod.clear_save()
        state = GameState(seed=random.randrange(1, 2 ** 31))
        self.app.goto(PlayScene(self.app, state))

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
        veil.fill((6, 10, 16, 120))
        surface.blit(veil, (0, 0))

        # 标题
        tf = theme.font(76, bold=True)
        theme.draw_text(surface, "像素生存岛", tf, (244, 236, 216), (88, 112))
        pygame.draw.rect(surface, theme.ACCENT, (92, 204, 132, 4), border_radius=2)
        sf = theme.font(21)
        theme.draw_text(surface, "五天 · 一场逼近的风暴 · 三个人的抉择", sf, (206, 218, 224), (92, 224))
        df = theme.font(16)
        theme.draw_text(
            surface,
            "白天三选一 · 夜晚结算 · 第三天锁定逃生主线 · 第五天兑现结果",
            df, theme.TEXT_DIM, (92, 262),
        )

        # 人物立绘：按实际宽度右对齐排布，避免超出屏幕
        order = ("naiva", "naifen", "nacha")
        gap = 16
        widths = [self.chars[c].get_width() for c in order if c in self.chars]
        total = sum(widths) + gap * (len(widths) - 1)
        x = max(600, theme.SCREEN_W - total - 46)
        name_font = theme.font(15, bold=True)
        role_font = theme.font(12)
        labels = {"naiva": ("奶娃", "队长"), "naifen": ("奶粉", "队员"), "nacha": ("奶察", "队员")}
        for cid in order:
            img = self.chars.get(cid)
            if not img:
                continue
            bob = int(3 * math.sin(self.t * 1.6 + x * 0.01))
            shadow = pygame.Surface((img.get_width() * 0.62, 20), pygame.SRCALPHA)
            pygame.draw.ellipse(shadow, (0, 0, 0, 110), (0, 0, shadow.get_width(), 20))
            surface.blit(shadow, (x + img.get_width() * 0.2, 654))
            surface.blit(img, (x, 288 + bob))

            name, role = labels.get(cid, ("", ""))
            cx = x + img.get_width() // 2
            theme.draw_text(surface, name, name_font, (238, 232, 216), (cx - name_font.size(name)[0] // 2, 668))
            theme.draw_text(surface, role, role_font, theme.TEXT_FAINT, (cx - role_font.size(role)[0] // 2, 690))
            x += img.get_width() + gap

        for btn in self.buttons:
            btn.draw(surface)

        theme.draw_text(surface, "v1.0 · 课程设计作品 · 剧情取材自《像素生存岛》剧本", theme.font(13),
                        theme.TEXT_FAINT, (92, 690))


class PlayScene:
    def __init__(self, app, state: GameState):
        self.app = app
        self.state = state
        self.hud = HUD()
        self.dialog = StoryDialog(app.illustrations)
        self.mode = "intro"          # intro / choose / route / dialog / ending
        self.cards = []
        self.route_cards = []
        self.party = _load_characters(("naiva", "naifen", "nacha"), 236)
        self.party_alpha = 0.0
        self._enter_day(first=True)

    def _draw_party(self, surface):
        """沙滩上的三个人：让画面不只是纯文字，也提示当前队伍状态。"""
        if self.state.day >= 5:
            return
        alpha = int(255 * theme.ease_out_cubic(self.party_alpha))
        if alpha <= 0:
            return
        order = ("naiva", "naifen", "nacha")
        gap = 6
        widths = [self.party[c].get_width() for c in order if c in self.party]
        total = sum(widths) + gap * (len(widths) - 1)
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
        # Day4 起风暴逼近，背景换成乌云压顶的版本
        self.app.bg.set("storm" if state.day >= 4 else "day")

        meta = DAY_META[min(state.day, 5)]
        scene = Scene(
            kind="system",
            day=state.day,
            title=meta.title,
            paragraphs=[day_intro(state)],
            notes=[],
            tone="neutral",
            illust=DAY_ILLUSTR.get(state.day, "arrival"),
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
        gap = 32
        width = 520
        start_x = (theme.SCREEN_W - (2 * width + gap)) // 2
        self.route_cards = []
        for i, choice in enumerate(ROUTE_CHOICES):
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
            if self.dialog.phase == "out" and self.dialog.scene and self.dialog.scene.kind == "ending":
                pass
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
        self.hud.draw(surface, self.state, self._phase_text())

        meta = DAY_META[min(self.state.day, 5)]

        if self.mode in ("choose", "route"):
            # 顶部日期标题：垫一层暗色柔光，避免和背景云朵糊在一起
            scrim = pygame.Surface((470, 150), pygame.SRCALPHA)
            for i in range(24):
                alpha = int(120 * (1 - i / 24.0))
                pygame.draw.rect(scrim, (6, 10, 16, alpha), (i * 2, i, 470 - i * 4, 150 - i * 2), 4, border_radius=8)
            surface.blit(scrim, (0, 84))

            tf = theme.font(26, bold=True)
            theme.draw_text(surface, meta.title, tf, theme.TEXT, (24, 98))
            sf = theme.font(15)
            theme.draw_text(surface, meta.subtitle, sf, theme.TEXT_DIM, (26, 134))

        if self.mode == "choose":
            self._draw_party(surface)
            prompt = "选择今天要做的行动（键盘 1 / 2 / 3 也可以）"
            pf = theme.font(16)
            w = pf.size(prompt)[0] + 28
            theme.rounded_rect(surface, ((theme.SCREEN_W - w) // 2, theme.SCREEN_H - theme.CARD_H - 62, w, 30),
                               (12, 18, 26), radius=8, alpha=200)
            theme.draw_text(surface, prompt, pf, theme.TEXT_DIM, ((theme.SCREEN_W - w) // 2 + 14, theme.SCREEN_H - theme.CARD_H - 56))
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

        if self.dialog.blocking and self.mode in ("choose", "route"):
            # 弹窗打开时底部提示淡出，避免和弹窗抢注意力
            pass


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
        self.app.goto(PlayScene(self.app, GameState(seed=random.randrange(1, 2 ** 31))))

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
        pygame.draw.rect(surface, theme.TONE_COLORS.get(self.scene.tone, theme.ACCENT), frame.inflate(10, 10), 2, border_radius=6)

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

        body = theme.font(19)
        lines = theme.wrap_text(self.scene.paragraphs[0], body, 506)
        y = 254
        for line in lines[:13]:
            theme.draw_text(surface, line, body, (224, 232, 238), (734, y), alpha=alpha)
            y += 32

        # 本局数据
        stat = theme.font(14)
        info = "存活 %d 天 · 食物 %d · 淡水 %d · 士气 %d · 主线 %s" % (
            min(self.state.day, 5), self.state.food, self.state.water, self.state.morale,
            {"signal": "求救", "raft": "木筏"}.get(self.state.route, "未定"),
        )
        theme.draw_text(surface, info, stat, theme.TEXT_FAINT, (734, 560), alpha=alpha)

        for btn in self.buttons:
            btn.draw(surface)
