// Project Phoenix — Professional PDF Pro Engine
// Pure browser-local & Node-testable PDF-lib operations:
// - Blank PDF creation, page duplicate/replace/extract/rotate-range/blank-page removal, flatten
// - Embedded PDF XObject image inspection, in-place replacement & deletion
// - Real ISO-32000 PDF Outlines (/Outlines), clickable Table of Contents page, and /PageLabels
// - Hyperlink (/URI & /GoTo) inspection, editing, and deletion
// - Cryptographic digital signature (/FT /Sig, /ByteRange, /SubFilter, /Contents) structural inspector
// - Full document properties, embedded fonts inventory, and accessibility (/Lang, /MarkInfo, DisplayDocTitle)

import { parsePageRanges, toWinAnsiSafe } from './pdf-shared.js';
import { PAGE_SIZE_PRESETS } from './pdf-page-engine.js';

function decodePdfTextObj(obj) {
  if (!obj) return '';
  try {
    if (typeof obj.decodeText === 'function') return obj.decodeText();
    if (typeof obj.asString === 'function') return obj.asString();
    return String(obj.toString?.() || '').replace(/^\(|\)$/g, '');
  } catch {
    return '';
  }
}

function decodePdfStreamToLatin1(pdfLib, streamObj) {
  if (!streamObj) return '';
  try {
    let raw;
    if (typeof streamObj.getContents === 'function') {
      raw = streamObj.getContents();
    } else if (streamObj.contents instanceof Uint8Array) {
      raw = streamObj.contents;
    } else {
      return '';
    }
    const filter = streamObj.dict?.lookup?.(pdfLib.PDFName.of('Filter'));
    const fStr = filter ? String(filter.toString()) : '';
    if (fStr.includes('FlateDecode') && typeof pdfLib.decodePDFRawStream === 'function') {
      raw = pdfLib.decodePDFRawStream(streamObj).decode();
    }
    let out = '';
    for (let i = 0; i < raw.length; i++) out += String.fromCharCode(raw[i]);
    return out;
  } catch {
    return '';
  }
}

function latin1ToBytes(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xff;
  return bytes;
}

function resolveZeroBasedPageIndices(rangeSpecOrPages, total) {
  if (Array.isArray(rangeSpecOrPages)) {
    const out = [];
    const seen = new Set();
    for (const n of rangeSpecOrPages) {
      const idx = Number(n) - 1;
      if (Number.isInteger(idx) && idx >= 0 && idx < total && !seen.has(idx)) {
        seen.add(idx);
        out.push(idx);
      }
    }
    return out;
  }
  const s = String(rangeSpecOrPages || '').trim().toLowerCase();
  if (s === 'all') return Array.from({ length: total }, (_, i) => i);
  return parsePageRanges(String(rangeSpecOrPages || '1'), total, { grouped: false });
}

// ============================================================================
// 1. BLANK PDF & ADVANCED PAGE MANAGEMENT
// ============================================================================

export async function createBlankPdf(pdfLib, { pageSize = 'A4', orientation = 'portrait', pageCount = 1 } = {}) {
  const doc = await pdfLib.PDFDocument.create();
  const [bw, bh] = PAGE_SIZE_PRESETS[pageSize] || PAGE_SIZE_PRESETS.A4;
  const w = orientation === 'landscape' ? bh : bw;
  const h = orientation === 'landscape' ? bw : bh;
  const count = Math.max(1, Math.min(50, Number(pageCount) || 1));
  for (let i = 0; i < count; i++) {
    doc.addPage([w, h]);
  }
  doc.setCreator('Ops Workspace PDF Studio');
  doc.setCreationDate(new Date());
  return await doc.save({ useObjectStreams: true });
}

export async function duplicatePdfPage(pdfLib, buffer, pageIndex = 0) {
  const src = await pdfLib.PDFDocument.load(buffer);
  const total = src.getPageCount();
  const idx = Math.max(0, Math.min(total - 1, Number(pageIndex) || 0));
  const out = await pdfLib.PDFDocument.create();
  const order = [];
  for (let i = 0; i < total; i++) {
    order.push(i);
    if (i === idx) order.push(i);
  }
  const copied = await out.copyPages(src, order);
  copied.forEach((p) => out.addPage(p));
  return await out.save({ useObjectStreams: true });
}

