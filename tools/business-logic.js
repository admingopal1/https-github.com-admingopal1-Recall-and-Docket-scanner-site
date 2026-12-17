/**
 * Ops Workspace — Business, GST Invoice, E-Commerce Calculators & Resume PDF Engine
 * 100% browser-local pure math + vector PDF generation via @cantoo/pdf-lib.
 */

export const MARKETPLACE_PRESETS = {
  amazon: {
    name: 'Amazon India',
    referralPct: 12,
    closingFee: 25,
    shippingFee: 65,
    gstOnFeesPct: 18,
  },
  flipkart: {
    name: 'Flipkart',
    referralPct: 14,
    closingFee: 20,
    shippingFee: 62,
    gstOnFeesPct: 18,
  },
  meesho: {
    name: 'Meesho (0% Comm)',
    referralPct: 0,
    closingFee: 0,
    shippingFee: 70,
    gstOnFeesPct: 18,
  },
  d2c: {
    name: 'Own D2C Store',
    referralPct: 2,
    closingFee: 0,
    shippingFee: 55,
    gstOnFeesPct: 18,
  },
};

export function round2(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Computes itemized GST invoice totals with intra-state (CGST+SGST) or inter-state (IGST),
 * optional per-item GST %, overall discount, and shipping charges.
 */
export function calculateInvoiceTotals({
  items = [],
  taxMode = 'intra', // 'intra' (CGST+SGST) | 'inter' (IGST) | 'none'
  discountAmt = 0,
  shippingAmt = 0,
} = {}) {
  let subtotal = 0;
  let totalTax = 0;
  const computedItems = items.map((item) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const rate = Math.max(0, Number(item.rate) || 0);
    const gstRate = taxMode === 'none' ? 0 : Math.max(0, Math.min(100, Number(item.gstRate) || 0));
    const taxable = round2(qty * rate);
    const taxAmt = round2((taxable * gstRate) / 100);
    const lineTotal = round2(taxable + taxAmt);
    subtotal = round2(subtotal + taxable);
    totalTax = round2(totalTax + taxAmt);
    return {
      description: String(item.description || ''),
      hsn: String(item.hsn || ''),
      qty,
      rate: round2(rate),
      gstRate,
      taxable,
      taxAmt,
      lineTotal,
    };
  });

  const safeDiscount = Math.max(0, Math.min(subtotal, round2(discountAmt)));
  const safeShipping = Math.max(0, round2(shippingAmt));
  const cgst = taxMode === 'intra' ? round2(totalTax / 2) : 0;
  const sgst = taxMode === 'intra' ? round2(totalTax - cgst) : 0;
  const igst = taxMode === 'inter' ? round2(totalTax) : 0;
  const grandTotal = round2(subtotal - safeDiscount + totalTax + safeShipping);

  return {
    items: computedItems,
    subtotal,
    discount: safeDiscount,
    shipping: safeShipping,
    cgst,
    sgst,
    igst,
    totalTax,
    grandTotal,
  };
}

/**
 * Builds a standards-compliant UPI payment URI for QR embedding on GST invoices.
 */
export function buildInvoiceUpiUri({ upiId = '', payeeName = '', amount = 0, invoiceNumber = '' } = {}) {
  const vpa = String(upiId || '').trim();
  if (!vpa || !vpa.includes('@')) return '';
  const params = new URLSearchParams();
  params.set('pa', vpa);
  if (payeeName) params.set('pn', String(payeeName).trim().slice(0, 60));
  params.set('cu', 'INR');
  if (Number(amount) > 0) params.set('am', round2(amount).toFixed(2));
  if (invoiceNumber) params.set('tn', `Invoice ${String(invoiceNumber).trim().slice(0, 40)}`);
  return `upi://pay?${params.toString()}`;
}

/**
 * GST Calculator (Exclusive: add GST on top, Inclusive: extract GST from MRP).
 */
