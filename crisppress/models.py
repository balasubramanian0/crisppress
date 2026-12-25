from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class EncodingSettings:
    preset_id: str = "lecture-sharp-1080"
    content_type: str = "screen"  # "screen" | "camera"
    container: str = "mp4"        # "mp4" | "mkv"
    encoder: str = "auto"         # "auto" | "h264_nvenc" | "h264_qsv" | "h264_amf" | "libx264"
    rf: int = 25
    speed_preset: str = "fast"
    tune: str = "stillimage"
    resolution: str = "1080p"     # "source" | "1080p" | "720p" | "480p"
    fps: str = "30"               # "source" | "30" | "24" | "15"
    audio_codec: str = "aac"      # "aac" | "copy"
    audio_bitrate: int = 96
    audio_channels: str = "mono"  # "mono" | "stereo" | "source"
    prevent_sleep: bool = True

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> "EncodingSettings":
        if not isinstance(data, dict):
            return cls()
        valid = {k: v for k, v in data.items() if k in cls.__dataclass_fields__}
        return cls(**valid)

    def copy(self, **updates: Any) -> "EncodingSettings":
        merged = self.to_dict()
        merged.update(updates)
        return EncodingSettings(**merged)


@dataclass(frozen=True)
class EncoderInfo:
    id: str
    label: str
    short: str


@dataclass
class VideoItem:
    id: str
    name: str
    size: int
    file_path: str = ""
    custom_output_name: str = ""
    duration: float = 0.0
    width: int = 1920
    height: int = 1080
    fps: int = 30
    audio_codec: str = ""
    is_sample: bool = False
    status: str = "queued"  # "queued" | "encoding" | "done" | "error"
    progress: int = 0
    status_note: str = ""
    used_engine: str = ""
    output_file_path: str = ""
    actual_size: int | None = None
    error: str = ""
    override: dict[str, Any] = field(default_factory=dict)

    def effective_settings(self, master: EncodingSettings, master_locked: bool) -> EncodingSettings:
        if master_locked or not self.override:
            return master
        return master.copy(**self.override)


@dataclass
class UpdateInfo:
    state: str = "idle"  # "idle" | "checking" | "available" | "up-to-date" | "downloading" | "ready" | "error"
    version: str = ""
    download_url: str = ""
    asset_name: str = ""
    downloaded_path: str = ""
    percent: int = 0
    message: str = ""
