/**
 * Ops Workspace — Visual Automation, Rules Engine, Digital Twin & Process Mining Engine
 * 100% browser-local, deterministic, zero external dependencies.
 * Connects genuinely implemented Ops Workspace engines:
 *  - CSV / Table Parsing & Cleaning (data-studio-engine.js)
 *  - Conditional IF/ELSE Rules Engine (safe expression matcher, zero eval)
 *  - Quality Gate validator (missing %, duplicates, min rows)
 *  - Multi-Up Vector PDF Label Generator (creative-studio-engine.js)
 *  - Discrete-Event Digital Twin & What-If Operations Simulator
 *  - Process Mining Event Log Analyzer (directly-follows transitions, rework, bottlenecks)
 */

export const SAMPLE_AUTOMATION_CSV = [
  'OrderID,SKU,Product,Courier,Qty,Amount,Bin',
  'ORD-5001,SKU-LBL46,Thermal Label Roll 4x6,Delhivery,4,1800,A-12',
  'ORD-5001,SKU-LBL46,Thermal Label Roll 4x6,Delhivery,4,1800,A-12',
  'ORD-5002,SKU-TAPE48,Tamper Seal Tape 48mm,BlueDart,6,920,B-04',
  'ORD-5003,SKU-BOX12,Corrugated Box 12x10,Ekart,10,2450,C-02',
  'ORD-5004,SKU-POUCH,Shipping Pouch Clear,Delhivery,1,240,A-03',
  'ORD-5005,SKU-SCAN1,Barcode Scanner Cradle,BlueDart,2,3100,B-09',
  'ORD-5006,SKU-WRAP,Bubble Mailer Pack 50,XpressBees,5,1350,A-07',
].join('\n');

export const SAMPLE_EVENT_LOG_CSV = [
  'CaseID,Activity,Timestamp,Operator',
  'ORD-101,Order Received,2026-05-10T09:00:00Z,System',
  'ORD-101,Label Printed,2026-05-10T09:06:00Z,Aarav',
  'ORD-101,Picked & Packed,2026-05-10T09:20:00Z,Meera',
  'ORD-101,Barcode Verified,2026-05-10T09:24:00Z,Aarav',
  'ORD-101,Courier Handoff,2026-05-10T09:45:00Z,Rohan',
  'ORD-102,Order Received,2026-05-10T09:05:00Z,System',
  'ORD-102,Label Printed,2026-05-10T09:12:00Z,Aarav',
  'ORD-102,Picked & Packed,2026-05-10T09:32:00Z,Meera',
  'ORD-102,Label Printed,2026-05-10T09:38:00Z,Aarav',
  'ORD-102,Barcode Verified,2026-05-10T09:44:00Z,Aarav',
  'ORD-102,Courier Handoff,2026-05-10T10:15:00Z,Rohan',
  'ORD-103,Order Received,2026-05-10T09:15:00Z,System',
  'ORD-103,Label Printed,2026-05-10T09:22:00Z,Priya',
  'ORD-103,Picked & Packed,2026-05-10T09:50:00Z,Meera',
  'ORD-103,Barcode Verified,2026-05-10T09:56:00Z,Priya',
  'ORD-103,Courier Handoff,2026-05-10T10:30:00Z,Rohan',
].join('\n');

