# ImageClip

ImageClip is a bilingual desktop asset-processing tool powered by bundled FFmpeg.

ImageClip 是一个内置 FFmpeg 的中英双语桌面资源处理工具，面向美术、开发、运营和视频资源整理场景，目标是把常见图片和视频批处理流程压缩到一个快速队列里完成。

## Features / 功能

- Image crop with common ratios / 图片裁剪，支持常用比例
- Image compression and format conversion / 图片压缩与格式转换
- Batch rename with templates / 批量命名模板
- Resize by fixed size or long edge / 固定尺寸或长边限制分辨率
- MP4/video to GIF / 视频转 GIF
- MP4/video to frame sequence / 视频导出序列帧
- Output beside each source file in `imageclip_output` / 默认在原目录旁输出到 `imageclip_output`
- Chinese and English UI / 中英双语界面
- FFmpeg and FFprobe bundled through npm packages / 通过依赖内置 FFmpeg 与 FFprobe

## Development / 开发

```bash
npm install --cache ./.npm-cache
npm run dev
```

## Build Windows EXE / 打包 Windows 安装程序

```bash
npm run desktop:build
```

The installer will be generated in `release/`.

安装包会生成到 `release/` 目录。

## Naming Templates / 命名模板

Available tokens:

- `{name}` source filename without extension
- `{index}` queue index, padded to 3 digits
- `{date}` current date as `YYYYMMDD`
- `{type}` current task type

可用变量：

- `{name}` 原文件名，不含扩展名
- `{index}` 队列序号，三位补零
- `{date}` 当前日期，格式为 `YYYYMMDD`
- `{type}` 当前任务类型

## Safety / 安全策略

ImageClip does not overwrite source files. It creates output files next to each source file under `imageclip_output`, and automatically avoids filename collisions.

ImageClip 不覆盖源文件。所有结果会输出到源文件旁的 `imageclip_output` 目录，并自动规避重名文件。
