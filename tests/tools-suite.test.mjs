import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import JSZip from 'jszip';
import * as pdfLib from '@cantoo/pdf-lib';
import * as docxLib from 'docx';
import * as XLSX from '../tools/xlsx-engine.js';
import { marked } from 'marked';
import lamejs from '@breezystack/lamejs';

import {
  QR_DESIGN_PRESETS,
  buildQrPayload,
  calcContrastRatio,
  renderStyledQrSvg,
  BARCODE_FORMATS,
  validateBarcodeValue,
  parseTabularText,
  parseBulkInput,
} from '../tools/qr-logic.js';

import {
  parsePageRanges,
  mergePdfBuffers,
  splitPdfBuffer,
  buildOrganizedPdf,
  reversePdfPages,
  resizePdfPages,
  imagesToPdfBytes,
  addWatermarkToPdf,
  addPageNumbersToPdf,
  addBatesNumberingToPdf,
  addHeaderFooterToPdf,
  addTextOverlayToPdf,
  applyVisualAnnotationsToPdf,
  applyPermanentRasterRedaction,
  protectPdfWithPassword,
  unlockPdfWithPassword,
  readPdfMetadata,
  updatePdfMetadata,
  stripAllMetadataFromPdf,
  repairPdfBuffer,
  losslessOptimizePdf,
  getPdfFormFields,
  fillAndOptionallyFlattenForm,
  addBasicFormField,
  createContactSheetPdf,
  tableRowsFromTextItems,
  buildDocxFromPdfPages,
  xlsxToPdfBytes,
  parsePptxXmlSlides,
  pptxSlidesToPdfBytes,
  buildSearchablePdfFromOcr,
} from '../tools/pdf-logic.js';

import {
  csvToJsonObjects,
  jsonToCsvText,
  xmlToJson,
  jsonToXml,
  rtfToPlainText,
  rtfToHtml,
  csvToXlsxBytes,
  xlsxToCsvText,
  structuredTextToPdfBytes,
  buildStandaloneHtmlDocument,
  encodeRgbaToBmp,
  setPngDpi,
  setJpegDpi,
  applyChromaKeyTransparency,
  applyAudioDsp,
  encodePcmToWav,
  encodePcmToMp3,
  createTarArchive,
  parseTarArchive,
  extractEpubChaptersFromZip,
} from '../tools/converter-logic.js';

// Helper: create a real N-page sample PDF in memory
async function makeSamplePdf(pageCount, labelPrefix = 'Page') {
  const doc = await pdfLib.PDFDocument.create();
  const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
  for (let i = 1; i <= pageCount; i++) {
    const p = doc.addPage([595.28, 841.89]);
    p.drawText(`${labelPrefix} ${i} of ${pageCount}`, { x: 50, y: 760, size: 18, font });
  }
  return await doc.save();
}

// 1x1 valid red PNG bytes
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

