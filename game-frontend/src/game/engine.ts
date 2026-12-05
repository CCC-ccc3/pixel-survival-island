/**
 * 游戏引擎 v3：派遣 → 结算 → 值夜/分配 → 夜晚，全部是纯函数。
 *
 * 与桌面版 `game/engine.py` 逐条对应：
 *   createRun(seed, ids, captain)    → 定三人与队长
 *   performAction(state, id, who)    → 队长把活派给谁去做
 *   lockRoute(state, route)          → 第 3 天定主线
 *   resolveNight(state, watch, ration, watcher) → 值夜 + 口粮 + 夜间事件
 *   judgeFinal(state)                → 第 12 夜之后判定
 *
 * 关键设计：
 * - 成败取决于「派谁去」：行动卡声明需要的本事，被派去的人本事分越高、服从度越好，
 *   成功率越高；负面能力（莽撞、慢性子、迟缓）会在同一处生效。
 * - 士气下沉到个人：每人每晚结算自己的伤病与服从度，服从度低会偷东西、会走人。
 * - 结局按「活下来几个人」分好 / 遗憾 / 坏三档。
 */

import type {
  CrewSnapshot,
  Delta,
  EndingId,
  EndingTier,
  GameState,
  LogEntry,
  Route,
  Tone,
  Verdict,
} from './state';
import {
  addStatus,
  aliveIds,
  aliveMembers,
  appendLog,
  applyToughSaves,
  captainOf,
  changeMorale,
  changeMoraleAll,
  clamp,
  clone,
  createInitialState,
  crewIds,
  crewSnapshot,
  cureStatus,
  diffDeltas,
  difficultyOf,
  getMember,
  heal,
  hurt,
  obedience,
  SCORE,
  statusChanges,
  teamMorale,
  TOTAL_DAYS,
  type Difficulty,
} from './state';
import { createRng, type Rng } from './rng';
import {
  bestFor,
  charName,
  CHARACTER_IDS,
  minusKey,
  plusKey,
  skillScore,
  type MemberId,
} from './data/roster';
import {
  DAY_META,
  RATION_OPTIONS,
  ROUTE_LABEL,
  WATCH_OPTIONS,
  availableActions as listActions,
  dayIntro,
  dayMeta,
  getAction,
  lockReason,
  routeChoices,
  type Action,
} from './data/days';
import { ENDINGS, TIER_LABEL, endingText, endingTier } from './data/endings';
import { DAY_EVENTS, EVENTS, type EffectOp, type EventDef } from './data/script';
import { EffectCtx, applyEffects, type EffectTuning } from './effects';
import { ENDING_ILLUST, FALLBACK_ILLUST } from './data/illusts';

export interface StatusFlag {
  label: string;
  on: boolean;
}

export interface Scene {
  kind: 'action' | 'night' | 'route' | 'ending' | 'system';
  /** 该场景所属天数（夜晚结算后方才 +1，标题仍属于前一天） */
  day: number;
  title: string;
  paragraphs: string[];
  deltas: Delta[];
  notes: string[];
  tone: Tone;
  endingId?: EndingId;
  illust: string;
  verdict: Verdict;
  headline: string;
  status: StatusFlag[];
  /** 结局档位：好 / 遗憾 / 坏 */
  tier?: EndingTier;
  /** 这次派了谁去 */
  assigned?: MemberId[];
  /** 结算后的三人状态快照 */
  crewStatus?: CrewSnapshot[];
  /** v4：本幕附带的白天随机事件 */
  event?: { title: string; headline: string; tone: string };
}

export interface StepResult {
  state: GameState;
  scene: Scene;
}

/* -------------------------------- 开局 -------------------------------- */

/** 三个人 + 一名队长 + 难度。队长士气比队员高 15 点（CAPTAIN_MORALE_BONUS） */
export function createRun(
  seed: number,
  ids?: MemberId[],
  captain?: MemberId,
  difficulty: Difficulty = 'normal',
): GameState {
  const crewIdsIn = ids && ids.length ? Array.from(new Set(ids)).slice(0, 3) : autoTrio(seed);
  if (crewIdsIn.length < 3) throw new Error(`需要三名角色，实际 ${crewIdsIn.length} 名`);
  const cap = captain && crewIdsIn.includes(captain) ? captain : crewIdsIn[0];
  return createInitialState(seed, crewIdsIn, cap, difficulty);
}

