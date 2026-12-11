/**
 * Shared operational security, CSV reliability, Firestore safety,
 * HTML sanitization, audio feedback, and admin diagnostics utilities.
 * Zero external dependencies — works in both browser and Node.js tests.
 */

const FORMULA_LEAD_RE = /^(?:[\t\r]|[\s\u0000-\u001F]*[=+\-@])/;
const PURE_NEGATIVE_NUMBER_RE = /^-\d+(?:\.\d+)?$/;

/**
 * Neutralizes spreadsheet formula injection (Excel / Google Sheets / LibreOffice Calc)
 * while preserving pure finite negative numbers (e.g. "-42.5").
 */
export function neutralizeCsvCell(value) {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (!str) return "";
  if (PURE_NEGATIVE_NUMBER_RE.test(str)) return str;
  if (FORMULA_LEAD_RE.test(str)) return `'${str}`;
  return str;
}

/**
 * Escapes a single CSV cell per RFC-4180 after formula neutralization.
 */
export function formatCsvCell(value, { alwaysQuote = false } = {}) {
  const safe = neutralizeCsvCell(value);
  if (alwaysQuote || /[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Builds a formula-safe RFC-4180 CSV string from headers and row arrays.
 */
export function buildSafeCsv(headers, rows, { alwaysQuote = true } = {}) {
  const lines = [];
  if (Array.isArray(headers) && headers.length) {
    lines.push(headers.map((h) => formatCsvCell(h, { alwaysQuote })).join(","));
  }
  for (const row of rows || []) {
    lines.push((row || []).map((cell) => formatCsvCell(cell, { alwaysQuote })).join(","));
  }
  return lines.join("\n");
}

/**
 * RFC-4180 single-line CSV parser supporting quoted commas and escaped double quotes.
 */
export function splitCsv(line) {
  const out = [];
  let cur = "";
  let inQ = false;
  const src = String(line || "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQ) {
      if (ch === '"' && src[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQ = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ",") {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function utf8ByteLength(str) {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str).length;
  }
  return unescape(encodeURIComponent(str)).length;
}

/**
 * Checks whether a raw identifier can be used directly as a Firestore document ID
 * without causing path-segment corruption or reserved-name rejection.
 */
export function isSafeFirestoreDocId(rawId) {
  const s = String(rawId || "").trim();
  if (!s) return false;
  if (s === "." || s === "..") return false;
  if (s.includes("/")) return false;
  if (/^__.*__$/.test(s)) return false;
  if (s.startsWith("enc__")) return false;
  if (utf8ByteLength(s) > 700) return false;
  return true;
}

/**
 * Deterministically maps any docket/CN string to a valid Firestore document ID.
 * Existing safe identifiers (e.g. "123", "DLV-9001") are returned unchanged so
 * existing documents remain 100% compatible without migration. Identifiers with
 * slashes or reserved patterns are deterministically encoded while the original
 * identifier is preserved verbatim in document data.
 */
export function safeFirestoreDocId(rawId) {
  const s = String(rawId || "").trim();
  if (!s) return "";
  if (isSafeFirestoreDocId(s)) return s;
  const encoded = `enc__${encodeURIComponent(s).replace(/\./g, "%2E")}`;
  if (utf8ByteLength(encoded) <= 700) return encoded;
  const hash = fnv1aHex(s);
  return `${encoded.slice(0, 620)}__${hash}`;
}

const DISALLOWED_CSV_EXT_RE = /\.(xlsx|xls|xlsm|pdf|zip|rar|7z|png|jpe?g|gif|webp|docx?|pptx?|exe|dll|bin)$/i;

/**
 * Validates an uploaded CSV File metadata before reading into memory.
 */
export function validateCsvUploadFile(file, { maxBytes = 15 * 1024 * 1024 } = {}) {
  if (!file) {
    return { ok: false, error: "No CSV file selected." };
  }
  const name = String(file.name || "");
  if (DISALLOWED_CSV_EXT_RE.test(name)) {
    return {
      ok: false,
      error: `Unsupported file "${name}". Please upload a plain .csv file (use Download Template for the exact format).`,
    };
  }
  if (typeof file.size === "number") {
    if (file.size <= 0) {
      return { ok: false, error: `File "${name || "upload"}" is empty (0 bytes).` };
    }
    if (file.size > maxBytes) {
      const mb = (maxBytes / (1024 * 1024)).toFixed(0);
      return {
        ok: false,
        error: `File "${name}" exceeds the ${mb} MB upload safety limit. Split the CSV into smaller batches.`,
      };
    }
  }
  return { ok: true, error: "" };
}

/**
 * Validates raw CSV text content to block disguised binary files (ZIP/XLSX/PDF/PNG/OLE2).
 */
export function validateCsvTextContent(text) {
  const raw = String(text || "");
  if (!raw.trim()) {
    return { ok: false, error: "CSV file contains no text rows." };
  }
  if (
    raw.startsWith("PK\x03\x04") ||
    raw.startsWith("%PDF-") ||
    raw.startsWith("\x89PNG") ||
    raw.startsWith("\xD0\xCF\x11\xE0") ||
    raw.includes("\u0000")
  ) {
    return {
      ok: false,
      error: "File appears to be binary (Excel/PDF/image) rather than plain UTF-8 CSV. Export as CSV and retry.",
    };
  }
  return { ok: true, error: "" };
}

/**
 * Deduplicates parsed CSV rows against both in-file duplicates and already-existing records.
 * Never silently overwrites existing business records.
 */
export function analyzeCsvImportRows(rows, existingKeys = [], { keyField = "docketId", invalidCount = 0 } = {}) {
  const existingSet = new Set();
  for (const key of existingKeys || []) {
    const norm = String(key || "").trim();
    if (norm) existingSet.add(norm);
  }

  const seenInFile = new Set();
  const accepted = [];
  const duplicateIds = [];
  const existingSkippedIds = [];
  let invalid = Number(invalidCount) || 0;

  for (const row of rows || []) {
    const id = String(row?.[keyField] || "").trim();
    if (!id) {
      invalid++;
      continue;
    }
    if (seenInFile.has(id)) {
      duplicateIds.push(id);
      continue;
    }
    seenInFile.add(id);

    if (existingSet.has(id)) {
      existingSkippedIds.push(id);
      continue;
    }

    accepted.push(row);
  }

  const parts = [`${accepted.length} accepted`];
  if (duplicateIds.length) parts.push(`${duplicateIds.length} duplicate in CSV`);
  if (existingSkippedIds.length) parts.push(`${existingSkippedIds.length} existing kept unchanged`);
  if (invalid) parts.push(`${invalid} invalid`);

  return {
    accepted,
    duplicatesInFile: duplicateIds.length,
    duplicateIds,
    existingSkipped: existingSkippedIds.length,
    existingSkippedIds,
    invalidCount: invalid,
    summaryText: parts.join(" • "),
  };
}

// ============================================================
// HTML Sanitizer (browser + Node safe, zero external deps)
// ============================================================
const DANGEROUS_BLOCK_TAGS = [
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "applet",
  "noscript",
  "template",
  "textarea",
  "title",
  "form",
  "svg",
  "math",
  "base",
  "meta",
  "link",
];

const ALLOWED_HTML_TAGS = new Set([
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "hr",
  "ul", "ol", "li", "dl", "dt", "dd",
  "blockquote", "pre", "code",
  "strong", "b", "em", "i", "u", "s", "del", "ins", "mark", "small", "sub", "sup",
  "span", "div", "section", "article", "header", "footer", "main", "nav", "aside",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col",
  "a", "img", "figure", "figcaption",
]);

const VOID_HTML_TAGS = new Set(["br", "hr", "img", "col"]);

const ALLOWED_ATTRS_GLOBAL = new Set(["class", "id", "title", "dir", "lang"]);
const ALLOWED_ATTRS_BY_TAG = {
  a: new Set(["href", "target", "rel"]),
  img: new Set(["src", "alt", "width", "height"]),
  th: new Set(["colspan", "rowspan", "scope"]),
  td: new Set(["colspan", "rowspan"]),
  col: new Set(["span"]),
  colgroup: new Set(["span"]),
};

function decodeBasicEntities(input) {
  return String(input || "")
    .replace(/&#x([0-9a-fA-F]+);?/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(Math.min(code, 0x10ffff)) : "";
    })
    .replace(/&#(\d+);?/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(Math.min(code, 0x10ffff)) : "";
    })
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function escapeAttrValue(val) {
  return String(val || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function sanitizeUrl(rawUrl, { isImage = false } = {}) {
  const decoded = decodeBasicEntities(rawUrl).replace(/[\u0000-\u001F\u007F]+/g, "").trim();
  if (!decoded) return "";
  const compact = decoded.replace(/\s+/g, "").toLowerCase();
  if (compact.startsWith("javascript:") || compact.startsWith("vbscript:")) {
    return "";
  }
  if (compact.startsWith("data:")) {
    if (isImage && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(compact)) {
      return decoded;
    }
    return "";
  }
  if (compact.startsWith("//")) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(compact)) {
    const allowedSchemes = isImage ? ["http:", "https:"] : ["http:", "https:", "mailto:"];
    if (!allowedSchemes.some((scheme) => compact.startsWith(scheme))) {
      return "";
    }
  }
  return decoded;
}

/**
 * Sanitizes untrusted HTML fragments (e.g. from Markdown or DOCX conversion)
 * before rendering or embedding into exported standalone HTML documents.
 */
export function sanitizeHtmlFragment(html) {
  let out = String(html || "");
  if (!out) return "";

  // Strip HTML comments
  out = out.replace(/<!--[\s\S]*?-->/g, "");

  // Remove dangerous tags together with their contents
  for (const tag of DANGEROUS_BLOCK_TAGS) {
    const pairRe = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, "gi");
    const singleRe = new RegExp(`<\\/?${tag}\\b[^>]*>`, "gi");
    out = out.replace(pairRe, "").replace(singleRe, "");
  }

  // Filter every remaining tag against allowlist + sanitize attributes
  out = out.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)([^>]*)>/g, (_, slash, rawTag, rawAttrs) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_HTML_TAGS.has(tag)) return "";
    if (slash) {
      return VOID_HTML_TAGS.has(tag) ? "" : `</${tag}>`;
    }

    const tagAllowed = ALLOWED_ATTRS_BY_TAG[tag];
    const keptAttrs = [];
    let hasBlankTarget = false;

    const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let m;
    while ((m = attrRe.exec(rawAttrs || "")) !== null) {
      const name = m[1].toLowerCase();
      if (name.startsWith("on") || name === "style" || name === "srcdoc") continue;
      if (!ALLOWED_ATTRS_GLOBAL.has(name) && !(tagAllowed && tagAllowed.has(name))) continue;

      const val = m[2] ?? m[3] ?? m[4] ?? "";
      if (name === "href") {
        const cleanUrl = sanitizeUrl(val, { isImage: false });
        if (!cleanUrl) continue;
        keptAttrs.push(`href="${escapeAttrValue(cleanUrl)}"`);
      } else if (name === "src") {
        const cleanUrl = sanitizeUrl(val, { isImage: true });
        if (!cleanUrl) continue;
        keptAttrs.push(`src="${escapeAttrValue(cleanUrl)}"`);
      } else if (name === "target") {
        const t = val.toLowerCase();
        if (t === "_blank" || t === "_self") {
          if (t === "_blank") hasBlankTarget = true;
          keptAttrs.push(`target="${t}"`);
        }
      } else if (name === "rel") {
        continue; // enforced cleanly below when target=_blank
      } else if (name === "colspan" || name === "rowspan" || name === "span" || name === "width" || name === "height") {
        const num = String(val).replace(/[^\d]/g, "");
        if (num) keptAttrs.push(`${name}="${num}"`);
      } else if (name === "class" || name === "id") {
        const safeIdent = String(val).replace(/[^a-zA-Z0-9_\-\s]/g, "").trim();
        if (safeIdent) keptAttrs.push(`${name}="${escapeAttrValue(safeIdent)}"`);
      } else {
        keptAttrs.push(`${name}="${escapeAttrValue(decodeBasicEntities(val))}"`);
      }
    }

    if (tag === "a" && hasBlankTarget) {
      keptAttrs.push('rel="noopener noreferrer"');
    }

    const attrStr = keptAttrs.length ? ` ${keptAttrs.join(" ")}` : "";
    return `<${tag}${attrStr}>`;
  });

  return out;
}

