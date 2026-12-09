const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');

const HTML_FILES = ['index.html', 'login.html', 'recall.html', 'reports.html'];
const STATIC_FILES = ['auth.js', 'auth-core.js', 'barcode-matcher.js', 'favicon.svg', 'robots.txt', 'sitemap.xml'];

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

  // Protect <script> and <style> blocks; minify CSS and JSON-LD safely while leaving JS untouched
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

  // Strip HTML comments and collapse redundant whitespace without breaking inline spaces
  out = out
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s*\r?\n\s*</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Restore preserved blocks
  out = out.replace(/__PRESERVE_(\d+)__/g, (_m, idx) => preserved[Number(idx)]);
  return out;
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });

// 1. Minify and content-hash primary stylesheet for immutable 1-year caching
const rawCss = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8');
const minCss = minifyCss(rawCss);
const cssHash = crypto.createHash('sha256').update(minCss).digest('hex').slice(0, 8);
const hashedCssRel = `assets/styles.${cssHash}.css`;
fs.writeFileSync(path.join(DIST, hashedCssRel), minCss, 'utf8');
fs.writeFileSync(path.join(DIST, 'assets/styles.css'), minCss, 'utf8');

// 2. Minify HTML pages and point them to the content-hashed stylesheet
for (const rel of HTML_FILES) {
  const src = path.join(ROOT, rel);
  const raw = fs.readFileSync(src, 'utf8');
  const rewritten = raw.replaceAll('/assets/styles.css', `/${hashedCssRel}`);
  const minified = minifyHtml(rewritten);
  fs.writeFileSync(path.join(DIST, rel), minified, 'utf8');
}

// 3. Copy JS modules and auxiliary static assets
for (const rel of STATIC_FILES) {
  const src = path.join(ROOT, rel);
  const dest = path.join(DIST, rel);
  fs.accessSync(src, fs.constants.R_OK);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (rel.endsWith('.svg')) {
    const svg = fs.readFileSync(src, 'utf8').replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
    fs.writeFileSync(dest, svg, 'utf8');
  } else {
    fs.copyFileSync(src, dest);
  }
}

console.log(
  `Built ${HTML_FILES.length} HTML pages, ${STATIC_FILES.length} static assets, and /${hashedCssRel} (${minCss.length} B) into dist/`
);
