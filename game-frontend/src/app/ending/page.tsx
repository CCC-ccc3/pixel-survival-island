'use client';

/**
 * 结局页：好 / 遗憾 / 坏三档。
 *
 * 档位不是写死的，而是按「活下来几个人」算出来的：
 *   好结局   三个人一起逃出去
 *   遗憾结局 有人没撑住，剩下的逃出去了
 *   坏结局   一个都没剩
 * 所以同一个结局 id 在不同一局里可能落在不同档位上。
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import CharacterAvatar from '@/components/CharacterAvatar';
import PixelIcon from '@/components/PixelIcon';
import PixelBackdrop from '@/components/PixelBackdrop';
import ComicSequence from '@/components/ComicSequence';
import { CHARACTER_BY_ID, crewOf } from '@/game/data/characters';
import { ROUTE_LABEL } from '@/game/data/days';
import { TIER_EN, TIER_LABEL } from '@/game/data/endings';
import { describeEnding } from '@/game/engine';
import { asset } from '@/lib/asset';
import { loadRun } from '@/lib/runStore';
import { hasSession } from '@/lib/auth';
import { unlockEnding } from '@/lib/endingCollection';
import { postRunHistory } from '@/lib/api';
import { getCurrentSlot } from '@/lib/runStore';
import { DIFFICULTY_BY_ID, captainOf, originalCaptainAlive, TOTAL_DAYS, type EndingId, type EndingTier, type GameState } from '@/game/state';
import { endingComic } from '@/game/data/comics';

interface EndingView {
  id: string;
  title: string;
  tier: EndingTier;
  subtitle: string;
  text: string;
  illust: string;
  alive: number;
  crew: Array<{ name: string; san: number; hp: number; alive: boolean; captain: boolean; statuses: string[] }>;
}

const TIER_COLOR: Record<EndingTier, string> = {
  good: '#6fbf73',
  regret: '#e0a04c',
  bad: '#c74a3f',
  secret: '#c58bf2',
};

/** 档位说明要按「活下来几个人」分支，否则 3/3 全员活着却写「有人留在了岛上」会自相矛盾 */
function tierText(tier: EndingTier, alive: number): string {
  if (tier === 'secret') return '没有船，也没有告别。三个人把这座岛过成了一辈子 —— 隐藏结局已收录。';
  if (tier === 'good') return '三个人一起上了船。目标完成了。';
  if (tier === 'bad') return '一个都没剩。风暴过后，这座岛什么都没留下。';
  if (alive >= 3) return '三个人都还在，但谁也没走成 —— 岛把所有人都留下了。';
  if (alive > 0) return '有人留在了岛上。剩下的人逃出去了 —— 这算赢，但没人会这么说。';
  return '没有人回来。';
}

