<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import {
  CheckCircle2,
  ChevronRight,
  Crop,
  FolderInput,
  FolderOpen,
  Gauge,
  Image as ImageIcon,
  Languages,
  Loader2,
  PauseCircle,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Settings,
  Trash2,
  Video,
  WandSparkles
} from 'lucide-vue-next';

const bridge = window.imageClip;
const locale = ref('zh');
const activeMode = ref('image');
const queue = ref([]);
const selectedId = ref(null);
const running = ref(false);
const ffmpeg = ref({ ok: false, ffmpegPath: '', ffprobePath: '' });
const log = ref([]);
let unsubscribeJobs = null;

const copy = {
  zh: {
    addFiles: '添加文件',
    addFolder: '添加文件夹',
    clear: '清空',
    drop: '拖拽图片、视频或文件夹到这里',
    dropHint: '支持 JPG, PNG, WEBP, MP4, MOV, MKV 等常见资源',
    queue: '处理队列',
    ready: '就绪',
    running: '处理中',
    completed: '完成',
    failed: '失败',
    skipped: '跳过',
    imageTools: '图片工具',
    videoGif: 'MP4 转 GIF',
    videoFrames: 'MP4 转序列帧',
    preview: '预览与任务',
    inspector: '参数',
    output: '输出',
    beside: '原目录旁边',
    outputHint: '每个源文件旁自动创建 imageclip_output',
    crop: '裁剪',
    cropRatio: '裁剪比例',
    resize: '分辨率变更',
    resizeMode: '缩放模式',
    fixedSize: '固定宽高',
    longEdge: '限制长边',
    width: '宽度',
    height: '高度',
    compression: '压缩',
    quality: '质量',
    format: '格式',
    rename: '批量命名',
    template: '命名模板',
    templateHint: '可用 {name} {index} {date} {type}',
    fps: '帧率',
    gifWidth: 'GIF 宽度',
    frameWidth: '序列帧宽度',
    startAt: '开始秒',
    duration: '持续秒',
    frameFormat: '帧格式',
    process: '开始处理',
    cancel: '取消',
    reveal: '打开输出位置',
    noSelection: '选择队列中的资源以查看详情',
    bridgeMissing: '请在 Electron 桌面端运行以启用本地文件处理',
    ffmpegReady: 'FFmpeg 已内置',
    ffmpegMissing: 'FFmpeg 未就绪',
    files: '个文件',
    status: '状态',
    path: '路径',
    size: '大小',
    square: '1:1 方形',
    portrait: '4:5 竖版',
    landscape: '16:9 横版',
    classic: '4:3 经典',
    source: '保持原格式',
    fixed: '固定宽高',
    long: '长边限制'
  },
  en: {
    addFiles: 'Add files',
    addFolder: 'Add folder',
    clear: 'Clear',
    drop: 'Drop images, videos, or folders here',
    dropHint: 'Supports JPG, PNG, WEBP, MP4, MOV, MKV, and common assets',
    queue: 'Queue',
    ready: 'Ready',
    running: 'Running',
    completed: 'Done',
    failed: 'Failed',
    skipped: 'Skipped',
    imageTools: 'Image Tools',
    videoGif: 'MP4 to GIF',
    videoFrames: 'MP4 to Frames',
    preview: 'Preview & Task',
    inspector: 'Inspector',
    output: 'Output',
    beside: 'Beside source',
    outputHint: 'Creates imageclip_output next to each source file',
    crop: 'Crop',
    cropRatio: 'Crop ratio',
    resize: 'Resize',
    resizeMode: 'Resize mode',
    fixedSize: 'Fixed size',
    longEdge: 'Long edge',
    width: 'Width',
    height: 'Height',
    compression: 'Compression',
    quality: 'Quality',
    format: 'Format',
    rename: 'Batch rename',
    template: 'Name template',
    templateHint: 'Use {name} {index} {date} {type}',
    fps: 'FPS',
    gifWidth: 'GIF width',
    frameWidth: 'Frame width',
    startAt: 'Start sec',
    duration: 'Duration sec',
    frameFormat: 'Frame format',
    process: 'Process queue',
    cancel: 'Cancel',
    reveal: 'Reveal output',
    noSelection: 'Select an item in the queue for details',
    bridgeMissing: 'Run the Electron desktop app to enable local processing',
    ffmpegReady: 'FFmpeg bundled',
    ffmpegMissing: 'FFmpeg unavailable',
    files: 'files',
    status: 'Status',
    path: 'Path',
    size: 'Size',
    square: '1:1 Square',
    portrait: '4:5 Portrait',
    landscape: '16:9 Landscape',
    classic: '4:3 Classic',
    source: 'Keep source',
    fixed: 'Fixed size',
    long: 'Long edge'
  }
};

