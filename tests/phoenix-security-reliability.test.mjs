import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  neutralizeCsvCell,
  formatCsvCell,
  buildSafeCsv,
  splitCsv,
  isSafeFirestoreDocId,
  safeFirestoreDocId,
  validateCsvUploadFile,
  validateCsvTextContent,
  analyzeCsvImportRows,
  sanitizeHtmlFragment,
  redactSensitive,
  createOpsDiagnostics,
  inspectFileMagicBytes,
  sanitizeSvgContent,
  validateZipSafety,
  sanitizeDownloadFilename,
} from "../ops-utils.js";
import { getSavedTheme } from "../theme.js";
import * as XLSX from "../tools/xlsx-engine.js";
import {
  jsonToCsvText,
  csvToXlsxBytes,
  xlsxToCsvText,
  buildStandaloneHtmlDocument,
} from "../tools/converter-logic.js";
import { buildIntelligenceCsv } from "../tools/pdf/pdf-intelligence-engine.js";
import {
  matchDocketBarcode,
  isMultiBoxVendor,
  normalizeVendorKey,
  recordAtomicDocketScan,
} from "../barcode-matcher.js";
import {
  ADSENSE_CONFIG,
  isValidPublisherId,
  isPathEligibleForAds,
  isAdSenseActive,
} from "../adsense-config.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ============================================================================
// 1. CSV FORMULA INJECTION PROTECTION
// ============================================================================
test("neutralizeCsvCell blocks Excel/Sheets formula payloads while preserving pure negative numbers", () => {
  assert.equal(neutralizeCsvCell("=SUM(A1:A5)"), "'=SUM(A1:A5)");
  assert.equal(neutralizeCsvCell("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
  assert.equal(neutralizeCsvCell("-cmd|' /C calc'!A0"), "'-cmd|' /C calc'!A0");
  assert.equal(neutralizeCsvCell("@SUM(1+1)*cmd"), "'@SUM(1+1)*cmd");
  assert.equal(neutralizeCsvCell("\t=1+1"), "'\t=1+1");
  assert.equal(neutralizeCsvCell("\r+2+2"), "'\r+2+2");
  assert.equal(neutralizeCsvCell("  =HYPERLINK(\"http://evil\")"), "'  =HYPERLINK(\"http://evil\")");

  // Pure finite negative numbers remain uncorrupted
  assert.equal(neutralizeCsvCell("-42"), "-42");
  assert.equal(neutralizeCsvCell("-12.75"), "-12.75");
  assert.equal(neutralizeCsvCell("SF1001"), "SF1001");
  assert.equal(neutralizeCsvCell(""), "");
});

test("buildSafeCsv, jsonToCsvText, xlsxToCsvText, and buildIntelligenceCsv all neutralize formulas", () => {
  const safeCsv = buildSafeCsv(["Docket", "Note"], [["123", "=HYPERLINK(\"http://bad\")"], ["456", "+1+1"]]);
  assert.match(safeCsv, /"'=HYPERLINK\(""http:\/\/bad""\)"/);
  assert.match(safeCsv, /"'\+1\+1"/);

  const jsonCsv = jsonToCsvText([{ id: "1", note: "=2+2" }, { id: "2", note: "@SUM(A1)" }]);
  assert.match(jsonCsv, /'=2\+2/);
  assert.match(jsonCsv, /'@SUM\(A1\)/);

  const wbBytes = csvToXlsxBytes(XLSX, "ColA,ColB\n1,=cmd|' /C calc'!A0\n2,Normal", "Sheet1");
  const fromXlsx = xlsxToCsvText(XLSX, wbBytes.buffer);
  assert.match(fromXlsx, /'=cmd/);

  const intelCsv = buildIntelligenceCsv([
    { id: "p1", category: "email", label: "Email", value: "=EVIL()", pageNumber: 1, snippet: "+ALERT" },
  ]);
  assert.match(intelCsv, /"'=EVIL\(\)"/);
  assert.match(intelCsv, /"'\+ALERT"/);
});

// ============================================================================
// 2. SAFE FIRESTORE DOCUMENT ID MAPPING & SLASH-ID PRESERVATION
// ============================================================================
test("safeFirestoreDocId preserves standard IDs unchanged and safely encodes slash/reserved IDs", () => {
  assert.equal(isSafeFirestoreDocId("123"), true);
  assert.equal(safeFirestoreDocId("123"), "123");
  assert.equal(safeFirestoreDocId("DLV-9001"), "DLV-9001");
  assert.equal(safeFirestoreDocId("SF_2026_001"), "SF_2026_001");

  const slashId = safeFirestoreDocId("SF/2026/01");
  assert.equal(slashId.includes("/"), false);
  assert.equal(slashId.startsWith("enc__"), true);
  assert.equal(slashId, safeFirestoreDocId("SF/2026/01"), "mapping must be deterministic");

  assert.equal(safeFirestoreDocId(".").includes("."), false);
  assert.equal(safeFirestoreDocId("..").includes("."), false);
  assert.equal(safeFirestoreDocId("__reserved__").startsWith("enc__"), true);
  assert.notEqual(safeFirestoreDocId("enc__raw"), "enc__raw", "prevents collision with literal enc__ prefix");

  const longId = "A/".repeat(450);
  const mappedLong = safeFirestoreDocId(longId);
  assert.equal(mappedLong.includes("/"), false);
  assert.ok(Buffer.byteLength(mappedLong, "utf8") <= 700);
});

test("CSV upload validation rejects empty, oversized, disallowed extensions, and binary payloads", () => {
  assert.equal(validateCsvUploadFile(null).ok, false);
  assert.equal(validateCsvUploadFile({ name: "empty.csv", size: 0 }).ok, false);
  assert.equal(validateCsvUploadFile({ name: "huge.csv", size: 20 * 1024 * 1024 }).ok, false);
  assert.equal(validateCsvUploadFile({ name: "sheet.xlsx", size: 1024 }).ok, false);
  assert.equal(validateCsvUploadFile({ name: "doc.pdf", size: 1024 }).ok, false);
  assert.equal(validateCsvUploadFile({ name: "valid.csv", size: 512 }).ok, true);

  assert.equal(validateCsvTextContent("").ok, false);
  assert.equal(validateCsvTextContent("PK\x03\x04binaryzip").ok, false);
  assert.equal(validateCsvTextContent("%PDF-1.7\n").ok, false);
  assert.equal(validateCsvTextContent("col1,col2\n\u0000bad").ok, false);
  assert.equal(validateCsvTextContent("Docket ID,Vendor,Box Count\n123,Safexpress,5").ok, true);
});

test("analyzeCsvImportRows deduplicates in-CSV rows and never overwrites existing records", () => {
  const parsed = [
    { docketId: "SF/01", allowedBoxes: 3 },
    { docketId: "SF/01", allowedBoxes: 9 }, // duplicate in CSV
    { docketId: "EXIST-1", allowedBoxes: 5 }, // already exists in Firestore
    { docketId: "NEW-2", allowedBoxes: 2 },
    { docketId: "", allowedBoxes: 1 }, // invalid
  ];
  const res = analyzeCsvImportRows(parsed, ["EXIST-1"], { keyField: "docketId", invalidCount: 1 });
  assert.equal(res.accepted.length, 2);
  assert.deepEqual(res.accepted.map((r) => r.docketId), ["SF/01", "NEW-2"]);
  assert.equal(res.accepted[0].allowedBoxes, 3, "first occurrence wins");
  assert.equal(res.duplicatesInFile, 1);
  assert.equal(res.existingSkipped, 1);
  assert.equal(res.invalidCount, 2);
  assert.match(res.summaryText, /2 accepted/);
  assert.match(res.summaryText, /1 duplicate in CSV/);
  assert.match(res.summaryText, /1 existing kept unchanged/);
  assert.match(res.summaryText, /2 invalid/);
});

// ============================================================================
// 3. HTML SANITIZATION (MARKDOWN & DOCX EXPORTS)
// ============================================================================
test("sanitizeHtmlFragment & buildStandaloneHtmlDocument strip XSS vectors while preserving formatting", () => {
  const dirty = [
    "<h1>Report</h1>",
    "<script>alert('xss')</script>",
    "<img src=\"x\" onerror=\"alert(1)\">",
    "<a href=\"javascript:alert(2)\">Click</a>",
    "<a href=\"&#106;avascript:alert(3)\">Obfuscated</a>",
    "<iframe src=\"https://evil.test\"></iframe>",
    "<svg onload=\"alert(4)\"><circle/></svg>",
    "<a href=\"https://example.com/docs\" target=\"_blank\" onclick=\"steal()\">Safe Link</a>",
    "<table><tr><th>Item</th></tr><tr><td>Box 1</td></tr></table>",
  ].join("");

  const clean = sanitizeHtmlFragment(dirty);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /onerror/i);
  assert.doesNotMatch(clean, /onclick/i);
  assert.doesNotMatch(clean, /javascript:/i);
  assert.doesNotMatch(clean, /<iframe/i);
  assert.doesNotMatch(clean, /<svg/i);
  assert.match(clean, /<h1>Report<\/h1>/);
  assert.match(clean, /href="https:\/\/example\.com\/docs"/);
  assert.match(clean, /rel="noopener noreferrer"/);
  assert.match(clean, /<table><tr><th>Item<\/th><\/tr><tr><td>Box 1<\/td><\/tr><\/table>/);

  const fullDoc = buildStandaloneHtmlDocument(dirty, "My <script>Doc");
  assert.doesNotMatch(fullDoc, /<script>/i);
  assert.doesNotMatch(fullDoc, /onerror=/i);
});

// ============================================================================
// 4. ZERO-CVE OOXML (.XLSX) ENGINE
// ============================================================================
test("Zero-CVE xlsx-engine round-trips sheets, escapes XML entities, blocks prototype pollution & rejects legacy .xls", () => {
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet([
    ["Docket", "Vendor", "Boxes", "Notes"],
    ["SF/100", "Safexpress & Co", 5, "Fragile <top> \"A\""],
    ["DLV-200", "Delhivery", 2, true],
  ]);
  XLSX.utils.book_append_sheet(wb, ws1, "Manifest:2026/01");
  assert.equal(wb.SheetNames[0].includes(":"), false);
  assert.equal(wb.SheetNames[0].includes("/"), false);

  const bytes = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  assert.equal(bytes[0], 0x50); // PK zip header
  assert.equal(bytes[1], 0x4b);

  const parsed = XLSX.read(bytes, { type: "array" });
  assert.equal(parsed.SheetNames.length, 1);
  const aoa = XLSX.utils.sheet_to_json(parsed.Sheets[parsed.SheetNames[0]], { header: 1, defval: "" });
  assert.deepEqual(aoa[0], ["Docket", "Vendor", "Boxes", "Notes"]);
  assert.equal(aoa[1][0], "SF/100");
  assert.equal(aoa[1][1], "Safexpress & Co");
  assert.equal(aoa[1][2], 5);
  assert.equal(aoa[1][3], 'Fragile <top> "A"');
  assert.equal(aoa[2][3], true);

  // Prototype pollution guard
  const ppWs = XLSX.utils.aoa_to_sheet([
    ["__proto__", "constructor", "normal"],
    ["bad", "bad2", "good"],
  ]);
  const objs = XLSX.utils.sheet_to_json(ppWs);
  assert.equal(({}).polluted, undefined);
  assert.equal(objs[0].normal, "good");

  // Legacy OLE2 .xls header is rejected cleanly with clear guidance
  const ole2 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  assert.throws(() => XLSX.read(ole2, { type: "array" }), /Legacy binary \.xls/i);
});

// ============================================================================
// 5. ADMIN DIAGNOSTICS REDACTION
// ============================================================================
test("redactSensitive and createOpsDiagnostics strip PII/tokens/keys and cap ring buffer", () => {
  const red = redactSensitive("User admin@company.com failed with Bearer abc123.def_456 key=AIzaSyAbcdefghijklmnop123456 password=MySecret99");
  assert.doesNotMatch(red, /admin@company\.com/);
  assert.doesNotMatch(red, /abc123\.def_456/);
  assert.doesNotMatch(red, /AIzaSy/);
  assert.doesNotMatch(red, /MySecret99/);

  const diag = createOpsDiagnostics(3);
  for (let i = 0; i < 5; i++) diag.record("test", `Event ${i} for op@test.io`);
  const entries = diag.getEntries();
  assert.equal(entries.length, 3);
  assert.doesNotMatch(entries[0].message, /op@test\.io/);
});

// ============================================================================
// 6. CRITICAL DELHIVERY REGRESSION & NON-MODIFICATION VERIFICATION
// ============================================================================
test("CRITICAL: barcode-matcher.js is byte-for-byte untouched (SHA-256 unchanged)", () => {
  const buf = fs.readFileSync(path.join(ROOT, "barcode-matcher.js"));
  const hash = crypto.createHash("sha256").update(buf).digest("hex");
  assert.equal(
    hash,
    "d4453de9c091603299ffa665963abc36cef8526772fc744097d39594add89ff9",
    "barcode-matcher.js must remain byte-for-byte identical to protect Delhivery logic"
  );
});

test("CRITICAL Delhivery regression: vendor rules, DOCKET_ONLY, unmapped suffix rejection, and explicit boxBarcodes mapping", async () => {
  assert.equal(normalizeVendorKey("Delhivery"), "delhivery");
  assert.equal(isMultiBoxVendor("Delhivery"), false);
  assert.equal(isMultiBoxVendor("Delhivery Surface"), false);

  const master = {
    DLV100: {
      courier: "Delhivery",
      allowedBoxes: 2,
      boxBarcodes: ["DLVBOX-A1", "DLVBOX-A2"],
      documentBarcodes: ["DLV-INV-100"],
    },
    DLV200: {
      courier: "Delhivery",
      allowedBoxes: 3,
    },
  };

  // Scanning exact Delhivery docket number identifies docket only (never increments box count)
  const docketOnly = matchDocketBarcode("DLV100", master);
  assert.equal(docketOnly.classification, "DOCKET_ONLY");
  assert.equal(docketOnly.countIncrement, 0);

  // Scanning unmapped suffix DLV2000001 for Delhivery must NOT auto-match as a box
  const unmapped = matchDocketBarcode("DLV2000001", master);
  assert.equal(unmapped.ok, false);
  assert.equal(unmapped.countIncrement, 0);
  assert.ok(["UNKNOWN", "NEEDS_MAPPING"].includes(unmapped.classification) || unmapped.code === "NEEDS_MAPPING");

  // Document/invoice barcode never increments box count
  const inv = matchDocketBarcode("DLV-INV-100", master);
  assert.equal(inv.classification, "DOCUMENT");
  assert.equal(inv.countIncrement, 0);

  // Explicit verified boxBarcodes mapping works & detects duplicates
  const scanned = { DLV100: new Set() };
  const box1 = matchDocketBarcode("DLVBOX-A1", master, { existingScannedBoxes: scanned });
  assert.equal(box1.ok, true);
  assert.equal(box1.classification, "BOX");
  assert.equal(box1.boxSequence, 1);
  assert.equal(box1.countIncrement, 1);

  scanned.DLV100.add(1);
  const dup = matchDocketBarcode("DLVBOX-A1", master, { existingScannedBoxes: scanned });
  assert.equal(dup.ok, false);
  assert.equal(dup.classification, "DUPLICATE");
  assert.equal(dup.countIncrement, 0);

  // Safe slash-ID wrapper works seamlessly with untouched recordAtomicDocketScan
  const slashMaster = { "SF/2026/01": { courier: "Safexpress", allowedBoxes: 2 } };
  const slashMatch = matchDocketBarcode("SF/2026/010001", slashMaster);
  assert.equal(slashMatch.ok, true);
  assert.equal(slashMatch.parentDocketId, "SF/2026/01");

  const storedDocs = new Map([
    [safeFirestoreDocId("SF/2026/01"), { docketId: "SF/2026/01", courier: "Safexpress", allowedBoxes: 2, scannedBoxes: [] }],
  ]);
  const storedLogs = new Map();
  const fakeDoc = (_db, col, id) => ({ col, id });
  const safeMasterDoc = (dbArg, colName, id) =>
    colName === "dockets_master" ? fakeDoc(dbArg, colName, safeFirestoreDocId(id)) : fakeDoc(dbArg, colName, id);
  const fakeRunTx = async (_db, fn) => {
    const tx = {
      async get(ref) {
        const store = ref.col === "scan_logs" ? storedLogs : storedDocs;
        const data = store.get(ref.id);
        return { exists: () => Boolean(data), data: () => data };
      },
      update(ref, patch) {
        const store = ref.col === "scan_logs" ? storedLogs : storedDocs;
        store.set(ref.id, { ...store.get(ref.id), ...patch });
      },
      set(ref, patch) {
        const store = ref.col === "scan_logs" ? storedLogs : storedDocs;
        store.set(ref.id, { ...store.get(ref.id), ...patch });
      },
    };
    return fn(tx);
  };
  const atomicRes = await recordAtomicDocketScan({
    db: {},
    runTransaction: fakeRunTx,
    doc: safeMasterDoc,
    match: slashMatch,
    scannedBy: "Tester",
    existingScannedBoxes: new Set(),
  });
  assert.equal(atomicRes.ok, true);
  assert.equal(atomicRes.parentDocketId, "SF/2026/01");
  assert.equal(storedLogs.size, 1);
  const writtenLog = [...storedLogs.values()][0];
  assert.equal(writtenLog.docketId, "SF/2026/01");
  assert.equal(writtenLog.boxSequence, 1);

  // Re-scanning the exact same box on a slash-ID docket must be rejected atomically as DUPLICATE
  const dupAtomicRes = await recordAtomicDocketScan({
    db: {},
    runTransaction: fakeRunTx,
    doc: safeMasterDoc,
    match: slashMatch,
    scannedBy: "Tester",
    existingScannedBoxes: new Set([1]),
  });
  assert.equal(dupAtomicRes.ok, false);
  assert.equal(dupAtomicRes.classification, "DUPLICATE");
  assert.equal(storedLogs.size, 1);
});

// ============================================================================
// 7. REPOSITORY SECURITY & CONFIG VERIFICATION
// ============================================================================
test("Security configuration checks: package.json, server.js, firestore.rules, reports.html, recall.html", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.dependencies.xlsx, undefined, "vulnerable xlsx package must be removed");
  assert.ok(pkg.dependencies.fflate, "fflate must be declared in package.json");

  const serverSrc = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");
  assert.match(serverSrc, /'firestore\.rules'/);
  assert.match(serverSrc, /originals/i);

  const rulesSrc = fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8");
  assert.match(rulesSrc, /function isAdmin\(\)/);
  assert.match(rulesSrc, /allow delete: if isAdmin\(\)/);

  const reportsSrc = fs.readFileSync(path.join(ROOT, "reports.html"), "utf8");
  assert.match(reportsSrc, /import\(["']\.\/auth\.js["']\)/);
  assert.match(reportsSrc, /guard\(\)/);

  const recallSrc = fs.readFileSync(path.join(ROOT, "recall.html"), "utf8");
  assert.match(recallSrc, /raw\.includes\("delhivery"\)/, "Recall Delhivery normalization preserved");
  assert.match(recallSrc, /if \(!IS_ADMIN\)/, "Recall deleteActiveBatch enforces IS_ADMIN");

  // Confirm splitCsv handles quoted commas cleanly
  assert.deepEqual(splitCsv('"A,1","B""2",C'), ["A,1", 'B"2', "C"]);
  assert.equal(formatCsvCell("=1+1"), "'=1+1");
});

// ============================================================================
// 8. ADSENSE POLICY COMPLIANCE, PUBLIC/PRIVATE SEPARATION & SEO INTEGRITY
// ============================================================================
test("AdSense configuration is disabled by default with no fake publisher ID and strict page isolation", () => {
  assert.equal(ADSENSE_CONFIG.enabled, false, "AdSense must remain disabled until official approval");
  assert.equal(ADSENSE_CONFIG.publisherId, "", "No fake or placeholder publisherId allowed");
  assert.equal(isValidPublisherId(""), false);
  assert.equal(isValidPublisherId("ca-pub-0000"), false);
  assert.equal(isValidPublisherId("ca-pub-1234567890123456"), true);

  // Eligible public informational pages
  for (const p of [
    "/",
    "/home.html",
    "/tools.html",
    "/faq.html",
    "/guides/docket-scanning.html",
    "/guides/recall-segregation.html",
    "/guides/qr-barcode-guide.html",
    "/guides/pdf-tools-guide.html",
    "/guides/file-converter-guide.html",
    "/guides/warehouse-barcode-errors.html",
  ]) {
    assert.equal(isPathEligibleForAds(p), true, `${p} should be allowlisted for post-approval ads`);
    assert.equal(isAdSenseActive(p), false, `${p} must not activate ads before approval`);
  }

  // Strictly blocked operational, auth, legal, and interactive tool pages
  for (const p of [
    "/index.html",
    "/login.html",
    "/recall.html",
    "/reports.html",
    "/qr-tools.html",
    "/pdf-tools.html",
    "/file-converter.html",
    "/about.html",
    "/contact.html",
    "/privacy.html",
    "/terms.html",
  ]) {
    assert.equal(isPathEligibleForAds(p), false, `${p} must NEVER be eligible for ads`);
    assert.equal(isAdSenseActive(p), false);
  }
});

test("Private operational pages carry noindex/nofollow and zero ad scripts; ads.txt & sitemap.xml contain no fake IDs or private routes", () => {
  for (const priv of ["index.html", "login.html", "recall.html", "reports.html"]) {
    const html = fs.readFileSync(path.join(ROOT, priv), "utf8");
    assert.match(html, /<meta\s+name="robots"\s+content="noindex,\s*nofollow"/i, `${priv} must have noindex, nofollow`);
    assert.doesNotMatch(html, /adsbygoogle|adsense-config/i, `${priv} must contain zero ad scripts`);
  }

  for (const tool of ["qr-tools.html", "pdf-tools.html", "file-converter.html"]) {
    const html = fs.readFileSync(path.join(ROOT, tool), "utf8");
    assert.doesNotMatch(html, /adsbygoogle|adsense-config/i, `${tool} workspace must remain ad-free`);
    assert.match(html, /rel="canonical"/i, `${tool} must declare a canonical URL`);
  }

  const adsTxt = fs.readFileSync(path.join(ROOT, "ads.txt"), "utf8");
  assert.doesNotMatch(adsTxt, /^\s*google\.com\s*,\s*pub-\d+/m, "ads.txt must not contain an active fake publisher ID");

  const sitemap = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  assert.match(sitemap, /<loc>https:\/\/recall-segrigate-new\.ai\.studio\/<\/loc>/);
  assert.match(sitemap, /guides\/docket-scanning\.html/);
  assert.doesNotMatch(sitemap, /\/(index|login|recall|reports)\.html/, "sitemap.xml must exclude private operational pages");

  const serverSrc = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");
  assert.match(serverSrc, /normalized === '\/' \? 'home\.html'/, "root / must serve public home.html while preserving /index.html");
});

// ============================================================================
// 9. ULTIMATE UPGRADE SECURITY, THEME & PROTECTED-FILE INTEGRITY
// ============================================================================
test("inspectFileMagicBytes detects true formats, blocks executables, and catches spoofed extensions", () => {
  // Valid signatures
  assert.equal(inspectFileMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]), "doc.pdf").ok, true);
  assert.equal(inspectFileMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "img.png").ok, true);
  assert.equal(inspectFileMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "photo.jpg").ok, true);
  assert.equal(inspectFileMagicBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]), "pack.zip").ok, true);
  assert.equal(inspectFileMagicBytes(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>'), "icon.svg").ok, true);

  // Blocked native executables disguised as safe files
  const peExe = inspectFileMagicBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]), "fake.png");
  assert.equal(peExe.ok, false);
  assert.equal(peExe.detected, "executable");

  const elfBin = inspectFileMagicBytes(new Uint8Array([0x7f, 0x45, 0x4c, 0x46]), "payload.pdf");
  assert.equal(elfBin.ok, false);
  assert.equal(elfBin.detected, "executable");

  // Spoofed HTML disguised as PNG
  const htmlAsPng = inspectFileMagicBytes(Buffer.from("<!doctype html><script>alert(1)</script>"), "banner.png");
  assert.equal(htmlAsPng.ok, false);
  assert.equal(htmlAsPng.spoofed, true);

  // PDF disguised as PNG
  const pdfAsPng = inspectFileMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), "scan.png");
  assert.equal(pdfAsPng.ok, false);
  assert.equal(pdfAsPng.spoofed, true);

  // HTML disguised as PDF
  const htmlAsPdf = inspectFileMagicBytes(Buffer.from("<html><body>bad</body></html>"), "invoice.pdf");
  assert.equal(htmlAsPdf.ok, false);
  assert.equal(htmlAsPdf.spoofed, true);

  // Legacy OLE2 .xls masquerading as .xlsx
  const oleAsXlsx = inspectFileMagicBytes(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), "sheet.xlsx");
  assert.equal(oleAsXlsx.ok, false);
  assert.equal(oleAsXlsx.spoofed, true);

  // Empty upload rejected
  assert.equal(inspectFileMagicBytes(new Uint8Array([]), "empty.pdf").ok, false);
});