export async function replacePdfPage(pdfLib, targetBuffer, targetPageIndex, replacementBuffer, sourcePageIndex = 0) {
  const targetDoc = await pdfLib.PDFDocument.load(targetBuffer);
  const replDoc = await pdfLib.PDFDocument.load(replacementBuffer);
  const total = targetDoc.getPageCount();
  const replTotal = replDoc.getPageCount();
  if (total < 1) throw new Error('Target PDF has no pages.');
  if (replTotal < 1) throw new Error('Replacement PDF has no pages.');

  const tIdx = Math.max(0, Math.min(total - 1, Number(targetPageIndex) || 0));
  const rIdx = Math.max(0, Math.min(replTotal - 1, Number(sourcePageIndex) || 0));

  const out = await pdfLib.PDFDocument.create();
  for (let i = 0; i < total; i++) {
    if (i === tIdx) {
      const [repPage] = await out.copyPages(replDoc, [rIdx]);
      out.addPage(repPage);
    } else {
      const [origPage] = await out.copyPages(targetDoc, [i]);
      out.addPage(origPage);
    }
  }
  return await out.save({ useObjectStreams: true });
}

export async function extractPdfPages(pdfLib, buffer, rangeSpecOrPages) {
  const src = await pdfLib.PDFDocument.load(buffer);
  const total = src.getPageCount();
  const indices = resolveZeroBasedPageIndices(rangeSpecOrPages, total);
  if (!indices.length) throw new Error('Select at least one page to extract.');
  const out = await pdfLib.PDFDocument.create();
  const copied = await out.copyPages(src, indices);
  copied.forEach((p) => out.addPage(p));
  return await out.save({ useObjectStreams: true });
}

export async function rotateSelectedPdfPages(pdfLib, buffer, rangeSpecOrPages = 'all', deltaDegrees = 90) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const pages = doc.getPages();
  const total = pages.length;
  const indices = resolveZeroBasedPageIndices(rangeSpecOrPages, total);
  const delta = Number(deltaDegrees) || 90;

  for (const i of indices) {
    const p = pages[i];
    if (!p) continue;
    const cur = p.getRotation().angle || 0;
    p.setRotation(pdfLib.degrees(((cur + delta) % 360 + 360) % 360));
  }
  return await doc.save({ useObjectStreams: true });
}

export async function detectBlankPdfPages(firstArg, secondArg) {
  // Support BOTH (pdfJs, pdfJsDoc) AND (pdfLib, buffer)
  if (secondArg && typeof secondArg.getPage === 'function' && typeof secondArg.numPages === 'number') {
    const pdfJs = firstArg;
    const pdfJsDoc = secondArg;
    const OPS = pdfJs?.OPS || {};
    const paintOps = new Set([
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintImageMaskXObject,
      OPS.paintJpegXObject,
      OPS.paintFormXObjectBegin,
      OPS.stroke,
      OPS.closeStroke,
      OPS.fill,
      OPS.eoFill,
      OPS.fillStroke,
      OPS.eoFillStroke,
      OPS.closeFillStroke,
      OPS.closeEOFillStroke,
      OPS.shadingFill,
    ].filter((v) => typeof v === 'number'));

    const blankPages = [];
    for (let p = 1; p <= pdfJsDoc.numPages; p++) {
      const page = await pdfJsDoc.getPage(p);
      try {
        const tc = await page.getTextContent();
        const hasText = (tc.items || []).some((it) => String(it.str || '').trim().length > 0);
        if (hasText) continue;

        const annots = typeof page.getAnnotations === 'function' ? await page.getAnnotations() : [];
        if (Array.isArray(annots) && annots.length > 0) continue;

        let hasPaint = false;
        if (typeof page.getOperatorList === 'function') {
          const opList = await page.getOperatorList();
          const fnArr = opList?.fnArray || [];
          for (let i = 0; i < fnArr.length; i++) {
            if (paintOps.has(fnArr[i])) {
              hasPaint = true;
              break;
            }
          }
        }
        if (!hasPaint) blankPages.push(p);
      } finally {
        if (typeof page.cleanup === 'function') page.cleanup();
      }
    }
    return { totalPages: pdfJsDoc.numPages, blankPages };
  }

  const pdfLib = firstArg;
  const buffer = secondArg;
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const { PDFName, PDFArray } = pdfLib;
  const pages = doc.getPages();
  const blankPages = [];

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const contents = page.node.lookup(PDFName.of('Contents'));
    let combined = '';
    if (contents instanceof PDFArray) {
      for (let k = 0; k < contents.size(); k++) {
        combined += ' ' + decodePdfStreamToLatin1(pdfLib, contents.lookup(k));
      }
    } else if (contents) {
      combined = decodePdfStreamToLatin1(pdfLib, contents);
    }

    const hasDrawOps = /\b(Tj|TJ|Do|sh|BI)\b|['"]\s*$|(\b(f|F|f\*|S|s|B|B\*|b|b\*)\b)/.test(combined);
    const annots = page.node.lookup(PDFName.of('Annots'));
    const hasAnnots = annots instanceof PDFArray && annots.size() > 0;
    if (!combined.trim() || (!hasDrawOps && !hasAnnots)) {
      blankPages.push(i + 1);
    }
  }
  return { totalPages: pages.length, blankPages };
}

