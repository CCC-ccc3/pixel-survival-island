/**
 * 事件表：14 个通用事件 + 11 个夜间事件。
 * 事件只负责"改状态 + 给文本"，资源增减由 engine 对比前后状态自动生成。
 * 数值与文案和桌面版 `game/data.py` 一一对应，改一边要同步改另一边。
 */

import type { GameState, Verdict } from '../state';
import { gainFood, inflictInjury, loseMorale, stateHasAbility } from '../state';
import { memberName, type MemberId } from './roster';
import type { Rng } from '../rng';

export interface EventResult {
  text: string;
  notes?: string[];
  /** 该事件是否算"好事"，用于日志与色调 */
  good?: boolean;
  /** 弹窗左侧插图名，缺省用事件兜底图 */
  illust?: string;
  /** 这一下的结论：成了 / 有得有失 / 没成 */
  verdict?: Verdict;
}

export interface EventDef {
  id: string;
  title: string;
  weight: number;
  illust: string;
  run: (state: GameState, rng: Rng) => EventResult;
}

/** 队伍里随便挑一个队员当"当事人"，队伍为空时兜底 */
function someone(state: GameState, rng: Rng, fallback: MemberId = 'naifen'): string {
  if (state.members.length === 0) return memberName(fallback);
  return memberName(rng.pick(state.members));
}

/* ------------------------------ 通用事件池 ------------------------------ */

