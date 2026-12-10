// PDF Validation, Properties, Font Inventory, Accessibility Audit (PDF/UA checks),
// and LCS Document Diff / Visual Diff Engine.

import { validatePdfHeader } from './pdf-shared.js';

// Inspect PDF version, page dimension consistency, embedded fonts, and PDF/UA accessibility indicators
export async function inspectPdfValidationAndAccessibility(pdfLib, buffer) {
  const hdr = validatePdfHeader(buffer);
  if (!hdr.ok) throw new Error(hdr.error);

  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const { PDFName, PDFDict } = pdfLib;
  const pages = doc.getPages();

  // 1. Page dimension distribution
  const sizeCounts = new Map();
  let landscapeCount = 0;
  let portraitCount = 0;
  pages.forEach((p) => {
    const { width, height } = p.getSize();
    const key = `${Math.round(width)}×${Math.round(height)} pt`;
    sizeCounts.set(key, (sizeCounts.get(key) || 0) + 1);
    if (width > height) landscapeCount++;
    else portraitCount++;
  });
  const uniqueSizes = Array.from(sizeCounts.entries()).map(([dim, count]) => ({ dim, count }));

  // 2. Font inventory & structural tag / annotation / form-label inspection
  const fontMap = new Map();
  let figureTagsTotal = 0;
  let figureTagsWithAlt = 0;
  let tableTagsTotal = 0;
  let tableHeaderTags = 0;
  const headingLevels = [];
  let linkAnnotsTotal = 0;
  let linkAnnotsWithDesc = 0;
  let formWidgetsTotal = 0;
  let formWidgetsWithTooltip = 0;

  try {
    for (const [, obj] of doc.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFDict)) continue;
      const type = obj.get(PDFName.of('Type'));
      if (type && String(type) === '/Font') {
        const baseFont = obj.get(PDFName.of('BaseFont'));
        const sub = obj.get(PDFName.of('Subtype'));
        const name = baseFont ? String(baseFont).replace(/^\//, '') : 'UnnamedFont';
        const subtype = sub ? String(sub).replace(/^\//, '') : 'Font';
        let embedded = false;
        const fd = obj.lookup(PDFName.of('FontDescriptor'));
        if (fd && typeof fd.get === 'function') {
          embedded = Boolean(
            fd.get(PDFName.of('FontFile')) ||
            fd.get(PDFName.of('FontFile2')) ||
            fd.get(PDFName.of('FontFile3'))
          );
        }
        if (!fontMap.has(name)) fontMap.set(name, { name, subtype, embedded });
      }
      // Inspect structure tags (/Figure, /Table, /TH, /H1..H6)
      const sTag = obj.get(PDFName.of('S'));
      const sStr = sTag ? String(sTag) : '';
      if (sStr === '/Figure') {
        figureTagsTotal++;
        if (obj.get(PDFName.of('Alt'))) figureTagsWithAlt++;
      } else if (sStr === '/Table') {
        tableTagsTotal++;
      } else if (sStr === '/TH') {
        tableHeaderTags++;
      } else if (/^\/H([1-6])$/.test(sStr)) {
        headingLevels.push(Number(sStr.slice(2)));
      }
      // Inspect link annotations for accessible /Contents or /Alt
      const subtype = obj.get(PDFName.of('Subtype'));
      if (subtype && String(subtype) === '/Link') {
        linkAnnotsTotal++;
        if (obj.get(PDFName.of('Contents')) || obj.get(PDFName.of('Alt'))) linkAnnotsWithDesc++;
      }
      // Inspect AcroForm fields for accessible /TU tooltips
      if (obj.get(PDFName.of('FT')) && obj.get(PDFName.of('T'))) {
        formWidgetsTotal++;
        if (obj.get(PDFName.of('TU'))) formWidgetsWithTooltip++;
      }
    }
  } catch {}

  const fonts = Array.from(fontMap.values());
  const unembeddedFonts = fonts.filter((f) => !f.embedded);

  // Check heading level skips (e.g., H1 -> H3)
  let headingSkips = 0;
  for (let i = 1; i < headingLevels.length; i++) {
    if (headingLevels[i] > headingLevels[i - 1] + 1) headingSkips++;
  }

  // 3. Comprehensive Accessibility & Preflight Checks (NOT a formal PDF/UA certification)
  const catalog = doc.catalog;
  const hasStructTree = Boolean(catalog.get(PDFName.of('StructTreeRoot')));
  const markInfo = catalog.lookup(PDFName.of('MarkInfo'));
  const isMarked = Boolean(markInfo && typeof markInfo.get === 'function' && String(markInfo.get(PDFName.of('Marked'))) === 'true');
  const langObj = catalog.lookup(PDFName.of('Lang'));
  const language = langObj?.decodeText ? langObj.decodeText() : (langObj?.asString ? langObj.asString() : '');
  const title = doc.getTitle() || '';
  const author = doc.getAuthor() || '';
  const subject = doc.getSubject() || '';
  const vp = catalog.lookup(PDFName.of('ViewerPreferences'));
  const displayDocTitle = Boolean(vp && typeof vp.get === 'function' && String(vp.get(PDFName.of('DisplayDocTitle'))) === 'true');
  const hasOutlines = Boolean(catalog.get(PDFName.of('Outlines')));

  // Core 5 checks preserved in `accessibility.checks` + extended 12-check `preflightChecks`
  const checks = [
    {
      id: 'tagged',
      label: 'Tagged PDF Structure (/StructTreeRoot)',
      status: hasStructTree && isMarked ? 'pass' : hasStructTree ? 'warn' : 'fail',
      detail: hasStructTree && isMarked
        ? 'Document includes logical structure tree and Marked=true.'
        : hasStructTree
          ? 'Structure tree exists, but /MarkInfo /Marked is not set to true.'
          : 'Not a Tagged PDF. Screen readers must guess reading order.',
      fix: 'Export from source authoring app (Word/InDesign/LibreOffice) with "Tagged PDF" enabled.',
    },
    {
      id: 'lang',
      label: 'Document Language (/Lang)',
      status: language ? 'pass' : 'fail',
      detail: language ? `Language declared as "${language}".` : 'No primary document language set on catalog.',
      fix: 'Set BCP-47 catalog language (e.g. "en-US") in document properties/authoring tool.',
    },
    {
      id: 'title',
      label: 'Document Title & Window Display',
      status: title && displayDocTitle ? 'pass' : title ? 'warn' : 'fail',
      detail: title
        ? (displayDocTitle ? `Title "${title}" set with DisplayDocTitle enabled.` : `Title "${title}" is set, but DisplayDocTitle viewer preference is off.`)
        : 'Document Title metadata is empty.',
      fix: 'Set a clear Document Title in Metadata Studio and enable DisplayDocTitle.',
    },
    {
      id: 'bookmarks',
      label: 'Navigation Bookmarks (/Outlines)',
      status: hasOutlines ? 'pass' : (pages.length <= 3 ? 'pass' : 'warn'),
      detail: hasOutlines
        ? 'Document contains navigation bookmarks/outline.'
        : (pages.length <= 3 ? 'Short document (≤3 pages); bookmarks optional.' : `${pages.length}-page document has no outline bookmarks.`),
      fix: 'Add section bookmarks for documents longer than 3 pages.',
    },
    {
      id: 'alt_text',
      label: 'Figure Alt-Text Coverage',
      status: figureTagsTotal === 0 ? (hasStructTree ? 'pass' : 'warn') : (figureTagsWithAlt === figureTagsTotal ? 'pass' : 'fail'),
      detail: figureTagsTotal === 0
        ? (hasStructTree ? 'No untagged Figure elements found.' : 'Untagged document — figure alt-text cannot be verified structurally.')
        : `${figureTagsWithAlt} of ${figureTagsTotal} Figure structure tag(s) include /Alt descriptions.`,
      fix: 'Add descriptive /Alt text to every informational image and mark decorative graphics as Artifacts.',
    },
  ];

  const preflightChecks = [
    ...checks,
    {
      id: 'headings',
      label: 'Heading Hierarchy (/H1–/H6)',
      status: !hasStructTree ? 'warn' : (headingLevels.length === 0 ? 'warn' : (headingSkips === 0 ? 'pass' : 'fail')),
      detail: !hasStructTree
        ? 'Document is untagged; heading hierarchy cannot be verified.'
        : (headingLevels.length === 0
          ? 'No heading structure tags (/H1–/H6) detected.'
          : (headingSkips === 0 ? `${headingLevels.length} heading tag(s) with logical nesting.` : `${headingSkips} skipped heading level(s) detected (e.g., H1 -> H3).`)),
      fix: 'Use sequential heading levels (H1 -> H2 -> H3) without skipping levels.',
    },
    {
      id: 'tables',
      label: 'Table Header Structure (/Table & /TH)',
      status: tableTagsTotal === 0 ? 'manual' : (tableHeaderTags > 0 ? 'pass' : 'fail'),
      detail: tableTagsTotal === 0
        ? 'No /Table tags detected. Manually verify whether visual tables exist without semantic table tags.'
        : `${tableTagsTotal} table(s) detected with ${tableHeaderTags} /TH header cell tag(s).`,
      fix: 'Tag data tables with /Table, /TR, /TH (headers), and /TD (data cells).',
    },
    {
      id: 'form_labels',
      label: 'Form Field Accessible Labels (/TU)',
      status: formWidgetsTotal === 0 ? 'pass' : (formWidgetsWithTooltip === formWidgetsTotal ? 'pass' : 'fail'),
      detail: formWidgetsTotal === 0
        ? 'No interactive AcroForm fields present.'
        : `${formWidgetsWithTooltip} of ${formWidgetsTotal} form field(s) have accessible /TU tooltips.`,
      fix: 'Add descriptive Tooltips (/TU) to all interactive fields in Forms Studio.',
    },
    {
      id: 'link_desc',
      label: 'Link Descriptions (/Link /Contents)',
      status: linkAnnotsTotal === 0 ? 'pass' : (linkAnnotsWithDesc === linkAnnotsTotal ? 'pass' : 'warn'),
      detail: linkAnnotsTotal === 0
        ? 'No clickable /Link annotations present.'
        : `${linkAnnotsWithDesc} of ${linkAnnotsTotal} link annotation(s) provide explicit /Contents or /Alt text.`,
      fix: 'Ensure hyperlinks have meaningful anchor text or explicit /Alt descriptions.',
    },
    {
      id: 'fonts',
      label: 'Font Embedding & Portability',
      status: fonts.length === 0 ? 'warn' : (unembeddedFonts.length === 0 ? 'pass' : 'warn'),
      detail: fonts.length === 0
        ? 'No font resources detected (document may be scanned/raster-only).'
        : (unembeddedFonts.length === 0
          ? `All ${fonts.length} font(s) are embedded for reliable cross-device rendering.`
          : `${unembeddedFonts.length} of ${fonts.length} font(s) are unembedded (${unembeddedFonts.slice(0, 3).map((f) => f.name).join(', ')}).`),
      fix: 'Embed all non-standard fonts when exporting PDFs for print or archival.',
    },
    {
      id: 'metadata',
      label: 'Document Metadata Completeness',
      status: title && author ? 'pass' : (title || author || subject ? 'warn' : 'fail'),
      detail: `Title: ${title ? 'Present' : 'Missing'} · Author: ${author ? 'Present' : 'Missing'} · Subject: ${subject ? 'Present' : 'Missing'}.`,
      fix: 'Populate Title, Author, and Subject in Metadata Studio for document discovery.',
    },
    {
      id: 'reading_order_contrast',
      label: 'Reading Order & Visual Color Contrast',
      status: 'manual',
      detail: 'Logical reading order across multi-column layouts and WCAG 4.5:1 foreground/background text contrast require human visual & screen-reader verification.',
      fix: 'Inspect reading flow with a screen reader (NVDA/VoiceOver) and verify text-to-background contrast ≥ 4.5:1.',
    },
  ];

  const grouped = {
    passed: preflightChecks.filter((c) => c.status === 'pass'),
    warnings: preflightChecks.filter((c) => c.status === 'warn'),
    failed: preflightChecks.filter((c) => c.status === 'fail'),
    manualReview: preflightChecks.filter((c) => c.status === 'manual'),
  };

  return {
    pdfVersion: hdr.version,
    byteLength: hdr.byteLength,
    pageCount: pages.length,
    isEncrypted: doc.isEncrypted,
    hasMixedPageSizes: uniqueSizes.length > 1,
    uniqueSizes,
    portraitCount,
    landscapeCount,
    fonts,
    accessibility: {
      isTagged: hasStructTree && isMarked,
      language,
      title,
      displayDocTitle,
      hasOutlines,
      figureTagsTotal,
      figureTagsWithAlt,
      tableTagsTotal,
      tableHeaderTags,
      headingCount: headingLevels.length,
      headingSkips,
      formWidgetsTotal,
      formWidgetsWithTooltip,
      linkAnnotsTotal,
      linkAnnotsWithDesc,
      checks,
      preflightChecks,
      grouped,
      certificationNote: 'Automated structural preflight inspection only — this does NOT constitute formal PDF/UA or WCAG certification.',
    },
  };
}

