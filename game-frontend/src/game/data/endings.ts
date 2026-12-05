/**
 * 结局表：9 个结局，各带一档 base tier（good / regret / bad）。
 *
 * 最终档位由「活下来几个人」决定（endingTier）：
 *   好结局   三人一起逃出去
 *   遗憾结局 有人没撑住，剩下的人逃出去了
 *   坏结局   一个都没剩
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

/** 好 / 遗憾 / 坏 / 隐藏：由「活下来几个人」和结局本身的基准档共同决定 */
export function endingTier(endingId: EndingId, state: GameState): EndingTier {
  const base = ENDINGS[endingId]?.tier ?? 'regret';
  const alive = state.crew.filter((m) => m.alive).length;
  if (base === 'secret') return alive >= 3 ? 'secret' : 'regret';
  if (base === 'good') return alive >= 3 ? 'good' : alive > 0 ? 'regret' : 'bad';
  if (base === 'bad') return 'bad';
  return 'regret';
}
