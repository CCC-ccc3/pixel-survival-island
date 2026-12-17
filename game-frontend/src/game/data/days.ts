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

import { captainOf, hasPlus, teamSan, type GameState, type Route } from '../state';
import { createRng, type Rng } from '../rng';
import { charName, SKILL_LABELS } from './roster';
import {
  ACTION_BY_ID,
  ACTION_POOL,
  ACTION_POOL_CONFIG,
  DAYS,
  RATION_OPTIONS,
  WATCH_OPTIONS,
  type ActionBranch,
  type ActionDef as ScriptAction,
  type DayDef,
  type PoolEntry,
} from './script';

/** id → tag（随机池元数据），供平衡策略与界面标签使用 */
export const POOL_TAG: Record<string, string> = ACTION_POOL.reduce((acc, entry) => {
  acc[entry.id] = entry.tag;
  return acc;
}, {} as Record<string, string>);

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

export const TOTAL_DAYS = DAYS.length ? DAYS[DAYS.length - 1].day : 10;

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
  /** 只有 1 个人时的成功率惩罚（0 表示不罚） */
  soloPenalty: number;
  costText: string;
  /** 随机池分类标签（water/food/material/care/risk/build/stay） */
  tag: string;
}

/** 分类标签的中文名，界面上给随机卡加一枚小徽章 */
export const TAG_LABEL: Record<string, string> = {
  water: '取水',
  food: '食物',
  material: '材料',
  care: '休整',
  risk: '冒险',
  build: '营地',
  stay: '？？？',
  /** 固定保留的剧情主线卡（不进随机池），也给它一枚徽章便于和随机卡区分 */
  story: '主线',
};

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
    minWorkers: Math.max(1, raw.minWorkers ?? workers),
    maxWorkers: Math.max(1, raw.workers ?? 2, raw.minWorkers ?? 1),
    soloPenalty: Math.max(0, raw.soloPenalty ?? 0),
    costText: staminaCost ? `体力 -${staminaCost}` : '无消耗',
    tag: raw.tag || POOL_TAG[raw.id] || 'story',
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

/**
 * v4：每天的行动选项由「大随机池」确定性抽出。
 *
 * - 抽卡用 `createRng(seed ^ day*GOLDEN, 固定盐)`，与 `state.rngCalls` 主随机序列完全隔离：
 *   同一局、同一天无论刷新/存档恢复，抽到的卡永远一致；换一局或换一天则完全不同。
 * - 分层保证：每天至少 1 张产水、1 张产食物的卡，物资链不会因随机而断。
 * - 一张「当天剧情主线卡」固定保留（保证 signalProgress / raftProgress 可推进，好结局仍可达），
 *   其余全部随机 —— 玩家每天看到 5 张卡，其中 4 张每局每天都不一样。
 * - 隐藏结局线索卡 g-stay 从第 8 天起以低概率「偶遇」，不进常规池。
 */
function dayRng(state: GameState): Rng {
  const day = Math.min(state.day, TOTAL_DAYS);
  return createRng((state.seed ^ Math.imul(day, 0x9e3779b9)) >>> 0, 0x51ed270b);
}

/** 当天的剧情主线卡（固定保留，保证主线进度可推进） */
function storyAnchorIds(state: GameState): string[] {
  const meta = DAY_META[Math.min(state.day, TOTAL_DAYS)];
  if (!meta) return [];
  if (meta.actions && meta.actions.length) {
    // Day1/2：连开场锚点也随机抽一张，让这两天同样「每天不同」
    return [meta.actions[dayRng(state).int(meta.actions.length)]];
  }
  const route = state.route ?? 'signal';
  const table = meta.routeActions ?? {};
  const list = table[route] ?? table.signal ?? [];
  // 只保留剧情主线卡（s/r 开头），table 里其余的 p-* 补给卡交给随机池。
  // 每天固定保留 1 张，保证主线进度可按；其他的剧情卡（抢修 / 最后调试）走随机池。
  return list.filter((id) => /^[sr]\d/.test(id)).slice(0, 1);
}

