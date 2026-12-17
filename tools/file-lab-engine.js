/**
 * Ops Workspace — Universal File Laboratory, Forensic File DNA Scanner,
 * Safe Visual Inspector & IndexedDB Document Time Machine Engine.
 * 100% Browser-Local · Zero External Uploads · Strict Archive-Bomb & Sandbox Guards.
 */

const MAGIC_SIGNATURES = [
  { name: 'PDF Document', ext: ['pdf'], mime: 'application/pdf', category: 'document', offset: 0, bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { name: 'PNG Image', ext: ['png'], mime: 'image/png', category: 'image', offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { name: 'JPEG Image', ext: ['jpg', 'jpeg', 'jpe'], mime: 'image/jpeg', category: 'image', offset: 0, bytes: [0xff, 0xd8, 0xff] },
  { name: 'GIF Image (89a)', ext: ['gif'], mime: 'image/gif', category: 'image', offset: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] },
  { name: 'GIF Image (87a)', ext: ['gif'], mime: 'image/gif', category: 'image', offset: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] },
  { name: 'BMP Image', ext: ['bmp'], mime: 'image/bmp', category: 'image', offset: 0, bytes: [0x42, 0x4d] },
  { name: 'TIFF Image (Little Endian)', ext: ['tif', 'tiff'], mime: 'image/tiff', category: 'image', offset: 0, bytes: [0x49, 0x49, 0x2a, 0x00] },
  { name: 'TIFF Image (Big Endian)', ext: ['tif', 'tiff'], mime: 'image/tiff', category: 'image', offset: 0, bytes: [0x4d, 0x4d, 0x00, 0x2a] },
  { name: 'ZIP / OOXML / EPUB Container', ext: ['zip', 'docx', 'xlsx', 'pptx', 'epub', 'odt', 'ods', 'jar'], mime: 'application/zip', category: 'archive', offset: 0, bytes: [0x50, 0x4b, 0x03, 0x04] },
  { name: 'ZIP Empty Archive', ext: ['zip'], mime: 'application/zip', category: 'archive', offset: 0, bytes: [0x50, 0x4b, 0x05, 0x06] },
  { name: 'GZIP Archive', ext: ['gz', 'tgz'], mime: 'application/gzip', category: 'archive', offset: 0, bytes: [0x1f, 0x8b] },
  { name: '7-Zip Archive', ext: ['7z'], mime: 'application/x-7z-compressed', category: 'archive', offset: 0, bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c] },
  { name: 'RAR Archive', ext: ['rar'], mime: 'application/vnd.rar', category: 'archive', offset: 0, bytes: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07] },
  { name: 'MP3 Audio (ID3)', ext: ['mp3'], mime: 'audio/mpeg', category: 'media', offset: 0, bytes: [0x49, 0x44, 0x33] },
  { name: 'OGG Media', ext: ['ogg', 'oga', 'ogv'], mime: 'audio/ogg', category: 'media', offset: 0, bytes: [0x4f, 0x67, 0x67, 0x53] },
  { name: 'FLAC Audio', ext: ['flac'], mime: 'audio/flac', category: 'media', offset: 0, bytes: [0x66, 0x4c, 0x61, 0x43] },
  { name: 'WebM / MKV Media', ext: ['webm', 'mkv'], mime: 'video/webm', category: 'media', offset: 0, bytes: [0x1a, 0x45, 0xdf, 0xa3] },
  { name: 'WASM Binary', ext: ['wasm'], mime: 'application/wasm', category: 'code', offset: 0, bytes: [0x00, 0x61, 0x73, 0x6d] },
];

const TEXT_EXTENSIONS = new Set([
  'txt', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'svg', 'md', 'markdown',
  'js', 'mjs', 'ts', 'css', 'yml', 'yaml', 'ini', 'log', 'sql', 'rtf',
]);

export function sanitizeFilename(rawName = 'file') {
  const leaf = String(rawName || 'file').replace(/^([.]{1,2}[\\/])+/, '');
  const base = leaf
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/^\.+/, '')
    .trim();
  const safe = base || 'unnamed_file';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(safe)) {
    return `file_${safe}`;
  }
  return safe.slice(0, 180);
}

export function getExtension(filename = '') {
  const clean = String(filename || '').trim();
  const dot = clean.lastIndexOf('.');
  if (dot <= 0 || dot === clean.length - 1) return '';
  return clean.slice(dot + 1).toLowerCase();
}

