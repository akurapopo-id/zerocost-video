# Panduan Video Maker (MVP)

Membuat video narasi dari satu judul. Naskah dan suara dibuat di **Google AI Studio**, gambar di **Google Flow**, dan video dirender di Mac Anda. Tanpa API berbayar.

## Isi folder
| Folder/berkas | Fungsi |
|---|---|
| `Mulai Server.command` | menjalankan program lokal (klik dua kali) |
| `server/` | program lokal: potong jeda, transkrip, scene, render |
| `extension/` | ekstensi Chrome (panel samping) |
| `models/` | model Whisper untuk transkrip |
| `projects/` | semua proyek video: naskah, audio, gambar, hasil MP4 |

## Pemasangan (sekali saja)
1. **Pasang ekstensi di Chrome**
   1. Buka `chrome://extensions`.
   2. Nyalakan **Developer mode** (pojok kanan atas).
   3. Klik **Load unpacked**, pilih folder `extension` di dalam folder ini.
   4. Sematkan ikon "Video Maker" di toolbar (ikon puzzle → pin).
2. Pastikan Anda sudah login Google di Chrome dan bisa membuka https://aistudio.google.com dan https://flow.google.com.

## Setiap kali memakai
1. Klik dua kali **`Mulai Server.command`**. Biarkan jendela Terminal-nya terbuka.
   - Kalau macOS menolak membuka: klik kanan → **Open** → **Open**.
2. Di Chrome, klik ikon **Video Maker**. Panel samping terbuka; label di kanan atas harus **"Program lokal aktif"**.
3. Isi **Ide video**, klik **Kembangkan judul** (opsional), pilih judul, atur rasio, durasi, gaya. Klik **Buat proyek**.
4. Klik **▶ Jalankan otomatis**. Ekstensi akan:
   1. menulis naskah di AI Studio,
   2. membuat suara di AI Studio,
   3. memotong jeda, membuat transkrip, memecah scene (di Mac),
   4. menulis prompt gambar per scene di AI Studio,
   5. membuat gambar satu per satu di Flow,
   6. merender MP4 dengan efek zoom, subtitle, dan musik.

   Thumbnail (bagian 5) dan unggah YouTube (bagian 6) **tidak** ikut; jalankan lewat tombolnya masing-masing.
5. Klik **Buka video**. File hasil juga ada di `projects/<nama-proyek>/output/video.mp4` (beserta `video.srt`).

Selama gambar dibuat, Chrome menampilkan bilah **"Video Maker started debugging this browser"**. Itu normal: Flow hanya menerima klik "asli", jadi ekstensi memakai fitur debugger untuk menekan tombol. Jangan tekan **Cancel** di bilah itu selama proses berjalan.

## Mengedit sebelum render
Setiap langkah juga punya tombol sendiri, jadi Anda bisa berhenti dan mengedit:
- **Naskah**: ubah teks atau deskripsi tokoh → **Simpan perubahan**.
- **Suara**: ganti **Nama suara** atau **Gaya membaca** (tersimpan otomatis), lalu klik **Buat suara** untuk membuat ulang; atau **unggah** rekaman sendiri (MP3/WAV/M4A).
- **Scene**: ubah prompt satu scene, klik **Buat ulang** untuk gambar baru, atau **unggah** gambar sendiri.
- **Render**: tambah musik latar (MP3) dan atur volumenya. Musik otomatis mengecil saat ada suara.

