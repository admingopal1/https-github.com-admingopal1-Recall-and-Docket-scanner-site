// Pure, unit-testable QR Code & Barcode Studio engine.
// Supports 14 QR types, gradients, frames, logo safe zones, 11 validated barcode formats,
// multi-column CSV/XLSX bulk parsing with duplicate detection, and label SVG composition.

export const SOCIAL_PLATFORMS = {
  instagram: { label: 'Instagram', prefix: 'https://instagram.com/' },
  linkedin: { label: 'LinkedIn', prefix: 'https://linkedin.com/in/' },
  youtube: { label: 'YouTube', prefix: 'https://youtube.com/@' },
  twitter: { label: 'X (Twitter)', prefix: 'https://x.com/' },
  facebook: { label: 'Facebook', prefix: 'https://facebook.com/' },
  github: { label: 'GitHub', prefix: 'https://github.com/' },
  telegram: { label: 'Telegram', prefix: 'https://t.me/' },
};

export const QR_DESIGN_PRESETS = [
  { id: 'classic', label: 'Classic Slate', fg: '#0f172a', fg2: '#0f172a', grad: false, bg: '#ffffff', dot: 'square', eye: 'square', frame: 'none', frameText: 'SCAN ME' },
  { id: 'cobalt', label: 'Cobalt Brand', fg: '#1d4ed8', fg2: '#0f172a', grad: true, bg: '#ffffff', dot: 'rounded', eye: 'rounded', frame: 'bottom-bar', frameText: 'SCAN ME' },
  { id: 'emerald', label: 'Emerald Tech', fg: '#047857', fg2: '#0f766e', grad: true, bg: '#ffffff', dot: 'dots', eye: 'circle', frame: 'card-frame', frameText: 'OPEN LINK' },
  { id: 'indigo', label: 'Royal Indigo', fg: '#4338ca', fg2: '#1e3a8a', grad: true, bg: '#ffffff', dot: 'classy', eye: 'leaf', frame: 'bottom-bar', frameText: 'SCAN HERE' },
  { id: 'thermal', label: 'Thermal Print', fg: '#000000', fg2: '#000000', grad: false, bg: '#ffffff', dot: 'square', eye: 'square', frame: 'top-bottom', frameText: 'VERIFIED' },
  { id: 'crimson', label: 'Crimson Retail', fg: '#991b1b', fg2: '#0f172a', grad: true, bg: '#ffffff', dot: 'diamond', eye: 'rounded', frame: 'card-frame', frameText: 'SCAN TO PAY' },
];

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

