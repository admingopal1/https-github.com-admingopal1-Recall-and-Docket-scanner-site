// PDF Conversion Engine:
// - PDF -> DOCX (headings, lists, paragraphs, page breaks, recoverable embedded images)
// - PDF -> XLSX (coordinate-aligned table clustering + numeric coercion)
// - PDF -> PPTX (native OpenXML .pptx presentation archive via JSZip)
// - XLSX -> PDF & PPTX -> PDF (true slide ordering, tables, PNG/JPEG images, transparent unsupported notices)

import { toWinAnsiSafe } from './pdf-shared.js';

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function coerceNumericCell(text) {
  const s = String(text ?? '').trim();
  if (!s) return '';
  if (/^-?\d{1,3}(?:,\d{3})*(?:\.\d+)?$/.test(s) || /^-?\d+(?:\.\d+)?$/.test(s)) {
    const n = Number(s.replace(/,/g, ''));
    if (Number.isFinite(n)) return n;
  }
  return s;
}

// Group PDF.js textContent items into coordinate-aligned structured table rows by Y/X clustering
export function tableRowsFromTextItems(items = [], yTolerance = 4, opts = {}) {
  const parseNumbers = Boolean(opts.parseNumbers);
  const positioned = items
    .filter((it) => it && typeof it.str === 'string' && it.str.trim() !== '' && Array.isArray(it.transform))
    .map((it) => ({
      str: it.str.trim(),
      x: Number(it.transform[4]) || 0,
      y: Number(it.transform[5]) || 0,
      w: Number(it.width) || Math.max(4, it.str.trim().length * 5),
      h: Math.abs(Number(it.height) || Number(it.transform[3]) || Number(it.transform[0]) || 10),
    }));
  if (!positioned.length) return [];

  positioned.sort((a, b) => (Math.abs(b.y - a.y) > yTolerance ? b.y - a.y : a.x - b.x));

  const lines = [];
  for (const item of positioned) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - item.y) <= yTolerance) {
      last.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }

  const rowCells = lines.map((ln) => {
    ln.items.sort((a, b) => a.x - b.x);
    const cells = [];
    for (const it of ln.items) {
      const prev = cells[cells.length - 1];
      const gap = prev ? it.x - (prev.x + prev.w) : 999;
      if (prev && gap < 14) {
        prev.text += ' ' + it.str;
        prev.w = Math.max(prev.w, it.x + it.w - prev.x);
      } else {
        cells.push({ x: it.x, w: it.w, text: it.str });
      }
    }
    return cells;
  });

  const allXs = rowCells.flatMap((r) => r.map((c) => c.x)).sort((a, b) => a - b);
  const anchors = [];
  const colClusterTolerance = Number(opts.colTolerance || 22);
  for (const x of allXs) {
    const lastA = anchors[anchors.length - 1];
    if (lastA && Math.abs(x - lastA.mean) <= colClusterTolerance) {
      lastA.sum += x;
      lastA.count++;
      lastA.mean = lastA.sum / lastA.count;
    } else {
      anchors.push({ sum: x, count: 1, mean: x });
    }
  }

  const useGridAlignment = anchors.length >= 2 && anchors.length <= 24 && rowCells.some((r) => r.length >= 2);
  if (!useGridAlignment) {
    return rowCells.map((cells) => cells.map((c) => (parseNumbers ? coerceNumericCell(c.text) : c.text)));
  }

  return rowCells.map((cells) => {
    const out = new Array(anchors.length).fill('');
    for (const cell of cells) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let a = 0; a < anchors.length; a++) {
        const d = Math.abs(cell.x - anchors[a].mean);
        if (d < bestDist) { bestDist = d; bestIdx = a; }
      }
      const val = parseNumbers ? coerceNumericCell(cell.text) : cell.text;
      if (out[bestIdx] === '') {
        out[bestIdx] = val;
      } else {
        out[bestIdx] = `${out[bestIdx]} ${cell.text}`;
      }
    }
    while (out.length > 1 && out[out.length - 1] === '') out.pop();
    return out;
  });
}

