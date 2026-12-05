"""
像素生存岛 · 素材生成器
------------------------------------------------------------
用纯代码画出像素风背景与剧情插图，不依赖任何外部图片素材，保证仓库自洽。
需要 Pillow（仅此一处外部依赖，只在本脚本用到，运行时不需要）：

    python -m pip install pillow

    python tools/make_assets.py          # 生成全部素材到网页端 public/
    python tools/make_assets.py --force  # 覆盖已有文件

输出（Next.js 静态资源目录，构建时原样打包）：
    game-frontend/public/images/bg/day.png     640x360  白天海滩营地
    game-frontend/public/images/bg/night.png   640x360  夜晚（月亮 + 篝火）
    game-frontend/public/images/bg/storm.png   640x360  风暴（暴雨 + 闪电 + 巨浪）
    game-frontend/public/images/illust/*.png   320x200  弹窗剧情插图

角色立绘（public/images/characters/*.png）是手绘素材，不由本脚本生成。
页面里用最近邻整数倍放大，保留像素颗粒感。
"""

from __future__ import annotations

import math
import os
import random
import sys

try:
    from PIL import Image, ImageDraw
except ImportError:
    sys.stderr.write(
        "缺少 Pillow：本脚本只在重新生成像素素材时需要它，网页端运行不依赖。\n"
        "  python -m pip install pillow\n"
        "若只是想启动游戏，直接用 start.bat，无需执行本脚本。\n"
    )
    raise SystemExit(1)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMAGES = os.path.join(ROOT, "game-frontend", "public", "images")
BG_DIR = os.path.join(IMAGES, "bg")
ILLUST_DIR = os.path.join(IMAGES, "illust")

BG_W, BG_H = 640, 360
ILL_W, ILL_H = 320, 200
HORIZON = 196

# ---------------------------------------------------------------- 调色板
DAY = {
    "sky_top": (86, 148, 196),
    "sky_mid": (134, 186, 216),
    "sky_bot": (214, 232, 238),
    "sun": (255, 246, 200),
    "sun_core": (255, 253, 232),
    "cloud": (238, 246, 250),
    "cloud_shade": (196, 216, 228),
    "sea_far": (86, 150, 176),
    "sea_mid": (58, 122, 152),
    "sea_near": (44, 100, 132),
    "foam": (222, 238, 240),
    "sand_far": (226, 198, 146),
    "sand": (214, 182, 128),
    "sand_shade": (186, 152, 102),
    "jungle_far": (58, 92, 76),
    "jungle": (38, 74, 60),
    "jungle_lit": (74, 118, 84),
    "trunk": (86, 62, 44),
    "trunk_lit": (122, 90, 62),
    "leaf": (46, 96, 68),
    "leaf_lit": (74, 132, 88),
    "rock": (118, 116, 112),
    "rock_lit": (152, 150, 144),
    "grass": (96, 132, 78),
}

NIGHT = {
    "sky_top": (12, 18, 34),
    "sky_mid": (22, 32, 54),
    "sky_bot": (42, 58, 82),
    "moon": (240, 238, 208),
    "moon_shade": (206, 206, 176),
    "sea_far": (26, 44, 64),
    "sea_mid": (20, 34, 52),
    "sea_near": (14, 24, 40),
    "foam": (96, 118, 138),
    "sand_far": (74, 70, 68),
    "sand": (58, 56, 56),
    "sand_shade": (40, 40, 42),
    "jungle_far": (18, 30, 32),
    "jungle": (12, 22, 26),
    "jungle_lit": (24, 40, 40),
    "trunk": (30, 26, 26),
    "trunk_lit": (48, 42, 38),
    "leaf": (14, 28, 28),
    "leaf_lit": (22, 42, 40),
    "rock": (44, 46, 50),
    "rock_lit": (62, 64, 68),
    "grass": (26, 40, 38),
    "fire": (255, 168, 72),
    "fire_core": (255, 226, 140),
}

STORM = {
    "sky_top": (30, 34, 46),
    "sky_mid": (46, 50, 64),
    "sky_bot": (72, 76, 88),
    "cloud": (26, 28, 38),
    "cloud_lit": (58, 62, 76),
    "sea_far": (44, 56, 68),
    "sea_mid": (32, 44, 56),
    "sea_near": (22, 32, 42),
    "foam": (188, 202, 210),
    "sand_far": (86, 80, 74),
    "sand": (68, 64, 60),
    "sand_shade": (48, 46, 44),
    "jungle_far": (26, 40, 38),
    "jungle": (18, 28, 28),
    "jungle_lit": (32, 48, 44),
    "trunk": (34, 30, 28),
    "trunk_lit": (52, 46, 40),
    "leaf": (16, 26, 26),
    "leaf_lit": (26, 40, 38),
    "rock": (56, 58, 62),
    "rock_lit": (76, 78, 82),
    "grass": (34, 46, 42),
    "lightning": (255, 250, 210),
}


# ---------------------------------------------------------------- 基础笔刷
def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def mix(c1, c2, t):
    return lerp(c1, c2, t)


