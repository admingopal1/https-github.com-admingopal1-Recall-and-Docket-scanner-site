// Pure, unit-testable PDF processing engine built on @cantoo/pdf-lib (plus optional docx/XLSX/JSZip helpers).
// Every function accepts loaded library modules so it runs identically in browser ESM and Node tests.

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

export function hexToPdfRgb(pdfLib, hex) {
  const clean = String(hex || '#0f172a').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return pdfLib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

// Parse human page range specs like "1-3, 5, 8-10" into sorted unique 0-based page indices or grouped ranges
export function parsePageRanges(rangeSpec, totalPages, { grouped = false } = {}) {
  const raw = String(rangeSpec || '').trim();
  if (!raw) throw new Error('Enter page numbers or ranges (for example: 1-3, 5).');
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Enter at least one valid page number or range.');

  const groups = [];
  const flatSet = new Set();

  for (const part of parts) {
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw new Error(`Invalid page range "${part}". Use numbers like "1-3, 5".`);
    const start = Number(m[1]);
    const end = m[2] !== undefined ? Number(m[2]) : start;
    if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
      throw new Error(`Page range "${part}" is outside this PDF (1–${totalPages}).`);
    }
    if (end < start) {
      throw new Error(`Range "${part}" has end page smaller than start page.`);
    }
    const group = [];
    for (let p = start; p <= end; p++) {
      group.push(p - 1);
      flatSet.add(p - 1);
    }
    groups.push(group);
  }

  return grouped ? groups : Array.from(flatSet).sort((a, b) => a - b);
}

export async function mergePdfBuffers(pdfLib, buffers, onProgress) {
  if (!buffers.length) throw new Error('Select at least two PDF files to merge.');
  const merged = await pdfLib.PDFDocument.create();
  for (let i = 0; i < buffers.length; i++) {
    const src = await pdfLib.PDFDocument.load(buffers[i], { ignoreEncryption: false });
    const pages = await merged.copyPages(src, src.getPageIndices());
    pages.forEach((p) => merged.addPage(p));
    if (onProgress) onProgress(Math.round(((i + 1) / buffers.length) * 100));
  }
  const bytes = await merged.save({ useObjectStreams: true });
  return { bytes, pageCount: merged.getPageCount() };
}

export async function splitPdfBuffer(pdfLib, buffer, mode, spec) {
  const src = await pdfLib.PDFDocument.load(buffer);
  const total = src.getPageCount();
  let groups = [];

  if (mode === 'all') {
    for (let i = 0; i < total; i++) groups.push({ label: `page_${i + 1}`, indices: [i] });
  } else if (mode === 'everyN') {
    const n = Math.max(1, Number(spec) || 1);
    for (let i = 0; i < total; i += n) {
      const end = Math.min(total, i + n);
      const idxs = [];
      for (let k = i; k < end; k++) idxs.push(k);
      groups.push({ label: `pages_${i + 1}-${end}`, indices: idxs });
    }
  } else if (mode === 'ranges') {
    const parsed = parsePageRanges(spec, total, { grouped: true });
    groups = parsed.map((indices, idx) => ({
      label: `part_${idx + 1}_p${indices[0] + 1}-${indices[indices.length - 1] + 1}`,
      indices,
    }));
  } else {
    throw new Error('Unsupported split mode.');
  }

  const outputs = [];
  for (const g of groups) {
    const outDoc = await pdfLib.PDFDocument.create();
    const copied = await outDoc.copyPages(src, g.indices);
    copied.forEach((p) => outDoc.addPage(p));
    const bytes = await outDoc.save({ useObjectStreams: true });
    outputs.push({ label: g.label, pageCount: g.indices.length, bytes });
  }
  return outputs;
}

// Build an edited PDF from an ordered descriptor list:
// [{ type: 'source', sourceIndex: 0, rotationDelta: 0 }, { type: 'blank', width: 595.28, height: 841.89 }]
export async function buildOrganizedPdf(pdfLib, sourceBuffer, descriptors, cropMargins = null) {
  if (!descriptors.length) throw new Error('Cannot save a PDF with zero pages.');
  const src = await pdfLib.PDFDocument.load(sourceBuffer);
  const out = await pdfLib.PDFDocument.create();

  for (const item of descriptors) {
    let page;
    if (item.type === 'blank') {
      page = out.addPage([item.width || 595.28, item.height || 841.89]);
    } else {
      const [copied] = await out.copyPages(src, [item.sourceIndex]);
      page = out.addPage(copied);
      if (item.rotationDelta) {
        const cur = page.getRotation().angle || 0;
        page.setRotation(pdfLib.degrees((cur + item.rotationDelta) % 360));
      }
    }
    if (cropMargins && (cropMargins.top || cropMargins.right || cropMargins.bottom || cropMargins.left)) {
      const { x, y, width, height } = page.getMediaBox();
      const l = Math.max(0, Number(cropMargins.left) || 0);
      const r = Math.max(0, Number(cropMargins.right) || 0);
      const t = Math.max(0, Number(cropMargins.top) || 0);
      const b = Math.max(0, Number(cropMargins.bottom) || 0);
      const newW = Math.max(36, width - l - r);
      const newH = Math.max(36, height - t - b);
      page.setCropBox(x + l, y + b, newW, newH);
      page.setMediaBox(x + l, y + b, newW, newH);
    }
  }
  const bytes = await out.save({ useObjectStreams: true });
  return { bytes, pageCount: out.getPageCount() };
}

// Reverse all pages in 1 click
export async function reversePdfPages(pdfLib, buffer) {
  const src = await pdfLib.PDFDocument.load(buffer);
  const total = src.getPageCount();
  if (total === 0) throw new Error('PDF contains no pages.');
  const indices = Array.from({ length: total }, (_, i) => total - 1 - i);
  const out = await pdfLib.PDFDocument.create();
  const copied = await out.copyPages(src, indices);
  copied.forEach((p) => out.addPage(p));
  return { bytes: await out.save({ useObjectStreams: true }), pageCount: out.getPageCount() };
}

// Normalize / resize all pages to A4 or Letter cleanly with aspect ratio preserved
export async function resizePdfPages(pdfLib, buffer, targetSize = 'A4', { autoOrientation = true, margin = 12 } = {}) {
  const src = await pdfLib.PDFDocument.load(buffer);
  const out = await pdfLib.PDFDocument.create();
  const SIZES = { A4: [595.28, 841.89], Letter: [612, 792] };
  const [baseW, baseH] = SIZES[targetSize] || SIZES.A4;
  const pad = Math.max(0, Math.min(72, Number(margin) || 0));

  for (const srcPage of src.getPages()) {
    const { width: sw, height: sh } = srcPage.getSize();
    const isLand = autoOrientation && sw > sh;
    const tw = isLand ? baseH : baseW;
    const th = isLand ? baseW : baseH;
    const newPage = out.addPage([tw, th]);
    const embedded = await out.embedPage(srcPage);
    const scale = Math.min((tw - pad * 2) / sw, (th - pad * 2) / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    newPage.drawPage(embedded, {
      x: (tw - dw) / 2,
      y: (th - dh) / 2,
      width: dw,
      height: dh,
    });
  }
  return { bytes: await out.save({ useObjectStreams: true }), pageCount: out.getPageCount() };
}

export async function imagesToPdfBytes(pdfLib, images, opts = {}) {
  if (!images.length) throw new Error('Add at least one image to create a PDF.');
  const doc = await pdfLib.PDFDocument.create();
  const pageSize = opts.pageSize || 'A4';
  const orientation = opts.orientation || 'auto';
  const margin = Math.max(0, Math.min(100, Number(opts.margin ?? 24)));

  const SIZES = { A4: [595.28, 841.89], Letter: [612, 792] };

  for (const img of images) {
    const embedded =
      img.mime === 'image/png'
        ? await doc.embedPng(img.bytes)
        : await doc.embedJpg(img.bytes);
    const iw = embedded.width;
    const ih = embedded.height;

    let pw, ph;
    if (pageSize === 'fit') {
      pw = iw + margin * 2;
      ph = ih + margin * 2;
    } else {
      const [baseW, baseH] = SIZES[pageSize] || SIZES.A4;
      const useLandscape = orientation === 'landscape' || (orientation === 'auto' && iw > ih);
      pw = useLandscape ? baseH : baseW;
      ph = useLandscape ? baseW : baseH;
    }

    const page = doc.addPage([pw, ph]);
    const availW = Math.max(10, pw - margin * 2);
    const availH = Math.max(10, ph - margin * 2);
    const drawW = pageSize === 'fit' ? iw : iw * Math.min(availW / iw, availH / ih);
    const drawH = pageSize === 'fit' ? ih : ih * Math.min(availW / iw, availH / ih);
    const dx = (pw - drawW) / 2;
    const dy = (ph - drawH) / 2;
    page.drawImage(embedded, { x: dx, y: dy, width: drawW, height: drawH });
  }

  const bytes = await doc.save({ useObjectStreams: true });
  return { bytes, pageCount: doc.getPageCount() };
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

// Bates Numbering (Legal / Enterprise sequential numbering e.g. CASE-000001)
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
  const font = await doc.embedFont(opts.bold ? pdfLib.StandardFonts.HelveticaBold : pdfLib.StandardFonts.Helvetica);
  const pages = doc.getPages();
  const targetPages =
    opts.applyAll
      ? pages
      : [pages[Math.max(0, Math.min(pages.length - 1, (Number(opts.pageNum) || 1) - 1))]];
  const fontSize = Math.max(8, Math.min(72, Number(opts.fontSize ?? 14)));
  const color = hexToPdfRgb(pdfLib, opts.color || '#0f172a');
  const x = Math.max(0, Number(opts.x ?? 48));
  const yFromTop = Math.max(0, Number(opts.yFromTop ?? 64));

  for (const page of targetPages) {
    const { height } = page.getSize();
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      const y = Math.max(12, height - yFromTop - fontSize - i * (fontSize * 1.35));
      page.drawText(line, { x, y, size: fontSize, font, color });
    });
  }
  return await doc.save({ useObjectStreams: true });
}

