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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import CharacterAvatar from '@/components/CharacterAvatar';
import StatusBar from '@/components/StatusBar';
import ActionCard from '@/components/ActionCard';
import EventLog from '@/components/EventLog';
import SaveButton from '@/components/SaveButton';
import PixelBackdrop, { type Weather } from '@/components/PixelBackdrop';
import StoryDialog from '@/components/StoryDialog';
import OpeningSequence from '@/components/OpeningSequence';
import Tutorial, { type TutorialStep } from '@/components/Tutorial';
import PersonalMomentDialog from '@/components/PersonalMomentDialog';
import type { PersonalMoment } from '@/game/personalMoments';
import { CHARACTER_BY_ID, crewOf } from '@/game/data/characters';
import { charName, minusKey, plusKey, skillScore, type MemberId } from '@/game/data/roster';
import { RATION_OPTIONS, WATCH_OPTIONS, dayIntro, dayMeta, lockReason } from '@/game/data/days';
import {
  availableActions,
  canDispatch,
  dispatchOptions,
  effectiveChance,
  getAction,
  lockRoute,
  nightOutlook,
  performAction,
  resolveNight,
  routeChoices,
  type Action,
  type Scene,
  type StepResult,
} from '@/game/engine';
import {
  aliveMembers,
  captainOf,
  DIFFICULTY_BY_ID,
  MENTAL_LABELS,
  mentalOf,
  obedience,
  originalCaptainAlive,
  statusLabelsOf,
  TOTAL_DAYS,
  type GameState,
} from '@/game/state';
import { getCurrentSlot, loadRun, saveRun } from '@/lib/runStore';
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

/**
 * 开场分镜的「已看过」标记：整个浏览器只播一次。
 * 开场讲的是「怎么流落到岛上」，每一局都一样，重开一局再放一遍只会烦人。
 */
/** 开场按「这一局的种子」记，换一局就重播；刷新同一局不重播 */
const OPENING_SEED_KEY = 'psi.opening.seed';
/** 新手教程：看过（或跳过）一次后就不再自动弹；"从顶栏「教程」重看" 不读写这个标记 */
const TUTORIAL_KEY = 'psi.tutorial.v1';

/**
 * 情境提示（派遣 / 夜晚 / 结算）的"已看过"标记：各记各的。
 * 这三处界面只有玩家真的走到那一步才存在，没法塞进第一天的教程里，
 * 所以拆成三段，各自在对应状态第一次出现时弹一次。
 */
type TipKey = 'dispatch' | 'night' | 'result';
const TIP_KEYS: Record<TipKey, string> = {
  dispatch: 'psi.tip.dispatch.v1',
  night: 'psi.tip.night.v1',
  result: 'psi.tip.result.v1',
};

/**
 * 三段提示的文案只在这里写一份：
 * 情境提示拿它配高亮区域，顶栏「教程」重看时拿它当纯文字步骤，两边不会说岔。
 */
const TIP_TEXT = {
  dispatch: {
    title: '派遣：先挑人，再派出去',
    body: '卡片下方是能派的人。名字后面的 +N 是这次能出的力（越对口越大），再下面是服从度和可能的代价；点人加进来，凑够卡片要求的人数。「预计成功率」会跟着选中的人实时变，派错人不算失败，只是白跑一趟。',
  },
  nightWatch: {
    title: '夜晚之一：谁守夜',
    body: '三档：不守 / 随机 / 亲自指派。值夜能提前拦下野兽、偷粮和风暴，代价是守的人第二天体力 -1 再扣 2；奶鸡的「报晓」不困，拦下概率 85%，其他人 60%。',
  },
  nightRation: {
    title: '夜晚之二：口粮怎么分',
    body: '平均分最稳；伤病优先把多的给伤员；「队长优先」会让其他每人 SAN 再掉 4，队长不在了就别再选它。错乱或痴呆的人别单独派出去，先把 SAN 拉回 32。',
  },
  verdict: {
    title: '结算之一：先看这一条',
    body: '四档结论：成了 / 有得有失 / 没成 / 致命。右边的小标签是这一次带出来的状态（受伤、中毒、生病…），带 + 是加上了，带 − 是没中。',
  },
  deltas: {
    title: '结算之二：数值变了多少',
    body: '这一排是食物、淡水、SAN、体力和材料的增减，红色是变差。左边立绘上标「执行」的就是这次派出去的人；每次结算都会在右边日志留一条，随时能回看。',
  },
};

