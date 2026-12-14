'use client';

/**
 * 漫画式过场：一页分镜，逐格渐入。
 *
 * 版面不是「一样大的四张图」，而是按每行的权重切分高度、行内再按权重切分宽度，
 * 所以能排出大小不一的主次分镜（参考纸页漫画的构图）。
 * 每一格先出空画框，再让画面淡入、旁白条从下方推上来、对白气泡最后弹出来。
 *
 * 同一套组件供开场与结局复用：`script` 决定内容，`rootAttr` 决定测试用的根标记。
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { asset } from '@/lib/asset';
import type { ComicScript } from '@/game/data/comics';

/** 第一格出现前的静场 */
const LEAD = 520;
/** 每格之间的间隔：够读完上一格旁白 */
const STEP = 1250;
/** 全部出完到按钮亮起的余量 */
const TAIL = 800;

interface Props {
  script: ComicScript;
  onDone: () => void;
  /** 根节点的 data 属性名，例如 data-opening / data-ending-comic */
  rootAttr: 'data-opening' | 'data-ending-comic';
  /** 分镜的 data 属性名，例如 data-opening-panel */
  panelAttr: 'data-opening-panel' | 'data-ending-panel';
  /** 顶部右侧按钮文案（默认「跳过 ▸」） */
  skipLabel?: string;
  ariaLabel: string;
}

