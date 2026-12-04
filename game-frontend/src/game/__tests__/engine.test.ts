import { describe, expect, it } from 'vitest';
import {
  availableActions,
  autoPair,
  createRun,
  decideEnding,
  judgeFinal,
  lockRoute,
  performAction,
  resolveNight,
} from '../engine';
import { ENDINGS } from '../data/endings';
import { MEMBER_IDS } from '../data/roster';
import {
  CAPS,
  INITIAL,
  TOTAL_DAYS,
  applyToughSave,
  gainFood,
  loseMorale,
} from '../state';
import type { GameState, MemberId } from '../state';

/** 不带医疗/厚壳的固定队伍，避免被动干扰结算断言 */
const PLAIN: MemberId[] = ['naigou', 'naishu'];

function stateFrom(overrides: Partial<GameState>): GameState {
  return { ...createRun(1, PLAIN), ...overrides };
}

describe('初始状态', () => {
  it('开局资源与剧本一致', () => {
    const state = createRun(123);
    expect(state.day).toBe(1);
    expect(state.phase).toBe('day');
    expect(state.food).toBe(INITIAL.food);
    expect(state.water).toBe(INITIAL.water);
    expect(state.stamina).toBe(INITIAL.stamina);
    expect(state.bandage).toBe(INITIAL.bandage);
    expect(state.morale).toBe(INITIAL.morale);
    expect(state.hp).toBe(INITIAL.hp);
    expect(state.inventory).toEqual({ wood: 0, vine: 0, mirror: 0 });
    expect(state.route).toBeNull();
    expect(state.shelter).toBe(false);
    expect(state.version).toBe(2);
    expect(TOTAL_DAYS).toBe(7);
  });

  it('队员从 6 名候选里抽，两名互不相同', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const pair = autoPair(seed);
      expect(pair).toHaveLength(2);
      expect(pair[0]).not.toBe(pair[1]);
      pair.forEach((id) => expect(MEMBER_IDS).toContain(id));
      seen.add(pair.join('+'));
    }
    // 40 个种子应该抽出不止一种组合
    expect(seen.size).toBeGreaterThan(1);
  });

  it('自选队员会写进状态', () => {
    const state = createRun(7, ['naidan', 'naiji']);
    expect(state.members).toEqual(['naidan', 'naiji']);
  });
});

describe('队员被动', () => {
  it('【嗅探】获取食物 +1', () => {
    const state = createRun(1, ['naigou', 'naishu']);
    const before = state.food;
    gainFood(state, 3);
    expect(state.food).toBe(before + 4);
    expect(state.procs.some((line) => line.includes('嗅探'))).toBe(true);
  });

  it('【厚壳】士气损失压掉 40%', () => {
    const state = createRun(1, ['naidan', 'naishu']);
    const before = state.morale;
    loseMorale(state, 10);
    expect(state.morale).toBe(before - 6);
  });

  it('【厚壳】生命归零时保留 1 点，一局只触发一次', () => {
    const state = createRun(1, ['naidan', 'naishu']);
    state.hp = 0;
    expect(applyToughSave(state)).toBeTruthy();
    expect(state.hp).toBe(1);
    state.hp = 0;
    expect(applyToughSave(state)).toBeNull();
  });

  it('【巧手】搭建棚屋少花 1 份木材', () => {
    const withCraft = { ...createRun(1, ['naifen', 'naigou']), inventory: { wood: 1, vine: 0, mirror: 0 } };
    expect(availableActions(withCraft).find((a) => a.id === 'd1-c')?.lockedReason).toBeNull();
    const built = performAction(withCraft, 'd1-c').state;
    expect(built.shelter).toBe(true);
    // 巧手把需求从 1 压到 0，木材一份没动
    expect(built.inventory.wood).toBe(1);

    const without = { ...createRun(1, PLAIN), inventory: { wood: 1, vine: 0, mirror: 0 } };
    expect(performAction(without, 'd1-c').state.inventory.wood).toBe(0);
  });

  it('完全没木材时，巧手也架不起棚屋', () => {
    const state = createRun(1, ['naifen', 'naigou']);
    expect(availableActions(state).find((a) => a.id === 'd1-c')?.lockedReason).toBeTruthy();
  });
});

