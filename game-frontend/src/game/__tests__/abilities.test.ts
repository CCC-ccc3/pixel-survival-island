/**
 * 7 名角色的 14 条能力必须真的生效。
 *
 * 这些用例存在的意义：v4.4 复查发现 5 条能力「角色页写着、引擎里没有」，
 * 玩家能直接验证到（"两栖说必成，为什么还会失败"）。这里逐条钉住实现。
 */

import { describe, expect, it } from 'vitest';
import { canDispatch, effectiveChance, performAction, resolveNight, successChance } from '../engine';
import { createInitialState, obedience, type Difficulty } from '../state';
import { getAction, lockReason } from '../data/days';
import { LATE_GAME } from '../data/script';
import { EffectCtx, applyEffects } from '../effects';
import { createRng } from '../rng';

const fresh = (ids: Parameters<typeof createInitialState>[1], difficulty: Difficulty = 'normal') =>
  createInitialState(20261210, ids, ids?.[0], difficulty);

describe('正面能力真的生效', () => {
  it('两栖：取水 / 涉水不掷骰，恒为必成', () => {
    const state = fresh(['naiwa', 'naifen', 'nacha']);
    const water = getAction('d1-a')!;
    expect(successChance(state, water, ['naiwa'])).toBe(1);
    expect(effectiveChance(state, water, ['naiwa'])).toBe(1);
    // 体力见底也照样成，因为它根本没掷骰
    const drained = { ...state, stamina: 0 };
    expect(effectiveChance(drained, water, ['naiwa'])).toBe(1);
    // 换了别人就不是必成，说明加成确实挂在奶蛙身上
    expect(successChance(state, water, ['naifen'])).toBeLessThan(1);
  });

  it('两栖：每夜额外补 1 份淡水', () => {
    const state = fresh(['naiwa', 'naifen', 'nacha']);
    const { scene } = resolveNight(state, 'none', 'fair');
    expect(scene.notes.join('\n')).toContain('【两栖】');
  });

  it('巧手：建造类行动的材料需求与消耗各少 1', () => {
    const state = fresh(['naifen', 'nacha', 'naigou']);
    const build = getAction('r4-a')!;
    const need = build.lock.wood ?? 0;
    expect(need).toBeGreaterThan(0);
    state.inventory.wood = Math.max(0, need - 1);
    state.inventory.vine = Math.max(0, (build.lock.vine ?? 0) - 1);
    expect(lockReason(state, build)).toBeNull();

    // 消耗侧：同一组木材扣减效果，带【巧手】时少扣 1（必须是两份独立的状态，否则共用同一个 inventory）
    const stocked = JSON.parse(JSON.stringify(state)) as typeof state;
    stocked.inventory.wood = 10;
    stocked.inventory.vine = 10;
    const plain = JSON.parse(JSON.stringify(stocked)) as typeof state;
    const ctxPlain = new EffectCtx(plain, ['naifen'], createRng(1, 0));
    applyEffects(plain, [{ add: { wood: -3, vine: -2 } }], ctxPlain);
    const withCraft = JSON.parse(JSON.stringify(stocked)) as typeof state;
    const ctxCraft = new EffectCtx(withCraft, ['naifen'], createRng(1, 0), null, { hurt: 1, san: 1 }, 1);
    applyEffects(withCraft, [{ add: { wood: -3, vine: -2 } }], ctxCraft);
    expect(withCraft.inventory.wood - plain.inventory.wood).toBe(1);
    expect(withCraft.inventory.vine - plain.inventory.vine).toBe(1);
  });

  it('机敏：搜刮 / 攀爬 +15%', () => {
    const state = fresh(['naishu', 'naifen', 'nacha']);
    const action = getAction('p-scavenge')!;
    const ob = obedience(state.crew[0]);
    const expected = Math.min(
      0.96,
      Math.max(0.05, (action.chance + 0.09 * 2) * (0.55 + ob / 220) + 0.05 + 0.15),
    );
    expect(successChance(state, action, ['naishu'])).toBeCloseTo(expected, 5);
  });

  it('机敏：成功后 25% 概率多带一样材料', () => {
    let extra = 0;
    for (let seed = 1; seed <= 240; seed += 1) {
      const state = createInitialState(seed, ['naishu', 'naifen', 'nacha'], 'naishu', 'easy');
      const before = state.inventory.wood + state.inventory.vine;
      const { scene } = performAction(state, 'p-scavenge', ['naishu']);
      if (scene.notes.some((line) => line.includes('【机敏】'))) extra += 1;
      expect(state.inventory.wood + state.inventory.vine).toBeGreaterThanOrEqual(before);
    }
    // 240 次里约 25% 命中；给足区间，只要不是 0 或全中即可
    expect(extra).toBeGreaterThan(25);
    expect(extra).toBeLessThan(120);
  });
});

