import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { PROJECTS_DIR } from './config.js';
import { SUBTITLE_DEFAULTS } from './presets.js';

const SAFE_ID = /^[a-z0-9-]+$/;

export function projectDir(id) {
  if (!SAFE_ID.test(id)) throw httpError(400, 'ID proyek tidak valid');
  return path.join(PROJECTS_DIR, id);
}

export function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function slugify(text) {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 40) || 'proyek'
  );
}

/** 'kalimat' atau angka 1–4 (bawaan 3). */
// Subtitle selalu per kalimat (pilihan jumlah kata sudah dihapus).
export function normalizeSubtitleWords() {
  return 'kalimat';
}

export async function createProject(input) {
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
  const id = `${stamp}-${slugify(input.title || 'proyek')}`;
  const dir = projectDir(id);
  await fs.mkdir(path.join(dir, 'audio'), { recursive: true });
  await fs.mkdir(path.join(dir, 'images'), { recursive: true });
  await fs.mkdir(path.join(dir, 'output'), { recursive: true });
  const project = {
    id,
    title: input.title || 'Tanpa judul',
    idea: input.idea || '',
    aspect: input.aspect || '16:9',
    language: input.language || 'id',
    style: input.style || 'kartun-hangat',
    narration: input.narration || 'santai',
    durationSec: Number(input.durationSec || 60),
    sceneSec: Number(input.sceneSec || 3),
    subtitleWords: normalizeSubtitleWords(input.subtitleWords),
    musicVolume: Number(input.musicVolume ?? 0.15),
    subtitleStyle: input.subtitleStyle || SUBTITLE_DEFAULTS.subtitleStyle,
    subtitleFont: input.subtitleFont || SUBTITLE_DEFAULTS.subtitleFont,
    subtitlePosition: input.subtitlePosition || SUBTITLE_DEFAULTS.subtitlePosition,
    subtitleSize: input.subtitleSize || SUBTITLE_DEFAULTS.subtitleSize,
    subtitleUppercase: input.subtitleUppercase ?? SUBTITLE_DEFAULTS.subtitleUppercase,
    script: '',
    voiceName: String(input.voiceName || '').trim(),
    // Kosong = ditulis AI Studio bersama naskah; diisi = dipakai apa adanya.
    voiceStyle: String(input.voiceStyle || '').trim(),
    character: '',
    stages: {},
    createdAt: new Date().toISOString(),
  };
  await saveProject(project);
  return project;
}

export async function loadProject(id) {
  const file = path.join(projectDir(id), 'project.json');
  if (!existsSync(file)) throw httpError(404, 'Proyek tidak ditemukan');
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

export async function saveProject(project) {
  project.updatedAt = new Date().toISOString();
  const file = path.join(projectDir(project.id), 'project.json');
  await fs.writeFile(file, JSON.stringify(project, null, 2));
  return project;
}

export async function updateProject(id, patch) {
  const project = await loadProject(id);
  const allowed = [
    'title', 'idea', 'aspect', 'language', 'style', 'narration', 'durationSec', 'sceneSec',
    'subtitleWords', 'musicVolume', 'script', 'voiceStyle', 'character', 'voiceName', 'flowUrl',
    'subtitleStyle', 'subtitleFont', 'subtitlePosition', 'subtitleSize', 'subtitleUppercase',
  ];
  for (const key of allowed) if (key in patch) project[key] = patch[key];
  if ('subtitleWords' in patch) project.subtitleWords = normalizeSubtitleWords(patch.subtitleWords);
  return saveProject(project);
}

export async function listProjects() {
  if (!existsSync(PROJECTS_DIR)) return [];
  const ids = await fs.readdir(PROJECTS_DIR);
  const out = [];
  for (const id of ids) {
    if (!SAFE_ID.test(id)) continue;
    try {
      const p = await loadProject(id);
      out.push({ id: p.id, title: p.title, createdAt: p.createdAt, stages: p.stages });
    } catch {
      /* lewati folder rusak */
    }
  }
  return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/**
 * Hapus proyek dengan memindahkannya ke Trash Mac (masih bisa dikembalikan).
 * Bila Trash tidak bisa dipakai, folder dipindah ke projects/.terhapus/.
 */
export async function deleteProject(id) {
  const project = await loadProject(id);
  const src = projectDir(id);
  const label = `${slugify(project.title)}-${id.slice(0, 12)}`;
  const trash = path.join(os.homedir(), '.Trash');
  const candidates = [path.join(trash, `Video Maker - ${label}`), path.join(PROJECTS_DIR, '.terhapus', label)];
  for (const target of candidates) {
    try {
      let dest = target;
      if (existsSync(dest)) dest = `${target}-${Date.now()}`;
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.rename(src, dest);
      return { title: project.title, location: dest.startsWith(trash) ? 'trash' : 'folder', path: dest };
    } catch {
      /* coba tujuan berikutnya */
    }
  }
  throw httpError(500, 'Proyek tidak bisa dipindahkan ke Trash');
}

export async function readJson(id, name, fallback) {
  const file = path.join(projectDir(id), name);
  if (!existsSync(file)) return fallback;
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

export async function writeJson(id, name, data) {
  await fs.writeFile(path.join(projectDir(id), name), JSON.stringify(data, null, 2));
}

export async function setStage(id, stage, info) {
  const project = await loadProject(id);
  project.stages[stage] = { ...info, at: new Date().toISOString() };
  return saveProject(project);
}