export const WORKFLOW_TEMPLATES = [
  {
    id: 'dispatch-labels-full',
    name: 'Dispatch Orders → Clean → IF/ELSE Priority → Quality Gate → PDF Labels',
    description: 'End-to-end e-commerce fulfillment pipeline: clean duplicates, tag high-value orders via IF/ELSE rule, verify quality gate, and output multi-up PDF labels.',
    nodes: [
      { id: 'n1', type: 'clean', enabled: true, config: { trim: true, dedupe: true, removeEmpty: true } },
      { id: 'n2', type: 'rule_if_else', enabled: true, config: { column: 'Amount', operator: '>=', value: '1000', targetColumn: 'DispatchTier', thenValue: 'PRIORITY', elseValue: 'STANDARD', filterMode: 'tag' } },
      { id: 'n3', type: 'transform', enabled: true, config: { uppercaseColumn: 'SKU', prefixColumn: '', prefixValue: '' } },
      { id: 'n4', type: 'quality_gate', enabled: true, config: { minRows: 1, maxMissingPct: 10, requireUniqueColumn: 'OrderID' } },
      { id: 'n5', type: 'pdf_labels', enabled: true, config: { pageSize: 'A4', cols: 2, rows: 5, showCropMarks: true } },
    ],
  },
  {
    id: 'high-value-filter',
    name: 'High-Value Courier Filter (Amount >= 1000 → PDF Sheet)',
    description: 'Filters out small orders using IF/ELSE routing and outputs thermal/A4 labels only for qualifying priority shipments.',
    nodes: [
      { id: 'n1', type: 'clean', enabled: true, config: { trim: true, dedupe: true, removeEmpty: true } },
      { id: 'n2', type: 'rule_if_else', enabled: true, config: { column: 'Amount', operator: '>=', value: '1000', targetColumn: 'DispatchTier', thenValue: 'PRIORITY', elseValue: 'SKIP', filterMode: 'keep_then' } },
      { id: 'n3', type: 'quality_gate', enabled: true, config: { minRows: 1, maxMissingPct: 5, requireUniqueColumn: '' } },
      { id: 'n4', type: 'pdf_labels', enabled: true, config: { pageSize: 'A4', cols: 2, rows: 4, showCropMarks: true } },
    ],
  },
];

function evalRuleCondition(cellVal, operator, expectedRaw) {
  const numCell = Number(String(cellVal ?? '').replace(/,/g, '').trim());
  const numExp = Number(String(expectedRaw ?? '').replace(/,/g, '').trim());
  const numericOk = !Number.isNaN(numCell) && !Number.isNaN(numExp) && String(expectedRaw).trim() !== '';
  const strCell = String(cellVal ?? '').trim().toLowerCase();
  const strExp = String(expectedRaw ?? '').trim().toLowerCase();

  switch (operator) {
    case '==': return numericOk ? numCell === numExp : strCell === strExp;
    case '!=': return numericOk ? numCell !== numExp : strCell !== strExp;
    case '>': return numericOk ? numCell > numExp : strCell > strExp;
    case '>=': return numericOk ? numCell >= numExp : strCell >= strExp;
    case '<': return numericOk ? numCell < numExp : strCell < strExp;
    case '<=': return numericOk ? numCell <= numExp : strCell <= strExp;
    case 'contains': return strCell.includes(strExp);
    case 'not_empty': return strCell.length > 0;
    default: return false;
  }
}

/**
 * Execute a visual automation pipeline end-to-end with AbortSignal cancellation.
 */
