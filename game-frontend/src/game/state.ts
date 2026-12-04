/**
 * GameState 类型与不可变工具。
 * 所有数值上限、初始值都只在这里定义，data/*.ts 与 engine.ts 都从这里取，避免数值散落。
 * 队员被动也在这里生效（食物 / 士气 / 受伤三条路径），剧本里所有加减自动带上加成。
 */

import {
  abilityOf,
  abilityOwner,
  hasAbility,
  memberName,
  type AbilityKey,
  type MemberId,
} from './data/roster';

export type Phase = 'day' | 'night' | 'ending';
export type Route = 'signal' | 'raft' | null;
export type Tone = 'good' | 'bad' | 'neutral' | 'grim';
/** 一次选择的结论：成了 / 有得有失 / 没成 / 致命 */
export type Verdict = 'success' | 'mixed' | 'fail' | 'fatal' | 'neutral';

export type EndingId =
  | 'rescue'
  | 'raft_escape'
  | 'dehydration'
  | 'starvation'
  | 'injury_death'
  | 'split'
  | 'signal_lost'
  | 'raft_lost';

export interface GameFlags {
  /** Day6 选择推迟出发，要在风暴里下水 */
  highRiskSail: boolean;
  /** 木筏完成加固 */
  raftReinforced: boolean;
  /** 喝生水后的腹泻风险 */
  diarrhea: boolean;
  /** 装置压过石头、被加固 */
  signalStable: boolean;
  /** 厚壳已经用掉那一次保命 */
  toughUsed: boolean;
  /** 高烧：每晚掉血，直到被处理 */
  fever: boolean;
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
  version: 2;
  day: number;
  phase: Phase;
  route: Route;
  /** 两名队员（主角奶娃不占位） */
  members: MemberId[];
  food: number;
  water: number;
  stamina: number;
  bandage: number;
  morale: number;
  hp: number;
  inventory: Inventory;
  injury: boolean;
  shelter: boolean;
  signalProgress: number;
  raftProgress: number;
  flags: GameFlags;
  seed: number;
  rngCalls: number;
  log: LogEntry[];
  endingId: EndingId | null;
  /** 本次结算触发的被动提示，引擎收走后清空 */
  procs: string[];
}

export const TOTAL_DAYS = 7;

export const CAPS = {
  food: 24,
  water: 24,
  stamina: 18,
  bandage: 10,
  morale: 100,
  hp: 10,
  wood: 24,
  vine: 24,
  mirror: 3,
} as const;

export const INITIAL = {
  day: 1,
  food: 8,
  water: 9,
  stamina: 12,
  bandage: 2,
  morale: 58,
  hp: 10,
} as const;

export const SCORE = {
  /** 士气跌到此值或以下即分道扬镳 */
  moraleBreak: 10,
  /** 信号进度达到该值 = 装置完整，能打到远海 */
  signalReady: 2,
  /** 木筏进度达到该值 = 能下水 */
  raftReady: 2,
  /** 三层全铺 = 不用加固也能扛风暴 */
  raftFull: 3,
  /** 每晚固定消耗 */
  nightFood: 1,
  nightWater: 1,
  /** 每晚固定恢复体力 */
  nightRest: 4,
  maxLog: 60,
} as const;

export function createInitialState(seed: number, members: MemberId[] = ['naifen', 'nacha']): GameState {
  return {
    version: 2,
    day: INITIAL.day,
    phase: 'day',
    route: null,
    members: [...members],
    food: INITIAL.food,
    water: INITIAL.water,
    stamina: INITIAL.stamina,
    bandage: INITIAL.bandage,
    morale: INITIAL.morale,
    hp: INITIAL.hp,
    inventory: { wood: 0, vine: 0, mirror: 0 },
    injury: false,
    shelter: false,
    signalProgress: 0,
    raftProgress: 0,
    flags: {
      highRiskSail: false,
      raftReinforced: false,
      diarrhea: false,
      signalStable: false,
      toughUsed: false,
      fever: false,
    },
    seed,
    rngCalls: 0,
    log: [],
    endingId: null,
    procs: [],
  };
}

