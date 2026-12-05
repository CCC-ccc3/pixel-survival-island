'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CAST } from '@/game/data/characters';
import CharacterAvatar from '@/components/CharacterAvatar';
import PixelIcon from '@/components/PixelIcon';
import { clearSession, getStoredUser, hasSession, saveUser } from '@/lib/auth';
import { fetchMe, fetchSave, isDemoMode, logout } from '@/lib/api';
import { clearRun, saveRun } from '@/lib/runStore';
import { TOTAL_DAYS, type GameState } from '@/game/state';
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
      setSave(await fetchSave());
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取存档失败');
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

  const startNewGame = () => {
    if (busy) return;
    if (save && !window.confirm('已有存档，开始新游戏会覆盖当前存档，确定继续吗？')) return;
    // 先去选人页挑三个人并定队长，队伍定下来才创建存档
    router.push('/crew');
  };

  const continueGame = async () => {
    if (busy) return;
    setBusy('continue');
    setError(null);
    try {
      const record = await fetchSave();
      if (!record) throw new Error('没有可继续的存档');
      const state = JSON.parse(record.stateJson) as GameState;
      if (!state || state.version !== 3) throw new Error('存档格式不兼容（旧版本剧本已重置）');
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
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col justify-start px-4 py-6 lg:justify-center lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CharacterAvatar character={CAST[0]} size={52} />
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
          风暴还有十二天抵达。先挑三个人、定一名队长，再决定每一天把活派给谁——或者，先想办法活到第十二天。
        </p>
      </section>

      {/* 角色卡：7 名可选角色，每人一正一负两个能力 */}
      <section className="mt-6 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {CAST.map((character) => (
          <article key={character.id} className="pixel-panel flex gap-2.5 p-2.5">
            <CharacterAvatar character={character} size={52} />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-sand">
                {character.name}
                <span className="ml-1.5 text-[10px] font-normal tracking-wider text-muted">{character.role}</span>
              </p>
              <p className="mt-0.5 truncate text-[10px] leading-snug text-good">＋{character.plus.brief}</p>
              <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-danger">−{character.minus.brief}</p>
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
                <span className="pixel-tag text-amber">Day {save.day} / {TOTAL_DAYS}</span>
                <span className="pixel-tag">{save.phase === 'night' ? '夜晚' : save.phase === 'ending' ? '已结束' : '白天'}</span>
                {save.route && <span className="pixel-tag">{ROUTE_TEXT[save.route]}</span>}
              </div>
              <p className="text-[11px] text-muted">
                最后保存：{new Date(save.updatedAt).toLocaleString('zh-CN', { hour12: false })}
              </p>
              <p className="text-[10px] text-[#5d7386]">继续游戏会从这里恢复天数、物资、三个人的状态与随机种子。</p>
            </div>
          ) : (
            <p className="py-4 text-center text-xs text-muted">暂无存档，点“新游戏”开始第一局。</p>
          )}
        </div>

        <div className="pixel-panel flex flex-col justify-center gap-3 p-4">
          <button type="button" onClick={startNewGame} disabled={busy !== null} className="pixel-btn pixel-btn-primary py-2.5 text-sm">
            <PixelIcon name="day" size={14} />
            {'新游戏'}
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
        像素生存岛 · 课程设计 v3.0 · 12 天 / 7 名可选角色 / 每人一正一负两个能力 / 派遣与值夜 / 3 档结局
      </footer>
    </main>
  );
}
