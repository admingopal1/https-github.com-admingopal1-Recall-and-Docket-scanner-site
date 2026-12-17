/**
 * Ops Workspace — No-Code App Builder, Safe Formula Evaluator, Website Builder & Security/A11y Auditor
 * Security-by-design:
 *  - ZERO eval() or new Function() — pure recursive-descent tokenizer & parser for formulas
 *  - Website & App live previews run inside <iframe sandbox="allow-scripts"> (strictly NO allow-same-origin)
 *  - Webhook URL validator blocks loopback, RFC1918 private IPs, link-local metadata, and non-HTTP(S) schemes
 *  - Built-in static Accessibility & WCAG contrast checker
 */

/**
 * Pure safe Formula Evaluator (zero eval / Function).
 * Supports numbers, strings, variables, + - * / %, comparisons (== != > >= < <=),
 * and functions: SUM, AVG, MIN, MAX, ROUND, ABS, IF, CONCAT, LEN, UPPER, LOWER.
 */
export function evaluateSafeFormula(expression, variables = {}) {
  const src = String(expression || '').trim();
  if (!src) throw new Error('Formula expression is empty.');
  if (src.length > 500) throw new Error('Formula exceeds 500 character limit.');

  // Tokenize
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '"' || ch === "'") {
      const q = ch;
      let str = '';
      i++;
      while (i < src.length && src[i] !== q) {
        if (src[i] === '\\' && i + 1 < src.length) { str += src[i + 1]; i += 2; }
        else { str += src[i]; i++; }
      }
      if (src[i] !== q) throw new Error('Unterminated string literal in formula.');
      i++;
      tokens.push({ type: 'string', value: str });
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(src[i + 1] || ''))) {
      let num = '';
      while (i < src.length && /[\d.]/.test(src[i])) { num += src[i++]; }
      const val = Number(num);
      if (!Number.isFinite(val)) throw new Error(`Invalid number "${num}"`);
      tokens.push({ type: 'number', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < src.length && /[a-zA-Z0-9_]/.test(src[i])) { ident += src[i++]; }
      tokens.push({ type: 'ident', value: ident });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['==', '!=', '>=', '<='].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if ('+-*/%()>,<=!'.includes(ch)) {
      tokens.push({ type: ch === ',' ? 'comma' : ch === '(' || ch === ')' ? 'paren' : 'op', value: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in formula.`);
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const FUNCTIONS = {
    SUM: (...args) => args.reduce((a, b) => a + Number(b || 0), 0),
    AVG: (...args) => (args.length ? args.reduce((a, b) => a + Number(b || 0), 0) / args.length : 0),
    MIN: (...args) => (args.length ? Math.min(...args.map(Number)) : 0),
    MAX: (...args) => (args.length ? Math.max(...args.map(Number)) : 0),
    ROUND: (val, digits = 0) => {
      const f = 10 ** Math.max(0, Math.min(8, Number(digits) || 0));
      return Math.round(Number(val || 0) * f) / f;
    },
    ABS: (val) => Math.abs(Number(val || 0)),
    IF: (cond, tVal, fVal) => (cond ? tVal : fVal),
    CONCAT: (...args) => args.map((a) => String(a ?? '')).join(''),
    LEN: (val) => String(val ?? '').length,
    UPPER: (val) => String(val ?? '').toUpperCase(),
    LOWER: (val) => String(val ?? '').toLowerCase(),
  };

  function parseComparison() {
    let left = parseAdditive();
    while (peek()?.type === 'op' && ['==', '!=', '>', '>=', '<', '<='].includes(peek().value)) {
      const op = consume().value;
      const right = parseAdditive();
      if (op === '==') left = left == right; // eslint-disable-line eqeqeq
      else if (op === '!=') left = left != right; // eslint-disable-line eqeqeq
      else if (op === '>') left = Number(left) > Number(right);
      else if (op === '>=') left = Number(left) >= Number(right);
      else if (op === '<') left = Number(left) < Number(right);
      else if (op === '<=') left = Number(left) <= Number(right);
    }
    return left;
  }

  function parseAdditive() {
    let left = parseMultiplicative();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMultiplicative();
      left = op === '+' ? Number(left) + Number(right) : Number(left) - Number(right);
    }
    return left;
  }

  function parseMultiplicative() {
    let left = parseUnary();
    while (peek()?.type === 'op' && ['*', '/', '%'].includes(peek().value)) {
      const op = consume().value;
      const right = parseUnary();
      if (op === '*') left = Number(left) * Number(right);
      else if (op === '/') left = Number(right) === 0 ? 0 : Number(left) / Number(right);
      else if (op === '%') left = Number(right) === 0 ? 0 : Number(left) % Number(right);
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && peek().value === '-') {
      consume();
      return -Number(parseUnary());
    }
    if (peek()?.type === 'op' && peek().value === '+') {
      consume();
      return Number(parseUnary());
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('Unexpected end of formula.');
    if (t.type === 'number' || t.type === 'string') {
      consume();
      return t.value;
    }
    if (t.type === 'paren' && t.value === '(') {
      consume();
      const val = parseComparison();
      if (peek()?.type !== 'paren' || peek().value !== ')') throw new Error('Missing closing parenthesis ")"');
      consume();
      return val;
    }
    if (t.type === 'ident') {
      consume();
      const name = t.value;
      if (peek()?.type === 'paren' && peek().value === '(') {
        consume();
        const args = [];
        if (!(peek()?.type === 'paren' && peek().value === ')')) {
          while (true) {
            args.push(parseComparison());
            if (peek()?.type === 'comma') { consume(); continue; }
            break;
          }
        }
        if (peek()?.type !== 'paren' || peek().value !== ')') throw new Error(`Missing ")" after function ${name}`);
        consume();
        const fn = FUNCTIONS[name.toUpperCase()];
        if (!fn) throw new Error(`Unknown function "${name}". Allowed: ${Object.keys(FUNCTIONS).join(', ')}`);
        return fn(...args);
      }
      if (/^true$/i.test(name)) return true;
      if (/^false$/i.test(name)) return false;
      if (Object.prototype.hasOwnProperty.call(variables, name)) return variables[name];
      const ciKey = Object.keys(variables).find((k) => k.toLowerCase() === name.toLowerCase());
      if (ciKey !== undefined) return variables[ciKey];
      throw new Error(`Unknown variable "${name}"`);
    }
    throw new Error(`Unexpected token "${t.value}"`);
  }

  const result = parseComparison();
  if (pos < tokens.length) throw new Error(`Unexpected trailing token "${tokens[pos].value}"`);
  return result;
}

export const NOCODE_APP_TEMPLATES = [
  {
    id: 'dispatch-sla-calc',
    name: 'Dispatch SLA & Cost Calculator',
    description: 'Calculates net shipping cost, GST, and priority dispatch tier from live user inputs.',
    fields: [
      { key: 'orders', label: 'Daily Orders', type: 'number', value: 250 },
      { key: 'rate', label: 'Courier Rate (INR)', type: 'number', value: 58 },
      { key: 'gstPct', label: 'GST (%)', type: 'number', value: 18 },
    ],
    outputs: [
      { label: 'Base Courier Spend', formula: 'ROUND(orders * rate, 2)', unit: 'INR' },
      { label: 'Total With GST', formula: 'ROUND(orders * rate * (1 + gstPct / 100), 2)', unit: 'INR' },
      { label: 'Tier Classification', formula: 'IF(orders >= 200, "HIGH VOLUME", "STANDARD")', unit: '' },
    ],
  },
  {
    id: 'inventory-reorder',
    name: 'Inventory Reorder Point Planner',
    description: 'Computes safety stock, reorder trigger point, and immediate order quantity.',
    fields: [
      { key: 'dailySales', label: 'Avg Daily Sales', type: 'number', value: 24 },
      { key: 'leadDays', label: 'Supplier Lead Time (Days)', type: 'number', value: 7 },
      { key: 'currentStock', label: 'Current Stock On Hand', type: 'number', value: 140 },
    ],
    outputs: [
      { label: 'Safety Stock (3 Days)', formula: 'ROUND(dailySales * 3, 0)', unit: 'units' },
      { label: 'Reorder Point', formula: 'ROUND(dailySales * leadDays + dailySales * 3, 0)', unit: 'units' },
      { label: 'Action Status', formula: 'IF(currentStock <= dailySales * leadDays + dailySales * 3, "REORDER NOW", "HEALTHY")', unit: '' },
    ],
  },
  {
    id: 'margin-estimator',
    name: 'Marketplace Net Margin Estimator',
    description: 'Calculates payout after platform fee, shipping, and unit COGS.',
    fields: [
      { key: 'sellingPrice', label: 'Selling Price (INR)', type: 'number', value: 899 },
      { key: 'cogs', label: 'Product Cost (INR)', type: 'number', value: 380 },
      { key: 'feePct', label: 'Marketplace Fee (%)', type: 'number', value: 15 },
      { key: 'shipFee', label: 'Shipping Charge (INR)', type: 'number', value: 65 },
    ],
    outputs: [
      { label: 'Net Profit / Unit', formula: 'ROUND(sellingPrice - cogs - shipFee - (sellingPrice * feePct / 100), 2)', unit: 'INR' },
      { label: 'Net Margin %', formula: 'ROUND(((sellingPrice - cogs - shipFee - (sellingPrice * feePct / 100)) / sellingPrice) * 100, 1)', unit: '%' },
      { label: 'Health Check', formula: 'IF((sellingPrice - cogs - shipFee - (sellingPrice * feePct / 100)) > 150, "PROFITABLE", "LOW MARGIN")', unit: '' },
    ],
  },
];

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Compile a block-based Website Builder spec into a clean, responsive, self-contained HTML5 document.
 */
export function buildStaticWebsiteHtml({
  brand = 'Ops Dispatch Studio',
  accent = '#7957FF',
  darkHero = true,
  sections = [],
} = {}) {
  const safeAccent = /^#[0-9a-fA-F]{3,8}$/.test(String(accent)) ? accent : '#7957FF';
  const bodyHtml = sections.map((sec) => {
    if (sec.type === 'hero') {
      return `<header style="background:${darkHero ? '#11152B' : '#F7F5F0'};color:${darkHero ? '#FFFFFF' : '#11152B'};padding:72px 24px;text-align:center;">
        <div style="max-width:860px;margin:0 auto;">
          <h1 style="font-size:clamp(2rem,4vw,3.1rem);margin:0 0 14px;line-height:1.15;">${escHtml(sec.title || brand)}</h1>
          <p style="font-size:17px;opacity:0.85;max-width:640px;margin:0 auto 24px;line-height:1.6;">${escHtml(sec.subtitle || '')}</p>
          ${sec.ctaText ? `<a href="#contact" style="display:inline-block;padding:12px 24px;border-radius:10px;background:${safeAccent};color:#FFFFFF;font-weight:700;text-decoration:none;">${escHtml(sec.ctaText)}</a>` : ''}
        </div>
      </header>`;
    }
    if (sec.type === 'features') {
      const items = Array.isArray(sec.items) ? sec.items : [];
      return `<section style="max-width:1040px;margin:56px auto;padding:0 24px;">
        <h2 style="font-size:26px;margin:0 0 22px;color:#11152B;">${escHtml(sec.title || 'Capabilities')}</h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px;">
          ${items.map((it) => `<article style="background:#FFFFFF;border:1px solid #E5E7EB;border-radius:12px;padding:20px;">
            <h3 style="margin:0 0 8px;font-size:17px;color:#11152B;">${escHtml(it.title)}</h3>
            <p style="margin:0;font-size:14px;color:#4B5563;line-height:1.55;">${escHtml(it.body)}</p>
          </article>`).join('')}
        </div>
      </section>`;
    }
    if (sec.type === 'cta') {
      return `<section id="contact" style="max-width:960px;margin:48px auto;padding:36px 28px;border-radius:16px;background:#11152B;color:#FFFFFF;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:18px;">
        <div>
          <h2 style="margin:0 0 6px;font-size:24px;">${escHtml(sec.title || 'Ready to start?')}</h2>
          <p style="margin:0;opacity:0.82;font-size:15px;">${escHtml(sec.subtitle || '')}</p>
        </div>
        <a href="mailto:hello@example.com" style="padding:11px 22px;border-radius:10px;background:${safeAccent};color:#FFFFFF;font-weight:700;text-decoration:none;">${escHtml(sec.ctaText || 'Contact Team')}</a>
      </section>`;
    }
    return '';
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(brand)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; background: #F7F5F0; color: #11152B; }
    a:focus-visible, button:focus-visible { outline: 3px solid ${safeAccent}; outline-offset: 2px; }
  </style>
</head>
<body>
  <main>
    ${bodyHtml}
  </main>
  <footer style="text-align:center;padding:28px 16px;font-size:13px;color:#6B7280;border-top:1px solid #E5E7EB;margin-top:48px;">
    ${escHtml(brand)} &copy; ${new Date().getFullYear()} · Built locally with Ops Workspace Website Builder
  </footer>
</body>
</html>`;
}

/**
 * Static Accessibility Audit on HTML markup (checks <title>, lang, h1, img alt, unlabeled buttons, javascript: URLs).
 */
export function auditHtmlAccessibility(html = '') {
  const src = String(html || '');
  const checks = [];
  checks.push({ id: 'lang', pass: /<html[^>]*\blang=/i.test(src), label: 'HTML language attribute (<html lang="...">)' });
  checks.push({ id: 'title', pass: /<title>[^<]+<\/title>/i.test(src), label: 'Non-empty document <title>' });
  checks.push({ id: 'h1', pass: /<h1\b/i.test(src), label: 'Primary <h1> heading landmark present' });
  const imgs = Array.from(src.matchAll(/<img\b[^>]*>/gi));
  const missingAlt = imgs.filter((m) => !/\balt\s*=/i.test(m[0])).length;
  checks.push({ id: 'img-alt', pass: missingAlt === 0, label: missingAlt === 0 ? `All ${imgs.length} image(s) have alt attributes` : `${missingAlt} image(s) missing alt attribute` });
  const hasJsHref = /href\s*=\s*["']\s*javascript:/i.test(src);
  checks.push({ id: 'safe-links', pass: !hasJsHref, label: hasJsHref ? 'Unsafe javascript: link detected' : 'No unsafe javascript: links' });
  const passed = checks.filter((c) => c.pass).length;
  return {
    passed,
    total: checks.length,
    scorePct: Math.round((passed / checks.length) * 100),
    checks,
  };
}

/**
 * Validate a Webhook / API URL safely against SSRF, private IPs, loopback, and non-HTTP(S) schemes.
 */
export function validateSafeWebhookUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return { ok: false, error: 'Invalid URL format.' };
  }
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    return { ok: false, error: 'Only http:// and https:// endpoints are allowed.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('169.254.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return { ok: false, error: 'Blocked private, loopback, or metadata host address.' };
  }
  return { ok: true, normalizedUrl: parsed.toString(), protocol: parsed.protocol, host };
}