export const COMMON_EVENTS: Record<string, EventDef> = {
  drift_box: {
    id: 'drift_box',
    title: '漂流箱',
    weight: 12,
    illust: 'crate',
    run(state, rng) {
      const loot = rng.pick(['bandage', 'mirror', 'food'] as const);
      if (loot === 'bandage') {
        state.bandage += 2;
        return {
          good: true,
          illust: 'crate',
          verdict: 'success',
          text: '一只密封的漂流箱卡在礁石之间。撬开时里面有淡淡的消毒水味——两卷没受潮的绷带，还有一板过期的止痛片。',
          notes: ['绷带 +2'],
        };
      }
      if (loot === 'mirror') {
        state.inventory.mirror += 1;
        return {
          good: true,
          illust: 'crate',
          verdict: 'success',
          text: '箱里塞着一块边缘完好的化妆镜。举起来对着太阳，那道光刺得人眼泪都出来了——这是这座岛上最贵的东西。',
          notes: ['镜面 +1'],
        };
      }
      gainFood(state, 2);
      return {
        good: true,
        illust: 'crate',
        verdict: 'success',
        text: '箱子里是几罐胀了盖的罐头。撬开一罐闻了闻，没坏。有人当场就吃了半罐，吃得手都在抖。',
        notes: ['食物 +2'],
      };
    },
  },
  snake: {
    id: 'snake',
    title: '毒蛇',
    weight: 8,
    illust: 'wound',
    run(state) {
      const notes = ['草丛里窜出一条青灰色的蛇'];
      notes.push(...inflictInjury(state));
      loseMorale(state, 10);
      return {
        illust: 'wound',
        verdict: 'fail',
        text: '草丛猛地一抖，一条青灰色的蛇窜出来，在你小腿上留下两个血点。等回过神来，它已经钻回灌木，只剩伤口在发烫。',
        notes,
      };
    },
  },
  spring: {
    id: 'spring',
    title: '泉眼',
    weight: 6,
    illust: 'pool',
    run(state) {
      state.water += 5;
      state.morale += 6;
      return {
        good: true,
        illust: 'pool',
        verdict: 'success',
        text: '岩缝深处有一处泉眼，水是凉的，清的，没有一点泥沙味。所有人趴下去喝到肚子发胀，然后谁都没说话——只是坐着，听自己心跳慢下来。',
        notes: ['淡水 +5'],
      };
    },
  },
  rotten_fruit: {
    id: 'rotten_fruit',
    title: '烂果',
    weight: 7,
    illust: 'forest',
    run(state) {
      if (state.food <= 2) {
        gainFood(state, 1);
        state.stamina -= 3;
        return {
          illust: 'forest',
          verdict: 'mixed',
          text: '摘到的果子已经发软流汁。实在太饿了，还是把能咽的部分咽了下去。半小时后所有人开始腹痛，蹲在灌木后面起不来。',
          notes: ['食物 +1，但吃完就闹肚子'],
        };
      }
      return {
        illust: 'forest',
        verdict: 'mixed',
        text: '一大捧果子全烂了，酸味隔着叶子都冲鼻子。犹豫了很久，最后还是挖坑埋了——宁可饿，也不能全躺下。',
        notes: ['食物够用，整捧丢掉'],
      };
    },
  },
  quarrel: {
    id: 'quarrel',
    title: '争吵',
    weight: 9,
    illust: 'rift',
    run(state) {
      if (state.food > 1) {
        state.food -= 1;
        return {
          illust: 'rift',
          verdict: 'mixed',
          text: '为了要不要再往外走远一点，两个人吵了起来，声音越来越大。你把最后半份干粮掰成两半塞过去，争吵才停下——但谁都没看谁。',
          notes: ['食物 -1（拿去堵嘴）'],
        };
      }
      loseMorale(state, 12);
      return {
        illust: 'rift',
        verdict: 'fail',
        text: '为了要不要再往外走远一点，两个人从争执变成互相指责，最后各自坐在沙滩两头。天黑之前，谁也没再开口。',
        notes: ['士气受挫'],
      };
    },
  },
  birds: {
    id: 'birds',
    title: '候鸟',
    weight: 6,
    illust: 'arrival',
    run(state) {
      state.morale += 9;
      return {
        good: true,
        illust: 'arrival',
        verdict: 'success',
        text: '一群候鸟排成歪队从头顶掠过，翅膀在灰天幕上划出一串影子。有人仰着头看了很久，说：它们能飞出去，我们也能。',
        notes: ['士气回升'],
      };
    },
  },
  flood: {
    id: 'flood',
    title: '暴雨',
    weight: 7,
    illust: 'storm',
    run(state) {
      state.water -= 1;
      return {
        illust: 'storm',
        verdict: 'fail',
        text: '一场急雨泼进营地，泥水顺着坡灌进储水器，好不容易澄清的淡水全浑了。用棕榈叶去挡，雨太大，什么也挡不住。',
        notes: ['淡水 -1'],
      };
    },
  },
  beast: {
    id: 'beast',
    title: '野兽',
    weight: 8,
    illust: 'beast',
    run(state, rng) {
      if (stateHasAbility(state, 'forager') && rng.chance(0.6)) {
        state.morale += 4;
        return {
          good: true,
          illust: 'beast',
          verdict: 'success',
          text: '灌木里传来低沉的呼吸声。奶狗突然炸起毛，冲着那个方向一路狂吠，声音凶得不像它。那东西退了两步，转身走了。',
          notes: ['【嗅探】野兽被提前赶走'],
        };
      }
      if (state.shelter) {
        return {
          illust: 'beast',
          verdict: 'success',
          text: '有东西在棚屋外来回踱步，脚步压断枯枝。棕榈叶挡住视线也挡住了它，折腾一阵后，声音远了。',
          notes: ['棚屋挡下了野兽'],
        };
      }
      const notes = ['没有棚屋，被野兽伤到'];
      notes.push(...inflictInjury(state));
      return {
        illust: 'beast',
        verdict: 'fail',
        text: '有东西在黑暗里来回踱步，你们缩在沙滩上不敢用力呼吸。最后它还是冲了进来，混乱中有人被利爪扫到。',
        notes,
      };
    },
  },
  shark: {
    id: 'shark',
    title: '搁浅的鲨鱼',
    weight: 5,
    illust: 'wound',
    run(state, rng) {
      gainFood(state, 5);
      if (rng.chance(0.45)) {
        const notes = ['割肉时被碎骨划伤'];
        notes.push(...inflictInjury(state));
        return {
          good: true,
          illust: 'wound',
          verdict: 'mixed',
          text: '一头小鲨鱼搁浅在浅滩，还在挣扎。你们用石头和贝壳忙了整整半天，割下来的肉够吃好几天——代价是有人手掌被碎骨划开一道长口。',
          notes: ['食物 +5', ...notes],
        };
      }
      return {
        good: true,
        illust: 'wound',
        verdict: 'success',
        text: '一头小鲨鱼搁浅在浅滩，尾巴拍得沙水四溅。等它彻底不动，你们割下的肉装了满满一背篓，够吃好几天。',
        notes: ['食物 +5'],
      };
    },
  },
  tide: {
    id: 'tide',
    title: '提前涨潮',
    weight: 6,
    illust: 'storm',
    run(state) {
      state.inventory.wood = Math.max(0, state.inventory.wood - 2);
      state.water = Math.max(0, state.water - 1);
      loseMorale(state, 6);
      return {
        illust: 'storm',
        verdict: 'fail',
        text: '涨潮比预计早了整整一个时辰。堆在沙滩低处的木料被浪卷走，储水壶也翻了。等水退下去，只剩一片湿沙和几个空绳子。',
        notes: ['木材 -2', '淡水 -1'],
      };
    },
  },
  wreck: {
    id: 'wreck',
    title: '船骸',
    weight: 5,
    illust: 'crate',
    run(state) {
      state.inventory.wood += 4;
      if (state.inventory.mirror < 1) {
        state.inventory.mirror += 1;
        return {
          good: true,
          illust: 'crate',
          verdict: 'success',
          text: '半截船骸卡在礁石外侧，是被上一场风浪推上来的。你们从上面拆下四根还完好的船板，还在驾驶台的碎玻璃里挖出一块完整的后视镜。',
          notes: ['木材 +4', '镜面 +1'],
        };
      }
      state.inventory.wood += 1;
      return {
        good: true,
        illust: 'crate',
        verdict: 'success',
        text: '半截船骸卡在礁石外侧。你们拆下五根完好的船板，木料比岛上随便砍的结实太多。',
        notes: ['木材 +5'],
      };
    },
  },
  fever: {
    id: 'fever',
    title: '有人高烧',
    weight: 5,
    illust: 'wound',
    run(state) {
      if (stateHasAbility(state, 'medic')) {
        return {
          illust: 'wound',
          verdict: 'mixed',
          text: '有人半夜烧起来，额头烫手。奶察守了一夜，用冷水一遍遍擦，天亮时烧退了下去——但这一夜的力气全耗在这里了。',
          notes: ['【急救】高烧被压了下去'],
        };
      }
      state.flags.fever = true;
      return {
        illust: 'wound',
        verdict: 'fail',
        text: '有人开始发高烧，说胡话，喊的是不在岛上的人的名字。没有药，没有干净的水，只能用湿布一遍遍擦。',
        notes: ['有人高烧不退'],
      };
    },
  },
  gull: {
    id: 'gull',
    title: '海鸟蛋',
    weight: 6,
    illust: 'arrival',
    run(state) {
      gainFood(state, 3);
      return {
        good: true,
        illust: 'arrival',
        verdict: 'success',
        text: '崖壁的凹处有一窝海鸟蛋，还带着温度。你们只拿了三分之二，留下几个——不是因为仁慈，是怕以后再也没有。',
        notes: ['食物 +3'],
      };
    },
  },
  fire: {
    id: 'fire',
    title: '夜火',
    weight: 4,
    illust: 'campfire',
    run(state) {
      state.food = Math.max(0, state.food - 2);
      state.inventory.wood = Math.max(0, state.inventory.wood - 1);
      loseMorale(state, 8);
      return {
        illust: 'campfire',
        verdict: 'fail',
        text: '夜里风把火堆吹倒，火星点着了堆在旁边的干叶。等所有人都惊醒，半堆物资已经烧成黑炭，只剩焦味在雨前的闷空气里散不掉。',
        notes: ['食物 -2', '木材 -1'],
      };
    },
  },
};

