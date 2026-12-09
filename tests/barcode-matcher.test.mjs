import test from "node:test";
import assert from "node:assert/strict";
import {
  isMultiBoxVendor,
  matchDocketBarcode,
  buildBoxScanDocId,
  computeDocketScanStats,
  recordAtomicDocketScan,
} from "../barcode-matcher.js";

/**
 * In-memory Firestore transaction simulator implementing optimistic concurrency
 * with version checking and automatic transaction retries (mirrors real Firestore).
 */
function createMockFirestore(initialDocs = {}) {
  const store = new Map();
  const versions = new Map();
  let autoIdCounter = 1;

  for (const [key, val] of Object.entries(initialDocs)) {
    store.set(key, structuredClone(val));
    versions.set(key, 1);
  }

  const db = { store, versions };
  const doc = (_db, col, id) => ({ path: `${col}/${id}`, col, id });
  const collection = (_db, col) => ({ col });
  const addDoc = async (colRef, data) => {
    const id = `auto_${autoIdCounter++}`;
    const key = `${colRef.col}/${id}`;
    store.set(key, structuredClone(data));
    versions.set(key, (versions.get(key) || 0) + 1);
    return { id, path: key };
  };

  async function runTransaction(_db, updateFn) {
    for (let attempt = 0; attempt < 15; attempt++) {
      const readVersions = new Map();
      const pendingWrites = new Map();

      const tx = {
        async get(ref) {
          // Yield to event loop so concurrent callers genuinely interleave
          await new Promise((r) => setImmediate(r));
          const v = versions.get(ref.path) || 0;
          if (!readVersions.has(ref.path)) {
            readVersions.set(ref.path, v);
          }
          const exists = store.has(ref.path);
          const data = exists ? structuredClone(store.get(ref.path)) : undefined;
          return {
            exists: () => exists,
            data: () => data,
          };
        },
        set(ref, data) {
          pendingWrites.set(ref.path, structuredClone(data));
        },
      };

      const result = await updateFn(tx);

      // Atomic commit check: verify none of the read documents changed since tx.get
      let conflict = false;
      for (const [p, v] of readVersions.entries()) {
        if ((versions.get(p) || 0) !== v) {
          conflict = true;
          break;
        }
      }
      if (conflict) continue;

      for (const [p, data] of pendingWrites.entries()) {
        store.set(p, data);
        versions.set(p, (versions.get(p) || 0) + 1);
      }
      return result;
    }
    throw new Error("Transaction aborted after max retries");
  }

  function getLogs() {
    const out = [];
    for (const [k, v] of store.entries()) {
      if (k.startsWith("scan_logs/")) out.push(v);
    }
    return out;
  }

  return { db, doc, collection, addDoc, runTransaction, getLogs };
}

test("1. Safexpress multi-box recognition", () => {
  const master = {
    "123": { allowedBoxes: 5, courier: "Safexpress", customer: "Hub A" },
    "SX88": { allowedBoxes: 3, courier: "Safe Express", customer: "Hub B" },
  };

  const m1 = matchDocketBarcode("1230001", master);
  assert.equal(m1.ok, true);
  assert.equal(m1.matchType, "multibox");
  assert.equal(m1.parentDocketId, "123");
  assert.equal(m1.boxSequence, 1);
  assert.equal(m1.expectedBoxes, 5);
  assert.equal(m1.vendor, "Safexpress");
  assert.equal(m1.scannedBarcode, "1230001");

  const m2 = matchDocketBarcode("sx880003", master);
  assert.equal(m2.ok, true);
  assert.equal(m2.parentDocketId, "SX88");
  assert.equal(m2.boxSequence, 3);
  assert.equal(m2.expectedBoxes, 3);
});

