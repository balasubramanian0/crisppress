from __future__ import annotations

from dataclasses import dataclass

from .models import EncodingSettings, VideoItem
from .presets import FPS_OPTIONS, RESOLUTION_OPTIONS, SPEED_PRESETS


@dataclass(frozen=True)
class SizeEstimate:
    est_bytes: float
    saved_bytes: float
    saved_pct: int
    video_kbps: int
    audio_kbps: int


def _infer_duration(size_bytes: int) -> float:
    return max(60.0, size_bytes / 550_000.0)


def estimate_output(item: VideoItem, settings: EncodingSettings) -> SizeEstimate:
    duration = max(10.0, item.duration or _infer_duration(item.size))
    source_size = max(1, item.size)

    speed_map = {s[0]: s[2] for s in SPEED_PRESETS}
    size_mult = speed_map.get(settings.speed_preset, 1.0)

    res_lookup = {r[0]: (r[2], r[3]) for r in RESOLUTION_OPTIONS}
    max_h, pixel_factor = res_lookup.get(settings.resolution, (1080, 1.0))

    fps_lookup = {f[0]: f[3] for f in FPS_OPTIONS}
    fps_factor = fps_lookup.get(settings.fps, 0.92)

    is_screen = settings.content_type == "screen"
    base_video_kbps = 360.0 if is_screen else 1850.0
    rf_mult = 2.0 ** ((25 - int(settings.rf)) / 6.2)

    src_h = item.height or 1080
    if max_h is not None and src_h < max_h:
        pixel_factor = (src_h / 1080.0) ** 1.35
    elif max_h is None:
        pixel_factor = min(2.2, (src_h / 1080.0) ** 1.45)

    tune_factor = 1.0
    if is_screen and settings.tune == "stillimage":
        tune_factor = 0.86
    elif is_screen and settings.tune == "animation":
        tune_factor = 0.92

    target_video_kbps = max(
        90.0,
        base_video_kbps * rf_mult * size_mult * pixel_factor * fps_factor * tune_factor,
    )

    if settings.audio_codec == "copy":
        audio_kbps = 160.0
    elif settings.audio_channels == "mono":
        audio_kbps = min(float(settings.audio_bitrate), 96.0)
    else:
        audio_kbps = float(settings.audio_bitrate)

    total_kbps = target_video_kbps + audio_kbps
    est_bytes = (total_kbps * 1000.0 * duration) / 8.0 * 1.015

    max_allowed = source_size * 0.92
    min_allowed = min(source_size * 0.04, 1_500_000.0)
    est_bytes = max(min_allowed, min(est_bytes, max_allowed))

    saved_bytes = max(0.0, source_size - est_bytes)
    saved_pct = int(round((saved_bytes / source_size) * 100))

    return SizeEstimate(
        est_bytes=est_bytes,
        saved_bytes=saved_bytes,
        saved_pct=saved_pct,
        video_kbps=round(target_video_kbps),
        audio_kbps=round(audio_kbps),
    )
