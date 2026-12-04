import { describe, expect, it } from 'vitest';
import {
  availableActions,
  createRun,
  decideEnding,
  judgeFinal,
  lockRoute,
  performAction,
  resolveNight,
} from '../engine';
import { ENDINGS } from '../data/endings';
import { INITIAL } from '../state';
import type { GameState } from '../state';

function stateFrom(overrides: Partial<GameState>): GameState {
  return { ...createRun(1), ...overrides };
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

  it('无伤时生命归零不触发重伤不治', () => {
    expect(decideEnding(stateFrom({ injury: false, hp: 0, morale: 60, route: 'signal', signalProgress: 1 }))).toBe(
      'signal_lost',
    );
  });

  it('士气 ≤ 10 触发分道扬镳，11 不触发', () => {
    expect(decideEnding(stateFrom({ morale: 10 }))).toBe('split');
    expect(decideEnding(stateFrom({ morale: 11 }))).not.toBe('split');
  });

  it('求救线：装置架设且加固 → 救援抵达', () => {
    const state = stateFrom({ route: 'signal', signalProgress: 1 });
    state.flags.signalStable = true;
    expect(decideEnding(state)).toBe('rescue');
  });

  it('求救线：装置未加固 → 功亏一篑', () => {
    const state = stateFrom({ route: 'signal', signalProgress: 1 });
    state.flags.signalStable = false;
    expect(decideEnding(state)).toBe('signal_lost');
  });

  it('木筏线：加固后出海 → 木筏出逃成功', () => {
    const state = stateFrom({ route: 'raft' });
    state.flags.raftReinforced = true;
    expect(decideEnding(state)).toBe('raft_escape');
  });

  it('木筏线：未加固 → 木筏倾覆', () => {
    const state = stateFrom({ route: 'raft' });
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
    // 等价于 Day2 白天结束时只剩 1 份淡水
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
    const state = stateFrom({ day: 4, phase: 'night', injury: true, bandage: 0, hp: 2, food: 5, water: 5 });
    const result = resolveNight(state);
    expect(result.state.endingId).toBe('injury_death');
  });

  it('士气崩盘 → 分道扬镳', () => {
    const result = judgeFinal(stateFrom({ day: 5, morale: 5 }));
    expect(result.state.endingId).toBe('split');
  });

  it('求救线：架装置 + Day4 加固 → 救援抵达', () => {
    let state = lockRoute(
      stateFrom({ day: 3, phase: 'day', food: 9, water: 9, inventory: { wood: 2, vine: 0, mirror: 1 } }),
      'signal',
    ).state;
    state = performAction(state, 'd3-signal-a').state;
    expect(state.signalProgress).toBe(1);
    state = resolveNight(state).state;
    state = performAction(state, 'd4-signal-a').state;
    expect(state.flags.signalStable).toBe(true);
    state = resolveNight(state).state;
    expect(state.phase).toBe('ending');
    expect(state.endingId).toBe('rescue');
  });

  it('求救线：Day4 没维护装置 → 功亏一篑', () => {
    let state = lockRoute(
      stateFrom({ day: 3, phase: 'day', food: 9, water: 9, inventory: { wood: 2, vine: 0, mirror: 1 } }),
      'signal',
    ).state;
    state = performAction(state, 'd3-signal-a').state;
    state = resolveNight(state).state;
    state = performAction(state, 'd4-signal-b').state;
    state = resolveNight(state).state;
    expect(state.endingId).toBe('signal_lost');
  });

  it('木筏线：Day4 完工立刻出发 → 自制木筏出逃', () => {
    const state = stateFrom({ day: 4, phase: 'day', route: 'raft', raftProgress: 2, food: 4, water: 4 });
    const result = performAction(state, 'd4-raft-a');
    expect(result.state.phase).toBe('ending');
    expect(result.state.endingId).toBe('raft_escape');
  });

  it('木筏线：拖到 Day5 且没加固 → 木筏倾覆', () => {
    const result = judgeFinal(stateFrom({ day: 5, route: 'raft' }));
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

function playOne(runSeed: number): GameState {
  const rand = lcg(runSeed);
  let state = createRun(runSeed);
  let guard = 0;
  while (state.phase !== 'ending' && guard < 40) {
    guard += 1;
    if (state.day >= 5 && state.phase === 'day') {
      state = judgeFinal(state).state;
      continue;
    }
    if (state.day === 3 && state.route === null && state.phase === 'day') {
      state = lockRoute(state, rand() < 0.5 ? 'signal' : 'raft').state;
      continue;
    }
    if (state.phase === 'day') {
      const options = availableActions(state).filter((action) => !action.lockedReason);
      if (options.length === 0) break;
      const pick = options[Math.floor(rand() * options.length)];
      state = performAction(state, pick.id).state;
      continue;
    }
    state = resolveNight(state).state;
  }
  return state;
}

describe('随机模拟不变量', () => {
  it('3000 局随机游玩不会出现越界状态', () => {
    for (let i = 1; i <= 3000; i += 1) {
      const state = playOne(i * 7919 + 13);
      expect(state.phase).toBe('ending');
      expect(state.endingId).not.toBeNull();
      expect(state.day).toBeLessThanOrEqual(5);
      expect(state.day).toBeGreaterThanOrEqual(1);
      expect(state.food).toBeLessThanOrEqual(20);
      expect(state.water).toBeLessThanOrEqual(20);
      expect(state.morale).toBeLessThanOrEqual(100);
      expect(state.morale).toBeGreaterThanOrEqual(0);
      expect(state.hp).toBeGreaterThanOrEqual(0);
      expect(state.hp).toBeLessThanOrEqual(10);
      expect(state.log.length).toBeLessThanOrEqual(60);
      expect(state.log.length).toBeGreaterThan(0);
      expect(ENDINGS[state.endingId as keyof typeof ENDINGS]).toBeTruthy();
    }
  });

  it('随机游玩能自然走到多种结局（不止一种判死法）', () => {
    const seen = new Set<string>();
    for (let i = 1; i <= 800; i += 1) {
      const state = playOne(i * 31337 + 5);
      if (state.endingId) seen.add(state.endingId);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });
});
