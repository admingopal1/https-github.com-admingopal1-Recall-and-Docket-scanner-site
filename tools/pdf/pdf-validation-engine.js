// PDF Validation, Properties, Font Inventory, Accessibility Audit (PDF/UA checks),
// and LCS Document Diff / Visual Diff Engine.

import { validatePdfHeader } from './pdf-shared.js';

// Inspect PDF version, page dimension consistency, embedded fonts, and PDF/UA accessibility indicators
export async function inspectPdfValidationAndAccessibility(pdfLib, buffer) {
  const hdr = validatePdfHeader(buffer);
  if (!hdr.ok) throw new Error(hdr.error);

  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const { PDFName, PDFDict } = pdfLib;
  const pages = doc.getPages();

  // 1. Page dimension distribution
  const sizeCounts = new Map();
  let landscapeCount = 0;
  let portraitCount = 0;
  pages.forEach((p) => {
    const { width, height } = p.getSize();
    const key = `${Math.round(width)}×${Math.round(height)} pt`;
    sizeCounts.set(key, (sizeCounts.get(key) || 0) + 1);
    if (width > height) landscapeCount++;
    else portraitCount++;
  });
  const uniqueSizes = Array.from(sizeCounts.entries()).map(([dim, count]) => ({ dim, count }));

  // 2. Font inventory & embedded status
  const fontMap = new Map();
  let figureTagsTotal = 0;
  let figureTagsWithAlt = 0;

  try {
    for (const [, obj] of doc.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFDict)) continue;
      const type = obj.get(PDFName.of('Type'));
      if (type && String(type) === '/Font') {
        const baseFont = obj.get(PDFName.of('BaseFont'));
        const sub = obj.get(PDFName.of('Subtype'));
        const name = baseFont ? String(baseFont).replace(/^\//, '') : 'UnnamedFont';
        const subtype = sub ? String(sub).replace(/^\//, '') : 'Font';
        let embedded = false;
        const fd = obj.lookup(PDFName.of('FontDescriptor'));
        if (fd && typeof fd.get === 'function') {
          embedded = Boolean(
            fd.get(PDFName.of('FontFile')) ||
            fd.get(PDFName.of('FontFile2')) ||
            fd.get(PDFName.of('FontFile3'))
          );
        }
        if (!fontMap.has(name)) fontMap.set(name, { name, subtype, embedded });
      }
      // Count /Figure structure elements & /Alt attributes for accessibility
      const sTag = obj.get(PDFName.of('S'));
      if (sTag && String(sTag) === '/Figure') {
        figureTagsTotal++;
        if (obj.get(PDFName.of('Alt'))) figureTagsWithAlt++;
      }
    }
  } catch {}

  const fonts = Array.from(fontMap.values());

  // 3. PDF/UA Accessibility Indicators
  const catalog = doc.catalog;
  const hasStructTree = Boolean(catalog.get(PDFName.of('StructTreeRoot')));
  const markInfo = catalog.lookup(PDFName.of('MarkInfo'));
  const isMarked = Boolean(markInfo && typeof markInfo.get === 'function' && String(markInfo.get(PDFName.of('Marked'))) === 'true');
  const langObj = catalog.lookup(PDFName.of('Lang'));
  const language = langObj?.decodeText ? langObj.decodeText() : (langObj?.asString ? langObj.asString() : '');
  const title = doc.getTitle() || '';
  const vp = catalog.lookup(PDFName.of('ViewerPreferences'));
  const displayDocTitle = Boolean(vp && typeof vp.get === 'function' && String(vp.get(PDFName.of('DisplayDocTitle'))) === 'true');
  const hasOutlines = Boolean(catalog.get(PDFName.of('Outlines')));

  const checks = [
    {
      id: 'tagged',
      label: 'Tagged PDF Structure (/StructTreeRoot)',
      status: hasStructTree && isMarked ? 'pass' : hasStructTree ? 'warn' : 'fail',
      detail: hasStructTree && isMarked
        ? 'Document includes logical structure tree and Marked=true.'
        : hasStructTree
          ? 'Structure tree exists, but /MarkInfo /Marked is not set to true.'
          : 'Not a Tagged PDF. Screen readers must guess reading order.',
    },
    {
      id: 'lang',
      label: 'Document Language (/Lang)',
      status: language ? 'pass' : 'fail',
      detail: language ? `Language declared as "${language}".` : 'No primary document language set on catalog.',
    },
    {
      id: 'title',
      label: 'Document Title & Window Display',
      status: title && displayDocTitle ? 'pass' : title ? 'warn' : 'fail',
      detail: title
        ? (displayDocTitle ? `Title "${title}" set with DisplayDocTitle enabled.` : `Title "${title}" is set, but DisplayDocTitle viewer preference is off.`)
        : 'Document Title metadata is empty.',
    },
    {
      id: 'bookmarks',
      label: 'Navigation Bookmarks (/Outlines)',
      status: hasOutlines ? 'pass' : (pages.length <= 3 ? 'pass' : 'warn'),
      detail: hasOutlines
        ? 'Document contains navigation bookmarks/outline.'
        : (pages.length <= 3 ? 'Short document (≤3 pages); bookmarks optional.' : `${pages.length}-page document has no outline bookmarks.`),
    },
    {
      id: 'alt_text',
      label: 'Figure Alt-Text Coverage',
      status: figureTagsTotal === 0 ? (hasStructTree ? 'pass' : 'warn') : (figureTagsWithAlt === figureTagsTotal ? 'pass' : 'fail'),
      detail: figureTagsTotal === 0
        ? (hasStructTree ? 'No untagged Figure elements found.' : 'Untagged document — figure alt-text cannot be verified structurally.')
        : `${figureTagsWithAlt} of ${figureTagsTotal} Figure structure tag(s) include /Alt descriptions.`,
    },
  ];

  return {
    pdfVersion: hdr.version,
    byteLength: hdr.byteLength,
    pageCount: pages.length,
    isEncrypted: doc.isEncrypted,
    hasMixedPageSizes: uniqueSizes.length > 1,
    uniqueSizes,
    portraitCount,
    landscapeCount,
    fonts,
    accessibility: {
      isTagged: hasStructTree && isMarked,
      language,
      title,
      displayDocTitle,
      hasOutlines,
      figureTagsTotal,
      figureTagsWithAlt,
      checks,
    },
  };
}