test("sanitizeSvgContent strips active scripts, foreignObject, event handlers, and unsafe hrefs", () => {
  const dirtySvg = [
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">',
    "<script>alert('xss')</script>",
    '<foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(2)"/></body></foreignObject>',
    '<a href="javascript:alert(3)"><rect width="10" height="10" onclick="steal()"/></a>',
    '<image xlink:href="https://evil.example/track.png" width="10" height="10"/>',
    '<rect x="2" y="2" width="20" height="20" fill="#0f766e"/>',
    "</svg>",
  ].join("");

  const clean = sanitizeSvgContent(dirtySvg);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /<foreignObject/i);
  assert.doesNotMatch(clean, /\bonload\s*=/i);
  assert.doesNotMatch(clean, /\bonclick\s*=/i);
  assert.doesNotMatch(clean, /javascript:/i);
  assert.doesNotMatch(clean, /https:\/\/evil\.example/i);
  assert.match(clean, /<rect x="2" y="2" width="20" height="20" fill="#0f766e"\/>/);
});

test("validateZipSafety blocks Zip-Slip paths, excessive entry counts, oversized totals, and ZIP bombs", () => {
  const safe = validateZipSafety([
    { name: "docs/readme.txt", uncompressedSize: 1024, compressedSize: 512 },
    { name: "images/box.png", uncompressedSize: 20480, compressedSize: 18000 },
  ]);
  assert.equal(safe.ok, true);
  assert.equal(safe.fileCount, 2);

  assert.equal(validateZipSafety([{ name: "../../etc/passwd", uncompressedSize: 100, compressedSize: 50 }]).ok, false);
  assert.equal(validateZipSafety([{ name: "/abs/secret.txt", uncompressedSize: 100, compressedSize: 50 }]).ok, false);
  assert.equal(validateZipSafety([{ name: "C:\\Windows\\evil.dll", uncompressedSize: 100, compressedSize: 50 }]).ok, false);

  const tooMany = Array.from({ length: 501 }, (_, i) => ({ name: `f${i}.txt`, uncompressedSize: 10, compressedSize: 10 }));
  assert.equal(validateZipSafety(tooMany).ok, false);

  const tooBig = validateZipSafety([{ name: "huge.bin", uncompressedSize: 300 * 1024 * 1024, compressedSize: 100 * 1024 * 1024 }]);
  assert.equal(tooBig.ok, false);

  const zipBomb = validateZipSafety([{ name: "bomb.txt", uncompressedSize: 50 * 1024 * 1024, compressedSize: 50 * 1024 }]);
  assert.equal(zipBomb.ok, false);
});

