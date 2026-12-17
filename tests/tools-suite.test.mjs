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

// ============================================================================
// PART 7 TESTS: TARGET-SIZE IMAGE STUDIO, TEXT/SECURITY/DEV SUITE & FAVORITES
// ============================================================================
test('Image Studio Engine: target KB parsing, alpha detection, crop ratios, filters, binary-search compression, downscale & undo/redo', async () => {
  const {
    PHOTO_PRESETS,
    CROP_RATIOS,
    createDefaultEditState,
    parseTargetBytes,
    formatBytes,
    hasAlphaChannel,
    computeCropRect,
    buildFilterCss,
    optimizeToTargetSize,
    createHistoryStack,
  } = await import('../tools/image-studio-engine.js');

  assert.ok(PHOTO_PRESETS.length >= 8);
  assert.ok(CROP_RATIOS.length >= 6);
  assert.equal(parseTargetBytes(100, 'KB').bytes, 102400);
  assert.equal(parseTargetBytes(1.5, 'MB').bytes, Math.round(1.5 * 1024 * 1024));
  assert.equal(parseTargetBytes(-5, 'KB').ok, false);
  assert.match(formatBytes(153600), /150\.0 KB/);

  // Transparency detection
  assert.equal(hasAlphaChannel(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255])), false);
  assert.equal(hasAlphaChannel(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 128])), true);

  // Aspect crop math
  const sq = computeCropRect(1600, 900, '1:1');
  assert.equal(sq.sw, 900);
  assert.equal(sq.sh, 900);
  assert.equal(sq.sx, 350);

  // CSS filter builder (delta sliders around 0)
  const state = { ...createDefaultEditState(), brightness: 20, contrast: 10, grayscale: 25 };
  const css = buildFilterCss(state);
  assert.match(css, /brightness\(120%\)/);
  assert.match(css, /contrast\(111%\)/);
  assert.match(css, /grayscale\(25%\)/);

  // Binary search target-KB hit without downscale
  const mockEncode = async ({ quality, scale }) => {
    const w = Math.round(1000 * scale);
    const h = Math.round(1000 * scale);
    const simulatedBytes = Math.round(((w * h) / 5) * (0.2 + 0.8 * quality));
    return { bytes: simulatedBytes, width: w, height: h };
  };
  const hit = await optimizeToTargetSize(mockEncode, 100000, {
    mimeType: 'image/webp',
    mode: 'balanced',
    origWidth: 1000,
    origHeight: 1000,
    allowDownscale: true,
  });
  assert.equal(hit.hitTarget, true);
  assert.ok(hit.result.bytes <= 105000, `Expected <= 105000 bytes, got ${hit.result.bytes}`);
  assert.equal(hit.downscaled, false);

  // Controlled downscale required when quality floor alone isn't small enough
  const downscaled = await optimizeToTargetSize(mockEncode, 25000, {
    mimeType: 'image/webp',
    mode: 'quality',
    origWidth: 1000,
    origHeight: 1000,
    allowDownscale: true,
  });
  assert.equal(downscaled.hitTarget, true);
  assert.ok(downscaled.result.bytes <= 26250);
  assert.equal(downscaled.downscaled, true, 'Expected controlled downscale to reach strict target');

  // Honest fallback when downscaling is disabled and target is impossible above quality floor
  const impossible = await optimizeToTargetSize(mockEncode, 1000, {
    mimeType: 'image/webp',
    mode: 'quality',
    origWidth: 1000,
    origHeight: 1000,
    allowDownscale: false,
  });
  assert.equal(impossible.hitTarget, false);

  // Undo / Redo history stack
  const hist = createHistoryStack({ brightness: 100 });
  assert.equal(hist.canUndo(), false);
  hist.push({ brightness: 120 });
  hist.push({ brightness: 140 });
  assert.equal(hist.canUndo(), true);
  assert.equal(hist.undo().brightness, 120);
  assert.equal(hist.canRedo(), true);
  assert.equal(hist.redo().brightness, 140);
});

test('Utility Logic Suite: JSON, Text/Case, LCS Diff, Password/Passphrase, SHA-256, Base64/JWT, WCAG Contrast, UUID & Timestamp', async () => {
  const {
    formatJsonText,
    analyzeText,
    transformText,
    computeLineDiff,
    generatePassword,
    generatePassphrase,
    computeHashes,
    encodeBase64Utf8,
    decodeBase64Utf8,
    decodeJwtLocal,
    parseHexColor,
    rgbToHsl,
    computeWcagContrast,
    generateUuidV4,
    parseTimestampInput,
  } = await import('../tools/utility-logic.js');

  // JSON format, sortKeys, minify, error detection
  const pretty = formatJsonText('{"b":1,"a":2}', { indent: 2, sortKeys: true });
  assert.equal(pretty.ok, true);
  assert.ok(pretty.output.indexOf('"a"') < pretty.output.indexOf('"b"'));
  assert.equal(formatJsonText('{"a": 1}', { minify: true }).output, '{"a":1}');
  assert.equal(formatJsonText('{bad json}').ok, false);

  // Text analyzer & transforms
  const stats = analyzeText('Hello world! Ops Workspace is fast.\nSecond line.');
  assert.equal(stats.words, 8);
  assert.equal(stats.lines, 2);
  assert.equal(transformText('hello world_test', 'camel'), 'helloWorldTest');
  assert.equal(transformText('Hello World', 'kebab'), 'hello-world');
  assert.equal(transformText('b\na\na\nc', 'dedupe-lines'), 'b\na\nc');

  // LCS Line Diff
  const diff = computeLineDiff('alpha\nbeta\ngamma', 'alpha\nbeta-edited\ngamma\ndelta');
  assert.equal(diff.added, 2);
  assert.equal(diff.removed, 1);
  assert.equal(diff.unchanged, 2);

  // Cryptographic password & passphrase
  const pw = generatePassword({ length: 20, upper: true, lower: true, numbers: true, symbols: true });
  assert.equal(pw.value.length, 20);
  assert.ok(pw.entropyBits > 100);
  const pp = generatePassphrase({ words: 4, separator: '-', capitalize: true, includeNumber: true });
  assert.equal(pp.value.split('-').length, 4);

  // Web Crypto SHA-256 known vector for "hello"
  const hashes = await computeHashes('hello');
  assert.equal(hashes['SHA-256'], '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');

  // UTF-8 Base64 round-trip & local JWT decode
  const utf8Sample = 'Ops Workspace ✓ नमस्ते';
  assert.equal(decodeBase64Utf8(encodeBase64Utf8(utf8Sample)), utf8Sample);
  const fakeHeader = encodeBase64Utf8(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const fakePayload = encodeBase64Utf8(JSON.stringify({ sub: 'ops-1', role: 'viewer', exp: 4102444800 })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const decodedJwt = decodeJwtLocal(`${fakeHeader}.${fakePayload}.sig123`);
  assert.equal(decodedJwt.ok, true);
  assert.equal(decodedJwt.payload.sub, 'ops-1');
  assert.match(decodedJwt.expiryStatus, /Active until/);

  // Color & WCAG Contrast (Midnight Navy #11152B on Warm Cream #F7F5F0 must pass AAA!)
  assert.deepEqual(parseHexColor('#7957FF'), { hex: '#7957FF', r: 121, g: 87, b: 255 });
  assert.ok(rgbToHsl(121, 87, 255).h >= 240);
  const wcag = computeWcagContrast('#11152B', '#F7F5F0');
  assert.ok(wcag && wcag.ratio > 14, `Expected high contrast ratio > 14, got ${wcag?.ratio}`);
  assert.equal(wcag.aaNormal, true);
  assert.equal(wcag.aaaNormal, true);

  // UUID v4 & Timestamp converter
  const uuid = generateUuidV4();
  assert.match(uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const ts = parseTimestampInput('1700000000');
  assert.equal(ts.ok, true);
  assert.equal(ts.seconds, 1700000000);
  assert.equal(ts.iso, '2023-11-14T22:13:20.000Z');
});

test('Registry Favorites API, 44-tool catalog search rankings, and new studio pages wiring', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    TOOL_CATEGORIES,
    TOOL_REGISTRY,
    searchTools,
    getFavoriteToolIds,
    getFavoriteTools,
    toggleFavoriteTool,
    clearFavoriteTools,
  } = await import('../tools/tool-registry.js');

  assert.equal(TOOL_CATEGORIES.length, 6);
  assert.ok(TOOL_REGISTRY.length >= 44, `Expected at least 44 tools, got ${TOOL_REGISTRY.length}`);

  // New search query rankings
  assert.equal(searchTools('compress image')[0]?.id, 'image-target-compress');
  assert.equal(searchTools('format json')[0]?.id, 'dev-json');
  assert.equal(searchTools('password generator')[0]?.id, 'dev-password');
  assert.equal(searchTools('text diff')[0]?.id, 'dev-text-diff');

  // Favorites storage persistence
  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  assert.deepEqual(getFavoriteToolIds(fakeStorage), []);
  assert.equal(toggleFavoriteTool('nonexistent-id', fakeStorage).favorited, false);
  assert.equal(toggleFavoriteTool('image-target-compress', fakeStorage).favorited, true);
  assert.equal(toggleFavoriteTool('dev-json', fakeStorage).favorited, true);
  assert.deepEqual(getFavoriteToolIds(fakeStorage), ['dev-json', 'image-target-compress']);
  assert.equal(getFavoriteTools(fakeStorage).length, 2);
  assert.equal(toggleFavoriteTool('dev-json', fakeStorage).favorited, false);
  assert.deepEqual(getFavoriteToolIds(fakeStorage), ['image-target-compress']);
  clearFavoriteTools(fakeStorage);
  assert.deepEqual(getFavoriteToolIds(fakeStorage), []);

  // Verify new studio pages & ow-ui.js wiring + ad-free compliance
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  for (const page of ['home.html', 'tools.html', 'image-studio.html', 'utility-tools.html']) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.match(html, /\/tools\/ow-ui\.js/, `${page} must load /tools/ow-ui.js`);
    assert.match(html, /<script\s+type="module"\s+src="\/theme\.js"><\/script>/i, `${page} must load /theme.js`);
  }
  for (const studio of ['image-studio.html', 'utility-tools.html']) {
    const html = fs.readFileSync(path.join(root, studio), 'utf8');
    assert.doesNotMatch(html, /adsbygoogle|adsense-config/i, `${studio} workspace must remain ad-free`);
    assert.match(html, /rel="canonical"/i, `${studio} must declare a canonical URL`);
  }
});

// ============================================================================
// PART 8 TESTS: BUSINESS/GST, PASSPORT/MEDIA, PIPELINES, SMART DROP, i18n, PWA & SEO
// ============================================================================
test('Business & GST Engine: Invoice totals, UPI URI, GST, Marketplace Profit, Volumetric Weight, Units & Vector PDFs', async () => {
  const {
    MARKETPLACE_PRESETS,
    calculateInvoiceTotals,
    buildInvoiceUpiUri,
    calculateGst,
    calculateMarketplaceMargin,
    calculateVolumetricWeight,
    convertUnitValue,
    generateInvoicePdfBytes,
    generateResumePdfBytes,
  } = await import('../tools/business-logic.js');

  assert.ok(MARKETPLACE_PRESETS.amazon && MARKETPLACE_PRESETS.flipkart && MARKETPLACE_PRESETS.meesho);

  // Intra-state GST invoice (CGST + SGST)
  const intra = calculateInvoiceTotals({
    items: [
      { description: 'Thermal Label Roll', hsn: '4821', qty: 2, rate: 500, gstRate: 18 },
      { description: 'Packing Tape', hsn: '3919', qty: 5, rate: 100, gstRate: 12 },
    ],
    taxMode: 'intra',
    discountAmt: 100,
    shippingAmt: 50,
  });
  assert.equal(intra.subtotal, 1500);
  assert.equal(intra.totalTax, 240);
  assert.equal(intra.cgst, 120);
  assert.equal(intra.sgst, 120);
  assert.equal(intra.igst, 0);
  assert.equal(intra.grandTotal, 1690);

  // Inter-state GST invoice (IGST)
  const inter = calculateInvoiceTotals({
    items: [{ description: 'Barcode Scanner', qty: 1, rate: 2000, gstRate: 18 }],
    taxMode: 'inter',
  });
  assert.equal(inter.igst, 360);
  assert.equal(inter.cgst, 0);
  assert.equal(inter.grandTotal, 2360);

  // UPI payment URI
  const upi = buildInvoiceUpiUri({ upiId: 'ops@upi', payeeName: 'Ops Logistics', amount: 1690, invoiceNumber: 'INV-101' });
  assert.match(upi, /^upi:\/\/pay\?/);
  assert.match(upi, /pa=ops%40upi/);
  assert.match(upi, /am=1690\.00/);
  assert.equal(buildInvoiceUpiUri({ upiId: 'invalid-vpa' }), '');

  // GST Calculator (exclusive & inclusive)
  const excl = calculateGst({ amount: 1000, gstRate: 18, mode: 'exclusive', taxType: 'intra' });
  assert.equal(excl.baseAmount, 1000);
  assert.equal(excl.gstAmount, 180);
  assert.equal(excl.cgst, 90);
  assert.equal(excl.totalAmount, 1180);
  const incl = calculateGst({ amount: 1180, gstRate: 18, mode: 'inclusive', taxType: 'inter' });
  assert.equal(incl.baseAmount, 1000);
  assert.equal(incl.igst, 180);

  // Marketplace Profit & Settlement
  const margin = calculateMarketplaceMargin({
    sellingPrice: 1000,
    costPrice: 400,
    ...MARKETPLACE_PRESETS.amazon,
    packagingFee: 20,
    productGstPct: 12,
  });
  assert.equal(margin.referralFee, 120);
  assert.equal(margin.marketplaceFees, 210);
  assert.ok(margin.bankSettlement > 700 && margin.bankSettlement < 800);
  assert.ok(margin.netProfit > 0);
  assert.ok(margin.roiPct > 0);

  // Volumetric Weight & 0.5 kg courier slab
  const vol = calculateVolumetricWeight({ lengthCm: 40, widthCm: 30, heightCm: 20, deadWeightKg: 2.0, divisor: 5000, boxes: 2 });
  assert.equal(vol.singleVolKg, 4.8);
  assert.equal(vol.totalVolKg, 9.6);
  assert.equal(vol.billingBasis, 'volumetric');
  assert.equal(vol.roundedSlabKg, 10);

  // Unit conversions
  assert.equal(convertUnitValue(100, 'length', 'cm', 'm'), 1);
  assert.equal(convertUnitValue(1, 'weight', 'kg', 'g'), 1000);
  assert.equal(convertUnitValue(1, 'data', 'MB', 'KB'), 1024);
  assert.equal(convertUnitValue(0, 'temperature', 'C', 'F'), 32);
  assert.equal(convertUnitValue(212, 'temperature', 'F', 'C'), 100);

  // Vector GST Invoice PDF & Resume PDF generation
  const invPdf = await generateInvoicePdfBytes(pdfLib, {
    docType: 'TAX INVOICE',
    invoiceNumber: 'INV-2026-01',
    invoiceDate: '2026-12-12',
    sellerName: 'Ops Logistics Pvt Ltd',
    sellerGstin: '27ABCDE1234F1Z5',
    buyerName: 'Apex Retail',
    items: [{ description: 'Thermal Labels ₹', hsn: '4821', qty: 2, rate: 500, gstRate: 18 }],
    taxMode: 'intra',
    notes: 'Thank you for your business.',
  });
  assert.ok(invPdf instanceof Uint8Array && invPdf.length > 1000);
  assert.equal(Buffer.from(invPdf.slice(0, 5)).toString('ascii'), '%PDF-');

  for (const template of ['executive', 'minimal']) {
    const resPdf = await generateResumePdfBytes(pdfLib, {
      template,
      fullName: 'Aarav Sharma',
      role: 'Operations Manager',
      email: 'aarav@example.com',
      phone: '+91 98765 43210',
      summary: 'Led warehouse & dispatch automation.',
      experience: [{ title: 'Ops Lead', company: 'SwiftShip', period: '2023-2026', highlights: 'Reduced TAT by 30%\nManaged 40 staff' }],
      education: [{ degree: 'MBA Operations', school: 'Mumbai University', year: '2022' }],
      skills: 'WMS, Inventory Control, Excel, GST Compliance',
    });
    assert.ok(resPdf instanceof Uint8Array && resPdf.length > 1000);
    assert.equal(Buffer.from(resPdf.slice(0, 5)).toString('ascii'), '%PDF-');
  }
});

