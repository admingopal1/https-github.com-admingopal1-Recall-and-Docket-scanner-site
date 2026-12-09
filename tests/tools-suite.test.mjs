import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import * as pdfLib from '@cantoo/pdf-lib';
import * as XLSX from 'xlsx';
import { marked } from 'marked';
import lamejs from '@breezystack/lamejs';

import {
  buildQrPayload,
  calcContrastRatio,
  renderStyledQrSvg,
  BARCODE_FORMATS,
  validateBarcodeValue,
  parseBulkInput,
} from '../tools/qr-logic.js';

import {
  parsePageRanges,
  mergePdfBuffers,
  splitPdfBuffer,
  buildOrganizedPdf,
  imagesToPdfBytes,
  addWatermarkToPdf,
  addPageNumbersToPdf,
  addHeaderFooterToPdf,
  addTextOverlayToPdf,
  protectPdfWithPassword,
  unlockPdfWithPassword,
  readPdfMetadata,
  updatePdfMetadata,
  losslessOptimizePdf,
} from '../tools/pdf-logic.js';

import {
  csvToJsonObjects,
  jsonToCsvText,
  csvToXlsxBytes,
  xlsxToCsvText,
  structuredTextToPdfBytes,
  buildStandaloneHtmlDocument,
  encodeRgbaToBmp,
  encodePcmToWav,
  encodePcmToMp3,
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

// 1x1 valid red PNG bytes for image-to-PDF test
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

// ============================================================================
// PAGE 1 TESTS: QR CODE & BARCODE GENERATOR + BULK + ZIP
// ============================================================================
test('QR: all 10 QR payload formats build valid scannable URIs/strings', () => {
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
  assert.equal(buildQrPayload('email', { to: 'bad-email' }).ok, false);
});

test('QR: real Reed-Solomon matrix renders styled SVG with dots, rounded eyes, and safe center logo', () => {
  const qr = QRCode.create('https://docketscanner.app/docket/123', { errorCorrectionLevel: 'H' });
  const svg = renderStyledQrSvg(qr.modules, {
    size: 400,
    margin: 4,
    fgColor: '#0f172a',
    bgColor: '#ffffff',
    dotStyle: 'dots',
    eyeStyle: 'rounded',
    logoDataUrl: 'data:image/png;base64,' + TINY_PNG.toString('base64'),
    logoScale: 0.2,
  });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /<circle /);
  assert.match(svg, /<image href="data:image\/png;base64,/);
  assert.ok(calcContrastRatio('#0f172a', '#ffffff') > 15);
  assert.ok(calcContrastRatio('#dddddd', '#ffffff') < 2);
});

test('Barcodes: all 11 formats validate valid samples and strictly reject invalid inputs', () => {
  for (const [fmt, meta] of Object.entries(BARCODE_FORMATS)) {
    const res = validateBarcodeValue(fmt, meta.sample);
    assert.equal(res.ok, true, `Sample failed for ${fmt}: ${res.error}`);
  }
  // Invalid check digits & malformed values rejected
  assert.equal(validateBarcodeValue('EAN13', '5901234123450').ok, false); // wrong check digit (should be 7)
  assert.equal(validateBarcodeValue('EAN13', '590123412345').normalized, '5901234123457'); // auto-computes check digit
  assert.equal(validateBarcodeValue('EAN8', '96385070').ok, false);
  assert.equal(validateBarcodeValue('UPC', '123456789019').ok, false);
  assert.equal(validateBarcodeValue('ITF', '12345').ok, false); // odd length
  assert.equal(validateBarcodeValue('ITF14', '10012345000010').ok, false);
  assert.equal(validateBarcodeValue('pharmacode', '2').ok, false);
  assert.equal(validateBarcodeValue('pharmacode', '200000').ok, false);
  assert.equal(validateBarcodeValue('CODE39', 'bad@char!').ok, false);
  assert.equal(validateBarcodeValue('MSI', '12A4').ok, false);
});

test('Bulk parser + ZIP archive generation packs multiple generated QR SVGs cleanly', async () => {
  const csv = 'value,label\nSF1001,Box 1\nSF1002,"Box 2, Delhi"\nSF1003\n';
  const items = parseBulkInput(csv);
  assert.equal(items.length, 3);
  assert.equal(items[1].label, 'Box 2, Delhi');
  assert.equal(items[2].label, 'SF1003');

  const zip = new JSZip();
  for (const it of items) {
    const qr = QRCode.create(it.value, { errorCorrectionLevel: 'M' });
    zip.file(`${it.value}.svg`, renderStyledQrSvg(qr.modules, { size: 240 }));
  }
  const zipBuf = await zip.generateAsync({ type: 'uint8array' });
  const reopened = await JSZip.loadAsync(zipBuf);
  assert.deepEqual(Object.keys(reopened.files).sort(), ['SF1001.svg', 'SF1002.svg', 'SF1003.svg']);
  const firstSvg = await reopened.file('SF1001.svg').async('string');
  assert.match(firstSvg, /<svg /);
});

// ============================================================================
// PAGE 2 TESTS: ALL PDF TOOLS (MERGE, SPLIT, ORGANIZE, STAMP, SECURITY, META)
// ============================================================================
test('PDF: merge and split preserve exact page counts and custom ranges', async () => {
  const pdfA = await makeSamplePdf(2, 'DocA');
  const pdfB = await makeSamplePdf(3, 'DocB');
  const merged = await mergePdfBuffers(pdfLib, [pdfA, pdfB]);
  assert.equal(merged.pageCount, 5);

  const byRanges = await splitPdfBuffer(pdfLib, merged.bytes, 'ranges', '1-2, 4-5');
  assert.equal(byRanges.length, 2);
  assert.equal(byRanges[0].pageCount, 2);
  assert.equal(byRanges[1].pageCount, 2);

  const byEvery2 = await splitPdfBuffer(pdfLib, merged.bytes, 'everyN', '2');
  assert.equal(byEvery2.length, 3);
  assert.deepEqual(byEvery2.map((p) => p.pageCount), [2, 2, 1]);

  const byAll = await splitPdfBuffer(pdfLib, merged.bytes, 'all');
  assert.equal(byAll.length, 5);

  assert.throws(() => parsePageRanges('1-99', 5));
});

test('PDF: organize (reorder, rotate, duplicate, delete, add blank, crop) & images-to-PDF', async () => {
  const src = await makeSamplePdf(3, 'Org');
  const edited = await buildOrganizedPdf(
    pdfLib,
    src,
    [
      { type: 'source', sourceIndex: 2, rotationDelta: 90 },
      { type: 'source', sourceIndex: 0, rotationDelta: 0 },
      { type: 'blank', width: 595.28, height: 841.89 },
    ],
    { top: 10, right: 10, bottom: 10, left: 10 }
  );
  assert.equal(edited.pageCount, 3);
  const loaded = await pdfLib.PDFDocument.load(edited.bytes);
  assert.equal(loaded.getPage(0).getRotation().angle, 90);

  const imgPdf = await imagesToPdfBytes(pdfLib, [{ bytes: TINY_PNG, mime: 'image/png' }, { bytes: TINY_PNG, mime: 'image/png' }], { pageSize: 'A4', margin: 20 });
  assert.equal(imgPdf.pageCount, 2);
});

test('PDF: watermark, page numbers, headers/footers, text overlay, metadata & honest optimize', async () => {
  const src = await makeSamplePdf(2, 'Stamp');
  const wm = await addWatermarkToPdf(pdfLib, src, { mode: 'text', text: 'DRAFT', tiled: true, opacity: 0.2 });
  const pn = await addPageNumbersToPdf(pdfLib, wm, { format: 'page_n_of_total', position: 'bottom-center' });
  const hf = await addHeaderFooterToPdf(pdfLib, pn, { headerLeft: 'Acme', footerRight: 'Page {page}/{total}', drawRules: true });
  const txt = await addTextOverlayToPdf(pdfLib, hf, { text: 'Approved by Ops', pageNum: 1, x: 50, yFromTop: 100 });
  const withMeta = await updatePdfMetadata(pdfLib, txt, { title: 'Dispatch Manifest', author: 'Gopal', subject: 'Recall', keywords: 'ops, recall' });

  const meta = await readPdfMetadata(pdfLib, withMeta);
  assert.equal(meta.title, 'Dispatch Manifest');
  assert.equal(meta.author, 'Gopal');
  assert.equal(meta.pageCount, 2);

  const opt = await losslessOptimizePdf(pdfLib, withMeta);
  assert.equal(opt.isSmaller, opt.compressedSize < opt.originalSize);
  assert.ok(opt.bytes.byteLength > 100);
});

test('PDF: password encryption and valid-password unlock work and reject wrong passwords', async () => {
  const src = await makeSamplePdf(2, 'Secret');
  const encrypted = await protectPdfWithPassword(pdfLib, src, { userPassword: 'pass123', allowPrint: true, allowCopy: false });

  await assert.rejects(() => pdfLib.PDFDocument.load(encrypted)); // cannot load without password
  await assert.rejects(() => unlockPdfWithPassword(pdfLib, encrypted, 'wrongpass'));

  const unlocked = await unlockPdfWithPassword(pdfLib, encrypted, 'pass123');
  assert.equal(unlocked.pageCount, 2);
  const plainDoc = await pdfLib.PDFDocument.load(unlocked.bytes); // opens freely without password
  assert.equal(plainDoc.getPageCount(), 2);
});

// ============================================================================
// PAGE 3 TESTS: FILE FORMAT CONVERTER (CSV, JSON, XLSX, MD, PDF, BMP, WAV, MP3)
// ============================================================================
test('Converter: CSV <-> JSON and CSV <-> XLSX preserve tabular data accurately', () => {
  const csv = 'Docket,Boxes,Vendor\n"SF-001",5,"Safexpress, North"\n"BD-002",3,"BlueDart"';
  const json = csvToJsonObjects(csv);
  assert.equal(json.length, 2);
  assert.equal(json[0].Vendor, 'Safexpress, North');

  const roundTripCsv = jsonToCsvText(json);
  const reparsed = csvToJsonObjects(roundTripCsv);
  assert.deepEqual(reparsed, json);

  const xlsxBytes = csvToXlsxBytes(XLSX, csv, 'Dockets');
  assert.ok(xlsxBytes.byteLength > 200);
  // XLSX is a ZIP container (PK header 0x50 0x4B)
  assert.equal(xlsxBytes[0], 0x50);
  assert.equal(xlsxBytes[1], 0x4b);

  const backToCsv = xlsxToCsvText(XLSX, xlsxBytes.buffer);
  assert.match(backToCsv, /SF-001/);
  assert.match(backToCsv, /BlueDart/);
});

test('Converter: Markdown -> HTML and TXT/Markdown -> PDF produce valid documents', async () => {
  const md = '# Dispatch Summary\n\nAll **5 boxes** verified.\n\n- Safexpress\n- BlueDart';
  const htmlBody = marked.parse(md);
  const standalone = buildStandaloneHtmlDocument(htmlBody, 'Dispatch Summary');
  assert.match(standalone, /<!DOCTYPE html>/);
  assert.match(standalone, /<h1>Dispatch Summary<\/h1>/);

  const pdfOut = await structuredTextToPdfBytes(pdfLib, htmlBody, { title: 'Dispatch Summary', isHtml: true });
  assert.ok(pdfOut.pageCount >= 1);
  const loaded = await pdfLib.PDFDocument.load(pdfOut.bytes);
  assert.equal(loaded.getTitle(), 'Dispatch Summary');
});

test('Converter: 24-bit BMP image, 16-bit PCM WAV, and LAME MP3 encoders produce valid binary files', () => {
  // 2x2 RGBA bitmap -> BMP
  const rgba = new Uint8ClampedArray([
    255, 0, 0, 255,   0, 255, 0, 255,
    0, 0, 255, 255,   255, 255, 255, 255,
  ]);
  const bmp = encodeRgbaToBmp(rgba, 2, 2);
  assert.equal(String.fromCharCode(bmp[0], bmp[1]), 'BM');
  assert.equal(bmp.byteLength, 54 + 8 * 2); // 2px * 3 bytes = 6 padded to 8 per row

  // 0.25s 440Hz sine wave @ 44100 Hz mono -> WAV & MP3
  const sampleRate = 44100;
  const samples = new Float32Array(Math.floor(sampleRate * 0.25));
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5;
  }

  const wav = encodePcmToWav([samples], sampleRate);
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), 'RIFF');
  assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), 'WAVE');
  assert.equal(wav.byteLength, 44 + samples.length * 2);

  const mp3 = encodePcmToMp3(lamejs, [samples], sampleRate, 192);
  assert.ok(mp3.byteLength > 2000, `Expected playable MP3 frames, got ${mp3.byteLength} bytes`);
  // MPEG frame sync bits (0xFF followed by 0xE0 mask)
  assert.equal(mp3[0], 0xff);
  assert.equal(mp3[1] & 0xe0, 0xe0);
});
