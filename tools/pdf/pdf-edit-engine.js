// PDF Editing & Annotation Engine: watermarks, page numbers, Bates numbering,
// headers/footers, positioned text overlays, and rich visual annotations
// (pen, highlight, underline, strike-through, shapes, fonts/alignment, comments, stamps, signatures, images).

import { hexToPdfRgb, toWinAnsiSafe } from './pdf-shared.js';

function resolveFontKey(pdfLib, family = 'helvetica', bold = false, italic = false) {
  const fam = String(family || 'helvetica').toLowerCase();
  if (fam === 'times' || fam === 'serif') {
    if (bold && italic) return pdfLib.StandardFonts.TimesRomanBoldItalic;
    if (bold) return pdfLib.StandardFonts.TimesRomanBold;
    if (italic) return pdfLib.StandardFonts.TimesRomanItalic;
    return pdfLib.StandardFonts.TimesRoman;
  }
  if (fam === 'courier' || fam === 'mono') {
    if (bold && italic) return pdfLib.StandardFonts.CourierBoldOblique;
    if (bold) return pdfLib.StandardFonts.CourierBold;
    if (italic) return pdfLib.StandardFonts.CourierOblique;
    return pdfLib.StandardFonts.Courier;
  }
  if (bold && italic) return pdfLib.StandardFonts.HelveticaBoldOblique;
  if (bold) return pdfLib.StandardFonts.HelveticaBold;
  if (italic) return pdfLib.StandardFonts.HelveticaOblique;
  return pdfLib.StandardFonts.Helvetica;
}

function drawStyledTextLine(page, pdfLib, { text, x, y, size, font, color, opacity = 1, letterSpacing = 0, boxWidth = 0, align = 'left', justify = false, underline = false, strikethrough = false, rotateDeg = 0 }) {
  const safe = toWinAnsiSafe(text);
  if (!safe) return;
  const rotOpt = rotateDeg ? pdfLib.degrees(rotateDeg) : undefined;
  const measureSpaced = (str) => font.widthOfTextAtSize(str, size) + Math.max(0, str.length - 1) * letterSpacing;
  const lineW = measureSpaced(safe);

  let startX = x;
  if (boxWidth > 0) {
    if (align === 'center') startX = x + (boxWidth - lineW) / 2;
    else if (align === 'right') startX = x + boxWidth - lineW;
  } else {
    if (align === 'center') startX = Math.max(6, x - lineW / 2);
    else if (align === 'right') startX = Math.max(6, x - lineW);
  }

  let renderedWidth = lineW;
  if (justify && boxWidth > lineW + 6 && safe.includes(' ')) {
    const words = safe.split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      const wordsW = words.reduce((acc, w) => acc + measureSpaced(w), 0);
      const extraGap = (boxWidth - wordsW) / (words.length - 1);
      let cursor = x;
      for (const w of words) {
        page.drawText(w, { x: cursor, y, size, font, color, opacity, rotate: rotOpt });
        cursor += measureSpaced(w) + extraGap;
      }
      renderedWidth = boxWidth;
    } else {
      page.drawText(safe, { x: startX, y, size, font, color, opacity, rotate: rotOpt });
    }
  } else if (letterSpacing > 0.05) {
    let cursor = startX;
    for (let i = 0; i < safe.length; i++) {
      const ch = safe[i];
      page.drawText(ch, { x: cursor, y, size, font, color, opacity, rotate: rotOpt });
      cursor += font.widthOfTextAtSize(ch, size) + letterSpacing;
    }
  } else {
    page.drawText(safe, { x: startX, y, size, font, color, opacity, rotate: rotOpt });
  }

  if (underline && renderedWidth > 1) {
    page.drawLine({
      start: { x: startX, y: y - size * 0.14 },
      end: { x: startX + renderedWidth, y: y - size * 0.14 },
      thickness: Math.max(0.7, size * 0.065),
      color,
      opacity,
    });
  }
  if (strikethrough && renderedWidth > 1) {
    page.drawLine({
      start: { x: startX, y: y + size * 0.3 },
      end: { x: startX + renderedWidth, y: y + size * 0.3 },
      thickness: Math.max(0.7, size * 0.065),
      color,
      opacity,
    });
  }
}