def shade(color, amount):
    """amount<0 变暗，>0 变亮"""
    if amount >= 0:
        return lerp(color, (255, 255, 255), amount)
    return lerp(color, (0, 0, 0), -amount)


def new_canvas(w, h, color=(0, 0, 0)):
    img = Image.new("RGB", (w, h), color)
    return img, ImageDraw.Draw(img)


def vgrad(d, x0, x1, y0, y1, top, bottom, bands=None):
    """竖直渐变，按整行填色（像素画不用连续渐变，分带更干净）"""
    h = max(1, y1 - y0)
    steps = bands or h
    for i in range(steps):
        t = i / max(1, steps - 1)
        y = y0 + int(h * i / steps)
        y2 = y0 + int(h * (i + 1) / steps)
        d.rectangle([x0, y, x1, y2], fill=lerp(top, bottom, t))


def noise(d, box, colors, density=0.08, seed=1):
    rnd = random.Random(seed)
    x0, y0, x1, y1 = box
    for y in range(y0, y1):
        for x in range(x0, x1):
            if rnd.random() < density:
                d.point((x, y), fill=rnd.choice(colors))


def cloud(d, cx, cy, w, h, body, shade_c, seed=0):
    """块状云：几个矩形叠出阶梯边缘"""
    rnd = random.Random(seed)
    layers = 3
    for i in range(layers):
        lw = int(w * (1 - i * 0.22))
        lh = max(4, int(h * (0.55 - i * 0.12)))
        x = cx - lw // 2 + rnd.randint(-4, 4)
        y = cy + i * max(3, h // 5)
        d.rectangle([x, y, x + lw, y + lh], fill=body if i < layers - 1 else shade_c)
    # 顶部小凸起
    for _ in range(max(2, w // 24)):
        bw = rnd.randint(10, 22)
        bx = rnd.randint(cx - w // 2 + 4, cx + w // 2 - bw - 4)
        by = cy - rnd.randint(2, 6)
        d.rectangle([bx, by, bx + bw, by + 5], fill=body)


def palm(d, x, base_y, height, pal, lean=0, lit_side=1, bend_top=0):
    """椰子树：阶梯状树干 + 像素叶片"""
    trunk, trunk_lit = pal["trunk"], pal["trunk_lit"]
    leaf, leaf_lit = pal["leaf"], pal["leaf_lit"]
    segments = max(6, height // 8)
    top_x, top_y = x, base_y
    for i in range(segments):
        t = i / segments
        px = x + int(lean * t * 6) + int(bend_top * t * t)
        py = base_y - int(height * t)
        w = 5 - int(3 * t)
        d.rectangle([px, py, px + max(2, w), py + max(4, height // segments)], fill=trunk)
        d.rectangle([px, py, px + 1, py + max(4, height // segments)], fill=trunk_lit)
        top_x, top_y = px, py
    # 叶片
    fronds = [
        (-52, -10, 26, 5),
        (-40, -26, 22, 5),
        (-6, -34, 20, 6),
        (28, -26, 22, 5),
        (46, -8, 24, 5),
        (18, 6, 20, 4),
        (-24, 8, 20, 4),
    ]
    for dx, dy, length, thick in fronds:
        lx, ly = top_x + 2, top_y
        for s in range(length):
            t = s / length
            fx = lx + int(dx * t)
            fy = ly + int(dy * t) + int(10 * t * t)
            th = max(1, int(thick * (1 - t * 0.75)))
            d.rectangle([fx, fy, fx + th + 1, fy + th], fill=leaf if s % 3 else leaf_lit)
        d.rectangle([fx, fy, fx + 4, fy + 4], fill=shade(leaf, -0.2))
    # 椰子
    for cx, cy in ((-4, 4), (6, 2)):
        d.rectangle([top_x + cx, top_y + cy, top_x + cx + 4, top_y + cy + 4], fill=shade(trunk, 0.1))


def rock(d, x, y, w, h, pal):
    d.polygon(
        [(x, y), (x + w * 0.22, y - h), (x + w * 0.62, y - h * 0.92), (x + w, y - h * 0.2), (x + w, y)],
        fill=pal["rock"],
    )
    d.polygon(
        [(x + w * 0.22, y - h), (x + w * 0.62, y - h * 0.92), (x + w * 0.55, y - h * 0.62), (x + w * 0.3, y - h * 0.66)],
        fill=pal["rock_lit"],
    )


def sea_band(d, y0, y1, pal, streaks=18, seed=3):
    vgrad(d, 0, BG_W, y0, y1, pal["sea_far"], pal["sea_near"], bands=8)
    rnd = random.Random(seed)
    for _ in range(streaks):
        y = rnd.randint(y0 + 3, y1 - 4)
        x = rnd.randint(0, BG_W - 40)
        w = rnd.randint(16, 54)
        c = shade(pal["sea_mid"], 0.12) if rnd.random() > 0.4 else pal["foam"]
        d.rectangle([x, y, x + w, y], fill=c)


def palm_beach(d, pal, storm=False, night=False):
    """近景沙滩：椰子树 + 石头 + 草"""
    sand_y = HORIZON + 40
    if storm:
        palm(d, 92, sand_y + 70, 118, pal, lean=-14, bend_top=26)
        palm(d, 542, sand_y + 74, 104, pal, lean=12, bend_top=-30)
    else:
        palm(d, 96, sand_y + 72, 132, pal, lean=-8, bend_top=6)
        palm(d, 536, sand_y + 76, 118, pal, lean=8, bend_top=-8)
        palm(d, 196, sand_y + 46, 78, pal, lean=-4, bend_top=2)
    rock(d, 232, sand_y + 96, 46, 20, pal)
    rock(d, 402, sand_y + 104, 34, 14, pal)
    rnd = random.Random(11)
    for _ in range(40):
        x = rnd.randint(0, BG_W - 6)
        y = rnd.randint(sand_y + 60, BG_H - 6)
        d.rectangle([x, y, x + 2, y + 3], fill=pal["grass"])


# ---------------------------------------------------------------- 背景
def bg_day():
    pal = DAY
    img, d = new_canvas(BG_W, BG_H, pal["sky_bot"])
    vgrad(d, 0, BG_W, 0, HORIZON, pal["sky_top"], pal["sky_bot"], bands=14)

    # 太阳
    sx, sy = 486, 62
    for r, col in ((30, shade(pal["sun"], 0.25)), (22, pal["sun"]), (14, pal["sun_core"])):
        d.ellipse([sx - r, sy - r, sx + r, sy + r], fill=col)

    # 云
    cloud(d, 120, 54, 132, 26, pal["cloud"], pal["cloud_shade"], seed=2)
    cloud(d, 330, 34, 96, 20, pal["cloud"], pal["cloud_shade"], seed=5)
    cloud(d, 560, 104, 118, 22, pal["cloud"], pal["cloud_shade"], seed=7)

    # 远岛
    d.polygon([(0, HORIZON), (70, HORIZON - 26), (150, HORIZON - 10), (210, HORIZON - 20), (300, HORIZON)], fill=pal["jungle_far"])
    d.rectangle([0, HORIZON - 2, BG_W, HORIZON + 1], fill=pal["jungle_far"])

    # 海
    sea_band(d, HORIZON, HORIZON + 44, pal, streaks=22, seed=4)

    # 沙滩
    vgrad(d, 0, BG_W, HORIZON + 44, BG_H, pal["sand_far"], pal["sand"], bands=10)
    d.rectangle([0, HORIZON + 42, BG_W, HORIZON + 46], fill=pal["foam"])
    noise(d, (0, HORIZON + 46, BG_W, BG_H), [pal["sand_shade"], shade(pal["sand"], 0.1)], 0.02, seed=9)

    palm_beach(d, pal)
    return img


def bg_night():
    pal = NIGHT
    img, d = new_canvas(BG_W, BG_H, pal["sky_bot"])
    vgrad(d, 0, BG_W, 0, HORIZON, pal["sky_top"], pal["sky_bot"], bands=16)

    # 星星
    rnd = random.Random(21)
    for _ in range(90):
        x, y = rnd.randint(0, BG_W - 1), rnd.randint(0, HORIZON - 40)
        bright = rnd.choice([shade(pal["moon"], -0.2), pal["moon"], shade(pal["moon"], -0.55)])
        d.point((x, y), fill=bright)
        if rnd.random() < 0.12:
            d.point((x + 1, y), fill=shade(bright, -0.3))
            d.point((x, y + 1), fill=shade(bright, -0.3))

    # 月亮
    mx, my, mr = 470, 66, 26
    d.ellipse([mx - mr, my - mr, mx + mr, my + mr], fill=pal["moon"])
    d.ellipse([mx - mr + 10, my - mr - 2, mx + mr + 14, my + mr - 2], fill=pal["sky_mid"])

    d.polygon([(0, HORIZON), (86, HORIZON - 24), (170, HORIZON - 8), (250, HORIZON - 18), (330, HORIZON)], fill=pal["jungle_far"])
    sea_band(d, HORIZON, HORIZON + 44, pal, streaks=14, seed=6)
    # 月光倒影：短横条，越远越碎
    rnd_ref = random.Random(19)
    for i in range(14):
        w = rnd_ref.randint(8, 34) - i
        if w <= 2:
            continue
        y = HORIZON + 3 + i * 3
        x = mx - w // 2 + rnd_ref.randint(-4, 4)
        d.rectangle([x, y, x + w, y + 1], fill=shade(pal["foam"], -0.05 + i * 0.02))

    vgrad(d, 0, BG_W, HORIZON + 44, BG_H, pal["sand_far"], pal["sand"], bands=10)
    d.rectangle([0, HORIZON + 42, BG_W, HORIZON + 45], fill=shade(pal["foam"], -0.35))
    palm_beach(d, pal, night=True)

    # 篝火
    fx, fy = 300, 300
    for r, col in ((34, (58, 34, 26)), (26, (96, 52, 30)), (18, (168, 86, 36)), (10, pal["fire"]), (5, pal["fire_core"])):
        d.ellipse([fx - r, fy - r * 0.7, fx + r, fy + r * 0.7], fill=col)
    for dx, h in ((-10, 26), (0, 40), (10, 24)):
        d.polygon([(fx + dx - 5, fy), (fx + dx, fy - h), (fx + dx + 5, fy)], fill=pal["fire"])
    d.rectangle([fx - 20, fy + 6, fx + 20, fy + 10], fill=(60, 40, 28))
    d.rectangle([fx - 26, fy + 10, fx + 26, fy + 14], fill=(38, 28, 22))
    return img


def bg_storm():
    pal = STORM
    img, d = new_canvas(BG_W, BG_H, pal["sky_bot"])
    vgrad(d, 0, BG_W, 0, HORIZON, pal["sky_top"], pal["sky_bot"], bands=14)

    # 厚重乌云
    cloud(d, 110, 30, 190, 34, pal["cloud"], pal["cloud_lit"], seed=31)
    cloud(d, 330, 14, 210, 30, pal["cloud"], pal["cloud_lit"], seed=32)
    cloud(d, 520, 46, 200, 32, pal["cloud"], pal["cloud_lit"], seed=33)
    cloud(d, 220, 78, 240, 26, shade(pal["cloud"], 0.06), pal["cloud_lit"], seed=34)

    # 闪电
    bolt = [(414, 0), (404, 40), (416, 40), (400, 84), (424, 44), (410, 44), (426, 0)]
    d.polygon(bolt, fill=pal["lightning"])
    d.polygon([(x + 2, y) for x, y in bolt], fill=shade(pal["lightning"], 0.4))

    # 狂浪
    d.polygon([(0, HORIZON), (60, HORIZON - 14), (120, HORIZON - 4), (200, HORIZON - 18), (280, HORIZON - 2), (360, HORIZON - 12), (440, HORIZON - 2), (520, HORIZON - 16), (600, HORIZON - 4), (BG_W, HORIZON)], fill=pal["jungle_far"])
    sea_band(d, HORIZON, HORIZON + 52, pal, streaks=26, seed=8)

    # 白头浪
    rnd = random.Random(41)
    for _ in range(16):
        x = rnd.randint(0, BG_W - 60)
        y = rnd.randint(HORIZON + 2, HORIZON + 48)
        w = rnd.randint(22, 64)
        d.rectangle([x, y, x + w, y + 2], fill=pal["foam"])
        d.rectangle([x + 4, y + 2, x + w - 6, y + 3], fill=shade(pal["foam"], -0.25))

    vgrad(d, 0, BG_W, HORIZON + 52, BG_H, pal["sand_far"], pal["sand"], bands=8)
    palm_beach(d, pal, storm=True)

    # 斜雨：细而稀，避免糊成一片
    for i in range(170):
        x = rnd.randint(-40, BG_W)
        y = rnd.randint(0, BG_H)
        ln = rnd.randint(5, 13)
        c = shade(pal["foam"], -0.45) if i % 4 else shade(pal["foam"], -0.18)
        d.line([(x, y), (x - ln // 4, y + ln)], fill=c)
    return img


# ---------------------------------------------------------------- 插图
def _ill_dusk_sky(d, pal, y_to=120, top=None, bot=None):
    vgrad(d, 0, ILL_W, 0, y_to, top or pal["sky_top"], bot or pal["sky_bot"], bands=10)


def _ill_sand(d, pal, y0=150):
    vgrad(d, 0, ILL_W, y0, ILL_H, pal["sand_far"], pal["sand"], bands=6)


def _figure(d, x, ground, h, color, hat=False):
    """简易人物剪影：头 + 身体 + 双腿"""
    head = h * 0.22
    d.ellipse([x - head * 0.5, ground - h, x + head * 0.5, ground - h + head], fill=color)
    body_top = ground - h + head * 0.9
    d.polygon([(x - h * 0.16, body_top), (x + h * 0.16, body_top), (x + h * 0.2, ground - h * 0.32), (x - h * 0.2, ground - h * 0.32)], fill=color)
    d.rectangle([x - h * 0.15, ground - h * 0.34, x - h * 0.03, ground], fill=color)
    d.rectangle([x + h * 0.03, ground - h * 0.34, x + h * 0.15, ground], fill=color)
    if hat:
        d.rectangle([x - h * 0.26, ground - h * 0.94, x + h * 0.26, ground - h * 0.86], fill=color)


def ill_arrival():
    pal = DAY
    img, d = new_canvas(ILL_W, ILL_H, pal["sky_bot"])
    _ill_dusk_sky(d, pal, 118)
    cloud(d, 70, 26, 80, 16, pal["cloud"], pal["cloud_shade"], seed=51)
    cloud(d, 250, 44, 70, 14, pal["cloud"], pal["cloud_shade"], seed=52)
    sea_band(d, 118, 150, pal, streaks=10, seed=3)
    _ill_sand(d, pal, 150)
    # 破船残骸
    d.polygon([(20, 176), (96, 168), (104, 186), (26, 194)], fill=pal["trunk"])
    d.polygon([(26, 176), (90, 170), (86, 178), (30, 184)], fill=pal["trunk_lit"])
    d.rectangle([58, 140, 62, 172], fill=pal["trunk"])
    for x, h in ((150, 54), (186, 48), (222, 56)):
        _figure(d, x, 190, h, (30, 40, 46))
    palm(d, 288, 194, 96, pal, lean=6, bend_top=-4)
    return img


def ill_forest():
    pal = DAY
    img, d = new_canvas(ILL_W, ILL_H, (26, 46, 36))
    vgrad(d, 0, ILL_W, 0, ILL_H, (52, 84, 62), (18, 34, 28), bands=12)
    rnd = random.Random(61)

    # 顶上的树冠：压住画面顶部，制造"在林子里"的纵深
    for i in range(14):
        cx = i * 26 + rnd.randint(-8, 8)
        cy = rnd.randint(-14, 20)
        r = rnd.randint(22, 40)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(24, 48, 34) if i % 2 else (30, 58, 40))

    # 远处的树干（暗、细）
    for i in range(6):
        x = i * 60 + rnd.randint(-10, 10)
        d.rectangle([x, 0, x + rnd.randint(5, 9), 168], fill=(30, 50, 40))

    # 近处的树干（粗、有高光）
    trunks = [(18, 13), (74, 11), (140, 16), (206, 10), (268, 14), (312, 9)]
    for x, w in trunks:
        d.rectangle([x, 0, x + w, ILL_H], fill=shade(pal["trunk"], -0.25))
        d.rectangle([x, 0, x + 3, ILL_H], fill=shade(pal["trunk_lit"], -0.15))
        # 树根
        d.polygon([(x - 6, 200), (x, 184), (x + w, 184), (x + w + 6, 200)], fill=shade(pal["trunk"], -0.3))

    # 光束：细长、低对比，从右上斜插进来
    for i, (x, w) in enumerate(((196, 26), (236, 16), (268, 22))):
        d.polygon([(x, 0), (x + w, 0), (x + w - 58, ILL_H), (x - 58, ILL_H)], fill=(78, 108, 76))

    # 地面与灌木
    d.rectangle([0, 176, ILL_W, ILL_H], fill=(22, 40, 30))
    for x in range(0, ILL_W, 12):
        h = rnd.randint(4, 12)
        d.polygon([(x, 180), (x + 6, 180 - h), (x + 12, 180)], fill=(28, 52, 36))

    # 浆果丛
    for bx, by in ((52, 176), (222, 182)):
        d.ellipse([bx - 34, by - 26, bx + 34, by + 18], fill=(30, 56, 40))
        d.ellipse([bx - 26, by - 30, bx + 26, by + 12], fill=(38, 68, 46))
        for _ in range(18):
            rx, ry = rnd.randint(bx - 24, bx + 22), rnd.randint(by - 24, by + 8)
            d.rectangle([rx, ry, rx + 3, ry + 3], fill=(186, 62, 62))

    # 倒木
    d.rectangle([0, 186, 132, 196], fill=(58, 42, 32))
    d.rectangle([0, 186, 132, 189], fill=(86, 64, 46))
    return img


def ill_pool():
    pal = DAY
    img, d = new_canvas(ILL_W, ILL_H, pal["sky_bot"])
    _ill_dusk_sky(d, pal, 152, (58, 104, 92), (120, 158, 128))
    _ill_sand(d, pal, 150)
    # 岩壁
    for x, y, w, h in ((0, 20, 70, 180), (250, 40, 70, 160)):
        d.rectangle([x, y, x + w, y + h], fill=pal["rock"])
        d.rectangle([x, y, x + 10, y + h], fill=pal["rock_lit"])
        noise(d, (x, y, x + w, y + h), [shade(pal["rock"], -0.15), pal["rock_lit"]], 0.06, seed=x)
    # 水潭
    d.ellipse([54, 128, 268, 196], fill=(36, 84, 88))
    d.ellipse([62, 132, 260, 190], fill=(48, 108, 112))
    for _ in range(9):
        x = random.Random(70).randint(70, 240)
        y = random.Random(x).randint(140, 184)
        d.rectangle([x, y, x + 24, y + 2], fill=(96, 156, 158))
    # 倒影高光
    d.rectangle([100, 146, 150, 148], fill=(150, 200, 196))
    d.rectangle([170, 164, 210, 166], fill=(150, 200, 196))
    palm(d, 300, 190, 90, pal, lean=8, bend_top=-6)
    return img


def ill_shelter():
    pal = DAY
    img, d = new_canvas(ILL_W, ILL_H, pal["sky_bot"])
    _ill_dusk_sky(d, pal, 96)
    cloud(d, 80, 26, 76, 14, pal["cloud"], pal["cloud_shade"], seed=81)
    sea_band(d, 96, 152, pal, streaks=8, seed=5)
    _ill_sand(d, pal, 152)
    # 棚屋：木桩 + 棕榈叶顶
    d.rectangle([92, 120, 100, 190], fill=pal["trunk"])
    d.rectangle([212, 120, 220, 190], fill=pal["trunk"])
    d.rectangle([92, 118, 220, 126], fill=pal["trunk_lit"])
    for i in range(9):
        y = 118 - i * 4
        w = 92 - i * 3
        d.polygon([(160 - w, y + 8), (160 + w, y + 8), (160 + w - 8, y), (160 - w + 8, y)], fill=pal["leaf"] if i % 2 else pal["leaf_lit"])
    d.rectangle([100, 126, 212, 190], fill=(30, 40, 38))
    # 内部暖光
    d.rectangle([120, 150, 190, 190], fill=(92, 66, 40))
    d.rectangle([126, 158, 184, 190], fill=(140, 96, 52))
    _figure(d, 262, 192, 52, (34, 42, 46))
    palm(d, 40, 196, 100, pal, lean=-6, bend_top=4)
    return img


def ill_raft():
    pal = DAY
    img, d = new_canvas(ILL_W, ILL_H, pal["sky_bot"])
    _ill_dusk_sky(d, pal, 84, (108, 154, 190), (206, 224, 230))
    sea_band(d, 84, 168, pal, streaks=14, seed=9)
    _ill_sand(d, pal, 168)
    # 木筏：木条 + 藤蔓
    base_y = 170
    for i in range(6):
        x = 76 + i * 26
        d.rectangle([x, 150 - i % 2 * 2, x + 22, base_y], fill=pal["trunk"] if i % 2 else pal["trunk_lit"])
        d.rectangle([x, 150 - i % 2 * 2, x + 22, 154], fill=shade(pal["trunk_lit"], 0.15))
    d.rectangle([70, 148, 236, 152], fill=(120, 96, 52))
    d.rectangle([70, 164, 236, 168], fill=(120, 96, 52))
    for x in (86, 128, 170, 212):
        d.rectangle([x, 146, x + 3, 170], fill=(150, 128, 70))
    # 立着的木材堆
    for i in range(3):
        d.rectangle([252 + i * 8, 118 + i * 6, 258 + i * 8, 176], fill=pal["trunk_lit"])
    _figure(d, 40, 190, 54, (34, 42, 46))
    return img


def ill_signal():
    pal = DAY
    img, d = new_canvas(ILL_W, ILL_H, pal["sky_bot"])
    _ill_dusk_sky(d, pal, 96, (96, 150, 198), (216, 232, 238))
    cloud(d, 210, 30, 90, 16, pal["cloud"], pal["cloud_shade"], seed=91)
    sea_band(d, 96, 150, pal, streaks=10, seed=12)
    # 高地
    d.polygon([(0, 200), (60, 150), (150, 128), (230, 148), (320, 200)], fill=pal["sand_shade"])
    d.polygon([(60, 150), (150, 128), (230, 148), (200, 158), (96, 160)], fill=pal["sand_far"])
    # 三脚架 + 镜片
    cx, top = 150, 92
    d.line([(cx, top), (cx - 34, 150)], fill=pal["trunk"], width=3)
    d.line([(cx, top), (cx + 34, 150)], fill=pal["trunk"], width=3)
    d.line([(cx, top), (cx, 152)], fill=pal["trunk_lit"], width=3)
    d.rectangle([cx - 11, top - 18, cx + 11, top + 6], fill=(196, 216, 224))
    d.polygon([(cx - 9, top - 16), (cx + 9, top - 16), (cx + 9, top + 4), (cx - 9, top + 4)], fill=(226, 240, 246))
    # 反光光束
    for i, w in enumerate((10, 7, 4)):
        d.polygon([(cx + 8, top - 6), (320, top - 44 - i * 6), (320, top + 30 + i * 6)], fill=(252, 250, 216))
    d.rectangle([cx - 11, top - 18, cx + 11, top - 16], fill=(120, 132, 140))
    return img


def ill_storm():
    pal = STORM
    img, d = new_canvas(ILL_W, ILL_H, pal["sky_top"])
    vgrad(d, 0, ILL_W, 0, 130, pal["sky_top"], pal["sky_bot"], bands=10)
    cloud(d, 70, 20, 120, 24, pal["cloud"], pal["cloud_lit"], seed=101)
    cloud(d, 230, 40, 130, 26, pal["cloud"], pal["cloud_lit"], seed=102)
    bolt = [(196, 0), (188, 34), (200, 34), (184, 74), (208, 38), (196, 38), (210, 0)]
    d.polygon(bolt, fill=pal["lightning"])
    sea_band(d, 130, 200, pal, streaks=18, seed=13)
    # 巨浪
    d.polygon([(0, 200), (0, 168), (34, 148), (74, 162), (96, 200)], fill=(58, 82, 96))
    d.polygon([(240, 200), (268, 158), (302, 142), (320, 156), (320, 200)], fill=(58, 82, 96))
    for i in range(6):
        d.rectangle([20 + i * 8, 150 + i * 6, 70 + i * 4, 154 + i * 6], fill=pal["foam"])
        d.rectangle([252 + i * 6, 148 + i * 7, 300 + i * 3, 152 + i * 7], fill=pal["foam"])
    rnd = random.Random(111)
    for _ in range(140):
        x, y = rnd.randint(0, ILL_W), rnd.randint(0, ILL_H)
        d.line([(x, y), (x - 3, y + rnd.randint(6, 14))], fill=shade(pal["foam"], -0.2))
    return img


def ill_wound():
    pal = NIGHT
    img, d = new_canvas(ILL_W, ILL_H, (22, 26, 34))
    vgrad(d, 0, ILL_W, 0, ILL_H, (34, 38, 48), (16, 18, 24), bands=10)
    # 帐篷内剪影
    d.polygon([(0, 200), (160, 60), (320, 200)], fill=(28, 32, 40))
    # 帐篷布上的接缝与反光
    d.line([(160, 60), (110, 200)], fill=(36, 40, 50), width=2)
    d.line([(160, 60), (214, 200)], fill=(36, 40, 50), width=2)
    # 医药包
    d.rectangle([96, 120, 224, 184], fill=(178, 176, 168))
    d.rectangle([96, 120, 224, 132], fill=(198, 196, 188))
    d.rectangle([148, 108, 172, 122], fill=(120, 118, 112))
    d.rectangle([150, 140, 170, 148], fill=(186, 72, 62))
    d.rectangle([156, 134, 164, 154], fill=(186, 72, 62))
    # 绷带卷
    d.ellipse([60, 150, 96, 186], fill=(226, 220, 206))
    d.ellipse([70, 158, 86, 178], fill=(190, 182, 168))
    d.rectangle([96, 162, 140, 172], fill=(236, 230, 216))
    return img


def ill_crate():
    pal = DAY
    img, d = new_canvas(ILL_W, ILL_H, pal["sky_bot"])
    _ill_dusk_sky(d, pal, 120)
    sea_band(d, 120, 156, pal, streaks=8, seed=14)
    _ill_sand(d, pal, 156)
    # 漂流箱
    d.rectangle([108, 96, 216, 172], fill=(120, 88, 56))
    d.rectangle([108, 96, 216, 108], fill=(148, 112, 72))
    d.rectangle([152, 96, 172, 172], fill=(96, 70, 46))
    d.rectangle([108, 124, 216, 132], fill=(150, 120, 80))
    d.rectangle([118, 108, 146, 122], fill=(198, 170, 120))
    d.rectangle([174, 108, 202, 122], fill=(198, 170, 120))
    # 罐头
    for i, (x, y) in enumerate(((236, 148), (252, 152), (244, 130))):
        d.rectangle([x, y, x + 18, y + 24], fill=(178, 186, 190))
        d.rectangle([x, y, x + 18, y + 6], fill=(206, 212, 216))
        d.rectangle([x + 3, y + 10, x + 15, y + 18], fill=(186, 74, 62) if i % 2 == 0 else (74, 118, 172))
    palm(d, 40, 196, 96, pal, lean=-6, bend_top=4)
    return img


def ill_campfire():
    pal = NIGHT
    img, d = new_canvas(ILL_W, ILL_H, (14, 20, 32))
    vgrad(d, 0, ILL_W, 0, 150, (16, 22, 36), (34, 44, 62), bands=10)
    # 星星
    rnd = random.Random(121)
    for _ in range(50):
        d.point((rnd.randint(0, ILL_W), rnd.randint(0, 110)), fill=(220, 220, 200))
    # 火堆
    fx, fy = 160, 168
    for r, col in ((58, (34, 26, 30)), (34, (86, 48, 30)), (20, (168, 92, 42))):
        d.ellipse([fx - r, fy - r * 0.62, fx + r, fy + r * 0.62], fill=col)
    for dx, h in ((-14, 34), (-2, 56), (12, 30)):
        d.polygon([(fx + dx - 6, fy + 6), (fx + dx, fy - h), (fx + dx + 6, fy + 6)], fill=pal["fire"])
        d.polygon([(fx + dx - 3, fy + 4), (fx + dx, fy - h * 0.6), (fx + dx + 3, fy + 4)], fill=pal["fire_core"])
    d.rectangle([fx - 26, fy + 10, fx + 26, fy + 16], fill=(56, 38, 26))
    # 围坐剪影
    _figure(d, 74, 192, 52, (10, 14, 22))
    _figure(d, 248, 192, 50, (10, 14, 22))
    _figure(d, 160, 198, 44, (10, 14, 22))
    return img


def ill_beast():
    pal = NIGHT
    img, d = new_canvas(ILL_W, ILL_H, (10, 14, 22))
    vgrad(d, 0, ILL_W, 0, 150, (12, 16, 26), (26, 34, 48), bands=8)
    # 树影
    for x in (24, 78, 262, 300):
        d.rectangle([x, 40, x + 12, 170], fill=(8, 10, 16))
    # 野兽眼睛与身体
    d.ellipse([96, 104, 224, 168], fill=(14, 18, 26))
    d.ellipse([120, 92, 168, 120], fill=(14, 18, 26))
    d.polygon([(122, 96), (128, 78), (136, 98)], fill=(14, 18, 26))
    d.polygon([(152, 96), (160, 78), (166, 98)], fill=(14, 18, 26))
    for ex in (132, 152):
        d.rectangle([ex, 104, ex + 6, 110], fill=(236, 206, 88))
        d.rectangle([ex + 1, 105, ex + 3, 109], fill=(140, 40, 30))
    # 火把光
    d.ellipse([228, 130, 288, 180], fill=(70, 44, 26))
    d.rectangle([254, 120, 262, 168], fill=(70, 52, 34))
    d.ellipse([250, 104, 270, 128], fill=(248, 176, 72))
    return img


def ill_rift():
    pal = NIGHT
    img, d = new_canvas(ILL_W, ILL_H, (16, 20, 30))
    vgrad(d, 0, ILL_W, 0, 160, (18, 22, 34), (38, 44, 58), bands=10)
    d.rectangle([0, 160, ILL_W, ILL_H], fill=(52, 48, 46))
    # 两个背对的人
    _figure(d, 100, 178, 68, (10, 12, 18))
    _figure(d, 214, 178, 66, (10, 12, 18))
    # 脚印
    for i in range(5):
        d.rectangle([66 - i * 12, 184 - i * 2, 74 - i * 12, 188 - i * 2], fill=(38, 34, 32))
        d.rectangle([240 + i * 12, 182 - i * 2, 248 + i * 12, 186 - i * 2], fill=(38, 34, 32))
    return img


def ill_ship():
    pal = DAY
    img, d = new_canvas(ILL_W, ILL_H, pal["sky_bot"])
    vgrad(d, 0, ILL_W, 0, 130, (120, 164, 200), (222, 236, 240), bands=10)
    # 破云的光柱
    d.polygon([(120, 0), (210, 0), (280, 130), (150, 130)], fill=(250, 244, 206))
    cloud(d, 60, 26, 90, 18, (206, 214, 222), (176, 188, 198), seed=131)
    cloud(d, 250, 22, 96, 20, (206, 214, 222), (176, 188, 198), seed=132)
    sea_band(d, 130, 200, pal, streaks=16, seed=15)
    # 快艇
    d.polygon([(196, 132), (268, 132), (256, 146), (204, 146)], fill=(226, 230, 232))
    d.rectangle([210, 118, 250, 132], fill=(198, 206, 210))
    d.rectangle([218, 108, 240, 118], fill=(226, 230, 232))
    d.rectangle([222, 122, 238, 130], fill=(96, 140, 168))
    for i in range(8):
        d.rectangle([190 - i * 4, 146 + i, 200, 148 + i], fill=pal["foam"])
    return img


def ill_desolate():
    pal = NIGHT
    img, d = new_canvas(ILL_W, ILL_H, (18, 16, 20))
    vgrad(d, 0, ILL_W, 0, 130, (26, 22, 26), (58, 48, 46), bands=10)
    sea_band(d, 130, 164, {"sea_far": (48, 44, 46), "sea_mid": (36, 34, 38), "sea_near": (26, 26, 30), "foam": (96, 90, 88)}, streaks=8, seed=16)
    d.rectangle([0, 164, ILL_W, ILL_H], fill=(58, 52, 48))
    # 倒下的水壶
    d.ellipse([120, 168, 168, 192], fill=(96, 92, 88))
    d.rectangle([160, 172, 174, 180], fill=(80, 76, 72))
    # 远处的孤影
    _figure(d, 250, 180, 34, (30, 28, 30))
    palm(d, 40, 190, 80, {"trunk": (36, 32, 30), "trunk_lit": (48, 42, 38), "leaf": (26, 26, 28), "leaf_lit": (34, 34, 36)}, lean=-10, bend_top=14)
    return img


ILLUSTRATIONS = {
    "arrival": ill_arrival,
    "forest": ill_forest,
    "pool": ill_pool,
    "shelter": ill_shelter,
    "raft": ill_raft,
    "signal": ill_signal,
    "storm": ill_storm,
    "wound": ill_wound,
    "crate": ill_crate,
    "campfire": ill_campfire,
    "beast": ill_beast,
    "rift": ill_rift,
    "ship": ill_ship,
    "desolate": ill_desolate,
}


# ---------------------------------------------------------------- 主流程
def save(img, path, force):
    if os.path.exists(path) and not force:
        print(f"  skip  {os.path.relpath(path, ROOT)}")
        return False
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
    print(f"  write {os.path.relpath(path, ROOT)}  {img.size[0]}x{img.size[1]}")
    return True


def main():
    force = "--force" in sys.argv
    os.makedirs(BG_DIR, exist_ok=True)
    os.makedirs(ILLUST_DIR, exist_ok=True)

    print("背景：")
    for name, fn in (("day", bg_day), ("night", bg_night), ("storm", bg_storm)):
        save(fn(), os.path.join(BG_DIR, f"{name}.png"), force)

    print("插图：")
    for name, fn in ILLUSTRATIONS.items():
        save(fn(), os.path.join(ILLUST_DIR, f"{name}.png"), force)

    print("完成。")


if __name__ == "__main__":
    main()