/** 情境提示：走到对应状态时临时弹的那一段（带高亮区域） */
const TIP_STEPS: Record<TipKey, TutorialStep[]> = {
  dispatch: [{ target: '[data-tut-dispatch]', ...TIP_TEXT.dispatch }],
  night: [
    { target: '[data-tut-watch]', ...TIP_TEXT.nightWatch },
    { target: '[data-tut-ration]', ...TIP_TEXT.nightRation },
  ],
  result: [
    { target: '[data-tut-verdict]', ...TIP_TEXT.verdict },
    { target: '[data-tut-deltas]', ...TIP_TEXT.deltas },
  ],
};

/** 新手教程：前 7 步指界面 / 讲一段规则，最后一步收束整局流程 */
const TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tut-team]',
    title: '左边是整支队伍',
    body: '三人的 SAN、生命、服从度与伤病都在这里，下面几行是食物、淡水、体力和主线进度。SAN 跌破 32 会精神错乱，跌破 14 会痴呆——别让人掉到那条线以下。',
  },
  {
    target: '[data-tut-actions]',
    title: '每天从这几张卡里选 1 张',
    body: '卡面写着需要什么本事、花多少体力；变灰的是材料不够。选完后还要自己挑人去，派对口的人成功率才高。',
  },
  TIP_TEXT.dispatch,
  {
    title: '夜晚：守夜与口粮',
    body: '每晚两件事——谁守夜、口粮怎么分。值夜能拦下野兽与偷粮，守的人第二天更累（奶鸡的报晓例外）；口粮选「队长优先」会让其他每人 SAN 再掉 4。',
  },
  {
    title: '结算：结论条与数值变动',
    body: '每张卡结算后先给四档结论，再列资源增减，红色是变差。第一局第一次走到这三步时，会各自单独弹一次高亮提示。',
  },
  {
    target: '[data-tut-log]',
    title: '发生过的事都记在日志里',
    body: '谁受了伤、物资怎么变、夜里出了什么事，每次结算都会留一条，点开能看全文。',
  },
  {
    target: '[data-tut-rules]',
    title: '忘了规则就点「玩法」',
    body: '成功率公式、SAN 三档、值夜与口粮、结局判定都写在玩法页里，数值和实际结算一致。',
  },
  {
    title: '一局怎么走',
    body: '选行动 → 派人 → 看结算 → 夜里安排值夜和口粮 → 天亮进入下一天。撑到第十夜之后结算结局：只有真的离开岛，才算好结局或遗憾结局。现在选一张卡开始吧。',
  },
];

