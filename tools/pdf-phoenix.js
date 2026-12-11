// Project Phoenix — Modular UI Controllers for Advanced Browser-Local PDF Studios
// Wires: Document Intelligence Studio, Multi-Document Page Composer, Batch Processing Center,
// Visual Workflow Builder, Visual Forms Studio, Advanced Compare upgrades, Scan Enhancement Before/After,
// Smart Privacy Pattern Redaction, Smart Target-Size Optimization, and 12-Check Preflight Dashboard.

import {
  escHtml,
  formatBytes,
  stripExt,
  downloadBlob,
  downloadText,
  downloadFilesAsZip,
  wireDropzone,
  showStatusBanner,
  yieldToBrowser,
  validateFileSize,
} from './tool-common.js';

import {
  validatePdfHeader,
  normalizePdfError,
  releaseCanvas,
  readPdfMetadata,
  detectScannedPdfPages,
  extractStructuredBlocksFromPdfItems,
  tableRowsFromTextItems,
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
  getPdfFormFields,
  addBasicFormField,
  fillAndOptionallyFlattenForm,
  validatePdfFormValues,
  reorderPdfFormTabOrder,
  exportPdfFormDataJson,
  importPdfFormDataJson,
  enhanceScanRgba,
  estimateDeskewAngle,
  comparePdfTextLines,
  computeVisualDiffRgba,
  buildComparisonReportMarkdown,
  verifyRedactedCanvasBoxes,
  applyPermanentRasterRedaction,
  verifyRedactedPdfOutput,
  targetSizeOptimizePdf,
} from './pdf-logic.js';

const WORKFLOW_STORAGE_KEY = 'ds_pdf_phoenix_workflows_v1';

const BUILTIN_WORKFLOW_TEMPLATES = [
  {
    id: 'tpl_share_clean',
    name: 'Clean & Optimize for Sharing',
    steps: [
      { id: 's1', type: 'strip_metadata', config: {} },
      { id: 's2', type: 'sanitize', config: {} },
      { id: 's3', type: 'compress_lossless', config: {} },
    ],
  },
  {
    id: 'tpl_legal_bates',
    name: 'Legal Bates Stamp & Watermark',
    steps: [
      { id: 's1', type: 'bates', config: { prefix: 'CASE-', startNumber: 1, digits: 6, position: 'bottom-right' } },
      { id: 's2', type: 'watermark', config: { text: 'CONFIDENTIAL', opacity: 0.2, rotate: 35, fontSize: 42 } },
      { id: 's3', type: 'strip_metadata', config: {} },
    ],
  },
  {
    id: 'tpl_archive_a4',
    name: 'Normalize A4 + Page Numbers',
    steps: [
      { id: 's1', type: 'normalize', config: { preset: 'A4', autoOrientation: true } },
      { id: 's2', type: 'page_numbers', config: { position: 'bottom-center', startAt: 1, prefix: 'Page ' } },
      { id: 's3', type: 'compress_lossless', config: {} },
    ],
  },
];

function loadSavedWorkflows() {
  try {
    const raw = localStorage.getItem(WORKFLOW_STORAGE_KEY);
    if (!raw) return [...BUILTIN_WORKFLOW_TEMPLATES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.length) return [...BUILTIN_WORKFLOW_TEMPLATES];
    return parsed;
  } catch {
    return [...BUILTIN_WORKFLOW_TEMPLATES];
  }
}

function persistSavedWorkflows(list) {
  try {
    localStorage.setItem(WORKFLOW_STORAGE_KEY, JSON.stringify(list));
  } catch {}
}

