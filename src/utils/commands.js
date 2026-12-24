import { ENCODERS, FPS_OPTIONS, RESOLUTION_OPTIONS } from '../data/presets.js';
import { buildOutputFilename } from './format.js';

export function buildFfmpegArgs(inputPath, outputPath, settings) {
  const res = RESOLUTION_OPTIONS.find((r) => r.id === settings.resolution) || RESOLUTION_OPTIONS[1];
  const fpsOpt = FPS_OPTIONS.find((f) => f.id === settings.fps) || FPS_OPTIONS[1];
  const encoder = settings.encoder || 'libx264';
  const rf = String(settings.rf ?? 25);

  const args = ['-hide_banner', '-nostdin', '-y', '-i', inputPath, '-map', '0:v:0', '-map', '0:a:0?'];

  const vfParts = [];
  if (res.scaleFilter) vfParts.push(res.scaleFilter);
  if (fpsOpt.value) vfParts.push(`fps=${fpsOpt.value}`);
  if (vfParts.length > 0) {
    args.push('-vf', vfParts.join(','));
  }

  args.push('-c:v', encoder);

  if (encoder === 'libx264' || encoder === 'libx265') {
    args.push('-crf', rf, '-preset', settings.speedPreset || 'fast');
    if (settings.tune && settings.tune !== 'none' && encoder === 'libx264') {
      args.push('-tune', settings.tune);
    }
    args.push('-pix_fmt', 'yuv420p');
  } else if (encoder === 'h264_nvenc' || encoder === 'hevc_nvenc') {
    args.push('-rc', 'vbr', '-cq', rf, '-preset', 'p5', '-b:v', '0', '-pix_fmt', 'yuv420p');
  } else if (encoder === 'h264_qsv') {
    args.push('-global_quality', rf, '-preset', 'medium', '-pix_fmt', 'nv12');
  } else if (encoder === 'h264_amf') {
    args.push('-rc', 'cqp', '-qp_i', rf, '-qp_p', rf, '-quality', 'balanced');
  }

  if (settings.encoder === 'libx265' || settings.encoder === 'hevc_nvenc') {
    if (settings.container === 'mp4') {
      args.push('-tag:v', 'hvc1');
    }
  }

  if (settings.audioCodec === 'copy') {
    args.push('-c:a', 'copy');
  } else {
    args.push('-c:a', 'aac', '-b:a', `${settings.audioBitrate || 96}k`);
    if (settings.audioChannels === 'mono') args.push('-ac', '1');
    if (settings.audioChannels === 'stereo') args.push('-ac', '2');
  }

  if (settings.container === 'mp4') {
    args.push('-movflags', '+faststart');
  }

  args.push(outputPath);
  return args;
}

