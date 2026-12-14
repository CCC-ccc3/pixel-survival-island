'use client';

/**
 * 开局选人：7 名角色里挑 3 个，再从这 3 个里点一名队长。
 *
 * 队长 SAN 比队员高 15 点（CAPTAIN_SAN_BONUS），还掌握物资分配与人员调动；
 * 队长 SAN 掉下去，队员就不听话了 —— 所以这一步是整局最要紧的一次选择。
 */

import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import CharacterAvatar from '@/components/CharacterAvatar';
import PixelBackdrop from '@/components/PixelBackdrop';
import { CAST, CHARACTER_BY_ID } from '@/game/data/characters';
import { CAPTAIN_SAN_BONUS, type MemberId } from '@/game/data/roster';
import { autoTrio, createRun } from '@/game/engine';
import { randomSeed } from '@/game/rng';
import { TOTAL_DAYS } from '@/game/state';
import { DIFFICULTY_LIST, type Difficulty } from '@/game/state';
import { saveGame } from '@/lib/api';
import { hasSession } from '@/lib/auth';
import { getCurrentSlot, saveRun } from '@/lib/runStore';

const TEAM_SIZE = 3;

const DIFF_ACCENT: Record<Difficulty, string> = {
  easy: '#6fbf73',
  normal: '#f2b544',
  hard: '#e0574c',
};