/* ------------------------------ 夜间事件池 ------------------------------ */

const NIGHT_SAFE: EventDef = {
  id: 'night_safe',
  title: '平安过夜',
  weight: 32,
  illust: 'campfire',
  run(state) {
    return {
      good: true,
      illust: 'campfire',
      verdict: 'success',
      text: state.shelter
        ? '夜里只有海浪的声音。三个人挤在棚屋里，棕榈叶把风挡在外面，居然都睡沉了。'
        : '夜里只有海浪的声音。你们裹着衣服靠在礁石背风处，睡得并不踏实，但总算没有意外。',
      notes: ['平安过夜'],
    };
  },
};

const NIGHT_BEAST_PASS: EventDef = {
  id: 'night_beast_pass',
  title: '野兽路过',
  weight: 26,
  illust: 'beast',
  run(state, rng) {
    if (stateHasAbility(state, 'forager') && rng.chance(0.6)) {
      return {
        illust: 'beast',
        verdict: 'success',
        text: '营地外有脚步，一圈一圈地绕着。奶狗一直低声吼，吼到那声音退开为止。它整夜没睡，尾巴一直夹着。',
        notes: ['【嗅探】野兽被吼退'],
      };
    }
    if (state.shelter) {
      return {
        illust: 'beast',
        verdict: 'success',
        text: '有野兽在营地附近徘徊，踩断枯枝的声音格外清楚。棚屋把它挡在外面，它转了两圈就走了。',
        notes: ['棚屋挡下了野兽'],
      };
    }
    const notes = ['没有棚屋，夜里被野兽伤到'];
    notes.push(...inflictInjury(state));
    return {
      illust: 'beast',
      verdict: 'fail',
      text: '有野兽在营地附近徘徊。你们没有可以躲的地方，只能背靠背举着火把硬撑。混乱中有人被利爪扫到，血很快渗出来。',
      notes,
    };
  },
};

