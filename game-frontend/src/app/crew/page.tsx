'use client';

/**
 * 开局选人：奶娃固定在场，另外 2 个名额从 6 名候选队员里挑。
 * 可以手动点两张卡，也可以直接「随机组队」——随机走游戏自己的确定性 RNG，
 * 种子写进存档，读档后队伍不会变。
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import CharacterAvatar from '@/components/CharacterAvatar';
import { CANDIDATES, LEADER } from '@/game/data/characters';
import { ABILITIES, MEMBER_BY_ID, type MemberId } from '@/game/data/roster';
import { autoPair, createRun } from '@/game/engine';
import { randomSeed } from '@/game/rng';
import { saveGame } from '@/lib/api';
import { hasSession } from '@/lib/auth';
import { saveRun } from '@/lib/runStore';

export default function CrewPage() {
  const router = useRouter();
  const [seed, setSeed] = useState(1);
  const [selected, setSelected] = useState<MemberId[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasSession()) {
      router.replace('/');
      return;
    }
    const next = randomSeed();
    setSeed(next);
    setSelected(autoPair(next));
  }, [router]);

  const toggle = (id: MemberId) => {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      // 满两个就顶掉最早选的那个，避免"点不动"
      if (current.length >= 2) return [current[1], id];
      return [...current, id];
    });
  };

  const randomize = () => {
    const next = randomSeed();
    setSeed(next);
    setSelected(autoPair(next));
  };

  const start = async () => {
    if (busy || selected.length !== 2) return;
    setBusy(true);
    setError(null);
    try {
      const state = createRun(seed, selected);
      await saveGame({
        day: state.day,
        phase: 'day',
        route: state.route,
        stateJson: JSON.stringify(state),
      });
      saveRun(state, null);
      router.push('/game');
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建新游戏失败');
    } finally {
      setBusy(false);
    }
  };

  const hint = useMemo(() => {
    if (selected.length === 0) return '挑两个队员，或者直接让海流决定';
    if (selected.length === 1) return '再挑一个就出发';
    const [a, b] = selected;
    return `队伍已定：${CANDIDATES.find((c) => c.id === a)?.name} + ${CANDIDATES.find((c) => c.id === b)?.name}`;
  }, [selected]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-3 py-5 sm:px-4 lg:px-8">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] tracking-[0.3em] text-muted">CHOOSE YOUR CREW</p>
          <h1 className="text-shadow-hard text-2xl font-black tracking-[0.1em] text-sand sm:text-3xl">
            挑两个人和你上岛
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            奶娃是队长，没有特殊能力。队员各带一个被动，全程只生效一次结算，但会一直影响数值。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="pixel-tag">Day 1 / 7 · 风暴倒计时</span>
          <button type="button" onClick={() => router.push('/menu')} className="pixel-btn px-2 py-1 text-[11px]">
            ← 菜单
          </button>
        </div>
      </header>

      <div className="my-auto">
      {/* 队长条 */}
      <section className="pixel-panel mb-3 flex items-center gap-3 p-3">
        <CharacterAvatar character={LEADER} size={56} />
        <div className="min-w-0">
          <p className="text-sm font-bold text-sand">
            {LEADER.name}
            <span className="ml-1.5 text-[10px] font-normal tracking-wider text-muted">{LEADER.role}</span>
            <span className="ml-2 border border-line-soft px-1.5 py-0.5 text-[10px] text-[#7e93a3]">固定在场</span>
          </p>
          <p className="mt-0.5 text-[11px] text-[#8fb2c6]">{LEADER.tagline}</p>
        </div>
      </section>

      {/* 候选队员 */}
      <section className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {CANDIDATES.map((character) => {
          const memberId = character.id as MemberId;
          const picked = selected.includes(memberId);
          const order = selected.indexOf(memberId);
          const ability = ABILITIES[MEMBER_BY_ID[memberId].ability];
          return (
            <button
              key={character.id}
              type="button"
              onClick={() => toggle(memberId)}
              className={`pixel-panel relative flex gap-3 p-3 text-left transition-all hover:-translate-y-0.5 ${
                picked ? 'border-amber bg-[#21334a] shadow-[0_6px_0_0_rgba(0,0,0,0.45)]' : ''
              }`}
              style={picked ? { borderColor: character.glow } : undefined}
            >
              <CharacterAvatar character={character} size={72} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-bold text-sand">
                  <span className="truncate">{character.name}</span>
                  <span className="shrink-0 text-[10px] font-normal tracking-wider text-muted">
                    {character.role}
                  </span>
                </p>
                <p className="mt-1 border-l-2 pl-1.5 text-[11px] leading-snug text-amber" style={{ borderColor: character.glow }}>
                  {ability.name} · {ability.brief}
                </p>
                <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#8fb2c6]">{character.tagline}</p>
                <p className="mt-1 truncate text-[10px] italic text-[#5d7386]">「{character.traits[1]}」</p>
              </div>
              {picked && (
                <span
                  className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center text-[11px] font-black text-[#0b141d]"
                  style={{ backgroundColor: character.glow }}
                >
                  {order + 1}
                </span>
              )}
            </button>
          );
        })}
      </section>

      {/* 底部操作 */}
      <section className="pixel-panel mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-[12px] font-bold text-sand">{hint}</p>
          <p className="mt-0.5 text-[10px] text-[#5d7386]">
            种子 {seed} · 同一个种子 + 同一套队伍，随机结果完全可复现
          </p>
          {error && <p className="mt-1 text-[11px] text-danger">{error}</p>}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={randomize} disabled={busy} className="pixel-btn text-xs sm:text-sm">
            随机组队
          </button>
          <button
            type="button"
            onClick={start}
            disabled={busy || selected.length !== 2}
            className="pixel-btn pixel-btn-primary text-xs sm:text-sm"
          >
            {busy ? '正在登岛…' : selected.length === 2 ? '就这样出发 ▶' : `还差 ${2 - selected.length} 个人`}
          </button>
        </div>
      </section>
      </div>
    </main>
  );
}
