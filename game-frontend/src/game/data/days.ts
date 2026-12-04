/**
 * 每日文本与行动表。
 * 7 天流程：Day1-2 通用、Day3 锁定主线、Day4-6 按路线推进、Day7 风暴登陆判定。
 * 数值、概率与文案全部来自剧本，与桌面版 `game/data.py` 一一对应，改动前请看 spec.md 第 5 节。
 *
 * 每个 ActionOutcome 都带 verdict（结论等级）与 headline（一句话结果），
 * 弹窗顶部会把它单独亮出来，玩家选完立刻知道"这一下到底成了没有"。
 */

import type { GameState, Tone, EndingId, Route, Verdict } from '../state';
import { SCORE, gainFood, inflictInjury, loseMorale, stateHasAbility, treatInjury } from '../state';
import { memberName } from './roster';
import type { Rng } from '../rng';
import { COMMON_EVENTS, type EventResult } from './events';

export const ROUTE_LABEL: Record<Exclude<Route, null>, string> = {
  signal: '求救信号线',
  raft: '自制木筏线',
};

/** 结论等级 → 界面文案 */
export const VERDICT_LABEL: Record<Exclude<Verdict, 'neutral'>, string> = {
  success: '成了',
  mixed: '有得有失',
  fail: '没成',
  fatal: '致命',
};

export interface ActionOutcome {
  title: string;
  paragraphs: string[];
  tone: Tone;
  notes?: string[];
  ending?: EndingId;
  /** 弹窗插图名，缺省用行动兜底图 */
  illust?: string;
  verdict: Verdict;
  /** 一句话结果，结论条上跟等级并排显示 */
  headline: string;
}

export interface ActionCtx {
  rng: Rng;
  /** 体力不足：所有行动按失败分支结算 */
  exhausted: boolean;
  /** 白天叠加抽取通用事件，probability 为触发概率 */
  drawCommon: (probability: number) => EventResult | null;
}

export interface ActionDef {
  id: string;
  title: string;
  subtitle: string;
  /** 展示用消耗文案 */
  costText: string;
  staminaCost: number;
  illust: string;
  /** 返回非空字符串表示不可选，字符串即原因 */
  lock?: (state: GameState) => string | null;
  resolve: (state: GameState, ctx: ActionCtx) => ActionOutcome;
}

export interface DayMeta {
  day: number;
  title: string;
  subtitle: string;
  intro: string;
  /** Day3 及之后按路线区分的过渡文本 */
  routeIntro?: Partial<Record<Exclude<Route, null>, string>>;
}

/* -------------------------------- 小工具 -------------------------------- */

/** 【巧手】建造类消耗减 1（不低于 0） */
function craftCost(state: GameState, need: number): number {
  return stateHasAbility(state, 'craft') ? Math.max(0, need - 1) : need;
}

/** 【机敏】搜刮成功率 +15% */
function scavengeRate(state: GameState, base: number): number {
  return stateHasAbility(state, 'scavenger') ? Math.min(0.95, base + 0.15) : base;
}

/** 【机敏】外出行动 25% 额外捡到一份物资 */
function scavengeBonus(state: GameState, ctx: ActionCtx, notes: string[]): void {
  if (!stateHasAbility(state, 'scavenger') || !ctx.rng.chance(0.25)) return;
  const who = memberName('naishu');
  const loot = ctx.rng.pick(['wood', 'vine', 'food', 'bandage'] as const);
  if (loot === 'wood') {
    state.inventory.wood += 1;
    notes.push(`【机敏】${who} 从礁石缝里抽出两根干木（木材 +1）`);
  } else if (loot === 'vine') {
    state.inventory.vine += 1;
    notes.push(`【机敏】${who} 顺手扯下一整条藤（藤蔓 +1）`);
  } else if (loot === 'food') {
    gainFood(state, 1);
    notes.push(`【机敏】${who} 摸到一窝鸟蛋（食物 +1）`);
  } else {
    state.bandage += 1;
    notes.push(`【机敏】${who} 翻出半卷没泡坏的绷带（绷带 +1）`);
  }
}

/* -------------------------------- 每日文本 -------------------------------- */

export const DAY_META: Record<number, DayMeta> = {
  1: {
    day: 1,
    title: 'Day 1 · 碎船与咸水',
    subtitle: '先活过今晚',
    intro:
      '船是在离岸三十米的地方断的。浪把你们三个连同一堆碎木一起推上沙滩，行李全没了，只剩你腰上那只防水袋——两卷绷带、半壶还能喝的水。\n\n' +
      '海平面那头的云层低得反常，颜色像淤青。没有人说，但每个人都在心里数：这样的天，撑不了几天。\n\n' +
      '奶娃，你是最后一个从水里爬起来的，也是他们唯一会看的人。今天得先决定：先找吃的，还是先找能喝的水。',
  },
  2: {
    day: 2,
    title: 'Day 2 · 第一道伤口',
    subtitle: '把能用的都翻出来',
    intro:
      '天亮得很勉强。夜里没睡好的人眼下都是青的，有人脚底被礁石划开，走路一瘸一拐。\n\n' +
      '雨林边缘能看到被浪推上来的杂物：塑料桶、烂绳子、半截船板。这些在正常人眼里是垃圾，在这座岛上就是全部家当。而在更高处，那片崖壁能看得很远——如果爬得上去。',
  },
  3: {
    day: 3,
    title: 'Day 3 · 风起',
    subtitle: '选一条路，别回头',
    intro:
      '风向变了。风里开始带砂，打在脸上有细微的痛。\n\n' +
      '两条路摆在面前：一条是爬到高地，用反光的东西向海面喊话，赌有船经过；另一条是砍树扎筏，自己划进那片黑水，赌自己能撑到航线。\n\n' +
      '队员们等着你开口。这一刻的选择，会决定接下来每一天你们在做什么。',
  },
  4: {
    day: 4,
    title: 'Day 4 · 撑',
    subtitle: '进度比想象的慢',
    intro: '雷声从很远的东南方滚过来，一声比一声近。手上磨出的水泡破了又起，没人喊停。',
    routeIntro: {
      signal: '高地上的反光面只装好了一角，光斑还打不到远处。风一起，镜面就在架子上颤，像随时会掉。',
      raft: '木筏只铺完第一层。木头是湿的，藤一勒就出水，谁都知道这东西下水撑不了多久。',
    },
  },
  5: {
    day: 5,
    title: 'Day 5 · 裂痕',
    subtitle: '人心比风暴先到',
    intro:
      '连续几天没吃饱，话越来越少，争执越来越多。有人开始怀疑这条路根本走不通，有人半夜坐在沙滩上不说话。\n\n' +
      '风暴还没到，队伍先出现了裂缝。',
    routeIntro: {
      signal: '昨夜一阵横风把装置吹歪了，架子歪着立在高地上，像一句没说完的话。',
      raft: '凌晨涨潮，浪差点把木筏掀翻。你们连拖带抬才把它拽回高处，绳结全松了。',
    },
  },
  6: {
    day: 6,
    title: 'Day 6 · 最后一遍检查',
    subtitle: '明天就是答案',
    intro:
      '云压到了头顶，白天暗得像黄昏。空气里全是水，吸进去都沉。\n\n' +
      '这是风暴来之前最后一个完整的白天。所有没做完的事，今天必须做完；所有做错的决定，明天一起结算。',
    routeIntro: {
      signal: '只要明天那阵雨里能撕开一条缝，光就能出去。前提是——架子还在，镜面还在，人还在。',
      raft: '木筏躺在沙滩上，像个赌注。今天推它下水，还是再赌一夜把它捆得更死？',
    },
  },
  7: {
    day: 7,
    title: 'Day 7 · 风暴登陆',
    subtitle: '结算',
    intro:
      '风暴在清晨登陆。雨是横着下的，浪打上沙滩又退回去，带走一层沙。\n\n' + '所有撑过来的、算错的、赌赢的，都在这一刻兑现。',
  },
};

