import './styles.css';
import {
  AUDIO_BITRATES,
  DEFAULT_SETTINGS,
  ENCODERS,
  FILENAME_PATTERNS,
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
  buildFfmpegCommandString,
  buildHandBrakeCommandString,
  generateBashScript,
  generateBatLauncher,
  generatePowerShellScript,
  generateWatchFolderScript
} from './utils/commands.js';
import {
  buildOutputFilename,
  escapeHtml,
  formatBytes,
  formatDuration,
  formatEta,
  uid
} from './utils/format.js';
import { createTranslator } from './services/i18n.js';
import { probeLocalVideo } from './services/videoProbe.js';
import {
  abortBrowserCompression,
  compressFileInBrowser,
  requestWakeLock,
  saveBlobToDestination
} from './services/browserCompressor.js';

const STORAGE_KEY = 'crisppress.prefs.v1';

const ICONS = {
  upload: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
  lock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  unlock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>`,
  folder: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`,
  play: `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  stop: `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>`,
  terminal: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>`,
  sliders: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>`,
  trash: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`,
  download: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  copy: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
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
  tab: 'studio',
  lang: savedPrefs.lang || 'en',
  cliView: 'ffmpeg',
  masterLocked: savedPrefs.masterLocked ?? true,
  outputPath: savedPrefs.outputPath || 'D:\\Compressed Classes',
  directoryHandle: null,
  directoryName: '',
  settings: {
    ...DEFAULT_SETTINGS,
    ...(savedPrefs.settings || {})
  },
  queue: [],
  isEncoding: false,
  cancelRequested: false,
  overrideModalId: null,
  calc: {
    sizeGb: 2.5,
    minutes: 90,
    contentType: 'screen'
  },
  turboPreview: 'ps1'
};

let t = createTranslator(state.lang);

function persistPrefs() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        lang: state.lang,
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

function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t('copied'), 'success');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast(t('copied'), 'success');
  }
}