export function initPhoenixStudios(ctx) {
  const {
    $,
    getPdfJs,
    getPdfLib,
    notify,
    setProgress,
    logHistory,
    studio,
    getCompState,
    getSecState,
  } = ctx;

  // =========================================================================
  // 1. DOCUMENT INTELLIGENCE STUDIO (#panel-intelligence)
  // =========================================================================
  const intelState = {
    docs: [], // { docId, name, bytes, pageCount, meta, pageDims, scanStatus, outline, pagesText, tables, patterns, totalChars }
    index: null,
  };

  async function analyzeIntelligenceFiles(entries) {
    if (!entries || !entries.length) return;
    try {
      const pdfJs = await getPdfJs();
      const pdfLib = await getPdfLib();
      intelState.docs = [];

      for (let dIdx = 0; dIdx < entries.length; dIdx++) {
        const { name, bytes } = entries[dIdx];
        const hdr = validatePdfHeader(bytes);
        if (!hdr.ok) {
          notify(`Skipped "${name}": ${hdr.error}`, 'warning');
          continue;
        }
        setProgress(Math.round(((dIdx + 0.2) / entries.length) * 90), `Analyzing ${name}...`);
        const meta = await readPdfMetadata(pdfLib, bytes);
        const pdfDoc = await pdfJs.getDocument({ data: bytes.slice() }).promise;
        const scan = await detectScannedPdfPages(pdfJs, pdfDoc, { maxSamplePages: 8 });

        const pagesText = [];
        const allItemsByPage = [];
        const tables = [];
        const pageDims = [];
        let totalChars = 0;

        for (let p = 1; p <= pdfDoc.numPages; p++) {
          const page = await pdfDoc.getPage(p);
          const vp = page.getViewport({ scale: 1 });
          pageDims.push({ pageNumber: p, width: Math.round(vp.width), height: Math.round(vp.height) });
          const tc = await page.getTextContent();
          const text = tc.items.map((it) => it.str + (it.hasEOL ? '\n' : ' ')).join('').replace(/ +/g, ' ').trim();
          totalChars += text.length;
          pagesText.push({ pageNumber: p, text });
          allItemsByPage.push({ pageNumber: p, items: tc.items, widthPt: vp.width, heightPt: vp.height });

          const rows = tableRowsFromTextItems(tc.items, 4, { parseNumbers: false });
          if (rows.length >= 2 && rows.some((r) => r.length >= 2)) {
            tables.push({ pageNumber: p, rowCount: rows.length, colCount: Math.max(...rows.map((r) => r.length)), preview: rows.slice(0, 5) });
          }
          if (typeof page.cleanup === 'function') page.cleanup();
        }
        if (typeof pdfDoc.destroy === 'function') { try { await pdfDoc.destroy(); } catch {} }

        const outline = extractDocumentOutlineFromHeadings(allItemsByPage);
        const patterns = extractPatternsWithEvidence(allItemsByPage).map((h) => ({ ...h, docName: name }));

        const scanStatus = scan.isLikelyScanned
          ? 'Scanned / Image-Only'
          : scan.scannedPages.length > 0
            ? `Mixed (${scan.scannedPages.length} scanned / ${scan.sampledPages} sampled)`
            : 'Digital Text';

        intelState.docs.push({
          docId: `intel_${dIdx + 1}`,
          name,
          bytes,
          pageCount: meta.pageCount,
          meta,
          pageDims,
          scanStatus,
          outline,
          pagesText,
          tables,
          patterns,
          totalChars,
        });
      }

      intelState.index = buildDocumentIndex(intelState.docs.map((d) => ({
        docId: d.docId,
        name: d.name,
        pages: d.pagesText,
      })));

      setProgress(null);
      renderIntelligenceDashboard();
      if (intelState.docs.length) {
        logHistory('Doc Intelligence', `${intelState.docs.length} PDF(s) analyzed`);
        notify(`Analyzed ${intelState.docs.length} PDF(s) locally.`, 'success');
      }
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    }
  }

  function renderIntelligenceDashboard() {
    const ws = $('intelWorkspace');
    if (!ws) return;
    if (!intelState.docs.length) {
      ws.classList.add('hidden');
      return;
    }
    ws.classList.remove('hidden');

    const totalPages = intelState.docs.reduce((s, d) => s + d.pageCount, 0);
    const totalTables = intelState.docs.reduce((s, d) => s + d.tables.length, 0);
    const totalPatterns = intelState.docs.reduce((s, d) => s + d.patterns.length, 0);
    const totalHeadings = intelState.docs.reduce((s, d) => s + d.outline.length, 0);

    $('intelStats').innerHTML =
      `<div class="stat-box"><div class="stat-box-label">Documents</div><div class="stat-box-val">${intelState.docs.length}</div></div>` +
      `<div class="stat-box"><div class="stat-box-label">Total Pages</div><div class="stat-box-val">${totalPages}</div></div>` +
      `<div class="stat-box"><div class="stat-box-label">Detected Headings</div><div class="stat-box-val">${totalHeadings}</div></div>` +
      `<div class="stat-box"><div class="stat-box-label">Tables / Patterns</div><div class="stat-box-val">${totalTables} / ${totalPatterns}</div></div>`;

    // Document Profiles + Auto-Outline
    $('intelOutlineMount').innerHTML = intelState.docs.map((d, dIdx) => {
      const dimLabel = d.pageDims[0] ? `${d.pageDims[0].width}×${d.pageDims[0].height} pt` : '—';
      const outlineHtml = d.outline.length
        ? d.outline.slice(0, 18).map((h) =>
            `<button type="button" class="phx-evidence-row" data-intel-jump="${dIdx}:${h.pageNumber}">` +
              `<span class="phx-ev-tag">H${h.level}</span>` +
              `<span class="truncate">${escHtml(h.title)}</span>` +
              `<span class="mono phx-ev-pg">p.${h.pageNumber}</span>` +
            `</button>`
          ).join('')
        : `<div class="field-hint">No distinct heading hierarchy detected on digital text pages.</div>`;
      return (
        `<div class="phx-subcard">` +
          `<div class="action-row-spread" style="margin-bottom:6px;">` +
            `<strong>${escHtml(d.name)}</strong>` +
            `<span class="mono field-hint">${d.pageCount}p · ${dimLabel} · ${escHtml(d.scanStatus)}</span>` +
          `</div>` +
          `<div class="field-hint" style="margin-bottom:8px;">Title: ${escHtml(d.meta.title || '—')} · Author: ${escHtml(d.meta.author || '—')} · ${d.totalChars.toLocaleString()} selectable chars</div>` +
          `<div class="stack" style="gap:4px;">${outlineHtml}</div>` +
        `</div>`
      );
    }).join('');

    // Extracted Patterns & Evidence Panel
    const allPatterns = intelState.docs.flatMap((d, dIdx) => d.patterns.map((p) => ({ ...p, docName: p.docName || d.name, dIdx })));
    $('intelPatternsMount').innerHTML = allPatterns.length
      ? allPatterns.slice(0, 60).map((p, idx) =>
          `<div class="phx-evidence-card">` +
            `<div class="action-row-spread">` +
              `<span class="phx-ev-cat mono">${escHtml(p.category.toUpperCase())}</span>` +
              `<span class="mono field-hint">${escHtml(p.docName)} · Page ${p.pageNumber}</span>` +
            `</div>` +
            `<div class="mono" style="font-size:12.5px;font-weight:700;margin:2px 0;">${escHtml(p.value)}</div>` +
            `<div class="field-hint">Evidence: "${escHtml(p.snippet)}"</div>` +
            `<div class="action-row" style="margin-top:6px;">` +
              `<button type="button" class="btn btn-sm" data-intel-jump="${p.dIdx}:${p.pageNumber}">View Page ${p.pageNumber} in Studio</button>` +
              `<button type="button" class="btn btn-sm" data-intel-redact="${idx}">Stage Redaction Box</button>` +
            `</div>` +
          `</div>`
        ).join('')
      : `<div class="field-hint">No email addresses, phone numbers, dates, IDs, or Luhn-valid account sequences detected in selectable text.</div>`;

    // Extracted Tables Preview
    const allTables = intelState.docs.flatMap((d, dIdx) => d.tables.map((t) => ({ ...t, docName: d.name, dIdx })));
    $('intelTablesMount').innerHTML = allTables.length
      ? allTables.slice(0, 12).map((t) =>
          `<div class="phx-subcard">` +
            `<div class="action-row-spread" style="margin-bottom:6px;">` +
              `<strong>${escHtml(t.docName)} · Page ${t.pageNumber}</strong>` +
              `<span class="mono field-hint">${t.rowCount} rows × ${t.colCount} cols</span>` +
            `</div>` +
            `<div style="overflow-x:auto;"><table class="meta-table">` +
              t.preview.map((row) => `<tr>${row.slice(0, 6).map((cell) => `<td>${escHtml(String(cell || ''))}</td>`).join('')}</tr>`).join('') +
            `</table></div>` +
          `</div>`
        ).join('')
      : `<div class="field-hint">No multi-column coordinate tables detected.</div>`;

    // Top Indexed Keywords
    const topTerms = (intelState.index?.topTerms || []).slice(0, 18);
    if ($('intelTopTerms')) {
      $('intelTopTerms').innerHTML = topTerms.length
        ? topTerms.map((t) => `<button type="button" class="pdf-recent-btn" data-intel-term="${escHtml(t.term)}">${escHtml(t.term)} <span class="mono">(${t.count})</span></button>`).join('')
        : `<span class="field-hint">No indexable keywords yet.</span>`;
    }
  }

  wireDropzone($('intelDropzone'), $('intelFileInput'), async (files) => {
    const list = [];
    for (const f of files) {
      if (!f || !f.name.toLowerCase().endsWith('.pdf')) continue;
      const chk = validateFileSize(f, 150);
      if (!chk.ok) { notify(chk.error, 'danger'); continue; }
      list.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
    }
    if (list.length) await analyzeIntelligenceFiles(list);
  });

  $('intelLoadOpenBtn')?.addEventListener('click', async () => {
    const openDocs = studio.getOpenDocuments();
    if (!openDocs.length) return notify('No PDFs are currently open in Studio. Drop PDFs below instead.', 'warning');
    await analyzeIntelligenceFiles(openDocs.map((d) => ({ name: d.name, bytes: d.bytes })));
  });

  $('intelWorkspace')?.addEventListener('click', async (e) => {
    const jump = e.target.closest('[data-intel-jump]');
    if (jump) {
      const [dIdx, pageNo] = jump.dataset.intelJump.split(':').map(Number);
      const d = intelState.docs[dIdx];
      if (!d) return;
      await studio.openDocument(d.bytes, d.name, '', { keepPage: pageNo, silent: true });
      studio.jumpToPage(pageNo);
      return;
    }
    const redBtn = e.target.closest('[data-intel-redact]');
    if (redBtn) {
      const allPatterns = intelState.docs.flatMap((d, dIdx) => d.patterns.map((p) => ({ ...p, dIdx })));
      const hit = allPatterns[Number(redBtn.dataset.intelRedact)];
      if (!hit) return;
      const d = intelState.docs[hit.dIdx];
      const box = hit.normBox
        ? { pageIndex: hit.pageNumber - 1, ...hit.normBox }
        : { pageIndex: hit.pageNumber - 1, x: 0.08, y: 0.1, w: 0.35, h: 0.04 };
      await studio.stageRedactionBoxes(d.bytes, d.name, [box]);
      notify(`Staged redaction box for "${hit.value}" on Page ${hit.pageNumber}. Confirm & apply in right panel.`, 'info');
      return;
    }
    const termBtn = e.target.closest('[data-intel-term]');
    if (termBtn && $('intelSearchInput')) {
      $('intelSearchInput').value = termBtn.dataset.intelTerm;
      $('intelSearchBtn')?.click();
    }
  });

  $('intelSearchBtn')?.addEventListener('click', () => {
    const q = ($('intelSearchInput')?.value || '').trim();
    if (!q || !intelState.docs.length) return;
    const hits = searchAcrossDocuments(intelState.docs.map((d) => ({ id: d.docId, name: d.name, pages: d.pagesText })), q);
    const mount = $('intelSearchResults');
    if (!mount) return;
    if (!hits.length) {
      mount.innerHTML = `<div class="field-hint">No matches found for "${escHtml(q)}" across ${intelState.docs.length} document(s).</div>`;
      return;
    }
    mount.innerHTML = hits.slice(0, 30).map((h) => {
      const dIdx = intelState.docs.findIndex((d) => d.docId === h.docId);
      return (
        `<div class="phx-evidence-card">` +
          `<div class="action-row-spread">` +
            `<strong>${escHtml(h.docName)} · Page ${h.pageNumber}</strong>` +
            `<button type="button" class="btn btn-sm" data-intel-jump="${dIdx}:${h.pageNumber}">Open Page</button>` +
          `</div>` +
          `<div class="field-hint">${escHtml(h.snippet)}</div>` +
        `</div>`
      );
    }).join('');
  });

  $('intelQaBtn')?.addEventListener('click', () => {
    const q = ($('intelQaInput')?.value || '').trim();
    const mount = $('intelQaAnswer');
    if (!mount) return;
    if (!intelState.docs.length) return notify('Analyze at least one PDF first.', 'warning');
    if (!q) return notify('Enter a question or keywords to search locally.', 'warning');
    const res = answerLocalDocumentQuestion(
      intelState.docs.map((d) => ({ id: d.docId, name: d.name, pages: d.pagesText })),
      q
    );
    const evHtml = res.evidence.map((ev) => {
      const dIdx = intelState.docs.findIndex((d) => d.docId === ev.docId);
      return (
        `<div class="phx-evidence-card">` +
          `<div class="action-row-spread">` +
            `<strong>${escHtml(ev.docName)} · Page ${ev.pageNumber}</strong>` +
            `<span class="mono field-hint">Match score: ${ev.score}</span>` +
          `</div>` +
          `<div style="font-size:13px;margin:4px 0;">${escHtml(ev.text)}</div>` +
          `<button type="button" class="btn btn-sm" data-intel-jump="${dIdx}:${ev.pageNumber}">Jump to Page ${ev.pageNumber}</button>` +
        `</div>`
      );
    }).join('');

    mount.innerHTML =
      `<div class="notice is-info" style="margin-bottom:10px;"><div class="notice-body">` +
        `<div class="notice-title">Local Search-and-Extract Result (No External AI / LLM)</div>` +
        `<div>${escHtml(res.summary)}</div>` +
        `<div class="field-hint" style="margin-top:4px;">${escHtml(res.disclaimer)}</div>` +
      `</div></div>` +
      (evHtml || '');
  });

  $('intelExportJsonBtn')?.addEventListener('click', () => {
    if (!intelState.docs.length) return;
    const payload = {
      generatedAt: new Date().toISOString(),
      mode: 'browser_local_deterministic',
      documents: intelState.docs.map((d) => ({
        name: d.name,
        pageCount: d.pageCount,
        scanStatus: d.scanStatus,
        metadata: d.meta,
        pageDimensions: d.pageDims,
        outline: d.outline,
        tableCount: d.tables.length,
        patterns: d.patterns,
      })),
      topKeywords: intelState.index?.topTerms || [],
    };
    downloadText(JSON.stringify(payload, null, 2), 'document-intelligence-report.json', 'application/json');
    notify('Exported structured JSON report.', 'success');
  });

  $('intelExportCsvBtn')?.addEventListener('click', () => {
    if (!intelState.docs.length) return;
    const allPatterns = intelState.docs.flatMap((d) => d.patterns);
    const csv = buildIntelligenceCsv(allPatterns);
    downloadText(csv, 'document-intelligence-patterns.csv', 'text/csv;charset=utf-8');
    notify(`Exported ${allPatterns.length} extracted pattern(s) as CSV.`, 'success');
  });

  // =========================================================================
  // 2. MULTI-DOCUMENT PAGE COMPOSER (#panel-composer)
  // =========================================================================
  const compState = {
    sources: [], // { id, name, bytes, pageCount, thumbs: [{ pageIndex, url }] }
    targetPages: [], // { uid, sourceId, sourceName, pageIndex, rotation, thumbUrl }
    nextSeq: 1,
  };

  async function addComposerSources(entries) {
    if (!entries?.length) return;
    try {
      const pdfJs = await getPdfJs();
      for (const { name, bytes } of entries) {
        const hdr = validatePdfHeader(bytes);
        if (!hdr.ok) { notify(`Skipped "${name}": ${hdr.error}`, 'warning'); continue; }
        setProgress(25, `Rendering page deck for ${name}...`);
        const pdfDoc = await pdfJs.getDocument({ data: bytes.slice() }).promise;
        const thumbs = [];
        const limit = Math.min(pdfDoc.numPages, 36);
        for (let p = 1; p <= limit; p++) {
          const page = await pdfDoc.getPage(p);
          const vp = page.getViewport({ scale: 0.24 });
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(vp.width));
          c.height = Math.max(1, Math.round(vp.height));
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.78));
          releaseCanvas(c);
          if (typeof page.cleanup === 'function') page.cleanup();
          thumbs.push({ pageIndex: p - 1, url: blob ? URL.createObjectURL(blob) : '' });
          if (p % 6 === 0) await yieldToBrowser();
        }
        for (let p = limit + 1; p <= pdfDoc.numPages; p++) {
          thumbs.push({ pageIndex: p - 1, url: '' });
        }
        const total = pdfDoc.numPages;
        if (typeof pdfDoc.destroy === 'function') { try { await pdfDoc.destroy(); } catch {} }
        compState.sources.push({
          id: `csrc_${compState.nextSeq++}`,
          name,
          bytes: bytes.slice(), // immutable copy
          pageCount: total,
          thumbs,
        });
      }
      setProgress(null);
      renderComposerUI();
      notify(`Loaded ${entries.length} source PDF(s) into Page Composer.`, 'success');
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    }
  }

  function renderComposerUI() {
    const decksEl = $('compSourceDecks');
    const targetEl = $('compTargetList');
    if (!decksEl || !targetEl) return;

    decksEl.innerHTML = compState.sources.length
      ? compState.sources.map((src) =>
          `<div class="phx-subcard">` +
            `<div class="action-row-spread" style="margin-bottom:8px;">` +
              `<strong class="truncate">${escHtml(src.name)} <span class="mono field-hint">(${src.pageCount}p)</span></strong>` +
              `<div class="action-row">` +
                `<button type="button" class="btn btn-sm" data-comp-addall="${src.id}">+ Copy All Pages</button>` +
                `<button type="button" class="btn btn-sm btn-danger" data-comp-rmsrc="${src.id}">Remove</button>` +
              `</div>` +
            `</div>` +
            `<div class="phx-deck-grid">` +
              src.thumbs.map((t) =>
                `<div class="phx-deck-thumb">` +
                  `<div class="phx-deck-img">${t.url ? `<img src="${t.url}" alt="Page ${t.pageIndex + 1}">` : `<span class="mono">p.${t.pageIndex + 1}</span>`}</div>` +
                  `<div class="action-row-spread" style="margin-top:4px;">` +
                    `<span class="mono" style="font-size:11px;">p.${t.pageIndex + 1}</span>` +
                    `<button type="button" class="btn btn-sm" style="height:22px;min-height:22px;padding:0 6px;font-size:11px;" data-comp-copy="${src.id}:${t.pageIndex}">+ Copy</button>` +
                  `</div>` +
                `</div>`
              ).join('') +
            `</div>` +
          `</div>`
        ).join('')
      : `<div class="empty-box"><strong>No source PDFs loaded</strong><p>Load your open Studio tabs or drop 2+ PDFs above to copy and compose pages across documents.</p></div>`;

    if ($('compTargetCount')) $('compTargetCount').textContent = `${compState.targetPages.length} page(s) in composition`;
    if ($('compDownloadBtn')) $('compDownloadBtn').disabled = compState.targetPages.length === 0;
    if ($('compOpenStudioBtn')) $('compOpenStudioBtn').disabled = compState.targetPages.length === 0;

    targetEl.innerHTML = compState.targetPages.length
      ? compState.targetPages.map((pg, idx) =>
          `<div class="file-row">` +
            `<div class="file-row-info">` +
              `<div class="file-row-thumb">${pg.thumbUrl ? `<img src="${pg.thumbUrl}" alt="" style="transform:rotate(${pg.rotation}deg);">` : `p.${pg.pageIndex + 1}`}</div>` +
              `<div class="file-row-text">` +
                `<div class="file-row-name truncate">${idx + 1}. ${escHtml(pg.sourceName)} — Page ${pg.pageIndex + 1}</div>` +
                `<div class="file-row-meta mono">Rotation: ${pg.rotation}°</div>` +
              `</div>` +
            `</div>` +
            `<div class="file-row-actions">` +
              `<button type="button" class="btn btn-sm" data-ct-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>` +
              `<button type="button" class="btn btn-sm" data-ct-dn="${idx}" ${idx === compState.targetPages.length - 1 ? 'disabled' : ''}>↓</button>` +
              `<button type="button" class="btn btn-sm" data-ct-rot="${idx}">↻</button>` +
              `<button type="button" class="btn btn-sm btn-danger" data-ct-del="${idx}">✕</button>` +
            `</div>` +
          `</div>`
        ).join('')
      : `<div class="field-hint">Click "+ Copy" on pages from any source PDF to assemble a brand-new PDF without modifying originals.</div>`;
  }

  async function buildComposedBytes() {
    const pdfLib = await getPdfLib();
    const outDoc = await pdfLib.PDFDocument.create();
    const loadedCache = new Map();
    for (const item of compState.targetPages) {
      let srcDoc = loadedCache.get(item.sourceId);
      if (!srcDoc) {
        const srcEntry = compState.sources.find((s) => s.id === item.sourceId);
        if (!srcEntry) continue;
        srcDoc = await pdfLib.PDFDocument.load(srcEntry.bytes);
        loadedCache.set(item.sourceId, srcDoc);
      }
      const [copied] = await outDoc.copyPages(srcDoc, [item.pageIndex]);
      if (item.rotation) {
        const cur = copied.getRotation()?.angle || 0;
        copied.setRotation(pdfLib.degrees((cur + item.rotation) % 360));
      }
      outDoc.addPage(copied);
    }
    return outDoc.save({ useObjectStreams: true });
  }

  wireDropzone($('compDropzone'), $('compFileInput'), async (files) => {
    const list = [];
    for (const f of files) {
      if (!f || !f.name.toLowerCase().endsWith('.pdf')) continue;
      list.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
    }
    if (list.length) await addComposerSources(list);
  });

  $('compLoadOpenBtn')?.addEventListener('click', async () => {
    const openDocs = studio.getOpenDocuments();
    if (!openDocs.length) return notify('No PDFs are currently open in Studio.', 'warning');
    await addComposerSources(openDocs.map((d) => ({ name: d.name, bytes: d.bytes })));
  });

  $('compSourceDecks')?.addEventListener('click', (e) => {
    const cp = e.target.closest('[data-comp-copy]');
    if (cp) {
      const [srcId, pIdxStr] = cp.dataset.compCopy.split(':');
      const pIdx = Number(pIdxStr);
      const src = compState.sources.find((s) => s.id === srcId);
      if (!src) return;
      compState.targetPages.push({
        uid: compState.nextSeq++,
        sourceId: src.id,
        sourceName: src.name,
        pageIndex: pIdx,
        rotation: 0,
        thumbUrl: src.thumbs[pIdx]?.url || '',
      });
      renderComposerUI();
      return;
    }
    const addAll = e.target.closest('[data-comp-addall]');
    if (addAll) {
      const src = compState.sources.find((s) => s.id === addAll.dataset.compAddall);
      if (!src) return;
      for (let i = 0; i < src.pageCount; i++) {
        compState.targetPages.push({
          uid: compState.nextSeq++,
          sourceId: src.id,
          sourceName: src.name,
          pageIndex: i,
          rotation: 0,
          thumbUrl: src.thumbs[i]?.url || '',
        });
      }
      renderComposerUI();
      return;
    }
    const rm = e.target.closest('[data-comp-rmsrc]');
    if (rm) {
      const id = rm.dataset.compRmsrc;
      const idx = compState.sources.findIndex((s) => s.id === id);
      if (idx !== -1) {
        compState.sources[idx].thumbs.forEach((t) => { if (t.url) URL.revokeObjectURL(t.url); });
        compState.sources.splice(idx, 1);
        compState.targetPages = compState.targetPages.filter((p) => p.sourceId !== id);
        renderComposerUI();
      }
    }
  });

  $('compTargetList')?.addEventListener('click', (e) => {
    const up = e.target.closest('[data-ct-up]');
    const dn = e.target.closest('[data-ct-dn]');
    const rot = e.target.closest('[data-ct-rot]');
    const del = e.target.closest('[data-ct-del]');
    if (up) { const i = Number(up.dataset.ctUp); [compState.targetPages[i - 1], compState.targetPages[i]] = [compState.targetPages[i], compState.targetPages[i - 1]]; renderComposerUI(); }
    if (dn) { const i = Number(dn.dataset.ctDn); [compState.targetPages[i + 1], compState.targetPages[i]] = [compState.targetPages[i], compState.targetPages[i + 1]]; renderComposerUI(); }
    if (rot) { const i = Number(rot.dataset.ctRot); compState.targetPages[i].rotation = (compState.targetPages[i].rotation + 90) % 360; renderComposerUI(); }
    if (del) { compState.targetPages.splice(Number(del.dataset.ctDel), 1); renderComposerUI(); }
  });

  $('compClearBtn')?.addEventListener('click', () => { compState.targetPages = []; renderComposerUI(); });

  $('compDownloadBtn')?.addEventListener('click', async () => {
    if (!compState.targetPages.length) return;
    try {
      setProgress(40, 'Composing new PDF...');
      const bytes = await buildComposedBytes();
      downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `composed-${compState.targetPages.length}p.pdf`);
      logHistory('Page Composer', `${compState.targetPages.length} pages composed`);
      setProgress(null);
      notify(`Downloaded composed PDF (${compState.targetPages.length} pages, ${formatBytes(bytes.byteLength)}).`, 'success');
    } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
  });

  $('compOpenStudioBtn')?.addEventListener('click', async () => {
    if (!compState.targetPages.length) return;
    try {
      setProgress(40, 'Building composed PDF for Studio...');
      const bytes = await buildComposedBytes();
      setProgress(null);
      await studio.openDocument(bytes, `composed-${compState.targetPages.length}p.pdf`);
      notify('Opened composed PDF as a new tab in Studio (originals untouched).', 'success');
    } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
  });

  $('compMergeOpenBtn')?.addEventListener('click', async () => {
    const openDocs = studio.getOpenDocuments();
    if (openDocs.length < 2) return notify('Open at least 2 PDF tabs in Studio to use 1-Click Merge Open Tabs.', 'warning');
    try {
      setProgress(35, `Merging ${openDocs.length} open Studio tabs...`);
      const pdfLib = await getPdfLib();
      const outDoc = await pdfLib.PDFDocument.create();
      for (const d of openDocs) {
        const src = await pdfLib.PDFDocument.load(d.bytes);
        const pages = await outDoc.copyPages(src, src.getPageIndices());
        pages.forEach((p) => outDoc.addPage(p));
      }
      const bytes = await outDoc.save({ useObjectStreams: true });
      setProgress(null);
      await studio.openDocument(bytes, `merged-${openDocs.length}-open-tabs.pdf`);
      logHistory('Merge Open Tabs', `${openDocs.length} tabs merged`);
      notify(`Merged ${openDocs.length} open tabs into a new Studio tab (originals untouched).`, 'success');
    } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
  });

  // =========================================================================
  // 3. VISUAL WORKFLOW BUILDER (#panel-workflow)
  // =========================================================================
  const wfState = {
    steps: [
      { id: 'w1', type: 'normalize', config: { preset: 'A4', autoOrientation: true } },
      { id: 'w2', type: 'page_numbers', config: { position: 'bottom-center', startAt: 1, prefix: 'Page ' } },
      { id: 'w3', type: 'compress_lossless', config: {} },
    ],
    files: [], // { id, name, bytes }
    outputs: [], // { name, bytes }
    presets: loadSavedWorkflows(),
    abortCtrl: null,
    seq: 10,
  };

  function renderWorkflowPresets() {
    const sel = $('wfPresetSelect');
    const batchOp = $('batchOpSelect');
    if (sel) {
      sel.innerHTML = wfState.presets.map((p) => `<option value="${escHtml(p.id)}">${escHtml(p.name)} (${p.steps.length} steps)</option>`).join('');
    }
    if (batchOp) {
      const existingGroup = batchOp.querySelector('optgroup[data-wf-group]');
      if (existingGroup) existingGroup.remove();
      const grp = document.createElement('optgroup');
      grp.label = 'Saved Workflow Presets';
      grp.dataset.wfGroup = '1';
      wfState.presets.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = `preset:${p.id}`;
        opt.textContent = `Workflow: ${p.name} (${p.steps.length} steps)`;
        grp.appendChild(opt);
      });
      batchOp.appendChild(grp);
    }
  }

  function renderWorkflowPalette() {
    const mount = $('wfPalette');
    if (!mount) return;
    mount.innerHTML = WORKFLOW_STEP_CATALOG.map((cat) =>
      `<button type="button" class="phx-wf-pal-btn" data-wf-add="${cat.type}" title="${escHtml(cat.desc || '')}">` +
        `<strong>+ ${escHtml(cat.label)}</strong>` +
        `<span>${escHtml(cat.category)}</span>` +
      `</button>`
    ).join('');
  }

  function renderStepConfigHtml(step, idx) {
    const cfg = step.config || {};
    switch (step.type) {
      case 'rotate':
        return `<select class="select select-sm" data-wf-cfg="${idx}:degrees"><option value="90"${Number(cfg.degrees ?? 90) === 90 ? ' selected' : ''}>+90° CW</option><option value="180"${Number(cfg.degrees) === 180 ? ' selected' : ''}>180°</option><option value="270"${Number(cfg.degrees) === 270 ? ' selected' : ''}>270° (−90°)</option></select>`;
      case 'normalize':
        return `<select class="select select-sm" data-wf-cfg="${idx}:preset"><option value="A4"${(cfg.preset || 'A4') === 'A4' ? ' selected' : ''}>A4</option><option value="Letter"${cfg.preset === 'Letter' ? ' selected' : ''}>US Letter</option><option value="Legal"${cfg.preset === 'Legal' ? ' selected' : ''}>US Legal</option></select>`;
      case 'watermark':
        return `<input type="text" class="input input-sm" data-wf-cfg="${idx}:text" value="${escHtml(cfg.text || 'CONFIDENTIAL')}" placeholder="Watermark text">`;
      case 'page_numbers':
        return `<select class="select select-sm" data-wf-cfg="${idx}:position"><option value="bottom-center"${(cfg.position || 'bottom-center') === 'bottom-center' ? ' selected' : ''}>Bottom Center</option><option value="bottom-right"${cfg.position === 'bottom-right' ? ' selected' : ''}>Bottom Right</option><option value="top-right"${cfg.position === 'top-right' ? ' selected' : ''}>Top Right</option></select>`;
      case 'header_footer':
        return `<div class="action-row" style="gap:6px;"><input type="text" class="input input-sm" data-wf-cfg="${idx}:headerText" value="${escHtml(cfg.headerText || '')}" placeholder="Header text"><input type="text" class="input input-sm" data-wf-cfg="${idx}:footerText" value="${escHtml(cfg.footerText || 'Page {page} of {total}')}" placeholder="Footer text"></div>`;
      case 'bates':
        return `<div class="action-row" style="gap:6px;"><input type="text" class="input input-sm mono" style="max-width:120px;" data-wf-cfg="${idx}:prefix" value="${escHtml(cfg.prefix || 'DOC-')}" placeholder="Prefix"><input type="number" class="input input-sm mono" style="max-width:90px;" data-wf-cfg="${idx}:startNumber" value="${Number(cfg.startNumber) || 1}" min="1"></div>`;
      case 'protect':
        return `<input type="password" class="input input-sm" data-wf-cfg="${idx}:userPassword" value="${escHtml(cfg.userPassword || '')}" placeholder="Required open password">`;
      default:
        return `<span class="field-hint">Uses deterministic default parameters.</span>`;
    }
  }

  function renderWorkflowSteps() {
    const listEl = $('wfStepList');
    if (!listEl) return;
    const val = validateWorkflowSteps(wfState.steps);
    const valEl = $('wfValidationBanner');
    if (valEl) {
      if (!val.valid) showStatusBanner(valEl, val.errors.join(' | '), 'danger', 'Workflow Validation Error');
      else if (val.warnings.length) showStatusBanner(valEl, val.warnings.join(' | '), 'warning', 'Workflow Notice');
      else showStatusBanner(valEl, `Pipeline valid (${wfState.steps.length} executable steps).`, 'success');
    }
    if ($('wfRunBtn')) $('wfRunBtn').disabled = !val.valid || wfState.files.length === 0;

    listEl.innerHTML = wfState.steps.length
      ? wfState.steps.map((s, idx) => {
          const meta = WORKFLOW_STEP_CATALOG.find((c) => c.type === s.type);
          return (
            `<div class="phx-wf-step">` +
              `<div class="phx-wf-step-num mono">${idx + 1}</div>` +
              `<div class="phx-wf-step-body">` +
                `<div class="action-row-spread">` +
                  `<strong>${escHtml(meta?.label || s.type)}</strong>` +
                  `<div class="action-row" style="gap:4px;">` +
                    `<button type="button" class="btn btn-sm" data-wf-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>` +
                    `<button type="button" class="btn btn-sm" data-wf-dn="${idx}" ${idx === wfState.steps.length - 1 ? 'disabled' : ''}>↓</button>` +
                    `<button type="button" class="btn btn-sm btn-danger" data-wf-del="${idx}">✕</button>` +
                  `</div>` +
                `</div>` +
                `<div style="margin-top:6px;">${renderStepConfigHtml(s, idx)}</div>` +
              `</div>` +
            `</div>`
          );
        }).join('')
      : `<div class="empty-box"><strong>Empty workflow</strong><p>Add steps from the catalog on the left to build your automated pipeline.</p></div>`;
  }

  function renderWorkflowFiles() {
    const el = $('wfFileList');
    if (!el) return;
    if ($('wfRunBtn')) $('wfRunBtn').disabled = !validateWorkflowSteps(wfState.steps).valid || wfState.files.length === 0;
    el.innerHTML = wfState.files.length
      ? wfState.files.map((f, i) =>
          `<div class="file-row"><div class="file-row-info"><div class="file-row-thumb">PDF</div><div class="file-row-text"><div class="file-row-name truncate">${escHtml(f.name)}</div><div class="file-row-meta mono">${formatBytes(f.bytes.byteLength)}</div></div></div><button type="button" class="btn btn-sm btn-danger" data-wf-rmfile="${i}">Remove</button></div>`
        ).join('')
      : `<div class="field-hint">Drop 1 or more PDFs above or load open Studio tabs to execute this workflow.</div>`;
  }

  $('wfPalette')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wf-add]');
    if (!btn) return;
    const cat = WORKFLOW_STEP_CATALOG.find((c) => c.type === btn.dataset.wfAdd);
    if (!cat) return;
    wfState.steps.push({ id: `w_${wfState.seq++}`, type: cat.type, config: { ...(cat.defaultConfig || {}) } });
    renderWorkflowSteps();
  });

  $('wfStepList')?.addEventListener('click', (e) => {
    const up = e.target.closest('[data-wf-up]');
    const dn = e.target.closest('[data-wf-dn]');
    const del = e.target.closest('[data-wf-del]');
    if (up) { const i = Number(up.dataset.wfUp); [wfState.steps[i - 1], wfState.steps[i]] = [wfState.steps[i], wfState.steps[i - 1]]; renderWorkflowSteps(); }
    if (dn) { const i = Number(dn.dataset.wfDn); [wfState.steps[i + 1], wfState.steps[i]] = [wfState.steps[i], wfState.steps[i + 1]]; renderWorkflowSteps(); }
    if (del) { wfState.steps.splice(Number(del.dataset.wfDel), 1); renderWorkflowSteps(); }
  });

  $('wfStepList')?.addEventListener('input', (e) => {
    const inp = e.target.closest('[data-wf-cfg]');
    if (!inp) return;
    const [idxStr, key] = inp.dataset.wfCfg.split(':');
    const step = wfState.steps[Number(idxStr)];
    if (!step) return;
    step.config = step.config || {};
    step.config[key] = inp.type === 'number' || key === 'degrees' ? Number(inp.value) : inp.value;
    const val = validateWorkflowSteps(wfState.steps);
    if ($('wfRunBtn')) $('wfRunBtn').disabled = !val.valid || wfState.files.length === 0;
  });

  $('wfSavePresetBtn')?.addEventListener('click', () => {
    const name = ($('wfPresetName')?.value || '').trim();
    if (!name) return notify('Enter a preset name before saving.', 'warning');
    const val = validateWorkflowSteps(wfState.steps);
    if (!val.valid) return notify(val.errors[0], 'danger');
    const preset = { id: `wf_${Date.now()}`, name, steps: JSON.parse(JSON.stringify(wfState.steps)) };
    wfState.presets.push(preset);
    persistSavedWorkflows(wfState.presets);
    renderWorkflowPresets();
    if ($('wfPresetName')) $('wfPresetName').value = '';
    notify(`Saved workflow preset "${name}".`, 'success');
  });

  $('wfLoadPresetBtn')?.addEventListener('click', () => {
    const id = $('wfPresetSelect')?.value;
    const p = wfState.presets.find((x) => x.id === id);
    if (!p) return;
    wfState.steps = JSON.parse(JSON.stringify(p.steps));
    renderWorkflowSteps();
    notify(`Loaded preset "${p.name}".`, 'info');
  });

  $('wfDelPresetBtn')?.addEventListener('click', () => {
    const id = $('wfPresetSelect')?.value;
    if (!id) return;
    wfState.presets = wfState.presets.filter((x) => x.id !== id);
    if (!wfState.presets.length) wfState.presets = [...BUILTIN_WORKFLOW_TEMPLATES];
    persistSavedWorkflows(wfState.presets);
    renderWorkflowPresets();
    notify('Removed workflow preset.', 'info');
  });

  wireDropzone($('wfDropzone'), $('wfFileInput'), async (files) => {
    for (const f of files) {
      if (!f || !f.name.toLowerCase().endsWith('.pdf')) continue;
      wfState.files.push({ id: wfState.seq++, name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
    }
    renderWorkflowFiles();
  });

  $('wfAddOpenBtn')?.addEventListener('click', () => {
    const openDocs = studio.getOpenDocuments();
    if (!openDocs.length) return notify('No PDFs are open in Studio.', 'warning');
    openDocs.forEach((d) => wfState.files.push({ id: wfState.seq++, name: d.name, bytes: d.bytes.slice() }));
    renderWorkflowFiles();
    notify(`Added ${openDocs.length} open Studio PDF(s).`, 'success');
  });

  $('wfFileList')?.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-wf-rmfile]');
    if (rm) { wfState.files.splice(Number(rm.dataset.wfRmfile), 1); renderWorkflowFiles(); }
  });

  $('wfCancelBtn')?.addEventListener('click', () => {
    if (wfState.abortCtrl) wfState.abortCtrl.abort();
  });

  $('wfRunBtn')?.addEventListener('click', async () => {
    if (!wfState.files.length) return;
    const val = validateWorkflowSteps(wfState.steps);
    if (!val.valid) return notify(val.errors.join(' '), 'danger');
    wfState.outputs = [];
    wfState.abortCtrl = new AbortController();
    $('wfCancelBtn')?.classList.remove('hidden');
    $('wfDownloadBtn')?.classList.add('hidden');
    const logEl = $('wfRunLog');
    if (logEl) logEl.innerHTML = '';

    try {
      const pdfLib = await getPdfLib();
      for (let i = 0; i < wfState.files.length; i++) {
        if (wfState.abortCtrl.signal.aborted) break;
        const f = wfState.files[i];
        try {
          const res = await executeWorkflowOnPdf(pdfLib, f.bytes, wfState.steps, {
            signal: wfState.abortCtrl.signal,
            onStepProgress: ({ stepIndex, totalSteps, label }) => {
              const pct = Math.round(((i + (stepIndex + 1) / totalSteps) / wfState.files.length) * 100);
              setProgress(pct, `${f.name}: Step ${stepIndex + 1}/${totalSteps} (${label})`, () => wfState.abortCtrl?.abort());
            },
          });
          wfState.outputs.push({ name: `${stripExt(f.name)}-workflow.pdf`, bytes: res.bytes });
          if (logEl) {
            logEl.innerHTML += `<div class="audit-row"><span class="audit-status pass">DONE</span><div><div class="audit-label">${escHtml(f.name)}</div><div class="audit-detail mono">${formatBytes(f.bytes.byteLength)} → ${formatBytes(res.bytes.byteLength)} (${res.stepResults.length} steps)</div></div></div>`;
          }
        } catch (fileErr) {
          if (logEl) {
            logEl.innerHTML += `<div class="audit-row"><span class="audit-status fail">ERROR</span><div><div class="audit-label">${escHtml(f.name)}</div><div class="audit-detail">${escHtml(fileErr.message || String(fileErr))}</div></div></div>`;
          }
        }
        await yieldToBrowser();
      }
      setProgress(null);
      $('wfCancelBtn')?.classList.add('hidden');
      if (wfState.outputs.length) {
        $('wfDownloadBtn')?.classList.remove('hidden');
        $('wfDownloadBtn').textContent = wfState.outputs.length === 1 ? 'Download Output PDF' : `Download All (${wfState.outputs.length}) as ZIP`;
        logHistory('PDF Workflow', `${wfState.steps.length} steps × ${wfState.outputs.length} PDF(s)`);
        notify(`Workflow completed on ${wfState.outputs.length}/${wfState.files.length} PDF(s).`, 'success');
      }
    } catch (err) {
      setProgress(null);
      $('wfCancelBtn')?.classList.add('hidden');
      notify(normalizePdfError(err), 'danger');
    }
  });

  $('wfDownloadBtn')?.addEventListener('click', async () => {
    if (!wfState.outputs.length) return;
    if (wfState.outputs.length === 1) {
      downloadBlob(new Blob([wfState.outputs[0].bytes], { type: 'application/pdf' }), wfState.outputs[0].name);
    } else {
      await downloadFilesAsZip(wfState.outputs.map((o) => ({ name: o.name, data: o.bytes })), `workflow-outputs-${wfState.outputs.length}.zip`);
    }
  });

  renderWorkflowPalette();
  renderWorkflowPresets();
  renderWorkflowSteps();
  renderWorkflowFiles();

  // =========================================================================
  // 4. BATCH PROCESSING CENTER (#panel-batch)
  // =========================================================================
  const batchState = {
    queue: [], // { id, name, bytes, status, outputBytes, outputName, error }
    running: false,
    paused: false,
    abortCtrl: null,
    seq: 1,
  };

  function getBatchStepsFromUI() {
    const op = $('batchOpSelect')?.value || 'compress_lossless';
    if (op.startsWith('preset:')) {
      const pid = op.slice(7);
      const p = wfState.presets.find((x) => x.id === pid);
      if (p) return p.steps;
    }
    const paramVal = ($('batchParamInput')?.value || '').trim();
    if (op === 'watermark') return [{ id: 'b1', type: 'watermark', config: { text: paramVal || 'CONFIDENTIAL', opacity: 0.25, rotate: 35, fontSize: 42 } }];
    if (op === 'normalize') return [{ id: 'b1', type: 'normalize', config: { preset: paramVal || 'A4', autoOrientation: true } }];
    if (op === 'rotate') return [{ id: 'b1', type: 'rotate', config: { degrees: Number(paramVal) || 90 } }];
    if (op === 'bates') return [{ id: 'b1', type: 'bates', config: { prefix: paramVal || 'BATCH-', startNumber: 1, digits: 5 } }];
    return [{ id: 'b1', type: op, config: {} }];
  }

  function syncBatchParamUI() {
    const op = $('batchOpSelect')?.value || '';
    const wrap = $('batchParamWrap');
    const lbl = $('batchParamLabel');
    const inp = $('batchParamInput');
    if (!wrap || !lbl || !inp) return;
    if (op === 'watermark') { wrap.classList.remove('hidden'); lbl.textContent = 'Watermark Text'; inp.value = 'CONFIDENTIAL'; }
    else if (op === 'normalize') { wrap.classList.remove('hidden'); lbl.textContent = 'Target Page Size (A4 / Letter / Legal)'; inp.value = 'A4'; }
    else if (op === 'rotate') { wrap.classList.remove('hidden'); lbl.textContent = 'Rotation Angle (90 / 180 / 270)'; inp.value = '90'; }
    else if (op === 'bates') { wrap.classList.remove('hidden'); lbl.textContent = 'Bates Prefix'; inp.value = 'BATCH-'; }
    else { wrap.classList.add('hidden'); }
  }

  function renderBatchQueue() {
    const listEl = $('batchQueueList');
    if (!listEl) return;
    const doneCount = batchState.queue.filter((q) => q.status === 'done').length;
    const failCount = batchState.queue.filter((q) => q.status === 'error' || q.status === 'failed').length;
    if ($('batchRunBtn')) $('batchRunBtn').disabled = batchState.running || batchState.queue.length === 0;
    if ($('batchZipBtn')) $('batchZipBtn').classList.toggle('hidden', doneCount === 0);
    if ($('batchRetryBtn')) $('batchRetryBtn').classList.toggle('hidden', failCount === 0 || batchState.running);
    if ($('batchQueueMeta')) {
      $('batchQueueMeta').textContent = `${batchState.queue.length} queued · ${doneCount} completed · ${failCount} failed`;
    }

    listEl.innerHTML = batchState.queue.length
      ? batchState.queue.map((item, idx) => {
          const stClass = item.status === 'done' ? 'pass' : (item.status === 'error' || item.status === 'failed') ? 'fail' : 'warn';
          return (
            `<div class="file-row">` +
              `<div class="file-row-info">` +
                `<div class="file-row-thumb">${idx + 1}</div>` +
                `<div class="file-row-text">` +
                  `<div class="file-row-name truncate">${escHtml(item.name)}</div>` +
                  `<div class="file-row-meta mono">${formatBytes(item.bytes.byteLength)}${item.outputBytes ? ` → ${formatBytes(item.outputBytes.byteLength)}` : ''}${item.error ? ` · ${escHtml(item.error)}` : ''}</div>` +
                `</div>` +
              `</div>` +
              `<div class="file-row-actions">` +
                `<span class="audit-status ${stClass}">${escHtml(item.status.toUpperCase())}</span>` +
                `${item.outputBytes ? `<button type="button" class="btn btn-sm" data-batch-dl="${idx}">Download</button>` : ''}` +
                `<button type="button" class="btn btn-sm btn-danger" data-batch-rm="${idx}" ${batchState.running ? 'disabled' : ''}>Remove</button>` +
              `</div>` +
            `</div>`
          );
        }).join('')
      : `<div class="empty-box"><strong>Batch queue is empty</strong><p>Drop multiple PDFs above or click "Add Open Studio Tabs". Files process sequentially 1-at-a-time to stay memory-safe.</p></div>`;
  }

  async function runBatchItems(onlyFailed = false) {
    if (batchState.running || !batchState.queue.length) return;
    const steps = getBatchStepsFromUI();
    const val = validateWorkflowSteps(steps);
    if (!val.valid) return notify(val.errors[0], 'danger');

    batchState.running = true;
    batchState.paused = false;
    batchState.abortCtrl = new AbortController();
    $('batchPauseBtn')?.classList.remove('hidden');
    $('batchCancelBtn')?.classList.remove('hidden');
    if ($('batchPauseBtn')) $('batchPauseBtn').textContent = 'Pause';
    renderBatchQueue();

    const targets = onlyFailed
      ? batchState.queue.filter((q) => q.status === 'error' || q.status === 'failed' || q.status === 'cancelled')
      : batchState.queue;
    targets.forEach((t) => { t.status = 'pending'; t.error = ''; });

    try {
      const pdfLib = await getPdfLib();
      const total = targets.length;
      const summary = await runSequentialBatchQueue(
        targets,
        async (item) => {
          const res = await executeWorkflowOnPdf(pdfLib, item.bytes, steps, { signal: batchState.abortCtrl.signal });
          return { bytes: res.bytes, outputName: `${stripExt(item.name)}-batch.pdf` };
        },
        {
          isPaused: () => batchState.paused,
          isCancelled: () => Boolean(batchState.abortCtrl?.signal?.aborted),
          onItemUpdate: (item, index) => {
            const pct = Math.round(((index + (item.status === 'done' || item.status === 'error' ? 1 : 0.4)) / Math.max(1, total)) * 100);
            setProgress(pct, `Batch ${index + 1}/${total}: ${item.name} (${item.status})`, () => batchState.abortCtrl?.abort());
            renderBatchQueue();
          },
        }
      );
      setProgress(null);
      if (summary.failures.length) {
        showStatusBanner($('batchFailureReport'), summary.failures.map((f) => `${f.name}: ${f.error}`).join(' | '), 'warning', `${summary.failures.length} File(s) Failed`);
      } else {
        showStatusBanner($('batchFailureReport'), '');
      }
      logHistory('Batch Center', `${summary.completed}/${targets.length} succeeded`);
      notify(`Batch complete: ${summary.completed} succeeded, ${summary.failed} failed${summary.cancelled ? `, ${summary.cancelled} cancelled` : ''}.`, summary.failed ? 'warning' : 'success');
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    } finally {
      batchState.running = false;
      batchState.paused = false;
      $('batchPauseBtn')?.classList.add('hidden');
      $('batchCancelBtn')?.classList.add('hidden');
      renderBatchQueue();
    }
  }

  $('batchOpSelect')?.addEventListener('change', syncBatchParamUI);
  syncBatchParamUI();

  wireDropzone($('batchDropzone'), $('batchFileInput'), async (files) => {
    for (const f of files) {
      if (!f || !f.name.toLowerCase().endsWith('.pdf')) continue;
      batchState.queue.push({ id: batchState.seq++, name: f.name, bytes: new Uint8Array(await f.arrayBuffer()), status: 'pending', outputBytes: null, outputName: '', error: '' });
    }
    renderBatchQueue();
  });

  $('batchAddOpenBtn')?.addEventListener('click', () => {
    const openDocs = studio.getOpenDocuments();
    if (!openDocs.length) return notify('No PDFs are open in Studio.', 'warning');
    openDocs.forEach((d) => batchState.queue.push({ id: batchState.seq++, name: d.name, bytes: d.bytes.slice(), status: 'pending', outputBytes: null, outputName: '', error: '' }));
    renderBatchQueue();
    notify(`Queued ${openDocs.length} open Studio PDF(s).`, 'success');
  });

  $('batchQueueList')?.addEventListener('click', (e) => {
    const dl = e.target.closest('[data-batch-dl]');
    if (dl) {
      const it = batchState.queue[Number(dl.dataset.batchDl)];
      if (it?.outputBytes) downloadBlob(new Blob([it.outputBytes], { type: 'application/pdf' }), it.outputName || `${stripExt(it.name)}-batch.pdf`);
      return;
    }
    const rm = e.target.closest('[data-batch-rm]');
    if (rm && !batchState.running) {
      batchState.queue.splice(Number(rm.dataset.batchRm), 1);
      renderBatchQueue();
    }
  });

  $('batchRunBtn')?.addEventListener('click', () => runBatchItems(false));
  $('batchRetryBtn')?.addEventListener('click', () => runBatchItems(true));
  $('batchPauseBtn')?.addEventListener('click', () => {
    batchState.paused = !batchState.paused;
    $('batchPauseBtn').textContent = batchState.paused ? 'Resume' : 'Pause';
    notify(batchState.paused ? 'Batch paused after current file.' : 'Batch resumed.', 'info');
  });
  $('batchCancelBtn')?.addEventListener('click', () => { batchState.abortCtrl?.abort(); });
  $('batchClearBtn')?.addEventListener('click', () => {
    if (batchState.running) return;
    batchState.queue = [];
    showStatusBanner($('batchFailureReport'), '');
    renderBatchQueue();
  });
  $('batchZipBtn')?.addEventListener('click', async () => {
    const done = batchState.queue.filter((q) => q.status === 'done' && q.outputBytes);
    if (!done.length) return;
    await downloadFilesAsZip(done.map((d) => ({ name: d.outputName, data: d.outputBytes })), `batch-pdf-outputs-${done.length}.zip`);
  });
  renderBatchQueue();

  // =========================================================================
  // 5. VISUAL FORMS STUDIO (#panel-forms)
  // =========================================================================
  const vfState = {
    name: '',
    bytes: null,
    pdfJsDoc: null,
    pageIdx: 0,
    total: 0,
    pageWidthPt: 595,
    pageHeightPt: 842,
    fields: [],
    dragStart: null,
    ptrId: null,
  };

  async function loadVisualFormPdf(bytes, name) {
    try {
      const hdr = validatePdfHeader(bytes);
      if (!hdr.ok) return notify(hdr.error, 'danger');
      if (vfState.pdfJsDoc && typeof vfState.pdfJsDoc.destroy === 'function') {
        try { await vfState.pdfJsDoc.destroy(); } catch {}
      }
      const pdfJs = await getPdfJs();
      const pdfLib = await getPdfLib();
      vfState.bytes = bytes.slice();
      vfState.name = name;
      vfState.pdfJsDoc = await pdfJs.getDocument({ data: bytes.slice() }).promise;
      vfState.total = vfState.pdfJsDoc.numPages;
      vfState.pageIdx = Math.min(vfState.pageIdx, vfState.total - 1);
      vfState.fields = await getPdfFormFields(pdfLib, bytes);

      $('vformWorkspace')?.classList.remove('hidden');
      if ($('vformFileMeta')) $('vformFileMeta').textContent = `${name} · ${vfState.total}p · ${vfState.fields.length} AcroForm field(s)`;
      await renderVisualFormPage();
      renderVisualFormFieldsList();
    } catch (err) {
      notify(normalizePdfError(err), 'danger');
    }
  }

  async function renderVisualFormPage() {
    if (!vfState.pdfJsDoc) return;
    const base = $('vformBaseCanvas');
    const ov = $('vformOverlayCanvas');
    if (!base || !ov) return;
    const page = await vfState.pdfJsDoc.getPage(vfState.pageIdx + 1);
    const vp1 = page.getViewport({ scale: 1 });
    vfState.pageWidthPt = vp1.width;
    vfState.pageHeightPt = vp1.height;
    const vp = page.getViewport({ scale: 1.15 });
    base.width = ov.width = Math.round(vp.width);
    base.height = ov.height = Math.round(vp.height);
    const ctx = base.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, base.width, base.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    if (typeof page.cleanup === 'function') page.cleanup();
    if ($('vformPageMeta')) $('vformPageMeta').textContent = `Page ${vfState.pageIdx + 1} / ${vfState.total}`;
    redrawVisualFormOverlay();
  }

  function redrawVisualFormOverlay(previewRect = null) {
    const ov = $('vformOverlayCanvas');
    if (!ov) return;
    const ctx = ov.getContext('2d');
    ctx.clearRect(0, 0, ov.width, ov.height);
    const sx = ov.width / Math.max(1, vfState.pageWidthPt);
    const sy = ov.height / Math.max(1, vfState.pageHeightPt);

    // Draw existing AcroForm widgets on current page
    vfState.fields.forEach((f, idx) => {
      if (f.rect && (f.pageIndex === vfState.pageIdx || f.pageIndex === null)) {
        const x = f.rect.x * sx;
        const y = (vfState.pageHeightPt - f.rect.y - f.rect.height) * sy;
        const w = Math.max(16, f.rect.width * sx);
        const h = Math.max(16, f.rect.height * sy);
        ctx.save();
        ctx.fillStyle = 'rgba(37, 99, 235, 0.12)';
        ctx.strokeStyle = f.required ? '#dc2626' : '#2563eb';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        ctx.setLineDash([]);
        ctx.fillStyle = '#1e3a8a';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillText(`#${idx + 1} ${f.name}${f.required ? '*' : ''}`, x + 3, Math.max(11, y - 3));
        ctx.restore();
      }
    });

    if (previewRect) {
      ctx.save();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2;
      ctx.fillRect(previewRect.x, previewRect.y, previewRect.w, previewRect.h);
      ctx.strokeRect(previewRect.x, previewRect.y, previewRect.w, previewRect.h);
      ctx.restore();
    }
  }

  function renderVisualFormFieldsList() {
    const mount = $('vformFieldsList');
    if (!mount) return;
    if ($('vfSaveFilledBtn')) $('vfSaveFilledBtn').disabled = vfState.fields.length === 0;
    if ($('vfValidateBtn')) $('vfValidateBtn').disabled = vfState.fields.length === 0;
    if ($('vfExportJsonBtn')) $('vfExportJsonBtn').disabled = vfState.fields.length === 0;
    if (!vfState.fields.length) {
      mount.innerHTML = `<div class="field-hint">No AcroForm fields detected yet. Select a field type above and click/drag on the PDF page to place one!</div>`;
      return;
    }
    mount.innerHTML = vfState.fields.map((f, idx) => {
      let ctrl = '';
      if (f.type === 'checkbox') {
        ctrl = `<label class="check-inline"><input type="checkbox" data-vf-fill="${escHtml(f.name)}"${f.value ? ' checked' : ''}><span>Checked</span></label>`;
      } else if (f.type === 'select' || f.type === 'dropdown' || f.type === 'radio' || f.type === 'listbox') {
        ctrl = `<select class="select select-sm" data-vf-fill="${escHtml(f.name)}"><option value="">— Select —</option>${(f.options || []).map((o) => `<option value="${escHtml(o)}"${o === f.value ? ' selected' : ''}>${escHtml(o)}</option>`).join('')}</select>`;
      } else if (f.type === 'signature') {
        ctrl = `<div class="field-hint">Cryptographic /Sig placeholder field (can be signed by external PKI tools or visually stamped in Studio).</div>`;
      } else if (f.multiline) {
        ctrl = `<textarea class="textarea" rows="2" data-vf-fill="${escHtml(f.name)}">${escHtml(String(f.value || ''))}</textarea>`;
      } else {
        ctrl = `<input type="text" class="input input-sm" data-vf-fill="${escHtml(f.name)}" value="${escHtml(String(f.value || ''))}" placeholder="${escHtml(f.tooltip || '')}">`;
      }
      return (
        `<div class="phx-subcard">` +
          `<div class="action-row-spread" style="margin-bottom:4px;">` +
            `<span class="field-label" style="margin:0;">#${idx + 1} ${escHtml(f.name)}${f.required ? ' <span style="color:#dc2626;">*</span>' : ''} <span class="mono field-hint">(${escHtml(f.type)})</span></span>` +
            `<div class="action-row" style="gap:4px;">` +
              `<button type="button" class="btn btn-sm" style="height:22px;min-height:22px;padding:0 6px;" data-vf-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>` +
              `<button type="button" class="btn btn-sm" style="height:22px;min-height:22px;padding:0 6px;" data-vf-dn="${idx}" ${idx === vfState.fields.length - 1 ? 'disabled' : ''}>↓</button>` +
            `</div>` +
          `</div>` +
          (f.tooltip ? `<div class="field-hint" style="margin-bottom:4px;">Tooltip: ${escHtml(f.tooltip)}</div>` : '') +
          ctrl +
        `</div>`
      );
    }).join('');
  }

  function readVisualFormValues() {
    const vals = {};
    document.querySelectorAll('#vformFieldsList [data-vf-fill]').forEach((el) => {
      vals[el.dataset.vfFill] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return vals;
  }

  async function placeVisualFormField(xPt, yFromTopPt, widthPt, heightPt) {
    if (!vfState.bytes) return;
    const type = $('vfType')?.value || 'text';
    const rawName = ($('vfName')?.value || '').trim() || `${type}_${vfState.fields.length + 1}`;
    const defVal = ($('vfDefault')?.value || '').trim();
    const tooltip = ($('vfTooltip')?.value || '').trim();
    const required = Boolean($('vfRequired')?.checked);
    const options = defVal || (type === 'radio' ? 'Yes, No' : 'Option 1, Option 2');

    try {
      setProgress(35, `Adding ${type} field "${rawName}"...`);
      const outBytes = await addBasicFormField(await getPdfLib(), vfState.bytes, {
        fieldType: type,
        name: rawName,
        pageNum: vfState.pageIdx + 1,
        x: Math.round(xPt),
        yFromTop: Math.round(yFromTopPt),
        width: Math.round(widthPt),
        height: Math.round(heightPt),
        defaultValue: defVal,
        options,
        required,
        tooltip,
      });
      setProgress(null);
      if ($('vfName')) $('vfName').value = `${type}_${vfState.fields.length + 2}`;
      await loadVisualFormPdf(outBytes, vfState.name);
      logHistory('Visual Forms', `Added ${type} "${rawName}"`);
      notify(`Placed ${type} field "${rawName}" on Page ${vfState.pageIdx + 1}.`, 'success');
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    }
  }

  const vfOv = $('vformOverlayCanvas');
  if (vfOv) {
    const getCanvasPt = (e) => {
      const r = vfOv.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(vfOv.width, (e.clientX - r.left) * (vfOv.width / Math.max(1, r.width)))),
        y: Math.max(0, Math.min(vfOv.height, (e.clientY - r.top) * (vfOv.height / Math.max(1, r.height)))),
      };
    };
    vfOv.addEventListener('pointerdown', (e) => {
      if (!vfState.bytes || vfState.ptrId !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      vfState.ptrId = e.pointerId;
      try { vfOv.setPointerCapture(e.pointerId); } catch {}
      vfState.dragStart = getCanvasPt(e);
    });
    vfOv.addEventListener('pointermove', (e) => {
      if (e.pointerId !== vfState.ptrId || !vfState.dragStart) return;
      const pt = getCanvasPt(e);
      redrawVisualFormOverlay({
        x: Math.min(vfState.dragStart.x, pt.x),
        y: Math.min(vfState.dragStart.y, pt.y),
        w: Math.max(16, Math.abs(pt.x - vfState.dragStart.x)),
        h: Math.max(16, Math.abs(pt.y - vfState.dragStart.y)),
      });
    });
    const finishVfDrag = async (e, commit) => {
      if (e.pointerId !== vfState.ptrId) return;
      try { vfOv.releasePointerCapture(e.pointerId); } catch {}
      const start = vfState.dragStart;
      vfState.ptrId = null;
      vfState.dragStart = null;
      if (!commit || !start) { redrawVisualFormOverlay(); return; }
      const pt = getCanvasPt(e);
      const sx = vfState.pageWidthPt / Math.max(1, vfOv.width);
      const sy = vfState.pageHeightPt / Math.max(1, vfOv.height);
      const rawW = Math.abs(pt.x - start.x) * sx;
      const rawH = Math.abs(pt.y - start.y) * sy;
      const type = $('vfType')?.value || 'text';
      const isBox = type === 'checkbox' || type === 'radio';
      const defaultW = isBox ? 20 : 190;
      const defaultH = (type === 'multiline' || type === 'listbox') ? 68 : type === 'signature' ? 48 : isBox ? 20 : 24;
      const xPt = Math.min(start.x, pt.x) * sx;
      const yPt = Math.min(start.y, pt.y) * sy;
      await placeVisualFormField(xPt, yPt, rawW > 14 ? rawW : defaultW, rawH > 14 ? rawH : defaultH);
    };
    vfOv.addEventListener('pointerup', (e) => finishVfDrag(e, true));
    vfOv.addEventListener('pointercancel', (e) => finishVfDrag(e, false));
  }

  wireDropzone($('vformDropzone'), $('vformFileInput'), async (files) => {
    const f = files[0];
    if (!f || !f.name.toLowerCase().endsWith('.pdf')) return notify('Select a valid PDF.', 'danger');
    await loadVisualFormPdf(new Uint8Array(await f.arrayBuffer()), f.name);
  });
  $('vformLoadOpenBtn')?.addEventListener('click', () => {
    if (!studio.state.bytes) return notify('No PDF is currently open in Studio.', 'warning');
    loadVisualFormPdf(studio.state.bytes, studio.state.name);
  });
  $('vformPrevBtn')?.addEventListener('click', () => { if (vfState.pageIdx > 0) { vfState.pageIdx--; renderVisualFormPage(); } });
  $('vformNextBtn')?.addEventListener('click', () => { if (vfState.pageIdx < vfState.total - 1) { vfState.pageIdx++; renderVisualFormPage(); } });

  $('vformFieldsList')?.addEventListener('click', async (e) => {
    const up = e.target.closest('[data-vf-up]');
    const dn = e.target.closest('[data-vf-dn]');
    if (!up && !dn) return;
    const i = Number(up ? up.dataset.vfUp : dn.dataset.vfDn);
    const swapIdx = up ? i - 1 : i + 1;
    if (swapIdx < 0 || swapIdx >= vfState.fields.length) return;
    const order = vfState.fields.map((f) => f.name);
    [order[i], order[swapIdx]] = [order[swapIdx], order[i]];
    try {
      const outBytes = await reorderPdfFormTabOrder(await getPdfLib(), vfState.bytes, order);
      await loadVisualFormPdf(outBytes, vfState.name);
      notify('Updated form tab order.', 'success');
    } catch (err) { notify(normalizePdfError(err), 'danger'); }
  });

  $('vfValidateBtn')?.addEventListener('click', () => {
    const res = validatePdfFormValues(vfState.fields, readVisualFormValues());
    showStatusBanner(
      $('vfValidationBanner'),
      res.valid ? `All ${vfState.fields.length} field(s) passed validation.` : res.errors.map((e) => e.message).join(' | '),
      res.valid ? 'success' : 'warning',
      res.valid ? 'Form Validated' : 'Validation Issues'
    );
  });

  $('vfSaveFilledBtn')?.addEventListener('click', async () => {
    if (!vfState.bytes) return;
    const values = readVisualFormValues();
    const res = validatePdfFormValues(vfState.fields, values);
    if (!res.valid) {
      showStatusBanner($('vfValidationBanner'), res.errors.map((e) => e.message).join(' | '), 'warning', 'Fix Required Fields First');
      return;
    }
    try {
      const flatten = Boolean($('vfFlattenChk')?.checked);
      const out = await fillAndOptionallyFlattenForm(await getPdfLib(), vfState.bytes, values, flatten);
      downloadBlob(new Blob([out], { type: 'application/pdf' }), `${stripExt(vfState.name)}-${flatten ? 'flattened' : 'filled'}-form.pdf`);
      logHistory('Visual Forms', `${vfState.name} (${flatten ? 'flattened' : 'fillable'})`);
      notify(`Saved ${flatten ? 'flattened' : 'fillable'} AcroForm PDF.`, 'success');
    } catch (err) { notify(normalizePdfError(err), 'danger'); }
  });

  $('vfExportJsonBtn')?.addEventListener('click', async () => {
    if (!vfState.bytes) return;
    try {
      const liveVals = readVisualFormValues();
      const exported = await exportPdfFormDataJson(await getPdfLib(), vfState.bytes);
      const merged = { ...exported, fields: { ...exported.fields, ...liveVals } };
      downloadText(JSON.stringify(merged, null, 2), `${stripExt(vfState.name)}-form-data.json`, 'application/json');
      logHistory('Export Form JSON', vfState.name);
      notify(`Exported ${Object.keys(merged.fields).length} form field value(s) to JSON.`, 'success');
    } catch (err) { notify(normalizePdfError(err), 'danger'); }
  });

  $('vfImportJsonInput')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || !vfState.bytes) return;
    try {
      const parsed = JSON.parse(await f.text());
      const out = await importPdfFormDataJson(await getPdfLib(), vfState.bytes, parsed, false);
      await loadVisualFormPdf(out, vfState.name);
      logHistory('Import Form JSON', `${vfState.name} ← ${f.name}`);
      notify(`Imported form data from ${f.name} cleanly.`, 'success');
    } catch (err) { notify(normalizePdfError(err), 'danger'); }
  });

  $('vfDownloadDesignBtn')?.addEventListener('click', () => {
    if (!vfState.bytes) return;
    downloadBlob(new Blob([vfState.bytes], { type: 'application/pdf' }), `${stripExt(vfState.name)}-form-design.pdf`);
    notify('Downloaded designed AcroForm PDF.', 'success');
  });

  // =========================================================================
  // 6. ADVANCED COMPARE STUDIO UPGRADES (Sync Scroll + Open Tabs + Prev/Next Diff + Report)
  // =========================================================================
  let cmpAllPageReports = [];
  let cmpSyncLock = false;
  const cmpWraps = ['cmpWrapA', 'cmpWrapB', 'cmpWrapDiff'];
  cmpWraps.forEach((id) => {
    const el = $(id);
    el?.addEventListener('scroll', () => {
      if (!$('cmpSyncScrollChk')?.checked || cmpSyncLock) return;
      cmpSyncLock = true;
      const ratioY = el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight);
      const ratioX = el.scrollLeft / Math.max(1, el.scrollWidth - el.clientWidth);
      cmpWraps.forEach((otherId) => {
        if (otherId === id) return;
        const o = $(otherId);
        if (!o) return;
        o.scrollTop = ratioY * Math.max(0, o.scrollHeight - o.clientHeight);
        o.scrollLeft = ratioX * Math.max(0, o.scrollWidth - o.clientWidth);
      });
      requestAnimationFrame(() => { cmpSyncLock = false; });
    }, { passive: true });
  });

  $('cmpPickFromTabsBtn')?.addEventListener('click', () => {
    const openDocs = studio.getOpenDocuments();
    if (openDocs.length < 2) return notify('Open at least 2 PDF tabs in Studio to compare them directly.', 'warning');
    try {
      const dtA = new DataTransfer();
      dtA.items.add(new File([openDocs[0].bytes], openDocs[0].name, { type: 'application/pdf' }));
      $('cmpFileA').files = dtA.files;
      const dtB = new DataTransfer();
      dtB.items.add(new File([openDocs[1].bytes], openDocs[1].name, { type: 'application/pdf' }));
      $('cmpFileB').files = dtB.files;
      $('cmpRunBtn')?.click();
    } catch {
      notify('Select files manually using the file pickers.', 'info');
    }
  });

  async function scanAllComparePagesForReport() {
    const fA = $('cmpFileA')?.files?.[0];
    const fB = $('cmpFileB')?.files?.[0];
    if (!fA || !fB) return null;
    const pdfJs = await getPdfJs();
    const [docA, docB] = await Promise.all([
      pdfJs.getDocument({ data: new Uint8Array(await fA.arrayBuffer()) }).promise,
      pdfJs.getDocument({ data: new Uint8Array(await fB.arrayBuffer()) }).promise,
    ]);
    const maxPages = Math.max(docA.numPages, docB.numPages);
    const reports = [];
    for (let p = 1; p <= maxPages; p++) {
      setProgress(Math.round((p / maxPages) * 90), `Auditing page ${p}/${maxPages} for comparison report...`);
      const readPage = async (doc) => {
        if (p > doc.numPages) return { text: '', rgba: null, w: 0, h: 0 };
        const page = await doc.getPage(p);
        const vp = page.getViewport({ scale: 0.75 });
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(vp.width));
        c.height = Math.max(1, Math.round(vp.height));
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        const rgba = ctx.getImageData(0, 0, c.width, c.height).data;
        const tc = await page.getTextContent();
        const text = tc.items.map((it) => it.str + (it.hasEOL ? '\n' : ' ')).join('').replace(/ +/g, ' ').trim();
        const w = c.width, h = c.height;
        releaseCanvas(c);
        if (typeof page.cleanup === 'function') page.cleanup();
        return { text, rgba, w, h };
      };
      const [a, b] = await Promise.all([readPage(docA), readPage(docB)]);
      const lcs = comparePdfTextLines(a.text, b.text);
      let visPct = 0;
      if (a.rgba && b.rgba && a.w && b.w) {
        const mw = Math.min(a.w, b.w);
        const mh = Math.min(a.h, b.h);
        if (mw === a.w && mw === b.w && mh === a.h && mh === b.h) {
          visPct = computeVisualDiffRgba(a.rgba, b.rgba, mw, mh, 32).diffPercent;
        } else {
          visPct = 100;
        }
      } else if (a.rgba || b.rgba) {
        visPct = 100;
      }
      reports.push({
        pageNumber: p,
        textIdentical: lcs.isIdentical,
        visualDiffPct: visPct,
        added: lcs.added,
        removed: lcs.removed,
        modified: lcs.modified,
        unchanged: lcs.unchanged,
        categorizedOps: lcs.categorizedOps,
        hasChange: !lcs.isIdentical || visPct > 0.1,
      });
      await yieldToBrowser();
    }
    try { await docA.destroy(); } catch {}
    try { await docB.destroy(); } catch {}
    setProgress(null);
    cmpAllPageReports = reports;
    return {
      nameA: fA.name,
      nameB: fB.name,
      pagesA: docA.numPages,
      pagesB: docB.numPages,
      pages: reports,
    };
  }

  $('cmpExportReportBtn')?.addEventListener('click', async () => {
    try {
      const data = await scanAllComparePagesForReport();
      if (!data) return notify('Select both PDF A and PDF B first.', 'warning');
      const md = buildComparisonReportMarkdown(data);
      downloadText(md, `pdf-comparison-report-${stripExt(data.nameA)}-vs-${stripExt(data.nameB)}.md`, 'text/markdown;charset=utf-8');
      logHistory('Compare Report', `${data.nameA} vs ${data.nameB}`);
      notify('Exported Markdown Comparison Report (separating text & visual differences).', 'success');
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    }
  });

  // =========================================================================
  // 7. SCAN ENHANCEMENT STUDIO (Before/After inside #panel-ocr)
  // =========================================================================
  const seState = {
    sourceFile: null,
    origImageData: null,
    origW: 0,
    origH: 0,
    enhancedCanvas: null,
    detectedAngle: 0,
  };

  async function loadScanEnhPreviewFromFile(file) {
    if (!file) return;
    seState.sourceFile = file;
    try {
      const c = $('seBeforeCanvas');
      if (!c) return;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (file.name.toLowerCase().endsWith('.pdf')) {
        const pdfJs = await getPdfJs();
        const doc = await pdfJs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
        const page = await doc.getPage(1);
        const vp = page.getViewport({ scale: 1.1 });
        c.width = Math.round(vp.width);
        c.height = Math.round(vp.height);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        if (typeof page.cleanup === 'function') page.cleanup();
        try { await doc.destroy(); } catch {}
      } else {
        const bmp = await createImageBitmap(file);
        const scale = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
        c.width = Math.round(bmp.width * scale);
        c.height = Math.round(bmp.height * scale);
        ctx.drawImage(bmp, 0, 0, c.width, c.height);
        bmp.close();
      }
      seState.origW = c.width;
      seState.origH = c.height;
      seState.origImageData = ctx.getImageData(0, 0, c.width, c.height);
      $('scanEnhCard')?.classList.remove('hidden');
      runScanEnhPreview();
    } catch (err) {
      console.warn('Scan enhancement preview failed:', err);
      notify(`Scan preview failed: ${normalizePdfError(err)}`, 'warning');
    }
  }

  function readScanEnhOptions() {
    const cropPct = Number($('seCropPct')?.value) || 0;
    return {
      autoDeskew: Boolean($('seAutoDeskew')?.checked),
      deskewDeg: Number($('seDeskewAngle')?.value) || 0,
      rotateDeg: Number($('seRotate90')?.value) || 0,
      cropTopPct: cropPct,
      cropBottomPct: cropPct,
      cropLeftPct: cropPct,
      cropRightPct: cropPct,
      backgroundCleanup: Boolean($('seBgClean')?.checked),
      noiseReduction: Boolean($('seDenoise')?.checked),
      grayscale: Boolean($('seGrayscale')?.checked),
      contrastBoost: Boolean($('seContrast')?.checked),
      thresholdMode: $('seBinarize')?.value || 'none',
    };
  }

  function runScanEnhPreview() {
    if (!seState.origImageData) return;
    const afterC = $('seAfterCanvas');
    if (!afterC) return;
    const opts = readScanEnhOptions();
    const res = enhanceScanRgba(seState.origImageData.data, seState.origW, seState.origH, opts);
    seState.detectedAngle = res.appliedDeskewDeg || 0;
    afterC.width = res.width;
    afterC.height = res.height;
    afterC.getContext('2d').putImageData(new ImageData(res.rgba, res.width, res.height), 0, 0);
    if ($('seMeta')) {
      $('seMeta').textContent = `Output: ${res.width}×${res.height}px · Applied Deskew: ${res.appliedDeskewDeg || 0}° · Mode: ${opts.thresholdMode}`;
    }
  }

  ['seAutoDeskew', 'seDeskewAngle', 'seRotate90', 'seCropPct', 'seBgClean', 'seDenoise', 'seGrayscale', 'seContrast', 'seBinarize'].forEach((id) => {
    $(id)?.addEventListener('change', runScanEnhPreview);
  });

  $('seExportPdfBtn')?.addEventListener('click', async () => {
    const afterC = $('seAfterCanvas');
    if (!afterC || !afterC.width || !seState.sourceFile) return notify('Upload a scan in OCR first.', 'warning');
    try {
      setProgress(45, 'Exporting enhanced scan PDF...');
      const blob = await new Promise((r) => afterC.toBlob(r, 'image/png'));
      const pngBytes = new Uint8Array(await blob.arrayBuffer());
      const pdfLib = await getPdfLib();
      const doc = await pdfLib.PDFDocument.create();
      const img = await doc.embedPng(pngBytes);
      const page = doc.addPage([afterC.width * 0.75, afterC.height * 0.75]);
      page.drawImage(img, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
      const out = await doc.save({ useObjectStreams: true });
      downloadBlob(new Blob([out], { type: 'application/pdf' }), `${stripExt(seState.sourceFile.name)}-enhanced-scan.pdf`);
      logHistory('Scan Enhancement', seState.sourceFile.name);
      setProgress(null);
      notify('Exported enhanced scan PDF (original preserved untouched).', 'success');
    } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
  });

  // =========================================================================
  // 8. PRIVACY & SMART PATTERN REDACTION REVIEW (#panel-security)
  // =========================================================================
  const smartRedState = {
    bytes: null,
    name: '',
    candidates: [], // { ...hit, selected: true }
  };

  async function scanForSmartRedaction() {
    const curSec = getSecState?.();
    const f = $('secFileInput')?.files?.[0];
    let bytes = null, name = '';
    if (curSec?.bytes) { bytes = curSec.bytes.slice(); name = curSec.name; }
    else if (f) { bytes = new Uint8Array(await f.arrayBuffer()); name = f.name; }
    else if (studio.state.bytes) { bytes = studio.state.bytes.slice(); name = studio.state.name; }
    else return notify('Drop a PDF above (or open one in Studio) before scanning for sensitive patterns.', 'warning');

    try {
      setProgress(25, 'Scanning selectable text for deterministic patterns (Emails, Phones, Dates, IDs, Accounts)...');
      const pdfJs = await getPdfJs();
      const doc = await pdfJs.getDocument({ data: bytes.slice() }).promise;
      const found = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const vp = page.getViewport({ scale: 1 });
        const tc = await page.getTextContent();
        const hits = extractPatternsWithEvidence([{
          pageNumber: p,
          widthPt: vp.width,
          heightPt: vp.height,
          items: tc.items,
        }]);
        hits.forEach((h) => found.push({ ...h, docName: name, selected: true }));
        if (typeof page.cleanup === 'function') page.cleanup();
      }
      try { await doc.destroy(); } catch {}
      setProgress(null);

      smartRedState.bytes = bytes;
      smartRedState.name = name;
      smartRedState.candidates = found;
      renderSmartRedactionChecklist();
      notify(found.length ? `Found ${found.length} deterministic pattern candidate(s). Review and confirm before redacting.` : 'No email, phone, date, ID, or account patterns detected in selectable text.', found.length ? 'info' : 'success');
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    }
  }

  function renderSmartRedactionChecklist() {
    const wrap = $('smartRedResultsWrap');
    const list = $('smartRedList');
    if (!wrap || !list) return;
    wrap.classList.toggle('hidden', !smartRedState.bytes);
    const selCount = smartRedState.candidates.filter((c) => c.selected).length;
    if ($('smartRedCount')) $('smartRedCount').textContent = `${selCount} of ${smartRedState.candidates.length} candidate(s) selected for redaction`;
    if ($('smartRedApplyBtn')) $('smartRedApplyBtn').disabled = selCount === 0 || !$('smartRedConfirmChk')?.checked;
    if ($('smartRedStageStudioBtn')) $('smartRedStageStudioBtn').disabled = selCount === 0;

    list.innerHTML = smartRedState.candidates.length
      ? smartRedState.candidates.map((c, i) =>
          `<label class="phx-red-cand">` +
            `<input type="checkbox" data-sr-chk="${i}"${c.selected ? ' checked' : ''}>` +
            `<div style="min-width:0;flex:1;">` +
              `<div class="action-row-spread"><strong class="mono">${escHtml(c.category.toUpperCase())}: ${escHtml(c.value)}</strong><span class="mono field-hint">Page ${c.pageNumber}</span></div>` +
              `<div class="field-hint truncate">${escHtml(c.snippet)}</div>` +
            `</div>` +
          `</label>`
        ).join('')
      : `<div class="field-hint">No pattern matches found in selectable text. Draw manual redaction boxes below for scanned images or visual elements.</div>`;
  }

  $('smartRedScanBtn')?.addEventListener('click', scanForSmartRedaction);
  $('smartRedList')?.addEventListener('change', (e) => {
    const chk = e.target.closest('[data-sr-chk]');
    if (!chk) return;
    smartRedState.candidates[Number(chk.dataset.srChk)].selected = chk.checked;
    renderSmartRedactionChecklist();
  });
  $('smartRedConfirmChk')?.addEventListener('change', renderSmartRedactionChecklist);
  $('smartRedSelectAllBtn')?.addEventListener('click', () => { smartRedState.candidates.forEach((c) => { c.selected = true; }); renderSmartRedactionChecklist(); });
  $('smartRedDeselectBtn')?.addEventListener('click', () => { smartRedState.candidates.forEach((c) => { c.selected = false; }); renderSmartRedactionChecklist(); });

  $('smartRedStageStudioBtn')?.addEventListener('click', async () => {
    const chosen = smartRedState.candidates.filter((c) => c.selected && c.normBox);
    if (!chosen.length) return notify('Select at least one candidate with page coordinates.', 'warning');
    const boxes = chosen.map((c) => ({ pageIndex: c.pageNumber - 1, ...c.normBox }));
    await studio.stageRedactionBoxes(smartRedState.bytes, smartRedState.name, boxes);
    notify(`Staged ${boxes.length} redaction box(es) in Full-Screen Studio for visual review.`, 'success');
  });

  $('smartRedApplyBtn')?.addEventListener('click', async () => {
    if (!$('smartRedConfirmChk')?.checked) return notify('Check the explicit confirmation box first.', 'warning');
    const chosen = smartRedState.candidates.filter((c) => c.selected && c.normBox);
    if (!chosen.length) return notify('No selected candidates with bounding boxes.', 'warning');
    try {
      const pdfJs = await getPdfJs();
      const pdfLib = await getPdfLib();
      const doc = await pdfJs.getDocument({ data: smartRedState.bytes.slice() }).promise;
      const boxes = chosen.map((c) => ({ pageIndex: c.pageNumber - 1, ...c.normBox }));
      const affected = Array.from(new Set(boxes.map((b) => b.pageIndex))).sort((a, b) => a - b);
      const pageMap = new Map();
      const pixelChecks = [];

      for (let k = 0; k < affected.length; k++) {
        const pIdx = affected[k];
        setProgress(Math.round(((k + 1) / (affected.length + 1)) * 80), `Burning confirmed redactions on page ${pIdx + 1} at 216 DPI...`);
        const page = await doc.getPage(pIdx + 1);
        const baseVp = page.getViewport({ scale: 1 });
        const hiVp = page.getViewport({ scale: 3 });
        const c = document.createElement('canvas');
        c.width = hiVp.width; c.height = hiVp.height;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: hiVp }).promise;

        const pBoxes = boxes.filter((b) => b.pageIndex === pIdx);
        ctx.fillStyle = '#000000';
        pBoxes.forEach((b) => ctx.fillRect(Math.floor(b.x * c.width), Math.floor(b.y * c.height), Math.ceil(b.w * c.width), Math.ceil(b.h * c.height)));

        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        pixelChecks.push({ pageNumber: pIdx + 1, ...verifyRedactedCanvasBoxes(imgData.data, c.width, c.height, pBoxes) });
        const pngBlob = await new Promise((r) => c.toBlob(r, 'image/png'));
        releaseCanvas(c);
        if (typeof page.cleanup === 'function') page.cleanup();
        pageMap.set(pIdx, { pngBytes: new Uint8Array(await pngBlob.arrayBuffer()), widthPt: baseVp.width, heightPt: baseVp.height });
      }
      try { await doc.destroy(); } catch {}

      const { bytes, redactedPages } = await applyPermanentRasterRedaction(pdfLib, smartRedState.bytes, pageMap, {
        stripRemnants: true,
        stripAllPageAnnotations: true,
      });
      const verification = await verifyRedactedPdfOutput({ pdfLib, pdfJs, bytes, redactedPages, pixelChecks });
      setProgress(null);
      if (!verification.ok) {
        return notify(`Download blocked — verification failed: ${verification.reasons.join(' | ')}`, 'danger');
      }
      downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${stripExt(smartRedState.name)}-smart-redacted-verified.pdf`);
      logHistory('Smart Redaction', `${smartRedState.name} (${boxes.length} confirmed boxes)`);
      notify(`Applied & verified ${boxes.length} permanent redaction(s) across page(s) ${redactedPages.join(', ')}.`, 'success');
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    }
  });

  // =========================================================================
  // 9. SMART OPTIMIZATION TARGET-SIZE UPGRADE (#panel-compress)
  // =========================================================================
  $('compTargetRunBtn')?.addEventListener('click', async () => {
    const curComp = getCompState?.();
    const f = $('compressFileInput')?.files?.[0];
    let bytes = null, name = '';
    if (curComp?.bytes) { bytes = curComp.bytes.slice(); name = curComp.name; }
    else if (f) { bytes = new Uint8Array(await f.arrayBuffer()); name = f.name; }
    else if (studio.state.bytes) { bytes = studio.state.bytes.slice(); name = studio.state.name; }
    else return notify('Upload a PDF in Compress PDF first.', 'warning');

    const targetKb = Math.max(10, Number($('compTargetKb')?.value) || 500);
    const stripMetadata = Boolean($('compStripMeta')?.checked);
    const allowRaster = Boolean($('compAllowRaster')?.checked);

    try {
      setProgress(30, `Running Smart Target-Size Optimization (<= ${targetKb} KB)...`);
      const pdfLib = await getPdfLib();
      const pdfJs = await getPdfJs();

      const reencodeImageAtQuality = async (rawJpegBytes, origW, origH, { quality, maxDim }) => {
        const bmp = await createImageBitmap(new Blob([rawJpegBytes], { type: 'image/jpeg' }));
        const scale = Math.min(1, maxDim / Math.max(bmp.width || 1, bmp.height || 1));
        const tw = Math.max(16, Math.round(bmp.width * scale));
        const th = Math.max(16, Math.round(bmp.height * scale));
        const c = document.createElement('canvas'); c.width = tw; c.height = th;
        c.getContext('2d').drawImage(bmp, 0, 0, tw, th);
        bmp.close();
        const outBlob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
        releaseCanvas(c);
        return outBlob ? { bytes: new Uint8Array(await outBlob.arrayBuffer()), width: tw, height: th } : null;
      };

      const rasterFallbackFn = async (srcBytes, { scale, quality }) => {
        const srcDoc = await pdfJs.getDocument({ data: srcBytes.slice() }).promise;
        const outDoc = await pdfLib.PDFDocument.create();
        for (let i = 1; i <= srcDoc.numPages; i++) {
          const page = await srcDoc.getPage(i);
          const baseVp = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale });
          const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
          const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          const jpgBlob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
          releaseCanvas(c);
          if (typeof page.cleanup === 'function') page.cleanup();
          const jpgImg = await outDoc.embedJpg(new Uint8Array(await jpgBlob.arrayBuffer()));
          outDoc.addPage([baseVp.width, baseVp.height]).drawImage(jpgImg, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
        }
        try { await srcDoc.destroy(); } catch {}
        return outDoc.save({ useObjectStreams: true });
      };

      const res = await targetSizeOptimizePdf(pdfLib, bytes, {
        targetBytes: targetKb * 1024,
        stripMetadata,
        allowRaster,
        reencodeJpegAtQuality: reencodeImageAtQuality,
        rasterizeAtPreset: rasterFallbackFn,
      });

      const verifyDoc = await pdfJs.getDocument({ data: res.bytes.slice() }).promise;
      const verifiedPages = verifyDoc.numPages;
      try { await verifyDoc.destroy(); } catch {}

      setProgress(null);
      const isSmaller = res.compressedSize < res.originalSize;
      const pct = res.originalSize > 0 ? ((res.originalSize - res.compressedSize) / res.originalSize) * 100 : 0;
      const targetNote = res.metTarget
        ? `Met target ≤ ${targetKb} KB using ${res.strategyUsed}${res.preservesVectorText ? ' (vector text preserved)' : ' (rasterized pages)'}.`
        : `Target ${targetKb} KB could not be met without further quality loss${allowRaster ? '' : ' (vector text preserved; enable raster fallback to force smaller output)'}.`;

      if ($('compressStats')) {
        $('compressStats').innerHTML =
          `<div class="stat-box"><div class="stat-box-label">Original</div><div class="stat-box-val">${formatBytes(res.originalSize)}</div></div>` +
          `<div class="stat-box"><div class="stat-box-label">Optimized</div><div class="stat-box-val ${isSmaller ? 'ok' : 'warn'}">${formatBytes(res.compressedSize)}</div></div>` +
          `<div class="stat-box"><div class="stat-box-label">Target (${targetKb} KB)</div><div class="stat-box-val ${res.metTarget ? 'ok' : 'warn'}">${res.metTarget ? 'Met' : 'Not Met'}</div></div>` +
          `<div class="stat-box"><div class="stat-box-label">Strategy / Open Check</div><div class="stat-box-val ok">${escHtml(res.strategyUsed)} (${verifiedPages}p)</div></div>`;
      }
      showStatusBanner(
        $('compressVerdict'),
        `${isSmaller ? `Saved ${pct.toFixed(1)}%. ` : 'No size reduction achieved; keeping original is recommended. '}${targetNote}`,
        res.metTarget && isSmaller ? 'success' : 'warning',
        res.metTarget ? 'Target Size Achieved & Verified' : 'Honest Target Size Result'
      );
      $('compressResultBox')?.classList.remove('hidden');
      if (isSmaller) {
        downloadBlob(new Blob([res.bytes], { type: 'application/pdf' }), `${stripExt(name)}-target-${targetKb}kb.pdf`);
      }
      logHistory('Target Optimize', `${name} (${formatBytes(res.originalSize)} → ${formatBytes(res.compressedSize)})`);
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    }
  });

  // =========================================================================
  // 10. 12-CHECK PREFLIGHT & ACCESSIBILITY DASHBOARD RENDERER
  // =========================================================================
  let lastPreflightReport = null;

  function renderPhoenixPreflight(info, fileName = 'document.pdf') {
    lastPreflightReport = { fileName, generatedAt: new Date().toISOString(), ...info };
    const mount = $('propsAccessList');
    if (!mount || !info?.accessibility?.grouped) return;
    const g = info.accessibility.grouped;

    const renderGroup = (title, items, badgeClass) => {
      if (!items.length) return '';
      return (
        `<div class="phx-pf-group">` +
          `<div class="phx-pf-head"><strong>${escHtml(title)}</strong><span class="mono">${items.length}</span></div>` +
          items.map((chk) =>
            `<div class="audit-row">` +
              `<span class="audit-status ${badgeClass}">${escHtml(chk.status.toUpperCase())}</span>` +
              `<div>` +
                `<div class="audit-label">${escHtml(chk.label)}</div>` +
                `<div class="audit-detail">${escHtml(chk.detail)}</div>` +
                `${chk.fix ? `<div class="phx-pf-fix">Suggested correction: ${escHtml(chk.fix)}</div>` : ''}` +
              `</div>` +
            `</div>`
          ).join('') +
        `</div>`
      );
    };

    mount.innerHTML =
      `<div class="notice is-info" style="margin-bottom:10px;"><div class="notice-body">` +
        `<div class="notice-title">Preflight &amp; Accessibility Scope (12 Checks)</div>` +
        `<div>${escHtml(info.accessibility.certificationNote)}</div>` +
      `</div></div>` +
      renderGroup('Failed Checks', g.failed, 'fail') +
      renderGroup('Warnings', g.warnings, 'warn') +
      renderGroup('Manual Review Required', g.manualReview, 'warn') +
      renderGroup('Passed Checks', g.passed, 'pass');

    $('propsExportReportBtn')?.classList.remove('hidden');
  }

  $('propsExportReportBtn')?.addEventListener('click', () => {
    if (!lastPreflightReport) return;
    downloadText(JSON.stringify(lastPreflightReport, null, 2), `${stripExt(lastPreflightReport.fileName)}-preflight-report.json`, 'application/json');
    notify('Exported 12-check Preflight & Accessibility JSON report.', 'success');
  });

  return {
    renderPhoenixPreflight,
    analyzeIntelligenceFiles,
    loadVisualFormPdf,
    loadScanEnhPreviewFromFile,
    clearAll() {
      intelState.docs = [];
      intelState.index = null;
      $('intelWorkspace')?.classList.add('hidden');
      compState.sources.forEach((s) => s.thumbs.forEach((t) => { if (t.url) URL.revokeObjectURL(t.url); }));
      compState.sources = [];
      compState.targetPages = [];
      renderComposerUI();
      batchState.queue = [];
      renderBatchQueue();
      wfState.files = [];
      wfState.outputs = [];
      renderWorkflowFiles();
      if (vfState.pdfJsDoc && typeof vfState.pdfJsDoc.destroy === 'function') { try { vfState.pdfJsDoc.destroy(); } catch {} }
      vfState.bytes = null;
      vfState.pdfJsDoc = null;
      vfState.fields = [];
      $('vformWorkspace')?.classList.add('hidden');
      $('scanEnhCard')?.classList.add('hidden');
      smartRedState.bytes = null;
      smartRedState.candidates = [];
      $('smartRedResultsWrap')?.classList.add('hidden');
    },
  };
}
