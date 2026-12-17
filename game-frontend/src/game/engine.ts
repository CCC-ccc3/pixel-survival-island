/**
 * 游戏引擎 v3：派遣 → 结算 → 值夜/分配 → 夜晚，全部是纯函数。
 *
 * 与桌面版 `game/engine.py` 逐条对应：
 *   createRun(seed, ids, captain)    → 定三人与队长
 *   performAction(state, id, who)    → 队长把活派给谁去做
 *   lockRoute(state, route)          → 第 3 天定主线
 *   resolveNight(state, watch, ration, watcher) → 值夜 + 口粮 + 夜间事件
 *   judgeFinal(state)                → 第 10 夜之后判定
 *
 * 关键设计：
 * - 成败取决于「派谁去」：行动卡声明需要的本事，被派去的人本事分越高、服从度越好，
 *   成功率越高；负面能力（莽撞、慢性子、迟缓）会在同一处生效。
 * - SAN 下沉到个人：每人每晚结算自己的伤病与服从度，服从度低会偷东西、会走人。
 * - 结局按「活下来几个人」分好 / 遗憾 / 坏三档。
 */

import type {
  CrewSnapshot,
  Delta,
  EndingId,
  EndingTier,
  GameState,
  LogEntry,
  MentalState,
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
  bumpDeed,
  captainOf,
  changeSan,
  changeSanAll,
  clamp,
  clone,
  createInitialState,
  crewIds,
  crewSnapshot,
  cureStatus,
  diffDeltas,
  difficultyOf,
  getMember,
  hasPlus,
  heal,
  hurt,
  mentalOf,
  obedience,
  plusOwner,
  SCORE,
  statusChanges,
  statusLabelsOf,
  teamSan,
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
import { DAY_EVENTS, EVENTS, LATE_GAME, type EffectOp, type EventDef } from './data/script';
import { EffectCtx, applyEffects, type EffectTuning } from './effects';
import { ENDING_ILLUST, FALLBACK_ILLUST } from './data/illusts';
import { deriveIncidents, type Incident } from './incidents';
import { pickPersonalMoments, type PersonalMoment } from './personalMoments';

export interface StatusFlag {
  label: string;
  on: boolean;
}

export interface SceneReaction {
  id: MemberId;
  name: string;
  line: string;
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
  /** 结算前后对比出的伤病 / 死亡事件，供剧情弹窗播放动画插图 */
  incidents?: Incident[];
  /** 队长阵亡时，剩下的人各说一句 */
  reactions?: SceneReaction[];
}

export interface StepResult {
  state: GameState;
  scene: Scene;
  /** 本幕结算后触发的角色个人小事件（一局一次），由界面排队播放 */
  moments?: PersonalMoment[];
}

/* -------------------------------- 开局 -------------------------------- */

/** 三个人 + 一名队长 + 难度。队长 SAN 比队员高 15 点（CAPTAIN_SAN_BONUS） */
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
  /** 当前伤病标签与精神状态，供派遣卡直接展示 */
  statuses: string[];
  mental: MentalState;
  san: number;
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
      statuses: statusLabelsOf(member),
      mental: mentalOf(member),
      san: member.san,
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
  // 痴呆的人听不懂指令，不能单独出门；但如果活着的全都痴呆了就放行，
  // 否则白天一个都派不出去、又没有跳过一天的入口，整局会直接卡死。
  const sane = alive.filter((id) => {
    const member = getMember(state, id);
    return member ? mentalOf(member) !== 'dementia' : false;
  });
  if (sane.length) {
    for (const id of picked) {
      // 痴呆的人可以跟着清醒的人一起出门，但不能单独行动
      if (!sane.includes(id) && !picked.some((other) => sane.includes(other))) {
        return `${charName(id)} 已经痴痴呆呆，得有人带着他`;
      }
    }
  }
  // 队长死了、或者已经痴呆到认不出人，都不再拿他的 SAN 卡住全队；
  // 否则「死队长 / 痴呆队长残余 SAN < 22」会让所有活人派不出去，白天直接死锁。
  const captain = captainOf(state);
  if (captain.alive && mentalOf(captain) !== 'dementia') {
    if (captain.san < SCORE.captainBroken && picked.some((id) => id !== captain.id)) {
      return '队长已经喊不动人了，只有他自己还愿意动';
    }
    if (picked.length >= 2 && captain.san < SCORE.captainWeak) {
      return '队长 SAN 太低，队员只肯听一半的话';
    }
  }
  return null;
}

/**【两栖】取水 / 涉水这类水里的事，奶蛙不掷骰 */
function amphibianAuto(action: Action, assigned: MemberId[]): boolean {
  if (action.skill !== 'water' && action.skill !== 'swim') return false;
  return assigned.some((id) => plusKey(id) === 'amphibian');
}