export function autoTrio(seed: number): MemberId[] {
  const rng = createRng(seed, 0);
  return randomTrio(rng);
}

function randomTrio(rng: Rng): MemberId[] {
  const pool: MemberId[] = [...CHARACTER_IDS];
  const picked: MemberId[] = [];
  while (picked.length < 3 && pool.length) {
    const index = rng.int(pool.length);
    picked.push(pool.splice(index, 1)[0]);
  }
  return picked;
}

export function autoCaptain(ids: MemberId[]): MemberId | null {
  return ids.length ? ids[0] : null;
}

/* -------------------------------- 派遣 -------------------------------- */

export interface DispatchOption {
  id: MemberId;
  name: string;
  /** 这项本事的能力分，越高成功率越高 */
  points: number;
  /** 负面能力提醒，例如「体力 +1」 */
  warn: string;
  obedience: number;
}

export function dispatchOptions(state: GameState, action: Action): DispatchOption[] {
  return aliveMembers(state).map((member) => {
    const warn: string[] = [];
    if (minusKey(member.id) === 'clumsy' && (action.skill === 'scavenge' || action.skill === 'climb')) {
      warn.push('干不了这种细活');
    }
    if (minusKey(member.id) === 'slow') warn.push('体力 +1');
    return {
      id: member.id,
      name: charName(member.id),
      points: skillScore(member.id, action.skill),
      warn: warn.join('、'),
      obedience: obedience(member),
    };
  });
}

/** 检查这次派遣能不能成立：能返回 null，不能返回原因 */
export function canDispatch(state: GameState, action: Action, assigned: MemberId[]): string | null {
  const alive = aliveIds(state);
  const picked = assigned.filter((id) => alive.includes(id));
  if (!picked.length) return '得派至少一个人';
  if (picked.length > action.maxWorkers) return `这件事最多 ${action.maxWorkers} 个人一起做`;
  if (action.minWorkers >= 2 && picked.length < 2) return '这件事一个人干不了，得两个人';
  for (const id of picked) {
    if (minusKey(id) === 'clumsy' && (action.skill === 'scavenge' || action.skill === 'climb') && picked.length === 1) {
      return `${charName(id)} 干不了这种细活，得有人搭手`;
    }
  }
  const captain = captainOf(state);
  if (captain.morale < SCORE.captainBroken && picked.some((id) => id !== captain.id)) {
    return '队长已经喊不动人了，只有他自己还愿意动';
  }
  if (picked.length >= 2 && captain.morale < SCORE.captainWeak) {
    return '队长士气太低，队员只肯听一半的话';
  }
  return null;
}

/** 成功率：能力分 + 服从度 + 难度加成 */
export function successChance(state: GameState, action: Action, assigned: MemberId[]): number {
  const points = assigned.reduce((sum, id) => sum + skillScore(id, action.skill), 0);
  const values = assigned.map((id) => getMember(state, id)).filter(Boolean).map((m) => obedience(m!));
  const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 50;
  const efficiency = 0.55 + avg / 220;
  const p = (action.chance + 0.09 * points) * efficiency + 0.05 + difficultyOf(state).successBonus;
  return Math.max(0.05, Math.min(0.96, p));
}

function dispatchNote(action: Action, assigned: MemberId[]): string {
  const parts = assigned.map((id) => {
    const points = skillScore(id, action.skill);
    const tag = action.skill ? `${action.skillLabel} ${points > 0 ? `+${points}` : points}` : '无对口';
    return `${charName(id)}（${tag}）`;
  });
  return `派遣：${parts.join('、')} → 《${action.title}》`;
}

/* -------------------------------- 行动 -------------------------------- */

/**
 * 白天随机事件：按难度概率触发，坏事件权重受难度调节。
 * 用主 rng（state.rngCalls）驱动，存档恢复后结果完全可复现。
 */
function pickDayEvent(state: GameState, rng: Rng): EventDef | null {
  const diff = difficultyOf(state);
  if (!rng.chance(diff.dayEventChance)) return null;
  const day = Math.min(state.day, TOTAL_DAYS);
  const pool = DAY_EVENTS.filter(
    (event) => Number(event.minDay ?? 1) <= day && day <= Number(event.maxDay ?? TOTAL_DAYS),
  );
  if (!pool.length) return null;
  const weighted = pool.map((event) => ({
    ...event,
    weight: event.tone === 'bad' || event.tone === 'grim'
      ? Math.max(1, Math.round(event.weight * diff.badEventWeight))
      : event.weight,
  }));
  return rng.weighted(weighted);
}

