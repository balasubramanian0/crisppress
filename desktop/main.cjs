const { app, BrowserWindow, dialog, ipcMain, powerSaveBlocker, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Resolve bundled ffmpeg/ffprobe binaries cleanly inside or outside app.asar
function resolveBinary(rawPath) {
  if (!rawPath) return '';
  return rawPath.includes('app.asar')
    ? rawPath.replace('app.asar', 'app.asar.unpacked')
    : rawPath;
}

const ffmpegPath = resolveBinary(require('ffmpeg-static'));
const ffprobePath = resolveBinary(require('ffprobe-static').path);

let mainWindow = null;
let activeChild = null;
let activeCancelled = false;
let sleepBlockerId = null;
let cachedEncoders = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 920,
    minHeight: 640,
    backgroundColor: '#0f1114',
    title: 'CrispPress',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false // Full speed even when minimized or behind other apps!
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function sendUpdateStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update:status', payload);
  }
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    sendUpdateStatus({ state: 'checking', message: 'Checking for updates…' });
  });

  autoUpdater.on('update-available', (info) => {
    sendUpdateStatus({
      state: 'available',
      version: info.version,
      message: `Update v${info.version} available`
    });
  });

  autoUpdater.on('update-not-available', () => {
    sendUpdateStatus({ state: 'up-to-date', message: `Up to date (v${app.getVersion()})` });
  });

  autoUpdater.on('download-progress', (prog) => {
    sendUpdateStatus({
      state: 'downloading',
      percent: Math.round(prog.percent || 0),
      message: `Downloading update · ${Math.round(prog.percent || 0)}%`
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    sendUpdateStatus({
      state: 'ready',
      version: info.version,
      message: `v${info.version} ready — click to restart`
    });
  });

  autoUpdater.on('error', (err) => {
    sendUpdateStatus({
      state: 'error',
      message: err?.message?.includes('404')
        ? 'No newer release found yet.'
        : 'Could not check updates right now.'
    });
  });

  // Check quietly shortly after launch
  setTimeout(() => {
    if (app.isPackaged) {
      autoUpdater.checkForUpdates().catch(() => {});
    }
  }, 5000);
}

/**
 * Elevates child process priority so Windows 11 Efficiency Mode (EcoQoS)
 * never throttles encoding when the app is minimized or unfocused.
 */
function boostProcessPriority(pid) {
  if (!pid) return;
  try {
    os.setPriority(pid, os.constants.priority.PRIORITY_ABOVE_NORMAL);
  } catch {
    /* ignore permission limits */
  }
}

function testEncoder(encoderName) {
  return new Promise((resolve) => {
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=black:s=1280x720:d=0.1',
      '-frames:v',
      '1',
      '-c:v',
      encoderName,
      ...(encoderName === 'h264_nvenc'
        ? ['-pix_fmt', 'yuv420p']
        : encoderName === 'h264_qsv'
          ? ['-pix_fmt', 'nv12']
          : []),
      '-f',
      'null',
      '-'
    ];

    let finished = false;
    const child = spawn(ffmpegPath, args, { windowsHide: true });
    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        try { child.kill(); } catch { /* ignore */ }
        resolve(false);
      }
    }, 3500);

    child.on('error', () => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolve(false);
      }
    });
    child.on('close', (code) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolve(code === 0);
      }
    });
  });
}

async function detectAvailableEncoders() {
  if (cachedEncoders) return cachedEncoders;

  const candidates = [
    { id: 'h264_nvenc', label: 'NVIDIA NVENC GPU', short: 'NVENC GPU' },
    { id: 'h264_qsv', label: 'Intel Quick Sync GPU', short: 'Intel QSV' },
    { id: 'h264_amf', label: 'AMD AMF GPU', short: 'AMD GPU' }
  ];

  const results = [];
  for (const c of candidates) {
    const ok = await testEncoder(c.id);
    if (ok) results.push(c);
  }
  results.push({ id: 'libx264', label: 'CPU Multi-Core (x264)', short: 'CPU x264' });

  cachedEncoders = {
    available: results,
    fastest: results[0]
  };
  return cachedEncoders;
}

