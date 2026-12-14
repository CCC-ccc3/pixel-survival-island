/**
 * 角色名录：7 个可选角色，每人一个正面能力 + 一个负面能力。
 *
 * 与桌面版 `game/roster.py` 逐字段对应；`skills` 是派遣加成的依据，
 * 行动卡声明自己需要哪种本事，派对了人成功率就上去。
 */

export const CAPTAIN_SAN_BONUS = 15;

export type MemberId = 'naiwa' | 'naifen' | 'nacha' | 'naigou' | 'naishu' | 'naidan' | 'naiji';

export type SkillKey =
  | 'water'
  | 'swim'
  | 'build'
  | 'haul'
  | 'hunt'
  | 'forage'
  | 'scavenge'
  | 'climb'
  | 'treat'
  | 'watch'
  | 'navigate';

export interface AbilityDef {
  key: string;
  name: string;
  brief: string;
  detail: string;
}

export interface CharacterDef {
  id: MemberId;
  name: string;
  title: string;
  color: string;
  plus: AbilityDef;
  minus: AbilityDef;
  skills: Partial<Record<SkillKey, number>>;
  tagline: string;
  voice: string;
}

const RAW: Array<Omit<CharacterDef, 'id' | 'color'> & { color: [number, number, number] }> = [
  {
    name: '奶蛙',
    title: '泅水',
    color: [118, 206, 176],
    plus: { key: 'amphibian', name: '两栖', brief: '取水、涉水类行动必成，夜里还能舔到露水', detail: '所有 water / swim 类行动不掷骰，直接成；每晚额外补 1 份淡水。' },
    minus: { key: 'chill', name: '贪凉', brief: '每晚多喝 1 份水，暴晒下最容易中暑', detail: '夜间额外消耗 1 份淡水；中暑类判定概率翻倍。' },
    skills: { water: 2, swim: 2, build: 1 },
    tagline: '在水里比在岸上自在，一上岸就开始找水喝',
    voice: '别拉我，这道流我能过去。',
  },
  {
    name: '奶粉',
    title: '木工',
    color: [240, 169, 180],
    plus: { key: 'craft', name: '巧手', brief: '建造与加工少花 1 份材料', detail: '搭棚、扎筏、加固这类活，需要的木材与藤蔓各减 1（至少 0）。' },
    minus: { key: 'slow', name: '慢性子', brief: '干什么都要多花一份体力', detail: '由他参与的行动，体力消耗额外 +1。' },
    skills: { build: 2, haul: 1 },
    tagline: '结要打三道，钉子要回两下，慢，但不出错',
    voice: '别催，这结得打三道才结实。',
  },
  {
    name: '奶察',
    title: '救护',
    color: [111, 168, 214],
    plus: { key: 'medic', name: '急救', brief: '包扎不耗绷带，还能压住中毒与高烧', detail: '处理伤口不消耗绷带；每次白天行动后自动为一名伤病者做处置（伤口 / 中毒 / 高烧），有 25% 概率顾不过来。' },
    minus: { key: 'frail', name: '体弱', brief: '自己恢复得慢，也容易病倒', detail: '夜间队伍体力恢复 -1；生病类判定概率翻倍。' },
    skills: { treat: 2, forage: 1 },
    tagline: '所有人的伤口都经他的手，除了他自己那份',
    voice: '先别动，我看看伤口深不深。',
  },
  {
    name: '奶狗',
    title: '猎手',
    color: [228, 196, 120],
    plus: { key: 'forager', name: '嗅探', brief: '所有获得食物的结算多 1 份', detail: '任何食物收益 +1；野兽靠近时有一半概率被它提前发现。' },
    minus: { key: 'reckless', name: '莽撞', brief: '涉险行动更容易受伤', detail: '在 hunt / climb / swim 类行动里，受伤概率 +15%。' },
    skills: { hunt: 2, forage: 1, climb: 1 },
    tagline: '鼻子比脑子快，闻到味儿就冲出去了',
    voice: '那边有味儿——不对，是好几种味儿。',
  },
  {
    name: '奶鼠',
    title: '拾荒',
    color: [232, 208, 108],
    plus: { key: 'scavenger', name: '机敏', brief: '搜刮成功率更高，常有意外收获', detail: 'scavenge / climb 类行动成功率 +15%；每次外出手上有 25% 概率多捡一样东西。' },
    minus: { key: 'lightfinger', name: '手快', brief: 'SAN一低，手就不干净', detail: 'SAN低于 40 时，偷取队内物资的概率翻倍。' },
    skills: { scavenge: 2, climb: 1 },
    tagline: '什么缝都敢钻，什么垃圾都能翻出用处',
    voice: '礁石底下还有东西，我钻进去看看。',
  },
  {
    name: '奶蛋',
    title: '苦力',
    color: [238, 198, 96],
    plus: { key: 'tough', name: '厚壳', brief: 'SAN掉得慢，能替自己挡一次致命伤', detail: 'SAN损失 -40%；自己生命第一次归零时保留 1 点，一局一次。' },
    minus: { key: 'clumsy', name: '迟缓', brief: '干不了细活，体力上限也低', detail: '不能单独执行 scavenge / climb 这类灵巧行动；队伍体力上限 -2。' },
    skills: { haul: 2, build: 1 },
    tagline: '皮糙肉厚话不多，扛得住也劝得住',
    voice: '……没事。再来一趟也行。',
  },
  {
    name: '奶鸡',
    title: '守望',
    color: [232, 92, 76],
    plus: { key: 'dawn', name: '报晓', brief: '值夜不困，天亮了比谁都先醒', detail: '由它值夜不消耗体力、也不会睡着；拦下夜间事件的成功率 85%（其他人 60%）；只要它在队里，全队次日额外 +2 体力。' },
    minus: { key: 'jittery', name: '神经质', brief: 'SAN一低就整夜睡不着', detail: 'SAN低于 40 时夜间队伍体力恢复 -1。' },
    skills: { watch: 2, navigate: 1 },
    tagline: '天亮得比谁都早，风一变就炸毛',
    voice: '风不对，今天的风不对。',
  },
];