export function performAction(prev: GameState, actionId: string, assigned?: MemberId[]): StepResult {
  const action = getAction(actionId);
  if (!action) throw new Error(`没有这个行动：${actionId}`);
  if (prev.phase !== 'day') throw new Error('现在不是白天');

  const reason = lockReason(prev, action);
  if (reason) throw new Error(reason);

  const alive = aliveIds(prev);
  let picked = (assigned ?? []).filter((id) => alive.includes(id));
  if (!picked.length) {
    const best = action.skill ? bestFor(action.skill, alive) : null;
    picked = [best ?? alive[0]];
  }

  const blocked = canDispatch(prev, action, picked);
  if (blocked) throw new Error(blocked);

  const state = clone(prev);
  const rng = createRng(prev.seed, prev.rngCalls);
  const notes: string[] = [dispatchNote(action, picked)];
  const tuning: EffectTuning = {
    hurt: difficultyOf(prev).hurtScale,
    morale: difficultyOf(prev).moraleScale,
  };
  state.lastAssigned = [...picked];

  // 体力：基础消耗 + 慢性子 +1；不够就硬撑，直接走失败分支
  let cost = action.staminaCost;
  const slow = picked.find((id) => minusKey(id) === 'slow');
  if (slow) {
    cost += 1;
    notes.push(`【慢性子】${charName(slow)} 慢，这件事多花 1 点体力`);
  }
  const exhausted = state.stamina < cost;
  state.stamina -= cost;
  if (exhausted) notes.push('体力本来就不够，硬撑着做完，手一直在抖');

  const p = exhausted ? 0.12 : successChance(state, action, picked);
  const good = rng.chance(p);

  const ctx = new EffectCtx(state, picked, rng, state.route, tuning);
  const branch = good ? action.ok : action.bad;
  const applied = applyEffects(state, branch.effects, ctx);
  notes.push(...applied.notes);

  // v4：白天随机事件。原引擎只在夜晚抽事件，白天那一大池事件（15 个）从未触发，
  // 现在按难度概率插入一次，让「十二天」里充满不可预期的插曲。
  const dayEvent = pickDayEvent(state, rng);
  let eventTag: { title: string; headline: string; tone: string } | undefined;
  if (dayEvent) {
    const eventCtx = new EffectCtx(state, picked, rng, state.route, tuning);
    const sub = applyEffects(state, dayEvent.effects, eventCtx);
    notes.push(`【白天插曲 · ${dayEvent.title}】${dayEvent.headline}`);
    notes.push(...sub.notes);
    eventTag = { title: dayEvent.title, headline: dayEvent.headline, tone: dayEvent.tone };
  }

  // 莽撞：涉险行动额外受伤
  const reckless = picked.filter((id) => minusKey(id) === 'reckless');
  if (reckless.length && ['hunt', 'climb', 'swim'].includes(action.skill)) {
    for (const id of reckless) {
      if (rng.chance(0.15)) {
        notes.push(`【莽撞】${charName(id)} 冲得太靠前`);
        notes.push(...hurt(state, id, 1, '冲得太靠前'));
        notes.push(...addStatus(state, id, 'injury'));
      }
    }
  }

  autoMedic(state, picked, notes, rng);
  reap(state, notes);
  applyToughSaves(state);
  reap(state, notes);
  clamp(state);
  state.rngCalls = rng.used;

  const deltas = diffDeltas(prev, state);
  const status = statusChanges(prev, state);
  for (const line of state.procs) if (!notes.includes(line)) notes.push(line);
  state.procs = [];

  const paragraphs = (branch.text ?? [action.title]).filter(Boolean);
  if (dayEvent) paragraphs.push(`〔白天插曲 · ${dayEvent.title}〕\n${dayEvent.text}`);
  const scene: Scene = {
    kind: 'action',
    day: prev.day,
    title: branch.headline || action.title,
    paragraphs,
    deltas,
    notes,
    tone: good ? (eventTag?.tone === 'bad' ? 'neutral' : 'good') : 'bad',
    illust: branch.illust ?? action.illust ?? FALLBACK_ILLUST,
    verdict: (branch.verdict ?? (good ? 'success' : 'fail')) as Verdict,
    headline: branch.headline ?? '',
    status,
    assigned: [...picked],
    crewStatus: crewSnapshot(state),
    event: eventTag,
  };
  state.phase = 'night';

  if (applied.forcedEnding) {
    const forced = applied.forcedEnding as EndingId;
    state.endingId = forced;
    state.phase = 'ending';
    const endScene = endingScene(state, forced, deltas, notes);
    pushLog(state, 'day', 'ending', endScene);
    return { state, scene: endScene };
  }

  pushLog(state, 'day', 'action', scene);

  const early = earlyEnding(state, deltas, notes);
  if (early) return early;
  return { state, scene };
}