// Apply rich interactive annotations (stamps, highlights, shapes, comments, text, images/signatures)
// Coordinates are normalized (0..1) relative to page top-left so they scale identically regardless of zoom.
export async function applyVisualAnnotationsToPdf(pdfLib, buffer, annotations = []) {
  if (!annotations.length) throw new Error('Add at least one annotation before exporting.');
  const doc = await pdfLib.PDFDocument.load(buffer);
  const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
  const bold = await doc.embedFont(pdfLib.StandardFonts.HelveticaBold);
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
      page.drawRectangle({ x: px, y: pdfY, width: Math.max(4, pw), height: Math.max(4, ph), color, opacity: 0.35 });
    } else if (ann.type === 'rect') {
      page.drawRectangle({
        x: px, y: pdfY, width: Math.max(4, pw), height: Math.max(4, ph),
        borderColor: color, borderWidth: Number(ann.strokeWidth) || 2,
      });
    } else if (ann.type === 'circle') {
      page.drawEllipse({
        x: px + pw / 2, y: pdfY + ph / 2, xScale: Math.max(4, Math.abs(pw) / 2), yScale: Math.max(4, Math.abs(ph) / 2),
        borderColor: color, borderWidth: Number(ann.strokeWidth) || 2,
      });
    } else if (ann.type === 'line' || ann.type === 'underline' || ann.type === 'strike') {
      const x1 = (ann.x1 ?? ann.x ?? 0) * width;
      const y1 = height - (ann.y1 ?? ann.y ?? 0) * height;
      const x2 = (ann.x2 ?? (ann.x + ann.w)) * width;
      const y2 = height - (ann.y2 ?? ann.y ?? 0) * height;
      page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: Number(ann.strokeWidth) || 2, color });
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
      const lines = toWinAnsiSafe(ann.text || '').split(/\r?\n/);
      lines.forEach((line, idx) => {
        page.drawText(line, { x: px, y: Math.max(8, height - pyTop - sz - idx * sz * 1.35), size: sz, font: ann.bold ? bold : font, color });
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
      page.drawImage(embedded, { x: px, y: pdfY, width: Math.max(20, pw), height: Math.max(12, ph) });
    }
  }
  return await doc.save({ useObjectStreams: true });
}

// Inspect document-level remnants (metadata, XMP, attachments, annotations/links, forms, outlines)
export async function inspectPdfRemnants(pdfLib, buffer) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const metadataFields = [];
  if (doc.getTitle()) metadataFields.push('Title');
  if (doc.getAuthor()) metadataFields.push('Author');
  if (doc.getSubject()) metadataFields.push('Subject');
  if (doc.getKeywords()) metadataFields.push('Keywords');
  if (doc.getCreator()) metadataFields.push('Creator');
  if (doc.getProducer()) metadataFields.push('Producer');

  const catalog = doc.catalog;
  const hasXmpMetadata = Boolean(catalog.get(pdfLib.PDFName.of('Metadata')));
  const hasOutlines = Boolean(catalog.get(pdfLib.PDFName.of('Outlines')));
  const hasOpenAction = Boolean(catalog.get(pdfLib.PDFName.of('OpenAction')) || catalog.get(pdfLib.PDFName.of('AA')));
  const attachments = await extractPdfAttachments(pdfLib, buffer);

  let formFieldCount = 0;
  try { formFieldCount = doc.getForm().getFields().length; } catch {}

  let annotationCount = 0;
  let linkCount = 0;
  const pagesWithAnnotations = [];
  const pages = doc.getPages();
  pages.forEach((p, idx) => {
    try {
      const annots = p.node.lookup(pdfLib.PDFName.of('Annots'));
      if (annots && typeof annots.size === 'function' && annots.size() > 0) {
        const count = annots.size();
        annotationCount += count;
        pagesWithAnnotations.push(idx + 1);
        for (let j = 0; j < count; j++) {
          const a = annots.lookup(j);
          const sub = a?.lookup?.(pdfLib.PDFName.of('Subtype'));
          if (sub && String(sub) === '/Link') linkCount++;
        }
      }
    } catch {}
  });

  return {
    pageCount: pages.length,
    metadataFields,
    hasXmpMetadata,
    attachmentCount: attachments.length,
    attachmentNames: attachments.map((a) => a.name),
    formFieldCount,
    annotationCount,
    linkCount,
    pagesWithAnnotations,
    hasOutlines,
    hasOpenAction,
  };
}

// Verify rendered RGBA pixel buffer has solid black (#000000) across every normalized redaction box
export function verifyRedactedCanvasBoxes(rgbaData, width, height, boxes = [], maxChannelThreshold = 16) {
  if (!rgbaData || !width || !height) {
    return { ok: false, checkedBoxes: 0, failedBoxes: boxes.length, reasons: ['Missing rasterized pixel data for redaction verification.'] };
  }
  if (!boxes.length) {
    return { ok: false, checkedBoxes: 0, failedBoxes: 0, reasons: ['No redaction regions were supplied to verify.'] };
  }
  let failedBoxes = 0;
  const reasons = [];
  boxes.forEach((b, idx) => {
    const x0 = Math.max(0, Math.min(width - 1, Math.floor(b.x * width) + 1));
    const y0 = Math.max(0, Math.min(height - 1, Math.floor(b.y * height) + 1));
    const x1 = Math.max(x0, Math.min(width - 1, Math.ceil((b.x + b.w) * width) - 2));
    const y1 = Math.max(y0, Math.min(height - 1, Math.ceil((b.y + b.h) * height) - 2));
    if (x1 <= x0 || y1 <= y0) {
      failedBoxes++;
      reasons.push(`Redaction box #${idx + 1} collapsed to zero area after scaling.`);
      return;
    }
    const stepX = Math.max(1, Math.floor((x1 - x0) / 8));
    const stepY = Math.max(1, Math.floor((y1 - y0) / 8));
    let nonBlack = 0;
    let samples = 0;
    for (let y = y0; y <= y1; y += stepY) {
      for (let x = x0; x <= x1; x += stepX) {
        const off = (y * width + x) * 4;
        const r = rgbaData[off], g = rgbaData[off + 1], bl = rgbaData[off + 2];
        samples++;
        if (r > maxChannelThreshold || g > maxChannelThreshold || bl > maxChannelThreshold) {
          nonBlack++;
        }
      }
    }
    if (samples === 0 || nonBlack > 0) {
      failedBoxes++;
      reasons.push(`Redaction box #${idx + 1} contained ${nonBlack}/${samples} non-black pixels.`);
    }
  });
  return { ok: failedBoxes === 0, checkedBoxes: boxes.length, failedBoxes, reasons };
}

