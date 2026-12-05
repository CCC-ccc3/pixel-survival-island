/**
 * 结局收录：一局打完后按结局 id 解锁，标记持久化到 localStorage。
 *
 * - 与账号无关、与存档无关：换账号、清存档、下次打开菜单，收录进度都还在。
 * - 只增不减：解锁过的结局不会重新锁上。
 * - SSR 安全：所有读写都在 `typeof window !== 'undefined'` 保护下。
 */

import type { EndingId } from '@/game/state';

const KEY = 'psi.endingCollection.v1';

export interface UnlockRecord {
  id: EndingId;
  at: string;
}

function read(): UnlockRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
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

function write(records: UnlockRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(records));
    window.dispatchEvent(new Event('psi:ending-unlock'));
  } catch {
    // 隐私模式 / 存储配额满：静默降级，游戏本身不受影响
  }
}

/** 已解锁的结局 id 列表 */
export function unlockedEndings(): EndingId[] {
  return read().map((record) => record.id);
}

export function isEndingUnlocked(id: EndingId): boolean {
  return read().some((record) => record.id === id);
}

/** 解锁一个结局；返回是否为「首次解锁」 */
export function unlockEnding(id: EndingId): boolean {
  const records = read();
  if (records.some((record) => record.id === id)) return false;
  records.push({ id, at: new Date().toISOString() });
  write(records);
  return true;
}

/** 收录进度：已解锁数 / 总数 */
export function collectionProgress(total: number): { unlocked: number; total: number } {
  return { unlocked: read().length, total };
}

/** 仅用于测试/重置（菜单不暴露） */
export function resetCollection(): void {
  write([]);
}
