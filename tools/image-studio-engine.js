/**
 * Ops Workspace — Express Creative Photo Studio & Target-Size Image Compressor Engine
 * 100% browser-local, pure ES module with deterministic, unit-testable algorithms:
 *  - Target byte parsing & validation (B / KB / MB)
 *  - Binary-search quality + controlled resolution downscaling optimizer
 *  - Transparency (alpha channel) detection for honest PNG -> JPEG warnings
 *  - Smart border-seeded & global color-key background removal with edge feathering
 *  - Histogram-based 1-click Auto Enhance, 3x3 Unsharp Mask Sharpen, and Duotone grading
 *  - Social canvas presets, studio gradient backdrops, designer text lockups & vector shapes
 *  - Interactive layer hit-testing, magnetic snapping, and bounded Undo/Redo history stack
 */

export const PHOTO_PRESETS = [
  {
    id: 'original',
    name: 'Original',
    swatch: 'linear-gradient(135deg,#94A3B8,#E2E8F0)',
    values: { exposure: 0, brightness: 0, contrast: 0, saturation: 0, warmth: 0, tint: 0, blur: 0, sharpen: 0, grain: 0, grayscale: 0, sepia: 0, vignette: 0, duotone: null },
  },
  {
    id: 'studio-crisp',
    name: 'Studio Crisp',
    swatch: 'linear-gradient(135deg,#38BDF8,#6258E8)',
    values: { exposure: 6, brightness: 4, contrast: 16, saturation: 12, warmth: 3, tint: 0, blur: 0, sharpen: 25, grain: 0, grayscale: 0, sepia: 0, vignette: 8, duotone: null },
  },
  {
    id: 'golden-hour',
    name: 'Golden Hour',
    swatch: 'linear-gradient(135deg,#F59E0B,#EF4444)',
    values: { exposure: 7, brightness: 3, contrast: 12, saturation: 18, warmth: 30, tint: 6, blur: 0, sharpen: 10, grain: 6, grayscale: 0, sepia: 10, vignette: 18, duotone: null },
  },
  {
    id: 'warm-film',
    name: 'Warm Film',
    swatch: 'linear-gradient(135deg,#D97706,#78350F)',
    values: { exposure: 4, brightness: 2, contrast: 8, saturation: -6, warmth: 24, tint: 4, blur: 0, sharpen: 0, grain: 18, grayscale: 0, sepia: 18, vignette: 22, duotone: null },
  },
  {
    id: 'cool-editorial',
    name: 'Cool Editorial',
    swatch: 'linear-gradient(135deg,#0EA5E9,#1E3A8A)',
    values: { exposure: 2, brightness: 0, contrast: 18, saturation: -12, warmth: -22, tint: -6, blur: 0, sharpen: 15, grain: 8, grayscale: 0, sepia: 0, vignette: 14, duotone: null },
  },
  {
    id: 'cyber-teal',
    name: 'Teal & Orange',
    swatch: 'linear-gradient(135deg,#16B9D4,#F97316)',
    values: { exposure: 5, brightness: 0, contrast: 24, saturation: 24, warmth: 12, tint: -14, blur: 0, sharpen: 20, grain: 8, grayscale: 0, sepia: 0, vignette: 20, duotone: null },
  },
  {
    id: 'vivid-product',
    name: 'Vivid Product',
    swatch: 'linear-gradient(135deg,#6258E8,#16B9D4)',
    values: { exposure: 8, brightness: 5, contrast: 18, saturation: 24, warmth: 0, tint: 0, blur: 0, sharpen: 30, grain: 0, grayscale: 0, sepia: 0, vignette: 0, duotone: null },
  },
  {
    id: 'high-key-ecom',
    name: 'High-Key E-Com',
    swatch: 'linear-gradient(135deg,#F8FAFC,#CBD5E1)',
    values: { exposure: 16, brightness: 10, contrast: 10, saturation: 8, warmth: -4, tint: 0, blur: 0, sharpen: 22, grain: 0, grayscale: 0, sepia: 0, vignette: 0, duotone: null },
  },
  {
    id: 'soft-portrait',
    name: 'Soft Portrait',
    swatch: 'linear-gradient(135deg,#FBCFE8,#FDE68A)',
    values: { exposure: 8, brightness: 6, contrast: -6, saturation: 6, warmth: 12, tint: 8, blur: 0, sharpen: 0, grain: 4, grayscale: 0, sepia: 6, vignette: 12, duotone: null },
  },
  {
    id: 'matte-editorial',
    name: 'Matte Print',
    swatch: 'linear-gradient(135deg,#64748B,#334155)',
    values: { exposure: 4, brightness: 8, contrast: -12, saturation: -14, warmth: 8, tint: 0, blur: 0, sharpen: 0, grain: 14, grayscale: 0, sepia: 10, vignette: 18, duotone: null },
  },
  {
    id: 'vintage-fade',
    name: 'Vintage Fade',
    swatch: 'linear-gradient(135deg,#A16207,#422006)',
    values: { exposure: 6, brightness: 8, contrast: -14, saturation: -18, warmth: 16, tint: 4, blur: 0, sharpen: 0, grain: 22, grayscale: 0, sepia: 28, vignette: 24, duotone: null },
  },
  {
    id: 'noir-bw',
    name: 'Noir B&W',
    swatch: 'linear-gradient(135deg,#111827,#9CA3AF)',
    values: { exposure: 4, brightness: 0, contrast: 30, saturation: -100, warmth: 0, tint: 0, blur: 0, sharpen: 18, grain: 16, grayscale: 100, sepia: 0, vignette: 28, duotone: null },
  },
  {
    id: 'duotone-indigo',
    name: 'Duotone Indigo',
    swatch: 'linear-gradient(135deg,#151827,#16B9D4)',
    values: { exposure: 4, brightness: 0, contrast: 20, saturation: 0, warmth: 0, tint: 0, blur: 0, sharpen: 12, grain: 0, grayscale: 0, sepia: 0, vignette: 12, duotone: ['#171B35', '#16B9D4'], duotoneIntensity: 88 },
  },
  {
    id: 'duotone-sunset',
    name: 'Duotone Sunset',
    swatch: 'linear-gradient(135deg,#4C1D95,#FB923C)',
    values: { exposure: 4, brightness: 0, contrast: 18, saturation: 0, warmth: 0, tint: 0, blur: 0, sharpen: 10, grain: 0, grayscale: 0, sepia: 0, vignette: 14, duotone: ['#3B0764', '#FDBA74'], duotoneIntensity: 86 },
  },
];

