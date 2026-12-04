/**
 * 游戏引擎：纯函数式结算。
 * 所有入口都返回 { state, scene }，外部（React）只负责保存返回值并渲染 scene。
 * 逻辑与桌面版 `game/engine.py` 一致：
 *   createRun     → 定队伍、发牌
 *   performAction → 白天选一个行动
 *   lockRoute     → Day3 锁定主线
 *   resolveNight  → 夜晚固定消耗 + 夜间事件
 *   judgeFinal    → Day7 终局判定
 *
 * 每个场景都带 verdict / headline，界面据此在顶部亮一条「结果」，
 * 玩家不用自己算，就知道这一下成了没有、代价是什么。
 */

import type { Delta, EndingId, GameState, LogEntry, Route, Tone, Verdict } from './state';
import {
  appendLog,
  applyToughSave,
  clamp,
  clone,
  createInitialState,
  diffDeltas,
  SCORE,
  statusChanges,
  TOTAL_DAYS,
} from './state';
import { createRng } from './rng';
import { COMMON_POOL, NIGHT_POOLS, type EventResult } from './data/events';
import { DAY_META, ROUTE_LABEL, dayIntro, getActionById, getDayActions, routeChoices, type ActionCtx } from './data/days';
import { ENDINGS, endingText } from './data/endings';
import { FALLBACK_ILLUST, ENDING_ILLUST } from './data/illusts';
import { abilityOwner, memberName, randomPair, type MemberId } from './data/roster';

export interface StatusFlag {
  label: string;
  on: boolean;
}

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
  /** 这一下的结论：成了 / 有得有失 / 没成 / 致命 */
  verdict: Verdict;
  /** 一句话结果，跟结论等级并排显示 */
  headline: string;
  /** 状态位开关（受伤 / 有棚屋 / 装置已加固 …） */
  status: StatusFlag[];
}

export interface StepResult {
  state: GameState;
  scene: Scene;
}

/** 开局：种子 + 两名队员；不传队员时用同一个种子随机抽人（存档可复现） */
export function createRun(seed: number, members?: MemberId[]): GameState {
  const team = members && members.length > 0 ? members : autoPair(seed);
  return createInitialState(seed, team);
}

/** 用种子抽两名队员，用于「随机组队」按钮与开局预览 */
export function autoPair(seed: number): MemberId[] {
  const rng = createRng(seed, 0);
  return randomPair((items) => rng.pick(items));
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
    verdict: scene.verdict,
    headline: scene.headline,
  });
}

/**
 * 结局判定（优先级，严格自上而下）：
 * 淡水 → 食物 → 重伤/高烧 → 士气 → 主线完成度。
 */
export function decideEnding(state: GameState): EndingId {
  if (state.water <= 0) return 'dehydration';
  if (state.food <= 0) return 'starvation';
  if ((state.injury || state.flags.fever) && state.hp <= 0) return 'injury_death';
  if (state.morale <= SCORE.moraleBreak) return 'split';

  if (state.route === 'signal') {
    if (state.signalProgress >= SCORE.signalReady && state.flags.signalStable) return 'rescue';
    return 'signal_lost';
  }
  if (state.route === 'raft') {
    if (state.raftProgress >= SCORE.raftFull || (state.raftProgress >= SCORE.raftReady && state.flags.raftReinforced)) {
      return 'raft_escape';
    }
    return 'raft_lost';
  }
  return 'signal_lost';
}

function endingScene(state: GameState, endingId: EndingId, deltas: Delta[] = [], headline = ''): Scene {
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
    verdict: def.type === 'good' ? 'success' : 'fatal',
    headline: headline || def.subtitle,
    status: [],
  };
}

function finalizeEnding(state: GameState, endingId: EndingId, deltas: Delta[], notes: string[], headline = ''): StepResult {
  state.phase = 'ending';
  state.endingId = endingId;
  const scene = endingScene(state, endingId, deltas, headline);
  scene.notes = [...notes, ...scene.notes];
  pushLog(state, 'night', 'ending', scene);
  return { state, scene };
}

