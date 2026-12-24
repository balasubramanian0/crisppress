export const DEFAULT_SETTINGS = {
  presetId: 'lecture-sharp-1080',
  contentType: 'screen',
  container: 'mp4',
  encoder: 'libx264',
  rf: 25,
  speedPreset: 'fast',
  tune: 'stillimage',
  resolution: '1080p',
  fps: '30',
  audioCodec: 'aac',
  audioBitrate: 96,
  audioChannels: 'mono',
  preventSleep: true
};

export const PRESETS = [
  {
    id: 'lecture-sharp-1080',
    name: 'Lecture Sharp 1080p30',
    tag: 'Recommended',
    badgeType: 'amber',
    description: 'Clear text & slides for class recordings with huge size savings.',
    settings: {
      container: 'mp4',
      encoder: 'libx264',
      rf: 25,
      speedPreset: 'fast',
      tune: 'stillimage',
      resolution: '1080p',
      fps: '30',
      audioCodec: 'aac',
      audioBitrate: 96,
      audioChannels: 'mono'
    }
  },
  {
    id: 'fast-1080p30',
    name: 'Fast 1080p30',
    tag: 'Balanced',
    badgeType: 'neutral',
    description: 'Smooth 1080p playback with H.264 RF 25 and stereo audio.',
    settings: {
      container: 'mp4',
      encoder: 'libx264',
      rf: 25,
      speedPreset: 'fast',
      tune: 'none',
      resolution: '1080p',
      fps: '30',
      audioCodec: 'aac',
      audioBitrate: 128,
      audioChannels: 'stereo'
    }
  },
  {
    id: 'fast-720p30',
    name: 'Fast 720p30',
    tag: 'Smaller',
    badgeType: 'neutral',
    description: 'Faster compression and compact 720p file size.',
    settings: {
      container: 'mp4',
      encoder: 'libx264',
      rf: 25,
      speedPreset: 'fast',
      tune: 'none',
      resolution: '720p',
      fps: '30',
      audioCodec: 'aac',
      audioBitrate: 128,
      audioChannels: 'stereo'
    }
  },
  {
    id: 'lecture-tiny-720',
    name: 'Lecture Tiny 720p24',
    tag: 'Smallest Size',
    badgeType: 'emerald',
    description: 'Maximum space savings while keeping slides readable.',
    settings: {
      container: 'mp4',
      encoder: 'libx264',
      rf: 28,
      speedPreset: 'fast',
      tune: 'stillimage',
      resolution: '720p',
      fps: '24',
      audioCodec: 'aac',
      audioBitrate: 64,
      audioChannels: 'mono'
    }
  },
  {
    id: 'archive-master-1080',
    name: 'High Quality 1080p',
    tag: 'Sharpest',
    badgeType: 'neutral',
    description: 'Higher clarity for keeping permanent master recordings.',
    settings: {
      container: 'mp4',
      encoder: 'libx264',
      rf: 21,
      speedPreset: 'medium',
      tune: 'none',
      resolution: '1080p',
      fps: 'source',
      audioCodec: 'aac',
      audioBitrate: 160,
      audioChannels: 'stereo'
    }
  },
  {
    id: 'fast-480p30',
    name: 'Quick Share 480p30',
    tag: 'Mobile',
    badgeType: 'neutral',
    description: 'Tiny files for sending clips quickly over chat or mobile.',
    settings: {
      container: 'mp4',
      encoder: 'libx264',
      rf: 26,
      speedPreset: 'veryfast',
      tune: 'stillimage',
      resolution: '480p',
      fps: '30',
      audioCodec: 'aac',
      audioBitrate: 64,
      audioChannels: 'mono'
    }
  }
];

export const ENCODERS = [
  {
    id: 'libx264',
    label: 'H.264 (x264)',
    short: 'H.264',
    hbName: 'x264',
    efficiency: 1.0,
    speedFactor: 1.0,
    note: 'Universal playback on every laptop, phone, and browser.'
  }
];

