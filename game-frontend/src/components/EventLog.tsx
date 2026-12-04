'use client';

import { useState } from 'react';
import type { LogEntry } from '@/game/state';

interface EventLogProps {
  entries: LogEntry[];
}

const TONE_COLOR: Record<LogEntry['tone'], string> = {
  good: '#6fbf73',
  bad: '#e0574c',
  grim: '#e0574c',
  neutral: '#8ba1b4',
};

export default function EventLog({ entries }: EventLogProps) {
  const [open, setOpen] = useState<string | null>(null);
  const ordered = [...entries].reverse();

  return (
    <section className="pixel-panel p-3 sm:p-4" aria-label="事件日志">
      <header className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-bold tracking-[0.2em] text-muted">事件日志</h2>
        <span className="text-[11px] text-muted">共 {entries.length} 条</span>
      </header>

      {ordered.length === 0 ? (
        <p className="py-3 text-center text-xs text-muted">还没有记录。做完第一个选择，这里会留下痕迹。</p>
      ) : (
        <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {ordered.map((entry) => {
            const expanded = open === entry.id ? true : false;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : entry.id)}
                  className="w-full border-l-2 bg-[#101a25] px-2 py-1.5 text-left transition-colors hover:bg-[#16222f]"
                  style={{ borderColor: TONE_COLOR[entry.tone] }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs text-sand">
                      <span className="mr-1.5 text-[10px] text-muted">
                        D{entry.day}·{entry.phase === 'day' ? '昼' : '夜'}
                      </span>
                      {entry.title}
                    </span>
                    <span className="shrink-0 text-[10px] text-line">{expanded ? '收起' : '展开'}</span>
                  </div>
                  {expanded && (
                    <div className="mt-1.5 space-y-1.5">
                      <p className="whitespace-pre-line text-[11px] leading-relaxed text-muted">{entry.text}</p>
                      {entry.deltas.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {entry.deltas.map((delta) => (
                            <span
                              key={`${entry.id}-${delta.label}`}
                              className="border px-1 text-[10px]"
                              style={{
                                color: delta.value >= 0 ? '#6fbf73' : '#e0574c',
                                borderColor: delta.value >= 0 ? '#2f4a33' : '#4a2b29',
                              }}
                            >
                              {delta.label} {delta.value > 0 ? `+${delta.value}` : delta.value}
                            </span>
                          ))}
                        </div>
                      )}
                      {entry.notes.length > 0 && (
                        <ul className="space-y-0.5">
                          {entry.notes.map((note, index) => (
                            <li key={`${entry.id}-note-${index}`} className="text-[10px] text-[#8fb2c6]">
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