const t = computed(() => copy[locale.value]);

const imageSettings = reactive({
  cropEnabled: true,
  cropRatio: 'square',
  resizeEnabled: true,
  resizeMode: 'long-edge',
  width: 1280,
  height: 720,
  longEdge: 1600,
  quality: 82,
  format: 'webp',
  renameTemplate: '{name}_{index}'
});

const gifSettings = reactive({
  fps: 12,
  width: 720,
  startAt: 0,
  duration: 6,
  renameTemplate: '{name}_gif_{index}'
});

const frameSettings = reactive({
  fps: 24,
  width: 1280,
  startAt: 0,
  duration: 0,
  format: 'png',
  renameTemplate: '{name}_frames_{index}'
});

const selectedItem = computed(() => queue.value.find((item) => item.id === selectedId.value));
const modeItems = computed(() => queue.value.filter((item) => activeMode.value === 'image' ? item.type === 'image' : item.type === 'video'));
const canRun = computed(() => bridge && ffmpeg.value.ok && modeItems.value.length > 0 && !running.value);
const counts = computed(() => ({
  image: queue.value.filter((item) => item.type === 'image').length,
  video: queue.value.filter((item) => item.type === 'video').length,
  done: queue.value.filter((item) => item.status === 'completed').length,
  failed: queue.value.filter((item) => item.status === 'failed').length
}));

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '--';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function pushLog(message, tone = 'info') {
  log.value.unshift({
    id: `${Date.now()}-${Math.random()}`,
    message,
    tone,
    time: new Date().toLocaleTimeString()
  });
  log.value = log.value.slice(0, 80);
}

function mergeFiles(files) {
  const known = new Set(queue.value.map((item) => item.path));
  const fresh = files.filter((item) => !known.has(item.path));
  queue.value = [...queue.value, ...fresh];
  if (!selectedId.value && queue.value.length) selectedId.value = queue.value[0].id;
}

async function inspectPaths(paths) {
  if (!bridge || paths.length === 0) return;
  const result = await bridge.inspectPaths(paths);
  mergeFiles(result.files || []);
  pushLog(`${result.files.length} ${t.value.files} loaded`);
}

async function addFiles() {
  if (!bridge) return;
  const paths = await bridge.selectFiles();
  await inspectPaths(paths);
}

async function addFolder() {
  if (!bridge) return;
  const paths = await bridge.selectFolder();
  await inspectPaths(paths);
}

function handleDrop(event) {
  const paths = [...event.dataTransfer.files]
    .map((file) => file.path)
    .filter(Boolean);
  inspectPaths(paths);
}

function clearQueue() {
  queue.value = [];
  selectedId.value = null;
  log.value = [];
}

function removeItem(itemId) {
  queue.value = queue.value.filter((item) => item.id !== itemId);
  if (selectedId.value === itemId) selectedId.value = queue.value[0]?.id || null;
}

function setItemStatus(itemId, patch) {
  const item = queue.value.find((entry) => entry.id === itemId);
  if (item) Object.assign(item, patch);
}

async function runQueue() {
  if (!canRun.value) return;
  running.value = true;
  const mode = activeMode.value;
  const items = modeItems.value.map((item) => ({ ...item, status: 'queued', outputPath: '' }));
  for (const item of items) setItemStatus(item.id, { status: 'queued', error: '', outputPath: '' });

  try {
    const summary = await bridge.runQueue({
      mode,
      items,
      imageSettings: { ...imageSettings },
      gifSettings: { ...gifSettings },
      frameSettings: { ...frameSettings }
    });
    pushLog(`${summary.completed}/${summary.total} ${t.value.completed}, ${summary.failed} ${t.value.failed}`, summary.failed ? 'warn' : 'success');
  } catch (error) {
    pushLog(error.message, 'error');
  } finally {
    running.value = false;
  }
}