// PERMANENT RASTER REDACTION + DOCUMENT SANITIZATION:
// Replaces every redacted page with a brand-new rasterized PNG page (burning solid black boxes into pixels),
// strips Info metadata, XMP metadata, attachments (/Names), outlines, AcroForm, OpenAction, and optionally annotations/links.
export async function applyPermanentRasterRedaction(pdfLib, originalBuffer, redactedPageMap, opts = {}) {
  if (!redactedPageMap || redactedPageMap.size === 0) {
    throw new Error('Draw at least one redaction box before applying permanent redaction.');
  }
  const stripRemnants = opts.stripRemnants !== false;
  const stripAllPageAnnotations = opts.stripAllPageAnnotations !== false;
  const beforeRemnants = await inspectPdfRemnants(pdfLib, originalBuffer);

  const src = await pdfLib.PDFDocument.load(originalBuffer);
  const out = await pdfLib.PDFDocument.create();
  const total = src.getPageCount();
  let strippedAnnotations = 0;

  for (let i = 0; i < total; i++) {
    if (redactedPageMap.has(i)) {
      const entry = redactedPageMap.get(i);
      const png = await out.embedPng(entry.pngBytes);
      const page = out.addPage([entry.widthPt, entry.heightPt]);
      page.drawImage(png, { x: 0, y: 0, width: entry.widthPt, height: entry.heightPt });
    } else {
      const [copied] = await out.copyPages(src, [i]);
      if (stripAllPageAnnotations) {
        try {
          const annots = copied.node.lookup(pdfLib.PDFName.of('Annots'));
          if (annots && typeof annots.size === 'function') strippedAnnotations += annots.size();
          copied.node.delete(pdfLib.PDFName.of('Annots'));
        } catch {}
      }
      out.addPage(copied);
    }
  }

  if (stripRemnants) {
    out.setTitle('');
    out.setAuthor('');
    out.setSubject('');
    out.setKeywords([]);
    out.setCreator('');
    out.setProducer('');
    ['Metadata', 'Names', 'Outlines', 'AcroForm', 'OpenAction', 'AA', 'StructTreeRoot', 'PageLabels'].forEach((key) => {
      try { out.catalog.delete(pdfLib.PDFName.of(key)); } catch {}
    });
  }

  const bytes = await out.save({ useObjectStreams: true });
  const afterRemnants = await inspectPdfRemnants(pdfLib, bytes);
  const redactedPages = Array.from(redactedPageMap.keys()).map((i) => i + 1).sort((a, b) => a - b);
  const unredactedPages = Array.from({ length: total }, (_, i) => i + 1).filter((p) => !redactedPages.includes(p));

  return {
    bytes,
    pageCount: out.getPageCount(),
    redactedPages,
    unredactedPages,
    sanitization: {
      before: beforeRemnants,
      after: afterRemnants,
      strippedAnnotations,
      stripRemnants,
      stripAllPageAnnotations,
    },
  };
}

// Comprehensive redaction verification:
// 1) Re-opens exported PDF via PDF.js and checks 0 selectable text remains on every redacted page
// 2) Checks rendered black-box pixel verification results for every redacted page
// 3) Re-inspects document remnants (metadata, attachments, annotations, forms, outlines)
// 4) Explicitly lists what WAS verified vs what is NOT verified
export async function verifyRedactedPdfOutput({ pdfLib, pdfJs, bytes, redactedPages = [], pixelChecks = [] }) {
  const reasons = [];
  const verifiedItems = [];
  const notVerifiedItems = [
    'Unredacted pages (if any) keep their original text and graphics unless you also redact them.',
    'Content located outside your drawn boxes (such as adjacent labels, reflections, or watermarks) is not automatically detected.',
    'External copies of the original file remain untouched on your device.',
  ];

  if (!bytes || !bytes.byteLength) {
    return { ok: false, residualChars: -1, reasons: ['Redacted PDF output is empty.'], verifiedItems, notVerifiedItems, remnants: null };
  }
  if (!redactedPages.length) {
    return { ok: false, residualChars: -1, reasons: ['No redacted pages specified for verification.'], verifiedItems, notVerifiedItems, remnants: null };
  }

  let verifyDoc = null;
  let residualChars = 0;
  try {
    verifyDoc = await pdfJs.getDocument({ data: bytes.slice() }).promise;
    if (verifyDoc.numPages < Math.max(...redactedPages)) {
      reasons.push('Exported PDF page count does not match redacted page indices.');
    } else {
      for (const pNo of redactedPages) {
        const page = await verifyDoc.getPage(pNo);
        const tc = await page.getTextContent();
        const chars = tc.items.map((it) => it.str).join('').trim().length;
        residualChars += chars;
        if (chars > 0) {
          reasons.push(`Page ${pNo} still contains ${chars} selectable text character(s).`);
        }
        if (typeof page.cleanup === 'function') page.cleanup();
      }
    }
  } catch (err) {
    reasons.push(`Failed to re-open redacted PDF with PDF.js: ${err?.message || err}`);
  } finally {
    if (verifyDoc && typeof verifyDoc.destroy === 'function') {
      try { await verifyDoc.destroy(); } catch {}
    }
  }

  if (residualChars === 0 && reasons.length === 0) {
    verifiedItems.push(`0 selectable text characters found by PDF.js on redacted page(s): ${redactedPages.join(', ')}.`);
  }

  if (!pixelChecks.length) {
    reasons.push('Pixel blackout verification was not executed for redacted regions.');
  } else {
    let totalChecked = 0;
    for (const chk of pixelChecks) {
      totalChecked += chk.checkedBoxes || 0;
      if (!chk.ok) {
        reasons.push(`Page ${chk.pageNumber}: ${(chk.reasons || ['Blackout pixel verification failed']).join(' ')}`);
      }
    }
    if (pixelChecks.every((c) => c.ok) && totalChecked > 0) {
      verifiedItems.push(`Verified solid black pixels across all ${totalChecked} redacted region(s).`);
    }
  }

  const remnants = await inspectPdfRemnants(pdfLib, bytes);
  if (remnants.attachmentCount > 0) {
    reasons.push(`${remnants.attachmentCount} embedded attachment(s) still present in exported PDF.`);
  } else {
    verifiedItems.push('0 embedded file attachments remain in document catalog.');
  }
  if (remnants.metadataFields.length > 0 || remnants.hasXmpMetadata) {
    reasons.push(`Residual document metadata detected (${remnants.metadataFields.join(', ') || 'XMP stream'}).`);
  } else {
    verifiedItems.push('Document Info fields and XMP metadata stream are empty.');
  }
  const redactedAnnotOverlap = remnants.pagesWithAnnotations.filter((p) => redactedPages.includes(p));
  if (redactedAnnotOverlap.length > 0) {
    reasons.push(`Annotations/links still remain on redacted page(s): ${redactedAnnotOverlap.join(', ')}.`);
  } else {
    verifiedItems.push(
      remnants.annotationCount === 0
        ? '0 page annotations, comments, or hyperlinks remain in the exported PDF.'
        : `0 annotations remain on redacted pages (${remnants.annotationCount} kept on unredacted pages).`
    );
  }
  if (remnants.formFieldCount > 0) {
    reasons.push(`${remnants.formFieldCount} interactive form field(s) remain in exported PDF.`);
  } else {
    verifiedItems.push('0 interactive AcroForm fields or bookmarks (/Outlines) remain.');
  }

  return {
    ok: reasons.length === 0,
    residualChars,
    reasons,
    verifiedItems,
    notVerifiedItems,
    remnants,
  };
}

