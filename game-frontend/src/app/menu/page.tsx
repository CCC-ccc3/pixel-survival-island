'use client';

/**
 * 主菜单 v4.1：从「铺满卡片的控制台」收成一张单列封面。
 *
 * - 顶部只留品牌与账号，退出登录降为文字级操作；
 * - 中部是标题、一句设定与规模数据，不再用装饰性角色卡填满屏幕；
 * - 存档摘要是唯一一个带框的块，其余操作全部走细线列表；
 * - 「结局收录 / 角色介绍」仍是独立页面的入口，放在主操作下面。
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import PixelIcon from '@/components/PixelIcon';
import PixelBackdrop from '@/components/PixelBackdrop';
import { CAST, CHARACTER_BY_ID } from '@/game/data/characters';
import { DIFFICULTY_BY_ID, TOTAL_DAYS, type Difficulty, type GameState } from '@/game/state';
import { collectionProgress, isEndingUnlocked, syncEndingCollection } from '@/lib/endingCollection';
import { achievementCount } from '@/game/achievements';
import { ENDING_LIST } from '@/game/data/endings';
import { clearSession, getStoredUser, hasSession, saveUser } from '@/lib/auth';
import { deleteSave, fetchMe, fetchRunHistory, fetchSave, fetchSaves, isDemoMode, logout, ApiError, SLOT_COUNT } from '@/lib/api';
import { clearRun, getCurrentSlot, isUsableState, listRuns, saveRun, setCurrentSlot, type RunSnapshot } from '@/lib/runStore';
import type { SaveRecord, User } from '@/lib/types';

const ROUTE_TEXT: Record<'signal' | 'raft', string> = {
  signal: '求救信号线',
  raft: '自制木筏线',
};

export default function MenuPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [saves, setSaves] = useState<SaveRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'new' | 'continue' | 'delete' | 'logout' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const [progress, setProgress] = useState({ unlocked: 0, total: ENDING_LIST.length });
  const [achievements, setAchievements] = useState({ unlocked: 0, total: 12 });
  const [slotDifficulty, setSlotDifficulty] = useState<Record<number, Difficulty>>({});
  const [slotCrew, setSlotCrew] = useState<Record<number, string[]>>({});
  /** 本机实时快照（按槽位）：服务端存档只在「保存进度」时写，没保存就回菜单时它可能是旧的 */
  const [runs, setRuns] = useState<Array<{ slot: number; snapshot: RunSnapshot | null }>>([]);

  const loadSlots = useCallback(async () => {
    try {
      const [list] = await Promise.all([fetchSaves()]);
      setSaves(list);
      setRuns(listRuns());
      const diffs: Record<number, Difficulty> = {};
      const crews: Record<number, string[]> = {};
      for (const record of list) {
        try {
          const parsed = JSON.parse(record.stateJson) as GameState;
          diffs[record.slot ?? 1] = parsed.difficulty ?? 'normal';
          crews[record.slot ?? 1] = (parsed.crew ?? []).map(
            (member) => CHARACTER_BY_ID[member.id]?.name ?? member.id,
          );
        } catch {
          diffs[record.slot ?? 1] = 'normal';
          crews[record.slot ?? 1] = [];
        }
      }
      setSlotDifficulty(diffs);
      setSlotCrew(crews);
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
      .then(async () => {
        if (cancelled) return;
        setProgress(collectionProgress(ENDING_LIST.length));
        const runs = await fetchRunHistory().catch(() => []);
        if (cancelled) return;
        setAchievements(
          achievementCount({
            history: runs,
            endings: ENDING_LIST.filter((ending) => isEndingUnlocked(ending.id)).map((ending) => ending.id),
          }),
        );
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
      await loadSlots();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [router, loadSlots]);

  const startInSlot = (slot: number) => {
    if (busy) return;
    const view = slotViews.find((item) => item.slot === slot);
    if (view?.day != null && !window.confirm(`槽位 ${slot} 已有存档（第 ${view.day} 天），开始新游戏会覆盖它，确定吗？`)) return;
    setCurrentSlot(slot);
    // 先去选人页挑三个人、定队长、选难度，队伍定下来才创建存档
    router.push('/crew');
  };

  const continueSlot = async (slot: number) => {
    if (busy) return;
    setBusy('continue');
    setError(null);
    try {
      setCurrentSlot(slot);
      const record = await fetchSave(slot);
      const local = runs.find((item) => item.slot === slot)?.snapshot ?? null;
      // 本机快照更新：直接接着本机这一局（打完的局进 /game 后会自动转到结局页）
      if (
        local &&
        isUsableState(local.state) &&
        (!record || new Date(local.updatedAt).getTime() >= new Date(record.updatedAt).getTime())
      ) {
        saveRun(local.state, local.scene ?? null, slot);
        router.push('/game');
        return;
      }
      if (!record) throw new Error('这个槽位还没有存档');
      const parsed: unknown = JSON.parse(record.stateJson);
      if (!isUsableState(parsed)) throw new Error('这个存档已损坏或不兼容（旧版本剧本已重置）');
      const state = parsed;
      saveRun(state, null, slot);
      router.push('/game');
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取存档失败');
    } finally {
      setBusy(null);
    }
  };

  const removeSlot = async (slot: number) => {
    if (busy) return;
    if (!window.confirm(`删除槽位 ${slot} 的存档？本机进度也会一起清掉。`)) return;
    setBusy('delete');
    try {
      await deleteSave(slot);
      clearRun(slot);
      await loadSlots();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除存档失败');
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

  // 三个槽位各有一份「服务端存档 + 本机快照」，谁新用谁
  const slotViews = useMemo(() => {
    return Array.from({ length: SLOT_COUNT }, (_, index) => {
      const slot = index + 1;
      const record = saves.find((item) => (item.slot ?? 1) === slot) ?? null;
      const local = runs.find((item) => item.slot === slot)?.snapshot ?? null;
      const localNewer = Boolean(
        local && (!record || new Date(local.updatedAt).getTime() > new Date(record.updatedAt).getTime()),
      );
      const fromLocal = localNewer && local;
      const localCrewNames = local
        ? (local.state.crew ?? []).map((member) => CHARACTER_BY_ID[member.id]?.name ?? member.id)
        : [];
      return {
        slot,
        // 第 10 夜结算后 day 会进位到 11，展示时压回 10，免得出现「Day 11 / 10」
        day: fromLocal ? Math.min(local!.state.day, TOTAL_DAYS) : record ? Math.min(record.day, TOTAL_DAYS) : null,
        phase: fromLocal ? local!.state.phase : record ? record.phase : null,
        route: fromLocal ? local!.state.route : record ? record.route : null,
        difficulty: fromLocal
          ? local!.state.difficulty ?? 'normal'
          : record
            ? slotDifficulty[slot] ?? 'normal'
            : null,
        crewNames: fromLocal ? localCrewNames : record ? slotCrew[slot] ?? [] : [],
        updatedAt: fromLocal ? local!.updatedAt : record ? record.updatedAt : null,
        localNewer,
      };
    });
  }, [saves, runs, slotDifficulty, slotCrew]);

  const activeSlot = getCurrentSlot();

  const formatTime = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString('zh-CN', {
          hour12: false,
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';

  return (
    <>
      <PixelBackdrop weather="storm" />
      {/* 左侧压一层渐变，标题与段落不用靠加深底色也能读清 */}
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[linear-gradient(96deg,rgba(4,6,9,0.82)_0%,rgba(4,6,9,0.44)_52%,rgba(4,6,9,0.1)_82%,transparent_100%)]" />
      <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-5 py-6 pb-24 sm:px-8 sm:pb-12">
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
          <section className="fx-page-in" data-menu-hero>
            <div className="flex items-center gap-2.5">
              <span className="fx-glow h-1 w-1 bg-amber" />
              <p className="eyebrow">距风暴登陆，还有 {TOTAL_DAYS} 天</p>
            </div>

            <h1 className="font-display fx-title-in mt-4 text-[40px] font-black leading-[1.08] tracking-[0.08em] text-sand sm:text-5xl">
              奶岛生存
            </h1>

            <p className="mt-4 max-w-xl text-[12.5px] leading-[1.95] text-[#b3bec7]">
              每天能做什么都是随机的，能派谁去也要看他们还听不听你的。
              带着三人的小队，在风暴登陆前活下去。
            </p>

            <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1.5 border-t border-line-soft pt-3.5">
              {[`${TOTAL_DAYS} 天`, '70 张行动卡', '58 个随机事件', '3 档难度', '10 个结局'].map((item, index) => (
                <span key={item} className="text-[11px] text-[#8e9ba5]">
                  {index > 0 && <span className="mx-2 hidden text-[#3f4a53] sm:inline">·</span>}
                  {item}
                </span>
              ))}
            </div>
          </section>

          {/* 三个存档槽 */}
          <section className="mt-8 space-y-2" data-save-slot>
            <div className="flex items-baseline justify-between">
              <span className="eyebrow">存档槽 · {SLOT_COUNT} 个</span>
              <span className="text-[10px] text-[#5f6d77]">
                {loading ? '读取中…' : `已用 ${slotViews.filter((item) => item.day !== null).length} 个`}
              </span>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              {slotViews.map((view, index) => {
                const filled = view.day !== null;
                const isActive = view.slot === activeSlot && filled;
                return (
                  <div
                    key={view.slot}
                    data-slot-card={view.slot}
                    data-slot-filled={filled ? '1' : '0'}
                    style={{ '--i': index } as CSSProperties}
                    className={`fx-rise border px-3 py-2.5 ${
                      isActive ? 'border-amber/60 bg-[#141c24]' : 'border-line bg-[#070b0f]/70'
                    }`}
                  >
                    <div className="flex items-baseline justify-between">
                      <p className="text-[11px] font-bold tracking-[0.16em] text-sand">槽位 {view.slot}</p>
                      {isActive && <span className="text-[9px] tracking-[0.16em] text-amber">当前</span>}
                    </div>

                    {filled ? (
                      <>
                        <p className="mt-1 text-[12px] tabular-nums text-[#c9c4ba]">
                          <span className="tabular-nums">第 {view.day} 天</span> <span className="text-[#5f6d77]">/ {TOTAL_DAYS}</span>
                          <span className="ml-2 text-[10px] text-[#8e9ba5]">
                            {view.phase === 'night' ? '夜晚' : view.phase === 'ending' ? '已结束' : '白天'}
                          </span>
                        </p>
                        <p className="mt-0.5 truncate text-[10px] text-[#8e9ba5]" data-slot-crew>
                          队伍：{view.crewNames.length ? view.crewNames.join(' / ') : '—'}
                        </p>
                        <p className="mt-0.5 truncate text-[10px] text-[#6f7d87]">
                          路线：{view.route ? ROUTE_TEXT[view.route] : '未选路线'}
                          {view.difficulty ? ` · ${DIFFICULTY_BY_ID[view.difficulty].label}` : ''}
                          {view.localNewer ? ' · 本机较新' : ''}
                        </p>
                        <p className="mt-0.5 text-[9px] tabular-nums text-[#4f5d67]">{formatTime(view.updatedAt)}</p>
                      </>
                    ) : (
                      <p className="mt-1 text-[11px] text-[#5f6d77]">空槽位</p>
                    )}

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {filled && (
                        <button
                          type="button"
                          onClick={() => void continueSlot(view.slot)}
                          disabled={busy !== null}
                          className="pixel-btn px-2 py-1 text-[10px]"
                          data-slot-continue={view.slot}
                        >
                          继续
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startInSlot(view.slot)}
                        disabled={busy !== null}
                        className="pixel-btn px-2 py-1 text-[10px]"
                        data-slot-new={view.slot}
                      >
                        {filled ? '重开' : '新开局'}
                      </button>
                      {filled && (
                        <button
                          type="button"
                          onClick={() => void removeSlot(view.slot)}
                          disabled={busy !== null}
                          className="px-2 py-1 text-[10px] text-[#8e9ba5] transition-colors hover:text-danger disabled:opacity-40"
                          data-slot-delete={view.slot}
                        >
                          删除
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 入口：新开局与继续在各槽位卡上，这里只留档案与资料 */}
          <section className="mt-3 space-y-2" data-menu-actions>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => router.push('/collection')}
                style={{ '--i': 0 } as CSSProperties}
                className="group fx-rise fx-press flex items-center justify-between gap-3 border border-line bg-[#0a0f14]/60 px-4 py-3 text-left hover:border-[#43545f] hover:bg-[#0e151b]"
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
                onClick={() => router.push('/achievements')}
                style={{ '--i': 1 } as CSSProperties}
                className="group fx-rise fx-press flex items-center justify-between gap-3 border border-line bg-[#0a0f14]/60 px-4 py-3 text-left hover:border-[#43545f] hover:bg-[#0e151b]"
                data-menu-achievements
              >
                <span className="flex items-center gap-2.5">
                  <PixelIcon name="book" size={12} color="#d0a05c" />
                  <span className="text-[12px] text-sand">成就收集</span>
                </span>
                <span className="text-[10px] tabular-nums text-[#66747e]">
                  {achievements.unlocked} / {achievements.total}
                </span>
              </button>

              <button
                type="button"
                onClick={() => router.push('/characters')}
                style={{ '--i': 2 } as CSSProperties}
                className="group fx-rise fx-press flex items-center justify-between gap-3 border border-line bg-[#0a0f14]/60 px-4 py-3 text-left hover:border-[#43545f] hover:bg-[#0e151b]"
                data-menu-characters
              >
                <span className="flex items-center gap-2.5">
                  <PixelIcon name="san" size={12} color="#6b93a8" />
                  <span className="text-[12px] text-sand">角色介绍</span>
                </span>
                <span className="text-[10px] tabular-nums text-[#66747e]">{CAST.length} 名</span>
              </button>

              <button
                type="button"
                onClick={() => router.push('/rules')}
                style={{ '--i': 3 } as CSSProperties}
                className="group fx-rise fx-press flex items-center justify-between gap-3 border border-line bg-[#0a0f14]/60 px-4 py-3 text-left hover:border-[#43545f] hover:bg-[#0e151b]"
                data-menu-rules
              >
                <span className="flex items-center gap-2.5">
                  <PixelIcon name="water" size={12} color="#8fb2c6" />
                  <span className="text-[12px] text-sand">玩法说明</span>
                </span>
                <span className="text-[10px] tabular-nums text-[#66747e]">数值</span>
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

        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3 text-[9px] tracking-[0.2em] text-[#46535c]">
          <span>奶岛生存 · v5</span>
          <span>MILK ISLAND</span>
        </footer>
      </main>
    </>
  );
}
