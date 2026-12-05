/**
 * 本局实时进度的本地快照。
 * 服务端存档是"用户主动/自动存档"的正式记录；这里只是防止刷新页面丢进度。
 */

import type { GameState } from '@/game/state';
import type { Scene } from '@/game/engine';

const RUN_KEY = 'psi.run';

export interface RunSnapshot {
  state: GameState;
  scene: Scene | null;
  updatedAt: string;
}

export function saveRun(state: GameState, scene: Scene | null): void {
  if (typeof window === 'undefined') return;
  const snapshot: RunSnapshot = { state, scene, updatedAt: new Date().toISOString() };
  window.localStorage.setItem(RUN_KEY, JSON.stringify(snapshot));
}

export function loadRun(): RunSnapshot | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(RUN_KEY);
  if (!raw) return null;
  try {
    const snapshot = JSON.parse(raw) as RunSnapshot;
    // 旧版本存档（v2 的 7 天剧本）直接丢弃，避免读进缺字段的状态
    if (!snapshot?.state || snapshot.state.version !== 3) return null;
    return snapshot;
  } catch {
    return null;
  }
}

export function clearRun(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(RUN_KEY);
}
