/**
 * Ops Workspace — Single-Source Free Tools Registry & Instant Search Engine
 * Every entry maps strictly to an existing, implemented browser-local tool route.
 * Zero placeholder tools, zero fabricated counts, zero external/paid dependencies.
 */

export const RECENT_TOOLS_STORAGE_KEY = 'ops_ws_recent_tools_v1';
export const MAX_RECENT_TOOLS = 6;

export const TOOL_CATEGORIES = [
  {
    id: 'pdf',
    name: 'PDF & Documents',
    shortName: 'PDF & Docs',
    description: 'Edit existing text, merge, split, compress, OCR, sign, redact, and convert PDFs.',
    icon: 'file-text',
    defaultHref: '/pdf-tools.html',
    accent: 'pdf',
  },
  {
    id: 'qr-barcode',
    name: 'QR & Barcode',
    shortName: 'QR & Barcode',
    description: 'Generate 14 QR types, 11 barcode formats, bulk label sheets, and scan live.',
    icon: 'qr-code',
    defaultHref: '/qr-tools.html',
    accent: 'qr',
  },
  {
    id: 'image',
    name: 'Image Tools',
    shortName: 'Image Tools',
    description: 'Convert PNG, JPG, WebP, BMP, TIFF, and SVG, resize, crop, or convert with PDF.',
    icon: 'image',
    defaultHref: '/file-converter.html?tab=imgTab&mode=images',
    accent: 'image',
  },
  {
    id: 'file-conversion',
    name: 'File Conversion',
    shortName: 'File Converter',
    description: 'Convert spreadsheets, documents, audio, video, GIFs, ZIP/TAR archives, and EPUBs.',
    icon: 'shuffle',
    defaultHref: '/file-converter.html',
    accent: 'convert',
  },
  {
    id: 'productivity',
    name: 'Productivity Tools',
    shortName: 'Productivity',
    description: 'Batch PDF queues, reusable workflows, document Q&A, page composer, and preflight.',
    icon: 'layers',
    defaultHref: '/pdf-tools.html?tool=workflow',
    accent: 'prod',
  },
];