test("sanitizeDownloadFilename removes traversal, unsafe characters, and Windows reserved device names", () => {
  assert.equal(sanitizeDownloadFilename("../../evil/file:name*.csv"), "evil_file_name_.csv");
  assert.equal(sanitizeDownloadFilename("CON.txt", "safe.txt"), "safe.txt");
  assert.equal(sanitizeDownloadFilename("NUL", "fallback.bin"), "fallback.bin");
  assert.equal(sanitizeDownloadFilename("report_2026-04.xlsx"), "report_2026-04.xlsx");
  assert.equal(sanitizeDownloadFilename("   \u0000  ", "default.csv"), "default.csv");
});

test("theme.js defaults cleanly in Node and is wired across all 21 HTML pages", () => {
  assert.equal(getSavedTheme(), "light");
  const allHtmlPages = [
    "home.html",
    "operations-hub.html",
    "tools.html",
    "about.html",
    "contact.html",
    "privacy.html",
    "terms.html",
    "faq.html",
    "guides/docket-scanning.html",
    "guides/recall-segregation.html",
    "guides/qr-barcode-guide.html",
    "guides/pdf-tools-guide.html",
    "guides/file-converter-guide.html",
    "guides/warehouse-barcode-errors.html",
    "index.html",
    "login.html",
    "recall.html",
    "reports.html",
    "qr-tools.html",
    "pdf-tools.html",
    "file-converter.html",
  ];
  for (const rel of allHtmlPages) {
    const html = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.match(html, /<script\s+type="module"\s+src="\/theme\.js"><\/script>/i, `${rel} must load /theme.js`);
  }
});