export default function GamePage() {
  const router = useRouter();
  const [state, setState] = useState<GameState | null>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [sceneSeq, setSceneSeq] = useState(0);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const [ready, setReady] = useState(false);
  const [opening, setOpening] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  /** 当前正在弹的情境提示（派遣 / 夜晚 / 结算），null = 没有 */
  const [tip, setTip] = useState<TipKey | null>(null);
  /** 昼夜切换时的一层薄色过场：只是视觉，播完自己卸掉，不参与任何逻辑 */
  const [wash, setWash] = useState<{ id: number; kind: 'day' | 'night' } | null>(null);
  /** 角色个人小事件队列：本幕剧情关掉之后再依次播放 */
  const [momentQueue, setMomentQueue] = useState<PersonalMoment[]>([]);
  const phaseRef = useRef<string | null>(null);
  const openingSeedRef = useRef<number | null>(null);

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
    // 开场分镜只在第 1 天、还没看过、且没有待读剧情时播一次
    if (
      snapshot.state.day === 1 &&
      snapshot.state.phase === 'day' &&
      !snapshot.scene &&
      window.localStorage.getItem(OPENING_SEED_KEY) !== String(snapshot.state.seed)
    ) {
      openingSeedRef.current = snapshot.state.seed;
      setOpening(true);
    }
    // 第一局、第一天、没有待读剧情时自动出教程；看过（或被跳过）就不再弹
    const tutorialDone = window.localStorage.getItem(TUTORIAL_KEY) === '1';
    if (!tutorialDone && snapshot.state.day === 1 && snapshot.state.phase === 'day' && !snapshot.scene) {
      setTutorialOpen(true);
    }
    setReady(true);
  }, [router]);

  // 进入夜晚安排时，默认挑最会值夜的人（注释和实现以前不一致，这里按值守技能选）
  useEffect(() => {
    if (!state || state.phase !== 'night') return;
    if (watcher) return;
    const alive = aliveMembers(state);
    if (!alive.length) return;
    const best = [...alive].sort((a, b) => skillScore(b.id, 'watch') - skillScore(a.id, 'watch'))[0];
    setWatcher(best.id);
  }, [state, watcher]);

  const persist = useCallback(async (target: GameState) => {
    const record = await saveGame(
      {
        day: target.day,
        phase: target.phase,
        route: target.route,
        stateJson: JSON.stringify(target),
      },
      getCurrentSlot(),
    );
    setLastSavedAt(record.updatedAt);
    setDemo(isDemoMode());
  }, []);

  const apply = useCallback((result: StepResult) => {
    setState(result.state);
    setScene(result.scene);
    setSceneSeq((value) => value + 1);
    saveRun(result.state, result.scene);
    playSceneSfx(result.scene);
    if (result.moments?.length) {
      setMomentQueue((queue) => [...queue, ...result.moments!]);
    }
    if (result.state.phase === 'night') {
      setWatch('none');
      setRation('fair');
      const alive = aliveMembers(result.state);
      // 默认值守人按值守技能挑，和面板/预报里显示的兜底人选保持一致
      const best = [...alive].sort((a, b) => skillScore(b.id, 'watch') - skillScore(a.id, 'watch'))[0];
      setWatcher(best?.id ?? alive[0]?.id ?? null);
    }
  }, []);

  /* ------------------------------ 行动 / 派遣 ------------------------------ */

  const openDispatch = useCallback(
    (actionId: string) => {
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
    },
    [state, busy],
  );

  const toggleDispatch = (id: MemberId) => {
    setAssigned((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      return [...current, id];
    });
    setDispatchError(null);
  };

  const confirmDispatch = useCallback(() => {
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
  }, [state, pending, busy, assigned, apply]);

  /* ------------------------------ 夜晚 ------------------------------ */

  const confirmNight = useCallback(() => {
    if (!state || busy) return;
    setBusy(true);
    try {
      // 听天由命不传 watcher：由引擎在结算这一刻真随机抽人
      const result = resolveNight(state, watch, ration, watch === 'watch' ? watcher : null);
      apply(result);
    } finally {
      setBusy(false);
    }
  }, [state, busy, watch, ration, watcher, apply]);

  /* ------------------------------ 路线 / 继续 ------------------------------ */

  const handleRoute = useCallback(
    (route: 'signal' | 'raft') => {
      if (!state || busy) return;
      setBusy(true);
      try {
        apply(lockRoute(state, route));
      } finally {
        setBusy(false);
      }
    },
    [state, busy, apply],
  );

  const handleContinue = () => {
    if (!state || busy) return;
    if (state.phase === 'ending') {
      router.push('/ending');
      return;
    }
    setScene(null);
    saveRun(state, null);
  };

  const closeOpening = useCallback(() => {
    const seed = openingSeedRef.current;
    if (seed != null) window.localStorage.setItem(OPENING_SEED_KEY, String(seed));
    openingSeedRef.current = null;
    setOpening(false);
  }, []);

  const actions = useMemo(() => (state ? availableActions(state) : []), [state]);
  /** 今晚的守夜 / 出事概率预报：随守夜方式与值守人实时变化 */
  const forecast = useMemo(
    () =>
      state && state.phase === 'night'
        ? nightOutlook(state, watch, watch === 'watch' ? watcher : null)
        : null,
    [state, watch, watcher],
  );
  /** 守夜选项的独立预览：卡片上要显示「选了它会怎样」，不能拿当前选中项的数字 */
  const watchPreview = useMemo(
    () => (state && state.phase === 'night' ? nightOutlook(state, 'watch', watcher) : null),
    [state, watcher],
  );
  /**
   * 情境提示：派遣 / 夜晚 / 结算这三种界面只有玩家真的走到那一步才存在，
   * 所以各在第一次出现时单独弹一次。必须放在下面的提前 return 之前（Hooks 规则）。
   */
  useEffect(() => {
    if (!ready || !state) return;
    if (opening || tutorialOpen || tip || busy || momentQueue.length) return;
    // 基础教程优先：没看过也没跳过，就先把第一天的整页导览走完
    if (window.localStorage.getItem(TUTORIAL_KEY) !== '1') return;
    const unseen = (key: TipKey) => window.localStorage.getItem(TIP_KEYS[key]) !== '1';
    if (scene) {
      if (unseen('result')) setTip('result');
      return;
    }
    if (pending) {
      if (unseen('dispatch')) setTip('dispatch');
      return;
    }
    if (state.phase === 'night' && unseen('night')) setTip('night');
  }, [ready, state, scene, pending, opening, tutorialOpen, tip, busy, momentQueue.length]);

  // 白天 ↔ 夜晚换场时闪一层色，替掉「场景硬切」的突兀感
  useEffect(() => {
    if (!state) return;
    const prev = phaseRef.current;
    phaseRef.current = state.phase;
    if (!prev || prev === state.phase) return;
    if (state.phase === 'night' || state.phase === 'day') {
      setWash({ id: Date.now(), kind: state.phase });
    }
  }, [state]);

  const meta = state ? dayMeta(state) : null;
  const headerMeta = state ? dayMeta({ ...state, day: Math.min(scene?.day ?? state.day, TOTAL_DAYS) }) ?? meta : null;
  const atRouteChoice = Boolean(state && state.day === 3 && state.route === null && state.phase === 'day');
  const nightPanel = Boolean(state && state.phase === 'night' && !scene && !pending);
  /** 当前正在展示的个人小事件（必须等剧情弹窗关掉之后才出现） */
  const activeMoment =
    !scene && !opening && !tutorialOpen && !tip && momentQueue.length > 0 ? momentQueue[0] : null;
  const dismissMoment = useCallback(() => setMomentQueue((queue) => queue.slice(1)), []);

  // 键盘快捷键：1–5 选行动卡、Enter 确认当前步骤、Esc 返回 / 退出弹层
  useEffect(() => {
    if (!ready) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      // 弹窗 / 教程各自处理键盘，避免一次按键穿透两层
      if (opening || tutorialOpen || tip || scene) return;
      if (activeMoment) {
        if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
          event.preventDefault();
          dismissMoment();
        }
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (pending) {
          setPending(null);
          setDispatchError(null);
        } else {
          router.push('/menu');
        }
        return;
      }
      if (event.key === 'Enter') {
        if (busy) return;
        if (pending) {
          event.preventDefault();
          confirmDispatch();
          return;
        }
        if (nightPanel) {
          event.preventDefault();
          confirmNight();
          return;
        }
        return;
      }
      if (/^[1-5]$/.test(event.key) && !busy && state) {
        const index = Number(event.key) - 1;
        if (pending) return;
        if (atRouteChoice) {
          const choices = routeChoices(state);
          if (choices[index]) {
            event.preventDefault();
            handleRoute(choices[index].route);
          }
          return;
        }
        if (state.phase === 'day' && actions[index]) {
          const action = actions[index];
          if (!action.lockedReason) {
            event.preventDefault();
            openDispatch(action.id);
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    ready,
    opening,
    tutorialOpen,
    tip,
    scene,
    activeMoment,
    dismissMoment,
    pending,
    nightPanel,
    atRouteChoice,
    busy,
    state,
    actions,
    router,
    confirmDispatch,
    confirmNight,
    handleRoute,
    openDispatch,
  ]);

  if (!ready || !state || !meta) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-xs tracking-[0.3em] text-muted">
          正在登上孤岛
          <span className="fx-dots ml-1" aria-hidden>
            <span>·</span>
            <span>·</span>
            <span>·</span>
          </span>
        </p>
      </main>
    );
  }

  const continueLabel =
    state.phase === 'ending' ? '查看结局' : state.phase === 'night' ? '进入夜晚安排' : `继续 · 第 ${state.day} 天`;
  const weather = weatherOf(state, scene?.kind ?? null, state.endingId ?? null);
  const alive = aliveMembers(state);
  // 队长阵亡后由继任者接手，界面要跟着换人，否则一个死人还在「派人」
  const actingCaptain = captainOf(state);
  const captainGone = !originalCaptainAlive(state);
  const captain = CHARACTER_BY_ID[actingCaptain.id];

  return (
    <>
      <PixelBackdrop weather={weather} />
      <main className="mx-auto w-full max-w-6xl px-3 py-4 pb-24 sm:px-4 sm:pb-4 lg:px-8">
        {/* 顶部信息条：只留位置、难度与存档，其余信息下沉到左栏 */}
        <header className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-line-soft pb-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => router.push('/menu')}
              className="shrink-0 text-[10px] tracking-[0.18em] text-[#66747e] transition-colors hover:text-sand"
              title="返回主菜单（当前进度已保存在本地）"
            >
              ← 菜单
            </button>
            <button
              type="button"
              onClick={() => setTutorialOpen(true)}
              className="shrink-0 text-[10px] tracking-[0.18em] text-[#66747e] transition-colors hover:text-sand"
              title="重看新手教程"
              data-tut-replay
            >
              教程
            </button>
            <button
              type="button"
              onClick={() => router.push('/rules')}
              className="shrink-0 text-[10px] tracking-[0.18em] text-[#66747e] transition-colors hover:text-sand"
              title="玩法与数值说明"
              data-tut-rules
            >
              玩法
            </button>
            <span className="h-3 w-px bg-line" />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-bold tracking-[0.1em] text-sand">{headerMeta?.title ?? meta.title}</p>
              <p className="text-[10px] tracking-[0.16em] text-[#5f6d77]">{headerMeta?.subtitle ?? meta.subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {demo && <span className="text-[9px] tracking-[0.18em] text-amber/80">本地演示</span>}
            <span className="pixel-tag tabular-nums" data-difficulty-badge>
              {DIFFICULTY_BY_ID[state.difficulty ?? 'normal'].label}
            </span>
            <SaveButton onSave={() => persist(state)} lastSavedAt={lastSavedAt} />
          </div>
        </header>

        <div className="grid gap-3 lg:grid-cols-[300px_1fr]">
          {/* 左：人物栏 + 状态（窄屏时排到行动区后面，先把今天能做的事摆出来） */}
          <aside className="order-2 min-w-0 space-y-3 lg:order-1" data-tut-team>
            <section className="pixel-panel px-3.5 py-3">
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="eyebrow">队伍</h2>
                <span className="text-[10px] tabular-nums text-[#5f6d77]">{alive.length} / 3</span>
              </div>
              <ul className="space-y-2">
                {crewOf(state.crew.map((m) => m.id)).map((character, index) => {
                  const member = state.crew.find((m) => m.id === character.id);
                  if (!member) return null;
                  const isCaptain = actingCaptain.id === character.id;
                  const mental = mentalOf(member);
                  const statusLabels = member.alive ? statusLabelsOf(member) : [];
                  return (
                    <li
                      key={character.id}
                      style={{ '--i': index } as CSSProperties}
                      className={`fx-rise flex items-center gap-2 ${member.alive ? '' : 'opacity-45'}`}
                    >
                      <CharacterAvatar character={character} size={44} />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1 truncate text-xs font-bold text-sand">
                          {character.name}
                          {isCaptain && <span className="text-[10px] text-amber">★ {captainGone ? '代队长' : '队长'}</span>}
                          {!member.alive && (
                            <span className="text-[10px] text-danger">{member.fled ? '离队' : '阵亡'}</span>
                          )}
                        </p>
                        <p className="truncate text-[10px]">
                          <span className="text-good/85">＋{character.plus.name}</span>
                          <span className="mx-1 text-[#3f4a53]">/</span>
                          <span className="text-danger/75">−{character.minus.name}</span>
                        </p>
                        {member.alive && (mental !== 'stable' || statusLabels.length > 0) && (
                          <p className="mt-1 flex flex-wrap items-center gap-1 text-[9px]" data-team-status>
                            {mental !== 'stable' && (
                              <span
                                className={`border px-1 ${
                                  mental === 'dementia' ? 'border-danger/50 text-danger' : 'border-amber/50 text-amber'
                                }`}
                              >
                                {MENTAL_LABELS[mental]}
                              </span>
                            )}
                            {statusLabels.map((label) => (
                              <span key={label} className="border border-danger/40 px-1 text-danger/90">
                                {label}
                              </span>
                            ))}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            <StatusBar state={state} />
          </aside>

          {/* 右：剧情 / 行动 */}
          <section className="order-1 min-w-0 space-y-3 lg:order-2">
            {scene ? null : pending ? (
              /* ---------------- 派遣面板 ---------------- */
              <article className="pixel-panel fx-rise-lg p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold tracking-[0.2em] text-muted">派遣</p>
                    <h2 className="truncate text-[15px] font-bold tracking-[0.06em] text-sand">{pending.title}</h2>
                    <p className="mt-0.5 text-[10px] text-[#66747e]">{pending.subtitle}</p>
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
                    预计成功率 {Math.round(effectiveChance(state, pending, assigned) * 100)}%
                  </span>
                  {state.stamina < pending.staminaCost + (assigned.some((id) => minusKey(id) === 'slow') ? 1 : 0) && (
                    <span className="pixel-tag border-danger/60 text-danger">体力不足 · 硬撑只有 12%</span>
                  )}
                </div>

                <p className="mt-3 text-[10px] tracking-[0.2em] text-muted">{captainGone ? '代队长' : '队长'} {captain?.name} 派人 · 点人加进来</p>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-3" data-tut-dispatch>
                  {dispatchOptions(state, pending).map((option, optionIndex) => {
                    const picked = assigned.includes(option.id);
                    const character = CHARACTER_BY_ID[option.id];
                    const ob = option.obedience;
                    const base = effectiveChance(state, pending, assigned);
                    const atMax = assigned.length >= pending.maxWorkers;
                    let marginalLabel = '';
                    let marginalPct: number | null = null;
                    if (picked) {
                      const without = assigned.filter((item) => item !== option.id);
                      const withoutChance = effectiveChance(state, pending, without);
                      marginalLabel = `已选 · 当前 ${Math.round(base * 100)}%`;
                      marginalPct = Math.round((base - withoutChance) * 100);
                    } else if (!atMax) {
                      const withChance = effectiveChance(state, pending, [...assigned, option.id]);
                      marginalLabel = `选中后 ${Math.round(withChance * 100)}%`;
                      marginalPct = Math.round((withChance - base) * 100);
                    } else {
                      marginalLabel = `人数已满（${pending.maxWorkers} 人）`;
                    }
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => toggleDispatch(option.id)}
                        style={{ '--i': optionIndex } as CSSProperties}
                        className={`fx-rise fx-press border p-2.5 text-left ${
                          picked ? 'border-amber/70 bg-[#141c24]' : 'border-line-soft bg-transparent hover:border-line'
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
                          {option.id === actingCaptain.id && <span className="text-[9px] text-amber">★</span>}
                          <span className="ml-auto shrink-0 text-[10px] text-good">
                            {pending.skillLabel} {option.points > 0 ? `+${option.points}` : option.points}
                          </span>
                        </p>
                        <p className="mt-0.5 truncate text-[10px] text-[#7e8d99]">
                          服从 {ob} · SAN {option.san} · {character?.title}
                        </p>
                        {(option.mental !== 'stable' || option.statuses.length > 0) && (
                          <p className="mt-1 flex flex-wrap items-center gap-1 text-[9px]" data-dispatch-status>
                            {option.mental !== 'stable' && (
                              <span
                                className={`border px-1 ${
                                  option.mental === 'dementia'
                                    ? 'border-danger/50 text-danger'
                                    : 'border-amber/50 text-amber'
                                }`}
                              >
                                {MENTAL_LABELS[option.mental]}
                              </span>
                            )}
                            {option.statuses.map((label) => (
                              <span key={label} className="border border-danger/40 px-1 text-danger/90">
                                {label}
                              </span>
                            ))}
                          </p>
                        )}
                        {option.warn && <p className="mt-0.5 truncate text-[10px] text-danger">−{option.warn}</p>}
                        <p
                          className="mt-1 flex items-center justify-between gap-1 border-t border-line-soft/70 pt-1 text-[10px]"
                          data-dispatch-marginal={option.id}
                        >
                          <span className="truncate text-[#8e9ba5]">{marginalLabel}</span>
                          {marginalPct !== null && (
                            <span
                              className={`shrink-0 font-bold tabular-nums ${
                                marginalPct >= 0 ? 'text-good' : 'text-danger'
                              }`}
                            >
                              {marginalPct >= 0 ? `+${marginalPct}%` : `${marginalPct}%`}
                            </span>
                          )}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {dispatchError && <p className="mt-2 text-[11px] text-danger">{dispatchError}</p>}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="text-[11px] text-muted">
                      已派：
                      {assigned.length
                        ? assigned.map((id) => `${charName(id)}${minusKey(id) === 'slow' ? '(慢)' : ''}`).join('、')
                        : '还没派人'}
                    </p>
                    <span className="text-[10px] text-[#5f6d77]">Enter 确认 · Esc 返回</span>
                  </div>
                  <button
                    type="button"
                    onClick={confirmDispatch}
                    disabled={busy || assigned.length === 0}
                    title="按 Enter 确认"
                    className="pixel-btn pixel-btn-primary text-xs sm:text-sm"
                  >
                    派出去 ▶
                  </button>
                </div>
              </article>
            ) : nightPanel ? (
              /* ---------------- 值夜 / 口粮面板 ---------------- */
              <article className="pixel-panel fx-rise-lg p-4 sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-[13px] font-bold tracking-[0.12em] text-sand">夜色降下来</h2>
                  <span className="text-[10px] tracking-[0.14em] text-[#5f6d77]">睡前两件事</span>
                </div>

                {forecast && (
                  <div
                    className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border border-line-soft bg-[#070c10]/60 px-2.5 py-1.5 text-[11px] text-[#a8b4bd]"
                    data-night-forecast
                  >
                    <span>
                      今晚出事概率约{' '}
                      <b className="font-bold tabular-nums text-amber">
                        {Math.round(forecast.dangerChance * 100)}%
                      </b>
                    </span>
                    <span className="text-[#3f4a53]">|</span>
                    <span>
                      守夜可拦下{' '}
                      <b className="font-bold tabular-nums text-good">
                        {Math.round(forecast.interceptChance * 100)}%
                      </b>
                    </span>
                    <span className="text-[#3f4a53]">|</span>
                    <span>
                      {watch === 'none'
                        ? '全员多恢复 1 体力'
                        : watch === 'random'
                          ? '守夜者次日体力 -4（抽到奶鸡不扣）'
                          : forecast.isDawn
                            ? '守夜者是报晓，不扣体力'
                            : `守夜者次日体力 -${forecast.staminaCost || 4}`}
                    </span>
                    {watch === 'random' && (
                      <span className="basis-full text-[10px] text-[#8e9ba5]" data-random-watcher>
                        听天由命：不提前公布人选，确认过夜后才揭晓；抽中的人带「天选」——15% 概率睡着（睡着 SAN -3），拦下事件 +10%（普通 70% / 奶鸡 95%）
                      </span>
                    )}
                    {watch === 'watch' && forecast.effectiveChance === 0 && (
                      <span className="basis-full text-[10px] text-danger">守夜人已经痴呆，这一晚守不住。</span>
                    )}
                    {watch === 'watch' && forecast.effectiveChance > 0 && forecast.effectiveChance < 1 && (
                      <span className="basis-full text-[10px] text-amber">守夜人精神错乱，只有一半概率守得住。</span>
                    )}
                  </div>
                )}

                {!originalCaptainAlive(state) && (
                  <p className="mt-2 border-l-2 border-amber/60 pl-2.5 text-[11px] leading-[1.8] text-[#d9c79a]">
                    队长 {charName(state.captain)} 不在了，现在由 {charName(captainOf(state).id)} 代队。
                    口粮建议改「平均分」或「伤病优先」——「队长优先」会让其他每人再掉 4 SAN；
                    错乱 / 痴呆的人别单独派出去，先把 SAN 拉回 32 再冲主线。
                  </p>
                )}

                <div className="mt-3 grid gap-2 sm:grid-cols-3" data-tut-watch>
                  {WATCH_OPTIONS.map((option, optionIndex) => {
                    const picked = watch === option.id;
                    const preview = option.id === 'watch' ? watchPreview : null;
                    let badge = '';
                    let badge2 = '';
                    if (option.id === 'watch') {
                      badge = `拦下 ${Math.round((preview?.interceptChance ?? 0) * 100)}%`;
                      badge2 = preview?.isDawn ? '报晓 · 不扣体力' : '守夜者体力 -4';
                    } else if (option.id === 'none') {
                      badge = '无法拦截';
                      badge2 = '全员体力 +1';
                    } else {
                      badge = '随机 1 人';
                      badge2 = '天选：拦截 +10% · 15% 睡着';
                    }
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          setWatch(option.id as WatchMode);
                          if (option.id === 'watch' && !watcher) setWatcher(alive[0]?.id ?? null);
                        }}
                        style={{ '--i': optionIndex } as CSSProperties}
                        className={`fx-rise fx-press border p-2.5 text-left ${
                          picked ? 'border-amber/70 bg-[#141c24]' : 'border-line-soft bg-transparent hover:border-line'
                        }`}
                      >
                        <p className="text-[12px] font-bold text-sand">{option.title}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                          <span className="border border-amber/45 bg-amber/10 px-1.5 py-0.5 font-semibold text-amber">
                            {badge}
                          </span>
                          <span className="border border-line-soft px-1.5 py-0.5 text-[#8e9ba5]">{badge2}</span>
                        </p>
                        <p className="mt-0.5 text-[10px] text-[#66747e]">{option.subtitle}</p>
                        <p className="mt-1 text-[10px] leading-snug text-[#8e9ba5]">{option.detail}</p>
                      </button>
                    );
                  })}
                </div>

                {watch === 'watch' && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] tracking-[0.16em] text-[#5f6d77]">派谁守</span>
                    {alive.map((member) => {
                      const picked = watcher === member.id;
                      const bonus = plusKey(member.id) === 'dawn';
                      return (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => setWatcher(member.id)}
                          className={`border px-2 py-1 text-[11px] transition-colors ${
                            picked ? 'border-amber/70 text-amber' : 'border-line-soft text-[#a8b4bd] hover:border-line'
                          }`}
                        >
                          {charName(member.id)}
                          {bonus && <span className="ml-1 text-[9px] text-good">报晓</span>}
                          <span className="ml-1 text-[9px] text-[#5f6d77]">服从 {obedience(member)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="mt-3 grid gap-2 sm:grid-cols-3" data-tut-ration>
                  {RATION_OPTIONS.map((option, optionIndex) => {
                    const picked = ration === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setRation(option.id as RationMode)}
                        style={{ '--i': optionIndex } as CSSProperties}
                        className={`fx-rise fx-press border p-2.5 text-left ${
                          picked ? 'border-amber/70 bg-[#141c24]' : 'border-line-soft bg-transparent hover:border-line'
                        }`}
                      >
                        <p className="text-[12px] font-bold text-sand">{option.title}</p>
                        <p className="mt-0.5 text-[10px] text-[#66747e]">{option.subtitle}</p>
                        <p className="mt-1 text-[10px] leading-snug text-[#8e9ba5]">{option.detail}</p>
                      </button>
                    );
                  })}
                </div>

                <p className="mt-2.5 text-[10px] text-[#5f6d77]">
                  今晚消耗：每人 1 份食物 + 1 份淡水；现有 {state.food} 食物 / {state.water} 淡水。
                </p>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
                  <span className="text-[10px] text-[#5f6d77]">Enter 确认 · Esc 返回菜单</span>
                  <button
                    type="button"
                    onClick={confirmNight}
                    disabled={busy}
                    title="按 Enter 确认"
                    className="pixel-btn pixel-btn-primary text-[12px]"
                  >
                    睡过去 ▶
                  </button>
                </div>
              </article>
            ) : (
              <>
                <article key={state.day} className="rule-quote fx-rise bg-[#060a0e]/55 py-2.5 pr-2" data-day-intro>
                  <p className="eyebrow">
                    第{' '}
                    <span key={state.day} className="fx-tick">
                      {Math.min(state.day, TOTAL_DAYS)}
                    </span>{' '}
                    天
                  </p>
                  <p className="mt-1.5 whitespace-pre-line text-[13px] leading-[1.95] text-[#c9c4ba]">{dayIntro(state)}</p>
                </article>

                {atRouteChoice ? (
                  <section className="space-y-2" data-tut-actions>
                    <p className="px-1 text-[10px] tracking-[0.2em] text-[#5f6d77]">
                      必须二选一，选定后不可回退
                      <span className="ml-2 tracking-[0.1em] text-[#43505a]">按 1 / 2 选择</span>
                    </p>
                    {routeChoices(state).map((choice, index) => (
                      <button
                        key={choice.route}
                        type="button"
                        onClick={() => handleRoute(choice.route)}
                        disabled={busy}
                        style={{ '--i': index } as CSSProperties}
                        className="group fx-rise fx-press w-full border border-line bg-[#0b1116]/80 p-4 text-left hover:border-[#43545f] hover:bg-[#101820]"
                      >
                        <div className="flex items-start gap-3">
                          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center border border-line text-[10px] font-bold text-[#8e9ba5] group-hover:border-amber group-hover:text-amber">
                            {index === 0 ? 'A' : 'B'}
                          </span>
                          <div>
                            <p className="text-[13px] font-bold text-sand">{choice.title}</p>
                            <p className="text-[10px] tracking-[0.1em] text-[#66747e]">{choice.subtitle}</p>
                            <p className="mt-1.5 whitespace-pre-line text-[12px] leading-relaxed text-[#a8b4bd]">{choice.text}</p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </section>
                ) : (
                  <section className="space-y-1.5" data-daily-actions data-tut-actions>
                    <p className="flex flex-wrap items-baseline gap-2 px-1 text-[11px] font-semibold tracking-[0.14em] text-[#8e9ba5]">
                      今日行动
                      <span className="text-[10px] font-normal tracking-[0.1em] text-[#5f6d77]">
                        每天随机 {actions.length} 选 1
                      </span>
                      <span className="ml-auto text-[10px] font-normal tracking-[0.1em] text-[#43505a]">
                        按 1–{Math.min(5, actions.length)} 选择
                      </span>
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
                        tagKey={action.tag}
                        index={index}
                        illust={action.illust}
                        secret={action.secret}
                        onSelect={() => openDispatch(action.id)}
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
          locked={Boolean(tip)}
          footnote={state.phase === 'night' ? '点击 / 空格 进入夜晚安排' : undefined}
        />
      )}

      {wash && (
        <div
          key={wash.id}
          aria-hidden
          onAnimationEnd={() => setWash(null)}
          className={`fx-wash ${wash.kind === 'night' ? 'fx-wash-night' : 'fx-wash-day'}`}
        />
      )}

      {activeMoment && (
        <PersonalMomentDialog key={activeMoment.id} moment={activeMoment} onDone={dismissMoment} />
      )}

      {opening && <OpeningSequence onDone={closeOpening} />}

      {tutorialOpen && !opening && (
        <Tutorial
          steps={TUTORIAL_STEPS}
          finalLabel="知道了，开始"
          onDone={() => {
            window.localStorage.setItem(TUTORIAL_KEY, '1');
            setTutorialOpen(false);
          }}
        />
      )}

      {tip && !tutorialOpen && !opening && (
        <Tutorial
          contextKey={tip}
          steps={TIP_STEPS[tip]}
          finalLabel="知道了，继续"
          onDone={() => {
            window.localStorage.setItem(TIP_KEYS[tip], '1');
            setTip(null);
          }}
        />
      )}
    </>
  );
}
