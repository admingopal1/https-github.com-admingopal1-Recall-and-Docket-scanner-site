/**
 * Ops Workspace — Spreadsheet, CSV/Excel Data Cleaner, Pivot & PDF Report Engine
 * 100% browser-local pure data engine with zero external uploads.
 */

export const SAMPLE_DATASETS = {
  'ecommerce-orders': {
    name: 'E-Commerce Orders (Sample with Duplicates)',
    headers: ['Order ID', 'Channel', 'Courier', 'City', 'SKU', 'Qty', 'Order Value (INR)', 'Status'],
    rows: [
      ['ORD-9041', 'Amazon', 'Delhivery', 'Mumbai', 'LBL-4X6-1000', 4, 1800, 'Delivered'],
      ['ORD-9042', 'Flipkart', 'Ekart', 'Bengaluru', 'BOX-12X10', 25, 1450, 'Delivered'],
      ['ORD-9043', 'Meesho', 'Delhivery', 'Delhi', 'TAPE-48MM', 10, 620, 'In Transit'],
      ['ORD-9044', 'Amazon', 'BlueDart', 'Pune', 'LBL-4X6-1000', 6, 2700, 'Delivered'],
      ['ORD-9042', 'Flipkart', 'Ekart', 'Bengaluru', 'BOX-12X10', 25, 1450, 'Delivered'],
      ['ORD-9045', 'D2C Store', 'BlueDart', 'Hyderabad', 'POUCH-POLY-100', 15, 2250, 'Delivered'],
      ['ORD-9046', 'Meesho', 'XpressBees', 'Jaipur', 'TAPE-48MM', 8, 496, 'RTO'],
      ['ORD-9047', 'Flipkart', 'Ekart', '  Chennai  ', 'BOX-12X10', 40, 2320, 'Delivered'],
      ['ORD-9048', 'Amazon', 'Delhivery', 'Kolkata', 'LBL-4X6-1000', 5, 2250, 'Delivered'],
      ['ORD-9049', 'D2C Store', 'BlueDart', 'Mumbai', 'SCAN-USB-2D', 2, 4900, 'Delivered'],
      ['ORD-9050', 'Flipkart', 'Delhivery', 'Ahmedabad', 'POUCH-POLY-100', 20, 3000, 'In Transit'],
      ['ORD-9044', 'Amazon', 'BlueDart', 'Pune', 'LBL-4X6-1000', 6, 2700, 'Delivered'],
      ['ORD-9051', 'Meesho', 'XpressBees', 'Lucknow', 'TAPE-48MM', 12, 744, 'Delivered'],
      ['ORD-9052', 'Amazon', 'BlueDart', 'Bengaluru', 'SCAN-USB-2D', 1, 2450, 'Delivered'],
    ],
  },
  'warehouse-inventory': {
    name: 'Warehouse Inventory Ledger (Sample)',
    headers: ['SKU', 'Item Name', 'Category', 'Bin', 'On Hand', 'Unit Cost (INR)', 'Stock Value (INR)'],
    rows: [
      ['LBL-4X6-1000', 'Thermal Labels 4x6 Roll', 'Consumables', 'A-01', 180, 310, 55800],
      ['BOX-12X10', 'Corrugated Box 12x10x8', 'Packaging', 'B-04', 950, 28, 26600],
      ['TAPE-48MM', 'BOPP Packing Tape Clear', 'Consumables', 'A-03', 420, 42, 17640],
      ['POUCH-POLY-100', 'Tamper-Proof Courier Bag', 'Packaging', 'B-09', 640, 95, 60800],
      ['SCAN-USB-2D', '2D Wired Barcode Scanner', 'Hardware', 'C-02', 24, 1650, 39600],
      ['PRN-THRM-4', '4-Inch Thermal Printer', 'Hardware', 'C-01', 11, 7800, 85800],
      ['BBL-WRAP-100', 'Bubble Wrap Roll 100m', 'Packaging', 'B-12', 85, 520, 44200],
      ['RIB-WAX-110', 'Thermal Wax Ribbon 110mm', 'Consumables', 'A-05', 140, 145, 20300],
    ],
  },
};

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function parseNumberLoose(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
  const s = String(val ?? '').trim();
  if (!s) return NaN;
  // Strip currency prefixes, commas, percent signs safely
  const cleaned = s.replace(/^[₹$€£]\s*/, '').replace(/,/g, '').replace(/%$/, '').trim();
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return NaN;
  return Number(cleaned);
}

