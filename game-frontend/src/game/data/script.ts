/**
 * 剧本类型与加载：唯一数据源是 `game/scenario.py`，
 * 由 `tools/build_scenario.py` 导出成 scenario.json，本文件只做类型化。
 */

import raw from './scenario.json';
import type { Verdict } from '../state';

export interface EffectOp {
  add?: Record<string, number>;
  san?: number;
  san_one?: { who?: string; value?: number; why?: string };
  /** 旧剧本键名：改名前的存档 / 外部数据包仍可能带来，解释器会等效处理 */
  morale?: number;
  morale_one?: { who?: string; value?: number; why?: string };
  hurt?: { who?: string; amount?: number; reason?: string };
  heal?: { who?: string; amount?: number };
  status?: { who?: string; add?: string };
  cure?: { who?: string; remove?: string };
  progress?: { route?: string; value?: number };
  flag?: Record<string, boolean>;
  chance?: { p?: number; effects?: EffectOp[] };
  note?: string;
  ending?: string;
  treat_all?: boolean;
  treat_worst?: boolean;
}

export interface ActionBranch {
  verdict: Verdict;
  headline: string;
  text: string[];
  effects: EffectOp[];
  illust?: string;
}

export interface ActionDef {
  id: string;
  title: string;
  subtitle?: string;
  stamina: number;
  skill?: string;
  illust?: string;
  chance?: number;
  lock?: Record<string, number>;
  lockText?: string;
  workers?: number;
  /** 最少几个人才能开工（默认 = workers）；用于「两个人最稳、一个人也能勉强」的卡 */
  minWorkers?: number;
  /** 人数不足（只有 1 人）时的成功率惩罚 */
  soloPenalty?: number;
  ok: ActionBranch;
  bad?: ActionBranch;
  /** v4 随机池元数据（老卡没有，由 actionPool 表补齐） */
  tag?: string;
  weight?: number;
  poolMin?: number;
  poolMax?: number;
}

export interface DayDef {
  day: number;
  title: string;
  subtitle: string;
  intro: string;
  actions?: string[];
  routeIntro?: Record<string, string>;
  routeActions?: Record<string, string[]>;
}

export interface EventDef {
  id: string;
  title: string;
  weight: number;
  illust: string;
  minDay: number;
  maxDay: number;
  night?: boolean;
  text: string;
  effects: EffectOp[];
  tone: string;
  verdict: string;
  headline: string;
}

export interface EndingDef {
  title: string;
  subtitle: string;
  illust: string;
  tier: 'good' | 'regret' | 'bad' | 'secret';
  body: string;
  /** 结局收录卡片用的一句话简介 */
  desc?: string;
  /** 隐藏结局：未解锁时连名字都不显示 */
  secret?: boolean;
}

export interface OptionDef {
  id: string;
  title: string;
  subtitle: string;
  detail: string;
}

/** 难度声明：数值由引擎读取，剧本只负责声明 */
export interface DifficultyDef {
  id: 'easy' | 'normal' | 'hard';
  label: string;
  subtitle: string;
  detail: string;
  initialBonus: Record<string, number>;
  successBonus: number;
  dayEventChance: number;
  badEventWeight: number;
  hurtScale: number;
  sanScale: number;
}

/** 随机行动池里的一条：id + 分类 + 权重 + 出现天数窗口 */
export interface PoolEntry {
  id: string;
  tag: string;
  weight: number;
  minDay: number;
  maxDay: number;
  secret: boolean;
}

export interface PoolConfig {
  generalPerDay: number;
  generalPerFinalDay: number;
  guaranteeTags: string[];
  stayFromDay: number;
  /** 满足全部前置条件后，每天偶遇「？？？」的概率 */
  stayChance: number;
  /** 想「留下」的最低团队SAN */
  stayMinSan: number;
  /** 想「留下」的最低食物 / 淡水存量 */
  stayMinFood: number;
  stayMinWater: number;
  /** 主线至少推进到这一步，才谈得上「走得掉但选择不走」 */
  stayMinProgress: number;
}

interface Scenario {
  version: number;
  contentVersion?: number;
  totalDays: number;
  routeLockDay: number;
  days: DayDef[];
  actions: ActionDef[];
  events: EventDef[];
  endings: Record<string, EndingDef>;
  endingOrder?: string[];
  watchOptions: OptionDef[];
  rationOptions: OptionDef[];
  difficulties?: DifficultyDef[];
  actionPool?: PoolEntry[];
  actionPoolConfig?: PoolConfig;
  /** 末期加压：Day 9 起坏事件权重上调 */
  lateGame?: { fromDay: number; nightBadWeight: number; dayBadWeight: number; nightFoodExtra?: number };
  dayEventIds?: string[];
  nightEventIds?: string[];
}

const scenario = raw as unknown as Scenario;

export const SCENARIO = scenario;
export const DAYS = scenario.days;
export const ACTIONS = scenario.actions;
export const EVENTS = scenario.events;
export const ENDINGS = scenario.endings;
export const ENDING_ORDER = scenario.endingOrder ?? Object.keys(scenario.endings);
export const WATCH_OPTIONS = scenario.watchOptions;
export const RATION_OPTIONS = scenario.rationOptions;
export const TOTAL_DAYS = scenario.totalDays;
export const ROUTE_LOCK_DAY = scenario.routeLockDay;
export const DIFFICULTIES = scenario.difficulties ?? [];
export const ACTION_POOL = scenario.actionPool ?? [];
export const LATE_GAME = scenario.lateGame ?? { fromDay: 9, nightBadWeight: 1.5, dayBadWeight: 1.3, nightFoodExtra: 1 };
export const ACTION_POOL_CONFIG = scenario.actionPoolConfig ?? {
  generalPerDay: 4,
  generalPerFinalDay: 3,
  guaranteeTags: ['water', 'food'],
  stayFromDay: 10,
  stayChance: 0.12,
  stayMinSan: 64,
  stayMinFood: 6,
  stayMinWater: 6,
  stayMinProgress: 1,
};
export const DAY_EVENTS = EVENTS.filter((event) => !event.night);
export const NIGHT_EVENTS = EVENTS.filter((event) => Boolean(event.night));

export const ACTION_BY_ID: Record<string, ActionDef> = ACTIONS.reduce((acc, action) => {
  acc[action.id] = action;
  return acc;
}, {} as Record<string, ActionDef>);