// ============================================================================
// PART 1 TESTS: QR CODE & BARCODE STUDIO (14 TYPES, GRADIENTS, FRAMES, JSQR, BULK)
// ============================================================================
test('QR: all 14 QR payload formats build valid standards-compliant URIs and reject invalid inputs', () => {
  assert.equal(buildQrPayload('text', { text: 'Hello Warehouse' }).payload, 'Hello Warehouse');
  assert.equal(buildQrPayload('url', { url: 'example.com/track' }).payload, 'https://example.com/track');
  assert.equal(buildQrPayload('email', { to: 'ops@test.com', subject: 'Hi' }).payload, 'mailto:ops@test.com?subject=Hi');
  assert.equal(buildQrPayload('phone', { phone: '+91 98765-43210' }).payload, 'tel:+919876543210');
  assert.equal(buildQrPayload('whatsapp', { phone: '+91 9876543210', message: 'Ready' }).payload, 'https://wa.me/919876543210?text=Ready');
  assert.equal(buildQrPayload('wifi', { ssid: 'Hub5G', encryption: 'WPA', password: 'pw;1', hidden: true }).payload, 'WIFI:T:WPA;S:Hub5G;P:pw\\;1;H:true;;');
  assert.match(buildQrPayload('vcard', { firstName: 'Gopal', lastName: 'Das', phone: '+919999999999' }).payload, /BEGIN:VCARD[\s\S]*FN:Gopal Das[\s\S]*END:VCARD/);
  assert.equal(buildQrPayload('sms', { phone: '+919876543210', message: 'Box ready' }).payload, 'SMSTO:+919876543210:Box ready');
  assert.equal(buildQrPayload('location', { lat: 28.6139, lng: 77.209, label: 'Hub' }).payload, 'geo:28.6139,77.209?q=28.6139,77.209(Hub)');
  assert.equal(buildQrPayload('social', { platform: 'github', handle: '@admingopal1' }).payload, 'https://github.com/admingopal1');

  // Master Upgrade: 4 new QR types
  const biz = buildQrPayload('business', { company: 'Acme Logistics', contact: 'Rohan', role: 'Ops Lead', phone: '+919800000000', email: 'ops@acme.com', website: 'acme.com', address: 'Delhi Hub' });
  assert.equal(biz.ok, true);
  assert.match(biz.payload, /BEGIN:VCARD[\s\S]*ORG:Acme Logistics[\s\S]*TITLE:Ops Lead[\s\S]*END:VCARD/);

  const evt = buildQrPayload('event', { title: 'Recall Audit', start: '2026-12-10T10:00', end: '2026-12-10T11:30', location: 'Dock B' });
  assert.equal(evt.ok, true);
  assert.match(evt.payload, /BEGIN:VEVENT[\s\S]*SUMMARY:Recall Audit[\s\S]*DTSTART:20261210T100000[\s\S]*END:VEVENT/);

  const app = buildQrPayload('app', { store: 'ios', appUrl: 'id12345' });
  assert.equal(app.ok, true);
  assert.equal(app.payload, 'https://apps.apple.com/app/id12345');

  const upi = buildQrPayload('payment', { standard: 'upi', payeeId: 'merchant@upi', payeeName: 'Acme Store', amount: '250.50', note: 'Invoice 12' });
  assert.equal(upi.ok, true);
  assert.match(upi.payload, /^upi:\/\/pay\?pa=merchant%40upi&pn=Acme%20Store&cu=INR&am=250\.50&tn=Invoice%2012$/);

  const sepa = buildQrPayload('payment', { standard: 'sepa', payeeName: 'Acme GmbH', payeeId: 'DE89370400440532013000', amount: '99.00', note: 'INV-9' });
  assert.equal(sepa.ok, true);
  assert.match(sepa.payload, /^BCD\n002\n1\nSCT\n\nAcme GmbH\nDE89370400440532013000\nEUR99\.00/);

  // Validation rejections
  assert.equal(buildQrPayload('email', { to: 'bad-email' }).ok, false);
  assert.equal(buildQrPayload('payment', { standard: 'upi', payeeId: 'invalidvpa', payeeName: 'A' }).ok, false);
  assert.equal(buildQrPayload('event', { title: '', start: '' }).ok, false);
});

test('QR: gradients, diamond/classy dots, leaf eyes, CTA frames & real jsQR pixel verification', () => {
  assert.ok(QR_DESIGN_PRESETS.length >= 6);
  const payload = 'https://docketscanner.app/docket/1230001';
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'H' });
  const svg = renderStyledQrSvg(qr.modules, {
    size: 400,
    margin: 4,
    fgColor: '#1d4ed8',
    fgColor2: '#0f172a',
    useGradient: true,
    bgColor: '#ffffff',
    dotStyle: 'diamond',
    eyeStyle: 'leaf',
    frameStyle: 'bottom-bar',
    frameText: 'SCAN DOCKET',
    logoDataUrl: 'data:image/png;base64,' + TINY_PNG.toString('base64'),
    logoScale: 0.2,
  });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /<linearGradient /);
  assert.match(svg, /<polygon /);
  assert.match(svg, /SCAN DOCKET/);
  assert.match(svg, /<image href="data:image\/png;base64,/);
  assert.ok(calcContrastRatio('#0f172a', '#ffffff') > 15);
  assert.ok(calcContrastRatio('#dddddd', '#ffffff') < 2);

  // Rasterize QR matrix into raw RGBA buffer and verify jsQR decodes the exact payload!
  const n = qr.modules.size;
  const margin = 4;
  const scale = 6;
  const dim = (n + margin * 2) * scale;
  const rgba = new Uint8ClampedArray(dim * dim * 4);
  rgba.fill(255);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.modules.get(r, c)) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const px = (c + margin) * scale + dx;
          const py = (r + margin) * scale + dy;
          const idx = (py * dim + px) * 4;
          rgba[idx] = 0; rgba[idx + 1] = 0; rgba[idx + 2] = 0; rgba[idx + 3] = 255;
        }
      }
    }
  }
  const decoded = jsQR(rgba, dim, dim);
  assert.ok(decoded, 'jsQR should decode generated QR pixel matrix');
  assert.equal(decoded.data, payload);
});

test('Barcodes: all 11 formats validate valid samples and strictly reject invalid inputs', () => {
  for (const [fmt, meta] of Object.entries(BARCODE_FORMATS)) {
    const res = validateBarcodeValue(fmt, meta.sample);
    assert.equal(res.ok, true, `Sample failed for ${fmt}: ${res.error}`);
  }
  assert.equal(validateBarcodeValue('EAN13', '5901234123450').ok, false);
  assert.equal(validateBarcodeValue('EAN13', '590123412345').normalized, '5901234123457');
  assert.equal(validateBarcodeValue('EAN8', '96385070').ok, false);
  assert.equal(validateBarcodeValue('UPC', '123456789019').ok, false);
  assert.equal(validateBarcodeValue('ITF', '12345').ok, false);
  assert.equal(validateBarcodeValue('ITF14', '10012345000010').ok, false);
  assert.equal(validateBarcodeValue('pharmacode', '2').ok, false);
  assert.equal(validateBarcodeValue('pharmacode', '200000').ok, false);
  assert.equal(validateBarcodeValue('CODE39', 'bad@char!').ok, false);
  assert.equal(validateBarcodeValue('MSI', '12A4').ok, false);
});

