// Genuine PDF Existing-Text Extraction & Content-Stream Replacement Engine
// Decodes PDF page content streams (and Form XObjects), parses ToUnicode CMaps & encodings,
// removes/rewrites matched text operators (Tj / TJ / ' / ") in-place so old text is truly gone
// from the exported PDF's text layer, and renders styled replacement text at the exact baseline.
// Transparently discloses any fallback masks (e.g. non-standard vector/Type3 glyphs) and scanned pages.

import { toWinAnsiSafe, hexToPdfRgb } from './pdf-shared.js';

// --- Standard PDF Glyph Name -> Unicode lookup for /Differences encodings ---
const GLYPH_NAME_TO_CHAR = {
  space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%',
  ampersand: '&', quotesingle: "'", parenleft: '(', parenright: ')', asterisk: '*',
  plus: '+', comma: ',', hyphen: '-', minus: '-', period: '.', slash: '/',
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6',
  seven: '7', eight: '8', nine: '9', colon: ':', semicolon: ';', less: '<',
  equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[', backslash: '\\',
  bracketright: ']', asciicircum: '^', underscore: '_', grave: '`', braceleft: '{',
  bar: '|', braceright: '}', asciitilde: '~',
  quoteleft: "'", quoteright: "'", quotedblleft: '"', quotedblright: '"',
  endash: '-', emdash: '-', bullet: '*', ellipsis: '...', Euro: '€', sterling: '£',
  yen: '¥', section: '§', copyright: '©', registered: '®', trademark: '™',
  degree: '°', plusminus: '±', multiply: '×', divide: '÷',
  fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl',
  nbspace: ' ', nonbreakingspace: ' ',
};

// WinAnsi 0x80..0x9F Unicode mapping
const WINANSI_80_9F = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡',
  0x88: 'ˆ', 0x89: '‰', 0x8A: 'Š', 0x8B: '‹', 0x8C: 'Œ', 0x8E: 'Ž', 0x91: '‘',
  0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜',
  0x99: '™', 0x9A: 'š', 0x9B: '›', 0x9C: 'œ', 0x9E: 'ž', 0x9F: 'Ÿ',
};

function bytesToLatin1(bytes) {
  let out = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return out;
}

