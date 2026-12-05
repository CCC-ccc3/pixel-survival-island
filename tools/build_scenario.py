"""把唯一的剧本源 `game/scenario.py` 导出成网页版读的 JSON。

网页版（TypeScript）与桌面版（Python）共用同一份剧本：
  Python 直接 import game.scenario
  TS      import src/game/data/scenario.json   ← 本脚本生成

改完剧本跑一次：
    python tools/build_scenario.py
"""

from __future__ import annotations

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from game.scenario import SCENARIO  # noqa: E402

OUT = os.path.join(ROOT, "game-frontend", "src", "game", "data", "scenario.json")


def main() -> None:
    payload = json.dumps(SCENARIO, ensure_ascii=False, indent=2, sort_keys=False)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(payload)
        handle.write("\n")
    actions = len(SCENARIO["actions"])
    events = len(SCENARIO["events"])
    days = len(SCENARIO["days"])
    print("scenario.json 已生成：%d 天 / %d 张行动卡 / %d 个事件" % (days, actions, events))
    print("  -> %s" % os.path.relpath(OUT, ROOT))


if __name__ == "__main__":
    main()
