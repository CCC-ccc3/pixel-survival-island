import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/game/state';
import { isUsableState } from '../runStore';

/**
 * 存档是原样 JSON，坏掉一份就可能让整页白屏（引擎直接对角色 id 取下标）。
 * 这里钉住「什么算能用」：宁可让玩家重开，也不能把坏数据喂进引擎。
 */
describe('isUsableState：存档结构校验', () => {
  const good = () => createInitialState(20261210, ['naiwa', 'naifen', 'nacha'], 'naiwa', 'normal');

  it('正常初始状态可以通过', () => {
    expect(isUsableState(good())).toBe(true);
  });

  it('版本号不是 3 直接拒绝', () => {
    const state = { ...good(), version: 2 };
    expect(isUsableState(state)).toBe(false);
  });

  it('队伍不是三个人拒绝', () => {
    const state = good();
    state.crew = state.crew.slice(0, 2);
    expect(isUsableState(state)).toBe(false);
  });

  it('出现未知角色 id 拒绝（这是白屏的主因）', () => {
    const state = good();
    state.crew[1] = { ...state.crew[1], id: 'nobody' as never };
    expect(isUsableState(state)).toBe(false);
  });

  it('队长不在队伍里拒绝', () => {
    const state = { ...good(), captain: 'nobody' as never };
    expect(isUsableState(state)).toBe(false);
  });

  it('缺 statuses 拒绝', () => {
    const state = good();
    // @ts-expect-error 故意构造坏数据
    delete state.crew[0].statuses;
    expect(isUsableState(state)).toBe(false);
  });

  it('数值是 NaN 或缺失拒绝', () => {
    expect(isUsableState({ ...good(), food: Number.NaN })).toBe(false);
    expect(isUsableState({ ...good(), stamina: undefined })).toBe(false);
  });

  it('阶段不合法拒绝', () => {
    expect(isUsableState({ ...good(), phase: 'dawn' })).toBe(false);
  });

  it('天数超出剧本范围拒绝（否则会卡在加载页）', () => {
    expect(isUsableState({ ...good(), day: 0 })).toBe(false);
    expect(isUsableState({ ...good(), day: 99 })).toBe(false);
    // 第 10 夜进位后的判定日 11 仍然有效
    expect(isUsableState({ ...good(), day: 11 })).toBe(true);
  });

  it('旧存档的 morale 字段会被迁移成 san，不会因缺字段被丢弃', () => {
    const legacy = JSON.parse(JSON.stringify(good())) as Record<string, unknown>;
    const crew = legacy.crew as Array<Record<string, unknown>>;
    for (const member of crew) {
      member.morale = member.san;
      delete member.san;
    }
    expect(isUsableState(legacy)).toBe(true);
    // 两个字段都没有才是真坏档
    for (const member of crew) delete member.morale;
    expect(isUsableState(legacy)).toBe(false);
  });

  it('零散垃圾输入不会抛异常', () => {
    for (const value of [null, undefined, 0, 'x', [], {}, { version: 3 }]) {
      expect(() => isUsableState(value)).not.toThrow();
      expect(isUsableState(value)).toBe(false);
    }
  });
});
