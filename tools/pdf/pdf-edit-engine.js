// PDF Editing & Annotation Engine: watermarks, page numbers, Bates numbering,
// headers/footers, positioned text overlays, and rich visual annotations
// (pen, highlight, underline, strike-through, shapes, fonts/alignment, comments, stamps, signatures, images).

import { hexToPdfRgb, toWinAnsiSafe } from './pdf-shared.js';

function resolveFontKey(pdfLib, family = 'helvetica', bold = false) {
  const fam = String(family || 'helvetica').toLowerCase();
  if (fam === 'times' || fam === 'serif') {
    return bold ? pdfLib.StandardFonts.TimesRomanBold : pdfLib.StandardFonts.TimesRoman;
  }
  if (fam === 'courier' || fam === 'mono') {
    return bold ? pdfLib.StandardFonts.CourierBold : pdfLib.StandardFonts.Courier;
  }
  return bold ? pdfLib.StandardFonts.HelveticaBold : pdfLib.StandardFonts.Helvetica;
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
  const font = await doc.embedFont(resolveFontKey(pdfLib, opts.fontFamily, Boolean(opts.bold)));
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

// Apply rich interactive visual annotations onto PDF content streams (non-destructive overlay stamping).
// Supports: highlight, underline, strike, rect, circle, line, path (freehand pen),
// text (with font family, size, alignment, bold), comment, stamp, and image/drawn signature.
export async function applyVisualAnnotationsToPdf(pdfLib, buffer, annotations = []) {
  if (!annotations.length) throw new Error('Add at least one annotation before exporting.');
  const doc = await pdfLib.PDFDocument.load(buffer);
  const fontCache = new Map();
  const getFont = async (family, bold) => {
    const key = `${family || 'helvetica'}_${bold ? 'b' : 'r'}`;
    if (!fontCache.has(key)) {
      fontCache.set(key, await doc.embedFont(resolveFontKey(pdfLib, family, bold)));
    }
    return fontCache.get(key);
  };
  const font = await getFont('helvetica', false);
  const bold = await getFont('helvetica', true);
  const pages = doc.getPages();

  for (const ann of annotations) {
    const page = pages[ann.pageIndex];
    if (!page) continue;
    const { width, height } = page.getSize();
    const color = hexToPdfRgb(pdfLib, ann.color || '#1d4ed8');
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
        borderColor: color, borderWidth: Number(ann.strokeWidth) || 2,
      };
      if (ann.fillColor) {
        rectOpts.color = hexToPdfRgb(pdfLib, ann.fillColor);
        rectOpts.opacity = Math.max(0.05, Math.min(1, Number(ann.fillOpacity ?? 0.2)));
      }
      page.drawRectangle(rectOpts);
    } else if (ann.type === 'circle') {
      const ellOpts = {
        x: px + pw / 2, y: pdfY + ph / 2, xScale: Math.max(4, Math.abs(pw) / 2), yScale: Math.max(4, Math.abs(ph) / 2),
        borderColor: color, borderWidth: Number(ann.strokeWidth) || 2,
      };
      if (ann.fillColor) {
        ellOpts.color = hexToPdfRgb(pdfLib, ann.fillColor);
        ellOpts.opacity = Math.max(0.05, Math.min(1, Number(ann.fillOpacity ?? 0.2)));
      }
      page.drawEllipse(ellOpts);
    } else if (ann.type === 'line' || ann.type === 'underline' || ann.type === 'strike') {
      const x1 = (ann.x1 ?? ann.x ?? 0) * width;
      const y1 = height - (ann.y1 ?? ann.y ?? 0) * height;
      const x2 = (ann.x2 ?? (ann.x + ann.w)) * width;
      const y2 = height - (ann.y2 ?? ann.y ?? 0) * height;
      page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: Number(ann.strokeWidth) || (ann.type === 'strike' ? 2.2 : 2), color });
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
        page.drawLine({ start: { x: prevX, y: prevY }, end: { x: nx, y: ny }, thickness: sw, color });
        prevX = nx;
        prevY = ny;
        dir *= -1;
      }
    } else if (ann.type === 'link') {
      const url = String(ann.url || '').trim();
      const lw = Math.max(24, pw);
      const lh = Math.max(14, ph);
      // Optional visual link outline/underline so the clickable area is visible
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
      if (url && /^https?:\/\//i.test(url)) {
        const { PDFName, PDFString, PDFArray } = pdfLib;
        const actionRef = doc.context.register(doc.context.obj({
          Type: PDFName.of('Action'),
          S: PDFName.of('URI'),
          URI: PDFString.of(url),
        }));
        const linkAnnot = doc.context.obj({
          Type: PDFName.of('Annot'),
          Subtype: PDFName.of('Link'),
          Rect: [px, pdfY, px + lw, pdfY + lh],
          Border: [0, 0, 0],
          A: actionRef,
        });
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
        });
      }
    } else if (ann.type === 'text') {
      const sz = Math.max(8, Math.min(64, Number(ann.fontSize) || 14));
      const f = await getFont(ann.fontFamily || 'helvetica', Boolean(ann.bold));
      const align = ann.align || 'left';
      const lines = toWinAnsiSafe(ann.text || '').split(/\r?\n/);
      lines.forEach((line, idx) => {
        const tw = f.widthOfTextAtSize(line, sz);
        const drawX =
          align === 'center' ? Math.max(6, px - tw / 2) :
          align === 'right' ? Math.max(6, px - tw) : px;
        page.drawText(line, { x: drawX, y: Math.max(8, height - pyTop - sz - idx * sz * 1.35), size: sz, font: f, color });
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
      const rot = ((Number(ann.rotation) || 0) % 360 + 360) % 360;
      if (rot === 0) {
        page.drawImage(embedded, { x: px, y: pdfY, width: dw, height: dh });
      } else {
        // Rotate around the bounding box center (pdf-lib rotates CCW around bottom-left (x,y))
        const cx = px + dw / 2;
        const cy = pdfY + dh / 2;
        const rad = (-rot * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const rx = cx - (dw / 2) * cos + (dh / 2) * sin;
        const ry = cy - (dw / 2) * sin - (dh / 2) * cos;
        page.drawImage(embedded, { x: rx, y: ry, width: dw, height: dh, rotate: pdfLib.degrees(-rot) });
      }
    }
  }
  return await doc.save({ useObjectStreams: true });
}