function runFfprobe(filePath) {
  return new Promise((resolve) => {
    if (!filePath || !fs.existsSync(filePath)) {
      resolve({ duration: 0, width: 1920, height: 1080, fps: 30, audioCodec: '' });
      return;
    }

    const args = [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      filePath
    ];

    let stdout = '';
    const child = spawn(ffprobePath, args, { windowsHide: true });
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.on('error', () => resolve({ duration: 0, width: 1920, height: 1080, fps: 30, audioCodec: '' }));
    child.on('close', (code) => {
      if (code !== 0) {
        resolve({ duration: 0, width: 1920, height: 1080, fps: 30, audioCodec: '' });
        return;
      }
      try {
        const parsed = JSON.parse(stdout);
        const videoStream = (parsed.streams || []).find((s) => s.codec_type === 'video') || {};
        const audioStream = (parsed.streams || []).find((s) => s.codec_type === 'audio') || {};
        let fps = 30;
        if (videoStream.r_frame_rate && videoStream.r_frame_rate.includes('/')) {
          const [n, d] = videoStream.r_frame_rate.split('/').map(Number);
          if (n > 0 && d > 0) fps = Math.round(n / d);
        }
        resolve({
          duration: Number(parsed.format?.duration) || Number(videoStream.duration) || 0,
          width: Number(videoStream.width) || 1920,
          height: Number(videoStream.height) || 1080,
          fps,
          audioCodec: (audioStream.codec_name || '').toLowerCase()
        });
      } catch {
        resolve({ duration: 0, width: 1920, height: 1080, fps: 30, audioCodec: '' });
      }
    });
  });
}

function resolveUniqueOutputPath(inputPath, outputFolder, desiredFilename) {
  const folder = outputFolder && fs.existsSync(outputFolder)
    ? outputFolder
    : path.dirname(inputPath);

  if (!fs.existsSync(folder)) {
    fs.mkdirSync(folder, { recursive: true });
  }

  let candidate = path.join(folder, desiredFilename);
  if (path.resolve(candidate).toLowerCase() === path.resolve(inputPath).toLowerCase()) {
    const ext = path.extname(desiredFilename);
    const stem = path.basename(desiredFilename, ext);
    candidate = path.join(folder, `${stem}_compressed${ext}`);
  }
  return candidate;
}

function buildNativeArgs({ inputPath, outputPath, settings, encoderId, sourceMeta }) {
  const rf = String(settings.rf ?? 25);
  const args = [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-i',
    inputPath,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?'
  ];

  const vf = [];
  if (settings.resolution === '1080p' && sourceMeta.height > 1080) {
    vf.push("scale=-2:'min(1080,ih)'");
  } else if (settings.resolution === '720p' && sourceMeta.height > 720) {
    vf.push("scale=-2:'min(720,ih)'");
  } else if (settings.resolution === '480p' && sourceMeta.height > 480) {
    vf.push("scale=-2:'min(480,ih)'");
  }

  const reqFps = settings.fps && settings.fps !== 'source' ? Number(settings.fps) : 0;
  if (reqFps > 0 && (!sourceMeta.fps || sourceMeta.fps > reqFps + 1)) {
    vf.push(`fps=${reqFps}`);
  }

  if (vf.length) {
    args.push('-vf', vf.join(','));
  }

  args.push('-c:v', encoderId);

  if (encoderId === 'h264_nvenc') {
    args.push('-rc', 'vbr', '-cq', rf, '-preset', 'p5', '-b:v', '0', '-pix_fmt', 'yuv420p');
  } else if (encoderId === 'h264_qsv') {
    args.push('-global_quality', rf, '-preset', 'medium', '-pix_fmt', 'nv12');
  } else if (encoderId === 'h264_amf') {
    args.push('-rc', 'cqp', '-qp_i', rf, '-qp_p', rf, '-quality', 'quality', '-pix_fmt', 'yuv420p');
  } else {
    args.push('-crf', rf, '-preset', settings.speedPreset || 'fast');
    if (settings.tune && settings.tune !== 'none') {
      args.push('-tune', settings.tune);
    }
    args.push('-pix_fmt', 'yuv420p');
  }

  // Copy AAC audio directly on MP4 when already AAC (zero CPU overhead & identical clarity!)
  const isMp4 = (settings.container || 'mp4') === 'mp4';
  const copyAudio =
    settings.audioCodec === 'copy' ||
    (isMp4 && sourceMeta.audioCodec === 'aac');

  if (copyAudio) {
    args.push('-c:a', 'copy');
  } else {
    args.push('-c:a', 'aac', '-b:a', `${Number(settings.audioBitrate) || 96}k`);
    if (settings.audioChannels === 'mono') args.push('-ac', '1');
    if (settings.audioChannels === 'stereo') args.push('-ac', '2');
  }

  if (isMp4) {
    args.push('-movflags', '+faststart');
  }

  // Emit clean machine-readable progress every ~250ms
  args.push('-progress', 'pipe:1', '-nostats', outputPath);
  return args;
}

