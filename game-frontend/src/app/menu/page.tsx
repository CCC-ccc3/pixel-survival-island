'use client';

/**
 * 主菜单 v4.1：从「铺满卡片的控制台」收成一张单列封面。
 *
 * - 顶部只留品牌与账号，退出登录降为文字级操作；
 * - 中部是标题、一句设定与规模数据，不再用装饰性角色卡填满屏幕；
 * - 存档摘要是唯一一个带框的块，其余操作全部走细线列表；
 * - 「结局收录 / 角色介绍」仍是独立页面的入口，放在主操作下面。
 */

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import PixelIcon from '@/components/PixelIcon';
import PixelBackdrop from '@/components/PixelBackdrop';
import { CAST } from '@/game/data/characters';
import { DIFFICULTY_BY_ID, TOTAL_DAYS, type Difficulty, type GameState } from '@/game/state';
import { collectionProgress, syncEndingCollection } from '@/lib/endingCollection';
import { ENDING_LIST } from '@/game/data/endings';
import { clearSession, getStoredUser, hasSession, saveUser } from '@/lib/auth';
import { fetchMe, fetchSave, isDemoMode, logout, ApiError } from '@/lib/api';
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
    // 组件卸载（比如已经点进「结局收录 / 角色介绍」）之后，这次请求的结果不能再改全局状态：
    // 早先这里只要 fetchMe 失败就 clearSession + 跳登录页，跳转过程中正好撞上就会被踢出去。
    let cancelled = false;
    // 收录进度先按本地显示，再与服务端对齐（多设备/换浏览器时才需要等这一下）
    void syncEndingCollection()
      .then(() => {
        if (!cancelled) setProgress(collectionProgress(ENDING_LIST.length));
      })
      .catch(() => {});
    (async () => {
      try {
        const me = await fetchMe();
        if (cancelled) return;
        setUser(me);
        saveUser(me);
      } catch (err) {
        if (cancelled) return;
        // 只有「明确 401」才算登录失效；网络抖动不该清掉这个会话
        if (err instanceof ApiError && err.status === 401) {
          clearSession();
          router.replace('/');
          return;
        }
        setError(err instanceof Error ? err.message : '读取账号信息失败');
      }
      if (cancelled) return;
      await loadSave();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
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

  const savedAt = save
    ? new Date(save.updatedAt).toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <>
      <PixelBackdrop weather="storm" />
      {/* 左侧压一层渐变，标题与段落不用靠加深底色也能读清 */}
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[linear-gradient(96deg,rgba(4,6,9,0.82)_0%,rgba(4,6,9,0.44)_52%,rgba(4,6,9,0.1)_82%,transparent_100%)]" />
      <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-5 py-6 pb-24 sm:px-8 sm:pb-6">
        {/* 顶栏：账号在最右，退出降为文字级 */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-[13px] font-bold tracking-[0.34em] text-sand">奶岛生存</span>
            <span className="hidden text-[9px] tracking-[0.26em] text-[#4d5a63] sm:inline">MILK ISLAND</span>
          </div>

          <div className="flex items-center gap-3">
            {demo && (
              <span className="text-[9px] tracking-[0.2em] text-amber/80" title="Spring Boot 未启动，当前使用本地演示后端">
                本地演示模式
              </span>
            )}
            <div className="flex items-center gap-2">
              <span className="max-w-[160px] truncate text-[11px] text-[#b3bec7]">{user ? user.username : '…'}</span>
            </div>
            <span className="h-3 w-px bg-line" />
            <button
              type="button"
              onClick={() => window.confirm('退出将清除登录状态（存档保留），确定吗？') && handleLogout()}
              disabled={busy !== null}
              className="text-[10px] tracking-[0.16em] text-[#66747e] transition-colors hover:text-danger disabled:opacity-40"
              data-menu-exit
            >
              退出登录
            </button>
          </div>
        </header>

        <div className="flex flex-1 flex-col justify-center py-10 lg:py-12">
          {/* 标题封面 */}
          <section data-menu-hero>
            <div className="flex items-center gap-2.5">
              <span className="h-1 w-1 animate-pulse bg-amber" />
              <p className="eyebrow">距风暴登陆，还有 12 天</p>
            </div>

            <h1 className="font-display mt-4 text-[40px] font-black leading-[1.08] tracking-[0.08em] text-sand sm:text-5xl">
              奶岛生存
            </h1>

            <p className="mt-4 max-w-xl text-[12.5px] leading-[1.95] text-[#b3bec7]">
              每天能做什么都是随机的，能派谁去也要看他们还听不听你的。
              先挑三个人、定一名队长、选一个难度 —— 或者，试着找出那条不打算离开的路。
            </p>

            <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1.5 border-t border-line-soft pt-3.5">
              {['12 天', '70 张行动卡', '58 个随机事件', '3 档难度', '10 个结局'].map((item, index) => (
                <span key={item} className="text-[11px] text-[#8e9ba5]">
                  {index > 0 && <span className="mx-2 hidden text-[#3f4a53] sm:inline">·</span>}
                  {item}
                </span>
              ))}
            </div>
          </section>

          {/* 存档摘要：全页唯一的框 */}
          <section className="mt-8 border border-line bg-[#070b0f]/70 px-4 py-2.5" data-save-slot>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-3">
                <span className="eyebrow">当前存档</span>
                {loading ? (
                  <span className="text-[11px] text-[#5f6d77]">读取中…</span>
                ) : save ? (
                  <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-[12px] text-sand">
                    <span className="tabular-nums">
                      Day {save.day} <span className="text-[#5f6d77]">/ {TOTAL_DAYS}</span>
                    </span>
                    <span className="h-2 w-px bg-line" />
                    <span className="text-[#a8b4bd]">
                      {save.phase === 'night' ? '夜晚' : save.phase === 'ending' ? '已结束' : '白天'}
                    </span>
                    {save.route && (
                      <>
                        <span className="h-2 w-px bg-line" />
                        <span className="text-[#a8b4bd]">{ROUTE_TEXT[save.route]}</span>
                      </>
                    )}
                    {saveDifficulty && (
                      <>
                        <span className="h-2 w-px bg-line" />
                        <span className="text-[#a8b4bd]">{DIFFICULTY_BY_ID[saveDifficulty].label}难度</span>
                      </>
                    )}
                  </span>
                ) : (
                  <span className="text-[11px] text-[#5f6d77]">还没有存档</span>
                )}
              </div>
              {save && savedAt && <span className="text-[10px] tabular-nums text-[#55636d]">{savedAt} 保存</span>}
            </div>
          </section>

          {/* 主操作 */}
          <section className="mt-3 space-y-2" data-menu-actions>
            <button
              type="button"
              onClick={startNewGame}
              disabled={busy !== null}
              className="pixel-btn pixel-btn-primary w-full py-3 text-[13px]"
              data-menu-new
            >
              新游戏
            </button>

            <button
              type="button"
              onClick={continueGame}
              disabled={busy !== null || loading || !save}
              className="pixel-btn w-full justify-between px-4 py-3 text-[13px]"
              data-menu-continue
            >
              <span>{busy === 'continue' ? '读取中…' : '继续游戏'}</span>
              <span className="text-[10px] tracking-[0.16em] text-[#66747e]">
                {save ? `DAY ${save.day}` : '无存档'}
              </span>
            </button>

            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => router.push('/collection')}
                className="group flex items-center justify-between gap-3 border border-line bg-[#0a0f14]/60 px-4 py-3 text-left transition-colors hover:border-[#43545f] hover:bg-[#0e151b]"
                data-menu-collection
              >
                <span className="flex items-center gap-2.5">
                  <PixelIcon name="star" size={12} color="#8b7aa8" />
                  <span className="text-[12px] text-sand">结局收录</span>
                </span>
                <span className="text-[10px] tabular-nums text-[#66747e]">
                  已解锁 {progress.unlocked} / {progress.total}
                </span>
              </button>

              <button
                type="button"
                onClick={() => router.push('/characters')}
                className="group flex items-center justify-between gap-3 border border-line bg-[#0a0f14]/60 px-4 py-3 text-left transition-colors hover:border-[#43545f] hover:bg-[#0e151b]"
                data-menu-characters
              >
                <span className="flex items-center gap-2.5">
                  <PixelIcon name="morale" size={12} color="#6b93a8" />
                  <span className="text-[12px] text-sand">角色介绍</span>
                </span>
                <span className="text-[10px] tabular-nums text-[#66747e]">{CAST.length} 名</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.confirm('退出将清除登录状态（存档保留），确定吗？') && handleLogout()}
              disabled={busy !== null}
              className="w-full py-2.5 text-[11px] tracking-[0.2em] text-[#5f6d77] transition-colors hover:text-danger disabled:opacity-40"
              data-menu-exit-secondary
            >
              退出
            </button>

            {error && <p className="pt-1 text-center text-[11px] text-danger">{error}</p>}
          </section>

          <p className="mt-6 text-[10px] leading-relaxed text-[#5b6871]">
            提醒：存档挂在这个账号下，每局只有一条。打通一局会自动记入结局收录，进度存在这台设备上。
          </p>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3 text-[9px] tracking-[0.2em] text-[#46535c]">
          <span>奶岛生存 · v4</span>
          <span>每日随机行动 / 大量随机事件 / 三档难度 / 隐藏结局</span>
        </footer>
      </main>
    </>
  );
}