export async function executeVisualWorkflow({
  csvText,
  nodes = [],
  pdfLib = null,
  signal = null,
  onLog = null,
} = {}) {
  const { parseCsvTsvText, cleanDataset } = await import('./data-studio-engine.js');
  const { computePrintGridLayout, generatePrintSheetPdfBytes } = await import('./creative-studio-engine.js');

  const trace = [];
  const log = (nodeId, status, message) => {
    if (signal?.aborted) throw new Error('Workflow cancelled by user.');
    const entry = { nodeId, status, message, at: new Date().toISOString() };
    trace.push(entry);
    if (typeof onLog === 'function') onLog(entry);
  };

  const parsed = parseCsvTsvText(String(csvText || ''));
  if (!parsed.headers.length || !parsed.rows.length) {
    throw new Error('Input CSV must contain a header row and at least one data row.');
  }
  let headers = [...parsed.headers];
  let rows = parsed.rows.map((r) => [...r]);
  let pdfBytes = null;
  let qualityReport = null;
  let ruleStats = { matched: 0, unmatched: 0 };

  log('source', 'ok', `Loaded ${rows.length} rows × ${headers.length} columns.`);

  for (const node of nodes) {
    if (!node || node.enabled === false) continue;
    if (signal?.aborted) throw new Error('Workflow cancelled by user.');
    const cfg = node.config || {};

    if (node.type === 'clean') {
      const res = cleanDataset(headers, rows, {
        trimWhitespace: cfg.trim !== false,
        removeEmptyRows: cfg.removeEmpty !== false,
        dedupeBy: cfg.dedupe !== false ? 'all' : 'none',
      });
      headers = res.headers;
      rows = res.rows;
      log(node.id, 'ok', `Cleaned dataset: -${res.stats.removedDuplicates} dupes, -${res.stats.removedEmpty} blank rows, ${res.stats.trimmedCells} trimmed.`);
    } else if (node.type === 'rule_if_else') {
      const colIdx = headers.findIndex((h) => h.toLowerCase() === String(cfg.column || '').toLowerCase());
      if (colIdx < 0) {
        log(node.id, 'warn', `Rule column "${cfg.column}" not found — skipped routing.`);
        continue;
      }
      const targetCol = String(cfg.targetColumn || 'RuleOutput').trim();
      let targetIdx = headers.indexOf(targetCol);
      if (targetIdx < 0) {
        headers.push(targetCol);
        targetIdx = headers.length - 1;
        rows = rows.map((r) => [...r, '']);
      }
      let matched = 0;
      let unmatched = 0;
      const nextRows = [];
      for (const r of rows) {
        const hit = evalRuleCondition(r[colIdx], cfg.operator || '>=', cfg.value);
        if (hit) matched++;
        else unmatched++;
        const copy = [...r];
        copy[targetIdx] = hit ? String(cfg.thenValue ?? 'TRUE') : String(cfg.elseValue ?? 'FALSE');
        if (cfg.filterMode === 'keep_then' && !hit) continue;
        if (cfg.filterMode === 'keep_else' && hit) continue;
        nextRows.push(copy);
      }
      rows = nextRows;
      ruleStats = { matched, unmatched };
      log(node.id, 'ok', `IF/ELSE (${cfg.column} ${cfg.operator} ${cfg.value}): ${matched} THEN, ${unmatched} ELSE → ${rows.length} rows active.`);
    } else if (node.type === 'transform') {
      const upCol = String(cfg.uppercaseColumn || '').trim();
      if (upCol) {
        const idx = headers.findIndex((h) => h.toLowerCase() === upCol.toLowerCase());
        if (idx >= 0) {
          rows = rows.map((r) => {
            const c = [...r];
            c[idx] = String(c[idx] ?? '').toUpperCase();
            return c;
          });
        }
      }
      const prefCol = String(cfg.prefixColumn || '').trim();
      const prefVal = String(cfg.prefixValue || '');
      if (prefCol && prefVal) {
        const idx = headers.findIndex((h) => h.toLowerCase() === prefCol.toLowerCase());
        if (idx >= 0) {
          rows = rows.map((r) => {
            const c = [...r];
            const s = String(c[idx] ?? '');
            c[idx] = s.startsWith(prefVal) ? s : `${prefVal}${s}`;
            return c;
          });
        }
      }
      log(node.id, 'ok', `Applied data transformations across ${rows.length} row(s).`);
    } else if (node.type === 'quality_gate') {
      const totalCells = Math.max(1, rows.length * headers.length);
      let missingCells = 0;
      for (const r of rows) {
        for (let ci = 0; ci < headers.length; ci++) {
          if (r[ci] === null || r[ci] === undefined || String(r[ci]).trim() === '') missingCells++;
        }
      }
      const missingPct = Math.round((missingCells / totalCells) * 1000) / 10;
      const failures = [];
      const minRows = Number(cfg.minRows ?? 1);
      const maxMissingPct = Number(cfg.maxMissingPct ?? 10);
      if (rows.length < minRows) failures.push(`Row count ${rows.length} < minimum ${minRows}`);
      if (missingPct > maxMissingPct) failures.push(`Missing cells ${missingPct}% > max ${maxMissingPct}%`);
      if (cfg.requireUniqueColumn) {
        const uIdx = headers.findIndex((h) => h.toLowerCase() === String(cfg.requireUniqueColumn).toLowerCase());
        if (uIdx >= 0) {
          const vals = rows.map((r) => String(r[uIdx] ?? '').trim());
          const uniqueCount = new Set(vals).size;
          if (uniqueCount < vals.length) {
            failures.push(`Column "${cfg.requireUniqueColumn}" has ${vals.length - uniqueCount} duplicate value(s)`);
          }
        }
      }
      qualityReport = {
        passed: failures.length === 0,
        rowCount: rows.length,
        missingPct,
        failures,
      };
      if (!qualityReport.passed) {
        log(node.id, 'error', `Quality Gate FAILED: ${failures.join('; ')}`);
        throw new Error(`Quality Gate blocked export: ${failures.join('; ')}`);
      }
      log(node.id, 'ok', `Quality Gate PASSED (${rows.length} rows, ${missingPct}% missing).`);
    } else if (node.type === 'pdf_labels') {
      if (!pdfLib) {
        log(node.id, 'warn', 'PDF library not passed — skipped PDF generation.');
        continue;
      }
      const pageSize = cfg.pageSize === 'Letter' ? 'Letter' : 'A4';
      const cols = Math.max(1, Number(cfg.cols) || 2);
      const rowsPerPage = Math.max(1, Number(cfg.rows) || 5);
      const pageDims = pageSize === 'Letter' ? { w: 215.9, h: 279.4 } : { w: 210, h: 297 };
      const marginMm = 10;
      const gapMm = 4;
      const labelWidthMm = Math.floor(((pageDims.w - marginMm * 2 - gapMm * (cols - 1)) / cols) * 10) / 10;
      const labelHeightMm = Math.floor(((pageDims.h - marginMm * 2 - gapMm * (rowsPerPage - 1)) / rowsPerPage) * 10) / 10;
      const layout = computePrintGridLayout({ pageSize, labelWidthMm, labelHeightMm, marginMm, gapXMm: gapMm, gapYMm: gapMm });

      const records = rows.map((r, idx) => ({
        code: String(r[0] || `ID-${idx + 1}`),
        title: String(r[2] || r[1] || `Item ${idx + 1}`),
        subtitle: `${r[3] || ''} ${r[headers.length - 1] ? '· ' + r[headers.length - 1] : ''}`.trim(),
      }));
      pdfBytes = await generatePrintSheetPdfBytes(pdfLib, {
        layout,
        records,
        showBorder: true,
        showCropMarks: cfg.showCropMarks !== false,
      });
      log(node.id, 'ok', `Generated vector multi-up PDF label sheet (${records.length} labels, ${(pdfBytes.length / 1024).toFixed(1)} KB).`);
    }
  }

  return { headers, rows, pdfBytes, qualityReport, ruleStats, trace };
}