/**
 * RFC-4180 compliant CSV / TSV / semicolon parser with automatic delimiter detection.
 */
export function parseCsvTsvText(rawText = '') {
  const text = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!text.trim()) return { headers: [], rows: [] };

  const firstLine = text.split('\n').find((l) => l.trim().length > 0) || '';
  const counts = {
    ',': (firstLine.match(/,/g) || []).length,
    '\t': (firstLine.match(/\t/g) || []).length,
    ';': (firstLine.match(/;/g) || []).length,
  };
  let delim = ',';
  if (counts['\t'] > counts[','] && counts['\t'] >= counts[';']) delim = '\t';
  else if (counts[';'] > counts[',']) delim = ';';

  const matrix = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    matrix.push(row);
  }

  // Drop trailing empty line caused by final newline
  while (matrix.length && matrix[matrix.length - 1].every((c) => String(c).trim() === '')) {
    matrix.pop();
  }
  if (!matrix.length) return { headers: [], rows: [] };

  const rawHeaders = matrix[0].map((h, idx) => String(h ?? '').trim() || `Column ${idx + 1}`);
  const colCount = rawHeaders.length;
  const rows = matrix.slice(1).map((r) => {
    const normalized = new Array(colCount);
    for (let c = 0; c < colCount; c++) {
      normalized[c] = r[c] !== undefined ? r[c] : '';
    }
    return normalized;
  });

  return { headers: rawHeaders, rows };
}

/**
 * Parses a JSON array of objects (or wrapped { data/items/rows: [...] }) into tabular form.
 */
export function parseJsonDataset(rawText = '') {
  const parsed = JSON.parse(String(rawText || ''));
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.data)
      ? parsed.data
      : Array.isArray(parsed?.items)
        ? parsed.items
        : Array.isArray(parsed?.rows)
          ? parsed.rows
          : null;

  if (!list || !list.length) {
    throw new Error('JSON must contain a non-empty array of objects or rows.');
  }

  if (Array.isArray(list[0])) {
    const headers = list[0].map((h, i) => String(h ?? '').trim() || `Column ${i + 1}`);
    const rows = list.slice(1).map((r) => headers.map((_, i) => (r[i] !== undefined ? r[i] : '')));
    return { headers, rows };
  }

  const keySet = new Set();
  for (const item of list) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      Object.keys(item).forEach((k) => keySet.add(k));
    }
  }
  const headers = [...keySet];
  if (!headers.length) throw new Error('No columns found in JSON objects.');
  const rows = list.map((item) =>
    headers.map((k) => {
      const v = item && typeof item === 'object' ? item[k] : '';
      if (v === null || v === undefined) return '';
      return typeof v === 'object' ? JSON.stringify(v) : v;
    })
  );
  return { headers, rows };
}