export function dayIntro(state: GameState): string {
  const meta = DAY_META[Math.min(state.day, 7)];
  if (!meta) return '';
  const extra = state.route ? meta.routeIntro?.[state.route] : null;
  return extra ? `${meta.intro}\n\n${extra}` : meta.intro;
}

/* -------------------------------- Day 1 -------------------------------- */

function d1a(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 2;
  if (!ctx.exhausted && ctx.rng.chance(0.72)) {
    gainFood(state, 3);
    state.inventory.wood += 3;
    state.inventory.vine += 1;
    const notes = ['带回木料、藤条和可以吃的东西'];
    const paragraphs = [
      '林子边缘还有被浪打湿的痕迹，再往里走，地面开始松软。你们掰断低处的枯枝，连拖带抱堆在沙滩边，又在一丛矮树上摘了满兜的野果。',
    ];
    const evt = ctx.drawCommon(0.55);
    if (evt) {
      paragraphs.push(evt.text);
      notes.push(...(evt.notes ?? []));
    }
    return {
      title: '林子比看上去慷慨',
      paragraphs,
      tone: 'good',
      notes,
      illust: evt?.illust ?? 'forest',
      verdict: evt && !evt.good ? 'mixed' : 'success',
      headline: '带回木料和食物，够撑过今晚',
    };
  }
  state.stamina -= 1;
  const notes = ['小腿被碎石划开一道口子'];
  notes.push(...inflictInjury(state));
  const paragraphs = [
    '林子比看上去难走。灌木勾住衣服，走了半天，除了一把不能吃的青果什么也没找到。返程时脚下石块松动，小腿被划开一道口子。',
  ];
  if (ctx.exhausted) {
    paragraphs.push('体力本来就见底了，走两步就要停一下——今天不该往林子里钻的。');
  }
  return {
    title: '空手而归',
    paragraphs,
    tone: 'bad',
    notes,
    illust: 'wound',
    verdict: 'fail',
    headline: '什么也没找到，还挂了彩',
  };
}

function d1b(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 1;
  if (!ctx.exhausted && ctx.rng.chance(0.8)) {
    state.water += 5;
    state.flags.diarrhea = true;
    return {
      title: '装满了水',
      paragraphs: [
        '水潭藏在礁石后面，水面浮着一层绿。你们用布一层层滤，滤出来的水还是带着土腥味。没人提细菌两个字，但所有人都知道：这水没煮过。',
        '今晚大概率会有人拉肚子。可是不喝，明天连拉肚子的力气都没有。',
      ],
      tone: 'neutral',
      notes: ['装满了储水器', '水没煮过，今夜可能闹肚子'],
      illust: 'pool',
      verdict: 'mixed',
      headline: '水够了，但喝的是生水',
    };
  }
  state.water += 1;
  return {
    title: '水潭被搅浑',
    paragraphs: [
      '刚好赶上一阵风浪，浑水灌进水潭，整片水面翻起泥。你们蹲在边上等它澄，等到太阳偏西也没澄。',
      '临走前从石缝积水里撇出小半壶，勉强够一顿。回去的路上没人说话。',
    ],
    tone: 'bad',
    notes: ['只刮到一点点水'],
    illust: 'pool',
    verdict: 'fail',
    headline: '水没取够，今晚要省着喝',
  };
}

function d1cLock(state: GameState): string | null {
  const need = craftCost(state, 1);
  if (need && state.inventory.wood < need) return `木材不足，至少需要 ${need} 份`;
  if (state.inventory.wood < 1) return '木材不足，至少需要 1 份';
  return null;
}

function d1c(state: GameState): ActionOutcome {
  const need = craftCost(state, 1);
  state.stamina -= 3;
  state.inventory.wood -= Math.min(need, state.inventory.wood);
  state.shelter = true;
  state.morale += 6;
  const notes = ['棚屋成型：夜里野兽进不来'];
  if (need < 1) notes.push('【巧手】只用现成的旧绳和断木就架起来了，木料一点没动');
  return {
    title: '棚屋立起来了',
    paragraphs: [
      '四根立柱打进沙里，横梁用旧绳捆死，上面压三层棕榈叶，边缘压石头。做出来的东西歪得厉害，但风从正面吹过来的时候，它纹丝不动。',
      '第一夜有个能挡风的地方，比什么都重要。',
    ],
    tone: 'good',
    notes,
    illust: 'shelter',
    verdict: 'success',
    headline: '有了棚屋，夜里不用睡在沙上',
  };
}

/* -------------------------------- Day 2 -------------------------------- */

function d2a(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 3;
  if (!ctx.exhausted && ctx.rng.chance(0.68)) {
    gainFood(state, 2);
    state.inventory.wood += 3;
    state.inventory.vine += 3;
    state.water += 2;
    const notes = ['拖回硬木和藤蔓', '半路接了一壶溪水'];
    const paragraphs = [
      '往雨林深处走，树的直径越来越大，砍不动，只能捡那些被风刮断的。有人发现一片藤，扯下来足有十几米，柔韧得像绳子。',
    ];
    const box = COMMON_EVENTS.drift_box.run(state, ctx.rng);
    paragraphs.push(box.text);
    notes.push(...(box.notes ?? []));
    return {
      title: '雨林肯给东西',
      paragraphs,
      tone: 'good',
      notes,
      illust: 'crate',
      verdict: 'success',
      headline: '木料、藤蔓和食物一次补齐',
    };
  }
  state.stamina -= 2;
  loseMorale(state, 6);
  return {
    title: '在雨林里转丢',
    paragraphs: ['雨林里没有路，走二十分钟，回头就认不出进来的方向。你们绕了很久才从另一侧钻出来，身上全是划痕，手里几乎空的。'],
    tone: 'bad',
    notes: ['白走一趟，体力多耗一份'],
    illust: 'forest',
    verdict: 'fail',
    headline: '迷了路，白费半天力气',
  };
}

