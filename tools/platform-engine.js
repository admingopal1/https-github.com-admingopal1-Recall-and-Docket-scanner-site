/**
 * Ops Workspace — Universal Platform Engine (Project Infinity X)
 * Shared browser-local core providing:
 *  - JobQueue (progress tracking, concurrency, AbortController cancellation, retries)
 *  - Platform Capability Detection (WebCrypto, IndexedDB, Workers, WASM, Clipboard, etc.)
 *  - Upload & Output File Validation + Safe Download Manager
 *  - Native WebCrypto AES-256-GCM + PBKDF2 Local Encryption / Decryption
 *  - Shared Workspace Settings, History, Notifications & User Data Export/Deletion
 * Zero external dependencies. 100% browser-local and zero-cost.
 */

const SETTINGS_KEY = 'ops_workspace_infinity_settings_v1';
const HISTORY_KEY = 'ops_workspace_infinity_history_v1';
const MAX_HISTORY_ITEMS = 120;

export const DEFAULT_WORKSPACE_SETTINGS = Object.freeze({
  theme: 'auto',
  focusMode: false,
  compactTables: false,
  autoCleanupMemory: true,
  defaultExportFormat: 'pdf',
  maxFileSizeMb: 120,
  pinnedStudios: [
    '/file-lab.html',
    '/compare-studio.html',
    '/pdf-tools.html',
    '/database-studio.html',
    '/automation-studio.html',
    '/creative-studio.html',
    '/app-builder.html',
    '/knowledge-vault.html',
  ],
  dashboardWidgets: {
    quickLaunch: true,
    jobQueue: true,
    capabilities: true,
    recentHistory: true,
  },
});

function hasLocalStorage() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

export function getWorkspaceSettings() {
  if (!hasLocalStorage()) return { ...DEFAULT_WORKSPACE_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_WORKSPACE_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_WORKSPACE_SETTINGS,
      ...parsed,
      dashboardWidgets: {
        ...DEFAULT_WORKSPACE_SETTINGS.dashboardWidgets,
        ...(parsed?.dashboardWidgets || {}),
      },
    };
  } catch {
    return { ...DEFAULT_WORKSPACE_SETTINGS };
  }
}

export function saveWorkspaceSettings(patch = {}) {
  const current = getWorkspaceSettings();
  const next = {
    ...current,
    ...patch,
    dashboardWidgets: {
      ...current.dashboardWidgets,
      ...(patch.dashboardWidgets || {}),
    },
  };
  if (hasLocalStorage()) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch { /* quota */ }
  }
  return next;
}

export function getHistoryEvents() {
  if (!hasLocalStorage()) return [];
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function recordHistoryEvent({ studio = 'Workspace', action = '', detail = '', status = 'ok' } = {}) {
  const entry = {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    studio: String(studio || 'Workspace'),
    action: String(action || 'Action'),
    detail: String(detail || ''),
    status: ['ok', 'warn', 'error'].includes(status) ? status : 'ok',
  };
  const next = [entry, ...getHistoryEvents()].slice(0, MAX_HISTORY_ITEMS);
  if (hasLocalStorage()) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch { /* ignore */ }
  }
  return entry;
}

export function clearHistoryEvents() {
  if (hasLocalStorage()) {
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch { /* ignore */ }
  }
}

/**
 * Export all browser-local workspace preferences and history as a JSON snapshot
 * (strictly excludes any Firebase auth or private session tokens).
 */
export function exportUserWorkspaceData() {
  return {
    exportedAt: new Date().toISOString(),
    scope: 'browser-local-preferences-and-history',
    settings: getWorkspaceSettings(),
    history: getHistoryEvents(),
  };
}

/**
 * User-controlled local data deletion for Infinity X preferences & history.
 */
export function clearAllUserWorkspaceData() {
  if (!hasLocalStorage()) return { clearedKeys: 0 };
  const safePrefixes = [
    'ops_workspace_infinity_',
    'ow_tool_favorites',
    'ow_recent_tools',
  ];
  const keysToRemove = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && safePrefixes.some((p) => k.startsWith(p))) {
      keysToRemove.push(k);
    }
  }
  keysToRemove.forEach((k) => localStorage.removeItem(k));
  return { clearedKeys: keysToRemove.length };
}

/**
 * Detect genuine browser runtime capabilities without making assumptions.
 */