export const CROP_RATIOS = [
  { id: 'original', label: 'Original', ratio: null },
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '4:5', label: '4:5 Portrait', ratio: 4 / 5 },
  { id: '3:4', label: '3:4 Classic', ratio: 3 / 4 },
  { id: '16:9', label: '16:9 Wide', ratio: 16 / 9 },
  { id: '9:16', label: '9:16 Story', ratio: 9 / 16 },
  { id: '35:45', label: 'Passport (35×45)', ratio: 35 / 45 },
];

export const SOCIAL_CANVAS_PRESETS = [
  { id: 'original', label: 'Match Photo', ratio: null, w: null, h: null, tag: 'Auto' },
  { id: 'ig-post', label: 'Instagram Post', ratio: 1, w: 1080, h: 1080, tag: '1:1' },
  { id: 'ig-portrait', label: 'Instagram 4:5', ratio: 4 / 5, w: 1080, h: 1350, tag: '4:5' },
  { id: 'story-reel', label: 'Story / Reel', ratio: 9 / 16, w: 1080, h: 1920, tag: '9:16' },
  { id: 'yt-thumb', label: 'YouTube Thumb', ratio: 16 / 9, w: 1280, h: 720, tag: '16:9' },
  { id: 'li-banner', label: 'LinkedIn Banner', ratio: 1584 / 396, w: 1584, h: 396, tag: '4:1' },
  { id: 'ecom-square', label: 'Amazon / E-Com', ratio: 1, w: 1200, h: 1200, tag: '1:1' },
  { id: 'polaroid', label: 'Polaroid Card', ratio: 10 / 12, w: 1000, h: 1200, tag: '5:6' },
];

export const BG_GRADIENT_PRESETS = [
  { id: 'midnight-indigo', name: 'Midnight Indigo', stops: ['#151827', '#3B368F', '#6258E8'], angle: 135 },
  { id: 'cyan-indigo', name: 'Electric Studio', stops: ['#171B35', '#6258E8', '#16B9D4'], angle: 135 },
  { id: 'sunset-coral', name: 'Sunset Coral', stops: ['#F43F5E', '#FB923C', '#FDE047'], angle: 135 },
  { id: 'soft-lavender', name: 'Soft Lavender', stops: ['#EEF2FF', '#E0E7FF', '#C7D2FE'], angle: 135 },
  { id: 'warm-sand', name: 'Warm Sand', stops: ['#FEF3C7', '#FDE68A', '#FDBA74'], angle: 145 },
  { id: 'emerald-mint', name: 'Emerald Mist', stops: ['#064E3B', '#059669', '#34D399'], angle: 135 },
  { id: 'velvet-plum', name: 'Velvet Plum', stops: ['#1E1B4B', '#6D28D9', '#EC4899'], angle: 135 },
  { id: 'studio-paper', name: 'Studio Gray', stops: ['#F8FAFC', '#E2E8F0', '#CBD5E1'], angle: 180 },
];

export const FONT_FAMILIES = [
  { id: 'sans', label: 'Plus Jakarta Sans', css: '"Plus Jakarta Sans", system-ui, sans-serif' },
  { id: 'display', label: 'Bold Condensed', css: 'Impact, "Arial Narrow", "Plus Jakarta Sans", sans-serif' },
  { id: 'serif', label: 'Editorial Serif', css: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'JetBrains Mono', css: '"JetBrains Mono", monospace' },
  { id: 'script', label: 'Signature Script', css: '"Brush Script MT", "Segoe Script", cursive' },
];

