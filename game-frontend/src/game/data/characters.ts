import { MEMBERS, MEMBER_BY_ID, ABILITIES, type MemberId } from './roster';
import { asset } from '@/lib/asset';

export type CharacterId = 'naiva' | MemberId;

export interface Character {
  id: CharacterId;
  name: string;
  role: string;
  /** 全身立绘（透明背景，竖版） */
  image: string;
  /** 头部特写方图，用在小尺寸头像处 */
  bust: string;
  tagline: string;
  traits: string[];
  /** 展示时角色身后的柔光色，取自角色主色 */
  glow: string;
}

/**
 * 人物图片资产：把同名 PNG 放进 public/images/characters/ 即可替换，代码不用改。
 * 要求：透明背景、竖版全身像、七张高度一致（默认 900px 高），
 * 背景必须真透明（不能是烘焙进 JPG 的棋盘格），否则深色面板上会露出白底。
 * 换上新的原始素材后可用 `node scripts/prepare-characters.mjs <src.jpg> <name>` 自动抠图。
 *
 * 主角奶娃固定在场且没有特殊能力；其余 6 人是候选队员，开局选 2 个。
 */

/** 主角：没有被动，唯一的"能力"是拍板 */
export const LEADER: Character = {
  id: 'naiva',
  name: '奶娃',
  role: '队长 / 玩家',
  image: asset('/images/characters/naiva.png'),
  bust: asset('/images/characters/naiva-bust.png'),
  tagline: '所有抉择由你做出',
  traits: ['没有专属能力', '每一次选择都决定所有人的生死与信任'],
  glow: '#f2cf5b',
};

/** 6 名候选队员：角色信息取自 roster，图片按 id 拼路径 */
export const CANDIDATES: Character[] = MEMBERS.map((member) => {
  const ability = ABILITIES[member.ability];
  return {
    id: member.id,
    name: member.name,
    role: `${member.title} / ${ability.name}`,
    image: asset(`/images/characters/${member.id}.png`),
    bust: asset(`/images/characters/${member.id}-bust.png`),
    tagline: member.tagline,
    traits: [ability.brief, member.voice],
    glow: member.color,
  };
});

export const CHARACTERS: Character[] = [LEADER, ...CANDIDATES];

export const CHARACTER_BY_ID = Object.fromEntries(CHARACTERS.map((item) => [item.id, item])) as Record<
  CharacterId,
  Character
>;

/** 按当前队伍拼出「队长 + 两名队员」的展示列表 */
export function crewOf(members: MemberId[]): Character[] {
  return [LEADER, ...members.map((id) => CHARACTER_BY_ID[MEMBER_BY_ID[id].id])];
}