test("2. BlueDart multi-box recognition (handles casing and spacing)", () => {
  const master = {
    "BD900": { allowedBoxes: 4, courier: "BlueDart", customer: "Retail" },
    "7741": { allowedBoxes: 2, courier: "Bluedart", customer: "Retail" },
    "9910": { allowedBoxes: 3, courier: "Blue Dart", customer: "Retail" },
  };

  const r1 = matchDocketBarcode("BD9000002", master);
  assert.equal(r1.ok, true);
  assert.equal(r1.matchType, "multibox");
  assert.equal(r1.parentDocketId, "BD900");
  assert.equal(r1.boxSequence, 2);
  assert.equal(r1.expectedBoxes, 4);
  assert.equal(r1.vendor, "BlueDart");

  const r2 = matchDocketBarcode("77410002", master);
  assert.equal(r2.ok, true);
  assert.equal(r2.parentDocketId, "7741");
  assert.equal(r2.boxSequence, 2);

  const r3 = matchDocketBarcode("99100001", master);
  assert.equal(r3.ok, true);
  assert.equal(r3.parentDocketId, "9910");
  assert.equal(r3.boxSequence, 1);

  assert.equal(isMultiBoxVendor("Safexpress"), true);
  assert.equal(isMultiBoxVendor("BlueDart"), true);
  assert.equal(isMultiBoxVendor("Delhivery"), false);
  assert.equal(isMultiBoxVendor("Shadowfax"), false);
});

test("3. All five box sequences track scanned (1..5) and remaining (4..0) against parent docket", async () => {
  const master = {
    "123": { allowedBoxes: 5, courier: "Safexpress", customer: "Flipkart Hub" },
  };
  const fs = createMockFirestore({ "dockets_master/123": master["123"] });
  const localBoxes = new Set();

  const stickers = ["1230001", "1230002", "1230003", "1230004", "1230005"];
  for (let i = 0; i < stickers.length; i++) {
    const match = matchDocketBarcode(stickers[i], master);
    assert.equal(match.ok, true);
    const res = await recordAtomicDocketScan({
      ...fs,
      match,
      scannedBy: "Operator A",
      existingScannedBoxes: localBoxes,
    });
    assert.equal(res.ok, true);
    localBoxes.add(res.boxSequence);
    assert.equal(res.parentDocketId, "123");
    assert.equal(res.scannedBarcode, stickers[i]);
    assert.equal(res.boxSequence, i + 1);
    assert.equal(res.scannedCount, i + 1);
    assert.equal(res.remainingBoxes, 5 - (i + 1));
    assert.equal(res.payload.docketId, "123");
    assert.equal(res.payload.boxNumber, `Box ${i + 1} of 5`);
  }

  const logs = fs.getLogs();
  assert.equal(logs.length, 5);
  const { scannedData, scannedBoxesByDocket } = computeDocketScanStats(logs);
  assert.equal(scannedData["123"], 5);
  assert.deepEqual([...scannedBoxesByDocket["123"]].sort((a, b) => a - b), [1, 2, 3, 4, 5]);
});

test("4. Duplicate scans blocked in memory AND across page reloads while allowing other sequences", async () => {
  const master = {
    "123": { allowedBoxes: 5, courier: "Safexpress", customer: "Hub" },
  };
  const fs = createMockFirestore({ "dockets_master/123": master["123"] });

  // Scan Box 1
  const m1 = matchDocketBarcode("1230001", master);
  const r1 = await recordAtomicDocketScan({ ...fs, match: m1, scannedBy: "Op1", existingScannedBoxes: new Set() });
  assert.equal(r1.ok, true);

  // Duplicate scan with empty local memory (simulates full page reload / second device)
  const rDupReload = await recordAtomicDocketScan({ ...fs, match: m1, scannedBy: "Op1", existingScannedBoxes: new Set() });
  assert.equal(rDupReload.ok, false);
  assert.equal(rDupReload.code, "DUPLICATE_BOX");
  assert.match(rDupReload.message, /Box 1 already scanned/i);
  assert.equal(fs.getLogs().length, 1);

  // Duplicate scan with populated local cache
  const rDupCached = await recordAtomicDocketScan({ ...fs, match: m1, scannedBy: "Op1", existingScannedBoxes: new Set([1]) });
  assert.equal(rDupCached.ok, false);
  assert.equal(rDupCached.code, "DUPLICATE_BOX");
  assert.equal(fs.getLogs().length, 1);

  // Scanning Box 2 still succeeds and counts separately
  const m2 = matchDocketBarcode("1230002", master);
  const r2 = await recordAtomicDocketScan({ ...fs, match: m2, scannedBy: "Op1", existingScannedBoxes: new Set([1]) });
  assert.equal(r2.ok, true);
  assert.equal(r2.boxSequence, 2);
  assert.equal(r2.scannedCount, 2);
  assert.equal(r2.remainingBoxes, 3);
  assert.equal(fs.getLogs().length, 2);
});

