from __future__ import annotations

import math
import re
import uuid

from .models import EncodingSettings

_INVALID_FILENAME_CHARS = re.compile(r'[<>:"/\\|?*]+')


def format_bytes(num_bytes: float) -> str:
    if not num_bytes or num_bytes <= 0 or not math.isfinite(num_bytes):
        return "0 B"
    units = ("B", "KB", "MB", "GB", "TB")
    idx = min(int(math.log(num_bytes, 1024)), len(units) - 1)
    value = num_bytes / (1024 ** idx)
    if idx >= 3:
        return f"{value:.2f} {units[idx]}"
    if idx == 2:
        return f"{value:.0f} {units[idx]}" if value >= 100 else f"{value:.1f} {units[idx]}"
    return f"{round(value)} {units[idx]}"


def format_duration(seconds: float) -> str:
    if not seconds or seconds <= 0 or not math.isfinite(seconds):
        return "0:00"
    total = int(round(seconds))
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    if h > 0:
        return f"{h}:{m:02d}:{s:02d}"
    return f"{m}:{s:02d}"


def format_eta(seconds: float) -> str:
    if not seconds or seconds <= 0 or not math.isfinite(seconds):
        return "—"
    if seconds < 60:
        return f"{max(1, round(seconds))}s"
    m, s = divmod(int(round(seconds)), 60)
    if m < 60:
        return f"{m}m {s:02d}s"
    h, m = divmod(m, 60)
    return f"{h}h {m}m"


def strip_extension(filename: str) -> str:
    idx = filename.rfind(".")
    return filename[:idx] if idx > 0 else filename


def build_output_filename(
    source_name: str,
    settings: EncodingSettings,
    custom_base_name: str = "",
) -> str:
    """Keeps the exact original base name unless the user explicitly renames it."""
    raw = custom_base_name.strip() if custom_base_name and custom_base_name.strip() else strip_extension(source_name)
    base = _INVALID_FILENAME_CHARS.sub("_", strip_extension(raw)).strip() or "output"
    ext = "mkv" if settings.container == "mkv" else "mp4"
    return f"{base}.{ext}"


def uid() -> str:
    return f"vid_{uuid.uuid4().hex[:10]}"
