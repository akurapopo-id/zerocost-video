// Menyusun perintah (prompt) untuk chat AI Studio dan membaca balasannya.
// Ekstensi hanya mengantar teks: server yang tahu isi perintah dan cara membaca jawabannya.

import { STYLES, NARRATION_STYLES, LANGUAGES, WORDS_PER_MINUTE } from './presets.js';

export function titlePrompt({ idea, language = 'id' }) {
  return [
    `Kamu penulis konten video YouTube/TikTok tanpa wajah.`,
    `Ide kasar: "${idea}".`,
    `Buat 5 pilihan judul video yang menarik, jelas, dan bikin penasaran, dalam ${LANGUAGES[language] || LANGUAGES.id}.`,
    `Jangan pakai clickbait palsu. Maksimal 70 karakter per judul.`,
    `Balas HANYA dengan JSON array berisi 5 string, tanpa penjelasan. Contoh: ["Judul 1", "Judul 2"]`,
  ].join('\n');
}

export function scriptPrompt(project) {
  const words = Math.round((project.durationSec / 60) * WORDS_PER_MINUTE);
  const narration = NARRATION_STYLES[project.narration] || NARRATION_STYLES.santai;
  const style = STYLES[project.style] || STYLES['kartun-hangat'];
  return [
    `Kamu penulis naskah voiceover untuk video narasi tanpa wajah.`,
    `Judul: "${project.title}"`,
    project.idea ? `Catatan dari pembuat: ${project.idea}` : '',
    `Bahasa: ${LANGUAGES[project.language] || LANGUAGES.id}.`,
    `Gaya narasi: ${narration.hint}.`,
    `Panjang: sekitar ${words} kata (durasi ±${project.durationSec} detik saat dibacakan).`,
    `Aturan naskah:`,
    `- Buka dengan kalimat pembuka (hook) yang kuat di 1–2 kalimat pertama.`,
    `- Hanya teks yang dibacakan: tanpa judul bagian, tanpa keterangan adegan, tanpa emoji, tanpa tanda kurung.`,
    `- Kalimat pendek dan mudah diucapkan. Tulis angka dengan huruf bila lebih enak dibaca.`,
    `- Tutup dengan ajakan singkat (misal subscribe/follow) di kalimat terakhir.`,
    style.faceless ? `- Cerita ini akan digambar tanpa menampilkan wajah tokoh.` : '',
    ``,
    `Balas HANYA dengan JSON berikut, tanpa penjelasan lain:`,
    `{`,
    `  "script": "naskah lengkap",`,
    `  "voiceStyle": "instruksi gaya membaca untuk pengisi suara AI, 1 kalimat, misalnya: Bacakan dengan suara pria dewasa yang hangat dan pelan, nada misterius",`,
    `  "character": "deskripsi fisik tokoh utama dalam bahasa Inggris (usia, pakaian, ciri khas) untuk menjaga gambar konsisten, atau string kosong bila tidak ada tokoh"`,
    `}`,
  ]
    .filter((l) => l !== '')
    .join('\n');
}

export function scenePromptsPrompt(project, scenes, allScenes = scenes) {
  const style = STYLES[project.style] || STYLES['kartun-hangat'];
  const byIndex = new Map(allScenes.map((s) => [s.index, s]));
  const lines = scenes
    .map((s) => {
      const prev = byIndex.get(s.index - 1)?.narration;
      const next = byIndex.get(s.index + 1)?.narration;
      return [
        `${s.index}. "${s.narration}"`,
        prev ? `   (sebelumnya: "${prev}")` : '',
        next ? `   (sesudahnya: "${next}")` : '',
      ].filter(Boolean).join('\n');
    })
    .join('\n');
  return [
    `Kamu sutradara visual untuk video narasi. Video berjudul "${project.title}".`,
    `Gaya visual: ${style.prompt}.`,
    project.character ? `Tokoh utama (harus konsisten di semua gambar): ${project.character}` : '',
    style.faceless ? `Wajah tokoh TIDAK BOLEH terlihat (dari belakang, siluet, atau tertutup bayangan).` : '',
    ``,
    `Setiap scene di bawah adalah satu kalimat yang sedang diucapkan narator saat gambarnya tampil.`,
    `Penonton harus MELIHAT apa yang sedang mereka DENGAR. Untuk setiap scene, tulis satu prompt gambar dalam bahasa Inggris:`,
    `- Gambarkan secara harfiah orang, benda, tempat, atau aksi yang disebut di kalimat scene itu.`,
    `- Bila kalimatnya abstrak (angka, konsep, perasaan, nasihat), pakai benda atau adegan nyata yang langsung mewakili`,
    `  isi kalimat itu (misalnya kalkulator dan tumpukan tagihan untuk "bunga terus bertambah").`,
    `- Kalimat sebelum dan sesudahnya hanya untuk memahami konteks cerita. Yang digambar tetap kalimat scene itu.`,
    `- Sebutkan subjek, aksi, latar, pencahayaan, dan sudut kamera. Satu kalimat padat, maksimal 45 kata.`,
    `- Jangan menyebut gaya visual lagi (sudah ditambahkan otomatis). Jangan ada teks, tulisan, angka, atau huruf di gambar.`,
    `- Variasikan sudut kamera bila cocok, tetapi kecocokan dengan kalimat lebih penting daripada variasi.`,
    ``,
    `Scene:`,
    lines,
    ``,
    `Balas HANYA dengan JSON array, satu objek per scene, urut sesuai nomor, tanpa penjelasan lain:`,
    `[{"index": 1, "prompt": "..."}, {"index": 2, "prompt": "..."}]`,
  ]
    .filter((l) => l !== '')
    .join('\n');
}

