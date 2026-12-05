"""可复现随机数：只依赖 (seed, 抽取次数)，不保存内部状态。

和网页版 `src/game/rng.ts` 是同一套哈希，同一个种子得到同一串随机数，
所以存档读回来继续抽不会漂移。
"""

MASK = 0xFFFFFFFF


def mix32(x: int) -> int:
    t = x & MASK
    t = ((t ^ (t >> 16)) * 0x21F0AAAD) & MASK
    t = ((t ^ (t >> 15)) * 0x735A2D97) & MASK
    t = (t ^ (t >> 15)) & MASK
    return t


class Rng:
    """按索引取随机数：第 n 次抽样的值只由 (seed, n) 决定。"""

    def __init__(self, seed: int, start_calls: int = 0) -> None:
        self.seed = seed & MASK
        self.index = max(0, int(start_calls))

    @property
    def used(self) -> int:
        return self.index

    def _draw(self, index: int) -> float:
        a = mix32(self.seed ^ 0x9E3779B9)
        b = mix32(index + 0x85EBCA6B)
        return mix32(a ^ b) / 4294967296.0

    def next(self) -> float:
        value = self._draw(self.index)
        self.index += 1
        return value

    def chance(self, probability: float) -> bool:
        return self.next() < probability

    def randint(self, max_exclusive: int) -> int:
        if max_exclusive <= 1:
            return 0
        return int(self.next() * max_exclusive) % max_exclusive

    def pick(self, items):
        if not items:
            raise ValueError("pick: 空列表")
        return items[self.randint(len(items))]

    def weighted(self, items):
        """按 weight 抽一个。既支持带 .weight 的对象，也支持 {"weight": n} 的字典。"""
        if not items:
            raise ValueError("weighted: 空列表")

        def weight_of(item) -> float:
            if isinstance(item, dict):
                return float(item.get("weight", 1))
            return float(getattr(item, "weight", 1))

        total = sum(weight_of(item) for item in items)
        roll = self.next() * total
        for item in items:
            roll -= weight_of(item)
            if roll <= 0:
                return item
        return items[-1]