export async function removeBlankPdfPages(pdfLib, buffer, explicitBlankOneBased = null) {
  const detected = Array.isArray(explicitBlankOneBased)
    ? { blankPages: explicitBlankOneBased }
    : await detectBlankPdfPages(pdfLib, buffer);
  const src = await pdfLib.PDFDocument.load(buffer);
  const total = src.getPageCount();
  const blankSet = new Set((detected.blankPages || []).map((n) => Number(n) - 1));
  const keepIndices = [];
  for (let i = 0; i < total; i++) {
    if (!blankSet.has(i)) keepIndices.push(i);
  }
  if (!keepIndices.length) {
    throw new Error('All pages appear blank — at least one page must remain in a PDF.');
  }
  if (keepIndices.length === total) {
    return {
      bytes: await src.save({ useObjectStreams: true }),
      removedPages: [],
      removedCount: 0,
      remainingPages: total,
      pageCount: total,
    };
  }
  const out = await pdfLib.PDFDocument.create();
  const copied = await out.copyPages(src, keepIndices);
  copied.forEach((p) => out.addPage(p));
  const removedPages = Array.from(blankSet).filter((i) => i >= 0 && i < total).sort((a, b) => a - b).map((i) => i + 1);
  const remaining = out.getPageCount();
  return {
    bytes: await out.save({ useObjectStreams: true }),
    removedPages,
    removedCount: removedPages.length,
    remainingPages: remaining,
    pageCount: remaining,
  };
}

export async function flattenEntirePdf(pdfLib, buffer) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const { PDFName, PDFArray } = pdfLib;
  try {
    const form = doc.getForm();
    if (form.getFields().length > 0) form.flatten();
  } catch {
    // Document may not have AcroForms
  }

  for (const page of doc.getPages()) {
    const annots = page.node.lookup(PDFName.of('Annots'));
    if (annots instanceof PDFArray) {
      const keep = [];
      for (let i = 0; i < annots.size(); i++) {
        const ref = annots.get(i);
        const dict = annots.lookup(i);
        const subtype = dict?.lookup?.(PDFName.of('Subtype'))?.toString?.() || '';
        // Keep hyperlinks, remove interactive non-flattened widget/markup annotations
        if (subtype === '/Link') keep.push(ref);
      }
      if (keep.length === 0) page.node.delete(PDFName.of('Annots'));
      else {
        const next = PDFArray.withContext(doc.context);
        keep.forEach((r) => next.push(r));
        page.node.set(PDFName.of('Annots'), next);
      }
    }
  }
  return await doc.save({ useObjectStreams: true });
}

// ============================================================================
// 2. EMBEDDED PDF IMAGE INSPECTOR, REPLACER & DELETER
// ============================================================================

export async function inspectEmbeddedPdfImages(pdfLib, buffer, filterPageIndex = null) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const { PDFName, PDFDict } = pdfLib;
  const pages = doc.getPages();
  const images = [];

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    if (typeof filterPageIndex === 'number' && pIdx !== filterPageIndex) continue;
    const res = pages[pIdx].node.lookup(PDFName.of('Resources'));
    const xObj = res instanceof PDFDict ? res.lookup(PDFName.of('XObject')) : null;
    if (!(xObj instanceof PDFDict)) continue;

    for (const [keyObj] of xObj.entries()) {
      const name = String(keyObj.toString()).replace(/^\//, '');
      const stream = xObj.lookup(keyObj);
      const dict = stream?.dict;
      if (!dict) continue;
      const subtype = dict.lookup(PDFName.of('Subtype'))?.toString?.() || '';
      if (subtype !== '/Image') continue;

      const width = Number(dict.lookup(PDFName.of('Width'))?.toString?.() || 0);
      const height = Number(dict.lookup(PDFName.of('Height'))?.toString?.() || 0);
      const bpc = Number(dict.lookup(PDFName.of('BitsPerComponent'))?.toString?.() || 8);
      const filter = dict.lookup(PDFName.of('Filter'))?.toString?.() || 'Raw';
      const byteLength = stream.contents?.byteLength || 0;
      images.push({
        pageIndex: pIdx,
        pageNumber: pIdx + 1,
        name,
        xObjectName: name,
        width,
        height,
        bitsPerComponent: bpc,
        filter: filter.replace(/^\//, ''),
        byteLength,
      });
    }
  }
  return images;
}

