// Automatic Multi-Box & Verified Box Barcode Recognition & Atomic Scan Engine
// Enforces strict classification: DOCKET_ONLY, BOX, DOCUMENT, UNKNOWN, DUPLICATE.
// A docket number is NEVER counted as a box barcode.

export const BARCODE_CLASSIFICATIONS = Object.freeze({
  DOCKET_ONLY: "DOCKET_ONLY",
  BOX: "BOX",
  DOCUMENT: "DOCUMENT",
  UNKNOWN: "UNKNOWN",
  DUPLICATE: "DUPLICATE",
});

const MULTI_BOX_VENDORS = new Set(["safexpress", "bluedart"]);

export function normalizeVendorKey(vendor) {
  const key = String(vendor == null ? "" : vendor)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (key === "safeexpress" || key.startsWith("safeexpress")) {
    return "safexpress" + key.slice("safeexpress".length);
  }
  return key;
}

export function isMultiBoxVendor(vendor) {
  const key = normalizeVendorKey(vendor);
  if (!key) return false;
  if (MULTI_BOX_VENDORS.has(key)) return true;
  return key.startsWith("safexpress") || key.startsWith("bluedart");
}

export function extractBoxSequenceFromLog(log) {
  if (!log || typeof log !== "object") return null;
  if (Number.isInteger(log.boxSequence) && log.boxSequence > 0) {
    return log.boxSequence;
  }
  const m = String(log.boxNumber || "").match(/^Box\s+(\d+)\b/i);
  if (m) {
    const n = parseInt(m[1], 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

export function buildBoxScanDocId(parentDocketId, boxSequence) {
  const safeParent = encodeURIComponent(String(parentDocketId || "").trim().toUpperCase());
  const seq = String(boxSequence).padStart(4, "0");
  return `${safeParent}__BOX_${seq}`;
}

export function computeDocketScanStats(logs) {
  const scannedBoxesByDocket = {};
  const scannedData = {};

  for (const log of logs || []) {
    if (!log || typeof log !== "object") continue;
    const cls = String(log.classification || "").trim().toUpperCase();
    const mType = String(log.matchType || "").trim().toLowerCase();

    if (cls && cls !== BARCODE_CLASSIFICATIONS.BOX) continue;
    if (
      mType === "docket_only" ||
      mType === "document" ||
      mType === "unknown" ||
      mType === "duplicate"
    ) {
      continue;
    }

    const id = String(log.docketId || "").trim().toUpperCase();
    if (!id) continue;

    const scannedCode = String(log.scannedBarcode || "").trim().toUpperCase();
    const seq = extractBoxSequenceFromLog(log);
    if (seq == null || seq < 1) continue;

    // Legacy safety: a scan whose raw barcode equals the docket ID itself is DOCKET_ONLY, never a box
    if (scannedCode && scannedCode === id && mType !== "mapped_box") continue;

    if (!scannedBoxesByDocket[id]) scannedBoxesByDocket[id] = new Set();
    scannedBoxesByDocket[id].add(seq);
  }

  for (const [id, boxSet] of Object.entries(scannedBoxesByDocket)) {
    scannedData[id] = boxSet.size;
  }

  return { scannedData, scannedBoxesByDocket };
}

function normalizeMasterEntries(masterData) {
  const entries = [];
  if (Array.isArray(masterData)) {
    for (const item of masterData) {
      if (!item) continue;
      const rawId = item.docketId ?? item.id ?? "";
      const docketId = String(rawId).trim();
      if (!docketId) continue;
      const upperId = docketId.toUpperCase();
      entries.push({
        docketId,
        upperId,
        compactId: upperId.replace(/[\s_-]+/g, ""),
        record: item,
      });
    }
    return entries;
  }

  if (masterData && typeof masterData === "object") {
    for (const key of Object.keys(masterData)) {
      const record = masterData[key];
      if (!record) continue;
      const docketId = String(key).trim();
      if (!docketId) continue;
      const upperId = docketId.toUpperCase();
      entries.push({
        docketId,
        upperId,
        compactId: upperId.replace(/[\s_-]+/g, ""),
        record,
      });
    }
  }
  return entries;
}

function parseExplicitStringList(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((v) => String(v ?? "").trim().toUpperCase()).filter(Boolean);
  if (val instanceof Set) return [...val].map((v) => String(v ?? "").trim().toUpperCase()).filter(Boolean);
  if (typeof val === "string") {
    return val
      .split(/[,;|\s]+/)
      .map((v) => v.trim().toUpperCase())
      .filter(Boolean);
  }
  return [];
}

function collectExplicitBoxMappings(entries, options = {}) {
  const byBarcode = new Map();

  const addMapping = (barcode, entry, seq) => {
    const code = String(barcode ?? "").trim().toUpperCase();
    if (!code || !entry) return;
    const boxSeq = Number(seq);
    if (!byBarcode.has(code)) byBarcode.set(code, []);
    const list = byBarcode.get(code);
    if (!list.some((x) => x.entry.upperId === entry.upperId && x.boxSequence === boxSeq)) {
      list.push({ entry, boxSequence: boxSeq });
    }
  };

  for (const entry of entries) {
    const rec = entry.record || {};
    const rawMaps = rec.boxBarcodes ?? rec.boxMappings ?? rec.verifiedBoxes;
    if (Array.isArray(rawMaps)) {
      rawMaps.forEach((item, idx) => {
        if (typeof item === "string") {
          addMapping(item, entry, idx + 1);
        } else if (item && typeof item === "object") {
          const code = item.barcode ?? item.code ?? item.label;
          const seq = item.boxSequence ?? item.box ?? item.sequence ?? idx + 1;
          addMapping(code, entry, seq);
        }
      });
    } else if (rawMaps instanceof Map) {
      for (const [code, seq] of rawMaps.entries()) {
        addMapping(code, entry, seq);
      }
    } else if (rawMaps && typeof rawMaps === "object") {
      for (const [code, seq] of Object.entries(rawMaps)) {
        addMapping(code, entry, seq);
      }
    }
  }

  // Also support options.boxMappings ({ [barcode]: { docketId, boxSequence } } or Array)
  const extra = options?.boxMappings;
  if (extra) {
    const entryByUpper = new Map();
    for (const e of entries) {
      if (!entryByUpper.has(e.upperId)) entryByUpper.set(e.upperId, e);
    }
    if (Array.isArray(extra)) {
      for (const item of extra) {
        if (!item) continue;
        const dId = String(item.docketId ?? item.parentDocketId ?? "").trim().toUpperCase();
        const entry = entryByUpper.get(dId);
        if (entry) addMapping(item.barcode ?? item.code, entry, item.boxSequence ?? item.box ?? 1);
      }
    } else if (typeof extra === "object") {
      for (const [code, meta] of Object.entries(extra)) {
        if (!meta) continue;
        const dId = String(meta.docketId ?? meta.parentDocketId ?? "").trim().toUpperCase();
        const entry = entryByUpper.get(dId);
        if (entry) addMapping(code, entry, meta.boxSequence ?? meta.box ?? 1);
      }
    }
  }

  return byBarcode;
}

function findExplicitDocumentMatch(scannedBarcode, entries, options = {}) {
  for (const entry of entries) {
    const rec = entry.record || {};
    const docs = [
      ...parseExplicitStringList(rec.documentBarcodes),
      ...parseExplicitStringList(rec.invoiceBarcodes),
      ...parseExplicitStringList(rec.docBarcodes),
      ...parseExplicitStringList(rec.invoiceNumber),
      ...parseExplicitStringList(rec.documentNumber),
    ];
    if (docs.includes(scannedBarcode)) {
      return {
        parentDocketId: entry.docketId,
        vendor: rec.courier || "Others",
        record: rec,
      };
    }
  }
  const extraDocs = parseExplicitStringList(options?.documentBarcodes);
  if (extraDocs.includes(scannedBarcode)) {
    return { parentDocketId: null, vendor: null, record: null };
  }
  return null;
}

function isDocumentPattern(scannedBarcode, entries) {
  if (/^(?:INV|DOC|BILL|CHALLAN|EWB|WAYBILL[-_]?DOC)(?:[-_:/]|$)/i.test(scannedBarcode)) {
    return true;
  }
  for (const entry of entries) {
    if (!entry.upperId || scannedBarcode.length <= entry.upperId.length) continue;
    if (!scannedBarcode.startsWith(entry.upperId)) continue;
    const tail = scannedBarcode.slice(entry.upperId.length);
    if (/^(?:[-_:/]?(?:INV|DOC|BILL|CHALLAN|EWB)\d*)$/i.test(tail)) {
      return true;
    }
  }
  return false;
}

function getExistingSetForDocket(existingScannedBoxes, docketId) {
  if (!existingScannedBoxes) return null;
  if (existingScannedBoxes instanceof Set) return existingScannedBoxes;
  if (typeof existingScannedBoxes === "object") {
    const upper = String(docketId || "").trim().toUpperCase();
    const s = existingScannedBoxes[docketId] || existingScannedBoxes[upper];
    return s instanceof Set ? s : null;
  }
  return null;
}

/**
 * Resolves and strictly classifies a scanned barcode against uploaded master docket records.
 *
 * Classifications:
 * - DOCKET_ONLY: Complete scanned value matches a docket number. NEVER increments box count.
 * - BOX: Complete scanned value uniquely resolves to a validated box (1..expectedBoxes).
 * - DOCUMENT: Invoice / document / challan / e-waybill barcode. NEVER increments box count.
 * - DUPLICATE: Valid box barcode already recorded for this shipment. NEVER increments box count.
 * - UNKNOWN: Unrecognized, truncated, extra-digit, out-of-range, ambiguous, or unmapped barcode.
 */
export function matchDocketBarcode(rawBarcode, masterData, options = {}) {
  const scannedBarcode = String(rawBarcode == null ? "" : rawBarcode).trim().toUpperCase();
  if (!scannedBarcode) {
    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
      code: "EMPTY_BARCODE",
      scannedBarcode: "",
      message: "Please scan or enter a box barcode.",
    };
  }

  const entries = normalizeMasterEntries(masterData);

  // 1. Exact docket number match ALWAYS classifies as DOCKET_ONLY (never BOX).
  // String equality preserves leading zeros (e.g. "00123" !== "123").
  const exactMatches = entries.filter((e) => e.upperId === scannedBarcode);
  if (exactMatches.length > 1) {
    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
      code: "AMBIGUOUS_PARENT",
      scannedBarcode,
      candidates: exactMatches.map((m) => m.docketId),
      message: `Ambiguous docket (${scannedBarcode}): multiple matching master records found.`,
    };
  }
  if (exactMatches.length === 1) {
    const m = exactMatches[0];
    const expectedBoxes = Number(m.record.allowedBoxes) || 0;
    const vendor = m.record.courier || "Others";
    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.DOCKET_ONLY,
      code: "DOCKET_ONLY",
      matchType: "docket_only",
      parentDocketId: m.docketId,
      scannedBarcode,
      boxSequence: null,
      expectedBoxes,
      vendor,
      record: m.record,
      message: `Docket ${m.docketId} identified (DOCKET_ONLY · ${vendor}, ${expectedBoxes} boxes expected). Scan individual box barcodes — docket numbers do not count as boxes.`,
    };
  }

  // 2. Explicit document / invoice barcode exclusion
  const explicitDoc = findExplicitDocumentMatch(scannedBarcode, entries, options);
  if (explicitDoc) {
    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.DOCUMENT,
      code: "DOCUMENT_BARCODE",
      matchType: "document",
      parentDocketId: explicitDoc.parentDocketId,
      vendor: explicitDoc.vendor,
      scannedBarcode,
      boxSequence: null,
      message: `Document/invoice barcode (${scannedBarcode}) excluded — documents never increment box counts.`,
    };
  }

  // 3. Explicit verified non-sequential box barcode mappings
  const explicitBoxMap = collectExplicitBoxMappings(entries, options);
  const mappedHits = explicitBoxMap.get(scannedBarcode) || [];
  if (mappedHits.length > 1) {
    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
      code: "AMBIGUOUS_PARENT",
      scannedBarcode,
      candidates: mappedHits.map((h) => h.entry.docketId),
      message: `Ambiguous box barcode (${scannedBarcode}): mapped to multiple dockets.`,
    };
  }
  if (mappedHits.length === 1) {
    const { entry, boxSequence } = mappedHits[0];
    const vendor = entry.record.courier || "Others";
    const expectedBoxes = Number(entry.record.allowedBoxes) || 0;

    if (!Number.isInteger(boxSequence) || boxSequence < 1) {
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
        code: "INVALID_SEQUENCE_ZERO",
        parentDocketId: entry.docketId,
        vendor,
        scannedBarcode,
        boxSequence: boxSequence || 0,
        expectedBoxes,
        message: `Invalid box sequence (${boxSequence}) for docket ${entry.docketId}.`,
      };
    }

    if (expectedBoxes <= 0 || boxSequence > expectedBoxes) {
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
        code: "SEQUENCE_EXCEEDS_EXPECTED",
        parentDocketId: entry.docketId,
        vendor,
        scannedBarcode,
        boxSequence,
        expectedBoxes,
        message: `Box sequence ${boxSequence} exceeds expected box count (${expectedBoxes}) for docket ${entry.docketId}.`,
      };
    }

    const existingSet = getExistingSetForDocket(options.existingScannedBoxes, entry.docketId);
    if (existingSet && existingSet.has(boxSequence)) {
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.DUPLICATE,
        code: "DUPLICATE_BOX",
        parentDocketId: entry.docketId,
        vendor,
        scannedBarcode,
        boxSequence,
        expectedBoxes,
        message: `Duplicate scan: Box ${boxSequence} already scanned for docket ${entry.docketId} (${vendor}).`,
      };
    }

    return {
      ok: true,
      countIncrement: 1,
      classification: BARCODE_CLASSIFICATIONS.BOX,
      matchType: "mapped_box",
      parentDocketId: entry.docketId,
      scannedBarcode,
      boxSequence,
      boxSequencePadded: String(boxSequence).padStart(4, "0"),
      expectedBoxes,
      vendor,
      record: entry.record,
    };
  }

  // 4. Pattern-based document / invoice exclusion (e.g. INV-123, 123-DOC, DOC-123)
  if (isDocumentPattern(scannedBarcode, entries)) {
    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.DOCUMENT,
      code: "DOCUMENT_BARCODE",
      matchType: "document",
      scannedBarcode,
      boxSequence: null,
      message: `Document/invoice barcode (${scannedBarcode}) excluded — documents never increment box counts.`,
    };
  }

  // 5. Generated multi-box sticker format: <exactParentDocket><4-digit-seq>
  // Never infer a box using startsWith alone, substring matching, or loose numeric coercion.
  const strictFourDigitMatches = [];
  const malformedPrefixMatches = [];

  for (const entry of entries) {
    if (!entry.upperId || scannedBarcode.length <= entry.upperId.length) continue;
    if (!scannedBarcode.startsWith(entry.upperId)) continue;
    const suffix = scannedBarcode.slice(entry.upperId.length);
    if (/^\d{4}$/.test(suffix)) {
      strictFourDigitMatches.push({ entry, suffix });
    } else {
      malformedPrefixMatches.push({ entry, suffix });
    }
  }

  if (strictFourDigitMatches.length > 1) {
    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
      code: "AMBIGUOUS_PARENT",
      scannedBarcode,
      candidates: strictFourDigitMatches.map((m) => m.entry.docketId),
      message: `Multiple possible parent dockets matched (${strictFourDigitMatches
        .map((m) => m.entry.docketId)
        .join(", ")}). Scan rejected to prevent misassignment.`,
    };
  }

  if (strictFourDigitMatches.length === 1) {
    const { entry, suffix } = strictFourDigitMatches[0];
    const vendor = entry.record.courier || "Others";
    const expectedBoxes = Number(entry.record.allowedBoxes) || 0;
    const supportsSuffix4 = isMultiBoxVendor(vendor) || entry.record.multiBoxFormat === "suffix4";

    if (!supportsSuffix4) {
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
        code: "NEEDS_MAPPING",
        parentDocketId: entry.docketId,
        vendor,
        scannedBarcode,
        expectedBoxes,
        message: `No verified box barcode mapping found for "${scannedBarcode}" under ${vendor} docket ${entry.docketId} (NEEDS_MAPPING).`,
      };
    }

    const boxSequence = Number(suffix);
    if (boxSequence === 0) {
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
        code: "INVALID_SEQUENCE_ZERO",
        parentDocketId: entry.docketId,
        vendor,
        scannedBarcode,
        boxSequence: 0,
        expectedBoxes,
        message: `Invalid box sequence 0000 for docket ${entry.docketId} (${vendor}). Box sequence must be between 0001 and ${String(
          Math.max(1, expectedBoxes)
        ).padStart(4, "0")}.`,
      };
    }

    if (expectedBoxes <= 0 || boxSequence > expectedBoxes) {
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
        code: "SEQUENCE_EXCEEDS_EXPECTED",
        parentDocketId: entry.docketId,
        vendor,
        scannedBarcode,
        boxSequence,
        expectedBoxes,
        message: `Invalid box sequence ${boxSequence} for docket ${entry.docketId} (${vendor}): expected box count is ${expectedBoxes}.`,
      };
    }

    const existingSet = getExistingSetForDocket(options.existingScannedBoxes, entry.docketId);
    if (existingSet && existingSet.has(boxSequence)) {
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.DUPLICATE,
        code: "DUPLICATE_BOX",
        parentDocketId: entry.docketId,
        vendor,
        scannedBarcode,
        boxSequence,
        expectedBoxes,
        message: `Duplicate scan: Box ${boxSequence} already scanned for docket ${entry.docketId} (${vendor}).`,
      };
    }

    return {
      ok: true,
      countIncrement: 1,
      classification: BARCODE_CLASSIFICATIONS.BOX,
      matchType: "multibox",
      parentDocketId: entry.docketId,
      scannedBarcode,
      boxSequence,
      boxSequencePadded: suffix,
      expectedBoxes,
      vendor,
      record: entry.record,
    };
  }

  // 6. Reject compact-ID collisions (e.g. "SX-100" and "SX 100") as ambiguous
  const compactCode = scannedBarcode.replace(/[\s_-]+/g, "");
  const compactMatches = entries.filter((entry) => {
    if (!entry.compactId || compactCode.length <= entry.compactId.length) return false;
    if (!compactCode.startsWith(entry.compactId)) return false;
    return /^\d{4}$/.test(compactCode.slice(entry.compactId.length));
  });
  if (compactMatches.length > 1) {
    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
      code: "AMBIGUOUS_PARENT",
      scannedBarcode,
      candidates: compactMatches.map((m) => m.docketId),
      message: `Multiple possible parent dockets matched (${compactMatches
        .map((m) => m.docketId)
        .join(", ")}). Scan rejected to prevent misassignment.`,
    };
  }

  // 7. Malformed prefix match (truncated like "123000", extra digits like "12300010", or unmapped vendor prefix)
  if (malformedPrefixMatches.length > 0) {
    const sorted = [...malformedPrefixMatches].sort((a, b) => b.entry.upperId.length - a.entry.upperId.length);
    const best = sorted[0].entry;
    const vendor = best.record.courier || "Others";
    const expectedBoxes = Number(best.record.allowedBoxes) || 0;
    const supportsSuffix4 = isMultiBoxVendor(vendor) || best.record.multiBoxFormat === "suffix4";

    if (!supportsSuffix4) {
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
        code: "NEEDS_MAPPING",
        parentDocketId: best.docketId,
        vendor,
        scannedBarcode,
        expectedBoxes,
        message: `No verified box barcode mapping found for "${scannedBarcode}" (${vendor} docket ${best.docketId}).`,
      };
    }

    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
      code: "INVALID_BARCODE_FORMAT",
      parentDocketId: best.docketId,
      vendor,
      scannedBarcode,
      expectedBoxes,
      message: `Invalid box barcode format (${scannedBarcode}) for docket ${best.docketId}. Expected a complete 4-digit box sequence (0001–${String(
        Math.max(1, expectedBoxes)
      ).padStart(4, "0")}).`,
    };
  }

  // 8. Barcode with 4-digit tail belonging to an unuploaded/other parent docket
  if (scannedBarcode.length >= 5 && /\d{4}$/.test(scannedBarcode)) {
    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
      code: "PARENT_NOT_FOUND",
      scannedBarcode,
      message: `Parent docket not found in uploaded master data for barcode ${scannedBarcode}.`,
    };
  }

  return {
    ok: false,
    countIncrement: 0,
    classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
    code: "INVALID_BARCODE_FORMAT",
    scannedBarcode,
    message: `Unknown or unverified barcode (${scannedBarcode}). Not counted as a box.`,
  };
}