/**
 * Deterministic Digital Twin & What-If Operations Simulator.
 * Models a 4-stage warehouse fulfillment pipeline:
 *  Label Print -> Pick & Pack -> Barcode Verification -> Courier Handoff
 */
export function runDigitalTwinSimulation({
  dailyOrders = 600,
  shiftHours = 8,
  printers = 2,
  packStations = 5,
  scanGates = 2,
  avgPackSec = 42,
  avgScanSec = 14,
  errorRatePct = 3.5,
} = {}) {
  const orders = Math.max(1, Number(dailyOrders) || 1);
  const hours = Math.max(1, Number(shiftHours) || 1);
  const reworkMultiplier = 1 + Math.max(0, Number(errorRatePct) || 0) / 100;

  const stages = [
    {
      name: 'Label Printing',
      units: Math.max(1, Number(printers) || 1),
      secPerOrder: 6,
    },
    {
      name: 'Pick & Pack',
      units: Math.max(1, Number(packStations) || 1),
      secPerOrder: Math.max(5, Number(avgPackSec) || 42),
    },
    {
      name: 'Barcode Verification',
      units: Math.max(1, Number(scanGates) || 1),
      secPerOrder: Math.max(3, Number(avgScanSec) || 14),
    },
    {
      name: 'Courier Handoff Staging',
      units: Math.max(1, Math.ceil((Number(scanGates) || 1) * 1.5)),
      secPerOrder: 10,
    },
  ].map((s) => {
    const rawCapPerHour = (s.units * 3600) / (s.secPerOrder * reworkMultiplier);
    const effectiveCapPerHour = Math.round(rawCapPerHour * 10) / 10;
    const requiredPerHour = orders / hours;
    const utilizationPct = Math.round((requiredPerHour / Math.max(0.1, effectiveCapPerHour)) * 1000) / 10;
    return {
      ...s,
      effectiveCapPerHour,
      utilizationPct,
    };
  });

  const bottleneck = stages.reduce((worst, s) => (s.utilizationPct > worst.utilizationPct ? s : worst), stages[0]);
  const systemThroughputPerHour = Math.min(...stages.map((s) => s.effectiveCapPerHour));
  const hoursNeeded = Math.round((orders / Math.max(0.1, systemThroughputPerHour)) * 100) / 100;
  const completedInShift = Math.min(orders, Math.floor(systemThroughputPerHour * hours));
  const backlogAtCutoff = Math.max(0, orders - completedInShift);
  const slaOnTimePct = Math.round((completedInShift / orders) * 1000) / 10;
  const reworkOrders = Math.round(orders * (Math.max(0, Number(errorRatePct) || 0) / 100));

  return {
    dailyOrders: orders,
    shiftHours: hours,
    systemThroughputPerHour: Math.round(systemThroughputPerHour * 10) / 10,
    hoursNeeded,
    completedInShift,
    backlogAtCutoff,
    slaOnTimePct,
    reworkOrders,
    bottleneckStage: bottleneck.name,
    bottleneckUtilizationPct: bottleneck.utilizationPct,
    stages,
  };
}