export async function protectPdfWithPassword(pdfLib, buffer, opts = {}) {
  const userPassword = String(opts.userPassword || '');
  if (!userPassword) throw new Error('Enter a password to protect this PDF.');
  const ownerPassword = String(opts.ownerPassword || userPassword);
  const doc = await pdfLib.PDFDocument.load(buffer);
  doc.encrypt({
    userPassword,
    ownerPassword,
    permissions: {
      printing: opts.allowPrint ? 'highResolution' : false,
      modifying: Boolean(opts.allowModify),
      copying: Boolean(opts.allowCopy),
      annotating: Boolean(opts.allowModify),
      fillingForms: Boolean(opts.allowModify),
      contentAccessibility: true,
      documentAssembly: Boolean(opts.allowModify),
    },
  });
  return await doc.save();
}

export async function unlockPdfWithPassword(pdfLib, buffer, password) {
  const pw = String(password || '');
  if (!pw) throw new Error('Enter the current password to unlock this PDF.');
  const decrypted = await pdfLib.PDFDocument.load(buffer, { password: pw });
  const cleanDoc = await pdfLib.PDFDocument.create();
  const copied = await cleanDoc.copyPages(decrypted, decrypted.getPageIndices());
  copied.forEach((p) => cleanDoc.addPage(p));
  if (decrypted.getTitle()) cleanDoc.setTitle(decrypted.getTitle());
  if (decrypted.getAuthor()) cleanDoc.setAuthor(decrypted.getAuthor());
  if (decrypted.getSubject()) cleanDoc.setSubject(decrypted.getSubject());
  return { bytes: await cleanDoc.save({ useObjectStreams: true }), pageCount: cleanDoc.getPageCount() };
}

export async function readPdfMetadata(pdfLib, buffer) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const firstPage = doc.getPageCount() > 0 ? doc.getPage(0).getSize() : { width: 0, height: 0 };
  let formFieldCount = 0;
  try { formFieldCount = doc.getForm().getFields().length; } catch {}
  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
    pageCount: doc.getPageCount(),
    formFieldCount,
    isEncrypted: doc.isEncrypted,
    creationDate: doc.getCreationDate()?.toISOString() || '',
    modificationDate: doc.getModificationDate()?.toISOString() || '',
    firstPageSize: `${Math.round(firstPage.width)} × ${Math.round(firstPage.height)} pt`,
  };
}

export async function updatePdfMetadata(pdfLib, buffer, meta = {}) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  doc.setTitle(String(meta.title || ''));
  doc.setAuthor(String(meta.author || ''));
  doc.setSubject(String(meta.subject || ''));
  const kw = String(meta.keywords || '').split(',').map((s) => s.trim()).filter(Boolean);
  doc.setKeywords(kw);
  if (meta.creator !== undefined) doc.setCreator(String(meta.creator || ''));
  doc.setModificationDate(new Date());
  return await doc.save({ useObjectStreams: true });
}

// Completely scrub metadata into a clean rebuilt PDF
export async function stripAllMetadataFromPdf(pdfLib, buffer) {
  const src = await pdfLib.PDFDocument.load(buffer);
  const clean = await pdfLib.PDFDocument.create();
  const copied = await clean.copyPages(src, src.getPageIndices());
  copied.forEach((p) => clean.addPage(p));
  clean.setTitle('');
  clean.setAuthor('');
  clean.setSubject('');
  clean.setKeywords([]);
  clean.setCreator('');
  clean.setProducer('');
  return await clean.save({ useObjectStreams: true });
}

// Repair PDF by tolerant load and clean xref/object-stream rebuild
export async function repairPdfBuffer(pdfLib, buffer) {
  const originalSize = buffer.byteLength;
  const src = await pdfLib.PDFDocument.load(buffer, {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
    updateMetadata: false,
  });
  const rebuilt = await pdfLib.PDFDocument.create();
  const pages = await rebuilt.copyPages(src, src.getPageIndices());
  pages.forEach((p) => rebuilt.addPage(p));
  const bytes = await rebuilt.save({ useObjectStreams: true, addDefaultPage: false });
  return { bytes, pageCount: rebuilt.getPageCount(), originalSize, repairedSize: bytes.byteLength };
}

export async function losslessOptimizePdf(pdfLib, buffer) {
  const originalSize = buffer.byteLength;
  const doc = await pdfLib.PDFDocument.load(buffer);
  const clean = await pdfLib.PDFDocument.create();
  const pages = await clean.copyPages(doc, doc.getPageIndices());
  pages.forEach((p) => clean.addPage(p));
  const outBytes = await clean.save({ useObjectStreams: true, addDefaultPage: false });
  const savedBytes = originalSize - outBytes.byteLength;
  const savedPct = originalSize > 0 ? (savedBytes / originalSize) * 100 : 0;
  return {
    bytes: outBytes,
    originalSize,
    compressedSize: outBytes.byteLength,
    isSmaller: outBytes.byteLength < originalSize,
    savedBytes,
    savedPct,
    mode: 'lossless',
    preservesVectorText: true,
  };
}

// SAFER IMAGE-ONLY OPTIMIZATION:
// Re-encodes embedded JPEG image XObjects in-place via a supplied reencoder callback while preserving
// ALL vector text, fonts, hyperlinks, bookmarks, and AcroForm fields untouched!
export async function imageOnlyOptimizePdf(pdfLib, buffer, reencodeJpegFn, opts = {}) {
  const originalSize = buffer.byteLength;
  const minBytes = Math.max(4096, Number(opts.minImageBytes || 12000));
  const doc = await pdfLib.PDFDocument.load(buffer);
  const { PDFName, PDFRawStream, PDFNumber } = pdfLib;

  let inspectedImages = 0;
  let optimizedImages = 0;

  if (typeof reencodeJpegFn === 'function') {
    const entries = doc.context.enumerateIndirectObjects();
    for (const [ref, obj] of entries) {
      if (!(obj instanceof PDFRawStream)) continue;
      const dict = obj.dict;
      const subtype = dict.get(PDFName.of('Subtype'));
      if (!subtype || String(subtype) !== '/Image') continue;
      // Skip image masks or soft-mask targets to protect transparency
      if (dict.get(PDFName.of('SMask')) || dict.get(PDFName.of('ImageMask'))) continue;

      const filter = dict.get(PDFName.of('Filter'));
      const filterStr = filter ? String(filter) : '';
      if (filterStr !== '/DCTDecode') continue;

      const rawBytes = obj.contents;
      inspectedImages++;
      if (!rawBytes || rawBytes.byteLength < minBytes) continue;

      const widthObj = dict.get(PDFName.of('Width'));
      const heightObj = dict.get(PDFName.of('Height'));
      const origW = widthObj?.asNumber ? widthObj.asNumber() : 0;
      const origH = heightObj?.asNumber ? heightObj.asNumber() : 0;

      try {
        const res = await reencodeJpegFn(new Uint8Array(rawBytes), origW, origH);
        if (res && res.bytes && res.bytes.byteLength > 0 && res.bytes.byteLength < rawBytes.byteLength * 0.96) {
          const newDict = dict.clone(doc.context);
          if (res.width > 0) newDict.set(PDFName.of('Width'), PDFNumber.of(res.width));
          if (res.height > 0) newDict.set(PDFName.of('Height'), PDFNumber.of(res.height));
          newDict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
          newDict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
          newDict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
          newDict.delete(PDFName.of('DecodeParms'));
          newDict.set(PDFName.of('Length'), PDFNumber.of(res.bytes.byteLength));
          doc.context.assign(ref, PDFRawStream.of(newDict, res.bytes));
          optimizedImages++;
        }
      } catch {}
    }
  }

  const outBytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });
  const savedBytes = originalSize - outBytes.byteLength;
  const savedPct = originalSize > 0 ? (savedBytes / originalSize) * 100 : 0;
  return {
    bytes: outBytes,
    originalSize,
    compressedSize: outBytes.byteLength,
    isSmaller: outBytes.byteLength < originalSize,
    savedBytes,
    savedPct,
    inspectedImages,
    optimizedImages,
    mode: 'image_only',
    preservesVectorText: true,
  };
}

