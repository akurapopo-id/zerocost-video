// Memecah transkrip per kata menjadi scene (untuk gambar) dan potongan subtitle.

const SENTENCE_END = /[.!?…]["')\]]?$/;
const CLAUSE_END = /[,;:]["')\]]?$/;

export const SCENE_MIN_SEC = 1.5;
export const SCENE_LEAD_SEC = 0.2;

/**
 * Satu kalimat = satu scene, agar gambar berganti tepat saat kalimat baru diucapkan.
 * - Kalimat lebih panjang dari maxSec (maks(6, 1,6 x targetSec)) dibelah, diutamakan di koma.
 * - Bagian lebih pendek dari SCENE_MIN_SEC digabung dengan bagian sesudahnya (yang terakhir: sebelumnya).
 * - Gambar berganti SCENE_LEAD_SEC sebelum kata pertama diucapkan (bila ada jeda), tanpa memotong kata sebelumnya.
 * Scene saling menyambung tanpa celah.
 */
export function buildScenes(words, audioDuration, targetSec = 3) {
  if (!words.length) return [];
  const maxSec = Math.max(6, targetSec * 1.6);
  const dur = (ws) => ws.at(-1).end - ws[0].start;

  // 1. Kelompokkan per kalimat.
  const sentences = [];
  let cur = [];
  for (const w of words) {
    cur.push(w);
    if (SENTENCE_END.test(w.text)) {
      sentences.push(cur);
      cur = [];
    }
  }
  if (cur.length) sentences.push(cur);

  // 2. Belah kalimat yang terlalu panjang.
  let pieces = [];
  for (const sen of sentences) {
    const k = Math.ceil(dur(sen) / maxSec);
    pieces.push(...(k > 1 ? splitBalanced(sen, Math.min(k, sen.length)) : [sen]));
  }

  // 3. Gabungkan bagian yang terlalu pendek.
  const merged = [];
  let carry = [];
  for (const p of pieces) {
    const ws = [...carry, ...p];
    if (dur(ws) < SCENE_MIN_SEC) carry = ws;
    else {
      merged.push(ws);
      carry = [];
    }
  }
  if (carry.length) {
    if (merged.length) merged[merged.length - 1].push(...carry);
    else merged.push(carry);
  }

  // 4. Waktu scene: berganti sedikit sebelum kata pertama scene berikutnya.
  return merged.map((ws, i) => {
    const prev = merged[i - 1];
    const start = i === 0 ? 0 : Math.max(prev.at(-1).end, ws[0].start - SCENE_LEAD_SEC);
    const next = merged[i + 1];
    const end = next ? Math.max(ws.at(-1).end, next[0].start - SCENE_LEAD_SEC) : audioDuration;
    return {
      index: i + 1,
      start: round(start),
      end: round(end),
      narration: ws.map((w) => w.text).join(' '),
      prompt: '',
      image: null,
    };
  });
}

export const SENTENCE_MAX_WORDS = 12;

/**
 * Belah daftar kata menjadi k bagian yang kira-kira sama panjang.
 * Titik potong digeser ke koma terdekat bila koma itu tidak terlalu jauh dari titik ideal.
 */
export function splitBalanced(list, k) {
  if (k <= 1 || list.length < 2) return [list];
  const parts = [];
  let start = 0;
  for (let p = 1; p < k; p++) {
    const ideal = Math.round((list.length * p) / k);
    let cut = ideal;
    const slack = Math.max(1, Math.floor(list.length / k / 3));
    for (let d = 0; d <= slack; d++) {
      if (ideal - d > start && CLAUSE_END.test(list[ideal - d - 1]?.text || '')) { cut = ideal - d; break; }
      if (ideal + d < list.length && CLAUSE_END.test(list[ideal + d - 1]?.text || '')) { cut = ideal + d; break; }
    }
    cut = Math.max(start + 1, Math.min(cut, list.length - (k - p)));
    parts.push(list.slice(start, cut));
    start = cut;
  }
  parts.push(list.slice(start));
  return parts.filter((p) => p.length);
}

/**
 * Potongan subtitle.
 * - mode angka (1–4): maksimal sekian kata, tidak melewati akhir kalimat atau koma.
 * - mode 'kalimat': satu kalimat utuh; kalimat lebih dari SENTENCE_MAX_WORDS kata
 *   dipotong di koma terdekat (atau di batas kata bila tidak ada koma).
 * Batas 2 baris di layar ditegakkan lagi saat render (fitChunksToLines di subtitles.js).
 */
export function buildSubtitleChunks(words, mode = 3) {
  const chunks = [];
  let cur = [];
  const emit = (list) => {
    if (!list.length) return;
    chunks.push({
      text: list.map((w) => w.text).join(' '),
      start: round(list[0].start),
      end: round(list.at(-1).end),
      words: list.map((w) => ({ text: w.text, start: w.start, end: w.end })),
    });
  };
  const flush = () => {
    emit(cur);
    cur = [];
  };

  if (mode === 'kalimat') {
    // Kumpulkan per kalimat, lalu belah kalimat yang terlalu panjang menjadi bagian yang seimbang.
    const sentences = [];
    for (const w of words) {
      cur.push(w);
      if (SENTENCE_END.test(w.text)) {
        sentences.push(cur);
        cur = [];
      }
    }
    if (cur.length) sentences.push(cur);
    cur = [];
    for (const s of sentences) {
      const k = Math.ceil(s.length / SENTENCE_MAX_WORDS);
      for (const part of splitBalanced(s, k)) emit(part);
    }
  } else {
    const n = Math.max(1, Number(mode) || 3);
    for (const w of words) {
      cur.push(w);
      if (cur.length >= n || SENTENCE_END.test(w.text) || CLAUSE_END.test(w.text)) flush();
    }
    flush();
  }
  // Biarkan subtitle tampil sampai subtitle berikutnya mulai (maks. +0,6 dtk), agar tidak berkedip.
  for (let i = 0; i < chunks.length; i++) {
    const next = chunks[i + 1];
    const limit = chunks[i].end + 0.6;
    chunks[i].end = round(next ? Math.min(next.start, limit) : limit);
  }
  return chunks;
}

/**
 * Selaraskan kata hasil Whisper ke kata naskah asli.
 * Teks subtitle diambil dari naskah (ejaan benar), waktunya dari Whisper.
 * Kata naskah yang tidak cocok diberi waktu dengan interpolasi di antara kata yang cocok.
 */
export function alignScript(heard, script) {
  const scriptWords = script.split(/\s+/).filter(Boolean);
  if (!heard.length || !scriptWords.length) return heard;
  const norm = (w) => w.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
  const a = scriptWords.map(norm);
  const b = heard.map((w) => norm(w.text));
  const n = a.length;
  const m = b.length;
  // Penyelarasan edit-distance; cocok = kata sama atau mirip.
  const cost = (i, j) => (a[i] === b[j] ? 0 : similar(a[i], b[j]) ? 0.5 : 1);
  const dp = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
  for (let i = 1; i <= n; i++) dp[i][0] = i;
  for (let j = 1; j <= m; j++) dp[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      dp[i][j] = Math.min(dp[i - 1][j - 1] + cost(i - 1, j - 1), dp[i - 1][j] + 1, dp[i][j - 1] + 1);
    }
  }
  const match = new Array(n).fill(-1);
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    if (dp[i][j] === dp[i - 1][j - 1] + cost(i - 1, j - 1)) {
      if (cost(i - 1, j - 1) < 1) match[i - 1] = j - 1;
      i--; j--;
    } else if (dp[i][j] === dp[i - 1][j] + 1) i--;
    else j--;
  }
  const matchedCount = match.filter((x) => x >= 0).length;
  // Kalau naskah dan suara jauh berbeda (misal suara diganti), pakai hasil Whisper apa adanya.
  if (matchedCount < Math.min(n, m) * 0.4) return heard;

  const out = scriptWords.map((text, k) => ({ text, start: null, end: null }));
  match.forEach((jj, k) => {
    if (jj >= 0) Object.assign(out[k], { start: heard[jj].start, end: heard[jj].end });
  });
  // Interpolasi kata yang tidak cocok.
  const total = heard.at(-1).end;
  let k = 0;
  while (k < n) {
    if (out[k].start !== null) { k++; continue; }
    let e = k;
    while (e < n && out[e].start === null) e++;
    const from = k > 0 ? out[k - 1].end : heard[0].start;
    const to = e < n ? out[e].start : total;
    const step = Math.max(0, to - from) / (e - k);
    for (let x = k; x < e; x++) {
      out[x].start = round(from + step * (x - k));
      out[x].end = round(from + step * (x - k + 1));
    }
    k = e;
  }
  return out;
}

function similar(x, y) {
  if (!x || !y) return false;
  if (x.length > 3 && y.length > 3 && (x.startsWith(y.slice(0, 4)) || y.startsWith(x.slice(0, 4)))) return true;
  return levenshtein(x, y) <= Math.max(1, Math.floor(Math.max(x.length, y.length) / 4));
}

function levenshtein(x, y) {
  const row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= y.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (x[i - 1] === y[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[y.length];
}

export function toSrt(chunks) {
  return chunks
    .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`)
    .join('\n');
}

function srtTime(sec) {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${pad(h)}:${pad(m)}:${pad(s)},${String(r).padStart(3, '0')}`;
}

const pad = (n) => String(n).padStart(2, '0');
const round = (n) => Math.round(n * 1000) / 1000;
