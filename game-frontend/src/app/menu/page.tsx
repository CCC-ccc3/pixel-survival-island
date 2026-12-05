'use client';

/**
 * 主菜单 v4：大改样。
 * - 去掉原来铺满一屏的 7 张角色介绍卡，角色资料移到独立页 /characters；
 * - 保留「当前存档 / 新游戏 / 继续游戏 / 退出」四项；
 * - 新增「结局收录 / 角色介绍」两个入口，各自是独立页面。
 */

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import CharacterAvatar from '@/components/CharacterAvatar';
import PixelIcon from '@/components/PixelIcon';
import PixelBackdrop from '@/components/PixelBackdrop';
import { CAST } from '@/game/data/characters';
import { DIFFICULTY_BY_ID, TOTAL_DAYS, type Difficulty, type GameState } from '@/game/state';
import { collectionProgress } from '@/lib/endingCollection';
import { ENDING_LIST } from '@/game/data/endings';
import { clearSession, getStoredUser, hasSession, saveUser } from '@/lib/auth';
import { fetchMe, fetchSave, isDemoMode, logout } from '@/lib/api';
import { clearRun, saveRun } from '@/lib/runStore';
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
  const [progress, setProgress] = useState({ unlocked: 0, total: ENDING_LIST.length });
  const [saveDifficulty, setSaveDifficulty] = useState<Difficulty | null>(null);

  const loadSave = useCallback(async () => {
    try {
      const record = await fetchSave();
      setSave(record);
      if (record) {
        try {
          const parsed = JSON.parse(record.stateJson) as GameState;
          setSaveDifficulty(parsed.difficulty ?? 'normal');
        } catch {
          setSaveDifficulty(null);
        }
      } else {
        setSaveDifficulty(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取存档失败');
    } finally {
      setDemo(isDemoMode());
    }
  }, []);

  useEffect(() => {
    document.body.classList.add('backdrop-on');
    return () => document.body.classList.remove('backdrop-on');
  }, []);

  useEffect(() => {
    if (!hasSession()) {
      router.replace('/');
      return;
    }
    setUser(getStoredUser());
    setProgress(collectionProgress(ENDING_LIST.length));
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
    // 先去选人页挑三个人、定队长、选难度，队伍定下来才创建存档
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
    <>
      <PixelBackdrop weather="day" />
      <main className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6">
        {/* 顶栏 */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CharacterAvatar character={CAST[0]} size={46} />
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

        {/* 标题横幅 */}
        <section className="pixel-panel relative mt-5 overflow-hidden p-5 sm:p-7" data-menu-hero>
          <div
            className="pointer-events-none absolute inset-0 opacity-60"
            style={{ background: 'radial-gradient(600px 220px at 88% 20%, rgba(242,181,68,0.18), transparent 70%)' }}
          />
          <div className="relative">
            <p className="text-[10px] tracking-[0.4em] text-amber">PIXEL SURVIVAL ISLAND · v4</p>
            <h1 className="text-shadow-hard mt-1.5 text-3xl font-black tracking-[0.12em] text-sand sm:text-4xl">
              像素生存岛
            </h1>
            <p className="mt-2 max-w-2xl text-[12px] leading-relaxed text-[#b9c8d4]">
              风暴还有十二天抵达。每天能做什么都是随机的 —— 先挑三个人、定一名队长、选一个难度，
              再决定每一天把活派给谁。或者，试着找出那条不打算离开的路。
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]">
              <span className="pixel-tag">12 天</span>
              <span className="pixel-tag">70 张行动卡</span>
              <span className="pixel-tag">58 个随机事件</span>
              <span className="pixel-tag">3 档难度</span>
              <span className="pixel-tag border-[#c58bf2]/60 text-[#c58bf2]">10 个结局（含隐藏）</span>
            </div>
          </div>
        </section>

        {/* 主体：左 = 存档 + 核心操作，右 = 两个入口 */}
        <div className="mt-4 grid gap-3 lg:grid-cols-[1.15fr_0.85fr]">
          {/* 左列 */}
          <div className="space-y-3">
            <section className="pixel-panel p-4" data-save-slot>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-bold tracking-[0.2em] text-muted">
                  <PixelIcon name="book" size={13} color="#8ba1b4" />
                  当前存档
                </h2>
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
                    {saveDifficulty && (
                      <span className="pixel-tag border-sea/60 text-sea">
                        难度 · {DIFFICULTY_BY_ID[saveDifficulty].label}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted">
                    最后保存：{new Date(save.updatedAt).toLocaleString('zh-CN', { hour12: false })}
                  </p>
                  <p className="text-[10px] text-[#5d7386]">继续游戏会从这里恢复天数、物资、三个人的状态与随机种子。</p>
                </div>
              ) : (
                <p className="py-4 text-center text-xs text-muted">暂无存档，点「新游戏」开始第一局。</p>
              )}
            </section>

            <section className="pixel-panel grid gap-2 p-4 sm:grid-cols-2" data-menu-actions>
              <button
                type="button"
                onClick={startNewGame}
                disabled={busy !== null}
                className="pixel-btn pixel-btn-primary py-2.5 text-sm"
                data-menu-new
              >
                <PixelIcon name="day" size={14} />
                新游戏
              </button>
              <button
                type="button"
                onClick={continueGame}
                disabled={busy !== null || loading || !save}
                className="pixel-btn py-2.5 text-sm"
                data-menu-continue
              >
                <PixelIcon name="raft" size={14} />
                {busy === 'continue' ? '读取中…' : '继续游戏'}
              </button>
              <button
                type="button"
                onClick={() => window.confirm('退出将清除登录状态（存档保留），确定吗？') && handleLogout()}
                disabled={busy !== null}
                className="pixel-btn pixel-btn-danger py-2.5 text-sm sm:col-span-2"
                data-menu-exit
              >
                退出
              </button>
              {error && <p className="text-center text-[11px] text-danger sm:col-span-2">{error}</p>}
            </section>
          </div>

          {/* 右列：两个新增入口 */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => router.push('/collection')}
              className="pixel-panel group flex w-full items-center gap-3 p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-amber"
              data-menu-collection
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center border-2 border-[#c58bf2]/60 bg-[#241a36]">
                <PixelIcon name="star" size={22} color="#c58bf2" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-sand">结局收录</span>
                <span className="mt-0.5 block text-[10px] leading-snug text-muted">
                  已解锁 {progress.unlocked} / {progress.total} · 打通一局自动记入
                </span>
              </span>
              <span className="story-hint shrink-0 text-[11px] text-amber">▶</span>
            </button>

            <button
              type="button"
              onClick={() => router.push('/characters')}
              className="pixel-panel group flex w-full items-center gap-3 p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-amber"
              data-menu-characters
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center border-2 border-sea/60 bg-[#12283a]">
                <PixelIcon name="morale" size={22} color="#55a8c2" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-sand">角色介绍</span>
                <span className="mt-0.5 block text-[10px] leading-snug text-muted">
                  {CAST.length} 名可选角色 · 每人一正一负两条能力
                </span>
              </span>
              <span className="story-hint shrink-0 text-[11px] text-amber">▶</span>
            </button>

            {/* 装饰：三个剪影，替代原先铺满屏的角色卡 */}
            <div className="pixel-panel-soft hidden items-end justify-center gap-2 overflow-hidden px-3 pt-3 sm:flex">
              {CAST.slice(0, 3).map((character, index) => (
                <div key={character.id} className="flex min-w-0 flex-col items-center opacity-80">
                  <CharacterAvatar
                    character={character}
                    size={index === 1 ? 76 : 64}
                    variant="full"
                    framed={false}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        <footer className="pt-6 text-center text-[10px] text-[#4f6373]">
          像素生存岛 · 课程设计 v4 · 每日随机行动 / 大量随机事件 / 三档难度 / 结局收录与隐藏结局
        </footer>
      </main>
    </>
  );
}