function d2b(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 2;
  const rate = scavengeRate(state, 0.75);
  if (!ctx.exhausted && ctx.rng.chance(rate)) {
    const gotMirror = state.inventory.mirror < 2;
    if (gotMirror) state.inventory.mirror += 2;
    state.inventory.wood += 1;
    state.water += 1;
    gainFood(state, 1);
    const notes = ['翻到能用的东西', '石缝里还存着一点雨水'];
    if (gotMirror) notes.push('镜面 +2：够装整套装置');
    scavengeBonus(state, ctx, notes);
    return {
      title: '潮线下什么都藏得住',
      paragraphs: [
        '潮退到最低，露出一整片平时淹在水下的礁盘。碎玻璃、断绳、塑料浮球、被藤壶糊满的木板，全卡在石缝里。',
        '有人从沙里撬出一整块车窗玻璃，边缘还算齐整。裁开就是两块反光面——这一下，装置的两块料都有了。',
      ],
      tone: 'good',
      notes,
      illust: 'crate',
      verdict: 'success',
      headline: '镜面到手，还捡了些零碎',
    };
  }
  if (state.inventory.mirror < 1) {
    state.inventory.mirror += 1;
    loseMorale(state, 6);
    return {
      title: '只翻到一块碎的',
      paragraphs: [
        '翻了很久，捡到的全是烂塑料和锈铁。临走时有人从石缝里抠出一小片碎镜，边缘还是利的。',
        '拼一拼也许能用，但今天的时间和力气全白费了。',
      ],
      tone: 'bad',
      notes: ['镜面 +1（碎的，勉强能用）'],
      illust: 'crate',
      verdict: 'mixed',
      headline: '只捡到一块碎镜，勉强能用',
    };
  }
  loseMorale(state, 4);
  return {
    title: '全是没用的破烂',
    paragraphs: ['翻了很久，捡到的全是烂塑料和锈铁。手里那截绳子抖开，一扯就断。天开始起风，你们空手回营地。'],
    tone: 'bad',
    notes: ['白翻一场'],
    illust: 'crate',
    verdict: 'fail',
    headline: '一堆垃圾，没有能用的',
  };
}

function d2cLock(state: GameState): string | null {
  return state.food < 1 ? '食物不足，没法安心休整' : null;
}

function d2c(state: GameState): ActionOutcome {
  state.food -= 1;
  state.morale += 14;
  const notes = [...treatInjury(state), '吃了顿热的，情绪稳住不少'];
  return {
    title: '今天不出门',
    paragraphs: [
      '把最后一点吃的煮成糊，一人分一碗。有人处理伤口，有人清点剩下的东西，有人只是躺在棚屋外晒太阳。',
      '什么都没做成，但所有人都活得像个人。这也很重要。',
    ],
    tone: 'good',
    notes,
    illust: 'campfire',
    verdict: 'success',
    headline: '没推进任何进度，但队伍稳住了',
  };
}

/* ---------------------------- Day 3 求救线 ---------------------------- */

function d3SignalALock(state: GameState): string | null {
  return state.inventory.mirror < 1 ? '没有镜面，爬上去也白爬' : null;
}

function d3SignalA(state: GameState): ActionOutcome {
  state.stamina -= 2;
  if (state.inventory.mirror >= 1) {
    state.signalProgress += 1;
    state.morale += 10;
    return {
      title: '第一块反光面立起来了',
      paragraphs: [
        '爬上海崖花了两个钟头。镜面用石头卡进岩缝，调了十几次角度，才让它对准西南方向的航道。',
        '一道白亮的光斑落在海面上，随浪一晃一晃。有人看着那道光，忽然蹲下去，把脸埋进膝盖。',
      ],
      tone: 'good',
      notes: ['装置完成一半', '队伍重新有了盼头'],
      illust: 'signal',
      verdict: 'success',
      headline: '反光面架好了，光能打到海上',
    };
  }
  state.stamina -= 1;
  loseMorale(state, 12);
  return {
    title: '没有能反光的东西',
    paragraphs: ['爬到崖顶才发现手上没有任何反光材料。风把衣服吹得贴身，人在崖边站不住。白爬两趟，谁也没说话。'],
    tone: 'bad',
    notes: ['没有镜面，装置立不起来'],
    illust: 'signal',
    verdict: 'fail',
    headline: '没有镜面，白爬一趟',
  };
}

function d3SignalB(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 2;
  state.food += 2;
  state.water += 2;
  state.inventory.wood += 2;
  const notes = ['把能囤的都囤了'];
  const paragraphs = ['决定走求救线之后，第一件事不是修装置，是保证修装置的人还有力气。你们分头找水、找吃的、拾柴。'];
  const evt = ctx.drawCommon(0.55);
  if (evt) {
    paragraphs.push(evt.text);
    notes.push(...(evt.notes ?? []));
  }
  scavengeBonus(state, ctx, notes);
  return {
    title: '先喂饱再干活',
    paragraphs,
    tone: 'neutral',
    notes,
    illust: evt?.illust ?? 'forest',
    verdict: evt && !evt.good ? 'mixed' : 'success',
    headline: '物资补了一轮，够撑几天',
  };
}

function d3SignalCLock(state: GameState): string | null {
  const need = Math.max(1, craftCost(state, 2));
  return state.inventory.wood < need ? `木材不足，至少需要 ${need} 份` : null;
}

function d3SignalC(state: GameState): ActionOutcome {
  const need = craftCost(state, 2);
  state.stamina -= 1;
  state.inventory.wood -= Math.min(need, state.inventory.wood);
  state.shelter = true;
  state.morale += 5;
  const notes = ['营地围栏补齐：夜里野兽进不来'];
  if (need < 2) notes.push('【巧手】旧料拼接，省下一份木料');
  return {
    title: '把所有缝都堵上',
    paragraphs: ['围栏补到一人高，缝隙用石块和藤条塞死。做完之后绕着营地走一圈，风进来的时候会打旋，但吹不透。'],
    tone: 'good',
    notes,
    illust: 'shelter',
    verdict: 'success',
    headline: '营地加固完成',
  };
}

/* ---------------------------- Day 3 木筏线 ---------------------------- */

function d3RaftALock(state: GameState): string | null {
  if (state.inventory.wood < 2) return '木材不足，至少需要 2 份';
  if (state.inventory.vine < 1) return '藤蔓不足，先去砍藤';
  return null;
}

