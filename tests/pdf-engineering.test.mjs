import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import * as pdfLib from '@cantoo/pdf-lib';
import * as docxLib from 'docx';
import * as XLSX from '../tools/xlsx-engine.js';
import * as pdfJs from 'pdfjs-dist/legacy/build/pdf.mjs';

import {
  validatePdfHeader,
  verifyPdfBytesIntegrity,
  normalizePdfError,
  computeFitZoom,
  computeDualPagePairs,
  searchPageTextItems,
  createBookletPdf,
  resizePdfPages,
  applyVisualAnnotationsToPdf,
  addTextOverlayToPdf,
  buildDocxFromPdfPages,
  buildPptxFromPdfPages,
  extractStructuredBlocksFromPdfItems,
  tableRowsFromTextItems,
  detectScannedPdfPages,
  preprocessRgbaForOcr,
  summarizeOcrConfidence,
  buildSearchablePdfFromOcr,
  inspectPdfRemnants,
  sanitizePdfDocument,
  verifyRedactedCanvasBoxes,
  applyPermanentRasterRedaction,
  verifyRedactedPdfOutput,
  protectPdfWithPassword,
  unlockPdfWithPassword,
  getPdfFormFields,
  addBasicFormField,
  fillAndOptionallyFlattenForm,
  losslessOptimizePdf,
  imageOnlyOptimizePdf,
  repairPdfBuffer,
  inspectPdfValidationAndAccessibility,
  comparePdfTextLines,
  computeVisualDiffRgba,
  buildComparisonReportMarkdown,
  targetSizeOptimizePdf,
  estimateDeskewAngle,
  enhanceScanRgba,
  validatePdfFormValues,
  reorderPdfFormTabOrder,
  passesLuhnCheck,
  extractDocumentOutlineFromHeadings,
  extractPatternsWithEvidence,
  buildDocumentIndex,
  searchAcrossDocuments,
  answerLocalDocumentQuestion,
  buildIntelligenceCsv,
  WORKFLOW_STEP_CATALOG,
  validateWorkflowSteps,
  executeWorkflowOnPdf,
  runSequentialBatchQueue,
  extractEditableTextBlocks,
  decodeFontCMap,
  parsePdfContentStream,
  applyExistingTextEditsToPdf,
  exportPdfFormDataJson,
  importPdfFormDataJson,
  createBlankPdf,
  duplicatePdfPage,
  replacePdfPage,
  extractPdfPages,
  rotateSelectedPdfPages,
  detectBlankPdfPages,
  removeBlankPdfPages,
  flattenEntirePdf,
  inspectEmbeddedPdfImages,
  replaceOrDeleteEmbeddedPdfImage,
  writePdfBookmarksToCatalog,
  generateTocPageInPdf,
  setPdfPageLabels,
  inspectPageHyperlinks,
  updateOrDeletePageHyperlink,
  inspectPdfDigitalSignatures,
  inspectPdfDocumentDetails,
  updatePdfPropertiesAndAccessibility,
} from '../tools/pdf-logic.js';

// Minimal valid 1x1 PNG (68 bytes) for scanned/image-only corpus fixtures
const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  )
);

// Minimal valid 1x1 JPEG (160 bytes) for embedded-image / image-only compression fixtures
const TINY_JPG = Uint8Array.from(
  Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64'
  )
);

// =============================================================================
// 10-DOCUMENT REPRESENTATIVE PDF CORPUS GENERATOR
// =============================================================================
async function buildTenDocumentCorpus() {
  const { PDFDocument, StandardFonts, rgb, PDFName, PDFString, PDFDict, PDFArray } = pdfLib;

  // 1. Text-based multi-paragraph PDF (headings, bullets, body)
  const doc1 = await PDFDocument.create();
  doc1.setTitle('Quarterly Logistics Report');
  doc1.setAuthor('Operations Team');
  const hFont = await doc1.embedFont(StandardFonts.HelveticaBold);
  const rFont = await doc1.embedFont(StandardFonts.Helvetica);
  const p1 = doc1.addPage([595.28, 841.89]);
  p1.drawText('QUARTERLY LOGISTICS REPORT', { x: 48, y: 780, size: 20, font: hFont, color: rgb(0.1, 0.1, 0.2) });
  p1.drawText('Executive Summary', { x: 48, y: 740, size: 14, font: hFont });
  p1.drawText('All warehouse recall shipments completed within SLA targets across regional hubs.', { x: 48, y: 712, size: 11, font: rFont });
  p1.drawText('- Safexpress multi-box scanning accuracy reached 99.8 percent.', { x: 48, y: 690, size: 11, font: rFont });
  p1.drawText('- BlueDart automated docket matching reduced manual sorting time.', { x: 48, y: 672, size: 11, font: rFont });
  const textBasedPdf = await doc1.save();

  // 2. Scanned image-only PDF (PNG page, zero text layer)
  const doc2 = await PDFDocument.create();
  const scanPng = await doc2.embedPng(TINY_PNG);
  const p2 = doc2.addPage([595.28, 841.89]);
  p2.drawImage(scanPng, { x: 0, y: 0, width: 595.28, height: 841.89 });
  const scannedImageOnlyPdf = await doc2.save();

  // 3. Multi-page PDF (6 pages for booklet, split, compare)
  const doc3 = await PDFDocument.create();
  const f3 = await doc3.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 6; i++) {
    const pg = doc3.addPage([595.28, 841.89]);
    pg.drawText(`Multi-Page Document — Page ${i} of 6`, { x: 50, y: 780, size: 14, font: f3 });
    pg.drawText(`Section ${i}: Verified dispatch manifest docket #D-${1000 + i}`, { x: 50, y: 740, size: 11, font: f3 });
  }
  const multiPagePdf = await doc3.save();

  // 4. Embedded-image PDF (valid PNG + JPEG + vector text)
  const doc4 = await PDFDocument.create();
  const f4 = await doc4.embedFont(StandardFonts.Helvetica);
  const embPng = await doc4.embedPng(TINY_PNG);
  const embJpg = await doc4.embedJpg(TINY_JPG);
  const p4 = doc4.addPage([595.28, 841.89]);
  p4.drawText('Embedded Media Specimen', { x: 48, y: 790, size: 16, font: f4 });
  p4.drawImage(embPng, { x: 48, y: 600, width: 120, height: 120 });
  p4.drawImage(embJpg, { x: 200, y: 600, width: 120, height: 120 });
  const embeddedImagesPdf = await doc4.save();

  // 5. Tabular PDF (multi-column numeric invoice/manifest grid)
  const doc5 = await PDFDocument.create();
  const f5 = await doc5.embedFont(StandardFonts.Helvetica);
  const p5 = doc5.addPage([595.28, 841.89]);
  const rows = [
    ['Docket', 'Vendor', 'Boxes', 'Amount'],
    ['SFX-101', 'Safexpress', '5', '1250.50'],
    ['BLD-202', 'BlueDart', '12', '3400.00'],
    ['SFX-303', 'Safexpress', '3', '890.25'],
  ];
  const colsX = [50, 170, 310, 420];
  rows.forEach((r, rIdx) => {
    const y = 760 - rIdx * 24;
    r.forEach((cell, cIdx) => p5.drawText(cell, { x: colsX[cIdx], y, size: 11, font: f5 }));
  });
  const tabularPdf = await doc5.save();

  // 6. Mixed-page-size PDF (A4 portrait + Letter landscape + Legal portrait)
  const doc6 = await PDFDocument.create();
  const f6 = await doc6.embedFont(StandardFonts.Helvetica);
  doc6.addPage([595.28, 841.89]).drawText('Page 1 A4 Portrait', { x: 40, y: 780, size: 12, font: f6 });
  doc6.addPage([792, 612]).drawText('Page 2 Letter Landscape', { x: 40, y: 560, size: 12, font: f6 });
  doc6.addPage([612, 1008]).drawText('Page 3 Legal Portrait', { x: 40, y: 950, size: 12, font: f6 });
  const mixedSizesPdf = await doc6.save();

  // 7. Password-protected PDF
  const protectedPdf = await protectPdfWithPassword(pdfLib, textBasedPdf, {
    userPassword: 'open-secret-2026',
    ownerPassword: 'owner-secret-2026',
    allowPrint: true,
    allowCopy: false,
    allowModify: false,
    allowAnnotate: false,
    allowFillForms: true,
  });

  // 8. AcroForm PDF (text + checkbox + dropdown + /FT /Sig digital signature field)
  const doc8 = await PDFDocument.create();
  const p8 = doc8.addPage([595.28, 841.89]);
  const form8 = doc8.getForm();
  const tf = form8.createTextField('employee_name');
  tf.setText('Asha Verma');
  tf.addToPage(p8, { x: 50, y: 720, width: 200, height: 24 });
  const cb = form8.createCheckBox('approved_flag');
  cb.addToPage(p8, { x: 50, y: 680, width: 18, height: 18 });
  const dd = form8.createDropdown('vendor_choice');
  dd.addOptions(['Safexpress', 'BlueDart', 'Other']);
  dd.select('Safexpress');
  dd.addToPage(p8, { x: 50, y: 630, width: 180, height: 24 });
  // Attach a structural /FT /Sig signature dictionary for audit inspection testing
  const sigValDict = doc8.context.obj({
    Type: PDFName.of('Sig'),
    Filter: PDFName.of('Adobe.PPKLite'),
    SubFilter: PDFName.of('adbe.pkcs7.detached'),
    Name: PDFString.of('Compliance Officer'),
    Reason: PDFString.of('Approved for dispatch'),
    ByteRange: [0, 10, 20, 30],
  });
  const sigFieldDict = doc8.context.obj({
    FT: PDFName.of('Sig'),
    T: PDFString.of('officer_signature'),
    V: doc8.context.register(sigValDict),
  });
  const sigRef = doc8.context.register(sigFieldDict);
  const acroDict = doc8.catalog.lookup(PDFName.of('AcroForm'));
  const fieldsArr = acroDict?.lookup?.(PDFName.of('Fields'));
  if (fieldsArr instanceof PDFArray) fieldsArr.push(sigRef);
  const acroFormPdf = await doc8.save();

  // 9. Annotated / JavaScript-tainted / Attachment-bearing PDF
  const doc9 = await PDFDocument.create();
  doc9.setTitle('Confidential Tainted Specimen');
  doc9.setAuthor('Internal Audit');
  doc9.setSubject('Contains JS, Link & Attachment');
  const f9 = await doc9.embedFont(StandardFonts.Helvetica);
  const p9 = doc9.addPage([595.28, 841.89]);
  p9.drawText('TOP SECRET ACCOUNT NUMBER: 9999-8888-7777', { x: 48, y: 740, size: 13, font: f9 });
  await doc9.attach(new Uint8Array(Buffer.from('secret-csv,123\n')), 'hidden-data.csv', {
    mimeType: 'text/csv',
    description: 'Embedded secret CSV',
  });
  // Inject /OpenAction JavaScript action
  const jsAction = doc9.context.obj({
    Type: PDFName.of('Action'),
    S: PDFName.of('JavaScript'),
    JS: PDFString.of('app.alert("demo");'),
  });
  doc9.catalog.set(PDFName.of('OpenAction'), doc9.context.register(jsAction));
  // Inject /Link URI annotation on page 1
  const uriAction = doc9.context.obj({
    Type: PDFName.of('Action'),
    S: PDFName.of('URI'),
    URI: PDFString.of('https://example.org/audit-track'),
  });
  const linkAnnot = doc9.context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Link'),
    Rect: [48, 700, 250, 720],
    A: doc9.context.register(uriAction),
  });
  p9.node.set(PDFName.of('Annots'), doc9.context.obj([doc9.context.register(linkAnnot)]));
  const taintedPdf = await doc9.save();

  // 10. Large 40-page PDF (performance & scale test)
  const doc10 = await PDFDocument.create();
  const f10 = await doc10.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 40; i++) {
    const pg = doc10.addPage([595.28, 841.89]);
    pg.drawText(`Large Corpus Document — Page ${i} / 40`, { x: 48, y: 780, size: 13, font: f10 });
    pg.drawText(`Batch Manifest Record #${10000 + i} · Verified Local Engine Performance`, { x: 48, y: 750, size: 10, font: f10 });
  }
  const large40PagePdf = await doc10.save();

  return {
    textBasedPdf,
    scannedImageOnlyPdf,
    multiPagePdf,
    embeddedImagesPdf,
    tabularPdf,
    mixedSizesPdf,
    protectedPdf,
    acroFormPdf,
    taintedPdf,
    large40PagePdf,
  };
}

