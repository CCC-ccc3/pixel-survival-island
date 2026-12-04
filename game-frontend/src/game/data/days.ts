/**
 * 每日文本与行动表。
 * 数值、概率与文案全部来自剧本，改动前请同步 spec.md 第 5 节。
 */

import type { GameState, Tone, EndingId, Route } from '../state';
import { inflictInjury, treatInjury } from '../state';
import type { Rng } from '../rng';
import { COMMON_EVENTS, type EventResult } from './events';

export interface ActionOutcome {
  title: string;
  paragraphs: string[];
  tone: Tone;
  notes?: string[];
  ending?: EndingId;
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

export const DAY_META: Record<number, DayMeta> = {
  1: {
    day: 1,
    title: 'Day 1 · 漂流登岛',
    subtitle: '摸索环境',
    intro:
      '冰冷咸涩的海浪狠狠拍在礁石上，你们三个被海流冲到这座陌生孤岛的沙滩上。出海乘坐的小船已经碎成木片，大部分行李都被卷进深海，只剩下零星一点物资留在身边。\n\n远方海平面堆积着厚重乌黑的云层，一场猛烈的风暴正在靠近，没有人知道风暴会在哪一天彻底席卷这里。奶粉四处张望，指着后方的密林说里面应该能找到果子和木材；奶察蹲在不远处一处水潭边，眉头紧锁，提醒潭里的水浑浊不清，直接喝会有风险，他身上只找到了两卷不多的绷带。\n\n沙滩上只有零星海草和碎木头，风带着海水的咸味吹过来。奶粉搓了搓手，提议进林子碰碰运气；奶察盯着那片水潭，担心水源是接下来最大的难题。今天你们得先想办法安顿下来。',
  },
  2: {
    day: 2,
    title: 'Day 2 · 逐步熟悉',
    subtitle: '寻找出路线索',
    intro:
      '第二天的阳光短暂刺破云层，暂时驱散了乌云。奶粉一边打磨捡来的木枝，一边跟你商量，如果想要自己离开这座岛，需要大量木材和坚韧藤蔓来扎木筏。奶察爬到沙滩高处眺望，发现高地位置很适合放置反光的东西发送求救信号，但是现在缺少镜面一样可以反光的材料。\n\n两条逃生的道路，慢慢在你们面前显现出来。',
  },
  3: {
    day: 3,
    title: 'Day 3 · 风起',
    subtitle: '确定逃生主线',
    intro:
      '海风明显变得狂躁，空气潮湿闷热，乌云压得更低。奶粉和奶察都看着你，现在必须定下接下来所有人努力的方向。\n\n两条路线只能选其一，选定之后后续白天选项、剧情文本区分开。',
  },
  4: {
    day: 4,
    title: 'Day 4 · 风暴前夕',
    subtitle: '最后的缓冲',
    intro: '雷声断断续续从远方传过来，空气闷得让人喘不过气，风暴已经很近了。',
    routeIntro: {
      signal:
        '求救反光装置已经架设在高地。但是狂风越来越强，大风很有可能吹歪、打碎镜面碎片。你们必须守住这个唯一向外传递消息的机会。',
      raft: '木筏框架已经接近完工，但是海面风浪一天比一天凶险。越早出发，存活的概率越高；如果硬拖到第五天风暴登陆，海浪会直接撕碎还没完工的木筏。',
    },
  },
  5: {
    day: 5,
    title: 'Day 5 · 风暴降临',
    subtitle: '终局判定',
    intro:
      '狂风呼啸，暴雨倾盆，乌云完全遮住天空，预想中的风暴准时席卷整座海岛！巨浪不停拍打沙滩，雨林里树枝被大风折断。所有计划，到了兑现结果的时候。',
  },
};

export const ROUTE_LABEL: Record<Exclude<Route, null>, string> = {
  signal: '求救信号线',
  raft: '自制木筏线',
};

/* -------------------------------- Day 1 -------------------------------- */

const D1_A: ActionDef = {
  id: 'd1-a',
  title: '前往树林搜寻野果与木材',
  subtitle: '奶粉提议进林子碰运气',
  costText: '体力 -2',
  staminaCost: 2,
  resolve(state, ctx) {
    state.stamina -= 2;
    const success = !ctx.exhausted && ctx.rng.chance(0.7);
    if (success) {
      state.food += 3;
      state.inventory.wood += 2;
      const evt = ctx.drawCommon(0.55);
      return {
        title: '树林里的收获',
        tone: 'good',
        paragraphs: [
          '奶粉钻进树林里翻找，顺利摘到不少可以吃的野果，还扛回来几根结实的枯木。奶察在一旁警戒，忽然压低声音拽住你的袖子 —— 草丛里面好像有东西在动！',
          ...(evt ? [evt.text] : []),
        ],
        notes: evt?.notes,
      };
    }
    state.stamina -= 1;
    const notes = ['小腿被尖锐石块划开一道口子'];
    notes.push(...inflictInjury(state));
    return {
      title: '空手而归',
      tone: 'bad',
      paragraphs: [
        ctx.exhausted
          ? '昨晚几乎没合眼，今天队伍连走路的力气都不齐。树林里比想象中更难走，兜兜转转半天什么能吃的果子都没找到。返程的时候你踩在松动的碎石上，小腿被尖锐石块划开一道口子。'
          : '树林里面比想象中难走，灌木勾住衣服，兜兜转转半天什么能吃的果子都没找到。返程的时候你踩在松动的碎石上，小腿被尖锐石块划开一道口子，一阵刺痛传来。',
      ],
      notes,
    };
  },
};

const D1_B: ActionDef = {
  id: 'd1-b',
  title: '前往水潭处理水源',
  subtitle: '奶察负责过滤泥沙',
  costText: '体力 -1',
  staminaCost: 1,
  resolve(state, ctx) {
    state.stamina -= 1;
    if (!ctx.exhausted && ctx.rng.chance(0.8)) {
      state.water += 3;
      state.flags.diarrhea = true;
      return {
        title: '装满了水',
        tone: 'neutral',
        paragraphs: [
          '奶察带着你们来到水潭边，小心翼翼过滤掉水里的泥沙，收集到了一部分水。他严肃提醒大家，没有煮沸杀菌，水里依然藏着隐患，今晚休息的时候，有可能会拉肚子消耗体力。',
        ],
        notes: ['获得 3 份淡水', '水质未消毒，今夜可能腹泻'],
      };
    }
    state.water += 1;
    return {
      title: '水潭被搅浑',
      tone: 'bad',
      paragraphs: [
        '刚好赶上一阵风浪，浑浊的泥水直接灌进水潭，水面一片浑浊，根本没办法收集可用淡水，只能空手返回沙滩营地。奶察把空容器轻轻放下，什么也没说。',
        '临走前他还是在石缝的积水里撇出小半壶，勉强够一顿——但离撑过今晚还差得远。',
      ],
      notes: ['仅收集到 1 份淡水（成功率失败时的保底）'],
    };
  },
};

const D1_C: ActionDef = {
  id: 'd1-c',
  title: '留在沙滩搭建临时庇护棚',
  subtitle: '需要 1 份木材',
  costText: '体力 -3，木材 -1',
  staminaCost: 3,
  lock: (state) => (state.inventory.wood < 1 ? '木材不足，至少需要 1 份木材' : null),
  resolve(state) {
    state.stamina -= 3;
    state.inventory.wood -= 1;
    state.shelter = true;
    state.morale += 5;
    return {
      title: '棚屋搭好了',
      tone: 'good',
      paragraphs: [
        '奶粉主动揽下搭建的活，手脚麻利地把木头架起来，盖上厚实宽大的棕榈叶子。简易棚屋搭好了，至少夜里下雨、野兽靠近的时候，大家会安全很多。奶察看着棚屋，紧绷的神情稍微放松了一点。',
      ],
      notes: ['获得庇护棚：夜间野兽袭击无效'],
    };
  },
};

/* -------------------------------- Day 2 -------------------------------- */

const D2_A: ActionDef = {
  id: 'd2-a',
  title: '深入雨林，寻找藤蔓与可食用植物',
  subtitle: '雨林更深处，可能遇到漂流箱',
  costText: '体力 -3',
  staminaCost: 3,
  resolve(state, ctx) {
    state.stamina -= 3;
    if (!ctx.exhausted && ctx.rng.chance(0.65)) {
      state.inventory.wood += 2;
      state.inventory.vine += 2;
      state.food += 2;
      const box = COMMON_EVENTS.drift_box.run(state, ctx.rng);
      return {
        title: '雨林深处的发现',
        tone: 'good',
        paragraphs: [
          '你们往雨林更深处走，奶粉找到了很多韧性很强的藤蔓，还发现一丛可以食用的浆果。奶察在旁边的海岸淤泥里，看见了一个被冲上岸的废弃漂流箱！',
          box.text,
        ],
        notes: box.notes,
      };
    }
    state.stamina -= 2;
    state.morale -= 5;
    return {
      title: '在雨林里迷路',
      tone: 'bad',
      paragraphs: [
        '雨林里面树木长得太密，路标很快消失，你们在林子里面迷路折腾很久，好不容易才走回沙滩。来回赶路消耗巨大，所有人的心情都变得烦躁。',
      ],
      notes: ['额外消耗体力并打击士气'],
    };
  },
};

const D2_B: ActionDef = {
  id: 'd2-b',
  title: '在沙滩搜集海洋垃圾',
  subtitle: '玻璃碎片是发送信号的关键材料',
  costText: '体力 -2',
  staminaCost: 2,
  resolve(state, ctx) {
    state.stamina -= 2;
    if (!ctx.exhausted && ctx.rng.chance(0.6)) {
      const gotMirror = state.inventory.mirror < 1;
      if (gotMirror) state.inventory.mirror += 1;
      state.food += 1;
      return {
        title: '潮水退去之后',
        tone: 'good',
        paragraphs: [
          gotMirror
            ? '你们沿着海岸线慢慢走，在潮水退去的滩涂上翻找海上漂来的杂物。奶察忽然停住，从礁石缝里抠出一块边缘锋利的镜面碎片，对着太阳一试，反光刺得人睁不开眼。礁石缝里还塞着几只可以充饥的贝壳。'
            : '你们沿着海岸线慢慢走，在潮水退去的滩涂上翻找海上漂来的杂物。镜面材料已经够用，这次只捡到一些贝壳和能吃的海草。',
        ],
        notes: gotMirror ? ['获得镜面碎片：求救装置必需材料'] : ['镜面碎片已足够，改为补充食物'],
      };
    }
    state.morale -= 3;
    return {
      title: '全是没用的破烂',
      tone: 'bad',
      paragraphs: [
        '翻了很久，捡到的全是没法用的破塑料、烂绳子，一点有用的东西都没有。奶粉把手里那截绳子扔回沙滩上，谁都没有说话。',
      ],
    };
  },
};

const D2_C: ActionDef = {
  id: 'd2-c',
  title: '留在营地整理物资、包扎伤口、安抚同伴',
  subtitle: '消耗 1 份食物',
  costText: '食物 -1',
  staminaCost: 0,
  lock: (state) => (state.food < 1 ? '食物不足，无法在营地休整' : null),
  resolve(state) {
    state.food -= 1;
    state.morale += 15;
    const notes = ['全员士气明显回升', ...treatInjury(state)];
    return {
      title: '营地休整',
      tone: 'good',
      paragraphs: [
        '今天不外出冒险，留在营地休整。奶察帮受伤的人仔细换药包扎，奶粉帮忙清点全部物资。你陪着两个人好好说话，安抚他们紧绷的情绪，两个人心里安定不少。',
      ],
      notes,
    };
  },
};

/* ---------------------------- Day 3 求救线 ---------------------------- */

const D3_SIGNAL_A: ActionDef = {
  id: 'd3-signal-a',
  title: '登上高地，架设反光求救装置',
  subtitle: '需要持有镜面碎片',
  costText: '体力 -2',
  staminaCost: 2,
  resolve(state) {
    state.stamina -= 2;
    if (state.inventory.mirror >= 1) {
      state.signalProgress += 1;
      state.morale += 10;
      return {
        title: '反光装置架设成功',
        tone: 'good',
        paragraphs: [
          '你们一起爬到高地，奶察小心固定好反光碎片。阳光照上去，明亮的反光可以传到很远的海面。求救信号装置架设成功！奶粉看着反光的光点，燃起了希望。',
        ],
        notes: ['信号进度 +1'],
      };
    }
    state.stamina -= 1;
    state.morale -= 10;
    return {
      title: '没有能反光的材料',
      tone: 'bad',
      paragraphs: [
        '你们跑到高地，才发现还没有能反光的材料，白白消耗体力爬上爬下。两个人都有点失望，气氛沉闷下来。',
      ],
      notes: ['没有镜面碎片，装置无法架设'],
    };
  },
};

const D3_SIGNAL_B: ActionDef = {
  id: 'd3-signal-b',
  title: '外出搜集食物、淡水，囤积物资',
  subtitle: '为即将到来的风暴做准备',
  costText: '体力 -2',
  staminaCost: 2,
  resolve(state, ctx) {
    state.stamina -= 2;
    state.food += 2;
    state.water += 2;
    const evt = ctx.drawCommon(0.6);
    return {
      title: '囤积物资',
      tone: 'neutral',
      paragraphs: [
        '今天目标是储备更多生存物资，为即将到来的恶劣风暴做准备，你们分头去寻找水源和食物。',
        ...(evt ? [evt.text] : []),
      ],
      notes: evt?.notes,
    };
  },
};

const D3_SIGNAL_C: ActionDef = {
  id: 'd3-signal-c',
  title: '加固营地防御',
  subtitle: '需要 2 份木材',
  costText: '体力 -1，木材 -2',
  staminaCost: 1,
  lock: (state) => (state.inventory.wood < 2 ? '木材不足，至少需要 2 份木材' : null),
  resolve(state) {
    state.stamina -= 1;
    state.inventory.wood -= 2;
    state.shelter = true;
    state.morale += 5;
    return {
      title: '营地加固完成',
      tone: 'good',
      paragraphs: [
        '奶粉带着你们收集粗壮树枝，把庇护棚四周加固，增加围栏，野兽靠近营地的风险再次降低。奶察试着推了推新做的围栏，点了点头。',
      ],
      notes: ['营地防御提升：夜间野兽袭击无效'],
    };
  },
};

/* ---------------------------- Day 3 木筏线 ---------------------------- */

const D3_RAFT_A: ActionDef = {
  id: 'd3-raft-a',
  title: '集中材料加工木筏',
  subtitle: '需要 2 份木材 + 2 份藤蔓',
  costText: '体力 -3',
  staminaCost: 3,
  resolve(state) {
    state.stamina -= 3;
    if (state.inventory.wood >= 2 && state.inventory.vine >= 2) {
      state.inventory.wood -= 2;
      state.inventory.vine -= 2;
      state.raftProgress += 1;
      return {
        title: '木筏框架成型',
        tone: 'good',
        paragraphs: [
          '奶粉熟练捆绑木材和藤蔓，木筏的框架一点点成型。木筏建造进度往前推进一大截。奶察蹲在旁边反复检查每一个绳结，虽然还是担心，但没再说丧气话。',
        ],
        notes: ['木筏进度 +1'],
      };
    }
    state.stamina -= 1;
    state.morale -= 8;
    return {
      title: '材料还差很多',
      tone: 'bad',
      paragraphs: [
        '材料还差很多，奶粉忙活半天，木筏几乎没有进展。他垂下手，有点沮丧，觉得计划太难实现。',
      ],
      notes: ['进度不变，士气下降'],
    };
  },
};

const D3_RAFT_B: ActionDef = {
  id: 'd3-raft-b',
  title: '外出继续收集建造材料',
  subtitle: '木材与藤蔓',
  costText: '体力 -2',
  staminaCost: 2,
  resolve(state, ctx) {
    state.stamina -= 2;
    state.inventory.wood += 2;
    state.inventory.vine += 1;
    // 剧本：进雨林找材料时"有可能顺带找到食物、水源"
    const foundWater = ctx.rng.chance(0.5);
    if (foundWater) {
      state.water += 1;
    } else {
      state.food += 1;
    }
    const evt = ctx.drawCommon(0.5);
    return {
      title: '又扛回一批材料',
      tone: 'neutral',
      paragraphs: [
        '你们再次进入雨林，专门寻找适合做木筏的材料。奶粉扛着两根粗木走在前面，奶察在后面拖着一大捆藤蔓，脚步沉重但没人抱怨。',
        foundWater
          ? '回程时奶察绕到水潭边，顺手灌满了一壶过滤过的水。'
          : '半路上奶粉发现一丛能吃的野果，几个人边走边分着吃了。',
        ...(evt ? [evt.text] : []),
      ],
      notes: [foundWater ? '顺带补充淡水 +1' : '顺带补充食物 +1', ...(evt?.notes ?? [])],
    };
  },
};

const D3_RAFT_C: ActionDef = {
  id: 'd3-raft-c',
  title: '休整同伴，处理伤势、安抚情绪',
  subtitle: '暂停建造，稳住队伍',
  costText: '无消耗',
  staminaCost: 0,
  resolve(state) {
    state.morale += 8;
    const notes = ['士气回升', ...treatInjury(state)];
    return {
      title: '原地休整',
      tone: 'good',
      paragraphs: [
        '暂停建造，原地休息，奶察负责处理伤口，你安抚情绪紧张的奶察，稳住队伍士气。奶粉靠着木筏框架打了个盹，醒来时精神好了不少。',
      ],
      notes,
    };
  },
};

/* ---------------------------- Day 4 求救线 ---------------------------- */

const D4_SIGNAL_A: ActionDef = {
  id: 'd4-signal-a',
  title: '守在信号点，维护装置，加固固定',
  subtitle: '决定 Day5 装置能否扛住风暴',
  costText: '体力 -1',
  staminaCost: 1,
  lock: (state) => (state.signalProgress < 1 ? '装置还没架设起来，无事可守' : null),
  resolve(state) {
    state.stamina -= 1;
    state.flags.signalStable = true;
    state.morale += 5;
    return {
      title: '装置被牢牢固定',
      tone: 'good',
      paragraphs: [
        '你们留在高地看护反光装置，用石头把底座牢牢压住，防止大风把它摧毁。只要等到第五天短暂放晴的窗口，就可以发出求救信号。信号稳定性提升。',
      ],
      notes: ['信号装置已加固：Day5 不会被风暴摧毁'],
    };
  },
};

const D4_SIGNAL_B: ActionDef = {
  id: 'd4-signal-b',
  title: '外出疯狂囤积食物淡水，备战风暴',
  subtitle: '最后的平静时间',
  costText: '体力 -2',
  staminaCost: 2,
  resolve(state) {
    state.stamina -= 2;
    state.food += 2;
    state.water += 2;
    return {
      title: '能带多少带多少',
      tone: 'neutral',
      paragraphs: [
        '风暴来临之后，很难出门寻找物资。你们抓紧最后的平静时间，尽可能多收集食物和淡水，为第五天的暴雨天气储备。奶粉把最后一罐食物塞进背包时，手一直在抖。',
      ],
    };
  },
};

const D4_SIGNAL_C: ActionDef = {
  id: 'd4-signal-c',
  title: '安抚濒临崩溃的奶察',
  subtitle: '士气大幅提升',
  costText: '无消耗',
  staminaCost: 0,
  resolve(state) {
    state.morale += 15;
    return {
      title: '把话说开',
      tone: 'good',
      paragraphs: [
        '奶察已经快要扛不住压力，一直害怕等不到救援。你陪着他聊天，奶粉也在一旁鼓励，稳住他的心态。说到最后，奶察抹了把脸，重新站起来去检查信号装置。',
      ],
      notes: ['士气 +15'],
    };
  },
};

/* ---------------------------- Day 4 木筏线 ---------------------------- */

const D4_RAFT_A: ActionDef = {
  id: 'd4-raft-a',
  title: '完成木筏，立刻动身离开',
  subtitle: '进度 ≥ 2 才能成行，最后的窗口期',
  costText: '体力 -2',
  staminaCost: 2,
  resolve(state) {
    state.stamina -= 2;
    if (state.raftProgress >= 2) {
      return {
        title: '推着木筏走向大海',
        tone: 'good',
        paragraphs: [
          '奶粉绑好最后一根藤蔓，木筏完工。海浪虽然已经不小，但现在是最后的窗口期。你们带上仅剩的物资，推着木筏走向大海。',
        ],
        notes: ['木筏完工，在风暴成型前离岛'],
        ending: 'raft_escape',
      };
    }
    state.morale -= 15;
    return {
      title: '木筏还没成形',
      tone: 'bad',
      paragraphs: [
        '奶粉把最后一根藤蔓绑上，木筏却在浪里晃得站不住人——框架还差一截，这样的东西推下去只会散架。你们只能把它拖回沙滩，天黑前什么也没做成。',
      ],
      notes: ['进度不足，强行出发失败'],
    };
  },
};

const D4_RAFT_B: ActionDef = {
  id: 'd4-raft-b',
  title: '继续加固完善木筏，推迟到第五天出发',
  subtitle: '高风险：要正面迎接风暴',
  costText: '体力 -2',
  staminaCost: 2,
  resolve(state) {
    state.stamina -= 2;
    state.raftProgress += 1;
    state.flags.raftReinforced = true;
    state.flags.highRiskSail = true;
    state.morale -= 5;
    return {
      title: '再加固一层',
      tone: 'neutral',
      paragraphs: [
        '你决定再打磨加固木筏，希望它能扛住更大的浪。但是拖延意味着要直面风暴，第五天出海风险极高，一旦风暴提前到来，木筏会被摧毁。奶粉一句话没说，只是把藤蔓一圈圈缠得更紧。',
      ],
      notes: ['木筏进度补满并完成加固', '获得高风险出海标记'],
    };
  },
};

const D4_RAFT_C: ActionDef = {
  id: 'd4-raft-c',
  title: '放弃造筏，临时转头去搭建求救信号',
  subtitle: '高风险：临时改线，装置来不及加固',
  costText: '体力 -2',
  staminaCost: 2,
  resolve(state) {
    state.stamina -= 2;
    state.route = 'signal';
    if (state.inventory.mirror < 1) state.inventory.mirror += 1;
    state.signalProgress += 1;
    state.flags.signalStable = false;
    state.morale -= 12;
    return {
      title: '临时改道',
      tone: 'bad',
      paragraphs: [
        '你判断出海太危险，临时改变计划，放弃木筏，转而去寻找镜面碎片搭建求救装置。突如其来的计划变动，让奶粉非常失落，奶察也变得不安。装置草草架了起来，可谁都知道，来不及再做加固了。',
      ],
      notes: ['切换为求救线', '信号进度 +1，但装置未加固'],
    };
  },
};

/* -------------------------------- 导出 -------------------------------- */

const BY_DAY: Record<number, ActionDef[]> = {
  1: [D1_A, D1_B, D1_C],
  2: [D2_A, D2_B, D2_C],
};

const BY_ROUTE: Record<Exclude<Route, null>, Record<number, ActionDef[]>> = {
  signal: {
    3: [D3_SIGNAL_A, D3_SIGNAL_B, D3_SIGNAL_C],
    4: [D4_SIGNAL_A, D4_SIGNAL_B, D4_SIGNAL_C],
  },
  raft: {
    3: [D3_RAFT_A, D3_RAFT_B, D3_RAFT_C],
    4: [D4_RAFT_A, D4_RAFT_B, D4_RAFT_C],
  },
};

/** Day3 未锁定路线、Day5 判定日都没有白天行动 */
export function getDayActions(state: GameState): ActionDef[] {
  if (state.day === 5 || state.phase !== 'day') return [];
  if (state.day === 3 && state.route === null) return [];
  if (state.day <= 2) return BY_DAY[state.day] ?? [];
  if (state.route === null) return [];
  return BY_ROUTE[state.route][state.day] ?? [];
}

export function getActionById(state: GameState, id: string): ActionDef | undefined {
  return getDayActions(state).find((action) => action.id === id);
}

export function dayIntro(state: GameState): string {
  const meta = DAY_META[state.day];
  if (!meta) return '';
  if (state.route && meta.routeIntro?.[state.route]) {
    return `${meta.intro}\n\n${meta.routeIntro[state.route]}`;
  }
  return meta.intro;
}

export type { Rng };
