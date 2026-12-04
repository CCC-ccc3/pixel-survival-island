"""存档：一个账号一份 JSON，存在项目目录下，删掉即重置。"""

from __future__ import annotations

import json
import os
from typing import Optional

from .state import GameState

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAVE_PATH = os.path.join(BASE, "save.json")


def save_state(state: GameState) -> None:
    try:
        with open(SAVE_PATH, "w", encoding="utf-8") as fh:
            json.dump(state.to_dict(), fh, ensure_ascii=False)
    except OSError:
        pass


def load_state() -> Optional[GameState]:
    if not os.path.exists(SAVE_PATH):
        return None
    try:
        with open(SAVE_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        state = GameState.from_dict(data)
    except (OSError, ValueError, TypeError):
        return None
    if state.phase == "ending":
        return None
    return state


def clear_save() -> None:
    if os.path.exists(SAVE_PATH):
        try:
            os.remove(SAVE_PATH)
        except OSError:
            pass