export async function addWatermarkToPdf(pdfLib, buffer, opts = {}) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const pages = doc.getPages();
  const opacity = Math.max(0.05, Math.min(1, Number(opts.opacity ?? 0.25)));

  if (opts.mode === 'image' && opts.imageBytes) {
    const embedded =
      opts.imageMime === 'image/png'
        ? await doc.embedPng(opts.imageBytes)
        : await doc.embedJpg(opts.imageBytes);
    const scaleRatio = Math.max(0.1, Math.min(0.9, Number(opts.imageScale ?? 0.35)));
    for (const page of pages) {
      const { width, height } = page.getSize();
      const targetW = width * scaleRatio;
      const targetH = (embedded.height / embedded.width) * targetW;
      page.drawImage(embedded, {
        x: (width - targetW) / 2,
        y: (height - targetH) / 2,
        width: targetW,
        height: targetH,
        opacity,
      });
    }
  } else {
    const text = toWinAnsiSafe(String(opts.text || '').trim());
    if (!text) throw new Error('Enter watermark text or select an image watermark.');
    const font = await doc.embedFont(pdfLib.StandardFonts.HelveticaBold);
    const fontSize = Math.max(12, Math.min(120, Number(opts.fontSize ?? 42)));
    const angle = Number(opts.angle ?? 35);
    const color = hexToPdfRgb(pdfLib, opts.color || '#64748b');
    const textWidth = font.widthOfTextAtSize(text, fontSize);

    for (const page of pages) {
      const { width, height } = page.getSize();
      if (opts.tiled) {
        for (let y = 80; y < height; y += Math.max(150, fontSize * 3.8)) {
          for (let x = 40; x < width; x += Math.max(200, textWidth + 70)) {
            page.drawText(text, { x, y, size: fontSize * 0.72, font, color, opacity, rotate: pdfLib.degrees(angle) });
          }
        }
      } else {
        const rad = (angle * Math.PI) / 180;
        const cx = width / 2 - (textWidth / 2) * Math.cos(rad);
        const cy = height / 2 - (textWidth / 2) * Math.sin(rad);
        page.drawText(text, { x: cx, y: cy, size: fontSize, font, color, opacity, rotate: pdfLib.degrees(angle) });
      }
    }
  }
  return await doc.save({ useObjectStreams: true });
}

export async function addPageNumbersToPdf(pdfLib, buffer, opts = {}) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const startNum = Math.max(1, Number(opts.startNum ?? 1));
  const fontSize = Math.max(8, Math.min(28, Number(opts.fontSize ?? 11)));
  const margin = Math.max(10, Math.min(72, Number(opts.margin ?? 22)));
  const color = hexToPdfRgb(pdfLib, opts.color || '#334155');
  const pos = opts.position || 'bottom-center';
  const format = opts.format || 'n_of_total';
  const skipFirst = Boolean(opts.skipFirst);

  pages.forEach((page, i) => {
    if (skipFirst && i === 0) return;
    const n = startNum + i;
    const totalAdj = startNum + total - 1;
    const label =
      format === 'n' ? `${n}` :
      format === 'page_n' ? `Page ${n}` :
      format === 'page_n_of_total' ? `Page ${n} of ${totalAdj}` :
      `${n} / ${totalAdj}`;
    const { width, height } = page.getSize();
    const tw = font.widthOfTextAtSize(label, fontSize);
    const x = pos.endsWith('left') ? margin : pos.endsWith('right') ? width - margin - tw : (width - tw) / 2;
    const y = pos.startsWith('top') ? height - margin - fontSize : margin;
    page.drawText(label, { x, y, size: fontSize, font, color });
  });
  return await doc.save({ useObjectStreams: true });
}

