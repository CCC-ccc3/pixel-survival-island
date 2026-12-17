'use client';

/**
 * 成就收集：一墙奖章。
 * 数据全部从「对局历史 + 结局收录」推导（见 src/game/achievements.ts），没有额外的表。
 */

import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import PixelBackdrop from '@/components/PixelBackdrop';
import PixelIcon from '@/components/PixelIcon';
import { ENDING_LIST } from '@/game/data/endings';
import { evaluateAchievements, type AchievementCtx } from '@/game/achievements';
import { fetchRunHistory } from '@/lib/api';
import { hasSession } from '@/lib/auth';
import { isEndingUnlocked, syncEndingCollection } from '@/lib/endingCollection';
import type { RunHistoryRecord } from '@/lib/types';

export default function AchievementsPage() {
  const router = useRouter();
  const [history, setHistory] = useState<RunHistoryRecord[]>([]);
  const [endings, setEndings] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.body.classList.add('backdrop-on');
    return () => document.body.classList.remove('backdrop-on');
  }, []);

  useEffect(() => {
    if (!hasSession()) {
      router.replace('/');
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await syncEndingCollection().catch(() => {});
        if (cancelled) return;
        setEndings(ENDING_LIST.filter((ending) => isEndingUnlocked(ending.id)).map((ending) => ending.id));
        const runs = await fetchRunHistory().catch(() => []);
        if (cancelled) return;
        setHistory(runs);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const ctx: AchievementCtx = useMemo(() => ({ history, endings }), [history, endings]);
  const list = useMemo(() => evaluateAchievements(ctx), [ctx]);
  const unlocked = list.filter((item) => item.unlockedAt).length;

  return (
    <>
      <PixelBackdrop weather="day" />
      <main className="mx-auto w-full max-w-4xl px-3 py-6 pb-24 sm:px-6" data-achievements>
        <header className="fx-page-in mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-line-soft pb-3">
          <div>
            <p className="eyebrow">奖章墙</p>
            <h1 className="mt-1 text-lg font-black tracking-[0.14em] text-sand">成就收集</h1>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => router.back()} className="pixel-btn px-3 py-1.5 text-[11px]">
              返回
            </button>
            <button type="button" onClick={() => router.push('/menu')} className="pixel-btn px-3 py-1.5 text-[11px]">
              主菜单
            </button>
          </div>
        </header>

        <section className="fx-rise-lg mb-4 border border-line bg-[#070b0f]/70 px-4 py-3" data-achievement-progress>
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] tracking-[0.18em] text-[#8e9ba5]">已获得</span>
            <span className="text-[13px] font-bold tabular-nums text-amber">
              {unlocked} <span className="text-[10px] text-[#5f6d77]">/ {list.length}</span>
            </span>
          </div>
          <div className="mt-2 h-1 bg-[#141c24]">
            <div
              className="h-full bg-amber transition-all duration-500"
              style={{ width: `${(unlocked / list.length) * 100}%` }}
            />
          </div>
        </section>

        <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3" data-achievement-grid>
          {list.map((item, index) => {
            const got = Boolean(item.unlockedAt);
            return (
              <article
                key={item.id}
                data-achievement-card={item.id}
                data-unlocked={got ? 'true' : 'false'}
                style={{ '--i': index } as CSSProperties}
                className={`fx-rise flex gap-3 border px-3 py-3 transition-colors ${
                  got ? 'border-line bg-[#0d1419]/85' : 'border-line-soft bg-[#070b0f]/60'
                }`}
              >
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center border"
                  style={{
                    borderColor: got ? `${item.color}88` : '#1b242c',
                    backgroundColor: got ? `${item.color}1f` : '#0a1015',
                  }}
                >
                  {got ? (
                    <PixelIcon name={item.icon} size={20} color={item.color} />
                  ) : (
                    /* 未解锁：留一个暗色剪影，让人知道这枚大概是什么 */
                    <PixelIcon name={item.icon} size={18} color="#2c363f" />
                  )}
                </div>

                <div className="min-w-0">
                  <p className={`truncate text-[12px] font-bold ${got ? 'text-sand' : 'text-[#6b7883]'}`}>
                    {got ? item.name : '？？？'}
                  </p>
                  <p className={`mt-0.5 text-[10.5px] leading-relaxed ${got ? 'text-[#7e8d99]' : 'text-[#59666f]'}`}>
                    {item.desc}
                  </p>
                  <p className="mt-1 text-[9px] tabular-nums text-[#4f5d67]">
                    {got
                      ? new Date(item.unlockedAt!).toLocaleString('zh-CN', {
                          hour12: false,
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : item.progress
                        ? `进度 ${item.progress.done} / ${item.progress.total}`
                        : '未解锁'}
                  </p>
                </div>
              </article>
            );
          })}
        </section>

        {!loading && history.length === 0 && (
          <p className="mt-4 text-center text-[10px] text-[#5f6d77]">
            还没有打完的局。先去玩一局，这里就会开始记。
          </p>
        )}
      </main>
    </>
  );
}
