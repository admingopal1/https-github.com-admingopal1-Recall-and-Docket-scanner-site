// PDF Reader Engine Helpers:
// - Fit-width & Fit-page zoom calculations
// - Outline / bookmark flattening with resolved page numbers
// - Cross-page case-insensitive text search returning per-page match counts & highlight boxes

export function computeFitZoom(containerWidth, containerHeight, pageWidthAt1, pageHeightAt1, mode = 'fit-width', pad = 32, opts = {}) {
  const availW = Math.max(200, (containerWidth || 800) - pad);
  const availH = Math.max(200, (containerHeight || 600) - pad);
  const w = Math.max(1, pageWidthAt1 || 595.28);
  const h = Math.max(1, pageHeightAt1 || 841.89);
  const spreadW = opts && opts.dualPage ? w * 2 + (opts.gap || 16) : w;

  const scaleW = availW / spreadW;
  const scaleH = availH / h;
  const raw = mode === 'fit-page' ? Math.min(scaleW, scaleH) : scaleW;
  return Math.max(0.35, Math.min(3.0, Number(raw.toFixed(2))));
}

// Group 1-based page numbers into side-by-side pairs for Dual-Page (2-up) reading view
export function computeDualPagePairs(totalPages) {
  const n = Math.max(0, Math.floor(Number(totalPages) || 0));
  const pairs = [];
  for (let p = 1; p <= n; p += 2) {
    pairs.push(p + 1 <= n ? [p, p + 1] : [p]);
  }
  return pairs;
}

// Flatten PDF.js nested document outline into clickable entries with 1-based page numbers
export async function extractFlatOutline(pdfDoc) {
  if (!pdfDoc || typeof pdfDoc.getOutline !== 'function') return [];
  const outline = await pdfDoc.getOutline();
  if (!Array.isArray(outline) || !outline.length) return [];

  const flat = [];
  async function walk(items, depth = 0) {
    for (const item of items) {
      let pageNumber = null;
      try {
        let dest = item.dest;
        if (typeof dest === 'string') dest = await pdfDoc.getDestination(dest);
        if (Array.isArray(dest) && dest[0]) {
          const idx = await pdfDoc.getPageIndex(dest[0]);
          if (Number.isInteger(idx) && idx >= 0) pageNumber = idx + 1;
        }
      } catch {}
      flat.push({
        title: String(item.title || 'Untitled Bookmark').trim(),
        pageNumber,
        depth,
      });
      if (Array.isArray(item.items) && item.items.length) {
        await walk(item.items, Math.min(4, depth + 1));
      }
    }
  }
  await walk(outline, 0);
  return flat;
}

// Search extracted per-page PDF.js text items for a query string; returns matches with item indices for highlight boxes
export function searchPageTextItems(pagesTextCache, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const matches = [];

  for (const entry of pagesTextCache) {
    const items = entry.items || [];
    items.forEach((it, itemIdx) => {
      const str = String(it.str || '');
      const lower = str.toLowerCase();
      let pos = lower.indexOf(q);
      while (pos !== -1) {
        matches.push({
          pageNumber: entry.pageNumber,
          itemIdx,
          startChar: pos,
          length: q.length,
          snippet: str.trim().slice(0, 80),
        });
        pos = lower.indexOf(q, pos + q.length);
      }
    });
  }
  return matches;
}