/** 任意结算点的提前结局检查（资源 / 生命 / 士气） */
function earlyEnding(state: GameState, deltas: Delta[], notes: string[]): StepResult | null {
  const alive = state.water > 0 && state.food > 0 && !((state.injury || state.flags.fever) && state.hp <= 0);
  if (alive && state.morale > SCORE.moraleBreak) return null;
  return finalizeEnding(state, decideEnding(state), deltas, notes);
}

function applyCommonEvent(state: GameState, rng: ReturnType<typeof createRng>): EventResult {
  const event = rng.weighted(COMMON_POOL);
  return event.run(state, rng);
}

/** 把状态里累积的被动提示并进 notes（去重），然后清空 */
function collectProcs(state: GameState, notes: string[]): void {
  for (const line of state.procs) {
    if (!notes.includes(line)) notes.push(line);
  }
  state.procs = [];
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
  const saveNote = applyToughSave(state);
  clamp(state);
  state.rngCalls = rng.used;

  const deltas = diffDeltas(before, state);
  const status = statusChanges(before, state);
  const notes = (outcome.notes ?? []).filter(Boolean);
  if (saveNote) notes.push(saveNote);
  collectProcs(state, notes);

  const scene: Scene = {
    kind: 'action',
    day: prev.day,
    title: outcome.title,
    paragraphs: outcome.paragraphs.filter(Boolean),
    deltas,
    notes,
    tone: outcome.tone,
    endingId: outcome.ending,
    illust: outcome.illust ?? action.illust ?? FALLBACK_ILLUST,
    verdict: outcome.verdict,
    headline: outcome.headline,
    status,
  };
  state.phase = 'night';
  pushLog(state, 'day', outcome.ending ? 'ending' : 'action', scene);

  if (outcome.ending) {
    state.endingId = outcome.ending;
    state.phase = 'ending';
    const endScene = endingScene(state, outcome.ending, deltas, outcome.headline);
    endScene.notes = [...scene.notes, ...endScene.notes];
    return { state, scene: endScene };
  }

  const early = earlyEnding(state, deltas, scene.notes);
  if (early) return early;

  return { state, scene };
}

export function lockRoute(prev: GameState, route: Exclude<Route, null>): StepResult {
  if (prev.day !== 3 || prev.route !== null) throw new Error('当前不可锁定路线');
  const state = clone(prev);
  state.route = route;
  const choice = routeChoices(state).find((item) => item.route === route);
  const scene: Scene = {
    kind: 'route',
    day: prev.day,
    title: `主线锁定：${ROUTE_LABEL[route]}`,
    paragraphs: [choice?.text ?? ''],
    deltas: [],
    notes: ['之后每一天的选项都围绕这条路，不能回头'],
    tone: 'neutral',
    illust: choice?.illust ?? FALLBACK_ILLUST,
    verdict: 'neutral',
    headline: `方向定了：${ROUTE_LABEL[route]}`,
    status: [],
  };
  pushLog(state, 'day', 'system', scene);
  return { state, scene };
}

