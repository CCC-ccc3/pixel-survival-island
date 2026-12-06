'use client';

import Image from 'next/image';
import { useState } from 'react';
import type { Character } from '@/game/data/characters';

interface CharacterAvatarProps {
  character: Character;
  size?: number;
  /** 是否显示边框与背景板 */
  framed?: boolean;
  className?: string;
  priority?: boolean;
  /**
   * bust：正方形取上半身，适合列表/状态栏里的小头像
   * full：竖版取全身，适合封面与角色展示
   */
  variant?: 'bust' | 'full';
}

/**
 * 人物立绘：统一走 next/image 引用 public/images/characters/*.png（透明背景）。
 * 图片缺失时降级为像素色块，页面不会出现破图。
 */
export default function CharacterAvatar({
  character,
  size = 72,
  framed = true,
  className = '',
  priority = false,
  variant = 'bust',
}: CharacterAvatarProps) {
  const [failed, setFailed] = useState(false);
  const isFull = variant === 'full';
  const boxW = size;
  const boxH = isFull ? Math.round(size * 1.42) : size;

  const frame = framed
    ? 'border border-line bg-panel-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]'
    : 'border border-transparent';

  return (
    <div
      className={`relative shrink-0 overflow-hidden ${frame} ${className}`}
      style={{ width: boxW, height: boxH }}
      title={`${character.name} · ${character.role}`}
    >
      {isFull && !framed && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3"
          style={{
            background: `radial-gradient(ellipse at 50% 75%, ${character.glow}33 0%, ${character.glow}14 45%, transparent 72%)`,
          }}
        />
      )}
      {failed ? (
        <div
          className="flex h-full w-full items-center justify-center text-lg font-bold text-amber"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, #1a2836 0 6px, #16222f 6px 12px)',
          }}
        >
          {character.name.slice(0, 1)}
        </div>
      ) : (
        <Image
          src={isFull ? character.image : character.bust}
          alt={`${character.name}（${character.role}）`}
          width={boxW}
          height={boxH}
          priority={priority}
          onError={() => setFailed(true)}
          className={`pixel-avatar relative h-full w-full ${
            isFull ? 'object-contain object-bottom' : 'object-cover'
          }`}
          style={isFull ? { filter: 'drop-shadow(0 8px 12px rgba(0,0,0,0.5))' } : undefined}
        />
      )}
    </div>
  );
}
