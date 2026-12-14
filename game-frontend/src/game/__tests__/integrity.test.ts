/**
 * 整局完整性回归：用真实引擎连续跑完整对局，守住「不会死锁、不会越界」这条底线。
 *
 * 背景：hard 难度下队长可能阵亡，而 canDispatch 曾继续用死队长的残余SAN限制派遣，
 * 导致白天无一人可派、界面又没有「跳过一天」的入口 —— 整局永久卡死。
 * 上面的单元用例锁死单点，这里再用大量随机对局兜住同类问题。
 */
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
import { aliveMembers, CAPS, HP_CAP, SAN_CAP, TOTAL_DAYS, type Difficulty, type GameState } from '../state';
import { getAction } from '../data/days';
import type { MemberId } from '../data/roster';

function checkInvariants(state: GameState, where: string): void {
  expect(state.day >= 1 && state.day <= TOTAL_DAYS + 1, `${where}: day=${state.day}`).toBe(true);
  expect(state.food >= 0 && state.food <= CAPS.food, `${where}: food=${state.food}`).toBe(true);
  expect(state.water >= 0 && state.water <= CAPS.water, `${where}: water=${state.water}`).toBe(true);
  expect(state.stamina >= 0 && state.stamina <= CAPS.stamina, `${where}: stamina=${state.stamina}`).toBe(true);
  for (const member of state.crew) {
    expect(member.hp >= 0 && member.hp <= HP_CAP, `${where}: ${member.id} hp=${member.hp}`).toBe(true);
    expect(member.san >= 0 && member.san <= SAN_CAP, `${where}: ${member.id} san=${member.san}`).toBe(true);
  }
  const ids = state.log.map((entry) => entry.id);
  expect(new Set(ids).size, `${where}: 日志 id 重复`).toBe(ids.length);
}

function play(seed: number, difficulty: Difficulty): { state: GameState; stuck: string | null } {
  let state = createRun(seed, undefined, undefined, difficulty);
  for (let step = 0; step < 200 && state.phase !== 'ending'; step += 1) {
    checkInvariants(state, `seed=${seed}/${difficulty}/step=${step}`);
    if (state.day > TOTAL_DAYS) {
      state = judgeFinal(state).state;
      break;
    }
    if (state.phase === 'day') {
      if (state.day === 3 && state.route === null) {
        state = lockRoute(state, seed % 2 ? 'signal' : 'raft').state;
        continue;
      }
      const options = availableActions(state).filter((option) => !option.lockedReason);
      const alive = aliveMembers(state).map((member) => member.id);
      const dispatchable = options.filter((option) => {
        const action = getAction(option.id)!;
        if (alive.some((id) => canDispatch(state, action, [id]) === null)) return true;
        return alive.length >= 2 && canDispatch(state, action, alive.slice(0, 2)) === null;
      });
      if (!dispatchable.length) return { state, stuck: `day ${state.day} 无人可派` };

      const action = getAction(dispatchable[0].id)!;
      const ranked = dispatchOptions(state, action)
        .slice()
        .sort((a, b) => b.points - a.points || b.obedience - a.obedience)
        .map((option) => option.id);
      let assigned: MemberId[] = ranked.slice(0, Math.max(action.minWorkers, 1));
      if (canDispatch(state, action, assigned) !== null) {
        const solo = alive.find((id) => canDispatch(state, action, [id]) === null);
        assigned = solo ? [solo] : [];
      }
      if (!assigned.length) return { state, stuck: `day ${state.day} 派遣被全拒` };
      state = performAction(state, action.id, assigned).state;
    } else {
      state = resolveNight(state, 'watch', 'fair', aliveMembers(state)[0]?.id ?? null).state;
    }
  }
  checkInvariants(state, `seed=${seed}/${difficulty}/end`);
  expect(state.phase, `seed=${seed}/${difficulty} 200 步未结束`).toBe('ending');
  return { state, stuck: null };
}

describe('整局完整性', () => {
  it('三档难度各 40 局都能正常收场，不出现卡死', () => {
    const stuck: string[] = [];
    for (const difficulty of ['easy', 'normal', 'hard'] as Difficulty[]) {
      for (let seed = 1; seed <= 40; seed += 1) {
        const result = play(seed * 37 + 11, difficulty);
        if (result.stuck) stuck.push(`${difficulty}/seed=${seed * 37 + 11}/${result.stuck}`);
      }
    }
    expect(stuck.slice(0, 5), `卡死 ${stuck.length} 局`).toEqual([]);
  });
});