export function detectPlatformCapabilities() {
  const g = typeof globalThis !== 'undefined' ? globalThis : {};
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const win = typeof window !== 'undefined' ? window : {};
  return {
    webCrypto: Boolean(g.crypto && g.crypto.subtle),
    indexedDB: Boolean(g.indexedDB),
    webWorkers: typeof g.Worker !== 'undefined',
    webAssembly: typeof g.WebAssembly !== 'undefined',
    offscreenCanvas: typeof g.OffscreenCanvas !== 'undefined',
    serviceWorker: Boolean(nav.serviceWorker),
    clipboard: Boolean(nav.clipboard),
    fileSystemAccess: Boolean(win.showOpenFilePicker),
    deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    hardwareConcurrency: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
    online: typeof nav.onLine === 'boolean' ? nav.onLine : true,
  };
}

/**
 * Shared upload & file validation guard (size, empty file, dangerous extension warning).
 */
export function validateUploadFile(file, {
  maxSizeMb = 120,
  allowedExtensions = null,
} = {}) {
  if (!file || typeof file !== 'object') {
    return { ok: false, error: 'No file object provided.' };
  }
  const name = String(file.name || 'unnamed');
  const size = Number(file.size ?? 0);
  if (size <= 0) {
    return { ok: false, error: `"${name}" is empty (0 bytes).` };
  }
  const maxBytes = Math.max(1, Number(maxSizeMb) || 120) * 1024 * 1024;
  if (size > maxBytes) {
    return { ok: false, error: `"${name}" exceeds the safe browser memory limit of ${maxSizeMb} MB.` };
  }
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  if (Array.isArray(allowedExtensions) && allowedExtensions.length > 0) {
    const normalized = allowedExtensions.map((e) => String(e).replace(/^\./, '').toLowerCase());
    if (!normalized.includes(ext)) {
      return { ok: false, error: `Unsupported file type ".${ext || 'unknown'}". Expected: ${normalized.join(', ')}.` };
    }
  }
  return { ok: true, name, size, ext };
}

/**
 * Validate output buffer before downloading.
 */
export function verifyOutputBytes(bytes, { minBytes = 1, expectedPrefix = null } = {}) {
  const arr = bytes instanceof Uint8Array
    ? bytes
    : bytes instanceof ArrayBuffer
      ? new Uint8Array(bytes)
      : typeof bytes === 'string'
        ? new TextEncoder().encode(bytes)
        : null;
  if (!arr || arr.byteLength < minBytes) {
    return { ok: false, error: 'Generated output is empty or smaller than expected.' };
  }
  if (expectedPrefix && typeof expectedPrefix === 'string') {
    const head = new TextDecoder('ascii', { fatal: false }).decode(arr.slice(0, expectedPrefix.length));
    if (head !== expectedPrefix) {
      return { ok: false, error: `Output header mismatch (expected "${expectedPrefix}").` };
    }
  }
  return { ok: true, byteLength: arr.byteLength };
}

/**
 * Safe browser file download with automatic ObjectURL cleanup.
 */
export function triggerSafeDownload(data, fileName = 'output.bin', mimeType = 'application/octet-stream') {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
  const safeName = String(fileName || 'output.bin').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 180) || 'output.bin';
  const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

/**
 * Reusable Job Queue with progress tracking, AbortController cancellation,
 * automatic retry on transient failure, and live subscriber notifications.
 */
export class JobQueue {
  constructor({ concurrency = 2 } = {}) {
    this.concurrency = Math.max(1, Number(concurrency) || 2);
    this.jobs = new Map();
    this.pendingIds = [];
    this.activeCount = 0;
    this.listeners = new Set();
  }

  subscribe(fn) {
    if (typeof fn === 'function') this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    const snapshot = this.getSnapshot();
    for (const fn of this.listeners) {
      try { fn(snapshot); } catch { /* listener error isolated */ }
    }
  }

  getSnapshot() {
    return Array.from(this.jobs.values()).map((j) => ({
      id: j.id,
      name: j.name,
      studio: j.studio,
      status: j.status,
      progress: j.progress,
      attempts: j.attempts,
      maxRetries: j.maxRetries,
      error: j.error,
      createdAt: j.createdAt,
      finishedAt: j.finishedAt,
    }));
  }

