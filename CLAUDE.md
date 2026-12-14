# Video Maker App

Pembuat video narasi tanpa wajah (faceless) untuk dipakai sendiri oleh pemilik. Satu judul diubah menjadi MP4 berisi suara, gambar bergerak, subtitle, dan musik.

**Aturan utama: tanpa API AI berbayar.**
- Teks (judul, naskah, prompt scene) dibuat di chat Google AI Studio.
- Suara dibuat di AI Studio Generate Speech.
- Gambar dibuat di Google Flow (0 kredit).
- Render dikerjakan di Mac dengan ffmpeg dan Whisper.

Semua komunikasi dengan pengguna memakai Bahasa Indonesia.

## Struktur
| Path | Isi |
|---|---|
| `server/` | Program lokal Node (Express) di `127.0.0.1:5757`: potong jeda, transkrip Whisper, pecah scene, render ffmpeg, pratinjau subtitle |
| `server/src/presets.js` | 11 gaya visual (prompt), gaya narasi, 6 gaya subtitle, font |
| `server/src/prompts.js` | Perintah ke chat AI Studio dan pembaca balasan JSON |
| `server/src/subtitles.js` | Subtitle digambar sebagai PNG (@napi-rs/canvas); Sorot Kata dan Muncul Pop dibuat dari beberapa PNG |
| `server/src/render.js` | Klip per scene (zoompan Ken Burns + overlay subtitle) → concat → campur suara + musik (sidechain ducking) |
| `server/src/thumbnail.js` | Thumbnail: latar dari Flow (`thumbs/bg_1..3`) + teks digambar canvas (4 gaya, kata kunci `[..]`), simpan `output/thumbnail.png` (<2 MB, bila tidak JPG). Status di `thumbnail.json` |
| `extension/` | Ekstensi Chrome MV3 (panel samping). Semua otomasi berjalan di `sidepanel.js`, bukan di service worker |
| `extension/lib/aistudio.js` | Otomasi chat dan Generate Speech di AI Studio |
| `extension/lib/youtube.js` | Otomasi unggah YouTube Studio: berkas lewat CDP `DOM.setFileInputFiles` (`cdpSetFiles`), data di `youtube.json`, channel di `chrome.storage.local.youtubeChannel` |
| `extension/lib/flow.js` | Otomasi Flow Agent: satu prompt per scene, "Generate exactly 1 image…" |
| `extension/styles/*.jpg` | Gambar contoh 11 gaya visual (subjek: kakek di teras saat senja) |
| `projects/<id>/` | Data per proyek: `project.json`, `audio/`, `transcript.json`, `scenes.json`, `images/`, `output/video.mp4` + `.srt` |
| `models/ggml-small.bin` | Model Whisper (whisper.cpp, `whisper-cli` dari Homebrew) |
| `PANDUAN.md` | Panduan pemakai. Perbarui setiap kali fitur berubah |
| `RANCANGAN-ARSITEKTUR.md` | Rancangan dan daftar fitur (MVP / Versi 2 / Versi 3) |

## Menjalankan dan menguji
- Server: `cd server && node src/index.js` (pengguna memakai `Mulai Server.command`). Matikan proses lama dulu: `lsof -ti tcp:5757 | xargs kill`.
- Proyek uji tanpa Google: buat proyek sementara lewat API (`POST /api/projects`), unggah WAV apa saja (`PUT /upload/voice`, misalnya nada dari `ffmpeg -f lavfi -i sine=...`), lalu `POST /clean`, `POST /transcribe`, unggah gambar (`PUT /upload/image?index=N`), `POST /render`, dan pantau `GET /render`. Periksa frame dengan ffmpeg. Setelah selesai, hapus lagi dengan `DELETE /api/projects/<id>`. Pengguna menghapus proyek sendiri, jadi jangan bergantung pada proyek yang sudah ada.
- Subtitle selalu `'kalimat'` (pilihan 1–4 kata dihapus dari panel; `normalizeSubtitleWords` dan `render.js` memaksa kalimat, juga untuk proyek lama). Mode kalimat dibelah per ±12 kata (`splitBalanced` di `scenes.js`), lalu `fitChunksToLines` di `subtitles.js` mengukur teks dan menjamin maksimal 2 baris di layar (berlaku untuk semua mode, juga pratinjau).
- Scene (`buildScenes` di `scenes.js`): satu kalimat = satu scene; dibelah bila > maks(6, 1,6×`sceneSec`) dtk, digabung bila < 1,5 dtk, ganti gambar 0,2 dtk sebelum kata pertama. Prompt scene (`scenePromptsPrompt`) mengirim kalimat sebelum/sesudah sebagai konteks dan meminta gambar harfiah.
- Video panjang (sampai 10 menit): suara dibuat per bagian ±250 kata (`lib/wav.js`: `splitScript` + `concatWavs`), dan prompt scene diminta per 30 scene (`GET /prompts/scenes?limit=30` mengembalikan scene yang belum punya prompt).
- Ekstensi: ID unpacked-nya `aglabclilnlfgeohgdlfkdmldhbinond`. Alat browser Claude tidak bisa membuka halaman `chrome-extension://`. Untuk menguji tampilan panel, sajikan folder `extension/` lewat `python3 -m http.server` di 127.0.0.1 dan beri stub `window.chrome` (storage) sebelum `sidepanel.js` dimuat. Server mengizinkan origin localhost/127.0.0.1.
- Setelah kode ekstensi berubah, pengguna harus klik **reload** di `chrome://extensions`.
- Pengguna memakai Chrome "Browser 1" untuk Claude in Chrome.

