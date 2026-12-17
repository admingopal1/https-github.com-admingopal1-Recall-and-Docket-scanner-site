// Shared browser utilities for the three Productivity Tool pages (QR/Barcode, PDF Tools, File Converter).
// Lightweight, zero external dependencies; lazy-loads vendor scripts on demand.

// Cross-browser polyfill for ES2025 Map/WeakMap upsert methods used by newer PDF.js builds
if (typeof Map !== 'undefined' && !Map.prototype.getOrInsertComputed) {
  Map.prototype.getOrInsertComputed = function (key, callbackFn) {
    if (this.has(key)) return this.get(key);
    const val = callbackFn(key);
    this.set(key, val);
    return val;
  };
}
if (typeof WeakMap !== 'undefined' && !WeakMap.prototype.getOrInsertComputed) {
  WeakMap.prototype.getOrInsertComputed = function (key, callbackFn) {
    if (this.has(key)) return this.get(key);
    const val = callbackFn(key);
    this.set(key, val);
    return val;
  };
}

export function initEmbeddedMode() {
  try {
    if (window.self !== window.top && window.parent.location.origin === window.location.origin) {
      document.documentElement.classList.add('in-iframe');
    }
  } catch {
    // Cross-origin preview iframe
  }
}

export function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatDelta(beforeBytes, afterBytes) {
  if (!beforeBytes || afterBytes == null) return '';
  const diff = beforeBytes - afterBytes;
  const pct = (diff / beforeBytes) * 100;
  if (diff > 0) return `-${pct.toFixed(1)}% smaller`;
  if (diff < 0) return `+${Math.abs(pct).toFixed(1)}% larger`;
  return 'Same size';
}

export function sanitizeFilename(name, fallback = 'file') {
  const clean = String(name || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return clean || fallback;
}

export function stripExt(filename) {
  return String(filename || 'file').replace(/\.[^.]+$/, '') || 'file';
}

export function getExt(filename) {
  const m = String(filename || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

export function getDeviceMemoryLimitMb(defaultMb = 150) {
  try {
    const dm = typeof navigator !== 'undefined' ? Number(navigator.deviceMemory) : 0;
    if (dm > 0 && dm <= 2) return Math.min(defaultMb, 64);
    if (dm > 2 && dm <= 4) return Math.min(defaultMb, 100);
  } catch {}
  return defaultMb;
}

export function validateFileSize(file, maxMb = getDeviceMemoryLimitMb(150)) {
  if (!file) return { ok: false, error: 'No file selected.' };
  if (file.size === 0) return { ok: false, error: `"${file.name}" is empty (0 bytes).` };
  if (file.size > maxMb * 1024 * 1024) {
    return {
      ok: false,
      error: `"${file.name}" (${formatBytes(file.size)}) exceeds the ${maxMb} MB browser memory limit.`,
    };
  }
  return { ok: true };
}

const loadedModules = new Map();
export async function safeImport(moduleUrl, retries = 1) {
  if (loadedModules.has(moduleUrl)) return loadedModules.get(moduleUrl);
  const loadAttempt = async (remaining) => {
    try {
      return await import(moduleUrl);
    } catch (err) {
      if (remaining > 0) {
        await new Promise((r) => setTimeout(r, 150));
        return loadAttempt(remaining - 1);
      }
      loadedModules.delete(moduleUrl);
      throw new Error(`Unable to load module (${moduleUrl}). Check your connection and try again.`);
    }
  };
  const p = loadAttempt(retries);
  loadedModules.set(moduleUrl, p);
  return p;
}

export function showDownloadToast(filename) {
  if (typeof document === 'undefined' || !filename) return;
  let host = document.getElementById('suiteToastHost');
  if (!host) {
    host = document.createElement('div');
    host.id = 'suiteToastHost';
    host.className = 'suite-toast-host';
    host.setAttribute('aria-live', 'polite');
    host.setAttribute('role', 'status');
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = 'suite-toast';
  el.innerHTML =
    `<svg class="ico ico-sm suite-toast-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>` +
    `<div class="suite-toast-body"><strong>Download started</strong><span class="truncate">${escHtml(filename)}</span></div>`;
  host.appendChild(el);
  setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 220);
  }, 3400);
}

export function downloadBlob(blob, filename) {
  if (!blob || blob.size === 0) {
    throw new Error('Output file is empty and cannot be downloaded.');
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  showDownloadToast(filename);
}

export function downloadText(text, filename, mime = 'text/plain;charset=utf-8') {
  downloadBlob(new Blob([text], { type: mime }), filename);
}

const loadedScripts = new Map();
export function loadScript(src) {
  if (loadedScripts.has(src)) return loadedScripts.get(src);
  const promise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing && existing.dataset.loaded === '1') return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => {
      s.dataset.loaded = '1';
      resolve();
    };
    s.onerror = () => {
      loadedScripts.delete(src);
      reject(new Error(`Failed to load library: ${src}`));
    };
    document.head.appendChild(s);
  });
  loadedScripts.set(src, promise);
  return promise;
}

export async function getJSZip() {
  if (!window.JSZip) await loadScript('/vendor/jszip.min.js');
  if (!window.JSZip) throw new Error('JSZip library failed to initialize.');
  return window.JSZip;
}

