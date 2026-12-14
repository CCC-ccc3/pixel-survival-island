/**
 * SAN 精神状态：数值低到一定程度必须真的改变玩法，而不是只换了个名字。
 *
 * 钉住四件事：阈值与滞回、服从度惩罚、派遣限制、夜间死亡的全队 SAN 代价。
 */
import { describe, expect, it } from 'vitest';
import { canDispatch, resolveNight, successChance } from '../engine';
import {
  changeSan,
  createInitialState,
  getMember,
  mentalOf,
  MENTAL_THRESHOLD,
  obedience,
} from '../state';
import { getAction } from '../data/days';

const CREW = ['naiwa', 'naifen', 'nacha'] as const;
const fresh = () => createInitialState(20261210, [...CREW], 'naiwa', 'normal');
/** 直接改 SAN 后走一次正规入口，让 mental 状态按规则刷新 */
const setSan = (state: ReturnType<typeof fresh>, id: (typeof CREW)[number], value: number) => {
  const member = getMember(state, id)!;
  member.san = value;
  changeSan(state, id, 0);
};

describe('SAN 阈值与精神状态', () => {
  it('跌破阈值变错乱 / 痴呆，回升有滞回，不会在临界点反复跳', () => {
    const state = fresh();
    const member = state.crew[0];

    setSan(state, 'naiwa', MENTAL_THRESHOLD.confused - 1);
    expect(mentalOf(member)).toBe('confused');

    setSan(state, 'naiwa', MENTAL_THRESHOLD.confused);
    expect(mentalOf(member)).toBe('confused'); // 错乱要回到 42 才清醒

    setSan(state, 'naiwa', MENTAL_THRESHOLD.recoverStable - 1);
    expect(mentalOf(member)).toBe('confused');
    setSan(state, 'naiwa', MENTAL_THRESHOLD.recoverStable);
    expect(mentalOf(member)).toBe('stable');

    setSan(state, 'naiwa', MENTAL_THRESHOLD.dementia - 1);
    expect(mentalOf(member)).toBe('dementia');
    setSan(state, 'naiwa', MENTAL_THRESHOLD.recoverConfused - 1);
    expect(mentalOf(member)).toBe('dementia'); // 痴呆要回到 26 才退回错乱
    setSan(state, 'naiwa', MENTAL_THRESHOLD.recoverConfused);
    expect(mentalOf(member)).toBe('confused');
  });

  it('精神错乱会额外拉低服从度，成功率也跟着掉', () => {
    const state = fresh();
    const action = getAction('p-scavenge')!;

    setSan(state, 'naiwa', 45);
    const highOb = obedience(getMember(state, 'naiwa')!);
    const highChance = successChance(state, action, ['naiwa']);

    // 清醒跌到 32 以下才进入错乱；42 是往回恢复时的门槛
    setSan(state, 'naiwa', 30);
    const lowOb = obedience(getMember(state, 'naiwa')!);
    const lowChance = successChance(state, action, ['naiwa']);

    expect(mentalOf(getMember(state, 'naiwa')!)).toBe('confused');
    expect(highOb - lowOb).toBeGreaterThanOrEqual(18);
    expect(lowChance).toBeLessThan(highChance - 0.1);
  });

  it('痴呆的人不能单独出门，但有人带就行；全员痴呆时仍放行避免卡死', () => {
    const state = fresh();
    const action = getAction('p-scavenge')!;

    setSan(state, 'naiwa', 10);
    expect(canDispatch(state, action, ['naiwa'])).toContain('得有人带着');
    expect(canDispatch(state, action, ['naiwa', 'naifen'])).toBeNull();

    setSan(state, 'naifen', 10);
    setSan(state, 'nacha', 10);
    expect(canDispatch(state, action, ['naiwa'])).toBeNull();
  });
});

describe('死亡与 SAN', () => {
  it('有人死了，剩下的人每人掉 12 SAN；队长倒下另有交接提示', () => {
    const state = fresh();
    getMember(state, 'naifen')!.hp = 0;
    const { scene } = resolveNight(state, 'none', 'fair');
    const notes = scene.notes.join('\n');
    expect(notes).toContain('没能撑住');
    expect(notes).toContain('SAN -12');
  });

  it('队长阵亡时，代队长接手且不会把口粮继续分给死人', () => {
    const state = fresh();
    getMember(state, state.captain)!.hp = 0;
    const deadSan = getMember(state, state.captain)!.san;
    const { scene, state: after } = resolveNight(state, 'none', 'captain');
    const notes = scene.notes.join('\n');
    expect(notes).toContain('队长没了');
    expect(notes).toContain('此后由他领队');
    // 死人不会再吃到「有人死了 -12」这份惩罚（测试里 hp=0 是人为预设的）
    expect(getMember(after, state.captain)!.san).toBeGreaterThanOrEqual(deadSan);
  });
});