export default function CrewPage() {
  const router = useRouter();
  const [seed, setSeed] = useState(1);
  const [selected, setSelected] = useState<MemberId[]>([]);
  const [captain, setCaptain] = useState<MemberId | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasSession()) {
      router.replace('/');
      return;
    }
    const next = randomSeed();
    setSeed(next);
    const trio = autoTrio(next);
    setSelected(trio);
    setCaptain(trio[0]);
  }, [router]);

  const toggle = (id: MemberId) => {
    setSelected((current) => {
      if (current.includes(id)) {
        const next = current.filter((item) => item !== id);
        if (captain === id) setCaptain(next[0] ?? null);
        return next;
      }
      // 满三个人就顶掉最早选的那个，队长不顶
      if (current.length >= TEAM_SIZE) {
        const dropIndex = current.findIndex((item) => item !== captain);
        const next = [...current];
        next.splice(dropIndex >= 0 ? dropIndex : 0, 1, id);
        return next;
      }
      const next = [...current, id];
      if (!captain) setCaptain(id);
      return next;
    });
  };

  const randomize = () => {
    const next = randomSeed();
    setSeed(next);
    const trio = autoTrio(next);
    setSelected(trio);
    setCaptain(trio[0]);
  };

  const start = async () => {
    if (busy || selected.length !== TEAM_SIZE || !captain) return;
    setBusy(true);
    setError(null);
    try {
      const state = createRun(seed, selected, captain, difficulty);
      // 槽位由主菜单在跳转前写进 psi.slot（默认 1 号槽）
      const slot = getCurrentSlot();
      await saveGame(
        {
          day: state.day,
          phase: 'day',
          route: state.route,
          stateJson: JSON.stringify(state),
        },
        slot,
      );
      saveRun(state, null, slot);
      router.push('/game');
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建新游戏失败');
    } finally {
      setBusy(false);
    }
  };

  const hint = useMemo(() => {
    if (selected.length < TEAM_SIZE) return `还差 ${TEAM_SIZE - selected.length} 个人`;
    if (!captain) return '点下面三个槽位，指定一名队长';
    const team = selected.map((id) => CHARACTER_BY_ID[id]?.name ?? id).join(' + ');
    const diffLabel = DIFFICULTY_LIST.find((item) => item.id === difficulty)?.label ?? '';
    return `${team} · 队长 ${CHARACTER_BY_ID[captain]?.name ?? captain} · ${diffLabel}难度`;
  }, [selected, captain, difficulty]);

  useEffect(() => {
    document.body.classList.add('backdrop-on');
    return () => document.body.classList.remove('backdrop-on');
  }, []);

  return (
    <>
      <PixelBackdrop weather="day" />
      <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-3 py-5 pb-16 sm:px-4 lg:px-8">
      <header className="mb-3 flex flex-wrap items-end justify-between gap-3 border-b border-line-soft pb-3">
        <div>
          <p className="eyebrow">CHOOSE YOUR CREW</p>
          <h1 className="font-display mt-1.5 text-[26px] font-black tracking-[0.08em] text-sand sm:text-3xl">
            挑三个人，定一个队长
          </h1>
          <p className="mt-1.5 text-[11.5px] text-[#8e9ba5]">
            每个角色都带一个正面能力和一个负面能力。队长 SAN 比队员高 {CAPTAIN_SAN_BONUS} 点，负责分配物资与派人干活。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="pixel-tag">Day 1 / {TOTAL_DAYS} · 风暴倒计时</span>
          <button type="button" onClick={() => router.push('/menu')} className="pixel-btn px-2 py-1 text-[11px]">
            ← 菜单
          </button>
        </div>
      </header>

      {/* 7 张角色卡 */}
      <section className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {CAST.map((character) => {
          const picked = selected.includes(character.id);
          const order = selected.indexOf(character.id);
          const isCaptain = captain === character.id;
          return (
            <button
              key={character.id}
              type="button"
              onClick={() => toggle(character.id)}
              style={{ '--i': CAST.indexOf(character) } as CSSProperties}
              className={`pixel-panel fx-rise fx-press relative flex gap-2.5 p-2.5 text-left hover:border-[#43545f] ${
                picked ? 'bg-[#141c24] ring-1 ring-inset ring-amber/35' : ''
              }`}
            >
              <CharacterAvatar character={character} size={64} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-bold text-sand">
                  <span className="truncate">{character.name}</span>
                  <span className="shrink-0 text-[10px] font-normal tracking-wider text-muted">{character.title}</span>
                </p>
                <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-good/90">
                  ＋{character.plus.name} · {character.plus.brief}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-danger/85">
                  −{character.minus.name} · {character.minus.brief}
                </p>
                <p className="mt-0.5 truncate text-[10px] text-[#5f6d77]">{character.skills.join(' / ')}</p>
              </div>
              {picked && (
                <span
                  className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center text-[11px] font-black text-[#0b141d]"
                  style={{ backgroundColor: isCaptain ? '#f2b544' : character.glow }}
                >
                  {isCaptain ? '★' : order + 1}
                </span>
              )}
            </button>
          );
        })}
      </section>

      {/* 难度选择 */}
      <section className="pixel-panel mt-3 p-3" data-difficulty-select>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1">
          <h2 className="text-[11px] tracking-[0.25em] text-muted">选择难度 · 影响开局物资、成功率与随机事件</h2>
          <span className="text-[10px] text-[#5d7386]">一局之内不可更改</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {DIFFICULTY_LIST.map((option) => {
            const picked = difficulty === option.id;
            const accent = DIFF_ACCENT[option.id];
            return (
              <button
                key={option.id}
                type="button"
                data-difficulty={option.id}
                aria-pressed={picked}
                onClick={() => setDifficulty(option.id)}
                className={`border p-2.5 text-left transition-colors ${
                  picked ? 'bg-[#141c24]' : 'border-line-soft bg-transparent hover:border-line'
                }`}
                style={picked ? { borderColor: accent } : undefined}
              >
                <p className="flex items-center gap-1.5 text-[13px] font-bold" style={{ color: picked ? accent : undefined }}>
                  <span className={picked ? '' : 'text-sand'}>{option.label}</span>
                  <span className="text-[9px] font-normal tracking-wider text-[#5f6d77]">{option.subtitle}</span>
                </p>
                <p className="mt-1 text-[10px] leading-snug text-[#7e8d99]">{option.detail}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 三个槽位：点一下换队长 */}
      <section className="pixel-panel mt-3 p-3">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1">
          <h2 className="text-[11px] tracking-[0.25em] text-muted">队伍槽位 · 点槽位指名队长</h2>
          <span className="text-[10px] text-[#5d7386]">队长 SAN {62 + CAPTAIN_SAN_BONUS} · 队员 SAN 62</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {Array.from({ length: TEAM_SIZE }).map((_, index) => {
            const id = selected[index];
            const character = id ? CHARACTER_BY_ID[id] : null;
            const isCaptain = Boolean(id) && captain === id;
            return (
              <button
                key={index}
                type="button"
                disabled={!character}
                onClick={() => id && setCaptain(id)}
                className={`flex min-h-[64px] items-center gap-2 border p-2 text-left transition-colors ${
                  character
                    ? isCaptain
                      ? 'border-amber/70 bg-[#141c24]'
                      : 'border-line-soft bg-transparent hover:border-line'
                    : 'border-dashed border-line-soft bg-transparent'
                }`}
              >
                {character ? (
                  <>
                    <CharacterAvatar character={character} size={44} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-xs font-bold text-sand">
                        {character.name}
                        {isCaptain && <span className="text-[10px] text-amber">★ 队长</span>}
                      </p>
                      <p className="truncate text-[10px] text-muted">
                        {isCaptain ? `SAN +${CAPTAIN_SAN_BONUS} · 掌握分配与调动` : '点一下让他当队长'}
                      </p>
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] text-[#5d7386]">空位 · 从上面挑一个</p>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* 底部操作 */}
      <section className="pixel-panel mt-3 flex flex-wrap items-center justify-between gap-3 p-3">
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
            disabled={busy || selected.length !== TEAM_SIZE || !captain}
            className="pixel-btn pixel-btn-primary text-xs sm:text-sm"
          >
            {busy ? '正在登岛…' : selected.length === TEAM_SIZE && captain ? '就这样出发 ▶' : '先凑齐三个人'}
          </button>
        </div>
      </section>
      </main>
    </>
  );
}
