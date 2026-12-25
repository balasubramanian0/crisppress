from __future__ import annotations

import subprocess
import threading

from PySide6.QtCore import QThread, Signal

from .ffmpeg_engine import (
    detect_encoders,
    probe_video,
    resolve_unique_output_path,
    run_compression,
    set_sleep_prevention,
)
from .format_utils import build_output_filename
from .models import EncoderInfo, EncodingSettings, UpdateInfo, VideoItem
from .updater import check_for_update, download_update


class EncoderDetectWorker(QThread):
    finished_detect = Signal(list, object)

    def __init__(self, ffmpeg_bin: str) -> None:
        super().__init__()
        self._ffmpeg_bin = ffmpeg_bin

    def run(self) -> None:
        available, fastest = detect_encoders(self._ffmpeg_bin)
        self.finished_detect.emit(available, fastest)


class ProbeWorker(QThread):
    probed = Signal(str, dict)

    def __init__(self, items: list[tuple[str, str]], ffmpeg_bin: str) -> None:
        super().__init__()
        self._items = items
        self._ffmpeg_bin = ffmpeg_bin

    def run(self) -> None:
        for item_id, file_path in self._items:
            meta = probe_video(file_path, self._ffmpeg_bin)
            self.probed.emit(item_id, meta)


class CompressQueueWorker(QThread):
    item_started = Signal(str, str)
    item_progress = Signal(str, int, float, float, str, str, float, str)
    item_done = Signal(str, str, int, str)
    item_error = Signal(str, str)
    item_cancelled = Signal(str)
    queue_finished = Signal(bool)

    def __init__(
        self,
        *,
        jobs: list[tuple[VideoItem, EncodingSettings]],
        output_folder: str,
        ffmpeg_bin: str,
        available_encoders: list[EncoderInfo],
        fastest_encoder: EncoderInfo,
        prevent_sleep: bool,
    ) -> None:
        super().__init__()
        self._jobs = jobs
        self._output_folder = output_folder
        self._ffmpeg_bin = ffmpeg_bin
        self._available = available_encoders
        self._fastest = fastest_encoder
        self._prevent_sleep = prevent_sleep
        self._cancel_event = threading.Event()
        self._active_proc: subprocess.Popen[str] | None = None

    def cancel(self) -> None:
        self._cancel_event.set()
        proc = self._active_proc
        if proc is not None:
            try:
                proc.kill()
            except OSError:
                pass

    def _set_proc(self, proc: subprocess.Popen[str] | None) -> None:
        self._active_proc = proc

    def _pick_encoder(self, settings: EncodingSettings) -> EncoderInfo:
        if settings.encoder and settings.encoder != "auto":
            for enc in self._available:
                if enc.id == settings.encoder:
                    return enc
        return self._fastest

    def run(self) -> None:
        if self._prevent_sleep:
            set_sleep_prevention(True)

        try:
            for item, settings in self._jobs:
                if self._cancel_event.is_set():
                    break

                chosen = self._pick_encoder(settings)
                desired_name = build_output_filename(item.name, settings, item.custom_output_name)
                output_path = resolve_unique_output_path(item.file_path, self._output_folder, desired_name)

                meta = {
                    "duration": item.duration,
                    "width": item.width,
                    "height": item.height,
                    "fps": item.fps,
                    "audio_codec": item.audio_codec,
                }
                if meta["duration"] <= 0:
                    meta = probe_video(item.file_path, self._ffmpeg_bin)

                self.item_started.emit(item.id, chosen.short)
                duration_val = float(meta.get("duration", 0.0) or 0.0)

                def _emit_prog(
                    pct: int,
                    processed: float,
                    speed: str,
                    fps: str,
                    eta: float,
                    _id: str = item.id,
                    _dur: float = duration_val,
                    _eng: str = chosen.short,
                ) -> None:
                    self.item_progress.emit(_id, pct, processed, _dur, speed, fps, eta, _eng)

                try:
                    out_path, out_size = run_compression(
                        ffmpeg_bin=self._ffmpeg_bin,
                        input_path=item.file_path,
                        output_path=output_path,
                        settings=settings,
                        encoder_info=chosen,
                        source_meta=meta,
                        cancel_event=self._cancel_event,
                        on_progress=_emit_prog,
                        on_process=self._set_proc,
                    )
                    self.item_done.emit(item.id, out_path, out_size, chosen.short)
                except RuntimeError as exc:
                    if str(exc) == "CANCELLED" or self._cancel_event.is_set():
                        self.item_cancelled.emit(item.id)
                        break
                    # Seamless fallback from GPU encoder to native multi-core CPU x264
                    if chosen.id != "libx264":
                        cpu = EncoderInfo(id="libx264", label="CPU Multi-Core (x264)", short="CPU x264")
                        self.item_started.emit(item.id, cpu.short)
                        try:
                            out_path, out_size = run_compression(
                                ffmpeg_bin=self._ffmpeg_bin,
                                input_path=item.file_path,
                                output_path=output_path,
                                settings=settings,
                                encoder_info=cpu,
                                source_meta=meta,
                                cancel_event=self._cancel_event,
                                on_progress=lambda p, pr, sp, fp, et, _id=item.id, _d=duration_val: self.item_progress.emit(
                                    _id, p, pr, _d, sp, fp, et, cpu.short
                                ),
                                on_process=self._set_proc,
                            )
                            self.item_done.emit(item.id, out_path, out_size, cpu.short)
                            continue
                        except RuntimeError as cpu_exc:
                            if str(cpu_exc) == "CANCELLED" or self._cancel_event.is_set():
                                self.item_cancelled.emit(item.id)
                                break
                            self.item_error.emit(item.id, str(cpu_exc))
                            continue
                    self.item_error.emit(item.id, str(exc))
        finally:
            if self._prevent_sleep:
                set_sleep_prevention(False)
            self.queue_finished.emit(self._cancel_event.is_set())


class UpdateCheckWorker(QThread):
    result = Signal(object)

    def run(self) -> None:
        self.result.emit(check_for_update())


class UpdateDownloadWorker(QThread):
    progress = Signal(int)
    completed = Signal(str)
    failed = Signal(str)

    def __init__(self, info: UpdateInfo) -> None:
        super().__init__()
        self._info = info

    def run(self) -> None:
        try:
            path = download_update(self._info, on_progress=self.progress.emit)
            self.completed.emit(path)
        except Exception as exc:
            self.failed.emit(str(exc))
