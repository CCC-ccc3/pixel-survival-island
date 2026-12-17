/**
 * GameState v3：三个人各自有 SAN、生命、伤病状态。
 *
 * 与桌面版 `game/state.ts`（Python 的 state.py）逐条对应：
 * SAN 与生命从「队伍级」下沉到「个人级」，另加疲劳、服从度、状态位。
 * 所有数值加减都走这里的函数，剧本永远不直接改数字。
 */

import {
  CAPTAIN_SAN_BONUS,
  charName,
  minusKey,
  plusKey,
  type MemberId,
} from './data/roster';
import { DIFFICULTIES, type DifficultyDef } from './data/script';

export type Phase = 'day' | 'night' | 'ending';
export type Route = 'signal' | 'raft' | null;
export type Tone = 'good' | 'bad' | 'neutral' | 'grim';
export type Verdict = 'success' | 'mixed' | 'fail' | 'fatal' | 'neutral';
/** secret = 隐藏结局专属档位 */
export type EndingTier = 'good' | 'regret' | 'bad' | 'secret';
export type Difficulty = 'easy' | 'normal' | 'hard';

export type EndingId =
  | 'rescue'
  | 'raft_escape'
  | 'dehydration'
  | 'starvation'
  | 'injury_death'
  | 'split'
  | 'signal_lost'
  | 'raft_lost'
  | 'all_dead'
  | 'island_forever';

const FALLBACK_DIFFICULTY: DifficultyDef = {
  id: 'normal',
  label: '适中',
  subtitle: '原汁原味的十天',
  detail: '标准资源、标准概率。',
  initialBonus: {},
  successBonus: 0,
  dayEventChance: 0.55,
  badEventWeight: 1,
  hurtScale: 1,
  sanScale: 1,
};

export const DIFFICULTY_BY_ID: Record<Difficulty, DifficultyDef> = {
  easy: DIFFICULTIES.find((item) => item.id === 'easy') ?? FALLBACK_DIFFICULTY,
  normal: DIFFICULTIES.find((item) => item.id === 'normal') ?? FALLBACK_DIFFICULTY,
  hard: DIFFICULTIES.find((item) => item.id === 'hard') ?? FALLBACK_DIFFICULTY,
};

export const DIFFICULTY_LIST: DifficultyDef[] = (
  ['easy', 'normal', 'hard'] as Difficulty[]
).map((id) => DIFFICULTY_BY_ID[id]);

/** 老存档没有 difficulty 字段，兜底为适中 */
export function difficultyOf(state: GameState): DifficultyDef {
  return DIFFICULTY_BY_ID[state.difficulty ?? 'normal'] ?? FALLBACK_DIFFICULTY;
}

export type StatusKey = 'injury' | 'poisoned' | 'heatstroke' | 'sick' | 'disabled' | 'fever';

/**
 * 精神状态：SAN 不够不是简单的数字低，而是会真的改变这个人能不能被使唤。
 * 状态用滞回阈值切换，避免在临界点反复跳变（每晚 -2 / +2 抖成一团很难读）。
 */
export type MentalState = 'stable' | 'confused' | 'dementia';

export const MENTAL_THRESHOLD = {
  /** SAN 低于此值 → 精神错乱 */
  confused: 32,
  /** SAN 低于此值 → 痴呆 */
  dementia: 14,
  /** 错乱的人要回到清醒，SAN 得先升到这里 */
  recoverStable: 42,
  /** 痴呆的人要退回错乱，SAN 得先升到这里 */
  recoverConfused: 26,
} as const;

export const MENTAL_LABELS: Record<MentalState, string> = {
  stable: '清醒',
  confused: '精神错乱',
  dementia: '痴呆',
};

export const MENTAL_EFFECTS: Record<MentalState, string> = {
  stable: '一切正常',
  confused: '服从度 -18，派遣成功率 -12%，夜里可能说胡话',
  dementia: '服从度 -35，派遣成功率 -25%，不能单独行动，夜里可能走失',
};

export const STATUS_LABELS: Record<StatusKey, string> = {
  injury: '受伤',
  poisoned: '中毒',
  heatstroke: '中暑',
  sick: '生病',
  disabled: '伤残',
  fever: '高烧',
};