export default function EndingPage() {
  const router = useRouter();
  const [state, setState] = useState<GameState | null>(null);
  const [ending, setEnding] = useState<EndingView | null>(null);
  const [busy, setBusy] = useState(false);
  /** 结局漫画：每局只播一次（同一颗种子刷新不重播），随时可跳过 */
  const [showComic, setShowComic] = useState(false);

  useEffect(() => {
    document.body.classList.add('backdrop-on');
    return () => document.body.classList.remove('backdrop-on');
  }, []);

  useEffect(() => {
    if (!hasSession()) {
      router.replace('/');
      return;
    }
    const snapshot = loadRun();
    if (!snapshot) {
      router.replace('/menu');
      return;
    }
    setState(snapshot.state);
    const view = describeEnding(snapshot.state) as EndingView;
    setEnding(view);
    const comicKey = `psi.endingComic.${snapshot.state.seed}`;
    if (endingComic(view.id) && sessionStorage.getItem(comicKey) !== '1') {
      setShowComic(true);
    }
    // 一局打完：按结局 id 解锁。先写本地让页面立刻可见，再异步同步到账号（失败也不影响本局结算）。
    void unlockEnding(view.id as EndingId).catch(() => {});

    // 结局时间线：每局记一条，同一颗种子只记一次（结局页刷新不会重复写）
    const historyKey = `psi.history.${snapshot.state.seed}`;
    if (window.localStorage.getItem(historyKey) !== '1') {
      window.localStorage.setItem(historyKey, '1');
      void postRunHistory({
        endingId: view.id,
        day: Math.min(snapshot.state.day, TOTAL_DAYS),
        alive: view.alive,
        difficulty: snapshot.state.difficulty ?? 'normal',
        route: snapshot.state.route,
        slot: getCurrentSlot(),
      }).catch(() => {});
    }
  }, [router]);

  const restart = () => {
    if (busy) return;
    setBusy(true);
    router.push('/crew');
  };

  const comicScript = useMemo(() => (ending ? endingComic(ending.id) : null), [ending]);
  const closeComic = () => {
    if (state) sessionStorage.setItem(`psi.endingComic.${state.seed}`, '1');
    setShowComic(false);
  };

  if (!state || !ending) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-xs tracking-[0.3em] text-muted">正在结算…</p>
      </main>
    );
  }

  const accent = TIER_COLOR[ending.tier];
  // 队长阵亡后由活人里 SAN 最高者接手：结局页也要跟着换人，
  // 否则游玩中叫「代队长」，到了复盘还把一个阵亡的人标成「队长」。
  const acting = captainOf(state);
  const captainGone = !originalCaptainAlive(state);

  return (
    <>
      <PixelBackdrop weather={ending.tier === 'good' || ending.tier === 'secret' ? 'day' : 'storm'} />
      {showComic && comicScript && (
        <ComicSequence
          script={comicScript}
          onDone={closeComic}
          rootAttr="data-ending-comic"
          panelAttr="data-ending-panel"
          skipLabel="跳过 ▸"
          ariaLabel={`结局画面：${comicScript.title}`}
        />
      )}
      <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-start px-4 pt-10 pb-16 lg:justify-center">
        <div className="pixel-panel shrink-0 overflow-hidden">
          {/* 结局插图 */}
          <div className="relative h-44 w-full overflow-hidden border-b-2 border-line-soft bg-[#0a1119] sm:h-56">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={asset(`/images/illust/${ending.illust}.webp`)}
              alt=""
              className="h-full w-full object-cover"
              style={{ imageRendering: 'pixelated', filter: 'brightness(1.55) contrast(1.08) saturate(1.05)' }}
              draggable={false}
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-panel/95 via-panel/10 to-transparent" />
          </div>

          <div
            className="border-b-2 px-5 py-4 sm:px-7"
            style={{ borderColor: accent, backgroundColor: `${accent}14` }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="border px-2 py-0.5 text-[10px] font-bold tracking-[0.25em]"
                style={{ color: accent, borderColor: accent }}
              >
                {TIER_EN[ending.tier]}
              </span>
              <span className="pixel-tag">{TIER_LABEL[ending.tier]}</span>
              <span className="pixel-tag">活下来 {ending.alive} / 3</span>
              <span className="text-[10px] tracking-wider text-muted">撑到第 {Math.min(state.day, TOTAL_DAYS)} 天</span>
            </div>
            <h1 className="text-shadow-hard mt-2 text-3xl font-black tracking-[0.12em]" style={{ color: accent }}>
              {ending.title}
            </h1>
            <p className="mt-1 text-[11px] tracking-[0.15em] text-muted">{ending.subtitle}</p>
          </div>

          <div className="px-5 py-5 sm:px-7">
            <p className="whitespace-pre-line text-[13px] leading-[2] text-[#d9d2c2]">{ending.text}</p>

            <div className="pixel-divider my-5" />

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[
                { label: '天数', value: `${Math.min(state.day, TOTAL_DAYS)} / ${TOTAL_DAYS} 天` },
                { label: '活下来', value: `${ending.alive} / 3 人` },
                { label: '路线', value: state.route ? ROUTE_LABEL[state.route] : '未选定' },
                { label: captainGone ? '代队长' : '队长', value: CHARACTER_BY_ID[acting.id]?.name ?? '—' },
                { label: '难度', value: DIFFICULTY_BY_ID[state.difficulty ?? 'normal'].label },
              ].map((item) => (
                <div key={item.label} className="pixel-panel-soft px-2 py-2 text-center">
                  <p className="text-[10px] tracking-widest text-muted">{item.label}</p>
                  <p className="mt-0.5 text-sm font-bold text-sand">{item.value}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
              <span className="flex items-center gap-1.5">
                <PixelIcon name="food" size={12} color="#f2b544" />
                食物 {state.food}
              </span>
              <span className="flex items-center gap-1.5">
                <PixelIcon name="water" size={12} color="#55a8c2" />
                淡水 {state.water}
              </span>
              <span className="flex items-center gap-1.5">
                <PixelIcon name="stamina" size={12} color="#d8c76a" />
                体力 {state.stamina}
              </span>
              <span className="flex items-center gap-1.5">
                <PixelIcon name="bandage" size={12} color="#d9a3a3" />
                绷带 {state.bandage}
              </span>
              {state.route && (
                <span className="flex items-center gap-1.5">
                  <PixelIcon name={state.route === 'signal' ? 'signal' : 'raft'} size={12} color="#8fb2c6" />
                  进度 {state.route === 'signal' ? state.signalProgress : state.raftProgress}
                </span>
              )}
            </div>

            <p className="mt-4 border-l-2 pl-2 text-[11px] leading-relaxed text-[#8fb2c6]" style={{ borderColor: accent }}>
              {tierText(ending.tier, ending.alive)}
            </p>

            {/* 三个人的下场 */}
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              {crewOf(state.crew.map((m) => m.id)).map((character) => {
                const member = state.crew.find((m) => m.id === character.id);
                if (!member) return null;
                return (
                  <div
                    key={character.id}
                    className={`flex items-center gap-2 border px-2 py-1.5 ${
                      member.alive ? 'border-line-soft bg-transparent' : 'border-line-soft/60 bg-transparent opacity-55'
                    }`}
                  >
                    <CharacterAvatar character={character} size={36} framed={false} className="opacity-85" />
                    <div className="min-w-0 leading-tight">
                      <p className="flex items-center gap-1 truncate text-[11px] font-bold text-sand">
                        {character.name}
                        {member.id === acting.id && <span className="text-[9px] text-amber">★</span>}
                      </p>
                      <p className={`text-[9px] ${member.alive ? 'text-good' : 'text-danger'}`}>
                        {member.alive ? '活着' : member.fled ? '自己走了' : '死了'}
                      </p>
                      <p className="truncate text-[9px] text-[#5d7386]">
                        SAN {member.san} · 生命 {member.hp}
                        {Object.keys(member.statuses).length ? ` · 带伤 ${Object.keys(member.statuses).length} 处` : ''}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => router.push('/menu')} className="pixel-btn text-sm">
                返回主菜单
              </button>
              <button type="button" onClick={() => router.push('/collection')} className="pixel-btn text-sm" data-ending-to-collection>
                <PixelIcon name="star" size={13} color="#c58bf2" />
                结局收录
              </button>
              <button type="button" onClick={restart} disabled={busy} className="pixel-btn pixel-btn-primary text-sm">
                {busy ? '正在重启…' : '再来一局'}
              </button>
              <p className="ml-1 basis-full text-[10px] leading-relaxed text-muted">
                ✓ 本结局已记入「结局收录」，下次打开菜单仍会保留。换一套队伍、换一条难度，结局档位会完全不同。
              </p>
            </div>
          </div>
        </div>

        <p className="mt-3 text-center text-[10px] text-[#4f6373]">
          结局文案来自剧本原文，未做删改。本局随机种子：{state.seed}
        </p>
      </main>
    </>
  );
}
