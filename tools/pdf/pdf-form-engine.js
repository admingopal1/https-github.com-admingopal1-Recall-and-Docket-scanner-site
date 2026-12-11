// PDF AcroForm Engine: inspect fields (including signature fields, tooltips, required flags & widget coordinates),
// fill, validate, flatten, reorder tab order, and create text, multiline, checkbox, radio group, dropdown & date fields.
// Note: Standard AcroForms are supported; proprietary Adobe XFA XML forms are not supported.

import { toWinAnsiSafe } from './pdf-shared.js';

function detectAcroFieldKind(pdfLib, field) {
  if (pdfLib?.PDFSignature && field instanceof pdfLib.PDFSignature) return 'signature';
  if (pdfLib?.PDFCheckBox && field instanceof pdfLib.PDFCheckBox) return 'checkbox';
  if ((pdfLib?.PDFDropdown && field instanceof pdfLib.PDFDropdown) || (pdfLib?.PDFOptionList && field instanceof pdfLib.PDFOptionList)) return 'select';
  if (pdfLib?.PDFRadioGroup && field instanceof pdfLib.PDFRadioGroup) return 'radio';
  if (pdfLib?.PDFTextField && field instanceof pdfLib.PDFTextField) return 'text';
  let ft = '';
  try { ft = field?.acroField?.dict?.lookup?.(pdfLib.PDFName.of('FT'))?.toString?.() || ''; } catch {}
  if (ft === '/Sig') return 'signature';
  if (typeof field?.isChecked === 'function') return 'checkbox';
  if (typeof field?.getOptions === 'function') {
    if (ft === '/Ch') return 'select';
    if (ft === '/Btn') return 'radio';
    try { if (Array.isArray(field.getSelected?.())) return 'select'; } catch {}
    return 'radio';
  }
  return 'text';
}

export async function getPdfFormFields(pdfLib, buffer) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const { PDFName } = pdfLib;
  const form = doc.getForm();
  const pages = doc.getPages();

  return form.getFields().map((f, idx) => {
    const name = f.getName();
    const kind = detectAcroFieldKind(pdfLib, f);
    let type = 'text';
    let value = '';
    let options = [];
    let readOnly = false;
    let required = false;
    let multiline = false;
    let tooltip = '';
    let pageIndex = 0;
    let rect = null;

    try { readOnly = typeof f.isReadOnly === 'function' ? f.isReadOnly() : false; } catch {}
    try { required = typeof f.isRequired === 'function' ? f.isRequired() : false; } catch {}
    try {
      const tu = f.acroField?.dict?.lookup?.(PDFName.of('TU'));
      tooltip = tu?.decodeText ? tu.decodeText() : (tu?.asString ? tu.asString() : '');
    } catch {}
    try {
      const widgets = f.acroField?.getWidgets?.() || [];
      if (widgets.length) {
        const w0 = widgets[0];
        const r = w0.getRectangle?.();
        if (r) rect = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
        const pRef = w0.P?.();
        if (pRef) {
          const found = pages.findIndex((p) => p.ref === pRef);
          if (found >= 0) pageIndex = found;
        }
      }
    } catch {}

    if (kind === 'signature') {
      type = 'signature';
      value = 'Digital signature field (inspect in Protect & Secure)';
    } else if (kind === 'checkbox') {
      type = 'checkbox';
      try { value = f.isChecked(); } catch { value = false; }
    } else if (kind === 'select') {
      type = 'select';
      try { options = f.getOptions(); value = f.getSelected()?.[0] || ''; } catch {}
    } else if (kind === 'radio') {
      type = 'radio';
      try { options = f.getOptions(); value = f.getSelected() || ''; } catch {}
    } else {
      try { multiline = typeof f.isMultiline === 'function' ? f.isMultiline() : false; } catch {}
      type = multiline ? 'multiline' : (/date/i.test(tooltip) || /YYYY-MM-DD/i.test(tooltip) ? 'date' : 'text');
      try { value = f.getText() || ''; } catch {}
    }
    return { name, type, value, options, readOnly, required, multiline, tooltip, pageIndex, rect, tabIndex: idx + 1 };
  });
}