test("5. Invalid sequence (0000, exceeds expected count, and malformed suffixes)", () => {
  const master = {
    "123": { allowedBoxes: 5, courier: "Safexpress" },
    "BD50": { allowedBoxes: 2, courier: "BlueDart" },
  };

  const zero = matchDocketBarcode("1230000", master);
  assert.equal(zero.ok, false);
  assert.equal(zero.code, "INVALID_SEQUENCE_ZERO");

  const exceed = matchDocketBarcode("1230006", master);
  assert.equal(exceed.ok, false);
  assert.equal(exceed.code, "SEQUENCE_EXCEEDS_EXPECTED");

  const exceedBd = matchDocketBarcode("BD500003", master);
  assert.equal(exceedBd.ok, false);
  assert.equal(exceedBd.code, "SEQUENCE_EXCEEDS_EXPECTED");

  const threeDigit = matchDocketBarcode("123001", master);
  assert.equal(threeDigit.ok, false);
  assert.equal(threeDigit.code, "INVALID_BARCODE_FORMAT");

  const fiveDigit = matchDocketBarcode("12300001", master);
  assert.equal(fiveDigit.ok, false);
  assert.equal(fiveDigit.code, "INVALID_BARCODE_FORMAT");

  const alphaSuffix = matchDocketBarcode("12300A1", master);
  assert.equal(alphaSuffix.ok, false);
  assert.equal(alphaSuffix.code, "INVALID_BARCODE_FORMAT");
});

test("6. Unknown parent docket rejected without misassignment", () => {
  const master = {
    "123": { allowedBoxes: 5, courier: "Safexpress" },
  };

  const missingParent = matchDocketBarcode("9990001", master);
  assert.equal(missingParent.ok, false);
  assert.equal(missingParent.code, "PARENT_NOT_FOUND");

  const unknownRaw = matchDocketBarcode("ABC", master);
  assert.equal(unknownRaw.ok, false);
  assert.equal(unknownRaw.code, "INVALID_BARCODE_FORMAT");
});

test("7. Variable-length docket numbers resolve accurately", () => {
  const master = {
    "7": { allowedBoxes: 3, courier: "Safexpress" },
    "45": { allowedBoxes: 2, courier: "BlueDart" },
    "9876543210": { allowedBoxes: 12, courier: "Safexpress" },
    "BD-DEL-2026-0091": { allowedBoxes: 10, courier: "BlueDart" },
  };

  const r1 = matchDocketBarcode("70002", master);
  assert.equal(r1.ok, true);
  assert.equal(r1.parentDocketId, "7");
  assert.equal(r1.boxSequence, 2);

  const r2 = matchDocketBarcode("450001", master);
  assert.equal(r2.ok, true);
  assert.equal(r2.parentDocketId, "45");
  assert.equal(r2.boxSequence, 1);

  const r3 = matchDocketBarcode("98765432100012", master);
  assert.equal(r3.ok, true);
  assert.equal(r3.parentDocketId, "9876543210");
  assert.equal(r3.boxSequence, 12);

  const r4 = matchDocketBarcode("BD-DEL-2026-00910009", master);
  assert.equal(r4.ok, true);
  assert.equal(r4.parentDocketId, "BD-DEL-2026-0091");
  assert.equal(r4.boxSequence, 9);
});

