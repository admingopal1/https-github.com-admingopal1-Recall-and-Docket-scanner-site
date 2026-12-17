/**
 * Ops Workspace — Single-Source Free Tools Registry & Instant Search Engine
 * Every entry maps strictly to an existing, implemented browser-local tool route.
 * Zero placeholder tools, zero fabricated counts, zero external/paid dependencies.
 */

export const RECENT_TOOLS_STORAGE_KEY = 'ops_ws_recent_tools_v1';
export const MAX_RECENT_TOOLS = 6;
export const FAVORITE_TOOLS_STORAGE_KEY = 'ops_ws_favorite_tools_v1';
export const MAX_FAVORITE_TOOLS = 12;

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
    name: 'Image & Photo Studio',
    shortName: 'Image Studio',
    description: 'Compress photos to exact KB targets, batch-optimize, edit with filters & crop, or convert formats.',
    icon: 'image',
    defaultHref: '/image-studio.html',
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
    id: 'text-dev',
    name: 'Text, Security & Dev',
    shortName: 'Text & Dev',
    description: 'Format JSON, diff text, count words, generate passwords, SHA-256 checksums, JWT, WCAG colors, and UUIDs.',
    icon: 'terminal',
    defaultHref: '/utility-tools.html',
    accent: 'dev',
  },
  {
    id: 'productivity',
    name: 'Business & Productivity',
    shortName: 'Productivity',
    description: 'GST invoices, e-commerce calculators, resume PDF builder, file pipelines, and batch PDF tools.',
    icon: 'layers',
    defaultHref: '/business-tools.html',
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
  {
    id: 'pdf-overlay-letterhead',
    name: 'Overlay PDF & Letterhead',
    shortDesc: 'Stamp vector stationery behind or an overlay PDF on top of every page locally.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=pdf24_overlay',
    icon: 'layers',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['overlay pdf', 'add letterhead to pdf', 'background paper pdf'],
    keywords: ['letterhead', 'underlay', 'overlay', 'stationery', 'template', 'pdf'],
  },
  {
    id: 'pdf-alternate-mix',
    name: 'Alternate & Mix PDFs',
    shortDesc: 'Interleave odd/front and even/back scanned PDF stacks with optional reverse order.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=pdf24_interleave',
    icon: 'merge',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['alternate and mix pdf', 'interleave pdf pages', 'combine odd and even scans'],
    keywords: ['interleave', 'duplex', 'alternate', 'mix', 'scanner', 'pdf'],
  },
  {
    id: 'pdf-grayscale-bw',
    name: 'PDF to Grayscale / B&W',
    shortDesc: 'Convert color PDFs to ink-saving grayscale, high-contrast B&W, or warm sepia.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=pdf24_grayscale',
    icon: 'sliders',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['pdf to grayscale', 'pdf to black and white', 'convert pdf to bw'],
    keywords: ['grayscale', 'black and white', 'monochrome', 'print', 'ink', 'pdf'],
  },
  {
    id: 'pdf-invert-dark',
    name: 'Invert PDF Colors (Dark)',
    shortDesc: 'Generate dark-mode inverted PDFs for comfortable night reading with live preview.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=pdf24_invert',
    icon: 'sliders',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['invert pdf colors', 'dark mode pdf', 'night mode pdf'],
    keywords: ['invert', 'dark mode', 'night reading', 'negative', 'pdf'],
  },
  {
    id: 'pdf-flatten',
    name: 'Flatten PDF (2-Mode)',
    shortDesc: 'Lock AcroForm fields & annotations or raster-flatten pages into non-editable PDFs.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=pdf24_flatten',
    icon: 'lock',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['flatten pdf', 'lock pdf forms', 'remove blank pages pdf'],
    keywords: ['flatten', 'read only', 'forms', 'blank pages', 'print safe', 'pdf'],
  },
  {
    id: 'pdf-page-size-cut',
    name: 'Change Page Size & Cut 2-Up',
    shortDesc: 'Resize PDFs to A3–A6, B5, Letter, Legal, Tabloid, or custom mm, or cut 2-up book scans.',
    category: 'pdf',
    href: '/pdf-tools.html?tool=pdf24_pagesize',
    icon: 'crop',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'PDF Studio',
    tasks: ['change pdf page size', 'resize pdf to a4', 'cut 2-up pdf scan in half'],
    keywords: ['page size', 'a3', 'a4', 'a5', 'margins', 'cut 2-up', 'book scan', 'pdf'],
  },
  {
    id: 'bulk-pdf-fixer',
    name: 'Bulk PDF Fixer & Extension Repair',
    shortDesc: 'Scan batches for %PDF- headers, restore missing or wrong .pdf extensions, filter fake PDFs, and export STORE ZIPs.',
    category: 'pdf',
    href: '/bulk-pdf-fixer.html',
    icon: 'search-check',
    popular: true,
    popularOrder: 6.4,
    badge: 'Pro',
    studioLabel: 'Bulk PDF Fixer',
    formats: 'PDF · Folder · ZIP',
    tasks: [
      'bulk pdf fixer',
      'fix missing pdf extension',
      'add pdf extension to files',
      'restore pdf extension',
      'detect fake pdf',
      'verify pdf files in bulk',
      'repair extensionless pdfs',
    ],
    keywords: ['bulk', 'fixer', 'extension', 'missing .pdf', 'signature', 'header', '%pdf', 'zip', 'batch', 'verify', 'pdf'],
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
    tasks: ['generate barcode', 'create barcode', 'make barcode', 'create barcode label', 'code 128', 'ean 13', 'upc barcode'],
    keywords: ['sku', 'shipping', 'label', 'labels', 'ean', 'upc', 'code39', 'itf', 'barcode'],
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
    tasks: ['create barcode labels', 'make barcode labels', 'bulk barcode', 'bulk qr codes', 'csv to barcode', 'print label sheet'],
    keywords: ['batch', 'csv', 'zip', 'thermal', 'labels', 'barcode', 'create', 'warehouse'],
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
  // IMAGE & PHOTO STUDIO
  // =========================================================================
  {
    id: 'markup-studio',
    name: 'Screenshot Markup & Privacy Blur',
    shortDesc: 'Draw arrows, step badges, boxes, highlights, text callouts, and permanent pixelate privacy blur with touch & stylus.',
    category: 'image',
    href: '/markup-studio.html',
    icon: 'pen-tool',
    popular: true,
    popularOrder: 5.2,
    badge: 'New',
    studioLabel: 'Markup Studio',
    tasks: [
      'annotate screenshot',
      'annotate image',
      'blur screenshot',
      'blur sensitive info',
      'pixelate image',
      'redact screenshot',
      'draw arrow on image',
      'screenshot markup',
      'add callout to screenshot',
    ],
    keywords: ['screenshot', 'markup', 'annotate', 'blur', 'pixelate', 'mosaic', 'redact', 'arrow', 'callout', 'highlight', 'pen', 'touch', 'privacy'],
  },
  {
    id: 'image-target-compress',
    name: 'Compress Image to Target KB',
    shortDesc: 'Shrink JPG, PNG, or WebP to exact KB targets (50KB, 100KB, 200KB) with batch ZIP & split preview.',
    category: 'image',
    href: '/image-studio.html?tool=compress',
    icon: 'compress',
    popular: true,
    popularOrder: 5.5,
    badge: 'New',
    studioLabel: 'Image Studio',
    tasks: ['compress image', 'reduce image size', 'compress photo to 100kb', 'compress image to 50kb', 'compress image to 200kb', 'target kb image', 'batch image compressor', 'shrink jpg'],
    keywords: ['compressor', 'kb', 'mb', 'jpg', 'png', 'webp', 'optimize', 'batch', 'photo', 'size'],
  },
  {
    id: 'image-photo-editor',
    name: 'Express Photo Studio & BG Remover',
    shortDesc: 'Remove backgrounds, add styled text & badges, apply 14 looks & duotone, frame social posts, and draw locally.',
    category: 'image',
    href: '/image-studio.html?tool=editor',
    icon: 'sliders',
    popular: true,
    popularOrder: 5.6,
    badge: 'Pro',
    studioLabel: 'Image Studio',
    tasks: ['edit photo', 'photo editor', 'remove background', 'adobe express', 'add text to photo', 'duotone', 'social media post', 'crop photo', 'add watermark to image', 'image filters', 'auto enhance'],
    keywords: ['express', 'background remover', 'cutout', 'text', 'stickers', 'badges', 'duotone', 'sharpen', 'frames', 'layers', 'filters', 'crop', 'watermark', 'photo'],
  },
  {
    id: 'passport-photo',
    name: 'Passport & ID Photo Maker',
    shortDesc: 'Create 35×45mm, 2×2 in, PAN & exam ID photos with background cleanup, target KB & 300-DPI sheets.',
    category: 'image',
    href: '/media-studio.html?tool=passport',
    icon: 'id-card',
    popular: true,
    popularOrder: 5.8,
    badge: 'New',
    studioLabel: 'Media Studio',
    tasks: ['passport photo maker', 'id photo', '35x45mm photo', 'pan card photo', 'change photo background white', 'passport photo sheet a4'],
    keywords: ['passport', 'visa', 'pan', 'ssc', 'upsc', 'background', '300 dpi', 'print sheet', 'photo'],
  },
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
    tasks: ['resize image', 'convert image', 'png to jpg', 'webp to png', 'crop image', 'svg to png'],
    keywords: ['jpg', 'png', 'webp', 'bmp', 'tiff', 'svg', 'dpi', 'exif', 'photo', 'compress'],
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
    tasks: ['convert image to pdf', 'image to pdf', 'jpg to pdf', 'png to pdf', 'images to pdf', 'photos to pdf', 'convert photo to pdf'],
    keywords: ['convert', 'image', 'pdf', 'combine images', 'a4', 'letter', 'scan to pdf', 'jpg', 'png'],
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
  {
    id: 'screen-voice-recorder',
    name: 'Screen & Voice Recorder',
    shortDesc: 'Record your screen, browser tab, or microphone audio with live waveform and instant local download.',
    category: 'file-conversion',
    href: '/media-studio.html?tool=screen',
    icon: 'video',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Media Studio',
    tasks: ['screen recorder', 'record screen online', 'voice recorder', 'record audio', 'record tab'],
    keywords: ['screen', 'capture', 'webm', 'microphone', 'audio', 'voice', 'recorder'],
  },

  // =========================================================================
  // TEXT, SECURITY & DEV UTILITIES
  // =========================================================================
  {
    id: 'dev-json',
    name: 'JSON Formatter & Validator',
    shortDesc: 'Prettify, minify, sort keys, validate syntax with exact error lines, and copy clean JSON.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=json',
    icon: 'braces',
    popular: true,
    popularOrder: 11.5,
    badge: 'New',
    studioLabel: 'Text & Dev Suite',
    tasks: ['format json', 'json formatter', 'json validator', 'minify json', 'prettify json', 'sort json keys'],
    keywords: ['json', 'lint', 'beautify', 'api', 'developer', 'syntax'],
  },
  {
    id: 'dev-js-viewer',
    name: 'JavaScript Viewer, Beautifier & Sandbox',
    shortDesc: 'Format, minify, validate syntax, explore functions/classes, and run JS in an isolated Worker sandbox.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=js',
    icon: 'file-code',
    popular: true,
    popularOrder: 10.5,
    badge: 'New',
    studioLabel: 'Text & Dev Suite',
    tasks: ['javascript viewer', 'js beautifier', 'format javascript', 'minify javascript', 'run javascript online', 'js syntax validator'],
    keywords: ['javascript', 'js', 'viewer', 'beautify', 'formatter', 'minify', 'sandbox', 'console', 'outline', 'ast'],
  },
  {
    id: 'notepad-plus-editor',
    name: 'Notepad++ Online Code Editor',
    shortDesc: 'Multi-tab syntax-highlighted editor for 20+ languages with regex find/replace, live HTML/JS preview, Zen mode, diff, and PIN-encrypted locker.',
    category: 'text-dev',
    href: '/notepad-studio.html',
    icon: 'file-code',
    popular: true,
    popularOrder: 10.2,
    badge: 'New',
    studioLabel: 'Notepad++ Studio',
    tasks: ['notepad++', 'notepadplus', 'code editor', 'online text editor', 'syntax highlighting', 'html live preview', 'markdown preview'],
    keywords: ['notepad++', 'notepadplus', 'editor', 'ide', 'tabs', 'regex', 'find replace', 'zen mode', 'locker', 'aes', 'diff', 'zip'],
  },
  {
    id: 'dev-text-counter',
    name: 'Word Counter & Case Tools',
    shortDesc: 'Count words, characters, sentences, reading time, convert case, sort, and deduplicate lines.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=text',
    icon: 'type',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Text & Dev Suite',
    tasks: ['word counter', 'character count', 'case converter', 'remove duplicate lines', 'slugify text', 'sort lines'],
    keywords: ['text', 'uppercase', 'lowercase', 'title case', 'camelCase', 'reading time', 'deduplicate'],
  },
  {
    id: 'dev-text-diff',
    name: 'Text Diff & Compare',
    shortDesc: 'Compare two texts or code blocks line-by-line to inspect additions, deletions, and unchanged lines.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=diff',
    icon: 'diff',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Text & Dev Suite',
    tasks: ['compare text', 'text diff', 'diff checker', 'compare two files', 'line diff'],
    keywords: ['compare', 'difference', 'code', 'merge', 'changes', 'lcs'],
  },
  {
    id: 'dev-password',
    name: 'Password & Passphrase Gen',
    shortDesc: 'Generate cryptographically random passwords or passphrases with live entropy & crack-time score.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=password',
    icon: 'key',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Text & Dev Suite',
    tasks: ['password generator', 'strong password', 'passphrase generator', 'random password'],
    keywords: ['security', 'crypto', 'entropy', 'random', 'passphrase', 'password'],
  },
  {
    id: 'dev-hash',
    name: 'SHA-256 Hash & Checksum',
    shortDesc: 'Compute SHA-1, SHA-256, SHA-384, and SHA-512 hashes for text or verify local file checksums.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=hash',
    icon: 'fingerprint',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'Text & Dev Suite',
    tasks: ['sha256 generator', 'file checksum', 'hash text', 'verify sha256', 'sha512 hash'],
    keywords: ['checksum', 'digest', 'sha256', 'sha512', 'integrity', 'verify'],
  },
  {
    id: 'dev-base64-jwt',
    name: 'Base64, URL & JWT Decoder',
    shortDesc: 'Encode/decode UTF-8 Base64 and URL strings, or inspect JWT header & payload claims locally.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=encoding',
    icon: 'code',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'Text & Dev Suite',
    tasks: ['base64 encode', 'base64 decode', 'jwt decoder', 'url encode', 'decode jwt'],
    keywords: ['base64', 'jwt', 'token', 'url', 'utf8', 'developer'],
  },
  {
    id: 'dev-color-wcag',
    name: 'Color Picker & WCAG Contrast',
    shortDesc: 'Convert HEX/RGB/HSL, audit WCAG AA/AAA text contrast ratios, and copy CSS gradients.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=color',
    icon: 'droplet',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'Text & Dev Suite',
    tasks: ['color picker', 'wcag contrast checker', 'hex to rgb', 'css gradient generator', 'contrast ratio'],
    keywords: ['color', 'hex', 'rgb', 'hsl', 'accessibility', 'wcag', 'gradient'],
  },
  {
    id: 'dev-uuid-time',
    name: 'UUID & Timestamp Converter',
    shortDesc: 'Bulk-generate UUID v4 identifiers and convert Unix epoch seconds/ms to UTC & local ISO dates.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=uuid',
    icon: 'clock',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'Text & Dev Suite',
    tasks: ['uuid generator', 'guid generator', 'unix timestamp converter', 'epoch converter'],
    keywords: ['uuid', 'guid', 'timestamp', 'epoch', 'unix', 'iso', 'utc'],
  },
  {
    id: 'dev-regex',
    name: 'Regex Tester & Capture Inspector',
    shortDesc: 'Test regular expressions live with capture groups, preset patterns, and zero-length match loop safety.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=regex',
    icon: 'terminal',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Text & Dev Suite',
    tasks: ['regex tester', 'test regular expression', 'regex match', 'capture group tester'],
    keywords: ['regex', 'regexp', 'pattern', 'match', 'groups', 'developer'],
  },
  {
    id: 'dev-xml-html',
    name: 'XML Formatter & HTML Entities',
    shortDesc: 'Pretty-print or minify XML markup and encode or decode HTML entities locally in your browser.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=xml',
    icon: 'file-code',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Text & Dev Suite',
    tasks: ['format xml', 'minify xml', 'html entity encoder', 'decode html entities'],
    keywords: ['xml', 'html', 'entities', 'escape', 'unescape', 'beautify'],
  },
  {
    id: 'dev-svg-optimizer',
    name: 'SVG Markup Optimizer',
    shortDesc: 'Strip XML comments, editor metadata, and extra whitespace from SVG icons with exact byte-savings metrics.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=svg',
    icon: 'code',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Text & Dev Suite',
    tasks: ['optimize svg', 'minify svg', 'shrink svg size', 'clean svg markup'],
    keywords: ['svg', 'vector', 'optimize', 'minify', 'clean', 'bytes'],
  },
  {
    id: 'dev-cron',
    name: 'Cron Explainer & Next Runs',
    shortDesc: 'Decode 5-field cron schedules and macros into plain English with the next 5 exact execution timestamps.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=cron',
    icon: 'clock',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Text & Dev Suite',
    tasks: ['explain cron expression', 'cron next run calculator', 'decode crontab', 'cron schedule simulator'],
    keywords: ['cron', 'crontab', 'schedule', 'timer', 'interval', 'next run', 'devops'],
  },
  {
    id: 'dev-yaml-env',
    name: 'YAML, .ENV & TypeScript Converter',
    shortDesc: 'Convert YAML to JSON, JSON to YAML, parse .ENV secrets with masking, and generate TypeScript interfaces.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=yaml',
    icon: 'braces',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Text & Dev Suite',
    tasks: ['yaml to json', 'json to yaml', 'env to json', 'json to typescript', 'mask env secrets'],
    keywords: ['yaml', 'yml', 'env', 'dotenv', 'json', 'typescript', 'interface', 'config', 'secrets'],
  },
  {
    id: 'dev-markdown-preview',
    name: 'Markdown Live Preview & CSV Table',
    shortDesc: 'Render sanitized Markdown to live HTML with reading metrics and convert CSV rows into GitHub Markdown tables.',
    category: 'text-dev',
    href: '/utility-tools.html?tool=markdown',
    icon: 'file-text',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Text & Dev Suite',
    tasks: ['markdown preview', 'markdown to html', 'csv to markdown table', 'readme preview'],
    keywords: ['markdown', 'md', 'readme', 'html', 'table', 'csv', 'gfm', 'preview'],
  },

  // =========================================================================
  // BUSINESS, E-COMMERCE, DATA & PRODUCTIVITY TOOLS
  // =========================================================================
  {
    id: 'spreadsheet-editor',
    name: 'Spreadsheet & CSV Studio',
    shortDesc: 'Open, filter, sort, inline-edit & export Excel (.xlsx), CSV, TSV, or JSON tables locally.',
    category: 'productivity',
    href: '/data-studio.html?tool=sheet',
    icon: 'table',
    popular: true,
    popularOrder: 5.8,
    badge: 'New',
    studioLabel: 'Data Studio',
    tasks: ['spreadsheet editor', 'open csv online', 'edit excel online', 'xlsx viewer', 'csv editor'],
    keywords: ['excel', 'xlsx', 'csv', 'tsv', 'spreadsheet', 'table', 'grid', 'data'],
  },
  {
    id: 'csv-data-cleaner',
    name: 'CSV / Excel Deduplicator & Cleaner',
    shortDesc: 'Remove duplicate rows by column, trim whitespace, fix casing, find & replace, and drop blanks with Undo.',
    category: 'productivity',
    href: '/data-studio.html?tool=cleaner',
    icon: 'list-checks',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Data Studio',
    tasks: ['remove duplicates csv', 'clean excel data', 'deduplicate spreadsheet', 'trim csv spaces'],
    keywords: ['dedupe', 'duplicate', 'clean', 'csv', 'excel', 'xlsx', 'normalize'],
  },
  {
    id: 'pivot-table-analyzer',
    name: 'Pivot & Group-By Analyzer',
    shortDesc: 'Group CSV/Excel rows by any column to calculate Count, Sum, Avg, Min, Max & share % instantly.',
    category: 'productivity',
    href: '/data-studio.html?tool=pivot',
    icon: 'columns',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Data Studio',
    tasks: ['pivot table online', 'group by csv', 'summarize excel column', 'aggregate spreadsheet'],
    keywords: ['pivot', 'group by', 'sum', 'average', 'analytics', 'summary', 'excel', 'csv'],
  },
  {
    id: 'chart-maker-png',
    name: 'Chart Maker (Bar / Line / Donut)',
    shortDesc: 'Generate crisp 2× HiDPI Bar, Horizontal Bar, Trend Line, or Donut PNG charts from CSV or Excel.',
    category: 'productivity',
    href: '/data-studio.html?tool=charts',
    icon: 'bar-chart',
    popular: true,
    popularOrder: 6.0,
    badge: 'New',
    studioLabel: 'Data Studio',
    tasks: ['chart maker', 'csv to chart', 'create bar chart', 'donut chart generator', 'graph maker png'],
    keywords: ['chart', 'graph', 'bar', 'line', 'donut', 'pie', 'png', 'analytics'],
  },
  {
    id: 'data-pdf-report',
    name: 'Excel / CSV to PDF Table Report',
    shortDesc: 'Export cleaned spreadsheets or pivot summaries into formatted vector A4 PDF reports.',
    category: 'file-conversion',
    href: '/data-studio.html?tool=sheet',
    icon: 'file-spreadsheet',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Data Studio',
    tasks: ['csv to pdf report', 'excel table to pdf', 'export spreadsheet pdf'],
    keywords: ['csv', 'xlsx', 'pdf', 'report', 'table', 'export'],
  },
  {
    id: 'shipping-label-cropper',
    name: 'E-Commerce Shipping Label Cropper',
    shortDesc: 'Losslessly crop Flipkart, Meesho, Amazon & JioMart A4 PDF labels into 4×6 thermal rolls with vector barcodes.',
    category: 'productivity',
    href: '/shipping-studio.html',
    icon: 'truck',
    popular: true,
    popularOrder: 5.6,
    badge: 'New',
    studioLabel: 'Shipping Studio',
    tasks: ['flipkart label crop', 'meesho label cropper', 'amazon shipping label crop', '4x6 thermal label pdf', 'crop shipping label'],
    keywords: ['flipkart', 'meesho', 'amazon', 'jiomart', 'shipping', 'label', 'crop', 'thermal', '4x6', 'ecommerce'],
  },
  {
    id: 'thermal-4up-sheet',
    name: '4-Up A4 Shipping Label Sheet Maker',
    shortDesc: 'Pack 4 cropped marketplace shipping labels per A4 page with cut guides to save 75% paper.',
    category: 'pdf',
    href: '/shipping-studio.html?preset=meesho',
    icon: 'layout-grid',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Shipping Studio',
    tasks: ['4 labels per a4', '4 up shipping label pdf', 'pack shipping labels a4', 'save paper labels'],
    keywords: ['4up', 'a4', 'labels', 'print', 'shipping', 'meesho', 'flipkart', 'pdf'],
  },
  {
    id: 'sku-picklist-extractor',
    name: 'Courier Sorter & SKU Picklist',
    shortDesc: 'Auto-detect Courier & SKU from label PDFs, sort pages by courier/SKU, and export a packing picklist CSV.',
    category: 'productivity',
    href: '/shipping-studio.html?preset=flipkart',
    icon: 'clipboard-check',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Shipping Studio',
    tasks: ['sort shipping labels by sku', 'sort labels by courier', 'generate sku picklist', 'packing summary pdf'],
    keywords: ['sku', 'picklist', 'courier', 'sort', 'delhivery', 'ekart', 'valmo', 'warehouse', 'packing'],
  },
  {
    id: 'gst-invoice',
    name: 'GST Invoice & Packing Slip',
    shortDesc: 'Generate GST tax invoices, quotations & packing slips with CGST/SGST/IGST, UPI QR & vector PDF.',
    category: 'productivity',
    href: '/business-tools.html?tool=invoice',
    icon: 'receipt',
    popular: true,
    popularOrder: 6.2,
    badge: 'New',
    studioLabel: 'Business Studio',
    tasks: ['gst invoice generator', 'make invoice pdf', 'create gst bill', 'packing slip generator', 'quotation maker', 'upi qr invoice'],
    keywords: ['gst', 'invoice', 'bill', 'cgst', 'sgst', 'igst', 'upi', 'hsn', 'pdf', 'ecommerce'],
  },
  {
    id: 'ecom-calculators',
    name: 'GST & Marketplace Margin Calc',
    shortDesc: 'Calculate GST inclusive/exclusive splits and Amazon, Flipkart & Meesho profit margins & settlements.',
    category: 'productivity',
    href: '/business-tools.html?tool=calculators&calc=margin',
    icon: 'calculator',
    popular: true,
    popularOrder: 6.5,
    badge: 'New',
    studioLabel: 'Business Studio',
    tasks: ['gst calculator', 'amazon profit calculator', 'flipkart margin calculator', 'meesho calculator', 'ecommerce profit margin'],
    keywords: ['gst', 'profit', 'margin', 'roi', 'amazon', 'flipkart', 'meesho', 'settlement', 'calculator'],
  },
  {
    id: 'volumetric-weight',
    name: 'Courier Volumetric Weight Calc',
    shortDesc: 'Compute L×W×H volumetric vs dead weight and 0.5 kg courier billing slabs for air & surface shipping.',
    category: 'productivity',
    href: '/business-tools.html?tool=calculators&calc=volumetric',
    icon: 'box',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Business Studio',
    tasks: ['volumetric weight calculator', 'courier weight calculator', 'chargeable weight', 'shipping weight'],
    keywords: ['volumetric', 'courier', 'shipping', 'dimensions', 'box', 'weight', 'logistics'],
  },
  {
    id: 'unit-percentage-calc',
    name: 'Unit & Percentage Converter',
    shortDesc: 'Convert length, weight, data storage (KB/MB/GB), temperature, and run quick percentage calculations.',
    category: 'productivity',
    href: '/business-tools.html?tool=calculators&calc=units',
    icon: 'ruler',
    popular: false,
    popularOrder: 99,
    badge: null,
    studioLabel: 'Business Studio',
    tasks: ['unit converter', 'percentage calculator', 'cm to inches', 'kg to lb', 'mb to gb'],
    keywords: ['units', 'percentage', 'convert', 'length', 'weight', 'temperature', 'data'],
  },
  {
    id: 'resume-builder',
    name: 'Resume / Bio-Data PDF Builder',
    shortDesc: 'Build a clean A4 executive or classic resume with live preview, local draft save, and instant PDF.',
    category: 'productivity',
    href: '/business-tools.html?tool=resume',
    icon: 'file-user',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Business Studio',
    tasks: ['resume builder', 'cv maker pdf', 'bio data maker', 'create resume free'],
    keywords: ['resume', 'cv', 'biodata', 'pdf', 'job', 'a4', 'template'],
  },
  {
    id: 'file-pipelines',
    name: 'Multi-Step File Pipelines',
    shortDesc: 'Chain target-KB image compression, A4 PDF merge, page numbers, watermark & password protection in 1 click.',
    category: 'productivity',
    href: '/pipelines.html',
    icon: 'workflow',
    popular: true,
    popularOrder: 7.5,
    badge: 'New',
    studioLabel: 'File Pipelines',
    tasks: ['file pipeline', 'chain tools', 'compress and merge pdf', 'automate image to pdf', 'multi step pdf workflow'],
    keywords: ['pipeline', 'automation', 'chain', 'compress', 'merge', 'watermark', 'protect', 'batch'],
  },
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
  // =========================================================================
  // PROJECT INFINITY — FILE LAB, REALITY COMPARE & CREATIVE PRINT FACTORY
  // =========================================================================
  {
    id: 'file-lab-inspector',
    name: 'Universal File Lab & Inspector',
    shortDesc: 'Drop files or folders to inspect PDFs, spreadsheets, media, ZIPs, and sandboxed HTML/SVG safely offline.',
    category: 'file-conversion',
    href: '/file-lab.html?view=inspector',
    icon: 'search-check',
    popular: true,
    popularOrder: 5.4,
    badge: 'New',
    studioLabel: 'Universal File Lab',
    tasks: ['inspect file', 'preview file online', 'open zip safely', 'file viewer', 'folder inspector'],
    keywords: ['file lab', 'inspector', 'preview', 'sandbox', 'zip', 'archive', 'folder'],
  },
  {
    id: 'file-dna-scanner',
    name: 'Forensic File DNA Scanner',
    shortDesc: 'Detect magic-byte signature spoofing, compute SHA-256/SHA-512/MD5 hashes, find duplicates & export reports.',
    category: 'text-dev',
    href: '/file-lab.html?view=dna',
    icon: 'fingerprint',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Universal File Lab',
    tasks: ['file dna scan', 'magic bytes checker', 'detect fake file extension', 'find duplicate files', 'verify file hash'],
    keywords: ['forensic', 'dna', 'magic bytes', 'hex', 'sha256', 'md5', 'duplicates', 'integrity'],
  },
  {
    id: 'batch-file-renamer',
    name: 'Batch File Renamer & ZIP Packer',
    shortDesc: 'Rename dozens of files with prefix, suffix, find/replace & sequential padding, then export as a safe ZIP.',
    category: 'productivity',
    href: '/file-lab.html?view=batch',
    icon: 'archive',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Universal File Lab',
    tasks: ['batch rename files', 'bulk rename files', 'rename and zip files'],
    keywords: ['rename', 'batch', 'bulk', 'prefix', 'suffix', 'zip', 'files'],
  },
  {
    id: 'doc-time-machine',
    name: 'Document Time Machine Vault',
    shortDesc: 'Save versioned local file snapshots in IndexedDB with SHA-256 fingerprints, compare revisions, and restore.',
    category: 'productivity',
    href: '/file-lab.html?view=timemachine',
    icon: 'clock',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Universal File Lab',
    tasks: ['document version history', 'save file snapshot', 'file time machine', 'restore version'],
    keywords: ['snapshot', 'version', 'history', 'indexeddb', 'checkpoint', 'restore'],
  },
  {
    id: 'reality-compare',
    name: 'Reality Compare (Multi-Format Diff)',
    shortDesc: 'Compare Text, DOCX, JSON structures, CSV/Excel cells, Images, and PDFs side-by-side with JSON/TXT reports.',
    category: 'productivity',
    href: '/compare-studio.html',
    icon: 'diff',
    popular: true,
    popularOrder: 5.7,
    badge: 'New',
    studioLabel: 'Reality Compare',
    tasks: ['compare files', 'compare two documents', 'diff json', 'compare docx', 'compare pdfs', 'reality compare'],
    keywords: ['compare', 'diff', 'side by side', 'docx', 'json', 'csv', 'pdf', 'report'],
  },
  {
    id: 'image-pixel-diff',
    name: 'Image Pixel Diff & Heatmap',
    shortDesc: 'Overlay and compare two images pixel-by-pixel with tolerance threshold, magenta diff map & change %.',
    category: 'image',
    href: '/compare-studio.html?mode=image',
    icon: 'image',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Reality Compare',
    tasks: ['compare two images', 'image diff', 'visual pixel comparison', 'spot image differences'],
    keywords: ['image diff', 'pixel', 'heatmap', 'visual qa', 'compare photos'],
  },
  {
    id: 'spreadsheet-diff',
    name: 'CSV & Excel Spreadsheet Diff',
    shortDesc: 'Detect exact added, removed, and changed cells between two CSV or Excel workbooks locally.',
    category: 'productivity',
    href: '/compare-studio.html?mode=sheet',
    icon: 'table',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Reality Compare',
    tasks: ['compare two excel files', 'csv diff', 'spreadsheet diff', 'compare spreadsheets'],
    keywords: ['excel', 'xlsx', 'csv', 'diff', 'cells', 'audit', 'compare'],
  },
  {
    id: 'creative-asset-factory',
    name: 'Creative Asset Factory (Canvas)',
    shortDesc: 'Design Business Cards, ID Badges, Certificates, QR Posters & Product Labels with drag-drop layers, SVG/PNG/PDF.',
    category: 'image',
    href: '/creative-studio.html',
    icon: 'palette',
    popular: true,
    popularOrder: 5.9,
    badge: 'New',
    studioLabel: 'Creative & Print Factory',
    tasks: ['design business card', 'employee id badge maker', 'certificate generator', 'qr poster maker', 'product label designer'],
    keywords: ['canvas', 'design', 'business card', 'certificate', 'id card', 'poster', 'svg', 'pdf'],
  },
  {
    id: 'smart-print-factory',
    name: 'Smart Print Factory (Multi-Up Sheets)',
    shortDesc: 'Auto-layout A4/A3/Letter/Thermal multi-up QR & barcode sheets from CSV or sequential IDs with crop marks.',
    category: 'qr-barcode',
    href: '/creative-studio.html?mode=print',
    icon: 'grid',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Creative & Print Factory',
    tasks: ['multi up label sheet', 'print barcode sheet a4', 'asset tag generator', 'sequential label pdf', 'crop marks print'],
    keywords: ['print', 'sheet', 'a4', 'thermal', 'crop marks', 'stickers', 'labels', 'pdf'],
  },
  // =========================================================================
  // PROJECT INFINITY X — WORKSTATION OS, SQL DB, AUTOMATION, BUILDER & VAULT
  // =========================================================================
  {
    id: 'workstation-os',
    name: 'Universal Workstation OS',
    shortDesc: 'Desktop-class multi-window workspace with snap layouts, Mission Control, shared Job Queue, and Focus Mode.',
    category: 'productivity',
    href: '/workstation.html',
    icon: 'layout-grid',
    popular: true,
    popularOrder: 4.5,
    badge: 'New',
    studioLabel: 'Workstation OS',
    tasks: ['desktop workstation', 'mission control', 'multi window workspace', 'snap layouts', 'split screen tools'],
    keywords: ['os', 'workstation', 'windows', 'dock', 'mission control', 'dashboard', 'split'],
  },
  {
    id: 'local-sql-database',
    name: 'Local SQL Database Studio',
    shortDesc: 'Query CSV, XLSX, and JSON tables with SQL (SELECT, JOIN, WHERE, GROUP BY, INSERT, DELETE) persisted in IndexedDB.',
    category: 'text-dev',
    href: '/database-studio.html?view=sql',
    icon: 'database',
    popular: true,
    popularOrder: 5.5,
    badge: 'New',
    studioLabel: 'Database & SQL Studio',
    tasks: ['run sql on csv', 'local sql database', 'query excel with sql', 'indexeddb sql studio'],
    keywords: ['sql', 'database', 'select', 'join', 'group by', 'indexeddb', 'csv', 'xlsx'],
  },
  {
    id: 'visual-query-builder',
    name: 'Visual SQL Query Builder',
    shortDesc: 'Point-and-click table filter, grouping, and aggregation builder that generates live executable SQL.',
    category: 'text-dev',
    href: '/database-studio.html?view=sql',
    icon: 'sliders',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Database & SQL Studio',
    tasks: ['visual query builder', 'no code sql builder', 'filter csv visually'],
    keywords: ['query', 'builder', 'sql', 'filter', 'group', 'table'],
  },
  {
    id: 'data-fusion-merger',
    name: 'Data Fusion & Table Merger',
    shortDesc: 'Combine multiple CSV/XLSX/JSON tables via Inner Join, Left Join, Full Outer Join, or Vertical Union.',
    category: 'productivity',
    href: '/database-studio.html?view=fusion',
    icon: 'layers',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Database & SQL Studio',
    tasks: ['join two csv files', 'merge excel tables by key', 'data fusion', 'vlookup csv online'],
    keywords: ['fusion', 'join', 'merge', 'vlookup', 'union', 'csv', 'excel'],
  },
  {
    id: 'table-statistics-quality',
    name: 'Statistical & Data Quality Report',
    shortDesc: 'Compute mean, median, standard deviation, min/max, null completeness %, and export JSON quality reports.',
    category: 'productivity',
    href: '/database-studio.html?view=stats',
    icon: 'bar-chart',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Database & SQL Studio',
    tasks: ['statistical analysis csv', 'data quality report', 'mean median std dev table'],
    keywords: ['statistics', 'median', 'mean', 'stddev', 'quality', 'completeness'],
  },
  {
    id: 'visual-workflow-automation',
    name: 'Visual Automation & Rules Engine',
    shortDesc: 'Chain CSV cleanup, IF/ELSE conditional routing, Quality Gates, multi-up PDF labels, and ZIP export.',
    category: 'productivity',
    href: '/automation-studio.html?view=workflow',
    icon: 'workflow',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Automation & Digital Twin',
    tasks: ['visual workflow builder', 'if else csv rules', 'automate pdf labels from csv', 'quality gate check'],
    keywords: ['automation', 'workflow', 'rules', 'if else', 'quality gate', 'zip', 'labels'],
  },
  {
    id: 'digital-twin-simulator',
    name: 'Digital Twin & What-If Simulator',
    shortDesc: 'Model warehouse packing stations, thermal printers, scan gates & error rates to predict bottlenecks and SLA backlog.',
    category: 'productivity',
    href: '/automation-studio.html?view=twin',
    icon: 'activity',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Automation & Digital Twin',
    tasks: ['digital twin simulation', 'what if warehouse capacity', 'bottleneck simulator', 'sla forecast'],
    keywords: ['digital twin', 'simulation', 'what-if', 'throughput', 'bottleneck', 'sla'],
  },
  {
    id: 'process-mining-analyzer',
    name: 'Process Mining Event Log Analyzer',
    shortDesc: 'Upload operations event logs (CaseID, Activity, Timestamp) to discover step transitions, rework loops & cycle times.',
    category: 'productivity',
    href: '/automation-studio.html?view=mining',
    icon: 'git-branch',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Automation & Digital Twin',
    tasks: ['process mining csv', 'event log bottleneck analyzer', 'discover workflow transitions', 'rework detector'],
    keywords: ['process mining', 'event log', 'cycle time', 'rework', 'transitions', 'operations'],
  },
  {
    id: 'nocode-app-builder',
    name: 'No-Code Business App Builder',
    shortDesc: 'Assemble live interactive calculators from reusable templates and export as standalone single-file HTML apps.',
    category: 'text-dev',
    href: '/app-builder.html?view=nocode',
    icon: 'cpu',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'App & Website Builder',
    tasks: ['no code app builder', 'create calculator app', 'export standalone html tool'],
    keywords: ['nocode', 'app builder', 'templates', 'calculator', 'html export'],
  },
  {
    id: 'safe-formula-builder',
    name: 'Safe Formula Builder & Evaluator',
    shortDesc: 'Evaluate math, string, and IF conditional formulas (SUM, AVG, ROUND, IF, CONCAT) via a zero-eval parser.',
    category: 'text-dev',
    href: '/app-builder.html?view=formula',
    icon: 'calculator',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'App & Website Builder',
    tasks: ['formula evaluator', 'test excel formula logic', 'safe math expression parser'],
    keywords: ['formula', 'expression', 'if', 'round', 'sum', 'parser'],
  },
  {
    id: 'sandboxed-website-builder',
    name: 'Website Builder & A11y Auditor',
    shortDesc: 'Compose responsive landing pages inside an isolated sandbox iframe with automatic accessibility checks and HTML download.',
    category: 'text-dev',
    href: '/app-builder.html?view=website',
    icon: 'globe',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'App & Website Builder',
    tasks: ['website builder free', 'static html generator', 'sandbox html preview', 'accessibility audit'],
    keywords: ['website', 'builder', 'html', 'sandbox', 'accessibility', 'a11y'],
  },
  {
    id: 'webhook-payload-studio',
    name: 'API & Webhook Payload Studio',
    shortDesc: 'Validate public webhook URLs against SSRF/private IPs, format JSON payloads, and generate ready cURL commands.',
    category: 'text-dev',
    href: '/app-builder.html?view=webhook',
    icon: 'terminal',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'App & Website Builder',
    tasks: ['webhook payload builder', 'generate curl command', 'validate webhook url', 'api json tester'],
    keywords: ['webhook', 'api', 'curl', 'json', 'payload', 'http'],
  },
  {
    id: 'knowledge-research-vault',
    name: 'Knowledge Vault & Smart Collections',
    shortDesc: 'Store SOPs and research notes in IndexedDB with Smart Collections, cross-document search, and Markdown editing.',
    category: 'productivity',
    href: '/knowledge-vault.html?view=notes',
    icon: 'book-open',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Knowledge Vault',
    tasks: ['knowledge vault', 'local sop library', 'offline notes indexeddb', 'smart collections'],
    keywords: ['notes', 'knowledge', 'sop', 'vault', 'collections', 'markdown'],
  },
  {
    id: 'aes-local-note-encryption',
    name: 'AES-256-GCM Local Vault Encryption',
    shortDesc: 'Lock and unlock sensitive local documents using native WebCrypto PBKDF2-SHA256 + AES-256-GCM encryption.',
    category: 'text-dev',
    href: '/knowledge-vault.html?view=notes',
    icon: 'lock',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Knowledge Vault',
    tasks: ['encrypt notes locally', 'aes 256 gcm encryption', 'webcrypto local vault'],
    keywords: ['encrypt', 'aes', 'gcm', 'webcrypto', 'privacy', 'passphrase'],
  },
  {
    id: 'doc-relationship-graph',
    name: 'Document Relationship Graph',
    shortDesc: 'Visualize [[WikiLink]] references and shared collection tags across your local documents on an interactive graph.',
    category: 'productivity',
    href: '/knowledge-vault.html?view=graph',
    icon: 'share-2',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Knowledge Vault',
    tasks: ['document relationship graph', 'wikilink graph visualizer', 'knowledge graph local'],
    keywords: ['graph', 'wikilink', 'relationships', 'links', 'knowledge', 'svg'],
  },
  {
    id: 'project-approval-kanban',
    name: 'Project Kanban & Approval Workflow',
    shortDesc: 'Manage tasks from Backlog to Approved with reviewer comments, priority tags, and role-gated local approvals.',
    category: 'productivity',
    href: '/knowledge-vault.html?view=kanban',
    icon: 'kanban',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Knowledge Vault',
    tasks: ['kanban board offline', 'approval workflow tracker', 'review comments tasks'],
    keywords: ['kanban', 'projects', 'approval', 'review', 'comments', 'tasks'],
  },
  {
    id: 'tamper-evident-audit-log',
    name: 'SHA-256 Hash-Chained Audit Log',
    shortDesc: 'Inspect and cryptographically verify every local workspace document and approval action in a chained SHA-256 ledger.',
    category: 'text-dev',
    href: '/knowledge-vault.html?view=audit',
    icon: 'shield',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Knowledge Vault',
    tasks: ['audit log verifier', 'sha256 hash chain', 'activity history export'],
    keywords: ['audit', 'history', 'sha256', 'integrity', 'compliance', 'ledger'],
  },
  {
    id: 'shared-job-queue-monitor',
    name: 'Platform Job Queue & Capability Monitor',
    shortDesc: 'Monitor local processing jobs with progress/cancellation, detect browser capabilities, and export or wipe local data.',
    category: 'productivity',
    href: '/workstation.html',
    icon: 'cpu',
    popular: false,
    popularOrder: 99,
    badge: 'New',
    studioLabel: 'Workstation OS',
    tasks: ['job queue monitor', 'browser capabilities check', 'export workspace settings', 'clear local data'],
    keywords: ['queue', 'jobs', 'capabilities', 'privacy', 'export', 'settings'],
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
  const STOP_WORDS = new Set(['a', 'an', 'the', 'to', 'of', 'for', 'in', 'my', 'on', 'with', 'from', 'into', 'how', 'do', 'i', 'and', 'or']);
  const coreTokens = tokens.filter((tok) => !STOP_WORDS.has(tok));

  const scorePool = (activeTokens) => {
    const out = [];
    for (const tool of pool) {
      const nameL = tool.name.toLowerCase();
      const descL = tool.shortDesc.toLowerCase();
      const cat = CATEGORY_MAP.get(tool.category);
      const catNameL = cat ? `${cat.name} ${cat.shortName}`.toLowerCase() : '';
      const tasksL = (tool.tasks || []).map((x) => x.toLowerCase());
      const kwL = (tool.keywords || []).map((x) => x.toLowerCase());
      const haystack = `${nameL} ${tasksL.join(' ')} ${kwL.join(' ')} ${catNameL} ${descL}`;

      if (!activeTokens.every((tok) => haystack.includes(tok))) continue;

      let score = 0;
      if (nameL === q) score += 120;
      else if (nameL.startsWith(q)) score += 95;
      else if (nameL.includes(q)) score += 75;

      for (const task of tasksL) {
        if (task === q) score += 115;
        else if (task.startsWith(q)) score += 88;
        else if (task.includes(q)) score += 68;
      }

      for (const tok of activeTokens) {
        if (nameL.includes(tok)) score += 26;
        if (tasksL.some((t) => t.includes(tok))) score += 20;
        if (kwL.some((k) => k === tok)) score += 18;
        else if (kwL.some((k) => k.includes(tok))) score += 12;
        if (catNameL.includes(tok)) score += 8;
        if (descL.includes(tok)) score += 6;
      }

      if (tool.popular) score += 5;

      out.push({ tool, score });
    }
    return out;
  };

  let scored = scorePool(tokens);
  if (!scored.length && coreTokens.length && coreTokens.length < tokens.length) {
    scored = scorePool(coreTokens);
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.tool.popularOrder - b.tool.popularOrder || a.tool.name.localeCompare(b.tool.name);
  });

  return scored.slice(0, limit).map((s) => s.tool);
}

/**
 * Derive a clean, honest, unboxed supported-format label for tool cards.
 */
export function getToolFormatsLabel(tool) {
  if (!tool) return 'Browser-Local';
  if (tool.formats) return tool.formats;
  const hay = `${tool.name} ${tool.shortDesc} ${(tool.keywords || []).join(' ')}`.toLowerCase();
  if (tool.category === 'pdf') {
    if (hay.includes('docx') || hay.includes('office')) return 'PDF · DOCX · XLSX';
    if (hay.includes('ocr')) return 'PDF · Scan OCR';
    return 'PDF · Local';
  }
  if (tool.category === 'qr-barcode') {
    if (hay.includes('csv') || hay.includes('bulk')) return 'CSV · PNG · PDF';
    if (hay.includes('barcode')) return 'Code128 · EAN · SVG';
    return 'QR · PNG · SVG';
  }
  if (tool.category === 'image') {
    if (hay.includes('pdf')) return 'JPG · PNG · PDF';
    if (hay.includes('passport')) return '300 DPI · JPG · A4';
    return 'JPG · PNG · WebP';
  }
  if (tool.category === 'file-conversion') {
    if (hay.includes('xlsx') || hay.includes('csv')) return 'CSV · XLSX · JSON';
    if (hay.includes('audio') || hay.includes('wav')) return 'WAV · MP3 · OGG';
    if (hay.includes('video') || hay.includes('gif')) return 'MP4 · WebM · GIF';
    if (hay.includes('zip') || hay.includes('epub')) return 'ZIP · TAR · EPUB';
    return 'Multi-Format';
  }
  if (tool.category === 'text-dev') {
    if (hay.includes('json')) return 'JSON · Validator';
    if (hay.includes('sha') || hay.includes('hash')) return 'SHA-256 · Local';
    if (hay.includes('sql') || hay.includes('database')) return 'SQL · CSV · JSON';
    return 'Text · Local';
  }
  if (hay.includes('gst') || hay.includes('invoice')) return 'PDF · Tax Invoice';
  if (hay.includes('csv') || hay.includes('excel')) return 'CSV · XLSX';
  return 'Instant · Local';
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

/**
 * Lightweight browser-local Pinned Favorite Tool IDs.
 * Stores ONLY valid tool IDs in localStorage — zero files, zero PII, zero server calls.
 */
export function getFavoriteToolIds(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(FAVORITE_TOOLS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id) => typeof id === 'string' && TOOL_MAP.has(id)).slice(0, MAX_FAVORITE_TOOLS);
  } catch {
    return [];
  }
}

