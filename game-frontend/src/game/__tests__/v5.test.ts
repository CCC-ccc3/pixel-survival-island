import { describe, expect, it } from 'vitest';
import { dispatchOptions, getAction, nightOutlook, performAction, resolveNight, rollRandomWatcher } from '../engine';
import { createInitialState, getMember, type GameState } from '../state';
import { routeActionIds } from '../data/days';
import { pickPersonalMoments } from '../personalMoments';
import { ENDING_HINTS } from '../data/endings';
import type { MemberId } from '../data/roster';

const fresh = (seed = 20261217, ids: MemberId[] = ['naiwa', 'naifen', 'nacha']): GameState =>
  createInitialState(seed, ids, ids[0], 'normal');

describe('v5 玩家侧改进', () => {
  it('每日行动固定含一张免费休整卡 p-rest', () => {
    const state = fresh();
    for (let day = 1; day <= 10; day += 1) {
      state.day = day;
      expect(routeActionIds(state)).toContain('p-rest');
    }
  });

  it('派遣选项带出当前伤病、精神状态与 SAN', () => {
    const state = fresh();
    const naiwa = getMember(state, 'naiwa')!;
    naiwa.san = 25;
    naiwa.statuses.injury = true;
    const options = dispatchOptions(state, getAction('d1-a')!);
    const opt = options.find((item) => item.id === 'naiwa')!;
    expect(opt.statuses).toContain('受伤');
    expect(opt.mental).toBe('confused');
    expect(opt.san).toBe(25);
  });

  it('夜间预报：无人守夜拦下 0%，奶鸡 85%，其他人 60%', () => {
    const withoutChicken = fresh(20261217, ['naiwa', 'naifen', 'nacha']);
    withoutChicken.day = 3;
    expect(nightOutlook(withoutChicken, 'none').interceptChance).toBe(0);
    const normal = nightOutlook(withoutChicken, 'watch', 'naiwa');
    expect(normal.interceptChance).toBeCloseTo(0.6);
    expect(normal.staminaCost).toBe(4);
    expect(normal.dangerChance).toBeGreaterThan(0);
    expect(normal.dangerChance).toBeLessThan(1);

    const withChicken = fresh(20261217, ['naiji', 'naifen', 'nacha']);
    const dawn = nightOutlook(withChicken, 'watch', 'naiji');
    expect(dawn.interceptChance).toBeCloseTo(0.85);
    expect(dawn.staminaCost).toBe(0);
  });

  it('听天由命：天选 +10%、15% 睡着，期望与真随机抽人正确', () => {
    const state = fresh();
    const preview = nightOutlook(state, 'random');
    expect(preview.watcherId).toBeNull();
    expect(preview.watcherName).toBeNull();
    expect(preview.sleepChance).toBe(0.15);
    expect(preview.effectiveChance).toBeCloseTo(0.85);
    // 普通人醒着时 60% + 10% = 70%，再乘 85% 醒着概率
    expect(preview.interceptChance).toBeCloseTo(0.85 * 0.7);
    expect(preview.staminaCost).toBe(4);
    const ids = state.crew.map((member) => member.id);
    const picks = new Set(Array.from({ length: 40 }, () => rollRandomWatcher(state)));
    expect(picks.size).toBeGreaterThan(1);
    for (const id of picks) expect(ids).toContain(id);

    let slept = 0;
    let awake = 0;
    for (let seed = 1; seed <= 80; seed += 1) {
      const s = fresh(seed);
      const text = resolveNight(s, 'random', 'fair').scene.notes.join('\n');
      expect(text).toContain('【天选】');
      if (text.includes('靠着棚柱睡着了')) slept += 1;
      else awake += 1;
    }
    expect(slept).toBeGreaterThan(0);
    expect(awake).toBeGreaterThan(0);
    expect(slept + awake).toBe(80);
  });

  it('行动与守夜会记到个人事迹里', () => {
    const state = fresh();
    const { state: afterAction } = performAction(state, 'd1-a', ['naiwa']);
    expect(afterAction.deeds?.naiwa?.actions).toBe(1);
    const afterNight = resolveNight(afterAction, 'watch', 'fair', 'naifen').state;
    expect(afterNight.deeds?.naifen?.watches).toBe(1);
  });

  it('角色个人小事件一局只触发一次', () => {
    const state = fresh();
    const first = pickPersonalMoments(state, state, {
      phase: 'day',
      actionSkill: 'water',
      assigned: ['naiwa'],
      success: true,
    });
    expect(first.map((item) => item.id)).toContain('moment-naiwa');
    const second = pickPersonalMoments(state, state, {
      phase: 'day',
      actionSkill: 'water',
      assigned: ['naiwa'],
      success: true,
    });
    expect(second.map((item) => item.id)).not.toContain('moment-naiwa');
  });

  it('队长阵亡时，两名幸存者各说一句不同的话', () => {
    const state = fresh();
    getMember(state, 'naiwa')!.hp = 0;
    const { scene } = resolveNight(state, 'none', 'fair');
    expect(scene.reactions).toHaveLength(2);
    expect(new Set(scene.reactions!.map((item) => item.line)).size).toBe(2);
  });

  it('结局收录每个结局都有线索，隐藏结局保持问号', () => {
    expect(Object.keys(ENDING_HINTS)).toHaveLength(10);
    expect(ENDING_HINTS.island_forever).toBe('？？？');
    expect(ENDING_HINTS.rescue.length).toBeGreaterThan(4);
  });
});
