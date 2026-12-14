/**
 * 平衡性回归 —— 替代已删除的桌面版 tools/simulate.py。
 *
 * 用三种打法各跑 N 局：
 *   chain  = 目标导向：优先推主线、派最对口的人、安排值夜、口粮优先给弱者
 *   random = 乱点：随机行动、随机派人、听天由命值夜、口粮平分
 *   secret = 想留下的那条路：其余同 chain，但「？？？」一出现就选它
 *
 * 两者的好结局率差距，就是「这个游戏有没有策略空间」的量化答案。
 * 全部基于前端 TS 引擎，不再依赖 Python / pygame。
 */
import { describe, expect, it } from 'vitest';
import {
  autoTrio,
  canDispatch,
  createRun,
  describeEnding,
  dispatchOptions,
  judgeFinal,
  lockRoute,
  performAction,
  resolveNight,
} from '../engine';
import { getDayActions, lockReason, resourceValue, type Action } from '../data/days';
import { createRng, type Rng } from '../rng';
import { TOTAL_DAYS } from '../state';
import type { GameState } from '../state';
import type { EndingTier } from '../state';
import type { MemberId } from '../data/roster';

type Policy = 'chain' | 'random' | 'secret';

/** 通用池行动能补什么，用于「主线被材料卡住时先去补材料」 */
const YIELD: Record<string, string[]> = {
  'p-water': ['water'],
  'p-food': ['food'],
  'p-scavenge': ['wood', 'vine', 'mirror', 'bandage'],
  'p-build': ['shelter'],
  'p-treat': [],
  'p-rest': ['stamina'],
};

function chooseAction(state: GameState, policy: Policy, rng: Rng): Action | null {
  const all = getDayActions(state);
  const usable = all.filter((action) => !lockReason(state, action));
  if (!usable.length) return null;
  if (policy === 'random') return rng.pick(usable);

  // 想走隐藏结局的玩家：线索卡一出现就选它
  if (policy === 'secret') {
    const stay = usable.find((action) => action.id === 'g-stay');
    if (stay) return stay;
  }

  // 能推主线就推主线（d / s / r 开头的都是剧情卡）
  const story = usable.filter((action) => /^[srd]/.test(action.id));
  if (story.length) return story[0];

  // 主线被材料卡住 → 去能产出该材料的通用池
  const blocked = all.filter((action) => lockReason(state, action));
  const missing: string[] = [];
  for (const action of blocked) {
    for (const [key, need] of Object.entries(action.lock)) {
      if (resourceValue(state, key) < need) missing.push(key);
    }
  }
  if (missing.length) {
    const want = missing[0];
    const supply = usable.find((action) => (YIELD[action.id] ?? []).includes(want));
    if (supply) return supply;
  }
  const pools = usable.filter((action) => action.id.startsWith('p-'));
  return pools[0] ?? usable[0];
}

function assign(state: GameState, action: Action, policy: Policy, rng: Rng): MemberId[] {
  const options = dispatchOptions(state, action);
  if (!options.length) return [];

  if (policy === 'random') {
    const size = action.maxWorkers < 2 ? 1 : rng.int(2) + 1;
    const first = rng.pick(options);
    const picked: MemberId[] = [first.id];
    if (size > 1) {
      const rest = options.filter((option) => option.id !== first.id);
      if (rest.length) {
        const second = rng.pick(rest);
        if (canDispatch(state, action, [...picked, second.id]) === null) picked.push(second.id);
      }
    }
    return picked;
  }

  const ranked = [...options].sort((a, b) => b.points - a.points || b.obedience - a.obedience);
  if (action.maxWorkers >= 2 && ranked.length > 1) {
    const two: MemberId[] = [ranked[0].id, ranked[1].id];
    if (canDispatch(state, action, two) === null) return two;
  }
  return [ranked[0].id];
}

interface RunResult {
  seed: number;
  ending: string | null;
  tier: EndingTier | 'none';
  day: number;
  alive: number;
  fled: number;
  steps: number;
  finished: boolean;
}

function playOne(seed: number, policy: Policy): RunResult {
  const rng = createRng(seed, 0);
  const ids = autoTrio(seed);
  let state = createRun(seed, ids, ids[0]);
  const route = policy === 'random'
    ? (seed % 2 ? 'raft' : 'signal')
    : (seed % 2 ? 'signal' : 'raft');

  let steps = 0;
  while (state.phase !== 'ending' && steps < 60) {
    steps += 1;
    if (state.day === 3 && state.route === null) {
      state = lockRoute(state, route).state;
    }
    if (state.day > TOTAL_DAYS && state.phase !== 'ending') {
      state = judgeFinal(state).state;
      break;
    }

    const nightWatch = policy === 'random' ? 'random' : 'watch';
    const ration = policy === 'random' ? 'fair' : 'weak';

    const action = chooseAction(state, policy, rng);
    if (!action) {
      state = resolveNight(state, nightWatch, ration).state;
      continue;
    }
    const picked = assign(state, action, policy, rng);
    if (canDispatch(state, action, picked) !== null) {
      state = resolveNight(state, 'none', 'fair').state;
      continue;
    }
    state = performAction(state, action.id, picked).state;
    if (state.phase === 'ending') break;
    state = resolveNight(state, nightWatch, ration).state;
  }

  const finished = state.phase === 'ending';
  const ending = describeEnding(state);
  return {
    seed,
    ending: state.endingId,
    tier: finished ? ending.tier : 'none',
    day: Math.min(state.day, TOTAL_DAYS + 1),
    alive: state.crew.filter((m) => m.alive).length,
    fled: state.crew.filter((m) => m.fled).length,
    steps,
    finished,
  };
}

