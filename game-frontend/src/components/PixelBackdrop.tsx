'use client';

import { asset } from '@/lib/asset';

/**
 * 像素背景：白天 / 夜晚 / 风暴三态，交叉淡入切换。
 *
 * 三张图（640×360）由 `tools/make_assets.py` 程序化绘制，与桌面像素版共用。
 * 切换不做硬切：三层同时挂载，靠 opacity 过渡 900ms 完成叠化，
 * 新图淡入的同时旧图淡出，中间不会出现黑屏。
 *
 * 粒子层随天气换类型（浮尘 / 余烬 / 斜雨），位置用确定性哈希生成，
 * 保证服务端与客户端渲染一致，不会 hydration 报错。
 */

export type Weather = 'day' | 'night' | 'storm';

/** WebP 由 scripts/build-images.mjs 从同名 PNG 生成：1920px 宽、q80，三张合计约 320KB */
const BG: Record<Weather, string> = {
  day: asset('/images/bg/day.webp'),
  night: asset('/images/bg/night.webp'),
  storm: asset('/images/bg/storm.webp'),
};

/** 三态各自压一档：低饱和 + 压暗，画面上只留轮廓，把注意力让给文字与卡片 */
const LOOK: Record<Weather, string> = {
  day: 'saturate(0.68) contrast(1.05) brightness(0.66)',
  night: 'saturate(0.72) contrast(1.02) brightness(0.5)',
  storm: 'saturate(0.48) contrast(1.12) brightness(0.52)',
};

/** 确定性伪随机：同一个 index 永远得到同一个值，避免 SSR/CSR 不一致 */
function hash(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

const DUST = Array.from({ length: 26 }, (_, i) => ({
  left: `${(hash(i, 1) * 100).toFixed(2)}%`,
  top: `${(hash(i, 2) * 100).toFixed(2)}%`,
  size: hash(i, 3) > 0.7 ? 3 : 2,
  duration: `${(9 + hash(i, 4) * 9).toFixed(1)}s`,
  delay: `${(-hash(i, 5) * 12).toFixed(1)}s`,
}));

const EMBER = Array.from({ length: 20 }, (_, i) => ({
  left: `${(hash(i, 6) * 100).toFixed(2)}%`,
  bottom: `${(hash(i, 7) * 34).toFixed(2)}%`,
  size: hash(i, 8) > 0.65 ? 3 : 2,
  duration: `${(5.5 + hash(i, 9) * 5).toFixed(1)}s`,
  delay: `${(-hash(i, 10) * 9).toFixed(1)}s`,
}));

/** 右侧暖光位置：篝火在画面右下方 */
const FIRE = { left: '68%', bottom: '18%' };

export default function PixelBackdrop({ weather }: { weather: Weather }) {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-ink" aria-hidden="true">
      {(Object.keys(BG) as Weather[]).map((name) => (
        <div
          key={name}
          className="absolute inset-0 transition-opacity duration-[900ms] ease-out"
          style={{ opacity: weather === name ? 1 : 0 }}
        >
          {/* 用 img 而不是 background-image：img 上的 image-rendering: pixelated 支持更稳，
              640×360 放大到全屏时能保持硬边色块，而不是被浏览器平滑成一团糊 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={BG[name]}
            alt=""
            className="h-full w-full object-cover"
            style={{ imageRendering: 'pixelated', filter: LOOK[name] }}
            draggable={false}
          />
        </div>
      ))}

      {/* 白天：缓慢上浮的浮尘 */}
      {weather === 'day' &&
        DUST.map((dot, i) => (
          <span
            key={`dust-${i}`}
            className="backdrop-dust absolute rounded-full bg-[#f7e7c2]"
            style={{
              left: dot.left,
              top: dot.top,
              width: dot.size,
              height: dot.size,
              animationDuration: dot.duration,
              animationDelay: dot.delay,
            }}
          />
        ))}

      {/* 夜晚：篝火暖光 + 向上飘的余烬 */}
      {weather === 'night' && (
        <>
          <div className="backdrop-fire" style={{ left: FIRE.left, bottom: FIRE.bottom }} />
          {EMBER.map((dot, i) => (
            <span
              key={`ember-${i}`}
              className="backdrop-ember absolute rounded-full bg-[#ffb15c]"
              style={{
                left: dot.left,
                bottom: dot.bottom,
                width: dot.size,
                height: dot.size,
                animationDuration: dot.duration,
                animationDelay: dot.delay,
              }}
            />
          ))}
        </>
      )}

      {/* 风暴：两层斜雨，速度不同形成景深 */}
      {weather === 'storm' && (
        <>
          <div className="backdrop-rain backdrop-rain-far absolute inset-0" />
          <div className="backdrop-rain backdrop-rain-near absolute inset-0" />
        </>
      )}

      {/* 暗角 + 底部压暗：压到刚好能读清卡片，又留得住上面的画面 */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_95%_at_50%_6%,transparent_38%,rgba(4,6,9,0.72)_100%)]" />
      <div className="absolute inset-x-0 bottom-0 h-[42%] bg-gradient-to-t from-ink/92 via-ink/45 to-transparent" />
      {/* 整体压暗一档：保证前景文字在任何一张背景上都读得清 */}
      <div className="absolute inset-0 bg-[#05080b]/42" />
    </div>
  );
}