function formatIcalDate(dtStr) {
  const s = String(dtStr || '').trim();
  if (!s) return '';
  // Accept YYYY-MM-DDTHH:mm or YYYY-MM-DD
  const clean = s.replace(/[-:]/g, '');
  if (/^\d{8}T\d{4}$/.test(clean)) return clean + '00';
  if (/^\d{8}T\d{6}Z?$/.test(clean)) return clean;
  if (/^\d{8}$/.test(clean)) return clean + 'T090000';
  return '';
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
    case 'business': {
      const company = String(data.company || '').trim();
      const contact = String(data.contactName || '').trim();
      if (!company) return { ok: false, error: 'Enter the business / company name.' };
      const dept = String(data.department || '').trim();
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${escapeVcard(contact || company)}`,
        `ORG:${escapeVcard(company)}${dept ? ';' + escapeVcard(dept) : ''}`,
      ];
      if (data.role?.trim()) lines.push(`TITLE:${escapeVcard(data.role.trim())}`);
      if (data.workPhone?.trim()) lines.push(`TEL;TYPE=WORK,VOICE:${data.workPhone.trim()}`);
      if (data.mobilePhone?.trim()) lines.push(`TEL;TYPE=CELL:${data.mobilePhone.trim()}`);
      if (data.email?.trim()) lines.push(`EMAIL;TYPE=WORK:${data.email.trim()}`);
      if (data.website?.trim()) lines.push(`URL:${data.website.trim()}`);
      if (data.address?.trim()) lines.push(`ADR;TYPE=WORK:;;${escapeVcard(data.address.trim())};;;;`);
      if (data.note?.trim()) lines.push(`NOTE:${escapeVcard(data.note.trim())}`);
      lines.push('END:VCARD');
      return { ok: true, payload: lines.join('\n') };
    }
    case 'event': {
      const title = String(data.title || '').trim();
      if (!title) return { ok: false, error: 'Enter an event title.' };
      const start = formatIcalDate(data.start);
      if (!start) return { ok: false, error: 'Select a valid event start date & time.' };
      const end = formatIcalDate(data.end) || start;
      const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'BEGIN:VEVENT',
        `SUMMARY:${escapeVcard(title)}`,
        `DTSTART:${start}`,
        `DTEND:${end}`,
      ];
      if (data.location?.trim()) lines.push(`LOCATION:${escapeVcard(data.location.trim())}`);
      if (data.description?.trim()) lines.push(`DESCRIPTION:${escapeVcard(data.description.trim())}`);
      lines.push('END:VEVENT', 'END:VCALENDAR');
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
    case 'app': {
      const store = data.store || 'custom';
      const raw = String(data.appUrl || '').trim();
      if (!raw) return { ok: false, error: 'Enter the App Store / Play Store URL or package ID.' };
      if (/^https?:\/\//i.test(raw)) return { ok: true, payload: raw };
      if (store === 'play') return { ok: true, payload: `https://play.google.com/store/apps/details?id=${encodeURIComponent(raw)}` };
      if (store === 'ios') return { ok: true, payload: `https://apps.apple.com/app/id${encodeURIComponent(raw.replace(/^id/i, ''))}` };
      return { ok: true, payload: 'https://' + raw };
    }
    case 'payment': {
      const std = data.standard || 'upi';
      if (std === 'sepa') {
        const name = String(data.payeeName || '').trim();
        const iban = String(data.payeeId || '').replace(/\s+/g, '').toUpperCase();
        if (!name || iban.length < 15) {
          return { ok: false, error: 'Enter beneficiary name and valid IBAN for SEPA EPC payment QR.' };
        }
        const amtNum = Number(data.amount);
        const amtStr = !Number.isNaN(amtNum) && amtNum > 0 ? `EUR${amtNum.toFixed(2)}` : '';
        const note = String(data.note || '').trim().slice(0, 140);
        const bic = String(data.bic || '').trim().toUpperCase();
        const payload = ['BCD', '002', '1', 'SCT', bic, name.slice(0, 70), iban, amtStr, '', '', note].join('\n');
        return { ok: true, payload };
      } else {
        // UPI Payment Standard (NPCI)
        const vpa = String(data.payeeId || '').trim();
        const name = String(data.payeeName || '').trim();
        if (!vpa || !/^[\w.-]+@[\w.-]+$/.test(vpa)) {
          return { ok: false, error: 'Enter a valid UPI ID (e.g. merchant@upi or name@okaxis).' };
        }
        if (!name) return { ok: false, error: 'Enter the payee / merchant name.' };
        const params = [`pa=${encodeURIComponent(vpa)}`, `pn=${encodeURIComponent(name)}`, 'cu=INR'];
        const amt = Number(data.amount);
        if (String(data.amount ?? '').trim() !== '' && !Number.isNaN(amt) && amt > 0) {
          params.push(`am=${amt.toFixed(2)}`);
        }
        if (data.note?.trim()) params.push(`tn=${encodeURIComponent(data.note.trim().slice(0, 80))}`);
        return { ok: true, payload: `upi://pay?${params.join('&')}` };
      }
    }
    default:
      return { ok: false, error: 'Unsupported QR code type.' };
  }
}

// Color luminance & contrast check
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

function isFinderModule(r, c, count) {
  return (r < 7 && c < 7) || (r < 7 && c >= count - 7) || (r >= count - 7 && c < 7);
}

