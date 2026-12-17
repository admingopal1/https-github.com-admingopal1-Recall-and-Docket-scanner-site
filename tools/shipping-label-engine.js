/**
 * Ops Workspace — E-Commerce Shipping Label Cropper, Thermal 4x6 & 4-Up A4 Vector Engine
 * Crops multi-page Flipkart, Meesho, Amazon & custom A4 label PDFs losslessly (vector barcodes intact),
 * optionally sorts by Courier/SKU, and generates an instant SKU packing picklist.
 */

export const MARKETPLACE_LABEL_PRESETS = {
  meesho: {
    id: 'meesho',
    name: 'Meesho Thermal Label',
    desc: 'Crops the upper shipping label cleanly and removes the lower customer tax invoice.',
    topPct: 2,
    bottomPct: 50,
    leftPct: 3,
    rightPct: 3,
  },
  flipkart: {
    id: 'flipkart',
    name: 'Flipkart 4×6 Label',
    desc: 'Extracts the centered Flipkart shipping label box ready for 4×6 thermal printers.',
    topPct: 3,
    bottomPct: 48,
    leftPct: 26,
    rightPct: 26,
  },
  amazon: {
    id: 'amazon',
    name: 'Amazon EasyShip / FBA',
    desc: 'Crops top half shipping barcode label while trimming packing slip margins.',
    topPct: 4,
    bottomPct: 48,
    leftPct: 5,
    rightPct: 5,
  },
  jiomart: {
    id: 'jiomart',
    name: 'JioMart / GlowRoad',
    desc: 'Standard upper-half courier label crop for A4 marketplace downloads.',
    topPct: 3,
    bottomPct: 47,
    leftPct: 5,
    rightPct: 5,
  },
  custom: {
    id: 'custom',
    name: 'Full Page / Custom Crop',
    desc: 'Adjust Top, Bottom, Left, and Right crop percentages visually on your live PDF.',
    topPct: 0,
    bottomPct: 0,
    leftPct: 0,
    rightPct: 0,
  },
};

export const OUTPUT_LAYOUTS = {
  'thermal-4x6': { id: 'thermal-4x6', name: '4 × 6 in Thermal Roll (288 × 432 pt)', widthPt: 288, heightPt: 432, perPage: 1 },
  'a4-4up': { id: 'a4-4up', name: '4 Labels per A4 Sheet (Save 75% Paper)', widthPt: 595.28, heightPt: 841.89, perPage: 4 },
  'a4-2up': { id: 'a4-2up', name: '2 Labels per A4 Landscape Sheet', widthPt: 841.89, heightPt: 595.28, perPage: 2 },
  'crop-exact': { id: 'crop-exact', name: 'Exact Cropped Size (Zero Margin)', widthPt: 0, heightPt: 0, perPage: 1 },
};

/**
 * Converts percentage crop insets (top/bottom/left/right from visual top-left)
 * into PDF bottom-left coordinate bounding box { left, right, bottom, top, width, height }.
 */
export function computeCropBoxPt(pageW, pageH, { topPct = 0, bottomPct = 0, leftPct = 0, rightPct = 0 } = {}) {
  const t = Math.max(0, Math.min(90, Number(topPct) || 0));
  const b = Math.max(0, Math.min(90, Number(bottomPct) || 0));
  const l = Math.max(0, Math.min(90, Number(leftPct) || 0));
  const r = Math.max(0, Math.min(90, Number(rightPct) || 0));

  const left = (pageW * l) / 100;
  const right = Math.max(left + 20, pageW - (pageW * r) / 100);
  const bottom = (pageH * b) / 100;
  const top = Math.max(bottom + 20, pageH - (pageH * t) / 100);

  return {
    left,
    right,
    bottom,
    top,
    width: Math.max(20, right - left),
    height: Math.max(20, top - bottom),
  };
}

