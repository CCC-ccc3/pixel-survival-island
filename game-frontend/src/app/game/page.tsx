'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import CharacterAvatar from '@/components/CharacterAvatar';
import StatusBar from '@/components/StatusBar';
import ActionCard from '@/components/ActionCard';
import EventLog from '@/components/EventLog';
import SaveButton from '@/components/SaveButton';
import PixelIcon from '@/components/PixelIcon';
import { CHARACTERS } from '@/game/data/characters';
import { DAY_META, ROUTE_LABEL, dayIntro } from '@/game/data/days';
import {
  ROUTE_CHOICES,
  availableActions,
  judgeFinal,
  lockRoute,
  performAction,
  resolveNight,
  type Scene,
  type StepResult,
} from '@/game/engine';
import type { Delta, GameState } from '@/game/state';
import { loadRun, saveRun } from '@/lib/runStore';
import { isDemoMode, saveGame } from '@/lib/api';
import { hasSession } from '@/lib/auth';

function DeltaChips({ deltas }: { deltas: Delta[] }) {
  if (deltas.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {deltas.map((delta) => {
        const positive = delta.value > 0;
        return (
          <span
            key={delta.label}
            className="border-2 px-1.5 py-0.5 text-[11px] font-bold tabular-nums"
            style={{
              color: positive ? '#6fbf73' : '#e0574c',
              borderColor: positive ? '#2f4a33' : '#4a2b29',
              backgroundColor: positive ? 'rgba(111,191,115,0.08)' : 'rgba(224,87,76,0.08)',
            }}
          >
            {delta.label} {positive ? `+${delta.value}` : delta.value}
          </span>
        );
      })}
    </div>
  );
}

const TONE_BORDER: Record<Scene['tone'], string> = {
  good: '#3f6b46',
  bad: '#6b3a35',
  grim: '#6b3a35',
  neutral: '#2b3f52',
};