export async function addBatesNumberingToPdf(pdfLib, buffer, opts = {}) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const font = await doc.embedFont(pdfLib.StandardFonts.CourierBold);
  const pages = doc.getPages();
  const prefix = toWinAnsiSafe(String(opts.prefix ?? 'DOC-'));
  const suffix = toWinAnsiSafe(String(opts.suffix ?? ''));
  const startNum = Math.max(0, Number(opts.startNum ?? 1));
  const digits = Math.max(1, Math.min(10, Number(opts.digits ?? 6)));
  const fontSize = Math.max(8, Math.min(24, Number(opts.fontSize ?? 10)));
  const margin = Math.max(10, Math.min(72, Number(opts.margin ?? 24)));
  const color = hexToPdfRgb(pdfLib, opts.color || '#0f172a');
  const pos = opts.position || 'bottom-right';
  const labels = [];

  pages.forEach((page, i) => {
    const seq = String(startNum + i).padStart(digits, '0');
    const label = `${prefix}${seq}${suffix}`;
    labels.push(label);
    const { width, height } = page.getSize();
    const tw = font.widthOfTextAtSize(label, fontSize);
    const x = pos.endsWith('left') ? margin : pos.endsWith('right') ? width - margin - tw : (width - tw) / 2;
    const y = pos.startsWith('top') ? height - margin - fontSize : margin;
    page.drawRectangle({ x: x - 4, y: y - 3, width: tw + 8, height: fontSize + 6, color: pdfLib.rgb(1, 1, 1), opacity: 0.85 });
    page.drawText(label, { x, y, size: fontSize, font, color });
  });
  return { bytes: await doc.save({ useObjectStreams: true }), labels, pageCount: pages.length };
}

export async function addHeaderFooterToPdf(pdfLib, buffer, opts = {}) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
  const pages = doc.getPages();
  const fontSize = Math.max(8, Math.min(22, Number(opts.fontSize ?? 10)));
  const marginX = 36;
  const marginY = 22;
  const color = hexToPdfRgb(pdfLib, opts.color || '#475569');
  const ruleColor = hexToPdfRgb(pdfLib, '#cbd5e1');
  const skipFirst = Boolean(opts.skipFirst);
  const drawRules = Boolean(opts.drawRules);

  const hasHeader = Boolean(opts.headerLeft || opts.headerCenter || opts.headerRight);
  const hasFooter = Boolean(opts.footerLeft || opts.footerCenter || opts.footerRight);
  if (!hasHeader && !hasFooter) throw new Error('Enter at least one header or footer field.');

  const resolveTokens = (txt, idx) =>
    toWinAnsiSafe(
      String(txt || '')
        .replace(/\{page\}/gi, String(idx + 1))
        .replace(/\{total\}/gi, String(pages.length))
        .replace(/\{date\}/gi, new Date().toLocaleDateString())
    );

  pages.forEach((page, idx) => {
    if (skipFirst && idx === 0) return;
    const { width, height } = page.getSize();

    if (hasHeader) {
      const y = height - marginY - fontSize;
      const hl = resolveTokens(opts.headerLeft, idx);
      const hc = resolveTokens(opts.headerCenter, idx);
      const hr = resolveTokens(opts.headerRight, idx);
      if (hl) page.drawText(hl, { x: marginX, y, size: fontSize, font, color });
      if (hc) page.drawText(hc, { x: (width - font.widthOfTextAtSize(hc, fontSize)) / 2, y, size: fontSize, font, color });
      if (hr) page.drawText(hr, { x: width - marginX - font.widthOfTextAtSize(hr, fontSize), y, size: fontSize, font, color });
      if (drawRules) {
        page.drawLine({ start: { x: marginX, y: y - 5 }, end: { x: width - marginX, y: y - 5 }, thickness: 0.6, color: ruleColor });
      }
    }
    if (hasFooter) {
      const y = marginY;
      const fl = resolveTokens(opts.footerLeft, idx);
      const fc = resolveTokens(opts.footerCenter, idx);
      const fr = resolveTokens(opts.footerRight, idx);
      if (fl) page.drawText(fl, { x: marginX, y, size: fontSize, font, color });
      if (fc) page.drawText(fc, { x: (width - font.widthOfTextAtSize(fc, fontSize)) / 2, y, size: fontSize, font, color });
      if (fr) page.drawText(fr, { x: width - marginX - font.widthOfTextAtSize(fr, fontSize), y, size: fontSize, font, color });
      if (drawRules) {
        page.drawLine({ start: { x: marginX, y: y + fontSize + 5 }, end: { x: width - marginX, y: y + fontSize + 5 }, thickness: 0.6, color: ruleColor });
      }
    }
  });
  return await doc.save({ useObjectStreams: true });
}