export const TOOL_REGISTRY = [
  // =========================================================================
  // PDF & DOCUMENTS
  // =========================================================================
  {
    id: 'pdf-edit-text',
    name: 'Edit PDF Text',
    shortDesc: 'Click existing text on a PDF page to rewrite, replace, restyle, or delete in-place.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=edit_existing_text',
    icon: 'text-cursor',
    popular: true,
    popularOrder: 1,
    badge: 'New',
    studioLabel: 'PDF Studio',
    tasks: ['edit pdf text', 'edit existing pdf text', 'modify text in pdf', 'replace pdf text', 'change pdf text', 'delete pdf text', 'rewrite pdf'],
    keywords: ['pdf editor', 'content stream', 'font', 'color', 'text edit', 'pdf'],
  },
  {
    id: 'pdf-merge',
    name: 'Merge PDF',
    shortDesc: 'Combine multiple PDF documents into a single file in your chosen page order.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=merge',
    icon: 'merge',
    popular: true,
    popularOrder: 2,
    badge: 'Popular',
    studioLabel: 'PDF Studio',
    tasks: ['merge pdf', 'combine pdf', 'join pdf files', 'append pdf'],
    keywords: ['merger', 'combine', 'concat', 'join', 'documents', 'pdf'],
  },
  {
    id: 'pdf-compress',
    name: 'Compress PDF',
    shortDesc: 'Reduce PDF file size with lossless, image-only, or target-KB optimization.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=compress',
    icon: 'compress',
    popular: true,
    popularOrder: 3,
    badge: 'Popular',
    studioLabel: 'PDF Studio',
    tasks: ['compress pdf', 'reduce pdf size', 'shrink pdf', 'optimize pdf', 'smaller pdf'],
    keywords: ['size', 'kb', 'mb', 'compression', 'lossless', 'pdf'],
  },
  {
    id: 'pdf-split',
    name: 'Split & Extract PDF',
    shortDesc: 'Split a PDF by page ranges, fixed intervals, or extract selected pages as ZIP.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=split',
    icon: 'scissors',
    popular: true,
    popularOrder: 4,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['split pdf', 'extract pdf pages', 'separate pdf', 'cut pdf pages'],
    keywords: ['pages', 'range', 'extract', 'splitter', 'pdf'],
  },
  {
    id: 'pdf-to-office',
    name: 'PDF ↔ Word / Excel / PPT',
    shortDesc: 'Convert PDFs to DOCX, XLSX, PPTX, HTML, or TXT—and Office files back to PDF.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=office',
    icon: 'file-spreadsheet',
    popular: true,
    popularOrder: 5,
    badge: 'Popular',
    studioLabel: 'PDF Studio',
    tasks: ['pdf to word', 'pdf to excel', 'pdf to ppt', 'word to pdf', 'docx to pdf', 'convert pdf'],
    keywords: ['office', 'docx', 'xlsx', 'pptx', 'word', 'excel', 'powerpoint', 'pdf'],
  },
  {
    id: 'pdf-studio',
    name: 'PDF Studio (All-in-One)',
    shortDesc: 'Open, read, edit, annotate, convert, and organize PDFs in one browser studio.',
    category: 'pdf',
    href: '/pdf-tools.html',
    icon: 'file-text',
    popular: true,
    popularOrder: 6,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['open pdf', 'pdf tools', 'read pdf', 'view pdf', 'pdf reader'],
    keywords: ['suite', 'viewer', 'workspace', 'reader', 'pdf'],
  },
  {
    id: 'pdf-organize',
    name: 'Organize & Rotate Pages',
    shortDesc: 'Reorder thumbnails, rotate, crop, normalize A4/Letter sizes, or build booklets.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=organize',
    icon: 'layout-grid',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['rotate pdf', 'reorder pdf pages', 'crop pdf', 'organize pdf', 'booklet pdf'],
    keywords: ['thumbnails', 'a4', 'letter', 'reverse', 'delete pages', 'pdf'],
  },
  {
    id: 'pdf-ocr',
    name: 'OCR & Scan Enhancement',
    shortDesc: 'Deskew scans, clean shadows, run local OCR, and export searchable PDFs.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=ocr',
    icon: 'scan-text',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['ocr pdf', 'searchable pdf', 'extract text from scan', 'deskew pdf', 'enhance scan'],
    keywords: ['tesseract', 'scanned', 'recognize text', 'cleanup', 'pdf'],
  },
  {
    id: 'pdf-redact',
    name: 'Permanent PDF Redact',
    shortDesc: 'Detect and permanently burn out sensitive text at 216 DPI with zero residual text.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=sec_redact',
    icon: 'shield-off',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['redact pdf', 'black out pdf', 'hide sensitive info in pdf', 'remove pii pdf'],
    keywords: ['privacy', 'sanitize', 'burn', 'pii', 'security', 'pdf'],
  },
  {
    id: 'pdf-protect',
    name: 'Protect & Unlock PDF',
    shortDesc: 'Encrypt PDFs with passwords and permissions or unlock PDFs you own.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=security',
    icon: 'lock',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['protect pdf', 'lock pdf', 'password pdf', 'encrypt pdf', 'unlock pdf'],
    keywords: ['security', 'password', 'permissions', 'decrypt', 'pdf'],
  },
  {
    id: 'pdf-forms',
    name: 'PDF Visual Forms Studio',
    shortDesc: 'Create interactive AcroForm inputs, checkboxes, radios, dropdowns, and dates.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=forms',
    icon: 'form-input',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['create pdf form', 'fillable pdf', 'edit pdf form', 'acroform'],
    keywords: ['checkbox', 'dropdown', 'fields', 'flatten', 'pdf'],
  },
  {
    id: 'pdf-sign',
    name: 'Sign & Annotate PDF',
    shortDesc: 'Draw handwritten visual signatures, highlight text, add stamps, and comment.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=edit_sign',
    icon: 'pen-tool',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['sign pdf', 'add signature to pdf', 'annotate pdf', 'highlight pdf'],
    keywords: ['signature', 'draw', 'markup', 'comment', 'stamp', 'pdf'],
  },
  {
    id: 'pdf-watermark',
    name: 'Watermark & Page Numbers',
    shortDesc: 'Add vector text or logo watermarks, running headers/footers, and page numbers.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=stamp',
    icon: 'stamp',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['watermark pdf', 'add page numbers to pdf', 'pdf header footer'],
    keywords: ['logo', 'confidential', 'numbering', 'stamp', 'pdf'],
  },
  {
    id: 'pdf-compare',
    name: 'Compare 2 PDFs',
    shortDesc: 'Spot visual pixel differences and text additions or deletions side-by-side.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=enterprise',
    icon: 'diff',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['compare pdf', 'diff pdf', 'find changes between two pdfs'],
    keywords: ['heatmap', 'side by side', 'review', 'changes', 'pdf'],
  },

  // =========================================================================
  // QR & BARCODE
  // =========================================================================
  {
    id: 'qr-generator',
    name: 'QR Code Generator',
    shortDesc: 'Create URL, Wi-Fi, vCard, UPI, SMS, and text QR codes with PNG/SVG export.',
    category: 'qr-barcode',
    href: '/qr-tools.html?section=create&kind=qrTab',
    icon: 'qr-code',
    popular: true,
    popularOrder: 7,
    badge: 'Popular',
    studioLabel: 'QR & Barcode Studio',
    tasks: ['create qr code', 'generate qr code', 'make qr code', 'wifi qr', 'upi qr', 'vcard qr'],
    keywords: ['qr', 'svg', 'png', 'link', 'contact', 'payment'],
  },
  {
    id: 'barcode-generator',
    name: 'Barcode Generator',
    shortDesc: 'Generate Code 128, EAN-13, UPC-A, Code 39, ITF, and shipping barcodes.',
    category: 'qr-barcode',
    href: '/qr-tools.html?section=create&kind=barcodeTab',
    icon: 'barcode',
    popular: true,
    popularOrder: 8,
    badge: 'Popular',
    studioLabel: 'QR & Barcode Studio',
    tasks: ['generate barcode', 'create barcode', 'make barcode', 'code 128', 'ean 13', 'upc barcode'],
    keywords: ['sku', 'shipping', 'label', 'ean', 'upc', 'code39', 'itf', 'barcode'],
  },
  {
    id: 'barcode-scanner',
    name: 'QR & Barcode Scanner',
    shortDesc: 'Scan QR codes and linear barcodes using your camera or uploaded label images.',
    category: 'qr-barcode',
    href: '/qr-tools.html?section=scan',
    icon: 'scan-line',
    popular: true,
    popularOrder: 9,
    badge: null,
    studioLabel: 'QR & Barcode Studio',
    tasks: ['scan barcode', 'scan qr code', 'read barcode from image', 'decode qr'],
    keywords: ['camera', 'decoder', 'scanner', 'webcam', 'barcode', 'qr'],
  },
  {
    id: 'bulk-labels',
    name: 'Bulk QR & Barcode Sheets',
    shortDesc: 'Import CSV lists to batch-generate shipping labels, stickers, and ZIP packs.',
    category: 'qr-barcode',
    href: '/qr-tools.html?section=bulk',
    icon: 'grid',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'QR & Barcode Studio',
    tasks: ['bulk barcode', 'bulk qr codes', 'csv to barcode', 'print label sheet'],
    keywords: ['batch', 'csv', 'zip', 'thermal', 'labels', 'warehouse'],
  },
  {
    id: 'label-designer',
    name: 'QR Design & Print Studio',
    shortDesc: 'Customize colors, gradients, frames, logos, and 300–600 DPI print sheets.',
    category: 'qr-barcode',
    href: '/qr-tools.html?section=design&kind=qrTab',
    icon: 'palette',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'QR & Barcode Studio',
    tasks: ['design qr code', 'qr code with logo', 'print qr sheet', 'custom qr'],
    keywords: ['frame', 'logo', 'dpi', 'print', 'branding', 'qr'],
  },

  // =========================================================================
  // IMAGE TOOLS
  // =========================================================================
  {
    id: 'image-converter',
    name: 'Image Converter & Resizer',
    shortDesc: 'Convert PNG, JPG, WebP, BMP, TIFF, and SVG with resize, crop, rotate, and DPI.',
    category: 'image',
    href: '/file-converter.html?tab=imgTab&mode=images',
    icon: 'image',
    popular: true,
    popularOrder: 11,
    badge: 'Popular',
    studioLabel: 'File Converter',
    tasks: ['resize image', 'convert image', 'png to jpg', 'webp to png', 'crop image', 'compress image', 'svg to png'],
    keywords: ['jpg', 'png', 'webp', 'bmp', 'tiff', 'svg', 'dpi', 'exif', 'photo'],
  },
  {
    id: 'pdf-to-images',
    name: 'PDF to Images (JPG / PNG)',
    shortDesc: 'Export PDF pages as crisp, high-resolution JPG, PNG, or WebP images.',
    category: 'image',
    href: '/pdf-tools.html?tool=pdf2img',
    icon: 'file-image',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['pdf to jpg', 'pdf to png', 'pdf to image', 'save pdf as image'],
    keywords: ['render', 'export', 'pages', 'webp', 'png', 'jpg'],
  },
  {
    id: 'images-to-pdf',
    name: 'Images to PDF',
    shortDesc: 'Combine multiple JPG, PNG, or WebP images into a clean A4 or exact-fit PDF.',
    category: 'image',
    href: '/pdf-tools.html?tool=img2pdf',
    icon: 'images',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['jpg to pdf', 'png to pdf', 'images to pdf', 'photos to pdf'],
    keywords: ['combine images', 'a4', 'letter', 'scan to pdf', 'jpg', 'png'],
  },

  // =========================================================================
  // FILE CONVERSION
  // =========================================================================
  {
    id: 'file-converter',
    name: 'Universal File Converter',
    shortDesc: 'Convert images, documents, spreadsheets, audio, video, and archives locally.',
    category: 'file-conversion',
    href: '/file-converter.html',
    icon: 'shuffle',
    popular: true,
    popularOrder: 10,
    badge: 'Popular',
    studioLabel: 'File Converter',
    tasks: ['convert files', 'file converter', 'change file format', 'online converter'],
    keywords: ['universal', 'format', 'browser', 'local', 'conversion'],
  },
  {
    id: 'data-converter',
    name: 'CSV / XLSX / JSON / XML',
    shortDesc: 'Transform CSV, Excel XLSX, JSON, and XML tables with formula-safe exports.',
    category: 'file-conversion',
    href: '/file-converter.html?tab=docTab&mode=data',
    icon: 'table',
    popular: true,
    popularOrder: 12,
    badge: null,
    studioLabel: 'File Converter',
    tasks: ['csv to xlsx', 'excel to csv', 'json to csv', 'csv to json', 'xml to json', 'convert spreadsheet'],
    keywords: ['spreadsheet', 'data', 'excel', 'csv', 'xlsx', 'json', 'xml'],
  },
  {
    id: 'doc-converter',
    name: 'DOCX / Markdown / HTML',
    shortDesc: 'Convert Word DOCX, Markdown, RTF, HTML, and TXT documents to PDF or text.',
    category: 'file-conversion',
    href: '/file-converter.html?tab=docTab&mode=documents',
    icon: 'file-code',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'File Converter',
    tasks: ['docx to pdf', 'markdown to pdf', 'html to pdf', 'rtf to txt', 'convert document'],
    keywords: ['word', 'md', 'html', 'rtf', 'txt', 'document'],
  },
  {
    id: 'audio-converter',
    name: 'Audio Converter & Trimmer',
    shortDesc: 'Convert WAV, MP3, OGG, and M4A with browser trim, gain, and normalization.',
    category: 'file-conversion',
    href: '/file-converter.html?tab=audioTab&mode=audio',
    icon: 'music',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'File Converter',
    tasks: ['convert audio', 'wav to mp3', 'mp3 to wav', 'trim audio', 'normalize audio'],
    keywords: ['sound', 'mp3', 'wav', 'ogg', 'm4a', 'flac'],
  },
  {
    id: 'video-gif-converter',
    name: 'Video & GIF Converter',
    shortDesc: 'Turn MP4 or WebM clips into animated GIFs, PNG frames, or extracted audio.',
    category: 'file-conversion',
    href: '/file-converter.html?tab=videoTab&mode=video',
    icon: 'film',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'File Converter',
    tasks: ['video to gif', 'mp4 to gif', 'extract audio from video', 'mp4 to webm', 'video converter'],
    keywords: ['gif', 'mp4', 'webm', 'frames', 'clip', 'video'],
  },
  {
    id: 'archive-ebook',
    name: 'ZIP / TAR & EPUB Tool',
    shortDesc: 'Inspect, extract, or create ZIP/TAR archives and convert DRM-free EPUB books.',
    category: 'file-conversion',
    href: '/file-converter.html?tab=archiveTab&mode=archives',
    icon: 'archive',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'File Converter',
    tasks: ['unzip file', 'create zip', 'extract tar', 'epub to pdf', 'epub to txt'],
    keywords: ['zip', 'tar', 'archive', 'ebook', 'epub', 'compress'],
  },

  // =========================================================================
  // PRODUCTIVITY TOOLS
  // =========================================================================
  {
    id: 'doc-intelligence',
    name: 'Document Intelligence & Q&A',
    shortDesc: 'Extract outlines, tables, and structured patterns with local cross-doc search.',
    category: 'productivity',
    href: '/pdf-tools.html?tool=intelligence',
    icon: 'search-check',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['extract tables from pdf', 'search across pdfs', 'document outline', 'pdf qa'],
    keywords: ['intelligence', 'tables', 'outline', 'patterns', 'csv', 'json'],
  },
  {
    id: 'pdf-batch',
    name: 'Batch PDF Processor',
    shortDesc: 'Process multiple PDFs sequentially with pause, resume, retry, and ZIP export.',
    category: 'productivity',
    href: '/pdf-tools.html?tool=batch',
    icon: 'list-checks',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['batch process pdf', 'bulk pdf compress', 'bulk watermark pdf', 'pdf queue'],
    keywords: ['bulk', 'queue', 'automation', 'multiple files', 'zip'],
  },
  {
    id: 'pdf-workflow',
    name: 'PDF Workflow Builder',
    shortDesc: 'Chain multiple PDF actions into reusable local pipelines and saved presets.',
    category: 'productivity',
    href: '/pdf-tools.html?tool=workflow',
    icon: 'workflow',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['pdf workflow', 'automate pdf steps', 'chain pdf tools', 'pdf pipeline'],
    keywords: ['presets', 'automation', 'pipeline', 'multi-step'],
  },
  {
    id: 'pdf-composer',
    name: 'Multi-PDF Page Composer',
    shortDesc: 'Browse page decks side-by-side and copy pages across multiple open PDFs.',
    category: 'productivity',
    href: '/pdf-tools.html?tool=composer',
    icon: 'columns',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['compose pdf', 'copy pages between pdfs', 'assemble document'],
    keywords: ['multi-document', 'decks', 'pages', 'assemble'],
  },
  {
    id: 'pdf-bates',
    name: 'Bates Numbering',
    shortDesc: 'Stamp sequential compliance or legal Bates identifiers across document pages.',
    category: 'productivity',
    href: '/pdf-tools.html?tool=ent_bates',
    icon: 'hash',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['bates numbering', 'legal numbering pdf', 'stamp sequential id'],
    keywords: ['compliance', 'legal', 'case', 'numbering', 'pdf'],
  },
  {
    id: 'pdf-preflight',
    name: 'PDF Preflight & Audit',
    shortDesc: 'Run a 12-check accessibility, font, and structural audit with JSON report.',
    category: 'productivity',
    href: '/pdf-tools.html?tool=ent_props',
    icon: 'clipboard-check',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['pdf preflight', 'check pdf accessibility', 'audit pdf fonts', 'inspect pdf'],
    keywords: ['fonts', 'compliance', 'audit', 'report', 'metadata'],
  },
];