test("8. Prefix collisions and ambiguous multiple parent matches", () => {
  // Overlapping prefixes: "12", "123", "1230", plus exact docket "1230001"
  const master = {
    "12": { allowedBoxes: 5, courier: "Safexpress" },
    "123": { allowedBoxes: 5, courier: "Safexpress" },
    "1230": { allowedBoxes: 5, courier: "BlueDart" },
  };

  // "120001" -> only "12" has 4-digit suffix "0001"
  const a = matchDocketBarcode("120001", master);
  assert.equal(a.ok, true);
  assert.equal(a.parentDocketId, "12");
  assert.equal(a.boxSequence, 1);

  // "1230001" -> "12" has 5-digit suffix (skip), "1230" has 3-digit suffix (skip), only "123" has 4-digit suffix "0001"
  const b = matchDocketBarcode("1230001", master);
  assert.equal(b.ok, true);
  assert.equal(b.parentDocketId, "123");
  assert.equal(b.boxSequence, 1);

  // "12300001" -> only "1230" has 4-digit suffix "0001"
  const c = matchDocketBarcode("12300001", master);
  assert.equal(c.ok, true);
  assert.equal(c.parentDocketId, "1230");
  assert.equal(c.boxSequence, 1);
  assert.equal(c.vendor, "BlueDart");

  // Exact docket number ALWAYS wins over multi-box prefix interpretation
  const masterWithExact = {
    "123": { allowedBoxes: 5, courier: "Safexpress" },
    "1230001": { allowedBoxes: 2, courier: "Delhivery" },
  };
  const exactWin = matchDocketBarcode("1230001", masterWithExact);
  assert.equal(exactWin.ok, true);
  assert.equal(exactWin.matchType, "exact");
  assert.equal(exactWin.parentDocketId, "1230001");
  assert.equal(exactWin.vendor, "Delhivery");

  // Ambiguous multiple parent matches (e.g. separator/case collisions) are rejected
  const ambiguousMaster = {
    "SX-100": { allowedBoxes: 5, courier: "Safexpress" },
    "SX 100": { allowedBoxes: 5, courier: "BlueDart" },
  };
  const ambig1 = matchDocketBarcode("SX1000001", ambiguousMaster);
  assert.equal(ambig1.ok, false);
  assert.equal(ambig1.code, "AMBIGUOUS_PARENT");

  const dupArrayMaster = [
    { docketId: "123", allowedBoxes: 5, courier: "Safexpress" },
    { docketId: "123", allowedBoxes: 5, courier: "BlueDart" },
  ];
  const ambig2 = matchDocketBarcode("1230001", dupArrayMaster);
  assert.equal(ambig2.ok, false);
  assert.equal(ambig2.code, "AMBIGUOUS_PARENT");
});

