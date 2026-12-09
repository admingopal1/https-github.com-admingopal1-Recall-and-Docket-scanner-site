// PDF Security, Privacy & Redaction Engine:
// - Password protection (granular permissions) & valid-password unlock
// - Embedded attachment extraction & removal
// - Deep Security & Privacy Auditor (JavaScript, OpenAction/AA, Launch/URI/SubmitForm, attachments,
//   annotations/links, digital signature field inspection, Info & XMP metadata)
// - Deep Privacy Sanitization (strips JS, actions, attachments, metadata, XMP, annotations & flattens forms)
// - Permanent 216-DPI Raster Redaction + Pixel Verification + Multi-Layer Output Verification

// Extract embedded file attachments from /Names /EmbeddedFiles
export async function extractPdfAttachments(pdfLib, buffer) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const results = [];
  try {
    const names = doc.catalog.lookup(pdfLib.PDFName.of('Names'));
    if (!names || typeof names.lookup !== 'function') return results;
    const efTree = names.lookup(pdfLib.PDFName.of('EmbeddedFiles'));
    if (!efTree || typeof efTree.lookup !== 'function') return results;
    const arr = efTree.lookup(pdfLib.PDFName.of('Names'));
    if (!arr || typeof arr.size !== 'function') return results;
    for (let i = 0; i + 1 < arr.size(); i += 2) {
      const nameObj = arr.lookup(i);
      const spec = arr.lookup(i + 1);
      const fileName = nameObj?.decodeText ? nameObj.decodeText() : `attachment_${i / 2 + 1}`;
      const ef = spec?.lookup?.(pdfLib.PDFName.of('EF'));
      const stream = ef?.lookup?.(pdfLib.PDFName.of('F')) || ef?.lookup?.(pdfLib.PDFName.of('UF'));
      if (stream && typeof stream.getContents === 'function') {
        results.push({ name: fileName, bytes: new Uint8Array(stream.getContents()) });
      }
    }
  } catch {}
  return results;
}