function latin1ToBytes(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function normalizeMatchText(text) {
  return String(text || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function rgbToHex(r, g, b) {
  return (
    '#' +
    clampByte(r).toString(16).padStart(2, '0') +
    clampByte(g).toString(16).padStart(2, '0') +
    clampByte(b).toString(16).padStart(2, '0')
  );
}

function parsePdfJsColorArg(args, op, OPS) {
  if (!args || !args.length) return null;
  if (op === OPS.setFillRGBColor) {
    if (args.length === 1 && typeof args[0] === 'string') {
      const s = args[0].trim();
      if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
      if (/^#[0-9a-f]{3}$/i.test(s)) {
        return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
      }
      const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
      if (m) return rgbToHex(Number(m[1]), Number(m[2]), Number(m[3]));
      return null;
    }
    if (args.length >= 3) {
      const a0 = Number(args[0]);
      const a1 = Number(args[1]);
      const a2 = Number(args[2]);
      if (!Number.isFinite(a0) || !Number.isFinite(a1) || !Number.isFinite(a2)) return null;
      const isNorm = a0 <= 1 && a1 <= 1 && a2 <= 1 && (a0 % 1 !== 0 || a1 % 1 !== 0 || a2 % 1 !== 0 || (a0 + a1 + a2 <= 3 && (a0 === 0 || a0 === 1)));
      if (isNorm) return rgbToHex(a0 * 255, a1 * 255, a2 * 255);
      return rgbToHex(a0, a1, a2);
    }
  } else if (op === OPS.setFillGray && args.length >= 1) {
    const g = Number(args[0]);
    if (!Number.isFinite(g)) return null;
    const v = g <= 1 ? g * 255 : g;
    return rgbToHex(v, v, v);
  } else if (op === OPS.setFillCMYKColor && args.length >= 4) {
    const c = Number(args[0]) || 0;
    const m = Number(args[1]) || 0;
    const y = Number(args[2]) || 0;
    const k = Number(args[3]) || 0;
    const r = 255 * (1 - c) * (1 - k);
    const g = 255 * (1 - m) * (1 - k);
    const b = 255 * (1 - y) * (1 - k);
    return rgbToHex(r, g, b);
  }
  return null;
}

function inferFontMeta(rawName, styleFamily) {
  const combined = `${rawName || ''} ${styleFamily || ''}`.toLowerCase();
  let fontFamily = 'helvetica';
  if (/courier|mono|consolas|menlo|fixed|typewriter|code/i.test(combined)) {
    fontFamily = 'courier';
  } else if (/times|serif|garamond|georgia|cambria|palatino|baskerville|minion|roman/i.test(combined) && !/sans/i.test(combined)) {
    fontFamily = 'times';
  }
  const bold = /bold|black|heavy|semibold|demi|medi|\b700\b|\b800\b/i.test(combined);
  const italic = /italic|oblique|slant/i.test(combined);
  return { fontFamily, bold, italic };
}

function sampleCanvasPerimeterColor(canvas, normBbox) {
  if (!canvas || !normBbox) return '#ffffff';
  try {
    const w = canvas.width;
    const h = canvas.height;
    if (w < 8 || h < 8) return '#ffffff';
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return '#ffffff';
    const x0 = Math.max(0, Math.min(w - 1, Math.floor(normBbox.x * w)));
    const y0 = Math.max(0, Math.min(h - 1, Math.floor(normBbox.y * h)));
    const x1 = Math.max(x0 + 1, Math.min(w - 1, Math.ceil((normBbox.x + normBbox.w) * w)));
    const y1 = Math.max(y0 + 1, Math.min(h - 1, Math.ceil((normBbox.y + normBbox.h) * h)));

    const pad = 2;
    const pts = [];
    const midX = Math.floor((x0 + x1) / 2);
    const midY = Math.floor((y0 + y1) / 2);
    const candidates = [
      [x0 - pad, y0 - pad], [midX, y0 - pad], [x1 + pad, y0 - pad],
      [x0 - pad, y1 + pad], [midX, y1 + pad], [x1 + pad, y1 + pad],
      [x0 - pad, midY], [x1 + pad, midY],
      [Math.floor((x0 + midX) / 2), y0 - pad],
      [Math.floor((midX + x1) / 2), y1 + pad],
    ];
    for (const [px, py] of candidates) {
      if (px >= 0 && px < w && py >= 0 && py < h) {
        const d = ctx.getImageData(px, py, 1, 1).data;
        if (d[3] > 200) pts.push([d[0], d[1], d[2]]);
      }
    }
    if (!pts.length) return '#ffffff';
    const med = (arr) => {
      const s = arr.slice().sort((a, b) => a - b);
      return s[Math.floor(s.length / 2)];
    };
    return rgbToHex(med(pts.map((p) => p[0])), med(pts.map((p) => p[1])), med(pts.map((p) => p[2])));
  } catch {
    return '#ffffff';
  }
}

/**
 * Extract structured, editable text line blocks from a rendered PDF.js page.
 * Returns normalized viewport coordinates for interactive overlays + exact PDF user-space
 * coordinates, detected font metadata, fill color, rotation, and sampled local background.
 */
export async function extractEditableTextBlocks(pdfJs, page, viewport, options = {}) {
  const { pageIndex = 0, canvas = null } = options;
  const tc = await page.getTextContent();
  const styles = tc.styles || {};

  // Attempt to track fill color per text-showing operator via getOperatorList()
  const opColors = [];
  try {
    if (typeof page.getOperatorList === 'function' && pdfJs?.OPS) {
      const OPS = pdfJs.OPS;
      const opList = await page.getOperatorList();
      const stack = [];
      let curFill = '#0f172a';
      for (let i = 0; i < opList.fnArray.length; i++) {
        const fn = opList.fnArray[i];
        const args = opList.argsArray[i];
        if (fn === OPS.save) {
          stack.push(curFill);
        } else if (fn === OPS.restore) {
          if (stack.length) curFill = stack.pop();
        } else if (
          fn === OPS.setFillRGBColor ||
          fn === OPS.setFillGray ||
          fn === OPS.setFillCMYKColor
        ) {
          const parsed = parsePdfJsColorArg(args, fn, OPS);
          if (parsed) curFill = parsed;
        } else if (
          fn === OPS.showText ||
          fn === OPS.showSpacedText ||
          fn === OPS.nextLineShowText ||
          fn === OPS.nextLineSetSpacingShowText
        ) {
          opColors.push(curFill);
        }
      }
    }
  } catch {
    // Graceful fallback: colors default to #0f172a
  }

  const vpW = Math.max(1, viewport.width);
  const vpH = Math.max(1, viewport.height);
  const scale = viewport.scale || 1;
  const rawItems = [];

  for (let idx = 0; idx < tc.items.length; idx++) {
    const item = tc.items[idx];
    if (!item || typeof item.str !== 'string') continue;
    if (!item.str.trim()) continue;
    const t = item.transform || [12, 0, 0, 12, 0, 0];
    const pdfX = t[4];
    const pdfY = t[5];
    const fontSize = Math.max(5, Math.round((Math.hypot(t[0], t[1]) || Math.hypot(t[2], t[3]) || item.height || 12) * 10) / 10);
    const rotRad = Math.atan2(t[1], t[0]);
    let rotation = Math.round(rotRad * (180 / Math.PI) * 10) / 10;
    if (Math.abs(rotation) < 0.5) rotation = 0;

    const widthPt = Math.max(
      typeof item.width === 'number' && item.width > 0 ? item.width : 0,
      item.str.length * fontSize * 0.42
    );
    const heightPt = Math.max(
      typeof item.height === 'number' && item.height > 0 ? item.height : 0,
      fontSize * 1.12
    );

    // Compute accurate viewport bounding box using pdfJs.Util.transform
    const tx = pdfJs.Util.transform(viewport.transform, t);
    const vpFontH = Math.max(6, Math.hypot(tx[2], tx[3]));
    const vpFontW = widthPt * scale;
    const vpAngle = Math.atan2(tx[1], tx[0]);
    const cosA = Math.cos(vpAngle);
    const sinA = Math.sin(vpAngle);
    // 4 corners in viewport pixels around baseline (tx[4], tx[5])
    const asc = vpFontH * 0.92;
    const desc = vpFontH * 0.22;
    const corners = [
      [tx[4] + desc * sinA, tx[5] + desc * cosA],
      [tx[4] + vpFontW * cosA + desc * sinA, tx[5] + vpFontW * sinA + desc * cosA],
      [tx[4] - asc * sinA, tx[5] - asc * cosA],
      [tx[4] + vpFontW * cosA - asc * sinA, tx[5] + vpFontW * sinA - asc * cosA],
    ];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [cx, cy] of corners) {
      if (cx < minX) minX = cx;
      if (cy < minY) minY = cy;
      if (cx > maxX) maxX = cx;
      if (cy > maxY) maxY = cy;
    }

    const styleObj = styles[item.fontName] || {};
    let loadedFontName = item.fontName || '';
    try {
      const common = page.commonObjs?.has?.(item.fontName) ? page.commonObjs.get(item.fontName) : null;
      if (common?.name) loadedFontName = common.name;
    } catch {}
    const { fontFamily, bold, italic } = inferFontMeta(loadedFontName, styleObj.fontFamily || '');
    const color = opColors[rawItems.length] || opColors[idx] || '#0f172a';

    rawItems.push({
      itemIdx: idx,
      str: item.str,
      pdfX,
      pdfY,
      widthPt,
      heightPt,
      fontSize,
      rotation,
      fontFamily,
      bold,
      italic,
      rawFontName: loadedFontName || styleObj.fontFamily || 'Standard',
      color,
      vpBox: { minX, minY, maxX, maxY },
    });
  }

  // Group horizontal/aligned items on the same baseline into editable line blocks
  const sorted = rawItems.slice().sort((a, b) => {
    const rDiff = Math.round(a.rotation) - Math.round(b.rotation);
    if (rDiff !== 0) return rDiff;
    const yTol = Math.max(3, Math.min(a.fontSize, b.fontSize) * 0.35);
    if (Math.abs(a.pdfY - b.pdfY) > yTol) return b.pdfY - a.pdfY;
    return a.pdfX - b.pdfX;
  });

  const groups = [];
  for (const it of sorted) {
    let targetGroup = null;
    if (Math.abs(it.rotation) < 2) {
      for (let g = groups.length - 1; g >= Math.max(0, groups.length - 8); g--) {
        const grp = groups[g];
        if (Math.abs(grp.rotation) >= 2) continue;
        const yTol = Math.max(2.6, Math.min(grp.fontSize, it.fontSize) * 0.36);
        if (Math.abs(grp.baselineY - it.pdfY) > yTol) continue;
        if (Math.abs(grp.fontSize - it.fontSize) > Math.max(2, grp.fontSize * 0.28)) continue;
        const gap = it.pdfX - (grp.pdfMaxX);
        if (gap >= -grp.fontSize * 0.65 && gap <= grp.fontSize * 1.65) {
          targetGroup = grp;
          break;
        }
      }
    }

    if (!targetGroup) {
      groups.push({
        items: [it],
        text: it.str,
        baselineX: it.pdfX,
        baselineY: it.pdfY,
        pdfMinX: it.pdfX,
        pdfMaxX: it.pdfX + it.widthPt,
        pdfMinY: it.pdfY - it.fontSize * 0.22,
        pdfMaxY: it.pdfY + it.fontSize * 0.95,
        fontSize: it.fontSize,
        rotation: it.rotation,
        fontFamily: it.fontFamily,
        bold: it.bold,
        italic: it.italic,
        rawFontName: it.rawFontName,
        color: it.color,
        vpBox: { ...it.vpBox },
      });
    } else {
      const gap = it.pdfX - targetGroup.pdfMaxX;
      const needsSpace =
        gap > targetGroup.fontSize * 0.14 &&
        !/\s$/.test(targetGroup.text) &&
        !/^\s/.test(it.str);
      targetGroup.text += (needsSpace ? ' ' : '') + it.str;
      targetGroup.items.push(it);
      targetGroup.pdfMinX = Math.min(targetGroup.pdfMinX, it.pdfX);
      targetGroup.pdfMaxX = Math.max(targetGroup.pdfMaxX, it.pdfX + it.widthPt);
      targetGroup.pdfMinY = Math.min(targetGroup.pdfMinY, it.pdfY - it.fontSize * 0.22);
      targetGroup.pdfMaxY = Math.max(targetGroup.pdfMaxY, it.pdfY + it.fontSize * 0.95);
      targetGroup.vpBox.minX = Math.min(targetGroup.vpBox.minX, it.vpBox.minX);
      targetGroup.vpBox.minY = Math.min(targetGroup.vpBox.minY, it.vpBox.minY);
      targetGroup.vpBox.maxX = Math.max(targetGroup.vpBox.maxX, it.vpBox.maxX);
      targetGroup.vpBox.maxY = Math.max(targetGroup.vpBox.maxY, it.vpBox.maxY);
    }
  }

  const blocks = groups.map((g, bIdx) => {
    const normBbox = {
      x: Math.max(0, Math.min(0.995, g.vpBox.minX / vpW)),
      y: Math.max(0, Math.min(0.995, g.vpBox.minY / vpH)),
      w: Math.max(0.012, Math.min(1, (g.vpBox.maxX - g.vpBox.minX) / vpW)),
      h: Math.max(0.012, Math.min(1, (g.vpBox.maxY - g.vpBox.minY) / vpH)),
    };
    const bgColor = canvas ? sampleCanvasPerimeterColor(canvas, normBbox) : '#ffffff';
    return {
      id: `p${pageIndex}_b${bIdx}`,
      pageIndex,
      text: g.text.trim(),
      rawText: g.text,
      items: g.items,
      baselineX: g.baselineX,
      baselineY: g.baselineY,
      pdfBbox: {
        x: g.pdfMinX,
        y: g.pdfMinY,
        width: Math.max(4, g.pdfMaxX - g.pdfMinX),
        height: Math.max(6, g.pdfMaxY - g.pdfMinY),
      },
      normBbox,
      fontSize: Math.round(g.fontSize * 10) / 10,
      fontFamily: g.fontFamily,
      bold: g.bold,
      italic: g.italic,
      rawFontName: g.rawFontName,
      color: g.color,
      bgColor,
      rotation: g.rotation,
      align: 'left',
      lineHeight: 1.25,
    };
  }).filter((b) => b.text.length > 0);

  return {
    blocks,
    isScannedPage: blocks.length === 0,
    rawItemCount: rawItems.length,
  };
}

// =============================================================================
// PDF CONTENT-STREAM & CMAP DECODER + REWRITER
// =============================================================================

function decodeHexToUtf16OrAscii(hex) {
  const clean = hex.replace(/\s+/g, '');
  if (!clean.length) return '';
  if (clean.length === 2) {
    const code = parseInt(clean, 16);
    return WINANSI_80_9F[code] || String.fromCharCode(code);
  }
  let out = '';
  for (let i = 0; i + 3 < clean.length; i += 4) {
    const cp = parseInt(clean.slice(i, i + 4), 16);
    if (cp > 0) out += String.fromCharCode(cp);
  }
  return out;
}

/**
 * Parse a PDF /ToUnicode CMap stream into a character-code lookup table.
 */
export function decodeFontCMap(streamBytes) {
  const map = new Map();
  let codeLen = 2; // bytes per code in hex (2 = 1-byte, 4 = 2-byte)
  if (!streamBytes || !streamBytes.length) return { map, codeLen };
  const text = bytesToLatin1(streamBytes);

  // Detect codespace range width
  const csMatch = text.match(/begincodespacerange([\s\S]*?)endcodespacerange/);
  if (csMatch) {
    const m = csMatch[1].match(/<([0-9a-fA-F]+)>/);
    if (m) codeLen = Math.max(2, m[1].length);
  }

  // Parse beginbfchar ... endbfchar
  const bfCharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
  let m;
  while ((m = bfCharRegex.exec(text)) !== null) {
    const pairRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    let pm;
    while ((pm = pairRe.exec(m[1])) !== null) {
      const src = pm[1].toUpperCase();
      codeLen = Math.max(codeLen, src.length);
      map.set(src, decodeHexToUtf16OrAscii(pm[2]));
    }
  }

  // Parse beginbfrange ... endbfrange
  const bfRangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfRangeRegex.exec(text)) !== null) {
    const body = m[1];
    const lineRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[\s\S]*?\]|<[0-9a-fA-F]+>)/g;
    let rm;
    while ((rm = lineRe.exec(body)) !== null) {
      const startHex = rm[1].toUpperCase();
      const endHex = rm[2].toUpperCase();
      const width = startHex.length;
      codeLen = Math.max(codeLen, width);
      const startCode = parseInt(startHex, 16);
      const endCode = parseInt(endHex, 16);
      if (endCode - startCode > 4096) continue;
      if (rm[3].startsWith('[')) {
        const arrHex = Array.from(rm[3].matchAll(/<([0-9a-fA-F]+)>/g)).map((x) => x[1]);
        for (let c = startCode; c <= endCode; c++) {
          const dst = arrHex[c - startCode];
          if (dst) {
            map.set(c.toString(16).toUpperCase().padStart(width, '0'), decodeHexToUtf16OrAscii(dst));
          }
        }
      } else {
        const baseDst = rm[3].replace(/[<>]/g, '');
        const baseVal = parseInt(baseDst, 16);
        const dstWidth = baseDst.length;
        for (let c = startCode; c <= endCode; c++) {
          const valHex = (baseVal + (c - startCode)).toString(16).toUpperCase().padStart(dstWidth, '0');
          map.set(c.toString(16).toUpperCase().padStart(width, '0'), decodeHexToUtf16OrAscii(valHex));
        }
      }
    }
  }

  return { map, codeLen };
}

