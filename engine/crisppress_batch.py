#!/usr/bin/env python3
"""
CrispPress Turbo Local Batch Engine (Zero Dependencies)
-------------------------------------------------------
Compresses an entire folder of Snipping Tool / screen-recorded classes using
one locked HandBrake-equivalent profile at full background CPU/GPU speed.

Usage:
    python engine/crisppress_batch.py "C:/Videos/Classes" -o "D:/Compressed Classes"
    python engine/crisppress_batch.py "C:/Videos/Classes" --rf 25 --encoder libx264 --res 1080p
"""

import argparse
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

VIDEO_EXTS = {".mp4", ".mkv", ".mov", ".avi", ".webm", ".m4v"}


def human_size(num: float) -> str:
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if num < 1024.0:
            return f"{num:.2f} {unit}" if unit in ("GB", "TB") else f"{num:.1f} {unit}"
        num /= 1024.0
    return f"{num:.2f} PB"


def build_command(src: Path, dst: Path, args: argparse.Namespace) -> list[str]:
    cmd = ["ffmpeg", "-hide_banner", "-y", "-i", str(src)]

    vf = []
    if args.res == "1080p":
        vf.append("scale=-2:'min(1080,ih)'")
    elif args.res == "720p":
        vf.append("scale=-2:'min(720,ih)'")
    elif args.res == "480p":
        vf.append("scale=-2:'min(480,ih)'")

    if args.fps != "source":
        vf.append(f"fps={args.fps}")

    if vf:
        cmd += ["-vf", ",".join(vf)]

    cmd += ["-c:v", args.encoder]
    if args.encoder in ("libx264", "libx265"):
        cmd += ["-crf", str(args.rf), "-preset", args.preset]
        if args.tune != "none" and args.encoder == "libx264":
            cmd += ["-tune", args.tune]
        cmd += ["-pix_fmt", "yuv420p"]
    elif args.encoder in ("h264_nvenc", "hevc_nvenc"):
        cmd += ["-rc", "vbr", "-cq", str(args.rf), "-preset", "p5", "-b:v", "0", "-pix_fmt", "yuv420p"]
    elif args.encoder == "h264_qsv":
        cmd += ["-global_quality", str(args.rf), "-preset", "medium", "-pix_fmt", "nv12"]
    elif args.encoder == "h264_amf":
        cmd += ["-rc", "cqp", "-qp_i", str(args.rf), "-qp_p", str(args.rf), "-quality", "balanced"]

    if args.encoder in ("libx265", "hevc_nvenc") and args.container == "mp4":
        cmd += ["-tag:v", "hvc1"]

    if args.audio_codec == "copy":
        cmd += ["-c:a", "copy"]
    else:
        cmd += ["-c:a", "aac", "-b:a", f"{args.audio_bitrate}k"]
        if args.channels == "mono":
            cmd += ["-ac", "1"]
        elif args.channels == "stereo":
            cmd += ["-ac", "2"]

    if args.container == "mp4":
        cmd += ["-movflags", "+faststart"]

    cmd.append(str(dst))
    return cmd


def priority_kwargs(priority: str) -> dict:
    if os.name == "nt":
        # Windows creation flags prevent EcoQoS background throttling
        flags = {
            "high": 0x00000080,         # HIGH_PRIORITY_CLASS
            "abovenormal": 0x00008000,  # ABOVE_NORMAL_PRIORITY_CLASS
            "normal": 0x00000020,       # NORMAL_PRIORITY_CLASS
        }
        return {"creationflags": flags.get(priority, 0x00008000)}
    return {}


def main() -> int:
    parser = argparse.ArgumentParser(description="CrispPress Turbo Local Batch Compressor")
    parser.add_argument("source", help="Folder containing recorded videos or a single video file")
    parser.add_argument("-o", "--output", default="CrispPress_Output", help="Destination folder")
    parser.add_argument("--encoder", default="libx264", help="libx264, libx265, h264_nvenc, hevc_nvenc, h264_qsv, h264_amf")
    parser.add_argument("--rf", type=int, default=25, help="Constant quality RF/CRF (default: 25)")
    parser.add_argument("--preset", default="fast", help="Speed preset (ultrafast..slow)")
    parser.add_argument("--tune", default="stillimage", help="stillimage, animation, film, fastdecode, none")
    parser.add_argument("--res", default="1080p", choices=["source", "1080p", "720p", "480p"])
    parser.add_argument("--fps", default="30", choices=["source", "30", "24", "15"])
    parser.add_argument("--container", default="mp4", choices=["mp4", "mkv"])
    parser.add_argument("--audio-codec", default="aac", choices=["aac", "copy"])
    parser.add_argument("--audio-bitrate", type=int, default=96)
    parser.add_argument("--channels", default="mono", choices=["mono", "stereo", "source"])
    parser.add_argument("--suffix", default="_compressed", help="Suffix added before file extension")
    parser.add_argument("--priority", default="abovenormal", choices=["normal", "abovenormal", "high"])
    args = parser.parse_args()

    if shutil.which("ffmpeg") is None:
        print("Error: ffmpeg not found on PATH.")
        print("  Windows: winget install Gyan.FFmpeg")
        print("  macOS  : brew install ffmpeg")
        print("  Linux  : sudo apt install ffmpeg")
        return 1

    src_path = Path(args.source).expanduser().resolve()
    out_dir = Path(args.output).expanduser().resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    if src_path.is_file():
        files = [src_path]
    elif src_path.is_dir():
        files = sorted(p for p in src_path.iterdir() if p.is_file() and p.suffix.lower() in VIDEO_EXTS)
    else:
        print(f"Error: source not found: {src_path}")
        return 1

    if not files:
        print(f"No video files found in {src_path}")
        return 0

    print("=" * 60)
    print(f"CrispPress Turbo Engine | {len(files)} video(s)")
    print(f"Profile : {args.encoder} | RF {args.rf} | {args.preset} | {args.res} | {args.fps}fps")
    print(f"Audio   : {args.audio_codec} {'' if args.audio_codec == 'copy' else f'{args.audio_bitrate}k {args.channels}'}")
    print(f"Priority: {args.priority} (no background slowdown)")
    print(f"Output  : {out_dir}")
    print("=" * 60)

    total_in = 0
    total_out = 0
    started = time.time()

    for idx, f in enumerate(files, 1):
        dst = out_dir / f"{f.stem}{args.suffix}.{args.container}"
        if dst.resolve() == f.resolve():
            dst = out_dir / f"{f.stem}_compressed.{args.container}"

        in_size = f.stat().st_size
        print(f"\n[{idx}/{len(files)}] {f.name} ({human_size(in_size)})")
        cmd = build_command(f, dst, args)
        res = subprocess.run(cmd, **priority_kwargs(args.priority))
        if res.returncode == 0 and dst.exists():
            out_size = dst.stat().st_size
            total_in += in_size
            total_out += out_size
            pct = (1 - out_size / max(1, in_size)) * 100
            print(f"   -> Done: {human_size(out_size)} ({pct:.1f}% smaller)")
        else:
            print(f"   -> Failed (exit {res.returncode})")

    elapsed = time.time() - started
    if total_in > 0:
        saved = total_in - total_out
        pct = (saved / total_in) * 100
        print("\n" + "=" * 60)
        print(f"Complete in {elapsed / 60:.1f} min")
        print(f"{human_size(total_in)} -> {human_size(total_out)}  (Saved {human_size(saved)} / {pct:.1f}%)")
        print("=" * 60)

    return 0


if __name__ == "__main__":
    sys.exit(main())