let corpusPromise = null;
const getCorpus = () => (corpusPromise ||= buildTenDocumentCorpus());

// =============================================================================
// TESTS AGAINST ALL 10 REPRESENTATIVE PDFs
// =============================================================================

test('Corpus integrity: all 10 representative PDFs validate cleanly', async () => {
  const c = await getCorpus();
  assert.equal(Object.keys(c).length, 10);

  for (const [name, bytes] of Object.entries(c)) {
    const hdr = validatePdfHeader(bytes);
    assert.equal(hdr.ok, true, `${name} should have a valid %PDF header`);
    const v = await verifyPdfBytesIntegrity(pdfLib, bytes);
    assert.equal(v.ok, true, `${name} should pass PDFDocument integrity load`);
    assert.ok(v.pageCount >= 1, `${name} should have >= 1 page`);
  }
  const invalid = validatePdfHeader(new Uint8Array([1, 2, 3, 4]));
  assert.equal(invalid.ok, false);
  assert.match(normalizePdfError({ name: 'PasswordException' }), /password/i);
});

test('Reader engine: Fit-Width/Fit-Page zoom + cross-page text search via PDF.js', async () => {
  const { multiPagePdf } = await getCorpus();
  const zW = computeFitZoom(900, 700, 595.28, 841.89, 'fit-width', 40);
  const zP = computeFitZoom(900, 700, 595.28, 841.89, 'fit-page', 40);
  assert.ok(zW > zP && zW > 1.2 && zP < 1.0);

  const task = pdfJs.getDocument({ data: multiPagePdf.slice() });
  const doc = await task.promise;
  try {
    const cache = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      cache.push({ pageNumber: p, items: tc.items });
    }
    const matches = searchPageTextItems(cache, 'docket #D-100');
    assert.equal(matches.length, 6);
    assert.equal(matches[0].pageNumber, 1);
    assert.equal(matches[5].pageNumber, 6);
  } finally {
    await task.destroy();
  }
});

test('Page engine: Legal normalization on mixed-size PDF & Saddle-Stitch Booklet 2-Up imposition', async () => {
  const { mixedSizesPdf, multiPagePdf } = await getCorpus();

  // Normalize mixed A4/Letter-landscape/Legal -> uniform Legal Portrait
  const norm = await resizePdfPages(pdfLib, mixedSizesPdf, 'Legal', { autoOrientation: false });
  assert.equal(norm.pageCount, 3);
  const normProps = await inspectPdfValidationAndAccessibility(pdfLib, norm.bytes);
  assert.equal(normProps.hasMixedPageSizes, false);
  assert.equal(normProps.uniqueSizes[0].dim, '612×1008 pt');

  // 6-page PDF -> padded to 8 -> 4 landscape spreads with exact saddle-stitch order
  const bk = await createBookletPdf(pdfLib, multiPagePdf, { sheetSize: 'A4' });
  assert.equal(bk.sourcePages, 6);
  assert.equal(bk.paddedPages, 8);
  assert.equal(bk.sheetCount, 4);
  assert.deepEqual(bk.spreadOrder, [
    [null, 1],
    [2, null],
    [6, 3],
    [4, 5],
  ]);
  const bkVerify = await verifyPdfBytesIntegrity(pdfLib, bk.bytes);
  assert.equal(bkVerify.pageCount, 4);
});

test('Edit engine: strike-through, custom font family & alignment annotations burn cleanly', async () => {
  const { textBasedPdf } = await getCorpus();
  const overlaid = await addTextOverlayToPdf(pdfLib, textBasedPdf, {
    text: 'REVIEWED BY QA',
    fontFamily: 'times',
    align: 'center',
    bold: true,
    fontSize: 16,
  });
  const annotated = await applyVisualAnnotationsToPdf(pdfLib, overlaid, [
    { pageIndex: 0, type: 'strike', x1: 0.1, y1: 0.25, x2: 0.6, y2: 0.25, color: '#dc2626' },
    { pageIndex: 0, type: 'text', x: 0.15, y: 0.4, text: 'Courier Alignment Note', fontFamily: 'courier', fontSize: 12, align: 'left', color: '#1d4ed8' },
    { pageIndex: 0, type: 'stamp', x: 0.6, y: 0.1, text: 'VERIFIED', color: '#16a34a' },
  ]);
  const task = pdfJs.getDocument({ data: annotated.slice() });
  const doc = await task.promise;
  try {
    const tc = await (await doc.getPage(1)).getTextContent();
    const txt = tc.items.map((i) => i.str).join(' ');
    assert.match(txt, /REVIEWED BY QA/);
    assert.match(txt, /Courier Alignment Note/);
    assert.match(txt, /VERIFIED/);
  } finally {
    await task.destroy();
  }
});

