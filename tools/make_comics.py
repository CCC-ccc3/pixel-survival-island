"""漫画分镜的独立插画（开场 6 格 + 十个结局 34 格，共 40 张）。

【状态：备用方案】正式页面目前用的是「复用人物/事件插图 + 逐格构图」的版本。
这套程序化分镜跑得通、也能一键替换（把 comics.ts 里的 ILL('x') 换成 ART('id')），
但在 4 倍最近邻放大后噪点偏重、形体偏糙，视觉上不如现有插画，所以先留作可选方案。

【状态：备用方案】正式页面目前用的是「复用人物/事件插图 + 逐格构图」的版本。
这套程序化分镜跑得通、也能一键替换（把 comics.ts 里的 ILL('x') 换成 ART('id')），
但在 4 倍最近邻放大后噪点偏重、形体偏糙，视觉上不如现有插画，所以先留作可选方案。

和 `tools/make_assets.py` 用同一套笔刷与调色板：画布 320×200，最近邻放大到 1400×787，
再由 `scripts/build-images.mjs` 出 WebP。这样每格都是为那句旁白单独构图的，
不是把事件插图和裁切重复使用。

    python tools/make_comics.py          # 只补缺失的
    python tools/make_comics.py --force  # 全部重画
"""

from __future__ import annotations

import os
import random
import sys

from PIL import Image, ImageDraw

import make_assets as A

W, H = A.ILL_W, A.ILL_H
OUT_PNG = os.path.join(A.IMAGES, "comic")

# 破晓：好结局与「留下来」的清晨都用这档
DUSK = {
    "sky_top": (44, 56, 84),
    "sky_bot": (226, 168, 122),
    "sea_far": (104, 112, 128),
    "sea_mid": (72, 82, 98),
    "sea_near": (48, 58, 74),
    "foam": (232, 214, 190),
    "sand_far": (198, 170, 132),
    "sand": (176, 146, 110),
    "sand_shade": (142, 114, 86),
    "sun": (255, 226, 176),
    "sun_core": (255, 244, 214),
    "cloud": (232, 210, 190),
    "cloud_shade": (196, 174, 158),
    "jungle_far": (56, 70, 74),
    "jungle": (34, 48, 50),
    "jungle_lit": (58, 78, 74),
    "trunk": (72, 54, 42),
    "trunk_lit": (108, 82, 58),
    "leaf": (40, 66, 62),
    "leaf_lit": (64, 96, 82),
    "rock": (96, 96, 98),
    "rock_lit": (128, 126, 124),
    "grass": (86, 104, 78),
}

# 正午的暴晒：脱水线用
NOON = {
    "sky_top": (188, 206, 214),
    "sky_bot": (240, 232, 208),
    "sea_far": (150, 176, 178),
    "sea_mid": (128, 156, 158),
    "sea_near": (108, 138, 142),
    "foam": (238, 240, 232),
    "sand_far": (240, 226, 190),
    "sand": (228, 208, 168),
    "sand_shade": (198, 176, 138),
    "sun": (255, 250, 226),
    "sun_core": (255, 255, 244),
    "cloud": (246, 246, 240),
    "cloud_shade": (216, 220, 216),
    "jungle_far": (120, 134, 118),
    "jungle": (94, 110, 98),
    "jungle_lit": (126, 142, 118),
    "trunk": (128, 106, 82),
    "trunk_lit": (162, 136, 104),
    "leaf": (108, 130, 100),
    "leaf_lit": (140, 160, 122),
    "rock": (176, 172, 162),
    "rock_lit": (206, 202, 192),
    "grass": (150, 152, 116),
}

INK = (14, 18, 24)


# ---------------------------------------------------------------- 通用笔刷
def canvas(pal, top=None, bot=None, bands=12):
    img, d = A.new_canvas(W, H, pal["sky_bot"])
    A.vgrad(d, 0, W, 0, H, top or pal["sky_top"], bot or pal["sky_bot"], bands=bands)
    return img, d


def clouds(d, pal, spots, seed=1):
    for i, (cx, cy, w, h) in enumerate(spots):
        A.cloud(d, cx, cy, w, h, pal.get("cloud", (238, 246, 250)), pal.get("cloud_shade", (196, 216, 228)), seed=seed + i)


def sun(d, x, y, r, pal, halo=True):
    if halo:
        d.ellipse([x - r * 2, y - r * 2, x + r * 2, y + r * 2], fill=A.mix(pal["sky_bot"], pal["sun"], 0.35))
    d.ellipse([x - r, y - r, x + r, y + r], fill=pal["sun"])
    d.ellipse([x - r * 0.6, y - r * 0.6, x + r * 0.6, y + r * 0.6], fill=pal.get("sun_core", pal["sun"]))


def moon(d, x, y, r, pal):
    d.ellipse([x - r * 3, y - r * 3, x + r * 3, y + r * 3], fill=(24, 32, 52))
    d.ellipse([x - r, y - r, x + r, y + r], fill=pal.get("moon", (240, 238, 208)))
    d.ellipse([x - r * 0.2, y - r * 0.1, x + r * 0.6, y + r * 0.7], fill=pal.get("moon_shade", (206, 206, 176)))


def sea(d, pal, y0, y1):
    A.vgrad(d, 0, W, y0, y1, pal["sea_far"], pal["sea_near"], bands=6)
    A.sea_band(d, y0, y1, pal, streaks=14, seed=7)


def island(d, pal, y, x0=0, x1=W, height=26):
    """远处小岛的剪影"""
    points = [(x0, y)]
    steps = 7
    for i in range(steps + 1):
        x = x0 + (x1 - x0) * i / steps
        points.append((x, y - height * (0.35 + 0.65 * abs((i % 3) - 1) / 1.0) * random.Random(i).uniform(0.6, 1.0)))
    points.append((x1, y))
    d.polygon(points, fill=pal.get("jungle_far", (58, 92, 76)))


def beach(d, pal, y0):
    A.vgrad(d, 0, W, y0, H, pal["sand_far"], pal["sand"], bands=6)
    A.noise(d, (0, y0, W, H), (pal["sand_shade"], pal["sand_far"]), density=0.05, seed=9)