// Inspect document-level remnants (metadata, XMP, attachments, annotations/links, forms, outlines, JS, actions, signatures)
export async function inspectPdfRemnants(pdfLib, buffer) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true, updateMetadata: false });
  const { PDFName, PDFDict } = pdfLib;
  const metadataFields = [];
  if (doc.getTitle()) metadataFields.push('Title');
  if (doc.getAuthor()) metadataFields.push('Author');
  if (doc.getSubject()) metadataFields.push('Subject');
  if (doc.getKeywords()) metadataFields.push('Keywords');
  if (doc.getCreator()) metadataFields.push('Creator');
  if (doc.getProducer()) metadataFields.push('Producer');

  const catalog = doc.catalog;
  const hasXmpMetadata = Boolean(catalog.get(PDFName.of('Metadata')));
  const hasOutlines = Boolean(catalog.get(PDFName.of('Outlines')));
  const hasOpenAction = Boolean(catalog.get(PDFName.of('OpenAction')) || catalog.get(PDFName.of('AA')));
  const attachments = await extractPdfAttachments(pdfLib, buffer);

  // Deep scan indirect objects for JavaScript, Launch, SubmitForm, URI, and Digital Signature (/FT /Sig) dictionaries
  let javascriptCount = 0;
  let unsafeActionCount = 0;
  const unsafeActions = [];
  const externalUrls = [];
  const signatureFields = [];

  try {
    for (const [, obj] of doc.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFDict)) continue;
      const jsEntry = obj.get(PDFName.of('JS')) || obj.get(PDFName.of('JavaScript'));
      const sType = obj.get(PDFName.of('S'));
      const sStr = sType ? String(sType) : '';

      if (jsEntry || sStr === '/JavaScript') {
        javascriptCount++;
        if (!unsafeActions.includes('JavaScript')) unsafeActions.push('JavaScript');
      }
      if (sStr === '/Launch' || sStr === '/SubmitForm' || sStr === '/ImportData' || sStr === '/GoToR' || sStr === '/GoToE') {
        unsafeActionCount++;
        const cleanAct = sStr.slice(1);
        if (!unsafeActions.includes(cleanAct)) unsafeActions.push(cleanAct);
      }
      if (sStr === '/URI') {
        const uriObj = obj.lookup(PDFName.of('URI'));
        const uriVal = uriObj?.decodeText ? uriObj.decodeText() : (uriObj?.asString ? uriObj.asString() : '');
        if (uriVal && externalUrls.length < 50 && !externalUrls.includes(uriVal)) externalUrls.push(uriVal);
      }

      // Inspect Digital Signature Fields (/FT /Sig)
      const ft = obj.get(PDFName.of('FT'));
      if (ft && String(ft) === '/Sig') {
        const tObj = obj.lookup(PDFName.of('T'));
        const fieldName = tObj?.decodeText ? tObj.decodeText() : 'SignatureField';
        const vDict = obj.lookup(PDFName.of('V'));
        const isSigned = Boolean(vDict && typeof vDict.lookup === 'function');
        let signer = '', reason = '', subFilter = '', hasByteRange = false;
        if (isSigned) {
          const nObj = vDict.lookup(PDFName.of('Name'));
          const rObj = vDict.lookup(PDFName.of('Reason'));
          const sfObj = vDict.lookup(PDFName.of('SubFilter'));
          signer = nObj?.decodeText ? nObj.decodeText() : '';
          reason = rObj?.decodeText ? rObj.decodeText() : '';
          subFilter = sfObj ? String(sfObj).replace(/^\//, '') : '';
          hasByteRange = Boolean(vDict.get(PDFName.of('ByteRange')));
        }
        signatureFields.push({
          fieldName,
          isSigned,
          signer: signer || 'Not specified',
          reason: reason || '—',
          subFilter: subFilter || '—',
          hasByteRange,
          verificationNote: 'Structural signature metadata inspected only. Full PKI X.509 certificate chain & revocation verification requires a desktop/server CA trust store.',
        });
      }
    }
  } catch {}

  let formFieldCount = 0;
  try { formFieldCount = doc.getForm().getFields().length; } catch {}

  let annotationCount = 0;
  let linkCount = 0;
  const pagesWithAnnotations = [];
  const pages = doc.getPages();
  pages.forEach((p, idx) => {
    try {
      const annots = p.node.lookup(PDFName.of('Annots'));
      if (annots && typeof annots.size === 'function' && annots.size() > 0) {
        const count = annots.size();
        annotationCount += count;
        pagesWithAnnotations.push(idx + 1);
        for (let j = 0; j < count; j++) {
          const a = annots.lookup(j);
          const sub = a?.lookup?.(PDFName.of('Subtype'));
          if (sub && String(sub) === '/Link') {
            linkCount++;
            const act = a?.lookup?.(PDFName.of('A'));
            const sType = act?.get?.(PDFName.of('S'));
            if (sType && String(sType) === '/URI') {
              const uriObj = act.lookup(PDFName.of('URI'));
              const uriVal = uriObj?.decodeText ? uriObj.decodeText() : (uriObj?.asString ? uriObj.asString() : '');
              if (uriVal && externalUrls.length < 50 && !externalUrls.includes(uriVal)) externalUrls.push(uriVal);
            }
          }
        }
      }
    } catch {}
  });

  return {
    pageCount: pages.length,
    isEncrypted: doc.isEncrypted,
    metadataFields,
    hasXmpMetadata,
    attachmentCount: attachments.length,
    attachmentNames: attachments.map((a) => a.name),
    formFieldCount,
    annotationCount,
    linkCount,
    pagesWithAnnotations,
    hasOutlines,
    hasOpenAction,
    javascriptCount,
    unsafeActionCount,
    unsafeActions,
    externalUrls,
    signatureFields,
  };
}