export function thumbnailPrompt(project) {
  const style = STYLES[project.style] || STYLES['kartun-hangat'];
  return [
    `Kamu ahli thumbnail YouTube. Video berjudul "${project.title}".`,
    project.script ? `Ringkasan isi (awal naskah): ${project.script.slice(0, 900)}` : '',
    `Gaya visual video: ${style.prompt}.`,
    project.character ? `Tokoh utama: ${project.character}` : '',
    ``,
    `Buat 3 ide thumbnail yang membuat orang penasaran dan ingin mengklik, tanpa clickbait palsu.`,
    `- "texts": 3 teks thumbnail dalam ${LANGUAGES[project.language] || LANGUAGES.id}, masing-masing 2–5 kata, padat dan emosional.`,
    `  Tandai SATU kata kunci terpenting di tiap teks dengan kurung siku, contoh: "RAJA [PEMAKAN] MANUSIA".`,
    `- "images": 3 prompt gambar dalam bahasa Inggris (maks. 40 kata) untuk latar thumbnail: satu subjek besar yang`,
    `  ekspresif dan dramatis, close-up, mudah dikenali walau gambar kecil. Jangan sebut gaya visual lagi. Jangan ada teks di gambar.`,
    style.faceless ? `  Wajah tokoh TIDAK BOLEH terlihat.` : '',
    ``,
    `Balas HANYA dengan JSON: {"texts": ["...", "...", "..."], "images": ["...", "...", "..."]}`,
  ]
    .filter((l) => l !== '')
    .join('\n');
}

export function finalThumbnailPrompt(project, imagePrompt, spaceHint) {
  const style = STYLES[project.style] || STYLES['kartun-hangat'];
  const parts = [style.prompt, imagePrompt];
  if (project.character) parts.push(`Main character: ${project.character}`);
  if (style.faceless) parts.push('Faces are never visible');
  if (spaceHint) parts.push(spaceHint);
  parts.push('Eye-catching YouTube thumbnail composition, bold dramatic lighting, high contrast, vivid colors');
  parts.push('No text, no letters, no captions, no watermark');
  return parts.map((p) => p.trim().replace(/\.$/, '')).join('. ') + '.';
}

/** Prompt final yang dikirim ke Google Flow untuk satu scene. */
export function finalImagePrompt(project, scene) {
  const style = STYLES[project.style] || STYLES['kartun-hangat'];
  const parts = [style.prompt, scene.prompt];
  if (project.character) parts.push(`Main character: ${project.character}`);
  if (style.faceless) parts.push('Faces are never visible');
  parts.push('No text, no letters, no captions, no watermark');
  return parts.map((p) => p.trim().replace(/\.$/, '')).join('. ') + '.';
}

/** Ambil JSON dari balasan model (bisa terbungkus ```json atau ada teks lain di sekitarnya). */
export function extractJson(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const starts = ['[', '{'].map((c) => body.indexOf(c)).filter((i) => i >= 0);
  if (!starts.length) throw new Error('Balasan tidak berisi JSON');
  const start = Math.min(...starts);
  const open = body[start];
  const close = open === '[' ? ']' : '}';
  const end = body.lastIndexOf(close);
  if (end <= start) throw new Error('JSON di balasan tidak lengkap');
  return JSON.parse(body.slice(start, end + 1));
}

export function youtubePrompt(project) {
  const lang = LANGUAGES[project.language] || LANGUAGES.id;
  return [
    `Kamu ahli SEO YouTube. Buat data unggahan untuk video berjudul "${project.title}".`,
    project.script ? `Naskah video:\n${project.script.slice(0, 6000)}` : '',
    ``,
    `Semua dalam ${lang}:`,
    `- "title": judul YouTube yang menarik dan jelas, maksimal 90 karakter, tanpa clickbait palsu. Boleh sama dengan judul di atas bila sudah bagus.`,
    `- "description": deskripsi 3–5 paragraf pendek: kalimat pembuka yang memancing rasa ingin tahu, ringkasan isi, ajakan subscribe,`,
    `  lalu 3–5 hashtag di baris terakhir. Maksimal 2000 karakter. Jangan pakai tanda < atau >.`,
    `- "tags": 10–15 tag pencarian, masing-masing 1–4 kata, total maksimal 450 karakter.`,
    ``,
    `Balas HANYA dengan JSON: {"title": "...", "description": "...", "tags": ["...", "..."]}`,
  ]
    .filter((l) => l !== '')
    .join('\n');
}