test('Bulk parser: column mapping, duplicate detection, deduplication, serial prefix & ZIP export', async () => {
  const csv = 'Docket,Vendor,Label\nSF1001,Safexpress,Box 1\nSF1002,BlueDart,"Box 2, Delhi"\nSF1001,Safexpress,Duplicate Row\nSF1003,Safexpress,Box 3\n';
  const tab = parseTabularText(csv);
  assert.deepEqual(tab.headers, ['Docket', 'Vendor', 'Label']);
  assert.equal(tab.rows.length, 4);

  const withDups = parseBulkInput(csv, { valueCol: 0, labelCol: 2, dedupe: false, withStats: true });
  assert.equal(withDups.duplicateCount, 1);
  assert.equal(withDups.items.length, 4);

  const deduped = parseBulkInput(csv, { valueCol: 0, labelCol: 2, dedupe: true, serialPrefix: 'LOT-', withStats: true });
  assert.equal(deduped.duplicateCount, 1);
  assert.equal(deduped.items.length, 3);
  assert.equal(deduped.items[0].label, 'LOT-0001 · Box 1');

  const zip = new JSZip();
  for (const it of deduped.items) {
    const qr = QRCode.create(it.value, { errorCorrectionLevel: 'M' });
    zip.file(`${it.value}.svg`, renderStyledQrSvg(qr.modules, { size: 240 }));
  }
  const reopened = await JSZip.loadAsync(await zip.generateAsync({ type: 'uint8array' }));
  assert.deepEqual(Object.keys(reopened.files).sort(), ['SF1001.svg', 'SF1002.svg', 'SF1003.svg']);
});

// ============================================================================
// PART 2 TESTS: ALL PDF TOOLS + MASTER UPGRADE ENGINES
// ============================================================================
test('PDF: merge, split, reverse, normalize A4/Letter, organize & images-to-PDF', async () => {
  const pdfA = await makeSamplePdf(2, 'DocA');
  const pdfB = await makeSamplePdf(3, 'DocB');
  const merged = await mergePdfBuffers(pdfLib, [pdfA, pdfB]);
  assert.equal(merged.pageCount, 5);

  const reversed = await reversePdfPages(pdfLib, merged.bytes);
  assert.equal(reversed.pageCount, 5);

  const letterNorm = await resizePdfPages(pdfLib, merged.bytes, 'Letter');
  assert.equal(letterNorm.pageCount, 5);
  const letterDoc = await pdfLib.PDFDocument.load(letterNorm.bytes);
  assert.equal(Math.round(letterDoc.getPage(0).getSize().width), 612);

  const byRanges = await splitPdfBuffer(pdfLib, merged.bytes, 'ranges', '1-2, 4-5');
  assert.equal(byRanges.length, 2);
  const byEvery2 = await splitPdfBuffer(pdfLib, merged.bytes, 'everyN', '2');
  assert.deepEqual(byEvery2.map((p) => p.pageCount), [2, 2, 1]);
  assert.throws(() => parsePageRanges('1-99', 5));

  const edited = await buildOrganizedPdf(
    pdfLib,
    pdfB,
    [{ type: 'source', sourceIndex: 2, rotationDelta: 90 }, { type: 'blank', width: 595.28, height: 841.89 }],
    { top: 10, right: 10, bottom: 10, left: 10 }
  );
  assert.equal(edited.pageCount, 2);
  assert.equal((await pdfLib.PDFDocument.load(edited.bytes)).getPage(0).getRotation().angle, 90);

  const imgPdf = await imagesToPdfBytes(pdfLib, [{ bytes: TINY_PNG, mime: 'image/png' }, { bytes: TINY_PNG, mime: 'image/png' }], { pageSize: 'A4', margin: 20 });
  assert.equal(imgPdf.pageCount, 2);
});

