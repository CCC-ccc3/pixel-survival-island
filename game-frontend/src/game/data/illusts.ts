/**
 * 剧情插图映射。
 *
 * 图片由项目根目录的 `tools/make_assets.py` 用 Pillow 程序化绘制，
 * 输出到 public/images/illust/，与桌面像素版（Pygame）共用同一套 PNG。
 * 改配色或重画时跑一次 `python tools/make_assets.py --force`，
 * 再把 `assets/illust/*.png` 同步到 `game-frontend/public/images/illust/`。
 *
 * 映射集中放在这里，而不是散进 days.ts / events.ts / endings.ts，
 * 这样数据层不必关心表现层，单测也不受影响。
 */

import type { EndingId } from '../state';

/** 白天行动：actionId → 插图名 */
export const ACTION_ILLUST: Record<string, string> = {
  'd1-a': 'forest', // 进树林找吃的
  'd1-b': 'pool', // 找淡水
  'd1-c': 'shelter', // 搭棚屋
  'd2-a': 'forest', // 雨林深处
  'd2-b': 'crate', // 潮水退去后捡东西
  'd2-c': 'campfire', // 营地休整
  'd3-signal-a': 'signal', // 架反光装置
  'd3-signal-b': 'crate', // 囤积物资
  'd3-signal-c': 'shelter', // 营地加固
  'd3-raft-a': 'raft', // 木筏框架
  'd3-raft-b': 'forest', // 扛材料回来
  'd3-raft-c': 'campfire', // 原地休整
  'd4-signal-a': 'signal', // 固定装置
  'd4-signal-b': 'crate', // 能带多少带多少
  'd4-signal-c': 'rift', // 把话说开
  'd4-raft-a': 'raft', // 推木筏出海
  'd4-raft-b': 'raft', // 再加固一层
  'd4-raft-c': 'forest', // 临时改道
};

/** 夜间 / 通用事件：eventId → 插图名 */
export const EVENT_ILLUST: Record<string, string> = {
  night_safe: 'campfire',
  night_beast_pass: 'beast',
  night_beast_raid: 'beast',
  night_nacha_low: 'shelter',
  night_rain: 'storm',
  night_doubt: 'rift',
  night_storm: 'storm',
  night_supply_loss: 'crate',
  drift_box: 'crate',
  snake: 'wound',
  spring: 'pool',
  rotten_fruit: 'forest',
  quarrel: 'rift',
  birds: 'arrival',
  flood: 'storm',
  beast: 'beast',
};

/** 结局：endingId → 插图名 */
export const ENDING_ILLUST: Record<EndingId, string> = {
  rescue: 'ship',
  raft_escape: 'raft',
  dehydration: 'desolate',
  starvation: 'desolate',
  injury_death: 'wound',
  split: 'rift',
  signal_lost: 'storm',
  raft_lost: 'storm',
  all_dead: 'desolate',
  island_forever: 'shelter',
};

/** 路线锁定场景 */
export const ROUTE_ILLUST: Record<'signal' | 'raft', string> = {
  signal: 'signal',
  raft: 'raft',
};

/** 兜底插图 */
export const FALLBACK_ILLUST = 'arrival';
