'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CHARACTERS } from '@/game/data/characters';
import CharacterAvatar from '@/components/CharacterAvatar';
import PixelIcon from '@/components/PixelIcon';
import { clearSession, getStoredUser, hasSession, saveUser } from '@/lib/auth';
import { ApiError, fetchMe, fetchSave, isDemoMode, logout, saveGame } from '@/lib/api';
import { clearRun, saveRun } from '@/lib/runStore';
import { createRun } from '@/game/engine';
import { randomSeed } from '@/game/rng';
import type { GameState } from '@/game/state';
import type { SaveRecord, User } from '@/lib/types';

const ROUTE_TEXT: Record<'signal' | 'raft', string> = {
  signal: '求救信号线',
  raft: '自制木筏线',
};

export default function MenuPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [save, setSave] = useState<SaveRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'new' | 'continue' | 'logout' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);

  const loadSave = useCallback(async () => {
    try {
      const record = await fetchSave();
      setSave(record);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setSave(null);
      } else {
        setError(err instanceof Error ? err.message : '读取存档失败');
      }
    } finally {
      setDemo(isDemoMode());
    }
  }, []);

  useEffect(() => {
    if (!hasSession()) {
      router.replace('/');
      return;
    }
    setUser(getStoredUser());
    (async () => {
      try {
        const me = await fetchMe();
        setUser(me);
        saveUser(me);
      } catch {
        clearSession();
        router.replace('/');
        return;
      }
      await loadSave();
      setLoading(false);
    })();
  }, [router, loadSave]);

  const startNewGame = async () => {
    if (busy) return;
    if (save && !window.confirm('已有存档，开始新游戏会覆盖当前存档，确定继续吗？')) return;
    setBusy('new');
    setError(null);
    try {
      const state: GameState = createRun(randomSeed());
      const record = await saveGame({
        day: state.day,
        phase: 'day',
        route: state.route,
        stateJson: JSON.stringify(state),
      });
      saveRun(state, null);
      setSave(record);
      router.push('/game');
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建新游戏失败');
    } finally {
      setBusy(null);
    }
  };

  const continueGame = async () => {
    if (busy) return;
    setBusy('continue');
    setError(null);
    try {
      const record = await fetchSave();
      const state = JSON.parse(record.stateJson) as GameState;
      if (!state || state.version !== 1) throw new Error('存档格式不兼容');
      saveRun(state, null);
      router.push('/game');
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取存档失败');
    } finally {
      setBusy(null);
    }
  };

  const handleLogout = async () => {
    if (busy) return;
    setBusy('logout');
    try {
      await logout();
    } catch {
      // 后端无响应也允许退出：本地会话清除即可
    }
    clearSession();
    clearRun();
    router.push('/');
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col justify-center px-4 py-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CharacterAvatar character={CHARACTERS[0]} size={52} />
          <div>
            <p className="text-[10px] tracking-[0.3em] text-muted">SURVIVOR</p>
            <p className="text-lg font-bold text-sand">{user ? user.username : '…'}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {demo && (
            <span className="pixel-tag border-amber/50 text-amber" title="Spring Boot 未启动，当前使用本地演示后端">
              本地演示模式
            </span>
          )}
          <button type="button" onClick={handleLogout} disabled={busy !== null} className="pixel-btn pixel-btn-danger text-xs">
            退出登录
          </button>
        </div>
      </header>

      <section className="mt-8">
        <h1 className="text-shadow-hard text-3xl font-black tracking-[0.12em] text-sand sm:text-4xl">像素生存岛</h1>
        <p className="mt-2 text-sm text-muted">
          风暴还有五天抵达。选一条路，或者，先想办法活到第五天。
        </p>
      </section>

      {/* 角色卡 */}
      <section className="mt-6 grid gap-3 sm:grid-cols-3">
        {CHARACTERS.map((character) => (
          <article key={character.id} className="pixel-panel flex gap-3 p-3">
            <CharacterAvatar character={character} size={64} />
            <div className="min-w-0">
              <p className="text-sm font-bold text-sand">
                {character.name}
                <span className="ml-1.5 text-[10px] font-normal tracking-wider text-muted">{character.role}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#8fb2c6]">{character.tagline}</p>
              <ul className="mt-1 space-y-0.5">
                {character.traits.map((trait) => (
                  <li key={trait} className="text-[10px] leading-relaxed text-muted">
                    · {trait}
                  </li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </section>

      {/* 存档槽 + 操作 */}
      <section className="mt-6 grid gap-3 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="pixel-panel p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-bold tracking-[0.2em] text-muted">当前存档</h2>
            <span className="text-[10px] text-muted">每个账号一条，重复保存覆盖</span>
          </div>
          {loading ? (
            <p className="py-4 text-center text-xs text-muted">读取中…</p>
          ) : save ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="pixel-tag text-amber">Day {save.day} / 5</span>
                <span className="pixel-tag">{save.phase === 'night' ? '夜晚' : save.phase === 'ending' ? '已结束' : '白天'}</span>
                {save.route && <span className="pixel-tag">{ROUTE_TEXT[save.route]}</span>}
              </div>
              <p className="text-[11px] text-muted">
                最后保存：{new Date(save.updatedAt).toLocaleString('zh-CN', { hour12: false })}
              </p>
              <p className="text-[10px] text-[#5d7386]">继续游戏会从这里恢复天数、资源、路线与随机种子。</p>
            </div>
          ) : (
            <p className="py-4 text-center text-xs text-muted">暂无存档，点“新游戏”开始第一局。</p>
          )}
        </div>

        <div className="pixel-panel flex flex-col justify-center gap-3 p-4">
          <button type="button" onClick={startNewGame} disabled={busy !== null} className="pixel-btn pixel-btn-primary py-2.5 text-sm">
            <PixelIcon name="day" size={14} />
            {busy === 'new' ? '正在创建…' : '新游戏'}
          </button>
          <button
            type="button"
            onClick={continueGame}
            disabled={busy !== null || loading || !save}
            className="pixel-btn text-sm"
          >
            <PixelIcon name="raft" size={14} />
            {busy === 'continue' ? '读取中…' : '继续游戏'}
          </button>
          <button
            type="button"
            onClick={() => window.confirm('退出将清除登录状态（存档保留），确定吗？') && handleLogout()}
            disabled={busy !== null}
            className="pixel-btn pixel-btn-danger text-sm"
          >
            退出
          </button>
          {error && <p className="mt-1 text-center text-[11px] text-danger">{error}</p>}
        </div>
      </section>

      <footer className="pt-8 text-center text-[10px] text-[#4f6373]">
        像素生存岛 · 课程设计 v1.0 · 5 天 / 2 条路线 / 6 种主结局
      </footer>
    </main>
  );
}
