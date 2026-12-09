// Pure, unit-testable conversion engines for File Format Converter.
// Runs identically in browser ES modules and Node.js automated tests.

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
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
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
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export function csvToJsonObjects(csvText) {
  const rows = parseCsv(csvText);
  if (rows.length === 0) throw new Error('CSV file is empty.');
  const headers = rows[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
  const records = [];
  for (let i = 1; i < rows.length; i++) {
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rows[i][c] ?? '';
    }
    records.push(obj);
  }
  return records;
}

function escapeCsvCell(val) {
  const s =
    val === null || val === undefined
      ? ''
      : typeof val === 'object'
        ? JSON.stringify(val)
        : String(val);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function jsonToCsvText(jsonInput) {
  const data = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput;
  const arr = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : null;
  if (!arr || arr.length === 0) throw new Error('JSON must be a non-empty array or object.');

  const keySet = new Set();
  for (const item of arr) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      Object.keys(item).forEach((k) => keySet.add(k));
    } else {
      keySet.add('value');
    }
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
// 2. SPREADSHEET CSV <-> XLSX (SheetJS)
// ============================================================================
export function csvToXlsxBytes(XLSX, csvText, sheetName = 'Sheet1') {
  const rows = parseCsv(csvText);
  if (!rows.length) throw new Error('CSV file has no rows to convert.');
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31) || 'Sheet1');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Uint8Array(out);
}

export function xlsxToCsvText(XLSX, arrayBuffer) {
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  if (!wb.SheetNames || !wb.SheetNames.length) throw new Error('Workbook contains no sheets.');
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_csv(firstSheet);
}

// ============================================================================
// 3. TEXT / MARKDOWN / HTML / DOCX-HTML -> PAGINATED PDF (@cantoo/pdf-lib)
// ============================================================================
function stripHtmlToBlocks(html) {
  const blocks = [];
  const normalized = String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|blockquote|pre)>/gi, '\n')
    .replace(/<(h[1-3])[^>]*>([\s\S]*?)<\/\1>/gi, (_, tag, inner) => `\n__HEADING_${tag.toUpperCase()}__${inner.replace(/<[^>]+>/g, '')}\n`)
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

  for (const rawLine of normalized.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      blocks.push({ type: 'spacer', text: '' });
      continue;
    }
    const hm = line.match(/^__HEADING_(H[1-3])__(.*)$/);
    if (hm) {
      blocks.push({ type: hm[1].toLowerCase(), text: hm[2].trim() });
    } else {
      blocks.push({ type: 'p', text: line });
    }
  }
  return blocks;
}

// Replace characters outside WinAnsi encoding safely so pdf-lib StandardFonts never throws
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
      // Hard-break super-long unbroken token
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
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

  const pageW = 595.28; // A4
  const pageH = 841.89;
  const marginX = 48;
  const marginTop = 52;
  const marginBottom = 52;
  const maxWidth = pageW - marginX * 2;
  const textColor = pdfLib.rgb(0.06, 0.09, 0.16);
  const mutedColor = pdfLib.rgb(0.39, 0.45, 0.55);

  const blocks =
    opts.isHtml
      ? stripHtmlToBlocks(content)
      : String(content || '')
          .split(/\r?\n/)
          .map((line) => (line.trim() === '' ? { type: 'spacer', text: '' } : { type: 'p', text: line }));

  let page = doc.addPage([pageW, pageH]);
  let cursorY = pageH - marginTop;

  const ensureSpace = (needed) => {
    if (cursorY - needed < marginBottom) {
      page = doc.addPage([pageW, pageH]);
      cursorY = pageH - marginTop;
    }
  };

  for (const blk of blocks) {
    if (blk.type === 'spacer') {
      cursorY -= 8;
      continue;
    }
    const isH1 = blk.type === 'h1';
    const isH2 = blk.type === 'h2';
    const isH3 = blk.type === 'h3';
    const font = isH1 || isH2 || isH3 ? boldFont : bodyFont;
    const size = isH1 ? 18 : isH2 ? 14.5 : isH3 ? 12.5 : opts.monospace ? 10 : 11;
    const lineHeight = size * 1.45;
    if (isH1 || isH2) cursorY -= 6;

    const lines = wrapTextLines(font, blk.text, size, maxWidth);
    for (const line of lines) {
      ensureSpace(lineHeight);
      page.drawText(line, { x: marginX, y: cursorY - size, size, font, color: textColor });
      cursorY -= lineHeight;
    }
    if (isH1 || isH2 || isH3) cursorY -= 4;
  }

  // Subtle footer page numbers
  const pages = doc.getPages();
  pages.forEach((p, idx) => {
    const footer = `Page ${idx + 1} of ${pages.length}`;
    const fw = bodyFont.widthOfTextAtSize(footer, 9);
    p.drawText(footer, { x: pageW - marginX - fw, y: 24, size: 9, font: bodyFont, color: mutedColor });
  });

  const bytes = await doc.save({ useObjectStreams: true });
  return { bytes, pageCount: pages.length };
}

export function buildStandaloneHtmlDocument(bodyHtml, title = 'Converted Document') {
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
${bodyHtml}
</body>
</html>`;
}

// ============================================================================
// 4. PURE-JS 24-BIT UNCOMPRESSED BMP IMAGE ENCODER (RGBA ImageData -> BMP)
// ============================================================================
export function encodeRgbaToBmp(rgba, width, height) {
  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowStride * height;
  const fileSize = 54 + pixelBytes;
  const buf = new ArrayBuffer(fileSize);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);

  // BITMAPFILEHEADER (14 bytes)
  view.setUint8(0, 0x42); // 'B'
  view.setUint8(1, 0x4d); // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true);

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // positive = bottom-up
  view.setUint16(26, 1, true); // color planes
  view.setUint16(28, 24, true); // 24-bit BGR
  view.setUint32(30, 0, true); // BI_RGB
  view.setUint32(34, pixelBytes, true);
  view.setInt32(38, 2835, true); // 72 DPI
  view.setInt32(42, 2835, true);

  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 4;
    const dstRow = 54 + y * rowStride;
    for (let x = 0; x < width; x++) {
      const s = srcRow + x * 4;
      const d = dstRow + x * 3;
      out[d] = rgba[s + 2];     // B
      out[d + 1] = rgba[s + 1]; // G
      out[d + 2] = rgba[s];     // R
    }
  }
  return out;
}

// ============================================================================
// 5. PURE-JS 16-BIT PCM RIFF WAV ENCODER & LAMEJS MP3 HELPER
// ============================================================================
export function encodePcmToWav(channels, sampleRate) {
  const numChannels = channels.length;
  const numSamples = channels[0].length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);

  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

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
    const mp3buf = right
      ? encoder.encodeBuffer(lSlice, right.subarray(i, i + blockSize))
      : encoder.encodeBuffer(lSlice);
    if (mp3buf.length > 0) chunks.push(new Uint8Array(mp3buf));
  }
  const endBuf = encoder.flush();
  if (endBuf.length > 0) chunks.push(new Uint8Array(endBuf));

  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    merged.set(c, pos);
    pos += c.length;
  }
  return merged;
}

// Target output options for each detected file extension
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
    xlsx: ['csv', 'json'],
    xls: ['csv', 'json'],
    json: ['csv', 'txt'],
    md: ['html', 'pdf'],
    markdown: ['html', 'pdf'],
    txt: ['pdf', 'html'],
    html: ['pdf', 'txt'],
    htm: ['pdf', 'txt'],
    docx: ['pdf', 'html', 'txt'],
    pdf: ['png', 'jpg', 'webp'],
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
