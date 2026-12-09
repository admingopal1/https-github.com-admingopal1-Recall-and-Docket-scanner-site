// Shared core utilities for all modular PDF engines.
// Pure ES module: runs identically in browser ESM and Node unit tests.

export function toWinAnsiSafe(text) {
  return String(text || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\t/g, '    ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

export function hexToPdfRgb(pdfLib, hex) {
  const clean = String(hex || '#0f172a').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return pdfLib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

// Validate raw bytes have a valid PDF signature (%PDF-x.y within first 1024 bytes per PDF spec)
export function validatePdfHeader(bytes) {
  if (!bytes || !bytes.byteLength) {
    return { ok: false, version: null, error: 'File is empty (0 bytes).' };
  }
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const headLen = Math.min(1024, u8.byteLength);
  let headerStr = '';
  for (let i = 0; i < headLen; i++) headerStr += String.fromCharCode(u8[i]);
  const m = headerStr.match(/%PDF-(\d\.\d)/);
  if (!m) {
    return { ok: false, version: null, error: 'Missing %PDF header signature. This file does not appear to be a valid PDF.' };
  }
  return { ok: true, version: m[1], byteLength: u8.byteLength };
}

// Parse human page range specs like "1-3, 5, 8-10" into sorted unique 0-based page indices or grouped ranges
export function parsePageRanges(rangeSpec, totalPages, { grouped = false } = {}) {
  const raw = String(rangeSpec || '').trim();
  if (!raw) throw new Error('Enter page numbers or ranges (for example: 1-3, 5).');
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Enter at least one valid page number or range.');

  const groups = [];
  const flatSet = new Set();

  for (const part of parts) {
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw new Error(`Invalid page range "${part}". Use numbers like "1-3, 5".`);
    const start = Number(m[1]);
    const end = m[2] !== undefined ? Number(m[2]) : start;
    if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
      throw new Error(`Page range "${part}" is outside this PDF (1–${totalPages}).`);
    }
    if (end < start) {
      throw new Error(`Range "${part}" has end page smaller than start page.`);
    }
    const group = [];
    for (let p = start; p <= end; p++) {
      group.push(p - 1);
      flatSet.add(p - 1);
    }
    groups.push(group);
  }

  return grouped ? groups : Array.from(flatSet).sort((a, b) => a - b);
}

// Safely dispose a browser canvas backing store to prevent mobile/desktop GPU OOM on large PDFs
export function releaseCanvas(canvas) {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {}
}

// Verify generated PDF bytes open cleanly in pdf-lib (and optionally PDF.js) with expected page count
export async function verifyPdfBytesIntegrity(pdfLib, bytes, { expectedPages = null, pdfJs = null } = {}) {
  const hdr = validatePdfHeader(bytes);
  if (!hdr.ok) return { ok: false, error: hdr.error, pageCount: 0, version: null };
  try {
    const doc = await pdfLib.PDFDocument.load(bytes, { ignoreEncryption: true });
    const pageCount = doc.getPageCount();
    if (pageCount < 1) return { ok: false, error: 'Output PDF contains zero pages.', pageCount: 0, version: hdr.version };
    if (expectedPages !== null && pageCount !== expectedPages) {
      return { ok: false, error: `Expected ${expectedPages} page(s), got ${pageCount}.`, pageCount, version: hdr.version };
    }
    if (pdfJs) {
      let jsDoc = null;
      try {
        jsDoc = await pdfJs.getDocument({ data: bytes.slice() }).promise;
        if (jsDoc.numPages !== pageCount) {
          return { ok: false, error: `PDF.js page count mismatch (${jsDoc.numPages} vs ${pageCount}).`, pageCount, version: hdr.version };
        }
      } finally {
        if (jsDoc && typeof jsDoc.destroy === 'function') { try { await jsDoc.destroy(); } catch {} }
      }
    }
    return { ok: true, pageCount, version: hdr.version, byteLength: bytes.byteLength };
  } catch (err) {
    return { ok: false, error: err?.message || 'Output PDF failed structural load verification.', pageCount: 0, version: hdr.version };
  }
}

export function normalizePdfError(err, fallback = 'PDF operation failed.') {
  const msg = String(err?.message || err || '');
  if (/password/i.test(msg) || err?.name === 'PasswordException') {
    return 'This PDF is password-protected. Enter the correct password or unlock it in Protect & Secure first.';
  }
  if (/encrypted/i.test(msg)) {
    return 'This PDF is encrypted. Unlock it with a valid password before modifying.';
  }
  if (/memory|allocation|out of memory/i.test(msg)) {
    return 'Browser memory limit reached for this file size. Try processing a smaller page range or lower resolution.';
  }
  return msg || fallback;
}