async function cancelQueue() {
  if (!bridge) return;
  await bridge.cancelQueue();
  running.value = false;
  pushLog(t.value.cancel, 'warn');
}

function revealSelected() {
  if (selectedItem.value?.outputPath) bridge?.revealPath(selectedItem.value.outputPath);
}

function statusText(status) {
  return t.value[status] || t.value.ready;
}

onMounted(async () => {
  if (bridge) {
    ffmpeg.value = await bridge.getFfmpegStatus();
    pushLog(ffmpeg.value.ok ? t.value.ffmpegReady : t.value.ffmpegMissing, ffmpeg.value.ok ? 'success' : 'error');
    unsubscribeJobs = bridge.onJobEvent((event) => {
      if (event.type === 'started') {
        setItemStatus(event.itemId, { status: 'running', outputPath: event.outputPath });
      }
      if (event.type === 'completed') {
        setItemStatus(event.itemId, { status: 'completed', outputPath: event.outputPath });
        pushLog(`${t.value.completed}: ${event.outputPath}`, 'success');
      }
      if (event.type === 'failed') {
        setItemStatus(event.itemId, { status: 'failed', error: event.error });
        pushLog(event.error, 'error');
      }
      if (event.type === 'skipped') {
        setItemStatus(event.itemId, { status: 'skipped', error: event.reason });
      }
    });
  } else {
    pushLog(t.value.bridgeMissing, 'error');
  }
});

onBeforeUnmount(() => {
  if (unsubscribeJobs) unsubscribeJobs();
});
</script>

