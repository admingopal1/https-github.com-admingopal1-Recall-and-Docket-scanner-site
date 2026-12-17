/**
 * Ops Workspace — Reality Compare (Universal Multi-Format Diff Engine)
 * Supports Text/Code/DOCX line LCS diff, JSON structural key diff,
 * CSV/XLSX cell-by-cell diff, and RGBA pixel-level visual diff heatmaps.
 * Clearly reports text/structural/pixel-level differences (never claims semantic AI).
 */

/**
 * Line-by-line Longest Common Subsequence (LCS) text diff.
 */
export function diffTextLines(leftText = '', rightText = '', { ignoreWhitespace = false } = {}) {
  const norm = (s) => (ignoreWhitespace ? s.trim().replace(/\s+/g, ' ') : s);
  const a = String(leftText ?? '').replace(/\r\n/g, '\n').split('\n');
  const b = String(rightText ?? '').replace(/\r\n/g, '\n').split('\n');
  const m = a.length;
  const n = b.length;

  // Guard memory for huge texts by falling back to linear aligned diff above 1500 lines
  if (m * n > 2_250_000) {
    const maxLen = Math.max(m, n);
    const ops = [];
    let added = 0;
    let removed = 0;
    let unchanged = 0;
    for (let i = 0; i < maxLen; i++) {
      const la = i < m ? a[i] : undefined;
      const lb = i < n ? b[i] : undefined;
      if (la !== undefined && lb !== undefined && norm(la) === norm(lb)) {
        ops.push({ type: 'same', leftLine: i + 1, rightLine: i + 1, leftText: la, rightText: lb });
        unchanged++;
      } else {
        if (la !== undefined) {
          ops.push({ type: 'removed', leftLine: i + 1, rightLine: null, leftText: la, rightText: '' });
          removed++;
        }
        if (lb !== undefined) {
          ops.push({ type: 'added', leftLine: null, rightLine: i + 1, leftText: '', rightText: lb });
          added++;
        }
      }
    }
    return { ops, summary: { added, removed, unchanged, mode: 'line-aligned-fast' } };
  }

  const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (norm(a[i]) === norm(b[j])) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  let unchanged = 0;
  while (i < m && j < n) {
    if (norm(a[i]) === norm(b[j])) {
      ops.push({ type: 'same', leftLine: i + 1, rightLine: j + 1, leftText: a[i], rightText: b[j] });
      unchanged++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: 'removed', leftLine: i + 1, rightLine: null, leftText: a[i], rightText: '' });
      removed++;
      i++;
    } else {
      ops.push({ type: 'added', leftLine: null, rightLine: j + 1, leftText: '', rightText: b[j] });
      added++;
      j++;
    }
  }
  while (i < m) {
    ops.push({ type: 'removed', leftLine: i + 1, rightLine: null, leftText: a[i], rightText: '' });
    removed++;
    i++;
  }
  while (j < n) {
    ops.push({ type: 'added', leftLine: null, rightLine: j + 1, leftText: '', rightText: b[j] });
    added++;
    j++;
  }
  return { ops, summary: { added, removed, unchanged, mode: 'lcs-line-diff' } };
}

/**
 * Recursive JSON structural diff by JSON path (e.g. $.items[2].price).
 */
export function diffJsonStructures(leftObj, rightObj, path = '$', out = []) {
  const isObj = (v) => v !== null && typeof v === 'object';
  if (Object.is(leftObj, rightObj)) return out;

  if (!isObj(leftObj) || !isObj(rightObj) || Array.isArray(leftObj) !== Array.isArray(rightObj)) {
    out.push({ path, type: 'modified', before: leftObj, after: rightObj });
    return out;
  }

  if (Array.isArray(leftObj)) {
    const maxLen = Math.max(leftObj.length, rightObj.length);
    for (let i = 0; i < maxLen; i++) {
      const p = `${path}[${i}]`;
      if (i >= leftObj.length) out.push({ path: p, type: 'added', before: undefined, after: rightObj[i] });
      else if (i >= rightObj.length) out.push({ path: p, type: 'removed', before: leftObj[i], after: undefined });
      else diffJsonStructures(leftObj[i], rightObj[i], p, out);
    }
    return out;
  }

  const keys = new Set([...Object.keys(leftObj), ...Object.keys(rightObj)]);
  for (const k of Array.from(keys).sort()) {
    const p = `${path}.${k}`;
    const inL = Object.prototype.hasOwnProperty.call(leftObj, k);
    const inR = Object.prototype.hasOwnProperty.call(rightObj, k);
    if (!inL && inR) out.push({ path: p, type: 'added', before: undefined, after: rightObj[k] });
    else if (inL && !inR) out.push({ path: p, type: 'removed', before: leftObj[k], after: undefined });
    else diffJsonStructures(leftObj[k], rightObj[k], p, out);
  }
  return out;
}