export async function replaceOrDeleteEmbeddedPdfImage(pdfLib, buffer, opts = {}) {
  const {
    pageIndex = 0,
    xObjectName,
    action = 'replace',
    newImageBytes = null,
    imageBytes = null,
    newImageMime = null,
    mime = null,
  } = opts;
  if (!xObjectName) throw new Error('Select an embedded image XObject name.');
  const doc = await pdfLib.PDFDocument.load(buffer);
  const { PDFName, PDFDict, PDFArray } = pdfLib;
  const page = doc.getPages()[pageIndex];
  if (!page) throw new Error('Target page not found.');

  const res = page.node.lookup(PDFName.of('Resources'));
  const xObj = res instanceof PDFDict ? res.lookup(PDFName.of('XObject')) : null;
  if (!(xObj instanceof PDFDict)) throw new Error('No XObject image resources found on this page.');

  const cleanName = String(xObjectName).replace(/^\//, '');
  const keyName = PDFName.of(cleanName);
  if (!xObj.get(keyName)) throw new Error(`Image /${cleanName} not found on page ${pageIndex + 1}.`);

  if (action === 'delete') {
    // Strip `/<cleanName> Do` invocations from page content stream(s) and remove XObject resource
    const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const doRegex = new RegExp(`/${escaped}\\s+Do\\b`, 'g');
    const contents = page.node.lookup(PDFName.of('Contents'));
    if (contents instanceof PDFArray) {
      let combined = '';
      for (let k = 0; k < contents.size(); k++) {
        combined += '\n' + decodePdfStreamToLatin1(pdfLib, contents.lookup(k));
      }
      const cleaned = combined.replace(doRegex, '');
      const newStream = doc.context.flateStream(latin1ToBytes(cleaned));
      page.node.set(PDFName.of('Contents'), doc.context.register(newStream));
    } else if (contents) {
      const srcText = decodePdfStreamToLatin1(pdfLib, contents);
      const cleaned = srcText.replace(doRegex, '');
      const newStream = doc.context.flateStream(latin1ToBytes(cleaned));
      page.node.set(PDFName.of('Contents'), doc.context.register(newStream));
    }
    xObj.delete(keyName);
  } else {
    const imgData = newImageBytes || imageBytes;
    const imgMime = newImageMime || mime || 'image/png';
    if (!imgData) throw new Error('Provide a PNG or JPEG image to replace the existing image.');
    const embedded = imgMime === 'image/jpeg'
      ? await doc.embedJpg(imgData)
      : await doc.embedPng(imgData);
    xObj.set(keyName, embedded.ref);
  }

  return await doc.save({ useObjectStreams: true });
}

// ============================================================================
// 3. REAL PDF BOOKMARKS (/Outlines), CLICKABLE TOC PAGE & PAGE LABELS
// ============================================================================

export async function writePdfBookmarksToCatalog(pdfLib, buffer, bookmarks = []) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const { PDFName, PDFHexString, PDFNumber, PDFArray } = pdfLib;
  const pages = doc.getPages();
  const valid = (bookmarks || [])
    .map((b) => ({
      title: String(b?.title || b?.label || '').trim(),
      pageNumber: Math.max(1, Math.min(pages.length, Number(b?.pageNumber) || 1)),
    }))
    .filter((b) => b.title.length > 0);

  if (!valid.length) {
    doc.catalog.delete(PDFName.of('Outlines'));
    return await doc.save({ useObjectStreams: true });
  }

  const outlineRoot = doc.context.obj({ Type: PDFName.of('Outlines') });
  const rootRef = doc.context.register(outlineRoot);

  const itemDicts = valid.map((bm) => {
    const pageRef = pages[bm.pageNumber - 1].ref;
    const dest = PDFArray.withContext(doc.context);
    dest.push(pageRef);
    dest.push(PDFName.of('Fit'));
    const dict = doc.context.obj({
      Title: PDFHexString.fromText(bm.title),
      Parent: rootRef,
      Dest: dest,
    });
    return { dict, ref: doc.context.register(dict) };
  });

  for (let i = 0; i < itemDicts.length; i++) {
    if (i > 0) itemDicts[i].dict.set(PDFName.of('Prev'), itemDicts[i - 1].ref);
    if (i < itemDicts.length - 1) itemDicts[i].dict.set(PDFName.of('Next'), itemDicts[i + 1].ref);
  }

  outlineRoot.set(PDFName.of('First'), itemDicts[0].ref);
  outlineRoot.set(PDFName.of('Last'), itemDicts[itemDicts.length - 1].ref);
  outlineRoot.set(PDFName.of('Count'), PDFNumber.of(itemDicts.length));
  doc.catalog.set(PDFName.of('Outlines'), rootRef);
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));

  return await doc.save({ useObjectStreams: true });
}

