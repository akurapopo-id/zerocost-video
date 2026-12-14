// Membantu suara panjang: naskah dipecah per bagian, lalu WAV tiap bagian digabung.

/**
 * Pecah naskah menjadi bagian berisi maksimal maxWords kata, hanya di akhir kalimat.
 * Kalimat yang lebih panjang dari maxWords tetap utuh dalam satu bagian.
 */
export function splitScript(text, maxWords = 250) {
  const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]+["')\]]*\s*|[^.!?…]+$/g) || [text];
  const parts = [];
  let cur = [];
  let count = 0;
  for (const s of sentences) {
    const n = s.trim().split(/\s+/).filter(Boolean).length;
    if (count && count + n > maxWords) {
      parts.push(cur.join('').trim());
      cur = [];
      count = 0;
    }
    cur.push(s);
    count += n;
  }
  if (cur.length) parts.push(cur.join('').trim());
  return parts.filter(Boolean);
}

/** Baca WAV PCM: kembalikan { sampleRate, channels, bits, data: Uint8Array }. */
export function parseWav(buffer) {
  const v = new DataView(buffer);
  const tag = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Bukan berkas WAV');
  let off = 12;
  let fmt = null;
  while (off + 8 <= buffer.byteLength) {
    const id = tag(off);
    const size = v.getUint32(off + 4, true);
    if (id === 'fmt ') {
      fmt = { channels: v.getUint16(off + 10, true), sampleRate: v.getUint32(off + 12, true), bits: v.getUint16(off + 22, true) };
    } else if (id === 'data') {
      if (!fmt) throw new Error('WAV tanpa format');
      const len = Math.min(size, buffer.byteLength - off - 8);
      return { ...fmt, data: new Uint8Array(buffer, off + 8, len) };
    }
    off += 8 + size + (size % 2);
  }
  throw new Error('WAV tanpa data audio');
}

/** Gabungkan beberapa WAV (format sama) dengan jeda hening di antaranya. */
export function concatWavs(buffers, gapSeconds = 0.35) {
  const parts = buffers.map(parseWav);
  const { sampleRate, channels, bits } = parts[0];
  for (const p of parts) {
    if (p.sampleRate !== sampleRate || p.channels !== channels || p.bits !== bits) {
      throw new Error('Format suara antarbagian berbeda');
    }
  }
  const blockAlign = channels * (bits / 8);
  const gap = Math.round(gapSeconds * sampleRate) * blockAlign;
  const dataLen = parts.reduce((s, p) => s + p.data.length, 0) + gap * (parts.length - 1);
  const out = new Uint8Array(44 + dataLen);
  const v = new DataView(out.buffer);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + dataLen, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * blockAlign, true);
  v.setUint16(32, blockAlign, true);
  v.setUint16(34, bits, true);
  str(36, 'data');
  v.setUint32(40, dataLen, true);
  let off = 44;
  parts.forEach((p, i) => {
    out.set(p.data, off);
    off += p.data.length;
    if (i < parts.length - 1) off += gap; // hening (sudah nol)
  });
  return new Blob([out], { type: 'audio/wav' });
}
