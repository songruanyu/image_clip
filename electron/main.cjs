const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const path = require('node:path');
const {
  getFfmpegStatus,
  inspectPaths,
  runQueue,
  cancelQueue
} = require('./mediaService.cjs');

const isDev = !app.isPackaged;

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1040,
    minHeight: 680,
    backgroundColor: '#f5f7f8',
    title: 'ImageClip',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (isDev) {
    win.loadURL('http://127.0.0.1:5173');
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  ipcMain.handle('dialog:select-files', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Select media files',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Media', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tif', 'tiff', 'gif', 'mp4', 'mov', 'm4v', 'avi', 'mkv', 'webm'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle('dialog:select-folder', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Select a folder',
      properties: ['openDirectory']
    });
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle('shell:reveal-path', async (_event, targetPath) => {
    if (!targetPath) return false;
    shell.showItemInFolder(targetPath);
    return true;
  });

  ipcMain.handle('ffmpeg:status', getFfmpegStatus);
  ipcMain.handle('media:inspect-paths', (_event, paths) => inspectPaths(paths));
  ipcMain.handle('jobs:cancel', cancelQueue);
  ipcMain.handle('jobs:run-queue', (event, payload) => {
    const emit = (message) => event.sender.send('jobs:event', message);
    return runQueue(payload, emit);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
