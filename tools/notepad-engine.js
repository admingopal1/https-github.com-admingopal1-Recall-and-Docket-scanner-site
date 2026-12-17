/**
 * Ops Workspace — Notepad++ Online Studio Engine
 * Browser-local multi-language syntax highlighter, regex Find & Replace,
 * line comment toggler, code-folding block detector, Markdown sanitizer,
 * and PBKDF2 + AES-256-GCM encrypted Private Locker.
 * Zero external dependencies · 100% pure ES module (Node & browser testable).
 */

export const NOTEPAD_LANGUAGES = [
  { id: 'plaintext', label: 'Plain Text', exts: ['txt', 'log', 'env', 'ini', 'conf'], comment: '#' },
  { id: 'javascript', label: 'JavaScript', exts: ['js', 'mjs', 'cjs', 'jsx'], comment: '//' },
  { id: 'typescript', label: 'TypeScript', exts: ['ts', 'tsx'], comment: '//' },
  { id: 'html', label: 'HTML', exts: ['html', 'htm'], comment: '<!--' },
  { id: 'css', label: 'CSS / SCSS', exts: ['css', 'scss', 'less'], comment: '/*' },
  { id: 'json', label: 'JSON', exts: ['json', 'webmanifest'], comment: '//' },
  { id: 'python', label: 'Python', exts: ['py', 'pyw'], comment: '#' },
  { id: 'sql', label: 'SQL', exts: ['sql'], comment: '--' },
  { id: 'markdown', label: 'Markdown', exts: ['md', 'markdown'], comment: '<!--' },
  { id: 'xml', label: 'XML / SVG', exts: ['xml', 'svg', 'xhtml'], comment: '<!--' },
  { id: 'yaml', label: 'YAML', exts: ['yml', 'yaml'], comment: '#' },
  { id: 'java', label: 'Java', exts: ['java'], comment: '//' },
  { id: 'cpp', label: 'C / C++', exts: ['c', 'h', 'cpp', 'hpp', 'cc'], comment: '//' },
  { id: 'csharp', label: 'C#', exts: ['cs'], comment: '//' },
  { id: 'go', label: 'Go', exts: ['go'], comment: '//' },
  { id: 'rust', label: 'Rust', exts: ['rs'], comment: '//' },
  { id: 'php', label: 'PHP', exts: ['php'], comment: '//' },
  { id: 'ruby', label: 'Ruby', exts: ['rb'], comment: '#' },
  { id: 'bash', label: 'Shell / Bash', exts: ['sh', 'bash', 'zsh'], comment: '#' },
  { id: 'csv', label: 'CSV / TSV', exts: ['csv', 'tsv'], comment: '#' },
];

const EXT_TO_LANG = new Map();
const LANG_MAP = new Map();
for (const lang of NOTEPAD_LANGUAGES) {
  LANG_MAP.set(lang.id, lang);
  for (const ext of lang.exts) EXT_TO_LANG.set(ext, lang.id);
}

export function getLanguageMeta(langId = 'plaintext') {
  return LANG_MAP.get(langId) || NOTEPAD_LANGUAGES[0];
}

export function detectLanguageFromFilename(filename = '') {
  const clean = String(filename ?? '').trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  if (dot >= 0) {
    const ext = clean.slice(dot + 1);
    if (EXT_TO_LANG.has(ext)) return EXT_TO_LANG.get(ext);
  }
  return 'plaintext';
}

