# CrispPress

**Bulk video compression studio engineered for crystal-clear class recordings and full-speed background encoding.**

CrispPress analyzes and builds upon HandBrake's proven encoding presets (`Fast 1080p30`, `Fast 720p30`, `H.264 RF 25`, `H.265`, AAC audio) while solving the two biggest frustrations when compressing large Snipping Tool class recordings:

1. **Master Profile Lock (Constant Bulk Settings):** Drop 10+ recorded classes at once and lock one preset, quality (RF), resolution, and audio profile across the entire batch — no more re-selecting settings for every video.
2. **Full Speed in the Background:** Windows 11 Efficiency Mode (EcoQoS) throttles minimized desktop encoders like HandBrake. CrispPress's **Turbo Engine** scripts launch native FFmpeg at `AboveNormal` / `High` priority with optional sleep prevention and hardware GPU options (`NVENC`, `Intel QSV`, `AMD AMF`) — plus a direct `powercfg` exemption command.

## Features

- **HandBrake-Matched Presets:**
  - `Lecture Sharp 1080p30` — H.264 RF 25, `stillimage` tune, AAC Mono 96 kbps (ideal for Snipping Tool lectures)
  - `Fast 1080p30` & `Fast 720p30` — Exact HandBrake workflow matches
  - `Lecture Tiny 720p24` — H.265 RF 26 archive mode (shrinks 2.5 GB classes to ~150–250 MB)
  - `Archive Master 1080p` & `Quick Share 480p30`
- **Realistic Size & Time Estimator:** Tailored separately for **Screen / Class Recordings** vs **Camera / Live Video**.
- **Save As / Output Folder:**
  - Direct folder saving in Chrome/Edge via the File System Access API (`showDirectoryPicker`)
  - Editable output path & filename patterns (`{name}_compressed`, `{name}_RF{rf}`) baked straight into exported Turbo scripts
- **Dual Execution Modes:**
  - **In-Browser Compression:** Real client-side FFmpeg WASM compression (files stay local, never uploaded) with Screen Wake Lock.
  - **Turbo Local Engine:** One-click downloadable Windows PowerShell (`.ps1`), double-click launcher (`.bat`), Auto-Watch Folder (`.ps1`), macOS/Linux (`.sh`), and a zero-dependency Python CLI (`engine/crisppress_batch.py`).
- **HandBrake Analysis & Calculator:** Side-by-side comparison table and interactive duration/size calculator.
- **Bilingual UI:** Instant **English / தமிழ் (Tamil)** switch.

## Development

```bash
bun install
bun run dev      # Start Vite dev server
bun run build    # Build production bundle -> dist/
npm start        # Serve production build via Express on PORT (default 8080)
```

## Turbo Local CLI (Python Companion)

Requires `ffmpeg` installed once (`winget install Gyan.FFmpeg`, `brew install ffmpeg`, or `sudo apt install ffmpeg`).

```bash
python engine/crisppress_batch.py "C:/Videos/Classes" -o "D:/Compressed Classes" --rf 25 --encoder libx264 --res 1080p --priority abovenormal
```

## Windows 11 Efficiency Mode Fix (Optional, for HandBrake too)

Run once in an Administrator Command Prompt:

```cmd
powercfg /powerthrottling disable /path "C:\Program Files\HandBrake\HandBrake.exe"
```

To restore default behavior:

```cmd
powercfg /powerthrottling reset /path "C:\Program Files\HandBrake\HandBrake.exe"
```
