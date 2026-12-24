import { ENCODERS, FPS_OPTIONS, RESOLUTION_OPTIONS, SPEED_PRESETS } from '../data/presets.js';

/**
 * Estimates output file size and encoding time for a video based on
 * HandBrake / x264 / x265 empirical bitrates for screen recordings vs camera footage.
 */
export function estimateOutput(video, settings) {
  const duration = Math.max(10, Number(video.duration) || inferDurationFromSize(video.size));
  const sourceSize = Math.max(1, Number(video.size) || 1);
  const encoder = ENCODERS.find((e) => e.id === settings.encoder) || ENCODERS[0];
  const speed = SPEED_PRESETS.find((s) => s.id === settings.speedPreset) || SPEED_PRESETS[4];
  const res = RESOLUTION_OPTIONS.find((r) => r.id === settings.resolution) || RESOLUTION_OPTIONS[1];
  const fpsOpt = FPS_OPTIONS.find((f) => f.id === settings.fps) || FPS_OPTIONS[1];

  // Baseline video bitrate (kbps) at 1080p30, H.264 RF 25, fast
  const isScreen = settings.contentType === 'screen';
  const baseVideoKbps = isScreen ? 360 : 1850;

  // Scale exponentially around RF 25 (every ~6 RF roughly halves/doubles bitrate)
  const rfMultiplier = Math.pow(2, (25 - Number(settings.rf)) / 6.2);

  // Adjust for resolution without upscaling
  const srcH = Number(video.height) || 1080;
  let pixelFactor = res.pixelFactor;
  if (res.maxH && srcH < res.maxH) {
    pixelFactor = (srcH / 1080) ** 1.35;
  } else if (!res.maxH) {
    pixelFactor = Math.min(2.2, (srcH / 1080) ** 1.45);
  }

  // Tune adjustment for static slide/code recordings
  let tuneFactor = 1.0;
  if (isScreen && settings.tune === 'stillimage') tuneFactor = 0.86;
  if (isScreen && settings.tune === 'animation') tuneFactor = 0.92;

  const targetVideoKbps = Math.max(
    90,
    baseVideoKbps * rfMultiplier * encoder.efficiency * speed.sizeMult * pixelFactor * fpsOpt.factor * tuneFactor
  );

  let audioKbps = Number(settings.audioBitrate) || 96;
  if (settings.audioCodec === 'copy') {
    audioKbps = 160;
  } else if (settings.audioChannels === 'mono') {
    audioKbps = Math.min(audioKbps, 96);
  }

  const totalKbps = targetVideoKbps + audioKbps;
  // Convert kbps -> bytes (+ ~1.5% container overhead)
  let estBytes = (totalKbps * 1000 * duration) / 8 * 1.015;

  // Cap estimate reasonably relative to source so very already-small files don't show wild expansion
  const maxAllowed = sourceSize * 0.92;
  const minAllowed = Math.min(sourceSize * 0.04, 1500000);
  estBytes = Math.max(minAllowed, Math.min(estBytes, maxAllowed));

  const savedBytes = Math.max(0, sourceSize - estBytes);
  const savedPct = Math.round((savedBytes / sourceSize) * 100);

  // Turbo local encoding speed relative to real-time (modern 6–8 core laptop)
  const resSpeedPenalty = res.maxH === 720 ? 1.55 : res.maxH === 480 ? 2.4 : 1.0;
  const contentBoost = isScreen ? 1.45 : 1.0;
  const realtimeMultiplier = Math.max(
    0.45,
    1.85 * encoder.speedFactor * speed.speedMult * resSpeedPenalty * contentBoost
  );
  const estSecondsTurbo = Math.max(4, duration / realtimeMultiplier);

  return {
    estBytes,
    savedBytes,
    savedPct,
    videoKbps: Math.round(targetVideoKbps),
    audioKbps: Math.round(audioKbps),
    estSecondsTurbo,
    estSecondsBrowser: estSecondsTurbo * 4.5,
    realtimeMultiplier
  };
}

function inferDurationFromSize(size) {
  // Windows Snipping Tool averages ~30–40 MB/min at 1080p (~0.55 MB/s)
  return Math.max(60, Math.round((Number(size) || 0) / 550000));
}