/** 队里有【急救】就顺手处理一个伤员（25% 概率顾不过来） */
function autoMedic(state: GameState, picked: MemberId[], notes: string[], rng: Rng): void {
  void picked;
  const medicId = crewIds(state).find((id) => getMember(state, id)?.alive && plusKey(id) === 'medic');
  if (!medicId) return;
  if (rng.chance(0.25)) return;
  const wounded = aliveMembers(state).filter((m) => m.statuses.injury || m.statuses.poisoned);
  if (!wounded.length) return;
  const target = wounded[0];
  for (const key of ['injury', 'poisoned'] as const) {
    if (target.statuses[key]) {
      notes.push(...cureStatus(state, target.id, key));
      notes.push(`【急救】${charName(medicId)} 把 ${charName(target.id)} 的${key === 'injury' ? '伤口' : '毒'}处理了，绷带没动`);
      if (key === 'injury') heal(state, target.id, 2);
      break;
    }
  }
}

/* -------------------------------- 路线 -------------------------------- */

export function lockRoute(prev: GameState, route: Exclude<Route, null>): StepResult {
  if (prev.day !== 3 || prev.route !== null) throw new Error('当前不可锁定路线');
  const state = clone(prev);
  state.route = route;
  const choice = routeChoices(state).find((item) => item.route === route);
  const captain = captainOf(state);
  const scene: Scene = {
    kind: 'route',
    day: prev.day,
    title: `主线锁定：${ROUTE_LABEL[route]}`,
    paragraphs: [choice?.text ?? ''],
    deltas: [],
    notes: ['之后每一天的选项都围绕这条路，不能回头', `队长：${charName(captain.id)}`],
    tone: 'neutral',
    illust: choice?.illust ?? FALLBACK_ILLUST,
    verdict: 'neutral',
    headline: `方向定了：${ROUTE_LABEL[route]}`,
    status: [],
  };
  pushLog(state, 'day', 'system', scene);
  return { state, scene };
}

/* -------------------------------- 夜晚 -------------------------------- */

const DETECTABLE = new Set(['night_beast', 'night_supply_loss', 'night_rat', 'night_storm']);