## Thumbnail
Bagian **5. Thumbnail** di panel. Tidak ikut **Jalankan otomatis**; buat lewat tombolnya. Bila chat AI Studio menolak atau macet saat **Buat gambar latar** diklik, ide teks diambil dari judul dan gambar latar dari prompt scene (ide AI Studio bisa dibuat ulang nanti lewat tombol **Buat ide thumbnail**).
1. **Buat ide thumbnail (AI Studio)**: 3 teks pendek (kata kunci ditandai [kurung siku]) dan 3 ide gambar.
2. **Buat gambar latar (Flow)**: 3 gambar dengan gaya visual dan tokoh video, dengan ruang kosong untuk teks. Klik lagi bila ingin membuat ulang ketiganya.
3. Pilih **gambar latar**, **teks** (atau tulis teks sendiri), **gaya teks** (Kuning Tebal, Putih + Merah, Label Kotak, Bersih), **posisi** dan **ukuran**. Pratinjau besar langsung berubah.
4. Klik **Simpan thumbnail**. Hasilnya `output/thumbnail.png` (otomatis JPG bila lebih dari 2 MB), ukuran mengikuti rasio video: 1280×720 (16:9), 1080×1920 (9:16), atau 1080×1080 (1:1).

Teks ditempel oleh aplikasi, bukan dibuat AI, sehingga ejaannya selalu benar.

## Unggah ke YouTube
Bagian **6. YouTube** di panel. Tidak ikut **Jalankan otomatis**, supaya Anda bisa menonton videonya dulu.
- Bila muncul "Program lokal masih versi lama", tutup jendela Terminal program lokal lalu buka lagi `Mulai Server.command`.
1. Sekali saja: isi **Channel YouTube** dengan alamat YouTube Studio channel Anda (contoh `https://studio.youtube.com/channel/UC…`). Berlaku untuk semua proyek. Chrome harus sudah login ke akun pemilik channel itu.
2. Klik **Buat judul & deskripsi (AI Studio)**. Judul (maks. 100 karakter), deskripsi, dan tag bisa diubah dulu; perubahan tersimpan otomatis.
3. Pilih **Visibilitas**: Pribadi, Tidak publik, Publik, atau **Dijadwalkan** (isi tanggal dan jam tayang, minimal 15 menit dari sekarang).
4. Klik **Unggah ke YouTube**. Ekstensi membuka YouTube Studio, mengunggah `video.mp4`, mengisi judul, deskripsi, tag, dan thumbnail, memilih "bukan untuk anak-anak", menandai **konten sintetis/AI**, mengatur visibilitas, lalu menyimpan. Biarkan tab YouTube Studio terbuka sampai log menulis "Selesai diunggah".
5. Link video muncul di panel (**Buka di YouTube**). Bila video yang sama diunggah lagi, panel meminta klik kedua sebagai konfirmasi.
- Thumbnail khusus hanya bisa dipasang bila channel sudah diverifikasi nomor HP; bila belum, thumbnail dilewati.
- Bila jadwal gagal terpasang, unggah sebagai Pribadi lalu jadwalkan manual di YouTube Studio.

## Menghapus proyek
Pilih proyek di daftar atas, lalu klik **Hapus proyek** dan **klik lagi** dalam 5 detik untuk memastikan. Folder proyek (naskah, suara, gambar, video) dipindah ke **Trash Mac**, jadi masih bisa dikembalikan selama Trash belum dikosongkan (namanya diawali "Video Maker - …"). Proyek yang sedang dirender tidak bisa dihapus sampai render selesai. Proyek di Google Flow tidak ikut terhapus; hapus manual di flow.google.com bila perlu.

## Pengaturan
- **Gaya visual**: pilih salah satu dari 12 kartu bergambar saat membuat proyek. Semua gambar contoh memakai subjek yang sama (kakek di teras saat senja) supaya mudah dibandingkan.
- **Gaya subtitle** (di bagian Render, bisa diganti kapan saja sebelum render): Klasik, Kotak Gelap, Kuning Tebal, Sorot Kata (animasi), Muncul Pop (animasi), Minimalis. Pratinjau besar memakai gambar gaya visual proyek dan kata-kata pertama naskah.
  - **Font**: Montserrat, Arial Rounded, Futura, Avenir Next, Impact, Georgia, Helvetica.
  - **Posisi** (atas/tengah/bawah), **Ukuran** (kecil/sedang/besar), **Huruf kapital** (ya/tidak).
  - Gaya animasi membuat render sedikit lebih lama.