export const TEXT_STYLE_TEMPLATES = [
  {
    id: 'sale-badge',
    name: 'Bold Sale',
    previewBg: 'linear-gradient(135deg,#6258E8,#4F45D9)',
    previewColor: '#FFFFFF',
    layer: {
      text: 'FLAT 40% OFF',
      fontFamily: 'display',
      fontSize: 64,
      fontWeight: 800,
      color: '#FFFFFF',
      bgColor: '#6258E8',
      bgAlpha: 0.96,
      bgRadius: 16,
      bgPadX: 28,
      bgPadY: 14,
      strokeWidth: 0,
      strokeColor: '#151827',
      shadowBlur: 18,
      shadowColor: 'rgba(21,24,39,0.45)',
      letterSpacing: 2,
      rotation: -4,
    },
  },
  {
    id: 'yt-headline',
    name: 'YouTube Pop',
    previewBg: 'linear-gradient(135deg,#151827,#312E81)',
    previewColor: '#FDE047',
    layer: {
      text: 'PRO RESULT!',
      fontFamily: 'display',
      fontSize: 82,
      fontWeight: 800,
      color: '#FDE047',
      bgColor: '',
      bgAlpha: 0,
      bgRadius: 0,
      bgPadX: 12,
      bgPadY: 8,
      strokeWidth: 8,
      strokeColor: '#151827',
      shadowBlur: 16,
      shadowColor: 'rgba(0,0,0,0.65)',
      letterSpacing: 2,
      rotation: -2,
    },
  },
  {
    id: 'editorial-title',
    name: 'Editorial Serif',
    previewBg: 'linear-gradient(135deg,#F8FAFC,#E2E8F0)',
    previewColor: '#171A2B',
    layer: {
      text: 'New Collection',
      fontFamily: 'serif',
      fontSize: 62,
      fontWeight: 700,
      color: '#FFFFFF',
      bgColor: '',
      bgAlpha: 0,
      bgRadius: 0,
      bgPadX: 12,
      bgPadY: 8,
      strokeWidth: 0,
      strokeColor: '#000000',
      shadowBlur: 20,
      shadowColor: 'rgba(21,24,39,0.55)',
      letterSpacing: 1,
      rotation: 0,
    },
  },
  {
    id: 'neon-cyan',
    name: 'Electric Glow',
    previewBg: 'linear-gradient(135deg,#0F172A,#1E1B4B)',
    previewColor: '#22D3EE',
    layer: {
      text: 'STUDIO DROP',
      fontFamily: 'sans',
      fontSize: 60,
      fontWeight: 800,
      color: '#E0F2FE',
      bgColor: '#0F172A',
      bgAlpha: 0.72,
      bgRadius: 14,
      bgPadX: 24,
      bgPadY: 12,
      strokeWidth: 2,
      strokeColor: '#16B9D4',
      shadowBlur: 26,
      shadowColor: 'rgba(22,185,212,0.9)',
      letterSpacing: 4,
      rotation: 0,
    },
  },
  {
    id: 'price-tag',
    name: 'Price Tag',
    previewBg: 'linear-gradient(135deg,#10B981,#059669)',
    previewColor: '#FFFFFF',
    layer: {
      text: '₹999 ONLY',
      fontFamily: 'mono',
      fontSize: 44,
      fontWeight: 700,
      color: '#FFFFFF',
      bgColor: '#059669',
      bgAlpha: 0.96,
      bgRadius: 99,
      bgPadX: 26,
      bgPadY: 12,
      strokeWidth: 0,
      strokeColor: '#064E3B',
      shadowBlur: 14,
      shadowColor: 'rgba(6,78,59,0.45)',
      letterSpacing: 1,
      rotation: 0,
    },
  },
  {
    id: 'minimal-caption',
    name: 'Minimal Card',
    previewBg: 'linear-gradient(135deg,#FFFFFF,#F1F5F9)',
    previewColor: '#171A2B',
    layer: {
      text: 'CRAFTED FOR SPEED',
      fontFamily: 'sans',
      fontSize: 34,
      fontWeight: 800,
      color: '#171A2B',
      bgColor: '#FFFFFF',
      bgAlpha: 0.94,
      bgRadius: 12,
      bgPadX: 22,
      bgPadY: 11,
      strokeWidth: 0,
      strokeColor: '#171A2B',
      shadowBlur: 18,
      shadowColor: 'rgba(21,24,39,0.22)',
      letterSpacing: 3,
      rotation: 0,
    },
  },
  {
    id: 'signature',
    name: 'Signature',
    previewBg: 'linear-gradient(135deg,#334155,#0F172A)',
    previewColor: '#FDE68A',
    layer: {
      text: 'Limited Edition',
      fontFamily: 'script',
      fontSize: 66,
      fontWeight: 400,
      color: '#FEF3C7',
      bgColor: '',
      bgAlpha: 0,
      bgRadius: 0,
      bgPadX: 10,
      bgPadY: 8,
      strokeWidth: 0,
      strokeColor: '#000000',
      shadowBlur: 14,
      shadowColor: 'rgba(21,24,39,0.6)',
      letterSpacing: 0,
      rotation: -3,
    },
  },
  {
    id: 'watermark-stamp',
    name: 'Brand Stamp',
    previewBg: 'linear-gradient(135deg,#1E293B,#475569)',
    previewColor: '#CBD5E1',
    layer: {
      text: '© OPS WORKSPACE',
      fontFamily: 'mono',
      fontSize: 28,
      fontWeight: 700,
      color: '#FFFFFF',
      bgColor: '#151827',
      bgAlpha: 0.52,
      bgRadius: 8,
      bgPadX: 16,
      bgPadY: 8,
      strokeWidth: 0,
      strokeColor: '#FFFFFF',
      shadowBlur: 0,
      shadowColor: 'rgba(0,0,0,0)',
      letterSpacing: 2,
      rotation: 0,
      opacity: 0.82,
    },
  },
];

