import { api, fileUrl, SERVER } from './lib/api.js';
import * as studio from './lib/aistudio.js';
import * as flow from './lib/flow.js';
import * as youtube from './lib/youtube.js';
import { dataUrlToBlob, sleep } from './lib/tabs.js';
import { splitScript, concatWavs } from './lib/wav.js';

const $ = (id) => document.getElementById(id);
const state = { id: null, data: null, busy: false, stop: false, presets: null, newStyle: 'kartun-hangat' };
const SUB_FIELDS = ['subtitleStyle', 'subtitleFont', 'subtitlePosition', 'subtitleSize', 'subtitleUppercase'];

// ---------- Log & status ----------
function log(msg, isError = false) {
  const line = document.createElement('div');
  if (isError) line.className = 'err';
  line.textContent = `${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}  ${msg}`;
  $('log').prepend(line);
}

function setStep(id, status) {
  const el = $(id);
  el.classList.toggle('done', status === 'done');
  el.classList.toggle('busy', status === 'busy');
}

/** Jalankan satu tugas dengan penanda sibuk dan penanganan galat. */
async function task(name, fn) {
  if (state.busy) return log('Masih ada proses berjalan, tunggu sebentar.', true);
  state.busy = true;
  state.stop = false;
  setButtons(true);
  try {
    await fn();
  } catch (err) {
    log(`${name}: ${err.message}`, true);
  } finally {
    state.busy = false;
    setButtons(false);
    if (state.id) await refresh();
  }
}

function setButtons(busy) {
  document.querySelectorAll('button').forEach((b) => {
    if (b.id !== 'btn-stop') b.disabled = busy;
  });
  $('btn-stop').hidden = !busy;
}

function checkStop() {
  if (state.stop) throw new Error('Dihentikan');
}

// ---------- Awal ----------
async function init() {
  try {
    const h = await api.health();
    $('server-status').textContent = h.whisperModel ? 'Program lokal aktif' : 'Model Whisper hilang';
    $('server-status').className = `pill ${h.whisperModel ? 'ok' : 'bad'}`;
  } catch (err) {
    $('server-status').textContent = 'Program lokal mati';
    $('server-status').className = 'pill bad';
    log(err.message, true);
    return;
  }
  const presets = await api.presets();
  state.presets = presets;
  fill($('narration'), presets.narrations);
  fill($('language'), presets.languages);
  fill($('subtitleFont'), presets.subtitleFonts);
  renderStyleGallery();
  await fillVoiceSelect($('voiceName'), '');
  const { youtubeChannel } = await chrome.storage.local.get('youtubeChannel');
  $('yt-channel').value = youtubeChannel || '';
  await loadProjectList();
  const { lastProject } = await chrome.storage.local.get('lastProject');
  if (lastProject) await openProject(lastProject).catch(() => {});
}

function fill(select, items) {
  select.innerHTML = items.map((i) => `<option value="${i.id}">${escapeHtml(i.name)}</option>`).join('');
}

async function loadProjectList() {
  const list = await api.projects();
  $('project-select').innerHTML =
    '<option value="">— Proyek baru —</option>' +
    list.map((p) => `<option value="${p.id}">${escapeHtml(p.title)}</option>`).join('');
  if (state.id) $('project-select').value = state.id;
}

$('project-select').addEventListener('change', async (e) => {
  if (e.target.value) await openProject(e.target.value);
  else {
    state.id = null;
    $('workspace').hidden = true;
    $('new-project').hidden = false;
    chrome.storage.local.remove('lastProject');
  }
});

async function openProject(id) {
  state.id = id;
  await chrome.storage.local.set({ lastProject: id });
  $('project-select').value = id;
  $('new-project').hidden = true;
  $('workspace').hidden = false;
  await refresh();
}

// ---------- Proyek baru ----------
$('btn-titles').addEventListener('click', () => task('Kembangkan judul', async () => {
  const idea = $('idea').value.trim();
  if (!idea) throw new Error('Isi ide video dulu');
  log('Meminta pilihan judul ke AI Studio…');
  const { prompt } = await api.titlePrompt(idea, $('language').value);
  const reply = await studio.chat(prompt, log);
  const { titles } = await api.parseTitles(reply);
  $('title-options').innerHTML = '';
  for (const t of titles) {
    const b = document.createElement('button');
    b.className = 'ghost';
    b.textContent = t;
    b.onclick = () => ($('title').value = t);
    $('title-options').append(b);
  }
  if (!$('title').value) $('title').value = titles[0] || '';
  log(`${titles.length} pilihan judul siap. Klik salah satu.`);
}));

