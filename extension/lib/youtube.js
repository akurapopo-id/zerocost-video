// Otomasi unggah ke YouTube Studio (akun yang sedang login di Chrome ini).
// Berkas video dan thumbnail dimasukkan lewat CDP (DOM.setFileInputFiles) langsung dari folder proyek di Mac.
// Teks diketik sebagai input asli (CDP); tombol dan pilihan radio cukup diklik lewat skrip.

import {
  getWorkerTab, navigate, run, waitFor, sleep, cdpClick, cdpInsertText, cdpSelectAllAndDelete, cdpKey, cdpSetFiles, cdpDetach,
} from './tabs.js';

const DIALOG = 'ytcp-uploads-dialog';

/** Ambil ID channel (UC…) dari alamat YouTube Studio / YouTube. */
export function channelId(url) {
  const m = String(url || '').match(/(UC[\w-]{20,})/);
  return m ? m[1] : null;
}

/**
 * Unggah video. Mengembalikan { url } (link youtu.be).
 * opts: { channelUrl, videoPath, thumbPath, title, description, tags[], visibility, scheduleAt }
 */
export async function upload(opts, log = () => {}) {
  const id = channelId(opts.channelUrl);
  if (!id) throw new Error('Alamat channel YouTube belum diisi atau salah (harus berisi UC…)');
  const url = `https://studio.youtube.com/channel/${id}/videos/upload?d=ud`;
  const tab = await getWorkerTab('youtube', url, { active: true });
  const tabId = tab.id;
  try {
    log('Membuka YouTube Studio…');
    await navigate(tabId, url);
    await waitFor(tabId, (sel) => Boolean(document.querySelector(`${sel} ytcp-uploads-file-picker input[type=file]`)), [DIALOG], {
      label: 'Jendela unggah YouTube Studio (pastikan sudah login ke akun channel ini)', timeout: 45000,
    });
    const wrongChannel = await run(tabId, (cid) => !location.pathname.includes(cid), [id]);
    if (wrongChannel) throw new Error('YouTube Studio membuka channel lain. Login dulu ke akun pemilik channel ini.');

    log('Mengunggah berkas video…');
    await cdpSetFiles(tabId, `${DIALOG} ytcp-uploads-file-picker input[type=file]`, [opts.videoPath]);
    await waitFor(tabId, (sel) => Boolean(document.querySelector(`${sel} #title-textarea #textbox`)), [DIALOG], {
      label: 'Formulir detail video', timeout: 120000,
    });
    await sleep(1500);

    log('Mengisi judul dan deskripsi…');
    await typeInto(tabId, '#title-textarea #textbox', opts.title);
    await typeInto(tabId, '#description-textarea #textbox', opts.description || '');
    const titleNow = await run(tabId, (sel) => document.querySelector(`${sel} #title-textarea #textbox`)?.innerText.trim(), [DIALOG]);
    if (titleNow !== opts.title.trim()) throw new Error('Judul gagal diisi di YouTube Studio');

    if (opts.thumbPath) {
      const hasThumb = await run(tabId, (sel) => Boolean(document.querySelector(`${sel} input#file-loader`)), [DIALOG]);
      if (hasThumb) {
        log('Memasang thumbnail…');
        await cdpSetFiles(tabId, `${DIALOG} input#file-loader`, [opts.thumbPath]);
        await sleep(2500);
      } else {
        log('Kolom thumbnail tidak ada (channel mungkin belum diverifikasi nomor HP). Thumbnail dilewati.', true);
      }
    }

    // Bukan untuk anak-anak.
    await clickRadio(tabId, 'VIDEO_MADE_FOR_KIDS_NOT_MFK');

    // "Show more": tag dan pernyataan konten sintetis/AI.
    await run(tabId, (sel) => {
      const d = document.querySelector(sel);
      if (!d.querySelector('tp-yt-paper-radio-button[name="VIDEO_HAS_ALTERED_CONTENT_YES"]')?.offsetParent) {
        d.querySelector('#toggle-button')?.click();
      }
    }, [DIALOG]);
    await sleep(1200);
    if (!(await clickRadio(tabId, 'VIDEO_HAS_ALTERED_CONTENT_YES'))) {
      log('Pilihan "konten sintetis/AI" tidak ditemukan. Periksa di YouTube Studio nanti.', true);
    }
    if (opts.tags?.length) {
      log('Mengisi tag…');
      const ok = await typeInto(tabId, 'ytcp-free-text-chip-bar input#text-input, #tags-container input#text-input', `${opts.tags.join(',')},`, false);
      if (!ok) log('Kolom tag tidak ditemukan, tag dilewati.', true);
    }

    // Lanjut ke langkah Visibilitas.
    log('Menuju langkah visibilitas…');
    await waitFor(tabId, (sel) => {
      const d = document.querySelector(sel);
      if (d.querySelector('tp-yt-paper-radio-button[name="PRIVATE"]')?.offsetParent) return true;
      const next = d.querySelector('#next-button');
      if (next && !next.hasAttribute('disabled')) next.click();
      return false;
    }, [DIALOG], { label: 'Langkah visibilitas', timeout: 60000, interval: 1500 });
    await sleep(800);

    if (opts.visibility === 'schedule') await setSchedule(tabId, opts.scheduleAt, log);
    else {
      const name = { private: 'PRIVATE', unlisted: 'UNLISTED', public: 'PUBLIC' }[opts.visibility] || 'PRIVATE';
      await run(tabId, (sel) => {
        const d = document.querySelector(sel);
        if (!d.querySelector('tp-yt-paper-radio-button[name="PRIVATE"]')?.offsetParent) d.querySelector('#first-container-expand-button')?.click();
      }, [DIALOG]);
      await sleep(600);
      if (!(await clickRadio(tabId, name))) throw new Error(`Pilihan visibilitas ${name} tidak ditemukan`);
    }

    const videoUrl = await run(tabId, (sel) =>
      [...document.querySelectorAll(`${sel} a`)].map((a) => a.href).find((h) => /youtu\.be\/|\/shorts\/|watch\?v=/.test(h)) || null,
    [DIALOG]);

    // Tunggu sampai berkas selesai terunggah sebelum menyimpan.
    log('Menunggu unggahan selesai…');
    const end = Date.now() + 60 * 60 * 1000;
    let lastLog = 0;
    while (true) {
      const st = await run(tabId, (sel) => {
        const d = document.querySelector(sel);
        const txt = [...d.querySelectorAll('ytcp-video-upload-progress, .progress-label, #footer')].map((e) => e.innerText).join(' ');
        const pct = txt.match(/(\d+)\s?%/);
        return { busy: Boolean(pct) || /Uploading|Mengupload|Mengunggah/i.test(txt), pct: pct ? pct[1] : null };
      }, [DIALOG]).catch(() => ({ busy: true }));
      if (!st.busy) break;
      if (Date.now() > end) throw new Error('Unggahan video tidak selesai dalam 60 menit');
      if (st.pct && Date.now() - lastLog > 20000) {
        lastLog = Date.now();
        log(`…terunggah ${st.pct}%`);
      }
      await sleep(3000);
    }

    log('Menyimpan…');
    await run(tabId, (sel) => document.querySelector(`${sel} #done-button`)?.click(), [DIALOG]);
    await waitFor(tabId, (sel) => !document.querySelector(sel)?.offsetParent || Boolean([...document.querySelectorAll('ytcp-dialog')].find((x) => x.offsetParent)), [DIALOG], {
      label: 'Konfirmasi simpan YouTube Studio', timeout: 60000,
    });
    await sleep(1500);
    // Tutup jendela konfirmasi ("Video saved"/"Video published") bila ada.
    await run(tabId, () => {
      const dlg = [...document.querySelectorAll('ytcp-dialog')].find((x) => x.offsetParent);
      const close = dlg && [...dlg.querySelectorAll('ytcp-button, ytcp-icon-button, button')].find((b) =>
        /^(close|tutup)$/i.test((b.getAttribute('aria-label') || b.innerText || '').trim()));
      close?.click();
    });
    return { url: videoUrl };
  } finally {
    await cdpDetach(tabId);
  }
}

