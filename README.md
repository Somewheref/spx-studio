# SPX Studio

**English** · [简体中文](README.zh-CN.md)

SPX Studio is a local subtitle editor built on [SPX Aligner](https://github.com/Surd-AI-Research/spx-aligner) by [Surd AI Research](https://github.com/Surd-AI-Research). The [model](https://huggingface.co/SurdAI/spx-aligner) matches the words in your script to the recording and returns timestamps for Mandarin characters and English words, including when a speaker switches between the two languages.

Studio puts those timestamps on a timeline above the waveform. Click a word to hear it, drag its edges to fine-tune the timing, then export SRT, WebVTT, ASS or JSON.

![SPX Studio editing an English narration over the southern lights. The selected word is highlighted in the preview, inspector and timeline.](docs/studio-en.png)

## Open the editor

On Windows, double-click **Start Studio.cmd**. You can also run this command from the project folder.

```sh
python studio.py --open
```

Open [127.0.0.1:8791](http://127.0.0.1:8791/) in Chrome or Edge. Press Ctrl+C in the terminal to stop the server. If the port is busy, add `--port 8792`. You can edit the built-in demo and reopen saved projects without installing the model. The editor runs without Node.js or a CDN.

**Try the demo.** Click **lights** in the right panel to hear that word. Drag a word boundary in the timeline, then click **Play line** to check the change. Use **Export subtitles** to download the result.

**Change the interface language.** Use the globe menu in the top bar to switch between English and Simplified Chinese. Studio remembers your choice in this browser. The default is Simplified Chinese for Chinese browser locales and English otherwise. Switching keeps the current project, text and timings intact. To load the other demo, save your work and reload the page. Choose **Spoken language** separately when aligning a recording.

## Set up alignment

If you already use the SPX Aligner skill, Studio can reuse its Python environment and model. On a new machine, start with Python 3.12. The setup command downloads the dependencies and about 885 MB of [model weights](https://huggingface.co/SurdAI/spx-aligner).

```sh
python setup_spx.py
python studio.py --open
```

- Setup uses uv with Python 3.12 when available. Otherwise it uses venv and pip with Python 3.11–3.13. It installs SPX 0.1.0rc2 under `~/.cache/spx-aligner/0.1.0rc2` by default.
- To reuse weights, run `python setup_spx.py --model "/path/to/model"`. The folder must contain `model.json`, `weights.safetensors` and `config/`. You can also pass `--model` at launch or set `SPX_MODEL`. Set `SPX_USE_CURRENT_PYTHON=1` to keep the current interpreter.
- CPU is the default. Use `--device cuda` only with a CUDA-enabled environment. Local testing used Windows, Chrome and CPU.

## Edit your own recording

1. Click **Import** and choose a video or audio file. Paste the words as spoken or load a UTF-8 TXT file. Use line breaks to start new subtitles. Studio also splits long lines and pauses. To preview the media first, leave the script blank and click **Align** later. Fast, Balanced and Pro share the same weights.
2. Click a subtitle to seek or double-click it to play the line. Check names, numbers and repeated phrases by ear. The model can assign times even when the script is wrong.
3. Drag the middle of a subtitle to move it along with its words. Drag an edge to change its start or end. Adjacent words that share a boundary move together at that edge. Hold Alt to disable snapping.
4. Edit the text in the right panel and click outside the box to apply. Punctuation changes usually preserve timing. If the spoken words change, Studio marks the line **Needs alignment** and clears its word timings. Save before running **Align** again because it replaces the entire timeline, including manual edits.
5. Use **Save project** to download a `.spx` file. Reopen it with **Import**. The project contains the original media, subtitles, styling and playhead position. Check the media before sharing. Undo history stays in the current session.

| Shortcut | Action |
| --- | --- |
| Space / M | Play or pause / mute or unmute |
| ↑ / ↓ | Previous or next subtitle |
| ← / → | Seek by 40 ms, or 1 second with Shift |
| Ctrl + mouse wheel | Zoom the timeline |
| S / J | Split near the playhead / merge with the next subtitle |
| Delete | Remove the selected subtitle |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Ctrl+F / Ctrl+S | Search / save project |

## Export

SRT and WebVTT store line timings. JSON includes start and end times in seconds for subtitles and words. Lines without word timings carry the `needsAlignment` flag. ASS retains highlight color and font size with centisecond timing. The player and available fonts affect rendering.

To burn subtitles into a video, put the ASS file beside the media and run FFmpeg with libass support. Replace the filenames with your own.

```sh
ffmpeg -i video.mp4 -vf "subtitles=captions.ass" -c:v libx264 -crf 18 -c:a copy output.mp4
```

Studio edits subtitles for one media file at a time. The video and audio tracks are playback references. Editing leaves the source file intact. Use browser-decodable media up to 512 MB and 30 minutes. H.264/AAC MP4, WAV and MP3 are good starting points. Decoding the full audio requires memory. If a file has multiple audio tracks, a delayed start or an unsupported codec, convert it to an MP4 with one audio track starting at zero.

The server listens only on the loopback address. For alignment, the browser sends mono 16 kHz audio and your script to that local server. Studio does not upload them to a cloud service.

## Tests

Run `node --test tests/editor.test.mjs` from the repository root. For the browser tests, start Studio on the default port with the model available and install Chrome. Test artifacts go to a temporary folder.

```sh
npm install --no-save --no-package-lock playwright-core
node tests/browser.cjs
```

## Demo and credits

- Footage from NASA's [Aurora Australis as seen from ISS](https://svs.gsfc.nasa.gov/31281/), ISS Expedition 67, NASA Earth Science and Remote Sensing Unit, Johnson Space Center. The demo uses a cropped excerpt with adjusted brightness and saturation. Microsoft Zira Desktop and Microsoft Huihui Desktop synthesized the English and Mandarin narration locally. NASA did not produce or endorse Studio.
- The [English](public/aurora-en.txt) and [Mandarin](public/aurora.txt) scripts each have a matching JSON file with SPX Fast timings. The demos load these saved results. Click **Align** to run the model again. Resampling differences can slightly change the timings.
- Icons by [Lucide](https://lucide.dev/). See [LUCIDE-LICENSE.txt](LUCIDE-LICENSE.txt). The editing workflow draws on [MAW](https://github.com/Moyf/moys-asr-workflow), [Nosub](https://github.com/patui/Nosub) and [MioSub](https://github.com/corvo007/MioSub).