export const STATUS_EFFECTS: Record<StatusKey, string> = {
  injury: '每晚生命 -1，直到有人包扎',
  poisoned: '每晚生命 -2、SAN -3',
  heatstroke: '当晚体力恢复减半，SAN -2',
  sick: '当晚体力恢复 -2，SAN -2，可能传给别人',
  disabled: '不能下重活，每夜 SAN -3',
  fever: '每晚生命 -2，需要人守着',
};

export interface CrewMember {
  id: MemberId;
  san: number;
  /** 精神状态；老存档没有该字段，按 SAN 推导 */
  mental?: MentalState;
  hp: number;
  alive: boolean;
  fatigue: number;
  saved: boolean;
  fled: boolean;
  /** 致命那一下的原因（"伤口没处理" / "毒没解" / "高烧" / "饿了一夜" …），用于结局判定与复盘 */
  deathCause?: string;
  statuses: Partial<Record<StatusKey, true>>;
}

export interface Inventory {
  wood: number;
  vine: number;
  mirror: number;
}

export interface Delta {
  label: string;
  value: number;
}

export interface CrewSnapshot {
  /** 角色 id：弹窗里用它精确取立绘，不必靠名字反查 */
  id: MemberId;
  name: string;
  san: number;
  mental: MentalState;
  hp: number;
  alive: boolean;
  captain: boolean;
  statuses: string[];
}

export interface LogEntry {
  id: string;
  day: number;
  phase: 'day' | 'night';
  kind: 'action' | 'event' | 'system' | 'ending';
  title: string;
  text: string;
  deltas: Delta[];
  notes: string[];
  tone: Tone;
  verdict?: Verdict;
  headline?: string;
}

export interface MemberDeed {
  /** 白天被派出去几次 */
  actions: number;
  successes: number;
  failures: number;
  /** 有效守夜几晚 */
  watches: number;
  /** 照护次数（急救 / 治疗） */
  heals: number;
  /** 被这名角色照护过的人（角色名，去重后展示） */
  helped?: string[];
  /** 救场次数（拦下夜袭 / 厚壳保命） */
  saves: number;
}

export interface GameState {
  version: 3;
  day: number;
  phase: Phase;
  route: Route;
  captain: MemberId;
  crew: CrewMember[];
  food: number;
  water: number;
  stamina: number;
  bandage: number;
  inventory: Inventory;
  shelter: boolean;
  signalProgress: number;
  raftProgress: number;
  signalStable: boolean;
  raftReinforced: boolean;
  signalDamaged: boolean;
  raftDamaged: boolean;
  /** 隐藏结局线索：玩家选过「留下来」 */
  stayForever?: boolean;
  /** 难度（老存档缺字段 → normal） */
  difficulty?: Difficulty;
  seed: number;
  rngCalls: number;
  log: LogEntry[];
  endingId: EndingId | null;
  procs: string[];
  nightWatch: MemberId | null;
  lastAssigned: MemberId[];
  /** 每名角色这一局做过什么（结局复盘用）；老存档可缺省 */
  deeds?: Partial<Record<MemberId, MemberDeed>>;
  /** 已经触发过的角色个人小事件 id（一局只触发一次） */
  seenMoments?: string[];
}

export const TOTAL_DAYS = 10;
export const ROUTE_LOCK_DAY = 3;
export const SAN_CAP = 100;
export const HP_CAP = 10;

export const CAPS = {
  food: 40,
  water: 40,
  stamina: 24,
  bandage: 12,
  wood: 40,
  vine: 40,
  mirror: 4,
} as const;

export const INITIAL = {
  day: 1,
  food: 14,
  water: 14,
  stamina: 14,
  bandage: 2,
  san: 62,
  hp: 10,
} as const;

export const SCORE = {
  signalReady: 2,
  raftReady: 2,
  raftFull: 3,
  nightFood: 1,
  nightWater: 1,
  nightRest: 5,
  obedienceWarn: 35,
  obedienceSteal: 30,
  obedienceFlee: 15,
  captainWeak: 40,
  captainBroken: 22,
  maxLog: 80,
} as const;

