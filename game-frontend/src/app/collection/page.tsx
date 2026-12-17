'use client';

/**
 * 结局收录：网格卡片，已解锁显示名字 + 小插图 + 一句话简介；
 * 未解锁灰化、锁图标 / 问号、文字隐藏。
 * 解锁状态以账号为准（存后端），本地缓存先渲染，进页面后再与服务端对齐。
 */

import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import PixelIcon from '@/components/PixelIcon';
import PixelBackdrop from '@/components/PixelBackdrop';
import { ENDING_HINTS, ENDING_LIST, TIER_LABEL } from '@/game/data/endings';
import { ENDING_ILLUST, FALLBACK_ILLUST } from '@/game/data/illusts';
import { asset } from '@/lib/asset';
import { hasSession } from '@/lib/auth';
import { isEndingUnlocked, syncEndingCollection } from '@/lib/endingCollection';
import { DIFFICULTY_BY_ID, TOTAL_DAYS, type EndingId, type EndingTier } from '@/game/state';
import { fetchRunHistory } from '@/lib/api';
import type { RunHistoryRecord } from '@/lib/types';

const TIER_COLOR: Record<EndingTier, string> = {
  good: '#6fbf73',
  regret: '#e0a04c',
  bad: '#c74a3f',
  secret: '#c58bf2',
};

const SECRET_GRAD = 'linear-gradient(135deg, #2a1d3f 0%, #3d2a55 55%, #1b1230 100%)';