$('btn-create').addEventListener('click', () => task('Buat proyek', async () => {
  const title = $('title').value.trim() || $('idea').value.trim();
  if (!title) throw new Error('Isi judul atau ide dulu');
  const p = await api.createProject({
    title,
    idea: $('idea').value.trim(),
    aspect: $('aspect').value,
    durationSec: Number($('duration').value),
    style: state.newStyle,
    narration: $('narration').value,
    language: $('language').value,
    sceneSec: Number($('sceneSec').value),
    subtitleWords: 'kalimat',
    // Bonus: subtitle per kalimat paling enak dibaca dengan gaya Sorot Kata.
    subtitleStyle: 'sorot',
    voiceName: $('voiceName').value,
    voiceStyle: $('voiceStyle').value.trim(),
  });
  log(`Proyek dibuat: ${p.title}`);
  await loadProjectList();
  state.id = p.id;
  await chrome.storage.local.set({ lastProject: p.id });
  $('project-select').value = p.id;
  $('new-project').hidden = true;
  $('workspace').hidden = false;
}));

// ---------- Tampilan proyek ----------
async function refresh() {
  const data = await api.project(state.id);
  state.data = data;
  const { project, scenes, files, render } = data;
  $('ws-title').textContent = project.title;
  const styleName = state.presets?.styles.find((s) => s.id === project.style)?.name || project.style;
  $('ws-meta').textContent = `${project.aspect} · ±${project.durationSec} dtk · ${styleName}`;
  renderSubtitleControls(project);
  if (document.activeElement !== $('script')) $('script').value = project.script || '';
  if (document.activeElement !== $('voiceStyleEdit')) $('voiceStyleEdit').value = project.voiceStyle || '';
  await fillVoiceSelect($('voiceNameEdit'), project.voiceName || '');
  if (document.activeElement !== $('character')) $('character').value = project.character || '';
  $('musicVolume').value = project.musicVolume ?? 0.15;

  setStep('st-script', project.script ? 'done' : '');
  setStep('st-voice', files.voiceClean && project.stages.scenes ? 'done' : '');
  const withImg = scenes.filter((s) => s.image).length;
  setStep('st-images', scenes.length && withImg === scenes.length ? 'done' : '');
  setStep('st-render', files.video ? 'done' : '');

  const clean = project.stages.clean;
  $('voice-info').textContent = files.voiceClean
    ? `Durasi ${fmt(clean?.before)} → ${fmt(clean?.after)} setelah potong jeda (−${(clean?.removed || 0).toFixed(1)} dtk). ` +
      (project.stages.scenes ? `${project.stages.scenes.scenes} scene.` : '')
    : files.voiceRaw ? 'Suara ada, belum diolah.' : 'Belum ada suara.';
  $('voice-audio').hidden = !files.voiceClean;
  if (files.voiceClean) {
    const src = fileUrl(state.id, `audio/voice_clean.wav?t=${clean?.at || ''}`);
    if ($('voice-audio').dataset.src !== src) ($('voice-audio').src = src), ($('voice-audio').dataset.src = src);
  }

  const withPrompt = scenes.filter((s) => s.prompt).length;
  $('scene-info').textContent = scenes.length
    ? `${scenes.length} scene · ${withPrompt} punya prompt · ${withImg} punya gambar`
    : 'Scene muncul setelah suara diolah.';
  renderScenes(scenes, project);

  $('music-info').textContent = files.music ? 'Musik terpasang' : '';
  $('link-video').hidden = !files.video;
  $('link-srt').hidden = !files.video;
  const stamp = project.stages.render?.at || '';
  $('link-video').href = fileUrl(state.id, `output/video.mp4?t=${stamp}`);
  $('link-srt').href = fileUrl(state.id, 'output/video.srt');
  if (render?.status === 'done') $('render-info').textContent = `Selesai dalam ${render.seconds?.toFixed(0)} dtk.`;
  await refreshThumb().catch((err) => log(`Thumbnail: ${err.message}`, true));
  await refreshYoutube().catch((err) => log(`YouTube: ${err.message}`, true));
}

function renderScenes(scenes, project) {
  const box = $('scenes');
  const focused = document.activeElement?.dataset?.index;
  box.innerHTML = '';
  for (const s of scenes) {
    const el = document.createElement('div');
    el.className = 'scene';
    const thumb = s.image
      ? `<img class="thumb" src="${fileUrl(state.id, `images/${s.image}`)}?t=${Date.now()}" />`
      : `<div class="thumb">#${s.index}</div>`;
    el.innerHTML = `${thumb}
      <div>
        <div class="nar">#${s.index} · ${fmt(s.start)}–${fmt(s.end)} · ${escapeHtml(s.narration)}</div>
        <textarea rows="2" data-index="${s.index}" placeholder="prompt gambar">${escapeHtml(s.prompt || '')}</textarea>
        <div class="actions">
          <button data-act="regen">Buat ulang</button>
          <label class="file">unggah<input type="file" accept="image/*" /></label>
        </div>
      </div>`;
    const ta = el.querySelector('textarea');
    ta.addEventListener('change', () => api.updateScene(state.id, s.index, { prompt: ta.value }).then(() => log(`Prompt scene ${s.index} disimpan`)));
    el.querySelector('[data-act=regen]').addEventListener('click', () =>
      task(`Gambar scene ${s.index}`, () => makeImages([s.index])));
    el.querySelector('input[type=file]').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      await api.upload(state.id, 'image', f, `?index=${s.index}&name=${encodeURIComponent(f.name)}`);
      log(`Gambar scene ${s.index} diunggah`);
      refresh();
    });
    box.append(el);
  }
  if (focused) box.querySelector(`textarea[data-index="${focused}"]`)?.focus();
}

