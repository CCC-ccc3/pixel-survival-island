'use client';

/**
 * 开场过场：漫画式分镜逐格渐入。
 *
 * 内容在 `src/game/data/comics.ts` 的 OPENING_COMIC 里，这里只负责接进游戏页：
 *   - 一局只播一次（由游戏页按 localStorage 记录），刷新不会重播；
 *   - 随时可以跳过，Esc / 点「跳过」都直接进游戏；
 *   - 系统开了「减少动态效果」时一次性显示。
 */

import ComicSequence from './ComicSequence';
import { OPENING_COMIC } from '@/game/data/comics';

export default function OpeningSequence({ onDone }: { onDone: () => void }) {
  return (
    <ComicSequence
      script={OPENING_COMIC}
      onDone={onDone}
      rootAttr="data-opening"
      panelAttr="data-opening-panel"
      ariaLabel="开场：落难的第一夜"
    />
  );
}
