'use client';

/**
 * 剧情弹窗：淡入淡出 + 上浮 + 打字机 + 分页。
 *
 * 对齐桌面像素版 `ui/dialog.py` 的观感：
 *   - 淡入 300ms，透明度 0→1，整块从下方浮起 18px，背后遮罩同步变浓；
 *   - 淡出 220ms 反向收缩，播完才通知父组件继续，避免上一幕闪一下就被下一幕盖掉；
 *   - 正文 46 字/秒逐字显示，打完才允许翻页；打字过程中点一下直接出全文；
 *   - 一页装满自动分页，底部提示「点击 / 空格 继续」。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Scene } from '@/game/engine';
import { MENTAL_LABELS, type Delta, type Verdict } from '@/game/state';
import { TIER_LABEL } from '@/game/data/endings';
import { CHARACTER_BY_ID } from '@/game/data/characters';
import type { MemberId } from '@/game/data/roster';
import { asset } from '@/lib/asset';
import IncidentReel from './IncidentReel';

const CHARS_PER_PAGE = 170;
/** 46 字/秒 ≈ 每 22ms 一个字 */
const CHAR_INTERVAL_MS = 22;
const FADE_OUT_MS = 220;

const TONE_BORDER: Record<Scene['tone'], string> = {
  good: '#37553f',
  bad: '#5c2d29',
  grim: '#5c2d29',
  neutral: '#2a3740',
};

const KIND_LABEL: Record<Scene['kind'], string> = {
  action: '白天行动',
  night: '夜晚结算',
  route: '路线锁定',
  ending: '本局结束',
  system: '剧情',
};

/** 结论等级：颜色 + 词，玩家一眼就知道这一下成了没有 */
const VERDICT_STYLE: Record<Verdict, { label: string; color: string; border: string; bg: string }> = {
  success: { label: '成了', color: '#6d9878', border: '#2f4136', bg: 'rgba(109,152,120,0.10)' },
  mixed: { label: '有得有失', color: '#d0a05c', border: '#4a3a22', bg: 'rgba(208,160,92,0.10)' },
  fail: { label: '没成', color: '#bb4c43', border: '#482a26', bg: 'rgba(187,76,67,0.10)' },
  fatal: { label: '致命', color: '#b84139', border: '#50211d', bg: 'rgba(184,65,57,0.16)' },
  neutral: { label: '局势', color: '#7e93a3', border: '#2a3740', bg: 'rgba(126,147,163,0.08)' },
};

/** 按段落切页：优先在段落边界断开，单段超长才硬切 */
function paginate(paragraphs: string[], maxChars: number): string[] {
  const pages: string[] = [];
  let buffer = '';
  const flush = () => {
    if (buffer.trim()) pages.push(buffer.trim());
    buffer = '';
  };
  for (const raw of paragraphs) {
    const para = raw.trim();
    if (!para) continue;
    if (para.length > maxChars) {
      flush();
      for (let i = 0; i < para.length; i += maxChars) {
        pages.push(para.slice(i, i + maxChars));
      }
      continue;
    }
    if (buffer.length + para.length + 2 > maxChars) flush();
    buffer = buffer ? `${buffer}\n\n${para}` : para;
  }
  flush();
  return pages.length > 0 ? pages : [''];
}

function DeltaChips({ deltas }: { deltas: Delta[] }) {
  if (deltas.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {deltas.map((delta, index) => {
        const positive = delta.value > 0;
        return (
          <span
            key={delta.label}
            className="fx-pop border px-1.5 py-0.5 text-[11px] font-bold tabular-nums"
            style={
              {
                '--i': index,
                color: positive ? '#6d9878' : '#bb4c43',
                borderColor: positive ? '#2f4136' : '#482a26',
                backgroundColor: positive ? 'rgba(109,152,120,0.08)' : 'rgba(187,76,67,0.08)',
              } as CSSProperties
            }
          >
            {delta.label} {positive ? `+${delta.value}` : delta.value}
          </span>
        );
      })}
    </div>
  );
}

interface StoryDialogProps {
  scene: Scene;
  /** 关闭动画播完后调用：由父组件决定是进夜晚、看结局，还是回到选择界面 */
  onContinue: () => void;
  continueLabel: string;
  busy?: boolean;
  /** 弹窗压住整屏时的额外提示（例如"终局判定"） */
  footnote?: string;
  /**
   * 有覆盖层（新手情境提示）盖在上面时置 true：
   * 屏蔽点击 / 空格 / Esc 的推进，否则两套键盘监听会同时响应，
   * 玩家按一次回车既翻过教程又跳过整幕剧情。
   */
  locked?: boolean;
}

