export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** idx;
  if (idx >= 3) return `${value.toFixed(2)} ${units[idx]}`;
  if (idx === 2) return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[idx]}`;
  return `${Math.round(value)} ${units[idx]}`;
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m < 60) return `${m}m ${String(s).padStart(2, '0')}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function stripExtension(filename) {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(0, idx) : filename;
}

export function buildOutputFilename(sourceName, settings) {
  const base = stripExtension(sourceName).replace(/[<>:"/\\|?*]+/g, '_');
  const pattern = settings.filenamePattern || '{name}_compressed';
  const ext = settings.container === 'mkv' ? 'mkv' : 'mp4';
  const stem = pattern
    .replace(/\{name\}/g, base)
    .replace(/\{rf\}/g, String(settings.rf))
    .replace(/\{res\}/g, settings.resolution === 'source' ? 'src' : settings.resolution);
  return `${stem}.${ext}`;
}

export function uid() {
  return `vid_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}
