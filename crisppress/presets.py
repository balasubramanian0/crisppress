from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from .models import VideoItem


@dataclass(frozen=True)
class Preset:
    id: str
    name: str
    tag: str
    badge_type: str
    description: str
    settings: dict[str, Any]


PRESETS: list[Preset] = [
    Preset(
        id="lecture-sharp-1080",
        name="Lecture Sharp 1080p30",
        tag="Recommended",
        badge_type="amber",
        description="Clear text & slides for class recordings with huge size savings.",
        settings={
            "container": "mp4",
            "rf": 25,
            "speed_preset": "fast",
            "tune": "stillimage",
            "resolution": "1080p",
            "fps": "30",
            "audio_codec": "aac",
            "audio_bitrate": 96,
            "audio_channels": "mono",
        },
    ),
    Preset(
        id="fast-1080p30",
        name="Fast 1080p30",
        tag="Balanced",
        badge_type="neutral",
        description="Smooth 1080p playback with H.264 RF 25 and stereo audio.",
        settings={
            "container": "mp4",
            "rf": 25,
            "speed_preset": "fast",
            "tune": "none",
            "resolution": "1080p",
            "fps": "30",
            "audio_codec": "aac",
            "audio_bitrate": 128,
            "audio_channels": "stereo",
        },
    ),
    Preset(
        id="fast-720p30",
        name="Fast 720p30",
        tag="Smaller",
        badge_type="neutral",
        description="Faster compression and compact 720p file size.",
        settings={
            "container": "mp4",
            "rf": 25,
            "speed_preset": "fast",
            "tune": "none",
            "resolution": "720p",
            "fps": "30",
            "audio_codec": "aac",
            "audio_bitrate": 128,
            "audio_channels": "stereo",
        },
    ),
    Preset(
        id="lecture-tiny-720",
        name="Lecture Tiny 720p24",
        tag="Smallest Size",
        badge_type="emerald",
        description="Maximum space savings while keeping slides readable.",
        settings={
            "container": "mp4",
            "rf": 28,
            "speed_preset": "fast",
            "tune": "stillimage",
            "resolution": "720p",
            "fps": "24",
            "audio_codec": "aac",
            "audio_bitrate": 64,
            "audio_channels": "mono",
        },
    ),
    Preset(
        id="archive-master-1080",
        name="High Quality 1080p",
        tag="Sharpest",
        badge_type="neutral",
        description="Higher clarity for keeping permanent master recordings.",
        settings={
            "container": "mp4",
            "rf": 21,
            "speed_preset": "medium",
            "tune": "none",
            "resolution": "1080p",
            "fps": "source",
            "audio_codec": "aac",
            "audio_bitrate": 160,
            "audio_channels": "stereo",
        },
    ),
    Preset(
        id="fast-480p30",
        name="Quick Share 480p30",
        tag="Mobile",
        badge_type="neutral",
        description="Tiny files for sending clips quickly over chat or mobile.",
        settings={
            "container": "mp4",
            "rf": 26,
            "speed_preset": "veryfast",
            "tune": "stillimage",
            "resolution": "480p",
            "fps": "30",
            "audio_codec": "aac",
            "audio_bitrate": 64,
            "audio_channels": "mono",
        },
    ),
]

SPEED_PRESETS: list[tuple[str, str, float, float]] = [
    ("ultrafast", "Ultra Fast", 1.45, 2.6),
    ("superfast", "Super Fast", 1.28, 2.0),
    ("veryfast", "Very Fast", 1.15, 1.55),
    ("faster", "Faster", 1.07, 1.25),
    ("fast", "Fast (Recommended)", 1.0, 1.0),
    ("medium", "Medium", 0.9, 0.68),
    ("slow", "Slow (Smallest size)", 0.8, 0.4),
]

TUNE_OPTIONS: list[tuple[str, str]] = [
    ("none", "None"),
    ("stillimage", "Still Image (Slides & Notes)"),
    ("animation", "Animation (Code & Screen)"),
    ("film", "Film (Live Camera)"),
    ("fastdecode", "Fast Decode"),
]

RESOLUTION_OPTIONS: list[tuple[str, str, int | None, float]] = [
    ("source", "Same as Source", None, 1.0),
    ("1080p", "1080p (1920x1080 max)", 1080, 1.0),
    ("720p", "720p (1280x720 max)", 720, 0.56),
    ("480p", "480p (854x480 max)", 480, 0.29),
]

FPS_OPTIONS: list[tuple[str, str, int | None, float]] = [
    ("source", "Same as Source", None, 1.0),
    ("30", "30 fps", 30, 0.92),
    ("24", "24 fps", 24, 0.80),
    ("15", "15 fps", 15, 0.62),
]

AUDIO_BITRATES: list[int] = [64, 96, 128, 160, 192]

VIDEO_EXTENSIONS = (".mp4", ".mkv", ".mov", ".avi", ".webm", ".m4v", ".wmv", ".flv")


def describe_rf(rf: int) -> str:
    if rf <= 18:
        return "Archival"
    if rf <= 21:
        return "Very High"
    if rf <= 23:
        return "Balanced"
    if rf <= 26:
        return "Lecture Crisp"
    if rf <= 30:
        return "Compact"
    return "Aggressive"


def build_sample_items() -> list[VideoItem]:
    gb = 1024 ** 3
    return [
        VideoItem(
            id="sample-1",
            name="DSA_Module_04_Graphs_Trees.mp4",
            size=int(2.84 * gb),
            duration=5820,
            width=1920,
            height=1080,
            fps=60,
            is_sample=True,
        ),
        VideoItem(
            id="sample-2",
            name="System_Design_Caching_Redis.mp4",
            size=int(2.16 * gb),
            duration=4680,
            width=1920,
            height=1080,
            fps=30,
            is_sample=True,
        ),
        VideoItem(
            id="sample-3",
            name="SQL_Joins_Indexing_Lab.mp4",
            size=int(1.92 * gb),
            duration=4140,
            width=1920,
            height=1080,
            fps=60,
            is_sample=True,
        ),
        VideoItem(
            id="sample-4",
            name="Cloud_Networking_Revision.mp4",
            size=int(2.48 * gb),
            duration=5160,
            width=2560,
            height=1440,
            fps=60,
            is_sample=True,
        ),
    ]