test("CRITICAL: All 4 protected operational/auth/security files remain byte-for-byte unchanged", () => {
  const expectedHashes = {
    "barcode-matcher.js": "d4453de9c091603299ffa665963abc36cef8526772fc744097d39594add89ff9",
    "auth.js": "b652aa01b43c196d1449841431fe0f64781b50b974c9b6f8c211060898ac4f62",
    "auth-core.js": "d290a9a77399e874d3931e91ef98a8ec8f4c50cdedc3f6ea58a1257b305573ad",
    "firestore.rules": "f06e10d12c3a1ed8be6817ae45b0a865bc822c31bc705b8630fd86082727b06c",
  };
  for (const [rel, expected] of Object.entries(expectedHashes)) {
    const actual = crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, rel))).digest("hex");
    assert.equal(actual, expected, `${rel} SHA-256 hash mismatch — protected file must not be modified`);
  }
});

test("No payment gateways, subscriptions, or paid runtime dependencies introduced", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const allDeps = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }).join(" ");
  assert.doesNotMatch(allDeps, /\b(stripe|razorpay|paypal|paddle|lemonsqueezy)\b/i);
  assert.equal(ADSENSE_CONFIG.enabled, false);
});

// ============================================================================
// 10. OPS WORKSPACE IDENTITY, OPERATIONS HUB ISOLATION & PRIVACY SEPARATION
// ============================================================================
test("Operations Hub is strictly public, privacy-isolated from Recall Segregation, and transparently labeled", () => {
  const hubHtml = fs.readFileSync(path.join(ROOT, "operations-hub.html"), "utf8");
  assert.match(hubHtml, /<title>[^<]*Operations Hub[^<]*Ops Workspace<\/title>/i);
  assert.match(hubHtml, /rel="canonical"[^>]+operations-hub\.html/i);
  assert.match(hubHtml, /<script\s+type="module"\s+src="\/theme\.js"><\/script>/i);

  // Must remain completely isolated from private Recall records, Firebase, internal RO data, and ads
  assert.doesNotMatch(hubHtml, /adsbygoogle|adsense-config/i, "Operations Hub must remain ad-free");
  assert.doesNotMatch(hubHtml, /firebasejs|firestore|dockets_master|recall_batches/i, "Operations Hub must not load Firebase or private collections");
  assert.doesNotMatch(hubHtml, /href="\/recall\.html"|href="\/reports\.html"/i, "Operations Hub must not expose private recall or reports links");
  assert.doesNotMatch(hubHtml, /\b(XpressBees|Shadowfax|RO ID)\b/i, "Operations Hub must not expose internal recall buckets or RO IDs");

  // Must transparently separate implemented capabilities from planned roadmap modules
  assert.match(hubHtml, /Implemented/i);
  assert.match(hubHtml, /Planned/i);
  assert.match(hubHtml, /\/assets\/images\/ops-hub-hero\.jpg/);
  assert.equal(fs.existsSync(path.join(ROOT, "assets/images/ops-hub-hero.jpg")), true, "Operations Hub hero image asset must exist");
});