export default function GamePage() {
  const router = useRouter();
  const [state, setState] = useState<GameState | null>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const [ready, setReady] = useState(false);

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
    if (snapshot.state.phase === 'ending') {
      router.replace('/ending');
      return;
    }
    setState(snapshot.state);
    setScene(snapshot.scene);
    setDemo(isDemoMode());
    setReady(true);
  }, [router]);

  const persist = useCallback(async (target: GameState) => {
    const record = await saveGame({
      day: target.day,
      phase: target.phase,
      route: target.route,
      stateJson: JSON.stringify(target),
    });
    setLastSavedAt(record.updatedAt);
    setDemo(isDemoMode());
  }, []);

  const apply = useCallback((result: StepResult) => {
    setState(result.state);
    setScene(result.scene);
    saveRun(result.state, result.scene);
  }, []);

  const handleSelect = (actionId: string) => {
    if (!state || busy) return;
    setBusy(true);
    try {
      apply(performAction(state, actionId));
    } catch (error) {
      console.error(error);
    } finally {
      setBusy(false);
    }
  };

  const handleRoute = (route: 'signal' | 'raft') => {
    if (!state || busy) return;
    setBusy(true);
    try {
      apply(lockRoute(state, route));
    } finally {
      setBusy(false);
    }
  };

  const handleContinue = () => {
    if (!state || busy) return;
    if (state.phase === 'ending') {
      router.push('/ending');
      return;
    }
    if (state.phase === 'night') {
      setBusy(true);
      try {
        const result = resolveNight(state);
        apply(result);
        if (result.state.phase !== 'ending') {
          void persist(result.state);
        }
      } finally {
        setBusy(false);
      }
      return;
    }
    setScene(null);
    saveRun(state, null);
  };

  const handleFinalJudge = () => {
    if (!state || busy) return;
    setBusy(true);
    try {
      apply(judgeFinal(state));
    } finally {
      setBusy(false);
    }
  };

  const actions = useMemo(() => (state ? availableActions(state) : []), [state]);
  const meta = state ? DAY_META[Math.min(state.day, 5)] : null;
  // 夜晚场景在结算后天数已经 +1，标题仍属于前一天的夜晚，这里以场景为准
  const headerMeta = state ? (DAY_META[Math.min(scene?.day ?? state.day, 5)] ?? meta) : null;
  const atRouteChoice = Boolean(state && state.day === 3 && state.route === null && state.phase === 'day');
  const atFinalJudge = Boolean(state && state.day >= 5 && state.phase === 'day');

  if (!ready || !state || !meta) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-xs tracking-[0.3em] text-muted">正在登上孤岛…</p>
      </main>
    );
  }

  const continueLabel =
    state.phase === 'ending' ? '查看结局' : state.phase === 'night' ? '进入夜晚' : `继续 · Day ${state.day}`;

  return (
    <main className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-4 lg:px-8">
      {/* 顶部信息条 */}
      <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => router.push('/menu')}
            className="pixel-btn px-2 py-1 text-[11px]"
            title="返回主菜单（当前进度已保存在本地）"
          >
            ← 菜单
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-wider text-sand">{headerMeta?.title ?? meta.title}</p>
            <p className="text-[10px] tracking-[0.2em] text-muted">{headerMeta?.subtitle ?? meta.subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {demo && <span className="pixel-tag border-amber/50 text-amber">本地演示模式</span>}
          {state.route && <span className="pixel-tag text-amber">{ROUTE_LABEL[state.route]}</span>}
          <SaveButton onSave={() => persist(state)} lastSavedAt={lastSavedAt} />
        </div>
      </header>

      <div className="grid gap-3 lg:grid-cols-[290px_1fr]">
        {/* 左：人物栏 + 状态 */}
        <aside className="space-y-3">
          <section className="pixel-panel p-3">
            <h2 className="mb-2 text-sm font-bold tracking-[0.2em] text-muted">队伍</h2>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-3 lg:grid-cols-1 lg:gap-2.5">
              {CHARACTERS.map((character) => (
                <li key={character.id} className="flex flex-col items-center gap-1.5 lg:flex-row lg:items-center lg:gap-2.5">
                  <CharacterAvatar character={character} size={48} />
                  <div className="text-center lg:text-left">
                    <p className="text-xs font-bold text-sand">{character.name}</p>
                    <p className="text-[10px] text-muted">{character.role}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <StatusBar state={state} />
        </aside>

        {/* 右：剧情 / 行动 */}
        <section className="space-y-3">
          {scene ? (
            <article
              className="pixel-panel p-4 sm:p-5"
              style={{ borderColor: TONE_BORDER[scene.tone] }}
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-lg font-black tracking-wider text-sand">{scene.title}</h2>
                <span className="pixel-tag shrink-0">
                  {scene.kind === 'night' ? '夜晚结算' : scene.kind === 'ending' ? '本局结束' : scene.kind === 'route' ? '路线锁定' : '白天行动'}
                </span>
              </div>

              <div className="mt-3 space-y-2.5">
                {scene.paragraphs.map((paragraph, index) => (
                  <p key={index} className="whitespace-pre-line text-[13px] leading-[1.9] text-[#d9d2c2]">
                    {paragraph}
                  </p>
                ))}
              </div>

              {scene.deltas.length > 0 && (
                <div className="mt-4 border-t-2 border-line-soft pt-3">
                  <p className="mb-1.5 text-[10px] tracking-[0.2em] text-muted">资源变动</p>
                  <DeltaChips deltas={scene.deltas} />
                </div>
              )}

              {scene.notes.length > 0 && (
                <ul className="mt-2 space-y-0.5">
                  {scene.notes.map((note, index) => (
                    <li key={index} className="text-[11px] text-[#8fb2c6]">
                      · {note}
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-4 flex justify-end">
                <button type="button" onClick={handleContinue} disabled={busy} className="pixel-btn pixel-btn-primary text-sm">
                  {continueLabel} ▶
                </button>
              </div>
            </article>
          ) : atFinalJudge ? (
            <article className="pixel-panel p-5">
              <h2 className="text-lg font-black tracking-wider text-sand">风暴降临</h2>
              <p className="mt-2 whitespace-pre-line text-[13px] leading-[1.9] text-[#d9d2c2]">
                {meta.intro}
              </p>
              <div className="mt-4 flex justify-end">
                <button type="button" onClick={handleFinalJudge} disabled={busy} className="pixel-btn pixel-btn-primary text-sm">
                  进入终局判定 ▶
                </button>
              </div>
            </article>
          ) : state.phase === 'night' ? (
            <article className="pixel-panel p-5">
              <h2 className="text-lg font-black tracking-wider text-sand">夜幕降临</h2>
              <p className="mt-2 text-[13px] leading-[1.9] text-[#d9d2c2]">
                天色彻底暗下来，海浪声一阵比一阵近。夜晚固定消耗食物与淡水，身体状况也会在休息中恢复一点。
              </p>
              <p className="mt-2 text-[11px] text-[#8fb2c6]">夜间固定消耗：食物 -1，淡水 -1，体力 +3</p>
              <div className="mt-4 flex justify-end">
                <button type="button" onClick={handleContinue} disabled={busy} className="pixel-btn pixel-btn-primary text-sm">
                  进入夜晚 ▶
                </button>
              </div>
            </article>
          ) : (
            <>
              <article className="pixel-panel p-4 sm:p-5">
                <div className="flex items-center gap-2">
                  <PixelIcon name="day" size={14} color="#f2b544" />
                  <h2 className="text-sm font-bold tracking-[0.2em] text-muted">今日过渡</h2>
                </div>
                <p className="mt-2 whitespace-pre-line text-[13px] leading-[1.95] text-[#d9d2c2]">{dayIntro(state)}</p>
              </article>

              {atRouteChoice ? (
                <section className="space-y-2">
                  <p className="px-1 text-[11px] tracking-[0.2em] text-muted">必须二选一，选定后不可回退</p>
                  {ROUTE_CHOICES.map((choice, index) => (
                    <button
                      key={choice.route}
                      type="button"
                      onClick={() => handleRoute(choice.route)}
                      disabled={busy}
                      className="group w-full border-2 border-line bg-panel-2 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-amber hover:bg-[#21334a] hover:shadow-[0_6px_0_0_rgba(0,0,0,0.45)]"
                    >
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center border-2 border-amber/70 text-xs font-bold text-amber">
                          {index === 0 ? 'A' : 'B'}
                        </span>
                        <div>
                          <p className="font-bold text-sand">{choice.title}</p>
                          <p className="text-[11px] text-muted">{choice.subtitle}</p>
                          <p className="mt-1.5 text-[12px] leading-relaxed text-[#b9c8d4]">{choice.text}</p>
                        </div>
                      </div>
                    </button>
                  ))}
                </section>
              ) : (
                <section className="space-y-2">
                  <p className="px-1 text-[11px] tracking-[0.2em] text-muted">白天行动 · 三选一</p>
                  {actions.map((action, index) => (
                    <ActionCard
                      key={action.id}
                      label={['A', 'B', 'C'][index] ?? '·'}
                      title={action.title}
                      subtitle={action.subtitle}
                      costText={action.costText}
                      lockedReason={action.lockedReason}
                      disabled={busy}
                      onSelect={() => handleSelect(action.id)}
                    />
                  ))}
                </section>
              )}
            </>
          )}

          <EventLog entries={state.log} />
        </section>
      </div>
    </main>
  );
}