test('PDF: watermark, page numbers, Bates numbering, contact sheet, annotations, metadata scrub & repair', async () => {
  const src = await makeSamplePdf(3, 'Ops');
  const wm = await addWatermarkToPdf(pdfLib, src, { mode: 'text', text: 'DRAFT', tiled: true, opacity: 0.2 });
  const pn = await addPageNumbersToPdf(pdfLib, wm, { format: 'page_n_of_total', position: 'bottom-center' });
  const hf = await addHeaderFooterToPdf(pdfLib, pn, { headerLeft: 'Acme', footerRight: 'Page {page}/{total}', drawRules: true });
  const txt = await addTextOverlayToPdf(pdfLib, hf, { text: 'Approved by Ops', pageNum: 1, x: 50, yFromTop: 100 });

  const bates = await addBatesNumberingToPdf(pdfLib, txt, { prefix: 'REC-', startNum: 10, digits: 5, suffix: '-A' });
  assert.deepEqual(bates.labels, ['REC-00010-A', 'REC-00011-A', 'REC-00012-A']);

  const annotated = await applyVisualAnnotationsToPdf(pdfLib, bates.bytes, [
    { pageIndex: 0, type: 'highlight', x: 0.1, y: 0.1, w: 0.3, h: 0.05, color: '#facc15' },
    { pageIndex: 0, type: 'stamp', x: 0.5, y: 0.2, text: 'APPROVED', color: '#dc2626' },
    { pageIndex: 0, type: 'comment', x: 0.2, y: 0.4, text: 'Checked count' },
    { pageIndex: 0, type: 'path', points: [{ x: 0.1, y: 0.5 }, { x: 0.3, y: 0.55 }], color: '#0f172a' },
    { pageIndex: 0, type: 'image', x: 0.6, y: 0.6, w: 0.15, h: 0.1, imageBytes: TINY_PNG, imageMime: 'image/png' },
  ]);
  assert.ok(annotated.byteLength > bates.bytes.byteLength);

  const withMeta = await updatePdfMetadata(pdfLib, annotated, { title: 'Dispatch Manifest', author: 'Gopal', subject: 'Recall', keywords: 'ops, recall' });
  const meta = await readPdfMetadata(pdfLib, withMeta);
  assert.equal(meta.title, 'Dispatch Manifest');
  assert.equal(meta.author, 'Gopal');

  const scrubbed = await stripAllMetadataFromPdf(pdfLib, withMeta);
  const scrubbedMeta = await readPdfMetadata(pdfLib, scrubbed);
  assert.equal(scrubbedMeta.title, '');
  assert.equal(scrubbedMeta.author, '');

  const repaired = await repairPdfBuffer(pdfLib, scrubbed);
  assert.equal(repaired.pageCount, 3);

  const contact = await createContactSheetPdf(pdfLib, [
    { bytes: TINY_PNG, mime: 'image/png', label: 'Page 1' },
    { bytes: TINY_PNG, mime: 'image/png', label: 'Page 2' },
    { bytes: TINY_PNG, mime: 'image/png', label: 'Page 3' },
    { bytes: TINY_PNG, mime: 'image/png', label: 'Page 4' },
    { bytes: TINY_PNG, mime: 'image/png', label: 'Page 5' },
  ], { cols: 2, rows: 2 });
  assert.equal(contact.pageCount, 2);

  const opt = await losslessOptimizePdf(pdfLib, withMeta);
  assert.equal(opt.isSmaller, opt.compressedSize < opt.originalSize);
});

test('PDF: AcroForm field creation, inspection, filling, flattening & permanent raster redaction', async () => {
  const src = await makeSamplePdf(2, 'Form');
  const withText = await addBasicFormField(pdfLib, src, { name: 'docket_id', fieldType: 'text', pageNum: 1, defaultValue: 'SF-100' });
  const withBoth = await addBasicFormField(pdfLib, withText, { name: 'verified_chk', fieldType: 'checkbox', pageNum: 1, defaultChecked: false });

  const fields = await getPdfFormFields(pdfLib, withBoth);
  assert.equal(fields.length, 2);
  assert.equal(fields.find((f) => f.name === 'docket_id')?.value, 'SF-100');

  const filled = await fillAndOptionallyFlattenForm(pdfLib, withBoth, { docket_id: 'SF-999', verified_chk: true }, false);
  const updatedFields = await getPdfFormFields(pdfLib, filled);
  assert.equal(updatedFields.find((f) => f.name === 'docket_id')?.value, 'SF-999');
  assert.equal(updatedFields.find((f) => f.name === 'verified_chk')?.value, true);

  const flattened = await fillAndOptionallyFlattenForm(pdfLib, withBoth, { docket_id: 'SF-999', verified_chk: true }, true);
  assert.equal((await getPdfFormFields(pdfLib, flattened)).length, 0);

  // Permanent raster redaction replaces page 0 with flattened PNG and preserves page 1
  const redactMap = new Map([[0, { pngBytes: TINY_PNG, widthPt: 595.28, heightPt: 841.89 }]]);
  const redacted = await applyPermanentRasterRedaction(pdfLib, src, redactMap);
  assert.equal(redacted.pageCount, 2);
  assert.deepEqual(redacted.redactedPages, [1]);
});

