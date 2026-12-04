'use client';

import type { GameState } from '@/game/state';
import { CAPS, TOTAL_DAYS } from '@/game/state';
import PixelIcon, { type PixelIconName } from './PixelIcon';

interface StatusBarProps {
  state: GameState;
}

interface StatConfig {
  key: 'food' | 'water' | 'stamina' | 'bandage' | 'morale' | 'hp';
  label: string;
  icon: PixelIconName;
  max: number;
  color: string;
  warn: (value: number) => boolean;
}

const STATS: StatConfig[] = [
  { key: 'food', label: '食物', icon: 'food', max: CAPS.food, color: '#f2b544', warn: (v) => v <= 1 },
  { key: 'water', label: '淡水', icon: 'water', max: CAPS.water, color: '#55a8c2', warn: (v) => v <= 1 },
  { key: 'stamina', label: '体力', icon: 'stamina', max: CAPS.stamina, color: '#d8c76a', warn: (v) => v <= 3 },
  { key: 'bandage', label: '绷带', icon: 'bandage', max: CAPS.bandage, color: '#d9a3a3', warn: (v) => v <= 0 },
  { key: 'morale', label: '士气', icon: 'morale', max: CAPS.morale, color: '#6fbf73', warn: (v) => v <= 20 },
  { key: 'hp', label: '生命', icon: 'hp', max: CAPS.hp, color: '#e0574c', warn: (v) => v <= 4 },
];

export default function StatusBar({ state }: StatusBarProps) {
  return (
    <section className="pixel-panel p-3 sm:p-4" aria-label="队伍状态">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold tracking-[0.2em] text-muted">
          <PixelIcon name={state.phase === 'night' ? 'night' : 'day'} size={14} />
          队伍状态
        </h2>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="pixel-tag">Day {Math.min(state.day, TOTAL_DAYS)} / {TOTAL_DAYS}</span>
          <span className="pixel-tag">{state.phase === 'night' ? '夜晚' : state.phase === 'ending' ? '已结算' : '白天'}</span>
          {state.route && (
            <span className="pixel-tag border-amber/60 text-amber">
              {state.route === 'signal' ? '求救线' : '木筏线'}
            </span>
          )}
          {state.shelter && <span className="pixel-tag text-good">庇护棚</span>}
          {state.injury && <span className="pixel-tag border-danger/60 text-danger">有伤势</span>}
          {state.flags.fever && <span className="pixel-tag border-danger/60 text-danger">高烧</span>}
          {state.flags.signalStable && <span className="pixel-tag border-amber/60 text-amber">装置已加固</span>}
          {state.flags.raftReinforced && <span className="pixel-tag border-amber/60 text-amber">木筏已加固</span>}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-2">
        {STATS.map((stat) => {
          const value = state[stat.key];
          const danger = stat.warn(value);
          return (
            <div key={stat.key} className="pixel-panel-soft px-2 py-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1.5 text-[11px] text-muted">
                  <PixelIcon name={stat.icon} size={12} color={danger ? '#e0574c' : stat.color} />
                  {stat.label}
                </span>
                <span
                  className="text-sm font-bold tabular-nums"
                  style={{ color: danger ? '#e0574c' : stat.color }}
                >
                  {value}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full bg-[#0b141d]">
                <div
                  className="h-full transition-[width] duration-300"
                  style={{
                    width: `${Math.max(0, Math.min(100, (value / stat.max) * 100))}%`,
                    backgroundColor: danger ? '#e0574c' : stat.color,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-muted">
        <span className="flex items-center gap-1.5">
          <PixelIcon name="wood" size={12} color="#a5794a" />
          木材 <b className="text-sand">{state.inventory.wood}</b>
        </span>
        <span className="flex items-center gap-1.5">
          <PixelIcon name="vine" size={12} color="#7fa86a" />
          藤蔓 <b className="text-sand">{state.inventory.vine}</b>
        </span>
        <span className="flex items-center gap-1.5">
          <PixelIcon name="mirror" size={12} color="#a9c7d8" />
          镜面 <b className="text-sand">{state.inventory.mirror}</b>
        </span>
        {state.route !== 'raft' && (
          <span className="flex items-center gap-1.5">
            <PixelIcon name="signal" size={12} color="#55a8c2" />
            信号进度 <b className="text-sand">{state.signalProgress}</b>
          </span>
        )}
        {state.route !== 'signal' && (
          <span className="flex items-center gap-1.5">
            <PixelIcon name="raft" size={12} color="#c98f4a" />
            木筏进度 <b className="text-sand">{state.raftProgress}</b>
          </span>
        )}
      </div>
    </section>
  );
}
