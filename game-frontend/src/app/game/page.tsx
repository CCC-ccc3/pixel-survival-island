'use client';

/**
 * 游戏主页面：白天选行动 → 派遣人手 → 结算 → 夜晚安排值夜与口粮 → 天亮。
 *
 * v3 的流程分三步，每一步都要玩家自己拍板：
 *   1. 选一张行动卡（今天干什么）
 *   2. 决定派谁去（谁的本事对口、谁还服从指挥）
 *   3. 睡前安排值夜与口粮（谁守、谁先吃）
 * 每一步的结果都由引擎结算，弹窗顶部先亮结论，再讲发生了什么。
 */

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
import { CHARACTER_BY_ID, crewOf } from '@/game/data/characters';
import { charName, minusKey, plusKey, type MemberId } from '@/game/data/roster';
import { RATION_OPTIONS, ROUTE_LABEL, WATCH_OPTIONS, dayIntro, dayMeta, lockReason } from '@/game/data/days';
import {
  availableActions,
  canDispatch,
  dispatchOptions,
  getAction,
  judgeFinal,
  lockRoute,
  performAction,
  resolveNight,
  routeChoices,
  successChance,
  type Action,
  type Scene,
  type StepResult,
} from '@/game/engine';
import { aliveMembers, DIFFICULTY_BY_ID, obedience, TOTAL_DAYS, type GameState } from '@/game/state';
import { loadRun, saveRun } from '@/lib/runStore';
import { isDemoMode, saveGame } from '@/lib/api';
import { hasSession } from '@/lib/auth';
import { audio } from '@/lib/audio';

/** 背景三态：白天 / 夜晚 / 风暴 */
function weatherOf(state: GameState, sceneKind: string | null, endingId: string | null): Weather {
  if (sceneKind === 'ending') {
    if (endingId === 'rescue' || endingId === 'raft_escape' || endingId === 'island_forever') return 'day';
    return 'storm';
  }
  if (sceneKind === 'night' || state.phase === 'night') return 'night';
  return state.day >= 4 ? 'storm' : 'day';
}

/**
 * 结果弹窗亮起的同时给出听觉反馈：结局分档提示音、受伤闷响、
 * 夜色低鸣、成功短音。静音时 audio 内部会直接返回。
 */
function playSceneSfx(scene: Scene): void {
  if (scene.kind === 'ending') {
    audio.playSfx(
      scene.tier === 'bad' ? 'ending_bad'
        : scene.tier === 'good' || scene.tier === 'secret' ? 'ending_good'
          : 'ending_regret',
    );
    return;
  }
  const harmed =
    scene.status.some((item) => item.on) ||
    scene.deltas.some((delta) => delta.label.includes('生命') && delta.value < 0);
  if (harmed) audio.playSfx('hurt');
  else if (scene.kind === 'night') audio.playSfx('night');
  else if (scene.verdict === 'success') audio.playSfx('success');
}

type WatchMode = 'watch' | 'none' | 'random';
type RationMode = 'fair' | 'captain' | 'weak';

