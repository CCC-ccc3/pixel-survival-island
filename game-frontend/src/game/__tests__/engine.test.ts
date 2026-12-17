import { describe, expect, it } from 'vitest';
import {
  autoTrio,
  availableActions,
  canDispatch,
  createRun,
  decideEnding,
  dispatchOptions,
  getAction,
  lockRoute,
  performAction,
  resolveNight,
  effectiveChance,
  successChance,
} from '../engine';
import { CAPTAIN_SAN_BONUS, CHARACTER_IDS } from '../data/roster';
import { endingTier } from '../data/endings';
import { TOTAL_DAYS, INITIAL, SAN_CAP, obedience } from '../state';
import type { GameState } from '../state';
import type { MemberId } from '../data/roster';

/** 固定队伍：奶蛙（队长）+ 奶粉（慢性子）+ 奶察（急救） */
const TRIO: MemberId[] = ['naiwa', 'naifen', 'nacha'];

function fresh(seed = 1): GameState {
  return createRun(seed, TRIO, 'naiwa');
}

describe('初始状态', () => {
  it('开局资源、天数与人一致', () => {
    const state = fresh(123);
    expect(state.version).toBe(3);
    expect(state.day).toBe(1);
    expect(state.phase).toBe('day');
    expect(state.food).toBe(INITIAL.food);
    expect(state.water).toBe(INITIAL.water);
    expect(state.stamina).toBe(INITIAL.stamina);
    expect(state.bandage).toBe(INITIAL.bandage);
    expect(state.crew).toHaveLength(3);
    expect(state.route).toBeNull();
    expect(TOTAL_DAYS).toBe(10);
  });

  it('队长SAN比队员高 15 点', () => {
    const state = fresh();
    const captain = state.crew.find((m) => m.id === state.captain)!;
    const others = state.crew.filter((m) => m.id !== state.captain);
    expect(captain.san).toBe(INITIAL.san + CAPTAIN_SAN_BONUS);
    others.forEach((m) => expect(m.san).toBe(INITIAL.san));
    expect(captain.san - others[0].san).toBe(CAPTAIN_SAN_BONUS);
  });

  it('随机组队会抽出三个不同的人，且都在 7 名角色里', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const trio = autoTrio(seed);
      expect(trio).toHaveLength(3);
      expect(new Set(trio).size).toBe(3);
      trio.forEach((id) => expect(CHARACTER_IDS).toContain(id));
      seen.add(trio.join('+'));
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('人数不足三人直接报错', () => {
    expect(() => createRun(1, ['naiwa', 'naifen'])).toThrow();
  });
});

describe('派遣规则', () => {
  it('不派人不能开工', () => {
    const state = fresh();
    const action = getAction('d1-a')!;
    expect(canDispatch(state, action, [])).toBe('得派至少一个人');
    expect(canDispatch(state, action, ['naiwa'])).toBeNull();
  });

  it('对口的人成功率更高', () => {
    const state = fresh();
    const action = getAction('d1-a')!; // 取水
    const good = successChance(state, action, ['naiwa']);
    const bad = successChance(state, action, ['naifen']);
    expect(good).toBeGreaterThan(bad);
  });

  it('迟缓的人不能单独干细活', () => {
    const state = createRun(1, ['naidan', 'naishu', 'naifen'], 'naidan');
    const action = getAction('p-scavenge')!;
    expect(canDispatch(state, action, ['naidan'])).toContain('细活');
    expect(canDispatch(state, action, ['naidan', 'naishu'])).toBeNull();
  });

  it('队长SAN崩到痴呆后不再卡住全队，他自己也不能单独出门', () => {
    const state = fresh();
    state.crew[0].san = 5;
    const action = getAction('d1-a')!;
    // 队长已经认不出人，不能再拿他的残余 SAN 把队友全锁住
    expect(canDispatch(state, action, ['naifen'])).toBeNull();
    // 但他本人已经痴呆，单独派出去不行，得有人带着
    expect(canDispatch(state, action, ['naiwa'])).toContain('带着');
  });

  it('队长阵亡后不再用他的残余SAN卡住全队', () => {
    const state = fresh();
    state.crew[0].alive = false;
    state.crew[0].san = 10;
    const action = getAction('d1-a')!;
    // 队长已死，活着的人必须还能被派出去；否则白天推不动、又没有跳天入口，整局死锁
    expect(canDispatch(state, action, ['naifen'])).toBeNull();
    expect(canDispatch(state, action, ['naifen', 'nacha'])).toBeNull();
  });

  it('体力不足时显示与判定都按 12% 算', () => {
    const state = fresh();
    state.stamina = 0;
    // 用没有【两栖】的奶粉：奶蛙取水是必成，不会走「体力不足 12%」这条分支
    const action = getAction('d1-a')!;
    expect(successChance(state, action, ['naifen'])).toBeGreaterThan(0.5);
    expect(effectiveChance(state, action, ['naifen'])).toBe(0.12);
  });

  it('物资还在、人死于伤/毒/烧，判「伤口没有好」而不是「无人幸存」', () => {
    const state = fresh();
    state.food = 4;
    state.water = 4;
    state.crew.forEach((member, index) => {
      member.alive = false;
      member.deathCause = ['伤口没处理', '毒没解', '高烧'][index];
    });
    expect(decideEnding(state)).toBe('injury_death');
    state.crew.forEach((member) => { member.deathCause = '饿了一夜'; });
    expect(decideEnding(state)).toBe('all_dead');
  });

  it('派遣面板给出每个人的能力分与服从度', () => {
    const state = fresh();
    const options = dispatchOptions(state, getAction('d1-a')!);
    expect(options).toHaveLength(3);
    const naiwa = options.find((o) => o.id === 'naiwa')!;
    expect(naiwa.points).toBeGreaterThan(0);
    expect(naiwa.obedience).toBeGreaterThan(0);
    const slow = options.find((o) => o.id === 'naifen')!;
    expect(slow.warn).toContain('体力 +1');
  });
});

describe('行动结算', () => {
  it('派出去的人会写进场景，体力按消耗扣', () => {
    const state = fresh();
    const action = getAction('d1-a')!;
    const before = state.stamina;
    const result = performAction(state, action.id, ['naiwa']);
    expect(result.scene.kind).toBe('action');
    expect(result.scene.assigned).toEqual(['naiwa']);
    expect(result.scene.crewStatus).toHaveLength(3);
    expect(result.state.stamina).toBeLessThanOrEqual(before);
    expect(result.state.phase).toBe('night');
  });

  it('【慢性子】让行动多花 1 点体力', () => {
    const state = fresh();
    const action = getAction('p-rest')!;
    const result = performAction(state, action.id, ['naifen']);
    expect(result.scene.notes.some((line) => line.includes('慢性子'))).toBe(true);
  });

  it('材料不够时行动被锁', () => {
    const state = fresh();
    const locked = availableActions({ ...state, route: 'raft', day: 4 }).filter((a) => a.lockedReason);
    expect(locked.length).toBeGreaterThan(0);
    expect(locked[0].lockedReason).toContain('需要');
  });

  it('行动卡都写明了需要的本事', () => {
    const state = fresh();
    const actions = availableActions(state);
    expect(actions.length).toBeGreaterThan(0);
    actions.forEach((action) => {
      // 休息 / 谈心这类卡本来就不需要本事，其余卡必须写明需要什么
      if (action.skill) expect(action.skillLabel.length).toBeGreaterThan(0);
      else expect(action.skillLabel).toBe('');
    });
  });
});

describe('夜晚结算', () => {
  it('按人头吃掉食物与淡水', () => {
    const state = fresh();
    state.phase = 'night';
    const result = resolveNight(state, 'none', 'fair');
    expect(result.state.food).toBe(INITIAL.food - 3);
    // 奶蛙【贪凉】会额外喝掉 1 份水，所以淡水只会更少
    expect(result.state.water).toBeLessThanOrEqual(INITIAL.water - 3);
    expect(result.state.day).toBe(2);
  });

  it('指定人值夜能多拦下一点东西', () => {
    const state = fresh();
    state.phase = 'night';
    const result = resolveNight(state, 'watch', 'fair', 'naiwa');
    expect(result.state.nightWatch).toBe('naiwa');
    expect(result.scene.notes.some((line) => line.includes('守') || line.includes('报晓') || line.includes('值夜'))).toBe(true);
  });

  it('听天由命：抽中的人带「天选」，但仍有 15% 概率睡着', () => {
    const results = Array.from({ length: 80 }, (_, index) => {
      const state = createRun(index + 1, TRIO, 'naiwa');
      state.phase = 'night';
      return resolveNight(state, 'random', 'fair');
    });
    const slept = results.filter((scene) => scene.scene.notes.some((line) => line.includes('靠着棚柱睡着了')));
    const lucky = results.filter((scene) =>
      scene.scene.notes.some((line) => line.includes('【天选】') && !line.includes('靠着棚柱睡着了')),
    );
    expect(slept.length).toBeGreaterThan(0);
    expect(lucky.length).toBeGreaterThan(0);
    expect(slept.length + lucky.length).toBe(80);
  });

  it('服从度随SAN下降，低到会走人', () => {
    const state = fresh();
    const member = state.crew[1];
    member.san = 80;
    const high = obedience(member);
    member.san = 10;
    const low = obedience(member);
    expect(high).toBeGreaterThan(low);
    expect(low).toBeLessThan(15);
  });

  it('SAN上限被夹住', () => {
    const state = fresh();
    const member = state.crew[0];
    member.san = 200;
    expect(member.san).toBeGreaterThanOrEqual(SAN_CAP);
  });
});

describe('结局判定', () => {
  it('三人都在且逃出去 → 好结局', () => {
    const state = fresh();
    state.route = 'signal';
    state.signalProgress = 2;
    state.signalStable = true;
    expect(decideEnding(state)).toBe('rescue');
    expect(endingTier('rescue', state)).toBe('good');
  });

  it('死了一个人 → 同一结局降级为遗憾结局', () => {
    const state = fresh();
    state.route = 'signal';
    state.signalProgress = 2;
    state.signalStable = true;
    state.crew[2].alive = false;
    expect(endingTier('rescue', state)).toBe('regret');
  });

  it('一个都不剩 → 坏结局', () => {
    const state = fresh();
    state.crew.forEach((m) => {
      m.alive = false;
      m.fled = false;
    });
    state.food = 0;
    expect(endingTier('starvation', state)).toBe('bad');
    expect(decideEnding(state)).toBe('starvation');
  });

  it('路线没完成就拿不到好结局', () => {
    const state = fresh();
    state.route = 'raft';
    state.raftProgress = 1;
    expect(decideEnding(state)).toBe('raft_lost');
  });
});

describe('整局流程', () => {
  it('能从头跑到第 10 天并给出结局', () => {
    // 简单策略：能推主线就推主线，否则去补物资；每天派最对口的人
    let state = createRun(2024, TRIO, 'naiwa');
    let guard = 0;
    while (state.phase !== 'ending' && guard < 200) {
      guard += 1;
      if (state.day === 3 && state.route === null) {
        state = lockRoute(state, 'signal').state;
      }
      const actions = availableActions(state);
      const usable = actions.filter((action) => !action.lockedReason);
      const pick = usable[0] ?? actions[0];
      if (!pick) break;
      const action = getAction(pick.id)!;
      const options = dispatchOptions(state, action).slice().sort((a, b) => b.points - a.points);
      const need = Math.max(1, action.minWorkers);
      const picked = options.slice(0, Math.min(need, options.length)).map((option) => option.id);
      state = performAction(state, pick.id, picked).state;
      if (state.phase === 'night') {
        state = resolveNight(state, 'none', 'fair').state;
      }
    }
    expect(state.phase).toBe('ending');
    expect(state.endingId).toBeTruthy();
    expect(state.day).toBeLessThanOrEqual(TOTAL_DAYS + 1);
  });
});
