// PDF Page Organization Engine: merge, split, organize, reverse, crop, resize/normalize,
// images-to-PDF, N-up contact sheets, and saddle-stitch booklet imposition.

import { parsePageRanges, toWinAnsiSafe } from './pdf-shared.js';

export const PAGE_SIZE_PRESETS = {
  A3: [841.89, 1190.55],
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  A6: [297.64, 419.53],
  B5: [498.9, 708.66],
  Letter: [612, 792],
  Legal: [612, 1008],
  Tabloid: [792, 1224],
};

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
  } else if (mode === 'evenOdd') {
    const odd = [];
    const even = [];
    for (let i = 0; i < total; i++) {
      if (i % 2 === 0) odd.push(i);
      else even.push(i);
    }
    if (odd.length) groups.push({ label: 'odd_pages', indices: odd });
    if (even.length) groups.push({ label: 'even_pages', indices: even });
  } else if (mode === 'halve') {
    if (total < 2) {
      groups.push({ label: 'part_1_p1-1', indices: [0] });
    } else {
      const mid = Math.ceil(total / 2);
      groups.push({ label: `half_1_p1-${mid}`, indices: Array.from({ length: mid }, (_, i) => i) });
      groups.push({ label: `half_2_p${mid + 1}-${total}`, indices: Array.from({ length: total - mid }, (_, i) => mid + i) });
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

// Normalize / resize all pages to standard presets (A3-A6, B5, Letter, Legal, Tabloid) or custom pt dimensions
export async function resizePdfPages(
  pdfLib,
  buffer,
  targetSize = 'A4',
  { autoOrientation = true, orientation = 'auto', margin = 12, customWidthPt = null, customHeightPt = null } = {}
) {
  const src = await pdfLib.PDFDocument.load(buffer);
  const out = await pdfLib.PDFDocument.create();
  let [baseW, baseH] = PAGE_SIZE_PRESETS[targetSize] || PAGE_SIZE_PRESETS.A4;
  if (targetSize === 'custom' && Number(customWidthPt) >= 72 && Number(customHeightPt) >= 72) {
    baseW = Math.min(5000, Number(customWidthPt));
    baseH = Math.min(5000, Number(customHeightPt));
  }
  const pad = Math.max(0, Math.min(144, Number(margin) || 0));

  for (const srcPage of src.getPages()) {
    const { width: sw, height: sh } = srcPage.getSize();
    let isLand = false;
    if (orientation === 'landscape') isLand = true;
    else if (orientation === 'portrait') isLand = false;
    else isLand = autoOrientation && sw > sh;

    const tw = targetSize === 'custom' ? baseW : (isLand ? baseH : baseW);
    const th = targetSize === 'custom' ? baseH : (isLand ? baseW : baseH);
    const newPage = out.addPage([tw, th]);
    const embedded = await out.embedPage(srcPage);
    const availW = Math.max(24, tw - pad * 2);
    const availH = Math.max(24, th - pad * 2);
    const scale = Math.min(availW / sw, availH / sh);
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

// Alternate & Mix (Interleave) two PDFs — ideal for simplex front/back duplex scanning
export async function interleavePdfBuffers(pdfLib, primaryBuffer, secondaryBuffer, { reverseSecond = false } = {}) {
  const docA = await pdfLib.PDFDocument.load(primaryBuffer);
  const docB = await pdfLib.PDFDocument.load(secondaryBuffer);
  const countA = docA.getPageCount();
  const countB = docB.getPageCount();
  if (countA === 0 && countB === 0) throw new Error('Both PDFs are empty.');

  const out = await pdfLib.PDFDocument.create();
  const maxLen = Math.max(countA, countB);
  for (let i = 0; i < maxLen; i++) {
    if (i < countA) {
      const [pA] = await out.copyPages(docA, [i]);
      out.addPage(pA);
    }
    if (i < countB) {
      const bIdx = reverseSecond ? (countB - 1 - i) : i;
      const [pB] = await out.copyPages(docB, [bIdx]);
      out.addPage(pB);
    }
  }
  return {
    bytes: await out.save({ useObjectStreams: true }),
    pageCount: out.getPageCount(),
    primaryPages: countA,
    secondaryPages: countB,
  };
}

// True Vector Overlay / Letterhead PDF Engine:
// Stamps an overlay/letterhead PDF cleanly underneath ('underlay') or on top ('overlay') of every base page.
export async function overlayPdfBuffers(
  pdfLib,
  baseBuffer,
  overlayBuffer,
  { position = 'underlay', repeatMode = 'repeat', opacity = 1.0 } = {}
) {
  const baseDoc = await pdfLib.PDFDocument.load(baseBuffer);
  const ovDoc = await pdfLib.PDFDocument.load(overlayBuffer);
  const basePages = baseDoc.getPages();
  const ovPages = ovDoc.getPages();
  if (!basePages.length) throw new Error('Base PDF has no pages.');
  if (!ovPages.length) throw new Error('Overlay/Letterhead PDF has no pages.');

  const clampedOpacity = Math.max(0.05, Math.min(1, Number(opacity) || 1));
  const out = await pdfLib.PDFDocument.create();
  const embeddedOvCache = new Map();

  const getEmbeddedOv = async (idx) => {
    if (!embeddedOvCache.has(idx)) {
      embeddedOvCache.set(idx, await out.embedPage(ovPages[idx]));
    }
    return embeddedOvCache.get(idx);
  };

  for (let i = 0; i < basePages.length; i++) {
    const srcPage = basePages[i];
    const { width: bw, height: bh } = srcPage.getSize();
    const outPage = out.addPage([bw, bh]);
    const embBase = await out.embedPage(srcPage);

    let ovIdx = -1;
    if (repeatMode === 'match') {
      if (i < ovPages.length) ovIdx = i;
    } else if (repeatMode === 'cycle') {
      ovIdx = i % ovPages.length;
    } else {
      // 'repeat' — repeat page 1 of letterhead on every page
      ovIdx = 0;
    }

    const drawOverlayLayer = async () => {
      if (ovIdx < 0) return;
      const embOv = await getEmbeddedOv(ovIdx);
      const scale = Math.min(bw / embOv.width, bh / embOv.height);
      const dw = embOv.width * scale;
      const dh = embOv.height * scale;
      outPage.drawPage(embOv, {
        x: (bw - dw) / 2,
        y: (bh - dh) / 2,
        width: dw,
        height: dh,
        opacity: clampedOpacity,
      });
    };

    if (position === 'underlay') {
      await drawOverlayLayer();
      outPage.drawPage(embBase, { x: 0, y: 0, width: bw, height: bh });
    } else {
      outPage.drawPage(embBase, { x: 0, y: 0, width: bw, height: bh });
      await drawOverlayLayer();
    }
  }

  return {
    bytes: await out.save({ useObjectStreams: true }),
    pageCount: out.getPageCount(),
    position,
    repeatMode,
  };
}

// Cut 2-Up / Double-Page Book Scans in Half (Pure Vector Crop/Clip — Zero Rasterization)
export async function cutPdfPagesInHalf(pdfLib, buffer, { direction = 'vertical', order = 'ltr' } = {}) {
  const src = await pdfLib.PDFDocument.load(buffer);
  const srcPages = src.getPages();
  if (!srcPages.length) throw new Error('PDF contains no pages.');

  const out = await pdfLib.PDFDocument.create();
  for (const page of srcPages) {
    const { width: w, height: h } = page.getSize();
    if (direction === 'horizontal') {
      const halfH = h / 2;
      const topEmb = await out.embedPage(page, { left: 0, bottom: halfH, right: w, top: h });
      const botEmb = await out.embedPage(page, { left: 0, bottom: 0, right: w, top: halfH });
      const first = order === 'rtl' ? botEmb : topEmb;
      const second = order === 'rtl' ? topEmb : botEmb;
      const p1 = out.addPage([w, halfH]);
      p1.drawPage(first, { x: 0, y: 0, width: w, height: halfH });
      const p2 = out.addPage([w, halfH]);
      p2.drawPage(second, { x: 0, y: 0, width: w, height: halfH });
    } else {
      const halfW = w / 2;
      const leftEmb = await out.embedPage(page, { left: 0, bottom: 0, right: halfW, top: h });
      const rightEmb = await out.embedPage(page, { left: halfW, bottom: 0, right: w, top: h });
      const first = order === 'rtl' ? rightEmb : leftEmb;
      const second = order === 'rtl' ? leftEmb : rightEmb;
      const p1 = out.addPage([halfW, h]);
      p1.drawPage(first, { x: 0, y: 0, width: halfW, height: h });
      const p2 = out.addPage([halfW, h]);
      p2.drawPage(second, { x: 0, y: 0, width: halfW, height: h });
    }
  }

  return {
    bytes: await out.save({ useObjectStreams: true }),
    sourcePages: srcPages.length,
    pageCount: out.getPageCount(),
    direction,
    order,
  };
}

// Saddle-stitch Booklet Imposition (2-up landscape duplex spreads: [N, 1], [2, N-1], [N-2, 3], [4, N-3] ...)
// Pads to a multiple of 4 pages with blank pages so folded sheets print in exact reading order.
export async function createBookletPdf(pdfLib, buffer, opts = {}) {
  const src = await pdfLib.PDFDocument.load(buffer);
  const total = src.getPageCount();
  if (total < 1) throw new Error('PDF contains no pages.');

  const paddedTotal = Math.ceil(total / 4) * 4;
  const [baseW, baseH] = PAGE_SIZE_PRESETS[opts.sheetSize || 'A4'] || PAGE_SIZE_PRESETS.A4;
  const sheetW = baseH; // Landscape sheet width (e.g., 841.89 pt for A4)
  const sheetH = baseW; // Landscape sheet height (e.g., 595.28 pt for A4)
  const halfW = sheetW / 2;
  const margin = Math.max(0, Math.min(36, Number(opts.margin ?? 12)));
  const drawFoldGuide = opts.drawFoldGuide !== false;

  const out = await pdfLib.PDFDocument.create();
  const srcPages = src.getPages();
  const embeddedCache = new Map();

  const getEmbedded = async (zeroIdx) => {
    if (zeroIdx < 0 || zeroIdx >= total) return null;
    if (!embeddedCache.has(zeroIdx)) {
      embeddedCache.set(zeroIdx, await out.embedPage(srcPages[zeroIdx]));
    }
    return embeddedCache.get(zeroIdx);
  };

  const spreads = [];
  for (let s = 0; s < paddedTotal / 2; s++) {
    const isFront = s % 2 === 0;
    const leftIdx = isFront ? paddedTotal - 1 - s : s;
    const rightIdx = isFront ? s : paddedTotal - 1 - s;
    spreads.push([leftIdx, rightIdx]);
  }

  for (const [leftIdx, rightIdx] of spreads) {
    const sheet = out.addPage([sheetW, sheetH]);
    if (drawFoldGuide) {
      sheet.drawLine({
        start: { x: halfW, y: 12 },
        end: { x: halfW, y: sheetH - 12 },
        thickness: 0.4,
        color: pdfLib.rgb(0.8, 0.84, 0.9),
      });
    }
    const drawHalf = async (idx, offsetX) => {
      const emb = await getEmbedded(idx);
      if (!emb) return;
      const availW = halfW - margin * 2;
      const availH = sheetH - margin * 2;
      const scale = Math.min(availW / emb.width, availH / emb.height);
      const dw = emb.width * scale;
      const dh = emb.height * scale;
      sheet.drawPage(emb, {
        x: offsetX + (halfW - dw) / 2,
        y: (sheetH - dh) / 2,
        width: dw,
        height: dh,
      });
    };
    await drawHalf(leftIdx, 0);
    await drawHalf(rightIdx, halfW);
  }

  return {
    bytes: await out.save({ useObjectStreams: true }),
    sourcePages: total,
    paddedPages: paddedTotal,
    sheetCount: out.getPageCount(),
    spreadOrder: spreads.map(([l, r]) => [l < total ? l + 1 : null, r < total ? r + 1 : null]),
  };
}

export async function imagesToPdfBytes(pdfLib, images, opts = {}) {
  if (!images.length) throw new Error('Add at least one image to create a PDF.');
  const doc = await pdfLib.PDFDocument.create();
  const pageSize = opts.pageSize || 'A4';
  const orientation = opts.orientation || 'auto';
  const margin = Math.max(0, Math.min(100, Number(opts.margin ?? 24)));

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
      const [baseW, baseH] = PAGE_SIZE_PRESETS[pageSize] || PAGE_SIZE_PRESETS.A4;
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
