// PDF Optimization & Repair Engine:
// - Lossless object-stream compaction (never falls back to rasterization)
// - Safer Image-Only JPEG XObject optimization (preserves vector text, links & forms)
// - Tolerant structural repair rebuilding xref tables and object streams

export async function repairPdfBuffer(pdfLib, buffer) {
  const originalSize = buffer.byteLength;
  const src = await pdfLib.PDFDocument.load(buffer, {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
    updateMetadata: false,
  });
  const rebuilt = await pdfLib.PDFDocument.create();
  const pages = await rebuilt.copyPages(src, src.getPageIndices());
  pages.forEach((p) => rebuilt.addPage(p));
  const bytes = await rebuilt.save({ useObjectStreams: true, addDefaultPage: false });
  return { bytes, pageCount: rebuilt.getPageCount(), originalSize, repairedSize: bytes.byteLength };
}

export async function losslessOptimizePdf(pdfLib, buffer) {
  const originalSize = buffer.byteLength;
  const doc = await pdfLib.PDFDocument.load(buffer);
  const clean = await pdfLib.PDFDocument.create();
  const pages = await clean.copyPages(doc, doc.getPageIndices());
  pages.forEach((p) => clean.addPage(p));
  const outBytes = await clean.save({ useObjectStreams: true, addDefaultPage: false });
  const savedBytes = originalSize - outBytes.byteLength;
  const savedPct = originalSize > 0 ? (savedBytes / originalSize) * 100 : 0;
  return {
    bytes: outBytes,
    pageCount: clean.getPageCount(),
    originalSize,
    compressedSize: outBytes.byteLength,
    isSmaller: outBytes.byteLength < originalSize,
    savedBytes,
    savedPct,
    mode: 'lossless',
    preservesVectorText: true,
  };
}

// Re-encodes embedded JPEG image XObjects in-place via callback while preserving vector text, links & forms
export async function imageOnlyOptimizePdf(pdfLib, buffer, reencodeJpegFn, opts = {}) {
  const originalSize = buffer.byteLength;
  const minBytes = Math.max(4096, Number(opts.minImageBytes || 12000));
  const doc = await pdfLib.PDFDocument.load(buffer);
  const { PDFName, PDFRawStream, PDFNumber } = pdfLib;

  let inspectedImages = 0;
  let optimizedImages = 0;

  if (typeof reencodeJpegFn === 'function') {
    const entries = doc.context.enumerateIndirectObjects();
    for (const [ref, obj] of entries) {
      if (!(obj instanceof PDFRawStream)) continue;
      const dict = obj.dict;
      const subtype = dict.get(PDFName.of('Subtype'));
      if (!subtype || String(subtype) !== '/Image') continue;
      if (dict.get(PDFName.of('SMask')) || dict.get(PDFName.of('ImageMask'))) continue;

      const filter = dict.get(PDFName.of('Filter'));
      const filterStr = filter ? String(filter) : '';
      if (filterStr !== '/DCTDecode') continue;

      const rawBytes = obj.contents;
      inspectedImages++;
      if (!rawBytes || rawBytes.byteLength < minBytes) continue;

      const widthObj = dict.get(PDFName.of('Width'));
      const heightObj = dict.get(PDFName.of('Height'));
      const origW = widthObj?.asNumber ? widthObj.asNumber() : 0;
      const origH = heightObj?.asNumber ? heightObj.asNumber() : 0;

      try {
        const res = await reencodeJpegFn(new Uint8Array(rawBytes), origW, origH);
        if (res && res.bytes && res.bytes.byteLength > 0 && res.bytes.byteLength < rawBytes.byteLength * 0.96) {
          const newDict = dict.clone(doc.context);
          if (res.width > 0) newDict.set(PDFName.of('Width'), PDFNumber.of(res.width));
          if (res.height > 0) newDict.set(PDFName.of('Height'), PDFNumber.of(res.height));
          newDict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
          newDict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
          newDict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
          newDict.delete(PDFName.of('DecodeParms'));
          newDict.set(PDFName.of('Length'), PDFNumber.of(res.bytes.byteLength));
          doc.context.assign(ref, PDFRawStream.of(newDict, res.bytes));
          optimizedImages++;
        }
      } catch {}
    }
  }

  const outBytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });
  const savedBytes = originalSize - outBytes.byteLength;
  const savedPct = originalSize > 0 ? (savedBytes / originalSize) * 100 : 0;
  return {
    bytes: outBytes,
    pageCount: doc.getPageCount(),
    originalSize,
    compressedSize: outBytes.byteLength,
    isSmaller: outBytes.byteLength < originalSize,
    savedBytes,
    savedPct,
    inspectedImages,
    optimizedImages,
    mode: 'image_only',
    preservesVectorText: true,
  };
}
