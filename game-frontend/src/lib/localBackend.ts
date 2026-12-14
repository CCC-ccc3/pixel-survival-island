/**
 * 本地演示后端（仅在 Spring Boot 未启动时兜底）。
 * 目的：课程演示 / 前端单独运行时仍可完整体验登录、存档、读档。
 * 注意：这里的口令处理只是简单的散列，仅用于本地演示，不构成安全实现。
 */

import type { AuthPayload, RunHistoryRecord, SavePayload, SaveRecord, User } from './types';

const USERS_KEY = 'psi.demo.users';
const SAVES_KEY = 'psi.demo.saves';
const SESSION_KEY = 'psi.demo.session';
const HISTORY_KEY = 'psi.demo.history';

interface DemoUser extends User {
  passwordHash: string;
}

export class DemoError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function readUsers(): DemoUser[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(USERS_KEY);
    return raw ? (JSON.parse(raw) as DemoUser[]) : [];
  } catch {
    return [];
  }
}

function writeUsers(users: DemoUser[]): void {
  window.localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function readSaves(): Record<string, SaveRecord> {
  try {
    const raw = window.localStorage.getItem(SAVES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SaveRecord>) : {};
  } catch {
    return {};
  }
}

function writeSaves(saves: Record<string, SaveRecord>): void {
  window.localStorage.setItem(SAVES_KEY, JSON.stringify(saves));
}

/** FNV-1a，仅防止明文直存，不用于真实场景 */
function hashPassword(password: string): string {
  let hash = 0x811c9dc5;
  const salted = `psi::${password}::island`;
  for (let i = 0; i < salted.length; i += 1) {
    hash ^= salted.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `demo$${(hash >>> 0).toString(16)}`;
}

function publicUser(user: DemoUser): User {
  return { id: user.id, username: user.username, email: user.email, createdAt: user.createdAt };
}

function issueToken(user: DemoUser): string {
  return `demo.${user.id}.${Date.now()}`;
}

function userIdFromToken(token: string | null): number {
  if (!token) return 0;
  const parts = token.split('.');
  if (parts[0] !== 'demo') return 0;
  const id = Number(parts[1]);
  return Number.isFinite(id) ? id : 0;
}

export function demoRegister(input: { username: string; email: string; password: string }): AuthPayload {
  const users = readUsers();
  const username = input.username.trim();
  const email = input.email.trim().toLowerCase();
  if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    throw new DemoError(409, '用户名已被占用');
  }
  if (users.some((u) => u.email === email)) {
    throw new DemoError(409, '邮箱已被注册');
  }
  const user: DemoUser = {
    id: users.length + 1,
    username,
    email,
    createdAt: new Date().toISOString(),
    passwordHash: hashPassword(input.password),
  };
  users.push(user);
  writeUsers(users);
  const token = issueToken(user);
  window.localStorage.setItem(SESSION_KEY, token);
  return { token, user: publicUser(user) };
}

export function demoLogin(input: { username: string; password: string }): AuthPayload {
  const users = readUsers();
  const key = input.username.trim().toLowerCase();
  const user = users.find((u) => u.username.toLowerCase() === key || u.email === key);
  if (!user || user.passwordHash !== hashPassword(input.password)) {
    throw new DemoError(401, '用户名或密码错误');
  }
  const token = issueToken(user);
  window.localStorage.setItem(SESSION_KEY, token);
  return { token, user: publicUser(user) };
}

/** 忘记密码：与真实后端同规则，用户名 + 注册邮箱对得上才允许重设 */
export function demoResetPassword(input: { username: string; email: string; newPassword: string }): void {
  const users = readUsers();
  const username = input.username.trim().toLowerCase();
  const email = input.email.trim().toLowerCase();
  const user = users.find((u) => u.username.toLowerCase() === username);
  if (!user || user.email !== email) {
    throw new DemoError(401, '用户名与注册邮箱不匹配');
  }
  user.passwordHash = hashPassword(input.newPassword);
  writeUsers(users);
}

export function demoMe(token: string | null): User {
  const id = userIdFromToken(token);
  const user = readUsers().find((u) => u.id === id);
  if (!user) throw new DemoError(401, '登录状态已失效，请重新登录');
  return publicUser(user);
}

const saveKey = (userId: number, slot: number) => `${userId}:${slot}`;

export function demoGetSave(token: string | null, slot = 1): SaveRecord | null {
  const id = userIdFromToken(token);
  if (!id) throw new DemoError(401, '未登录');
  return readSaves()[saveKey(id, slot)] ?? null;
}

export function demoListSaves(token: string | null): SaveRecord[] {
  const id = userIdFromToken(token);
  if (!id) throw new DemoError(401, '未登录');
  return Object.entries(readSaves())
    .filter(([key]) => key.startsWith(`${id}:`))
    .map(([, record]) => record)
    .sort((a, b) => (a.slot ?? 1) - (b.slot ?? 1));
}

export function demoSave(token: string | null, payload: SavePayload, slot = 1): SaveRecord {
  const id = userIdFromToken(token);
  if (!id) throw new DemoError(401, '未登录');
  const saves = readSaves();
  const record: SaveRecord = {
    id: saves[saveKey(id, slot)]?.id ?? id * 10 + slot,
    slot,
    day: payload.day,
    phase: payload.phase,
    route: payload.route,
    stateJson: payload.stateJson,
    updatedAt: new Date().toISOString(),
  };
  saves[saveKey(id, slot)] = record;
  writeSaves(saves);
  return record;
}

export function demoDeleteSave(token: string | null, slot = 1): void {
  const id = userIdFromToken(token);
  if (!id) throw new DemoError(401, '未登录');
  const saves = readSaves();
  delete saves[saveKey(id, slot)];
  writeSaves(saves);
}

function readHistory(): Record<string, RunHistoryRecord[]> {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as Record<string, RunHistoryRecord[]>) : {};
  } catch {
    return {};
  }
}

export function demoHistory(token: string | null): RunHistoryRecord[] {
  const id = userIdFromToken(token);
  if (!id) throw new DemoError(401, '未登录');
  return readHistory()[String(id)] ?? [];
}

export function demoRecordRun(
  token: string | null,
  payload: Omit<RunHistoryRecord, 'id' | 'finishedAt'>,
): RunHistoryRecord {
  const id = userIdFromToken(token);
  if (!id) throw new DemoError(401, '未登录');
  const all = readHistory();
  const list = all[String(id)] ?? [];
  const record: RunHistoryRecord = {
    ...payload,
    id: Date.now(),
    finishedAt: new Date().toISOString(),
  };
  all[String(id)] = [record, ...list].slice(0, 30);
  window.localStorage.setItem(HISTORY_KEY, JSON.stringify(all));
  return record;
}
