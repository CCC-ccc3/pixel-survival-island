/**
 * 结局表：10 个结局，各带一个基准档位（好 / 坏 / 隐藏）。
 *
 * 最终档位由「有没有真的离开岛」与「活下来几个人」共同决定（endingTier）：
 *   好结局   真的走了（求救成功 / 木筏出海）且三人一起
 *   遗憾结局 真的走了，但有人没能一起走（0 < 存活 < 3）
 *   坏结局   没能离开岛：功亏一篑、筏子散了、各自散去、饿死、渴死、团灭
 *   隐藏结局 三个人都留下，且一个都没少
 */

import { charName } from './roster';
import { ENDING_ORDER, ENDINGS as RAW_ENDINGS, type EndingDef } from './script';
import type { EndingId, EndingTier, GameState } from '../state';

export type { EndingId, EndingTier };

export interface Ending extends EndingDef {
  id: EndingId;
}

export const ENDINGS: Record<EndingId, Ending> = Object.entries(RAW_ENDINGS).reduce((acc, [id, def]) => {
  acc[id as EndingId] = { ...def, id: id as EndingId };
  return acc;
}, {} as Record<EndingId, Ending>);

/** 结局收录页按此顺序铺网格 */
export const ENDING_LIST: Ending[] = ENDING_ORDER.map((id) => ENDINGS[id as EndingId]).filter(Boolean);

export const TIER_LABEL: Record<EndingTier, string> = {
  good: '好结局',
  regret: '遗憾结局',
  bad: '坏结局',
  secret: '隐藏结局',
};

export const TIER_EN: Record<EndingTier, string> = {
  good: 'GOOD ENDING',
  regret: 'REGRET ENDING',
  bad: 'BAD ENDING',
  secret: 'HIDDEN ENDING',
};

export function endingText(endingId: EndingId, state: GameState): string {
  const ending = ENDINGS[endingId];
  if (!ending) return '';
  const alive = state.crew.filter((m) => m.alive);
  const dead = state.crew.filter((m) => !m.alive);
  const survivors = alive.map((m) => charName(m.id)).join('、') || '没有人';
  const deadNames = dead.map((m) => charName(m.id)).join('、') || '没有人';
  return ending.body
    .replace(/\{survivors\}/g, survivors)
    .replace(/\{dead\}/g, deadNames)
    .replace(/\{captain\}/g, charName(state.captain ?? 'naiwa'))
    .replace(/\{count\}/g, String(alive.length))
    .replace(/\{day\}/g, String(state.day));
}

/** 只有这两个结局代表「真的离开岛了」 */
export const ESCAPED_ENDINGS: ReadonlySet<string> = new Set(['rescue', 'raft_escape']);

/**
 * 好 / 遗憾 / 坏 / 隐藏：
 * - 隐藏：三个人都留下、一个都没少；
 * - 真的离开岛（求救成功 / 木筏成功）：三人俱在 = 好结局，有人没能一起走 = 遗憾结局；
 * - 其余一律坏结局 —— 没走成就是没走成，不论还剩几个人、主线差多少。
 */
export function endingTier(endingId: EndingId, state: GameState): EndingTier {
  const alive = state.crew.filter((m) => m.alive).length;
  if (endingId === 'island_forever') return alive >= 3 ? 'secret' : 'bad';
  if (ESCAPED_ENDINGS.has(endingId)) return alive >= 3 ? 'good' : alive > 0 ? 'regret' : 'bad';
  return 'bad';
}

/**
 * 结局收录页的「模糊线索」：玩家至少通关过一局之后，
 * 未解锁的普通结局会显示一句不剧透的提示；隐藏结局永远不给线索。
 */
export const ENDING_HINTS: Record<EndingId, string> = {
  rescue: '三个人一起走，让岛的另一头有人看见光。',
  raft_escape: '自己造一条能扛住第一道浪的路。',
  signal_lost: '离被看见只差一点——装置还立着吗？',
  raft_lost: '木筏离岸了，却没能划到航线上。',
  split: '队伍不是输给风暴，是输给了彼此。',
  dehydration: '水先见了底。',
  starvation: '粮袋先见了底。',
  injury_death: '小伤别拖，药别省。',
  all_dead: '风暴过去了，岛上没有留下声音。',
  island_forever: '？？？',
};
