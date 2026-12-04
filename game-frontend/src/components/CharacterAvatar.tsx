'use client';

import Image from 'next/image';
import { useState } from 'react';
import type { Character } from '@/game/data/characters';

interface CharacterAvatarProps {
  character: Character;
  size?: number;
  /** 是否显示像素边框与底部名牌 */
  framed?: boolean;
  className?: string;
  priority?: boolean;
}

/**
 * 人物头像：统一走 next/image 引用 public/images/characters/*.png。
 * 图片缺失时降级为像素色块，页面不会出现破图。
 */
export default function CharacterAvatar({
  character,
  size = 72,
  framed = true,
  className = '',
  priority = false,
}: CharacterAvatarProps) {
  const [failed, setFailed] = useState(false);

  const frame = framed
    ? 'border-2 border-line bg-panel-2 shadow-[0_4px_0_0_rgba(0,0,0,0.45)]'
    : 'border-2 border-transparent';

  return (
    <div
      className={`relative shrink-0 overflow-hidden ${frame} ${className}`}
      style={{ width: size, height: size }}
      title={`${character.name} · ${character.role}`}
    >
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
          src={character.image}
          alt={`${character.name}（${character.role}）`}
          width={size}
          height={size}
          priority={priority}
          onError={() => setFailed(true)}
          className="pixel-avatar h-full w-full object-cover"
        />
      )}
    </div>
  );
}
