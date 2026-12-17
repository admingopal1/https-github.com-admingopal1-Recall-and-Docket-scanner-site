/**
 * Ops Workspace — Multi-Step Browser-Local File Pipelines Engine
 * Chains real operations (image target-KB compression, PDF merge, page numbers,
 * watermark, metadata scrub, and password encryption) into one-click workflows.
 */
import {
  mergePdfBuffers,
  imagesToPdfBytes,
  addWatermarkToPdf,
  addPageNumbersToPdf,
  stripAllMetadataFromPdf,
  protectPdfWithPassword,
} from './pdf-logic.js';

export const PIPELINE_PRESETS = [
  {
    id: 'photos-to-secure-pdf',
    name: 'Photos → Compress KB → Merge A4 PDF → Watermark & Lock',
    description: 'Optimize photos to exact KB targets, pack them into a clean A4 PDF, optionally stamp a watermark, and lock with a password.',
    accept: 'image/*,.pdf',
    defaultConfig: {
      compressImages: true,
      targetKbPerImage: 120,
      pageSize: 'A4',
      addPageNumbers: true,
      addWatermark: false,
      watermarkText: 'CONFIDENTIAL',
      stripMetadata: true,
      protectPdf: false,
      password: '',
    },
  },
  {
    id: 'pdf-merge-stamp-protect',
    name: 'PDFs → Merge → Page Numbers → Watermark → Protect',
    description: 'Combine multiple PDFs in order, add footer page numbers, stamp a diagonal watermark, strip metadata, and encrypt.',
    accept: '.pdf,image/*',
    defaultConfig: {
      compressImages: false,
      targetKbPerImage: 150,
      pageSize: 'A4',
      addPageNumbers: true,
      addWatermark: true,
      watermarkText: 'OPS WORKSPACE',
      stripMetadata: true,
      protectPdf: false,
      password: '',
    },
  },
  {
    id: 'dispatch-pack-clean',
    name: 'Mixed Files → Clean A4 Dispatch Pack PDF',
    description: 'Combine mixed invoices (PDF) and proof photos (JPG/PNG) into one standardized, metadata-free A4 PDF.',
    accept: '.pdf,image/*',
    defaultConfig: {
      compressImages: true,
      targetKbPerImage: 150,
      pageSize: 'A4',
      addPageNumbers: true,
      addWatermark: false,
      watermarkText: '',
      stripMetadata: true,
      protectPdf: false,
      password: '',
    },
  },
];

export const CUSTOM_PIPELINES_STORAGE_KEY = 'ops_ws_custom_pipelines_v1';

export function loadSavedPipelines(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(CUSTOM_PIPELINES_STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function saveCustomPipeline(pipeline, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage || !pipeline?.name) return [];
  const list = loadSavedPipelines(storage).filter((p) => p.name !== pipeline.name);
  const next = [{ id: `custom-${Date.now()}`, name: String(pipeline.name).slice(0, 64), config: pipeline.config || {} }, ...list].slice(0, 12);
  try { storage.setItem(CUSTOM_PIPELINES_STORAGE_KEY, JSON.stringify(next)); } catch { /* noop */ }
  return next;
}

/**
 * Executes a multi-step document/image pipeline purely in memory.
 * `items` is an array of `{ name, type: 'pdf'|'image', bytes: Uint8Array, mimeType?: string }`.
 * Optional `compressImageFn(item, targetKb)` lets browser canvas compress images before PDF embedding.
 */
export async function runFilePipeline(pdfLib, items, config = {}, { compressImageFn = null, onStep = null } = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Add at least one PDF or image file to run the pipeline.');
  }
  const log = [];
  const step = (msg) => {
    log.push(msg);
    if (typeof onStep === 'function') onStep(msg, log.length);
  };

  const pdfBuffers = [];
  let pendingImages = [];

  const flushImages = async () => {
    if (!pendingImages.length) return;
    step(`Packing ${pendingImages.length} image(s) into ${config.pageSize || 'A4'} PDF pages...`);
    const packed = await imagesToPdfBytes(pdfLib, pendingImages, { pageSize: config.pageSize || 'A4' });
    pdfBuffers.push(packed.bytes);
    pendingImages = [];
  };

  for (const item of items) {
    if (item.type === 'pdf') {
      await flushImages();
      pdfBuffers.push(item.bytes);
      step(`Queued PDF: ${item.name}`);
    } else if (item.type === 'image') {
      let imgBytes = item.bytes;
      let mime = item.mimeType || 'image/jpeg';
      if (config.compressImages && typeof compressImageFn === 'function') {
        const targetKb = Math.max(15, Number(config.targetKbPerImage) || 120);
        const compressed = await compressImageFn(item, targetKb);
        if (compressed && compressed.bytes) {
          imgBytes = compressed.bytes;
          mime = compressed.mimeType || 'image/jpeg';
          step(`Compressed ${item.name} → ${(imgBytes.length / 1024).toFixed(1)} KB`);
        }
      }
      pendingImages.push({ bytes: imgBytes, mime: mime.includes('png') ? 'image/png' : 'image/jpeg' });
    }
  }
  await flushImages();

  let workingBytes;
  if (pdfBuffers.length === 1) {
    workingBytes = pdfBuffers[0];
    step('Prepared single PDF stream.');
  } else {
    step(`Merging ${pdfBuffers.length} PDF segments into one document...`);
    const merged = await mergePdfBuffers(pdfLib, pdfBuffers);
    workingBytes = merged.bytes;
    step(`Merged successfully (${merged.pageCount} total pages).`);
  }

  if (config.addPageNumbers) {
    step('Adding footer page numbers...');
    workingBytes = await addPageNumbersToPdf(pdfLib, workingBytes, { position: 'bottom-center', fontSize: 10 });
  }

  if (config.addWatermark && String(config.watermarkText || '').trim()) {
    step(`Stamping watermark "${String(config.watermarkText).trim()}"...`);
    workingBytes = await addWatermarkToPdf(pdfLib, workingBytes, {
      text: String(config.watermarkText).trim(),
      opacity: 0.22,
      fontSize: 42,
      angle: 40,
    });
  }

  if (config.stripMetadata) {
    step('Scrubbing document metadata for privacy...');
    workingBytes = await stripAllMetadataFromPdf(pdfLib, workingBytes);
  }

  if (config.protectPdf && String(config.password || '').trim()) {
    step('Encrypting final PDF with user password...');
    workingBytes = await protectPdfWithPassword(pdfLib, workingBytes, {
      userPassword: String(config.password).trim(),
      ownerPassword: String(config.password).trim() + '_owner',
    });
  }

  step(`Pipeline finished — final PDF ready (${(workingBytes.length / 1024).toFixed(1)} KB).`);
  return { bytes: workingBytes, log };
}

