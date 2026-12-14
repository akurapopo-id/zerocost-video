# Rancangan Arsitektur — Video Maker App

Pembuat video narasi tanpa wajah (faceless) untuk dipakai sendiri: dari satu ide judul sampai MP4 lengkap dengan suara, gambar bergerak, musik, dan subtitle.

Terinspirasi alur Tuyul Konten, dengan prinsip:

1. **Tanpa API berbayar.** Semua pembuatan AI lewat halaman web Google yang sudah gratis di akun Anda:
   - **Gambar:** Google Flow (Nano Banana). Sudah dicek: membuat gambar **tidak memotong kredit Flow**.
   - **Suara:** Google AI Studio, Generate Speech (Gemini TTS), tingkat gratis.
   - **Teks (judul, naskah, prompt scene):** Gemini atau AI Studio (web).
2. **Gambar diam, bukan video.** Gerak dibuat saat render dengan efek zoom in/out pelan (Ken Burns). Tidak memakai Veo, jadi kredit Flow tidak terpakai.
3. **Pemrosesan media di Mac sendiri.** Potong jeda, transkrip, dan render memakai ffmpeg dan Whisper lokal, gratis dan tanpa internet.
4. **Untuk dipakai sendiri.** Tidak ada akun, lisensi, kuota, atau server.

---

## 1. Alur pipeline

```
Ide judul
  └─► [1] Judul        Gemini web: kembangkan jadi 3–5 pilihan judul
       └─► [2] Naskah   Gemini web: format, gaya narasi, durasi, bahasa → naskah + tag ekspresi
            └─► [3] Karakter  Flow: simpan tokoh di fitur "Characters" (unggah foto / buat baru)
                 └─► [4] Suara     AI Studio: tempel naskah → Run → unduh audio
                      └─► [5] Audio bersih  Mac/ffmpeg: potong jeda, normalisasi loudness
                           └─► [6] Transkrip  Mac/Whisper: timestamp per kata
                                └─► [7] Scene  pecah per ±2,5 dtk; Gemini web: narasi → prompt gambar
                                     └─► [8] Gambar  Flow: kirim prompt satu per satu (pakai karakter) → unduh
                                          └─► [9] Musik  file musik sendiri (MP3) + auto-ducking
                                               └─► [10] Render  Mac/ffmpeg: zoom in, transisi, subtitle, watermark → MP4 + SRT
```

Setiap tahap **menyimpan hasilnya** di folder proyek. Anda bisa berhenti, mengedit hasil tahap mana pun (mengganti satu gambar scene, mengedit naskah), lalu menjalankan ulang hanya tahap sesudahnya.

---

## 2. Arsitektur sistem

```
┌──────────────── Chrome ──────────────────────────────────────────────┐
│                                                                       │
│  ┌── Ekstensi Chrome (panel samping) ─────────────┐                   │
│  │ Wizard 4 tab: Siapkan · Proses · Scene · Render │                   │
│  │ Editor scene (grid gambar + narasi)             │                   │
│  │ Otomasi tab: isi prompt, klik, tunggu, unduh    │                   │
│  └──────┬───────────────┬───────────────┬──────────┘                   │
│         │               │               │                              │
│   [Tab Gemini]   [Tab AI Studio]   [Tab Google Flow]                   │
│   teks & prompt   suara (TTS)       gambar                              │
└─────────┬─────────────────────────────────────────────────────────────┘
          │ HTTP localhost (kirim berkas & perintah, terima progres)
┌─────────▼──────── Program lokal di Mac ──────────────────────────────┐
│  Server kecil (Node.js)                                               │
│   - folder proyek: projects/<nama>/  (naskah, audio, gambar, hasil)   │
│   - ffmpeg: potong jeda, mixing, ducking, render Ken Burns, subtitle  │
│   - Whisper lokal: transkrip per kata                                 │
│   - pemecah scene                                                     │
└───────────────────────────────────────────────────────────────────────┘
```

### Kenapa dua bagian
- **Ekstensi Chrome** diperlukan karena hanya ia yang bisa mengendalikan halaman Flow dan AI Studio dengan akun Google Anda yang sudah login.
- **Program lokal** diperlukan karena render video dan transkrip jauh lebih cepat dan andal di Mac daripada di dalam browser.

### Pilihan stack

| Bagian | Pilihan | Alasan |
|---|---|---|
| Ekstensi | Chrome Extension Manifest V3, panel samping, React + Tailwind | panel tetap terbuka di samping tab kerja |
| Otomasi halaman | content script per situs (Flow, AI Studio, Gemini) | isi prompt, klik tombol, pantau hasil, unduh |
| Program lokal | Node.js + Express | sederhana, satu bahasa dengan ekstensi |
| Media | ffmpeg | sudah terpasang di Mac Anda |
| Transkrip | whisper.cpp atau faster-whisper | gratis, lokal, timestamp per kata (perlu dipasang) |
| Data proyek | berkas JSON di folder proyek | tanpa database |

---

## 3. Struktur folder proyek

