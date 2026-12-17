/**
 * Ops Workspace — Text, Security & Developer Utility Engine
 * 100% browser-local & Node-testable pure ES module. Zero network calls.
 * Covers the top everyday web utilities missing compared to IT-Tools, TinyWow, and Diffchecker:
 *  1. JSON Formatter, Validator, Minifier & Key Sorter
 *  2. Text Counter & Case / Line Transformer
 *  3. Line-by-Line LCS Text Diff Engine
 *  4. Cryptographic Password & Passphrase Generator + Entropy
 *  5. SHA-1 / SHA-256 / SHA-384 / SHA-512 Hash Engine
 *  6. UTF-8 Base64, URL & Local JWT Inspector
 *  7. Color Converter (HEX/RGB/HSL) & WCAG 2.1 Contrast Ratio Calculator
 *  8. UUID v4 & Unix Timestamp Converter
 */

// ---------------------------------------------------------------------------
// 1. JSON Formatter, Validator & Sorter
// ---------------------------------------------------------------------------
function sortKeysDeep(val) {
  if (Array.isArray(val)) return val.map(sortKeysDeep);
  if (val && typeof val === 'object') {
    const out = {};
    for (const k of Object.keys(val).sort((a, b) => a.localeCompare(b))) {
      out[k] = sortKeysDeep(val[k]);
    }
    return out;
  }
  return val;
}

function measureJsonStats(val, depth = 0) {
  if (Array.isArray(val)) {
    let keys = 0;
    let maxDepth = depth + 1;
    for (const item of val) {
      const sub = measureJsonStats(item, depth + 1);
      keys += sub.keys;
      if (sub.maxDepth > maxDepth) maxDepth = sub.maxDepth;
    }
    return { keys, maxDepth };
  }
  if (val && typeof val === 'object') {
    const entries = Object.entries(val);
    let keys = entries.length;
    let maxDepth = depth + 1;
    for (const [, v] of entries) {
      const sub = measureJsonStats(v, depth + 1);
      keys += sub.keys;
      if (sub.maxDepth > maxDepth) maxDepth = sub.maxDepth;
    }
    return { keys, maxDepth };
  }
  return { keys: 0, maxDepth: depth };
}

export function formatJsonText(input, { indent = 2, minify = false, sortKeys = false } = {}) {
  const raw = String(input ?? '');
  if (!raw.trim()) {
    return { ok: false, output: '', error: 'Paste JSON to validate or format.', stats: null };
  }
  try {
    let parsed = JSON.parse(raw);
    if (sortKeys) parsed = sortKeysDeep(parsed);
    const output = minify ? JSON.stringify(parsed) : JSON.stringify(parsed, null, indent);
    const stats = measureJsonStats(parsed);
    return {
      ok: true,
      output,
      error: null,
      stats: {
        ...stats,
        bytes: new TextEncoder().encode(output).byteLength,
        type: Array.isArray(parsed) ? 'Array' : parsed === null ? 'null' : typeof parsed,
      },
    };
  } catch (err) {
    return { ok: false, output: '', error: err.message || 'Invalid JSON syntax.', stats: null };
  }
}

// ---------------------------------------------------------------------------
// 2. Text Metrics & Case / Line Transformers
// ---------------------------------------------------------------------------
export function analyzeText(input) {
  const text = String(input ?? '');
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];
  const chars = text.length;
  const charsNoSpaces = text.replace(/\s/g, '').length;
  const lines = text ? text.split(/\r?\n/).length : 0;
  const paragraphs = trimmed ? trimmed.split(/\r?\n\s*\r?\n/).filter((p) => p.trim()).length : 0;
  const sentences = trimmed ? trimmed.split(/[.!?]+/).filter((s) => s.trim()).length : 0;
  const readSec = Math.ceil((words.length / 225) * 60);
  const speakSec = Math.ceil((words.length / 135) * 60);
  return {
    words: words.length,
    chars,
    charsNoSpaces,
    lines,
    paragraphs,
    sentences,
    readTime: readSec < 60 ? `${readSec}s` : `${Math.ceil(readSec / 60)} min`,
    speakTime: speakSec < 60 ? `${speakSec}s` : `${Math.ceil(speakSec / 60)} min`,
  };
}

export function transformText(input, mode) {
  const text = String(input ?? '');
  const splitWords = (s) =>
    s
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/[_\-]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);

  switch (mode) {
    case 'upper':
      return text.toUpperCase();
    case 'lower':
      return text.toLowerCase();
    case 'title':
      return text.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    case 'sentence':
      return text.toLowerCase().replace(/(^\s*\w|[.!?]\s+\w)/g, (c) => c.toUpperCase());
    case 'camel': {
      const ws = splitWords(text);
      return ws.map((w, i) => (i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase())).join('');
    }
    case 'snake':
      return splitWords(text).map((w) => w.toLowerCase()).join('_');
    case 'kebab':
      return splitWords(text).map((w) => w.toLowerCase()).join('-');
    case 'dedupe-lines': {
      const seen = new Set();
      return text
        .split(/\r?\n/)
        .filter((line) => {
          if (seen.has(line)) return false;
          seen.add(line);
          return true;
        })
        .join('\n');
    }
    case 'sort-asc':
      return text.split(/\r?\n/).sort((a, b) => a.localeCompare(b)).join('\n');
    case 'sort-desc':
      return text.split(/\r?\n/).sort((a, b) => b.localeCompare(a)).join('\n');
    case 'trim-spaces':
      return text
        .split(/\r?\n/)
        .map((l) => l.trim().replace(/[ \t]{2,}/g, ' '))
        .filter((l) => l.length > 0)
        .join('\n');
    default:
      return text;
  }
}