export function resolveNight(prev: GameState): StepResult {
  const state = clone(prev);
  const rng = createRng(prev.seed, prev.rngCalls);
  const before = prev;
  const paragraphs: string[] = [];
  const notes: string[] = [];

  state.food -= SCORE.nightFood;
  state.water -= SCORE.nightWater;
  let rest = SCORE.nightRest;
  const dawnOwner = abilityOwner(state.members, 'dawn');
  if (dawnOwner) {
    rest += 2;
    notes.push(`【报晓】${memberName(dawnOwner)} 轮流守夜，大家睡得更沉（体力 +2）`);
  }
  state.stamina += rest;

  if (state.flags.diarrhea) {
    state.flags.diarrhea = false;
    if (rng.chance(0.4)) {
      state.stamina -= 2;
      paragraphs.push('半夜有人开始腹痛，一趟趟往海里跑。生水里的东西没放过任何人，第二天所有人的腿都是软的。');
      notes.push('腹泻还没过去（体力 -2）');
    }
  }

  if (state.flags.fever) {
    state.hp -= 1;
    paragraphs.push('烧了一整夜。湿布换了一盆又一盆，人一直没醒透。');
    notes.push('高烧不退（生命 -1）');
  }

  const medic = abilityOwner(state.members, 'medic');
  if (state.injury && state.bandage <= 0 && !medic) {
    state.hp -= 2;
    paragraphs.push('伤口没有绷带可换，夜里开始发烫。有人守着，一直摸伤者的额头。');
    notes.push('伤口没处理（生命 -2）');
  }

  const pool = NIGHT_POOLS[Math.min(state.day, 6)] ?? NIGHT_POOLS[1];
  const event = rng.weighted(pool);
  const result = event.run(state, rng);
  paragraphs.push(result.text);
  if (event.id !== 'night_safe') notes.push(`夜里出了事：${event.title}`);
  for (const line of result.notes ?? []) {
    if (line !== '平安过夜') notes.push(line);
  }

  const saveNote = applyToughSave(state);
  if (saveNote) notes.push(saveNote);
  clamp(state);
  state.rngCalls = rng.used;

  const deltas = diffDeltas(before, state);
  const status = statusChanges(before, state);
  collectProcs(state, notes);

  let verdict: Verdict = result.good ? 'success' : event.id !== 'night_safe' ? 'fail' : 'mixed';
  if (state.hp <= 1 && saveNote) verdict = 'fatal';

  const scene: Scene = {
    kind: 'night',
    day: prev.day,
    title: `Day ${prev.day} 夜晚 · ${event.title}`,
    paragraphs,
    deltas,
    notes,
    tone: result.good ? 'good' : event.id === 'night_safe' ? 'neutral' : 'bad',
    illust: result.illust ?? event.illust ?? 'campfire',
    verdict,
    headline: event.id !== 'night_safe' ? `夜里出了事：${event.title}` : '一夜无事',
    status,
  };
  pushLog(state, 'night', 'event', scene);

  const early = earlyEnding(state, deltas, notes);
  if (early) return early;

  state.day = prev.day + 1;
  state.phase = 'day';

  if (state.day >= TOTAL_DAYS) return judgeFinal(state, scene);
  return { state, scene };
}

const FINAL_HEADLINE: Partial<Record<EndingId, string>> = {
  rescue: '光斑被巡逻船看见了',
  raft_escape: '木筏撑住了最后一道浪',
  signal_lost: '装置没能撑过这场风暴',
  raft_lost: '木筏在浪里散了',
};

/** Day7 终局判定 */
export function judgeFinal(prev: GameState, nightScene?: Scene): StepResult {
  const state = clone(prev);
  const endingId = decideEnding(state);
  const deltas = nightScene?.deltas ?? [];
  const notes = ['终局判定：淡水 → 食物 → 生命 → 士气 → 主线完成度'];
  return finalizeEnding(state, endingId, deltas, notes, FINAL_HEADLINE[endingId] ?? ENDINGS[endingId].subtitle);
}

/** 供 /ending 页与图鉴使用 */
export function describeEnding(state: GameState): {
  id: EndingId;
  title: string;
  type: 'good' | 'bad';
  subtitle: string;
  text: string;
  hint: string;
  main: boolean;
} {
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
  return DAY_META[Math.min(state.day, TOTAL_DAYS)];
}

export function introText(state: GameState): string {
  return dayIntro(state);
}

export function availableActions(state: GameState) {
  return getDayActions(state).map((action) => ({
    id: action.id,
    title: action.title,
    subtitle: action.subtitle,
    costText: action.costText,
    illust: action.illust,
    lockedReason: action.lock ? action.lock(state) : null,
  }));
}

export { routeChoices };
export type { MemberId };
