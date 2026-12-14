'use client';

/**
 * 新手教程：第一局开局时的聚光引导（spotlight tour）。
 *
 * 每一步只做一件事：把页面上的一个区域高亮出来（其余压暗），旁边弹一张小卡说明它是干什么的。
 * 没有 target 的步骤（最后一步）改成居中卡片，不再指位置。
 *
 * 交互：下一步 / 上一步 / 跳过；键盘 → 或回车下一步，← 上一步，Esc 跳过。
 * 系统开了「减少动态效果」时不播过渡动画，只保留站位。
 * 是否播过由调用方存 localStorage，组件本身无状态持久化，方便从顶栏「教程」重看。
 */

import { useCallback, useEffect, useState } from 'react';

export interface TutorialStep {
  /** 要高亮的区域（CSS 选择器）；留空 = 居中卡片 */
  target?: string;
  title: string;
  body: string;
}

interface Props {
  steps: TutorialStep[];
  onDone: () => void;
  /** 最后一步的主按钮文案 */
  finalLabel?: string;
  /**
   * 情境提示的标识（dispatch / night / result）。基础教程不传。
   * 只用于给自动化脚本和样式区分「这是哪一段提示」，组件行为完全一样。
   */
  contextKey?: string;
}

const CARD_W = 332;
/** 估算卡片高度，用来决定放高亮区域上面还是下面 */
const CARD_H = 196;

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export default function Tutorial({ steps, onDone, finalLabel = '知道了', contextKey }: Props) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [place, setPlace] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;

  const measure = useCallback(() => {
    if (!step?.target) {
      setBox(null);
      return;
    }
    const el = document.querySelector(step.target);
    if (!el) {
      setBox(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const pad = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const top = Math.max(4, rect.top - pad);
    const left = Math.max(4, rect.left - pad);
    const width = Math.min(vw - left - 4, rect.width + pad * 2);
    const height = Math.min(vh - top - 4, rect.height + pad * 2);
    setBox({ top, left, width, height });

    const leftPos = Math.min(Math.max(12, left + width / 2 - CARD_W / 2), Math.max(12, vw - CARD_W - 12));
    const below = top + height + 14;
    const above = top - CARD_H - 14;
    const useAbove = below + CARD_H > vh - 12 && above > 12;
    setPlace({ top: useAbove ? above : Math.min(below, Math.max(12, vh - CARD_H - 12)), left: leftPos });
  }, [step]);

  // 换步：先把目标区域滚到视野里，再量位置；窗口变化时重算
  useEffect(() => {
    if (!step) return;
    if (step.target) {
      const el = document.querySelector(step.target);
      el?.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
    measure();
    const timer = window.setTimeout(measure, 90);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step, measure]);

  // 键盘：左右切换、回车下一步、Esc 跳过
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onDone();
      } else if (event.key === 'ArrowRight' || event.key === 'Enter') {
        event.preventDefault();
        if (last) onDone();
        else setIndex((value) => value + 1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setIndex((value) => Math.max(0, value - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last, onDone]);

  if (!step) return null;

  const cardStyle = box
    ? { top: place.top, left: place.left, width: CARD_W }
    : { top: '50%', left: '50%', width: CARD_W, transform: 'translate(-50%, -50%)' };

  return (
    <div
      className="tutorial-overlay"
      data-tutorial="true"
      data-tip-key={contextKey}
      role="dialog"
      aria-modal="true"
      aria-label="新手教程"
    >
      {box ? (
        <div
          className="tutorial-spot"
          data-tutorial-spot="true"
          style={{ top: box.top, left: box.left, width: box.width, height: box.height }}
        >
          <span className="tutorial-ring" aria-hidden />
        </div>
      ) : (
        <div className="tutorial-dim" aria-hidden />
      )}

      <div className="tutorial-card pixel-panel" data-tutorial-card style={cardStyle}>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[9px] tracking-[0.24em] text-amber" data-tutorial-step>
            {String(index + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={onDone}
            data-tutorial-skip
            className="text-[10px] tracking-[0.16em] text-[#66747e] transition-colors hover:text-sand"
          >
            跳过 · Esc
          </button>
        </div>

        <h3 className="mt-2 text-[14px] font-bold tracking-[0.06em] text-sand" data-tutorial-title>
          {step.title}
        </h3>
        <p className="mt-1.5 text-[12px] leading-[1.85] text-[#a8b4bd]" data-tutorial-body>
          {step.body}
        </p>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line-soft pt-2.5">
          <button
            type="button"
            onClick={() => setIndex((value) => Math.max(0, value - 1))}
            disabled={index === 0}
            data-tutorial-prev
            className="text-[11px] tracking-[0.12em] text-[#7e8d99] transition-colors hover:text-sand disabled:opacity-30"
          >
            ← 上一步
          </button>
          <button
            type="button"
            onClick={() => (last ? onDone() : setIndex((value) => value + 1))}
            data-tutorial-next
            className="pixel-btn pixel-btn-primary px-3 py-1 text-[11px]"
          >
            {last ? finalLabel : '下一步 →'}
          </button>
        </div>
      </div>
    </div>
  );
}