const CATEGORY_MAP = new Map(TOOL_CATEGORIES.map((c) => [c.id, c]));
const TOOL_MAP = new Map(TOOL_REGISTRY.map((t) => [t.id, t]));

export function getCategoryById(id) {
  return CATEGORY_MAP.get(id) || null;
}

export function getToolById(id) {
  return TOOL_MAP.get(id) || null;
}

/**
 * Dynamically computes real category counts & sample tools directly from TOOL_REGISTRY.
 * Zero hardcoded totals.
 */
export function getCategoriesWithCounts() {
  return TOOL_CATEGORIES.map((cat) => {
    const tools = TOOL_REGISTRY.filter((t) => t.category === cat.id);
    return {
      ...cat,
      count: tools.length,
      examples: tools.slice(0, 3),
    };
  });
}

export function getPopularTools(limit = 12) {
  return TOOL_REGISTRY
    .filter((t) => t.popular)
    .sort((a, b) => a.popularOrder - b.popularOrder)
    .slice(0, limit);
}

/**
 * Fast client-side ranked search across tool names, tasks/actions, descriptions,
 * keywords, and category names. Supports optional category filter.
 */
export function searchTools(rawQuery = '', { category = 'all', limit = 100 } = {}) {
  const q = String(rawQuery || '').trim().toLowerCase();
  const catFilter = category && category !== 'all' ? String(category) : 'all';

  const pool = catFilter === 'all'
    ? TOOL_REGISTRY
    : TOOL_REGISTRY.filter((t) => t.category === catFilter);

  if (!q) {
    return pool.slice(0, limit);
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored = [];

  for (const tool of pool) {
    const nameL = tool.name.toLowerCase();
    const descL = tool.shortDesc.toLowerCase();
    const cat = CATEGORY_MAP.get(tool.category);
    const catNameL = cat ? `${cat.name} ${cat.shortName}`.toLowerCase() : '';
    const tasksL = (tool.tasks || []).map((x) => x.toLowerCase());
    const kwL = (tool.keywords || []).map((x) => x.toLowerCase());
    const haystack = `${nameL} ${tasksL.join(' ')} ${kwL.join(' ')} ${catNameL} ${descL}`;

    // Every whitespace token must appear somewhere in the searchable fields
    if (!tokens.every((tok) => haystack.includes(tok))) continue;

    let score = 0;
    if (nameL === q) score += 120;
    else if (nameL.startsWith(q)) score += 95;
    else if (nameL.includes(q)) score += 75;

    for (const task of tasksL) {
      if (task === q) score += 110;
      else if (task.startsWith(q)) score += 85;
      else if (task.includes(q)) score += 65;
    }

    for (const tok of tokens) {
      if (nameL.includes(tok)) score += 26;
      if (tasksL.some((t) => t.includes(tok))) score += 20;
      if (kwL.some((k) => k === tok)) score += 18;
      else if (kwL.some((k) => k.includes(tok))) score += 12;
      if (catNameL.includes(tok)) score += 8;
      if (descL.includes(tok)) score += 6;
    }

    if (tool.popular) score += 5;

    scored.push({ tool, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.tool.popularOrder - b.tool.popularOrder || a.tool.name.localeCompare(b.tool.name);
  });

  return scored.slice(0, limit).map((s) => s.tool);
}

/**
 * Lightweight browser-local Recently Used Tool IDs.
 * Stores ONLY valid tool IDs in localStorage — zero files, zero PII, zero server calls.
 */
export function getRecentToolIds(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_TOOLS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id) => typeof id === 'string' && TOOL_MAP.has(id)).slice(0, MAX_RECENT_TOOLS);
  } catch {
    return [];
  }
}