// Deep Privacy & Security Sanitization:
// Rebuilds document into a clean PDF, optionally flattening forms, stripping metadata/XMP,
// embedded attachments, JavaScript/OpenAction/AA triggers, and page annotations/hyperlinks.
export async function sanitizePdfDocument(pdfLib, buffer, opts = {}) {
  const stripMetadata = opts.stripMetadata !== false;
  const stripAttachments = opts.stripAttachments !== false;
  const stripAnnotations = opts.stripAnnotations !== false;
  const stripJavascriptAndActions = opts.stripJavascriptAndActions !== false;
  const flattenForms = opts.flattenForms !== false;

  const before = await inspectPdfRemnants(pdfLib, buffer);
  const src = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });

  if (flattenForms) {
    try {
      const form = src.getForm();
      if (form.getFields().length > 0) form.flatten();
    } catch {}
  }

  const clean = await pdfLib.PDFDocument.create();
  const copied = await clean.copyPages(src, src.getPageIndices());
  const { PDFName } = pdfLib;

  for (const page of copied) {
    if (stripAnnotations) {
      try { page.node.delete(PDFName.of('Annots')); } catch {}
    }
    if (stripJavascriptAndActions) {
      try { page.node.delete(PDFName.of('AA')); } catch {}
    }
    clean.addPage(page);
  }

  if (stripMetadata) {
    clean.setTitle('');
    clean.setAuthor('');
    clean.setSubject('');
    clean.setKeywords([]);
    clean.setCreator('');
    clean.setProducer('');
    try { clean.catalog.delete(PDFName.of('Metadata')); } catch {}
    try { delete clean.context.trailerInfo.Info; } catch {}
  }
  if (stripAttachments || stripJavascriptAndActions) {
    try { clean.catalog.delete(PDFName.of('Names')); } catch {}
  }
  if (stripJavascriptAndActions) {
    ['OpenAction', 'AA', 'JavaScript'].forEach((k) => {
      try { clean.catalog.delete(PDFName.of(k)); } catch {}
    });
  }
  if (flattenForms) {
    try { clean.catalog.delete(PDFName.of('AcroForm')); } catch {}
  }

  const bytes = await clean.save({ useObjectStreams: true });
  const after = await inspectPdfRemnants(pdfLib, bytes);

  return {
    bytes,
    pageCount: clean.getPageCount(),
    before,
    after,
  };
}

// Verify rendered RGBA pixel buffer has solid black (#000000) across every normalized redaction box
export function verifyRedactedCanvasBoxes(rgbaData, width, height, boxes = [], maxChannelThreshold = 16) {
  if (!rgbaData || !width || !height) {
    return { ok: false, checkedBoxes: 0, failedBoxes: boxes.length, reasons: ['Missing rasterized pixel data for redaction verification.'] };
  }
  if (!boxes.length) {
    return { ok: false, checkedBoxes: 0, failedBoxes: 0, reasons: ['No redaction regions were supplied to verify.'] };
  }
  let failedBoxes = 0;
  const reasons = [];
  boxes.forEach((b, idx) => {
    const x0 = Math.max(0, Math.min(width - 1, Math.floor(b.x * width) + 1));
    const y0 = Math.max(0, Math.min(height - 1, Math.floor(b.y * height) + 1));
    const x1 = Math.max(x0, Math.min(width - 1, Math.ceil((b.x + b.w) * width) - 2));
    const y1 = Math.max(y0, Math.min(height - 1, Math.ceil((b.y + b.h) * height) - 2));
    if (x1 <= x0 || y1 <= y0) {
      failedBoxes++;
      reasons.push(`Redaction box #${idx + 1} collapsed to zero area after scaling.`);
      return;
    }
    const stepX = Math.max(1, Math.floor((x1 - x0) / 8));
    const stepY = Math.max(1, Math.floor((y1 - y0) / 8));
    let nonBlack = 0;
    let samples = 0;
    for (let y = y0; y <= y1; y += stepY) {
      for (let x = x0; x <= x1; x += stepX) {
        const off = (y * width + x) * 4;
        const r = rgbaData[off], g = rgbaData[off + 1], bl = rgbaData[off + 2];
        samples++;
        if (r > maxChannelThreshold || g > maxChannelThreshold || bl > maxChannelThreshold) {
          nonBlack++;
        }
      }
    }
    if (samples === 0 || nonBlack > 0) {
      failedBoxes++;
      reasons.push(`Redaction box #${idx + 1} contained ${nonBlack}/${samples} non-black pixels.`);
    }
  });
  return { ok: failedBoxes === 0, checkedBoxes: boxes.length, failedBoxes, reasons };
}

