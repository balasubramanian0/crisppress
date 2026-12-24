import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  MkvOutputFormat,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget
} from 'mediabunny';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import { buildFfmpegArgs } from '../utils/commands.js';
import { estimateOutput } from '../utils/estimator.js';
import { buildOutputFilename, formatDuration, formatEta, stripExtension } from '../utils/format.js';

const CORE_CDN_ST = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm';

let ffmpegInstance = null;
let mountCounter = 0;
let activeConversion = null;
let activeCancelFlag = false;

function hasWebCodecs() {
  return (
    typeof window !== 'undefined' &&
    typeof window.VideoEncoder !== 'undefined' &&
    typeof window.VideoDecoder !== 'undefined'
  );
}

/**
 * Picks a safe output filename inside a FileSystemDirectoryHandle without
 * overwriting the exact source file being read from disk.
 */
async function resolveWritableHandle(directoryHandle, desiredName, sourceFile) {
  let finalName = desiredName;
  try {
    const existingHandle = await directoryHandle.getFileHandle(desiredName);
    const existingFile = await existingHandle.getFile();
    if (
      existingFile.size === sourceFile.size &&
      existingFile.lastModified === sourceFile.lastModified &&
      existingFile.name === sourceFile.name
    ) {
      const dot = desiredName.lastIndexOf('.');
      const ext = dot > 0 ? desiredName.slice(dot) : '.mp4';
      finalName = `${stripExtension(desiredName)}_compressed${ext}`;
    }
  } catch {
    // File does not exist yet — safe to create with exact original name
  }

  const fileHandle = await directoryHandle.getFileHandle(finalName, { create: true });
  const writable = await fileHandle.createWritable();
  return { fileHandle, writable, finalName };
}

/**
 * Primary engine: Hardware-accelerated WebCodecs via Mediabunny.
 * Streams input directly from disk (BlobSource) and streams output straight
 * to the chosen folder (StreamTarget) — zero 2GB RAM limit, zero thread hangs,
 * and 10x–30x faster than WASM FFmpeg on Snipping Tool recordings.
 */