test('Conversion engine: PDF→DOCX, PDF→PPTX (valid OOXML), and tabular PDF→XLSX', async () => {
  const { textBasedPdf, tabularPdf } = await getCorpus();

  const textTask = pdfJs.getDocument({ data: textBasedPdf.slice() });
  const textDoc = await textTask.promise;
  try {
    const tc = await (await textDoc.getPage(1)).getTextContent();
    const blocks = extractStructuredBlocksFromPdfItems(tc.items);
    assert.ok(blocks.length >= 3, 'Should extract headings, paragraph & bullet blocks');

    // PDF -> DOCX
    const docxBytes = await buildDocxFromPdfPages(docxLib, [{ blocks, images: [] }], 'Logistics Report');
    const docxZip = await JSZip.loadAsync(docxBytes);
    assert.ok(docxZip.file('word/document.xml'), 'DOCX must contain word/document.xml');
    const docXml = await docxZip.file('word/document.xml').async('string');
    assert.match(docXml, /QUARTERLY LOGISTICS REPORT/);

    // PDF -> PPTX (native OpenXML)
    const { bytes: pptxBytes, slideCount } = await buildPptxFromPdfPages(
      JSZip,
      [{ blocks, imageBytes: TINY_PNG, imageMime: 'image/png' }],
      'Logistics Deck'
    );
    assert.equal(slideCount, 1);
    const pptxZip = await JSZip.loadAsync(pptxBytes);
    assert.ok(pptxZip.file('[Content_Types].xml'));
    assert.ok(pptxZip.file('ppt/presentation.xml'));
    assert.ok(pptxZip.file('ppt/slides/slide1.xml'));
    assert.ok(pptxZip.file('ppt/media/slide_1.png'));
    const slideXml = await pptxZip.file('ppt/slides/slide1.xml').async('string');
    assert.match(slideXml, /QUARTERLY LOGISTICS REPORT/);
  } finally {
    await textTask.destroy();
  }

  // Tabular PDF -> coordinate-clustered rows with numeric parsing
  const tabTask = pdfJs.getDocument({ data: tabularPdf.slice() });
  const tabDoc = await tabTask.promise;
  try {
    const tc = await (await tabDoc.getPage(1)).getTextContent();
    const rows = tableRowsFromTextItems(tc.items, 4, { parseNumbers: true });
    assert.equal(rows.length, 4);
    assert.equal(rows[0][0], 'Docket');
    assert.equal(rows[1][2], 5);
    assert.equal(rows[1][3], 1250.5);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Page_1');
    const xlsxBytes = new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
    assert.ok(xlsxBytes.byteLength > 1000);
  } finally {
    await tabTask.destroy();
  }
});

test('OCR intelligence: scanned-PDF auto-detection, Otsu preprocessing, confidence summary & verified Searchable PDF', async () => {
  const { textBasedPdf, scannedImageOnlyPdf } = await getCorpus();

  const tText = pdfJs.getDocument({ data: textBasedPdf.slice() });
  const tScan = pdfJs.getDocument({ data: scannedImageOnlyPdf.slice() });
  const dText = await tText.promise;
  const dScan = await tScan.promise;
  try {
    const resDigital = await detectScannedPdfPages(pdfJs, dText);
    assert.equal(resDigital.classification, 'digital');
    assert.equal(resDigital.isLikelyScanned, false);

    const resScanned = await detectScannedPdfPages(pdfJs, dScan);
    assert.equal(resScanned.classification, 'scanned');
    assert.equal(resScanned.isLikelyScanned, true);
  } finally {
    await tText.destroy();
    await tScan.destroy();
  }

  // Preprocessing: grayscale + contrast stretch + Otsu adaptive binarization
  const rgba = new Uint8ClampedArray([
    40, 42, 44, 255,   // dark ink
    50, 48, 52, 255,   // dark ink
    210, 212, 208, 255, // paper
    220, 218, 222, 255, // paper
  ]);
  const prep = preprocessRgbaForOcr(rgba, 2, 2, { binarize: true, contrastBoost: true });
  assert.ok(prep.threshold !== null && prep.threshold > 0 && prep.threshold < 255);
  assert.equal(prep.rgba[0], 0);     // dark ink -> pure black
  assert.equal(prep.rgba[8], 255);   // paper -> pure white

  // Confidence summary
  const conf = summarizeOcrConfidence([
    { pageNumber: 1, confidence: 92, words: [{ text: 'INVOICE', confidence: 96 }, { text: '1234', confidence: 58 }] },
    { pageNumber: 2, confidence: 86, words: [{ text: 'TOTAL', confidence: 90 }] },
  ]);
  assert.equal(conf.avgConfidence, 89);
  assert.equal(conf.rating, 'high');
  assert.equal(conf.lowConfidenceWords, 1);
  assert.equal(conf.totalWords, 3);

  // Searchable PDF creation + PDF.js text-layer verification
  const searchable = await buildSearchablePdfFromOcr(pdfLib, [
    {
      imageBytes: TINY_PNG,
      imageMime: 'image/png',
      widthPt: 595,
      heightPt: 842,
      imageWidthPx: 1000,
      imageHeightPx: 1400,
      words: [
        { text: 'SAFEXPRESS', x0: 100, y0: 100, x1: 300, y1: 140 },
        { text: 'DOCKET-9001', x0: 320, y0: 100, x1: 540, y1: 140 },
      ],
    },
  ]);
  assert.equal(searchable.pageCount, 1);
  assert.equal(searchable.embeddedWordCount, 2);

  const verifyTask = pdfJs.getDocument({ data: searchable.bytes.slice() });
  const verifyDoc = await verifyTask.promise;
  try {
    const tc = await (await verifyDoc.getPage(1)).getTextContent();
    const extracted = tc.items.map((i) => i.str).join(' ');
    assert.match(extracted, /SAFEXPRESS/);
    assert.match(extracted, /DOCKET-9001/);
  } finally {
    await verifyTask.destroy();
  }
});

test('Security & Privacy: audit detects JS/attachments/links/signatures; Deep Sanitize & Verified Permanent Redaction remove 100% of remnants', async () => {
  const { taintedPdf, acroFormPdf, protectedPdf } = await getCorpus();

  // 1. Audit tainted PDF
  const auditTainted = await inspectPdfRemnants(pdfLib, taintedPdf);
  assert.ok(auditTainted.javascriptCount >= 1, 'Should detect /JavaScript');
  assert.equal(auditTainted.hasOpenAction, true, 'Should detect /OpenAction');
  assert.equal(auditTainted.attachmentCount, 1, 'Should detect embedded CSV attachment');
  assert.equal(auditTainted.annotationCount, 1, 'Should detect link annotation');
  assert.equal(auditTainted.linkCount, 1, 'Should classify /Link annotation');
  assert.ok(auditTainted.externalUrls.includes('https://example.org/audit-track'));
  assert.ok(auditTainted.metadataFields.includes('Title'));

  // 2. Audit AcroForm PDF with /FT /Sig signature field
  const auditSig = await inspectPdfRemnants(pdfLib, acroFormPdf);
  assert.equal(auditSig.signatureFields.length, 1);
  assert.equal(auditSig.signatureFields[0].isSigned, true);
  assert.equal(auditSig.signatureFields[0].signer, 'Compliance Officer');
  assert.equal(auditSig.signatureFields[0].hasByteRange, true);

  // 3. Deep Privacy Sanitization removes JS, OpenAction, attachments, links & metadata
  const sanitized = await sanitizePdfDocument(pdfLib, taintedPdf);
  assert.equal(sanitized.after.javascriptCount, 0);
  assert.equal(sanitized.after.hasOpenAction, false);
  assert.equal(sanitized.after.attachmentCount, 0);
  assert.equal(sanitized.after.annotationCount, 0);
  assert.equal(sanitized.after.metadataFields.length, 0);

  // 4. Verified Permanent Raster Redaction (0 text chars + 0 JS + 0 attachments + black pixel check)
  const w = 40, h = 40;
  const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
  // Burn solid black box on region x:0.1..0.8, y:0.1..0.5
  for (let y = 4; y <= 20; y++) {
    for (let x = 4; x <= 32; x++) {
      const o = (y * w + x) * 4;
      rgba[o] = 0; rgba[o + 1] = 0; rgba[o + 2] = 0; rgba[o + 3] = 255;
    }
  }
  const pixCheck = verifyRedactedCanvasBoxes(rgba, w, h, [{ x: 0.1, y: 0.1, w: 0.7, h: 0.4 }]);
  assert.equal(pixCheck.ok, true);

  const pageMap = new Map([[0, { pngBytes: TINY_PNG, widthPt: 595.28, heightPt: 841.89 }]]);
  const redacted = await applyPermanentRasterRedaction(pdfLib, taintedPdf, pageMap, {
    stripRemnants: true,
    stripAllPageAnnotations: true,
  });
  const verifyRes = await verifyRedactedPdfOutput({
    pdfLib,
    pdfJs,
    bytes: redacted.bytes,
    redactedPages: redacted.redactedPages,
    pixelChecks: [{ pageNumber: 1, ...pixCheck }],
  });
  assert.equal(verifyRes.ok, true, `Redaction verification failed: ${verifyRes.reasons.join('; ')}`);
  assert.equal(verifyRes.residualChars, 0);

  // 5. Password protection & unlock roundtrip
  const unlocked = await unlockPdfWithPassword(pdfLib, protectedPdf, 'open-secret-2026');
  assert.equal(unlocked.pageCount, 1);
  await assert.rejects(() => unlockPdfWithPassword(pdfLib, protectedPdf, 'wrong-pw'));
});