/** 成功率：能力分 + 服从度 + 难度加成 + 正面能力修正 */
export function successChance(state: GameState, action: Action, assigned: MemberId[]): number {
  if (amphibianAuto(action, assigned)) return 1;
  // 痴呆的人跟着去也只是占位，对口技能按 0 算
  const points = assigned.reduce((sum, id) => {
    const member = getMember(state, id);
    return member && mentalOf(member) === 'dementia' ? sum : sum + skillScore(id, action.skill);
  }, 0);
  const values = assigned.map((id) => getMember(state, id)).filter(Boolean).map((m) => obedience(m!));
  const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 50;
  const efficiency = 0.55 + avg / 220;
  let p = (action.chance + 0.09 * points) * efficiency + 0.05 + difficultyOf(state).successBonus;
  // 精神状态惩罚：错乱 -12%，痴呆 -25%（多人同行按人累加，最多 -40%）
  const mentalPenalty = assigned.reduce((sum, id) => {
    const member = getMember(state, id);
    if (!member) return sum;
    const mental = mentalOf(member);
    return sum + (mental === 'confused' ? 0.12 : mental === 'dementia' ? 0.25 : 0);
  }, 0);
  p -= Math.min(0.4, mentalPenalty);
  // 【机敏】搜刮 / 攀爬 +15%
  if (action.skill === 'scavenge' || action.skill === 'climb') {
    if (assigned.some((id) => plusKey(id) === 'scavenger')) p += 0.15;
  }
  // 两个人才能干稳的活，只派一个人要打折
  if (assigned.length === 1 && action.maxWorkers >= 2) p -= action.soloPenalty;
  return Math.max(0.05, Math.min(0.96, p));
}

/**
 * 实际会被掷出的成功率：体力不够还要硬撑时固定 12%。
 * 界面必须用它显示「预计成功率」，否则会出现「写着 84%、实际只有 12%」的假数字。
 */
export function effectiveChance(state: GameState, action: Action, assigned: MemberId[]): number {
  if (amphibianAuto(action, assigned)) return 1;
  const slow = assigned.some((id) => minusKey(id) === 'slow');
  const cost = action.staminaCost + (slow ? 1 : 0);
  return state.stamina < cost ? 0.12 : successChance(state, action, assigned);
}

function dispatchNote(action: Action, assigned: MemberId[]): string {
  const parts = assigned.map((id) => {
    const points = skillScore(id, action.skill);
    const tag = action.skill ? `${action.skillLabel} ${points > 0 ? `+${points}` : points}` : '无对口';
    return `${charName(id)}（${tag}）`;
  });
  return `派遣：${parts.join('、')} → 《${action.title}》`;
}

/** 本次结算里新掉血或新添伤病的人 */
function newlyHurtIds(prev: GameState, state: GameState): MemberId[] {
  return state.crew
    .filter((member) => {
      const before = getMember(prev, member.id);
      if (!before) return false;
      if (member.hp < before.hp) return true;
      return (Object.keys(member.statuses) as Array<keyof typeof member.statuses>).some(
        (key) => member.statuses[key] && !before.statuses[key],
      );
    })
    .map((member) => member.id);
}

/** 队长阵亡时，每个幸存者说一句不同的话（按说话人自己的口吻） */
const CAPTAIN_DEATH_LINES: Record<MemberId, string> = {
  naiwa: '……他昨天还说，等回去了要好好洗个澡。',
  naifen: '绳结我还没打完……他答应过要看着我打完的。',
  nacha: '我尽力了。……你们别这么看着我。',
  naigou: '我闻到血味的时候，已经晚了。',
  naishu: '他口袋里还有半块饼，是留给谁的？',
  naidan: '……我该替他挡那一下的。',
  naiji: '天还没亮……他怎么能先睡。',
};