export default function StoryDialog({
  scene,
  onContinue,
  continueLabel,
  busy,
  footnote,
  locked = false,
}: StoryDialogProps) {
  const [phase, setPhase] = useState<'in' | 'out'>('in');
  const [pageIndex, setPageIndex] = useState(0);
  const [typed, setTyped] = useState(0);
  const closingRef = useRef(false);
  /** 本幕有没有状态插画要播：scene 一换就从头播 */
  const [reelOn, setReelOn] = useState(() => Boolean(scene.incidents?.length));

  const pages = useMemo(() => paginate(scene.paragraphs, CHARS_PER_PAGE), [scene.paragraphs]);
  const page = pages[Math.min(pageIndex, pages.length - 1)] ?? '';
  const typing = typed < page.length;
  const lastPage = pageIndex >= pages.length - 1;

  /**
   * 这一幕谁出场：白天行动用被派出去的人，夜晚 / 路线 / 结局用还活着的人。
   * 立绘放在插图下方，像视觉小说里"说话的人站在画面前"。
   */
  const featured = useMemo<MemberId[]>(() => {
    if (scene.assigned?.length) return scene.assigned.slice(0, 3);
    const crew = scene.crewStatus ?? [];
    const living = crew.filter((member) => member.alive).map((member) => member.id);
    return (living.length ? living : crew.map((member) => member.id)).slice(0, 3);
  }, [scene]);

  // 换页时重新计时
  useEffect(() => {
    setPageIndex(0);
    setTyped(0);
    setReelOn(Boolean(scene.incidents?.length));
  }, [scene]);

  // 打字机：换页后从 0 重新逐字显示（否则第二页会带着上一页的进度直接露出半页）
  useEffect(() => {
    setTyped(0);
    let timer = 0;
    timer = window.setInterval(() => {
      setTyped((value) => {
        if (value >= page.length) {
          window.clearInterval(timer);
          return value;
        }
        return value + 1;
      });
    }, CHAR_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [page, pageIndex]);

  // 弹窗打开时锁住页面滚动
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const close = useCallback(() => {
    if (locked) return;
    if (closingRef.current) return;
    closingRef.current = true;
    setPhase('out');
    window.setTimeout(() => onContinue(), FADE_OUT_MS);
  }, [locked, onContinue]);

  /** 空格 / 点击：打字中先出全文，否则翻页，最后一页则关闭 */
  const advance = useCallback(() => {
    if (locked || closingRef.current || busy) return;
    // 状态插画播放时，第一下只关插画，不翻页——避免玩家还没看到就跳进下一幕
    if (reelOn) {
      setReelOn(false);
      return;
    }
    if (typing) {
      setTyped(page.length);
      return;
    }
    if (!lastPage) {
      setPageIndex((value) => value + 1);
      return;
    }
    close();
  }, [busy, close, lastPage, locked, page.length, reelOn, typing]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        advance();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        if (reelOn) setReelOn(false);
        else close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [advance, close, reelOn]);

  // 致命 / 没成：整幕给一次受击感（红雾 + 轻微抖动），成了 / 有得有失不加
  const hit = scene.verdict === 'fatal' || scene.verdict === 'fail';

  return (
    <div
      className={`story-layer fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 ${
        hit ? 'fx-shake' : ''
      }`}
      data-phase={phase}
      role="dialog"
      aria-modal="true"
      aria-label={scene.title}
    >
      {/* 遮罩：浓度随弹窗一起变化，形成"剧情浮上来"的层次。
          这里不加 backdrop-blur：全屏模糊叠加 300ms 透明度动画会让桌面端掉到 30fps，
          而 1.5px 的模糊在 62% 暗底上肉眼几乎看不出来。 */}
      <div className="story-veil absolute inset-0 bg-[#06090e]/62" data-phase={phase} onClick={advance} />

      {hit && <div className="fx-hit-bad" aria-hidden data-verdict-hit={scene.verdict} />}

      <div
        className="story-dialog relative max-h-[92vh] w-full max-w-5xl overflow-y-auto border bg-panel shadow-[0_50px_90px_-40px_rgba(0,0,0,0.95)]"
        style={{ borderColor: TONE_BORDER[scene.tone] }}
        data-phase={phase}
      >
        {/* 标题栏 */}
        <div className="flex items-start justify-between gap-3 border-b border-line-soft px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-bold tracking-[0.1em] text-sand sm:text-base">{scene.title}</h2>
            <p className="text-[9px] tracking-[0.2em] text-[#5f6d77]">
              第 {scene.day} 天 · {KIND_LABEL[scene.kind]}
            </p>
          </div>
          <span className="pixel-tag shrink-0">
            {scene.kind === 'ending' && scene.tier
              ? TIER_LABEL[scene.tier]
              : pages.length > 1
                ? `${pageIndex + 1} / ${pages.length}`
                : '剧情'}
          </span>
        </div>

        <div className="grid gap-0 sm:grid-cols-[minmax(0,44%)_minmax(0,1fr)]">
          {/* 左：剧情插图 */}
          <div className="relative flex flex-col border-b border-line-soft sm:border-b-0 sm:border-r">
            {/* 桌面端让插图撑满整列高度，避免正文短时右侧/左下出现大片空白 */}
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0a1119] sm:aspect-auto sm:min-h-[220px] sm:flex-1">
              {/* 像素图用原生 img，保留最近邻放大的颗粒感 */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={asset(`/images/illust/${scene.illust}.webp`)}
                alt=""
                className="h-full w-full object-cover"
                style={{ imageRendering: 'pixelated' }}
                draggable={false}
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a1119]/55 via-transparent to-transparent" />

              {/* 伤病 / 死亡：盖在插图上逐张播完再露出原图 */}
              {reelOn && scene.incidents && scene.incidents.length > 0 && (
                <IncidentReel incidents={scene.incidents} onDone={() => setReelOn(false)} />
              )}
            </div>

            {/* 人物立绘：结果呈现时让"是谁做的这件事"一眼可见 */}
            {featured.length > 0 && (
              <div className="shrink-0 border-t border-line-soft bg-[#080d12] px-2 pb-1 pt-1.5">
                <div className="mb-1 flex items-center justify-between px-0.5">
                  <span className="text-[9px] tracking-[0.2em] text-muted">
                    {scene.assigned?.length ? '这一趟去了' : '岛上的人'}
                  </span>
                  <span className="text-[9px] tabular-nums text-[#4f6373]">{featured.length} 人</span>
                </div>
                <div className="flex items-end justify-center gap-1.5">
                  {featured.map((id) => {
                    const character = CHARACTER_BY_ID[id];
                    if (!character) return null;
                    const acted = Boolean(scene.assigned?.includes(id));
                    return (
                      <div key={id} className="flex min-w-0 flex-1 flex-col items-center sm:max-w-[100px]">
                        <div className="story-portrait h-[84px] w-full sm:h-[104px]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={character.image}
                            alt={`${character.name}立绘`}
                            data-portrait={id}
                            className="h-full w-full"
                            draggable={false}
                          />
                        </div>
                        <span
                          className={`w-full truncate text-center text-[9px] ${acted ? 'text-amber' : 'text-sand'}`}
                        >
                          {character.name}
                          {acted ? ' · 执行' : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {scene.notes.length > 0 && (
              <ul className="hidden shrink-0 space-y-0.5 px-4 py-2.5 sm:block">
                {scene.notes.map((note, index) => (
                  <li
                    key={index}
                    style={{ '--i': index } as CSSProperties}
                    className="fx-rise text-[11px] leading-relaxed text-[#7e8d99]"
                  >
                    · {note}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* 右：结论条 + 正文 + 数值变化 */}
          <div className="flex min-h-[170px] flex-col px-4 py-3.5 sm:px-5">
            {/* 结论条：选完立刻知道"成了没有 + 一句话结果" */}
            {(() => {
              const style = VERDICT_STYLE[scene.verdict];
              return (
                <div
                  className="fx-stamp mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-l px-2.5 py-1.5"
                  data-tut-verdict
                  style={{ borderColor: style.color, backgroundColor: style.bg }}
                >
                  <span
                    className="shrink-0 text-[12px] font-black tracking-[0.12em]"
                    style={{ color: style.color }}
                  >
                    {style.label}
                  </span>
                  {scene.headline && (
                    <>
                      <span className="text-[11px]" style={{ color: style.border }}>
                        ·
                      </span>
                      <span className="min-w-0 text-[12px] leading-snug text-[#d6d1c6]">{scene.headline}</span>
                    </>
                  )}
                  {scene.status.length > 0 && (
                    <span className="ml-auto flex flex-wrap gap-1">
                      {scene.status.map((item) => (
                        <span
                          key={item.label}
                          className="border px-1.5 py-0.5 text-[10px]"
                          style={{
                            color: item.on ? '#d0a05c' : '#7e93a3',
                            borderColor: item.on ? '#4a3a22' : '#2a3740',
                          }}
                        >
                          {item.on ? `+ ${item.label}` : `− ${item.label}`}
                        </span>
                      ))}
                    </span>
                  )}
                </div>
              );
            })()}

            {scene.event && (
              <div
                className="fx-rise mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-l px-2.5 py-1.5"
                data-day-event
                style={{
                  borderColor: scene.event.tone === 'bad' ? '#5c2d29' : '#4a3a22',
                  backgroundColor: scene.event.tone === 'bad' ? 'rgba(187,76,67,0.08)' : 'rgba(208,160,92,0.07)',
                }}
              >
                <span
                  className="shrink-0 text-[10px] font-bold tracking-[0.15em]"
                  style={{ color: scene.event.tone === 'bad' ? '#bb4c43' : '#d0a05c' }}
                >
                  ✦ 随机事件
                </span>
                <span className="min-w-0 text-[11px] leading-snug text-[#d6d1c6]">
                  {scene.event.title} · {scene.event.headline}
                </span>
              </div>
            )}

            {scene.reactions && scene.reactions.length > 0 && (
              <div
                className="fx-rise mb-2.5 space-y-1 border-l-2 border-amber/50 pl-2.5"
                data-captain-reactions
              >
                <p className="text-[9px] tracking-[0.2em] text-[#5f6d77]">队伍里有人开口了</p>
                {scene.reactions.map((reaction) => (
                  <p key={reaction.id} className="text-[11.5px] leading-relaxed text-[#d6d1c6]">
                    <span className="font-bold text-amber">{reaction.name}</span>
                    <span className="text-[#7e8d99]">：</span>
                    {reaction.line}
                  </p>
                ))}
              </div>
            )}

            <p className="whitespace-pre-line text-[13px] leading-[1.95] text-[#d6d1c6] sm:text-[14px]">
              {page.slice(0, typed)}
              {typing && <span className="story-caret" />}
            </p>

            {scene.crewStatus && scene.crewStatus.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-1.5">
                {scene.crewStatus.map((member) => {
                  const mental = member.mental ?? 'stable';
                  const low = mental !== 'stable';
                  const character = CHARACTER_BY_ID[member.id];
                  return (
                    <div
                      key={member.id}
                      className="fx-rise flex items-start gap-1 border px-1.5 py-1"
                      style={
                        {
                          '--i': scene.crewStatus?.indexOf(member) ?? 0,
                          borderColor: member.alive ? (low ? '#5a2020' : '#2b3f52') : '#2f3742',
                          backgroundColor: member.alive ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.35)',
                          opacity: member.alive ? 1 : 0.6,
                        } as CSSProperties
                      }
                    >
                      {/* 窄屏隐藏小头像，避免把「SAN / 生命」挤到折行；人物图由左侧立绘带承担 */}
                      <div className="mt-0.5 hidden h-7 w-7 shrink-0 overflow-hidden border border-line-soft bg-[#0a1119] sm:block">
                        {character && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={character.bust}
                            alt={`${member.name}头像`}
                            data-crew-avatar={member.id}
                            className="h-full w-full object-cover"
                            style={{ imageRendering: 'pixelated' }}
                            draggable={false}
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1 truncate text-[10px] font-bold text-sand">
                          {member.name}
                          {member.captain && <span className="text-amber">★</span>}
                          {!member.alive && <span className="text-danger">阵亡</span>}
                        </p>
                        <p className="text-[9px] tabular-nums text-muted">
                          SAN <b style={{ color: low ? '#bb4c43' : '#6d9878' }}>{member.san}</b> · 生命{' '}
                          <b className="text-sand">{member.hp}</b>
                        </p>
                        <p className="truncate text-[9px] text-[#7e8d99]">
                          {mental !== 'stable' && (
                            <span className={mental === 'dementia' ? 'text-danger' : 'text-amber'}>
                              {MENTAL_LABELS[mental]} ·{' '}
                            </span>
                          )}
                          {member.statuses.length ? member.statuses.join('·') : '正常'}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {scene.deltas.length > 0 && (
              <div className="mt-3 border-t border-line-soft pt-2.5" data-tut-deltas>
                <p className="mb-1.5 text-[9px] tracking-[0.2em] text-[#5f6d77]">资源变动</p>
                <DeltaChips deltas={scene.deltas} />
              </div>
            )}

            {scene.notes.length > 0 && (
              <ul className="mt-3 border-t border-line-soft pt-2.5 sm:hidden">
                <li className="mb-1 list-none text-[9px] tracking-[0.2em] text-[#5f6d77]">结果与代价</li>
                {scene.notes.map((note, index) => (
                  <li
                    key={index}
                    style={{ '--i': index } as CSSProperties}
                    className="fx-rise text-[11px] leading-relaxed text-[#7e8d99]"
                  >
                    · {note}
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-auto flex items-center justify-between gap-3 pt-3">
              <button type="button" onClick={advance} className="text-[10px] tracking-[0.2em] text-muted hover:text-amber">
                {typing ? '点击 / 空格 直接出全文' : lastPage ? footnote ?? '点击 / 空格 继续' : '点击 / 空格 下一段'}
                {!typing && <span className="story-hint ml-1 inline-block">▶</span>}
              </button>
              <button
                type="button"
                onClick={advance}
                disabled={busy}
                className="pixel-btn pixel-btn-primary shrink-0 text-xs sm:text-sm"
              >
                {typing ? '跳过打字' : continueLabel} ▶
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
