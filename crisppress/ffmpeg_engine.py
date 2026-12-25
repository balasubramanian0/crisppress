from __future__ import annotations

import ctypes
import os
import re
import shutil
import subprocess
import sys
import threading
from pathlib import Path
from typing import Callable

from .models import EncoderInfo, EncodingSettings

# Windows process flags: full background speed + no black console popup
WIN_ABOVE_NORMAL_PRIORITY = 0x00008000
WIN_CREATE_NO_WINDOW = 0x08000000
ES_CONTINUOUS = 0x80000000
ES_SYSTEM_REQUIRED = 0x00000001

_DURATION_RE = re.compile(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)")
_VIDEO_RE = re.compile(r"Stream #.*?Video:.*?(\d{2,5})x(\d{2,5})")
_FPS_RE = re.compile(r"(\d+(?:\.\d+)?)\s*fps")
_AUDIO_RE = re.compile(r"Stream #.*?Audio:\s*([a-zA-Z0-9_]+)")


def find_ffmpeg_binary() -> str:
    """Finds system ffmpeg first, then falls back to imageio-ffmpeg's bundled binary."""
    system_ff = shutil.which("ffmpeg")
    if system_ff:
        return system_ff
    try:
        import imageio_ffmpeg  # type: ignore[import-untyped]

        return str(imageio_ffmpeg.get_ffmpeg_exe())
    except Exception:
        return "ffmpeg"


def _win_creation_flags(boost_priority: bool = True) -> int:
    if sys.platform != "win32":
        return 0
    flags = WIN_CREATE_NO_WINDOW
    if boost_priority:
        flags |= WIN_ABOVE_NORMAL_PRIORITY
    return flags


def set_sleep_prevention(enabled: bool) -> None:
    if sys.platform != "win32":
        return
    try:
        flag = (ES_CONTINUOUS | ES_SYSTEM_REQUIRED) if enabled else ES_CONTINUOUS
        ctypes.windll.kernel32.SetThreadExecutionState(flag)
    except Exception:
        pass


def parse_probe_stderr(stderr_text: str) -> dict[str, object]:
    duration = 0.0
    width = 1920
    height = 1080
    fps = 30
    audio_codec = ""

    m_dur = _DURATION_RE.search(stderr_text)
    if m_dur:
        duration = int(m_dur.group(1)) * 3600 + int(m_dur.group(2)) * 60 + float(m_dur.group(3))

    m_vid = _VIDEO_RE.search(stderr_text)
    if m_vid:
        width = int(m_vid.group(1))
        height = int(m_vid.group(2))
        tail = stderr_text[m_vid.end():m_vid.end() + 180]
        m_fps = _FPS_RE.search(tail)
        if m_fps:
            fps = max(1, round(float(m_fps.group(1))))

    m_aud = _AUDIO_RE.search(stderr_text)
    if m_aud:
        audio_codec = m_aud.group(1).lower()

    return {
        "duration": duration,
        "width": width,
        "height": height,
        "fps": fps,
        "audio_codec": audio_codec,
    }


def probe_video(file_path: str, ffmpeg_bin: str | None = None) -> dict[str, object]:
    ff = ffmpeg_bin or find_ffmpeg_binary()
    if not file_path or not Path(file_path).is_file():
        return {"duration": 0.0, "width": 1920, "height": 1080, "fps": 30, "audio_codec": ""}
    try:
        proc = subprocess.run(
            [ff, "-hide_banner", "-i", file_path],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=10,
            creationflags=_win_creation_flags(boost_priority=False),
        )
        return parse_probe_stderr(proc.stderr or "")
    except Exception:
        return {"duration": 0.0, "width": 1920, "height": 1080, "fps": 30, "audio_codec": ""}


def _test_encoder(ffmpeg_bin: str, encoder_id: str) -> bool:
    pix = "nv12" if encoder_id == "h264_qsv" else "yuv420p"
    cmd = [
        ffmpeg_bin,
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=1280x720:d=0.1",
        "-frames:v",
        "1",
        "-c:v",
        encoder_id,
        "-pix_fmt",
        pix,
        "-f",
        "null",
        "-",
    ]
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            timeout=4,
            creationflags=_win_creation_flags(boost_priority=False),
        )
        return proc.returncode == 0
    except Exception:
        return False