export const SPEED_PRESETS = [
  { id: 'ultrafast', label: 'Ultra Fast', sizeMult: 1.45, speedMult: 2.6 },
  { id: 'superfast', label: 'Super Fast', sizeMult: 1.28, speedMult: 2.0 },
  { id: 'veryfast', label: 'Very Fast', sizeMult: 1.15, speedMult: 1.55 },
  { id: 'faster', label: 'Faster', sizeMult: 1.07, speedMult: 1.25 },
  { id: 'fast', label: 'Fast (Recommended)', sizeMult: 1.0, speedMult: 1.0 },
  { id: 'medium', label: 'Medium', sizeMult: 0.9, speedMult: 0.68 },
  { id: 'slow', label: 'Slow (Smallest size)', sizeMult: 0.8, speedMult: 0.4 }
];

export const TUNE_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'stillimage', label: 'Still Image (Slides & Notes)' },
  { id: 'animation', label: 'Animation (Code & Screen)' },
  { id: 'film', label: 'Film (Live Camera)' },
  { id: 'fastdecode', label: 'Fast Decode' }
];

export const RESOLUTION_OPTIONS = [
  { id: 'source', label: 'Same as Source', maxH: null, scaleFilter: null, pixelFactor: 1.0 },
  { id: '1080p', label: '1080p (1920×1080 max)', maxH: 1080, scaleFilter: "scale=-2:'min(1080,ih)'", pixelFactor: 1.0 },
  { id: '720p', label: '720p (1280×720 max)', maxH: 720, scaleFilter: "scale=-2:'min(720,ih)'", pixelFactor: 0.56 },
  { id: '480p', label: '480p (854×480 max)', maxH: 480, scaleFilter: "scale=-2:'min(480,ih)'", pixelFactor: 0.29 }
];

export const FPS_OPTIONS = [
  { id: 'source', label: 'Same as Source', value: null, factor: 1.0 },
  { id: '30', label: '30 fps', value: 30, factor: 0.92 },
  { id: '24', label: '24 fps', value: 24, factor: 0.8 },
  { id: '15', label: '15 fps', value: 15, factor: 0.62 }
];

export const AUDIO_BITRATES = [64, 96, 128, 160, 192];

export const SAMPLE_VIDEOS = [
  {
    id: 'sample-1',
    name: 'DSA_Module_04_Graphs_Trees.mp4',
    size: 2.84 * 1024 ** 3,
    duration: 5820,
    width: 1920,
    height: 1080,
    fps: 60,
    isSample: true
  },
  {
    id: 'sample-2',
    name: 'System_Design_Caching_Redis.mp4',
    size: 2.16 * 1024 ** 3,
    duration: 4680,
    width: 1920,
    height: 1080,
    fps: 30,
    isSample: true
  },
  {
    id: 'sample-3',
    name: 'SQL_Joins_Indexing_Lab.mp4',
    size: 1.92 * 1024 ** 3,
    duration: 4140,
    width: 1920,
    height: 1080,
    fps: 60,
    isSample: true
  },
  {
    id: 'sample-4',
    name: 'Cloud_Networking_Revision.mp4',
    size: 2.48 * 1024 ** 3,
    duration: 5160,
    width: 2560,
    height: 1440,
    fps: 60,
    isSample: true
  }
];

export function describeRf(rf) {
  if (rf <= 18) return { label: 'Archival', detail: 'Very sharp, larger files.' };
  if (rf <= 21) return { label: 'Very High', detail: 'Crisp for camera & detailed video.' };
  if (rf <= 23) return { label: 'Balanced', detail: 'Great all-round quality.' };
  if (rf <= 26) return { label: 'Lecture Crisp', detail: 'Best RF 25 zone for class recordings.' };
  if (rf <= 30) return { label: 'Compact', detail: 'Very small files, slight softness.' };
  return { label: 'Aggressive', detail: 'Smallest size, lower detail.' };
}