// ============================================================
// Shared Loud Audio Engine (Docket Scanner + Recall Segregation)
// ============================================================
let sharedAudioCtx = null;
let sharedMasterGain = null;

export function ensureAudioGraph() {
  if (typeof window === "undefined") return null;
  if (!sharedAudioCtx) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    sharedAudioCtx = new AudioCtor();
    const compressor = sharedAudioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, sharedAudioCtx.currentTime);
    compressor.knee.setValueAtTime(10, sharedAudioCtx.currentTime);
    compressor.ratio.setValueAtTime(8, sharedAudioCtx.currentTime);
    compressor.attack.setValueAtTime(0.002, sharedAudioCtx.currentTime);
    compressor.release.setValueAtTime(0.08, sharedAudioCtx.currentTime);
    sharedMasterGain = sharedAudioCtx.createGain();
    sharedMasterGain.gain.setValueAtTime(1.0, sharedAudioCtx.currentTime);
    sharedMasterGain.connect(compressor);
    compressor.connect(sharedAudioCtx.destination);
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(ctx, freq, startOffset, duration, wave, peakGain, endFreq = null) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + 0.006);
  gain.gain.setValueAtTime(peakGain, now + Math.max(0.01, duration - 0.025));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(sharedMasterGain || ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.015);
}

