/**
 * 事件表：夜间事件池 + 通用事件池。
 * 事件只负责"改状态 + 给文本"，资源增减由 engine 对比前后状态自动生成。
 */

import type { GameState } from '../state';
import { inflictInjury } from '../state';
import type { Rng } from '../rng';

export interface EventResult {
  text: string;
  notes?: string[];
  /** 该事件是否算"好事"，用于日志与色调 */
  good?: boolean;
}

export interface EventDef {
  id: string;
  title: string;
  weight: number;
  run: (state: GameState, rng: Rng) => EventResult;
}

/* ------------------------------ 通用事件池 ------------------------------ */

export const COMMON_EVENTS: Record<string, EventDef> = {
  drift_box: {
    id: 'drift_box',
    title: '漂流箱',
    weight: 12,
    run(state, rng) {
      const loot = rng.pick(['bandage', 'mirror', 'food'] as const);
      if (loot === 'bandage') {
        state.bandage += 1;
        return {
          good: true,
          text: '海上飘来一只密封的漂流箱，奶粉撬开箱盖，里面整整齐齐码着医疗包。奶察先警惕地检查了一遍，确认没有危险，才把绷带收好。',
          notes: ['获得绷带 +1'],
        };
      }
      if (loot === 'mirror') {
        state.inventory.mirror += 1;
        return {
          good: true,
          text: '漂流箱里塞着一块完整的化妆镜，边缘有点锈。奶察举起来对着太阳试了试，反光刺得人睁不开眼——这正是求救需要的东西。',
          notes: ['获得镜面碎片 +1'],
        };
      }
      state.food += 2;
      return {
        good: true,
        text: '箱子里是几罐还没过期的罐头，奶粉高兴得差点叫出声。奶察把罐头一个个擦干净，仔细收进背包。',
        notes: ['获得罐头食物 +2'],
      };
    },
  },
  snake: {
    id: 'snake',
    title: '毒蛇袭击',
    weight: 8,
    run(state) {
      const notes = ['奶粉被草丛里的毒蛇咬伤小腿'];
      notes.push(...inflictInjury(state));
      state.morale -= 12;
      return {
        text: '草丛猛地一抖，一条青灰色的蛇窜了出来，奶粉躲闪不及，小腿被咬出两个血点。奶察吓得浑身发抖，手忙脚乱地翻找绷带，嘴里一直念着"不会有事吧"。',
        notes,
      };
    },
  },
  spring: {
    id: 'spring',
    title: '淡水泉惊喜',
    weight: 6,
    run(state) {
      state.water += 4;
      state.morale += 5;
      return {
        good: true,
        text: '奶察在岩缝里发现一处干净稳定的地下泉眼，水是凉的、清的，没有一点泥沙。所有人围着泉水喝了个够，紧绷了几天的神经第一次松开。',
        notes: ['发现稳定水源'],
      };
    },
  },
  rotten_fruit: {
    id: 'rotten_fruit',
    title: '腐烂果实',
    weight: 7,
    run(state) {
      if (state.food <= 1) {
        state.food += 1;
        state.stamina -= 3;
        return {
          text: '采到的野果已经发软流汁，闻着就有股酸味。可你们实在太饿了，还是把能吃的部分咽了下去。没多久，所有人开始腹痛，弯着腰直不起身。',
          notes: ['太饿，选择吃下'],
        };
      }
      return {
        text: '采到的野果已经腐烂变质，酸味隔着叶子都能闻到。你们商量了一下，还是把整捧果子埋进沙里——宁可饿一点，也不能全员倒下。',
        notes: ['食物充足，选择丢弃'],
      };
    },
  },
  quarrel: {
    id: 'quarrel',
    title: '争吵',
    weight: 9,
    run(state) {
      if (state.food > 1) {
        state.food -= 1;
        return {
          text: '奶粉想冒险出去多搜集些材料，奶察觉得太危险，坚决反对，两个人越吵越凶。你把最后一点干粮分成两份塞给他们，谁也没再说话。',
          notes: ['消耗 1 份食物安抚，士气未受影响'],
        };
      }
      state.morale -= 10;
      return {
        text: '奶粉想冒险出去多搜集些材料，奶察觉得太危险，坚决反对。两个人从争执到互相指责，最后各自坐在沙滩两头，谁也不理谁。',
      };
    },
  },
  birds: {
    id: 'birds',
    title: '候鸟飞过',
    weight: 6,
    run(state) {
      state.morale += 8;
      return {
        good: true,
        text: '一群候鸟排成歪歪扭扭的队形从头顶飞过，翅膀在灰色的天幕上划出一串影子。奶察仰着头看了很久，眼里重新有了光："它们能飞出去，我们也一定能。"',
      };
    },
  },
  flood: {
    id: 'flood',
    title: '暴雨冲毁物资',
    weight: 7,
    run(state) {
      state.water -= 2;
      return {
        text: '一场突如其来的大雨泼进营地，泥沙顺着雨水灌进储水容器，好不容易澄清的淡水全被搅浑。奶粉慌忙用棕榈叶去挡，可雨太大，什么也来不及。',
      };
    },
  },
  beast: {
    id: 'beast',
    title: '野兽徘徊',
    weight: 8,
    run(state) {
      if (state.shelter) {
        return {
          text: '夜里营地外围传来低沉的呼吸声，有东西在棚屋外来回踱步。厚实的棕榈叶挡住了视线，也挡住了它，折腾一阵后脚步声渐渐远去。',
          notes: ['庇护棚挡住了野兽'],
        };
      }
      const notes = ['没有庇护棚，队伍被野兽所伤'];
      notes.push(...inflictInjury(state));
      return {
        text: '夜里营地外围传来低沉的呼吸声，有东西在黑暗里来回踱步。你们缩在沙滩上，连呼吸都不敢用力，最终它还是冲了进来。',
        notes,
      };
    },
  },
};

