# CrispPress

**100% Python 3.13 bulk video compressor** built for crystal-clear class recordings, full background speed, and automatic GPU acceleration.

- **Windows App (Latest Pure Python Release):** [Download from GitHub Releases](https://github.com/balasubramanian0/crisppress/releases/latest)

## Features

- **100% Python (`PySide6` + `imageio-ffmpeg`):** Clean, modular pure Python codebase with bundled `ffmpeg.exe` (no manual installs required).
- **Hardware GPU Auto-Detection:** Tests and selects the fastest available encoder (`NVIDIA NVENC`, `Intel Quick Sync QSV`, `AMD AMF`), falling back seamlessly to multi-core AVX2 `CPU x264`.
- **Full Speed in the Background:** Launches FFmpeg at Windows `AboveNormal` priority (`CREATE_NO_WINDOW`) with sleep prevention so minimizing the app never slows down compression.
- **Master Profile Lock:** Set your preset and RF quality (default **RF 25**) once and apply it consistently to every video in the batch.
- **Original Filenames Preserved:** Output files keep their exact original name by default; click **Edit** on any row to rename or customize quality.
- **AAC Audio Direct Copy:** Zero audio re-encoding overhead on MP4 recordings that already use AAC.
- **In-App Updates:** Click **Check Updates** in the top bar anytime a new release is pushed to GitHub.

## Run From Source (Python 3.12 / 3.13)

```bash
pip install -r requirements.txt
python main.py
```

## Run Tests

```bash
python -m unittest discover -s tests -v
```