export function makeCrew(ids: MemberId[], captain: MemberId): CrewMember[] {
  return ids.map((id) => ({
    id,
    san: INITIAL.san + (id === captain ? CAPTAIN_SAN_BONUS : 0),
    mental: 'stable',
    hp: INITIAL.hp,
    alive: true,
    fatigue: 0,
    saved: false,
    fled: false,
    statuses: {},
  }));
}

export function emptyDeed(): MemberDeed {
  return { actions: 0, successes: 0, failures: 0, watches: 0, heals: 0, helped: [], saves: 0 };
}

/** 取某人的本局事迹记录；老存档没有时补一份全 0 的 */
export function ensureDeed(state: GameState, id: MemberId): MemberDeed {
  if (!state.deeds) state.deeds = {};
  if (!state.deeds[id]) state.deeds[id] = emptyDeed();
  return state.deeds[id];
}

export type DeedCounter = 'actions' | 'successes' | 'failures' | 'watches' | 'heals' | 'saves';

export function bumpDeed(state: GameState, id: MemberId, key: DeedCounter, amount = 1): void {
  const deed = ensureDeed(state, id);
  deed[key] += amount;
}

/** 某个成员当前身上的伤病标签（按固定顺序） */
export function statusLabelsOf(member: CrewMember): string[] {
  return (Object.keys(STATUS_LABELS) as StatusKey[])
    .filter((key) => member.statuses[key])
    .map((key) => STATUS_LABELS[key]);
}

export function createInitialState(
  seed: number,
  ids: MemberId[] = ['naiwa', 'naifen', 'nacha'],
  captain: MemberId = ids[0],
  difficulty: Difficulty = 'normal',
): GameState {
  const crewIds = Array.from(new Set(ids)).slice(0, 3);
  const cap = crewIds.includes(captain) ? captain : crewIds[0];
  const bonus = DIFFICULTY_BY_ID[difficulty].initialBonus;
  const bump = (base: number, key: string) => Math.max(0, base + (bonus[key] ?? 0));
  return {
    version: 3,
    day: INITIAL.day,
    phase: 'day',
    route: null,
    captain: cap,
    crew: makeCrew(crewIds, cap),
    food: bump(INITIAL.food, 'food'),
    water: bump(INITIAL.water, 'water'),
    stamina: bump(INITIAL.stamina, 'stamina'),
    bandage: bump(INITIAL.bandage, 'bandage'),
    stayForever: false,
    difficulty,
    inventory: { wood: 0, vine: 0, mirror: 0 },
    shelter: false,
    signalProgress: 0,
    raftProgress: 0,
    signalStable: false,
    raftReinforced: false,
    signalDamaged: false,
    raftDamaged: false,
    seed,
    rngCalls: 0,
    log: [],
    endingId: null,
    procs: [],
    nightWatch: null,
    lastAssigned: [],
    deeds: Object.fromEntries(crewIds.map((id) => [id, emptyDeed()])) as Partial<Record<MemberId, MemberDeed>>,
    seenMoments: [],
  };
}

export function clone(state: GameState): GameState {
  const deeds = state.deeds
    ? (Object.fromEntries(
        Object.entries(state.deeds).map(([id, deed]) => [
          id,
          deed ? { ...deed, helped: deed.helped ? [...deed.helped] : [] } : deed,
        ]),
      ) as Partial<Record<MemberId, MemberDeed>>)
    : undefined;
  return {
    ...state,
    crew: state.crew.map((member) => ({ ...member, statuses: { ...member.statuses } })),
    inventory: { ...state.inventory },
    log: state.log.map((entry) => ({ ...entry })),
    procs: [...state.procs],
    lastAssigned: [...state.lastAssigned],
    deeds,
    seenMoments: state.seenMoments ? [...state.seenMoments] : [],
  };
}

/* -------------------------------- 查询 -------------------------------- */

export function crewIds(state: GameState): MemberId[] {
  return state.crew.map((m) => m.id);
}

export function getMember(state: GameState, id: MemberId): CrewMember | undefined {
  return state.crew.find((m) => m.id === id);
}

/**
 * 当前领队：原队长活着就是他；阵亡后由活人里 SAN 最高的接手（并列按队伍顺序，即资历）。
 * 注意 state.captain 始终保存「最初选的队长」，叙事与结局文案仍用它；
 * 但所有运行时判定（服从度、口粮优先、事件指向队长）都必须走这里，
 * 否则死队长会继续吃「队长优先」的那一份、还在扣全队 SAN。
 */
