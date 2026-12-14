/**
 * 本局实时进度的本地快照。
 * 服务端存档是"用户主动/自动存档"的正式记录；这里只是防止刷新页面丢进度。
 *
 * v4.5 起按槽位分开存（psi.run.1 / .2 / .3），当前槽位记在 psi.slot；
 * 老版本的单一 psi.run 会在第一次读取时搬进 1 号槽。
 */

import { TOTAL_DAYS, type GameState } from '@/game/state';
import type { Scene } from '@/game/engine';
import { CHARACTER_BY_ID } from '@/game/data/characters';
import { getStoredUser } from './auth';

const RUN_KEY = 'psi.run';

/**
 * SAN 改名迁移：旧存档里是 morale，剧情快照里也是 morale。
 * 读档时统一搬到 san；不改动传入对象，校验通过后再写回 localStorage。
 */
function migrateLegacySan(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  const root = { ...(value as Record<string, unknown>) };
  const stateValue = root.state;
  const state =
    stateValue && typeof stateValue === 'object'
      ? { ...(stateValue as Record<string, unknown>) }
      : root;
  if (Array.isArray(state.crew)) {
    state.crew = state.crew.map((raw) => {
      if (!raw || typeof raw !== 'object') return raw;
      const member = { ...(raw as Record<string, unknown>) };
      if (typeof member.san !== 'number' && typeof member.morale === 'number') member.san = member.morale;
      delete member.morale;
      return member;
    });
  }
  const sceneValue = root.scene;
  if (sceneValue && typeof sceneValue === 'object') {
    const scene = { ...(sceneValue as Record<string, unknown>) };
    if (Array.isArray(scene.crewStatus)) {
      scene.crewStatus = scene.crewStatus.map((raw) => {
        if (!raw || typeof raw !== 'object') return raw;
        const crew = { ...(raw as Record<string, unknown>) };
        if (typeof crew.san !== 'number' && typeof crew.morale === 'number') crew.san = crew.morale;
        delete crew.morale;
        return crew;
      });
    }
    root.scene = scene;
  }
  if (state !== root) root.state = state;
  return root;
}

/**
 * 存档结构校验：存档是原样 JSON，出问题（换版本、被手改、写了一半）时
 * 直接读进引擎会让 `CHARACTERS[id].plus` 抛异常、整页白屏。
 * 这里只做「能不能安全跑」的最低限度检查，具体数值交给引擎的 clamp 兜底。
 */
function isValidGameState(value: unknown): value is GameState {
  if (!value || typeof value !== 'object') return false;
  const s = value as Record<string, unknown>;
  if (s.version !== 3) return false;
  if (s.phase !== 'day' && s.phase !== 'night' && s.phase !== 'ending') return false;
  if (!Array.isArray(s.crew) || s.crew.length !== 3) return false;
  for (const raw of s.crew) {
    if (!raw || typeof raw !== 'object') return false;
    const m = raw as Record<string, unknown>;
    // 未知角色 id 是白屏的头号原因（minusKey / plusKey 直接下标取属性）
    if (typeof m.id !== 'string' || !Object.prototype.hasOwnProperty.call(CHARACTER_BY_ID, m.id)) return false;
    if (typeof m.alive !== 'boolean') return false;
    for (const key of ['hp', 'san', 'fatigue'] as const) {
      if (typeof m[key] !== 'number' || !Number.isFinite(m[key])) return false;
    }
    if (!m.statuses || typeof m.statuses !== 'object') return false;
  }
  if (typeof s.captain !== 'string' || !Object.prototype.hasOwnProperty.call(CHARACTER_BY_ID, s.captain)) return false;
  for (const key of ['day', 'food', 'water', 'stamina', 'bandage'] as const) {
    if (typeof s[key] !== 'number' || !Number.isFinite(s[key])) return false;
  }
  // day 超范围会让 dayMeta 取不到当天文案，页面永远停在「正在登上孤岛」
  const day = s.day as number;
  if (day < 1 || day > TOTAL_DAYS + 1) return false;
  if (!s.inventory || typeof s.inventory !== 'object') return false;
  return true;
}

/** 供其它地方（服务端存档）复用 */
export function isUsableState(value: unknown): value is GameState {
  return isValidGameState(migrateLegacySan(value));
}
const SLOT_KEY = 'psi.slot';
export const SLOT_COUNT = 3;

export interface RunSnapshot {
  state: GameState;
  scene: Scene | null;
  updatedAt: string;
  /** 这份快照属于哪个账号（老快照没有该字段，按「当前账号」处理） */
  userId?: number | null;
  /** 属于哪个槽位（老快照按 1 号槽） */
  slot?: number;
}

function normalizeSlot(slot: number | null | undefined): number {
  const value = Math.round(Number(slot));
  if (!Number.isFinite(value) || value < 1 || value > SLOT_COUNT) return 1;
  return value;
}

export function getCurrentSlot(): number {
  if (typeof window === 'undefined') return 1;
  return normalizeSlot(Number(window.localStorage.getItem(SLOT_KEY) ?? 1));
}

export function setCurrentSlot(slot: number): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SLOT_KEY, String(normalizeSlot(slot)));
}

const runKey = (slot: number) => `${RUN_KEY}.${slot}`;

export function saveRun(state: GameState, scene: Scene | null, slot = getCurrentSlot()): void {
  if (typeof window === 'undefined') return;
  const target = normalizeSlot(slot);
  const snapshot: RunSnapshot = {
    state,
    scene,
    updatedAt: new Date().toISOString(),
    userId: getStoredUser()?.id ?? null,
    slot: target,
  };
  window.localStorage.setItem(runKey(target), JSON.stringify(snapshot));
  setCurrentSlot(target);
}

export function loadRun(slot = getCurrentSlot()): RunSnapshot | null {
  if (typeof window === 'undefined') return null;
  const target = normalizeSlot(slot);
  // 老版本只有一条 psi.run：搬进 1 号槽，避免升级后进度凭空消失
  const legacy = window.localStorage.getItem(RUN_KEY);
  if (legacy && !window.localStorage.getItem(runKey(1))) {
    window.localStorage.setItem(runKey(1), legacy);
    window.localStorage.removeItem(RUN_KEY);
  }
  const raw = window.localStorage.getItem(runKey(target));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as RunSnapshot;
    const snapshot = migrateLegacySan(parsed) as RunSnapshot;
    // 旧版本存档（v2 的 7 天剧本）与本机写坏的 JSON 一律丢弃，避免读进缺字段的状态
    if (!snapshot?.state || !isValidGameState(snapshot.state)) return null;
    // 换账号后不能继承上一个人的进度（正常退出会 clearRun，这里兜住 token 过期重登的情况）
    const current = getStoredUser()?.id;
    if (snapshot.userId != null && current != null && snapshot.userId !== current) return null;
    // 迁移过的存档写回去，之后每次读取都走新字段
    if (JSON.stringify(parsed) !== JSON.stringify(snapshot)) {
      window.localStorage.setItem(runKey(target), JSON.stringify(snapshot));
    }
    return snapshot;
  } catch {
    return null;
  }
}

/** 列出三个槽位里有哪些本地快照（主菜单用） */
export function listRuns(): Array<{ slot: number; snapshot: RunSnapshot | null }> {
  const out: Array<{ slot: number; snapshot: RunSnapshot | null }> = [];
  for (let slot = 1; slot <= SLOT_COUNT; slot += 1) out.push({ slot, snapshot: loadRun(slot) });
  return out;
}

export function clearRun(slot = getCurrentSlot()): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(runKey(normalizeSlot(slot)));
}
