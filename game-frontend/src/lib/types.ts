export interface User {
  id: number;
  username: string;
  email: string;
  createdAt: string;
}

export interface SaveRecord {
  id: number;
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