function runFfmpegEncode({ id, inputPath, outputPath, settings, encoderInfo, sourceMeta }) {
  return new Promise((resolve, reject) => {
    const args = buildNativeArgs({
      inputPath,
      outputPath,
      settings,
      encoderId: encoderInfo.id,
      sourceMeta
    });

    const child = spawn(ffmpegPath, args, { windowsHide: true });
    activeChild = child;
    boostProcessPriority(child.pid);

    let buffer = '';
    let stderrTail = '';
    let currentSpeed = '';
    let currentFps = '';
    let lastEmit = 0;

    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      let outTimeSec = null;
      for (const line of lines) {
        const [k, v] = line.split('=');
        if (!k || v === undefined) continue;
        if (k === 'out_time_us' || k === 'out_time_ms') {
          const num = Number(v);
          if (Number.isFinite(num) && num > 0) {
            outTimeSec = num / 1_000_000;
          }
        } else if (k === 'speed') {
          currentSpeed = v.trim();
        } else if (k === 'fps') {
          currentFps = v.trim();
        }
      }

      if (outTimeSec !== null) {
        const now = Date.now();
        if (now - lastEmit < 220) return;
        lastEmit = now;
        const pct = sourceMeta.duration > 0
          ? Math.max(1, Math.min(99, Math.round((outTimeSec / sourceMeta.duration) * 100)))
          : 5;

        const speedNum = parseFloat(currentSpeed) || 0;
        const etaSec = sourceMeta.duration > 0 && speedNum > 0.05
          ? Math.max(0, (sourceMeta.duration - outTimeSec) / speedNum)
          : 0;

        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('ffmpeg:progress', {
            id,
            percent: pct,
            processedSec: outTimeSec,
            durationSec: sourceMeta.duration,
            speed: currentSpeed,
            fps: currentFps,
            etaSec,
            engine: encoderInfo.short
          });
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString()).slice(-1800);
    });

    child.on('error', (err) => {
      activeChild = null;
      reject(err);
    });

    child.on('close', (code) => {
      activeChild = null;
      if (activeCancelled) {
        try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch { /* ignore */ }
        reject(new Error('CANCELLED'));
        return;
      }
      if (code === 0 && fs.existsSync(outputPath)) {
        const stat = fs.statSync(outputPath);
        if (stat.size > 0) {
          resolve({ outputPath, size: stat.size, engine: encoderInfo.short });
          return;
        }
      }
      const errLine = stderrTail
        .split(/\r?\n/)
        .reverse()
        .find((l) => /error|invalid|cannot|failed|no such|not found/i.test(l));
      reject(new Error(errLine || `FFmpeg exited with code ${code}`));
    });
  });
}

// IPC Handlers
ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  platform: process.platform,
  isPackaged: app.isPackaged
}));