test('PDF: Office conversions (PDF->DOCX, PDF->XLSX table grouping, XLSX->PDF, PPTX->PDF) & Searchable OCR PDF', async () => {
  // PDF -> DOCX
  const docxBytes = await buildDocxFromPdfPages(docxLib, ['Docket SF1001\n5 Boxes Verified', 'Page two summary notes'], 'Dispatch Report');
  assert.equal(docxBytes[0], 0x50); // PK zip header
  assert.equal(docxBytes[1], 0x4b);
  const docxZip = await JSZip.loadAsync(docxBytes);
  const docXml = await docxZip.file('word/document.xml').async('string');
  assert.match(docXml, /Docket SF1001/);

  // Coordinate-based table extraction for PDF -> XLSX
  const rows = tableRowsFromTextItems([
    { str: 'Docket', transform: [1, 0, 0, 1, 50, 700], width: 40 },
    { str: 'Boxes', transform: [1, 0, 0, 1, 200, 700], width: 35 },
    { str: '123', transform: [1, 0, 0, 1, 50, 680], width: 20 },
    { str: '5', transform: [1, 0, 0, 1, 200, 680], width: 10 },
  ]);
  assert.deepEqual(rows, [['Docket', 'Boxes'], ['123', '5']]);

  // XLSX -> PDF
  const xlsxBytes = csvToXlsxBytes(XLSX, 'Docket,Vendor,Boxes\n123,Safexpress,5\n456,BlueDart,3', 'Manifest');
  const xlsxPdf = await xlsxToPdfBytes(pdfLib, XLSX, xlsxBytes.buffer, 'Manifest');
  assert.ok(xlsxPdf.pageCount >= 1);

  // PPTX -> PDF (build mock PPTX zip with 2 slides)
  const pptxZip = new JSZip();
  pptxZip.file('ppt/slides/slide1.xml', '<p:sld><a:p><a:t>Q4 Logistics Review</a:t></a:p><a:p><a:t>Safexpress on-time 98%</a:t></a:p></p:sld>');
  pptxZip.file('ppt/slides/slide2.xml', '<p:sld><a:p><a:t>Next Steps</a:t></a:p><a:p><a:t>Expand barcode automation</a:t></a:p></p:sld>');
  const slides = await parsePptxXmlSlides(pptxZip);
  assert.equal(slides.length, 2);
  assert.equal(slides[0].title, 'Q4 Logistics Review');
  const pptxPdf = await pptxSlidesToPdfBytes(pdfLib, slides, 'Deck');
  assert.equal(pptxPdf.pageCount, 2);

  // Searchable OCR PDF builder
  const ocrPdf = await buildSearchablePdfFromOcr(pdfLib, [{
    imageBytes: TINY_PNG,
    imageMime: 'image/png',
    widthPt: 595.28,
    heightPt: 841.89,
    imageWidthPx: 1000,
    imageHeightPx: 1400,
    words: [{ text: 'INVOICE-2026', x0: 100, y0: 100, x1: 300, y1: 140 }],
  }]);
  assert.equal(ocrPdf.pageCount, 1);
});

test('PDF: password encryption and valid-password unlock work and reject wrong passwords', async () => {
  const src = await makeSamplePdf(2, 'Secret');
  const encrypted = await protectPdfWithPassword(pdfLib, src, { userPassword: 'pass123', allowPrint: true, allowCopy: false });

  await assert.rejects(() => pdfLib.PDFDocument.load(encrypted));
  await assert.rejects(() => unlockPdfWithPassword(pdfLib, encrypted, 'wrongpass'));

  const unlocked = await unlockPdfWithPassword(pdfLib, encrypted, 'pass123');
  assert.equal(unlocked.pageCount, 2);
  const plainDoc = await pdfLib.PDFDocument.load(unlocked.bytes);
  assert.equal(plainDoc.getPageCount(), 2);
});

// ============================================================================
// PART 3 TESTS: FILE FORMAT CONVERTER (+ XML, RTF, DPI, CHROMA, AUDIO DSP, TAR, EPUB)
// ============================================================================
test('Converter: CSV <-> JSON <-> XLSX and XML <-> JSON round-trip accurately', () => {
  const csv = 'Docket,Boxes,Vendor\n"SF-001",5,"Safexpress, North"\n"BD-002",3,"BlueDart"';
  const json = csvToJsonObjects(csv);
  assert.equal(json.length, 2);
  assert.equal(json[0].Vendor, 'Safexpress, North');
  assert.deepEqual(csvToJsonObjects(jsonToCsvText(json)), json);

  const xlsxBytes = csvToXlsxBytes(XLSX, csv, 'Dockets');
  assert.equal(xlsxBytes[0], 0x50);
  assert.match(xlsxToCsvText(XLSX, xlsxBytes.buffer), /BlueDart/);

  // XML <-> JSON
  const xml = '<?xml version="1.0"?><manifest hub="DEL"><item id="1">Box A &amp; B</item><item id="2">Box C</item></manifest>';
  const parsedXml = xmlToJson(xml);
  assert.equal(parsedXml.manifest['@attributes'].hub, 'DEL');
  assert.equal(parsedXml.manifest.item.length, 2);
  assert.equal(parsedXml.manifest.item[0]['#text'], 'Box A & B');
  const backXml = jsonToXml(parsedXml);
  assert.match(backXml, /<manifest hub="DEL">/);
  assert.match(backXml, /Box A &amp; B/);
});