const NIGHT_BEAST_RAID: EventDef = {
  id: 'night_beast_raid',
  title: '野兽袭击',
  weight: 24,
  illust: 'beast',
  run(state, rng) {
    if (stateHasAbility(state, 'forager') && rng.chance(0.45)) {
      return {
        illust: 'beast',
        verdict: 'mixed',
        text: '那东西直接冲进营地，火把被撞翻。奶狗迎上去咬了它一口，自己被甩出去老远——但它跑了，没人受伤。',
        notes: ['【嗅探】硬把野兽顶了回去'],
      };
    }
    if (state.shelter) {
      return {
        illust: 'beast',
        verdict: 'mixed',
        text: '野兽这次直接撞上棚屋，木头被顶得吱吱响。所有人死死顶住门框，撑到它放弃。棚屋撑住了，但没人再睡着。',
        notes: ['棚屋挡住了冲击'],
      };
    }
    const notes = ['没有棚屋，野兽直接冲进营地'];
    notes.push(...inflictInjury(state));
    loseMorale(state, 8);
    return {
      illust: 'beast',
      verdict: 'fail',
      text: '野兽直接冲进没有遮挡的营地，火把被撞翻在地。等它离开，有人身上多了几道伤口，队伍里再没人敢闭眼。',
      notes,
    };
  },
};

const NIGHT_CRY: EventDef = {
  id: 'night_cry',
  title: '夜里的哭声',
  weight: 24,
  illust: 'rift',
  run(state, rng) {
    const who = someone(state, rng);
    loseMorale(state, 8);
    return {
      illust: 'rift',
      verdict: 'fail',
      text: `后半夜，你听见有人在哭。声音很轻，压在胳膊里，怕被听见。${who} 背对着你，肩膀一抖一抖。你没有过去，也没有假装没听见。`,
      notes: ['有人情绪崩了'],
    };
  },
};

const NIGHT_RAIN: EventDef = {
  id: 'night_rain',
  title: '阵雨',
  weight: 22,
  illust: 'storm',
  run(state) {
    state.water -= 1;
    return {
      illust: 'storm',
      verdict: 'fail',
      text: '半夜一阵急雨，雨水混着泥沙冲进储水容器，澄清的淡水毁了一半。有人蹲在容器边看了很久，一句话没说。',
      notes: ['淡水 -1'],
    };
  },
};

const NIGHT_DOUBT: EventDef = {
  id: 'night_doubt',
  title: '同伴质疑',
  weight: 24,
  illust: 'rift',
  run(state, rng) {
    const who = someone(state, rng, 'nacha');
    loseMorale(state, 9);
    return {
      illust: 'rift',
      verdict: 'fail',
      text: `${who} 把工具摊开又收好，声音很轻：「我们这样真的行吗？万一明天什么都没了。」说完就不再看你。`,
      notes: ['有人开始怀疑这条路'],
    };
  },
};

