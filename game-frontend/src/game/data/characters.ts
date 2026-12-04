export interface Character {
  id: 'naiva' | 'naifen' | 'nacha';
  name: string;
  role: string;
  image: string;
  tagline: string;
  traits: string[];
}

/**
 * 人物图片资产：把同名 PNG 放进 public/images/characters/ 即可替换，代码不用改。
 * 建议透明背景、像素风、512×512 以内、三张尺寸一致。
 */
export const CHARACTERS: Character[] = [
  {
    id: 'naiva',
    name: '奶娃',
    role: '队长 / 玩家',
    image: '/images/characters/naiva.png',
    tagline: '所有抉择由你做出',
    traits: ['没有专属技能', '每一次选择都决定所有人的生死与信任'],
  },
  {
    id: 'naifen',
    name: '奶粉',
    role: '队员一',
    image: '/images/characters/naifen.png',
    tagline: '动手能力强，但胆子不大',
    traits: ['擅长收集物资、加工材料、搭建物件', '撞见野兽、受伤遇险时容易慌乱'],
  },
  {
    id: 'nacha',
    name: '奶察',
    role: '队员二',
    image: '/images/characters/nacha.png',
    tagline: '观察敏锐，抗压很差',
    traits: ['懂基础包扎急救，心思细腻谨慎', '接连遭遇坏事时士气掉得更快'],
  },
];

export const CHARACTER_BY_ID = Object.fromEntries(
  CHARACTERS.map((character) => [character.id, character]),
) as Record<Character['id'], Character>;
