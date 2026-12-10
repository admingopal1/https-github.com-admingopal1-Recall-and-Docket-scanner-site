/**
 * Zero-CVE Synchronous OOXML (.xlsx) Spreadsheet Engine
 * Built directly over fflate (synchronous ZIP) with strict XML parsing,
 * null-prototype object maps (immune to prototype pollution), zip-bomb limits,
 * and linear-time parsing (no catastrophic regexes).
 *
 * Exposes the SheetJS-compatible subset used across QR Tools, PDF Tools,
 * File Converter, and automated tests:
 *   - XLSX.read(data, { type: 'array' })
 *   - XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
 *   - XLSX.utils.book_new()
 *   - XLSX.utils.aoa_to_sheet(rows)
 *   - XLSX.utils.book_append_sheet(wb, ws, name)
 *   - XLSX.utils.sheet_to_json(ws, { header, defval })
 *   - XLSX.utils.sheet_to_csv(ws, { FS, RS })
 */
import { unzipSync, zipSync, strToU8, strFromU8 } from "fflate";

const MAX_UNZIPPED_BYTES = 100 * 1024 * 1024; // 100 MB zip-bomb safety cap
const MAX_ZIP_ENTRIES = 2000;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function decodeXmlEntities(str) {
  if (!str || !str.includes("&")) return str || "";
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(Math.min(cp, 0x10ffff)) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(Math.min(cp, 0x10ffff)) : "";
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colIndexToLetters(colIdx) {
  let n = colIdx + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function lettersToColIndex(letters) {
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      col = col * 26 + (code - 64);
    } else if (code >= 97 && code <= 122) {
      col = col * 26 + (code - 96);
    }
  }
  return Math.max(0, col - 1);
}

function encodeCellRef(rowIdx, colIdx) {
  return `${colIndexToLetters(colIdx)}${rowIdx + 1}`;
}

function decodeCellRef(ref) {
  const m = /^([A-Za-z]+)(\d+)$/.exec(String(ref || "").trim());
  if (!m) return null;
  return {
    c: lettersToColIndex(m[1]),
    r: Math.max(0, parseInt(m[2], 10) - 1),
  };
}

function parseAttributes(attrChunk) {
  const attrs = Object.create(null);
  if (!attrChunk) return attrs;
  let i = 0;
  const len = attrChunk.length;
  while (i < len) {
    while (i < len && (attrChunk.charCodeAt(i) <= 32 || attrChunk[i] === "/")) i++;
    if (i >= len) break;
    const nameStart = i;
    while (i < len && attrChunk[i] !== "=" && attrChunk.charCodeAt(i) > 32 && attrChunk[i] !== "/") i++;
    const name = attrChunk.slice(nameStart, i);
    if (i === nameStart) {
      i++;
      continue;
    }
    while (i < len && attrChunk.charCodeAt(i) <= 32) i++;
    if (attrChunk[i] !== "=") continue;
    i++; // skip =
    while (i < len && attrChunk.charCodeAt(i) <= 32) i++;
    const quote = attrChunk[i];
    if (quote !== '"' && quote !== "'") {
      while (i < len && attrChunk.charCodeAt(i) > 32 && attrChunk[i] !== "/") i++;
      continue;
    }
    i++;
    const valStart = i;
    const valEnd = attrChunk.indexOf(quote, valStart);
    if (valEnd === -1) break;
    const val = decodeXmlEntities(attrChunk.slice(valStart, valEnd));
    if (name && !FORBIDDEN_KEYS.has(name)) {
      attrs[name] = val;
    }
    i = valEnd + 1;
  }
  return attrs;
}

function extractTextFromElements(xml, tagName) {
  const parts = [];
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  let pos = 0;
  while (pos < xml.length) {
    const start = xml.indexOf(openToken, pos);
    if (start === -1) break;
    const afterName = xml[start + openToken.length];
    if (afterName !== ">" && afterName !== " " && afterName !== "\t" && afterName !== "\n" && afterName !== "\r" && afterName !== "/") {
      pos = start + openToken.length;
      continue;
    }
    const tagEnd = xml.indexOf(">", start);
    if (tagEnd === -1) break;
    if (xml[tagEnd - 1] === "/") {
      pos = tagEnd + 1;
      continue;
    }
    const close = xml.indexOf(closeToken, tagEnd + 1);
    if (close === -1) break;
    parts.push(decodeXmlEntities(xml.slice(tagEnd + 1, close)));
    pos = close + closeToken.length;
  }
  return parts.join("");
}

