import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { FFMPEG, FFPROBE, WHISPER_BIN, WHISPER_MODEL } from './config.js';

export function run(cmd, args, { cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${path.basename(cmd)} gagal (kode ${code}): ${stderr.slice(-1500)}`));
    });
  });
}

export async function probeDuration(file) {
  const { stdout } = await run(FFPROBE, [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file,
  ]);
  return Number(stdout.trim());
}

/**
 * Potong jeda panjang dan samakan kenyaringan suara.
 * Jeda yang lebih panjang dari minSilence dipendekkan menjadi keepSilence.
 */
export async function cleanVoice(input, output, opts = {}) {
  const thresholdDb = opts.thresholdDb ?? -38;
  const minSilence = opts.minSilence ?? 0.4;
  const keepSilence = Math.min(opts.keepSilence ?? 0.25, minSilence);
  const before = await probeDuration(input);
  const filter = [
    `silenceremove=start_periods=1:start_threshold=${thresholdDb}dB:start_silence=0.05`,
    `silenceremove=stop_periods=-1:stop_duration=${minSilence}:stop_threshold=${thresholdDb}dB:stop_silence=${keepSilence}`,
    'loudnorm=I=-16:TP=-1.5:LRA=11',
  ].join(',');
  await run(FFMPEG, ['-v', 'error', '-y', '-i', input, '-af', filter, '-ar', '44100', '-ac', '1', output]);
  const after = await probeDuration(output);
  if (!(after > 0.5)) throw new Error('Hasil potong jeda kosong. Periksa audio suara atau turunkan ambang jeda.');
  return { before, after, removed: before - after };
}

/** Transkrip per kata dengan whisper.cpp. Hasil: [{ text, start, end }] dalam detik. */
export async function transcribeWords(input, workDir, language = 'id') {
  const wav16 = path.join(workDir, 'whisper_16k.wav');
  const base = path.join(workDir, 'whisper_out');
  await run(FFMPEG, ['-v', 'error', '-y', '-i', input, '-ar', '16000', '-ac', '1', wav16]);
  await run(WHISPER_BIN, [
    '-m', WHISPER_MODEL, '-f', wav16, '-l', language, '-ml', '1', '-sow', '-oj', '-of', base, '-np',
  ]);
  const json = JSON.parse(await fs.readFile(`${base}.json`, 'utf8'));
  await fs.rm(wav16, { force: true });
  return json.transcription
    .map((seg) => ({
      text: seg.text.trim(),
      start: seg.offsets.from / 1000,
      end: seg.offsets.to / 1000,
    }))
    .filter((w) => w.text && !/^\[.*\]$/.test(w.text));
}
