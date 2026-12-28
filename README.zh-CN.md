# SPX Studio

**简体中文** · [English](README.md)

SPX Studio 是一款基于 [Surd AI Research](https://github.com/Surd-AI-Research) 的 [SPX Aligner](https://github.com/Surd-AI-Research/spx-aligner) 开发的本地字幕编辑器。[模型](https://huggingface.co/SurdAI/spx-aligner)把你提供的原稿与录音对齐，给出每个汉字和英文单词的起止时间，支持普通话、英语和中英混说。

在波形上方的时间轴里，点击字词就能回听，拖动边缘可以微调时间。校对后可导出 SRT、WebVTT、ASS 或 JSON。

![SPX Studio 中文界面。南极光视频下方是字幕、字词、视频和音频波形轨道，右侧显示选中字词的时间。](docs/studio-zh.png)

首次打开时，中文浏览器显示简体中文，其他浏览器显示英文。点击顶部地球图标旁的菜单切换语言，浏览器会记住选择。切换只改变界面，保留当前工程和字幕。要体验另一种语言的示例，先保存工程，再刷新页面。对齐时请按录音内容选择「语音语言」，也可以保留自动判断。

## 运行

Windows 可双击 **Start Studio.cmd**。在终端也可运行以下命令。

```sh
python studio.py --open
```

在 Chrome 或 Edge 里打开 [127.0.0.1:8791](http://127.0.0.1:8791/)。用 Ctrl+C 停止。端口被占用时加 `--port 8792`。页面由 Python 本地服务提供，不需要 Node 或外部 CDN。没有模型时也可以编辑自带示例和已保存的工程。

已有 SPX 技能环境时，Studio 复用它的 Python 和权重。新机器建议使用 Python 3.12。首次安装运行以下命令，下载 Python 依赖和约 885 MB 的[模型权重](https://huggingface.co/SurdAI/spx-aligner)。

```sh
python setup_spx.py
python studio.py --open
```

- 安装脚本优先使用 uv 选择 Python 3.12，否则用 Python 3.11–3.13 自带的 venv 和 pip。固定 SPX 0.1.0rc2，默认缓存目录为 `~/.cache/spx-aligner/0.1.0rc2`。
- 已下载权重可用 `python setup_spx.py --model "/path/to/model"`。权重目录须包含 model.json、weights.safetensors 和 config/。启动时也可传 `--model`，或设置 `SPX_MODEL`。设置 `SPX_USE_CURRENT_PYTHON=1` 可跳过自动切换解释器。
- 默认 CPU。使用 `--device cuda` 前请自行确认当前环境支持 CUDA。实测环境为 Windows、Chrome 和 CPU。

## 打轴与校对

1. 打开示例，或用「导入」选择一个音视频，粘贴原稿或加载 UTF-8 TXT。分行可指定断句，长句、长停顿还会自动拆分。跳过原稿可先看素材，再点「智能对齐」。Fast、Balanced、Pro 共用一份权重。
2. 点字幕跳转，双击试听整句。右侧点单个字或英文单词可回听。空格播放，方向键上下切句、左右移动 40 毫秒，配合 Shift 移动一秒。模型也能给错稿分配时间，专名、数字、重复句请听一遍。
3. 拖字幕中间会平移字幕和字词，两端手柄调整单句范围。移动相接的字词边缘会同时更新相邻边界。Ctrl + 滚轮缩放，Alt 暂停吸附。S 在最近字词边界拆分，J 与下一句合并，Delete 删除，Ctrl+Z 撤销，Ctrl+Shift+Z 重做。
4. 修改字幕后点击编辑框外提交。只改标点一般能保留字词时间。修改读音对应的文本后，该句会标为待对齐，不会生成猜测的字词时间。「智能对齐」会替换全片时间轴，包括之前手调的边界，建议先保存工程。
5. Ctrl+S 下载 `.spx` 工程。「导入」可重新打开，包含原媒体、字幕、样式与播放位置，分享时请留意媒体隐私。工程不含撤销历史。原文件不会被覆盖。

## 导出

- SRT 和 WebVTT 是句级字幕。JSON 保留字幕和字词起止时间，单位为秒。没有字词时间的句子标记为 `needsAlignment`。
- ASS 保留高亮颜色和预览字号，精度为百分之一秒。实际字体由播放器决定。要生成带字幕的视频，请将 ASS 和媒体放在同一目录，在带 libass 的 FFmpeg 中运行以下命令，文件名按实际情况替换。

```sh
ffmpeg -i video.mp4 -vf "subtitles=captions.ass" -c:v libx264 -crf 18 -c:a copy output.mp4
```

当前版本专注于单个素材的字幕编辑。视频和音频轨用于定位与回听，不会剪切源视频。支持浏览器可解码的音视频，推荐 H.264/AAC MP4、WAV、MP3。单文件不超过 512 MB 和 30 分钟，完整解码需要内存。多音轨、有延迟的封装或不兼容的编码可先转换为从零开始的单音轨 MP4。服务只监听本机回环地址。分析时向本机服务传单声道 16 kHz 音频和原稿，不上传到外部服务。

## 测试

在仓库根目录运行 `node --test tests/editor.test.mjs`。完整浏览器测试还需要本地启动默认端口的服务、Chrome、模型和 Playwright Core。测试产物写到系统临时目录。

```sh
npm install --no-save --no-package-lock playwright-core
node tests/browser.cjs
```

## 示例和鸣谢

- 视频取自 NASA [Aurora Australis as seen from ISS](https://svs.gsfc.nasa.gov/31281/)，ISS Expedition 67，NASA Earth Science and Remote Sensing Unit, Johnson Space Center。示例截取并裁切画面、调整亮度和饱和度。中英文测试旁白分别由本机 Microsoft Huihui Desktop 和 Microsoft Zira Desktop 合成。NASA 未参与本软件制作或背书。
- [中文原稿](public/aurora.txt)和[英文原稿](public/aurora-en.txt)各有一份同名 JSON，存放 SPX Fast 的初始时间。打开时读取已有结果，点击「智能对齐」重新推理。播放器和模型重采样有细微差异。
- 图标取自 [Lucide](https://lucide.dev/)，许可见 [LUCIDE-LICENSE.txt](LUCIDE-LICENSE.txt)。编辑工作流参考 [MAW](https://github.com/Moyf/moys-asr-workflow)、[Nosub](https://github.com/patui/Nosub) 和 [MioSub](https://github.com/corvo007/MioSub)。