export function calculateGst({ amount = 0, gstRate = 18, mode = 'exclusive', taxType = 'intra' } = {}) {
  const amt = Math.max(0, Number(amount) || 0);
  const rate = Math.max(0, Math.min(100, Number(gstRate) || 0));
  let baseAmount = 0;
  let gstAmount = 0;
  let totalAmount = 0;

  if (mode === 'inclusive') {
    totalAmount = round2(amt);
    baseAmount = round2(amt / (1 + rate / 100));
    gstAmount = round2(totalAmount - baseAmount);
  } else {
    baseAmount = round2(amt);
    gstAmount = round2((baseAmount * rate) / 100);
    totalAmount = round2(baseAmount + gstAmount);
  }

  const cgst = taxType === 'intra' ? round2(gstAmount / 2) : 0;
  const sgst = taxType === 'intra' ? round2(gstAmount - cgst) : 0;
  const igst = taxType === 'inter' ? round2(gstAmount) : 0;

  return { baseAmount, gstAmount, cgst, sgst, igst, totalAmount, rate, mode };
}

/**
 * E-Commerce Marketplace Profit Margin & Settlement Calculator.
 */
export function calculateMarketplaceMargin({
  sellingPrice = 0,
  costPrice = 0,
  referralPct = 12,
  closingFee = 25,
  shippingFee = 65,
  packagingFee = 15,
  otherFee = 0,
  gstOnFeesPct = 18,
  productGstPct = 0,
} = {}) {
  const sp = Math.max(0, Number(sellingPrice) || 0);
  const cp = Math.max(0, Number(costPrice) || 0);
  const referralFee = round2((sp * Math.max(0, Number(referralPct) || 0)) / 100);
  const close = Math.max(0, round2(closingFee));
  const ship = Math.max(0, round2(shippingFee));
  const pack = Math.max(0, round2(packagingFee));
  const other = Math.max(0, round2(otherFee));
  const marketplaceFees = round2(referralFee + close + ship);
  const gstOnFees = round2((marketplaceFees * Math.max(0, Number(gstOnFeesPct) || 0)) / 100);
  const outputGst = productGstPct > 0 ? round2(sp - sp / (1 + productGstPct / 100)) : 0;
  const totalDeductions = round2(marketplaceFees + gstOnFees + pack + other + outputGst);
  const bankSettlement = round2(sp - marketplaceFees - gstOnFees);
  const netProfit = round2(sp - cp - totalDeductions);
  const marginPct = sp > 0 ? round2((netProfit / sp) * 100) : 0;
  const roiPct = cp > 0 ? round2((netProfit / cp) * 100) : 0;

  return {
    sellingPrice: round2(sp),
    costPrice: round2(cp),
    referralFee,
    closingFee: close,
    shippingFee: ship,
    packagingFee: pack,
    otherFee: other,
    marketplaceFees,
    gstOnFees,
    outputGst,
    totalDeductions,
    bankSettlement,
    netProfit,
    marginPct,
    roiPct,
  };
}

/**
 * Courier Volumetric Weight Calculator (L × W × H cm / divisor vs dead weight).
 */
export function calculateVolumetricWeight({
  lengthCm = 0,
  widthCm = 0,
  heightCm = 0,
  deadWeightKg = 0,
  divisor = 5000,
  boxes = 1,
} = {}) {
  const l = Math.max(0, Number(lengthCm) || 0);
  const w = Math.max(0, Number(widthCm) || 0);
  const h = Math.max(0, Number(heightCm) || 0);
  const dead = Math.max(0, Number(deadWeightKg) || 0);
  const div = Math.max(1000, Number(divisor) || 5000);
  const qty = Math.max(1, Math.floor(Number(boxes) || 1));

  const singleVolKg = round2((l * w * h) / div);
  const totalVolKg = round2(singleVolKg * qty);
  const totalDeadKg = round2(dead * qty);
  const chargeableKg = round2(Math.max(totalVolKg, totalDeadKg));
  const billingBasis = totalVolKg > totalDeadKg ? 'volumetric' : 'actual';
  const roundedSlabKg = Math.ceil(chargeableKg * 2) / 2; // 0.5 kg courier slab

  return {
    singleVolKg,
    totalVolKg,
    totalDeadKg,
    chargeableKg,
    roundedSlabKg,
    billingBasis,
    boxes: qty,
  };
}

/**
 * Unit Converter across Length, Weight, Data Storage, and Temperature.
 */
const UNIT_FACTORS = {
  length: { m: 1, cm: 0.01, mm: 0.001, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 },
  weight: { kg: 1, g: 0.001, mg: 0.000001, lb: 0.45359237, oz: 0.0283495231, ton: 1000 },
  data: { B: 1, KB: 1024, MB: 1048576, GB: 1073741824, TB: 1099511627776 },
};

