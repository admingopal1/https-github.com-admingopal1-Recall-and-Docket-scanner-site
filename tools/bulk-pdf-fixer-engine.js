/**
 * Ops Workspace — Bulk PDF Fixer, Extension Recovery & Deep Validation Engine
 * Pure ES module (browser + Node test compatible, zero DOM dependencies).
 *
 * Guarantees:
 * - Zero file bytes modified unless user explicitly invokes structural repair.
 * - Magic-byte + structural PDF validation (never trusts filenames or headers blindly).
 * - Memory-safe slice inspection + STORE-mode chunked ZIP export + traversal sanitization.
 */

export const FIXER_STATUS = {
  PENDING: 'pending',
  SCANNING: 'scanning',
  VERIFIED: 'verified',
  CORRECTED: 'corrected',
  SUSPICIOUS: 'suspicious',
  INVALID: 'invalid',
};

export const HEAD_SLICE_BYTES = 4096;
export const TAIL_SLICE_BYTES = 8192;
export const PDF_HEADER_SEARCH_LIMIT = 1024;
export const DEFAULT_DEEP_PARSE_MAX_BYTES = 35 * 1024 * 1024; // 35 MB default per-file cap for full DOM load
export const DEFAULT_ZIP_PART_MAX_BYTES = 250 * 1024 * 1024; // 250 MB safe browser Blob cap per ZIP part

const NON_PDF_MAGIC_SIGNATURES = [
  { name: 'PNG Image', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { name: 'JPEG Image', bytes: [0xff, 0xd8, 0xff] },
  { name: 'GIF89a Image', bytes: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] },
  { name: 'GIF87a Image', bytes: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] },
  { name: 'BMP Image', bytes: [0x42, 0x4d] },
  { name: 'TIFF Image (LE)', bytes: [0x49, 0x49, 0x2a, 0x00] },
  { name: 'TIFF Image (BE)', bytes: [0x4d, 0x4d, 0x00, 0x2a] },
  { name: 'ZIP / OOXML / EPUB Container', bytes: [0x50, 0x4b, 0x03, 0x04] },
  { name: 'ZIP Empty Archive', bytes: [0x50, 0x4b, 0x05, 0x06] },
  { name: 'GZIP Archive', bytes: [0x1f, 0x8b] },
  { name: '7-Zip Archive', bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c] },
  { name: 'RAR Archive', bytes: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07] },
  { name: 'Windows Executable (PE)', bytes: [0x4d, 0x5a] },
  { name: 'Linux ELF Binary', bytes: [0x7f, 0x45, 0x4c, 0x46] },
  { name: 'MP3 Audio (ID3)', bytes: [0x49, 0x44, 0x33] },
  { name: 'OGG Media', bytes: [0x4f, 0x67, 0x67, 0x53] },
  { name: 'FLAC Audio', bytes: [0x66, 0x4c, 0x61, 0x43] },
  { name: 'WebM / MKV Media', bytes: [0x1a, 0x45, 0xdf, 0xa3] },
  { name: 'WASM Binary', bytes: [0x00, 0x61, 0x73, 0x6d] },
];

const KNOWN_WRONG_EXTENSIONS = new Set([
  'txt', 'text', 'bin', 'dat', 'tmp', 'temp', 'download', 'part', 'crdownload', 'partial',
  'php', 'asp', 'aspx', 'jsp', 'cfm', 'cgi', 'pl', 'html', 'htm', 'xhtml', 'xml', 'json',
  'csv', 'tsv', 'jpg', 'jpeg', 'jpe', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'svg',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'rtf', 'odt', 'ods', 'zip', 'rar', '7z',
  'tar', 'gz', 'bz2', 'exe', 'msi', 'dmg', 'iso', 'eml', 'msg', 'log', 'bak', 'old', 'out',
  'file', 'unknown', 'ashx', 'do', 'action',
]);

export function sanitizePdfFilename(rawName = 'document.pdf', fallback = 'document.pdf') {
  const normalized = String(rawName || fallback)
    .replace(/\\/g, '/')
    .split('/')
    .pop() || fallback;
  const cleaned = normalized
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const safe = cleaned || fallback;
  const finalName = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(safe)
    ? `pdf_${safe}`
    : safe;
  return finalName.slice(0, 180);
}

export function sanitizeZipPath(rawPath = 'document.pdf') {
  const cleaned = String(rawPath || 'document.pdf')
    .replace(/\u0000/g, '')
    .replace(/\\/g, '/')
    .replace(/^[a-zA-Z]:/, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => sanitizePdfFilename(seg, 'file'));
  return cleaned.length ? cleaned.join('/') : 'document.pdf';
}

