/**
 * 角色个人小事件：一局里每名角色最多触发一次。
 *
 * 只复用现有立绘与一段短文本，不加数值奖励，也不参与结算；
 * 触发时机由引擎在白天行动 / 夜晚结算后传入的上下文判定。
 */

import type { MemberId } from './data/roster';
import type { GameState } from './state';

export interface PersonalMoment {
  id: string;
  characterId: MemberId;
  title: string;
  text: string;
}

export interface MomentContext {
  phase: 'day' | 'night';
  /** 白天行动卡（夜晚没有） */
  actionSkill?: string;
  assigned?: MemberId[];
  success?: boolean;
  /** 急救能力在这次行动里真的处理了人 */
  medicHelped?: boolean;
  /** 这次结算里有人新受了伤 / 掉了血（用于奶蛋、奶察） */
  hurtIds?: MemberId[];
  /** 夜晚：真正生效的守夜人 */
  watcherId?: MemberId | null;
  /** 夜晚：是否由值夜拦下了一个事件 */
  detectedByWatch?: boolean;
}

interface MomentDef {
  moment: PersonalMoment;
  when: (ctx: MomentContext, next: GameState) => boolean;
}

function alive(next: GameState, id: MemberId): boolean {
  return Boolean(next.crew.find((member) => member.id === id)?.alive);
}

const DEFS: MomentDef[] = [
  {
    moment: {
      id: 'moment-naiwa',
      characterId: 'naiwa',
      title: '从水里出来的人',
      text: '奶蛙最后一个上岸，水顺着胳膊往下滴。\n\n「别拉我，这道流我能过去。」他说完自己先笑了，像是这句话也说给以前某个不敢下水的人听。',
    },
    when: (ctx, next) =>
      ctx.phase === 'day' &&
      ctx.success === true &&
      Boolean(ctx.assigned?.includes('naiwa')) &&
      (ctx.actionSkill === 'water' || ctx.actionSkill === 'swim') &&
      alive(next, 'naiwa'),
  },
  {
    moment: {
      id: 'moment-naishu',
      characterId: 'naishu',
      title: '兜里多出来的东西',
      text: '回营地的时候，奶鼠把手伸进兜里，掏出一颗没被海水泡坏的糖。\n\n「缝里捡的。」他递过来，「先别告诉他们，明天再说。」',
    },
    when: (ctx, next) =>
      ctx.phase === 'day' &&
      ctx.success === true &&
      Boolean(ctx.assigned?.includes('naishu')) &&
      (ctx.actionSkill === 'scavenge' || ctx.actionSkill === 'climb') &&
      alive(next, 'naishu'),
  },
  {
    moment: {
      id: 'moment-naifen',
      characterId: 'naifen',
      title: '多出来的那一道结',
      text: '木料裂了。奶粉蹲在原地，把那道绳结解开又系了一遍。\n\n「慢一点，」他说，「总比散了强。」没人催他，火堆在旁边响了一声。',
    },
    when: (ctx, next) =>
      ctx.phase === 'day' &&
      ctx.success === false &&
      Boolean(ctx.assigned?.includes('naifen')) &&
      ctx.actionSkill === 'build' &&
      alive(next, 'naifen'),
  },
  {
    moment: {
      id: 'moment-nacha',
      characterId: 'nacha',
      title: '他自己的手',
      text: '给别人换完药，奶察的手背已经蹭破了。\n\n有人问他自己要不要包一下，他把绷带推回去：「先留着，明天可能更用得上。」',
    },
    when: (ctx, next) =>
      ctx.phase === 'day' &&
      (ctx.medicHelped === true || Boolean(ctx.hurtIds?.some((id) => id !== 'nacha'))) &&
      alive(next, 'nacha'),
  },
  {
    moment: {
      id: 'moment-naigou',
      characterId: 'naigou',
      title: '先闻到的',
      text: '奶狗忽然停下，鼻子在风里抽了两下。\n\n「这边。」他偏了偏头，话音没落人已经钻进去了。等大家跟上，他已经蹲在一丛野果前面。',
    },
    when: (ctx, next) =>
      ctx.phase === 'day' &&
      ctx.success === true &&
      Boolean(ctx.assigned?.includes('naigou')) &&
      (ctx.actionSkill === 'hunt' || ctx.actionSkill === 'forage') &&
      alive(next, 'naigou'),
  },
  {
    moment: {
      id: 'moment-naidan',
      characterId: 'naidan',
      title: '没事',
      text: '奶蛋的胳膊划开一道口子，血珠混着汗往下淌。\n\n「……没事。」他把袖子往上一撸，声音闷闷的，「还能走。」没人再问第二遍。',
    },
    when: (ctx, next) =>
      ctx.phase === 'day' &&
      Boolean(ctx.hurtIds?.includes('naidan')) &&
      alive(next, 'naidan'),
  },
  {
    moment: {
      id: 'moment-naiji',
      characterId: 'naiji',
      title: '天还没亮',
      text: '半夜里有点什么动静。奶鸡没等它靠近，已经站在火堆边了。\n\n「风不对，今天的风不对。」他说这话的时候天还没亮，可营地里所有人都醒了。',
    },
    when: (ctx, next) =>
      ctx.phase === 'night' &&
      ctx.watcherId === 'naiji' &&
      alive(next, 'naiji'),
  },
];

/** 按顺序检查尚未触发过的个人事件，写入 next.seenMoments 并返回本次触发的列表 */
export function pickPersonalMoments(prev: GameState, next: GameState, ctx: MomentContext): PersonalMoment[] {
  const seen = new Set(next.seenMoments ?? prev.seenMoments ?? []);
  const out: PersonalMoment[] = [];
  for (const def of DEFS) {
    if (seen.has(def.moment.id)) continue;
    if (!def.when(ctx, next)) continue;
    seen.add(def.moment.id);
    out.push(def.moment);
    if (out.length >= 2) break;
  }
  if (out.length) next.seenMoments = Array.from(seen);
  return out;
}