test('Passport Photo & Media Engine: Presets, 300-DPI Print Sheet Grid, Border-Seeded Background Cleanup & WAV Encoder', async () => {
  const {
    PASSPORT_PRESETS,
    computeSheetGridLayout,
    replaceConnectedBackgroundRgba,
    encodeMonoWav,
  } = await import('../tools/passport-logic.js');

  assert.ok(PASSPORT_PRESETS.length >= 6);
  const grid4x6 = computeSheetGridLayout('4x6', 'in-passport', 300);
  assert.ok(grid4x6.count >= 6, `Expected >=6 India passport photos on 4x6 sheet, got ${grid4x6.count}`);
  assert.equal(grid4x6.cells.length, grid4x6.count);
  const gridA4 = computeSheetGridLayout('a4', 'in-passport', 300);
  assert.ok(gridA4.count >= 24, `Expected >=24 India passport photos on A4 sheet, got ${gridA4.count}`);

  // Border-seeded BFS background cleanup: 10x10 gray backdrop (200,200,200) with dark subject (30,30,30) in center 4x4
  const w = 10, h = 10;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const isCenter = x >= 3 && x <= 6 && y >= 3 && y <= 6;
      rgba[idx] = isCenter ? 30 : 200;
      rgba[idx + 1] = isCenter ? 30 : 200;
      rgba[idx + 2] = isCenter ? 30 : 200;
      rgba[idx + 3] = 255;
    }
  }
  const cleaned = replaceConnectedBackgroundRgba(rgba, w, h, { bgHex: '#2563EB', tolerance: 35, feather: 10 });
  // Corner pixel (0,0) replaced with Royal Blue (#2563EB = 37,99,235)
  assert.equal(cleaned[0], 37);
  assert.equal(cleaned[1], 99);
  assert.equal(cleaned[2], 235);
  // Center subject pixel (5,5) untouched
  const cIdx = (5 * w + 5) * 4;
  assert.equal(cleaned[cIdx], 30);
  assert.equal(cleaned[cIdx + 1], 30);
  assert.equal(cleaned[cIdx + 2], 30);

  // Mono 16-bit WAV encoding
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const wav = encodeMonoWav(samples, 44100);
  assert.equal(wav.length, 44 + samples.length * 2);
  assert.equal(Buffer.from(wav.slice(0, 4)).toString('ascii'), 'RIFF');
  assert.equal(Buffer.from(wav.slice(8, 12)).toString('ascii'), 'WAVE');
});

test('Multi-Step File Pipelines Engine: End-to-end mixed Image + PDF merge, page numbers, watermark, metadata scrub & password lock', async () => {
  const {
    PIPELINE_PRESETS,
    runFilePipeline,
    loadSavedPipelines,
    saveCustomPipeline,
  } = await import('../tools/pipeline-engine.js');

  assert.ok(PIPELINE_PRESETS.length >= 3);

  // Create a 1-page sample PDF and a valid 1x1 PNG buffer
  const sampleDoc = await pdfLib.PDFDocument.create();
  sampleDoc.addPage([595, 842]);
  sampleDoc.setAuthor('Leaky Author');
  const samplePdfBytes = await sampleDoc.save();

  const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const pngBytes = new Uint8Array(Buffer.from(pngBase64, 'base64'));

  const result = await runFilePipeline(
    pdfLib,
    [
      { name: 'proof.png', type: 'image', bytes: pngBytes, mimeType: 'image/png' },
      { name: 'invoice.pdf', type: 'pdf', bytes: samplePdfBytes },
    ],
    {
      compressImages: false,
      pageSize: 'A4',
      addPageNumbers: true,
      addWatermark: true,
      watermarkText: 'DISPATCHED',
      stripMetadata: true,
      protectPdf: true,
      password: 'ops-secret-123',
    }
  );

  assert.ok(result.bytes instanceof Uint8Array && result.bytes.length > 1000);
  assert.equal(Buffer.from(result.bytes.slice(0, 5)).toString('ascii'), '%PDF-');
  assert.ok(result.log.some((line) => /Merged successfully \(2 total pages\)/.test(line)));
  assert.ok(result.log.some((line) => /Encrypting final PDF/.test(line)));

  // Verify encrypted output unlocks cleanly with the configured password
  const unlocked = await unlockPdfWithPassword(pdfLib, result.bytes, 'ops-secret-123');
  const unlockedDoc = await pdfLib.PDFDocument.load(unlocked.bytes);
  assert.equal(unlockedDoc.getPageCount(), 2);

  // Custom pipeline preset storage
  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };
  saveCustomPipeline({ name: 'My Dispatch Flow', config: { addWatermark: true } }, fakeStorage);
  assert.equal(loadSavedPipelines(fakeStorage).length, 1);
  assert.equal(loadSavedPipelines(fakeStorage)[0].name, 'My Dispatch Flow');
});

test('Smart Dropzone, English/Hindi i18n, 52-Tool Catalog, PWA Manifest/Icons/SW & SEO Structured Data', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { detectRecommendedToolsForFile } = await import('../tools/smart-drop.js');
  const { getSavedLanguage, setLanguage, t } = await import('../tools/i18n.js');
  const { TOOL_REGISTRY, searchTools } = await import('../tools/tool-registry.js');

  // Smart Dropzone file detection
  assert.equal(detectRecommendedToolsForFile({ name: 'report.pdf', type: 'application/pdf' }).tools[0]?.id, 'pdf-edit-text');
  assert.equal(detectRecommendedToolsForFile({ name: 'selfie.jpg', type: 'image/jpeg' }).tools[0]?.id, 'image-target-compress');
  assert.equal(detectRecommendedToolsForFile({ name: 'config.json', type: 'application/json' }).tools[0]?.id, 'dev-json');
  assert.equal(detectRecommendedToolsForFile({ name: 'orders.csv', type: 'text/csv' }).tools[0]?.id, 'spreadsheet-editor');
  assert.equal(detectRecommendedToolsForFile({ name: 'voice.mp3', type: 'audio/mpeg' }).tools[0]?.id, 'audio-converter');
  assert.equal(detectRecommendedToolsForFile({ name: 'clip.mp4', type: 'video/mp4' }).tools[0]?.id, 'video-gif-converter');
  assert.equal(detectRecommendedToolsForFile({ name: 'bundle.zip', type: 'application/zip' }).tools[0]?.id, 'archive-ebook');

  // Hindi / English i18n engine
  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };
  assert.equal(getSavedLanguage(fakeStorage), 'en');
  assert.equal(setLanguage('hi', fakeStorage), 'hi');
  assert.equal(getSavedLanguage(fakeStorage), 'hi');
  assert.match(t('hero_title', 'hi'), /सही टूल चुनें/);
  assert.match(t('hero_title', 'en'), /Find the Right Tool/);

  // 52-tool registry & search accuracy for new studios
  assert.ok(TOOL_REGISTRY.length >= 52, `Expected >= 52 active tools, got ${TOOL_REGISTRY.length}`);
  assert.equal(searchTools('gst invoice')[0]?.id, 'gst-invoice');
  assert.equal(searchTools('passport photo')[0]?.id, 'passport-photo');
  assert.equal(searchTools('volumetric weight')[0]?.id, 'volumetric-weight');
  assert.equal(searchTools('file pipeline')[0]?.id, 'file-pipelines');

  // PWA Manifest, PNG Icons & Service Worker integrity
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.id, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.short_name && manifest.short_name.length <= 12, 'PWA short_name should be <= 12 chars');
  assert.ok(manifest.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));

  for (const iconFile of ['apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png']) {
    const buf = fs.readFileSync(path.join(root, iconFile));
    assert.deepEqual([...buf.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47], `${iconFile} must be a valid PNG`);
  }

  const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.match(swSrc, /firestore\.googleapis\.com/, 'sw.js must bypass Firebase/Firestore traffic');
  assert.match(swSrc, /\/recall\.html/, 'sw.js must bypass authenticated private routes');

  // Verify new studio pages, SEO JSON-LD, PWA links, and strict ad-free compliance
  for (const studio of ['business-tools.html', 'media-studio.html', 'pipelines.html', 'data-studio.html', 'shipping-studio.html']) {
    const html = fs.readFileSync(path.join(root, studio), 'utf8');
    assert.match(html, /\/tools\/ow-ui\.js/, `${studio} must load /tools/ow-ui.js`);
    assert.match(html, /<script\s+type="module"\s+src="\/theme\.js"><\/script>/i, `${studio} must load /theme.js`);
    assert.match(html, /rel="manifest"/i, `${studio} must link manifest.webmanifest`);
    assert.match(html, /rel="canonical"/i, `${studio} must declare a canonical URL`);
    assert.match(html, /application\/ld\+json/i, `${studio} must include Schema.org JSON-LD`);
    assert.doesNotMatch(html, /adsbygoogle|adsense-config/i, `${studio} must remain ad-free`);
  }
});

// ============================================================================
// PART 9 TESTS: SPREADSHEET & CHART STUDIO + E-COMMERCE SHIPPING LABEL CROPPER
// ============================================================================
test('Data Studio Engine: CSV/TSV/JSON parsing, profiling, deduplication, find/replace, pivot summary & vector PDF report', async () => {
  const {
    SAMPLE_DATASETS,
    parseCsvTsvText,
    parseJsonDataset,
    serializeToCsv,
    computeDatasetProfile,
    cleanDataset,
    filterAndSortRows,
    computePivotSummary,
    generateDataReportPdfBytes,
  } = await import('../tools/data-studio-engine.js');

  // Quoted CSV & semicolon parsing
  const csvParsed = parseCsvTsvText('Name,City,Amount\n"Aarav, Jr.",Mumbai,1200\nNeha,Delhi,800\n');
  assert.deepEqual(csvParsed.headers, ['Name', 'City', 'Amount']);
  assert.equal(csvParsed.rows.length, 2);
  assert.equal(csvParsed.rows[0][0], 'Aarav, Jr.');

  const jsonParsed = parseJsonDataset(JSON.stringify([{ sku: 'A1', qty: 5 }, { sku: 'B2', qty: 10 }]));
  assert.deepEqual(jsonParsed.headers, ['sku', 'qty']);
  assert.equal(jsonParsed.rows.length, 2);

  // Sample dataset profiling detects intentional duplicates
  const sample = SAMPLE_DATASETS['ecommerce-orders'];
  const profile = computeDatasetProfile(sample.headers, sample.rows);
  assert.equal(profile.rowCount, sample.rows.length);
  assert.equal(profile.duplicateCount, 2);

  // Smart cleaning removes duplicates, trims spaces, and runs find/replace
  const cleaned = cleanDataset(sample.headers, sample.rows, {
    trimWhitespace: true,
    removeEmptyRows: true,
    dedupeBy: 'all',
    findColumn: 'Status',
    findText: 'RTO',
    replaceText: 'Returned',
  });
  assert.equal(cleaned.stats.removedDuplicates, 2);
  assert.ok(cleaned.stats.trimmedCells >= 1);
  assert.equal(cleaned.stats.replacedCells, 1);
  assert.equal(cleaned.rows.length, sample.rows.length - 2);

  // Numeric sorting & filtering
  const sorted = filterAndSortRows(cleaned.headers, cleaned.rows, { query: 'Amazon', sortCol: 6, sortDir: 'desc' });
  assert.ok(sorted.length >= 3);
  assert.ok(Number(sorted[0].row[6]) >= Number(sorted[sorted.length - 1].row[6]));

  // Pivot Group-By summary
  const pivot = computePivotSummary(cleaned.headers, cleaned.rows, {
    groupCol: 'Channel',
    valueCol: 'Order Value (INR)',
    agg: 'sum',
  });
  assert.ok(pivot.rows.length >= 4);
  assert.ok(pivot.total > 0);
  assert.equal(pivot.chartLabels.length, pivot.chartValues.length);

  // CSV serialization round-trip & vector PDF report
  const outCsv = serializeToCsv(pivot.headers, pivot.rows);
  assert.match(outCsv, /Channel,Count/);

  const pdfBytes = await generateDataReportPdfBytes(pdfLib, {
    title: 'Orders Summary Report',
    headers: cleaned.headers,
    rows: cleaned.rows,
    summaryLines: ['Rows: 12'],
  });
  assert.ok(pdfBytes instanceof Uint8Array && pdfBytes.length > 1000);
  assert.equal(Buffer.from(pdfBytes.slice(0, 5)).toString('ascii'), '%PDF-');
});

test('Shipping Label Cropper Engine: Presets, PDF coordinate math, vector 4x6 & 4-up A4 cropping, Courier/SKU picklist & 60-tool catalog', async () => {
  const {
    MARKETPLACE_LABEL_PRESETS,
    computeCropBoxPt,
    extractLabelMetadataFromText,
    buildSkuPicklist,
    serializePicklistCsv,
    cropShippingLabelsPdf,
    generateSampleMarketplaceLabelsPdf,
  } = await import('../tools/shipping-label-engine.js');
  const { TOOL_REGISTRY, searchTools } = await import('../tools/tool-registry.js');

  assert.ok(MARKETPLACE_LABEL_PRESETS.meesho && MARKETPLACE_LABEL_PRESETS.flipkart && MARKETPLACE_LABEL_PRESETS.amazon);

  const box = computeCropBoxPt(600, 800, { topPct: 10, bottomPct: 50, leftPct: 5, rightPct: 5 });
  assert.equal(box.left, 30);
  assert.equal(box.right, 570);
  assert.equal(box.bottom, 400);
  assert.equal(box.top, 720);
  assert.equal(box.width, 540);
  assert.equal(box.height, 320);

  // Metadata extraction & SKU picklist aggregation
  const m1 = extractLabelMetadataFromText('DELHIVERY PREPAID Order ID: OD-101 SKU: KURTA-NVY-M Qty: 2', 0);
  const m2 = extractLabelMetadataFromText('Delhivery Order ID: OD-102 SKU: KURTA-NVY-M Qty: 1', 1);
  const m3 = extractLabelMetadataFromText('Ekart COD Order ID: OD-103 SKU: SHOE-WHT-09 Qty: 1', 2);
  assert.equal(m1.courier, 'Delhivery');
  assert.equal(m1.sku, 'KURTA-NVY-M');
  assert.equal(m1.qty, 2);

  const picklist = buildSkuPicklist([m1, m2, m3]);
  assert.equal(picklist.length, 2);
  assert.equal(picklist[0].sku, 'KURTA-NVY-M');
  assert.equal(picklist[0].totalQty, 3);
  assert.match(serializePicklistCsv(picklist), /"KURTA-NVY-M","Delhivery",2,3/);

  // End-to-end sample PDF -> Thermal 4x6 (4 pages) & 4-Up A4 (1 page) lossless vector cropping
  const samplePdf = await generateSampleMarketplaceLabelsPdf(pdfLib, 'meesho');
  assert.equal(Buffer.from(samplePdf.slice(0, 5)).toString('ascii'), '%PDF-');

  const thermal = await cropShippingLabelsPdf(pdfLib, [samplePdf], {
    ...MARKETPLACE_LABEL_PRESETS.meesho,
    layout: 'thermal-4x6',
    pageOrder: [3, 2, 1, 0],
  });
  assert.equal(thermal.inputPages, 4);
  assert.equal(thermal.outputPages, 4);
  const thermalDoc = await pdfLib.PDFDocument.load(thermal.bytes);
  const p0Size = thermalDoc.getPage(0).getSize();
  assert.equal(Math.round(p0Size.width), 288);
  assert.equal(Math.round(p0Size.height), 432);

  const fourUp = await cropShippingLabelsPdf(pdfLib, [samplePdf], {
    ...MARKETPLACE_LABEL_PRESETS.meesho,
    layout: 'a4-4up',
    showCutGuides: true,
  });
  assert.equal(fourUp.inputPages, 4);
  assert.equal(fourUp.outputPages, 1);

  // 60-tool catalog & search rankings
  assert.ok(TOOL_REGISTRY.length >= 60, `Expected >= 60 active tools, got ${TOOL_REGISTRY.length}`);
  assert.equal(searchTools('flipkart label crop')[0]?.id, 'shipping-label-cropper');
  assert.equal(searchTools('spreadsheet editor')[0]?.id, 'spreadsheet-editor');
  assert.equal(searchTools('chart maker')[0]?.id, 'chart-maker-png');
});

