import { describe, expect, it } from 'vitest';
import { resolveNight } from '../engine';
import {
  captainObedience,
  captainOf,
  createInitialState,
  getMember,
  obedience,
  originalCaptainAlive,
  type GameState,
} from '../state';

/**
 * 队长阵亡后的交接：谁领队、口粮怎么分、SAN掉多少。
 *
 * 之前 `captainOf` 只按 `state.captain` 查，死人也会被返回 ——
 * 于是「队长优先」的口粮顺序里没有活人、所有人各 -1 SAN，
 * 而 +3 落在了已经阵亡的人身上（changeSan 对死人直接 return）。
 */
describe('队长阵亡后的继任与分配', () => {
  // 这三人都不带【厚壳】，SAN变化不会被减伤，便于断言
  const CREW = ['naiwa', 'naifen', 'nacha'] as const;
  const fresh = (seed = 20261210): GameState =>
    createInitialState(seed, [...CREW], 'naiwa', 'normal');

  /** 生命归零但还没被 reap 处理：用于验证「结算当晚会发生什么」 */
  const woundCaptainToDeath = (state: GameState) => {
    getMember(state, state.captain)!.hp = 0;
  };

  /** 上一夜已经死了：用于验证「此后的分配」 */
  const markCaptainDead = (state: GameState) => {
    const captain = getMember(state, state.captain)!;
    captain.alive = false;
    captain.hp = 0;
  };

  it('队长活着时，领队就是队长', () => {
    const state = fresh();
    expect(captainOf(state).id).toBe('naiwa');
    expect(originalCaptainAlive(state)).toBe(true);
  });

  it('队长阵亡后由活人里SAN最高的接手', () => {
    const state = fresh();
    state.crew[1].san = 42;
    state.crew[2].san = 71;
    markCaptainDead(state);

    expect(captainOf(state).id).toBe('nacha');
    expect(originalCaptainAlive(state)).toBe(false);
    // 「秩序」跟着现任领队走，而不是一个死人
    expect(captainObedience(state)).toBe(obedience(getMember(state, 'nacha')!));
  });

  it('只剩一个人时，领队就是那一个', () => {
    const state = fresh();
    state.crew[1].alive = false;
    state.crew[1].hp = 0;
    markCaptainDead(state);

    expect(captainOf(state).id).toBe('nacha');
  });

  it('队长阵亡当晚会额外掉SAN，并当场换人', () => {
    const state = fresh();
    woundCaptainToDeath(state);

    const { scene } = resolveNight(state, 'none', 'fair');
    const notes = scene.notes.join('\n');
    expect(notes).toContain('队长没了');
    expect(notes).toContain('此后由他领队');
  });

  it('队友阵亡不会触发「队长没了」这句，但一样掉SAN', () => {
    const state = fresh();
    state.crew[2].hp = 0;

    const { scene } = resolveNight(state, 'none', 'fair');
    const notes = scene.notes.join('\n');
    expect(notes).not.toContain('队长没了');
    expect(notes).toContain('没能撑住');
  });

  it('队长死后选「队长优先」，接手的领队拿到那一份而不是死人', () => {
    const state = fresh();
    state.crew[1].san = 50;
    state.crew[2].san = 68;
    markCaptainDead(state);
    state.food = 30;
    state.water = 30;
    state.stamina = 20;

    const { scene, state: after } = resolveNight(state, 'none', 'captain');
    const notes = scene.notes.join('\n');
    expect(notes).toContain('接着张罗');
    // 接手的是 nacha，SAN应该比 naifen 高（多分一份 +3，另一位 -1）
    expect(getMember(after, 'nacha')!.san).toBeGreaterThan(getMember(after, 'naifen')!.san);
    // 死队长的SAN不再被改动
    expect(getMember(after, 'naiwa')!.san).toBe(getMember(state, 'naiwa')!.san);
  });
});