export const STICKER_SHAPES = [
  { id: 'starburst', name: 'Sale Starburst', fill: '#F43F5E', stroke: '#FFFFFF', defaultW: 190, defaultH: 190, label: 'NEW' },
  { id: 'pill-badge', name: 'Pill Ribbon', fill: '#6258E8', stroke: '#FFFFFF', defaultW: 240, defaultH: 76, label: 'FEATURED' },
  { id: 'rounded-card', name: 'Glass Panel', fill: '#151827', stroke: '#16B9D4', defaultW: 280, defaultH: 160, label: '' },
  { id: 'circle-seal', name: 'Circle Seal', fill: '#16B9D4', stroke: '#FFFFFF', defaultW: 160, defaultH: 160, label: '100%' },
  { id: 'arrow-right', name: 'Accent Arrow', fill: '#F59E0B', stroke: '#151827', defaultW: 200, defaultH: 90, label: '' },
  { id: 'speech-bubble', name: 'Callout Bubble', fill: '#FFFFFF', stroke: '#6258E8', defaultW: 240, defaultH: 130, label: 'TIP!' },
  { id: 'verified', name: 'Verified Check', fill: '#10B981', stroke: '#FFFFFF', defaultW: 130, defaultH: 130, label: '' },
  { id: 'stars-5', name: '5-Star Rating', fill: '#F59E0B', stroke: '#FFFFFF', defaultW: 240, defaultH: 64, label: '' },
];

export function createDefaultEditState() {
  return {
    preset: 'original',
    exposure: 0,     // -50..50
    brightness: 0,   // -50..50
    contrast: 0,     // -50..50
    saturation: 0,   // -100..100
    warmth: 0,       // -50..50
    tint: 0,         // -50..50
    blur: 0,         // 0..10 px
    sharpen: 0,      // 0..100
    grain: 0,        // 0..50
    grayscale: 0,    // 0..100
    sepia: 0,        // 0..100
    vignette: 0,     // 0..80
    duotone: null,   // null or [darkHex, lightHex]
    duotoneIntensity: 85,
    rotate: 0,       // 0, 90, 180, 270
    straighten: 0,   // -45..45
    flipH: false,
    flipV: false,
    cropRatio: 'original',
    customCrop: null, // Optional { x, y, w, h } normalized 0..1 from interactive touch/drag crop
    canvasPreset: 'original',
    bgRemove: {
      enabled: false,
      mode: 'edge-flood', // 'edge-flood' | 'global-color'
      tolerance: 34,      // 5..85
      feather: 2,         // 0..6
      targetRgb: null,    // null = auto-sample corners, or [r, g, b]
    },
    backdrop: {
      type: 'none', // 'none' | 'transparent' | 'solid' | 'gradient' | 'blur'
      color: '#FFFFFF',
      gradientId: 'midnight-indigo',
      blurPx: 16,
    },
    frame: {
      padding: 0,       // 0..140 px (percentage-scaled on export)
      radius: 0,        // 0..120 px
      shadow: 0,        // 0..60
      borderWidth: 0,   // 0..24
      borderColor: '#FFFFFF',
    },
    watermarkText: '',
    watermarkOpacity: 35,
    watermarkSize: 28,
    watermarkPos: 'bottom-right',
    layers: [],  // Draggable/resizable text, shape, image layers (normalized 0..1 coordinates!)
    strokes: [], // Freehand brush / highlighter / privacy-blur strokes (normalized 0..1 points!)
  };
}

let layerSeq = 1;

/**
 * Creates a normalized (0..1 canvas coordinate) interactive Express layer.
 */
export function createImageLayer(kind = 'text', overrides = {}) {
  const id = overrides.id || `lyr_${Date.now().toString(36)}_${layerSeq++}`;
  if (kind === 'shape') {
    return {
      id,
      kind: 'shape',
      name: overrides.name || 'Badge Shape',
      shapeType: overrides.shapeType || 'starburst',
      label: overrides.label ?? 'NEW',
      x: 0.76,
      y: 0.24,
      w: 0.22,
      h: 0.22,
      fill: '#6258E8',
      stroke: '#FFFFFF',
      strokeWidth: 4,
      textColor: '#FFFFFF',
      opacity: 1,
      rotation: 0,
      visible: true,
      locked: false,
      ...overrides,
    };
  }
  if (kind === 'image') {
    return {
      id,
      kind: 'image',
      name: overrides.name || 'Logo Overlay',
      src: overrides.src || '',
      x: 0.5,
      y: 0.5,
      w: 0.28,
      h: 0.28,
      radius: 12,
      shadow: 16,
      opacity: 1,
      rotation: 0,
      visible: true,
      locked: false,
      ...overrides,
    };
  }
  return {
    id,
    kind: 'text',
    name: overrides.name || (overrides.text ? String(overrides.text).slice(0, 22) : 'Headline Text'),
    text: 'DOUBLE-CLICK TO EDIT',
    x: 0.5,
    y: 0.5,
    scale: 1,
    fontFamily: 'sans',
    fontSize: 56,
    fontWeight: 800,
    align: 'center',
    color: '#FFFFFF',
    bgColor: '',
    bgAlpha: 0,
    bgRadius: 12,
    bgPadX: 20,
    bgPadY: 10,
    strokeWidth: 0,
    strokeColor: '#151827',
    shadowBlur: 14,
    shadowColor: 'rgba(21,24,39,0.5)',
    letterSpacing: 1,
    opacity: 1,
    rotation: 0,
    visible: true,
    locked: false,
    ...overrides,
  };
}

/**
 * Computes approximate normalized bounding box { left, top, right, bottom, cx, cy, w, h }
 * for a layer in canvas pixel dimensions.
 */
