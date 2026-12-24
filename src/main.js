import './styles.css';
import {
  AUDIO_BITRATES,
  DEFAULT_SETTINGS,
  ENCODERS,
  FPS_OPTIONS,
  PRESETS,
  RESOLUTION_OPTIONS,
  SAMPLE_VIDEOS,
  SPEED_PRESETS,
  TUNE_OPTIONS,
  describeRf
} from './data/presets.js';
import { estimateOutput } from './utils/estimator.js';
import {
  buildOutputFilename,
  escapeHtml,
  formatBytes,
  formatDuration,
  formatEta,
  stripExtension,
  uid
} from './utils/format.js';
import { probeLocalVideo } from './services/videoProbe.js';
import {
  abortBrowserCompression,
  compressFileInBrowser,
  requestWakeLock,
  saveBlobToDestination
} from './services/browserCompressor.js';

const STORAGE_KEY = 'crisppress.prefs.v2';
const RELEASES_URL = 'https://github.com/balasubramanian0/crisppress/releases/latest';
const desktop = typeof window !== 'undefined' && window.crisppressDesktop?.isDesktop
  ? window.crisppressDesktop
  : null;

const ICONS = {
  upload: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
  lock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  unlock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>`,
  folder: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`,
  play: `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  stop: `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>`,
  refresh: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`,
  trash: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`,
  download: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  edit: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`,
  close: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

const savedPrefs = loadPrefs();

const state = {
  masterLocked: savedPrefs.masterLocked ?? true,
  outputPath: savedPrefs.outputPath || 'D:\\Compressed Classes',
  directoryHandle: null,
  directoryName: '',
  settings: {
    ...DEFAULT_SETTINGS,
    ...(savedPrefs.settings || {}),
    encoder: desktop ? savedPrefs.settings?.encoder || 'auto' : 'libx264'
  },
  queue: [],
  isEncoding: false,
  cancelRequested: false,
  overrideModalId: null,
  // Desktop-only metadata
  appVersion: '1.1.0',
  desktopEncoders: [{ id: 'auto', label: 'H.264 (Auto Fastest GPU/CPU)', short: 'Auto Fastest' }],
  fastestEncoder: null,
  updateStatus: { state: 'idle', message: '', version: '', percent: 0 }
};

function persistPrefs() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        masterLocked: state.masterLocked,
        outputPath: state.outputPath,
        settings: state.settings
      })
    );
  } catch {
    /* ignore storage quota errors */
  }
}

function getEffectiveSettings(item) {
  if (state.masterLocked || !item.override) return state.settings;
  return { ...state.settings, ...item.override };
}

function getItemOutputName(item) {
  return buildOutputFilename(item.name, getEffectiveSettings(item), item.customOutputName);
}

function getEncoderDisplayList() {
  if (desktop) {
    return state.desktopEncoders;
  }
  return ENCODERS;
}

function getActiveEncoderShort() {
  if (desktop) {
    if (state.settings.encoder === 'auto' && state.fastestEncoder) {
      return state.fastestEncoder.short;
    }
    const found = state.desktopEncoders.find((e) => e.id === state.settings.encoder);
    return found ? found.short : 'Auto';
  }
  return 'H.264';
}

