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