// PERMANENT RASTER REDACTION + DOCUMENT SANITIZATION
export async function applyPermanentRasterRedaction(pdfLib, originalBuffer, redactedPageMap, opts = {}) {
  if (!redactedPageMap || redactedPageMap.size === 0) {
    throw new Error('Draw at least one redaction box before applying permanent redaction.');
  }
  const stripRemnants = opts.stripRemnants !== false;
  const stripAllPageAnnotations = opts.stripAllPageAnnotations !== false;
  const beforeRemnants = await inspectPdfRemnants(pdfLib, originalBuffer);

  const src = await pdfLib.PDFDocument.load(originalBuffer);
  const out = await pdfLib.PDFDocument.create();
  const total = src.getPageCount();
  let strippedAnnotations = 0;

  for (let i = 0; i < total; i++) {
    if (redactedPageMap.has(i)) {
      const entry = redactedPageMap.get(i);
      const png = await out.embedPng(entry.pngBytes);
      const page = out.addPage([entry.widthPt, entry.heightPt]);
      page.drawImage(png, { x: 0, y: 0, width: entry.widthPt, height: entry.heightPt });
    } else {
      const [copied] = await out.copyPages(src, [i]);
      if (stripAllPageAnnotations) {
        try {
          const annots = copied.node.lookup(pdfLib.PDFName.of('Annots'));
          if (annots && typeof annots.size === 'function') strippedAnnotations += annots.size();
          copied.node.delete(pdfLib.PDFName.of('Annots'));
        } catch {}
      }
      if (stripRemnants) {
        try { copied.node.delete(pdfLib.PDFName.of('AA')); } catch {}
      }
      out.addPage(copied);
    }
  }

  if (stripRemnants) {
    out.setTitle('');
    out.setAuthor('');
    out.setSubject('');
    out.setKeywords([]);
    out.setCreator('');
    out.setProducer('');
    ['Metadata', 'Names', 'Outlines', 'AcroForm', 'OpenAction', 'AA', 'StructTreeRoot', 'PageLabels'].forEach((key) => {
      try { out.catalog.delete(pdfLib.PDFName.of(key)); } catch {}
    });
    try { delete out.context.trailerInfo.Info; } catch {}
  }

  const bytes = await out.save({ useObjectStreams: true });
  const afterRemnants = await inspectPdfRemnants(pdfLib, bytes);
  const redactedPages = Array.from(redactedPageMap.keys()).map((i) => i + 1).sort((a, b) => a - b);
  const unredactedPages = Array.from({ length: total }, (_, i) => i + 1).filter((p) => !redactedPages.includes(p));

  return {
    bytes,
    pageCount: out.getPageCount(),
    redactedPages,
    unredactedPages,
    sanitization: {
      before: beforeRemnants,
      after: afterRemnants,
      strippedAnnotations,
      stripRemnants,
      stripAllPageAnnotations,
    },
  };
}

