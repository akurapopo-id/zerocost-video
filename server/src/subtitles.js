import fs from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { SUBTITLE_FONTS, SUBTITLE_DEFAULTS } from './presets.js';
import { splitBalanced } from './scenes.js';

// ffmpeg di Mac ini tidak punya modul teks (libass/drawtext),
// jadi setiap subtitle digambar sebagai PNG transparan lalu ditumpuk saat render.
// Gaya animasi (Sorot Kata, Muncul Pop) dibuat dari beberapa PNG yang tampil bergantian.

const SIZE_FACTOR = { kecil: 0.05, sedang: 0.065, besar: 0.08 };
const HIGHLIGHT = '#FFD400';
const POP_FRAMES = [
  { scale: 0.72, dur: 0.05 },
  { scale: 0.9, dur: 0.05 },
  { scale: 1.08, dur: 0.06 },
];

/** Gabungkan pengaturan proyek dengan bawaan. */
export function subtitleOptions(project = {}) {
  const o = { ...SUBTITLE_DEFAULTS };
  for (const k of Object.keys(SUBTITLE_DEFAULTS)) if (project[k] !== undefined && project[k] !== null) o[k] = project[k];
  o.subtitleUppercase = o.subtitleUppercase === true || o.subtitleUppercase === 'true';
  return o;
}

function look(style, fontSize, fontKey) {
  const family = (SUBTITLE_FONTS[fontKey] || SUBTITLE_FONTS.montserrat).family;
  const base = {
    font: `800 ${fontSize}px "${family}"`,
    fill: '#ffffff',
    stroke: 'rgba(0,0,0,0.92)',
    strokeWidth: Math.max(4, fontSize * 0.16),
    box: null,
    shadow: null,
  };
  switch (style) {
    case 'kotak':
      return { ...base, stroke: null, box: 'rgba(0,0,0,0.62)' };
    case 'kuning':
      return { ...base, font: `900 ${fontSize}px "${family}"`, fill: HIGHLIGHT, strokeWidth: Math.max(5, fontSize * 0.22) };
    case 'minimalis':
      return {
        ...base,
        font: `500 ${Math.round(fontSize * 0.82)}px "${family}"`,
        stroke: null,
        shadow: { color: 'rgba(0,0,0,0.85)', blur: fontSize * 0.25 },
      };
    default:
      return base;
  }
}

/** Susun kata menjadi baris yang muat di maxWidth. */
function layout(ctx, words, maxWidth) {
  const space = ctx.measureText(' ').width;
  const lines = [];
  let line = { items: [], width: 0 };
  words.forEach((text, i) => {
    const w = ctx.measureText(text).width;
    const next = line.items.length ? line.width + space + w : w;
    if (next > maxWidth && line.items.length) {
      lines.push(line);
      line = { items: [], width: 0 };
    }
    line.width = line.items.length ? line.width + space + w : w;
    line.items.push({ text, index: i, width: w });
  });
  if (line.items.length) lines.push(line);
  return { lines, space };
}

/**
 * Gambar satu PNG subtitle.
 * highlight: nomor kata yang disorot (Sorot Kata), scale: skala teks (Muncul Pop).
 */
function drawPng({ words, width, height, lk, maxWidth, highlight = -1, scale = 1, fontSize }) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.font = lk.font;
  const { lines, space } = layout(ctx, words, maxWidth);
  const lineHeight = fontSize * 1.22;
  const blockH = lines.length * lineHeight;
  ctx.translate(width / 2, height / 2);
  ctx.scale(scale, scale);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';

  lines.forEach((line, li) => {
    const y = -blockH / 2 + lineHeight * li + lineHeight / 2;
    let x = -line.width / 2;
    if (lk.box) {
      const padX = fontSize * 0.35;
      const padY = fontSize * 0.12;
      ctx.fillStyle = lk.box;
      roundRect(ctx, x - padX, y - lineHeight / 2 + padY / 2, line.width + padX * 2, lineHeight - padY, fontSize * 0.22);
      ctx.fill();
    }
    for (const item of line.items) {
      if (lk.shadow) {
        ctx.shadowColor = lk.shadow.color;
        ctx.shadowBlur = lk.shadow.blur;
      }
      if (lk.stroke) {
        ctx.strokeStyle = lk.stroke;
        ctx.lineWidth = lk.strokeWidth;
        ctx.strokeText(item.text, x, y);
      }
      ctx.fillStyle = item.index === highlight ? HIGHLIGHT : lk.fill;
      ctx.fillText(item.text, x, y);
      ctx.shadowBlur = 0;
      x += item.width + space;
    }
  });
  return { buffer: canvas.toBuffer('image/png'), lines: lines.length };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function prepare(text, W, H, opts) {
  const fontSize = Math.round(Math.min(W, H) * (SIZE_FACTOR[opts.subtitleSize] || SIZE_FACTOR.sedang));
  const minimal = opts.subtitleStyle === 'minimalis';
  const upper = opts.subtitleUppercase && !minimal;
  const words = (upper ? text.toUpperCase() : text).split(/\s+/).filter(Boolean);
  const lk = look(opts.subtitleStyle, fontSize, opts.subtitleFont);
  const maxWidth = W * 0.86;
  // Hitung tinggi kanvas dari jumlah baris (ditambah ruang untuk efek membesar).
  const probe = createCanvas(10, 10).getContext('2d');
  probe.font = lk.font;
  const { lines } = layout(probe, words, maxWidth);
  const height = Math.ceil(lines.length * fontSize * 1.22 * 1.15 + fontSize * 0.8);
  return { fontSize, words, lk, maxWidth, height };
}