test("Public Ops Workspace pages share unified branding, link to Operations Hub, and never expose /recall.html in header/footer", () => {
  const publicPages = [
    "home.html",
    "operations-hub.html",
    "tools.html",
    "about.html",
    "contact.html",
    "privacy.html",
    "terms.html",
    "faq.html",
    "guides/docket-scanning.html",
    "guides/recall-segregation.html",
    "guides/qr-barcode-guide.html",
    "guides/pdf-tools-guide.html",
    "guides/file-converter-guide.html",
    "guides/warehouse-barcode-errors.html",
  ];

  for (const rel of publicPages) {
    const html = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.match(html, /Ops Workspace/, `${rel} must carry Ops Workspace brand`);
    assert.match(html, /href="\/operations-hub\.html"/, `${rel} must link to /operations-hub.html`);

    const headerMatch = html.match(/<header\s+class="pub-header"[\s\S]*?<\/header>/i);
    const footerMatch = html.match(/<footer\s+class="pub-footer"[\s\S]*?<\/footer>/i);
    assert.ok(headerMatch, `${rel} must include unified pub-header`);
    assert.ok(footerMatch, `${rel} must include unified pub-footer`);
    assert.doesNotMatch(headerMatch[0], /\/recall\.html|\/reports\.html/i, `${rel} header must not expose private recall/reports links`);
    assert.doesNotMatch(footerMatch[0], /\/recall\.html|\/reports\.html/i, `${rel} footer must not expose private recall/reports links`);
  }

  const sitemap = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  assert.match(sitemap, /<loc>https:\/\/recall-segrigate-new\.ai\.studio\/operations-hub\.html<\/loc>/);
  assert.doesNotMatch(sitemap, /\/(index|login|recall|reports)\.html/);
});