def figure(d, x, ground, h, color=INK, hat=False):
    A._figure(d, x, ground, h, color, hat=hat)


def palm(d, x, base, h, pal, lean=4, bend=0):
    A.palm(d, x, base, h, pal, lean=lean, bend_top=bend)


def rain(d, pal, count=90, seed=3, slant=6, color=None):
    rnd = random.Random(seed)
    c = color or pal.get("foam", (200, 214, 224))
    for _ in range(count):
        x = rnd.randrange(-10, W + 10)
        y = rnd.randrange(0, H)
        length = rnd.randrange(6, 16)
        d.line([(x, y), (x - slant, y + length)], fill=c, width=1)


def lightning(d, x, y0, y1, color=(255, 250, 210), seed=5):
    rnd = random.Random(seed)
    points = [(x, y0)]
    steps = 6
    for i in range(1, steps + 1):
        points.append((x + rnd.randrange(-7, 8), y0 + (y1 - y0) * i / steps))
    d.line(points, fill=color, width=2)
    # 分叉
    bx, by = points[3]
    d.line([(bx, by), (bx + rnd.randrange(8, 18), by + rnd.randrange(10, 22))], fill=color, width=1)


def beam(d, x, y, length, color=(255, 246, 196), spread=26, alpha=64):
    """探照灯 / 镜面反光：半透明光锥，往左上打"""
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.polygon([(x, y), (x - length, y - spread), (x - length, y + spread // 2)], fill=(*color, alpha))
    od.polygon([(x, y), (x - length * 0.8, y - spread * 0.6), (x - length * 0.8, y + spread * 0.12)], fill=(*color, alpha))
    return overlay


def ship(d, x, y, scale=1.0, color=(38, 46, 56), wake=False, pal=None):
    """远处的船：船体 + 上层建筑 + 桅杆"""
    s = scale
    d.polygon([(x - 26 * s, y), (x + 26 * s, y), (x + 20 * s, y + 7 * s), (x - 20 * s, y + 7 * s)], fill=color)
    d.rectangle([x - 12 * s, y - 10 * s, x + 10 * s, y], fill=color)
    d.rectangle([x - 4 * s, y - 16 * s, x + 3 * s, y - 10 * s], fill=color)
    d.line([(x + 14 * s, y - 2 * s), (x + 14 * s, y - 18 * s)], fill=color, width=1)
    if wake and pal:
        for i in range(4):
            d.line([(x - 26 * s - i * 8, y + 6 * s + i), (x - 14 * s - i * 6, y + 5 * s + i)], fill=pal["foam"], width=1)


def wreck(d, x, y, color=(86, 62, 44)):
    """沙滩上的破船"""
    d.polygon([(x - 30, y), (x + 22, y - 4), (x + 30, y + 6), (x - 24, y + 10)], fill=color)
    d.polygon([(x - 24, y), (x + 16, y - 3), (x + 12, y + 2), (x - 20, y + 4)], fill=A.shade(color, 0.25))
    d.line([(x + 4, y - 4), (x + 4, y - 24)], fill=color, width=2)


def raft(d, x, y, w=42, pal=None, broken=False, logs=3):
    pal = pal or A.DAY
    dark = (74, 54, 38)
    light = (120, 90, 60)
    step = w / logs
    for i in range(logs):
        if broken and i == logs - 1:
            continue
        ly = y + i * 2
        d.rectangle([x - w / 2, ly, x + w / 2 - (6 if broken else 0), ly + 3], fill=dark)
        d.rectangle([x - w / 2, ly, x + w / 2 - (6 if broken else 0), ly + 1], fill=light)
    # 绑绳
    for i in (-1, 1):
        d.line([(x + i * w * 0.28, y - 2), (x + i * w * 0.28, y + logs * 2 + 2)], fill=(196, 168, 120), width=1)
    d.line([(x - w / 2, y - 2), (x + w / 2, y - 2)], fill=light, width=1)


def mirror_rig(d, x, y, s=1.0, pal=None, leaning=0, broken=False, beam_on=False):
    """信号装置：三脚架 + 反光镜（leaning 为倾斜角度）"""
    pal = pal or A.DAY
    wood = (96, 74, 54)
    top_x = x + leaning
    for dx in (-10 * s, 10 * s, 0):
        d.line([(x + dx, y), (top_x, y - 26 * s)], fill=wood, width=2)
    d.line([(x - 6 * s, y - 8 * s), (x + 6 * s, y - 8 * s)], fill=wood, width=1)
    # 镜面
    mx, my = top_x, y - 30 * s
    d.polygon([(mx - 9 * s, my - 7 * s), (mx + 9 * s, my - 9 * s), (mx + 8 * s, my + 7 * s), (mx - 8 * s, my + 5 * s)], fill=(212, 226, 230))
    if broken:
        d.polygon([(mx - 3 * s, my - 7 * s), (mx + 2 * s, my - 9 * s), (mx - 1 * s, my + 6 * s)], fill=(60, 70, 80))
        d.line([(mx - 8 * s, my - 2 * s), (mx + 7 * s, my + 3 * s)], fill=(40, 48, 56), width=1)
    return (mx, my) if beam_on else None


def fire(d, x, y, s=1.0, pal=None, low=False):
    pal = pal or A.NIGHT
    core = pal.get("fire_core", (255, 226, 140))
    flame = pal.get("fire", (255, 168, 72))
    height = (5 if low else 14) * s
    d.polygon([(x - 7 * s, y), (x, y - height), (x + 7 * s, y)], fill=flame)
    d.polygon([(x - 4 * s, y), (x, y - height * 0.65), (x + 4 * s, y)], fill=core)
    d.rectangle([x - 12 * s, y, x + 12 * s, y + 3], fill=(58, 42, 32))
    # 火星
    rnd = random.Random(4)
    for _ in range(5 if not low else 2):
        d.point((x + rnd.randrange(-8, 8), y - height - rnd.randrange(2, 12)), fill=core)


def shelter(d, x, y, s=1.0, pal=None):
    pal = pal or A.DAY
    thatch = pal.get("trunk_lit", (122, 90, 62))
    d.polygon([(x - 30 * s, y), (x, y - 30 * s), (x + 30 * s, y)], fill=A.shade(thatch, -0.35))
    d.polygon([(x - 24 * s, y - 4 * s), (x, y - 26 * s), (x + 24 * s, y - 4 * s)], fill=thatch)
    d.line([(x - 14 * s, y), (x - 14 * s, y - 12 * s)], fill=(70, 52, 38), width=2)
    d.line([(x + 14 * s, y), (x + 14 * s, y - 12 * s)], fill=(70, 52, 38), width=2)


def crate(d, x, y, s=1.0, pal=None, open_box=False):
    wood = (150, 112, 70)
    d.rectangle([x - 14 * s, y - 16 * s, x + 14 * s, y], fill=wood)
    d.rectangle([x - 14 * s, y - 16 * s, x + 14 * s, y - 13 * s], fill=A.shade(wood, 0.22))
    d.line([(x - 14 * s, y - 16 * s), (x + 14 * s, y)], fill=A.shade(wood, -0.3), width=1)
    if open_box:
        d.rectangle([x - 12 * s, y - 15 * s, x + 12 * s, y - 12 * s], fill=(40, 34, 30))


def canteen(d, x, y, s=1.0, tipped=False):
    body = (86, 96, 100)
    if tipped:
        d.ellipse([x - 9 * s, y - 5 * s, x + 9 * s, y + 3 * s], fill=body)
        d.rectangle([x + 7 * s, y - 4 * s, x + 12 * s, y - 1 * s], fill=(60, 68, 72))
    else:
        d.rectangle([x - 6 * s, y - 14 * s, x + 6 * s, y], fill=body)
        d.rectangle([x - 2 * s, y - 18 * s, x + 2 * s, y - 14 * s], fill=(60, 68, 72))


def stones(d, base_y, xs, pal):
    for i, x in enumerate(xs):
        r = 5 + (i % 2)
        d.ellipse([x - r, base_y - r, x + r, base_y + r], fill=pal["rock"])
        d.ellipse([x - r + 1, base_y - r + 1, x + r - 3, base_y], fill=pal["rock_lit"])


def shards(d, base_y, xs, pal=None):
    for i, x in enumerate(xs):
        d.polygon([(x, base_y), (x + 6, base_y - 6 - (i % 3)), (x + 11, base_y)], fill=(206, 220, 226))
        d.line([(x + 2, base_y - 1), (x + 8, base_y - 3)], fill=(120, 140, 152), width=1)


def footprints(d, y, xs):
    for i, x in enumerate(xs):
        d.ellipse([x, y + (i % 2), x + 3, y + 2 + (i % 2)], fill=(150, 124, 92))


def smoke(d, x, y, s=1.0):
    for i in range(5):
        r = (4 + i * 3) * s
        cy = y - i * 9 * s
        cx = x + (i % 2) * 3 - 2
        d.ellipse([cx - r, cy - r * 0.7, cx + r, cy + r * 0.7], fill=(196, 200, 204))


def birds(d, spots, color=(40, 48, 58)):
    for x, y in spots:
        d.line([(x - 3, y), (x, y - 2)], fill=color, width=1)
        d.line([(x, y - 2), (x + 3, y)], fill=color, width=1)


def plants(d, y, xs, pal):
    for x in xs:
        d.line([(x, y), (x, y - 7)], fill=pal["grass"], width=1)
        d.line([(x, y - 4), (x - 3, y - 9)], fill=pal["grass"], width=1)
        d.line([(x, y - 5), (x + 3, y - 10)], fill=pal["grass"], width=1)


# ---------------------------------------------------------------- 版面
def stage(pal, horizon=126, sea_pad=26, sand=True, bands=12):
    """天空 / 海面 / 沙滩三段式版面：地平线压到 60% 左右，主体才有地方站"""
    img, d = canvas(pal, pal["sky_top"], pal["sky_bot"], bands=bands)
    A.vgrad(d, 0, W, horizon, horizon + sea_pad, pal["sea_far"], pal["sea_near"], bands=6)
    A.sea_band(d, horizon, horizon + sea_pad, pal, streaks=12, seed=5)
    if sand:
        beach(d, pal, horizon + sea_pad - 2)
    return img, d


def vignette(img, strength=44):
    mask = Image.radial_gradient("L").resize((W, H), Image.BILINEAR)
    dark = Image.new("RGB", (W, H), (5, 7, 10))
    return Image.composite(dark, img, mask.point(lambda v: int(v * strength / 255)))


def grain(img, density=0.012, seed=2):
    """纸面颗粒：只要极少量暗点，别把像素画糊成雪花"""
    img = img.copy()
    d = ImageDraw.Draw(img)
    A.noise(d, (0, 0, W, H), ((10, 12, 16), (28, 30, 34)), density=density, seed=seed)
    return img


def boat_small(d, x, y, s=1.0, color=INK):
    """侧视的小船（救生筏被浪推着走的那种）"""
    d.polygon([(x - 26 * s, y), (x + 26 * s, y), (x + 18 * s, y + 10 * s), (x - 18 * s, y + 10 * s)], fill=color)
    d.line([(x - 20 * s, y), (x + 20 * s, y)], fill=A.shade(color, 0.35), width=1)


def hull_big(d, x, y, s=1.0, color=(34, 38, 46)):
    """半沉的货轮：大块面，斜着扎进水里"""
    d.polygon([(x - 70 * s, y - 16 * s), (x + 50 * s, y - 34 * s), (x + 66 * s, y + 4 * s), (x - 52 * s, y + 22 * s)], fill=color)
    d.polygon([(x - 60 * s, y - 14 * s), (x + 44 * s, y - 30 * s), (x + 48 * s, y - 20 * s), (x - 56 * s, y - 4 * s)], fill=A.shade(color, 0.22))
    d.polygon([(x + 10 * s, y - 30 * s), (x + 26 * s, y - 52 * s), (x + 34 * s, y - 50 * s), (x + 22 * s, y - 26 * s)], fill=A.shade(color, 0.12))


# ---------------------------------------------------------------- 开场 6 格
def op_01():
    pal = A.STORM
    img, d = stage(pal, 118, 82, sand=False, bands=14)
    clouds(d, pal, [(60, 20, 120, 26), (210, 12, 140, 30), (300, 40, 90, 20)], seed=11)
    lightning(d, 132, 2, 96, seed=7)
    hull_big(d, 168, 140, s=1.15)
    # 前半截还在水面上，后半截已经没了
    d.polygon([(96, 150), (150, 138), (156, 152), (104, 164)], fill=(24, 28, 34))
    for i in range(7):
        d.line([(0 + i * 52, 168 + (i % 3) * 6), (34 + i * 52, 162 + (i % 3) * 6)], fill=pal["foam"], width=2)
    rain(d, pal, count=150, seed=3)
    return vignette(grain(img, 0.06, 4), 80)


def op_02():
    pal = A.STORM
    img, d = stage(pal, 108, 92, sand=False, bands=12)
    clouds(d, pal, [(80, 30, 130, 22), (250, 18, 110, 18)], seed=21)
    # 筏子 + 三个人（大一点，能看清是把人挤在一条筏上）
    raft(d, 156, 138, w=76, pal=pal, logs=3)
    figure(d, 128, 138, 40, INK, hat=True)
    figure(d, 152, 138, 44, INK)
    figure(d, 176, 138, 38, INK)
    d.rectangle([182, 118, 210, 138], fill=(150, 112, 70))
    for i in range(6):
        d.line([(10 + i * 50, 168 + (i % 2) * 10), (54 + i * 50, 160 + (i % 2) * 10)], fill=pal["foam"], width=2)
    rain(d, pal, count=90, seed=8)
    return vignette(grain(img, 0.06, 5), 76)


def op_03():
    pal = DUSK
    img, d = stage(pal, 120, 26)
    clouds(d, pal, [(60, 26, 100, 18), (250, 38, 86, 16)], seed=31)
    island(d, pal, 122, 0, 240, 26)
    # 冲上滩的筏子 + 三个人
    raft(d, 92, 178, w=82, pal=pal, logs=3)
    figure(d, 150, 192, 46, INK)
    figure(d, 178, 194, 50, INK)
    figure(d, 208, 192, 44, INK)
    palm(d, 288, 196, 104, pal, lean=7, bend=-5)
    return vignette(grain(img, 0.05, 6), 66)


def op_04():
    pal = DUSK
    img, d = stage(pal, 116, 24)
    clouds(d, pal, [(70, 24, 120, 20), (250, 44, 90, 16)], seed=41)
    # 大崖壁：整块压到画面右侧三分之一
    d.polygon([(150, 168), (196, 74), (226, 44), (252, 70), (286, 168)], fill=(70, 82, 86))
    d.polygon([(196, 74), (226, 44), (238, 66), (208, 96)], fill=(96, 108, 112))
    d.polygon([(150, 168), (196, 74), (204, 168)], fill=(56, 68, 72))
    for x, y in ((60, 176), (88, 182), (112, 178)):
        d.ellipse([x - 10, y - 6, x + 12, y + 5], fill=pal["sand_shade"])
    figure(d, 132, 190, 50, INK)
    return vignette(grain(img, 0.05, 7), 70)


def op_05():
    pal = DUSK
    img, d = canvas(pal, (44, 56, 82), (170, 148, 124), bands=10)
    # 两侧岩壁夹出来的缝，中间一汪水
    d.polygon([(0, 0), (96, 0), (118, 70), (86, 150), (0, 168)], fill=(70, 74, 80))
    d.polygon([(96, 0), (168, 0), (154, 62), (118, 70)], fill=(94, 98, 104))
    d.polygon([(W, 0), (232, 0), (244, 76), (W, 110)], fill=(62, 66, 74))
    d.ellipse([92, 124, 236, 180], fill=(50, 82, 88))
    d.ellipse([104, 130, 224, 172], fill=(76, 116, 120))
    d.ellipse([124, 138, 196, 160], fill=(112, 152, 152))
    figure(d, 96, 168, 44, INK)
    figure(d, 122, 176, 40, INK)
    return vignette(grain(img, 0.05, 8), 74)


def op_06():
    pal = A.NIGHT
    img, d = stage(pal, 116, 28)
    moon(d, 56, 30, 11, pal)
    for i in range(3):
        d.ellipse([120 + i * 34, 16 + (i % 2) * 8, 168 + i * 34, 34 + (i % 2) * 8], fill=(26, 32, 50))
    palm(d, 34, 194, 112, pal, lean=-7, bend=6)
    palm(d, 286, 196, 104, pal, lean=8, bend=-6)
    fire(d, 150, 186, s=1.7, pal=pal)
    figure(d, 104, 194, 46, (8, 10, 14))
    figure(d, 196, 194, 44, (8, 10, 14))
    figure(d, 226, 190, 40, (8, 10, 14))
    return vignette(grain(img, 0.06, 9), 78)


# ---------------------------------------------------------------- 好结局
def rescue_01():
    pal = DUSK
    img, d = stage(pal, 132, 22)
    clouds(d, pal, [(70, 22, 110, 18), (250, 40, 90, 16)], seed=61)
    d.polygon([(0, 152), (70, 152), (126, 116), (206, 122), (W, 146), (W, 152)], fill=(84, 92, 96))
    mirror_rig(d, 158, 124, s=1.9, pal=pal)
    sun(d, 268, 44, 12, pal)
    return vignette(grain(img, 0.05, 10), 62)


def rescue_02():
    pal = DUSK
    img, d = stage(pal, 120, 80, sand=False)
    tip = mirror_rig(d, 66, 176, s=1.7, pal=pal, beam_on=True)
    base = img.convert("RGBA")
    base.alpha_composite(beam(d, tip[0], tip[1], 230, spread=34, alpha=64))
    img = base.convert("RGB")
    d = ImageDraw.Draw(img)
    ship(d, 250, 128, scale=1.4, color=(38, 46, 56), wake=True, pal=pal)
    birds(d, [(160, 56), (174, 50), (188, 58)])
    return vignette(grain(img, 0.05, 11), 66)


def rescue_03():
    pal = DUSK
    img, d = stage(pal, 116, 26)
    island(d, pal, 120, 40, 280, 30)
    wreck(d, 52, 176, color=(96, 70, 48))
    for x, h in ((124, 52), (154, 56), (186, 50)):
        figure(d, x, 196, h, INK, hat=(x == 154))
    palm(d, 288, 196, 100, pal, lean=8, bend=-6)
    return vignette(grain(img, 0.05, 12), 64)


def rescue_04():
    pal = DUSK
    img, d = stage(pal, 108, 92, sand=False, bands=10)
    clouds(d, pal, [(80, 26, 120, 18), (250, 42, 96, 14)], seed=64)
    island(d, pal, 116, 96, 288, 26)
    # 前景：甲板栏杆压住画面下缘
    d.rectangle([0, 156, W, H], fill=(52, 50, 48))
    d.rectangle([0, 156, W, 162], fill=(96, 90, 82))
    for x in range(14, W, 34):
        d.rectangle([x, 130, x + 4, 158], fill=(84, 78, 70))
    d.rectangle([0, 128, W, 133], fill=(84, 78, 70))
    birds(d, [(70, 66), (84, 58)], color=(64, 74, 86))
    return vignette(grain(img, 0.05, 13), 68)


def raft_escape_01():
    pal = DUSK
    img, d = stage(pal, 104, 96, sand=False, bands=12)
    # 大浪压过来，筏子正冲上浪脊
    d.polygon([(0, 150), (60, 118), (128, 142), (196, 112), (W, 136), (W, H), (0, H)], fill=pal["sea_near"])
    d.polygon([(0, 150), (60, 118), (128, 142), (196, 112), (W, 136), (W, 150), (196, 126), (128, 156), (60, 132), (0, 164)], fill=pal["foam"])
    raft(d, 150, 138, w=66, pal=pal)
    figure(d, 128, 138, 42, INK)
    figure(d, 152, 138, 46, INK)
    figure(d, 176, 138, 40, INK)
    return vignette(grain(img, 0.05, 14), 66)


def raft_escape_02():
    pal = DUSK
    img, d = stage(pal, 112, 88, sand=False, bands=10)
    clouds(d, pal, [(80, 34, 96, 14)], seed=66)
    ship(d, 240, 104, scale=1.1, color=(42, 50, 58), wake=True, pal=pal)
    raft(d, 104, 158, w=60, pal=pal)
    figure(d, 86, 158, 40, INK)
    figure(d, 110, 158, 42, INK)
    d.line([(86, 140), (80, 118)], fill=INK, width=3)
    d.line([(110, 140), (118, 114)], fill=INK, width=3)
    return vignette(grain(img, 0.05, 15), 64)


def raft_escape_03():
    pal = DUSK
    img, d = stage(pal, 110, 90, sand=False, bands=10)
    # 船体占掉左半屏
    d.rectangle([0, 28, 138, H], fill=(46, 52, 60))
    d.rectangle([0, 28, 138, 54], fill=(72, 80, 88))
    for y in range(74, H - 16, 24):
        d.line([(92, y), (92, y + 16)], fill=(156, 146, 126), width=2)
        d.line([(84, y + 16), (100, y + 16)], fill=(156, 146, 126), width=2)
    raft(d, 196, 162, w=56, pal=pal, logs=2)
    figure(d, 182, 162, 44, INK)
    figure(d, 200, 162, 40, INK)
    return vignette(grain(img, 0.05, 16), 70)


def raft_escape_04():
    pal = DUSK
    img, d = stage(pal, 106, 94, sand=False, bands=10)
    ship(d, 276, 96, scale=0.7, color=(92, 100, 108))
    # 只剩骨架：横木还在，绑绳全松了
    for i in range(3):
        d.rectangle([34 + i * 3, 146 + i * 9, 186 - i * 9, 150 + i * 9], fill=(72, 52, 38))
    for x, y in ((58, 146), (120, 152), (170, 158)):
        d.line([(x, y - 14), (x - 6, y + 16)], fill=(196, 168, 120), width=1)
        d.line([(x + 4, y + 2), (x + 16, y + 18)], fill=(196, 168, 120), width=1)
    return vignette(grain(img, 0.05, 17), 68)


# ---------------------------------------------------------------- 遗憾结局
def signal_lost_01():
    pal = A.STORM
    img, d = stage(pal, 126, 74, sand=True)
    clouds(d, pal, [(90, 26, 130, 24), (250, 14, 100, 20)], seed=71)
    d.polygon([(0, 168), (80, 168), (124, 132), (208, 138), (W, 162), (W, 168)], fill=(52, 56, 62))
    mirror_rig(d, 148, 140, s=1.9, pal=pal, leaning=12, broken=True)
    rain(d, pal, count=110, seed=21)
    return vignette(grain(img, 0.06, 18), 78)


def signal_lost_02():
    pal = A.STORM
    img, d = stage(pal, 112, 88, sand=False, bands=14)
    clouds(d, pal, [(70, 14, 150, 28), (270, 26, 110, 22)], seed=72)
    lightning(d, 84, 0, 92, seed=9)
    # 装置被掀翻在半空：木架 + 碎镜
    d.polygon([(150, 70), (176, 56), (204, 96), (176, 108)], fill=(124, 98, 70))
    d.line([(150, 70), (188, 118)], fill=(124, 98, 70), width=3)
    d.line([(204, 96), (232, 128)], fill=(124, 98, 70), width=3)
    d.polygon([(150, 48), (176, 40), (186, 62), (156, 68)], fill=(210, 224, 228))
    d.polygon([(150, 48), (176, 40), (162, 56)], fill=(90, 104, 116))
    shards(d, 150, [96, 118, 140], pal)
    rain(d, pal, count=150, seed=22)
    return vignette(grain(img, 0.07, 19), 84)


def signal_lost_03():
    pal = A.STORM
    img, d = stage(pal, 132, 20)
    clouds(d, pal, [(70, 30, 120, 18)], seed=73)
    d.polygon([(0, 160), (90, 156), (150, 128), (W, 150), (W, 160)], fill=(48, 52, 58))
    shards(d, 182, [92, 118, 146, 176, 204], pal)
    figure(d, 120, 194, 48, INK)
    figure(d, 172, 196, 46, INK)
    return vignette(grain(img, 0.06, 20), 74)


def raft_lost_01():
    pal = DUSK
    img, d = stage(pal, 110, 90, sand=False, bands=10)
    raft(d, 158, 146, w=76, pal=pal, logs=3)
    d.line([(138, 146), (124, 126)], fill=(196, 168, 120), width=2)
    d.line([(188, 152), (206, 134)], fill=(196, 168, 120), width=2)
    figure(d, 138, 146, 44, INK)
    figure(d, 164, 146, 46, INK)
    figure(d, 188, 146, 42, INK)
    d.line([(96, 160), (140, 182)], fill=pal["foam"], width=2)
    d.line([(200, 158), (240, 178)], fill=pal["foam"], width=2)
    return vignette(grain(img, 0.05, 21), 66)


def raft_lost_02():
    pal = A.STORM
    img, d = stage(pal, 100, 100, sand=False, bands=12)
    clouds(d, pal, [(80, 20, 130, 22)], seed=74)
    for x, y, w in ((44, 140, 62), (140, 164, 52), (214, 130, 70), (96, 182, 44)):
        d.rectangle([x, y, x + w, y + 5], fill=(70, 50, 36))
        d.rectangle([x, y, x + w, y + 2], fill=(112, 84, 58))
    d.line([(150, 178), (144, 140)], fill=(196, 168, 120), width=2)
    d.line([(120, 150), (110, 128)], fill=(196, 168, 120), width=2)
    rain(d, pal, count=90, seed=23)
    return vignette(grain(img, 0.06, 22), 78)


def raft_lost_03():
    pal = A.NIGHT
    img, d = stage(pal, 104, 96, sand=False, bands=14)
    moon(d, 246, 30, 10, pal)
    d.rectangle([86, 148, 220, 155], fill=(60, 44, 32))
    figure(d, 152, 148, 46, (6, 8, 12))
    d.line([(140, 130), (126, 148)], fill=(6, 8, 12), width=3)
    d.line([(164, 130), (178, 148)], fill=(6, 8, 12), width=3)
    for i in range(4):
        d.line([(20 + i * 60, 172 + (i % 2) * 8), (58 + i * 60, 166 + (i % 2) * 8)], fill=(56, 74, 94), width=2)
    return vignette(grain(img, 0.06, 23), 80)


def raft_lost_04():
    pal = DUSK
    img, d = stage(pal, 118, 24)
    for x in (108, 152, 196):
        d.ellipse([x - 20, 180, x + 8, 192], fill=INK)
        d.ellipse([x - 26, 182, x - 12, 190], fill=INK)
    d.rectangle([80, 190, 118, 194], fill=(58, 46, 38))
    d.rectangle([210, 186, 244, 190], fill=(58, 46, 38))
    palm(d, 36, 192, 96, pal, lean=-6, bend=5)
    return vignette(grain(img, 0.05, 24), 70)


def split_01():
    pal = DUSK
    img, d = stage(pal, 120, 24)
    shelter(d, 196, 178, s=1.7, pal=pal)
    fire(d, 150, 186, s=0.8, pal=pal, low=True)
    # 背着包走的人
    figure(d, 74, 192, 50, INK)
    d.rectangle([62, 160, 74, 172], fill=(120, 96, 64))
    footprints(d, 190, [92, 104, 118, 132])
    palm(d, 292, 196, 96, pal, lean=8, bend=-6)
    return vignette(grain(img, 0.05, 25), 68)


def split_02():
    pal = DUSK
    img, d = canvas(pal, (44, 56, 78), (150, 144, 130), bands=10)
    # 雨林像一堵墙
    d.polygon([(0, 0), (W, 0), (W, 156), (0, 168)], fill=(26, 40, 38))
    for x in range(-6, W, 22):
        d.rectangle([x, 18, x + 9, 168], fill=(18, 28, 28))
        d.ellipse([x - 8, 8, x + 18, 44], fill=(22, 36, 34))
    for x in range(6, W, 26):
        d.ellipse([x, 34, x + 22, 62], fill=(30, 46, 40))
    beach(d, pal, 160)
    footprints(d, 186, [56, 70, 84, 100, 116, 132, 150])
    return vignette(grain(img, 0.06, 26), 74)


def split_03():
    pal = DUSK
    img, d = stage(pal, 118, 24)
    shelter(d, 150, 180, s=1.9, pal=pal)
    figure(d, 100, 194, 50, INK)
    figure(d, 184, 194, 48, INK)
    # 空出来的那个位置：一只倒下的碗
    d.ellipse([136, 188, 152, 194], fill=(120, 106, 82))
    palm(d, 56, 194, 92, pal, lean=-7, bend=5)
    palm(d, 286, 196, 96, pal, lean=8, bend=-6)
    return vignette(grain(img, 0.05, 27), 68)


# ---------------------------------------------------------------- 坏结局
def dehydration_01():
    pal = NOON
    img, d = stage(pal, 120, 26)
    sun(d, 244, 38, 15, pal)
    for i in range(4):
        d.ellipse([40 + i * 56, 34 + (i % 2) * 10, 74 + i * 56, 44 + (i % 2) * 10], fill=(246, 244, 232))
    # 晒裂的沙地
    for i in range(6):
        x = 10 + i * 52
        d.line([(x, 156), (x + 12, 172), (x + 4, 190)], fill=pal["sand_shade"], width=1)
    figure(d, 158, 194, 56, (46, 48, 52))
    d.line([(158, 168), (146, 194)], fill=(46, 48, 52), width=3)
    d.line([(158, 168), (172, 192)], fill=(46, 48, 52), width=3)
    return vignette(grain(img, 0.05, 28), 62)


def dehydration_02():
    pal = NOON
    img, d = canvas(pal, (200, 214, 216), (238, 224, 194), bands=8)
    beach(d, pal, 96)
    # 特写：空箱子 + 倒下的水壶
    crate(d, 128, 176, s=2.6, pal=pal, open_box=True)
    canteen(d, 196, 182, s=2.2, tipped=True)
    rnd = random.Random(6)
    for _ in range(40):
        d.point((90 + rnd.randrange(0, 150), 184 + rnd.randrange(0, 14)), fill=(176, 146, 100))
    return vignette(grain(img, 0.05, 29), 58)


def dehydration_03():
    pal = A.STORM
    img, d = stage(pal, 88, 70, sand=True, bands=12)
    clouds(d, pal, [(180, 12, 160, 24)], seed=75)
    lightning(d, 226, 0, 66, seed=11)
    # 前景：龟裂的地
    d.polygon([(0, 158), (W, 150), (W, H), (0, H)], fill=(52, 46, 40))
    for i in range(8):
        x = 8 + i * 42
        d.line([(x, 160), (x + 10, 176), (x + 2, 196)], fill=(30, 26, 24), width=1)
    rain(d, pal, count=70, seed=24)
    return vignette(grain(img, 0.07, 30), 82)


def starvation_01():
    pal = A.NIGHT
    img, d = stage(pal, 118, 26)
    moon(d, 54, 28, 9, pal)
    fire(d, 150, 186, s=1.1, pal=pal, low=True)
    figure(d, 100, 194, 48, (6, 8, 12))
    figure(d, 200, 194, 46, (6, 8, 12))
    figure(d, 226, 190, 42, (6, 8, 12))
    return vignette(grain(img, 0.06, 31), 82)


def starvation_02():
    pal = A.NIGHT
    img, d = canvas(pal, (18, 18, 30), (60, 48, 44), bands=10)
    # 特写：铺在地上的一块布，三份碎饼干
    d.ellipse([30, 96, 292, 210], fill=(52, 48, 44))
    d.ellipse([44, 106, 278, 198], fill=(70, 62, 54))
    for x in (92, 152, 212):
        d.rectangle([x, 146, x + 40, 156], fill=(176, 146, 100))
        d.rectangle([x, 146, x + 40, 149], fill=(208, 178, 130))
    # 三只手从画面外伸进来
    for x, side in ((66, -1), (176, 0), (256, 1)):
        d.polygon([(x, 186), (x + side * 26, 196), (x + side * 34, 178), (x + side * 8, 170)], fill=(38, 30, 28))
    fire(d, 24, 190, s=0.6, pal=pal, low=True)
    return vignette(grain(img, 0.06, 32), 80)


def starvation_03():
    pal = A.STORM
    img, d = stage(pal, 126, 24)
    # 冷掉的灰烬
    d.ellipse([104, 172, 196, 194], fill=(62, 60, 58))
    for x in (116, 136, 158, 178):
        d.rectangle([x, 174, x + 14, 178], fill=(40, 40, 40))
    d.ellipse([88, 160, 108, 176], fill=(54, 52, 50))
    shelter(d, 248, 176, s=1.5, pal=pal)
    return vignette(grain(img, 0.06, 33), 80)


def injury_death_01():
    pal = A.NIGHT
    img, d = canvas(pal, (26, 20, 22), (86, 60, 56), bands=10)
    # 手臂斜着穿过画面
    d.polygon([(0, 118), (W, 76), (W, 138), (0, 186)], fill=(150, 110, 86))
    d.polygon([(0, 118), (W, 76), (W, 96), (0, 142)], fill=(178, 134, 104))
    # 发黑的伤口
    d.ellipse([118, 108, 214, 152], fill=(56, 34, 40))
    d.ellipse([132, 114, 200, 146], fill=(88, 40, 46))
    d.ellipse([150, 122, 184, 138], fill=(38, 22, 26))
    d.line([(130, 120), (150, 132)], fill=(120, 48, 54), width=2)
    d.line([(186, 116), (204, 130)], fill=(120, 48, 54), width=2)
    # 湿透的绷带
    d.polygon([(88, 92), (232, 62), (244, 96), (96, 126)], fill=(206, 196, 176))
    d.line([(110, 96), (100, 124)], fill=(150, 132, 108), width=2)
    d.line([(150, 90), (142, 118)], fill=(150, 132, 108), width=2)
    return vignette(grain(img, 0.06, 34), 76)


def injury_death_02():
    pal = A.NIGHT
    img, d = canvas(pal, (20, 18, 26), (70, 52, 48), bands=10)
    # 棚屋内部：顶上压下来的草顶
    d.polygon([(0, 0), (W, 0), (W, 40), (0, 26)], fill=(42, 32, 28))
    d.polygon([(0, 26), (W, 40), (W, 56), (0, 44)], fill=(58, 44, 34))
    d.rectangle([0, 150, W, 200], fill=(48, 40, 36))
    # 灯 + 两个人
    fire(d, 150, 158, s=1.0, pal=pal)
    d.ellipse([78, 128, 128, 158], fill=INK)
    d.polygon([(78, 156), (128, 156), (134, 176), (72, 176)], fill=INK)
    d.ellipse([176, 128, 226, 158], fill=INK)
    d.polygon([(176, 156), (226, 156), (232, 176), (170, 176)], fill=INK)
    # 握在一起的手
    d.line([(120, 168), (186, 168)], fill=(176, 140, 110), width=4)
    return vignette(grain(img, 0.06, 35), 80)


def injury_death_03():
    pal = DUSK
    img, d = stage(pal, 120, 24)
    # 躺着的人
    d.ellipse([104, 180, 142, 194], fill=INK)
    d.polygon([(104, 186), (60, 192), (72, 196), (108, 192)], fill=INK)
    # 坐着的两个人
    d.ellipse([190, 166, 206, 180], fill=INK)
    d.polygon([(190, 180), (206, 180), (210, 196), (186, 196)], fill=INK)
    d.ellipse([224, 168, 240, 182], fill=INK)
    d.polygon([(224, 182), (240, 182), (244, 196), (220, 196)], fill=INK)
    d.line([(40, 160), (170, 166)], fill=pal["sand_shade"], width=1)
    return vignette(grain(img, 0.05, 36), 72)


def all_dead_01():
    pal = DUSK
    img, d = stage(pal, 118, 26)
    # 面朝海停下来的人：跪倒的剪影
    d.ellipse([140, 158, 164, 178], fill=INK)
    d.polygon([(140, 176), (164, 176), (176, 196), (128, 196)], fill=INK)
    d.line([(150, 178), (132, 192)], fill=INK, width=4)
    d.line([(160, 178), (178, 190)], fill=INK, width=4)
    palm(d, 40, 194, 94, pal, lean=-6, bend=5)
    palm(d, 292, 196, 98, pal, lean=8, bend=-6)
    return vignette(grain(img, 0.05, 37), 74)


def all_dead_02():
    pal = DUSK
    img, d = stage(pal, 124, 24)
    shelter(d, 96, 180, s=1.7, pal=pal)
    raft(d, 226, 184, w=70, pal=pal)
    d.ellipse([168, 182, 192, 192], fill=(76, 72, 68))
    d.line([(150, 180), (176, 164)], fill=(76, 56, 40), width=3)
    # 空掉的火堆与倒下的架子
    d.line([(206, 176), (222, 160)], fill=(76, 56, 40), width=2)
    return vignette(grain(img, 0.05, 38), 76)


def all_dead_03():
    pal = DUSK
    img, d = stage(pal, 128, 22)
    stones(d, 178, [86, 102, 118], pal)
    stones(d, 184, [146, 162, 178], pal)
    stones(d, 178, [206, 222, 238], pal)
    # 中间一道用碎镜拼的、再也不会亮的光
    shards(d, 168, [104, 128, 152, 176, 200], pal)
    palm(d, 296, 196, 90, pal, lean=8, bend=-6)
    return vignette(grain(img, 0.05, 39), 72)


# ---------------------------------------------------------------- 隐藏结局
def island_forever_01():
    pal = DUSK
    img, d = stage(pal, 120, 26)
    sun(d, 96, 106, 14, pal)
    # 北边的风暴擦着海平线过去
    d.polygon([(186, 0), (W, 0), (W, 64), (196, 52)], fill=(50, 56, 72))
    for i in range(4):
        d.polygon([(188 + i * 36, 0), (214 + i * 36, 0), (206 + i * 36, 44), (180 + i * 36, 38)], fill=(62, 68, 84))
    d.polygon([(186, 52), (W, 64), (W, 52), (188, 42)], fill=(86, 92, 104))
    island(d, pal, 124, 0, 176, 24)
    palm(d, 44, 194, 98, pal, lean=-7, bend=5)
    figure(d, 128, 194, 46, INK)
    return vignette(grain(img, 0.05, 40), 66)


def island_forever_02():
    pal = DUSK
    img, d = stage(pal, 122, 24)
    # 扣在沙里的镜面
    d.polygon([(58, 178), (132, 168), (146, 190), (70, 198)], fill=(176, 194, 200))
    d.polygon([(68, 178), (124, 170), (130, 182), (76, 190)], fill=(214, 230, 232))
    # 拆开的筏子：木头码成柱子和一张长桌
    for i in range(4):
        d.rectangle([158 + i * 2, 168 - i * 6, 268 - i * 8, 173 - i * 6], fill=(74, 54, 38))
    d.rectangle([166, 188, 262, 194], fill=(120, 90, 62))
    figure(d, 290, 194, 46, INK)
    return vignette(grain(img, 0.05, 41), 68)


def island_forever_03():
    pal = DUSK
    img, d = stage(pal, 118, 24)
    # 泉眼
    d.ellipse([84, 132, 232, 182], fill=(52, 84, 90))
    d.ellipse([96, 138, 220, 174], fill=(76, 118, 120))
    d.ellipse([116, 146, 186, 164], fill=(110, 150, 150))
    figure(d, 64, 194, 48, INK)
    figure(d, 250, 194, 46, INK)
    for x in (108, 134, 160, 186):
        plants(d, 190, [x], pal)
    # 翻开的土
    d.rectangle([100, 182, 196, 192], fill=(126, 96, 66))
    return vignette(grain(img, 0.05, 42), 66)


def island_forever_04():
    pal = DUSK
    img, d = stage(pal, 120, 26)
    shelter(d, 92, 178, s=1.6, pal=pal)
    smoke(d, 92, 146, s=1.2)
    ship(d, 272, 116, scale=0.55, color=(74, 82, 92))
    for x, h in ((146, 48), (176, 52), (206, 46)):
        figure(d, x, 194, h, INK)
    palm(d, 30, 194, 90, pal, lean=-6, bend=5)
    return vignette(grain(img, 0.05, 43), 66)


SCENES = {
    "op-01": op_01,
    "op-02": op_02,
    "op-03": op_03,
    "op-04": op_04,
    "op-05": op_05,
    "op-06": op_06,
    "rescue-01": rescue_01,
    "rescue-02": rescue_02,
    "rescue-03": rescue_03,
    "rescue-04": rescue_04,
    "raft_escape-01": raft_escape_01,
    "raft_escape-02": raft_escape_02,
    "raft_escape-03": raft_escape_03,
    "raft_escape-04": raft_escape_04,
    "signal_lost-01": signal_lost_01,
    "signal_lost-02": signal_lost_02,
    "signal_lost-03": signal_lost_03,
    "raft_lost-01": raft_lost_01,
    "raft_lost-02": raft_lost_02,
    "raft_lost-03": raft_lost_03,
    "raft_lost-04": raft_lost_04,
    "split-01": split_01,
    "split-02": split_02,
    "split-03": split_03,
    "dehydration-01": dehydration_01,
    "dehydration-02": dehydration_02,
    "dehydration-03": dehydration_03,
    "starvation-01": starvation_01,
    "starvation-02": starvation_02,
    "starvation-03": starvation_03,
    "injury_death-01": injury_death_01,
    "injury_death-02": injury_death_02,
    "injury_death-03": injury_death_03,
    "all_dead-01": all_dead_01,
    "all_dead-02": all_dead_02,
    "all_dead-03": all_dead_03,
    "island_forever-01": island_forever_01,
    "island_forever-02": island_forever_02,
    "island_forever-03": island_forever_03,
    "island_forever-04": island_forever_04,
}


def main():
    force = "--force" in sys.argv
    os.makedirs(OUT_PNG, exist_ok=True)
    for name, fn in SCENES.items():
        path = os.path.join(OUT_PNG, f"{name}.png")
        if os.path.exists(path) and not force:
            continue
        img = fn().convert("RGB")
        # 只存 320×200 的源图（一张几十 KB），放大交给 build-images 用最近邻做
        img.save(path)
        print(f"  write {os.path.relpath(path, A.ROOT)}")
    print(f"完成：{len(SCENES)} 格")


if __name__ == "__main__":
    main()
