/**
 * 效果解释器：把 scenario.json 里声明的原子效果落到状态上。
 * 与桌面版 `game/effects.py` 同一套语义，保证两边同一份剧本跑出同一个结果。
 */

import type { Rng } from './rng';
import { charName, minusKey, type MemberId } from './data/roster';
import {
  addStatus,
  aliveMembers,
  captainOf,
  changeSan,
  changeSanAll,
  clamp,
  cureStatus,
  gainFood,
  getMember,
  heal,
  hurt,
  type GameState,
  type StatusKey,
} from './state';
import type { EffectOp } from './data/script';

/** 难度对效果的缩放（normal 全为 1，行为完全不变） */
export interface EffectTuning {
  /** 伤害倍率 */
  hurt: number;
  /** 负面 SAN 倍率（正值不放大） */
  san: number;
}

export const NO_TUNING: EffectTuning = { hurt: 1, san: 1 };

export class EffectCtx {
  state: GameState;
  assigned: MemberId[];
  rng: Rng;
  route: string | null;
  tuning: EffectTuning;
  /** 【巧手】生效时，建造类行动每份木材/藤蔓消耗少 1 */
  materialDiscount: number;

  constructor(
    state: GameState,
    assigned: MemberId[],
    rng: Rng,
    route: string | null = null,
    tuning: EffectTuning = NO_TUNING,
    materialDiscount = 0,
  ) {
    this.state = state;
    this.assigned = assigned.filter((id) => getMember(state, id)?.alive);
    this.rng = rng;
    this.route = route;
    this.tuning = tuning;
    this.materialDiscount = materialDiscount;
  }
}

function scaleSan(value: number, tuning: EffectTuning): number {
  if (value >= 0 || tuning.san === 1) return value;
  return -Math.max(1, Math.round(-value * tuning.san));
}

function scaleHurt(value: number, tuning: EffectTuning): number {
  if (value <= 0 || tuning.hurt === 1) return value;
  return Math.max(1, Math.round(value * tuning.hurt));
}

function pick(ctx: EffectCtx, who = 'assigned0'): MemberId | null {
  const state = ctx.state;
  const target = (who || 'assigned0').trim();
  if (target === 'assigned0' || target === 'assigned_0') return ctx.assigned[0] ?? null;
  if (target === 'assigned1' || target === 'assigned_1') return ctx.assigned[1] ?? ctx.assigned[0] ?? null;
  if (target === 'captain') return captainOf(state).id;
  if (target === 'weakest') {
    const alive = aliveMembers(state);
    if (!alive.length) return null;
    return alive.reduce((a, b) => (a.hp <= b.hp ? a : b)).id;
  }
  if (target === 'random' || target === 'any') {
    const alive = aliveMembers(state);
    return alive.length ? ctx.rng.pick(alive).id : null;
  }
  if (target === 'all' || target === '*') return null;
  return getMember(state, target as MemberId) ? (target as MemberId) : null;
}

function targets(ctx: EffectCtx, who = 'assigned0'): MemberId[] {
  if (who === 'assigned' || who === 'assigned_all') return [...ctx.assigned];
  if (who === 'all' || who === '*') return aliveMembers(ctx.state).map((m) => m.id);
  const single = pick(ctx, who);
  return single ? [single] : [];
}

/**
 * 剧本源是 Python 风格（snake_case），而 GameState 是 TS 风格（camelCase）。
 * 早期这里直接 `key in state`，导致 signal_stable / raft_reinforced /
 * signal_damaged / raft_damaged 全部被静默丢弃 —— 主线进度够了却永远拿不到好结局。
 */
const FLAG_FIELD: Record<string, string> = {
  shelter: 'shelter',
  signal_stable: 'signalStable',
  raft_reinforced: 'raftReinforced',
  signal_damaged: 'signalDamaged',
  raft_damaged: 'raftDamaged',
  stay_forever: 'stayForever',
};

function applyFlag(state: GameState, key: string, value: unknown): void {
  const field = FLAG_FIELD[key] ?? key;
  if (field in state) (state as unknown as Record<string, boolean>)[field] = Boolean(value);
}

/**
 * 负面体质的「概率翻倍」：体弱 → 生病判定；贪凉 → 中暑判定。
 * 这两条以前只写在角色页上，引擎里根本没判过，玩家却会拿它当决策依据。
 * 只放大「带概率的状态判定」，确定性扣血 / 直接加状态不受影响，所以不会平白多死人。
 */
function statusRiskBoost(
  state: GameState,
  subEffects: EffectOp[] | undefined,
): { factor: number; note: string | null } {
  let factor = 1;
  let note: string | null = null;
  for (const sub of subEffects ?? []) {
    const add = sub?.status?.add;
    if (!add) continue;
    if (add === 'sick') {
      const frail = aliveMembers(state).find((member) => minusKey(member.id) === 'frail');
      if (frail) {
        factor = Math.max(factor, 2);
        note = `【体弱】${charName(frail.id)} 一受凉就撑不住（生病判定翻倍）`;
      }
    }
    if (add === 'heatstroke') {
      const chill = aliveMembers(state).find((member) => minusKey(member.id) === 'chill');
      if (chill) {
        factor = Math.max(factor, 2);
        note = `【贪凉】${charName(chill.id)} 被太阳晒得发晕（中暑判定翻倍）`;
      }
    }
  }
  return { factor, note };
}

