const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');

const HTML_FILES = [
  'home.html',
  'operations-hub.html',
  'tools.html',
  'about.html',
  'contact.html',
  'privacy.html',
  'terms.html',
  'faq.html',
  'guides/docket-scanning.html',
  'guides/recall-segregation.html',
  'guides/qr-barcode-guide.html',
  'guides/pdf-tools-guide.html',
  'guides/file-converter-guide.html',
  'guides/warehouse-barcode-errors.html',
  'index.html',
  'login.html',
  'recall.html',
  'reports.html',
  'qr-tools.html',
  'pdf-tools.html',
  'file-converter.html',
  'image-studio.html',
  'utility-tools.html',
  'business-tools.html',
  'media-studio.html',
  'pipelines.html',
  'data-studio.html',
  'shipping-studio.html',
  'file-lab.html',
  'compare-studio.html',
  'creative-studio.html',
  'workstation.html',
  'database-studio.html',
  'automation-studio.html',
  'app-builder.html',
  'knowledge-vault.html',
  'markup-studio.html',
  'notepad-studio.html',
  'bulk-pdf-fixer.html',
];
const AUX_STATIC_FILES = [
  'favicon.svg',
  'favicon.ico',
  'robots.txt',
  'sitemap.xml',
  'ads.txt',
  'manifest.webmanifest',
  'sw.js',
  'apple-touch-icon.png',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'pwa-maskable-512x512.png',
];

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

async function minifyHtml(html, fileLabel = 'page.html') {
  const preserved = [];
  const hold = (content) => {
    const token = `__PRESERVE_${preserved.length}__`;
    preserved.push(content);
    return token;
  };

  // Collect and minify inline <script> blocks with esbuild (preserving module/classic semantics)
  const scriptMatches = [];
  let out = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (match, attrs, body) => {
    const idx = scriptMatches.length;
    scriptMatches.push({ match, attrs, body });
    return `__SCRIPT_SLOT_${idx}__`;
  });

  for (let i = 0; i < scriptMatches.length; i++) {
    const { match, attrs, body } = scriptMatches[i];
    let replacement = match;
    if (/application\/ld\+json/i.test(attrs)) {
      try {
        replacement = `<script${attrs}>${JSON.stringify(JSON.parse(body))}</script>`;
      } catch {
        replacement = match;
      }
    } else if (!/\bsrc\s*=/i.test(attrs) && body.trim()) {
      try {
        const res = await esbuild.transform(body, {
          loader: 'js',
          minifyWhitespace: true,
          minifySyntax: true,
          minifyIdentifiers: false,
          target: 'es2020',
          sourcefile: `${fileLabel}#script${i}.js`,
        });
        replacement = `<script${attrs}>${res.code.trim()}</script>`;
      } catch (err) {
        throw new Error(`Inline script minify failed in ${fileLabel}: ${err.message}`);
      }
    }
    out = out.replace(`__SCRIPT_SLOT_${i}__`, () => hold(replacement));
  }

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

async function minifyJsFile(code, sourcefile) {
  const res = await esbuild.transform(code, {
    loader: 'js',
    minify: true,
    target: 'es2020',
    sourcefile,
  });
  return res.code;
}

