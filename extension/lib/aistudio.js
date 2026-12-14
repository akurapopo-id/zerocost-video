// Otomasi Google AI Studio: chat (naskah & prompt) dan Generate Speech (suara).
// Fungsi yang dikirim ke halaman lewat run() harus berdiri sendiri (tanpa variabel dari luar).

import { getWorkerTab, navigate, run, waitFor, sleep } from './tabs.js';

const CHAT_URL = 'https://aistudio.google.com/prompts/new_chat';
const TTS_URL = 'https://aistudio.google.com/generate-speech';

/** Kirim satu perintah ke chat AI Studio dan kembalikan teks jawabannya. */
export async function chat(prompt, log = () => {}) {
  const tab = await getWorkerTab('aistudio', CHAT_URL);
  await navigate(tab.id, CHAT_URL);
  await waitFor(tab.id, () => Boolean(document.querySelector('textarea[aria-label="Enter a prompt"]')), [], {
    label: 'Kotak chat AI Studio', timeout: 40000,
  });
  await run(tab.id, (text) => {
    const ta = document.querySelector('textarea[aria-label="Enter a prompt"]');
    ta.focus();
    ta.value = text;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }, [prompt]);
  await sleep(800);
  const clicked = await run(tab.id, () => {
    const btn = [...document.querySelectorAll('button')].find((b) => /^Run/.test(b.innerText.trim()));
    if (!btn || btn.disabled) return false;
    btn.click();
    return true;
  });
  if (!clicked) throw new Error('Tombol Run di AI Studio tidak bisa ditekan');
  log('AI Studio sedang menulis…');

  let last = '';
  let stable = 0;
  const end = Date.now() + 240000;
  while (Date.now() < end) {
    await sleep(1500);
    const state = await run(tab.id, () => {
      const turns = [...document.querySelectorAll('ms-chat-turn')].filter(
        (t) => t.querySelector('[data-turn-role="Model"]') && !t.className.includes('thought-activity-host'),
      );
      const last = turns.at(-1);
      const text = last ? [...last.querySelectorAll('ms-text-chunk')].map((c) => c.innerText).join('\n').trim() : '';
      const busy = [...document.querySelectorAll('button')].some((b) => /^Stop/i.test(b.innerText.trim()));
      const err = document.querySelector('.mat-mdc-snack-bar-label, ms-callout.error, .error-message')?.innerText || '';
      return { text, busy, err };
    }).catch(() => null);
    if (!state) continue;
    if (state.err && !state.text) throw new Error(`AI Studio: ${state.err.trim().slice(0, 200)}`);
    if (state.text && !state.busy && state.text === last) {
      if (++stable >= 2) return state.text;
    } else {
      stable = 0;
    }
    last = state.text;
  }
  throw new Error('AI Studio tidak selesai menjawab dalam 4 menit');
}

/**
 * Buat suara di AI Studio Generate Speech.
 * Mengembalikan data URL WAV.
 */