function d3RaftA(state: GameState): ActionOutcome {
  state.stamina -= 3;
  const woodNeed = craftCost(state, 2);
  const vineNeed = craftCost(state, 1);
  if (state.inventory.wood >= Math.max(1, woodNeed) && state.inventory.vine >= Math.max(1, vineNeed)) {
    state.inventory.wood -= woodNeed;
    state.inventory.vine -= vineNeed;
    state.raftProgress += 1;
    const notes = ['木筏铺完第一层'];
    if (woodNeed < 2 || vineNeed < 2) notes.push('【巧手】绳结改法，材料省下一截');
    return {
      title: '第一层铺完',
      paragraphs: [
        '八根主木并排，两根横梁压上去，用藤一圈圈勒死。勒到第三圈，藤就出水，手心里全是绿的。',
        '抬起来试了试，能承住一个人的重量。还远远不够，但这是这座岛上第一次，你们造出了比石头更有用的东西。',
      ],
      tone: 'good',
      notes,
      illust: 'raft',
      verdict: 'success',
      headline: '木筏铺完第一层，能承重了',
    };
  }
  state.stamina -= 1;
  loseMorale(state, 9);
  return {
    title: '材料差得远',
    paragraphs: ['木头不够，藤也不够。忙了一整天，只在地上摆出一个大概的形状，连抬都抬不起来。'],
    tone: 'bad',
    notes: ['进度没有推进'],
    illust: 'raft',
    verdict: 'fail',
    headline: '材料不够，等于白忙',
  };
}

function d3RaftB(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 2;
  state.inventory.wood += 3;
  state.inventory.vine += 2;
  state.water += 2;
  const notes = ['扛回湿木和长藤', '顺手灌了两壶山涧水'];
  const paragraphs = ['为了木筏，今天只干一件事：把材料搬回来。木头湿，比看上去重一倍，两个人抬一根，走十步歇一次。'];
  if (ctx.rng.chance(0.5)) {
    state.water += 1;
    paragraphs.push('回程绕到水潭，灌满了一壶滤过的水。');
    notes.push('顺手补了水');
  } else {
    gainFood(state, 1);
    paragraphs.push('半路遇到一丛野果，边走边分着吃了。');
    notes.push('顺手填了点东西进肚子');
  }
  const evt = ctx.drawCommon(0.45);
  if (evt) {
    paragraphs.push(evt.text);
    notes.push(...(evt.notes ?? []));
  }
  scavengeBonus(state, ctx, notes);
  return {
    title: '来回六趟',
    paragraphs,
    tone: 'neutral',
    notes,
    illust: evt?.illust ?? 'forest',
    verdict: evt && !evt.good ? 'mixed' : 'success',
    headline: '材料堆起来了，人快废了',
  };
}

function d3RaftC(state: GameState): ActionOutcome {
  state.morale += 9;
  const notes = [...treatInjury(state), '有人睡了一整个下午'];
  return {
    title: '停工一天',
    paragraphs: ['木筏不动，人得动。今天谁都不许提进度，只处理伤口、洗衣服、把湿透的鞋烤干。'],
    tone: 'good',
    notes,
    illust: 'campfire',
    verdict: 'success',
    headline: '进度停了一天，人缓过来了',
  };
}

/* ---------------------------- Day 4 求救线 ---------------------------- */

function d4SignalALock(state: GameState): string | null {
  return state.inventory.mirror < 1 ? '镜面不够，装不了第二块' : null;
}

function d4SignalA(state: GameState): ActionOutcome {
  state.stamina -= 2;
  if (state.inventory.mirror >= 1 && state.signalProgress >= 1) {
    state.inventory.mirror -= 1;
    state.signalProgress += 1;
    state.morale += 8;
    return {
      title: '第二块反光面接上',
      paragraphs: [
        '把第二块镜子斜着卡进第一块的背光面，两道光叠在一起，海面上那道亮线粗了一倍，远得连自己都不敢信。',
        '现在只要天气给一条缝，光就能出去。',
      ],
      tone: 'good',
      notes: ['装置完成：光能打到远海'],
      illust: 'signal',
      verdict: 'success',
      headline: '装置拼完了，只等天气给缝',
    };
  }
  state.stamina -= 1;
  loseMorale(state, 8);
  return {
    title: '缺一块就成不了',
    paragraphs: ['架子搭起来了，但第二块反光面没有。单块镜子的光斑太弱，隔着浪看就是一小点白。'],
    tone: 'bad',
    notes: ['装置还差一块镜面'],
    illust: 'signal',
    verdict: 'fail',
    headline: '还差一块镜面，装置不完整',
  };
}

function d4SignalB(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 3;
  state.inventory.wood += 3;
  state.water += 2;
  const notes = ['把底座压死'];
  if (ctx.rng.chance(0.55)) {
    state.flags.signalStable = true;
    notes.push('用大石和木楔把架子顶住了');
    return {
      title: '搬石头上高地',
      paragraphs: [
        '从沙滩往上搬石头，一趟一趟，肩膀磨破了皮。大石头压在底座四角，木楔塞进缝里敲紧，推翻都推不动。',
        '风暴要是真来，这东西大概率还在。',
      ],
      tone: 'neutral',
      notes,
      illust: 'signal',
      verdict: 'success',
      headline: '底座压死了，风也推不倒',
    };
  }
  state.morale -= 4;
  notes.push('石头太重，搬了一半就搬不动了');
  return {
    title: '搬石头上高地',
    paragraphs: ['石头太重，搬到半山腰就搬不动了，只能先堆在路边。架子还是原来的样子，风一大就晃。'],
    tone: 'neutral',
    notes,
    illust: 'signal',
    verdict: 'mixed',
    headline: '石头没搬完，架子还是晃',
  };
}

function d4SignalC(state: GameState): ActionOutcome {
  if (state.flags.fever || state.injury) {
    const notes = [...treatInjury(state), '守着病人，谁也没走开'];
    state.morale += 6;
    return {
      title: '先救人',
      paragraphs: ['今天什么都不做，守着发烧的那个。湿布换了几十条，水烧开了又凉。到傍晚，人终于睁眼认人了。'],
      tone: 'good',
      notes,
      illust: 'campfire',
      verdict: 'success',
      headline: '把人从发烧里拉回来了',
    };
  }
  state.morale += 13;
  return {
    title: '把话说开',
    paragraphs: ['围着火坐了一夜，把没说的话都说了。有人承认自己怕，有人说自己早就想放弃。说完之后，反而没人提放弃。'],
    tone: 'good',
    notes: ['把心里的话说开了'],
    illust: 'campfire',
    verdict: 'success',
    headline: '队伍情绪回来了',
  };
}