export function resolveNight(
  prev: GameState,
  watch: 'watch' | 'none' | 'random' = 'none',
  ration: 'fair' | 'captain' | 'weak' = 'fair',
  watcher?: MemberId | null,
): StepResult {
  const state = clone(prev);
  const rng = createRng(prev.seed, prev.rngCalls);
  const paragraphs: string[] = [];
  const notes: string[] = [];
  const diff = difficultyOf(prev);
  const tuning: EffectTuning = { hurt: diff.hurtScale, morale: diff.moraleScale };
  const days = Math.min(prev.day, TOTAL_DAYS);

  if (!aliveMembers(state).length) return judgeFinal(state);

  // 1. 分配口粮
  notes.push(...distributeRations(state, ration, rng));

  // 2. 伤病恶化
  for (const member of aliveMembers(state)) {
    notes.push(...statusToll(state, member.id, rng));
  }

  // 3. 值夜
  const watchResult = resolveWatch(state, watch, watcher ?? null, rng);
  notes.push(...watchResult.notes);
  state.nightWatch = watchResult.effective ? watchResult.watcherId : null;

  // 4. 夜间事件（坏事件权重受难度调节）
  let pool = EVENTS.filter(
    (event) => event.night && Number(event.minDay ?? 1) <= days && days <= Number(event.maxDay ?? TOTAL_DAYS),
  );
  if (!pool.length) pool = EVENTS.filter((event) => event.id === 'night_safe');
  const weightedPool = pool.map((event) => ({
    ...event,
    weight: event.tone === 'bad' || event.tone === 'grim'
      ? Math.max(1, Math.round(event.weight * diff.badEventWeight))
      : event.weight,
  }));
  const event = rng.weighted(weightedPool);

  let detected = false;
  if (watchResult.effective && watchResult.watcherId && DETECTABLE.has(event.id)) {
    const watcherMember = getMember(state, watchResult.watcherId);
    const skilled = Boolean(watcherMember && plusKey(watcherMember.id) === 'dawn');
    if (rng.chance(skilled ? 0.85 : 0.6)) detected = true;
  }

  const ctx = new EffectCtx(state, watchResult.watcherId ? [watchResult.watcherId] : [], rng, state.route, tuning);
  let forced: string | null = null;
  if (detected) {
    notes.push(`【值夜】${charName(watchResult.watcherId!)} 提前发现了「${event.title}」，把损失挡了下来`);
    const sub = applyEffects(state, [{ morale: 1 }], ctx);
    notes.push(...sub.notes);
    forced = sub.forcedEnding;
  } else {
    const sub = applyEffects(state, event.effects, ctx);
    notes.push(...sub.notes);
    forced = sub.forcedEnding;
    if (event.id !== 'night_safe') notes.push(`夜里出事：${event.title}`);
  }
  paragraphs.push(event.text);
  if (detected) paragraphs.push('守夜的人听到了动静，提着棍子绕营地走了一圈。那东西没有再回来。');

  // 5. 服从度：偷东西 / 走人
  notes.push(...obedienceCheck(state, watchResult.effective, watchResult.watcherId, rng));

  // 6. 恢复
  let rest = SCORE.nightRest;
  const dawnOwner = aliveMembers(state).find((m) => plusKey(m.id) === 'dawn');
  if (dawnOwner) {
    rest += 2;
    notes.push(`【报晓】${charName(dawnOwner.id)} 守到最后，天亮得比谁都早（体力 +2）`);
  }
  if (watch === 'none') rest += 1;
  if (watchResult.effective && watchResult.watcherId) {
    const watcherMember = getMember(state, watchResult.watcherId);
    if (watcherMember && plusKey(watcherMember.id) === 'dawn') {
      notes.push(`【报晓】${charName(watcherMember.id)} 值了一夜，第二天照样精神`);
    } else {
      rest -= 1;
      state.stamina -= 2;
    }
  }
  state.stamina += rest;

  // 疲劳：昨天被派出去的人 +1，其余 -1
  for (const member of aliveMembers(state)) {
    if ((prev.lastAssigned ?? []).includes(member.id)) {
      member.fatigue = Math.min(8, member.fatigue + 1);
    } else {
      member.fatigue = Math.max(0, member.fatigue - 1);
    }
  }

  reap(state, notes);
  applyToughSaves(state);
  reap(state, notes);
  clamp(state);
  state.rngCalls = rng.used;

  const deltas = diffDeltas(prev, state);
  const status = statusChanges(prev, state);
  for (const line of state.procs) if (!notes.includes(line)) notes.push(line);
  state.procs = [];
  if (!notes.length) notes.push('一夜无事');

  let verdict: Verdict =
    event.tone === 'good' ? 'success' : detected || event.id === 'night_safe' ? 'mixed' : 'fail';
  const wipedOut = prev.crew.some((m) => m.alive) && state.crew.every((m) => !m.alive);
  if (wipedOut) verdict = 'fatal';

  const scene: Scene = {
    kind: 'night',
    day: prev.day,
    title: `Day ${prev.day} 夜晚 · ${detected ? '被提前发现' : event.title}`,
    paragraphs: paragraphs.filter(Boolean),
    deltas,
    notes,
    tone: event.tone === 'good' ? 'good' : event.id === 'night_safe' ? 'neutral' : 'bad',
    illust: event.illust || 'campfire',
    verdict,
    headline: detected ? `守夜拦下了：${event.title}` : event.headline || '一夜无事',
    status,
    crewStatus: crewSnapshot(state),
  };
  pushLog(state, 'night', detected ? 'system' : 'event', scene);

  if (forced) {
    state.endingId = forced as EndingId;
    state.phase = 'ending';
    return { state, scene: endingScene(state, forced as EndingId, deltas, notes) };
  }

  const early = earlyEnding(state, deltas, notes);
  if (early) return early;

  state.day = prev.day + 1;
  state.phase = 'day';
  if (state.day > TOTAL_DAYS) return judgeFinal(state, scene);
  return { state, scene };
}