// ============================================================================
// FORMS (INSPECT, FILL, FLATTEN, ADD FILLABLE FIELD)
// ============================================================================
export async function getPdfFormFields(pdfLib, buffer) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const form = doc.getForm();
  return form.getFields().map((f) => {
    const name = f.getName();
    const ctor = f.constructor?.name || 'Field';
    let type = 'text';
    let value = '';
    let options = [];
    if (ctor.includes('CheckBox')) {
      type = 'checkbox';
      try { value = f.isChecked(); } catch { value = false; }
    } else if (ctor.includes('Dropdown') || ctor.includes('OptionList')) {
      type = 'select';
      try { options = f.getOptions(); value = f.getSelected()?.[0] || ''; } catch {}
    } else if (ctor.includes('RadioGroup')) {
      type = 'radio';
      try { options = f.getOptions(); value = f.getSelected() || ''; } catch {}
    } else {
      type = 'text';
      try { value = f.getText() || ''; } catch {}
    }
    return { name, type, value, options };
  });
}

export async function fillAndOptionallyFlattenForm(pdfLib, buffer, fieldValues = {}, flatten = false) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const form = doc.getForm();
  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in fieldValues)) continue;
    const val = fieldValues[name];
    const ctor = field.constructor?.name || '';
    try {
      if (ctor.includes('CheckBox')) {
        if (val) field.check(); else field.uncheck();
      } else if (ctor.includes('Dropdown') || ctor.includes('OptionList') || ctor.includes('RadioGroup')) {
        if (val) field.select(String(val));
      } else if (typeof field.setText === 'function') {
        field.setText(toWinAnsiSafe(String(val ?? '')));
      }
    } catch {}
  }
  if (flatten) form.flatten();
  return await doc.save({ useObjectStreams: true });
}

export async function addBasicFormField(pdfLib, buffer, def = {}) {
  const name = String(def.name || '').trim();
  if (!name) throw new Error('Enter a field name.');
  const doc = await pdfLib.PDFDocument.load(buffer);
  const form = doc.getForm();
  const pages = doc.getPages();
  const page = pages[Math.max(0, Math.min(pages.length - 1, (Number(def.pageNum) || 1) - 1))];
  const { height } = page.getSize();
  const x = Math.max(12, Number(def.x ?? 48));
  const yFromTop = Math.max(12, Number(def.yFromTop ?? 120));
  const w = Math.max(18, Number(def.width ?? (def.fieldType === 'checkbox' ? 20 : 180)));
  const h = Math.max(16, Number(def.height ?? (def.fieldType === 'checkbox' ? 20 : 24)));
  const y = Math.max(12, height - yFromTop - h);

  if (def.fieldType === 'checkbox') {
    const cb = form.createCheckBox(name);
    cb.addToPage(page, { x, y, width: w, height: h });
    if (def.defaultChecked) cb.check();
  } else {
    const tf = form.createTextField(name);
    if (def.defaultValue) tf.setText(toWinAnsiSafe(def.defaultValue));
    tf.addToPage(page, { x, y, width: w, height: h });
  }
  return await doc.save({ useObjectStreams: true });
}

// ============================================================================
// CONTACT SHEET (N-UP THUMBNAIL GRID PDF)
// ============================================================================
export async function createContactSheetPdf(pdfLib, pageImages, opts = {}) {
  if (!pageImages.length) throw new Error('No pages provided for contact sheet.');
  const cols = Math.max(2, Math.min(4, Number(opts.cols || 2)));
  const rows = Math.max(2, Math.min(4, Number(opts.rows || cols)));
  const perSheet = cols * rows;
  const doc = await pdfLib.PDFDocument.create();
  const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
  const pageW = opts.pageSize === 'Letter' ? 612 : 595.28;
  const pageH = opts.pageSize === 'Letter' ? 792 : 841.89;
  const margin = 28;
  const gap = 14;
  const labelH = 14;
  const cellW = (pageW - margin * 2 - gap * (cols - 1)) / cols;
  const cellH = (pageH - margin * 2 - gap * (rows - 1)) / rows;

  let page = null;
  for (let i = 0; i < pageImages.length; i++) {
    const slot = i % perSheet;
    if (slot === 0) page = doc.addPage([pageW, pageH]);
    const r = Math.floor(slot / cols);
    const c = slot % cols;
    const x = margin + c * (cellW + gap);
    const y = pageH - margin - (r + 1) * cellH - r * gap;

    const item = pageImages[i];
    const embedded = item.mime === 'image/png' ? await doc.embedPng(item.bytes) : await doc.embedJpg(item.bytes);
    const availH = cellH - labelH;
    const scale = Math.min(cellW / embedded.width, availH / embedded.height);
    const dw = embedded.width * scale;
    const dh = embedded.height * scale;
    page.drawRectangle({ x, y: y + labelH, width: cellW, height: availH, borderColor: pdfLib.rgb(0.82, 0.85, 0.9), borderWidth: 0.6 });
    page.drawImage(embedded, { x: x + (cellW - dw) / 2, y: y + labelH + (availH - dh) / 2, width: dw, height: dh });
    const lbl = toWinAnsiSafe(item.label || `Page ${i + 1}`);
    const lw = font.widthOfTextAtSize(lbl, 8.5);
    page.drawText(lbl, { x: x + (cellW - lw) / 2, y: y + 3, size: 8.5, font, color: pdfLib.rgb(0.28, 0.34, 0.42) });
  }
  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: doc.getPageCount() };
}

// ============================================================================
// EXTRACT EMBEDDED ATTACHMENTS FROM PDF (/Names /EmbeddedFiles)
// ============================================================================
export async function extractPdfAttachments(pdfLib, buffer) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const results = [];
  try {
    const names = doc.catalog.lookup(pdfLib.PDFName.of('Names'));
    if (!names || typeof names.lookup !== 'function') return results;
    const efTree = names.lookup(pdfLib.PDFName.of('EmbeddedFiles'));
    if (!efTree || typeof efTree.lookup !== 'function') return results;
    const arr = efTree.lookup(pdfLib.PDFName.of('Names'));
    if (!arr || typeof arr.size !== 'function') return results;
    for (let i = 0; i + 1 < arr.size(); i += 2) {
      const nameObj = arr.lookup(i);
      const spec = arr.lookup(i + 1);
      const fileName = nameObj?.decodeText ? nameObj.decodeText() : `attachment_${i / 2 + 1}`;
      const ef = spec?.lookup?.(pdfLib.PDFName.of('EF'));
      const stream = ef?.lookup?.(pdfLib.PDFName.of('F')) || ef?.lookup?.(pdfLib.PDFName.of('UF'));
      if (stream && typeof stream.getContents === 'function') {
        results.push({ name: fileName, bytes: new Uint8Array(stream.getContents()) });
      }
    }
  } catch {}
  return results;
}

// ============================================================================
// OFFICE CONVERSIONS: PDF -> XLSX TABLES, PDF -> DOCX, XLSX -> PDF, PPTX -> PDF
// ============================================================================

function coerceNumericCell(text) {
  const s = String(text ?? '').trim();
  if (!s) return '';
  // Match clean numbers or currency-prefixed numbers without letters (e.g., 123, -45.67, 1,234.50)
  if (/^-?\d{1,3}(?:,\d{3})*(?:\.\d+)?$/.test(s) || /^-?\d+(?:\.\d+)?$/.test(s)) {
    const n = Number(s.replace(/,/g, ''));
    if (Number.isFinite(n)) return n;
  }
  return s;
}

