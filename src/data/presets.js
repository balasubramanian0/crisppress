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
  priority: 'AboveNormal',
  preventSleep: true,
  noEcoQoS: true,
  filenamePattern: '{name}_compressed'
};

export const PRESETS = [
  {
    id: 'lecture-sharp-1080',
    name: 'Lecture Sharp 1080p30',
    tag: 'Recommended',
    badgeType: 'amber',
    description: 'Tuned for Snipping Tool classes: razor-sharp slides & code text at a fraction of the size.',
    descriptionTa: 'Snipping Tool கிளாஸ் வீடியோக்களுக்கு சிறந்தது: தெளிவான எழுத்துக்கள், மிகக் குறைந்த சைஸ்.',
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
    tag: 'HandBrake Match',
    badgeType: 'neutral',
    description: 'Matches HandBrake’s go-to Fast 1080p30 preset with H.264 RF 25 and smooth universal playback.',
    descriptionTa: 'HandBrake-ன் Fast 1080p30 போலவே — H.264 RF 25, எல்லா டிவைஸிலும் ப்ளே ஆகும்.',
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
    tag: 'HandBrake Match',
    badgeType: 'neutral',
    description: 'Matches HandBrake Fast 720p30 — ideal when you want small files that encode quickly.',
    descriptionTa: 'HandBrake Fast 720p30 போலவே — வேகமாக கம்ப்ரஸ் ஆகி சைஸ் ரொம்ப குறையும்.',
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
    description: 'H.265 archive mode — shrinks 2.5 GB class recordings down to ~150–250 MB.',
    descriptionTa: 'H.265 அல்ட்ரா-ஸ்மால் மோடு — 2.5 GB கிளாஸ் வீடியோவை ~150–250 MB-ஆக குறைக்கும்.',
    settings: {
      container: 'mp4',
      encoder: 'libx265',
      rf: 26,
      speedPreset: 'fast',
      tune: 'none',
      resolution: '720p',
      fps: '24',
      audioCodec: 'aac',
      audioBitrate: 64,
      audioChannels: 'mono'
    }
  },
  {
    id: 'archive-master-1080',
    name: 'Archive Master 1080p',
    tag: 'Near Lossless',
    badgeType: 'neutral',
    description: 'Maximum clarity for keeping permanent reference recordings with H.265 RF 22.',
    descriptionTa: 'நீண்ட நாள் சேமிக்க மிக உயர்ந்த தரம் (H.265 RF 22).',
    settings: {
      container: 'mp4',
      encoder: 'libx265',
      rf: 22,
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
    tag: 'Mobile Friendly',
    badgeType: 'neutral',
    description: 'Tiny files for sending lecture clips quickly over chat or mobile storage.',
    descriptionTa: 'மொபைல் / மெசேஜில் வேகமாக ஷேர் பண்ண சிறிய சைஸ் (480p).',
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
    label: 'H.264 (x264 · CPU)',
    short: 'H.264 x264',
    hbName: 'x264',
    efficiency: 1.0,
    speedFactor: 1.0,
    browserSupported: true,
    note: 'Best compatibility on every phone, laptop & browser.'
  },
  {
    id: 'libx265',
    label: 'H.265 (x265 · CPU)',
    short: 'H.265 x265',
    hbName: 'x265',
    efficiency: 0.62,
    speedFactor: 0.58,
    browserSupported: false,
    note: '~38% smaller than H.264 at equal quality (Turbo Engine recommended).'
  },
  {
    id: 'h264_nvenc',
    label: 'H.264 (NVIDIA NVENC GPU)',
    short: 'NVENC H.264',
    hbName: 'nvenc_h264',
    efficiency: 1.18,
    speedFactor: 4.8,
    browserSupported: false,
    note: '5× faster background encoding on NVIDIA RTX / GTX GPUs.'
  },
  {
    id: 'hevc_nvenc',
    label: 'H.265 (NVIDIA NVENC GPU)',
    short: 'NVENC H.265',
    hbName: 'nvenc_h265',
    efficiency: 0.72,
    speedFactor: 4.2,
    browserSupported: false,
    note: 'Blazing-fast GPU compression with tiny file sizes.'
  },
  {
    id: 'h264_qsv',
    label: 'H.264 (Intel Quick Sync)',
    short: 'Intel QSV',
    hbName: 'qsv_h264',
    efficiency: 1.16,
    speedFactor: 3.8,
    browserSupported: false,
    note: 'Hardware encoding built into Intel laptops — minimal CPU heat.'
  },
  {
    id: 'h264_amf',
    label: 'H.264 (AMD AMF GPU)',
    short: 'AMD AMF',
    hbName: 'vce_h264',
    efficiency: 1.2,
    speedFactor: 3.9,
    browserSupported: false,
    note: 'Hardware encoding for AMD Radeon GPUs & APUs.'
  }
];

export const SPEED_PRESETS = [
  { id: 'ultrafast', label: 'Ultra Fast', sizeMult: 1.45, speedMult: 2.6 },
  { id: 'superfast', label: 'Super Fast', sizeMult: 1.28, speedMult: 2.0 },
  { id: 'veryfast', label: 'Very Fast', sizeMult: 1.15, speedMult: 1.55 },
  { id: 'faster', label: 'Faster', sizeMult: 1.07, speedMult: 1.25 },
  { id: 'fast', label: 'Fast (HandBrake default)', sizeMult: 1.0, speedMult: 1.0 },
  { id: 'medium', label: 'Medium', sizeMult: 0.9, speedMult: 0.68 },
  { id: 'slow', label: 'Slow (Tightest size)', sizeMult: 0.8, speedMult: 0.4 }
];

export const TUNE_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'stillimage', label: 'Still Image (Slides & Notes)' },
  { id: 'animation', label: 'Animation (Code & Screen UI)' },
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
  { id: '30', label: '30 fps (Peak)', value: 30, factor: 0.92 },
  { id: '24', label: '24 fps (Class Smooth)', value: 24, factor: 0.8 },
  { id: '15', label: '15 fps (Static Slides)', value: 15, factor: 0.62 }
];

