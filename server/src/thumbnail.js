// Thumbnail: gambar latar dari Flow + teks yang digambar aplikasi (ejaan selalu benar).

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

export const THUMB_STYLES = {
  kuning: { name: 'Kuning Tebal', hint: 'Kuning, garis tepi hitam tebal' },
  'putih-merah': { name: 'Putih + Merah', hint: 'Kata kunci berwarna merah' },
  label: { name: 'Label Kotak', hint: 'Teks di atas kotak warna miring' },
  bersih: { name: 'Bersih', hint: 'Putih tebal, bayangan lembut' },
};

export const THUMB_SIZES = { sedang: 0.75, besar: 1, raksasa: 1.25 };

export const THUMB_DIMENSIONS = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
};

export function defaultPosition(aspect) {
  return aspect === '16:9' ? 'kiri' : 'atas';
}

/** Ruang kosong yang diminta di prompt gambar, sesuai posisi teks. */
export function emptySpaceHint(position) {
  return {
    kiri: 'main subject placed on the right side of the frame, leave the left side as calm empty background for text',
    kanan: 'main subject placed on the left side of the frame, leave the right side as calm empty background for text',
    atas: 'main subject in the lower part of the frame, leave the top part as calm empty background for text',
    bawah: 'main subject in the upper part of the frame, leave the bottom part as calm empty background for text',
  }[position] || '';
}

const RED = '#E63946';
const YELLOW = '#FFD400';
const FONT = 'Montserrat';

/** "RAJA [PEMAKAN] MANUSIA" → [{text, key}] ; kata dalam [ ] adalah kata kunci. */
function tokens(text, uppercase = true) {
  const out = [];
  const re = /\[([^\]]+)\]|(\S+)/g;
  let m;
  while ((m = re.exec(text))) {
    const key = Boolean(m[1]);
    for (const w of (m[1] || m[2]).split(/\s+/).filter(Boolean)) {
      out.push({ text: uppercase ? w.toUpperCase() : w, key });
    }
  }
  return out;
}

function wrap(ctx, words, maxWidth) {
  const space = ctx.measureText(' ').width;
  const lines = [];
  let line = { items: [], width: 0 };
  for (const w of words) {
    const width = ctx.measureText(w.text).width;
    const next = line.items.length ? line.width + space + width : width;
    if (next > maxWidth && line.items.length) {
      lines.push(line);
      line = { items: [], width: 0 };
    }
    line.width = line.items.length ? line.width + space + width : width;
    line.items.push({ ...w, width });
  }
  if (line.items.length) lines.push(line);
  return { lines, space };
}

/** Area teks (x, y, lebar, tinggi) dan perataan untuk tiap posisi. */
function textBox(W, H, position) {
  const m = Math.round(Math.min(W, H) * 0.06);
  switch (position) {
    case 'kanan':
      return { x: W * 0.42, y: m, w: W * 0.58 - m, h: H - m * 2, align: 'right', vAlign: 'middle' };
    case 'atas':
      return { x: m, y: m, w: W - m * 2, h: H * 0.42, align: 'center', vAlign: 'top' };
    case 'bawah':
      return { x: m, y: H * 0.58 - m, w: W - m * 2, h: H * 0.42, align: 'center', vAlign: 'bottom' };
    case 'kiri':
    default:
      return { x: m, y: m, w: W * 0.58 - m, h: H - m * 2, align: 'left', vAlign: 'middle' };
  }
}

