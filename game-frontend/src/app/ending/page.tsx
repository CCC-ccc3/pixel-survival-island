'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import CharacterAvatar from '@/components/CharacterAvatar';
import PixelIcon from '@/components/PixelIcon';
import PixelBackdrop from '@/components/PixelBackdrop';
import { ENDING_ILLUST } from '@/game/data/illusts';
import { asset } from '@/lib/asset';
import { crewOf } from '@/game/data/characters';
import { ROUTE_LABEL } from '@/game/data/days';
import { describeEnding } from '@/game/engine';
import { loadRun } from '@/lib/runStore';
import { hasSession } from '@/lib/auth';
import { TOTAL_DAYS, type GameState } from '@/game/state';

interface EndingView {
  id: keyof typeof ENDING_ILLUST;
  title: string;
  type: 'good' | 'bad';
  subtitle: string;
  text: string;
  hint: string;
  main: boolean;
}

export default function EndingPage() {
  const router = useRouter();
  const [state, setState] = useState<GameState | null>(null);
  const [ending, setEnding] = useState<EndingView | null>(null);
  const [busy, setBusy] = useState(false);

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
    setEnding(describeEnding(snapshot.state));
  }, [router]);

  /** 再来一局：回到选人页，重新抽一份队伍（沿用同一套开局流程） */
  const restart = () => {
    if (busy) return;
    setBusy(true);
    router.push('/crew');
  };

  if (!state || !ending) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-xs tracking-[0.3em] text-muted">正在结算…</p>
      </main>
    );
  }

  const good = ending.type === 'good';
  const accent = good ? '#6fbf73' : '#e0574c';

  const illust = ENDING_ILLUST[ending.id] ?? 'desolate';

  return (
    <>
      <PixelBackdrop weather={good ? 'day' : 'storm'} />
      <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-start px-4 py-10 lg:justify-center">
      <div className="pixel-panel overflow-hidden">
        {/* 结局插图：与剧情弹窗同一套像素图 */}
        <div className="relative h-44 w-full overflow-hidden border-b-2 border-line-soft bg-[#0a1119] sm:h-56">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={asset(`/images/illust/${illust}.png`)}
            alt=""
            className="h-full w-full object-cover"
            style={{ imageRendering: 'pixelated', filter: 'brightness(1.55) contrast(1.08) saturate(1.05)' }}
            draggable={false}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-panel/95 via-panel/10 to-transparent" />
        </div>
        <div
          className="border-b-2 px-5 py-4 sm:px-7"
          style={{ borderColor: accent, backgroundColor: good ? 'rgba(111,191,115,0.08)' : 'rgba(224,87,76,0.08)' }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="border-2 px-2 py-0.5 text-[10px] font-bold tracking-[0.25em]"
              style={{ color: accent, borderColor: accent }}
            >
              {good ? 'GOOD ENDING' : 'BAD ENDING'}
            </span>
            <span className="pixel-tag">{ending.main ? '主结局' : '判定补充结局'}</span>
            <span className="text-[10px] tracking-wider text-muted">第 {Math.min(state.day, TOTAL_DAYS)} 天结束</span>
          </div>
          <h1 className="text-shadow-hard mt-2 text-3xl font-black tracking-[0.12em]" style={{ color: accent }}>
            {ending.title}
          </h1>
          <p className="mt-1 text-[11px] tracking-[0.15em] text-muted">{ending.subtitle}</p>
        </div>

        <div className="px-5 py-5 sm:px-7">
          <p className="whitespace-pre-line text-[13px] leading-[2] text-[#d9d2c2]">{ending.text}</p>

          <div className="pixel-divider my-5" />

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: '存活', value: `${Math.min(state.day, TOTAL_DAYS)} 天` },
              { label: '路线', value: state.route ? ROUTE_LABEL[state.route] : '未选定' },
              { label: '剩余食物', value: `${state.food}` },
              { label: '剩余淡水', value: `${state.water}` },
            ].map((item) => (
              <div key={item.label} className="pixel-panel-soft px-2 py-2 text-center">
                <p className="text-[10px] tracking-widest text-muted">{item.label}</p>
                <p className="mt-0.5 text-sm font-bold text-sand">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
            <span className="flex items-center gap-1.5">
              <PixelIcon name="hp" size={12} color={accent} />
              生命 {state.hp}
            </span>
            <span className="flex items-center gap-1.5">
              <PixelIcon name="morale" size={12} color="#6fbf73" />
              士气 {state.morale}
            </span>
            <span className="flex items-center gap-1.5">
              <PixelIcon name="food" size={12} color="#f2b544" />
              体力 {state.stamina}
            </span>
            <span className="flex items-center gap-1.5">
              <PixelIcon name="bandage" size={12} color="#d9a3a3" />
              绷带 {state.bandage}
            </span>
          </div>

          <p className="mt-4 border-l-2 border-line pl-2 text-[10px] leading-relaxed text-[#5d7386]">
            触发条件：{ending.hint}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {crewOf(state.members).map((character) => (
              <div key={character.id} className="flex items-center gap-1.5">
                <CharacterAvatar character={character} size={36} framed={false} className="opacity-80" />
                <div className="leading-tight">
                  <p className="text-[10px] font-bold text-sand">{character.name}</p>
                  <p className="text-[9px] text-[#5d7386]">{character.id === 'naiva' ? '队长' : character.role}</p>
                </div>
              </div>
            ))}
            <p className="ml-1 basis-full text-[10px] leading-relaxed text-muted sm:basis-auto">
              {good ? '这一局的三个人都活了下来。回主菜单可以再试另一条路线。' : '这一局到此为止。换一条路、换一套队伍，结果可能完全不同。'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t-2 border-line-soft px-5 py-4 sm:px-7">
          <button type="button" onClick={() => router.push('/menu')} className="pixel-btn text-sm">
            返回主菜单
          </button>
          <button type="button" onClick={restart} disabled={busy} className="pixel-btn pixel-btn-primary text-sm">
            {busy ? '正在重启…' : '再来一局'}
          </button>
        </div>
      </div>

      <p className="mt-3 text-center text-[10px] text-[#4f6373]">
        结局文案来自剧本原文，未做删改。本局随机种子：{state.seed}
      </p>
      </main>
    </>
  );
}
