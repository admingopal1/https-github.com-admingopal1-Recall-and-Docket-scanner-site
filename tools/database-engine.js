/**
 * Ops Workspace — Local Relational Database, SQL Query Engine & Data Fusion Engine
 * 100% browser-local relational engine backed by IndexedDB + pure JavaScript SQL executor.
 * Supports:
 *  - SELECT (columns, *, COUNT(*), SUM, AVG, MIN, MAX), FROM, INNER/LEFT JOIN, WHERE, GROUP BY, ORDER BY, LIMIT
 *  - INSERT INTO, DELETE FROM ... WHERE, CREATE TABLE, DROP TABLE
 *  - Data Fusion (Inner Join, Left Join, Full Outer Join, Vertical Union with Visual Column Mapping)
 *  - Statistical Analysis (Mean, Median, Std Dev, Min, Max, Null %, Uniqueness) & Data Quality Report
 *  - IndexedDB persistence (ops_workspace_sql_db_v1)
 */

const DB_NAME = 'ops_workspace_sql_db_v1';
const STORE_NAME = 'tables';

export function getSampleDatabaseTables() {
  return {
    orders: {
      name: 'orders',
      columns: ['order_id', 'sku', 'courier', 'qty', 'amount', 'status', 'order_date'],
      rows: [
        ['ORD-1001', 'SKU-A01', 'Delhivery', 3, 1497, 'Delivered', '2026-05-01'],
        ['ORD-1002', 'SKU-B02', 'BlueDart', 1, 899, 'Delivered', '2026-05-01'],
        ['ORD-1003', 'SKU-A01', 'Ekart', 5, 2495, 'Shipped', '2026-05-02'],
        ['ORD-1004', 'SKU-C03', 'Delhivery', 2, 1240, 'RTO', '2026-05-02'],
        ['ORD-1005', 'SKU-B02', 'XpressBees', 4, 3596, 'Delivered', '2026-05-03'],
        ['ORD-1006', 'SKU-D04', 'BlueDart', 2, 2200, 'Pending', '2026-05-03'],
        ['ORD-1007', 'SKU-A01', 'Delhivery', 1, 499, 'Delivered', '2026-05-04'],
        ['ORD-1008', 'SKU-C03', 'Ekart', 6, 3720, 'Delivered', '2026-05-04'],
      ],
    },
    inventory_skus: {
      name: 'inventory_skus',
      columns: ['sku', 'product_name', 'category', 'unit_cost', 'stock_on_hand', 'bin'],
      rows: [
        ['SKU-A01', 'Thermal Label Roll 4x6', 'Packaging', 280, 140, 'A-01'],
        ['SKU-B02', 'Barcode Scanner USB', 'Hardware', 520, 32, 'B-04'],
        ['SKU-C03', 'Tamper Seal Tape 48mm', 'Packaging', 340, 88, 'A-09'],
        ['SKU-D04', 'Corrugated Box Pack 50', 'Boxes', 760, 18, 'C-02'],
        ['SKU-E05', 'Thermal Printhead Cleaner', 'Maintenance', 190, 55, 'D-01'],
      ],
    },
  };
}

function toNumberIfNumeric(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val === null || val === undefined || val === '') return NaN;
  const n = Number(String(val).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : NaN;
}

function parseSqlLiteral(raw) {
  const s = String(raw || '').trim();
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
    return s.slice(1, -1);
  }
  if (/^null$/i.test(s)) return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function resolveField(rowObj, colExpr) {
  const clean = String(colExpr || '').trim();
  if (clean in rowObj) return rowObj[clean];
  const lower = clean.toLowerCase();
  for (const k of Object.keys(rowObj)) {
    if (k.toLowerCase() === lower) return rowObj[k];
  }
  if (clean.includes('.')) {
    const short = clean.split('.').pop();
    if (short in rowObj) return rowObj[short];
    for (const k of Object.keys(rowObj)) {
      if (k.toLowerCase() === short.toLowerCase()) return rowObj[k];
    }
  }
  return undefined;
}

