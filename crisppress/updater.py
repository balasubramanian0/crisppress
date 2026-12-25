from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from typing import Callable

from . import RELEASES_API_URL, __version__
from .models import UpdateInfo


def parse_version(tag: str) -> tuple[int, ...]:
    nums = [int(n) for n in re.findall(r"\d+", tag or "")]
    return tuple(nums) if nums else (0,)


def is_newer_version(remote_tag: str, current_version: str = __version__) -> bool:
    r = parse_version(remote_tag)
    c = parse_version(current_version)
    max_len = max(len(r), len(c))
    r_pad = r + (0,) * (max_len - len(r))
    c_pad = c + (0,) * (max_len - len(c))
    return r_pad > c_pad


def check_for_update(current_version: str = __version__) -> UpdateInfo:
    req = urllib.request.Request(
        RELEASES_API_URL,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": f"CrispPress/{current_version}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return UpdateInfo(state="error", message="Could not check updates right now.")

    tag = str(data.get("tag_name") or "").strip()
    clean_ver = tag.lstrip("vV")
    if not tag or not is_newer_version(tag, current_version):
        return UpdateInfo(
            state="up-to-date",
            version=current_version,
            message=f"Up to date (v{current_version})",
        )

    assets = data.get("assets") or []
    exe_asset = next(
        (
            a
            for a in assets
            if str(a.get("name", "")).lower().endswith(".exe")
            and "setup" not in str(a.get("name", "")).lower()
        ),
        None,
    )
    if exe_asset is None:
        exe_asset = next(
            (a for a in assets if str(a.get("name", "")).lower().endswith(".exe")),
            None,
        )

    if not exe_asset:
        return UpdateInfo(
            state="up-to-date",
            version=current_version,
            message=f"v{clean_ver} found, no Windows build attached yet.",
        )

    return UpdateInfo(
        state="available",
        version=clean_ver,
        download_url=str(exe_asset.get("browser_download_url") or ""),
        asset_name=str(exe_asset.get("name") or f"CrispPress-{clean_ver}.exe"),
        message=f"Update v{clean_ver} available",
    )


def download_update(
    info: UpdateInfo,
    on_progress: Callable[[int], None] | None = None,
) -> str:
    if not info.download_url:
        raise RuntimeError("Missing update download URL.")

    target = Path(tempfile.gettempdir()) / info.asset_name
    req = urllib.request.Request(
        info.download_url,
        headers={"User-Agent": f"CrispPress/{__version__}"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        total = int(resp.headers.get("Content-Length") or 0)
        downloaded = 0
        with target.open("wb") as out:
            while True:
                chunk = resp.read(256 * 1024)
                if not chunk:
                    break
                out.write(chunk)
                downloaded += len(chunk)
                if total > 0 and on_progress:
                    on_progress(min(100, round((downloaded / total) * 100)))

    if not target.is_file() or target.stat().st_size < 1024:
        raise RuntimeError("Downloaded update file is incomplete.")
    return str(target)


def apply_update_and_restart(new_exe_path: str) -> None:
    """Replaces the running Windows frozen executable cleanly via a detached helper script."""
    if sys.platform == "win32" and getattr(sys, "frozen", False):
        current_exe = Path(sys.executable).resolve()
        new_exe = Path(new_exe_path).resolve()
        bat = Path(tempfile.gettempdir()) / "crisppress_update.bat"
        bat.write_text(
            f'@echo off\r\n'
            f'timeout /t 2 /nobreak >nul\r\n'
            f'move /y "{new_exe}" "{current_exe}" >nul\r\n'
            f'start "" "{current_exe}"\r\n'
            f'del "%~f0"\r\n',
            encoding="utf-8",
        )
        subprocess.Popen(
            ["cmd.exe", "/c", str(bat)],
            creationflags=0x08000000 | 0x00000008,  # CREATE_NO_WINDOW | DETACHED_PROCESS
            close_fds=True,
        )
    elif sys.platform == "win32":
        os.startfile(new_exe_path)  # type: ignore[attr-defined]
    else:
        subprocess.Popen([new_exe_path], close_fds=True)
