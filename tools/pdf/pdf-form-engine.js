// PDF AcroForm Engine: inspect fields (including signature fields), fill, flatten,
// and create fillable text, checkbox, and dropdown form fields.

import { toWinAnsiSafe } from './pdf-shared.js';

export async function getPdfFormFields(pdfLib, buffer) {
  const doc = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
  const form = doc.getForm();
  return form.getFields().map((f) => {
    const name = f.getName();
    const ctor = f.constructor?.name || 'Field';
    let type = 'text';
    let value = '';
    let options = [];
    let readOnly = false;
    try { readOnly = typeof f.isReadOnly === 'function' ? f.isReadOnly() : false; } catch {}

    if (ctor.includes('Signature')) {
      type = 'signature';
      value = 'Digital signature field (inspect in Protect & Secure)';
    } else if (ctor.includes('CheckBox')) {
      type = 'checkbox';
      try { value = f.isChecked(); } catch { value = false; }
    } else if (ctor.includes('Dropdown') || ctor.includes('OptionList')) {
      type = 'select';
      try { options = f.getOptions(); value = f.getSelected()?.[0] || ''; } catch {}
    } else if (ctor.includes('RadioGroup')) {
      type = 'radio';
      try { options = f.getOptions(); value = f.getSelected() || ''; } catch {}
    } else {
      type = 'text';
      try { value = f.getText() || ''; } catch {}
    }
    return { name, type, value, options, readOnly };
  });
}

export async function fillAndOptionallyFlattenForm(pdfLib, buffer, fieldValues = {}, flatten = false) {
  const doc = await pdfLib.PDFDocument.load(buffer);
  const form = doc.getForm();
  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in fieldValues)) continue;
    const val = fieldValues[name];
    const ctor = field.constructor?.name || '';
    try {
      if (ctor.includes('Signature')) continue;
      if (ctor.includes('CheckBox')) {
        if (val) field.check(); else field.uncheck();
      } else if (ctor.includes('Dropdown') || ctor.includes('OptionList') || ctor.includes('RadioGroup')) {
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
  const form = doc.getForm();
  const pages = doc.getPages();
  const page = pages[Math.max(0, Math.min(pages.length - 1, (Number(def.pageNum) || 1) - 1))];
  const { height } = page.getSize();
  const x = Math.max(12, Number(def.x ?? 48));
  const yFromTop = Math.max(12, Number(def.yFromTop ?? 120));
  const w = Math.max(18, Number(def.width ?? (def.fieldType === 'checkbox' ? 20 : 180)));
  const h = Math.max(16, Number(def.height ?? (def.fieldType === 'checkbox' ? 20 : 24)));
  const y = Math.max(12, height - yFromTop - h);

  if (def.fieldType === 'checkbox') {
    const cb = form.createCheckBox(name);
    cb.addToPage(page, { x, y, width: w, height: h });
    if (def.defaultChecked) cb.check();
  } else if (def.fieldType === 'dropdown') {
    const opts = String(def.options || def.defaultValue || 'Option 1, Option 2')
      .split(',')
      .map((s) => toWinAnsiSafe(s.trim()))
      .filter(Boolean);
    const dd = form.createDropdown(name);
    dd.addOptions(opts.length ? opts : ['Option 1', 'Option 2']);
    if (opts.length) dd.select(opts[0]);
    dd.addToPage(page, { x, y, width: w, height: h });
  } else {
    const tf = form.createTextField(name);
    if (def.defaultValue) tf.setText(toWinAnsiSafe(def.defaultValue));
    tf.addToPage(page, { x, y, width: w, height: h });
  }
  return await doc.save({ useObjectStreams: true });
}