export default function CollectionPage() {
  const router = useRouter();
  const [unlocked, setUnlocked] = useState<Set<string>>(new Set());
  const [source, setSource] = useState<'local' | 'server'>('local');
  const [history, setHistory] = useState<RunHistoryRecord[]>([]);

  useEffect(() => {
    document.body.classList.add('backdrop-on');
    return () => document.body.classList.remove('backdrop-on');
  }, []);

  // 结局时间线：最近 30 局，读不到就当作空（演示模式会走本地兜底）
  useEffect(() => {
    void fetchRunHistory()
      .then((list) => setHistory(list))
      .catch(() => setHistory([]));
  }, []);

  useEffect(() => {
    if (!hasSession()) {
      router.replace('/');
      return;
    }
    let cancelled = false;
    const sync = () => setUnlocked(new Set(ENDING_LIST.filter((e) => isEndingUnlocked(e.id)).map((e) => e.id)));
    // 先按本地缓存渲染，避免等网络时整页都是锁
    sync();
    window.addEventListener('psi:ending-unlock', sync);
    window.addEventListener('storage', sync);

    // 再与账号同步：服务端的记录并进本地，本地多出来的补推上去
    void syncEndingCollection()
      .then((result) => {
        if (cancelled) return;
        sync();
        setSource(result.source);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.removeEventListener('psi:ending-unlock', sync);
      window.removeEventListener('storage', sync);
    };
  }, [router]);

  const count = unlocked.size;
  const total = ENDING_LIST.length;
  const pct = total ? Math.round((count / total) * 100) : 0;

  return (
    <>
      <PixelBackdrop weather="day" />
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[#05080b]/45" />
      <main className="mx-auto w-full max-w-5xl px-3 py-6 pb-24 sm:px-6 sm:pb-12">
        {/* 页头 */}
        <header className="fx-page-in mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-line-soft pb-3">
          <div>
            <p className="eyebrow">结局档案</p>
            <h1 className="font-display fx-title-in mt-1.5 text-[26px] font-black tracking-[0.1em] text-sand sm:text-3xl">
              结局收录
            </h1>
          </div>
          <button type="button" onClick={() => router.push('/menu')} className="pixel-btn px-3 py-1.5 text-[11px]">
            ← 返回菜单
          </button>
        </header>

        {/* 进度条 */}
        <section className="pixel-panel fx-rise-lg mb-5 px-3.5 py-3" data-collection-progress data-collection-source={source}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="eyebrow">收录进度</h2>
            <p className="text-sm font-bold tabular-nums text-amber">
              {count} <span className="text-[11px] font-normal text-[#66747e]">/ {total} · {pct}%</span>
            </p>
          </div>
          <div className="mt-2 h-2 w-full bg-white/5">
            <div
              className="h-full bg-amber transition-[width] duration-500"
              style={{ width: `${pct}%` }}
              data-progress-fill
            />
          </div>
        </section>

        {/* 卡片网格 */}
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4" data-ending-grid>
          {ENDING_LIST.map((ending, index) => {
            const isOpen = unlocked.has(ending.id);
            const tier = (ending.tier ?? 'bad') as EndingTier;
            const accent = TIER_COLOR[tier];
            const illust = ENDING_ILLUST[ending.id as EndingId] ?? ending.illust ?? FALLBACK_ILLUST;
            const isSecret = Boolean(ending.secret);
            return (
              <article
                key={ending.id}
                data-ending-card={ending.id}
                data-unlocked={isOpen ? 'true' : 'false'}
                className="pixel-panel fx-rise relative flex flex-col overflow-hidden transition-colors hover:border-[#43545f]"
                style={
                  {
                    '--i': index,
                    ...(!isOpen ? { filter: 'grayscale(1) brightness(0.62)' } : { borderColor: `${accent}88` }),
                  } as unknown as CSSProperties
                }
              >
                {/* 插图 */}
                <div
                  className="relative aspect-[16/10] w-full overflow-hidden border-b-2 border-line-soft bg-[#0a1119]"
                  style={!isOpen && isSecret ? { background: SECRET_GRAD } : undefined}
                >
                  {isOpen ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={asset(`/images/illust/${illust}-thumb.webp`)}
                      alt={`${ending.title}插图`}
                      data-ending-illust={ending.id}
                      className="h-full w-full object-cover"
                      style={{ imageRendering: 'pixelated' }}
                      draggable={false}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <span className="select-none text-4xl font-black text-[#3a4a5c]" aria-hidden>?</span>
                    </div>
                  )}
                  {isOpen && (
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a1119]/70 via-transparent to-transparent" />
                  )}
                  {/* 状态角标 */}
                  <span
                    className="absolute right-1.5 top-1.5 flex items-center gap-1 border px-1.5 py-0.5 text-[9px] font-bold tracking-wider"
                    style={{
                      color: isOpen ? accent : '#8ba1b4',
                      borderColor: isOpen ? accent : '#2b3f52',
                      backgroundColor: 'rgba(10,17,25,0.86)',
                    }}
                  >
                    <PixelIcon name={isOpen ? 'star' : 'lock'} size={10} color={isOpen ? accent : '#8ba1b4'} />
                    {isOpen ? '已解锁' : '未解锁'}
                  </span>
                </div>

                {/* 文字 */}
                <div className="flex min-h-[88px] flex-1 flex-col gap-1 p-2.5">
                  {isOpen ? (
                    <>
                      <p className="text-[9px] tracking-[0.2em]" style={{ color: accent }}>
                        {TIER_LABEL[tier]}
                      </p>
                      <h3 className="text-[13px] font-bold leading-tight text-sand" data-ending-title>
                        {ending.title}
                      </h3>
                      <p className="mt-auto text-[10px] leading-snug text-[#8fb2c6]" data-ending-desc>
                        {ending.desc ?? ending.subtitle}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-[9px] tracking-[0.2em] text-[#6f8395]">
                        {isSecret ? '??? · 隐藏' : '???'}
                      </p>
                      <h3 className="text-[13px] font-bold leading-tight text-[#7b8c9c]" data-ending-title>
                        {isSecret ? '？？？' : '尚未解锁'}
                      </h3>
                      <p className="mt-auto text-[10px] leading-snug text-[#5d7386]" data-ending-desc>
                        {isSecret
                          ? '这个结局不会给任何提示。'
                          : unlocked.size > 0
                            ? `线索：${ENDING_HINTS[ending.id as EndingId] ?? '还需要再走远一点。'}`
                            : '打通对应的一局，才会显出内容。'}
                      </p>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </section>

        <footer className="pt-6 text-center text-[10px] text-[#4f6373]">
          共 {total} 个结局 · 隐藏结局 {ENDING_LIST.filter((e) => e.secret).length} 个
        </footer>

        {/* 结局时间线：每局一条，和上面的「收录」互补 —— 收录看有没有，这里看怎么打的 */}
        <section className="mt-5" data-run-timeline>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <span className="eyebrow">结局时间线</span>
            <span className="text-[10px] text-[#5f6d77]">
              {history.length ? `最近 ${history.length} 局 · 新的在前` : '还没有记录'}
            </span>
          </div>
          {history.length === 0 ? (
            <p className="border border-line-soft bg-[#080d12]/60 px-3 py-2.5 text-[11px] text-[#5f6d77]">
              打通一局之后，这里会记下是哪一局、什么结局、活下来几个。
            </p>
          ) : (
            <ol className="space-y-1.5">
              {history.map((item) => {
                const ending = ENDING_LIST.find((entry) => entry.id === item.endingId);
                const color = ending ? TIER_COLOR[ending.tier] : '#8e9ba5';
                return (
                  <li
                    key={item.id}
                    data-history-row
                    className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border border-line-soft bg-[#080d12]/60 px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="tabular-nums text-[10px] text-[#4f5d67]">
                      {new Date(item.finishedAt).toLocaleString('zh-CN', {
                        hour12: false,
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span className="text-[10px] text-[#4f5d67]">槽位 {item.slot}</span>
                    <span className="font-bold" style={{ color }}>
                      {ending?.title ?? item.endingId}
                    </span>
                    <span className="text-[#8e9ba5] tabular-nums">Day {Math.min(item.day, TOTAL_DAYS)}</span>
                    <span className="text-[#8e9ba5] tabular-nums">活下来 {item.alive} / 3</span>
                    <span className="text-[10px] text-[#5f6d77]">
                      {DIFFICULTY_BY_ID[item.difficulty ?? 'normal']?.label ?? item.difficulty}
                      {item.route ? ` · ${item.route === 'signal' ? '信号线' : '木筏线'}` : ' · 未选路线'}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </main>
    </>
  );
}
