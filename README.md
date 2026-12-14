# ZeroCost Video

**Turn one title into a finished faceless narrated video — without paying for a single AI API.**

ZeroCost Video is a Chrome extension plus a small local server for macOS. You type a video idea, and it produces an MP4 with narration, moving images (Ken Burns zoom), subtitles and background music, plus an optional thumbnail and a YouTube upload.

Instead of paid APIs, it drives the free web tools you already have access to with your Google account, and does all media processing locally on your Mac:

| Step | Tool | Cost |
|---|---|---|
| Titles, script, scene prompts | Google AI Studio chat | Free tier |
| Voice-over | Google AI Studio Generate Speech | Free tier |
| Images | Google Flow | 0 credits for still images |
| Silence trimming, transcription, rendering | ffmpeg + whisper.cpp on your Mac | Free, offline |

> The extension's interface and the user guide are currently in **Indonesian**. Generated videos can be in any language the AI supports.

## Features

- **One-click pipeline**: title ideas → script → voice → transcript → scenes → images → render.
- **11 visual styles** (cinematic realism, anime, watercolor, noir, clay 3D, doodle, stickman, and more) with preview images.
- **Word-accurate timing**: Whisper timestamps aligned to your script, so names stay spelled correctly.
- **One sentence = one scene**, with long sentences split and short ones merged automatically.
- **6 subtitle styles**, including word highlight and pop-in, rendered as images (no libass needed), max 2 lines on screen.
- **Background music with auto-ducking** under the voice.
- **16:9, 9:16 and 1:1** output, videos up to about 10 minutes.
- **Thumbnail maker**: Flow background + crisp text drawn by the app (4 text styles).
- **YouTube Studio upload**: title, description, tags, thumbnail, visibility and schedule.
- Edit any step by hand: rewrite the script, upload your own voice recording, regenerate or replace a single scene image.

## Requirements

- macOS (tested on Apple Silicon)
- Google Chrome, signed in to a Google account that can open [AI Studio](https://aistudio.google.com) and [Flow](https://flow.google.com)
- [Node.js](https://nodejs.org) 18 or newer
- [Homebrew](https://brew.sh) packages: `ffmpeg` and `whisper-cpp`

## Installation

```bash
git clone https://github.com/akurapopo-id/zerocost-video.git
cd zerocost-video
brew install ffmpeg whisper-cpp
```

Download a Whisper model into `models/` (the server uses `ggml-small.bin` by default):

```bash
curl -L -o models/ggml-small.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
```

Install the Chrome extension:

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Pin the **Video Maker** icon to the toolbar.

## Usage

1. Start the local server: double-click `Mulai Server.command`, or run:
   ```bash
   cd server && npm install && npm start
   ```
   Keep it running. It listens on `http://127.0.0.1:5757`.
2. Click the extension icon to open the side panel. It should show that the local program is active.
3. Enter a video idea, pick a title, aspect ratio, duration and style, then create the project.
4. Click **Jalankan otomatis** (Run automatically) and let it work through every step.
5. Open the result at `projects/<project>/output/video.mp4` (with a `.srt` subtitle file).

While images are being made, Chrome shows a "started debugging this browser" bar. This is expected: Flow only accepts real clicks, so the extension sends them through the Chrome debugger. Don't cancel it while a job is running.

The full step-by-step guide (Indonesian) is in [PANDUAN.md](PANDUAN.md).

### Configuration

The server reads these optional environment variables:

| Variable | Default |
|---|---|
| `PORT` | `5757` |
| `WHISPER_MODEL` | `models/ggml-small.bin` |
| `WHISPER_BIN` | `whisper-cli` |
| `FFMPEG` / `FFPROBE` | `ffmpeg` / `ffprobe` |

## How it works

```
extension/   Chrome MV3 side panel. Automates AI Studio, Flow and YouTube Studio
             in your own browser tabs (lib/aistudio.js, lib/flow.js, lib/youtube.js).
server/      Local Express server: silence trimming, Whisper transcription, scene
             building, subtitle images (@napi-rs/canvas), ffmpeg rendering, thumbnails.
projects/    One folder per video: project.json, audio, transcript, scenes, images, output.
models/      Whisper model files (not included in the repo).
```

Rendering builds one clip per scene (zoompan + subtitle overlays), concatenates them, then mixes voice and music with sidechain ducking. See [RANCANGAN-ARSITEKTUR.md](RANCANGAN-ARSITEKTUR.md) for the architecture notes and [CLAUDE.md](CLAUDE.md) for known pitfalls of each Google page (both in Indonesian).

## Limitations

- **Browser automation is fragile.** The extension relies on the current layout of AI Studio, Flow and YouTube Studio. When Google changes those pages, selectors may need updating. Pull requests welcome.
- Free tiers have their own daily limits set by Google.
- macOS only for now (the server should work on Linux with ffmpeg and whisper.cpp installed, but this is untested).

## Disclaimer

This project is not affiliated with or endorsed by Google or YouTube. It automates websites in your own signed-in browser; you are responsible for following the terms of service of each platform and for the content you publish.

## Contributing

Issues and pull requests are welcome. If a Google page changed and broke a step, please include the step, a screenshot and any console errors from the side panel.

## License

[MIT](LICENSE)