// Validate filled values against required flags and date format constraints
export function validatePdfFormValues(fields = [], values = {}) {
  const errors = [];
  for (const f of fields) {
    if (f.type === 'signature' || f.readOnly) continue;
    const val = f.name in values ? values[f.name] : f.value;
    if (f.required) {
      if (f.type === 'checkbox' && !val) {
        errors.push({ name: f.name, message: `"${f.tooltip || f.name}" is required and must be checked.` });
      } else if (f.type !== 'checkbox' && !String(val ?? '').trim()) {
        errors.push({ name: f.name, message: `"${f.tooltip || f.name}" is required.` });
      }
    }
    if (f.type === 'date' && String(val ?? '').trim()) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(val).trim())) {
        errors.push({ name: f.name, message: `"${f.tooltip || f.name}" must use YYYY-MM-DD format.` });
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export async function fillAndOptionallyFlattenForm(pdfLib, buffer, fieldValues = {}, flatten = false) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const form = doc.getForm();
  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in fieldValues)) continue;
    const val = fieldValues[name];
    const kind = detectAcroFieldKind(pdfLib, field);
    try {
      if (kind === 'signature') continue;
      if (kind === 'checkbox') {
        if (val) field.check(); else field.uncheck();
      } else if (kind === 'select' || kind === 'radio') {
        if (val) field.select(String(val));
      } else if (typeof field.setText === 'function') {
        field.setText(toWinAnsiSafe(String(val ?? '')));
      }
    } catch {}
  }
  if (flatten) form.flatten();
  return await doc.save({ useObjectStreams: true });
}

export async function addBasicFormField(pdfLib, buffer, def = {}) {
  const name = String(def.name || '').trim();
  if (!name) throw new Error('Enter a field name.');
  const doc = await pdfLib.PDFDocument.load(buffer);
  const { PDFName, PDFString } = pdfLib;
  const form = doc.getForm();
  const pages = doc.getPages();
  const page = pages[Math.max(0, Math.min(pages.length - 1, (Number(def.pageNum) || 1) - 1))];
  const { height } = page.getSize();
  const x = Math.max(12, Number(def.x ?? 48));
  const yFromTop = Math.max(12, Number(def.yFromTop ?? 120));
  const isBox = def.fieldType === 'checkbox' || def.fieldType === 'radio';
  const defaultH = def.fieldType === 'multiline' ? 68 : isBox ? 20 : 24;
  const w = Math.max(18, Number(def.width ?? (isBox ? 20 : 180)));
  const h = Math.max(16, Number(def.height ?? defaultH));
  const y = Math.max(12, height - yFromTop - h);

  let createdField = null;

  if (def.fieldType === 'checkbox') {
    const cb = form.createCheckBox(name);
    cb.addToPage(page, { x, y, width: w, height: h });
    if (def.defaultChecked) cb.check();
    createdField = cb;
  } else if (def.fieldType === 'radio') {
    const opts = String(def.options || def.defaultValue || 'Yes, No')
      .split(',')
      .map((s) => toWinAnsiSafe(s.trim()))
      .filter(Boolean);
    const list = opts.length ? opts : ['Yes', 'No'];
    const rg = form.createRadioGroup(name);
    const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
    list.forEach((opt, i) => {
      const optY = Math.max(12, y - i * (h + 8));
      rg.addOptionToPage(opt, page, { x, y: optY, width: Math.min(20, w), height: Math.min(20, h) });
      page.drawText(opt, { x: x + Math.min(20, w) + 6, y: optY + 4, size: 10, font, color: pdfLib.rgb(0.1, 0.12, 0.18) });
    });
    if (def.defaultValue && list.includes(def.defaultValue)) rg.select(def.defaultValue);
    else rg.select(list[0]);
    createdField = rg;
  } else if (def.fieldType === 'dropdown') {
    const opts = String(def.options || def.defaultValue || 'Option 1, Option 2')
      .split(',')
      .map((s) => toWinAnsiSafe(s.trim()))
      .filter(Boolean);
    const list = opts.length ? opts : ['Option 1', 'Option 2'];
    const dd = form.createDropdown(name);
    dd.addOptions(list);
    if (def.defaultValue && list.includes(toWinAnsiSafe(def.defaultValue))) dd.select(toWinAnsiSafe(def.defaultValue));
    else dd.select(list[0]);
    dd.addToPage(page, { x, y, width: w, height: h });
    createdField = dd;
  } else if (def.fieldType === 'listbox') {
    const opts = String(def.options || def.defaultValue || 'Item 1, Item 2, Item 3')
      .split(',')
      .map((s) => toWinAnsiSafe(s.trim()))
      .filter(Boolean);
    const list = opts.length ? opts : ['Item 1', 'Item 2', 'Item 3'];
    const lb = form.createOptionList(name);
    lb.addOptions(list);
    if (def.defaultValue && list.includes(toWinAnsiSafe(def.defaultValue))) lb.select(toWinAnsiSafe(def.defaultValue));
    else lb.select(list[0]);
    lb.addToPage(page, { x, y, width: w, height: Math.max(54, h) });
    createdField = lb;
  } else if (def.fieldType === 'signature') {
    const { PDFArray, PDFNumber } = pdfLib;
    const sigH = Math.max(36, h);
    const sigWidget = doc.context.obj({
      Type: PDFName.of('Annot'),
      Subtype: PDFName.of('Widget'),
      FT: PDFName.of('Sig'),
      T: PDFString.of(toWinAnsiSafe(name)),
      TU: PDFString.of(toWinAnsiSafe(def.tooltip || `Signature field: ${name}`)),
      Rect: [x, y, x + w, y + sigH],
      P: page.ref,
      F: PDFNumber.of(4),
      MK: doc.context.obj({ BC: [0.2, 0.3, 0.45], BG: [0.97, 0.98, 1] }),
    });
    const sigRef = doc.context.register(sigWidget);
    const pageAnnots = page.node.lookup(PDFName.of('Annots'));
    if (pageAnnots instanceof PDFArray) pageAnnots.push(sigRef);
    else page.node.set(PDFName.of('Annots'), doc.context.obj([sigRef]));

    let acro = doc.catalog.lookup(PDFName.of('AcroForm'));
    if (!acro || typeof acro.lookup !== 'function') {
      acro = doc.context.obj({ Fields: [sigRef], SigFlags: PDFNumber.of(1) });
      doc.catalog.set(PDFName.of('AcroForm'), acro);
    } else {
      const fArr = acro.lookup(PDFName.of('Fields'));
      if (fArr instanceof PDFArray) fArr.push(sigRef);
      else acro.set(PDFName.of('Fields'), doc.context.obj([sigRef]));
      acro.set(PDFName.of('SigFlags'), PDFNumber.of(1));
    }
    createdField = null;
  } else {
    const tf = form.createTextField(name);
    if (def.fieldType === 'multiline') {
      try { tf.enableMultiline(); } catch {}
    }
    if (def.defaultValue) {
      tf.setText(toWinAnsiSafe(def.defaultValue));
    } else if (def.fieldType === 'date') {
      tf.setText('YYYY-MM-DD');
    }
    tf.addToPage(page, { x, y, width: w, height: h });
    createdField = tf;
  }

  // Configure Required flag and Accessible Tooltip (/TU)
  if (createdField) {
    if (def.required && typeof createdField.enableRequired === 'function') {
      try { createdField.enableRequired(); } catch {}
    }
    const tipText = String(def.tooltip || (def.fieldType === 'date' ? `${name} (Date YYYY-MM-DD)` : '')).trim();
    if (tipText && createdField.acroField?.dict) {
      try {
        createdField.acroField.dict.set(PDFName.of('TU'), PDFString.of(toWinAnsiSafe(tipText)));
      } catch {}
    }
  }

  return await doc.save({ useObjectStreams: true });
}