// ============================================================================
// PART 10 — PROJECT INFINITY ENGINES (FILE LAB, COMPARE, CREATIVE, DETECTIVE)
// ============================================================================
test('Universal File Lab & Forensic DNA Engine: Magic bytes, spoofing detection, hashes, duplicates, batch rename & ZIP bomb guard', async () => {
  const {
    sanitizeFilename,
    detectFileSignature,
    computeMd5Hex,
    computeFileHashes,
    verifyHashMatch,
    findDuplicateGroups,
    generateBatchRenamePlan,
    inspectZipArchiveSafe,
    buildForensicReport,
  } = await import('../tools/file-lab-engine.js');

  assert.equal(sanitizeFilename('../../evil<script>.pdf'), 'evil_script_.pdf');

  // Magic-byte PDF detection vs spoofed extension (.jpg containing %PDF-)
  const fakeJpgBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
  const sig = detectFileSignature(fakeJpgBytes, 'invoice.jpg', 'image/jpeg');
  assert.equal(sig.verifiedSignature, 'PDF Document');
  assert.equal(sig.extensionMismatch, true);

  // Authentic PNG magic bytes
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const pngSig = detectFileSignature(pngBytes, 'logo.png', 'image/png');
  assert.equal(pngSig.verifiedSignature, 'PNG Image');
  assert.equal(pngSig.extensionMismatch, false);

  // RFC 1321 MD5 known vector ("abc" -> 900150983cd24fb0d6963f7d28e17f72) & SHA-256/512
  const abcBytes = new TextEncoder().encode('abc');
  assert.equal(computeMd5Hex(abcBytes), '900150983cd24fb0d6963f7d28e17f72');
  const hashes = await computeFileHashes(abcBytes);
  assert.equal(hashes.sha256, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(hashes.sha512.length, 128);
  assert.equal(verifyHashMatch(hashes.sha256, hashes).matched, true);
  assert.equal(verifyHashMatch('deadbeef', hashes).matched, false);

  // Duplicate file grouping
  const groups = findDuplicateGroups([
    { name: 'a.txt', sha256: hashes.sha256, size: 3 },
    { name: 'b.txt', sha256: hashes.sha256, size: 3 },
    { name: 'c.txt', sha256: '0000', size: 1 },
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].files.length, 2);

  // Batch rename plan
  const plan = generateBatchRenamePlan([{ id: '1', name: 'photo 1.jpg' }, { id: '2', name: 'photo 2.jpg' }], {
    prefix: 'OPS',
    replaceFrom: ' ',
    replaceTo: '-',
    startIndex: 1,
    padWidth: 3,
  });
  assert.equal(plan[0].newName, 'OPS_photo-1_001.jpg');
  assert.equal(plan[1].newName, 'OPS_photo-2_002.jpg');

  // ZIP path traversal & safe inspection
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  zip.file('notes/readme.txt', 'hello ops');
  zip.file('../traversal.txt', 'blocked');
  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  const loadedZip = await JSZip.loadAsync(zipBytes);
  const inspected = inspectZipArchiveSafe(loadedZip);
  assert.ok(inspected.warnings.some((w) => /traversal/i.test(w)));
  assert.equal(inspected.entries.some((e) => e.name === 'notes/readme.txt'), true);

  const report = buildForensicReport({ name: 'invoice.jpg', size: 8, signature: sig, sha256: hashes.sha256, sha512: hashes.sha512, md5: hashes.md5 });
  assert.equal(report.verifiedFacts.sha256, hashes.sha256);
  assert.equal(report.verifiedFacts.fileName, 'invoice.jpg');
  assert.equal(report.inferredAttributes.fileExtension, 'jpg');
});

test('Reality Compare Studio Engine: Text LCS, JSON structural diff, CSV/Excel cell diff & RGBA pixel diff', async () => {
  const {
    diffTextLines,
    diffJsonStructures,
    diffSpreadsheetTables,
    diffImagePixels,
    buildComparisonReport,
  } = await import('../tools/compare-engine.js');

  const tDiff = diffTextLines('line1\nline2\nline3', 'line1\nline2-edited\nline3\nline4');
  assert.ok(tDiff.summary.added >= 2);
  assert.ok(tDiff.summary.removed >= 1);
  assert.ok(tDiff.summary.unchanged >= 2);

  const jDiffs = diffJsonStructures(
    { sku: 'A1', price: 100, meta: { stock: 5 } },
    { sku: 'A1', price: 120, meta: { stock: 5, tag: 'new' } }
  );
  assert.equal(jDiffs.filter((d) => d.type === 'modified').length, 1);
  assert.equal(jDiffs.filter((d) => d.type === 'added').length, 1);
  assert.equal(jDiffs.filter((d) => d.type === 'removed').length, 0);

  const sDiff = diffSpreadsheetTables(
    [['SKU', 'Qty'], ['A1', '10'], ['B2', '5']],
    [['SKU', 'Qty'], ['A1', '12'], ['B2', '5'], ['C3', '1']]
  );
  assert.ok(sDiff.summary.modifiedCells >= 1);
  assert.ok(sDiff.summary.addedRows >= 1);

  // RGBA pixel diff (2x2 image, 1 changed pixel -> 25%)
  const a = new Uint8ClampedArray([
    10, 10, 10, 255, 20, 20, 20, 255,
    30, 30, 30, 255, 40, 40, 40, 255,
  ]);
  const b = new Uint8ClampedArray([
    10, 10, 10, 255, 250, 20, 20, 255,
    30, 30, 30, 255, 40, 40, 40, 255,
  ]);
  const pDiff = diffImagePixels(a, b, 2, 2, { threshold: 16 });
  assert.equal(pDiff.changedPixels, 1);
  assert.equal(pDiff.diffPercent, 25);

  const rep = buildComparisonReport({ mode: 'json', leftName: 'a.json', rightName: 'b.json', summary: { total: jDiffs.length }, details: jDiffs });
  assert.equal(rep.mode, 'json');
  assert.ok(/deterministic/i.test(rep.comparisonBasis));
});

test('Creative Asset Factory & Smart Print Factory Engine: 9 templates, SVG export, mm-to-pt grid & multi-page PDF', async () => {
  const {
    CREATIVE_TEMPLATES,
    exportLayersToSvg,
    computePrintGridLayout,
    generateSequentialPrintRecords,
    generatePrintSheetPdfBytes,
  } = await import('../tools/creative-studio-engine.js');

  assert.ok(Object.keys(CREATIVE_TEMPLATES).length >= 9);
  const firstTpl = CREATIVE_TEMPLATES['business-card'];
  const svg = exportLayersToSvg({
    width: firstTpl.width,
    height: firstTpl.height,
    background: firstTpl.background,
    layers: firstTpl.layers,
  });
  assert.match(svg, /^<svg\s/);
  assert.match(svg, /<\/svg>$/);

  const grid = computePrintGridLayout({ pageSize: 'A4', labelWidthMm: 90, labelHeightMm: 50, marginMm: 10, gapXMm: 4, gapYMm: 4 });
  assert.equal(grid.cols, 2);
  assert.equal(grid.rows, 5);
  assert.equal(grid.perPage, 10);

  const records = generateSequentialPrintRecords({ prefix: 'AST-', start: 1, count: 12, pad: 4, title: 'Laptop' });
  assert.equal(records.length, 12);
  assert.equal(records[0].code, 'AST-0001');

  const sheetBytes = await generatePrintSheetPdfBytes(pdfLib, {
    layout: grid,
    records,
    showBorder: true,
    showCropMarks: true,
  });
  assert.equal(Buffer.from(sheetBytes.slice(0, 5)).toString('ascii'), '%PDF-');
  const loadedSheet = await pdfLib.PDFDocument.load(sheetBytes);
  assert.equal(loadedSheet.getPageCount(), 2);
});

test('Data Detective, Dev Utilities (Regex/XML/HTML/SVG), CSV->PDF Labels Workflow & 72-tool catalog', async () => {
  const {
    normalizeDateIso,
    normalizePhone,
    analyzeDataDetective,
    splitColumnData,
    mergeColumnsData,
    removeEmptyColumnsData,
    fillBlankValuesData,
  } = await import('../tools/data-studio-engine.js');
  const {
    testRegexPattern,
    formatXmlString,
    encodeHtmlEntities,
    decodeHtmlEntities,
    optimizeSvgMarkup,
  } = await import('../tools/utility-logic.js');
  const { runCsvToLabelsWorkflow } = await import('../tools/pipeline-engine.js');
  const { TOOL_REGISTRY, searchTools } = await import('../tools/tool-registry.js');

  assert.equal(normalizeDateIso('12/05/2026'), '2026-05-12');
  assert.equal(normalizePhone('+91 (98765) 43210'), '+91 98765 43210');

  const h = ['Name', 'Price', 'EmptyCol'];
  const r = [
    ['Alpha One', 100, ''],
    ['Beta Two', 105, ''],
    ['Gamma Three', 102, ''],
    ['Delta Four', 98, ''],
    ['', 9999, ''],
  ];
  const det = analyzeDataDetective(h, r);
  assert.ok(det.emptyColumns.includes('EmptyCol'));
  assert.ok(det.outliers.some((o) => o.column === 'Price'));

  const noEmpty = removeEmptyColumnsData(h, r);
  assert.deepEqual(noEmpty.headers, ['Name', 'Price']);
  assert.equal(noEmpty.removedColumns, 1);
  const filled = fillBlankValuesData(noEmpty.headers, noEmpty.rows, { columnName: 'Name', fillValue: 'Unknown' });
  assert.equal(filled.filled, 1);
  const split = splitColumnData(filled.headers, filled.rows, { columnName: 'Name', delimiter: ' ' });
  assert.equal(split.headers.length, 4);
  const merged = mergeColumnsData(split.headers, split.rows, { colA: split.headers[2], colB: split.headers[3], separator: '-', newName: 'Combined' });
  assert.ok(merged.headers.includes('Combined'));

  // Dev utilities
  const rx = testRegexPattern('([A-Z]{3}-\\d{3})', 'g', 'Order ABC-123 and XYZ-789');
  assert.equal(rx.ok, true);
  assert.equal(rx.count, 2);
  const xmlPretty = formatXmlString('<a><b>1</b></a>', { minify: false });
  assert.equal(xmlPretty.ok, true);
  assert.match(xmlPretty.output, /\n/);
  assert.equal(decodeHtmlEntities(encodeHtmlEntities('<div title="a&b">')), '<div title="a&b">');
  const svgOpt = optimizeSvgMarkup('<!-- note --><svg xmlns="http://www.w3.org/2000/svg"><metadata>x</metadata><rect width="10" height="10"/></svg>');
  assert.equal(svgOpt.ok, true);
  assert.ok(svgOpt.savedBytes > 0);

  // CSV -> Multi-Up PDF Labels workflow + AbortSignal
  const csvSample = 'SKU,Title,Bin\nSKU-1,Box,A1\nSKU-1,Box,A1\nSKU-2,Tape,B2';
  const wf = await runCsvToLabelsWorkflow(pdfLib, csvSample, { dedupe: true, cols: 2, rows: 5 });
  assert.equal(wf.labelCount, 2);
  assert.equal(wf.removedDuplicates, 1);
  assert.equal(Buffer.from(wf.bytes.slice(0, 5)).toString('ascii'), '%PDF-');

  const ac = new AbortController();
  ac.abort();
  await assert.rejects(() => runCsvToLabelsWorkflow(pdfLib, csvSample, { signal: ac.signal }), /cancel/i);

  // 72-tool catalog verification
  assert.ok(TOOL_REGISTRY.length >= 72, `Expected >= 72 active tools, got ${TOOL_REGISTRY.length}`);
  assert.equal(searchTools('file dna scan')[0]?.id, 'file-dna-scanner');
  assert.equal(searchTools('reality compare')[0]?.id, 'reality-compare');
  assert.equal(searchTools('design business card')[0]?.id, 'creative-asset-factory');
  assert.equal(searchTools('regex tester')[0]?.id, 'dev-regex');
});

// ============================================================================
// PART 11 — PROJECT INFINITY X ENGINES (PLATFORM, SQL, AUTOMATION, BUILDER, VAULT)
// ============================================================================
test('Universal Platform Engine: JobQueue progress/retry/cancel, upload & output validators, WebCrypto AES-256-GCM', async () => {
  const {
    JobQueue,
    detectPlatformCapabilities,
    validateUploadFile,
    verifyOutputBytes,
    encryptTextAesGcm,
    decryptTextAesGcm,
    sha256HexString,
  } = await import('../tools/platform-engine.js');

  const caps = detectPlatformCapabilities();
  assert.equal(typeof caps.webCrypto, 'boolean');

  // Upload & output verification
  assert.equal(validateUploadFile({ name: 'orders.csv', size: 2048 }, { maxSizeMb: 5, allowedExtensions: ['csv'] }).ok, true);
  assert.equal(validateUploadFile({ name: 'script.exe', size: 100 }, { allowedExtensions: ['csv'] }).ok, false);
  assert.equal(validateUploadFile({ name: 'huge.csv', size: 10 * 1024 * 1024 }, { maxSizeMb: 1 }).ok, false);
  assert.equal(verifyOutputBytes(new TextEncoder().encode('%PDF-1.7 test'), { expectedPrefix: '%PDF-' }).ok, true);
  assert.equal(verifyOutputBytes(new Uint8Array([1, 2, 3]), { expectedPrefix: '%PDF-' }).ok, false);

  // JobQueue retry recovery + progress reporting
  const queue = new JobQueue({ concurrency: 1 });
  let tries = 0;
  const retriedJob = queue.enqueue({
    name: 'Transient Retry Job',
    studio: 'Test',
    maxRetries: 2,
    run: async ({ setProgress }) => {
      tries++;
      setProgress(50);
      if (tries === 1) throw new Error('Transient hiccup');
      setProgress(100);
      return 'ok-recovered';
    },
  });
  const res = await retriedJob.promise;
  assert.equal(res, 'ok-recovered');
  assert.equal(tries, 2);

  // JobQueue cancellation
  const slowJob = queue.enqueue({
    name: 'Cancellable Job',
    studio: 'Test',
    run: async ({ signal }) => new Promise((resolve, reject) => {
      const t = setTimeout(() => resolve('done'), 5000);
      signal.addEventListener('abort', () => {
        clearTimeout(t);
        reject(new Error('Aborted'));
      });
    }),
  });
  assert.equal(queue.cancel(slowJob.id), true);
  await assert.rejects(() => slowJob.promise, /cancel|abort/i);

  // WebCrypto AES-256-GCM round-trip + wrong passphrase rejection + SHA-256
  const envelope = await encryptTextAesGcm('Confidential Ops SOP #42', 'strong-passphrase-2026');
  assert.equal(envelope.alg, 'AES-256-GCM/PBKDF2-SHA256');
  assert.equal(await decryptTextAesGcm(envelope, 'strong-passphrase-2026'), 'Confidential Ops SOP #42');
  await assert.rejects(() => decryptTextAesGcm(envelope, 'wrong-passphrase'), /passphrase|decrypt/i);
  assert.equal(await sha256HexString('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('Local SQL Database Engine & Data Fusion: SELECT/JOIN/WHERE/GROUP BY/DDL/DML, 4-mode Fusion & Statistical Quality', async () => {
  const {
    getSampleDatabaseTables,
    executeSqlQuery,
    fuseDatasets,
    computeTableStatistics,
  } = await import('../tools/database-engine.js');

  const tables = getSampleDatabaseTables();
  assert.ok(tables.orders && tables.inventory_skus);

  // INNER JOIN + ORDER BY + LIMIT
  const joined = executeSqlQuery(
    tables,
    `SELECT orders.order_id, orders.sku, inventory_skus.product_name, orders.amount
     FROM orders
     INNER JOIN inventory_skus ON orders.sku = inventory_skus.sku
     ORDER BY orders.amount DESC
     LIMIT 3`
  );
  assert.equal(joined.type, 'SELECT');
  assert.equal(joined.rows.length, 3);
  assert.ok(Number(joined.rows[0][3]) >= Number(joined.rows[2][3]));

  // GROUP BY with COUNT, SUM, AVG
  const grouped = executeSqlQuery(
    tables,
    `SELECT courier, COUNT(*) AS cnt, SUM(amount) AS rev, AVG(amount) AS avg_amt
     FROM orders
     GROUP BY courier
     ORDER BY rev DESC`
  );
  assert.ok(grouped.rows.length >= 2);
  assert.ok(Number(grouped.rows[0][2]) > 0);

  // DDL + DML lifecycle: CREATE TABLE -> INSERT -> SELECT WHERE -> DELETE -> DROP
  executeSqlQuery(tables, 'CREATE TABLE temp_notes (id, label, score)');
  executeSqlQuery(tables, "INSERT INTO temp_notes (id, label, score) VALUES (1, 'Alpha', 95)");
  executeSqlQuery(tables, "INSERT INTO temp_notes (id, label, score) VALUES (2, 'Beta', 40)");
  const high = executeSqlQuery(tables, 'SELECT label FROM temp_notes WHERE score > 50');
  assert.deepEqual(high.rows, [['Alpha']]);
  executeSqlQuery(tables, 'DELETE FROM temp_notes WHERE score < 50');
  assert.equal(tables.temp_notes.rows.length, 1);
  executeSqlQuery(tables, 'DROP TABLE temp_notes');
  assert.equal(tables.temp_notes, undefined);

  // Data Fusion (inner, left, full, union)
  const leftFus = fuseDatasets(tables.orders, tables.inventory_skus, { mode: 'left', leftKey: 'sku', rightKey: 'sku' });
  assert.equal(leftFus.totalRows, tables.orders.rows.length);
  assert.ok(leftFus.matchedCount >= 1);

  const unionFus = fuseDatasets(
    { name: 'a', columns: ['sku', 'qty'], rows: [['S1', 2]] },
    { name: 'b', columns: ['sku', 'qty'], rows: [['S2', 5]] },
    { mode: 'union' }
  );
  assert.equal(unionFus.totalRows, 2);

  // Statistical quality report
  const stats = computeTableStatistics(tables.orders.columns, tables.orders.rows);
  assert.equal(stats.rowCount, tables.orders.rows.length);
  const amtCol = stats.columns.find((c) => c.column === 'amount');
  assert.equal(amtCol.type, 'numeric');
  assert.ok(Number(amtCol.mean) > 0 && Number(amtCol.stdDev) >= 0);
});

test('Automation Engine, Digital Twin What-If Simulator & Process Mining Event Log Analyzer', async () => {
  const {
    SAMPLE_AUTOMATION_CSV,
    SAMPLE_EVENT_LOG_CSV,
    WORKFLOW_TEMPLATES,
    executeVisualWorkflow,
    runDigitalTwinSimulation,
    analyzeProcessMiningLog,
  } = await import('../tools/automation-engine.js');

  assert.ok(WORKFLOW_TEMPLATES.length >= 2);
  const wf = await executeVisualWorkflow({
    csvText: SAMPLE_AUTOMATION_CSV,
    nodes: WORKFLOW_TEMPLATES[0].nodes,
    pdfLib,
  });
  assert.ok(wf.headers.includes('DispatchTier'));
  assert.ok(wf.ruleStats.matched >= 1 && wf.ruleStats.unmatched >= 1);
  assert.equal(wf.qualityReport.passed, true);
  assert.ok(wf.pdfBytes instanceof Uint8Array && wf.pdfBytes.length > 500);
  assert.equal(Buffer.from(wf.pdfBytes.slice(0, 5)).toString('ascii'), '%PDF-');

  // Quality gate failure path
  await assert.rejects(() => executeVisualWorkflow({
    csvText: SAMPLE_AUTOMATION_CSV,
    nodes: [{ id: 'qg', type: 'quality_gate', config: { minRows: 999, maxMissingPct: 1 } }],
  }), /Quality Gate blocked/i);

  // Digital Twin deterministic capacity simulation
  const twin = runDigitalTwinSimulation({
    dailyOrders: 1600,
    shiftHours: 8,
    printers: 2,
    packStations: 2,
    scanGates: 2,
    avgPackSec: 60,
    avgScanSec: 12,
    errorRatePct: 5,
  });
  assert.ok(twin.systemThroughputPerHour > 0);
  assert.ok(twin.backlogAtCutoff > 0);
  assert.ok(twin.bottleneckUtilizationPct > 100);
  assert.equal(twin.bottleneckStage, 'Pick & Pack');

  // Process Mining event log analysis
  const mining = analyzeProcessMiningLog(SAMPLE_EVENT_LOG_CSV);
  assert.ok(mining.caseCount >= 3);
  assert.ok(mining.eventCount >= 10);
  assert.ok(mining.transitions.length >= 3);
  assert.ok(mining.reworkLoops >= 1, 'Expected sample event log to contain at least one rework loop');
});

test('App Builder Engine: Zero-eval Safe Formula Parser, Sandboxed Website Builder + A11y Audit & SSRF Webhook Guard', async () => {
  const {
    evaluateSafeFormula,
    NOCODE_APP_TEMPLATES,
    buildStaticWebsiteHtml,
    auditHtmlAccessibility,
    validateSafeWebhookUrl,
  } = await import('../tools/app-builder-engine.js');

  assert.ok(NOCODE_APP_TEMPLATES.length >= 3);

  // Pure recursive-descent formula evaluation
  assert.equal(evaluateSafeFormula('ROUND((price * qty) * 1.18, 2)', { price: 100, qty: 3 }), 354);
  assert.equal(evaluateSafeFormula('IF(total >= 1000, "VIP", "Standard")', { total: 1500 }), 'VIP');
  assert.equal(evaluateSafeFormula('IF(total >= 1000, "VIP", "Standard")', { total: 400 }), 'Standard');
  assert.equal(evaluateSafeFormula('CONCAT(UPPER("ops"), "-", MIN(12, 4, 9))'), 'OPS-4');
  assert.equal(evaluateSafeFormula('ABS(-25) + MAX(1, 7, 3)'), 32);

  // Malicious / unsupported syntax rejected cleanly
  assert.throws(() => evaluateSafeFormula('process.exit(1)'));
  assert.throws(() => evaluateSafeFormula('alert(1)'));

  // Website Builder HTML & 100% accessibility score
  const html = buildStaticWebsiteHtml({
    brand: 'Ops Dispatch Portal',
    accent: '#7957FF',
    darkHero: true,
    sections: [
      { type: 'hero', title: 'Track Local Dispatches', subtitle: 'Browser-local page generated cleanly.', ctaText: 'Open Tools' },
      { type: 'features', title: 'Highlights', items: [{ title: 'Fast', body: 'Zero server latency.' }] },
    ],
  });
  assert.match(html, /<!DOCTYPE html>/i);
  assert.match(html, /<main>/i);
  const a11y = auditHtmlAccessibility(html);
  assert.equal(a11y.scorePct, 100);

  // SSRF / Private IP Webhook URL Guard
  assert.equal(validateSafeWebhookUrl('https://hooks.example.com/dispatch').ok, true);
  assert.equal(validateSafeWebhookUrl('http://localhost:3000/admin').ok, false);
  assert.equal(validateSafeWebhookUrl('http://127.0.0.1:8080/internal').ok, false);
  assert.equal(validateSafeWebhookUrl('http://169.254.169.254/latest/meta-data/').ok, false);
  assert.equal(validateSafeWebhookUrl('http://10.0.0.5/secret').ok, false);
  assert.equal(validateSafeWebhookUrl('http://192.168.1.1/router').ok, false);
  assert.equal(validateSafeWebhookUrl('javascript:alert(1)').ok, false);
});

test('Knowledge Vault Engine (WikiLink Graph, Search, SHA-256 Audit Chain) & 90-Tool Infinity X Catalog', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    getSeedKnowledgeNotes,
    getSeedProjectTasks,
    buildDocumentRelationshipGraph,
    searchKnowledgeWorkspace,
    appendAuditEntry,
    verifyAuditChain,
  } = await import('../tools/knowledge-engine.js');
  const { TOOL_REGISTRY, searchTools } = await import('../tools/tool-registry.js');

  const notes = getSeedKnowledgeNotes();
  const tasks = getSeedProjectTasks();
  const graph = buildDocumentRelationshipGraph(notes);
  assert.equal(graph.nodes.length, notes.length);
  assert.ok(graph.edges.some((e) => e.kind === 'wikilink'), 'Expected [[WikiLink]] graph edges');

  const hit = searchKnowledgeWorkspace(notes, tasks, 'dispatch');
  assert.ok(hit.notes.length >= 1);

  // Hash-chained tamper-evident audit log
  let log = [];
  log = await appendAuditEntry(log, { actorRole: 'Admin', action: 'Note Created', target: 'SOP-1' });
  log = await appendAuditEntry(log, { actorRole: 'Reviewer', action: 'Task Approved', target: 'Task-2' });
  assert.equal((await verifyAuditChain(log)).valid, true);

  // Tampering breaks hash chain verification
  const tampered = log.map((e, i) => (i === 0 ? { ...e, action: 'Tampered Action' } : e));
  const check = await verifyAuditChain(tampered);
  assert.equal(check.valid, false);
  assert.equal(check.brokenIndex, 0);

  // 90-tool catalog & new Infinity X studios verification
  assert.ok(TOOL_REGISTRY.length >= 90, `Expected >= 90 active tools, got ${TOOL_REGISTRY.length}`);
  assert.equal(searchTools('workstation os')[0]?.id, 'workstation-os');
  assert.equal(searchTools('local sql database')[0]?.id, 'local-sql-database');
  assert.equal(searchTools('digital twin')[0]?.id, 'digital-twin-simulator');
  assert.equal(searchTools('knowledge vault')[0]?.id, 'knowledge-research-vault');

  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  for (const page of ['workstation.html', 'database-studio.html', 'automation-studio.html', 'app-builder.html', 'knowledge-vault.html']) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.match(html, /rel="manifest"/i, `${page} must include PWA manifest`);
    assert.doesNotMatch(html, /adsbygoogle|adsense-config/i, `${page} must stay ad-free`);
  }
});

