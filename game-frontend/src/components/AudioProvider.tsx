'use client';

/**
 * 全站音频外壳：挂在 RootLayout 上，所有页面共用同一条 BGM。
 *
 * - 浏览器禁止自动播放，所以第一次 pointerdown / keydown 才唤醒音频并起播；
 * - 全局捕获阶段顺手给「选项点击」配音效（音频控件自己除外）；
 * - 右下角常驻一个很小的开关 + 音量条，随时能关掉音乐。
 */

import { useEffect, useSyncExternalStore } from 'react';
import { audio } from '@/lib/audio';

export default function AudioProvider({ children }: { children: React.ReactNode }) {
  const { muted, volume, playing } = useSyncExternalStore(
    audio.subscribe,
    audio.getSnapshot,
    audio.getServerSnapshot,
  );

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
        data-bgm-playing={playing ? 'true' : 'false'}
        className="audio-dock fixed bottom-3 right-3 z-40 select-none"
        aria-label="背景音乐控制"
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => audio.toggleMute()}
            aria-pressed={!muted}
            title={muted ? '打开背景音乐' : '关闭背景音乐'}
            className="pixel-btn px-1.5 py-0.5 text-[10px]"
            style={{ color: muted ? 'var(--color-muted)' : 'var(--color-amber)' }}
          >
            ♫ {muted ? '音乐关' : '音乐开'}
          </button>
          <span className="text-[9px] tabular-nums text-[#5d7386]">{Math.round(volume * 100)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(volume * 100)}
          onChange={(event) => audio.setVolume(Number(event.target.value) / 100)}
          aria-label="背景音乐音量"
          className="mt-1.5 w-full"
        />
      </div>
    </>
  );
}
