const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('crisppressDesktop', {
  isDesktop: true,
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  getFilePath: (file) => {
    try {
      return webUtils ? webUtils.getPathForFile(file) : file.path || '';
    } catch {
      return file.path || '';
    }
  },
  pickVideos: () => ipcRenderer.invoke('dialog:pickVideos'),
  pickOutputFolder: () => ipcRenderer.invoke('dialog:pickOutputFolder'),
  openFolder: (folderPath) => ipcRenderer.invoke('shell:openFolder', folderPath),
  detectEncoders: () => ipcRenderer.invoke('ffmpeg:detectEncoders'),
  probeVideo: (filePath) => ipcRenderer.invoke('ffmpeg:probe', filePath),
  compressVideo: (payload) => ipcRenderer.invoke('ffmpeg:compress', payload),
  cancelCompression: () => ipcRenderer.invoke('ffmpeg:cancel'),
  onProgress: (handler) => {
    const listener = (_event, data) => handler(data);
    ipcRenderer.on('ffmpeg:progress', listener);
    return () => ipcRenderer.removeListener('ffmpeg:progress', listener);
  },
  // Auto-updater bridge
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: (handler) => {
    const listener = (_event, data) => handler(data);
    ipcRenderer.on('update:status', listener);
    return () => ipcRenderer.removeListener('update:status', listener);
  }
});
