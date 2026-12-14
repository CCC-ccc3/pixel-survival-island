'use client';

/**
 * 事件日志：每天发生过的痕迹，默认折叠成一行，点开才看细节。
 * 视觉上只留一道左侧色线，不抢行动区的空间。
 */

import { useState } from 'react';
import type { LogEntry } from '@/game/state';

interface EventLogProps {
  entries: LogEntry[];
}

const TONE_COLOR: Record<LogEntry['tone'], string> = {
  good: '#6d9878',
  bad: '#bb4c43',
  grim: '#bb4c43',
  neutral: '#3d4a54',
};

export default function EventLog({ entries }: EventLogProps) {
  const [open, setOpen] = useState<string | null>(null);
  const ordered = [...entries].reverse();

  return (
    <section className="pixel-panel px-3.5 py-3" aria-label="事件日志" data-tut-log>
      <header className="flex items-baseline justify-between">
        <h2 className="eyebrow">事件日志</h2>
        <span className="text-[10px] tabular-nums text-[#5f6d77]">{entries.length} 条</span>
      </header>

      {ordered.length === 0 ? (
        <p className="py-3 text-[11px] leading-relaxed text-[#4d5a63]">还没有记录。做完第一个选择，这里会留下痕迹。</p>
      ) : (
        <ul className="mt-2 max-h-56 divide-y divide-line-soft/60 overflow-y-auto pr-1">
          {ordered.map((entry) => {
            const expanded = open === entry.id;
            return (
              <li key={entry.id} className="fx-log">
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : entry.id)}
                  className="w-full border-l py-1.5 pl-2.5 pr-1 text-left transition-colors hover:bg-white/[0.025]"
                  style={{ borderColor: TONE_COLOR[entry.tone] }}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-[11px] text-[#c9c4ba]">
                      <span className="mr-1.5 text-[9px] tabular-nums text-[#4d5a63]">
                        D{entry.day}·{entry.phase === 'day' ? '昼' : '夜'}
                      </span>
                      {entry.title}
                    </span>
                    <span className="shrink-0 text-[9px] text-[#43505a]">{expanded ? '−' : '+'}</span>
                  </div>

                  {expanded && (
                    <div className="mt-1.5 space-y-1.5">
                      <p className="whitespace-pre-line text-[10px] leading-[1.8] text-[#7e8d99]">{entry.text}</p>
                      {entry.deltas.length > 0 && (
                        <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                          {entry.deltas.map((delta) => (
                            <span
                              key={`${entry.id}-${delta.label}`}
                              className="text-[9px] tabular-nums"
                              style={{ color: delta.value >= 0 ? '#6d9878' : '#bb4c43' }}
                            >
                              {delta.label} {delta.value > 0 ? `+${delta.value}` : delta.value}
                            </span>
                          ))}
                        </div>
                      )}
                      {entry.notes.length > 0 && (
                        <ul className="space-y-0.5">
                          {entry.notes.map((note, index) => (
                            <li key={`${entry.id}-note-${index}`} className="text-[9px] text-[#5f6d77]">
                              · {note}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