function lineCount(text, W, H, opts) {
  const p = prepare(text, W, H, opts);
  const probe = createCanvas(10, 10).getContext('2d');
  probe.font = p.lk.font;
  return layout(probe, p.words, p.maxWidth).lines.length;
}

/**
 * Pastikan setiap subtitle maksimal maxLines baris di layar.
 * Potongan yang terlalu panjang dibelah di koma dekat tengah (atau tepat di tengah), berulang.
 */
export function fitChunksToLines(chunks, W, H, opts, maxLines = 2) {
  const out = [];
  const fits = (list) => lineCount(list.map((w) => w.text).join(' '), W, H, opts) <= maxLines;
  for (const c of chunks) {
    const ws = c.words || [];
    if (ws.length < 2 || fits(ws)) {
      out.push(c);
      continue;
    }
    // Cari jumlah bagian terkecil yang semuanya muat, lalu belah secara seimbang.
    let parts = [ws];
    for (let k = 2; k <= ws.length; k++) {
      parts = splitBalanced(ws, k);
      if (parts.every(fits)) break;
    }
    parts.forEach((list, i) => {
      out.push({
        text: list.map((w) => w.text).join(' '),
        start: list[0].start,
        end: i < parts.length - 1 ? parts[i + 1][0].start : c.end,
        words: list,
      });
    });
  }
  return out;
}

export function subtitleY(H, height, opts, aspect) {
  if (opts.subtitlePosition === 'atas') return Math.round(H * 0.08);
  if (opts.subtitlePosition === 'tengah') return Math.round((H - height) / 2);
  const margin = H * (aspect === '9:16' ? 0.22 : 0.08);
  return Math.round(H - margin - height);
}

/**
 * Buat semua PNG untuk satu potongan subtitle.
 * Mengembalikan { height, frames: [{ file, start, end }] } dengan waktu absolut (detik).
 */
export async function renderChunk(chunk, outDir, idx, W, H, opts) {
  const p = prepare(chunk.text, W, H, opts);
  const base = { words: p.words, width: W, height: p.height, lk: p.lk, maxWidth: p.maxWidth, fontSize: p.fontSize };
  const frames = [];
  const write = async (name, drawOpts, start, end) => {
    if (end - start <= 0.001) return;
    const file = path.join(outDir, `sub_${idx}_${name}.png`);
    await fs.writeFile(file, drawPng({ ...base, ...drawOpts }).buffer);
    frames.push({ file, start, end });
  };

  if (opts.subtitleStyle === 'sorot' && chunk.words?.length === p.words.length) {
    for (let i = 0; i < p.words.length; i++) {
      const start = i === 0 ? chunk.start : chunk.words[i].start;
      const end = i === p.words.length - 1 ? chunk.end : chunk.words[i + 1].start;
      await write(`w${i}`, { highlight: i }, start, Math.max(start, end));
    }
  } else if (opts.subtitleStyle === 'pop') {
    let t = chunk.start;
    for (let i = 0; i < POP_FRAMES.length && t < chunk.end; i++) {
      const end = Math.min(chunk.end, t + POP_FRAMES[i].dur);
      await write(`p${i}`, { scale: POP_FRAMES[i].scale }, t, end);
      t = end;
    }
    await write('final', {}, t, chunk.end);
  } else {
    await write('s', {}, chunk.start, chunk.end);
  }
  return { height: p.height, frames };
}

/** PNG pratinjau seukuran bingkai (transparan) untuk panel ekstensi. */
export async function renderPreview({ text, aspect = '16:9', ...rest }) {
  const opts = subtitleOptions(rest);
  const W = aspect === '9:16' ? 360 : aspect === '1:1' ? 480 : 640;
  const H = aspect === '9:16' ? 640 : aspect === '1:1' ? 480 : 360;
  // Sama seperti saat render: maksimal 2 baris (tampilkan potongan pertama saja).
  let words = text.split(/\s+/).filter(Boolean);
  while (words.length > 1 && lineCount(words.join(' '), W, H, opts) > 2) words = words.slice(0, Math.ceil(words.length / 2));
  text = words.join(' ');
  const p = prepare(text, W, H, opts);
  const sub = drawPng({
    words: p.words, width: W, height: p.height, lk: p.lk, maxWidth: p.maxWidth, fontSize: p.fontSize,
    highlight: opts.subtitleStyle === 'sorot' ? 1 : -1,
  });
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const img = await loadImage(sub.buffer);
  ctx.drawImage(img, 0, subtitleY(H, p.height, opts, aspect));
  return canvas.toBuffer('image/png');
}
