/**
 * Ops Workspace — Touch-First Screenshot Markup & Privacy Blur Engine
 * Pure ES module providing deterministic annotation state, hit-testing,
 * drag-repositioning, pixelation/mosaic blur math, and undo/redo history.
 */

export const MARKUP_TOOLS = [
  { id: 'select', label: 'Move / Select' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'rect', label: 'Box' },
  { id: 'highlight', label: 'Highlight' },
  { id: 'pen', label: 'Pen' },
  { id: 'step', label: 'Step 1·2·3' },
  { id: 'text', label: 'Text' },
  { id: 'blur', label: 'Privacy Blur' },
];

export const MARKUP_COLORS = [
  '#6258E8', // Indigo
  '#DC2626', // Alert Red
  '#16B9D4', // Cyan
  '#15803D', // Emerald
  '#F59E0B', // Amber
  '#171A2B', // Deep Ink
  '#FFFFFF', // White
];

let nextItemId = 1;

export function createMarkupState() {
  return {
    items: [],
    selectedId: null,
    nextStepNum: 1,
    history: [[]],
    historyIdx: 0,
  };
}

export function cloneItems(items) {
  return (items || []).map((it) => ({
    ...it,
    points: Array.isArray(it.points) ? it.points.map((p) => ({ x: p.x, y: p.y })) : undefined,
  }));
}

export function commitMarkupSnapshot(state) {
  const snap = cloneItems(state.items);
  state.history = state.history.slice(0, state.historyIdx + 1);
  state.history.push(snap);
  if (state.history.length > 50) {
    state.history.shift();
  }
  state.historyIdx = state.history.length - 1;
  recomputeNextStep(state);
  return state;
}

export function undoMarkup(state) {
  if (state.historyIdx <= 0) return false;
  state.historyIdx -= 1;
  state.items = cloneItems(state.history[state.historyIdx]);
  state.selectedId = null;
  recomputeNextStep(state);
  return true;
}

export function redoMarkup(state) {
  if (state.historyIdx >= state.history.length - 1) return false;
  state.historyIdx += 1;
  state.items = cloneItems(state.history[state.historyIdx]);
  state.selectedId = null;
  recomputeNextStep(state);
  return true;
}

export function recomputeNextStep(state) {
  let maxStep = 0;
  for (const it of state.items) {
    if (it.type === 'step' && Number(it.stepNum) > maxStep) {
      maxStep = Number(it.stepNum);
    }
  }
  state.nextStepNum = maxStep + 1;
}

export function createMarkupItem(type, opts = {}) {
  const id = `mk_${Date.now().toString(36)}_${nextItemId++}`;
  const color = opts.color || '#6258E8';
  const strokeWidth = Number(opts.strokeWidth) || 4;
  if (type === 'arrow') {
    return { id, type, x1: opts.x1 || 0, y1: opts.y1 || 0, x2: opts.x2 || 0, y2: opts.y2 || 0, color, strokeWidth };
  }
  if (type === 'rect' || type === 'highlight' || type === 'blur') {
    return {
      id,
      type,
      x: opts.x || 0,
      y: opts.y || 0,
      w: opts.w || 0,
      h: opts.h || 0,
      color,
      strokeWidth,
      blurStrength: Number(opts.blurStrength) || 14,
    };
  }
  if (type === 'pen') {
    return {
      id,
      type,
      color,
      strokeWidth,
      points: Array.isArray(opts.points) ? opts.points.map((p) => ({ x: p.x, y: p.y })) : [{ x: opts.x || 0, y: opts.y || 0 }],
    };
  }
  if (type === 'step') {
    return {
      id,
      type,
      x: opts.x || 0,
      y: opts.y || 0,
      r: Number(opts.r) || 18,
      stepNum: Number(opts.stepNum) || 1,
      color,
    };
  }
  if (type === 'text') {
    return {
      id,
      type,
      x: opts.x || 0,
      y: opts.y || 0,
      text: String(opts.text || 'Label'),
      fontSize: Number(opts.fontSize) || 22,
      color,
    };
  }
  return null;
}

