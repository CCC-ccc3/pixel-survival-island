/**
 * 本轮审查修掉的缺陷，逐条钉住，避免以后再退回旧行为。
 *
 * 这些都不是「数值调平衡」，而是「文档写着 A、引擎做的是 B」的实打实缺陷：
 * 玩家会照着角色页做决策，实现错了就等于骗人。
 */

import { describe, expect, it } from 'vitest';
import { performAction, resolveNight } from '../engine';
import { changeSan, createInitialState, getMember, mentalOf, type Difficulty } from '../state';
import { deriveIncidents } from '../incidents';
import { endingTier } from '../data/endings';
import type { EndingId } from '../state';
import type { MemberId } from '../data/roster';

const fresh = (ids: MemberId[], difficulty: Difficulty = 'normal') =>
  createInitialState(20261214, ids, ids[0], difficulty);

describe('厚壳只护自己（文案三处都写「自己」）', () => {
  it('奶蛋自己掉 SAN 时 -40%，队友不掉这份好处', () => {
    const state = fresh(['naidan', 'naifen', 'nacha']);
    const before = getMember(state, 'naifen')!.san;
    changeSan(state, 'naifen', -20);
    // 队友按原价扣：不能因为队里有奶蛋就少掉
    expect(getMember(state, 'naifen')!.san).toBe(before - 20);

    const ownBefore = getMember(state, 'naidan')!.san;
    changeSan(state, 'naidan', -20);
    expect(getMember(state, 'naidan')!.san).toBe(ownBefore - 12); // -20 × 0.6
  });

  it('队友生命归零不会被厚壳救回，只有奶蛋自己有一次机会', () => {
    const state = fresh(['naidan', 'naifen', 'nacha']);
    state.food = 0;
    state.water = 0;
    getMember(state, 'naifen')!.hp = 1;
    getMember(state, 'naidan')!.hp = 1;
    const { state: after } = resolveNight(state, 'none', 'fair');
    // 两人都只剩 1 点血又没口粮：奶蛋保命活下来，队友没有被「厚壳」救
    expect(getMember(after, 'naidan')!.alive).toBe(true);
    expect(getMember(after, 'naidan')!.saved).toBe(true);
    expect(getMember(after, 'naifen')!.alive).toBe(false);
    expect(getMember(after, 'naifen')!.saved).toBe(false);
  });
});

describe('急救能压住高烧（角色页写着「中毒 / 高烧」）', () => {
  it('队列里有奶察时，有一局能把高烧处理掉', () => {
    let cured = 0;
    for (let seed = 1; seed <= 120; seed += 1) {
      const state = createInitialState(seed, ['nacha', 'naifen', 'naigou'], 'nacha', 'easy');
      state.crew[1].statuses.fever = true;
      state.crew[1].hp = 6;
      state.stamina = 20;
      const { state: after, scene } = performAction(state, 'd1-a', ['nacha']);
      if (scene.notes.some((line) => line.includes('高烧处理了'))) {
        expect(getMember(after, 'naifen')!.statuses.fever).toBeUndefined();
        cured += 1;
      }
    }
    // 25% 顾不过来，120 局里总该压下去不少次；只要不是 0 就说明真的接上了
    expect(cured).toBeGreaterThan(30);
  });
});

describe('嗅探：野兽夜袭时能提前闻到', () => {
  it('奶狗在队、没人值夜，也能拦下部分野兽夜袭', () => {
    let sniffed = 0;
    let nights = 0;
    for (let seed = 1; seed <= 260; seed += 1) {
      const state = createInitialState(seed, ['naigou', 'naifen', 'nacha'], 'naigou', 'normal');
      state.day = 5;
      state.phase = 'night';
      state.stamina = 20;
      const { scene } = resolveNight(state, 'none', 'fair');
      nights += 1;
      if (scene.notes.some((line) => line.includes('先闻到了那股味儿'))) {
        sniffed += 1;
        // 闻到味儿就等于拦下了这次夜袭，损失不该真的落到队伍头上
        expect(scene.notes.some((line) => line.includes('损失被挡了下来'))).toBe(true);
      }
    }
    expect(sniffed).toBeGreaterThan(0);
    expect(sniffed).toBeLessThan(nights);
  });
});

