// Automatic Multi-Box Docket Barcode Recognition & Atomic Scan Engine
// Supports Safexpress and BlueDart multi-box sticker barcodes (<parentDocket><4-digit-seq>)
// while preserving exact-docket scanning for all vendors.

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
  const unnumberedByDocket = {};
  const scannedData = {};

  for (const log of logs || []) {
    const id = String(log?.docketId || "").trim().toUpperCase();
    if (!id) continue;
    const seq = extractBoxSequenceFromLog(log);
    if (seq != null) {
      if (!scannedBoxesByDocket[id]) scannedBoxesByDocket[id] = new Set();
      scannedBoxesByDocket[id].add(seq);
    } else {
      unnumberedByDocket[id] = (unnumberedByDocket[id] || 0) + 1;
    }
  }

  const allIds = new Set([...Object.keys(scannedBoxesByDocket), ...Object.keys(unnumberedByDocket)]);
  for (const id of allIds) {
    const boxCount = scannedBoxesByDocket[id] ? scannedBoxesByDocket[id].size : 0;
    const extraCount = unnumberedByDocket[id] || 0;
    scannedData[id] = boxCount + extraCount;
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

/**
 * Resolves a scanned barcode against uploaded master docket records.
 * 1. Exact docket match always takes precedence (supports all vendors).
 * 2. Otherwise matches against uploaded master records where suffix is strictly 4 digits.
 * 3. Validates single unambiguous parent, supported vendor (Safexpress / BlueDart),
 *    and sequence range (0001..expectedBoxes).
 */
export function matchDocketBarcode(rawBarcode, masterData) {
  const scannedBarcode = String(rawBarcode == null ? "" : rawBarcode).trim().toUpperCase();
  if (!scannedBarcode) {
    return {
      ok: false,
      code: "EMPTY_BARCODE",
      scannedBarcode: "",
      message: "Please scan or enter a docket barcode.",
    };
  }

  const entries = normalizeMasterEntries(masterData);

  // 1. Exact docket number match (works for all vendors)
  const exactMatches = entries.filter((e) => e.upperId === scannedBarcode);
  if (exactMatches.length > 1) {
    return {
      ok: false,
      code: "AMBIGUOUS_PARENT",
      scannedBarcode,
      candidates: exactMatches.map((m) => m.docketId),
      message: `Ambiguous docket (${scannedBarcode}): multiple matching master records found.`,
    };
  }
  if (exactMatches.length === 1) {
    const m = exactMatches[0];
    return {
      ok: true,
      matchType: "exact",
      parentDocketId: m.docketId,
      scannedBarcode,
      boxSequence: null,
      expectedBoxes: Number(m.record.allowedBoxes) || 0,
      vendor: m.record.courier || "Others",
      record: m.record,
    };
  }

  // 2. Match against uploaded master docket prefixes (never blindly slice last 4 chars)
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

  // Detect multiple possible parent matches (e.g. case-colliding or duplicate records)
  if (strictFourDigitMatches.length > 1) {
    return {
      ok: false,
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
    const boxSequence = parseInt(suffix, 10);

    // Verify vendor supports automatic multi-box format (Safexpress or BlueDart only)
    if (!isMultiBoxVendor(vendor)) {
      return {
        ok: false,
        code: "UNSUPPORTED_VENDOR",
        parentDocketId: entry.docketId,
        vendor,
        scannedBarcode,
        boxSequence,
        expectedBoxes,
        message: `Vendor "${vendor}" for docket ${entry.docketId} does not support automatic multi-box barcodes (only Safexpress and BlueDart are supported).`,
      };
    }

    // Reject box sequence 0000
    if (boxSequence === 0) {
      return {
        ok: false,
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

    // Reject box sequence exceeding expected box count
    if (expectedBoxes <= 0 || boxSequence > expectedBoxes) {
      return {
        ok: false,
        code: "SEQUENCE_EXCEEDS_EXPECTED",
        parentDocketId: entry.docketId,
        vendor,
        scannedBarcode,
        boxSequence,
        expectedBoxes,
        message: `Box sequence ${boxSequence} exceeds expected box count (${expectedBoxes}) for docket ${entry.docketId} (${vendor}).`,
      };
    }

    return {
      ok: true,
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

  // Check compact-ID collisions (e.g. "SX-123" and "SX 123" both matching "SX1230001")
  const compactCode = scannedBarcode.replace(/[\s_-]+/g, "");
  const compactMatches = entries.filter((entry) => {
    if (!entry.compactId || compactCode.length <= entry.compactId.length) return false;
    if (!compactCode.startsWith(entry.compactId)) return false;
    return /^\d{4}$/.test(compactCode.slice(entry.compactId.length));
  });
  if (compactMatches.length > 1) {
    return {
      ok: false,
      code: "AMBIGUOUS_PARENT",
      scannedBarcode,
      candidates: compactMatches.map((m) => m.docketId),
      message: `Multiple possible parent dockets matched (${compactMatches
        .map((m) => m.docketId)
        .join(", ")}). Scan rejected to prevent misassignment.`,
    };
  }

  // Check malformed suffix against a known supported-vendor parent prefix
  const supportedMalformed = malformedPrefixMatches
    .filter((m) => isMultiBoxVendor(m.entry.record.courier))
    .sort((a, b) => b.entry.upperId.length - a.entry.upperId.length);

  if (supportedMalformed.length > 0) {
    const best = supportedMalformed[0].entry;
    const expectedBoxes = Number(best.record.allowedBoxes) || 0;
    return {
      ok: false,
      code: "INVALID_BARCODE_FORMAT",
      parentDocketId: best.docketId,
      vendor: best.record.courier || "Others",
      scannedBarcode,
      expectedBoxes,
      message: `Invalid multi-box barcode format (${scannedBarcode}) for docket ${best.docketId}. Expected a 4-digit box sequence (0001–${String(
        Math.max(1, expectedBoxes)
      ).padStart(4, "0")}).`,
    };
  }

  // If barcode has a 4-digit numeric tail, report missing parent docket clearly
  if (scannedBarcode.length >= 5 && /\d{4}$/.test(scannedBarcode)) {
    return {
      ok: false,
      code: "PARENT_NOT_FOUND",
      scannedBarcode,
      message: `Parent docket not found in uploaded master data for barcode ${scannedBarcode}.`,
    };
  }

  return {
    ok: false,
    code: "INVALID_BARCODE_FORMAT",
    scannedBarcode,
    message: `Invalid barcode or Docket ID (${scannedBarcode}). Not found in active master data.`,
  };
}

/**
 * Atomically records a validated docket scan in Firestore using runTransaction.
 * Guarantees duplicate box protection across page reloads and concurrent multi-device scans
 * via deterministic per-box document IDs in `scan_logs`.
 */
export async function recordAtomicDocketScan({
  db,
  runTransaction,
  doc,
  collection,
  addDoc,
  match,
  scannedBy,
  existingScannedBoxes = new Set(),
  now = new Date(),
}) {
  if (!match || !match.ok) {
    return match || { ok: false, code: "INVALID_BARCODE_FORMAT", message: "Invalid scan match." };
  }

  const parentId = match.parentDocketId;
  const scannedBarcode = match.scannedBarcode;
  const ts = now instanceof Date ? now : new Date();
  const timestamp = ts.toLocaleString();

  if (match.matchType === "multibox") {
    const boxSeq = match.boxSequence;

    // Fast check against already-synced legacy or deterministic scan logs
    if (existingScannedBoxes && existingScannedBoxes.has(boxSeq)) {
      const scannedCount = existingScannedBoxes.size;
      const remainingBoxes = Math.max(0, match.expectedBoxes - scannedCount);
      return {
        ok: false,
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

    const logDocId = buildBoxScanDocId(parentId, boxSeq);

    return runTransaction(db, async (tx) => {
      const masterRef = doc(db, "dockets_master", parentId);
      const logRef = doc(db, "scan_logs", logDocId);

      const masterSnap = await tx.get(masterRef);
      if (!masterSnap.exists()) {
        return {
          ok: false,
          code: "PARENT_NOT_FOUND",
          parentDocketId: parentId,
          scannedBarcode,
          message: `Parent docket ${parentId} no longer exists in master data.`,
        };
      }

      const master = masterSnap.data() || {};
      const expectedBoxes = Number(master.allowedBoxes) || 0;
      const vendor = master.courier || match.vendor || "Others";

      if (!isMultiBoxVendor(vendor)) {
        return {
          ok: false,
          code: "UNSUPPORTED_VENDOR",
          parentDocketId: parentId,
          vendor,
          scannedBarcode,
          boxSequence: boxSeq,
          expectedBoxes,
          message: `Vendor "${vendor}" for docket ${parentId} does not support automatic multi-box barcodes.`,
        };
      }

      if (expectedBoxes <= 0 || boxSeq < 1 || boxSeq > expectedBoxes) {
        return {
          ok: false,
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
        matchType: "multibox",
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
        matchType: "multibox",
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

  // Exact docket scanning (Delhivery, Shadowfax, Others, or direct parent docket entry)
  if (match.expectedBoxes <= 0) {
    const payload = {
      timestamp,
      docketId: parentId,
      scannedBarcode,
      boxSequence: (existingScannedBoxes ? existingScannedBoxes.size : 0) + 1,
      expectedBoxes: 0,
      courier: match.vendor || "Others",
      customer: match.record?.customer || "N/A",
      boxNumber: `Box ${(existingScannedBoxes ? existingScannedBoxes.size : 0) + 1} of 0`,
      matchType: "exact",
      scannedBy: scannedBy || "Operator",
      createdAt: ts,
    };
    await addDoc(collection(db, "scan_logs"), payload);
    return {
      ok: true,
      matchType: "exact",
      parentDocketId: parentId,
      vendor: payload.courier,
      scannedBarcode,
      boxSequence: payload.boxSequence,
      expectedBoxes: 0,
      scannedCount: payload.boxSequence,
      remainingBoxes: 0,
      payload,
    };
  }

  return runTransaction(db, async (tx) => {
    const masterRef = doc(db, "dockets_master", parentId);
    const masterSnap = await tx.get(masterRef);
    if (!masterSnap.exists()) {
      return {
        ok: false,
        code: "PARENT_NOT_FOUND",
        parentDocketId: parentId,
        scannedBarcode,
        message: `Docket ${parentId} no longer exists in master data.`,
      };
    }

    const master = masterSnap.data() || {};
    const expectedBoxes = Number(master.allowedBoxes) || 0;
    const vendor = master.courier || match.vendor || "Others";

    if (expectedBoxes > 0 && existingScannedBoxes && existingScannedBoxes.size >= expectedBoxes) {
      return {
        ok: false,
        code: "LIMIT_REACHED",
        parentDocketId: parentId,
        vendor,
        scannedBarcode,
        expectedBoxes,
        scannedCount: expectedBoxes,
        remainingBoxes: 0,
        message: `Limit reached: all ${expectedBoxes} boxes for ${parentId} (${vendor}) have already been scanned.`,
      };
    }

    // Atomically claim the first available box slot in 1..expectedBoxes
    let chosenSlot = null;
    let chosenRef = null;
    for (let slot = 1; slot <= expectedBoxes; slot++) {
      if (existingScannedBoxes && existingScannedBoxes.has(slot)) continue;
      const slotRef = doc(db, "scan_logs", buildBoxScanDocId(parentId, slot));
      const slotSnap = await tx.get(slotRef);
      if (!slotSnap.exists()) {
        chosenSlot = slot;
        chosenRef = slotRef;
        break;
      }
    }

    if (chosenSlot == null) {
      return {
        ok: false,
        code: "LIMIT_REACHED",
        parentDocketId: parentId,
        vendor,
        scannedBarcode,
        expectedBoxes,
        scannedCount: expectedBoxes,
        remainingBoxes: 0,
        message: `Limit reached: all ${expectedBoxes} boxes for ${parentId} (${vendor}) have already been scanned.`,
      };
    }

    const payload = {
      timestamp,
      docketId: parentId,
      scannedBarcode,
      boxSequence: chosenSlot,
      expectedBoxes,
      courier: vendor,
      customer: master.customer || "N/A",
      boxNumber: `Box ${chosenSlot} of ${expectedBoxes}`,
      matchType: "exact",
      scannedBy: scannedBy || "Operator",
      createdAt: ts,
    };

    tx.set(chosenRef, payload);

    const nextSet = new Set(existingScannedBoxes || []);
    nextSet.add(chosenSlot);
    const scannedCount = Math.min(nextSet.size, expectedBoxes);
    const remainingBoxes = Math.max(0, expectedBoxes - scannedCount);

    return {
      ok: true,
      matchType: "exact",
      logDocId: buildBoxScanDocId(parentId, chosenSlot),
      parentDocketId: parentId,
      vendor,
      scannedBarcode,
      boxSequence: chosenSlot,
      expectedBoxes,
      scannedCount,
      remainingBoxes,
      payload,
    };
  });
}
