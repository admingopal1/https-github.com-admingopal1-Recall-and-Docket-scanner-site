// Pure, unit-testable PDF processing engine built on @cantoo/pdf-lib.
// Every function accepts the loaded pdfLib module so it runs identically in browser ESM and Node tests.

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

export async function imagesToPdfBytes(pdfLib, images, opts = {}) {
  // images: [{ bytes: Uint8Array, mime: 'image/jpeg' | 'image/png' }]
  if (!images.length) throw new Error('Add at least one image to create a PDF.');
  const doc = await pdfLib.PDFDocument.create();
  const pageSize = opts.pageSize || 'A4'; // A4 | Letter | fit
  const orientation = opts.orientation || 'auto'; // auto | portrait | landscape
  const margin = Math.max(0, Math.min(100, Number(opts.margin ?? 24)));

  const SIZES = {
    A4: [595.28, 841.89],
    Letter: [612, 792],
  };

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
    const scale = Math.min(availW / iw, availH / ih, 1);
    const drawW = pageSize === 'fit' ? iw : iw * Math.min(availW / iw, availH / ih);
    const drawH = pageSize === 'fit' ? ih : ih * Math.min(availW / iw, availH / ih);
    const dx = (pw - drawW) / 2;
    const dy = (ph - drawH) / 2;
    void scale;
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
    const text = String(opts.text || '').trim();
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
  const format = opts.format || 'n_of_total'; // n | page_n | n_of_total | page_n_of_total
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
    String(txt || '')
      .replace(/\{page\}/gi, String(idx + 1))
      .replace(/\{total\}/gi, String(pages.length))
      .replace(/\{date\}/gi, new Date().toLocaleDateString());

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
  const text = String(opts.text || '').trim();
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
  // Preserve basic metadata
  if (decrypted.getTitle()) cleanDoc.setTitle(decrypted.getTitle());
  if (decrypted.getAuthor()) cleanDoc.setAuthor(decrypted.getAuthor());
  if (decrypted.getSubject()) cleanDoc.setSubject(decrypted.getSubject());
  return { bytes: await cleanDoc.save({ useObjectStreams: true }), pageCount: cleanDoc.getPageCount() };
}

export async function readPdfMetadata(pdfLib, buffer) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const firstPage = doc.getPageCount() > 0 ? doc.getPage(0).getSize() : { width: 0, height: 0 };
  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
    pageCount: doc.getPageCount(),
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
  const kw = String(meta.keywords || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  doc.setKeywords(kw);
  if (meta.creator !== undefined) doc.setCreator(String(meta.creator || ''));
  doc.setModificationDate(new Date());
  return await doc.save({ useObjectStreams: true });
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
  };
}