test('Modern Utility Studio Design System Tokens, Dark Theme & Natural-Language Search Queries', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { searchTools, getToolFormatsLabel } = await import('../tools/tool-registry.js');

  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const publicCss = fs.readFileSync(path.join(root, 'assets/public.css'), 'utf8');
  const toolsCss = fs.readFileSync(path.join(root, 'assets/tools.css'), 'utf8');
  const homeHtml = fs.readFileSync(path.join(root, 'home.html'), 'utf8');
  const toolsHtml = fs.readFileSync(path.join(root, 'tools.html'), 'utf8');

  // Verify exact Modern Utility Studio palette tokens
  for (const hex of ['#151827', '#171B35', '#6258E8', '#8875FF', '#16B9D4', '#F6F7FB', '#FFFFFF', '#171A2B', '#687087', '#E6E8F0']) {
    assert.ok(publicCss.includes(hex), `public.css missing Modern Utility Studio token ${hex}`);
    assert.ok(toolsCss.includes(hex), `tools.css missing Modern Utility Studio token ${hex}`);
  }
  assert.ok(publicCss.includes('html[data-theme="dark"]'), 'public.css must define intentional dark theme');
  assert.ok(publicCss.includes('prefers-reduced-motion'), 'public.css must respect prefers-reduced-motion');

  // Verify natural-language example queries return the exact top tool
  assert.equal(searchTools('Reduce PDF size')[0]?.id, 'pdf-compress');
  assert.equal(searchTools('Remove Excel duplicates')[0]?.id, 'csv-data-cleaner');
  assert.equal(searchTools('Create barcode labels')[0]?.id, 'bulk-labels');
  assert.equal(searchTools('Convert image to PDF')[0]?.id, 'images-to-pdf');
  assert.ok(getToolFormatsLabel(searchTools('Reduce PDF size')[0]).includes('PDF'));

  // Verify upgraded Homepage & Directory controls
  assert.ok(homeHtml.includes('homeDomainTabs'), 'home.html must render progressive domain explorer tabs');
  assert.ok(homeHtml.includes('homeStudioToggleBtn'), 'home.html must include studios progressive disclosure toggle');
  assert.ok(homeHtml.includes('data-hero-hint="Reduce PDF size"'), 'home.html must include clickable hero search hints');
  assert.ok(toolsHtml.includes('dirSortSelect'), 'tools.html must include directory sort dropdown');
  assert.ok(toolsHtml.includes('mus-empty-illustration'), 'tools.html must include illustrated empty state');
});

test('Touch-Drag Engine, File Handoff, Screenshot Markup & Privacy Blur Engine, and Visual Touch Crop', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { reorderArray } = await import('../tools/touch-drag.js');
  const { matchesAcceptFilter, buildHandoffUrl } = await import('../tools/file-handoff.js');
  const {
    createMarkupState,
    createMarkupItem,
    commitMarkupSnapshot,
    undoMarkup,
    redoMarkup,
    hitTestMarkup,
    translateMarkupItem,
    applyPixelateMosaic,
  } = await import('../tools/markup-engine.js');
  const { computeCropRect } = await import('../tools/image-studio-engine.js');
  const { searchTools } = await import('../tools/tool-registry.js');

  // 1. Touch-drag array reorder helper
  assert.deepEqual(reorderArray(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(reorderArray(['a', 'b', 'c', 'd'], 3, 1), ['a', 'd', 'b', 'c']);
  assert.deepEqual(reorderArray(['a', 'b'], 1, 1), ['a', 'b']);
  assert.deepEqual(reorderArray(['a', 'b'], -1, 5), ['a', 'b']);

  // 2. File handoff URL & accept filter
  assert.equal(buildHandoffUrl('/image-studio.html?tool=compress'), '/image-studio.html?tool=compress&handoff=1');
  assert.equal(buildHandoffUrl('/markup-studio.html'), '/markup-studio.html?handoff=1');
  assert.equal(matchesAcceptFilter({ name: 'shot.png', type: 'image/png' }, 'image/*'), true);
  assert.equal(matchesAcceptFilter({ name: 'doc.pdf', type: 'application/pdf' }, 'image/*'), false);
  assert.equal(matchesAcceptFilter({ name: 'doc.pdf', type: 'application/pdf' }, '.pdf,application/pdf'), true);

  // 3. Screenshot Markup & Privacy Blur engine (state, undo/redo, hit-test, drag translate, pixelate mosaic)
  const st = createMarkupState();
  const arrow = createMarkupItem('arrow', { x1: 20, y1: 30, x2: 120, y2: 30, color: '#DC2626' });
  const step1 = createMarkupItem('step', { x: 200, y: 150, stepNum: 1, r: 18 });
  const blurBox = createMarkupItem('blur', { x: 10, y: 10, w: 60, h: 40, blurStrength: 8 });
  st.items.push(arrow, step1, blurBox);
  commitMarkupSnapshot(st);
  assert.equal(st.nextStepNum, 2);
  assert.equal(hitTestMarkup(st.items, 200, 150)?.id, step1.id);
  assert.equal(hitTestMarkup(st.items, 100, 30)?.id, arrow.id);
  assert.equal(hitTestMarkup(st.items, 40, 30)?.id, blurBox.id);

  translateMarkupItem(step1, 25, -10);
  assert.equal(step1.x, 225);
  assert.equal(step1.y, 140);

  // Undo & Redo
  assert.equal(undoMarkup(st), true);
  assert.equal(st.items.length, 0);
  assert.equal(redoMarkup(st), true);
  assert.equal(st.items.length, 3);

  // Pixelate mosaic averages a 4x4 high-contrast block cleanly
  const rgba = new Uint8ClampedArray(8 * 8 * 4);
  for (let i = 0; i < 8 * 8; i++) {
    const val = i % 2 === 0 ? 200 : 40;
    rgba[i * 4] = val;
    rgba[i * 4 + 1] = val;
    rgba[i * 4 + 2] = val;
    rgba[i * 4 + 3] = 255;
  }
  applyPixelateMosaic(rgba, 8, 8, { x: 0, y: 0, w: 4, h: 4 }, 4);
  assert.equal(rgba[0], 120, 'Top-left 4x4 block should average to 120');
  assert.equal(rgba[4], 120, 'Neighbor inside pixelated 4x4 block must match block average');

  // 4. Image Studio normalized custom visual touch crop
  const crop = computeCropRect(1000, 800, 'original', { x: 0.1, y: 0.25, w: 0.5, h: 0.5 });
  assert.deepEqual(crop, { sx: 100, sy: 200, sw: 500, sh: 400 });

  // 5. Registry discovery & Markup Studio page hygiene
  assert.equal(searchTools('blur screenshot')[0]?.id, 'markup-studio');
  assert.equal(searchTools('annotate image')[0]?.id, 'markup-studio');
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const markupHtml = fs.readFileSync(path.join(root, 'markup-studio.html'), 'utf8');
  assert.match(markupHtml, /rel="manifest"/i, 'markup-studio.html must include PWA manifest');
  assert.doesNotMatch(markupHtml, /adsbygoogle|adsense-config/i, 'markup-studio.html must stay ad-free');
});

test('Site-Wide Touch-Drag Physics, Kanban Board Drag, Snap Guides, Split-Curtain Compare & Viewport Drop Overlay', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    computeDragTilt,
    enableTouchBoard,
    announceDragStatus,
  } = await import('../tools/touch-drag.js');

  // 1. Velocity tilt physics (deadzone + clamped -4..+4 degrees)
  assert.equal(computeDragTilt(0), 0);
  assert.equal(computeDragTilt(0.2), 0);
  assert.equal(computeDragTilt(NaN), 0);
  assert.ok(computeDragTilt(10) > 0 && computeDragTilt(10) <= 4);
  assert.equal(computeDragTilt(200), 4);
  assert.equal(computeDragTilt(-200), -4);
  assert.equal(typeof enableTouchBoard, 'function');
  assert.equal(typeof announceDragStatus, 'function');

  // 2. Verify studio upgrades wired cleanly across all target pages
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const creativeHtml = fs.readFileSync(path.join(root, 'creative-studio.html'), 'utf8');
  assert.ok(creativeHtml.includes('enableTouchSortable'), 'creative-studio.html must wire layer touch-drag sorting');
  assert.ok(creativeHtml.includes('snapGuides'), 'creative-studio.html must implement magnetic center snap guides');
  assert.ok(creativeHtml.includes('touch-action: none'), 'creative-studio.html canvas must set touch-action: none');

  const vaultHtml = fs.readFileSync(path.join(root, 'knowledge-vault.html'), 'utf8');
  assert.ok(vaultHtml.includes('enableTouchBoard'), 'knowledge-vault.html must wire cross-column Kanban touch drag');
  assert.ok(vaultHtml.includes('dataset.stage'), 'knowledge-vault.html columns must expose stage dataset');
  assert.ok(vaultHtml.includes('dataset.taskId'), 'knowledge-vault.html cards must expose taskId dataset');

  const builderHtml = fs.readFileSync(path.join(root, 'app-builder.html'), 'utf8');
  assert.ok(builderHtml.includes('wbSectionList'), 'app-builder.html must render reorderable section list');
  assert.ok(builderHtml.includes('enableTouchSortable'), 'app-builder.html must wire touch-drag section reordering');

  const compareHtml = fs.readFileSync(path.join(root, 'compare-studio.html'), 'utf8');
  assert.ok(compareHtml.includes('rcSplitStage'), 'compare-studio.html must render Squoosh split-curtain stage');
  assert.ok(compareHtml.includes('clipPath'), 'compare-studio.html split curtain must use clipPath');

  const converterHtml = fs.readFileSync(path.join(root, 'file-converter.html'), 'utf8');
  assert.ok(converterHtml.includes('ow-scrub-ready'), 'file-converter.html must support direct-touch compare scrubbing');

  const pdfHtml = fs.readFileSync(path.join(root, 'pdf-tools.html'), 'utf8');
  assert.ok(pdfHtml.includes("enableTouchSortable($('img2pdfList')"), 'pdf-tools.html must wire Images-to-PDF touch-drag reorder');
  assert.ok(!pdfHtml.includes("$('img2pdfInput')"), 'pdf-tools.html must use img2pdfFileInput for incoming image handoff');

  const owUiJs = fs.readFileSync(path.join(root, 'tools/ow-ui.js'), 'utf8');
  assert.ok(owUiJs.includes('owViewportDropOverlay'), 'ow-ui.js must mount global viewport file-drop overlay');
  assert.ok(owUiJs.includes('initTactileTouchFeedback'), 'ow-ui.js must include subtle coarse-pointer touch haptic feedback');
});