test('Converter: RTF decoder, Markdown -> HTML, and TXT/HTML -> PDF work cleanly', async () => {
  const rtf = '{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}Hello \\b Warehouse\\b0\\par Line 2 \\\'26 End}';
  const plain = rtfToPlainText(rtf);
  assert.equal(plain, 'Hello Warehouse\nLine 2 & End');
  assert.match(rtfToHtml(rtf, 'Note'), /<p>Hello Warehouse<br>Line 2 &amp; End<\/p>/);
  assert.throws(() => rtfToPlainText('not an rtf file'));

  const md = '# Dispatch Summary\n\nAll **5 boxes** verified.\n\n- Safexpress\n- BlueDart';
  const htmlBody = marked.parse(md);
  assert.match(buildStandaloneHtmlDocument(htmlBody, 'Dispatch Summary'), /<h1>Dispatch Summary<\/h1>/);
  const pdfOut = await structuredTextToPdfBytes(pdfLib, htmlBody, { title: 'Dispatch Summary', isHtml: true });
  assert.ok(pdfOut.pageCount >= 1);
});

test('Converter: BMP, PNG pHYs 300-DPI, JPEG JFIF 300-DPI & chroma-key transparency', () => {
  const rgba = new Uint8ClampedArray([
    255, 255, 255, 255,   250, 250, 250, 255,
    20, 40, 200, 255,     0, 0, 0, 255,
  ]);
  const bmp = encodeRgbaToBmp(rgba, 2, 2, 300);
  assert.equal(String.fromCharCode(bmp[0], bmp[1]), 'BM');
  assert.equal(bmp.byteLength, 54 + 8 * 2);

  // PNG pHYs 300 DPI injection
  const png300 = setPngDpi(new Uint8Array(TINY_PNG), 300);
  const physIdx = Buffer.from(png300).indexOf('pHYs');
  assert.ok(physIdx > 8, 'PNG must contain pHYs chunk');
  const ppm = new DataView(png300.buffer, png300.byteOffset, png300.byteLength).getUint32(physIdx + 4, false);
  assert.equal(ppm, Math.round(300 / 0.0254));

  // JPEG JFIF APP0 300 DPI injection
  const minimalJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xd9]);
  const jpg300 = setJpegDpi(minimalJpg, 300);
  assert.equal(jpg300[13], 1); // DPI units
  assert.equal((jpg300[14] << 8) | jpg300[15], 300);

  // Chroma-key white background removal
  const chroma = applyChromaKeyTransparency(rgba, 2, 2, '#ffffff', 30);
  assert.equal(chroma.rgba[3], 0); // pure white pixel -> transparent
  assert.equal(chroma.rgba[7], 0); // near-white pixel -> transparent
  assert.equal(chroma.rgba[11], 255); // blue pixel -> stays opaque
});

test('Converter: Audio DSP (trim, mono mixdown, normalize, fade) + WAV & LAME MP3 encoding', () => {
  const sampleRate = 44100;
  const len = sampleRate; // 1.0s stereo
  const chL = new Float32Array(len);
  const chR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const s = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.2; // quiet -14dB signal
    chL[i] = s;
    chR[i] = s;
  }

  const dsp = applyAudioDsp([chL, chR], sampleRate, {
    startSec: 0.2,
    endSec: 0.6,
    channelMode: 'mono',
    normalize: true,
    fadeInSec: 0.05,
    fadeOutSec: 0.05,
  });
  assert.equal(dsp.channels.length, 1); // mono
  assert.ok(Math.abs(dsp.durationSec - 0.4) < 0.01);
  assert.equal(dsp.channels[0][0], 0); // fade-in starts at 0
  let peak = 0;
  for (let i = 0; i < dsp.channels[0].length; i++) peak = Math.max(peak, Math.abs(dsp.channels[0][i]));
  assert.ok(peak > 0.9 && peak <= 0.96, `Expected peak normalized near 0.944, got ${peak}`);

  const wav = encodePcmToWav(dsp.channels, sampleRate);
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), 'RIFF');
  assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), 'WAVE');

  const mp3 = encodePcmToMp3(lamejs, dsp.channels, sampleRate, 192);
  assert.ok(mp3.byteLength > 2000);
  assert.equal(mp3[0], 0xff);
  assert.equal(mp3[1] & 0xe0, 0xe0);
});

