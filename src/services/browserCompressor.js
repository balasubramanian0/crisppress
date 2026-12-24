import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import { buildFfmpegArgs } from '../utils/commands.js';
import { buildOutputFilename } from '../utils/format.js';

const CORE_CDN_ST = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm';
const CORE_CDN_MT = 'https://unpkg.com/@ffmpeg/core-mt@0.12.10/dist/esm';

let ffmpegInstance = null;
let loadedMode = null;
let mountCounter = 0;

/**
 * Lazily loads FFmpeg WASM in the browser.
 * Prefers single-thread core for maximum stability with WORKERFS on 2GB+ files
 * when cross-origin isolation isn't available, and multi-thread core when supported.
 */
export async function ensureBrowserFfmpeg(onStatus, forceSingleThread = false) {
  if (ffmpegInstance && ffmpegInstance.loaded && (!forceSingleThread || loadedMode === 'st')) {
    return ffmpegInstance;
  }

  if (ffmpegInstance && forceSingleThread && loadedMode !== 'st') {
    try { ffmpegInstance.terminate(); } catch { /* ignore */ }
    ffmpegInstance = null;
    loadedMode = null;
  }

  const ffmpeg = new FFmpeg();
  const canMultiThread =
    !forceSingleThread &&
    typeof crossOriginIsolated !== 'undefined' &&
    crossOriginIsolated &&
    typeof SharedArrayBuffer !== 'undefined';

  onStatus?.(canMultiThread ? 'Loading fast encoder…' : 'Loading encoder…');

  try {
    if (canMultiThread) {
      await ffmpeg.load({
        coreURL: await toBlobURL(`${CORE_CDN_MT}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${CORE_CDN_MT}/ffmpeg-core.wasm`, 'application/wasm'),
        workerURL: await toBlobURL(`${CORE_CDN_MT}/ffmpeg-core.worker.js`, 'text/javascript')
      });
      loadedMode = 'mt';
    } else {
      throw new Error('Use single-thread core');
    }
  } catch {
    onStatus?.('Loading compatible encoder…');
    await ffmpeg.load({
      coreURL: await toBlobURL(`${CORE_CDN_ST}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${CORE_CDN_ST}/ffmpeg-core.wasm`, 'application/wasm')
    });
    loadedMode = 'st';
  }

  ffmpegInstance = ffmpeg;
  return ffmpeg;
}

export function getLoadedEncoderMode() {
  return loadedMode;
}

/**
 * Compresses a local video File using Emscripten WORKERFS so even 2GB–5GB files
 * are streamed lazily in small slices instead of loading the entire file into RAM
 * (which previously triggered "File could not be read! Code=-1").
 */
export async function compressFileInBrowser({
  file,
  settings,
  customOutputName,
  onProgress,
  onLog,
  onStatus
}) {
  let ffmpeg = await ensureBrowserFfmpeg(onStatus);

  const safeSettings = {
    ...settings,
    encoder: 'libx264'
  };

  const extIdx = file.name.lastIndexOf('.');
  const rawExt = extIdx > 0 ? file.name.slice(extIdx).toLowerCase() : '.mp4';
  const safeExt = /^\.[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : '.mp4';
  const stamp = `${Date.now()}_${++mountCounter}`;

  // Zero-copy File alias with clean ASCII name so spaces/special chars never break FFmpeg args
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
  const progressHandler = ({ progress }) => {
    const pct = Math.max(1, Math.min(99, Math.round((progress || 0) * 100)));
    onProgress?.(pct);
  };
  const logHandler = ({ message }) => {
    if (!message) return;
    recentLogs.push(message);
    if (recentLogs.length > 25) recentLogs.shift();
    onLog?.(message);
  };

  let mounted = false;
  let dirCreated = false;

  try {
    onStatus?.('Mounting video directly from disk…');
    await ffmpeg.createDir(mountDir);
    dirCreated = true;

    let mountOk = false;
    try {
      mountOk = await ffmpeg.mount('WORKERFS', { files: [mountedFile] }, mountDir);
    } catch {
      mountOk = false;
    }

    // If multi-thread core lacks WORKERFS support, transparently reload single-thread core
    if (!mountOk && loadedMode !== 'st') {
      ffmpeg = await ensureBrowserFfmpeg(onStatus, true);
      await ffmpeg.createDir(mountDir);
      dirCreated = true;
      mountOk = await ffmpeg.mount('WORKERFS', { files: [mountedFile] }, mountDir);
    }

    if (!mountOk) {
      throw new Error(
        'Could not stream this video file directly in your browser. Please try Chrome/Edge latest version.'
      );
    }
    mounted = true;

    ffmpeg.on('progress', progressHandler);
    ffmpeg.on('log', logHandler);

    onStatus?.('Compressing video…');
    const args = buildFfmpegArgs(inputPath, safeOutFs, safeSettings).filter(
      (a) => a !== '-hide_banner'
    );

    const exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) {
      const detail = recentLogs
        .slice()
        .reverse()
        .find((l) => /error|invalid|cannot|failed|no such|corrupt/i.test(l));
      throw new Error(detail ? `Compression failed: ${detail}` : `Compression failed (exit code ${exitCode}).`);
    }

    onStatus?.('Finalizing output file…');
    const data = await ffmpeg.readFile(safeOutFs);
    if (!data || !data.byteLength) {
      throw new Error('Output file was empty. Please check video format and try again.');
    }

    const mime = outExt === 'mkv' ? 'video/x-matroska' : 'video/mp4';
    const blob = new Blob([data], { type: mime });
    onProgress?.(100);

    return {
      blob,
      filename: outputName,
      size: blob.size,
      usedEncoder: 'libx264'
    };
  } finally {
    try { ffmpeg.off('progress', progressHandler); } catch { /* ignore */ }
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

export async function abortBrowserCompression() {
  if (ffmpegInstance) {
    try {
      ffmpegInstance.terminate();
    } catch { /* ignore */ }
    ffmpegInstance = null;
    loadedMode = null;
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
