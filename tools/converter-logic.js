// Pure, unit-testable conversion engines for File Format Converter.
// Runs identically in browser ES modules and Node.js automated tests.
import { neutralizeCsvCell, sanitizeHtmlFragment } from '../ops-utils.js';

// ============================================================================
// 1. RFC-4180 CSV <-> JSON CONVERSION
// ============================================================================
export function parseCsv(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (src[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else if (ch === '\n') {
      row.push(field); rows.push(row); row = []; field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export function csvToJsonObjects(csvText) {
  const rows = parseCsv(csvText);
  if (rows.length === 0) throw new Error('CSV file is empty.');
  const headers = rows[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
  const records = [];
  for (let i = 1; i < rows.length; i++) {
    const obj = {};
    for (let c = 0; c < headers.length; c++) obj[headers[c]] = rows[i][c] ?? '';
    records.push(obj);
  }
  return records;
}

function escapeCsvCell(val) {
  const raw = val === null || val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val);
  const s = neutralizeCsvCell(raw);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function jsonToCsvText(jsonInput) {
  const data = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput;
  const arr = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : null;
  if (!arr || arr.length === 0) throw new Error('JSON must be a non-empty array or object.');

  const keySet = new Set();
  for (const item of arr) {
    if (item && typeof item === 'object' && !Array.isArray(item)) Object.keys(item).forEach((k) => keySet.add(k));
    else keySet.add('value');
  }
  const headers = Array.from(keySet);
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const item of arr) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      lines.push(headers.map((k) => escapeCsvCell(item[k])).join(','));
    } else {
      lines.push(escapeCsvCell(item));
    }
  }
  return lines.join('\r\n');
}

// ============================================================================
// 2. PURE-JS XML <-> JSON CONVERTER
// ============================================================================
function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

function encodeXmlEntities(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function xmlToJson(xmlStr) {
  const cleaned = String(xmlStr || '')
    .replace(/^\uFEFF/, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .trim();
  if (!cleaned) throw new Error('XML document is empty.');

  let pos = 0;
  function skipWs() {
    while (pos < cleaned.length && /\s/.test(cleaned[pos])) pos++;
  }

  function parseElement() {
    skipWs();
    if (cleaned[pos] !== '<') throw new Error('Invalid XML: expected "<".');
    pos++; // skip <
    const tagStart = pos;
    while (pos < cleaned.length && !/[\s/>]/.test(cleaned[pos])) pos++;
    const tag = cleaned.slice(tagStart, pos);
    if (!tag) throw new Error('Invalid XML: empty tag name.');

    const attrs = {};
    while (pos < cleaned.length) {
      skipWs();
      if (cleaned[pos] === '/' && cleaned[pos + 1] === '>') {
        pos += 2;
        return { tag, value: Object.keys(attrs).length ? { '@attributes': attrs } : '' };
      }
      if (cleaned[pos] === '>') { pos++; break; }
      const aStart = pos;
      while (pos < cleaned.length && !/[\s=/>]/.test(cleaned[pos])) pos++;
      const aName = cleaned.slice(aStart, pos);
      skipWs();
      if (cleaned[pos] === '=') {
        pos++; skipWs();
        const quote = cleaned[pos];
        if (quote === '"' || quote === "'") {
          pos++;
          const vStart = pos;
          while (pos < cleaned.length && cleaned[pos] !== quote) pos++;
          attrs[aName] = decodeXmlEntities(cleaned.slice(vStart, pos));
          pos++;
        }
      }
    }

    const children = {};
    let textBuf = '';
    while (pos < cleaned.length) {
      if (cleaned.startsWith('<![CDATA[', pos)) {
        const endC = cleaned.indexOf(']]>', pos + 9);
        if (endC < 0) throw new Error('Unterminated CDATA section.');
        textBuf += cleaned.slice(pos + 9, endC);
        pos = endC + 3;
      } else if (cleaned[pos] === '<' && cleaned[pos + 1] === '/') {
        const closeEnd = cleaned.indexOf('>', pos);
        if (closeEnd < 0) throw new Error(`Unterminated closing tag for <${tag}>.`);
        pos = closeEnd + 1;
        break;
      } else if (cleaned[pos] === '<') {
        const child = parseElement();
        if (child.tag in children) {
          if (!Array.isArray(children[child.tag])) children[child.tag] = [children[child.tag]];
          children[child.tag].push(child.value);
        } else {
          children[child.tag] = child.value;
        }
      } else {
        const nextLt = cleaned.indexOf('<', pos);
        if (nextLt < 0) { textBuf += decodeXmlEntities(cleaned.slice(pos)); pos = cleaned.length; }
        else { textBuf += decodeXmlEntities(cleaned.slice(pos, nextLt)); pos = nextLt; }
      }
    }

    const trimmedText = textBuf.trim();
    const hasAttrs = Object.keys(attrs).length > 0;
    const hasChildren = Object.keys(children).length > 0;
    if (!hasAttrs && !hasChildren) return { tag, value: trimmedText };
    const out = {};
    if (hasAttrs) out['@attributes'] = attrs;
    Object.assign(out, children);
    if (trimmedText) out['#text'] = trimmedText;
    return { tag, value: out };
  }

  const root = parseElement();
  return { [root.tag]: root.value };
}

export function jsonToXml(jsonInput, rootName = 'root') {
  const data = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput;
  const safeTag = (k) => String(k || 'item').replace(/[^a-zA-Z0-9_.-]/g, '_').replace(/^[^a-zA-Z_]/, '_$&');

  function nodeToXml(key, val, indent = '') {
    const tag = safeTag(key);
    if (val === null || val === undefined) return `${indent}<${tag} />`;
    if (Array.isArray(val)) return val.map((item) => nodeToXml(tag, item, indent)).join('\n');
    if (typeof val !== 'object') return `${indent}<${tag}>${encodeXmlEntities(val)}</${tag}>`;

    const attrsObj = val['@attributes'] && typeof val['@attributes'] === 'object' ? val['@attributes'] : null;
    const attrStr = attrsObj
      ? ' ' + Object.entries(attrsObj).map(([ak, av]) => `${safeTag(ak)}="${encodeXmlEntities(av)}"`).join(' ')
      : '';
    const entries = Object.entries(val).filter(([k]) => k !== '@attributes' && k !== '#text');
    const textVal = val['#text'] !== undefined ? encodeXmlEntities(val['#text']) : '';

    if (!entries.length && !textVal) return `${indent}<${tag}${attrStr} />`;
    if (!entries.length) return `${indent}<${tag}${attrStr}>${textVal}</${tag}>`;
    const inner = entries.map(([ck, cv]) => nodeToXml(ck, cv, indent + '  ')).join('\n');
    return `${indent}<${tag}${attrStr}>\n${textVal ? `${indent}  ${textVal}\n` : ''}${inner}\n${indent}</${tag}>`;
  }

  if (data && typeof data === 'object' && !Array.isArray(data) && Object.keys(data).length === 1) {
    const [k, v] = Object.entries(data)[0];
    return `<?xml version="1.0" encoding="UTF-8"?>\n${nodeToXml(k, v)}`;
  }
  const wrapped = Array.isArray(data) ? { item: data } : data;
  return `<?xml version="1.0" encoding="UTF-8"?>\n${nodeToXml(rootName, wrapped)}`;
}

// ============================================================================
// 3. PURE-JS RTF -> PLAIN TEXT / HTML DECODER
// ============================================================================
export function rtfToPlainText(rtfStr) {
  const src = String(rtfStr || '');
  if (!src.trim().startsWith('{\\rtf')) {
    throw new Error('Input does not appear to be a valid RTF file (missing {\\rtf header).');
  }
  const skipGroups = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'footer', 'headerl', 'headerr', 'footerl', 'footerr', 'listtable', 'listoverridetable', 'generator', 'xmlnstbl']);
  const stack = [];
  let skipDepth = 0;
  let out = '';
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (ch === '{') {
      const isDest = src.slice(i + 1, i + 3) === '\\*';
      const head = src.slice(i + 1, i + 30).match(/^(?:\\\*\\|\\)([a-z]+)/i);
      const shouldSkip = skipDepth > 0 || isDest || (head && skipGroups.has(head[1].toLowerCase()));
      stack.push(shouldSkip);
      if (shouldSkip) skipDepth++;
      i++;
    } else if (ch === '}') {
      const wasSkip = stack.pop();
      if (wasSkip && skipDepth > 0) skipDepth--;
      i++;
    } else if (ch === '\\') {
      const next = src[i + 1];
      if (next === '\\' || next === '{' || next === '}') {
        if (!skipDepth) out += next;
        i += 2;
      } else if (next === '\'') {
        const hex = src.slice(i + 2, i + 4);
        if (!skipDepth && /^[0-9a-fA-F]{2}$/.test(hex)) out += String.fromCharCode(parseInt(hex, 16));
        i += 4;
      } else if (next === '~') {
        if (!skipDepth) out += ' ';
        i += 2;
      } else if (next === '\n' || next === '\r') {
        if (!skipDepth) out += '\n';
        i += 2;
      } else {
        const m = src.slice(i + 1).match(/^([a-zA-Z]+)(-?\d+)?[ ]?/);
        if (m) {
          const word = m[1].toLowerCase();
          const arg = m[2] !== undefined ? Number(m[2]) : null;
          if (!skipDepth) {
            if (word === 'par' || word === 'line') out += '\n';
            else if (word === 'tab') out += '\t';
            else if (word === 'emdash') out += '—';
            else if (word === 'endash') out += '–';
            else if (word === 'lquote' || word === 'rquote') out += "'";
            else if (word === 'ldblquote' || word === 'rdblquote') out += '"';
            else if (word === 'u' && arg !== null) {
              const code = arg < 0 ? arg + 65536 : arg;
              out += String.fromCharCode(code);
              i += 1 + m[0].length;
              // Skip replacement fallback char after \uN
              if (src[i] === '?') i++;
              continue;
            }
          }
          i += 1 + m[0].length;
        } else {
          i += 2;
        }
      }
    } else if (ch === '\r' || ch === '\n') {
      i++;
    } else {
      if (!skipDepth) out += ch;
      i++;
    }
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

export function rtfToHtml(rtfStr, title = 'Converted RTF') {
  const plain = rtfToPlainText(rtfStr);
  const paras = plain
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</p>`)
    .join('\n');
  return buildStandaloneHtmlDocument(paras, title);
}

// ============================================================================
// 4. SPREADSHEET CSV <-> XLSX (SheetJS)
// ============================================================================
export function csvToXlsxBytes(XLSX, csvText, sheetName = 'Sheet1') {
  const rows = parseCsv(csvText);
  if (!rows.length) throw new Error('CSV file has no rows to convert.');
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31) || 'Sheet1');
  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
}

export function xlsxToCsvText(XLSX, arrayBuffer) {
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  if (!wb.SheetNames || !wb.SheetNames.length) throw new Error('Workbook contains no sheets.');
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

// ============================================================================
// 5. TEXT / MARKDOWN / HTML / DOCX-HTML -> PAGINATED PDF (@cantoo/pdf-lib)
// ============================================================================
function decodeBasicHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function stripHtmlToBlocks(html) {
  const blocks = [];
  const tablePlaceholders = [];

  // Extract <table>...</table> blocks first so cell/row structure is preserved
  const withoutTables = String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<table\b[\s\S]*?<\/table>/gi, (tblHtml) => {
      const rows = [];
      const trMatches = tblHtml.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
      for (const tr of trMatches) {
        const cells = [];
        const cellMatches = tr.match(/<t[hd]\b[\s\S]*?<\/t[hd]>/gi) || [];
        for (const cell of cellMatches) {
          const txt = decodeBasicHtmlEntities(cell.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
          cells.push(txt);
        }
        if (cells.length) rows.push(cells);
      }
      const idx = tablePlaceholders.length;
      tablePlaceholders.push(rows);
      return `\n__TABLE_BLOCK_${idx}__\n`;
    });

  const normalized = decodeBasicHtmlEntities(
    withoutTables
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|blockquote|pre)>/gi, '\n')
      .replace(/<(h[1-3])[^>]*>([\s\S]*?)<\/\1>/gi, (_, tag, inner) => `\n__HEADING_${tag.toUpperCase()}__${inner.replace(/<[^>]+>/g, '')}\n`)
      .replace(/<li[^>]*>/gi, '__LIST_ITEM__')
      .replace(/<[^>]+>/g, '')
  );

  for (const rawLine of normalized.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) { blocks.push({ type: 'spacer', text: '' }); continue; }
    const tm = line.match(/^__TABLE_BLOCK_(\d+)__$/);
    if (tm) {
      const rows = tablePlaceholders[Number(tm[1])] || [];
      if (rows.length) blocks.push({ type: 'table', rows });
      continue;
    }
    const hm = line.match(/^__HEADING_(H[1-3])__(.*)$/);
    if (hm) { blocks.push({ type: hm[1].toLowerCase(), text: hm[2].trim() }); continue; }
    if (line.startsWith('__LIST_ITEM__')) {
      blocks.push({ type: 'list', text: line.replace(/^__LIST_ITEM__/, '').trim() });
      continue;
    }
    blocks.push({ type: 'p', text: line });
  }
  return blocks;
}

function toWinAnsiSafe(text) {
  return String(text || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\t/g, '    ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

function wrapTextLines(font, text, fontSize, maxWidth) {
  const safe = toWinAnsiSafe(text);
  const words = safe.split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) { lines.push(chunk); chunk = ch; }
          else chunk += ch;
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

export async function structuredTextToPdfBytes(pdfLib, content, opts = {}) {
  const doc = await pdfLib.PDFDocument.create();
  if (opts.title) doc.setTitle(toWinAnsiSafe(opts.title));
  const bodyFont = await doc.embedFont(opts.monospace ? pdfLib.StandardFonts.Courier : pdfLib.StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(pdfLib.StandardFonts.HelveticaBold);

  const pageW = 595.28, pageH = 841.89, marginX = 48, marginTop = 52, marginBottom = 52;
  const maxWidth = pageW - marginX * 2;
  const textColor = pdfLib.rgb(0.06, 0.09, 0.16);
  const mutedColor = pdfLib.rgb(0.39, 0.45, 0.55);

  const blocks = opts.isHtml
    ? stripHtmlToBlocks(content)
    : String(content || '').split(/\r?\n/).map((line) => (line.trim() === '' ? { type: 'spacer', text: '' } : { type: 'p', text: line }));

  let page = doc.addPage([pageW, pageH]);
  let cursorY = pageH - marginTop;
  const ensureSpace = (needed) => { if (cursorY - needed < marginBottom) { page = doc.addPage([pageW, pageH]); cursorY = pageH - marginTop; } };

  for (const blk of blocks) {
    if (blk.type === 'spacer') { cursorY -= 8; continue; }
    if (blk.type === 'table' && Array.isArray(blk.rows) && blk.rows.length) {
      const cols = Math.min(8, Math.max(1, ...blk.rows.map((r) => r.length)));
      const colW = maxWidth / cols;
      const cellFontSize = 9.5;
      const cellLineH = 13;
      cursorY -= 4;
      blk.rows.forEach((row, rIdx) => {
        const wrappedCells = [];
        let maxLines = 1;
        for (let c = 0; c < cols; c++) {
          const f = rIdx === 0 ? boldFont : bodyFont;
          const lines = wrapTextLines(f, row[c] || '', cellFontSize, colW - 8);
          wrappedCells.push(lines);
          maxLines = Math.max(maxLines, lines.length);
        }
        const rowH = maxLines * cellLineH + 8;
        ensureSpace(rowH);
        for (let c = 0; c < cols; c++) {
          const cx = marginX + c * colW;
          if (rIdx === 0) {
            page.drawRectangle({ x: cx, y: cursorY - rowH, width: colW, height: rowH, color: pdfLib.rgb(0.94, 0.96, 0.98) });
          }
          page.drawRectangle({ x: cx, y: cursorY - rowH, width: colW, height: rowH, borderColor: pdfLib.rgb(0.8, 0.84, 0.9), borderWidth: 0.5 });
          const f = rIdx === 0 ? boldFont : bodyFont;
          wrappedCells[c].forEach((ln, lIdx) => {
            page.drawText(ln, { x: cx + 4, y: cursorY - 12 - lIdx * cellLineH, size: cellFontSize, font: f, color: textColor });
          });
        }
        cursorY -= rowH;
      });
      cursorY -= 8;
      continue;
    }

    const isH1 = blk.type === 'h1', isH2 = blk.type === 'h2', isH3 = blk.type === 'h3';
    const isList = blk.type === 'list';
    const font = isH1 || isH2 || isH3 ? boldFont : bodyFont;
    const size = isH1 ? 18 : isH2 ? 14.5 : isH3 ? 12.5 : opts.monospace ? 10 : 11;
    const lineHeight = size * 1.45;
    const indent = isList ? 16 : 0;
    if (isH1 || isH2) cursorY -= 6;
    const wrapped = wrapTextLines(font, blk.text, size, maxWidth - indent);
    wrapped.forEach((line, idx) => {
      ensureSpace(lineHeight);
      if (isList && idx === 0) {
        page.drawText('*', { x: marginX + 5, y: cursorY - size, size, font: boldFont, color: textColor });
      }
      page.drawText(line, { x: marginX + indent, y: cursorY - size, size, font, color: textColor });
      cursorY -= lineHeight;
    });
    if (isH1 || isH2 || isH3) cursorY -= 4;
  }

  const pages = doc.getPages();
  pages.forEach((p, idx) => {
    const footer = `Page ${idx + 1} of ${pages.length}`;
    p.drawText(footer, { x: pageW - marginX - bodyFont.widthOfTextAtSize(footer, 9), y: 24, size: 9, font: bodyFont, color: mutedColor });
  });

  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: pages.length };
}

// Validate video trim start/end strictly against actual video duration
export function validateVideoTrimRange(startInput, endInput, durationSec) {
  const dur = Number(durationSec);
  if (!Number.isFinite(dur) || dur <= 0) {
    return { ok: false, error: 'Video duration is unavailable or zero. Wait for metadata to load or try another video.' };
  }
  const start = startInput === '' || startInput == null ? 0 : Number(startInput);
  const hasEnd = endInput !== '' && endInput != null;
  const end = hasEnd ? Number(endInput) : dur;

  if (!Number.isFinite(start) || start < 0) {
    return { ok: false, error: 'Trim start must be 0 or greater.' };
  }
  if (start >= dur) {
    return { ok: false, error: `Trim start (${start.toFixed(1)}s) must be less than video duration (${dur.toFixed(1)}s).` };
  }
  if (!Number.isFinite(end) || end <= 0) {
    return { ok: false, error: 'Trim end must be a positive number.' };
  }
  if (end > dur + 0.05) {
    return { ok: false, error: `Trim end (${end.toFixed(1)}s) exceeds video duration (${dur.toFixed(1)}s).` };
  }
  if (end <= start) {
    return { ok: false, error: `Trim end (${end.toFixed(1)}s) must be greater than trim start (${start.toFixed(1)}s).` };
  }
  if (end - start < 0.2) {
    return { ok: false, error: 'Trim clip must be at least 0.2 seconds long.' };
  }
  return { ok: true, start, end: Math.min(dur, end), span: Math.min(dur, end) - start };
}

export function buildStandaloneHtmlDocument(bodyHtml, title = 'Converted Document') {
  const safeBody = sanitizeHtmlFragment(bodyHtml);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${String(title).replace(/[<>&"]/g, '')}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; line-height: 1.65; color: #0f172a; max-width: 780px; margin: 40px auto; padding: 0 20px; }
  h1, h2, h3 { letter-spacing: -0.02em; margin-top: 1.6em; }
  pre, code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #f1f5f9; border-radius: 5px; }
  code { padding: 2px 5px; font-size: 0.9em; }
  pre { padding: 14px; overflow-x: auto; }
  pre code { padding: 0; background: none; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
  th { background: #f8fafc; }
  blockquote { border-left: 3px solid #cbd5e1; margin: 16px 0; padding: 4px 14px; color: #475569; }
</style>
</head>
<body>
${safeBody}
</body>
</html>`;
}

// ============================================================================
// 6. IMAGE ENCODERS, DPI METADATA WRITERS & CHROMA-KEY BG REMOVAL
// ============================================================================
export function encodeRgbaToBmp(rgba, width, height, dpi = 72) {
  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowStride * height;
  const fileSize = 54 + pixelBytes;
  const buf = new ArrayBuffer(fileSize);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);
  const ppm = Math.round((Number(dpi) || 72) / 0.0254);

  view.setUint8(0, 0x42); view.setUint8(1, 0x4d);
  view.setUint32(2, fileSize, true); view.setUint32(10, 54, true);
  view.setUint32(14, 40, true); view.setInt32(18, width, true); view.setInt32(22, height, true);
  view.setUint16(26, 1, true); view.setUint16(28, 24, true); view.setUint32(30, 0, true);
  view.setUint32(34, pixelBytes, true); view.setInt32(38, ppm, true); view.setInt32(42, ppm, true);

  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 4;
    const dstRow = 54 + y * rowStride;
    for (let x = 0; x < width; x++) {
      const s = srcRow + x * 4, d = dstRow + x * 3;
      out[d] = rgba[s + 2]; out[d + 1] = rgba[s + 1]; out[d + 2] = rgba[s];
    }
  }
  return out;
}

// IEEE 802.3 CRC-32 for PNG chunk injection
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Inject or replace PNG pHYs chunk with exact target DPI (pixels per meter)
export function setPngDpi(pngBytes, dpi = 300) {
  const src = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes);
  if (src.length < 33 || src[0] !== 0x89 || src[1] !== 0x50 || src[2] !== 0x4e || src[3] !== 0x47) return src;
  const ppm = Math.round((Number(dpi) || 72) / 0.0254);

  const phys = new Uint8Array(21);
  const pv = new DataView(phys.buffer);
  pv.setUint32(0, 9, false); // chunk data length
  phys[4] = 0x70; phys[5] = 0x48; phys[6] = 0x59; phys[7] = 0x73; // 'pHYs'
  pv.setUint32(8, ppm, false);
  pv.setUint32(12, ppm, false);
  phys[16] = 1; // unit = meter
  pv.setUint32(17, crc32(phys.subarray(4, 17)), false);

  // Strip any existing pHYs chunk and insert new pHYs right after IHDR (byte 33)
  const chunks = [src.subarray(0, 8)];
  let offset = 8;
  let inserted = false;
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  while (offset + 12 <= src.length) {
    const len = dv.getUint32(offset, false);
    const type = String.fromCharCode(src[offset + 4], src[offset + 5], src[offset + 6], src[offset + 7]);
    const end = offset + 12 + len;
    if (end > src.length) break;
    if (type !== 'pHYs') chunks.push(src.subarray(offset, end));
    if (type === 'IHDR' && !inserted) { chunks.push(phys); inserted = true; }
    offset = end;
  }
  const total = chunks.reduce((a, c) => a + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

// Update or insert JPEG JFIF APP0 DPI density bytes
export function setJpegDpi(jpegBytes, dpi = 300) {
  const src = jpegBytes instanceof Uint8Array ? jpegBytes : new Uint8Array(jpegBytes);
  if (src.length < 20 || src[0] !== 0xff || src[1] !== 0xd8) return src;
  const d = Math.max(1, Math.min(65535, Math.round(Number(dpi) || 72)));
  // Check existing JFIF APP0 marker (FF E0 xx xx 'J' 'F' 'I' 'F' 00)
  if (src[2] === 0xff && src[3] === 0xe0 && src[6] === 0x4a && src[7] === 0x46 && src[8] === 0x49 && src[9] === 0x46) {
    const out = src.slice();
    out[13] = 1; // units = dots per inch
    out[14] = (d >> 8) & 0xff; out[15] = d & 0xff;
    out[16] = (d >> 8) & 0xff; out[17] = d & 0xff;
    return out;
  }
  // Insert fresh JFIF APP0 right after SOI
  const app0 = new Uint8Array([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, (d >> 8) & 0xff, d & 0xff, (d >> 8) & 0xff, d & 0xff, 0x00, 0x00]);
  const out = new Uint8Array(src.length + app0.length);
  out.set(src.subarray(0, 2), 0);
  out.set(app0, 2);
  out.set(src.subarray(2), 2 + app0.length);
  return out;
}

// Local solid-color background removal (chroma-key with smooth feathering)
export function applyChromaKeyTransparency(rgba, width, height, targetHex = '#ffffff', tolerance = 32) {
  const clean = String(targetHex || '#ffffff').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const tr = parseInt(full.slice(0, 2), 16);
  const tg = parseInt(full.slice(2, 4), 16);
  const tb = parseInt(full.slice(4, 6), 16);
  const tol = Math.max(1, Math.min(200, Number(tolerance) || 32));
  const feather = tol * 0.45;
  const out = new Uint8ClampedArray(rgba);
  const totalPixels = width * height;
  let cleared = 0;

  for (let i = 0; i < totalPixels * 4; i += 4) {
    const dr = out[i] - tr, dg = out[i + 1] - tg, db = out[i + 2] - tb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist <= tol) {
      out[i + 3] = 0;
      cleared++;
    } else if (dist < tol + feather) {
      const ratio = (dist - tol) / feather;
      out[i + 3] = Math.round(out[i + 3] * ratio);
    }
  }
  return { rgba: out, clearedPixels: cleared };
}

// ============================================================================
// 7. AUDIO DSP ENGINE (TRIM, GAIN, NORMALIZE, FADE IN/OUT, MONO/STEREO) + WAV/MP3
// ============================================================================
export function applyAudioDsp(channels, sampleRate, opts = {}) {
  if (!channels || !channels.length) throw new Error('No audio channels provided.');
  const totalSamples = channels[0].length;
  const sr = Number(sampleRate) || 44100;

  const startSample = Math.max(0, Math.min(totalSamples - 1, Math.floor((Number(opts.startSec) || 0) * sr)));
  const endSecVal = opts.endSec !== undefined && opts.endSec !== '' && Number(opts.endSec) > 0 ? Number(opts.endSec) : totalSamples / sr;
  const endSample = Math.max(startSample + 1, Math.min(totalSamples, Math.floor(endSecVal * sr)));

  // Step 1: Trim
  let work = channels.map((ch) => new Float32Array(ch.subarray(startSample, endSample)));

  // Step 2: Channel mode (original | mono | stereo)
  if (opts.channelMode === 'mono' && work.length > 1) {
    const mono = new Float32Array(work[0].length);
    for (let i = 0; i < mono.length; i++) {
      let sum = 0;
      for (let c = 0; c < work.length; c++) sum += work[c][i];
      mono[i] = sum / work.length;
    }
    work = [mono];
  } else if (opts.channelMode === 'stereo' && work.length === 1) {
    work = [work[0], new Float32Array(work[0])];
  }

  // Step 3: Peak Normalize or dB Gain
  let gainMul = Math.pow(10, (Number(opts.gainDb) || 0) / 20);
  if (opts.normalize) {
    let peak = 0;
    for (const ch of work) {
      for (let i = 0; i < ch.length; i++) {
        const a = Math.abs(ch[i]);
        if (a > peak) peak = a;
      }
    }
    if (peak > 0.0001) gainMul = (0.944 / peak) * gainMul; // -0.5 dBFS headroom
  }
  if (Math.abs(gainMul - 1) > 0.0001) {
    for (const ch of work) {
      for (let i = 0; i < ch.length; i++) ch[i] = Math.max(-1, Math.min(1, ch[i] * gainMul));
    }
  }

  // Step 4: Smooth Fade-In & Fade-Out
  const len = work[0].length;
  const fadeInSamples = Math.min(len, Math.max(0, Math.floor((Number(opts.fadeInSec) || 0) * sr)));
  const fadeOutSamples = Math.min(len, Math.max(0, Math.floor((Number(opts.fadeOutSec) || 0) * sr)));
  for (const ch of work) {
    for (let i = 0; i < fadeInSamples; i++) ch[i] *= i / fadeInSamples;
    for (let i = 0; i < fadeOutSamples; i++) ch[len - 1 - i] *= i / fadeOutSamples;
  }

  return { channels: work, sampleRate: sr, durationSec: len / sr };
}

export function encodePcmToWav(channels, sampleRate) {
  const numChannels = channels.length;
  const numSamples = channels[0].length;
  const blockAlign = numChannels * 2;
  const dataSize = numSamples * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };

  writeStr(0, 'RIFF'); view.setUint32(4, 36 + dataSize, true); writeStr(8, 'WAVE');
  writeStr(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); writeStr(36, 'data'); view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(buf);
}

