/**
 * 事件表：直接来自剧本（scenario.json），本文件只做转出。
 * 事件是声明式的（text + effects），具体效果由 `game/effects.ts` 解释。
 */

export { EVENTS, type EventDef, type EffectOp } from './script';
export { EVENTS as EVENT_POOL } from './script';