export async function speech({ text, style, voice }, log = () => {}) {
  const tab = await getWorkerTab('aistudio', TTS_URL);
  await navigate(tab.id, TTS_URL);
  await waitFor(tab.id, () => {
    // "Create new dialog" berupa kartu (mat-card), bukan <button>.
    if (!document.querySelector('textarea[aria-label="Speech block text"]')) {
      const card =
        document.querySelector('.create-dialog-card') ||
        [...document.querySelectorAll('button, [role=button], mat-card')].find((x) => /Create new dialog/i.test(x.innerText));
      card?.click();
    }
    return Boolean(document.querySelector('textarea[aria-label="Speech block text"]'));
  }, [], { label: 'Editor Generate Speech', timeout: 40000, interval: 1500 });

  // Suara harus sama di setiap bagian. Bila tidak bisa dipastikan, berhenti (jangan diam-diam
  // memakai suara bawaan, karena itu yang membuat suara pria berganti menjadi wanita).
  if (voice) {
    let current = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      log(attempt === 1 ? `Memilih suara "${voice}"…` : `Memilih suara "${voice}" lagi (percobaan ${attempt})…`);
      const ok = await selectVoice(tab.id, voice);
      current = await currentVoice(tab.id);
      // Bila nama suara tidak terbaca, pakai hasil pemilihan saja.
      if (current ? sameVoice(current, voice) : ok) break;
      if (attempt === 3) {
        throw new Error(
          `Suara "${voice}" gagal dipilih${current ? ` (yang terpilih: "${current}")` : ''}. Proses dihentikan agar suara tidak berganti di tengah video.`,
        );
      }
      await sleep(1500);
    }
    lastUsedVoice = current || voice;
  } else {
    lastUsedVoice = await currentVoice(tab.id);
  }
  if (lastUsedVoice) log(`Suara dipakai: ${lastUsedVoice}`);

  if (style) {
    await run(tab.id, () => {
      const b = [...document.querySelectorAll('button')].find((x) => /^Style/.test(x.innerText.trim()));
      b?.click();
    });
    await waitFor(tab.id, () => Boolean(document.querySelector('textarea[aria-label="Describe the voice style"]')), [], {
      label: 'Kolom gaya suara', timeout: 8000,
    }).catch(() => log('Kolom gaya suara tidak muncul, dilewati.'));
    await run(tab.id, (s) => {
      const ta = document.querySelector('textarea[aria-label="Describe the voice style"]');
      if (!ta) return;
      ta.focus();
      ta.value = s;
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
    }, [style]);
    await sleep(600);
    await run(tab.id, () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      document.querySelector('.cdk-overlay-backdrop')?.click();
    });
    await sleep(400);
  }

  await run(tab.id, (t) => {
    const ta = document.querySelector('textarea[aria-label="Speech block text"]');
    ta.focus();
    ta.value = t;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }, [text]);
  await sleep(800);
  // AI Studio mengalirkan suara sebagai potongan-potongan Web Audio. Elemen <audio> baru terisi
  // setelah pemutaran selesai (dan pemutaran macet bila tab di belakang), jadi setiap potongan
  // ditangkap saat dijadwalkan untuk diputar, lalu disusun sendiri menjadi WAV.
  await run(tab.id, () => {
    window.__vmChunks = [];
    if (window.__vmHooked) return;
    window.__vmHooked = true;
    const orig = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      try {
        const b = this.buffer;
        if (b && window.__vmChunks) {
          window.__vmChunks.push({ when: Number(args[0]) || 0, seq: window.__vmChunks.length, sr: b.sampleRate, data: b.getChannelData(0).slice() });
        }
      } catch {
        /* abaikan */
      }
      return orig.apply(this, args);
    };
  });
  const clicked = await run(tab.id, () => {
    const btn = [...document.querySelectorAll('button')].find((b) => /^Run/.test(b.innerText.trim()));
    if (!btn || btn.disabled) return false;
    btn.click();
    return true;
  });
  if (!clicked) throw new Error('Tombol Run di Generate Speech tidak bisa ditekan');
  log('AI Studio sedang membuat suara…');

  // Perkiraan durasi minimal: ±2,5 kata per detik, dengan kelonggaran.
  const words = text.split(/\s+/).filter(Boolean).length;
  const minSeconds = Math.max(1, (words / 2.5) * 0.4);
  let lastSamples = -1;
  let stable = 0;
  let lastReport = 0;
  const end = Date.now() + 420000;
  while (Date.now() < end) {
    await sleep(2000);
    const state = await run(tab.id, () => {
      const chunks = window.__vmChunks || [];
      const samples = chunks.reduce((s, c) => s + c.data.length, 0);
      const sr = chunks[0]?.sr || 24000;
      const busy = [...document.querySelectorAll('button')].some((b) => /progress_activity|^Stop/i.test(b.innerText.trim()));
      const err = document.querySelector('.mat-mdc-snack-bar-label')?.innerText || '';
      return { samples, seconds: samples / sr, busy, err };
    }).catch(() => null);
    if (!state) continue;
    if (state.err && !state.samples) throw new Error(`AI Studio: ${state.err.trim().slice(0, 200)}`);
    if (state.seconds - lastReport >= 10) {
      lastReport = state.seconds;
      log(`…${state.seconds.toFixed(0)} detik suara diterima`);
    }
    if (!state.busy && state.samples > 0 && state.samples === lastSamples) {
      if (++stable >= 2) {
        if (state.seconds < minSeconds) {
          throw new Error(`Suara terlalu pendek (${state.seconds.toFixed(1)} dtk). AI Studio mungkin menolak atau kuota habis.`);
        }
        log(`Suara jadi: ${state.seconds.toFixed(1)} detik.`);
        return run(tab.id, buildWavDataUrl);
      }
    } else {
      stable = 0;
    }
    lastSamples = state.samples;
  }
  throw new Error('Suara tidak selesai dibuat dalam 7 menit');
}

/** Dijalankan di halaman: gabungkan potongan audio menjadi WAV 16-bit mono, kembalikan data URL. */
async function buildWavDataUrl() {
  const chunks = [...(window.__vmChunks || [])].sort((a, b) => a.when - b.when || a.seq - b.seq);
  const sr = chunks[0].sr;
  const total = chunks.reduce((s, c) => s + c.data.length, 0);
  const buf = new ArrayBuffer(44 + total * 2);
  const v = new DataView(buf);
  const str = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + total * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, total * 2, true);
  let off = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.data.length; i++) {
      const x = Math.max(-1, Math.min(1, c.data[i]));
      v.setInt16(off, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      off += 2;
    }
  }
  const blob = new Blob([buf], { type: 'audio/wav' });
  return new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.readAsDataURL(blob);
  });
}

/**
 * Ambil daftar suara dari panel "Speaker settings" Generate Speech, per jenis kelamin
 * (filter Gender: Masculine / Feminine). Mengembalikan [{ name, desc, gender: 'pria'|'wanita' }].
 */