/** 从大池里分层抽出 N 张通用卡（确定性） */
function drawGeneralIds(state: GameState): string[] {
  const cfg = ACTION_POOL_CONFIG;
  const day = Math.min(state.day, TOTAL_DAYS);
  const rng = dayRng(state);
  const isFinal = day >= TOTAL_DAYS;
  const count = isFinal ? cfg.generalPerFinalDay : cfg.generalPerDay;

  const eligible: PoolEntry[] = ACTION_POOL.filter(
    (entry) =>
      entry.minDay <= day &&
      day <= entry.maxDay &&
      !entry.secret &&
      (entry.id !== 'g-stay'),
  );

  const picked: string[] = [];
  const used = new Set<string>();

  // 0) 每日保底一张免费休整卡（p-rest：不耗体力、无门槛），
  //    防止资源见底时所有卡都被锁死，只剩硬撑。
  const freeEntry = eligible.find((entry) => entry.id === 'p-rest');
  if (freeEntry) {
    picked.push(freeEntry.id);
    used.add(freeEntry.id);
  }

  // 1) 每个保证分类各抽 1 张（产水 / 产食物）
  for (const tag of cfg.guaranteeTags) {
    const group = eligible.filter((entry) => entry.tag === tag && !used.has(entry.id));
    if (group.length) {
      const entry = rng.weighted(group);
      picked.push(entry.id);
      used.add(entry.id);
    }
  }

  // 2) 先补到三种分类：否则会抽出「两张食物 + 三张取水」这种一天，
  //    筏子线当天连一块木材都拿不到，主线只能干等（e2e 也按 3 类做断言）
  let guard = 0;
  while (picked.length < count && guard++ < 200) {
    const tags = new Set(picked.map((id) => POOL_TAG[id] ?? 'story'));
    if (tags.size >= 3) break;
    const rest = eligible.filter((entry) => !used.has(entry.id));
    if (!rest.length) break;
    const fresh = rest.filter((entry) => !tags.has(entry.tag));
    const entry = rng.weighted(fresh.length ? fresh : rest);
    picked.push(entry.id);
    used.add(entry.id);
  }

  // 3) 其余名额按权重加权补足（不重复）
  while (picked.length < count && guard++ < 200) {
    const rest = eligible.filter((entry) => !used.has(entry.id));
    if (!rest.length) break;
    const entry = rng.weighted(rest);
    picked.push(entry.id);
    used.add(entry.id);
  }

  // 4) 洗牌：让主线卡与随机卡的排列也随天变化
  for (let i = picked.length - 1; i > 0; i -= 1) {
    const j = rng.int(i + 1);
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }
  return picked;
}

/**
 * 隐藏结局线索卡「？？？」的出现条件。
 *
 * 这张卡只有在「本来走得掉」的局面里才有人动这个念头，所以门槛比结局本身更严：
 *   - 第 8 天起才可能偶遇（前几天连想都不敢想；见 ACTION_POOL_CONFIG.stayFromDay，
 *     与 g-stay 的 minDay 保持一致，别一边写 8 一边写 10）
 *   - 三个人都还活着（少一个就不叫「三个人，够了」）
 *   - 团队SAN ≥ stayMinSan，食物 / 淡水都还有余量（活着且不狼狈）
 *   - 主线已经动工（signalProgress / raftProgress ≥ stayMinProgress）——
 *     手里握着能走的方案，才谈得上「选择不走」
 *   - 满足以上条件后，每天只有 stayChance 的概率偶遇，第 8–10 天最多三次机会
 */
function hiddenStayId(state: GameState): string | null {
  const cfg = ACTION_POOL_CONFIG;
  const day = Math.min(state.day, TOTAL_DAYS);
  if (day < cfg.stayFromDay || state.stayForever) return null;

  const alive = state.crew.filter((member) => member.alive);
  if (alive.length < 3) return null;
  if (teamSan(state) < cfg.stayMinSan) return null;
  if (state.food < cfg.stayMinFood || state.water < cfg.stayMinWater) return null;

  const progress = state.route === 'raft' ? state.raftProgress : state.signalProgress;
  if (progress < cfg.stayMinProgress) return null;

  const rng = dayRng(state);
  // 用几次抽样消耗，避免与常规抽卡共用同一个随机值导致强相关
  rng.next();
  rng.next();
  return rng.chance(cfg.stayChance) ? 'g-stay' : null;
}

export function routeActionIds(state: GameState): string[] {
  const anchor = storyAnchorIds(state);
  const general = drawGeneralIds(state);
  const hidden = hiddenStayId(state);
  const ids = [...anchor, ...general];
  if (hidden && !ids.includes(hidden)) {
    // 插在中间偏后的位置，不抢主线卡的视线
    const at = Math.min(ids.length, 2 + (Math.min(state.day, TOTAL_DAYS) % 3));
    ids.splice(at, 0, hidden);
  }
  // 去重
  return Array.from(new Set(ids));
}

export function getDayActions(state: GameState): Action[] {
  return routeActionIds(state)
    .map((id) => getAction(id))
    .filter((action): action is Action => Boolean(action));
}

/** 【巧手】建造类行动少花 1 份木材 / 藤蔓（至少 0） */
function craftDiscount(state: GameState, action: Action, key: string, need: number): number {
  if (action.skill !== 'build') return need;
  if (key !== 'wood' && key !== 'vine') return need;
  if (!hasPlus(state, 'craft')) return need;
  return Math.max(0, need - 1);
}

/** 材料/资源不够时返回一句「需要 …」，够则返回 null */
export function lockReason(state: GameState, action: Action): string | null {
  const missing: string[] = [];
  for (const [key, need] of Object.entries(action.lock)) {
    const effectiveNeed = craftDiscount(state, action, key, need);
    const have = resourceValue(state, key);
    if (have < effectiveNeed) {
      missing.push(`${RESOURCE_LABELS[key] ?? key} ${Math.max(0, have)}/${effectiveNeed}`);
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
  tag: string;
  tagLabel: string;
  secret: boolean;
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
    tag: action.tag,
    tagLabel: TAG_LABEL[action.tag] ?? '',
    secret: action.id === 'g-stay',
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
  // 队长可能已经阵亡，这里要跟当前领队走（否则第 3 天是一句死人在说话）
  const captain = charName(captainOf(state).id);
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