export function captainOf(state: GameState): CrewMember {
  const original = getMember(state, state.captain);
  if (original?.alive) return original;
  const alive = aliveMembers(state);
  if (!alive.length) return original ?? state.crew[0];
  return alive.reduce((best, member) => (member.san > best.san ? member : best), alive[0]);
}

/** 原队长是否还在（阵亡/离队后为 false），UI 用它区分「队长」与「代队长」 */
export function originalCaptainAlive(state: GameState): boolean {
  return Boolean(getMember(state, state.captain)?.alive);
}

export function aliveMembers(state: GameState): CrewMember[] {
  return state.crew.filter((m) => m.alive);
}

export function aliveIds(state: GameState): MemberId[] {
  return aliveMembers(state).map((m) => m.id);
}

export function teamSan(state: GameState): number {
  const alive = aliveMembers(state);
  if (!alive.length) return 0;
  return Math.round(alive.reduce((sum, m) => sum + m.san, 0) / alive.length);
}

export function obedience(member: CrewMember): number {
  if (!member.alive) return 0;
  let value = (member.san - 5) * 1.15 - member.fatigue * 3;
  if (member.statuses.disabled) value -= 8;
  if (member.statuses.sick || member.statuses.poisoned) value -= 5;
  // 精神错乱 / 痴呆的人听不懂指令，服从度额外重罚
  const mental = mentalOf(member);
  if (mental === 'confused') value -= 18;
  if (mental === 'dementia') value -= 35;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function captainObedience(state: GameState): number {
  return obedience(captainOf(state));
}

export function capsFor(state: GameState): Record<string, number> {
  const caps: Record<string, number> = { ...CAPS };
  if (aliveMembers(state).some((m) => minusKey(m.id) === 'clumsy')) {
    caps.stamina = Math.max(6, caps.stamina - 2);
  }
  return caps;
}

export function hasPlus(state: GameState, key: string): boolean {
  return aliveMembers(state).some((m) => plusKey(m.id) === key);
}

export function plusOwner(state: GameState, key: string): MemberId | null {
  return aliveMembers(state).find((m) => plusKey(m.id) === key)?.id ?? null;
}

export function hasMinus(state: GameState, key: string): boolean {
  return aliveMembers(state).some((m) => minusKey(m.id) === key);
}

export function minusOwner(state: GameState, key: string): MemberId | null {
  return aliveMembers(state).find((m) => minusKey(m.id) === key)?.id ?? null;
}

export function hasStatus(member: CrewMember, key: StatusKey): boolean {
  return Boolean(member.statuses[key]);
}

/**
 * 当前精神状态。老存档没有 mental 字段时按 SAN 直接推导；
 * 新存档保留上一次状态，用滞回阈值避免临界点反复横跳。
 */
export function mentalOf(member: CrewMember): MentalState {
  const t = MENTAL_THRESHOLD;
  const current = member.mental;
  if (current === 'dementia') {
    if (member.san < t.recoverConfused) return 'dementia';
    return member.san < t.confused ? 'confused' : 'stable';
  }
  if (current === 'confused') {
    if (member.san < t.dementia) return 'dementia';
    return member.san < t.recoverStable ? 'confused' : 'stable';
  }
  if (member.san < t.dementia) return 'dementia';
  if (member.san < t.confused) return 'confused';
  return 'stable';
}

/** 状态变化写回成员，并把「谁疯了 / 谁清醒了」记进 procs，结算时变成可见的日志 */
function refreshMental(state: GameState, member: CrewMember): void {
  const next = mentalOf(member);
  const previous = member.mental ?? 'stable';
  member.mental = next;
  if (next !== previous) {
    proc(
      state,
      next === 'stable'
        ? `${charName(member.id)} 缓过来了，眼神重新聚焦（精神状态：清醒）`
        : `${charName(member.id)} 的精神状态变成「${MENTAL_LABELS[next]}」`,
    );
  }
}

/* -------------------------------- 数值出口 -------------------------------- */

function clampNumber(value: number, max: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}

export function clamp(state: GameState): GameState {
  const caps = capsFor(state);
  state.food = clampNumber(state.food, caps.food);
  state.water = clampNumber(state.water, caps.water);
  state.stamina = clampNumber(state.stamina, caps.stamina);
  state.bandage = clampNumber(state.bandage, caps.bandage);
  state.inventory.wood = clampNumber(state.inventory.wood, caps.wood);
  state.inventory.vine = clampNumber(state.inventory.vine, caps.vine);
  state.inventory.mirror = clampNumber(state.inventory.mirror, caps.mirror);
  state.signalProgress = clampNumber(state.signalProgress, 3);
  state.raftProgress = clampNumber(state.raftProgress, 3);
  for (const member of state.crew) {
    member.san = clampNumber(member.san, SAN_CAP);
    member.hp = clampNumber(member.hp, HP_CAP);
    member.fatigue = clampNumber(member.fatigue, 8);
    refreshMental(state, member);
  }
  return state;
}

function proc(state: GameState, line: string): void {
  state.procs.push(line);
}

/** 【嗅探】在队里就额外 +1 份食物 */
export function gainFood(state: GameState, amount: number): void {
  if (amount > 0 && hasPlus(state, 'forager')) {
    const owner = plusOwner(state, 'forager');
    state.food += 1;
    if (owner) proc(state, `【嗅探】${charName(owner)} 循着味儿多刨出一份（食物 +1）`);
  }
  state.food += amount;
}

/** 改某个人的 SAN。【厚壳】只在自己掉 SAN 时生效（-40%） */
export function changeSan(state: GameState, id: MemberId, amount: number): void {
  const member = getMember(state, id);
  if (!member || !member.alive) return;
  let delta = Math.round(amount);
  // 只护自己：角色页、规则页、结局复盘都写的是「SAN 掉得慢」，
  // 以前这里用 hasPlus 让全队共享 -40%，是文案与实现不一致的老问题。
  if (delta < 0 && plusKey(member.id) === 'tough') {
    const reduced = Math.round(delta * 0.6);
    const saved = Math.abs(delta - reduced);
    if (saved) proc(state, `【厚壳】${charName(member.id)} 皮糙肉厚，这一下 SAN 只掉 ${-reduced}`);
    delta = reduced;
  }
  member.san += delta;
  member.san = clampNumber(member.san, SAN_CAP);
  refreshMental(state, member);
}

export function changeSanAll(state: GameState, amount: number): void {
  for (const member of aliveMembers(state)) changeSan(state, member.id, amount);
}

export function hurt(state: GameState, id: MemberId, amount: number, reason = ''): string[] {
  const member = getMember(state, id);
  if (!member || !member.alive) return [];
  const damage = Math.max(0, Math.round(amount));
  if (!damage) return [];
  member.hp -= damage;
  if (member.hp < 0) member.hp = 0;
  // 记下致命伤的原因：结局要区分「伤/毒/烧拖死的」与「饿死、渴死、团灭」
  if (member.hp === 0) member.deathCause = reason || '伤势';
  const line = `${charName(member.id)} 生命 -${damage}${reason ? `（${reason}）` : ''}`;
  proc(state, line);
  return [line];
}

export function heal(state: GameState, id: MemberId, amount: number): void {
  const member = getMember(state, id);
  if (!member || !member.alive) return;
  member.hp = Math.min(HP_CAP, member.hp + Math.max(0, Math.round(amount)));
}

export function addStatus(state: GameState, id: MemberId, key: StatusKey): string[] {
  const member = getMember(state, id);
  if (!member || !member.alive || !key) return [];
  if (member.statuses[key]) return [];
  member.statuses[key] = true;
  const line = `${charName(member.id)} 出现了「${STATUS_LABELS[key]}」`;
  proc(state, line);
  return [line];
}

export function cureStatus(state: GameState, id: MemberId, key: StatusKey, note = ''): string[] {
  const member = getMember(state, id);
  if (!member || !member.statuses[key]) return [];
  delete member.statuses[key];
  if (!note) return [];
  proc(state, note);
  return [note];
}

/** 【厚壳】自己生命第一次归零时保留 1 点，一局一次（只保自己，别人救不了） */
export function applyToughSaves(state: GameState): string[] {
  const lines: string[] = [];
  for (const member of state.crew) {
    if (!member.alive || member.hp > 0 || member.saved) continue;
    if (plusKey(member.id) !== 'tough') continue;
    member.saved = true;
    member.hp = 1;
    bumpDeed(state, member.id, 'saves');
    const line = `【厚壳】${charName(member.id)} 硬扛住了那一下，只剩最后一口气（生命 1）`;
    proc(state, line);
    lines.push(line);
  }
  return lines;
}

/* -------------------------------- 差值 -------------------------------- */

const RESOURCE_LABELS: Record<string, string> = {
  food: '食物',
  water: '淡水',
  stamina: '体力',
  bandage: '绷带',
  wood: '木材',
  vine: '藤蔓',
  mirror: '镜面',
  signalProgress: '信号进度',
  raftProgress: '木筏进度',
};

export function diffDeltas(before: GameState, after: GameState): Delta[] {
  const deltas: Delta[] = [];
  const simple: Array<keyof GameState> = ['food', 'water', 'stamina', 'bandage'];
  for (const key of simple) {
    const a = before[key] as number;
    const b = after[key] as number;
    if (a !== b) deltas.push({ label: RESOURCE_LABELS[key as string], value: b - a });
  }
  (['wood', 'vine', 'mirror'] as const).forEach((key) => {
    const diff = after.inventory[key] - before.inventory[key];
    if (diff) deltas.push({ label: RESOURCE_LABELS[key], value: diff });
  });
  if (before.signalProgress !== after.signalProgress) {
    deltas.push({ label: RESOURCE_LABELS.signalProgress, value: after.signalProgress - before.signalProgress });
  }
  if (before.raftProgress !== after.raftProgress) {
    deltas.push({ label: RESOURCE_LABELS.raftProgress, value: after.raftProgress - before.raftProgress });
  }
  for (const member of after.crew) {
    const prev = before.crew.find((m) => m.id === member.id);
    if (!prev) continue;
    if (member.san !== prev.san) {
      deltas.push({ label: `${charName(member.id)} SAN`, value: member.san - prev.san });
    }
    if (member.hp !== prev.hp) {
      deltas.push({ label: `${charName(member.id)} 生命`, value: member.hp - prev.hp });
    }
  }
  return deltas;
}

const TEAM_FLAGS: Array<[keyof GameState, string]> = [
  ['shelter', '有棚屋'],
  ['signalStable', '装置已加固'],
  ['raftReinforced', '木筏已加固'],
  ['signalDamaged', '装置受损'],
  ['raftDamaged', '木筏受损'],
];

export function statusChanges(before: GameState, after: GameState): Array<{ label: string; on: boolean }> {
  const out: Array<{ label: string; on: boolean }> = [];
  for (const [key, label] of TEAM_FLAGS) {
    const b = Boolean(before[key]);
    const a = Boolean(after[key]);
    if (a !== b) out.push({ label, on: a });
  }
  for (const member of after.crew) {
    const prev = before.crew.find((m) => m.id === member.id);
    if (!prev) continue;
    (Object.keys(STATUS_LABELS) as StatusKey[]).forEach((key) => {
      const had = Boolean(prev.statuses[key]);
      const now = Boolean(member.statuses[key]);
      if (now && !had) out.push({ label: `${charName(member.id)}·${STATUS_LABELS[key]}`, on: true });
      else if (had && !now) out.push({ label: `${charName(member.id)}·${STATUS_LABELS[key]}`, on: false });
    });
    if (prev.alive && !member.alive) out.push({ label: `${charName(member.id)} 阵亡`, on: false });
  }
  return out;
}

export function crewSnapshot(state: GameState): CrewSnapshot[] {
  return state.crew.map((member) => ({
    id: member.id,
    name: charName(member.id),
    san: member.san,
    mental: mentalOf(member),
    hp: member.hp,
    alive: member.alive,
    // 快照里的 ★ 表示「当前谁在带队」，队长阵亡后落到继任者身上
    captain: member.id === captainOf(state).id,
    statuses: (Object.keys(STATUS_LABELS) as StatusKey[])
      .filter((key) => member.statuses[key])
      .map((key) => STATUS_LABELS[key]),
  }));
}

export function appendLog(state: GameState, entry: LogEntry): void {
  state.log = [...state.log, entry].slice(-SCORE.maxLog);
}