export async function addTextOverlayToPdf(pdfLib, buffer, opts = {}) {
  const text = toWinAnsiSafe(String(opts.text || '').trim());
  if (!text) throw new Error('Enter text to place on the PDF.');
  const doc = await pdfLib.PDFDocument.load(buffer);
  const font = await doc.embedFont(resolveFontKey(pdfLib, opts.fontFamily, Boolean(opts.bold), Boolean(opts.italic)));
  const pages = doc.getPages();
  const targetPages =
    opts.applyAll
      ? pages
      : [pages[Math.max(0, Math.min(pages.length - 1, (Number(opts.pageNum) || 1) - 1))]];
  const fontSize = Math.max(8, Math.min(72, Number(opts.fontSize ?? 14)));
  const color = hexToPdfRgb(pdfLib, opts.color || '#0f172a');
  const align = opts.align || 'left';
  const x = Math.max(0, Number(opts.x ?? 48));
  const yFromTop = Math.max(0, Number(opts.yFromTop ?? 64));

  for (const page of targetPages) {
    const { width, height } = page.getSize();
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      const y = Math.max(12, height - yFromTop - fontSize - i * (fontSize * 1.35));
      const tw = font.widthOfTextAtSize(line, fontSize);
      const drawX =
        align === 'center' ? Math.max(8, (width - tw) / 2) :
        align === 'right' ? Math.max(8, width - x - tw) : x;
      page.drawText(line, { x: drawX, y, size: fontSize, font, color });
    });
  }
  return await doc.save({ useObjectStreams: true });
}