export function getItemBounds(item) {
  if (!item) return { x: 0, y: 0, w: 0, h: 0 };
  if (item.type === 'rect' || item.type === 'highlight' || item.type === 'blur') {
    const x = item.w >= 0 ? item.x : item.x + item.w;
    const y = item.h >= 0 ? item.y : item.y + item.h;
    return { x, y, w: Math.abs(item.w), h: Math.abs(item.h) };
  }
  if (item.type === 'arrow') {
    const minX = Math.min(item.x1, item.x2);
    const minY = Math.min(item.y1, item.y2);
    const maxX = Math.max(item.x1, item.x2);
    const maxY = Math.max(item.y1, item.y2);
    return { x: minX - 8, y: minY - 8, w: Math.max(16, maxX - minX + 16), h: Math.max(16, maxY - minY + 16) };
  }
  if (item.type === 'pen') {
    const pts = item.points || [];
    if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
    let minX = pts[0].x, maxX = pts[0].x, minY = pts[0].y, maxY = pts[0].y;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { x: minX - 6, y: minY - 6, w: Math.max(12, maxX - minX + 12), h: Math.max(12, maxY - minY + 12) };
  }
  if (item.type === 'step') {
    const r = item.r || 18;
    return { x: item.x - r, y: item.y - r, w: r * 2, h: r * 2 };
  }
  if (item.type === 'text') {
    const fs = item.fontSize || 22;
    const approxW = Math.max(48, String(item.text || '').length * fs * 0.62 + 16);
    const approxH = fs * 1.45;
    return { x: item.x - 6, y: item.y - approxH + 6, w: approxW, h: approxH };
  }
  return { x: 0, y: 0, w: 0, h: 0 };
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitTestMarkup(items, x, y, tolerance = 14) {
  if (!Array.isArray(items)) return null;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.type === 'step') {
      if (Math.hypot(x - it.x, y - it.y) <= (it.r || 18) + tolerance * 0.6) return it;
    } else if (it.type === 'arrow') {
      if (distToSegment(x, y, it.x1, it.y1, it.x2, it.y2) <= Math.max(tolerance, (it.strokeWidth || 4) + 10)) return it;
    } else if (it.type === 'pen') {
      const pts = it.points || [];
      for (let j = 1; j < pts.length; j++) {
        if (distToSegment(x, y, pts[j - 1].x, pts[j - 1].y, pts[j].x, pts[j].y) <= tolerance) return it;
      }
      if (pts.length === 1 && Math.hypot(x - pts[0].x, y - pts[0].y) <= tolerance) return it;
    } else {
      const b = getItemBounds(it);
      if (x >= b.x - tolerance * 0.5 && x <= b.x + b.w + tolerance * 0.5 && y >= b.y - tolerance * 0.5 && y <= b.y + b.h + tolerance * 0.5) {
        return it;
      }
    }
  }
  return null;
}

export function translateMarkupItem(item, dx, dy) {
  if (!item) return;
  if (item.type === 'arrow') {
    item.x1 += dx;
    item.y1 += dy;
    item.x2 += dx;
    item.y2 += dy;
  } else if (item.type === 'pen' && Array.isArray(item.points)) {
    for (const p of item.points) {
      p.x += dx;
      p.y += dy;
    }
  } else {
    item.x = (item.x || 0) + dx;
    item.y = (item.y || 0) + dy;
  }
}

/**
 * Permanently pixelates a rectangular region of an ImageData buffer (mosaic privacy blur).
 * Pure pixel math so it works reliably across all browsers (even where ctx.filter is unsupported)
 * and is 100% unit-testable in Node.js.
 */
export function applyPixelateMosaic(rgbaData, imgW, imgH, rect, blockSize = 14) {
  if (!rgbaData || !imgW || !imgH || !rect) return rgbaData;
  const bx = Math.max(0, Math.floor(rect.x));
  const by = Math.max(0, Math.floor(rect.y));
  const bw = Math.min(imgW - bx, Math.ceil(rect.w));
  const bh = Math.min(imgH - by, Math.ceil(rect.h));
  const step = Math.max(4, Math.min(48, Math.round(blockSize || 14)));
  if (bw <= 0 || bh <= 0) return rgbaData;

  for (let y = by; y < by + bh; y += step) {
    const yEnd = Math.min(by + bh, y + step);
    for (let x = bx; x < bx + bw; x += step) {
      const xEnd = Math.min(bx + bw, x + step);
      let r = 0, g = 0, b = 0, a = 0, count = 0;
      for (let py = y; py < yEnd; py++) {
        for (let px = x; px < xEnd; px++) {
          const idx = (py * imgW + px) * 4;
          r += rgbaData[idx];
          g += rgbaData[idx + 1];
          b += rgbaData[idx + 2];
          a += rgbaData[idx + 3];
          count++;
        }
      }
      if (!count) continue;
      const ar = Math.round(r / count);
      const ag = Math.round(g / count);
      const ab = Math.round(b / count);
      const aa = Math.round(a / count);
      for (let py = y; py < yEnd; py++) {
        for (let px = x; px < xEnd; px++) {
          const idx = (py * imgW + px) * 4;
          rgbaData[idx] = ar;
          rgbaData[idx + 1] = ag;
          rgbaData[idx + 2] = ab;
          rgbaData[idx + 3] = aa;
        }
      }
    }
  }
  return rgbaData;
}

/**
 * Renders the full markup scene (base image or whiteboard + pixelate blurs + vector annotations).
 */