export function splitNameAndExtension(filename = '') {
  const leaf = String(filename || '').replace(/\\/g, '/').split('/').pop() || '';
  const trimmed = leaf.trim();
  const dot = trimmed.lastIndexOf('.');
  if (dot <= 0 || dot === trimmed.length - 1) {
    return { stem: trimmed || 'document', ext: '', rawDotExt: '' };
  }
  const rawDotExt = trimmed.slice(dot + 1);
  return {
    stem: trimmed.slice(0, dot),
    ext: rawDotExt.toLowerCase(),
    rawDotExt,
  };
}

export function ensurePdfExtension(filename = 'document') {
  const safe = sanitizePdfFilename(filename, 'document.pdf');
  const { ext } = splitNameAndExtension(safe);
  if (ext === 'pdf') return safe.replace(/\.pdf$/i, '.pdf');
  return `${safe}.pdf`;
}

export function classifyPdfFilenameExtension(originalName = '') {
  const safe = sanitizePdfFilename(originalName, 'unnamed_pdf');
  const { stem, ext } = splitNameAndExtension(safe);
  if (!ext) {
    return {
      extensionIssue: 'missing',
      originalExt: '',
      baseStem: stem,
      suggestedPdfName: `${stem}.pdf`,
      issueLabel: 'Missing .pdf extension',
    };
  }
  if (ext === 'pdf') {
    return {
      extensionIssue: 'ok',
      originalExt: 'pdf',
      baseStem: stem,
      suggestedPdfName: `${stem}.pdf`,
      issueLabel: 'Valid .pdf extension',
    };
  }
  // Distinguish real wrong extensions vs dotted ID numbers (e.g. "invoice.202604" -> keep full name + .pdf)
  const looksLikeWrongExt = KNOWN_WRONG_EXTENSIONS.has(ext) || (/^[a-z][a-z0-9]{0,5}$/.test(ext) && !/^v?\d+$/.test(ext));
  if (looksLikeWrongExt) {
    return {
      extensionIssue: 'wrong',
      originalExt: ext,
      baseStem: stem,
      suggestedPdfName: `${stem}.pdf`,
      issueLabel: `Wrong extension (.${ext} → .pdf)`,
    };
  }
  return {
    extensionIssue: 'missing',
    originalExt: ext,
    baseStem: safe,
    suggestedPdfName: `${safe}.pdf`,
    issueLabel: `Missing .pdf suffix (ends with .${ext})`,
  };
}

export function resolveUniquePdfFilename(desiredName, usedLowerSet) {
  const clean = ensurePdfExtension(sanitizePdfFilename(desiredName, 'document.pdf'));
  const { stem } = splitNameAndExtension(clean);
  let candidate = `${stem}.pdf`;
  let counter = 2;
  while (usedLowerSet.has(candidate.toLowerCase())) {
    candidate = `${stem}_${counter}.pdf`;
    counter++;
  }
  usedLowerSet.add(candidate.toLowerCase());
  return candidate;
}

export function formatCustomPdfFilename(item, opts = {}, seqIndex = 1) {
  const preserveOriginal = opts.preserveOriginal !== false;
  const pattern = String(opts.pattern || '{name}').trim() || '{name}';
  const padWidth = Math.max(1, Math.min(8, Number(opts.padWidth || 3)));
  const extInfo = classifyPdfFilenameExtension(item?.originalName || item?.name || 'document');

  if (preserveOriginal) {
    return extInfo.suggestedPdfName;
  }

  const indexToken = String(seqIndex).padStart(padWidth, '0');
  const tokens = {
    name: extInfo.baseStem || 'document',
    index: indexToken,
    origExt: extInfo.originalExt || 'none',
    version: item?.pdfVersion || 'unknown',
    pages: item?.pageCount != null ? String(item.pageCount) : '0',
    status: item?.status || 'pdf',
  };

  let formatted = pattern.replace(/\{(name|index|origExt|version|pages|status)\}/g, (_m, k) => tokens[k] ?? '');
  formatted = formatted.replace(/\.pdf$/i, '');
  const sanitized = sanitizePdfFilename(formatted || `document_${indexToken}`, `document_${indexToken}`);
  return ensurePdfExtension(sanitized);
}