const KNOWN_COURIERS = [
  { name: 'Delhivery', rx: /\bdelhivery\b/i },
  { name: 'Ekart', rx: /\bekart\b/i },
  { name: 'Valmo', rx: /\bvalmo\b/i },
  { name: 'BlueDart', rx: /\bblue\s*dart\b/i },
  { name: 'XpressBees', rx: /\bxpress\s*bees\b/i },
  { name: 'Shadowfax', rx: /\bshadow\s*fax\b/i },
  { name: 'DTDC', rx: /\bdtdc\b/i },
  { name: 'Amazon ATS', rx: /\b(amazon\s*transportation|ats\s*express|easy\s*ship)\b/i },
];

/**
 * Parses extracted label page text locally to identify Courier, SKU, Order ID, and Qty.
 */
export function extractLabelMetadataFromText(rawText = '', pageIndex = 0) {
  const text = String(rawText || '');
  let courier = 'Standard';
  for (const c of KNOWN_COURIERS) {
    if (c.rx.test(text)) {
      courier = c.name;
      break;
    }
  }
  const skuMatch = text.match(/\bSKU\s*[:#-]?\s*([A-Z0-9][A-Z0-9._/-]{1,32})/i);
  const orderMatch = text.match(/\b(?:Order\s*(?:ID|No|#)?|Sub\s*Order)\s*[:#-]?\s*([A-Z0-9-]{4,28})/i);
  const qtyMatch = text.match(/\bQty\s*[:#-]?\s*(\d{1,4})/i);

  return {
    pageIndex,
    courier,
    sku: skuMatch ? skuMatch[1].toUpperCase() : 'UNSPECIFIED',
    orderId: orderMatch ? orderMatch[1] : `PAGE-${pageIndex + 1}`,
    qty: qtyMatch ? Math.max(1, parseInt(qtyMatch[1], 10)) : 1,
  };
}

/**
 * Builds an aggregated SKU packing picklist from parsed label metadata entries.
 */
export function buildSkuPicklist(entries = []) {
  const map = new Map();
  for (const e of entries) {
    const sku = e.sku || 'UNSPECIFIED';
    const courier = e.courier || 'Standard';
    const key = `${sku}\u001F${courier}`;
    if (!map.has(key)) {
      map.set(key, { sku, courier, orders: 0, totalQty: 0 });
    }
    const bucket = map.get(key);
    bucket.orders += 1;
    bucket.totalQty += Math.max(1, Number(e.qty) || 1);
  }
  return [...map.values()].sort((a, b) => b.totalQty - a.totalQty || a.sku.localeCompare(b.sku));
}

export function serializePicklistCsv(picklist = []) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = ['SKU,Courier,Label Count,Total Qty'];
  for (const row of picklist) {
    lines.push([esc(row.sku), esc(row.courier), row.orders, row.totalQty].join(','));
  }
  return lines.join('\r\n');
}

/**
 * Losslessly crops all pages from one or more PDF buffers into thermal 4x6, exact crop,
 * 4-up A4, or 2-up A4 print sheets while preserving crisp vector barcodes.
 */
export async function cropShippingLabelsPdf(pdfLib, pdfBuffers = [], opts = {}) {
  if (!Array.isArray(pdfBuffers) || !pdfBuffers.length) {
    throw new Error('Add at least one shipping label PDF.');
  }
  const {
    topPct = 2,
    bottomPct = 50,
    leftPct = 3,
    rightPct = 3,
    layout = 'thermal-4x6',
    pageOrder = null, // Optional array of global 0-based page indices (e.g., sorted by SKU/Courier)
    showCutGuides = true,
  } = opts;

  const { PDFDocument, rgb } = pdfLib;
  const loadedDocs = [];
  const allRefs = [];

  for (let dIdx = 0; dIdx < pdfBuffers.length; dIdx++) {
    const srcDoc = await PDFDocument.load(pdfBuffers[dIdx]);
    loadedDocs.push(srcDoc);
    const count = srcDoc.getPageCount();
    for (let p = 0; p < count; p++) {
      allRefs.push({ docIdx: dIdx, pageIdx: p });
    }
  }

  const orderedRefs =
    Array.isArray(pageOrder) && pageOrder.length === allRefs.length
      ? pageOrder.map((i) => allRefs[i]).filter(Boolean)
      : allRefs;

  const outDoc = await PDFDocument.create();
  const embeddedPages = [];

  for (const ref of orderedRefs) {
    const srcPage = loadedDocs[ref.docIdx].getPage(ref.pageIdx);
    const { width: pw, height: ph } = srcPage.getSize();
    const box = computeCropBoxPt(pw, ph, { topPct, bottomPct, leftPct, rightPct });
    const embedded = await outDoc.embedPage(srcPage, {
      left: box.left,
      right: box.right,
      bottom: box.bottom,
      top: box.top,
    });
    embeddedPages.push({ embedded, w: box.width, h: box.height });
  }

  const guideColor = rgb(0.75, 0.77, 0.85);

  if (layout === 'a4-4up' || layout === 'a4-2up') {
    const spec = OUTPUT_LAYOUTS[layout];
    const cols = 2;
    const rows = layout === 'a4-4up' ? 2 : 1;
    const margin = 18;
    const gap = 14;
    const cellW = (spec.widthPt - margin * 2 - gap * (cols - 1)) / cols;
    const cellH = (spec.heightPt - margin * 2 - gap * (rows - 1)) / rows;
    const perSheet = cols * rows;

    for (let i = 0; i < embeddedPages.length; i += perSheet) {
      const sheet = outDoc.addPage([spec.widthPt, spec.heightPt]);
      const chunk = embeddedPages.slice(i, i + perSheet);

      chunk.forEach((item, slot) => {
        const c = slot % cols;
        const r = Math.floor(slot / cols);
        const cellX = margin + c * (cellW + gap);
        const cellY = spec.heightPt - margin - (r + 1) * cellH - r * gap;

        const scale = Math.min(cellW / item.w, cellH / item.h);
        const drawW = item.w * scale;
        const drawH = item.h * scale;
        const dx = cellX + (cellW - drawW) / 2;
        const dy = cellY + (cellH - drawH) / 2;

        sheet.drawPage(item.embedded, { x: dx, y: dy, width: drawW, height: drawH });
        if (showCutGuides) {
          sheet.drawRectangle({
            x: cellX,
            y: cellY,
            width: cellW,
            height: cellH,
            borderColor: guideColor,
            borderWidth: 0.6,
          });
        }
      });
    }
  } else {
    const isThermal = layout === 'thermal-4x6';
    const targetW = 288; // 4 in
    const targetH = 432; // 6 in
    const pad = isThermal ? 8 : 0;

    for (const item of embeddedPages) {
      const outW = isThermal ? targetW : item.w;
      const outH = isThermal ? targetH : item.h;
      const page = outDoc.addPage([outW, outH]);
      const availW = Math.max(10, outW - pad * 2);
      const availH = Math.max(10, outH - pad * 2);
      const scale = isThermal ? Math.min(availW / item.w, availH / item.h) : 1;
      const drawW = item.w * scale;
      const drawH = item.h * scale;
      page.drawPage(item.embedded, {
        x: (outW - drawW) / 2,
        y: (outH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  const bytes = await outDoc.save({ useObjectStreams: true });
  return {
    bytes,
    inputPages: orderedRefs.length,
    outputPages: outDoc.getPageCount(),
  };
}

/**
 * Generates a realistic 4-page A4 Marketplace Shipping Label PDF (with upper shipping label
 * + lower detachable customer invoice) so users can test visual cropping in 1 click.
 */
export async function generateSampleMarketplaceLabelsPdf(pdfLib, marketplace = 'meesho') {
  const { PDFDocument, StandardFonts, rgb } = pdfLib;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(17 / 255, 21 / 255, 43 / 255);
  const slate = rgb(88 / 255, 96 / 255, 122 / 255);
  const light = rgb(244 / 255, 245 / 255, 250 / 255);

  const samples = [
    { orderId: 'OD-884021', courier: 'Delhivery', awb: 'DLV7894512031', sku: 'KURTA-NVY-M', qty: 2, buyer: 'Riya Deshmukh, Pune 411001', cod: 'PREPAID' },
    { orderId: 'OD-884022', courier: 'Ekart', awb: 'EKRT450912884', sku: 'SHOE-WHT-09', qty: 1, buyer: 'Karan Mehta, Bengaluru 560034', cod: 'COD INR 1299' },
    { orderId: 'OD-884023', courier: 'Valmo', awb: 'VLM9023118745', sku: 'KURTA-NVY-M', qty: 1, buyer: 'Neha Verma, Jaipur 302001', cod: 'PREPAID' },
    { orderId: 'OD-884024', courier: 'BlueDart', awb: 'BD8012994412', sku: 'WATCH-BLK-01', qty: 3, buyer: 'Amit Kulkarni, Mumbai 400001', cod: 'PREPAID' },
  ];

  const isFlipkart = marketplace === 'flipkart';
  const W = 595.28;
  const H = 841.89;

  for (const s of samples) {
    const page = doc.addPage([W, H]);
    const bx = isFlipkart ? 162 : 28;
    const bw = isFlipkart ? 271 : 539;
    const by = 435;
    const bh = 382;

    // Upper Shipping Label Box
    page.drawRectangle({ x: bx, y: by, width: bw, height: bh, borderColor: navy, borderWidth: 1.5 });
    page.drawRectangle({ x: bx, y: by + bh - 44, width: bw, height: 44, color: navy });
    page.drawText(`${s.courier.toUpperCase()}  |  ${s.cod}`, { x: bx + 12, y: by + bh - 27, size: 12, font: fontBold, color: rgb(1, 1, 1) });

    page.drawText(`SHIP TO: ${s.buyer}`, { x: bx + 12, y: by + bh - 68, size: 10, font: fontBold, color: navy });
    page.drawText(`Order ID: ${s.orderId}`, { x: bx + 12, y: by + bh - 88, size: 9.5, font, color: slate });
    page.drawText(`AWB: ${s.awb}`, { x: bx + 12, y: by + bh - 104, size: 10, font: fontBold, color: navy });

    // Simulated crisp vector barcode bars
    const barStartX = bx + 18;
    const barY = by + bh - 172;
    for (let i = 0; i < 42; i++) {
      const barW = i % 3 === 0 ? 3.2 : i % 2 === 0 ? 1.8 : 1.0;
      const offset = i * ((bw - 36) / 42);
      page.drawRectangle({ x: barStartX + offset, y: barY, width: barW, height: 52, color: navy });
    }
    page.drawText(s.awb, { x: bx + bw / 2 - 42, y: barY - 14, size: 9, font: fontBold, color: navy });

    // SKU Box inside label
    page.drawRectangle({ x: bx + 10, y: by + 18, width: bw - 20, height: 112, color: light, borderColor: slate, borderWidth: 0.6 });
    page.drawText(`SKU: ${s.sku}`, { x: bx + 20, y: by + 98, size: 11, font: fontBold, color: navy });
    page.drawText(`Qty: ${s.qty}`, { x: bx + 20, y: by + 76, size: 10.5, font: fontBold, color: navy });
    page.drawText(`Courier: ${s.courier}  |  Ops Workspace Sample`, { x: bx + 20, y: by + 48, size: 8.8, font, color: slate });

    // Lower Detachable Tax Invoice Half (Trimmed away by cropper!)
    page.drawLine({ start: { x: 28, y: 416 }, end: { x: W - 28, y: 416 }, thickness: 0.8, color: slate, dashArray: [4, 4] });
    page.drawText('DETACHABLE TAX INVOICE (AUTOMATICALLY TRIMMED BY THERMAL CROPPER)', { x: 28, y: 392, size: 9.5, font: fontBold, color: slate });
    page.drawRectangle({ x: 28, y: 120, width: W - 56, height: 256, borderColor: rgb(0.84, 0.86, 0.92), borderWidth: 1 });
    page.drawText(`Invoice for Order ${s.orderId}  |  SKU: ${s.sku}  |  Qty: ${s.qty}`, { x: 44, y: 344, size: 10, font, color: slate });
    page.drawText('Lower half of marketplace A4 PDF is removed cleanly during 4x6 thermal cropping.', { x: 44, y: 318, size: 9, font, color: slate });
  }

  return await doc.save({ useObjectStreams: true });
}