- **Nama suara**: pilih dari daftar suara AI Studio (dikelompokkan Pria / Wanita, dengan keterangan nada). Klik **↻** untuk mengambil daftar terbaru dari AI Studio (cukup sekali; daftar disimpan di ekstensi). **Bawaan AI Studio** = suara bawaan. Semua bagian suara dikunci memakai suara yang sama; bila suara yang diminta gagal dipilih 3 kali, proses berhenti (agar suara tidak berganti di tengah video).
- **Gaya membaca** (opsional): cara membaca, misalnya "suara pria tegas, tempo cepat". Kosongkan agar ditulis AI Studio bersama naskah; bila diisi, isian Anda tidak ditimpa. Gaya membaca tidak mengubah jenis suara: pilih jenis suara lewat **Nama suara**.
- **Durasi**: 30 detik sampai **10 menit**. Di bawah formulir tampil perkiraan jumlah kata, jumlah gambar, dan lama pembuatan gambar di Flow.
  - Video panjang otomatis dibuat bertahap: suara per bagian ±250 kata lalu digabung, dan prompt gambar per 30 scene.
  - Video 10 menit berarti ±140 gambar (±50 menit di Flow). Pilih **Lebih hemat** di Pergantian gambar agar gambar sedikit berkurang.
  - Batas harian gratis Google bisa tercapai pada video panjang. Kalau terhenti, klik **Jalankan otomatis** lagi besoknya; langkah yang sudah selesai tidak diulang.
- **Pergantian gambar**: gambar berganti **per kalimat**, ±0,2 dtk sebelum kalimat diucapkan, dan prompt gambar dibuat sesuai isi kalimat itu. Kalimat sangat pendek (di bawah 1,5 dtk) digabung dengan kalimat sesudahnya.
  - **Tiap kalimat** (bawaan): kalimat lebih dari ±6 dtk dibelah di koma menjadi 2 gambar.
  - **Lebih hemat**: kalimat baru dibelah bila lebih dari ±8 dtk, jadi gambar sedikit lebih sedikit (cocok untuk video panjang).
  - Rata-rata ±1 gambar per 4–5 dtk (video 1 menit ≈ 14 gambar). Jumlah pastinya mengikuti banyaknya kalimat di naskah.
- **Subtitle** selalu **per kalimat** (kalimat panjang dibelah per ±12 kata, maksimal 2 baris di layar). Tidak ada pilihan jumlah kata lagi.
  - **Per kalimat**: satu kalimat utuh per subtitle. Kalimat lebih dari ±12 kata dibelah seimbang (di koma bila ada), dan setiap subtitle dijaga maksimal **2 baris** di layar.
  - Gaya bawaan untuk proyek baru: **Sorot Kata** (bisa diganti di bagian Render).

## Kalau ada masalah
| Gejala | Penyebab & solusi |
|---|---|
| Label "Program lokal mati" | `Mulai Server.command` belum dijalankan atau Terminal-nya tertutup |
| "Kotak … tidak muncul" | halaman Google belum login, lambat, atau tampilannya berubah; coba lagi; kalau terus gagal, tampilan Google berubah dan kode perlu disesuaikan |
| Gambar gagal di satu scene | klik **Buat ulang** di scene itu, atau unggah gambar sendiri |
| Flow membalas dengan teks, bukan gambar | ubah prompt scene agar lebih jelas, lalu **Buat ulang** |
| Suara terpotong untuk naskah panjang | buat durasi lebih pendek, atau unggah suara sendiri |

## Catatan
- Setiap pemakaian menambah riwayat chat di AI Studio dan satu proyek baru di Flow.
- Batas harian gratis dari Google tetap berlaku (jumlah gambar Flow dan suara AI Studio per hari belum diketahui).
- Tampilan situs Google bisa berubah sewaktu-waktu. Bagian yang membaca halaman ada di `extension/lib/aistudio.js` dan `extension/lib/flow.js`.