export function getLayerPixelBox(layer, canvasW, canvasH) {
  const cx = (layer.x ?? 0.5) * canvasW;
  const cy = (layer.y ?? 0.5) * canvasH;
  if (layer.kind === 'text') {
    const scaleFactor = Math.max(0.4, canvasW / 1000);
    const fontPx = Math.max(14, (layer.fontSize || 52) * (layer.scale || 1) * scaleFactor);
    const lines = String(layer.text || 'Text').split('\n');
    const longest = Math.max(2, ...lines.map((l) => l.length));
    const padX = (layer.bgPadX || 18) * scaleFactor;
    const padY = (layer.bgPadY || 10) * scaleFactor;
    const w = Math.max(fontPx * 2, longest * fontPx * 0.62 + padX * 2);
    const h = Math.max(fontPx * 1.35, lines.length * fontPx * 1.24 + padY * 2);
    return { left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2, cx, cy, w, h };
  }
  const w = Math.max(36, (layer.w || 0.22) * canvasW);
  const h = Math.max(36, (layer.h || 0.22) * canvasH);
  return { left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2, cx, cy, w, h };
}

/**
 * Hit-tests interactive layers from top (last in array) to bottom.
 * Returns { layer, handle: 'body' | 'se' } or null.
 */
export function hitTestImageLayer(layers, px, py, canvasW, canvasH, handleRadius = 22) {
  if (!Array.isArray(layers) || !layers.length) return null;
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i];
    if (!layer || layer.visible === false || layer.locked) continue;
    const box = getLayerPixelBox(layer, canvasW, canvasH);
    // Test bottom-right scale handle first
    if (Math.hypot(px - box.right, py - box.bottom) <= handleRadius) {
      return { layer, handle: 'se', box };
    }
    if (px >= box.left - 8 && px <= box.right + 8 && py >= box.top - 8 && py <= box.bottom + 8) {
      return { layer, handle: 'body', box };
    }
  }
  return null;
}

/**
 * Magnetic snap helper for normalized 0..1 layer positions (center X/Y and rule-of-thirds).
 */
export function snapLayerPosition(nx, ny, threshold = 0.018) {
  const targets = [0.5, 1 / 3, 2 / 3];
  let x = Math.max(0.02, Math.min(0.98, nx));
  let y = Math.max(0.02, Math.min(0.98, ny));
  let snapX = null;
  let snapY = null;
  for (const t of targets) {
    if (Math.abs(x - t) <= threshold) { x = t; snapX = t; break; }
  }
  for (const t of targets) {
    if (Math.abs(y - t) <= threshold) { y = t; snapY = t; break; }
  }
  return { x, y, snapX, snapY };
}

/**
 * Parses a hex color string (#RGB or #RRGGBB) into [r, g, b].
 */
export function hexToRgb(hex) {
  const clean = String(hex || '#000000').replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 0,
      parseInt(clean[2] + clean[2], 16) || 0,
    ];
  }
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

/**
 * Smart Background Remover (100% local pixel algorithm).
 * - mode: 'edge-flood' removes background connected to the 4 edges/corners (preserves interior subject colors!).
 * - mode: 'global-color' removes matching backdrop color anywhere in the image (ideal for logos/graphics).
 * - tolerance: 5..85 Euclidean color distance threshold.
 * - feather: 0..6 soft alpha ramp around subject edges for clean anti-aliased cutouts.
 */