/* ------------------------------ 夜间事件池 ------------------------------ */

const NIGHT_SAFE: EventDef = {
  id: 'night_safe',
  title: '平安过夜',
  weight: 34,
  run(state) {
    return {
      good: true,
      text: state.shelter
        ? '夜里安安静静，只有海浪拍打岸边的声音。三个人挤在棚屋里，靠着厚实的棕榈叶好好睡了一觉，没有人做噩梦。'
        : '夜里安安静静，只有海浪拍打岸边的声音。你们裹着衣服靠在礁石背风处，睡得并不踏实，但总算没有意外发生。',
      notes: ['平安度过一夜'],
    };
  },
};

const NIGHT_BEAST_PASS: EventDef = {
  id: 'night_beast_pass',
  title: '野兽路过',
  weight: 28,
  run(state) {
    if (state.shelter) {
      return {
        text: '有野兽在营地附近徘徊，脚步踩断枯枝的声音格外清楚。棚屋把它挡在了外面，它转了两圈就离开了。',
        notes: ['庇护棚挡住了野兽'],
      };
    }
    const notes = ['没有棚屋，夜里被野兽所伤'];
    notes.push(...inflictInjury(state));
    return {
      text: '有野兽在营地附近徘徊。你们没有可以躲的地方，只能背靠背举着火把硬撑。混乱中有人被利爪扫到，血很快渗了出来。',
      notes,
    };
  },
};

const NIGHT_BEAST_RAID: EventDef = {
  id: 'night_beast_raid',
  title: '野兽袭击',
  weight: 24,
  run(state) {
    if (state.shelter) {
      return {
        text: '野兽这次直接撞向营地，棚屋的木头被顶得吱吱作响。奶粉死死顶住门框，撑到它放弃。棚屋撑住了，但所有人都一夜没合眼。',
        notes: ['庇护棚挡住了野兽袭击'],
      };
    }
    const notes = ['没有棚屋，野兽直接冲进营地'];
    notes.push(...inflictInjury(state));
    state.morale -= 6;
    return {
      text: '野兽直接冲进没有遮挡的营地，火把被撞翻在地。等它离开的时候，有人身上多了几道伤口，队伍里再没人敢睡。',
      notes,
    };
  },
};

const NIGHT_NACHA_LOW: EventDef = {
  id: 'night_nacha_low',
  title: '奶察情绪低落',
  weight: 26,
  run(state) {
    state.morale -= 8;
    return {
      text: '夜里奶察悄悄凑到你身边，小声说他很害怕，不知道还能不能活着离开这里。他越想越慌，最后什么也没再说，只是沉默地蜷缩在角落。',
    };
  },
};

const NIGHT_RAIN: EventDef = {
  id: 'night_rain',
  title: '阵雨冲进容器',
  weight: 22,
  run(state) {
    state.water -= 2;
    return {
      text: '半夜下起一阵急雨，雨水混着泥沙冲进储水容器，刚澄清的淡水全毁了。奶察蹲在容器边看了很久，一句话也没说。',
    };
  },
};

const NIGHT_DOUBT: EventDef = {
  id: 'night_doubt',
  title: '同伴质疑',
  weight: 26,
  run(state, rng) {
    const who = rng.pick(['奶粉', '奶察'] as const);
    state.morale -= 8;
    return {
      text:
        who === '奶粉'
          ? '奶粉翻着剩下的材料，忍不住开口："我们这样真的行吗？万一风暴先来，今天做的一切都白费。"他说完就低下头，不再看你。'
          : '奶察把绷带摊开又收好，声音很轻："我一直在想，我们是不是选错了路。"他不敢看你，手指一直在发抖。',
    };
  },
};

const NIGHT_STORM: EventDef = {
  id: 'night_storm',
  title: '风暴逼近',
  weight: 34,
  run(state) {
    state.water -= 2;
    state.stamina -= 2;
    return {
      text: '雷声一夜没停，狂风把营地外围的叶子卷得漫天乱飞。你们几乎整夜都在加固棚屋、堵住进水口，天亮时每个人都累得抬不起手。',
    };
  },
};

const NIGHT_SUPPLY_LOSS: EventDef = {
  id: 'night_supply_loss',
  title: '物资损毁',
  weight: 30,
  run(state) {
    state.food -= 1;
    state.inventory.wood = Math.max(0, state.inventory.wood - 1);
    return {
      text: '一阵横风掀翻了物资堆，几只罐头滚进海里，捆好的木材也被浪卷走了一部分。奶粉扑过去只捞回了一半。',
    };
  },
};

/** 夜间池按天数配置；Day3 起风险上升，Day4 权重明显偏向风暴 */
export const NIGHT_POOLS: Record<number, EventDef[]> = {
  1: [NIGHT_SAFE, NIGHT_BEAST_PASS, NIGHT_NACHA_LOW],
  2: [NIGHT_SAFE, NIGHT_BEAST_RAID, NIGHT_RAIN],
  3: [NIGHT_SAFE, NIGHT_BEAST_RAID, NIGHT_RAIN, NIGHT_DOUBT],
  4: [NIGHT_STORM, NIGHT_SUPPLY_LOSS, NIGHT_BEAST_RAID],
};

/** 白天探索时叠加抽取的通用事件（按权重，可能抽不到） */
export const COMMON_POOL: EventDef[] = [
  COMMON_EVENTS.drift_box,
  COMMON_EVENTS.snake,
  COMMON_EVENTS.spring,
  COMMON_EVENTS.rotten_fruit,
  COMMON_EVENTS.quarrel,
  COMMON_EVENTS.birds,
  COMMON_EVENTS.flood,
  COMMON_EVENTS.beast,
];