function evalSimpleCondition(rowObj, expr) {
  const s = String(expr || '').trim();
  if (!s) return true;
  const m = s.match(/^([a-zA-Z0-9_.*]+)\s*(=|!=|<>|>=|<=|>|<|LIKE|CONTAINS)\s*(.+)$/i);
  if (!m) throw new Error(`Unsupported WHERE clause expression: "${s}"`);
  const [, lhs, opRaw, rhsRaw] = m;
  const op = opRaw.toUpperCase();
  const leftVal = resolveField(rowObj, lhs);
  const rightVal = parseSqlLiteral(rhsRaw);

  if (op === 'LIKE' || op === 'CONTAINS') {
    const pattern = String(rightVal ?? '');
    if (op === 'CONTAINS') {
      return String(leftVal ?? '').toLowerCase().includes(pattern.toLowerCase());
    }
    const regexStr = '^' + pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$';
    return new RegExp(regexStr, 'i').test(String(leftVal ?? ''));
  }

  const ln = toNumberIfNumeric(leftVal);
  const rn = toNumberIfNumeric(rightVal);
  const bothNum = !Number.isNaN(ln) && !Number.isNaN(rn) && typeof rightVal === 'number';
  const a = bothNum ? ln : String(leftVal ?? '').toLowerCase();
  const b = bothNum ? rn : String(rightVal ?? '').toLowerCase();

  switch (op) {
    case '=': return a === b;
    case '!=':
    case '<>': return a !== b;
    case '>': return bothNum ? ln > rn : a > b;
    case '>=': return bothNum ? ln >= rn : a >= b;
    case '<': return bothNum ? ln < rn : a < b;
    case '<=': return bothNum ? ln <= rn : a <= b;
    default: return false;
  }
}

function evalWhereClause(rowObj, whereClause) {
  if (!whereClause || !whereClause.trim()) return true;
  const orParts = whereClause.split(/\s+OR\s+/i);
  return orParts.some((orPart) => {
    const andParts = orPart.split(/\s+AND\s+/i);
    return andParts.every((cond) => evalSimpleCondition(rowObj, cond));
  });
}

