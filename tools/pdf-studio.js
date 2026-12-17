// Full-Viewport PDF Document Studio Controller
// Unifies Reader, Zoom/View Modes (Single / Continuous / 2-Up Dual), Thumbnails (lazy + drag-reorder + rotate/delete),
// Bookmarks Outline, Cross-Page Search, Aligned Text Selection, Live Multi-Zoom Visual Annotations,
// Inline Drawn Visual Signatures, Image Insertion, Permanent Verified Redaction, and Contextual Right Properties.

import { escHtml, formatBytes, stripExt, downloadBlob, showStatusBanner, yieldToBrowser, validateFileSize } from './tool-common.js';
import { enableTouchSortable } from './touch-drag.js';
import { inspectFileMagicBytes } from '../ops-utils.js';
import {
  validatePdfHeader,
  releaseCanvas,
  normalizePdfError,
  computeFitZoom,
  computeDualPagePairs,
  extractFlatOutline,
  searchPageTextItems,
  buildOrganizedPdf,
  resizePdfPages,
  createBookletPdf,
  applyVisualAnnotationsToPdf,
  extractEditableTextBlocks,
  applyExistingTextEditsToPdf,
  inspectPdfRemnants,
  extractPdfAttachments,
  verifyRedactedCanvasBoxes,
  applyPermanentRasterRedaction,
  verifyRedactedPdfOutput,
  detectScannedPdfPages,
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
} from './pdf-logic.js';

const RECOVERY_STORAGE_KEY = 'ops_ws_pdf_recovery_v1';
const SAVED_SIGS_KEY = 'ops_ws_saved_sigs_v1';

const EDITING_TOOLS = new Set([
  'object-select', 'eraser', 'edit-text', 'text', 'link', 'highlight', 'underline', 'strike', 'squiggly',
  'draw', 'shapes', 'callout', 'measure', 'comment', 'stamp', 'image', 'sign', 'redact', 'page-tools',
]);

const TOOL_LABELS = {
  select: 'Document Properties',
  hand: 'Document Properties',
  'object-select': 'Select & Edit Objects',
  eraser: 'Annotation Eraser',
  'edit-text': 'Edit Existing PDF Text',
  text: 'Add New Text',
  link: 'Hyperlinks & Page Links',
  highlight: 'Highlight Style',
  underline: 'Underline Style',
  strike: 'Strike-through Style',
  squiggly: 'Squiggly Underline',
  draw: 'Freehand Pen',
  shapes: 'Shapes & Arrows',
  callout: 'Callout Box',
  measure: 'Measure Distance',
  comment: 'Comment Note',
  stamp: 'Stamp Preset',
  image: 'Images & Embedded Media',
  sign: 'Signature Studio',
  redact: 'Permanent Redaction',
  'page-tools': 'Page Operations',
};

const TOOL_TO_RIBBON = {
  select: 'home',
  hand: 'home',
  'object-select': 'edit',
  eraser: 'annotate',
  'edit-text': 'edit',
  text: 'edit',
  link: 'edit',
  image: 'edit',
  shapes: 'edit',
  callout: 'annotate',
  measure: 'annotate',
  highlight: 'annotate',
  underline: 'annotate',
  strike: 'annotate',
  squiggly: 'annotate',
  draw: 'annotate',
  comment: 'annotate',
  stamp: 'annotate',
  sign: 'annotate',
  'page-tools': 'organize',
  redact: 'protect',
};