test('Converter: POSIX TAR round-trip and EPUB chapter extraction -> PDF', async () => {
  // TAR archive create & parse
  const tarBytes = createTarArchive([
    { name: 'notes.txt', data: 'Hello TAR Archive' },
    { name: 'meta/info.json', data: '{"ok":true}' },
  ]);
  const parsedTar = parseTarArchive(tarBytes);
  assert.equal(parsedTar.length, 2);
  assert.equal(parsedTar[0].name, 'notes.txt');
  assert.equal(new TextDecoder().decode(parsedTar[0].data), 'Hello TAR Archive');
  assert.equal(parsedTar[1].name, 'meta/info.json');

  // EPUB archive parse & convert to PDF
  const epubZip = new JSZip();
  epubZip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>');
  epubZip.file('OEBPS/content.opf', '<package><metadata><dc:title>Ops Handbook</dc:title></metadata><manifest><item id="c1" href="ch1.xhtml"/><item id="c2" href="ch2.xhtml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>');
  epubZip.file('OEBPS/ch1.xhtml', '<html><body><h1>Chapter 1</h1><p>Receiving dockets safely.</p></body></html>');
  epubZip.file('OEBPS/ch2.xhtml', '<html><body><h1>Chapter 2</h1><p>Barcode dispatch rules.</p></body></html>');

  const epub = await extractEpubChaptersFromZip(epubZip);
  assert.equal(epub.title, 'Ops Handbook');
  assert.equal(epub.chapters.length, 2);
  assert.match(epub.chapters[0].text, /Receiving dockets safely/);

  const epubPdf = await structuredTextToPdfBytes(pdfLib, epub.chapters.map((c) => c.html).join('\n'), { title: epub.title, isHtml: true });
  assert.ok(epubPdf.pageCount >= 1);
});

