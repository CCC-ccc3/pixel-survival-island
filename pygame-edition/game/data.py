"""剧本数据：每日行动、事件池、结局、角色。

数值与文案和网页版 `src/game/data/*.ts` 一一对应，改动前先看 spec.md。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, Dict, List, Optional

from .rng import Rng
from .state import GameState, SCORE, inflict_injury, treat_injury

# ---------------------------------------------------------------- 角色
CHARACTERS = {
    "naiva": {"name": "奶娃", "color": (242, 196, 92), "desc": "队长 / 玩家"},
    "naifen": {"name": "奶粉", "color": (236, 140, 178), "desc": "动手能力强、胆子不大"},
    "nacha": {"name": "奶察", "color": (110, 158, 220), "desc": "懂包扎、抗压差"},
}

ROUTE_LABEL = {"signal": "求救信号线", "raft": "自制木筏线"}


# ---------------------------------------------------------------- 结构体
@dataclass
class EventResult:
    text: str
    notes: List[str] = field(default_factory=list)
    good: bool = False
    illust: str = ""


@dataclass
class Outcome:
    title: str
    paragraphs: List[str]
    tone: str = "neutral"          # good / bad / neutral
    notes: List[str] = field(default_factory=list)
    ending: Optional[str] = None
    illust: str = "arrival"


@dataclass
class ActionCtx:
    rng: Rng
    exhausted: bool
    draw_common: Callable[[float], Optional[EventResult]]


@dataclass
class Action:
    id: str
    title: str
    subtitle: str
    cost_text: str
    stamina_cost: int
    illust: str
    resolve: Callable[[GameState, ActionCtx], Outcome]
    lock: Optional[Callable[[GameState], Optional[str]]] = None


@dataclass
class Event:
    id: str
    title: str
    weight: int
    illust: str
    run: Callable[[GameState, Rng], EventResult]


@dataclass
class DayMeta:
    day: int
    title: str
    subtitle: str
    intro: str
    route_intro: Dict[str, str] = field(default_factory=dict)


# ---------------------------------------------------------------- 每日文本
DAY_META: Dict[int, DayMeta] = {
    1: DayMeta(
        day=1,
        title="Day 1 · 漂流登岛",
        subtitle="摸索环境",
        intro=(
            "冰冷咸涩的海浪狠狠拍在礁石上，你们三个被海流冲到这座陌生孤岛的沙滩上。出海乘坐的小船已经碎成木片，"
            "大部分行李都被卷进深海，只剩下零星一点物资留在身边。\n\n"
            "远方海平面堆积着厚重乌黑的云层，一场猛烈的风暴正在靠近，没有人知道风暴会在哪一天彻底席卷这里。"
            "奶粉四处张望，指着后方的密林说里面应该能找到果子和木材；奶察蹲在不远处一处水潭边，眉头紧锁，"
            "提醒潭里的水浑浊不清，直接喝会有风险，他身上只找到了两卷不多的绷带。\n\n"
            "沙滩上只有零星海草和碎木头，风带着海水的咸味吹过来。今天你们得先想办法安顿下来。"
        ),
    ),
    2: DayMeta(
        day=2,
        title="Day 2 · 逐步熟悉",
        subtitle="寻找出路线索",
        intro=(
            "第二天的阳光短暂刺破云层，暂时驱散了乌云。奶粉一边打磨捡来的木枝，一边跟你商量，"
            "如果想要自己离开这座岛，需要大量木材和坚韧藤蔓来扎木筏。奶察爬到沙滩高处眺望，"
            "发现高地位置很适合放置反光的东西发送求救信号，但是现在缺少镜面一样可以反光的材料。\n\n"
            "两条逃生的道路，慢慢在你们面前显现出来。"
        ),
    ),
    3: DayMeta(
        day=3,
        title="Day 3 · 风起",
        subtitle="确定逃生主线",
        intro=(
            "海风明显变得狂躁，空气潮湿闷热，乌云压得更低。奶粉和奶察都看着你，现在必须定下接下来所有人努力的方向。\n\n"
            "两条路线只能选其一，选定之后后续白天选项与剧情文本会分开。"
        ),
    ),
    4: DayMeta(
        day=4,
        title="Day 4 · 风暴前夕",
        subtitle="最后的缓冲",
        intro="雷声断断续续从远方传过来，空气闷得让人喘不过气，风暴已经很近了。",
        route_intro={
            "signal": "求救反光装置已经架设在高地。但是狂风越来越强，大风很有可能吹歪、打碎镜面碎片。你们必须守住这个唯一向外传递消息的机会。",
            "raft": "木筏框架已经接近完工，但是海面风浪一天比一天凶险。越早出发，存活的概率越高；如果硬拖到第五天风暴登陆，海浪会直接撕碎还没完工的木筏。",
        },
    ),
    5: DayMeta(
        day=5,
        title="Day 5 · 风暴降临",
        subtitle="终局判定",
        intro=(
            "狂风呼啸，暴雨倾盆，乌云完全遮住天空，预想中的风暴准时席卷整座海岛！巨浪不停拍打沙滩，雨林里树枝被大风折断。"
            "所有计划，到了兑现结果的时候。"
        ),
    ),
}


def day_intro(state: GameState) -> str:
    meta = DAY_META.get(min(state.day, 5))
    if not meta:
        return ""
    if state.route and meta.route_intro.get(state.route):
        return meta.intro + "\n\n" + meta.route_intro[state.route]
    return meta.intro


# ---------------------------------------------------------------- 通用事件
def _evt_drift_box(state: GameState, rng: Rng) -> EventResult:
    loot = rng.pick(["bandage", "mirror", "food"])
    if loot == "bandage":
        state.bandage += 1
        return EventResult(
            "海上飘来一只密封的漂流箱，奶粉撬开箱盖，里面整整齐齐码着医疗包。奶察先警惕地检查了一遍，确认没有危险，才把绷带收好。",
            ["绷带 +1"], True, "crate",
        )
    if loot == "mirror":
        state.mirror += 1
        return EventResult(
            "漂流箱里塞着一块完整的化妆镜，边缘有点锈。奶察举起来对着太阳试了试，反光刺得人睁不开眼——这正是求救需要的东西。",
            ["镜面碎片 +1"], True, "crate",
        )
    state.food += 2
    return EventResult(
        "箱子里是几罐还没过期的罐头，奶粉高兴得差点叫出声。奶察把罐头一个个擦干净，仔细收进背包。",
        ["食物 +2"], True, "crate",
    )


def _evt_snake(state: GameState, rng: Rng) -> EventResult:
    notes = ["奶粉被草丛里的毒蛇咬伤小腿"]
    notes += inflict_injury(state)
    state.morale -= 12
    return EventResult(
        "草丛猛地一抖，一条青灰色的蛇窜了出来，奶粉躲闪不及，小腿被咬出两个血点。奶察吓得浑身发抖，手忙脚乱地翻找绷带，嘴里一直念着“不会有事吧”。",
        notes, False, "wound",
    )


def _evt_spring(state: GameState, rng: Rng) -> EventResult:
    state.water += 4
    state.morale += 5
    return EventResult(
        "奶察在岩缝里发现一处干净稳定的地下泉眼，水是凉的、清的，没有一点泥沙。所有人围着泉水喝了个够，紧绷了几天的神经第一次松开。",
        ["淡水 +4", "士气 +5"], True, "pool",
    )


def _evt_rotten_fruit(state: GameState, rng: Rng) -> EventResult:
    if state.food <= 1:
        state.food += 1
        state.stamina -= 3
        return EventResult(
            "采到的野果已经发软流汁，闻着就有股酸味。可你们实在太饿了，还是把能吃的部分咽了下去。没多久，所有人开始腹痛，弯着腰直不起身。",
            ["食物 +1", "体力 -3"], False, "forest",
        )
    return EventResult(
        "采到的野果已经腐烂变质，酸味隔着叶子都能闻到。你们商量了一下，还是把整捧果子埋进沙里——宁可饿一点，也不能全员倒下。",
        ["食物充足，选择丢弃"], False, "forest",
    )


def _evt_quarrel(state: GameState, rng: Rng) -> EventResult:
    if state.food > 1:
        state.food -= 1
        return EventResult(
            "奶粉想冒险出去多搜集些材料，奶察觉得太危险，坚决反对，两个人越吵越凶。你把最后一点干粮分成两份塞给他们，谁也没再说话。",
            ["食物 -1（安抚情绪）"], False, "rift",
        )
    state.morale -= 10
    return EventResult(
        "奶粉想冒险出去多搜集些材料，奶察觉得太危险，坚决反对。两个人从争执到互相指责，最后各自坐在沙滩两头，谁也不理谁。",
        ["士气 -10"], False, "rift",
    )


def _evt_birds(state: GameState, rng: Rng) -> EventResult:
    state.morale += 8
    return EventResult(
        "一群候鸟排成歪歪扭扭的队形从头顶飞过，翅膀在灰色的天幕上划出一串影子。奶察仰着头看了很久，眼里重新有了光：“它们能飞出去，我们也一定能。”",
        ["士气 +8"], True, "arrival",
    )


def _evt_flood(state: GameState, rng: Rng) -> EventResult:
    state.water -= 2
    return EventResult(
        "一场突如其来的大雨泼进营地，泥沙顺着雨水灌进储水容器，好不容易澄清的淡水全被搅浑。奶粉慌忙用棕榈叶去挡，可雨太大，什么也来不及。",
        ["淡水 -2"], False, "storm",
    )


def _evt_beast(state: GameState, rng: Rng) -> EventResult:
    if state.shelter:
        return EventResult(
            "夜里营地外围传来低沉的呼吸声，有东西在棚屋外来回踱步。厚实的棕榈叶挡住了视线，也挡住了它，折腾一阵后脚步声渐渐远去。",
            ["庇护棚挡住了野兽"], False, "beast",
        )
    notes = ["没有庇护棚，队伍被野兽所伤"]
    notes += inflict_injury(state)
    return EventResult(
        "夜里营地外围传来低沉的呼吸声，有东西在黑暗里来回踱步。你们缩在沙滩上，连呼吸都不敢用力，最终它还是冲了进来。",
        notes, False, "beast",
    )


COMMON_EVENTS = {
    "drift_box": Event("drift_box", "漂流箱", 12, "crate", _evt_drift_box),
    "snake": Event("snake", "毒蛇袭击", 8, "wound", _evt_snake),
    "spring": Event("spring", "淡水泉惊喜", 6, "pool", _evt_spring),
    "rotten_fruit": Event("rotten_fruit", "腐烂果实", 7, "forest", _evt_rotten_fruit),
    "quarrel": Event("quarrel", "争吵", 9, "rift", _evt_quarrel),
    "birds": Event("birds", "候鸟飞过", 6, "arrival", _evt_birds),
    "flood": Event("flood", "暴雨冲毁物资", 7, "storm", _evt_flood),
    "beast": Event("beast", "野兽徘徊", 8, "beast", _evt_beast),
}


# ---------------------------------------------------------------- 夜间事件
def _night_safe(state: GameState, rng: Rng) -> EventResult:
    text = (
        "夜里安安静静，只有海浪拍打岸边的声音。三个人挤在棚屋里，靠着厚实的棕榈叶好好睡了一觉，没有人做噩梦。"
        if state.shelter
        else "夜里安安静静，只有海浪拍打岸边的声音。你们裹着衣服靠在礁石背风处，睡得并不踏实，但总算没有意外发生。"
    )
    return EventResult(text, ["平安度过一夜"], True, "campfire")


def _night_beast_pass(state: GameState, rng: Rng) -> EventResult:
    if state.shelter:
        return EventResult(
            "有野兽在营地附近徘徊，脚步踩断枯枝的声音格外清楚。棚屋把它挡在了外面，它转了两圈就离开了。",
            ["庇护棚挡住了野兽"], False, "beast",
        )
    notes = ["没有棚屋，夜里被野兽所伤"]
    notes += inflict_injury(state)
    return EventResult(
        "有野兽在营地附近徘徊。你们没有可以躲的地方，只能背靠背举着火把硬撑。混乱中有人被利爪扫到，血很快渗了出来。",
        notes, False, "beast",
    )


def _night_beast_raid(state: GameState, rng: Rng) -> EventResult:
    if state.shelter:
        return EventResult(
            "野兽这次直接撞向营地，棚屋的木头被顶得吱吱作响。奶粉死死顶住门框，撑到它放弃。棚屋撑住了，但所有人都一夜没合眼。",
            ["庇护棚挡住了野兽袭击"], False, "beast",
        )
    notes = ["没有棚屋，野兽直接冲进营地"]
    notes += inflict_injury(state)
    state.morale -= 6
    return EventResult(
        "野兽直接冲进没有遮挡的营地，火把被撞翻在地。等它离开的时候，有人身上多了几道伤口，队伍里再没人敢睡。",
        notes, False, "beast",
    )


def _night_nacha_low(state: GameState, rng: Rng) -> EventResult:
    state.morale -= 8
    return EventResult(
        "夜里奶察悄悄凑到你身边，小声说他很害怕，不知道还能不能活着离开这里。他越想越慌，最后什么也没再说，只是沉默地蜷缩在角落。",
        ["士气 -8"], False, "rift",
    )


def _night_rain(state: GameState, rng: Rng) -> EventResult:
    state.water -= 2
    return EventResult(
        "半夜下起一阵急雨，雨水混着泥沙冲进储水容器，刚澄清的淡水全毁了。奶察蹲在容器边看了很久，一句话也没说。",
        ["淡水 -2"], False, "storm",
    )


def _night_doubt(state: GameState, rng: Rng) -> EventResult:
    who = rng.pick(["奶粉", "奶察"])
    state.morale -= 8
    text = (
        "奶粉翻着剩下的材料，忍不住开口：“我们这样真的行吗？万一风暴先来，今天做的一切都白费。”他说完就低下头，不再看你。"
        if who == "奶粉"
        else "奶察把绷带摊开又收好，声音很轻：“我一直在想，我们是不是选错了路。”他不敢看你，手指一直在发抖。"
    )
    return EventResult(text, ["士气 -8"], False, "rift")


def _night_storm(state: GameState, rng: Rng) -> EventResult:
    state.water -= 2
    state.stamina -= 2
    return EventResult(
        "雷声一夜没停，狂风把营地外围的叶子卷得漫天乱飞。你们几乎整夜都在加固棚屋、堵住进水口，天亮时每个人都累得抬不起手。",
        ["淡水 -2", "体力 -2"], False, "storm",
    )


def _night_supply_loss(state: GameState, rng: Rng) -> EventResult:
    state.food -= 1
    state.wood = max(0, state.wood - 1)
    return EventResult(
        "一阵横风掀翻了物资堆，几只罐头滚进海里，捆好的木材也被浪卷走了一部分。奶粉扑过去只捞回了一半。",
        ["食物 -1", "木材 -1"], False, "crate",
    )


NIGHT_SAFE = Event("night_safe", "平安过夜", 34, "campfire", _night_safe)
NIGHT_BEAST_PASS = Event("night_beast_pass", "野兽路过", 28, "beast", _night_beast_pass)
NIGHT_BEAST_RAID = Event("night_beast_raid", "野兽袭击", 24, "beast", _night_beast_raid)
NIGHT_NACHA_LOW = Event("night_nacha_low", "奶察情绪低落", 26, "rift", _night_nacha_low)
NIGHT_RAIN = Event("night_rain", "阵雨冲进容器", 22, "storm", _night_rain)
NIGHT_DOUBT = Event("night_doubt", "同伴质疑", 26, "rift", _night_doubt)
NIGHT_STORM = Event("night_storm", "风暴逼近", 34, "storm", _night_storm)
NIGHT_SUPPLY_LOSS = Event("night_supply_loss", "物资损毁", 30, "crate", _night_supply_loss)

NIGHT_POOLS: Dict[int, List[Event]] = {
    1: [NIGHT_SAFE, NIGHT_BEAST_PASS, NIGHT_NACHA_LOW],
    2: [NIGHT_SAFE, NIGHT_BEAST_RAID, NIGHT_RAIN],
    3: [NIGHT_SAFE, NIGHT_BEAST_RAID, NIGHT_RAIN, NIGHT_DOUBT],
    4: [NIGHT_STORM, NIGHT_SUPPLY_LOSS, NIGHT_BEAST_RAID],
}

COMMON_POOL = list(COMMON_EVENTS.values())


# ---------------------------------------------------------------- Day 1
def _d1_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    if not ctx.exhausted and ctx.rng.chance(0.7):
        state.food += 3
        state.wood += 2
        evt = ctx.draw_common(0.55)
        paras = [
            "奶粉钻进树林里翻找，顺利摘到不少可以吃的野果，还扛回来几根结实的枯木。奶察在一旁警戒，"
            "忽然压低声音拽住你的袖子 —— 草丛里面好像有东西在动！",
        ]
        notes = ["食物 +3", "木材 +2"]
        if evt:
            paras.append(evt.text)
            notes += evt.notes
        return Outcome("树林里的收获", paras, "good", notes, None, evt.illust if evt else "forest")
    state.stamina -= 1
    notes = ["小腿被尖锐石块划开一道口子"] + inflict_injury(state)
    text = (
        "昨晚几乎没合眼，今天队伍连走路的力气都不齐。树林里比想象中更难走，兜兜转转半天什么能吃的果子都没找到。"
        "返程的时候你踩在松动的碎石上，小腿被尖锐石块划开一道口子。"
        if ctx.exhausted
        else "树林里面比想象中难走，灌木勾住衣服，兜兜转转半天什么能吃的果子都没找到。"
        "返程的时候你踩在松动的碎石上，小腿被尖锐石块划开一道口子，一阵刺痛传来。"
    )
    return Outcome("空手而归", [text], "bad", notes, None, "wound")


def _d1_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 1
    if not ctx.exhausted and ctx.rng.chance(0.8):
        state.water += 3
        state.diarrhea = True
        return Outcome(
            "装满了水",
            ["奶察带着你们来到水潭边，小心翼翼过滤掉水里的泥沙，收集到了一部分水。他严肃提醒大家，没有煮沸杀菌，水里依然藏着隐患，今晚休息的时候，有可能会拉肚子消耗体力。"],
            "neutral",
            ["淡水 +3", "水质未消毒，今夜可能腹泻"],
            None,
            "pool",
        )
    state.water += 1
    return Outcome(
        "水潭被搅浑",
        [
            "刚好赶上一阵风浪，浑浊的泥水直接灌进水潭，水面一片浑浊，根本没办法收集可用淡水，只能空手返回沙滩营地。奶察把空容器轻轻放下，什么也没说。",
            "临走前他还是在石缝的积水里撇出小半壶，勉强够一顿——但离撑过今晚还差得远。",
        ],
        "bad",
        ["淡水 +1（成功率失败时的保底）"],
        None,
        "pool",
    )


def _d1_c_lock(state: GameState) -> Optional[str]:
    return "木材不足，至少需要 1 份木材" if state.wood < 1 else None


def _d1_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    state.wood -= 1
    state.shelter = True
    state.morale += 5
    return Outcome(
        "棚屋搭好了",
        ["奶粉主动揽下搭建的活，手脚麻利地把木头架起来，盖上厚实宽大的棕榈叶子。简易棚屋搭好了，至少夜里下雨、野兽靠近的时候，大家会安全很多。奶察看着棚屋，紧绷的神情稍微放松了一点。"],
        "good",
        ["获得庇护棚：夜间野兽袭击无效", "士气 +5"],
        None,
        "shelter",
    )


# ---------------------------------------------------------------- Day 2
def _d2_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    if not ctx.exhausted and ctx.rng.chance(0.65):
        state.wood += 2
        state.vine += 2
        state.food += 2
        box = COMMON_EVENTS["drift_box"].run(state, ctx.rng)
        return Outcome(
            "雨林深处的发现",
            [
                "你们往雨林更深处走，奶粉找到了很多韧性很强的藤蔓，还发现一丛可以食用的浆果。奶察在旁边的海岸淤泥里，看见了一个被冲上岸的废弃漂流箱！",
                box.text,
            ],
            "good",
            ["木材 +2", "藤蔓 +2", "食物 +2"] + box.notes,
            None,
            "crate",
        )
    state.stamina -= 2
    state.morale -= 5
    return Outcome(
        "在雨林里迷路",
        ["雨林里面树木长得太密，路标很快消失，你们在林子里面迷路折腾很久，好不容易才走回沙滩。来回赶路消耗巨大，所有人的心情都变得烦躁。"],
        "bad",
        ["体力额外 -2", "士气 -5"],
        None,
        "forest",
    )


def _d2_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    if not ctx.exhausted and ctx.rng.chance(0.6):
        got_mirror = state.mirror < 1
        if got_mirror:
            state.mirror += 1
        state.food += 1
        text = (
            "你们沿着海岸线慢慢走，在潮水退去的滩涂上翻找海上漂来的杂物。奶察忽然停住，从礁石缝里抠出一块边缘锋利的镜面碎片，"
            "对着太阳一试，反光刺得人睁不开眼。礁石缝里还塞着几只可以充饥的贝壳。"
            if got_mirror
            else "你们沿着海岸线慢慢走，在潮水退去的滩涂上翻找海上漂来的杂物。镜面材料已经够用，这次只捡到一些贝壳和能吃的海草。"
        )
        notes = ["镜面碎片 +1（求救装置必需）", "食物 +1"] if got_mirror else ["镜面碎片已足够，改为补充食物"]
        return Outcome("潮水退去之后", [text], "good", notes, None, "crate")
    state.morale -= 3
    return Outcome(
        "全是没用的破烂",
        ["翻了很久，捡到的全是没法用的破塑料、烂绳子，一点有用的东西都没有。奶粉把手里那截绳子扔回沙滩上，谁都没有说话。"],
        "bad",
        ["士气 -3"],
        None,
        "crate",
    )


def _d2_c_lock(state: GameState) -> Optional[str]:
    return "食物不足，无法在营地休整" if state.food < 1 else None


def _d2_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.food -= 1
    state.morale += 15
    notes = ["食物 -1", "士气 +15"] + treat_injury(state)
    return Outcome(
        "营地休整",
        ["今天不外出冒险，留在营地休整。奶察帮受伤的人仔细换药包扎，奶粉帮忙清点全部物资。你陪着两个人好好说话，安抚他们紧绷的情绪，两个人心里安定不少。"],
        "good",
        notes,
        None,
        "campfire",
    )


# ---------------------------------------------------------------- Day 3 求救线
def _d3_signal_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    if state.mirror >= 1:
        state.signal_progress += 1
        state.morale += 10
        return Outcome(
            "反光装置架设成功",
            ["你们一起爬到高地，奶察小心固定好反光碎片。阳光照上去，明亮的反光可以传到很远的海面。求救信号装置架设成功！奶粉看着反光的光点，燃起了希望。"],
            "good",
            ["信号进度 +1", "士气 +10"],
            None,
            "signal",
        )
    state.stamina -= 1
    state.morale -= 10
    return Outcome(
        "没有能反光的材料",
        ["你们跑到高地，才发现还没有能反光的材料，白白消耗体力爬上爬下。两个人都有点失望，气氛沉闷下来。"],
        "bad",
        ["没有镜面碎片，装置无法架设"],
        None,
        "signal",
    )


def _d3_signal_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    state.food += 2
    state.water += 2
    evt = ctx.draw_common(0.6)
    paras = ["今天目标是储备更多生存物资，为即将到来的恶劣风暴做准备，你们分头去寻找水源和食物。"]
    notes = ["食物 +2", "淡水 +2"]
    if evt:
        paras.append(evt.text)
        notes += evt.notes
    return Outcome("囤积物资", paras, "neutral", notes, None, evt.illust if evt else "forest")


def _d3_signal_c_lock(state: GameState) -> Optional[str]:
    return "木材不足，至少需要 2 份木材" if state.wood < 2 else None


def _d3_signal_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 1
    state.wood -= 2
    state.shelter = True
    state.morale += 5
    return Outcome(
        "营地加固完成",
        ["奶粉带着你们收集粗壮树枝，把庇护棚四周加固，增加围栏，野兽靠近营地的风险再次降低。奶察试着推了推新做的围栏，点了点头。"],
        "good",
        ["营地防御提升：夜间野兽袭击无效", "士气 +5"],
        None,
        "shelter",
    )


# ---------------------------------------------------------------- Day 3 木筏线
def _d3_raft_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    if state.wood >= 2 and state.vine >= 2:
        state.wood -= 2
        state.vine -= 2
        state.raft_progress += 1
        return Outcome(
            "木筏框架成型",
            ["奶粉熟练捆绑木材和藤蔓，木筏的框架一点点成型。木筏建造进度往前推进一大截。奶察蹲在旁边反复检查每一个绳结，虽然还是担心，但没再说丧气话。"],
            "good",
            ["木筏进度 +1"],
            None,
            "raft",
        )
    state.stamina -= 1
    state.morale -= 8
    return Outcome(
        "材料还差很多",
        ["材料还差很多，奶粉忙活半天，木筏几乎没有进展。他垂下手，有点沮丧，觉得计划太难实现。"],
        "bad",
        ["进度不变", "士气 -8"],
        None,
        "raft",
    )


def _d3_raft_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    state.wood += 2
    state.vine += 1
    found_water = ctx.rng.chance(0.5)
    if found_water:
        state.water += 1
    else:
        state.food += 1
    evt = ctx.draw_common(0.5)
    paras = [
        "你们再次进入雨林，专门寻找适合做木筏的材料。奶粉扛着两根粗木走在前面，奶察在后面拖着一大捆藤蔓，脚步沉重但没人抱怨。",
        "回程时奶察绕到水潭边，顺手灌满了一壶过滤过的水。" if found_water else "半路上奶粉发现一丛能吃的野果，几个人边走边分着吃了。",
    ]
    notes = ["木材 +2", "藤蔓 +1", "淡水 +1" if found_water else "食物 +1"]
    illust = "pool" if found_water else "forest"
    if evt:
        paras.append(evt.text)
        notes += evt.notes
        illust = evt.illust
    return Outcome("又扛回一批材料", paras, "neutral", notes, None, illust)


def _d3_raft_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.morale += 8
    notes = ["士气 +8"] + treat_injury(state)
    return Outcome(
        "原地休整",
        ["暂停建造，原地休息，奶察负责处理伤口，你安抚情绪紧张的奶察，稳住队伍士气。奶粉靠着木筏框架打了个盹，醒来时精神好了不少。"],
        "good",
        notes,
        None,
        "campfire",
    )


# ---------------------------------------------------------------- Day 4 求救线
def _d4_signal_a_lock(state: GameState) -> Optional[str]:
    return "装置还没架设起来，无事可守" if state.signal_progress < 1 else None


def _d4_signal_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 1
    state.signal_stable = True
    state.morale += 5
    return Outcome(
        "装置被牢牢固定",
        ["你们留在高地看护反光装置，用石头把底座牢牢压住，防止大风把它摧毁。只要等到第五天短暂放晴的窗口，就可以发出求救信号。信号稳定性提升。"],
        "good",
        ["信号装置已加固：Day5 不会被风暴摧毁", "士气 +5"],
        None,
        "signal",
    )


def _d4_signal_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    state.food += 2
    state.water += 2
    return Outcome(
        "能带多少带多少",
        ["风暴来临之后，很难出门寻找物资。你们抓紧最后的平静时间，尽可能多收集食物和淡水，为第五天的暴雨天气储备。奶粉把最后一罐食物塞进背包时，手一直在抖。"],
        "neutral",
        ["食物 +2", "淡水 +2"],
        None,
        "crate",
    )


def _d4_signal_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.morale += 15
    return Outcome(
        "把话说开",
        ["奶察已经快要扛不住压力，一直害怕等不到救援。你陪着他聊天，奶粉也在一旁鼓励，稳住他的心态。说到最后，奶察抹了把脸，重新站起来去检查信号装置。"],
        "good",
        ["士气 +15"],
        None,
        "campfire",
    )


# ---------------------------------------------------------------- Day 4 木筏线
def _d4_raft_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    if state.raft_progress >= 2:
        return Outcome(
            "推着木筏走向大海",
            ["奶粉绑好最后一根藤蔓，木筏完工。海浪虽然已经不小，但现在是最后的窗口期。你们带上仅剩的物资，推着木筏走向大海。"],
            "good",
            ["木筏完工，在风暴成型前离岛"],
            "raft_escape",
            "raft",
        )
    state.morale -= 15
    return Outcome(
        "木筏还没成形",
        ["奶粉把最后一根藤蔓绑上，木筏却在浪里晃得站不住人——框架还差一截，这样的东西推下去只会散架。你们只能把它拖回沙滩，天黑前什么也没做成。"],
        "bad",
        ["进度不足，强行出发失败", "士气 -15"],
        None,
        "raft",
    )


def _d4_raft_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    state.raft_progress += 1
    state.raft_reinforced = True
    state.high_risk_sail = True
    state.morale -= 5
    return Outcome(
        "再加固一层",
        ["你决定再打磨加固木筏，希望它能扛住更大的浪。但是拖延意味着要直面风暴，第五天出海风险极高，一旦风暴提前到来，木筏会被摧毁。奶粉一句话没说，只是把藤蔓一圈圈缠得更紧。"],
        "neutral",
        ["木筏进度补满并完成加固", "获得高风险出海标记", "士气 -5"],
        None,
        "raft",
    )


def _d4_raft_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    state.route = "signal"
    if state.mirror < 1:
        state.mirror += 1
    state.signal_progress += 1
    state.signal_stable = False
    state.morale -= 12
    return Outcome(
        "临时改道",
        ["你判断出海太危险，临时改变计划，放弃木筏，转而去寻找镜面碎片搭建求救装置。突如其来的计划变动，让奶粉非常失落，奶察也变得不安。装置草草架了起来，可谁都知道，来不及再做加固了。"],
        "bad",
        ["切换为求救线", "信号进度 +1，但装置未加固", "士气 -12"],
        None,
        "signal",
    )


# ---------------------------------------------------------------- 行动表
DAY_ACTIONS: Dict[int, List[Action]] = {
    1: [
        Action("d1-a", "前往树林搜寻野果与木材", "奶粉提议进林子碰运气", "体力 -2", 2, "forest", _d1_a),
        Action("d1-b", "前往水潭处理水源", "奶察负责过滤泥沙", "体力 -1", 1, "pool", _d1_b),
        Action("d1-c", "留在沙滩搭建临时庇护棚", "需要 1 份木材", "体力 -3，木材 -1", 3, "shelter", _d1_c, _d1_c_lock),
    ],
    2: [
        Action("d2-a", "深入雨林，寻找藤蔓与可食用植物", "雨林更深处，可能遇到漂流箱", "体力 -3", 3, "forest", _d2_a),
        Action("d2-b", "在沙滩搜集海洋垃圾", "玻璃碎片是发送信号的关键材料", "体力 -2", 2, "crate", _d2_b),
        Action("d2-c", "留在营地整理物资、包扎伤口", "消耗 1 份食物", "食物 -1", 0, "campfire", _d2_c, _d2_c_lock),
    ],
}

ROUTE_ACTIONS: Dict[str, Dict[int, List[Action]]] = {
    "signal": {
        3: [
            Action("d3-signal-a", "登上高地，架设反光求救装置", "需要持有镜面碎片", "体力 -2", 2, "signal", _d3_signal_a),
            Action("d3-signal-b", "外出搜集食物、淡水，囤积物资", "为即将到来的风暴做准备", "体力 -2", 2, "forest", _d3_signal_b),
            Action("d3-signal-c", "加固营地防御", "需要 2 份木材", "体力 -1，木材 -2", 1, "shelter", _d3_signal_c, _d3_signal_c_lock),
        ],
        4: [
            Action("d4-signal-a", "守在信号点，维护装置", "决定 Day5 装置能否扛住风暴", "体力 -1", 1, "signal", _d4_signal_a, _d4_signal_a_lock),
            Action("d4-signal-b", "外出疯狂囤积食物淡水", "最后的平静时间", "体力 -2", 2, "crate", _d4_signal_b),
            Action("d4-signal-c", "安抚濒临崩溃的奶察", "士气大幅提升", "无消耗", 0, "campfire", _d4_signal_c),
        ],
    },
    "raft": {
        3: [
            Action("d3-raft-a", "集中材料加工木筏", "需要 2 份木材 + 2 份藤蔓", "体力 -3", 3, "raft", _d3_raft_a),
            Action("d3-raft-b", "外出继续收集建造材料", "木材与藤蔓", "体力 -2", 2, "forest", _d3_raft_b),
            Action("d3-raft-c", "休整同伴，处理伤势", "暂停建造，稳住队伍", "无消耗", 0, "campfire", _d3_raft_c),
        ],
        4: [
            Action("d4-raft-a", "完成木筏，立刻动身离开", "进度 ≥ 2 才能成行", "体力 -2", 2, "raft", _d4_raft_a),
            Action("d4-raft-b", "继续加固木筏，推迟到第五天出发", "高风险：要正面迎接风暴", "体力 -2", 2, "raft", _d4_raft_b),
            Action("d4-raft-c", "放弃造筏，临时去搭求救信号", "高风险：装置来不及加固", "体力 -2", 2, "signal", _d4_raft_c),
        ],
    },
}


def get_day_actions(state: GameState) -> List[Action]:
    if state.day == 5 or state.phase != "day":
        return []
    if state.day == 3 and state.route is None:
        return []
    if state.day <= 2:
        return DAY_ACTIONS.get(state.day, [])
    if state.route is None:
        return []
    return ROUTE_ACTIONS[state.route].get(state.day, [])


def get_action(state: GameState, action_id: str) -> Optional[Action]:
    for action in get_day_actions(state):
        if action.id == action_id:
            return action
    return None


# ---------------------------------------------------------------- 结局
@dataclass
class Ending:
    id: str
    title: str
    type: str            # good / bad
    main: bool
    subtitle: str
    hint: str
    illust: str
    text: object         # str 或 callable(state) -> str


def _signal_lost_text(state: GameState) -> str:
    if state.signal_progress >= 1:
        return (
            "第五天的风暴比预想中更早、更凶。高地上一阵横风扫过，用石头压住的底座被硬生生掀起，"
            "镜面碎片在礁石上摔成粉末。你们只能眼睁睁看着唯一向外传递消息的机会被雨水冲走。"
            "海面上再没有任何船只出现，风暴把整座岛吞了进去。"
        )
    return (
        "直到风暴压到头顶，你们才意识到高地上什么都没有——没有反光材料，没有装置，也没有任何能被远处船只看见的东西。"
        "狂风把沙滩上的痕迹抹平，你们喊哑了喉咙，海面依旧空空荡荡。风暴过后，岛上再没有传出任何消息。"
    )


ENDINGS: Dict[str, Ending] = {
    "rescue": Ending(
        "rescue", "救援抵达", "good", True,
        "好结局 · 信号被巡逻船捕捉",
        "求救线，装置架设完成且在 Day4 维护加固，资源与士气均未崩盘",
        "ship",
        "狂风和暴雨中间，短暂撕开一道缝隙，一束阳光穿透厚重乌云。高地上的反光装置闪出明亮的光点，在灰蒙蒙的海面上格外显眼。"
        "远处一艘巡逻船的瞭望手捕捉到了信号。快艇冲破风浪驶向沙滩，奶察看见船只的时候，忍不住红了眼眶，奶粉长长松了一口气。"
        "虽然在孤岛受尽煎熬，但是你们三个，全都活了下来。",
    ),
    "raft_escape": Ending(
        "raft_escape", "自制木筏出逃", "good", True,
        "好结局 · 赶在风暴成型前离岛",
        "木筏线，Day4 直接出发（进度≥2），或 Day4 加固后于 Day5 出海",
        "raft",
        "你们赶在风暴完全成型之前，推着这只简陋木筏离开沙滩。海面颠簸摇晃，浪花不停泼到身上，木筏摇摇晃晃，随时都有可能翻倒。"
        "奶粉稳住木筏方向，奶察帮着排水，你把控前进的方向。三个人互相配合，奋力朝着远处常规航线前进，成功离开了这座孤岛。"
        "广阔的海面之上，自由在等着你们。",
    ),
    "dehydration": Ending(
        "dehydration", "脱水而亡", "bad", True,
        "坏结局 · 淡水归零",
        "任意结算点淡水 ≤ 0（优先级 1）",
        "desolate",
        "储存的淡水已经一滴不剩。喉咙干得像火烧，视线一阵阵发黑，再也没有力气去寻找水源。热浪裹着海风袭来，你们陆续倒在滚烫的沙滩上。"
        "这座孤岛，静静吞没了你们。",
    ),
    "starvation": Ending(
        "starvation", "饥饿倒下", "bad", True,
        "坏结局 · 食物归零",
        "任意结算点食物 ≤ 0（优先级 2）",
        "desolate",
        "所有可以吃的东西全部吃光。强烈的饥饿席卷全身，四肢发软，连站起来的力气都消失了。你们再也没办法外出搜寻食物，在无尽的虚弱之中，慢慢失去意识。",
    ),
    "injury_death": Ending(
        "injury_death", "重伤不治", "bad", True,
        "坏结局 · 伤口恶化无人医治",
        "队伍带伤且生命值 ≤ 0（优先级 3）",
        "wound",
        "之前受的伤口一直没有绷带处理，在潮湿闷热的海岛上发炎溃烂。受伤的同伴发起高烧，浑身滚烫，意识慢慢模糊。"
        "无论奶察怎么想办法都无能为力。深夜里，同伴停止了呼吸，剩下的两个人失去支柱，再也撑不下去。",
    ),
    "split": Ending(
        "split", "分道扬镳", "bad", True,
        "坏结局 · 士气崩溃，队友离队",
        "任意结算点士气 ≤ 10（优先级 4）",
        "rift",
        "接连不断的危险、一次次落空的期待，让奶粉和奶察不再相信你的判断。深夜，两个人悄悄收拾了一部分食物和淡水，没有叫醒你，"
        "独自向着海岛另外一边离开。第二天醒来沙滩空空荡荡，只剩下你一个人。孤立无援，你没有办法独自撑过这场风暴。",
    ),
    "signal_lost": Ending(
        "signal_lost", "功亏一篑", "bad", False,
        "判定补充结局 · 求救线失败",
        "求救线但未在 Day4 维护装置（被风暴摧毁），或根本没架起装置",
        "storm",
        _signal_lost_text,
    ),
    "raft_lost": Ending(
        "raft_lost", "木筏倾覆", "bad", False,
        "判定补充结局 · 木筏线失败",
        "木筏线，Day5 出海时未完成加固（或 Day4 进度不足 2 强行出发）",
        "storm",
        "木筏刚被推进浪里，第一道大浪就把它抬了起来。捆扎的藤蔓在海水的反复撕扯下开始崩开，木材一根根错位，奶粉死死拽住绳子，"
        "奶察拼命往外舀水，可木筏还是在你们脚下散开了。冰冷的海水没过肩膀，你们离沙滩越来越远，风暴里的海面吞掉了所有声音。",
    ),
}


def ending_text(ending_id: str, state: GameState) -> str:
    text = ENDINGS[ending_id].text
    return text(state) if callable(text) else text


ROUTE_CHOICES = [
    {
        "route": "signal",
        "title": "优先准备求救信号",
        "subtitle": "等待外部船只救援",
        "illust": "signal",
        "text": "你决定把重心放在求救上。奶察很支持这个选择，他觉得依靠路过的船只，是最稳妥的办法；奶粉有点担心，害怕风暴来临前，根本不会有船经过这片海域。",
    },
    {
        "route": "raft",
        "title": "优先建造木筏",
        "subtitle": "不等救援，主动出海",
        "illust": "raft",
        "text": "你决定抓紧时间打造木筏，靠自己的力量离开这里。奶粉眼睛一亮，这正是他想做的事；奶察心里很忐忑，简陋木筏在海上非常危险，风浪稍微大一点就有可能翻船。",
    },
]