export function serializeToCsv(headers = [], rows = []) {
  const esc = (val) => {
    const s = String(val ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [headers.map(esc).join(',')];
  for (const r of rows) {
    lines.push(headers.map((_, i) => esc(r[i] ?? '')).join(','));
  }
  return lines.join('\r\n');
}

export function serializeToJsonObjects(headers = [], rows = []) {
  return rows.map((r) => {
    const obj = {};
    headers.forEach((h, i) => {
      const raw = r[i] ?? '';
      const num = parseNumberLoose(raw);
      obj[h] = typeof raw === 'number' ? raw : (!Number.isNaN(num) && String(raw).trim() !== '' && !/^[0][0-9]+$/.test(String(raw).trim()) ? num : raw);
    });
    return obj;
  });
}

/**
 * Computes dataset quality & statistical profile across all columns.
 */
export function computeDatasetProfile(headers = [], rows = []) {
  const colCount = headers.length;
  const rowCount = rows.length;
  let emptyCells = 0;
  const seenRows = new Set();
  let duplicateCount = 0;

  for (const r of rows) {
    const sig = headers.map((_, i) => String(r[i] ?? '').trim().toLowerCase()).join('\u001F');
    if (seenRows.has(sig)) duplicateCount++;
    else seenRows.add(sig);

    for (let c = 0; c < colCount; c++) {
      if (String(r[c] ?? '').trim() === '') emptyCells++;
    }
  }

  const columns = headers.map((name, c) => {
    let nonEmpty = 0;
    let numericCount = 0;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    const uniques = new Set();

    for (const r of rows) {
      const v = r[c];
      const s = String(v ?? '').trim();
      if (!s) continue;
      nonEmpty++;
      uniques.add(s);
      const n = parseNumberLoose(v);
      if (!Number.isNaN(n)) {
        numericCount++;
        sum += n;
        if (n < min) min = n;
        if (n > max) max = n;
      }
    }

    const isNumeric = nonEmpty > 0 && numericCount / nonEmpty >= 0.8;
    return {
      index: c,
      name,
      type: isNumeric ? 'number' : 'text',
      nonEmpty,
      uniqueCount: uniques.size,
      sum: isNumeric ? round2(sum) : null,
      avg: isNumeric && numericCount > 0 ? round2(sum / numericCount) : null,
      min: isNumeric && min !== Infinity ? round2(min) : null,
      max: isNumeric && max !== -Infinity ? round2(max) : null,
    };
  });

  return { rowCount, colCount, emptyCells, duplicateCount, columns };
}

/**
 * Cleans a dataset cleanly without mutating the input arrays.
 */
export function cleanDataset(headers = [], rows = [], opts = {}) {
  const {
    trimWhitespace = false,
    removeEmptyRows = false,
    dedupeBy = 'none', // 'none' | 'all' | columnName
    caseColumn = '',
    caseMode = '', // 'title' | 'upper' | 'lower'
    findText = '',
    replaceText = '',
    findColumn = 'all',
    caseSensitive = false,
  } = opts;

  let trimmedCells = 0;
  let replacedCells = 0;
  let removedEmpty = 0;
  let removedDuplicates = 0;

  let next = rows.map((r) => headers.map((_, i) => (r[i] !== undefined ? r[i] : '')));

  if (trimWhitespace) {
    next = next.map((r) =>
      r.map((cell) => {
        if (typeof cell !== 'string') return cell;
        const cleaned = cell.trim().replace(/\s{2,}/g, ' ');
        if (cleaned !== cell) trimmedCells++;
        return cleaned;
      })
    );
  }

  if (findText !== '') {
    const targetIdx = findColumn === 'all' ? -1 : headers.indexOf(findColumn);
    const escaped = String(findText).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, caseSensitive ? 'g' : 'gi');
    next = next.map((r) =>
      r.map((cell, idx) => {
        if (targetIdx !== -1 && idx !== targetIdx) return cell;
        const s = String(cell ?? '');
        const rep = s.replace(rx, String(replaceText ?? ''));
        if (rep !== s) replacedCells++;
        return rep;
      })
    );
  }

  if (caseMode && caseColumn) {
    const cIdx = caseColumn === 'all' ? -1 : headers.indexOf(caseColumn);
    const transform = (str) => {
      if (caseMode === 'upper') return str.toUpperCase();
      if (caseMode === 'lower') return str.toLowerCase();
      if (caseMode === 'title') {
        return str.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
      }
      return str;
    };
    next = next.map((r) =>
      r.map((cell, idx) => {
        if (cIdx !== -1 && idx !== cIdx) return cell;
        if (typeof cell !== 'string') return cell;
        return transform(cell);
      })
    );
  }

  if (removeEmptyRows) {
    const before = next.length;
    next = next.filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
    removedEmpty = before - next.length;
  }

  if (dedupeBy && dedupeBy !== 'none') {
    const keyIdx = dedupeBy === 'all' ? -1 : headers.indexOf(dedupeBy);
    const seen = new Set();
    const deduped = [];
    for (const r of next) {
      const sig =
        keyIdx === -1
          ? r.map((c) => String(c ?? '').trim().toLowerCase()).join('\u001F')
          : String(r[keyIdx] ?? '').trim().toLowerCase();
      if (seen.has(sig)) {
        removedDuplicates++;
      } else {
        seen.add(sig);
        deduped.push(r);
      }
    }
    next = deduped;
  }

  return {
    headers: [...headers],
    rows: next,
    stats: { trimmedCells, replacedCells, removedEmpty, removedDuplicates },
  };
}

export function filterAndSortRows(headers = [], rows = [], { query = '', sortCol = -1, sortDir = 'asc' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  let indexed = rows.map((row, originalIndex) => ({ row, originalIndex }));

  if (q) {
    indexed = indexed.filter(({ row }) =>
      row.some((cell) => String(cell ?? '').toLowerCase().includes(q))
    );
  }

  if (sortCol >= 0 && sortCol < headers.length) {
    const dir = sortDir === 'desc' ? -1 : 1;
    indexed.sort((a, b) => {
      const va = a.row[sortCol] ?? '';
      const vb = b.row[sortCol] ?? '';
      const na = parseNumberLoose(va);
      const nb = parseNumberLoose(vb);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) {
        return (na - nb) * dir;
      }
      return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  }

  return indexed;
}

/**
 * Computes a Pivot / Group-By aggregation table + chart-ready series.
 */
export function computePivotSummary(headers = [], rows = [], { groupCol = '', valueCol = '', agg = 'sum' } = {}) {
  const gIdx = headers.indexOf(groupCol);
  if (gIdx === -1) {
    return { headers: ['Group', 'Count', 'Metric', 'Share %'], rows: [], chartLabels: [], chartValues: [], total: 0 };
  }
  const vIdx = valueCol ? headers.indexOf(valueCol) : -1;
  const effectiveAgg = vIdx === -1 ? 'count' : agg;

  const groups = new Map();
  for (const r of rows) {
    const rawKey = String(r[gIdx] ?? '').trim() || '(Blank)';
    if (!groups.has(rawKey)) {
      groups.set(rawKey, { count: 0, sum: 0, numericCount: 0, min: Infinity, max: -Infinity });
    }
    const g = groups.get(rawKey);
    g.count++;
    if (vIdx !== -1) {
      const n = parseNumberLoose(r[vIdx]);
      if (!Number.isNaN(n)) {
        g.numericCount++;
        g.sum += n;
        if (n < g.min) g.min = n;
        if (n > g.max) g.max = n;
      }
    }
  }

  const entries = [];
  for (const [label, stats] of groups.entries()) {
    let val = stats.count;
    if (effectiveAgg === 'sum') val = round2(stats.sum);
    else if (effectiveAgg === 'avg') val = stats.numericCount > 0 ? round2(stats.sum / stats.numericCount) : 0;
    else if (effectiveAgg === 'min') val = stats.min === Infinity ? 0 : round2(stats.min);
    else if (effectiveAgg === 'max') val = stats.max === -Infinity ? 0 : round2(stats.max);
    entries.push({ label, count: stats.count, value: val });
  }

  entries.sort((a, b) => b.value - a.value || b.count - a.count);
  const total = round2(entries.reduce((acc, e) => acc + Math.max(0, e.value), 0));
  const aggTitle =
    effectiveAgg === 'count'
      ? 'Row Count'
      : `${effectiveAgg.toUpperCase()}(${valueCol})`;

  const outRows = entries.map((e) => {
    const share = total > 0 ? `${round2((Math.max(0, e.value) / total) * 100)}%` : '0%';
    return [e.label, e.count, e.value, share];
  });

  return {
    headers: [groupCol, 'Count', aggTitle, 'Share %'],
    rows: outRows,
    chartLabels: entries.map((e) => e.label),
    chartValues: entries.map((e) => e.value),
    metricLabel: aggTitle,
    total,
  };
}

function cleanPdfText(str) {
  return String(str ?? '')
    .replace(/₹/g, 'INR ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .trim();
}

/**
 * Generates a crisp vector A4 PDF Table Report from spreadsheet or pivot data.
 */
export async function generateDataReportPdfBytes(pdfLib, { title = 'Ops Workspace Data Report', headers = [], rows = [], summaryLines = [] } = {}) {
  const { PDFDocument, StandardFonts, rgb } = pdfLib;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const landscape = headers.length > 5;
  const W = landscape ? 841.89 : 595.28;
  const H = landscape ? 595.28 : 841.89;
  const M = 36;
  const usableW = W - M * 2;
  const maxCols = Math.min(headers.length, landscape ? 10 : 7);
  const colW = usableW / Math.max(1, maxCols);

  const navy = rgb(17 / 255, 21 / 255, 43 / 255);
  const aqua = rgb(54 / 255, 214 / 255, 197 / 255);
  const zebra = rgb(247 / 255, 245 / 255, 240 / 255);
  const slate = rgb(88 / 255, 96 / 255, 122 / 255);
  const border = rgb(224 / 255, 227 / 255, 240 / 255);
  const white = rgb(1, 1, 1);

  const rowH = 20;
  let page = doc.addPage([W, H]);
  let pageNum = 1;

  const drawHeader = (p, isFirst) => {
    p.drawRectangle({ x: 0, y: H - 54, width: W, height: 54, color: navy });
    p.drawRectangle({ x: 0, y: H - 57, width: W, height: 3, color: aqua });
    p.drawText(cleanPdfText(title).slice(0, 72), { x: M, y: H - 33, size: 15, font: fontBold, color: white });
    const meta = `Generated ${new Date().toISOString().slice(0, 10)}  |  ${rows.length} rows x ${headers.length} columns`;
    p.drawText(meta, { x: M, y: H - 47, size: 8.5, font, color: rgb(0.84, 0.86, 0.96) });

    let y = H - 78;
    if (isFirst && summaryLines.length) {
      const strip = cleanPdfText(summaryLines.join('   |   ')).slice(0, 120);
      p.drawText(strip, { x: M, y, size: 8.8, font: fontBold, color: slate });
      y -= 18;
    }

    // Table header bar
    p.drawRectangle({ x: M, y: y - 16, width: usableW, height: 22, color: navy });
    for (let c = 0; c < maxCols; c++) {
      const label = cleanPdfText(headers[c]).slice(0, Math.max(8, Math.floor(colW / 5.4)));
      p.drawText(label, { x: M + c * colW + 5, y: y - 9, size: 8.5, font: fontBold, color: white });
    }
    return y - 18;
  };

  let y = drawHeader(page, true);
  const maxRows = Math.min(rows.length, 400);

  for (let i = 0; i < maxRows; i++) {
    if (y - rowH < 44) {
      page.drawText(`Page ${pageNum}`, { x: W - M - 40, y: 20, size: 8, font, color: slate });
      page = doc.addPage([W, H]);
      pageNum++;
      y = drawHeader(page, false);
    }

    if (i % 2 === 1) {
      page.drawRectangle({ x: M, y: y - rowH + 4, width: usableW, height: rowH, color: zebra });
    }
    page.drawLine({ start: { x: M, y: y - rowH + 4 }, end: { x: W - M, y: y - rowH + 4 }, thickness: 0.4, color: border });

    const r = rows[i];
    for (let c = 0; c < maxCols; c++) {
      const txt = cleanPdfText(r[c]).slice(0, Math.max(8, Math.floor(colW / 5.0)));
      page.drawText(txt, { x: M + c * colW + 5, y: y - 11, size: 8.2, font, color: navy });
    }
    y -= rowH;
  }

  page.drawText(`Page ${pageNum}`, { x: W - M - 40, y: 20, size: 8, font, color: slate });
  return await doc.save({ useObjectStreams: true });
}

// ============================================================================
// DATA DETECTIVE INTELLIGENCE — Outliers, Date/Phone/Number Validation & Ops
// ============================================================================

export function normalizeDateIso(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    const dd = Number(d);
    const mm = Number(m);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${y}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime()) && dt.getFullYear() >= 1900 && dt.getFullYear() <= 2100) {
    return dt.toISOString().slice(0, 10);
  }
  return null;
}

export function normalizePhone(raw, defaultCountryCode = '+91') {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const digits = s.replace(/\D/g, '');
  if (digits.length === 10) return `${defaultCountryCode} ${digits.slice(0, 5)} ${digits.slice(5)}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  if (digits.length >= 7 && digits.length <= 15) return `+${digits}`;
  return s;
}

export function analyzeDataDetective(headers = [], rows = []) {
  const profile = computeDatasetProfile(headers, rows);
  const emptyColumns = [];
  const outliers = [];
  const invalidNumbers = [];
  const invalidDates = [];
  let inconsistentSpacing = 0;

  for (let c = 0; c < headers.length; c++) {
    const col = profile.columns[c];
    const colName = headers[c];
    if (col.nonEmpty === 0) emptyColumns.push(colName);

    const isDateCol = /date|dob|time|created|updated|shipped/i.test(colName);
    const numVals = [];

    for (let r = 0; r < rows.length; r++) {
      const raw = rows[r]?.[c];
      const str = String(raw ?? '');
      if (str !== str.trim() || /\s{2,}/.test(str)) inconsistentSpacing++;
      const trimmed = str.trim();
      if (!trimmed) continue;

      if (col.type === 'number') {
        const n = parseNumberLoose(trimmed);
        if (Number.isNaN(n)) {
          invalidNumbers.push({ row: r + 1, column: colName, value: trimmed });
        } else {
          numVals.push({ row: r + 1, value: n });
        }
      }
      if (isDateCol) {
        const iso = normalizeDateIso(trimmed);
        if (!iso) invalidDates.push({ row: r + 1, column: colName, value: trimmed });
      }
    }

    // IQR statistical outlier detection when >= 4 numeric values exist
    if (numVals.length >= 4) {
      const sorted = numVals.map((x) => x.value).sort((a, b) => a - b);
      const q1 = sorted[Math.floor((sorted.length - 1) * 0.25)];
      const q3 = sorted[Math.floor((sorted.length - 1) * 0.75)];
      const iqr = q3 - q1;
      if (iqr > 0) {
        const low = q1 - 1.5 * iqr;
        const high = q3 + 1.5 * iqr;
        for (const item of numVals) {
          if (item.value < low || item.value > high) {
            outliers.push({ row: item.row, column: colName, value: item.value, bounds: [round2(low), round2(high)] });
          }
        }
      }
    }
  }

  return {
    ...profile,
    emptyColumns,
    outliers,
    invalidNumbers,
    invalidDates,
    inconsistentSpacing,
  };
}

export function splitColumnData(headers = [], rows = [], { columnName, delimiter = ' ', leftName = '', rightName = '' } = {}) {
  const idx = headers.indexOf(columnName);
  if (idx === -1) return { headers: [...headers], rows: rows.map((r) => [...r]) };
  const lName = leftName || `${columnName} (Part 1)`;
  const rName = rightName || `${columnName} (Part 2)`;
  const nextHeaders = [...headers, lName, rName];
  const nextRows = rows.map((r) => {
    const val = String(r[idx] ?? '');
    const cut = delimiter ? val.indexOf(delimiter) : -1;
    const partA = cut >= 0 ? val.slice(0, cut).trim() : val.trim();
    const partB = cut >= 0 ? val.slice(cut + delimiter.length).trim() : '';
    return [...r, partA, partB];
  });
  return { headers: nextHeaders, rows: nextRows };
}

export function mergeColumnsData(headers = [], rows = [], { colA, colB, separator = ' ', newName = '' } = {}) {
  const iA = headers.indexOf(colA);
  const iB = headers.indexOf(colB);
  if (iA === -1 || iB === -1) return { headers: [...headers], rows: rows.map((r) => [...r]) };
  const label = newName || `${colA} + ${colB}`;
  const nextHeaders = [...headers, label];
  const nextRows = rows.map((r) => {
    const a = String(r[iA] ?? '').trim();
    const b = String(r[iB] ?? '').trim();
    return [...r, [a, b].filter(Boolean).join(separator)];
  });
  return { headers: nextHeaders, rows: nextRows };
}

export function removeEmptyColumnsData(headers = [], rows = []) {
  const keepIndices = [];
  for (let c = 0; c < headers.length; c++) {
    if (rows.some((r) => String(r[c] ?? '').trim() !== '')) keepIndices.push(c);
  }
  return {
    headers: keepIndices.map((c) => headers[c]),
    rows: rows.map((r) => keepIndices.map((c) => r[c] ?? '')),
    removedColumns: headers.length - keepIndices.length,
  };
}

export function fillBlankValuesData(headers = [], rows = [], { columnName = 'all', fillValue = 'N/A' } = {}) {
  const idx = columnName === 'all' ? -1 : headers.indexOf(columnName);
  let filled = 0;
  const nextRows = rows.map((r) =>
    r.map((cell, c) => {
      if (idx !== -1 && c !== idx) return cell;
      if (String(cell ?? '').trim() === '') {
        filled++;
        return fillValue;
      }
      return cell;
    })
  );
  return { headers: [...headers], rows: nextRows, filled };
}

