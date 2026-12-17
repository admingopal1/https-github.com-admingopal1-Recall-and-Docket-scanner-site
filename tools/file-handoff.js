/**
 * Ops Workspace — Zero-Reupload Cross-Studio File Handoff & Clipboard Paste Engine
 * Stores files 100% locally in browser IndexedDB (15-minute TTL) so users can:
 *  - Drop or paste a file on the Homepage and open ANY tool with the file pre-loaded
 *  - Send edited/compressed outputs directly from Image Studio -> Markup / Pipelines / PDF
 *  - Press Ctrl+V / Cmd+V anywhere inside a studio to paste screenshots or files instantly
 */

const DB_NAME = 'ow_file_handoff_v1';
const STORE_NAME = 'handoff';
const RECORD_KEY = 'latest';
const TTL_MS = 15 * 60 * 1000;

function openHandoffDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB unavailable'));
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open handoff DB'));
  });
}

export function matchesAcceptFilter(fileLike, accept) {
  if (!accept || !fileLike) return true;
  const name = String(fileLike.name || '').toLowerCase();
  const type = String(fileLike.type || '').toLowerCase();
  const rules = String(accept)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!rules.length) return true;
  return rules.some((rule) => {
    if (rule === '*/*') return true;
    if (rule.startsWith('.')) return name.endsWith(rule);
    if (rule.endsWith('/*')) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

/**
 * Saves a File or Blob locally into IndexedDB for seamless cross-studio handoff.
 */
export async function saveHandoffFile(fileOrBlob, overrideName = '', sourceLabel = 'Ops Workspace') {
  if (!fileOrBlob) return false;
  try {
    const db = await openHandoffDb();
    const name = overrideName || fileOrBlob.name || `pasted-file-${Date.now()}`;
    const type = fileOrBlob.type || 'application/octet-stream';
    const buffer = await fileOrBlob.arrayBuffer();
    const record = {
      name,
      type,
      size: buffer.byteLength,
      buffer,
      sourceLabel,
      savedAt: Date.now(),
    };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks if a fresh handed-off file exists and matches the optional `accept` filter.
 * By default consumes (deletes) the handoff record once delivered so page refreshes stay clean.
 */
export async function consumeHandoffFile({ accept = '', consume = true, requireParam = true } = {}) {
  try {
    if (requireParam && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('handoff') !== '1') return null;
    }
    const db = await openHandoffDb();
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (!record || !record.buffer) {
      db.close();
      return null;
    }
    if (Date.now() - (record.savedAt || 0) > TTL_MS) {
      if (consume) {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(RECORD_KEY);
      }
      db.close();
      return null;
    }
    if (accept && !matchesAcceptFilter(record, accept)) {
      db.close();
      return null;
    }
    if (consume) {
      await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(RECORD_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
    db.close();
    const blob = new Blob([record.buffer], { type: record.type || 'application/octet-stream' });
    let file;
    try {
      file = new File([blob], record.name || 'handoff-file', {
        type: record.type || 'application/octet-stream',
        lastModified: record.savedAt || Date.now(),
      });
    } catch {
      blob.name = record.name || 'handoff-file';
      file = blob;
    }
    return {
      file,
      sourceLabel: record.sourceLabel || 'Ops Workspace',
    };
  } catch {
    return null;
  }
}

/**
 * Helper to append `?handoff=1` (or `&handoff=1`) cleanly to any internal tool URL.
 */
export function buildHandoffUrl(href) {
  if (!href) return href;
  const [base, hash = ''] = String(href).split('#');
  const sep = base.includes('?') ? '&' : '?';
  const next = base.includes('handoff=1') ? base : `${base}${sep}handoff=1`;
  return hash ? `${next}#${hash}` : next;
}

/**
 * Navigates to another Ops Workspace studio with a File/Blob pre-loaded via IndexedDB handoff.
 */
export async function handoffAndOpen(href, fileOrBlob, name = '', sourceLabel = 'Ops Workspace') {
  const ok = await saveHandoffFile(fileOrBlob, name, sourceLabel);
  if (typeof window !== 'undefined') {
    window.location.href = ok ? buildHandoffUrl(href) : href;
  }
  return ok;
}

/**
 * Wires global Ctrl+V / Cmd+V clipboard file/screenshot paste for a studio.
 */
export function wireClipboardPaste(onFiles, { accept = '' } = {}) {
  if (typeof window === 'undefined' || typeof onFiles !== 'function') return () => {};
  const handler = (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) {
      // Allow normal text paste inside text inputs unless clipboard specifically contains image files
      const hasImageFile = Array.from(e.clipboardData?.items || []).some((it) => it.kind === 'file');
      if (!hasImageFile) return;
    }
    const items = Array.from(e.clipboardData?.items || []);
    const files = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f && (!accept || matchesAcceptFilter(f, accept))) {
          const named = f.name && f.name !== 'image.png'
            ? f
            : new File([f], `screenshot-${Date.now()}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type || 'image/png' });
          files.push(named);
        }
      }
    }
    if (files.length) {
      e.preventDefault();
      onFiles(files);
    }
  };
  window.addEventListener('paste', handler);
  return () => window.removeEventListener('paste', handler);
}