export default function GamePage() {
  const router = useRouter();
  const [state, setState] = useState<GameState | null>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [sceneSeq, setSceneSeq] = useState(0);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const [ready, setReady] = useState(false);

  // 派遣
  const [pending, setPending] = useState<Action | null>(null);
  const [assigned, setAssigned] = useState<MemberId[]>([]);
  const [dispatchError, setDispatchError] = useState<string | null>(null);

  // 夜晚安排
  const [watch, setWatch] = useState<WatchMode>('none');
  const [ration, setRation] = useState<RationMode>('fair');
  const [watcher, setWatcher] = useState<MemberId | null>(null);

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

  // 进入夜晚安排时，默认挑最会值夜的人
  useEffect(() => {
    if (!state || state.phase !== 'night') return;
    if (watcher) return;
    const alive = aliveMembers(state);
    if (alive.length) setWatcher(alive[0].id);
  }, [state, watcher]);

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
    playSceneSfx(result.scene);
    if (result.state.phase === 'night') {
      setWatch('none');
      setRation('fair');
      const alive = aliveMembers(result.state);
      setWatcher(alive[0]?.id ?? null);
    }
  }, []);

  /* ------------------------------ 行动 / 派遣 ------------------------------ */

  const openDispatch = (actionId: string) => {
    if (!state || busy) return;
    const action = getAction(actionId);
    if (!action) return;
    const reason = lockReason(state, action);
    if (reason) return;
    const options = dispatchOptions(state, action);
    // 默认派最对口的几个人，人数满足这一步的最低要求
    const ranked = options.slice().sort((a, b) => b.points - a.points || b.obedience - a.obedience);
    const need = Math.max(1, Math.min(action.minWorkers, ranked.length));
    setPending(action);
    setAssigned(ranked.slice(0, need).map((option) => option.id));
    setDispatchError(null);
  };

  const toggleDispatch = (id: MemberId) => {
    setAssigned((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      return [...current, id];
    });
    setDispatchError(null);
  };

  const confirmDispatch = () => {
    if (!state || !pending || busy) return;
    const blocked = canDispatch(state, pending, assigned);
    if (blocked) {
      setDispatchError(blocked);
      return;
    }
    setBusy(true);
    try {
      const result = performAction(state, pending.id, assigned);
      audio.playSfx('select');
      apply(result);
      setPending(null);
    } catch (error) {
      setDispatchError(error instanceof Error ? error.message : '派遣失败');
    } finally {
      setBusy(false);
    }
  };

  /* ------------------------------ 夜晚 ------------------------------ */

  const confirmNight = () => {
    if (!state || busy) return;
    setBusy(true);
    try {
      const result = resolveNight(state, watch, ration, watch === 'watch' ? watcher : null);
      apply(result);
    } finally {
      setBusy(false);
    }
  };

  /* ------------------------------ 路线 / 继续 ------------------------------ */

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
  const meta = state ? dayMeta(state) : null;
  const headerMeta = state ? dayMeta({ ...state, day: Math.min(scene?.day ?? state.day, TOTAL_DAYS) }) ?? meta : null;
  const atRouteChoice = Boolean(state && state.day === 3 && state.route === null && state.phase === 'day');
  const atFinalJudge = Boolean(state && state.day > TOTAL_DAYS && state.phase === 'day');
  const nightPanel = Boolean(state && state.phase === 'night' && !scene && !pending);

  if (!ready || !state || !meta) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-xs tracking-[0.3em] text-muted">正在登上孤岛…</p>
      </main>
    );
  }

  const continueLabel =
    state.phase === 'ending' ? '查看结局' : state.phase === 'night' ? '进入夜晚安排' : `继续 · Day ${state.day}`;
  const weather = weatherOf(state, scene?.kind ?? null, state.endingId ?? null);
  const alive = aliveMembers(state);
  const captain = CHARACTER_BY_ID[state.captain];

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
            {demo && <span className="pixel-tag border-amber/50 bg-[#0b141d] text-amber">本地演示模式</span>}
            <span className="pixel-tag bg-[#0b141d]" data-difficulty-badge>
              {DIFFICULTY_BY_ID[state.difficulty ?? 'normal'].label}难度
            </span>
            {state.route && <span className="pixel-tag bg-[#0b141d] text-amber">{ROUTE_LABEL[state.route]}</span>}
            <span className="pixel-tag bg-[#0b141d]">队长 {captain?.name} ★</span>
            <SaveButton onSave={() => persist(state)} lastSavedAt={lastSavedAt} />
          </div>
        </header>

        <div className="grid gap-3 lg:grid-cols-[300px_1fr]">
          {/* 左：人物栏 + 状态 */}
          <aside className="space-y-3">
            <section className="pixel-panel p-3">
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="text-sm font-bold tracking-[0.2em] text-muted">队伍</h2>
                <span className="text-[10px] text-[#5d7386]">{alive.length}/3 还站着</span>
              </div>
              <ul className="space-y-2">
                {crewOf(state.crew.map((m) => m.id)).map((character) => {
                  const member = state.crew.find((m) => m.id === character.id);
                  if (!member) return null;
                  const isCaptain = state.captain === character.id;
                  return (
                    <li key={character.id} className={`flex items-center gap-2 ${member.alive ? '' : 'opacity-45'}`}>
                      <CharacterAvatar character={character} size={44} />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1 truncate text-xs font-bold text-sand">
                          {character.name}
                          {isCaptain && <span className="text-[10px] text-amber">★ 队长</span>}
                          {!member.alive && (
                            <span className="text-[10px] text-danger">{member.fled ? '离队' : '阵亡'}</span>
                          )}
                        </p>
                        <p className="truncate text-[10px] text-good">＋{character.plus.name} · {character.plus.brief}</p>
                        <p className="truncate text-[10px] text-danger">−{character.minus.name} · {character.minus.brief}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            <StatusBar state={state} />
          </aside>

          {/* 右：剧情 / 行动 */}
          <section className="space-y-3">
            {scene ? null : pending ? (
              /* ---------------- 派遣面板 ---------------- */
              <article className="pixel-panel p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] tracking-[0.3em] text-muted">DISPATCH</p>
                    <h2 className="truncate text-lg font-black tracking-wider text-sand">{pending.title}</h2>
                    <p className="mt-0.5 text-[11px] text-[#8fb2c6]">{pending.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPending(null)}
                    className="pixel-btn shrink-0 px-2 py-1 text-[11px]"
                  >
                    换一张
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="pixel-tag">需要：{pending.skillLabel || '不限'}</span>
                  <span className="pixel-tag">{pending.costText}</span>
                  <span className="pixel-tag">
                    人数 {pending.minWorkers}
                    {pending.maxWorkers > pending.minWorkers ? `–${pending.maxWorkers}` : ''}
                  </span>
                  <span className="pixel-tag border-amber/60 text-amber">
                    预计成功率 {Math.round(successChance(state, pending, assigned) * 100)}%
                  </span>
                </div>

                <p className="mt-3 text-[10px] tracking-[0.2em] text-muted">队长 {captain?.name} 派人 · 点人加进来</p>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
                  {dispatchOptions(state, pending).map((option) => {
                    const picked = assigned.includes(option.id);
                    const character = CHARACTER_BY_ID[option.id];
                    const ob = option.obedience;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => toggleDispatch(option.id)}
                        className={`border-2 p-2 text-left transition-all hover:-translate-y-0.5 ${
                          picked ? 'border-amber bg-[#21334a]' : 'border-line bg-panel-2'
                        }`}
                      >
                        <p className="flex items-center gap-1 text-xs font-bold text-sand">
                          {character && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={character.bust}
                              alt={`${option.name}头像`}
                              data-dispatch-avatar={option.id}
                              className="h-6 w-6 shrink-0 object-cover"
                              style={{ imageRendering: 'pixelated' }}
                              draggable={false}
                            />
                          )}
                          <span className="truncate">{option.name}</span>
                          {option.id === state.captain && <span className="text-[9px] text-amber">★</span>}
                          <span className="ml-auto shrink-0 text-[10px] text-good">
                            {pending.skillLabel} {option.points > 0 ? `+${option.points}` : option.points}
                          </span>
                        </p>
                        <p className="mt-0.5 truncate text-[10px] text-[#8fb2c6]">
                          服从 {ob} · {character?.title}
                        </p>
                        {option.warn && <p className="mt-0.5 truncate text-[10px] text-danger">−{option.warn}</p>}
                      </button>
                    );
                  })}
                </div>

                {dispatchError && <p className="mt-2 text-[11px] text-danger">{dispatchError}</p>}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t-2 border-line-soft pt-3">
                  <p className="text-[11px] text-muted">
                    已派：
                    {assigned.length
                      ? assigned.map((id) => `${charName(id)}${minusKey(id) === 'slow' ? '(慢)' : ''}`).join('、')
                      : '还没派人'}
                  </p>
                  <button
                    type="button"
                    onClick={confirmDispatch}
                    disabled={busy || assigned.length === 0}
                    className="pixel-btn pixel-btn-primary text-xs sm:text-sm"
                  >
                    派出去 ▶
                  </button>
                </div>
              </article>
            ) : nightPanel ? (
              /* ---------------- 值夜 / 口粮面板 ---------------- */
              <article className="pixel-panel p-4 sm:p-5">
                <div className="flex items-center gap-2">
                  <PixelIcon name="night" size={14} color="#8fb2c6" />
                  <h2 className="text-lg font-black tracking-wider text-sand">夜色降下来</h2>
                </div>
                <p className="mt-1.5 text-[12px] leading-relaxed text-[#d9d2c2]">
                  睡前还有两件事要定：谁守夜、口粮怎么分。守夜能提前发现野兽和偷窃，但守的人第二天会累；
                  分配偏心会让没吃到的人记很久。
                </p>

                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {WATCH_OPTIONS.map((option) => {
                    const picked = watch === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          setWatch(option.id as WatchMode);
                          if (option.id === 'watch' && !watcher) setWatcher(alive[0]?.id ?? null);
                        }}
                        className={`border-2 p-2 text-left transition-all hover:-translate-y-0.5 ${
                          picked ? 'border-amber bg-[#21334a]' : 'border-line bg-panel-2'
                        }`}
                      >
                        <p className="text-xs font-bold text-sand">{option.title}</p>
                        <p className="mt-0.5 text-[10px] text-muted">{option.subtitle}</p>
                        <p className="mt-1 text-[10px] leading-snug text-[#8fb2c6]">{option.detail}</p>
                      </button>
                    );
                  })}
                </div>

                {watch === 'watch' && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] tracking-[0.2em] text-muted">派谁守：</span>
                    {alive.map((member) => {
                      const picked = watcher === member.id;
                      const bonus = plusKey(member.id) === 'watch';
                      return (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => setWatcher(member.id)}
                          className={`border-2 px-2 py-1 text-[11px] ${picked ? 'border-amber text-amber' : 'border-line text-sand'}`}
                        >
                          {charName(member.id)}
                          {bonus && <span className="ml-1 text-[9px] text-good">报晓</span>}
                          <span className="ml-1 text-[9px] text-muted">服从 {obedience(member)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {RATION_OPTIONS.map((option) => {
                    const picked = ration === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setRation(option.id as RationMode)}
                        className={`border-2 p-2 text-left transition-all hover:-translate-y-0.5 ${
                          picked ? 'border-amber bg-[#21334a]' : 'border-line bg-panel-2'
                        }`}
                      >
                        <p className="text-xs font-bold text-sand">{option.title}</p>
                        <p className="mt-0.5 text-[10px] text-muted">{option.subtitle}</p>
                        <p className="mt-1 text-[10px] leading-snug text-[#8fb2c6]">{option.detail}</p>
                      </button>
                    );
                  })}
                </div>

                <p className="mt-2 text-[10px] text-[#5d7386]">
                  今晚消耗：每人 1 份食物 + 1 份淡水；现有 {state.food} 食物 / {state.water} 淡水。
                </p>

                <div className="mt-3 flex justify-end border-t-2 border-line-soft pt-3">
                  <button
                    type="button"
                    onClick={confirmNight}
                    disabled={busy}
                    className="pixel-btn pixel-btn-primary text-xs sm:text-sm"
                  >
                    睡过去 ▶
                  </button>
                </div>
              </article>
            ) : atFinalJudge ? (
              <article className="pixel-panel p-5">
                <h2 className="text-lg font-black tracking-wider text-sand">风暴降临</h2>
                <p className="mt-2 whitespace-pre-line text-[13px] leading-[1.9] text-[#d9d2c2]">{meta.intro}</p>
                <div className="mt-4 flex justify-end">
                  <button type="button" onClick={handleFinalJudge} disabled={busy} className="pixel-btn pixel-btn-primary text-sm">
                    进入终局判定 ▶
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
                            <p className="mt-1.5 whitespace-pre-line text-[12px] leading-relaxed text-[#b9c8d4]">{choice.text}</p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </section>
                ) : (
                  <section className="space-y-2" data-daily-actions>
                    <p className="flex flex-wrap items-center gap-2 px-1 text-[11px] tracking-[0.2em] text-muted">
                      白天行动 · 每天随机 {actions.length} 选 1（选完再派人）
                      <span className="pixel-tag text-[9px]">同一局同一天固定，换一局全变</span>
                    </p>
                    {actions.map((action, index) => (
                      <ActionCard
                        key={action.id}
                        label={['A', 'B', 'C', 'D', 'E', 'F', 'G'][index] ?? '·'}
                        title={action.title}
                        subtitle={`${action.subtitle}${action.skillLabel ? ` · 需要${action.skillLabel}` : ''}`}
                        costText={action.costText}
                        lockedReason={action.lockedReason}
                        disabled={busy}
                        tagLabel={action.tagLabel}
                        secret={action.secret}
                        onSelect={() => openDispatch(action.id)}
                      />
                    ))}
                  </section>
                )}
              </>
            )}

            {alive.length < 3 && (
              <p className="px-1 text-[10px] leading-relaxed text-[#5d7386]">
                队伍已经不全了。目标没变：把剩下的人带上船。
              </p>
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
          footnote={state.phase === 'night' ? '点击 / 空格 进入夜晚安排' : undefined}
        />
      )}
    </>
  );
}