/** 深拷贝，引擎内部在副本上结算，对外始终返回新对象 */
export function clone(state: GameState): GameState {
  return {
    ...state,
    members: [...state.members],
    inventory: { ...state.inventory },
    flags: { ...state.flags },
    log: state.log.map((entry) => ({ ...entry })),
    procs: [...state.procs],
  };
}

function clampNumber(value: number, max: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}

/** 所有资源统一夹取到 [0, 上限] */
export function clamp(state: GameState): GameState {
  state.food = clampNumber(state.food, CAPS.food);
  state.water = clampNumber(state.water, CAPS.water);
  state.stamina = clampNumber(state.stamina, CAPS.stamina);
  state.bandage = clampNumber(state.bandage, CAPS.bandage);
  state.morale = clampNumber(state.morale, CAPS.morale);
  state.hp = clampNumber(state.hp, CAPS.hp);
  state.inventory.wood = clampNumber(state.inventory.wood, CAPS.wood);
  state.inventory.vine = clampNumber(state.inventory.vine, CAPS.vine);
  state.inventory.mirror = clampNumber(state.inventory.mirror, CAPS.mirror);
  state.signalProgress = clampNumber(state.signalProgress, 3);
  state.raftProgress = clampNumber(state.raftProgress, 3);
  return state;
}

/* -------------------------------- 能力 -------------------------------- */

export function stateHasAbility(state: GameState, key: AbilityKey): boolean {
  return hasAbility(state.members, key);
}

function proc(state: GameState, line: string): void {
  state.procs.push(line);
}

/** 【嗅探】获取食物 +1，并把这份加成单独写进提示 */
export function gainFood(state: GameState, amount: number): void {
  if (amount > 0 && stateHasAbility(state, 'forager')) {
    const owner = abilityOwner(state.members, 'forager');
    state.food += 1;
    proc(state, `【嗅探】${memberName(owner!)} 循着味儿多刨出一份（食物 +1）`);
  }
  state.food += amount;
}

/** 【厚壳】士气损失压掉 40% */
export function loseMorale(state: GameState, amount: number): void {
  if (amount <= 0) return;
  if (!stateHasAbility(state, 'tough')) {
    state.morale -= amount;
    return;
  }
  const loss = Math.round(amount * 0.6);
  const saved = amount - loss;
  if (saved > 0) {
    const owner = abilityOwner(state.members, 'tough');
    proc(state, `【厚壳】${memberName(owner!)} 把话头接了过去，士气少掉 ${saved}`);
  }
  state.morale -= loss;
}

/**
 * 受伤：有绷带优先消耗绷带；没有则进入受伤状态并掉血。
 * 【急救】包扎不耗绷带；没有绷带时掉血从 2 降到 1。
 */
export function inflictInjury(state: GameState): string[] {
  const medic = stateHasAbility(state, 'medic');
  const owner = abilityOwner(state.members, 'medic');
  if (state.bandage > 0) {
    if (!medic) {
      state.bandage -= 1;
      const line = '用掉 1 卷绷带处理了伤口';
      proc(state, line);
      return [line];
    }
    const line = `【急救】${memberName(owner!)} 捏住伤口止了血，绷带一卷没动`;
    proc(state, line);
    return [line];
  }
  state.injury = true;
  if (medic) {
    state.hp -= 1;
    const line = '没有绷带，【急救】做了简易压迫（生命 -1）';
    proc(state, line);
    return [line];
  }
  state.hp -= 2;
  const line = '没有绷带，伤口开始恶化（生命 -2）';
  proc(state, line);
  return [line];
}