describe('结局判定优先级（spec.md 第 6 节）', () => {
  it('淡水归零优先于食物归零', () => {
    expect(decideEnding(stateFrom({ water: 0, food: 0 }))).toBe('dehydration');
  });

  it('食物归零优先于士气崩溃', () => {
    expect(decideEnding(stateFrom({ food: 0, morale: 0 }))).toBe('starvation');
  });

  it('带伤且生命归零优先于士气', () => {
    expect(decideEnding(stateFrom({ injury: true, hp: 0, morale: 0 }))).toBe('injury_death');
  });

  it('高烧且生命归零同样算重伤不治', () => {
    const state = stateFrom({ injury: false, hp: 0, morale: 60 });
    state.flags.fever = true;
    expect(decideEnding(state)).toBe('injury_death');
  });

  it('无伤时生命归零不触发重伤不治', () => {
    expect(decideEnding(stateFrom({ injury: false, hp: 0, morale: 60, route: 'signal', signalProgress: 1 }))).toBe(
      'signal_lost',
    );
  });

  it('士气 ≤ 10 触发分道扬镳，11 不触发', () => {
    expect(decideEnding(stateFrom({ morale: 10 }))).toBe('split');
    expect(decideEnding(stateFrom({ morale: 11 }))).not.toBe('split');
  });

  it('求救线：装置完整（2）且加固 → 救援抵达', () => {
    const state = stateFrom({ route: 'signal', signalProgress: 2 });
    state.flags.signalStable = true;
    expect(decideEnding(state)).toBe('rescue');
  });

  it('求救线：只装好一半 → 功亏一篑', () => {
    const state = stateFrom({ route: 'signal', signalProgress: 1 });
    state.flags.signalStable = true;
    expect(decideEnding(state)).toBe('signal_lost');
  });

  it('求救线：装置未加固 → 功亏一篑', () => {
    const state = stateFrom({ route: 'signal', signalProgress: 2 });
    state.flags.signalStable = false;
    expect(decideEnding(state)).toBe('signal_lost');
  });

  it('木筏线：三层全铺完，不加固也能出海', () => {
    const state = stateFrom({ route: 'raft', raftProgress: 3 });
    state.flags.raftReinforced = false;
    expect(decideEnding(state)).toBe('raft_escape');
  });

  it('木筏线：两层 + 加固 → 木筏出逃', () => {
    const state = stateFrom({ route: 'raft', raftProgress: 2 });
    state.flags.raftReinforced = true;
    expect(decideEnding(state)).toBe('raft_escape');
  });

  it('木筏线：两层未加固 → 木筏倾覆', () => {
    const state = stateFrom({ route: 'raft', raftProgress: 2 });
    state.flags.raftReinforced = false;
    expect(decideEnding(state)).toBe('raft_lost');
  });
});