export async function downloadFilesAsZip(files, zipFilename, onProgress) {
  const JSZip = await getJSZip();
  const zip = new JSZip();
  const usedNames = new Map();

  for (const item of files) {
    if (!item || !item.data) continue;
    let name = item.name || 'file.bin';
    if (usedNames.has(name)) {
      const count = usedNames.get(name) + 1;
      usedNames.set(name, count);
      const ext = getExt(name);
      const base = stripExt(name);
      name = ext ? `${base}_${count}.${ext}` : `${base}_${count}`;
    } else {
      usedNames.set(name, 1);
    }
    zip.file(name, item.data);
  }

  const blob = await zip.generateAsync(
    { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } },
    (meta) => {
      if (onProgress) onProgress(Math.round(meta.percent));
    }
  );
  if (!blob || blob.size === 0) throw new Error('Generated ZIP archive was empty.');
  downloadBlob(blob, zipFilename);
  return blob;
}

let handoffAutoPromise = null;
let handoffAutoDelivered = false;

export function wireDropzone(zoneEl, inputEl, onFiles) {
  if (!zoneEl || !inputEl) return;
  inputEl.dataset.dropzoneWired = '1';
  const prevent = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  ['dragenter', 'dragover'].forEach((ev) => {
    zoneEl.addEventListener(ev, (e) => {
      prevent(e);
      zoneEl.classList.add('drag-over');
    });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    zoneEl.addEventListener(ev, (e) => {
      prevent(e);
      zoneEl.classList.remove('drag-over');
    });
  });
  zoneEl.addEventListener('drop', (e) => {
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length) onFiles(files);
  });
  inputEl.addEventListener('change', () => {
    const files = Array.from(inputEl.files || []);
    if (files.length) onFiles(files);
    inputEl.value = '';
  });
  if (inputEl.__pendingFiles && inputEl.__pendingFiles.length) {
    const pending = inputEl.__pendingFiles;
    delete inputEl.__pendingFiles;
    onFiles(pending);
  }

  // Automatic cross-tool zero-reupload handoff (?handoff=1) for converter/utility dropzones
  try {
    const params = new URLSearchParams(window.location.search);
    const isPdfTools = (window.location.pathname || '').endsWith('/pdf-tools.html');
    if (params.get('handoff') === '1' && !isPdfTools && !handoffAutoDelivered) {
      if (!handoffAutoPromise) {
        handoffAutoPromise = import('./file-handoff.js').then(async (mod) => {
          const item = await mod.consumeHandoffFile();
          return { mod, item };
        }).catch(() => ({ mod: null, item: null }));
      }
      handoffAutoPromise.then(({ mod, item }) => {
        if (!item?.file || handoffAutoDelivered) return;
        const accept = inputEl.getAttribute('accept') || '';
        const isVisible = zoneEl.offsetParent !== null;
        if (!isVisible && accept && !mod.matchesAcceptFilter(item.file, accept)) return;
        if (accept && !mod.matchesAcceptFilter(item.file, accept)) return;
        handoffAutoDelivered = true;
        onFiles([item.file]);
      });
    }
  } catch { /* ignore */ }
}

export function showStatusBanner(el, message, type = 'info', title = '') {
  if (!el) return;
  if (!message) {
    el.className = 'notice hidden';
    el.innerHTML = '';
    return;
  }
  const typeClass =
    type === 'success' ? 'is-success' :
    type === 'warning' ? 'is-warning' :
    type === 'danger' || type === 'error' ? 'is-danger' : 'is-info';
  el.className = `notice ${typeClass}`;
  el.innerHTML = `<div class="notice-body">${title ? `<div class="notice-title">${escHtml(title)}</div>` : ''}<div>${escHtml(message)}</div></div>`;
}

export function yieldToBrowser() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function formatHistoryTime(at) {
  if (!at) return '';
  if (typeof at === 'number') {
    return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const parsed = Date.parse(at);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return String(at);
}

// ============================================================================
// LOCAL PREFERENCES: FAVORITES, RECENT TOOLS & PROCESSING HISTORY
// ============================================================================
function readStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function createToolPrefs(namespace) {
  const favKey = `ds_fav_${namespace}`;
  const recKey = `ds_rec_${namespace}`;
  const histKey = `ds_hist_${namespace}`;

  function pushRecent(id) {
    const list = readStore(recKey, []).filter((x) => x !== id);
    list.unshift(id);
    writeStore(recKey, list.slice(0, 8));
    return list;
  }

  function pushHistory(entry) {
    const list = readStore(histKey, []);
    list.unshift({ ...entry, at: Date.now() });
    writeStore(histKey, list.slice(0, 25));
    return list;
  }

  return {
    getFavorites: () => readStore(favKey, []),
    toggleFavorite(id) {
      const list = readStore(favKey, []);
      const idx = list.indexOf(id);
      if (idx >= 0) list.splice(idx, 1);
      else list.unshift(id);
      writeStore(favKey, list.slice(0, 20));
      return list;
    },
    getRecent: () => readStore(recKey, []),
    pushRecent,
    recordRecent: pushRecent,
    getHistory: () => readStore(histKey, []),
    pushHistory,
    addHistory: pushHistory,
    clearHistory() {
      writeStore(histKey, []);
      return [];
    },
  };
}