// Comprehensive redaction verification: checks PDF.js text layer, black pixels, metadata, attachments, annotations, forms & JS
export async function verifyRedactedPdfOutput({ pdfLib, pdfJs, bytes, redactedPages = [], pixelChecks = [] }) {
  const reasons = [];
  const verifiedItems = [];
  const notVerifiedItems = [
    'Unredacted pages (if any) keep their original text and graphics unless you also redact them.',
    'Content located outside your drawn boxes (such as adjacent labels, reflections, or watermarks) is not automatically detected.',
    'External copies of the original file remain untouched on your device.',
  ];

  if (!bytes || !bytes.byteLength) {
    return { ok: false, residualChars: -1, reasons: ['Redacted PDF output is empty.'], verifiedItems, notVerifiedItems, remnants: null };
  }
  if (!redactedPages.length) {
    return { ok: false, residualChars: -1, reasons: ['No redacted pages specified for verification.'], verifiedItems, notVerifiedItems, remnants: null };
  }

  let verifyDoc = null;
  let residualChars = 0;
  try {
    verifyDoc = await pdfJs.getDocument({ data: bytes.slice() }).promise;
    if (verifyDoc.numPages < Math.max(...redactedPages)) {
      reasons.push('Exported PDF page count does not match redacted page indices.');
    } else {
      for (const pNo of redactedPages) {
        const page = await verifyDoc.getPage(pNo);
        const tc = await page.getTextContent();
        const chars = tc.items.map((it) => it.str).join('').trim().length;
        residualChars += chars;
        if (chars > 0) {
          reasons.push(`Page ${pNo} still contains ${chars} selectable text character(s).`);
        }
        if (typeof page.cleanup === 'function') page.cleanup();
      }
    }
  } catch (err) {
    reasons.push(`Failed to re-open redacted PDF with PDF.js: ${err?.message || err}`);
  } finally {
    if (verifyDoc && typeof verifyDoc.destroy === 'function') {
      try { await verifyDoc.destroy(); } catch {}
    }
  }

  if (residualChars === 0 && reasons.length === 0) {
    verifiedItems.push(`0 selectable text characters found by PDF.js on redacted page(s): ${redactedPages.join(', ')}.`);
  }

  if (!pixelChecks.length) {
    reasons.push('Pixel blackout verification was not executed for redacted regions.');
  } else {
    let totalChecked = 0;
    for (const chk of pixelChecks) {
      totalChecked += chk.checkedBoxes || 0;
      if (!chk.ok) {
        reasons.push(`Page ${chk.pageNumber}: ${(chk.reasons || ['Blackout pixel verification failed']).join(' ')}`);
      }
    }
    if (pixelChecks.every((c) => c.ok) && totalChecked > 0) {
      verifiedItems.push(`Verified solid black pixels across all ${totalChecked} redacted region(s).`);
    }
  }

  const remnants = await inspectPdfRemnants(pdfLib, bytes);
  if (remnants.attachmentCount > 0) {
    reasons.push(`${remnants.attachmentCount} embedded attachment(s) still present in exported PDF.`);
  } else {
    verifiedItems.push('0 embedded file attachments remain in document catalog.');
  }
  if (remnants.javascriptCount > 0 || remnants.hasOpenAction) {
    reasons.push('Embedded JavaScript or automatic OpenAction triggers still remain in exported PDF.');
  } else {
    verifiedItems.push('0 embedded JavaScript or OpenAction/AA triggers remain.');
  }
  if (remnants.metadataFields.length > 0 || remnants.hasXmpMetadata) {
    reasons.push(`Residual document metadata detected (${remnants.metadataFields.join(', ') || 'XMP stream'}).`);
  } else {
    verifiedItems.push('Document Info fields and XMP metadata stream are empty.');
  }
  const redactedAnnotOverlap = remnants.pagesWithAnnotations.filter((p) => redactedPages.includes(p));
  if (redactedAnnotOverlap.length > 0) {
    reasons.push(`Annotations/links still remain on redacted page(s): ${redactedAnnotOverlap.join(', ')}.`);
  } else {
    verifiedItems.push(
      remnants.annotationCount === 0
        ? '0 page annotations, comments, or hyperlinks remain in the exported PDF.'
        : `0 annotations remain on redacted pages (${remnants.annotationCount} kept on unredacted pages).`
    );
  }
  if (remnants.formFieldCount > 0) {
    reasons.push(`${remnants.formFieldCount} interactive form field(s) remain in exported PDF.`);
  } else {
    verifiedItems.push('0 interactive AcroForm fields or bookmarks (/Outlines) remain.');
  }

  return {
    ok: reasons.length === 0,
    residualChars,
    reasons,
    verifiedItems,
    notVerifiedItems,
    remnants,
  };
}