// ---------- Langkah 1: naskah ----------
async function writeScript() {
  log('Menulis naskah di AI Studio…');
  setStep('st-script', 'busy');
  const { prompt } = await api.scriptPrompt(state.id);
  const reply = await studio.chat(prompt, log);
  const p = await api.parseScript(state.id, reply);
  log(`Naskah jadi: ${p.script.split(/\s+/).length} kata.`);
}
$('btn-script').addEventListener('click', () => task('Naskah', writeScript));
$('btn-save-script').addEventListener('click', () => task('Simpan naskah', async () => {
  await api.update(state.id, { script: $('script').value, character: $('character').value });
  log('Naskah disimpan.');
}));

// ---------- Daftar suara AI Studio ----------
// Disimpan di ekstensi (chrome.storage.local.aistudioVoices), berlaku untuk semua proyek.
async function fillVoiceSelect(select, current) {
  const { aistudioVoices = [] } = await chrome.storage.local.get('aistudioVoices');
  const opt = (v) => `<option value="${escapeHtml(v.name)}">${escapeHtml(v.name)}${v.desc ? ` — ${escapeHtml(v.desc)}` : ''}</option>`;
  const group = (g, label) => {
    const list = aistudioVoices.filter((v) => v.gender === g);
    return list.length ? `<optgroup label="${label}">${list.map(opt).join('')}</optgroup>` : '';
  };
  let html = '<option value="">Bawaan AI Studio</option>' + group('pria', 'Pria') + group('wanita', 'Wanita');
  if (!aistudioVoices.length) html += '<option value="" disabled>— Daftar belum dimuat: klik tombol ↻ di samping —</option>';
  if (current && !aistudioVoices.some((v) => v.name.toLowerCase() === current.toLowerCase())) {
    html += `<option value="${escapeHtml(current)}">${escapeHtml(current)}</option>`;
  }
  if (select.dataset.html !== html) {
    select.innerHTML = html;
    select.dataset.html = html;
  }
  const match = [...select.options].find((o) => o.value.toLowerCase() === current.toLowerCase());
  select.value = match ? match.value : '';
}

async function refreshVoiceList() {
  const voices = await studio.listVoices(log);
  await chrome.storage.local.set({ aistudioVoices: voices });
  log(`${voices.length} suara AI Studio dimuat (${voices.filter((v) => v.gender === 'pria').length} pria, ${voices.filter((v) => v.gender === 'wanita').length} wanita).`);
  await fillVoiceSelect($('voiceName'), $('voiceName').value);
  if (state.id) await fillVoiceSelect($('voiceNameEdit'), state.data?.project.voiceName || '');
}
$('btn-voices').addEventListener('click', () => task('Daftar suara', refreshVoiceList));
$('btn-voices-edit').addEventListener('click', () => task('Daftar suara', refreshVoiceList));
$('voiceNameEdit').addEventListener('change', async (e) => {
  await api.update(state.id, { voiceName: e.target.value });
  log(`Nama suara: ${e.target.value || 'bawaan AI Studio'}.`);
  await refresh();
});
$('voiceStyleEdit').addEventListener('change', async (e) => {
  await api.update(state.id, { voiceStyle: e.target.value.trim() });
  log('Gaya membaca disimpan.');
  await refresh();
});

// ---------- Langkah 2: suara ----------
async function makeVoice() {
  const { project } = state.data;
  if (!project.script) throw new Error('Naskah belum ada');
  setStep('st-voice', 'busy');
  // Naskah panjang dibuat per bagian (±250 kata) lalu digabung, agar tidak gagal/terpotong.
  const parts = splitScript(project.script, 250);
  const buffers = [];
  // Semua bagian wajib memakai suara yang sama. Bila kolom suara kosong, suara bawaan yang
  // dipakai bagian 1 dikunci untuk bagian berikutnya.
  let voice = project.voiceName || '';
  for (let i = 0; i < parts.length; i++) {
    checkStop();
    log(parts.length > 1 ? `Membuat suara bagian ${i + 1}/${parts.length} di AI Studio…` : 'Membuat suara di AI Studio…');
    let dataUrl;
    try {
      dataUrl = await studio.speech({ text: parts[i], style: project.voiceStyle, voice }, log);
    } catch (err) {
      log(`Bagian ${i + 1} gagal: ${err.message}. Mencoba sekali lagi…`, true);
      await sleep(3000);
      dataUrl = await studio.speech({ text: parts[i], style: project.voiceStyle, voice }, log);
    }
    if (!voice && studio.lastUsedVoice) voice = studio.lastUsedVoice;
    buffers.push(await (await dataUrlToBlob(dataUrl)).arrayBuffer());
  }
  const blob = parts.length > 1 ? concatWavs(buffers) : new Blob([buffers[0]], { type: 'audio/wav' });
  await api.upload(state.id, 'voice', blob);
  log(`Suara diterima (${(blob.size / 1e6).toFixed(1)} MB).`);
  await processVoice();
}

