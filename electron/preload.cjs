const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('imageClip', {
  selectFiles: () => ipcRenderer.invoke('dialog:select-files'),
  selectFolder: () => ipcRenderer.invoke('dialog:select-folder'),
  revealPath: (targetPath) => ipcRenderer.invoke('shell:reveal-path', targetPath),
  getFfmpegStatus: () => ipcRenderer.invoke('ffmpeg:status'),
  inspectPaths: (paths) => ipcRenderer.invoke('media:inspect-paths', paths),
  runQueue: (payload) => ipcRenderer.invoke('jobs:run-queue', payload),
  cancelQueue: () => ipcRenderer.invoke('jobs:cancel'),
  onJobEvent: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('jobs:event', handler);
    return () => ipcRenderer.removeListener('jobs:event', handler);
  }
});