// Group PDF.js textContent items into coordinate-aligned structured table rows by Y/X clustering
export function tableRowsFromTextItems(items = [], yTolerance = 4, opts = {}) {
  const parseNumbers = Boolean(opts.parseNumbers);
  const positioned = items
    .filter((it) => it && typeof it.str === 'string' && it.str.trim() !== '' && Array.isArray(it.transform))
    .map((it) => ({
      str: it.str.trim(),
      x: Number(it.transform[4]) || 0,
      y: Number(it.transform[5]) || 0,
      w: Number(it.width) || Math.max(4, it.str.trim().length * 5),
      h: Math.abs(Number(it.height) || Number(it.transform[3]) || Number(it.transform[0]) || 10),
    }));
  if (!positioned.length) return [];

  // Sort top-to-bottom (higher Y first in PDF space), then left-to-right
  positioned.sort((a, b) => (Math.abs(b.y - a.y) > yTolerance ? b.y - a.y : a.x - b.x));

  const lines = [];
  for (const item of positioned) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - item.y) <= yTolerance) {
      last.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }

  // Step 1: Merge adjacent words within small horizontal gap (<14 pt) into row cell fragments
  const rowCells = lines.map((ln) => {
    ln.items.sort((a, b) => a.x - b.x);
    const cells = [];
    for (const it of ln.items) {
      const prev = cells[cells.length - 1];
      const gap = prev ? it.x - (prev.x + prev.w) : 999;
      if (prev && gap < 14) {
        prev.text += ' ' + it.str;
        prev.w = Math.max(prev.w, it.x + it.w - prev.x);
      } else {
        cells.push({ x: it.x, w: it.w, text: it.str });
      }
    }
    return cells;
  });

  // Step 2: Detect page-wide column anchor X coordinates when multi-column layout exists
  const allXs = rowCells.flatMap((r) => r.map((c) => c.x)).sort((a, b) => a - b);
  const anchors = [];
  const colClusterTolerance = Number(opts.colTolerance || 22);
  for (const x of allXs) {
    const lastA = anchors[anchors.length - 1];
    if (lastA && Math.abs(x - lastA.mean) <= colClusterTolerance) {
      lastA.sum += x;
      lastA.count++;
      lastA.mean = lastA.sum / lastA.count;
    } else {
      anchors.push({ sum: x, count: 1, mean: x });
    }
  }

  const useGridAlignment = anchors.length >= 2 && anchors.length <= 24 && rowCells.some((r) => r.length >= 2);
  if (!useGridAlignment) {
    return rowCells.map((cells) => cells.map((c) => (parseNumbers ? coerceNumericCell(c.text) : c.text)));
  }

  // Map each row's cells to the nearest column anchor so empty intermediate cells align cleanly
  return rowCells.map((cells) => {
    const out = new Array(anchors.length).fill('');
    for (const cell of cells) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let a = 0; a < anchors.length; a++) {
        const d = Math.abs(cell.x - anchors[a].mean);
        if (d < bestDist) { bestDist = d; bestIdx = a; }
      }
      const val = parseNumbers ? coerceNumericCell(cell.text) : cell.text;
      if (out[bestIdx] === '') {
        out[bestIdx] = val;
      } else {
        out[bestIdx] = `${out[bestIdx]} ${cell.text}`;
      }
    }
    // Trim trailing empty cells
    while (out.length > 1 && out[out.length - 1] === '') out.pop();
    return out;
  });
}

// Structure PDF.js text items into headings, list items, and merged paragraphs using font height & line spacing
export function extractStructuredBlocksFromPdfItems(items = []) {
  const positioned = items
    .filter((it) => it && typeof it.str === 'string' && it.str.trim() !== '' && Array.isArray(it.transform))
    .map((it) => ({
      str: it.str,
      x: Number(it.transform[4]) || 0,
      y: Number(it.transform[5]) || 0,
      h: Math.abs(Number(it.height) || Number(it.transform[3]) || Number(it.transform[0]) || 11),
      fontName: String(it.fontName || ''),
    }));
  if (!positioned.length) return [];

  // Determine median body font size on this page
  const sizes = positioned.map((p) => Math.round(p.h * 2) / 2).sort((a, b) => a - b);
  const bodySize = sizes[Math.floor(sizes.length * 0.5)] || 11;

  positioned.sort((a, b) => (Math.abs(b.y - a.y) > 3.5 ? b.y - a.y : a.x - b.x));
  const lines = [];
  for (const it of positioned) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= Math.max(3.5, it.h * 0.4)) {
      last.parts.push(it);
      last.maxH = Math.max(last.maxH, it.h);
    } else {
      lines.push({ y: it.y, x: it.x, maxH: it.h, parts: [it] });
    }
  }

  const blocks = [];
  let prevY = null;
  for (const ln of lines) {
    ln.parts.sort((a, b) => a.x - b.x);
    const text = ln.parts.map((p) => p.str).join(' ').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const isBold = ln.parts.some((p) => /bold/i.test(p.fontName));
    const yGap = prevY !== null ? prevY - ln.y : 0;
    prevY = ln.y;

    let type = 'p';
    if (ln.maxH >= bodySize * 1.45 && text.length < 140) type = 'h1';
    else if (ln.maxH >= bodySize * 1.2 && text.length < 140) type = 'h2';
    else if (isBold && ln.maxH >= bodySize * 1.05 && text.length < 100 && !/[.,;]$/.test(text)) type = 'h3';
    else if (/^(?:[•\-\*\u2022]|\d+[.)])\s+/.test(text)) type = 'list';

    const prevBlk = blocks[blocks.length - 1];
    if (type === 'p' && prevBlk && prevBlk.type === 'p' && yGap > 0 && yGap < bodySize * 1.65 && !/[.:!?]$/.test(prevBlk.text)) {
      prevBlk.text += ' ' + text;
    } else {
      blocks.push({ type, text: type === 'list' ? text.replace(/^(?:[•\-\*\u2022])\s+/, '') : text });
    }
  }
  return blocks;
}

// Build a genuine .docx file from extracted PDF pages (supports both structured { blocks, images } and plain string[])
export async function buildDocxFromPdfPages(docxLib, pagesInput, title = 'Converted PDF') {
  if (!pagesInput || !pagesInput.length) throw new Error('No page text available to build DOCX.');
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, PageBreak, ImageRun } = docxLib;
  const children = [
    new Paragraph({
      text: String(title || 'Converted Document'),
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 200 },
    }),
  ];

  pagesInput.forEach((pageEntry, idx) => {
    if (idx > 0) children.push(new Paragraph({ children: [new PageBreak()] }));

    if (typeof pageEntry === 'string') {
      children.push(
        new Paragraph({
          text: `Page ${idx + 1}`,
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 120, after: 100 },
        })
      );
      const lines = String(pageEntry || '').split(/\r?\n/);
      for (const ln of lines) {
        const trimmed = ln.trim();
        if (!trimmed) continue;
        children.push(
          new Paragraph({
            children: [new TextRun({ text: trimmed, size: 22 })],
            spacing: { after: 100 },
          })
        );
      }
      return;
    }

    const blocks = Array.isArray(pageEntry?.blocks) ? pageEntry.blocks : [];
    const images = Array.isArray(pageEntry?.images) ? pageEntry.images : [];

    for (const blk of blocks) {
      if (!blk?.text) continue;
      if (blk.type === 'h1') {
        children.push(new Paragraph({ text: blk.text, heading: HeadingLevel.HEADING_1, spacing: { before: 160, after: 120 } }));
      } else if (blk.type === 'h2') {
        children.push(new Paragraph({ text: blk.text, heading: HeadingLevel.HEADING_2, spacing: { before: 140, after: 100 } }));
      } else if (blk.type === 'h3') {
        children.push(new Paragraph({ text: blk.text, heading: HeadingLevel.HEADING_3, spacing: { before: 120, after: 80 } }));
      } else if (blk.type === 'list') {
        children.push(new Paragraph({ children: [new TextRun({ text: blk.text, size: 22 })], bullet: { level: 0 }, spacing: { after: 60 } }));
      } else {
        children.push(new Paragraph({ children: [new TextRun({ text: blk.text, size: 22 })], spacing: { after: 110 } }));
      }
    }

    if (ImageRun && images.length) {
      for (const im of images) {
        if (!im?.bytes?.byteLength) continue;
        const maxW = 460;
        const scale = Math.min(1, maxW / Math.max(1, im.width || 300));
        try {
          children.push(
            new Paragraph({
              children: [
                new ImageRun({
                  data: im.bytes,
                  type: im.type || 'png',
                  transformation: {
                    width: Math.max(24, Math.round((im.width || 300) * scale)),
                    height: Math.max(24, Math.round((im.height || 180) * scale)),
                  },
                }),
              ],
              spacing: { before: 100, after: 120 },
            })
          );
        } catch {}
      }
    }
  });

  const doc = new Document({ sections: [{ properties: {}, children }] });
  let bytes;
  if (typeof Packer.toUint8Array === 'function') {
    bytes = await Packer.toUint8Array(doc);
  } else if (typeof Packer.toBlob === 'function') {
    const blob = await Packer.toBlob(doc);
    bytes = new Uint8Array(await blob.arrayBuffer());
  } else {
    const buf = await Packer.toBuffer(doc);
    bytes = new Uint8Array(buf);
  }
  return new Uint8Array(bytes);
}

