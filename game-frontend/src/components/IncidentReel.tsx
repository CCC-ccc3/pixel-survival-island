'use client';

/**
 * 状态插图小过场：受伤 / 生病 / 死亡发生时，盖在剧情插图上逐张播放。
 *
 * 每张先给一个警示条（谁 + 什么事），画面从暗处推近，拟声词最后弹出来；
 * 全部播完自动退场，把原位让给原本的剧情插图。玩家也能随时跳过。
 * 尊重系统的「减少动态效果」设置：直接全部跳过，不困住任何人。
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { asset } from '@/lib/asset';
import type { Incident } from '@/game/incidents';

/** 单张停留：够看清字，又不拖慢节奏 */
const HOLD = 1500;
/** 最后一播完到收起的余量 */
const TAIL = 420;

const TONE: Record<Incident['tone'], { color: string; label: string }> = {
  bad: { color: '#c9964f', label: '状态变化' },
  grim: { color: '#bb4c43', label: '严重情况' },
  good: { color: '#6d9878', label: '险情解除' },
};

interface Props {
  incidents: Incident[];
  /** 播完 / 跳过后通知父组件 */
  onDone: () => void;
}

export default function IncidentReel({ incidents, onDone }: Props) {
  const total = incidents.length;
  const [shown, setShown] = useState(0);
  const current = incidents[Math.min(shown, total - 1)];

  const finish = useCallback(() => onDone(), [onDone]);

  useEffect(() => {
    if (!total) return;
    const reduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      finish();
      return;
    }
    const timers: number[] = [];
    for (let index = 0; index < total; index += 1) {
      timers.push(window.setTimeout(() => setShown(index + 1), 320 + index * HOLD));
    }
    timers.push(window.setTimeout(finish, 320 + (total - 1) * HOLD + HOLD + TAIL));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [total, finish]);

  const style = useMemo(() => TONE[current?.tone ?? 'bad'], [current]);

  if (!current) return null;

  return (
    <div
      className="incident-reel absolute inset-0 z-10 overflow-hidden bg-[#06090e]"
      data-incident-reel="true"
      role="presentation"
      aria-label="角色状态变化插画"
    >
      {/* 逐张切换：key 换掉时整张重新做一次推近 + 显影 */}
      {incidents.slice(0, shown + 1).map((item, index) => {
        const active = index === Math.min(shown, total - 1);
        if (!active) return null;
        const tone = TONE[item.tone];
        return (
          <div key={`${item.kind}-${item.who}-${index}`} className="absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={asset(`/images/illust/${item.image}.webp`)}
              alt={`${item.title}：${item.caption}`}
              data-incident-panel={item.kind}
              draggable={false}
              className="incident-art absolute inset-0 h-full w-full object-cover"
              style={{ imageRendering: 'pixelated' }}
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#06090e]/90 via-[#06090e]/10 to-[#06090e]/40" />
            <div className="incident-scan pointer-events-none absolute inset-0" />

            {/* 警示条 */}
            <div
              className="incident-banner absolute inset-x-0 top-0 flex items-center gap-2 px-3 py-1.5"
              style={{ borderColor: tone.color, color: tone.color }}
            >
              <span className="text-[9px] font-bold tracking-[0.24em]">! {tone.label}</span>
              <span className="h-3 w-px" style={{ backgroundColor: tone.color, opacity: 0.5 }} />
              <span className="truncate text-[10px] font-bold tracking-[0.1em] text-sand">
                {item.title} · {item.name}
              </span>
              <span className="ml-auto shrink-0 text-[9px] tabular-nums text-[#7e8d99]">
                {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
              </span>
            </div>

            {/* 拟声词 */}
            {item.sfx && (
              <span
                className="incident-sfx absolute right-3 top-[18%] font-black italic"
                style={{
                  color: tone.color,
                  fontSize: 'clamp(22px, 5vw, 40px)',
                  textShadow: '2px 2px 0 #04070a, -1px -1px 0 #04070a',
                }}
              >
                {item.sfx}
              </span>
            )}

            {/* 旁白 */}
            <p className="incident-caption absolute inset-x-0 bottom-0 border-t-2 border-[#04070a]/80 bg-[#0a1016]/94 px-3 py-2 text-[11px] leading-[1.6] text-[#e7e1d3] sm:text-[12px]">
              {item.caption}
            </p>
          </div>
        );
      })}

      <button
        type="button"
        onClick={finish}
        data-incident-skip="true"
        className="absolute bottom-[52px] right-3 z-20 border border-line bg-[#06090e]/80 px-2 py-0.5 text-[9px] tracking-[0.16em] text-[#8e9ba5] transition-colors hover:border-[#43545f] hover:text-sand"
      >
        跳过 ▸
      </button>
      <span className="sr-only" aria-live="polite">
        {style.label}：{current.title} —— {current.caption}
      </span>
    </div>
  );
}