/**
 * Process Mining Engine: Discovers directly-follows transitions, average step durations,
 * rework loops, and bottleneck transitions from an event log CSV (CaseID, Activity, Timestamp, Operator).
 */
export function analyzeProcessMiningLog(csvText) {
  const lines = String(csvText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) throw new Error('Event log needs a header row and at least 1 event.');
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const caseIdx = headers.findIndex((h) => h.includes('case') || h.includes('order') || h === 'id');
  const actIdx = headers.findIndex((h) => h.includes('activity') || h.includes('step') || h.includes('stage'));
  const tsIdx = headers.findIndex((h) => h.includes('time') || h.includes('date'));
  if (caseIdx < 0 || actIdx < 0) {
    throw new Error('Event log CSV must include CaseID and Activity columns.');
  }

  const cases = new Map();
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(',').map((p) => p.trim());
    const cid = parts[caseIdx];
    const act = parts[actIdx];
    const ts = tsIdx >= 0 && parts[tsIdx] ? Date.parse(parts[tsIdx]) : i * 60000;
    if (!cid || !act) continue;
    if (!cases.has(cid)) cases.set(cid, []);
    cases.get(cid).push({ activity: act, ts: Number.isFinite(ts) ? ts : i * 60000 });
  }

  const activityCounts = new Map();
  const transitions = new Map();
  let reworkLoops = 0;
  const caseDurationsMin = [];

  for (const events of cases.values()) {
    events.sort((a, b) => a.ts - b.ts);
    const seen = new Set();
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      activityCounts.set(ev.activity, (activityCounts.get(ev.activity) || 0) + 1);
      if (seen.has(ev.activity)) reworkLoops++;
      seen.add(ev.activity);
      if (i > 0) {
        const prev = events[i - 1];
        const edgeKey = `${prev.activity} → ${ev.activity}`;
        const durMin = Math.max(0, (ev.ts - prev.ts) / 60000);
        if (!transitions.has(edgeKey)) {
          transitions.set(edgeKey, { from: prev.activity, to: ev.activity, count: 0, totalMin: 0 });
        }
        const t = transitions.get(edgeKey);
        t.count++;
        t.totalMin += durMin;
      }
    }
    if (events.length >= 2) {
      caseDurationsMin.push(Math.max(0, (events[events.length - 1].ts - events[0].ts) / 60000));
    }
  }

  const transitionList = Array.from(transitions.values())
    .map((t) => ({
      ...t,
      avgMinutes: Math.round((t.totalMin / Math.max(1, t.count)) * 10) / 10,
    }))
    .sort((a, b) => b.avgMinutes - a.avgMinutes);

  const avgCycleTimeMin = caseDurationsMin.length
    ? Math.round((caseDurationsMin.reduce((a, b) => a + b, 0) / caseDurationsMin.length) * 10) / 10
    : 0;

  return {
    caseCount: cases.size,
    eventCount: lines.length - 1,
    reworkLoops,
    avgCycleTimeMin,
    bottleneckTransition: transitionList[0] || null,
    activities: Array.from(activityCounts.entries()).map(([name, count]) => ({ name, count })),
    transitions: transitionList,
  };
}