/**
 * Cell-by-cell spreadsheet / CSV diff on 2D arrays (headers + rows).
 */
export function diffSpreadsheetTables(leftAoa = [], rightAoa = []) {
  const maxRows = Math.max(leftAoa.length, rightAoa.length);
  const maxCols = Math.max(
    leftAoa.reduce((m, r) => Math.max(m, r.length), 0),
    rightAoa.reduce((m, r) => Math.max(m, r.length), 0)
  );
  const changes = [];
  let addedRows = 0;
  let removedRows = 0;
  let modifiedCells = 0;

  for (let r = 0; r < maxRows; r++) {
    const rowL = leftAoa[r];
    const rowR = rightAoa[r];
    if (!rowL && rowR) {
      addedRows++;
      changes.push({ row: r + 1, col: 0, colName: '(Entire Row)', type: 'added', before: '', after: rowR.join(' | ') });
      continue;
    }
    if (rowL && !rowR) {
      removedRows++;
      changes.push({ row: r + 1, col: 0, colName: '(Entire Row)', type: 'removed', before: rowL.join(' | '), after: '' });
      continue;
    }
    for (let c = 0; c < maxCols; c++) {
      const vL = String(rowL[c] ?? '');
      const vR = String(rowR[c] ?? '');
      if (vL !== vR) {
        modifiedCells++;
        const colName = String((leftAoa[0]?.[c] || rightAoa[0]?.[c] || `Col ${c + 1}`));
        changes.push({ row: r + 1, col: c + 1, colName, type: 'modified', before: vL, after: vR });
      }
    }
  }

  return {
    changes,
    summary: {
      leftRows: leftAoa.length,
      rightRows: rightAoa.length,
      addedRows,
      removedRows,
      modifiedCells,
      totalChanges: changes.length,
    },
  };
}

/**
 * Pixel-by-pixel RGBA visual comparison producing a magenta difference heatmap buffer.
 */
export function diffImagePixels(rgbaA, rgbaB, width, height, { threshold = 18 } = {}) {
  const totalPixels = width * height;
  const out = new Uint8ClampedArray(totalPixels * 4);
  let changedPixels = 0;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const dr = Math.abs((rgbaA[idx] || 0) - (rgbaB[idx] || 0));
    const dg = Math.abs((rgbaA[idx + 1] || 0) - (rgbaB[idx + 1] || 0));
    const db = Math.abs((rgbaA[idx + 2] || 0) - (rgbaB[idx + 2] || 0));
    const da = Math.abs((rgbaA[idx + 3] || 0) - (rgbaB[idx + 3] || 0));
    const delta = Math.max(dr, dg, db, da);
    if (delta > threshold) {
      changedPixels++;
      out[idx] = 255;
      out[idx + 1] = 64;
      out[idx + 2] = 129;
      out[idx + 3] = 255;
    } else {
      // Dimmed grayscale context so changed pixels pop visually
      const lum = Math.round(((rgbaA[idx] || 0) * 0.299 + (rgbaA[idx + 1] || 0) * 0.587 + (rgbaA[idx + 2] || 0) * 0.114) * 0.45 + 140);
      out[idx] = lum;
      out[idx + 1] = lum;
      out[idx + 2] = lum;
      out[idx + 3] = 255;
    }
  }

  return {
    diffRgba: out,
    width,
    height,
    totalPixels,
    changedPixels,
    diffPercent: totalPixels > 0 ? Number(((changedPixels / totalPixels) * 100).toFixed(3)) : 0,
  };
}

export function buildComparisonReport({ mode, leftName, rightName, summary, details = [] }) {
  return {
    tool: 'Ops Workspace — Reality Compare',
    comparisonBasis: 'Deterministic structural, text, cell, or pixel-level comparison (not semantic AI interpretation).',
    generatedAt: new Date().toISOString(),
    mode,
    leftFile: leftName,
    rightFile: rightName,
    summary,
    differences: details.slice(0, 1000),
  };
}