export async function generateTocPageInPdf(pdfLib, buffer, bookmarks = [], { title = 'Table of Contents' } = {}) {
  const normalizedBm = (bookmarks || [])
    .map((b) => ({
      title: String(b?.title || b?.label || '').trim(),
      pageNumber: Number(b?.pageNumber) || 1,
    }))
    .filter((b) => b.title.length > 0);

  if (!normalizedBm.length) throw new Error('Add at least one bookmark before generating a Table of Contents page.');
  const src = await pdfLib.PDFDocument.load(buffer);
  const { PDFName, PDFArray } = pdfLib;
  const out = await pdfLib.PDFDocument.create();
  const [firstW, firstH] = src.getPageCount() > 0
    ? (() => { const s = src.getPage(0).getSize(); return [s.width, s.height]; })()
    : PAGE_SIZE_PRESETS.A4;

  const tocPage = out.addPage([firstW, firstH]);
  const copied = await out.copyPages(src, src.getPageIndices());
  copied.forEach((p) => out.addPage(p));

  const bold = await out.embedFont(pdfLib.StandardFonts.HelveticaBold);
  const regular = await out.embedFont(pdfLib.StandardFonts.Helvetica);

  const marginX = 52;
  let y = firstH - 64;
  tocPage.drawText(toWinAnsiSafe(title), {
    x: marginX,
    y,
    size: 20,
    font: bold,
    color: pdfLib.rgb(0.06, 0.09, 0.16),
  });
  y -= 14;
  tocPage.drawLine({
    start: { x: marginX, y },
    end: { x: firstW - marginX, y },
    thickness: 1,
    color: pdfLib.rgb(0.8, 0.84, 0.9),
  });
  y -= 26;

  const annotsArr = PDFArray.withContext(out.context);
  const outPages = out.getPages();

  for (const bm of normalizedBm) {
    if (y < 52) break;
    const label = toWinAnsiSafe(String(bm.title || 'Section').slice(0, 72));
    // Target shifts by +1 because TOC was inserted as Page 1
    const shiftedPageNum = Math.max(2, Math.min(outPages.length, (Number(bm.pageNumber) || 1) + 1));
    const pageStr = String(shiftedPageNum);
    const pw = regular.widthOfTextAtSize(pageStr, 11.5);

    tocPage.drawText(label, { x: marginX, y, size: 11.5, font: regular, color: pdfLib.rgb(0.11, 0.25, 0.58) });
    tocPage.drawText(pageStr, { x: firstW - marginX - pw, y, size: 11.5, font: bold, color: pdfLib.rgb(0.28, 0.33, 0.41) });

    // Internal /GoTo link annotation
    const targetRef = outPages[shiftedPageNum - 1].ref;
    const dest = PDFArray.withContext(out.context);
    dest.push(targetRef);
    dest.push(PDFName.of('Fit'));
    const linkRef = out.context.register(out.context.obj({
      Type: PDFName.of('Annot'),
      Subtype: PDFName.of('Link'),
      Rect: [marginX, y - 4, firstW - marginX, y + 14],
      Border: [0, 0, 0],
      Dest: dest,
    }));
    annotsArr.push(linkRef);
    y -= 22;
  }

  if (annotsArr.size() > 0) {
    tocPage.node.set(PDFName.of('Annots'), annotsArr);
  }

  const shiftedBookmarks = [
    { title, pageNumber: 1 },
    ...normalizedBm.map((b) => ({ title: b.title, pageNumber: Math.min(outPages.length, (Number(b.pageNumber) || 1) + 1) })),
  ];
  const rawWithToc = await out.save({ useObjectStreams: true });
  return await writePdfBookmarksToCatalog(pdfLib, rawWithToc, shiftedBookmarks);
}

export async function setPdfPageLabels(pdfLib, buffer, rules = []) {
  // rules: [{ startPage: 1, style: 'decimal'|'roman-lower'|'roman-upper'|'alpha-lower'|'alpha-upper'|'none', prefix: '', startNum/startNumber: 1 }]
  const doc = await pdfLib.PDFDocument.load(buffer);
  const { PDFName, PDFNumber, PDFString, PDFArray } = pdfLib;
  const styleMap = {
    decimal: 'D',
    'roman-lower': 'r',
    'roman-upper': 'R',
    'alpha-lower': 'a',
    'alpha-upper': 'A',
  };
  const total = doc.getPageCount();
  const normalized = (rules || [])
    .map((r) => ({
      startIdx: Math.max(0, Math.min(total - 1, (Number(r.startPage) || 1) - 1)),
      style: styleMap[r.style] || null,
      prefix: toWinAnsiSafe(String(r.prefix || '')),
      startNum: Math.max(1, Number(r.startNum ?? r.startNumber) || 1),
    }))
    .sort((a, b) => a.startIdx - b.startIdx);

  if (!normalized.length) {
    doc.catalog.delete(PDFName.of('PageLabels'));
    return await doc.save({ useObjectStreams: true });
  }

  // Ensure a rule exists at index 0 per ISO-32000-1 §12.4.2
  if (normalized[0].startIdx !== 0) {
    normalized.unshift({ startIdx: 0, style: 'D', prefix: '', startNum: 1 });
  }

  const nums = PDFArray.withContext(doc.context);
  for (const r of normalized) {
    const entry = doc.context.obj({});
    if (r.style) entry.set(PDFName.of('S'), PDFName.of(r.style));
    if (r.prefix) entry.set(PDFName.of('P'), PDFString.of(r.prefix));
    if (r.startNum !== 1) entry.set(PDFName.of('St'), PDFNumber.of(r.startNum));
    nums.push(PDFNumber.of(r.startIdx));
    nums.push(entry);
  }
  doc.catalog.set(PDFName.of('PageLabels'), doc.context.obj({ Nums: nums }));
  return await doc.save({ useObjectStreams: true });
}

