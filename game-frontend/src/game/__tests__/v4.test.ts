/**
 * v4 专项回归测试。
 *
 * 覆盖 v4 五个新增点里「不依赖浏览器」的部分：
 *   1. 剧本数据规模与随机池完整性
 *   2. 每日随机行动池的确定性 / 隔离性 / 分层保证 / 隐藏线索卡
 *   3. 三档难度对开局物资、成功率、白天事件概率的影响
 *   4. 白天随机事件确实会触发
 *   5. 隐藏结局「三个人一辈子留在岛上」的达成与降级条件
 *
 * UI 层（结局收录页、角色介绍页、菜单入口、localStorage 持久化）
 * 由 e2e/playthrough.mjs 覆盖，这里不重复。
 */

import { describe, expect, it } from 'vitest';
import {
  ACTION_BY_ID,
  ACTION_POOL,
  ACTION_POOL_CONFIG,
  ACTIONS,
  DAY_EVENTS,
  DIFFICULTIES,
  ENDING_ORDER,
  ENDINGS,
  EVENTS,
  NIGHT_EVENTS,
  SCENARIO,
} from '../data/script';
import { ENDING_LIST, TIER_LABEL, endingTier } from '../data/endings';
import { availableActions, routeActionIds } from '../data/days';
import {
  createRun,
  decideEnding,
  describeEnding,
  getAction,
  performAction,
  successChance,
} from '../engine';
import {
  DIFFICULTY_LIST,
  INITIAL,
  TOTAL_DAYS,
  difficultyOf,
} from '../state';
import type { Difficulty, GameState } from '../state';
import type { MemberId } from '../data/roster';

const TRIO: MemberId[] = ['naiwa', 'naifen', 'nacha'];

const fresh = (seed = 1, difficulty: Difficulty = 'normal'): GameState =>
  createRun(seed, TRIO, 'naiwa', difficulty);

/* -------------------------------- 剧本数据 -------------------------------- */

describe('v4 剧本数据', () => {
  it('内容版本为 4，存档版本仍为 3（兼容旧存档）', () => {
    expect(SCENARIO.contentVersion).toBe(4);
    expect(SCENARIO.version).toBe(3);
    expect(TOTAL_DAYS).toBe(12);
  });

  it('行动 / 事件 / 结局 / 随机池规模达标', () => {
    expect(ACTIONS).toHaveLength(70);
    expect(EVENTS).toHaveLength(58);
    expect(Object.keys(ENDINGS)).toHaveLength(10);
    expect(ACTION_POOL).toHaveLength(50);
    expect(DAY_EVENTS.length).toBeGreaterThanOrEqual(30);
    expect(NIGHT_EVENTS.length).toBeGreaterThanOrEqual(15);
  });

  it('行动 / 事件 id 不重复，随机池引用全部有效', () => {
    expect(new Set(ACTIONS.map((action) => action.id)).size).toBe(ACTIONS.length);
    expect(new Set(EVENTS.map((event) => event.id)).size).toBe(EVENTS.length);
    expect(new Set(ACTION_POOL.map((entry) => entry.id)).size).toBe(ACTION_POOL.length);
    ACTION_POOL.forEach((entry) => {
      expect(ACTION_BY_ID[entry.id]).toBeTruthy();
      expect(entry.minDay).toBeLessThanOrEqual(entry.maxDay);
    });
  });

  it('随机池覆盖全部分类，隐藏卡单独标记', () => {
    const tags = new Set(ACTION_POOL.map((entry) => entry.tag));
    for (const tag of ['water', 'food', 'material', 'care', 'risk', 'build', 'stay']) {
      expect(tags.has(tag)).toBe(true);
    }
    const stay = ACTION_POOL.find((entry) => entry.id === 'g-stay');
    expect(stay?.secret).toBe(true);
    expect(stay?.minDay).toBeGreaterThanOrEqual(ACTION_POOL_CONFIG.stayFromDay);
  });

  it('三档难度齐备，倍率按简单 → 困难单调', () => {
    expect(DIFFICULTIES.map((item) => item.id)).toEqual(['easy', 'normal', 'hard']);
    expect(DIFFICULTY_LIST).toHaveLength(3);
    const [easy, normal, hard] = DIFFICULTY_LIST;
    expect(easy.dayEventChance).toBeLessThan(normal.dayEventChance);
    expect(normal.dayEventChance).toBeLessThan(hard.dayEventChance);
    expect(easy.badEventWeight).toBeLessThanOrEqual(normal.badEventWeight);
    expect(normal.badEventWeight).toBeLessThanOrEqual(hard.badEventWeight);
    expect(easy.hurtScale).toBeLessThan(normal.hurtScale);
    expect(normal.hurtScale).toBeLessThan(hard.hurtScale);
    expect(easy.successBonus).toBeGreaterThan(normal.successBonus);
    expect(normal.successBonus).toBeGreaterThan(hard.successBonus);
    // normal 是基线：所有倍率为 1 / 0，保证旧存档行为完全不变
    expect(normal.successBonus).toBe(0);
    expect(normal.hurtScale).toBe(1);
    expect(normal.moraleScale).toBe(1);
    expect(normal.badEventWeight).toBe(1);
  });

  it('10 个结局都有收录简介，隐藏结局唯一且排在最后', () => {
    expect(ENDING_ORDER).toHaveLength(10);
    expect(ENDING_ORDER[ENDING_ORDER.length - 1]).toBe('island_forever');
    expect(ENDING_LIST).toHaveLength(10);
    ENDING_LIST.forEach((ending) => expect(ending.desc?.length).toBeGreaterThan(0));
    expect(ENDING_LIST.filter((ending) => ending.secret)).toHaveLength(1);
    expect(ENDINGS.island_forever.tier).toBe('secret');
    expect(ENDINGS.island_forever.secret).toBe(true);
    expect(TIER_LABEL.secret).toBe('隐藏结局');
  });
});