export function scanFeedback(type) {
  try {
    const ctx = ensureAudioGraph();
    if (!ctx) return;
    if (type === "success") {
      playTone(ctx, 1320, 0.0, 0.085, "triangle", 0.95);
      playTone(ctx, 2640, 0.0, 0.085, "sine", 0.45);
      playTone(ctx, 1760, 0.09, 0.14, "triangle", 1.0);
      playTone(ctx, 3520, 0.09, 0.14, "sine", 0.5);
    } else if (type === "warn") {
      playTone(ctx, 740, 0.0, 0.11, "sawtooth", 0.72);
      playTone(ctx, 587, 0.13, 0.13, "sawtooth", 0.72);
    } else {
      playTone(ctx, 310, 0.0, 0.16, "sawtooth", 0.95, 220);
      playTone(ctx, 155, 0.0, 0.16, "square", 0.65, 110);
      playTone(ctx, 240, 0.18, 0.24, "sawtooth", 0.98, 150);
      playTone(ctx, 120, 0.18, 0.24, "square", 0.7, 85);
    }
  } catch (_) {}
  try {
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(type === "success" ? 45 : type === "warn" ? [70, 50, 70] : [130, 60, 180]);
    }
  } catch (_) {}
}

// ============================================================
// Admin-Only Sanitized Diagnostics Ring Buffer
// ============================================================
export function redactSensitive(input) {
  let s = String(input ?? "");
  if (!s) return "";
  // Redact email addresses
  s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]");
  // Redact Bearer tokens and JWTs
  s = s.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [redacted-token]");
  s = s.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[redacted-jwt]");
  // Redact Google API keys
  s = s.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[redacted-key]");
  // Redact password/token/secret query/kv pairs
  s = s.replace(/((?:password|passwd|secret|token|apikey|api_key)\s*[=:]\s*)([^\s&,"';]+)/gi, "$1[redacted]");
  return s.slice(0, 400);
}

export function createOpsDiagnostics(maxEntries = 60) {
  const entries = [];

  function record(category, message, detail = "") {
    entries.push({
      ts: new Date().toISOString(),
      category: String(category || "info").slice(0, 40),
      message: redactSensitive(message),
      detail: detail ? redactSensitive(detail) : "",
    });
    if (entries.length > maxEntries) {
      entries.splice(0, entries.length - maxEntries);
    }
  }

  function installGlobalListeners() {
    if (typeof window === "undefined") return;
    window.addEventListener("error", (ev) => {
      record("runtime-error", ev?.message || "Script error", ev?.filename ? `${ev.filename}:${ev.lineno || 0}` : "");
    });
    window.addEventListener("unhandledrejection", (ev) => {
      const reason = ev?.reason;
      const msg = reason instanceof Error ? reason.message : String(reason || "Unhandled rejection");
      record("promise-rejection", msg);
    });
  }

  function getEntries() {
    return entries.slice().reverse();
  }

  function clear() {
    entries.length = 0;
  }

  return { record, installGlobalListeners, getEntries, clear };
}

// ============================================================
// File Signature (Magic Bytes), SVG Sanitization & ZIP Safety
// ============================================================
function hasPrefix(bytes, sig, offset = 0) {
  if (!bytes || bytes.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (bytes[offset + i] !== sig[i]) return false;
  }
  return true;
}

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff", "svg", "ico"]);
const ARCHIVE_EXTS = new Set(["zip", "tar", "xlsx", "docx", "pptx", "epub"]);

/**
 * Inspects leading file bytes to detect true binary/text format, flag executable
 * payloads (MZ / ELF / Mach-O), and catch spoofed file extensions.
 */
export function inspectFileMagicBytes(bytesInput, filename = "") {
  const bytes = bytesInput instanceof Uint8Array ? bytesInput : new Uint8Array(bytesInput || []);
  const ext = String(filename || "").toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || "";

  if (!bytes.length) {
    return { ok: false, detected: "empty", expectedExt: ext, spoofed: false, reason: "File is empty (0 bytes)." };
  }

  // Block native executable signatures regardless of filename extension
  if (
    hasPrefix(bytes, [0x4d, 0x5a]) || // Windows PE / MZ
    hasPrefix(bytes, [0x7f, 0x45, 0x4c, 0x46]) || // Linux ELF
    hasPrefix(bytes, [0xfe, 0xed, 0xfa, 0xce]) || // Mach-O
    hasPrefix(bytes, [0xcf, 0xfa, 0xed, 0xfe]) // Mach-O 64
  ) {
    return {
      ok: false,
      detected: "executable",
      expectedExt: ext,
      spoofed: true,
      reason: `Blocked executable binary signature inside "${filename || "upload"}".`,
    };
  }

  let detected = "unknown";
  if (hasPrefix(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) detected = "pdf";
  else if (hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) detected = "png";
  else if (hasPrefix(bytes, [0xff, 0xd8, 0xff])) detected = "jpeg";
  else if (hasPrefix(bytes, [0x47, 0x49, 0x46, 0x38])) detected = "gif";
  else if (hasPrefix(bytes, [0x52, 0x49, 0x46, 0x46]) && hasPrefix(bytes, [0x57, 0x45, 0x42, 0x50], 8)) detected = "webp";
  else if (hasPrefix(bytes, [0x52, 0x49, 0x46, 0x46]) && hasPrefix(bytes, [0x57, 0x41, 0x56, 0x45], 8)) detected = "wav";
  else if (hasPrefix(bytes, [0x42, 0x4d])) detected = "bmp";
  else if (hasPrefix(bytes, [0x49, 0x49, 0x2a, 0x00]) || hasPrefix(bytes, [0x4d, 0x4d, 0x00, 0x2a])) detected = "tiff";
  else if (hasPrefix(bytes, [0x50, 0x4b, 0x03, 0x04]) || hasPrefix(bytes, [0x50, 0x4b, 0x05, 0x06])) detected = "zip";
  else if (hasPrefix(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) detected = "ole2";
  else if (hasPrefix(bytes, [0x49, 0x44, 0x33]) || hasPrefix(bytes, [0xff, 0xfb]) || hasPrefix(bytes, [0xff, 0xf3])) detected = "mp3";
  else if (hasPrefix(bytes, [0x4f, 0x67, 0x67, 0x53])) detected = "ogg";
  else if (hasPrefix(bytes, [0x1a, 0x45, 0xdf, 0xa3])) detected = "webm";
  else if (bytes.length >= 12 && hasPrefix(bytes, [0x66, 0x74, 0x79, 0x70], 4)) detected = "mp4";
  else if (bytes.length >= 265 && hasPrefix(bytes, [0x75, 0x73, 0x74, 0x61, 0x72], 257)) detected = "tar";
  else {
    // Check UTF-8 / ASCII text-based formats (SVG, HTML, XML, JSON, CSV, TXT, MD, RTF)
    let sampleText = "";
    const limit = Math.min(bytes.length, 512);
    let hasNull = false;
    for (let i = 0; i < limit; i++) {
      if (bytes[i] === 0) { hasNull = true; break; }
      sampleText += String.fromCharCode(bytes[i]);
    }
    if (!hasNull) {
      const trimmed = sampleText.replace(/^\uFEFF/, "").trimStart().toLowerCase();
      if (trimmed.startsWith("{\\rtf")) detected = "rtf";
      else if (trimmed.includes("<svg")) detected = "svg";
      else if (trimmed.startsWith("<!doctype html") || trimmed.startsWith("<html") || trimmed.startsWith("<script")) detected = "html";
      else if (trimmed.startsWith("<?xml")) detected = "xml";
      else detected = "text";
    }
  }

  // Flag high-risk MIME/extension spoofing mismatches
  let spoofed = false;
  let reason = "";
  if (ext === "pdf" && detected !== "pdf") {
    spoofed = true;
    reason = `File "${filename}" does not have a valid %PDF header (detected: ${detected}).`;
  } else if (IMAGE_EXTS.has(ext) && detected === "html") {
    spoofed = true;
    reason = `Blocked disguised HTML/script payload inside image "${filename}".`;
  } else if ((ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "gif" || ext === "webp") && detected === "pdf") {
    spoofed = true;
    reason = `File "${filename}" is actually a PDF document, not a ${ext.toUpperCase()} image.`;
  } else if ((ext === "xlsx" || ext === "docx" || ext === "pptx" || ext === "epub" || ext === "zip") && detected !== "zip") {
    if (detected === "ole2") {
      spoofed = true;
      reason = `File "${filename}" uses legacy binary Office format (OLE2), not modern ZIP-based OOXML.`;
    } else if (ext === "zip" || ext === "xlsx" || ext === "docx") {
      spoofed = true;
      reason = `File "${filename}" is not a valid ZIP/OOXML archive (detected: ${detected}).`;
    }
  } else if (ext === "svg" && detected !== "svg" && detected !== "xml") {
    spoofed = true;
    reason = `File "${filename}" does not appear to be valid SVG markup (detected: ${detected}).`;
  } else if (!ARCHIVE_EXTS.has(ext) && ext === "csv" && (detected === "zip" || detected === "pdf" || detected === "ole2")) {
    spoofed = true;
    reason = `File "${filename}" appears to be binary (${detected}) rather than plain CSV text.`;
  }

  return { ok: !spoofed, detected, expectedExt: ext, spoofed, reason };
}

/**
 * Sanitizes untrusted SVG XML before browser preview or canvas rasterization:
 * strips executable elements (<script>, <foreignObject>, <iframe>, <object>, <embed>),
 * inline on* event handlers, and javascript:/data:text/html URLs.
 */
export function sanitizeSvgContent(svgText) {
  let out = String(svgText || "");
  if (!out) return "";

  out = out.replace(/<!--[\s\S]*?-->/g, "");
  for (const tag of ["script", "foreignObject", "iframe", "object", "embed", "audio", "video", "animate", "set"]) {
    out = out
      .replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, "gi"), "")
      .replace(new RegExp(`<\\/?${tag}\\b[^>]*>`, "gi"), "");
  }
  // Remove inline event handlers (onload=, onclick=, onerror=, etc.)
  out = out.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  // Strip dangerous href / xlink:href targets (javascript:, vbscript:, data:text/html, external http/https)
  out = out.replace(
    /\s+(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (full, d1, d2) => {
      const val = String(d1 ?? d2 ?? "").trim();
      const compact = val.replace(/\s+/g, "").toLowerCase();
      if (
        compact.startsWith("javascript:") ||
        compact.startsWith("vbscript:") ||
        compact.startsWith("data:text/html") ||
        compact.startsWith("http:") ||
        compact.startsWith("https:") ||
        compact.startsWith("//")
      ) {
        return "";
      }
      return full;
    }
  );
  return out;
}

/**
 * Guards archive extraction against ZIP bombs (excessive entry count,
 * total uncompressed size, extreme compression ratio) and Zip-Slip path traversal.
 */
export function validateZipSafety(
  entries,
  { maxFiles = 500, maxTotalBytes = 250 * 1024 * 1024, maxCompressionRatio = 100 } = {}
) {
  const list = Array.isArray(entries) ? entries : [];
  if (list.length > maxFiles) {
    return {
      ok: false,
      error: `Archive contains ${list.length} entries, exceeding the safety cap of ${maxFiles} files.`,
    };
  }
  let totalUncompressed = 0;
  for (const entry of list) {
    const name = String(entry?.name || "");
    const normalized = name.replace(/\\/g, "/");
    if (
      normalized.startsWith("/") ||
      /^[a-zA-Z]:/.test(normalized) ||
      normalized.split("/").some((seg) => seg === "..")
    ) {
      return {
        ok: false,
        error: `Blocked unsafe archive path traversal entry: "${name}".`,
      };
    }
    const uncomp = Number(entry?.uncompressedSize) || 0;
    const comp = Number(entry?.compressedSize) || 0;
    totalUncompressed += uncomp;
    if (totalUncompressed > maxTotalBytes) {
      const mb = Math.round(maxTotalBytes / (1024 * 1024));
      return {
        ok: false,
        error: `Archive uncompressed size exceeds the ${mb} MB browser safety cap (possible ZIP bomb).`,
      };
    }
    if (comp > 0 && uncomp > 1024 * 1024 && uncomp / comp > maxCompressionRatio) {
      return {
        ok: false,
        error: `Entry "${name}" has an extreme compression ratio (${Math.round(uncomp / comp)}:1), blocked for browser safety.`,
      };
    }
  }
  return { ok: true, totalUncompressed, fileCount: list.length };
}

/**
 * Produces a safe download filename stripped of path separators, control chars,
 * traversal segments, and Windows reserved device names.
 */
export function sanitizeDownloadFilename(name, fallback = "download") {
  let clean = String(name || "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/[/\\]+/g, "_")
    .replace(/[<>:"|?*]/g, "_")
    .replace(/\.\.+/g, ".")
    .replace(/^[\s._-]+|[\s.]+$/g, "")
    .slice(0, 120);
  if (!clean || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(clean)) {
    return fallback;
  }
  return clean;
}