test('Express Photo Studio Engine: BG Remover, Auto Enhance, Sharpen, Duotone, Interactive Layers & Studio Wiring', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    PHOTO_PRESETS,
    SOCIAL_CANVAS_PRESETS,
    BG_GRADIENT_PRESETS,
    TEXT_STYLE_TEMPLATES,
    STICKER_SHAPES,
    createDefaultEditState,
    createImageLayer,
    hitTestImageLayer,
    snapLayerPosition,
    removeBackgroundRgba,
    computeAutoEnhanceAdjustments,
    applySharpenRgba,
    applyDuotoneRgba,
  } = await import('../tools/image-studio-engine.js');

  assert.ok(PHOTO_PRESETS.length >= 14, `Expected >= 14 photo presets, got ${PHOTO_PRESETS.length}`);
  assert.ok(SOCIAL_CANVAS_PRESETS.length >= 8);
  assert.ok(BG_GRADIENT_PRESETS.length >= 8);
  assert.ok(TEXT_STYLE_TEMPLATES.length >= 8);
  assert.ok(STICKER_SHAPES.length >= 8);

  const def = createDefaultEditState();
  assert.equal(def.bgRemove.enabled, false);
  assert.equal(def.backdrop.type, 'none');
  assert.deepEqual(def.layers, []);

  // 1. Smart Background Remover (edge-flood protects dark center subject while removing uniform light border)
  const w = 12, h = 12;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const isSubject = x >= 4 && x <= 7 && y >= 4 && y <= 7;
      rgba[idx] = isSubject ? 35 : 240;
      rgba[idx + 1] = isSubject ? 40 : 242;
      rgba[idx + 2] = isSubject ? 90 : 248;
      rgba[idx + 3] = 255;
    }
  }
  const cut = removeBackgroundRgba(rgba, w, h, { mode: 'edge-flood', tolerance: 30, feather: 2 });
  assert.equal(cut.rgba[3], 0, 'Corner background pixel must become transparent');
  assert.equal(cut.rgba[(5 * w + 5) * 4 + 3], 255, 'Center subject pixel must remain opaque');
  assert.ok(cut.removedPercent > 50, `Expected >50% background removed, got ${cut.removedPercent}%`);

  // 2. Auto Enhance proposes positive exposure boost on a dark, low-contrast buffer
  const darkBuf = new Uint8ClampedArray(16 * 4);
  for (let i = 0; i < darkBuf.length; i += 4) {
    darkBuf[i] = 45; darkBuf[i + 1] = 48; darkBuf[i + 2] = 52; darkBuf[i + 3] = 255;
  }
  const auto = computeAutoEnhanceAdjustments(darkBuf);
  assert.ok(auto.exposure > 0, `Expected positive exposure boost for dark image, got ${auto.exposure}`);
  assert.ok(auto.contrast > 0, `Expected positive contrast boost for flat image, got ${auto.contrast}`);

  // 3. 3x3 Sharpen & Duotone grading
  const sharp = applySharpenRgba(rgba, w, h, 60);
  assert.equal(sharp.length, rgba.length);
  const duo = applyDuotoneRgba(rgba, '#171B35', '#16B9D4', 100);
  assert.ok(duo[2] > duo[0], 'Duotone cyan highlight should boost blue channel on bright pixels');

  // 4. Layer creation, hit-testing & magnetic center snapping
  const l1 = createImageLayer('text', { text: 'HELLO', x: 0.5, y: 0.5, fontSize: 60 });
  const l2 = createImageLayer('shape', { shapeType: 'starburst', x: 0.8, y: 0.2, w: 0.2, h: 0.2 });
  const hitText = hitTestImageLayer([l1, l2], 500, 500, 1000, 1000);
  assert.equal(hitText?.layer?.id, l1.id);
  const hitShape = hitTestImageLayer([l1, l2], 800, 200, 1000, 1000);
  assert.equal(hitShape?.layer?.id, l2.id);
  const snapped = snapLayerPosition(0.506, 0.495);
  assert.equal(snapped.x, 0.5);
  assert.equal(snapped.y, 0.5);
  assert.equal(snapped.snapX, 0.5);
  assert.equal(snapped.snapY, 0.5);

  // 5. Verify image-studio.html Express Studio UI wiring
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const html = fs.readFileSync(path.join(root, 'image-studio.html'), 'utf8');
  assert.ok(html.includes('id="expressRail"'), 'image-studio.html must include vertical Express tool rail');
  assert.ok(html.includes('id="qaRemoveBgBtn"'), 'image-studio.html must include 1-click Remove BG quick action');
  assert.ok(html.includes('id="expressLayerList"'), 'image-studio.html must include touch-sortable layer list');
  assert.ok(html.includes('enableTouchSortable($(\'expressLayerList\')'), 'image-studio.html must wire enableTouchSortable on layers');
  assert.ok(html.includes('id="runCompressBtn"'), 'image-studio.html must preserve Target-KB Compressor');
  assert.ok(html.includes('id="runBatchBtn"'), 'image-studio.html must preserve Batch Target Compressor');
  assert.ok(html.includes('.ex-rail-btn { width: auto; flex: 0 0 auto;'), 'image-studio.html must size mobile Express rail buttons cleanly');
});

test('Benchmarked Cross-Studio UX, Motion, Shortcuts HUD & Universal Shell Integration', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const owUi = await import('../tools/ow-ui.js');
  assert.equal(typeof owUi.openShortcutsModal, 'function', 'ow-ui.js must export openShortcutsModal');
  assert.equal(typeof owUi.closeShortcutsModal, 'function', 'ow-ui.js must export closeShortcutsModal');
  assert.equal(typeof owUi.initSmoothTabTransitions, 'function', 'ow-ui.js must export initSmoothTabTransitions');
  assert.equal(typeof owUi.copyTextWithFeedback, 'function', 'ow-ui.js must export copyTextWithFeedback');

  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const owSrc = fs.readFileSync(path.join(root, 'tools/ow-ui.js'), 'utf8');
  assert.ok(owSrc.includes('.suite-topbar-action'), 'ow-ui.js must mount Studios/Cmd+K buttons into .suite-topbar-action');
  assert.ok(owSrc.includes('/image-studio.html?tool=editor'), 'ow-ui.js drawer must link directly to Express Photo Studio');

  // Core flagship studios now load universal ow-ui.js with zero ad scripts
  for (const page of ['pdf-tools.html', 'qr-tools.html', 'file-converter.html']) {
    const src = fs.readFileSync(path.join(root, page), 'utf8');
    assert.ok(src.includes('/tools/ow-ui.js'), `${page} must load /tools/ow-ui.js`);
    assert.ok(!src.includes('adsbygoogle'), `${page} must remain 100% ad-free`);
  }

  // Self-contained ow-ui overlay styles exist in tools.css for PDF/QR/Converter studios
  const toolsCss = fs.readFileSync(path.join(root, 'assets/tools.css'), 'utf8');
  assert.ok(toolsCss.includes('.ow-cmdk-modal') && toolsCss.includes('.ow-kbd-modal') && toolsCss.includes('.ow-pane-enter'), 'tools.css must style ow-ui.js overlays and smooth pane transitions');

  // Utility Studio upgrades: sample loaders, password strength bar, JSON download, live SVG preview
  const utHtml = fs.readFileSync(path.join(root, 'utility-tools.html'), 'utf8');
  assert.ok(utHtml.includes('id="jsonSampleBtn"') && utHtml.includes('id="jsonDownloadBtn"'), 'utility-tools.html must have JSON sample & download');
  assert.ok(utHtml.includes('id="passStrengthBar"'), 'utility-tools.html must include 4-segment password strength bar');
  assert.ok(utHtml.includes('id="svgPreviewImg"'), 'utility-tools.html must include sandboxed live SVG preview');
  assert.ok(utHtml.includes('id="diffSwapBtn"') && utHtml.includes('id="encSampleJwtBtn"'), 'utility-tools.html must include diff swap and sample JWT loader');

  // QR Studio 1-click quick templates
  const qrHtml = fs.readFileSync(path.join(root, 'qr-tools.html'), 'utf8');
  assert.ok(qrHtml.includes('id="qrQuickTemplates"') && qrHtml.includes('data-qr-tpl="upi"'), 'qr-tools.html must include 1-click QR sample templates');

  // Database Studio Ctrl+Enter SQL shortcut & Automation visual flow connector
  const dbHtml = fs.readFileSync(path.join(root, 'database-studio.html'), 'utf8');
  assert.ok(dbHtml.includes("e.key === 'Enter'") && dbHtml.includes('Ctrl+↵'), 'database-studio.html must support Ctrl+Enter SQL execution');
  const auHtml = fs.readFileSync(path.join(root, 'automation-studio.html'), 'utf8');
  assert.ok(auHtml.includes('.au-flow-list::before'), 'automation-studio.html must render connected vertical pipeline lines');
});

test('PDF24-Parity Browser-Local PDF Engines (Overlay, Interleave, Cut 2-Up, Even/Odd Split, Page Sizes, Color Modes & Workflows)', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    PAGE_SIZE_PRESETS,
    splitPdfBuffer,
    resizePdfPages,
    interleavePdfBuffers,
    overlayPdfBuffers,
    cutPdfPagesInHalf,
    transformRgbaColorMode,
    WORKFLOW_STEP_CATALOG,
    executeWorkflowOnPdf,
  } = await import('../tools/pdf-logic.js');

  // Helper to create an N-page test PDF with distinct page text
  const makeTestPdf = async (pages, size = [595.28, 841.89]) => {
    const doc = await pdfLib.PDFDocument.create();
    const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
    for (const label of pages) {
      const p = doc.addPage(size);
      if (label) p.drawText(label, { x: 40, y: size[1] - 60, size: 16, font });
    }
    return await doc.save();
  };

  // 1. Expanded PAGE_SIZE_PRESETS & custom mm/landscape resizePdfPages
  for (const key of ['A3', 'A4', 'A5', 'A6', 'B5', 'Letter', 'Legal', 'Tabloid']) {
    assert.ok(Array.isArray(PAGE_SIZE_PRESETS[key]) && PAGE_SIZE_PRESETS[key].length === 2, `Missing preset ${key}`);
  }
  const sample2 = await makeTestPdf(['Page One', 'Page Two']);
  const resizedA5Land = await resizePdfPages(pdfLib, sample2, 'A5', { orientation: 'landscape', margin: 18 });
  const a5Doc = await pdfLib.PDFDocument.load(resizedA5Land.bytes);
  const a5Size = a5Doc.getPage(0).getSize();
  assert.ok(a5Size.width > a5Size.height && Math.abs(a5Size.width - 595.28) < 2, 'A5 landscape width should match 595.28pt');

  const resizedCustom = await resizePdfPages(pdfLib, sample2, 'custom', { customWidthPt: 400, customHeightPt: 300, margin: 10 });
  const customDoc = await pdfLib.PDFDocument.load(resizedCustom.bytes);
  const cSize = customDoc.getPage(0).getSize();
  assert.equal(Math.round(cSize.width), 400);
  assert.equal(Math.round(cSize.height), 300);

  // 2. Split Even & Odd + Split in Half (Bisect)
  const sample5 = await makeTestPdf(['P1', 'P2', 'P3', 'P4', 'P5']);
  const evenOdd = await splitPdfBuffer(pdfLib, sample5, 'evenOdd', '');
  assert.equal(evenOdd.length, 2);
  assert.equal(evenOdd[0].label, 'odd_pages');
  assert.equal(evenOdd[0].pageCount, 3);
  assert.equal(evenOdd[1].label, 'even_pages');
  assert.equal(evenOdd[1].pageCount, 2);

  const halves = await splitPdfBuffer(pdfLib, sample5, 'halve', '');
  assert.equal(halves.length, 2);
  assert.equal(halves[0].pageCount, 3);
  assert.equal(halves[1].pageCount, 2);

  // 3. Alternate & Mix (Interleave) with reverseSecond
  const oddPdf = await makeTestPdf(['Front 1', 'Front 3']);
  const evenPdf = await makeTestPdf(['Back 4', 'Back 2']);
  const mixed = await interleavePdfBuffers(pdfLib, oddPdf, evenPdf, { reverseSecond: true });
  assert.equal(mixed.pageCount, 4);
  assert.equal(mixed.primaryPages, 2);
  assert.equal(mixed.secondaryPages, 2);

  // 4. Vector Overlay / Letterhead PDF
  const letterhead = await makeTestPdf(['COMPANY LETTERHEAD']);
  const overlaid = await overlayPdfBuffers(pdfLib, sample2, letterhead, { position: 'underlay', repeatMode: 'repeat', opacity: 0.85 });
  assert.equal(overlaid.pageCount, 2);
  assert.equal(overlaid.position, 'underlay');
  const ovDoc = await pdfLib.PDFDocument.load(overlaid.bytes);
  assert.equal(ovDoc.getPageCount(), 2);

  // 5. Cut 2-Up / Double-Page Spreads in Half (Vertical & Horizontal)
  const spreadPdf = await makeTestPdf(['Spread 1', 'Spread 2'], [1000, 600]);
  const cutV = await cutPdfPagesInHalf(pdfLib, spreadPdf, { direction: 'vertical', order: 'ltr' });
  assert.equal(cutV.sourcePages, 2);
  assert.equal(cutV.pageCount, 4);
  const cutVDoc = await pdfLib.PDFDocument.load(cutV.bytes);
  assert.equal(Math.round(cutVDoc.getPage(0).getSize().width), 500);
  assert.equal(Math.round(cutVDoc.getPage(0).getSize().height), 600);

  const cutH = await cutPdfPagesInHalf(pdfLib, spreadPdf, { direction: 'horizontal', order: 'rtl' });
  assert.equal(cutH.pageCount, 4);
  const cutHDoc = await pdfLib.PDFDocument.load(cutH.bytes);
  assert.equal(Math.round(cutHDoc.getPage(0).getSize().height), 300);

  // 6. Color Mode Pixel Engine (Grayscale, B&W, Invert, Sepia)
  const pxGray = new Uint8ClampedArray([255, 0, 0, 255]);
  transformRgbaColorMode(pxGray, { mode: 'grayscale' });
  assert.equal(pxGray[0], pxGray[1]);
  assert.equal(pxGray[1], pxGray[2]);
  assert.ok(pxGray[0] > 60 && pxGray[0] < 90, 'Pure red luminance should be ~76');

  const pxBw = new Uint8ClampedArray([20, 20, 20, 255, 220, 220, 220, 255]);
  transformRgbaColorMode(pxBw, { mode: 'bw', threshold: 172 });
  assert.deepEqual(Array.from(pxBw), [0, 0, 0, 255, 255, 255, 255, 255]);

  const pxInv = new Uint8ClampedArray([255, 240, 10, 255]);
  transformRgbaColorMode(pxInv, { mode: 'invert' });
  assert.deepEqual(Array.from(pxInv), [0, 15, 245, 255]);

  const pxSep = new Uint8ClampedArray([120, 120, 120, 255]);
  transformRgbaColorMode(pxSep, { mode: 'sepia' });
  assert.ok(pxSep[0] > pxSep[1] && pxSep[1] > pxSep[2], 'Sepia should shift warm R > G > B');

  // 7. Workflow steps: flatten_pdf and remove_blank
  assert.ok(WORKFLOW_STEP_CATALOG.some((s) => s.type === 'flatten_pdf'));
  assert.ok(WORKFLOW_STEP_CATALOG.some((s) => s.type === 'remove_blank'));
  const withBlank = await makeTestPdf(['Real Content', '', 'More Content']);
  const wfRes = await executeWorkflowOnPdf(pdfLib, withBlank, [
    { type: 'remove_blank', config: {} },
    { type: 'flatten_pdf', config: {} },
  ]);
  assert.equal(wfRes.pageCount, 2, 'Workflow remove_blank should remove empty page 2');

  // 8. Verify pdf-tools.html & tool-registry.js expose all PDF24-parity panels & icons
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const pdfHtml = fs.readFileSync(path.join(root, 'pdf-tools.html'), 'utf8');
  assert.ok(pdfHtml.includes('id="panel-pdf24pro"'), 'pdf-tools.html must include panel-pdf24pro');
  assert.ok(pdfHtml.includes('PDF_CAT_ICONS') && pdfHtml.includes('pdf-catalog-icon'), 'pdf-tools.html must render SVG icons on catalog cards');
  assert.ok(pdfHtml.includes('value="evenOdd"') && pdfHtml.includes('value="halve"'), 'pdf-tools.html split dropdown must include evenOdd & halve');
  const regSrc = fs.readFileSync(path.join(root, 'tools/tool-registry.js'), 'utf8');
  assert.ok(regSrc.includes('pdf-overlay-letterhead') && regSrc.includes('pdf-grayscale-bw') && regSrc.includes('pdf-flatten'), 'tool-registry.js must register new PDF24-parity tools');
});

