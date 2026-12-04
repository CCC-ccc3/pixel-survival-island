"""角色名录与被动能力。

主角固定是奶娃（无能力），另外两名队员从 6 名候选人里随机或自选。
每个候选人的被动都只作用在一个明确的结算点上，方便玩家"看得见因果"：
    巧手 → 建造少花材料        急救 → 包扎不耗绷带
    嗅探 → 找吃的多一份        机敏 → 搜刮更容易出货
    厚壳 → 士气掉得慢、能挡一次致命伤   报晓 → 夜里多恢复体力并预报天气
"""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

LEADER = "naiva"

# key 与 engine 里的判定一一对应，改名字要同步改 engine
ABILITIES: Dict[str, dict] = {
    "craft": {
        "name": "巧手",
        "brief": "建造与加工少花 1 份材料",
        "detail": "搭棚屋、造木筏这类动手活，需要消耗的木材/藤蔓各减 1（至少 0）。",
    },
    "medic": {
        "name": "急救",
        "brief": "包扎不耗绷带，受伤掉血更少",
        "detail": "处理伤口不消耗绷带；没有绷带时受伤只掉 1 点生命，而不是 2 点。",
    },
    "forager": {
        "name": "嗅探",
        "brief": "每次找到的食物多 1 份",
        "detail": "所有获取食物的结算额外 +1；夜里野兽靠近时有 60% 被它提前赶走。",
    },
    "scavenger": {
        "name": "机敏",
        "brief": "搜刮成功率更高，常有意外收获",
        "detail": "搜刮与探索类行动成功率 +15%；每次外出有 25% 额外捡到一份随机物资。",
    },
    "tough": {
        "name": "厚壳",
        "brief": "士气掉得更慢，能挡一次致命伤",
        "detail": "士气损失减少 40%；生命第一次归零时保留 1 点生命，一局只触发一次。",
    },
    "dawn": {
        "name": "报晓",
        "brief": "夜里多恢复体力，还能预报天气",
        "detail": "每次过夜额外恢复 2 点体力，并在结算里预告第二天的风势。",
    },
}

MEMBERS: Dict[str, dict] = {
    "naifen": {
        "name": "奶粉",
        "title": "木工",
        "ability": "craft",
        "color": (240, 169, 180),
        "tagline": "手上功夫最靠得住，遇上野兽就腿软",
        "voice": "别催，这结得打三道才结实。",
    },
    "nacha": {
        "name": "奶察",
        "title": "救护",
        "ability": "medic",
        "color": (111, 168, 214),
        "tagline": "会包扎会看天色，心里那根弦绷得最紧",
        "voice": "先别动，我看看伤口深不深。",
    },
    "naigou": {
        "name": "奶狗",
        "title": "猎手",
        "ability": "forager",
        "color": (228, 196, 120),
        "tagline": "鼻子比脑子快，闻到吃的就冲出去",
        "voice": "那边有味儿——不对，是好几种味儿。",
    },
    "naishu": {
        "name": "奶鼠",
        "title": "拾荒",
        "ability": "scavenger",
        "color": (232, 208, 108),
        "tagline": "什么缝都敢钻，什么垃圾都能翻出用处",
        "voice": "礁石底下还有东西，我钻进去看看。",
    },
    "naidan": {
        "name": "奶蛋",
        "title": "苦力",
        "ability": "tough",
        "color": (238, 198, 96),
        "tagline": "皮糙肉厚话不多，扛得住也劝得住",
        "voice": "……没事。再来一趟也行。",
    },
    "naiji": {
        "name": "奶鸡",
        "title": "守望",
        "ability": "dawn",
        "color": (232, 92, 76),
        "tagline": "天亮得比谁都早，风一变就炸毛",
        "voice": "风不对，今天的风不对。",
    },
}

MEMBER_IDS: List[str] = ["naifen", "nacha", "naigou", "naishu", "naidan", "naiji"]


def ability_key(member_id: str) -> Optional[str]:
    member = MEMBERS.get(member_id)
    return member["ability"] if member else None


def ability_meta(key: str) -> dict:
    return ABILITIES[key]


def member_name(member_id: str) -> str:
    return MEMBERS[member_id]["name"]


def member_by_ability(key: str, members) -> Optional[str]:
    """返回队里拥有该能力的角色 id；队伍里没有就返回 None。"""
    for mid in members:
        if ability_key(mid) == key:
            return mid
    return None


def has_ability(members, key: str) -> bool:
    return member_by_ability(key, members) is not None


def describe(member_id: str) -> Tuple[str, str, str]:
    """(名字, 能力名, 能力一句话)，给 UI 拼标签用。"""
    member = MEMBERS[member_id]
    ab = ABILITIES[member["ability"]]
    return member["name"], ab["name"], ab["brief"]


def random_pair(rng) -> List[str]:
    """从 6 人里抽两个不重复的队员。用游戏自己的确定性 RNG，存档可复现。"""
    first = rng.pick(MEMBER_IDS)
    rest = [m for m in MEMBER_IDS if m != first]
    second = rng.pick(rest)
    return [first, second]


__all__ = [
    "LEADER",
    "ABILITIES",
    "MEMBERS",
    "MEMBER_IDS",
    "ability_key",
    "ability_meta",
    "member_name",
    "member_by_ability",
    "has_ability",
    "describe",
    "random_pair",
]