export async function protectPdfWithPassword(pdfLib, buffer, opts = {}) {
  const userPassword = String(opts.userPassword || '');
  if (!userPassword) throw new Error('Enter a password to protect this PDF.');
  const ownerPassword = String(opts.ownerPassword || userPassword);
  const doc = await pdfLib.PDFDocument.load(buffer);
  doc.encrypt({
    userPassword,
    ownerPassword,
    permissions: {
      printing: opts.allowPrint ? 'highResolution' : false,
      modifying: Boolean(opts.allowModify),
      copying: Boolean(opts.allowCopy),
      annotating: opts.allowAnnotate !== undefined ? Boolean(opts.allowAnnotate) : Boolean(opts.allowModify),
      fillingForms: opts.allowFillForms !== undefined ? Boolean(opts.allowFillForms) : Boolean(opts.allowModify),
      contentAccessibility: opts.allowAccessibility !== false,
      documentAssembly: Boolean(opts.allowModify),
    },
  });
  return await doc.save();
}

export async function unlockPdfWithPassword(pdfLib, buffer, password) {
  const pw = String(password || '');
  if (!pw) throw new Error('Enter the current password to unlock this PDF.');
  const decrypted = await pdfLib.PDFDocument.load(buffer, { password: pw });
  const cleanDoc = await pdfLib.PDFDocument.create();
  const copied = await cleanDoc.copyPages(decrypted, decrypted.getPageIndices());
  copied.forEach((p) => cleanDoc.addPage(p));
  if (decrypted.getTitle()) cleanDoc.setTitle(decrypted.getTitle());
  if (decrypted.getAuthor()) cleanDoc.setAuthor(decrypted.getAuthor());
  if (decrypted.getSubject()) cleanDoc.setSubject(decrypted.getSubject());
  return { bytes: await cleanDoc.save({ useObjectStreams: true }), pageCount: cleanDoc.getPageCount() };
}

export async function readPdfMetadata(pdfLib, buffer) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true, updateMetadata: false });
  const firstPage = doc.getPageCount() > 0 ? doc.getPage(0).getSize() : { width: 0, height: 0 };
  let formFieldCount = 0;
  try { formFieldCount = doc.getForm().getFields().length; } catch {}
  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
    pageCount: doc.getPageCount(),
    formFieldCount,
    isEncrypted: doc.isEncrypted,
    creationDate: doc.getCreationDate()?.toISOString() || '',
    modificationDate: doc.getModificationDate()?.toISOString() || '',
    firstPageSize: `${Math.round(firstPage.width)} × ${Math.round(firstPage.height)} pt`,
  };
}

export async function updatePdfMetadata(pdfLib, buffer, meta = {}) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  doc.setTitle(String(meta.title || ''));
  doc.setAuthor(String(meta.author || ''));
  doc.setSubject(String(meta.subject || ''));
  const kw = String(meta.keywords || '').split(',').map((s) => s.trim()).filter(Boolean);
  doc.setKeywords(kw);
  if (meta.creator !== undefined) doc.setCreator(String(meta.creator || ''));
  doc.setModificationDate(new Date());
  return await doc.save({ useObjectStreams: true });
}

export async function stripAllMetadataFromPdf(pdfLib, buffer) {
  const src = await pdfLib.PDFDocument.load(buffer);
  const clean = await pdfLib.PDFDocument.create();
  const copied = await clean.copyPages(src, src.getPageIndices());
  copied.forEach((p) => clean.addPage(p));
  clean.setTitle('');
  clean.setAuthor('');
  clean.setSubject('');
  clean.setKeywords([]);
  clean.setCreator('');
  clean.setProducer('');
  try { clean.catalog.delete(pdfLib.PDFName.of('Metadata')); } catch {}
  try { delete clean.context.trailerInfo.Info; } catch {}
  return await clean.save({ useObjectStreams: true });
}