function decodeRawStreamSafe(pdfLib, obj, context) {
  let resolved = obj;
  if (resolved && pdfLib.PDFRef && resolved instanceof pdfLib.PDFRef) {
    resolved = context.lookup(resolved);
  }
  if (!resolved) return null;
  try {
    if (typeof pdfLib.decodePDFRawStream === 'function' && resolved.contents) {
      return pdfLib.decodePDFRawStream(resolved).decode();
    }
    if (typeof resolved.getContents === 'function') {
      return resolved.getContents();
    }
    if (resolved.contents instanceof Uint8Array) {
      return resolved.contents;
    }
  } catch {
    if (resolved.contents instanceof Uint8Array) return resolved.contents;
  }
  return null;
}

function extractFontDecodersFromResources(pdfLib, context, resourcesDict) {
  const decoders = new Map();
  if (!resourcesDict) return decoders;
  const res = resourcesDict instanceof pdfLib.PDFRef ? context.lookup(resourcesDict) : resourcesDict;
  if (!res || typeof res.lookup !== 'function') return decoders;

  const fontDict = res.lookup(pdfLib.PDFName.of('Font'));
  if (!fontDict || typeof fontDict.entries !== 'function') return decoders;

  for (const [keyName, fontRefOrDict] of fontDict.entries()) {
    const key = keyName.decodeText ? keyName.decodeText() : String(keyName).replace(/^\//, '');
    const fDict = fontRefOrDict instanceof pdfLib.PDFRef ? context.lookup(fontRefOrDict) : fontRefOrDict;
    if (!fDict || typeof fDict.lookup !== 'function') continue;

    let cmap = null;
    const toUnicodeObj = fDict.lookup(pdfLib.PDFName.of('ToUnicode'));
    if (toUnicodeObj) {
      const cmapBytes = decodeRawStreamSafe(pdfLib, toUnicodeObj, context);
      if (cmapBytes) cmap = decodeFontCMap(cmapBytes);
    }

    const diffMap = new Map();
    const encObj = fDict.lookup(pdfLib.PDFName.of('Encoding'));
    if (encObj && typeof encObj.lookup === 'function') {
      const diffs = encObj.lookup(pdfLib.PDFName.of('Differences'));
      if (diffs && typeof diffs.size === 'function') {
        let code = 0;
        for (let i = 0; i < diffs.size(); i++) {
          const item = diffs.get(i);
          if (item instanceof pdfLib.PDFNumber) {
            code = item.asNumber();
          } else if (item instanceof pdfLib.PDFName) {
            const gName = item.decodeText ? item.decodeText() : String(item).replace(/^\//, '');
            const mapped = GLYPH_NAME_TO_CHAR[gName] || (gName.length === 1 ? gName : '');
            if (mapped) diffMap.set(code, mapped);
            code++;
          }
        }
      }
    }

    decoders.set(key, {
      decodeBytes(byteArr) {
        if (cmap && cmap.map.size > 0) {
          const step = Math.max(1, Math.floor(cmap.codeLen / 2));
          let out = '';
          for (let i = 0; i < byteArr.length; i += step) {
            let hex = '';
            for (let b = 0; b < step && i + b < byteArr.length; b++) {
              hex += byteArr[i + b].toString(16).toUpperCase().padStart(2, '0');
            }
            if (cmap.map.has(hex)) {
              out += cmap.map.get(hex);
            } else if (step === 2 && cmap.map.has(hex.slice(0, 2))) {
              out += cmap.map.get(hex.slice(0, 2));
            } else {
              const v = parseInt(hex, 16);
              if (v >= 0x20 && v <= 0x7e) out += String.fromCharCode(v);
            }
          }
          if (out.length > 0) return out;
        }
        let out = '';
        for (let i = 0; i < byteArr.length; i++) {
          const b = byteArr[i];
          if (diffMap.has(b)) out += diffMap.get(b);
          else if (WINANSI_80_9F[b]) out += WINANSI_80_9F[b];
          else if (b >= 0x20 && b <= 0xff) out += String.fromCharCode(b);
        }
        return out;
      },
    });
  }
  return decoders;
}

function decodePdfLiteralString(rawInside) {
  const bytes = [];
  for (let i = 0; i < rawInside.length; i++) {
    const ch = rawInside[i];
    if (ch === '\\' && i + 1 < rawInside.length) {
      const next = rawInside[++i];
      if (next === 'n') bytes.push(10);
      else if (next === 'r') bytes.push(13);
      else if (next === 't') bytes.push(9);
      else if (next === 'b') bytes.push(8);
      else if (next === 'f') bytes.push(12);
      else if (next === '\r') {
        if (rawInside[i + 1] === '\n') i++;
      } else if (next === '\n') {
        // line continuation
      } else if (next >= '0' && next <= '7') {
        let oct = next;
        if (i + 1 < rawInside.length && rawInside[i + 1] >= '0' && rawInside[i + 1] <= '7') oct += rawInside[++i];
        if (i + 1 < rawInside.length && rawInside[i + 1] >= '0' && rawInside[i + 1] <= '7') oct += rawInside[++i];
        bytes.push(parseInt(oct, 8) & 0xff);
      } else {
        bytes.push(next.charCodeAt(0) & 0xff);
      }
    } else {
      bytes.push(ch.charCodeAt(0) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

function decodePdfHexString(rawInside) {
  const clean = rawInside.replace(/\s+/g, '');
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const bytes = new Uint8Array(padded.length / 2);
  for (let i = 0; i < padded.length; i += 2) {
    bytes[i / 2] = parseInt(padded.slice(i, i + 2), 16) || 0;
  }
  return bytes;
}

function defaultDecodeBytes(byteArr) {
  let out = '';
  for (let i = 0; i < byteArr.length; i++) {
    const b = byteArr[i];
    if (WINANSI_80_9F[b]) out += WINANSI_80_9F[b];
    else if (b >= 0x20 && b <= 0xff) out += String.fromCharCode(b);
  }
  return out;
}

function multiplyMatrix(m1, m2) {
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ];
}

function isDelimiter(c) {
  return (
    c === '(' || c === ')' || c === '<' || c === '>' ||
    c === '[' || c === ']' || c === '{' || c === '}' ||
    c === '/' || c === '%'
  );
}

function isWhitespace(c) {
  return c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\0';
}

/**
 * Tokenize a PDF content stream (Latin-1 string) preserving exact byte offsets.
 */
function tokenizeContentStream(src) {
  const tokens = [];
  const len = src.length;
  let i = 0;

  while (i < len) {
    const ch = src[i];
    if (isWhitespace(ch)) { i++; continue; }

    // Comment
    if (ch === '%') {
      while (i < len && src[i] !== '\n' && src[i] !== '\r') i++;
      continue;
    }

    // Literal string (...)
    if (ch === '(') {
      const start = i++;
      let depth = 1;
      let inner = '';
      while (i < len && depth > 0) {
        const c = src[i];
        if (c === '\\') {
          inner += c;
          if (i + 1 < len) inner += src[++i];
          i++;
          continue;
        }
        if (c === '(') depth++;
        else if (c === ')') {
          depth--;
          if (depth === 0) { i++; break; }
        }
        inner += c;
        i++;
      }
      tokens.push({ type: 'string', value: decodePdfLiteralString(inner), start, end: i });
      continue;
    }

    // Dictionary << ... >> or Hex string <...>
    if (ch === '<') {
      if (src[i + 1] === '<') {
        const start = i;
        i += 2;
        let depth = 1;
        while (i < len && depth > 0) {
          if (src[i] === '<' && src[i + 1] === '<') { depth++; i += 2; continue; }
          if (src[i] === '>' && src[i + 1] === '>') { depth--; i += 2; continue; }
          if (src[i] === '(') {
            i++;
            let pDepth = 1;
            while (i < len && pDepth > 0) {
              if (src[i] === '\\') { i += 2; continue; }
              if (src[i] === '(') pDepth++;
              else if (src[i] === ')') pDepth--;
              i++;
            }
            continue;
          }
          i++;
        }
        tokens.push({ type: 'dict', value: src.slice(start, i), start, end: i });
        continue;
      }
      const start = i++;
      let inner = '';
      while (i < len && src[i] !== '>') {
        inner += src[i++];
      }
      if (src[i] === '>') i++;
      tokens.push({ type: 'hex', value: decodePdfHexString(inner), start, end: i });
      continue;
    }

    // Array [...]
    if (ch === '[') {
      const start = i++;
      const items = [];
      while (i < len) {
        while (i < len && isWhitespace(src[i])) i++;
        if (i >= len || src[i] === ']') { i++; break; }
        if (src[i] === '%') {
          while (i < len && src[i] !== '\n' && src[i] !== '\r') i++;
          continue;
        }
        if (src[i] === '(') {
          const sStart = i++;
          let depth = 1;
          let inner = '';
          while (i < len && depth > 0) {
            const c = src[i];
            if (c === '\\') {
              inner += c;
              if (i + 1 < len) inner += src[++i];
              i++;
              continue;
            }
            if (c === '(') depth++;
            else if (c === ')') {
              depth--;
              if (depth === 0) { i++; break; }
            }
            inner += c;
            i++;
          }
          items.push({ type: 'string', value: decodePdfLiteralString(inner), start: sStart, end: i });
        } else if (src[i] === '<' && src[i + 1] !== '<') {
          const hStart = i++;
          let inner = '';
          while (i < len && src[i] !== '>') inner += src[i++];
          if (src[i] === '>') i++;
          items.push({ type: 'hex', value: decodePdfHexString(inner), start: hStart, end: i });
        } else {
          const nStart = i;
          while (i < len && !isWhitespace(src[i]) && !isDelimiter(src[i])) i++;
          const raw = src.slice(nStart, i);
          if (raw) {
            const num = Number(raw);
            items.push({ type: Number.isFinite(num) ? 'number' : 'word', value: Number.isFinite(num) ? num : raw, start: nStart, end: i });
          } else {
            i++;
          }
        }
      }
      tokens.push({ type: 'array', value: items, start, end: i });
      continue;
    }

    // Name /Foo
    if (ch === '/') {
      const start = i++;
      while (i < len && !isWhitespace(src[i]) && !isDelimiter(src[i])) i++;
      tokens.push({ type: 'name', value: src.slice(start + 1, i), start, end: i });
      continue;
    }

    // Keyword / Number
    const start = i;
    while (i < len && !isWhitespace(src[i]) && !isDelimiter(src[i])) i++;
    const word = src.slice(start, i);
    if (!word) { i++; continue; }

    // Inline image BI ... ID <binary> EI
    if (word === 'BI') {
      const idIdx = src.indexOf('ID', i);
      if (idIdx !== -1) {
        let eiIdx = idIdx + 2;
        while (eiIdx < len) {
          const cand = src.indexOf('EI', eiIdx);
          if (cand === -1) { i = len; break; }
          const prevC = src[cand - 1] || ' ';
          const nextC = src[cand + 2] || ' ';
          if (isWhitespace(prevC) && isWhitespace(nextC)) {
            i = cand + 2;
            break;
          }
          eiIdx = cand + 2;
        }
      }
      continue;
    }

    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)) {
      tokens.push({ type: 'number', value: Number(word), start, end: i });
    } else {
      tokens.push({ type: 'op', value: word, start, end: i });
    }
  }
  return tokens;
}

/**
 * Parse a decoded PDF content stream and extract all text-showing operators with exact byte
 * ranges, decoded text, and computed user-space coordinates.
 */
export function parsePdfContentStream(streamBytes, { fontDecoders = new Map(), baseCtm = [1, 0, 0, 1, 0, 0] } = {}) {
  const src = typeof streamBytes === 'string' ? streamBytes : bytesToLatin1(streamBytes);
  const tokens = tokenizeContentStream(src);

  const ops = [];
  const xobjectInvocations = [];
  const operands = [];
  const gsStack = [];
  let ctm = baseCtm.slice();
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = [1, 0, 0, 1, 0, 0];
  let tl = 0;
  let fontKey = '';
  let fontSizeRaw = 12;

  const decodeTokBytes = (tok) => {
    const dec = fontDecoders.get(fontKey);
    return dec ? dec.decodeBytes(tok.value) : defaultDecodeBytes(tok.value);
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type !== 'op') {
      operands.push(tok);
      continue;
    }

    const op = tok.value;
    if (op === 'q') {
      gsStack.push({ ctm: ctm.slice(), fontKey, fontSizeRaw, tl });
    } else if (op === 'Q') {
      const prev = gsStack.pop();
      if (prev) {
        ctm = prev.ctm;
        fontKey = prev.fontKey;
        fontSizeRaw = prev.fontSizeRaw;
        tl = prev.tl;
      }
    } else if (op === 'cm' && operands.length >= 6) {
      const m = operands.slice(-6).map((t) => Number(t.value) || 0);
      ctm = multiplyMatrix(m, ctm);
    } else if (op === 'BT') {
      tm = [1, 0, 0, 1, 0, 0];
      tlm = [1, 0, 0, 1, 0, 0];
    } else if (op === 'ET') {
      tm = [1, 0, 0, 1, 0, 0];
      tlm = [1, 0, 0, 1, 0, 0];
    } else if (op === 'Tf' && operands.length >= 2) {
      const fTok = operands[operands.length - 2];
      const sTok = operands[operands.length - 1];
      if (fTok.type === 'name') fontKey = fTok.value;
      fontSizeRaw = Math.abs(Number(sTok.value)) || 12;
    } else if (op === 'TL' && operands.length >= 1) {
      tl = Number(operands[operands.length - 1].value) || 0;
    } else if (op === 'Tm' && operands.length >= 6) {
      const m = operands.slice(-6).map((t) => Number(t.value) || 0);
      tm = m.slice();
      tlm = m.slice();
    } else if ((op === 'Td' || op === 'TD') && operands.length >= 2) {
      const tx = Number(operands[operands.length - 2].value) || 0;
      const ty = Number(operands[operands.length - 1].value) || 0;
      if (op === 'TD') tl = -ty;
      tlm = multiplyMatrix([1, 0, 0, 1, tx, ty], tlm);
      tm = tlm.slice();
    } else if (op === 'T*') {
      tlm = multiplyMatrix([1, 0, 0, 1, 0, -tl], tlm);
      tm = tlm.slice();
    } else if (op === 'Do' && operands.length >= 1) {
      const nameTok = operands[operands.length - 1];
      if (nameTok.type === 'name') {
        xobjectInvocations.push({ name: nameTok.value, ctm: ctm.slice() });
      }
    } else if ((op === 'Tj' || op === "'" || op === '"') && operands.length >= 1) {
      if (op === "'" || op === '"') {
        tlm = multiplyMatrix([1, 0, 0, 1, 0, -tl], tlm);
        tm = tlm.slice();
      }
      const strTok = operands[operands.length - 1];
      const firstArg = op === '"' && operands.length >= 3 ? operands[operands.length - 3] : strTok;
      if (strTok && (strTok.type === 'string' || strTok.type === 'hex')) {
        const text = decodeTokBytes(strTok);
        const trm = multiplyMatrix(tm, ctm);
        const effFontSize = Math.max(4, fontSizeRaw * Math.hypot(trm[0], trm[1]));
        ops.push({
          op,
          opStart: firstArg.start,
          opEnd: tok.end,
          text,
          x: trm[4],
          y: trm[5],
          fontSize: effFontSize,
          fontKey,
          rotationDeg: Math.round(Math.atan2(trm[1], trm[0]) * (180 / Math.PI) * 10) / 10,
        });
      }
    } else if (op === 'TJ' && operands.length >= 1) {
      const arrTok = operands[operands.length - 1];
      if (arrTok && arrTok.type === 'array') {
        let text = '';
        for (const item of arrTok.value) {
          if (item.type === 'string' || item.type === 'hex') {
            text += decodeTokBytes(item);
          } else if (item.type === 'number' && item.value < -120) {
            if (text.length && !text.endsWith(' ')) text += ' ';
          }
        }
        const trm = multiplyMatrix(tm, ctm);
        const effFontSize = Math.max(4, fontSizeRaw * Math.hypot(trm[0], trm[1]));
        ops.push({
          op: 'TJ',
          opStart: arrTok.start,
          opEnd: tok.end,
          text,
          x: trm[4],
          y: trm[5],
          fontSize: effFontSize,
          fontKey,
          rotationDeg: Math.round(Math.atan2(trm[1], trm[0]) * (180 / Math.PI) * 10) / 10,
        });
      }
    }
    operands.length = 0;
  }

  return { src, ops, xobjectInvocations };
}

function getPageRawContentBytes(pdfLib, doc, page) {
  const contents = page.node.get(pdfLib.PDFName.of('Contents'));
  if (!contents) return null;
  const resolved = contents instanceof pdfLib.PDFRef ? doc.context.lookup(contents) : contents;
  if (!resolved) return null;

  const chunks = [];
  if (resolved instanceof pdfLib.PDFArray) {
    for (let i = 0; i < resolved.size(); i++) {
      const b = decodeRawStreamSafe(pdfLib, resolved.get(i), doc.context);
      if (b && b.length) chunks.push(b);
    }
  } else {
    const b = decodeRawStreamSafe(pdfLib, resolved, doc.context);
    if (b && b.length) chunks.push(b);
  }
  if (!chunks.length) return null;

  let total = 0;
  for (let i = 0; i < chunks.length; i++) total += chunks[i].length + (i > 0 ? 1 : 0);
  const merged = new Uint8Array(total);
  let pos = 0;
  for (let i = 0; i < chunks.length; i++) {
    if (i > 0) merged[pos++] = 10; // '\n'
    merged.set(chunks[i], pos);
    pos += chunks[i].length;
  }
  return merged;
}

function collectEditableStreamsForPage(pdfLib, doc, page) {
  const streams = [];
  const pageRes = page.node.get(pdfLib.PDFName.of('Resources'));
  const pageFonts = extractFontDecodersFromResources(pdfLib, doc.context, pageRes);
  const pageBytes = getPageRawContentBytes(pdfLib, doc, page);

  if (pageBytes) {
    const parsed = parsePdfContentStream(pageBytes, { fontDecoders: pageFonts });
    streams.push({
      kind: 'page',
      src: parsed.src,
      ops: parsed.ops,
      replacements: [],
    });

    // Recursively inspect Form XObjects invoked via `Do`
    const resDict = pageRes instanceof pdfLib.PDFRef ? doc.context.lookup(pageRes) : pageRes;
    const xobjDict = resDict && typeof resDict.lookup === 'function'
      ? resDict.lookup(pdfLib.PDFName.of('XObject'))
      : null;

    if (xobjDict && typeof xobjDict.lookup === 'function' && parsed.xobjectInvocations.length) {
      const seenFormRefs = new Set();
      for (const inv of parsed.xobjectInvocations) {
        const rawRef = xobjDict.get(pdfLib.PDFName.of(inv.name));
        if (!rawRef) continue;
        const refKey = String(rawRef);
        if (seenFormRefs.has(refKey)) continue;

        const formObj = rawRef instanceof pdfLib.PDFRef ? doc.context.lookup(rawRef) : rawRef;
        if (!formObj || !formObj.dict) continue;
        const subtype = formObj.dict.lookup(pdfLib.PDFName.of('Subtype'));
        if (!subtype || String(subtype) !== '/Form') continue;

        const formBytes = decodeRawStreamSafe(pdfLib, formObj, doc.context);
        if (!formBytes) continue;
        seenFormRefs.add(refKey);

        let formMatrix = [1, 0, 0, 1, 0, 0];
        const matArr = formObj.dict.lookup(pdfLib.PDFName.of('Matrix'));
        if (matArr && typeof matArr.size === 'function' && matArr.size() >= 6) {
          formMatrix = [];
          for (let k = 0; k < 6; k++) {
            const v = matArr.get(k);
            formMatrix.push(v && typeof v.asNumber === 'function' ? v.asNumber() : Number(v) || 0);
          }
        }
        const formRes = formObj.dict.get(pdfLib.PDFName.of('Resources'));
        const formFonts = new Map(pageFonts);
        for (const [fk, fv] of extractFontDecodersFromResources(pdfLib, doc.context, formRes).entries()) {
          formFonts.set(fk, fv);
        }
        const combinedCtm = multiplyMatrix(formMatrix, inv.ctm);
        const formParsed = parsePdfContentStream(formBytes, { fontDecoders: formFonts, baseCtm: combinedCtm });
        streams.push({
          kind: 'xobject',
          ref: rawRef instanceof pdfLib.PDFRef ? rawRef : null,
          formObj,
          src: formParsed.src,
          ops: formParsed.ops,
          replacements: [],
        });
      }
    }
  }
  return streams;
}

function matchEditToStreamOps(edit, streams, usedOpKeys) {
  const target = normalizeMatchText(edit.originalText);
  if (!target) return null;
  const targetLower = target.toLowerCase();

  const bbox = edit.pdfBbox || {
    x: edit.baselineX || 0,
    y: (edit.baselineY || 0) - (edit.fontSize || 12) * 0.25,
    width: Math.max(20, target.length * (edit.fontSize || 12) * 0.55),
    height: (edit.fontSize || 12) * 1.25,
  };
  const fSize = Math.max(6, Number(edit.fontSize) || 12);
  const padX = Math.max(24, fSize * 2.2);
  const padY = Math.max(8, fSize * 0.9);
  const minX = bbox.x - padX;
  const maxX = bbox.x + bbox.width + padX;
  const minY = Math.min(bbox.y, edit.baselineY ?? bbox.y) - padY;
  const maxY = Math.max(bbox.y + bbox.height, edit.baselineY ?? bbox.y) + padY;

  for (let sIdx = 0; sIdx < streams.length; sIdx++) {
    const st = streams[sIdx];
    const candidates = [];
    for (let oIdx = 0; oIdx < st.ops.length; oIdx++) {
      const opKey = `${sIdx}:${oIdx}`;
      if (usedOpKeys.has(opKey)) continue;
      const op = st.ops[oIdx];
      if (!op.text || !op.text.trim()) continue;
      if (op.y >= minY && op.y <= maxY && op.x >= minX && op.x <= maxX) {
        candidates.push({ sIdx, oIdx, opKey, op, norm: normalizeMatchText(op.text) });
      }
    }
    if (!candidates.length) continue;

    // Strategy 1: Exact single-op match closest to baseline
    const exactSingle = candidates
      .filter((c) => c.norm.toLowerCase() === targetLower)
      .sort((a, b) => {
        const da = Math.hypot(a.op.x - (edit.baselineX ?? bbox.x), a.op.y - (edit.baselineY ?? bbox.y));
        const db = Math.hypot(b.op.x - (edit.baselineX ?? bbox.x), b.op.y - (edit.baselineY ?? bbox.y));
        return da - db;
      });
    if (exactSingle.length) {
      return { sIdx, matched: [exactSingle[0]] };
    }

    // Strategy 2: Contiguous multi-op sequence matching target text (for lines split across multiple Tj/TJ ops)
    const ordered = candidates.slice().sort((a, b) => {
      if (Math.abs(a.op.y - b.op.y) > fSize * 0.45) return b.op.y - a.op.y;
      return a.op.x - b.op.x;
    });
    for (let i = 0; i < ordered.length; i++) {
      let joined = '';
      const slice = [];
      for (let j = i; j < ordered.length; j++) {
        slice.push(ordered[j]);
        joined = normalizeMatchText(slice.map((c) => c.op.text).join(' '));
        const joinedCompact = normalizeMatchText(slice.map((c) => c.op.text).join(''));
        if (joined.toLowerCase() === targetLower || joinedCompact.toLowerCase() === targetLower) {
          return { sIdx, matched: slice };
        }
        if (joined.length > target.length + 18) break;
      }
    }

    // Strategy 3: Tight spatial match inside bbox with strong alphanumeric overlap (handles ligatures/kerning)
    const tight = ordered.filter(
      (c) =>
        c.op.x >= bbox.x - fSize * 0.8 &&
        c.op.x <= bbox.x + bbox.width + fSize * 0.8 &&
        c.op.y >= bbox.y - fSize * 0.45 &&
        c.op.y <= bbox.y + bbox.height + fSize * 0.45
    );
    if (tight.length) {
      const stripAlpha = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      const tAlpha = stripAlpha(target);
      const tightAlpha = stripAlpha(tight.map((c) => c.op.text).join(''));
      if (tAlpha.length >= 2 && (tightAlpha === tAlpha || (tightAlpha.includes(tAlpha) && tAlpha.length / Math.max(1, tightAlpha.length) >= 0.72))) {
        return { sIdx, matched: tight };
      }
    }
  }
  return null;
}

function getStandardFontEnum(pdfLib, fontFamily, bold, italic) {
  const SF = pdfLib.StandardFonts;
  const fam = String(fontFamily || 'helvetica').toLowerCase();
  if (fam === 'times') {
    if (bold && italic) return SF.TimesRomanBoldItalic;
    if (bold) return SF.TimesRomanBold;
    if (italic) return SF.TimesRomanItalic;
    return SF.TimesRoman;
  }
  if (fam === 'courier') {
    if (bold && italic) return SF.CourierBoldOblique;
    if (bold) return SF.CourierBold;
    if (italic) return SF.CourierOblique;
    return SF.Courier;
  }
  if (bold && italic) return SF.HelveticaBoldOblique;
  if (bold) return SF.HelveticaBold;
  if (italic) return SF.HelveticaOblique;
  return SF.Helvetica;
}

/**
 * Apply genuine existing-text edits (replace or delete) to a PDF buffer.
 * - Never mutates the original buffer.
 * - Rewrites actual PDF content streams / Form XObjects to remove original text operators.
 * - Draws replacement text cleanly at the exact baseline with requested font/size/color/alignment/rotation.
 * - Falls back to local background-color mask ONLY if an operator cannot be matched, and honestly
 *   reports the exact strategy used for every edit in `summary`.
 */
export async function applyExistingTextEditsToPdf(pdfLib, buffer, textEdits = []) {
  const inputCopy = buffer instanceof Uint8Array ? buffer.slice() : new Uint8Array(buffer);
  const doc = await pdfLib.PDFDocument.load(inputCopy, { ignoreEncryption: true });
  const pages = doc.getPages();

  const fontCache = new Map();
  const getFont = async (fontFamily, bold, italic) => {
    const key = `${fontFamily || 'helvetica'}_${bold ? 1 : 0}_${italic ? 1 : 0}`;
    if (!fontCache.has(key)) {
      fontCache.set(key, await doc.embedFont(getStandardFontEnum(pdfLib, fontFamily, bold, italic)));
    }
    return fontCache.get(key);
  };

  // Group edits by pageIndex
  const editsByPage = new Map();
  for (const edit of textEdits) {
    if (!edit || typeof edit.pageIndex !== 'number') continue;
    if (!editsByPage.has(edit.pageIndex)) editsByPage.set(edit.pageIndex, []);
    editsByPage.get(edit.pageIndex).push(edit);
  }

  const summary = {
    total: 0,
    streamRewritten: 0,
    visualReplacementMode: 0,
    fallbackMasked: 0,
    replaced: 0,
    deleted: 0,
    perEdit: [],
  };

  for (const [pageIndex, pageEdits] of editsByPage.entries()) {
    const page = pages[pageIndex];
    if (!page || !pageEdits.length) continue;

    const streams = collectEditableStreamsForPage(pdfLib, doc, page);
    const usedOpKeys = new Set();
    const resolvedEdits = [];

    for (const edit of pageEdits) {
      summary.total++;
      const isDelete = edit.deleted === true || String(edit.newText ?? '').trim().length === 0;
      const forceVisual = edit.mode === 'visual-replace';
      const match = forceVisual ? null : matchEditToStreamOps(edit, streams, usedOpKeys);

      if (match) {
        const targetStream = streams[match.sIdx];
        for (const m of match.matched) {
          usedOpKeys.add(m.opKey);
          const replacement = m.op.op === "'" || m.op.op === '"' ? ' T* ' : '';
          targetStream.replacements.push({
            start: m.op.opStart,
            end: m.op.opEnd,
            replacement,
          });
        }
        summary.streamRewritten++;
        if (isDelete) summary.deleted++;
        else summary.replaced++;
        resolvedEdits.push({ edit, isDelete, strategy: 'content-stream-rewrite' });
        summary.perEdit.push({
          id: edit.id || null,
          pageIndex,
          action: isDelete ? 'delete' : 'replace',
          strategy: 'content-stream-rewrite',
          originalText: edit.originalText,
          newText: isDelete ? '' : String(edit.newText ?? ''),
        });
      } else {
        const strat = forceVisual ? 'visual-replacement-mode' : 'background-mask-fallback';
        if (forceVisual) summary.visualReplacementMode++;
        else summary.fallbackMasked++;
        if (isDelete) summary.deleted++;
        else summary.replaced++;
        resolvedEdits.push({ edit, isDelete, strategy: strat });
        summary.perEdit.push({
          id: edit.id || null,
          pageIndex,
          action: isDelete ? 'delete' : 'replace',
          strategy: strat,
          originalText: edit.originalText,
          newText: isDelete ? '' : String(edit.newText ?? ''),
        });
      }
    }

    // Commit stream rewrites before drawing replacement text via pdf-lib
    for (const st of streams) {
      if (!st.replacements.length) continue;
      const sortedReps = st.replacements.slice().sort((a, b) => b.start - a.start);
      let modified = st.src;
      for (const r of sortedReps) {
        modified = modified.slice(0, r.start) + r.replacement + modified.slice(r.end);
      }
      const newBytes = latin1ToBytes(modified);

      if (st.kind === 'page') {
        const newStream = doc.context.flateStream(newBytes);
        const newRef = doc.context.register(newStream);
        page.node.set(pdfLib.PDFName.of('Contents'), newRef);
      } else if (st.kind === 'xobject' && st.ref && st.formObj?.dict) {
        const newStream = doc.context.flateStream(newBytes);
        // Preserve Form XObject dictionary entries (Type, Subtype, BBox, Matrix, Resources, FormType, Group)
        const preserveKeys = ['Type', 'Subtype', 'BBox', 'Matrix', 'Resources', 'FormType', 'Group', 'StructParents'];
        for (const k of preserveKeys) {
          const val = st.formObj.dict.get(pdfLib.PDFName.of(k));
          if (val) newStream.dict.set(pdfLib.PDFName.of(k), val);
        }
        doc.context.assign(st.ref, newStream);
      }
    }

    // Draw replacement text (and opaque mask ONLY in visual-replacement-mode or when stream matching failed)
    for (const { edit, isDelete, strategy } of resolvedEdits) {
      const bbox = edit.pdfBbox || {
        x: edit.baselineX || 36,
        y: (edit.baselineY || 700) - (edit.fontSize || 12) * 0.25,
        width: 120,
        height: (edit.fontSize || 12) * 1.25,
      };
      const rotDeg = Number(edit.rotation) || 0;

      if (strategy === 'background-mask-fallback' || strategy === 'visual-replacement-mode') {
        page.drawRectangle({
          x: Math.max(0, bbox.x - 1),
          y: Math.max(0, bbox.y - 1),
          width: Math.max(4, bbox.width + 2),
          height: Math.max(4, bbox.height + 2),
          color: hexToPdfRgb(pdfLib, edit.bgColor || '#ffffff'),
          rotate: rotDeg ? pdfLib.degrees(rotDeg) : undefined,
        });
      }

      if (isDelete) continue;

      const fontSize = Math.max(6, Math.min(96, Number(edit.fontSize) || 12));
      const lineHeight = Math.max(0.95, Math.min(2.4, Number(edit.lineHeight) || 1.25));
      const letterSpacing = Math.max(0, Math.min(10, Number(edit.letterSpacing) || 0));
      const font = await getFont(edit.fontFamily, Boolean(edit.bold), Boolean(edit.italic));
      const color = hexToPdfRgb(pdfLib, edit.color || '#0f172a');
      const align = edit.align || 'left';
      const lines = String(edit.newText ?? '').replace(/\r\n/g, '\n').split('\n');
      const baseX = typeof edit.baselineX === 'number' ? edit.baselineX : bbox.x;
      const baseY = typeof edit.baselineY === 'number' ? edit.baselineY : bbox.y + fontSize * 0.22;
      const boxW = Math.max(bbox.width || 0, 20);
      const rad = (rotDeg * Math.PI) / 180;
      const cosR = Math.cos(rad);
      const sinR = Math.sin(rad);

      for (let li = 0; li < lines.length; li++) {
        const safeLine = toWinAnsiSafe(lines[li]);
        if (!safeLine) continue;
        const lineW = font.widthOfTextAtSize(safeLine, fontSize) + Math.max(0, safeLine.length - 1) * letterSpacing;
        let dxAlong = 0;
        if (align === 'center') dxAlong = (boxW - lineW) / 2;
        else if (align === 'right') dxAlong = boxW - lineW;
        const dyDown = li * fontSize * lineHeight;

        const drawX = baseX + dxAlong * cosR + dyDown * sinR;
        const drawY = baseY + dxAlong * sinR - dyDown * cosR;
        let renderedW = lineW;

        if (align === 'justify' && li < lines.length - 1 && boxW > lineW + 6 && safeLine.includes(' ')) {
          const words = safeLine.split(/\s+/).filter(Boolean);
          if (words.length > 1) {
            const wordsW = words.reduce((a, w) => a + font.widthOfTextAtSize(w, fontSize), 0);
            const gap = (boxW - wordsW) / (words.length - 1);
            let curAlong = 0;
            for (const w of words) {
              page.drawText(w, {
                x: baseX + curAlong * cosR + dyDown * sinR,
                y: baseY + curAlong * sinR - dyDown * cosR,
                size: fontSize,
                font,
                color,
                rotate: rotDeg ? pdfLib.degrees(rotDeg) : undefined,
              });
              curAlong += font.widthOfTextAtSize(w, fontSize) + gap;
            }
            renderedW = boxW;
          } else {
            page.drawText(safeLine, { x: drawX, y: drawY, size: fontSize, font, color, rotate: rotDeg ? pdfLib.degrees(rotDeg) : undefined });
          }
        } else if (letterSpacing > 0.05) {
          let curAlong = dxAlong;
          for (let ci = 0; ci < safeLine.length; ci++) {
            const ch = safeLine[ci];
            page.drawText(ch, {
              x: baseX + curAlong * cosR + dyDown * sinR,
              y: baseY + curAlong * sinR - dyDown * cosR,
              size: fontSize,
              font,
              color,
              rotate: rotDeg ? pdfLib.degrees(rotDeg) : undefined,
            });
            curAlong += font.widthOfTextAtSize(ch, fontSize) + letterSpacing;
          }
        } else {
          page.drawText(safeLine, {
            x: drawX,
            y: drawY,
            size: fontSize,
            font,
            color,
            rotate: rotDeg ? pdfLib.degrees(rotDeg) : undefined,
          });
        }

        if (edit.underline && renderedW > 1) {
          const uy = -fontSize * 0.14;
          page.drawLine({
            start: { x: drawX - uy * sinR, y: drawY + uy * cosR },
            end: { x: drawX + renderedW * cosR - uy * sinR, y: drawY + renderedW * sinR + uy * cosR },
            thickness: Math.max(0.7, fontSize * 0.065),
            color,
          });
        }
        if (edit.strikethrough && renderedW > 1) {
          const sy = fontSize * 0.3;
          page.drawLine({
            start: { x: drawX - sy * sinR, y: drawY + sy * cosR },
            end: { x: drawX + renderedW * cosR - sy * sinR, y: drawY + renderedW * sinR + sy * cosR },
            thickness: Math.max(0.7, fontSize * 0.065),
            color,
          });
        }
      }
    }
  }

  const outBytes = await doc.save({ useObjectStreams: false });
  return { bytes: outBytes, summary };
}
