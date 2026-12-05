'use client';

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
  const accent = secret ? '#c58bf2' : '#f2b544';

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={locked}
      data-action-card={secret ? 'secret' : undefined}
      className={`group relative w-full overflow-hidden border-2 p-3 text-left transition-all sm:p-4 ${
        locked
          ? 'cursor-not-allowed border-line-soft bg-[#101a25] opacity-60'
          : secret
            ? 'cursor-pointer border-[#c58bf2]/70 bg-[#1c1530] hover:-translate-y-0.5 hover:border-[#c58bf2] hover:bg-[#2a1d3f] hover:shadow-[0_6px_0_0_rgba(0,0,0,0.45)]'
            : 'cursor-pointer border-line bg-panel-2 hover:-translate-y-0.5 hover:border-amber hover:bg-[#21334a] hover:shadow-[0_6px_0_0_rgba(0,0,0,0.45)]'
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center border-2 text-xs font-bold ${
            locked ? 'border-line-soft text-muted' : ''
          }`}
          style={!locked ? { borderColor: `${accent}aa`, color: accent } : undefined}
        >
          {LABELS.includes(label) ? label : '·'}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h3 className="font-bold text-sand">{title}</h3>
            {tagLabel && (
              <span
                className="border px-1.5 py-[1px] text-[9px] font-bold tracking-wider"
                style={{ color: accent, borderColor: `${accent}77` }}
                data-action-tag
              >
                {tagLabel}
              </span>
            )}
            <span className="text-[11px] text-muted">{subtitle}</span>
          </div>
          <p className="mt-1 text-[11px] tracking-wider text-[#8fb2c6]">{costText}</p>
          {lockedReason && (
            <p className="mt-1 text-[11px] text-danger">无法选择：{lockedReason}</p>
          )}
        </div>
        {!locked && (
          <span className="mt-1 hidden text-xs text-line transition-colors group-hover:text-amber sm:block">
            ▶
          </span>
        )}
      </div>
    </button>
  );
}