export function convertUnitValue(value, category, fromUnit, toUnit) {
  const v = Number(value);
  if (!Number.isFinite(v)) return 0;
  if (category === 'temperature') {
    let celsius = v;
    if (fromUnit === 'F') celsius = (v - 32) * (5 / 9);
    else if (fromUnit === 'K') celsius = v - 273.15;
    if (toUnit === 'F') return round2(celsius * (9 / 5) + 32);
    if (toUnit === 'K') return round2(celsius + 273.15);
    return round2(celsius);
  }
  const table = UNIT_FACTORS[category];
  if (!table || !table[fromUnit] || !table[toUnit]) return v;
  const base = v * table[fromUnit];
  const converted = base / table[toUnit];
  return Math.abs(converted) >= 100 ? round2(converted) : Number(converted.toPrecision(6));
}

function cleanPdfText(str) {
  // Standard PDF Helvetica fonts use WinAnsi; replace unsupported Unicode safely
  return String(str ?? '')
    .replace(/₹/g, 'INR ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/•/g, '*')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .trim();
}

function wrapTextLines(text, maxChars = 76) {
  const words = cleanPdfText(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    if (!line) {
      line = w;
    } else if ((line + ' ' + w).length <= maxChars) {
      line += ' ' + w;
    } else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Generates a crisp vector A4 PDF for GST Invoice, Quotation, or Packing Slip using pdf-lib.
 */
export async function generateInvoicePdfBytes(pdfLib, data, qrPngBytes = null, logoBytes = null) {
  const { PDFDocument, StandardFonts, rgb } = pdfLib;
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(17 / 255, 21 / 255, 43 / 255);
  const violet = rgb(121 / 255, 87 / 255, 255 / 255);
  const slate = rgb(82 / 255, 89 / 255, 117 / 255);
  const border = rgb(224 / 255, 226 / 255, 238 / 255);
  const cream = rgb(247 / 255, 245 / 255, 240 / 255);
  const white = rgb(1, 1, 1);

  const W = 595.28;
  const H = 841.89;
  const M = 40;

  // Top Midnight Navy Header Band
  page.drawRectangle({ x: 0, y: H - 104, width: W, height: 104, color: navy });
  page.drawRectangle({ x: 0, y: H - 108, width: W, height: 4, color: violet });

  let leftX = M;
  if (logoBytes && logoBytes.length > 16) {
    try {
      const isPng = logoBytes[0] === 0x89 && logoBytes[1] === 0x50;
      const img = isPng ? await doc.embedPng(logoBytes) : await doc.embedJpg(logoBytes);
      const scale = Math.min(48 / img.width, 48 / img.height);
      page.drawImage(img, { x: M, y: H - 76, width: img.width * scale, height: img.height * scale });
      leftX = M + img.width * scale + 14;
    } catch { /* skip unreadable logo */ }
  }

  const docTypeLabel = cleanPdfText(data.docType || 'TAX INVOICE').toUpperCase();
  page.drawText(cleanPdfText(data.sellerName || 'Your Business Name'), { x: leftX, y: H - 46, size: 17, font: fontBold, color: white });
  if (data.sellerGstin) {
    page.drawText(`GSTIN: ${cleanPdfText(data.sellerGstin)}`, { x: leftX, y: H - 64, size: 9.5, font, color: rgb(0.84, 0.85, 0.96) });
  }
  if (data.sellerAddress) {
    page.drawText(cleanPdfText(data.sellerAddress).slice(0, 74), { x: leftX, y: H - 80, size: 8.5, font, color: rgb(0.75, 0.77, 0.90) });
  }

  // Right Document Meta
  const titleW = fontBold.widthOfTextAtSize(docTypeLabel, 18);
  page.drawText(docTypeLabel, { x: W - M - titleW, y: H - 46, size: 18, font: fontBold, color: rgb(54 / 255, 214 / 255, 197 / 255) });
  const invLine = `No: ${cleanPdfText(data.invoiceNumber || 'INV-2026-001')}`;
  const dateLine = `Date: ${cleanPdfText(data.invoiceDate || '')}${data.dueDate ? '  |  Due: ' + cleanPdfText(data.dueDate) : ''}`;
  page.drawText(invLine, { x: W - M - fontBold.widthOfTextAtSize(invLine, 10), y: H - 64, size: 10, font: fontBold, color: white });
  page.drawText(dateLine, { x: W - M - font.widthOfTextAtSize(dateLine, 8.8), y: H - 80, size: 8.8, font, color: rgb(0.84, 0.85, 0.96) });

  // Bill To & Supply Metadata
  let y = H - 134;
  page.drawText('BILL TO', { x: M, y, size: 8.5, font: fontBold, color: violet });
  page.drawText('SUPPLY DETAILS', { x: W / 2 + 20, y, size: 8.5, font: fontBold, color: violet });
  y -= 15;
  page.drawText(cleanPdfText(data.buyerName || 'Customer / Company Name'), { x: M, y, size: 12, font: fontBold, color: navy });
  const modeLabel = data.taxMode === 'inter' ? 'Inter-State (IGST)' : data.taxMode === 'none' ? 'No Tax / Non-GST' : 'Intra-State (CGST + SGST)';
  page.drawText(`Tax Mode: ${modeLabel}`, { x: W / 2 + 20, y, size: 9.5, font, color: navy });
  y -= 14;
  if (data.buyerGstin) {
    page.drawText(`GSTIN: ${cleanPdfText(data.buyerGstin)}`, { x: M, y, size: 9, font, color: slate });
  }
  if (data.placeOfSupply) {
    page.drawText(`Place of Supply: ${cleanPdfText(data.placeOfSupply)}`, { x: W / 2 + 20, y, size: 9, font, color: slate });
  }
  y -= 13;
  if (data.buyerAddress) {
    for (const ln of wrapTextLines(data.buyerAddress, 46).slice(0, 2)) {
      page.drawText(ln, { x: M, y, size: 8.8, font, color: slate });
      y -= 12;
    }
  } else {
    y -= 12;
  }

  // Table Header
  y -= 14;
  const colX = { idx: M + 6, desc: M + 28, hsn: M + 240, qty: M + 298, rate: M + 344, gst: M + 408, amt: W - M - 6 };
  page.drawRectangle({ x: M, y: y - 6, width: W - M * 2, height: 22, color: cream, borderColor: border, borderWidth: 0.75 });
  page.drawText('#', { x: colX.idx, y: y + 1, size: 8.5, font: fontBold, color: navy });
  page.drawText('Item Description', { x: colX.desc, y: y + 1, size: 8.5, font: fontBold, color: navy });
  page.drawText('HSN/SAC', { x: colX.hsn, y: y + 1, size: 8.5, font: fontBold, color: navy });
  page.drawText('Qty', { x: colX.qty, y: y + 1, size: 8.5, font: fontBold, color: navy });
  page.drawText('Rate', { x: colX.rate, y: y + 1, size: 8.5, font: fontBold, color: navy });
  page.drawText('GST %', { x: colX.gst, y: y + 1, size: 8.5, font: fontBold, color: navy });
  const amtHead = 'Amount';
  page.drawText(amtHead, { x: colX.amt - fontBold.widthOfTextAtSize(amtHead, 8.5), y: y + 1, size: 8.5, font: fontBold, color: navy });
  y -= 24;

  const totals = calculateInvoiceTotals(data);
  const currency = cleanPdfText(data.currency || 'INR ');

  totals.items.slice(0, 16).forEach((item, i) => {
    page.drawText(String(i + 1), { x: colX.idx, y, size: 9, font, color: slate });
    page.drawText(cleanPdfText(item.description || 'Item').slice(0, 38), { x: colX.desc, y, size: 9, font: fontBold, color: navy });
    page.drawText(cleanPdfText(item.hsn || '-').slice(0, 10), { x: colX.hsn, y, size: 8.5, font, color: slate });
    page.drawText(String(item.qty), { x: colX.qty, y, size: 9, font, color: navy });
    page.drawText(item.rate.toFixed(2), { x: colX.rate, y, size: 9, font, color: navy });
    page.drawText(`${item.gstRate}%`, { x: colX.gst, y, size: 9, font, color: slate });
    const amtStr = `${currency}${item.lineTotal.toFixed(2)}`;
    page.drawText(amtStr, { x: colX.amt - fontBold.widthOfTextAtSize(amtStr, 9), y, size: 9, font: fontBold, color: navy });
    page.drawLine({ start: { x: M, y: y - 7 }, end: { x: W - M, y: y - 7 }, thickness: 0.5, color: border });
    y -= 22;
  });

  // Bottom Summary Box + UPI QR Code
  y = Math.min(y - 12, 310);
  const boxW = 228;
  const boxX = W - M - boxW;
  let sy = y;

  const drawSumRow = (label, val, bold = false, highlight = false) => {
    if (highlight) {
      page.drawRectangle({ x: boxX - 8, y: sy - 6, width: boxW + 8, height: 24, color: navy });
    }
    const f = bold ? fontBold : font;
    const col = highlight ? white : bold ? navy : slate;
    const sz = highlight ? 11 : 9.5;
    page.drawText(label, { x: boxX, y: sy + 1, size: sz, font: f, color: col });
    const valStr = `${currency}${val.toFixed(2)}`;
    page.drawText(valStr, { x: W - M - 4 - f.widthOfTextAtSize(valStr, sz), y: sy + 1, size: sz, font: f, color: highlight ? rgb(54 / 255, 214 / 255, 197 / 255) : navy });
    sy -= highlight ? 28 : 17;
  };

  drawSumRow('Taxable Subtotal', totals.subtotal);
  if (totals.discount > 0) drawSumRow('Discount (-)', totals.discount);
  if (totals.cgst > 0) drawSumRow('CGST', totals.cgst);
  if (totals.sgst > 0) drawSumRow('SGST', totals.sgst);
  if (totals.igst > 0) drawSumRow('IGST', totals.igst);
  if (totals.shipping > 0) drawSumRow('Shipping / Packing', totals.shipping);
  sy -= 4;
  drawSumRow('Grand Total', totals.grandTotal, true, true);

  // Left: UPI QR & Payment Notes
  if (qrPngBytes && qrPngBytes.length > 16) {
    try {
      const qrImg = await doc.embedPng(qrPngBytes);
      page.drawRectangle({ x: M, y: y - 92, width: 98, height: 98, color: white, borderColor: border, borderWidth: 0.75 });
      page.drawImage(qrImg, { x: M + 5, y: y - 87, width: 88, height: 88 });
      page.drawText('SCAN TO PAY (UPI)', { x: M + 108, y: y - 14, size: 8.5, font: fontBold, color: violet });
      page.drawText(cleanPdfText(data.upiId || ''), { x: M + 108, y: y - 28, size: 9, font: fontBold, color: navy });
      page.drawText(`Amount: ${currency}${totals.grandTotal.toFixed(2)}`, { x: M + 108, y: y - 42, size: 8.5, font, color: slate });
    } catch { /* ignore QR embed failure */ }
  }

  if (data.notes) {
    let ny = y - 118;
    page.drawText('NOTES & TERMS', { x: M, y: ny, size: 8.5, font: fontBold, color: violet });
    ny -= 13;
    for (const ln of wrapTextLines(data.notes, 84).slice(0, 4)) {
      page.drawText(ln, { x: M, y: ny, size: 8.5, font, color: slate });
      ny -= 11.5;
    }
  }

  page.drawText('Generated locally in browser via Ops Workspace (Zero server upload)', { x: M, y: 26, size: 7.5, font, color: slate });
  return await doc.save();
}

/**
 * Generates a crisp A4 Resume / Bio-Data PDF in Executive Navy or Minimal Clean template.
 */
export async function generateResumePdfBytes(pdfLib, profile) {
  const { PDFDocument, StandardFonts, rgb } = pdfLib;
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(17 / 255, 21 / 255, 43 / 255);
  const violet = rgb(121 / 255, 87 / 255, 255 / 255);
  const aqua = rgb(54 / 255, 214 / 255, 197 / 255);
  const slate = rgb(75 / 255, 82 / 255, 108 / 255);
  const border = rgb(224 / 255, 226 / 255, 238 / 255);
  const white = rgb(1, 1, 1);

  const W = 595.28;
  const H = 841.89;
  const M = 44;
  const isExecutive = (profile.template || 'executive') === 'executive';

  let y = H - 54;
  if (isExecutive) {
    page.drawRectangle({ x: 0, y: H - 118, width: W, height: 118, color: navy });
    page.drawRectangle({ x: 0, y: H - 122, width: W, height: 4, color: aqua });
    page.drawText(cleanPdfText(profile.fullName || 'Your Full Name'), { x: M, y: H - 48, size: 22, font: fontBold, color: white });
    page.drawText(cleanPdfText(profile.role || 'Operations Specialist'), { x: M, y: H - 69, size: 12, font: fontBold, color: aqua });
    const contactLine = [profile.email, profile.phone, profile.location, profile.website].filter(Boolean).map(cleanPdfText).join('  |  ');
    page.drawText(contactLine.slice(0, 95), { x: M, y: H - 92, size: 9, font, color: rgb(0.84, 0.85, 0.96) });
    y = H - 150;
  } else {
    page.drawText(cleanPdfText(profile.fullName || 'Your Full Name'), { x: M, y, size: 22, font: fontBold, color: navy });
    y -= 20;
    page.drawText(cleanPdfText(profile.role || 'Operations Specialist'), { x: M, y, size: 11.5, font: fontBold, color: violet });
    y -= 16;
    const contactLine = [profile.email, profile.phone, profile.location, profile.website].filter(Boolean).map(cleanPdfText).join('  |  ');
    page.drawText(contactLine.slice(0, 95), { x: M, y, size: 9, font, color: slate });
    y -= 12;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.5, color: navy });
    y -= 24;
  }

  const drawSectionHead = (title) => {
    if (y < 90) return;
    page.drawText(title.toUpperCase(), { x: M, y, size: 9.5, font: fontBold, color: violet });
    page.drawLine({ start: { x: M, y: y - 5 }, end: { x: W - M, y: y - 5 }, thickness: 0.75, color: border });
    y -= 20;
  };

  if (profile.summary) {
    drawSectionHead('Professional Summary');
    for (const ln of wrapTextLines(profile.summary, 86)) {
      if (y < 60) break;
      page.drawText(ln, { x: M, y, size: 9.5, font, color: navy });
      y -= 14;
    }
    y -= 10;
  }

  const expList = (profile.experience || []).filter((e) => e.title || e.company);
  if (expList.length) {
    drawSectionHead('Experience');
    for (const exp of expList) {
      if (y < 85) break;
      page.drawText(cleanPdfText(`${exp.title || ''}${exp.company ? ' - ' + exp.company : ''}`), { x: M, y, size: 10.5, font: fontBold, color: navy });
      if (exp.period) {
        const pStr = cleanPdfText(exp.period);
        page.drawText(pStr, { x: W - M - font.widthOfTextAtSize(pStr, 8.8), y, size: 8.8, font, color: slate });
      }
      y -= 14;
      const bullets = String(exp.highlights || '').split(/\n+/).map((s) => s.trim()).filter(Boolean);
      for (const b of bullets) {
        for (const ln of wrapTextLines(`- ${b}`, 84)) {
          if (y < 60) break;
          page.drawText(ln, { x: M + 8, y, size: 9.2, font, color: slate });
          y -= 13;
        }
      }
      y -= 8;
    }
  }

  const eduList = (profile.education || []).filter((e) => e.degree || e.school);
  if (eduList.length) {
    drawSectionHead('Education');
    for (const edu of eduList) {
      if (y < 70) break;
      page.drawText(cleanPdfText(`${edu.degree || ''}${edu.school ? ' - ' + edu.school : ''}`), { x: M, y, size: 10, font: fontBold, color: navy });
      if (edu.year) {
        const yStr = cleanPdfText(edu.year);
        page.drawText(yStr, { x: W - M - font.widthOfTextAtSize(yStr, 8.8), y, size: 8.8, font, color: slate });
      }
      y -= 16;
    }
    y -= 6;
  }

  if (profile.skills) {
    drawSectionHead('Core Skills');
    for (const ln of wrapTextLines(profile.skills, 86)) {
      if (y < 55) break;
      page.drawText(ln, { x: M, y, size: 9.5, font, color: navy });
      y -= 14;
    }
    y -= 8;
  }

  if (profile.languages) {
    drawSectionHead('Languages & Additional Details');
    for (const ln of wrapTextLines(profile.languages, 86)) {
      if (y < 45) break;
      page.drawText(ln, { x: M, y, size: 9.5, font, color: slate });
      y -= 14;
    }
  }

  return await doc.save();
}