test('JavaScript Studio Engine: lexer, syntax validator, beautifier, minifier, outline explorer & sandbox UI wiring', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    tokenizeJavaScript,
    validateJavaScriptSyntax,
    formatJavaScript,
    minifyJavaScript,
    inspectJavaScriptStructure,
  } = await import('../tools/utility-logic.js');

  // 1. Lexer accurately preserves strings, template literals with nested expressions, regex literals & comments
  const tricky = [
    '// keep comment',
    'const rx = /abc\\/def/gi;',
    'const ratio = 10 / 2;',
    'const msg = `total=${JSON.stringify({ ok: true })} /* not comment */`;',
    'const fn = (a, b = -1) => a + b;',
  ].join('\n');
  const lex = tokenizeJavaScript(tricky);
  assert.equal(lex.error, null);
  assert.ok(lex.tokens.some((t) => t.type === 'regex' && t.value === '/abc\\/def/gi'));
  assert.ok(lex.tokens.some((t) => t.type === 'templateHead'));

  // 2. Validator passes clean JS + ESM and catches bracket mismatches & unterminated strings with line/col
  assert.equal(validateJavaScriptSyntax(tricky).ok, true);
  assert.equal(validateJavaScriptSyntax('export async function load(x) { return await Promise.resolve(x + 1); }').ok, true);
  const badBrace = validateJavaScriptSyntax('function broken() {\n  return [1, 2;\n}');
  assert.equal(badBrace.ok, false);
  assert.ok(badBrace.line >= 1);
  const badString = validateJavaScriptSyntax('const s = "unterminated');
  assert.equal(badString.ok, false);
  assert.equal(badString.line, 1);

  // 3. Beautifier / Formatter expands compressed code cleanly without corrupting regexes, templates, or +/- spacing
  const compact = 'function calcTax(amt,qty){if(amt<=0){return -1;}const sum=amt+qty;const rx=/[a-z]+/i;return{sum,ok:rx.test("hi")};}';
  const formatted = formatJavaScript(compact, { indentSize: 2 });
  assert.equal(formatted.ok, true);
  assert.match(formatted.output, /function calcTax\(amt, qty\) \{/);
  assert.match(formatted.output, /if \(amt <= 0\) \{/);
  assert.match(formatted.output, /return -1;/);
  assert.match(formatted.output, /const sum = amt \+ qty;/);
  assert.match(formatted.output, /\/\[a-z\]\+\/i/);

  // 4. Minifier strips comments & extra whitespace safely while preserving ASI boundaries and reporting byte savings
  const verbose = `
    // header comment
    const alpha = 10
    const beta = 20
    /* block comment */
    function combine(x, y) {
      return x + y;
    }
    const total = combine(alpha, beta);
  `;
  const minified = minifyJavaScript(verbose);
  assert.equal(minified.ok, true);
  assert.ok(minified.afterBytes < minified.beforeBytes);
  assert.ok(minified.savedPercent > 20);
  assert.doesNotMatch(minified.output, /header comment|block comment/);
  assert.equal(validateJavaScriptSyntax(minified.output).ok, true, 'Minified JS must remain syntactically valid');

  // 5. Structure Outline Extractor detects imports, classes, functions, arrows, and top-level bindings
  const structured = `
    import { helper } from './helper.js';
    class ManifestEngine extends BaseEngine {
      run() { return 1; }
    }
    export async function processBatch(items) {
      return items.length;
    }
    const formatRow = async (r) => r;
    const MAX_ROWS = 500;
  `;
  const outline = inspectJavaScriptStructure(structured);
  assert.equal(outline.ok, true);
  assert.ok(outline.items.some((i) => i.kind === 'import' && i.name === './helper.js'));
  assert.ok(outline.items.some((i) => i.kind === 'class' && i.name === 'ManifestEngine'));
  assert.ok(outline.items.some((i) => i.kind === 'async function' && i.name === 'processBatch()'));
  assert.ok(outline.items.some((i) => i.kind === 'async arrow' && i.name === 'formatRow()'));
  assert.ok(outline.items.some((i) => i.kind === 'variable' && i.name === 'MAX_ROWS'));

  // 6. Verify utility-tools.html & tool-registry.js wire JS Viewer & Worker Sandbox safely
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const utilHtml = fs.readFileSync(path.join(root, 'utility-tools.html'), 'utf8');
  assert.ok(utilHtml.includes('data-tool="js"') && utilHtml.includes('data-pane="js"'), 'utility-tools.html must expose JS tab and pane');
  assert.ok(utilHtml.includes('new Worker(') && utilHtml.includes('activeJsWorker.terminate()'), 'JS sandbox must execute inside terminable Web Worker');
  assert.ok(utilHtml.includes('self.importScripts') && utilHtml.includes('self.fetch'), 'JS sandbox Worker must guard against network calls');

  const { searchTools } = await import('../tools/tool-registry.js');
  assert.equal(searchTools('javascript viewer')[0]?.id, 'dev-js-viewer');
  assert.equal(searchTools('js beautifier')[0]?.id, 'dev-js-viewer');
});

test('Notepad++ Online Studio: multi-language highlighter, regex find/replace, line comments, outline, markdown sanitizer, AES-GCM locker & wiring', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    NOTEPAD_LANGUAGES,
    detectLanguageFromFilename,
    detectLanguageFromContent,
    highlightCodeToHtml,
    findMatchesInText,
    replaceInText,
    toggleLineComments,
    extractFoldableBlocks,
    applyTextLineTransform,
    sanitizePreviewMarkdownHtml,
    encryptLockerPayload,
    decryptLockerPayload,
  } = await import('../tools/notepad-engine.js');

  assert.ok(NOTEPAD_LANGUAGES.length >= 20);
  assert.equal(detectLanguageFromFilename('script.ts'), 'typescript');
  assert.equal(detectLanguageFromFilename('schema.sql'), 'sql');
  assert.equal(detectLanguageFromFilename('notes.md'), 'markdown');
  assert.equal(detectLanguageFromFilename('unknown.xyz'), 'plaintext');

  assert.equal(detectLanguageFromContent('<!doctype html><html><body>Hi</body></html>'), 'html');
  assert.equal(detectLanguageFromContent('{"ok": true, "count": 3}'), 'json');
  assert.equal(detectLanguageFromContent('SELECT id, sku FROM orders WHERE qty > 1;'), 'sql');
  assert.equal(detectLanguageFromContent('def greet(name):\n    return name'), 'python');

  // HTML-safe syntax highlighting across languages
  const jsHtml = highlightCodeToHtml('const x = "<script>alert(1)</script>"; // note\nconst n = 42;', 'javascript');
  assert.ok(!jsHtml.includes('<script>alert(1)'), 'Raw HTML tags inside strings must be escaped');
  assert.ok(jsHtml.includes('np-tok-kw') && jsHtml.includes('np-tok-str') && jsHtml.includes('np-tok-cmt') && jsHtml.includes('np-tok-num'));

  const jsonHtml = highlightCodeToHtml('{"key": "val", "flag": true, "n": 9}', 'json');
  assert.ok(jsonHtml.includes('np-tok-key') && jsonHtml.includes('np-tok-str') && jsonHtml.includes('np-tok-kw') && jsonHtml.includes('np-tok-num'));

  const pyHtml = highlightCodeToHtml('# hello\ndef f(x):\n    return True', 'python');
  assert.ok(pyHtml.includes('np-tok-cmt') && pyHtml.includes('np-tok-kw'));

  const htmlTok = highlightCodeToHtml('<!-- tip --><div class="box">Hi</div>', 'html');
  assert.ok(htmlTok.includes('np-tok-cmt') && htmlTok.includes('np-tok-tag') && htmlTok.includes('np-tok-key') && htmlTok.includes('np-tok-str'));

  // Regex, Whole Word, and Zero-Length Match Guard in Find & Replace
  const found = findMatchesInText('cat scatter CAT Cat', 'cat', { caseSensitive: false, wholeWord: true });
  assert.equal(found.ok, true);
  assert.equal(found.count, 3);
  const zeroLen = findMatchesInText('ab', '^', { useRegex: true });
  assert.equal(zeroLen.ok, true);
  assert.equal(zeroLen.count, 1);
  const badRegex = findMatchesInText('abc', '[unclosed', { useRegex: true });
  assert.equal(badRegex.ok, false);

  const rep = replaceInText('foo_1 foo_2', 'foo_(\\d+)', 'bar_$1', { useRegex: true, replaceAll: true });
  assert.equal(rep.ok, true);
  assert.equal(rep.replaceCount, 2);
  assert.equal(rep.output, 'bar_1 bar_2');

  // Line comments toggle & Python/brace foldable blocks
  const commented = toggleLineComments('const a = 1;\nconst b = 2;', 0, 20, 'javascript');
  assert.equal(commented, '// const a = 1;\n// const b = 2;');
  assert.equal(toggleLineComments(commented, 0, commented.length, 'javascript'), 'const a = 1;\nconst b = 2;');

  const blocks = extractFoldableBlocks('function outer() {\n  if (true) {\n    return 1;\n  }\n}', 'javascript');
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].startLine, 1);
  assert.equal(blocks[0].endLine, 5);

  // Line transforms + Markdown XSS sanitization
  assert.equal(applyTextLineTransform('b\na\nb', 'dedupe'), 'b\na');
  assert.equal(applyTextLineTransform('b\na', 'sort-asc'), 'a\nb');
  const sanitized = sanitizePreviewMarkdownHtml('<p>Safe</p><script>evil()</script><a href="javascript:alert(1)" onclick="steal()">Link</a>');
  assert.ok(sanitized.includes('<p>Safe</p>'));
  assert.ok(!sanitized.includes('<script>') && !sanitized.includes('onclick') && !sanitized.includes('javascript:'));

  // PBKDF2 + AES-256-GCM Private Locker round-trip & wrong-PIN check
  const sealed = await encryptLockerPayload('2026-pin', JSON.stringify([{ title: 'secret.txt', content: 'vault-data' }]));
  const opened = await decryptLockerPayload('2026-pin', sealed);
  assert.match(opened, /vault-data/);
  await assert.rejects(() => decryptLockerPayload('wrong-pin', sealed), /PIN|locker/i);

  // Verify studio wiring in build.js, sw.js, tool-registry.js, ow-ui.js, and notepad-studio.html
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const notepadHtml = fs.readFileSync(path.join(root, 'notepad-studio.html'), 'utf8');
  assert.ok(notepadHtml.includes('id="npTextarea"') && notepadHtml.includes('id="npHighlightCode"'));
  assert.ok(notepadHtml.includes('sandbox="allow-scripts"') && notepadHtml.includes('npLockerModal'));
  assert.ok(fs.readFileSync(path.join(root, 'build.js'), 'utf8').includes("'notepad-studio.html'"));
  assert.ok(fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("'/notepad-studio.html'"));
  assert.ok(fs.readFileSync(path.join(root, 'tools/ow-ui.js'), 'utf8').includes("'/notepad-studio.html'"));

  const { searchTools } = await import('../tools/tool-registry.js');
  assert.equal(searchTools('notepad++')[0]?.id, 'notepad-plus-editor');
});

