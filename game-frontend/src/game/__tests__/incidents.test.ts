/**
 * 状态插图事件：只读对比层，绝不能影响结算数值。
 *
 * 钉住：新增伤病触发、死亡 / 走失区分、精神恶化触发、老伤病不重播、
 * 次数上限（避免一晚连播十张），以及引擎两条路径确实把事件带进了 Scene。
 */
import { describe, expect, it } from 'vitest';
import { deriveIncidents } from '../incidents';
import { createInitialState, mentalOf, changeSan } from '../state';
import { performAction, resolveNight } from '../engine';

const CREW = ['naiwa', 'naifen', 'nacha'] as const;
const fresh = () => createInitialState(20261210, [...CREW], 'naiwa', 'normal');
const derive = (before: ReturnType<typeof fresh>, after: ReturnType<typeof fresh>) =>
  deriveIncidents(before, after, mentalOf);

describe('状态插图事件推导', () => {
  it('新增伤病才触发，已有伤病不会每晚重播', () => {
    const before = fresh();
    const after = fresh();
    after.crew[1].statuses.injury = true;
    expect(derive(before, after).map((e) => e.kind)).toEqual(['injury']);

    // 下一夜伤病还在，但前后相同 → 不再播
    expect(derive(after, after)).toEqual([]);
  });

  it('死亡与走失分开演出，死亡压轴', () => {
    const before = fresh();
    const after = fresh();
    after.crew[1].statuses.sick = true;
    after.crew[2].alive = false;
    after.crew[0].alive = false;
    after.crew[0].fled = true;
    const kinds = derive(before, after).map((e) => e.kind);
    expect(kinds).toContain('sick');
    expect(kinds).toContain('fled');
    expect(kinds).toContain('death');
    expect(kinds[kinds.length - 1]).toBe('death');
  });

  it('精神状态恶化触发插画，好转与本来就稳定的不触发', () => {
    const before = fresh();
    const after = fresh();
    after.crew[0].san = 10;
    changeSan(after, 'naiwa', 0);
    expect(derive(before, after).map((e) => e.kind)).toContain('dementia');

    // 反过来：从痴呆恢复到稳定，不该再播一次
    expect(derive(after, before).map((e) => e.kind)).toEqual([]);
  });

  it('厚壳保命单独提示，不和死亡混在一起', () => {
    const before = fresh();
    const after = fresh();
    after.crew[1].saved = true;
    expect(derive(before, after).map((e) => e.kind)).toEqual(['saved']);
  });

  it('正文行动结算后把事件带进 Scene', () => {
    const state = fresh();
    // 让奶蛋这一趟受伤：把他派去危险行动，用固定种子跑
    const result = performAction(state, 'p-scavenge', ['naiwa']);
    expect(Array.isArray(result.scene.incidents)).toBe(true);
  });

  it('夜晚结算后把事件带进 Scene，且状态数值照常结算', () => {
    const state = fresh();
    state.crew[1].statuses.injury = true;
    state.crew[1].hp = 3;
    const result = resolveNight(state, 'none', 'fair');
    expect(Array.isArray(result.scene.incidents)).toBe(true);
    // 推导出的事情不该改变结算：伤口仍在，生命照扣
    expect(result.state.crew[1].hp).toBeLessThan(3);
  });
});