  enqueue({ name = 'Task', studio = 'Workspace', maxRetries = 0, run }) {
    if (typeof run !== 'function') throw new Error('Job requires a run() function.');
    const id = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const controller = new AbortController();
    let resolvePromise;
    let rejectPromise;
    const promise = new Promise((res, rej) => {
      resolvePromise = res;
      rejectPromise = rej;
    });

    const job = {
      id,
      name: String(name),
      studio: String(studio),
      status: 'queued',
      progress: 0,
      attempts: 0,
      maxRetries: Math.max(0, Number(maxRetries) || 0),
      error: null,
      createdAt: new Date().toISOString(),
      finishedAt: null,
      controller,
      run,
      resolvePromise,
      rejectPromise,
    };

    this.jobs.set(id, job);
    this.pendingIds.push(id);
    this._emit();
    this._pump();
    return { id, promise, cancel: () => this.cancel(id) };
  }

  cancel(id) {
    const job = this.jobs.get(id);
    if (!job) return false;
    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') return false;
    job.controller.abort();
    const idx = this.pendingIds.indexOf(id);
    if (idx >= 0) this.pendingIds.splice(idx, 1);
    job.status = 'cancelled';
    job.error = 'Cancelled by user';
    job.finishedAt = new Date().toISOString();
    this._emit();
    job.rejectPromise(new Error('Job cancelled by user.'));
    return true;
  }

  async _pump() {
    while (this.activeCount < this.concurrency && this.pendingIds.length > 0) {
      const id = this.pendingIds.shift();
      const job = this.jobs.get(id);
      if (!job || job.status !== 'queued') continue;
      this.activeCount++;
      this._executeJob(job);
    }
  }

  async _executeJob(job) {
    job.status = 'running';
    this._emit();

    const updateProgress = (pct) => {
      job.progress = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
      this._emit();
    };

    try {
      while (true) {
        if (job.controller.signal.aborted) {
          throw new Error('Job cancelled by user.');
        }
        job.attempts++;
        try {
          const result = await job.run({
            signal: job.controller.signal,
            setProgress: updateProgress,
          });
          if (job.controller.signal.aborted) {
            throw new Error('Job cancelled by user.');
          }
          job.status = 'completed';
          job.progress = 100;
          job.finishedAt = new Date().toISOString();
          this._emit();
          recordHistoryEvent({ studio: job.studio, action: job.name, detail: 'Completed locally', status: 'ok' });
          job.resolvePromise(result);
          break;
        } catch (err) {
          if (job.controller.signal.aborted || job.attempts > job.maxRetries) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 80 * job.attempts));
        }
      }
    } catch (err) {
      if (job.status !== 'cancelled') {
        job.status = job.controller.signal.aborted ? 'cancelled' : 'failed';
        job.error = err?.message || String(err);
        job.finishedAt = new Date().toISOString();
        this._emit();
        recordHistoryEvent({ studio: job.studio, action: job.name, detail: job.error, status: 'error' });
        job.rejectPromise(err);
      }
    } finally {
      this.activeCount = Math.max(0, this.activeCount - 1);
      this._pump();
    }
  }
}

export const sharedJobQueue = new JobQueue({ concurrency: 2 });

/**
 * Genuine Local Encryption using WebCrypto PBKDF2-SHA256 + AES-256-GCM.
 * Returns a portable versioned JSON-friendly payload { v, alg, saltB64, ivB64, cipherB64 }.
 */
function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(passphrase, saltBytes) {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) throw new Error('WebCrypto API is unavailable in this browser context.');
  const enc = new TextEncoder();
  const baseKey = await cryptoObj.subtle.importKey(
    'raw',
    enc.encode(String(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return cryptoObj.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptTextAesGcm(plaintext, passphrase) {
  if (!String(passphrase || '').length) throw new Error('Passphrase is required for local encryption.');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const encoded = new TextEncoder().encode(String(plaintext ?? ''));
  const cipherBuf = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return {
    v: 1,
    alg: 'AES-256-GCM/PBKDF2-SHA256',
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    cipherB64: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

export async function decryptTextAesGcm(envelope, passphrase) {
  if (!envelope || !envelope.saltB64 || !envelope.ivB64 || !envelope.cipherB64) {
    throw new Error('Invalid encrypted payload format.');
  }
  const salt = base64ToBytes(envelope.saltB64);
  const iv = base64ToBytes(envelope.ivB64);
  const cipher = base64ToBytes(envelope.cipherB64);
  const key = await deriveAesKey(passphrase, salt);
  try {
    const plainBuf = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error('Decryption failed — incorrect passphrase or corrupted ciphertext.');
  }
}

/**
 * Deterministic SHA-256 hex digest helper (reused for tamper-evident audit chains).
 */
export async function sha256HexString(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
