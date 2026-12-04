/**
 * 游戏引擎：纯函数式结算。
 * 所有入口都返回 { state, scene }，外部（React）只负责保存返回值并渲染 scene。
 */

import type { Delta, EndingId, GameState, LogEntry, Route, Tone } from './state';
import {
  appendLog,
  clamp,
  clone,
  createInitialState,
  diffDeltas,
  SCORE,
} from './state';
import { createRng } from './rng';
import { COMMON_POOL, NIGHT_POOLS, type EventResult } from './data/events';
import { DAY_META, ROUTE_LABEL, getActionById, getDayActions, type ActionCtx } from './data/days';
import { ENDINGS, endingText } from './data/endings';
import {
  ACTION_ILLUST,
  ENDING_ILLUST,
  EVENT_ILLUST,
  FALLBACK_ILLUST,
  ROUTE_ILLUST,
} from './data/illusts';

export interface Scene {
  kind: 'action' | 'night' | 'route' | 'ending' | 'system';
  /** 该场景所属天数（夜晚场景在结算后天数已 +1，标题仍属于前一天） */
  day: number;
  title: string;
  paragraphs: string[];
  deltas: Delta[];
  notes: string[];
  tone: Tone;
  endingId?: EndingId;
  /** 弹窗左侧剧情插图名，对应 public/images/illust/<name>.png */
  illust: string;
}

export interface StepResult {
  state: GameState;
  scene: Scene;
}

export const ROUTE_CHOICES: Array<{ route: Exclude<Route, null>; title: string; subtitle: string; text: string }> = [
  {
    route: 'signal',
    title: '优先准备求救信号',
    subtitle: '等待外部船只救援',
    text: '你决定把重心放在求救上。奶察很支持这个选择，他觉得依靠路过的船只，是最稳妥的办法；奶粉有点担心，害怕风暴来临前，根本不会有船经过这片海域。',
  },
  {
    route: 'raft',
    title: '优先建造木筏',
    subtitle: '不等救援，主动出海',
    text: '你决定抓紧时间打造木筏，靠自己的力量离开这里。奶粉眼睛一亮，这正是他想做的事；奶察心里很忐忑，简陋木筏在海上非常危险，风浪稍微大一点就有可能翻船。',
  },
];

export function createRun(seed: number): GameState {
  return createInitialState(seed);
}

function pushLog(state: GameState, phase: 'day' | 'night', kind: LogEntry['kind'], scene: Scene): void {
  appendLog(state, {
    id: `${state.day}-${phase}-${state.log.length + 1}`,
    day: state.day,
    phase,
    kind,
    title: scene.title,
    text: scene.paragraphs.join(' '),
    deltas: scene.deltas,
    notes: scene.notes,
    tone: scene.tone,
  });
}

/**
 * 结局判定（spec.md 第 6 节优先级，严格自上而下）。
 */
export function decideEnding(state: GameState): EndingId {
  if (state.water <= 0) return 'dehydration';
  if (state.food <= 0) return 'starvation';
  if (state.injury && state.hp <= 0) return 'injury_death';
  if (state.morale <= SCORE.moraleBreak) return 'split';

  if (state.route === 'signal') {
    if (state.signalProgress >= SCORE.signalReady && state.flags.signalStable) return 'rescue';
    return 'signal_lost';
  }
  if (state.route === 'raft') {
    return state.flags.raftReinforced ? 'raft_escape' : 'raft_lost';
  }
  return 'signal_lost';
}

function endingScene(state: GameState, endingId: EndingId, deltas: Delta[] = []): Scene {
  const def = ENDINGS[endingId];
  return {
    kind: 'ending',
    day: state.day,
    title: def.title,
    paragraphs: [endingText(endingId, state)],
    deltas,
    notes: [def.subtitle],
    tone: def.type === 'good' ? 'good' : 'grim',
    endingId,
    illust: ENDING_ILLUST[endingId] ?? FALLBACK_ILLUST,
  };
}

function finalizeEnding(state: GameState, endingId: EndingId, deltas: Delta[], notes: string[]): StepResult {
  state.phase = 'ending';
  state.endingId = endingId;
  const scene = endingScene(state, endingId, deltas);
  pushLog(state, 'night', 'ending', { ...scene, notes: [...notes, ...scene.notes] });
  return { state, scene };
}

/** 任意结算点的提前结局检查（资源 / 生命 / 士气） */
function earlyEnding(state: GameState, deltas: Delta[], notes: string[]): StepResult | null {
  if (state.water > 0 && state.food > 0 && !(state.injury && state.hp <= 0) && state.morale > SCORE.moraleBreak) {
    return null;
  }
  return finalizeEnding(state, decideEnding(state), deltas, notes);
}

function applyCommonEvent(state: GameState, rng: ReturnType<typeof createRng>): EventResult {
  const event = rng.weighted(COMMON_POOL);
  return event.run(state, rng);
}