function drawCover(ctx, img, W, H) {
  const scale = Math.max(W / img.width, H / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
}

/** Gelapkan sisi teks sedikit agar teks selalu terbaca. */
function shade(ctx, W, H, position) {
  const grads = {
    kiri: [0, 0, W * 0.7, 0],
    kanan: [W, 0, W * 0.3, 0],
    atas: [0, 0, 0, H * 0.55],
    bawah: [0, H, 0, H * 0.45],
  };
  const g = ctx.createLinearGradient(...(grads[position] || grads.kiri));
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/**
 * Gambar thumbnail. Mengembalikan kanvas.
 * opts: { text, style, position, size, aspect }
 */
export async function drawThumbnail(bgFile, opts) {
  const { width: W, height: H } = THUMB_DIMENSIONS[opts.aspect] || THUMB_DIMENSIONS['16:9'];
  const style = THUMB_STYLES[opts.style] ? opts.style : 'kuning';
  const position = opts.position || defaultPosition(opts.aspect);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  if (bgFile && existsSync(bgFile)) drawCover(ctx, await loadImage(bgFile), W, H);
  else {
    ctx.fillStyle = '#1b2220';
    ctx.fillRect(0, 0, W, H);
  }
  shade(ctx, W, H, position);

  const words = tokens(String(opts.text || '').trim() || 'JUDUL VIDEO', true);
  const box = textBox(W, H, position);
  const weight = style === 'bersih' ? 800 : 900;
  const maxLines = 3;

  // Cari ukuran huruf terbesar yang muat (maks. 3 baris), lalu kalikan faktor ukuran.
  let fs = Math.round(Math.min(W, H) * 0.2);
  let layout;
  for (; fs > 20; fs -= 2) {
    ctx.font = `${weight} ${fs}px "${FONT}"`;
    layout = wrap(ctx, words, box.w);
    const tooWide = layout.lines.some((l) => l.width > box.w);
    if (!tooWide && layout.lines.length <= maxLines && layout.lines.length * fs * 1.08 <= box.h) break;
  }
  fs = Math.max(20, Math.round(fs * (THUMB_SIZES[opts.size] || 1)));
  ctx.font = `${weight} ${fs}px "${FONT}"`;
  layout = wrap(ctx, words, box.w * (THUMB_SIZES[opts.size] > 1 ? 1.15 : 1));

  const lineH = fs * (style === 'label' ? 1.28 : 1.08);
  const blockH = layout.lines.length * lineH;
  let y0 = box.y;
  if (box.vAlign === 'middle') y0 = box.y + (box.h - blockH) / 2;
  if (box.vAlign === 'bottom') y0 = box.y + box.h - blockH;

  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  layout.lines.forEach((line, li) => {
    const y = y0 + lineH * li + lineH / 2;
    let x = box.x;
    if (box.align === 'center') x = box.x + (box.w - line.width) / 2;
    if (box.align === 'right') x = box.x + box.w - line.width;

    ctx.save();
    if (style === 'label') {
      // Seluruh baris (kotak + teks) dimiringkan sedikit di sekitar titik tengahnya.
      const cx = x + line.width / 2;
      ctx.translate(cx, y);
      ctx.rotate((-2.5 * Math.PI) / 180);
      ctx.translate(-cx, -y);
      const padX = fs * 0.25;
      const padY = fs * 0.1;
      ctx.fillStyle = li % 2 === 0 ? RED : '#111111';
      ctx.fillRect(x - padX, y - fs / 2 - padY, line.width + padX * 2, fs + padY * 2);
    }

    for (const item of line.items) {
      ctx.save();
      if (style === 'bersih') {
        ctx.shadowColor = 'rgba(0,0,0,0.75)';
        ctx.shadowBlur = fs * 0.18;
        ctx.shadowOffsetY = fs * 0.05;
      } else if (style !== 'label') {
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = fs * (style === 'kuning' ? 0.16 : 0.12);
        ctx.strokeText(item.text, x, y);
      }
      let fill = '#ffffff';
      if (style === 'kuning') fill = item.key ? '#ffffff' : YELLOW;
      if (style === 'putih-merah') fill = item.key ? RED : '#ffffff';
      ctx.fillStyle = fill;
      ctx.fillText(item.text, x, y);
      ctx.restore();
      x += item.width + layout.space;
    }
    ctx.restore();
  });
  return canvas;
}

/** Simpan thumbnail final: PNG bila < 2 MB, selain itu JPEG (syarat YouTube maks. 2 MB). */
export async function saveThumbnail(canvas, outDir) {
  await fs.mkdir(outDir, { recursive: true });
  for (const f of ['thumbnail.png', 'thumbnail.jpg']) await fs.rm(path.join(outDir, f), { force: true });
  const png = canvas.toBuffer('image/png');
  if (png.length < 2 * 1024 * 1024) {
    await fs.writeFile(path.join(outDir, 'thumbnail.png'), png);
    return { file: 'thumbnail.png', bytes: png.length };
  }
  for (const q of [92, 85, 75]) {
    const jpg = canvas.toBuffer('image/jpeg', q);
    if (jpg.length < 2 * 1024 * 1024 || q === 75) {
      await fs.writeFile(path.join(outDir, 'thumbnail.jpg'), jpg);
      return { file: 'thumbnail.jpg', bytes: jpg.length };
    }
  }
}

export function findThumbBackground(dir, index) {
  for (const ext of ['.png', '.jpg', '.jpeg', '.webp']) {
    const f = path.join(dir, 'thumbs', `bg_${index}${ext}`);
    if (existsSync(f)) return f;
  }
  return null;
}