/* ---------------------------- 每日随机行动池 ---------------------------- */

describe('v4 每日随机行动池', () => {
  it('同一局同一天抽卡结果完全确定', () => {
    const state = fresh(2024);
    for (let day = 1; day <= TOTAL_DAYS; day += 1) {
      const snapshot = { ...state, day };
      expect(routeActionIds(snapshot)).toEqual(routeActionIds(snapshot));
    }
  });

  it('抽卡不消耗主随机序列（存档恢复后随机序列不漂移）', () => {
    const state = fresh(2024);
    const before = state.rngCalls;
    routeActionIds(state);
    availableActions(state);
    expect(state.rngCalls).toBe(before);
  });

  it('换一局（换种子）几乎每一天的行动都不同', () => {
    let changedDays = 0;
    for (let day = 1; day <= TOTAL_DAYS; day += 1) {
      const a = routeActionIds({ ...fresh(11), day });
      const b = routeActionIds({ ...fresh(22), day });
      if (a.join('|') !== b.join('|')) changedDays += 1;
    }
    expect(changedDays).toBeGreaterThanOrEqual(10);
  });

  it('同一局不同天的行动也不同', () => {
    const state = fresh(33);
    const sets = Array.from({ length: TOTAL_DAYS }, (_, index) =>
      routeActionIds({ ...state, day: index + 1 }).join('|'),
    );
    expect(new Set(sets).size).toBeGreaterThanOrEqual(10);
  });

  it('每天 4–7 张卡，且至少 1 张取水 + 1 张食物（物资链不断）', () => {
    const state = fresh(44);
    for (let day = 1; day <= TOTAL_DAYS; day += 1) {
      const actions = availableActions({ ...state, day });
      expect(actions.length).toBeGreaterThanOrEqual(4);
      expect(actions.length).toBeLessThanOrEqual(7);
      expect(actions.some((action) => action.tag === 'water')).toBe(true);
      expect(actions.some((action) => action.tag === 'food')).toBe(true);
      actions.forEach((action) => expect(action.tagLabel.length).toBeGreaterThan(0));
    }
  });

  it('第 3 天起保留剧情主线锚点（好结局仍然可达）', () => {
    const state = fresh(55);
    for (let day = 3; day <= TOTAL_DAYS; day += 1) {
      const ids = routeActionIds({ ...state, day, route: 'signal' as const });
      expect(ids.some((id) => /^[sr]\d/.test(id))).toBe(true);
    }
  });

  it('隐藏结局线索卡只在第 8 天起偶遇，且被标记为 secret', () => {
    const state = fresh(66);
    for (let day = 1; day < ACTION_POOL_CONFIG.stayFromDay; day += 1) {
      expect(routeActionIds({ ...state, day })).not.toContain('g-stay');
    }
    let seen = 0;
    for (let seed = 1; seed <= 80; seed += 1) {
      const snapshot = { ...fresh(seed), day: 9 };
      const ids = routeActionIds(snapshot);
      if (!ids.includes('g-stay')) continue;
      seen += 1;
      const card = availableActions(snapshot).find((action) => action.id === 'g-stay');
      expect(card?.secret).toBe(true);
      expect(card?.tagLabel).toBe('？？？');
    }
    expect(seen).toBeGreaterThan(0);
    expect(seen).toBeLessThan(80);
  });
});

