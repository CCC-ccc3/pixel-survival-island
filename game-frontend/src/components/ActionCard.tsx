'use client';

/**
 * 行动卡：一天里的若干可能性之一。
 *
 * v4.1 去掉字母方块、粗边框和硬投影，改成一条可以快速扫读的条目 ——
 * 标题、分类、代价三件事按顺序读下来，选中与否只靠边框颜色区分。
 */

interface ActionCardProps {
  label: string;
  title: string;
  subtitle: string;
  costText: string;
  lockedReason?: string | null;
  disabled?: boolean;
  /** 随机池分类徽章 */
  tagLabel?: string;
  /** 隐藏结局线索卡：紫色边框，不点明内容 */
  secret?: boolean;
  onSelect: () => void;
}

const LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

export default function ActionCard({
  label,
  title,
  subtitle,
  costText,
  lockedReason,
  disabled = false,
  tagLabel = '',
  secret = false,
  onSelect,
}: ActionCardProps) {
  const locked = Boolean(lockedReason) || disabled;
  const accent = secret ? '#9f82c4' : '#d0a05c';

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={locked}
      data-action-card={secret ? 'secret' : undefined}
      className={`group relative w-full border px-3.5 py-2.5 text-left transition-colors ${
        locked
          ? 'cursor-not-allowed border-line-soft/60 bg-transparent opacity-45'
          : secret
            ? 'cursor-pointer border-[#5a4470] bg-[#151020]/60 hover:border-[#9f82c4] hover:bg-[#1b1428]/80'
            : 'cursor-pointer border-line bg-[#070c10]/70 hover:border-[#43545f] hover:bg-[#0d141a]'
      }`}
    >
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

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h3 className="text-[13px] font-bold tracking-[0.02em] text-sand">{title}</h3>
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