export function formatBytes(bytes = 0) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function bytesToHex(uint8, limit = 16) {
  const arr = uint8 instanceof Uint8Array ? uint8 : new Uint8Array(uint8 || []);
  const len = Math.min(arr.length, limit);
  const out = [];
  for (let i = 0; i < len; i++) {
    out.push(arr[i].toString(16).padStart(2, '0').toUpperCase());
  }
  return out.join(' ');
}

function isLikelyUtf8Text(bytes) {
  const sampleLen = Math.min(bytes.length, 4096);
  if (sampleLen === 0) return true;
  let suspicious = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0) return false;
    if (b < 0x09 || (b > 0x0d && b < 0x20)) suspicious++;
  }
  return suspicious / sampleLen < 0.03;
}

/**
 * Verifies real binary magic-byte headers vs declared file extension & MIME type.
 * Strictly separates verified binary facts from inferred text/extension attributes.
 */
export function detectFileSignature(rawBytes, filename = '', declaredMime = '') {
  const bytes = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes || []);
  const ext = getExtension(filename);
  const signatureHex = bytesToHex(bytes, 16);

  // RIFF container check (WebP vs WAV vs AVI)
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    const fourcc = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (fourcc === 'WEBP') {
      return {
        verifiedSignature: 'WebP Image (RIFF/WEBP)',
        verifiedMime: 'image/webp',
        expectedExtensions: ['webp'],
        category: 'image',
        extension: ext,
        declaredMime: declaredMime || 'unknown',
        extensionMismatch: Boolean(ext && ext !== 'webp'),
        signatureHex,
        verificationLevel: 'verified-magic-bytes',
      };
    }
    if (fourcc === 'WAVE') {
      return {
        verifiedSignature: 'WAV Audio (RIFF/WAVE)',
        verifiedMime: 'audio/wav',
        expectedExtensions: ['wav', 'wave'],
        category: 'media',
        extension: ext,
        declaredMime: declaredMime || 'unknown',
        extensionMismatch: Boolean(ext && !['wav', 'wave'].includes(ext)),
        signatureHex,
        verificationLevel: 'verified-magic-bytes',
      };
    }
  }

  // ISO BMFF / MP4 / AVIF check ('ftyp' at byte 4)
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).trim();
    const isAvif = brand === 'avif' || brand === 'avis';
    return {
      verifiedSignature: isAvif ? `AVIF Image (ftyp:${brand})` : `MP4 / ISO Media (ftyp:${brand})`,
      verifiedMime: isAvif ? 'image/avif' : 'video/mp4',
      expectedExtensions: isAvif ? ['avif'] : ['mp4', 'm4v', 'm4a', 'mov'],
      category: isAvif ? 'image' : 'media',
      extension: ext,
      declaredMime: declaredMime || 'unknown',
      extensionMismatch: Boolean(ext && !(isAvif ? ['avif'] : ['mp4', 'm4v', 'm4a', 'mov']).includes(ext)),
      signatureHex,
      verificationLevel: 'verified-magic-bytes',
    };
  }

  for (const sig of MAGIC_SIGNATURES) {
    if (bytes.length < sig.offset + sig.bytes.length) continue;
    let match = true;
    for (let i = 0; i < sig.bytes.length; i++) {
      if (bytes[sig.offset + i] !== sig.bytes[i]) {
        match = false;
        break;
      }
    }
    if (match) {
      let refinedCategory = sig.category;
      let refinedName = sig.name;
      if (sig.mime === 'application/zip') {
        if (ext === 'xlsx' || ext === 'ods') {
          refinedCategory = 'spreadsheet';
          refinedName = 'ZIP-based Spreadsheet (XLSX / ODS)';
        } else if (ext === 'docx' || ext === 'pptx' || ext === 'epub' || ext === 'odt') {
          refinedCategory = 'document';
          refinedName = `ZIP-based Document (${ext.toUpperCase()})`;
        }
      }
      return {
        verifiedSignature: refinedName,
        verifiedMime: sig.mime,
        expectedExtensions: sig.ext,
        category: refinedCategory,
        extension: ext,
        declaredMime: declaredMime || 'unknown',
        extensionMismatch: Boolean(ext && !sig.ext.includes(ext)),
        signatureHex,
        verificationLevel: 'verified-magic-bytes',
      };
    }
  }

  // UTF-8 text heuristics (clearly marked as inferred, not binary magic bytes)
  if (isLikelyUtf8Text(bytes)) {
    const preview = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 512)).trimStart();
    if (/^<svg[\s>]/i.test(preview) || (/^<\?xml/i.test(preview) && /<svg[\s>]/i.test(preview))) {
      return {
        verifiedSignature: 'SVG Vector Markup (Text Header)',
        verifiedMime: 'image/svg+xml',
        expectedExtensions: ['svg'],
        category: 'image',
        extension: ext,
        declaredMime: declaredMime || 'image/svg+xml',
        extensionMismatch: Boolean(ext && ext !== 'svg'),
        signatureHex,
        verificationLevel: 'inferred-text-structure',
      };
    }
    if (/^<!doctype\s+html|^<html[\s>]/i.test(preview)) {
      return {
        verifiedSignature: 'HTML Document (Text Header)',
        verifiedMime: 'text/html',
        expectedExtensions: ['html', 'htm'],
        category: 'code',
        extension: ext,
        declaredMime: declaredMime || 'text/html',
        extensionMismatch: Boolean(ext && !['html', 'htm'].includes(ext)),
        signatureHex,
        verificationLevel: 'inferred-text-structure',
      };
    }
    if (/^<\?xml/i.test(preview)) {
      return {
        verifiedSignature: 'XML Document (Text Header)',
        verifiedMime: 'application/xml',
        expectedExtensions: ['xml', 'svg', 'xhtml'],
        category: 'code',
        extension: ext,
        declaredMime: declaredMime || 'application/xml',
        extensionMismatch: Boolean(ext && !['xml', 'svg', 'xhtml', 'plist'].includes(ext)),
        signatureHex,
        verificationLevel: 'inferred-text-structure',
      };
    }
    if ((preview.startsWith('{') || preview.startsWith('[')) && ext === 'json') {
      return {
        verifiedSignature: 'JSON Structured Text',
        verifiedMime: 'application/json',
        expectedExtensions: ['json'],
        category: 'code',
        extension: ext,
        declaredMime: declaredMime || 'application/json',
        extensionMismatch: false,
        signatureHex,
        verificationLevel: 'inferred-text-structure',
      };
    }
    if (ext === 'csv' || ext === 'tsv') {
      return {
        verifiedSignature: ext === 'tsv' ? 'Tab-Separated Values (TSV)' : 'Comma-Separated Values (CSV)',
        verifiedMime: ext === 'tsv' ? 'text/tab-separated-values' : 'text/csv',
        expectedExtensions: [ext],
        category: 'spreadsheet',
        extension: ext,
        declaredMime: declaredMime || 'text/csv',
        extensionMismatch: false,
        signatureHex,
        verificationLevel: 'inferred-text-structure',
      };
    }
    return {
      verifiedSignature: TEXT_EXTENSIONS.has(ext) ? `Plain / Structured Text (.${ext})` : 'UTF-8 Plain Text',
      verifiedMime: 'text/plain',
      expectedExtensions: ext ? [ext] : ['txt'],
      category: ['js', 'ts', 'css', 'json', 'xml', 'html', 'sql', 'yml', 'yaml'].includes(ext) ? 'code' : 'document',
      extension: ext,
      declaredMime: declaredMime || 'text/plain',
      extensionMismatch: false,
      signatureHex,
      verificationLevel: 'inferred-text-structure',
    };
  }

  return {
    verifiedSignature: 'Unrecognized Binary Format',
    verifiedMime: 'application/octet-stream',
    expectedExtensions: [],
    category: 'other',
    extension: ext,
    declaredMime: declaredMime || 'application/octet-stream',
    extensionMismatch: false,
    signatureHex,
    verificationLevel: 'unknown-binary',
  };
}