/**
 * End-to-End Operations Automation Workflow:
 * CSV Upload -> Clean & Deduplicate -> Validate -> Multi-Up PDF Label Sheet Export.
 * Supports AbortSignal cancellation cleanly between stages.
 */
export async function runCsvToLabelsWorkflow(pdfLib, csvText, {
  dedupe = true,
  trimSpaces = true,
  pageSize = 'A4',
  cols = 0,
  rows = 0,
  labelWidthMm = 63.5,
  labelHeightMm = 38.1,
  showBorder = true,
  showCropMarks = true,
  onStep = null,
  signal = null,
} = {}) {
  const { parseCsvTsvText, cleanDataset } = await import('./data-studio-engine.js');
  const { computePrintGridLayout, generatePrintSheetPdfBytes } = await import('./creative-studio-engine.js');

  const log = [];
  const step = (msg) => {
    if (signal?.aborted) throw new Error('Workflow cancelled by user.');
    log.push(msg);
    if (typeof onStep === 'function') onStep(msg, log.length);
  };

  step('Stage 1: Parsing CSV input locally...');
  const parsed = parseCsvTsvText(csvText);
  if (!parsed.headers.length || !parsed.rows.length) {
    throw new Error('CSV must include a header row and at least one data record.');
  }
  step(`Parsed ${parsed.rows.length} rows × ${parsed.headers.length} columns.`);

  step('Stage 2: Cleaning & deduplicating records...');
  const cleaned = cleanDataset(parsed.headers, parsed.rows, {
    trimWhitespace: trimSpaces,
    removeEmptyRows: true,
    dedupeBy: dedupe ? 'all' : 'none',
  });
  step(`Cleaned table: removed ${cleaned.stats.removedDuplicates} duplicate(s), ${cleaned.stats.removedEmpty} blank row(s).`);

  step('Stage 3: Validating & mapping records to print sheet layout...');
  const records = cleaned.rows.map((r, idx) => ({
    title: String(r[1] || r[0] || `Record ${idx + 1}`),
    code: String(r[0] || `ID-${idx + 1}`),
    subtitle: String(r[2] || ''),
  }));
  const pageDims = pageSize === 'Letter' ? { w: 215.9, h: 279.4 } : { w: 210, h: 297 };
  const marginMm = 10;
  const gapMm = 4;
  const effW = cols > 0 ? Math.floor(((pageDims.w - marginMm * 2 - gapMm * (cols - 1)) / cols) * 10) / 10 : labelWidthMm;
  const effH = rows > 0 ? Math.floor(((pageDims.h - marginMm * 2 - gapMm * (rows - 1)) / rows) * 10) / 10 : labelHeightMm;
  const layout = computePrintGridLayout({ pageSize, labelWidthMm: effW, labelHeightMm: effH, marginMm, gapXMm: gapMm, gapYMm: gapMm });
  step(`Computed ${layout.cols}×${layout.rows} (${layout.perPage}/page) precision ${pageSize} print grid.`);

  step('Stage 4: Generating vector multi-page PDF label sheet...');
  const bytes = await generatePrintSheetPdfBytes(pdfLib, {
    layout,
    records,
    showBorder,
    showCropMarks,
  });
  const pages = Math.max(1, Math.ceil(records.length / Math.max(1, layout.perPage)));
  step(`Workflow complete — generated ${records.length} label(s) across ${pages} page(s) (${(bytes.length / 1024).toFixed(1)} KB PDF).`);
  return {
    bytes,
    recordsCount: records.length,
    labelCount: records.length,
    pages,
    removedDuplicates: cleaned.stats.removedDuplicates,
    log,
  };
}