function toast(message, kind = 'info') {
  let host = document.getElementById('toast-container');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toast-container';
    host.className = 'toast-container';
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

function computeTotals() {
  let totalIn = 0;
  let totalEst = 0;
  let doneCount = 0;
  let realFiles = 0;

  for (const item of state.queue) {
    const eff = getEffectiveSettings(item);
    const est = estimateOutput(item, eff);
    totalIn += item.size;
    totalEst += item.status === 'done' && item.actualSize ? item.actualSize : est.estBytes;
    if (item.status === 'done') doneCount++;
    if (!item.isSample && (item.file || item.filePath)) realFiles++;
  }

  const savedBytes = Math.max(0, totalIn - totalEst);
  const savedPct = totalIn > 0 ? Math.round((savedBytes / totalIn) * 100) : 0;

  return { totalIn, totalEst, savedBytes, savedPct, doneCount, realFiles };
}

function renderUpdateButton() {
  if (!desktop) {
    return `
      <span class="local-badge">Processed locally</span>
      <a class="btn btn-secondary btn-sm update-btn" href="${RELEASES_URL}" target="_blank" rel="noopener noreferrer" title="Download faster native Windows app">
        ${ICONS.download} Windows App (Faster)
      </a>
    `;
  }

  const u = state.updateStatus;
  let btnLabel = 'Check Updates';
  let btnClass = 'btn btn-secondary btn-sm update-btn';
  let disabled = false;

  if (u.state === 'checking') {
    btnLabel = 'Checking…';
    disabled = true;
  } else if (u.state === 'available') {
    btnLabel = `Update v${u.version}`;
    btnClass = 'btn btn-primary btn-sm update-btn';
  } else if (u.state === 'downloading') {
    btnLabel = `Downloading ${u.percent}%`;
    disabled = true;
  } else if (u.state === 'ready') {
    btnLabel = `Restart to Update`;
    btnClass = 'btn btn-secondary btn-sm update-btn ready';
  }

  return `
    ${state.fastestEncoder ? `<span class="hw-badge" title="Fastest detected encoder">${escapeHtml(state.fastestEncoder.short)}</span>` : ''}
    <span class="local-badge">v${escapeHtml(state.appVersion)}</span>
    <button type="button" id="btn-update" class="${btnClass}" data-action="handle-update" ${disabled ? 'disabled' : ''}>
      ${ICONS.refresh} ${escapeHtml(btnLabel)}
    </button>
  `;
}

function renderHeader() {
  return `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <svg class="brand-mark" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <rect width="64" height="64" rx="14" fill="#181B1F"/>
            <rect x="1.5" y="1.5" width="61" height="61" rx="12.5" stroke="#2D333B" stroke-width="2"/>
            <path d="M12 20h10l6 12-6 12H12l6-12-6-12Z" fill="#E59A38"/>
            <path d="M52 20H42l-6 12 6 12h10l-6-12 6-12Z" fill="#E59A38" fill-opacity="0.78"/>
            <rect x="29.5" y="16" width="5" height="32" rx="2.5" fill="#F2F4F7"/>
          </svg>
          <div class="brand-text">
            <span class="brand-name">CrispPress</span>
            <span class="brand-tag">${desktop ? 'Windows Desktop · Full Background Speed' : 'Bulk Video Compressor'}</span>
          </div>
        </div>

        <div class="topbar-right-note">
          ${renderUpdateButton()}
        </div>
      </div>
    </header>
  `;
}

function renderInspector() {
  const s = state.settings;
  const rfInfo = describeRf(s.rf);
  const encList = getEncoderDisplayList();
  const isCpuTuneAllowed = !desktop || s.encoder === 'libx264' || (s.encoder === 'auto' && state.fastestEncoder?.id === 'libx264');

  return `
    <aside class="inspector" aria-label="Master encoding settings">
      <div class="inspector-head">
        <h2>Master Profile</h2>
        <span class="inspector-profile-badge">RF ${s.rf} · ${escapeHtml(getActiveEncoderShort())}</span>
      </div>

      <div class="insp-group">
        <div class="insp-label"><span>Preset Library</span></div>
        <div class="preset-grid">
          ${PRESETS.map((p) => {
            const active = s.presetId === p.id;
            return `
              <button type="button" id="preset-${p.id}" class="preset-card ${active ? 'active' : ''}" data-action="apply-preset" data-preset="${p.id}">
                <div class="preset-card-top">
                  <span class="preset-name">${escapeHtml(p.name)}</span>
                  <span class="preset-tag ${p.badgeType}">${escapeHtml(p.tag)}</span>
                </div>
                <div class="preset-desc">${escapeHtml(p.description)}</div>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-label"><span>Source Type</span></div>
        <div class="segmented-2">
          <button type="button" id="type-screen" class="seg-btn ${s.contentType === 'screen' ? 'active' : ''}" data-action="set-content-type" data-value="screen">Screen / Class</button>
          <button type="button" id="type-camera" class="seg-btn ${s.contentType === 'camera' ? 'active' : ''}" data-action="set-content-type" data-value="camera">Camera / Live</button>
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-label"><span>Video Quality</span></div>

        <div class="field">
          <label for="encoder-select">Video Encoder</label>
          <select id="encoder-select" class="select" data-setting="encoder">
            ${encList
              .map(
                (e) => `<option value="${e.id}" ${s.encoder === e.id ? 'selected' : ''}>${escapeHtml(e.label)}</option>`
              )
              .join('')}
          </select>
          <div class="field-hint">
            ${desktop ? 'Auto selects your fastest hardware GPU (NVENC / Intel QSV / AMD) with multi-core CPU fallback.' : escapeHtml(ENCODERS[0].note)}
          </div>
        </div>

        <div class="field">
          <div class="rf-header">
            <label for="rf-slider" style="margin:0;">Constant Quality (RF)</label>
            <div>
              <span class="rf-badge">${escapeHtml(rfInfo.label)}</span>
              &nbsp;<span class="rf-number" id="rf-value">${s.rf}</span>
            </div>
          </div>
          <input id="rf-slider" type="range" class="rf-slider" min="14" max="36" step="1" value="${s.rf}" data-setting="rf" />
          <div class="rf-ticks">
            <span>14 Sharpest</span>
            <span>22</span>
            <span>25 Class</span>
            <span>30</span>
            <span>36 Smallest</span>
          </div>
          <div class="field-hint">Lower = sharper &amp; larger · Higher = smaller. RF 25 is ideal for class recordings.</div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="speed-select">Speed Preset</label>
            <select id="speed-select" class="select" data-setting="speedPreset">
              ${SPEED_PRESETS.map(
                (sp) => `<option value="${sp.id}" ${s.speedPreset === sp.id ? 'selected' : ''}>${escapeHtml(sp.label)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label for="tune-select">Tune</label>
            <select id="tune-select" class="select" data-setting="tune" ${isCpuTuneAllowed ? '' : 'disabled'}>
              ${TUNE_OPTIONS.map(
                (tn) => `<option value="${tn.id}" ${s.tune === tn.id ? 'selected' : ''}>${escapeHtml(tn.label)}</option>`
              ).join('')}
            </select>
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="res-select">Max Resolution</label>
            <select id="res-select" class="select" data-setting="resolution">
              ${RESOLUTION_OPTIONS.map(
                (r) => `<option value="${r.id}" ${s.resolution === r.id ? 'selected' : ''}>${escapeHtml(r.label)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label for="fps-select">Frame Rate</label>
            <select id="fps-select" class="select" data-setting="fps">
              ${FPS_OPTIONS.map(
                (f) => `<option value="${f.id}" ${s.fps === f.id ? 'selected' : ''}>${escapeHtml(f.label)}</option>`
              ).join('')}
            </select>
          </div>
        </div>

        <div class="field">
          <label for="container-select">Format</label>
          <select id="container-select" class="select" data-setting="container">
            <option value="mp4" ${s.container === 'mp4' ? 'selected' : ''}>MP4 (Best compatibility)</option>
            <option value="mkv" ${s.container === 'mkv' ? 'selected' : ''}>MKV</option>
          </select>
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-label"><span>Audio</span></div>
        <div class="field-row">
          <div class="field">
            <label for="audio-codec">Codec</label>
            <select id="audio-codec" class="select" data-setting="audioCodec">
              <option value="aac" ${s.audioCodec === 'aac' ? 'selected' : ''}>AAC</option>
              <option value="copy" ${s.audioCodec === 'copy' ? 'selected' : ''}>Copy (Original)</option>
            </select>
          </div>
          <div class="field">
            <label for="audio-bitrate">Bitrate</label>
            <select id="audio-bitrate" class="select" data-setting="audioBitrate" ${s.audioCodec === 'copy' ? 'disabled' : ''}>
              ${AUDIO_BITRATES.map(
                (b) => `<option value="${b}" ${Number(s.audioBitrate) === b ? 'selected' : ''}>${b} kbps</option>`
              ).join('')}
            </select>
          </div>
        </div>
        <div class="field">
          <label for="audio-channels">Channels</label>
          <select id="audio-channels" class="select" data-setting="audioChannels" ${s.audioCodec === 'copy' ? 'disabled' : ''}>
            <option value="mono" ${s.audioChannels === 'mono' ? 'selected' : ''}>Mono (Best for Voice / Classes)</option>
            <option value="stereo" ${s.audioChannels === 'stereo' ? 'selected' : ''}>Stereo</option>
            <option value="source" ${s.audioChannels === 'source' ? 'selected' : ''}>Same as Source</option>
          </select>
        </div>
      </div>

      <div class="insp-group">
        <div class="toggle-line">
          <span>Keep PC awake while compressing</span>
          <label class="switch">
            <input type="checkbox" id="toggle-sleep" data-setting-bool="preventSleep" ${s.preventSleep ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
      </div>
    </aside>
  `;
}

function renderQueueItem(item) {
  const eff = getEffectiveSettings(item);
  const est = estimateOutput(item, eff);
  const hasOverride = !state.masterLocked && !!item.override;
  const outputFilename = getItemOutputName(item);
  const isRenamed = outputFilename !== buildOutputFilename(item.name, eff);
  const displayOutSize = item.status === 'done' && item.actualSize ? item.actualSize : est.estBytes;
  const savedPct = Math.max(0, Math.round((1 - displayOutSize / Math.max(1, item.size)) * 100));

  const statusLabels = {
    queued: 'Queued',
    encoding: `${item.progress || 0}%`,
    done: 'Done',
    error: 'Failed'
  };

  return `
    <div class="queue-item" data-id="${item.id}">
      <div class="thumb">
        ${item.thumbnail ? `<img src="${item.thumbnail}" alt="" />` : `${item.height || 1080}p`}
      </div>

      <div class="item-main">
        <div class="item-top">
          <span class="item-name" title="${escapeHtml(item.name)}">${escapeHtml(outputFilename)}</span>
          ${isRenamed ? `<span class="mini-tag">Renamed</span>` : ''}
          ${item.isSample ? `<span class="mini-tag">Sample</span>` : ''}
          ${hasOverride ? `<span class="mini-tag amber">Custom · RF ${eff.rf}</span>` : ''}
          <span class="status-pill status-${item.status}">${escapeHtml(statusLabels[item.status] || 'Queued')}</span>
        </div>

        <div class="item-meta">
          <span>${item.width || 1920}×${item.height || 1080}</span>
          <span>${formatDuration(item.duration)}</span>
          <span class="item-sizes">
            ${formatBytes(item.size)} → <strong style="color:var(--text-primary);">${item.status === 'done' ? '' : '~'}${formatBytes(displayOutSize)}</strong>
          </span>
          <span class="save-tag">-${savedPct}%</span>
          <span class="mono" style="font-size:11px;color:var(--text-muted);">${escapeHtml(item.usedEngine || getActiveEncoderShort())} · RF ${eff.rf} · ${eff.resolution}</span>
        </div>

        ${
          item.status === 'encoding' || item.status === 'done'
            ? `
          <div class="progress-track">
            <div class="progress-fill ${item.status === 'done' ? 'done' : ''}" style="width:${item.status === 'done' ? 100 : item.progress || 0}%;"></div>
          </div>
          ${item.statusNote ? `<div class="item-status-note">${escapeHtml(item.statusNote)}</div>` : ''}
        `
            : ''
        }
        ${item.status === 'error' && item.error ? `<div class="item-status-note" style="color:#f28d8d;">${escapeHtml(item.error)}</div>` : ''}
      </div>

      <div class="item-controls">
        ${
          item.status === 'done' && (item.resultBlob || item.outputFilePath)
            ? `<button type="button" class="icon-btn" title="${desktop ? 'Open output folder' : 'Save compressed video'}" data-action="open-result" data-id="${item.id}">${desktop ? ICONS.folder : ICONS.download}</button>`
            : ''
        }
        <button type="button" class="icon-btn" title="Rename output or customize settings" data-action="open-override" data-id="${item.id}" ${item.status === 'encoding' ? 'disabled' : ''}>${ICONS.edit}</button>
        <button type="button" class="icon-btn danger" title="Remove video" data-action="remove-item" data-id="${item.id}" ${item.status === 'encoding' ? 'disabled' : ''}>${ICONS.trash}</button>
      </div>
    </div>
  `;
}

function renderMainView() {
  const totals = computeTotals();

  return `
    <div class="studio-grid">
      <main>
        <section class="hero-compact">
          <h1>Shrink class recordings without losing clarity.</h1>
          <p>${desktop ? 'Runs at full native speed even when minimized — with automatic GPU acceleration and zero quality loss.' : 'Add your videos, pick one profile for the entire batch, choose where to save, and click Compress.'}</p>
        </section>

        <div id="dropzone" class="dropzone" role="button" tabindex="0" aria-label="Add videos">
          <input id="file-input" type="file" accept="video/*,.mkv,.avi,.mov,.mp4,.webm,.m4v" multiple class="sr-only" />
          <div class="dropzone-left">
            <div class="drop-icon">${ICONS.upload}</div>
            <div>
              <div class="drop-title">Drop videos or click to add</div>
              <div class="drop-sub">Supports MP4, MKV, MOV, AVI, WebM · Keeps original filename by default</div>
            </div>
          </div>
          <div class="drop-buttons">
            <button type="button" id="btn-add-videos" class="btn btn-primary btn-sm" data-action="pick-files">Add Videos</button>
            <button type="button" id="btn-load-samples" class="btn btn-secondary btn-sm" data-action="load-samples">Load Samples</button>
          </div>
        </div>

        <div class="lock-bar ${state.masterLocked ? 'is-locked' : ''}">
          <div class="lock-info">
            <div class="lock-icon">${state.masterLocked ? ICONS.lock : ICONS.unlock}</div>
            <div>
              <div class="lock-title-row">
                <span class="lock-title">Master Profile Lock</span>
                <span class="lock-state-tag">${state.masterLocked ? 'Constant for ALL videos' : 'Per-video custom allowed'}</span>
              </div>
              <div class="lock-desc">Applies the exact same quality, resolution, and audio to every video in your queue.</div>
            </div>
          </div>
          <label class="switch" title="Master Profile Lock">
            <input id="master-lock-toggle" type="checkbox" ${state.masterLocked ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>

        <div class="kpi-strip">
          <div class="kpi-box">
            <div class="kpi-label">Queued Videos</div>
            <div class="kpi-value">${state.queue.length}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Original Total</div>
            <div class="kpi-value">${formatBytes(totals.totalIn)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Est. Output</div>
            <div class="kpi-value amber">${state.queue.length ? `~${formatBytes(totals.totalEst)}` : '0 B'}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Est. Space Saved</div>
            <div class="kpi-value emerald">${state.queue.length ? `${totals.savedPct}% · ${formatBytes(totals.savedBytes)}` : '—'}</div>
          </div>
        </div>

        <section class="queue-section" aria-label="Compression queue">
          <div class="queue-header">
            <div class="queue-title">
              Queued Videos <span class="count-chip">${state.queue.length}</span>
            </div>
            <div class="queue-actions">
              ${totals.doneCount > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-action="clear-done">Clear Done</button>` : ''}
              ${state.queue.length > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-action="clear-all" ${state.isEncoding ? 'disabled' : ''}>Clear Queue</button>` : ''}
            </div>
          </div>

          ${
            state.queue.length === 0
              ? `
            <div class="queue-empty">
              <div class="queue-empty-title">No videos added yet</div>
              <div class="queue-empty-sub">Click Add Videos above to select your recordings. Every file keeps its original name automatically — click the edit icon on any row if you want to rename it.</div>
              <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" data-action="pick-files">Add Videos</button>
              </div>
            </div>
          `
              : `<div class="queue-list">${state.queue.map(renderQueueItem).join('')}</div>`
          }
        </section>
      </main>

      ${renderInspector()}
    </div>
  `;
}

function renderActionDock() {
  const totals = computeTotals();
  const canCompress = totals.realFiles > 0 && !state.isEncoding;

  return `
    <div class="action-dock">
      <div class="dock-inner">
        <div class="save-group">
          <span class="save-label">Save As</span>
          <div class="save-input-wrap">
            <input id="output-path-input" type="text" class="save-path-input" aria-label="Save As folder location" value="${escapeHtml(state.outputPath)}" placeholder="D:\\Compressed Classes" />
            <button type="button" id="btn-choose-folder" class="btn btn-secondary btn-sm" data-action="choose-folder">
              ${ICONS.folder} ${escapeHtml(!desktop && state.directoryName ? state.directoryName : 'Choose Folder')}
            </button>
          </div>
        </div>

        <div class="dock-right">
          ${
            state.queue.length > 0
              ? `<div class="dock-summary">${state.queue.length} file${state.queue.length === 1 ? '' : 's'} · Save <strong>${formatBytes(totals.savedBytes)} (${totals.savedPct}%)</strong></div>`
              : ''
          }
          ${
            state.isEncoding
              ? `<button type="button" id="btn-stop-encode" class="btn btn-danger" data-action="stop-encoding">${ICONS.stop} Stop</button>`
              : `<button type="button" id="btn-compress" class="btn btn-primary" data-action="start-encode" ${canCompress ? '' : 'disabled'} title="${totals.realFiles === 0 ? 'Add video files to compress' : 'Start compressing all queued videos'}">${ICONS.play} Compress</button>`
          }
        </div>
      </div>
    </div>
  `;
}

function renderEditModal() {
  if (!state.overrideModalId) return '';
  const item = state.queue.find((q) => q.id === state.overrideModalId);
  if (!item) return '';
  const eff = getEffectiveSettings(item);
  const currentBaseName = item.customOutputName || stripExtension(item.name);
  const ext = eff.container === 'mkv' ? 'mkv' : 'mp4';

  return `
    <div class="modal-backdrop" data-action="close-modal-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Rename or customize video">
        <div class="modal-head">
          <h3>Edit Output Settings</h3>
          <button type="button" class="icon-btn" data-action="close-modal">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="field">
            <label for="ov-name">Output File Name</label>
            <div style="display:flex;align-items:center;gap:6px;">
              <input id="ov-name" type="text" class="input mono" value="${escapeHtml(currentBaseName)}" />
              <span class="mono" style="font-size:12px;color:var(--text-muted);flex-shrink:0;">.${ext}</span>
            </div>
            <div class="field-hint">Defaults to your original filename: ${escapeHtml(stripExtension(item.name))}.${ext}</div>
          </div>

          <hr style="border:none;border-top:1px solid var(--border);margin:14px 0;" />

          <div style="font-size:12px;color:var(--text-secondary);margin-bottom:10px;">
            Optional quality override for this video only
            ${state.masterLocked ? `<div style="margin-top:4px;color:var(--accent);">Changing quality below turns off Master Profile Lock for this file.</div>` : ''}
          </div>
          <div class="field-row">
            <div class="field">
              <label for="ov-rf">Quality (RF)</label>
              <input id="ov-rf" type="number" min="14" max="36" class="input mono" value="${eff.rf}" />
            </div>
            <div class="field">
              <label for="ov-res">Resolution</label>
              <select id="ov-res" class="select">
                ${RESOLUTION_OPTIONS.map((r) => `<option value="${r.id}" ${eff.resolution === r.id ? 'selected' : ''}>${escapeHtml(r.label)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="ov-fps">Frame Rate</label>
              <select id="ov-fps" class="select">
                ${FPS_OPTIONS.map((f) => `<option value="${f.id}" ${eff.fps === f.id ? 'selected' : ''}>${escapeHtml(f.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="ov-audio">Audio Bitrate</label>
              <select id="ov-audio" class="select">
                ${AUDIO_BITRATES.map((b) => `<option value="${b}" ${Number(eff.audioBitrate) === b ? 'selected' : ''}>${b} kbps</option>`).join('')}
              </select>
            </div>
          </div>
        </div>
        <div class="modal-foot">
          ${item.override ? `<button type="button" class="btn btn-ghost btn-sm" data-action="reset-override" data-id="${item.id}">Reset to Master</button>` : ''}
          <button type="button" class="btn btn-secondary btn-sm" data-action="close-modal">Cancel</button>
          <button type="button" class="btn btn-primary btn-sm" data-action="save-override" data-id="${item.id}">Save</button>
        </div>
      </div>
    </div>
  `;
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;

  root.innerHTML = `
    ${renderHeader()}
    <div class="shell">${renderMainView()}</div>
    ${renderActionDock()}
    ${renderEditModal()}
  `;

  bindDynamicInputs();
}

function bindDynamicInputs() {
  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('file-input');

  if (dropzone) {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragging');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragging'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragging');
      if (e.dataTransfer?.files?.length) addLocalFiles(Array.from(e.dataTransfer.files));
    });
    dropzone.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      pickFiles();
    });
  }

  if (fileInput) {
    fileInput.addEventListener('change', (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length) addLocalFiles(files);
      e.target.value = '';
    });
  }

  const lockToggle = document.getElementById('master-lock-toggle');
  if (lockToggle) {
    lockToggle.addEventListener('change', (e) => {
      state.masterLocked = e.target.checked;
      persistPrefs();
      toast(
        state.masterLocked
          ? 'Master Profile locked for all videos.'
          : 'Unlocked — you can customize individual videos.',
        'info'
      );
      render();
    });
  }

  const outInput = document.getElementById('output-path-input');
  if (outInput) {
    outInput.addEventListener('input', (e) => {
      state.outputPath = e.target.value;
      persistPrefs();
    });
  }

  document.querySelectorAll('[data-setting]').forEach((el) => {
    if (el.type === 'range') {
      el.addEventListener('input', (e) => {
        const val = Number(e.target.value);
        state.settings.rf = val;
        state.settings.presetId = 'custom';
        const rfValEl = document.getElementById('rf-value');
        if (rfValEl) rfValEl.textContent = String(val);
        const rfInfo = describeRf(val);
        const badgeEl = document.querySelector('.rf-badge');
        if (badgeEl) badgeEl.textContent = rfInfo.label;
        const profBadge = document.querySelector('.inspector-profile-badge');
        if (profBadge) profBadge.textContent = `RF ${val} · ${getActiveEncoderShort()}`;
      });
      el.addEventListener('change', () => {
        persistPrefs();
        render();
      });
      return;
    }

    el.addEventListener('change', (e) => {
      const key = el.dataset.setting;
      let val = e.target.value;
      if (key === 'rf' || key === 'audioBitrate') val = Number(val);
      state.settings[key] = val;
      if (key !== 'encoder') state.settings.presetId = 'custom';
      persistPrefs();
      render();
    });
  });

  document.querySelectorAll('[data-setting-bool]').forEach((el) => {
    el.addEventListener('change', (e) => {
      state.settings[el.dataset.settingBool] = e.target.checked;
      persistPrefs();
    });
  });
}

async function pickFiles() {
  if (desktop) {
    const picked = await desktop.pickVideos();
    if (!picked || !picked.length) return;
    if (state.queue.some((q) => q.isSample)) {
      state.queue = state.queue.filter((q) => !q.isSample);
    }

    const added = picked.map((p) => ({
      id: uid(),
      file: null,
      filePath: p.path,
      name: p.name,
      customOutputName: '',
      size: p.size,
      duration: 0,
      width: 1920,
      height: 1080,
      fps: 30,
      thumbnail: null,
      isSample: false,
      status: 'queued',
      progress: 0,
      statusNote: '',
      usedEngine: '',
      override: null,
      resultBlob: null,
      outputFilePath: '',
      resultFilename: '',
      actualSize: null,
      error: ''
    }));

    state.queue.push(...added);
    toast(`Added ${added.length} video${added.length === 1 ? '' : 's'}.`, 'success');
    render();

    for (const item of added) {
      const meta = await desktop.probeVideo(item.filePath);
      item.duration = meta.duration;
      item.width = meta.width;
      item.height = meta.height;
      item.fps = meta.fps;
      render();
    }
    return;
  }

  document.getElementById('file-input')?.click();
}

async function addLocalFiles(files) {
  const accepted = files.filter(
    (f) => f.type.startsWith('video/') || /\.(mp4|mkv|mov|avi|webm|m4v|wmv|flv)$/i.test(f.name)
  );
  if (accepted.length === 0) {
    toast('Please add video files (.mp4, .mkv, .mov, .avi, .webm).', 'error');
    return;
  }

  if (state.queue.some((q) => q.isSample)) {
    state.queue = state.queue.filter((q) => !q.isSample);
  }

  const newItems = accepted.map((file) => {
    const filePath = desktop ? desktop.getFilePath(file) : '';
    return {
      id: uid(),
      file,
      filePath,
      name: file.name,
      customOutputName: '',
      size: file.size,
      duration: 0,
      width: 1920,
      height: 1080,
      fps: 30,
      thumbnail: null,
      isSample: false,
      status: 'queued',
      progress: 0,
      statusNote: '',
      usedEngine: '',
      override: null,
      resultBlob: null,
      outputFilePath: '',
      resultFilename: '',
      actualSize: null,
      error: ''
    };
  });

  state.queue.push(...newItems);
  toast(`Added ${newItems.length} video${newItems.length === 1 ? '' : 's'}.`, 'success');
  render();

  for (const item of newItems) {
    if (desktop && item.filePath) {
      const meta = await desktop.probeVideo(item.filePath);
      item.duration = meta.duration;
      item.width = meta.width;
      item.height = meta.height;
      item.fps = meta.fps;
      render();
    } else {
      const meta = await probeLocalVideo(item.file);
      item.duration = meta.duration;
      item.width = meta.width;
      item.height = meta.height;
      item.thumbnail = meta.thumbnail;
      render();
    }
  }
}

function loadSamples() {
  const existingIds = new Set(state.queue.map((q) => q.id));
  let added = 0;
  for (const s of SAMPLE_VIDEOS) {
    if (!existingIds.has(s.id)) {
      state.queue.push({
        ...s,
        customOutputName: '',
        status: 'queued',
        progress: 0,
        statusNote: '',
        usedEngine: '',
        override: null,
        resultBlob: null,
        outputFilePath: '',
        resultFilename: '',
        actualSize: null,
        error: ''
      });
      added++;
    }
  }
  toast(added ? `Loaded ${added} sample videos.` : 'Sample videos are already loaded.', 'info');
  render();
}

async function chooseOutputFolder() {
  if (desktop) {
    const folder = await desktop.pickOutputFolder();
    if (folder) {
      state.outputPath = folder;
      persistPrefs();
      toast(`Saving to: ${folder}`, 'success');
      render();
    }
    return;
  }

  if ('showDirectoryPicker' in window) {
    try {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
      state.directoryHandle = handle;
      state.directoryName = handle.name;
      state.outputPath = handle.name;
      persistPrefs();
      toast(`Saving directly to folder: ${handle.name}`, 'success');
      render();
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  toast('Enter your save path in the Save As box.', 'info');
  document.getElementById('output-path-input')?.focus();
}

async function runDesktopQueue(targets) {
  state.isEncoding = true;
  state.cancelRequested = false;
  render();

  for (const item of targets) {
    if (state.cancelRequested) break;
    const eff = getEffectiveSettings(item);
    const desiredFilename = getItemOutputName(item);

    item.status = 'encoding';
    item.progress = 1;
    item.statusNote = 'Starting native encoder at full background priority…';
    item.error = '';
    render();

    try {
      const result = await desktop.compressVideo({
        id: item.id,
        inputPath: item.filePath,
        outputFolder: state.outputPath,
        desiredFilename,
        settings: eff
      });

      item.status = 'done';
      item.progress = 100;
      item.actualSize = result.size;
      item.outputFilePath = result.outputPath;
      item.usedEngine = result.engine;
      item.statusNote = `Saved to ${result.outputPath} (${result.engine})`;
      render();
    } catch (err) {
      if (state.cancelRequested || err?.message === 'CANCELLED') {
        item.status = 'queued';
        item.progress = 0;
        item.statusNote = '';
      } else {
        item.status = 'error';
        item.error = err?.message || 'Compression failed.';
      }
      render();
    }
  }

  state.isEncoding = false;
  if (!state.cancelRequested) {
    toast('All done! Compressed videos saved cleanly.', 'success');
  }
  render();
}

async function runCompressionQueue() {
  const targets = state.queue.filter((q) => !q.isSample && (q.file || q.filePath) && q.status !== 'done');
  if (targets.length === 0) {
    toast('Add your real video files to start compressing.', 'info');
    return;
  }

  if (desktop) {
    return runDesktopQueue(targets);
  }

  state.isEncoding = true;
  state.cancelRequested = false;
  let wakeLock = null;
  if (state.settings.preventSleep) {
    wakeLock = await requestWakeLock();
  }

  render();

  for (const item of targets) {
    if (state.cancelRequested) break;
    const eff = getEffectiveSettings(item);
    item.status = 'encoding';
    item.progress = 1;
    item.statusNote = 'Preparing compressor…';
    item.error = '';
    render();

    try {
      const result = await compressFileInBrowser({
        file: item.file,
        settings: eff,
        durationHint: item.duration || 0,
        customOutputName: item.customOutputName,
        directoryHandle: state.directoryHandle,
        onStatus: (msg) => {
          item.statusNote = msg;
          const row = document.querySelector(`.queue-item[data-id="${item.id}"]`);
          const note = row?.querySelector('.item-status-note');
          if (note) {
            note.textContent = msg;
          } else {
            render();
          }
        },
        onProgress: (pct, detailText) => {
          item.progress = pct;
          item.statusNote = detailText || `Compressing · ${pct}%`;
          const row = document.querySelector(`.queue-item[data-id="${item.id}"]`);
          const fill = row?.querySelector('.progress-fill');
          const pill = row?.querySelector('.status-pill');
          const note = row?.querySelector('.item-status-note');
          if (fill) fill.style.width = `${pct}%`;
          if (pill) pill.textContent = `${pct}%`;
          if (note) note.textContent = item.statusNote;
        }
      });

      item.status = 'done';
      item.progress = 100;
      item.resultBlob = result.blob || null;
      item.resultFilename = result.filename;
      item.actualSize = result.size || item.actualSize;
      item.usedEngine = result.engine || '';

      if (result.savedDirectly) {
        item.statusNote = `Saved directly to ${state.directoryName}/${result.filename}`;
      } else if (result.blob) {
        const saveRes = await saveBlobToDestination(result.blob, result.filename, state.directoryHandle);
        item.statusNote = saveRes.savedDirectly
          ? `Saved directly to ${state.directoryName}/${result.filename}`
          : `Saved as ${result.filename}`;
      } else {
        item.statusNote = `Saved as ${result.filename}`;
      }
      render();
    } catch (err) {
      if (state.cancelRequested || err?.message === 'CANCELLED') {
        item.status = 'queued';
        item.progress = 0;
        item.statusNote = '';
      } else {
        item.status = 'error';
        item.error = err?.message || 'Compression failed. Please try again.';
      }
      render();
    }
  }

  if (wakeLock) {
    try { await wakeLock.release(); } catch { /* ignore */ }
  }
  state.isEncoding = false;
  if (!state.cancelRequested) {
    toast('All done! Your compressed videos are saved.', 'success');
  }
  render();
}

async function handleUpdateClick() {
  if (!desktop) return;
  const u = state.updateStatus;
  if (u.state === 'available') {
    toast(`Downloading CrispPress v${u.version}…`, 'info');
    await desktop.downloadUpdate();
  } else if (u.state === 'ready') {
    await desktop.installUpdate();
  } else {
    state.updateStatus = { state: 'checking', message: 'Checking for updates…' };
    render();
    const res = await desktop.checkForUpdates();
    if (res?.state === 'dev' || res?.state === 'error') {
      state.updateStatus = { state: 'idle', message: res.message || '' };
      toast(res.message || 'Could not check updates.', 'info');
      render();
    }
  }
}

function handleAction(action, el, e) {
  switch (action) {
    case 'pick-files':
      pickFiles();
      break;
    case 'load-samples':
      loadSamples();
      break;
    case 'handle-update':
      handleUpdateClick();
      break;
    case 'apply-preset': {
      const preset = PRESETS.find((p) => p.id === el.dataset.preset);
      if (preset) {
        const keepEncoder = desktop ? state.settings.encoder : 'libx264';
        state.settings = {
          ...state.settings,
          ...preset.settings,
          encoder: keepEncoder,
          presetId: preset.id
        };
        persistPrefs();
        toast(`Applied ${preset.name}${state.masterLocked ? ' to all videos' : ''}.`, 'success');
        render();
      }
      break;
    }
    case 'set-content-type':
      state.settings.contentType = el.dataset.value;
      persistPrefs();
      render();
      break;
    case 'remove-item':
      state.queue = state.queue.filter((q) => q.id !== el.dataset.id);
      render();
      break;
    case 'clear-done':
      state.queue = state.queue.filter((q) => q.status !== 'done');
      render();
      break;
    case 'clear-all':
      state.queue = [];
      render();
      break;
    case 'open-result': {
      const item = state.queue.find((q) => q.id === el.dataset.id);
      if (!item) break;
      if (desktop && item.outputFilePath) {
        const folder = item.outputFilePath.replace(/[\\/][^\\/]+$/, '');
        desktop.openFolder(folder);
      } else if (item.resultBlob) {
        saveBlobToDestination(item.resultBlob, item.resultFilename || getItemOutputName(item), state.directoryHandle);
      }
      break;
    }
    case 'open-override':
      state.overrideModalId = el.dataset.id;
      render();
      break;
    case 'close-modal':
      state.overrideModalId = null;
      render();
      break;
    case 'close-modal-backdrop':
      if (e.target === el) {
        state.overrideModalId = null;
        render();
      }
      break;
    case 'save-override': {
      const item = state.queue.find((q) => q.id === el.dataset.id);
      if (item) {
        const enteredName = (document.getElementById('ov-name')?.value || '').trim();
        const origBase = stripExtension(item.name);
        item.customOutputName = enteredName && enteredName !== origBase ? enteredName : '';

        const newRf = Math.max(14, Math.min(36, Number(document.getElementById('ov-rf')?.value) || state.settings.rf));
        const newRes = document.getElementById('ov-res')?.value || state.settings.resolution;
        const newFps = document.getElementById('ov-fps')?.value || state.settings.fps;
        const newAudio = Number(document.getElementById('ov-audio')?.value) || state.settings.audioBitrate;

        const changedQuality =
          newRf !== state.settings.rf ||
          newRes !== state.settings.resolution ||
          newFps !== state.settings.fps ||
          newAudio !== Number(state.settings.audioBitrate);

        if (changedQuality) {
          item.override = { rf: newRf, resolution: newRes, fps: newFps, audioBitrate: newAudio };
          state.masterLocked = false;
        }
        persistPrefs();
        toast(`Updated ${getItemOutputName(item)}.`, 'success');
      }
      state.overrideModalId = null;
      render();
      break;
    }
    case 'reset-override': {
      const item = state.queue.find((q) => q.id === el.dataset.id);
      if (item) {
        item.override = null;
        toast('Reset to Master Profile.', 'info');
      }
      state.overrideModalId = null;
      render();
      break;
    }
    case 'choose-folder':
      chooseOutputFolder();
      break;
    case 'start-encode':
      runCompressionQueue();
      break;
    case 'stop-encoding':
      state.cancelRequested = true;
      if (desktop) {
        desktop.cancelCompression();
      } else {
        abortBrowserCompression();
      }
      toast('Stopping compression…', 'info');
      break;
    default:
      break;
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  handleAction(el.dataset.action, el, e);
});

async function initDesktopBridge() {
  if (!desktop) return;

  try {
    const info = await desktop.getAppInfo();
    if (info?.version) state.appVersion = info.version;
  } catch { /* ignore */ }

  try {
    const enc = await desktop.detectEncoders();
    if (enc?.available?.length) {
      state.fastestEncoder = enc.fastest;
      state.desktopEncoders = [
        { id: 'auto', label: `Auto Fastest (${enc.fastest.short})`, short: enc.fastest.short },
        ...enc.available
      ];
    }
  } catch { /* ignore */ }

  desktop.onProgress((data) => {
    const item = state.queue.find((q) => q.id === data.id);
    if (!item || item.status !== 'encoding') return;
    item.progress = data.percent;
    item.usedEngine = data.engine;
    const parts = [data.engine, `${data.percent}%`];
    if (data.durationSec > 0 && data.processedSec > 0) {
      parts.push(`${formatDuration(data.processedSec)} / ${formatDuration(data.durationSec)}`);
    }
    if (data.speed) parts.push(`${data.speed} speed`);
    if (data.fps) parts.push(`${data.fps} fps`);
    if (data.etaSec > 1) parts.push(`~${formatEta(data.etaSec)} left`);
    item.statusNote = parts.join(' · ');

    const row = document.querySelector(`.queue-item[data-id="${item.id}"]`);
    const fill = row?.querySelector('.progress-fill');
    const pill = row?.querySelector('.status-pill');
    const note = row?.querySelector('.item-status-note');
    if (fill) fill.style.width = `${data.percent}%`;
    if (pill) pill.textContent = `${data.percent}%`;
    if (note) note.textContent = item.statusNote;
  });

  desktop.onUpdateStatus((status) => {
    state.updateStatus = status;
    if (status.state === 'available') {
      toast(`New version v${status.version} available — click Update in the top bar!`, 'success');
    } else if (status.state === 'up-to-date') {
      toast(status.message, 'info');
    } else if (status.state === 'ready') {
      toast(`v${status.version} downloaded — click Restart to Update!`, 'success');
    } else if (status.state === 'error' && status.message) {
      toast(status.message, 'info');
    }
    render();
  });

  render();
}

render();
initDesktopBridge();