function parseSharedStrings(xml) {
  const strings = [];
  let pos = 0;
  while (pos < xml.length) {
    const start = xml.indexOf("<si", pos);
    if (start === -1) break;
    const ch = xml[start + 3];
    if (ch !== ">" && ch !== " " && ch !== "\t" && ch !== "\n" && ch !== "\r") {
      pos = start + 3;
      continue;
    }
    const tagEnd = xml.indexOf(">", start);
    if (tagEnd === -1) break;
    const close = xml.indexOf("</si>", tagEnd + 1);
    if (close === -1) break;
    const body = xml.slice(tagEnd + 1, close);
    strings.push(extractTextFromElements(body, "t"));
    pos = close + 5;
  }
  return strings;
}

function parseWorkbookRels(xml) {
  const map = Object.create(null);
  let pos = 0;
  while (pos < xml.length) {
    const start = xml.indexOf("<Relationship", pos);
    if (start === -1) break;
    const end = xml.indexOf(">", start);
    if (end === -1) break;
    const attrs = parseAttributes(xml.slice(start + 13, end));
    if (attrs.Id && attrs.Target && !FORBIDDEN_KEYS.has(attrs.Id)) {
      map[attrs.Id] = attrs.Target;
    }
    pos = end + 1;
  }
  return map;
}

function parseWorkbookSheets(xml) {
  const sheets = [];
  let pos = 0;
  while (pos < xml.length) {
    const start = xml.indexOf("<sheet", pos);
    if (start === -1) break;
    const ch = xml[start + 6];
    if (ch !== " " && ch !== "\t" && ch !== "\n" && ch !== "\r") {
      pos = start + 6;
      continue;
    }
    const end = xml.indexOf(">", start);
    if (end === -1) break;
    const attrs = parseAttributes(xml.slice(start + 6, end));
    if (attrs.name) {
      sheets.push({
        name: attrs.name,
        rId: attrs["r:id"] || attrs.id || "",
        sheetId: attrs.sheetId || "",
      });
    }
    pos = end + 1;
  }
  return sheets;
}

function normalizeZipPath(target) {
  const clean = String(target || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (clean.startsWith("xl/")) return clean;
  const parts = ("xl/" + clean).split("/");
  const resolved = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") resolved.pop();
    else resolved.push(part);
  }
  return resolved.join("/");
}

function parseWorksheetXml(xml, sharedStrings) {
  const rows = [];
  let maxCol = -1;
  let maxRow = -1;
  let pos = 0;
  let seqRow = 0;

  while (pos < xml.length) {
    const rowStart = xml.indexOf("<row", pos);
    if (rowStart === -1) break;
    const ch = xml[rowStart + 4];
    if (ch !== ">" && ch !== " " && ch !== "\t" && ch !== "\n" && ch !== "\r" && ch !== "/") {
      pos = rowStart + 4;
      continue;
    }
    const rowTagEnd = xml.indexOf(">", rowStart);
    if (rowTagEnd === -1) break;
    const rowAttrs = parseAttributes(xml.slice(rowStart + 4, rowTagEnd));
    const currentRowIdx = rowAttrs.r ? Math.max(0, parseInt(rowAttrs.r, 10) - 1) : seqRow;
    seqRow = currentRowIdx + 1;

    if (xml[rowTagEnd - 1] === "/") {
      pos = rowTagEnd + 1;
      continue;
    }
    const rowClose = xml.indexOf("</row>", rowTagEnd + 1);
    if (rowClose === -1) break;

    const rowBody = xml.slice(rowTagEnd + 1, rowClose);
    let cPos = 0;
    let seqCol = 0;

    while (cPos < rowBody.length) {
      const cStart = rowBody.indexOf("<c", cPos);
      if (cStart === -1) break;
      const cCh = rowBody[cStart + 2];
      if (cCh !== ">" && cCh !== " " && cCh !== "\t" && cCh !== "\n" && cCh !== "\r" && cCh !== "/") {
        cPos = cStart + 2;
        continue;
      }
      const cTagEnd = rowBody.indexOf(">", cStart);
      if (cTagEnd === -1) break;
      const cAttrs = parseAttributes(rowBody.slice(cStart + 2, cTagEnd));
      const decoded = cAttrs.r ? decodeCellRef(cAttrs.r) : null;
      const rIdx = decoded ? decoded.r : currentRowIdx;
      const cIdx = decoded ? decoded.c : seqCol;
      seqCol = cIdx + 1;

      if (rowBody[cTagEnd - 1] === "/") {
        cPos = cTagEnd + 1;
        continue;
      }
      const cClose = rowBody.indexOf("</c>", cTagEnd + 1);
      if (cClose === -1) break;
      const cellBody = rowBody.slice(cTagEnd + 1, cClose);
      cPos = cClose + 4;

      const cellType = cAttrs.t || "";
      let value = "";
      if (cellType === "inlineStr") {
        value = extractTextFromElements(cellBody, "t");
      } else {
        const rawV = extractTextFromElements(cellBody, "v");
        if (cellType === "s") {
          const idx = parseInt(rawV, 10);
          value = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : "";
        } else if (cellType === "b") {
          value = rawV === "1" || rawV.toLowerCase() === "true";
        } else if (cellType === "str" || cellType === "e") {
          value = rawV;
        } else if (rawV !== "") {
          const num = Number(rawV);
          value = Number.isFinite(num) && rawV.trim() !== "" ? num : rawV;
        }
      }

      if (!rows[rIdx]) rows[rIdx] = [];
      rows[rIdx][cIdx] = value;
      if (rIdx > maxRow) maxRow = rIdx;
      if (cIdx > maxCol) maxCol = cIdx;
    }

    pos = rowClose + 6;
  }

  return buildSheetObjectFromRows(rows, maxRow, maxCol);
}

