// Preset gaya visual, gaya narasi, dan gaya subtitle.
// prompt: potongan gaya yang ditempel di depan setiap prompt gambar (bahasa Inggris, karena model gambar paling paham).
// Gambar contoh tiap gaya ada di extension/styles/<id>.jpg.

export const STYLES = {
  'kartun-hangat': {
    name: 'Kartun Hangat',
    hint: 'Cerita rakyat, dongeng',
    prompt:
      'Warm hand-painted animated film still, soft painterly textures, gentle cinematic lighting, rich warm color palette, storybook atmosphere',
  },
  stickman: {
    name: 'Stickman',
    hint: 'Edukasi, motivasi, psikologi',
    prompt:
      'Minimalist 2D illustration, black round-headed stickman characters with simple white eyes, clean flat background with soft warm lighting, simple shapes',
  },
  'realis-sinematik': {
    name: 'Realis Sinematik',
    hint: 'Sejarah, dokumenter',
    prompt:
      'Cinematic photorealistic film still, dramatic natural lighting, shallow depth of field, 35mm lens, color graded, highly detailed',
  },
  anime: {
    name: 'Anime',
    hint: 'Fiksi, drama',
    prompt:
      'Anime film style illustration, detailed painted background, vibrant colors, soft lighting, high quality hand-drawn look',
  },
  '3d-kartun': {
    name: '3D Kartun Lembut',
    hint: 'Anak-anak, cerita ringan',
    prompt:
      // Kalimat "3D animated movie style" ditolak Flow (dianggap melanggar kebijakan), jadi pakai gaya clay/diorama.
      'Stylized 3D clay render, soft rounded shapes, cute miniature diorama look, bright pastel colors, soft studio lighting',
  },
  'cat-air': {
    name: 'Cat Air',
    hint: 'Kisah sedih, renungan',
    prompt:
      'Delicate watercolor painting, soft bleeding washes of color, visible paper texture, loose brush strokes, gentle pastel palette, emotional mood',
  },
  noir: {
    name: 'Noir Hitam-Putih',
    hint: 'Misteri, kriminal, horor',
    prompt:
      'Black and white film noir illustration, high contrast, deep shadows, dramatic hard lighting, grainy texture, mysterious atmosphere',
  },
  doodle: {
    name: 'Doodle 2D',
    hint: 'Penjelasan, tips, fakta',
    prompt:
      'Hand-drawn 2D doodle illustration, black marker outlines with simple flat color fills, white paper background, playful sketchy style',
  },
  'flat': {
    name: 'Ilustrasi Flat',
    hint: 'Bisnis, teknologi, berita',
    prompt:
      'Modern flat vector illustration, clean geometric shapes, limited harmonious color palette, subtle gradients, no outlines, editorial style',
  },
  ukiran: {
    name: 'Ukiran Vintage',
    hint: 'Sejarah kuno, legenda',
    prompt:
      'Vintage engraving illustration, fine cross-hatching line work, sepia toned aged paper, antique book print style, detailed etching',
  },
  siluet: {
    name: 'Siluet Minimalis',
    hint: 'Motivasi, kutipan, horor halus',
    prompt:
      'Minimalist silhouette art, dark figures and shapes against a glowing gradient sky, strong backlight, simple composition, atmospheric',
  },
};

// Subjek yang sama untuk semua gambar contoh, supaya perbedaan gaya mudah dibandingkan.
export const SAMPLE_SUBJECT = 'an old man sitting on the porch of a wooden house at dusk';

export const NARRATION_STYLES = {
  santai: { name: 'Santai ngobrol', hint: 'gaya santai seperti ngobrol dengan teman, kalimat pendek, sapaan akrab' },
  misteri: { name: 'Misteri menegangkan', hint: 'gaya misteri yang menegangkan, membangun rasa penasaran, ada jeda dramatis' },
  edukasi: { name: 'Edukasi', hint: 'gaya menjelaskan yang jelas dan runtut, fakta menarik, mudah dipahami' },
  dongeng: { name: 'Dongeng', hint: 'gaya mendongeng yang hangat, alur cerita jelas dari awal sampai akhir' },
};

export const LANGUAGES = {
  id: 'Bahasa Indonesia',
  en: 'English',
};

// Kecepatan bicara rata-rata untuk memperkirakan jumlah kata naskah.
export const WORDS_PER_MINUTE = 150;

// ---------- Subtitle ----------

export const SUBTITLE_STYLES = {
  klasik: { name: 'Klasik', hint: 'Putih, garis tepi hitam' },
  kotak: { name: 'Kotak Gelap', hint: 'Teks putih di kotak hitam transparan' },
  kuning: { name: 'Kuning Tebal', hint: 'Kuning, garis tepi tebal' },
  sorot: { name: 'Sorot Kata', hint: 'Kata yang diucapkan berganti warna', animated: true },
  pop: { name: 'Muncul Pop', hint: 'Muncul dengan efek membesar', animated: true },
  minimalis: { name: 'Minimalis', hint: 'Tipis, kecil, tanpa kapital' },
};

export const SUBTITLE_FONTS = {
  montserrat: { name: 'Montserrat', family: 'Montserrat' },
  'arial-rounded': { name: 'Arial Rounded', family: 'Arial Rounded MT Bold' },
  futura: { name: 'Futura', family: 'Futura' },
  avenir: { name: 'Avenir Next', family: 'Avenir Next' },
  impact: { name: 'Impact', family: 'Impact' },
  georgia: { name: 'Georgia', family: 'Georgia' },
  helvetica: { name: 'Helvetica', family: 'Helvetica Neue' },
};

export const SUBTITLE_DEFAULTS = {
  subtitleStyle: 'klasik',
  subtitleFont: 'montserrat',
  subtitlePosition: 'bawah', // atas | tengah | bawah
  subtitleSize: 'sedang', // kecil | sedang | besar
  subtitleUppercase: true,
};