// Proper Longest Common Subsequence (LCS) line diff for accurate order-preserving PDF text comparison
export function comparePdfTextLines(textA, textB) {
  const a = String(textA || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const b = String(textB || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

  // Guard quadratic DP for very dense pages by capping at 450 lines per side
  const MAX = 450;
  const la = a.slice(0, MAX);
  const lb = b.slice(0, MAX);
  const m = la.length;
  const n = lb.length;

  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (la[i] === lb[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
    }
  }

  const ops = [];
  let i = 0, j = 0, added = 0, removed = 0, unchanged = 0;
  while (i < m && j < n) {
    if (la[i] === lb[j]) {
      ops.push({ type: 'same', text: la[i] });
      unchanged++;
      i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: 'del', text: la[i] });
      removed++;
      i++;
    } else {
      ops.push({ type: 'add', text: lb[j] });
      added++;
      j++;
    }
  }
  while (i < m) { ops.push({ type: 'del', text: la[i++] }); removed++; }
  while (j < n) { ops.push({ type: 'add', text: lb[j++] }); added++; }

  return { ops, added, removed, unchanged, isIdentical: added === 0 && removed === 0 };
}

// Compute pixel difference count + RGBA heatmap overlay (highlights differences in crimson)
export function computeVisualDiffRgba(rgbaA, rgbaB, width, height, threshold = 32) {
  const pxCount = width * height;
  const out = new Uint8ClampedArray(pxCount * 4);
  let diffPixels = 0;
  for (let i = 0; i < pxCount * 4; i += 4) {
    const dr = Math.abs(rgbaA[i] - rgbaB[i]);
    const dg = Math.abs(rgbaA[i + 1] - rgbaB[i + 1]);
    const db = Math.abs(rgbaA[i + 2] - rgbaB[i + 2]);
    if (dr + dg + db > threshold) {
      diffPixels++;
      out[i] = 220;
      out[i + 1] = 38;
      out[i + 2] = 38;
      out[i + 3] = 235;
    } else {
      // Soft grayscale background of original page
      const gray = Math.round(0.299 * rgbaA[i] + 0.587 * rgbaA[i + 1] + 0.114 * rgbaA[i + 2]);
      const faded = Math.min(255, Math.round(gray * 0.45 + 140));
      out[i] = faded;
      out[i + 1] = faded;
      out[i + 2] = faded;
      out[i + 3] = 255;
    }
  }
  const diffPercent = pxCount > 0 ? Number(((diffPixels / pxCount) * 100).toFixed(2)) : 0;
  return { rgba: out, diffPixels, totalPixels: pxCount, diffPercent };
}