export interface EffectResult {
  notes: string[];
  forcedEnding: string | null;
}

export function applyEffects(state: GameState, effects: EffectOp[] | undefined, ctx: EffectCtx): EffectResult {
  const notes: string[] = [];
  let forcedEnding: string | null = null;

  for (const effect of effects ?? []) {
    if (!effect) continue;

    if (effect.add) {
      for (const [key, rawValue] of Object.entries(effect.add)) {
        const value = Math.round(Number(rawValue) || 0);
        if (key === 'food' && value > 0) {
          gainFood(state, value);
        } else if (key === 'wood' || key === 'vine' || key === 'mirror') {
          // 【巧手】只对建造消耗生效：每笔木材/藤蔓少扣 1（至少扣到 0）
          let delta = value;
          if (delta < 0 && ctx.materialDiscount && (key === 'wood' || key === 'vine')) {
            delta = Math.min(0, delta + ctx.materialDiscount);
          }
          state.inventory[key] += delta;
        } else if (key in state) {
          (state as unknown as Record<string, number>)[key] = ((state as unknown as Record<string, number>)[key] ?? 0) + value;
        }
      }
    }

    // 旧数据包写的是 morale / morale_one，和新键完全等效
    const sanChange = effect.san ?? effect.morale;
    if (sanChange !== undefined) changeSanAll(state, scaleSan(sanChange, ctx.tuning));

    const sanOne = effect.san_one ?? effect.morale_one;
    if (sanOne) {
      for (const id of targets(ctx, sanOne.who ?? 'assigned0')) {
        changeSan(state, id, scaleSan(Number(sanOne.value ?? 0), ctx.tuning));
      }
    }

    if (effect.hurt) {
      const payload = effect.hurt;
      for (const id of targets(ctx, payload.who ?? 'assigned0')) {
        hurt(state, id, scaleHurt(Number(payload.amount ?? 1), ctx.tuning), payload.reason ?? '');
      }
    }

    if (effect.heal) {
      const payload = effect.heal;
      for (const id of targets(ctx, payload.who ?? 'assigned0')) {
        heal(state, id, Number(payload.amount ?? 1));
      }
    }

    if (effect.status) {
      const payload = effect.status;
      for (const id of targets(ctx, payload.who ?? 'assigned0')) {
        if (payload.add) addStatus(state, id, payload.add as StatusKey);
      }
    }

    if (effect.cure) {
      const payload = effect.cure;
      for (const id of targets(ctx, payload.who ?? 'assigned0')) {
        if (payload.remove) cureStatus(state, id, payload.remove as StatusKey);
      }
    }

    if (effect.progress) {
      const route = effect.progress.route ?? ctx.route ?? state.route;
      const value = Math.round(Number(effect.progress.value ?? 1));
      if (route === 'signal') state.signalProgress += value;
      else if (route === 'raft') state.raftProgress += value;
    }

    if (effect.flag) {
      for (const [key, value] of Object.entries(effect.flag)) {
        applyFlag(state, key, value);
      }
    }

    if (effect.chance) {
      const boost = statusRiskBoost(state, effect.chance.effects);
      const p = Math.min(1, Number(effect.chance.p ?? 0.5) * boost.factor);
      if (ctx.rng.chance(p)) {
        if (boost.note) notes.push(boost.note);
        const sub = applyEffects(state, effect.chance.effects, ctx);
        notes.push(...sub.notes);
        forcedEnding = forcedEnding ?? sub.forcedEnding;
      }
    }

    if (effect.note && !notes.includes(effect.note)) notes.push(effect.note);

    if (effect.ending) forcedEnding = effect.ending;

    if (effect.treat_all) notes.push(...treatAll(state, ctx, false));
    if (effect.treat_worst) notes.push(...treatAll(state, ctx, true));
  }

  clamp(state);
  return { notes, forcedEnding };
}

function treatAll(state: GameState, ctx: EffectCtx, worstOnly: boolean): string[] {
  const notes: string[] = [];
  let wounded = aliveMembers(state).filter((m) => Object.keys(m.statuses).length > 0);
  if (!wounded.length) {
    notes.push('没有需要处理的伤口');
    return notes;
  }
  if (worstOnly) {
    wounded = [...wounded]
      .sort((a, b) => Object.keys(b.statuses).length - Object.keys(a.statuses).length || a.hp - b.hp)
      .slice(0, 1);
  }
  for (const member of wounded) {
    if (state.bandage > 0) {
      state.bandage -= 1;
      if (member.statuses.injury) {
        cureStatus(state, member.id, 'injury');
        heal(state, member.id, 2);
        notes.push(`${charName(member.id)} 的伤口重新包扎了（绷带 -1，生命 +2）`);
      }
      if (member.statuses.poisoned) {
        cureStatus(state, member.id, 'poisoned');
        notes.push(`${charName(member.id)} 的毒被压下去了`);
      }
      if (member.statuses.fever) {
        cureStatus(state, member.id, 'fever');
        notes.push(`${charName(member.id)} 的烧退了`);
      }
    } else {
      notes.push(`${charName(member.id)} 没有绷带可用，只能忍着`);
    }
  }
  return notes;
}