export function detectNonPdfMagic(headBytes) {
  const bytes = headBytes instanceof Uint8Array ? headBytes : new Uint8Array(headBytes || []);
  if (!bytes.length) return null;

  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    const fourcc = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (fourcc === 'WEBP') return 'WebP Image';
    if (fourcc === 'WAVE') return 'WAV Audio';
    if (fourcc === 'AVI ') return 'AVI Video';
    return 'RIFF Media Container';
  }
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    return 'MP4 / ISO BMFF Media';
  }

  for (const sig of NON_PDF_MAGIC_SIGNATURES) {
    if (bytes.length < sig.bytes.length) continue;
    let ok = true;
    for (let i = 0; i < sig.bytes.length; i++) {
      if (bytes[i] !== sig.bytes[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return sig.name;
  }

  // Check UTF-8 text signatures (HTML, XML, SVG, JSON, plain text)
  const sampleLen = Math.min(bytes.length, 512);
  let zeroOrCtrl = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0 || (b < 0x09 || (b > 0x0d && b < 0x20))) zeroOrCtrl++;
  }
  if (zeroOrCtrl === 0) {
    const text = decodeAsciiLatin1(bytes.subarray(0, sampleLen)).trimStart();
    if (/^(?:\xEF\xBB\xBF)?<!doctype\s+html|^<html[\s>]/i.test(text)) return 'HTML Web Page';
    if (/^(?:\xEF\xBB\xBF)?<svg[\s>]/i.test(text)) return 'SVG Vector Graphic';
    if (/^(?:\xEF\xBB\xBF)?<\?xml/i.test(text)) return 'XML Document';
    if (/^[\[{]/.test(text)) return 'JSON / Structured Text';
    return 'Plain Text Document';
  }
  return null;
}

function decodeAsciiLatin1(u8) {
  let out = '';
  for (let i = 0; i < u8.length; i++) {
    out += String.fromCharCode(u8[i]);
  }
  return out;
}

/**
 * Synchronous structural PDF inspection from header slice (<=4KB) and tail slice (<=8KB).
 * Reads minimal bytes so 5,000+ files or multi-hundred-MB non-PDF blobs fail instantly without OOM.
 */
export function inspectPdfSlices(headBytes, tailBytes, totalSize, originalName = '') {
  const head = headBytes instanceof Uint8Array ? headBytes : new Uint8Array(headBytes || []);
  const tail = tailBytes instanceof Uint8Array ? tailBytes : new Uint8Array(tailBytes || []);
  const size = Number(totalSize ?? head.byteLength) || 0;
  const extInfo = classifyPdfFilenameExtension(originalName);

  if (size === 0 || head.byteLength === 0) {
    return {
      status: FIXER_STATUS.INVALID,
      code: 'EMPTY_FILE',
      isPdfSignature: false,
      pdfVersion: null,
      headerOffset: -1,
      hasEofMarker: false,
      hasXrefOrRoot: false,
      hasEncryptDict: false,
      detectedActualType: 'Empty (0 bytes)',
      extensionIssue: extInfo.extensionIssue,
      suggestedPdfName: null,
      reason: 'Empty file (0 bytes) — excluded safely.',
      warnings: ['Zero-byte file cannot contain a valid PDF.'],
    };
  }

  const headWindow = head.subarray(0, Math.min(PDF_HEADER_SEARCH_LIMIT, head.byteLength));
  const headStr = decodeAsciiLatin1(headWindow);
  const pdfMatch = headStr.match(/%PDF-(\d)\.(\d)/);

  if (!pdfMatch) {
    const actualType = detectNonPdfMagic(head);
    const mismatchNote = extInfo.extensionIssue === 'ok'
      ? ' Note: Filename ends in .pdf, but file bytes do not match PDF format.'
      : '';
    return {
      status: FIXER_STATUS.INVALID,
      code: actualType ? 'FAKE_OR_NON_PDF' : 'NO_PDF_HEADER',
      isPdfSignature: false,
      pdfVersion: null,
      headerOffset: -1,
      hasEofMarker: false,
      hasXrefOrRoot: false,
      hasEncryptDict: false,
      detectedActualType: actualType || 'Unrecognized binary data',
      extensionIssue: extInfo.extensionIssue,
      suggestedPdfName: null,
      reason: actualType
        ? `Not a PDF — detected ${actualType} bytes without %PDF- signature in first 1024 bytes.${mismatchNote}`
        : `Missing %PDF- header signature within the first 1024 bytes.${mismatchNote}`,
      warnings: ['Excluded from PDF output because header signature check failed.'],
    };
  }

  const headerOffset = pdfMatch.index ?? 0;
  const pdfVersion = `${pdfMatch[1]}.${pdfMatch[2]}`;
  const tailStr = decodeAsciiLatin1(tail);
  const fullPreviewStr = size <= HEAD_SLICE_BYTES ? headStr : `${headStr}\n${tailStr}`;

  const warnings = [];
  if (headerOffset > 0) {
    warnings.push(`%PDF-${pdfVersion} starts at byte offset ${headerOffset} (expected byte 0; preamble garbage exists).`);
  }
  const majorVer = Number(pdfMatch[1]);
  const minorVer = Number(pdfMatch[2]);
  if (majorVer < 1 || majorVer > 2 || (majorVer === 2 && minorVer > 1)) {
    warnings.push(`Unusual PDF version "%PDF-${pdfVersion}".`);
  }

  const hasEofMarker = /%%EOF[\r\n\s\x00]*$/i.test(tailStr.slice(-1024)) || tailStr.includes('%%EOF');
  const hasStartXref = /startxref\s+\d+/i.test(tailStr) || /startxref/i.test(fullPreviewStr);
  const hasObjectKeyword = /\b\d+\s+\d+\s+obj\b/.test(headStr) || /\b\d+\s+\d+\s+obj\b/.test(tailStr);
  const hasXrefOrRoot = /xref|\/Type\s*\/XRef|\/Root\b|\/Catalog\b|\/Linearized\b/.test(fullPreviewStr);
  const hasEncryptDict = /\/Encrypt\b/.test(fullPreviewStr);

  if (size < 64) {
    return {
      status: FIXER_STATUS.SUSPICIOUS,
      code: 'TRUNCATED_SMALL',
      isPdfSignature: true,
      pdfVersion,
      headerOffset,
      hasEofMarker,
      hasXrefOrRoot,
      hasEncryptDict,
      detectedActualType: `PDF Header v${pdfVersion} (Truncated)`,
      extensionIssue: extInfo.extensionIssue,
      suggestedPdfName: extInfo.suggestedPdfName,
      reason: `Has %PDF-${pdfVersion} signature, but total size (${size} bytes) is truncated and invalid.`,
      warnings: [...warnings, 'File is smaller than a minimal valid PDF structure (< 64 bytes).'],
    };
  }

  if (!hasEofMarker) {
    warnings.push('Missing trailing %%EOF end-of-file marker (file may be truncated or incomplete).');
  }
  if (!hasStartXref && !hasXrefOrRoot) {
    warnings.push('Missing startxref pointer or trailer/xref catalog markers.');
  }
  if (!hasObjectKeyword) {
    warnings.push('No PDF indirect object definitions ("obj") found in header/tail slices.');
  }

  const looksStructurallySuspicious = !hasEofMarker || (!hasStartXref && !hasXrefOrRoot) || !hasObjectKeyword || headerOffset > 512;

  if (looksStructurallySuspicious) {
    return {
      status: FIXER_STATUS.SUSPICIOUS,
      code: 'INCOMPLETE_STRUCTURE',
      isPdfSignature: true,
      pdfVersion,
      headerOffset,
      hasEofMarker,
      hasXrefOrRoot,
      hasEncryptDict,
      detectedActualType: `PDF Header v${pdfVersion} (Structural warnings)`,
      extensionIssue: extInfo.extensionIssue,
      suggestedPdfName: extInfo.suggestedPdfName,
      reason: warnings.join(' '),
      warnings,
    };
  }

  const status = extInfo.extensionIssue === 'ok' ? FIXER_STATUS.VERIFIED : FIXER_STATUS.CORRECTED;
  const reason = status === FIXER_STATUS.CORRECTED
    ? `Verified PDF ${pdfVersion} structure (${extInfo.issueLabel}). Ready to save as ${extInfo.suggestedPdfName}.`
    : `Verified PDF ${pdfVersion} header, xref/catalog, and trailing %%EOF marker.`;

  return {
    status,
    code: status === FIXER_STATUS.CORRECTED ? 'EXTENSION_FIXED' : 'VERIFIED_PDF',
    isPdfSignature: true,
    pdfVersion,
    headerOffset,
    hasEofMarker,
    hasXrefOrRoot,
    hasEncryptDict,
    detectedActualType: `PDF Document (v${pdfVersion})`,
    extensionIssue: extInfo.extensionIssue,
    suggestedPdfName: extInfo.suggestedPdfName,
    reason,
    warnings,
  };
}

/**
 * Deep structural verification using @cantoo/pdf-lib.
 * Never alters original file bytes; upgrades/downgrades status and extracts real pageCount & encryption state.
 */
export async function verifyPdfDeepWithPdfLib(pdfLib, fullBytes, baseInspection) {
  if (!pdfLib?.PDFDocument) {
    return { ...baseInspection, deepChecked: false, pageCount: null, encrypted: baseInspection.hasEncryptDict, repairable: false };
  }
  const bytes = fullBytes instanceof Uint8Array ? fullBytes : new Uint8Array(fullBytes || []);
  const extStatusTarget = baseInspection.extensionIssue === 'ok' ? FIXER_STATUS.VERIFIED : FIXER_STATUS.CORRECTED;

  try {
    const doc = await pdfLib.PDFDocument.load(bytes, {
      ignoreEncryption: true,
      throwOnInvalidObject: true,
      updateMetadata: false,
    });
    const pageCount = doc.getPageCount();
    const isEncrypted = Boolean(doc.isEncrypted || baseInspection.hasEncryptDict);
    if (pageCount < 1) {
      return {
        ...baseInspection,
        status: FIXER_STATUS.SUSPICIOUS,
        code: 'ZERO_PAGES',
        deepChecked: true,
        pageCount: 0,
        encrypted: isEncrypted,
        repairable: false,
        reason: 'PDF parsed structurally, but contains 0 pages.',
      };
    }

    const encNote = isEncrypted ? ' (Encrypted/protected PDF)' : '';
    const extraWarn = baseInspection.headerOffset > 0 ? ` Note: ${baseInspection.warnings[0]}` : '';
    return {
      ...baseInspection,
      status: extStatusTarget,
      code: extStatusTarget === FIXER_STATUS.CORRECTED ? 'EXTENSION_FIXED' : 'VERIFIED_PDF',
      deepChecked: true,
      pageCount,
      encrypted: isEncrypted,
      repairable: false,
      reason: extStatusTarget === FIXER_STATUS.CORRECTED
        ? `Deep-verified PDF ${baseInspection.pdfVersion} (${pageCount} page${pageCount === 1 ? '' : 's'}${encNote}). Fixed: ${baseInspection.extensionIssue === 'missing' ? 'added .pdf extension' : 'replaced wrong extension'}.${extraWarn}`
        : `Deep-verified PDF ${baseInspection.pdfVersion} (${pageCount} page${pageCount === 1 ? '' : 's'}${encNote}).${extraWarn}`,
    };
  } catch (strictErr) {
    // Attempt tolerant recovery parse to see if pages can be salvaged without mutating original
    try {
      const tolerant = await pdfLib.PDFDocument.load(bytes, {
        ignoreEncryption: true,
        throwOnInvalidObject: false,
        updateMetadata: false,
      });
      const recPages = tolerant.getPageCount();
      return {
        ...baseInspection,
        status: FIXER_STATUS.SUSPICIOUS,
        code: recPages > 0 ? 'REPAIRABLE_STRUCTURE' : 'CORRUPTED_PARSE',
        deepChecked: true,
        pageCount: recPages,
        encrypted: Boolean(tolerant.isEncrypted || baseInspection.hasEncryptDict),
        repairable: recPages > 0,
        reason: recPages > 0
          ? `PDF header found, but strict structure parse failed (${strictErr?.message || 'damaged xref/objects'}). Tolerant parser found ${recPages} page(s) — use "Repair" if needed.`
          : `PDF header found, but structure failed deep validation: ${strictErr?.message || 'Invalid PDF objects.'}`,
      };
    } catch (tolErr) {
      return {
        ...baseInspection,
        status: FIXER_STATUS.SUSPICIOUS,
        code: 'DEEP_PARSE_FAILED',
        deepChecked: true,
        pageCount: 0,
        encrypted: baseInspection.hasEncryptDict,
        repairable: false,
        reason: `Has %PDF- header, but deep PDF parser failed: ${tolErr?.message || strictErr?.message || 'Corrupted document body.'}`,
      };
    }
  }
}

export function buildFileFingerprint(fileLike) {
  const name = String(fileLike?.webkitRelativePath || fileLike?.relativePath || fileLike?.name || fileLike?.originalName || '');
  const size = Number(fileLike?.size || 0);
  const lm = Number(fileLike?.lastModified || 0);
  return `${name}::${size}::${lm}`;
}

export function estimateZipSizeBytes(items = []) {
  let sum = 22; // End of Central Directory minimum
  for (const it of items) {
    const size = Number(it?.size || 0);
    sum += size + 160; // Local file header + central directory header + filename margin (STORE mode = 0 compression inflation)
  }
  return sum;
}

export function computeDashboardStats(items = []) {
  let totalFiles = 0;
  let selectedCount = 0;
  let verifiedCount = 0;
  let correctedCount = 0;
  let suspiciousCount = 0;
  let invalidCount = 0;
  let pendingCount = 0;
  let totalBytes = 0;
  let exportableBytes = 0;

  for (const item of items) {
    totalFiles++;
    const size = Number(item?.size || 0);
    totalBytes += size;
    if (item?.selected) selectedCount++;

    switch (item?.status) {
      case FIXER_STATUS.VERIFIED:
        verifiedCount++;
        exportableBytes += size;
        break;
      case FIXER_STATUS.CORRECTED:
        correctedCount++;
        exportableBytes += size;
        break;
      case FIXER_STATUS.SUSPICIOUS:
        suspiciousCount++;
        break;
      case FIXER_STATUS.INVALID:
        invalidCount++;
        break;
      default:
        pendingCount++;
        break;
    }
  }

  const exportableCount = verifiedCount + correctedCount;
  const exportableItems = items.filter((i) => i.status === FIXER_STATUS.VERIFIED || i.status === FIXER_STATUS.CORRECTED);
  return {
    totalFiles,
    selectedCount,
    verifiedCount,
    correctedCount,
    exportableCount,
    suspiciousCount,
    invalidCount,
    pendingCount,
    totalBytes,
    exportableBytes,
    estimatedZipBytes: exportableCount ? estimateZipSizeBytes(exportableItems) : 0,
  };
}

export function recomputeBatchOutputNames(items = [], namingOpts = {}) {
  const usedLower = new Set();
  let seq = 1;
  return items.map((item) => {
    const isPdfOutput =
      item.status === FIXER_STATUS.VERIFIED ||
      item.status === FIXER_STATUS.CORRECTED ||
      item.status === FIXER_STATUS.SUSPICIOUS;
    if (!isPdfOutput) {
      return { ...item, outputName: '' };
    }
    const desired = formatCustomPdfFilename(item, namingOpts, seq++);
    const unique = resolveUniquePdfFilename(desired, usedLower);
    return { ...item, outputName: unique };
  });
}

export function filterAndSortFixerItems(items = [], { search = '', filter = 'all', sortBy = 'order', sortDir = 'asc' } = {}) {
  const q = String(search || '').trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (filter === 'pdf' && item.status !== FIXER_STATUS.VERIFIED && item.status !== FIXER_STATUS.CORRECTED) return false;
    if (filter === 'corrected' && item.status !== FIXER_STATUS.CORRECTED) return false;
    if (filter === 'verified' && item.status !== FIXER_STATUS.VERIFIED) return false;
    if (filter === 'suspicious' && item.status !== FIXER_STATUS.SUSPICIOUS) return false;
    if (filter === 'invalid' && item.status !== FIXER_STATUS.INVALID) return false;
    if (filter === 'selected' && !item.selected) return false;
    if (q) {
      const hay = `${item.originalName || ''} ${item.outputName || ''} ${item.reason || ''} ${item.detectedActualType || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dir = sortDir === 'desc' ? -1 : 1;
  const statusRank = {
    [FIXER_STATUS.CORRECTED]: 1,
    [FIXER_STATUS.VERIFIED]: 2,
    [FIXER_STATUS.SUSPICIOUS]: 3,
    [FIXER_STATUS.INVALID]: 4,
    [FIXER_STATUS.SCANNING]: 5,
    [FIXER_STATUS.PENDING]: 6,
  };

  return filtered.slice().sort((a, b) => {
    if (sortBy === 'name') {
      return dir * String(a.originalName || '').localeCompare(String(b.originalName || ''), undefined, { numeric: true, sensitivity: 'base' });
    }
    if (sortBy === 'size') {
      return dir * ((Number(a.size) || 0) - (Number(b.size) || 0));
    }
    if (sortBy === 'status') {
      const diff = (statusRank[a.status] || 99) - (statusRank[b.status] || 99);
      return dir * (diff !== 0 ? diff : (a.orderIndex || 0) - (b.orderIndex || 0));
    }
    return dir * ((a.orderIndex || 0) - (b.orderIndex || 0));
  });
}

/**
 * Controlled-concurrency batch queue runner with Pause, Resume, Cancel & Retry Failed support.
 * Yields smoothly so thousands of items do not lock up the UI thread.
 */
export class BulkPdfQueueController {
  constructor({ concurrency = 3 } = {}) {
    this.concurrency = Math.max(1, Math.min(8, Number(concurrency) || 3));
    this.running = false;
    this.paused = false;
    this.abortController = null;
    this._pauseWaiters = [];
  }

  pause() {
    if (!this.running || this.paused) return;
    this.paused = true;
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    const waiters = this._pauseWaiters.splice(0);
    waiters.forEach((fn) => fn());
  }

  cancel() {
    this.paused = false;
    const waiters = this._pauseWaiters.splice(0);
    waiters.forEach((fn) => fn());
    if (this.abortController) {
      this.abortController.abort();
    }
  }

  async _waitIfPaused(signal) {
    while (this.paused && !signal.aborted) {
      await new Promise((resolve) => this._pauseWaiters.push(resolve));
    }
  }

  async run(items, processFn, { onlyIncomplete = false, onItemDone, onProgress } = {}) {
    if (this.running) throw new Error('Batch queue is already running.');
    const targets = onlyIncomplete
      ? items.filter((it) => it.status === FIXER_STATUS.PENDING || it.status === FIXER_STATUS.SCANNING || it.errorFlag)
      : items.slice();

    this.running = true;
    this.paused = false;
    this.abortController = new AbortController();
    const { signal } = this.abortController;

    let cursor = 0;
    let completed = 0;
    let failed = 0;
    let cancelled = 0;
    const total = targets.length;

    const workerLoop = async () => {
      while (true) {
        await this._waitIfPaused(signal);
        if (signal.aborted) return;

        const idx = cursor++;
        if (idx >= total) return;
        const item = targets[idx];

        try {
          const updated = await processFn(item, idx, { signal });
          if (signal.aborted) {
            cancelled++;
          } else {
            completed++;
            if (typeof onItemDone === 'function') onItemDone(updated || item, idx);
          }
        } catch (err) {
          if (signal.aborted || err?.name === 'AbortError') {
            cancelled++;
          } else {
            failed++;
            if (typeof onItemDone === 'function') {
              onItemDone({ ...item, errorFlag: true, errorMessage: err?.message || 'Processing failed.' }, idx);
            }
          }
        }

        if (typeof onProgress === 'function') {
          const processed = completed + failed + cancelled;
          const percent = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 100;
          onProgress({ processed, total, completed, failed, cancelled, percent, item });
        }

        // Yield every few items so browser painting & button clicks remain responsive even at 5,000 files
        if (idx % 12 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }
    };

    try {
      const workerCount = Math.min(this.concurrency, Math.max(1, total));
      await Promise.all(Array.from({ length: workerCount }, () => workerLoop()));
      if (signal.aborted && cursor < total) {
        cancelled += Math.max(0, total - (completed + failed + cancelled));
      }
      return {
        total,
        completed,
        failed,
        cancelled,
        aborted: signal.aborted,
      };
    } finally {
      this.running = false;
      this.paused = false;
      this.abortController = null;
    }
  }
}

/**
 * Selects eligible items for the requested ZIP download mode.
 */
export function selectItemsForExport(items = [], mode = 'all_valid') {
  const isCleanPdf = (it) => it.status === FIXER_STATUS.VERIFIED || it.status === FIXER_STATUS.CORRECTED;
  if (mode === 'corrected_only') return items.filter((it) => it.status === FIXER_STATUS.CORRECTED);
  if (mode === 'verified_only') return items.filter((it) => it.status === FIXER_STATUS.VERIFIED);
  if (mode === 'selected') return items.filter((it) => it.selected && (isCleanPdf(it) || (it.allowSuspiciousExport && it.status === FIXER_STATUS.SUSPICIOUS)));
  return items.filter(isCleanPdf);
}

/**
 * Builds one or multiple zero-compression (STORE) ZIP archives from items cleanly.
 * Automatically splits large batches across numbered ZIP parts when exceeding maxPartBytes.
 */
export async function buildStoreZipParts(items = [], JSZipCtor, opts = {}) {
  if (!JSZipCtor) throw new Error('JSZip library is required to build ZIP archives.');
  const maxPartBytes = Math.max(1024 * 1024, Number(opts.maxPartBytes || DEFAULT_ZIP_PART_MAX_BYTES));
  const baseZipName = sanitizePdfFilename(opts.baseZipName || 'fixed-pdfs', 'fixed-pdfs').replace(/\.zip$/i, '');
  const splitLarge = opts.splitLarge !== false;
  const outputType = opts.outputType || (typeof Blob !== 'undefined' ? 'blob' : 'uint8array');
  const getBytes = opts.getBytes;
  const signal = opts.signal || null;
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;

  if (!items.length) {
    throw new Error('No eligible PDF files available for ZIP download.');
  }

  // Partition into chunks first without buffering everything simultaneously
  const chunks = [];
  let curChunk = [];
  let curChunkBytes = 0;

  for (const item of items) {
    const itemBytes = Number(item.size || item.repairedBytes?.byteLength || item.bytes?.byteLength || 0);
    if (splitLarge && curChunk.length > 0 && curChunkBytes + itemBytes > maxPartBytes) {
      chunks.push(curChunk);
      curChunk = [item];
      curChunkBytes = itemBytes;
    } else {
      curChunk.push(item);
      curChunkBytes += itemBytes;
    }
  }
  if (curChunk.length) chunks.push(curChunk);

  const parts = [];
  const usedNames = new Set();
  const totalCount = items.length;
  let packedCount = 0;

  for (let pIdx = 0; pIdx < chunks.length; pIdx++) {
    if (signal?.aborted) throw new DOMException('ZIP generation cancelled.', 'AbortError');
    const chunk = chunks[pIdx];
    const zip = new JSZipCtor();
    let partRawBytes = 0;

    for (const item of chunk) {
      if (signal?.aborted) throw new DOMException('ZIP generation cancelled.', 'AbortError');
      const rawData = item.repairedBytes
        ? item.repairedBytes
        : item.bytes
          ? item.bytes
          : typeof getBytes === 'function'
            ? await getBytes(item)
            : null;
      if (!rawData || !rawData.byteLength) continue;

      const desiredName = item.outputName || classifyPdfFilenameExtension(item.originalName || 'document').suggestedPdfName;
      const safeUniqueName = sanitizeZipPath(resolveUniquePdfFilename(desiredName, usedNames));
      // STORE avoids wasted DEFLATE CPU & memory since PDF streams are already compressed
      zip.file(safeUniqueName, rawData, { compression: 'STORE' });
      partRawBytes += rawData.byteLength;
      packedCount++;

      if (onProgress) {
        onProgress({
          phase: 'packing',
          partIndex: pIdx + 1,
          totalParts: chunks.length,
          packedCount,
          totalCount,
          percent: Math.round((packedCount / totalCount) * 75),
          currentName: safeUniqueName,
        });
      }
    }

    if (partRawBytes === 0) continue;

    const data = await zip.generateAsync(
      {
        type: outputType,
        compression: 'STORE',
      },
      (meta) => {
        if (onProgress) {
          const base = 75 + (pIdx / chunks.length) * 25;
          const partSpan = 25 / chunks.length;
          onProgress({
            phase: 'generating',
            partIndex: pIdx + 1,
            totalParts: chunks.length,
            packedCount,
            totalCount,
            percent: Math.min(100, Math.round(base + (meta.percent / 100) * partSpan)),
            currentName: meta.currentFile || '',
          });
        }
      }
    );

    const suffix = chunks.length > 1 ? `-part-${pIdx + 1}-of-${chunks.length}` : '';
    parts.push({
      partIndex: pIdx + 1,
      totalParts: chunks.length,
      filename: `${baseZipName}${suffix}.zip`,
      data,
      entryCount: chunk.length,
      rawBytes: partRawBytes,
      zipBytes: data?.size ?? data?.byteLength ?? 0,
    });
  }

  return {
    parts,
    totalEntries: packedCount,
    totalParts: parts.length,
  };
}

function escapeCsvCell(val) {
  let str = String(val ?? '');
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, cr at start)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildFixerCsvReport(items = []) {
  const headers = [
    '#',
    'Original Filename',
    'Output PDF Filename',
    'Status',
    'Extension Issue',
    'Detected Signature',
    'PDF Version',
    'Pages',
    'Encrypted',
    'Size Bytes',
    'Deep Checked',
    'Diagnostic Reason',
  ];
  const rows = [headers.map(escapeCsvCell).join(',')];
  items.forEach((it, idx) => {
    rows.push([
      idx + 1,
      it.originalName || '',
      it.outputName || '(excluded)',
      it.status || 'pending',
      it.extensionIssue || '',
      it.detectedActualType || '',
      it.pdfVersion || '',
      it.pageCount != null ? it.pageCount : '',
      it.encrypted ? 'Yes' : 'No',
      Number(it.size || 0),
      it.deepChecked ? 'Yes' : 'Slice Only',
      it.reason || '',
    ].map(escapeCsvCell).join(','));
  });
  return rows.join('\r\n');
}