function captainDeathReactions(prev: GameState, state: GameState): SceneReaction[] | undefined {
  const capBefore = getMember(prev, prev.captain);
  const capNow = getMember(state, state.captain);
  if (!capBefore?.alive || !capNow) return undefined;
  // 只认「阵亡」，自己走掉不算
  if (capNow.alive || capNow.fled) return undefined;
  const survivors = aliveMembers(state).slice(0, 2);
  if (!survivors.length) return undefined;
  return survivors.map((member) => ({
    id: member.id,
    name: charName(member.id),
    line: CAPTAIN_DEATH_LINES[member.id] ?? '……',
  }));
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
  const lateFactor = day >= LATE_GAME.fromDay ? LATE_GAME.dayBadWeight : 1;
  const weighted = pool.map((event) => ({
    ...event,
    weight: event.tone === 'bad' || event.tone === 'grim'
      ? Math.max(1, Math.round(event.weight * diff.badEventWeight * lateFactor))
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
    san: difficultyOf(prev).sanScale,
  };
  state.lastAssigned = [...picked];

  // 体力：基础消耗 + 慢性子 +1；不够就硬撑，直接走失败分支
  let cost = action.staminaCost;
  const slow = picked.find((id) => minusKey(id) === 'slow');
  if (slow) {
    cost += 1;
    notes.push(`【慢性子】${charName(slow)} 慢，这件事多花 1 点体力`);
  }
  // 先算概率再扣体力：体力不足时 effectiveChance 会返回 12%，与结算保持同一口径
  const p = effectiveChance(state, action, picked);
  const exhausted = state.stamina < cost;
  state.stamina -= cost;
  if (exhausted) notes.push('体力本来就不够，硬撑着做完，手一直在抖');

  const good = rng.chance(p);

  // 【巧手】建造类行动少花 1 份木材 / 藤蔓。
  // 需求侧（lockReason）认定「奶粉在队」就减 1，消耗侧必须同一口径：
  // 否则会出现「卡片显示材料够了、真扣料时却按原价扣」的白嫖差价。
  const craftOwner =
    action.skill === 'build' && hasPlus(state, 'craft') ? plusOwner(state, 'craft') ?? undefined : undefined;
  const ctx = new EffectCtx(state, picked, rng, state.route, tuning, craftOwner ? 1 : 0);
  if (craftOwner) notes.push(`【巧手】${charName(craftOwner)} 把材料算得更省（木材 / 藤蔓各少用 1）`);
  const branch = good ? action.ok : action.bad;
  const applied = applyEffects(state, branch.effects, ctx);
  notes.push(...applied.notes);

  // v4：白天随机事件。原引擎只在夜晚抽事件，白天那一大池事件（15 个）从未触发，
  // 现在按难度概率插入一次，让这十天里充满不可预期的插曲。
  const dayEvent = pickDayEvent(state, rng);
  let eventTag: { title: string; headline: string; tone: string } | undefined;
  let eventForcedEnding: string | null = null;
  if (dayEvent) {
    const eventCtx = new EffectCtx(state, picked, rng, state.route, tuning);
    const sub = applyEffects(state, dayEvent.effects, eventCtx);
    notes.push(`【白天插曲 · ${dayEvent.title}】${dayEvent.headline}`);
    notes.push(...sub.notes);
    // 白天事件若声明了强制结局，必须传给下面的终局判定，不能被静默吞掉
    eventForcedEnding = sub.forcedEnding;
    eventTag = { title: dayEvent.title, headline: dayEvent.headline, tone: dayEvent.tone };
  }

  // 【机敏】搜刮 / 攀爬时手快，25% 概率多捡一样带回来
  if (good && (action.skill === 'scavenge' || action.skill === 'climb')) {
    const talent = picked.find((id) => plusKey(id) === 'scavenger');
    if (talent && rng.chance(0.25)) {
      const kind = rng.pick(['wood', 'vine'] as const);
      state.inventory[kind] += 1;
      notes.push(`【机敏】${charName(talent)} 顺手多揣了 1 份${kind === 'wood' ? '木材' : '藤蔓'}`);
    }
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

  const medicHelped = autoMedic(state, picked, notes, rng);
  // 【厚壳】必须在 reap 之前判定：hp 归零的人一旦被 reap 标记 alive=false，
  // applyToughSaves 的 `!member.alive` 就会跳过他，"保命一次"便永远不生效。
  applyToughSaves(state);
  reap(state, notes);
  clamp(state);
  state.rngCalls = rng.used;

  // 本局事迹（结局复盘用）
  for (const id of picked) {
    bumpDeed(state, id, 'actions');
    bumpDeed(state, id, good ? 'successes' : 'failures');
    if (good && action.skill === 'treat') bumpDeed(state, id, 'heals');
  }
  const hurtIds = newlyHurtIds(prev, state);
  const moments = pickPersonalMoments(prev, state, {
    phase: 'day',
    actionSkill: action.skill,
    assigned: picked,
    success: good,
    medicHelped,
    hurtIds,
  });
  const reactions = captainDeathReactions(prev, state);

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
    incidents: deriveIncidents(prev, state, mentalOf),
    reactions,
  };
  state.phase = 'night';

  const forcedId = applied.forcedEnding ?? eventForcedEnding;
  if (forcedId) {
    const forced = forcedId as EndingId;
    state.endingId = forced;
    state.phase = 'ending';
    const endScene = endingScene(state, forced, deltas, notes);
    pushLog(state, 'day', 'ending', endScene);
    return { state, scene: endScene, moments };
  }

  pushLog(state, 'day', 'action', scene);

  const early = earlyEnding(state, deltas, notes);
  if (early) return { ...early, moments };
  return { state, scene, moments };
}

/** 队里有【急救】就顺手处理一个伤员（25% 概率顾不过来；伤口、中毒、高烧都能压） */
function autoMedic(state: GameState, picked: MemberId[], notes: string[], rng: Rng): boolean {
  void picked;
  const medicId = crewIds(state).find((id) => getMember(state, id)?.alive && plusKey(id) === 'medic');
  if (!medicId) return false;
  if (rng.chance(0.25)) return false;
  const wounded = aliveMembers(state).filter((m) => m.statuses.injury || m.statuses.poisoned || m.statuses.fever);
  if (!wounded.length) return false;
  const target = wounded[0];
  let helped = false;
  for (const key of ['injury', 'poisoned', 'fever'] as const) {
    if (target.statuses[key]) {
      notes.push(...cureStatus(state, target.id, key));
      const what = key === 'injury' ? '伤口' : key === 'poisoned' ? '毒' : '高烧';
      notes.push(`【急救】${charName(medicId)} 把 ${charName(target.id)} 的${what}处理了，绷带没动`);
      if (key === 'injury') heal(state, target.id, 2);
      bumpDeed(state, medicId, 'heals');
      const deed = state.deeds?.[medicId];
      if (deed) {
        deed.helped = deed.helped ?? [];
        deed.helped.push(charName(target.id));
      }
      helped = true;
      break;
    }
  }
  return helped;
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

/** 今晚的夜间事件权重池（结算与预报共用，保证口径一致） */
function nightWeightedPool(state: GameState) {
  const days = Math.min(state.day, TOTAL_DAYS);
  const diff = difficultyOf(state);
  let pool = EVENTS.filter(
    (event) => event.night && Number(event.minDay ?? 1) <= days && days <= Number(event.maxDay ?? TOTAL_DAYS),
  );
  if (!pool.length) pool = EVENTS.filter((event) => event.id === 'night_safe');
  const lateFactor = days >= LATE_GAME.fromDay ? LATE_GAME.nightBadWeight : 1;
  return pool.map((event) => ({
    ...event,
    weight:
      event.tone === 'bad' || event.tone === 'grim'
        ? Math.max(1, Math.round(event.weight * diff.badEventWeight * lateFactor))
        : event.weight,
  }));
}

/**
 * 听天由命模式下今晚轮到谁：真随机抽一个活人（每次调用重新掷，不绑种子 / 天数）。
 * 界面先掷一次并记住，确认过夜时把同一个人传给 resolveNight，保证「看到谁就是谁」。
 */
export function rollRandomWatcher(state: GameState): MemberId | null {
  const alive = aliveMembers(state);
  if (!alive.length) return null;
  return alive[Math.floor(Math.random() * alive.length)].id;
}

export interface NightOutlook {
  /** 今晚出现坏 / 凶事件的概率（按当前难度与天数加权） */
  dangerChance: number;
  /** 今晚值守的人（随机模式为抽中的人） */
  watcherId: MemberId | null;
  watcherName: string | null;
  /** 守夜人实际保持清醒的概率 */
  effectiveChance: number;
  /** 夜间事件被守夜拦下的综合概率 */
  interceptChance: number;
  isDawn: boolean;
  /** 守夜者次日的大致体力代价（奶鸡报晓为 0） */
  staminaCost: number;
  /** 随机值守睡着的概率（听天由命为 15%） */
  sleepChance: number;
}

export function nightOutlook(
  state: GameState,
  watch: 'watch' | 'none' | 'random',
  watcher: MemberId | null = null,
): NightOutlook {
  const alive = aliveMembers(state);
  const pool = nightWeightedPool(state);
  const total = pool.reduce((sum, event) => sum + event.weight, 0);
  const bad = pool
    .filter((event) => event.tone === 'bad' || event.tone === 'grim')
    .reduce((sum, event) => sum + event.weight, 0);
  const dangerChance = total > 0 ? bad / total : 0;

  if (watch === 'none' || !alive.length) {
    return {
      dangerChance,
      watcherId: null,
      watcherName: null,
      effectiveChance: 0,
      interceptChance: 0,
      isDawn: false,
      staminaCost: 0,
      sleepChance: 0,
    };
  }

  /** 听天由命：不提前公布人选（愿赌服输），被抽中的人获得「天选」buff：
   *  拦下事件 +10%（普通 70% / 奶鸡 95%），但有 15% 概率睡着，次日体力照常扣。这里给期望值。 */
  if (watch === 'random') {
    const dawnCount = alive.filter((member) => plusKey(member.id) === 'dawn').length;
    const expectedDawn = dawnCount / alive.length;
    const effectiveChance = 1 - 0.15;
    return {
      dangerChance,
      watcherId: null,
      watcherName: null,
      effectiveChance,
      // 醒着时：普通人 60% + 天选 10% = 70%；奶鸡 85% + 10% = 95%，再乘 85% 的醒着概率
      interceptChance: effectiveChance * (0.7 + expectedDawn * 0.25),
      isDawn: false,
      staminaCost: 4,
      sleepChance: 0.15,
    };
  }

  let picked = watcher ? getMember(state, watcher) : undefined;
  if (!picked || !picked.alive) {
    picked = [...alive].sort(
      (a, b) => skillScore(b.id, 'watch') - skillScore(a.id, 'watch') || a.fatigue - b.fatigue,
    )[0];
  }
  if (!picked) {
    return {
      dangerChance,
      watcherId: null,
      watcherName: null,
      effectiveChance: 0,
      interceptChance: 0,
      isDawn: false,
      staminaCost: 0,
      sleepChance: 0,
    };
  }
  const isDawn = plusKey(picked.id) === 'dawn';
  const mental = mentalOf(picked);
  const effectiveChance = isDawn ? 1 : mental === 'dementia' ? 0 : mental === 'confused' ? 0.5 : 1;
  return {
    dangerChance,
    watcherId: picked.id,
    watcherName: charName(picked.id),
    effectiveChance,
    interceptChance: effectiveChance * (isDawn ? 0.85 : 0.6),
    isDawn,
    // 相对全员睡觉，守夜者次日净少 4 点体力（少恢复 1 + 再扣 2 + 放弃不守夜的 +1）
    staminaCost: isDawn ? 0 : 4,
    sleepChance: 0,
  };
}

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
  const tuning: EffectTuning = { hurt: diff.hurtScale, san: diff.sanScale };
  const days = Math.min(prev.day, TOTAL_DAYS);

  if (!aliveMembers(state).length) return judgeFinal(state);

  // 0. 末期加压：风暴前的几晚，火堆要烧得更旺
  if (days >= LATE_GAME.fromDay && (LATE_GAME.nightFoodExtra ?? 0) > 0 && state.food > 0) {
    state.food = Math.max(0, state.food - (LATE_GAME.nightFoodExtra ?? 0));
    notes.push(`风比前几晚都大，火堆烧得旺（食物 -${LATE_GAME.nightFoodExtra}）`);
  }

  // 1. 分配口粮
  notes.push(...distributeRations(state, ration));

  // 2. 伤病恶化
  for (const member of aliveMembers(state)) {
    notes.push(...statusToll(state, member.id, rng));
  }

  // 2.5 精神状态：错乱的人会说胡话，痴呆的人可能半夜走失
  notes.push(...mentalToll(state, rng));

  // 3. 值夜
  const watchResult = resolveWatch(state, watch, watcher ?? null, rng);
  notes.push(...watchResult.notes);
  state.nightWatch = watchResult.effective ? watchResult.watcherId : null;

  // 4. 夜间事件（坏事件权重受难度调节）
  const weightedPool = nightWeightedPool(state);
  const event = rng.weighted(weightedPool);

  let detected = false;
  let detectedBy: 'watch' | 'sniff' | null = null;
  if (watchResult.effective && watchResult.watcherId && DETECTABLE.has(event.id)) {
    const watcherMember = getMember(state, watchResult.watcherId);
    const skilled = Boolean(watcherMember && plusKey(watcherMember.id) === 'dawn');
    // 听天由命的「天选」buff：拦下概率 +10%（奶鸡 85% → 95%，其他人 60% → 70%）
    const watchChance = Math.min(1, (skilled ? 0.85 : 0.6) + (watchResult.lucky ? 0.1 : 0));
    if (rng.chance(watchChance)) {
      detected = true;
      detectedBy = 'watch';
    }
  }
  // 【嗅探】野兽靠近时，奶狗有一半概率先闻到味儿（不用值夜也成立）——
  // 角色页写着这条能力，之前引擎里完全没有。
  if (!detected && event.id === 'night_beast') {
    const sniffer = aliveMembers(state).find((m) => plusKey(m.id) === 'forager');
    if (sniffer && rng.chance(0.5)) {
      detected = true;
      detectedBy = 'sniff';
      notes.push(`【嗅探】${charName(sniffer.id)} 先闻到了那股味儿，把所有人叫了起来`);
    }
  }

  if (watchResult.effective && watchResult.watcherId) {
    bumpDeed(state, watchResult.watcherId, 'watches');
    if (detectedBy === 'watch') bumpDeed(state, watchResult.watcherId, 'saves');
  }

  const ctx = new EffectCtx(state, watchResult.watcherId ? [watchResult.watcherId] : [], rng, state.route, tuning);
  let forced: string | null = null;
  if (detected) {
    if (detectedBy === 'watch' && watchResult.watcherId) {
      notes.push(`【值夜】${charName(watchResult.watcherId)} 提前发现了「${event.title}」，把损失挡了下来`);
    } else {
      notes.push(`提前发现了「${event.title}」，损失被挡了下来`);
    }
    const sub = applyEffects(state, [{ san: 1 }], ctx);
    notes.push(...sub.notes);
    forced = sub.forcedEnding;
  } else {
    const sub = applyEffects(state, event.effects, ctx);
    notes.push(...sub.notes);
    forced = sub.forcedEnding;
    if (event.id !== 'night_safe') notes.push(`夜里出事：${event.title}`);
  }
  paragraphs.push(event.text);
  if (detected) {
    paragraphs.push(
      detectedBy === 'watch'
        ? '守夜的人听到了动静，提着棍子绕营地走了一圈。那东西没有再回来。'
        : '不知是谁先醒的，一声低喝把所有人从睡袋里拽了出来。那东西没有再回来。',
    );
  }

  // 4.5 平安夜是唯一稳定的 SAN 恢复途径：有棚屋恢复得更快
  if (detected || event.id === 'night_safe') {
    const recover = state.shelter ? 3 : 2;
    changeSanAll(state, recover);
    notes.push(`这一夜总算安稳，大家围着火坐了一会儿（全员 SAN +${recover}）`);
  }

  // 5. 服从度：偷东西 / 走人
  notes.push(...obedienceCheck(state, watchResult.effective, watchResult.watcherId, rng));

  // 6. 恢复
  let rest: number = SCORE.nightRest;
  const dawnOwner = aliveMembers(state).find((m) => plusKey(m.id) === 'dawn');
  if (dawnOwner) {
    rest += 2;
    notes.push(`【报晓】${charName(dawnOwner.id)} 守到最后，天亮得比谁都早（体力 +2）`);
  }
  if (watch === 'none') rest += 1;
  if (aliveMembers(state).some((m) => mentalOf(m) === 'confused')) {
    rest -= 1;
    notes.push('有人整夜说胡话，别人也没睡踏实（体力恢复 -1）');
  }
  if (aliveMembers(state).some((m) => mentalOf(m) === 'dementia')) {
    rest -= 2;
    notes.push('得盯着痴呆的人，谁都没能真正合眼（体力恢复 -2）');
  }
  if (state.shelter) {
    rest += 1;
    notes.push('棚屋挡住了风，这一夜睡得比露天地里暖（体力恢复 +1）');
  }
  if (watchResult.effective && watchResult.watcherId) {
    const watcherMember = getMember(state, watchResult.watcherId);
    if (watcherMember && plusKey(watcherMember.id) === 'dawn') {
      notes.push(`【报晓】${charName(watcherMember.id)} 值了一夜，第二天照样精神`);
    } else {
      rest -= 1;
      state.stamina -= 2;
    }
  }

  // 睡得好不好，还看各人的体质与伤病（这几条以前只在角色页写着，没真的算）
  const frail = aliveMembers(state).find((m) => minusKey(m.id) === 'frail');
  if (frail) {
    rest -= 1;
    notes.push(`【体弱】${charName(frail.id)} 这一夜没缓过来（体力恢复 -1）`);
  }
  // 神经质：SAN 低于 40 就整夜睡不着
  const jittery = aliveMembers(state).find((m) => minusKey(m.id) === 'jittery' && m.san < 40);
  if (jittery) {
    rest -= 1;
    notes.push(`【神经质】${charName(jittery.id)} 睁着眼睛到天亮（体力恢复 -1）`);
  }
  if (aliveMembers(state).some((m) => m.statuses.sick)) {
    rest -= 2;
    notes.push('【生病】队伍里有人咳了一整夜，谁都没睡好（体力恢复 -2）');
  }
  if (aliveMembers(state).some((m) => m.statuses.heatstroke)) {
    rest = Math.floor(rest / 2);
    notes.push('【中暑】晒伤的那位整夜发烫，恢复减半');
  }
  rest = Math.max(0, rest);
  state.stamina += rest;

  // 疲劳：昨天被派出去的人 +1，其余 -1
  for (const member of aliveMembers(state)) {
    if ((prev.lastAssigned ?? []).includes(member.id)) {
      member.fatigue = Math.min(8, member.fatigue + 1);
    } else {
      member.fatigue = Math.max(0, member.fatigue - 1);
    }
  }

  // 【厚壳】先于 reap：让 hp 归零的厚壳者保住 1 点，再让真正没救的人离场
  applyToughSaves(state);
  reap(state, notes);
  clamp(state);
  state.rngCalls = rng.used;

  const hurtIds = newlyHurtIds(prev, state);
  const moments = pickPersonalMoments(prev, state, {
    phase: 'night',
    watcherId: watchResult.effective ? watchResult.watcherId : null,
    detectedByWatch: detectedBy === 'watch',
    hurtIds,
  });
  const reactions = captainDeathReactions(prev, state);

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
    headline: detected ? `拦下了：${event.title}` : event.headline || '一夜无事',
    status,
    crewStatus: crewSnapshot(state),
    incidents: deriveIncidents(prev, state, mentalOf),
    reactions,
  };
  pushLog(state, 'night', detected ? 'system' : 'event', scene);

  if (forced) {
    state.endingId = forced as EndingId;
    state.phase = 'ending';
    return { state, scene: endingScene(state, forced as EndingId, deltas, notes), moments };
  }

  const early = earlyEnding(state, deltas, notes);
  if (early) return { ...early, moments };

  state.day = prev.day + 1;
  state.phase = 'day';
  if (state.day > TOTAL_DAYS) return judgeFinal(state, scene);
  return { state, scene, moments };
}

/** 分口粮：够就人人有份，不够就按优先级有人挨饿 */
function distributeRations(state: GameState, mode: 'fair' | 'captain' | 'weak'): string[] {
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

  // 「队长优先」认的是当前领队：原队长阵亡后，由继任者接这一份，而不是继续留给死人
  const lead = captainOf(state);
  const leadId = lead.alive ? lead.id : null;
  let order: typeof alive;
  if (mode === 'captain' && leadId) {
    order = [...alive].sort((a, b) => (a.id === leadId ? 0 : 1) - (b.id === leadId ? 0 : 1));
  } else if (mode === 'weak') {
    order = [...alive].sort((a, b) => a.hp - b.hp || woundCount(b) - woundCount(a));
  } else {
    order = [...alive];
  }

  const hungry = order.slice(foodPortions);
  const thirsty = order.slice(waterPortions);

  for (const member of hungry) {
    const extra = mode === 'captain' && leadId && member.id !== leadId ? -4 : mode === 'weak' ? -3 : -1;
    changeSan(state, member.id, -6 + extra);
    out.push(...hurt(state, member.id, 1, '饿了一夜'));
    out.push(`${charName(member.id)} 今晚没分到食物（SAN ${-6 + extra}，生命 -1）`);
  }

  for (const member of thirsty) {
    changeSan(state, member.id, -5);
    out.push(...hurt(state, member.id, 1, '渴了一夜'));
    out.push(`${charName(member.id)} 今晚没分到淡水（SAN -5，生命 -1）`);
  }

  if (!hungry.length && !thirsty.length) {
    if (mode === 'captain' && leadId) {
      changeSan(state, leadId, 3);
      for (const member of alive) if (member.id !== leadId) changeSan(state, member.id, -1);
      out.push(
        leadId === state.captain
          ? `队长先吃，${charName(leadId)} 多一份，其余人心里有数`
          : `队长没了，${charName(leadId)} 接着张罗：他先吃，其余人心里有数`,
      );
    } else if (mode === 'weak') {
      const target = [...alive].sort((a, b) => a.hp - b.hp || woundCount(b) - woundCount(a))[0];
      changeSan(state, target.id, 3);
      heal(state, target.id, 1);
      out.push(`伤病优先：${charName(target.id)} 多分了一份，还多喝了一口水`);
    } else {
      changeSanAll(state, 1);
      out.push('人人有份，吃得不多但没人被落下');
    }
  }

  // 【两栖】奶蛙在队：半夜舔到叶子上的露水，白赚 1 份淡水
  const amphibian = alive.find((member) => plusKey(member.id) === 'amphibian');
  if (amphibian) {
    state.water += 1;
    out.push(`【两栖】${charName(amphibian.id)} 半夜舔了叶子上的露水（淡水 +1）`);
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
    changeSan(state, memberId, -3);
  }
  if (member.statuses.fever) notes.push(...hurt(state, memberId, 2, '高烧'));
  if (member.statuses.heatstroke) changeSan(state, memberId, -2);
  if (member.statuses.sick) {
    changeSan(state, memberId, -2);
    const others = aliveMembers(state).filter((m) => m.id !== memberId);
    if (others.length && rng.chance(0.15)) {
      const target = rng.pick(others);
      notes.push(...addStatus(state, target.id, 'sick'));
      notes.push(`${charName(memberId)} 咳了一夜，${charName(target.id)} 第二天也开始咳`);
    }
  }
  if (member.statuses.disabled) changeSan(state, memberId, -3);
  return notes;
}

/**
 * SAN 跌破阈值后夜里真的会出事。
 * 精神错乱：25% 说胡话，自己 SAN 再 -2；
 * 痴呆：30% 半夜走失，带走 1 份水，剩下的人 SAN -6。
 * 用快照遍历，避免同夜里刚走失的人又被处理一次。
 */
function mentalToll(state: GameState, rng: Rng): string[] {
  const notes: string[] = [];
  for (const member of [...aliveMembers(state)]) {
    // 生命已经归零的人这一夜就要被 reap 收场，不该再「精神恍惚地自己走掉」——
    // 那会让人既不算阵亡也不算在队里，结局还会错判成「散了」。
    if (member.hp <= 0) continue;
    const mental = mentalOf(member);
    if (mental === 'confused' && rng.chance(0.25)) {
      changeSan(state, member.id, -2);
      notes.push(`${charName(member.id)} 半夜对着空气说话，越说越收不住（SAN -2）`);
    }
    if (mental === 'dementia' && rng.chance(0.3)) {
      const taken = Math.min(1, state.water);
      state.water -= taken;
      member.alive = false;
      member.fled = true;
      member.statuses = {};
      changeSanAll(state, -6);
      notes.push(
        taken
          ? `${charName(member.id)} 半夜一个人走了，水囊少了一袋。剩下的人 SAN -6`
          : `${charName(member.id)} 半夜一个人走了，水囊是空的。剩下的人 SAN -6`,
      );
    }
  }
  return notes;
}

interface WatchResult {
  effective: boolean;
  watcherId: MemberId | null;
  notes: string[];
  /** 听天由命抽中的人今晚带「天选」buff：醒着时拦截 +10%，15% 概率睡着 */
  lucky?: boolean;
}

function resolveWatch(state: GameState, watch: 'watch' | 'none' | 'random', watcher: MemberId | null, rng: Rng): WatchResult {
  const notes: string[] = [];
  if (watch === 'none') {
    notes.push('今晚没人守夜，所有人都睡死了');
    return { effective: false, watcherId: null, notes };
  }
  if (watch === 'random') {
    const candidates = aliveMembers(state);
    // 夜里最后一个人可能因痴呆走失，此时没有可抽的守夜人
    if (!candidates.length) return { effective: false, watcherId: null, notes };
    // 听天由命：确认过夜这一刻才真正掷骰子，不在面板上提前告知是谁；
    // 被抽中的人获得「天选」（拦下事件 +10%），但有 15% 概率先睡着。
    const rid = rollRandomWatcher(state);
    const picked = (rid ? getMember(state, rid) : undefined) ?? rng.pick(candidates);
    if (!picked) return { effective: false, watcherId: null, notes };
    if (rng.chance(0.15)) {
      changeSan(state, picked.id, -3);
      notes.push(`【天选】轮到 ${charName(picked.id)} 守夜，可他靠着棚柱睡着了（等于没人守，SAN -3）`);
      return { effective: false, watcherId: picked.id, notes };
    }
    notes.push(`【天选】轮到 ${charName(picked.id)} 守夜 —— 今晚他格外精神（拦下事件 +10%）`);
    return { effective: true, watcherId: picked.id, notes, lucky: true };
  }
  const alive = aliveMembers(state);
  let picked = watcher ? getMember(state, watcher) : undefined;
  if (!picked || !picked.alive) {
    picked = [...alive].sort((a, b) => skillScore(b.id, 'watch') - skillScore(a.id, 'watch') || a.fatigue - b.fatigue)[0];
  }
  if (!picked) return { effective: false, watcherId: null, notes };
  // 精神状态也会毁掉值夜（报晓的人凭本事不受影响）
  if (plusKey(picked.id) !== 'dawn') {
    const mental = mentalOf(picked);
    if (mental === 'dementia') {
      changeSan(state, picked.id, -2);
      notes.push(`${charName(picked.id)} 拿着棍子发呆，根本没守成（等于没人守）`);
      return { effective: false, watcherId: picked.id, notes };
    }
    if (mental === 'confused' && rng.chance(0.5)) {
      notes.push(`${charName(picked.id)} 守到一半开始自言自语，没听见外面的动静（等于没人守）`);
      return { effective: false, watcherId: picked.id, notes };
    }
  }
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
    if (member.hp <= 0) continue; // 已经伤重归零的人等 reap 判定，不再偷东西 / 走人
    const ob = obedience(member);
    if (ob < SCORE.obedienceFlee && rng.chance(0.45)) {
      member.alive = false;
      member.fled = true;
      const take = Math.min(1, state.food);
      state.food -= take;
      notes.push(
        take > 0
          ? `${charName(member.id)} 半夜走了，带走了 ${take} 份食物。没人去追。`
          : `${charName(member.id)} 半夜走了，粮袋是空的，他什么也没带走。没人去追。`,
      );
      changeSanAll(state, -6);
      continue;
    }
    if (ob < SCORE.obedienceSteal) {
      let chance = (SCORE.obedienceSteal - ob) / 100;
      // 【手快】角色页写的是「SAN 低于 40 时偷取概率翻倍」，条件要真的判
      if (minusKey(member.id) === 'lightfinger' && member.san < 40) {
        chance *= 2;
        notes.push(`【手快】${charName(member.id)} 的手在粮袋上停了一下`);
      }
      if (!rng.chance(chance)) continue;
      if (watching && watcherId && watcherId !== member.id) {
        changeSan(state, member.id, -8);
        notes.push(`${charName(member.id)} 想动粮袋，被 ${charName(watcherId)} 当场抓住（SAN -8）`);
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

/** 生命归零的人离场；其他人掉 SAN（队长倒下额外再掉一截，并当场换人领队） */
function reap(state: GameState, notes: string[]): void {
  for (const member of state.crew) {
    if (member.alive && member.hp <= 0) {
      const wasCaptain = member.id === state.captain;
      member.alive = false;
      member.statuses = {};
      notes.push(`${charName(member.id)} 没能撑住`);
      const survivors = aliveMembers(state);
      for (const other of survivors) changeSan(state, other.id, -12);
      if (survivors.length) notes.push(`有人不在了，剩下的人 SAN -12`);

      if (wasCaptain && aliveMembers(state).length) {
        // 群龙无首：比别人走掉更伤，这一下是整局的分水岭
        for (const other of aliveMembers(state)) changeSan(state, other.id, -8);
        notes.push('队长没了 —— 剩下的人第一次自己拿主意，谁都不肯先开口');
        const next = captainOf(state);
        if (next.alive) notes.push(`${charName(next.id)} 把话接了过去，此后由他领队`);
      } else if (!aliveMembers(state).length) {
        notes.push('岛上再没有别人的声音');
      } else {
        notes.push('看着同伴不动了，剩下的人一夜没说话');
      }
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
    // 物资还有、人是被伤口 / 中毒 / 高烧拖死的 —— 这是「伤口没有好」而不是「无人幸存」
    if (state.crew.some((m) => !m.fled && /伤|毒|高烧/.test(m.deathCause ?? ''))) return 'injury_death';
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
  if (teamSan(state) <= 20 && alive.length < 3) return 'split';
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
    // 终局在 resolveNight 里把 day 加到 11 才判定，显示层仍应算第 10 天
    day: Math.min(state.day, TOTAL_DAYS),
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

/** 第 10 夜之后判定 */
export function judgeFinal(prev: GameState, nightScene?: Scene): StepResult {
  const state = clone(prev);
  const endingId = decideEnding(state);
  const deltas = nightScene?.deltas ?? [];
  state.phase = 'ending';
  state.endingId = endingId;
  const scene = endingScene(state, endingId, deltas, ['终局判定：活下来的人 → 主线完成度 → SAN']);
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
  // 第 10 夜结算时 day 会先进位到 11 再判定终局，日志里不能出现「D11·夜」——
  // 显示层统一压回 10 天口径，和结局页 / 主菜单一致。
  const day = Math.min(state.day, TOTAL_DAYS);
  appendLog(state, {
    id: `${day}-${phase}-${state.log.length + 1}`,
    day,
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
