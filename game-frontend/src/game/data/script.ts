/**
 * 剧本类型与加载：唯一数据源是 `game/scenario.py`，
 * 由 `tools/build_scenario.py` 导出成 scenario.json，本文件只做类型化。
 */

import raw from './scenario.json';
import type { Verdict } from '../state';

export interface EffectOp {
  add?: Record<string, number>;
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
  ok: ActionBranch;
  bad?: ActionBranch;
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
  tier: 'good' | 'regret' | 'bad';
  body: string;
}

export interface OptionDef {
  id: string;
  title: string;
  subtitle: string;
  detail: string;
}

interface Scenario {
  version: number;
  totalDays: number;
  routeLockDay: number;
  days: DayDef[];
  actions: ActionDef[];
  events: EventDef[];
  endings: Record<string, EndingDef>;
  watchOptions: OptionDef[];
  rationOptions: OptionDef[];
}

const scenario = raw as unknown as Scenario;

export const SCENARIO = scenario;
export const DAYS = scenario.days;
export const ACTIONS = scenario.actions;
export const EVENTS = scenario.events;
export const ENDINGS = scenario.endings;
export const WATCH_OPTIONS = scenario.watchOptions;
export const RATION_OPTIONS = scenario.rationOptions;
export const TOTAL_DAYS = scenario.totalDays;
export const ROUTE_LOCK_DAY = scenario.routeLockDay;

export const ACTION_BY_ID: Record<string, ActionDef> = ACTIONS.reduce((acc, action) => {
  acc[action.id] = action;
  return acc;
}, {} as Record<string, ActionDef>);