// ---------------------------------------------------------------------------
// 3. Line-by-Line LCS Diff Engine
// ---------------------------------------------------------------------------
export function computeLineDiff(leftText, rightText) {
  const a = String(leftText ?? '').split(/\r?\n/);
  const b = String(rightText ?? '').split(/\r?\n/);
  const n = a.length;
  const m = b.length;

  // Guard huge inputs to keep browser snappy
  if (n * m > 400000) {
    const out = [];
    const maxLen = Math.max(n, m);
    for (let i = 0; i < maxLen; i++) {
      if (a[i] === b[i]) out.push({ type: 'same', leftLine: i + 1, rightLine: i + 1, text: a[i] });
      else {
        if (i < n) out.push({ type: 'del', leftLine: i + 1, rightLine: null, text: a[i] });
        if (i < m) out.push({ type: 'add', leftLine: null, rightLine: i + 1, text: b[i] });
      }
    }
    return summarizeDiff(out);
  }

  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const rows = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      rows.push({ type: 'same', leftLine: i + 1, rightLine: j + 1, text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ type: 'del', leftLine: i + 1, rightLine: null, text: a[i] });
      i++;
    } else {
      rows.push({ type: 'add', leftLine: null, rightLine: j + 1, text: b[j] });
      j++;
    }
  }
  while (i < n) {
    rows.push({ type: 'del', leftLine: i + 1, rightLine: null, text: a[i] });
    i++;
  }
  while (j < m) {
    rows.push({ type: 'add', leftLine: null, rightLine: j + 1, text: b[j] });
    j++;
  }
  return summarizeDiff(rows);
}

function summarizeDiff(rows) {
  let added = 0;
  let removed = 0;
  let unchanged = 0;
  for (const r of rows) {
    if (r.type === 'add') added++;
    else if (r.type === 'del') removed++;
    else unchanged++;
  }
  return { rows, added, removed, unchanged };
}

// ---------------------------------------------------------------------------
// 4. Cryptographic Password & Passphrase Generator
// ---------------------------------------------------------------------------
const PASS_WORDS = [
  'amber', 'anchor', 'atlas', 'aurora', 'beacon', 'breeze', 'canyon', 'cedar',
  'cipher', 'cobalt', 'comet', 'coral', 'crystal', 'delta', 'drift', 'echo',
  'ember', 'falcon', 'flint', 'forest', 'glacier', 'granite', 'harbor', 'horizon',
  'indigo', 'island', 'jasper', 'juniper', 'kestrel', 'lagoon', 'lantern', 'laurel',
  'lunar', 'meadow', 'meridian', 'meteor', 'mosaic', 'nebula', 'north', 'obsidian',
  'ocean', 'olive', 'onyx', 'orbit', 'osprey', 'pacific', 'pebble', 'phoenix',
  'pixel', 'planet', 'prism', 'quartz', 'raven', 'redwood', 'ridge', 'river',
  'saffron', 'sequoia', 'shadow', 'sierra', 'silver', 'solstice', 'spark', 'spruce',
  'starlight', 'summit', 'timber', 'topaz', 'trident', 'tundra', 'velvet', 'verbena',
  'vertex', 'violet', 'voyager', 'willow', 'zephyr', 'zenith',
];

function randomUint32(maxExclusive) {
  const arr = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  let v;
  do {
    globalThis.crypto.getRandomValues(arr);
    v = arr[0];
  } while (v >= limit);
  return v % maxExclusive;
}