function buildSheetObjectFromRows(rows, knownMaxRow = -1, knownMaxCol = -1) {
  const ws = Object.create(null);
  let maxRow = knownMaxRow;
  let maxCol = knownMaxCol;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < row.length; c++) {
      const val = row[c];
      if (val === undefined || val === null) continue;
      if (r > maxRow) maxRow = r;
      if (c > maxCol) maxCol = c;
      const addr = encodeCellRef(r, c);
      const t = typeof val === "number" ? "n" : typeof val === "boolean" ? "b" : "s";
      ws[addr] = { t, v: val };
    }
  }

  ws["!rows"] = rows;
  ws["!maxRow"] = maxRow;
  ws["!maxCol"] = maxCol;
  if (maxRow >= 0 && maxCol >= 0) {
    ws["!ref"] = `${encodeCellRef(0, 0)}:${encodeCellRef(maxRow, maxCol)}`;
  }
  return ws;
}

function toUint8Array(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (typeof data === "string") {
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) out[i] = data.charCodeAt(i) & 0xff;
    return out;
  }
  throw new Error("Unsupported workbook binary input.");
}

export function read(data, _opts = {}) {
  const bytes = toUint8Array(data);
  if (bytes.length < 4) {
    throw new Error("Spreadsheet file is empty or truncated.");
  }
  // Legacy binary OLE2 .xls header (D0 CF 11 E0)
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    throw new Error(
      "Legacy binary .xls format is not supported for security reasons. Please save the workbook as .xlsx or .csv and retry."
    );
  }
  // Verify ZIP signature (PK\x03\x04)
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04)) {
    throw new Error("Invalid .xlsx file: expected an OOXML ZIP workbook.");
  }

  let totalUncompressed = 0;
  let entryCount = 0;
  const files = unzipSync(bytes, {
    filter(file) {
      entryCount++;
      if (entryCount > MAX_ZIP_ENTRIES) {
        throw new Error("Spreadsheet archive contains too many entries.");
      }
      totalUncompressed += file.originalSize || 0;
      if (totalUncompressed > MAX_UNZIPPED_BYTES) {
        throw new Error("Spreadsheet archive exceeds safe uncompressed size limit (100 MB).");
      }
      return true;
    },
  });

  // Case-insensitive lookup map (null-prototype)
  const fileMap = Object.create(null);
  for (const key of Object.keys(files)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    fileMap[key.toLowerCase()] = files[key];
  }

  const sharedBytes = fileMap["xl/sharedstrings.xml"];
  const sharedStrings = sharedBytes ? parseSharedStrings(strFromU8(sharedBytes)) : [];

  const wbBytes = fileMap["xl/workbook.xml"];
  const relsBytes = fileMap["xl/_rels/workbook.xml.rels"];
  const relMap = relsBytes ? parseWorkbookRels(strFromU8(relsBytes)) : Object.create(null);

  const wb = utils.book_new();
  const sheetDefs = wbBytes ? parseWorkbookSheets(strFromU8(wbBytes)) : [];

  if (sheetDefs.length) {
    sheetDefs.forEach((def, idx) => {
      const target = relMap[def.rId] || `worksheets/sheet${idx + 1}.xml`;
      const path = normalizeZipPath(target).toLowerCase();
      const wsBytes = fileMap[path];
      if (!wsBytes) return;
      const ws = parseWorksheetXml(strFromU8(wsBytes), sharedStrings);
      const safeName = FORBIDDEN_KEYS.has(def.name) ? `Sheet${idx + 1}` : def.name;
      wb.SheetNames.push(safeName);
      wb.Sheets[safeName] = ws;
    });
  } else {
    // Fallback if workbook.xml is absent: inspect xl/worksheets/sheet*.xml
    const sheetPaths = Object.keys(fileMap)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort();
    sheetPaths.forEach((p, idx) => {
      const name = `Sheet${idx + 1}`;
      wb.SheetNames.push(name);
      wb.Sheets[name] = parseWorksheetXml(strFromU8(fileMap[p]), sharedStrings);
    });
  }

  if (!wb.SheetNames.length) {
    throw new Error("No worksheets found inside the .xlsx workbook.");
  }

  return wb;
}

