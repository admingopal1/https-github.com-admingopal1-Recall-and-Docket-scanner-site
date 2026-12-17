// Project Phoenix — Visual PDF Workflow Pipeline & Memory-Safe Sequential Batch Engine
// Executes genuine chained PDF operations using existing modular engines with step validation,
// safe AbortSignal cancellation, Pause/Resume batch queue control, and per-step verification.

import { reversePdfPages, resizePdfPages } from './pdf-page-engine.js';
import { addWatermarkToPdf, addPageNumbersToPdf, addBatesNumberingToPdf, addHeaderFooterToPdf } from './pdf-edit-engine.js';
import { sanitizePdfDocument, stripAllMetadataFromPdf, protectPdfWithPassword } from './pdf-security-engine.js';
import { losslessOptimizePdf, repairPdfBuffer } from './pdf-optimization-engine.js';
import { flattenEntirePdf, removeBlankPdfPages } from './pdf-pro-engine.js';

export const WORKFLOW_STEP_CATALOG = [
  {
    type: 'rotate',
    label: 'Rotate All Pages',
    category: 'Organize',
    defaultConfig: { degrees: 90 },
    desc: 'Rotate every page clockwise by 90°, 180°, or 270°.',
  },
  {
    type: 'normalize',
    label: 'Normalize Page Size',
    category: 'Organize',
    defaultConfig: { preset: 'A4', autoOrientation: true },
    desc: 'Resize mixed pages uniformly to A4, Letter, or Legal.',
  },
  {
    type: 'reverse',
    label: 'Reverse Page Order',
    category: 'Organize',
    defaultConfig: {},
    desc: 'Flip document page sequence from last to first.',
  },
  {
    type: 'page_numbers',
    label: 'Add Page Numbers',
    category: 'Edit',
    defaultConfig: { position: 'bottom-center', startAt: 1, prefix: 'Page ', fontSize: 10 },
    desc: 'Stamp clean sequential page numbers on every page.',
  },
  {
    type: 'watermark',
    label: 'Add Text Watermark',
    category: 'Edit',
    defaultConfig: { text: 'CONFIDENTIAL', fontSize: 42, opacity: 0.22, rotate: 38, colorHex: '#dc2626' },
    desc: 'Stamp a diagonal vector text watermark across all pages.',
  },
  {
    type: 'header_footer',
    label: 'Add Header & Footer',
    category: 'Edit',
    defaultConfig: { headerText: 'Document Copy', footerText: 'Page {page} of {total}', fontSize: 9 },
    desc: 'Add running headers and footers with {page}/{total} tokens.',
  },
  {
    type: 'bates',
    label: 'Bates Numbering',
    category: 'Compliance',
    defaultConfig: { prefix: 'DOC-', startNumber: 1, digits: 6, position: 'bottom-right', fontSize: 9 },
    desc: 'Stamp sequential legal/compliance Bates IDs across pages.',
  },
  {
    type: 'strip_metadata',
    label: 'Scrub Metadata & XMP',
    category: 'Security',
    defaultConfig: {},
    desc: 'Remove Title, Author, Subject, Creator, Producer, and XMP streams.',
  },
  {
    type: 'sanitize',
    label: 'Deep Sanitize PDF',
    category: 'Security',
    defaultConfig: {},
    desc: 'Strip embedded JavaScript, unsafe actions, attachments & metadata.',
  },
  {
    type: 'compress_lossless',
    label: 'Lossless Optimize',
    category: 'Optimize',
    defaultConfig: {},
    desc: 'Rebuild xref & compress object streams without degrading text.',
  },
  {
    type: 'repair',
    label: 'Structural Repair',
    category: 'Optimize',
    defaultConfig: {},
    desc: 'Rebuild damaged or non-standard PDF structure cleanly.',
  },
  {
    type: 'remove_blank',
    label: 'Remove Blank Pages',
    category: 'Organize',
    defaultConfig: {},
    desc: 'Automatically detect and strip empty blank pages from scanned or generated PDFs.',
  },
  {
    type: 'flatten_pdf',
    label: 'Flatten Forms & Annotations',
    category: 'Security',
    defaultConfig: {},
    desc: 'Lock interactive AcroForm fields and markup annotations into static read-only content.',
  },
  {
    type: 'protect',
    label: 'Password Encrypt PDF',
    category: 'Security',
    defaultConfig: { userPassword: '', ownerPassword: '' },
    desc: 'Encrypt final output PDF with open/owner password (place last).',
  },
];

