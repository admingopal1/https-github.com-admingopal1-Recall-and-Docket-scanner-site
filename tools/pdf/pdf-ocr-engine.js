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

// Estimate skew angle (-maxAngle..+maxAngle deg) via horizontal projection profile variance on dark pixels
export function estimateDeskewAngle(rgba, width, height, { maxAngle = 8, step = 0.5 } = {}) {
  if (!rgba || width < 16 || height < 16) return 0;
  // Downsample to <= 320px wide for fast main-thread execution
  const scale = width > 320 ? 320 / width : 1;
  const sw = Math.max(16, Math.round(width * scale));
  const sh = Math.max(16, Math.round(height * scale));
  const darkPts = [];

  for (let y = 0; y < sh; y++) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    for (let x = 0; x < sw; x++) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const p = (sy * width + sx) * 4;
      const lum = 0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2];
      if (lum < 155) darkPts.push(x - sw / 2, y - sh / 2);
    }
  }
  if (darkPts.length < 40) return 0;

  let bestAngle = 0;
  let bestScore = -1;
  const bins = new Uint32Array(sh + 40);

  for (let deg = -maxAngle; deg <= maxAngle + 1e-6; deg += step) {
    const rad = (deg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    bins.fill(0);
    for (let i = 0; i < darkPts.length; i += 2) {
      const rx = darkPts[i];
      const ry = darkPts[i + 1];
      const ny = Math.round(rx * sinA + ry * cosA + sh / 2 + 20);
      if (ny >= 0 && ny < bins.length) bins[ny]++;
    }
    let score = 0;
    for (let b = 0; b < bins.length; b++) score += bins[b] * bins[b];
    if (score > bestScore) {
      bestScore = score;
      bestAngle = Math.round(deg * 10) / 10;
    }
  }
  return Math.abs(bestAngle) < 0.3 ? 0 : bestAngle;
}

