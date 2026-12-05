"""把剧本源 `tools/scenario.py` 导出成网页端读的 JSON。

项目只有网页端一个运行时，但剧本本身用 Python 声明式地写更好维护
（可以写辅助函数、做批量补全），所以保留这一层构建步骤：

    tools/scenario.py   ──本脚本──▶   game-frontend/src/game/data/scenario.json

改完剧本跑一次：

    python tools/build_scenario.py

导出后 TypeScript 侧（`src/game/data/script.ts`）只做类型化加载，不再有任何剧本内容。
"""

from __future__ import annotations

import json
import os
import sys

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)
sys.path.insert(0, TOOLS)

from scenario import SCENARIO  # noqa: E402

OUT = os.path.join(ROOT, "game-frontend", "src", "game", "data", "scenario.json")


def main() -> None:
    payload = json.dumps(SCENARIO, ensure_ascii=False, indent=2, sort_keys=False)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(payload)
        handle.write("\n")
    actions = len(SCENARIO["actions"])
    events = len(SCENARIO["events"])
    endings = len(SCENARIO["endings"])
    days = len(SCENARIO["days"])
    print("scenario.json 已生成：%d 天 / %d 张行动卡 / %d 个事件 / %d 个结局"
          % (days, actions, events, endings))
    print("  -> %s" % os.path.relpath(OUT, ROOT))


if __name__ == "__main__":
    main()
