/**
 * Ops Workspace — Universal Smart File Dropzone & Tool Recommender
 * Inspects dropped/picked files locally (name + MIME) and recommends the best matching tools.
 */
import { getToolById, getCategoryById, getToolIconSvg, escapeHtml } from './tool-registry.js';
import { saveHandoffFile, buildHandoffUrl, wireClipboardPaste } from './file-handoff.js';

const EXTENSION_RULES = [
  {
    match: /\.(pdf)$/i,
    mime: /application\/pdf/i,
    label: 'PDF Document',
    toolIds: ['pdf-edit-text', 'shipping-label-cropper', 'pdf-compress', 'pdf-merge', 'pdf-split', 'file-pipelines'],
  },
  {
    match: /\.(jpe?g|png|webp|bmp|tiff?|svg|heic)$/i,
    mime: /^image\//i,
    label: 'Image / Photo',
    toolIds: ['image-target-compress', 'markup-studio', 'passport-photo', 'image-photo-editor', 'image-converter', 'images-to-pdf'],
  },
  {
    match: /\.(json)$/i,
    mime: /application\/json/i,
    label: 'JSON Data',
    toolIds: ['dev-json', 'spreadsheet-editor', 'data-converter', 'dev-text-diff'],
  },
  {
    match: /\.(csv|xlsx|xls|xml|tsv)$/i,
    mime: /(csv|spreadsheet|excel|xml)/i,
    label: 'Spreadsheet / Data Table',
    toolIds: ['spreadsheet-editor', 'csv-data-cleaner', 'chart-maker-png', 'pivot-table-analyzer', 'data-converter', 'bulk-labels'],
  },
  {
    match: /\.(ya?ml|env|ini|conf|toml)$/i,
    mime: /(yaml|x-yaml)/i,
    label: 'Config / YAML / .ENV',
    toolIds: ['dev-yaml-env', 'dev-json', 'dev-text-diff', 'notepad-plus-editor'],
  },
  {
    match: /\.(docx|md|markdown|rtf|html?|txt)$/i,
    mime: /(wordprocessingml|markdown|rtf|text\/)/i,
    label: 'Document / Text File',
    toolIds: ['dev-markdown-preview', 'doc-converter', 'dev-text-counter', 'dev-text-diff', 'pdf-to-office'],
  },
  {
    match: /\.(mp3|wav|ogg|m4a|flac|aac)$/i,
    mime: /^audio\//i,
    label: 'Audio File',
    toolIds: ['audio-converter', 'dev-hash', 'file-converter'],
  },
  {
    match: /\.(mp4|webm|mov|mkv|avi)$/i,
    mime: /^video\//i,
    label: 'Video Clip',
    toolIds: ['video-gif-converter', 'dev-hash', 'file-converter'],
  },
  {
    match: /\.(zip|tar|epub)$/i,
    mime: /(zip|tar|epub)/i,
    label: 'Archive / E-Book',
    toolIds: ['archive-ebook', 'dev-hash', 'file-converter'],
  },
];

export function detectRecommendedToolsForFile(fileLike = {}) {
  const name = String(fileLike.name || '');
  const type = String(fileLike.type || '');
  const size = Number(fileLike.size) || 0;

  let matchedRule = null;
  for (const rule of EXTENSION_RULES) {
    if (rule.match.test(name) || (type && rule.mime.test(type))) {
      matchedRule = rule;
      break;
    }
  }

  const fallbackIds = ['file-converter', 'dev-hash', 'pdf-studio', 'file-pipelines'];
  const ids = matchedRule ? matchedRule.toolIds : fallbackIds;
  const tools = ids.map((id) => getToolById(id)).filter(Boolean);

  return {
    fileName: name || 'Selected file',
    fileSize: size,
    fileTypeLabel: matchedRule ? matchedRule.label : 'General File',
    tools,
  };
}

function formatFileSize(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function initSmartDropzone({ triggerBtnId, fileInputId, resultPanelId } = {}) {
  if (typeof document === 'undefined') return;
  const triggerBtn = triggerBtnId ? document.getElementById(triggerBtnId) : null;
  const fileInput = fileInputId ? document.getElementById(fileInputId) : null;
  const resultPanel = resultPanelId ? document.getElementById(resultPanelId) : null;

  let overlay = document.getElementById('owSmartDropOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'owSmartDropOverlay';
    overlay.className = 'ow-drop-overlay';
    overlay.hidden = true;
    overlay.innerHTML =
      `<div class="ow-drop-overlay-card">` +
        `<strong>Drop any file to find the best Ops Workspace tool</strong>` +
        `<span>PDF, JPG/PNG/WebP, CSV/XLSX/JSON, Audio, Video, ZIP — analyzed 100% locally in your browser</span>` +
      `</div>`;
    document.body.appendChild(overlay);
  }

  async function showRecommendations(file) {
    if (!file || !resultPanel) return;
    const rec = detectRecommendedToolsForFile(file);
    const saved = await saveHandoffFile(file, file.name, 'Smart Dropzone');
    resultPanel.hidden = false;
    resultPanel.innerHTML =
      `<div class="ow-smart-result-head">` +
        `<div>` +
          `<strong>${escapeHtml(rec.fileName)}</strong>` +
          `<span class="ow-smart-result-meta">${escapeHtml(rec.fileTypeLabel)} &middot; ${escapeHtml(formatFileSize(rec.fileSize))}${saved ? ' &middot; Auto-loads in tool (no re-upload)' : ' &middot; Suggested tools'}</span>` +
        `</div>` +
        `<button type="button" class="ow-smart-close" id="owSmartCloseBtn" aria-label="Close suggestions">&times;</button>` +
      `</div>` +
      `<div class="ow-smart-result-grid">` +
        rec.tools.map((t) => {
          const cat = getCategoryById(t.category);
          const accent = cat ? cat.accent : 'pdf';
          const targetHref = saved ? buildHandoffUrl(t.href) : t.href;
          return (
            `<a class="ow-smart-tool-btn" href="${escapeHtml(targetHref)}" data-tool-id="${escapeHtml(t.id)}">` +
              `<span class="tw-ico tw-ico-sm" data-accent="${escapeHtml(accent)}">${getToolIconSvg(t.icon)}</span>` +
              `<span><strong>${escapeHtml(t.name)}</strong><small>${escapeHtml(cat ? cat.shortName : t.studioLabel)}</small></span>` +
              `<span aria-hidden="true">&rarr;</span>` +
            `</a>`
          );
        }).join('') +
      `</div>`;
    resultPanel.querySelector('#owSmartCloseBtn')?.addEventListener('click', () => {
      resultPanel.hidden = true;
    });
  }

  wireClipboardPaste((files) => {
    if (files[0]) showRecommendations(files[0]);
  });

  if (triggerBtn && fileInput) {
    triggerBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const f = fileInput.files?.[0];
      if (f) showRecommendations(f);
      fileInput.value = '';
    });
  }

  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    dragDepth++;
    overlay.hidden = false;
  });
  window.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) overlay.hidden = true;
  });
  window.addEventListener('drop', (e) => {
    dragDepth = 0;
    overlay.hidden = true;
    const f = e.dataTransfer?.files?.[0];
    if (f) {
      e.preventDefault();
      showRecommendations(f);
    }
  });
}