def detect_encoders(ffmpeg_bin: str | None = None) -> tuple[list[EncoderInfo], EncoderInfo]:
    """Tests real hardware GPU encoders and returns (available_list, fastest)."""
    ff = ffmpeg_bin or find_ffmpeg_binary()
    candidates = [
        EncoderInfo(id="h264_nvenc", label="NVIDIA NVENC GPU", short="NVENC GPU"),
        EncoderInfo(id="h264_qsv", label="Intel Quick Sync GPU", short="Intel QSV"),
        EncoderInfo(id="h264_amf", label="AMD AMF GPU", short="AMD GPU"),
    ]
    available: list[EncoderInfo] = []
    for cand in candidates:
        if _test_encoder(ff, cand.id):
            available.append(cand)

    cpu = EncoderInfo(id="libx264", label="CPU Multi-Core (x264)", short="CPU x264")
    available.append(cpu)
    return available, available[0]


def resolve_unique_output_path(input_path: str, output_folder: str, desired_filename: str) -> str:
    src = Path(input_path)
    folder = Path(output_folder).expanduser() if output_folder else src.parent
    folder.mkdir(parents=True, exist_ok=True)

    candidate = folder / desired_filename
    try:
        same = candidate.resolve() == src.resolve()
    except OSError:
        same = os.path.normcase(str(candidate)) == os.path.normcase(str(src))

    if same:
        candidate = folder / f"{candidate.stem}_compressed{candidate.suffix}"
    return str(candidate)


def build_ffmpeg_command(
    *,
    ffmpeg_bin: str,
    input_path: str,
    output_path: str,
    settings: EncodingSettings,
    encoder_id: str,
    source_meta: dict[str, object],
) -> list[str]:
    rf = str(int(settings.rf))
    src_h = int(source_meta.get("height", 1080) or 1080)
    src_fps = int(source_meta.get("fps", 30) or 30)
    src_audio = str(source_meta.get("audio_codec", "") or "").lower()

    cmd = [
        ffmpeg_bin,
        "-hide_banner",
        "-nostdin",
        "-y",
        "-i",
        input_path,
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
    ]

    vf: list[str] = []
    if settings.resolution == "1080p" and src_h > 1080:
        vf.append("scale=-2:'min(1080,ih)'")
    elif settings.resolution == "720p" and src_h > 720:
        vf.append("scale=-2:'min(720,ih)'")
    elif settings.resolution == "480p" and src_h > 480:
        vf.append("scale=-2:'min(480,ih)'")

    if settings.fps != "source":
        req_fps = int(settings.fps)
        if src_fps <= 0 or src_fps > req_fps + 1:
            vf.append(f"fps={req_fps}")

    if vf:
        cmd.extend(["-vf", ",".join(vf)])

    cmd.extend(["-c:v", encoder_id])
    if encoder_id == "h264_nvenc":
        cmd.extend(["-rc", "vbr", "-cq", rf, "-preset", "p5", "-b:v", "0", "-pix_fmt", "yuv420p"])
    elif encoder_id == "h264_qsv":
        cmd.extend(["-global_quality", rf, "-preset", "medium", "-pix_fmt", "nv12"])
    elif encoder_id == "h264_amf":
        cmd.extend(["-rc", "cqp", "-qp_i", rf, "-qp_p", rf, "-quality", "quality", "-pix_fmt", "yuv420p"])
    else:
        cmd.extend(["-crf", rf, "-preset", settings.speed_preset or "fast"])
        if settings.tune and settings.tune != "none":
            cmd.extend(["-tune", settings.tune])
        cmd.extend(["-pix_fmt", "yuv420p"])

    # Fast path: copy AAC audio directly on MP4 (zero CPU overhead, identical clarity)
    is_mp4 = settings.container == "mp4"
    if settings.audio_codec == "copy" or (is_mp4 and src_audio == "aac"):
        cmd.extend(["-c:a", "copy"])
    else:
        cmd.extend(["-c:a", "aac", "-b:a", f"{int(settings.audio_bitrate)}k"])
        if settings.audio_channels == "mono":
            cmd.extend(["-ac", "1"])
        elif settings.audio_channels == "stereo":
            cmd.extend(["-ac", "2"])

    if is_mp4:
        cmd.extend(["-movflags", "+faststart"])

    cmd.extend(["-progress", "pipe:1", "-nostats", output_path])
    return cmd


