from __future__ import annotations

import unittest

from crisppress.estimator import estimate_output
from crisppress.ffmpeg_engine import (
    build_ffmpeg_command,
    parse_probe_stderr,
    parse_progress_line,
)
from crisppress.format_utils import build_output_filename, format_bytes, format_duration
from crisppress.models import EncodingSettings, VideoItem
from crisppress.updater import is_newer_version, parse_version


class CrispPressCoreTests(unittest.TestCase):
    def test_default_output_filename_keeps_original(self) -> None:
        settings = EncodingSettings()
        self.assertEqual(
            build_output_filename("DSA_Module_04_Graphs.mp4", settings),
            "DSA_Module_04_Graphs.mp4",
        )
        self.assertEqual(
            build_output_filename("DSA_Module_04_Graphs.mp4", settings, "Renamed_Lecture"),
            "Renamed_Lecture.mp4",
        )
        mkv = settings.copy(container="mkv")
        self.assertEqual(build_output_filename("Class.mp4", mkv), "Class.mkv")

    def test_estimator_shrinks_screen_recording_significantly(self) -> None:
        item = VideoItem(
            id="t1",
            name="Class.mp4",
            size=int(2.5 * 1024**3),
            duration=5400,
            width=1920,
            height=1080,
        )
        est = estimate_output(item, EncodingSettings())
        self.assertGreaterEqual(est.saved_pct, 80)
        self.assertLess(est.est_bytes, item.size)

    def test_build_ffmpeg_command_copies_aac_audio_on_mp4(self) -> None:
        cmd = build_ffmpeg_command(
            ffmpeg_bin="ffmpeg",
            input_path="in.mp4",
            output_path="out.mp4",
            settings=EncodingSettings(encoder="h264_nvenc", rf=25, resolution="1080p", fps="30"),
            encoder_id="h264_nvenc",
            source_meta={"height": 1080, "fps": 60, "audio_codec": "aac"},
        )
        self.assertIn("h264_nvenc", cmd)
        self.assertIn("copy", cmd)
        self.assertIn("+faststart", cmd)
        self.assertIn("fps=30", " ".join(cmd))

    def test_parse_probe_stderr(self) -> None:
        sample = (
            "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'class.mp4':\n"
            "  Duration: 01:30:12.50, start: 0.000000, bitrate: 3800 kb/s\n"
            "  Stream #0:0[0x1]: Video: h264 (High), yuv420p, 1920x1080, 60 fps, 60 tbr\n"
            "  Stream #0:1[0x2]: Audio: aac (LC), 48000 Hz, stereo, fltp, 128 kb/s\n"
        )
        meta = parse_probe_stderr(sample)
        self.assertEqual(meta["width"], 1920)
        self.assertEqual(meta["height"], 1080)
        self.assertEqual(meta["fps"], 60)
        self.assertEqual(meta["audio_codec"], "aac")
        self.assertAlmostEqual(float(meta["duration"]), 5412.5, places=1)

    def test_parse_progress_line(self) -> None:
        state: dict[str, object] = {"processed_sec": 0.0, "speed": "", "fps": ""}
        self.assertFalse(parse_progress_line("speed=4.2x", state))
        self.assertEqual(state["speed"], "4.2x")
        self.assertTrue(parse_progress_line("out_time_us=120000000", state))
        self.assertEqual(state["processed_sec"], 120.0)

    def test_version_comparison(self) -> None:
        self.assertEqual(parse_version("v2.1.0"), (2, 1, 0))
        self.assertTrue(is_newer_version("v2.1.0", "2.0.0"))
        self.assertFalse(is_newer_version("v2.0.0", "2.0.0"))
        self.assertFalse(is_newer_version("v1.9.9", "2.0.0"))

    def test_formatters(self) -> None:
        self.assertEqual(format_duration(5412), "1:30:12")
        self.assertEqual(format_bytes(1024**3 * 2.5), "2.50 GB")


if __name__ == "__main__":
    unittest.main()
