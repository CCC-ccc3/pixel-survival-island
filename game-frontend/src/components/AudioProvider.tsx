'use client';

/**
 * 全站音频外壳：挂在 RootLayout 上，所有页面共用同一条 BGM。
 *
 * - 浏览器禁止自动播放，所以第一次 pointerdown / keydown 才唤醒音频并起播；
 * - 全局捕获阶段顺手给「选项点击」配音效（音频控件自己除外）；
 * - 右下角常驻一个很小的开关，音量条只在悬停 / 聚焦 / 点开时才展开，
 *   否则一整块浮层会压住页面右下角的内容（结局页的按钮、游戏页的行动卡都吃过亏）。
 */

import { useEffect, useState, useSyncExternalStore } from 'react';
import { audio } from '@/lib/audio';

export default function AudioProvider({ children }: { children: React.ReactNode }) {
  const { muted, volume, playing } = useSyncExternalStore(
    audio.subscribe,
    audio.getSnapshot,
    audio.getServerSnapshot,
  );
  const [open, setOpen] = useState(false);

  useEffect(() => {
    audio.hydrate();

    const onPointerDown = (event: PointerEvent) => {
      // 幂等：每次交互都确认一次音频已解锁
      audio.unlock();
      const target = event.target as Element | null;
      if (target?.closest?.('[data-audio-control]')) return;
      const hit = target?.closest?.('button, [role="button"], a');
      if (hit && !(hit as HTMLButtonElement).disabled) audio.playSfx('click');
    };
    const onKeyDown = () => audio.unlock();

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  return (
    <>
      {children}
      <div
        data-audio-control
        data-audio-open={open ? 'true' : 'false'}
        data-bgm-playing={playing ? 'true' : 'false'}
        className="audio-dock fixed bottom-2 right-2 z-40 flex flex-col items-end gap-1 select-none"
        aria-label="背景音乐控制"
        onPointerEnter={() => setOpen(true)}
        onPointerLeave={() => setOpen(false)}
      >
        {/* 音量条：折叠时完全让开页面 */}
        <div
          className={`audio-dock-panel ${open ? 'flex' : 'hidden'} w-36 flex-col gap-1 border px-2 py-1.5`}
        >
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(volume * 100)}
            onChange={(event) => audio.setVolume(Number(event.target.value) / 100)}
            onFocus={() => setOpen(true)}
            aria-label="背景音乐音量"
          />
          <span className="text-[9px] tabular-nums text-[#5d7386]">音量 {Math.round(volume * 100)}%</span>
        </div>

        <button
          type="button"
          onClick={() => {
            audio.toggleMute();
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          aria-pressed={!muted}
          title={muted ? '打开背景音乐' : '关闭背景音乐'}
          className="audio-dock-chip pixel-btn px-1.5 py-0.5 text-[10px]"
          style={{ color: muted ? 'var(--color-muted)' : 'var(--color-amber)' }}
        >
          <span aria-hidden="true">♫</span>
          {/* 窄屏只留一个 ♫：多出来的字会压住卡片右下角 */}
          <span className="hidden sm:inline">音乐{muted ? ' 关' : ''}</span>
          <span className="sr-only">{muted ? '背景音乐已关闭' : '背景音乐已开启'}</span>
        </button>
      </div>
    </>
  );
}
