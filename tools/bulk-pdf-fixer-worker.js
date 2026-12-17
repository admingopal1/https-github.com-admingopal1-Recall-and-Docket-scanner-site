/**
 * Ops Workspace — Off-Thread Bulk PDF Header & Structure Inspection Worker
 * Standalone classic Web Worker (zero external imports so it works reliably across dev and hashed dist/).
 */
'use strict';

const HEADER_LIMIT = 1024;
const KNOWN_WRONG_EXTENSIONS = new Set([
  'txt', 'text', 'bin', 'dat', 'tmp', 'temp', 'download', 'part', 'crdownload', 'partial',
  'php', 'asp', 'aspx', 'jsp', 'cfm', 'cgi', 'pl', 'html', 'htm', 'xhtml', 'xml', 'json',
  'csv', 'tsv', 'jpg', 'jpeg', 'jpe', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'svg',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'rtf', 'odt', 'ods', 'zip', 'rar', '7z',
  'tar', 'gz', 'bz2', 'exe', 'msi', 'dmg', 'iso', 'eml', 'msg', 'log', 'bak', 'old', 'out',
  'file', 'unknown', 'ashx', 'do', 'action',
]);

const NON_PDF_SIGS = [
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

function decodeAscii(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return s;
}

function sanitizeName(rawName) {
  const leaf = String(rawName || 'document.pdf').replace(/\\/g, '/').split('/').pop() || 'document.pdf';
  const cleaned = leaf
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim() || 'document.pdf';
  return (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(cleaned) ? 'pdf_' + cleaned : cleaned).slice(0, 180);
}

function classifyName(originalName) {
  const safe = sanitizeName(originalName);
  const dot = safe.lastIndexOf('.');
  if (dot <= 0 || dot === safe.length - 1) {
    return { extensionIssue: 'missing', originalExt: '', suggestedPdfName: safe + '.pdf', issueLabel: 'Missing .pdf extension' };
  }
  const stem = safe.slice(0, dot);
  const ext = safe.slice(dot + 1).toLowerCase();
  if (ext === 'pdf') {
    return { extensionIssue: 'ok', originalExt: 'pdf', suggestedPdfName: stem + '.pdf', issueLabel: 'Valid .pdf extension' };
  }
  const isWrong = KNOWN_WRONG_EXTENSIONS.has(ext) || (/^[a-z][a-z0-9]{0,5}$/.test(ext) && !/^v?\d+$/.test(ext));
  if (isWrong) {
    return { extensionIssue: 'wrong', originalExt: ext, suggestedPdfName: stem + '.pdf', issueLabel: 'Wrong extension (.' + ext + ' → .pdf)' };
  }
  return { extensionIssue: 'missing', originalExt: ext, suggestedPdfName: safe + '.pdf', issueLabel: 'Missing .pdf suffix (ends with .' + ext + ')' };
}

function detectActualNonPdf(head) {
  if (head.length >= 12 && head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46) {
    const fourcc = String.fromCharCode(head[8], head[9], head[10], head[11]);
    if (fourcc === 'WEBP') return 'WebP Image';
    if (fourcc === 'WAVE') return 'WAV Audio';
    if (fourcc === 'AVI ') return 'AVI Video';
    return 'RIFF Media Container';
  }
  if (head.length >= 12 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) {
    return 'MP4 / ISO BMFF Media';
  }
  for (let s = 0; s < NON_PDF_SIGS.length; s++) {
    const sig = NON_PDF_SIGS[s];
    if (head.length < sig.bytes.length) continue;
    let ok = true;
    for (let i = 0; i < sig.bytes.length; i++) {
      if (head[i] !== sig.bytes[i]) { ok = false; break; }
    }
    if (ok) return sig.name;
  }
  const n = Math.min(head.length, 512);
  let ctrl = 0;
  for (let i = 0; i < n; i++) {
    const b = head[i];
    if (b === 0 || (b < 0x09 || (b > 0x0d && b < 0x20))) ctrl++;
  }
  if (ctrl === 0) {
    const txt = decodeAscii(head.subarray(0, n)).trimStart();
    if (/^(?:\xEF\xBB\xBF)?<!doctype\s+html|^<html[\s>]/i.test(txt)) return 'HTML Web Page';
    if (/^(?:\xEF\xBB\xBF)?<svg[\s>]/i.test(txt)) return 'SVG Vector Graphic';
    if (/^(?:\xEF\xBB\xBF)?<\?xml/i.test(txt)) return 'XML Document';
    if (/^[\[{]/.test(txt)) return 'JSON / Structured Text';
    return 'Plain Text Document';
  }
  return null;
}

function inspectSlicesInWorker(headBuf, tailBuf, size, originalName) {
  const head = new Uint8Array(headBuf || 0);
  const tail = new Uint8Array(tailBuf || 0);
  const extInfo = classifyName(originalName);

  if (!size || head.byteLength === 0) {
    return {
      status: 'invalid',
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

  const headStr = decodeAscii(head.subarray(0, Math.min(HEADER_LIMIT, head.byteLength)));
  const pdfMatch = headStr.match(/%PDF-(\d)\.(\d)/);
  if (!pdfMatch) {
    const actual = detectActualNonPdf(head);
    const mismatchNote = extInfo.extensionIssue === 'ok'
      ? ' Note: Filename ends in .pdf, but file bytes do not match PDF format.'
      : '';
    return {
      status: 'invalid',
      code: actual ? 'FAKE_OR_NON_PDF' : 'NO_PDF_HEADER',
      isPdfSignature: false,
      pdfVersion: null,
      headerOffset: -1,
      hasEofMarker: false,
      hasXrefOrRoot: false,
      hasEncryptDict: false,
      detectedActualType: actual || 'Unrecognized binary data',
      extensionIssue: extInfo.extensionIssue,
      suggestedPdfName: null,
      reason: (actual
        ? 'Not a PDF — detected ' + actual + ' bytes without %PDF- signature in first 1024 bytes.'
        : 'Missing %PDF- header signature within the first 1024 bytes.') + mismatchNote,
      warnings: ['Excluded from PDF output because header signature check failed.'],
    };
  }

  const headerOffset = pdfMatch.index || 0;
  const pdfVersion = pdfMatch[1] + '.' + pdfMatch[2];
  const tailStr = decodeAscii(tail);
  const fullPreviewStr = size <= 4096 ? headStr : (headStr + '\n' + tailStr);

  const warnings = [];
  if (headerOffset > 0) {
    warnings.push('%PDF-' + pdfVersion + ' starts at byte offset ' + headerOffset + ' (expected byte 0; preamble garbage exists).');
  }
  const hasEofMarker = /%%EOF[\r\n\s\x00]*$/i.test(tailStr.slice(-1024)) || tailStr.indexOf('%%EOF') !== -1;
  const hasStartXref = /startxref\s+\d+/i.test(tailStr) || /startxref/i.test(fullPreviewStr);
  const hasObjectKeyword = /\b\d+\s+\d+\s+obj\b/.test(headStr) || /\b\d+\s+\d+\s+obj\b/.test(tailStr);
  const hasXrefOrRoot = /xref|\/Type\s*\/XRef|\/Root\b|\/Catalog\b|\/Linearized\b/.test(fullPreviewStr);
  const hasEncryptDict = /\/Encrypt\b/.test(fullPreviewStr);

  if (size < 64) {
    return {
      status: 'suspicious',
      code: 'TRUNCATED_SMALL',
      isPdfSignature: true,
      pdfVersion: pdfVersion,
      headerOffset: headerOffset,
      hasEofMarker: hasEofMarker,
      hasXrefOrRoot: hasXrefOrRoot,
      hasEncryptDict: hasEncryptDict,
      detectedActualType: 'PDF Header v' + pdfVersion + ' (Truncated)',
      extensionIssue: extInfo.extensionIssue,
      suggestedPdfName: extInfo.suggestedPdfName,
      reason: 'Has %PDF-' + pdfVersion + ' signature, but total size (' + size + ' bytes) is truncated and invalid.',
      warnings: warnings.concat(['File is smaller than a minimal valid PDF structure (< 64 bytes).']),
    };
  }

  if (!hasEofMarker) warnings.push('Missing trailing %%EOF end-of-file marker (file may be truncated or incomplete).');
  if (!hasStartXref && !hasXrefOrRoot) warnings.push('Missing startxref pointer or trailer/xref catalog markers.');
  if (!hasObjectKeyword) warnings.push('No PDF indirect object definitions ("obj") found in header/tail slices.');

  const suspicious = !hasEofMarker || (!hasStartXref && !hasXrefOrRoot) || !hasObjectKeyword || headerOffset > 512;
  if (suspicious) {
    return {
      status: 'suspicious',
      code: 'INCOMPLETE_STRUCTURE',
      isPdfSignature: true,
      pdfVersion: pdfVersion,
      headerOffset: headerOffset,
      hasEofMarker: hasEofMarker,
      hasXrefOrRoot: hasXrefOrRoot,
      hasEncryptDict: hasEncryptDict,
      detectedActualType: 'PDF Header v' + pdfVersion + ' (Structural warnings)',
      extensionIssue: extInfo.extensionIssue,
      suggestedPdfName: extInfo.suggestedPdfName,
      reason: warnings.join(' '),
      warnings: warnings,
    };
  }

  const status = extInfo.extensionIssue === 'ok' ? 'verified' : 'corrected';
  const reason = status === 'corrected'
    ? 'Verified PDF ' + pdfVersion + ' structure (' + extInfo.issueLabel + '). Ready to save as ' + extInfo.suggestedPdfName + '.'
    : 'Verified PDF ' + pdfVersion + ' header, xref/catalog, and trailing %%EOF marker.';

  return {
    status: status,
    code: status === 'corrected' ? 'EXTENSION_FIXED' : 'VERIFIED_PDF',
    isPdfSignature: true,
    pdfVersion: pdfVersion,
    headerOffset: headerOffset,
    hasEofMarker: hasEofMarker,
    hasXrefOrRoot: hasXrefOrRoot,
    hasEncryptDict: hasEncryptDict,
    detectedActualType: 'PDF Document (v' + pdfVersion + ')',
    extensionIssue: extInfo.extensionIssue,
    suggestedPdfName: extInfo.suggestedPdfName,
    reason: reason,
    warnings: warnings,
  };
}

self.onmessage = function (ev) {
  const msg = ev.data || {};
  if (msg.type === 'inspect') {
    try {
      const result = inspectSlicesInWorker(msg.headBuf, msg.tailBuf, msg.size, msg.originalName);
      self.postMessage({ id: msg.id, ok: true, result: result });
    } catch (err) {
      self.postMessage({ id: msg.id, ok: false, error: err && err.message ? err.message : 'Worker inspection failed.' });
    }
  }
};