export async function listVoices(log = () => {}) {
  const tab = await getWorkerTab('aistudio', TTS_URL);
  await navigate(tab.id, TTS_URL);
  log('Membuka daftar suara AI Studio…');
  await waitFor(tab.id, () => {
    if (!document.querySelector('textarea[aria-label="Speech block text"]')) document.querySelector('.create-dialog-card')?.click();
    const b = [...document.querySelectorAll('button')].find((x) => /^Speaker 1/.test(x.innerText.trim()));
    if (b && !document.querySelector('.cdk-overlay-container .voice-card')) b.click();
    return Boolean(document.querySelector('.cdk-overlay-container .voice-card[data-voice-name]'));
  }, [], { label: 'Daftar suara AI Studio', timeout: 40000, interval: 1500 });

  const pickGender = (label) => run(tab.id, async (lbl) => {
    const ov = document.querySelector('.cdk-overlay-container');
    const chip = [...ov.querySelectorAll('button')].find((b) =>
      String(b.className).includes('filter-dropdown') && /^(Gender|Masculine|Feminine|Neutral|All genders)/.test(b.innerText.trim()));
    if (!chip) return null;
    chip.click();
    await new Promise((r) => setTimeout(r, 900));
    const item = [...document.querySelectorAll('.mat-mdc-menu-panel button')].find((b) => b.innerText.trim() === lbl);
    if (!item) return null;
    item.click();
    await new Promise((r) => setTimeout(r, 1800));
    return [...ov.querySelectorAll('.voice-card[data-voice-name]')].map((c) => ({
      name: c.dataset.voiceName,
      desc: (c.querySelector('.voice-subtitle')?.innerText || '').trim(),
    }));
  }, [label]);

  const voices = [];
  try {
    for (const [label, gender] of [['Masculine', 'pria'], ['Feminine', 'wanita']]) {
      const list = await pickGender(label);
      if (!list) throw new Error('Filter Gender di daftar suara AI Studio tidak ditemukan');
      for (const v of list) if (!voices.some((x) => x.name === v.name)) voices.push({ ...v, gender });
    }
  } finally {
    // Kembalikan filter seperti semula, lalu tutup panel.
    await pickGender('All genders').catch(() => {});
    await run(tab.id, () => {
      const close = [...document.querySelectorAll('.cdk-overlay-container button')].find((b) => b.innerText.trim() === 'close');
      close?.click();
    }).catch(() => {});
  }
  if (!voices.length) throw new Error('Daftar suara kosong');
  return voices;
}

/** Nama suara yang diambil speech() terakhir (dibaca dari tombol "Speaker 1 - Nama"). */
export let lastUsedVoice = null;

/** Baca nama suara Speaker 1 yang sedang terpilih, misalnya "Fola". null bila tidak terbaca. */
async function currentVoice(tabId) {
  return run(tabId, () => {
    const b = [...document.querySelectorAll('button')].find((x) => /^Speaker 1/.test(x.innerText.trim()));
    const m = b?.innerText.split('\n')[0].match(/^Speaker 1\s*[-–:]\s*(.+)$/);
    return m ? m[1].trim() : null;
  }).catch(() => null);
}

function sameVoice(a, b) {
  return a.trim().toLowerCase().split(/\s/)[0] === b.trim().toLowerCase().split(/\s/)[0];
}

async function selectVoice(tabId, voice) {
  await run(tabId, () => {
    const b = [...document.querySelectorAll('button')].find((x) => /^Speaker 1/.test(x.innerText.trim()));
    b?.click();
  });
  const found = await waitFor(tabId, () => {
    const input = [...document.querySelectorAll('input')].find((i) => /search/i.test(i.placeholder || i.getAttribute('aria-label') || ''));
    return Boolean(input);
  }, [], { label: 'Pencarian suara', timeout: 8000 }).catch(() => false);
  if (!found) return false;
  await run(tabId, (v) => {
    const input = [...document.querySelectorAll('input')].find((i) => /search/i.test(i.placeholder || i.getAttribute('aria-label') || ''));
    input.focus();
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, [voice]);
  // Kartu suara: .voice-card[data-voice-name]; yang harus diklik tombol .voice-card-content di dalamnya.
  const ok = await waitFor(tabId, (v) => {
    const want = v.toLowerCase();
    const card = [...document.querySelectorAll('.cdk-overlay-container .voice-card[data-voice-name]')].find(
      (c) => c.dataset.voiceName.toLowerCase() === want,
    );
    const btn = card?.querySelector('.voice-card-content');
    if (!btn) return false;
    btn.click();
    return true;
  }, [voice], { label: `Suara "${voice}" di daftar`, timeout: 8000, interval: 700 }).catch(() => false);
  if (ok) {
    // Tunggu sampai tombol Speaker 1 menunjukkan suara baru.
    await waitFor(tabId, (v) => {
      const b = [...document.querySelectorAll('button')].find((x) => /^Speaker 1/.test(x.innerText.trim()));
      return b?.innerText.split('\n')[0].toLowerCase().endsWith(v.toLowerCase());
    }, [voice], { label: 'Suara terpilih', timeout: 5000 }).catch(() => {});
  }
  await sleep(600);
  await run(tabId, () => {
    const close = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.innerText).trim() === 'close');
    close?.click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  await sleep(400);
  return ok;
}
