from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .models import EncodingSettings

PREFS_DIR = Path.home() / ".crisppress"
PREFS_FILE = PREFS_DIR / "prefs.json"


def default_output_folder() -> str:
    videos = Path.home() / "Videos" / "CrispPress"
    return str(videos)


def load_prefs() -> tuple[EncodingSettings, bool, str]:
    try:
        if PREFS_FILE.is_file():
            data: dict[str, Any] = json.loads(PREFS_FILE.read_text(encoding="utf-8"))
            settings = EncodingSettings.from_dict(data.get("settings"))
            master_locked = bool(data.get("master_locked", True))
            output_folder = str(data.get("output_folder") or default_output_folder())
            return settings, master_locked, output_folder
    except (OSError, ValueError, TypeError):
        pass
    return EncodingSettings(), True, default_output_folder()


def save_prefs(settings: EncodingSettings, master_locked: bool, output_folder: str) -> None:
    try:
        PREFS_DIR.mkdir(parents=True, exist_ok=True)
        payload = {
            "settings": settings.to_dict(),
            "master_locked": master_locked,
            "output_folder": output_folder,
        }
        PREFS_FILE.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    except OSError:
        pass