export function removeBackgroundRgba(rgba, width, height, options = {}) {
  const out = new Uint8ClampedArray(rgba);
  const total = width * height;
  if (!total || out.length < total * 4) {
    return { rgba: out, removedCount: 0, removedPercent: 0, targetRgb: [255, 255, 255] };
  }

  const mode = options.mode === 'global-color' ? 'global-color' : 'edge-flood';
  const tolerance = Math.max(4, Math.min(120, Number(options.tolerance ?? 34)));
  const feather = Math.max(0, Math.min(8, Number(options.feather ?? 2)));
  const softSpan = Math.max(1, feather * 10);
  const hardDist = tolerance * 2.2;
  const maxDist = hardDist + softSpan;

  // Auto-sample median/average background RGB from the 4 corners if not provided
  let targetRgb = options.targetRgb;
  if (!Array.isArray(targetRgb) || targetRgb.length < 3) {
    const pts = [
      0,
      Math.max(0, width - 1),
      Math.max(0, (height - 1) * width),
      Math.max(0, (height - 1) * width + (width - 1)),
      Math.floor(width / 2),
    ];
    let sr = 0; let sg = 0; let sb = 0;
    for (const p of pts) {
      sr += out[p * 4];
      sg += out[p * 4 + 1];
      sb += out[p * 4 + 2];
    }
    targetRgb = [Math.round(sr / pts.length), Math.round(sg / pts.length), Math.round(sb / pts.length)];
  }
  const [tr, tg, tb] = targetRgb;

  const colorDist = (idx) => {
    const dr = out[idx] - tr;
    const dg = out[idx + 1] - tg;
    const db = out[idx + 2] - tb;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  let removedCount = 0;

  if (mode === 'global-color') {
    for (let p = 0; p < total; p++) {
      const i = p * 4;
      if (out[i + 3] === 0) continue;
      const d = colorDist(i);
      if (d <= hardDist) {
        out[i + 3] = 0;
        removedCount++;
      } else if (feather > 0 && d < maxDist) {
        const ratio = (d - hardDist) / softSpan;
        out[i + 3] = Math.round(out[i + 3] * ratio);
      }
    }
    return {
      rgba: out,
      removedCount,
      removedPercent: Math.round((removedCount / total) * 100),
      targetRgb,
    };
  }

  // Border-seeded flood fill using compact typed-array queue
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (x, y) => {
    const p = y * width + x;
    if (visited[p]) return;
    const d = colorDist(p * 4);
    if (d <= maxDist) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    if (height > 1) trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    if (width > 1) trySeed(width - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const i = p * 4;
    const d = colorDist(i);
    if (d <= hardDist) {
      out[i + 3] = 0;
      removedCount++;
    } else if (feather > 0 && d < maxDist) {
      const ratio = (d - hardDist) / softSpan;
      out[i + 3] = Math.min(out[i + 3], Math.round(out[i + 3] * ratio));
      // Don't expand aggressively across soft edges so subject stays intact
      continue;
    }

    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) {
      const n = p - 1;
      if (!visited[n] && colorDist(n * 4) <= maxDist) { visited[n] = 1; queue[tail++] = n; }
    }
    if (x + 1 < width) {
      const n = p + 1;
      if (!visited[n] && colorDist(n * 4) <= maxDist) { visited[n] = 1; queue[tail++] = n; }
    }
    if (y > 0) {
      const n = p - width;
      if (!visited[n] && colorDist(n * 4) <= maxDist) { visited[n] = 1; queue[tail++] = n; }
    }
    if (y + 1 < height) {
      const n = p + width;
      if (!visited[n] && colorDist(n * 4) <= maxDist) { visited[n] = 1; queue[tail++] = n; }
    }
  }

  return {
    rgba: out,
    removedCount,
    removedPercent: Math.round((removedCount / total) * 100),
    targetRgb,
  };
}

/**
 * Analyzes RGBA luminance percentiles & mean saturation to propose natural 1-click Auto Enhance deltas.
 */
export function computeAutoEnhanceAdjustments(rgba) {
  if (!rgba || rgba.length < 16) {
    return { exposure: 6, contrast: 12, saturation: 10, sharpen: 16 };
  }
  const hist = new Uint32Array(256);
  const stride = Math.max(4, Math.floor(rgba.length / 60000) * 4);
  let samples = 0;
  let satSum = 0;

  for (let i = 0; i < rgba.length; i += stride) {
    if (rgba[i + 3] < 24) continue;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const lum = Math.max(0, Math.min(255, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
    hist[lum]++;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    satSum += mx > 0 ? (mx - mn) / mx : 0;
    samples++;
  }
  if (!samples) return { exposure: 6, contrast: 12, saturation: 10, sharpen: 16 };

  let acc = 0;
  let p5 = 0; let p50 = 128; let p95 = 255;
  let got5 = false; let got50 = false;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (!got5 && acc >= samples * 0.05) { p5 = v; got5 = true; }
    if (!got50 && acc >= samples * 0.5) { p50 = v; got50 = true; }
    if (acc >= samples * 0.95) { p95 = v; break; }
  }
  const spread = Math.max(10, p95 - p5);
  const avgSat = satSum / samples;

  // Target median luminance ~132, dynamic spread ~195, pleasant saturation ~0.38
  const exposure = Math.max(-22, Math.min(28, Math.round((132 - p50) * 0.28)));
  const contrast = Math.max(-8, Math.min(32, Math.round(((198 - spread) / 198) * 38) + 6));
  const saturation = Math.max(-10, Math.min(28, Math.round((0.38 - avgSat) * 45) + 8));
  const sharpen = 18;

  return { exposure, contrast, saturation, sharpen };
}

/**
 * 3x3 Unsharp Mask Sharpen convolution on RGBA buffer (preserves alpha).
 */
export function applySharpenRgba(rgba, width, height, amount = 0) {
  const amt = Math.max(0, Math.min(100, Number(amount) || 0));
  if (amt <= 0 || width < 3 || height < 3) return new Uint8ClampedArray(rgba);
  const out = new Uint8ClampedArray(rgba);
  const k = (amt / 100) * 0.85;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      if (rgba[idx + 3] === 0) continue;
      for (let c = 0; c < 3; c++) {
        const center = rgba[idx + c];
        const neighbors = (
          rgba[idx - 4 + c] +
          rgba[idx + 4 + c] +
          rgba[idx - width * 4 + c] +
          rgba[idx + width * 4 + c]
        ) * 0.25;
        const val = center + (center - neighbors) * k * 2.4;
        out[idx + c] = val < 0 ? 0 : val > 255 ? 255 : val;
      }
    }
  }
  return out;
}

/**
 * Smooth Duotone luminance remap on RGBA buffer.
 */
export function applyDuotoneRgba(rgba, darkHex, lightHex, intensity = 85) {
  const mix = Math.max(0, Math.min(1, Number(intensity ?? 85) / 100));
  if (mix <= 0 || !darkHex || !lightHex) return new Uint8ClampedArray(rgba);
  const [dr, dg, db] = hexToRgb(darkHex);
  const [lr, lg, lb] = hexToRgb(lightHex);
  const out = new Uint8ClampedArray(rgba);

  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) continue;
    const lum = (0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2]) / 255;
    const tr = dr + (lr - dr) * lum;
    const tg = dg + (lg - dg) * lum;
    const tb = db + (lb - db) * lum;
    out[i] = Math.round(out[i] * (1 - mix) + tr * mix);
    out[i + 1] = Math.round(out[i + 1] * (1 - mix) + tg * mix);
    out[i + 2] = Math.round(out[i + 2] * (1 - mix) + tb * mix);
  }
  return out;
}

/**
 * Parses a user-entered target file size + unit into exact integer bytes.
 * Returns { ok, bytes, error } with safe boundaries (5 KB to 50 MB).
 */