function sanitizeSheetName(rawName, existingNames) {
  let base = String(rawName || "Sheet")
    .replace(/[:\\/?*[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 31);
  if (!base || FORBIDDEN_KEYS.has(base)) base = "Sheet";
  let candidate = base;
  let suffix = 2;
  while (existingNames.includes(candidate)) {
    const tag = `_${suffix++}`;
    candidate = `${base.slice(0, 31 - tag.length)}${tag}`;
  }
  return candidate;
}

function sheetToDenseAoa(ws, defval = "") {
  if (!ws) return [];
  const rows = Array.isArray(ws["!rows"]) ? ws["!rows"] : null;
  let maxRow = typeof ws["!maxRow"] === "number" ? ws["!maxRow"] : -1;
  let maxCol = typeof ws["!maxCol"] === "number" ? ws["!maxCol"] : -1;

  if (!rows) {
    // Reconstruct from cell keys if sheet was mutated directly
    const built = [];
    for (const key of Object.keys(ws)) {
      if (key.startsWith("!")) continue;
      const pos = decodeCellRef(key);
      if (!pos) continue;
      if (!built[pos.r]) built[pos.r] = [];
      built[pos.r][pos.c] = ws[key]?.v ?? "";
      if (pos.r > maxRow) maxRow = pos.r;
      if (pos.c > maxCol) maxCol = pos.c;
    }
    if (maxRow < 0 || maxCol < 0) return [];
    const out = [];
    for (let r = 0; r <= maxRow; r++) {
      const line = [];
      for (let c = 0; c <= maxCol; c++) {
        const v = built[r]?.[c];
        line.push(v === undefined || v === null ? defval : v);
      }
      out.push(line);
    }
    return out;
  }

  if (maxRow < 0 || maxCol < 0) return [];
  const out = [];
  for (let r = 0; r <= maxRow; r++) {
    const srcRow = rows[r] || [];
    const line = [];
    for (let c = 0; c <= maxCol; c++) {
      const v = srcRow[c];
      line.push(v === undefined || v === null ? defval : v);
    }
    out.push(line);
  }
  return out;
}

function buildWorksheetXml(ws) {
  const aoa = sheetToDenseAoa(ws, null);
  const rowXml = [];
  for (let r = 0; r < aoa.length; r++) {
    const row = aoa[r];
    const cells = [];
    for (let c = 0; c < row.length; c++) {
      const v = row[c];
      if (v === null || v === undefined || v === "") continue;
      const ref = encodeCellRef(r, c);
      if (typeof v === "number" && Number.isFinite(v)) {
        cells.push(`<c r="${ref}"><v>${v}</v></c>`);
      } else if (typeof v === "boolean") {
        cells.push(`<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`);
      } else {
        const text = escapeXml(String(v));
        const preserve = /^\s|\s$/.test(String(v)) ? ' xml:space="preserve"' : "";
        cells.push(`<c r="${ref}" t="inlineStr"><is><t${preserve}>${text}</t></is></c>`);
      }
    }
    if (cells.length) {
      rowXml.push(`<row r="${r + 1}">${cells.join("")}</row>`);
    }
  }
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${rowXml.join("")}</sheetData>` +
    "</worksheet>"
  );
}

export function write(wb, _opts = {}) {
  const sheetNames = Array.isArray(wb?.SheetNames) && wb.SheetNames.length ? wb.SheetNames : ["Sheet1"];
  const zipEntries = Object.create(null);

  const overrides = [
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
  ];
  const wbSheetsXml = [];
  const wbRelsXml = [
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
  ];

  sheetNames.forEach((name, idx) => {
    const sheetNum = idx + 1;
    const rId = `rId${sheetNum}`;
    const ws = wb?.Sheets?.[name] || utils.aoa_to_sheet([]);
    overrides.push(
      `<Override PartName="/xl/worksheets/sheet${sheetNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    );
    wbSheetsXml.push(`<sheet name="${escapeXml(name)}" sheetId="${sheetNum}" r:id="${rId}"/>`);
    wbRelsXml.push(
      `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNum}.xml"/>`
    );
    zipEntries[`xl/worksheets/sheet${sheetNum}.xml`] = strToU8(buildWorksheetXml(ws));
  });

  zipEntries["[Content_Types].xml"] = strToU8(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      overrides.join("") +
      "</Types>"
  );

  zipEntries["_rels/.rels"] = strToU8(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>"
  );

  zipEntries["xl/workbook.xml"] = strToU8(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      `<sheets>${wbSheetsXml.join("")}</sheets>` +
      "</workbook>"
  );

  zipEntries["xl/_rels/workbook.xml.rels"] = strToU8(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      wbRelsXml.join("") +
      "</Relationships>"
  );

  zipEntries["xl/styles.xml"] = strToU8(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="1"><fill><patternFill patternType="none"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>' +
      "</styleSheet>"
  );

  return zipSync(zipEntries, { level: 6 });
}

