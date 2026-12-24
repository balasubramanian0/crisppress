/**
 * Reads duration, resolution, and extracts a crisp frame thumbnail
 * directly in the browser without uploading the video anywhere.
 */
export function probeLocalVideo(file) {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const finish = (meta) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objectUrl);
      video.removeAttribute('src');
      video.load();
      resolve(meta);
    };

    const timer = setTimeout(() => {
      finish({ duration: 0, width: 1920, height: 1080, thumbnail: null });
    }, 4500);

    video.onloadedmetadata = () => {
      const meta = {
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        width: video.videoWidth || 1920,
        height: video.videoHeight || 1080,
        thumbnail: null
      };

      try {
        const target = Math.min(2, Math.max(0.2, (video.duration || 0) * 0.1));
        video.currentTime = Number.isFinite(target) ? target : 0;
      } catch {
        clearTimeout(timer);
        finish(meta);
      }

      video.onseeked = () => {
        try {
          const canvas = document.createElement('canvas');
          const ratio = meta.height > 0 ? meta.width / meta.height : 16 / 9;
          canvas.width = 160;
          canvas.height = Math.max(60, Math.round(160 / ratio));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          meta.thumbnail = canvas.toDataURL('image/jpeg', 0.72);
        } catch {
          meta.thumbnail = null;
        }
        clearTimeout(timer);
        finish(meta);
      };
    };

    video.onerror = () => {
      clearTimeout(timer);
      finish({ duration: 0, width: 1920, height: 1080, thumbnail: null });
    };

    video.src = objectUrl;
  });
}