/** 分口粮：够就人人有份，不够就按优先级有人挨饿 */
function distributeRations(state: GameState, mode: 'fair' | 'captain' | 'weak', rng: Rng): string[] {
  const out: string[] = [];
  const alive = aliveMembers(state);
  const n = alive.length;
  if (!n) return out;

  // 【贪凉】先扣掉额外那份水
  for (const member of alive) {
    if (minusKey(member.id) === 'chill') {
      if (state.water > 0) state.water -= 1;
      out.push(`【贪凉】${charName(member.id)} 半夜渴醒，又多喝了 1 份水`);
    }
  }

  const perFood = SCORE.nightFood;
  const perWater = SCORE.nightWater;
  const foodPortions = Math.min(n, Math.floor(state.food / perFood));
  const waterPortions = Math.min(n, Math.floor(state.water / perWater));
  state.food -= foodPortions * perFood;
  state.water -= waterPortions * perWater;

  let order: typeof alive;
  if (mode === 'captain') {
    order = [...alive].sort((a, b) => (a.id === state.captain ? 0 : 1) - (b.id === state.captain ? 0 : 1));
  } else if (mode === 'weak') {
    order = [...alive].sort((a, b) => a.hp - b.hp || woundCount(b) - woundCount(a));
  } else {
    order = [...alive];
  }

  const hungry = order.slice(foodPortions);
  const thirsty = order.slice(waterPortions);

  for (const member of hungry) {
    const extra = mode === 'captain' && member.id !== state.captain ? -4 : mode === 'weak' ? -3 : -1;
    changeMorale(state, member.id, -6 + extra);
    out.push(...hurt(state, member.id, 1, '饿了一夜'));
    out.push(`${charName(member.id)} 今晚没分到食物（士气 ${-6 + extra}，生命 -1）`);
  }

  for (const member of thirsty) {
    changeMorale(state, member.id, -5);
    out.push(...hurt(state, member.id, 1, '渴了一夜'));
    out.push(`${charName(member.id)} 今晚没分到淡水（士气 -5，生命 -1）`);
  }

  if (!hungry.length && !thirsty.length) {
    if (mode === 'captain') {
      const captain = captainOf(state);
      changeMorale(state, captain.id, 3);
      for (const member of alive) if (member.id !== captain.id) changeMorale(state, member.id, -1);
      out.push(`队长先吃，${charName(captain.id)} 多一份，其余人心里有数`);
    } else if (mode === 'weak') {
      const target = [...alive].sort((a, b) => a.hp - b.hp || woundCount(b) - woundCount(a))[0];
      changeMorale(state, target.id, 3);
      heal(state, target.id, 1);
      out.push(`伤病优先：${charName(target.id)} 多分了一份，还多喝了一口水`);
    } else {
      changeMoraleAll(state, 1);
      out.push('人人有份，吃得不多但没人被落下');
    }
  }
  return out;
}

function woundCount(member: { statuses: Record<string, true | undefined> }): number {
  return Object.keys(member.statuses).length;
}

/** 每夜按状态扣代价 */
function statusToll(state: GameState, memberId: MemberId, rng: Rng): string[] {
  const notes: string[] = [];
  const member = getMember(state, memberId);
  if (!member || !member.alive) return notes;
  if (member.statuses.injury) notes.push(...hurt(state, memberId, 1, '伤口没处理'));
  if (member.statuses.poisoned) {
    notes.push(...hurt(state, memberId, 2, '毒没解'));
    changeMorale(state, memberId, -3);
  }
  if (member.statuses.fever) notes.push(...hurt(state, memberId, 2, '高烧'));
  if (member.statuses.heatstroke) changeMorale(state, memberId, -2);
  if (member.statuses.sick) {
    changeMorale(state, memberId, -2);
    const others = aliveMembers(state).filter((m) => m.id !== memberId);
    if (others.length && rng.chance(0.15)) {
      const target = rng.pick(others);
      notes.push(...addStatus(state, target.id, 'sick'));
      notes.push(`${charName(memberId)} 咳了一夜，${charName(target.id)} 第二天也开始咳`);
    }
  }
  if (member.statuses.disabled) changeMorale(state, memberId, -3);
  return notes;
}