/**
 * Atomically records a validated BOX scan in Firestore using runTransaction.
 * Only match.ok === true && match.classification === "BOX" can ever increment box count.
 * Guarantees duplicate box protection across page reloads and concurrent multi-device scans.
 */
export async function recordAtomicDocketScan({
  db,
  runTransaction,
  doc,
  match,
  scannedBy,
  existingScannedBoxes = new Set(),
  now = new Date(),
}) {
  if (!match || !match.ok || match.classification !== BARCODE_CLASSIFICATIONS.BOX) {
    return (
      match || {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
        code: "INVALID_BARCODE_FORMAT",
        message: "Only validated individual box barcodes can increment box counts.",
      }
    );
  }

  const parentId = match.parentDocketId;
  const scannedBarcode = match.scannedBarcode;
  const boxSeq = match.boxSequence;

  if (!Number.isInteger(boxSeq) || boxSeq < 1) {
    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
      code: "INVALID_SEQUENCE_ZERO",
      parentDocketId: parentId,
      scannedBarcode,
      message: "Invalid box sequence number.",
    };
  }

  if (existingScannedBoxes && existingScannedBoxes.has(boxSeq)) {
    const scannedCount = existingScannedBoxes.size;
    const remainingBoxes = Math.max(0, match.expectedBoxes - scannedCount);
    return {
      ok: false,
      countIncrement: 0,
      classification: BARCODE_CLASSIFICATIONS.DUPLICATE,
      code: "DUPLICATE_BOX",
      parentDocketId: parentId,
      vendor: match.vendor,
      scannedBarcode,
      boxSequence: boxSeq,
      expectedBoxes: match.expectedBoxes,
      scannedCount,
      remainingBoxes,
      message: `Box ${boxSeq} already scanned for docket ${parentId} (${match.vendor}).`,
    };
  }

  const ts = now instanceof Date ? now : new Date();
  const timestamp = ts.toLocaleString();
  const logDocId = buildBoxScanDocId(parentId, boxSeq);

  return runTransaction(db, async (tx) => {
    const masterRef = doc(db, "dockets_master", parentId);
    const logRef = doc(db, "scan_logs", logDocId);

    const masterSnap = await tx.get(masterRef);
    if (!masterSnap.exists()) {
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
        code: "PARENT_NOT_FOUND",
        parentDocketId: parentId,
        scannedBarcode,
        message: `Parent docket ${parentId} no longer exists in master data.`,
      };
    }

    const master = masterSnap.data() || {};
    const expectedBoxes = Number(master.allowedBoxes) || 0;
    const vendor = master.courier || match.vendor || "Others";

    if (match.matchType !== "mapped_box" && !isMultiBoxVendor(vendor) && master.multiBoxFormat !== "suffix4") {
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
        code: "NEEDS_MAPPING",
        parentDocketId: parentId,
        vendor,
        scannedBarcode,
        boxSequence: boxSeq,
        expectedBoxes,
        message: `Vendor "${vendor}" for docket ${parentId} requires verified box barcode mappings.`,
      };
    }

    if (expectedBoxes <= 0 || boxSeq < 1 || boxSeq > expectedBoxes) {
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.UNKNOWN,
        code: "SEQUENCE_EXCEEDS_EXPECTED",
        parentDocketId: parentId,
        vendor,
        scannedBarcode,
        boxSequence: boxSeq,
        expectedBoxes,
        message: `Box sequence ${boxSeq} exceeds expected box count (${expectedBoxes}) for docket ${parentId}.`,
      };
    }

    const logSnap = await tx.get(logRef);
    if (logSnap.exists()) {
      const prevCount = existingScannedBoxes ? Math.max(existingScannedBoxes.size, 1) : 1;
      return {
        ok: false,
        countIncrement: 0,
        classification: BARCODE_CLASSIFICATIONS.DUPLICATE,
        code: "DUPLICATE_BOX",
        parentDocketId: parentId,
        vendor,
        scannedBarcode,
        boxSequence: boxSeq,
        expectedBoxes,
        scannedCount: prevCount,
        remainingBoxes: Math.max(0, expectedBoxes - prevCount),
        existingScan: logSnap.data(),
        message: `Box ${boxSeq} already scanned for docket ${parentId} (${vendor}).`,
      };
    }

    const payload = {
      timestamp,
      docketId: parentId,
      scannedBarcode,
      boxSequence: boxSeq,
      expectedBoxes,
      courier: vendor,
      customer: master.customer || "N/A",
      boxNumber: `Box ${boxSeq} of ${expectedBoxes}`,
      classification: BARCODE_CLASSIFICATIONS.BOX,
      matchType: match.matchType,
      scannedBy: scannedBy || "Operator",
      createdAt: ts,
    };

    tx.set(logRef, payload);

    const nextSet = new Set(existingScannedBoxes || []);
    nextSet.add(boxSeq);
    const scannedCount = Math.min(nextSet.size, expectedBoxes);
    const remainingBoxes = Math.max(0, expectedBoxes - scannedCount);

    return {
      ok: true,
      countIncrement: 1,
      classification: BARCODE_CLASSIFICATIONS.BOX,
      matchType: match.matchType,
      logDocId,
      parentDocketId: parentId,
      vendor,
      scannedBarcode,
      boxSequence: boxSeq,
      expectedBoxes,
      scannedCount,
      remainingBoxes,
      payload,
    };
  });
}