function escapeXml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Render styled QR code as crisp standalone SVG string (gradients, 5 dot styles, 4 eye styles, frames + CTA, logo)
export function renderStyledQrSvg(qrMatrix, opts = {}) {
  const count = qrMatrix.size;
  const margin = Math.max(1, Math.min(10, Number(opts.margin ?? 4)));
  const qrSize = Math.max(160, Math.min(2000, Number(opts.size ?? 360)));
  const fg = opts.fgColor || '#0f172a';
  const fg2 = opts.fgColor2 || fg;
  const useGradient = Boolean(opts.useGradient && fg2 && fg2 !== fg);
  const gradDir = opts.gradientDir || 'diag'; // diag | vert | horiz
  const bg = opts.bgColor || '#ffffff';
  const dotStyle = opts.dotStyle || 'square'; // square | rounded | dots | classy | diamond
  const eyeStyle = opts.eyeStyle || 'square'; // square | rounded | circle | leaf
  const frameStyle = opts.frameStyle || 'none'; // none | bottom-bar | card-frame | top-bottom
  const frameText = String(opts.frameText || 'SCAN ME').trim().slice(0, 32);
  const frameColor = opts.frameColor || fg;

  const padFrame = frameStyle === 'none' ? 0 : Math.round(qrSize * 0.05);
  const topBanner = frameStyle === 'top-bottom' ? Math.round(qrSize * 0.12) : 0;
  const botBanner = frameStyle === 'none' ? 0 : Math.round(qrSize * 0.15);
  const totalW = qrSize + padFrame * 2;
  const totalH = qrSize + padFrame * 2 + topBanner + botBanner;
  const qrOffX = padFrame;
  const qrOffY = padFrame + topBanner;

  const totalModules = count + margin * 2;
  const cell = qrSize / totalModules;
  const fillRef = useGradient ? 'url(#qrFgGrad)' : fg;

  const defs = [];
  if (useGradient) {
    const x2 = gradDir === 'vert' ? '0%' : '100%';
    const y2 = gradDir === 'horiz' ? '0%' : '100%';
    defs.push(
      `<linearGradient id="qrFgGrad" x1="0%" y1="0%" x2="${x2}" y2="${y2}">` +
        `<stop offset="0%" stop-color="${fg}"/>` +
        `<stop offset="100%" stop-color="${fg2}"/>` +
      `</linearGradient>`
    );
  }

  const shapes = [];
  if (frameStyle === 'card-frame') {
    shapes.push(`<rect width="${totalW}" height="${totalH}" rx="${Math.round(qrSize * 0.06)}" fill="${frameColor}"/>`);
    shapes.push(`<rect x="${qrOffX}" y="${qrOffY}" width="${qrSize}" height="${qrSize}" rx="${Math.round(qrSize * 0.035)}" fill="${bg}"/>`);
  } else if (frameStyle === 'bottom-bar' || frameStyle === 'top-bottom') {
    shapes.push(`<rect width="${totalW}" height="${totalH}" rx="${Math.round(qrSize * 0.04)}" fill="${bg}" stroke="${frameColor}" stroke-width="${Math.max(2, Math.round(qrSize * 0.012))}"/>`);
    shapes.push(`<rect x="${qrOffX}" y="${qrOffY}" width="${qrSize}" height="${qrSize}" fill="${bg}"/>`);
  } else {
    shapes.push(`<rect width="${totalW}" height="${totalH}" fill="${bg}"/>`);
  }

  // Finder eyes
  const eyes = [
    [0, 0],
    [0, count - 7],
    [count - 7, 0],
  ];
  for (const [er, ec] of eyes) {
    const ox = qrOffX + (ec + margin) * cell;
    const oy = qrOffY + (er + margin) * cell;
    const outer = 7 * cell;
    const mid = 5 * cell;
    const inner = 3 * cell;
    if (eyeStyle === 'circle') {
      const cx = ox + outer / 2;
      const cy = oy + outer / 2;
      shapes.push(`<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(outer / 2).toFixed(2)}" fill="${fillRef}"/>`);
      shapes.push(`<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(mid / 2).toFixed(2)}" fill="${bg}"/>`);
      shapes.push(`<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(inner / 2).toFixed(2)}" fill="${fillRef}"/>`);
    } else if (eyeStyle === 'leaf') {
      const rO = cell * 2.2;
      const rM = cell * 1.4;
      const rI = cell * 1.0;
      shapes.push(`<rect x="${ox.toFixed(2)}" y="${oy.toFixed(2)}" width="${outer.toFixed(2)}" height="${outer.toFixed(2)}" rx="${rO.toFixed(2)}" fill="${fillRef}"/>`);
      shapes.push(`<rect x="${(ox + cell).toFixed(2)}" y="${(oy + cell).toFixed(2)}" width="${mid.toFixed(2)}" height="${mid.toFixed(2)}" rx="${rM.toFixed(2)}" fill="${bg}"/>`);
      shapes.push(`<rect x="${(ox + cell * 2).toFixed(2)}" y="${(oy + cell * 2).toFixed(2)}" width="${inner.toFixed(2)}" height="${inner.toFixed(2)}" rx="${rI.toFixed(2)}" fill="${fillRef}"/>`);
    } else {
      const rOuter = eyeStyle === 'rounded' ? cell * 1.5 : 0;
      const rMid = eyeStyle === 'rounded' ? cell * 0.95 : 0;
      const rInner = eyeStyle === 'rounded' ? cell * 0.7 : 0;
      shapes.push(`<rect x="${ox.toFixed(2)}" y="${oy.toFixed(2)}" width="${outer.toFixed(2)}" height="${outer.toFixed(2)}" rx="${rOuter.toFixed(2)}" fill="${fillRef}"/>`);
      shapes.push(`<rect x="${(ox + cell).toFixed(2)}" y="${(oy + cell).toFixed(2)}" width="${mid.toFixed(2)}" height="${mid.toFixed(2)}" rx="${rMid.toFixed(2)}" fill="${bg}"/>`);
      shapes.push(`<rect x="${(ox + cell * 2).toFixed(2)}" y="${(oy + cell * 2).toFixed(2)}" width="${inner.toFixed(2)}" height="${inner.toFixed(2)}" rx="${rInner.toFixed(2)}" fill="${fillRef}"/>`);
    }
  }

  // Safe center logo clear zone (max 24% of QR size with EC H)
  const hasLogo = Boolean(opts.logoDataUrl);
  const logoRatio = Math.min(0.24, Math.max(0.12, Number(opts.logoScale ?? 0.2)));
  const logoBoxPx = hasLogo ? qrSize * logoRatio : 0;
  const logoPadPx = hasLogo ? Math.max(4, cell * 0.75) : 0;
  const clearHalf = (logoBoxPx + logoPadPx * 2) / 2;
  const cxQr = qrOffX + qrSize / 2;
  const cyQr = qrOffY + qrSize / 2;

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (isFinderModule(r, c, count)) continue;
      if (!qrMatrix.get(r, c)) continue;
      const x = qrOffX + (c + margin) * cell;
      const y = qrOffY + (r + margin) * cell;
      const mx = x + cell / 2;
      const my = y + cell / 2;
      if (hasLogo && Math.abs(mx - cxQr) < clearHalf && Math.abs(my - cyQr) < clearHalf) continue;

      if (dotStyle === 'dots') {
        shapes.push(`<circle cx="${mx.toFixed(2)}" cy="${my.toFixed(2)}" r="${(cell * 0.43).toFixed(2)}" fill="${fillRef}"/>`);
      } else if (dotStyle === 'diamond') {
        const half = cell * 0.48;
        shapes.push(`<polygon points="${mx.toFixed(2)},${(my - half).toFixed(2)} ${(mx + half).toFixed(2)},${my.toFixed(2)} ${mx.toFixed(2)},${(my + half).toFixed(2)} ${(mx - half).toFixed(2)},${my.toFixed(2)}" fill="${fillRef}"/>`);
      } else if (dotStyle === 'rounded') {
        const pad = cell * 0.06;
        const w = cell - pad * 2;
        shapes.push(`<rect x="${(x + pad).toFixed(2)}" y="${(y + pad).toFixed(2)}" width="${w.toFixed(2)}" height="${w.toFixed(2)}" rx="${(w * 0.34).toFixed(2)}" fill="${fillRef}"/>`);
      } else if (dotStyle === 'classy') {
        const pad = cell * 0.05;
        const w = cell - pad * 2;
        shapes.push(`<rect x="${(x + pad).toFixed(2)}" y="${(y + pad).toFixed(2)}" width="${w.toFixed(2)}" height="${w.toFixed(2)}" rx="${(w * 0.48).toFixed(2)}" fill="${fillRef}"/>`);
      } else {
        shapes.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${(cell + 0.25).toFixed(2)}" height="${(cell + 0.25).toFixed(2)}" fill="${fillRef}"/>`);
      }
    }
  }

  if (hasLogo) {
    const bgX = cxQr - clearHalf;
    const bgY = cyQr - clearHalf;
    const bgSize = clearHalf * 2;
    const imgX = cxQr - logoBoxPx / 2;
    const imgY = cyQr - logoBoxPx / 2;
    const logoRadius = opts.logoShape === 'circle' ? bgSize / 2 : Math.max(4, logoBoxPx * 0.14);
    shapes.push(`<rect x="${bgX.toFixed(2)}" y="${bgY.toFixed(2)}" width="${bgSize.toFixed(2)}" height="${bgSize.toFixed(2)}" rx="${logoRadius.toFixed(2)}" fill="${bg}"/>`);
    shapes.push(`<image href="${opts.logoDataUrl}" x="${imgX.toFixed(2)}" y="${imgY.toFixed(2)}" width="${logoBoxPx.toFixed(2)}" height="${logoBoxPx.toFixed(2)}" preserveAspectRatio="xMidYMid meet"/>`);
  }

  // Frame CTA Banner
  if (frameStyle !== 'none' && frameText) {
    const fontSize = Math.max(14, Math.round(qrSize * 0.068));
    if (frameStyle === 'card-frame') {
      const ty = qrOffY + qrSize + botBanner * 0.62;
      shapes.push(`<text x="${(totalW / 2).toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="1.2">${escapeXml(frameText)}</text>`);
    } else if (frameStyle === 'bottom-bar') {
      const barY = qrOffY + qrSize + padFrame * 0.4;
      const barH = botBanner - padFrame * 0.4;
      shapes.push(`<rect x="${qrOffX}" y="${barY.toFixed(1)}" width="${qrSize}" height="${barH.toFixed(1)}" rx="${Math.round(qrSize * 0.025)}" fill="${frameColor}"/>`);
      shapes.push(`<text x="${(totalW / 2).toFixed(1)}" y="${(barY + barH * 0.68).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="1.2">${escapeXml(frameText)}</text>`);
    } else if (frameStyle === 'top-bottom') {
      const topY = padFrame + topBanner * 0.68;
      shapes.push(`<text x="${(totalW / 2).toFixed(1)}" y="${topY.toFixed(1)}" text-anchor="middle" fill="${frameColor}" font-family="Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif" font-size="${Math.round(fontSize * 0.85)}" font-weight="800" letter-spacing="1.4">${escapeXml(frameText)}</text>`);
      const botY = qrOffY + qrSize + botBanner * 0.65;
      shapes.push(`<text x="${(totalW / 2).toFixed(1)}" y="${botY.toFixed(1)}" text-anchor="middle" fill="#475569" font-family="ui-monospace, Menlo, monospace" font-size="${Math.round(fontSize * 0.62)}" font-weight="700">SCAN WITH CAMERA</text>`);
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" shape-rendering="${dotStyle === 'square' && eyeStyle === 'square' && !useGradient ? 'crispEdges' : 'geometricPrecision'}">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${shapes.join('')}</svg>`;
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
  CODE128: { label: 'CODE 128', sample: 'SF-2026-00123', hint: 'Full ASCII letters, numbers, and symbols (recommended for logistics & dockets).' },
  CODE39: { label: 'CODE 39', sample: 'RECALL-1234', hint: 'Uppercase A–Z, digits 0–9, space, and - . $ / + % characters.' },
  EAN13: { label: 'EAN-13', sample: '5901234123457', hint: '12 digits (check digit auto-added) or 13 digits with valid GS1 check digit.' },
  EAN8: { label: 'EAN-8', sample: '96385074', hint: '7 digits (check digit auto-added) or 8 digits with valid check digit.' },
  UPC: { label: 'UPC-A', sample: '123456789012', hint: '11 digits (check digit auto-added) or 12 digits with valid check digit.' },
  UPCE: { label: 'UPC-E', sample: '01234565', hint: '6 digits (middle), 7 digits starting with 0, or 8 digits starting with 0 + valid check digit.' },
  ITF: { label: 'ITF (Interleaved 2 of 5)', sample: '12345678', hint: 'Even number of numeric digits only (minimum 2 digits).' },
  ITF14: { label: 'ITF-14', sample: '10012345000017', hint: '13 digits (check digit auto-added) or 14 digits with valid check digit.' },
  codabar: { label: 'Codabar', sample: 'A12345678B', hint: 'Digits 0–9 and - $ : / . + (optional A–D start/stop characters).' },
  MSI: { label: 'MSI Plessey', sample: '1234567', hint: 'Numeric digits 0–9 only.' },
  pharmacode: { label: 'Pharmacode', sample: '12345', hint: 'Whole integer between 3 and 131070.' },
};

export function validateBarcodeValue(format, rawValue) {
  const val = String(rawValue ?? '').trim();
  if (!val) return { ok: false, error: 'Enter a barcode value.' };

  switch (format) {
    case 'CODE128':
      if (!/^[\x20-\x7E]+$/.test(val)) return { ok: false, error: 'CODE 128 supports standard ASCII characters only.' };
      return { ok: true, normalized: val };
    case 'CODE39': {
      const upper = val.toUpperCase();
      if (!/^[0-9A-Z\-. $/+%]+$/.test(upper)) return { ok: false, error: 'CODE 39 allows only A–Z, 0–9, spaces, and - . $ / + %.' };
      return { ok: true, normalized: upper };
    }
    case 'EAN13': {
      if (!/^\d{12,13}$/.test(val)) return { ok: false, error: 'EAN-13 requires 12 digits (auto check digit) or 13 digits.' };
      const expected = computeEanCheckDigit(val.slice(0, 12));
      if (val.length === 13 && Number(val[12]) !== expected) {
        return { ok: false, error: `Invalid EAN-13 check digit. Expected ${expected} (${val.slice(0, 12)}${expected}).` };
      }
      return { ok: true, normalized: val.slice(0, 12) + expected, checkDigit: expected };
    }
    case 'EAN8': {
      if (!/^\d{7,8}$/.test(val)) return { ok: false, error: 'EAN-8 requires 7 digits (auto check digit) or 8 digits.' };
      const expected = computeEanCheckDigit(val.slice(0, 7));
      if (val.length === 8 && Number(val[7]) !== expected) {
        return { ok: false, error: `Invalid EAN-8 check digit. Expected ${expected} (${val.slice(0, 7)}${expected}).` };
      }
      return { ok: true, normalized: val.slice(0, 7) + expected, checkDigit: expected };
    }
    case 'UPC': {
      if (!/^\d{11,12}$/.test(val)) return { ok: false, error: 'UPC-A requires 11 digits (auto check digit) or 12 digits.' };
      const expected = computeEanCheckDigit(val.slice(0, 11));
      if (val.length === 12 && Number(val[11]) !== expected) {
        return { ok: false, error: `Invalid UPC-A check digit. Expected ${expected} (${val.slice(0, 11)}${expected}).` };
      }
      return { ok: true, normalized: val.slice(0, 11) + expected, checkDigit: expected };
    }
    case 'UPCE': {
      if (!/^\d{6,8}$/.test(val)) return { ok: false, error: 'UPC-E requires 6 digits, or 7–8 digits starting with 0 or 1.' };
      if ((val.length === 7 || val.length === 8) && !/^[01]/.test(val)) {
        return { ok: false, error: '7- or 8-digit UPC-E codes must start with 0 or 1.' };
      }
      return { ok: true, normalized: val };
    }
    case 'ITF':
      if (!/^\d+$/.test(val) || val.length < 2 || val.length % 2 !== 0) {
        return { ok: false, error: 'ITF requires an even number of numeric digits (minimum 2).' };
      }
      return { ok: true, normalized: val };
    case 'ITF14': {
      if (!/^\d{13,14}$/.test(val)) return { ok: false, error: 'ITF-14 requires 13 digits (auto check digit) or 14 digits.' };
      const expected = computeEanCheckDigit(val.slice(0, 13));
      if (val.length === 14 && Number(val[13]) !== expected) {
        return { ok: false, error: `Invalid ITF-14 check digit. Expected ${expected} (${val.slice(0, 13)}${expected}).` };
      }
      return { ok: true, normalized: val.slice(0, 13) + expected, checkDigit: expected };
    }
    case 'codabar':
      if (!/^[A-Da-d]?[0-9\-$:/.+]+[A-Da-d]?$/.test(val)) {
        return { ok: false, error: 'Codabar allows digits 0–9 and - $ : / . + with optional A–D start/stop.' };
      }
      return { ok: true, normalized: val.toUpperCase() };
    case 'MSI':
      if (!/^\d+$/.test(val)) return { ok: false, error: 'MSI supports numeric digits 0–9 only.' };
      return { ok: true, normalized: val };
    case 'pharmacode': {
      if (!/^\d+$/.test(val)) return { ok: false, error: 'Pharmacode requires an integer between 3 and 131070.' };
      const num = Number(val);
      if (num < 3 || num > 131070) return { ok: false, error: 'Pharmacode value must be between 3 and 131070.' };
      return { ok: true, normalized: String(num) };
    }
    default:
      return { ok: false, error: `Unsupported barcode format: ${format}` };
  }
}

// Parse tabular text into headers + rows for column mapping & duplicate analysis
export function parseTabularText(rawText) {
  const lines = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const matrix = lines.map((line) => {
    const cols = [];
    let cur = '';
    let inQuotes = false;
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (ch === '"') {
        if (inQuotes && line[j + 1] === '"') { cur += '"'; j++; }
        else inQuotes = !inQuotes;
      } else if ((ch === ',' || ch === '\t') && !inQuotes) {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  });

  if (!matrix.length) return { headers: [], rows: [] };
  const first = matrix[0];
  const looksLikeHeader =
    first.length >= 1 &&
    /^(value|code|barcode|qr|docket|docket\s*number|text|data|id|sku|cn)/i.test(first[0]) &&
    matrix.length > 1;
  const maxCols = Math.max(...matrix.map((r) => r.length));
  const headers = looksLikeHeader
    ? Array.from({ length: maxCols }, (_, i) => first[i] || `Column ${i + 1}`)
    : Array.from({ length: maxCols }, (_, i) => (i === 0 ? 'Value' : i === 1 ? 'Label' : `Column ${i + 1}`));
  const rows = looksLikeHeader ? matrix.slice(1) : matrix;
  return { headers, rows };
}

// Parse bulk input with optional column indices, deduplication, and serial prefix
export function parseBulkInput(rawText, opts = {}) {
  const { rows } = parseTabularText(rawText);
  const valCol = Number(opts.valueCol ?? 0);
  const labelCol = opts.labelCol !== undefined ? Number(opts.labelCol) : 1;
  const dedupe = Boolean(opts.dedupe);
  const serialPrefix = String(opts.serialPrefix || '').trim();

  const seen = new Set();
  const items = [];
  let duplicateCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const val = String(rows[i][valCol] ?? '').trim();
    if (!val) continue;
    const isDup = seen.has(val);
    if (isDup) {
      duplicateCount++;
      if (dedupe) continue;
    }
    seen.add(val);
    const rawLabel = labelCol >= 0 && rows[i][labelCol] ? String(rows[i][labelCol]).trim() : val;
    const serial = serialPrefix ? `${serialPrefix}${String(items.length + 1).padStart(4, '0')} · ` : '';
    items.push({ value: val, label: serial + rawLabel, isDuplicate: isDup, rowNum: i + 1 });
  }
  return opts.withStats ? { items, duplicateCount } : items;
}
