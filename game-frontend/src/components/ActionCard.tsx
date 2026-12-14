'use client';

/**
 * 行动卡：一天里的若干可能性之一。
 *
 * v4.1 去掉字母方块、粗边框和硬投影，改成一条可以快速扫读的条目 ——
 * 标题、分类、代价三件事按顺序读下来，选中与否只靠边框颜色区分。
 * v4.9 补了三件事：分类图标（纯文字太容易糊成一片）、错峰入场、悬停扫光。
 */

import type { CSSProperties } from 'react';
import { asset } from '@/lib/asset';
import PixelIcon, { type PixelIconName } from './PixelIcon';

interface ActionCardProps {
  label: string;
  title: string;
  subtitle: string;
  costText: string;
  lockedReason?: string | null;
  disabled?: boolean;
  /** 随机池分类徽章 */
  tagLabel?: string;
  /** 随机池分类键（water / food / material…），用来配一枚像素小图标 */
  tagKey?: string;
  /** 在当天卡组里的序号，用于错峰入场 */
  index?: number;
  /** 这一趟的场景插图名：卡片左侧给一张 56×32 的小图，别让一列全是字 */
  illust?: string;
  /** 隐藏结局线索卡：紫色边框，不点明内容 */
  secret?: boolean;
  onSelect: () => void;
}

const LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

/** 分类 → 图标与颜色：一片纯文字里给每张卡一个可扫读的记号 */
const TAG_ICON: Record<string, { name: PixelIconName; color: string }> = {
  water: { name: 'water', color: '#6b93a8' },
  food: { name: 'food', color: '#d0a05c' },
  material: { name: 'wood', color: '#8a6a4d' },
  care: { name: 'san', color: '#6d9878' },
  risk: { name: 'hp', color: '#bb4c43' },
  build: { name: 'raft', color: '#8a6a4d' },
  story: { name: 'book', color: '#d0a05c' },
  stay: { name: 'star', color: '#9f82c4' },
};

export default function ActionCard({
  label,
  title,
  subtitle,
  costText,
  lockedReason,
  disabled = false,
  tagLabel = '',
  tagKey = '',
  index = 0,
  illust = '',
  secret = false,
  onSelect,
}: ActionCardProps) {
  const locked = Boolean(lockedReason) || disabled;
  const accent = secret ? '#9f82c4' : '#d0a05c';
  const icon = TAG_ICON[tagKey];

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={locked}
      data-action-card={secret ? 'secret' : undefined}
      style={{ '--i': index } as CSSProperties}
      className={`group fx-rise fx-sweep relative w-full border px-3.5 py-2.5 text-left ${
        locked ? 'cursor-not-allowed border-line-soft/60 bg-transparent opacity-45' : 'fx-press cursor-pointer'
      } ${
        secret
          ? 'border-[#5a4470] bg-[#151020]/60 hover:border-[#9f82c4] hover:bg-[#1b1428]/80'
          : 'border-line bg-[#070c10]/70 hover:border-[#43545f] hover:bg-[#0d141a]'
      }`}
    >
      {/* 左侧分类色条：一片深色行里靠它把卡分开，悬停时提亮 */}
      {!secret && icon && (
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 w-[2px] opacity-40 transition-opacity duration-200 group-hover:opacity-90"
          style={{ backgroundColor: icon.color }}
        />
      )}
      {/* 隐藏卡：左侧一道竖线做记号 */}
      {secret && !locked && <span className="absolute inset-y-0 left-0 w-px bg-[#9f82c4]" />}

      <div className="flex items-start gap-3">
        <span
          className={`w-3.5 shrink-0 pt-[3px] text-[10px] font-bold tabular-nums transition-colors ${
            locked ? 'text-[#3f4a53]' : 'text-[#4d5a63] group-hover:text-amber'
          }`}
        >
          {LABELS.includes(label) ? label : '·'}
        </span>

        {illust && (
          <span className="relative mt-[1px] block h-8 w-14 shrink-0 overflow-hidden border border-line-soft/80 bg-[#0a1119]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={asset(`/images/illust/${illust}-mini.webp`)}
              alt=""
              data-action-illust={illust}
              draggable={false}
              className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 ${
                locked ? 'opacity-35 grayscale' : 'opacity-90'
              }`}
              style={{ imageRendering: 'pixelated' }}
            />
          </span>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h3 className="flex items-center gap-1.5 text-[13px] font-bold tracking-[0.02em] text-sand">
              {icon && <PixelIcon name={icon.name} size={11} color={locked ? '#43505a' : icon.color} />}
              {title}
            </h3>
            {tagLabel && (
              <span
                className="border px-1 py-[1px] text-[9px] tracking-[0.1em]"
                style={{ color: accent, borderColor: `${accent}55` }}
                data-action-tag
              >
                {tagLabel}
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-[10px] leading-relaxed text-[#66747e]">{subtitle}</p>
          <p className="mt-0.5 text-[10px] tracking-[0.06em] text-[#5f6d77]">{costText}</p>
          {lockedReason && <p className="mt-1 text-[10px] text-danger/90">无法选择：{lockedReason}</p>}
        </div>

        {!locked && (
          <span className="mt-1 shrink-0 text-[10px] text-[#43505a] opacity-0 transition-opacity group-hover:opacity-100">
            →
          </span>
        )}
      </div>
    </button>
  );
}