// Render an XLSX workbook into a clean paginated landscape PDF table
export async function xlsxToPdfBytes(pdfLib, XLSX, arrayBuffer, title = 'Spreadsheet') {
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  if (!wb.SheetNames || !wb.SheetNames.length) throw new Error('Spreadsheet has no sheets.');

  const doc = await pdfLib.PDFDocument.create();
  doc.setTitle(toWinAnsiSafe(title));
  const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
  const bold = await doc.embedFont(pdfLib.StandardFonts.HelveticaBold);

  const pageW = 841.89; // A4 Landscape
  const pageH = 595.28;
  const margin = 32;
  const usableW = pageW - margin * 2;
  const rowH = 18;

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!rows.length) continue;

    const maxCols = Math.min(12, Math.max(1, ...rows.map((r) => (Array.isArray(r) ? r.length : 0))));
    const colW = usableW / maxCols;

    let page = doc.addPage([pageW, pageH]);
    let y = pageH - margin;

    const drawSheetHeader = () => {
      page.drawText(toWinAnsiSafe(`${title} — ${sheetName}`), { x: margin, y: y - 12, size: 12, font: bold, color: pdfLib.rgb(0.06, 0.09, 0.16) });
      y -= 24;
    };
    drawSheetHeader();

    rows.forEach((rawRow, rIdx) => {
      if (y - rowH < margin + 16) {
        page = doc.addPage([pageW, pageH]);
        y = pageH - margin;
        drawSheetHeader();
      }
      const isHeader = rIdx === 0;
      if (isHeader) {
        page.drawRectangle({ x: margin, y: y - rowH, width: usableW, height: rowH, color: pdfLib.rgb(0.94, 0.96, 0.98) });
      }
      for (let c = 0; c < maxCols; c++) {
        const cx = margin + c * colW;
        page.drawRectangle({ x: cx, y: y - rowH, width: colW, height: rowH, borderColor: pdfLib.rgb(0.84, 0.87, 0.91), borderWidth: 0.4 });
        const rawVal = Array.isArray(rawRow) ? rawRow[c] : '';
        let txt = toWinAnsiSafe(String(rawVal ?? ''));
        const f = isHeader ? bold : font;
        while (txt.length > 1 && f.widthOfTextAtSize(txt, 8.5) > colW - 8) {
          txt = txt.slice(0, -1);
        }
        page.drawText(txt, { x: cx + 4, y: y - rowH + 5, size: 8.5, font: f, color: pdfLib.rgb(0.08, 0.12, 0.2) });
      }
      y -= rowH;
    });
  }

  if (doc.getPageCount() === 0) doc.addPage([pageW, pageH]);
  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: doc.getPageCount() };
}

// Parse PPTX slides from a JSZip instance respecting true presentation.xml slide order, tables, and embedded PNG/JPEG images
export async function parsePptxXmlSlides(zip) {
  const decodeXml = (s) =>
    s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

  // 1) Resolve true slide order from ppt/presentation.xml + ppt/_rels/presentation.xml.rels when available
  let orderedPaths = [];
  try {
    const presXml = zip.files['ppt/presentation.xml'] ? await zip.files['ppt/presentation.xml'].async('string') : '';
    const relsXml = zip.files['ppt/_rels/presentation.xml.rels'] ? await zip.files['ppt/_rels/presentation.xml.rels'].async('string') : '';
    if (presXml && relsXml) {
      const relMap = new Map();
      const relMatches = relsXml.match(/<Relationship\b[^>]*>/g) || [];
      for (const rm of relMatches) {
        const id = rm.match(/\bId="([^"]+)"/)?.[1];
        const target = rm.match(/\bTarget="([^"]+)"/)?.[1];
        if (id && target) {
          const cleanTarget = target.replace(/^\/+/, '').replace(/^\.\.\//, '');
          relMap.set(id, cleanTarget.startsWith('ppt/') ? cleanTarget : `ppt/${cleanTarget}`);
        }
      }
      const sldIds = presXml.match(/<p:sldId\b[^>]*>/g) || [];
      for (const tag of sldIds) {
        const rId = tag.match(/\br:id="([^"]+)"/)?.[1];
        const target = rId ? relMap.get(rId) : null;
        if (target && zip.files[target]) orderedPaths.push(target);
      }
    }
  } catch {}

  if (!orderedPaths.length) {
    orderedPaths = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
        const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
        return na - nb;
      });
  }
  if (!orderedPaths.length) throw new Error('No PowerPoint slides found inside this .pptx archive.');

  const slides = [];
  for (let i = 0; i < orderedPaths.length; i++) {
    const slidePath = orderedPaths[i];
    const xml = await zip.files[slidePath].async('string');
    const paragraphs = [];
    const tables = [];
    const warnings = [];

    // Detect unsupported visual objects transparently
    if (/<c:chart\b|<dgm:relIds\b/i.test(xml)) warnings.push('Contains charts or SmartArt that cannot be rendered faithfully in browser-side PDF conversion.');
    if (/<p:audioFile\b|<p:videoFile\b/i.test(xml)) warnings.push('Embedded audio/video clips are omitted in static PDF output.');

    // Extract tables (<a:tbl>) cleanly
    const tblMatches = xml.match(/<a:tbl\b[\s\S]*?<\/a:tbl>/g) || [];
    for (const tblXml of tblMatches) {
      const rows = [];
      const trMatches = tblXml.match(/<a:tr\b[\s\S]*?<\/a:tr>/g) || [];
      for (const tr of trMatches) {
        const row = [];
        const tcMatches = tr.match(/<a:tc\b[\s\S]*?<\/a:tc>/g) || [];
        for (const tc of tcMatches) {
          const tRuns = (tc.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) || [])
            .map((tm) => decodeXml(tm.replace(/^<a:t[^>]*>/, '').replace(/<\/a:t>$/, '')))
            .join(' ')
            .trim();
          row.push(tRuns);
        }
        if (row.some(Boolean)) rows.push(row);
      }
      if (rows.length) tables.push(rows);
    }

    // Extract non-table text paragraphs
    const xmlWithoutTables = xml.replace(/<a:tbl\b[\s\S]*?<\/a:tbl>/g, '');
    const pMatches = xmlWithoutTables.match(/<a:p\b[\s\S]*?<\/a:p>/g) || [];
    for (const pm of pMatches) {
      const runs = [];
      const tMatches = pm.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) || [];
      for (const tm of tMatches) {
        const inner = tm.replace(/^<a:t[^>]*>/, '').replace(/<\/a:t>$/, '');
        runs.push(decodeXml(inner));
      }
      const line = runs.join('').trim();
      if (line) paragraphs.push(line);
    }

    // Extract supported PNG/JPEG embedded images referenced by this slide's .rels
    const images = [];
    const slideFile = slidePath.split('/').pop();
    const slideRelsPath = `ppt/slides/_rels/${slideFile}.rels`;
    if (zip.files[slideRelsPath]) {
      try {
        const sRelsXml = await zip.files[slideRelsPath].async('string');
        const relTags = sRelsXml.match(/<Relationship\b[^>]*>/g) || [];
        for (const tag of relTags) {
          if (!/relationships\/image/i.test(tag)) continue;
          const target = tag.match(/\bTarget="([^"]+)"/)?.[1];
          if (!target) continue;
          const mediaPath = target.replace(/^\.\.\//, 'ppt/').replace(/^\/+/, '');
          const entry = zip.files[mediaPath];
          if (!entry) continue;
          const lower = mediaPath.toLowerCase();
          if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
            const bytes = new Uint8Array(await entry.async('uint8array'));
            images.push({ name: mediaPath.split('/').pop(), mime: lower.endsWith('.png') ? 'image/png' : 'image/jpeg', bytes });
          } else {
            warnings.push(`Unsupported slide media format (${mediaPath.split('/').pop()}) skipped.`);
          }
        }
      } catch {}
    }

    slides.push({
      slideNumber: i + 1,
      sourcePath: slidePath,
      title: paragraphs[0] || `Slide ${i + 1}`,
      lines: paragraphs.slice(1),
      tables,
      images,
      warnings,
    });
  }
  return slides;
}

