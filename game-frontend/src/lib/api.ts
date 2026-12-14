/**
 * 前端请求层。
 * 正常路径：/api/* → Next Route Handler → Spring Boot。
 * 兜底路径：后端不可达（BACKEND_UNREACHABLE 信封 / 网络错误）时切本地演示后端，
 * 保证没有 JDK + MySQL 的环境也能完整演示登录与存档。
 */

import type { AuthPayload, EndingUnlockRecord, RunHistoryRecord, SavePayload, SaveRecord, User } from './types';
import { getToken } from './auth';
import {
  DemoError,
  demoDeleteSave,
  demoGetSave,
  demoHistory,
  demoListSaves,
  demoRecordRun,
  demoLogin,
  demoMe,
  demoRegister,
  demoResetPassword,
  demoSave,
} from './localBackend';

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

class BackendUnavailable extends Error {}

const DEMO_FLAG = 'psi.demoMode';

/**
 * 静态托管（GitHub Pages）在构建期注入：这种部署根本没有 `/api` 路由，
 * 与其每次登录都先打一发必然 405 的请求（手机上还要多等一个来回），不如直接走本地。
 */
const STATIC_HOST = process.env.NEXT_PUBLIC_STATIC_HOST === '1';

export function isDemoMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (STATIC_HOST) return true;
  return window.localStorage.getItem(DEMO_FLAG) === '1';
}

function setDemoMode(on: boolean): void {
  if (typeof window === 'undefined') return;
  // 真实账号的 token（非 demo.*）不能切到演示模式：演示后端不认它，
  // 切过去之后每个请求都会变成 401，进而被上层当成「登录失效」把人踢出去。
  if (on) {
    const token = getToken();
    if (token && !token.startsWith('demo.')) return;
  }
  const current = isDemoMode();
  if (on && !current) {
    window.localStorage.setItem(DEMO_FLAG, '1');
    window.dispatchEvent(new Event('psi:mode'));
  }
  if (!on && current) {
    window.localStorage.removeItem(DEMO_FLAG);
    window.dispatchEvent(new Event('psi:mode'));
  }
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof DemoError) return new ApiError(error.status, error.message);
  if (error instanceof Error) return new ApiError(0, error.message);
  return new ApiError(0, '未知错误');
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  // 静态托管：没有服务端可打，直接当作「后端不可达」，交给演示后端兜底
  if (STATIC_HOST) throw new BackendUnavailable();

  const token = getToken();
  const headers: Record<string, string> = {
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };

  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...init, headers, cache: 'no-store' });
  } catch {
    throw new BackendUnavailable();
  }

  // 静态托管（GitHub Pages 等）没有 /api 路由，错误响应是 HTML 页面而不是 JSON；
  // 这种情况按「后端不可达」处理，交给下面的本地演示后端兜底，而不是抛 404。
  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok && !contentType.includes('application/json')) {
    throw new BackendUnavailable();
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if ((data as { error?: string } | null)?.error === 'BACKEND_UNREACHABLE') {
    throw new BackendUnavailable();
  }

  if (!response.ok) {
    const message = (data as { message?: string } | null)?.message ?? `请求失败（${response.status}）`;
    throw new ApiError(response.status, message);
  }

  return data as T;
}

/** 统一的降级包装：后端不可达时执行 fallback，并标记为本地演示模式 */
async function withFallback<T>(live: () => Promise<T>, fallback: () => T): Promise<T> {
  try {
    const result = await live();
    setDemoMode(false);
    return result;
  } catch (error) {
    if (error instanceof BackendUnavailable) {
      setDemoMode(true);
      try {
        return fallback();
      } catch (demoError) {
        throw toApiError(demoError);
      }
    }
    throw toApiError(error);
  }
}

export function register(input: { username: string; email: string; password: string }): Promise<AuthPayload> {
  return withFallback(
    () => request<AuthPayload>('/auth/register', { method: 'POST', body: JSON.stringify(input) }),
    () => demoRegister(input),
  );
}

export function login(input: { username: string; password: string }): Promise<AuthPayload> {
  return withFallback(
    () => request<AuthPayload>('/auth/login', { method: 'POST', body: JSON.stringify(input) }),
    () => demoLogin(input),
  );
}

/**
 * 忘记密码：用户名 + 注册邮箱核对通过后重设密码。
 * 返回 204，没有 token —— 重置完让用户自己用新密码登录。
 */
export function resetPassword(input: {
  username: string;
  email: string;
  newPassword: string;
}): Promise<void> {
  return withFallback(
    async () => {
      await request<null>('/auth/reset-password', { method: 'POST', body: JSON.stringify(input) });
    },
    () => demoResetPassword(input),
  );
}