export const CHARACTER_IDS: MemberId[] = ['naiwa', 'naifen', 'nacha', 'naigou', 'naishu', 'naidan', 'naiji'];

export const CHARACTERS: Record<MemberId, CharacterDef> = CHARACTER_IDS.reduce((acc, id, index) => {
  const item = RAW[index];
  const [r, g, b] = item.color;
  acc[id] = { ...item, id, color: `rgb(${r}, ${g}, ${b})` } as CharacterDef;
  return acc;
}, {} as Record<MemberId, CharacterDef>);

/** 兼容旧名字 */
export const MEMBER_BY_ID = CHARACTERS;
export const MEMBER_IDS = CHARACTER_IDS;

/** 能力注册表：正面与负面都在里面，key 唯一 */
export const ABILITIES: Record<string, AbilityDef> = CHARACTER_IDS.reduce((acc, id) => {
  acc[CHARACTERS[id].plus.key] = CHARACTERS[id].plus;
  acc[CHARACTERS[id].minus.key] = CHARACTERS[id].minus;
  return acc;
}, {} as Record<string, AbilityDef>);

export const SKILL_LABELS: Record<string, string> = {
  water: '取水',
  swim: '涉水',
  build: '建造',
  haul: '搬运',
  hunt: '狩猎',
  forage: '采集',
  scavenge: '搜刮',
  climb: '攀爬',
  treat: '医护',
  watch: '值守',
  navigate: '辨向',
};

export function char(id: MemberId): CharacterDef {
  return CHARACTERS[id];
}

export function charName(id: MemberId): string {
  return CHARACTERS[id]?.name ?? id;
}

/** 兼容旧名字 */
export const memberName = charName;

export function plusOf(id: MemberId): AbilityDef {
  return CHARACTERS[id].plus;
}

export function minusOf(id: MemberId): AbilityDef {
  return CHARACTERS[id].minus;
}

export function plusKey(id: MemberId): string {
  return CHARACTERS[id].plus.key;
}

export function minusKey(id: MemberId): string {
  return CHARACTERS[id].minus.key;
}

export function abilityOf(id: MemberId): string {
  return CHARACTERS[id].plus.key;
}

export function skillScore(id: MemberId, skill?: string | null): number {
  if (!skill) return 0;
  return CHARACTERS[id].skills[skill as SkillKey] ?? 0;
}

export function bestFor(skill: string | undefined, members: MemberId[]): MemberId | null {
  let best: MemberId | null = null;
  let score = 0;
  for (const id of members) {
    const value = skillScore(id, skill);
    if (value > score) {
      best = id;
      score = value;
    }
  }
  return best;
}

export function describe(id: MemberId): { name: string; plus: AbilityDef; minus: AbilityDef } {
  const c = CHARACTERS[id];
  return { name: c.name, plus: c.plus, minus: c.minus };
}
