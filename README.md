# CrispPress

A simple, focused bulk video compressor built for crystal-clear class recordings and everyday compression.

**Live App:** https://crisppress-1001307667907.asia-south1.run.app

## Features

- **Single Clean Workflow:** Add videos, pick one preset, choose your Save As folder, and click **Compress**.
- **Master Profile Lock:** Applies the exact same quality (RF 25), resolution, frame rate, and audio settings across every video in your queue automatically.
- **Original Filenames Preserved:** Output files keep their exact original name by default, with an edit icon on every video row if you want to rename a file or customize its quality.
- **Save As Folder Picker:** Choose an output folder directly in Chrome/Edge (or enter your target path) and save compressed files cleanly.
- **Local Privacy:** Videos are compressed directly on your device without being uploaded to a server.

## Presets

- `Lecture Sharp 1080p30` (Recommended) — H.264 RF 25, `stillimage` tune, AAC Mono 96 kbps
- `Fast 1080p30` — Balanced 1080p H.264 RF 25
- `Fast 720p30` — Compact 720p H.264 RF 25
- `Lecture Tiny 720p24` — Maximum space savings
- `High Quality 1080p` — Sharper RF 21 profile
- `Quick Share 480p30` — Mobile-friendly small clips

## Development

```bash
bun install
bun run dev      # Local dev server
bun run build    # Production bundle -> dist/
npm start        # Serve production build on PORT (default 8080)
```