// Structure PDF.js text items into headings, list items, and merged paragraphs using font height & line spacing
export function extractStructuredBlocksFromPdfItems(items = []) {
  const positioned = items
    .filter((it) => it && typeof it.str === 'string' && it.str.trim() !== '' && Array.isArray(it.transform))
    .map((it) => ({
      str: it.str,
      x: Number(it.transform[4]) || 0,
      y: Number(it.transform[5]) || 0,
      h: Math.abs(Number(it.height) || Number(it.transform[3]) || Number(it.transform[0]) || 11),
      fontName: String(it.fontName || ''),
    }));
  if (!positioned.length) return [];

  const sizes = positioned.map((p) => Math.round(p.h * 2) / 2).sort((a, b) => a - b);
  const bodySize = sizes[Math.floor(sizes.length * 0.5)] || 11;

  positioned.sort((a, b) => (Math.abs(b.y - a.y) > 3.5 ? b.y - a.y : a.x - b.x));
  const lines = [];
  for (const it of positioned) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= Math.max(3.5, it.h * 0.4)) {
      last.parts.push(it);
      last.maxH = Math.max(last.maxH, it.h);
    } else {
      lines.push({ y: it.y, x: it.x, maxH: it.h, parts: [it] });
    }
  }

  const blocks = [];
  let prevY = null;
  for (const ln of lines) {
    ln.parts.sort((a, b) => a.x - b.x);
    const text = ln.parts.map((p) => p.str).join(' ').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const isBold = ln.parts.some((p) => /bold/i.test(p.fontName));
    const yGap = prevY !== null ? prevY - ln.y : 0;
    prevY = ln.y;

    let type = 'p';
    if (ln.maxH >= bodySize * 1.45 && text.length < 140) type = 'h1';
    else if (ln.maxH >= bodySize * 1.2 && text.length < 140) type = 'h2';
    else if (isBold && ln.maxH >= bodySize * 1.05 && text.length < 100 && !/[.,;]$/.test(text)) type = 'h3';
    else if (/^(?:[•\-\*\u2022]|\d+[.)])\s+/.test(text)) type = 'list';

    const prevBlk = blocks[blocks.length - 1];
    if (type === 'p' && prevBlk && prevBlk.type === 'p' && yGap > 0 && yGap < bodySize * 1.65 && !/[.:!?]$/.test(prevBlk.text)) {
      prevBlk.text += ' ' + text;
    } else {
      blocks.push({ type, text: type === 'list' ? text.replace(/^(?:[•\-\*\u2022])\s+/, '') : text });
    }
  }
  return blocks;
}

// Build a genuine .docx file from extracted PDF pages (supports structured { blocks, images } and plain string[])
export async function buildDocxFromPdfPages(docxLib, pagesInput, title = 'Converted PDF') {
  if (!pagesInput || !pagesInput.length) throw new Error('No page text available to build DOCX.');
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, PageBreak, ImageRun } = docxLib;
  const children = [
    new Paragraph({
      text: String(title || 'Converted Document'),
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 200 },
    }),
  ];

  pagesInput.forEach((pageEntry, idx) => {
    if (idx > 0) children.push(new Paragraph({ children: [new PageBreak()] }));

    if (typeof pageEntry === 'string') {
      children.push(
        new Paragraph({
          text: `Page ${idx + 1}`,
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 120, after: 100 },
        })
      );
      const lines = String(pageEntry || '').split(/\r?\n/);
      for (const ln of lines) {
        const trimmed = ln.trim();
        if (!trimmed) continue;
        children.push(
          new Paragraph({
            children: [new TextRun({ text: trimmed, size: 22 })],
            spacing: { after: 100 },
          })
        );
      }
      return;
    }

    const blocks = Array.isArray(pageEntry?.blocks) ? pageEntry.blocks : [];
    const images = Array.isArray(pageEntry?.images) ? pageEntry.images : [];

    for (const blk of blocks) {
      if (!blk?.text) continue;
      if (blk.type === 'h1') {
        children.push(new Paragraph({ text: blk.text, heading: HeadingLevel.HEADING_1, spacing: { before: 160, after: 120 } }));
      } else if (blk.type === 'h2') {
        children.push(new Paragraph({ text: blk.text, heading: HeadingLevel.HEADING_2, spacing: { before: 140, after: 100 } }));
      } else if (blk.type === 'h3') {
        children.push(new Paragraph({ text: blk.text, heading: HeadingLevel.HEADING_3, spacing: { before: 120, after: 80 } }));
      } else if (blk.type === 'list') {
        children.push(new Paragraph({ children: [new TextRun({ text: blk.text, size: 22 })], bullet: { level: 0 }, spacing: { after: 60 } }));
      } else {
        children.push(new Paragraph({ children: [new TextRun({ text: blk.text, size: 22 })], spacing: { after: 110 } }));
      }
    }

    if (ImageRun && images.length) {
      for (const im of images) {
        if (!im?.bytes?.byteLength) continue;
        const maxW = 460;
        const scale = Math.min(1, maxW / Math.max(1, im.width || 300));
        try {
          children.push(
            new Paragraph({
              children: [
                new ImageRun({
                  data: im.bytes,
                  type: im.type || 'png',
                  transformation: {
                    width: Math.max(24, Math.round((im.width || 300) * scale)),
                    height: Math.max(24, Math.round((im.height || 180) * scale)),
                  },
                }),
              ],
              spacing: { before: 100, after: 120 },
            })
          );
        } catch {}
      }
    }
  });

  const doc = new Document({ sections: [{ properties: {}, children }] });
  let bytes;
  if (typeof Packer.toUint8Array === 'function') {
    bytes = await Packer.toUint8Array(doc);
  } else if (typeof Packer.toBlob === 'function') {
    const blob = await Packer.toBlob(doc);
    bytes = new Uint8Array(await blob.arrayBuffer());
  } else {
    const buf = await Packer.toBuffer(doc);
    bytes = new Uint8Array(buf);
  }
  return new Uint8Array(bytes);
}

