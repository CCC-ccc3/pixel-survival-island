export interface User {
  id: number;
  username: string;
  email: string;
  createdAt: string;
}

export interface SaveRecord {
  id: number;
  /** 槽位 1–3 */
  slot?: number;
  day: number;
  phase: 'day' | 'night' | 'ending';
  route: 'signal' | 'raft' | null;
  stateJson: string;
  updatedAt: string;
}

export interface AuthPayload {
  token: string;
  user: User;
}

export interface SavePayload {
  day: number;
  phase: 'day' | 'night' | 'ending';
  route: 'signal' | 'raft' | null;
  stateJson: string;
}

/** 后端返回的一条对局历史（结局时间线） */
export interface RunHistoryRecord {
  id: number;
  endingId: string;
  day: number;
  alive: number;
  difficulty: 'easy' | 'normal' | 'hard';
  route: 'signal' | 'raft' | null;
  slot: number;
  finishedAt: string;
}

/** 后端返回的一条结局解锁记录 */
export interface EndingUnlockRecord {
  endingId: string;
  unlockedAt: string;
  firstUnlock?: boolean;
}
