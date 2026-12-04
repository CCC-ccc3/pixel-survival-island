'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import CharacterAvatar from '@/components/CharacterAvatar';
import StatusBar from '@/components/StatusBar';
import ActionCard from '@/components/ActionCard';
import EventLog from '@/components/EventLog';
import SaveButton from '@/components/SaveButton';
import PixelIcon from '@/components/PixelIcon';
import PixelBackdrop, { type Weather } from '@/components/PixelBackdrop';
import StoryDialog from '@/components/StoryDialog';
import { crewOf } from '@/game/data/characters';
import { DAY_META, ROUTE_LABEL, dayIntro } from '@/game/data/days';
import {
  availableActions,
  judgeFinal,
  lockRoute,
  performAction,
  resolveNight,
  routeChoices,
  type Scene,
  type StepResult,
} from '@/game/engine';
import { TOTAL_DAYS, type GameState } from '@/game/state';
import { loadRun, saveRun } from '@/lib/runStore';
import { isDemoMode, saveGame } from '@/lib/api';
import { hasSession } from '@/lib/auth';

/** 背景三态：白天 / 夜晚 / 风暴。与桌面像素版的触发规则一致 */
function weatherOf(state: GameState, sceneKind: string | null, endingId: string | null): Weather {
  if (sceneKind === 'ending') {
    return endingId === 'rescue' || endingId === 'raft_escape' ? 'day' : 'storm';
  }
  if (sceneKind === 'night' || state.phase === 'night') return 'night';
  return state.day >= 4 ? 'storm' : 'day';
}

export default function GamePage() {
  const router = useRouter();
  const [state, setState] = useState<GameState | null>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [sceneSeq, setSceneSeq] = useState(0);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const [ready, setReady] = useState(false);

  // 有像素背景时压淡全局氛围层，否则整幅画会发灰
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
    if (snapshot.state.phase === 'ending') {
      router.replace('/ending');
      return;
    }
    setState(snapshot.state);
    setScene(snapshot.scene);
    setSceneSeq(1);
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
    setSceneSeq((value) => value + 1);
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
  const meta = state ? DAY_META[Math.min(state.day, TOTAL_DAYS)] : null;
  // 夜晚场景在结算后天数已经 +1，标题仍属于前一天的夜晚，这里以场景为准
  const headerMeta = state ? (DAY_META[Math.min(scene?.day ?? state.day, TOTAL_DAYS)] ?? meta) : null;
  const atRouteChoice = Boolean(state && state.day === 3 && state.route === null && state.phase === 'day');
  const atFinalJudge = Boolean(state && state.day >= TOTAL_DAYS && state.phase === 'day');

  if (!ready || !state || !meta) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-xs tracking-[0.3em] text-muted">正在登上孤岛…</p>
      </main>
    );
  }

  const continueLabel =
    state.phase === 'ending' ? '查看结局' : state.phase === 'night' ? '进入夜晚' : `继续 · Day ${state.day}`;
  const weather = weatherOf(state, scene?.kind ?? null, state.endingId ?? null);

  return (
    <>
      <PixelBackdrop weather={weather} />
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
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="text-sm font-bold tracking-[0.2em] text-muted">队伍</h2>
              <span className="text-[10px] text-[#5d7386]">队长固定，队员开局选定</span>
            </div>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-3 lg:grid-cols-1 lg:gap-2.5">
              {crewOf(state.members).map((character) => (
                <li
                  key={character.id}
                  className="flex min-w-0 flex-col items-center gap-1.5 lg:flex-row lg:items-center lg:gap-2.5"
                >
                  <CharacterAvatar character={character} size={48} />
                  <div className="w-full min-w-0 text-center lg:w-auto lg:text-left">
                    <p className="truncate text-xs font-bold text-sand">{character.name}</p>
                    <p className="truncate text-[10px] text-muted">{character.role}</p>
                    {character.id === 'naiva' ? (
                      <p className="text-[10px] text-[#5d7386]">无能力</p>
                    ) : (
                      <p className="truncate text-[10px] text-amber">{character.traits[0]}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <StatusBar state={state} />
        </aside>

        {/* 右：剧情 / 行动 */}
        <section className="space-y-3">
          {scene ? null : atFinalJudge ? (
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
                天色彻底暗下来，海浪声一阵比一阵近。夜晚固定消耗食物与淡水，身体状况也会在休息中恢复一点。撑过今夜就是 Day {state.day}。
              </p>
              <p className="mt-2 text-[11px] text-[#8fb2c6]">夜间固定消耗：食物 -1，淡水 -1，体力 +4（报晓 +2）</p>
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
                  {routeChoices(state).map((choice, index) => (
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

      {scene && (
        <StoryDialog
          key={sceneSeq}
          scene={scene}
          onContinue={handleContinue}
          continueLabel={continueLabel}
          busy={busy}
          footnote={state.phase === 'night' ? '点击 / 空格 进入夜晚' : undefined}
        />
      )}
    </>
  );
}
