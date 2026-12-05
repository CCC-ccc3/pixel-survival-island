"""角色名录：7 个可选角色，每人一个正面能力 + 一个负面能力。

v3.0 改动：
- 奶娃 → 奶蛙，而且不再是固定主角：三人全部由玩家挑选，其中一人担任队长。
- 每个角色都有正面与负面各一条，负面是真的会咬人的（多耗水、多耗体力、
  受伤概率上升、不能干灵巧活、偷东西、睡不好）。
- `skills` 是派遣加成的依据：某张行动卡声明自己需要哪种本事，
  只要派去的人点得对，成功率就上去；点错人，负面就会放大。

能力全部只在一个出口生效（见 state.py），剧本里不直接改数值。
"""

from __future__ import annotations

from typing import Dict, List, Optional

# 队长士气比队员高 15 点，这条是硬规则，UI 与引擎都从这里取
CAPTAIN_MORALE_BONUS = 15

CHARACTERS: Dict[str, dict] = {
    "naiwa": {
        "name": "奶蛙",
        "title": "泅水",
        "color": (118, 206, 176),
        "plus": {
            "key": "amphibian",
            "name": "两栖",
            "brief": "取水、涉水类行动必成，夜里还能舔到露水",
            "detail": "所有 water / swim 类行动不掷骰，直接成；每晚额外补 1 份淡水。",
        },
        "minus": {
            "key": "chill",
            "name": "贪凉",
            "brief": "每晚多喝 1 份水，暴晒下最容易中暑",
            "detail": "夜间额外消耗 1 份淡水；在烈日下行动时中暑概率翻倍。",
        },
        "skills": {"water": 2, "swim": 2, "build": 1},
        "tagline": "在水里比在岸上自在，一上岸就开始找水喝",
        "voice": "别拉我，这道流我能过去。",
    },
    "naifen": {
        "name": "奶粉",
        "title": "木工",
        "color": (240, 169, 180),
        "plus": {
            "key": "craft",
            "name": "巧手",
            "brief": "建造与加工少花 1 份材料",
            "detail": "搭棚、扎筏、加固这类活，需要的木材与藤蔓各减 1（至少 0）。",
        },
        "minus": {
            "key": "slow",
            "name": "慢性子",
            "brief": "干什么都要多花一份体力",
            "detail": "由他参与的行动，体力消耗额外 +1。",
        },
        "skills": {"build": 2, "haul": 1},
        "tagline": "结要打三道，钉子要回两下，慢，但不出错",
        "voice": "别催，这结得打三道才结实。",
    },
    "nacha": {
        "name": "奶察",
        "title": "救护",
        "color": (111, 168, 214),
        "plus": {
            "key": "medic",
            "name": "急救",
            "brief": "包扎不耗绷带，还能压住中毒与高烧",
            "detail": "处理伤口不消耗绷带；每晚自动为一名伤病者做处置，中毒/高烧有概率被压下去。",
        },
        "minus": {
            "key": "frail",
            "name": "体弱",
            "brief": "自己恢复得慢，也容易病倒",
            "detail": "夜间体力恢复 -1；淋雨、受凉时生病概率翻倍。",
        },
        "skills": {"treat": 2, "forage": 1},
        "tagline": "所有人的伤口都经他的手，除了他自己那份",
        "voice": "先别动，我看看伤口深不深。",
    },
    "naigou": {
        "name": "奶狗",
        "title": "猎手",
        "color": (228, 196, 120),
        "plus": {
            "key": "forager",
            "name": "嗅探",
            "brief": "所有获得食物的结算多 1 份",
            "detail": "任何食物收益 +1；野兽靠近时有一半概率被它提前发现。",
        },
        "minus": {
            "key": "reckless",
            "name": "莽撞",
            "brief": "涉险行动更容易受伤",
            "detail": "在 hunt / climb / swim 类行动里，受伤概率 +15%。",
        },
        "skills": {"hunt": 2, "forage": 1, "climb": 1},
        "tagline": "鼻子比脑子快，闻到味儿就冲出去了",
        "voice": "那边有味儿——不对，是好几种味儿。",
    },
    "naishu": {
        "name": "奶鼠",
        "title": "拾荒",
        "color": (232, 208, 108),
        "plus": {
            "key": "scavenger",
            "name": "机敏",
            "brief": "搜刮成功率更高，常有意外收获",
            "detail": "scavenge / climb 类行动成功率 +15%；每次外出手上有 25% 概率多捡一样东西。",
        },
        "minus": {
            "key": "lightfinger",
            "name": "手快",
            "brief": "士气一低，手就不干净",
            "detail": "士气低于 40 时，偷取队内物资的概率翻倍。",
        },
        "skills": {"scavenge": 2, "climb": 1},
        "tagline": "什么缝都敢钻，什么垃圾都能翻出用处",
        "voice": "礁石底下还有东西，我钻进去看看。",
    },
    "naidan": {
        "name": "奶蛋",
        "title": "苦力",
        "color": (238, 198, 96),
        "plus": {
            "key": "tough",
            "name": "厚壳",
            "brief": "士气掉得慢，能替自己挡一次致命伤",
            "detail": "士气损失 -40%；自己生命第一次归零时保留 1 点，一局一次。",
        },
        "minus": {
            "key": "clumsy",
            "name": "迟缓",
            "brief": "干不了细活，体力上限也低",
            "detail": "不能单独执行 scavenge / climb 这类灵巧行动；个人体力储备 -2。",
        },
        "skills": {"haul": 2, "build": 1},
        "tagline": "皮糙肉厚话不多，扛得住也劝得住",
        "voice": "……没事。再来一趟也行。",
    },
    "naiji": {
        "name": "奶鸡",
        "title": "守望",
        "color": (232, 92, 76),
        "plus": {
            "key": "dawn",
            "name": "报晓",
            "brief": "值夜不困，还能预报第二天的风",
            "detail": "由它值夜不消耗体力、也不会睡着；每次值夜额外 +2 团队体力，并预告天气。",
        },
        "minus": {
            "key": "jittery",
            "name": "神经质",
            "brief": "士气一低就整夜睡不着",
            "detail": "士气低于 40 时夜间自身体力 -1；在恐慌类事件里士气额外 -3。",
        },
        "skills": {"watch": 2, "navigate": 1},
        "tagline": "天亮得比谁都早，风一变就炸毛",
        "voice": "风不对，今天的风不对。",
    },
}

