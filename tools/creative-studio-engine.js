/**
 * Ops Workspace — Creative Asset Factory & Smart Print Factory Engine
 * 9 ready-made visual templates, SVG serializer, precise mm-to-pt multi-up label
 * grid layout engine, sequential ID generator, and multi-page vector PDF exporter.
 * 100% Browser-Local · Zero External APIs.
 */

export const MM_TO_PT = 72 / 25.4;

export const PRINT_PAGE_SIZES_MM = {
  A4: { name: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 },
  A3: { name: 'A3 (297 × 420 mm)', widthMm: 297, heightMm: 420 },
  LETTER: { name: 'US Letter (215.9 × 279.4 mm)', widthMm: 215.9, heightMm: 279.4 },
  LEGAL: { name: 'US Legal (215.9 × 355.6 mm)', widthMm: 215.9, heightMm: 355.6 },
  THERMAL_4X6: { name: 'Thermal 4×6 in (101.6 × 152.4 mm)', widthMm: 101.6, heightMm: 152.4 },
};

export const CREATIVE_TEMPLATES = {
  'business-card': {
    name: 'Business Card (1050×600)',
    width: 1050,
    height: 600,
    background: '#11152B',
    layers: [
      { id: 'bg-accent', type: 'rect', x: 0, y: 0, w: 320, h: 600, fill: '#1C2348', radius: 0, opacity: 1, rotation: 0 },
      { id: 'stripe', type: 'rect', x: 320, y: 0, w: 10, h: 600, fill: '#36D6C5', radius: 0, opacity: 1, rotation: 0 },
      { id: 'brand', type: 'text', x: 380, y: 120, text: 'OPS WORKSPACE', fontSize: 22, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#36D6C5', opacity: 1, rotation: 0 },
      { id: 'name', type: 'text', x: 380, y: 215, text: 'Aarav Sharma', fontSize: 52, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#FFFFFF', opacity: 1, rotation: 0 },
      { id: 'role', type: 'text', x: 380, y: 278, text: 'Operations & Logistics Lead', fontSize: 24, fontWeight: '500', fontFamily: 'Plus Jakarta Sans', color: '#EDE8FF', opacity: 0.9, rotation: 0 },
      { id: 'contact', type: 'text', x: 380, y: 410, text: 'ops@example.com  ·  +91 98765 43210', fontSize: 20, fontWeight: '600', fontFamily: 'JetBrains Mono', color: '#D4D0EC', opacity: 1, rotation: 0 },
      { id: 'qr1', type: 'qr', x: 64, y: 196, w: 192, h: 192, value: 'https://recall-segrigate-new.ai.studio/', color: '#11152B', bg: '#FFFFFF', opacity: 1, rotation: 0 },
    ],
  },
  'employee-id': {
    name: 'Employee ID Card (640×1000)',
    width: 640,
    height: 1000,
    background: '#FFFFFF',
    layers: [
      { id: 'hdr', type: 'rect', x: 0, y: 0, w: 640, h: 250, fill: '#11152B', radius: 0, opacity: 1, rotation: 0 },
      { id: 'bar', type: 'rect', x: 0, y: 244, w: 640, h: 12, fill: '#7957FF', radius: 0, opacity: 1, rotation: 0 },
      { id: 'org', type: 'text', x: 60, y: 100, text: 'OPS WORKSPACE LOGISTICS', fontSize: 26, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#36D6C5', opacity: 1, rotation: 0 },
      { id: 'sub', type: 'text', x: 60, y: 146, text: 'AUTHORIZED STAFF BADGE', fontSize: 18, fontWeight: '600', fontFamily: 'Plus Jakarta Sans', color: '#EDE8FF', opacity: 0.85, rotation: 0 },
      { id: 'avatar-box', type: 'circle', x: 210, y: 290, w: 220, h: 220, fill: '#EDE8FF', stroke: '#7957FF', opacity: 1, rotation: 0 },
      { id: 'emp-name', type: 'text', x: 110, y: 580, text: 'PRIYA DESHMUKH', fontSize: 38, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#11152B', opacity: 1, rotation: 0 },
      { id: 'emp-dept', type: 'text', x: 168, y: 630, text: 'Warehouse Operations', fontSize: 22, fontWeight: '600', fontFamily: 'Plus Jakarta Sans', color: '#525775', opacity: 1, rotation: 0 },
      { id: 'emp-id', type: 'text', x: 195, y: 685, text: 'ID: EMP-2026-041', fontSize: 22, fontWeight: '700', fontFamily: 'JetBrains Mono', color: '#7957FF', opacity: 1, rotation: 0 },
      { id: 'bc1', type: 'barcode', x: 120, y: 760, w: 400, h: 120, value: 'EMP-2026-041', color: '#11152B', bg: '#FFFFFF', opacity: 1, rotation: 0 },
    ],
  },
  certificate: {
    name: 'Certificate (1200×850)',
    width: 1200,
    height: 850,
    background: '#F7F5F0',
    layers: [
      { id: 'frame1', type: 'rect', x: 34, y: 34, w: 1132, h: 782, fill: '#FFFFFF', stroke: '#11152B', radius: 12, opacity: 1, rotation: 0 },
      { id: 'frame2', type: 'rect', x: 54, y: 54, w: 1092, h: 742, fill: 'transparent', stroke: '#7957FF', radius: 8, opacity: 0.5, rotation: 0 },
      { id: 'kicker', type: 'text', x: 380, y: 155, text: 'CERTIFICATE OF ACHIEVEMENT', fontSize: 26, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#7957FF', opacity: 1, rotation: 0 },
      { id: 'present', type: 'text', x: 430, y: 230, text: 'THIS IS PROUDLY PRESENTED TO', fontSize: 18, fontWeight: '600', fontFamily: 'Plus Jakarta Sans', color: '#525775', opacity: 1, rotation: 0 },
      { id: 'recipient', type: 'text', x: 315, y: 350, text: 'Rohan Kulkarni', fontSize: 72, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#11152B', opacity: 1, rotation: 0 },
      { id: 'body', type: 'text', x: 220, y: 445, text: 'For outstanding accuracy and operational excellence in dispatch management.', fontSize: 22, fontWeight: '500', fontFamily: 'Plus Jakarta Sans', color: '#20243A', opacity: 1, rotation: 0 },
      { id: 'sig-line', type: 'rect', x: 180, y: 660, w: 280, h: 3, fill: '#11152B', radius: 0, opacity: 1, rotation: 0 },
      { id: 'sig-txt', type: 'text', x: 215, y: 700, text: 'Operations Director', fontSize: 18, fontWeight: '700', fontFamily: 'Plus Jakarta Sans', color: '#525775', opacity: 1, rotation: 0 },
      { id: 'qr-ver', type: 'qr', x: 920, y: 590, w: 145, h: 145, value: 'CERT-2026-9910', color: '#11152B', bg: '#FFFFFF', opacity: 1, rotation: 0 },
    ],
  },
  'qr-poster': {
    name: 'QR Scan Poster (800×1100)',
    width: 800,
    height: 1100,
    background: '#11152B',
    layers: [
      { id: 'card', type: 'rect', x: 64, y: 250, w: 672, h: 650, fill: '#FFFFFF', radius: 28, opacity: 1, rotation: 0 },
      { id: 'title', type: 'text', x: 120, y: 120, text: 'SCAN TO CHECK IN', fontSize: 54, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#FFFFFF', opacity: 1, rotation: 0 },
      { id: 'sub', type: 'text', x: 140, y: 182, text: 'Instant browser access · No app required', fontSize: 24, fontWeight: '500', fontFamily: 'Plus Jakarta Sans', color: '#36D6C5', opacity: 1, rotation: 0 },
      { id: 'qr', type: 'qr', x: 185, y: 315, w: 430, h: 430, value: 'https://recall-segrigate-new.ai.studio/', color: '#11152B', bg: '#FFFFFF', opacity: 1, rotation: 0 },
      { id: 'cta', type: 'text', x: 210, y: 825, text: 'Point your phone camera here', fontSize: 26, fontWeight: '700', fontFamily: 'Plus Jakarta Sans', color: '#11152B', opacity: 1, rotation: 0 },
    ],
  },
  'barcode-label': {
    name: 'Barcode Asset Tag (900×420)',
    width: 900,
    height: 420,
    background: '#FFFFFF',
    layers: [
      { id: 'hdr', type: 'rect', x: 0, y: 0, w: 900, h: 90, fill: '#11152B', radius: 0, opacity: 1, rotation: 0 },
      { id: 'h1', type: 'text', x: 34, y: 58, text: 'PROPERTY OF OPS WORKSPACE  ·  INVENTORY TAG', fontSize: 24, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#36D6C5', opacity: 1, rotation: 0 },
      { id: 'sku', type: 'text', x: 34, y: 150, text: 'ITEM: THERMAL PRINTER ZD220 · ZONE A-04', fontSize: 26, fontWeight: '700', fontFamily: 'Plus Jakarta Sans', color: '#11152B', opacity: 1, rotation: 0 },
      { id: 'bc', type: 'barcode', x: 120, y: 185, w: 660, h: 175, value: 'AST-2026-00482', color: '#11152B', bg: '#FFFFFF', opacity: 1, rotation: 0 },
    ],
  },
  'product-label': {
    name: 'Product Packaging Label (800×520)',
    width: 800,
    height: 520,
    background: '#F7F5F0',
    layers: [
      { id: 'band', type: 'rect', x: 0, y: 0, w: 800, h: 110, fill: '#7957FF', radius: 0, opacity: 1, rotation: 0 },
      { id: 'pname', type: 'text', x: 40, y: 68, text: 'ORGANIC ARABICA COFFEE · 500G', fontSize: 32, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#FFFFFF', opacity: 1, rotation: 0 },
      { id: 'details', type: 'text', x: 40, y: 180, text: 'Batch: B-2026-12  |  MRP: INR 650.00 (Incl. all taxes)', fontSize: 22, fontWeight: '600', fontFamily: 'Plus Jakarta Sans', color: '#11152B', opacity: 1, rotation: 0 },
      { id: 'bc', type: 'barcode', x: 40, y: 240, w: 460, h: 160, value: 'SKU-COF-500G-01', color: '#11152B', bg: '#FFFFFF', opacity: 1, rotation: 0 },
      { id: 'qr', type: 'qr', x: 560, y: 230, w: 180, h: 180, value: 'https://recall-segrigate-new.ai.studio/', color: '#11152B', bg: '#FFFFFF', opacity: 1, rotation: 0 },
    ],
  },
  'shipping-box': {
    name: 'Shipping Carton Label (800×1000)',
    width: 800,
    height: 1000,
    background: '#FFFFFF',
    layers: [
      { id: 'top', type: 'rect', x: 24, y: 24, w: 752, h: 120, fill: '#11152B', radius: 8, opacity: 1, rotation: 0 },
      { id: 'title', type: 'text', x: 50, y: 98, text: 'PRIORITY DISPATCH · FRAGILE', fontSize: 36, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#FFFFFF', opacity: 1, rotation: 0 },
      { id: 'to', type: 'text', x: 44, y: 215, text: 'SHIP TO: CENTRAL HUB BENGALURU (560001)', fontSize: 26, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#11152B', opacity: 1, rotation: 0 },
      { id: 'meta', type: 'text', x: 44, y: 270, text: 'Carton 1 of 4  ·  Gross Wt: 12.4 kg  ·  Zone: SOUTH-02', fontSize: 22, fontWeight: '600', fontFamily: 'JetBrains Mono', color: '#525775', opacity: 1, rotation: 0 },
      { id: 'bc', type: 'barcode', x: 80, y: 360, w: 640, h: 210, value: 'AWB-9041827364', color: '#11152B', bg: '#FFFFFF', opacity: 1, rotation: 0 },
      { id: 'qr', type: 'qr', x: 280, y: 650, w: 240, h: 240, value: 'AWB-9041827364', color: '#11152B', bg: '#FFFFFF', opacity: 1, rotation: 0 },
    ],
  },
  'social-banner': {
    name: 'Social Graphic (1200×630)',
    width: 1200,
    height: 630,
    background: '#11152B',
    layers: [
      { id: 'orb1', type: 'circle', x: 860, y: -120, w: 460, h: 460, fill: '#7957FF', opacity: 0.35, rotation: 0 },
      { id: 'orb2', type: 'circle', x: -120, y: 340, w: 400, h: 400, fill: '#36D6C5', opacity: 0.25, rotation: 0 },
      { id: 'kicker', type: 'text', x: 86, y: 170, text: 'OPS WORKSPACE · ZERO-UPLOAD TOOLS', fontSize: 22, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#36D6C5', opacity: 1, rotation: 0 },
      { id: 'headline', type: 'text', x: 86, y: 280, text: 'One Workspace. Every Operation.', fontSize: 64, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#FFFFFF', opacity: 1, rotation: 0 },
      { id: 'sub', type: 'text', x: 86, y: 365, text: 'PDF Studio · Data Detective · Label Cropper · File Lab', fontSize: 28, fontWeight: '500', fontFamily: 'Plus Jakarta Sans', color: '#EDE8FF', opacity: 0.9, rotation: 0 },
    ],
  },
  'doc-cover': {
    name: 'Document Cover A4 (840×1188)',
    width: 840,
    height: 1188,
    background: '#FFFFFF',
    layers: [
      { id: 'panel', type: 'rect', x: 0, y: 0, w: 840, h: 520, fill: '#11152B', radius: 0, opacity: 1, rotation: 0 },
      { id: 'accent', type: 'rect', x: 72, y: 506, w: 220, h: 14, fill: '#FF6B6B', radius: 7, opacity: 1, rotation: 0 },
      { id: 'title', type: 'text', x: 72, y: 240, text: 'Q4 OPERATIONS', fontSize: 62, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#FFFFFF', opacity: 1, rotation: 0 },
      { id: 'title2', type: 'text', x: 72, y: 318, text: 'PLAYBOOK & SOP', fontSize: 62, fontWeight: '800', fontFamily: 'Plus Jakarta Sans', color: '#36D6C5', opacity: 1, rotation: 0 },
      { id: 'meta', type: 'text', x: 72, y: 640, text: 'Prepared by Operations Excellence Team · 2026 Edition', fontSize: 22, fontWeight: '600', fontFamily: 'Plus Jakarta Sans', color: '#525775', opacity: 1, rotation: 0 },
    ],
  },
};

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Exports clean standalone SVG markup from Creative Studio layers (shapes + typography).
 */
export function exportLayersToSvg({ width, height, background = '#FFFFFF', layers = [] }) {
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `  <rect width="${width}" height="${height}" fill="${escapeXml(background)}" />`,
  ];
  for (const l of layers) {
    const op = l.opacity ?? 1;
    const rot = l.rotation ? ` transform="rotate(${l.rotation} ${(l.x || 0) + (l.w || 0) / 2} ${(l.y || 0) + (l.h || 0) / 2})"` : '';
    if (l.type === 'rect') {
      const stroke = l.stroke ? ` stroke="${escapeXml(l.stroke)}" stroke-width="3"` : '';
      parts.push(`  <rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" rx="${l.radius || 0}" fill="${escapeXml(l.fill || '#7957FF')}" opacity="${op}"${stroke}${rot} />`);
    } else if (l.type === 'circle') {
      const cx = (l.x || 0) + (l.w || 100) / 2;
      const cy = (l.y || 0) + (l.h || 100) / 2;
      const rx = (l.w || 100) / 2;
      const ry = (l.h || 100) / 2;
      const stroke = l.stroke ? ` stroke="${escapeXml(l.stroke)}" stroke-width="3"` : '';
      parts.push(`  <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${escapeXml(l.fill || '#36D6C5')}" opacity="${op}"${stroke}${rot} />`);
    } else if (l.type === 'text') {
      parts.push(`  <text x="${l.x}" y="${l.y}" font-family="${escapeXml(l.fontFamily || 'sans-serif')}" font-size="${l.fontSize || 28}" font-weight="${escapeXml(l.fontWeight || '700')}" fill="${escapeXml(l.color || '#11152B')}" opacity="${op}"${rot}>${escapeXml(l.text || '')}</text>`);
    } else if (l.type === 'image' && l.dataUrl) {
      parts.push(`  <image href="${escapeXml(l.dataUrl)}" x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" opacity="${op}"${rot} />`);
    } else if ((l.type === 'qr' || l.type === 'barcode') && l.renderedDataUrl) {
      parts.push(`  <image href="${escapeXml(l.renderedDataUrl)}" x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" opacity="${op}"${rot} />`);
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}

/**
 * Smart Print Factory: Exact mm-to-pt grid calculation preventing clipping & drift.
 */
export function computePrintGridLayout({
  pageSize = 'A4',
  customWidthMm = 210,
  customHeightMm = 297,
  orientation = 'portrait',
  marginMm = 8,
  labelWidthMm = 64,
  labelHeightMm = 38,
  gapXMm = 4,
  gapYMm = 4,
} = {}) {
  const base = PRINT_PAGE_SIZES_MM[pageSize] || { widthMm: Number(customWidthMm) || 210, heightMm: Number(customHeightMm) || 297 };
  const pageWidthMm = orientation === 'landscape' ? Math.max(base.widthMm, base.heightMm) : Math.min(base.widthMm, base.heightMm);
  const pageHeightMm = orientation === 'landscape' ? Math.min(base.widthMm, base.heightMm) : Math.max(base.widthMm, base.heightMm);

  const margin = Math.max(0, Number(marginMm) || 0);
  const lw = Math.max(12, Math.min(pageWidthMm - margin * 2, Number(labelWidthMm) || 64));
  const lh = Math.max(10, Math.min(pageHeightMm - margin * 2, Number(labelHeightMm) || 38));
  const gx = Math.max(0, Number(gapXMm) || 0);
  const gy = Math.max(0, Number(gapYMm) || 0);

  const usableW = Math.max(lw, pageWidthMm - margin * 2);
  const usableH = Math.max(lh, pageHeightMm - margin * 2);
  const cols = Math.max(1, Math.floor((usableW + gx) / (lw + gx)));
  const rows = Math.max(1, Math.floor((usableH + gy) / (lh + gy)));

  const gridW = cols * lw + (cols - 1) * gx;
  const gridH = rows * lh + (rows - 1) * gy;
  const offsetXMm = (pageWidthMm - gridW) / 2;
  const offsetYMm = (pageHeightMm - gridH) / 2;

  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push({
        row: r,
        col: c,
        xMm: Number((offsetXMm + c * (lw + gx)).toFixed(3)),
        yMm: Number((offsetYMm + r * (lh + gy)).toFixed(3)),
        widthMm: lw,
        heightMm: lh,
      });
    }
  }

  return {
    pageWidthMm,
    pageHeightMm,
    pageWidthPt: Number((pageWidthMm * MM_TO_PT).toFixed(2)),
    pageHeightPt: Number((pageHeightMm * MM_TO_PT).toFixed(2)),
    cols,
    rows,
    perPage: cols * rows,
    labelWidthMm: lw,
    labelHeightMm: lh,
    cells,
  };
}

/**
 * Generates sequential label records (e.g. ASSET-0001..ASSET-0024).
 */
export function generateSequentialPrintRecords({ prefix = 'ASSET-', start = 1, count = 24, pad = 4, title = 'Inventory Asset', subtitle = 'Ops Workspace Warehouse' } = {}) {
  const n = Math.max(1, Math.min(500, Number(count) || 1));
  const s = Number(start) || 1;
  const p = Math.max(0, Math.min(10, Number(pad) || 0));
  const out = [];
  for (let i = 0; i < n; i++) {
    const code = `${prefix}${String(s + i).padStart(p, '0')}`;
    out.push({ title, code, subtitle });
  }
  return out;
}

/**
 * Exports precision multi-page vector PDF label sheets with optional borders & crop marks.
 */
export async function generatePrintSheetPdfBytes(pdfLib, {
  layout,
  records = [],
  showBorder = true,
  showCropMarks = true,
  codeImages = null,
} = {}) {
  const { PDFDocument, StandardFonts, rgb } = pdfLib;
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await doc.embedFont(StandardFonts.CourierBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  const safeAscii = (s) => String(s ?? '').replace(/[^\x20-\x7E]/g, ' ').trim();
  const perPage = Math.max(1, layout.perPage);
  const totalPages = Math.max(1, Math.ceil(records.length / perPage));

  for (let p = 0; p < totalPages; p++) {
    const page = doc.addPage([layout.pageWidthPt, layout.pageHeightPt]);
    const pageItems = records.slice(p * perPage, (p + 1) * perPage);

    for (let idx = 0; idx < pageItems.length; idx++) {
      const rec = pageItems[idx];
      const cell = layout.cells[idx];
      if (!cell) continue;

      const x = cell.xMm * MM_TO_PT;
      const w = cell.widthMm * MM_TO_PT;
      const h = cell.heightMm * MM_TO_PT;
      const y = layout.pageHeightPt - (cell.yMm + cell.heightMm) * MM_TO_PT;

      if (showBorder) {
        page.drawRectangle({
          x,
          y,
          width: w,
          height: h,
          borderColor: rgb(0.75, 0.77, 0.84),
          borderWidth: 0.6,
        });
      }

      if (showCropMarks) {
        const m = 6;
        const c = rgb(0.2, 0.22, 0.3);
        const corners = [
          [x, y, -m, 0, 0, -m],
          [x + w, y, m, 0, 0, -m],
          [x, y + h, -m, 0, 0, m],
          [x + w, y + h, m, 0, 0, m],
        ];
        for (const [cx, cy, dx1, dy1, dx2, dy2] of corners) {
          page.drawLine({ start: { x: cx, y: cy }, end: { x: cx + dx1, y: cy + dy1 }, thickness: 0.45, color: c });
          page.drawLine({ start: { x: cx, y: cy }, end: { x: cx + dx2, y: cy + dy2 }, thickness: 0.45, color: c });
        }
      }

      const pad = 6;
      const titleSize = Math.max(7.5, Math.min(11, h * 0.12));
      const codeSize = Math.max(8, Math.min(12.5, h * 0.14));
      const subSize = Math.max(6.5, Math.min(9, h * 0.095));

      page.drawText(safeAscii(rec.title).slice(0, 32), {
        x: x + pad,
        y: y + h - pad - titleSize,
        size: titleSize,
        font: fontBold,
        color: rgb(0.07, 0.08, 0.17),
      });

      const globalIdx = p * perPage + idx;
      const pngBytes = codeImages?.[globalIdx];
      if (pngBytes) {
        const embedded = await doc.embedPng(pngBytes);
        const maxImgH = Math.max(14, h * 0.44);
        const maxImgW = Math.max(24, w - pad * 2);
        const scale = Math.min(maxImgW / embedded.width, maxImgH / embedded.height);
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;
        page.drawImage(embedded, {
          x: x + (w - drawW) / 2,
          y: y + pad + subSize + codeSize + 4,
          width: drawW,
          height: drawH,
        });
      }

      page.drawText(safeAscii(rec.code).slice(0, 28), {
        x: x + pad,
        y: y + pad + subSize + 3,
        size: codeSize,
        font: fontMono,
        color: rgb(0.07, 0.08, 0.17),
      });

      if (rec.subtitle) {
        page.drawText(safeAscii(rec.subtitle).slice(0, 38), {
          x: x + pad,
          y: y + pad,
          size: subSize,
          font: fontReg,
          color: rgb(0.32, 0.34, 0.46),
        });
      }
    }
  }

  return await doc.save();
}