/* ---------------------------- Day 4 木筏线 ---------------------------- */

function d4RaftALock(state: GameState): string | null {
  const need = Math.max(1, craftCost(state, 2));
  if (state.inventory.wood < need) return `木材不足，至少需要 ${need} 份`;
  if (state.inventory.vine < 1) return '藤蔓不足，至少需要 1 份';
  return null;
}

function d4RaftA(state: GameState): ActionOutcome {
  state.stamina -= 3;
  const woodNeed = craftCost(state, 2);
  const vineNeed = craftCost(state, 2);
  if (state.inventory.wood >= Math.max(1, woodNeed) && state.inventory.vine >= Math.max(1, vineNeed)) {
    state.inventory.wood -= woodNeed;
    state.inventory.vine -= vineNeed;
    state.raftProgress += 1;
    const notes = ['第二层铺完，木筏有厚度了'];
    if (woodNeed < 2 || vineNeed < 2) notes.push('【巧手】用旧船板替换，少砍两根');
    return {
      title: '第二层压上去',
      paragraphs: [
        '第二层横铺在第一层上，方向交叉，缝隙用碎木塞满。抬起来的时候，八个人才抬得动——其实是三个人，但你感觉像八个人。',
        '现在它已经不像一堆木头了。它像一艘船。',
      ],
      tone: 'good',
      notes,
      illust: 'raft',
      verdict: 'success',
      headline: '木筏有了厚度，接近能下水',
    };
  }
  state.stamina -= 1;
  loseMorale(state, 8);
  return {
    title: '又卡在材料上',
    paragraphs: ['第二层只铺了一半，木头就没了。半成品的筏子架在石头上，像一只没长齐翅膀的鸟。'],
    tone: 'bad',
    notes: ['进度没有推进'],
    illust: 'raft',
    verdict: 'fail',
    headline: '还是缺料，进度卡住',
  };
}

function d4RaftB(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 2;
  state.inventory.vine += 3;
  state.inventory.wood += 1;
  state.water += 2;
  const notes = ['藤条备足', '背回两壶水'];
  let verdict: Verdict = 'mixed';
  let headline = '藤条备够了，进度没动';
  if (ctx.rng.chance(0.45)) {
    state.raftProgress += 1;
    notes.push('顺手加固了接缝，进度也推进了');
    verdict = 'success';
    headline = '藤条备足，还顺手推进了进度';
  }
  return {
    title: '去砍最韧的藤',
    paragraphs: [
      '砍藤要挑拇指粗、皮发暗的那种，一扯不断，一折有响。手上磨出的泡破了，缠着布继续扯。',
      '拖回来一大捆，够把整只筏子再勒三遍。',
    ],
    tone: 'neutral',
    notes,
    illust: 'raft',
    verdict,
    headline,
  };
}

function d4RaftC(state: GameState): ActionOutcome {
  const notes = [...treatInjury(state), '把湿衣服全烤干了'];
  state.morale += 8;
  return {
    title: '今天不下水',
    paragraphs: ['停工一天。有人处理伤口，有人把浸透的衣服挂在火边烤，烤出一层白盐。'],
    tone: 'good',
    notes,
    illust: 'campfire',
    verdict: 'success',
    headline: '人缓过来了，进度没动',
  };
}

/* ---------------------------- Day 5 求救线 ---------------------------- */

function d5SignalALock(state: GameState): string | null {
  return state.signalProgress < 1 ? '装置还没立起来，没什么可修' : null;
}

function d5SignalA(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 3;
  if (ctx.rng.chance(0.6)) {
    state.flags.signalStable = true;
    state.morale += 6;
    return {
      title: '把歪掉的架子掰回来',
      paragraphs: [
        '架子歪了大概二十度，镜面还挂着，只裂了一角。三个人顶住架子，一个人把石头重新塞进底座，手指被夹出淤血。',
        '扶正之后，光斑又落回海面上。这次用木楔把四角全部塞死。',
      ],
      tone: 'good',
      notes: ['装置扶正并加固'],
      illust: 'signal',
      verdict: 'success',
      headline: '架子扶正了，也加固了',
    };
  }
  state.signalProgress = Math.max(0, state.signalProgress - 1);
  loseMorale(state, 12);
  return {
    title: '镜面碎了',
    paragraphs: [
      '架子倒下来的时候，镜面磕在岩石上，裂成三块。你跪下去一片片捡，手指被割开，血滴在碎片上。',
      '还能拼，但要重新来一次。',
    ],
    tone: 'bad',
    notes: ['进度退回去了'],
    illust: 'signal',
    verdict: 'fail',
    headline: '镜面碎了，进度倒退',
  };
}

function d5SignalB(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 3;
  const rate = scavengeRate(state, 0.5);
  if (ctx.rng.chance(rate)) {
    state.inventory.mirror += 1;
    state.inventory.wood += 1;
    state.water += 1;
    const notes = ['又摸到一块能用的镜面', '石洼里存着一汪雨水'];
    scavengeBonus(state, ctx, notes);
    return {
      title: '礁盘上还有一块',
      paragraphs: [
        '退潮之后，外侧礁盘露了出来。走过去要趟到腰深的浪里，脚底全是滑的藤壶。',
        '在礁盘背面，半埋在沙里的车窗玻璃还完整。撬出来的时候，所有人都松了一口气。',
      ],
      tone: 'good',
      notes,
      illust: 'crate',
      verdict: 'success',
      headline: '备用镜面到手',
    };
  }
  state.hp -= 1;
  return {
    title: '浪把人拍回来了',
    paragraphs: ['走到一半，一道浪从侧面推过来，人直接被拍到礁石上。膝盖立刻肿了，只能退回岸边。'],
    tone: 'bad',
    notes: ['被浪推倒，膝盖磕在礁石上'],
    illust: 'storm',
    verdict: 'fail',
    headline: '被浪打回来，膝盖伤了',
  };
}

function d5SignalC(state: GameState): ActionOutcome {
  state.morale += 16;
  return {
    title: '按住队伍',
    paragraphs: [
      '有人已经两天没主动说话了。你把人叫到火边，把话说得很直：我们没有第二条路，要么一起把这件事做完，要么一起烂在这里。',
      '沉默了很久，有人先点头。',
    ],
    tone: 'good',
    notes: ['把两个人拉回同一条线上'],
    illust: 'campfire',
    verdict: 'success',
    headline: '队伍重新拧在一起',
  };
}

/* ---------------------------- Day 5 木筏线 ---------------------------- */

function d5RaftALock(state: GameState): string | null {
  return state.raftProgress < 1 ? '还没开始造，谈不上抢救' : null;
}

