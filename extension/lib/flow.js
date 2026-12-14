// Otomasi Google Flow: membuat gambar lewat Flow Agent.
// Flow menolak klik dari skrip biasa, jadi klik dan ketikan dikirim lewat debugger Chrome (cdp*).

import {
  getWorkerTab, navigate, run, waitFor, sleep, cdpClick, cdpInsertText, cdpSelectAllAndDelete, cdpDetach,
} from './tabs.js';

const HOME = 'https://flow.google.com/';

/** Buka proyek Flow yang ada, atau buat proyek baru. Mengembalikan { tabId, url }. */
export async function openProject(flowUrl, log = () => {}) {
  const tab = await getWorkerTab('flow', flowUrl || HOME, { active: true });
  if (flowUrl) {
    if (!tab.url?.startsWith(flowUrl)) await navigate(tab.id, flowUrl);
  } else {
    log('Membuat proyek Flow baru…');
    await navigate(tab.id, HOME);
    const rect = await waitFor(tab.id, () => {
      const b = [...document.querySelectorAll('button')].find((x) => /New project/i.test(x.innerText));
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, [], { label: 'Tombol New project di Flow', timeout: 40000 });
    await cdpClick(tab.id, rect.x, rect.y);
    await waitFor(tab.id, () => location.pathname.startsWith('/project/'), [], { label: 'Proyek Flow baru', timeout: 40000 });
  }
  await waitFor(tab.id, () => Boolean(document.querySelector('[role=textbox][aria-label="What do you want to create?"]')), [], {
    label: 'Kotak prompt Flow', timeout: 40000,
  });
  await dismissDialogs(tab.id);
  const url = await run(tab.id, () => location.href.split('?')[0]);
  return { tabId: tab.id, url };
}

async function dismissDialogs(tabId) {
  for (let i = 0; i < 3; i++) {
    const r = await run(tabId, () => {
      const b = [...document.querySelectorAll('[role=dialog] button, .cdk-overlay-container button')].find((x) =>
        /^(Get started|Got it|Close|Dismiss)$/i.test(x.innerText.trim()),
      );
      if (!b) return null;
      const rr = b.getBoundingClientRect();
      return { x: rr.x + rr.width / 2, y: rr.y + rr.height / 2 };
    });
    if (!r) return;
    await cdpClick(tabId, r.x, r.y);
    await sleep(800);
  }
}

// Gambar hasil ada di panel agent; tiap gambar memakai URL di flow.google.com.
function panelImages() {
  return [...document.querySelectorAll('img')]
    .filter((i) => i.complete && i.naturalWidth > 200 && i.closest('[class*="gent"]'))
    .map((i) => i.src);
}

/**
 * Buat satu gambar. Mengembalikan data URL gambar.
 */
export async function generateImage(tabId, prompt, aspect, log = () => {}) {
  const before = await run(tabId, panelImages);
  const message = `Generate exactly 1 image, aspect ratio ${aspect}, with this prompt: ${prompt}`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const box = await waitFor(tabId, () => {
      const el = document.querySelector('[role=textbox][aria-label="What do you want to create?"]');
      if (!el) return null;
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      return { x: r.x + Math.min(40, r.width / 2), y: r.y + r.height / 2 };
    }, [], { label: 'Kotak prompt Flow' });
    await cdpClick(tabId, box.x, box.y);
    await sleep(200);
    await cdpSelectAllAndDelete(tabId);
    await cdpInsertText(tabId, message);
    await sleep(600);
    const btn = await waitFor(tabId, () => {
      const b = document.querySelector('button[aria-label="Start generation"]');
      if (!b || b.disabled) return null;
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, [], { label: 'Tombol kirim Flow', timeout: 10000 });
    await cdpClick(tabId, btn.x, btn.y);

    // Pastikan permintaan benar-benar terkirim.
    const started = await waitFor(tabId, () => {
      const box = document.querySelector('[role=textbox][aria-label="What do you want to create?"]');
      const empty = !box || !box.innerText.trim();
      const busy = [...document.querySelectorAll('button')].some((b) => /^Stop$/i.test((b.getAttribute('aria-label') || b.innerText).trim()));
      return empty || busy;
    }, [], { label: 'Pengiriman prompt', timeout: 8000 }).catch(() => false);
    if (started) break;
    if (attempt === 2) throw new Error('Prompt tidak terkirim ke Flow');
    log('Prompt belum terkirim, mencoba lagi…');
  }

  const end = Date.now() + 240000;
  let idleSince = 0;
  while (Date.now() < end) {
    await sleep(2000);
    const state = await run(tabId, (prev) => {
      const imgs = [...document.querySelectorAll('img')]
        .filter((i) => i.complete && i.naturalWidth > 200 && i.closest('[class*="gent"]'))
        .map((i) => i.src);
      const fresh = imgs.filter((s) => !prev.includes(s));
      const busy = [...document.querySelectorAll('button')].some((b) => /^Stop$/i.test((b.getAttribute('aria-label') || b.innerText).trim()));
      return { fresh, busy };
    }, [before]).catch(() => null);
    if (!state) continue;
    if (state.fresh.length && !state.busy) {
      return run(tabId, async (src) => {
        const blob = await fetch(src).then((r) => r.blob());
        return new Promise((resolve) => {
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result);
          fr.readAsDataURL(blob);
        });
      }, [state.fresh[0]]);
    }
    if (!state.busy) {
      idleSince ||= Date.now();
      if (Date.now() - idleSince > 20000) {
        const reply = await run(tabId, () => {
          const msgs = [...document.querySelectorAll('[class*="gent"] p')].map((p) => p.innerText.trim()).filter(Boolean);
          return msgs.at(-1) || '';
        });
        throw new Error(`Flow tidak membuat gambar. Balasan Flow: ${reply.slice(0, 200)}`);
      }
    } else {
      idleSince = 0;
    }
  }
  throw new Error('Gambar tidak selesai dalam 4 menit');
}

export async function release(tabId) {
  await cdpDetach(tabId);
}
