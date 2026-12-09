// Pure, unit-testable QR Code & Barcode Generator logic module.
// Works identically in browser ES modules and Node.js automated tests.

export const SOCIAL_PLATFORMS = {
  instagram: { label: 'Instagram', prefix: 'https://instagram.com/' },
  linkedin: { label: 'LinkedIn', prefix: 'https://linkedin.com/in/' },
  youtube: { label: 'YouTube', prefix: 'https://youtube.com/@' },
  twitter: { label: 'X (Twitter)', prefix: 'https://x.com/' },
  facebook: { label: 'Facebook', prefix: 'https://facebook.com/' },
  github: { label: 'GitHub', prefix: 'https://github.com/' },
  telegram: { label: 'Telegram', prefix: 'https://t.me/' },
};

function escapeWifi(str) {
  return String(str || '').replace(/([\\;,:"])/g, '\\$1');
}

function escapeVcard(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function buildQrPayload(type, data = {}) {
  switch (type) {
    case 'text': {
      const text = String(data.text || '').trim();
      if (!text) return { ok: false, error: 'Enter text to encode into the QR code.' };
      return { ok: true, payload: text };
    }
    case 'url': {
      let url = String(data.url || '').trim();
      if (!url) return { ok: false, error: 'Enter a website URL.' };
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(url)) url = 'https://' + url;
      try {
        new URL(url);
      } catch {
        return { ok: false, error: 'Enter a valid website URL (for example https://example.com).' };
      }
      return { ok: true, payload: url };
    }
    case 'email': {
      const to = String(data.to || '').trim();
      if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        return { ok: false, error: 'Enter a valid email address.' };
      }
      const params = [];
      if (data.subject?.trim()) params.push(`subject=${encodeURIComponent(data.subject.trim())}`);
      if (data.body?.trim()) params.push(`body=${encodeURIComponent(data.body.trim())}`);
      return { ok: true, payload: `mailto:${to}${params.length ? '?' + params.join('&') : ''}` };
    }
    case 'phone': {
      const phone = String(data.phone || '').replace(/[^\d+]/g, '');
      if (phone.replace(/\+/g, '').length < 5) {
        return { ok: false, error: 'Enter a valid phone number with country code if needed.' };
      }
      return { ok: true, payload: `tel:${phone}` };
    }
    case 'whatsapp': {
      const digits = String(data.phone || '').replace(/\D/g, '');
      if (digits.length < 7) {
        return { ok: false, error: 'Enter a WhatsApp number with country code (digits only, e.g. 919876543210).' };
      }
      const msg = String(data.message || '').trim();
      return { ok: true, payload: `https://wa.me/${digits}${msg ? '?text=' + encodeURIComponent(msg) : ''}` };
    }
    case 'wifi': {
      const ssid = String(data.ssid || '').trim();
      if (!ssid) return { ok: false, error: 'Enter the Wi-Fi network name (SSID).' };
      const enc = ['WPA', 'WEP', 'nopass'].includes(data.encryption) ? data.encryption : 'WPA';
      const pass = enc === 'nopass' ? '' : String(data.password || '');
      if (enc !== 'nopass' && !pass) {
        return { ok: false, error: 'Enter the Wi-Fi password or switch security to Open (nopass).' };
      }
      const hidden = data.hidden ? 'H:true;' : '';
      return { ok: true, payload: `WIFI:T:${enc};S:${escapeWifi(ssid)};P:${escapeWifi(pass)};${hidden};` };
    }
    case 'vcard': {
      const first = String(data.firstName || '').trim();
      const last = String(data.lastName || '').trim();
      const full = `${first} ${last}`.trim();
      if (!full && !String(data.org || '').trim()) {
        return { ok: false, error: 'Enter at least a first/last name or organization for the contact card.' };
      }
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `N:${escapeVcard(last)};${escapeVcard(first)};;;`,
        `FN:${escapeVcard(full || data.org)}`,
      ];
      if (data.org?.trim()) lines.push(`ORG:${escapeVcard(data.org.trim())}`);
      if (data.title?.trim()) lines.push(`TITLE:${escapeVcard(data.title.trim())}`);
      if (data.phone?.trim()) lines.push(`TEL;TYPE=CELL:${data.phone.trim()}`);
      if (data.email?.trim()) lines.push(`EMAIL:${data.email.trim()}`);
      if (data.website?.trim()) lines.push(`URL:${data.website.trim()}`);
      if (data.address?.trim()) lines.push(`ADR:;;${escapeVcard(data.address.trim())};;;;`);
      lines.push('END:VCARD');
      return { ok: true, payload: lines.join('\n') };
    }
    case 'sms': {
      const phone = String(data.phone || '').replace(/[^\d+]/g, '');
      if (phone.replace(/\+/g, '').length < 5) {
        return { ok: false, error: 'Enter a valid phone number for SMS.' };
      }
      const msg = String(data.message || '').trim();
      return { ok: true, payload: `SMSTO:${phone}:${msg}` };
    }
    case 'location': {
      const lat = Number(data.lat);
      const lng = Number(data.lng);
      if (
        String(data.lat ?? '').trim() === '' ||
        String(data.lng ?? '').trim() === '' ||
        Number.isNaN(lat) ||
        Number.isNaN(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return { ok: false, error: 'Enter valid Latitude (-90 to 90) and Longitude (-180 to 180).' };
      }
      const label = String(data.label || '').trim();
      return {
        ok: true,
        payload: label ? `geo:${lat},${lng}?q=${lat},${lng}(${encodeURIComponent(label)})` : `geo:${lat},${lng}`,
      };
    }
    case 'social': {
      const platform = SOCIAL_PLATFORMS[data.platform] ? data.platform : 'instagram';
      const raw = String(data.handle || '').trim();
      if (!raw) return { ok: false, error: 'Enter a username or full profile URL.' };
      if (/^https?:\/\//i.test(raw)) return { ok: true, payload: raw };
      const handle = raw.replace(/^@+/, '');
      return { ok: true, payload: SOCIAL_PLATFORMS[platform].prefix + encodeURIComponent(handle) };
    }
    default:
      return { ok: false, error: 'Unsupported QR code type.' };
  }
}

// Color luminance & contrast check to protect QR scannability
function hexToRgb(hex) {
  const clean = String(hex || '#000000').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function calcContrastRatio(hex1, hex2) {
  const lum = (hex) => {
    const [r, g, b] = hexToRgb(hex).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const l1 = lum(hex1);
  const l2 = lum(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// Check if module (r, c) is inside one of the three 7x7 QR finder eyes
function isFinderModule(r, c, count) {
  const topLeft = r < 7 && c < 7;
  const topRight = r < 7 && c >= count - 7;
  const bottomLeft = r >= count - 7 && c < 7;
  return topLeft || topRight || bottomLeft;
}

// Render styled QR code as crisp standalone SVG string (with optional embedded logo dataURL)
export function renderStyledQrSvg(qrMatrix, opts = {}) {
  const count = qrMatrix.size;
  const margin = Math.max(1, Math.min(10, Number(opts.margin ?? 4)));
  const size = Math.max(160, Math.min(2000, Number(opts.size ?? 320)));
  const fg = opts.fgColor || '#0f172a';
  const bg = opts.bgColor || '#ffffff';
  const dotStyle = opts.dotStyle || 'square'; // square | rounded | dots | classy
  const eyeStyle = opts.eyeStyle || 'square'; // square | rounded | circle
  const totalModules = count + margin * 2;
  const cell = size / totalModules;

  const shapes = [];
  shapes.push(`<rect width="${size}" height="${size}" fill="${bg}"/>`);

  // Draw the 3 finder patterns cleanly according to eyeStyle
  const eyes = [
    [0, 0],
    [0, count - 7],
    [count - 7, 0],
  ];
  for (const [er, ec] of eyes) {
    const ox = (ec + margin) * cell;
    const oy = (er + margin) * cell;
    const outer = 7 * cell;
    const mid = 5 * cell;
    const inner = 3 * cell;
    if (eyeStyle === 'circle') {
      const cx = ox + outer / 2;
      const cy = oy + outer / 2;
      shapes.push(`<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(outer / 2).toFixed(2)}" fill="${fg}"/>`);
      shapes.push(`<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(mid / 2).toFixed(2)}" fill="${bg}"/>`);
      shapes.push(`<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(inner / 2).toFixed(2)}" fill="${fg}"/>`);
    } else {
      const rOuter = eyeStyle === 'rounded' ? cell * 1.6 : 0;
      const rMid = eyeStyle === 'rounded' ? cell * 1.0 : 0;
      const rInner = eyeStyle === 'rounded' ? cell * 0.75 : 0;
      shapes.push(`<rect x="${ox.toFixed(2)}" y="${oy.toFixed(2)}" width="${outer.toFixed(2)}" height="${outer.toFixed(2)}" rx="${rOuter.toFixed(2)}" fill="${fg}"/>`);
      shapes.push(`<rect x="${(ox + cell).toFixed(2)}" y="${(oy + cell).toFixed(2)}" width="${mid.toFixed(2)}" height="${mid.toFixed(2)}" rx="${rMid.toFixed(2)}" fill="${bg}"/>`);
      shapes.push(`<rect x="${(ox + cell * 2).toFixed(2)}" y="${(oy + cell * 2).toFixed(2)}" width="${inner.toFixed(2)}" height="${inner.toFixed(2)}" rx="${rInner.toFixed(2)}" fill="${fg}"/>`);
    }
  }

  // Optional logo safe zone in center (capped at 22% of matrix width for guaranteed scannability with EC H)
  const hasLogo = Boolean(opts.logoDataUrl);
  const logoRatio = Math.min(0.24, Math.max(0.12, Number(opts.logoScale ?? 0.2)));
  const logoBoxPx = hasLogo ? size * logoRatio : 0;
  const logoPadPx = hasLogo ? Math.max(4, cell * 0.75) : 0;
  const clearHalf = (logoBoxPx + logoPadPx * 2) / 2;
  const centerPx = size / 2;

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (isFinderModule(r, c, count)) continue;
      if (!qrMatrix.get(r, c)) continue;
      const x = (c + margin) * cell;
      const y = (r + margin) * cell;
      const mx = x + cell / 2;
      const my = y + cell / 2;
      if (hasLogo && Math.abs(mx - centerPx) < clearHalf && Math.abs(my - centerPx) < clearHalf) {
        continue;
      }
      if (dotStyle === 'dots') {
        shapes.push(`<circle cx="${mx.toFixed(2)}" cy="${my.toFixed(2)}" r="${(cell * 0.43).toFixed(2)}" fill="${fg}"/>`);
      } else if (dotStyle === 'rounded') {
        const pad = cell * 0.06;
        const w = cell - pad * 2;
        shapes.push(`<rect x="${(x + pad).toFixed(2)}" y="${(y + pad).toFixed(2)}" width="${w.toFixed(2)}" height="${w.toFixed(2)}" rx="${(w * 0.34).toFixed(2)}" fill="${fg}"/>`);
      } else if (dotStyle === 'classy') {
        const pad = cell * 0.05;
        const w = cell - pad * 2;
        shapes.push(`<rect x="${(x + pad).toFixed(2)}" y="${(y + pad).toFixed(2)}" width="${w.toFixed(2)}" height="${w.toFixed(2)}" rx="${(w * 0.48).toFixed(2)}" fill="${fg}"/>`);
      } else {
        // Overlap by 0.25px to eliminate hairline antialiasing seams between square modules
        shapes.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${(cell + 0.25).toFixed(2)}" height="${(cell + 0.25).toFixed(2)}" fill="${fg}"/>`);
      }
    }
  }

  if (hasLogo) {
    const bgX = centerPx - clearHalf;
    const bgSize = clearHalf * 2;
    const imgX = centerPx - logoBoxPx / 2;
    shapes.push(`<rect x="${bgX.toFixed(2)}" y="${bgX.toFixed(2)}" width="${bgSize.toFixed(2)}" height="${bgSize.toFixed(2)}" rx="${Math.max(4, logoBoxPx * 0.14).toFixed(2)}" fill="${bg}"/>`);
    shapes.push(`<image href="${opts.logoDataUrl}" x="${imgX.toFixed(2)}" y="${imgX.toFixed(2)}" width="${logoBoxPx.toFixed(2)}" height="${logoBoxPx.toFixed(2)}" preserveAspectRatio="xMidYMid meet"/>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" shape-rendering="${dotStyle === 'square' && eyeStyle === 'square' ? 'crispEdges' : 'geometricPrecision'}">${shapes.join('')}</svg>`;
}

// GS1/EAN/UPC Modulo-10 check digit helper
export function computeEanCheckDigit(digits) {
  let sum = 0;
  const len = digits.length;
  for (let i = 0; i < len; i++) {
    const d = Number(digits[len - 1 - i]);
    sum += d * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export const BARCODE_FORMATS = {
  CODE128: {
    label: 'CODE 128',
    sample: 'SF-2026-00123',
    hint: 'Full ASCII letters, numbers, and symbols (recommended for logistics & dockets).',
  },
  CODE39: {
    label: 'CODE 39',
    sample: 'RECALL-1234',
    hint: 'Uppercase A–Z, digits 0–9, space, and - . $ / + % characters.',
  },
  EAN13: {
    label: 'EAN-13',
    sample: '5901234123457',
    hint: '12 digits (check digit auto-added) or 13 digits with valid GS1 check digit.',
  },
  EAN8: {
    label: 'EAN-8',
    sample: '96385074',
    hint: '7 digits (check digit auto-added) or 8 digits with valid check digit.',
  },
  UPC: {
    label: 'UPC-A',
    sample: '123456789012',
    hint: '11 digits (check digit auto-added) or 12 digits with valid check digit.',
  },
  UPCE: {
    label: 'UPC-E',
    sample: '01234565',
    hint: '6 digits (middle), 7 digits starting with 0, or 8 digits starting with 0 + valid check digit.',
  },
  ITF: {
    label: 'ITF (Interleaved 2 of 5)',
    sample: '12345678',
    hint: 'Even number of numeric digits only (minimum 2 digits).',
  },
  ITF14: {
    label: 'ITF-14',
    sample: '10012345000017',
    hint: '13 digits (check digit auto-added) or 14 digits with valid check digit.',
  },
  codabar: {
    label: 'Codabar',
    sample: 'A12345678B',
    hint: 'Digits 0–9 and - $ : / . + (optional A–D start/stop characters).',
  },
  MSI: {
    label: 'MSI Plessey',
    sample: '1234567',
    hint: 'Numeric digits 0–9 only.',
  },
  pharmacode: {
    label: 'Pharmacode',
    sample: '12345',
    hint: 'Whole integer between 3 and 131070.',
  },
};

export function validateBarcodeValue(format, rawValue) {
  const val = String(rawValue ?? '').trim();
  if (!val) return { ok: false, error: 'Enter a barcode value.' };

  switch (format) {
    case 'CODE128': {
      // Printable ASCII 0x20-0x7E
      if (!/^[\x20-\x7E]+$/.test(val)) {
        return { ok: false, error: 'CODE 128 supports standard ASCII letters, numbers, and punctuation only.' };
      }
      return { ok: true, normalized: val };
    }
    case 'CODE39': {
      const upper = val.toUpperCase();
      if (!/^[0-9A-Z\-. $/+%]+$/.test(upper)) {
        return { ok: false, error: 'CODE 39 allows only A–Z, 0–9, spaces, and - . $ / + %.' };
      }
      return { ok: true, normalized: upper };
    }
    case 'EAN13': {
      if (!/^\d{12,13}$/.test(val)) {
        return { ok: false, error: 'EAN-13 requires exactly 12 digits (auto check digit) or 13 digits.' };
      }
      const expected = computeEanCheckDigit(val.slice(0, 12));
      if (val.length === 13 && Number(val[12]) !== expected) {
        return { ok: false, error: `Invalid EAN-13 check digit. Expected ${expected} at the end (${val.slice(0, 12)}${expected}).` };
      }
      return { ok: true, normalized: val.slice(0, 12) + expected };
    }
    case 'EAN8': {
      if (!/^\d{7,8}$/.test(val)) {
        return { ok: false, error: 'EAN-8 requires exactly 7 digits (auto check digit) or 8 digits.' };
      }
      const expected = computeEanCheckDigit(val.slice(0, 7));
      if (val.length === 8 && Number(val[7]) !== expected) {
        return { ok: false, error: `Invalid EAN-8 check digit. Expected ${expected} (${val.slice(0, 7)}${expected}).` };
      }
      return { ok: true, normalized: val.slice(0, 7) + expected };
    }
    case 'UPC': {
      if (!/^\d{11,12}$/.test(val)) {
        return { ok: false, error: 'UPC-A requires exactly 11 digits (auto check digit) or 12 digits.' };
      }
      const expected = computeEanCheckDigit(val.slice(0, 11));
      if (val.length === 12 && Number(val[11]) !== expected) {
        return { ok: false, error: `Invalid UPC-A check digit. Expected ${expected} (${val.slice(0, 11)}${expected}).` };
      }
      return { ok: true, normalized: val.slice(0, 11) + expected };
    }
    case 'UPCE': {
      if (!/^\d{6,8}$/.test(val)) {
        return { ok: false, error: 'UPC-E requires 6 digits, or 7–8 digits starting with 0 or 1.' };
      }
      if ((val.length === 7 || val.length === 8) && !/^[01]/.test(val)) {
        return { ok: false, error: '7- or 8-digit UPC-E codes must start with 0 or 1.' };
      }
      return { ok: true, normalized: val };
    }
    case 'ITF': {
      if (!/^\d+$/.test(val) || val.length < 2 || val.length % 2 !== 0) {
        return { ok: false, error: 'ITF requires an even number of digits (e.g. 2, 4, 6, 8 digits).' };
      }
      return { ok: true, normalized: val };
    }
    case 'ITF14': {
      if (!/^\d{13,14}$/.test(val)) {
        return { ok: false, error: 'ITF-14 requires exactly 13 digits (auto check digit) or 14 digits.' };
      }
      const expected = computeEanCheckDigit(val.slice(0, 13));
      if (val.length === 14 && Number(val[13]) !== expected) {
        return { ok: false, error: `Invalid ITF-14 check digit. Expected ${expected} (${val.slice(0, 13)}${expected}).` };
      }
      return { ok: true, normalized: val.slice(0, 13) + expected };
    }
    case 'codabar': {
      if (!/^[A-Da-d]?[0-9\-$:/.+]+[A-Da-d]?$/.test(val)) {
        return { ok: false, error: 'Codabar allows digits 0–9 and - $ : / . + with optional A–D start/stop.' };
      }
      return { ok: true, normalized: val.toUpperCase() };
    }
    case 'MSI': {
      if (!/^\d+$/.test(val)) {
        return { ok: false, error: 'MSI supports numeric digits 0–9 only.' };
      }
      return { ok: true, normalized: val };
    }
    case 'pharmacode': {
      if (!/^\d+$/.test(val)) {
        return { ok: false, error: 'Pharmacode requires an integer between 3 and 131070.' };
      }
      const num = Number(val);
      if (num < 3 || num > 131070) {
        return { ok: false, error: 'Pharmacode value must be between 3 and 131070.' };
      }
      return { ok: true, normalized: String(num) };
    }
    default:
      return { ok: false, error: `Unsupported barcode format: ${format}` };
  }
}

// Parse pasted lines or uploaded CSV/TXT into [{ value, label }] entries
export function parseBulkInput(rawText) {
  const lines = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Simple RFC-4180 CSV column splitter for up to 2 columns (value, optional label)
    const cols = [];
    let cur = '';
    let inQuotes = false;
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (ch === '"') {
        if (inQuotes && line[j + 1] === '"') {
          cur += '"';
          j++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if ((ch === ',' || ch === '\t') && !inQuotes) {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());

    const val = cols[0] || '';
    const label = cols[1] || val;
    if (!val) continue;

    // Skip obvious CSV header row on line 0
    if (
      i === 0 &&
      cols.length >= 1 &&
      /^(value|code|barcode|qr|docket|docket\s*number|text|data|id)$/i.test(val) &&
      (cols.length === 1 || /^(label|name|title|caption|description|vendor)$/i.test(cols[1] || ''))
    ) {
      continue;
    }
    items.push({ value: val, label });
  }
  return items;
}
