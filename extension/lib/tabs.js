// Pengelolaan tab kerja (AI Studio, Flow) dan input "asli" lewat debugger Chrome.

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const KEY = 'workerTabs';

/** Ambil tab kerja untuk satu situs; buat baru bila belum ada atau sudah ditutup. */
export async function getWorkerTab(site, url, { active = false } = {}) {
  const store = (await chrome.storage.session.get(KEY))[KEY] || {};
  const id = store[site];
  if (id) {
    try {
      const tab = await chrome.tabs.get(id);
      if (active) await chrome.tabs.update(id, { active: true });
      return tab;
    } catch {
      /* tab sudah ditutup */
    }
  }
  const tab = await chrome.tabs.create({ url, active });
  store[site] = tab.id;
  await chrome.storage.session.set({ [KEY]: store });
  await waitComplete(tab.id);
  return chrome.tabs.get(tab.id);
}

export async function navigate(tabId, url) {
  await chrome.tabs.update(tabId, { url });
  await sleep(400);
  await waitComplete(tabId);
}

export async function waitComplete(tabId, timeout = 45000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete') return tab;
    await sleep(300);
  }
  throw new Error('Halaman terlalu lama dimuat');
}

/** Jalankan fungsi di halaman (konteks halaman itu sendiri). */
export async function run(tabId, func, args = []) {
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func, args });
  return res?.result;
}

/** Ulangi fungsi sampai hasilnya bernilai (truthy) atau waktu habis. */
export async function waitFor(tabId, func, args = [], { timeout = 30000, interval = 800, label = 'Elemen' } = {}) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const r = await run(tabId, func, args);
      if (r) return r;
    } catch {
      /* halaman sedang berpindah */
    }
    await sleep(interval);
  }
  throw new Error(`${label} tidak muncul (waktu habis)`);
}

// ---------- Input asli lewat Chrome DevTools Protocol ----------
// Google Flow menolak klik dari skrip biasa, jadi klik dan ketikan dikirim sebagai input asli.

const attached = new Set();
chrome.debugger.onDetach.addListener((src) => attached.delete(src.tabId));

export async function cdpAttach(tabId) {
  if (attached.has(tabId)) return;
  await chrome.debugger.attach({ tabId }, '1.3');
  attached.add(tabId);
}

export async function cdpDetach(tabId) {
  if (!attached.has(tabId)) return;
  try {
    await chrome.debugger.detach({ tabId });
  } catch {
    /* sudah lepas */
  }
  attached.delete(tabId);
}

const send = (tabId, method, params) => chrome.debugger.sendCommand({ tabId }, method, params);

export async function cdpClick(tabId, x, y) {
  await cdpAttach(tabId);
  await send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send(tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(60);
  await send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

export async function cdpSelectAllAndDelete(tabId) {
  await cdpAttach(tabId);
  const mod = navigator.platform.toLowerCase().includes('mac') ? 4 : 2; // Meta di Mac, Ctrl di lainnya
  await send(tabId, 'Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: mod, commands: ['selectAll'],
  });
  await send(tabId, 'Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: mod });
  await send(tabId, 'Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
  await send(tabId, 'Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
}

export async function cdpInsertText(tabId, text) {
  await cdpAttach(tabId);
  await send(tabId, 'Input.insertText', { text });
}

/** Tekan satu tombol keyboard (mis. 'Enter') sebagai input asli. */
export async function cdpKey(tabId, key = 'Enter') {
  await cdpAttach(tabId);
  const codes = { Enter: 13, Escape: 27, Tab: 9 };
  const base = { key, code: key, windowsVirtualKeyCode: codes[key] || 0 };
  await send(tabId, 'Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(key === 'Enter' ? { text: '\r' } : {}) });
  await send(tabId, 'Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

/** Isi <input type=file> (dipilih dengan CSS selector) dengan berkas lokal di Mac, lewat CDP. */
export async function cdpSetFiles(tabId, selector, files) {
  await cdpAttach(tabId);
  const { result } = await send(tabId, 'Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(selector)})` });
  if (!result?.objectId) throw new Error(`Kolom berkas tidak ditemukan (${selector})`);
  await send(tabId, 'DOM.setFileInputFiles', { objectId: result.objectId, files });
}

export async function dataUrlToBlob(dataUrl) {
  return (await fetch(dataUrl)).blob();
}