export function floatToInt16Pcm(floatArr) {
  const out = new Int16Array(floatArr.length);
  for (let i = 0; i < floatArr.length; i++) {
    const s = Math.max(-1, Math.min(1, floatArr[i] || 0));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export function encodePcmToMp3(lamejs, channels, sampleRate, kbps = 192) {
  const numChannels = Math.min(2, Math.max(1, channels.length));
  const encoder = new lamejs.Mp3Encoder(numChannels, sampleRate, Number(kbps) || 192);
  const left = floatToInt16Pcm(channels[0]);
  const right = numChannels === 2 ? floatToInt16Pcm(channels[1]) : null;
  const blockSize = 1152;
  const chunks = [];
  for (let i = 0; i < left.length; i += blockSize) {
    const lSlice = left.subarray(i, i + blockSize);
    const mp3buf = right ? encoder.encodeBuffer(lSlice, right.subarray(i, i + blockSize)) : encoder.encodeBuffer(lSlice);
    if (mp3buf.length > 0) chunks.push(new Uint8Array(mp3buf));
  }
  const endBuf = encoder.flush();
  if (endBuf.length > 0) chunks.push(new Uint8Array(endBuf));
  const merged = new Uint8Array(chunks.reduce((acc, c) => acc + c.length, 0));
  let pos = 0;
  for (const c of chunks) { merged.set(c, pos); pos += c.length; }
  return merged;
}

// ============================================================================
// 8. PURE-JS POSIX USTAR .TAR ARCHIVE PARSER & BUILDER
// ============================================================================
export function createTarArchive(entries) {
  const enc = new TextEncoder();
  const blocks = [];
  for (const entry of entries) {
    const data = entry.data instanceof Uint8Array ? entry.data : enc.encode(String(entry.data || ''));
    const header = new Uint8Array(512);
    const nameBytes = enc.encode(String(entry.name || 'file.bin')).subarray(0, 99);
    header.set(nameBytes, 0);
    header.set(enc.encode('0000644\0'), 100);
    header.set(enc.encode('0000000\0'), 108);
    header.set(enc.encode('0000000\0'), 116);
    header.set(enc.encode(data.length.toString(8).padStart(11, '0') + '\0'), 124);
    header.set(enc.encode(Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0'), 136);
    header.fill(0x20, 148, 156); // checksum placeholder spaces
    header[156] = 0x30; // regular file '0'
    header.set(enc.encode('ustar\0'), 257);
    header.set(enc.encode('00'), 263);

    let sum = 0;
    for (let i = 0; i < 512; i++) sum += header[i];
    header.set(enc.encode(sum.toString(8).padStart(6, '0') + '\0 '), 148);
    blocks.push(header);

    const paddedLen = Math.ceil(data.length / 512) * 512;
    const dataBlock = new Uint8Array(paddedLen);
    dataBlock.set(data, 0);
    blocks.push(dataBlock);
  }
  blocks.push(new Uint8Array(1024)); // End-of-archive two 512-byte zero blocks
  const out = new Uint8Array(blocks.reduce((a, b) => a + b.length, 0));
  let offset = 0;
  for (const b of blocks) { out.set(b, offset); offset += b.length; }
  return out;
}

export function parseTarArchive(uint8Array) {
  const src = uint8Array instanceof Uint8Array ? uint8Array : new Uint8Array(uint8Array);
  const dec = new TextDecoder();
  const files = [];
  let offset = 0;
  while (offset + 512 <= src.length) {
    const header = src.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const rawName = dec.decode(header.subarray(0, 100)).replace(/\0.*$/, '').trim();
    const prefix = dec.decode(header.subarray(345, 500)).replace(/\0.*$/, '').trim();
    const fullName = prefix ? `${prefix}/${rawName}` : rawName;
    const sizeOct = dec.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim();
    const size = parseInt(sizeOct || '0', 8) || 0;
    const typeFlag = String.fromCharCode(header[156]);
    offset += 512;
    if ((typeFlag === '0' || typeFlag === '\0' || typeFlag === '') && fullName) {
      files.push({ name: fullName, size, data: src.slice(offset, offset + size) });
    }
    offset += Math.ceil(size / 512) * 512;
  }
  return files;
}

// ============================================================================
// 9. EPUB READER / EXTRACTOR (META-INF/container.xml -> OPF -> SPINE CHAPTERS)
// ============================================================================
export async function extractEpubChaptersFromZip(zip) {
  const containerFile = zip.files['META-INF/container.xml'];
  let opfPath = '';
  if (containerFile) {
    const xml = await containerFile.async('string');
    const m = xml.match(/full-path=["']([^"']+)["']/i);
    if (m) opfPath = m[1];
  }
  if (!opfPath) {
    opfPath = Object.keys(zip.files).find((k) => k.toLowerCase().endsWith('.opf')) || '';
  }
  if (!opfPath || !zip.files[opfPath]) throw new Error('Invalid EPUB: missing OPF package manifest.');

  const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const opfXml = await zip.files[opfPath].async('string');
  const titleMatch = opfXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
  const title = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : 'EPUB Book';

  const manifest = new Map();
  for (const m of opfXml.matchAll(/<item\b([^>]+)\/?>/gi)) {
    const attrs = m[1];
    const id = attrs.match(/\bid=["']([^"']+)["']/i)?.[1];
    const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (id && href) manifest.set(id, decodeURIComponent(href));
  }

  const spineIds = [];
  for (const m of opfXml.matchAll(/<itemref\b([^>]+)\/?>/gi)) {
    const idref = m[1].match(/\bidref=["']([^"']+)["']/i)?.[1];
    if (idref) spineIds.push(idref);
  }

  const chapterPaths = spineIds
    .map((id) => manifest.get(id))
    .filter(Boolean)
    .map((href) => (baseDir + href).replace(/^\//, ''));

  const chapters = [];
  for (let i = 0; i < chapterPaths.length; i++) {
    const f = zip.files[chapterPaths[i]];
    if (!f) continue;
    const rawHtml = await f.async('string');
    const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const bodyHtml = bodyMatch ? bodyMatch[1] : rawHtml;
    const text = bodyHtml
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (text) chapters.push({ index: i + 1, path: chapterPaths[i], html: bodyHtml, text: decodeXmlEntities(text) });
  }
  if (!chapters.length) throw new Error('No readable chapters found inside this EPUB (may be DRM-protected).');
  return { title, chapters };
}

// ============================================================================
// 10. CONVERSION MATRIX
// ============================================================================
export const CONVERSION_MATRIX = {
  image: {
    exts: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'svg', 'tif', 'tiff', 'avif', 'heic', 'heif'],
    targets: [
      { value: 'png', label: 'PNG (Lossless)' },
      { value: 'jpg', label: 'JPG (Compressed)' },
      { value: 'webp', label: 'WebP (Modern)' },
      { value: 'bmp', label: 'BMP (24-bit Bitmap)' },
    ],
  },
  document: {
    csv: ['xlsx', 'json', 'pdf'],
    xlsx: ['csv', 'json', 'pdf'],
    xls: ['csv', 'json', 'pdf'],
    json: ['csv', 'xml', 'txt'],
    xml: ['json', 'txt'],
    rtf: ['txt', 'html', 'pdf'],
    md: ['html', 'pdf'],
    markdown: ['html', 'pdf'],
    txt: ['pdf', 'html'],
    html: ['pdf', 'txt'],
    htm: ['pdf', 'txt'],
    docx: ['pdf', 'html', 'txt'],
    pdf: ['png', 'jpg', 'webp', 'txt'],
  },
  audio: {
    exts: ['mp3', 'wav', 'ogg', 'm4a', 'webm', 'flac', 'aac'],
    targets: ['wav', 'mp3', 'ogg'],
  },
  video: {
    exts: ['mp4', 'webm', 'mov', 'ogv', 'm4v'],
    targets: ['thumb_png', 'thumb_jpg', 'gif', 'audio_wav', 'audio_mp3', 'webm', 'mp4'],
  },
};

export function getDocumentTargetsForExt(ext) {
  return CONVERSION_MATRIX.document[String(ext || '').toLowerCase()] || [];
}