test('Performance & Stability: getDeviceMemoryLimitMb, validateFileSize, and dist/ build lazy-import integrity', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { getDeviceMemoryLimitMb, validateFileSize, safeImport } = await import('../tools/tool-common.js');

  assert.equal(getDeviceMemoryLimitMb(150), 150);
  assert.deepEqual(validateFileSize(null), { ok: false, error: 'No file selected.' });
  assert.deepEqual(validateFileSize({ name: 'empty.pdf', size: 0 }), { ok: false, error: '"empty.pdf" is empty (0 bytes).' });
  assert.equal(validateFileSize({ name: 'valid.pdf', size: 1024 * 1024 }, 10).ok, true);
  assert.equal(validateFileSize({ name: 'huge.pdf', size: 20 * 1024 * 1024 }, 10).ok, false);

  const loadedMod = await safeImport('../tools/qr-logic.js');
  assert.equal(typeof loadedMod.buildQrPayload, 'function');

  // Verify production dist/ output integrity when built
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(path.join(distDir, 'pdf-tools.html'))) {
    const pdfHtml = fs.readFileSync(path.join(distDir, 'pdf-tools.html'), 'utf8');
    // Verify no duplicate <link rel="preload" ... as="style"> for local stylesheets
    assert.ok(!pdfHtml.includes('rel="preload" href="/assets/styles.'), 'Should not have redundant stylesheet preload');
    // Verify pdf-tools.html uses on-demand safeImport for pdf-logic, pdf-studio, pdf-phoenix, and converter-logic
    assert.match(pdfHtml, /safeImport\(["']\/tools\/pdf-logic\.[a-f0-9]{8}\.js["']\)/);
    assert.match(pdfHtml, /safeImport\(["']\/tools\/pdf-studio\.[a-f0-9]{8}\.js["']\)/);
    assert.match(pdfHtml, /safeImport\(["']\/tools\/pdf-phoenix\.[a-f0-9]{8}\.js["']\)/);
    assert.match(pdfHtml, /safeImport\(["']\/tools\/converter-logic\.[a-f0-9]{8}\.js["']\)/);

    const convHtml = fs.readFileSync(path.join(distDir, 'file-converter.html'), 'utf8');
    assert.match(convHtml, /safeImport\(["']\/tools\/pdf\/pdf-conversion-engine\.[a-f0-9]{8}\.js["']\)/);
  }
});

// ============================================================================
// PART 4 TESTS: TOOLS-FIRST REGISTRY, INSTANT SEARCH, DEEP LINKS & DIRECTORY
// ============================================================================
test('Tools Registry: unique IDs, real existing routes, dynamic counts, and zero private route leaks', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    TOOL_CATEGORIES,
    TOOL_REGISTRY,
    getCategoriesWithCounts,
    getPopularTools,
    searchTools,
    getRecentToolIds,
    recordRecentTool,
    clearRecentTools,
  } = await import('../tools/tool-registry.js');

  const root = process.cwd();
  const seenIds = new Set();
  const validCats = new Set(TOOL_CATEGORIES.map((c) => c.id));
  const pdfToolsHtml = fs.readFileSync(path.join(root, 'pdf-tools.html'), 'utf8');

  assert.ok(TOOL_REGISTRY.length >= 25, 'Registry should expose all real implemented tools');

  for (const tool of TOOL_REGISTRY) {
    assert.ok(!seenIds.has(tool.id), `Duplicate tool ID: ${tool.id}`);
    seenIds.add(tool.id);
    assert.ok(validCats.has(tool.category), `Invalid category "${tool.category}" on ${tool.id}`);
    assert.ok(tool.name && tool.shortDesc, `Missing name/desc on ${tool.id}`);
    assert.doesNotMatch(tool.href, /\/(recall|reports|index|login)\.html/i, `Public tool must never link to private route: ${tool.href}`);

    const cleanPath = tool.href.split('?')[0].replace(/^\//, '');
    assert.equal(fs.existsSync(path.join(root, cleanPath)), true, `Tool route target missing: ${cleanPath}`);

    // Verify every ?tool=<id> deep-link targeting pdf-tools.html exists in pdf-tools.html TOOLS array
    if (cleanPath === 'pdf-tools.html' && tool.href.includes('?tool=')) {
      const toolParam = new URLSearchParams(tool.href.split('?')[1]).get('tool');
      assert.ok(
        pdfToolsHtml.includes(`id: '${toolParam}'`),
        `PDF deep-link ?tool=${toolParam} must exist in pdf-tools.html TOOLS`
      );
    }
  }

  // Dynamic category counts must sum to exact registry length with zero empty categories
  const catsWithCounts = getCategoriesWithCounts();
  assert.equal(catsWithCounts.length, TOOL_CATEGORIES.length);
  let sum = 0;
  for (const c of catsWithCounts) {
    assert.ok(c.count > 0, `Category ${c.id} must not be empty`);
    assert.ok(c.examples.length > 0, `Category ${c.id} should include real examples`);
    sum += c.count;
  }
  assert.equal(sum, TOOL_REGISTRY.length);

  // Popular tools are curated and ordered cleanly
  const popular = getPopularTools(12);
  assert.equal(popular.length, 12);
  assert.equal(popular[0].id, 'pdf-edit-text');

  // Instant search verifies every required real user query ranks the right tool first
  assert.equal(searchTools('merge pdf')[0]?.id, 'pdf-merge');
  assert.equal(searchTools('edit pdf text')[0]?.id, 'pdf-edit-text');
  assert.equal(searchTools('compress pdf')[0]?.id, 'pdf-compress');
  assert.equal(searchTools('create qr code')[0]?.id, 'qr-generator');
  assert.equal(searchTools('generate barcode')[0]?.id, 'barcode-generator');
  assert.equal(searchTools('convert files')[0]?.id, 'file-converter');
  assert.equal(searchTools('resize image')[0]?.id, 'image-converter');

  // Combined search + category filtering and empty results
  const pdfQrCombined = searchTools('qr', { category: 'pdf' });
  assert.equal(pdfQrCombined.length, 0);
  const qrOnly = searchTools('barcode', { category: 'qr-barcode' });
  assert.ok(qrOnly.length >= 2);
  assert.equal(searchTools('zzzznonexistenttool123').length, 0);

  // Recently used localStorage helper stores ONLY valid tool IDs and clears cleanly
  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  assert.deepEqual(getRecentToolIds(fakeStorage), []);
  recordRecentTool('invalid-fake-id', fakeStorage);
  assert.deepEqual(getRecentToolIds(fakeStorage), []);
  recordRecentTool('pdf-merge', fakeStorage);
  recordRecentTool('qr-generator', fakeStorage);
  recordRecentTool('pdf-merge', fakeStorage);
  assert.deepEqual(getRecentToolIds(fakeStorage), ['pdf-merge', 'qr-generator']);
  clearRecentTools(fakeStorage);
  assert.deepEqual(getRecentToolIds(fakeStorage), []);

  // Verify redesigned homepage & directory pages wire tool-registry.js cleanly and preserve deep-link handlers
  const homeHtml = fs.readFileSync(path.join(root, 'home.html'), 'utf8');
  const toolsHtml = fs.readFileSync(path.join(root, 'tools.html'), 'utf8');
  const qrHtml = fs.readFileSync(path.join(root, 'qr-tools.html'), 'utf8');
  const convHtml = fs.readFileSync(path.join(root, 'file-converter.html'), 'utf8');

  assert.match(homeHtml, /Find the Right Tool\. Get Work Done\./);
  assert.match(homeHtml, /id="homeToolSearch"/);
  assert.match(homeHtml, /\/tools\/tool-registry\.js/);
  assert.match(toolsHtml, /All Free Tools/);
  assert.match(toolsHtml, /id="dirToolSearch"/);
  assert.match(toolsHtml, /\/tools\/tool-registry\.js/);
  assert.match(pdfToolsHtml, /URLSearchParams\(window\.location\.search\)\.get\('tool'\)/);
  assert.match(qrHtml, /URLSearchParams\(window\.location\.search\)/);
  assert.match(convHtml, /URLSearchParams\(window\.location\.search\)/);
});


