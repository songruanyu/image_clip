const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const ffmpegStaticPath = require('ffmpeg-static');
const ffprobeStatic = require('ffprobe-static');

const imageExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff']);
const videoExtensions = new Set(['.mp4', '.mov', '.m4v', '.avi', '.mkv', '.webm']);
const allExtensions = new Set([...imageExtensions, ...videoExtensions]);

let currentProcess = null;
let cancelRequested = false;

function unpackedPath(binaryPath) {
  if (!binaryPath) return '';
  return binaryPath.replace('app.asar', 'app.asar.unpacked');
}

function getFfmpegPath() {
  return unpackedPath(ffmpegStaticPath);
}

function getFfprobePath() {
  return unpackedPath(ffprobeStatic.path);
}

async function getFfmpegStatus() {
  const ffmpegPath = getFfmpegPath();
  const ffprobePath = getFfprobePath();
  return {
    ok: fs.existsSync(ffmpegPath) && fs.existsSync(ffprobePath),
    ffmpegPath,
    ffprobePath
  };
}

function mediaType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (imageExtensions.has(ext)) return 'image';
  if (videoExtensions.has(ext)) return 'video';
  return 'unknown';
}

function hashPath(filePath) {
  return crypto.createHash('sha1').update(filePath).digest('hex').slice(0, 12);
}

async function collectFiles(inputPaths) {
  const files = [];
  const stack = [...new Set(inputPaths.filter(Boolean))];

  while (stack.length > 0) {
    const nextPath = stack.pop();
    let stat;
    try {
      stat = await fsp.stat(nextPath);
    } catch {
      continue;
    }

    if (stat.isDirectory()) {
      const entries = await fsp.readdir(nextPath);
      for (const entry of entries) {
        stack.push(path.join(nextPath, entry));
      }
      continue;
    }

    const ext = path.extname(nextPath).toLowerCase();
    if (!allExtensions.has(ext)) continue;
    const type = mediaType(nextPath);
    files.push({
      id: hashPath(nextPath),
      path: nextPath,
      name: path.basename(nextPath),
      baseName: path.basename(nextPath, ext),
      extension: ext.replace('.', ''),
      type,
      directory: path.dirname(nextPath),
      size: stat.size,
      status: 'queued'
    });
  }

  return files.sort((a, b) => a.path.localeCompare(b.path));
}

async function inspectPaths(paths) {
  const files = await collectFiles(paths || []);
  return { files };
}

function sanitizeName(name) {
  return String(name || 'asset')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150) || 'asset';
}

function padIndex(index) {
  return String(index + 1).padStart(3, '0');
}

function renderTemplate(template, item, index, taskName) {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const raw = (template || '{name}_{index}')
    .replaceAll('{name}', item.baseName)
    .replaceAll('{index}', padIndex(index))
    .replaceAll('{date}', date)
    .replaceAll('{type}', taskName || item.type);
  return sanitizeName(raw);
}

async function ensureDir(dirPath) {
  await fsp.mkdir(dirPath, { recursive: true });
}