/* -------------------------------- 难度 -------------------------------- */

describe('v4 三档难度', () => {
  it('开局物资按难度增减，适中档等于初始值', () => {
    const easy = fresh(1, 'easy');
    const normal = fresh(1, 'normal');
    const hard = fresh(1, 'hard');
    expect(easy.food).toBeGreaterThan(normal.food);
    expect(normal.food).toBeGreaterThanOrEqual(hard.food);
    expect(easy.water).toBeGreaterThan(normal.water);
    expect(normal.water).toBeGreaterThanOrEqual(hard.water);
    expect(normal.food).toBe(INITIAL.food);
    expect(normal.water).toBe(INITIAL.water);
    expect(easy.difficulty).toBe('easy');
    expect(hard.difficulty).toBe('hard');
  });

  it('成功率：简单 > 适中 > 困难', () => {
    const action = getAction('d1-a')!;
    const easy = successChance(fresh(1, 'easy'), action, ['naiwa']);
    const normal = successChance(fresh(1, 'normal'), action, ['naiwa']);
    const hard = successChance(fresh(1, 'hard'), action, ['naiwa']);
    expect(easy).toBeGreaterThan(normal);
    expect(normal).toBeGreaterThan(hard);
  });

  it('旧存档没有 difficulty 字段时兜底为适中', () => {
    const legacy = { ...fresh(1), difficulty: undefined } as unknown as GameState;
    expect(difficultyOf(legacy).id).toBe('normal');
  });

  it('白天随机事件会触发，且困难档明显比简单档频繁', () => {
    const hits = (difficulty: Difficulty) => {
      let count = 0;
      for (let seed = 1; seed <= 160; seed += 1) {
        const scene = performAction(fresh(seed, difficulty), 'd1-a', ['naiwa']).scene;
        if (scene.event) count += 1;
      }
      return count;
    };
    const easy = hits('easy');
    const normal = hits('normal');
    const hard = hits('hard');
    expect(easy).toBeGreaterThan(0);
    expect(normal).toBeGreaterThan(easy);
    expect(hard).toBeGreaterThan(normal);
  });

  it('随机事件标签带标题 / 一句话 / 语气，并写进弹窗正文', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const result = performAction(fresh(seed, 'hard'), 'd1-a', ['naiwa']);
      if (!result.scene.event) continue;
      expect(result.scene.event.title.length).toBeGreaterThan(0);
      expect(result.scene.event.headline.length).toBeGreaterThan(0);
      expect(['good', 'bad', 'neutral', 'grim']).toContain(result.scene.event.tone);
      expect(result.scene.paragraphs.some((line) => line.includes('白天插曲'))).toBe(true);
      return;
    }
    throw new Error('40 个种子都没抽到白天随机事件');
  });
});

/* ------------------------------ 隐藏结局 ------------------------------ */

describe('v4 隐藏结局：三个人一辈子留在岛上', () => {
  it('g-stay 行动会写下 stayForever 标记（snake_case → camelCase 映射生效）', () => {
    const result = performAction(fresh(1), 'g-stay', ['naiwa']);
    expect(result.state.stayForever).toBe(true);
  });

  it('三人全存活 + 决定留下 → 隐藏结局，档位为 secret', () => {
    const state = fresh(1);
    state.stayForever = true;
    expect(decideEnding(state)).toBe('island_forever');
    const view = describeEnding({ ...state, endingId: 'island_forever' });
    expect(view.tier).toBe('secret');
    expect(view.title).toBe('留下来的人');
  });

  it('少了一个人就拿不到隐藏结局（降级为遗憾结局）', () => {
    const state = fresh(1);
    state.stayForever = true;
    state.crew[2].alive = false;
    expect(decideEnding(state)).not.toBe('island_forever');
    expect(endingTier('island_forever', state)).toBe('regret');
  });

  it('隐藏结局正文不残留花括号占位符，且插值出队长与幸存者', () => {
    const state = fresh(1);
    state.stayForever = true;
    const view = describeEnding({ ...state, endingId: 'island_forever' });
    expect(view.text).not.toMatch(/\{|\}/);
    expect(view.text).toContain('奶蛙');
  });
});