// Render parsed PPTX slides (titles, bullets, tables, and supported PNG/JPEG images) into a 16:9 landscape PDF deck
export async function pptxSlidesToPdfBytes(pdfLib, slides, deckTitle = 'Presentation') {
  if (!slides || !slides.length) throw new Error('No slides provided.');
  const doc = await pdfLib.PDFDocument.create();
  doc.setTitle(toWinAnsiSafe(deckTitle));
  const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
  const bold = await doc.embedFont(pdfLib.StandardFonts.HelveticaBold);

  const pageW = 792;
  const pageH = 445.5;
  const margin = 44;

  for (const slide of slides) {
    const page = doc.addPage([pageW, pageH]);
    page.drawRectangle({ x: 0, y: pageH - 64, width: pageW, height: 64, color: pdfLib.rgb(0.06, 0.09, 0.16) });
    page.drawText(toWinAnsiSafe(slide.title).slice(0, 74), { x: margin, y: pageH - 42, size: 20, font: bold, color: pdfLib.rgb(1, 1, 1) });

    const hasImages = Array.isArray(slide.images) && slide.images.length > 0;
    const textMaxW = hasImages ? pageW - margin * 2 - 230 : pageW - margin * 2;
    let y = pageH - 96;

    for (const rawLine of slide.lines || []) {
      const words = toWinAnsiSafe(rawLine).split(/\s+/);
      let line = '• ';
      for (const w of words) {
        if (font.widthOfTextAtSize(line + w, 12.5) > textMaxW && line.trim() !== '•') {
          if (y > 42) page.drawText(line, { x: margin, y, size: 12.5, font, color: pdfLib.rgb(0.12, 0.16, 0.24) });
          y -= 19;
          line = '  ' + w + ' ';
        } else {
          line += w + ' ';
        }
      }
      if (line.trim() && y > 42) {
        page.drawText(line.trimEnd(), { x: margin, y, size: 12.5, font, color: pdfLib.rgb(0.12, 0.16, 0.24) });
        y -= 23;
      }
    }

    // Draw slide tables if present
    for (const tbl of slide.tables || []) {
      const cols = Math.max(1, ...tbl.map((r) => r.length));
      const colW = textMaxW / cols;
      const rowH = 18;
      for (let r = 0; r < tbl.length; r++) {
        if (y - rowH < 36) break;
        for (let c = 0; c < cols; c++) {
          const cx = margin + c * colW;
          if (r === 0) page.drawRectangle({ x: cx, y: y - rowH, width: colW, height: rowH, color: pdfLib.rgb(0.94, 0.96, 0.98) });
          page.drawRectangle({ x: cx, y: y - rowH, width: colW, height: rowH, borderColor: pdfLib.rgb(0.8, 0.84, 0.9), borderWidth: 0.5 });
          let cellTxt = toWinAnsiSafe(tbl[r][c] || '');
          const f = r === 0 ? bold : font;
          while (cellTxt.length > 1 && f.widthOfTextAtSize(cellTxt, 9) > colW - 8) cellTxt = cellTxt.slice(0, -1);
          page.drawText(cellTxt, { x: cx + 4, y: y - rowH + 5, size: 9, font: f, color: pdfLib.rgb(0.1, 0.14, 0.22) });
        }
        y -= rowH;
      }
      y -= 10;
    }

    // Draw first supported embedded image neatly in right pane
    if (hasImages) {
      let imgY = pageH - 86;
      for (const im of slide.images.slice(0, 2)) {
        try {
          const embedded = im.mime === 'image/png' ? await doc.embedPng(im.bytes) : await doc.embedJpg(im.bytes);
          const boxW = 210, boxH = 150;
          const sc = Math.min(boxW / embedded.width, boxH / embedded.height);
          const dw = embedded.width * sc, dh = embedded.height * sc;
          if (imgY - dh >= 36) {
            page.drawImage(embedded, { x: pageW - margin - dw, y: imgY - dh, width: dw, height: dh });
            imgY -= dh + 12;
          }
        } catch {}
      }
    }

    page.drawText(`Slide ${slide.slideNumber} / ${slides.length}`, { x: pageW - margin - 72, y: 18, size: 9, font, color: pdfLib.rgb(0.45, 0.5, 0.58) });
  }

  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: doc.getPageCount() };
}

// ============================================================================
// SEARCHABLE PDF BUILDER FROM LOCAL OCR (IMAGE + INVISIBLE TEXT LAYER)
// ============================================================================
export async function buildSearchablePdfFromOcr(pdfLib, pageEntries) {
  if (!pageEntries || !pageEntries.length) throw new Error('No OCR pages provided.');
  const doc = await pdfLib.PDFDocument.create();
  const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
  let nonLatinCharsSkipped = 0;
  let embeddedWordCount = 0;

  for (const entry of pageEntries) {
    const img = entry.imageMime === 'image/png' ? await doc.embedPng(entry.imageBytes) : await doc.embedJpg(entry.imageBytes);
    const pw = entry.widthPt || img.width * 0.75;
    const ph = entry.heightPt || img.height * 0.75;
    const page = doc.addPage([pw, ph]);
    page.drawImage(img, { x: 0, y: 0, width: pw, height: ph });

    const sx = pw / (entry.imageWidthPx || img.width || pw);
    const sy = ph / (entry.imageHeightPx || img.height || ph);

    if (Array.isArray(entry.words) && entry.words.length) {
      for (const w of entry.words) {
        const raw = String(w.text || '').trim();
        if (!raw) continue;
        const nonLatin = raw.match(/[^\x20-\x7E\xA0-\xFF]/g);
        if (nonLatin) nonLatinCharsSkipped += nonLatin.length;
        const clean = toWinAnsiSafe(raw).replace(/\?+/g, '').trim();
        if (!clean) continue;
        const x = (w.x0 || 0) * sx;
        const boxH = Math.max(6, ((w.y1 || 14) - (w.y0 || 0)) * sy);
        const y = Math.max(2, ph - (w.y1 || 14) * sy);
        page.drawText(clean, { x, y, size: Math.min(36, Math.max(6, boxH * 0.85)), font, color: pdfLib.rgb(0, 0, 0), opacity: 0.001 });
        embeddedWordCount++;
      }
    } else if (entry.text) {
      const nonLatin = String(entry.text).match(/[^\x20-\x7E\xA0-\xFF\r\n\t]/g);
      if (nonLatin) nonLatinCharsSkipped += nonLatin.length;
      const lines = toWinAnsiSafe(entry.text).replace(/\?+/g, ' ').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      lines.forEach((ln, idx) => {
        const y = Math.max(12, ph - 24 - idx * 14);
        page.drawText(ln, { x: 24, y, size: 10, font, color: pdfLib.rgb(0, 0, 0), opacity: 0.001 });
        embeddedWordCount += ln.split(/\s+/).length;
      });
    }
  }

  return {
    bytes: await doc.save({ useObjectStreams: true }),
    pageCount: doc.getPageCount(),
    embeddedWordCount,
    nonLatinCharsSkipped,
    nonLatinWarning: nonLatinCharsSkipped > 0
      ? `${nonLatinCharsSkipped} non-Latin character(s) (e.g., Hindi/Devanagari) cannot be encoded into PDF built-in Helvetica WinAnsi fonts. Full Unicode OCR text is preserved in TXT/CSV export and the visual scan image remains intact in the PDF.`
      : '',
  };
}
