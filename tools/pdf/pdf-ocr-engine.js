// PDF OCR & Document Intelligence Engine:
// - Scanned PDF detection (checks text-layer density vs image operators)
// - Image preprocessing for OCR (grayscale + contrast stretch / Otsu adaptive binarization)
// - OCR confidence reporting (document average, per-page confidence, low-confidence word warnings)
// - Searchable PDF generation (scanned image + invisible positioned text layer)

import { toWinAnsiSafe } from './pdf-shared.js';

// Inspect a PDF.js document to classify whether pages are text-based, scanned/image-only, or mixed
export async function detectScannedPdfPages(pdfJs, pdfDoc, { maxSamplePages = 20, minTextChars = 20 } = {}) {
  const total = pdfDoc.numPages;
  const sampleCount = Math.min(total, Math.max(1, maxSamplePages));
  const scannedPages = [];
  const textPages = [];
  const imageOps = [
    pdfJs.OPS?.paintImageXObject,
    pdfJs.OPS?.paintJpegXObject,
    pdfJs.OPS?.paintImageXObjectRepeat,
  ].filter(Boolean);

  for (let p = 1; p <= sampleCount; p++) {
    const page = await pdfDoc.getPage(p);
    const tc = await page.getTextContent();
    const charCount = tc.items.map((it) => it.str || '').join('').replace(/\s+/g, '').length;
    let hasImages = false;
    if (charCount < minTextChars) {
      try {
        const ops = await page.getOperatorList();
        hasImages = ops.fnArray.some((fn) => imageOps.includes(fn));
      } catch {}
    }
    if (typeof page.cleanup === 'function') page.cleanup();

    if (charCount < minTextChars && hasImages) {
      scannedPages.push(p);
    } else if (charCount < minTextChars) {
      scannedPages.push(p);
    } else {
      textPages.push(p);
    }
  }

  const classification =
    scannedPages.length === sampleCount ? 'scanned' :
    scannedPages.length === 0 ? 'digital' : 'mixed';

  return {
    totalPages: total,
    sampledPages: sampleCount,
    scannedPages,
    textPages,
    classification,
    isLikelyScanned: classification === 'scanned' || scannedPages.length > textPages.length,
  };
}

// Preprocess raw RGBA pixel buffer before OCR:
// - grayscale conversion + luminance histogram contrast stretch + optional Otsu binarization
// Works identically on browser ImageData.data and Node Uint8ClampedArray for testing.
export function preprocessRgbaForOcr(rgba, width, height, { binarize = false, contrastBoost = true } = {}) {
  if (!rgba || !width || !height) return { rgba, threshold: null };
  const out = new Uint8ClampedArray(rgba.length);
  const pxCount = width * height;
  const lum = new Uint8Array(pxCount);
  let minL = 255, maxL = 0;

  for (let i = 0, p = 0; i < pxCount; i++, p += 4) {
    // Rec. 709 luminance
    const y = Math.round(0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2]);
    lum[i] = y;
    if (y < minL) minL = y;
    if (y > maxL) maxL = y;
  }

  // Contrast stretch if dynamic range is compressed
  const span = maxL - minL;
  const hist = new Uint32Array(256);
  for (let i = 0; i < pxCount; i++) {
    let v = lum[i];
    if (contrastBoost && span > 12 && span < 235) {
      v = Math.max(0, Math.min(255, Math.round(((v - minL) * 255) / span)));
    }
    lum[i] = v;
    hist[v]++;
  }

  let threshold = null;
  if (binarize) {
    // Otsu's global threshold method
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0, wB = 0, maxVar = -1, bestT = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = pxCount - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > maxVar) {
        maxVar = between;
        bestT = t;
      }
    }
    threshold = bestT;
  }

  for (let i = 0, p = 0; i < pxCount; i++, p += 4) {
    const v = threshold !== null ? (lum[i] >= threshold ? 255 : 0) : lum[i];
    out[p] = v;
    out[p + 1] = v;
    out[p + 2] = v;
    out[p + 3] = 255;
  }

  return { rgba: out, threshold };
}

// Compute structured OCR confidence report from Tesseract page outputs
export function summarizeOcrConfidence(pageEntries = []) {
  if (!pageEntries.length) {
    return { avgConfidence: null, lowConfidenceWords: 0, totalWords: 0, pageBreakdown: [], rating: 'unknown' };
  }
  let weightedSum = 0;
  let totalWords = 0;
  let lowConfidenceWords = 0;
  let pageConfSum = 0;
  let pageConfCount = 0;
  const pageBreakdown = [];

  pageEntries.forEach((entry, idx) => {
    const words = Array.isArray(entry.words) ? entry.words : [];
    const wordConfs = words.map((w) => Number(w.confidence)).filter((n) => Number.isFinite(n) && n >= 0);
    const lowOnPage = wordConfs.filter((c) => c < 65).length;
    lowConfidenceWords += lowOnPage;
    totalWords += words.length;

    let pageConf = Number.isFinite(Number(entry.confidence)) ? Number(entry.confidence) : null;
    if (pageConf === null && wordConfs.length) {
      pageConf = wordConfs.reduce((a, b) => a + b, 0) / wordConfs.length;
    }
    if (pageConf !== null) {
      pageConfSum += pageConf;
      pageConfCount++;
      weightedSum += pageConf * Math.max(1, words.length);
    }
    pageBreakdown.push({
      pageNumber: entry.pageNumber || idx + 1,
      confidence: pageConf !== null ? Math.round(pageConf) : null,
      wordCount: words.length,
      lowConfidenceWords: lowOnPage,
    });
  });

  const avgConfidence = pageConfCount > 0 ? Math.round(pageConfSum / pageConfCount) : null;
  const rating =
    avgConfidence === null ? 'unknown' :
    avgConfidence >= 85 ? 'high' :
    avgConfidence >= 65 ? 'moderate' : 'low';

  return { avgConfidence, lowConfidenceWords, totalWords, pageBreakdown, rating };
}

// Build a Searchable PDF from OCR page entries (original scan image + invisible positioned text layer)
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
