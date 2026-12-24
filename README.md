# CrispPress

Bulk video compressor designed for crystal-clear class recordings, full background speed, and one-click Windows installation with in-app updates.

- **Windows Desktop App (Fastest — GPU + Multi-Core CPU):** [Download Latest Release](https://github.com/balasubramanian0/crisppress/releases/latest)
- **Web App:** https://crisppress-1001307667907.asia-south1.run.app

## Why the Windows Desktop App is Faster

- **Auto-Detected Hardware GPU Encoding:** Automatically tests and uses `NVIDIA NVENC`, `Intel Quick Sync (QSV)`, or `AMD AMF`, with native multi-core AVX2 `libx264` fallback.
- **Full Speed in the Background:** Runs `ffmpeg.exe` at Windows `AboveNormal` priority with `backgroundThrottling: false` and sleep prevention so Windows 11 Efficiency Mode doesn't slow it down when minimized.
- **Direct Disk Access & No Size Limits:** Compresses 2 GB–10 GB+ recordings straight to your **Save As** folder while keeping original filenames by default.
- **In-App Updates:** Click **Check Updates** in the top bar anytime a new release is published on GitHub.

## Building

```bash
# Web UI
bun install
bun run build
npm start

# Windows Desktop Installer (runs automatically via GitHub Actions on v* tags)
cd desktop
npm install
npm run dist:win
```