```
projects/<nama-proyek>/
  project.json        judul, rasio, bahasa, gaya, durasi target, status tiap tahap
  script.txt          naskah
  script_tagged.txt   naskah dengan tag ekspresi untuk TTS
  character/          foto atau lembar karakter
  audio/voice_raw.wav
  audio/voice_clean.wav
  audio/music.mp3
  transcript.json     [{ text, start, end }]
  scenes.json         [{ index, start, end, narration, emotion, prompt, image, motion }]
  images/scene_001.png …
  output/video.mp4
  output/video.srt
```

---

## 4. Daftar fitur

### MVP (versi 1): alur utama jalan dari ujung ke ujung
| # | Fitur | Catatan |
|---|---|---|
| 1 | Buat proyek: judul, rasio (16:9 / 9:16), durasi, bahasa | Indonesia dulu |
| 2 | Kembangkan judul lewat Gemini web | 3–5 pilihan |
| 3 | Buat naskah dari judul lewat Gemini web | format, gaya narasi, durasi → jumlah kata |
| 4 | Edit naskah manual | |
| 5 | Suara otomatis di AI Studio: tempel, Run, unduh | pilih suara |
| 6 | Unggah audio sendiri sebagai alternatif | |
| 7 | Potong jeda otomatis | tampilkan durasi sebelum/sesudah |
| 8 | Transkrip per kata + pecah scene | panjang scene bisa diatur |
| 9 | Prompt gambar per scene dari 3–5 preset gaya | |
| 10 | Gambar otomatis di Flow + progres; ulangi satu scene saja | unduh ke folder proyek |
| 11 | Render: zoom in/out, transisi, subtitle dasar, musik sendiri | MP4 + SRT |

### Versi 2: kualitas dan kontrol
- Konsistensi tokoh memakai fitur Characters di Flow
- Tag ekspresi suara (`<whisper>`, `<gasp>`) dan emosi per scene
- Auto-ducking musik dan pengatur volume
- Efek suara dari pustaka lokal sesuai emosi scene
- Intensitas gerak (kalem/normal/dramatis), arah zoom/pan bervariasi
- Pengatur subtitle: 1/2/3 kata atau satu scene, font, huruf besar, latar, animasi, posisi
- Watermark logo/teks: ukuran, transparansi, posisi
- Preset gaya lebih banyak, termasuk Islami tanpa wajah
- Bank ide judul per tema

### Versi 3: produktivitas
- Bahasa daerah (Jawa, Sunda, Madura, Bali), Malaysia, Arab
- Antrean beberapa judul sekaligus (dibatasi kuota harian Google)
- Template seri: karakter, gaya, dan format tetap untuk satu kanal
- Ekspor dua rasio dari satu proyek (16:9 dan 9:16)

---

## 5. Keputusan teknis penting

1. **Scene diturunkan dari audio, bukan dari naskah.** Waktu tiap scene diambil dari timestamp transkrip, jadi gambar selalu sinkron dengan suara.
2. **Prompt gambar terstruktur:** `{style, subject, action, setting, lighting, mood, camera}`. Gaya diambil dari preset supaya seragam antar scene.
3. **Otomasi dibuat tahan banting:** setiap langkah di halaman Google punya batas waktu, percobaan ulang, dan status tersimpan. Gagal di scene 37 tidak mengulang scene 1–36.
4. **Selektor halaman dipisah per situs** (Flow, AI Studio, Gemini) dalam satu berkas masing-masing. Kalau Google mengubah tampilan, perbaikannya cukup di satu berkas.
5. **Jeda antar permintaan.** Gambar dikirim berurutan dengan jeda, supaya tidak memicu pembatasan dari Google.

---

## 6. Risiko dan mitigasi

| Risiko | Mitigasi |
|---|---|
| Google mengubah tampilan Flow atau AI Studio | selektor dipisah per situs; mode manual sebagai cadangan (unggah gambar/audio sendiri) |
| Batas harian gambar Flow atau TTS AI Studio | belum diketahui angkanya; tampilkan progres dan bisa dilanjutkan besok |
| Kebijakan Google soal otomasi | dipakai sendiri dengan volume wajar, ada jeda antar permintaan |
| Kebijakan YouTube soal konten massal | naskah unik, editor manual, variasi gaya |
| Hak cipta audio dan musik | hanya audio buatan sendiri dan musik bebas royalti |
| Tokoh tidak konsisten | fitur Characters di Flow + ulangi per scene |

---

## 7. Urutan pengerjaan

1. Program lokal: potong jeda, transkrip, pecah scene, render dari gambar dan audio yang sudah ada. Bisa diuji tanpa otomasi apa pun.
2. Ekstensi Chrome: panel samping dan wizard, tersambung ke program lokal.
3. Otomasi AI Studio: naskah menjadi audio.
4. Otomasi Flow: prompt menjadi gambar, unduh ke folder proyek.
5. Otomasi Gemini: judul, naskah, dan prompt scene.
6. Baru tambah fitur Versi 2.

Target uji MVP: satu video 1 menit, 16:9, bahasa Indonesia, satu gaya visual, dibuat tanpa langkah manual.

## 8. Yang belum diketahui
- Batas jumlah gambar per hari di Flow untuk akun Anda.
- Batas harian Generate Speech di AI Studio tingkat gratis.
- Whisper belum terpasang di Mac (ffmpeg sudah ada).