async function runBuild() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(DIST, 'tools'), { recursive: true });
  fs.mkdirSync(path.join(DIST, 'vendor'), { recursive: true });

  // 1. Minify and content-hash stylesheets for immutable 1-year caching
  const cssRewrites = [];
  for (const cssName of ['styles.css', 'tools.css', 'public.css']) {
    const srcPath = path.join(ROOT, 'assets', cssName);
    if (!fs.existsSync(srcPath)) continue;
    const rawCss = fs.readFileSync(srcPath, 'utf8');
    const minCss = minifyCss(rawCss);
    const base = cssName.replace(/\.css$/, '');
    const hashedRel = `assets/${base}.${shortHash(minCss)}.css`;
    fs.writeFileSync(path.join(DIST, hashedRel), minCss, 'utf8');
    fs.writeFileSync(path.join(DIST, 'assets', cssName), minCss, 'utf8');
    cssRewrites.push([`/assets/${cssName}`, `/${hashedRel}`]);
  }

  // 2. Minify and content-hash core JS ES modules (dependency order: auth-core -> auth, ops-utils, barcode-matcher)
  const minAuthCore = await minifyJsFile(fs.readFileSync(path.join(ROOT, 'auth-core.js'), 'utf8'), 'auth-core.js');
  const hashedAuthCore = `auth-core.${shortHash(minAuthCore)}.js`;
  fs.writeFileSync(path.join(DIST, hashedAuthCore), minAuthCore, 'utf8');
  fs.writeFileSync(path.join(DIST, 'auth-core.js'), minAuthCore, 'utf8');

  const minOpsUtils = await minifyJsFile(fs.readFileSync(path.join(ROOT, 'ops-utils.js'), 'utf8'), 'ops-utils.js');
  const hashedOpsUtils = `ops-utils.${shortHash(minOpsUtils)}.js`;
  fs.writeFileSync(path.join(DIST, hashedOpsUtils), minOpsUtils, 'utf8');
  fs.writeFileSync(path.join(DIST, 'ops-utils.js'), minOpsUtils, 'utf8');

  const rawAuth = fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8');
  const minAuth = await minifyJsFile(rawAuth.replaceAll('./auth-core.js', `./${hashedAuthCore}`), 'auth.js');
  const hashedAuth = `auth.${shortHash(minAuth)}.js`;
  fs.writeFileSync(path.join(DIST, hashedAuth), minAuth, 'utf8');
  fs.writeFileSync(path.join(DIST, 'auth.js'), minAuth, 'utf8');

  const minMatcher = await minifyJsFile(fs.readFileSync(path.join(ROOT, 'barcode-matcher.js'), 'utf8'), 'barcode-matcher.js');
  const hashedMatcher = `barcode-matcher.${shortHash(minMatcher)}.js`;
  fs.writeFileSync(path.join(DIST, hashedMatcher), minMatcher, 'utf8');
  fs.writeFileSync(path.join(DIST, 'barcode-matcher.js'), minMatcher, 'utf8');

  const minAdSense = await minifyJsFile(fs.readFileSync(path.join(ROOT, 'adsense-config.js'), 'utf8'), 'adsense-config.js');
  const hashedAdSense = `adsense-config.${shortHash(minAdSense)}.js`;
  fs.writeFileSync(path.join(DIST, hashedAdSense), minAdSense, 'utf8');
  fs.writeFileSync(path.join(DIST, 'adsense-config.js'), minAdSense, 'utf8');

  const minTheme = await minifyJsFile(fs.readFileSync(path.join(ROOT, 'theme.js'), 'utf8'), 'theme.js');
  const hashedTheme = `theme.${shortHash(minTheme)}.js`;
  fs.writeFileSync(path.join(DIST, hashedTheme), minTheme, 'utf8');
  fs.writeFileSync(path.join(DIST, 'theme.js'), minTheme, 'utf8');

  // 3. Copy & bundle lazy-loaded browser vendor libraries into dist/vendor/
  //    These are NEVER loaded by Dashboard/Recall/Login/Reports — only loaded on demand by the 3 tool pages.
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'node_modules/qrcode/lib/browser.js')],
    bundle: true,
    format: 'esm',
    minify: true,
    platform: 'browser',
    outfile: path.join(DIST, 'vendor/qrcode.esm.js'),
  });

  // Zero-CVE synchronous OOXML (.xlsx) engine bundled with fflate, exposing window.XLSX
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'tools/xlsx-engine.js')],
    bundle: true,
    format: 'iife',
    globalName: '__XLSX_ENGINE__',
    footer: { js: 'window.XLSX = __XLSX_ENGINE__.default || __XLSX_ENGINE__;' },
    minify: true,
    target: 'es2020',
    platform: 'browser',
    outfile: path.join(DIST, 'vendor/xlsx.mini.min.js'),
  });

  await esbuild.build({
    entryPoints: [path.join(ROOT, 'node_modules/utif2/UTIF.js')],
    bundle: false,
    minify: true,
    outfile: path.join(DIST, 'vendor/utif.min.js'),
  });

  await esbuild.build({
    entryPoints: [path.join(ROOT, 'node_modules/jsqr/dist/jsQR.js')],
    bundle: false,
    minify: true,
    outfile: path.join(DIST, 'vendor/jsqr.min.js'),
  });

  const vendorCopies = [
    ['node_modules/jsbarcode/dist/JsBarcode.all.min.js', 'vendor/jsbarcode.min.js'],
    ['node_modules/jszip/dist/jszip.min.js', 'vendor/jszip.min.js'],
    ['node_modules/@cantoo/pdf-lib/dist/pdf-lib.esm.min.js', 'vendor/pdf-lib.esm.min.js'],
    ['node_modules/pdfjs-dist/legacy/build/pdf.min.mjs', 'vendor/pdf.min.mjs'],
    ['node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', 'vendor/pdf.worker.min.mjs'],
    ['node_modules/marked/lib/marked.esm.js', 'vendor/marked.esm.js'],
    ['node_modules/mammoth/mammoth.browser.min.js', 'vendor/mammoth.browser.min.js'],
    ['node_modules/gifenc/dist/gifenc.esm.js', 'vendor/gifenc.esm.js'],
    ['node_modules/@breezystack/lamejs/dist/lamejs.iife.js', 'vendor/lamejs.iife.js'],
    ['node_modules/docx/dist/index.iife.js', 'vendor/docx.iife.js'],
    ['node_modules/tesseract.js/dist/tesseract.esm.min.js', 'vendor/tesseract.esm.min.js'],
    ['node_modules/tesseract.js/dist/worker.min.js', 'vendor/tesseract-worker.min.js'],
  ];

  for (const [srcRel, destRel] of vendorCopies) {
    fs.copyFileSync(path.join(ROOT, srcRel), path.join(DIST, destRel));
  }

  // Ensure ES2025 Map/WeakMap getOrInsertComputed & getOrInsert exist in both
  // the PDF.js main bundle and its Web Worker across older browser engines.
  const pdfJsCompatPolyfill = `(()=>{for(const C of[Map,WeakMap]){if(!C.prototype.getOrInsert){Object.defineProperty(C.prototype,"getOrInsert",{configurable:true,writable:true,value:function(k,v){if(!this.has(k))this.set(k,v);return this.get(k);}});}if(!C.prototype.getOrInsertComputed){Object.defineProperty(C.prototype,"getOrInsertComputed",{configurable:true,writable:true,value:function(k,fn){if(!this.has(k))this.set(k,fn(k));return this.get(k);}});}}})();\n`;
  for (const pdfFile of ['vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs']) {
    const fullPath = path.join(DIST, pdfFile);
    fs.writeFileSync(fullPath, pdfJsCompatPolyfill + fs.readFileSync(fullPath, 'utf8'), 'utf8');
  }

  // Copy ONLY the 3 verified self-contained browser LSTM WASM core bundles used by
  // tesseract.js createWorker(lang, 1) (OEM.LSTM_ONLY). Drops ~32.6 MB of unused
  // legacy non-LSTM & Node.js wrapper files while supporting relaxed-SIMD, SIMD, and fallback devices.
  const tessCoreSrc = path.join(ROOT, 'node_modules/tesseract.js-core');
  const tessCoreDest = path.join(DIST, 'vendor/tesseract-core');
  if (fs.existsSync(tessCoreSrc)) {
    fs.mkdirSync(tessCoreDest, { recursive: true });
    for (const file of fs.readdirSync(tessCoreSrc)) {
      if (/^tesseract-core(?:-relaxedsimd|-simd)?-lstm\.wasm\.js$/.test(file)) {
        fs.copyFileSync(path.join(tessCoreSrc, file), path.join(tessCoreDest, file));
      }
    }
  }

  // 4. Minify & content-hash tool logic ES modules in tools/ and tools/pdf/
  const toolRewrites = [];
  const toolsDir = path.join(ROOT, 'tools');
  const pdfSubDir = path.join(toolsDir, 'pdf');

  if (fs.existsSync(pdfSubDir)) {
    fs.mkdirSync(path.join(DIST, 'tools', 'pdf'), { recursive: true });
    const subFiles = fs.readdirSync(pdfSubDir).filter((f) => f.endsWith('.js')).sort();
    // Build leaf modules first (pdf-shared.js before dependents)
    const orderedSub = subFiles.sort((a, b) => (a === 'pdf-shared.js' ? -1 : b === 'pdf-shared.js' ? 1 : a.localeCompare(b)));
    const subRewrites = [];
    for (const file of orderedSub) {
      let srcCode = fs.readFileSync(path.join(pdfSubDir, file), 'utf8');
      srcCode = srcCode
        .replaceAll('../../ops-utils.js', `../../${hashedOpsUtils}`)
        .replaceAll('/ops-utils.js', `/${hashedOpsUtils}`);
      for (const [origRel, hashedRel] of subRewrites) {
        srcCode = srcCode.replaceAll(origRel, hashedRel);
      }
      const result = await esbuild.transform(srcCode, {
        loader: 'js',
        minify: true,
        target: 'es2020',
      });
      const base = file.replace(/\.js$/, '');
      const hashedName = `${base}.${shortHash(result.code)}.js`;
      fs.writeFileSync(path.join(DIST, 'tools', 'pdf', hashedName), result.code, 'utf8');
      fs.writeFileSync(path.join(DIST, 'tools', 'pdf', file), result.code, 'utf8');
      subRewrites.push([`./${file}`, `./${hashedName}`]);
      toolRewrites.push([`/tools/pdf/${file}`, `/tools/pdf/${hashedName}`]);
      toolRewrites.push([`./pdf/${file}`, `./pdf/${hashedName}`]);
    }
    for (const outSubFile of fs.readdirSync(path.join(DIST, 'tools', 'pdf'))) {
      if (!outSubFile.endsWith('.js')) continue;
      const p = path.join(DIST, 'tools', 'pdf', outSubFile);
      let code = fs.readFileSync(p, 'utf8');
      for (const [origRel, hashedRel] of subRewrites) {
        code = code.replaceAll(origRel, hashedRel);
      }
      fs.writeFileSync(p, code, 'utf8');
    }
  }

  if (fs.existsSync(toolsDir)) {
    const toolFiles = fs
      .readdirSync(toolsDir)
      .filter((f) => f.endsWith('.js') && f !== 'xlsx-engine.js')
      .sort();
    for (const file of toolFiles) {
      let srcCode = fs.readFileSync(path.join(toolsDir, file), 'utf8');
      srcCode = srcCode
        .replaceAll('../ops-utils.js', `../${hashedOpsUtils}`)
        .replaceAll('/ops-utils.js', `/${hashedOpsUtils}`);
      for (const [orig, hashed] of toolRewrites) {
        srcCode = srcCode.replaceAll(orig, hashed);
      }
      const result = await esbuild.transform(srcCode, {
        loader: 'js',
        minify: true,
        target: 'es2020',
      });
      const base = file.replace(/\.js$/, '');
      const hashedName = `${base}.${shortHash(result.code)}.js`;
      fs.writeFileSync(path.join(DIST, 'tools', hashedName), result.code, 'utf8');
      fs.writeFileSync(path.join(DIST, 'tools', file), result.code, 'utf8');
      toolRewrites.push([`/tools/${file}`, `/tools/${hashedName}`]);
      toolRewrites.push([`./tools/${file}`, `./tools/${hashedName}`]);
    }
    // Rewrite inter-module relative imports inside dist/tools/*.js
    for (const outFile of fs.readdirSync(path.join(DIST, 'tools'))) {
      if (!outFile.endsWith('.js')) continue;
      const p = path.join(DIST, 'tools', outFile);
      let code = fs.readFileSync(p, 'utf8');
      for (const [orig, hashed] of toolRewrites) {
        if (orig.startsWith('/tools/') && !orig.startsWith('/tools/pdf/')) {
          const shortOrig = './' + orig.slice('/tools/'.length);
          const shortHashed = './' + hashed.slice('/tools/'.length);
          code = code.replaceAll(shortOrig, shortHashed).replaceAll(orig, hashed);
        } else {
          code = code.replaceAll(orig, hashed);
        }
      }
      fs.writeFileSync(p, code, 'utf8');
    }
  }

  // 5. Minify HTML pages (including inline scripts & styles) and rewrite asset/module URLs to exact content-hashed filenames
  let builtHtmlCount = 0;
  for (const rel of HTML_FILES) {
    const src = path.join(ROOT, rel);
    if (!fs.existsSync(src)) continue;
    let html = fs.readFileSync(src, 'utf8');
    for (const [orig, hashed] of cssRewrites) {
      html = html.replaceAll(orig, hashed);
    }
    html = html
      .replaceAll('/auth-core.js', `/${hashedAuthCore}`)
      .replaceAll('./auth-core.js', `./${hashedAuthCore}`)
      .replaceAll('/auth.js', `/${hashedAuth}`)
      .replaceAll('./auth.js', `./${hashedAuth}`)
      .replaceAll('/ops-utils.js', `/${hashedOpsUtils}`)
      .replaceAll('./ops-utils.js', `./${hashedOpsUtils}`)
      .replaceAll('/barcode-matcher.js', `/${hashedMatcher}`)
      .replaceAll('./barcode-matcher.js', `./${hashedMatcher}`)
      .replaceAll('/adsense-config.js', `/${hashedAdSense}`)
      .replaceAll('./adsense-config.js', `./${hashedAdSense}`)
      .replaceAll('/theme.js', `/${hashedTheme}`)
      .replaceAll('./theme.js', `./${hashedTheme}`);
    for (const [orig, hashed] of toolRewrites) {
      html = html.replaceAll(orig, hashed);
    }
    const outHtmlPath = path.join(DIST, rel);
    fs.mkdirSync(path.dirname(outHtmlPath), { recursive: true });
    fs.writeFileSync(outHtmlPath, await minifyHtml(html, rel), 'utf8');
    builtHtmlCount++;
  }

  // 6. Copy auxiliary static assets & editorial images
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

  const imagesSrcDir = path.join(ROOT, 'assets', 'images');
  if (fs.existsSync(imagesSrcDir)) {
    const imagesDestDir = path.join(DIST, 'assets', 'images');
    fs.mkdirSync(imagesDestDir, { recursive: true });
    for (const imgFile of fs.readdirSync(imagesSrcDir)) {
      const srcImg = path.join(imagesSrcDir, imgFile);
      if (fs.statSync(srcImg).isFile()) {
        fs.copyFileSync(srcImg, path.join(imagesDestDir, imgFile));
      }
    }
  }

  // 7. Build-time asset, module import, image, link, worker & WASM integrity verification
  const missingRefs = [];
  const checkDistRef = (sourceFile, refUrl) => {
    if (
      !refUrl ||
      /^https?:\/\//i.test(refUrl) ||
      refUrl.startsWith('data:') ||
      refUrl.startsWith('blob:') ||
      refUrl.startsWith('#') ||
      refUrl.startsWith('mailto:') ||
      refUrl.includes('${')
    ) return;
    const cleanRef = refUrl.split('?')[0].split('#')[0];
    if (!cleanRef) return;
    let resolved;
    if (cleanRef === '/') {
      resolved = path.join(DIST, 'home.html');
    } else if (cleanRef.startsWith('/')) {
      resolved = path.join(DIST, cleanRef.slice(1));
    } else {
      resolved = path.resolve(path.dirname(sourceFile), cleanRef);
    }
    if (!fs.existsSync(resolved)) {
      missingRefs.push(`${path.relative(DIST, sourceFile)} -> ${refUrl}`);
    }
  };

  for (const rel of HTML_FILES) {
    const htmlPath = path.join(DIST, rel);
    if (!fs.existsSync(htmlPath)) continue;
    const content = fs.readFileSync(htmlPath, 'utf8');
    const htmlWithoutScripts = content.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    for (const m of content.matchAll(/<(?:link|script)\b[^>]*?\b(?:href|src)=["']([^"']+)["']/gi)) {
      checkDistRef(htmlPath, m[1]);
    }
    for (const m of htmlWithoutScripts.matchAll(/<img\b[^>]*?\bsrc=["']([^"']+)["']/gi)) {
      checkDistRef(htmlPath, m[1]);
    }
    for (const m of htmlWithoutScripts.matchAll(/<a\b[^>]*?\bhref=["']([^"']+)["']/gi)) {
      checkDistRef(htmlPath, m[1]);
    }
    for (const m of content.matchAll(/\b(?:from|import|safeImport|loadScript)\s*\(?\s*["'](\/[^"']+\.(?:js|mjs)(?:\?[^"']*)?)["']/g)) {
      checkDistRef(htmlPath, m[1]);
    }
  }

  const walkJsFiles = (dir) => {
    const list = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (ent.name !== 'vendor') list.push(...walkJsFiles(full));
      } else if (ent.name.endsWith('.js')) {
        list.push(full);
      }
    }
    return list;
  };

  for (const jsFile of walkJsFiles(DIST)) {
    const code = fs.readFileSync(jsFile, 'utf8');
    for (const m of code.matchAll(/\bfrom\s*["']((?:\.\/|\.\.\/|\/)[^"']+\.(?:js|mjs)(?:\?[^"']*)?)["']/g)) {
      checkDistRef(jsFile, m[1]);
    }
    for (const m of code.matchAll(/\b(?:import|safeImport|loadScript)\s*\(\s*["']((?:\.\/|\.\.\/|\/)[^"']+\.(?:js|mjs)(?:\?[^"']*)?)["']\s*\)/g)) {
      checkDistRef(jsFile, m[1]);
    }
  }

  // Explicitly verify critical worker and WASM core assets exist in dist/vendor
  for (const reqVendor of [
    'vendor/pdf.min.mjs',
    'vendor/pdf.worker.min.mjs',
    'vendor/pdf-lib.esm.min.js',
    'vendor/xlsx.mini.min.js',
    'vendor/tesseract.esm.min.js',
    'vendor/tesseract-worker.min.js',
    'vendor/tesseract-core/tesseract-core-lstm.wasm.js',
    'vendor/tesseract-core/tesseract-core-simd-lstm.wasm.js',
    'vendor/tesseract-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  ]) {
    if (!fs.existsSync(path.join(DIST, reqVendor))) {
      missingRefs.push(`Required vendor asset missing: ${reqVendor}`);
    }
  }

  if (missingRefs.length > 0) {
    throw new Error(`Build verification failed with unresolved asset/module references:\n  - ${missingRefs.join('\n  - ')}`);
  }

  console.log(
    `Built ${builtHtmlCount} HTML pages (minified inline JS/CSS) + hashed core modules + ${vendorCopies.length + 4} lazy vendor bundles into dist/ (all imports verified)`
  );
}

runBuild().catch((err) => {
  console.error('[build failed]', err);
  process.exit(1);
});