async function compressWithWebCodecs({
  file,
  settings,
  customOutputName,
  directoryHandle,
  onProgress,
  onStatus
}) {
  const outputName = buildOutputFilename(file.name, settings, customOutputName);
  const outExt = settings.container === 'mkv' ? 'mkv' : 'mp4';
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS
  });

  let writable = null;
  let savedDirectly = false;
  let finalFilename = outputName;
  let target = null;
  let inputDisposed = false;

  const disposeInput = () => {
    if (!inputDisposed) {
      inputDisposed = true;
      try { input.dispose(); } catch { /* ignore */ }
    }
  };

  try {
    onStatus?.('Analyzing video stream…');
    const duration = (await input.computeDuration().catch(() => 0)) || 0;
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) {
      throw new Error('No video track found in this file.');
    }

    const srcWidth = (await videoTrack.getDisplayWidth?.()) || videoTrack.displayWidth || 1920;
    const srcHeight = (await videoTrack.getDisplayHeight?.()) || videoTrack.displayHeight || 1080;

    // Estimate crisp target bitrate from user's RF slider + resolution + content type
    const est = estimateOutput(
      { size: file.size, duration: duration || 1800, width: srcWidth, height: srcHeight },
      settings
    );
    // Keep headroom so variable bitrate handles moving slides/scrolling cleanly
    const targetVideoBps = Math.max(180_000, Math.round(est.videoKbps * 1000 * 1.15));

    // Never upscale resolution
    const maxHeights = { '1080p': 1080, '720p': 720, '480p': 480 };
    const requestedMaxH = maxHeights[settings.resolution] || null;
    const outHeight = requestedMaxH && srcHeight > requestedMaxH ? requestedMaxH : undefined;
    const outFps = settings.fps && settings.fps !== 'source' ? Number(settings.fps) : undefined;

    // Stream straight to disk when user picked a Save As folder (no RAM cap!)
    let canDirectWrite = false;
    if (directoryHandle) {
      try {
        const perm = await directoryHandle.queryPermission({ mode: 'readwrite' });
        const granted = perm === 'granted' ? perm : await directoryHandle.requestPermission({ mode: 'readwrite' });
        canDirectWrite = granted === 'granted';
      } catch {
        canDirectWrite = false;
      }
    }

    if (canDirectWrite) {
      const resolved = await resolveWritableHandle(directoryHandle, outputName, file);
      writable = resolved.writable;
      finalFilename = resolved.finalName;
      savedDirectly = true;
      target = new StreamTarget(writable, { chunked: true, chunkSize: 4 * 1024 * 1024 });
    } else {
      target = new BufferTarget();
    }

    const format =
      outExt === 'mkv'
        ? new MkvOutputFormat()
        : new Mp4OutputFormat({ fastStart: savedDirectly ? false : 'in-memory' });

    const output = new Output({ format, target });

    const buildVideoOpts = (accel) => ({
      codec: 'avc',
      quality: new Quality({
        bitrate: targetVideoBps,
        bitrateMode: 'variable'
      }),
      hardwareAcceleration: accel,
      forceTranscode: true,
      ...(outHeight ? { height: outHeight } : {}),
      ...(outFps ? { frameRate: outFps } : {})
    });

    const audioOpts =
      settings.audioCodec === 'copy'
        ? undefined
        : {
            codec: 'aac',
            quality: new Quality({
              bitrate: Math.max(48, Number(settings.audioBitrate) || 96) * 1000,
              bitrateMode: 'constant'
            }),
            ...(settings.audioChannels === 'mono'
              ? { numberOfChannels: 1 }
              : settings.audioChannels === 'stereo'
                ? { numberOfChannels: 2 }
                : {})
          };

    let conversion = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      video: buildVideoOpts('prefer-hardware'),
      ...(audioOpts ? { audio: audioOpts } : {}),
      showWarnings: false
    });

    // If hardware encoder rejected a parameter, retry with automatic selection
    if (!conversion.isValid) {
      conversion = await Conversion.init({
        input,
        output,
        tracks: 'primary',
        video: buildVideoOpts('no-preference'),
        ...(audioOpts ? { audio: audioOpts } : {}),
        showWarnings: false
      });
    }

    // If audio track was dropped or invalid (e.g. missing AAC encoder), keep original audio via copy
    const audioDropped =
      audioOpts &&
      Array.isArray(conversion.discardedTracks) &&
      conversion.discardedTracks.some(
        (d) => d.track?.type === 'audio' && d.reason === 'no_encodable_target_codec'
      );

    if ((!conversion.isValid || audioDropped) && audioOpts) {
      conversion = await Conversion.init({
        input,
        output,
        tracks: 'primary',
        video: buildVideoOpts('no-preference'),
        showWarnings: false
      });
    }

    if (!conversion.isValid) {
      throw new Error('WEBCODECS_UNSUPPORTED');
    }

    activeConversion = conversion;
    const startedAt = performance.now();
    let lastUiUpdate = 0;

    conversion.onProgress = (progress, processedTime) => {
      const now = performance.now();
      if (now - lastUiUpdate < 250 && progress < 1) return;
      lastUiUpdate = now;

      const pct = Math.max(1, Math.min(99, Math.round((progress || 0) * 100)));
      const elapsedSec = Math.max(0.1, (now - startedAt) / 1000);
      const speed = processedTime > 0 ? processedTime / elapsedSec : 0;
      const remainingSec =
        duration > 0 && speed > 0.05 ? Math.max(0, (duration - processedTime) / speed) : 0;

      const parts = [`${pct}%`];
      if (duration > 0 && processedTime > 0) {
        parts.push(`${formatDuration(processedTime)} / ${formatDuration(duration)}`);
      }
      if (speed >= 0.1) {
        parts.push(`${speed.toFixed(1)}× speed`);
      }
      if (remainingSec > 1) {
        parts.push(`~${formatEta(remainingSec)} left`);
      }

      onProgress?.(pct, parts.join(' · '));
    };

    onStatus?.('Compressing with hardware acceleration…');
    await conversion.execute();
    activeConversion = null;

    if (activeCancelFlag) {
      if (writable) {
        try { await writable.abort(); } catch { /* ignore */ }
      }
      throw new Error('CANCELLED');
    }

    if (savedDirectly) {
      let writtenSize = 0;
      try {
        const savedHandle = await directoryHandle.getFileHandle(finalFilename);
        const savedFile = await savedHandle.getFile();
        writtenSize = savedFile.size;
      } catch {
        writtenSize = 0;
      }
      onProgress?.(100, `Saved to ${finalFilename}`);
      return {
        blob: null,
        filename: finalFilename,
        size: writtenSize,
        savedDirectly: true,
        engine: 'hardware'
      };
    }

    const buf = target.buffer;
    if (!buf || !buf.byteLength) {
      throw new Error('Output file was empty.');
    }
    const mime = outExt === 'mkv' ? 'video/x-matroska' : 'video/mp4';
    const blob = new Blob([buf], { type: mime });
    onProgress?.(100, 'Complete');
    return {
      blob,
      filename: finalFilename,
      size: blob.size,
      savedDirectly: false,
      engine: 'hardware'
    };
  } catch (err) {
    activeConversion = null;
    if (writable) {
      try { await writable.abort(); } catch { /* ignore */ }
    }
    throw err;
  } finally {
    disposeInput();
  }
}