<template>
  <main class="app-shell" @drop.prevent="handleDrop" @dragover.prevent>
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark"><Scissors :size="20" /></div>
        <div>
          <h1>ImageClip</h1>
          <p>{{ locale === 'zh' ? '高效资源批处理桌面工具' : 'Fast desktop asset processor' }}</p>
        </div>
      </div>

      <div class="top-actions">
        <div class="status-pill" :class="{ ok: ffmpeg.ok }">
          <CheckCircle2 v-if="ffmpeg.ok" :size="16" />
          <PauseCircle v-else :size="16" />
          <span>{{ ffmpeg.ok ? t.ffmpegReady : t.ffmpegMissing }}</span>
        </div>
        <button class="icon-button" type="button" :title="locale === 'zh' ? 'Switch language' : '切换语言'" @click="locale = locale === 'zh' ? 'en' : 'zh'">
          <Languages :size="18" />
          <span>{{ locale === 'zh' ? 'EN' : '中' }}</span>
        </button>
        <button class="icon-button" type="button" title="Settings">
          <Settings :size="18" />
        </button>
      </div>
    </header>

    <section class="workspace">
      <aside class="queue-panel">
        <div class="panel-header">
          <div>
            <h2>{{ t.queue }}</h2>
            <p>{{ queue.length }} {{ t.files }}</p>
          </div>
          <button class="ghost danger" type="button" @click="clearQueue">
            <Trash2 :size="16" />
            <span>{{ t.clear }}</span>
          </button>
        </div>

        <div class="drop-zone" @click="addFiles">
          <FolderInput :size="28" />
          <strong>{{ t.drop }}</strong>
          <span>{{ t.dropHint }}</span>
        </div>

        <div class="queue-actions">
          <button type="button" @click="addFiles">
            <Plus :size="16" />
            <span>{{ t.addFiles }}</span>
          </button>
          <button type="button" @click="addFolder">
            <FolderOpen :size="16" />
            <span>{{ t.addFolder }}</span>
          </button>
        </div>

        <div class="queue-list">
          <button
            v-for="item in queue"
            :key="item.id"
            class="queue-row"
            :class="{ selected: item.id === selectedId, muted: activeMode === 'image' ? item.type !== 'image' : item.type !== 'video' }"
            type="button"
            @click="selectedId = item.id"
          >
            <span class="file-kind" :class="item.type">
              <ImageIcon v-if="item.type === 'image'" :size="17" />
              <Video v-else :size="17" />
            </span>
            <span class="file-copy">
              <strong>{{ item.name }}</strong>
              <small>{{ formatBytes(item.size) }}</small>
            </span>
            <span class="row-status" :class="item.status">
              <Loader2 v-if="item.status === 'running'" :size="14" class="spin" />
              {{ statusText(item.status) }}
            </span>
          </button>
        </div>
      </aside>

      <section class="preview-panel">
        <div class="mode-tabs" role="tablist">
          <button type="button" :class="{ active: activeMode === 'image' }" @click="activeMode = 'image'">
            <Crop :size="16" />
            <span>{{ t.imageTools }}</span>
            <em>{{ counts.image }}</em>
          </button>
          <button type="button" :class="{ active: activeMode === 'gif' }" @click="activeMode = 'gif'">
            <Video :size="16" />
            <span>{{ t.videoGif }}</span>
            <em>{{ counts.video }}</em>
          </button>
          <button type="button" :class="{ active: activeMode === 'frames' }" @click="activeMode = 'frames'">
            <WandSparkles :size="16" />
            <span>{{ t.videoFrames }}</span>
            <em>{{ counts.video }}</em>
          </button>
        </div>

        <div class="canvas-area">
          <div v-if="selectedItem" class="asset-stage">
            <div class="stage-frame">
              <div class="crop-guide" :class="imageSettings.cropRatio">
                <span></span><span></span><span></span><span></span>
              </div>
              <ImageIcon v-if="selectedItem.type === 'image'" :size="72" />
              <Video v-else :size="72" />
            </div>
            <div class="asset-meta">
              <h2>{{ selectedItem.name }}</h2>
              <p>{{ selectedItem.path }}</p>
              <div class="meta-grid">
                <span>{{ t.status }}: {{ statusText(selectedItem.status) }}</span>
                <span>{{ t.size }}: {{ formatBytes(selectedItem.size) }}</span>
                <span>{{ t.output }}: {{ selectedItem.outputPath || t.beside }}</span>
              </div>
            </div>
          </div>
          <div v-else class="empty-state">
            <FolderInput :size="48" />
            <h2>{{ t.drop }}</h2>
            <p>{{ t.noSelection }}</p>
          </div>
        </div>

        <div class="activity-strip">
          <div>
            <strong>{{ counts.done }}</strong>
            <span>{{ t.completed }}</span>
          </div>
          <div>
            <strong>{{ counts.failed }}</strong>
            <span>{{ t.failed }}</span>
          </div>
          <div>
            <strong>{{ modeItems.length }}</strong>
            <span>{{ activeMode === 'image' ? t.imageTools : t.videoGif }}</span>
          </div>
        </div>
      </section>

      <aside class="inspector-panel">
        <div class="panel-header">
          <div>
            <h2>{{ t.inspector }}</h2>
            <p>{{ t.outputHint }}</p>
          </div>
        </div>

        <div v-if="activeMode === 'image'" class="settings-stack">
          <section class="setting-group">
            <label class="toggle-line">
              <span><Crop :size="16" /> {{ t.crop }}</span>
              <input v-model="imageSettings.cropEnabled" type="checkbox" />
            </label>
            <label>
              <span>{{ t.cropRatio }}</span>
              <select v-model="imageSettings.cropRatio" :disabled="!imageSettings.cropEnabled">
                <option value="square">{{ t.square }}</option>
                <option value="portrait">{{ t.portrait }}</option>
                <option value="landscape">{{ t.landscape }}</option>
                <option value="classic">{{ t.classic }}</option>
              </select>
            </label>
          </section>

          <section class="setting-group">
            <label class="toggle-line">
              <span><RefreshCw :size="16" /> {{ t.resize }}</span>
              <input v-model="imageSettings.resizeEnabled" type="checkbox" />
            </label>
            <label>
              <span>{{ t.resizeMode }}</span>
              <select v-model="imageSettings.resizeMode" :disabled="!imageSettings.resizeEnabled">
                <option value="long-edge">{{ t.long }}</option>
                <option value="fixed">{{ t.fixed }}</option>
              </select>
            </label>
            <div v-if="imageSettings.resizeMode === 'long-edge'" class="inline-fields">
              <label><span>{{ t.longEdge }}</span><input v-model.number="imageSettings.longEdge" type="number" min="64" /></label>
            </div>
            <div v-else class="inline-fields">
              <label><span>{{ t.width }}</span><input v-model.number="imageSettings.width" type="number" min="0" /></label>
              <label><span>{{ t.height }}</span><input v-model.number="imageSettings.height" type="number" min="0" /></label>
            </div>
          </section>

          <section class="setting-group">
            <h3><Gauge :size="16" /> {{ t.compression }}</h3>
            <label>
              <span>{{ t.quality }} {{ imageSettings.quality }}</span>
              <input v-model.number="imageSettings.quality" type="range" min="1" max="100" />
            </label>
            <label>
              <span>{{ t.format }}</span>
              <select v-model="imageSettings.format">
                <option value="source">{{ t.source }}</option>
                <option value="webp">WEBP</option>
                <option value="jpg">JPG</option>
                <option value="png">PNG</option>
              </select>
            </label>
          </section>
        </div>

        <div v-else-if="activeMode === 'gif'" class="settings-stack">
          <section class="setting-group">
            <h3><Video :size="16" /> {{ t.videoGif }}</h3>
            <div class="inline-fields">
              <label><span>{{ t.fps }}</span><input v-model.number="gifSettings.fps" type="number" min="1" max="30" /></label>
              <label><span>{{ t.gifWidth }}</span><input v-model.number="gifSettings.width" type="number" min="64" /></label>
            </div>
            <div class="inline-fields">
              <label><span>{{ t.startAt }}</span><input v-model.number="gifSettings.startAt" type="number" min="0" /></label>
              <label><span>{{ t.duration }}</span><input v-model.number="gifSettings.duration" type="number" min="0" /></label>
            </div>
          </section>
        </div>

        <div v-else class="settings-stack">
          <section class="setting-group">
            <h3><WandSparkles :size="16" /> {{ t.videoFrames }}</h3>
            <div class="inline-fields">
              <label><span>{{ t.fps }}</span><input v-model.number="frameSettings.fps" type="number" min="1" max="60" /></label>
              <label><span>{{ t.frameWidth }}</span><input v-model.number="frameSettings.width" type="number" min="0" /></label>
            </div>
            <div class="inline-fields">
              <label><span>{{ t.startAt }}</span><input v-model.number="frameSettings.startAt" type="number" min="0" /></label>
              <label><span>{{ t.duration }}</span><input v-model.number="frameSettings.duration" type="number" min="0" /></label>
            </div>
            <label>
              <span>{{ t.frameFormat }}</span>
              <select v-model="frameSettings.format">
                <option value="png">PNG</option>
                <option value="jpg">JPG</option>
                <option value="webp">WEBP</option>
              </select>
            </label>
          </section>
        </div>

        <section class="setting-group">
          <h3><ChevronRight :size="16" /> {{ t.rename }}</h3>
          <label>
            <span>{{ t.template }}</span>
            <input
              v-if="activeMode === 'image'"
              v-model="imageSettings.renameTemplate"
              type="text"
            />
            <input
              v-else-if="activeMode === 'gif'"
              v-model="gifSettings.renameTemplate"
              type="text"
            />
            <input
              v-else
              v-model="frameSettings.renameTemplate"
              type="text"
            />
          </label>
          <small>{{ t.templateHint }}</small>
        </section>

        <section class="setting-group output-group">
          <h3><FolderOpen :size="16" /> {{ t.output }}</h3>
          <div class="output-line">
            <strong>{{ t.beside }}</strong>
            <span>imageclip_output</span>
          </div>
          <button class="ghost" type="button" :disabled="!selectedItem?.outputPath" @click="revealSelected">
            <FolderOpen :size="16" />
            <span>{{ t.reveal }}</span>
          </button>
        </section>

        <div class="runbar">
          <button v-if="!running" class="primary" type="button" :disabled="!canRun" @click="runQueue">
            <Play :size="18" />
            <span>{{ t.process }}</span>
          </button>
          <button v-else class="primary stop" type="button" @click="cancelQueue">
            <PauseCircle :size="18" />
            <span>{{ t.cancel }}</span>
          </button>
        </div>

        <div class="log-list">
          <div v-for="entry in log" :key="entry.id" class="log-row" :class="entry.tone">
            <time>{{ entry.time }}</time>
            <span>{{ entry.message }}</span>
          </div>
        </div>
      </aside>
    </section>
  </main>
</template>
