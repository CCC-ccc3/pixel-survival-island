'use client';

interface ActionCardProps {
  label: string;
  title: string;
  subtitle: string;
  costText: string;
  lockedReason?: string | null;
  disabled?: boolean;
  onSelect: () => void;
}

const LABELS = ['A', 'B', 'C', 'D'];

export default function ActionCard({
  label,
  title,
  subtitle,
  costText,
  lockedReason,
  disabled = false,
  onSelect,
}: ActionCardProps) {
  const locked = Boolean(lockedReason) || disabled;

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={locked}
      className={`group relative w-full overflow-hidden border-2 p-3 text-left transition-all sm:p-4 ${
        locked
          ? 'cursor-not-allowed border-line-soft bg-[#101a25] opacity-60'
          : 'cursor-pointer border-line bg-panel-2 hover:-translate-y-0.5 hover:border-amber hover:bg-[#21334a] hover:shadow-[0_6px_0_0_rgba(0,0,0,0.45)]'
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center border-2 text-xs font-bold ${
            locked ? 'border-line-soft text-muted' : 'border-amber/70 text-amber'
          }`}
        >
          {LABELS.includes(label) ? label : '·'}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h3 className="font-bold text-sand">{title}</h3>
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