test('Forms engine: inspect signature/text/checkbox/dropdown, add dropdown field & flatten', async () => {
  const { acroFormPdf } = await getCorpus();
  const fields = await getPdfFormFields(pdfLib, acroFormPdf);
  assert.ok(fields.some((f) => f.name === 'employee_name' && f.type === 'text'));
  assert.ok(fields.some((f) => f.name === 'approved_flag' && f.type === 'checkbox'));
  assert.ok(fields.some((f) => f.name === 'vendor_choice' && f.type === 'select'));

  const withDropdown = await addBasicFormField(pdfLib, acroFormPdf, {
    name: 'priority_level',
    fieldType: 'dropdown',
    options: 'High, Normal, Low',
    pageNum: 1,
    x: 60,
    yFromTop: 260,
  });
  const updatedFields = await getPdfFormFields(pdfLib, withDropdown);
  const dd = updatedFields.find((f) => f.name === 'priority_level');
  assert.ok(dd && dd.type === 'select');
  assert.deepEqual(dd.options, ['High', 'Normal', 'Low']);

  const flattened = await fillAndOptionallyFlattenForm(
    pdfLib,
    withDropdown,
    { employee_name: 'Ravi Kumar', approved_flag: true, priority_level: 'High' },
    true
  );
  const afterFlatten = await getPdfFormFields(pdfLib, flattened);
  assert.equal(afterFlatten.length, 0);
});

test('Validation, Accessibility, LCS Diff, Visual Heatmap & 40-Page Optimization/Repair performance', async () => {
  const { mixedSizesPdf, embeddedImagesPdf, large40PagePdf } = await getCorpus();

  // 1. Properties & PDF/UA Accessibility Inspection
  const props = await inspectPdfValidationAndAccessibility(pdfLib, mixedSizesPdf);
  assert.equal(props.pageCount, 3);
  assert.equal(props.hasMixedPageSizes, true);
  assert.equal(props.portraitCount, 2);
  assert.equal(props.landscapeCount, 1);
  assert.ok(props.fonts.length >= 1);
  assert.equal(props.accessibility.checks.length, 5);
  assert.equal(props.accessibility.isTagged, false);

  // 2. Order-preserving LCS line diff
  const diff = comparePdfTextLines('Line A\nLine B\nLine C', 'Line A\nLine B modified\nLine C\nLine D');
  assert.equal(diff.isIdentical, false);
  assert.equal(diff.unchanged, 2);
  assert.equal(diff.removed, 1);
  assert.equal(diff.added, 2);

  // 3. Visual Diff Heatmap RGBA
  const imgA = new Uint8ClampedArray([255, 255, 255, 255, 100, 100, 100, 255]);
  const imgB = new Uint8ClampedArray([255, 255, 255, 255, 10, 10, 10, 255]);
  const vis = computeVisualDiffRgba(imgA, imgB, 2, 1, 30);
  assert.equal(vis.diffPixels, 1);
  assert.equal(vis.diffPercent, 50);
  assert.equal(vis.rgba[4], 220); // crimson highlight on changed pixel

  // 4. Embedded-image PDF image-only optimizer inspects JPEGs without corrupting text
  const imgOpt = await imageOnlyOptimizePdf(pdfLib, embeddedImagesPdf, async () => null);
  assert.equal(imgOpt.inspectedImages, 1);
  const imgOptVerify = await verifyPdfBytesIntegrity(pdfLib, imgOpt.bytes);
  assert.equal(imgOptVerify.ok, true);

  // 5. Large 40-page PDF lossless optimize & repair performance benchmark
  const t0 = performance.now();
  const opt40 = await losslessOptimizePdf(pdfLib, large40PagePdf);
  const rep40 = await repairPdfBuffer(pdfLib, large40PagePdf);
  const elapsedMs = performance.now() - t0;

  assert.equal(opt40.pageCount, 40);
  assert.equal(opt40.isSmaller, opt40.compressedSize < opt40.originalSize);
  assert.equal(rep40.pageCount, 40);
  assert.ok(elapsedMs < 5000, `40-page optimize+repair should complete quickly (took ${elapsedMs.toFixed(0)}ms)`);
});

test('Studio engines: dual-page spreads, dual-page fit zoom, highlight opacity, filled shapes & rotated images', async () => {
  const { textBasedPdf } = await getCorpus();

  // Dual-page spreads (2-Up): pairs pages cleanly including trailing single odd page
  assert.deepEqual(computeDualPagePairs(0), []);
  assert.deepEqual(computeDualPagePairs(1), [[1]]);
  assert.deepEqual(computeDualPagePairs(4), [[1, 2], [3, 4]]);
  assert.deepEqual(computeDualPagePairs(5), [[1, 2], [3, 4], [5]]);

  // Dual-page Fit-Width zoom fits 2 side-by-side pages + gap inside viewport
  const singleFit = computeFitZoom(1200, 800, 595.28, 841.89, 'fit-width', 40);
  const dualFit = computeFitZoom(1200, 800, 595.28, 841.89, 'fit-width', 40, { dualPage: true, gap: 20 });
  assert.ok(dualFit > 0.8 && dualFit < singleFit * 0.55, `dualFit (${dualFit}) should be roughly half of singleFit (${singleFit})`);

  // Visual annotations with highlight opacity, squiggly underline, clickable URI link, filled shapes & rotated PNG overlay
  const out = await applyVisualAnnotationsToPdf(pdfLib, textBasedPdf, [
    { pageIndex: 0, type: 'highlight', x: 0.08, y: 0.1, w: 0.45, h: 0.04, color: '#fde047', opacity: 0.42 },
    { pageIndex: 0, type: 'squiggly', x1: 0.08, y1: 0.16, x2: 0.52, y2: 0.16, color: '#dc2626', lineWidth: 2 },
    { pageIndex: 0, type: 'link', x: 0.08, y: 0.18, w: 0.32, h: 0.04, url: 'https://example.org/docs', color: '#2563eb' },
    { pageIndex: 0, type: 'rect', x: 0.1, y: 0.25, w: 0.3, h: 0.12, color: '#2563eb', fillColor: '#dbeafe', fillOpacity: 0.3, lineWidth: 2 },
    { pageIndex: 0, type: 'circle', x: 0.55, y: 0.25, w: 0.2, h: 0.14, color: '#16a34a', fillColor: '#dcfce7', fillOpacity: 0.35, lineWidth: 2 },
    { pageIndex: 0, type: 'image', x: 0.2, y: 0.5, w: 0.22, h: 0.15, bytes: TINY_PNG, mime: 'image/png', rotation: 15 },
  ]);
  const verify = await verifyPdfBytesIntegrity(pdfLib, out);
  assert.equal(verify.ok, true);
  assert.equal(verify.pageCount, 1);

  // Verify real PDF /Subtype /Link + /URI annotation dictionary is embedded
  const remnants = await inspectPdfRemnants(pdfLib, out);
  assert.ok(remnants.linkCount >= 1, `Expected >= 1 embedded PDF link annotation, got ${remnants.linkCount}`);
  assert.ok(
    remnants.externalUrls.some((u) => u.includes('https://example.org/docs')),
    `Expected https://example.org/docs in externalUrls (${JSON.stringify(remnants.externalUrls)})`
  );
});

// =============================================================================
// PROJECT PHOENIX ENGINE TESTS
// =============================================================================