// Reorder PDF AcroForm /Fields array & page /Tabs /R to control keyboard tab navigation sequence
export async function reorderPdfFormTabOrder(pdfLib, buffer, orderedFieldNames = []) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const { PDFName, PDFArray } = pdfLib;
  const acro = doc.catalog.lookup(PDFName.of('AcroForm'));
  if (!acro || typeof acro.lookup !== 'function') return await doc.save({ useObjectStreams: true });
  const fieldsArr = acro.lookup(PDFName.of('Fields'));
  if (!(fieldsArr instanceof PDFArray)) return await doc.save({ useObjectStreams: true });

  const orderIdx = new Map(orderedFieldNames.map((n, i) => [n, i]));
  const entries = [];
  for (let i = 0; i < fieldsArr.size(); i++) {
    const ref = fieldsArr.get(i);
    const dict = fieldsArr.lookup(i);
    const tObj = dict?.lookup?.(PDFName.of('T'));
    const fName = tObj?.decodeText ? tObj.decodeText() : (tObj?.asString ? tObj.asString() : '');
    entries.push({ ref, order: orderIdx.has(fName) ? orderIdx.get(fName) : 10000 + i });
  }
  entries.sort((a, b) => a.order - b.order);
  const nextArr = PDFArray.withContext(doc.context);
  entries.forEach((e) => nextArr.push(e.ref));
  acro.set(PDFName.of('Fields'), nextArr);

  // Set page /Tabs /R (Row order) for standard viewer tab navigation
  doc.getPages().forEach((p) => {
    try { p.node.set(PDFName.of('Tabs'), PDFName.of('R')); } catch {}
  });

  return await doc.save({ useObjectStreams: true });
}

export async function exportPdfFormDataJson(pdfLib, buffer) {
  const fields = await getPdfFormFields(pdfLib, buffer);
  const data = {};
  for (const f of fields) {
    if (f.type === 'signature') continue;
    data[f.name] = f.value;
  }
  return {
    exportedAt: new Date().toISOString(),
    fieldCount: Object.keys(data).length,
    values: data,
    fields: data,
  };
}

export async function importPdfFormDataJson(pdfLib, buffer, payload, flatten = false) {
  const parsed = typeof payload === 'string' ? JSON.parse(payload) : payload;
  const values = parsed && typeof parsed.values === 'object'
    ? parsed.values
    : (parsed && typeof parsed.fields === 'object' ? parsed.fields : parsed);
  if (!values || typeof values !== 'object') {
    throw new Error('Invalid form data JSON. Expected an object of field name/value pairs.');
  }
  return await fillAndOptionallyFlattenForm(pdfLib, buffer, values, flatten);
}

