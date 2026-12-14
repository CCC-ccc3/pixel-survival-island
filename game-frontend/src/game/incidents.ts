/**
 * 状态事件：把结算前后的队伍快照做一次对比，推导出「谁受伤了 / 谁病了 / 谁死了」。
 *
 * 这一层只读，不改任何数值、不参与结算：引擎照旧跑完，最后把前后两份 crew
 * 交给 deriveIncidents，得到一串可以播放动画插图的小事件。这样即使推导逻辑
 * 有 bug，也绝不会反过来影响游戏结果。
 *
 * 演出顺序按严重程度排：轻状态先出，死亡 / 走失压轴。
 */

import type { GameState, MentalState, StatusKey } from './state';
import { charName } from './data/roster';

export type IncidentKind =
  | 'injury'
  | 'poisoned'
  | 'sick'
  | 'fever'
  | 'heatstroke'
  | 'disabled'
  | 'confused'
  | 'dementia'
  | 'death'
  | 'fled'
  | 'saved';

export interface Incident {
  kind: IncidentKind;
  who: string;
  /** 角色显示名（警示条上直接展示） */
  name: string;
  /** 插图名（public/images/illust 下的基名） */
  image: string;
  /** 警示条上的短标题 */
  title: string;
  /** 旁白 */
  caption: string;
  /** 拟声词 */
  sfx?: string;
  tone: 'bad' | 'grim' | 'good';
}

/** 严重程度：数值越大越靠后播，压轴更沉重 */
const WEIGHT: Record<IncidentKind, number> = {
  saved: 0,
  heatstroke: 1,
  injury: 2,
  disabled: 2,
  fever: 3,
  sick: 3,
  poisoned: 4,
  confused: 5,
  dementia: 6,
  fled: 7,
  death: 8,
};

/** 插图只有一个角色，用统一模板套名字，避免给三个人各画一套 */
function incident(kind: IncidentKind, who: string): Incident {
  const name = charName(who as Parameters<typeof charName>[0]);
  const table: Record<IncidentKind, Omit<Incident, 'kind' | 'who' | 'name'>> = {
    injury: {
      image: 'cond-injury', title: '受伤', tone: 'bad', sfx: '嘶——',
      caption: `${name} 的伤口又裂开了，血浸透了缠上去的布条。`,
    },
    disabled: {
      image: 'cond-injury', title: '伤残', tone: 'grim', sfx: '咔',
      caption: `${name} 落下病根，重活再也交给他不得。`,
    },
    fever: {
      image: 'cond-fever', title: '高烧', tone: 'bad', sfx: '灼',
      caption: `${name} 烧得说胡话，额头烫得吓人。`,
    },
    sick: {
      image: 'cond-sick', title: '生病', tone: 'bad', sfx: '咳咳',
      caption: `${name} 蜷在棚屋角落咳了一夜，谁都没睡踏实。`,
    },
    heatstroke: {
      image: 'cond-heatstroke', title: '中暑', tone: 'bad', sfx: '眩',
      caption: `毒日头底下，${name} 眼前一黑，整个人栽在沙滩上。`,
    },
    poisoned: {
      image: 'cond-poisoned', title: '中毒', tone: 'grim', sfx: '呃……',
      caption: `毒还在 ${name} 身体里走，嘴唇已经泛了青。`,
    },
    confused: {
      image: 'cond-confused', title: '精神错乱', tone: 'grim', sfx: '？！',
      caption: `${name} 对着空气说了半宿的话，眼神再也聚不回来。`,
    },
    dementia: {
      image: 'cond-dementia', title: '痴呆', tone: 'grim', sfx: '……',
      caption: `${name} 的眼睛空了，连身边人的名字都认不出。`,
    },
    fled: {
      image: 'cond-dementia', title: '离队', tone: 'grim', sfx: '……',
      caption: `${name} 趁夜走了，沙地上只剩一串越来越浅的脚印。`,
    },
    death: {
      image: 'cond-death', title: '死亡', tone: 'grim', sfx: '——',
      caption: `火堆还亮着，${name} 却再也没有动一下。`,
    },
    saved: {
      image: 'cond-injury', title: '硬扛住了', tone: 'good', sfx: '铛！',
      caption: `那一下本该要了 ${name} 的命，他硬是撑了回来。`,
    },
  };
  return { kind, who, name, ...table[kind] };
}

const STATUS_KINDS: Record<StatusKey, IncidentKind> = {
  injury: 'injury',
  poisoned: 'poisoned',
  heatstroke: 'heatstroke',
  sick: 'sick',
  disabled: 'disabled',
  fever: 'fever',
};

/**
 * 对比前后两份状态。只认「新增」：一直带着伤病的人不会每晚重播一次插图。
 * 老存档的 mental 字段可能缺失，用 mentalOf 按 SAN 推导兜底。
 */
export function deriveIncidents(
  before: GameState,
  after: GameState,
  mentalOfMember: (member: GameState['crew'][number]) => MentalState,
): Incident[] {
  const found: Incident[] = [];
  for (const member of after.crew) {
    const old = before.crew.find((item) => item.id === member.id);
    if (!old) continue;

    // 离场：走失与死亡分开演出
    if (old.alive && !member.alive) {
      found.push(incident(member.fled ? 'fled' : 'death', member.id));
      continue;
    }
    if (!member.alive) continue;

    // 厚壳保命：这一夜真的被救回来了
    if (!old.saved && member.saved) found.push(incident('saved', member.id));

    // 新添的伤病
    for (const key of Object.keys(STATUS_KINDS) as StatusKey[]) {
      if (!old.statuses[key] && member.statuses[key]) {
        found.push(incident(STATUS_KINDS[key], member.id));
      }
    }

    // 精神状态恶化才播（好转不播，避免每夜来回闪）。
    // 注意不能只比「是否不同」：痴呆退回错乱是恢复了，再播一次「精神错乱」会误导玩家。
    const oldMental = mentalOfMember(old);
    const newMental = mentalOfMember(member);
    if (oldMental === 'stable' && newMental === 'confused') found.push(incident('confused', member.id));
    if (newMental === 'dementia' && oldMental !== 'dementia') found.push(incident('dementia', member.id));
  }
  return found.sort((a, b) => WEIGHT[a.kind] - WEIGHT[b.kind]);
}