function d5RaftA(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 3;
  if (ctx.rng.chance(0.6)) {
    const notes = ['把筏子抢回高处'];
    if (ctx.rng.chance(0.5)) {
      state.raftProgress = Math.max(0, state.raftProgress - 1);
      notes.push('一层木头被浪卷走');
      return {
        title: '抢回来了，代价不小',
        paragraphs: [
          '凌晨的浪把筏子掀翻，半只陷进沙里。三个人顶着浪去拖，绳结全松了，一层木头已经被卷出去老远。',
          '拖回来之后，得重新铺那一层。',
        ],
        tone: 'bad',
        notes,
        illust: 'raft',
        verdict: 'mixed',
        headline: '筏子抢回来了，但掉了一层',
      };
    }
    state.morale += 4;
    return {
      title: '抢回来了，一根没少',
      paragraphs: [
        '浪来的时候藤还没松。三个人死死压住筏头，等水退下去再一寸寸拖回高处。',
        '检查了三遍，一根木头都没丢。',
      ],
      tone: 'good',
      notes,
      illust: 'raft',
      verdict: 'success',
      headline: '筏子保住了，完好无损',
    };
  }
  state.raftProgress = Math.max(0, state.raftProgress - 1);
  loseMorale(state, 12);
  return {
    title: '眼睁睁看着它散架',
    paragraphs: ['浪一层层打上来，藤被拉断的声音很脆。等天亮了，筏子散成一堆木头，摊在沙滩上，像一件被拆开的旧家具。'],
    tone: 'bad',
    notes: ['进度倒退'],
    illust: 'raft',
    verdict: 'fail',
    headline: '筏子散架了，进度倒退',
  };
}

function d5RaftBLock(state: GameState): string | null {
  if (state.inventory.wood < 2) return '木材不足，至少需要 2 份';
  if (state.inventory.vine < 2) return '藤蔓不足，至少需要 2 份';
  return null;
}

function d5RaftB(state: GameState): ActionOutcome {
  state.stamina -= 3;
  const woodNeed = craftCost(state, 2);
  const vineNeed = craftCost(state, 2);
  if (state.inventory.wood >= Math.max(1, woodNeed) && state.inventory.vine >= Math.max(1, vineNeed)) {
    state.inventory.wood -= woodNeed;
    state.inventory.vine -= vineNeed;
    state.raftProgress += 1;
    state.water += 1;
    const notes = ['第三层铺完，第一次推下水没散', '顺路背回一壶水'];
    if (woodNeed < 2 || vineNeed < 2) notes.push('【巧手】拿旧船板替了两根主木');
    return {
      title: '最后一层铺完，推下水试了试',
      paragraphs: [
        '第三层铺完，用撬棍把它推下浅滩。两个人爬上去，用长木当桨。它沉了三分之一，但没散。',
        '划出去二十米再划回来，上岸时三个人都在笑，笑得有点难看，但是真的在笑。',
      ],
      tone: 'good',
      notes,
      illust: 'raft',
      verdict: 'success',
      headline: '木筏能浮了，也不再往里漏水',
    };
  }
  state.stamina -= 1;
  loseMorale(state, 9);
  return {
    title: '还差一层，浪却起来了',
    paragraphs: ['铺到一半，木头又不够。半成品架在石头上，浪一打就晃，只能先拖回高处。'],
    tone: 'bad',
    notes: ['进度没有推进'],
    illust: 'raft',
    verdict: 'fail',
    headline: '还差一层，今天没铺完',
  };
}

function d5RaftC(state: GameState): ActionOutcome {
  state.morale += 16;
  return {
    title: '按住队伍',
    paragraphs: [
      '有人把工具扔在沙上，说不干了。你没有骂，只是坐着，等他把话说完。',
      '最后他自己把工具捡了起来。',
    ],
    tone: 'good',
    notes: ['把话说开，队伍稳住了'],
    illust: 'campfire',
    verdict: 'success',
    headline: '队伍重新拧在一起',
  };
}

/* ---------------------------- Day 6 求救线 ---------------------------- */

function d6SignalALock(state: GameState): string | null {
  if (state.signalProgress >= 1 || state.inventory.mirror >= 1) return null;
  return '既没立过装置，也没有镜面，今天补不出来';
}

function d6SignalA(state: GameState): ActionOutcome {
  state.stamina -= 3;
  if (state.signalProgress >= SCORE.signalReady) {
    state.flags.signalStable = true;
    state.morale += 8;
    return {
      title: '把每一处都钉死',
      paragraphs: [
        '最后一天，把整个架子拆开重装一遍。每根木头用石头压死，每个接缝塞进木楔，镜面用布条裹住边缘再卡进槽里。',
        '做完之后站在下面摇了摇，纹丝不动。',
      ],
      tone: 'good',
      notes: ['装置加固到极限：风暴里也能撑住'],
      illust: 'signal',
      verdict: 'success',
      headline: '装置钉死了，风撼不动',
    };
  }
  if (state.signalProgress === 1) {
    state.signalProgress += 1;
    state.flags.signalStable = true;
    state.hp -= 1;
    loseMorale(state, 8);
    return {
      title: '一天之内把缺的全补上',
      paragraphs: [
        '缺的那块镜面重新磨边卡进槽，架子拆开重装，每根木头用石头压死，每个接缝塞木楔。从天亮干到天黑，中间没有人吃东西。',
        '天黑之前它终于站直了。有人直接坐在地上，手一直在抖。',
      ],
      tone: 'neutral',
      notes: ['装置补完并加固', '代价：生命 -1，所有人脱力'],
      illust: 'signal',
      verdict: 'mixed',
      headline: '最后一天把装置补齐了，人快垮了',
    };
  }
  if (state.inventory.mirror >= 1) {
    state.inventory.mirror -= 1;
    state.signalProgress = SCORE.signalReady;
    state.flags.signalStable = true;
    state.hp -= 2;
    loseMorale(state, 12);
    return {
      title: '一天之内把整套立起来',
      paragraphs: [
        '镜面一直躺在包里，到最后一个白天才被拿出来。从砍架到装镜面，所有工序压进十几个小时。',
        '天黑之前，它真的站起来了，两块镜面都上了架，底座用石头压死。代价是所有人都脱了形。',
      ],
      tone: 'neutral',
      notes: ['装置一天之内补齐并加固', '代价：生命 -2，士气重挫'],
      illust: 'signal',
      verdict: 'mixed',
      headline: '一天之内把整套立了起来，人快垮了',
    };
  }
  state.morale -= 6;
  return {
    title: '什么都补不出来',
    paragraphs: ['没有镜面，也没有现成的架子。这一天只能在风里干坐着，看着云一层层压下来。'],
    tone: 'bad',
    notes: ['装置做不出来'],
    illust: 'signal',
    verdict: 'fail',
    headline: '什么都补不出来',
  };
}

