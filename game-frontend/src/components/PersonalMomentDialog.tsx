'use client';

/**
 * 角色个人小事件弹层：复用现有立绘 + 一段短文本，一局最多触发一次。
 * 不参与结算，点「继续」或按 Enter / Esc 关掉后回到游戏。
 */

import type { PersonalMoment } from '@/game/personalMoments';
import { CHARACTER_BY_ID } from '@/game/data/characters';

export default function PersonalMomentDialog({
  moment,
  onDone,
}: {
  moment: PersonalMoment;
  onDone: () => void;
}) {
  const character = CHARACTER_BY_ID[moment.characterId];
  if (!character) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${character.name}：${moment.title}`}
      data-personal-moment={moment.id}
    >
      <div className="absolute inset-0 bg-[#04080c]/82" onClick={onDone} />
      <div className="pixel-panel fx-rise-lg relative w-full max-w-md overflow-hidden">
        <div className="relative h-36 overflow-hidden border-b border-line-soft bg-[#0a1119]">
          <div
            className="pointer-events-none absolute inset-0"
            style={{ background: `radial-gradient(ellipse at 50% 100%, ${character.glow}33 0%, transparent 70%)` }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={character.image}
            alt={`${character.name}立绘`}
            className="fx-kenburns mx-auto h-48 w-auto object-contain"
            style={{ imageRendering: 'pixelated' }}
            draggable={false}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-panel/95 via-transparent to-transparent" />
          <span className="absolute left-3 top-3 pixel-tag bg-[#0a1119]/80">{character.name}</span>
        </div>
        <div className="px-4 py-3.5">
          <p className="eyebrow">角色小记</p>
          <h3 className="mt-1 text-[16px] font-bold tracking-[0.04em] text-sand">{moment.title}</h3>
          <p className="mt-2 whitespace-pre-line text-[12.5px] leading-[1.9] text-[#c9c4ba]">{moment.text}</p>
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-line-soft pt-2.5">
            <span className="text-[9px] tracking-[0.16em] text-[#5f6d77]">Enter / Esc 继续</span>
            <button type="button" onClick={onDone} className="pixel-btn pixel-btn-primary text-xs">
              继续 ▶
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