test('Bulk PDF Fixer Engine: Header/Deep detection, Extension Recovery, Fake-PDF exclusion, 1200-file Queue, STORE ZIP & Wiring', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { default: JSZip } = await import('jszip');
  const {
    FIXER_STATUS,
    HEAD_SLICE_BYTES,
    TAIL_SLICE_BYTES,
    inspectPdfSlices,
    verifyPdfDeepWithPdfLib,
    sanitizePdfFilename,
    sanitizeZipPath,
    recomputeBatchOutputNames,
    selectItemsForExport,
    buildStoreZipParts,
    buildFixerCsvReport,
    computeDashboardStats,
    filterAndSortFixerItems,
    BulkPdfQueueController,
  } = await import('../tools/bulk-pdf-fixer-engine.js');

  const makeValidPdf = async (label = 'Bulk Test Page') => {
    const doc = await pdfLib.PDFDocument.create();
    const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
    const page = doc.addPage([400, 240]);
    page.drawText(label, { x: 24, y: 160, size: 14, font });
    return await doc.save();
  };

  const validBytesA = await makeValidPdf('Invoice 1042');
  const validBytesB = await makeValidPdf('Shipping Label');
  const validBytesC = await makeValidPdf('Contract Copy');

  // 1. Extensionless real PDF -> corrected (.pdf appended), original bytes untouched
  const resNoExt = await verifyPdfDeepWithPdfLib(
    pdfLib,
    validBytesA,
    inspectPdfSlices(
      validBytesA.subarray(0, HEAD_SLICE_BYTES),
      validBytesA.subarray(Math.max(0, validBytesA.length - TAIL_SLICE_BYTES)),
      validBytesA.length,
      'invoice_1042'
    )
  );
  assert.equal(resNoExt.status, FIXER_STATUS.CORRECTED);
  assert.equal(resNoExt.suggestedPdfName, 'invoice_1042.pdf');
  assert.equal(resNoExt.pageCount, 1);

  // 2. Wrong extension real PDF -> corrected (.txt / .jpg -> .pdf)
  const resWrongExt = await verifyPdfDeepWithPdfLib(
    pdfLib,
    validBytesB,
    inspectPdfSlices(validBytesB, validBytesB, validBytesB.length, 'label.txt')
  );
  assert.equal(resWrongExt.status, FIXER_STATUS.CORRECTED);
  assert.equal(resWrongExt.suggestedPdfName, 'label.pdf');

  // 3. Valid .pdf -> verified
  const resValidExt = await verifyPdfDeepWithPdfLib(
    pdfLib,
    validBytesC,
    inspectPdfSlices(validBytesC, validBytesC, validBytesC.length, 'contract.pdf')
  );
  assert.equal(resValidExt.status, FIXER_STATUS.VERIFIED);
  assert.equal(resValidExt.suggestedPdfName, 'contract.pdf');

  // 4. Fake .pdf hiding PNG, HTML, or ZIP -> invalid (NEVER repaired/verified by filename!)
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const resFakePng = inspectPdfSlices(fakePng, fakePng, fakePng.length, 'fake_image.pdf');
  assert.equal(resFakePng.status, FIXER_STATUS.INVALID);
  assert.match(resFakePng.detectedActualType, /PNG Image/i);
  assert.equal(resFakePng.suggestedPdfName, null);

  const fakeHtml = new TextEncoder().encode('<!DOCTYPE html><html><body>404 Not Found</body></html>');
  const resFakeHtml = inspectPdfSlices(fakeHtml, fakeHtml, fakeHtml.length, 'download.pdf');
  assert.equal(resFakeHtml.status, FIXER_STATUS.INVALID);
  assert.match(resFakeHtml.detectedActualType, /HTML Web Page/i);

  // 5. 0-byte file -> invalid
  const emptyRes = inspectPdfSlices(new Uint8Array(0), new Uint8Array(0), 0, 'empty.pdf');
  assert.equal(emptyRes.status, FIXER_STATUS.INVALID);
  assert.equal(emptyRes.code, 'EMPTY_FILE');

  // 6. %PDF- signature within first 1024 bytes but truncated/broken structure -> suspicious (NOT verified!)
  const truncatedPdf = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');
  const suspSlice = inspectPdfSlices(truncatedPdf, truncatedPdf, truncatedPdf.length, 'broken.pdf');
  assert.equal(suspSlice.status, FIXER_STATUS.SUSPICIOUS);
  const suspDeep = await verifyPdfDeepWithPdfLib(pdfLib, truncatedPdf, suspSlice);
  assert.equal(suspDeep.status, FIXER_STATUS.SUSPICIOUS);

  // 7. Duplicate collision resolution (case-insensitive) & path traversal sanitization
  assert.equal(sanitizePdfFilename('..\\..\\evil<name>.pdf'), 'evil_name_.pdf');
  assert.equal(sanitizeZipPath('../outside/report.pdf'), 'outside/report.pdf');

  let items = [
    { id: '1', orderIndex: 1, originalName: 'dup', status: FIXER_STATUS.CORRECTED, size: validBytesA.length, bytes: validBytesA, selected: true, pdfVersion: '1.7', pageCount: 1 },
    { id: '2', orderIndex: 2, originalName: 'dup.pdf', status: FIXER_STATUS.VERIFIED, size: validBytesB.length, bytes: validBytesB, selected: true, pdfVersion: '1.7', pageCount: 1 },
    { id: '3', orderIndex: 3, originalName: 'DUP.txt', status: FIXER_STATUS.CORRECTED, size: validBytesC.length, bytes: validBytesC, selected: true, pdfVersion: '1.7', pageCount: 1 },
    { id: '4', orderIndex: 4, originalName: 'fake.pdf', status: FIXER_STATUS.INVALID, size: fakePng.length, bytes: fakePng, selected: true },
  ];
  items = recomputeBatchOutputNames(items, { preserveOriginal: true });
  assert.equal(items[0].outputName, 'dup.pdf');
  assert.equal(items[1].outputName, 'dup_2.pdf');
  assert.equal(items[2].outputName, 'DUP_3.pdf');
  assert.equal(items[3].outputName, '');

  // Custom rename template
  const customNamed = recomputeBatchOutputNames(items, { preserveOriginal: false, pattern: 'clean_{index}_{name}_{pages}p', padWidth: 2 });
  assert.equal(customNamed[0].outputName, 'clean_01_dup_1p.pdf');

  // Filter, sort & dashboard stats
  const stats = computeDashboardStats(items);
  assert.equal(stats.totalFiles, 4);
  assert.equal(stats.correctedCount, 2);
  assert.equal(stats.verifiedCount, 1);
  assert.equal(stats.invalidCount, 1);
  assert.equal(stats.exportableCount, 3);
  assert.equal(filterAndSortFixerItems(items, { filter: 'corrected', search: 'DUP' }).length, 2);

  // 8. Zero-compression STORE ZIP creation, byte-for-byte identity & automatic multi-part splitting
  const validOnly = selectItemsForExport(items, 'all_valid');
  assert.equal(validOnly.length, 3);
  const zipRes = await buildStoreZipParts(validOnly, JSZip, {
    baseZipName: 'fixed-pdfs',
    outputType: 'uint8array',
    splitLarge: true,
    maxPartBytes: 10 * 1024 * 1024,
  });
  assert.equal(zipRes.totalParts, 1);
  assert.equal(zipRes.totalEntries, 3);
  const parsedZip = await JSZip.loadAsync(zipRes.parts[0].data);
  const extractedA = await parsedZip.file('dup.pdf').async('uint8array');
  assert.deepEqual(extractedA, validBytesA, 'Original PDF bytes must remain 100% identical inside ZIP');

  // Multi-part splitting threshold test (min clamp is 1MB -> test single chunk behavior + custom CSV report)
  const csv = buildFixerCsvReport([
    { ...items[0], reason: '=SUM(A1)', encrypted: false, deepChecked: true },
    { ...items[3], reason: 'Not a PDF', encrypted: false, deepChecked: false },
  ]);
  assert.match(csv, /"dup\.pdf"/);
  assert.match(csv, /"'=SUM\(A1\)"/, 'CSV export must neutralize formula injection');

  // 9. Controlled-concurrency Queue Controller on 1,200 files + cancellation check
  const controller = new BulkPdfQueueController({ concurrency: 4 });
  const largeBatch = Array.from({ length: 1200 }, (_, i) => ({
    id: `m_${i}`,
    status: FIXER_STATUS.PENDING,
    originalName: `doc_${i}`,
    size: validBytesA.length,
    bytes: validBytesA,
  }));
  const batchSummary = await controller.run(largeBatch, async (it) => {
    const sliceRes = inspectPdfSlices(it.bytes, it.bytes, it.size, it.originalName);
    it.status = sliceRes.status;
    return it;
  });
  assert.equal(batchSummary.completed, 1200);
  assert.equal(batchSummary.failed, 0);
  assert.equal(largeBatch[1199].status, FIXER_STATUS.CORRECTED);

  // 10. Site-wide wiring verification
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const pageHtml = fs.readFileSync(path.join(root, 'bulk-pdf-fixer.html'), 'utf8');
  assert.ok(pageHtml.includes('/tools/bulk-pdf-fixer-engine.js') && pageHtml.includes('/tools/bulk-pdf-fixer-worker.js'));
  assert.ok(fs.readFileSync(path.join(root, 'build.js'), 'utf8').includes("'bulk-pdf-fixer.html'"));
  assert.ok(fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("'/bulk-pdf-fixer.html'"));
  assert.ok(fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8').includes('/bulk-pdf-fixer.html'));
  assert.ok(fs.readFileSync(path.join(root, 'tools/ow-ui.js'), 'utf8').includes('/bulk-pdf-fixer.html'));
  assert.ok(fs.readFileSync(path.join(root, 'pdf-tools.html'), 'utf8').includes('/bulk-pdf-fixer.html'));
  const { searchTools } = await import('../tools/tool-registry.js');
  assert.equal(searchTools('fix missing pdf extension')[0]?.id, 'bulk-pdf-fixer');
  assert.equal(searchTools('bulk pdf fixer')[0]?.id, 'bulk-pdf-fixer');
});

test('Universal Smart Back Navigation engine and site-wide Back button wiring work cleanly', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    NAV_TRAIL_KEY,
    NAV_BACK_FLAG_KEY,
    normalizePathname,
    isHomePathname,
    isSafeInternalUrl,
    toRelativeInternalUrl,
    getPageFriendlyLabel,
    readNavTrail,
    writeNavTrail,
    recordPageVisit,
    resolveBackNavigation,
    FeatureHistoryStack,
  } = await import('../tools/navigation-history.js');

  // 1. Path normalization & safety checks
  assert.equal(normalizePathname('/home.html'), '/');
  assert.equal(normalizePathname('/tools.html/'), '/tools.html');
  assert.equal(isHomePathname('/'), true);
  assert.equal(isHomePathname('/home.html'), true);
  assert.equal(isHomePathname('/tools.html'), false);

  assert.equal(isSafeInternalUrl('/utility-tools.html?tool=regex', 'https://example.com'), true);
  assert.equal(isSafeInternalUrl('https://example.com/pdf-tools.html', 'https://example.com'), true);
  assert.equal(isSafeInternalUrl('https://evil.example/phish', 'https://example.com'), false);
  assert.equal(isSafeInternalUrl('javascript:alert(1)', 'https://example.com'), false);
  assert.equal(isSafeInternalUrl('data:text/html,<script>', 'https://example.com'), false);
  assert.equal(isSafeInternalUrl('vbscript:msgbox(1)', 'https://example.com'), false);
  assert.equal(toRelativeInternalUrl('https://example.com/home.html?x=1', 'https://example.com'), '/?x=1');

  // 2. Friendly labels & trail management without A <-> B loops
  assert.equal(getPageFriendlyLabel('/bulk-pdf-fixer.html'), 'Bulk PDF Fixer');
  assert.equal(getPageFriendlyLabel('/pdf-tools.html'), 'PDF Studio');

  let trail = [];
  trail = recordPageVisit(trail, { url: '/' });
  trail = recordPageVisit(trail, { url: '/tools.html' });
  trail = recordPageVisit(trail, { url: '/utility-tools.html' });
  // Reloading same page must not duplicate trail tail
  trail = recordPageVisit(trail, { url: '/utility-tools.html' });
  assert.equal(trail.length, 3);

  const backFromUtility = resolveBackNavigation(trail, { currentUrl: '/utility-tools.html' });
  assert.equal(backFromUtility?.targetUrl, '/tools.html');
  assert.equal(backFromUtility?.source, 'trail');
  assert.equal(backFromUtility?.nextTrail.length, 2);

  // If in-studio tab switched URL query (?tool=json) via replaceState, Back still exits cleanly to /tools.html
  const backAfterReplaceState = resolveBackNavigation(trail, { currentUrl: '/utility-tools.html?tool=json' });
  assert.equal(backAfterReplaceState?.targetUrl, '/tools.html');

  // Returning with isBackNavigation trims forward history cleanly
  const trimmed = recordPageVisit(trail, { url: '/tools.html' }, { isBackNavigation: true });
  assert.deepEqual(trimmed.map((e) => e.url), ['/', '/tools.html']);
  const backFromTools = resolveBackNavigation(trimmed, { currentUrl: '/tools.html' });
  assert.equal(backFromTools?.targetUrl, '/');

  // 3. Same-origin referrer fallback & hierarchy fallbacks on direct open
  const refBack = resolveBackNavigation([], {
    currentUrl: '/image-studio.html',
    referrerUrl: 'https://ops.test/operations-hub.html',
    origin: 'https://ops.test',
  });
  assert.equal(refBack?.targetUrl, '/operations-hub.html');
  assert.equal(refBack?.source, 'referrer');

  // Cross-origin referrer must NOT be trusted for Back navigation
  const crossRefBack = resolveBackNavigation([], {
    currentUrl: '/image-studio.html',
    referrerUrl: 'https://external-search.test/result',
    origin: 'https://ops.test',
  });
  assert.equal(crossRefBack?.targetUrl, '/tools.html');
  assert.equal(crossRefBack?.source, 'parent');

  assert.equal(resolveBackNavigation([], { currentUrl: '/bulk-pdf-fixer.html' })?.targetUrl, '/pdf-tools.html');
  assert.equal(resolveBackNavigation([], { currentUrl: '/guides/pdf-tools-guide.html' })?.targetUrl, '/tools.html');
  assert.equal(resolveBackNavigation([], { currentUrl: '/workstation.html' })?.targetUrl, '/');
  assert.equal(resolveBackNavigation([], { currentUrl: '/about.html' })?.targetUrl, '/');
  assert.equal(resolveBackNavigation([], { currentUrl: '/' }), null);

  // SessionStorage helper round-trip & sanitization
  const memMap = new Map();
  const mockStorage = {
    getItem: (k) => (memMap.has(k) ? memMap.get(k) : null),
    setItem: (k, v) => memMap.set(k, String(v)),
  };
  writeNavTrail(mockStorage, [
    { url: '/tools.html', label: 'All Tools' },
    { url: 'javascript:alert(1)', label: 'Bad' },
  ]);
  const stored = readNavTrail(mockStorage);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].url, '/tools.html');
  assert.ok(NAV_TRAIL_KEY && NAV_BACK_FLAG_KEY);

  // 4. FeatureHistoryStack for in-studio tab & sub-feature stepping
  const stack = new FeatureHistoryStack(5);
  stack.push({ key: 'json', label: 'JSON Formatter' });
  stack.push({ key: 'json', label: 'JSON Formatter' }); // dedupe consecutive identical keys
  assert.equal(stack.size, 1);
  stack.push({ key: 'regex', label: 'Regex Tester' });
  stack.push({ key: 'js', label: 'JavaScript Runner' });
  assert.equal(stack.pop()?.key, 'js');
  assert.equal(stack.pop()?.key, 'regex');
  assert.equal(stack.pop()?.key, 'json');
  assert.equal(stack.pop(), null);

  // 5. Site-wide wiring verification across studios, CSS, i18n, Workstation OS, and info/guide pages
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const owUiCode = fs.readFileSync(path.join(root, 'tools/ow-ui.js'), 'utf8');
  assert.match(owUiCode, /export\s+function\s+pushFeatureBackStep/);
  assert.match(owUiCode, /export\s+function\s+goBackSmart/);
  assert.ok(owUiCode.includes('ow-back-btn') && owUiCode.includes('ow-dock-back'));

  const i18nModule = await import('../tools/i18n.js');
  assert.ok(i18nModule.t('nav_back', 'en').toLowerCase().includes('back'));
  assert.ok(i18nModule.t('nav_back', 'hi').length > 0);

  for (const cssRel of ['assets/public.css', 'assets/tools.css']) {
    const css = fs.readFileSync(path.join(root, cssRel), 'utf8');
    assert.ok(css.includes('.ow-brand-group'), `${cssRel} missing .ow-brand-group`);
    assert.ok(css.includes('.ow-back-btn'), `${cssRel} missing .ow-back-btn`);
    assert.ok(css.includes('.ow-mobile-dock.has-back'), `${cssRel} missing .ow-mobile-dock.has-back`);
    assert.ok(css.includes('.ow-dock-back[hidden]'), `${cssRel} missing .ow-dock-back[hidden]`);
  }

  const workstationHtml = fs.readFileSync(path.join(root, 'workstation.html'), 'utf8');
  assert.ok(
    workstationHtml.includes('id="osBackBtn"') &&
      (workstationHtml.includes('/tools/navigation-history.js') || workstationHtml.includes('./tools/navigation-history.js'))
  );

  const pagesWithOwUi = [
    'tools.html',
    'operations-hub.html',
    'pdf-tools.html',
    'bulk-pdf-fixer.html',
    'image-studio.html',
    'utility-tools.html',
    'notepad-studio.html',
    'qr-tools.html',
    'file-converter.html',
    'business-tools.html',
    'data-studio.html',
    'database-studio.html',
    'automation-studio.html',
    'app-builder.html',
    'creative-studio.html',
    'media-studio.html',
    'markup-studio.html',
    'knowledge-vault.html',
    'file-lab.html',
    'compare-studio.html',
    'shipping-studio.html',
    'pipelines.html',
    'about.html',
    'faq.html',
    'contact.html',
    'privacy.html',
    'terms.html',
    'guides/pdf-tools-guide.html',
    'guides/file-converter-guide.html',
    'guides/qr-barcode-guide.html',
    'guides/docket-scanning.html',
    'guides/recall-segregation.html',
    'guides/warehouse-barcode-errors.html',
  ];
  for (const rel of pagesWithOwUi) {
    const html = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(html.includes('/tools/ow-ui.js') || html.includes('./tools/ow-ui.js'), `${rel} must load ow-ui.js for Back button & shell UX`);
  }

  // 6. Box Handover & Box Segregation page renames
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('<span>Box Handover</span>'));
  assert.ok(indexHtml.includes('<span>Box Segregation</span>'));
  assert.ok(indexHtml.includes('dashboardPage: "Box Handover"'));
  assert.ok(indexHtml.includes('segregation: "Box Segregation"'));
  assert.ok(!indexHtml.includes('<span>Dashboard</span>'));
  assert.ok(!indexHtml.includes('Recall Segregation'));

  const recallHtml = fs.readFileSync(path.join(root, 'recall.html'), 'utf8');
  assert.ok(recallHtml.includes('<title>Box Segregation — Ops Workspace</title>'));
  assert.ok(recallHtml.includes('<h1>Box Segregation</h1>'));
  assert.ok(recallHtml.includes('<span>Back to Box Handover</span>'));
  assert.ok(!recallHtml.includes('Recall Segregation'));
});