// Validate a sequence of workflow steps before running
export function validateWorkflowSteps(steps = []) {
  const errors = [];
  const warnings = [];
  if (!Array.isArray(steps) || !steps.length) {
    return { valid: false, errors: ['Add at least one workflow step before running.'], warnings };
  }

  const validTypes = new Set(WORKFLOW_STEP_CATALOG.map((s) => s.type));
  steps.forEach((step, idx) => {
    const n = idx + 1;
    if (!step || !validTypes.has(step.type)) {
      errors.push(`Step ${n}: unsupported operation "${step?.type || 'unknown'}".`);
      return;
    }
    const cfg = step.config || {};
    if (step.type === 'watermark' && !String(cfg.text || '').trim()) {
      errors.push(`Step ${n} (Watermark): watermark text cannot be empty.`);
    }
    if (step.type === 'header_footer' && !String(cfg.headerText || '').trim() && !String(cfg.footerText || '').trim()) {
      errors.push(`Step ${n} (Header & Footer): enter at least a header or footer text.`);
    }
    if (step.type === 'protect') {
      if (!String(cfg.userPassword || '').trim() && !String(cfg.ownerPassword || '').trim()) {
        errors.push(`Step ${n} (Password Encrypt): enter an open password or owner password.`);
      }
      if (idx < steps.length - 1) {
        errors.push(`Step ${n} (Password Encrypt): encryption must be the final step in the workflow.`);
      }
    }
    if (step.type === 'compress_lossless' && idx < steps.length - 1 && steps[idx + 1]?.type !== 'protect') {
      warnings.push(`Step ${n} (Lossless Optimize): best placed near the end of the pipeline for maximum savings.`);
    }
  });

  return { valid: errors.length === 0, errors, warnings };
}

async function rotateAllPdfPages(pdfLib, buffer, degrees = 90) {
  const deg = ((Number(degrees) || 90) % 360 + 360) % 360;
  const doc = await pdfLib.PDFDocument.load(buffer);
  for (const p of doc.getPages()) {
    const cur = p.getRotation()?.angle || 0;
    p.setRotation(pdfLib.degrees((cur + deg) % 360));
  }
  return await doc.save({ useObjectStreams: true });
}