export function getRecentTools(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  return getRecentToolIds(storage).map((id) => TOOL_MAP.get(id)).filter(Boolean);
}

export function recordRecentTool(toolId, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage || !TOOL_MAP.has(toolId)) return [];
  const next = [toolId, ...getRecentToolIds(storage).filter((id) => id !== toolId)].slice(0, MAX_RECENT_TOOLS);
  try {
    storage.setItem(RECENT_TOOLS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota or private-browsing storage errors cleanly
  }
  return next;
}

export function clearRecentTools(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return;
  try {
    storage.removeItem(RECENT_TOOLS_STORAGE_KEY);
  } catch {
    // Ignore storage access errors cleanly
  }
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ICON_PATHS = {
  'text-cursor': '<path d="M5 4h14M12 4v16M8 20h8"/><path d="M16 12h4m-2-2v4"/>',
  merge: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
  compress: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12"/>',
  'file-spreadsheet': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8M11 13v4"/>',
  'file-text': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  'layout-grid': '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  'scan-text': '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 9h10M7 13h10M7 17h6"/>',
  'shield-off': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12h6"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  'form-input': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h6M7 14h10"/>',
  'pen-tool': '<path d="m12 19 7-7 3 3-7 7-3-3z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="m2 2 7.586 7.586"/>',
  stamp: '<path d="M5 20h14M6 16h12v2H6zM10 16V9a2 2 0 1 1 4 0v7"/>',
  diff: '<path d="M12 3v18M4 7h4M6 5v4M16 17h4M4 17h4M16 7h4"/>',
  'qr-code': '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14h1v1h-1zM14 20h1v1h-1zM18 18h3v3h-3z"/>',
  barcode: '<path d="M3 5v14M7 5v14M10 5v14M14 5v14M17 5v14M21 5v14"/>',
  'scan-line': '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M4 12h16"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  palette: '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1"/><circle cx="15" cy="10" r="1"/><circle cx="12" cy="15" r="1"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  'file-image': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><circle cx="10" cy="13" r="1.5"/><path d="m20 17-3-3-5 5"/>',
  images: '<rect x="5" y="5" width="16" height="14" rx="2"/><path d="M3 15V7a2 2 0 0 1 2-2h10"/><path d="m21 15-4-4-6 6"/>',
  shuffle: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
  'file-code': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M10 13l-2 2 2 2M14 13l2 2-2 2"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  film: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16M17 4v16M2 12h20"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7l10-5z"/><path d="m2 12 10 5 10-5M2 17l10 5 10-5"/>',
  'search-check': '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3M8.5 11l1.8 1.8L14 9"/>',
  'list-checks': '<path d="M10 6h11M10 12h11M10 18h11M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
  workflow: '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><path d="M9 6h3a3 3 0 0 1 3 3v6"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  hash: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  'clipboard-check': '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 2h6v4H9zM9 13l2 2 4-4"/>',
};

export function getToolIconSvg(iconName = 'file-text') {
  const inner = ICON_PATHS[iconName] || ICON_PATHS['file-text'];
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}