export const AUDIO_BITRATES = [64, 96, 128, 160, 192];

export const FILENAME_PATTERNS = [
  { id: '{name}_compressed', label: '{name}_compressed' },
  { id: '{name}_RF{rf}', label: '{name}_RF{rf}' },
  { id: '{name}_clean', label: '{name}_clean' },
  { id: '{name}', label: '{name} (same name)' }
];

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

export function describeRf(rf, encoder = 'libx264') {
  const isHevc = encoder.includes('265') || encoder.includes('hevc');
  const effective = isHevc ? rf - 2 : rf;

  if (effective <= 18) {
    return {
      label: 'Archival',
      labelTa: 'மிக உயர்ந்த தரம்',
      detail: 'Virtually indistinguishable from source, larger files.',
      tone: 'blue'
    };
  }
  if (effective <= 21) {
    return {
      label: 'Very High',
      labelTa: 'உயர்ந்த தரம்',
      detail: 'Sharp for live camera & detailed edits.',
      tone: 'blue'
    };
  }
  if (effective <= 23) {
    return {
      label: 'Balanced',
      labelTa: 'சமநிலையான தரம்',
      detail: 'HandBrake’s standard sweet spot for mixed video.',
      tone: 'emerald'
    };
  }
  if (effective <= 26) {
    return {
      label: 'Lecture Crisp',
      labelTa: 'கிளாஸ் வீடியோவுக்கு சிறந்தது',
      detail: 'Ideal RF 25 zone — crisp text & slides with huge size drop.',
      tone: 'amber'
    };
  }
  if (effective <= 30) {
    return {
      label: 'Compact',
      labelTa: 'சிறிய சைஸ்',
      detail: 'Very small files; slight softness on fast motion.',
      tone: 'amber'
    };
  }
  return {
    label: 'Aggressive',
    labelTa: 'மிக அதிக கம்ப்ரஷன்',
    detail: 'Smallest possible file; visible compression blocks.',
    tone: 'muted'
  };
}