/**
 * Fallback engine: Single-thread FFmpeg WASM with zero-copy WORKERFS mount.
 * Deliberately avoids @ffmpeg/core-mt because multi-threaded pthreads deadlock
 * on Chromium (ffmpeg.wasm issue #597).
 */
async function ensureSingleThreadFfmpeg(onStatus) {
  if (ffmpegInstance && ffmpegInstance.loaded) return ffmpegInstance;

  const ffmpeg = new FFmpeg();
  onStatus?.('Loading compatible encoder…');
  await ffmpeg.load({
    coreURL: await toBlobURL(`${CORE_CDN_ST}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${CORE_CDN_ST}/ffmpeg-core.wasm`, 'application/wasm')
  });
  ffmpegInstance = ffmpeg;
  return ffmpeg;
}

function parseFfmpegTimeSeconds(msg) {
  const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(msg);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

async function compressWithFfmpegFallback({
  file,
  settings,
  durationHint,
  customOutputName,
  onProgress,
  onStatus
}) {
  const ffmpeg = await ensureSingleThreadFfmpeg(onStatus);
  const safeSettings = { ...settings, encoder: 'libx264' };

  const extIdx = file.name.lastIndexOf('.');
  const rawExt = extIdx > 0 ? file.name.slice(extIdx).toLowerCase() : '.mp4';
  const safeExt = /^\.[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : '.mp4';
  const stamp = `${Date.now()}_${++mountCounter}`;

  const safeInputFilename = `input_${stamp}${safeExt}`;
  const mountedFile = new File([file], safeInputFilename, {
    type: file.type || 'video/mp4',
    lastModified: file.lastModified
  });

  const mountDir = `/cp_in_${stamp}`;
  const inputPath = `${mountDir}/${safeInputFilename}`;
  const outExt = safeSettings.container === 'mkv' ? 'mkv' : 'mp4';
  const outputName = buildOutputFilename(file.name, safeSettings, customOutputName);
  const safeOutFs = `/cp_out_${stamp}.${outExt}`;

  const recentLogs = [];
  let lastUpdate = 0;

  const logHandler = ({ message }) => {
    if (!message) return;
    recentLogs.push(message);
    if (recentLogs.length > 25) recentLogs.shift();

    const now = performance.now();
    if (now - lastUpdate < 400) return;

    const secs = parseFfmpegTimeSeconds(message);
    if (secs > 0) {
      lastUpdate = now;
      const speedMatch = /speed=\s*([\d.]+x)/i.exec(message);
      const speedTxt = speedMatch ? speedMatch[1] : '';
      const pct =
        durationHint > 0
          ? Math.max(1, Math.min(99, Math.round((secs / durationHint) * 100)))
          : 5;
      const note = [
        `${pct}%`,
        durationHint > 0 ? `${formatDuration(secs)} / ${formatDuration(durationHint)}` : formatDuration(secs),
        speedTxt ? `${speedTxt} speed` : ''
      ]
        .filter(Boolean)
        .join(' · ');
      onProgress?.(pct, note);
    }
  };

  let mounted = false;
  let dirCreated = false;

  try {
    onStatus?.('Mounting video from disk…');
    await ffmpeg.createDir(mountDir);
    dirCreated = true;

    const mountOk = await ffmpeg.mount('WORKERFS', { files: [mountedFile] }, mountDir);
    if (!mountOk) {
      throw new Error('Browser could not stream this video file.');
    }
    mounted = true;

    ffmpeg.on('log', logHandler);
    onStatus?.('Compressing (software fallback)…');

    const baseArgs = buildFfmpegArgs(inputPath, safeOutFs, safeSettings).filter(
      (a) => a !== '-hide_banner'
    );
    // Force -threads 1 so single-thread WASM never stalls on Chromium
    const args = ['-threads', '1', ...baseArgs];

    const exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) {
      const detail = recentLogs
        .slice()
        .reverse()
        .find((l) => /error|invalid|cannot|failed|no such|corrupt/i.test(l));
      throw new Error(detail ? `Compression failed: ${detail}` : `Compression failed (code ${exitCode}).`);
    }

    onStatus?.('Finalizing output…');
    const data = await ffmpeg.readFile(safeOutFs);
    if (!data || !data.byteLength) {
      throw new Error('Output file was empty.');
    }

    const mime = outExt === 'mkv' ? 'video/x-matroska' : 'video/mp4';
    const blob = new Blob([data], { type: mime });
    onProgress?.(100, 'Complete');

    return {
      blob,
      filename: outputName,
      size: blob.size,
      savedDirectly: false,
      engine: 'software'
    };
  } finally {
    try { ffmpeg.off('log', logHandler); } catch { /* ignore */ }
    try { await ffmpeg.deleteFile(safeOutFs); } catch { /* ignore */ }
    if (mounted) {
      try { await ffmpeg.unmount(mountDir); } catch { /* ignore */ }
    }
    if (dirCreated) {
      try { await ffmpeg.deleteDir(mountDir); } catch { /* ignore */ }
    }
  }
}

export async function compressFileInBrowser(options) {
  activeCancelFlag = false;

  if (hasWebCodecs()) {
    try {
      return await compressWithWebCodecs(options);
    } catch (err) {
      if (activeCancelFlag || err?.message === 'CANCELLED' || err?.name === 'ConversionCanceledError') {
        throw new Error('CANCELLED');
      }
      // Fall back cleanly to single-thread FFmpeg for unsupported codecs/containers (AVI, WMV, etc.)
      options.onStatus?.('Switching to compatibility mode…');
      return await compressWithFfmpegFallback(options);
    }
  }

  return await compressWithFfmpegFallback(options);
}

export async function abortBrowserCompression() {
  activeCancelFlag = true;
  if (activeConversion) {
    try {
      await activeConversion.cancel();
    } catch { /* ignore */ }
    activeConversion = null;
  }
  if (ffmpegInstance) {
    try {
      ffmpegInstance.terminate();
    } catch { /* ignore */ }
    ffmpegInstance = null;
  }
}

export async function saveBlobToDestination(blob, filename, directoryHandle) {
  if (directoryHandle) {
    const perm = await directoryHandle.queryPermission({ mode: 'readwrite' });
    const granted = perm === 'granted' ? perm : await directoryHandle.requestPermission({ mode: 'readwrite' });
    if (granted === 'granted') {
      const fileHandle = await directoryHandle.getFileHandle(filename, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { savedDirectly: true };
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { savedDirectly: false };
}

export async function requestWakeLock() {
  if (!('wakeLock' in navigator)) return null;
  try {
    return await navigator.wakeLock.request('screen');
  } catch {
    return null;
  }
}