/** 处理已有伤势。【急救】不消耗绷带。 */
export function treatInjury(state: GameState): string[] {
  const lines: string[] = [];
  if (state.flags.fever) {
    const medic = stateHasAbility(state, 'medic');
    if (state.bandage > 0 || medic) {
      if (state.bandage > 0 && !medic) state.bandage -= 1;
      state.flags.fever = false;
      lines.push('用湿布压了一整夜，高烧终于退了');
    } else {
      lines.push('没有绷带也没有干净布，高烧只能硬扛');
    }
  }
  if (!state.injury) return lines;

  const medic = stateHasAbility(state, 'medic');
  if (state.bandage <= 0 && !medic) {
    lines.push('没有绷带，伤势只能暂时忍着');
    return lines;
  }
  if (!medic) {
    state.bandage -= 1;
    lines.push('重新包扎了伤口（绷带 -1，生命 +2）');
  } else {
    const owner = abilityOwner(state.members, 'medic');
    lines.push(`【急救】${memberName(owner!)} 重新清了伤口（生命 +2，不耗绷带）`);
  }
  state.injury = false;
  state.hp = Math.min(CAPS.hp, state.hp + 2);
  return lines;
}

/** 【厚壳】生命首次归零时保留 1 点，一局一次 */
export function applyToughSave(state: GameState): string | null {
  if (state.hp > 0 || state.flags.toughUsed || !stateHasAbility(state, 'tough')) return null;
  state.flags.toughUsed = true;
  state.hp = 1;
  const owner = abilityOwner(state.members, 'tough');
  const line = `【厚壳】${memberName(owner!)} 硬生生替你挡下了那一下，只剩最后一口气（生命 1）`;
  proc(state, line);
  return line;
}

/* -------------------------------- 差值 -------------------------------- */

const DELTA_KEYS: Array<{ key: keyof GameState; label: string }> = [
  { key: 'food', label: '食物' },
  { key: 'water', label: '淡水' },
  { key: 'stamina', label: '体力' },
  { key: 'bandage', label: '绷带' },
  { key: 'morale', label: '士气' },
  { key: 'hp', label: '生命值' },
];

/** 结算前后自动对比，生成展示用的资源增减列表 */
export function diffDeltas(before: GameState, after: GameState): Delta[] {
  const deltas: Delta[] = [];
  for (const item of DELTA_KEYS) {
    const a = before[item.key] as number;
    const b = after[item.key] as number;
    if (a !== b) deltas.push({ label: item.label, value: b - a });
  }
  const pairs: Array<[keyof Inventory, string]> = [
    ['wood', '木材'],
    ['vine', '藤蔓'],
    ['mirror', '镜面'],
  ];
  for (const [key, label] of pairs) {
    if (before.inventory[key] !== after.inventory[key]) {
      deltas.push({ label, value: after.inventory[key] - before.inventory[key] });
    }
  }
  if (before.signalProgress !== after.signalProgress) {
    deltas.push({ label: '信号进度', value: after.signalProgress - before.signalProgress });
  }
  if (before.raftProgress !== after.raftProgress) {
    deltas.push({ label: '木筏进度', value: after.raftProgress - before.raftProgress });
  }
  return deltas;
}

const STATUS_LABELS: Array<[keyof GameFlags | 'injury' | 'shelter', string]> = [
  ['injury', '受伤'],
  ['fever', '高烧'],
  ['shelter', '有棚屋'],
  ['signalStable', '装置已加固'],
  ['raftReinforced', '木筏已加固'],
];

/** 状态位的开/关，用于结果条上显示「受伤」「装置已加固」这类变化 */
export function statusChanges(before: GameState, after: GameState): Array<{ label: string; on: boolean }> {
  const read = (state: GameState, key: string): boolean =>
    key === 'injury' || key === 'shelter'
      ? Boolean(state[key as 'injury' | 'shelter'])
      : Boolean(state.flags[key as keyof GameFlags]);
  const out: Array<{ label: string; on: boolean }> = [];
  for (const [key, label] of STATUS_LABELS) {
    const b = read(before, key);
    const a = read(after, key);
    if (a && !b) out.push({ label, on: true });
    else if (b && !a) out.push({ label, on: false });
  }
  return out;
}

export function appendLog(state: GameState, entry: LogEntry): void {
  state.log = [...state.log, entry].slice(-SCORE.maxLog);
}

export { abilityOf };
export type { AbilityKey, MemberId };