interface WatchResult {
  effective: boolean;
  watcherId: MemberId | null;
  notes: string[];
}

function resolveWatch(state: GameState, watch: 'watch' | 'none' | 'random', watcher: MemberId | null, rng: Rng): WatchResult {
  const notes: string[] = [];
  if (watch === 'none') {
    notes.push('今晚没人守夜，所有人都睡死了');
    return { effective: false, watcherId: null, notes };
  }
  if (watch === 'random') {
    const picked = rng.pick(aliveMembers(state));
    if (rng.chance(0.3)) {
      changeMorale(state, picked.id, -3);
      notes.push(`轮到 ${charName(picked.id)} 守夜，可他靠着棚柱睡着了（等于没人守）`);
      return { effective: false, watcherId: picked.id, notes };
    }
    notes.push(`轮到 ${charName(picked.id)} 守夜，他撑住了`);
    return { effective: true, watcherId: picked.id, notes };
  }
  const alive = aliveMembers(state);
  let picked = watcher ? getMember(state, watcher) : undefined;
  if (!picked || !picked.alive) {
    picked = [...alive].sort((a, b) => skillScore(b.id, 'watch') - skillScore(a.id, 'watch') || a.fatigue - b.fatigue)[0];
  }
  if (!picked) return { effective: false, watcherId: null, notes };
  if (plusKey(picked.id) === 'dawn') {
    notes.push(`【报晓】${charName(picked.id)} 值夜，风一起他就抬头`);
  } else {
    notes.push(`${charName(picked.id)} 抱着棍子守了一夜`);
  }
  return { effective: true, watcherId: picked.id, notes };
}

/** 服从度低：偷物资；更低：直接走人 */
function obedienceCheck(state: GameState, watching: boolean, watcherId: MemberId | null, rng: Rng): string[] {
  const notes: string[] = [];
  for (const member of aliveMembers(state)) {
    const ob = obedience(member);
    if (ob < SCORE.obedienceFlee && rng.chance(0.45)) {
      member.alive = false;
      member.fled = true;
      const take = Math.min(1, state.food);
      state.food -= take;
      notes.push(`${charName(member.id)} 半夜走了，带走了 ${take} 份食物。没人去追。`);
      changeMoraleAll(state, -6);
      continue;
    }
    if (ob < SCORE.obedienceSteal) {
      let chance = (SCORE.obedienceSteal - ob) / 100;
      if (minusKey(member.id) === 'lightfinger') {
        chance *= 2;
        notes.push(`【手快】${charName(member.id)} 的手在粮袋上停了一下`);
      }
      if (!rng.chance(chance)) continue;
      if (watching && watcherId && watcherId !== member.id) {
        changeMorale(state, member.id, -8);
        notes.push(`${charName(member.id)} 想动粮袋，被 ${charName(watcherId)} 当场抓住（士气 -8）`);
        continue;
      }
      const kind = rng.pick(['food', 'bandage', 'water'] as const);
      if (state[kind] > 0) {
        state[kind] -= 1;
        notes.push(`${charName(member.id)} 偷吃了 1 份${{ food: '食物', bandage: '绷带', water: '淡水' }[kind]}`);
      }
    }
  }
  return notes;
}

/** 生命归零的人离场；其他人掉士气 */
function reap(state: GameState, notes: string[]): void {
  for (const member of state.crew) {
    if (member.alive && member.hp <= 0) {
      member.alive = false;
      member.statuses = {};
      notes.push(`${charName(member.id)} 没能撑住`);
      for (const other of aliveMembers(state)) changeMorale(state, other.id, -12);
      notes.push('看着同伴不动了，剩下的人一夜没说话');
    }
  }
}

/* -------------------------------- 结局 -------------------------------- */

export function decideEnding(state: GameState): EndingId {
  const alive = aliveMembers(state);
  if (!alive.length) {
    if (state.crew.every((m) => m.fled)) return 'split';
    if (state.water <= 0) return 'dehydration';
    if (state.food <= 0) return 'starvation';
    return 'all_dead';
  }
  // 隐藏结局：三个人都选过「留下」，且一个都没少 —— 一辈子在岛上活着
  if (state.stayForever && alive.length === 3) return 'island_forever';
  if (state.route === 'signal') {
    if (state.signalProgress >= SCORE.signalReady && state.signalStable) return 'rescue';
  }
  if (state.route === 'raft') {
    if (state.raftProgress >= SCORE.raftFull || (state.raftProgress >= SCORE.raftReady && state.raftReinforced)) {
      return 'raft_escape';
    }
  }
  const fled = state.crew.filter((m) => m.fled);
  if (fled.length && alive.length <= 1) return 'split';
  if (teamMorale(state) <= 20 && alive.length < 3) return 'split';
  if (state.route === 'raft') return 'raft_lost';
  return 'signal_lost';
}