test('Phoenix Intelligence Engine: headings outline, deterministic patterns + Luhn + evidence boxes, cross-doc search, local Q&A & CSV', async () => {
  const { textBasedPdf } = await getCorpus();

  // Luhn check validation
  assert.equal(passesLuhnCheck('4532 0151 1283 0366'), true);
  assert.equal(passesLuhnCheck('4532 0151 1283 0367'), false);
  assert.equal(passesLuhnCheck('12345'), false);

  // Extract headings outline from real PDF.js text items
  const task = pdfJs.getDocument({ data: textBasedPdf.slice() });
  const doc = await task.promise;
  try {
    const p1 = await doc.getPage(1);
    const tc = await p1.getTextContent();
    const outline = extractDocumentOutlineFromHeadings([{ pageNumber: 1, items: tc.items }]);
    assert.ok(outline.length >= 1, 'Should extract at least one heading from report');
    assert.match(outline[0].title, /QUARTERLY LOGISTICS REPORT/i);
  } finally {
    await task.destroy();
  }

  // Pattern detection with normalized bounding boxes & Luhn distinction
  const syntheticPages = [
    {
      pageNumber: 1,
      widthPt: 595,
      heightPt: 842,
      text: 'Contact ops@example.com or +1 (415) 555-0199 before 2026-04-15. Tax PAN ABCDE1234F, SSN 123-45-6789, Card 4532-0151-1283-0366.',
      items: [
        { str: 'Contact ops@example.com or +1 (415) 555-0199', transform: [11, 0, 0, 11, 48, 720], width: 280 },
        { str: 'before 2026-04-15. Tax PAN ABCDE1234F, SSN 123-45-6789', transform: [11, 0, 0, 11, 48, 690], width: 310 },
        { str: 'Card 4532-0151-1283-0366.', transform: [11, 0, 0, 11, 48, 660], width: 160 },
      ],
    },
  ];
  const patterns = extractPatternsWithEvidence(syntheticPages);
  assert.ok(patterns.some((p) => p.category === 'email' && p.value === 'ops@example.com' && p.normBox));
  assert.ok(patterns.some((p) => p.category === 'phone' && p.value.includes('555-0199')));
  assert.ok(patterns.some((p) => p.category === 'date' && p.value === '2026-04-15'));
  assert.ok(patterns.some((p) => p.category === 'id_number' && p.value.includes('ABCDE1234F')));
  assert.ok(patterns.some((p) => p.category === 'id_number' && p.value.includes('123-45-6789')));
  const cardPat = patterns.find((p) => p.category === 'account' && p.luhnValid);
  assert.ok(cardPat, 'Should detect Luhn-valid payment card sequence');

  // CSV export
  const csv = buildIntelligenceCsv(patterns);
  assert.match(csv, /^ID,Category,Type,Value,Page,Evidence Snippet/);
  assert.match(csv, /ops@example\.com/);

  // Cross-document index, search & transparent Local Search-and-Extract Q&A
  const docs = [
    { id: 'd1', name: 'Alpha.pdf', pages: [{ pageNumber: 1, text: 'Safexpress warehouse SLA target is 99.8 percent across regional hubs.' }] },
    { id: 'd2', name: 'Beta.pdf', pages: [{ pageNumber: 2, text: 'BlueDart dispatch billing settlement occurs every Friday morning.' }] },
  ];
  const idx = buildDocumentIndex(docs);
  assert.ok(idx.totalWords >= 12);
  assert.ok(idx.topTerms.some((t) => t.term === 'safexpress'));

  const hits = searchAcrossDocuments(docs, 'BlueDart');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].docName, 'Beta.pdf');
  assert.equal(hits[0].pageNumber, 2);

  const qa = answerLocalDocumentQuestion(docs, 'What is the Safexpress SLA target?');
  assert.equal(qa.mode, 'local_search_extract');
  assert.match(qa.disclaimer, /no generative LLM|no external AI/i);
  assert.ok(qa.evidence.length >= 1);
  assert.equal(qa.evidence[0].docName, 'Alpha.pdf');
  assert.equal(qa.evidence[0].pageNumber, 1);
});

test('Phoenix Workflow & Batch Engine: step validation, chained multi-step execution, sequential queue isolation & cancellation', async () => {
  const { textBasedPdf, multiPagePdf } = await getCorpus();

  assert.ok(WORKFLOW_STEP_CATALOG.length >= 14, 'WORKFLOW_STEP_CATALOG must include all 14 PDF workflow operations');

  // Validation catches empty workflow, empty watermark text, and protect-not-last
  assert.equal(validateWorkflowSteps([]).valid, false);
  assert.equal(validateWorkflowSteps([{ type: 'watermark', config: { text: '' } }]).valid, false);
  const protNotLast = validateWorkflowSteps([
    { type: 'protect', config: { userPassword: 'secret' } },
    { type: 'rotate', config: { degrees: 90 } },
  ]);
  assert.equal(protNotLast.valid, false);
  assert.match(protNotLast.errors[0], /final step/i);

  // Execute real 5-step chained workflow
  const progressEvents = [];
  const res = await executeWorkflowOnPdf(
    pdfLib,
    multiPagePdf,
    [
      { type: 'rotate', config: { degrees: 90 } },
      { type: 'page_numbers', config: { position: 'bottom-center', prefix: 'Pg ' } },
      { type: 'watermark', config: { text: 'PHOENIX QA', opacity: 0.2 } },
      { type: 'strip_metadata', config: {} },
      { type: 'compress_lossless', config: {} },
    ],
    { onStepProgress: (ev) => progressEvents.push(ev) }
  );
  assert.equal(res.pageCount, 6);
  assert.equal(res.stepResults.length, 5);
  assert.ok(progressEvents.length === 10); // running + done per step
  const verified = await verifyPdfBytesIntegrity(pdfLib, res.bytes);
  assert.equal(verified.ok, true);

  // Sequential batch queue isolates bad items without crashing good ones
  const queueItems = [
    { name: 'good-1.pdf', bytes: textBasedPdf, status: 'pending', progress: 0 },
    { name: 'bad-corrupt.pdf', bytes: new Uint8Array([0, 1, 2]), status: 'pending', progress: 0 },
    { name: 'good-2.pdf', bytes: multiPagePdf, status: 'pending', progress: 0 },
  ];
  const summary = await runSequentialBatchQueue(
    queueItems,
    async (item) => {
      const hdr = validatePdfHeader(item.bytes);
      if (!hdr.ok) throw new Error(hdr.error);
      const opt = await losslessOptimizePdf(pdfLib, item.bytes);
      return { bytes: opt.bytes, outputName: `out-${item.name}` };
    },
    { yieldFn: async () => {} }
  );
  assert.equal(summary.completed, 2);
  assert.equal(summary.failed, 1);
  assert.equal(queueItems[0].status, 'done');
  assert.equal(queueItems[1].status, 'error');
  assert.equal(queueItems[2].status, 'done');

  // Cancellation stops remaining queue items safely
  let cancelFlag = false;
  const cancelItems = [
    { name: 'a.pdf', status: 'pending' },
    { name: 'b.pdf', status: 'pending' },
  ];
  const cancelSummary = await runSequentialBatchQueue(
    cancelItems,
    async () => {
      cancelFlag = true;
      return { bytes: textBasedPdf };
    },
    { isCancelled: () => cancelFlag, yieldFn: async () => {} }
  );
  assert.ok(cancelSummary.cancelled >= 1);
});

test('Phoenix Scan Enhancement Engine: auto-deskew estimation, crop, 90-deg rotate, background cleanup, median denoise & adaptive/Otsu threshold', () => {
  // Build synthetic 32x24 scan image with dark horizontal text stripe and gray shadow gradient
  const w = 32, h = 24;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const isInk = (y === 8 || y === 15) && x >= 4 && x <= 27;
      const val = isInk ? 25 : Math.min(245, 190 + Math.round((x / w) * 45));
      rgba[p] = val; rgba[p + 1] = val; rgba[p + 2] = val; rgba[p + 3] = 255;
    }
  }

  const angle = estimateDeskewAngle(rgba, w, h);
  assert.ok(Number.isFinite(angle) && Math.abs(angle) <= 10);

  // Rotate 90 + crop + background cleanup + denoise + Otsu
  const enhOtsu = enhanceScanRgba(rgba, w, h, {
    cropLeftPct: 5,
    cropRightPct: 5,
    rotateDeg: 90,
    backgroundCleanup: true,
    noiseReduction: true,
    contrastBoost: true,
    thresholdMode: 'otsu',
  });
  assert.ok(enhOtsu.width > 0 && enhOtsu.height > 0);
  assert.equal(enhOtsu.rgba.length, enhOtsu.width * enhOtsu.height * 4);

  // Adaptive thresholding outputs pure 0 / 255 binarized channels
  const enhAdap = enhanceScanRgba(rgba, w, h, {
    backgroundCleanup: true,
    thresholdMode: 'adaptive',
  });
  assert.equal(enhAdap.width, w);
  assert.equal(enhAdap.height, h);
  for (let i = 0; i < enhAdap.rgba.length; i += 4) {
    assert.ok(enhAdap.rgba[i] === 0 || enhAdap.rgba[i] === 255);
  }
});

test('Phoenix Visual Forms Engine: multiline, radio group, date, required flag, /TU tooltip, live validation & tab order reorder', async () => {
  const { textBasedPdf } = await getCorpus();

  let bytes = await addBasicFormField(pdfLib, textBasedPdf, {
    name: 'comments_box',
    fieldType: 'multiline',
    required: true,
    tooltip: 'Reviewer Comments',
    pageNum: 1,
    x: 48,
    yFromTop: 120,
    width: 240,
    height: 64,
  });
  bytes = await addBasicFormField(pdfLib, bytes, {
    name: 'dispatch_date',
    fieldType: 'date',
    required: true,
    tooltip: 'Dispatch Date (YYYY-MM-DD)',
    pageNum: 1,
    x: 48,
    yFromTop: 210,
  });
  bytes = await addBasicFormField(pdfLib, bytes, {
    name: 'approval_radio',
    fieldType: 'radio',
    options: 'Approved, Rejected',
    tooltip: 'Approval Decision',
    pageNum: 1,
    x: 48,
    yFromTop: 260,
  });

  const fields = await getPdfFormFields(pdfLib, bytes);
  assert.equal(fields.length, 3);
  const ml = fields.find((f) => f.name === 'comments_box');
  const dt = fields.find((f) => f.name === 'dispatch_date');
  const rd = fields.find((f) => f.name === 'approval_radio');
  assert.equal(ml.type, 'multiline');
  assert.equal(ml.required, true);
  assert.equal(ml.tooltip, 'Reviewer Comments');
  assert.ok(ml.rect && ml.rect.width >= 200);
  assert.equal(dt.type, 'date');
  assert.equal(rd.type, 'radio');
  assert.deepEqual(rd.options, ['Approved', 'Rejected']);

  // Live validation catches missing required & invalid date format
  const badVal = validatePdfFormValues(fields, { comments_box: '', dispatch_date: '04/15/2026', approval_radio: 'Approved' });
  assert.equal(badVal.valid, false);
  assert.equal(badVal.errors.length, 2);

  const okVal = validatePdfFormValues(fields, { comments_box: 'All clear', dispatch_date: '2026-04-15', approval_radio: 'Approved' });
  assert.equal(okVal.valid, true);

  // Reorder tab order to dispatch_date -> approval_radio -> comments_box
  const reorderedBytes = await reorderPdfFormTabOrder(pdfLib, bytes, ['dispatch_date', 'approval_radio', 'comments_box']);
  const reordered = await getPdfFormFields(pdfLib, reorderedBytes);
  assert.deepEqual(reordered.map((f) => f.name), ['dispatch_date', 'approval_radio', 'comments_box']);
});

