/**
 * GameState v3：三个人各自有士气、生命、伤病状态。
 *
 * 与桌面版 `game/state.ts`（Python 的 state.py）逐条对应：
 * 士气与生命从「队伍级」下沉到「个人级」，另加疲劳、服从度、状态位。
 * 所有数值加减都走这里的函数，剧本永远不直接改数字。
 */

import {
  CAPTAIN_MORALE_BONUS,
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
  subtitle: '原汁原味的十二天',
  detail: '标准资源、标准概率。',
  initialBonus: {},
  successBonus: 0,
  dayEventChance: 0.55,
  badEventWeight: 1,
  hurtScale: 1,
  nightRation: 1,
  moraleScale: 1,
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
  poisoned: '每晚生命 -2、士气 -3',
  heatstroke: '当晚体力恢复减半，士气 -2',
  sick: '当晚体力恢复 -2，士气 -2，可能传给别人',
  disabled: '不能下重活，每夜士气 -3',
  fever: '每晚生命 -2，需要人守着',
};

export interface CrewMember {
  id: MemberId;
  morale: number;
  hp: number;
  alive: boolean;
  fatigue: number;
  saved: boolean;
  fled: boolean;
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
  morale: number;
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
}

export const TOTAL_DAYS = 12;
export const ROUTE_LOCK_DAY = 3;
export const MORALE_CAP = 100;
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
  food: 18,
  water: 18,
  stamina: 14,
  bandage: 2,
  morale: 62,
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
    morale: INITIAL.morale + (id === captain ? CAPTAIN_MORALE_BONUS : 0),
    hp: INITIAL.hp,
    alive: true,
    fatigue: 0,
    saved: false,
    fled: false,
    statuses: {},
  }));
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
  };
}

export function clone(state: GameState): GameState {
  return {
    ...state,
    crew: state.crew.map((member) => ({ ...member, statuses: { ...member.statuses } })),
    inventory: { ...state.inventory },
    log: state.log.map((entry) => ({ ...entry })),
    procs: [...state.procs],
    lastAssigned: [...state.lastAssigned],
  };
}

/* -------------------------------- 查询 -------------------------------- */

export function crewIds(state: GameState): MemberId[] {
  return state.crew.map((m) => m.id);
}

export function getMember(state: GameState, id: MemberId): CrewMember | undefined {
  return state.crew.find((m) => m.id === id);
}

export function captainOf(state: GameState): CrewMember {
  return getMember(state, state.captain) ?? state.crew[0];
}

export function aliveMembers(state: GameState): CrewMember[] {
  return state.crew.filter((m) => m.alive);
}

export function aliveIds(state: GameState): MemberId[] {
  return aliveMembers(state).map((m) => m.id);
}

export function teamMorale(state: GameState): number {
  const alive = aliveMembers(state);
  if (!alive.length) return 0;
  return Math.round(alive.reduce((sum, m) => sum + m.morale, 0) / alive.length);
}

export function obedience(member: CrewMember): number {
  if (!member.alive) return 0;
  let value = (member.morale - 5) * 1.15 - member.fatigue * 3;
  if (member.statuses.disabled) value -= 8;
  if (member.statuses.sick || member.statuses.poisoned) value -= 5;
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
    member.morale = clampNumber(member.morale, MORALE_CAP);
    member.hp = clampNumber(member.hp, HP_CAP);
    member.fatigue = clampNumber(member.fatigue, 8);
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

/** 改某个人的士气。【厚壳】只在自己掉士气时生效（-40%） */
export function changeMorale(state: GameState, id: MemberId, amount: number): void {
  const member = getMember(state, id);
  if (!member || !member.alive) return;
  let delta = Math.round(amount);
  if (delta < 0 && minusKey(member.id) !== 'tough' && hasPlus(state, 'tough')) {
    const owner = plusOwner(state, 'tough');
    const reduced = Math.round(delta * 0.6);
    const saved = Math.abs(delta - reduced);
    if (saved && owner) proc(state, `【厚壳】${charName(owner)} 顶了上去，${charName(member.id)} 的士气少掉 ${saved}`);
    delta = reduced;
  }
  member.morale += delta;
  member.morale = clampNumber(member.morale, MORALE_CAP);
}

export function changeMoraleAll(state: GameState, amount: number): void {
  for (const member of aliveMembers(state)) changeMorale(state, member.id, amount);
}

export function hurt(state: GameState, id: MemberId, amount: number, reason = ''): string[] {
  const member = getMember(state, id);
  if (!member || !member.alive) return [];
  const damage = Math.max(0, Math.round(amount));
  if (!damage) return [];
  member.hp -= damage;
  if (member.hp < 0) member.hp = 0;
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

/** 【厚壳】自己生命第一次归零时保留 1 点，一局一次 */
export function applyToughSaves(state: GameState): string[] {
  const lines: string[] = [];
  for (const member of state.crew) {
    if (!member.alive || member.hp > 0 || member.saved) continue;
    const owner = minusKey(member.id) === 'tough' ? member.id : plusOwner(state, 'tough');
    if (!owner) continue;
    member.saved = true;
    member.hp = 1;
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
    if (member.morale !== prev.morale) {
      deltas.push({ label: `${charName(member.id)} 士气`, value: member.morale - prev.morale });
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
    morale: member.morale,
    hp: member.hp,
    alive: member.alive,
    captain: member.id === state.captain,
    statuses: (Object.keys(STATUS_LABELS) as StatusKey[])
      .filter((key) => member.statuses[key])
      .map((key) => STATUS_LABELS[key]),
  }));
}

export function appendLog(state: GameState, entry: LogEntry): void {
  state.log = [...state.log, entry].slice(-SCORE.maxLog);
}