// Apply rich interactive visual annotations onto PDF content streams.
// Supports: highlight, underline, strike, squiggly, rect, circle, line, arrow, callout,
// polygon, cloud, measure, path (freehand pen), text (rich styles + box bg/border),
// comment, stamp, link (/URI & internal /GoTo), and image/signature (with rotation, opacity, flip).
export async function applyVisualAnnotationsToPdf(pdfLib, buffer, annotations = []) {
  if (!annotations.length) throw new Error('Add at least one annotation before exporting.');
  const doc = await pdfLib.PDFDocument.load(buffer);
  const fontCache = new Map();
  const getFont = async (family, bold, italic = false) => {
    const key = `${family || 'helvetica'}_${bold ? 'b' : 'r'}_${italic ? 'i' : 'n'}`;
    if (!fontCache.has(key)) {
      fontCache.set(key, await doc.embedFont(resolveFontKey(pdfLib, family, bold, italic)));
    }
    return fontCache.get(key);
  };
  const font = await getFont('helvetica', false, false);
  const bold = await getFont('helvetica', true, false);
  const pages = doc.getPages();

  for (const ann of annotations) {
    const page = pages[ann.pageIndex];
    if (!page) continue;
    const { width, height } = page.getSize();
    const color = hexToPdfRgb(pdfLib, ann.color || '#1d4ed8');
    const opacity = Math.max(0.05, Math.min(1, Number(ann.opacity ?? 1)));
    const px = (ann.x || 0) * width;
    const pyTop = (ann.y || 0) * height;
    const pw = (ann.w || 0) * width;
    const ph = (ann.h || 0) * height;
    const pdfY = height - pyTop - ph;

    if (ann.type === 'highlight') {
      const op = Math.max(0.1, Math.min(0.85, Number(ann.opacity ?? 0.35)));
      page.drawRectangle({ x: px, y: pdfY, width: Math.max(4, pw), height: Math.max(4, ph), color, opacity: op });
    } else if (ann.type === 'rect') {
      const rectOpts = {
        x: px, y: pdfY, width: Math.max(4, pw), height: Math.max(4, ph),
        borderColor: color, borderWidth: Number(ann.strokeWidth) || 2, borderOpacity: opacity,
      };
      if (ann.fillColor) {
        rectOpts.color = hexToPdfRgb(pdfLib, ann.fillColor);
        rectOpts.opacity = Math.max(0.05, Math.min(1, Number(ann.fillOpacity ?? 0.2)));
      }
      page.drawRectangle(rectOpts);
    } else if (ann.type === 'circle') {
      const ellOpts = {
        x: px + pw / 2, y: pdfY + ph / 2, xScale: Math.max(4, Math.abs(pw) / 2), yScale: Math.max(4, Math.abs(ph) / 2),
        borderColor: color, borderWidth: Number(ann.strokeWidth) || 2, borderOpacity: opacity,
      };
      if (ann.fillColor) {
        ellOpts.color = hexToPdfRgb(pdfLib, ann.fillColor);
        ellOpts.opacity = Math.max(0.05, Math.min(1, Number(ann.fillOpacity ?? 0.2)));
      }
      page.drawEllipse(ellOpts);
    } else if (ann.type === 'cloud') {
      // Scalloped cloud border around bounding rectangle
      const sw = Number(ann.strokeWidth) || 2;
      const wBox = Math.max(16, pw);
      const hBox = Math.max(16, ph);
      if (ann.fillColor) {
        page.drawRectangle({
          x: px, y: pdfY, width: wBox, height: hBox,
          color: hexToPdfRgb(pdfLib, ann.fillColor),
          opacity: Math.max(0.05, Math.min(1, Number(ann.fillOpacity ?? 0.16))),
        });
      }
      const step = 14;
      const drawEdgeBumps = (x1, y1, x2, y2, nx, ny) => {
        const dist = Math.hypot(x2 - x1, y2 - y1);
        const segs = Math.max(2, Math.round(dist / step));
        for (let i = 0; i < segs; i++) {
          const t0 = i / segs;
          const t1 = (i + 1) / segs;
          const tm = (t0 + t1) / 2;
          const ax = x1 + (x2 - x1) * t0;
          const ay = y1 + (y2 - y1) * t0;
          const bx = x1 + (x2 - x1) * t1;
          const by = y1 + (y2 - y1) * t1;
          const mx = x1 + (x2 - x1) * tm + nx * 5.5;
          const my = y1 + (y2 - y1) * tm + ny * 5.5;
          page.drawLine({ start: { x: ax, y: ay }, end: { x: mx, y: my }, thickness: sw, color, opacity });
          page.drawLine({ start: { x: mx, y: my }, end: { x: bx, y: by }, thickness: sw, color, opacity });
        }
      };
      drawEdgeBumps(px, pdfY + hBox, px + wBox, pdfY + hBox, 0, 1);
      drawEdgeBumps(px + wBox, pdfY + hBox, px + wBox, pdfY, 1, 0);
      drawEdgeBumps(px + wBox, pdfY, px, pdfY, 0, -1);
      drawEdgeBumps(px, pdfY, px, pdfY + hBox, -1, 0);
    } else if (ann.type === 'polygon' && Array.isArray(ann.points) && ann.points.length >= 3) {
      const sw = Number(ann.strokeWidth) || 2;
      for (let i = 0; i < ann.points.length; i++) {
        const p0 = ann.points[i];
        const p1 = ann.points[(i + 1) % ann.points.length];
        page.drawLine({
          start: { x: p0.x * width, y: height - p0.y * height },
          end: { x: p1.x * width, y: height - p1.y * height },
          thickness: sw,
          color,
          opacity,
        });
      }
    } else if (ann.type === 'arrow') {
      const x1 = (ann.x1 ?? ann.x ?? 0) * width;
      const y1 = height - (ann.y1 ?? ann.y ?? 0) * height;
      const x2 = (ann.x2 ?? (ann.x + ann.w)) * width;
      const y2 = height - (ann.y2 ?? ann.y ?? 0) * height;
      const sw = Number(ann.strokeWidth) || 2.2;
      page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: sw, color, opacity });
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(9, sw * 4.5);
      const a1 = ang + Math.PI * 0.82;
      const a2 = ang - Math.PI * 0.82;
      page.drawLine({ start: { x: x2, y: y2 }, end: { x: x2 + Math.cos(a1) * headLen, y: y2 + Math.sin(a1) * headLen }, thickness: sw, color, opacity });
      page.drawLine({ start: { x: x2, y: y2 }, end: { x: x2 + Math.cos(a2) * headLen, y: y2 + Math.sin(a2) * headLen }, thickness: sw, color, opacity });
    } else if (ann.type === 'measure') {
      const x1 = (ann.x1 ?? ann.x ?? 0) * width;
      const y1 = height - (ann.y1 ?? ann.y ?? 0) * height;
      const x2 = (ann.x2 ?? (ann.x + ann.w)) * width;
      const y2 = height - (ann.y2 ?? ann.y ?? 0) * height;
      const sw = Number(ann.strokeWidth) || 1.6;
      const distPt = Math.hypot(x2 - x1, y2 - y1);
      const unit = ann.unit || 'mm';
      const val = unit === 'in' ? `${(distPt / 72).toFixed(2)} in`
        : unit === 'pt' ? `${distPt.toFixed(1)} pt`
        : `${((distPt / 72) * 25.4).toFixed(1)} mm`;
      page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: sw, color, opacity });
      // End ticks perpendicular to line
      const ang = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2;
      const tick = 5;
      page.drawLine({ start: { x: x1 - Math.cos(ang) * tick, y: y1 - Math.sin(ang) * tick }, end: { x: x1 + Math.cos(ang) * tick, y: y1 + Math.sin(ang) * tick }, thickness: sw, color, opacity });
      page.drawLine({ start: { x: x2 - Math.cos(ang) * tick, y: y2 - Math.sin(ang) * tick }, end: { x: x2 + Math.cos(ang) * tick, y: y2 + Math.sin(ang) * tick }, thickness: sw, color, opacity });
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const tw = bold.widthOfTextAtSize(val, 9);
      page.drawRectangle({ x: mx - tw / 2 - 4, y: my + 4, width: tw + 8, height: 14, color: pdfLib.rgb(1, 1, 1), borderColor: color, borderWidth: 0.7, opacity: 0.94 });
      page.drawText(val, { x: mx - tw / 2, y: my + 7.5, size: 9, font: bold, color });
    } else if (ann.type === 'callout') {
      const tipX = (ann.x1 ?? ann.x ?? 0) * width;
      const tipY = height - (ann.y1 ?? ann.y ?? 0) * height;
      const boxX = (ann.x2 ?? ((ann.x || 0) + 0.08)) * width;
      const boxTopY = height - (ann.y2 ?? Math.max(0.05, (ann.y || 0) - 0.06)) * height;
      const txt = toWinAnsiSafe(ann.text || 'Callout note');
      const sz = Math.max(8, Math.min(20, Number(ann.fontSize) || 10));
      const lines = txt.split(/\r?\n/);
      const maxLineW = Math.max(84, ...lines.map((l) => font.widthOfTextAtSize(l, sz) + 18));
      const boxW = Math.min(240, maxLineW);
      const boxH = Math.max(24, lines.length * (sz * 1.35) + 12);
      const boxY = Math.max(8, boxTopY - boxH);
      // Leader line + arrow at tip
      page.drawLine({ start: { x: boxX, y: boxY + boxH / 2 }, end: { x: tipX, y: tipY }, thickness: Number(ann.strokeWidth) || 1.6, color, opacity });
      const ang = Math.atan2(tipY - (boxY + boxH / 2), tipX - boxX);
      page.drawLine({ start: { x: tipX, y: tipY }, end: { x: tipX + Math.cos(ang + 2.6) * 8, y: tipY + Math.sin(ang + 2.6) * 8 }, thickness: 1.5, color, opacity });
      page.drawLine({ start: { x: tipX, y: tipY }, end: { x: tipX + Math.cos(ang - 2.6) * 8, y: tipY + Math.sin(ang - 2.6) * 8 }, thickness: 1.5, color, opacity });
      page.drawRectangle({
        x: boxX, y: boxY, width: boxW, height: boxH,
        color: hexToPdfRgb(pdfLib, ann.fillColor || '#fffbeb'),
        borderColor: color,
        borderWidth: 1.2,
        opacity: 0.96,
      });
      lines.forEach((l, li) => {
        page.drawText(l.slice(0, 48), { x: boxX + 8, y: boxY + boxH - sz - 5 - li * sz * 1.35, size: sz, font, color: pdfLib.rgb(0.1, 0.14, 0.22) });
      });
    } else if (ann.type === 'line' || ann.type === 'underline' || ann.type === 'strike') {
      const x1 = (ann.x1 ?? ann.x ?? 0) * width;
      const y1 = height - (ann.y1 ?? ann.y ?? 0) * height;
      const x2 = (ann.x2 ?? (ann.x + ann.w)) * width;
      const y2 = height - (ann.y2 ?? ann.y ?? 0) * height;
      page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: Number(ann.strokeWidth) || (ann.type === 'strike' ? 2.2 : 2), color, opacity });
    } else if (ann.type === 'squiggly') {
      const x1 = (ann.x1 ?? ann.x ?? 0) * width;
      const y1 = height - (ann.y1 ?? ann.y ?? 0) * height;
      const x2 = (ann.x2 ?? (ann.x + ann.w)) * width;
      const sw = Number(ann.strokeWidth) || 1.6;
      const startX = Math.min(x1, x2);
      const endX = Math.max(x1, x2);
      const step = 4;
      const amp = 2.2;
      let prevX = startX;
      let prevY = y1;
      let dir = 1;
      for (let cx = startX + step; cx <= endX + step * 0.5; cx += step) {
        const nx = Math.min(cx, endX);
        const ny = y1 + dir * amp;
        page.drawLine({ start: { x: prevX, y: prevY }, end: { x: nx, y: ny }, thickness: sw, color, opacity });
        prevX = nx;
        prevY = ny;
        dir *= -1;
      }
    } else if (ann.type === 'link') {
      const url = String(ann.url || '').trim();
      const targetPage = ann.linkKind === 'page' ? Math.max(1, Math.min(pages.length, Number(ann.targetPage) || 1)) : null;
      const lw = Math.max(24, pw);
      const lh = Math.max(14, ph);
      page.drawRectangle({
        x: px,
        y: pdfY,
        width: lw,
        height: lh,
        borderColor: color,
        borderWidth: 0.9,
        color,
        opacity: 0.08,
        borderOpacity: 0.7,
      });
      const { PDFName, PDFString, PDFArray } = pdfLib;
      let linkAnnot = null;
      if (targetPage != null) {
        const dest = PDFArray.withContext(doc.context);
        dest.push(pages[targetPage - 1].ref);
        dest.push(PDFName.of('Fit'));
        linkAnnot = doc.context.obj({
          Type: PDFName.of('Annot'),
          Subtype: PDFName.of('Link'),
          Rect: [px, pdfY, px + lw, pdfY + lh],
          Border: [0, 0, 0],
          Dest: dest,
        });
      } else if (url && /^https?:\/\//i.test(url)) {
        const actionRef = doc.context.register(doc.context.obj({
          Type: PDFName.of('Action'),
          S: PDFName.of('URI'),
          URI: PDFString.of(url),
        }));
        linkAnnot = doc.context.obj({
          Type: PDFName.of('Annot'),
          Subtype: PDFName.of('Link'),
          Rect: [px, pdfY, px + lw, pdfY + lh],
          Border: [0, 0, 0],
          A: actionRef,
        });
      }
      if (linkAnnot) {
        const linkRef = doc.context.register(linkAnnot);
        const existingAnnots = page.node.lookup(PDFName.of('Annots'));
        if (existingAnnots instanceof PDFArray) {
          existingAnnots.push(linkRef);
        } else {
          page.node.set(PDFName.of('Annots'), doc.context.obj([linkRef]));
        }
      }
    } else if (ann.type === 'path' && Array.isArray(ann.points) && ann.points.length > 1) {
      const sw = Number(ann.strokeWidth) || 2.2;
      for (let i = 1; i < ann.points.length; i++) {
        const p0 = ann.points[i - 1];
        const p1 = ann.points[i];
        page.drawLine({
          start: { x: p0.x * width, y: height - p0.y * height },
          end: { x: p1.x * width, y: height - p1.y * height },
          thickness: sw,
          color,
          opacity,
        });
      }
    } else if (ann.type === 'text') {
      const sz = Math.max(8, Math.min(72, Number(ann.fontSize) || 14));
      const f = await getFont(ann.fontFamily || 'helvetica', Boolean(ann.bold), Boolean(ann.italic));
      const align = ann.align || 'left';
      const lineHeight = Math.max(1.0, Math.min(2.5, Number(ann.lineHeight) || 1.35));
      const letterSpacing = Math.max(0, Math.min(10, Number(ann.letterSpacing) || 0));
      const lines = toWinAnsiSafe(ann.text || '').split(/\r?\n/);
      const pad = ann.bgColor || ann.borderColor ? 6 : 0;
      const computedW = Math.max(40, ...lines.map((l) => f.widthOfTextAtSize(l, sz) + Math.max(0, l.length - 1) * letterSpacing));
      const boxW = pw > 20 ? pw : computedW + pad * 2;
      const boxH = Math.max(sz * lineHeight * lines.length + pad * 2, ph > 12 ? ph : 0);

      if (ann.bgColor || ann.borderColor) {
        const bOpts = {
          x: px,
          y: Math.max(6, height - pyTop - boxH),
          width: boxW,
          height: boxH,
          opacity: Math.max(0.1, Math.min(1, Number(ann.bgOpacity ?? 0.94))),
        };
        if (ann.bgColor) bOpts.color = hexToPdfRgb(pdfLib, ann.bgColor);
        if (ann.borderColor) {
          bOpts.borderColor = hexToPdfRgb(pdfLib, ann.borderColor);
          bOpts.borderWidth = Number(ann.borderWidth) || 1;
        }
        page.drawRectangle(bOpts);
      }

      lines.forEach((line, idx) => {
        const y = Math.max(8, height - pyTop - pad - sz - idx * sz * lineHeight);
        drawStyledTextLine(page, pdfLib, {
          text: line,
          x: px + pad,
          y,
          size: sz,
          font: f,
          color,
          opacity,
          letterSpacing,
          boxWidth: pw > 20 ? (boxW - pad * 2) : (ann.bgColor || ann.borderColor ? boxW - pad * 2 : 0),
          align,
          justify: align === 'justify' && idx < lines.length - 1,
          underline: Boolean(ann.underline),
          strikethrough: Boolean(ann.strikethrough),
          rotateDeg: Number(ann.rotation) || 0,
        });
      });
    } else if (ann.type === 'comment') {
      const txt = toWinAnsiSafe(ann.text || 'Comment');
      const sz = 9.5;
      const boxW = Math.min(220, Math.max(110, font.widthOfTextAtSize(txt, sz) + 18));
      const boxH = 26;
      const by = Math.max(8, height - pyTop - boxH);
      page.drawRectangle({ x: px, y: by, width: boxW, height: boxH, color: pdfLib.rgb(1, 0.98, 0.8), borderColor: pdfLib.rgb(0.85, 0.56, 0.02), borderWidth: 1 });
      page.drawText(txt.slice(0, 44), { x: px + 8, y: by + 8, size: sz, font, color: pdfLib.rgb(0.28, 0.2, 0.04) });
    } else if (ann.type === 'stamp') {
      const label = toWinAnsiSafe(String(ann.text || 'APPROVED').toUpperCase());
      const sz = 16;
      const tw = bold.widthOfTextAtSize(label, sz);
      const boxW = tw + 24;
      const boxH = 30;
      const by = Math.max(8, height - pyTop - boxH);
      page.drawRectangle({ x: px, y: by, width: boxW, height: boxH, borderColor: color, borderWidth: 2.2, opacity: 0.9 });
      page.drawRectangle({ x: px + 3, y: by + 3, width: boxW - 6, height: boxH - 6, borderColor: color, borderWidth: 0.7, opacity: 0.8 });
      page.drawText(label, { x: px + 12, y: by + 9, size: sz, font: bold, color, opacity: 0.92 });
    } else if (ann.type === 'image' && ann.imageBytes) {
      const embedded = ann.imageMime === 'image/jpeg' ? await doc.embedJpg(ann.imageBytes) : await doc.embedPng(ann.imageBytes);
      const dw = Math.max(20, pw);
      const dh = Math.max(12, ph);
      const imgOp = Math.max(0.05, Math.min(1, Number(ann.opacity ?? 1)));
      const rot = ((Number(ann.rotation) || 0) % 360 + 360) % 360;
      const flipH = Boolean(ann.flipH);
      const flipV = Boolean(ann.flipV);
      const drawW = flipH ? -dw : dw;
      const drawH = flipV ? -dh : dh;
      const baseX = flipH ? px + dw : px;
      const baseY = flipV ? pdfY + dh : pdfY;

      if (rot === 0) {
        page.drawImage(embedded, { x: baseX, y: baseY, width: drawW, height: drawH, opacity: imgOp });
      } else {
        const cx = px + dw / 2;
        const cy = pdfY + dh / 2;
        const rad = (-rot * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const rx = cx - (drawW / 2) * cos + (drawH / 2) * sin;
        const ry = cy - (drawW / 2) * sin - (drawH / 2) * cos;
        page.drawImage(embedded, { x: rx, y: ry, width: drawW, height: drawH, opacity: imgOp, rotate: pdfLib.degrees(-rot) });
      }
    }
  }
  return await doc.save({ useObjectStreams: true });
}