// Execute a validated multi-step workflow sequentially on a single PDF buffer
export async function executeWorkflowOnPdf(pdfLib, inputBytes, steps = [], { onStepProgress, signal } = {}) {
  const check = validateWorkflowSteps(steps);
  if (!check.valid) throw new Error(check.errors.join(' '));

  const originalSize = inputBytes.byteLength;
  let current = inputBytes instanceof Uint8Array ? inputBytes.slice() : new Uint8Array(inputBytes);
  const stepResults = [];

  for (let i = 0; i < steps.length; i++) {
    if (signal?.aborted) throw new Error('Workflow cancelled by user.');
    const step = steps[i];
    const cfg = step.config || {};
    const meta = WORKFLOW_STEP_CATALOG.find((c) => c.type === step.type);
    const label = meta?.label || step.type;
    if (onStepProgress) {
      onStepProgress({ stepIndex: i, totalSteps: steps.length, stepType: step.type, label, status: 'running' });
    }

    const beforeBytes = current.byteLength;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

    if (step.type === 'rotate') {
      current = await rotateAllPdfPages(pdfLib, current, cfg.degrees ?? 90);
    } else if (step.type === 'normalize') {
      const r = await resizePdfPages(pdfLib, current, cfg.preset || 'A4', { autoOrientation: cfg.autoOrientation !== false });
      current = r.bytes;
    } else if (step.type === 'reverse') {
      const r = await reversePdfPages(pdfLib, current);
      current = r.bytes;
    } else if (step.type === 'page_numbers') {
      current = await addPageNumbersToPdf(pdfLib, current, {
        position: cfg.position || 'bottom-center',
        startAt: Number(cfg.startAt) || 1,
        prefix: cfg.prefix ?? 'Page ',
        fontSize: Number(cfg.fontSize) || 10,
      });
    } else if (step.type === 'watermark') {
      current = await addWatermarkToPdf(pdfLib, current, {
        text: String(cfg.text || 'CONFIDENTIAL'),
        fontSize: Number(cfg.fontSize) || 42,
        opacity: Number(cfg.opacity ?? 0.22),
        rotate: Number(cfg.rotate ?? 38),
        colorHex: cfg.colorHex || '#dc2626',
      });
    } else if (step.type === 'header_footer') {
      current = await addHeaderFooterToPdf(pdfLib, current, {
        headerText: cfg.headerText || '',
        footerText: cfg.footerText || '',
        fontSize: Number(cfg.fontSize) || 9,
      });
    } else if (step.type === 'bates') {
      current = await addBatesNumberingToPdf(pdfLib, current, {
        prefix: cfg.prefix ?? 'DOC-',
        startNumber: Number(cfg.startNumber) || 1,
        digits: Number(cfg.digits) || 6,
        position: cfg.position || 'bottom-right',
        fontSize: Number(cfg.fontSize) || 9,
      });
    } else if (step.type === 'strip_metadata') {
      current = await stripAllMetadataFromPdf(pdfLib, current);
    } else if (step.type === 'sanitize') {
      const r = await sanitizePdfDocument(pdfLib, current);
      current = r.bytes;
    } else if (step.type === 'compress_lossless') {
      const r = await losslessOptimizePdf(pdfLib, current);
      current = r.isSmaller ? r.bytes : current;
    } else if (step.type === 'repair') {
      const r = await repairPdfBuffer(pdfLib, current);
      current = r.bytes;
    } else if (step.type === 'remove_blank') {
      const r = await removeBlankPdfPages(pdfLib, current);
      current = r.bytes;
    } else if (step.type === 'flatten_pdf') {
      current = await flattenEntirePdf(pdfLib, current);
    } else if (step.type === 'protect') {
      current = await protectPdfWithPassword(pdfLib, current, {
        userPassword: cfg.userPassword || '',
        ownerPassword: cfg.ownerPassword || cfg.userPassword || '',
      });
    }

    const elapsedMs = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
    stepResults.push({
      stepIndex: i,
      type: step.type,
      label,
      beforeBytes,
      afterBytes: current.byteLength,
      elapsedMs,
      status: 'done',
    });

    if (onStepProgress) {
      onStepProgress({ stepIndex: i, totalSteps: steps.length, stepType: step.type, label, status: 'done' });
    }
  }

  let pageCount = 0;
  try {
    const verifyDoc = await pdfLib.PDFDocument.load(current, { ignoreEncryption: true });
    pageCount = verifyDoc.getPageCount();
  } catch {}

  return {
    bytes: current,
    originalSize,
    finalSize: current.byteLength,
    pageCount,
    stepResults,
  };
}

// Memory-safe sequential batch queue runner:
// Processes ONE item at a time, supports pause/resume polling, safe cancellation, and error isolation.
export async function runSequentialBatchQueue(items = [], processItemFn, opts = {}) {
  const {
    onItemUpdate,
    isPaused = () => false,
    isCancelled = () => false,
    yieldFn = () => new Promise((r) => setTimeout(r, 15)),
  } = opts;

  const summary = { total: items.length, completed: 0, failed: 0, cancelled: 0, failures: [] };

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || item.status === 'done') {
      if (item?.status === 'done') summary.completed++;
      continue;
    }

    while (isPaused() && !isCancelled()) {
      await yieldFn();
    }
    if (isCancelled()) {
      item.status = 'cancelled';
      item.error = 'Cancelled by user';
      summary.cancelled++;
      if (onItemUpdate) onItemUpdate(item, i);
      continue;
    }

    item.status = 'running';
    item.progress = 5;
    item.error = '';
    if (onItemUpdate) onItemUpdate(item, i);

    try {
      const result = await processItemFn(item, (pct, msg) => {
        item.progress = Math.max(0, Math.min(100, Math.round(pct)));
        if (msg) item.detail = msg;
        if (onItemUpdate) onItemUpdate(item, i);
      });
      if (isCancelled()) {
        item.status = 'cancelled';
        item.error = 'Cancelled by user';
        summary.cancelled++;
      } else {
        item.status = 'done';
        item.progress = 100;
        item.outputBytes = result?.bytes || null;
        item.outputName = result?.outputName || item.name;
        item.outputSize = result?.bytes?.byteLength || 0;
        item.detail = result?.detail || 'Completed';
        summary.completed++;
      }
    } catch (err) {
      item.status = 'error';
      item.error = err?.message || 'Processing failed';
      summary.failed++;
      summary.failures.push({ name: item.name, error: item.error });
    }
    if (onItemUpdate) onItemUpdate(item, i);
    await yieldFn();
  }

  return summary;
}
