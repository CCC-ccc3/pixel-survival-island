import { describe, expect, it } from 'vitest';
import {
  availableActions,
  canDispatch,
  createRun,
  dispatchOptions,
  judgeFinal,
  lockRoute,
  performAction,
  resolveNight,
} from '../engine';
import { aliveMembers, TOTAL_DAYS, type GameState } from '../state';
import { getAction } from '../data/days';
import { createRng } from '../rng';

interface Bad {
  seed: number;
  reason: string;
  detail?: string;
}

const issues: Bad[] = [];

function check(state: GameState, seed: number, where: string): void {
  const nums = [state.food, state.water, state.stamina, state.bandage, state.inventory.wood, state.inventory.vine, state.inventory.mirror];
  for (const value of nums) {
    if (!Number.isFinite(value) || value < 0) issues.push({ seed, reason: 'resource-invalid', detail: `${where} ${value}` });
  }
  for (const member of state.crew) {
    if (!Number.isFinite(member.san) || member.san < 0 || member.san > 100) {
      issues.push({ seed, reason: 'san-out-of-range', detail: `${where} ${member.id}=${member.san}` });
    }
    if (!Number.isFinite(member.hp) || member.hp < 0 || member.hp > 10) {
      issues.push({ seed, reason: 'hp-out-of-range', detail: `${where} ${member.id}=${member.hp}` });
    }
    if (!Number.isFinite(member.fatigue) || member.fatigue < 0 || member.fatigue > 8) {
      issues.push({ seed, reason: 'fatigue-out-of-range', detail: `${where} ${member.id}=${member.fatigue}` });
    }
    if (member.alive && member.hp <= 0) issues.push({ seed, reason: 'alive-with-zero-hp', detail: `${where} ${member.id}` });
    if (!member.alive && member.hp > 0 && !member.fled) issues.push({ seed, reason: 'dead-with-hp', detail: `${where} ${member.id}=${member.hp}` });
  }
  if (state.log.length > 80) issues.push({ seed, reason: 'log-overflow', detail: where });
  if (state.day < 1 || state.day > TOTAL_DAYS + 1) issues.push({ seed, reason: 'day-out-of-range', detail: `${where} day=${state.day}` });
}

function play(seed: number, mode: 'random' | 'greedy'): { state: GameState; steps: number; stuck: boolean } {
  let state = createRun(seed);
  const rng = createRng(seed ^ 0x5f3759df, 7);
  let steps = 0;
  while (state.phase !== 'ending' && steps < 400) {
    steps += 1;
    if (state.phase === 'day') {
      if (state.day === 3 && !state.route) {
        const r = lockRoute(state, mode === 'random' ? rng.pick(['signal', 'raft'] as const) : 'signal');
        state = r.state;
        check(state, seed, 'route');
        continue;
      }
      if (state.day > TOTAL_DAYS) {
        state = judgeFinal(state).state;
        break;
      }
      const options = availableActions(state).filter((option) => !option.lockedReason);
      const alive = aliveMembers(state).map((m) => m.id);
      const pair = alive.slice(0, 2);
      const usable = options.filter((option) => {
        const action = getAction(option.id)!;
        if (action.minWorkers >= 2) return pair.length >= 2 && canDispatch(state, action, pair) === null;
        return alive.some((id) => canDispatch(state, action, [id]) === null);
      });
      if (!usable.length) return { state, steps, stuck: true };
      const option = mode === 'random' ? rng.pick(usable) : usable[0];
      const action = getAction(option.id)!;
      const ranked = dispatchOptions(state, action).slice().sort((a, b) => b.points - a.points || b.obedience - a.obedience);
      let assigned = ranked.slice(0, Math.max(action.minWorkers, 1)).map((entry) => entry.id);
      if (canDispatch(state, action, assigned) !== null) {
        const solo = ranked.map((entry) => entry.id).find((id) => canDispatch(state, action, [id]) === null);
        if (!solo) return { state, steps, stuck: true };
        assigned = [solo];
      }
      if (mode === 'random' && rng.chance(0.3) && canDispatch(state, action, [ranked[0].id]) === null) {
        assigned = [ranked[0].id];
      }
      const result = performAction(state, action.id, assigned);
      state = result.state;
      check(state, seed, 'action');
    } else {
      const watch = mode === 'random' ? rng.pick(['watch', 'none', 'random'] as const) : 'watch';
      const ration = mode === 'random' ? rng.pick(['fair', 'captain', 'weak'] as const) : 'fair';
      const result = resolveNight(state, watch, ration, watch === 'watch' ? aliveMembers(state)[0]?.id ?? null : null);
      state = result.state;
      check(state, seed, 'night');
    }
  }
  return { state, steps, stuck: false };
}

/**
 * 长跑回归：把整局交给「稳健打法」与「随便乱点」两种机器人反复跑，
 * 只断言不变量（不卡死 / 数值不越界 / 一定收场）——数值平衡的断言留给 balance.test.ts。
 */
describe('对局模拟', () => {
  it('500 局随机 / 稳健打法都不会卡死、不会出现越界数值', () => {
    let stuck = 0;
    let unfinished = 0;
    for (let seed = 1; seed <= 500; seed += 1) {
      const mode = seed % 2 === 0 ? 'random' : 'greedy';
      const { state, stuck: isStuck } = play(seed, mode);
      if (isStuck) {
        stuck += 1;
        issues.push({ seed, reason: 'stuck', detail: mode });
      }
      if (state.phase !== 'ending') {
        unfinished += 1;
        issues.push({ seed, reason: 'unfinished', detail: `${mode} day=${state.day}` });
      }
    }
    if (issues.length) console.log('ISSUES', JSON.stringify(issues.slice(0, 20), null, 1));
    console.log('SUMMARY', JSON.stringify({ stuck, unfinished, issues: issues.length }));
    expect(issues).toEqual([]);
  });
});
