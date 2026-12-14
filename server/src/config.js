import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const APP_ROOT = path.resolve(here, '..', '..');
export const PROJECTS_DIR = path.join(APP_ROOT, 'projects');
export const MODELS_DIR = path.join(APP_ROOT, 'models');
export const WHISPER_MODEL = process.env.WHISPER_MODEL || path.join(MODELS_DIR, 'ggml-small.bin');
export const WHISPER_BIN = process.env.WHISPER_BIN || 'whisper-cli';
export const FFMPEG = process.env.FFMPEG || 'ffmpeg';
export const FFPROBE = process.env.FFPROBE || 'ffprobe';
export const PORT = Number(process.env.PORT || 5757);

export const ASPECTS = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
};

export const FPS = 30;
