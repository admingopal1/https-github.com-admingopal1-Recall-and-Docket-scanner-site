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

  if (opts.stripMetadata) {
    try {
      doc.setTitle(''); doc.setAuthor(''); doc.setSubject('');
      doc.setKeywords([]); doc.setProducer(''); doc.setCreator('');
      doc.catalog.delete(PDFName.of('Metadata'));
    } catch {}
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

// Target-Size Smart Optimization:
// Step 1: Lossless object-stream cleanup (optionally stripping metadata)
// Step 2: Progressive JPEG XObject recompression (if images present & callback provided)
// Step 3: Raster compression ONLY if allowRaster === true (never silently degrades text!)
export async function targetSizeOptimizePdf(pdfLib, buffer, opts = {}) {
  const originalSize = buffer.byteLength;
  const targetBytes = Math.max(8192, Number(opts.targetBytes || Math.round(originalSize * 0.6)));
  const stripMetadata = Boolean(opts.stripMetadata);
  const allowRaster = Boolean(opts.allowRaster);
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;

  if (onProgress) onProgress(20, 'Trying lossless structural compaction...');
  let best = await losslessOptimizePdf(pdfLib, buffer);
  if (stripMetadata) {
    try {
      const d = await pdfLib.PDFDocument.load(best.bytes);
      d.setTitle(''); d.setAuthor(''); d.setSubject(''); d.setKeywords([]); d.setProducer(''); d.setCreator('');
      d.catalog.delete(pdfLib.PDFName.of('Metadata'));
      const stripped = await d.save({ useObjectStreams: true, addDefaultPage: false });
      if (stripped.byteLength <= best.bytes.byteLength) {
        best = {
          ...best,
          bytes: stripped,
          compressedSize: stripped.byteLength,
          isSmaller: stripped.byteLength < originalSize,
          savedBytes: originalSize - stripped.byteLength,
          savedPct: originalSize > 0 ? ((originalSize - stripped.byteLength) / originalSize) * 100 : 0,
        };
      }
    } catch {}
  }

  if (best.compressedSize <= targetBytes) {
    return { ...best, targetBytes, metTarget: true, strategyUsed: 'lossless' };
  }

  // Try image-only optimization ladder if callback provided
  if (typeof opts.reencodeJpegAtQuality === 'function') {
    const qualities = [0.78, 0.62, 0.48];
    for (let i = 0; i < qualities.length; i++) {
      const q = qualities[i];
      if (onProgress) onProgress(40 + i * 15, `Optimizing embedded images (quality ${Math.round(q * 100)}%)...`);
      const res = await imageOnlyOptimizePdf(
        pdfLib,
        buffer,
        (jpegBytes, w, h) => opts.reencodeJpegAtQuality(jpegBytes, w, h, q),
        { stripMetadata }
      );
      if (res.compressedSize < best.compressedSize) best = res;
      if (best.compressedSize <= targetBytes) {
        return { ...best, targetBytes, metTarget: true, strategyUsed: `image_only_q${Math.round(q * 100)}` };
      }
    }
  }

  // Only attempt raster fallback when user explicitly opted in
  if (allowRaster && typeof opts.rasterizeAtPreset === 'function') {
    const presets = [
      { scale: 1.5, quality: 0.72 },
      { scale: 1.2, quality: 0.58 },
      { scale: 1.0, quality: 0.45 },
    ];
    for (let i = 0; i < presets.length; i++) {
      const pr = presets[i];
      if (onProgress) onProgress(75 + i * 8, `Raster fallback (${Math.round(pr.scale * 72)} DPI, ${Math.round(pr.quality * 100)}%)...`);
      const outBytes = await opts.rasterizeAtPreset(pr.scale, pr.quality);
      if (outBytes && outBytes.byteLength < best.compressedSize) {
        best = {
          bytes: outBytes,
          pageCount: best.pageCount,
          originalSize,
          compressedSize: outBytes.byteLength,
          isSmaller: outBytes.byteLength < originalSize,
          savedBytes: originalSize - outBytes.byteLength,
          savedPct: originalSize > 0 ? ((originalSize - outBytes.byteLength) / originalSize) * 100 : 0,
          mode: 'raster_target',
          preservesVectorText: false,
        };
      }
      if (best.compressedSize <= targetBytes) {
        return { ...best, targetBytes, metTarget: true, strategyUsed: `raster_${Math.round(pr.scale * 72)}dpi` };
      }
    }
  }

  return {
    ...best,
    targetBytes,
    metTarget: best.compressedSize <= targetBytes,
    strategyUsed: best.mode || 'lossless',
  };
}