interface Batch {
  policy: Policy;
  n: number;
  good: number;
  regret: number;
  bad: number;
  /** v4 隐藏结局档位：不并入好/遗憾/坏，单独统计 */
  secret: number;
  none: number;
  avgDay: number;
  aliveHistogram: Record<number, number>;
  results: RunResult[];
}

function runBatch(policy: Policy, n: number): Batch {
  const results = Array.from({ length: n }, (_, index) => playOne(index + 1, policy));
  const count = (tier: EndingTier | 'none') => results.filter((r) => r.tier === tier).length;
  const aliveHistogram: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  results.forEach((r) => { aliveHistogram[r.alive] = (aliveHistogram[r.alive] ?? 0) + 1; });
  const batch: Batch = {
    policy,
    n,
    good: count('good'),
    regret: count('regret'),
    bad: count('bad'),
    secret: count('secret'),
    none: count('none'),
    avgDay: results.reduce((sum, r) => sum + r.day, 0) / n,
    aliveHistogram,
    results,
  };
  console.log(
    `[balance] ${policy.padEnd(6)} 好 ${(batch.good / n * 100).toFixed(1)}% · ` +
    `遗憾 ${(batch.regret / n * 100).toFixed(1)}% · 坏 ${(batch.bad / n * 100).toFixed(1)}% · ` +
    `隐藏 ${(batch.secret / n * 100).toFixed(1)}% · ` +
    `未结束 ${batch.none} · 平均存活 ${batch.avgDay.toFixed(1)} 天 · ` +
    `活下来人数 ${JSON.stringify(batch.aliveHistogram)}`,
  );
  return batch;
}

const N = 200;
const CHAIN = runBatch('chain', N);
const RANDOM = runBatch('random', N);
const SECRET = runBatch('secret', N);
const ALL = [...CHAIN.results, ...RANDOM.results, ...SECRET.results];

describe('平衡性回归（前端引擎）', () => {
  it('每种打法都能稳定跑完 10 天并给出结局', () => {
    expect(CHAIN.none).toBe(0);
    expect(RANDOM.none).toBe(0);
    expect(ALL.every((r) => r.ending)).toBe(true);
    expect(ALL.every((r) => r.day <= TOTAL_DAYS + 1)).toBe(true);
    expect(ALL.every((r) => r.steps <= 60)).toBe(true);
  });

  it('目标导向的打法明显优于乱点', () => {
    const chainRate = CHAIN.good / N;
    const randomRate = RANDOM.good / N;
    expect(chainRate).toBeGreaterThan(randomRate + 0.15);
    expect(chainRate).toBeGreaterThan(0.3);
  });

  it('好 / 遗憾 / 坏三档结局都真实可达', () => {
    expect(CHAIN.good + RANDOM.good).toBeGreaterThan(0);
    expect(CHAIN.regret + RANDOM.regret).toBeGreaterThan(0);
    // 坏结局（全灭）由下方构造状态兜底验证；这里也统计实际发生率
    expect(ALL.some((r) => r.tier === 'bad')).toBe(true);
  });

  it('v4 隐藏结局在真实对局中可达，且必须 3 人全存活', () => {
    // 隐藏线本来就要「刻意不留退路」，因此专门用 secret 打法验证可达性
    expect(SECRET.secret).toBeGreaterThan(0);
    for (const result of ALL) {
      if (result.tier === 'secret') expect(result.alive).toBe(3);
    }
  });

  it('结局档位按新规则：只有真的离开岛才分好 / 遗憾，其余都是坏结局', () => {
    const escaped = new Set(['rescue', 'raft_escape']);
    for (const result of ALL) {
      if (result.tier === 'good') {
        expect(result.alive).toBe(3);
        expect(escaped.has(result.ending ?? '')).toBe(true);
      }
      if (result.tier === 'regret') {
        expect(result.alive).toBeGreaterThan(0);
        expect(result.alive).toBeLessThan(3);
        expect(escaped.has(result.ending ?? '')).toBe(true);
      }
      if (result.tier === 'bad') expect(escaped.has(result.ending ?? '')).toBe(false);
      if (result.tier === 'secret') {
        expect(result.alive).toBe(3);
        expect(result.ending).toBe('island_forever');
      }
    }
  });

  it('全灭状态一定判为坏结局', () => {
    const state = createRun(1, ['naiwa', 'naifen', 'nacha'], 'naiwa');
    state.crew.forEach((member) => {
      member.alive = false;
      member.fled = false;
    });
    state.food = 0;
    state.water = 3;
    const ending = describeEnding(judgeFinal(state).state);
    expect(ending.alive).toBe(0);
    expect(ending.tier).toBe('bad');
  });
});
