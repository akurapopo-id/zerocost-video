import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ASPECTS, FFMPEG, FPS } from './config.js';
import { run, probeDuration } from './media.js';
import { buildSubtitleChunks, toSrt } from './scenes.js';
import { renderChunk, subtitleOptions, subtitleY, fitChunksToLines } from './subtitles.js';

const MOTIONS = ['zoomIn', 'panRight', 'zoomOut', 'panLeft'];
const ZOOM = 0.12;
// Gambar diperbesar UP kali sebelum zoompan. zoompan membulatkan posisi ke piksel utuh;
// di kanvas 4x, galat pembulatan hanya ±1/4 piksel keluaran sehingga gerak tidak bergetar.
const UP = 4;

function motionExpr(motion) {
  // `on` = nomor frame keluaran, N = jumlah frame scene (diganti saat dipakai).
  switch (motion) {
    case 'zoomOut':
      return { z: `${1 + ZOOM}-${ZOOM}*on/N`, x: 'iw/2-iw/zoom/2', y: 'ih/2-ih/zoom/2' };
    case 'panRight':
      return { z: `${1 + ZOOM}`, x: '(iw-iw/zoom)*on/N', y: 'ih/2-ih/zoom/2' };
    case 'panLeft':
      return { z: `${1 + ZOOM}`, x: '(iw-iw/zoom)*(1-on/N)', y: 'ih/2-ih/zoom/2' };
    case 'zoomIn':
    default:
      return { z: `1+${ZOOM}*on/N`, x: 'iw/2-iw/zoom/2', y: 'ih/2-ih/zoom/2' };
  }
}

export function findSceneImage(dir, index) {
  const base = path.join(dir, 'images', `scene_${String(index).padStart(3, '0')}`);
  for (const ext of ['.png', '.jpg', '.jpeg', '.webp']) {
    if (existsSync(base + ext)) return base + ext;
  }
  return null;
}

/**
 * Render video lengkap.
 * onProgress(fraction 0..1, message)
 */