CHARACTER_IDS: List[str] = [
    "naiwa",
    "naifen",
    "nacha",
    "naigou",
    "naishu",
    "naidan",
    "naiji",
]

# 向后兼容旧代码里的名字
MEMBER_IDS = CHARACTER_IDS
MEMBERS = CHARACTERS
LEADER = "naiwa"

# 本事的中文名，派遣面板要显示「需要：建造」
SKILL_LABELS = {
    "water": "取水",
    "swim": "涉水",
    "build": "建造",
    "haul": "搬运",
    "hunt": "狩猎",
    "forage": "采集",
    "scavenge": "搜刮",
    "climb": "攀爬",
    "treat": "医护",
    "watch": "值守",
    "navigate": "辨向",
}


def char(member_id: str) -> dict:
    return CHARACTERS[member_id]


def char_name(member_id: str) -> str:
    return CHARACTERS[member_id]["name"]


# 兼容旧名
member_name = char_name


def plus_of(member_id: str) -> dict:
    return CHARACTERS[member_id]["plus"]


def minus_of(member_id: str) -> dict:
    return CHARACTERS[member_id]["minus"]


def plus_key(member_id: str) -> str:
    return CHARACTERS[member_id]["plus"]["key"]


def minus_key(member_id: str) -> str:
    return CHARACTERS[member_id]["minus"]["key"]


def skill_score(member_id: str, skill: Optional[str]) -> int:
    """这个人在某项本事上有多少分（0 = 不对口，1 = 顺手，2 = 本行）。"""
    if not skill:
        return 0
    return int(CHARACTERS[member_id]["skills"].get(skill, 0))


def best_for(skill: str, members: List[str]) -> Optional[str]:
    """在这几个人里挑最对口的一个，派遣面板默认推荐它。"""
    best, best_score = None, 0
    for mid in members:
        score = skill_score(mid, skill)
        if score > best_score:
            best, best_score = mid, score
    return best


def random_trio(rng) -> List[str]:
    """从 7 人里抽 3 个不重复的，用游戏自己的确定性 RNG。"""
    pool = list(CHARACTER_IDS)
    picked: List[str] = []
    for _ in range(3):
        choice = rng.pick(pool)
        picked.append(choice)
        pool.remove(choice)
    return picked


def describe(member_id: str):
    """(名字, 正面能力名, 正面一句话, 负面能力名, 负面一句话)"""
    c = CHARACTERS[member_id]
    return (
        c["name"],
        c["plus"]["name"],
        c["plus"]["brief"],
        c["minus"]["name"],
        c["minus"]["brief"],
    )


__all__ = [
    "CAPTAIN_MORALE_BONUS",
    "CHARACTERS",
    "CHARACTER_IDS",
    "MEMBER_IDS",
    "MEMBERS",
    "LEADER",
    "SKILL_LABELS",
    "char",
    "char_name",
    "member_name",
    "plus_of",
    "minus_of",
    "plus_key",
    "minus_key",
    "skill_score",
    "best_for",
    "random_trio",
    "describe",
]