describe('结算行为', () => {
  it('夜晚推进天数并恢复体力', () => {
    const state = stateFrom({ stamina: 2, day: 1, food: 5, water: 5 });
    const next = resolveNight(state).state;
    expect(next.day).toBe(2);
    expect(next.phase).toBe('day');
    expect(next.stamina).toBeGreaterThanOrEqual(5);
  });

  it('同一状态下重复结算结果完全一致（种子可复现）', () => {
    const state = createRun(987654);
    const a = performAction(state, 'd1-a');
    const b = performAction(state, 'd1-a');
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect(JSON.stringify(a.scene)).toBe(JSON.stringify(b.scene));
  });

  it('每次选择都带结论等级与一句话结果', () => {
    const state = createRun(2024);
    const result = performAction(state, 'd1-a');
    expect(['success', 'mixed', 'fail', 'fatal', 'neutral']).toContain(result.scene.verdict);
    expect(result.scene.headline.length).toBeGreaterThan(0);
  });

  it('Day3 锁定路线后选项切换到对应路线', () => {
    const day3 = stateFrom({ day: 3, phase: 'day' });
    const signal = lockRoute(day3, 'signal').state;
    expect(signal.route).toBe('signal');
    expect(availableActions(signal).map((a) => a.id)).toContain('d3-signal-a');
    const raft = lockRoute(day3, 'raft').state;
    expect(availableActions(raft).map((a) => a.id)).toContain('d3-raft-a');
  });

  it('路线锁定后不可再次锁定（不可回退）', () => {
    const day3 = stateFrom({ day: 3, phase: 'day' });
    const signal = lockRoute(day3, 'signal').state;
    expect(() => lockRoute(signal, 'raft')).toThrow();
  });

  it('Day7 不再有白天行动', () => {
    expect(availableActions(stateFrom({ day: 7, phase: 'day' }))).toHaveLength(0);
  });

  it('体力不足时按失败分支结算', () => {
    const state = stateFrom({ stamina: 0, day: 1, food: 9, water: 9 });
    const result = performAction(state, 'd1-a');
    expect(result.scene.tone).toBe('bad');
  });

  it('资源归零立即结束本局', () => {
    const state = stateFrom({ water: 0, day: 2, phase: 'night' });
    const result = resolveNight(state);
    expect(result.state.phase).toBe('ending');
    expect(result.state.endingId).toBe('dehydration');
  });
});

describe('关键路径：每种结局至少一条可走通的路径', () => {
  it('Day1 没取到足够的水 → Day2 夜间脱水而亡', () => {
    let state = performAction(createRun(4242), 'd1-a').state;
    state = resolveNight(state).state;
    state = { ...state, water: 1, phase: 'night' };
    const result = resolveNight(state);
    expect(result.state.phase).toBe('ending');
    expect(result.state.endingId).toBe('dehydration');
  });

  it('一直没补充食物 → 饥饿倒下', () => {
    let state = performAction(createRun(4243), 'd1-b').state;
    state = resolveNight(state).state;
    state = { ...state, food: 1, phase: 'night' };
    const result = resolveNight(state);
    expect(result.state.endingId).toBe('starvation');
  });

  it('带伤且没有绷带、生命见底 → 重伤不治', () => {
    const state = stateFrom({ day: 6, phase: 'night', injury: true, bandage: 0, hp: 2, food: 5, water: 5 });
    const result = resolveNight(state);
    expect(result.state.endingId).toBe('injury_death');
  });

  it('士气崩盘 → 分道扬镳', () => {
    const result = judgeFinal(stateFrom({ day: 7, morale: 5 }));
    expect(result.state.endingId).toBe('split');
  });

  it('求救线：Day6 钉死装置 → 撑过风暴，救援抵达', () => {
    let state = stateFrom({
      day: 6,
      phase: 'day',
      route: 'signal',
      signalProgress: 2,
      food: 9,
      water: 9,
    });
    state = performAction(state, 'd6-signal-a').state;
    expect(state.flags.signalStable).toBe(true);
    state = resolveNight(state).state;
    expect(state.phase).toBe('ending');
    expect(state.endingId).toBe('rescue');
  });

  it('求救线：装置没立起来过 → 功亏一篑', () => {
    let state = stateFrom({ day: 6, phase: 'day', route: 'signal', food: 9, water: 9 });
    state = performAction(state, 'd6-signal-b').state;
    state = resolveNight(state).state;
    expect(state.endingId).toBe('signal_lost');
  });

  it('木筏线：三层全铺完直接下水 → 木筏出逃', () => {
    const state = stateFrom({ day: 6, phase: 'day', route: 'raft', raftProgress: 3, food: 4, water: 4 });
    const result = performAction(state, 'd6-raft-a');
    expect(result.state.phase).toBe('ending');
    expect(result.state.endingId).toBe('raft_escape');
  });

  it('木筏线：加固后 Day7 下水 → 木筏出逃', () => {
    let state = stateFrom({ day: 6, phase: 'day', route: 'raft', raftProgress: 2, food: 4, water: 4 });
    state = performAction(state, 'd6-raft-b').state;
    expect(state.flags.raftReinforced).toBe(true);
    state = resolveNight(state).state;
    expect(state.endingId).toBe('raft_escape');
  });

  it('木筏线：没加固就拖到最后 → 木筏倾覆', () => {
    const result = judgeFinal(stateFrom({ day: 7, route: 'raft', raftProgress: 2 }));
    expect(result.state.endingId).toBe('raft_lost');
  });
});