def parse_progress_line(line: str, state: dict[str, object]) -> bool:
    """Parses a key=value line from ffmpeg -progress pipe:1. Returns True on frame tick."""
    if "=" not in line:
        return False
    key, value = line.split("=", 1)
    key = key.strip()
    value = value.strip()
    if key in ("out_time_us", "out_time_ms"):
        try:
            micros = int(value)
            if micros > 0:
                state["processed_sec"] = micros / 1_000_000.0
                return True
        except ValueError:
            pass
    elif key == "speed":
        state["speed"] = value
    elif key == "fps":
        state["fps"] = value
    return False


ProgressCallback = Callable[[int, float, str, str, float], None]


def run_compression(
    *,
    ffmpeg_bin: str,
    input_path: str,
    output_path: str,
    settings: EncodingSettings,
    encoder_info: EncoderInfo,
    source_meta: dict[str, object],
    cancel_event: threading.Event,
    on_progress: ProgressCallback,
    on_process: Callable[[subprocess.Popen[str] | None], None] | None = None,
) -> tuple[str, int]:
    cmd = build_ffmpeg_command(
        ffmpeg_bin=ffmpeg_bin,
        input_path=input_path,
        output_path=output_path,
        settings=settings,
        encoder_id=encoder_info.id,
        source_meta=source_meta,
    )

    duration = float(source_meta.get("duration", 0.0) or 0.0)
    stderr_lines: list[str] = []

    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        bufsize=1,
        creationflags=_win_creation_flags(boost_priority=True),
    )
    if on_process:
        on_process(proc)

    def _drain_stderr() -> None:
        if not proc.stderr:
            return
        for raw in proc.stderr:
            stderr_lines.append(raw.rstrip())
            if len(stderr_lines) > 40:
                stderr_lines.pop(0)

    stderr_thread = threading.Thread(target=_drain_stderr, daemon=True)
    stderr_thread.start()

    prog_state: dict[str, object] = {"processed_sec": 0.0, "speed": "", "fps": ""}
    try:
        if proc.stdout:
            for line in proc.stdout:
                if cancel_event.is_set():
                    try:
                        proc.kill()
                    except OSError:
                        pass
                    break
                if parse_progress_line(line, prog_state):
                    processed = float(prog_state["processed_sec"])
                    speed_str = str(prog_state["speed"])
                    fps_str = str(prog_state["fps"])
                    pct = max(1, min(99, round((processed / duration) * 100))) if duration > 0 else 5
                    eta_sec = 0.0
                    speed_match = re.search(r"([\d.]+)", speed_str)
                    if duration > 0 and speed_match:
                        sp_val = float(speed_match.group(1))
                        if sp_val > 0.05:
                            eta_sec = max(0.0, (duration - processed) / sp_val)
                    on_progress(pct, processed, speed_str, fps_str, eta_sec)
        proc.wait()
        stderr_thread.join(timeout=2)
    finally:
        if on_process:
            on_process(None)

    if cancel_event.is_set():
        try:
            Path(output_path).unlink(missing_ok=True)
        except OSError:
            pass
        raise RuntimeError("CANCELLED")

    if proc.returncode == 0 and Path(output_path).is_file():
        size = Path(output_path).stat().st_size
        if size > 0:
            return output_path, size

    err_line = next(
        (ln for ln in reversed(stderr_lines) if re.search(r"error|invalid|cannot|failed|no such", ln, re.I)),
        f"FFmpeg exited with code {proc.returncode}",
    )
    raise RuntimeError(err_line)