export function getFavoriteTools(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  return getFavoriteToolIds(storage).map((id) => TOOL_MAP.get(id)).filter(Boolean);
}

export function isFavoriteTool(toolId, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  return getFavoriteToolIds(storage).includes(toolId);
}

export function toggleFavoriteTool(toolId, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage || !TOOL_MAP.has(toolId)) return { favorited: false, ids: getFavoriteToolIds(storage) };
  const current = getFavoriteToolIds(storage);
  const exists = current.includes(toolId);
  const next = exists
    ? current.filter((id) => id !== toolId)
    : [toolId, ...current].slice(0, MAX_FAVORITE_TOOLS);
  try {
    storage.setItem(FAVORITE_TOOLS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota or private-browsing storage errors cleanly
  }
  return { favorited: !exists, ids: next };
}

export function clearFavoriteTools(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return;
  try {
    storage.removeItem(FAVORITE_TOOLS_STORAGE_KEY);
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
  terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/>',
  braces: '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1"/><path d="M16 3h1a2 2 0 0 1 2 2v5a2 2 0 0 0 2 2 2 2 0 0 0-2 2v5a2 2 0 0 1-2 2h-1"/>',
  type: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  fingerprint: '<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  droplet: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  'id-card': '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M6 16c0-1.7 1.3-3 3-3s3 1.3 3 3"/><line x1="15" y1="10" x2="18" y2="10"/><line x1="15" y1="14" x2="18" y2="14"/>',
  video: '<rect x="2" y="6" width="14" height="12" rx="2"/><polygon points="22 8 16 12 22 16 22 8"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8M8 11h8M8 15h5"/>',
  calculator: '<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="8.01" y2="11"/><line x1="12" y1="11" x2="12.01" y2="11"/><line x1="16" y1="11" x2="16.01" y2="11"/><line x1="8" y1="15" x2="8.01" y2="15"/><line x1="12" y1="15" x2="12.01" y2="15"/><line x1="16" y1="15" x2="16.01" y2="15"/>',
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  ruler: '<path d="M21.3 8.7 8.7 21.3c-1 1-2.5 1-3.4 0l-2.6-2.6c-1-1-1-2.5 0-3.4L15.3 2.7c1-1 2.5-1 3.4 0l2.6 2.6c1 1 1 2.5 0 3.4Z"/><path d="m7.5 10.5 2 2M10.5 7.5l2 2M13.5 4.5l2 2"/>',
  'file-user': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><circle cx="12" cy="13" r="2"/><path d="M9 19c0-1.7 1.3-3 3-3s3 1.3 3 3"/>',
  'bar-chart': '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/>',
  truck: '<rect x="1" y="3" width="15" height="13" rx="1"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
  activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  'git-branch': '<line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
  cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/>',
  globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  'book-open': '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  'share-2': '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>',
  kanban: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 7v7M12 7v4M16 7v10"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
};

export function getToolIconSvg(iconName = 'file-text') {
  const inner = ICON_PATHS[iconName] || ICON_PATHS['file-text'];
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}