test('Directory Page Views (Grid/List/Grouped) & Cross-Studio View Transitions', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

  const toolsHtml = fs.readFileSync(path.join(root, 'tools.html'), 'utf8');
  assert.ok(toolsHtml.includes('id="dirViewSwitcher"'), 'tools.html missing #dirViewSwitcher');
  assert.ok(toolsHtml.includes('data-view="grid"'), 'tools.html missing grid view trigger');
  assert.ok(toolsHtml.includes('data-view="list"'), 'tools.html missing list view trigger');
  assert.ok(toolsHtml.includes('data-view="grouped"'), 'tools.html missing grouped view trigger');
  assert.ok(toolsHtml.includes('id="dirViewStage"'), 'tools.html missing #dirViewStage');
  assert.ok(toolsHtml.includes('id="dirGroupedSections"'), 'tools.html missing #dirGroupedSections');
  assert.ok(toolsHtml.includes('ow_tools_view_v1'), 'tools.html missing view persistence key');
  assert.ok(toolsHtml.includes('function renderGroupedSections'), 'tools.html missing renderGroupedSections');
  assert.ok(toolsHtml.includes('function runViewTransition'), 'tools.html missing runViewTransition');

  const owUiJs = fs.readFileSync(path.join(root, 'tools/ow-ui.js'), 'utf8');
  assert.match(owUiJs, /export\s+function\s+startSafeViewTransition/, 'ow-ui.js missing startSafeViewTransition');
  assert.ok(owUiJs.includes('__owStartViewTransition'), 'ow-ui.js missing window.__owStartViewTransition');
  assert.ok(owUiJs.includes('ow-nav-progress'), 'ow-ui.js missing top navigation progress bar');
  assert.ok(owUiJs.includes('initNavigationTransitions'), 'ow-ui.js missing initNavigationTransitions');

  const publicCss = fs.readFileSync(path.join(root, 'assets/public.css'), 'utf8');
  for (const selector of [
    '@view-transition',
    '.ow-nav-progress',
    '.ow-view-switcher',
    '.ow-view-btn',
    '.ow-dir-view-stage',
    '.tw-grid.is-list-view',
    '.tw-grouped-sections',
    '.tw-grouped-jump',
    '.tw-cat-section-head',
  ]) {
    assert.ok(publicCss.includes(selector), `assets/public.css missing ${selector}`);
  }

  const toolsCss = fs.readFileSync(path.join(root, 'assets/tools.css'), 'utf8');
  for (const selector of ['@view-transition', '.ow-nav-progress', 'prefers-reduced-motion: reduce']) {
    assert.ok(toolsCss.includes(selector), `assets/tools.css missing ${selector}`);
  }

  const homeHtml = fs.readFileSync(path.join(root, 'home.html'), 'utf8');
  assert.ok(homeHtml.includes('__owStartViewTransition'), 'home.html missing __owStartViewTransition');
});

test('Cmd+K Quick Answers, Back-to-Top UX, Cron Explainer, YAML/.ENV/TS Converter, and Markdown Preview work cleanly', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

  const {
    evaluateSafeArithmetic,
    evaluateCommandQuickAnswer,
  } = await import('../tools/command-quick-answer.js');

  const {
    describeCronExpression,
    getNextCronRuns,
    yamlToJson,
    jsonToYaml,
    parseEnvToObject,
    jsonToTypeScript,
    renderSafeMarkdownHtml,
    csvToMarkdownTable,
  } = await import('../tools/utility-logic.js');

  const { TOOL_REGISTRY, getToolById } = await import('../tools/tool-registry.js');
  const { detectRecommendedToolsForFile } = await import('../tools/smart-drop.js');

  // 1. Safe recursive-descent math & unit/color/timestamp quick answers (zero eval)
  assert.equal(evaluateSafeArithmetic('1499 * 1.18'), 1768.82);
  assert.equal(evaluateSafeArithmetic('(250 + 50) * 3 / 2'), 450);
  assert.equal(evaluateSafeArithmetic('2 ^ 10'), 1024);
  assert.equal(evaluateSafeArithmetic('alert(1)'), null);
  assert.equal(evaluateSafeArithmetic('process.exit()'), null);

  const qaMath = evaluateCommandQuickAnswer('= 1499 * 1.18');
  assert.equal(qaMath?.kind, 'copy');
  assert.equal(qaMath?.copyValue, '1768.82');

  const qaPct = evaluateCommandQuickAnswer('18% of 2500');
  assert.equal(qaPct?.copyValue, '450');

  const qaPctAdd = evaluateCommandQuickAnswer('1000 + 18%');
  assert.equal(qaPctAdd?.copyValue, '1180');

  const qaUnit = evaluateCommandQuickAnswer('50 kg to lb');
  assert.ok(qaUnit?.title.includes('110.23'));

  const qaTemp = evaluateCommandQuickAnswer('100 c to f');
  assert.ok(qaTemp?.title.includes('212 °F'));

  const qaHex = evaluateCommandQuickAnswer('#6258e8');
  assert.equal(qaHex?.swatchHex, '#6258E8');
  assert.ok(qaHex?.title.includes('rgb(98, 88, 232)'));
  assert.equal(qaHex?.copyValue, 'rgb(98, 88, 232)');

  const qaEpoch = evaluateCommandQuickAnswer('1765500000');
  assert.ok(qaEpoch?.title.includes('2025-'));

  const qaCron = evaluateCommandQuickAnswer('*/15 9-18 * * 1-5');
  assert.equal(qaCron?.href, '/utility-tools.html?tool=cron');

  const qaJson = evaluateCommandQuickAnswer('{"ok":true}');
  assert.equal(qaJson?.href, '/utility-tools.html?tool=json');

  // 2. Cron Explainer & Next Runs
  const cronDesc = describeCronExpression('*/15 9-18 * * 1-5');
  assert.equal(cronDesc.ok, true);
  assert.equal(cronDesc.fields.length, 5);
  assert.match(cronDesc.summary, /every 15 minutes/i);

  const cronDaily = describeCronExpression('@daily');
  assert.equal(cronDaily.ok, true);
  assert.equal(cronDaily.normalized, '0 0 * * *');

  const cronRuns = getNextCronRuns('30 10 * * *', 3, new Date('2026-01-15T08:00:00Z'));
  assert.equal(cronRuns.ok, true);
  assert.equal(cronRuns.runs.length, 3);
  assert.equal(describeCronExpression('99 * * * *').ok, false);

  // 3. YAML <-> JSON <-> .ENV & TypeScript Generator
  const sampleYaml = `workspace: Ops Workspace\nversion: 5\nlocal: true\nservices:\n  - name: pdf\n    ports: [3000, 3001]`;
  const y2j = yamlToJson(sampleYaml);
  assert.equal(y2j.ok, true);
  assert.equal(y2j.data.workspace, 'Ops Workspace');
  assert.equal(y2j.data.services[0].name, 'pdf');
  assert.deepEqual(y2j.data.services[0].ports, [3000, 3001]);

  const j2y = jsonToYaml(y2j.output);
  assert.equal(j2y.ok, true);
  assert.match(j2y.output, /workspace: Ops Workspace/);

  const envParsed = parseEnvToObject('PORT=3000\nAPI_SECRET_KEY=sk_live_123456789\nPUBLIC_NAME="Ops"', { maskSecrets: true });
  assert.equal(envParsed.ok, true);
  assert.equal(envParsed.entries.PORT, '3000');
  assert.equal(envParsed.entries.PUBLIC_NAME, 'Ops');
  assert.match(envParsed.entries.API_SECRET_KEY, /^sk•+89$/);

  const tsRes = jsonToTypeScript('{"id":1,"tags":["a","b"],"meta":{"active":true}}', 'OrderItem');
  assert.equal(tsRes.ok, true);
  assert.match(tsRes.output, /export interface OrderItem/);
  assert.match(tsRes.output, /tags: string\[\]/);

  // 4. XSS-Safe Markdown Live Preview & CSV Table Generator
  const mdRes = renderSafeMarkdownHtml('# Hello\n<script>alert(1)</script>\n[bad](javascript:alert(1))\n[good](https://example.com)');
  assert.ok(!mdRes.html.includes('<script>'));
  assert.ok(mdRes.html.includes('&lt;script&gt;'));
  assert.ok(!mdRes.html.includes('javascript:'));
  assert.ok(mdRes.html.includes('href="https://example.com"'));
  assert.equal(mdRes.headings.length, 1);

  const tblRes = csvToMarkdownTable('SKU,Qty\nA-1,10\nB-2,25');
  assert.equal(tblRes.ok, true);
  assert.equal(tblRes.rows, 3);
  assert.match(tblRes.output, /\| SKU\s+\| Qty\s+\|/);

  // 5. Registry, Smart-Drop, Back-to-Top, and Utility Studio Wiring
  assert.ok(TOOL_REGISTRY.length >= 103);
  assert.ok(getToolById('dev-cron'));
  assert.ok(getToolById('dev-yaml-env'));
  assert.ok(getToolById('dev-markdown-preview'));

  const dropYaml = detectRecommendedToolsForFile({ name: 'docker-compose.yml', size: 512 });
  assert.equal(dropYaml.tools[0]?.id, 'dev-yaml-env');
  const dropMd = detectRecommendedToolsForFile({ name: 'README.md', size: 256 });
  assert.ok(dropMd.tools.some((t) => t.id === 'dev-markdown-preview'));

  const utilityHtml = fs.readFileSync(path.join(root, 'utility-tools.html'), 'utf8');
  for (const marker of ['data-tool="cron"', 'data-tool="yaml"', 'data-tool="markdown"', 'data-pane="cron"', 'data-pane="yaml"', 'data-pane="markdown"']) {
    assert.ok(utilityHtml.includes(marker), `utility-tools.html missing ${marker}`);
  }

  const owUiJs = fs.readFileSync(path.join(root, 'tools/ow-ui.js'), 'utf8');
  assert.ok(owUiJs.includes('evaluateCommandQuickAnswer'), 'ow-ui.js missing Command Quick Answer import');
  assert.ok(owUiJs.includes('owBackToTop'), 'ow-ui.js missing floating back-to-top button');

  for (const cssRel of ['assets/public.css', 'assets/tools.css']) {
    const css = fs.readFileSync(path.join(root, cssRel), 'utf8');
    assert.ok(css.includes('.ow-cmdk-item.is-quick-answer'), `${cssRel} missing quick-answer styling`);
    assert.ok(css.includes('.ow-back-to-top'), `${cssRel} missing .ow-back-to-top styling`);
  }

  const homeHtml = fs.readFileSync(path.join(root, 'home.html'), 'utf8');
  assert.ok(!homeHtml.includes('>90<'), 'home.html still contains stale 90 metric');
  assert.ok(homeHtml.includes('103'));
});

test('OPS Workspace Smart UX & Responsive Upgrade contracts and preserved courier rules hold', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

  // 1. Unified Theme Sync (theme.js)
  const themeJs = fs.readFileSync(path.join(root, 'theme.js'), 'utf8');
  assert.ok(themeJs.includes('const THEME_KEY = "phoenix_theme"'));
  assert.ok(themeJs.includes('const LEGACY_THEME_KEY = "theme"'));
  assert.ok(themeJs.includes('classList.toggle("dark", next === "dark")'));

  const { applyTheme } = await import('../theme.js');
  const storageMap = new Map();
  const classSet = new Set();
  const attrs = {};
  const origDoc = globalThis.document;
  const origStorage = globalThis.localStorage;
  try {
    globalThis.localStorage = {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
    };
    globalThis.document = {
      documentElement: {
        setAttribute: (k, v) => { attrs[k] = v; },
        getAttribute: (k) => attrs[k] ?? null,
        classList: {
          toggle: (cls, force) => {
            if (force) classSet.add(cls);
            else classSet.delete(cls);
          },
        },
        style: {},
      },
      querySelectorAll: () => [],
    };
    applyTheme('dark', { persist: true });
    assert.equal(attrs['data-theme'], 'dark');
    assert.equal(classSet.has('dark'), true);
    assert.equal(storageMap.get('phoenix_theme'), 'dark');
    assert.equal(storageMap.get('theme'), 'dark');

    applyTheme('light', { persist: true });
    assert.equal(attrs['data-theme'], 'light');
    assert.equal(classSet.has('dark'), false);
    assert.equal(storageMap.get('phoenix_theme'), 'light');
    assert.equal(storageMap.get('theme'), 'light');
  } finally {
    globalThis.document = origDoc;
    globalThis.localStorage = origStorage;
  }

  // 2. Design System CSS & Safe-Area Tokens
  const stylesCss = fs.readFileSync(path.join(root, 'assets/styles.css'), 'utf8');
  for (const token of [
    '--accent: #6258e8',
    '.app-shell.sidebar-collapsed',
    'body.density-compact',
    'body.scanner-focus',
    '.console-cmdk-backdrop',
    '.scan-primary-panel',
    'env(safe-area-inset-bottom)',
  ]) {
    assert.ok(stylesCss.includes(token), `assets/styles.css missing ${token}`);
  }

  const toolsCss = fs.readFileSync(path.join(root, 'assets/tools.css'), 'utf8');
  assert.ok(toolsCss.includes('env(safe-area-inset-bottom)'), 'assets/tools.css missing safe-area padding');
  const publicCss = fs.readFileSync(path.join(root, 'assets/public.css'), 'utf8');
  assert.ok(publicCss.includes('env(safe-area-inset-bottom)'), 'assets/public.css missing safe-area padding');

  // 3. Main Operations Dashboard (index.html)
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const marker of [
    'id="sidebarCollapseBtn"',
    'class="topbar-global-utils"',
    'id="consoleCmdkBtn"',
    'id="densityToggleBtn"',
    'id="scannerFocusBtn"',
    'id="metricPendingDockets"',
    'id="docketPagerBar"',
    'id="consoleCmdkBackdrop"',
    'id="manualScanForm"',
    'id="manualInput"',
    'barcode-matcher.js',
  ]) {
    assert.ok(indexHtml.includes(marker), `index.html missing ${marker}`);
  }

  // 4. Workstation OS (workstation.html)
  const workstationHtml = fs.readFileSync(path.join(root, 'workstation.html'), 'utf8');
  for (const marker of [
    'id="osMobileAppsBtn"',
    'id="osSidebarBackdrop"',
    'function isMobileSinglePanel()',
    'function toggleMaximizeWindow(id)',
    'function clampDesktopWindows()',
    'TOOL_REGISTRY.length',
    '.os-btn .ico',
    '@media (max-width: 768px)',
  ]) {
    assert.ok(workstationHtml.includes(marker), `workstation.html missing ${marker}`);
  }

  // 5. Preserved Reports & Recall Integrations + Responsive Hooks
  const reportsHtml = fs.readFileSync(path.join(root, 'reports.html'), 'utf8');
  assert.ok(reportsHtml.includes('GOOGLE_SHEET_API_URL'), 'reports.html missing GOOGLE_SHEET_API_URL');
  assert.ok(reportsHtml.includes('env(safe-area-inset-bottom)'), 'reports.html missing mobile safe-area rule');

  const recallHtml = fs.readFileSync(path.join(root, 'recall.html'), 'utf8');
  assert.ok(recallHtml.includes('Box Segregation'), 'recall.html missing Box Segregation');
  assert.ok(recallHtml.includes('env(safe-area-inset-bottom)'), 'recall.html missing mobile safe-area rule');

  // 6. Preserved Safexpress & BlueDart strict box-sticker enforcement
  const { matchDocketBarcode, BARCODE_CLASSIFICATIONS } = await import('../barcode-matcher.js');
  const master = [
    { docketId: 'SFX9001', courier: 'Safexpress', allowedBoxes: 3, customer: 'ACME' },
    { docketId: 'BD77002', courier: 'BlueDart', allowedBoxes: 2, customer: 'GLOBEX' },
  ];
  for (const baseId of ['SFX9001', 'BD77002']) {
    const res = matchDocketBarcode(baseId, master);
    assert.equal(res.ok, false);
    assert.equal(res.countIncrement, 0);
    assert.equal(res.classification, BARCODE_CLASSIFICATIONS.DOCKET_ONLY);
  }
  const sfxBox1 = matchDocketBarcode('SFX90010001', master);
  assert.equal(sfxBox1.ok, true);
  assert.equal(sfxBox1.countIncrement, 1);
  assert.equal(sfxBox1.classification, BARCODE_CLASSIFICATIONS.BOX);

  const bdBox2 = matchDocketBarcode('BD770020002', master);
  assert.equal(bdBox2.ok, true);
  assert.equal(bdBox2.countIncrement, 1);
  assert.equal(bdBox2.classification, BARCODE_CLASSIFICATIONS.BOX);
});

