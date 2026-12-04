/**
 * 结局表：8 个结局（6 个主结局 + 2 个判定补充结局）。
 * 文案直接取自剧本，不截断；涉及队员的部分按当前队伍现拼名字。
 * 与桌面版 `game/data.py` 的 ENDINGS 一一对应。
 */

import type { EndingId, GameState } from '../state';
import { memberName } from './roster';

export interface EndingDef {
  id: EndingId;
  title: string;
  /** good 好结局 / bad 坏结局 */
  type: 'good' | 'bad';
  /** 是否属于剧本明列的 6 种主结局 */
  main: boolean;
  /** 一句话副标题，结局页展示 */
  subtitle: string;
  /** 触发条件说明，用于图鉴与测试 */
  hint: string;
  /** 弹窗插图名 */
  illust: string;
  text: string | ((state: GameState) => string);
}

function teamNames(state: GameState): string {
  if (state.members.length === 0) return '大家';
  return state.members.map((member) => memberName(member)).join('、');
}

export const ENDINGS: Record<EndingId, EndingDef> = {
  rescue: {
    id: 'rescue',
    title: '救援抵达',
    type: 'good',
    main: true,
    subtitle: '好结局 · 光斑落在了对的人眼里',
    hint: '求救线，装置完整（进度 2）且在最后被加固',
    illust: 'ship',
    text: (state) =>
      '风暴中间，云层短暂撕开一道缝，一束光落下来。高地上的反光面接住了它，把一道白亮的光斑甩到灰蒙蒙的海面上。\n\n' +
      `远处巡逻船的瞭望手先看见的是那道光，然后才看见岛上的人。快艇顶着浪过来，把 ${teamNames(state)} 一个一个接上去。\n\n` +
      '船开出去很远之后，你回头看了一眼那座岛。它安静下来了，像从来没有吞过人。',
  },
  raft_escape: {
    id: 'raft_escape',
    title: '木筏出逃',
    type: 'good',
    main: true,
    subtitle: '好结局 · 自己划出这片海',
    hint: '木筏线，进度 3 且 Day6 直接出发，或加固后 Day7 下水',
    illust: 'raft',
    text: (state) =>
      '海面颠得人胃里翻。木筏沉了三分之一，每一道浪打过来，所有人都要同时往外舀水。\n\n' +
      `${teamNames(state)} 轮流撑桨，谁都没松手。划到第二天下午，远处出现了一条货轮的灰线。\n\n` +
      '你们被拉上甲板的时候，有人跪在甲板上没有起来。后来他说，那不是哭，是腿软。',
  },
  dehydration: {
    id: 'dehydration',
    title: '脱水而亡',
    type: 'bad',
    main: true,
    subtitle: '坏结局 · 淡水归零',
    hint: '任意结算点淡水 ≤ 0（优先级 1）',
    illust: 'desolate',
    text: '储水器里最后一滴也倒不出来。喉咙干得像被砂纸磨过，视线一阵阵发黑。热浪裹着海风压下来，你们一个接一个倒在滚烫的沙上，再没有起来。',
  },
  starvation: {
    id: 'starvation',
    title: '饥饿倒下',
    type: 'bad',
    main: true,
    subtitle: '坏结局 · 食物归零',
    hint: '任意结算点食物 ≤ 0（优先级 2）',
    illust: 'desolate',
    text: '能吃的全吃光了，包括那些本该留给明天的。饥饿把人的力气一点点抽走，最后连坐起来的力气都没有。有人开始嚼树皮，然后连嚼的力气也没了。',
  },
  injury_death: {
    id: 'injury_death',
    title: '重伤不治',
    type: 'bad',
    main: true,
    subtitle: '坏结局 · 伤口恶化，无人能救',
    hint: '队伍带伤或高烧，且生命 ≤ 0（优先级 3）',
    illust: 'wound',
    text: '伤口在潮湿的空气里发了炎，从红到紫，再到发黑。有人开始高烧，说着谁也听不懂的话，然后安静下来。剩下的人守了一夜，天亮时什么也没等到。',
  },
  split: {
    id: 'split',
    title: '分道扬镳',
    type: 'bad',
    main: true,
    subtitle: '坏结局 · 士气崩溃，队友离队',
    hint: '任意结算点士气 ≤ 10（优先级 4）',
    illust: 'rift',
    text: '那天夜里，两个人收拾了自己那份食物，没有叫醒你。第二天早上沙滩上只剩三行脚印，其中两行朝着岛的另一头去了。\n\n你一个人坐在火堆边，火早就灭了。',
  },
  signal_lost: {
    id: 'signal_lost',
    title: '功亏一篑',
    type: 'bad',
    main: false,
    subtitle: '判定补充结局 · 求救线失败',
    hint: '求救线，但装置不完整，或最后没有加固',
    illust: 'storm',
    text: (state) =>
      state.signalProgress >= 1
        ? '风暴比预想更早、更凶。高地上那阵横风扫过来的时候，用石头压住的底座被整块掀起，镜面在礁石上摔成粉末。你们看着唯一能向外说话的东西被雨冲走。\n\n雨下了两天两夜。第三天早上，海面平得像什么都没发生过。之后再也没有船经过这片水域。'
        : '直到风暴压到头顶，你们才意识到高地上什么都没有——没有反光材料，没有装置，也没有任何能被远处看见的东西。\n\n狂风把沙滩上的脚印抹平。你们喊哑了喉咙，海面始终空着。',
  },
  raft_lost: {
    id: 'raft_lost',
    title: '木筏倾覆',
    type: 'bad',
    main: false,
    subtitle: '判定补充结局 · 木筏线失败',
    hint: '木筏线，进度不足 3 或没有加固就下水',
    illust: 'storm',
    text: '木筏刚推进浪里，第一道大浪就把它抬了起来。藤在海水里反复撕扯，接缝一处接一处崩开，木头一根根错位。有人死死拽着绳子，有人拼命往外舀水。\n\n可它还是在脚下散开了。冷水没过肩膀，沙滩越来越远，风暴里的海面吞掉了所有声音。',
  },
};

export const ENDING_ORDER: EndingId[] = [
  'rescue',
  'raft_escape',
  'dehydration',
  'starvation',
  'injury_death',
  'split',
  'signal_lost',
  'raft_lost',
];

export function endingText(id: EndingId, state: GameState): string {
  const def = ENDINGS[id];
  return typeof def.text === 'function' ? def.text(state) : def.text;
}