// Build a standards-compliant OpenXML .pptx presentation archive via JSZip (zero extra dependencies!)
// Supports structured pages: [{ title, blocks: [{ type, text }], imageBytes, imageMime }]
export async function buildPptxFromPdfPages(JSZip, pagesInput, deckTitle = 'Converted Presentation') {
  if (!pagesInput || !pagesInput.length) throw new Error('No pages provided to build PPTX.');
  const zip = new JSZip();
  const slideCount = pagesInput.length;

  const contentTypesOverrides = [
    `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`,
    `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>`,
    `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`,
  ];
  const presRels = [
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
  ];
  const sldIdList = [];

  for (let i = 0; i < slideCount; i++) {
    const num = i + 1;
    const rId = `rId${num + 1}`;
    const entry = pagesInput[i] || {};
    contentTypesOverrides.push(`<Override PartName="/ppt/slides/slide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
    presRels.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${num}.xml"/>`);
    sldIdList.push(`<p:sldId id="${255 + num}" r:id="${rId}"/>`);

    const blocks = Array.isArray(entry.blocks) ? entry.blocks : [];
    const headingBlk = blocks.find((b) => b.type === 'h1' || b.type === 'h2');
    const slideTitle = entry.title || headingBlk?.text || `Page ${num}`;
    const bodyBlocks = blocks.filter((b) => b !== headingBlk).slice(0, 14);
    const hasImg = Boolean(entry.imageBytes && entry.imageBytes.byteLength);

    const bodyParagraphsXml = (bodyBlocks.length ? bodyBlocks : [{ type: 'p', text: entry.fallbackText || '' }])
      .filter((b) => b.text)
      .map((b) => {
        const prefix = b.type === 'list' ? '• ' : '';
        const sz = b.type === 'h2' || b.type === 'h3' ? 1800 : 1400;
        const boldAttr = b.type === 'h2' || b.type === 'h3' ? ' b="1"' : '';
        return `<a:p><a:r><a:rPr lang="en-US" sz="${sz}"${boldAttr}/><a:t>${escXml(prefix + b.text)}</a:t></a:r></a:p>`;
      })
      .join('') || `<a:p><a:endParaRPr lang="en-US" sz="1400"/></a:p>`;

    const textCx = hasImg ? 5000000 : 8229600;
    let imgXml = '';
    const slideRels = [
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`,
    ];

    if (hasImg) {
      const ext = entry.imageMime === 'image/jpeg' ? 'jpg' : 'png';
      const mediaName = `slide_${num}.${ext}`;
      zip.file(`ppt/media/${mediaName}`, entry.imageBytes);
      slideRels.push(`<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`);
      imgXml =
        `<p:pic>` +
          `<p:nvPicPr><p:cNvPr id="4" name="Image ${num}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
          `<p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
          `<p:spPr><a:xfrm><a:off x="5650000" y="1350000"/><a:ext cx="3100000" cy="3400000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
        `</p:pic>`;
    }

    const slideXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
        `<p:cSld><p:spTree>` +
          `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
          `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
          `<p:sp>` +
            `<p:nvSpPr><p:cNvPr id="2" name="Title ${num}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
            `<p:spPr><a:xfrm><a:off x="457200" y="320000"/><a:ext cx="8229600" cy="780000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
            `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="2400" b="1"/><a:t>${escXml(slideTitle.slice(0, 120))}</a:t></a:r></a:p></p:txBody>` +
          `</p:sp>` +
          `<p:sp>` +
            `<p:nvSpPr><p:cNvPr id="3" name="Content ${num}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
            `<p:spPr><a:xfrm><a:off x="457200" y="1220000"/><a:ext cx="${textCx}" cy="3650000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
            `<p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${bodyParagraphsXml}</p:txBody>` +
          `</p:sp>` +
          imgXml +
        `</p:spTree></p:cSld>` +
      `</p:sld>`;

    zip.file(`ppt/slides/slide${num}.xml`, slideXml);
    zip.file(
      `ppt/slides/_rels/slide${num}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slideRels.join('')}</Relationships>`
    );
  }

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Default Extension="png" ContentType="image/png"/>` +
      `<Default Extension="jpg" ContentType="image/jpeg"/>` +
      contentTypesOverrides.join('') +
    `</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>` +
    `</Relationships>`
  );
  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
      `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
      `<p:sldIdLst>${sldIdList.join('')}</p:sldIdLst>` +
      `<p:sldSz cx="9144000" cy="5143500" type="screen16x9"/>` +
      `<p:notesSz cx="6858000" cy="9144000"/>` +
    `</p:presentation>`
  );
  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels.join('')}</Relationships>`
  );
  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
      `<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>` +
      `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
      `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>` +
    `</p:sldMaster>`
  );
  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>`
  );
  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">` +
      `<p:cSld name="${escXml(deckTitle)}"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>` +
    `</p:sldLayout>`
  );
  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`
  );

  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { bytes: new Uint8Array(bytes), slideCount };
}

export async function xlsxToPdfBytes(pdfLib, XLSX, arrayBuffer, title = 'Spreadsheet') {
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  if (!wb.SheetNames || !wb.SheetNames.length) throw new Error('Spreadsheet has no sheets.');

  const doc = await pdfLib.PDFDocument.create();
  doc.setTitle(toWinAnsiSafe(title));
  const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
  const bold = await doc.embedFont(pdfLib.StandardFonts.HelveticaBold);

  const pageW = 841.89;
  const pageH = 595.28;
  const margin = 32;
  const usableW = pageW - margin * 2;
  const rowH = 18;

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!rows.length) continue;

    const maxCols = Math.min(12, Math.max(1, ...rows.map((r) => (Array.isArray(r) ? r.length : 0))));
    const colW = usableW / maxCols;

    let page = doc.addPage([pageW, pageH]);
    let y = pageH - margin;

    const drawSheetHeader = () => {
      page.drawText(toWinAnsiSafe(`${title} — ${sheetName}`), { x: margin, y: y - 12, size: 12, font: bold, color: pdfLib.rgb(0.06, 0.09, 0.16) });
      y -= 24;
    };
    drawSheetHeader();

    rows.forEach((rawRow, rIdx) => {
      if (y - rowH < margin + 16) {
        page = doc.addPage([pageW, pageH]);
        y = pageH - margin;
        drawSheetHeader();
      }
      const isHeader = rIdx === 0;
      if (isHeader) {
        page.drawRectangle({ x: margin, y: y - rowH, width: usableW, height: rowH, color: pdfLib.rgb(0.94, 0.96, 0.98) });
      }
      for (let c = 0; c < maxCols; c++) {
        const cx = margin + c * colW;
        page.drawRectangle({ x: cx, y: y - rowH, width: colW, height: rowH, borderColor: pdfLib.rgb(0.84, 0.87, 0.91), borderWidth: 0.4 });
        const rawVal = Array.isArray(rawRow) ? rawRow[c] : '';
        let txt = toWinAnsiSafe(String(rawVal ?? ''));
        const f = isHeader ? bold : font;
        while (txt.length > 1 && f.widthOfTextAtSize(txt, 8.5) > colW - 8) {
          txt = txt.slice(0, -1);
        }
        page.drawText(txt, { x: cx + 4, y: y - rowH + 5, size: 8.5, font: f, color: pdfLib.rgb(0.08, 0.12, 0.2) });
      }
      y -= rowH;
    });
  }

  if (doc.getPageCount() === 0) doc.addPage([pageW, pageH]);
  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: doc.getPageCount() };
}

export async function parsePptxXmlSlides(zip) {
  const decodeXml = (s) =>
    s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

  let orderedPaths = [];
  try {
    const presXml = zip.files['ppt/presentation.xml'] ? await zip.files['ppt/presentation.xml'].async('string') : '';
    const relsXml = zip.files['ppt/_rels/presentation.xml.rels'] ? await zip.files['ppt/_rels/presentation.xml.rels'].async('string') : '';
    if (presXml && relsXml) {
      const relMap = new Map();
      const relMatches = relsXml.match(/<Relationship\b[^>]*>/g) || [];
      for (const rm of relMatches) {
        const id = rm.match(/\bId="([^"]+)"/)?.[1];
        const target = rm.match(/\bTarget="([^"]+)"/)?.[1];
        if (id && target) {
          const cleanTarget = target.replace(/^\/+/, '').replace(/^\.\.\//, '');
          relMap.set(id, cleanTarget.startsWith('ppt/') ? cleanTarget : `ppt/${cleanTarget}`);
        }
      }
      const sldIds = presXml.match(/<p:sldId\b[^>]*>/g) || [];
      for (const tag of sldIds) {
        const rId = tag.match(/\br:id="([^"]+)"/)?.[1];
        const target = rId ? relMap.get(rId) : null;
        if (target && zip.files[target]) orderedPaths.push(target);
      }
    }
  } catch {}

  if (!orderedPaths.length) {
    orderedPaths = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
        const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
        return na - nb;
      });
  }
  if (!orderedPaths.length) throw new Error('No PowerPoint slides found inside this .pptx archive.');

  const slides = [];
  for (let i = 0; i < orderedPaths.length; i++) {
    const slidePath = orderedPaths[i];
    const xml = await zip.files[slidePath].async('string');
    const paragraphs = [];
    const tables = [];
    const warnings = [];

    if (/<c:chart\b|<dgm:relIds\b/i.test(xml)) warnings.push('Contains charts or SmartArt that cannot be rendered faithfully in browser-side PDF conversion.');
    if (/<p:audioFile\b|<p:videoFile\b/i.test(xml)) warnings.push('Embedded audio/video clips are omitted in static PDF output.');

    const tblMatches = xml.match(/<a:tbl\b[\s\S]*?<\/a:tbl>/g) || [];
    for (const tblXml of tblMatches) {
      const rows = [];
      const trMatches = tblXml.match(/<a:tr\b[\s\S]*?<\/a:tr>/g) || [];
      for (const tr of trMatches) {
        const row = [];
        const tcMatches = tr.match(/<a:tc\b[\s\S]*?<\/a:tc>/g) || [];
        for (const tc of tcMatches) {
          const tRuns = (tc.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) || [])
            .map((tm) => decodeXml(tm.replace(/^<a:t[^>]*>/, '').replace(/<\/a:t>$/, '')))
            .join(' ')
            .trim();
          row.push(tRuns);
        }
        if (row.some(Boolean)) rows.push(row);
      }
      if (rows.length) tables.push(rows);
    }

    const xmlWithoutTables = xml.replace(/<a:tbl\b[\s\S]*?<\/a:tbl>/g, '');
    const pMatches = xmlWithoutTables.match(/<a:p\b[\s\S]*?<\/a:p>/g) || [];
    for (const pm of pMatches) {
      const runs = [];
      const tMatches = pm.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) || [];
      for (const tm of tMatches) {
        const inner = tm.replace(/^<a:t[^>]*>/, '').replace(/<\/a:t>$/, '');
        runs.push(decodeXml(inner));
      }
      const line = runs.join('').trim();
      if (line) paragraphs.push(line);
    }

    const images = [];
    const slideFile = slidePath.split('/').pop();
    const slideRelsPath = `ppt/slides/_rels/${slideFile}.rels`;
    if (zip.files[slideRelsPath]) {
      try {
        const sRelsXml = await zip.files[slideRelsPath].async('string');
        const relTags = sRelsXml.match(/<Relationship\b[^>]*>/g) || [];
        for (const tag of relTags) {
          if (!/relationships\/image/i.test(tag)) continue;
          const target = tag.match(/\bTarget="([^"]+)"/)?.[1];
          if (!target) continue;
          const mediaPath = target.replace(/^\.\.\//, 'ppt/').replace(/^\/+/, '');
          const entry = zip.files[mediaPath];
          if (!entry) continue;
          const lower = mediaPath.toLowerCase();
          if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
            const bytes = new Uint8Array(await entry.async('uint8array'));
            images.push({ name: mediaPath.split('/').pop(), mime: lower.endsWith('.png') ? 'image/png' : 'image/jpeg', bytes });
          } else {
            warnings.push(`Unsupported slide media format (${mediaPath.split('/').pop()}) skipped.`);
          }
        }
      } catch {}
    }

    slides.push({
      slideNumber: i + 1,
      sourcePath: slidePath,
      title: paragraphs[0] || `Slide ${i + 1}`,
      lines: paragraphs.slice(1),
      tables,
      images,
      warnings,
    });
  }
  return slides;
}

export async function pptxSlidesToPdfBytes(pdfLib, slides, deckTitle = 'Presentation') {
  if (!slides || !slides.length) throw new Error('No slides provided.');
  const doc = await pdfLib.PDFDocument.create();
  doc.setTitle(toWinAnsiSafe(deckTitle));
  const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
  const bold = await doc.embedFont(pdfLib.StandardFonts.HelveticaBold);

  const pageW = 792;
  const pageH = 445.5;
  const margin = 44;

  for (const slide of slides) {
    const page = doc.addPage([pageW, pageH]);
    page.drawRectangle({ x: 0, y: pageH - 64, width: pageW, height: 64, color: pdfLib.rgb(0.06, 0.09, 0.16) });
    page.drawText(toWinAnsiSafe(slide.title).slice(0, 74), { x: margin, y: pageH - 42, size: 20, font: bold, color: pdfLib.rgb(1, 1, 1) });

    const hasImages = Array.isArray(slide.images) && slide.images.length > 0;
    const textMaxW = hasImages ? pageW - margin * 2 - 230 : pageW - margin * 2;
    let y = pageH - 96;

    for (const rawLine of slide.lines || []) {
      const words = toWinAnsiSafe(rawLine).split(/\s+/);
      let line = '• ';
      for (const w of words) {
        if (font.widthOfTextAtSize(line + w, 12.5) > textMaxW && line.trim() !== '•') {
          if (y > 42) page.drawText(line, { x: margin, y, size: 12.5, font, color: pdfLib.rgb(0.12, 0.16, 0.24) });
          y -= 19;
          line = '  ' + w + ' ';
        } else {
          line += w + ' ';
        }
      }
      if (line.trim() && y > 42) {
        page.drawText(line.trimEnd(), { x: margin, y, size: 12.5, font, color: pdfLib.rgb(0.12, 0.16, 0.24) });
        y -= 23;
      }
    }

    for (const tbl of slide.tables || []) {
      const cols = Math.max(1, ...tbl.map((r) => r.length));
      const colW = textMaxW / cols;
      const rowH = 18;
      for (let r = 0; r < tbl.length; r++) {
        if (y - rowH < 36) break;
        for (let c = 0; c < cols; c++) {
          const cx = margin + c * colW;
          if (r === 0) page.drawRectangle({ x: cx, y: y - rowH, width: colW, height: rowH, color: pdfLib.rgb(0.94, 0.96, 0.98) });
          page.drawRectangle({ x: cx, y: y - rowH, width: colW, height: rowH, borderColor: pdfLib.rgb(0.8, 0.84, 0.9), borderWidth: 0.5 });
          let cellTxt = toWinAnsiSafe(tbl[r][c] || '');
          const f = r === 0 ? bold : font;
          while (cellTxt.length > 1 && f.widthOfTextAtSize(cellTxt, 9) > colW - 8) cellTxt = cellTxt.slice(0, -1);
          page.drawText(cellTxt, { x: cx + 4, y: y - rowH + 5, size: 9, font: f, color: pdfLib.rgb(0.1, 0.14, 0.22) });
        }
        y -= rowH;
      }
      y -= 10;
    }

    if (hasImages) {
      let imgY = pageH - 86;
      for (const im of slide.images.slice(0, 2)) {
        try {
          const embedded = im.mime === 'image/png' ? await doc.embedPng(im.bytes) : await doc.embedJpg(im.bytes);
          const boxW = 210, boxH = 150;
          const sc = Math.min(boxW / embedded.width, boxH / embedded.height);
          const dw = embedded.width * sc, dh = embedded.height * sc;
          if (imgY - dh >= 36) {
            page.drawImage(embedded, { x: pageW - margin - dw, y: imgY - dh, width: dw, height: dh });
            imgY -= dh + 12;
          }
        } catch {}
      }
    }

    page.drawText(`Slide ${slide.slideNumber} / ${slides.length}`, { x: pageW - margin - 72, y: 18, size: 9, font, color: pdfLib.rgb(0.45, 0.5, 0.58) });
  }

  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: doc.getPageCount() };
}