const NIGHT_STORM: EventDef = {
  id: 'night_storm',
  title: '风暴逼近',
  weight: 34,
  illust: 'storm',
  run(state) {
    state.water -= 1;
    state.stamina -= 2;
    return {
      illust: 'storm',
      verdict: 'fail',
      text: '雷声一夜没停，风把营地外围的叶子卷得乱飞。你们几乎整夜都在加固棚屋、堵进水口，天亮时每个人都抬不起手。',
      notes: ['淡水 -1', '体力 -2'],
    };
  },
};

const NIGHT_SUPPLY_LOSS: EventDef = {
  id: 'night_supply_loss',
  title: '物资损毁',
  weight: 28,
  illust: 'crate',
  run(state) {
    state.food -= 1;
    state.inventory.wood = Math.max(0, state.inventory.wood - 1);
    return {
      illust: 'crate',
      verdict: 'fail',
      text: '一阵横风掀翻物资堆，几罐食物滚进海里，捆好的木头也被浪卷走一部分。扑过去只捞回一半。',
      notes: ['食物 -1', '木材 -1'],
    };
  },
};

const NIGHT_FEVER: EventDef = {
  id: 'night_fever',
  title: '夜里发烧',
  weight: 18,
  illust: 'wound',
  run(state) {
    if (stateHasAbility(state, 'medic')) {
      return {
        illust: 'wound',
        verdict: 'mixed',
        text: '有人半夜开始发抖，牙关磕得作响。奶察把人翻过来，一遍遍擦身降温，熬到鸡叫。烧压下去了，但整队都没睡。',
        notes: ['【急救】压住了高烧'],
      };
    }
    state.flags.fever = true;
    state.hp -= 1;
    return {
      illust: 'wound',
      verdict: 'fail',
      text: '有人半夜开始发抖，然后是烫。到后半夜开始说胡话，喊的是不在岛上的人的名字。没有药，只能拿湿布一遍遍擦。',
      notes: ['有人陷入高烧'],
    };
  },
};

const NIGHT_RAT: EventDef = {
  id: 'night_rat',
  title: '老鼠偷粮',
  weight: 20,
  illust: 'crate',
  run(state) {
    state.food = Math.max(0, state.food - 2);
    return {
      illust: 'crate',
      verdict: 'fail',
      text: '天快亮时听见塑料袋响。几只比猫还肥的鼠从物资堆里窜出来，拖着东西钻回石缝。追不上，也堵不住。',
      notes: ['食物 -2'],
    };
  },
};

const NIGHT_DREAM: EventDef = {
  id: 'night_dream',
  title: '噩梦',
  weight: 16,
  illust: 'rift',
  run(state) {
    loseMorale(state, 7);
    return {
      illust: 'rift',
      verdict: 'fail',
      text: '有人做梦了，梦里是出海那天。半夜突然坐起来，喊了一声谁的名字，然后愣愣地看着黑下来的海，一直坐到天亮。',
      notes: ['士气受挫'],
    };
  },
};

/** 夜间池按天数配置；Day5-6 风暴与损耗类权重上升 */
export const NIGHT_POOLS: Record<number, EventDef[]> = {
  1: [NIGHT_SAFE, NIGHT_BEAST_PASS, NIGHT_CRY, NIGHT_RAIN],
  2: [NIGHT_SAFE, NIGHT_BEAST_RAID, NIGHT_RAIN, NIGHT_RAT],
  3: [NIGHT_SAFE, NIGHT_BEAST_RAID, NIGHT_DOUBT, NIGHT_FEVER],
  4: [NIGHT_BEAST_RAID, NIGHT_RAIN, NIGHT_DOUBT, NIGHT_FEVER],
  5: [NIGHT_STORM, NIGHT_SUPPLY_LOSS, NIGHT_DREAM, NIGHT_BEAST_RAID],
  6: [NIGHT_STORM, NIGHT_SUPPLY_LOSS, NIGHT_BEAST_RAID, NIGHT_RAT],
};

/** 白天探索时叠加抽取的通用事件（按权重，可能抽不到） */
export const COMMON_POOL: EventDef[] = Object.values(COMMON_EVENTS);

export { someone as pickMember };