export function detectLanguageFromContent(text = '') {
  const s = String(text ?? '').trim();
  if (!s) return 'plaintext';
  if (/^\s*<!doctype\s+html|<html[\s>]/i.test(s)) return 'html';
  if (/^\s*<\?xml|<svg[\s>]/i.test(s)) return 'xml';
  if (/^\s*[\[{]/.test(s)) {
    try {
      JSON.parse(s);
      return 'json';
    } catch { /* not strict JSON */ }
  }
  if (/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE|WITH)\b/im.test(s)) return 'sql';
  if (/^\s*(def\s+\w+\(|import\s+\w+|from\s+\w+\s+import)\b/m.test(s)) return 'python';
  if (/^\s*(package\s+\w+;|public\s+class\s+\w+)/m.test(s)) return 'java';
  if (/^\s*#!\s*\/(?:usr\/)?bin\/(?:env\s+)?(?:ba|z)?sh/m.test(s)) return 'bash';
  if (/^\s*(function\s+\w+|const\s+\w+\s*=|let\s+\w+\s*=|export\s+(?:default|function|const))/m.test(s)) return 'javascript';
  if (/^\s*#\s+.+/m.test(s) && /```|\*\*[^*]+\*\*/.test(s)) return 'markdown';
  if (/^\s*[a-zA-Z0-9_-]+:\s+[^\s]/m.test(s) && !/[;{}]/.test(s)) return 'yaml';
  return 'plaintext';
}

export function escapeHtmlText(str = '') {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LANG_KEYWORDS = {
  javascript: /\b(async|await|break|case|catch|class|const|continue|debugger|default|delete|do|else|export|extends|false|finally|for|from|function|if|import|in|instanceof|let|new|null|of|return|static|super|switch|this|throw|true|try|typeof|undefined|var|void|while|with|yield)\b/g,
  typescript: /\b(abstract|any|as|async|await|boolean|break|case|catch|class|const|continue|declare|default|delete|do|else|enum|export|extends|false|finally|for|from|function|if|implements|import|in|infer|instanceof|interface|keyof|let|namespace|never|new|null|number|object|of|private|protected|public|readonly|return|static|string|super|switch|this|throw|true|try|type|typeof|undefined|unknown|var|void|while|yield)\b/g,
  python: /\b(and|as|assert|async|await|break|class|continue|def|del|elif|else|except|False|finally|for|from|global|if|import|in|is|lambda|None|nonlocal|not|or|pass|raise|return|True|try|while|with|yield)\b/g,
  sql: /\b(ADD|ALL|ALTER|AND|AS|ASC|BETWEEN|BY|CASE|CAST|COALESCE|COUNT|CREATE|CROSS|DELETE|DESC|DISTINCT|DROP|ELSE|END|EXISTS|FROM|FULL|GROUP|HAVING|IF|IN|INNER|INSERT|INTO|IS|JOIN|KEY|LEFT|LIKE|LIMIT|NOT|NULL|OFFSET|ON|OR|ORDER|OUTER|PRIMARY|RIGHT|SELECT|SET|SUM|AVG|MIN|MAX|TABLE|THEN|UNION|UPDATE|VALUES|WHEN|WHERE|WITH)\b/gi,
  java: /\b(abstract|boolean|break|byte|case|catch|char|class|continue|default|do|double|else|enum|extends|false|final|finally|float|for|if|implements|import|instanceof|int|interface|long|new|null|package|private|protected|public|return|short|static|super|switch|this|throw|throws|true|try|void|volatile|while)\b/g,
  cpp: /\b(auto|bool|break|case|catch|char|class|const|constexpr|continue|default|delete|do|double|else|enum|explicit|extern|false|float|for|friend|if|inline|int|long|namespace|new|nullptr|operator|private|protected|public|return|short|signed|sizeof|static|struct|switch|template|this|throw|true|try|typedef|typename|unsigned|using|virtual|void|while)\b/g,
  csharp: /\b(abstract|as|async|await|base|bool|break|byte|case|catch|char|checked|class|const|continue|decimal|default|delegate|do|double|else|enum|event|explicit|false|finally|fixed|float|for|foreach|if|implicit|in|int|interface|internal|is|lock|long|namespace|new|null|object|operator|out|override|params|private|protected|public|readonly|ref|return|sealed|short|static|string|struct|switch|this|throw|true|try|typeof|uint|ulong|using|var|virtual|void|while)\b/g,
  go: /\b(break|case|chan|const|continue|default|defer|else|fallthrough|false|for|func|go|goto|if|import|interface|map|nil|package|range|return|select|struct|switch|true|type|var)\b/g,
  rust: /\b(as|async|await|break|const|continue|crate|dyn|else|enum|extern|false|fn|for|if|impl|in|let|loop|match|mod|move|mut|pub|ref|return|Self|self|static|struct|super|trait|true|type|unsafe|use|where|while)\b/g,
  php: /\b(abstract|and|array|as|break|callable|case|catch|class|clone|const|continue|declare|default|do|echo|else|elseif|empty|enddeclare|endif|eval|exit|extends|false|final|finally|fn|for|foreach|function|global|if|implements|include|instanceof|interface|isset|list|match|namespace|new|null|or|print|private|protected|public|require|return|static|switch|throw|trait|true|try|unset|use|var|while|xor|yield)\b/g,
  ruby: /\b(alias|and|BEGIN|begin|break|case|class|def|defined\?|do|else|elsif|END|end|ensure|false|for|if|in|module|next|nil|not|or|redo|rescue|retry|return|self|super|then|true|undef|unless|until|when|while|yield)\b/g,
  bash: /\b(case|do|done|elif|else|esac|export|fi|for|function|if|in|local|readonly|return|select|then|until|while|true|false|echo|exit|cd|set)\b/g,
  yaml: /\b(true|false|null|yes|no|on|off)\b/gi,
};

function tokenizeGenericInline(segment, kwRegex) {
  let out = '';
  let last = 0;
  const rx = /\b\d+(?:\.\d+)?\b/g;
  const tokens = [];
  if (kwRegex) {
    const k = new RegExp(kwRegex.source, kwRegex.flags.includes('g') ? kwRegex.flags : kwRegex.flags + 'g');
    let m;
    while ((m = k.exec(segment)) !== null) {
      tokens.push({ start: m.index, end: m.index + m[0].length, cls: 'np-tok-kw', text: m[0] });
    }
  }
  let nm;
  while ((nm = rx.exec(segment)) !== null) {
    tokens.push({ start: nm.index, end: nm.index + nm[0].length, cls: 'np-tok-num', text: nm[0] });
  }
  tokens.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  for (const tok of tokens) {
    if (tok.start < last) continue;
    if (tok.start > last) out += escapeHtmlText(segment.slice(last, tok.start));
    out += `<span class="${tok.cls}">${escapeHtmlText(tok.text)}</span>`;
    last = tok.end;
  }
  if (last < segment.length) out += escapeHtmlText(segment.slice(last));
  return out;
}

export function highlightCodeToHtml(code = '', langId = 'plaintext') {
  const src = String(code ?? '');
  if (!src) return '';
  if (langId === 'plaintext' || langId === 'csv') {
    return escapeHtmlText(src);
  }

  if (langId === 'json') {
    const rx = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = rx.exec(src)) !== null) {
      if (m.index > last) out += escapeHtmlText(src.slice(last, m.index));
      if (m[1]) {
        const cls = m[2] ? 'np-tok-key' : 'np-tok-str';
        out += `<span class="${cls}">${escapeHtmlText(m[1])}</span>${escapeHtmlText(m[2] || '')}`;
      } else if (m[3]) {
        out += `<span class="np-tok-kw">${escapeHtmlText(m[3])}</span>`;
      } else {
        out += `<span class="np-tok-num">${escapeHtmlText(m[0])}</span>`;
      }
      last = rx.lastIndex;
    }
    if (last < src.length) out += escapeHtmlText(src.slice(last));
    return out;
  }

  if (langId === 'html' || langId === 'xml') {
    const rx = /<!--[\s\S]*?-->|<\/?[a-zA-Z0-9:_-]+(?:\s+[^<>]*)?>/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = rx.exec(src)) !== null) {
      if (m.index > last) out += escapeHtmlText(src.slice(last, m.index));
      const chunk = m[0];
      if (chunk.startsWith('<!--')) {
        out += `<span class="np-tok-cmt">${escapeHtmlText(chunk)}</span>`;
      } else {
        const inner = chunk.replace(/([a-zA-Z0-9:_-]+)(=)("[^"]*"|'[^']*')/g, (_all, attr, eq, val) => {
          return `__NP_ATTR_S__${attr}__NP_ATTR_E__${eq}__NP_VAL_S__${val}__NP_VAL_E__`;
        });
        let escaped = escapeHtmlText(inner)
          .replace(/__NP_ATTR_S__/g, '<span class="np-tok-key">')
          .replace(/__NP_ATTR_E__/g, '</span>')
          .replace(/__NP_VAL_S__/g, '<span class="np-tok-str">')
          .replace(/__NP_VAL_E__/g, '</span>');
        escaped = escaped.replace(/^(&lt;\/?)([a-zA-Z0-9:_-]+)/, '$1<span class="np-tok-tag">$2</span>');
        out += escaped;
      }
      last = rx.lastIndex;
    }
    if (last < src.length) out += escapeHtmlText(src.slice(last));
    return out;
  }

  if (langId === 'markdown') {
    return src.split('\n').map((line) => {
      if (/^\s*#{1,6}\s/.test(line)) return `<span class="np-tok-tag">${escapeHtmlText(line)}</span>`;
      if (/^\s*(?:```|~~~)/.test(line)) return `<span class="np-tok-kw">${escapeHtmlText(line)}</span>`;
      if (/^\s*(?:[-*+]\s|\d+\.\s|>)/.test(line)) {
        return escapeHtmlText(line).replace(/^(\s*(?:[-*+]|\d+\.|&gt;))/, '<span class="np-tok-kw">$1</span>');
      }
      return escapeHtmlText(line)
        .replace(/(`[^`]+`)/g, '<span class="np-tok-str">$1</span>')
        .replace(/(\*\*[^*]+\*\*)/g, '<span class="np-tok-key">$1</span>');
    }).join('\n');
  }

  if (langId === 'css') {
    const rx = /\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#[0-9a-fA-F]{3,8}\b|[a-zA-Z-]+(?=\s*:)|\b\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%|ms|s|deg)?\b/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = rx.exec(src)) !== null) {
      if (m.index > last) out += escapeHtmlText(src.slice(last, m.index));
      const tok = m[0];
      let cls = 'np-tok-key';
      if (tok.startsWith('/*')) cls = 'np-tok-cmt';
      else if (tok.startsWith('"') || tok.startsWith('\'')) cls = 'np-tok-str';
      else if (/^#|\d/.test(tok)) cls = 'np-tok-num';
      out += `<span class="${cls}">${escapeHtmlText(tok)}</span>`;
      last = rx.lastIndex;
    }
    if (last < src.length) out += escapeHtmlText(src.slice(last));
    return out;
  }

  // Unified comment + string/template + keyword/number pass for C-family, JS/TS, Python, SQL, YAML, Bash, Ruby, PHP
  const hasHashComment = langId === 'python' || langId === 'bash' || langId === 'yaml' || langId === 'ruby' || langId === 'php';
  const hasDashComment = langId === 'sql';
  const parts = [
    '/\\*[\\s\\S]*?\\*/',
    '//[^\\n]*',
  ];
  if (hasHashComment) parts.push('#[^\\n]*');
  if (hasDashComment) parts.push('--[^\\n]*');
  parts.push('`(?:\\\\.|[^`\\\\])*`', '"(?:\\\\.|[^"\\\\])*"', "'(?:\\\\.|[^'\\\\])*'");

  const masterRx = new RegExp(parts.join('|'), 'g');
  const kwRegex = LANG_KEYWORDS[langId] || null;
  let out = '';
  let last = 0;
  let m;
  while ((m = masterRx.exec(src)) !== null) {
    if (m.index > last) {
      out += tokenizeGenericInline(src.slice(last, m.index), kwRegex);
    }
    const tok = m[0];
    const isComment = tok.startsWith('//') || tok.startsWith('/*') || tok.startsWith('#') || tok.startsWith('--');
    const cls = isComment ? 'np-tok-cmt' : 'np-tok-str';
    out += `<span class="${cls}">${escapeHtmlText(tok)}</span>`;
    last = masterRx.lastIndex;
  }
  if (last < src.length) {
    out += tokenizeGenericInline(src.slice(last), kwRegex);
  }
  return out;
}

export function findMatchesInText(text = '', query = '', opts = {}) {
  const src = String(text ?? '');
  const q = String(query ?? '');
  if (!q) return { ok: true, matches: [], count: 0, error: '' };
  const caseSensitive = Boolean(opts.caseSensitive);
  const wholeWord = Boolean(opts.wholeWord);
  const useRegex = Boolean(opts.useRegex);

  let pattern = useRegex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (wholeWord) pattern = `\\b(?:${pattern})\\b`;
  const flags = caseSensitive ? 'g' : 'gi';
  try {
    const rx = new RegExp(pattern, flags);
    const matches = [];
    let m;
    let guard = 0;
    while ((m = rx.exec(src)) !== null && guard < 2000) {
      guard++;
      matches.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
      if (m[0].length === 0) rx.lastIndex++;
    }
    return { ok: true, matches, count: matches.length, error: '' };
  } catch (err) {
    return { ok: false, matches: [], count: 0, error: err?.message || 'Invalid search regex' };
  }
}

export function replaceInText(text = '', query = '', replacement = '', opts = {}) {
  const found = findMatchesInText(text, query, opts);
  if (!found.ok) return { ok: false, output: text, replaceCount: 0, error: found.error };
  if (!found.count) return { ok: true, output: text, replaceCount: 0, error: '' };

  const src = String(text ?? '');
  const rep = String(replacement ?? '');
  if (opts.replaceAll) {
    const caseSensitive = Boolean(opts.caseSensitive);
    const wholeWord = Boolean(opts.wholeWord);
    const useRegex = Boolean(opts.useRegex);
    let pattern = useRegex ? String(query) : String(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (wholeWord) pattern = `\\b(?:${pattern})\\b`;
    const rx = new RegExp(pattern, caseSensitive ? 'g' : 'gi');
    const output = opts.useRegex ? src.replace(rx, rep) : src.replace(rx, () => rep);
    return { ok: true, output, replaceCount: found.count, error: '' };
  }

  const cursor = Math.max(0, Number(opts.cursorIndex) || 0);
  const target = found.matches.find((m) => m.start >= cursor) || found.matches[0];
  const output = src.slice(0, target.start) + rep + src.slice(target.end);
  return { ok: true, output, replaceCount: 1, nextCursor: target.start + rep.length, error: '' };
}

export function toggleLineComments(text = '', selStart = 0, selEnd = 0, langId = 'javascript') {
  const src = String(text ?? '');
  const meta = getLanguageMeta(langId);
  const prefix = meta.comment === '<!--' ? '<!-- ' : meta.comment === '/*' ? '/* ' : `${meta.comment} `;
  const suffix = meta.comment === '<!--' ? ' -->' : meta.comment === '/*' ? ' */' : '';

  const startLineIdx = src.slice(0, selStart).split('\n').length - 1;
  const endLineIdx = src.slice(0, Math.max(selStart, selEnd)).split('\n').length - 1;
  const lines = src.split('\n');

  const slice = lines.slice(startLineIdx, endLineIdx + 1);
  const nonEmpty = slice.filter((l) => l.trim().length > 0);
  const allCommented = nonEmpty.length > 0 && nonEmpty.every((l) => {
    const trimmed = l.trim();
    if (suffix) return trimmed.startsWith(prefix.trim()) && trimmed.endsWith(suffix.trim());
    return trimmed.startsWith(meta.comment);
  });

  for (let i = startLineIdx; i <= endLineIdx; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (allCommented) {
      if (suffix) {
        lines[i] = line.replace(new RegExp(`^(\\s*)${prefix.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s?`), '$1')
          .replace(new RegExp(`\\s?${suffix.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`), '');
      } else {
        const escCmt = meta.comment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        lines[i] = line.replace(new RegExp(`^(\\s*)${escCmt}\\s?`), '$1');
      }
    } else {
      const m = line.match(/^(\s*)(.*)$/);
      lines[i] = `${m[1]}${prefix}${m[2]}${suffix}`;
    }
  }

  return lines.join('\n');
}

export function extractFoldableBlocks(code = '', langId = 'javascript') {
  const lines = String(code ?? '').split('\n');
  const blocks = [];

  if (langId === 'markdown') {
    lines.forEach((line, idx) => {
      const m = line.match(/^(#{1,4})\s+(.+)$/);
      if (m) blocks.push({ startLine: idx + 1, endLine: lines.length, label: `${m[1]} ${m[2].trim()}`, depth: m[1].length });
    });
    return blocks;
  }

  if (langId === 'python') {
    lines.forEach((line, idx) => {
      const m = line.match(/^(\s*)(def|class|async\s+def)\s+([a-zA-Z_][\w]*)/);
      if (m) {
        blocks.push({ startLine: idx + 1, endLine: idx + 1, label: `${m[2]} ${m[3]}`, depth: Math.floor(m[1].length / 2) + 1 });
      }
    });
    return blocks;
  }

  const stack = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const openCount = (line.match(/\{/g) || []).length;
    const closeCount = (line.match(/\}/g) || []).length;
    if (openCount > closeCount) {
      const cleanLabel = line.replace(/\{.*$/, '').trim() || `Block at line ${i + 1}`;
      stack.push({ startLine: i + 1, label: cleanLabel.slice(0, 48), depth: stack.length + 1 });
    } else if (closeCount > openCount && stack.length) {
      const popped = stack.pop();
      if (i + 1 > popped.startLine) {
        blocks.push({ startLine: popped.startLine, endLine: i + 1, label: popped.label, depth: popped.depth });
      }
    }
  }
  blocks.sort((a, b) => a.startLine - b.startLine);
  return blocks;
}

export function applyTextLineTransform(text = '', action = '') {
  const src = String(text ?? '');
  const lines = src.split('\n');
  switch (action) {
    case 'upper': return src.toUpperCase();
    case 'lower': return src.toLowerCase();
    case 'sort-asc': return [...lines].sort((a, b) => a.localeCompare(b)).join('\n');
    case 'sort-desc': return [...lines].sort((a, b) => b.localeCompare(a)).join('\n');
    case 'dedupe': return Array.from(new Set(lines)).join('\n');
    case 'drop-empty': return lines.filter((l) => l.trim().length > 0).join('\n');
    case 'trim-lines': return lines.map((l) => l.trim()).join('\n');
    case 'number-lines': return lines.map((l, idx) => `${String(idx + 1).padStart(3, ' ')}: ${l}`).join('\n');
    default: return src;
  }
}

export function sanitizePreviewMarkdownHtml(rawHtml = '') {
  return String(rawHtml ?? '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<(?:iframe|object|embed|form)\b[^>]*>[\s\S]*?<\/(?:iframe|object|embed|form)>/gi, '')
    .replace(/<(?:iframe|object|embed|base)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(['"])\s*(?:javascript|vbscript|data:text\/html):[^'"]*\2/gi, '$1="#"');
}

// ---------------------------------------------------------------------------
// Private Locker Crypto (Web Crypto PBKDF2-SHA256 + AES-256-GCM)
// ---------------------------------------------------------------------------
function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(str) {
  const bin = atob(str);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function deriveAesKey(pin, saltBytes) {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(String(pin)),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptLockerPayload(pin, plaintext) {
  const cleanPin = String(pin ?? '').trim();
  if (cleanPin.length < 4) throw new Error('PIN must be at least 4 characters.');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(cleanPin, salt);
  const cipherBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(String(plaintext ?? ''))
  );
  return JSON.stringify({
    v: 1,
    alg: 'AES-256-GCM',
    salt: toBase64(salt),
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(cipherBuf)),
  });
}

export async function decryptLockerPayload(pin, envelopeJson) {
  const cleanPin = String(pin ?? '').trim();
  if (!cleanPin) throw new Error('Enter your Locker PIN.');
  const env = typeof envelopeJson === 'string' ? JSON.parse(envelopeJson) : envelopeJson;
  if (!env || !env.salt || !env.iv || !env.ct) throw new Error('Corrupted locker vault payload.');
  const key = await deriveAesKey(cleanPin, fromBase64(env.salt));
  try {
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(env.iv) },
      key,
      fromBase64(env.ct)
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error('Incorrect PIN or damaged locker vault.');
  }
}
