/**
 * Ops Workspace — Zero-Eval Quick Answer & Smart Intent Engine for Command Palette
 * Computes live arithmetic, unit conversions, HEX color codes, Unix timestamps,
 * and pasted JSON/JWT/Cron intent shortcuts 100% locally with zero eval().
 */

function formatAnswerNumber(num) {
  if (!Number.isFinite(num)) return '';
  if (Math.abs(num) >= 1e15 || (Math.abs(num) > 0 && Math.abs(num) < 1e-8)) {
    return num.toExponential(6).replace(/\.?0+(e|$)/, '$1');
  }
  const rounded = Number(num.toFixed(6));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Pure recursive-descent arithmetic evaluator (+, -, *, /, %, ^, parentheses).
 * Never calls eval() or Function().
 */
export function evaluateSafeArithmetic(expr) {
  const cleaned = String(expr || '')
    .trim()
    .replace(/^=/, '')
    .replace(/[×✕]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/−/g, '-')
    .replace(/,/g, '');
  if (!cleaned || !/^[0-9+\-*/%^().\s]+$/.test(cleaned)) return null;

  let pos = 0;
  const len = cleaned.length;

  function skipWs() {
    while (pos < len && /\s/.test(cleaned[pos])) pos++;
  }

  function parseExpression() {
    let left = parseTerm();
    if (left === null) return null;
    while (pos < len) {
      skipWs();
      const ch = cleaned[pos];
      if (ch === '+' || ch === '-') {
        pos++;
        const right = parseTerm();
        if (right === null) return null;
        left = ch === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm() {
    let left = parsePower();
    if (left === null) return null;
    while (pos < len) {
      skipWs();
      const ch = cleaned[pos];
      if (ch === '*' || ch === '/' || ch === '%') {
        pos++;
        const right = parsePower();
        if (right === null) return null;
        if (ch === '*') left *= right;
        else if (ch === '/') {
          if (right === 0) return null;
          left /= right;
        } else {
          if (right === 0) return null;
          left %= right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parsePower() {
    const base = parseUnary();
    if (base === null) return null;
    skipWs();
    if (cleaned[pos] === '^') {
      pos++;
      const exp = parsePower();
      if (exp === null) return null;
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary() {
    skipWs();
    const ch = cleaned[pos];
    if (ch === '+' || ch === '-') {
      pos++;
      const v = parseUnary();
      return v === null ? null : (ch === '-' ? -v : v);
    }
    return parsePrimary();
  }

  function parsePrimary() {
    skipWs();
    if (cleaned[pos] === '(') {
      pos++;
      const val = parseExpression();
      skipWs();
      if (val === null || cleaned[pos] !== ')') return null;
      pos++;
      return val;
    }
    const start = pos;
    let sawDigit = false;
    let sawDot = false;
    while (pos < len) {
      const ch = cleaned[pos];
      if (ch >= '0' && ch <= '9') {
        sawDigit = true;
        pos++;
      } else if (ch === '.' && !sawDot) {
        sawDot = true;
        pos++;
      } else {
        break;
      }
    }
    if (!sawDigit) return null;
    const num = Number(cleaned.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  }

  const res = parseExpression();
  skipWs();
  if (res === null || pos !== len || !Number.isFinite(res)) return null;
  return res;
}

const LENGTH_TO_M = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  meter: 1,
  meters: 1,
  km: 1000,
  in: 0.0254,
  inch: 0.0254,
  inches: 0.0254,
  ft: 0.3048,
  foot: 0.3048,
  feet: 0.3048,
  yd: 0.9144,
  yard: 0.9144,
  yards: 0.9144,
  mi: 1609.344,
  mile: 1609.344,
  miles: 1609.344,
};

const MASS_TO_G = {
  mg: 0.001,
  g: 1,
  gram: 1,
  grams: 1,
  kg: 1000,
  oz: 28.349523125,
  lb: 453.59237,
  lbs: 453.59237,
  ton: 1000000,
  tons: 1000000,
};

const DATA_TO_BYTES = {
  b: 1,
  byte: 1,
  bytes: 1,
  kb: 1024,
  mb: 1024 ** 2,
  gb: 1024 ** 3,
  tb: 1024 ** 4,
};

function normalizeUnitLabel(u) {
  const map = {
    meter: 'm', meters: 'm', inch: 'in', inches: 'in', foot: 'ft', feet: 'ft',
    yard: 'yd', yards: 'yd', mile: 'mi', miles: 'mi', gram: 'g', grams: 'g',
    lbs: 'lb', tons: 'ton', byte: 'B', bytes: 'B',
  };
  return map[u] || u.toUpperCase().replace(/^(MM|CM|M|KM|IN|FT|YD|MI|MG|G|KG|OZ|LB)$/, (x) => x.toLowerCase());
}

function tryUnitConversion(q) {
  const m = /^(-?\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s+(?:to|in|=|->)\s+([a-zA-Z]+)$/i.exec(q);
  if (!m) return null;
  const val = Number(m[1]);
  const from = m[2].toLowerCase();
  const to = m[3].toLowerCase();
  if (!Number.isFinite(val)) return null;

  // Temperature C <-> F <-> K
  const normTemp = (t) => (t === 'c' || t === 'celsius' ? 'C' : t === 'f' || t === 'fahrenheit' ? 'F' : t === 'k' || t === 'kelvin' ? 'K' : '');
  const tf = normTemp(from);
  const tt = normTemp(to);
  if (tf && tt && tf !== tt) {
    let celsius = tf === 'C' ? val : tf === 'F' ? (val - 32) * (5 / 9) : val - 273.15;
    let out = tt === 'C' ? celsius : tt === 'F' ? celsius * (9 / 5) + 32 : celsius + 273.15;
    const fOut = formatAnswerNumber(out);
    return {
      kind: 'copy',
      badge: 'Unit Converter',
      title: `${fOut} °${tt}`,
      subtitle: `${formatAnswerNumber(val)} °${tf} converted locally`,
      copyValue: `${fOut} °${tt}`,
      icon: 'ruler',
      accent: 'prod',
    };
  }

  for (const [table, label] of [[LENGTH_TO_M, 'Length'], [MASS_TO_G, 'Weight'], [DATA_TO_BYTES, 'Data Storage']]) {
    if (from in table && to in table) {
      const converted = (val * table[from]) / table[to];
      const fOut = formatAnswerNumber(converted);
      const toLbl = normalizeUnitLabel(to);
      const fromLbl = normalizeUnitLabel(from);
      return {
        kind: 'copy',
        badge: label,
        title: `${fOut} ${toLbl}`,
        subtitle: `${formatAnswerNumber(val)} ${fromLbl} = ${fOut} ${toLbl}`,
        copyValue: `${fOut} ${toLbl}`,
        icon: 'ruler',
        accent: 'prod',
      };
    }
  }
  return null;
}

function tryHexColor(q) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(q);
  if (!m) return null;
  let hex = m[1];
  if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
    h /= 6;
  }
  const rgb = `rgb(${r}, ${g}, ${b})`;
  const hsl = `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
  return {
    kind: 'copy',
    badge: 'Color Preview',
    title: `${rgb} · ${hsl}`,
    subtitle: `HEX #${hex.toUpperCase()} — Click or press Enter to copy RGB`,
    copyValue: rgb,
    swatchHex: `#${hex.toUpperCase()}`,
    icon: 'droplet',
    accent: 'dev',
  };
}

export function evaluateCommandQuickAnswer(rawQuery, nowMs = Date.now()) {
  const q = String(rawQuery || '').trim();
  if (!q) return null;

  // 1. Percentage shortcuts: "18% of 2500" or "2500 + 18%" or "2500 - 15%"
  const pctOf = /^(-?\d+(?:\.\d+)?)\s*%\s+of\s+(-?\d+(?:\.\d+)?)$/i.exec(q);
  if (pctOf) {
    const pct = Number(pctOf[1]);
    const base = Number(pctOf[2]);
    const val = (pct / 100) * base;
    const fVal = formatAnswerNumber(val);
    return {
      kind: 'copy',
      badge: 'Quick Percentage',
      title: fVal,
      subtitle: `${pct}% of ${base} · Plus: ${formatAnswerNumber(base + val)} · Minus: ${formatAnswerNumber(base - val)}`,
      copyValue: fVal,
      icon: 'calculator',
      accent: 'prod',
    };
  }
  const pctDelta = /^(-?\d+(?:\.\d+)?)\s*([+-])\s*(\d+(?:\.\d+)?)\s*%$/.exec(q);
  if (pctDelta) {
    const base = Number(pctDelta[1]);
    const sign = pctDelta[2] === '+' ? 1 : -1;
    const pct = Number(pctDelta[3]);
    const delta = base * (pct / 100);
    const total = base + sign * delta;
    const fTotal = formatAnswerNumber(total);
    return {
      kind: 'copy',
      badge: 'Quick Percentage',
      title: fTotal,
      subtitle: `${base} ${pctDelta[2]} ${pct}% (${pctDelta[2]}${formatAnswerNumber(delta)})`,
      copyValue: fTotal,
      icon: 'calculator',
      accent: 'prod',
    };
  }

  // 2. Unit conversion
  const unitAns = tryUnitConversion(q);
  if (unitAns) return unitAns;

  // 3. HEX color preview
  const hexAns = tryHexColor(q);
  if (hexAns) return hexAns;

  // 4. Epoch timestamp ("now" or 10-13 digit Unix epoch)
  if (/^(?:now|epoch|unix now)$/i.test(q)) {
    const sec = Math.floor(nowMs / 1000);
    const iso = new Date(nowMs).toISOString();
    return {
      kind: 'copy',
      badge: 'Current Unix Time',
      title: `${sec} · ${iso}`,
      subtitle: 'Press Enter or click to copy current Unix epoch (seconds)',
      copyValue: String(sec),
      icon: 'clock',
      accent: 'dev',
    };
  }
  if (/^\d{10}(?:\d{3})?$/.test(q)) {
    const num = Number(q);
    const ms = q.length === 10 ? num * 1000 : num;
    const d = new Date(ms);
    if (Number.isFinite(d.getTime())) {
      const iso = d.toISOString();
      return {
        kind: 'copy',
        badge: q.length === 10 ? 'Unix Seconds' : 'Unix Milliseconds',
        title: iso,
        subtitle: `UTC: ${d.toUTCString()} — Enter copies ISO timestamp`,
        copyValue: iso,
        icon: 'clock',
        accent: 'dev',
      };
    }
  }

  // 5. Smart pasted payload detection (JWT, JSON, 5-field Cron)
  if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(q)) {
    return {
      kind: 'route',
      badge: 'Detected JWT Token',
      title: 'Inspect JWT Claims & Expiry Locally',
      subtitle: 'Open directly in Base64 / JWT Decoder without uploading your token',
      href: '/utility-tools.html?tool=encoding',
      icon: 'code',
      accent: 'dev',
    };
  }
  if ((q.startsWith('{') && q.endsWith('}')) || (q.startsWith('[') && q.endsWith(']'))) {
    try {
      JSON.parse(q);
      return {
        kind: 'route',
        badge: 'Detected JSON',
        title: 'Valid JSON — Format & Inspect in JSON Tool',
        subtitle: 'Open in Browser-Local JSON Formatter & Validator',
        href: '/utility-tools.html?tool=json',
        icon: 'braces',
        accent: 'dev',
      };
    } catch {
      // Fall through to normal search if invalid JSON
    }
  }
  if (/^(\S+\s+){4}\S+$/.test(q) && /^[\d*/,\-a-zA-Z\s]+$/.test(q) && /[*\/\d]/.test(q.split(/\s+/)[0])) {
    return {
      kind: 'route',
      badge: 'Detected Cron Schedule',
      title: `Explain "${q}" & Next Run Times`,
      subtitle: 'Open in Cron Expression Explainer & Simulator',
      href: `/utility-tools.html?tool=cron`,
      icon: 'clock',
      accent: 'dev',
    };
  }

  // 6. Safe Zero-Eval Arithmetic (= prefixed or contains explicit operator)
  const hasExplicitEq = q.startsWith('=');
  const hasMathOperator = /[+\-*/%^×÷^()]/.test(q);
  if (hasExplicitEq || (hasMathOperator && !/^[a-zA-Z]/.test(q))) {
    const val = evaluateSafeArithmetic(q);
    if (val !== null) {
      const formatted = formatAnswerNumber(val);
      return {
        kind: 'copy',
        badge: 'Quick Calculator',
        title: `= ${formatted}`,
        subtitle: `Press Enter or click to copy ${formatted}`,
        copyValue: formatted,
        icon: 'calculator',
        accent: 'prod',
      };
    }
  }

  return null;
}