async function processVoice() {
  log('Memotong jeda…');
  const c = await api.clean(state.id);
  log(`Jeda dipotong: ${fmt(c.before)} → ${fmt(c.after)}.`);
  log('Membuat transkrip dan scene (Whisper)…');
  const t = await api.transcribe(state.id);
  log(`${t.words} kata, ${t.scenes} scene.`);
}
$('btn-voice').addEventListener('click', () => task('Suara', async () => {
  await refresh();
  await makeVoice();
}));
$('voice-file').addEventListener('change', (e) => task('Unggah suara', async () => {
  const f = e.target.files[0];
  if (!f) return;
  await api.upload(state.id, 'voice', f, `?name=${encodeURIComponent(f.name)}`);
  log(`Suara diunggah: ${f.name}`);
  await processVoice();
  e.target.value = '';
}));

// ---------- Langkah 3: prompt & gambar ----------
async function writePrompts() {
  // Bertahap per 30 scene; batch yang gagal dicoba sekali lagi.
  let failures = 0;
  while (true) {
    checkStop();
    const batch = await api.scenesPrompt(state.id, 30);
    if (!batch.prompt) break;
    log(`Menulis prompt gambar scene ${batch.indexes[0]}–${batch.indexes.at(-1)} (sisa ${batch.remaining} dari ${batch.total})…`);
    const before = batch.remaining;
    try {
      const reply = await studio.chat(batch.prompt, log);
      await api.parseScenes(state.id, reply);
    } catch (err) {
      log(`Gagal: ${err.message}`, true);
    }
    const after = (await api.scenesPrompt(state.id, 1)).remaining;
    if (after >= before) {
      if (++failures >= 2) throw new Error(`Prompt scene ${batch.indexes[0]}–${batch.indexes.at(-1)} gagal dibuat. Coba lagi.`);
    } else {
      failures = 0;
    }
  }
  log('Semua scene sudah punya prompt.');
}
$('btn-prompts').addEventListener('click', () => task('Prompt scene', writePrompts));

async function makeImages(onlyIndexes) {
  const { project } = (state.data = await api.project(state.id));
  const queue = await api.imageQueue(state.id, Boolean(onlyIndexes));
  const items = onlyIndexes ? queue.items.filter((i) => onlyIndexes.includes(i.index)) : queue.items;
  if (!items.length) return log('Semua scene sudah punya gambar.');
  setStep('st-images', 'busy');
  const { tabId, url } = await flow.openProject(project.flowUrl, log);
  if (url !== project.flowUrl) await api.update(state.id, { flowUrl: url });
  try {
    let n = 0;
    for (const item of items) {
      checkStop();
      n++;
      log(`Gambar scene ${item.index} (${n}/${items.length})…`);
      let dataUrl;
      try {
        dataUrl = await flow.generateImage(tabId, item.prompt, queue.aspect, log);
      } catch (err) {
        log(`Scene ${item.index} gagal: ${err.message}. Mencoba sekali lagi…`, true);
        await sleep(3000);
        dataUrl = await flow.generateImage(tabId, item.prompt, queue.aspect, log);
      }
      const blob = await dataUrlToBlob(dataUrl);
      await api.upload(state.id, 'image', blob, `?index=${item.index}`);
      if (n % 3 === 0 || n === items.length) await refresh();
      await sleep(1500); // jeda kecil agar tidak membanjiri Flow
    }
    log('Semua gambar selesai.');
  } finally {
    await flow.release(tabId);
  }
}
$('btn-images').addEventListener('click', () => task('Gambar', () => makeImages()));

// ---------- Langkah 4: render ----------
$('music-file').addEventListener('change', (e) => task('Unggah musik', async () => {
  const f = e.target.files[0];
  if (!f) return;
  await api.upload(state.id, 'music', f, `?name=${encodeURIComponent(f.name)}`);
  log(`Musik diunggah: ${f.name}`);
  e.target.value = '';
}));
$('musicVolume').addEventListener('change', () => api.update(state.id, { musicVolume: Number($('musicVolume').value) }));

async function renderVideo() {
  setStep('st-render', 'busy');
  await api.render(state.id);
  log('Render dimulai…');
  while (true) {
    await sleep(1000);
    const s = await api.renderStatus(state.id);
    $('render-bar').style.width = `${Math.round((s.progress || 0) * 100)}%`;
    $('render-info').textContent = s.message || '';
    if (s.status === 'done') {
      log(`Video selesai (${fmt(s.result.duration)}).${s.result.missingImages.length ? ` Scene tanpa gambar: ${s.result.missingImages.join(', ')}` : ''}`);
      return;
    }
    if (s.status === 'error') throw new Error(s.message);
  }
}
$('btn-render').addEventListener('click', () => task('Render', renderVideo));