async function uniquePath(targetPath) {
  const dir = path.dirname(targetPath);
  const ext = path.extname(targetPath);
  const base = path.basename(targetPath, ext);
  let candidate = targetPath;
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${base}_${String(counter).padStart(2, '0')}${ext}`);
    counter += 1;
  }
  return candidate;
}

function outputDirFor(item) {
  return path.join(item.directory, 'imageclip_output');
}

function ratioFilter(ratio) {
  const ratios = {
    square: 1,
    portrait: 4 / 5,
    landscape: 16 / 9,
    classic: 4 / 3
  };
  const value = ratios[ratio] || ratios.square;
  const fixed = value.toFixed(6);
  return `crop='if(gt(iw/ih,${fixed}),ih*${fixed},iw)':'if(gt(iw/ih,${fixed}),ih,iw/${fixed})'`;
}

function resizeFilter(settings) {
  if (!settings.resizeEnabled) return null;
  if (settings.resizeMode === 'long-edge') {
    const longEdge = Number(settings.longEdge) || 1600;
    return `scale='if(gt(iw,ih),${longEdge},-2)':'if(gt(iw,ih),-2,${longEdge})'`;
  }
  const width = Number(settings.width) > 0 ? Number(settings.width) : -2;
  const height = Number(settings.height) > 0 ? Number(settings.height) : -2;
  return `scale=${width}:${height}`;
}

function imageArgs(item, settings, outputPath) {
  const filters = [];
  if (settings.cropEnabled) filters.push(ratioFilter(settings.cropRatio));
  const resize = resizeFilter(settings);
  if (resize) filters.push(resize);

  const args = ['-y', '-hide_banner', '-i', item.path];
  if (filters.length) args.push('-vf', filters.join(','));

  const format = settings.format || 'source';
  const quality = Math.max(1, Math.min(100, Number(settings.quality) || 82));
  if (format === 'jpg' || format === 'jpeg') {
    const q = Math.max(2, Math.min(31, Math.round(31 - quality * 0.29)));
    args.push('-q:v', String(q));
  } else if (format === 'webp') {
    args.push('-quality', String(quality));
  } else if (format === 'png') {
    args.push('-compression_level', '9');
  }

  args.push(outputPath);
  return args;
}

function gifArgs(item, settings, outputPath) {
  const args = ['-y', '-hide_banner'];
  if (Number(settings.startAt) > 0) args.push('-ss', String(settings.startAt));
  args.push('-i', item.path);
  if (Number(settings.duration) > 0) args.push('-t', String(settings.duration));
  const fps = Math.max(1, Math.min(30, Number(settings.fps) || 12));
  const width = Math.max(64, Number(settings.width) || 720);
  args.push('-vf', `fps=${fps},scale=${width}:-2:flags=lanczos`, '-loop', '0', outputPath);
  return args;
}

function framesArgs(item, settings, outputPattern) {
  const args = ['-y', '-hide_banner'];
  if (Number(settings.startAt) > 0) args.push('-ss', String(settings.startAt));
  args.push('-i', item.path);
  if (Number(settings.duration) > 0) args.push('-t', String(settings.duration));
  const filters = [];
  const fps = Math.max(1, Math.min(60, Number(settings.fps) || 24));
  filters.push(`fps=${fps}`);
  if (Number(settings.width) > 0) filters.push(`scale=${Number(settings.width)}:-2:flags=lanczos`);
  args.push('-vf', filters.join(','), outputPattern);
  return args;
}

function runFfmpeg(args, emit, item) {
  return new Promise((resolve, reject) => {
    const ffmpegPath = getFfmpegPath();
    const startedAt = Date.now();
    currentProcess = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = '';

    currentProcess.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderr += text;
      const timeMatch = text.match(/time=(\d+:\d+:\d+\.\d+)/);
      if (timeMatch) {
        emit({ type: 'progress', itemId: item.id, message: timeMatch[1] });
      }
    });

    currentProcess.on('error', reject);
    currentProcess.on('close', (code) => {
      currentProcess = null;
      if (cancelRequested) {
        reject(new Error('Cancelled'));
        return;
      }
      if (code === 0) {
        resolve({ elapsedMs: Date.now() - startedAt });
      } else {
        reject(new Error(stderr.slice(-1200) || `FFmpeg exited with code ${code}`));
      }
    });
  });
}

async function outputPathFor(item, index, mode, settings) {
  const dir = outputDirFor(item);
  await ensureDir(dir);
  const taskName = mode === 'gif' ? 'gif' : mode === 'frames' ? 'frames' : 'image';
  const rendered = renderTemplate(settings.renameTemplate, item, index, taskName);

  if (mode === 'gif') {
    return uniquePath(path.join(dir, `${rendered}.gif`));
  }

  if (mode === 'frames') {
    const frameDir = await uniquePath(path.join(dir, rendered));
    await ensureDir(frameDir);
    const ext = settings.format || 'png';
    return path.join(frameDir, `frame_%04d.${ext}`);
  }

  const sourceExt = item.extension === 'jpeg' ? 'jpg' : item.extension;
  const ext = (settings.format && settings.format !== 'source') ? settings.format : sourceExt;
  return uniquePath(path.join(dir, `${rendered}.${ext}`));
}

async function processItem(item, index, payload, emit) {
  const { mode, imageSettings, gifSettings, frameSettings } = payload;
  if (mode === 'image' && item.type !== 'image') {
    return { itemId: item.id, skipped: true, reason: 'Not an image' };
  }
  if ((mode === 'gif' || mode === 'frames') && item.type !== 'video') {
    return { itemId: item.id, skipped: true, reason: 'Not a video' };
  }

  let settings = imageSettings;
  if (mode === 'gif') settings = gifSettings;
  if (mode === 'frames') settings = frameSettings;

  const target = await outputPathFor(item, index, mode, settings);
  let args;
  if (mode === 'image') args = imageArgs(item, settings, target);
  if (mode === 'gif') args = gifArgs(item, settings, target);
  if (mode === 'frames') args = framesArgs(item, settings, target);

  emit({ type: 'started', itemId: item.id, outputPath: target });
  const result = await runFfmpeg(args, emit, item);
  return { itemId: item.id, outputPath: target, ...result };
}

async function runQueue(payload, emit = () => {}) {
  cancelRequested = false;
  const items = payload.items || [];
  const results = [];

  for (let index = 0; index < items.length; index += 1) {
    if (cancelRequested) break;
    const item = items[index];
    try {
      const result = await processItem(item, index, payload, emit);
      results.push({ ...result, ok: !result.skipped });
      emit({ type: result.skipped ? 'skipped' : 'completed', ...result });
    } catch (error) {
      const failed = { itemId: item.id, ok: false, error: error.message };
      results.push(failed);
      emit({ type: 'failed', ...failed });
    }
  }

  const summary = {
    total: items.length,
    completed: results.filter((item) => item.ok).length,
    skipped: results.filter((item) => item.skipped).length,
    failed: results.filter((item) => item.error).length,
    cancelled: cancelRequested,
    results
  };
  emit({ type: 'summary', ...summary });
  return summary;
}

async function cancelQueue() {
  cancelRequested = true;
  if (currentProcess) currentProcess.kill('SIGTERM');
  return { cancelled: true };
}

module.exports = {
  getFfmpegStatus,
  inspectPaths,
  runQueue,
  cancelQueue
};