// Full Scan Enhancement pipeline on RGBA pixels (works identically in browser ImageData and Node tests):
// 1) Optional margin crop, 2) Rotation + fine Deskew with white paper fill,
// 3) Background shadow cleanup, 4) 3x3 median speckle noise reduction,
// 5) Grayscale / Contrast boost / Local Adaptive Threshold or Otsu binarization.
export function enhanceScanRgba(rgba, width, height, opts = {}) {
  if (!rgba || !width || !height) return { rgba, width, height, appliedDeskewDeg: 0 };
  const {
    rotateDeg = 0,
    autoDeskew = false,
    deskewDeg = 0,
    cropTopPct = 0,
    cropRightPct = 0,
    cropBottomPct = 0,
    cropLeftPct = 0,
    backgroundCleanup = false,
    noiseReduction = false,
    grayscale = true,
    contrastBoost = true,
    thresholdMode = 'none', // 'none' | 'otsu' | 'adaptive'
  } = opts;

  let cur = rgba instanceof Uint8ClampedArray ? new Uint8ClampedArray(rgba) : new Uint8ClampedArray(rgba);
  let w = width;
  let h = height;

  // Step 1: Margin crop
  const ct = Math.max(0, Math.min(35, Number(cropTopPct) || 0)) / 100;
  const cr = Math.max(0, Math.min(35, Number(cropRightPct) || 0)) / 100;
  const cb = Math.max(0, Math.min(35, Number(cropBottomPct) || 0)) / 100;
  const cl = Math.max(0, Math.min(35, Number(cropLeftPct) || 0)) / 100;
  if (ct > 0 || cr > 0 || cb > 0 || cl > 0) {
    const x0 = Math.floor(w * cl);
    const y0 = Math.floor(h * ct);
    const nw = Math.max(8, Math.floor(w * (1 - cl - cr)));
    const nh = Math.max(8, Math.floor(h * (1 - ct - cb)));
    const cropped = new Uint8ClampedArray(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
      const srcOff = ((y0 + y) * w + x0) * 4;
      cropped.set(cur.subarray(srcOff, srcOff + nw * 4), y * nw * 4);
    }
    cur = cropped;
    w = nw;
    h = nh;
  }

  // Step 2: 90-degree rotation
  const rot90 = (((Number(rotateDeg) || 0) % 360) + 360) % 360;
  if (rot90 === 90 || rot90 === 180 || rot90 === 270) {
    const nw = (rot90 === 90 || rot90 === 270) ? h : w;
    const nh = (rot90 === 90 || rot90 === 270) ? w : h;
    const rot = new Uint8ClampedArray(nw * nh * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let nx = x, ny = y;
        if (rot90 === 90) { nx = h - 1 - y; ny = x; }
        else if (rot90 === 180) { nx = w - 1 - x; ny = h - 1 - y; }
        else if (rot90 === 270) { nx = y; ny = w - 1 - x; }
        const sp = (y * w + x) * 4;
        const dp = (ny * nw + nx) * 4;
        rot[dp] = cur[sp]; rot[dp + 1] = cur[sp + 1]; rot[dp + 2] = cur[sp + 2]; rot[dp + 3] = 255;
      }
    }
    cur = rot;
    w = nw;
    h = nh;
  }

  // Step 3: Auto or manual fine deskew rotation with white paper fill
  const appliedDeskewDeg = autoDeskew ? estimateDeskewAngle(cur, w, h) : (Number(deskewDeg) || 0);
  if (Math.abs(appliedDeskewDeg) >= 0.25) {
    const rad = (-appliedDeskewDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const cx = w / 2;
    const cy = h / 2;
    const deskewed = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const sx = Math.round(dx * cosA - dy * sinA + cx);
        const sy = Math.round(dx * sinA + dy * cosA + cy);
        const dp = (y * w + x) * 4;
        if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
          const sp = (sy * w + sx) * 4;
          deskewed[dp] = cur[sp]; deskewed[dp + 1] = cur[sp + 1]; deskewed[dp + 2] = cur[sp + 2]; deskewed[dp + 3] = 255;
        } else {
          deskewed[dp] = 255; deskewed[dp + 1] = 255; deskewed[dp + 2] = 255; deskewed[dp + 3] = 255;
        }
      }
    }
    cur = deskewed;
  }

  // Extract luminance channel for tonal/filter passes
  const pxCount = w * h;
  let lum = new Uint8Array(pxCount);
  for (let i = 0, p = 0; i < pxCount; i++, p += 4) {
    lum[i] = Math.round(0.2126 * cur[p] + 0.7152 * cur[p + 1] + 0.0722 * cur[p + 2]);
  }

  // Step 4: Background shadow cleanup using fast integral-image local illumination normalization
  if (backgroundCleanup && w >= 8 && h >= 8) {
    const integ = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      for (let x = 0; x < w; x++) {
        rowSum += lum[y * w + x];
        integ[(y + 1) * (w + 1) + (x + 1)] = integ[y * (w + 1) + (x + 1)] + rowSum;
      }
    }
    const rad = Math.max(8, Math.min(28, Math.round(Math.min(w, h) * 0.04)));
    const cleaned = new Uint8Array(pxCount);
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - rad);
      const y2 = Math.min(h - 1, y + rad);
      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - rad);
        const x2 = Math.min(w - 1, x + rad);
        const area = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum = integ[(y2 + 1) * (w + 1) + (x2 + 1)]
          - integ[y1 * (w + 1) + (x2 + 1)]
          - integ[(y2 + 1) * (w + 1) + x1]
          + integ[y1 * (w + 1) + x1];
        const bg = Math.max(40, sum / area);
        const ratio = (lum[y * w + x] / bg) * 245;
        cleaned[y * w + x] = Math.max(0, Math.min(255, Math.round(ratio)));
      }
    }
    lum = cleaned;
  }

  // Step 5: 3x3 median filter for salt-and-pepper scanner dust removal
  if (noiseReduction && w >= 3 && h >= 3) {
    const den = new Uint8Array(lum);
    const win = new Uint8Array(9);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        let k = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) win[k++] = lum[(y + dy) * w + (x + dx)];
        }
        win.sort();
        den[y * w + x] = win[4];
      }
    }
    lum = den;
  }

  // Step 6: Contrast boost + Adaptive or Otsu thresholding
  if (thresholdMode === 'adaptive' && w >= 8 && h >= 8) {
    const integ = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      for (let x = 0; x < w; x++) {
        rowSum += lum[y * w + x];
        integ[(y + 1) * (w + 1) + (x + 1)] = integ[y * (w + 1) + (x + 1)] + rowSum;
      }
    }
    const r = Math.max(6, Math.min(18, Math.round(Math.min(w, h) * 0.025)));
    const out = new Uint8ClampedArray(pxCount * 4);
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - r), y2 = Math.min(h - 1, y + r);
      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - r), x2 = Math.min(w - 1, x + r);
        const area = (x2 - x1 + 1) * (y2 - y1 + 1);
        const mean = (integ[(y2 + 1) * (w + 1) + (x2 + 1)] - integ[y1 * (w + 1) + (x2 + 1)] - integ[(y2 + 1) * (w + 1) + x1] + integ[y1 * (w + 1) + x1]) / area;
        const v = lum[y * w + x] < mean - 12 ? 0 : 255;
        const p = (y * w + x) * 4;
        out[p] = v; out[p + 1] = v; out[p + 2] = v; out[p + 3] = 255;
      }
    }
    return { rgba: out, width: w, height: h, appliedDeskewDeg };
  }

  if (grayscale || thresholdMode === 'otsu' || backgroundCleanup || noiseReduction) {
    const grayRgba = new Uint8ClampedArray(pxCount * 4);
    for (let i = 0, p = 0; i < pxCount; i++, p += 4) {
      grayRgba[p] = lum[i]; grayRgba[p + 1] = lum[i]; grayRgba[p + 2] = lum[i]; grayRgba[p + 3] = 255;
    }
    const fin = preprocessRgbaForOcr(grayRgba, w, h, {
      binarize: thresholdMode === 'otsu',
      contrastBoost,
    });
    return { rgba: fin.rgba, width: w, height: h, appliedDeskewDeg, threshold: fin.threshold };
  }

  return { rgba: cur, width: w, height: h, appliedDeskewDeg };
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