// ============================================================================
// 4. HYPERLINK (/URI & /GoTo) INSPECTOR, EDITOR & DELETER
// ============================================================================

export async function inspectPageHyperlinks(pdfLib, buffer, filterPageIndex = null) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const { PDFName, PDFArray, PDFDict } = pdfLib;
  const pages = doc.getPages();
  const links = [];

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    if (typeof filterPageIndex === 'number' && pIdx !== filterPageIndex) continue;
    const annots = pages[pIdx].node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    for (let aIdx = 0; aIdx < annots.size(); aIdx++) {
      const dict = annots.lookup(aIdx);
      if (!(dict instanceof PDFDict)) continue;
      const subtype = dict.lookup(PDFName.of('Subtype'))?.toString?.() || '';
      if (subtype !== '/Link') continue;

      let kind = 'unknown';
      let url = '';
      let targetPage = null;
      const action = dict.lookup(PDFName.of('A'));
      if (action instanceof PDFDict) {
        const s = action.lookup(PDFName.of('S'))?.toString?.() || '';
        if (s === '/URI') {
          kind = 'url';
          url = decodePdfTextObj(action.lookup(PDFName.of('URI')));
        } else if (s === '/GoTo') {
          kind = 'page';
          const d = action.lookup(PDFName.of('D'));
          if (d instanceof PDFArray && d.size() > 0) {
            const pRef = d.get(0);
            const found = pages.findIndex((p) => p.ref === pRef);
            if (found >= 0) targetPage = found + 1;
          }
        }
      }
      if (kind === 'unknown') {
        const dest = dict.lookup(PDFName.of('Dest'));
        if (dest instanceof PDFArray && dest.size() > 0) {
          kind = 'page';
          const pRef = dest.get(0);
          const found = pages.findIndex((p) => p.ref === pRef);
          if (found >= 0) targetPage = found + 1;
        }
      }
      links.push({ pageIndex: pIdx, pageNumber: pIdx + 1, annotIndex: aIdx, kind, url, targetPage });
    }
  }
  return links;
}

export async function updateOrDeletePageHyperlink(pdfLib, buffer, opts = {}) {
  const { pageIndex = 0, annotIndex = 0, action = 'delete', url = '', targetPage = null } = opts;
  const doc = await pdfLib.PDFDocument.load(buffer);
  const { PDFName, PDFArray, PDFString } = pdfLib;
  const pages = doc.getPages();
  const page = pages[pageIndex];
  if (!page) throw new Error('Target page not found.');
  const annots = page.node.lookup(PDFName.of('Annots'));
  if (!(annots instanceof PDFArray) || annotIndex < 0 || annotIndex >= annots.size()) {
    throw new Error('Hyperlink annotation not found.');
  }

  if (action === 'delete') {
    annots.remove(annotIndex);
    if (annots.size() === 0) page.node.delete(PDFName.of('Annots'));
  } else {
    const dict = annots.lookup(annotIndex);
    if (targetPage != null && Number(targetPage) >= 1 && Number(targetPage) <= pages.length) {
      dict.delete(PDFName.of('A'));
      const dest = PDFArray.withContext(doc.context);
      dest.push(pages[Number(targetPage) - 1].ref);
      dest.push(PDFName.of('Fit'));
      dict.set(PDFName.of('Dest'), dest);
    } else if (/^https?:\/\//i.test(String(url || '').trim())) {
      dict.delete(PDFName.of('Dest'));
      const actionRef = doc.context.register(doc.context.obj({
        Type: PDFName.of('Action'),
        S: PDFName.of('URI'),
        URI: PDFString.of(String(url).trim()),
      }));
      dict.set(PDFName.of('A'), actionRef);
    } else {
      throw new Error('Enter a valid https:// URL or a valid internal page number.');
    }
  }
  return await doc.save({ useObjectStreams: true });
}

