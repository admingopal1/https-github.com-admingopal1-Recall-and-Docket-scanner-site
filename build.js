const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');

const HTML_FILES = ['index.html', 'login.html', 'recall.html', 'reports.html'];
const AUX_STATIC_FILES = ['favicon.svg', 'robots.txt', 'sitemap.xml'];

function shortHash(content) {
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 8);
}

function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/;}/g, '}')
    .trim();
}

function minifyHtml(html) {
  const preserved = [];
  const hold = (content) => {
    const token = `__PRESERVE_${preserved.length}__`;
    preserved.push(content);
    return token;
  };

  let out = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (match, attrs, body) => {
    if (/application\/ld\+json/i.test(attrs)) {
      try {
        return hold(`<script${attrs}>${JSON.stringify(JSON.parse(body))}</script>`);
      } catch {
        return hold(match);
      }
    }
    return hold(match);
  });

  out = out.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_match, attrs, body) => {
    return hold(`<style${attrs}>${minifyCss(body)}</style>`);
  });

  out = out
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s*\r?\n\s*</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();

  out = out.replace(/__PRESERVE_(\d+)__/g, (_m, idx) => preserved[Number(idx)]);
  return out;
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });

// 1. Minify and content-hash primary stylesheet for immutable 1-year caching
const rawCss = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8');
const minCss = minifyCss(rawCss);
const hashedCssRel = `assets/styles.${shortHash(minCss)}.css`;
fs.writeFileSync(path.join(DIST, hashedCssRel), minCss, 'utf8');
fs.writeFileSync(path.join(DIST, 'assets/styles.css'), minCss, 'utf8');

// 2. Content-hash JS ES modules (dependency order: auth-core -> auth, barcode-matcher)
//    so HTML always loads the exact matching module exports and never hits stale browser cache.
const rawAuthCore = fs.readFileSync(path.join(ROOT, 'auth-core.js'), 'utf8');
const hashedAuthCore = `auth-core.${shortHash(rawAuthCore)}.js`;
fs.writeFileSync(path.join(DIST, hashedAuthCore), rawAuthCore, 'utf8');
fs.writeFileSync(path.join(DIST, 'auth-core.js'), rawAuthCore, 'utf8');

const rawAuth = fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8');
const rewrittenAuth = rawAuth.replaceAll('./auth-core.js', `./${hashedAuthCore}`);
const hashedAuth = `auth.${shortHash(rewrittenAuth)}.js`;
fs.writeFileSync(path.join(DIST, hashedAuth), rewrittenAuth, 'utf8');
fs.writeFileSync(path.join(DIST, 'auth.js'), rewrittenAuth, 'utf8');

const rawMatcher = fs.readFileSync(path.join(ROOT, 'barcode-matcher.js'), 'utf8');
const hashedMatcher = `barcode-matcher.${shortHash(rawMatcher)}.js`;
fs.writeFileSync(path.join(DIST, hashedMatcher), rawMatcher, 'utf8');
fs.writeFileSync(path.join(DIST, 'barcode-matcher.js'), rawMatcher, 'utf8');

// 3. Minify HTML pages and rewrite asset/module URLs to exact content-hashed filenames
for (const rel of HTML_FILES) {
  const src = path.join(ROOT, rel);
  let html = fs.readFileSync(src, 'utf8');
  html = html
    .replaceAll('/assets/styles.css', `/${hashedCssRel}`)
    .replaceAll('/auth-core.js', `/${hashedAuthCore}`)
    .replaceAll('./auth-core.js', `./${hashedAuthCore}`)
    .replaceAll('/auth.js', `/${hashedAuth}`)
    .replaceAll('./auth.js', `./${hashedAuth}`)
    .replaceAll('/barcode-matcher.js', `/${hashedMatcher}`)
    .replaceAll('./barcode-matcher.js', `./${hashedMatcher}`);
  fs.writeFileSync(path.join(DIST, rel), minifyHtml(html), 'utf8');
}

// 4. Copy auxiliary static assets
for (const rel of AUX_STATIC_FILES) {
  const src = path.join(ROOT, rel);
  const dest = path.join(DIST, rel);
  fs.accessSync(src, fs.constants.R_OK);
  if (rel.endsWith('.svg')) {
    const svg = fs.readFileSync(src, 'utf8').replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
    fs.writeFileSync(dest, svg, 'utf8');
  } else {
    fs.copyFileSync(src, dest);
  }
}

console.log(
  `Built ${HTML_FILES.length} HTML pages + immutable hashed assets (/${hashedCssRel}, /${hashedAuthCore}, /${hashedAuth}, /${hashedMatcher}) into dist/`
);