ipcMain.handle('dialog:pickVideos', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Select videos to compress',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Videos', extensions: ['mp4', 'mkv', 'mov', 'avi', 'webm', 'm4v', 'wmv', 'flv'] }
    ]
  });
  if (res.canceled || !res.filePaths.length) return [];

  return res.filePaths.map((filePath) => {
    const stat = fs.statSync(filePath);
    return {
      path: filePath,
      name: path.basename(filePath),
      size: stat.size
    };
  });
});

ipcMain.handle('dialog:pickOutputFolder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose Save As folder',
    properties: ['openDirectory', 'createDirectory']
  });
  if (res.canceled || !res.filePaths.length) return '';
  return res.filePaths[0];
});

ipcMain.handle('shell:openFolder', async (_event, folderPath) => {
  if (folderPath && fs.existsSync(folderPath)) {
    await shell.openPath(folderPath);
    return true;
  }
  return false;
});

ipcMain.handle('ffmpeg:detectEncoders', async () => detectAvailableEncoders());

ipcMain.handle('ffmpeg:probe', async (_event, filePath) => runFfprobe(filePath));

ipcMain.handle('ffmpeg:compress', async (_event, payload) => {
  const { id, inputPath, outputFolder, desiredFilename, settings } = payload;
  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error('Source video file not found.');
  }

  activeCancelled = false;
  if (settings.preventSleep && sleepBlockerId === null) {
    sleepBlockerId = powerSaveBlocker.start('prevent-app-suspension');
  }

  try {
    const sourceMeta = await runFfprobe(inputPath);
    const encInfo = await detectAvailableEncoders();
    const outputPath = resolveUniqueOutputPath(inputPath, outputFolder, desiredFilename);

    // Choose requested encoder if available, else fastest tested GPU/CPU encoder
    let chosen = encInfo.fastest;
    if (settings.encoder && settings.encoder !== 'auto') {
      const match = encInfo.available.find((e) => e.id === settings.encoder);
      if (match) chosen = match;
    }

    try {
      return await runFfmpegEncode({
        id,
        inputPath,
        outputPath,
        settings,
        encoderInfo: chosen,
        sourceMeta
      });
    } catch (err) {
      if (activeCancelled || err?.message === 'CANCELLED') throw err;
      // Seamless fallback to multi-core CPU libx264 if a GPU driver rejected the stream
      if (chosen.id !== 'libx264') {
        const cpu = { id: 'libx264', label: 'CPU Multi-Core (x264)', short: 'CPU x264' };
        return await runFfmpegEncode({
          id,
          inputPath,
          outputPath,
          settings,
          encoderInfo: cpu,
          sourceMeta
        });
      }
      throw err;
    }
  } finally {
    if (sleepBlockerId !== null) {
      try { powerSaveBlocker.stop(sleepBlockerId); } catch { /* ignore */ }
      sleepBlockerId = null;
    }
  }
});

ipcMain.handle('ffmpeg:cancel', async () => {
  activeCancelled = true;
  if (activeChild) {
    try { activeChild.kill('SIGKILL'); } catch { /* ignore */ }
    activeChild = null;
  }
  return true;
});

ipcMain.handle('update:check', async () => {
  if (!app.isPackaged) {
    return { state: 'dev', message: 'Updates work in the installed Windows app.' };
  }
  try {
    await autoUpdater.checkForUpdates();
    return { state: 'checking' };
  } catch (err) {
    return { state: 'error', message: err?.message || 'Update check failed.' };
  }
});

ipcMain.handle('update:download', async () => {
  await autoUpdater.downloadUpdate();
  return true;
});

ipcMain.handle('update:install', () => {
  autoUpdater.quitAndInstall(false, true);
  return true;
});

app.whenReady().then(() => {
  createWindow();
  setupAutoUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (activeChild) {
    try { activeChild.kill('SIGKILL'); } catch { /* ignore */ }
  }
  if (process.platform !== 'darwin') app.quit();
});
