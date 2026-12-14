'use client';

/**
 * 左侧状态栏：上半是团队物资，下半是每个人的 SAN / 服从 / 伤病。
 *
 * v4.1 起改成「细线 + 条形」的紧凑版：去掉每项外面的小方框、去掉底部一整段解释文字，
 * 一个面板里把数字按行读下来，不再和行动区抢注意力。
 */

import { CHARACTER_BY_ID } from '@/game/data/characters';
import { charName } from '@/game/data/roster';
import {
  CAPS,
  captainOf,
  MENTAL_LABELS,
  MENTAL_THRESHOLD,
  mentalOf,
  obedience,
  originalCaptainAlive,
  SCORE,
  STATUS_EFFECTS,
  TOTAL_DAYS,
} from '@/game/state';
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
  { key: 'food', label: '食物', icon: 'food', max: CAPS.food, color: '#d0a05c', warn: (v) => v <= 2 },
  { key: 'water', label: '淡水', icon: 'water', max: CAPS.water, color: '#6b93a8', warn: (v) => v <= 2 },
  { key: 'stamina', label: '体力', icon: 'stamina', max: CAPS.stamina, color: '#c2b46b', warn: (v) => v <= 4 },
  { key: 'bandage', label: '绷带', icon: 'bandage', max: CAPS.bandage, color: '#b98f8f', warn: (v) => v <= 0 },
];

function sanColor(value: number): string {
  if (value < MENTAL_THRESHOLD.dementia) return '#bb4c43';
  if (value < MENTAL_THRESHOLD.confused) return '#c9964f';
  return '#6d9878';
}

