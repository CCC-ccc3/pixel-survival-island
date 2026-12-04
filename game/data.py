"""剧本数据：每日行动、事件池、结局、角色。

7 天流程：Day1-2 通用、Day3 锁定主线、Day4-6 按路线推进、Day7 风暴登陆判定。
数值与文案和网页版 `src/game/data/*.ts` 一一对应，改动前先看 spec.md。

每个 Outcome 都带 verdict（结论等级）与 headline（一句话结果），
界面顶部会把它单独亮出来，玩家选完立刻知道"这一下到底成了没有"。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, Dict, List, Optional

from .rng import Rng
from .roster import MEMBERS, member_name
from .state import (
    GameState,
    SCORE,
    gain_food,
    has_ability,
    inflict_injury,
    lose_morale,
    treat_injury,
)

ROUTE_LABEL = {"signal": "求救信号线", "raft": "自制木筏线"}

# 结论等级 → 界面配色
VERDICT_LABEL = {
    "success": "成了",
    "mixed": "有得有失",
    "fail": "没成",
    "fatal": "致命",
}


# ---------------------------------------------------------------- 结构体
@dataclass
class EventResult:
    text: str
    notes: List[str] = field(default_factory=list)
    good: bool = False
    illust: str = ""
    verdict: str = "mixed"


@dataclass
class Outcome:
    title: str
    paragraphs: List[str]
    tone: str = "neutral"          # good / bad / neutral
    notes: List[str] = field(default_factory=list)
    ending: Optional[str] = None
    illust: str = "arrival"
    verdict: str = "mixed"
    headline: str = ""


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


# ---------------------------------------------------------------- 小工具
def _craft_cost(state: GameState, need: int) -> int:
    """【巧手】建造类消耗减 1（不低于 0）。"""
    if has_ability(state, "craft"):
        return max(0, need - 1)
    return need


def _scavenge_rate(state: GameState, base: float) -> float:
    """【机敏】搜刮成功率 +15%。"""
    if has_ability(state, "scavenger"):
        return min(0.95, base + 0.15)
    return base


def _scavenge_bonus(state: GameState, ctx: ActionCtx, notes: List[str]) -> None:
    """【机敏】外出行动 25% 额外捡到一份物资。"""
    if not has_ability(state, "scavenger") or not ctx.rng.chance(0.25):
        return
    who = member_name("naishu")
    loot = ctx.rng.pick(["wood", "vine", "food", "bandage"])
    if loot == "wood":
        state.wood += 1
        notes.append("【机敏】%s 从礁石缝里抽出两根干木（木材 +1）" % who)
    elif loot == "vine":
        state.vine += 1
        notes.append("【机敏】%s 顺手扯下一整条藤（藤蔓 +1）" % who)
    elif loot == "food":
        gain_food(state, 1)
        notes.append("【机敏】%s 摸到一窝鸟蛋（食物 +1）" % who)
    else:
        state.bandage += 1
        notes.append("【机敏】%s 翻出半卷没泡坏的绷带（绷带 +1）" % who)


# ---------------------------------------------------------------- 每日文本
DAY_META: Dict[int, DayMeta] = {
    1: DayMeta(
        day=1,
        title="Day 1 · 碎船与咸水",
        subtitle="先活过今晚",
        intro=(
            "船是在离岸三十米的地方断的。浪把你们三个连同一堆碎木一起推上沙滩，"
            "行李全没了，只剩你腰上那只防水袋——两卷绷带、半壶还能喝的水。\n\n"
            "海平面那头的云层低得反常，颜色像淤青。没有人说，但每个人都在心里数：这样的天，撑不了几天。\n\n"
            "奶娃，你是最后一个从水里爬起来的，也是他们唯一会看的人。今天得先决定：先找吃的，还是先找能喝的水。"
        ),
    ),
    2: DayMeta(
        day=2,
        title="Day 2 · 第一道伤口",
        subtitle="把能用的都翻出来",
        intro=(
            "天亮得很勉强。夜里没睡好的人眼下都是青的，有人脚底被礁石划开，走路一瘸一拐。\n\n"
            "雨林边缘能看到被浪推上来的杂物：塑料桶、烂绳子、半截船板。这些在正常人眼里是垃圾，"
            "在这座岛上就是全部家当。而在更高处，那片崖壁能看得很远——如果爬得上去。"
        ),
    ),
    3: DayMeta(
        day=3,
        title="Day 3 · 风起",
        subtitle="选一条路，别回头",
        intro=(
            "风向变了。风里开始带砂，打在脸上有细微的痛。\n\n"
            "两条路摆在面前：一条是爬到高地，用反光的东西向海面喊话，赌有船经过；"
            "另一条是砍树扎筏，自己划进那片黑水，赌自己能撑到航线。\n\n"
            "队员们等着你开口。这一刻的选择，会决定接下来每一天你们在做什么。"
        ),
    ),
    4: DayMeta(
        day=4,
        title="Day 4 · 撑",
        subtitle="进度比想象的慢",
        intro="雷声从很远的东南方滚过来，一声比一声近。手上磨出的水泡破了又起，没人喊停。",
        route_intro={
            "signal": "高地上的反光面只装好了一角，光斑还打不到远处。风一起，镜面就在架子上颤，像随时会掉。",
            "raft": "木筏只铺完第一层。木头是湿的，藤一勒就出水，谁都知道这东西下水撑不了多久。",
        },
    ),
    5: DayMeta(
        day=5,
        title="Day 5 · 裂痕",
        subtitle="人心比风暴先到",
        intro=(
            "连续几天没吃饱，话越来越少，争执越来越多。有人开始怀疑这条路根本走不通，"
            "有人半夜坐在沙滩上不说话。\n\n"
            "风暴还没到，队伍先出现了裂缝。"
        ),
        route_intro={
            "signal": "昨夜一阵横风把装置吹歪了，架子歪着立在高地上，像一句没说完的话。",
            "raft": "凌晨涨潮，浪差点把木筏掀翻。你们连拖带抬才把它拽回高处，绳结全松了。",
        },
    ),
    6: DayMeta(
        day=6,
        title="Day 6 · 最后一遍检查",
        subtitle="明天就是答案",
        intro=(
            "云压到了头顶，白天暗得像黄昏。空气里全是水，吸进去都沉。\n\n"
            "这是风暴来之前最后一个完整的白天。所有没做完的事，今天必须做完；"
            "所有做错的决定，明天一起结算。"
        ),
        route_intro={
            "signal": "只要明天那阵雨里能撕开一条缝，光就能出去。前提是——架子还在，镜面还在，人还在。",
            "raft": "木筏躺在沙滩上，像个赌注。今天推它下水，还是再赌一夜把它捆得更死？",
        },
    ),
    7: DayMeta(
        day=7,
        title="Day 7 · 风暴登陆",
        subtitle="结算",
        intro=(
            "风暴在清晨登陆。雨是横着下的，浪打上沙滩又退回去，带走一层沙。\n\n"
            "所有撑过来的、算错的、赌赢的，都在这一刻兑现。"
        ),
    ),
}


def day_intro(state: GameState) -> str:
    meta = DAY_META.get(min(state.day, 7))
    if not meta:
        return ""
    if state.route and meta.route_intro.get(state.route):
        return meta.intro + "\n\n" + meta.route_intro[state.route]
    return meta.intro


# ---------------------------------------------------------------- 通用事件
def _evt_drift_box(state: GameState, rng: Rng) -> EventResult:
    loot = rng.pick(["bandage", "mirror", "food"])
    if loot == "bandage":
        state.bandage += 2
        return EventResult(
            "一只密封的漂流箱卡在礁石之间。撬开时里面有淡淡的消毒水味——两卷没受潮的绷带，还有一板过期的止痛片。",
            ["绷带 +2"], True, "crate", "success",
        )
    if loot == "mirror":
        state.mirror += 1
        return EventResult(
            "箱里塞着一块边缘完好的化妆镜。举起来对着太阳，那道光刺得人眼泪都出来了——这是这座岛上最贵的东西。",
            ["镜面 +1"], True, "crate", "success",
        )
    gain_food(state, 2)
    return EventResult(
        "箱子里是几罐胀了盖的罐头。撬开一罐闻了闻，没坏。有人当场就吃了半罐，吃得手都在抖。",
        ["食物 +2"], True, "crate", "success",
    )


def _evt_snake(state: GameState, rng: Rng) -> EventResult:
    notes = ["草丛里窜出一条青灰色的蛇"]
    notes += inflict_injury(state, "蛇咬")
    lose_morale(state, 10)
    return EventResult(
        "草丛猛地一抖，一条青灰色的蛇窜出来，在你小腿上留下两个血点。等回过神来，它已经钻回灌木，只剩伤口在发烫。",
        notes, False, "wound", "fail",
    )


def _evt_spring(state: GameState, rng: Rng) -> EventResult:
    state.water += 5
    state.morale += 6
    return EventResult(
        "岩缝深处有一处泉眼，水是凉的，清的，没有一点泥沙味。所有人趴下去喝到肚子发胀，然后谁都没说话——只是坐着，听自己心跳慢下来。",
        ["淡水 +5"], True, "pool", "success",
    )


def _evt_rotten_fruit(state: GameState, rng: Rng) -> EventResult:
    if state.food <= 2:
        gain_food(state, 1)
        state.stamina -= 3
        return EventResult(
            "摘到的果子已经发软流汁。实在太饿了，还是把能咽的部分咽了下去。半小时后所有人开始腹痛，蹲在灌木后面起不来。",
            ["食物 +1，但吃完就闹肚子"], False, "forest", "mixed",
        )
    return EventResult(
        "一大捧果子全烂了，酸味隔着叶子都冲鼻子。犹豫了很久，最后还是挖坑埋了——宁可饿，也不能全躺下。",
        ["食物够用，整捧丢掉"], False, "forest", "mixed",
    )


def _evt_quarrel(state: GameState, rng: Rng) -> EventResult:
    if state.food > 1:
        state.food -= 1
        return EventResult(
            "为了要不要再往外走远一点，两个人吵了起来，声音越来越大。你把最后半份干粮掰成两半塞过去，争吵才停下——但谁都没看谁。",
            ["食物 -1（拿去堵嘴）"], False, "rift", "mixed",
        )
    lose_morale(state, 12)
    return EventResult(
        "为了要不要再往外走远一点，两个人从争执变成互相指责，最后各自坐在沙滩两头。天黑之前，谁也没再开口。",
        ["士气受挫"], False, "rift", "fail",
    )


def _evt_birds(state: GameState, rng: Rng) -> EventResult:
    state.morale += 9
    return EventResult(
        "一群候鸟排成歪队从头顶掠过，翅膀在灰天幕上划出一串影子。有人仰着头看了很久，说：它们能飞出去，我们也能。",
        ["士气回升"], True, "arrival", "success",
    )


def _evt_flood(state: GameState, rng: Rng) -> EventResult:
    state.water -= 1
    return EventResult(
        "一场急雨泼进营地，泥水顺着坡灌进储水器，好不容易澄清的淡水全浑了。用棕榈叶去挡，雨太大，什么也挡不住。",
        ["淡水 -1"], False, "storm", "fail",
    )


def _evt_beast(state: GameState, rng: Rng) -> EventResult:
    if has_ability(state, "forager") and rng.chance(0.6):
        state.morale += 4
        return EventResult(
            "灌木里传来低沉的呼吸声。奶狗突然炸起毛，冲着那个方向一路狂吠，声音凶得不像它。那东西退了两步，转身走了。",
            ["【嗅探】野兽被提前赶走"], True, "beast", "success",
        )
    if state.shelter:
        return EventResult(
            "有东西在棚屋外来回踱步，脚步压断枯枝。棕榈叶挡住视线也挡住了它，折腾一阵后，声音远了。",
            ["棚屋挡下了野兽"], False, "beast", "success",
        )
    notes = ["没有棚屋，被野兽伤到"]
    notes += inflict_injury(state, "野兽")
    return EventResult(
        "有东西在黑暗里来回踱步，你们缩在沙滩上不敢用力呼吸。最后它还是冲了进来，混乱中有人被利爪扫到。",
        notes, False, "beast", "fail",
    )


def _evt_shark(state: GameState, rng: Rng) -> EventResult:
    gain_food(state, 5)
    if rng.chance(0.45):
        notes = ["割肉时被碎骨划伤"] + inflict_injury(state, "碎骨")
        return EventResult(
            "一头小鲨鱼搁浅在浅滩，还在挣扎。你们用石头和贝壳忙了整整半天，割下来的肉够吃好几天——代价是有人手掌被碎骨划开一道长口。",
            ["食物 +5"] + notes, True, "wound", "mixed",
        )
    return EventResult(
        "一头小鲨鱼搁浅在浅滩，尾巴拍得沙水四溅。等它彻底不动，你们割下的肉装了满满一背篓，够吃好几天。",
        ["食物 +5"], True, "wound", "success",
    )


def _evt_tide(state: GameState, rng: Rng) -> EventResult:
    state.wood = max(0, state.wood - 2)
    state.water = max(0, state.water - 1)
    lose_morale(state, 6)
    return EventResult(
        "涨潮比预计早了整整一个时辰。堆在沙滩低处的木料被浪卷走，储水壶也翻了。等水退下去，只剩一片湿沙和几个空绳子。",
        ["木材 -2", "淡水 -1"], False, "storm", "fail",
    )


def _evt_wreck(state: GameState, rng: Rng) -> EventResult:
    state.wood += 4
    if state.mirror < 1:
        state.mirror += 1
        return EventResult(
            "半截船骸卡在礁石外侧，是被上一场风浪推上来的。你们从上面拆下四根还完好的船板，"
            "还在驾驶台的碎玻璃里挖出一块完整的后视镜。",
            ["木材 +4", "镜面 +1"], True, "crate", "success",
        )
    state.wood += 1
    return EventResult(
        "半截船骸卡在礁石外侧。你们拆下五根完好的船板，木料比岛上随便砍的结实太多。",
        ["木材 +5"], True, "crate", "success",
    )


def _evt_fever(state: GameState, rng: Rng) -> EventResult:
    if has_ability(state, "medic"):
        return EventResult(
            "有人半夜烧起来，额头烫手。奶察守了一夜，用冷水一遍遍擦，天亮时烧退了下去——但这一夜的力气全耗在这里了。",
            ["【急救】高烧被压了下去"], False, "wound", "mixed",
        )
    state.fever = True
    return EventResult(
        "有人开始发高烧，说胡话，喊的是不在岛上的人的名字。没有药，没有干净的水，只能用湿布一遍遍擦。",
        ["有人高烧不退"], False, "wound", "fail",
    )


def _evt_gull(state: GameState, rng: Rng) -> EventResult:
    gain_food(state, 3)
    return EventResult(
        "崖壁的凹处有一窝海鸟蛋，还带着温度。你们只拿了三分之二，留下几个——不是因为仁慈，是怕以后再也没有。",
        ["食物 +3"], True, "arrival", "success",
    )


def _evt_fire(state: GameState, rng: Rng) -> EventResult:
    state.food = max(0, state.food - 2)
    state.wood = max(0, state.wood - 1)
    lose_morale(state, 8)
    return EventResult(
        "夜里风把火堆吹倒，火星点着了堆在旁边的干叶。等所有人都惊醒，半堆物资已经烧成黑炭，只剩焦味在雨前的闷空气里散不掉。",
        ["食物 -2", "木材 -1"], False, "campfire", "fail",
    )


COMMON_EVENTS = {
    "drift_box": Event("drift_box", "漂流箱", 12, "crate", _evt_drift_box),
    "snake": Event("snake", "毒蛇", 8, "wound", _evt_snake),
    "spring": Event("spring", "泉眼", 6, "pool", _evt_spring),
    "rotten_fruit": Event("rotten_fruit", "烂果", 7, "forest", _evt_rotten_fruit),
    "quarrel": Event("quarrel", "争吵", 9, "rift", _evt_quarrel),
    "birds": Event("birds", "候鸟", 6, "arrival", _evt_birds),
    "flood": Event("flood", "暴雨", 7, "storm", _evt_flood),
    "beast": Event("beast", "野兽", 8, "beast", _evt_beast),
    "shark": Event("shark", "搁浅的鲨鱼", 5, "wound", _evt_shark),
    "tide": Event("tide", "提前涨潮", 6, "storm", _evt_tide),
    "wreck": Event("wreck", "船骸", 5, "crate", _evt_wreck),
    "fever": Event("fever", "有人高烧", 5, "wound", _evt_fever),
    "gull": Event("gull", "海鸟蛋", 6, "arrival", _evt_gull),
    "fire": Event("fire", "夜火", 4, "campfire", _evt_fire),
}


# ---------------------------------------------------------------- 夜间事件
def _night_safe(state: GameState, rng: Rng) -> EventResult:
    text = (
        "夜里只有海浪的声音。三个人挤在棚屋里，棕榈叶把风挡在外面，居然都睡沉了。"
        if state.shelter
        else "夜里只有海浪的声音。你们裹着衣服靠在礁石背风处，睡得并不踏实，但总算没有意外。"
    )
    return EventResult(text, ["平安过夜"], True, "campfire", "success")


def _night_beast_pass(state: GameState, rng: Rng) -> EventResult:
    if has_ability(state, "forager") and rng.chance(0.6):
        return EventResult(
            "营地外有脚步，一圈一圈地绕着。奶狗一直低声吼，吼到那声音退开为止。它整夜没睡，尾巴一直夹着。",
            ["【嗅探】野兽被吼退"], False, "beast", "success",
        )
    if state.shelter:
        return EventResult(
            "有野兽在营地附近徘徊，踩断枯枝的声音格外清楚。棚屋把它挡在外面，它转了两圈就走了。",
            ["棚屋挡下了野兽"], False, "beast", "success",
        )
    notes = ["没有棚屋，夜里被野兽伤到"]
    notes += inflict_injury(state, "野兽")
    return EventResult(
        "有野兽在营地附近徘徊。你们没有可以躲的地方，只能背靠背举着火把硬撑。混乱中有人被利爪扫到，血很快渗出来。",
        notes, False, "beast", "fail",
    )


def _night_beast_raid(state: GameState, rng: Rng) -> EventResult:
    if has_ability(state, "forager") and rng.chance(0.45):
        return EventResult(
            "那东西直接冲进营地，火把被撞翻。奶狗迎上去咬了它一口，自己被甩出去老远——但它跑了，没人受伤。",
            ["【嗅探】硬把野兽顶了回去"], False, "beast", "mixed",
        )
    if state.shelter:
        return EventResult(
            "野兽这次直接撞上棚屋，木头被顶得吱吱响。所有人死死顶住门框，撑到它放弃。棚屋撑住了，但没人再睡着。",
            ["棚屋挡住了冲击"], False, "beast", "mixed",
        )
    notes = ["没有棚屋，野兽直接冲进营地"]
    notes += inflict_injury(state, "野兽")
    lose_morale(state, 8)
    return EventResult(
        "野兽直接冲进没有遮挡的营地，火把被撞翻在地。等它离开，有人身上多了几道伤口，队伍里再没人敢闭眼。",
        notes, False, "beast", "fail",
    )


def _night_cry(state: GameState, rng: Rng) -> EventResult:
    who = rng.pick(state.members) if state.members else "naifen"
    lose_morale(state, 8)
    return EventResult(
        "后半夜，你听见有人在哭。声音很轻，压在胳膊里，怕被听见。%s 背对着你，肩膀一抖一抖。你没有过去，也没有假装没听见。" %
        member_name(who),
        ["有人情绪崩了"], False, "rift", "fail",
    )


def _night_rain(state: GameState, rng: Rng) -> EventResult:
    state.water -= 1
    return EventResult(
        "半夜一阵急雨，雨水混着泥沙冲进储水容器，澄清的淡水毁了一半。有人蹲在容器边看了很久，一句话没说。",
        ["淡水 -1"], False, "storm", "fail",
    )


def _night_doubt(state: GameState, rng: Rng) -> EventResult:
    who = rng.pick(state.members) if state.members else "nacha"
    lose_morale(state, 9)
    return EventResult(
        "%s 把工具摊开又收好，声音很轻：「我们这样真的行吗？万一明天什么都没了。」说完就不再看你。" %
        member_name(who),
        ["有人开始怀疑这条路"], False, "rift", "fail",
    )


def _night_storm(state: GameState, rng: Rng) -> EventResult:
    state.water -= 1
    state.stamina -= 2
    return EventResult(
        "雷声一夜没停，风把营地外围的叶子卷得乱飞。你们几乎整夜都在加固棚屋、堵进水口，天亮时每个人都抬不起手。",
        ["淡水 -1", "体力 -2"], False, "storm", "fail",
    )


def _night_supply_loss(state: GameState, rng: Rng) -> EventResult:
    state.food -= 1
    state.wood = max(0, state.wood - 1)
    return EventResult(
        "一阵横风掀翻物资堆，几罐食物滚进海里，捆好的木头也被浪卷走一部分。扑过去只捞回一半。",
        ["食物 -1", "木材 -1"], False, "crate", "fail",
    )


def _night_fever(state: GameState, rng: Rng) -> EventResult:
    if has_ability(state, "medic"):
        return EventResult(
            "有人半夜开始发抖，牙关磕得作响。奶察把人翻过来，一遍遍擦身降温，熬到鸡叫。烧压下去了，但整队都没睡。",
            ["【急救】压住了高烧"], False, "wound", "mixed",
        )
    state.fever = True
    state.hp -= 1
    return EventResult(
        "有人半夜开始发抖，然后是烫。到后半夜开始说胡话，喊的是不在岛上的人的名字。没有药，只能拿湿布一遍遍擦。",
        ["有人陷入高烧"], False, "wound", "fail",
    )


def _night_rat(state: GameState, rng: Rng) -> EventResult:
    state.food = max(0, state.food - 2)
    return EventResult(
        "天快亮时听见塑料袋响。几只比猫还肥的鼠从物资堆里窜出来，拖着东西钻回石缝。追不上，也堵不住。",
        ["食物 -2"], False, "crate", "fail",
    )


def _night_dream(state: GameState, rng: Rng) -> EventResult:
    lose_morale(state, 7)
    return EventResult(
        "有人做梦了，梦里是出海那天。半夜突然坐起来，喊了一声谁的名字，然后愣愣地看着黑下来的海，一直坐到天亮。",
        ["士气受挫"], False, "rift", "fail",
    )


NIGHT_SAFE = Event("night_safe", "平安过夜", 32, "campfire", _night_safe)
NIGHT_BEAST_PASS = Event("night_beast_pass", "野兽路过", 26, "beast", _night_beast_pass)
NIGHT_BEAST_RAID = Event("night_beast_raid", "野兽袭击", 24, "beast", _night_beast_raid)
NIGHT_CRY = Event("night_cry", "夜里的哭声", 24, "rift", _night_cry)
NIGHT_RAIN = Event("night_rain", "阵雨", 22, "storm", _night_rain)
NIGHT_DOUBT = Event("night_doubt", "同伴质疑", 24, "rift", _night_doubt)
NIGHT_STORM = Event("night_storm", "风暴逼近", 34, "storm", _night_storm)
NIGHT_SUPPLY_LOSS = Event("night_supply_loss", "物资损毁", 28, "crate", _night_supply_loss)
NIGHT_FEVER = Event("night_fever", "夜里发烧", 18, "wound", _night_fever)
NIGHT_RAT = Event("night_rat", "老鼠偷粮", 20, "crate", _night_rat)
NIGHT_DREAM = Event("night_dream", "噩梦", 16, "rift", _night_dream)

NIGHT_POOLS: Dict[int, List[Event]] = {
    1: [NIGHT_SAFE, NIGHT_BEAST_PASS, NIGHT_CRY, NIGHT_RAIN],
    2: [NIGHT_SAFE, NIGHT_BEAST_RAID, NIGHT_RAIN, NIGHT_RAT],
    3: [NIGHT_SAFE, NIGHT_BEAST_RAID, NIGHT_DOUBT, NIGHT_FEVER],
    4: [NIGHT_BEAST_RAID, NIGHT_RAIN, NIGHT_DOUBT, NIGHT_FEVER],
    5: [NIGHT_STORM, NIGHT_SUPPLY_LOSS, NIGHT_DREAM, NIGHT_BEAST_RAID],
    6: [NIGHT_STORM, NIGHT_SUPPLY_LOSS, NIGHT_BEAST_RAID, NIGHT_RAT],
}

COMMON_POOL = list(COMMON_EVENTS.values())


# ---------------------------------------------------------------- Day 1
def _d1_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    if not ctx.exhausted and ctx.rng.chance(0.72):
        food, fb = gain_food(state, 3)
        state.wood += 3
        state.vine += 1
        notes = ["带回木料、藤条和可以吃的东西"] + fb
        paras = [
            "林子边缘还有被浪打湿的痕迹，再往里走，地面开始松软。你们掰断低处的枯枝，连拖带抱堆在沙滩边，"
            "又在一丛矮树上摘了满兜的野果。",
        ]
        evt = ctx.draw_common(0.55)
        if evt:
            paras.append(evt.text)
            notes += evt.notes
        return Outcome(
            "林子比看上去慷慨", paras, "good", notes, None,
            evt.illust if evt else "forest",
            "mixed" if evt and not evt.good else "success",
            "带回木料和食物，够撑过今晚",
        )
    state.stamina -= 1
    notes = ["小腿被碎石划开一道口子"] + inflict_injury(state, "碎石")
    paras = [
        "林子比看上去难走。灌木勾住衣服，走了半天，除了一把不能吃的青果什么也没找到。"
        "返程时脚下石块松动，小腿被划开一道口子。",
    ]
    if ctx.exhausted:
        paras.append("体力本来就见底了，走两步就要停一下——今天不该往林子里钻的。")
    return Outcome("空手而归", paras, "bad", notes, None, "wound", "fail", "什么也没找到，还挂了彩")


def _d1_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 1
    if not ctx.exhausted and ctx.rng.chance(0.8):
        state.water += 5
        state.diarrhea = True
        return Outcome(
            "装满了水",
            [
                "水潭藏在礁石后面，水面浮着一层绿。你们用布一层层滤，滤出来的水还是带着土腥味。"
                "没人提细菌两个字，但所有人都知道：这水没煮过。",
                "今晚大概率会有人拉肚子。可是不喝，明天连拉肚子的力气都没有。",
            ],
            "neutral",
            ["装满了储水器", "水没煮过，今夜可能闹肚子"],
            None,
            "pool",
            "mixed",
            "水够了，但喝的是生水",
        )
    state.water += 1
    return Outcome(
        "水潭被搅浑",
        [
            "刚好赶上一阵风浪，浑水灌进水潭，整片水面翻起泥。你们蹲在边上等它澄，等到太阳偏西也没澄。",
            "临走前从石缝积水里撇出小半壶，勉强够一顿。回去的路上没人说话。",
        ],
        "bad",
        ["只刮到一点点水"],
        None,
        "pool",
        "fail",
        "水没取够，今晚要省着喝",
    )


def _d1_c_lock(state: GameState) -> Optional[str]:
    need = _craft_cost(state, 1)
    if need and state.wood < need:
        return "木材不足，至少需要 %d 份" % need
    if state.wood < 1:
        return "木材不足，至少需要 1 份"
    return None


def _d1_c(state: GameState, ctx: ActionCtx) -> Outcome:
    need = _craft_cost(state, 1)
    state.stamina -= 3
    state.wood -= min(need, state.wood)
    state.shelter = True
    state.morale += 6
    notes = ["棚屋成型：夜里野兽进不来"]
    if need < 1:
        notes.append("【巧手】只用现成的旧绳和断木就架起来了，木料一点没动")
    return Outcome(
        "棚屋立起来了",
        [
            "四根立柱打进沙里，横梁用旧绳捆死，上面压三层棕榈叶，边缘压石头。做出来的东西歪得厉害，"
            "但风从正面吹过来的时候，它纹丝不动。",
            "第一夜有个能挡风的地方，比什么都重要。",
        ],
        "good", notes, None, "shelter", "success", "有了棚屋，夜里不用睡在沙上",
    )


# ---------------------------------------------------------------- Day 2
def _d2_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    if not ctx.exhausted and ctx.rng.chance(0.68):
        food, fb = gain_food(state, 2)
        state.wood += 3
        state.vine += 3
        state.water += 2
        notes = ["拖回硬木和藤蔓", "半路接了一壶溪水"] + fb
        paras = [
            "往雨林深处走，树的直径越来越大，砍不动，只能捡那些被风刮断的。有人发现一片藤，"
            "扯下来足有十几米，柔韧得像绳子。",
        ]
        box = COMMON_EVENTS["drift_box"].run(state, ctx.rng)
        paras.append(box.text)
        notes += box.notes
        return Outcome(
            "雨林肯给东西", paras, "good", notes, None, "crate", "success",
            "木料、藤蔓和食物一次补齐",
        )
    state.stamina -= 2
    lose_morale(state, 6)
    return Outcome(
        "在雨林里转丢",
        [
            "雨林里没有路，走二十分钟，回头就认不出进来的方向。你们绕了很久才从另一侧钻出来，"
            "身上全是划痕，手里几乎空的。",
        ],
        "bad",
        ["白走一趟，体力多耗一份"],
        None,
        "forest",
        "fail",
        "迷了路，白费半天力气",
    )


def _d2_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    rate = _scavenge_rate(state, 0.75)
    if not ctx.exhausted and ctx.rng.chance(rate):
        got_mirror = state.mirror < 2
        if got_mirror:
            state.mirror += 2
        state.wood += 1
        state.water += 1
        gain_food(state, 1)
        notes = ["翻到能用的东西", "石缝里还存着一点雨水"]
        if got_mirror:
            notes.append("镜面 +2：够装整套装置")
        paras = [
            "潮退到最低，露出一整片平时淹在水下的礁盘。碎玻璃、断绳、塑料浮球、被藤壶糊满的木板，"
            "全卡在石缝里。",
            "有人从沙里撬出一整块车窗玻璃，边缘还算齐整。裁开就是两块反光面——这一下，装置的两块料都有了。",
        ]
        _scavenge_bonus(state, ctx, notes)
        return Outcome(
            "潮线下什么都藏得住", paras, "good", notes, None, "crate", "success",
            "镜面到手，还捡了些零碎",
        )
    if state.mirror < 1:
        state.mirror += 1
        lose_morale(state, 6)
        return Outcome(
            "只翻到一块碎的",
            [
                "翻了很久，捡到的全是烂塑料和锈铁。临走时有人从石缝里抠出一小片碎镜，边缘还是利的。",
                "拼一拼也许能用，但今天的时间和力气全白费了。",
            ],
            "bad", ["镜面 +1（碎的，勉强能用）"], None, "crate", "mixed", "只捡到一块碎镜，勉强能用",
        )
    lose_morale(state, 4)
    return Outcome(
        "全是没用的破烂",
        ["翻了很久，捡到的全是烂塑料和锈铁。手里那截绳子抖开，一扯就断。天开始起风，你们空手回营地。"],
        "bad", ["白翻一场"], None, "crate", "fail", "一堆垃圾，没有能用的",
    )


def _d2_c_lock(state: GameState) -> Optional[str]:
    return "食物不足，没法安心休整" if state.food < 1 else None


def _d2_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.food -= 1
    state.morale += 14
    notes = list(treat_injury(state))
    notes.append("吃了顿热的，情绪稳住不少")
    return Outcome(
        "今天不出门",
        [
            "把最后一点吃的煮成糊，一人分一碗。有人处理伤口，有人清点剩下的东西，有人只是躺在棚屋外晒太阳。",
            "什么都没做成，但所有人都活得像个人。这也很重要。",
        ],
        "good", notes, None, "campfire", "success", "没推进任何进度，但队伍稳住了",
    )


# ---------------------------------------------------------------- Day 3 求救线
def _d3_signal_a_lock(state: GameState) -> Optional[str]:
    return "没有镜面，爬上去也白爬" if state.mirror < 1 else None


def _d3_signal_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    if state.mirror >= 1:
        state.signal_progress += 1
        state.morale += 10
        return Outcome(
            "第一块反光面立起来了",
            [
                "爬上海崖花了两个钟头。镜面用石头卡进岩缝，调了十几次角度，才让它对准西南方向的航道。",
                "一道白亮的光斑落在海面上，随浪一晃一晃。有人看着那道光，忽然蹲下去，把脸埋进膝盖。",
            ],
            "good", ["装置完成一半", "队伍重新有了盼头"], None, "signal", "success",
            "反光面架好了，光能打到海上",
        )
    state.stamina -= 1
    lose_morale(state, 12)
    return Outcome(
        "没有能反光的东西",
        ["爬到崖顶才发现手上没有任何反光材料。风把衣服吹得贴身，人在崖边站不住。白爬两趟，谁也没说话。"],
        "bad", ["没有镜面，装置立不起来"], None, "signal", "fail", "没有镜面，白爬一趟",
    )


def _d3_signal_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    state.food += 2
    state.water += 2
    state.wood += 2
    notes = ["把能囤的都囤了"]
    paras = ["决定走求救线之后，第一件事不是修装置，是保证修装置的人还有力气。你们分头找水、找吃的、拾柴。"]
    evt = ctx.draw_common(0.55)
    if evt:
        paras.append(evt.text)
        notes += evt.notes
    _scavenge_bonus(state, ctx, notes)
    return Outcome(
        "先喂饱再干活", paras, "neutral", notes, None,
        evt.illust if evt else "forest",
        "mixed" if evt and not evt.good else "success",
        "物资补了一轮，够撑几天",
    )


def _d3_signal_c_lock(state: GameState) -> Optional[str]:
    need = _craft_cost(state, 2)
    return "木材不足，至少需要 %d 份" % max(1, need) if state.wood < max(1, need) else None


def _d3_signal_c(state: GameState, ctx: ActionCtx) -> Outcome:
    need = _craft_cost(state, 2)
    state.stamina -= 1
    state.wood -= min(need, state.wood)
    state.shelter = True
    state.morale += 5
    notes = ["营地围栏补齐：夜里野兽进不来"]
    if need < 2:
        notes.append("【巧手】旧料拼接，省下一份木料")
    return Outcome(
        "把所有缝都堵上",
        ["围栏补到一人高，缝隙用石块和藤条塞死。做完之后绕着营地走一圈，风进来的时候会打旋，但吹不透。"],
        "good", notes, None, "shelter", "success", "营地加固完成",
    )


# ---------------------------------------------------------------- Day 3 木筏线
def _d3_raft_a_lock(state: GameState) -> Optional[str]:
    if state.wood < 2:
        return "木材不足，至少需要 2 份"
    if state.vine < 1:
        return "藤蔓不足，先去砍藤"
    return None


def _d3_raft_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    wood_need = _craft_cost(state, 2)
    vine_need = _craft_cost(state, 1)
    if state.wood >= max(1, wood_need) and state.vine >= max(1, vine_need):
        state.wood -= wood_need
        state.vine -= vine_need
        state.raft_progress += 1
        notes = ["木筏铺完第一层"]
        if wood_need < 2 or vine_need < 2:
            notes.append("【巧手】绳结改法，材料省下一截")
        return Outcome(
            "第一层铺完",
            [
                "八根主木并排，两根横梁压上去，用藤一圈圈勒死。勒到第三圈，藤就出水，手心里全是绿的。",
                "抬起来试了试，能承住一个人的重量。还远远不够，但这是这座岛上第一次，你们造出了比石头更有用的东西。",
            ],
            "good", notes, None, "raft", "success", "木筏铺完第一层，能承重了",
        )
    state.stamina -= 1
    lose_morale(state, 9)
    return Outcome(
        "材料差得远",
        ["木头不够，藤也不够。忙了一整天，只在地上摆出一个大概的形状，连抬都抬不起来。"],
        "bad", ["进度没有推进"], None, "raft", "fail", "材料不够，等于白忙",
    )


def _d3_raft_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    state.wood += 3
    state.vine += 2
    state.water += 2
    notes = ["扛回湿木和长藤", "顺手灌了两壶山涧水"]
    paras = ["为了木筏，今天只干一件事：把材料搬回来。木头湿，比看上去重一倍，两个人抬一根，走十步歇一次。"]
    if ctx.rng.chance(0.5):
        state.water += 1
        paras.append("回程绕到水潭，灌满了一壶滤过的水。")
        notes.append("顺手补了水")
    else:
        gain_food(state, 1)
        paras.append("半路遇到一丛野果，边走边分着吃了。")
        notes.append("顺手填了点东西进肚子")
    evt = ctx.draw_common(0.45)
    if evt:
        paras.append(evt.text)
        notes += evt.notes
    _scavenge_bonus(state, ctx, notes)
    return Outcome(
        "来回六趟", paras, "neutral", notes, None,
        evt.illust if evt else "forest",
        "mixed" if evt and not evt.good else "success",
        "材料堆起来了，人快废了",
    )


def _d3_raft_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.morale += 9
    notes = list(treat_injury(state))
    notes.append("有人睡了一整个下午")
    return Outcome(
        "停工一天",
        ["木筏不动，人得动。今天谁都不许提进度，只处理伤口、洗衣服、把湿透的鞋烤干。"],
        "good", notes, None, "campfire", "success", "进度停了一天，人缓过来了",
    )


# ---------------------------------------------------------------- Day 4 求救线
def _d4_signal_a_lock(state: GameState) -> Optional[str]:
    return "镜面不够，装不了第二块" if state.mirror < 1 else None


def _d4_signal_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    if state.mirror >= 1 and state.signal_progress >= 1:
        state.mirror -= 1
        state.signal_progress += 1
        state.morale += 8
        return Outcome(
            "第二块反光面接上",
            [
                "把第二块镜子斜着卡进第一块的背光面，两道光叠在一起，海面上那道亮线粗了一倍，""远得连自己都不敢信。",
                "现在只要天气给一条缝，光就能出去。",
            ],
            "good", ["装置完成：光能打到远海"], None, "signal", "success",
            "装置拼完了，只等天气给缝",
        )
    state.stamina -= 1
    lose_morale(state, 8)
    return Outcome(
        "缺一块就成不了",
        ["架子搭起来了，但第二块反光面没有。单块镜子的光斑太弱，隔着浪看就是一小点白。"],
        "bad", ["装置还差一块镜面"], None, "signal", "fail", "还差一块镜面，装置不完整",
    )


def _d4_signal_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    state.wood += 3
    state.water += 2
    notes = ["把底座压死"]
    if ctx.rng.chance(0.55):
        state.signal_stable = True
        notes.append("用大石和木楔把架子顶住了")
        text = [
            "从沙滩往上搬石头，一趟一趟，肩膀磨破了皮。大石头压在底座四角，木楔塞进缝里敲紧，"
            "推翻都推不动。",
            "风暴要是真来，这东西大概率还在。",
        ]
        verdict = "success"
        head = "底座压死了，风也推不倒"
    else:
        state.morale -= 4
        notes.append("石头太重，搬了一半就搬不动了")
        text = [
            "石头太重，搬到半山腰就搬不动了，只能先堆在路边。架子还是原来的样子，风一大就晃。",
        ]
        verdict = "mixed"
        head = "石头没搬完，架子还是晃"
    return Outcome("搬石头上高地", text, "neutral", notes, None, "signal", verdict, head)


def _d4_signal_c(state: GameState, ctx: ActionCtx) -> Outcome:
    if state.fever or state.injury:
        notes = list(treat_injury(state))
        state.morale += 6
        return Outcome(
            "先救人",
            ["今天什么都不做，守着发烧的那个。湿布换了几十条，水烧开了又凉。到傍晚，人终于睁眼认人了。"],
            "good", notes, None, "campfire", "success", "把人从发烧里拉回来了",
        )
    state.morale += 13
    notes = ["把心里的话说开了"]
    return Outcome(
        "把话说开",
        ["围着火坐了一夜，把没说的话都说了。有人承认自己怕，有人说自己早就想放弃。说完之后，反而没人提放弃。"],
        "good", notes, None, "campfire", "success", "队伍情绪回来了",
    )


# ---------------------------------------------------------------- Day 4 木筏线
def _d4_raft_a_lock(state: GameState) -> Optional[str]:
    need = _craft_cost(state, 2)
    if state.wood < max(1, need):
        return "木材不足，至少需要 %d 份" % max(1, need)
    if state.vine < 1:
        return "藤蔓不足，至少需要 1 份"
    return None


def _d4_raft_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    wood_need = _craft_cost(state, 2)
    vine_need = _craft_cost(state, 2)
    if state.wood >= max(1, wood_need) and state.vine >= max(1, vine_need):
        state.wood -= wood_need
        state.vine -= vine_need
        state.raft_progress += 1
        notes = ["第二层铺完，木筏有厚度了"]
        if wood_need < 2 or vine_need < 2:
            notes.append("【巧手】用旧船板替换，少砍两根")
        return Outcome(
            "第二层压上去",
            [
                "第二层横铺在第一层上，方向交叉，缝隙用碎木塞满。抬起来的时候，八个人才抬得动——其实是三个人，"
                "但你感觉像八个人。",
                "现在它已经不像一堆木头了。它像一艘船。",
            ],
            "good", notes, None, "raft", "success", "木筏有了厚度，接近能下水",
        )
    state.stamina -= 1
    lose_morale(state, 8)
    return Outcome(
        "又卡在材料上",
        ["第二层只铺了一半，木头就没了。半成品的筏子架在石头上，像一只没长齐翅膀的鸟。"],
        "bad", ["进度没有推进"], None, "raft", "fail", "还是缺料，进度卡住",
    )


def _d4_raft_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    state.vine += 3
    state.wood += 1
    state.water += 2
    notes = ["藤条备足", "背回两壶水"]
    if ctx.rng.chance(0.45):
        state.raft_progress += 1
        notes.append("顺手加固了接缝，进度也推进了")
        head = "藤条备足，还顺手推进了进度"
        verdict = "success"
    else:
        head = "藤条备够了，进度没动"
        verdict = "mixed"
    return Outcome(
        "去砍最韧的藤",
        [
            "砍藤要挑拇指粗、皮发暗的那种，一扯不断，一折有响。手上磨出的泡破了，缠着布继续扯。",
            "拖回来一大捆，够把整只筏子再勒三遍。",
        ],
        "neutral", notes, None, "raft", verdict, head,
    )


def _d4_raft_c(state: GameState, ctx: ActionCtx) -> Outcome:
    notes = list(treat_injury(state))
    state.morale += 8
    notes.append("把湿衣服全烤干了")
    return Outcome(
        "今天不下水",
        ["停工一天。有人处理伤口，有人把浸透的衣服挂在火边烤，烤出一层白盐。"],
        "good", notes, None, "campfire", "success", "人缓过来了，进度没动",
    )


# ---------------------------------------------------------------- Day 5 求救线
def _d5_signal_a_lock(state: GameState) -> Optional[str]:
    return "装置还没立起来，没什么可修" if state.signal_progress < 1 else None


def _d5_signal_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    if ctx.rng.chance(0.6):
        state.signal_stable = True
        state.morale += 6
        return Outcome(
            "把歪掉的架子掰回来",
            [
                "架子歪了大概二十度，镜面还挂着，只裂了一角。三个人顶住架子，一个人把石头重新塞进底座，"
                "手指被夹出淤血。",
                "扶正之后，光斑又落回海面上。这次用木楔把四角全部塞死。",
            ],
            "good", ["装置扶正并加固"], None, "signal", "success", "架子扶正了，也加固了",
        )
    state.signal_progress = max(0, state.signal_progress - 1)
    lose_morale(state, 12)
    return Outcome(
        "镜面碎了",
        [
            "架子倒下来的时候，镜面磕在岩石上，裂成三块。你跪下去一片片捡，手指被割开，血滴在碎片上。",
            "还能拼，但要重新来一次。",
        ],
        "bad", ["进度退回去了"], None, "signal", "fail", "镜面碎了，进度倒退",
    )


def _d5_signal_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    rate = _scavenge_rate(state, 0.5)
    if ctx.rng.chance(rate):
        state.mirror += 1
        state.wood += 1
        state.water += 1
        notes = ["又摸到一块能用的镜面", "石洼里存着一汪雨水"]
        _scavenge_bonus(state, ctx, notes)
        return Outcome(
            "礁盘上还有一块",
            [
                "退潮之后，外侧礁盘露了出来。走过去要趟到腰深的浪里，脚底全是滑的藤壶。",
                "在礁盘背面，半埋在沙里的车窗玻璃还完整。撬出来的时候，所有人都松了一口气。",
            ],
            "good", notes, None, "crate", "success", "备用镜面到手",
        )
    state.hp -= 1
    notes = ["被浪推倒，膝盖磕在礁石上"]
    return Outcome(
        "浪把人拍回来了",
        ["走到一半，一道浪从侧面推过来，人直接被拍到礁石上。膝盖立刻肿了，只能退回岸边。"],
        "bad", notes, None, "storm", "fail", "被浪打回来，膝盖伤了",
    )


def _d5_signal_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.morale += 16
    notes = ["把两个人拉回同一条线上"]
    state_paras = [
        "有人已经两天没主动说话了。你把人叫到火边，把话说得很直：我们没有第二条路，要么一起把这件事做完，要么一起烂在这里。",
        "沉默了很久，有人先点头。",
    ]
    return Outcome("按住队伍", state_paras, "good", notes, None, "campfire", "success", "队伍重新拧在一起")


# ---------------------------------------------------------------- Day 5 木筏线
def _d5_raft_a_lock(state: GameState) -> Optional[str]:
    return "还没开始造，谈不上抢救" if state.raft_progress < 1 else None


def _d5_raft_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    if ctx.rng.chance(0.6):
        notes = ["把筏子抢回高处"]
        if ctx.rng.chance(0.5):
            state.raft_progress = max(0, state.raft_progress - 1)
            notes.append("一层木头被浪卷走")
            return Outcome(
                "抢回来了，代价不小",
                [
                    "凌晨的浪把筏子掀翻，半只陷进沙里。三个人顶着浪去拖，绳结全松了，一层木头已经被卷出去老远。",
                    "拖回来之后，得重新铺那一层。",
                ],
                "bad", notes, None, "raft", "mixed", "筏子抢回来了，但掉了一层",
            )
        state.morale += 4
        return Outcome(
            "抢回来了，一根没少",
            [
                "浪来的时候藤还没松。三个人死死压住筏头，等水退下去再一寸寸拖回高处。",
                "检查了三遍，一根木头都没丢。",
            ],
            "good", notes, None, "raft", "success", "筏子保住了，完好无损",
        )
    state.raft_progress = max(0, state.raft_progress - 1)
    lose_morale(state, 12)
    return Outcome(
        "眼睁睁看着它散架",
        ["浪一层层打上来，藤被拉断的声音很脆。等天亮了，筏子散成一堆木头，摊在沙滩上，像一件被拆开的旧家具。"],
        "bad", ["进度倒退"], None, "raft", "fail", "筏子散架了，进度倒退",
    )


def _d5_raft_b_lock(state: GameState) -> Optional[str]:
    if state.wood < 2:
        return "木材不足，至少需要 2 份"
    if state.vine < 2:
        return "藤蔓不足，至少需要 2 份"
    return None


def _d5_raft_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    wood_need = _craft_cost(state, 2)
    vine_need = _craft_cost(state, 2)
    if state.wood >= max(1, wood_need) and state.vine >= max(1, vine_need):
        state.wood -= wood_need
        state.vine -= vine_need
        state.raft_progress += 1
        state.water += 1
        notes = ["第三层铺完，第一次推下水没散", "顺路背回一壶水"]
        if wood_need < 2 or vine_need < 2:
            notes.append("【巧手】拿旧船板替了两根主木")
        return Outcome(
            "最后一层铺完，推下水试了试",
            [
                "第三层铺完，用撬棍把它推下浅滩。两个人爬上去，用长木当桨。它沉了三分之一，但没散。",
                "划出去二十米再划回来，上岸时三个人都在笑，笑得有点难看，但是真的在笑。",
            ],
            "good", notes, None, "raft", "success", "木筏能浮了，也不再往里漏水",
        )
    state.stamina -= 1
    lose_morale(state, 9)
    return Outcome(
        "还差一层，浪却起来了",
        ["铺到一半，木头又不够。半成品架在石头上，浪一打就晃，只能先拖回高处。"],
        "bad", ["进度没有推进"], None, "raft", "fail", "还差一层，今天没铺完",
    )


def _d5_raft_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.morale += 16
    notes = ["把话说开，队伍稳住了"]
    return Outcome(
        "按住队伍",
        [
            "有人把工具扔在沙上，说不干了。你没有骂，只是坐着，等他把话说完。",
            "最后他自己把工具捡了起来。",
        ],
        "good", notes, None, "campfire", "success", "队伍重新拧在一起",
    )


# ---------------------------------------------------------------- Day 6 求救线
def _d6_signal_a_lock(state: GameState) -> Optional[str]:
    if state.signal_progress >= 1 or state.mirror >= 1:
        return None
    return "既没立过装置，也没有镜面，今天补不出来"


def _d6_signal_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 3
    if state.signal_progress >= SCORE["signal_ready"]:
        state.signal_stable = True
        state.morale += 8
        return Outcome(
            "把每一处都钉死",
            [
                "最后一天，把整个架子拆开重装一遍。每根木头用石头压死，每个接缝塞进木楔，"
                "镜面用布条裹住边缘再卡进槽里。",
                "做完之后站在下面摇了摇，纹丝不动。",
            ],
            "good", ["装置加固到极限：风暴里也能撑住"], None, "signal", "success",
            "装置钉死了，风撼不动",
        )
    if state.signal_progress == 1:
        state.signal_progress += 1
        state.signal_stable = True
        state.hp -= 1
        lose_morale(state, 8)
        return Outcome(
            "一天之内把缺的全补上",
            [
                "缺的那块镜面重新磨边卡进槽，架子拆开重装，每根木头用石头压死，每个接缝塞木楔。"
                "从天亮干到天黑，中间没有人吃东西。",
                "天黑之前它终于站直了。有人直接坐在地上，手一直在抖。",
            ],
            "neutral", ["装置补完并加固", "代价：生命 -1，所有人脱力"], None, "signal", "mixed",
            "最后一天把装置补齐了，人快垮了",
        )
    if state.mirror >= 1:
        state.mirror -= 1
        state.signal_progress = SCORE["signal_ready"]
        state.signal_stable = True
        state.hp -= 2
        lose_morale(state, 12)
        return Outcome(
            "一天之内把整套立起来",
            [
                "镜面一直躺在包里，到最后一个白天才被拿出来。从砍架到装镜面，所有工序压进十几个小时。",
                "天黑之前，它真的站起来了，两块镜面都上了架，底座用石头压死。代价是所有人都脱了形。",
            ],
            "neutral", ["装置一天之内补齐并加固", "代价：生命 -2，士气重挫"], None, "signal", "mixed",
            "一天之内把整套立了起来，人快垮了",
        )
    state.morale -= 6
    return Outcome(
        "什么都补不出来",
        ["没有镜面，也没有现成的架子。这一天只能在风里干坐着，看着云一层层压下来。"],
        "bad", ["装置做不出来"], None, "signal", "fail", "什么都补不出来",
    )


def _d6_signal_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    state.food += 2
    state.water += 3
    notes = ["把能装的都装满了"]
    evt = ctx.draw_common(0.4)
    paras = ["风暴要来，最后一天全用来囤东西。储水器灌到溢出来，能吃的一律塞进防水袋。"]
    if evt:
        paras.append(evt.text)
        notes += evt.notes
    _scavenge_bonus(state, ctx, notes)
    return Outcome(
        "能装多少装多少", paras, "neutral", notes, None,
        evt.illust if evt else "crate",
        "mixed" if evt and not evt.good else "success",
        "物资堆到顶了",
    )


def _d6_signal_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.morale += 10
    notes = list(treat_injury(state))
    if has_ability(state, "dawn"):
        notes.append("【报晓】风势今晚会短暂转小，明天有一段窗口")
    return Outcome(
        "守最后一夜",
        [
            "没有人睡得着。你们轮流守在装置下面，火不敢灭，话也不多。",
            "天快亮的时候，风忽然停了。整座岛安静得可怕。",
        ],
        "good", notes, None, "campfire", "success", "守到天亮，风停了一瞬",
    )


# ---------------------------------------------------------------- Day 6 木筏线
def _d6_raft_a_lock(state: GameState) -> Optional[str]:
    return "还差一层，现在推下去只会散" if state.raft_progress < SCORE["raft_full"] else None


def _d6_raft_b_lock(state: GameState) -> Optional[str]:
    return "筏子还没成型，加固也没意义" if state.raft_progress < SCORE["raft_ready"] else None


def _d6_raft_a(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    return Outcome(
        "推它下水",
        [
            "今天出海。所有人把剩下的东西搬上筏子，绳结最后检查一遍，然后一起把它推进浪里。",
            "筏子沉了三分之一，但没有散。你们爬上去，用长木撑离沙滩。",
        ],
        "good", ["赶在风暴登陆前离岛"], "raft_escape", "raft", "success", "在风暴前离岛",
    )


def _d6_raft_b(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    state.raft_reinforced = True
    state.high_risk_sail = True
    state.water += 1
    state.morale -= 6
    return Outcome(
        "再赌一夜",
        [
            "所有藤条重新勒一遍，缝隙灌进熬稠的树脂，四角加绑浮木。做完这些，天已经黑了。",
            "明天风暴正面登陆。要在这时候下水，等于自己走进浪里——但筏子现在是这七天里最结实的样子。",
        ],
        "neutral", ["木筏加固完成，但要在风暴里下水"], None, "raft", "mixed", "筏子加固了，明天正撞风暴",
    )


def _d6_raft_c(state: GameState, ctx: ActionCtx) -> Outcome:
    state.stamina -= 2
    state.route = "signal"
    if state.mirror < 1:
        state.mirror += 1
    state.signal_progress = max(1, state.signal_progress)
    state.signal_stable = False
    lose_morale(state, 14)
    return Outcome(
        "最后一刻改主意",
        [
            "你算了一遍浪高，决定放弃出海，转去高地架信号。这个决定说出口的时候，没有人应声。",
            "装置是当天下午草草立起来的，架子是斜的，镜面只用一块。所有人都知道：来不及加固了。",
        ],
        "bad", ["临时改走求救线", "装置没有加固，明天全看运气"], None, "signal", "mixed",
        "临时改线，装置立得歪歪扭扭",
    )


# ---------------------------------------------------------------- 行动表
DAY_ACTIONS: Dict[int, List[Action]] = {
    1: [
        Action("d1-a", "钻进林子找吃的和柴", "离沙滩最近的补给", "体力 -2", 2, "forest", _d1_a),
        Action("d1-b", "去水潭取水", "没煮过的水，喝了会闹肚子", "体力 -1", 1, "pool", _d1_b),
        Action("d1-c", "搭一间能挡风的棚屋", "需要 1 份木材", "体力 -3，木材 -1", 3, "shelter", _d1_c, _d1_c_lock),
    ],
    2: [
        Action("d2-a", "深入雨林，拖回硬木和藤", "越往里越危险，收成也越好", "体力 -3", 3, "forest", _d2_a),
        Action("d2-b", "趁退潮搜刮礁盘", "镜面是求救的唯一希望", "体力 -2", 2, "crate", _d2_b),
        Action("d2-c", "留在营地吃饭、处理伤口", "消耗 1 份食物", "食物 -1", 0, "campfire", _d2_c, _d2_c_lock),
    ],
}

ROUTE_ACTIONS: Dict[str, Dict[int, List[Action]]] = {
    "signal": {
        3: [
            Action("d3-signal-a", "登崖架起第一块反光面", "需要 1 块镜面", "体力 -2", 2, "signal", _d3_signal_a, _d3_signal_a_lock),
            Action("d3-signal-b", "先囤够水、食物和柴", "修装置的人也得吃饭", "体力 -2", 2, "forest", _d3_signal_b),
            Action("d3-signal-c", "把营地围栏补齐", "需要 2 份木材", "体力 -1，木材 -2", 1, "shelter", _d3_signal_c, _d3_signal_c_lock),
        ],
        4: [
            Action("d4-signal-a", "接上第二块反光面", "需要 1 块镜面", "体力 -2", 2, "signal", _d4_signal_a, _d4_signal_a_lock),
            Action("d4-signal-b", "搬石头上高地压底座", "决定装置扛不扛得住风", "体力 -3", 3, "signal", _d4_signal_b),
            Action("d4-signal-c", "停下来，先救人", "有伤有烧的时候最该选这个", "无消耗", 0, "campfire", _d4_signal_c),
        ],
        5: [
            Action("d5-signal-a", "抢修被吹歪的架子", "失败会掉一格进度", "体力 -3", 3, "signal", _d5_signal_a, _d5_signal_a_lock),
            Action("d5-signal-b", "趟浪去外侧礁盘找备用镜面", "危险，但装置不能没有备份", "体力 -3", 3, "crate", _d5_signal_b),
            Action("d5-signal-c", "把散了的人心按回去", "士气会决定明天还有几个人", "无消耗", 0, "campfire", _d5_signal_c),
        ],
        6: [
            Action("d6-signal-a", "把装置补完，每一处钉死", "装置立起来过才做得动", "体力 -3", 3, "signal", _d6_signal_a, _d6_signal_a_lock),
            Action("d6-signal-b", "最后一天疯狂囤物资", "风暴里出不了门", "体力 -2", 2, "crate", _d6_signal_b),
            Action("d6-signal-c", "守着装置过最后一夜", "顺手处理伤口、稳住情绪", "无消耗", 0, "campfire", _d6_signal_c),
        ],
    },
    "raft": {
        3: [
            Action("d3-raft-a", "扎木筏，铺完第一层", "需要 2 木材 + 1 藤蔓", "体力 -3", 3, "raft", _d3_raft_a, _d3_raft_a_lock),
            Action("d3-raft-b", "进林子砍树、扯藤", "把所有力气换成材料", "体力 -2", 2, "forest", _d3_raft_b),
            Action("d3-raft-c", "停工一天，养伤", "进度会停，但人不能垮", "无消耗", 0, "campfire", _d3_raft_c),
        ],
        4: [
            Action("d4-raft-a", "铺第二层，做出厚度", "需要 2 木材 + 2 藤蔓", "体力 -3", 3, "raft", _d4_raft_a, _d4_raft_a_lock),
            Action("d4-raft-b", "去砍最韧的藤", "藤是木筏的命", "体力 -2", 2, "forest", _d4_raft_b),
            Action("d4-raft-c", "停一天，把伤处理好", "带伤下水等于送命", "无消耗", 0, "campfire", _d4_raft_c),
        ],
        5: [
            Action("d5-raft-a", "浪把筏子掀了，去抢", "失败会掉一层进度", "体力 -3", 3, "raft", _d5_raft_a, _d5_raft_a_lock),
            Action("d5-raft-b", "铺最后一层，推下水试航", "需要 2 木材 + 2 藤蔓", "体力 -3", 3, "raft", _d5_raft_b, _d5_raft_b_lock),
            Action("d5-raft-c", "把散了的人心按回去", "士气会决定明天还有几个人", "无消耗", 0, "campfire", _d5_raft_c),
        ],
        6: [
            Action("d6-raft-a", "今天就走，推筏下水", "需要三层全铺完", "体力 -2", 2, "raft", _d6_raft_a, _d6_raft_a_lock),
            Action("d6-raft-b", "再赌一夜，加固到极限", "需要木筏已成型", "体力 -2", 2, "raft", _d6_raft_b, _d6_raft_b_lock),
            Action("d6-raft-c", "放弃出海，临时改架信号", "高风险：装置来不及加固", "体力 -2", 2, "signal", _d6_raft_c),
        ],
    },
}


def get_day_actions(state: GameState) -> List[Action]:
    if state.day >= 7 or state.phase != "day":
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
            "风暴比预想更早、更凶。高地上那阵横风扫过来的时候，用石头压住的底座被整块掀起，"
            "镜面在礁石上摔成粉末。你们看着唯一能向外说话的东西被雨冲走。\n\n"
            "雨下了两天两夜。第三天早上，海面平得像什么都没发生过。之后再也没有船经过这片水域。"
        )
    return (
        "直到风暴压到头顶，你们才意识到高地上什么都没有——没有反光材料，没有装置，"
        "也没有任何能被远处看见的东西。\n\n"
        "狂风把沙滩上的脚印抹平。你们喊哑了喉咙，海面始终空着。"
    )


def _raft_lost_text(state: GameState) -> str:
    return (
        "木筏刚推进浪里，第一道大浪就把它抬了起来。藤在海水里反复撕扯，接缝一处接一处崩开，"
        "木头一根根错位。有人死死拽着绳子，有人拼命往外舀水。\n\n"
        "可它还是在脚下散开了。冷水没过肩膀，沙滩越来越远，风暴里的海面吞掉了所有声音。"
    )


def _rescue_text(state: GameState) -> str:
    names = "、".join(member_name(m) for m in state.members)
    return (
        "风暴中间，云层短暂撕开一道缝，一束光落下来。高地上的反光面接住了它，把一道白亮的光斑"
        "甩到灰蒙蒙的海面上。\n\n"
        "远处巡逻船的瞭望手先看见的是那道光，然后才看见岛上的人。快艇顶着浪过来，"
        "把 %s 一个一个接上去。\n\n"
        "船开出去很远之后，你回头看了一眼那座岛。它安静下来了，像从来没有吞过人。" % names
    )


def _raft_escape_text(state: GameState) -> str:
    names = "、".join(member_name(m) for m in state.members)
    return (
        "海面颠得人胃里翻。木筏沉了三分之一，每一道浪打过来，所有人都要同时往外舀水。\n\n"
        "%s 轮流撑桨，谁都没松手。划到第二天下午，远处出现了一条货轮的灰线。\n\n"
        "你们被拉上甲板的时候，有人跪在甲板上没有起来。后来他说，那不是哭，是腿软。" % names
    )


ENDINGS: Dict[str, Ending] = {
    "rescue": Ending(
        "rescue", "救援抵达", "good", True,
        "好结局 · 光斑落在了对的人眼里",
        "求救线，装置完整（进度 2）且在最后被加固",
        "ship", _rescue_text,
    ),
    "raft_escape": Ending(
        "raft_escape", "木筏出逃", "good", True,
        "好结局 · 自己划出这片海",
        "木筏线，进度 3 且 Day6 直接出发，或加固后 Day7 下水",
        "raft", _raft_escape_text,
    ),
    "dehydration": Ending(
        "dehydration", "脱水而亡", "bad", True,
        "坏结局 · 淡水归零",
        "任意结算点淡水 ≤ 0（优先级 1）",
        "desolate",
        "储水器里最后一滴也倒不出来。喉咙干得像被砂纸磨过，视线一阵阵发黑。"
        "热浪裹着海风压下来，你们一个接一个倒在滚烫的沙上，再没有起来。",
    ),
    "starvation": Ending(
        "starvation", "饥饿倒下", "bad", True,
        "坏结局 · 食物归零",
        "任意结算点食物 ≤ 0（优先级 2）",
        "desolate",
        "能吃的全吃光了，包括那些本该留给明天的。饥饿把人的力气一点点抽走，"
        "最后连坐起来的力气都没有。有人开始嚼树皮，然后连嚼的力气也没了。",
    ),
    "injury_death": Ending(
        "injury_death", "重伤不治", "bad", True,
        "坏结局 · 伤口恶化，无人能救",
        "队伍带伤且生命 ≤ 0（优先级 3）",
        "wound",
        "伤口在潮湿的空气里发了炎，从红到紫，再到发黑。有人开始高烧，说着谁也不听懂的话，"
        "然后安静下来。剩下的人守了一夜，天亮时什么也没等到。",
    ),
    "split": Ending(
        "split", "分道扬镳", "bad", True,
        "坏结局 · 士气崩溃，队友离队",
        "任意结算点士气 ≤ 10（优先级 4）",
        "rift",
        "那天夜里，两个人收拾了自己那份食物，没有叫醒你。第二天早上沙滩上只剩三行脚印，"
        "其中两行朝着岛的另一头去了。\n\n"
        "你一个人坐在火堆边，火早就灭了。",
    ),
    "signal_lost": Ending(
        "signal_lost", "功亏一篑", "bad", False,
        "判定补充结局 · 求救线失败",
        "求救线，但装置不完整，或最后没有加固",
        "storm", _signal_lost_text,
    ),
    "raft_lost": Ending(
        "raft_lost", "木筏倾覆", "bad", False,
        "判定补充结局 · 木筏线失败",
        "木筏线，进度不足 3 或没有加固就下水",
        "storm", _raft_lost_text,
    ),
}


def ending_text(ending_id: str, state: GameState) -> str:
    text = ENDINGS[ending_id].text
    return text(state) if callable(text) else text


def _route_choice_text(route: str, state: GameState) -> str:
    """路线选择文案会带队员名字，所以按当前队伍现拼。"""
    a = member_name(state.members[0]) if state.members else "队员"
    b = member_name(state.members[1]) if len(state.members) > 1 else "另一个队员"
    if route == "signal":
        return (
            "你决定把重心放在求救上：爬上高地，用反光的东西朝海面喊话，等一艘恰好经过的船。\n\n"
            "%s 赞成，觉得这是唯一不用拿命去赌的办法；%s 担心风一起，架子撑不住。" % (a, b)
        )
    return (
        "你决定自己造筏子走：砍树、扯藤、捆扎，把命交给自己的手。\n\n"
        "%s 眼睛亮了一下，这正是他擅长的活；%s 没说话，只是看了一眼外面的浪。" % (a, b)
    )


def route_choices(state: GameState) -> List[dict]:
    return [
        {
            "route": "signal",
            "title": "爬上高地，发出求救信号",
            "subtitle": "赌有船经过",
            "illust": "signal",
            "text": _route_choice_text("signal", state),
        },
        {
            "route": "raft",
            "title": "砍树扎筏，自己划出去",
            "subtitle": "赌自己能撑到航线",
            "illust": "raft",
            "text": _route_choice_text("raft", state),
        },
    ]


ROUTE_CHOICES = route_choices(GameState())
