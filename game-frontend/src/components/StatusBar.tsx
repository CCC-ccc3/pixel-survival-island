'use client';

/**
 * 左侧状态栏：团队物资在上，三个人的个人状态在下。
 *
 * v3 起士气与生命是「个人级」的：每个人的士气条、服从度、伤病都单独显示，
 * 队长多一个 ★ 标记 —— 队长士气低，整个队伍就带不动了。
 */

import { CHARACTER_BY_ID } from '@/game/data/characters';
import { charName } from '@/game/data/roster';
import { CAPS, obedience, SCORE, STATUS_EFFECTS, TOTAL_DAYS } from '@/game/state';
import type { GameState, StatusKey } from '@/game/state';
import PixelIcon, { type PixelIconName } from './PixelIcon';

interface StatusBarProps {
  state: GameState;
}

interface StatConfig {
  key: 'food' | 'water' | 'stamina' | 'bandage';
  label: string;
  icon: PixelIconName;
  max: number;
  color: string;
  warn: (value: number) => boolean;
}

const STATS: StatConfig[] = [
  { key: 'food', label: '食物', icon: 'food', max: CAPS.food, color: '#f2b544', warn: (v) => v <= 2 },
  { key: 'water', label: '淡水', icon: 'water', max: CAPS.water, color: '#55a8c2', warn: (v) => v <= 2 },
  { key: 'stamina', label: '体力', icon: 'stamina', max: CAPS.stamina, color: '#d8c76a', warn: (v) => v <= 4 },
  { key: 'bandage', label: '绷带', icon: 'bandage', max: CAPS.bandage, color: '#d9a3a3', warn: (v) => v <= 0 },
];

function moraleColor(value: number): string {
  if (value <= SCORE.obedienceFlee) return '#c74a3f';
  if (value <= SCORE.obedienceWarn) return '#e0a04c';
  return '#6fbf73';
}

export default function StatusBar({ state }: StatusBarProps) {
  return (
    <section className="pixel-panel p-3 sm:p-4" aria-label="队伍状态">
      <header className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold tracking-[0.2em] text-muted">
          <PixelIcon name={state.phase === 'night' ? 'night' : 'day'} size={14} />
          队伍状态
        </h2>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="pixel-tag">
            Day {Math.min(state.day, TOTAL_DAYS)} / {TOTAL_DAYS}
          </span>
          {state.route && <span className="pixel-tag border-amber/60 text-amber">{state.route === 'signal' ? '求救线' : '木筏线'}</span>}
          {state.shelter && <span className="pixel-tag text-good">庇护棚</span>}
          {state.signalStable && <span className="pixel-tag border-amber/60 text-amber">装置已加固</span>}
          {state.raftReinforced && <span className="pixel-tag border-amber/60 text-amber">木筏已加固</span>}
        </div>
      </header>

      {/* 团队物资 */}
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
                <span className="text-sm font-bold tabular-nums" style={{ color: danger ? '#e0574c' : stat.color }}>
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

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
        <span className="flex items-center gap-1">
          <PixelIcon name="wood" size={12} color="#a5794a" />
          木材 <b className="text-sand">{state.inventory.wood}</b>
        </span>
        <span className="flex items-center gap-1">
          <PixelIcon name="vine" size={12} color="#7fa86a" />
          藤蔓 <b className="text-sand">{state.inventory.vine}</b>
        </span>
        <span className="flex items-center gap-1">
          <PixelIcon name="mirror" size={12} color="#a9c7d8" />
          镜面 <b className="text-sand">{state.inventory.mirror}</b>
        </span>
        {state.route !== 'raft' && (
          <span className="flex items-center gap-1">
            <PixelIcon name="signal" size={12} color="#55a8c2" />
            信号 <b className="text-sand">{state.signalProgress}/2</b>
          </span>
        )}
        {state.route !== 'signal' && (
          <span className="flex items-center gap-1">
            <PixelIcon name="raft" size={12} color="#c98f4a" />
            木筏 <b className="text-sand">{state.raftProgress}/3</b>
          </span>
        )}
        {state.nightWatch && <span className="pixel-tag border-amber/60 text-amber">值夜：{charName(state.nightWatch)}</span>}
      </div>

      {/* 三个人的个人状态 */}
      <div className="mt-3 space-y-1.5 border-t-2 border-line-soft pt-2.5">
        <p className="text-[10px] tracking-[0.2em] text-muted">每个人的士气与伤病</p>
        {state.crew.map((member) => {
          const captain = member.id === state.captain;
          const ob = obedience(member);
          const color = moraleColor(member.morale);
          const statuses = (Object.keys(STATUS_EFFECTS) as StatusKey[]).filter((key) => member.statuses[key]);
          return (
            <div
              key={member.id}
              className={`border-2 px-2 py-1.5 ${member.alive ? 'border-line bg-panel-2' : 'border-line-soft bg-[#0b141d] opacity-70'}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1 text-[12px] font-bold text-sand">
                  <span className="truncate">{charName(member.id)}</span>
                  {captain && <span className="text-[10px] text-amber">★</span>}
                  {!member.alive && <span className="text-[10px] text-danger">{member.fled ? '已离队' : '已阵亡'}</span>}
                </span>
                <span className="shrink-0 text-[10px] tabular-nums text-muted">
                  生命 <b className="text-sand">{member.hp}</b>
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div className="h-1.5 flex-1 bg-[#0b141d]">
                  <div
                    className="h-full transition-[width] duration-300"
                    style={{ width: `${member.morale}%`, backgroundColor: color }}
                  />
                </div>
                <span className="w-8 shrink-0 text-right text-[10px] tabular-nums" style={{ color }}>
                  {member.morale}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                <span
                  className="border px-1"
                  style={{
                    color: ob < SCORE.obedienceFlee ? '#c74a3f' : ob < SCORE.obedienceWarn ? '#e0a04c' : '#8fb2c6',
                    borderColor: ob < SCORE.obedienceFlee ? '#5a2020' : '#2b3f52',
                  }}
                  title="服从度：士气 + 疲劳 + 伤病决定。低于 30 会偷东西，低于 15 会走人"
                >
                  服从 {ob}
                </span>
                <span className="text-[#5d7386]">{CHARACTER_BY_ID[member.id]?.title}</span>
                <span className="ml-auto flex flex-wrap gap-1">
                  {statuses.length === 0 ? (
                    <span className="text-[#5d7386]">正常</span>
                  ) : (
                    statuses.map((key) => (
                      <span key={key} className="border border-[#5a2020] px-1 text-[#e0574c]" title={STATUS_EFFECTS[key]}>
                        {keyLabel(key)}
                      </span>
                    ))
                  )}
                </span>
              </div>
              {member.fatigue > 0 && <p className="mt-0.5 text-[9px] text-[#5d7386]">疲劳 {member.fatigue}（服从度 -{member.fatigue * 3}）</p>}
            </div>
          );
        })}
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-[#5d7386]">
        士气决定服从：低于 {SCORE.obedienceSteal} 会偷物资，低于 {SCORE.obedienceFlee} 会自己走人。
        队长士气低于 {SCORE.captainWeak} 只能派一个人干活，低于 {SCORE.captainBroken} 谁也喊不动。
      </p>
    </section>
  );
}

const LABELS: Record<StatusKey, string> = {
  injury: '伤',
  poisoned: '毒',
  heatstroke: '暑',
  sick: '病',
  disabled: '残',
  fever: '烧',
};

function keyLabel(key: StatusKey): string {
  return LABELS[key] ?? key;
}