function computeTotals() {
  let totalIn = 0;
  let totalEst = 0;
  let totalTurboSec = 0;
  let doneCount = 0;
  let realFiles = 0;
  let hasLarge = false;

  for (const item of state.queue) {
    const eff = getEffectiveSettings(item);
    const est = estimateOutput(item, eff);
    totalIn += item.size;
    totalEst += item.status === 'done' && item.actualSize ? item.actualSize : est.estBytes;
    totalTurboSec += est.estSecondsTurbo;
    if (item.status === 'done') doneCount++;
    if (!item.isSample && item.file) {
      realFiles++;
      if (item.size >= 450 * 1024 * 1024) hasLarge = true;
    }
  }

  const savedBytes = Math.max(0, totalIn - totalEst);
  const savedPct = totalIn > 0 ? Math.round((savedBytes / totalIn) * 100) : 0;

  return { totalIn, totalEst, savedBytes, savedPct, totalTurboSec, doneCount, realFiles, hasLarge };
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
            <span class="brand-tag">${escapeHtml(t('brandTag'))}</span>
          </div>
        </div>

        <nav class="nav-segmented" aria-label="Primary navigation">
          <button id="nav-studio" class="nav-tab ${state.tab === 'studio' ? 'active' : ''}" data-action="switch-tab" data-tab="studio">${escapeHtml(t('navStudio'))}</button>
          <button id="nav-turbo" class="nav-tab ${state.tab === 'turbo' ? 'active' : ''}" data-action="switch-tab" data-tab="turbo">${escapeHtml(t('navTurbo'))}</button>
          <button id="nav-guide" class="nav-tab ${state.tab === 'guide' ? 'active' : ''}" data-action="switch-tab" data-tab="guide">${escapeHtml(t('navGuide'))}</button>
        </nav>

        <div class="topbar-actions">
          <div class="lang-toggle" role="group" aria-label="Language">
            <button id="lang-en" class="lang-btn ${state.lang === 'en' ? 'active' : ''}" data-action="set-lang" data-lang="en">EN</button>
            <button id="lang-ta" class="lang-btn ${state.lang === 'ta' ? 'active' : ''}" data-action="set-lang" data-lang="ta">தமிழ்</button>
          </div>
        </div>
      </div>
    </header>
  `;
}

function renderInspector() {
  const s = state.settings;
  const rfInfo = describeRf(s.rf, s.encoder);
  const currentEnc = ENCODERS.find((e) => e.id === s.encoder) || ENCODERS[0];
  const sampleFile = state.queue[0]?.name || 'Class_Recording_01.mp4';
  const cliCmd =
    state.cliView === 'handbrake'
      ? buildHandBrakeCommandString(sampleFile, s, state.outputPath || 'output')
      : buildFfmpegCommandString(sampleFile, s, state.outputPath || 'output');

  return `
    <aside class="inspector" aria-label="Master encoding settings">
      <div class="inspector-head">
        <h2>${escapeHtml(t('inspectorTitle'))}</h2>
        <span class="inspector-profile-badge">RF ${s.rf} · ${escapeHtml(currentEnc.short)}</span>
      </div>

      <div class="insp-group">
        <div class="insp-label"><span>${escapeHtml(t('presetLabel'))}</span></div>
        <div class="preset-grid">
          ${PRESETS.map((p) => {
            const active = s.presetId === p.id;
            const desc = state.lang === 'ta' ? p.descriptionTa : p.description;
            return `
              <button type="button" id="preset-${p.id}" class="preset-card ${active ? 'active' : ''}" data-action="apply-preset" data-preset="${p.id}">
                <div class="preset-card-top">
                  <span class="preset-name">${escapeHtml(p.name)}</span>
                  <span class="preset-tag ${p.badgeType}">${escapeHtml(p.tag)}</span>
                </div>
                <div class="preset-desc">${escapeHtml(desc)}</div>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-label"><span>${escapeHtml(t('contentTypeLabel'))}</span></div>
        <div class="segmented-2">
          <button type="button" id="type-screen" class="seg-btn ${s.contentType === 'screen' ? 'active' : ''}" data-action="set-content-type" data-value="screen">${escapeHtml(t('screenRec'))}</button>
          <button type="button" id="type-camera" class="seg-btn ${s.contentType === 'camera' ? 'active' : ''}" data-action="set-content-type" data-value="camera">${escapeHtml(t('cameraRec'))}</button>
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-label"><span>${escapeHtml(t('videoSection'))}</span></div>

        <div class="field">
          <label for="encoder-select">${escapeHtml(t('encoderLabel'))}</label>
          <select id="encoder-select" class="select" data-setting="encoder">
            ${ENCODERS.map(
              (e) => `<option value="${e.id}" ${s.encoder === e.id ? 'selected' : ''}>${escapeHtml(e.label)}</option>`
            ).join('')}
          </select>
          <div class="field-hint">${escapeHtml(currentEnc.note)}</div>
        </div>

        <div class="field">
          <div class="rf-header">
            <label for="rf-slider" style="margin:0;">${escapeHtml(t('qualityLabel'))}</label>
            <div>
              <span class="rf-badge">${escapeHtml(state.lang === 'ta' ? rfInfo.labelTa : rfInfo.label)}</span>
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
          <div class="field-hint">${escapeHtml(t('rfHelp'))}</div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="speed-select">${escapeHtml(t('speedLabel'))}</label>
            <select id="speed-select" class="select" data-setting="speedPreset">
              ${SPEED_PRESETS.map(
                (sp) => `<option value="${sp.id}" ${s.speedPreset === sp.id ? 'selected' : ''}>${escapeHtml(sp.label)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label for="tune-select">${escapeHtml(t('tuneLabel'))}</label>
            <select id="tune-select" class="select" data-setting="tune" ${s.encoder !== 'libx264' ? 'disabled' : ''}>
              ${TUNE_OPTIONS.map(
                (tn) => `<option value="${tn.id}" ${s.tune === tn.id ? 'selected' : ''}>${escapeHtml(tn.label)}</option>`
              ).join('')}
            </select>
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="res-select">${escapeHtml(t('resLabel'))}</label>
            <select id="res-select" class="select" data-setting="resolution">
              ${RESOLUTION_OPTIONS.map(
                (r) => `<option value="${r.id}" ${s.resolution === r.id ? 'selected' : ''}>${escapeHtml(r.label)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label for="fps-select">${escapeHtml(t('fpsLabel'))}</label>
            <select id="fps-select" class="select" data-setting="fps">
              ${FPS_OPTIONS.map(
                (f) => `<option value="${f.id}" ${s.fps === f.id ? 'selected' : ''}>${escapeHtml(f.label)}</option>`
              ).join('')}
            </select>
          </div>
        </div>

        <div class="field">
          <label for="container-select">${escapeHtml(t('containerLabel'))}</label>
          <select id="container-select" class="select" data-setting="container">
            <option value="mp4" ${s.container === 'mp4' ? 'selected' : ''}>MP4 (+faststart for instant seek)</option>
            <option value="mkv" ${s.container === 'mkv' ? 'selected' : ''}>MKV (Matroska Archive)</option>
          </select>
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-label"><span>${escapeHtml(t('audioSection'))}</span></div>
        <div class="field-row">
          <div class="field">
            <label for="audio-codec">${escapeHtml(t('audioCodecLabel'))}</label>
            <select id="audio-codec" class="select" data-setting="audioCodec">
              <option value="aac" ${s.audioCodec === 'aac' ? 'selected' : ''}>AAC</option>
              <option value="copy" ${s.audioCodec === 'copy' ? 'selected' : ''}>Copy (Original)</option>
            </select>
          </div>
          <div class="field">
            <label for="audio-bitrate">${escapeHtml(t('audioBitrateLabel'))}</label>
            <select id="audio-bitrate" class="select" data-setting="audioBitrate" ${s.audioCodec === 'copy' ? 'disabled' : ''}>
              ${AUDIO_BITRATES.map(
                (b) => `<option value="${b}" ${Number(s.audioBitrate) === b ? 'selected' : ''}>${b} kbps</option>`
              ).join('')}
            </select>
          </div>
        </div>
        <div class="field">
          <label for="audio-channels">${escapeHtml(t('audioChannelLabel'))}</label>
          <select id="audio-channels" class="select" data-setting="audioChannels" ${s.audioCodec === 'copy' ? 'disabled' : ''}>
            <option value="mono" ${s.audioChannels === 'mono' ? 'selected' : ''}>Mono (Best for Voice / Classes)</option>
            <option value="stereo" ${s.audioChannels === 'stereo' ? 'selected' : ''}>Stereo (Music / Dual audio)</option>
            <option value="source" ${s.audioChannels === 'source' ? 'selected' : ''}>Same as Source</option>
          </select>
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-label"><span>${escapeHtml(t('bgSection'))}</span></div>
        <div class="field">
          <label for="priority-select">${escapeHtml(t('priorityLabel'))}</label>
          <select id="priority-select" class="select" data-setting="priority">
            <option value="AboveNormal" ${s.priority === 'AboveNormal' ? 'selected' : ''}>Above Normal (Recommended · Smooth PC)</option>
            <option value="High" ${s.priority === 'High' ? 'selected' : ''}>High (Maximum Background Speed)</option>
            <option value="Normal" ${s.priority === 'Normal' ? 'selected' : ''}>Normal</option>
          </select>
        </div>
        <div class="toggle-line">
          <span>${escapeHtml(t('preventSleepLabel'))}</span>
          <label class="switch">
            <input type="checkbox" id="toggle-sleep" data-setting-bool="preventSleep" ${s.preventSleep ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="toggle-line">
          <span>${escapeHtml(t('noEcoLabel'))}</span>
          <label class="switch">
            <input type="checkbox" id="toggle-eco" data-setting-bool="noEcoQoS" ${s.noEcoQoS ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-label">
          <span>${escapeHtml(t('cmdPreviewLabel'))}</span>
          <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 7px;font-size:11px;" data-action="copy-cli">${ICONS.copy} ${escapeHtml(t('copyBtn'))}</button>
        </div>
        <div class="code-box">
          <div class="code-head">
            <div style="display:flex;gap:6px;">
              <button type="button" class="lang-btn ${state.cliView === 'ffmpeg' ? 'active' : ''}" data-action="set-cli-view" data-view="ffmpeg">FFmpeg</button>
              <button type="button" class="lang-btn ${state.cliView === 'handbrake' ? 'active' : ''}" data-action="set-cli-view" data-view="handbrake">HandBrakeCLI</button>
            </div>
            <span class="mono" style="font-size:10px;color:var(--text-muted);">${escapeHtml(buildOutputFilename(sampleFile, s))}</span>
          </div>
          <pre class="code-pre" id="cli-preview-text">${escapeHtml(cliCmd)}</pre>
        </div>
      </div>
    </aside>
  `;
}

function renderQueueItem(item) {
  const eff = getEffectiveSettings(item);
  const est = estimateOutput(item, eff);
  const encObj = ENCODERS.find((e) => e.id === eff.encoder) || ENCODERS[0];
  const hasOverride = !state.masterLocked && !!item.override;
  const displayOutSize = item.status === 'done' && item.actualSize ? item.actualSize : est.estBytes;
  const savedPct = Math.max(0, Math.round((1 - displayOutSize / Math.max(1, item.size)) * 100));

  const statusLabels = {
    queued: 'Queued',
    encoding: `${item.progress || 0}%`,
    done: 'Compressed',
    error: 'Failed'
  };

  return `
    <div class="queue-item" data-id="${item.id}">
      <div class="thumb">
        ${item.thumbnail ? `<img src="${item.thumbnail}" alt="" />` : `${item.height || 1080}p`}
      </div>

      <div class="item-main">
        <div class="item-top">
          <span class="item-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
          ${item.isSample ? `<span class="mini-tag">${escapeHtml(t('sampleBadge'))}</span>` : ''}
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
          <span class="mono" style="font-size:11px;color:var(--text-muted);">${escapeHtml(encObj.short)} · RF ${eff.rf} · ${eff.resolution}</span>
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
          item.resultBlob
            ? `<button type="button" class="icon-btn" title="Download compressed video" data-action="download-item" data-id="${item.id}">${ICONS.download}</button>`
            : ''
        }
        <button type="button" class="icon-btn" title="${state.masterLocked ? 'Unlock Master Lock to customize this video' : 'Customize this video'}" data-action="open-override" data-id="${item.id}">${ICONS.sliders}</button>
        <button type="button" class="icon-btn danger" title="Remove from queue" data-action="remove-item" data-id="${item.id}" ${item.status === 'encoding' ? 'disabled' : ''}>${ICONS.trash}</button>
      </div>
    </div>
  `;
}

function renderStudioView() {
  const totals = computeTotals();
  const showLargeAdvice = totals.hasLarge || state.settings.encoder !== 'libx264';

  return `
    <div class="studio-grid">
      <main>
        <section class="hero-compact">
          <h1>${escapeHtml(t('heroTitle'))}</h1>
          <p>${escapeHtml(t('heroSub'))}</p>
        </section>

        <div id="dropzone" class="dropzone" role="button" tabindex="0" aria-label="Add videos">
          <input id="file-input" type="file" accept="video/*,.mkv,.avi,.mov,.mp4,.webm,.m4v" multiple class="sr-only" />
          <div class="dropzone-left">
            <div class="drop-icon">${ICONS.upload}</div>
            <div>
              <div class="drop-title">${escapeHtml(t('dropTitle'))}</div>
              <div class="drop-sub">${escapeHtml(t('dropSub'))}</div>
            </div>
          </div>
          <div class="drop-buttons">
            <button type="button" id="btn-add-videos" class="btn btn-primary btn-sm" data-action="pick-files">${escapeHtml(t('addVideos'))}</button>
            <button type="button" id="btn-load-samples" class="btn btn-secondary btn-sm" data-action="load-samples">${escapeHtml(t('loadSamples'))}</button>
          </div>
        </div>

        <div class="lock-bar ${state.masterLocked ? 'is-locked' : ''}">
          <div class="lock-info">
            <div class="lock-icon">${state.masterLocked ? ICONS.lock : ICONS.unlock}</div>
            <div>
              <div class="lock-title-row">
                <span class="lock-title">${escapeHtml(t('masterLockTitle'))}</span>
                <span class="lock-state-tag">${escapeHtml(state.masterLocked ? t('masterLockOn') : t('masterLockOff'))}</span>
              </div>
              <div class="lock-desc">${escapeHtml(t('masterLockDesc'))}</div>
            </div>
          </div>
          <label class="switch" title="${escapeHtml(t('masterLockTitle'))}">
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

        ${
          showLargeAdvice
            ? `
          <div class="advice-note">
            <div>
              ${
                totals.hasLarge
                  ? `<strong>Large 2–3 GB file detected:</strong> Browser compression works great for clips under ~400 MB, while <strong>Turbo Engine</strong> runs at 100% native CPU/GPU speed even when minimized (no Windows EcoQoS slowdown) and writes directly to your Save As folder.`
                  : `<strong>Hardware / H.265 encoder selected:</strong> For <code>${escapeHtml(state.settings.encoder)}</code>, use <strong>Export Turbo Script</strong> for blazing-fast native encoding. Browser mode automatically uses universal <code>H.264 (x264)</code>.`
              }
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-action="switch-tab" data-tab="turbo">Open Turbo Engine</button>
          </div>
        `
            : ''
        }

        <section class="queue-section" aria-label="Compression queue">
          <div class="queue-header">
            <div class="queue-title">
              Batch Queue <span class="count-chip">${state.queue.length}</span>
              ${totals.totalTurboSec > 0 ? `<span style="font-size:11.5px;color:var(--text-muted);font-weight:400;">Turbo est. ~${formatEta(totals.totalTurboSec)}</span>` : ''}
            </div>
            <div class="queue-actions">
              ${totals.doneCount > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-action="clear-done">${escapeHtml(t('clearDone'))}</button>` : ''}
              ${state.queue.length > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-action="clear-all" ${state.isEncoding ? 'disabled' : ''}>${escapeHtml(t('clearAll'))}</button>` : ''}
            </div>
          </div>

          ${
            state.queue.length === 0
              ? `
            <div class="queue-empty">
              <div class="queue-empty-title">${escapeHtml(t('queueEmpty'))}</div>
              <div class="queue-empty-sub">${escapeHtml(t('queueEmptySub'))}</div>
              <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" data-action="pick-files">${escapeHtml(t('addVideos'))}</button>
                <button type="button" class="btn btn-secondary btn-sm" data-action="load-samples">${escapeHtml(t('loadSamples'))}</button>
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

function renderTurboView() {
  const psScript = generatePowerShellScript({
    files: state.queue,
    settings: state.settings,
    outputPath: state.outputPath,
    locked: state.masterLocked
  });
  const watchScript = generateWatchFolderScript({
    settings: state.settings,
    outputPath: state.outputPath
  });
  const bashScript = generateBashScript({
    files: state.queue,
    settings: state.settings,
    outputPath: state.outputPath
  });

  const previewMap = {
    ps1: { label: 'crisppress-batch.ps1', code: psScript },
    watch: { label: 'crisppress-watch.ps1', code: watchScript },
    sh: { label: 'crisppress-batch.sh', code: bashScript }
  };
  const currentPreview = previewMap[state.turboPreview] || previewMap.ps1;

  return `
    <div class="page-stack">
      <section class="panel">
        <h2>Turbo Background Engine — Full Speed Even Minimized</h2>
        <p class="lead">
          Browser tabs and Windows 11 Efficiency Mode (EcoQoS) throttle heavy 2–3 GB video encodes whenever you switch windows.
          Run your exact locked CrispPress queue locally via native FFmpeg at <strong>${escapeHtml(state.settings.priority)}</strong> priority — zero slowdown, hardware GPU support, and direct saving to <code>${escapeHtml(state.outputPath)}</code>.
        </p>

        <div class="three-col">
          <div class="step-card">
            <div class="step-num">STEP 01</div>
            <h3>Install FFmpeg once</h3>
            <p>On Windows PowerShell or Terminal, run this one-liner (free & official):</p>
            <div class="code-box">
              <pre class="code-pre">winget install Gyan.FFmpeg</pre>
            </div>
          </div>

          <div class="step-card">
            <div class="step-num">STEP 02</div>
            <h3>Download your batch runner</h3>
            <p>Contains your locked preset (<strong>${escapeHtml(state.settings.encoder)} · RF ${state.settings.rf} · ${escapeHtml(state.settings.resolution)}</strong>), output path, and all ${state.queue.length || 'folder'} queued videos.</p>
            <button type="button" class="btn btn-primary btn-sm" data-action="download-ps1">${ICONS.download} Download PowerShell Script</button>
          </div>

          <div class="step-card">
            <div class="step-num">STEP 03</div>
            <h3>Run & minimize freely</h3>
            <p>Double-click <code>Run-CrispPress.bat</code> in the same folder. Minimize the window and continue working — it keeps encoding at full speed with sleep prevention.</p>
            <button type="button" class="btn btn-secondary btn-sm" data-action="download-bat">${ICONS.download} Download .bat Launcher</button>
          </div>
        </div>
      </section>

      <section class="panel">
        <h2>All Generated Scripts</h2>
        <p class="lead">Every script reflects your current Master Profile (${escapeHtml(state.settings.encoder)}, RF ${state.settings.rf}, ${escapeHtml(state.settings.speedPreset)}, ${escapeHtml(state.settings.resolution)}, ${state.settings.audioCodec === 'copy' ? 'Audio Copy' : `AAC ${state.settings.audioBitrate}k ${state.settings.audioChannels}`}) and Save As path.</p>

        <div class="three-col" style="margin-bottom:16px;">
          <div class="script-card">
            <div>
              <h3>Windows Batch (.ps1)</h3>
              <p>Processes ${state.queue.length ? `your ${state.queue.length} queued file(s)` : 'all videos in a folder'} sequentially at <strong>${escapeHtml(state.settings.priority)}</strong> priority with total GB saved summary.</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" data-action="download-ps1">${ICONS.download} .ps1</button>
              <button type="button" class="btn btn-secondary btn-sm" data-action="download-bat">${ICONS.download} .bat</button>
            </div>
          </div>

          <div class="script-card">
            <div>
              <h3>Auto-Watch Folder (.ps1)</h3>
              <p>Runs quietly in the background. Every time Snipping Tool saves a new class recording, it automatically compresses it into your output folder.</p>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-action="download-watch">${ICONS.download} Download Watch Script</button>
          </div>

          <div class="script-card">
            <div>
              <h3>macOS / Linux (.sh)</h3>
              <p>Uses <code>caffeinate</code> on macOS to stop sleep while compressing an entire folder of lecture videos.</p>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-action="download-sh">${ICONS.download} Download .sh Script</button>
          </div>
        </div>

        <div class="code-box">
          <div class="code-head">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="lang-btn ${state.turboPreview === 'ps1' ? 'active' : ''}" data-action="set-turbo-preview" data-preview="ps1">crisppress-batch.ps1</button>
              <button type="button" class="lang-btn ${state.turboPreview === 'watch' ? 'active' : ''}" data-action="set-turbo-preview" data-preview="watch">crisppress-watch.ps1</button>
              <button type="button" class="lang-btn ${state.turboPreview === 'sh' ? 'active' : ''}" data-action="set-turbo-preview" data-preview="sh">crisppress-batch.sh</button>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 8px;font-size:11px;" data-action="copy-turbo">${ICONS.copy} ${escapeHtml(t('copyBtn'))}</button>
          </div>
          <pre class="code-pre" style="max-height:360px;">${escapeHtml(currentPreview.code)}</pre>
        </div>
      </section>

      <section class="panel">
        <h2>Windows 11 Background Slowdown Fix (Even for HandBrake)</h2>
        <p class="lead">
          Windows 11 automatically puts minimized apps into <strong>Efficiency Mode (EcoQoS)</strong> and moves threads onto slower E-cores.
          Run this once in an Administrator Command Prompt if you want to exempt HandBrake or FFmpeg from background throttling:
        </p>
        <div class="two-col">
          <div class="code-box">
            <div class="code-head">
              <span>Disable Power Throttling (Full Speed)</span>
              <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 7px;font-size:11px;" data-action="copy-eco-fix">${ICONS.copy} Copy</button>
            </div>
            <pre class="code-pre">powercfg /powerthrottling disable /path "C:\\Program Files\\HandBrake\\HandBrake.exe"</pre>
          </div>
          <div class="code-box">
            <div class="code-head">
              <span>Undo / Reset Default</span>
              <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 7px;font-size:11px;" data-action="copy-eco-undo">${ICONS.copy} Copy</button>
            </div>
            <pre class="code-pre">powercfg /powerthrottling reset /path "C:\\Program Files\\HandBrake\\HandBrake.exe"</pre>
          </div>
        </div>
        <p class="field-hint" style="margin-top:10px;">Tip: In <strong>Settings → System → Power &amp; battery</strong>, also switch Power Mode to <strong>Best performance</strong> while plugged in.</p>
      </section>
    </div>
  `;
}

function renderGuideView() {
  const dummyVideo = {
    size: state.calc.sizeGb * 1024 ** 3,
    duration: state.calc.minutes * 60,
    width: 1920,
    height: 1080
  };
  const comparePresets = PRESETS.slice(0, 4).map((p) => ({
    preset: p,
    est: estimateOutput(dummyVideo, { ...DEFAULT_SETTINGS, ...p.settings, contentType: state.calc.contentType })
  }));

  return `
    <div class="page-stack">
      <section class="panel">
        <h2>Why HandBrake Works Well — And What CrispPress Fixes</h2>
        <p class="lead">
          Windows Snipping Tool saves uncompressed/high-bitrate MP4 recordings (often <strong>2–3 GB per 90-minute class</strong>).
          Because class recordings are mostly static slides, code editors, and voice audio, switching to Constant Quality (<strong>RF 25</strong>) preserves razor-sharp readable text while cutting file sizes by <strong>80–90%</strong>.
        </p>

        <div class="table-wrap">
          <table class="cmp-table">
            <thead>
              <tr>
                <th>Feature / Pain Point</th>
                <th>HandBrake</th>
                <th>CrispPress</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Bulk Preset Consistency</strong></td>
                <td class="warn">Must watch presets carefully when adding videos individually; easy to reset settings.</td>
                <td class="good">Master Profile Lock ON by default — apply exact RF 25 &amp; audio to ALL 10+ videos once.</td>
              </tr>
              <tr>
                <td><strong>Background Encoding Speed</strong></td>
                <td class="warn">Throttled by Windows 11 Efficiency Mode (EcoQoS) &amp; E-cores when minimized.</td>
                <td class="good">Launches FFmpeg at AboveNormal / High priority + sleep guard &amp; EcoQoS bypass.</td>
              </tr>
              <tr>
                <td><strong>Screen-Recording Tuning</strong></td>
                <td>Generic <code>Fast 1080p30</code> tuned for live-action camera footage (128k stereo audio).</td>
                <td class="good">Includes <code>Lecture Sharp 1080p30</code> (<code>stillimage</code> tune + AAC Mono 96k voice optimization).</td>
              </tr>
              <tr>
                <td><strong>Output Folder (“Save As”)</strong></td>
                <td>Works, but filename collisions happen easily across bulk runs.</td>
                <td class="good">Persistent Save As folder + pattern tokens (<code>{name}_compressed</code>, <code>{name}_RF25</code>).</td>
              </tr>
              <tr>
                <td><strong>No-Install Quick Compression</strong></td>
                <td>Requires desktop install first.</td>
                <td class="good">Works directly in your browser for clips, plus 1-click Turbo script for huge 2–3 GB queues.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <h2>Interactive Class Recording Size Calculator</h2>
        <p class="lead">Compare HandBrake’s presets against CrispPress lecture presets for your typical Snipping Tool recording.</p>

        <div class="calc-bar">
          <div class="field" style="margin:0;">
            <label for="calc-gb">Original Video Size (GB)</label>
            <input id="calc-gb" type="number" step="0.1" min="0.2" max="50" class="input mono" value="${state.calc.sizeGb}" />
          </div>
          <div class="field" style="margin:0;">
            <label for="calc-min">Class Duration (Minutes)</label>
            <input id="calc-min" type="number" step="5" min="5" max="600" class="input mono" value="${state.calc.minutes}" />
          </div>
          <div class="field" style="margin:0;">
            <label for="calc-type">Recording Type</label>
            <select id="calc-type" class="select">
              <option value="screen" ${state.calc.contentType === 'screen' ? 'selected' : ''}>Screen Recording / Class Slides</option>
              <option value="camera" ${state.calc.contentType === 'camera' ? 'selected' : ''}>Camera / Live Video</option>
            </select>
          </div>
        </div>

        <div class="table-wrap">
          <table class="cmp-table">
            <thead>
              <tr>
                <th>Preset</th>
                <th>Codec &amp; RF</th>
                <th>Est. Output</th>
                <th>Space Saved</th>
                <th>Turbo Time (Est.)</th>
              </tr>
            </thead>
            <tbody>
              ${comparePresets
                .map(
                  ({ preset, est }) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(preset.name)}</strong>
                    <div style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(preset.settings.resolution)} · ${preset.settings.fps}fps · AAC ${preset.settings.audioBitrate}k ${preset.settings.audioChannels}</div>
                  </td>
                  <td class="mono">${escapeHtml(preset.settings.encoder)} · RF ${preset.settings.rf}</td>
                  <td class="mono" style="font-weight:600;">~${formatBytes(est.estBytes)}</td>
                  <td class="good mono">-${est.savedPct}% (${formatBytes(est.savedBytes)})</td>
                  <td class="mono">~${formatEta(est.estSecondsTurbo)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <h2>Recommended Settings for Rewatching Classes</h2>
        <div class="three-col">
          <div class="step-card">
            <div class="step-num">BEST ALL-ROUND</div>
            <h3>Lecture Sharp 1080p30</h3>
            <p>H.264 · RF 25 · Fast · <code>stillimage</code> · AAC Mono 96k. Keeps code editors, formulas, and whiteboard text crystal clear on laptops &amp; phones.</p>
          </div>
          <div class="step-card">
            <div class="step-num">LOWEST STORAGE</div>
            <h3>Lecture Tiny 720p24</h3>
            <p>H.265 · RF 26 · Fast · 24 fps · AAC Mono 64k. Ideal if you have 20+ recorded classes and want to free tens of gigabytes safely.</p>
          </div>
          <div class="step-card">
            <div class="step-num">FASTEST ENCODE</div>
            <h3>H.264 (NVENC / QSV)</h3>
            <p>In the Turbo Engine, switch Video Encoder to your GPU (NVIDIA NVENC or Intel Quick Sync) to finish a 90-minute video in just a few minutes.</p>
          </div>
        </div>
      </section>
    </div>
  `;
}

function renderActionDock() {
  const totals = computeTotals();
  const canBrowserRun = totals.realFiles > 0 && !state.isEncoding;

  return `
    <div class="action-dock">
      <div class="dock-inner">
        <div class="save-group">
          <span class="save-label" title="${escapeHtml(t('saveToLabel'))}">Save As</span>
          <div class="save-input-wrap">
            <input id="output-path-input" type="text" class="save-path-input" aria-label="${escapeHtml(t('saveToLabel'))}" value="${escapeHtml(state.outputPath)}" placeholder="D:\\Compressed Classes" />
            <select id="pattern-select" class="select pattern-select" data-setting="filenamePattern" title="Output filename pattern">
              ${FILENAME_PATTERNS.map(
                (fp) => `<option value="${fp.id}" ${state.settings.filenamePattern === fp.id ? 'selected' : ''}>${escapeHtml(fp.label)}</option>`
              ).join('')}
            </select>
            <button type="button" id="btn-choose-folder" class="btn btn-secondary btn-sm" data-action="choose-folder">
              ${ICONS.folder} ${escapeHtml(state.directoryName ? state.directoryName : t('chooseFolder'))}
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
              ? `<button type="button" id="btn-stop-encode" class="btn btn-danger btn-sm" data-action="stop-encoding">${ICONS.stop} ${escapeHtml(t('stopEncoding'))}</button>`
              : `<button type="button" id="btn-compress-browser" class="btn btn-secondary btn-sm" data-action="start-browser-encode" ${canBrowserRun ? '' : 'disabled'} title="${totals.realFiles === 0 ? 'Add real local videos to compress in browser' : 'Compress queued videos directly in your browser'}">${ICONS.play} ${escapeHtml(t('compressBrowser'))}</button>`
          }
          <button type="button" id="btn-export-turbo" class="btn btn-primary btn-sm" data-action="export-turbo">${ICONS.terminal} ${escapeHtml(t('exportTurbo'))}</button>
        </div>
      </div>
    </div>
  `;
}

function renderOverrideModal() {
  if (!state.overrideModalId) return '';
  const item = state.queue.find((q) => q.id === state.overrideModalId);
  if (!item) return '';
  const eff = getEffectiveSettings(item);

  return `
    <div class="modal-backdrop" data-action="close-modal-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Per-video override">
        <div class="modal-head">
          <h3>Custom Override</h3>
          <button type="button" class="icon-btn" data-action="close-modal">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div style="font-size:12.5px;color:var(--text-secondary);margin-bottom:14px;">
            <strong style="color:var(--text-primary);">${escapeHtml(item.name)}</strong>
            ${state.masterLocked ? `<div style="margin-top:6px;color:var(--accent);">Saving this override will turn off Master Profile Lock for this item while keeping your other videos consistent.</div>` : ''}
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
          ${item.override ? `<button type="button" class="btn btn-ghost btn-sm" data-action="reset-override" data-id="${item.id}">Use Master Profile</button>` : ''}
          <button type="button" class="btn btn-secondary btn-sm" data-action="close-modal">Cancel</button>
          <button type="button" class="btn btn-primary btn-sm" data-action="save-override" data-id="${item.id}">Save Override</button>
        </div>
      </div>
    </div>
  `;
}

function render() {
  t = createTranslator(state.lang);
  const root = document.getElementById('app');
  if (!root) return;

  let body = '';
  if (state.tab === 'studio') body = renderStudioView();
  if (state.tab === 'turbo') body = renderTurboView();
  if (state.tab === 'guide') body = renderGuideView();

  root.innerHTML = `
    ${renderHeader()}
    <div class="shell">${body}</div>
    ${renderActionDock()}
    ${renderOverrideModal()}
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
      if (e.dataTransfer?.files?.length) {
        addLocalFiles(Array.from(e.dataTransfer.files));
      }
    });
    dropzone.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      fileInput?.click();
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
          ? 'Master Profile locked across all queued videos.'
          : 'Master Profile unlocked — you can override individual videos.',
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
      const cliPre = document.getElementById('cli-preview-text');
      if (cliPre) {
        const sampleFile = state.queue[0]?.name || 'Class_Recording_01.mp4';
        cliPre.textContent =
          state.cliView === 'handbrake'
            ? buildHandBrakeCommandString(sampleFile, state.settings, state.outputPath || 'output')
            : buildFfmpegCommandString(sampleFile, state.settings, state.outputPath || 'output');
      }
    });
  }

  // Setting selects & slider
  document.querySelectorAll('[data-setting]').forEach((el) => {
    if (el.type === 'range') {
      el.addEventListener('input', (e) => {
        const val = Number(e.target.value);
        state.settings.rf = val;
        state.settings.presetId = 'custom';
        const rfValEl = document.getElementById('rf-value');
        if (rfValEl) rfValEl.textContent = String(val);
        const rfInfo = describeRf(val, state.settings.encoder);
        const badgeEl = document.querySelector('.rf-badge');
        if (badgeEl) badgeEl.textContent = state.lang === 'ta' ? rfInfo.labelTa : rfInfo.label;
        const profBadge = document.querySelector('.inspector-profile-badge');
        const currentEnc = ENCODERS.find((enc) => enc.id === state.settings.encoder) || ENCODERS[0];
        if (profBadge) profBadge.textContent = `RF ${val} · ${currentEnc.short}`;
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
      if (key !== 'filenamePattern' && key !== 'priority') {
        state.settings.presetId = 'custom';
      }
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

  // Calculator inputs on guide tab
  const calcGb = document.getElementById('calc-gb');
  const calcMin = document.getElementById('calc-min');
  const calcType = document.getElementById('calc-type');
  if (calcGb) {
    calcGb.addEventListener('change', (e) => {
      state.calc.sizeGb = Math.max(0.1, Number(e.target.value) || 2.5);
      render();
    });
  }
  if (calcMin) {
    calcMin.addEventListener('change', (e) => {
      state.calc.minutes = Math.max(1, Number(e.target.value) || 90);
      render();
    });
  }
  if (calcType) {
    calcType.addEventListener('change', (e) => {
      state.calc.contentType = e.target.value;
      render();
    });
  }
}

async function addLocalFiles(files) {
  const accepted = files.filter(
    (f) => f.type.startsWith('video/') || /\.(mp4|mkv|mov|avi|webm|m4v|wmv|flv)$/i.test(f.name)
  );
  if (accepted.length === 0) {
    toast('Please drop video files (.mp4, .mkv, .mov, .avi, .webm).', 'error');
    return;
  }

  // Remove sample entries automatically when the user drops their first real videos
  if (state.queue.some((q) => q.isSample)) {
    state.queue = state.queue.filter((q) => !q.isSample);
  }

  const newItems = accepted.map((file) => ({
    id: uid(),
    file,
    name: file.name,
    size: file.size,
    duration: 0,
    width: 1920,
    height: 1080,
    thumbnail: null,
    isSample: false,
    status: 'queued',
    progress: 0,
    statusNote: '',
    override: null,
    resultBlob: null,
    resultFilename: '',
    actualSize: null,
    error: ''
  }));

  state.queue.push(...newItems);
  toast(`Added ${newItems.length} video${newItems.length === 1 ? '' : 's'} to queue.`, 'success');
  render();

  for (const item of newItems) {
    const meta = await probeLocalVideo(item.file);
    item.duration = meta.duration;
    item.width = meta.width;
    item.height = meta.height;
    item.thumbnail = meta.thumbnail;
    render();
  }
}

function loadSamples() {
  const existingIds = new Set(state.queue.map((q) => q.id));
  let added = 0;
  for (const s of SAMPLE_VIDEOS) {
    if (!existingIds.has(s.id)) {
      state.queue.push({
        ...s,
        status: 'queued',
        progress: 0,
        statusNote: '',
        override: null,
        resultBlob: null,
        actualSize: null,
        error: ''
      });
      added++;
    }
  }
  toast(added ? `Loaded ${added} sample class recordings.` : 'Sample recordings already loaded.', 'info');
  render();
}

async function chooseOutputFolder() {
  if ('showDirectoryPicker' in window) {
    try {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
      state.directoryHandle = handle;
      state.directoryName = handle.name;
      if (!state.outputPath || state.outputPath === 'D:\\Compressed Classes') {
        state.outputPath = handle.name;
      }
      persistPrefs();
      toast(`Direct save folder set: ${handle.name}`, 'success');
      render();
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  toast('Type your folder path in the Save As box (used by Turbo scripts).', 'info');
  document.getElementById('output-path-input')?.focus();
}

async function runBrowserQueue() {
  const targets = state.queue.filter((q) => !q.isSample && q.file && q.status !== 'done');
  if (targets.length === 0) {
    toast('Add local video files first (sample entries are for preview & script export).', 'info');
    return;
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
    item.progress = 2;
    item.statusNote = 'Preparing encoder…';
    item.error = '';
    render();

    try {
      const result = await compressFileInBrowser({
        file: item.file,
        settings: eff,
        onStatus: (msg) => {
          item.statusNote = msg;
          render();
        },
        onProgress: (pct) => {
          item.progress = pct;
          item.statusNote = `Encoding in browser · ${pct}%`;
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
      item.resultBlob = result.blob;
      item.resultFilename = result.filename;
      item.actualSize = result.size;

      const saveRes = await saveBlobToDestination(result.blob, result.filename, state.directoryHandle);
      item.statusNote = saveRes.savedDirectly
        ? `Saved directly to ${state.directoryName}/${result.filename}`
        : `Ready & downloaded as ${result.filename}`;
      if (result.fallbackApplied) {
        item.statusNote += ' (used universal H.264 in browser)';
      }
      render();
    } catch (err) {
      if (state.cancelRequested) {
        item.status = 'queued';
        item.progress = 0;
        item.statusNote = '';
      } else {
        item.status = 'error';
        item.error = err?.message || 'Compression failed. Try Turbo Engine for large files.';
      }
      render();
    }
  }

  if (wakeLock) {
    try { await wakeLock.release(); } catch { /* ignore */ }
  }
  state.isEncoding = false;
  if (!state.cancelRequested) {
    toast('Queue finished! Check your saved videos.', 'success');
  }
  render();
}

function handleAction(action, el, e) {
  switch (action) {
    case 'switch-tab':
      state.tab = el.dataset.tab;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    case 'set-lang':
      state.lang = el.dataset.lang;
      persistPrefs();
      render();
      break;
    case 'pick-files':
      document.getElementById('file-input')?.click();
      break;
    case 'load-samples':
      loadSamples();
      break;
    case 'apply-preset': {
      const preset = PRESETS.find((p) => p.id === el.dataset.preset);
      if (preset) {
        state.settings = {
          ...state.settings,
          ...preset.settings,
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
    case 'set-cli-view':
      state.cliView = el.dataset.view;
      render();
      break;
    case 'copy-cli': {
      const text = document.getElementById('cli-preview-text')?.textContent || '';
      if (text) copyText(text);
      break;
    }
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
    case 'download-item': {
      const item = state.queue.find((q) => q.id === el.dataset.id);
      if (item?.resultBlob) {
        saveBlobToDestination(item.resultBlob, item.resultFilename || buildOutputFilename(item.name, state.settings), state.directoryHandle);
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
        item.override = {
          rf: Math.max(14, Math.min(36, Number(document.getElementById('ov-rf')?.value) || 25)),
          resolution: document.getElementById('ov-res')?.value || state.settings.resolution,
          fps: document.getElementById('ov-fps')?.value || state.settings.fps,
          audioBitrate: Number(document.getElementById('ov-audio')?.value) || state.settings.audioBitrate
        };
        state.masterLocked = false;
        persistPrefs();
        toast(`Saved custom override for ${item.name}.`, 'success');
      }
      state.overrideModalId = null;
      render();
      break;
    }
    case 'reset-override': {
      const item = state.queue.find((q) => q.id === el.dataset.id);
      if (item) {
        item.override = null;
        toast(`Reverted ${item.name} to Master Profile.`, 'info');
      }
      state.overrideModalId = null;
      render();
      break;
    }
    case 'choose-folder':
      chooseOutputFolder();
      break;
    case 'start-browser-encode':
      runBrowserQueue();
      break;
    case 'stop-encoding':
      state.cancelRequested = true;
      abortBrowserCompression();
      toast('Stopping browser compression…', 'info');
      break;
    case 'export-turbo':
      state.tab = 'turbo';
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    case 'set-turbo-preview':
      state.turboPreview = el.dataset.preview;
      render();
      break;
    case 'copy-turbo': {
      const ps = generatePowerShellScript({ files: state.queue, settings: state.settings, outputPath: state.outputPath, locked: state.masterLocked });
      const ws = generateWatchFolderScript({ settings: state.settings, outputPath: state.outputPath });
      const sh = generateBashScript({ files: state.queue, settings: state.settings, outputPath: state.outputPath });
      copyText(state.turboPreview === 'watch' ? ws : state.turboPreview === 'sh' ? sh : ps);
      break;
    }
    case 'download-ps1':
      downloadTextFile(
        'crisppress-batch.ps1',
        generatePowerShellScript({ files: state.queue, settings: state.settings, outputPath: state.outputPath, locked: state.masterLocked })
      );
      toast('Downloaded crisppress-batch.ps1', 'success');
      break;
    case 'download-bat':
      downloadTextFile('Run-CrispPress.bat', generateBatLauncher());
      toast('Downloaded Run-CrispPress.bat', 'success');
      break;
    case 'download-watch':
      downloadTextFile(
        'crisppress-watch.ps1',
        generateWatchFolderScript({ settings: state.settings, outputPath: state.outputPath })
      );
      toast('Downloaded crisppress-watch.ps1', 'success');
      break;
    case 'download-sh':
      downloadTextFile(
        'crisppress-batch.sh',
        generateBashScript({ files: state.queue, settings: state.settings, outputPath: state.outputPath })
      );
      toast('Downloaded crisppress-batch.sh', 'success');
      break;
    case 'copy-eco-fix':
      copyText('powercfg /powerthrottling disable /path "C:\\Program Files\\HandBrake\\HandBrake.exe"');
      break;
    case 'copy-eco-undo':
      copyText('powercfg /powerthrottling reset /path "C:\\Program Files\\HandBrake\\HandBrake.exe"');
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

render();
