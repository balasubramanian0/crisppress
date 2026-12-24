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
 * Probes the browser's WebCodecs VideoEncoder to find the fastest supported
 * hardware-accelerated H.264 configuration without reducing visual quality.
 */
async function detectFastestH264Config(width, height, bitrate, framerate) {
  const candidates = [
    { accel: 'prefer-hardware', codec: 'avc1.640028', label: 'GPU' }, // High L4.0
    { accel: 'prefer-hardware', codec: 'avc1.4d0028', label: 'GPU' }, // Main L4.0
    { accel: 'prefer-hardware', codec: 'avc1.42e028', label: 'GPU' }, // Constrained Baseline L4.0
    { accel: 'prefer-hardware', codec: 'avc1.640033', label: 'GPU' }, // High L5.1 (1440p/4K)
    { accel: 'no-preference', codec: 'avc1.640028', label: 'Auto' },
    { accel: 'no-preference', codec: 'avc1.4d0028', label: 'Auto' }
  ];

  // Some Windows hardware encoders reject ultra-low bitrates for 1080p; check exact first,
  // then probe slightly higher ceiling only if hardware refuses.
  const bitrateChecks = [bitrate];
  if (bitrate < 550_000) bitrateChecks.push(550_000);

  for (const br of bitrateChecks) {
    for (const c of candidates) {
      try {
        const res = await window.VideoEncoder.isConfigSupported({
          codec: c.codec,
          width,
          height,
          bitrate: br,
          bitrateMode: 'variable',
          hardwareAcceleration: c.accel,
          ...(framerate ? { framerate } : {})
        });
        if (res?.supported) {
          return {
            hardwareAcceleration: c.accel,
            bitrate: br,
            engineLabel: c.label
          };
        }
      } catch {
        /* try next candidate */
      }
    }
  }

  return {
    hardwareAcceleration: 'no-preference',
    bitrate,
    engineLabel: 'Auto'
  };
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
 * Helper: always create a fresh Output instance per Conversion.init() attempt
 * (Mediabunny throws "options.output must be fresh" if reused after a failed init).
 */
async function initConversionSafely({ input, createOutput, videoOptions, audioOptions }) {
  const attempts = [];

  // 1. Try preferred config (GPU + audio setting)
  attempts.push({ video: videoOptions, audio: audioOptions });

  // 2. Retry with no-preference hardware mode if prefer-hardware rejected
  if (videoOptions.hardwareAcceleration === 'prefer-hardware') {
    attempts.push({
      video: { ...videoOptions, hardwareAcceleration: 'no-preference' },
      audio: audioOptions
    });
  }

  // 3. Retry preserving original audio track if audio transcoding failed
  if (audioOptions) {
    attempts.push({
      video: { ...videoOptions, hardwareAcceleration: 'no-preference' },
      audio: undefined
    });
  }

  let lastError = null;
  for (const attempt of attempts) {
    try {
      const output = createOutput();
      const conv = await Conversion.init({
        input,
        output,
        tracks: 'primary',
        video: attempt.video,
        ...(attempt.audio ? { audio: attempt.audio } : {}),
        showWarnings: false
      });

      const audioDropped =
        attempt.audio &&
        Array.isArray(conv.discardedTracks) &&
        conv.discardedTracks.some(
          (d) => d.track?.type === 'audio' && d.reason === 'no_encodable_target_codec'
        );

      if (conv.isValid && !audioDropped) {
        return conv;
      }
      lastError = new Error(
        `Invalid config: ${(conv.discardedTracks || []).map((d) => `${d.track?.type}:${d.reason}`).join(', ')}`
      );
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('WEBCODECS_UNSUPPORTED');
}

/**
 * Primary engine: Hardware-accelerated WebCodecs via Mediabunny.
 * Key speed optimizations (without sacrificing video quality):
 * - Probes hardware H.264 encoder first (GPU path)
 * - Copies AAC audio directly instead of decoding/re-encoding hours of voice audio
 * - Fresh Output instance per retry (prevents silent fallback to slow WASM!)
 * - 16 MiB streaming chunks directly to disk (fewer NTFS/SSD flush stalls)
 * - 10s keyframe interval for screen/class recordings (fewer redundant full frames)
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
    onStatus?.('Analyzing video & selecting fastest encoder…');
    const [durationRaw, videoTrack, audioTrack] = await Promise.all([
      input.computeDuration().catch(() => 0),
      input.getPrimaryVideoTrack(),
      input.getPrimaryAudioTrack().catch(() => null)
    ]);
    const duration = durationRaw || 0;
    if (!videoTrack) {
      throw new Error('No video track found in this file.');
    }

    const srcWidth = (await videoTrack.getDisplayWidth?.()) || videoTrack.displayWidth || 1920;
    const srcHeight = (await videoTrack.getDisplayHeight?.()) || videoTrack.displayHeight || 1080;

    // Never upscale resolution
    const maxHeights = { '1080p': 1080, '720p': 720, '480p': 480 };
    const requestedMaxH = maxHeights[settings.resolution] || null;
    const outHeight = requestedMaxH && srcHeight > requestedMaxH ? requestedMaxH : undefined;
    const targetHeight = outHeight || srcHeight;
    const targetWidth = outHeight
      ? Math.max(2, Math.round((srcWidth * outHeight) / srcHeight / 2) * 2)
      : srcWidth;

    const requestedFps = settings.fps && settings.fps !== 'source' ? Number(settings.fps) : undefined;
    const sourceStats = await videoTrack.computePacketStats?.(60).catch(() => null);
    const sourceFps = sourceStats?.averagePacketRate || 0;
    const outFps =
      requestedFps && (!sourceFps || sourceFps > requestedFps + 1) ? requestedFps : undefined;

    // Compute RF-matched target bitrate (preserves full visual quality!)
    const est = estimateOutput(
      { size: file.size, duration: duration || 1800, width: srcWidth, height: srcHeight },
      settings
    );
    const baseVideoBps = Math.max(180_000, Math.round(est.videoKbps * 1000 * 1.15));

    // Probe real hardware GPU encoder support
    const hw = await detectFastestH264Config(targetWidth, targetHeight, baseVideoBps, outFps);

    // Stream straight to disk in 16 MiB chunks when user picked a Save As folder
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
      target = new StreamTarget(writable, { chunked: true, chunkSize: 16 * 1024 * 1024 });
    } else {
      target = new BufferTarget();
    }

    const createOutput = () =>
      new Output({
        format:
          outExt === 'mkv'
            ? new MkvOutputFormat()
            : new Mp4OutputFormat({ fastStart: savedDirectly ? false : 'in-memory' }),
        target
      });

    // Screen/class recordings are mostly static: 10s keyframes = faster encode + smaller size
    const keyFrameInterval = settings.contentType === 'screen' ? 10 : 5;

    const videoOptions = {
      codec: 'avc',
      quality: new Quality({
        bitrate: hw.bitrate,
        bitrateMode: 'variable'
      }),
      hardwareAcceleration: hw.hardwareAcceleration,
      forceTranscode: true,
      keyFrameInterval,
      ...(outHeight ? { height: outHeight } : {}),
      ...(outFps ? { frameRate: outFps } : {})
    };

    // Fast path: Copy AAC audio directly on MP4 (zero CPU overhead, 100% original clarity!)
    const sourceAudioCodec = audioTrack?.codec || '';
    const shouldCopyAudio =
      !audioTrack ||
      settings.audioCodec === 'copy' ||
      (outExt === 'mp4' && sourceAudioCodec === 'aac');

    const audioOptions = shouldCopyAudio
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

    const conversion = await initConversionSafely({
      input,
      createOutput,
      videoOptions,
      audioOptions
    });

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

      const parts = [`${hw.engineLabel}`, `${pct}%`];
      if (duration > 0 && processedTime > 0) {
        parts.push(`${formatDuration(processedTime)} / ${formatDuration(duration)}`);
      }
      if (speed >= 0.05) {
        parts.push(`${speed.toFixed(1)}× speed`);
      }
      if (remainingSec > 1) {
        parts.push(`~${formatEta(remainingSec)} left`);
      }

      onProgress?.(pct, parts.join(' · '));
    };

    onStatus?.(
      `${hw.engineLabel === 'GPU' ? 'Hardware GPU' : 'Fast browser'} compression started · keep this tab active for top speed`
    );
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
        engine: hw.engineLabel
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
      engine: hw.engineLabel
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
 * Only used for formats WebCodecs cannot decode (e.g. legacy AVI/WMV).
 */
async function ensureSingleThreadFfmpeg(onStatus) {
  if (ffmpegInstance && ffmpegInstance.loaded) return ffmpegInstance;

  const ffmpeg = new FFmpeg();
  onStatus?.('Loading compatibility encoder (slower fallback)…');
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
        'CPU Fallback',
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
    onStatus?.('Compressing (CPU compatibility mode)…');

    const baseArgs = buildFfmpegArgs(inputPath, safeOutFs, safeSettings).filter(
      (a) => a !== '-hide_banner'
    );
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
      engine: 'CPU'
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
      console.warn('[CrispPress] Hardware WebCodecs fallback:', err);
      options.onStatus?.('Switching to compatibility mode (CPU)…');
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
