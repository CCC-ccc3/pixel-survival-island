/**
 * 结局收录：解锁记录以「账号」为单位存后端，浏览器本地只做缓存。
 *
 * - 本地缓存按账号分键：psi.endingCollection.v2.u<userId>；未登录时用 ...v2.local 兜底。
 *   换账号不会继承别人的进度（旧版全局键会一次性迁移给当前账号，迁移后不再复用）。
 * - 页面先读本地（刷新后立即可见），再异步 syncEndingCollection() 与服务端取并集。
 * - 后端不可达 / 演示模式：只写本地，下次同步时把本地多出来的记录补推上去，不会丢。
 */

import type { EndingId } from '@/game/state';
import { getStoredUser, getToken } from './auth';
import { fetchEndingUnlocks, isDemoMode, unlockEndingRemote } from './api';

const KEY_PREFIX = 'psi.endingCollection.v2';
const LEGACY_KEY = 'psi.endingCollection.v1';
const MIGRATED_KEY = 'psi.endingCollection.v2.migrated';
const EVENT = 'psi:ending-unlock';

export interface UnlockRecord {
  id: EndingId;
  at: string;
}

export interface SyncResult {
  ids: EndingId[];
  /** server = 这次真的读到了后端；local = 演示模式 / 离线，只有本地缓存 */
  source: 'server' | 'local';
}

function accountKey(): string {
  const user = getStoredUser();
  return user ? `${KEY_PREFIX}.u${user.id}` : `${KEY_PREFIX}.local`;
}

function parse(raw: string | null): UnlockRecord[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is UnlockRecord =>
        Boolean(item) && typeof item === 'object' && typeof (item as UnlockRecord).id === 'string',
    );
  } catch {
    return [];
  }
}

function readKey(key: string): UnlockRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    return parse(window.localStorage.getItem(key));
  } catch {
    return [];
  }
}

function writeKey(key: string, records: UnlockRecord[], notify = true): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(records));
    if (notify) window.dispatchEvent(new Event(EVENT));
  } catch {
    // 隐私模式 / 存储配额满：静默降级，游戏本身不受影响
  }
}

/** 取并集，同一个结局保留更早的解锁时间 */
function merge(base: UnlockRecord[], extra: UnlockRecord[]): UnlockRecord[] {
  const map = new Map<string, UnlockRecord>();
  for (const record of [...base, ...extra]) {
    if (!record || typeof record.id !== 'string' || !record.id) continue;
    const current = map.get(record.id);
    if (!current) {
      map.set(record.id, record);
      continue;
    }
    if (record.at && (!current.at || record.at < current.at)) map.set(record.id, record);
  }
  return [...map.values()];
}

/** 旧版把收录存在一个与账号无关的全局键里：首次登录后并给当前账号，只迁一次 */
function migrateLegacy(): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem(MIGRATED_KEY)) return;
    if (!getStoredUser()) return;
    const legacy = readKey(LEGACY_KEY);
    if (legacy.length) writeKey(accountKey(), merge(readKey(accountKey()), legacy), false);
    window.localStorage.setItem(MIGRATED_KEY, '1');
  } catch {
    // 迁移失败不影响新逻辑：本地键为空时仍会从后端拉
  }
}

function read(): UnlockRecord[] {
  if (typeof window === 'undefined') return [];
  migrateLegacy();
  return readKey(accountKey());
}

/** 已解锁的结局 id 列表（同步，读本地缓存） */
export function unlockedEndings(): EndingId[] {
  return read().map((record) => record.id);
}

export function isEndingUnlocked(id: EndingId): boolean {
  return read().some((record) => record.id === id);
}

/** 收录进度：已解锁数 / 总数 */
export function collectionProgress(total: number): { unlocked: number; total: number } {
  return { unlocked: read().length, total };
}

/**
 * 与后端对齐：把服务端记录并进本地，再把本地多出来的补推给服务端。
 * 从不因为服务端返回空而清空本地 —— 后端刚建表或请求失败时，本地进度不该丢。
 */
export async function syncEndingCollection(): Promise<SyncResult> {
  if (typeof window === 'undefined') return { ids: [], source: 'local' };
  const local = read();
  if (isDemoMode() || !getToken()) {
    return { ids: local.map((record) => record.id), source: 'local' };
  }

  let remote;
  try {
    remote = await fetchEndingUnlocks();
  } catch {
    return { ids: local.map((record) => record.id), source: 'local' };
  }

  const remoteIds = new Set(remote.map((record) => record.endingId));
  const merged = merge(
    local,
    remote.map((record) => ({ id: record.endingId as EndingId, at: record.unlockedAt })),
  );
  const changed =
    merged.length !== local.length || merged.some((record) => !local.some((item) => item.id === record.id));
  if (changed) writeKey(accountKey(), merged, false);

  // 本地有、服务端没有：多半是离线时解锁的，逐条补推（后端幂等，重复不会多出记录）
  for (const record of local) {
    if (remoteIds.has(record.id)) continue;
    try {
      await unlockEndingRemote(record.id);
    } catch {
      break;
    }
  }

  return { ids: merged.map((record) => record.id), source: 'server' };
}

/**
 * 解锁一个结局：先写本地保证界面立刻可见，再推后端。
 * 返回是否为「首次解锁」（按本地缓存判断，离线时也成立）。
 */
export async function unlockEnding(id: EndingId): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const records = read();
  const first = !records.some((record) => record.id === id);
  if (first) {
    writeKey(accountKey(), [...records, { id, at: new Date().toISOString() }]);
  }
  if (isDemoMode() || !getToken()) return first;
  try {
    await unlockEndingRemote(id);
  } catch {
    // 离线 / 后端异常：本地已经记下，下次 syncEndingCollection 会补推
  }
  return first;
}

/** 仅用于测试/重置（菜单不暴露） */
export function resetCollection(): void {
  writeKey(accountKey(), []);
}