export function fetchMe(): Promise<User> {
  const token = getToken();
  if (demoSession()) {
    try {
      return Promise.resolve(demoMe(token));
    } catch (error) {
      return Promise.reject(toApiError(error));
    }
  }
  return withFallback(
    () => request<User>('/auth/me'),
    () => {
      // 真实 token 走不了演示后端：这里若调 demoMe 会抛 401，上层据此清会话，
      // 结果是「后端抖一下 / 页面刚跳转导致请求中断」就把玩家登出了。
      if (token && !token.startsWith('demo.')) {
        throw new ApiError(0, '后端暂时不可达，请确认服务已启动后重试');
      }
      return demoMe(token);
    },
  );
}

export function logout(): Promise<void> {
  return withFallback(
    async () => {
      await request<void>('/auth/logout', { method: 'POST' });
    },
    () => {
      // 本地演示：token 由前端丢弃即可，无需服务端处理
    },
  );
}

/**
 * 已经是演示会话时，直接走本地，避免每次存档都先撞一次 503。
 * 登录 / 当前用户仍会尝试真实后端，后端恢复后重新登录即可回到真实模式。
 */
function demoSession(): boolean {
  const token = getToken();
  return isDemoMode() && Boolean(token && token.startsWith('demo.'));
}

/** 无存档时后端返回 204（空响应），这里统一成 null，不用靠 404 判空 */
export const SLOT_COUNT = 3;

export function fetchSave(slot = 1): Promise<SaveRecord | null> {
  if (demoSession()) return Promise.resolve(demoGetSave(getToken(), slot));
  return withFallback(
    () => request<SaveRecord | null>(`/saves/${slot}`),
    () => demoGetSave(getToken(), slot),
  );
}

/** 三个槽位的概览：没有存档的槽位不会出现在返回里 */
export function fetchSaves(): Promise<SaveRecord[]> {
  if (demoSession()) return Promise.resolve(demoListSaves(getToken()));
  return withFallback(
    () => request<SaveRecord[]>('/saves'),
    () => demoListSaves(getToken()),
  );
}

export function saveGame(payload: SavePayload, slot = 1): Promise<SaveRecord> {
  if (demoSession()) return Promise.resolve(demoSave(getToken(), payload, slot));
  return withFallback(
    () => request<SaveRecord>(`/saves/${slot}`, { method: 'POST', body: JSON.stringify(payload) }),
    () => demoSave(getToken(), payload, slot),
  );
}

export function deleteSave(slot = 1): Promise<void> {
  if (demoSession()) return Promise.resolve(demoDeleteSave(getToken(), slot));
  return withFallback(
    async () => {
      await request<void>(`/saves/${slot}`, { method: 'DELETE' });
    },
    () => demoDeleteSave(getToken(), slot),
  );
}

/* ------------------------------ 结局收录 ------------------------------ */

/**
 * 这两个函数刻意不走 withFallback：收录的兜底策略在 endingCollection.ts 里统一处理
 * （本地缓存 + 下次同步合并），如果在这里降级会把整个应用误标成演示模式。
 */
export function fetchEndingUnlocks(): Promise<EndingUnlockRecord[]> {
  return request<{ unlocked?: EndingUnlockRecord[] }>('/endings').then((data) => data.unlocked ?? []);
}

export function unlockEndingRemote(endingId: string): Promise<EndingUnlockRecord> {
  return request<EndingUnlockRecord>('/endings', {
    method: 'POST',
    body: JSON.stringify({ endingId }),
  });
}

/* ------------------------------ 结局时间线 ------------------------------ */

export function fetchRunHistory(): Promise<RunHistoryRecord[]> {
  if (demoSession()) return Promise.resolve(demoHistory(getToken()));
  return withFallback(
    () => request<RunHistoryRecord[]>('/endings/history'),
    () => demoHistory(getToken()),
  );
}

export function postRunHistory(payload: {
  endingId: string;
  day: number;
  alive: number;
  difficulty: string;
  route: string | null;
  slot: number;
}): Promise<RunHistoryRecord> {
  if (demoSession()) {
    return Promise.resolve(
      demoRecordRun(getToken(), {
        endingId: payload.endingId,
        day: payload.day,
        alive: payload.alive,
        difficulty: payload.difficulty as RunHistoryRecord['difficulty'],
        route: (payload.route as RunHistoryRecord['route']) ?? null,
        slot: payload.slot,
      }),
    );
  }
  return withFallback(
    () => request<RunHistoryRecord>('/endings/history', { method: 'POST', body: JSON.stringify(payload) }),
    () =>
      demoRecordRun(getToken(), {
        endingId: payload.endingId,
        day: payload.day,
        alive: payload.alive,
        difficulty: payload.difficulty as RunHistoryRecord['difficulty'],
        route: (payload.route as RunHistoryRecord['route']) ?? null,
        slot: payload.slot,
      }),
  );
}