function endingScene(state: GameState, endingId: EndingId, deltas: Delta[] = [], notes: string[] = []): Scene {
  const end = ENDINGS[endingId];
  const tier = endingTier(endingId, state);
  const aliveCount = aliveMembers(state).length;
  let subtitle = end.subtitle;
  if (end.tier === 'good' && tier === 'regret') {
    subtitle = aliveCount > 1 ? `只回来了 ${aliveCount} 个人` : '只有一个人回来了';
  }
  return {
    kind: 'ending',
    day: state.day,
    title: end.title,
    paragraphs: [endingText(endingId, state)],
    deltas,
    notes: [...notes, `${TIER_LABEL[tier]} · ${end.subtitle}`],
    tone: tier === 'good' || tier === 'secret' ? 'good' : tier === 'regret' ? 'neutral' : 'grim',
    endingId,
    illust: ENDING_ILLUST[endingId] ?? end.illust ?? FALLBACK_ILLUST,
    verdict: tier === 'good' || tier === 'secret' ? 'success' : tier === 'regret' ? 'mixed' : 'fatal',
    headline: subtitle,
    status: [],
    tier,
    crewStatus: crewSnapshot(state),
  };
}

/** 只有「一个人都不剩」才提前收场；物资见底要靠伤病慢慢磨 */
function earlyEnding(state: GameState, deltas: Delta[], notes: string[]): StepResult | null {
  if (aliveMembers(state).length) return null;
  const endingId = decideEnding(state);
  state.phase = 'ending';
  state.endingId = endingId;
  const scene = endingScene(state, endingId, deltas, notes);
  pushLog(state, 'night', 'ending', scene);
  return { state, scene };
}

/** 第 12 夜之后判定 */
export function judgeFinal(prev: GameState, nightScene?: Scene): StepResult {
  const state = clone(prev);
  const endingId = decideEnding(state);
  const deltas = nightScene?.deltas ?? [];
  state.phase = 'ending';
  state.endingId = endingId;
  const scene = endingScene(state, endingId, deltas, ['终局判定：活下来的人 → 主线完成度 → 士气']);
  pushLog(state, 'night', 'ending', scene);
  return { state, scene };
}

/** 供 /ending 页使用 */
export function describeEnding(state: GameState): {
  id: EndingId;
  title: string;
  tier: EndingTier;
  subtitle: string;
  text: string;
  illust: string;
  alive: number;
  crew: CrewSnapshot[];
} {
  const id = state.endingId ?? decideEnding(state);
  const end = ENDINGS[id];
  const tier = endingTier(id, state);
  const alive = state.crew.filter((m) => m.alive).length;
  return {
    id,
    title: end.title,
    tier,
    subtitle:
      end.tier === 'good' && tier === 'regret'
        ? alive > 1
          ? `只回来了 ${alive} 个人`
          : '只有一个人回来了'
        : end.subtitle,
    text: endingText(id, state),
    illust: ENDING_ILLUST[id] ?? end.illust ?? FALLBACK_ILLUST,
    alive,
    crew: crewSnapshot(state),
  };
}

/* -------------------------------- 小工具 -------------------------------- */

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

export function currentDayMeta(state: GameState) {
  return DAY_META[Math.min(state.day, TOTAL_DAYS)] ?? dayMeta(state);
}

export function introText(state: GameState): string {
  return dayIntro(state);
}

export function availableActions(state: GameState) {
  return listActions(state);
}

export function watchOption(id: string) {
  return WATCH_OPTIONS.find((option) => option.id === id) ?? null;
}

export function rationOption(id: string) {
  return RATION_OPTIONS.find((option) => option.id === id) ?? null;
}

export { routeChoices, ROUTE_LABEL, dayMeta, dayIntro, lockReason, getAction };
export type { Action, MemberId, EffectOp };