describe('生命归零的人这一夜不会再「自己走掉」', () => {
  it('痴呆且血已空的人按阵亡收场，不会变成离队', () => {
    for (let seed = 1; seed <= 80; seed += 1) {
      const state = createInitialState(seed, ['naifen', 'nacha', 'naigou'], 'naifen', 'hard');
      const member = state.crew[1];
      member.san = 8; // 痴呆
      member.mental = 'dementia';
      member.hp = 0; // 这一夜已经伤重归零
      state.food = 20;
      state.water = 20;
      const { state: after } = resolveNight(state, 'none', 'fair');
      const next = getMember(after, member.id)!;
      expect(next.alive).toBe(false);
      expect(next.fled).toBe(false);
    }
  });
});

describe('精神好转不重播「精神错乱」插图', () => {
  it('从痴呆回到错乱是恢复，不该再播一次错乱', () => {
    const before = fresh(['naifen', 'nacha', 'naigou']);
    const member = before.crew[0];
    member.san = 10;
    member.mental = 'dementia';
    expect(mentalOf(member)).toBe('dementia');

    const after = fresh(['naifen', 'nacha', 'naigou']);
    after.crew[0].san = 30; // >= recoverConfused(26) 且 < confused(32)
    after.crew[0].mental = 'dementia';

    const events = deriveIncidents(before, after, mentalOf);
    expect(events.map((item) => item.kind)).not.toContain('confused');
    expect(events.map((item) => item.kind)).not.toContain('dementia');
  });

  it('从清醒掉到错乱要播', () => {
    const before = fresh(['naifen', 'nacha', 'naigou']);
    const after = fresh(['naifen', 'nacha', 'naigou']);
    after.crew[0].san = 30;
    after.crew[0].mental = 'stable';
    const events = deriveIncidents(before, after, mentalOf);
    expect(events.map((item) => item.kind)).toContain('confused');
  });
});

describe('天数口径：日志里不出现第 11 天', () => {
  it('第 10 夜结算后，终局日志仍是第 10 天', () => {
    const state = fresh(['naifen', 'nacha', 'naigou']);
    state.day = 10;
    state.phase = 'night';
    state.food = 20;
    state.water = 20;
    const { state: after } = resolveNight(state, 'none', 'fair');
    expect(after.phase).toBe('ending');
    // 内部 day 会进位到 11 用于判定，但显示层（日志 / 结局页 / 菜单）统一压回 10
    expect(after.day).toBe(11);
    expect(after.log.length).toBeGreaterThan(0);
    expect(after.log.every((entry) => entry.day <= 10)).toBe(true);
    expect(after.log[after.log.length - 1].kind).toBe('ending');
    expect(after.log[after.log.length - 1].day).toBe(10);
  });
});

describe('结局分档：只有真的离开岛才分好 / 遗憾', () => {
  const withAlive = (aliveCount: number) => {
    const state = createInitialState(7, ['naifen', 'nacha', 'naigou'], 'naifen', 'normal');
    state.crew.forEach((member, index) => {
      member.alive = index < aliveCount;
      member.fled = false;
    });
    return state;
  };
  const tier = (endingId: EndingId, alive: number) => endingTier(endingId, withAlive(alive));

  it('求救 / 木筏成功：三人 = 好结局，少人 = 遗憾，一人也能算遗憾', () => {
    expect(tier('rescue', 3)).toBe('good');
    expect(tier('rescue', 2)).toBe('regret');
    expect(tier('rescue', 1)).toBe('regret');
    expect(tier('raft_escape', 3)).toBe('good');
    expect(tier('raft_escape', 2)).toBe('regret');
  });

  it('没走成的结局一律坏结局 —— 哪怕三个人都还在', () => {
    for (const id of ['signal_lost', 'raft_lost', 'split'] as EndingId[]) {
      expect(tier(id, 3)).toBe('bad');
      expect(tier(id, 2)).toBe('bad');
      expect(tier(id, 1)).toBe('bad');
    }
    for (const id of ['dehydration', 'starvation', 'injury_death', 'all_dead'] as EndingId[]) {
      expect(tier(id, 0)).toBe('bad');
    }
  });

  it('隐藏结局只在三人全留下时成立，少一个就只是没走成', () => {
    expect(tier('island_forever', 3)).toBe('secret');
    expect(tier('island_forever', 2)).toBe('bad');
    expect(tier('island_forever', 1)).toBe('bad');
  });
});
