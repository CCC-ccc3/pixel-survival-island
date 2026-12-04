export interface Character {
  id: 'naiva' | 'naifen' | 'nacha';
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
 * 要求：透明背景、竖版全身像、三张高度一致（默认 900px 高），
 * 背景必须真透明（不能是烘焙进 JPG 的棋盘格），否则深色面板上会露出白底。
 * 换上新的原始素材后可用 `node scripts/prepare-characters.mjs <src.jpg> <name>` 自动抠图。
 */
export const CHARACTERS: Character[] = [
  {
    id: 'naiva',
    name: '奶娃',
    role: '队长 / 玩家',
    image: '/images/characters/naiva.png',
    bust: '/images/characters/naiva-bust.png',
    tagline: '所有抉择由你做出',
    traits: ['没有专属技能', '每一次选择都决定所有人的生死与信任'],
    glow: '#f2cf5b',
  },
  {
    id: 'naifen',
    name: '奶粉',
    role: '队员一',
    image: '/images/characters/naifen.png',
    bust: '/images/characters/naifen-bust.png',
    tagline: '动手能力强，但胆子不大',
    traits: ['擅长收集物资、加工材料、搭建物件', '撞见野兽、受伤遇险时容易慌乱'],
    glow: '#f0a9b4',
  },
  {
    id: 'nacha',
    name: '奶察',
    role: '队员二',
    image: '/images/characters/nacha.png',
    bust: '/images/characters/nacha-bust.png',
    tagline: '观察敏锐，抗压很差',
    traits: ['懂基础包扎急救，心思细腻谨慎', '接连遭遇坏事时士气掉得更快'],
    glow: '#6fa8d6',
  },
];

export const CHARACTER_BY_ID = Object.fromEntries(
  CHARACTERS.map((character) => [character.id, character]),
) as Record<Character['id'], Character>;