/**
 * Pure JavaScript RFC 1321 MD5 implementation.
 * Explicitly provided for legacy checksum verification only (never for security/passwords).
 */
export function computeMd5Hex(input) {
  const bytes = typeof input === 'string'
    ? new TextEncoder().encode(input)
    : input instanceof Uint8Array
      ? input
      : new Uint8Array(input || []);

  const len = bytes.length;
  const paddedLen = (((len + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[len] = 0x80;
  const bitLen = len * 8;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < paddedLen; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const sum = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((sum << S[i]) | (sum >>> (32 - S[i])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return Array.from(out).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function digestHex(algo, bytes) {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const hashBuf = await subtle.digest(algo, bytes);
    return Array.from(new Uint8Array(hashBuf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  throw new Error('Web Crypto SubtleCrypto is unavailable in this environment.');
}

/**
 * Computes SHA-256 (primary verified integrity hash), SHA-512, and legacy MD5.
 */
export async function computeFileHashes(rawBytes) {
  const bytes = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes || []);
  const [sha256, sha512] = await Promise.all([
    digestHex('SHA-256', bytes),
    digestHex('SHA-512', bytes),
  ]);
  const md5 = computeMd5Hex(bytes);
  return { sha256, sha512, md5 };
}

export function verifyHashMatch(expectedHash, actualHashes) {
  const clean = String(expectedHash || '').trim().toLowerCase().replace(/[^a-f0-9]/g, '');
  if (!clean) return { matched: false, algorithm: null, reason: 'Enter a hash digest to verify.' };
  if (clean.length === 64) {
    return {
      matched: clean === String(actualHashes.sha256 || '').toLowerCase(),
      algorithm: 'SHA-256',
      reason: clean === actualHashes.sha256 ? 'Exact SHA-256 match verified.' : 'SHA-256 digest does NOT match.',
    };
  }
  if (clean.length === 128) {
    return {
      matched: clean === String(actualHashes.sha512 || '').toLowerCase(),
      algorithm: 'SHA-512',
      reason: clean === actualHashes.sha512 ? 'Exact SHA-512 match verified.' : 'SHA-512 digest does NOT match.',
    };
  }
  if (clean.length === 32) {
    return {
      matched: clean === String(actualHashes.md5 || '').toLowerCase(),
      algorithm: 'MD5 (Legacy)',
      reason: clean === actualHashes.md5
        ? 'Exact MD5 match (legacy comparison only — prefer SHA-256 for security).'
        : 'MD5 digest does NOT match.',
    };
  }
  return {
    matched: false,
    algorithm: 'Unknown',
    reason: `Unrecognized digest length (${clean.length} hex chars). Expected 32 (MD5), 64 (SHA-256), or 128 (SHA-512).`,
  };
}

/**
 * Groups files by exact SHA-256 digest to find byte-identical duplicates.
 */
export function findDuplicateGroups(items = []) {
  const map = new Map();
  for (const item of items) {
    if (!item?.sha256) continue;
    const list = map.get(item.sha256) || [];
    list.push(item);
    map.set(item.sha256, list);
  }
  const groups = [];
  for (const [sha256, list] of map.entries()) {
    if (list.length > 1) {
      groups.push({ sha256, count: list.length, wastedBytes: (list.length - 1) * (list[0].size || 0), files: list });
    }
  }
  return groups;
}

/**
 * Safe batch renaming preview & generator (never allows path traversal or illegal chars).
 */
export function generateBatchRenamePlan(files = [], { prefix = '', suffix = '', startIndex = 1, padWidth = 3, replaceFrom = '', replaceTo = '', caseMode = 'keep' } = {}) {
  return files.map((file, idx) => {
    const orig = String(file.name || `file_${idx + 1}`);
    const ext = getExtension(orig);
    let stem = ext ? orig.slice(0, -(ext.length + 1)) : orig;
    if (replaceFrom) {
      stem = stem.split(replaceFrom).join(replaceTo || '');
    }
    if (caseMode === 'lower') stem = stem.toLowerCase();
    else if (caseMode === 'upper') stem = stem.toUpperCase();
    else if (caseMode === 'slug') stem = stem.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    const seq = padWidth > 0 ? String(Number(startIndex) + idx).padStart(padWidth, '0') : '';
    const parts = [prefix, stem, suffix, seq].filter(Boolean);
    const nextBase = sanitizeFilename(parts.join('_') || `file_${idx + 1}`);
    const newName = ext ? `${nextBase}.${ext}` : nextBase;
    return { id: file.id, oldName: orig, newName };
  });
}

/**
 * Archive-Bomb Protection & Safe ZIP Structure Inspector.
 * Checks entry count, total uncompressed size, compression ratio, and path traversal safety.
 */
export function inspectZipArchiveSafe(jsZipInstance, { maxEntries = 500, maxTotalBytes = 150 * 1024 * 1024, maxRatio = 100 } = {}) {
  const entries = [];
  let totalUncompressed = 0;
  let totalCompressed = 0;
  const warnings = [];
  let blocked = false;

  const names = Object.keys(jsZipInstance?.files || {});
  if (names.length > maxEntries) {
    warnings.push(`Archive contains ${names.length} entries (exceeds safe limit of ${maxEntries}).`);
    blocked = true;
  }

  for (const name of names.slice(0, maxEntries)) {
    const entry = jsZipInstance.files[name];
    const isUnsafePath = /(^\/|^[a-zA-Z]:|\.\.[\\/]|\\\.\.)/.test(name);
    if (isUnsafePath) {
      warnings.push(`Blocked unsafe path traversal entry: ${name}`);
    }
    const uncomp = Number(entry?._data?.uncompressedSize || 0);
    const comp = Number(entry?._data?.compressedSize || 0);
    totalUncompressed += uncomp;
    totalCompressed += comp;
    entries.push({
      name,
      dir: Boolean(entry.dir),
      uncompressedSize: uncomp,
      compressedSize: comp,
      unsafePath: isUnsafePath,
    });
  }

  if (totalUncompressed > maxTotalBytes) {
    warnings.push(`Uncompressed size (${formatBytes(totalUncompressed)}) exceeds safe browser limit (${formatBytes(maxTotalBytes)}).`);
    blocked = true;
  }
  const ratio = totalCompressed > 0 ? totalUncompressed / totalCompressed : 1;
  if (totalUncompressed > 5 * 1024 * 1024 && ratio > maxRatio) {
    warnings.push(`Suspicious compression ratio (${ratio.toFixed(1)}:1) flagged by archive-bomb guard.`);
    blocked = true;
  }

  return {
    entryCount: names.length,
    totalUncompressed,
    totalCompressed,
    compressionRatio: Number(ratio.toFixed(2)),
    blocked,
    warnings,
    entries,
  };
}

/**
 * Builds a structured Forensic DNA Verification Report (JSON & plain text).
 */
export function buildForensicReport(fileRecord) {
  const timestamp = new Date().toISOString();
  const report = {
    tool: 'Ops Workspace — File DNA Scanner',
    generatedAt: timestamp,
    processingLocation: '100% Browser-Local (Zero Files Uploaded)',
    verifiedFacts: {
      fileName: fileRecord.name,
      exactByteSize: fileRecord.size,
      formattedSize: formatBytes(fileRecord.size),
      sha256: fileRecord.sha256,
      sha512: fileRecord.sha512,
      md5LegacyOnly: fileRecord.md5,
      magicBytesHex: fileRecord.signature?.signatureHex || '',
      detectedSignature: fileRecord.signature?.verifiedSignature || 'Unknown',
      verificationLevel: fileRecord.signature?.verificationLevel || 'unknown',
      extensionMatchesSignature: !fileRecord.signature?.extensionMismatch,
    },
    inferredAttributes: {
      fileExtension: fileRecord.signature?.extension || '(none)',
      browserDeclaredMime: fileRecord.signature?.declaredMime || 'unknown',
      inferredCategory: fileRecord.signature?.category || 'other',
      lastModified: fileRecord.lastModified ? new Date(fileRecord.lastModified).toISOString() : 'unavailable',
    },
  };
  return report;
}

/**
 * Document Time Machine — IndexedDB Local Checkpoint Vault.
 * Persists named document versions locally without overwriting originals.
 */
const TM_DB_NAME = 'ops_workspace_time_machine_v1';
const TM_STORE = 'checkpoints';

function openTimeMachineDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser context.'));
      return;
    }
    const req = indexedDB.open(TM_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TM_STORE)) {
        const store = db.createObjectStore(TM_STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local version vault.'));
  });
}

export async function saveTimeMachineCheckpoint({ label, fileName, mimeType, bytes, sha256, textPreview = '' }) {
  const db = await openTimeMachineDb();
  const id = `cp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const copy = bytes instanceof Uint8Array ? new Uint8Array(bytes) : new Uint8Array(bytes || []);
  const record = {
    id,
    label: String(label || `Checkpoint — ${fileName}`).slice(0, 120),
    fileName: sanitizeFilename(fileName),
    mimeType: String(mimeType || 'application/octet-stream'),
    size: copy.byteLength,
    sha256: String(sha256 || ''),
    createdAt: new Date().toISOString(),
    textPreview: String(textPreview || '').slice(0, 8000),
    bytes: copy,
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TM_STORE, 'readwrite');
    tx.objectStore(TM_STORE).put(record);
    tx.oncomplete = () => { db.close(); resolve(record); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('Failed to save checkpoint.')); };
  });
}

export async function listTimeMachineCheckpoints() {
  const db = await openTimeMachineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TM_STORE, 'readonly');
    const req = tx.objectStore(TM_STORE).getAll();
    req.onsuccess = () => {
      db.close();
      const rows = (req.result || []).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      resolve(rows);
    };
    req.onerror = () => { db.close(); reject(req.error || new Error('Failed to list checkpoints.')); };
  });
}

export async function deleteTimeMachineCheckpoint(id) {
  const db = await openTimeMachineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TM_STORE, 'readwrite');
    tx.objectStore(TM_STORE).delete(id);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('Failed to delete checkpoint.')); };
  });
}