// ============================================================================
// 5. CRYPTOGRAPHIC DIGITAL SIGNATURE INSPECTOR (HONEST STRUCTURAL PARSING)
// ============================================================================

export async function inspectPdfDigitalSignatures(pdfLib, buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const doc = await pdfLib.PDFDocument.load(bytes, { ignoreEncryption: true });
  const { PDFName, PDFDict, PDFArray } = pdfLib;
  const signatures = [];

  const inspectSigDict = (fieldName, fieldDict) => {
    const v = fieldDict?.lookup?.(PDFName.of('V'));
    if (!(v instanceof PDFDict)) {
      signatures.push({
        fieldName,
        signed: false,
        status: 'Unsigned signature placeholder field',
        subFilter: '',
        signerName: '',
        reason: '',
        location: '',
        signingTime: '',
        byteRange: null,
        coversFullDocument: false,
        hasDerContents: false,
      });
      return;
    }
    const subFilter = String(v.lookup(PDFName.of('SubFilter'))?.toString?.() || '').replace(/^\//, '');
    const signerName = decodePdfTextObj(v.lookup(PDFName.of('Name')));
    const reason = decodePdfTextObj(v.lookup(PDFName.of('Reason')));
    const location = decodePdfTextObj(v.lookup(PDFName.of('Location')));
    const signingTime = decodePdfTextObj(v.lookup(PDFName.of('M')));
    const contents = v.lookup(PDFName.of('Contents'));
    const contentsHex = contents?.asString ? contents.asString() : String(contents?.toString?.() || '');
    const hasDerContents = contentsHex.replace(/[<>0\s]/g, '').length > 16;

    let byteRange = null;
    let coversFullDocument = false;
    const brObj = v.lookup(PDFName.of('ByteRange'));
    if (brObj instanceof PDFArray && brObj.size() === 4) {
      byteRange = [0, 1, 2, 3].map((i) => Number(brObj.lookup(i)?.toString?.() || 0));
      coversFullDocument = byteRange[0] === 0 && (byteRange[2] + byteRange[3] >= bytes.byteLength - 4);
    }

    signatures.push({
      fieldName,
      signed: hasDerContents,
      status: hasDerContents
        ? (coversFullDocument ? 'Cryptographic signature dictionary present (ByteRange covers full file; CA trust-chain requires external PKI verifier)' : 'Cryptographic signature dictionary present (partial ByteRange / incremental update detected)')
        : 'Signature dictionary present without PKCS#7 payload',
      subFilter,
      signerName,
      reason,
      location,
      signingTime,
      byteRange,
      coversFullDocument,
      hasDerContents,
    });
  };

  try {
    const form = doc.getForm();
    for (const f of form.getFields()) {
      const ft = f?.acroField?.dict?.lookup?.(PDFName.of('FT'))?.toString?.() || '';
      if (ft === '/Sig') {
        inspectSigDict(f.getName(), f.acroField.dict);
      }
    }
  } catch {
    // Ignore documents without AcroForms
  }

  const note = 'Browser-local inspector verifies PDF /Sig structures, signer metadata, and ByteRange coverage. Full cryptographic X.509 certificate chain & revocation (OCSP/CRL) verification requires a desktop PKI trust store.';
  return {
    hasSignatures: signatures.length > 0,
    count: signatures.length,
    signedCount: signatures.filter((s) => s.signed).length,
    signatures,
    limitationNote: note,
    note,
  };
}

// ============================================================================
// 6. FULL DOCUMENT PROPERTIES, FONTS & ACCESSIBILITY METADATA
// ============================================================================

export async function inspectPdfDocumentDetails(pdfLib, buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const doc = await pdfLib.PDFDocument.load(bytes, { ignoreEncryption: true });
  const { PDFName, PDFDict } = pdfLib;
  const pages = doc.getPages();
  const firstSize = pages.length ? pages[0].getSize() : { width: 0, height: 0 };
  const orientation = firstSize.width > firstSize.height ? 'Landscape' : firstSize.width < firstSize.height ? 'Portrait' : 'Square';

  // Collect all unique font base names across pages
  const fonts = new Set();
  for (const p of pages) {
    const res = p.node.lookup(PDFName.of('Resources'));
    const fontDict = res instanceof PDFDict ? res.lookup(PDFName.of('Font')) : null;
    if (!(fontDict instanceof PDFDict)) continue;
    for (const [k] of fontDict.entries()) {
      const fObj = fontDict.lookup(k);
      const base = fObj instanceof PDFDict ? fObj.lookup(PDFName.of('BaseFont'))?.toString?.() : null;
      if (base) fonts.add(base.replace(/^\//, '').replace(/^[A-Z]{6}\+/, ''));
    }
  }

  const langObj = doc.catalog.lookup(PDFName.of('Lang'));
  const lang = decodePdfTextObj(langObj);
  const markInfo = doc.catalog.lookup(PDFName.of('MarkInfo'));
  const isTagged = Boolean(markInfo instanceof PDFDict && String(markInfo.lookup(PDFName.of('Marked'))?.toString?.()) === 'true');
  const vp = doc.catalog.lookup(PDFName.of('ViewerPreferences'));
  const displayDocTitle = Boolean(vp instanceof PDFDict && String(vp.lookup(PDFName.of('DisplayDocTitle'))?.toString?.()) === 'true');
  const isEncrypted = Boolean(doc.isEncrypted || doc.context.trailerInfo?.Encrypt);

  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
    creationDate: doc.getCreationDate()?.toISOString?.() || '',
    modificationDate: doc.getModificationDate()?.toISOString?.() || '',
    language: lang,
    isTagged,
    displayDocTitle,
    isEncrypted,
    encrypted: isEncrypted,
    pageCount: pages.length,
    firstPageWidthPt: Math.round(firstSize.width * 10) / 10,
    firstPageHeightPt: Math.round(firstSize.height * 10) / 10,
    orientation,
    fonts: Array.from(fonts).sort(),
    byteLength: bytes.byteLength,
  };
}

export async function updatePdfPropertiesAndAccessibility(pdfLib, buffer, props = {}) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const { PDFName, PDFString, PDFBool } = pdfLib;

  if (props.title !== undefined) doc.setTitle(toWinAnsiSafe(String(props.title)));
  if (props.author !== undefined) doc.setAuthor(toWinAnsiSafe(String(props.author)));
  if (props.subject !== undefined) doc.setSubject(toWinAnsiSafe(String(props.subject)));
  if (props.keywords !== undefined) {
    const kw = String(props.keywords).split(',').map((s) => toWinAnsiSafe(s.trim())).filter(Boolean);
    doc.setKeywords(kw);
  }
  if (props.creator !== undefined) doc.setCreator(toWinAnsiSafe(String(props.creator)));
  if (props.producer !== undefined) doc.setProducer(toWinAnsiSafe(String(props.producer)));
  doc.setModificationDate(new Date());

  if (props.language !== undefined) {
    const cleanLang = String(props.language || '').trim();
    if (cleanLang) doc.catalog.set(PDFName.of('Lang'), PDFString.of(toWinAnsiSafe(cleanLang)));
    else doc.catalog.delete(PDFName.of('Lang'));
  }

  if (props.displayDocTitle !== undefined) {
    const existingVp = doc.catalog.lookup(PDFName.of('ViewerPreferences'));
    const vp = existingVp && typeof existingVp.set === 'function' ? existingVp : doc.context.obj({});
    vp.set(PDFName.of('DisplayDocTitle'), props.displayDocTitle ? PDFBool.True : PDFBool.False);
    doc.catalog.set(PDFName.of('ViewerPreferences'), vp);
  }

  if (props.markTagged === true) {
    doc.catalog.set(PDFName.of('MarkInfo'), doc.context.obj({ Marked: PDFBool.True }));
  }

  return await doc.save({ useObjectStreams: true });
}

// ============================================================================
// 7. PIXEL COLOR MODE ENGINE (GRAYSCALE, HIGH-CONTRAST B&W, INVERT, SEPIA)
// ============================================================================

export function transformRgbaColorMode(rgba, { mode = 'grayscale', threshold = 172 } = {}) {
  if (!rgba || !rgba.length) return rgba;
  const t = Math.max(40, Math.min(240, Number(threshold) || 172));
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    if (mode === 'bw') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const v = lum >= t ? 255 : 0;
      rgba[i] = v;
      rgba[i + 1] = v;
      rgba[i + 2] = v;
    } else if (mode === 'invert') {
      rgba[i] = 255 - r;
      rgba[i + 1] = 255 - g;
      rgba[i + 2] = 255 - b;
    } else if (mode === 'sepia') {
      rgba[i] = Math.min(255, Math.round(r * 0.393 + g * 0.769 + b * 0.189));
      rgba[i + 1] = Math.min(255, Math.round(r * 0.349 + g * 0.686 + b * 0.168));
      rgba[i + 2] = Math.min(255, Math.round(r * 0.272 + g * 0.534 + b * 0.131));
    } else {
      // 'grayscale' — ITU-R BT.601 luminance
      const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      rgba[i] = lum;
      rgba[i + 1] = lum;
      rgba[i + 2] = lum;
    }
  }
  return rgba;
}