// Proper Longest Common Subsequence (LCS) line diff for accurate order-preserving PDF text comparison
// Classifies consecutive del+add pairs as 'mod' (modified) alongside 'add', 'del', and 'same'
export function comparePdfTextLines(textA, textB) {
  const a = String(textA || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const b = String(textB || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

  const MAX = 450;
  const la = a.slice(0, MAX);
  const lb = b.slice(0, MAX);
  const m = la.length;
  const n = lb.length;

  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (la[i] === lb[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
    }
  }

  const rawOps = [];
  let i = 0, j = 0, added = 0, removed = 0, unchanged = 0;
  while (i < m && j < n) {
    if (la[i] === lb[j]) {
      rawOps.push({ type: 'same', text: la[i] });
      unchanged++;
      i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawOps.push({ type: 'del', text: la[i] });
      removed++;
      i++;
    } else {
      rawOps.push({ type: 'add', text: lb[j] });
      added++;
      j++;
    }
  }
  while (i < m) { rawOps.push({ type: 'del', text: la[i++] }); removed++; }
  while (j < n) { rawOps.push({ type: 'add', text: lb[j++] }); added++; }

  // Identify adjacent del+add pairs as modified entries for richer Compare Studio summary
  let modified = 0;
  const categorizedOps = [];
  for (let k = 0; k < rawOps.length; k++) {
    if (rawOps[k].type === 'del' && rawOps[k + 1]?.type === 'add') {
      categorizedOps.push({ type: 'mod', before: rawOps[k].text, after: rawOps[k + 1].text });
      modified++;
      k++;
    } else {
      categorizedOps.push(rawOps[k]);
    }
  }

  return { ops: rawOps, categorizedOps, added, removed, modified, unchanged, isIdentical: added === 0 && removed === 0 };
}

// Compute pixel difference count + RGBA heatmap overlay (highlights differences in crimson)
export function computeVisualDiffRgba(rgbaA, rgbaB, width, height, threshold = 32) {
  const pxCount = width * height;
  const out = new Uint8ClampedArray(pxCount * 4);
  let diffPixels = 0;
  for (let i = 0; i < pxCount * 4; i += 4) {
    const dr = Math.abs(rgbaA[i] - rgbaB[i]);
    const dg = Math.abs(rgbaA[i + 1] - rgbaB[i + 1]);
    const db = Math.abs(rgbaA[i + 2] - rgbaB[i + 2]);
    if (dr + dg + db > threshold) {
      diffPixels++;
      out[i] = 220;
      out[i + 1] = 38;
      out[i + 2] = 38;
      out[i + 3] = 235;
    } else {
      const gray = Math.round(0.299 * rgbaA[i] + 0.587 * rgbaA[i + 1] + 0.114 * rgbaA[i + 2]);
      const faded = Math.min(255, Math.round(gray * 0.45 + 140));
      out[i] = faded;
      out[i + 1] = faded;
      out[i + 2] = faded;
      out[i + 3] = 255;
    }
  }
  const diffPercent = pxCount > 0 ? Number(((diffPixels / pxCount) * 100).toFixed(2)) : 0;
  return { rgba: out, diffPixels, totalPixels: pxCount, diffPercent };
}

// Build an exportable Markdown comparison report clearly separating Text vs Visual Rendering differences
export function buildComparisonReportMarkdown(report = {}) {
  const lines = [
    `# PDF Comparison Report`,
    ``,
    `- **Document A (Baseline):** ${report.nameA || 'Document A'} (${report.pagesA || 0} pages)`,
    `- **Document B (Revised):** ${report.nameB || 'Document B'} (${report.pagesB || 0} pages)`,
    `- **Generated:** ${new Date().toISOString()}`,
    ``,
    `> **Note:** Text differences measure extracted PDF text-layer changes (Added / Deleted / Modified). Visual differences measure rendered pixel changes (layout, images, fonts, colors) independently.`,
    ``,
    `## Page-by-Page Summary`,
    ``,
    `| Page | Text Status | Added | Removed | Modified | Visual Pixel Diff % |`,
    `| ---: | :--- | ---: | ---: | ---: | ---: |`,
  ];
  for (const pg of (report.pages || [])) {
    const status = pg.textIdentical ? 'Identical' : 'Changed';
    lines.push(`| ${pg.pageNumber} | ${status} | +${pg.added || 0} | -${pg.removed || 0} | ~${pg.modified || 0} | ${pg.visualDiffPct != null ? pg.visualDiffPct + '%' : 'N/A'} |`);
  }
  for (const pg of (report.pages || [])) {
    if (pg.textIdentical && (!pg.visualDiffPct || pg.visualDiffPct === 0)) continue;
    lines.push('', `### Page ${pg.pageNumber}`, '');
    if (pg.visualDiffPct != null) lines.push(`- **Visual Rendering Difference:** ${pg.visualDiffPct}% pixels changed`);
    if (Array.isArray(pg.categorizedOps)) {
      const diffs = pg.categorizedOps.filter((o) => o.type !== 'same').slice(0, 60);
      if (!diffs.length) {
        lines.push('- **Text Layer:** Identical (difference is visual/layout only)');
      } else {
        for (const op of diffs) {
          if (op.type === 'mod') lines.push(`- **MODIFIED:** \`${op.before}\` → \`${op.after}\``);
          else if (op.type === 'add') lines.push(`- **ADDED:** \`${op.text}\``);
          else if (op.type === 'del') lines.push(`- **DELETED:** \`${op.text}\``);
        }
      }
    }
  }
  return lines.join('\n');
}