export function generatePassword({
  length = 16,
  upper = true,
  lower = true,
  numbers = true,
  symbols = true,
  excludeAmbiguous = false,
} = {}) {
  const len = Math.max(6, Math.min(128, Math.round(Number(length) || 16)));
  const clean = (s) => (excludeAmbiguous ? s.replace(/[Il1O0]/g, '') : s);
  const pools = [];
  if (upper) pools.push(clean('ABCDEFGHIJKLMNOPQRSTUVWXYZ'));
  if (lower) pools.push(clean('abcdefghijklmnopqrstuvwxyz'));
  if (numbers) pools.push(clean('0123456789'));
  if (symbols) pools.push('!@#$%^&*()-_=+[]{};:,.?');
  if (!pools.length) pools.push(clean('abcdefghijklmnopqrstuvwxyz'));

  const combined = pools.join('');
  const chars = [];
  // Ensure at least one character from each enabled pool
  for (const p of pools) {
    if (chars.length < len && p.length > 0) {
      chars.push(p[randomUint32(p.length)]);
    }
  }
  while (chars.length < len) {
    chars.push(combined[randomUint32(combined.length)]);
  }
  // Fisher-Yates shuffle with Web Crypto
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomUint32(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  const value = chars.join('');
  const entropyBits = Math.round(len * Math.log2(combined.length));
  return {
    value,
    entropyBits,
    strength: entropyBits >= 90 ? 'Very Strong' : entropyBits >= 65 ? 'Strong' : entropyBits >= 45 ? 'Moderate' : 'Weak',
  };
}

export function generatePassphrase({ words = 4, separator = '-', capitalize = true, includeNumber = true } = {}) {
  const count = Math.max(3, Math.min(10, Math.round(Number(words) || 4)));
  const picked = [];
  for (let i = 0; i < count; i++) {
    let w = PASS_WORDS[randomUint32(PASS_WORDS.length)];
    if (capitalize) w = w[0].toUpperCase() + w.slice(1);
    picked.push(w);
  }
  let value = picked.join(separator);
  if (includeNumber) value += String(randomUint32(90) + 10);
  const entropyBits = Math.round(count * Math.log2(PASS_WORDS.length) + (includeNumber ? 6.5 : 0));
  return {
    value,
    entropyBits,
    strength: entropyBits >= 60 ? 'Very Strong' : entropyBits >= 42 ? 'Strong' : 'Moderate',
  };
}

// ---------------------------------------------------------------------------
// 5. Web Crypto Hash & Checksum Engine
// ---------------------------------------------------------------------------
export async function computeHashes(data) {
  const bytes =
    data instanceof Uint8Array
      ? data
      : data instanceof ArrayBuffer
        ? new Uint8Array(data)
        : new TextEncoder().encode(String(data ?? ''));

  const algos = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];
  const out = {};
  for (const algo of algos) {
    const digest = await globalThis.crypto.subtle.digest(algo, bytes);
    out[algo] = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return out;
}

// ---------------------------------------------------------------------------
// 6. UTF-8 Base64, URL & Local JWT Decoder
// ---------------------------------------------------------------------------
export function encodeBase64Utf8(str) {
  const bytes = new TextEncoder().encode(String(str ?? ''));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function decodeBase64Utf8(b64) {
  const clean = String(b64 ?? '').trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function decodeJwtLocal(token) {
  const parts = String(token ?? '').trim().split('.');
  if (parts.length < 2 || parts.length > 3) {
    return { ok: false, error: 'A JWT must have 2 or 3 dot-separated Base64URL segments.' };
  }
  try {
    const header = JSON.parse(decodeBase64Utf8(parts[0]));
    const payload = JSON.parse(decodeBase64Utf8(parts[1]));
    const nowSec = Math.floor(Date.now() / 1000);
    let expiryStatus = 'No exp claim';
    if (typeof payload.exp === 'number') {
      expiryStatus = payload.exp < nowSec
        ? `Expired (${new Date(payload.exp * 1000).toISOString()})`
        : `Active until ${new Date(payload.exp * 1000).toISOString()}`;
    }
    return {
      ok: true,
      header,
      payload,
      hasSignature: Boolean(parts[2]),
      expiryStatus,
    };
  } catch (err) {
    return { ok: false, error: `Could not decode JWT payload: ${err.message}` };
  }
}

// ---------------------------------------------------------------------------
// 7. Color Converter & WCAG 2.1 Contrast Calculator
// ---------------------------------------------------------------------------
export function parseHexColor(hex) {
  const clean = String(hex ?? '').trim().replace(/^#/, '');
  let full = clean;
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    full = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return { hex: `#${full.toUpperCase()}`, r, g, b };
}

export function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn: h = (gn - bn) / d + (gn < bn ? 6 : 0); break;
      case gn: h = (bn - rn) / d + 2; break;
      case bn: h = (rn - gn) / d + 4; break;
    }
    h /= 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function relativeLuminance({ r, g, b }) {
  const toLin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export function computeWcagContrast(fgHex, bgHex) {
  const fg = parseHexColor(fgHex);
  const bg = parseHexColor(bgHex);
  if (!fg || !bg) return null;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const ratio = Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
  return {
    ratio,
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3.0,
    aaaNormal: ratio >= 7.0,
    aaaLarge: ratio >= 4.5,
  };
}

// ---------------------------------------------------------------------------
// 8. UUID v4 & Unix Timestamp Utilities
// ---------------------------------------------------------------------------
export function generateUuidV4({ uppercase = false, hyphens = true } = {}) {
  let id;
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    id = globalThis.crypto.randomUUID();
  } else {
    const b = new Uint8Array(16);
    globalThis.crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  if (!hyphens) id = id.replace(/-/g, '');
  return uppercase ? id.toUpperCase() : id;
}

export function parseTimestampInput(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { ok: false, error: 'Enter a Unix timestamp or ISO date.' };
  let ms;
  if (/^-?\d+$/.test(s)) {
    const num = Number(s);
    // <= 11 digits treated as seconds, otherwise milliseconds
    ms = Math.abs(num) < 1e11 ? num * 1000 : num;
  } else {
    ms = Date.parse(s);
  }
  if (!Number.isFinite(ms)) return { ok: false, error: 'Could not parse timestamp or date string.' };
  const d = new Date(ms);
  return {
    ok: true,
    seconds: Math.floor(ms / 1000),
    milliseconds: Math.round(ms),
    iso: d.toISOString(),
    utc: d.toUTCString(),
    local: d.toLocaleString(),
  };
}

// ---------------------------------------------------------------------------
// 9. Regex Tester, XML Formatter, HTML Entities & SVG Optimizer
// ---------------------------------------------------------------------------
export function testRegexPattern(pattern = '', flags = 'g', sampleText = '') {
  if (!pattern) return { ok: true, matches: [], count: 0 };
  const safeFlags = String(flags || '').replace(/[^gimsuyd]/g, '');
  try {
    const rx = new RegExp(pattern, safeFlags);
    const text = String(sampleText ?? '');
    const matches = [];
    if (safeFlags.includes('g')) {
      let m;
      let guard = 0;
      while ((m = rx.exec(text)) !== null && guard < 500) {
        guard++;
        matches.push({ match: m[0], index: m.index, groups: m.slice(1) });
        if (m[0].length === 0) rx.lastIndex++;
      }
    } else {
      const m = rx.exec(text);
      if (m) matches.push({ match: m[0], index: m.index, groups: m.slice(1) });
    }
    return { ok: true, matches, count: matches.length };
  } catch (err) {
    return { ok: false, error: err.message, matches: [], count: 0 };
  }
}

export function formatXmlString(rawXml = '', optionsOrIndent = '  ') {
  const xml = String(rawXml ?? '').trim();
  if (!xml) return { ok: false, output: '', error: 'Paste XML markup to format.' };
  const isObj = optionsOrIndent && typeof optionsOrIndent === 'object';
  const minify = isObj ? Boolean(optionsOrIndent.minify) : false;
  const indentStr = isObj
    ? (typeof optionsOrIndent.indent === 'string' ? optionsOrIndent.indent : '  ')
    : String(optionsOrIndent ?? '  ');
  if (minify) {
    const minified = xml
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/>\s+</g, '><')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return { ok: true, output: minified, balanced: true };
  }
  const cleaned = xml.replace(/>\s*</g, '>\n<');
  const lines = cleaned.split('\n');
  let depth = 0;
  const formatted = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const isClosing = /^<\/[^>]+>$/.test(line);
    const isSelfClosing = /\/>$/.test(line) || /^<\?/.test(line) || /^<!/.test(line);
    const isInlinePair = /^<([a-zA-Z0-9_:-]+)[^>]*>.*<\/\1>$/.test(line);
    if (isClosing) depth = Math.max(0, depth - 1);
    formatted.push(`${indentStr.repeat(depth)}${line}`);
    if (!isClosing && !isSelfClosing && !isInlinePair && /^<[^!?/][^>]*>$/.test(line)) {
      depth++;
    }
  }
  return { ok: true, output: formatted.join('\n'), balanced: depth === 0 };
}

export function encodeHtmlEntities(str = '') {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function decodeHtmlEntities(str = '') {
  const map = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ' };
  return String(str ?? '')
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (m) => map[m] || m)
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

export function optimizeSvgMarkup(rawSvg = '') {
  const input = String(rawSvg ?? '').trim();
  if (!input || !/<svg[\s>]/i.test(input)) {
    return { ok: false, error: 'Input does not appear to contain an <svg> root element.' };
  }
  const optimized = input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<metadata[\s\S]*?<\/metadata>/gi, '')
    .replace(/<desc[\s\S]*?<\/desc>/gi, '')
    .replace(/\s+(?:xmlns:inkscape|xmlns:sodipodi|inkscape:[a-z-]+|sodipodi:[a-z-]+)="[^"]*"/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/>\s+</g, '><')
    .replace(/<g\s*><\/g>/gi, '')
    .trim();
  const beforeBytes = new TextEncoder().encode(input).byteLength;
  const afterBytes = new TextEncoder().encode(optimized).byteLength;
  const savedBytes = Math.max(0, beforeBytes - afterBytes);
  const savedPercent = beforeBytes > 0 ? Number(((savedBytes / beforeBytes) * 100).toFixed(1)) : 0;
  return {
    ok: true,
    output: optimized,
    beforeBytes,
    afterBytes,
    originalBytes: beforeBytes,
    optimizedBytes: afterBytes,
    savedBytes,
    savedPercent,
    savedPct: savedPercent,
  };
}

// ---------------------------------------------------------------------------
// 10. JavaScript Viewer, Lexer, Formatter, Minifier & Structure Explorer
// ---------------------------------------------------------------------------
const JS_KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'debugger', 'default', 'delete', 'do', 'else', 'export', 'extends', 'false',
  'finally', 'for', 'from', 'function', 'if', 'import', 'in', 'instanceof',
  'let', 'new', 'null', 'of', 'return', 'static', 'super', 'switch', 'this',
  'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield',
]);

