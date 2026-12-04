/**
 * GameState 类型与不可变工具。
 * 所有数值上限、初始值都只在这里定义，data/*.ts 与 engine.ts 都从这里取，避免数值散落。
 */

export type Phase = 'day' | 'night' | 'ending';
export type Route = 'signal' | 'raft' | null;
export type Tone = 'good' | 'bad' | 'neutral' | 'grim';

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
  /** Day4-B 选择推迟到 Day5 出海 */
  highRiskSail: boolean;
  /** Day4-B 木筏加固成功 */
  raftReinforced: boolean;
  /** 喝生水后的腹泻风险 */
  diarrhea: boolean;
  /** Day4-A 维护过信号装置，Day5 不会被风暴吹毁 */
  signalStable: boolean;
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
}

export interface GameState {
  version: 1;
  day: number;
  phase: Phase;
  route: Route;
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
}

export const CAPS = {
  food: 20,
  water: 20,
  stamina: 15,
  bandage: 10,
  morale: 100,
  hp: 10,
  wood: 20,
  vine: 20,
  mirror: 3,
} as const;

export const INITIAL = {
  day: 1,
  food: 3,
  water: 2,
  stamina: 10,
  bandage: 2,
  morale: 60,
  hp: 10,
} as const;

export const SCORE = {
  /** 士气跌到此值或以下即分道扬镳 */
  moraleBreak: 10,
  /** 信号进度达到该值视为装置架设完成 */
  signalReady: 1,
  /** 木筏进度达到该值视为接近完工，可在 Day4-A 直接出发 */
  raftReady: 2,
  maxLog: 60,
} as const;

export function createInitialState(seed: number): GameState {
  return {
    version: 1,
    day: INITIAL.day,
    phase: 'day',
    route: null,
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
    },
    seed,
    rngCalls: 0,
    log: [],
    endingId: null,
  };
}

/** 深拷贝，引擎内部在副本上结算，对外始终返回新对象 */
export function clone(state: GameState): GameState {
  return {
    ...state,
    inventory: { ...state.inventory },
    flags: { ...state.flags },
    log: state.log.map((entry) => ({ ...entry })),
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

/**
 * 受伤结算：有绷带优先消耗绷带包扎（injury 保持 false），
 * 没有绷带则进入受伤状态并立刻掉血。
 */
export function inflictInjury(state: GameState): string[] {
  const notes: string[] = [];
  if (state.bandage > 0) {
    state.bandage -= 1;
    notes.push('奶察用掉 1 卷绷带处理了伤口');
    return notes;
  }
  state.injury = true;
  state.hp -= 2;
  notes.push('没有绷带，伤口开始恶化（生命值 -2）');
  return notes;
}

/** 处理已有伤势：需要绷带 */
export function treatInjury(state: GameState): string[] {
  if (!state.injury) return [];
  if (state.bandage <= 0) {
    return ['没有绷带，伤势只能暂时忍着'];
  }
  state.bandage -= 1;
  state.injury = false;
  state.hp = Math.min(CAPS.hp, state.hp + 2);
  return ['奶察重新包扎了伤口（绷带 -1，生命值 +2）'];
}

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
    ['mirror', '镜面碎片'],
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

export function appendLog(state: GameState, entry: LogEntry): void {
  state.log = [...state.log, entry].slice(-SCORE.maxLog);
}
