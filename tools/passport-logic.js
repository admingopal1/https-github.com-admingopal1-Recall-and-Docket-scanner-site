/**
 * Ops Workspace — Passport / ID Photo Engine, Smart Background Cleanup & Print Sheet Math
 * Pure browser-local image & layout utilities.
 */

export const PASSPORT_PRESETS = [
  { id: 'in-passport', name: 'India Passport / Visa', widthMm: 35, heightMm: 45, defaultTargetKb: 50, note: '35 × 45 mm (2:2.57)' },
  { id: 'us-passport', name: 'US Passport / Visa (2×2 in)', widthMm: 51, heightMm: 51, defaultTargetKb: 100, note: '51 × 51 mm (Square)' },
  { id: 'pan-card', name: 'India PAN Card', widthMm: 25, heightMm: 35, defaultTargetKb: 50, note: '25 × 35 mm (NSDL/UTIITSL)' },
  { id: 'ssc-upsc', name: 'SSC / UPSC / Exam Form', widthMm: 35, heightMm: 45, defaultTargetKb: 40, note: '35 × 45 mm (20–50 KB)' },
  { id: 'eu-schengen', name: 'UK / EU Schengen Visa', widthMm: 35, heightMm: 45, defaultTargetKb: 100, note: '35 × 45 mm' },
  { id: 'dl-id', name: 'Driving License / ID', widthMm: 32, heightMm: 40, defaultTargetKb: 50, note: '32 × 40 mm' },
];

export const PRINT_SHEETS = {
  '4x6': { id: '4x6', name: '4 × 6 inch Photo Paper', widthMm: 152.4, heightMm: 101.6, marginMm: 4 },
  a4: { id: 'a4', name: 'A4 Sheet (210 × 297 mm)', widthMm: 210, heightMm: 297, marginMm: 10 },
  letter: { id: 'letter', name: 'US Letter (8.5 × 11 in)', widthMm: 215.9, heightMm: 279.4, marginMm: 10 },
};

export function mmToPx(mm, dpi = 300) {
  return Math.max(1, Math.round((Number(mm) / 25.4) * Number(dpi)));
}

export function getPresetById(id) {
  return PASSPORT_PRESETS.find((p) => p.id === id) || PASSPORT_PRESETS[0];
}

/**
 * Computes exact tiled photo coordinates on a 300 DPI printable sheet with cut margins.
 */
export function computeSheetGridLayout(sheetId = '4x6', presetId = 'in-passport', dpi = 300, gapMm = 3) {
  const sheet = PRINT_SHEETS[sheetId] || PRINT_SHEETS['4x6'];
  const preset = getPresetById(presetId);

  const sheetW = mmToPx(sheet.widthMm, dpi);
  const sheetH = mmToPx(sheet.heightMm, dpi);
  const marginPx = mmToPx(sheet.marginMm, dpi);
  const gapPx = mmToPx(gapMm, dpi);
  const photoW = mmToPx(preset.widthMm, dpi);
  const photoH = mmToPx(preset.heightMm, dpi);

  const availW = Math.max(photoW, sheetW - marginPx * 2);
  const availH = Math.max(photoH, sheetH - marginPx * 2);

  const cols = Math.max(1, Math.floor((availW + gapPx) / (photoW + gapPx)));
  const rows = Math.max(1, Math.floor((availH + gapPx) / (photoH + gapPx)));

  const usedW = cols * photoW + (cols - 1) * gapPx;
  const usedH = rows * photoH + (rows - 1) * gapPx;
  const startX = Math.floor((sheetW - usedW) / 2);
  const startY = Math.floor((sheetH - usedH) / 2);

  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push({
        x: startX + c * (photoW + gapPx),
        y: startY + r * (photoH + gapPx),
        w: photoW,
        h: photoH,
      });
    }
  }

  return {
    sheet,
    preset,
    dpi,
    sheetW,
    sheetH,
    photoW,
    photoH,
    cols,
    rows,
    count: cells.length,
    cells,
  };
}

export function hexToRgbTuple(hex = '#FFFFFF') {
  const clean = String(hex || '#FFFFFF').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, 'F');
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
}

/**
 * Border-seeded BFS background cleanup & replacement on an RGBA buffer.
 * Samples the top-left, top-right, and top-center border pixels to estimate the wall/backdrop color,
 * then flood-fills connected background pixels so interior eyes/teeth/clothes remain untouched.
 */
export function replaceConnectedBackgroundRgba(rgba, width, height, { bgHex = '#FFFFFF', tolerance = 42, feather = 14 } = {}) {
  const out = new Uint8ClampedArray(rgba);
  if (!width || !height || out.length < width * height * 4) return out;

  const [tr, tg, tb] = hexToRgbTuple(bgHex);
  const sampleCoords = [
    [2, 2],
    [Math.max(0, width - 3), 2],
    [Math.floor(width / 2), 2],
    [2, Math.floor(height * 0.25)],
    [Math.max(0, width - 3), Math.floor(height * 0.25)],
  ];
  let sr = 0, sg = 0, sb = 0;
  for (const [x, y] of sampleCoords) {
    const idx = (y * width + x) * 4;
    sr += out[idx]; sg += out[idx + 1]; sb += out[idx + 2];
  }
  sr /= sampleCoords.length;
  sg /= sampleCoords.length;
  sb /= sampleCoords.length;

  const tol = Math.max(5, Math.min(180, Number(tolerance) || 42));
  const soft = Math.max(0, Math.min(60, Number(feather) || 14));
  const visited = new Uint8Array(width * height);
  const mask = new Float32Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const enqueue = (x, y) => {
    const pos = y * width + x;
    if (visited[pos]) return;
    visited[pos] = 1;
    queue[tail++] = pos;
  };

  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  const maxDist = tol + soft;
  while (head < tail) {
    const pos = queue[head++];
    const idx = pos * 4;
    const dist = Math.hypot(out[idx] - sr, out[idx + 1] - sg, out[idx + 2] - sb);
    if (dist > maxDist) continue;

    mask[pos] = dist <= tol ? 1 : Math.max(0, 1 - (dist - tol) / Math.max(1, soft));

    if (dist <= tol + soft * 0.5) {
      const x = pos % width;
      const y = (pos - x) / width;
      if (x > 0) enqueue(x - 1, y);
      if (x + 1 < width) enqueue(x + 1, y);
      if (y > 0) enqueue(x, y - 1);
      if (y + 1 < height) enqueue(x, y + 1);
    }
  }

  for (let p = 0; p < width * height; p++) {
    const m = mask[p];
    if (m <= 0) continue;
    const idx = p * 4;
    out[idx] = Math.round(out[idx] * (1 - m) + tr * m);
    out[idx + 1] = Math.round(out[idx + 1] * (1 - m) + tg * m);
    out[idx + 2] = Math.round(out[idx + 2] * (1 - m) + tb * m);
    out[idx + 3] = 255;
  }
  return out;
}

/**
 * Encodes mono Float32 PCM audio samples into a standard 16-bit WAV Uint8Array.
 */
export function encodeMonoWav(samples, sampleRate = 44100) {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}