function d6SignalB(state: GameState, ctx: ActionCtx): ActionOutcome {
  state.stamina -= 2;
  state.food += 2;
  state.water += 3;
  const notes = ['把能装的都装满了'];
  const paragraphs = ['风暴要来，最后一天全用来囤东西。储水器灌到溢出来，能吃的一律塞进防水袋。'];
  const evt = ctx.drawCommon(0.4);
  if (evt) {
    paragraphs.push(evt.text);
    notes.push(...(evt.notes ?? []));
  }
  scavengeBonus(state, ctx, notes);
  return {
    title: '能装多少装多少',
    paragraphs,
    tone: 'neutral',
    notes,
    illust: evt?.illust ?? 'crate',
    verdict: evt && !evt.good ? 'mixed' : 'success',
    headline: '物资堆到顶了',
  };
}

function d6SignalC(state: GameState): ActionOutcome {
  state.morale += 10;
  const notes = [...treatInjury(state)];
  if (stateHasAbility(state, 'dawn')) {
    notes.push('【报晓】风势今晚会短暂转小，明天有一段窗口');
  }
  return {
    title: '守最后一夜',
    paragraphs: [
      '没有人睡得着。你们轮流守在装置下面，火不敢灭，话也不多。',
      '天快亮的时候，风忽然停了。整座岛安静得可怕。',
    ],
    tone: 'good',
    notes,
    illust: 'campfire',
    verdict: 'success',
    headline: '守到天亮，风停了一瞬',
  };
}

/* ---------------------------- Day 6 木筏线 ---------------------------- */

function d6RaftALock(state: GameState): string | null {
  return state.raftProgress < SCORE.raftFull ? '还差一层，现在推下去只会散' : null;
}

function d6RaftBLock(state: GameState): string | null {
  return state.raftProgress < SCORE.raftReady ? '筏子还没成型，加固也没意义' : null;
}

function d6RaftA(state: GameState): ActionOutcome {
  state.stamina -= 2;
  return {
    title: '推它下水',
    paragraphs: [
      '今天出海。所有人把剩下的东西搬上筏子，绳结最后检查一遍，然后一起把它推进浪里。',
      '筏子沉了三分之一，但没有散。你们爬上去，用长木撑离沙滩。',
    ],
    tone: 'good',
    notes: ['赶在风暴登陆前离岛'],
    ending: 'raft_escape',
    illust: 'raft',
    verdict: 'success',
    headline: '在风暴前离岛',
  };
}

function d6RaftB(state: GameState): ActionOutcome {
  state.stamina -= 2;
  state.flags.raftReinforced = true;
  state.flags.highRiskSail = true;
  state.water += 1;
  state.morale -= 6;
  return {
    title: '再赌一夜',
    paragraphs: [
      '所有藤条重新勒一遍，缝隙灌进熬稠的树脂，四角加绑浮木。做完这些，天已经黑了。',
      '明天风暴正面登陆。要在这时候下水，等于自己走进浪里——但筏子现在是这七天里最结实的样子。',
    ],
    tone: 'neutral',
    notes: ['木筏加固完成，但要在风暴里下水'],
    illust: 'raft',
    verdict: 'mixed',
    headline: '筏子加固了，明天正撞风暴',
  };
}

function d6RaftC(state: GameState): ActionOutcome {
  state.stamina -= 2;
  state.route = 'signal';
  if (state.inventory.mirror < 1) state.inventory.mirror += 1;
  state.signalProgress = Math.max(1, state.signalProgress);
  state.flags.signalStable = false;
  loseMorale(state, 14);
  return {
    title: '最后一刻改主意',
    paragraphs: [
      '你算了一遍浪高，决定放弃出海，转去高地架信号。这个决定说出口的时候，没有人应声。',
      '装置是当天下午草草立起来的，架子是斜的，镜面只用一块。所有人都知道：来不及加固了。',
    ],
    tone: 'bad',
    notes: ['临时改走求救线', '装置没有加固，明天全看运气'],
    illust: 'signal',
    verdict: 'mixed',
    headline: '临时改线，装置立得歪歪扭扭',
  };
}

/* -------------------------------- 行动表 -------------------------------- */

const DAY_ACTIONS: Record<number, ActionDef[]> = {
  1: [
    { id: 'd1-a', title: '钻进林子找吃的和柴', subtitle: '离沙滩最近的补给', costText: '体力 -2', staminaCost: 2, illust: 'forest', resolve: d1a },
    { id: 'd1-b', title: '去水潭取水', subtitle: '没煮过的水，喝了会闹肚子', costText: '体力 -1', staminaCost: 1, illust: 'pool', resolve: d1b },
    { id: 'd1-c', title: '搭一间能挡风的棚屋', subtitle: '需要 1 份木材', costText: '体力 -3，木材 -1', staminaCost: 3, illust: 'shelter', resolve: d1c, lock: d1cLock },
  ],
  2: [
    { id: 'd2-a', title: '深入雨林，拖回硬木和藤', subtitle: '越往里越危险，收成也越好', costText: '体力 -3', staminaCost: 3, illust: 'forest', resolve: d2a },
    { id: 'd2-b', title: '趁退潮搜刮礁盘', subtitle: '镜面是求救的唯一希望', costText: '体力 -2', staminaCost: 2, illust: 'crate', resolve: d2b },
    { id: 'd2-c', title: '留在营地吃饭、处理伤口', subtitle: '消耗 1 份食物', costText: '食物 -1', staminaCost: 0, illust: 'campfire', resolve: d2c, lock: d2cLock },
  ],
};