export function parseTargetBytes(value, unit = 'KB') {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return { ok: false, bytes: 0, error: 'Enter a positive target file size.' };
  }
  const u = String(unit || 'KB').toUpperCase();
  const mult = u === 'MB' ? 1024 * 1024 : u === 'B' ? 1 : 1024;
  const bytes = Math.round(num * mult);
  if (bytes < 5 * 1024) {
    return { ok: false, bytes, error: 'Minimum practical target size is 5 KB to avoid severe image corruption.' };
  }
  if (bytes > 50 * 1024 * 1024) {
    return { ok: false, bytes, error: 'Maximum target size is 50 MB.' };
  }
  return { ok: true, bytes, error: null };
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Inspects RGBA pixel buffer to determine whether an image actually uses transparency.
 */
export function hasAlphaChannel(rgbaPixels) {
  if (!rgbaPixels || rgbaPixels.length < 4) return false;
  const stride = Math.max(4, Math.floor(rgbaPixels.length / 40000) * 4);
  for (let i = 3; i < rgbaPixels.length; i += stride) {
    if (rgbaPixels[i] < 252) return true;
  }
  return false;
}

/**
 * Computes crop rectangle inside source image dimensions.
 * Supports either an interactive normalized customCrop ({ x, y, w, h } in 0..1)
 * or a centered aspect-ratio preset.
 */
export function computeCropRect(srcW, srcH, ratioId = 'original', customCrop = null) {
  const w = Math.max(1, Math.round(srcW));
  const h = Math.max(1, Math.round(srcH));
  if (
    customCrop &&
    Number.isFinite(customCrop.x) &&
    Number.isFinite(customCrop.y) &&
    Number.isFinite(customCrop.w) &&
    Number.isFinite(customCrop.h) &&
    customCrop.w > 0.02 &&
    customCrop.h > 0.02
  ) {
    const cx = Math.max(0, Math.min(0.98, customCrop.x));
    const cy = Math.max(0, Math.min(0.98, customCrop.y));
    const cw = Math.max(0.02, Math.min(1 - cx, customCrop.w));
    const ch = Math.max(0.02, Math.min(1 - cy, customCrop.h));
    return {
      sx: Math.round(cx * w),
      sy: Math.round(cy * h),
      sw: Math.max(1, Math.round(cw * w)),
      sh: Math.max(1, Math.round(ch * h)),
    };
  }
  const found = CROP_RATIOS.find((r) => r.id === ratioId);
  if (!found || !found.ratio) {
    return { sx: 0, sy: 0, sw: w, sh: h };
  }
  const targetRatio = found.ratio;
  const currentRatio = w / h;
  if (Math.abs(currentRatio - targetRatio) < 0.002) {
    return { sx: 0, sy: 0, sw: w, sh: h };
  }
  if (currentRatio > targetRatio) {
    const sw = Math.max(1, Math.round(h * targetRatio));
    return { sx: Math.round((w - sw) / 2), sy: 0, sw, sh: h };
  }
  const sh = Math.max(1, Math.round(w / targetRatio));
  return { sx: 0, sy: Math.round((h - sh) / 2), sw: w, sh };
}

/**
 * Builds standard CanvasRenderingContext2D / CSS filter string from edit state.
 */
export function buildFilterCss(state = {}) {
  const expBright = 100 + (Number(state.exposure) || 0) * 0.9 + (Number(state.brightness) || 0);
  const bright = Math.max(20, Math.min(220, Math.round(expBright)));
  const contrast = Math.max(20, Math.min(220, Math.round(100 + (Number(state.contrast) || 0) * 1.1)));
  const sat = Math.max(0, Math.min(240, Math.round(100 + (Number(state.saturation) || 0))));
  const blur = Math.max(0, Math.min(12, Number(state.blur) || 0));
  const gray = Math.max(0, Math.min(100, Number(state.grayscale) || 0));
  const sepia = Math.max(0, Math.min(100, Number(state.sepia) || 0));

  const parts = [];
  if (bright !== 100) parts.push(`brightness(${bright}%)`);
  if (contrast !== 100) parts.push(`contrast(${contrast}%)`);
  if (sat !== 100) parts.push(`saturate(${sat}%)`);
  if (gray > 0) parts.push(`grayscale(${gray}%)`);
  if (sepia > 0) parts.push(`sepia(${sepia}%)`);
  if (blur > 0) parts.push(`blur(${blur.toFixed(1)}px)`);
  return parts.length ? parts.join(' ') : 'none';
}

/**
 * Intelligent Binary-Search Target-Size Optimizer.
 */
