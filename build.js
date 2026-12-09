const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');

const FILES = [
  'index.html',
  'login.html',
  'recall.html',
  'reports.html',
  'auth.js',
  'favicon.svg',
  'robots.txt',
  'sitemap.xml',
  'assets/styles.css',
];

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

for (const rel of FILES) {
  const src = path.join(ROOT, rel);
  const dest = path.join(DIST, rel);
  fs.accessSync(src, fs.constants.R_OK);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

console.log(`Built ${FILES.length} static assets into dist/`);