const REGEX_BEFORE_KEYWORDS = new Set([
  'return', 'case', 'throw', 'typeof', 'void', 'delete', 'await', 'yield',
  'else', 'do', 'in', 'of', 'instanceof', 'new', 'export', 'default',
]);

const MULTI_OPS = [
  '>>>=', '===', '!==', '>>>', '**=', '<<=', '>>=', '&&=', '||=', '??=',
  '...', '=>', '?.', '??', '&&', '||', '++', '--', '**', '<<', '>>',
  '<=', '>=', '==', '!=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=',
];

function isIdentStart(ch) {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$' || ch.charCodeAt(0) > 127;
}
function isIdentPart(ch) {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

export function tokenizeJavaScript(rawCode = '') {
  const src = String(rawCode ?? '');
  const len = src.length;
  const tokens = [];
  const delims = [];
  const tplBraceDepths = [];
  let i = 0;
  let line = 1;
  let col = 1;
  let canBeRegex = true;

  const advance = (count = 1) => {
    for (let k = 0; k < count && i < len; k++) {
      if (src[i] === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };

  const scanTemplateChunk = (startIdx, startLine, startCol, openingDelim) => {
    advance(openingDelim.length);
    while (i < len) {
      const ch = src[i];
      if (ch === '\\') {
        advance(2);
        continue;
      }
      if (ch === '`') {
        advance(1);
        tokens.push({ type: 'template', value: src.slice(startIdx, i), line: startLine, col: startCol, start: startIdx, end: i });
        canBeRegex = false;
        return null;
      }
      if (ch === '$' && src[i + 1] === '{') {
        advance(2);
        tokens.push({ type: 'templateHead', value: src.slice(startIdx, i), line: startLine, col: startCol, start: startIdx, end: i });
        tplBraceDepths.push(delims.length);
        delims.push({ ch: '${', close: '}', line: startLine, col: startCol });
        canBeRegex = true;
        return null;
      }
      advance(1);
    }
    return { message: 'Unterminated template literal.', line: startLine, col: startCol };
  };

  while (i < len) {
    const ch = src[i];
    const startIdx = i;
    const startLine = line;
    const startCol = col;

    // Newline
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') advance(2);
      else advance(1);
      tokens.push({ type: 'nl', value: '\n', line: startLine, col: startCol, start: startIdx, end: i });
      continue;
    }

    // Horizontal whitespace
    if (ch === ' ' || ch === '\t' || ch === '\v' || ch === '\f') {
      while (i < len && (src[i] === ' ' || src[i] === '\t' || src[i] === '\v' || src[i] === '\f')) advance(1);
      tokens.push({ type: 'ws', value: src.slice(startIdx, i), line: startLine, col: startCol, start: startIdx, end: i });
      continue;
    }

    // Line comment
    if (ch === '/' && src[i + 1] === '/') {
      while (i < len && src[i] !== '\n' && src[i] !== '\r') advance(1);
      tokens.push({ type: 'lineComment', value: src.slice(startIdx, i), line: startLine, col: startCol, start: startIdx, end: i });
      continue;
    }

    // Block comment
    if (ch === '/' && src[i + 1] === '*') {
      advance(2);
      let closed = false;
      while (i < len) {
        if (src[i] === '*' && src[i + 1] === '/') {
          advance(2);
          closed = true;
          break;
        }
        advance(1);
      }
      if (!closed) {
        return { tokens, error: { message: 'Unterminated block comment (/* ... */).', line: startLine, col: startCol } };
      }
      tokens.push({ type: 'blockComment', value: src.slice(startIdx, i), line: startLine, col: startCol, start: startIdx, end: i });
      continue;
    }

    // Strings (' or ")
    if (ch === '\'' || ch === '"') {
      const quote = ch;
      advance(1);
      let closed = false;
      while (i < len) {
        const c = src[i];
        if (c === '\\') {
          if (src[i + 1] === '\r' && src[i + 2] === '\n') advance(3);
          else advance(2);
          continue;
        }
        if (c === '\n' || c === '\r') {
          return { tokens, error: { message: `Unterminated string literal (${quote}).`, line: startLine, col: startCol } };
        }
        if (c === quote) {
          advance(1);
          closed = true;
          break;
        }
        advance(1);
      }
      if (!closed) {
        return { tokens, error: { message: `Unterminated string literal (${quote}).`, line: startLine, col: startCol } };
      }
      tokens.push({ type: 'string', value: src.slice(startIdx, i), line: startLine, col: startCol, start: startIdx, end: i });
      canBeRegex = false;
      continue;
    }

    // Template literal start (`)
    if (ch === '`') {
      const err = scanTemplateChunk(startIdx, startLine, startCol, '`');
      if (err) return { tokens, error: err };
      continue;
    }

    // Regex literal
    if (ch === '/' && canBeRegex) {
      advance(1);
      let inClass = false;
      let closed = false;
      while (i < len) {
        const c = src[i];
        if (c === '\\') {
          if (i + 1 < len && src[i + 1] !== '\n' && src[i + 1] !== '\r') advance(2);
          else break;
          continue;
        }
        if (c === '\n' || c === '\r') break;
        if (c === '[') inClass = true;
        else if (c === ']' && inClass) inClass = false;
        else if (c === '/' && !inClass) {
          advance(1);
          closed = true;
          break;
        }
        advance(1);
      }
      if (!closed) {
        return { tokens, error: { message: 'Unterminated regular expression literal.', line: startLine, col: startCol } };
      }
      while (i < len && /[a-zA-Z]/.test(src[i])) advance(1);
      tokens.push({ type: 'regex', value: src.slice(startIdx, i), line: startLine, col: startCol, start: startIdx, end: i });
      canBeRegex = false;
      continue;
    }

    // Numbers
    if ((ch >= '0' && ch <= '9') || (ch === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      if (ch === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X' || src[i + 1] === 'b' || src[i + 1] === 'B' || src[i + 1] === 'o' || src[i + 1] === 'O')) {
        advance(2);
        while (i < len && /[0-9a-fA-F_]/.test(src[i])) advance(1);
      } else {
        while (i < len && /[0-9_]/.test(src[i])) advance(1);
        if (src[i] === '.' && src[i + 1] !== '.') {
          advance(1);
          while (i < len && /[0-9_]/.test(src[i])) advance(1);
        }
        if (src[i] === 'e' || src[i] === 'E') {
          advance(1);
          if (src[i] === '+' || src[i] === '-') advance(1);
          while (i < len && /[0-9_]/.test(src[i])) advance(1);
        }
      }
      if (src[i] === 'n') advance(1);
      tokens.push({ type: 'number', value: src.slice(startIdx, i), line: startLine, col: startCol, start: startIdx, end: i });
      canBeRegex = false;
      continue;
    }

    // Identifiers & Keywords
    if (isIdentStart(ch)) {
      while (i < len && isIdentPart(src[i])) advance(1);
      const val = src.slice(startIdx, i);
      const isKw = JS_KEYWORDS.has(val);
      tokens.push({ type: isKw ? 'keyword' : 'ident', value: val, line: startLine, col: startCol, start: startIdx, end: i });
      canBeRegex = REGEX_BEFORE_KEYWORDS.has(val);
      continue;
    }

    // Multi-character operators
    let matchedMulti = '';
    for (const op of MULTI_OPS) {
      if (src.startsWith(op, i)) {
        matchedMulti = op;
        break;
      }
    }
    if (matchedMulti) {
      advance(matchedMulti.length);
      tokens.push({ type: 'punct', value: matchedMulti, line: startLine, col: startCol, start: startIdx, end: i });
      canBeRegex = matchedMulti !== '++' && matchedMulti !== '--';
      continue;
    }

    // Delimiters & Single-character punctuators
    if (ch === '{' || ch === '(' || ch === '[') {
      const closeMap = { '{': '}', '(': ')', '[': ']' };
      delims.push({ ch, close: closeMap[ch], line: startLine, col: startCol });
      advance(1);
      tokens.push({ type: 'punct', value: ch, line: startLine, col: startCol, start: startIdx, end: i });
      canBeRegex = true;
      continue;
    }

    if (ch === '}' || ch === ')' || ch === ']') {
      const top = delims[delims.length - 1];
      if (!top || top.close !== ch) {
        return {
          tokens,
          error: {
            message: top
              ? `Mismatched "${ch}" — expected "${top.close}" to close "${top.ch}" from line ${top.line}.`
              : `Unexpected closing "${ch}".`,
            line: startLine,
            col: startCol,
          },
        };
      }
      delims.pop();
      if (ch === '}' && tplBraceDepths.length && tplBraceDepths[tplBraceDepths.length - 1] === delims.length) {
        tplBraceDepths.pop();
        const err = scanTemplateChunk(startIdx, startLine, startCol, '}');
        if (err) return { tokens, error: err };
        continue;
      }
      advance(1);
      tokens.push({ type: 'punct', value: ch, line: startLine, col: startCol, start: startIdx, end: i });
      canBeRegex = false;
      continue;
    }

    advance(1);
    tokens.push({ type: 'punct', value: ch, line: startLine, col: startCol, start: startIdx, end: i });
    canBeRegex = ch === ';' || ch === ',' || ch === ':' || ch === '?' || ch === '!' || ch === '=' || ch === '~' || ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '<' || ch === '>' || ch === '&' || ch === '|' || ch === '^';
  }

  if (delims.length) {
    const unclosed = delims[delims.length - 1];
    return {
      tokens,
      error: {
        message: `Unclosed "${unclosed.ch}" opened at line ${unclosed.line}, col ${unclosed.col}.`,
        line: unclosed.line,
        col: unclosed.col,
      },
    };
  }

  return { tokens, error: null };
}

function collectJsStats(rawCode, tokens) {
  const src = String(rawCode ?? '');
  const bytes = new TextEncoder().encode(src).byteLength;
  const lines = src ? src.split(/\r\n|\r|\n/).length : 0;
  let functions = 0;
  let classes = 0;
  let imports = 0;
  let exportsCount = 0;
  let comments = 0;
  const sig = [];
  for (const t of tokens) {
    if (t.type === 'lineComment' || t.type === 'blockComment') {
      comments++;
    } else if (t.type !== 'ws' && t.type !== 'nl') {
      sig.push(t);
    }
  }
  for (let idx = 0; idx < sig.length; idx++) {
    const t = sig[idx];
    if (t.type === 'keyword' && t.value === 'function') functions++;
    else if (t.type === 'punct' && t.value === '=>') functions++;
    else if (t.type === 'keyword' && t.value === 'class') classes++;
    else if (t.type === 'keyword' && t.value === 'import' && sig[idx + 1]?.value !== '(') imports++;
    else if (t.type === 'keyword' && t.value === 'export') exportsCount++;
  }
  return { lines, chars: src.length, bytes, functions, classes, imports, exports: exportsCount, comments };
}

const AsyncFunctionCtor = Object.getPrototypeOf(async function () {}).constructor;

function stripEsmModuleSyntaxForParserCheck(code) {
  return String(code ?? '')
    .replace(/^\s*import\s+[\s\S]*?\s+from\s+['"][^'"]+['"]\s*;?/gm, ';')
    .replace(/^\s*import\s+['"][^'"]+['"]\s*;?/gm, ';')
    .replace(/^\s*export\s+default\s+/gm, 'void ')
    .replace(/^\s*export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/gm, '');
}

export function validateJavaScriptSyntax(rawCode = '') {
  const code = String(rawCode ?? '');
  if (!code.trim()) {
    return {
      ok: false,
      error: 'Paste or load JavaScript code to validate.',
      line: 1,
      col: 1,
      stats: { lines: 0, chars: 0, bytes: 0, functions: 0, classes: 0, imports: 0, exports: 0, comments: 0 },
    };
  }
  const lex = tokenizeJavaScript(code);
  const stats = collectJsStats(code, lex.tokens);
  if (lex.error) {
    return { ok: false, error: lex.error.message, line: lex.error.line, col: lex.error.col, stats };
  }
  try {
    // Validate runtime grammar inside AsyncFunction without ever executing the body
    new AsyncFunctionCtor(code);
    return { ok: true, error: '', line: null, col: null, stats };
  } catch (err) {
    const msg = String(err?.message || 'Syntax error');
    if (/import|export/i.test(msg)) {
      try {
        new AsyncFunctionCtor(stripEsmModuleSyntaxForParserCheck(code));
        return { ok: true, error: '', line: null, col: null, stats };
      } catch (err2) {
        return { ok: false, error: err2?.message || msg, line: null, col: null, stats };
      }
    }
    return { ok: false, error: msg, line: null, col: null, stats };
  }
}

const SPACE_AROUND_BINARY = new Set([
  '=', '==', '===', '!=', '!==', '<', '>', '<=', '>=',
  '=>', '+=', '-=', '*=', '/=', '%=', '**=', '&&=', '||=', '??=',
  '<<=', '>>=', '>>>=', '&=', '|=', '^=', '&&', '||', '??',
  '*', '/', '%', '**', '<<', '>>', '>>>', '&', '|', '^',
]);
const NO_SPACE_BEFORE_OPEN_PAREN_KW = new Set(['if', 'for', 'while', 'switch', 'catch', 'with']);
const UNARY_PREV_HINT = new Set(['(', '[', '{', ',', ';', ':', '?', '=', '==', '===', '!=', '!==', '<', '>', '<=', '>=', '=>', '&&', '||', '??', '+', '-', '*', '/', '%', '!', '~', 'typeof', 'void', 'delete', 'return', 'throw', 'case', 'in', 'of', 'await', 'yield']);

export function formatJavaScript(rawCode = '', options = {}) {
  const code = String(rawCode ?? '');
  if (!code.trim()) return { ok: false, output: '', error: 'Paste JavaScript code to format.' };
  const indentSize = Number(options.indentSize) === 4 ? 4 : 2;
  const unit = options.useTabs ? '\t' : ' '.repeat(indentSize);

  const lex = tokenizeJavaScript(code);
  const stats = collectJsStats(code, lex.tokens);
  if (lex.error) {
    return { ok: false, output: '', error: `${lex.error.message} (line ${lex.error.line}, col ${lex.error.col})`, line: lex.error.line, col: lex.error.col, stats };
  }

  // Strip raw ws & nl, keep track of structural spacing rules cleanly
  const rawTokens = lex.tokens.filter((t) => t.type !== 'ws');
  const linesOut = [];
  let indent = 0;
  let parenDepth = 0;
  let currentLine = '';
  let prevSig = null;
  let prev2Sig = null;
  let blankStreak = 0;

  const flushLine = () => {
    const trimmed = currentLine.trimEnd();
    if (trimmed) {
      linesOut.push(trimmed);
      blankStreak = 0;
    } else if (linesOut.length > 0 && blankStreak === 0) {
      linesOut.push('');
      blankStreak = 1;
    }
    currentLine = '';
  };

  const ensureIndent = () => {
    if (!currentLine) currentLine = unit.repeat(Math.max(0, indent));
  };

  const pushSig = (tok) => {
    prev2Sig = prevSig;
    prevSig = tok;
  };

  const isWordLike = (t) => t && (t.type === 'ident' || t.type === 'keyword' || t.type === 'number' || t.type === 'template' || t.type === 'regex');

  for (let i = 0; i < rawTokens.length; i++) {
    const t = rawTokens[i];
    const next = rawTokens[i + 1] || null;

    if (t.type === 'nl') {
      if (currentLine.trim()) {
        flushLine();
      } else if (next && next.type === 'nl' && linesOut.length > 0 && blankStreak === 0) {
        linesOut.push('');
        blankStreak = 1;
      }
      continue;
    }

    if (t.type === 'lineComment' || t.type === 'blockComment') {
      if (currentLine.trim()) {
        currentLine += ' ' + t.value;
        if (t.type === 'lineComment') flushLine();
      } else {
        ensureIndent();
        currentLine += t.value;
        if (t.type === 'lineComment' || t.value.includes('\n')) flushLine();
      }
      continue;
    }

    if (t.type === 'punct' && t.value === '}') {
      if (currentLine.trim()) flushLine();
      indent = Math.max(0, indent - 1);
      ensureIndent();
      currentLine += '}';
      if (next && next.type !== 'nl' && ![';', ',', ')', ']', 'else', 'catch', 'finally', 'while'].includes(next.value)) {
        flushLine();
      }
      pushSig(t);
      continue;
    }

    if (t.type === 'punct' && t.value === '{') {
      if (prevSig && prevSig.type !== 'nl' && !['(', '[', '{', ';', ','].includes(prevSig.value) && currentLine.trim()) {
        if (!currentLine.endsWith(' ')) currentLine += ' ';
      } else {
        ensureIndent();
      }
      currentLine += '{';
      indent++;
      if (next && next.type !== 'nl' && next.value !== '}') {
        let shouldBreak = false;
        for (let k = i + 1; k < Math.min(rawTokens.length, i + 16); k++) {
          if (rawTokens[k].type === 'nl' || rawTokens[k].value === ';') { shouldBreak = true; break; }
          if (rawTokens[k].value === '}') break;
        }
        if (shouldBreak) flushLine();
      }
      pushSig(t);
      continue;
    }

    if (t.type === 'punct' && t.value === '(') parenDepth++;
    if (t.type === 'punct' && t.value === ')') parenDepth = Math.max(0, parenDepth - 1);

    ensureIndent();
    const atLineStart = currentLine.trim().length === 0;

    // Decide space between prevSig and t on same line
    let needSpace = false;
    if (!atLineStart && prevSig) {
      const pv = prevSig.value;
      const tv = t.value;
      if (pv === '{' && tv !== '}') needSpace = true;
      else if (tv === '}' && pv !== '{') needSpace = true;
      else if (pv === ',' || pv === ':') needSpace = true;
      else if (pv === ';' && parenDepth > 0) needSpace = true;
      else if (pv === ';' && parenDepth === 0) needSpace = true;
      else if ((prevSig.type === 'punct' && SPACE_AROUND_BINARY.has(pv)) || (t.type === 'punct' && SPACE_AROUND_BINARY.has(tv))) needSpace = true;
      else if (tv === '+' || tv === '-') {
        const isUnary = UNARY_PREV_HINT.has(pv);
        needSpace = !isUnary || pv === 'return' || pv === 'throw' || pv === 'case' || pv === 'await' || pv === 'yield';
      } else if (pv === '+' || pv === '-') {
        const prevWasUnary = !prev2Sig || UNARY_PREV_HINT.has(prev2Sig.value);
        needSpace = !prevWasUnary;
      } else if (prevSig.type === 'keyword' && NO_SPACE_BEFORE_OPEN_PAREN_KW.has(pv) && tv === '(') {
        needSpace = true;
      } else if (isWordLike(prevSig) && isWordLike(t)) {
        needSpace = true;
      } else if (prevSig.type === 'keyword' && (tv === '[' || tv === '(' || tv === '{' || tv === '...')) {
        needSpace = pv === 'return' || pv === 'throw' || pv === 'case' || pv === 'await' || pv === 'yield' || pv === 'typeof' || pv === 'export' || pv === 'default';
      } else if ((pv === ')' || pv === ']') && (isWordLike(t) || tv === '{')) {
        needSpace = true;
      } else if (prevSig.type === 'blockComment') {
        needSpace = true;
      }
    }

    if (needSpace && !currentLine.endsWith(' ')) currentLine += ' ';
    currentLine += t.value;

    // Break after statement semicolon outside for(...) header if followed by another token on same line
    if (t.type === 'punct' && t.value === ';' && parenDepth === 0 && next && next.type !== 'nl' && next.type !== 'lineComment' && next.type !== 'blockComment') {
      flushLine();
    }

    pushSig(t);
  }

  if (currentLine.trim()) flushLine();
  while (linesOut.length && linesOut[linesOut.length - 1] === '') linesOut.pop();
  return { ok: true, output: linesOut.join('\n'), error: '', stats };
}

export function minifyJavaScript(rawCode = '') {
  const code = String(rawCode ?? '');
  if (!code.trim()) return { ok: false, output: '', error: 'Paste JavaScript code to minify.' };
  const lex = tokenizeJavaScript(code);
  if (lex.error) {
    return { ok: false, output: '', error: `${lex.error.message} (line ${lex.error.line}, col ${lex.error.col})` };
  }

  const CONTINUATION_PREV = new Set([
    '{', '(', '[', ',', ';', ':', '?', '=>', '=', '==', '===', '!=', '!==',
    '<', '>', '<=', '>=', '+', '-', '*', '/', '%', '**', '&', '|', '^',
    '&&', '||', '??', '.', '?.', '+=', '-=', '*=', '/=', '%=', '<<', '>>', '>>>',
  ]);
  const CONTINUATION_NEXT = new Set(['}', ')', ']', ',', ';', '.', '?.', ':']);
  const isWordChar = (c) => /[a-zA-Z0-9_$]/.test(c);

  const chunks = [];
  let prev = null;
  let hadNewline = false;

  for (const t of lex.tokens) {
    if (t.type === 'ws' || t.type === 'lineComment' || t.type === 'blockComment') continue;
    if (t.type === 'nl') {
      hadNewline = true;
      continue;
    }

    if (prev) {
      const pEnd = prev.value[prev.value.length - 1];
      const nStart = t.value[0];
      if (hadNewline) {
        if (!CONTINUATION_PREV.has(prev.value) && !CONTINUATION_NEXT.has(t.value)) {
          chunks.push('\n');
        } else if (isWordChar(pEnd) && isWordChar(nStart)) {
          chunks.push(' ');
        }
      } else {
        const sameSign = (pEnd === '+' && nStart === '+') || (pEnd === '-' && nStart === '-');
        const slashMerge = pEnd === '/' && (nStart === '/' || nStart === '*');
        if ((isWordChar(pEnd) && isWordChar(nStart)) || sameSign || slashMerge) {
          chunks.push(' ');
        }
      }
    }
    chunks.push(t.value);
    prev = t;
    hadNewline = false;
  }

  const output = chunks.join('').trim();
  const encoder = new TextEncoder();
  const beforeBytes = encoder.encode(code).byteLength;
  const afterBytes = encoder.encode(output).byteLength;
  const savedBytes = Math.max(0, beforeBytes - afterBytes);
  const savedPercent = beforeBytes > 0 ? Number(((savedBytes / beforeBytes) * 100).toFixed(1)) : 0;

  return { ok: true, output, beforeBytes, afterBytes, savedBytes, savedPercent, error: '' };
}

export function inspectJavaScriptStructure(rawCode = '') {
  const code = String(rawCode ?? '');
  const lex = tokenizeJavaScript(code);
  const stats = collectJsStats(code, lex.tokens);
  const sig = lex.tokens.filter((t) => t.type !== 'ws' && t.type !== 'nl' && t.type !== 'lineComment' && t.type !== 'blockComment');
  const items = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let maxDepth = 0;

  for (let i = 0; i < sig.length; i++) {
    const t = sig[i];
    const next = sig[i + 1] || null;
    const prev = sig[i - 1] || null;

    if (t.value === '(') parenDepth++;
    else if (t.value === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (t.value === '{') {
      braceDepth++;
      if (braceDepth > maxDepth) maxDepth = braceDepth;
    } else if (t.value === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
    }

    if (t.type === 'keyword' && t.value === 'import' && next?.value !== '(') {
      let spec = '';
      for (let k = i + 1; k < Math.min(sig.length, i + 16); k++) {
        if (sig[k].value === ';') break;
        if (sig[k].value === 'from' && sig[k + 1]?.type === 'string') {
          spec = sig[k + 1].value.replace(/^['"]|['"]$/g, '');
          break;
        }
        if (sig[k].type === 'string' && k === i + 1) {
          spec = sig[k].value.replace(/^['"]|['"]$/g, '');
          break;
        }
      }
      items.push({ kind: 'import', name: spec || 'module import', detail: 'ESM import', line: t.line, col: t.col });
      continue;
    }

    if (t.type === 'keyword' && t.value === 'class' && next?.type === 'ident') {
      const ext = sig[i + 2]?.value === 'extends' && sig[i + 3]?.type === 'ident' ? `extends ${sig[i + 3].value}` : 'class';
      items.push({ kind: 'class', name: next.value, detail: ext, line: t.line, col: t.col });
      continue;
    }

    if (t.type === 'keyword' && t.value === 'function') {
      const isAsync = prev?.value === 'async';
      const starOffset = next?.value === '*' ? 1 : 0;
      const nameTok = sig[i + 1 + starOffset];
      if (nameTok?.type === 'ident') {
        items.push({
          kind: isAsync ? 'async function' : 'function',
          name: `${nameTok.value}()`,
          detail: prev?.value === 'export' || sig[i - 2]?.value === 'export' ? 'exported' : (braceDepth === 0 ? 'top-level' : `depth ${braceDepth}`),
          line: t.line,
          col: t.col,
        });
      }
      continue;
    }

    if (t.type === 'keyword' && (t.value === 'const' || t.value === 'let' || t.value === 'var') && next?.type === 'ident' && parenDepth === 0) {
      const eq = sig[i + 2];
      if (eq?.value === '=') {
        let pos = i + 3;
        const isAsync = sig[pos]?.value === 'async';
        if (isAsync) pos++;
        let isArrow = false;
        if (sig[pos]?.type === 'ident' && sig[pos + 1]?.value === '=>') {
          isArrow = true;
        } else if (sig[pos]?.value === '(') {
          let pDepth = 1;
          let k = pos + 1;
          while (k < sig.length && pDepth > 0 && k < pos + 40) {
            if (sig[k].value === '(') pDepth++;
            else if (sig[k].value === ')') pDepth--;
            k++;
          }
          if (pDepth === 0 && sig[k]?.value === '=>') isArrow = true;
        }
        if (isArrow) {
          items.push({
            kind: isAsync ? 'async arrow' : 'arrow',
            name: `${next.value}()`,
            detail: `${t.value} arrow fn`,
            line: t.line,
            col: t.col,
          });
        } else if (braceDepth === 0) {
          items.push({
            kind: 'variable',
            name: next.value,
            detail: `${t.value} binding`,
            line: t.line,
            col: t.col,
          });
        }
      }
    }
  }

  return {
    ok: !lex.error,
    error: lex.error ? `${lex.error.message} (line ${lex.error.line}, col ${lex.error.col})` : '',
    stats: { ...stats, maxDepth },
    items,
  };
}