export async function optimizeToTargetSize(encodeFn, targetBytes, options = {}) {
  const {
    mimeType = 'image/webp',
    mode = 'balanced',
    tolerancePct = 5,
    allowDownscale = true,
    minWidth = 240,
    minHeight = 240,
    origWidth = 1000,
    origHeight = 1000,
    signal = null,
    onProgress = null,
  } = options;

  const isLosslessPng = mimeType === 'image/png';
  const minQuality = mode === 'quality' ? 0.62 : mode === 'target' ? 0.14 : 0.34;
  const maxQuality = 0.96;
  const maxBytesAllowed = Math.round(targetBytes * (1 + Math.max(0, tolerancePct) / 100));

  let iterations = 0;
  let bestUnder = null;
  let smallestSeen = null;

  const track = (res, quality, scale) => {
    iterations++;
    const entry = { ...res, quality, scale };
    if (!smallestSeen || entry.bytes < smallestSeen.bytes) {
      smallestSeen = entry;
    }
    if (entry.bytes <= maxBytesAllowed) {
      if (!bestUnder || entry.bytes > bestUnder.bytes) {
        bestUnder = entry;
      }
    }
    if (onProgress) {
      onProgress({ iterations, bytes: entry.bytes, quality, scale });
    }
    return entry;
  };

  const checkAbort = () => {
    if (signal && signal.aborted) {
      const err = new Error('Compression cancelled.');
      err.name = 'AbortError';
      throw err;
    }
  };

  checkAbort();
  const hiTest = track(await encodeFn({ quality: maxQuality, scale: 1 }), maxQuality, 1);
  if (hiTest.bytes <= maxBytesAllowed) {
    return {
      result: hiTest,
      iterations,
      hitTarget: hiTest.bytes <= maxBytesAllowed,
      downscaled: false,
      note: hiTest.bytes <= targetBytes
        ? 'Target met at full resolution and high visual quality.'
        : 'Target met within tolerance at full resolution.',
    };
  }

  if (!isLosslessPng) {
    let lo = minQuality;
    let hi = maxQuality;
    for (let step = 0; step < 7; step++) {
      checkAbort();
      const mid = Number(((lo + hi) / 2).toFixed(3));
      const res = track(await encodeFn({ quality: mid, scale: 1 }), mid, 1);
      if (res.bytes <= targetBytes) {
        lo = mid;
        if (res.bytes >= targetBytes * 0.94) break;
      } else {
        hi = mid;
      }
      if (hi - lo < 0.02) break;
    }
    if (bestUnder) {
      return {
        result: bestUnder,
        iterations,
        hitTarget: true,
        downscaled: false,
        note: `Optimized to ${formatBytes(bestUnder.bytes)} at full resolution (quality ${Math.round(bestUnder.quality * 100)}%).`,
      };
    }
  }

  if (allowDownscale) {
    const minScaleW = origWidth > minWidth ? minWidth / origWidth : 1;
    const minScaleH = origHeight > minHeight ? minHeight / origHeight : 1;
    const minScale = Math.min(1, Math.max(minScaleW, minScaleH, 0.2));

    const baseBytes = smallestSeen ? smallestSeen.bytes : hiTest.bytes;
    const estScale = Math.max(minScale, Math.min(0.92, Math.sqrt(targetBytes / Math.max(1, baseBytes)) * 1.05));
    const candidateScales = [estScale, estScale * 0.78, estScale * 0.6, minScale]
      .map((s) => Number(Math.max(minScale, Math.min(0.95, s)).toFixed(3)))
      .filter((s, i, arr) => s < 0.99 && (i === 0 || Math.abs(arr[i - 1] - s) > 0.03));

    for (const sc of candidateScales) {
      checkAbort();
      const testQ = isLosslessPng ? 1 : Math.min(0.84, Math.max(minQuality, 0.74));
      const probe = track(await encodeFn({ quality: testQ, scale: sc }), testQ, sc);
      if (probe.bytes <= maxBytesAllowed) {
        if (!isLosslessPng && probe.bytes < targetBytes * 0.85) {
          let lo = testQ;
          let hi = maxQuality;
          for (let step = 0; step < 4; step++) {
            checkAbort();
            const mid = Number(((lo + hi) / 2).toFixed(3));
            const refined = track(await encodeFn({ quality: mid, scale: sc }), mid, sc);
            if (refined.bytes <= targetBytes) lo = mid;
            else hi = mid;
          }
        }
        return {
          result: bestUnder,
          iterations,
          hitTarget: true,
          downscaled: true,
          note: `Reached ${formatBytes(bestUnder.bytes)} by resizing to ${bestUnder.width}×${bestUnder.height} px (${Math.round(bestUnder.scale * 100)}% scale).`,
        };
      }
      if (!isLosslessPng) {
        checkAbort();
        const floorProbe = track(await encodeFn({ quality: minQuality, scale: sc }), minQuality, sc);
        if (floorProbe.bytes <= maxBytesAllowed) {
          return {
            result: bestUnder,
            iterations,
            hitTarget: true,
            downscaled: true,
            note: `Reached ${formatBytes(bestUnder.bytes)} at ${bestUnder.width}×${bestUnder.height} px and ${Math.round(bestUnder.quality * 100)}% quality.`,
          };
        }
      }
    }
  }

  return {
    result: smallestSeen,
    iterations,
    hitTarget: false,
    downscaled: smallestSeen.scale < 0.999,
    note: isLosslessPng
      ? `Closest achievable lossless PNG is ${formatBytes(smallestSeen.bytes)} (target was ${formatBytes(targetBytes)}). Switch format to WebP or JPEG for smaller files.`
      : `Closest achievable size while preserving minimum quality floor is ${formatBytes(smallestSeen.bytes)} (target was ${formatBytes(targetBytes)}).`,
  };
}

/**
 * Lightweight bounded Undo / Redo history manager for non-destructive image edits.
 */
export function createHistoryStack(initialState, maxSize = 40) {
  const clone = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
  let stack = [clone(initialState)];
  let index = 0;

  return {
    current() {
      return clone(stack[index]);
    },
    push(nextState) {
      stack = stack.slice(0, index + 1);
      stack.push(clone(nextState));
      if (stack.length > maxSize) {
        stack.shift();
      } else {
        index++;
      }
      return this.current();
    },
    canUndo() {
      return index > 0;
    },
    canRedo() {
      return index < stack.length - 1;
    },
    undo() {
      if (index > 0) index--;
      return this.current();
    },
    redo() {
      if (index < stack.length - 1) index++;
      return this.current();
    },
    reset(state) {
      stack = [clone(state)];
      index = 0;
      return this.current();
    },
  };
}
