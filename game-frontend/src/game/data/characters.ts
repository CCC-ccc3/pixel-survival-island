/**
 * 角色展示层：把 roster 的定义拼上立绘路径，给选人页、队伍栏、结局页共用。
 *
 * 7 个角色全部可选，每个人都是一个「正面能力 + 负面能力」的组合；
 * 立绘按 id 拼路径，同名 PNG 放进 public/images/characters/ 即可替换，代码不用改。
 */

import { CHARACTER_IDS, CHARACTERS as ROSTER, SKILL_LABELS, type AbilityDef, type CharacterDef, type MemberId, type SkillKey } from './roster';
import { asset } from '@/lib/asset';

export interface Character {
  id: MemberId;
  name: string;
  /** 定位 / 正面能力，例如「木工 / 巧手」 */
  role: string;
  title: string;
  /** 全身立绘（透明背景，竖版） */
  image: string;
  /** 头部特写方图，用在小尺寸头像处 */
  bust: string;
  tagline: string;
  voice: string;
  plus: AbilityDef;
  minus: AbilityDef;
  skills: string[];
  /** 展示时角色身后的柔光色，取自角色主色 */
  glow: string;
  def: CharacterDef;
}

function skillNames(skills: Partial<Record<SkillKey, number>>): string[] {
  return Object.entries(skills)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .map(([key, value]) => `${SKILL_LABELS[key] ?? key} ${value}`);
}

/** 7 名可选角色：角色信息取自 roster，图片按 id 拼路径（WebP 由 scripts/build-images.mjs 生成） */
export const CAST: Character[] = CHARACTER_IDS.map((id) => {
  const def = ROSTER[id];
  return {
    id,
    name: def.name,
    title: def.title,
    role: `${def.title} / ${def.plus.name}`,
    image: asset(`/images/characters/${id}.webp`),
    bust: asset(`/images/characters/${id}-bust.webp`),
    tagline: def.tagline,
    voice: def.voice,
    plus: def.plus,
    minus: def.minus,
    skills: skillNames(def.skills),
    glow: def.color,
    def,
  };
});

export const CHARACTER_BY_ID = Object.fromEntries(CAST.map((item) => [item.id, item])) as Record<MemberId, Character>;

/** 兼容旧名字 */
export const CHARACTERS = CAST;
export const CANDIDATES = CAST;

export function character(id: MemberId): Character {
  return CHARACTER_BY_ID[id];
}

/** 按当前队伍拼出展示列表（顺序 = 队伍顺序） */
export function crewOf(ids: MemberId[]): Character[] {
  return ids.map((id) => CHARACTER_BY_ID[id]).filter(Boolean);
}

/** 默认三人（剧本的主推组合） */
export const DEFAULT_TRIO: MemberId[] = ['naiwa', 'naifen', 'nacha'];