export function performAction(prev: GameState, actionId: string): StepResult {
  const action = getActionById(prev, actionId);
  if (!action) throw new Error(`当前阶段没有该行动：${actionId}`);

  const before = prev;
  const state = clone(prev);
  const rng = createRng(prev.seed, prev.rngCalls);
  const ctx: ActionCtx = {
    rng,
    exhausted: prev.stamina < action.staminaCost,
    drawCommon: (probability) => (rng.next() < probability ? applyCommonEvent(state, rng) : null),
  };

  const outcome = action.resolve(state, ctx);
  clamp(state);
  state.rngCalls = rng.used;

  const deltas = diffDeltas(before, state);
  const scene: Scene = {
    kind: 'action',
    day: prev.day,
    title: outcome.title,
    paragraphs: outcome.paragraphs.filter(Boolean),
    deltas,
    notes: (outcome.notes ?? []).filter(Boolean),
    tone: outcome.tone,
    endingId: outcome.ending,
    illust: ACTION_ILLUST[action.id] ?? FALLBACK_ILLUST,
  };
  state.phase = 'night';
  pushLog(state, 'day', outcome.ending ? 'ending' : 'action', scene);

  if (outcome.ending) {
    state.endingId = outcome.ending;
    state.phase = 'ending';
    const endScene = endingScene(state, outcome.ending, deltas);
    return { state, scene: { ...endScene, notes: [...scene.notes, ...endScene.notes] } };
  }

  const early = earlyEnding(state, deltas, scene.notes);
  if (early) return early;

  return { state, scene };
}

export function lockRoute(prev: GameState, route: Exclude<Route, null>): StepResult {
  if (prev.day !== 3 || prev.route !== null) throw new Error('当前不可锁定路线');
  const state = clone(prev);
  state.route = route;
  const choice = ROUTE_CHOICES.find((item) => item.route === route);
  const scene: Scene = {
    kind: 'route',
    day: prev.day,
    title: `主线锁定：${ROUTE_LABEL[route]}`,
    paragraphs: [choice?.text ?? ''],
    deltas: [],
    notes: [`后续三天的选项与剧情将围绕${ROUTE_LABEL[route]}展开，不可回退`],
    tone: 'neutral',
    illust: ROUTE_ILLUST[route],
  };
  pushLog(state, 'day', 'system', scene);
  return { state, scene };
}

export function resolveNight(prev: GameState): StepResult {
  const state = clone(prev);
  const rng = createRng(prev.seed, prev.rngCalls);
  const before = prev;
  const paragraphs: string[] = [];
  const notes: string[] = ['夜晚固定消耗：食物 -1，淡水 -1，体力 +3'];

  state.food -= 1;
  state.water -= 1;
  state.stamina += 3;

  if (state.flags.diarrhea) {
    state.flags.diarrhea = false;
    if (rng.chance(0.4)) {
      state.stamina -= 2;
      paragraphs.push('半夜有人开始腹痛，一趟趟往海边跑。生水里的东西没有放过你们，第二天所有人的腿都是软的。');
      notes.push('腹泻发作：体力额外 -2');
    }
  }

  if (state.injury && state.bandage <= 0) {
    state.hp -= 2;
    paragraphs.push('伤口没有绷带可换，夜里开始发烫。奶察守到天亮，额头一直贴着伤者的额头。');
    notes.push('伤势未处理：生命值 -2');
  }

  const pool = NIGHT_POOLS[Math.min(state.day, 4)] ?? NIGHT_POOLS[1];
  const event = rng.weighted(pool);
  const result = event.run(state, rng);
  paragraphs.push(result.text);
  if (event.id !== 'night_safe') notes.push(`夜间事件：${event.title}`);
  if (result.notes) notes.push(...result.notes);

  clamp(state);
  state.rngCalls = rng.used;

  const deltas = diffDeltas(before, state);
  const scene: Scene = {
    kind: 'night',
    day: prev.day,
    title: `Day ${prev.day} 夜晚 · ${event.title}`,
    paragraphs,
    deltas,
    notes,
    tone: result.good ? 'good' : event.id === 'night_safe' ? 'neutral' : 'bad',
    illust: EVENT_ILLUST[event.id] ?? 'campfire',
  };
  pushLog(state, 'night', 'event', scene);

  const early = earlyEnding(state, deltas, notes);
  if (early) return early;

  state.day = prev.day + 1;
  state.phase = 'day';

  if (state.day >= 5) {
    return judgeFinal(state, scene);
  }
  return { state, scene };
}

/** Day5 终局判定 */
export function judgeFinal(prev: GameState, nightScene?: Scene): StepResult {
  const state = clone(prev);
  const endingId = decideEnding(state);
  const deltas = nightScene?.deltas ?? [];
  const notes = ['终局判定：按淡水 → 食物 → 生命 → 士气 → 主线进度顺序结算'];
  return finalizeEnding(state, endingId, deltas, notes);
}

/** 供 /ending 页与图鉴使用 */
export function describeEnding(state: GameState): { id: EndingId; title: string; type: 'good' | 'bad'; subtitle: string; text: string; hint: string; main: boolean } {
  const id = state.endingId ?? decideEnding(state);
  const def = ENDINGS[id];
  return {
    id,
    title: def.title,
    type: def.type,
    subtitle: def.subtitle,
    text: endingText(id, state),
    hint: def.hint,
    main: def.main,
  };
}

export function currentDayMeta(state: GameState) {
  return DAY_META[Math.min(state.day, 5)];
}

export function availableActions(state: GameState) {
  return getDayActions(state).map((action) => ({
    id: action.id,
    title: action.title,
    subtitle: action.subtitle,
    costText: action.costText,
    lockedReason: action.lock ? action.lock(state) : null,
  }));
}