export default function ComicSequence({
  script,
  onDone,
  rootAttr,
  panelAttr,
  skipLabel = '跳过 ▸',
  ariaLabel,
}: Props) {
  const total = useMemo(
    () => script.rows.reduce((sum, row) => sum + row.panels.length, 0),
    [script.rows],
  );
  const [revealed, setRevealed] = useState(0);
  const [ready, setReady] = useState(false);

  const finish = useCallback(() => onDone(), [onDone]);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setRevealed(total);
      setReady(true);
      return;
    }
    const timers: number[] = [];
    for (let index = 0; index < total; index += 1) {
      timers.push(window.setTimeout(() => setRevealed(index + 1), LEAD + index * STEP));
    }
    timers.push(window.setTimeout(() => setReady(true), LEAD + (total - 1) * STEP + TAIL));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [total]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish();
        return;
      }
      if ((event.key === 'Enter' || event.key === ' ') && ready) {
        event.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ready, finish]);

  const attrs = { [rootAttr]: 'true' } as Record<string, string>;

  return (
    <div
      {...attrs}
      className="comic-sheet fixed inset-0 z-[90] flex flex-col bg-[#04070a]"
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      {/* 纸面：网点 + 暗角 + 顶部天光，让它看起来像印出来的一页 */}
      <div className="comic-grain pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_-10%,rgba(107,147,168,0.16),transparent_60%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_50%,transparent_58%,rgba(2,4,6,0.72)_100%)]" />

      <header className="relative flex items-center justify-between gap-3 px-3 pb-1.5 pt-3 sm:px-7 sm:pt-4">
        <div className="min-w-0">
          <p className="truncate text-[9px] tracking-[0.32em] sm:text-[10px]" style={{ color: script.accent }}>
            {script.eyebrow}
          </p>
          <h2 className="mt-0.5 truncate text-[13px] font-black tracking-[0.16em] text-sand sm:text-[15px]">
            {script.title}
          </h2>
        </div>
        <button
          type="button"
          onClick={finish}
          className="shrink-0 border border-line px-2.5 py-1 text-[10px] tracking-[0.2em] text-[#8e9ba5] transition-colors hover:border-[#43545f] hover:text-sand"
          {...(rootAttr === 'data-opening'
            ? { 'data-opening-skip': 'true', 'data-comic-skip': 'true' }
            : { 'data-ending-comic-skip': 'true', 'data-comic-skip': 'true' })}
        >
          {skipLabel}
        </button>
      </header>

      {/* 分镜页：行按权重分高度，行内按权重分宽度 */}
      <div className="relative flex min-h-0 flex-1 flex-col gap-1.5 px-2.5 py-1.5 sm:gap-2 sm:px-6 sm:py-2">
        {script.rows.map((row, rowIndex) => (
          <div
            key={`row-${rowIndex}`}
            className="flex min-h-0 gap-1.5 sm:gap-2"
            style={{ flexGrow: row.weight, flexBasis: 0 }}
          >
            {row.panels.map((panel) => {
              // 序号直接用数据里的 no（每页都是 01…N 连续），不在渲染期改闭包变量
              const order = Number(panel.no);
              const shown = Number.isFinite(order) && order <= revealed;
              return (
                <figure
                  key={panel.no}
                  {...{ [panelAttr]: panel.no, 'data-comic-panel': panel.no }}
                  data-shown={shown ? '1' : '0'}
                  className={`comic-frame relative min-w-0 overflow-hidden border bg-[#060b10] transition-colors duration-700 ${
                    shown ? 'border-[#b9b3a5]/70' : 'border-[#1b242c]'
                  }`}
                  style={{ flexGrow: panel.weight ?? 1, flexBasis: 0 }}
                >
                  {/* 空画框：还没轮到的格子先留白，像没上色的分镜 */}
                  {!shown && <div className="comic-empty absolute inset-0" />}

                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={asset(panel.image)}
                    alt={panel.alt}
                    draggable={false}
                    className={`absolute inset-0 h-full w-full object-cover transition-all duration-[900ms] ease-out ${
                      shown ? 'opacity-100' : 'opacity-0'
                    }`}
                    style={{
                      imageRendering: 'pixelated',
                      objectPosition: panel.focus ?? '50% 50%',
                      transform: `scale(${shown ? 1 : (panel.zoom ?? 1) * 1.06})`,
                      filter: 'saturate(0.9) contrast(1.06) brightness(0.94)',
                    }}
                  />

                  {/* 印厂网点 + 底部压暗：让画面和纸面糊在一起 */}
                  <div className="comic-halftone pointer-events-none absolute inset-0" />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#04070a]/84 via-transparent to-[#04070a]/24" />

                  {/* 分镜号 */}
                  <span className="absolute left-0 top-0 bg-[#04070a]/78 px-1.5 py-0.5 text-[8px] font-bold tracking-[0.2em] text-[#8e9ba5]">
                    {panel.no}
                  </span>

                  {/* 拟声词 */}
                  {panel.sfx && (
                    <span
                      className={`comic-sfx absolute right-1.5 top-4 text-[16px] font-black italic tracking-tight transition-all delay-300 duration-500 sm:text-[26px] ${
                        shown ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'
                      }`}
                      style={{ color: script.accent, textShadow: '2px 2px 0 #04070a, -1px -1px 0 #04070a' }}
                    >
                      {panel.sfx}
                    </span>
                  )}

                  {/* 对白气泡 */}
                  {panel.line && (
                    <div
                      className={`absolute max-w-[78%] transition-all delay-[420ms] duration-500 ${
                        panel.line.side === 'left' ? 'left-2 sm:left-3' : 'right-2 sm:right-3'
                      } ${shown ? 'scale-100 opacity-100' : 'scale-90 opacity-0'}`}
                      style={{ bottom: panel.caption ? '30%' : '12%' }}
                    >
                      <div className="relative border-2 border-[#0a0f14] bg-[#f2ece0] px-2 py-1 text-[10px] leading-snug text-[#12181e] shadow-[2px_2px_0_rgba(0,0,0,0.45)] sm:text-[11px]">
                        {panel.line.who && (
                          <span className="mr-1 text-[8px] font-bold tracking-[0.14em] text-[#8a6a33]">
                            {panel.line.who}
                          </span>
                        )}
                        {panel.line.text}
                      </div>
                    </div>
                  )}

                  {/* 旁白：纸底黑字，压在画面下缘 */}
                  {panel.caption && (
                    <figcaption
                      className={`absolute inset-x-0 bottom-0 border-t-2 border-[#04070a]/70 bg-[#e7e1d3]/96 px-2 py-1 text-[#141a20] transition-all delay-200 duration-600 ${
                        shown ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
                      }`}
                    >
                      <p className="text-[10px] leading-[1.55] sm:text-[11.5px] sm:leading-[1.7]">{panel.caption}</p>
                    </figcaption>
                  )}
                </figure>
              );
            })}
          </div>
        ))}
      </div>

      <footer className="relative flex flex-col items-center gap-1.5 border-t border-[#141c24] bg-[#04070a]/96 px-4 pb-4 pt-2 sm:pb-5">
        {/* 进度：已显影几格 */}
        <div className="flex w-full max-w-md items-center gap-2">
          <div className="h-[3px] flex-1 bg-[#141c24]">
            <div
              className="h-full transition-all duration-500"
              style={{ width: `${(revealed / total) * 100}%`, backgroundColor: script.accent }}
            />
          </div>
          <span className="text-[9px] tabular-nums tracking-[0.2em] text-[#4d5a63]">
            {String(revealed).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </span>
        </div>

        {/* 外层负责淡入：按钮自身的 :disabled 样式会盖掉 opacity-0 */}
        <div className={`transition-opacity duration-500 ${ready ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
          <button
            type="button"
            onClick={finish}
            disabled={!ready}
            {...{ [rootAttr === 'data-opening' ? 'data-opening-start' : 'data-ending-start']: 'true' }}
            className="pixel-btn pixel-btn-primary px-6 py-2 text-[12px] sm:text-[13px]"
          >
            {script.cta}
          </button>
        </div>
        {script.footnote && (
          <p
            className={`text-[9px] tracking-[0.24em] text-[#4d5a63] transition-opacity duration-500 ${
              ready ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {script.footnote}
          </p>
        )}
      </footer>
    </div>
  );
}
