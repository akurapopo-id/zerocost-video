// Klien untuk program lokal di Mac (server/).

export const SERVER = 'http://127.0.0.1:5757';

async function request(method, path, body, headers = {}) {
  const init = { method, headers };
  if (body instanceof Blob) {
    init.body = body;
    init.headers['Content-Type'] = body.type || 'application/octet-stream';
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers['Content-Type'] = 'application/json';
  }
  let res;
  try {
    res = await fetch(SERVER + path, init);
  } catch {
    throw new Error('Program lokal tidak berjalan. Buka "Mulai Server.command" dulu.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok && res.status === 404 && !data.error) {
    // Alamat tidak dikenal: biasanya program lokal masih versi lama (belum dijalankan ulang).
    throw new Error('Program lokal masih versi lama. Tutup jendela Terminal-nya lalu buka lagi "Mulai Server.command".');
  }
  if (!res.ok) throw new Error(data.error || `Galat ${res.status}`);
  return data;
}

export const api = {
  health: () => request('GET', '/api/health'),
  presets: () => request('GET', '/api/presets'),
  projects: () => request('GET', '/api/projects'),
  createProject: (p) => request('POST', '/api/projects', p),
  project: (id) => request('GET', `/api/projects/${id}`),
  update: (id, patch) => request('PATCH', `/api/projects/${id}`, patch),
  deleteProject: (id) => request('DELETE', `/api/projects/${id}`),

  titlePrompt: (idea, language) => request('POST', '/api/prompts/titles', { idea, language }),
  parseTitles: (text) => request('POST', '/api/parse/titles', { text }),
  scriptPrompt: (id) => request('GET', `/api/projects/${id}/prompts/script`),
  parseScript: (id, text) => request('POST', `/api/projects/${id}/parse/script`, { text }),
  scenesPrompt: (id, limit = 30) => request('GET', `/api/projects/${id}/prompts/scenes?limit=${limit}`),
  parseScenes: (id, text) => request('POST', `/api/projects/${id}/parse/scenes`, { text }),
  imageQueue: (id, all = false) => request('GET', `/api/projects/${id}/image-queue${all ? '?all=1' : ''}`),
  updateScene: (id, index, patch) => request('PATCH', `/api/projects/${id}/scenes/${index}`, patch),

  thumbPrompt: (id) => request('GET', `/api/projects/${id}/prompts/thumbnail`),
  parseThumb: (id, text) => request('POST', `/api/projects/${id}/parse/thumbnail`, { text }),
  thumb: (id) => request('GET', `/api/projects/${id}/thumbnail`),
  updateThumb: (id, patch) => request('PATCH', `/api/projects/${id}/thumbnail`, patch),
  thumbQueue: (id, all = false) => request('GET', `/api/projects/${id}/thumbnail/queue${all ? '?all=1' : ''}`),
  thumbFallback: (id) => request('POST', `/api/projects/${id}/thumbnail/fallback`),
  saveThumb: (id) => request('POST', `/api/projects/${id}/thumbnail/save`),

  youtube: (id) => request('GET', `/api/projects/${id}/youtube`),
  updateYoutube: (id, patch) => request('PATCH', `/api/projects/${id}/youtube`, patch),
  youtubePrompt: (id) => request('GET', `/api/projects/${id}/prompts/youtube`),
  parseYoutube: (id, text) => request('POST', `/api/projects/${id}/parse/youtube`, { text }),

  upload: (id, kind, blob, query = '') => request('PUT', `/api/projects/${id}/upload/${kind}${query}`, blob),
  clean: (id) => request('POST', `/api/projects/${id}/clean`, {}),
  transcribe: (id) => request('POST', `/api/projects/${id}/transcribe`),
  render: (id) => request('POST', `/api/projects/${id}/render`),
  renderStatus: (id) => request('GET', `/api/projects/${id}/render`),
};

export const fileUrl = (id, rel) => `${SERVER}/files/${id}/${rel}`;
