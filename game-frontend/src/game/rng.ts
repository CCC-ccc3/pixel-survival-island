/**
 * 可复现随机数：不保存内部状态，只保存"已抽取次数" rngCalls。
 * 同一个 (seed, index) 永远得到同一个值，因此存档恢复后继续抽取不会漂移。
 */

export interface Rng {
  /** [0,1) */
  next(): number;
  chance(probability: number): boolean;
  int(maxExclusive: number): number;
  pick<T>(items: readonly T[]): T;
  /** 按权重抽取，权重取自 items[i].weight */
  weighted<T extends { weight: number }>(items: readonly T[]): T;
  /** 已消耗的随机次数（写回 gameState.rngCalls） */
  readonly used: number;
}

function mix32(x: number): number {
  let t = x >>> 0;
  t = Math.imul(t ^ (t >>> 16), 0x21f0aaad);
  t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
  t = t ^ (t >>> 15);
  return t >>> 0;
}

function draw(seed: number, index: number): number {
  const a = mix32(seed ^ 0x9e3779b9);
  const b = mix32(index + 0x85ebca6b);
  return mix32(a ^ b) / 4294967296;
}

export function createRng(seed: number, startCalls = 0): Rng {
  let index = Math.max(0, Math.floor(startCalls));
  return {
    next() {
      const value = draw(seed, index);
      index += 1;
      return value;
    },
    chance(probability) {
      return this.next() < probability;
    },
    int(maxExclusive) {
      if (maxExclusive <= 1) return 0;
      return Math.floor(this.next() * maxExclusive) % maxExclusive;
    },
    pick(items) {
      if (items.length === 0) throw new Error('pick: 空数组');
      return items[this.int(items.length)];
    },
    weighted(items) {
      if (items.length === 0) throw new Error('weighted: 空数组');
      const total = items.reduce((sum, item) => sum + item.weight, 0);
      let roll = this.next() * total;
      for (const item of items) {
        roll -= item.weight;
        if (roll <= 0) return item;
      }
      return items[items.length - 1];
    },
    get used() {
      return index;
    },
  };
}

/** 新游戏的种子：真的随机一次，之后全程可复现 */
export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}