const ROUTE_ACTIONS: Record<Exclude<Route, null>, Record<number, ActionDef[]>> = {
  signal: {
    3: [
      { id: 'd3-signal-a', title: '登崖架起第一块反光面', subtitle: '需要 1 块镜面', costText: '体力 -2', staminaCost: 2, illust: 'signal', resolve: d3SignalA, lock: d3SignalALock },
      { id: 'd3-signal-b', title: '先囤够水、食物和柴', subtitle: '修装置的人也得吃饭', costText: '体力 -2', staminaCost: 2, illust: 'forest', resolve: d3SignalB },
      { id: 'd3-signal-c', title: '把营地围栏补齐', subtitle: '需要 2 份木材', costText: '体力 -1，木材 -2', staminaCost: 1, illust: 'shelter', resolve: d3SignalC, lock: d3SignalCLock },
    ],
    4: [
      { id: 'd4-signal-a', title: '接上第二块反光面', subtitle: '需要 1 块镜面', costText: '体力 -2', staminaCost: 2, illust: 'signal', resolve: d4SignalA, lock: d4SignalALock },
      { id: 'd4-signal-b', title: '搬石头上高地压底座', subtitle: '决定装置扛不扛得住风', costText: '体力 -3', staminaCost: 3, illust: 'signal', resolve: d4SignalB },
      { id: 'd4-signal-c', title: '停下来，先救人', subtitle: '有伤有烧的时候最该选这个', costText: '无消耗', staminaCost: 0, illust: 'campfire', resolve: d4SignalC },
    ],
    5: [
      { id: 'd5-signal-a', title: '抢修被吹歪的架子', subtitle: '失败会掉一格进度', costText: '体力 -3', staminaCost: 3, illust: 'signal', resolve: d5SignalA, lock: d5SignalALock },
      { id: 'd5-signal-b', title: '趟浪去外侧礁盘找备用镜面', subtitle: '危险，但装置不能没有备份', costText: '体力 -3', staminaCost: 3, illust: 'crate', resolve: d5SignalB },
      { id: 'd5-signal-c', title: '把散了的人心按回去', subtitle: '士气会决定明天还有几个人', costText: '无消耗', staminaCost: 0, illust: 'campfire', resolve: d5SignalC },
    ],
    6: [
      { id: 'd6-signal-a', title: '把装置补完，每一处钉死', subtitle: '装置立起来过才做得动', costText: '体力 -3', staminaCost: 3, illust: 'signal', resolve: d6SignalA, lock: d6SignalALock },
      { id: 'd6-signal-b', title: '最后一天疯狂囤物资', subtitle: '风暴里出不了门', costText: '体力 -2', staminaCost: 2, illust: 'crate', resolve: d6SignalB },
      { id: 'd6-signal-c', title: '守着装置过最后一夜', subtitle: '顺手处理伤口、稳住情绪', costText: '无消耗', staminaCost: 0, illust: 'campfire', resolve: d6SignalC },
    ],
  },
  raft: {
    3: [
      { id: 'd3-raft-a', title: '扎木筏，铺完第一层', subtitle: '需要 2 木材 + 1 藤蔓', costText: '体力 -3', staminaCost: 3, illust: 'raft', resolve: d3RaftA, lock: d3RaftALock },
      { id: 'd3-raft-b', title: '进林子砍树、扯藤', subtitle: '把所有力气换成材料', costText: '体力 -2', staminaCost: 2, illust: 'forest', resolve: d3RaftB },
      { id: 'd3-raft-c', title: '停工一天，养伤', subtitle: '进度会停，但人不能垮', costText: '无消耗', staminaCost: 0, illust: 'campfire', resolve: d3RaftC },
    ],
    4: [
      { id: 'd4-raft-a', title: '铺第二层，做出厚度', subtitle: '需要 2 木材 + 2 藤蔓', costText: '体力 -3', staminaCost: 3, illust: 'raft', resolve: d4RaftA, lock: d4RaftALock },
      { id: 'd4-raft-b', title: '去砍最韧的藤', subtitle: '藤是木筏的命', costText: '体力 -2', staminaCost: 2, illust: 'forest', resolve: d4RaftB },
      { id: 'd4-raft-c', title: '停一天，把伤处理好', subtitle: '带伤下水等于送命', costText: '无消耗', staminaCost: 0, illust: 'campfire', resolve: d4RaftC },
    ],
    5: [
      { id: 'd5-raft-a', title: '浪把筏子掀了，去抢', subtitle: '失败会掉一层进度', costText: '体力 -3', staminaCost: 3, illust: 'raft', resolve: d5RaftA, lock: d5RaftALock },
      { id: 'd5-raft-b', title: '铺最后一层，推下水试航', subtitle: '需要 2 木材 + 2 藤蔓', costText: '体力 -3', staminaCost: 3, illust: 'raft', resolve: d5RaftB, lock: d5RaftBLock },
      { id: 'd5-raft-c', title: '把散了的人心按回去', subtitle: '士气会决定明天还有几个人', costText: '无消耗', staminaCost: 0, illust: 'campfire', resolve: d5RaftC },
    ],
    6: [
      { id: 'd6-raft-a', title: '今天就走，推筏下水', subtitle: '需要三层全铺完', costText: '体力 -2', staminaCost: 2, illust: 'raft', resolve: d6RaftA, lock: d6RaftALock },
      { id: 'd6-raft-b', title: '再赌一夜，加固到极限', subtitle: '需要木筏已成型', costText: '体力 -2', staminaCost: 2, illust: 'raft', resolve: d6RaftB, lock: d6RaftBLock },
      { id: 'd6-raft-c', title: '放弃出海，临时改架信号', subtitle: '高风险：装置来不及加固', costText: '体力 -2', staminaCost: 2, illust: 'signal', resolve: d6RaftC },
    ],
  },
};

export function getDayActions(state: GameState): ActionDef[] {
  if (state.day >= 7 || state.phase !== 'day') return [];
  if (state.day === 3 && state.route === null) return [];
  if (state.day <= 2) return DAY_ACTIONS[state.day] ?? [];
  if (state.route === null) return [];
  return ROUTE_ACTIONS[state.route][state.day] ?? [];
}

export function getActionById(state: GameState, actionId: string): ActionDef | null {
  return getDayActions(state).find((action) => action.id === actionId) ?? null;
}

/* -------------------------------- 路线选择 -------------------------------- */

export interface RouteChoice {
  route: Exclude<Route, null>;
  title: string;
  subtitle: string;
  illust: string;
  text: string;
}

/** 路线文案会带队员名字，所以按当前队伍现拼 */
export function routeChoices(state: GameState): RouteChoice[] {
  const a = state.members[0] ? memberName(state.members[0]) : '队员';
  const b = state.members[1] ? memberName(state.members[1]) : '另一个队员';
  return [
    {
      route: 'signal',
      title: '爬上高地，发出求救信号',
      subtitle: '赌有船经过',
      illust: 'signal',
      text:
        '你决定把重心放在求救上：爬上高地，用反光的东西朝海面喊话，等一艘恰好经过的船。\n\n' +
        `${a} 赞成，觉得这是唯一不用拿命去赌的办法；${b} 担心风一起，架子撑不住。`,
    },
    {
      route: 'raft',
      title: '砍树扎筏，自己划出去',
      subtitle: '赌自己能撑到航线',
      illust: 'raft',
      text:
        '你决定自己造筏子走：砍树、扯藤、捆扎，把命交给自己的手。\n\n' +
        `${a} 眼睛亮了一下，这正是他擅长的活；${b} 没说话，只是看了一眼外面的浪。`,
    },
  ];
}

/** 兼容旧调用：默认队伍下的两份路线文案 */
export const ROUTE_CHOICES: RouteChoice[] = routeChoices({
  members: ['naifen', 'nacha'],
} as unknown as GameState);

export { stateHasAbility };