export const utils = {
  book_new() {
    return {
      SheetNames: [],
      Sheets: Object.create(null),
    };
  },

  aoa_to_sheet(aoa) {
    const safeRows = Array.isArray(aoa) ? aoa.map((r) => (Array.isArray(r) ? r.slice() : [])) : [];
    return buildSheetObjectFromRows(safeRows);
  },

  book_append_sheet(wb, ws, name) {
    const safeName = sanitizeSheetName(name || `Sheet${wb.SheetNames.length + 1}`, wb.SheetNames);
    wb.SheetNames.push(safeName);
    wb.Sheets[safeName] = ws;
  },

  sheet_to_json(ws, opts = {}) {
    const defval = opts.defval !== undefined ? opts.defval : "";
    const dense = sheetToDenseAoa(ws, defval);
    if (opts.header === 1) {
      return dense;
    }
    if (!dense.length) return [];
    const headers = dense[0].map((h, i) => {
      const key = String(h || "").trim() || `__EMPTY_${i}`;
      return FORBIDDEN_KEYS.has(key) ? `col_${i}` : key;
    });
    const out = [];
    for (let r = 1; r < dense.length; r++) {
      const obj = Object.create(null);
      let hasVal = false;
      for (let c = 0; c < headers.length; c++) {
        const val = dense[r][c];
        if (val !== "" && val !== undefined && val !== null) hasVal = true;
        obj[headers[c]] = val;
      }
      if (hasVal) out.push(obj);
    }
    return out;
  },

  sheet_to_csv(ws, opts = {}) {
    const fs = opts.FS || ",";
    const rs = opts.RS || "\n";
    const dense = sheetToDenseAoa(ws, "");
    const lines = dense.map((row) =>
      row
        .map((cell) => {
          const s = String(cell ?? "");
          if (s.includes(fs) || s.includes('"') || s.includes("\n") || s.includes("\r")) {
            return `"${s.replace(/"/g, '""')}"`;
          }
          return s;
        })
        .join(fs)
    );
    return lines.join(rs);
  },
};

export default { read, write, utils };
