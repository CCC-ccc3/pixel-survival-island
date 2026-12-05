/**
 * 每日过渡文本与行动表。
 *
 * v3.0 起剧本只有一份：`game/scenario.py` → `tools/build_scenario.py` → `scenario.json`。
 * 本文件只做「把声明式数据包成引擎能用的对象」，与桌面版 `game/data.py` 一一对应。
 * 想改剧情、数值、概率，去改 scenario.py，然后重新导出 JSON，两边同时生效。
 *
 * 行动卡只声明「需要什么本事、什么条件、成了/没成会发生什么」，
 * 具体派谁去、成功率多少，由 engine 结合角色能力算。
 */

import type { GameState, Route } from '../state';
import { charName, SKILL_LABELS } from './roster';
import {
  ACTION_BY_ID,
  DAYS,
  RATION_OPTIONS,
  WATCH_OPTIONS,
  type ActionBranch,
  type ActionDef as ScriptAction,
  type DayDef,
} from './script';

export const ROUTE_LABEL: Record<Exclude<Route, null>, string> = {
  signal: '求救信号线',
  raft: '自制木筏线',
};

/** 结论等级 → 界面文案 */
export const VERDICT_LABEL: Record<string, string> = {
  success: '成了',
  mixed: '有得有失',
  fail: '没成',
  fatal: '致命',
  neutral: '中性',
};

export const RESOURCE_LABELS: Record<string, string> = {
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

export const DAY_META: Record<number, DayDef> = DAYS.reduce((acc, day) => {
  acc[day.day] = day;
  return acc;
}, {} as Record<number, DayDef>);

export const TOTAL_DAYS = DAYS.length ? DAYS[DAYS.length - 1].day : 12;

export interface Action {
  id: string;
  title: string;
  subtitle: string;
  staminaCost: number;
  /** 需要的本事，取 SKILL_LABELS 的 key */
  skill: string;
  skillLabel: string;
  illust: string;
  /** 基础成功率，还要按派遣的人加减 */
  chance: number;
  ok: ActionBranch;
  bad: ActionBranch;
  lock: Record<string, number>;
  lockText: string;
  minWorkers: number;
  maxWorkers: number;
  costText: string;
}

const CACHE = new Map<string, Action>();

function toAction(raw: ScriptAction): Action {
  const cached = CACHE.get(raw.id);
  if (cached) return cached;
  const staminaCost = Math.max(0, Math.round(raw.stamina ?? 0));
  const workers = raw.workers ?? 1;
  const action: Action = {
    id: raw.id,
    title: raw.title,
    subtitle: raw.subtitle ?? '',
    staminaCost,
    skill: raw.skill ?? '',
    skillLabel: SKILL_LABELS[raw.skill ?? ''] ?? '',
    illust: raw.illust ?? 'arrival',
    chance: raw.chance ?? 1,
    ok: raw.ok,
    bad: raw.bad ?? raw.ok,
    lock: raw.lock ?? {},
    lockText: raw.lockText ?? '',
    minWorkers: Math.max(1, workers),
    maxWorkers: Math.max(1, raw.workers ?? 2),
    costText: staminaCost ? `体力 -${staminaCost}` : '无消耗',
  };
  CACHE.set(raw.id, action);
  return action;
}

export function getAction(actionId: string): Action | null {
  const raw = ACTION_BY_ID[actionId];
  return raw ? toAction(raw) : null;
}

export function allActions(): Action[] {
  return Object.values(ACTION_BY_ID).map(toAction);
}

/** 当天可选的三张牌：Day1-2 用通用表，Day3 起按路线取 */
export function routeActionIds(state: GameState): string[] {
  const meta = DAY_META[Math.min(state.day, TOTAL_DAYS)];
  if (!meta) return [];
  if (meta.actions && meta.actions.length) return [...meta.actions];
  const route = state.route ?? 'signal';
  const table = meta.routeActions ?? {};
  return [...(table[route] ?? table.signal ?? [])];
}

export function getDayActions(state: GameState): Action[] {
  return routeActionIds(state)
    .map((id) => getAction(id))
    .filter((action): action is Action => Boolean(action));
}

/** 材料/资源不够时返回一句「需要 …」，够则返回 null */
export function lockReason(state: GameState, action: Action): string | null {
  const missing: string[] = [];
  for (const [key, need] of Object.entries(action.lock)) {
    const have = resourceValue(state, key);
    if (have < need) {
      missing.push(`${RESOURCE_LABELS[key] ?? key} ${Math.max(0, have)}/${need}`);
    }
  }
  return missing.length ? `需要 ${missing.join('、')}` : null;
}

export function resourceValue(state: GameState, key: string): number {
  if (key === 'wood' || key === 'vine' || key === 'mirror') return state.inventory[key];
  const value = (state as unknown as Record<string, unknown>)[key];
  return typeof value === 'number' ? value : 0;
}

export interface ActionOption {
  id: string;
  title: string;
  subtitle: string;
  costText: string;
  illust: string;
  skill: string;
  skillLabel: string;
  lockedReason: string | null;
}

export function availableActions(state: GameState): ActionOption[] {
  return getDayActions(state).map((action) => ({
    id: action.id,
    title: action.title,
    subtitle: action.subtitle,
    costText: action.costText,
    illust: action.illust,
    skill: action.skill,
    skillLabel: action.skillLabel,
    lockedReason: lockReason(state, action),
  }));
}

export function dayMeta(state: GameState): DayDef | null {
  return DAY_META[Math.min(state.day, TOTAL_DAYS)] ?? null;
}

export function dayIntro(state: GameState): string {
  const meta = dayMeta(state);
  if (!meta) return '';
  const extra = state.route ? meta.routeIntro?.[state.route] : '';
  return extra ? `${meta.intro}\n\n${extra}` : meta.intro;
}

export interface RouteChoice {
  route: Exclude<Route, null>;
  title: string;
  subtitle: string;
  illust: string;
  text: string;
}

/** Day3 的两条主线卡，文案里拼上队长的名字，显得是「他在说话」 */
export function routeChoices(state: GameState): RouteChoice[] {
  const captain = charName(state.captain ?? 'naiwa');
  return [
    {
      route: 'signal',
      title: '爬上高地，发出求救信号',
      subtitle: '赌有船经过',
      illust: 'signal',
      text:
        `${captain} 指向那道崖壁：「爬上去，把能反光的东西架起来。只要有船路过，就有机会。」\n\n` +
        '这条路不消耗体力在砍树上，但要爬高、要镜面、要在风暴里护住它。而且——得有人愿意在雨里抱着架子站半个小时。',
    },
    {
      route: 'raft',
      title: '砍树扎筏，自己划出去',
      subtitle: '赌自己能撑到航线',
      illust: 'raft',
      text:
        `${captain} 看着海：「不等了。砍树、扎筏、自己走。」\n\n` +
        '这条路吃木材和藤蔓，吃体力，还得赌这只筏子扛得住第一道浪。但至少方向是握在自己手里的。',
    },
  ];
}

export function watchOption(id: string) {
  return WATCH_OPTIONS.find((option) => option.id === id) ?? null;
}

export function rationOption(id: string) {
  return RATION_OPTIONS.find((option) => option.id === id) ?? null;
}

export { RATION_OPTIONS, WATCH_OPTIONS };