/** Klik kotak teks di dialog unggah, kosongkan, lalu ketik. Mengembalikan false bila kotak tidak ada. */
async function typeInto(tabId, selector, text, clear = true) {
  const rect = await run(tabId, (sel, s) => {
    const el = [...document.querySelector(sel).querySelectorAll(s)].find((e) => e.offsetParent);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + Math.min(40, r.width / 2), y: r.y + Math.min(14, r.height / 2) };
  }, [DIALOG, selector]);
  if (!rect) return false;
  await sleep(300);
  await cdpClick(tabId, rect.x, rect.y);
  await sleep(300);
  if (clear) await cdpSelectAllAndDelete(tabId);
  if (text) await cdpInsertText(tabId, text);
  await sleep(500);
  return true;
}

async function clickRadio(tabId, name) {
  return run(tabId, (sel, n) => {
    const r = document.querySelector(`${sel} tp-yt-paper-radio-button[name="${n}"]`);
    if (!r) return false;
    r.scrollIntoView({ block: 'center' });
    if (r.getAttribute('aria-checked') !== 'true') r.click();
    return true;
  }, [DIALOG, name]);
}

/** Jadwalkan: scheduleAt = "YYYY-MM-DDTHH:MM" (waktu Mac). */
async function setSchedule(tabId, scheduleAt, log) {
  const when = new Date(scheduleAt);
  if (!scheduleAt || Number.isNaN(when.getTime())) throw new Error('Tanggal dan jam jadwal belum diisi');
  if (when.getTime() < Date.now() + 15 * 60 * 1000) throw new Error('Jadwal harus minimal 15 menit dari sekarang');
  log(`Menjadwalkan ${when.toLocaleString('id-ID')}…`);
  await run(tabId, (sel) => {
    const d = document.querySelector(sel);
    if (!d.querySelector('#datepicker-trigger')?.offsetParent) d.querySelector('#second-container-expand-button')?.click();
  }, [DIALOG]);
  await sleep(1000);
  await run(tabId, (sel) => document.querySelector(`${sel} #datepicker-trigger`)?.click(), [DIALOG]);
  await sleep(1000);

  // Tanggal ditulis dalam format bahasa Studio (mis. "24 Nov 2026"), lalu diperiksa ulang.
  const dateText = await run(tabId, (iso) => {
    const lang = document.documentElement.lang || 'en-GB';
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' });
  }, [scheduleAt.slice(0, 10)]);
  const dateRect = await run(tabId, () => {
    const el = [...document.querySelectorAll('ytcp-date-picker input')].find((e) => e.offsetParent);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (!dateRect) throw new Error('Kolom tanggal jadwal tidak ditemukan');
  await cdpClick(tabId, dateRect.x, dateRect.y);
  await cdpSelectAllAndDelete(tabId);
  await cdpInsertText(tabId, dateText);
  await cdpKey(tabId, 'Enter');
  await sleep(1000);

  const time = scheduleAt.slice(11, 16);
  const ok = await typeInto(tabId, '#time-of-day-container input', time);
  if (!ok) throw new Error('Kolom jam jadwal tidak ditemukan');
  await cdpKey(tabId, 'Enter');
  await sleep(1000);

  const shown = await run(tabId, (sel) => ({
    date: document.querySelector(`${sel} #datepicker-trigger`)?.innerText.trim(),
    time: document.querySelector(`${sel} #time-of-day-container input`)?.value,
  }), [DIALOG]);
  const day = String(Number(scheduleAt.slice(8, 10)));
  if (!shown.date?.includes(day) || !shown.date?.includes(scheduleAt.slice(0, 4)) || shown.time !== time) {
    throw new Error(`Jadwal tidak terpasang dengan benar (terbaca: ${shown.date} ${shown.time}). Pilih Pribadi lalu jadwalkan manual.`);
  }
}