export default function StatusBar({ state }: StatusBarProps) {
  // 当前领队（队长阵亡后是继任者）与「是否已换人」，用于个人状态里的标记
  const acting = captainOf(state);
  const captainGone = !originalCaptainAlive(state);
  const routeText = state.route === 'signal' ? '求救线' : state.route === 'raft' ? '木筏线' : null;

  return (
    <section className="pixel-panel px-3.5 py-3" aria-label="队伍状态">
      <header className="flex items-baseline justify-between">
        <h2 className="eyebrow">物资</h2>
        <span className="text-[10px] tabular-nums tracking-[0.12em] text-[#5f6d77]">
          DAY {Math.min(state.day, TOTAL_DAYS)} / {TOTAL_DAYS}
        </span>
      </header>

      {/* 团队物资：两列，数字贴右，条形压在下面 */}
      <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2.5">
        {STATS.map((stat) => {
          const value = state[stat.key];
          const danger = stat.warn(value);
          return (
            <div key={stat.key}>
              <div className="flex items-baseline justify-between gap-1">
                <span className="flex items-center gap-1.5 text-[10px] tracking-[0.08em] text-[#7e8d99]">
                  <PixelIcon name={stat.icon} size={10} color={danger ? '#bb4c43' : stat.color} />
                  {stat.label}
                </span>
                <span className="text-[13px] font-bold tabular-nums" style={{ color: danger ? '#bb4c43' : stat.color }}>
                  <span key={value} className="fx-num">
                    {value}
                  </span>
                  <span className="text-[9px] font-normal text-[#3f4a53]"> /{stat.max}</span>
                </span>
              </div>
              <div className="mt-1 h-[4px] w-full bg-white/10">
                <div
                  className={`h-full transition-[width] duration-[420ms] ${danger ? 'fx-warn' : ''}`}
                  style={{
                    width: `${Math.max(0, Math.min(100, (value / stat.max) * 100))}%`,
                    backgroundColor: danger ? '#bb4c43' : stat.color,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* 建材与主线进度：一行读完 */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line-soft pt-2.5 text-[10px] text-[#66747e]">
        <span className="flex items-center gap-1">
          <PixelIcon name="wood" size={10} color="#8a6a4d" />
          木 <b className="font-normal text-[#a8b4bd]">{state.inventory.wood}</b>
        </span>
        <span className="flex items-center gap-1">
          <PixelIcon name="vine" size={10} color="#6e8a63" />
          藤 <b className="font-normal text-[#a8b4bd]">{state.inventory.vine}</b>
        </span>
        <span className="flex items-center gap-1">
          <PixelIcon name="mirror" size={10} color="#8ea2ae" />
          镜 <b className="font-normal text-[#a8b4bd]">{state.inventory.mirror}</b>
        </span>
        {state.route !== 'raft' && (
          <span className="flex items-center gap-1">
            <PixelIcon name="signal" size={10} color="#6b93a8" />
            信号 <b className="font-normal text-[#a8b4bd]">{state.signalProgress}/2</b>
          </span>
        )}
        {state.route !== 'signal' && (
          <span className="flex items-center gap-1">
            <PixelIcon name="raft" size={10} color="#b08355" />
            木筏 <b className="font-normal text-[#a8b4bd]">{state.raftProgress}/3</b>
          </span>
        )}
        {state.shelter && <span className="text-[#5f6d77]">庇护棚</span>}
        {state.signalStable && <span className="text-amber/80">装置加固</span>}
        {state.raftReinforced && <span className="text-amber/80">木筏加固</span>}
        {state.nightWatch && <span className="text-amber/80">值夜 · {charName(state.nightWatch)}</span>}
      </div>

      {/* 个人状态 */}
      <div className="mt-3 border-t border-line-soft pt-2.5">
        <div className="flex items-baseline justify-between">
          <p className="eyebrow">个人状态</p>
          {routeText && <span className="text-[9px] tracking-[0.14em] text-[#5f6d77]">{routeText}</span>}
        </div>

        <ul className="mt-2 space-y-2.5">
          {state.crew.map((member) => {
            // 队长阵亡后，标记要落到继任者身上（否则一个阵亡的人还挂着「队长」）
            const captain = member.id === acting.id;
            const ob = obedience(member);
            const color = sanColor(member.san);
            const mental = mentalOf(member);
            const statuses = (Object.keys(STATUS_EFFECTS) as StatusKey[]).filter((key) => member.statuses[key]);
            return (
              <li key={member.id} className={member.alive ? '' : 'opacity-45'}>
                <div className="flex items-baseline gap-1.5">
                  <span className="truncate text-[11px] font-bold text-sand">{charName(member.id)}</span>
                  {captain && <span className="text-[9px] text-amber">{captainGone ? '代队长' : '队长'}</span>}
                  {member.alive && mental !== 'stable' && (
                    <span className="text-[9px] font-bold" style={{ color: mental === 'dementia' ? '#bb4c43' : '#c9964f' }}>
                      {MENTAL_LABELS[mental]}
                    </span>
                  )}
                  {!member.alive && (
                    <span className="text-[9px] text-danger">{member.fled ? '离队' : '阵亡'}</span>
                  )}
                  <span className="ml-auto shrink-0 text-[9px] tabular-nums text-[#66747e]">
                    生命 <b className="font-normal text-[#a8b4bd]">{member.hp}</b>
                  </span>
                </div>

                <div className="mt-1 flex items-center gap-2">
                  <span className="shrink-0 text-[9px] tracking-[0.08em] text-[#5f6d77]">SAN</span>
                  <div className="h-[4px] flex-1 bg-white/10">
                    <div
                      className={`h-full transition-[width] duration-[420ms] ${mental === 'dementia' ? 'fx-warn' : ''}`}
                      style={{ width: `${Math.max(0, Math.min(100, member.san))}%`, backgroundColor: color }}
                    />
                  </div>
                  <span className="w-6 shrink-0 text-right text-[9px] tabular-nums" style={{ color }}>
                    <span key={member.san} className="fx-num">
                      {member.san}
                    </span>
                  </span>
                </div>

                <div className="mt-1 flex items-center gap-2 text-[9px]">
                  <span
                    className="tabular-nums"
                    style={{ color: ob < SCORE.obedienceFlee ? '#bb4c43' : ob < SCORE.obedienceWarn ? '#c9964f' : '#7e8d99' }}
                    title="服从度：SAN + 疲劳 + 伤病决定，精神错乱再 -18、痴呆再 -35。低于 30 会偷东西，低于 15 会走人"
                  >
                    服从 {ob}
                  </span>
                  <span className="truncate text-[#4d5a63]">{CHARACTER_BY_ID[member.id]?.title}</span>
                  <span className="ml-auto flex shrink-0 items-center gap-1">
                    {member.fatigue > 0 && <span className="text-[#5f6d77]">疲劳 {member.fatigue}</span>}
                    {statuses.length === 0 ? (
                      <span className="text-[#43505a]">正常</span>
                    ) : (
                      statuses.map((key) => (
                        <span key={key} className="text-danger/85" title={STATUS_EFFECTS[key]}>
                          {keyLabel(key)}
                        </span>
                      ))
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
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