test("9. Concurrent scans from two devices (atomic Firestore transaction protection)", async () => {
  const master = {
    "123": { allowedBoxes: 5, courier: "Safexpress", customer: "Hub" },
    "DLV1": { allowedBoxes: 1, courier: "Delhivery", customer: "Hub" },
  };
  const fs = createMockFirestore({
    "dockets_master/123": master["123"],
    "dockets_master/DLV1": master["DLV1"],
  });

  // Race A: Device 1 and Device 2 scan the EXACT SAME sticker 1230001 at the exact same time
  const mBox1 = matchDocketBarcode("1230001", master);
  const [dev1, dev2] = await Promise.all([
    recordAtomicDocketScan({ ...fs, match: mBox1, scannedBy: "Device 1", existingScannedBoxes: new Set() }),
    recordAtomicDocketScan({ ...fs, match: mBox1, scannedBy: "Device 2", existingScannedBoxes: new Set() }),
  ]);

  const winners = [dev1, dev2].filter((r) => r.ok);
  const losers = [dev1, dev2].filter((r) => !r.ok);
  assert.equal(winners.length, 1, "Exactly one device must succeed");
  assert.equal(losers.length, 1, "Second concurrent device must be blocked");
  assert.equal(losers[0].code, "DUPLICATE_BOX");
  assert.match(losers[0].message, /Box 1 already scanned/i);
  assert.equal(fs.getLogs().filter((l) => l.docketId === "123").length, 1);

  // Race B: Device 1 scans 1230002 while Device 2 scans 1230003 concurrently -> BOTH must succeed
  const mBox2 = matchDocketBarcode("1230002", master);
  const mBox3 = matchDocketBarcode("1230003", master);
  const [rBox2, rBox3] = await Promise.all([
    recordAtomicDocketScan({ ...fs, match: mBox2, scannedBy: "Device 1", existingScannedBoxes: new Set([1]) }),
    recordAtomicDocketScan({ ...fs, match: mBox3, scannedBy: "Device 2", existingScannedBoxes: new Set([1]) }),
  ]);
  assert.equal(rBox2.ok, true);
  assert.equal(rBox3.ok, true);
  const stats = computeDocketScanStats(fs.getLogs());
  assert.equal(stats.scannedData["123"], 3);

  // Race C: Two devices concurrently scan a 1-box exact Delhivery docket -> exactly 1 succeeds, 1 hits LIMIT_REACHED
  const mExact = matchDocketBarcode("DLV1", master);
  const [ex1, ex2] = await Promise.all([
    recordAtomicDocketScan({ ...fs, match: mExact, scannedBy: "Device 1", existingScannedBoxes: new Set() }),
    recordAtomicDocketScan({ ...fs, match: mExact, scannedBy: "Device 2", existingScannedBoxes: new Set() }),
  ]);
  assert.equal([ex1, ex2].filter((r) => r.ok).length, 1);
  assert.equal([ex1, ex2].filter((r) => !r.ok && r.code === "LIMIT_REACHED").length, 1);
  assert.equal(fs.getLogs().filter((l) => l.docketId === "DLV1").length, 1);
});

test("10. Existing normal docket scanning for other vendors preserved & multi-box rejected for unsupported vendors", async () => {
  const master = {
    "DLV100": { allowedBoxes: 3, courier: "Delhivery", customer: "Zone North" },
    "SFX55": { allowedBoxes: 2, courier: "Shadowfax", customer: "Zone South" },
    "OTH9": { allowedBoxes: 1, courier: "Others", customer: "Zone East" },
  };

  // Multi-box sticker format must be rejected for Delhivery, Shadowfax, Others
  for (const [sticker, expectedVendor] of [
    ["DLV1000001", "Delhivery"],
    ["SFX550001", "Shadowfax"],
    ["OTH90001", "Others"],
  ]) {
    const res = matchDocketBarcode(sticker, master);
    assert.equal(res.ok, false);
    assert.equal(res.code, "UNSUPPORTED_VENDOR");
    assert.equal(res.vendor, expectedVendor);
  }

  // Exact docket scanning continues to work normally for Delhivery
  const fs = createMockFirestore({ "dockets_master/DLV100": master["DLV100"] });
  const localBoxes = new Set();
  for (let i = 1; i <= 3; i++) {
    const m = matchDocketBarcode("DLV100", master);
    assert.equal(m.ok, true);
    assert.equal(m.matchType, "exact");
    const r = await recordAtomicDocketScan({ ...fs, match: m, scannedBy: "Op", existingScannedBoxes: localBoxes });
    assert.equal(r.ok, true);
    localBoxes.add(r.boxSequence);
    assert.equal(r.boxSequence, i);
    assert.equal(r.remainingBoxes, 3 - i);
  }

  // 4th exact scan hits limit
  const mOver = matchDocketBarcode("DLV100", master);
  const rOver = await recordAtomicDocketScan({ ...fs, match: mOver, scannedBy: "Op", existingScannedBoxes: localBoxes });
  assert.equal(rOver.ok, false);
  assert.equal(rOver.code, "LIMIT_REACHED");
  assert.equal(buildBoxScanDocId("123", 1), "123__BOX_0001");
});
