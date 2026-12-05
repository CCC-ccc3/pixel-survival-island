/**
 * 效果解释器：把 scenario.json 里声明的原子效果落到状态上。
 * 与桌面版 `game/effects.py` 同一套语义，保证两边同一份剧本跑出同一个结果。
 */

import type { Rng } from './rng';
import { charName, type MemberId } from './data/roster';
import {
  addStatus,
  aliveMembers,
  captainOf,
  changeMorale,
  changeMoraleAll,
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
  /** 负面士气倍率（正值不放大） */
  morale: number;
}

export const NO_TUNING: EffectTuning = { hurt: 1, morale: 1 };

export class EffectCtx {
  state: GameState;
  assigned: MemberId[];
  rng: Rng;
  route: string | null;
  tuning: EffectTuning;

  constructor(
    state: GameState,
    assigned: MemberId[],
    rng: Rng,
    route: string | null = null,
    tuning: EffectTuning = NO_TUNING,
  ) {
    this.state = state;
    this.assigned = assigned.filter((id) => getMember(state, id)?.alive);
    this.rng = rng;
    this.route = route;
    this.tuning = tuning;
  }
}

function scaleMorale(value: number, tuning: EffectTuning): number {
  if (value >= 0 || tuning.morale === 1) return value;
  return -Math.max(1, Math.round(-value * tuning.morale));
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
          state.inventory[key] += value;
        } else if (key in state) {
          (state as unknown as Record<string, number>)[key] = ((state as unknown as Record<string, number>)[key] ?? 0) + value;
        }
      }
    }

    if (effect.morale !== undefined) changeMoraleAll(state, scaleMorale(effect.morale, ctx.tuning));

    if (effect.morale_one) {
      const payload = effect.morale_one;
      for (const id of targets(ctx, payload.who ?? 'assigned0')) {
        changeMorale(state, id, scaleMorale(Number(payload.value ?? 0), ctx.tuning));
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
      const p = Number(effect.chance.p ?? 0.5);
      if (ctx.rng.chance(p)) {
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