test('Phoenix 12-Check Preflight, Modified Diff Classification, Compare Markdown Report & Target-Size Optimization', async () => {
  const { textBasedPdf, large40PagePdf } = await getCorpus();

  // 12-check preflight & accessibility inspection
  const props = await inspectPdfValidationAndAccessibility(pdfLib, textBasedPdf);
  assert.equal(props.accessibility.preflightChecks.length, 12);
  const g = props.accessibility.grouped;
  assert.equal(g.passed.length + g.warnings.length + g.failed.length + g.manualReview.length, 12);
  assert.match(props.accessibility.certificationNote, /does NOT constitute formal PDF\/UA/i);

  // Compare text lines detects Modified ('mod') pairs and builds clean Markdown report
  const diff = comparePdfTextLines('Invoice #100\nTotal: $500\nPaid', 'Invoice #100\nTotal: $625\nPaid\nVerified');
  assert.equal(diff.modified, 1);
  assert.ok(diff.categorizedOps.some((o) => o.type === 'mod' && o.before === 'Total: $500' && o.after === 'Total: $625'));

  const md = buildComparisonReportMarkdown({
    nameA: 'Old.pdf',
    nameB: 'New.pdf',
    pagesA: 1,
    pagesB: 1,
    pages: [{ pageNumber: 1, textIdentical: false, added: diff.added, removed: diff.removed, modified: diff.modified, visualDiffPct: 4.2, categorizedOps: diff.categorizedOps }],
  });
  assert.match(md, /# PDF Comparison Report/);
  assert.match(md, /\*\*MODIFIED:\*\* `Total: \$500` → `Total: \$625`/);
  assert.match(md, /Visual Rendering Difference:\*\* 4\.2%/);

  // Target-Size Optimization (lossless + stripMetadata, never silently rasterizes when allowRaster=false)
  const targetRes = await targetSizeOptimizePdf(pdfLib, large40PagePdf, {
    targetBytes: 8192,
    stripMetadata: true,
    allowRaster: false,
  });
  assert.equal(targetRes.pageCount, 40);
  assert.equal(targetRes.preservesVectorText, true);
  assert.equal(typeof targetRes.metTarget, 'boolean');
  const vOpt = await verifyPdfBytesIntegrity(pdfLib, targetRes.bytes);
  assert.equal(vOpt.ok, true);
});

test('Existing PDF Text Editor: genuine content-stream replacement & deletion remove old text from PDF text layer without mutating original', async () => {
  const { textBasedPdf } = await getCorpus();
  const originalSnapshot = textBasedPdf.slice();

  // Extract editable text blocks using PDF.js
  const task1 = pdfJs.getDocument({ data: textBasedPdf.slice() });
  const jsDoc1 = await task1.promise;
  let blocks = [];
  try {
    const page1 = await jsDoc1.getPage(1);
    const vp1 = page1.getViewport({ scale: 1 });
    const extracted = await extractEditableTextBlocks(pdfJs, page1, vp1, { pageIndex: 0 });
    assert.equal(extracted.isScannedPage, false);
    assert.ok(extracted.blocks.length >= 4, `Expected >=4 editable text blocks, got ${extracted.blocks.length}`);
    blocks = extracted.blocks;
  } finally {
    await task1.destroy();
  }

  const summaryBlock = blocks.find((b) => /Executive Summary/i.test(b.text));
  const deleteBlock = blocks.find((b) => /BlueDart/i.test(b.text));
  assert.ok(summaryBlock, 'Should detect "Executive Summary" block');
  assert.ok(deleteBlock, 'Should detect "BlueDart" line block');

  const { bytes: editedBytes, summary } = await applyExistingTextEditsToPdf(pdfLib, textBasedPdf, [
    {
      ...summaryBlock,
      originalText: summaryBlock.text,
      newText: 'Operations Dispatch Overview',
      deleted: false,
      fontFamily: 'times',
      bold: true,
      italic: true,
      fontSize: 15,
      color: '#1d4ed8',
      align: 'left',
    },
    {
      ...deleteBlock,
      originalText: deleteBlock.text,
      newText: '',
      deleted: true,
    },
  ]);

  // Original buffer must remain byte-for-byte untouched
  assert.deepEqual(textBasedPdf, originalSnapshot, 'Original PDF bytes must never be mutated');
  assert.equal(summary.total, 2);
  assert.equal(summary.streamRewritten, 2, 'Both edits must rewrite actual PDF content streams (0 fallback masks)');
  assert.equal(summary.fallbackMasked, 0);
  assert.equal(summary.replaced, 1);
  assert.equal(summary.deleted, 1);

  // Structural integrity + PDF.js text layer verification
  const v = await verifyPdfBytesIntegrity(pdfLib, editedBytes, { expectedPages: 1, pdfJs });
  assert.equal(v.ok, true, `Edited PDF must be structurally valid: ${v.error}`);

  const task2 = pdfJs.getDocument({ data: editedBytes.slice() });
  const jsDoc2 = await task2.promise;
  try {
    const tc2 = await (await jsDoc2.getPage(1)).getTextContent();
    const allText = tc2.items.map((i) => i.str).join(' ');
    assert.match(allText, /Operations Dispatch Overview/, 'Replacement text must appear in exported PDF');
    assert.doesNotMatch(allText, /Executive Summary/, 'Replaced original text must be completely gone from PDF text layer');
    assert.doesNotMatch(allText, /BlueDart/, 'Deleted text must be completely gone from PDF text layer');
    assert.match(allText, /QUARTERLY LOGISTICS REPORT/, 'Untouched heading must remain intact');
    assert.match(allText, /Safexpress/, 'Untouched sibling line must remain intact');
  } finally {
    await task2.destroy();
  }
});

test('Existing PDF Text Editor: colored background, rotation, alignment, Form XObject & combined Add New Text export', async () => {
  const doc = await pdfLib.PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const helv = await doc.embedFont(pdfLib.StandardFonts.HelveticaBold);
  // Colored banner behind text (proves stream rewrite doesn't leave an ugly white box over colored backgrounds)
  page.drawRectangle({ x: 36, y: 740, width: 520, height: 48, color: pdfLib.rgb(0.9, 0.94, 1) });
  page.drawText('INVOICE #2026-001', { x: 52, y: 758, size: 16, font: helv, color: pdfLib.rgb(0.1, 0.2, 0.5) });
  page.drawText('Status: Pending Approval', { x: 52, y: 700, size: 12, font: helv });
  const baseBytes = await doc.save();

  const task1 = pdfJs.getDocument({ data: baseBytes.slice() });
  const jsDoc1 = await task1.promise;
  let blocks = [];
  try {
    const p1 = await jsDoc1.getPage(1);
    const res = await extractEditableTextBlocks(pdfJs, p1, p1.getViewport({ scale: 1 }), { pageIndex: 0 });
    blocks = res.blocks;
  } finally {
    await task1.destroy();
  }

  const invBlock = blocks.find((b) => /INVOICE #2026-001/.test(b.text));
  assert.ok(invBlock);

  // Edit existing text + then layer Add New Text annotation on top
  const { bytes: step1, summary } = await applyExistingTextEditsToPdf(pdfLib, baseBytes, [
    {
      ...invBlock,
      originalText: invBlock.text,
      newText: 'INVOICE #2026-999 PAID',
      fontFamily: 'courier',
      bold: true,
      italic: false,
      fontSize: 16,
      color: '#166534',
      align: 'center',
      rotation: 0,
    },
  ]);
  assert.equal(summary.streamRewritten, 1);
  assert.equal(summary.fallbackMasked, 0);

  const combined = await applyVisualAnnotationsToPdf(pdfLib, step1, [
    { pageIndex: 0, type: 'text', x: 0.1, y: 0.4, text: 'Added New Note', fontFamily: 'helvetica', fontSize: 12, color: '#0f172a' },
  ]);

  const task2 = pdfJs.getDocument({ data: combined.slice() });
  const jsDoc2 = await task2.promise;
  try {
    const tc2 = await (await jsDoc2.getPage(1)).getTextContent();
    const txt = tc2.items.map((i) => i.str).join(' ');
    assert.match(txt, /INVOICE #2026-999 PAID/);
    assert.doesNotMatch(txt, /INVOICE #2026-001/);
    assert.match(txt, /Status: Pending Approval/);
    assert.match(txt, /Added New Note/);
  } finally {
    await task2.destroy();
  }
});

test('Existing PDF Text Editor: CMap ToUnicode decoder, TJ kerning stream parser & scanned-page detection', async () => {
  // 1. CMap decoding (bfchar + bfrange)
  const cmapSample = new TextEncoder().encode(
    'begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n' +
    '1 beginbfchar\n<0003> <0041>\nendbfchar\n' +
    '1 beginbfrange\n<0010> <0012> <0031>\nendbfrange\n'
  );
  const cmap = decodeFontCMap(cmapSample);
  assert.equal(cmap.map.get('0003'), 'A');
  assert.equal(cmap.map.get('0010'), '1');
  assert.equal(cmap.map.get('0011'), '2');
  assert.equal(cmap.map.get('0012'), '3');

  // 2. Content stream tokenizer with q/Q/cm, BT/ET, Tm, TJ kerning array, and ' next-line operator
  const stream = 'q 1 0 0 1 10 20 cm BT /F1 12 Tf 14 TL 40 700 Td [(Hello) -220 (World)] TJ (Second Line) \' ET Q';
  const parsed = parsePdfContentStream(stream);
  assert.equal(parsed.ops.length, 2);
  assert.equal(parsed.ops[0].op, 'TJ');
  assert.equal(parsed.ops[0].text, 'Hello World');
  assert.equal(parsed.ops[0].x, 50);
  assert.equal(parsed.ops[0].y, 720);
  assert.equal(parsed.ops[1].op, "'");
  assert.equal(parsed.ops[1].text, 'Second Line');
  assert.equal(parsed.ops[1].y, 706);

  // 3. Scanned / image-only PDF detection
  const { scannedImageOnlyPdf } = await getCorpus();
  const taskScan = pdfJs.getDocument({ data: scannedImageOnlyPdf.slice() });
  const jsScan = await taskScan.promise;
  try {
    const p1 = await jsScan.getPage(1);
    const ext = await extractEditableTextBlocks(pdfJs, p1, p1.getViewport({ scale: 1 }), { pageIndex: 0 });
    assert.equal(ext.isScannedPage, true);
    assert.equal(ext.blocks.length, 0);
  } finally {
    await taskScan.destroy();
  }
});

// =============================================================================
// PDF STUDIO PRO ENGINE END-TO-END VERIFICATION SUITE
// =============================================================================

test('PDF Pro Engine: createBlankPdf, duplicatePdfPage, replacePdfPage, extractPdfPages, rotateSelectedPdfPages, blank detection & removal', async () => {
  // 1. Create blank PDFs (A4 Portrait 2p & Letter Landscape 1p)
  const blankA4 = await createBlankPdf(pdfLib, { pageSize: 'A4', orientation: 'portrait', pageCount: 2 });
  const a4Doc = await pdfLib.PDFDocument.load(blankA4);
  assert.equal(a4Doc.getPageCount(), 2);
  assert.ok(Math.abs(a4Doc.getPage(0).getWidth() - 595.28) < 1);
  assert.ok(Math.abs(a4Doc.getPage(0).getHeight() - 841.89) < 1);

  const blankLetterL = await createBlankPdf(pdfLib, { pageSize: 'Letter', orientation: 'landscape', pageCount: 1 });
  const llDoc = await pdfLib.PDFDocument.load(blankLetterL);
  assert.equal(llDoc.getPageCount(), 1);
  assert.ok(llDoc.getPage(0).getWidth() > llDoc.getPage(0).getHeight());

  // 2. Duplicate, Replace, Extract, Rotate Selected
  const { multiPagePdf, textBasedPdf } = await getCorpus(); // 6 pages & 1 page
  const duped = await duplicatePdfPage(pdfLib, multiPagePdf, 0);
  assert.equal((await pdfLib.PDFDocument.load(duped)).getPageCount(), 7);

  const replaced = await replacePdfPage(pdfLib, multiPagePdf, 1, textBasedPdf, 0);
  const taskRep = pdfJs.getDocument({ data: replaced.slice() });
  try {
    const jsRep = await taskRep.promise;
    const p2Text = (await (await jsRep.getPage(2)).getTextContent()).items.map((i) => i.str).join(' ');
    assert.match(p2Text, /QUARTERLY LOGISTICS REPORT/);
  } finally {
    await taskRep.destroy();
  }

  const extracted = await extractPdfPages(pdfLib, multiPagePdf, [2, 5]);
  assert.equal((await pdfLib.PDFDocument.load(extracted)).getPageCount(), 2);

  const rotated = await rotateSelectedPdfPages(pdfLib, multiPagePdf, [1, 3], 90);
  const rotDoc = await pdfLib.PDFDocument.load(rotated);
  assert.equal(rotDoc.getPage(0).getRotation().angle, 90);
  assert.equal(rotDoc.getPage(1).getRotation().angle, 0);
  assert.equal(rotDoc.getPage(2).getRotation().angle, 90);

  // 3. Detect & remove blank pages (create 3-page PDF where page 2 is blank)
  const mixed = await pdfLib.PDFDocument.create();
  const f = await mixed.embedFont(pdfLib.StandardFonts.Helvetica);
  mixed.addPage([595, 842]).drawText('Page One Content', { x: 50, y: 700, size: 14, font: f });
  mixed.addPage([595, 842]); // blank page 2
  mixed.addPage([595, 842]).drawText('Page Three Content', { x: 50, y: 700, size: 14, font: f });
  const mixedBytes = await mixed.save();

  const taskMix = pdfJs.getDocument({ data: mixedBytes.slice() });
  let det;
  try {
    const jsMix = await taskMix.promise;
    det = await detectBlankPdfPages(pdfJs, jsMix);
  } finally {
    await taskMix.destroy();
  }
  assert.deepEqual(det.blankPages, [2]);

  const cleaned = await removeBlankPdfPages(pdfLib, mixedBytes, det.blankPages);
  assert.equal(cleaned.removedCount, 1);
  assert.equal(cleaned.remainingPages, 2);
  const cleanedDoc = await pdfLib.PDFDocument.load(cleaned.bytes);
  assert.equal(cleanedDoc.getPageCount(), 2);
});

test('PDF Pro Engine: Bookmarks (/Outlines), Clickable TOC Page, /PageLabels, Embedded Images Inspector/Replace/Delete & Hyperlinks Inspector', async () => {
  const { multiPagePdf } = await getCorpus();

  // 1. Embed /Outlines bookmarks & verify via PDF.js getOutline()
  const bmBytes = await writePdfBookmarksToCatalog(pdfLib, multiPagePdf, [
    { label: 'Introduction', pageNumber: 1 },
    { label: 'Chapter Two', pageNumber: 3 },
    { label: 'Appendix', pageNumber: 6 },
  ]);
  const taskBm = pdfJs.getDocument({ data: bmBytes.slice() });
  try {
    const jsBm = await taskBm.promise;
    const outline = await jsBm.getOutline();
    assert.ok(Array.isArray(outline) && outline.length === 3);
    assert.equal(outline[0].title, 'Introduction');
    assert.equal(outline[1].title, 'Chapter Two');
    assert.equal(outline[2].title, 'Appendix');
  } finally {
    await taskBm.destroy();
  }

  // 2. Generate clickable TOC page at Page 1
  const tocBytes = await generateTocPageInPdf(pdfLib, multiPagePdf, [
    { label: 'Executive Summary', pageNumber: 1 },
    { label: 'Financials', pageNumber: 4 },
  ]);
  const tocDoc = await pdfLib.PDFDocument.load(tocBytes);
  assert.equal(tocDoc.getPageCount(), 7);
  const tocLinks = await inspectPageHyperlinks(pdfLib, tocBytes, 0);
  assert.equal(tocLinks.length, 2);
  assert.equal(tocLinks[0].kind, 'page');
  assert.equal(tocLinks[0].targetPage, 2); // shifted by +1 for inserted TOC page

  // 3. Apply /PageLabels
  const labelBytes = await setPdfPageLabels(pdfLib, multiPagePdf, [
    { startPage: 1, style: 'roman-lower', prefix: '', startNumber: 1 },
    { startPage: 3, style: 'decimal', prefix: 'CH-', startNumber: 1 },
  ]);
  const labelDoc = await pdfLib.PDFDocument.load(labelBytes);
  assert.ok(labelDoc.catalog.get(pdfLib.PDFName.of('PageLabels')), 'Catalog must contain /PageLabels');

  // 4. Embedded PDF Images: inspect, replace with JPEG, then delete
  const imgPdf = await pdfLib.PDFDocument.create();
  const p = imgPdf.addPage([595, 842]);
  const pngEmb = await imgPdf.embedPng(TINY_PNG);
  p.drawImage(pngEmb, { x: 50, y: 600, width: 100, height: 100 });
  const imgPdfBytes = await imgPdf.save();

  const foundImgs = await inspectEmbeddedPdfImages(pdfLib, imgPdfBytes, 0);
  assert.equal(foundImgs.length, 1);
  assert.equal(foundImgs[0].width, 1);

  const repImgBytes = await replaceOrDeleteEmbeddedPdfImage(pdfLib, imgPdfBytes, {
    pageIndex: 0,
    xObjectName: foundImgs[0].name,
    action: 'replace',
    imageBytes: TINY_JPG,
    mime: 'image/jpeg',
  });
  const afterRep = await inspectEmbeddedPdfImages(pdfLib, repImgBytes, 0);
  assert.equal(afterRep.length, 1);

  const delImgBytes = await replaceOrDeleteEmbeddedPdfImage(pdfLib, repImgBytes, {
    pageIndex: 0,
    xObjectName: foundImgs[0].name,
    action: 'delete',
  });
  const afterDel = await inspectEmbeddedPdfImages(pdfLib, delImgBytes, 0);
  assert.equal(afterDel.length, 0);

  // 5. Hyperlinks: add external URL & internal /GoTo link, inspect, update URL, then delete
  const withLinks = await applyVisualAnnotationsToPdf(pdfLib, multiPagePdf, [
    { pageIndex: 0, type: 'link', linkKind: 'url', url: 'https://ops-old.example.com', x: 0.1, y: 0.1, w: 0.25, h: 0.05 },
    { pageIndex: 0, type: 'link', linkKind: 'page', targetPage: 4, x: 0.1, y: 0.2, w: 0.25, h: 0.05 },
  ]);
  const scannedLinks = await inspectPageHyperlinks(pdfLib, withLinks, 0);
  assert.equal(scannedLinks.length, 2);
  assert.equal(scannedLinks[0].url, 'https://ops-old.example.com');
  assert.equal(scannedLinks[1].kind, 'page');
  assert.equal(scannedLinks[1].targetPage, 4);

  const updatedLinkBytes = await updateOrDeletePageHyperlink(pdfLib, withLinks, {
    pageIndex: 0,
    annotIndex: 0,
    action: 'update',
    url: 'https://ops-updated.example.com',
  });
  const afterUpdLinks = await inspectPageHyperlinks(pdfLib, updatedLinkBytes, 0);
  assert.equal(afterUpdLinks[0].url, 'https://ops-updated.example.com');

  const deletedLinkBytes = await updateOrDeletePageHyperlink(pdfLib, updatedLinkBytes, {
    pageIndex: 0,
    annotIndex: 0,
    action: 'delete',
  });
  const afterDelLinks = await inspectPageHyperlinks(pdfLib, deletedLinkBytes, 0);
  assert.equal(afterDelLinks.length, 1);
});

test('PDF Pro Engine: Rich Annotations (Arrow/Callout/Polygon/Cloud/Measure/Styled TextBox/Flipped Image), Visual Replacement Mode, Forms Listbox/Sig/JSON, Flatten & Properties/Accessibility', async () => {
  const { textBasedPdf } = await getCorpus();

  // 1. Rich annotations export & integrity
  const richBytes = await applyVisualAnnotationsToPdf(pdfLib, textBasedPdf, [
    { pageIndex: 0, type: 'text', x: 0.1, y: 0.55, text: 'Styled Box Text', fontFamily: 'times', fontSize: 13, bold: true, italic: true, underline: true, strikethrough: true, bgColor: '#fef9c3', borderColor: '#2563eb', borderWidth: 1.5, color: '#0f172a' },
    { pageIndex: 0, type: 'arrow', x1: 0.1, y1: 0.3, x2: 0.4, y2: 0.35, color: '#dc2626', strokeWidth: 2 },
    { pageIndex: 0, type: 'callout', x1: 0.2, y1: 0.4, x2: 0.5, y2: 0.45, text: 'Check SLA', color: '#dc2626', fillColor: '#fef2f2' },
    { pageIndex: 0, type: 'polygon', x: 0.6, y: 0.2, w: 0.15, h: 0.12, color: '#1d4ed8', fillColor: '#dbeafe', fill: true },
    { pageIndex: 0, type: 'cloud', x: 0.6, y: 0.4, w: 0.2, h: 0.12, color: '#0f766e', fill: false },
    { pageIndex: 0, type: 'measure', x1: 0.1, y1: 0.8, x2: 0.5, y2: 0.8, label: '84.0 mm', color: '#0f766e' },
    { pageIndex: 0, type: 'image', x: 0.72, y: 0.72, w: 0.14, h: 0.1, bytes: TINY_PNG, mime: 'image/png', opacity: 0.8, flipH: true, flipV: false, rotation: 90 },
  ]);
  const vRich = await verifyPdfBytesIntegrity(pdfLib, richBytes, { expectedPages: 1, pdfJs });
  assert.equal(vRich.ok, true, `Rich annotations PDF must be valid: ${vRich.error}`);

  // 2. Explicit Visual Replacement Mode in applyExistingTextEditsToPdf
  const taskE = pdfJs.getDocument({ data: textBasedPdf.slice() });
  let firstBlk;
  try {
    const jsE = await taskE.promise;
    const p1 = await jsE.getPage(1);
    const ext = await extractEditableTextBlocks(pdfJs, p1, p1.getViewport({ scale: 1 }), { pageIndex: 0 });
    firstBlk = ext.blocks.find((b) => /Executive Summary/i.test(b.text));
  } finally {
    await taskE.destroy();
  }
  assert.ok(firstBlk);
  const visRes = await applyExistingTextEditsToPdf(pdfLib, textBasedPdf, [
    {
      ...firstBlk,
      originalText: firstBlk.text,
      newText: 'Visual Mode Headline',
      mode: 'visual-replace',
      underline: true,
      letterSpacing: 1.5,
      color: '#1e40af',
    },
  ]);
  assert.equal(visRes.summary.visualReplacementMode, 1);
  assert.equal(visRes.summary.streamRewritten, 0);

  // 3. AcroForm Listbox + Signature (/FT /Sig) + JSON Export/Import + Digital Signature Inspection + Flatten
  let formPdf = await addBasicFormField(pdfLib, textBasedPdf, {
    name: 'priority_list',
    fieldType: 'listbox',
    options: 'Low, Medium, High',
    defaultValue: 'Medium',
    pageNum: 1,
    x: 48,
    yFromTop: 320,
    width: 160,
    height: 60,
  });
  formPdf = await addBasicFormField(pdfLib, formPdf, {
    name: 'approver_sig',
    fieldType: 'signature',
    tooltip: 'Manager Signature',
    pageNum: 1,
    x: 240,
    yFromTop: 320,
    width: 180,
    height: 48,
  });

  const sigInfo = await inspectPdfDigitalSignatures(pdfLib, formPdf);
  assert.equal(sigInfo.hasSignatures, true);
  assert.equal(sigInfo.signatures.length, 1);
  assert.equal(sigInfo.signatures[0].fieldName, 'approver_sig');
  assert.match(sigInfo.limitationNote, /X\.509|cryptographic/i);

  const exportedJson = await exportPdfFormDataJson(pdfLib, formPdf);
  assert.equal(exportedJson.fields.priority_list, 'Medium');

  const importedBytes = await importPdfFormDataJson(pdfLib, formPdf, { fields: { priority_list: 'High' } }, false);
  const reExported = await exportPdfFormDataJson(pdfLib, importedBytes);
  assert.equal(reExported.fields.priority_list, 'High');

  const flattenedBytes = await flattenEntirePdf(pdfLib, importedBytes);
  const flatFields = await getPdfFormFields(pdfLib, flattenedBytes);
  assert.equal(flatFields.filter((f) => f.name === 'priority_list').length, 0);

  // 4. Document Properties & Accessibility Editor (/Info + /Lang + /MarkInfo + /ViewerPreferences)
  const propBytes = await updatePdfPropertiesAndAccessibility(pdfLib, textBasedPdf, {
    title: 'Updated Pro Title',
    author: 'Ops Workspace QA',
    subject: 'Logistics Compliance',
    keywords: 'warehouse, phoenix, pdf',
    language: 'en-US',
    markTagged: true,
    displayDocTitle: true,
  });
  const details = await inspectPdfDocumentDetails(pdfLib, propBytes);
  assert.equal(details.title, 'Updated Pro Title');
  assert.equal(details.author, 'Ops Workspace QA');
  assert.equal(details.subject, 'Logistics Compliance');
  assert.equal(details.language, 'en-US');
  assert.equal(details.isTagged, true);
  assert.equal(details.displayDocTitle, true);
  assert.ok(Array.isArray(details.fonts) && details.fonts.length >= 1);
});