export function createPdfStudio(deps) {
  const {
    $,
    getPdfJs,
    getPdfLib,
    notify,
    setProgress,
    logHistory,
    onStateChange,
    onOpenSuiteTool,
  } = deps;

  const state = {
    docs: [], // Multi-tab open documents
    activeDocId: null,
    nextDocSeq: 1,
    ribbonCat: 'home',
    name: '',
    bytes: null,
    pdfVersion: '1.7',
    pdfJsDoc: null,
    pageNum: 1,
    total: 0,
    zoom: 1.0,
    zoomMode: 'fit-width',
    rotation: 0,
    viewMode: 'single',
    leftOpen: window.innerWidth > 1024,
    leftTab: 'thumbs',
    rightOpen: false,
    tool: 'select',
    shapeType: 'rect', // rect | circle | line | arrow | polygon | cloud
    selectedAnnIndex: -1,
    linkKind: 'url', // 'url' | 'page'
    sigMode: 'draw', // 'draw' | 'type' | 'upload'
    annotations: [],
    redoStack: [],
    textEdits: [],
    textEditRedoStack: [],
    pageTextBlocks: new Map(),
    selectedTextBlock: null,
    activeTextDraft: null,
    redactionBoxes: [],
    attachments: [],
    outlineItems: [],
    userBookmarks: [], // { id, label, pageNumber }
    embeddedImages: [],
    pageLinks: [],
    docDetails: null,
    pendingImg: null, // { bytes, mime, img, aspect, dataUrl? }
    pendingConfirm: null, // { label, onConfirm }
    pendingRecovery: null,
    pagesTextCache: [],
    matches: [],
    matchCursor: -1,
    isLikelyScanned: false,
    pageDimLabel: '',
    pageWidthPt: 595,
    pageHeightPt: 842,
    splitOpen: false,
    splitDocId: null,
    splitSyncScroll: true,
    splitPdfJsDoc: null,
    splitRenderSeq: 0,
    splitObserver: null,
    thumbObserver: null,
    pageObserver: null,
    resizeObserver: null,
    renderSeq: 0,
    activeRenderTasks: new Map(),
    dragThumbPage: null,
  };

  // --- Helpers ---
  function getDocStorageSig() {
    if (!state.bytes || !state.name) return '';
    return `${state.name}:${state.bytes.byteLength}`;
  }

  function saveRecoverySnapshot() {
    const sig = getDocStorageSig();
    if (!sig) return;
    const dirtyCount = state.annotations.length + state.textEdits.length + state.redactionBoxes.length;
    try {
      if (!dirtyCount) {
        const prev = JSON.parse(localStorage.getItem(RECOVERY_STORAGE_KEY) || 'null');
        if (prev && prev.sig === sig) localStorage.removeItem(RECOVERY_STORAGE_KEY);
        return;
      }
      // Serialize annotations (excluding heavy binary image blobs > 120KB to stay within localStorage quota)
      const serAnns = state.annotations
        .filter((a) => a.type !== 'image')
        .slice(-120);
      const payload = {
        sig,
        name: state.name,
        savedAt: Date.now(),
        textEdits: state.textEdits.slice(-120),
        annotations: serAnns,
        redactionBoxes: state.redactionBoxes.slice(-120),
        userBookmarks: state.userBookmarks.slice(-80),
      };
      localStorage.setItem(RECOVERY_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors cleanly
    }
  }

  function clearRecoverySnapshot() {
    try {
      const sig = getDocStorageSig();
      const prev = JSON.parse(localStorage.getItem(RECOVERY_STORAGE_KEY) || 'null');
      if (!sig || (prev && prev.sig === sig)) localStorage.removeItem(RECOVERY_STORAGE_KEY);
    } catch {}
    state.pendingRecovery = null;
    $('stRecoveryBar')?.classList.add('hidden');
  }

  function checkRecoveryForCurrentDoc() {
    const sig = getDocStorageSig();
    if (!sig) return;
    try {
      const prev = JSON.parse(localStorage.getItem(RECOVERY_STORAGE_KEY) || 'null');
      if (prev && prev.sig === sig) {
        const count = (prev.textEdits?.length || 0) + (prev.annotations?.length || 0) + (prev.redactionBoxes?.length || 0);
        if (count > 0 && (state.annotations.length + state.textEdits.length + state.redactionBoxes.length === 0)) {
          state.pendingRecovery = prev;
          const bar = $('stRecoveryBar');
          if (bar) {
            const msg = $('stRecoveryMsg');
            if (msg) msg.textContent = `Recovered ${count} unsaved edit${count === 1 ? '' : 's'} for "${state.name}" from your previous session.`;
            bar.classList.remove('hidden');
          }
          return;
        }
      }
    } catch {}
    state.pendingRecovery = null;
    $('stRecoveryBar')?.classList.add('hidden');
  }

  function requestInlineConfirm(message, onConfirm) {
    const bar = $('stConfirmBar');
    if (!bar) {
      onConfirm();
      return;
    }
    state.pendingConfirm = { message, onConfirm };
    if ($('stConfirmMsg')) $('stConfirmMsg').textContent = message;
    bar.classList.remove('hidden');
  }

  function dismissInlineConfirm() {
    state.pendingConfirm = null;
    $('stConfirmBar')?.classList.add('hidden');
  }

  function loadSavedSignatures() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVED_SIGS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch { return []; }
  }

  function persistSavedSignatures(list) {
    try { localStorage.setItem(SAVED_SIGS_KEY, JSON.stringify(list.slice(0, 6))); } catch {}
  }

  function getActiveStateName() {
    if (!state.bytes) return 'home';
    return EDITING_TOOLS.has(state.tool) ? 'editing' : 'viewer';
  }

  function syncAppShellClasses() {
    const mode = getActiveStateName();
    document.body.dataset.pdfState = mode;
    const shell = $('studioShell');
    if (shell) {
      shell.classList.toggle('left-open', state.leftOpen);
      shell.classList.toggle('right-open', state.rightOpen);
      shell.classList.toggle('split-open', state.splitOpen);
      shell.dataset.activeTool = state.tool;
    }
    const splitPane = $('studioSplitPane');
    if (splitPane) splitPane.classList.toggle('hidden', !state.splitOpen);
    document.querySelectorAll('[data-st-action="split-view"]').forEach((b) => {
      b.classList.toggle('active', state.splitOpen);
      b.setAttribute('aria-pressed', String(state.splitOpen));
    });
    const leftBtn = $('stToggleLeftBtn');
    if (leftBtn) leftBtn.setAttribute('aria-pressed', String(state.leftOpen));
    const rightBtn = $('stToggleRightBtn');
    if (rightBtn) rightBtn.setAttribute('aria-pressed', String(state.rightOpen));

    const backdrop = $('studioDrawerBackdrop');
    if (backdrop) {
      const mobileOverlay = window.innerWidth <= 1180 && (state.rightOpen || (window.innerWidth <= 1024 && state.leftOpen));
      backdrop.classList.toggle('visible', mobileOverlay);
    }
    if (typeof onStateChange === 'function') onStateChange(mode, state);
  }

  function cancelAllRenderTasks() {
    state.activeRenderTasks.forEach((task) => {
      try { task.cancel(); } catch {}
    });
    state.activeRenderTasks.clear();
  }

  function disposeObservers() {
    if (state.thumbObserver) { state.thumbObserver.disconnect(); state.thumbObserver = null; }
    if (state.pageObserver) { state.pageObserver.disconnect(); state.pageObserver = null; }
  }

  function syncHeaderAndActions() {
    const totalEdits = state.annotations.length + state.textEdits.length;
    const totalRed = state.redactionBoxes.length;
    if ($('stDocTitle')) {
      $('stDocTitle').textContent = state.name || 'Untitled.pdf';
      $('stDocTitle').title = state.name || '';
    }
    if ($('stDocMeta')) {
      $('stDocMeta').textContent = state.bytes
        ? `${state.total}p · ${formatBytes(state.bytes.byteLength)}`
        : '';
    }
    if ($('stPageTotal')) $('stPageTotal').textContent = String(state.total || 0);
    if ($('stPageInput')) {
      $('stPageInput').max = String(Math.max(1, state.total));
      $('stPageInput').value = String(state.pageNum || 1);
    }
    const canUndo = state.tool === 'redact'
      ? totalRed > 0
      : state.tool === 'edit-text'
        ? state.textEdits.length > 0
        : state.annotations.length > 0;
    const canRedo = state.tool === 'edit-text'
      ? state.textEditRedoStack.length > 0
      : state.redoStack.length > 0;
    if ($('stUndoBtn')) $('stUndoBtn').disabled = !canUndo;
    if ($('stRedoBtn')) $('stRedoBtn').disabled = !canRedo;
    if ($('stPropUndoBtn')) $('stPropUndoBtn').disabled = !canUndo;
    if ($('stPropRedoBtn')) $('stPropRedoBtn').disabled = !canRedo;

    const saveBtn = $('stSaveBtn');
    if (saveBtn) {
      saveBtn.disabled = !state.bytes;
      saveBtn.textContent = totalEdits > 0 ? `Save PDF (${totalEdits})` : 'Download PDF';
    }
    if ($('stAnnCount')) {
      $('stAnnCount').textContent = `${totalEdits} edit${totalEdits === 1 ? '' : 's'}`;
    }
    if ($('stRedCount')) {
      const pagesSet = new Set(state.redactionBoxes.map((b) => b.pageIndex + 1));
      $('stRedCount').textContent = `${totalRed} box${totalRed === 1 ? '' : 'es'}${pagesSet.size ? ` on ${pagesSet.size} page(s)` : ''}`;
    }
    if ($('stRedApplyBtn')) $('stRedApplyBtn').disabled = totalRed === 0;
    if ($('stPropFooter')) {
      $('stPropFooter').classList.toggle('hidden', !EDITING_TOOLS.has(state.tool) || state.tool === 'redact' || state.tool === 'page-tools');
    }

    // Update Document Info & Status Bar
    if ($('stInfoFile')) $('stInfoFile').textContent = state.name || '—';
    if ($('stInfoSize')) $('stInfoSize').textContent = state.bytes ? formatBytes(state.bytes.byteLength) : '—';
    if ($('stInfoPages')) $('stInfoPages').textContent = String(state.total || 0);
    if ($('stInfoVer')) $('stInfoVer').textContent = `PDF ${state.pdfVersion}`;
    if ($('stInfoDim')) $('stInfoDim').textContent = state.pageDimLabel || '—';
    if ($('stInfoScan')) $('stInfoScan').textContent = state.isLikelyScanned ? 'Image-only / Scanned' : 'Digital Text';
    if ($('stStatusDim')) $('stStatusDim').textContent = state.pageDimLabel ? state.pageDimLabel.split('(')[0].trim() : '';
    if ($('stDocDirtyBadge')) {
      const dirtyTotal = totalEdits + totalRed;
      $('stDocDirtyBadge').textContent = dirtyTotal > 0 ? `Unsaved (${dirtyTotal})` : 'Saved';
      $('stDocDirtyBadge').classList.toggle('is-dirty', dirtyTotal > 0);
    }
    if ($('stPrintBtn')) $('stPrintBtn').disabled = !state.bytes;

    // Sync active doc snapshot, recovery autosave & panels
    snapshotActiveDoc();
    saveRecoverySnapshot();
    renderDocTabs();
    renderCommentsList();
    renderStagedTextEditsList();
    syncSelectedObjectUI();

    // Resume / Open Documents bar on PDF Home
    const resumeBar = $('homeResumeBar');
    if (resumeBar) {
      resumeBar.classList.toggle('hidden', state.docs.length === 0);
      if (state.docs.length > 0 && $('homeResumeLabel')) {
        const extra = state.docs.length > 1 ? ` · +${state.docs.length - 1} more tab${state.docs.length > 2 ? 's' : ''}` : '';
        $('homeResumeLabel').textContent = `${state.name} (${state.total}p · ${formatBytes(state.bytes?.byteLength || 0)})${extra}`;
      }
    }
  }

  function syncSelectedObjectUI() {
    const emptyEl = $('stObjEmpty');
    const cardEl = $('stObjCard');
    const ann = state.selectedAnnIndex >= 0 ? state.annotations[state.selectedAnnIndex] : null;
    if (!ann) {
      if (emptyEl) emptyEl.classList.remove('hidden');
      if (cardEl) cardEl.classList.add('hidden');
      return;
    }
    if (emptyEl) emptyEl.classList.add('hidden');
    if (cardEl) cardEl.classList.remove('hidden');
    if ($('stObjTypeLabel')) $('stObjTypeLabel').textContent = `${ann.type.toUpperCase()} · Page ${ann.pageIndex + 1}`;
    if ($('stObjColor') && ann.color) $('stObjColor').value = ann.color;
    if ($('stObjOpacity')) {
      const opPct = Math.round(Number(ann.opacity ?? 1) * 100);
      $('stObjOpacity').value = String(opPct);
      if ($('stObjOpacityVal')) $('stObjOpacityVal').textContent = `${opPct}%`;
    }
    const txtWrap = $('stObjTextWrap');
    if (txtWrap) {
      const hasTxt = ann.type === 'text' || ann.type === 'comment' || ann.type === 'stamp' || ann.type === 'callout';
      txtWrap.classList.toggle('hidden', !hasTxt);
      if (hasTxt && $('stObjTextInput') && document.activeElement !== $('stObjTextInput')) {
        $('stObjTextInput').value = ann.text || '';
      }
    }
  }

  const PROP_FIELD_IDS = ['stPropTitle', 'stPropAuthor', 'stPropSubject', 'stPropKeywords', 'stPropLang', 'stPropMarked', 'stPropDisplayTitle'];
  function clearPropFieldsDirty() {
    PROP_FIELD_IDS.forEach((id) => {
      const el = $(id);
      if (el) delete el.dataset.userDirty;
    });
  }

  function renderDocumentDetailsUI(details) {
    state.docDetails = details || null;
    if (!details) return;
    const setVal = (id, val) => {
      const el = $(id);
      if (!el || el.dataset.userDirty === '1' || document.activeElement === el) return;
      if (el.type === 'checkbox') el.checked = Boolean(val);
      else el.value = val || '';
    };
    setVal('stPropTitle', details.title || '');
    setVal('stPropAuthor', details.author || '');
    setVal('stPropSubject', details.subject || '');
    setVal('stPropKeywords', details.keywords || '');
    setVal('stPropLang', details.language || '');
    setVal('stPropMarked', Boolean(details.isTagged));
    setVal('stPropDisplayTitle', Boolean(details.displayDocTitle));
    if ($('stInfoEnc')) $('stInfoEnc').textContent = details.encrypted ? 'Encrypted' : 'Unencrypted';
    if ($('stInfoFonts')) {
      $('stInfoFonts').textContent = details.fonts?.length ? details.fonts.slice(0, 6).join(', ') + (details.fonts.length > 6 ? ` (+${details.fonts.length - 6})` : '') : 'Standard / None detected';
    }
  }

  async function createNewBlankDocument({ pageSize = 'A4', orientation = 'portrait', pageCount = 1 } = {}) {
    try {
      setProgress(25, 'Creating blank PDF document...');
      const pdfLib = await getPdfLib();
      const bytes = await createBlankPdf(pdfLib, { pageSize, orientation, pageCount });
      const fileName = `blank-${pageSize.toLowerCase()}-${pageCount}p.pdf`;
      const ok = await openDocument(bytes, fileName, '', { openTool: 'text', openRibbon: 'edit' });
      if (ok) {
        logHistory('Create Blank PDF', `${fileName} (${pageSize} ${orientation})`);
        notify(`Created blank ${pageSize} ${orientation} PDF (${pageCount} page${pageCount === 1 ? '' : 's'}).`, 'success');
      }
      return ok;
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
      return false;
    }
  }

  function snapshotActiveDoc() {
    if (!state.activeDocId || !state.bytes) return;
    const entry = state.docs.find((d) => d.id === state.activeDocId);
    if (!entry) return;
    entry.name = state.name;
    entry.bytes = state.bytes;
    entry.pdfVersion = state.pdfVersion;
    entry.pageDimLabel = state.pageDimLabel;
    entry.total = state.total;
    entry.pageNum = state.pageNum;
    entry.rotation = state.rotation;
    entry.zoom = state.zoom;
    entry.zoomMode = state.zoomMode;
    entry.viewMode = state.viewMode;
    entry.annotations = state.annotations;
    entry.redoStack = state.redoStack;
    entry.textEdits = state.textEdits;
    entry.textEditRedoStack = state.textEditRedoStack;
    entry.redactionBoxes = state.redactionBoxes;
    entry.isLikelyScanned = state.isLikelyScanned;
    entry.attachments = state.attachments;
    entry.userBookmarks = state.userBookmarks;
  }

  function renderDocTabs() {
    const mount = $('studioDocTabs');
    if (!mount) return;
    if (!state.docs.length) {
      mount.innerHTML = '';
      return;
    }
    mount.innerHTML = state.docs.map((d) => {
      const active = d.id === state.activeDocId;
      const dirty = (d.annotations?.length || 0) + (d.textEdits?.length || 0) + (d.redactionBoxes?.length || 0) > 0;
      return (
        `<div class="st-doc-tab${active ? ' active' : ''}" role="tab" aria-selected="${active}" data-doc-tab="${d.id}" title="${escHtml(d.name)} (${d.total} pages)">` +
          `<span class="st-doc-tab-badge" aria-hidden="true">PDF</span>` +
          `<span class="st-doc-tab-name">${escHtml(d.name)}</span>` +
          `<span class="st-doc-tab-meta mono">${d.total}p${dirty ? ' *' : ''}</span>` +
          `<button type="button" class="st-doc-tab-close" data-close-tab="${d.id}" title="Close tab" aria-label="Close ${escHtml(d.name)}">×</button>` +
        `</div>`
      );
    }).join('');
    syncSplitDocOptions();
  }

  function syncSplitDocOptions() {
    const sel = $('stSplitDocSelect');
    if (!sel) return;
    if (!state.docs.length) {
      sel.innerHTML = '';
      return;
    }
    const prev = state.splitDocId || sel.value;
    sel.innerHTML = state.docs.map((d) =>
      `<option value="${d.id}">${escHtml(d.name)} (${d.total}p)${d.id === state.activeDocId ? ' · Active' : ''}</option>`
    ).join('');
    if (prev && state.docs.some((d) => d.id === prev)) {
      sel.value = prev;
      state.splitDocId = prev;
    } else {
      const other = state.docs.find((d) => d.id !== state.activeDocId) || state.docs[0];
      state.splitDocId = other?.id || null;
      if (state.splitDocId) sel.value = state.splitDocId;
    }
  }

  async function renderSplitPane() {
    const vp = $('studioSplitViewport');
    if (!vp || !state.splitOpen) return;
    if (state.splitObserver) { state.splitObserver.disconnect(); state.splitObserver = null; }
    state.splitRenderSeq++;
    const seq = state.splitRenderSeq;
    syncSplitDocOptions();
    const targetDoc = state.docs.find((d) => d.id === state.splitDocId) || state.docs[0];
    if (!targetDoc) {
      vp.innerHTML = `<div class="studio-left-empty">Open a second PDF tab to compare side by side.</div>`;
      return;
    }
    if ($('stSplitMeta')) {
      $('stSplitMeta').textContent = `${targetDoc.total}p · ${formatBytes(targetDoc.bytes.byteLength)}`;
    }
    try {
      if (state.splitPdfJsDoc && typeof state.splitPdfJsDoc.destroy === 'function') {
        try { await state.splitPdfJsDoc.destroy(); } catch {}
      }
      const pdfJs = await getPdfJs();
      const docRef = await pdfJs.getDocument({ data: targetDoc.bytes.slice() }).promise;
      if (state.splitRenderSeq !== seq) { try { await docRef.destroy(); } catch {} return; }
      state.splitPdfJsDoc = docRef;
      vp.innerHTML = '';
      const p1 = await docRef.getPage(1);
      const vp1 = p1.getViewport({ scale: 1 });
      if (typeof p1.cleanup === 'function') p1.cleanup();
      const availW = Math.max(240, vp.getBoundingClientRect().width - 36);
      const scale = Math.max(0.45, Math.min(1.6, availW / vp1.width));
      const estW = Math.round(vp1.width * scale);
      const estH = Math.round(vp1.height * scale);

      const frag = document.createDocumentFragment();
      for (let p = 1; p <= docRef.numPages; p++) {
        const box = document.createElement('div');
        box.className = 'studio-page-box studio-split-page';
        box.dataset.spage = String(p);
        box.style.width = `${estW}px`;
        box.style.height = `${estH}px`;
        frag.appendChild(box);
      }
      vp.appendChild(frag);

      state.splitObserver = new IntersectionObserver((entries) => {
        entries.forEach(async (ent) => {
          if (!ent.isIntersecting || ent.target.dataset.rendered === '1' || state.splitRenderSeq !== seq) return;
          ent.target.dataset.rendered = '1';
          const pNo = Number(ent.target.dataset.spage);
          try {
            const page = await docRef.getPage(pNo);
            const pvp = page.getViewport({ scale });
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            ent.target.style.width = `${Math.round(pvp.width)}px`;
            ent.target.style.height = `${Math.round(pvp.height)}px`;
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(pvp.width * dpr));
            c.height = Math.max(1, Math.round(pvp.height * dpr));
            c.style.width = `${Math.round(pvp.width)}px`;
            c.style.height = `${Math.round(pvp.height)}px`;
            const ctx = c.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, pvp.width, pvp.height);
            await page.render({ canvasContext: ctx, viewport: pvp }).promise;
            ent.target.innerHTML = '';
            ent.target.appendChild(c);
            const badge = document.createElement('span');
            badge.className = 'studio-page-badge';
            badge.textContent = `${pNo} / ${docRef.numPages}`;
            ent.target.appendChild(badge);
            if (typeof page.cleanup === 'function') page.cleanup();
          } catch {}
        });
      }, { root: vp, rootMargin: '260px' });
      vp.querySelectorAll('.studio-split-page').forEach((b) => state.splitObserver.observe(b));
    } catch (err) {
      vp.innerHTML = `<div class="studio-left-empty">Could not render split document: ${escHtml(normalizePdfError(err))}</div>`;
    }
  }

  async function toggleSplitView(forceState) {
    if (!state.bytes) return;
    state.splitOpen = typeof forceState === 'boolean' ? forceState : !state.splitOpen;
    if (state.splitOpen) {
      const other = state.docs.find((d) => d.id !== state.activeDocId) || state.docs[0];
      state.splitDocId = other?.id || state.activeDocId;
      if (state.viewMode === 'single' && state.total > 1) {
        state.viewMode = 'continuous';
      }
    } else if (state.splitPdfJsDoc && typeof state.splitPdfJsDoc.destroy === 'function') {
      try { await state.splitPdfJsDoc.destroy(); } catch {}
      state.splitPdfJsDoc = null;
    }
    syncAppShellClasses();
    await new Promise((r) => requestAnimationFrame(r));
    if (state.zoomMode !== 'custom') await recalculateFitZoom();
    await renderViewport();
    if (state.splitOpen) await renderSplitPane();
  }

  async function switchDocumentTab(docId) {
    if (!docId || docId === state.activeDocId) return;
    snapshotActiveDoc();
    const target = state.docs.find((d) => d.id === docId);
    if (!target) return;
    await openDocument(target.bytes, target.name, '', {
      replaceDocId: target.id,
      keepPage: target.pageNum,
      keepRotation: target.rotation,
      keepZoomMode: target.zoomMode,
      keepZoom: target.zoom,
      keepViewMode: target.viewMode,
      restoreAnnotations: target.annotations || [],
      restoreRedo: target.redoStack || [],
      restoreTextEdits: target.textEdits || [],
      restoreTextEditRedo: target.textEditRedoStack || [],
      restoreRedactions: target.redactionBoxes || [],
      restoreBookmarks: target.userBookmarks || [],
      openTool: state.tool,
      silent: true,
    });
  }

  async function closeDocumentTab(docId) {
    const idx = state.docs.findIndex((d) => d.id === docId);
    if (idx === -1) return;
    const wasActive = docId === state.activeDocId;
    state.docs.splice(idx, 1);
    if (!state.docs.length) {
      clearAllStudioState();
      return;
    }
    if (wasActive) {
      const next = state.docs[Math.min(idx, state.docs.length - 1)];
      state.activeDocId = null;
      await switchDocumentTab(next.id);
    } else {
      renderDocTabs();
      syncHeaderAndActions();
    }
  }

  function setRibbonCategory(cat) {
    if (!cat) return;
    state.ribbonCat = cat;
    document.querySelectorAll('#studioRibbonTabs [data-ribbon-cat]').forEach((btn) => {
      const isAct = btn.dataset.ribbonCat === cat;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
    document.querySelectorAll('#studioRibbon [data-ribbon-pane]').forEach((pane) => {
      pane.classList.toggle('hidden', pane.dataset.ribbonPane !== cat);
    });
  }

  function syncZoomUI() {
    const pct = Math.round(state.zoom * 100);
    const sel = $('stZoomSelect');
    if (sel) {
      if (state.zoomMode === 'fit-width' || state.zoomMode === 'fit-page') {
        sel.value = state.zoomMode;
      } else {
        const exact = String(pct);
        const hasPreset = Array.from(sel.options).some((o) => o.value === exact);
        const customOpt = $('stZoomCustomOpt');
        if (hasPreset) {
          sel.value = exact;
          if (customOpt) customOpt.hidden = true;
        } else if (customOpt) {
          customOpt.value = 'custom';
          customOpt.textContent = `${pct}%`;
          customOpt.hidden = false;
          sel.value = 'custom';
        }
      }
    }
    if ($('stZoomSlider')) $('stZoomSlider').value = String(Math.max(35, Math.min(300, pct)));
    if ($('stCustomZoomInput') && document.activeElement !== $('stCustomZoomInput')) {
      $('stCustomZoomInput').value = String(pct);
    }
    if ($('stZoomReadout')) $('stZoomReadout').textContent = `${pct}%`;
    $('stFitWidthBtn')?.classList.toggle('active', state.zoomMode === 'fit-width');
    $('stFitPageBtn')?.classList.toggle('active', state.zoomMode === 'fit-page');
    document.querySelectorAll('#stViewModeSeg [data-vmode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.vmode === state.viewMode);
    });
  }

  function syncContextualRightPanel() {
    if ($('stRightTitle')) $('stRightTitle').textContent = TOOL_LABELS[state.tool] || 'Properties';
    document.querySelectorAll('#studioRightPanel [data-prop-section]').forEach((sec) => {
      const tools = (sec.dataset.propSection || '').split(/\s+/);
      sec.classList.toggle('hidden', !tools.includes(state.tool));
    });
    document.querySelectorAll('#studioRibbon [data-st-tool], #studioMobileBar [data-st-tool]').forEach((btn) => {
      const isActive = btn.dataset.stTool === state.tool;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });
    const vp = $('studioViewport');
    if (vp) {
      vp.classList.toggle('mode-select', state.tool === 'select');
      vp.classList.toggle('mode-hand', state.tool === 'hand');
      vp.classList.toggle('mode-edit-text', state.tool === 'edit-text');
      vp.classList.toggle('mode-edit', EDITING_TOOLS.has(state.tool) && state.tool !== 'page-tools' && state.tool !== 'edit-text');
    }
    syncHeaderAndActions();
    syncAppShellClasses();
  }

  function setActiveTool(toolId, { autoOpenPanel = true, syncRibbon = false } = {}) {
    const prevTool = state.tool;
    state.tool = toolId;
    if (prevTool === 'edit-text' && toolId !== 'edit-text') {
      state.selectedTextBlock = null;
      state.activeTextDraft = null;
      syncEditTextFormUI();
    }
    if (syncRibbon && TOOL_TO_RIBBON[toolId]) {
      setRibbonCategory(TOOL_TO_RIBBON[toolId]);
    }
    if (EDITING_TOOLS.has(toolId)) {
      if (autoOpenPanel && window.innerWidth > 1180) {
        state.rightOpen = true;
      } else if (autoOpenPanel && (toolId === 'edit-text' || toolId === 'sign' || toolId === 'image' || toolId === 'redact' || toolId === 'page-tools' || toolId === 'text' || toolId === 'link' || toolId === 'stamp' || toolId === 'comment')) {
        state.rightOpen = true;
      }
    }
    syncContextualRightPanel();
    redrawAllVisibleOverlays();
    if (toolId === 'edit-text') {
      ensureVisiblePagesEditableText().catch(() => {});
    } else {
      refreshAllVisibleEditTextLayers();
    }
  }

  // --- Fit Zoom Computation ---
  async function recalculateFitZoom() {
    if (!state.pdfJsDoc || state.zoomMode === 'custom') return;
    const vpEl = $('studioViewport');
    if (!vpEl) return;
    const rect = vpEl.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 120) return;

    const p = await state.pdfJsDoc.getPage(Math.min(state.pageNum, state.total));
    const vp1 = p.getViewport({ scale: 1, rotation: (p.rotate + state.rotation) % 360 });
    if (typeof p.cleanup === 'function') p.cleanup();

    const pad = window.innerWidth <= 640 ? 20 : 48;
    const dual = state.viewMode === 'dual' && state.total > 1;
    state.zoom = computeFitZoom(rect.width, rect.height, vp1.width, vp1.height, state.zoomMode, pad, { dualPage: dual, gap: 18 });
    syncZoomUI();
  }

  // --- Open Document into Full-Viewport Studio ---
  async function openDocument(fileOrBytes, fileName = '', password = '', opts = {}) {
    let raw, name;
    if (fileOrBytes instanceof Uint8Array) {
      raw = fileOrBytes;
      name = fileName || state.name || 'document.pdf';
    } else {
      const f = fileOrBytes;
      if (!f || !f.name.toLowerCase().endsWith('.pdf')) {
        notify('Please select a valid PDF file.', 'danger');
        return false;
      }
      const chk = validateFileSize(f, 150);
      if (!chk.ok) {
        notify(chk.error, 'danger');
        return false;
      }
      raw = new Uint8Array(await f.arrayBuffer());
      name = f.name;
    }

    const sig = inspectFileMagicBytes(raw, name);
    if (!sig.ok || sig.detected !== 'pdf') {
      notify(sig.ok ? `Security check failed: "${name}" is not a genuine PDF file (detected ${sig.detected}).` : sig.reason, 'danger');
      return false;
    }

    const hdr = validatePdfHeader(raw);
    if (!hdr.ok) {
      notify(hdr.error, 'danger');
      return false;
    }

    try {
      setProgress(15, `Opening ${name} in PDF Studio...`);
      const pdfJs = await getPdfJs();
      const pdfJsDoc = await pdfJs.getDocument({ data: raw.slice(), password: password || undefined }).promise;

      cancelAllRenderTasks();
      disposeObservers();
      if (state.pdfJsDoc && typeof state.pdfJsDoc.destroy === 'function') {
        try { await state.pdfJsDoc.destroy(); } catch {}
      }

      const preserveAnnotations = Boolean(opts.preserveAnnotations);
      // Save outgoing tab state before switching/opening
      if (!opts.replaceDocId && state.activeDocId && state.bytes) {
        snapshotActiveDoc();
      }

      if (opts.replaceDocId) {
        state.activeDocId = opts.replaceDocId;
      } else if (opts.mutateInPlace && state.activeDocId) {
        // Keep current tab ID when mutating pages or applying redaction in place
      } else {
        const newId = `doc_${state.nextDocSeq++}`;
        state.activeDocId = newId;
        state.docs.push({
          id: newId,
          name,
          bytes: raw,
          pdfVersion: hdr.version || '1.7',
          pageDimLabel: '',
          total: pdfJsDoc.numPages,
          pageNum: 1,
          rotation: 0,
          zoom: 1,
          zoomMode: 'fit-width',
          viewMode: opts.keepViewMode || state.viewMode || 'single',
          annotations: [],
          redoStack: [],
          textEdits: [],
          textEditRedoStack: [],
          redactionBoxes: [],
          isLikelyScanned: false,
          attachments: [],
          userBookmarks: [],
        });
      }

      state.name = name;
      state.bytes = raw;
      state.pdfVersion = hdr.version || '1.7';
      state.pdfJsDoc = pdfJsDoc;
      state.total = pdfJsDoc.numPages;
      state.pageNum = Math.max(1, Math.min(opts.keepPage || 1, pdfJsDoc.numPages));
      state.rotation = opts.keepRotation || 0;
      state.zoomMode = opts.keepZoomMode || 'fit-width';
      if (opts.keepZoom) state.zoom = opts.keepZoom;
      if (opts.keepViewMode) state.viewMode = opts.keepViewMode;
      state.pagesTextCache = [];
      state.pageTextBlocks = new Map();
      state.selectedTextBlock = null;
      state.activeTextDraft = null;
      state.matches = [];
      state.matchCursor = -1;
      state.isLikelyScanned = false;
      state.attachments = [];
      state.outlineItems = [];
      if (Array.isArray(opts.restoreAnnotations)) {
        state.annotations = opts.restoreAnnotations;
        state.redoStack = opts.restoreRedo || [];
        state.textEdits = opts.restoreTextEdits || [];
        state.textEditRedoStack = opts.restoreTextEditRedo || [];
        state.redactionBoxes = opts.restoreRedactions || [];
        state.userBookmarks = opts.restoreBookmarks || [];
      } else if (!preserveAnnotations) {
        state.annotations = [];
        state.redoStack = [];
        state.textEdits = [];
        state.textEditRedoStack = [];
        state.redactionBoxes = [];
        state.userBookmarks = [];
      }
      state.leftOpen = window.innerWidth > 1024;
      state.rightOpen = opts.openTool ? EDITING_TOOLS.has(opts.openTool) && (window.innerWidth > 1180 || opts.openTool === 'edit-text') : false;
      state.tool = opts.openTool || 'select';
      if (opts.openRibbon) {
        setRibbonCategory(opts.openRibbon);
      } else if (opts.openTool && TOOL_TO_RIBBON[opts.openTool]) {
        setRibbonCategory(TOOL_TO_RIBBON[opts.openTool]);
      } else {
        setRibbonCategory('home');
      }

      if ($('stPwBar')) $('stPwBar').classList.add('hidden');
      if ($('stPwInput')) $('stPwInput').value = '';
      if ($('stSearchInput')) $('stSearchInput').value = '';
      if ($('stSearchCount')) $('stSearchCount').textContent = '0/0';
      if ($('stScanAlert')) $('stScanAlert').classList.add('hidden');
      if ($('stRedVerifyBanner')) showStatusBanner($('stRedVerifyBanner'), '');

      // Measure page 1 dimensions before switching shell visible
      const p1 = await pdfJsDoc.getPage(state.pageNum);
      const vp1 = p1.getViewport({ scale: 1 });
      state.pageWidthPt = vp1.width;
      state.pageHeightPt = vp1.height;
      state.pageDimLabel = `${Math.round(vp1.width)} × ${Math.round(vp1.height)} pt (${(vp1.width / 72).toFixed(1)} × ${(vp1.height / 72).toFixed(1)} in)`;
      if (typeof p1.cleanup === 'function') p1.cleanup();
      state.selectedAnnIndex = -1;
      clearPropFieldsDirty();
      dismissInlineConfirm();

      // Switch into full-viewport studio shell first so ResizeObserver/getBoundingClientRect sees real dimensions
      syncContextualRightPanel();
      await new Promise((r) => requestAnimationFrame(r));

      await recalculateFitZoom();
      buildThumbnails();
      extractFlatOutline(pdfJsDoc).then(renderOutline).catch(() => {});

      await renderViewport();
      if ($('studioViewport')) $('studioViewport').scrollTop = 0;
      setProgress(null);
      checkRecoveryForCurrentDoc();

      // Defer secondary metadata/attachment/scan/details probes off the critical first-page render path
      setTimeout(() => {
        if (state.bytes !== raw) return;
        detectScannedPdfPages(pdfJs, pdfJsDoc, { maxSamplePages: 8 }).then((det) => {
          if (state.bytes !== raw) return;
          state.isLikelyScanned = Boolean(det.isLikelyScanned);
          syncHeaderAndActions();
          const alertEl = $('stScanAlert');
          if (alertEl) {
            alertEl.classList.toggle('hidden', !state.isLikelyScanned);
          }
        }).catch(() => {});

        getPdfLib().then(async (lib) => {
          if (state.bytes !== raw) return;
          const [atts, details] = await Promise.all([
            extractPdfAttachments(lib, raw).catch(() => []),
            inspectPdfDocumentDetails(lib, raw).catch(() => null),
          ]);
          if (state.bytes === raw) {
            state.attachments = atts || [];
            renderAttachmentsList();
            if (details) renderDocumentDetailsUI(details);
            snapshotActiveDoc();
          }
        }).catch(() => renderAttachmentsList());
      }, 380);
      if (!opts.silent) {
        logHistory('PDF Studio', `${name} (${pdfJsDoc.numPages}p)`);
      }
      return true;
    } catch (err) {
      setProgress(null);
      if (err && (err.name === 'PasswordException' || /password/i.test(String(err.message || '')))) {
        state.bytes = raw;
        state.name = name;
        syncAppShellClasses();
        if ($('stPwBar')) {
          $('stPwBar').classList.remove('hidden');
          $('stPwInput')?.focus();
        }
        notify(password ? 'Incorrect PDF password. Try again.' : 'This PDF is password-protected. Enter the password to open it.', 'warning');
        return false;
      }
      notify(normalizePdfError(err), 'danger');
      return false;
    }
  }

  // --- Thumbnails (Lazy + Drag-Reorder + Quick Rotate/Delete) ---
  function buildThumbnails() {
    const mount = $('stThumbsList');
    if (!mount) return;
    mount.querySelectorAll('canvas').forEach(releaseCanvas);
    mount.innerHTML = '';
    if (!state.pdfJsDoc) return;
    if (state.thumbObserver) state.thumbObserver.disconnect();

    const frag = document.createDocumentFragment();
    for (let p = 1; p <= state.total; p++) {
      const card = document.createElement('div');
      card.className = `studio-thumb-item${p === state.pageNum ? ' active' : ''}`;
      card.dataset.tpage = String(p);
      card.draggable = true;
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      card.innerHTML =
        `<div class="studio-thumb-canvas-wrap">` +
          `<canvas width="112" height="148"></canvas>` +
          `<div class="studio-thumb-actions">` +
            `<button type="button" class="studio-thumb-act" data-tact="rotate" data-tpage="${p}" title="Rotate page 90°" aria-label="Rotate page ${p}">↻</button>` +
            `<button type="button" class="studio-thumb-act danger" data-tact="delete" data-tpage="${p}" title="Delete page" aria-label="Delete page ${p}">✕</button>` +
          `</div>` +
        `</div>` +
        `<span class="studio-thumb-num">${p}</span>`;
      frag.appendChild(card);
    }
    mount.appendChild(frag);

    const docRef = state.pdfJsDoc;
    const thumbScale = (typeof navigator !== 'undefined' && Number(navigator.deviceMemory) > 0 && Number(navigator.deviceMemory) <= 4) ? 0.18 : 0.24;
    state.thumbObserver = new IntersectionObserver((entries) => {
      entries.forEach(async (ent) => {
        if (!ent.isIntersecting || ent.target.dataset.rendered === '1' || state.pdfJsDoc !== docRef) return;
        ent.target.dataset.rendered = '1';
        const pNo = Number(ent.target.dataset.tpage);
        try {
          const page = await docRef.getPage(pNo);
          const vp = page.getViewport({ scale: thumbScale, rotation: (page.rotate + state.rotation) % 360 });
          const canvas = ent.target.querySelector('canvas');
          if (!canvas) return;
          canvas.width = Math.max(1, Math.round(vp.width));
          canvas.height = Math.max(1, Math.round(vp.height));
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          if (typeof page.cleanup === 'function') page.cleanup();
        } catch {}
      });
    }, { root: mount, rootMargin: '160px' });

    mount.querySelectorAll('.studio-thumb-item').forEach((el) => state.thumbObserver.observe(el));
  }

  function renderOutline(items) {
    if (Array.isArray(items)) state.outlineItems = items;
    const mount = $('stOutlineList');
    if (!mount) return;
    const pdfItems = state.outlineItems || [];
    const userBmHtml =
      `<div class="studio-bm-bar stack" style="gap:6px;">` +
        `<div style="display:flex;gap:4px;">` +
          `<input id="stNewBookmarkTitle" type="text" class="input input-sm" style="height:26px;font-size:11.5px;flex:1;min-width:0;" placeholder="Bookmark title (Page ${state.pageNum})">` +
          `<button id="stAddBookmarkBtn" type="button" class="btn btn-sm" style="height:26px;min-height:26px;padding:0 8px;">+ Add</button>` +
        `</div>` +
        (state.userBookmarks.length
          ? `<div style="display:flex;gap:4px;">` +
              `<button id="stEmbedBookmarksBtn" type="button" class="btn btn-sm" style="flex:1;height:25px;min-height:25px;font-size:11px;" title="Embed bookmarks into PDF catalog (/Outlines)">Embed in PDF</button>` +
              `<button id="stGenTocBtn" type="button" class="btn btn-primary btn-sm" style="flex:1;height:25px;min-height:25px;font-size:11px;" title="Insert a clickable Table of Contents page at Page 1">+ TOC Page</button>` +
            `</div>`
          : '') +
      `</div>` +
      (state.userBookmarks.length
        ? `<div class="studio-outline-group">Bookmarks (${state.userBookmarks.length})</div>` +
          state.userBookmarks.map((bm, idx) =>
            `<div class="studio-bm-row">` +
              `<button type="button" class="studio-outline-btn" data-ojump="${bm.pageNumber}">` +
                `<span class="truncate">★ ${escHtml(bm.label)}</span>` +
                `<span class="mono studio-outline-pg">${bm.pageNumber}</span>` +
              `</button>` +
              `<button type="button" class="studio-bm-act" data-bm-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="Move up" aria-label="Move bookmark up">↑</button>` +
              `<button type="button" class="studio-bm-act" data-bm-dn="${idx}" ${idx === state.userBookmarks.length - 1 ? 'disabled' : ''} title="Move down" aria-label="Move bookmark down">↓</button>` +
              `<button type="button" class="studio-bm-act" data-bm-ren="${idx}" title="Rename bookmark" aria-label="Rename bookmark">✎</button>` +
              `<button type="button" class="studio-bm-del" data-bm-del="${idx}" title="Remove bookmark" aria-label="Remove bookmark">×</button>` +
            `</div>`
          ).join('')
        : '');

    const outlineHtml = pdfItems.length
      ? `<div class="studio-outline-group">PDF Outline (${pdfItems.length})</div>` +
        pdfItems.map((it) =>
          `<button type="button" class="studio-outline-btn" style="padding-left:${10 + (it.depth || 0) * 12}px;" data-ojump="${it.pageNumber || ''}" ${it.pageNumber ? '' : 'disabled'}>` +
            `<span class="truncate">${escHtml(it.title)}</span>` +
            `${it.pageNumber ? `<span class="mono studio-outline-pg">${it.pageNumber}</span>` : ''}` +
          `</button>`
        ).join('')
      : `<div class="studio-left-empty">No embedded PDF outline. Add bookmarks above and click "Embed in PDF" or "+ TOC Page".</div>`;

    const pageLabelsHtml =
      `<div class="studio-outline-group" style="margin-top:8px;">Page Labels (/PageLabels)</div>` +
      `<div class="studio-bm-bar stack" style="gap:5px;">` +
        `<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">` +
          `<select id="stPageLabelStyle" class="select select-sm" style="height:26px;font-size:11px;">` +
            `<option value="decimal">1, 2, 3</option>` +
            `<option value="roman-lower">i, ii, iii</option>` +
            `<option value="roman-upper">I, II, III</option>` +
            `<option value="alpha-upper">A, B, C</option>` +
          `</select>` +
          `<input id="stPageLabelPrefix" type="text" class="input input-sm" style="height:26px;font-size:11px;" placeholder="Prefix (e.g. A-)">` +
        `</div>` +
        `<button id="stPageLabelApplyBtn" type="button" class="btn btn-sm" style="height:25px;min-height:25px;font-size:11px;width:100%;">Apply Label From Page ${state.pageNum}</button>` +
      `</div>`;

    mount.innerHTML = userBmHtml + outlineHtml + pageLabelsHtml;
  }

  function renderAttachmentsList() {
    const mount = $('stAttachList');
    if (!mount) return;
    if (!state.attachments.length) {
      mount.innerHTML = `<div class="studio-left-empty">No embedded file attachments in this PDF.</div>`;
      return;
    }
    mount.innerHTML = state.attachments.map((att, idx) => (
      `<div class="studio-side-card">` +
        `<div class="studio-side-card-head">` +
          `<strong class="truncate" title="${escHtml(att.name)}">${escHtml(att.name)}</strong>` +
          `<span class="mono">${formatBytes(att.bytes?.byteLength || 0)}</span>` +
        `</div>` +
        `<button type="button" class="btn btn-sm" data-dl-att="${idx}" style="width:100%;height:26px;min-height:26px;">Download Attachment</button>` +
      `</div>`
    )).join('');
  }

  function renderCommentsList() {
    const mount = $('stCommentsList');
    if (!mount) return;
    const items = [
      ...state.textEdits.map((te, idx) => ({
        kind: 'txtedit',
        idx,
        page: te.pageIndex + 1,
        type: te.deleted ? 'text deleted' : 'text edited',
        label: te.deleted ? `Removed: ${te.originalText}` : `${te.originalText} → ${te.newText}`,
      })),
      ...state.annotations.map((a, idx) => ({ kind: 'ann', idx, page: a.pageIndex + 1, type: a.type, label: a.text || a.url || a.type })),
      ...state.redactionBoxes.map((b, idx) => ({ kind: 'red', idx, page: b.pageIndex + 1, type: 'redaction', label: 'Permanent Redaction Box' })),
    ];
    if (!items.length) {
      mount.innerHTML = `<div class="studio-left-empty">No text edits, comments, or annotations yet. Use Edit or Annotate tools on any page.</div>`;
      return;
    }
    mount.innerHTML = items.map((it) => (
      `<div class="studio-side-card" data-jump-ann-page="${it.page}">` +
        `<div class="studio-side-card-head">` +
          `<span class="studio-side-type">${escHtml(it.type)}</span>` +
          `<span class="mono">p.${it.page}</span>` +
        `</div>` +
        `<div class="studio-side-card-body">${escHtml(String(it.label).slice(0, 68))}</div>` +
        `<div class="studio-side-card-foot">` +
          `<button type="button" class="st-link-btn" data-jump-ann-page="${it.page}">Jump to page</button>` +
          `<button type="button" class="st-link-btn danger" data-del-item="${it.kind}:${it.idx}">Remove</button>` +
        `</div>` +
      `</div>`
    )).join('');
  }

  function syncActiveThumb() {
    if ($('stPageInput')) $('stPageInput').value = String(state.pageNum);
    const mount = $('stThumbsList');
    if (!mount) return;
    mount.querySelectorAll('.studio-thumb-item').forEach((el) => {
      const isCur = Number(el.dataset.tpage) === state.pageNum;
      el.classList.toggle('active', isCur);
      if (isCur && state.leftOpen) {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
  }

  // --- Quick Structural Page Mutations (Reorder / Rotate / Delete / Insert Blank / Crop / Normalize) ---
  async function mutatePagesInPlace(plan, nextPageNum, label) {
    if (!state.bytes) return;
    try {
      setProgress(35, `${label}...`);
      const pdfLib = await getPdfLib();
      const out = await buildOrganizedPdf(pdfLib, state.bytes, plan);
      await openDocument(out, state.name, '', {
        mutateInPlace: true,
        keepPage: Math.max(1, Math.min(nextPageNum, plan.length)),
        keepRotation: state.rotation,
        keepZoomMode: state.zoomMode,
        openTool: state.tool,
        silent: true,
      });
      logHistory('Page Edit', `${state.name} (${label})`);
      notify(`${label} complete.`, 'success');
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    }
  }

  // --- Unified Page Box Rendering (PDF Canvas + Aligned Text Layer + Aligned Annotation/Redaction Canvas) ---
  async function renderSinglePageBox(boxEl, pNo, docRef, seq) {
    if (!boxEl || state.pdfJsDoc !== docRef || state.renderSeq !== seq) return;
    const pdfJs = await getPdfJs();
    const page = await docRef.getPage(pNo);
    const vp = page.getViewport({ scale: state.zoom, rotation: (page.rotate + state.rotation) % 360 });
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = Math.max(1, Math.round(vp.width));
    const cssH = Math.max(1, Math.round(vp.height));

    boxEl.style.width = `${cssW}px`;
    boxEl.style.height = `${cssH}px`;
    boxEl.dataset.cssW = String(cssW);
    boxEl.dataset.cssH = String(cssH);
    boxEl.dataset.scale = String(state.zoom);

    let pdfCanvas = boxEl.querySelector('.studio-pdf-canvas');
    if (!pdfCanvas) {
      pdfCanvas = document.createElement('canvas');
      pdfCanvas.className = 'studio-pdf-canvas';
      boxEl.appendChild(pdfCanvas);
    }
    pdfCanvas.width = Math.max(1, Math.round(vp.width * dpr));
    pdfCanvas.height = Math.max(1, Math.round(vp.height * dpr));
    pdfCanvas.style.width = `${cssW}px`;
    pdfCanvas.style.height = `${cssH}px`;

    // Cancel any previous render task on this page number
    const prevTask = state.activeRenderTasks.get(pNo);
    if (prevTask) { try { prevTask.cancel(); } catch {} }

    const ctx = pdfCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, vp.width, vp.height);

    const renderTask = page.render({ canvasContext: ctx, viewport: vp });
    state.activeRenderTasks.set(pNo, renderTask);
    try {
      await renderTask.promise;
    } catch (e) {
      if (e && e.name === 'RenderingCancelledException') return;
      throw e;
    } finally {
      if (state.activeRenderTasks.get(pNo) === renderTask) state.activeRenderTasks.delete(pNo);
    }

    if (state.pdfJsDoc !== docRef || state.renderSeq !== seq) {
      if (typeof page.cleanup === 'function') page.cleanup();
      return;
    }

    // Layer 2: Selectable Text Layer (aligned via pdfJs.Util.transform)
    let textLayer = boxEl.querySelector('.studio-text-layer');
    if (!textLayer) {
      textLayer = document.createElement('div');
      textLayer.className = 'studio-text-layer';
      boxEl.appendChild(textLayer);
    }
    textLayer.innerHTML = '';

    const tc = await page.getTextContent();
    const pageMatches = state.matches.filter((m) => m.pageNumber === pNo);
    const activeMatch = state.matchCursor >= 0 ? state.matches[state.matchCursor] : null;
    const frag = document.createDocumentFragment();
    tc.items.forEach((item, itemIdx) => {
      if (!item.str) return;
      const tx = pdfJs.Util.transform(vp.transform, item.transform);
      const fontHeight = Math.max(8, Math.hypot(tx[2], tx[3]));
      const span = document.createElement('span');
      span.textContent = item.str;
      span.style.left = `${tx[4]}px`;
      span.style.top = `${tx[5] - fontHeight}px`;
      span.style.fontSize = `${fontHeight}px`;
      if (item.width && item.str.length) {
        const scaledW = item.width * state.zoom;
        if (scaledW > 4) span.style.width = `${scaledW}px`;
      }
      const hit = pageMatches.find((m) => m.itemIdx === itemIdx);
      if (hit) {
        span.classList.add('search-hit');
        if (activeMatch && activeMatch.pageNumber === pNo && activeMatch.itemIdx === itemIdx) {
          span.classList.add('current-hit');
        }
      }
      frag.appendChild(span);
    });
    textLayer.appendChild(frag);

    // Layer 3: Aligned Annotation & Redaction Canvas
    let annotCanvas = boxEl.querySelector('.studio-annot-canvas');
    if (!annotCanvas) {
      annotCanvas = document.createElement('canvas');
      annotCanvas.className = 'studio-annot-canvas';
      annotCanvas.dataset.apage = String(pNo);
      boxEl.appendChild(annotCanvas);
      attachOverlayPointerHandlers(annotCanvas, pNo);
    }
    annotCanvas.width = Math.max(1, Math.round(vp.width * dpr));
    annotCanvas.height = Math.max(1, Math.round(vp.height * dpr));
    annotCanvas.style.width = `${cssW}px`;
    annotCanvas.style.height = `${cssH}px`;
    annotCanvas.dataset.dpr = String(dpr);
    annotCanvas.dataset.cssW = String(cssW);
    annotCanvas.dataset.cssH = String(cssH);

    // Subtle page badge in Continuous / Dual mode
    let badge = boxEl.querySelector('.studio-page-badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'studio-page-badge';
      boxEl.appendChild(badge);
    }
    badge.textContent = `${pNo} / ${state.total}`;

    redrawPageOverlay(annotCanvas, pNo - 1);

    // Layer 4: Interactive Existing PDF Text Editor Layer (extracted when edit-text is active or page has edits)
    const hasPageTextEdits = state.textEdits.some((te) => te.pageIndex === pNo - 1);
    if (state.tool === 'edit-text' || hasPageTextEdits) {
      try {
        const extracted = await extractEditableTextBlocks(pdfJs, page, vp, { pageIndex: pNo - 1, canvas: pdfCanvas });
        if (state.pdfJsDoc === docRef && state.renderSeq === seq) {
          state.pageTextBlocks.set(pNo, {
            blocks: extracted.blocks,
            isScannedPage: extracted.isScannedPage,
            zoom: state.zoom,
            rotation: state.rotation,
          });
          renderPageEditTextLayer(boxEl, pNo);
          if (pNo === state.pageNum) syncEditTextPageStatus(pNo);
        }
      } catch {
        // Non-fatal: page still renders cleanly
      }
    } else {
      const existingLayer = boxEl.querySelector('.studio-edit-text-layer');
      if (existingLayer) existingLayer.innerHTML = '';
    }

    if (typeof page.cleanup === 'function') page.cleanup();
  }

  // --- Existing PDF Text Editor Layer & Contextual UI Helpers ---
  function cssFontFamilyForPdf(fam) {
    if (fam === 'times') return 'Georgia, "Times New Roman", Times, serif';
    if (fam === 'courier') return '"Courier New", Courier, monospace';
    return 'Helvetica, Arial, sans-serif';
  }

  function findStagedEditForBlock(blockId, pageIndex) {
    return state.textEdits.find(
      (te) =>
        te.pageIndex === pageIndex &&
        (te.blockId === blockId || (Array.isArray(te.mergedBlockIds) && te.mergedBlockIds.includes(blockId)))
    ) || null;
  }

  function syncEditTextPageStatus(pNo = state.pageNum) {
    const info = state.pageTextBlocks.get(pNo);
    const statusEl = $('stEditTextStatus');
    const scanBox = $('stEditTextScannedBox');
    const emptyBox = $('stEditTextEmpty');
    if (!info) {
      if (statusEl) statusEl.textContent = 'Scanning page text blocks...';
      if (scanBox) scanBox.classList.add('hidden');
      return;
    }
    if (info.isScannedPage) {
      if (statusEl) statusEl.textContent = `Page ${pNo}: 0 vector text lines (image-only page).`;
      if (scanBox) scanBox.classList.remove('hidden');
      if (emptyBox) emptyBox.classList.add('hidden');
    } else {
      if (statusEl) statusEl.textContent = `Page ${pNo}: ${info.blocks.length} editable text line${info.blocks.length === 1 ? '' : 's'} detected.`;
      if (scanBox) scanBox.classList.add('hidden');
      if (emptyBox) emptyBox.classList.toggle('hidden', Boolean(state.selectedTextBlock));
    }
  }

  function syncEditTextFormUI() {
    const form = $('stEditTextForm');
    const emptyBox = $('stEditTextEmpty');
    const blk = state.selectedTextBlock;
    const draft = state.activeTextDraft;
    if (!blk || !draft) {
      if (form) form.classList.add('hidden');
      syncEditTextPageStatus(state.pageNum);
      if (emptyBox && !state.pageTextBlocks.get(state.pageNum)?.isScannedPage) {
        emptyBox.classList.remove('hidden');
      }
      return;
    }
    if (emptyBox) emptyBox.classList.add('hidden');
    if (form) form.classList.remove('hidden');

    if ($('stEditTextOrig')) $('stEditTextOrig').textContent = blk.text;
    if ($('stEditTextMeta')) {
      const styleTag = [blk.rawFontName || blk.fontFamily, `${blk.fontSize}pt`, blk.bold ? 'Bold' : '', blk.italic ? 'Italic' : '', blk.rotation ? `${blk.rotation}°` : '']
        .filter(Boolean)
        .join(' · ');
      $('stEditTextMeta').textContent = `Page ${blk.pageIndex + 1} · ${styleTag}`;
    }
    if ($('stEditTextInput') && document.activeElement !== $('stEditTextInput')) {
      $('stEditTextInput').value = draft.deleted ? '' : (draft.newText ?? '');
    }
    if ($('stEditTextFont')) $('stEditTextFont').value = draft.fontFamily || 'helvetica';
    if ($('stEditTextSize')) $('stEditTextSize').value = String(draft.fontSize || 12);
    if ($('stEditTextColor')) $('stEditTextColor').value = draft.color || '#0f172a';
    if ($('stEditTextAlign')) $('stEditTextAlign').value = draft.align || 'left';
    if ($('stEditTextLineHeight')) $('stEditTextLineHeight').value = String(draft.lineHeight || 1.25);
    if ($('stEditTextLetterSpacing')) $('stEditTextLetterSpacing').value = String(draft.letterSpacing || 0);
    if ($('stEditTextBold')) $('stEditTextBold').checked = Boolean(draft.bold);
    if ($('stEditTextItalic')) $('stEditTextItalic').checked = Boolean(draft.italic);
    if ($('stEditTextUnderline')) $('stEditTextUnderline').checked = Boolean(draft.underline);
    if ($('stEditTextStrike')) $('stEditTextStrike').checked = Boolean(draft.strikethrough);
    if ($('stEditTextMode')) $('stEditTextMode').value = draft.mode || 'native';
    if ($('stEditTextRot')) $('stEditTextRot').value = String(draft.rotation || 0);
  }

  function selectTextBlockForEditing(block, { extendRange = false } = {}) {
    if (!block) return;
    let targetBlock = block;

    // Shift+click adjacent block on the same page to merge into a multi-line editable range
    if (
      extendRange &&
      state.selectedTextBlock &&
      state.selectedTextBlock.pageIndex === block.pageIndex &&
      state.selectedTextBlock.id !== block.id
    ) {
      const prev = state.selectedTextBlock;
      const pageInfo = state.pageTextBlocks.get(block.pageIndex + 1);
      const prevIds = prev.mergedBlockIds || [prev.id];
      const combinedIds = Array.from(new Set([...prevIds, block.id]));
      const parts = pageInfo
        ? pageInfo.blocks.filter((b) => combinedIds.includes(b.id))
        : [prev, block];
      if (parts.length > 1) {
        const minPdfX = Math.min(...parts.map((p) => p.pdfBbox.x));
        const minPdfY = Math.min(...parts.map((p) => p.pdfBbox.y));
        const maxPdfX = Math.max(...parts.map((p) => p.pdfBbox.x + p.pdfBbox.width));
        const maxPdfY = Math.max(...parts.map((p) => p.pdfBbox.y + p.pdfBbox.height));
        const minNX = Math.min(...parts.map((p) => p.normBbox.x));
        const minNY = Math.min(...parts.map((p) => p.normBbox.y));
        const maxNX = Math.max(...parts.map((p) => p.normBbox.x + p.normBbox.w));
        const maxNY = Math.max(...parts.map((p) => p.normBbox.y + p.normBbox.h));
        const topPart = parts.slice().sort((a, b) => b.baselineY - a.baselineY)[0];
        targetBlock = {
          ...topPart,
          id: combinedIds.join('+'),
          mergedBlockIds: combinedIds,
          text: parts.map((p) => p.text).join('\n'),
          pdfBbox: { x: minPdfX, y: minPdfY, width: maxPdfX - minPdfX, height: maxPdfY - minPdfY },
          normBbox: { x: minNX, y: minNY, w: maxNX - minNX, h: maxNY - minNY },
        };
      }
    }

    const existing = findStagedEditForBlock(targetBlock.id, targetBlock.pageIndex);
    state.selectedTextBlock = targetBlock;
    state.pageNum = targetBlock.pageIndex + 1;
    state.activeTextDraft = existing
      ? { ...existing }
      : {
          id: `te_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          blockId: targetBlock.id,
          mergedBlockIds: targetBlock.mergedBlockIds || [targetBlock.id],
          pageIndex: targetBlock.pageIndex,
          originalText: targetBlock.text,
          newText: targetBlock.text,
          deleted: false,
          pdfBbox: { ...targetBlock.pdfBbox },
          normBbox: { ...targetBlock.normBbox },
          baselineX: targetBlock.baselineX,
          baselineY: targetBlock.baselineY,
          fontSize: targetBlock.fontSize,
          fontFamily: targetBlock.fontFamily || 'helvetica',
          bold: Boolean(targetBlock.bold),
          italic: Boolean(targetBlock.italic),
          underline: false,
          strikethrough: false,
          letterSpacing: 0,
          mode: $('stEditTextMode')?.value || 'native',
          color: targetBlock.color || '#0f172a',
          bgColor: targetBlock.bgColor || '#ffffff',
          align: targetBlock.align || 'left',
          lineHeight: targetBlock.lineHeight || 1.25,
          rotation: targetBlock.rotation || 0,
        };

    if (!state.rightOpen) {
      state.rightOpen = true;
      syncAppShellClasses();
    }
    syncEditTextFormUI();
    if ($('stEditTextInput')) {
      $('stEditTextInput').value = state.activeTextDraft.deleted ? '' : state.activeTextDraft.newText;
      $('stEditTextInput').focus();
      $('stEditTextInput').select();
    }
    refreshAllVisibleEditTextLayers();
  }

  function renderPageEditTextLayer(boxEl, pNo) {
    if (!boxEl) return;
    let layer = boxEl.querySelector('.studio-edit-text-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'studio-edit-text-layer';
      boxEl.appendChild(layer);
    }
    layer.innerHTML = '';

    const pageIndex = pNo - 1;
    const isEditMode = state.tool === 'edit-text';
    const pageInfo = state.pageTextBlocks.get(pNo);
    const pageEdits = state.textEdits.filter((te) => te.pageIndex === pageIndex);
    const activeDraft = state.activeTextDraft && state.activeTextDraft.pageIndex === pageIndex ? state.activeTextDraft : null;

    if (!isEditMode && !pageEdits.length && !activeDraft) return;

    const frag = document.createDocumentFragment();
    const renderedEditIds = new Set();

    const appendPreviewEl = (parentEl, editObj) => {
      const prev = document.createElement('div');
      prev.className = `st-et-preview${editObj.deleted ? ' is-deleted-preview' : ''}`;
      prev.style.background = editObj.bgColor || '#ffffff';
      if (editObj.deleted) {
        if (isEditMode) {
          const strike = document.createElement('span');
          strike.className = 'st-et-deleted-strike';
          prev.appendChild(strike);
        }
      } else {
        prev.textContent = editObj.newText || '';
        prev.style.color = editObj.color || '#0f172a';
        prev.style.fontFamily = cssFontFamilyForPdf(editObj.fontFamily);
        prev.style.fontSize = `${Math.max(6, (Number(editObj.fontSize) || 12) * state.zoom)}px`;
        prev.style.fontWeight = editObj.bold ? '700' : '400';
        prev.style.fontStyle = editObj.italic ? 'italic' : 'normal';
        const decs = [];
        if (editObj.underline) decs.push('underline');
        if (editObj.strikethrough) decs.push('line-through');
        prev.style.textDecoration = decs.join(' ') || 'none';
        prev.style.letterSpacing = editObj.letterSpacing ? `${Number(editObj.letterSpacing) * state.zoom}px` : '0';
        prev.style.textAlign = editObj.align || 'left';
        prev.style.lineHeight = String(editObj.lineHeight || 1.25);
        if (editObj.rotation) {
          prev.style.transform = `rotate(${-Number(editObj.rotation)}deg)`;
          prev.style.transformOrigin = 'left bottom';
        }
      }
      parentEl.appendChild(prev);
    };

    if (isEditMode && pageInfo && pageInfo.blocks.length) {
      const selectedIds = new Set(state.selectedTextBlock?.mergedBlockIds || (state.selectedTextBlock ? [state.selectedTextBlock.id] : []));

      for (const blk of pageInfo.blocks) {
        const isSel = selectedIds.has(blk.id);
        const staged = findStagedEditForBlock(blk.id, pageIndex);
        const isPrimarySelected = state.selectedTextBlock && (state.selectedTextBlock.id === blk.id || (state.selectedTextBlock.mergedBlockIds?.[0] === blk.id));

        const el = document.createElement('div');
        el.className = 'st-et-box';
        if (isSel) el.classList.add('is-selected');
        if (staged) el.classList.add(staged.deleted ? 'is-deleted' : 'is-edited');
        el.dataset.etBlock = blk.id;
        el.title = staged
          ? (staged.deleted ? `Deleted: "${blk.text}" (click to edit/restore)` : `Edited: "${staged.newText}" (click to re-edit)`)
          : `Click to edit: "${blk.text}"`;
        el.style.left = `${blk.normBbox.x * 100}%`;
        el.style.top = `${blk.normBbox.y * 100}%`;
        el.style.width = `${blk.normBbox.w * 100}%`;
        el.style.height = `${blk.normBbox.h * 100}%`;

        if (isPrimarySelected && activeDraft) {
          const isModified = activeDraft.deleted || activeDraft.newText !== activeDraft.originalText ||
            activeDraft.fontFamily !== blk.fontFamily || Number(activeDraft.fontSize) !== Number(blk.fontSize) ||
            activeDraft.color !== blk.color || Boolean(activeDraft.bold) !== Boolean(blk.bold) ||
            Boolean(activeDraft.italic) !== Boolean(blk.italic) || Number(activeDraft.rotation) !== Number(blk.rotation);
          if (isModified) appendPreviewEl(el, activeDraft);
          if (staged) renderedEditIds.add(staged.id);
        } else if (staged && !renderedEditIds.has(staged.id)) {
          renderedEditIds.add(staged.id);
          appendPreviewEl(el, staged);
        }

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          selectTextBlockForEditing(blk, { extendRange: e.shiftKey });
        });
        frag.appendChild(el);
      }
    } else if (pageEdits.length) {
      // Non-edit mode live preview: keep staged existing-text edits cleanly visible on page before saving!
      for (const te of pageEdits) {
        if (!te.normBbox) continue;
        const el = document.createElement('div');
        el.style.position = 'absolute';
        el.style.left = `${te.normBbox.x * 100}%`;
        el.style.top = `${te.normBbox.y * 100}%`;
        el.style.width = `${te.normBbox.w * 100}%`;
        el.style.height = `${te.normBbox.h * 100}%`;
        el.style.pointerEvents = 'none';
        appendPreviewEl(el, te);
        frag.appendChild(el);
      }
    }

    layer.appendChild(frag);
  }

  function refreshAllVisibleEditTextLayers() {
    document.querySelectorAll('#studioViewport .studio-page-box').forEach((boxEl) => {
      const pNo = Number(boxEl.dataset.vpage);
      if (pNo >= 1) renderPageEditTextLayer(boxEl, pNo);
    });
  }

  async function ensureVisiblePagesEditableText() {
    if (!state.pdfJsDoc) return;
    const pdfJs = await getPdfJs();
    const boxes = Array.from(document.querySelectorAll('#studioViewport .studio-page-box'));
    for (const boxEl of boxes) {
      const pNo = Number(boxEl.dataset.vpage);
      if (!pNo) continue;
      const pdfCanvas = boxEl.querySelector('.studio-pdf-canvas');
      if (!pdfCanvas) continue;
      const cached = state.pageTextBlocks.get(pNo);
      if (!cached || cached.zoom !== state.zoom || cached.rotation !== state.rotation) {
        const page = await state.pdfJsDoc.getPage(pNo);
        const vp = page.getViewport({ scale: state.zoom, rotation: (page.rotate + state.rotation) % 360 });
        const extracted = await extractEditableTextBlocks(pdfJs, page, vp, { pageIndex: pNo - 1, canvas: pdfCanvas });
        if (typeof page.cleanup === 'function') page.cleanup();
        state.pageTextBlocks.set(pNo, {
          blocks: extracted.blocks,
          isScannedPage: extracted.isScannedPage,
          zoom: state.zoom,
          rotation: state.rotation,
        });
      }
      renderPageEditTextLayer(boxEl, pNo);
    }
    syncEditTextPageStatus(state.pageNum);
  }

  function commitActiveTextDraft({ forceDelete = false } = {}) {
    if (!state.activeTextDraft) return;
    const draft = { ...state.activeTextDraft };
    if (forceDelete) {
      draft.deleted = true;
      draft.newText = '';
    } else {
      draft.deleted = String(draft.newText ?? '').trim().length === 0;
    }

    const overlaps = new Set(draft.mergedBlockIds || [draft.blockId]);
    state.textEdits = state.textEdits.filter((te) => {
      if (te.pageIndex !== draft.pageIndex) return true;
      const teIds = te.mergedBlockIds || [te.blockId];
      return !teIds.some((id) => overlaps.has(id));
    });
    state.textEditRedoStack = [];
    state.textEdits.push(draft);
    state.selectedTextBlock = null;
    state.activeTextDraft = null;
    syncEditTextFormUI();
    refreshAllVisibleEditTextLayers();
    syncHeaderAndActions();
    notify(draft.deleted ? 'Text marked for deletion on export.' : 'Existing text edit applied (preview updated).', 'success');
  }

  function renderStagedTextEditsList() {
    const mount = $('stEditTextList');
    if ($('stEditStagedCount')) $('stEditStagedCount').textContent = String(state.textEdits.length);
    if (!mount) return;
    if (!state.textEdits.length) {
      mount.innerHTML = `<div class="st-prop-note">No existing-text edits staged yet.</div>`;
      return;
    }
    mount.innerHTML = state.textEdits.map((te, idx) => (
      `<div class="st-et-item">` +
        `<div class="st-et-item-head">` +
          `<span class="st-et-item-tag${te.deleted ? ' is-del' : ''}">${te.deleted ? 'Deleted' : 'Replaced'}</span>` +
          `<span class="mono" style="font-size:10.5px;color:#64748b;">p.${te.pageIndex + 1}</span>` +
        `</div>` +
        `<div class="st-et-item-diff">` +
          `<del>${escHtml(String(te.originalText).slice(0, 64))}</del>` +
          (te.deleted ? '' : ` → <strong>${escHtml(String(te.newText).slice(0, 64))}</strong>`) +
        `</div>` +
        `<div class="st-et-item-actions">` +
          `<button type="button" data-et-reedit="${idx}">Edit</button>` +
          `<button type="button" data-et-remove="${idx}">Revert</button>` +
        `</div>` +
      `</div>`
    )).join('');
  }

  function createPagePlaceholderBox(pNo, estW, estH) {
    const box = document.createElement('div');
    box.className = 'studio-page-box';
    box.dataset.vpage = String(pNo);
    box.style.width = `${Math.round(estW)}px`;
    box.style.height = `${Math.round(estH)}px`;
    return box;
  }

  async function renderViewport() {
    const vpEl = $('studioViewport');
    if (!vpEl || !state.pdfJsDoc) return;
    cancelAllRenderTasks();
    if (state.pageObserver) { state.pageObserver.disconnect(); state.pageObserver = null; }
    state.renderSeq++;
    const seq = state.renderSeq;
    const docRef = state.pdfJsDoc;

    syncZoomUI();
    syncActiveThumb();
    syncHeaderAndActions();
    vpEl.innerHTML = '';

    const p1 = await docRef.getPage(Math.min(state.pageNum, state.total));
    const baseVp = p1.getViewport({ scale: state.zoom, rotation: (p1.rotate + state.rotation) % 360 });
    if (typeof p1.cleanup === 'function') p1.cleanup();

    if (state.viewMode === 'single') {
      const box = createPagePlaceholderBox(state.pageNum, baseVp.width, baseVp.height);
      vpEl.appendChild(box);
      await renderSinglePageBox(box, state.pageNum, docRef, seq);
      return;
    }

    const frag = document.createDocumentFragment();
    if (state.viewMode === 'dual') {
      const pairs = computeDualPagePairs(state.total);
      for (const pair of pairs) {
        const row = document.createElement('div');
        row.className = 'studio-spread-row';
        for (const pNo of pair) {
          row.appendChild(createPagePlaceholderBox(pNo, baseVp.width, baseVp.height));
        }
        frag.appendChild(row);
      }
    } else {
      for (let p = 1; p <= state.total; p++) {
        frag.appendChild(createPagePlaceholderBox(p, baseVp.width, baseVp.height));
      }
    }
    vpEl.appendChild(frag);

    state.pageObserver = new IntersectionObserver((entries) => {
      entries.forEach((ent) => {
        const pNo = Number(ent.target.dataset.vpage);
        if (ent.isIntersecting) {
          if (ent.target.dataset.rendered !== '1') {
            ent.target.dataset.rendered = '1';
            renderSinglePageBox(ent.target, pNo, docRef, seq).catch(() => {});
          }
          if (ent.intersectionRatio > 0.3 && state.pageNum !== pNo) {
            state.pageNum = pNo;
            syncActiveThumb();
          }
        }
      });
    }, { root: vpEl, rootMargin: '320px', threshold: [0.05, 0.35] });

    vpEl.querySelectorAll('.studio-page-box').forEach((b) => state.pageObserver.observe(b));
    const targetBox = vpEl.querySelector(`[data-vpage="${state.pageNum}"]`);
    if (targetBox) targetBox.scrollIntoView({ block: 'start' });
  }

  // --- Object Geometry Helpers (Selection, Hit-Testing, Drag-Move, Corner Resize, Eraser) ---
  function getAnnotationNormBounds(a, cssW = 600, cssH = 800) {
    if (!a) return { x: 0, y: 0, w: 0.05, h: 0.05 };
    if (a.type === 'path' && a.points?.length) {
      const xs = a.points.map((p) => p.x);
      const ys = a.points.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      return { x: minX, y: minY, w: Math.max(0.02, Math.max(...xs) - minX), h: Math.max(0.02, Math.max(...ys) - minY) };
    }
    if (a.type === 'polygon' && a.points?.length) {
      const xs = a.points.map((p) => p.x);
      const ys = a.points.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      return { x: minX, y: minY, w: Math.max(0.02, Math.max(...xs) - minX), h: Math.max(0.02, Math.max(...ys) - minY) };
    }
    if (a.type === 'line' || a.type === 'arrow' || a.type === 'underline' || a.type === 'strike' || a.type === 'squiggly' || a.type === 'measure') {
      const x1 = a.x1 ?? a.x ?? 0;
      const y1 = a.y1 ?? a.y ?? 0;
      const x2 = a.x2 ?? (x1 + (a.w || 0.1));
      const y2 = a.y2 ?? y1;
      const pad = 0.012;
      return {
        x: Math.min(x1, x2) - pad,
        y: Math.min(y1, y2) - pad,
        w: Math.max(0.03, Math.abs(x2 - x1) + pad * 2),
        h: Math.max(0.024, Math.abs(y2 - y1) + pad * 2),
      };
    }
    if (a.type === 'callout') {
      const bx = a.boxX ?? a.x ?? 0.2;
      const by = a.boxY ?? a.y ?? 0.2;
      const bw = a.boxW ?? a.w ?? 0.22;
      const bh = a.boxH ?? a.h ?? 0.07;
      return { x: bx, y: by, w: bw, h: bh };
    }
    if (a.type === 'comment') {
      return { x: a.x || 0, y: a.y || 0, w: Math.min(0.6, (168 * state.zoom) / Math.max(1, cssW)), h: Math.min(0.25, (28 * state.zoom) / Math.max(1, cssH)) };
    }
    if (a.type === 'stamp') {
      const estW = Math.min(0.6, ((String(a.text || 'APPROVED').length * 10 + 28) * state.zoom) / Math.max(1, cssW));
      const estH = Math.min(0.2, (32 * state.zoom) / Math.max(1, cssH));
      return { x: a.x || 0, y: a.y || 0, w: estW, h: estH };
    }
    if (a.type === 'text') {
      const lines = String(a.text || 'Text').split(/\r?\n/);
      const maxLen = Math.max(3, ...lines.map((l) => l.length));
      const sz = (Number(a.fontSize) || 14) * state.zoom;
      const estW = a.w ? a.w : Math.min(0.85, (maxLen * sz * 0.62 + 12) / Math.max(1, cssW));
      const estH = a.h ? a.h : Math.min(0.6, (lines.length * sz * (Number(a.lineHeight) || 1.3) + 8) / Math.max(1, cssH));
      return { x: a.x || 0, y: a.y || 0, w: Math.max(0.05, estW), h: Math.max(0.028, estH) };
    }
    return { x: a.x || 0, y: a.y || 0, w: Math.max(0.025, a.w || 0.08), h: Math.max(0.02, a.h || 0.05) };
  }

  function hitTestAnnotation(pageIndex, pt, cssW, cssH) {
    for (let i = state.annotations.length - 1; i >= 0; i--) {
      const a = state.annotations[i];
      if (a.pageIndex !== pageIndex) continue;
      const b = getAnnotationNormBounds(a, cssW, cssH);
      const pad = 0.008;
      if (pt.x >= b.x - pad && pt.x <= b.x + b.w + pad && pt.y >= b.y - pad && pt.y <= b.y + b.h + pad) {
        return i;
      }
    }
    return -1;
  }

  function moveAnnotationBy(a, dx, dy) {
    if (!a) return;
    if (a.type === 'path' || a.type === 'polygon') {
      a.points = (a.points || []).map((p) => ({ x: Math.max(0, Math.min(1, p.x + dx)), y: Math.max(0, Math.min(1, p.y + dy)) }));
    } else if (a.type === 'line' || a.type === 'arrow' || a.type === 'underline' || a.type === 'strike' || a.type === 'squiggly' || a.type === 'measure') {
      a.x1 = Math.max(0, Math.min(1, (a.x1 ?? a.x ?? 0) + dx));
      a.y1 = Math.max(0, Math.min(1, (a.y1 ?? a.y ?? 0) + dy));
      a.x2 = Math.max(0, Math.min(1, (a.x2 ?? 0.2) + dx));
      a.y2 = Math.max(0, Math.min(1, (a.y2 ?? 0.2) + dy));
    } else if (a.type === 'callout') {
      a.boxX = Math.max(0, Math.min(0.95, (a.boxX ?? a.x ?? 0.2) + dx));
      a.boxY = Math.max(0, Math.min(0.95, (a.boxY ?? a.y ?? 0.2) + dy));
      a.targetX = Math.max(0, Math.min(1, (a.targetX ?? a.boxX) + dx));
      a.targetY = Math.max(0, Math.min(1, (a.targetY ?? a.boxY) + dy));
    } else {
      a.x = Math.max(0, Math.min(0.96, (a.x || 0) + dx));
      a.y = Math.max(0, Math.min(0.96, (a.y || 0) + dy));
    }
  }

  function buildHexagonPoints(x, y, w, h) {
    return [
      { x: x + w * 0.25, y },
      { x: x + w * 0.75, y },
      { x: x + w, y: y + h * 0.5 },
      { x: x + w * 0.75, y: y + h },
      { x: x + w * 0.25, y: y + h },
      { x, y: y + h * 0.5 },
    ];
  }

  function computeMeasurementLabel(x1, y1, x2, y2, unit = 'mm') {
    const dxPt = (x2 - x1) * (state.pageWidthPt || 595);
    const dyPt = (y2 - y1) * (state.pageHeightPt || 842);
    const distPt = Math.hypot(dxPt, dyPt);
    if (unit === 'in') return `${(distPt / 72).toFixed(2)} in`;
    if (unit === 'pt') return `${distPt.toFixed(1)} pt`;
    return `${(distPt * 0.352778).toFixed(1)} mm`;
  }

  function drawArrowHead(ctx, x1, y1, x2, y2, headLen) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  }

  function drawCloudRect(ctx, x, y, w, h, zoom) {
    const r = Math.max(5, Math.min(12, Math.min(w, h) / 4)) * Math.max(0.7, zoom * 0.8);
    const pts = [];
    const addEdge = (ax, ay, bx, by) => {
      const len = Math.hypot(bx - ax, by - ay);
      const bumps = Math.max(2, Math.round(len / (r * 1.65)));
      const nx = -(by - ay) / Math.max(1, len);
      const ny = (bx - ax) / Math.max(1, len);
      for (let i = 0; i < bumps; i++) {
        const t0 = i / bumps;
        const t1 = (i + 1) / bumps;
        const tm = (t0 + t1) / 2;
        const sx = ax + (bx - ax) * t0;
        const sy = ay + (by - ay) * t0;
        const ex = ax + (bx - ax) * t1;
        const ey = ay + (by - ay) * t1;
        const cx = ax + (bx - ax) * tm + nx * r * 0.9;
        const cy = ay + (by - ay) * tm + ny * r * 0.9;
        pts.push({ sx, sy, cx, cy, ex, ey });
      }
    };
    addEdge(x, y, x + w, y);
    addEdge(x + w, y, x + w, y + h);
    addEdge(x + w, y + h, x, y + h);
    addEdge(x, y + h, x, y);
    if (!pts.length) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].sx, pts[0].sy);
    pts.forEach((p) => ctx.quadraticCurveTo(p.cx, p.cy, p.ex, p.ey));
    ctx.closePath();
  }

  // --- Overlay Drawing & Normalized Coordinate Alignment ---
  function redrawPageOverlay(canvas, pageIndex, previewAnn = null, previewRed = null) {
    if (!canvas) return;
    const dpr = Number(canvas.dataset.dpr) || 1;
    const cssW = Number(canvas.dataset.cssW) || canvas.width / dpr;
    const cssH = Number(canvas.dataset.cssH) || canvas.height / dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // 1. Visual annotations
    const anns = state.annotations
      .map((a, globalIdx) => ({ a, globalIdx }))
      .filter((x) => x.a.pageIndex === pageIndex);
    if (previewAnn && previewAnn.pageIndex === pageIndex) anns.push({ a: previewAnn, globalIdx: -1 });

    for (const { a, globalIdx } of anns) {
      const px = (a.x || 0) * cssW;
      const py = (a.y || 0) * cssH;
      const pw = (a.w || 0) * cssW;
      const ph = (a.h || 0) * cssH;
      ctx.save();
      ctx.strokeStyle = a.color || '#1d4ed8';
      ctx.fillStyle = a.color || '#1d4ed8';
      ctx.lineWidth = (Number(a.strokeWidth) || 2.2) * Math.max(0.75, state.zoom);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (a.opacity !== undefined && a.type !== 'highlight') {
        ctx.globalAlpha = Math.max(0.1, Math.min(1, Number(a.opacity)));
      }

      if (a.type === 'highlight') {
        ctx.globalAlpha = Number(a.opacity ?? 0.35);
        ctx.fillRect(px, py, pw, ph);
      } else if (a.type === 'rect') {
        if (a.fillColor) {
          ctx.save();
          ctx.fillStyle = a.fillColor;
          ctx.globalAlpha = Number(a.fillOpacity ?? 0.2);
          ctx.fillRect(px, py, pw, ph);
          ctx.restore();
        }
        ctx.strokeRect(px, py, pw, ph);
      } else if (a.type === 'circle') {
        ctx.beginPath();
        ctx.ellipse(px + pw / 2, py + ph / 2, Math.max(1, Math.abs(pw / 2)), Math.max(1, Math.abs(ph / 2)), 0, 0, Math.PI * 2);
        if (a.fillColor) {
          ctx.save();
          ctx.fillStyle = a.fillColor;
          ctx.globalAlpha = Number(a.fillOpacity ?? 0.2);
          ctx.fill();
          ctx.restore();
        }
        ctx.stroke();
      } else if (a.type === 'cloud') {
        drawCloudRect(ctx, px, py, Math.max(12, pw), Math.max(12, ph), state.zoom);
        if (a.fillColor) {
          ctx.save();
          ctx.fillStyle = a.fillColor;
          ctx.globalAlpha = Number(a.fillOpacity ?? 0.18);
          ctx.fill();
          ctx.restore();
        }
        ctx.stroke();
      } else if (a.type === 'polygon' && a.points?.length >= 3) {
        ctx.beginPath();
        ctx.moveTo(a.points[0].x * cssW, a.points[0].y * cssH);
        for (let i = 1; i < a.points.length; i++) ctx.lineTo(a.points[i].x * cssW, a.points[i].y * cssH);
        ctx.closePath();
        if (a.fillColor) {
          ctx.save();
          ctx.fillStyle = a.fillColor;
          ctx.globalAlpha = Number(a.fillOpacity ?? 0.2);
          ctx.fill();
          ctx.restore();
        }
        ctx.stroke();
      } else if (a.type === 'arrow') {
        const x1 = (a.x1 ?? a.x) * cssW;
        const y1 = (a.y1 ?? a.y) * cssH;
        const x2 = (a.x2 ?? (a.x + a.w)) * cssW;
        const y2 = (a.y2 ?? a.y) * cssH;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        drawArrowHead(ctx, x1, y1, x2, y2, Math.max(9, (Number(a.strokeWidth) || 2.2) * 4.5 * state.zoom));
      } else if (a.type === 'callout') {
        const tx = (a.targetX ?? a.x ?? 0.15) * cssW;
        const ty = (a.targetY ?? a.y ?? 0.15) * cssH;
        const bx = (a.boxX ?? 0.25) * cssW;
        const by = (a.boxY ?? 0.12) * cssH;
        const bw = Math.max(84 * state.zoom, (a.boxW ?? 0.22) * cssW);
        const bh = Math.max(30 * state.zoom, (a.boxH ?? 0.065) * cssH);
        const ax = bx < tx ? bx + bw : bx;
        const ay = by + bh / 2;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        drawArrowHead(ctx, ax, ay, tx, ty, Math.max(8, 10 * state.zoom));
        ctx.save();
        ctx.fillStyle = a.fillColor || '#fef3c7';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.fillStyle = '#0f172a';
        const sz = Math.max(9, Math.round((Number(a.fontSize) || 11) * state.zoom));
        ctx.font = `600 ${sz}px "Plus Jakarta Sans",sans-serif`;
        ctx.fillText(String(a.text || 'Callout').slice(0, 42), bx + 6 * state.zoom, by + sz + 5 * state.zoom);
        ctx.restore();
      } else if (a.type === 'measure') {
        const x1 = (a.x1 ?? 0.1) * cssW;
        const y1 = (a.y1 ?? 0.1) * cssH;
        const x2 = (a.x2 ?? 0.3) * cssW;
        const y2 = (a.y2 ?? 0.1) * cssH;
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const perp = angle + Math.PI / 2;
        const tick = 7 * state.zoom;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.moveTo(x1 - Math.cos(perp) * tick, y1 - Math.sin(perp) * tick);
        ctx.lineTo(x1 + Math.cos(perp) * tick, y1 + Math.sin(perp) * tick);
        ctx.moveTo(x2 - Math.cos(perp) * tick, y2 - Math.sin(perp) * tick);
        ctx.lineTo(x2 + Math.cos(perp) * tick, y2 + Math.sin(perp) * tick);
        ctx.stroke();
        const lbl = a.label || computeMeasurementLabel(a.x1 ?? 0.1, a.y1 ?? 0.1, a.x2 ?? 0.3, a.y2 ?? 0.1, a.unit || 'mm');
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const sz = Math.max(9, Math.round(10.5 * state.zoom));
        ctx.font = `700 ${sz}px "JetBrains Mono",monospace`;
        const tw = ctx.measureText(lbl).width + 10;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(mx - tw / 2, my - sz - 5, tw, sz + 6);
        ctx.strokeRect(mx - tw / 2, my - sz - 5, tw, sz + 6);
        ctx.fillStyle = a.color || '#0284c7';
        ctx.textAlign = 'center';
        ctx.fillText(lbl, mx, my - 3);
      } else if (a.type === 'line' || a.type === 'underline' || a.type === 'strike') {
        ctx.beginPath();
        ctx.moveTo((a.x1 ?? a.x) * cssW, (a.y1 ?? a.y) * cssH);
        ctx.lineTo((a.x2 ?? (a.x + a.w)) * cssW, (a.y2 ?? a.y) * cssH);
        ctx.stroke();
      } else if (a.type === 'squiggly') {
        const x1 = (a.x1 ?? a.x) * cssW;
        const y1 = (a.y1 ?? a.y) * cssH;
        const x2 = (a.x2 ?? (a.x + a.w)) * cssW;
        const sX = Math.min(x1, x2);
        const eX = Math.max(x1, x2);
        const step = Math.max(3, 4.5 * state.zoom);
        const amp = Math.max(1.8, 2.4 * state.zoom);
        ctx.beginPath();
        ctx.moveTo(sX, y1);
        let dir = 1;
        for (let cx = sX + step; cx <= eX + step * 0.5; cx += step) {
          ctx.lineTo(Math.min(cx, eX), y1 + dir * amp);
          dir *= -1;
        }
        ctx.stroke();
      } else if (a.type === 'link') {
        ctx.save();
        ctx.fillStyle = 'rgba(37, 99, 235, 0.1)';
        ctx.strokeStyle = a.color || '#2563eb';
        ctx.lineWidth = Math.max(1, 1.3 * state.zoom);
        ctx.setLineDash([4, 3]);
        ctx.fillRect(px, py, Math.max(16, pw), Math.max(14, ph));
        ctx.strokeRect(px, py, Math.max(16, pw), Math.max(14, ph));
        ctx.setLineDash([]);
        ctx.fillStyle = '#1d4ed8';
        ctx.font = `600 ${Math.max(8, Math.round(9.5 * state.zoom))}px "JetBrains Mono",monospace`;
        const linkLbl = a.linkKind === 'page' ? `→ Page ${a.targetPage || 1}` : String(a.url || 'https://').slice(0, 32);
        ctx.fillText(linkLbl, px + 4, py + Math.max(12, ph) - 4);
        ctx.restore();
      } else if (a.type === 'path' && a.points?.length > 1) {
        ctx.beginPath();
        ctx.moveTo(a.points[0].x * cssW, a.points[0].y * cssH);
        for (let i = 1; i < a.points.length; i++) ctx.lineTo(a.points[i].x * cssW, a.points[i].y * cssH);
        ctx.stroke();
      } else if (a.type === 'text') {
        const cssFam = a.fontFamily === 'times' ? 'Georgia,serif' : a.fontFamily === 'courier' ? '"JetBrains Mono",monospace' : '"Plus Jakarta Sans",sans-serif';
        const szPx = Math.max(8, Math.round((Number(a.fontSize) || 14) * state.zoom));
        const lh = Number(a.lineHeight) || 1.32;
        ctx.font = `${a.italic ? 'italic ' : ''}${a.bold ? '700' : '500'} ${szPx}px ${cssFam}`;
        const lines = String(a.text || 'Text').split(/\r?\n/);
        const maxTw = Math.max(24, ...lines.map((ln) => ctx.measureText(ln).width));
        const boxW = a.w ? Math.max(maxTw + 8, pw) : maxTw + 10;
        const boxH = lines.length * szPx * lh + 6;
        if (a.bgColor) {
          ctx.save();
          ctx.fillStyle = a.bgColor;
          ctx.fillRect(px - 3, py, boxW, boxH);
          ctx.restore();
        }
        if (a.borderColor) {
          ctx.save();
          ctx.strokeStyle = a.borderColor;
          ctx.lineWidth = Math.max(1, (Number(a.borderWidth) || 1) * state.zoom);
          ctx.strokeRect(px - 3, py, boxW, boxH);
          ctx.restore();
        }
        ctx.fillStyle = a.color || '#0f172a';
        ctx.textAlign = a.align === 'justify' ? 'left' : (a.align || 'left');
        lines.forEach((ln, idx) => {
          const ly = py + szPx + idx * szPx * lh;
          ctx.fillText(ln, px, ly);
          const tw = ctx.measureText(ln).width;
          if (a.underline) {
            ctx.beginPath();
            ctx.lineWidth = Math.max(1, szPx * 0.07);
            ctx.moveTo(px, ly + 2);
            ctx.lineTo(px + tw, ly + 2);
            ctx.stroke();
          }
          if (a.strikethrough) {
            ctx.beginPath();
            ctx.lineWidth = Math.max(1, szPx * 0.07);
            ctx.moveTo(px, ly - szPx * 0.3);
            ctx.lineTo(px + tw, ly - szPx * 0.3);
            ctx.stroke();
          }
        });
      } else if (a.type === 'comment') {
        const bw = Math.round(168 * state.zoom);
        const bh = Math.round(28 * state.zoom);
        ctx.fillStyle = '#fef9c3';
        ctx.strokeStyle = '#ca8a04';
        ctx.lineWidth = Math.max(1, state.zoom);
        ctx.fillRect(px, py, bw, bh);
        ctx.strokeRect(px, py, bw, bh);
        ctx.fillStyle = '#713f12';
        ctx.font = `600 ${Math.max(9, Math.round(11 * state.zoom))}px "Plus Jakarta Sans",sans-serif`;
        ctx.fillText(String(a.text || 'Comment').slice(0, 28), px + 8 * state.zoom, py + 18 * state.zoom);
      } else if (a.type === 'stamp') {
        const label = String(a.text || 'APPROVED').toUpperCase();
        const sz = Math.max(10, Math.round(16 * state.zoom));
        ctx.font = `800 ${sz}px "Plus Jakarta Sans",sans-serif`;
        const tw = ctx.measureText(label).width;
        const bw = tw + 24 * state.zoom;
        const bh = Math.round(30 * state.zoom);
        ctx.lineWidth = Math.max(1.5, 2.2 * state.zoom);
        ctx.strokeRect(px, py, bw, bh);
        ctx.fillText(label, px + 12 * state.zoom, py + bh - 8 * state.zoom);
      } else if (a.type === 'image' && a._imgEl) {
        const rot = Number(a.rotation) || 0;
        const sx = a.flipH ? -1 : 1;
        const sy = a.flipV ? -1 : 1;
        ctx.translate(px + pw / 2, py + ph / 2);
        if (rot) ctx.rotate((rot * Math.PI) / 180);
        if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
        ctx.drawImage(a._imgEl, -pw / 2, -ph / 2, pw, ph);
      }
      ctx.restore();

      // Selection bounding box & corner resize handle when selected
      if (globalIdx >= 0 && globalIdx === state.selectedAnnIndex) {
        const b = getAnnotationNormBounds(a, cssW, cssH);
        const bx = b.x * cssW;
        const by = b.y * cssH;
        const bw = b.w * cssW;
        const bh = b.h * cssH;
        ctx.save();
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(bx - 2, by - 2, bw + 4, bh + 4);
        ctx.setLineDash([]);
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(bx + bw - 3, by + bh - 3, 9, 9);
        ctx.restore();
      }
    }

    // 2. Redaction preview boxes
    const reds = state.redactionBoxes.filter((b) => b.pageIndex === pageIndex);
    if (previewRed && previewRed.pageIndex === pageIndex) reds.push(previewRed);
    for (const b of reds) {
      const rx = b.x * cssW;
      const ry = b.y * cssH;
      const rw = b.w * cssW;
      const rh = b.h * cssH;
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }
  }

  function redrawAllVisibleOverlays() {
    document.querySelectorAll('#studioViewport .studio-annot-canvas').forEach((c) => {
      const pNo = Number(c.dataset.apage);
      if (pNo >= 1) redrawPageOverlay(c, pNo - 1);
    });
    syncHeaderAndActions();
  }

  function getNormPt(canvas, e) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    };
  }

  function readActiveStrokeOptions() {
    if (state.tool === 'highlight') {
      return {
        color: $('stHiColor')?.value || '#facc15',
        opacity: (Number($('stHiOpacity')?.value) || 35) / 100,
      };
    }
    if (state.tool === 'shapes') {
      const fillOn = Boolean($('stShapeFillChk')?.checked);
      return {
        color: $('stShapeStrokeColor')?.value || '#1d4ed8',
        strokeWidth: Number($('stShapeStrokeWidth')?.value) || 2.2,
        fillColor: fillOn ? ($('stShapeFillColor')?.value || '#dbeafe') : '',
        fillOpacity: 0.25,
      };
    }
    if (state.tool === 'callout') {
      return {
        color: $('stCalloutColor')?.value || '#d97706',
        fillColor: $('stCalloutBg')?.value || '#fef3c7',
        text: ($('stCalloutText')?.value || '').trim() || 'Callout note',
        fontSize: 11,
        strokeWidth: 1.8,
      };
    }
    if (state.tool === 'measure') {
      return {
        color: $('stMeasureColor')?.value || '#0284c7',
        unit: $('stMeasureUnit')?.value || 'mm',
        strokeWidth: 1.6,
      };
    }
    if (state.tool === 'link') {
      const kind = $('stLinkKind')?.value || 'url';
      if (kind === 'page') {
        const targetPage = Math.max(1, Math.min(state.total || 1, Number($('stLinkTargetPage')?.value) || 1));
        return { color: '#2563eb', linkKind: 'page', targetPage };
      }
      return {
        color: '#2563eb',
        linkKind: 'url',
        url: ($('stLinkUrl')?.value || '').trim() || 'https://example.com',
      };
    }
    return {
      color: $('stDrawColor')?.value || (state.tool === 'strike' || state.tool === 'squiggly' ? '#dc2626' : '#1d4ed8'),
      strokeWidth: Number($('stDrawWidth')?.value) || 2.4,
    };
  }

  function attachOverlayPointerHandlers(canvas, pNo) {
    const pageIndex = pNo - 1;
    let activePtrId = null;
    let startPt = null;
    let lastDragPt = null;
    let dragMode = ''; // '' | 'move' | 'resize'
    let currentPts = [];

    canvas.addEventListener('contextmenu', (e) => {
      if (!state.bytes) return;
      e.preventDefault();
      state.pageNum = pNo;
      const cssW = Number(canvas.dataset.cssW) || 600;
      const cssH = Number(canvas.dataset.cssH) || 800;
      const pt = getNormPt(canvas, e);
      const hit = hitTestAnnotation(pageIndex, pt, cssW, cssH);
      if (hit >= 0) {
        state.selectedAnnIndex = hit;
        redrawPageOverlay(canvas, pageIndex);
        syncSelectedObjectUI();
      }
      const menu = $('stContextMenu');
      if (!menu) return;
      const hasObj = state.selectedAnnIndex >= 0 && state.annotations[state.selectedAnnIndex]?.pageIndex === pageIndex;
      menu.querySelectorAll('[data-ctx-obj]').forEach((el) => { el.disabled = !hasObj; });
      menu.classList.remove('hidden');
      const mw = menu.offsetWidth || 180;
      const mh = menu.offsetHeight || 200;
      const left = Math.max(8, Math.min(window.innerWidth - mw - 8, e.clientX));
      const top = Math.max(8, Math.min(window.innerHeight - mh - 8, e.clientY));
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
    });

    canvas.addEventListener('pointerdown', (e) => {
      $('stContextMenu')?.classList.add('hidden');
      if (!EDITING_TOOLS.has(state.tool) || state.tool === 'page-tools') return;
      if (activePtrId !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      state.pageNum = pNo;
      syncActiveThumb();

      const pt = getNormPt(canvas, e);
      const cssW = Number(canvas.dataset.cssW) || 600;
      const cssH = Number(canvas.dataset.cssH) || 800;

      // Annotation Eraser tool
      if (state.tool === 'eraser') {
        const hit = hitTestAnnotation(pageIndex, pt, cssW, cssH);
        if (hit >= 0) {
          const [removed] = state.annotations.splice(hit, 1);
          if (removed) state.redoStack.push(removed);
          if (state.selectedAnnIndex === hit) state.selectedAnnIndex = -1;
          else if (state.selectedAnnIndex > hit) state.selectedAnnIndex--;
          redrawPageOverlay(canvas, pageIndex);
          syncHeaderAndActions();
        }
        activePtrId = e.pointerId;
        try { canvas.setPointerCapture(e.pointerId); } catch {}
        startPt = pt;
        return;
      }

      // Object Select / Move / Resize tool
      if (state.tool === 'object-select') {
        if (state.selectedAnnIndex >= 0 && state.annotations[state.selectedAnnIndex]?.pageIndex === pageIndex) {
          const sel = state.annotations[state.selectedAnnIndex];
          const b = getAnnotationNormBounds(sel, cssW, cssH);
          const nearHandle = Math.abs(pt.x - (b.x + b.w)) < 0.028 && Math.abs(pt.y - (b.y + b.h)) < 0.028;
          if (nearHandle && (sel.type === 'rect' || sel.type === 'circle' || sel.type === 'cloud' || sel.type === 'highlight' || sel.type === 'image' || sel.type === 'link' || sel.type === 'callout')) {
            dragMode = 'resize';
            activePtrId = e.pointerId;
            try { canvas.setPointerCapture(e.pointerId); } catch {}
            startPt = pt;
            lastDragPt = pt;
            return;
          }
        }
        const hit = hitTestAnnotation(pageIndex, pt, cssW, cssH);
        state.selectedAnnIndex = hit;
        syncSelectedObjectUI();
        redrawPageOverlay(canvas, pageIndex);
        if (hit >= 0) {
          dragMode = 'move';
          activePtrId = e.pointerId;
          try { canvas.setPointerCapture(e.pointerId); } catch {}
          startPt = pt;
          lastDragPt = pt;
        }
        return;
      }

      // Single-click placement tools
      if (state.tool === 'text') {
        const txt = ($('stTextVal')?.value || '').trim() || 'Text annotation';
        const bgOn = Boolean($('stTextBgChk')?.checked);
        const borderOn = Boolean($('stTextBorderChk')?.checked);
        state.redoStack = [];
        state.annotations.push({
          pageIndex,
          type: 'text',
          x: pt.x,
          y: pt.y,
          text: txt,
          color: $('stTextColor')?.value || '#0f172a',
          fontSize: Math.max(8, Math.min(72, Number($('stTextSize')?.value) || 14)),
          fontFamily: $('stTextFont')?.value || 'helvetica',
          align: $('stTextAlign')?.value || 'left',
          bold: Boolean($('stTextBold')?.checked),
          italic: Boolean($('stTextItalic')?.checked),
          underline: Boolean($('stTextUnderline')?.checked),
          strikethrough: Boolean($('stTextStrike')?.checked),
          lineHeight: Number($('stTextLineHeight')?.value) || 1.32,
          bgColor: bgOn ? ($('stTextBgColor')?.value || '#fef9c3') : '',
          borderColor: borderOn ? ($('stTextBorderColor')?.value || '#1d4ed8') : '',
          borderWidth: borderOn ? 1 : 0,
        });
        state.selectedAnnIndex = state.annotations.length - 1;
        redrawPageOverlay(canvas, pageIndex);
        syncHeaderAndActions();
        return;
      }
      if (state.tool === 'comment') {
        const txt = ($('stCommentVal')?.value || '').trim() || 'Review comment';
        state.redoStack = [];
        state.annotations.push({ pageIndex, type: 'comment', x: pt.x, y: pt.y, text: txt });
        state.selectedAnnIndex = state.annotations.length - 1;
        redrawPageOverlay(canvas, pageIndex);
        syncHeaderAndActions();
        return;
      }
      if (state.tool === 'stamp') {
        const custom = ($('stStampCustom')?.value || '').trim();
        const label = custom || $('stStampPreset')?.value || 'APPROVED';
        state.redoStack = [];
        state.annotations.push({
          pageIndex,
          type: 'stamp',
          x: pt.x,
          y: pt.y,
          text: label,
          color: $('stStampColor')?.value || '#dc2626',
        });
        state.selectedAnnIndex = state.annotations.length - 1;
        redrawPageOverlay(canvas, pageIndex);
        syncHeaderAndActions();
        return;
      }
      if (state.tool === 'image' || state.tool === 'sign') {
        if (!state.pendingImg) {
          state.rightOpen = true;
          syncAppShellClasses();
          notify(state.tool === 'sign' ? 'Draw, type, or upload your signature in the right panel and click "Ready to Place" first.' : 'Choose an image in the right panel first.', 'warning');
          return;
        }
        const pctW = Math.max(0.06, Math.min(0.75, (Number(state.tool === 'sign' ? $('stSigWidth')?.value : $('stImgWidth')?.value) || 24) / 100));
        const pctH = (pctW * cssW) / (Math.max(0.1, state.pendingImg.aspect) * cssH);
        const rot = state.tool === 'image' ? Number($('stImgRot')?.value || 0) : 0;
        const op = state.tool === 'image' ? (Number($('stImgOpacity')?.value || 100) / 100) : 1;
        const flipH = state.tool === 'image' ? Boolean($('stImgFlipH')?.checked) : false;
        const flipV = state.tool === 'image' ? Boolean($('stImgFlipV')?.checked) : false;
        state.redoStack = [];
        state.annotations.push({
          pageIndex,
          type: 'image',
          x: Math.max(0, Math.min(1 - pctW, pt.x - pctW / 2)),
          y: Math.max(0, Math.min(1 - pctH, pt.y - pctH / 2)),
          w: pctW,
          h: pctH,
          rotation: rot,
          opacity: op,
          flipH,
          flipV,
          imageBytes: state.pendingImg.bytes,
          imageMime: state.pendingImg.mime,
          _imgEl: state.pendingImg.img,
        });
        state.selectedAnnIndex = state.annotations.length - 1;
        redrawPageOverlay(canvas, pageIndex);
        syncHeaderAndActions();
        return;
      }

      // Drag tools: draw, highlight, underline, strike, squiggly, shapes, callout, measure, link, redact
      activePtrId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      startPt = pt;
      currentPts = [pt];
    });

    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePtrId || !startPt) return;
      e.preventDefault();
      const pt = getNormPt(canvas, e);
      const cssW = Number(canvas.dataset.cssW) || 600;
      const cssH = Number(canvas.dataset.cssH) || 800;

      if (state.tool === 'eraser') {
        const hit = hitTestAnnotation(pageIndex, pt, cssW, cssH);
        if (hit >= 0) {
          const [removed] = state.annotations.splice(hit, 1);
          if (removed) state.redoStack.push(removed);
          state.selectedAnnIndex = -1;
          redrawPageOverlay(canvas, pageIndex);
          syncHeaderAndActions();
        }
        return;
      }

      if (state.tool === 'object-select' && state.selectedAnnIndex >= 0 && lastDragPt) {
        const sel = state.annotations[state.selectedAnnIndex];
        if (!sel) return;
        const dx = pt.x - lastDragPt.x;
        const dy = pt.y - lastDragPt.y;
        lastDragPt = pt;
        if (dragMode === 'move') {
          moveAnnotationBy(sel, dx, dy);
        } else if (dragMode === 'resize') {
          if (sel.type === 'callout') {
            sel.boxW = Math.max(0.08, (sel.boxW || 0.22) + dx);
            sel.boxH = Math.max(0.035, (sel.boxH || 0.065) + dy);
          } else {
            sel.w = Math.max(0.03, (sel.w || 0.1) + dx);
            sel.h = Math.max(0.02, (sel.h || 0.05) + dy);
          }
        }
        redrawPageOverlay(canvas, pageIndex);
        return;
      }

      if (state.tool === 'redact') {
        redrawPageOverlay(canvas, pageIndex, null, {
          pageIndex,
          x: Math.min(startPt.x, pt.x),
          y: Math.min(startPt.y, pt.y),
          w: Math.abs(pt.x - startPt.x),
          h: Math.abs(pt.y - startPt.y),
        });
        return;
      }

      const opts = readActiveStrokeOptions();
      if (state.tool === 'draw') {
        currentPts.push(pt);
        redrawPageOverlay(canvas, pageIndex, { pageIndex, type: 'path', points: currentPts, ...opts });
      } else if (state.tool === 'callout') {
        redrawPageOverlay(canvas, pageIndex, {
          pageIndex,
          type: 'callout',
          targetX: startPt.x,
          targetY: startPt.y,
          boxX: Math.max(0.02, Math.min(0.75, pt.x)),
          boxY: Math.max(0.02, Math.min(0.9, pt.y - 0.03)),
          boxW: 0.22,
          boxH: 0.065,
          ...opts,
        });
      } else if (state.tool === 'measure') {
        redrawPageOverlay(canvas, pageIndex, {
          pageIndex,
          type: 'measure',
          x1: startPt.x,
          y1: startPt.y,
          x2: pt.x,
          y2: pt.y,
          label: computeMeasurementLabel(startPt.x, startPt.y, pt.x, pt.y, opts.unit),
          ...opts,
        });
      } else if (state.tool === 'underline' || state.tool === 'strike' || state.tool === 'squiggly' || (state.tool === 'shapes' && (state.shapeType === 'line' || state.shapeType === 'arrow'))) {
        const horiz = state.tool === 'underline' || state.tool === 'strike' || state.tool === 'squiggly';
        const t = state.tool === 'shapes' ? state.shapeType : state.tool;
        redrawPageOverlay(canvas, pageIndex, {
          pageIndex,
          type: t,
          x1: startPt.x,
          y1: startPt.y,
          x2: pt.x,
          y2: horiz ? startPt.y : pt.y,
          ...opts,
        });
      } else if (state.tool === 'shapes' && state.shapeType === 'polygon') {
        const rx = Math.min(startPt.x, pt.x);
        const ry = Math.min(startPt.y, pt.y);
        const rw = Math.abs(pt.x - startPt.x);
        const rh = Math.abs(pt.y - startPt.y);
        redrawPageOverlay(canvas, pageIndex, {
          pageIndex,
          type: 'polygon',
          points: buildHexagonPoints(rx, ry, rw, rh),
          ...opts,
        });
      } else {
        const t = state.tool === 'shapes' ? state.shapeType : state.tool;
        redrawPageOverlay(canvas, pageIndex, {
          pageIndex,
          type: t,
          x: Math.min(startPt.x, pt.x),
          y: Math.min(startPt.y, pt.y),
          w: Math.abs(pt.x - startPt.x),
          h: Math.abs(pt.y - startPt.y),
          ...opts,
        });
      }
    });

    function endDrag(e, commit) {
      if (e.pointerId !== activePtrId) return;
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
      activePtrId = null;
      if (state.tool === 'object-select' || state.tool === 'eraser') {
        dragMode = '';
        startPt = null;
        lastDragPt = null;
        redrawPageOverlay(canvas, pageIndex);
        syncHeaderAndActions();
        return;
      }
      if (commit && startPt) {
        const pt = getNormPt(canvas, e);
        if (state.tool === 'redact') {
          const w = Math.abs(pt.x - startPt.x);
          const h = Math.abs(pt.y - startPt.y);
          if (w > 0.008 && h > 0.008) {
            state.redactionBoxes.push({ pageIndex, x: Math.min(startPt.x, pt.x), y: Math.min(startPt.y, pt.y), w, h });
          }
        } else {
          const opts = readActiveStrokeOptions();
          if (state.tool === 'draw' && currentPts.length > 1) {
            state.redoStack = [];
            state.annotations.push({ pageIndex, type: 'path', points: currentPts.slice(), ...opts });
          } else if (state.tool === 'callout') {
            state.redoStack = [];
            state.annotations.push({
              pageIndex,
              type: 'callout',
              targetX: startPt.x,
              targetY: startPt.y,
              boxX: Math.max(0.02, Math.min(0.75, pt.x)),
              boxY: Math.max(0.02, Math.min(0.9, pt.y - 0.03)),
              boxW: 0.22,
              boxH: 0.065,
              ...opts,
            });
          } else if (state.tool === 'measure' && Math.hypot(pt.x - startPt.x, pt.y - startPt.y) > 0.008) {
            state.redoStack = [];
            state.annotations.push({
              pageIndex,
              type: 'measure',
              x1: startPt.x,
              y1: startPt.y,
              x2: pt.x,
              y2: pt.y,
              label: computeMeasurementLabel(startPt.x, startPt.y, pt.x, pt.y, opts.unit),
              ...opts,
            });
          } else if (state.tool === 'underline' || state.tool === 'strike' || state.tool === 'squiggly' || (state.tool === 'shapes' && (state.shapeType === 'line' || state.shapeType === 'arrow'))) {
            if (Math.hypot(pt.x - startPt.x, pt.y - startPt.y) > 0.006) {
              const horiz = state.tool === 'underline' || state.tool === 'strike' || state.tool === 'squiggly';
              const t = state.tool === 'shapes' ? state.shapeType : state.tool;
              state.redoStack = [];
              state.annotations.push({
                pageIndex,
                type: t,
                x1: startPt.x,
                y1: startPt.y,
                x2: pt.x,
                y2: horiz ? startPt.y : pt.y,
                ...opts,
              });
            }
          } else if (state.tool === 'shapes' && state.shapeType === 'polygon' && (Math.abs(pt.x - startPt.x) > 0.008 || Math.abs(pt.y - startPt.y) > 0.008)) {
            const rx = Math.min(startPt.x, pt.x);
            const ry = Math.min(startPt.y, pt.y);
            const rw = Math.abs(pt.x - startPt.x);
            const rh = Math.abs(pt.y - startPt.y);
            state.redoStack = [];
            state.annotations.push({
              pageIndex,
              type: 'polygon',
              points: buildHexagonPoints(rx, ry, rw, rh),
              ...opts,
            });
          } else if (Math.abs(pt.x - startPt.x) > 0.005 || Math.abs(pt.y - startPt.y) > 0.005) {
            const t = state.tool === 'shapes' ? state.shapeType : state.tool;
            state.redoStack = [];
            state.annotations.push({
              pageIndex,
              type: t,
              x: Math.min(startPt.x, pt.x),
              y: Math.min(startPt.y, pt.y),
              w: Math.abs(pt.x - startPt.x),
              h: Math.abs(pt.y - startPt.y),
              ...opts,
            });
          }
          state.selectedAnnIndex = state.annotations.length - 1;
        }
      }
      startPt = null;
      lastDragPt = null;
      dragMode = '';
      currentPts = [];
      redrawPageOverlay(canvas, pageIndex);
      syncHeaderAndActions();
    }

    canvas.addEventListener('pointerup', (e) => endDrag(e, true));
    canvas.addEventListener('pointercancel', (e) => endDrag(e, false));
  }

  // --- Search across all pages ---
  async function ensureTextCache() {
    if (!state.pdfJsDoc || state.pagesTextCache.length === state.total) return;
    state.pagesTextCache = [];
    for (let p = 1; p <= state.total; p++) {
      const page = await state.pdfJsDoc.getPage(p);
      const tc = await page.getTextContent();
      state.pagesTextCache.push({ pageNumber: p, items: tc.items });
      if (typeof page.cleanup === 'function') page.cleanup();
      if (p % 8 === 0) await yieldToBrowser();
    }
  }

  async function runSearch() {
    const q = ($('stSearchInput')?.value || '').trim();
    if (!state.pdfJsDoc || !q) {
      state.matches = [];
      state.matchCursor = -1;
      if ($('stSearchCount')) $('stSearchCount').textContent = '0/0';
      await renderViewport();
      return;
    }
    await ensureTextCache();
    state.matches = searchPageTextItems(state.pagesTextCache, q);
    state.matchCursor = state.matches.length ? 0 : -1;
    if ($('stSearchCount')) $('stSearchCount').textContent = state.matches.length ? `1/${state.matches.length}` : '0/0';
    if (state.matches.length) state.pageNum = state.matches[0].pageNumber;
    await renderViewport();
  }

  async function stepMatch(delta) {
    if (!state.matches.length) return;
    state.matchCursor = (state.matchCursor + delta + state.matches.length) % state.matches.length;
    if ($('stSearchCount')) $('stSearchCount').textContent = `${state.matchCursor + 1}/${state.matches.length}`;
    state.pageNum = state.matches[state.matchCursor].pageNumber;
    await renderViewport();
  }

  // --- Save / Export Modified PDF (Existing-Text Content-Stream Rewrites + Annotations) ---
  async function saveCurrentPdf() {
    if (!state.bytes) return;
    try {
      const textEditCount = state.textEdits.length;
      const annCount = state.annotations.length;
      if (textEditCount === 0 && annCount === 0) {
        downloadBlob(new Blob([state.bytes], { type: 'application/pdf' }), state.name || 'document.pdf');
        notify(`Downloaded ${state.name}.`, 'success');
        return;
      }

      const pdfLib = await getPdfLib();
      let workingBytes = state.bytes;
      let textSummary = null;

      if (textEditCount > 0) {
        setProgress(35, `Rewriting PDF content streams for ${textEditCount} existing text edit(s)...`);
        const res = await applyExistingTextEditsToPdf(pdfLib, workingBytes, state.textEdits);
        workingBytes = res.bytes;
        textSummary = res.summary;
      }

      if (annCount > 0) {
        setProgress(72, `Applying ${annCount} annotation(s) into PDF...`);
        workingBytes = await applyVisualAnnotationsToPdf(pdfLib, workingBytes, state.annotations);
      }

      downloadBlob(new Blob([workingBytes], { type: 'application/pdf' }), `${stripExt(state.name)}-edited.pdf`);
      logHistory('PDF Editor Save', `${state.name} (${textEditCount} text edits, ${annCount} annotations)`);
      clearRecoverySnapshot();
      setProgress(null);

      if (textSummary) {
        const parts = [];
        if (textSummary.streamRewritten > 0) parts.push(`${textSummary.streamRewritten} native stream rewrite(s)`);
        if (textSummary.visualReplacementMode > 0) parts.push(`${textSummary.visualReplacementMode} visual replacement(s)`);
        if (textSummary.fallbackMasked > 0) parts.push(`${textSummary.fallbackMasked} local background-mask fallback(s)`);
        if (annCount > 0) parts.push(`${annCount} annotation(s)`);
        notify(`Saved modified PDF cleanly (${parts.join(' · ')}). Original file untouched.`, 'success');
      } else {
        notify(`Saved PDF with ${annCount} edit(s). Original file untouched.`, 'success');
      }
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    }
  }

  // --- Print Active PDF (including live existing-text edits & annotations if present) ---
  async function printCurrentPdf() {
    if (!state.bytes) return;
    try {
      let bytesToPrint = state.bytes;
      if (state.textEdits.length > 0 || state.annotations.length > 0) {
        setProgress(40, 'Preparing modified PDF for printing...');
        const pdfLib = await getPdfLib();
        if (state.textEdits.length > 0) {
          const res = await applyExistingTextEditsToPdf(pdfLib, bytesToPrint, state.textEdits);
          bytesToPrint = res.bytes;
        }
        if (state.annotations.length > 0) {
          bytesToPrint = await applyVisualAnnotationsToPdf(pdfLib, bytesToPrint, state.annotations);
        }
        setProgress(null);
      }
      const blobUrl = URL.createObjectURL(new Blob([bytesToPrint], { type: 'application/pdf' }));
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.src = blobUrl;
      document.body.appendChild(iframe);
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          notify('Browser print dialog could not open automatically; use Download PDF to print.', 'warning');
        }
        setTimeout(() => {
          iframe.remove();
          URL.revokeObjectURL(blobUrl);
        }, 60000);
      };
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    }
  }

  // --- Apply Verified Permanent Redaction Directly From Studio ---
  async function applyStudioRedaction() {
    if (!state.bytes || !state.redactionBoxes.length) {
      return notify('Draw at least one redaction box directly on the PDF first.', 'warning');
    }
    try {
      const affected = Array.from(new Set(state.redactionBoxes.map((b) => b.pageIndex))).sort((a, b) => a - b);
      const pageMap = new Map();
      const pixelChecks = [];

      for (let k = 0; k < affected.length; k++) {
        const pIdx = affected[k];
        setProgress(Math.round(((k + 1) / (affected.length + 1)) * 75), `Flattening redacted page ${pIdx + 1} at 216 DPI...`);
        const page = await state.pdfJsDoc.getPage(pIdx + 1);
        const baseVp = page.getViewport({ scale: 1 });
        const hiVp = page.getViewport({ scale: 3 });
        const c = document.createElement('canvas');
        c.width = hiVp.width;
        c.height = hiVp.height;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: hiVp }).promise;

        const pageBoxes = state.redactionBoxes.filter((b) => b.pageIndex === pIdx);
        ctx.fillStyle = '#000000';
        pageBoxes.forEach((b) => {
          ctx.fillRect(Math.floor(b.x * c.width), Math.floor(b.y * c.height), Math.ceil(b.w * c.width), Math.ceil(b.h * c.height));
        });

        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        pixelChecks.push({ pageNumber: pIdx + 1, ...verifyRedactedCanvasBoxes(imgData.data, c.width, c.height, pageBoxes) });
        const pngBlob = await new Promise((r) => c.toBlob(r, 'image/png'));
        releaseCanvas(c);
        if (typeof page.cleanup === 'function') page.cleanup();
        pageMap.set(pIdx, { pngBytes: new Uint8Array(await pngBlob.arrayBuffer()), widthPt: baseVp.width, heightPt: baseVp.height });
        await yieldToBrowser();
      }

      setProgress(86, 'Sanitizing remnants & verifying permanent redaction...');
      const pdfLib = await getPdfLib();
      const pdfJs = await getPdfJs();
      const { bytes, redactedPages } = await applyPermanentRasterRedaction(pdfLib, state.bytes, pageMap, {
        stripRemnants: Boolean($('stRedStripRemnants')?.checked),
        stripAllPageAnnotations: Boolean($('stRedStripAnnots')?.checked),
      });
      const verification = await verifyRedactedPdfOutput({ pdfLib, pdfJs, bytes, redactedPages, pixelChecks });
      setProgress(null);

      if (!verification.ok) {
        showStatusBanner($('stRedVerifyBanner'), `Download blocked: ${verification.reasons.join(' | ')}`, 'danger', 'Verification Failed');
        return;
      }

      const report = `VERIFIED: ${verification.verifiedItems.join(' ')} NOT VERIFIED: ${verification.notVerifiedItems.join(' ')}`;
      showStatusBanner($('stRedVerifyBanner'), report, 'success', 'Permanent Redaction Verified');
      downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${stripExt(state.name)}-redacted-verified.pdf`);
      logHistory('Permanent Redact', `${state.name} (pages ${redactedPages.join(',')})`);
      // Reload the verified redacted PDF right into the live viewer!
      await openDocument(bytes, `${stripExt(state.name)}-redacted.pdf`, '', {
        mutateInPlace: true,
        keepPage: state.pageNum,
        keepZoomMode: state.zoomMode,
        openTool: 'redact',
        silent: true,
      });
      showStatusBanner($('stRedVerifyBanner'), report, 'success', 'Permanent Redaction Verified & Loaded');
    } catch (err) {
      setProgress(null);
      notify(normalizePdfError(err), 'danger');
    }
  }

  // --- Wire All Studio Controls ---
  function initEventListeners() {
    // Top bar & Multi-Document Tabs
    $('stHomeBtn')?.addEventListener('click', () => {
      snapshotActiveDoc();
      document.body.dataset.pdfState = 'home';
      if (typeof onStateChange === 'function') onStateChange('home', state);
    });
    const openFileList = async (files) => {
      if (!files || !files.length) return;
      for (const f of Array.from(files)) {
        await openDocument(f);
      }
    };
    $('stOpenFileInput')?.addEventListener('change', (e) => {
      if (e.target.files?.length) openFileList(e.target.files);
      e.target.value = '';
    });
    $('stAddTabInput')?.addEventListener('change', (e) => {
      if (e.target.files?.length) openFileList(e.target.files);
      e.target.value = '';
    });
    $('studioDocTabs')?.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-close-tab]');
      if (closeBtn) {
        e.stopPropagation();
        closeDocumentTab(closeBtn.dataset.closeTab);
        return;
      }
      const tab = e.target.closest('[data-doc-tab]');
      if (tab) switchDocumentTab(tab.dataset.docTab);
    });
    $('stCreateBlankBtn')?.addEventListener('click', () => createNewBlankDocument());

    // Inline Session Recovery Bar & Destructive Confirmation Bar (zero browser prompt/confirm)
    $('stRecoveryRestoreBtn')?.addEventListener('click', () => {
      const rec = state.pendingRecovery;
      if (!rec) return;
      if (Array.isArray(rec.textEdits)) state.textEdits = rec.textEdits;
      if (Array.isArray(rec.annotations)) state.annotations = rec.annotations;
      if (Array.isArray(rec.redactionBoxes)) state.redactionBoxes = rec.redactionBoxes;
      if (Array.isArray(rec.userBookmarks) && rec.userBookmarks.length) {
        state.userBookmarks = rec.userBookmarks;
        renderOutline();
      }
      state.pendingRecovery = null;
      $('stRecoveryBar')?.classList.add('hidden');
      refreshAllVisibleEditTextLayers();
      redrawAllVisibleOverlays();
      notify('Restored unsaved session edits.', 'success');
    });
    $('stRecoveryDiscardBtn')?.addEventListener('click', () => {
      clearRecoverySnapshot();
      notify('Discarded previous session recovery snapshot.', 'info');
    });
    $('stConfirmOkBtn')?.addEventListener('click', () => {
      const cb = state.pendingConfirm?.onConfirm;
      dismissInlineConfirm();
      if (typeof cb === 'function') cb();
    });
    $('stConfirmCancelBtn')?.addEventListener('click', dismissInlineConfirm);

    // Unsaved edits protection on tab close / reload
    window.addEventListener('beforeunload', (e) => {
      const dirty = state.annotations.length + state.textEdits.length + state.redactionBoxes.length;
      if (state.bytes && dirty > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    $('stSaveBtn')?.addEventListener('click', saveCurrentPdf);
    $('stPropExportBtn')?.addEventListener('click', saveCurrentPdf);
    $('stPrintBtn')?.addEventListener('click', printCurrentPdf);

    const doUndo = () => {
      if (state.tool === 'redact') {
        state.redactionBoxes.pop();
      } else if (state.tool === 'edit-text') {
        const popped = state.textEdits.pop();
        if (popped) state.textEditRedoStack.push(popped);
        refreshAllVisibleEditTextLayers();
      } else {
        const popped = state.annotations.pop();
        if (popped) state.redoStack.push(popped);
        if (state.selectedAnnIndex >= state.annotations.length) state.selectedAnnIndex = -1;
      }
      redrawAllVisibleOverlays();
    };
    const doRedo = () => {
      if (state.tool === 'edit-text') {
        const restored = state.textEditRedoStack.pop();
        if (restored) state.textEdits.push(restored);
        refreshAllVisibleEditTextLayers();
      } else {
        const restored = state.redoStack.pop();
        if (restored) state.annotations.push(restored);
      }
      redrawAllVisibleOverlays();
    };
    $('stUndoBtn')?.addEventListener('click', doUndo);
    $('stRedoBtn')?.addEventListener('click', doRedo);
    $('stPropUndoBtn')?.addEventListener('click', doUndo);
    $('stPropRedoBtn')?.addEventListener('click', doRedo);
    $('stPropClearPageBtn')?.addEventListener('click', () => {
      const idx = state.pageNum - 1;
      const runClear = () => {
        if (state.tool === 'redact') {
          state.redactionBoxes = state.redactionBoxes.filter((b) => b.pageIndex !== idx);
        } else if (state.tool === 'edit-text') {
          state.textEditRedoStack = [];
          state.textEdits = state.textEdits.filter((te) => te.pageIndex !== idx);
          state.selectedTextBlock = null;
          state.activeTextDraft = null;
          syncEditTextFormUI();
          refreshAllVisibleEditTextLayers();
        } else {
          state.redoStack = [];
          state.annotations = state.annotations.filter((a) => a.pageIndex !== idx);
          state.selectedAnnIndex = -1;
        }
        redrawAllVisibleOverlays();
        notify(`Cleared edits on page ${state.pageNum}.`, 'info');
      };
      requestInlineConfirm(`Clear all staged ${state.tool === 'redact' ? 'redactions' : state.tool === 'edit-text' ? 'text edits' : 'annotations'} on Page ${state.pageNum}?`, runClear);
    });

    // --- Wire Existing PDF Text Editor Controls ---
    const updateActiveDraft = (patch) => {
      if (!state.activeTextDraft) return;
      Object.assign(state.activeTextDraft, patch);
      refreshAllVisibleEditTextLayers();
    };
    $('stEditTextInput')?.addEventListener('input', (e) => {
      const val = e.target.value;
      updateActiveDraft({ newText: val, deleted: val.trim().length === 0 });
    });
    $('stEditTextFont')?.addEventListener('change', (e) => updateActiveDraft({ fontFamily: e.target.value }));
    $('stEditTextSize')?.addEventListener('input', (e) => updateActiveDraft({ fontSize: Math.max(6, Math.min(96, Number(e.target.value) || 12)) }));
    $('stEditTextColor')?.addEventListener('input', (e) => updateActiveDraft({ color: e.target.value || '#0f172a' }));
    $('stEditTextAlign')?.addEventListener('change', (e) => updateActiveDraft({ align: e.target.value || 'left' }));
    $('stEditTextLineHeight')?.addEventListener('input', (e) => updateActiveDraft({ lineHeight: Math.max(0.95, Math.min(2.4, Number(e.target.value) || 1.25)) }));
    $('stEditTextBold')?.addEventListener('change', (e) => updateActiveDraft({ bold: Boolean(e.target.checked) }));
    $('stEditTextItalic')?.addEventListener('change', (e) => updateActiveDraft({ italic: Boolean(e.target.checked) }));
    $('stEditTextUnderline')?.addEventListener('change', (e) => updateActiveDraft({ underline: Boolean(e.target.checked) }));
    $('stEditTextStrike')?.addEventListener('change', (e) => updateActiveDraft({ strikethrough: Boolean(e.target.checked) }));
    $('stEditTextLetterSpacing')?.addEventListener('input', (e) => updateActiveDraft({ letterSpacing: Math.max(-2, Math.min(12, Number(e.target.value) || 0)) }));
    $('stEditTextMode')?.addEventListener('change', (e) => updateActiveDraft({ mode: e.target.value === 'visual-replace' ? 'visual-replace' : 'native' }));
    $('stEditTextRot')?.addEventListener('input', (e) => updateActiveDraft({ rotation: Math.max(-180, Math.min(180, Number(e.target.value) || 0)) }));

    $('stEditTextApplyBtn')?.addEventListener('click', () => commitActiveTextDraft({ forceDelete: false }));
    $('stEditTextDeleteBtn')?.addEventListener('click', () => commitActiveTextDraft({ forceDelete: true }));
    $('stEditTextRevertBtn')?.addEventListener('click', () => {
      state.selectedTextBlock = null;
      state.activeTextDraft = null;
      syncEditTextFormUI();
      refreshAllVisibleEditTextLayers();
    });

    $('stEditSwitchAddTextBtn')?.addEventListener('click', () => setActiveTool('text', { autoOpenPanel: true, syncRibbon: true }));
    $('stEditJumpAddNewBtn')?.addEventListener('click', () => setActiveTool('text', { autoOpenPanel: true, syncRibbon: true }));
    $('stAddSwitchEditTextBtn')?.addEventListener('click', () => setActiveTool('edit-text', { autoOpenPanel: true, syncRibbon: true }));

    // Shared Find & Replace helper (Current Page OR All Pages across the entire PDF)
    const runTextFindAndReplace = async (allPages = false) => {
      const needle = ($('stEditFindInput')?.value || '');
      const repl = ($('stEditReplaceInput')?.value || '');
      if (!needle.trim()) return notify('Enter text to find first.', 'warning');
      if (!state.pdfJsDoc) return;
      const escRegex = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(escRegex, 'gi');
      const editMode = $('stEditTextMode')?.value === 'visual-replace' ? 'visual-replace' : 'native';
      const pagesToScan = allPages
        ? Array.from({ length: state.total }, (_, i) => i + 1)
        : [state.pageNum];

      if (!allPages) await ensureVisiblePagesEditableText();
      const pdfJs = await getPdfJs();
      let count = 0;
      let pagesTouched = 0;

      if (allPages && state.total > 3) setProgress(20, `Scanning ${state.total} pages for "${needle}"...`);
      try {
        for (let idx = 0; idx < pagesToScan.length; idx++) {
          const pNo = pagesToScan[idx];
          let pageInfo = state.pageTextBlocks.get(pNo);
          if (!pageInfo) {
            const page = await state.pdfJsDoc.getPage(pNo);
            const vp = page.getViewport({ scale: 1 });
            const extracted = await extractEditableTextBlocks(pdfJs, page, vp, { pageIndex: pNo - 1 });
            if (typeof page.cleanup === 'function') page.cleanup();
            pageInfo = { blocks: extracted.blocks, isScannedPage: extracted.isScannedPage, zoom: 1, rotation: 0 };
            state.pageTextBlocks.set(pNo, pageInfo);
          }
          if (!pageInfo.blocks?.length) continue;
          let pageHits = 0;
          for (const blk of pageInfo.blocks) {
            const existing = findStagedEditForBlock(blk.id, blk.pageIndex);
            const currentTxt = existing ? (existing.deleted ? '' : existing.newText) : blk.text;
            if (!re.test(currentTxt)) continue;
            re.lastIndex = 0;
            const nextTxt = currentTxt.replace(re, repl);
            const isDel = nextTxt.trim().length === 0;
            const entry = existing
              ? { ...existing, newText: nextTxt, deleted: isDel, mode: editMode }
              : {
                  id: `te_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  blockId: blk.id,
                  mergedBlockIds: [blk.id],
                  pageIndex: blk.pageIndex,
                  originalText: blk.text,
                  newText: nextTxt,
                  deleted: isDel,
                  pdfBbox: { ...blk.pdfBbox },
                  normBbox: { ...blk.normBbox },
                  baselineX: blk.baselineX,
                  baselineY: blk.baselineY,
                  fontSize: blk.fontSize,
                  fontFamily: blk.fontFamily || 'helvetica',
                  bold: Boolean(blk.bold),
                  italic: Boolean(blk.italic),
                  underline: false,
                  strikethrough: false,
                  letterSpacing: 0,
                  mode: editMode,
                  color: blk.color || '#0f172a',
                  bgColor: blk.bgColor || '#ffffff',
                  align: blk.align || 'left',
                  lineHeight: blk.lineHeight || 1.25,
                  rotation: blk.rotation || 0,
                };
            state.textEdits = state.textEdits.filter((te) => !(te.pageIndex === blk.pageIndex && te.blockId === blk.id));
            state.textEdits.push(entry);
            count++;
            pageHits++;
          }
          if (pageHits > 0) pagesTouched++;
          if (allPages && state.total > 3) setProgress(20 + Math.round(((idx + 1) / pagesToScan.length) * 70), `Scanning page ${pNo} of ${state.total}...`);
        }
      } finally {
        setProgress(null);
      }

      if (!count) {
        notify(`"${needle}" was not found ${allPages ? 'in this document' : `on page ${state.pageNum}`}.`, 'info');
        return;
      }
      state.textEditRedoStack = [];
      refreshAllVisibleEditTextLayers();
      syncHeaderAndActions();
      notify(
        allPages
          ? `Replaced ${count} text line${count === 1 ? '' : 's'} across ${pagesTouched} page${pagesTouched === 1 ? '' : 's'}. Preview live or click Save PDF.`
          : `Updated ${count} text line${count === 1 ? '' : 's'} on page ${state.pageNum}. Preview live or click Save PDF.`,
        'success'
      );
    };
    $('stEditReplacePageBtn')?.addEventListener('click', () => runTextFindAndReplace(false));
    $('stEditReplaceAllBtn')?.addEventListener('click', () => runTextFindAndReplace(true));

    // --- Selected Object Inspector & Right-Click Context Menu ---
    const duplicateSelectedObject = () => {
      const ann = state.annotations[state.selectedAnnIndex];
      if (!ann) return;
      const copy = JSON.parse(JSON.stringify(ann));
      if (ann.img) copy.img = ann.img;
      if (ann.bytes) copy.bytes = ann.bytes;
      moveAnnotationBy(copy, 0.025, 0.025);
      state.annotations.push(copy);
      state.selectedAnnIndex = state.annotations.length - 1;
      state.redoStack = [];
      redrawAllVisibleOverlays();
      notify('Duplicated selected object.', 'success');
    };
    const bringSelectedForward = () => {
      const idx = state.selectedAnnIndex;
      if (idx < 0 || idx >= state.annotations.length - 1) return;
      const [item] = state.annotations.splice(idx, 1);
      state.annotations.push(item);
      state.selectedAnnIndex = state.annotations.length - 1;
      redrawAllVisibleOverlays();
    };
    const sendSelectedBackward = () => {
      const idx = state.selectedAnnIndex;
      if (idx <= 0 || idx >= state.annotations.length) return;
      const [item] = state.annotations.splice(idx, 1);
      state.annotations.unshift(item);
      state.selectedAnnIndex = 0;
      redrawAllVisibleOverlays();
    };
    const deleteSelectedObject = () => {
      const idx = state.selectedAnnIndex;
      if (idx < 0 || idx >= state.annotations.length) return;
      const [removed] = state.annotations.splice(idx, 1);
      if (removed) state.redoStack.push(removed);
      state.selectedAnnIndex = -1;
      redrawAllVisibleOverlays();
      notify('Deleted selected object.', 'info');
    };
    $('stObjDuplicateBtn')?.addEventListener('click', duplicateSelectedObject);
    $('stObjFrontBtn')?.addEventListener('click', bringSelectedForward);
    $('stObjBackBtn')?.addEventListener('click', sendSelectedBackward);
    $('stObjDeleteBtn')?.addEventListener('click', deleteSelectedObject);
    $('stObjColor')?.addEventListener('input', (e) => {
      const ann = state.annotations[state.selectedAnnIndex];
      if (!ann) return;
      ann.color = e.target.value;
      redrawAllVisibleOverlays();
    });
    $('stObjOpacity')?.addEventListener('input', (e) => {
      const ann = state.annotations[state.selectedAnnIndex];
      if (!ann) return;
      const pct = Math.max(10, Math.min(100, Number(e.target.value) || 100));
      ann.opacity = pct / 100;
      if ($('stObjOpacityVal')) $('stObjOpacityVal').textContent = `${pct}%`;
      redrawAllVisibleOverlays();
    });
    $('stObjTextInput')?.addEventListener('input', (e) => {
      const ann = state.annotations[state.selectedAnnIndex];
      if (!ann) return;
      ann.text = e.target.value;
      redrawAllVisibleOverlays();
    });

    $('stContextMenu')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ctx-act]');
      if (!btn || btn.disabled) return;
      $('stContextMenu')?.classList.add('hidden');
      const act = btn.dataset.ctxAct;
      if (act === 'duplicate') duplicateSelectedObject();
      else if (act === 'front') bringSelectedForward();
      else if (act === 'back') sendSelectedBackward();
      else if (act === 'delete') deleteSelectedObject();
      else if (act === 'add-text') setActiveTool('text', { autoOpenPanel: true, syncRibbon: true });
      else if (act === 'edit-text') setActiveTool('edit-text', { autoOpenPanel: true, syncRibbon: true });
      else if (act === 'rotate-cw') $('stPageRotCwBtn')?.click();
      else if (act === 'dup-page') $('stPageDupBtn')?.click();
    });
    document.addEventListener('click', (e) => {
      const menu = $('stContextMenu');
      if (menu && !menu.classList.contains('hidden') && !e.target.closest('#stContextMenu')) {
        menu.classList.add('hidden');
      }
    });

    // Staged Existing-Text Edits list actions (Re-edit / Revert individual edit)
    $('stEditTextList')?.addEventListener('click', async (e) => {
      const remBtn = e.target.closest('[data-et-remove]');
      if (remBtn) {
        const idx = Number(remBtn.dataset.etRemove);
        const removed = state.textEdits.splice(idx, 1)[0];
        if (removed && state.selectedTextBlock && removed.blockId === state.selectedTextBlock.id) {
          state.selectedTextBlock = null;
          state.activeTextDraft = null;
          syncEditTextFormUI();
        }
        refreshAllVisibleEditTextLayers();
        syncHeaderAndActions();
        return;
      }
      const reeditBtn = e.target.closest('[data-et-reedit]');
      if (reeditBtn) {
        const te = state.textEdits[Number(reeditBtn.dataset.etReedit)];
        if (!te) return;
        const targetPage = te.pageIndex + 1;
        if (state.pageNum !== targetPage) {
          state.pageNum = targetPage;
          if (state.viewMode === 'single') await renderViewport();
          else $('studioViewport')?.querySelector(`[data-vpage="${targetPage}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        await ensureVisiblePagesEditableText();
        const pageInfo = state.pageTextBlocks.get(targetPage);
        const foundBlk = pageInfo?.blocks.find((b) => b.id === te.blockId) || {
          id: te.blockId,
          mergedBlockIds: te.mergedBlockIds || [te.blockId],
          pageIndex: te.pageIndex,
          text: te.originalText,
          pdfBbox: te.pdfBbox,
          normBbox: te.normBbox,
          baselineX: te.baselineX,
          baselineY: te.baselineY,
          fontSize: te.fontSize,
          fontFamily: te.fontFamily,
          bold: te.bold,
          italic: te.italic,
          color: te.color,
          bgColor: te.bgColor,
          align: te.align,
          lineHeight: te.lineHeight,
          rotation: te.rotation,
        };
        selectTextBlockForEditing(foundBlk);
      }
    });

    const toggleFullscreen = () => {
      const el = $('studioShell');
      if (!el) return;
      if (document.fullscreenElement) {
        document.exitFullscreen?.();
        el.classList.remove('studio-maximized');
        $('stFullscreenBtn')?.setAttribute('aria-pressed', 'false');
        return;
      }
      if (el.classList.contains('studio-maximized')) {
        el.classList.remove('studio-maximized');
        $('stFullscreenBtn')?.setAttribute('aria-pressed', 'false');
        return;
      }
      if (typeof el.requestFullscreen === 'function') {
        el.requestFullscreen()
          .then(() => $('stFullscreenBtn')?.setAttribute('aria-pressed', 'true'))
          .catch(() => {
            el.classList.add('studio-maximized');
            $('stFullscreenBtn')?.setAttribute('aria-pressed', 'true');
          });
      } else {
        el.classList.add('studio-maximized');
        $('stFullscreenBtn')?.setAttribute('aria-pressed', 'true');
      }
    };
    $('stFullscreenBtn')?.addEventListener('click', toggleFullscreen);
    $('stStatusFullscreenBtn')?.addEventListener('click', toggleFullscreen);

    // Tools dropdown menu in Topbar
    const toolsMenu = $('stToolsMenu');
    const toggleToolsMenu = (force) => {
      if (!toolsMenu) return;
      const show = typeof force === 'boolean' ? force : toolsMenu.classList.contains('hidden');
      toolsMenu.classList.toggle('hidden', !show);
      $('stToolsMenuBtn')?.setAttribute('aria-expanded', String(show));
    };
    $('stToolsMenuBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleToolsMenu();
    });
    document.addEventListener('click', (e) => {
      if (toolsMenu && !toolsMenu.classList.contains('hidden') && !e.target.closest('#stToolsMenuWrap')) {
        toggleToolsMenu(false);
      }
    });
    toolsMenu?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-jump-suite]');
      if (!btn) return;
      toggleToolsMenu(false);
      if (typeof onOpenSuiteTool === 'function') onOpenSuiteTool(btn.dataset.jumpSuite, state);
    });

    // 7-Category Ribbon Tabs (Home | Edit | Annotate | Organize | Convert | Protect | View)
    $('studioRibbonTabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ribbon-cat]');
      if (!btn) return;
      setRibbonCategory(btn.dataset.ribbonCat);
    });

    // Contextual Ribbon Toolbar & Mobile Bottom Bar
    const handleRibbonAction = async (act) => {
      if (act === 'fit-width' || act === 'fit-page') {
        state.zoomMode = act;
        await recalculateFitZoom();
        await renderViewport();
      } else if (act === 'single' || act === 'continuous' || act === 'dual') {
        state.viewMode = act;
        if (state.zoomMode !== 'custom') await recalculateFitZoom();
        await renderViewport();
      } else if (act === 'rotate') {
        state.rotation = (state.rotation + 90) % 360;
        if (state.zoomMode !== 'custom') await recalculateFitZoom();
        await renderViewport();
      } else if (act === 'toggle-left') {
        $('stToggleLeftBtn')?.click();
      } else if (act === 'toggle-right') {
        $('stToggleRightBtn')?.click();
      } else if (act === 'fullscreen') {
        toggleFullscreen();
      } else if (act === 'print') {
        printCurrentPdf();
      } else if (act === 'doc-info') {
        setActiveTool('select', { autoOpenPanel: false });
        state.rightOpen = true;
        syncAppShellClasses();
      } else if (act === 'copy-text') {
        $('stCopyPageBtn')?.click();
      } else if (act === 'page-rot-cw') {
        $('stPageRotCwBtn')?.click();
      } else if (act === 'page-rot-ccw') {
        $('stPageRotCcwBtn')?.click();
      } else if (act === 'page-blank') {
        $('stPageInsertBlankBtn')?.click();
      } else if (act === 'page-dup') {
        $('stPageDupBtn')?.click();
      } else if (act === 'page-del') {
        $('stPageDeleteBtn')?.click();
      } else if (act === 'page-flatten') {
        $('stPageFlattenBtn')?.click();
      } else if (act === 'create-blank') {
        createNewBlankDocument();
      } else if (act === 'booklet') {
        $('stPageBookletBtn')?.click();
      } else if (act === 'split-view') {
        toggleSplitView();
      } else if (act === 'sync-scroll') {
        state.splitSyncScroll = !state.splitSyncScroll;
        if ($('stSplitSyncChk')) $('stSplitSyncChk').checked = state.splitSyncScroll;
        notify(`Split-screen synchronized scrolling ${state.splitSyncScroll ? 'enabled' : 'disabled'}.`, 'info');
      }
    };

    $('studioRibbon')?.addEventListener('click', (e) => {
      const jumpBtn = e.target.closest('[data-ribbon-suite]');
      if (jumpBtn) {
        if (typeof onOpenSuiteTool === 'function') {
          onOpenSuiteTool(jumpBtn.dataset.ribbonSuite, state, {
            officeDirection: jumpBtn.dataset.officeDir || '',
            autoLoadOpenPdf: true,
          });
        }
        return;
      }
      const actBtn = e.target.closest('[data-st-action]');
      if (actBtn) {
        handleRibbonAction(actBtn.dataset.stAction);
        return;
      }
      const toolBtn = e.target.closest('[data-st-tool]');
      if (!toolBtn) return;
      setActiveTool(toolBtn.dataset.stTool);
    });

    $('studioMobileBar')?.addEventListener('click', (e) => {
      const actBtn = e.target.closest('[data-st-action]');
      if (actBtn) { handleRibbonAction(actBtn.dataset.stAction); return; }
      const toolBtn = e.target.closest('[data-st-tool]');
      if (toolBtn) setActiveTool(toolBtn.dataset.stTool);
    });

    // Left / Right Panel Toggles + Backdrop
    $('stToggleLeftBtn')?.addEventListener('click', async () => {
      state.leftOpen = !state.leftOpen;
      syncAppShellClasses();
      if (state.zoomMode !== 'custom') {
        await new Promise((r) => setTimeout(r, 40));
        await recalculateFitZoom();
        await renderViewport();
      }
    });
    $('stLeftCloseBtn')?.addEventListener('click', () => {
      state.leftOpen = false;
      syncAppShellClasses();
    });
    $('stToggleRightBtn')?.addEventListener('click', async () => {
      state.rightOpen = !state.rightOpen;
      syncAppShellClasses();
      if (state.zoomMode !== 'custom' && window.innerWidth > 1180) {
        await new Promise((r) => setTimeout(r, 40));
        await recalculateFitZoom();
        await renderViewport();
      }
    });
    $('stRightCloseBtn')?.addEventListener('click', async () => {
      state.rightOpen = false;
      syncAppShellClasses();
      if (state.zoomMode !== 'custom' && window.innerWidth > 1180) {
        await new Promise((r) => setTimeout(r, 40));
        await recalculateFitZoom();
        await renderViewport();
      }
    });
    $('studioDrawerBackdrop')?.addEventListener('click', () => {
      state.rightOpen = false;
      if (window.innerWidth <= 1024) state.leftOpen = false;
      syncAppShellClasses();
    });

    // Left Panel 4 Tabs (Pages / Outline / Attachments / Comments)
    $('stLeftTabSeg')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ltab]');
      if (!btn) return;
      state.leftTab = btn.dataset.ltab;
      $('stLeftTabSeg').querySelectorAll('.studio-tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      $('stThumbsList')?.classList.toggle('hidden', state.leftTab !== 'thumbs');
      $('stOutlineList')?.classList.toggle('hidden', state.leftTab !== 'outline');
      $('stAttachList')?.classList.toggle('hidden', state.leftTab !== 'attachments');
      $('stCommentsList')?.classList.toggle('hidden', state.leftTab !== 'comments');
    });

    $('stAttachList')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dl-att]');
      if (!btn) return;
      const att = state.attachments[Number(btn.dataset.dlAtt)];
      if (!att) return;
      downloadBlob(new Blob([att.bytes]), att.name);
      notify(`Downloaded attachment ${att.name}.`, 'success');
    });

    $('stCommentsList')?.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-del-item]');
      if (delBtn) {
        e.stopPropagation();
        const [kind, rawIdx] = delBtn.dataset.delItem.split(':');
        const idx = Number(rawIdx);
        if (kind === 'red') state.redactionBoxes.splice(idx, 1);
        else if (kind === 'txtedit') {
          state.textEdits.splice(idx, 1);
          refreshAllVisibleEditTextLayers();
        } else state.annotations.splice(idx, 1);
        redrawAllVisibleOverlays();
        return;
      }
      const jump = e.target.closest('[data-jump-ann-page]');
      if (!jump) return;
      state.pageNum = Number(jump.dataset.jumpAnnPage);
      if (state.viewMode === 'single') renderViewport();
      else {
        $('studioViewport')?.querySelector(`[data-vpage="${state.pageNum}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        syncActiveThumb();
      }
    });

    // Thumbnail Click, Quick Rotate/Delete, and Drag-and-Drop Reorder
    const thumbList = $('stThumbsList');
    thumbList?.addEventListener('click', async (e) => {
      const actBtn = e.target.closest('[data-tact]');
      if (actBtn) {
        e.stopPropagation();
        const pNo = Number(actBtn.dataset.tpage);
        if (actBtn.dataset.tact === 'rotate') {
          const plan = Array.from({ length: state.total }, (_, i) => ({
            srcIndex: i,
            rotation: i + 1 === pNo ? 90 : 0,
            blank: false,
          }));
          await mutatePagesInPlace(plan, pNo, `Rotate Page ${pNo}`);
        } else if (actBtn.dataset.tact === 'delete') {
          if (state.total <= 1) return notify('Cannot delete the only page in a PDF.', 'warning');
          const plan = Array.from({ length: state.total }, (_, i) => ({ srcIndex: i, rotation: 0, blank: false }))
            .filter((x) => x.srcIndex !== pNo - 1);
          await mutatePagesInPlace(plan, Math.min(pNo, plan.length), `Delete Page ${pNo}`);
        }
        return;
      }
      const card = e.target.closest('[data-tpage]');
      if (!card) return;
      state.pageNum = Number(card.dataset.tpage);
      if (window.innerWidth <= 1024) {
        state.leftOpen = false;
        syncAppShellClasses();
      }
      if (state.viewMode === 'single') {
        await renderViewport();
      } else {
        const target = $('studioViewport')?.querySelector(`[data-vpage="${state.pageNum}"]`);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        syncActiveThumb();
      }
    });

    thumbList?.addEventListener('dragstart', (e) => {
      const card = e.target.closest('[data-tpage]');
      if (!card) return;
      state.dragThumbPage = Number(card.dataset.tpage);
      card.classList.add('dragging');
      e.dataTransfer?.setData('text/plain', String(state.dragThumbPage));
    });
    thumbList?.addEventListener('dragover', (e) => {
      const card = e.target.closest('[data-tpage]');
      if (!card) return;
      e.preventDefault();
      card.classList.add('drag-over');
    });
    thumbList?.addEventListener('dragleave', (e) => {
      e.target.closest('[data-tpage]')?.classList.remove('drag-over');
    });
    thumbList?.addEventListener('dragend', () => {
      thumbList.querySelectorAll('.studio-thumb-item').forEach((c) => c.classList.remove('dragging', 'drag-over'));
      state.dragThumbPage = null;
    });
    thumbList?.addEventListener('drop', async (e) => {
      e.preventDefault();
      const targetCard = e.target.closest('[data-tpage]');
      if (!targetCard || !state.dragThumbPage) return;
      const fromPage = state.dragThumbPage;
      const toPage = Number(targetCard.dataset.tpage);
      targetCard.classList.remove('drag-over');
      if (fromPage === toPage) return;
      const order = Array.from({ length: state.total }, (_, i) => ({ srcIndex: i, rotation: 0, blank: false }));
      const [moved] = order.splice(fromPage - 1, 1);
      order.splice(toPage - 1, 0, moved);
      await mutatePagesInPlace(order, toPage, `Move Page ${fromPage} to ${toPage}`);
    });
    if (thumbList) {
      enableTouchSortable(thumbList, {
        itemSelector: '.studio-thumb-item[data-tpage]',
        getIndex: (el) => Number(el.dataset.tpage) - 1,
        onReorder: async (fromIdx, toIdx) => {
          if (fromIdx === toIdx || !state.total) return;
          const order = Array.from({ length: state.total }, (_, i) => ({ srcIndex: i, rotation: 0, blank: false }));
          const [moved] = order.splice(fromIdx, 1);
          order.splice(toIdx, 0, moved);
          await mutatePagesInPlace(order, toIdx + 1, `Move Page ${fromIdx + 1} to ${toIdx + 1}`);
        },
      });
    }

    $('stOutlineList')?.addEventListener('click', async (e) => {
      if (e.target.closest('#stAddBookmarkBtn')) {
        const customTitle = ($('stNewBookmarkTitle')?.value || '').trim();
        const label = customTitle || `Page ${state.pageNum}`;
        state.userBookmarks.push({ id: `bm_${Date.now()}`, label, pageNumber: state.pageNum });
        snapshotActiveDoc();
        renderOutline();
        notify(`Added bookmark "${label}" for Page ${state.pageNum}.`, 'success');
        return;
      }
      const upBtn = e.target.closest('[data-bm-up]');
      if (upBtn) {
        const i = Number(upBtn.dataset.bmUp);
        if (i > 0) {
          const [it] = state.userBookmarks.splice(i, 1);
          state.userBookmarks.splice(i - 1, 0, it);
          snapshotActiveDoc();
          renderOutline();
        }
        return;
      }
      const dnBtn = e.target.closest('[data-bm-dn]');
      if (dnBtn) {
        const i = Number(dnBtn.dataset.bmDn);
        if (i >= 0 && i < state.userBookmarks.length - 1) {
          const [it] = state.userBookmarks.splice(i, 1);
          state.userBookmarks.splice(i + 1, 0, it);
          snapshotActiveDoc();
          renderOutline();
        }
        return;
      }
      const renBtn = e.target.closest('[data-bm-ren]');
      if (renBtn) {
        const i = Number(renBtn.dataset.bmRen);
        const bm = state.userBookmarks[i];
        if (!bm) return;
        const row = renBtn.closest('.studio-bm-row');
        if (!row) return;
        row.innerHTML =
          `<input type="text" class="input input-sm" data-bm-ren-input="${i}" value="${escHtml(bm.label)}" style="height:24px;font-size:11.5px;flex:1;min-width:0;">` +
          `<button type="button" class="studio-bm-act" data-bm-ren-save="${i}" title="Save title">✓</button>` +
          `<button type="button" class="studio-bm-del" data-bm-ren-cancel="1" title="Cancel">×</button>`;
        const inp = row.querySelector(`[data-bm-ren-input="${i}"]`);
        inp?.focus();
        inp?.select();
        return;
      }
      const saveRenBtn = e.target.closest('[data-bm-ren-save]');
      if (saveRenBtn) {
        const i = Number(saveRenBtn.dataset.bmRenSave);
        const inp = $('stOutlineList')?.querySelector(`[data-bm-ren-input="${i}"]`);
        const nextLabel = (inp?.value || '').trim();
        if (nextLabel && state.userBookmarks[i]) {
          state.userBookmarks[i].label = nextLabel;
          snapshotActiveDoc();
        }
        renderOutline();
        return;
      }
      if (e.target.closest('[data-bm-ren-cancel]')) {
        renderOutline();
        return;
      }
      const delBm = e.target.closest('[data-bm-del]');
      if (delBm) {
        state.userBookmarks.splice(Number(delBm.dataset.bmDel), 1);
        snapshotActiveDoc();
        renderOutline();
        return;
      }
      if (e.target.closest('#stEmbedBookmarksBtn')) {
        if (!state.bytes || !state.userBookmarks.length) return;
        try {
          setProgress(40, 'Embedding PDF outline bookmarks into catalog...');
          const out = await writePdfBookmarksToCatalog(await getPdfLib(), state.bytes, state.userBookmarks);
          await openDocument(out, state.name, '', { mutateInPlace: true, preserveAnnotations: true, keepPage: state.pageNum, keepZoomMode: state.zoomMode, openTool: state.tool, silent: true });
          logHistory('Embed Bookmarks', `${state.name} (${state.userBookmarks.length} items)`);
          notify(`Embedded ${state.userBookmarks.length} bookmark(s) directly into PDF /Outlines.`, 'success');
        } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
        return;
      }
      if (e.target.closest('#stGenTocBtn')) {
        if (!state.bytes || !state.userBookmarks.length) return;
        try {
          setProgress(45, 'Generating clickable Table of Contents page...');
          const out = await generateTocPageInPdf(await getPdfLib(), state.bytes, state.userBookmarks);
          await openDocument(out, state.name, '', { mutateInPlace: true, keepPage: 1, keepZoomMode: state.zoomMode, openTool: state.tool, silent: true });
          logHistory('Generate TOC', `${state.name} (${state.userBookmarks.length} entries)`);
          notify('Inserted clickable Table of Contents at Page 1 and embedded PDF bookmarks.', 'success');
        } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
        return;
      }
      if (e.target.closest('#stPageLabelApplyBtn')) {
        if (!state.bytes) return;
        try {
          const style = $('stPageLabelStyle')?.value || 'decimal';
          const prefix = $('stPageLabelPrefix')?.value || '';
          setProgress(40, 'Updating PDF /PageLabels tree...');
          const out = await setPdfPageLabels(await getPdfLib(), state.bytes, [
            { startPage: state.pageNum, style, prefix, startNumber: 1 },
          ]);
          await openDocument(out, state.name, '', { mutateInPlace: true, preserveAnnotations: true, keepPage: state.pageNum, keepZoomMode: state.zoomMode, openTool: state.tool, silent: true });
          logHistory('Page Labels', `${state.name} (${style} from p.${state.pageNum})`);
          notify(`Applied /PageLabels (${style}${prefix ? ` · "${prefix}"` : ''}) starting at Page ${state.pageNum}.`, 'success');
        } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
        return;
      }
      const btn = e.target.closest('[data-ojump]');
      if (!btn || !btn.dataset.ojump) return;
      state.pageNum = Number(btn.dataset.ojump);
      if (state.viewMode === 'single') renderViewport();
      else {
        $('studioViewport')?.querySelector(`[data-vpage="${state.pageNum}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        syncActiveThumb();
      }
    });
    $('stOutlineList')?.addEventListener('keydown', (e) => {
      const inp = e.target.closest('[data-bm-ren-input]');
      if (!inp) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        $('stOutlineList')?.querySelector(`[data-bm-ren-save="${inp.dataset.bmRenInput}"]`)?.click();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        renderOutline();
      }
    });

    // Split-Screen Multi-Document controls & Synchronized Scrolling
    $('stSplitDocSelect')?.addEventListener('change', (e) => {
      state.splitDocId = e.target.value;
      renderSplitPane();
    });
    $('stSplitCloseBtn')?.addEventListener('click', () => toggleSplitView(false));
    $('stSplitSyncChk')?.addEventListener('change', (e) => {
      state.splitSyncScroll = Boolean(e.target.checked);
    });
    let isSyncingSplitScroll = false;
    const syncScrollRatio = (src, dst) => {
      if (!state.splitOpen || !state.splitSyncScroll || isSyncingSplitScroll || !src || !dst) return;
      const srcMax = Math.max(1, src.scrollHeight - src.clientHeight);
      const dstMax = Math.max(1, dst.scrollHeight - dst.clientHeight);
      isSyncingSplitScroll = true;
      dst.scrollTop = (src.scrollTop / srcMax) * dstMax;
      requestAnimationFrame(() => { isSyncingSplitScroll = false; });
    };
    $('studioViewport')?.addEventListener('scroll', () => syncScrollRatio($('studioViewport'), $('studioSplitViewport')), { passive: true });
    $('studioSplitViewport')?.addEventListener('scroll', () => syncScrollRatio($('studioSplitViewport'), $('studioViewport')), { passive: true });

    // Document Control Bar (Page Nav, View Modes, Zoom, Rotate, Search, Copy Text)
    $('stPrevBtn')?.addEventListener('click', () => {
      if (state.pageNum <= 1) return;
      state.pageNum = Math.max(1, state.pageNum - (state.viewMode === 'dual' ? 2 : 1));
      if (state.viewMode === 'single') renderViewport();
      else {
        $('studioViewport')?.querySelector(`[data-vpage="${state.pageNum}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        syncActiveThumb();
      }
    });
    $('stNextBtn')?.addEventListener('click', () => {
      if (state.pageNum >= state.total) return;
      state.pageNum = Math.min(state.total, state.pageNum + (state.viewMode === 'dual' ? 2 : 1));
      if (state.viewMode === 'single') renderViewport();
      else {
        $('studioViewport')?.querySelector(`[data-vpage="${state.pageNum}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        syncActiveThumb();
      }
    });
    $('stPageInput')?.addEventListener('change', () => {
      const n = Math.max(1, Math.min(state.total || 1, Number($('stPageInput').value) || 1));
      state.pageNum = n;
      if (state.viewMode === 'single') renderViewport();
      else {
        $('studioViewport')?.querySelector(`[data-vpage="${n}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        syncActiveThumb();
      }
    });

    $('stViewModeSeg')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-vmode]');
      if (!btn) return;
      state.viewMode = btn.dataset.vmode;
      $('stViewModeSeg').querySelectorAll('.studio-seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      if (state.zoomMode !== 'custom') await recalculateFitZoom();
      await renderViewport();
    });

    const stepZoom = (delta) => {
      state.zoomMode = 'custom';
      state.zoom = Math.max(0.35, Math.min(3.0, Number((state.zoom + delta).toFixed(2))));
      renderViewport();
    };
    $('stZoomOutBtn')?.addEventListener('click', () => stepZoom(-0.15));
    $('stZoomInBtn')?.addEventListener('click', () => stepZoom(0.15));
    $('stFitWidthBtn')?.addEventListener('click', async () => {
      state.zoomMode = 'fit-width';
      await recalculateFitZoom();
      await renderViewport();
    });
    $('stFitPageBtn')?.addEventListener('click', async () => {
      state.zoomMode = 'fit-page';
      await recalculateFitZoom();
      await renderViewport();
    });
    let sliderTimer = null;
    $('stZoomSlider')?.addEventListener('input', (e) => {
      const pct = Math.max(35, Math.min(300, Number(e.target.value) || 100));
      state.zoomMode = 'custom';
      state.zoom = Number((pct / 100).toFixed(2));
      syncZoomUI();
      clearTimeout(sliderTimer);
      sliderTimer = setTimeout(() => renderViewport(), 80);
    });
    $('stCustomZoomInput')?.addEventListener('change', (e) => {
      const pct = Math.max(35, Math.min(300, Number(e.target.value) || 100));
      state.zoomMode = 'custom';
      state.zoom = Number((pct / 100).toFixed(2));
      renderViewport();
    });
    $('stZoomSelect')?.addEventListener('change', async (e) => {
      const val = e.target.value;
      if (val === 'fit-width' || val === 'fit-page') {
        state.zoomMode = val;
        await recalculateFitZoom();
        await renderViewport();
      } else if (val !== 'custom') {
        state.zoomMode = 'custom';
        state.zoom = Math.max(0.35, Math.min(3.0, Number(val) / 100));
        await renderViewport();
      }
    });

    $('stRotateViewBtn')?.addEventListener('click', async () => {
      state.rotation = (state.rotation + 90) % 360;
      if (state.zoomMode !== 'custom') await recalculateFitZoom();
      await renderViewport();
    });

    // Ctrl/Cmd + Mouse Wheel Zoom on PDF Viewport
    let wheelTimer = null;
    $('studioViewport')?.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey) || !state.pdfJsDoc) return;
      e.preventDefault();
      state.zoomMode = 'custom';
      const delta = e.deltaY < 0 ? 0.12 : -0.12;
      state.zoom = Math.max(0.35, Math.min(3.0, Number((state.zoom + delta).toFixed(2))));
      syncZoomUI();
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => renderViewport(), 90);
    }, { passive: false });

    // Hand Tool Click-and-Drag Panning on PDF Viewport
    let panActive = false, panStartX = 0, panStartY = 0, panScrollL = 0, panScrollT = 0;
    const vpEl = $('studioViewport');
    vpEl?.addEventListener('pointerdown', (e) => {
      if (state.tool !== 'hand' || (e.pointerType === 'mouse' && e.button !== 0)) return;
      panActive = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      panScrollL = vpEl.scrollLeft;
      panScrollT = vpEl.scrollTop;
      vpEl.classList.add('is-panning');
      try { vpEl.setPointerCapture(e.pointerId); } catch {}
    });
    vpEl?.addEventListener('pointermove', (e) => {
      if (!panActive) return;
      vpEl.scrollLeft = panScrollL - (e.clientX - panStartX);
      vpEl.scrollTop = panScrollT - (e.clientY - panStartY);
    });
    const stopPan = () => {
      if (!panActive) return;
      panActive = false;
      vpEl?.classList.remove('is-panning');
    };
    vpEl?.addEventListener('pointerup', stopPan);
    vpEl?.addEventListener('pointercancel', stopPan);

    // Search
    let searchDebounce = null;
    $('stSearchInput')?.addEventListener('input', () => {
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(runSearch, 220);
    });
    $('stSearchInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (state.matches.length) stepMatch(e.shiftKey ? -1 : 1);
        else runSearch();
      }
    });
    $('stSearchPrevBtn')?.addEventListener('click', () => stepMatch(-1));
    $('stSearchNextBtn')?.addEventListener('click', () => stepMatch(1));

    // Copy Current Page Text
    $('stCopyPageBtn')?.addEventListener('click', async () => {
      if (!state.pdfJsDoc) return;
      try {
        const page = await state.pdfJsDoc.getPage(state.pageNum);
        const tc = await page.getTextContent();
        if (typeof page.cleanup === 'function') page.cleanup();
        const txt = tc.items.map((it) => it.str + (it.hasEOL ? '\n' : ' ')).join('').replace(/ +/g, ' ').trim();
        if (!txt) return notify('No selectable text on this page. Use Browser OCR for scanned pages.', 'warning');
        await navigator.clipboard.writeText(txt);
        notify(`Copied ${txt.length.toLocaleString()} characters from Page ${state.pageNum}.`, 'success');
      } catch (err) {
        notify(normalizePdfError(err), 'danger');
      }
    });

    // Password unlock prompt inside Studio
    $('stPwSubmitBtn')?.addEventListener('click', () => {
      if (state.bytes) openDocument(state.bytes, state.name, $('stPwInput')?.value || '');
    });
    $('stPwInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && state.bytes) openDocument(state.bytes, state.name, $('stPwInput')?.value || '');
    });

    // Scanned PDF alert banner quick action -> OCR
    $('stScanOcrBtn')?.addEventListener('click', () => {
      if (typeof onOpenSuiteTool === 'function') onOpenSuiteTool('ocr', state);
    });
    $('stScanDismissBtn')?.addEventListener('click', () => $('stScanAlert')?.classList.add('hidden'));

    // --- Right Contextual Panel Controls ---
    // Swatch helpers
    document.querySelectorAll('[data-swatch-target]').forEach((wrap) => {
      wrap.addEventListener('click', (e) => {
        const sw = e.target.closest('[data-color]');
        if (!sw) return;
        const inp = $(wrap.dataset.swatchTarget);
        if (inp) inp.value = sw.dataset.color;
        wrap.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('active', b === sw));
      });
    });

    // Sliders readout sync
    const syncSlider = (id, outId, suffix = '') => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => { if ($(outId)) $(outId).textContent = `${el.value}${suffix}`; });
    };
    syncSlider('stHiOpacity', 'stHiOpacityVal', '%');
    syncSlider('stDrawWidth', 'stDrawWidthVal', 'px');
    syncSlider('stShapeStrokeWidth', 'stShapeStrokeWidthVal', 'px');
    syncSlider('stImgWidth', 'stImgWidthVal', '%');
    syncSlider('stImgOpacity', 'stImgOpacityVal', '%');
    syncSlider('stSigWidth', 'stSigWidthVal', '%');
    syncSlider('stObjOpacity', 'stObjOpacityVal', '%');

    // Shape type selector
    $('stShapeTypeSeg')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-shape]');
      if (!btn) return;
      state.shapeType = btn.dataset.shape;
      $('stShapeTypeSeg').querySelectorAll('.studio-seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    });

    // Hyperlinks panel: External URL vs Internal Page Link + Scan/Manage Existing Links
    $('stLinkKind')?.addEventListener('change', (e) => {
      state.linkKind = e.target.value === 'page' ? 'page' : 'url';
      $('stLinkUrlWrap')?.classList.toggle('hidden', state.linkKind !== 'url');
      $('stLinkPageWrap')?.classList.toggle('hidden', state.linkKind !== 'page');
    });
    const renderScannedLinks = () => {
      const mount = $('stLinkList');
      if (!mount) return;
      if (!state.pageLinks.length) {
        mount.innerHTML = `<div class="studio-left-empty">No existing hyperlinks detected on Page ${state.pageNum}.</div>`;
        return;
      }
      mount.innerHTML = state.pageLinks.map((lk) => (
        `<div class="studio-side-card" style="gap:5px;">` +
          `<div class="studio-side-card-head"><span class="studio-side-type">${escHtml(lk.kind)}</span><span class="mono">#${lk.annotIndex + 1}</span></div>` +
          (lk.kind === 'url'
            ? `<input type="url" class="input input-sm" data-link-url-inp="${lk.annotIndex}" value="${escHtml(lk.url || '')}" style="height:26px;font-size:11.5px;">`
            : `<div class="studio-side-card-body">Target: ${lk.targetPage ? `Page ${lk.targetPage}` : 'Internal Destination'}</div>`) +
          `<div class="studio-side-card-foot">` +
            (lk.kind === 'url' ? `<button type="button" class="st-link-btn" data-link-save="${lk.annotIndex}">Update URL</button>` : '<span></span>') +
            `<button type="button" class="st-link-btn danger" data-link-del="${lk.annotIndex}">Remove</button>` +
          `</div>` +
        `</div>`
      )).join('');
    };
    $('stLinkScanBtn')?.addEventListener('click', async () => {
      if (!state.bytes) return;
      try {
        state.pageLinks = await inspectPageHyperlinks(await getPdfLib(), state.bytes, state.pageNum - 1);
        renderScannedLinks();
        notify(`Found ${state.pageLinks.length} hyperlink(s) on Page ${state.pageNum}.`, 'info');
      } catch (err) { notify(normalizePdfError(err), 'danger'); }
    });
    $('stLinkList')?.addEventListener('click', async (e) => {
      const saveBtn = e.target.closest('[data-link-save]');
      const delBtn = e.target.closest('[data-link-del]');
      if (!saveBtn && !delBtn) return;
      try {
        const annotIndex = Number(saveBtn ? saveBtn.dataset.linkSave : delBtn.dataset.linkDel);
        const action = saveBtn ? 'update' : 'delete';
        const url = saveBtn ? ($('stLinkList')?.querySelector(`[data-link-url-inp="${annotIndex}"]`)?.value || '').trim() : '';
        if (action === 'update' && !url) return notify('Enter a valid URL.', 'warning');
        setProgress(40, `${action === 'delete' ? 'Removing' : 'Updating'} hyperlink...`);
        const out = await updateOrDeletePageHyperlink(await getPdfLib(), state.bytes, { pageIndex: state.pageNum - 1, annotIndex, action, url });
        await openDocument(out, state.name, '', { mutateInPlace: true, preserveAnnotations: true, keepPage: state.pageNum, keepZoomMode: state.zoomMode, openTool: 'link', silent: true });
        state.pageLinks = await inspectPageHyperlinks(await getPdfLib(), state.bytes, state.pageNum - 1);
        renderScannedLinks();
        notify(`Hyperlink ${action === 'delete' ? 'removed' : 'updated'} cleanly.`, 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });

    // Image picker, Crop %, & Embedded PDF Image Inspector (Replace / Delete)
    const loadImageFromFile = async (f) => {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const img = new Image();
      const url = URL.createObjectURL(f);
      img.src = url;
      await new Promise((r, j) => { img.onload = r; img.onerror = j; });
      URL.revokeObjectURL(url);
      return { bytes, mime: f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', img, aspect: img.width / Math.max(1, img.height) };
    };
    $('stImgFileInput')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        state.pendingImg = await loadImageFromFile(f);
        if ($('stImgPreviewName')) $('stImgPreviewName').textContent = `${f.name} (${state.pendingImg.img.width}×${state.pendingImg.img.height}) — click page to place`;
        notify('Image ready! Click anywhere on the PDF page to place it.', 'success');
      } catch {
        notify('Could not load image file.', 'danger');
      }
      e.target.value = '';
    });
    $('stImgCropApplyBtn')?.addEventListener('click', async () => {
      if (!state.pendingImg?.img) return notify('Choose an image first before cropping.', 'warning');
      const top = Math.max(0, Math.min(45, Number($('stImgCropTop')?.value) || 0)) / 100;
      const right = Math.max(0, Math.min(45, Number($('stImgCropRight')?.value) || 0)) / 100;
      const bottom = Math.max(0, Math.min(45, Number($('stImgCropBottom')?.value) || 0)) / 100;
      const left = Math.max(0, Math.min(45, Number($('stImgCropLeft')?.value) || 0)) / 100;
      if (left + right >= 0.9 || top + bottom >= 0.9) return notify('Crop margins are too large.', 'warning');
      const src = state.pendingImg.img;
      const sx = Math.round(src.width * left);
      const sy = Math.round(src.height * top);
      const sw = Math.max(4, Math.round(src.width * (1 - left - right)));
      const sh = Math.max(4, Math.round(src.height * (1 - top - bottom)));
      const c = document.createElement('canvas');
      c.width = sw;
      c.height = sh;
      c.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const img = new Image();
      const url = URL.createObjectURL(blob);
      img.src = url;
      await new Promise((r, j) => { img.onload = r; img.onerror = j; });
      URL.revokeObjectURL(url);
      releaseCanvas(c);
      state.pendingImg = { bytes, mime: 'image/png', img, aspect: sw / Math.max(1, sh) };
      if ($('stImgPreviewName')) $('stImgPreviewName').textContent = `Cropped (${sw}×${sh}) — click page to place`;
      notify(`Cropped pending image to ${sw}×${sh}px.`, 'success');
    });
    const renderEmbeddedImagesList = () => {
      const mount = $('stImgEmbeddedList');
      if (!mount) return;
      if (!state.embeddedImages.length) {
        mount.innerHTML = `<div class="studio-left-empty">No embedded raster images found on Page ${state.pageNum}.</div>`;
        return;
      }
      mount.innerHTML = state.embeddedImages.map((im) => (
        `<div class="studio-side-card">` +
          `<div class="studio-side-card-head"><span class="studio-side-type">${escHtml(im.name)}</span><span class="mono">${im.width}×${im.height}</span></div>` +
          `<div class="studio-side-card-foot">` +
            `<label class="st-link-btn" style="cursor:pointer;">Replace<input type="file" accept="image/png,image/jpeg" data-emb-rep="${escHtml(im.name)}" style="display:none;"></label>` +
            `<button type="button" class="st-link-btn danger" data-emb-del="${escHtml(im.name)}">Delete</button>` +
          `</div>` +
        `</div>`
      )).join('');
    };
    $('stImgScanEmbeddedBtn')?.addEventListener('click', async () => {
      if (!state.bytes) return;
      try {
        state.embeddedImages = await inspectEmbeddedPdfImages(await getPdfLib(), state.bytes, state.pageNum - 1);
        renderEmbeddedImagesList();
        notify(`Detected ${state.embeddedImages.length} embedded image(s) on Page ${state.pageNum}.`, 'info');
      } catch (err) { notify(normalizePdfError(err), 'danger'); }
    });
    $('stImgEmbeddedList')?.addEventListener('click', async (e) => {
      const del = e.target.closest('[data-emb-del]');
      if (!del) return;
      try {
        setProgress(40, `Deleting embedded image ${del.dataset.embDel}...`);
        const out = await replaceOrDeleteEmbeddedPdfImage(await getPdfLib(), state.bytes, {
          pageIndex: state.pageNum - 1,
          xObjectName: del.dataset.embDel,
          action: 'delete',
        });
        await openDocument(out, state.name, '', { mutateInPlace: true, preserveAnnotations: true, keepPage: state.pageNum, keepZoomMode: state.zoomMode, openTool: 'image', silent: true });
        state.embeddedImages = await inspectEmbeddedPdfImages(await getPdfLib(), state.bytes, state.pageNum - 1);
        renderEmbeddedImagesList();
        notify(`Deleted embedded image ${del.dataset.embDel}.`, 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });
    $('stImgEmbeddedList')?.addEventListener('change', async (e) => {
      const rep = e.target.closest('[data-emb-rep]');
      const f = rep?.files?.[0];
      if (!rep || !f) return;
      try {
        setProgress(40, `Replacing embedded image ${rep.dataset.embRep}...`);
        const imgBytes = new Uint8Array(await f.arrayBuffer());
        const out = await replaceOrDeleteEmbeddedPdfImage(await getPdfLib(), state.bytes, {
          pageIndex: state.pageNum - 1,
          xObjectName: rep.dataset.embRep,
          action: 'replace',
          imageBytes: imgBytes,
          mime: f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png',
        });
        await openDocument(out, state.name, '', { mutateInPlace: true, preserveAnnotations: true, keepPage: state.pageNum, keepZoomMode: state.zoomMode, openTool: 'image', silent: true });
        state.embeddedImages = await inspectEmbeddedPdfImages(await getPdfLib(), state.bytes, state.pageNum - 1);
        renderEmbeddedImagesList();
        notify(`Replaced embedded image ${rep.dataset.embRep} cleanly.`, 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });

    // --- 3-Tab Visual Signature Studio (Draw / Type / Upload) + Saved Sigs + Multi-Page + Digital Sig Inspector ---
    const makePngFromDataUrl = async (dataUrl) => {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const img = new Image();
      img.src = dataUrl;
      await new Promise((r, j) => { img.onload = r; img.onerror = j; });
      return { bytes, mime: 'image/png', img, aspect: img.width / Math.max(1, img.height), dataUrl };
    };
    const renderSavedSignaturesUI = () => {
      const mount = $('stSavedSigsList');
      if (!mount) return;
      const list = loadSavedSignatures();
      if (!list.length) {
        mount.innerHTML = `<div class="studio-left-empty">No saved signatures yet. Draw, type, or upload one and click "Save Locally".</div>`;
        return;
      }
      mount.innerHTML = list.map((s, idx) => (
        `<div class="st-saved-sig-item">` +
          `<button type="button" class="st-saved-sig-use" data-sig-use="${idx}" title="Click to load signature"><img src="${s.dataUrl}" alt="${escHtml(s.label || 'Saved signature')}"></button>` +
          `<button type="button" class="studio-bm-del" data-sig-del="${idx}" title="Delete saved signature">×</button>` +
        `</div>`
      )).join('');
    };
    renderSavedSignaturesUI();

    $('stSigModeSeg')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sig-mode]');
      if (!btn) return;
      state.sigMode = btn.dataset.sigMode;
      $('stSigModeSeg').querySelectorAll('.studio-seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      $('stSigTabDraw')?.classList.toggle('hidden', state.sigMode !== 'draw');
      $('stSigTabType')?.classList.toggle('hidden', state.sigMode !== 'type');
      $('stSigTabUpload')?.classList.toggle('hidden', state.sigMode !== 'upload');
    });

    const renderTypedSigToPng = async (text, fontCss, color) => {
      const c = document.createElement('canvas');
      c.width = 480;
      c.height = 140;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = color || '#0f172a';
      ctx.font = fontCss || 'italic 54px Georgia, "Brush Script MT", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, c.width / 2, c.height / 2, c.width - 28);
      const dataUrl = c.toDataURL('image/png');
      releaseCanvas(c);
      return makePngFromDataUrl(dataUrl);
    };

    const sigCanvas = $('stSigCanvas');
    if (sigCanvas) {
      const sigCtx = sigCanvas.getContext('2d');
      let sigPtr = null;
      const sigPt = (e) => {
        const r = sigCanvas.getBoundingClientRect();
        return { x: (e.clientX - r.left) * (sigCanvas.width / Math.max(1, r.width)), y: (e.clientY - r.top) * (sigCanvas.height / Math.max(1, r.height)) };
      };
      sigCanvas.addEventListener('pointerdown', (e) => {
        if (sigPtr !== null) return;
        e.preventDefault();
        sigPtr = e.pointerId;
        try { sigCanvas.setPointerCapture(e.pointerId); } catch {}
        const p = sigPt(e);
        sigCtx.beginPath();
        sigCtx.moveTo(p.x, p.y);
        sigCtx.lineWidth = 2.6;
        sigCtx.lineCap = 'round';
        sigCtx.lineJoin = 'round';
        sigCtx.strokeStyle = $('stSigColor')?.value || '#0f172a';
      });
      sigCanvas.addEventListener('pointermove', (e) => {
        if (e.pointerId !== sigPtr) return;
        e.preventDefault();
        const p = sigPt(e);
        sigCtx.lineTo(p.x, p.y);
        sigCtx.stroke();
      });
      const endSig = (e) => {
        if (e.pointerId !== sigPtr) return;
        try { sigCanvas.releasePointerCapture(e.pointerId); } catch {}
        sigPtr = null;
      };
      sigCanvas.addEventListener('pointerup', endSig);
      sigCanvas.addEventListener('pointercancel', endSig);

      $('stSigClearBtn')?.addEventListener('click', () => sigCtx.clearRect(0, 0, sigCanvas.width, sigCanvas.height));
      $('stSigUseBtn')?.addEventListener('click', async () => {
        const dataUrl = sigCanvas.toDataURL('image/png');
        state.pendingImg = await makePngFromDataUrl(dataUrl);
        if (window.innerWidth <= 1180) { state.rightOpen = false; syncAppShellClasses(); }
        notify('Drawn signature ready! Click anywhere on the PDF page to stamp it.', 'success');
      });
    }

    const updateTypedSigPreview = () => {
      const pv = $('stSigTypePreview');
      if (!pv) return;
      const txt = ($('stSigTypeInput')?.value || '').trim() || 'Your Signature';
      const font = $('stSigTypeFont')?.value || 'italic 34px Georgia, serif';
      pv.textContent = txt;
      pv.style.font = font;
      pv.style.color = $('stSigColor')?.value || '#0f172a';
    };
    $('stSigTypeInput')?.addEventListener('input', updateTypedSigPreview);
    $('stSigTypeFont')?.addEventListener('change', updateTypedSigPreview);
    $('stSigColor')?.addEventListener('input', updateTypedSigPreview);
    updateTypedSigPreview();

    $('stSigTypeUseBtn')?.addEventListener('click', async () => {
      const txt = ($('stSigTypeInput')?.value || '').trim();
      if (!txt) return notify('Type your signature text first.', 'warning');
      const font = ($('stSigTypeFont')?.value || 'italic 34px Georgia, serif').replace('34px', '56px');
      state.pendingImg = await renderTypedSigToPng(txt, font, $('stSigColor')?.value || '#0f172a');
      if (window.innerWidth <= 1180) { state.rightOpen = false; syncAppShellClasses(); }
      notify('Typed signature ready! Click anywhere on the PDF page to place it.', 'success');
    });

    $('stSigUploadInput')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const loaded = await loadImageFromFile(f);
        const c = document.createElement('canvas');
        c.width = loaded.img.width;
        c.height = loaded.img.height;
        c.getContext('2d').drawImage(loaded.img, 0, 0);
        loaded.dataUrl = c.toDataURL('image/png');
        releaseCanvas(c);
        state.pendingImg = loaded;
        notify('Signature image ready! Click anywhere on the PDF page to place it.', 'success');
      } catch {
        notify('Could not load signature image.', 'danger');
      }
      e.target.value = '';
    });

    $('stSigSaveLocalBtn')?.addEventListener('click', () => {
      if (!state.pendingImg?.dataUrl) return notify('Prepare a signature (Draw, Type, or Upload) first.', 'warning');
      const list = loadSavedSignatures();
      list.unshift({ label: `Sig ${new Date().toLocaleDateString()}`, dataUrl: state.pendingImg.dataUrl });
      persistSavedSignatures(list);
      renderSavedSignaturesUI();
      notify('Saved signature locally in this browser.', 'success');
    });
    $('stSavedSigsList')?.addEventListener('click', async (e) => {
      const del = e.target.closest('[data-sig-del]');
      if (del) {
        const list = loadSavedSignatures();
        list.splice(Number(del.dataset.sigDel), 1);
        persistSavedSignatures(list);
        renderSavedSignaturesUI();
        return;
      }
      const use = e.target.closest('[data-sig-use]');
      if (use) {
        const list = loadSavedSignatures();
        const item = list[Number(use.dataset.sigUse)];
        if (!item?.dataUrl) return;
        state.pendingImg = await makePngFromDataUrl(item.dataUrl);
        notify('Loaded saved signature! Click anywhere on the PDF page to stamp it.', 'success');
      }
    });

    $('stSigInitialsBtn')?.addEventListener('click', async () => {
      const raw = ($('stSigInitialsInput')?.value || '').trim() || 'OK';
      state.pendingImg = await renderTypedSigToPng(raw, 'italic 700 64px Georgia, serif', $('stSigColor')?.value || '#0f172a');
      notify(`Initials "${raw}" ready! Click anywhere on the PDF page to place.`, 'success');
    });
    $('stSigDateStampBtn')?.addEventListener('click', () => {
      if (!state.bytes) return;
      const dateStr = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
      state.annotations.push({
        type: 'text',
        pageIndex: state.pageNum - 1,
        x: 0.68,
        y: 0.88,
        text: `Signed: ${dateStr}`,
        fontSize: 12,
        fontFamily: 'helvetica',
        color: $('stSigColor')?.value || '#0f172a',
        bold: true,
        opacity: 1,
      });
      state.redoStack = [];
      redrawAllVisibleOverlays();
      notify(`Placed date stamp "${dateStr}" on Page ${state.pageNum}. Use Select Objects to move it.`, 'success');
    });

    const parsePageRangeSet = (spec, maxPages) => {
      const s = String(spec || '').trim().toLowerCase();
      const set = new Set();
      if (!s || s === 'all') {
        for (let i = 1; i <= maxPages; i++) set.add(i);
        return Array.from(set);
      }
      for (const tok of s.split(',')) {
        const t = tok.trim();
        if (!t) continue;
        if (t.includes('-')) {
          const [a, b] = t.split('-').map((n) => Number(n.trim()));
          if (Number.isFinite(a) && Number.isFinite(b)) {
            const lo = Math.max(1, Math.min(a, b));
            const hi = Math.min(maxPages, Math.max(a, b));
            for (let k = lo; k <= hi; k++) set.add(k);
          }
        } else {
          const n = Number(t);
          if (Number.isFinite(n) && n >= 1 && n <= maxPages) set.add(n);
        }
      }
      return Array.from(set).sort((a, b) => a - b);
    };

    $('stSigApplyPagesBtn')?.addEventListener('click', () => {
      if (!state.pendingImg) return notify('Prepare or select a signature first.', 'warning');
      const pages = parsePageRangeSet($('stSigApplyRange')?.value || 'all', state.total);
      if (!pages.length) return notify('Enter a valid page range (e.g. 1-3, 5 or all).', 'warning');
      const wFrac = Math.max(0.08, Math.min(0.65, (Number($('stSigWidth')?.value) || 26) / 100));
      const hFrac = Math.min(0.3, wFrac / Math.max(0.3, state.pendingImg.aspect || 2.5));
      for (const pNo of pages) {
        state.annotations.push({
          type: 'image',
          pageIndex: pNo - 1,
          x: Math.max(0.05, 0.92 - wFrac),
          y: Math.max(0.05, 0.9 - hFrac),
          w: wFrac,
          h: hFrac,
          bytes: state.pendingImg.bytes,
          mime: state.pendingImg.mime,
          img: state.pendingImg.img,
          opacity: 1,
        });
      }
      state.redoStack = [];
      redrawAllVisibleOverlays();
      notify(`Placed visual signature across ${pages.length} page(s).`, 'success');
    });

    $('stSigInspectBtn')?.addEventListener('click', async () => {
      if (!state.bytes) return;
      const outEl = $('stSigInspectOut');
      try {
        const res = await inspectPdfDigitalSignatures(await getPdfLib(), state.bytes);
        if (outEl) {
          outEl.classList.remove('hidden');
          outEl.innerHTML = res.hasSignatures
            ? `<strong>${res.signatures.length} Digital Signature Field(s) Found</strong><br>` +
              res.signatures.map((s) => `• ${escHtml(s.fieldName)} — ${escHtml(s.signerName || 'Unsigned')} (${escHtml(s.subFilter || 'No ByteRange')})`).join('<br>') +
              `<br><small>${escHtml(res.limitationNote)}</small>`
            : `<strong>No cryptographic /Sig fields detected.</strong><br><small>${escHtml(res.limitationNote)}</small>`;
        }
      } catch (err) { notify(normalizePdfError(err), 'danger'); }
    });

    // Redaction buttons in Right Panel (including Search & Redact Words across all pages)
    $('stRedSearchBtn')?.addEventListener('click', async () => {
      const needle = ($('stRedSearchInput')?.value || '').trim();
      if (!needle) return notify('Enter a word or phrase to search and mark for redaction.', 'warning');
      if (!state.pdfJsDoc) return;
      try {
        setProgress(25, `Searching all pages for "${needle}"...`);
        const lowerNeedle = needle.toLowerCase();
        let added = 0;
        for (let p = 1; p <= state.total; p++) {
          const page = await state.pdfJsDoc.getPage(p);
          const vp = page.getViewport({ scale: 1 });
          const tc = await page.getTextContent();
          for (const it of tc.items || []) {
            const s = String(it.str || '');
            if (!s || !s.toLowerCase().includes(lowerNeedle)) continue;
            const tx = it.transform;
            if (!Array.isArray(tx) || tx.length < 6) continue;
            const h = Math.max(8, Math.hypot(tx[2], tx[3]) || Math.abs(it.height) || 12);
            const w = Math.max(12, Number(it.width) || s.length * h * 0.55);
            const xNorm = Math.max(0, Math.min(0.98, (tx[4] - 2) / vp.width));
            const yNorm = Math.max(0, Math.min(0.98, (vp.height - (tx[5] + h * 0.95)) / vp.height));
            const wNorm = Math.min(1 - xNorm, (w + 4) / vp.width);
            const hNorm = Math.min(1 - yNorm, (h * 1.25) / vp.height);
            state.redactionBoxes.push({ pageIndex: p - 1, x: xNorm, y: yNorm, w: wNorm, h: hNorm });
            added++;
          }
          if (typeof page.cleanup === 'function') page.cleanup();
        }
        setProgress(null);
        redrawAllVisibleOverlays();
        if (!added) notify(`"${needle}" was not found in selectable text.`, 'info');
        else notify(`Marked ${added} match(es) for "${needle}" across the document. Review boxes, then click Apply Permanent Redaction.`, 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });
    $('stRedUndoBtn')?.addEventListener('click', () => { state.redactionBoxes.pop(); redrawAllVisibleOverlays(); });
    $('stRedClearBtn')?.addEventListener('click', () => {
      state.redactionBoxes = state.redactionBoxes.filter((b) => b.pageIndex !== state.pageNum - 1);
      redrawAllVisibleOverlays();
    });
    $('stRedApplyBtn')?.addEventListener('click', () => {
      if (!state.redactionBoxes.length) return notify('Draw or search at least one redaction box first.', 'warning');
      requestInlineConfirm(
        `Permanently redact ${state.redactionBoxes.length} box(es) by rasterizing affected pages at 216 DPI? Underlying text on redacted pages will be permanently destroyed.`,
        () => applyStudioRedaction()
      );
    });

    // Quick & Advanced Page Operations in Right Panel
    $('stPageRotCwBtn')?.addEventListener('click', async () => {
      const pNo = state.pageNum;
      const plan = Array.from({ length: state.total }, (_, i) => ({ srcIndex: i, rotation: i + 1 === pNo ? 90 : 0, blank: false }));
      await mutatePagesInPlace(plan, pNo, `Rotate Page ${pNo} +90°`);
    });
    $('stPageRotCcwBtn')?.addEventListener('click', async () => {
      const pNo = state.pageNum;
      const plan = Array.from({ length: state.total }, (_, i) => ({ srcIndex: i, rotation: i + 1 === pNo ? 270 : 0, blank: false }));
      await mutatePagesInPlace(plan, pNo, `Rotate Page ${pNo} -90°`);
    });
    $('stPageInsertBlankBtn')?.addEventListener('click', async () => {
      const pNo = state.pageNum;
      const plan = Array.from({ length: state.total }, (_, i) => ({ srcIndex: i, rotation: 0, blank: false }));
      plan.splice(pNo, 0, { blank: true, rotation: 0 });
      await mutatePagesInPlace(plan, pNo + 1, `Insert Blank Page After ${pNo}`);
    });
    $('stPageDupBtn')?.addEventListener('click', async () => {
      if (!state.bytes) return;
      try {
        setProgress(40, `Duplicating Page ${state.pageNum}...`);
        const out = await duplicatePdfPage(await getPdfLib(), state.bytes, state.pageNum - 1);
        await openDocument(out, state.name, '', { mutateInPlace: true, keepPage: state.pageNum + 1, keepZoomMode: state.zoomMode, openTool: 'page-tools', silent: true });
        logHistory('Duplicate Page', `${state.name} (p.${state.pageNum})`);
        notify(`Duplicated Page ${state.pageNum - 1}.`, 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });
    $('stPageReplaceInput')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f || !state.bytes) return;
      try {
        setProgress(40, `Replacing Page ${state.pageNum} from ${f.name}...`);
        const repBytes = new Uint8Array(await f.arrayBuffer());
        const out = await replacePdfPage(await getPdfLib(), state.bytes, state.pageNum - 1, repBytes, 0);
        await openDocument(out, state.name, '', { mutateInPlace: true, keepPage: state.pageNum, keepZoomMode: state.zoomMode, openTool: 'page-tools', silent: true });
        logHistory('Replace Page', `${state.name} (p.${state.pageNum})`);
        notify(`Replaced Page ${state.pageNum} with Page 1 of ${f.name}.`, 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });
    $('stPageExtractBtn')?.addEventListener('click', async () => {
      if (!state.bytes) return;
      const pages = parsePageRangeSet($('stPageRangeInput')?.value || String(state.pageNum), state.total);
      if (!pages.length) return notify('Enter a valid page range to extract (e.g. 1-3, 5).', 'warning');
      try {
        setProgress(40, `Extracting ${pages.length} page(s)...`);
        const out = await extractPdfPages(await getPdfLib(), state.bytes, pages);
        downloadBlob(new Blob([out], { type: 'application/pdf' }), `${stripExt(state.name)}-extracted.pdf`);
        logHistory('Extract Pages', `${state.name} (${pages.join(',')})`);
        setProgress(null);
        notify(`Extracted ${pages.length} page(s) to a new PDF.`, 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });
    $('stPageRotRangeBtn')?.addEventListener('click', async () => {
      if (!state.bytes) return;
      const pages = parsePageRangeSet($('stPageRangeInput')?.value || String(state.pageNum), state.total);
      if (!pages.length) return notify('Enter a valid page range to rotate.', 'warning');
      try {
        setProgress(40, `Rotating ${pages.length} page(s) +90°...`);
        const out = await rotateSelectedPdfPages(await getPdfLib(), state.bytes, pages, 90);
        await openDocument(out, state.name, '', { mutateInPlace: true, keepPage: state.pageNum, keepZoomMode: state.zoomMode, openTool: 'page-tools', silent: true });
        logHistory('Rotate Range', `${state.name} (${pages.join(',')})`);
        notify(`Rotated ${pages.length} selected page(s) by +90°.`, 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });
    $('stPageRemoveBlankBtn')?.addEventListener('click', async () => {
      if (!state.bytes || !state.pdfJsDoc) return;
      try {
        setProgress(30, 'Detecting blank pages...');
        const pdfJs = await getPdfJs();
        const det = await detectBlankPdfPages(pdfJs, state.pdfJsDoc);
        if (!det.blankPages.length) {
          setProgress(null);
          return notify('No blank pages detected in this document.', 'info');
        }
        setProgress(65, `Removing ${det.blankPages.length} blank page(s)...`);
        const res = await removeBlankPdfPages(await getPdfLib(), state.bytes, det.blankPages);
        await openDocument(res.bytes, state.name, '', { mutateInPlace: true, keepPage: 1, keepZoomMode: state.zoomMode, openTool: 'page-tools', silent: true });
        logHistory('Remove Blank Pages', `${state.name} (removed ${res.removedCount})`);
        notify(`Removed ${res.removedCount} blank page(s): ${det.blankPages.join(', ')}.`, 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });
    $('stPageFlattenBtn')?.addEventListener('click', () => {
      if (!state.bytes) return;
      requestInlineConfirm(
        'Flatten all form fields and annotations into static non-editable PDF content? This cannot be undone on the flattened output.',
        async () => {
          try {
            setProgress(45, 'Flattening annotations & form fields...');
            const pdfLib = await getPdfLib();
            let working = state.bytes;
            if (state.textEdits.length) working = (await applyExistingTextEditsToPdf(pdfLib, working, state.textEdits)).bytes;
            if (state.annotations.length) working = await applyVisualAnnotationsToPdf(pdfLib, working, state.annotations);
            const out = await flattenEntirePdf(pdfLib, working);
            await openDocument(out, `${stripExt(state.name)}-flattened.pdf`, '', { mutateInPlace: true, keepPage: state.pageNum, keepZoomMode: state.zoomMode, openTool: 'page-tools', silent: true });
            logHistory('Flatten PDF', state.name);
            notify('PDF flattened cleanly into static content.', 'success');
          } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
        }
      );
    });
    $('stPageDeleteBtn')?.addEventListener('click', () => {
      if (state.total <= 1) return notify('Cannot delete the only page in a PDF.', 'warning');
      const pNo = state.pageNum;
      requestInlineConfirm(`Delete Page ${pNo} from "${state.name}"?`, async () => {
        const plan = Array.from({ length: state.total }, (_, i) => ({ srcIndex: i, rotation: 0, blank: false }))
          .filter((x) => x.srcIndex !== pNo - 1);
        await mutatePagesInPlace(plan, Math.min(pNo, plan.length), `Delete Page ${pNo}`);
      });
    });

    // Document Properties & Accessibility Metadata Editor (/Info + /Lang + /MarkInfo)
    PROP_FIELD_IDS.forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => {
        el.dataset.userDirty = '1';
      });
    });
    $('stPropSaveBtn')?.addEventListener('click', async () => {
      if (!state.bytes) return;
      try {
        setProgress(40, 'Updating PDF metadata & accessibility tags...');
        const out = await updatePdfPropertiesAndAccessibility(await getPdfLib(), state.bytes, {
          title: $('stPropTitle')?.value || '',
          author: $('stPropAuthor')?.value || '',
          subject: $('stPropSubject')?.value || '',
          keywords: $('stPropKeywords')?.value || '',
          language: $('stPropLang')?.value || '',
          markTagged: Boolean($('stPropMarked')?.checked),
          displayDocTitle: Boolean($('stPropDisplayTitle')?.checked),
        });
        clearPropFieldsDirty();
        await openDocument(out, state.name, '', { mutateInPlace: true, preserveAnnotations: true, keepPage: state.pageNum, keepZoomMode: state.zoomMode, openTool: 'select', silent: true });
        logHistory('Update PDF Properties', state.name);
        notify('Updated PDF Document Properties & Accessibility metadata.', 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });
    $('stPageCropApplyBtn')?.addEventListener('click', async () => {
      if (!state.bytes) return;
      const crop = {
        top: Number($('stCropTop')?.value) || 0,
        right: Number($('stCropRight')?.value) || 0,
        bottom: Number($('stCropBottom')?.value) || 0,
        left: Number($('stCropLeft')?.value) || 0,
      };
      if (!crop.top && !crop.right && !crop.bottom && !crop.left) return notify('Enter at least one margin greater than 0 pt.', 'warning');
      try {
        setProgress(40, 'Cropping PDF margins...');
        const plan = Array.from({ length: state.total }, (_, i) => ({ srcIndex: i, rotation: 0, blank: false }));
        const out = await buildOrganizedPdf(await getPdfLib(), state.bytes, plan, { crop });
        await openDocument(out, state.name, '', { mutateInPlace: true, keepPage: state.pageNum, keepZoomMode: state.zoomMode, openTool: 'page-tools', silent: true });
        logHistory('Crop PDF', state.name);
        notify('Margins cropped cleanly.', 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });
    document.querySelectorAll('[data-st-norm]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!state.bytes) return;
        try {
          const sz = btn.dataset.stNorm;
          setProgress(40, `Normalizing pages to ${sz}...`);
          const out = await resizePdfPages(await getPdfLib(), state.bytes, sz);
          await openDocument(out, state.name, '', { mutateInPlace: true, keepPage: state.pageNum, keepZoomMode: state.zoomMode, openTool: 'page-tools', silent: true });
          logHistory('Normalize PDF', `${state.name} (${sz})`);
          notify(`All pages normalized to ${sz}.`, 'success');
        } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
      });
    });
    $('stPageBookletBtn')?.addEventListener('click', async () => {
      if (!state.bytes) return;
      try {
        setProgress(45, 'Building 2-up saddle-stitch booklet PDF...');
        const { bytes, sheetCount } = await createBookletPdf(await getPdfLib(), state.bytes, { pageSize: 'A4' });
        downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${stripExt(state.name)}-booklet.pdf`);
        logHistory('Booklet 2-Up', `${state.name} (${sheetCount} sheets)`);
        setProgress(null);
        notify(`Exported 2-up booklet (${sheetCount} landscape sheets).`, 'success');
      } catch (err) { setProgress(null); notify(normalizePdfError(err), 'danger'); }
    });

    // Quick Suite Handoffs inside Right Info/Page Panel
    $('studioRightPanel')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-jump-suite]');
      if (!btn) return;
      if (typeof onOpenSuiteTool === 'function') onOpenSuiteTool(btn.dataset.jumpSuite, state);
    });

    // Keyboard shortcuts when Studio is active
    document.addEventListener('keydown', (e) => {
      const st = document.body.dataset.pdfState;
      if (st !== 'viewer' && st !== 'editing') return;
      const inField = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        $('stSearchInput')?.focus();
        $('stSearchInput')?.select();
        return;
      }
      if (inField) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) doRedo(); else doUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        doRedo();
      } else if (e.key === 'Escape') {
        const infoModal = $('stDocInfoModal');
        if (infoModal && !infoModal.classList.contains('hidden')) {
          infoModal.classList.add('hidden');
        } else if (state.selectedTextBlock) {
          state.selectedTextBlock = null;
          state.activeTextDraft = null;
          syncEditTextFormUI();
          refreshAllVisibleEditTextLayers();
        } else if ($('studioShell')?.classList.contains('studio-maximized')) {
          $('studioShell').classList.remove('studio-maximized');
          $('stFullscreenBtn')?.setAttribute('aria-pressed', 'false');
        } else if (state.tool !== 'select') {
          setActiveTool('select', { autoOpenPanel: false });
        }
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setActiveTool('edit-text', { autoOpenPanel: true, syncRibbon: true });
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setActiveTool('text', { autoOpenPanel: true, syncRibbon: true });
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'ArrowRight' || e.key === 'PageDown')) {
        if (state.pageNum < state.total) {
          e.preventDefault();
          $('stNextBtn')?.click();
        }
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'ArrowLeft' || e.key === 'PageUp')) {
        if (state.pageNum > 1) {
          e.preventDefault();
          $('stPrevBtn')?.click();
        }
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        if ($('stZoomSelect')) {
          $('stZoomSelect').value = 'fit-width';
          $('stZoomSelect').dispatchEvent(new Event('change'));
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        stepZoom(0.15);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        stepZoom(-0.15);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.tool === 'object-select' && state.selectedAnnIndex >= 0) {
        e.preventDefault();
        deleteSelectedObject();
      }
    });

    // Responsive breakpoint auto-collapse so overlay drawers never cover PDF on tablet/mobile
    let lastWinW = window.innerWidth;
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      if (w !== lastWinW) {
        let changed = false;
        if (lastWinW > 1024 && w <= 1024 && state.leftOpen) {
          state.leftOpen = false;
          changed = true;
        }
        if (lastWinW > 1180 && w <= 1180 && state.rightOpen) {
          state.rightOpen = false;
          changed = true;
        }
        lastWinW = w;
        if (changed) syncAppShellClasses();
      }
    });

    // Responsive ResizeObserver on PDF Viewport so Fit Width / Fit Page always stay huge & accurate
    let resizeTimer = null;
    if (vpEl && typeof ResizeObserver !== 'undefined') {
      state.resizeObserver = new ResizeObserver(() => {
        if (!state.pdfJsDoc || state.zoomMode === 'custom') return;
        const st = document.body.dataset.pdfState;
        if (st !== 'viewer' && st !== 'editing') return;
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(async () => {
          const prev = state.zoom;
          await recalculateFitZoom();
          if (Math.abs(state.zoom - prev) >= 0.03) {
            await renderViewport();
          }
        }, 120);
      });
      state.resizeObserver.observe(vpEl);
    }
  }

  function clearAllStudioState() {
    cancelAllRenderTasks();
    disposeObservers();
    if (state.pdfJsDoc && typeof state.pdfJsDoc.destroy === 'function') {
      try { state.pdfJsDoc.destroy(); } catch {}
    }
    state.docs = [];
    state.activeDocId = null;
    state.name = '';
    state.bytes = null;
    state.pdfJsDoc = null;
    state.total = 0;
    state.pageNum = 1;
    state.annotations = [];
    state.redoStack = [];
    state.textEdits = [];
    state.textEditRedoStack = [];
    state.pageTextBlocks = new Map();
    state.selectedTextBlock = null;
    state.activeTextDraft = null;
    state.redactionBoxes = [];
    state.attachments = [];
    state.pendingImg = null;
    state.pagesTextCache = [];
    state.matches = [];
    state.matchCursor = -1;
    state.tool = 'select';
    state.rightOpen = false;
    state.splitOpen = false;
    state.splitDocId = null;
    if (state.splitObserver) { state.splitObserver.disconnect(); state.splitObserver = null; }
    if (state.splitPdfJsDoc && typeof state.splitPdfJsDoc.destroy === 'function') {
      try { state.splitPdfJsDoc.destroy(); } catch {}
    }
    state.splitPdfJsDoc = null;
    state.userBookmarks = [];
    state.outlineItems = [];
    ['studioViewport', 'studioSplitViewport', 'stThumbsList'].forEach((id) => {
      const el = $(id);
      if (el) {
        el.querySelectorAll('canvas').forEach(releaseCanvas);
        el.innerHTML = '';
      }
    });
    if ($('stOutlineList')) $('stOutlineList').innerHTML = '';
    if ($('stAttachList')) $('stAttachList').innerHTML = '';
    if ($('stCommentsList')) $('stCommentsList').innerHTML = '';
    if ($('studioDocTabs')) $('studioDocTabs').innerHTML = '';
    syncHeaderAndActions();
    syncAppShellClasses();
  }

  initEventListeners();

  return {
    state,
    openDocument,
    createNewBlankDocument,
    setActiveTool,
    setRibbonCategory,
    switchDocumentTab,
    closeDocumentTab,
    printCurrentPdf,
    toggleSplitView,
    getOpenDocuments() {
      snapshotActiveDoc();
      return state.docs.map((d) => ({ ...d }));
    },
    jumpToPage(pageNum) {
      if (!state.pdfJsDoc) return;
      const p = Math.max(1, Math.min(state.total, Number(pageNum) || 1));
      state.pageNum = p;
      syncContextualRightPanel();
      if (state.viewMode === 'single') {
        renderViewport().catch(() => {});
      } else {
        $('studioViewport')?.querySelector(`[data-vpage="${p}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        syncActiveThumb();
      }
    },
    async stageRedactionBoxes(bytes, name, boxes) {
      const ok = await openDocument(bytes, name, '', {
        openTool: 'redact',
        openRibbon: 'protect',
        restoreAnnotations: [],
        restoreRedo: [],
        restoreRedactions: boxes.map((b) => ({ ...b })),
      });
      if (ok) {
        state.rightOpen = true;
        syncContextualRightPanel();
        redrawAllVisibleOverlays();
      }
      return ok;
    },
    resumeDocument() {
      if (!state.bytes) return;
      syncContextualRightPanel();
      recalculateFitZoom().then(() => renderViewport()).catch(() => {});
    },
    clear: clearAllStudioState,
  };
}
