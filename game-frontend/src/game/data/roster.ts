/**
 * 角色名录与被动能力。
 *
 * 主角固定是奶娃（没有能力），另外两名队员从 6 名候选人里随机或自选。
 * 每个被动只作用在一个明确的结算点上，方便玩家"看得见因果"：
 *   巧手 → 建造少花材料        急救 → 包扎不耗绷带
 *   嗅探 → 找吃的多一份        机敏 → 搜刮更容易出货
 *   厚壳 → 士气掉得慢、能挡一次致命伤   报晓 → 夜里多恢复体力
 *
 * 数值与文案和桌面版 `game/roster.py` 一一对应，改一边要同步改另一边。
 */

export type MemberId = 'naifen' | 'nacha' | 'naigou' | 'naishu' | 'naidan' | 'naiji';
export type AbilityKey = 'craft' | 'medic' | 'forager' | 'scavenger' | 'tough' | 'dawn';

export interface AbilityDef {
  key: AbilityKey;
  name: string;
  /** 一句话说明，卡片上展示 */
  brief: string;
  /** 完整规则，选人页/图鉴展示 */
  detail: string;
}

export const ABILITIES: Record<AbilityKey, AbilityDef> = {
  craft: {
    key: 'craft',
    name: '巧手',
    brief: '建造与加工少花 1 份材料',
    detail: '搭棚屋、造木筏这类动手活，需要消耗的木材/藤蔓各减 1（至少 0）。',
  },
  medic: {
    key: 'medic',
    name: '急救',
    brief: '包扎不耗绷带，受伤掉血更少',
    detail: '处理伤口不消耗绷带；没有绷带时受伤只掉 1 点生命，而不是 2 点。',
  },
  forager: {
    key: 'forager',
    name: '嗅探',
    brief: '每次找到的食物多 1 份',
    detail: '所有获取食物的结算额外 +1；夜里野兽靠近时有 60% 被它提前赶走。',
  },
  scavenger: {
    key: 'scavenger',
    name: '机敏',
    brief: '搜刮成功率更高，常有意外收获',
    detail: '搜刮与探索类行动成功率 +15%；每次外出有 25% 额外捡到一份随机物资。',
  },
  tough: {
    key: 'tough',
    name: '厚壳',
    brief: '士气掉得更慢，能挡一次致命伤',
    detail: '士气损失减少 40%；生命第一次归零时保留 1 点生命，一局只触发一次。',
  },
  dawn: {
    key: 'dawn',
    name: '报晓',
    brief: '夜里多恢复体力，还能预报天气',
    detail: '每次过夜额外恢复 2 点体力，并在结算里预告第二天的风势。',
  },
};

export interface Member {
  id: MemberId;
  name: string;
  /** 身份标签：木工 / 救护 / 猎手 … */
  title: string;
  ability: AbilityKey;
  /** 立绘主色，用于卡片描边与 HUD 标签 */
  color: string;
  tagline: string;
  voice: string;
}

export const MEMBERS: Member[] = [
  {
    id: 'naifen',
    name: '奶粉',
    title: '木工',
    ability: 'craft',
    color: '#f0a9b4',
    tagline: '手上功夫最靠得住，遇上野兽就腿软',
    voice: '别催，这结得打三道才结实。',
  },
  {
    id: 'nacha',
    name: '奶察',
    title: '救护',
    ability: 'medic',
    color: '#6fa8d6',
    tagline: '会包扎会看天色，心里那根弦绷得最紧',
    voice: '先别动，我看看伤口深不深。',
  },
  {
    id: 'naigou',
    name: '奶狗',
    title: '猎手',
    ability: 'forager',
    color: '#e4c478',
    tagline: '鼻子比脑子快，闻到吃的就冲出去',
    voice: '那边有味儿——不对，是好几种味儿。',
  },
  {
    id: 'naishu',
    name: '奶鼠',
    title: '拾荒',
    ability: 'scavenger',
    color: '#e8d06c',
    tagline: '什么缝都敢钻，什么垃圾都能翻出用处',
    voice: '礁石底下还有东西，我钻进去看看。',
  },
  {
    id: 'naidan',
    name: '奶蛋',
    title: '苦力',
    ability: 'tough',
    color: '#eec660',
    tagline: '皮糙肉厚话不多，扛得住也劝得住',
    voice: '……没事。再来一趟也行。',
  },
  {
    id: 'naiji',
    name: '奶鸡',
    title: '守望',
    ability: 'dawn',
    color: '#e85c4c',
    tagline: '天亮得比谁都早，风一变就炸毛',
    voice: '风不对，今天的风不对。',
  },
];

export const MEMBER_IDS: MemberId[] = MEMBERS.map((member) => member.id);

export const MEMBER_BY_ID = Object.fromEntries(MEMBERS.map((member) => [member.id, member])) as Record<
  MemberId,
  Member
>;

export function abilityOf(memberId: MemberId): AbilityKey {
  return MEMBER_BY_ID[memberId].ability;
}

export function hasAbility(members: MemberId[], key: AbilityKey): boolean {
  return members.some((member) => abilityOf(member) === key);
}

export function abilityOwner(members: MemberId[], key: AbilityKey): MemberId | null {
  return members.find((member) => abilityOf(member) === key) ?? null;
}

export function memberName(memberId: MemberId): string {
  return MEMBER_BY_ID[memberId]?.name ?? '队员';
}

/** 从 6 人里抽两个不重复的队员（用游戏自己的确定性 RNG，存档可复现） */
export function randomPair(pick: <T>(items: readonly T[]) => T): MemberId[] {
  const first = pick(MEMBER_IDS);
  const rest = MEMBER_IDS.filter((id) => id !== first);
  return [first, pick(rest)];
}
