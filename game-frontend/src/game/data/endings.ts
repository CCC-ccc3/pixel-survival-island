/**
 * 结局表。文案直接取自剧本《全部结局详细文案》，不截断。
 * 6 种主结局 + 2 种判定补充结局（装置被毁 / 木筏倾覆）。
 */

import type { EndingId, GameState } from '../state';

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
  text: string | ((state: GameState) => string);
}

export const ENDINGS: Record<EndingId, EndingDef> = {
  rescue: {
    id: 'rescue',
    title: '救援抵达',
    type: 'good',
    main: true,
    subtitle: '好结局 · 信号被巡逻船捕捉',
    hint: '求救线，装置架设完成且在 Day4 维护加固，资源与士气均未崩盘',
    text: '狂风和暴雨中间，短暂撕开一道缝隙，一束阳光穿透厚重乌云。高地上的反光装置闪出明亮的光点，在灰蒙蒙的海面上格外显眼。远处一艘巡逻船的瞭望手捕捉到了信号。快艇冲破风浪驶向沙滩，奶察看见船只的时候，忍不住红了眼眶，奶粉长长松了一口气。虽然在孤岛受尽煎熬，但是你们三个，全都活了下来。',
  },
  raft_escape: {
    id: 'raft_escape',
    title: '自制木筏出逃',
    type: 'good',
    main: true,
    subtitle: '好结局 · 赶在风暴成型前离岛',
    hint: '木筏线，Day4-A 直接出发（进度≥2），或 Day4-B 加固后于 Day5 出海',
    text: '你们赶在风暴完全成型之前，推着这只简陋木筏离开沙滩。海面颠簸摇晃，浪花不停泼到身上，木筏摇摇晃晃，随时都有可能翻倒。奶粉稳住木筏方向，奶察帮着排水，你把控前进的方向。三个人互相配合，奋力朝着远处常规航线前进，成功离开了这座孤岛。广阔的海面之上，自由在等着你们。',
  },
  dehydration: {
    id: 'dehydration',
    title: '脱水而亡',
    type: 'bad',
    main: true,
    subtitle: '坏结局 · 淡水归零',
    hint: '任意结算点淡水 ≤ 0（优先级 1）',
    text: '储存的淡水已经一滴不剩。喉咙干得像火烧，视线一阵阵发黑，再也没有力气去寻找水源。热浪裹着海风袭来，你们陆续倒在滚烫的沙滩上。这座孤岛，静静吞没了你们。',
  },
  starvation: {
    id: 'starvation',
    title: '饥饿倒下',
    type: 'bad',
    main: true,
    subtitle: '坏结局 · 食物归零',
    hint: '任意结算点食物 ≤ 0（优先级 2）',
    text: '所有可以吃的东西全部吃光。强烈的饥饿席卷全身，四肢发软，连站起来的力气都消失了。你们再也没办法外出搜寻食物，在无尽的虚弱之中，慢慢失去意识。',
  },
  injury_death: {
    id: 'injury_death',
    title: '重伤不治',
    type: 'bad',
    main: true,
    subtitle: '坏结局 · 伤口恶化无人医治',
    hint: '队伍带伤且生命值 ≤ 0（优先级 3）',
    text: '之前受的伤口一直没有绷带处理，在潮湿闷热的海岛上发炎溃烂。受伤的同伴发起高烧，浑身滚烫，意识慢慢模糊。无论奶察怎么想办法都无能为力。深夜里，同伴停止了呼吸，剩下的两个人失去支柱，再也撑不下去。',
  },
  split: {
    id: 'split',
    title: '分道扬镳',
    type: 'bad',
    main: true,
    subtitle: '坏结局 · 士气崩溃，队友离队',
    hint: '任意结算点士气 ≤ 10（优先级 4）',
    text: '接连不断的危险、一次次落空的期待，让奶粉和奶察不再相信你的判断。深夜，两个人悄悄收拾了一部分食物和淡水，没有叫醒你，独自向着海岛另外一边离开。第二天醒来沙滩空空荡荡，只剩下你一个人。孤立无援，你没有办法独自撑过这场风暴。',
  },
  signal_lost: {
    id: 'signal_lost',
    title: '功亏一篑',
    type: 'bad',
    main: false,
    subtitle: '判定补充结局 · 求救线失败',
    hint: '求救线但未在 Day4 维护装置（被风暴摧毁），或根本没有架起反光装置',
    text: (state) =>
      state.signalProgress >= 1
        ? '第五天的风暴比预想中更早、更凶。高地上一阵横风扫过，用石头压住的底座被硬生生掀起，镜面碎片在礁石上摔成粉末。你们只能眼睁睁看着唯一向外传递消息的机会被雨水冲走。海面上再没有任何船只出现，风暴把整座岛吞了进去。'
        : '直到风暴压到头顶，你们才意识到高地上什么都没有——没有反光材料，没有装置，也没有任何能被远处船只看见的东西。狂风把沙滩上的痕迹抹平，你们喊哑了喉咙，海面依旧空空荡荡。风暴过后，岛上再没有传出任何消息。',
  },
  raft_lost: {
    id: 'raft_lost',
    title: '木筏倾覆',
    type: 'bad',
    main: false,
    subtitle: '判定补充结局 · 木筏线失败',
    hint: '木筏线，Day5 出海时未完成加固（或 Day4-A 时进度不足 2 强行出发）',
    text: '木筏刚被推进浪里，第一道大浪就把它抬了起来。捆扎的藤蔓在海水的反复撕扯下开始崩开，木材一根根错位，奶粉死死拽住绳子，奶察拼命往外舀水，可木筏还是在你们脚下散开了。冰冷的海水没过肩膀，你们离沙滩越来越远，风暴里的海面吞掉了所有声音。',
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