export function buildFfmpegCommandString(inputName, settings, outputFolder = 'output') {
  const outName = buildOutputFilename(inputName, settings);
  const args = buildFfmpegArgs(inputName, `${outputFolder}/${outName}`, settings);
  return (
    'ffmpeg ' +
    args
      .map((a) => (/[\s'";,()\[\]]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a))
      .join(' ')
  );
}

export function buildHandBrakeCommandString(inputName, settings, outputFolder = 'output') {
  const encObj = ENCODERS.find((e) => e.id === settings.encoder) || ENCODERS[0];
  const res = RESOLUTION_OPTIONS.find((r) => r.id === settings.resolution) || RESOLUTION_OPTIONS[1];
  const fpsOpt = FPS_OPTIONS.find((f) => f.id === settings.fps) || FPS_OPTIONS[1];
  const outName = buildOutputFilename(inputName, settings);
  const parts = [
    'HandBrakeCLI',
    '-i',
    `"${inputName}"`,
    '-o',
    `"${outputFolder}/${outName}"`,
    '-f',
    settings.container === 'mkv' ? 'av_mkv' : 'av_mp4',
    '-e',
    encObj.hbName,
    '-q',
    String(settings.rf),
    '--encoder-preset',
    settings.speedPreset || 'fast'
  ];

  if (settings.tune && settings.tune !== 'none' && encObj.id === 'libx264') {
    parts.push('--encoder-tune', settings.tune);
  }
  if (res.maxH) {
    parts.push('--maxHeight', String(res.maxH));
  }
  if (fpsOpt.value) {
    parts.push('-r', String(fpsOpt.value), '--pfr');
  }
  if (settings.audioCodec === 'copy') {
    parts.push('-E', 'copy');
  } else {
    parts.push('-E', 'av_aac', '-B', String(settings.audioBitrate || 96));
    if (settings.audioChannels === 'mono') parts.push('-6', 'mono');
    if (settings.audioChannels === 'stereo') parts.push('-6', 'stereo');
  }
  if (settings.container === 'mp4') {
    parts.push('--optimize');
  }
  return parts.join(' ');
}

function buildInlineFfmpegArgsArray(settings) {
  const res = RESOLUTION_OPTIONS.find((r) => r.id === settings.resolution) || RESOLUTION_OPTIONS[1];
  const fpsOpt = FPS_OPTIONS.find((f) => f.id === settings.fps) || FPS_OPTIONS[1];
  const encoder = settings.encoder || 'libx264';
  const rf = String(settings.rf ?? 25);

  const tokens = ['-hide_banner', '-y', '-i', '$inFile'];
  const vf = [];
  if (res.scaleFilter) vf.push(res.scaleFilter);
  if (fpsOpt.value) vf.push(`fps=${fpsOpt.value}`);
  if (vf.length) tokens.push('-vf', vf.join(','));

  tokens.push('-c:v', encoder);
  if (encoder === 'libx264' || encoder === 'libx265') {
    tokens.push('-crf', rf, '-preset', settings.speedPreset || 'fast');
    if (settings.tune && settings.tune !== 'none' && encoder === 'libx264') {
      tokens.push('-tune', settings.tune);
    }
    tokens.push('-pix_fmt', 'yuv420p');
  } else if (encoder === 'h264_nvenc' || encoder === 'hevc_nvenc') {
    tokens.push('-rc', 'vbr', '-cq', rf, '-preset', 'p5', '-b:v', '0', '-pix_fmt', 'yuv420p');
  } else if (encoder === 'h264_qsv') {
    tokens.push('-global_quality', rf, '-preset', 'medium', '-pix_fmt', 'nv12');
  } else if (encoder === 'h264_amf') {
    tokens.push('-rc', 'cqp', '-qp_i', rf, '-qp_p', rf, '-quality', 'balanced');
  }

  if ((encoder === 'libx265' || encoder === 'hevc_nvenc') && settings.container === 'mp4') {
    tokens.push('-tag:v', 'hvc1');
  }

  if (settings.audioCodec === 'copy') {
    tokens.push('-c:a', 'copy');
  } else {
    tokens.push('-c:a', 'aac', '-b:a', `${settings.audioBitrate || 96}k`);
    if (settings.audioChannels === 'mono') tokens.push('-ac', '1');
    if (settings.audioChannels === 'stereo') tokens.push('-ac', '2');
  }

  if (settings.container === 'mp4') tokens.push('-movflags', '+faststart');
  tokens.push('$outFile');
  return tokens;
}

export function generatePowerShellScript({ files, settings, outputPath, locked }) {
  const safeOut = (outputPath || 'D:\\CrispPress Output').replace(/'/g, "''");
  const priority = settings.priority || 'AboveNormal';
  const ext = settings.container === 'mkv' ? 'mkv' : 'mp4';
  const pattern = (settings.filenamePattern || '{name}_compressed').replace(/'/g, "''");
  const fileEntries = files.length
    ? files.map((f) => `    '${f.name.replace(/'/g, "''")}'`).join(",\n")
    : '';

  const psArgs = buildInlineFfmpegArgsArray(settings)
    .map((t) => (t === '$inFile' || t === '$outFile' ? t : `'${t.replace(/'/g, "''")}'`))
    .join(', ');

  return `# CrispPress Turbo Batch Compressor (Windows PowerShell)
# Solves HandBrake's background slowdown by launching FFmpeg at ${priority} priority
# with optional sleep prevention and consistent bulk settings.
# Generated: ${new Date().toISOString()}

param(
    [string]$SourceFolder = "",
    [string]$OutputFolder = '${safeOut}'
)

$ErrorActionPreference = "Stop"

# 1. Verify FFmpeg is available
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
    Write-Host "FFmpeg not found. Install it once with:" -ForegroundColor Yellow
    Write-Host "  winget install Gyan.FFmpeg" -ForegroundColor Cyan
    Write-Host "Then restart PowerShell and run this script again." -ForegroundColor Yellow
    exit 1
}

# 2. Optional Windows sleep prevention while encoding
${settings.preventSleep ? `Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class SleepGuard {
    [DllImport("kernel32.dll")]
    public static extern uint SetThreadExecutionState(uint esFlags);
}
"@
[SleepGuard]::SetThreadExecutionState(0x80000001) | Out-Null # ES_CONTINUOUS | ES_SYSTEM_REQUIRED` : '# Sleep prevention disabled by user'}

# 3. Ask for folders if not provided
if ([string]::IsNullOrWhiteSpace($SourceFolder)) {
    $SourceFolder = Read-Host "Enter folder path containing your recorded videos (or press Enter for current folder)"
    if ([string]::IsNullOrWhiteSpace($SourceFolder)) { $SourceFolder = (Get-Location).Path }
}
if (-not (Test-Path $SourceFolder)) {
    Write-Host "Folder not found: $SourceFolder" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path $OutputFolder)) {
    New-Item -ItemType Directory -Path $OutputFolder -Force | Out-Null
}

# 4. Collect videos (${locked ? 'Master Profile Locked across ALL videos' : 'Bulk Queue'})
$SelectedNames = @(
${fileEntries}
)

$Extensions = @(".mp4", ".mkv", ".mov", ".avi", ".webm", ".m4v")
$Videos = @()

if ($SelectedNames.Count -gt 0) {
    foreach ($name in $SelectedNames) {
        $candidate = Join-Path $SourceFolder $name
        if (Test-Path $candidate) { $Videos += Get-Item $candidate }
    }
}
if ($Videos.Count -eq 0) {
    $Videos = Get-ChildItem -Path $SourceFolder -File | Where-Object { $Extensions -contains $_.Extension.ToLower() }
}

if ($Videos.Count -eq 0) {
    Write-Host "No video files found in $SourceFolder" -ForegroundColor Yellow
    exit 0
}

Write-Host ""
Write-Host "=====================================================" -ForegroundColor DarkYellow
Write-Host "  CrispPress Turbo Engine · $($Videos.Count) video(s) queued" -ForegroundColor White
Write-Host "  Profile  : ${settings.encoder} | RF ${settings.rf} | ${settings.speedPreset} | ${settings.resolution} | ${settings.fps}fps" -ForegroundColor Gray
Write-Host "  Audio    : ${settings.audioCodec} ${settings.audioCodec === 'copy' ? 'copy' : `${settings.audioBitrate}k ${settings.audioChannels}`}" -ForegroundColor Gray
Write-Host "  Priority : ${priority} (Full speed even in background)" -ForegroundColor Gray
Write-Host "  Save To  : $OutputFolder" -ForegroundColor Gray
Write-Host "=====================================================" -ForegroundColor DarkYellow
Write-Host ""

$TotalBefore = 0
$TotalAfter = 0
$Index = 0

foreach ($file in $Videos) {
    $Index++
    $inFile = $file.FullName
    $baseName = [System.IO.Path]::GetFileNameWithoutExtension($file.Name)
    $outStem = '${pattern}'.Replace('{name}', $baseName).Replace('{rf}', '${settings.rf}').Replace('{res}', '${settings.resolution === 'source' ? 'src' : settings.resolution}')
    $outFile = Join-Path $OutputFolder "$outStem.${ext}"

    if ($inFile -eq $outFile) {
        $outFile = Join-Path $OutputFolder ($outStem + "_compressed.${ext}")
    }

    Write-Host "[$Index/$($Videos.Count)] Compressing: $($file.Name) ($([math]::Round($file.Length / 1MB, 1)) MB)" -ForegroundColor Cyan

    $ffmpegArgs = @(${psArgs})
    $proc = Start-Process -FilePath "ffmpeg" -ArgumentList $ffmpegArgs -NoNewWindow -PassThru
    try {
        $proc.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::${priority}
    } catch { }
    $proc.WaitForExit()

    if ($proc.ExitCode -eq 0 -and (Test-Path $outFile)) {
        $afterItem = Get-Item $outFile
        $TotalBefore += $file.Length
        $TotalAfter += $afterItem.Length
        $saved = [math]::Round((1 - ($afterItem.Length / [math]::Max(1, $file.Length))) * 100, 1)
        Write-Host "   -> Saved: $([math]::Round($afterItem.Length / 1MB, 1)) MB ($saved% smaller)" -ForegroundColor Green
    } else {
        Write-Host "   -> Failed (exit code $($proc.ExitCode)): $($file.Name)" -ForegroundColor Red
    }
    Write-Host ""
}

${settings.preventSleep ? '[SleepGuard]::SetThreadExecutionState(0x80000000) | Out-Null # Restore normal sleep' : ''}

if ($TotalBefore -gt 0) {
    $SavedGB = [math]::Round(($TotalBefore - $TotalAfter) / 1GB, 2)
    $SavedPct = [math]::Round((1 - ($TotalAfter / $TotalBefore)) * 100, 1)
    Write-Host "=====================================================" -ForegroundColor Green
    Write-Host "  DONE! $([math]::Round($TotalBefore / 1GB, 2)) GB -> $([math]::Round($TotalAfter / 1GB, 2)) GB  (Saved $SavedGB GB / $SavedPct%)" -ForegroundColor White
    Write-Host "  Output Folder: $OutputFolder" -ForegroundColor Gray
    Write-Host "=====================================================" -ForegroundColor Green
}

try { [console]::Beep(880, 180) } catch { }
Read-Host "Press Enter to exit"
`;
}

export function generateBatLauncher() {
  return `@echo off
title CrispPress Turbo Batch Compressor
echo Starting CrispPress Turbo Engine in high-priority background mode...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0crisppress-batch.ps1"
pause
`;
}

export function generateWatchFolderScript({ settings, outputPath }) {
  const safeOut = (outputPath || 'D:\\CrispPress Output').replace(/'/g, "''");
  const priority = settings.priority || 'AboveNormal';
  const ext = settings.container === 'mkv' ? 'mkv' : 'mp4';
  const psArgs = buildInlineFfmpegArgsArray(settings)
    .map((t) => (t === '$inFile' || t === '$outFile' ? t : `'${t.replace(/'/g, "''")}'`))
    .join(', ');

  return `# CrispPress Auto-Watch Folder (Windows PowerShell)
# Drop any new Snipping Tool recording into the Watch folder and it compresses automatically in the background!

param(
    [string]$WatchFolder = "$HOME\\Videos\\Screen Recordings",
    [string]$OutputFolder = '${safeOut}'
)

if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
    Write-Host "Install FFmpeg first: winget install Gyan.FFmpeg" -ForegroundColor Yellow
    exit 1
}

New-Item -ItemType Directory -Path $WatchFolder -Force | Out-Null
New-Item -ItemType Directory -Path $OutputFolder -Force | Out-Null
$DoneList = Join-Path $OutputFolder ".crisppress-done.txt"
if (-not (Test-Path $DoneList)) { New-Item -ItemType File -Path $DoneList | Out-Null }

Write-Host "CrispPress Watch Mode active!" -ForegroundColor Cyan
Write-Host "  Watching : $WatchFolder" -ForegroundColor Gray
Write-Host "  Saving To: $OutputFolder" -ForegroundColor Gray
Write-Host "  Profile  : ${settings.encoder} | RF ${settings.rf} | ${settings.resolution} | ${priority} priority" -ForegroundColor Gray
Write-Host "Press Ctrl+C to stop." -ForegroundColor DarkGray

while ($true) {
    $processed = Get-Content $DoneList -ErrorAction SilentlyContinue
    $candidates = Get-ChildItem -Path $WatchFolder -File | Where-Object {
        @(".mp4", ".mkv", ".mov") -contains $_.Extension.ToLower() -and
        $processed -notcontains $_.FullName
    }

    foreach ($file in $candidates) {
        # Wait until Snipping Tool finishes writing the file
        $s1 = $file.Length
        Start-Sleep -Seconds 3
        $file.Refresh()
        if ($file.Length -ne $s1 -or $file.Length -eq 0) { continue }

        $inFile = $file.FullName
        $base = [System.IO.Path]::GetFileNameWithoutExtension($file.Name)
        $outFile = Join-Path $OutputFolder "$($base)_compressed.${ext}"
        Write-Host "[Auto] Compressing $($file.Name)..." -ForegroundColor DarkYellow

        $ffmpegArgs = @(${psArgs})
        $proc = Start-Process -FilePath "ffmpeg" -ArgumentList $ffmpegArgs -NoNewWindow -PassThru
        try { $proc.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::${priority} } catch { }
        $proc.WaitForExit()

        if ($proc.ExitCode -eq 0) {
            Add-Content -Path $DoneList -Value $file.FullName
            $after = (Get-Item $outFile).Length
            Write-Host "[Auto] Done! $([math]::Round($file.Length/1MB,1)) MB -> $([math]::Round($after/1MB,1)) MB" -ForegroundColor Green
        }
    }
    Start-Sleep -Seconds 5
}
`;
}

export function generateBashScript({ files, settings, outputPath }) {
  const safeOut = (outputPath || './CrispPress_Output').replace(/"/g, '\\"');
  const ext = settings.container === 'mkv' ? 'mkv' : 'mp4';
  const pattern = settings.filenamePattern || '{name}_compressed';
  const listBlock = files.length
    ? files.map((f) => `  "${f.name.replace(/"/g, '\\"')}"`).join('\n')
    : '';
  const sampleArgs = buildFfmpegArgs('"$IN_FILE"', '"$OUT_FILE"', settings)
    .map((a) => (a === '"$IN_FILE"' || a === '"$OUT_FILE"' ? a : /[\s'":;,()\[\]]/.test(a) ? `"${a}"` : a))
    .join(' ');

  return `#!/usr/bin/env bash
# CrispPress Turbo Batch Compressor (macOS / Linux)
set -euo pipefail

SRC_DIR="\${1:-.}"
OUT_DIR="\${2:-${safeOut}}"
mkdir -p "$OUT_DIR"

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "FFmpeg not found. Install via 'brew install ffmpeg' (macOS) or 'sudo apt install ffmpeg' (Ubuntu)."
  exit 1
fi

run_with_guard() {
  if command -v caffeinate >/dev/null 2>&1; then
    caffeinate -dims "$@"
  else
    "$@"
  fi
}

SELECTED=(
${listBlock}
)

compress_one() {
  local IN_FILE="$1"
  local BASE
  BASE="$(basename "$IN_FILE")"
  local STEM="\${BASE%.*}"
  local OUT_NAME="${pattern}.${ext}"
  OUT_NAME="\${OUT_NAME//\\{name\\}/$STEM}"
  OUT_NAME="\${OUT_NAME//\\{rf\\}/${settings.rf}}"
  OUT_NAME="\${OUT_NAME//\\{res\\}/${settings.resolution === 'source' ? 'src' : settings.resolution}}"
  local OUT_FILE="$OUT_DIR/$OUT_NAME"

  echo "Compressing: $BASE -> $OUT_NAME"
  run_with_guard ffmpeg ${sampleArgs}
}

if [ \${#SELECTED[@]} -gt 0 ]; then
  for name in "\${SELECTED[@]}"; do
    [ -f "$SRC_DIR/$name" ] && compress_one "$SRC_DIR/$name"
  done
else
  for f in "$SRC_DIR"/*.{mp4,mkv,mov,avi,webm}; do
    [ -f "$f" ] && compress_one "$f"
  done
fi

echo "All done! Output saved to: $OUT_DIR"
`;
}