/** 极简伪随机，仅用于测试驱动 */
function lcg(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

/** 目标导向：先定路线，再按固定顺序推主线，剩下用随机行动填 */
const PLAN: Record<'signal' | 'raft', string[]> = {
  signal: ['d3-signal-a', 'd4-signal-a', 'd6-signal-a'],
  raft: ['d3-raft-a', 'd4-raft-a', 'd5-raft-b'],
};

function playOne(runSeed: number, goal: 'random' | 'signal' | 'raft' = 'random'): GameState {
  const rand = lcg(runSeed);
  let state = createRun(runSeed);
  let guard = 0;
  const plan: string[] = [];
  while (state.phase !== 'ending' && guard < 40) {
    guard += 1;
    if (state.day >= TOTAL_DAYS && state.phase === 'day') {
      state = judgeFinal(state).state;
      continue;
    }
    if (state.day === 3 && state.route === null && state.phase === 'day') {
      const route = goal === 'random' ? (rand() < 0.5 ? 'signal' : 'raft') : goal;
      plan.push(...PLAN[route]);
      state = lockRoute(state, route).state;
      continue;
    }
    if (state.phase === 'day') {
      const options = availableActions(state).filter((action) => !action.lockedReason);
      if (options.length === 0) break;
      // 计划里排到前面的行动优先，缺料就退回随机
      const wanted = plan.find((id) => options.some((action) => action.id === id));
      const pick = wanted ? options.find((action) => action.id === wanted)! : options[Math.floor(rand() * options.length)];
      plan.splice(0, plan.indexOf(pick.id) >= 0 ? plan.indexOf(pick.id) + 1 : 0);
      state = performAction(state, pick.id).state;
      continue;
    }
    state = resolveNight(state).state;
  }
  return state;
}

describe('随机模拟不变量', () => {
  it('1000 局随机游玩不会出现越界状态', () => {
    for (let i = 1; i <= 1000; i += 1) {
      const state = playOne(i * 7919 + 13);
      expect(state.phase).toBe('ending');
      expect(state.endingId).not.toBeNull();
      expect(state.day).toBeLessThanOrEqual(TOTAL_DAYS);
      expect(state.day).toBeGreaterThanOrEqual(1);
      expect(state.food).toBeLessThanOrEqual(CAPS.food);
      expect(state.water).toBeLessThanOrEqual(CAPS.water);
      expect(state.stamina).toBeLessThanOrEqual(CAPS.stamina);
      expect(state.morale).toBeLessThanOrEqual(CAPS.morale);
      expect(state.morale).toBeGreaterThanOrEqual(0);
      expect(state.hp).toBeGreaterThanOrEqual(0);
      expect(state.hp).toBeLessThanOrEqual(CAPS.hp);
      expect(state.log.length).toBeLessThanOrEqual(60);
      expect(state.log.length).toBeGreaterThan(0);
      expect(ENDINGS[state.endingId as keyof typeof ENDINGS]).toBeTruthy();
    }
  });

  it('随机游玩能自然走到多种结局（不止一种判死法）', () => {
    const seen = new Set<string>();
    for (let i = 1; i <= 400; i += 1) {
      const state = playOne(i * 31337 + 5);
      if (state.endingId) seen.add(state.endingId);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it('目标导向打法有明显更高的好结局率', () => {
    const ratio = (goal: 'random' | 'signal' | 'raft') => {
      let good = 0;
      const total = 150;
      for (let i = 1; i <= total; i += 1) {
        const id = playOne(i * 6151 + 29, goal).endingId;
        if (id === 'rescue' || id === 'raft_escape') good += 1;
      }
      return good / total;
    };
    const aimed = Math.max(ratio('signal'), ratio('raft'));
    const blind = ratio('random');
    expect(aimed).toBeGreaterThan(blind);
  });
});