## Jebakan yang sudah ditemukan (jangan diulang)
- **Flow menolak klik dari skrip** (`element.click()`, event sintetis). Klik dan ketikan harus dikirim lewat `chrome.debugger` / CDP (`cdpClick`, `cdpInsertText` di `lib/tabs.js`). Kotak prompt Flow adalah ProseMirror: `[role=textbox][aria-label="What do you want to create?"]`.
- **Gambar Flow** ada di panel agent: `img` di dalam `[class*="gent"]`, URL di flow.google.com (bisa di-`fetch` dari halaman), alt berisi prompt. Satu pesan berisi beberapa prompt bernomor juga bisa menghasilkan banyak gambar sekaligus.
- **Kalimat prompt "3D animated movie style" ditolak Flow** karena dianggap melanggar kebijakan. Gaya `3d-kartun` sekarang memakai "Stylized 3D clay render…".
- **Suara AI Studio tidak bisa diambil dari elemen `<audio>`.** Elemen itu hanya berisi potongan 0,04 dtk, dan baru terisi penuh setelah pemutaran selesai (pemutaran macet bila tab di belakang). Tombol Download juga diblokir Chrome bila dipakai berulang. Solusinya: kaitkan `AudioBufferSourceNode.prototype.start` sebelum menekan Run, kumpulkan potongan PCM 24 kHz, lalu susun menjadi WAV di halaman (`buildWavDataUrl`).
- **"Create new dialog" di Generate Speech berupa kartu** (`.create-dialog-card`, mat-card), bukan `<button>`. Kotak naskahnya: `textarea[aria-label="Speech block text"]`. Kolom gaya suara: `textarea[aria-label="Describe the voice style"]`. Saat sibuk, tombol Run berisi teks `progress_activity`.
- **Chat AI Studio:** `textarea[aria-label="Enter a prompt"]`. Tombol Run bisa diklik lewat skrip. Jawaban ada di `ms-chat-turn` terakhir dengan role Model (lewati `thought-activity-host`), teksnya di `ms-text-chunk`. Setiap pemakaian menambah riwayat chat pengguna.
- **ffmpeg Homebrew di Mac ini tidak punya libass maupun drawtext.** Karena itu subtitle digambar sebagai PNG lalu di-overlay. Gunakan `enable='gte(t,a)*lt(t,b)'` agar PNG yang berurutan tidak tampil bersamaan.
- **Whisper salah eja nama** (contoh "Mbah Darmo" jadi "Bahdarmu"). `alignScript` mengambil ejaan dari naskah dan waktunya dari Whisper.
- **Mengirim data dari halaman Google ke localhost** memicu izin "akses jaringan lokal" di Chrome, dan `fetch` bisa menggantung. Kirim data lewat ekstensi (`executeScript` mengembalikan data URL), jangan `fetch` dari halaman.
- **YouTube Studio** (en-GB): dialog `ytcp-uploads-dialog`; berkas `ytcp-uploads-file-picker input[type=file]`, thumbnail `input#file-loader`, judul/deskripsi `#title-textarea #textbox` / `#description-textarea #textbox` (contenteditable, ketik lewat CDP). Radio `tp-yt-paper-radio-button[name=…]` (`VIDEO_MADE_FOR_KIDS_NOT_MFK`, `VIDEO_HAS_ALTERED_CONTENT_YES`, `PRIVATE`/`UNLISTED`/`PUBLIC`) bisa di-`click()` dari skrip, juga `#toggle-button`, `#next-button`, `#done-button`. Jadwal: `#second-container-expand-button`, `#datepicker-trigger`, `ytcp-date-picker input` (format "24 Nov 2026"), `#time-of-day-container input` ("19:00"). Link video `a[href*=youtu.be]` di dialog. `?d=ud` di alamat `/videos/upload` membuka dialog unggah.
- **Daftar suara Generate Speech**: tombol "Speaker 1 - Nama" membuka panel "Speaker settings" (2.000+ suara, dikelompokkan). Kartu suara `.voice-card[data-voice-name]` + `.voice-subtitle`. Filter chip Gender (`button[class*=filter-dropdown]`) → menu `.mat-mdc-menu-panel button` Masculine/Feminine/All genders menampilkan daftar rata. Memilih suara: isi kotak cari (`input.value` + event `input`), lalu klik `.voice-card[data-voice-name=…] .voice-card-content` (klik elemen lain di kartu tidak mengganti suara). `listVoices` menyimpan hasil ke `chrome.storage.local.aistudioVoices`. Gaya membaca dari pengguna tidak ditimpa `parse/script`.
- **Menghapus proyek** memindahkannya ke `~/.Trash` (cadangan: `projects/.terhapus/`), tidak menghapus permanen.

## Kebiasaan kerja dengan pengguna ini
- Bila pengguna bilang "jangan buat dulu", cukup usulkan dan tanyakan. Mulai membangun hanya setelah ada persetujuan eksplisit.
- Jangan sarankan API berbayar (ElevenLabs, Imagen API, dll.) untuk alur utama.
- Setelah mengubah fitur, uji sendiri sebisanya (render, pratinjau), lalu minta pengguna reload ekstensi dan mencobanya.