export async function renderProject({ dir, project, scenes, words, onProgress = () => {} }) {
  const { width: W, height: H } = ASPECTS[project.aspect] || ASPECTS['16:9'];
  const voice = path.join(dir, 'audio', 'voice_clean.wav');
  if (!existsSync(voice)) throw new Error('Audio bersih belum ada. Jalankan potong jeda dulu.');
  const duration = await probeDuration(voice);

  const work = path.join(dir, 'output', 'work');
  await fs.rm(work, { recursive: true, force: true });
  await fs.mkdir(path.join(work, 'subs'), { recursive: true });

  // 1. Subtitle PNG (gaya animasi menghasilkan beberapa PNG per potongan)
  onProgress(0.02, 'Menggambar subtitle');
  const subOpts = subtitleOptions(project);
  const chunks = fitChunksToLines(buildSubtitleChunks(words, 'kalimat'), W, H, subOpts, 2);
  const overlays = [];
  for (let i = 0; i < chunks.length; i++) {
    const { height, frames } = await renderChunk(chunks[i], path.join(work, 'subs'), i, W, H, subOpts);
    const y = subtitleY(H, height, subOpts, project.aspect);
    for (const f of frames) overlays.push({ ...f, y });
  }

  // 2. Klip per scene (gambar + gerak + subtitle)
  const missing = scenes.filter((s) => !findSceneImage(dir, s.index)).map((s) => s.index);
  const clipFiles = scenes.map((s) => path.join(work, `clip_${String(s.index).padStart(3, '0')}.mp4`));
  let done = 0;
  const tasks = scenes.map((scene, i) => async () => {
    const startF = Math.round(scene.start * FPS);
    const endF = Math.round((i === scenes.length - 1 ? duration : scenes[i + 1].start) * FPS);
    const frames = Math.max(1, endF - startF);
    const t0 = startF / FPS;
    const dur = frames / FPS;
    const motion = scene.motion || MOTIONS[i % MOTIONS.length];
    const m = motionExpr(motion);
    const N = String(frames);
    const img = findSceneImage(dir, scene.index);

    const args = ['-v', 'error', '-y'];
    if (img) args.push('-loop', '1', '-framerate', String(FPS), '-i', img);
    else args.push('-f', 'lavfi', '-i', `color=c=0x202020:s=${W * UP}x${H * UP}:r=${FPS}`);

    const filters = [
      `[0:v]scale=${W * UP}:${H * UP}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W * UP}:${H * UP},setsar=1,` +
        `zoompan=z='${m.z.replace(/N/g, N)}':x='${m.x.replace(/N/g, N)}':y='${m.y.replace(/N/g, N)}':d=1:s=${W}x${H}:fps=${FPS}[v0]`,
    ];
    let last = 'v0';
    let inputIdx = 1;
    for (const o of overlays) {
      const a = o.start - t0;
      const b = o.end - t0;
      if (b <= 0 || a >= dur) continue;
      args.push('-loop', '1', '-framerate', String(FPS), '-i', o.file);
      const out = `v${inputIdx}`;
      // Batas akhir eksklusif (lt) agar dua PNG berurutan tidak tampil bersamaan.
      filters.push(
        `[${last}][${inputIdx}:v]overlay=0:${o.y}:enable='gte(t,${Math.max(0, a).toFixed(3)})*lt(t,${Math.min(dur, b).toFixed(3)})'[${out}]`,
      );
      last = out;
      inputIdx++;
    }
    args.push(
      '-filter_complex', filters.join(';'),
      '-map', `[${last}]`,
      '-frames:v', String(frames),
      '-r', String(FPS),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      clipFiles[i],
    );
    await run(FFMPEG, args);
    done++;
    onProgress(0.05 + 0.8 * (done / scenes.length), `Scene ${done}/${scenes.length}`);
  });
  await pool(tasks, Math.max(2, Math.min(4, os.cpus().length - 2)));

  // 3. Sambung semua klip
  onProgress(0.87, 'Menyambung scene');
  const list = path.join(work, 'concat.txt');
  await fs.writeFile(list, clipFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
  const silentVideo = path.join(work, 'video_silent.mp4');
  await run(FFMPEG, ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', silentVideo]);

  // 4. Audio: suara + musik (opsional, otomatis mengecil saat ada suara)
  onProgress(0.92, 'Mencampur audio');
  const music = await findMusic(dir);
  const output = path.join(dir, 'output', 'video.mp4');
  const args = ['-v', 'error', '-y', '-i', silentVideo, '-i', voice];
  if (music) {
    const vol = project.musicVolume ?? 0.15;
    const fadeStart = Math.max(0, duration - 2.5).toFixed(2);
    args.push(
      '-stream_loop', '-1', '-i', music,
      '-filter_complex',
      `[1:a]aresample=44100,asplit=2[vk][vm];` +
        `[2:a]aresample=44100,volume=${vol},afade=t=out:st=${fadeStart}:d=2.5[mus];` +
        `[mus][vk]sidechaincompress=threshold=0.03:ratio=6:attack=30:release=500[duck];` +
        `[vm][duck]amix=inputs=2:duration=first:normalize=0[a]`,
      '-map', '0:v', '-map', '[a]',
    );
  } else {
    args.push('-map', '0:v', '-map', '1:a');
  }
  args.push('-t', duration.toFixed(3), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output);
  await run(FFMPEG, args);

  // 5. Subtitle .srt
  const srt = path.join(dir, 'output', 'video.srt');
  await fs.writeFile(srt, toSrt(chunks));
  await fs.rm(work, { recursive: true, force: true });
  onProgress(1, 'Selesai');
  return { output, srt, duration, scenes: scenes.length, missingImages: missing, music: Boolean(music) };
}

async function findMusic(dir) {
  for (const ext of ['.mp3', '.wav', '.m4a', '.aac', '.ogg']) {
    const f = path.join(dir, 'audio', `music${ext}`);
    if (existsSync(f)) return f;
  }
  return null;
}

async function pool(tasks, size) {
  const queue = [...tasks];
  const workers = Array.from({ length: size }, async () => {
    while (queue.length) await queue.shift()();
  });
  await Promise.all(workers);
}
