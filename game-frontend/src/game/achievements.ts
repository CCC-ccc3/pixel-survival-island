/**
 * 成就：从「对局历史 + 结局收录」推导，不额外建表。
 *
 * 判定只依赖 `run_history`（每局一条：结局、天数、存活数、难度、路线）与已解锁结局集合，
 * 所以换设备登录同一账号，成就会跟着账号走；本地演示模式则跟着浏览器。
 */

import type { RunHistoryRecord } from '@/lib/types';

const GOOD_ENDINGS = new Set(['rescue', 'raft_escape']);

export interface AchievementCtx {
  history: RunHistoryRecord[];
  /** 已解锁的结局 id */
  endings: string[];
}

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  /** PixelIcon 里的名字 */
  icon: string;
  /** 主题色 */
  color: string;
  /** 命中则返回达成时间（用于排序与展示） */
  test: (ctx: AchievementCtx) => string | null;
  /** 可选进度：用于「还差几个」的展示 */
  progress?: (ctx: AchievementCtx) => { done: number; total: number };
}

const firstMatch = (list: RunHistoryRecord[], predicate: (run: RunHistoryRecord) => boolean): string | null => {
  const hits = list.filter(predicate);
  if (!hits.length) return null;
  return hits[hits.length - 1].finishedAt;
};

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first-landing',
    name: '初次落难',
    desc: '打完第一局。不管怎么结束的，你至少上过这座岛。',
    icon: 'day',
    color: '#8fb2c6',
    test: (ctx) => (ctx.history.length ? ctx.history[ctx.history.length - 1].finishedAt : null),
    progress: (ctx) => ({ done: Math.min(ctx.history.length, 1), total: 1 }),
  },
  {
    id: 'all-three',
    name: '一个都不能少',
    desc: '一局结束时三个人都还活着。',
    icon: 'san',
    color: '#6d9878',
    test: (ctx) => firstMatch(ctx.history, (run) => run.alive === 3),
  },
  {
    id: 'light-seen',
    name: '光是会被看见的',
    desc: '走通求救信号线，等到了那条船。',
    icon: 'signal',
    color: '#d0a05c',
    test: (ctx) => firstMatch(ctx.history, (run) => run.endingId === 'rescue'),
  },
  {
    id: 'raft-held',
    name: '筏子撑住了',
    desc: '自己划出去，还活着上了别人的船。',
    icon: 'raft',
    color: '#6b93a8',
    test: (ctx) => firstMatch(ctx.history, (run) => run.endingId === 'raft_escape'),
  },
  {
    id: 'so-close',
    name: '就差那么一点点',
    desc: '主线撑到最后一夜，却没撑过那阵风。',
    icon: 'water',
    color: '#e0a04c',
    test: (ctx) => firstMatch(ctx.history, (run) => run.endingId === 'signal_lost' || run.endingId === 'raft_lost'),
  },
  {
    id: 'nobody-left',
    name: '一个都没剩',
    desc: '岛上重新只剩下风和浪。',
    icon: 'hp',
    color: '#c74a3f',
    test: (ctx) =>
      firstMatch(ctx.history, (run) => ['all_dead', 'injury_death', 'dehydration', 'starvation'].includes(run.endingId)),
  },
  {
    id: 'last-day',
    name: '撑到风暴那天',
    desc: '活到第 10 天，亲眼看见风暴登陆。',
    icon: 'night',
    color: '#9fb4c1',
    test: (ctx) => firstMatch(ctx.history, (run) => run.day >= 10),
  },
  {
    id: 'hard-clear',
    name: '硬骨头',
    desc: '困难难度下拿到好结局。',
    icon: 'stamina',
    color: '#d8c76a',
    test: (ctx) => firstMatch(ctx.history, (run) => run.difficulty === 'hard' && GOOD_ENDINGS.has(run.endingId)),
  },
  {
    id: 'easy-clear',
    name: '第一次逃出去',
    desc: '简单难度下拿到好结局。',
    icon: 'star',
    color: '#6fbf73',
    test: (ctx) => firstMatch(ctx.history, (run) => run.difficulty === 'easy' && GOOD_ENDINGS.has(run.endingId)),
  },
  {
    id: 'stayed',
    name: '留下来的人',
    desc: '找到那条不打算离开的路——三个人，一辈子。',
    icon: 'mirror',
    color: '#c58bf2',
    test: (ctx) => firstMatch(ctx.history, (run) => run.endingId === 'island_forever'),
  },
  {
    id: 'collector',
    name: '十种结局',
    desc: '把十个结局全部收进结局收录。',
    icon: 'book',
    color: '#a58bd0',
    test: (ctx) => (ctx.endings.length >= 10 ? firstMatch(ctx.history, () => true) : null),
    progress: (ctx) => ({ done: Math.min(ctx.endings.length, 10), total: 10 }),
  },
  {
    id: 'veteran',
    name: '老手',
    desc: '累计打完 10 局。',
    icon: 'wood',
    color: '#c9a06a',
    test: (ctx) => (ctx.history.length >= 10 ? ctx.history[0].finishedAt : null),
    progress: (ctx) => ({ done: Math.min(ctx.history.length, 10), total: 10 }),
  },
];

export interface AchievementState extends Omit<AchievementDef, 'progress'> {
  unlockedAt: string | null;
  progress: { done: number; total: number } | null;
}

export function evaluateAchievements(ctx: AchievementCtx): AchievementState[] {
  return ACHIEVEMENTS.map((def) => ({
    ...def,
    unlockedAt: def.test(ctx),
    progress: def.progress ? def.progress(ctx) : null,
  }));
}

export function achievementCount(ctx: AchievementCtx): { unlocked: number; total: number } {
  return {
    unlocked: ACHIEVEMENTS.filter((def) => def.test(ctx)).length,
    total: ACHIEVEMENTS.length,
  };
}
