import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import { buildFfmpegArgs } from '../utils/commands.js';
import { buildOutputFilename } from '../utils/format.js';

const CORE_CDN_ST = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm';
const CORE_CDN_MT = 'https://unpkg.com/@ffmpeg/core-mt@0.12.10/dist/esm';

let ffmpegInstance = null;
let loadedMode = null;

/**
 * Lazily loads FFmpeg WASM in the browser (multi-thread when SharedArrayBuffer
 * is available, single-thread fallback otherwise).
 */
export async function ensureBrowserFfmpeg(onStatus) {
  if (ffmpegInstance && ffmpegInstance.loaded) return ffmpegInstance;

  const ffmpeg = new FFmpeg();
  const canMultiThread = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';

  onStatus?.(canMultiThread ? 'Loading multi-thread browser encoder…' : 'Loading browser encoder…');

  try {
    if (canMultiThread) {
      await ffmpeg.load({
        coreURL: await toBlobURL(`${CORE_CDN_MT}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${CORE_CDN_MT}/ffmpeg-core.wasm`, 'application/wasm'),
        workerURL: await toBlobURL(`${CORE_CDN_MT}/ffmpeg-core.worker.js`, 'text/javascript')
      });
      loadedMode = 'mt';
    } else {
      throw new Error('Single-thread fallback');
    }
  } catch {
    onStatus?.('Switching to compatible encoder core…');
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

export async function compressFileInBrowser({
  file,
  settings,
  onProgress,
  onLog,
  onStatus
}) {
  const ffmpeg = await ensureBrowserFfmpeg(onStatus);

  // Force browser-safe encoder when GPU/x265 isn't compiled into standard WASM build
  const safeSettings = {
    ...settings,
    encoder: 'libx264'
  };

  const extIdx = file.name.lastIndexOf('.');
  const inExt = extIdx > 0 ? file.name.slice(extIdx) : '.mp4';
  const inputName = `cp_in_${Date.now()}${inExt}`;
  const outputName = buildOutputFilename(file.name, safeSettings);
  const safeOutFs = `cp_out_${Date.now()}.${safeSettings.container === 'mkv' ? 'mkv' : 'mp4'}`;

  const progressHandler = ({ progress }) => {
    const pct = Math.max(0, Math.min(99, Math.round((progress || 0) * 100)));
    onProgress?.(pct);
  };
  const logHandler = ({ message }) => {
    if (message) onLog?.(message);
  };

  ffmpeg.on('progress', progressHandler);
  ffmpeg.on('log', logHandler);

  try {
    onStatus?.('Reading video into memory…');
    await ffmpeg.writeFile(inputName, await fetchFile(file));

    onStatus?.('Compressing…');
    const args = buildFfmpegArgs(inputName, safeOutFs, safeSettings);
    // Remove -hide_banner for clean WASM exec
    const cleanArgs = args.filter((a) => a !== '-hide_banner');
    await ffmpeg.exec(cleanArgs);

    const data = await ffmpeg.readFile(safeOutFs);
    const mime = safeSettings.container === 'mkv' ? 'video/x-matroska' : 'video/mp4';
    const blob = new Blob([data.buffer], { type: mime });
    onProgress?.(100);

    return {
      blob,
      filename: outputName,
      size: blob.size,
      usedEncoder: 'libx264',
      fallbackApplied: settings.encoder !== 'libx264'
    };
  } finally {
    ffmpeg.off('progress', progressHandler);
    ffmpeg.off('log', logHandler);
    try { await ffmpeg.deleteFile(inputName); } catch { /* ignore */ }
    try { await ffmpeg.deleteFile(safeOutFs); } catch { /* ignore */ }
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

  // Standard browser download fallback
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