function getTableIgnoreCase(tables, name) {
  const clean = String(name || '').replace(/[`"']/g, '').trim();
  if (tables[clean]) return tables[clean];
  const lower = clean.toLowerCase();
  for (const k of Object.keys(tables)) {
    if (k.toLowerCase() === lower) return tables[k];
  }
  return null;
}

/**
 * Pure-JS safe SQL executor (zero eval/Function).
 * Operates on an in-memory tables dictionary `{ tableName: { name, columns, rows } }`.
 */
export function executeSqlQuery(tables, rawSql) {
  const sql = String(rawSql || '').trim().replace(/;+\s*$/, '');
  if (!sql) throw new Error('Enter a SQL query to run.');

  // CREATE TABLE name (col1, col2, ...)
  const createMatch = sql.match(/^CREATE\s+TABLE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]+)\)$/i);
  if (createMatch) {
    const [, tblName, colDefs] = createMatch;
    const cols = colDefs.split(',').map((c) => c.trim().split(/\s+/)[0]).filter(Boolean);
    if (!cols.length) throw new Error('CREATE TABLE requires at least one column.');
    tables[tblName] = { name: tblName, columns: cols, rows: [] };
    return { type: 'DDL', message: `Created table "${tblName}" (${cols.length} columns).`, columns: ['Result'], rows: [[`Created ${tblName}`]], affectedRows: 0 };
  }

  // DROP TABLE name
  const dropMatch = sql.match(/^DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)$/i);
  if (dropMatch) {
    const tbl = getTableIgnoreCase(tables, dropMatch[1]);
    if (tbl) delete tables[tbl.name];
    return { type: 'DDL', message: tbl ? `Dropped table "${tbl.name}".` : `Table "${dropMatch[1]}" did not exist.`, columns: ['Result'], rows: [[`Dropped ${dropMatch[1]}`]], affectedRows: 0 };
  }

  // INSERT INTO name (cols) VALUES (...)
  const insertMatch = sql.match(/^INSERT\s+INTO\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:\(([^)]+)\))?\s*VALUES\s*\(([\s\S]+)\)$/i);
  if (insertMatch) {
    const [, tblName, colList, valList] = insertMatch;
    const tbl = getTableIgnoreCase(tables, tblName);
    if (!tbl) throw new Error(`Table "${tblName}" not found.`);
    const vals = [];
    let cur = '';
    let inQuote = null;
    for (let i = 0; i < valList.length; i++) {
      const ch = valList[i];
      if ((ch === "'" || ch === '"') && !inQuote) { inQuote = ch; cur += ch; }
      else if (ch === inQuote) { inQuote = null; cur += ch; }
      else if (ch === ',' && !inQuote) { vals.push(parseSqlLiteral(cur)); cur = ''; }
      else { cur += ch; }
    }
    if (cur.trim() || valList.endsWith(',')) vals.push(parseSqlLiteral(cur));

    const newRow = tbl.columns.map(() => '');
    if (colList) {
      const cols = colList.split(',').map((c) => c.trim());
      cols.forEach((c, idx) => {
        const ci = tbl.columns.findIndex((tc) => tc.toLowerCase() === c.toLowerCase());
        if (ci >= 0) newRow[ci] = vals[idx] ?? '';
      });
    } else {
      tbl.columns.forEach((_, idx) => { newRow[idx] = vals[idx] ?? ''; });
    }
    tbl.rows.push(newRow);
    return { type: 'DML', message: `Inserted 1 row into "${tbl.name}".`, columns: tbl.columns, rows: [newRow], affectedRows: 1 };
  }

  // DELETE FROM name [WHERE ...]
  const delMatch = sql.match(/^DELETE\s+FROM\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+WHERE\s+([\s\S]+))?$/i);
  if (delMatch) {
    const [, tblName, whereClause] = delMatch;
    const tbl = getTableIgnoreCase(tables, tblName);
    if (!tbl) throw new Error(`Table "${tblName}" not found.`);
    const before = tbl.rows.length;
    tbl.rows = tbl.rows.filter((r) => {
      const obj = {};
      tbl.columns.forEach((c, i) => { obj[c] = r[i]; obj[`${tbl.name}.${c}`] = r[i]; });
      return !evalWhereClause(obj, whereClause);
    });
    const removed = before - tbl.rows.length;
    return { type: 'DML', message: `Deleted ${removed} row(s) from "${tbl.name}".`, columns: ['Deleted Rows'], rows: [[removed]], affectedRows: removed };
  }

  // SELECT ... FROM ... [INNER|LEFT JOIN ... ON ...] [WHERE ...] [GROUP BY ...] [ORDER BY ...] [LIMIT ...]
  const selectMatch = sql.match(
    /^SELECT\s+([\s\S]+?)\s+FROM\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*))?(?:\s+(INNER|LEFT)\s+JOIN\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*))?\s+ON\s+([a-zA-Z0-9_.]+)\s*=\s*([a-zA-Z0-9_.]+))?(?:\s+WHERE\s+([\s\S]+?))?(?:\s+GROUP\s+BY\s+([a-zA-Z0-9_.,\s]+?))?(?:\s+ORDER\s+BY\s+([a-zA-Z0-9_.*()\s]+?)(?:\s+(ASC|DESC))?)?(?:\s+LIMIT\s+(\d+))?$/i
  );
  if (!selectMatch) {
    throw new Error('SQL syntax not recognized. Supported: SELECT ... FROM ... [JOIN] [WHERE] [GROUP BY] [ORDER BY] [LIMIT], INSERT INTO, DELETE FROM, CREATE TABLE, DROP TABLE.');
  }

  const [
    ,
    selectClause,
    fromTableName,
    fromAliasRaw,
    joinTypeRaw,
    joinTableName,
    joinAliasRaw,
    joinLeftCol,
    joinRightCol,
    whereClause,
    groupByClause,
    orderByCol,
    orderDirRaw,
    limitRaw,
  ] = selectMatch;

  const baseTbl = getTableIgnoreCase(tables, fromTableName);
  if (!baseTbl) throw new Error(`Table "${fromTableName}" not found.`);
  const fromAlias = fromAliasRaw && !/^(WHERE|JOIN|INNER|LEFT|GROUP|ORDER|LIMIT)$/i.test(fromAliasRaw) ? fromAliasRaw : baseTbl.name;

  let records = baseTbl.rows.map((r) => {
    const obj = {};
    baseTbl.columns.forEach((c, i) => {
      obj[c] = r[i];
      obj[`${baseTbl.name}.${c}`] = r[i];
      obj[`${fromAlias}.${c}`] = r[i];
    });
    return obj;
  });

  let availableColumns = [...baseTbl.columns];

  if (joinTableName) {
    const joinTbl = getTableIgnoreCase(tables, joinTableName);
    if (!joinTbl) throw new Error(`Joined table "${joinTableName}" not found.`);
    const joinAlias = joinAliasRaw || joinTbl.name;
    const joinType = (joinTypeRaw || 'INNER').toUpperCase();
    const rightObjects = joinTbl.rows.map((r) => {
      const obj = {};
      joinTbl.columns.forEach((c, i) => {
        obj[c] = r[i];
        obj[`${joinTbl.name}.${c}`] = r[i];
        obj[`${joinAlias}.${c}`] = r[i];
      });
      return obj;
    });

    const joined = [];
    for (const leftObj of records) {
      const lv = String(resolveField(leftObj, joinLeftCol) ?? '');
      const matches = rightObjects.filter((ro) => String(resolveField(ro, joinRightCol) ?? '') === lv);
      if (matches.length) {
        for (const m of matches) {
          joined.push({ ...m, ...leftObj, ...Object.fromEntries(joinTbl.columns.map((c) => [`${joinAlias}.${c}`, m[c]])) });
        }
      } else if (joinType === 'LEFT') {
        const emptyRight = {};
        joinTbl.columns.forEach((c) => {
          if (!(c in leftObj)) emptyRight[c] = '';
          emptyRight[`${joinTbl.name}.${c}`] = '';
          emptyRight[`${joinAlias}.${c}`] = '';
        });
        joined.push({ ...leftObj, ...emptyRight });
      }
    }
    records = joined;
    for (const c of joinTbl.columns) {
      if (!availableColumns.includes(c)) availableColumns.push(c);
    }
  }

  // WHERE
  if (whereClause) {
    records = records.filter((obj) => evalWhereClause(obj, whereClause));
  }

  // Parse SELECT expressions
  const rawFields = selectClause.split(',').map((f) => f.trim()).filter(Boolean);
  const parsedFields = [];
  for (const field of rawFields) {
    if (field === '*') {
      availableColumns.forEach((c) => parsedFields.push({ expr: c, alias: c, agg: null, arg: c }));
    } else {
      const aliasMatch = field.match(/^([\s\S]+?)\s+AS\s+([a-zA-Z_][a-zA-Z0-9_]*)$/i);
      const expr = aliasMatch ? aliasMatch[1].trim() : field;
      const alias = aliasMatch ? aliasMatch[2].trim() : expr;
      const aggMatch = expr.match(/^(COUNT|SUM|AVG|MIN|MAX)\s*\(\s*([^)]+)\s*\)$/i);
      if (aggMatch) {
        parsedFields.push({ expr, alias, agg: aggMatch[1].toUpperCase(), arg: aggMatch[2].trim() });
      } else {
        parsedFields.push({ expr, alias, agg: null, arg: expr });
      }
    }
  }

  const hasAgg = parsedFields.some((f) => f.agg !== null);
  let outObjects = [];

  if (groupByClause || hasAgg) {
    const groupCols = groupByClause ? groupByClause.split(',').map((c) => c.trim()).filter(Boolean) : [];
    const groups = new Map();
    for (const rec of records) {
      const key = groupCols.length ? groupCols.map((gc) => String(resolveField(rec, gc) ?? '')).join('|||') : '__ALL__';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(rec);
    }
    if (!groups.size && !groupCols.length) groups.set('__ALL__', []);

    for (const groupRecs of groups.values()) {
      const rowObj = {};
      for (const f of parsedFields) {
        if (!f.agg) {
          rowObj[f.alias] = groupRecs.length ? resolveField(groupRecs[0], f.arg) : '';
        } else if (f.agg === 'COUNT') {
          rowObj[f.alias] = f.arg === '*'
            ? groupRecs.length
            : groupRecs.filter((r) => {
                const v = resolveField(r, f.arg);
                return v !== undefined && v !== null && String(v) !== '';
              }).length;
        } else {
          const nums = groupRecs.map((r) => toNumberIfNumeric(resolveField(r, f.arg))).filter((n) => !Number.isNaN(n));
          if (!nums.length) rowObj[f.alias] = 0;
          else if (f.agg === 'SUM') rowObj[f.alias] = Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
          else if (f.agg === 'AVG') rowObj[f.alias] = Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
          else if (f.agg === 'MIN') rowObj[f.alias] = Math.min(...nums);
          else if (f.agg === 'MAX') rowObj[f.alias] = Math.max(...nums);
        }
      }
      outObjects.push(rowObj);
    }
  } else {
    outObjects = records.map((rec) => {
      const rowObj = {};
      for (const f of parsedFields) {
        rowObj[f.alias] = resolveField(rec, f.arg) ?? '';
      }
      return rowObj;
    });
  }

  // ORDER BY
  if (orderByCol) {
    const dir = (orderDirRaw || 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
    const colKey = orderByCol.trim();
    outObjects.sort((a, b) => {
      const av = resolveField(a, colKey);
      const bv = resolveField(b, colKey);
      const an = toNumberIfNumeric(av);
      const bn = toNumberIfNumeric(bv);
      if (!Number.isNaN(an) && !Number.isNaN(bn)) return (an - bn) * dir;
      return String(av ?? '').localeCompare(String(bv ?? '')) * dir;
    });
  }

  // LIMIT
  if (limitRaw) {
    outObjects = outObjects.slice(0, Math.max(0, Number(limitRaw)));
  }

  const columns = parsedFields.map((f) => f.alias);
  const rows = outObjects.map((o) => columns.map((c) => o[c] ?? ''));
  return {
    type: 'SELECT',
    message: `Returned ${rows.length} row(s) × ${columns.length} column(s).`,
    columns,
    rows,
    affectedRows: rows.length,
  };
}

/**
 * Data Fusion Engine: Merge two datasets via INNER, LEFT, FULL JOIN on a key column,
 * or UNION (append) with custom column mapping.
 */
export function fuseDatasets(leftTable, rightTable, {
  mode = 'left', // 'inner' | 'left' | 'full' | 'union'
  leftKey = '',
  rightKey = '',
  columnMapping = null, // { rightCol: targetCol } for union
} = {}) {
  const lCols = leftTable.columns || [];
  const rCols = rightTable.columns || [];
  const lRows = leftTable.rows || [];
  const rRows = rightTable.rows || [];

  if (mode === 'union') {
    const map = columnMapping || {};
    const outCols = [...lCols];
    for (const rc of rCols) {
      const mapped = map[rc] || rc;
      if (!outCols.includes(mapped)) outCols.push(mapped);
    }
    const outRows = [];
    for (const lr of lRows) {
      outRows.push(outCols.map((c) => {
        const idx = lCols.indexOf(c);
        return idx >= 0 ? lr[idx] : '';
      }));
    }
    for (const rr of rRows) {
      const rObj = {};
      rCols.forEach((rc, i) => { rObj[map[rc] || rc] = rr[i]; });
      outRows.push(outCols.map((c) => (c in rObj ? rObj[c] : '')));
    }
    return { columns: outCols, rows: outRows, matchedCount: 0, totalRows: outRows.length };
  }

  const lkIdx = lCols.indexOf(leftKey);
  const rkIdx = rCols.indexOf(rightKey);
  if (lkIdx < 0 || rkIdx < 0) {
    throw new Error('Select valid join key columns from both tables.');
  }

  const rNonKeyCols = rCols.filter((_, i) => i !== rkIdx);
  const rOutNames = rNonKeyCols.map((c) => (lCols.includes(c) ? `${rightTable.name || 'right'}_${c}` : c));
  const outCols = [...lCols, ...rOutNames];

  const rightIndex = new Map();
  rRows.forEach((rr, idx) => {
    const k = String(rr[rkIdx] ?? '').trim().toLowerCase();
    if (!rightIndex.has(k)) rightIndex.set(k, []);
    rightIndex.get(k).push({ row: rr, idx });
  });

  const matchedRightIndices = new Set();
  const outRows = [];
  let matchedCount = 0;

  for (const lr of lRows) {
    const k = String(lr[lkIdx] ?? '').trim().toLowerCase();
    const hits = rightIndex.get(k) || [];
    if (hits.length) {
      matchedCount++;
      for (const h of hits) {
        matchedRightIndices.add(h.idx);
        const rightVals = rCols.filter((_, i) => i !== rkIdx).map((c) => h.row[rCols.indexOf(c)]);
        outRows.push([...lr, ...rightVals]);
      }
    } else if (mode === 'left' || mode === 'full') {
      outRows.push([...lr, ...rOutNames.map(() => '')]);
    }
  }

  if (mode === 'full') {
    rRows.forEach((rr, idx) => {
      if (!matchedRightIndices.has(idx)) {
        const leftBlank = lCols.map((_, ci) => (ci === lkIdx ? rr[rkIdx] : ''));
        const rightVals = rCols.filter((_, i) => i !== rkIdx).map((c) => rr[rCols.indexOf(c)]);
        outRows.push([...leftBlank, ...rightVals]);
      }
    });
  }

  return { columns: outCols, rows: outRows, matchedCount, totalRows: outRows.length };
}

/**
 * Statistical Analysis & Data Quality Report for any table.
 */
export function computeTableStatistics(columns = [], rows = []) {
  const rowCount = rows.length;
  const stats = columns.map((col, ci) => {
    const values = rows.map((r) => r[ci]);
    const nonEmpty = values.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
    const nullCount = rowCount - nonEmpty.length;
    const uniqueCount = new Set(nonEmpty.map((v) => String(v))).size;
    const nums = nonEmpty.map((v) => toNumberIfNumeric(v)).filter((n) => !Number.isNaN(n));
    const isNumeric = nonEmpty.length > 0 && nums.length / nonEmpty.length >= 0.8;

    let min = null;
    let max = null;
    let mean = null;
    let median = null;
    let stdDev = null;

    if (isNumeric && nums.length) {
      const sorted = [...nums].sort((a, b) => a - b);
      min = sorted[0];
      max = sorted[sorted.length - 1];
      const sum = nums.reduce((a, b) => a + b, 0);
      mean = Math.round((sum / nums.length) * 100) / 100;
      const mid = Math.floor(sorted.length / 2);
      median = sorted.length % 2 === 1 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 100) / 100;
      const variance = nums.reduce((acc, n) => acc + (n - mean) ** 2, 0) / nums.length;
      stdDev = Math.round(Math.sqrt(variance) * 100) / 100;
    }

    const completenessPct = rowCount > 0 ? Math.round((nonEmpty.length / rowCount) * 1000) / 10 : 100;
    return {
      column: col,
      type: isNumeric ? 'numeric' : 'text',
      nonEmpty: nonEmpty.length,
      nullCount,
      completenessPct,
      uniqueCount,
      min,
      max,
      mean,
      median,
      stdDev,
    };
  });

  const avgCompleteness = stats.length
    ? Math.round((stats.reduce((a, s) => a + s.completenessPct, 0) / stats.length) * 10) / 10
    : 100;

  return {
    rowCount,
    columnCount: columns.length,
    avgCompleteness,
    columns: stats,
  };
}

/**
 * IndexedDB Persistence Helpers for Local Database Workspace
 */
function openSqlDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'name' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAllTablesToIndexedDb(tables) {
  const db = await openSqlDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    Object.values(tables).forEach((t) => store.put(t));
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function loadAllTablesFromIndexedDb() {
  const db = await openSqlDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      db.close();
      const map = {};
      for (const item of req.result || []) {
        if (item && item.name) map[item.name] = item;
      }
      resolve(map);
    };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}