describe('负面能力真的生效', () => {
  it('体弱：奶察在队，夜里少恢复 1 点体力', () => {
    const state = fresh(['nacha', 'naifen', 'naigou']);
    const { scene } = resolveNight(state, 'none', 'fair');
    expect(scene.notes.join('\n')).toContain('【体弱】');
  });

  it('神经质：SAN低于 40 时整夜睡不着', () => {
    const state = fresh(['naiji', 'naifen', 'nacha']);
    state.crew[0].san = 30;
    const { scene } = resolveNight(state, 'none', 'fair');
    expect(scene.notes.join('\n')).toContain('【神经质】');
    // SAN够高时不触发
    const calm = fresh(['naiji', 'naifen', 'nacha']);
    expect(resolveNight(calm, 'none', 'fair').scene.notes.join('\n')).not.toContain('【神经质】');
  });

  it('厚壳：第一次生命归零时保留 1 点，一局一次（reap 之前先保命）', () => {
    const state = fresh(['naidan', 'naifen', 'nacha']);
    state.crew[0].hp = 1;
    state.food = 0; // 夜里挨饿扣 1 点 → hp 归零
    state.water = 20;
    const { scene, state: after } = resolveNight(state, 'none', 'fair');
    // 保命必须真的触发，且人还活着
    expect(scene.notes.join('\n')).toContain('硬扛住了那一下');
    expect(scene.notes.join('\n')).not.toContain('没能撑住');
    expect(after.crew[0].hp).toBe(1);
    expect(after.crew[0].alive).toBe(true);
    expect(after.crew[0].saved).toBe(true);
  });

  it('中暑恢复减半、生病恢复 -2（状态说明不再骗人）', () => {
    // 夜里的随机事件会带来额外体力浮动，所以这里比对「结算提示」而不是净变化
    const base = fresh(['naifen', 'nacha', 'naigou']);
    expect(resolveNight(base, 'none', 'fair').scene.notes.join('\n')).not.toContain('【中暑】');

    const hot = fresh(['naifen', 'nacha', 'naigou']);
    hot.crew[0].statuses.heatstroke = true;
    expect(resolveNight(hot, 'none', 'fair').scene.notes.join('\n')).toContain('【中暑】');

    const sick = fresh(['naifen', 'nacha', 'naigou']);
    sick.crew[0].statuses.sick = true;
    expect(resolveNight(sick, 'none', 'fair').scene.notes.join('\n')).toContain('【生病】');
  });
});

describe('Day10 主线卡：两个人最稳，一个人也能勉强', () => {
  it('只剩一个人时不再被卡死，但要吃 -15%', () => {
    const state = fresh(['naifen', 'nacha', 'naigou']);
    state.day = 10;
    state.route = 'raft';
    state.raftProgress = 2;
    state.crew[1].alive = false;
    state.crew[2].alive = false;
    const action = getAction('r10-a')!;
    expect(canDispatch(state, action, ['naifen'])).toBeNull();

    // 单人：按「同一个人的技能分与服从度，再扣 15%」算，逐项对齐公式
    const ob = obedience(state.crew[0]);
    const expected = Math.min(
      0.96,
      Math.max(0.05, (action.chance + 0.09 * 2) * (0.55 + ob / 220) + 0.05 - 0.15),
    );
    expect(successChance(state, action, ['naifen'])).toBeCloseTo(expected, 5);
  });
});

describe('末期加压', () => {
  it('从第 7 天起夜间坏事件明显更多', () => {
    expect(LATE_GAME.fromDay).toBe(7);
    const count = (day: number) => {
      let bad = 0;
      for (let seed = 1; seed <= 400; seed += 1) {
        const state = createInitialState(seed, ['naifen', 'nacha', 'naigou'], 'naifen', 'normal');
        state.day = day;
        state.phase = 'night';
        const { scene } = resolveNight(state, 'none', 'fair');
        if (scene.tone === 'bad') bad += 1;
      }
      return bad;
    };
    const early = count(4);
    const late = count(9);
    expect(late).toBeGreaterThan(early);
  });
});