export function renderMarkupCanvas(ctx, width, height, baseImage, items, selectedId = null, showSelection = true) {
  ctx.clearRect(0, 0, width, height);
  if (baseImage) {
    ctx.drawImage(baseImage, 0, 0, width, height);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    // Subtle light dot grid for clean whiteboard mode
    ctx.fillStyle = 'rgba(23, 27, 53, 0.08)';
    for (let gx = 24; gx < width; gx += 28) {
      for (let gy = 24; gy < height; gy += 28) {
        ctx.fillRect(gx, gy, 2, 2);
      }
    }
  }

  // Pass 1: Privacy blur / pixelate mosaic regions directly onto the base pixels
  const blurs = (items || []).filter((it) => it.type === 'blur');
  if (blurs.length) {
    try {
      const imgData = ctx.getImageData(0, 0, width, height);
      for (const bItem of blurs) {
        const rect = getItemBounds(bItem);
        if (rect.w >= 4 && rect.h >= 4) {
          applyPixelateMosaic(imgData.data, width, height, rect, bItem.blurStrength || 14);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    } catch {}
  }

  // Pass 2: Vector annotations
  for (const it of items || []) {
    ctx.save();
    if (it.type === 'blur') {
      if (showSelection) {
        const b = getItemBounds(it);
        ctx.strokeStyle = it.id === selectedId ? '#6258E8' : 'rgba(22, 185, 212, 0.72)';
        ctx.lineWidth = it.id === selectedId ? 2.5 : 1.5;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(b.x, b.y, b.w, b.h);
      }
    } else if (it.type === 'rect') {
      const b = getItemBounds(it);
      ctx.strokeStyle = it.color;
      ctx.lineWidth = it.strokeWidth || 4;
      ctx.lineJoin = 'round';
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    } else if (it.type === 'highlight') {
      const b = getItemBounds(it);
      ctx.fillStyle = it.color === '#FFFFFF' ? '#F59E0B' : it.color;
      ctx.globalAlpha = 0.32;
      ctx.fillRect(b.x, b.y, b.w, b.h);
    } else if (it.type === 'arrow') {
      const lw = it.strokeWidth || 4;
      const angle = Math.atan2(it.y2 - it.y1, it.x2 - it.x1);
      const headLen = Math.max(14, lw * 3.8);
      ctx.strokeStyle = it.color;
      ctx.fillStyle = it.color;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(it.x1, it.y1);
      ctx.lineTo(it.x2 - Math.cos(angle) * (headLen * 0.55), it.y2 - Math.sin(angle) * (headLen * 0.55));
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(it.x2, it.y2);
      ctx.lineTo(it.x2 - headLen * Math.cos(angle - Math.PI / 6.2), it.y2 - headLen * Math.sin(angle - Math.PI / 6.2));
      ctx.lineTo(it.x2 - headLen * Math.cos(angle + Math.PI / 6.2), it.y2 - headLen * Math.sin(angle + Math.PI / 6.2));
      ctx.closePath();
      ctx.fill();
    } else if (it.type === 'pen' && it.points?.length) {
      ctx.strokeStyle = it.color;
      ctx.lineWidth = it.strokeWidth || 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(it.points[0].x, it.points[0].y);
      for (let i = 1; i < it.points.length; i++) {
        const prev = it.points[i - 1];
        const curr = it.points[i];
        const mx = (prev.x + curr.x) / 2;
        const my = (prev.y + curr.y) / 2;
        ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
      }
      const last = it.points[it.points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    } else if (it.type === 'step') {
      const r = it.r || 18;
      ctx.shadowColor = 'rgba(21, 24, 39, 0.30)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = it.color === '#FFFFFF' ? '#6258E8' : it.color;
      ctx.beginPath();
      ctx.arc(it.x, it.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(r * 1.05)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(it.stepNum || 1), it.x, it.y + 1);
    } else if (it.type === 'text') {
      const fs = it.fontSize || 22;
      ctx.font = `700 ${fs}px "Plus Jakarta Sans", sans-serif`;
      const metrics = ctx.measureText(it.text || '');
      const padX = 8;
      const padY = 5;
      const w = metrics.width + padX * 2;
      const h = fs * 1.3 + padY * 2;
      ctx.fillStyle = it.color === '#FFFFFF' ? 'rgba(21, 24, 39, 0.86)' : 'rgba(255, 255, 255, 0.92)';
      ctx.strokeStyle = it.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(it.x - padX, it.y - fs - padY + 4, w, h, 8);
      else ctx.rect(it.x - padX, it.y - fs - padY + 4, w, h);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = it.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(it.text || '', it.x, it.y);
    }

    // Selection bounding indicator
    if (showSelection && it.id === selectedId && it.type !== 'blur') {
      const b = getItemBounds(it);
      ctx.strokeStyle = '#16B9D4';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
    }
    ctx.restore();
  }
}