// ---------- Jalankan otomatis ----------
$('btn-auto').addEventListener('click', () => task('Otomatis', async () => {
  await refresh();
  if (!state.data.project.script) await writeScript();
  checkStop();
  await refresh();
  if (!state.data.files.voiceClean || !state.data.project.stages.scenes) {
    if (state.data.files.voiceRaw && !state.data.files.voiceClean) await processVoice();
    else await makeVoice();
  }
  checkStop();
  await refresh();
  if (state.data.scenes.some((s) => !s.prompt)) await writePrompts();
  checkStop();
  await makeImages();
  checkStop();
  await renderVideo();
  log('Selesai! Klik "Buka video". Thumbnail dan unggah YouTube dibuat lewat tombolnya masing-masing.');
}));
$('btn-stop').addEventListener('click', () => {
  state.stop = true;
  log('Akan berhenti setelah langkah yang sedang berjalan.');
});

// ---------- Thumbnail ----------
async function refreshThumb() {
  if (!state.id || !state.data) return;
  const { project } = state.data;
  const t = await api.thumb(state.id);
  state.thumb = t;
  const c = t.choice;
  const portrait = project.aspect === '9:16';
  const square = project.aspect === '1:1';
  const stamp = encodeURIComponent(JSON.stringify([t.images, t.texts]).length + (t.saved?.at || ''));
  const prevUrl = (over = {}) => {
    const q = new URLSearchParams({ ...c, ...over, v: stamp });
    return `${SERVER}/api/projects/${state.id}/thumbnail/preview?${q}`;
  };

  setStep('st-thumb', t.saved ? 'done' : '');
  const have = t.images.filter(Boolean).length;
  $('thumb-info').textContent = t.texts.length
    ? `${t.texts.length} ide teks · ${have}/3 gambar latar`
    : 'Belum ada ide thumbnail. Dibuat otomatis setelah gambar scene, atau klik tombol di atas.';

  // Pratinjau besar
  $('thumb-preview').classList.toggle('portrait', portrait);
  $('thumb-preview').classList.toggle('square', square);
  const big = prevUrl();
  if ($('thumb-preview-img').dataset.src !== big) {
    $('thumb-preview-img').src = big;
    $('thumb-preview-img').dataset.src = big;
  }

  // Gambar latar (3)
  const bgs = $('thumb-bgs');
  bgs.innerHTML = '';
  [1, 2, 3].forEach((i) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `gcard${Number(c.image) === i ? ' on' : ''}`;
    const img = t.images[i - 1]
      ? `<img src="${fileUrl(state.id, `thumbs/${t.images[i - 1]}`)}?v=${stamp}" alt="" />`
      : '';
    card.innerHTML = `<div class="pic${portrait ? ' portrait' : square ? ' square' : ''}">${img}</div>
      <div class="cap"><b>Gambar ${i}</b><span>${t.images[i - 1] ? 'siap' : 'belum ada'}</span></div>`;
    card.onclick = () => saveThumbChoice({ image: i });
    bgs.append(card);
  });

  // Teks (3 pilihan)
  const texts = $('thumb-texts');
  texts.innerHTML = '';
  t.texts.forEach((txt, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ghost${!c.customText && Number(c.text) === i ? ' on' : ''}`;
    b.textContent = txt;
    b.onclick = () => saveThumbChoice({ text: i, customText: '' });
    texts.append(b);
  });
  if (document.activeElement !== $('thumb-custom')) $('thumb-custom').value = c.customText || '';

  // Gaya teks (4) dengan pratinjau kecil
  const styles = $('thumb-styles');
  styles.innerHTML = '';
  for (const s of t.styles) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `gcard${c.style === s.id ? ' on' : ''}`;
    card.innerHTML = `<div class="pic${portrait ? ' portrait' : square ? ' square' : ''}"><img src="${prevUrl({ style: s.id })}" alt="" loading="lazy" /></div>
      <div class="cap"><b>${escapeHtml(s.name)}</b><span>${escapeHtml(s.hint)}</span></div>`;
    card.onclick = () => saveThumbChoice({ style: s.id });
    styles.append(card);
  }
  $('thumb-style-name').textContent = t.styles.find((s) => s.id === c.style)?.name || '';
  $('thumb-position').value = c.position;
  $('thumb-size').value = c.size;

  $('btn-thumb-save').disabled = state.busy || !t.images[Number(c.image) - 1];
  $('link-thumb').hidden = !t.saved;
  if (t.saved) {
    $('link-thumb').href = fileUrl(state.id, `output/${t.saved.file}?t=${encodeURIComponent(t.saved.at)}`);
    $('thumb-saved').textContent = `Tersimpan: ${t.saved.file} (${t.saved.width}×${t.saved.height}, ${(t.saved.bytes / 1e6).toFixed(2)} MB) di folder output proyek.`;
  } else {
    $('thumb-saved').textContent = '';
  }
}

async function saveThumbChoice(patch) {
  try {
    await api.updateThumb(state.id, patch);
    await refreshThumb();
  } catch (err) {
    log(`Thumbnail: ${err.message}`, true);
  }
}

$('thumb-custom').addEventListener('change', (e) => saveThumbChoice({ customText: e.target.value }));
$('thumb-position').addEventListener('change', (e) => saveThumbChoice({ position: e.target.value }));
$('thumb-size').addEventListener('change', (e) => saveThumbChoice({ size: e.target.value }));

async function writeThumbIdeas() {
  log('Menulis ide thumbnail di AI Studio…');
  const { prompt } = await api.thumbPrompt(state.id);
  const reply = await studio.chat(prompt, log);
  const r = await api.parseThumb(state.id, reply);
  log(`Ide thumbnail: ${r.texts.join(' | ')}`);
}

async function makeThumbImages(all = false) {
  const { project } = (state.data = await api.project(state.id));
  const queue = await api.thumbQueue(state.id, all);
  if (!queue.items.length) return log('Gambar latar thumbnail sudah lengkap.');
  const { tabId, url } = await flow.openProject(project.flowUrl, log);
  if (url !== project.flowUrl) await api.update(state.id, { flowUrl: url });
  try {
    for (const item of queue.items) {
      checkStop();
      log(`Gambar latar thumbnail ${item.index}/3…`);
      let dataUrl;
      try {
        dataUrl = await flow.generateImage(tabId, item.prompt, queue.aspect, log);
      } catch (err) {
        log(`Gambar latar ${item.index} gagal: ${err.message}. Mencoba sekali lagi…`, true);
        await sleep(3000);
        dataUrl = await flow.generateImage(tabId, item.prompt, queue.aspect, log);
      }
      await api.upload(state.id, 'thumb', await dataUrlToBlob(dataUrl), `?index=${item.index}`);
      await refreshThumb();
      await sleep(1500);
    }
    log('Gambar latar thumbnail selesai. Pilih gambar dan teks, lalu klik "Simpan thumbnail".');
  } finally {
    await flow.release(tabId);
  }
}

$('btn-thumb-ideas').addEventListener('click', () => task('Ide thumbnail', writeThumbIdeas));
$('btn-thumb-images').addEventListener('click', () => task('Gambar latar thumbnail', async () => {
  const t = await api.thumb(state.id);
  if (!t.texts.length) {
    try {
      await writeThumbIdeas();
    } catch (err) {
      if (state.stop) throw err;
      // AI Studio menolak/macet: pakai judul dan prompt scene agar gambar latar tetap bisa dibuat.
      log(`Ide thumbnail dari AI Studio gagal (${err.message}). Memakai judul dan prompt scene.`, true);
      const r = await api.thumbFallback(state.id);
      log(`Ide thumbnail: ${r.texts.join(' | ')}`);
    }
  }
  // Bila ketiganya sudah ada, tombol ini membuat ulang semuanya.
  await makeThumbImages(t.images.every(Boolean));
}));
$('btn-thumb-save').addEventListener('click', () => task('Simpan thumbnail', async () => {
  const r = await api.saveThumb(state.id);
  log(`Thumbnail disimpan: ${r.file} (${r.width}×${r.height}).`);
}));

// ---------- YouTube ----------
async function refreshYoutube() {
  if (!state.id) return;
  const y = await api.youtube(state.id);
  state.youtube = y;
  const keep = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  keep('yt-title', y.title);
  keep('yt-description', y.description);
  keep('yt-tags', y.tags.join(', '));
  $('yt-visibility').value = y.visibility;
  keep('yt-schedule', y.scheduleAt);
  $('yt-schedule-wrap').hidden = y.visibility !== 'schedule';
  $('yt-title-count').textContent = `${$('yt-title').value.length}/100`;
  setStep('st-youtube', y.uploaded ? 'done' : '');
  $('link-yt').hidden = !y.uploaded?.url;
  if (y.uploaded?.url) $('link-yt').href = y.uploaded.url;
  const vis = { private: 'Pribadi', unlisted: 'Tidak publik', public: 'Publik', schedule: 'Dijadwalkan' };
  $('yt-info').textContent = y.uploaded
    ? `Sudah diunggah ${new Date(y.uploaded.at).toLocaleString('id-ID')} (${vis[y.uploaded.visibility] || y.uploaded.visibility}).`
    : !y.files.video ? 'Render video dulu sebelum mengunggah.' : !y.files.thumbnail ? 'Thumbnail belum disimpan; video tetap bisa diunggah tanpa thumbnail.' : '';
}

const saveYoutube = (patch) => api.updateYoutube(state.id, patch).then(refreshYoutube).catch((err) => log(err.message, true));
$('yt-channel').addEventListener('change', async (e) => {
  const v = e.target.value.trim();
  if (v && !youtube.channelId(v)) log('Alamat channel harus berisi ID channel (diawali UC…). Salin dari alamat YouTube Studio.', true);
  await chrome.storage.local.set({ youtubeChannel: v });
  log('Channel YouTube disimpan.');
});
$('yt-title').addEventListener('input', () => ($('yt-title-count').textContent = `${$('yt-title').value.length}/100`));
$('yt-title').addEventListener('change', (e) => saveYoutube({ title: e.target.value }));
$('yt-description').addEventListener('change', (e) => saveYoutube({ description: e.target.value }));
$('yt-tags').addEventListener('change', (e) => saveYoutube({ tags: e.target.value.split(',') }));
$('yt-visibility').addEventListener('change', (e) => saveYoutube({ visibility: e.target.value }));
$('yt-schedule').addEventListener('change', (e) => saveYoutube({ scheduleAt: e.target.value }));

async function writeYoutubeMeta() {
  log('Menulis judul, deskripsi, dan tag YouTube di AI Studio…');
  const { prompt } = await api.youtubePrompt(state.id);
  const reply = await studio.chat(prompt, log);
  const y = await api.parseYoutube(state.id, reply);
  log(`Judul YouTube: ${y.title}`);
}
$('btn-yt-meta').addEventListener('click', () => task('Judul YouTube', writeYoutubeMeta));

let uploadConfirmAt = 0;
$('btn-yt-upload').addEventListener('click', () => task('Unggah YouTube', async () => {
  // Simpan isian yang mungkin belum tersimpan (kolom yang masih aktif).
  await api.updateYoutube(state.id, {
    title: $('yt-title').value, description: $('yt-description').value, tags: $('yt-tags').value.split(','),
    visibility: $('yt-visibility').value, scheduleAt: $('yt-schedule').value,
  });
  const y = await api.youtube(state.id);
  const { youtubeChannel } = await chrome.storage.local.get('youtubeChannel');
  if (!youtube.channelId(youtubeChannel)) throw new Error('Isi dulu kolom "Channel YouTube" dengan alamat YouTube Studio channel Anda');
  if (!y.files.video) throw new Error('Video belum dirender');
  if (!y.title.trim()) throw new Error('Judul YouTube masih kosong. Klik "Buat judul & deskripsi" atau isi sendiri');
  if (y.uploaded && Date.now() - uploadConfirmAt > 8000) {
    uploadConfirmAt = Date.now();
    throw new Error('Video ini sudah pernah diunggah. Klik "Unggah ke YouTube" sekali lagi dalam 8 detik bila memang ingin mengunggah ulang');
  }
  const r = await youtube.upload({
    channelUrl: youtubeChannel,
    videoPath: y.files.video,
    thumbPath: y.files.thumbnail,
    title: y.title,
    description: y.description,
    tags: y.tags,
    visibility: y.visibility,
    scheduleAt: y.scheduleAt,
  }, log);
  await api.updateYoutube(state.id, { uploaded: { url: r.url, at: new Date().toISOString(), visibility: y.visibility } });
  log(`Selesai diunggah ke YouTube${r.url ? `: ${r.url}` : ''}.`);
}));

// ---------- Perkiraan ukuran video ----------
function updateEstimate() {
  const sec = Number($('duration').value);
  const sceneSec = Number($('sceneSec').value);
  const words = Math.round((sec / 60) * 150);
  // Gambar berganti per kalimat. Rata-rata ±4,3 dtk per gambar (±4,6 dtk bila "Lebih hemat"),
  // diukur dari naskah AI Studio; jumlah sebenarnya mengikuti banyaknya kalimat di naskah.
  const images = Math.round(sec / (sceneSec >= 5 ? 4.6 : 4.3));
  const minutes = Math.round((images * 22) / 60); // ±22 dtk per gambar di Flow
  const voiceParts = Math.max(1, Math.ceil(words / 250));
  $('estimate').textContent =
    `Perkiraan: ±${words} kata, ±${images} gambar, tergantung jumlah kalimat (±${minutes} menit di Flow)` +
    (voiceParts > 1 ? `, suara dibuat dalam ${voiceParts} bagian.` : '.') +
    (images > 120 && sceneSec < 5 ? ' Tip: pilih "Lebih hemat" agar gambar sedikit berkurang.' : '');
}
$('duration').addEventListener('change', updateEstimate);
$('sceneSec').addEventListener('change', updateEstimate);
updateEstimate();

// ---------- Hapus proyek ----------
// Dua langkah: klik pertama meminta konfirmasi, klik kedua (dalam 5 detik) menghapus.
let deleteTimer = null;
function disarmDelete() {
  clearTimeout(deleteTimer);
  deleteTimer = null;
  $('btn-delete').classList.remove('armed');
  $('btn-delete').textContent = 'Hapus proyek';
  $('delete-hint').textContent = '';
}

$('btn-delete').addEventListener('click', () => {
  if (!state.id) return;
  if (!deleteTimer) {
    $('btn-delete').classList.add('armed');
    $('btn-delete').textContent = 'Klik lagi untuk menghapus';
    $('delete-hint').textContent = 'Proyek dipindah ke Trash Mac.';
    deleteTimer = setTimeout(disarmDelete, 5000);
    return;
  }
  disarmDelete();
  task('Hapus proyek', async () => {
    const id = state.id;
    const r = await api.deleteProject(id);
    log(r.location === 'trash'
      ? `Proyek "${r.title}" dipindah ke Trash. Bisa dikembalikan dari Trash selama belum dikosongkan.`
      : `Proyek "${r.title}" dipindah ke ${r.path}.`);
    state.id = null;
    state.data = null;
    await chrome.storage.local.remove('lastProject');
    $('workspace').hidden = true;
    $('new-project').hidden = false;
    await loadProjectList();
    $('project-select').value = '';
  });
});

// ---------- Galeri gaya visual ----------
function renderStyleGallery() {
  const box = $('style-gallery');
  box.innerHTML = '';
  for (const s of state.presets.styles) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `gcard${s.id === state.newStyle ? ' on' : ''}`;
    card.innerHTML = `<div class="pic"><img src="styles/${s.id}.jpg" alt="" loading="lazy" /></div>
      <div class="cap"><b>${escapeHtml(s.name)}</b><span>${escapeHtml(s.hint || '')}</span></div>`;
    card.onclick = () => {
      state.newStyle = s.id;
      renderStyleGallery();
    };
    box.append(card);
  }
  $('style-name').textContent = state.presets.styles.find((s) => s.id === state.newStyle)?.name || '';
}

// ---------- Gaya subtitle ----------
function subSettings(project) {
  const d = state.presets.subtitleDefaults;
  const o = {};
  for (const k of SUB_FIELDS) o[k] = project[k] ?? d[k];
  o.subtitleUppercase = String(o.subtitleUppercase) !== 'false';
  return o;
}

function previewUrl(o, { aspect = '16:9', text } = {}) {
  const q = new URLSearchParams({
    style: o.subtitleStyle,
    font: o.subtitleFont,
    position: o.subtitlePosition,
    size: o.subtitleSize,
    uppercase: String(o.subtitleUppercase),
    aspect,
    text: text || 'Contoh subtitle video',
  });
  return `${SERVER}/api/subtitle-preview?${q}`;
}

function sampleText(project) {
  const script = (project.script || '').replace(/[“”"]/g, '').trim();
  const words = script.split(/\s+/).filter(Boolean);
  if (words.length < 3) return 'Ini contoh subtitle satu kalimat utuh.';
  // Subtitle selalu per kalimat: kalimat pertama, maksimal 12 kata (sama dengan batas saat render).
  const first = (script.match(/^[^.!?…]+[.!?…]?/) || [script])[0].trim().split(/\s+/);
  return first.slice(0, 12).join(' ');
}

function renderSubtitleControls(project) {
  const o = subSettings(project);
  const bg = `styles/${project.style}.jpg`;
  const text = sampleText(project);
  const key = JSON.stringify([o, bg, text, project.aspect]);
  if ($('sub-gallery').dataset.key === key) return; // tidak berubah
  $('sub-gallery').dataset.key = key;

  $('subtitleFont').value = o.subtitleFont;
  $('subtitlePosition').value = o.subtitlePosition;
  $('subtitleSize').value = o.subtitleSize;
  $('subtitleUppercase').value = String(o.subtitleUppercase);
  const prev = $('sub-preview');
  prev.classList.toggle('portrait', project.aspect === '9:16');
  prev.classList.toggle('square', project.aspect === '1:1');
  $('sub-preview-bg').src = bg;
  $('sub-preview-fg').src = previewUrl(o, { aspect: project.aspect, text });

  const styles = state.presets.subtitleStyles;
  $('sub-name').textContent = styles.find((s) => s.id === o.subtitleStyle)?.name || '';
  const box = $('sub-gallery');
  box.innerHTML = '';
  for (const s of styles) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `gcard${s.id === o.subtitleStyle ? ' on' : ''}`;
    // Pratinjau kartu: posisi selalu bawah agar mudah dibandingkan.
    const url = previewUrl({ ...o, subtitleStyle: s.id, subtitlePosition: 'bawah', subtitleSize: 'besar' }, { text: 'Contoh subtitle' });
    card.innerHTML = `<div class="pic"><img src="${bg}" alt="" /><img src="${url}" alt="" /></div>
      <div class="cap"><b>${escapeHtml(s.name)}</b><span>${escapeHtml(s.hint)}</span></div>
      ${s.animated ? '<span class="tag">animasi</span>' : ''}`;
    card.onclick = () => saveSubtitle({ subtitleStyle: s.id });
    box.append(card);
  }
}

async function saveSubtitle(patch) {
  if (!state.id) return;
  try {
    await api.update(state.id, patch);
    await refresh();
  } catch (err) {
    log(`Simpan subtitle: ${err.message}`, true);
  }
}

$('subtitleFont').addEventListener('change', (e) => saveSubtitle({ subtitleFont: e.target.value }));
$('subtitlePosition').addEventListener('change', (e) => saveSubtitle({ subtitlePosition: e.target.value }));
$('subtitleSize').addEventListener('change', (e) => saveSubtitle({ subtitleSize: e.target.value }));
$('subtitleUppercase').addEventListener('change', (e) => saveSubtitle({ subtitleUppercase: e.target.value === 'true' }));

// ---------- Utilitas ----------
function fmt(sec) {
  if (sec == null || Number.isNaN(sec)) return '–';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

init();
