const express = require('express');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT_DIR = path.resolve(__dirname);
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const needsInitialBuild =
  !fs.existsSync(path.join(DIST_DIR, 'index.html')) ||
  !fs.existsSync(path.join(DIST_DIR, 'home.html')) ||
  !fs.existsSync(path.join(DIST_DIR, 'vendor'));

let initialBuildPromise = null;
function ensureDistAsync() {
  if (!needsInitialBuild || initialBuildPromise) return initialBuildPromise;
  initialBuildPromise = new Promise((resolve) => {
    const { spawn } = require('child_process');
    const child = spawn(process.execPath, [path.join(ROOT_DIR, 'build.js')], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
    });
    child.on('exit', (code) => {
      if (code !== 0) {
        console.error(`[server startup build warning] build.js exited with code ${code}`);
      } else {
        responseCache.clear();
      }
      resolve();
    });
    child.on('error', (err) => {
      console.error('[server startup build warning]', err && err.message ? err.message : err);
      resolve();
    });
  });
  return initialBuildPromise;
}

const BLOCKED_FILES = new Set([
  'server.js',
  'build.js',
  'vercel.json',
  'package.json',
  'package-lock.json',
  'bun.lock',
  'metadata.json',
  'README.md',
  'firestore.rules',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.mjs', '.json', '.webmanifest', '.svg', '.txt', '.xml', '.wasm']);

// Lightweight per-IP rate limiting for HTML/document routes with periodic cleanup
const rateWindowMs = 60_000;
const rateMax = 1200;
const hits = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of hits) {
    if (now > entry.resetAt) hits.delete(ip);
  }
}, rateWindowMs).unref();

app.use((req, res, next) => {
  const reqExt = path.extname(req.path || '').toLowerCase();
  if (reqExt && reqExt !== '.html') return next();
  const ip = req.ip || 'unknown';
  const now = Date.now();
  let entry = hits.get(ip);
  if (!entry || now > entry.resetAt) {
    entry = { count: 1, resetAt: now + rateWindowMs };
    hits.set(ip, entry);
  } else {
    entry.count += 1;
  }
  if (entry.count > rateMax) {
    res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
    return res.status(429).send('Too many requests');
  }
  next();
});

// Security headers (iframe-compatible for preview environments)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'on');
  next();
});

app.get('/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'ok', uptime: Math.floor(process.uptime()) });
});

// In-memory compressed asset cache keyed by file path + mtime
const responseCache = new Map();

function getCacheControl(relPath, ext) {
  if (ext === '.html' || relPath === 'ads.txt' || relPath === 'robots.txt' || relPath === 'sitemap.xml' || relPath === 'sw.js' || relPath === 'manifest.webmanifest') {
    return 'no-cache';
  }
  if (/\.[a-f0-9]{8}\.(css|js|mjs)$/i.test(relPath) || relPath.startsWith('vendor/')) {
    return 'public, max-age=31536000, immutable';
  }
  if (ext === '.js' || ext === '.mjs' || ext === '.css') return 'no-cache';
  if (relPath.startsWith('assets/') || relPath === 'favicon.svg') {
    return 'public, max-age=604800, stale-while-revalidate=86400';
  }
  return 'public, max-age=86400';
}

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    return res.status(400).send('Bad request');
  }

  const normalized = path.posix.normalize(decodedPath);
  const relPath = normalized === '/' ? 'home.html' : normalized.replace(/^\/+/, '');
  const segments = relPath.split('/');

  if (
    segments.some((seg) => !seg || seg.startsWith('.') || seg === '..') ||
    segments[0] === 'node_modules' ||
    segments[0] === 'dist' ||
    segments[0] === 'tests' ||
    segments[0].toLowerCase() === 'originals' ||
    (segments.length === 1 && BLOCKED_FILES.has(segments[0]))
  ) {
    return res.status(404).send('Not found');
  }

  const distReady =
    fs.existsSync(path.join(DIST_DIR, 'index.html')) &&
    fs.existsSync(path.join(DIST_DIR, 'home.html')) &&
    fs.existsSync(path.join(DIST_DIR, 'vendor'));
  const activeServeDir = distReady ? DIST_DIR : ROOT_DIR;
  let resolved = path.resolve(activeServeDir, relPath);
  if (resolved !== activeServeDir && !resolved.startsWith(activeServeDir + path.sep)) {
    return res.status(404).send('Not found');
  }

  let effectiveRel = relPath;
  if (!path.extname(resolved) && !fs.existsSync(resolved) && fs.existsSync(resolved + '.html')) {
    resolved += '.html';
    effectiveRel += '.html';
  }

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) return res.status(404).send('Not found');

    const ext = path.extname(resolved).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;

    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', getCacheControl(effectiveRel, ext));
    res.setHeader('ETag', etag);
    res.setHeader('Vary', 'Accept-Encoding');

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    const accept = String(req.headers['accept-encoding'] || '');
    const canCompress = COMPRESSIBLE_EXTS.has(ext) && stat.size > 512;
    const encoding = canCompress
      ? accept.includes('br')
        ? 'br'
        : accept.includes('gzip')
          ? 'gzip'
          : 'identity'
      : 'identity';

    const cacheKey = `${resolved}:${stat.mtimeMs}:${encoding}`;
    const cached = responseCache.get(cacheKey);
    if (cached) {
      if (encoding !== 'identity') res.setHeader('Content-Encoding', encoding);
      res.setHeader('Content-Length', cached.length);
      return req.method === 'HEAD' ? res.status(200).end() : res.status(200).send(cached);
    }

    fs.readFile(resolved, (readErr, buf) => {
      if (readErr) return res.status(500).send('Internal server error');

      const finish = (payload) => {
        if (responseCache.size > 120) responseCache.clear();
        responseCache.set(cacheKey, payload);
        if (encoding !== 'identity') res.setHeader('Content-Encoding', encoding);
        res.setHeader('Content-Length', payload.length);
        return req.method === 'HEAD' ? res.status(200).end() : res.status(200).send(payload);
      };

      if (encoding === 'br') {
        zlib.brotliCompress(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }, (zErr, out) => {
          finish(zErr ? buf : out);
        });
      } else if (encoding === 'gzip') {
        zlib.gzip(buf, { level: 6 }, (zErr, out) => {
          finish(zErr ? buf : out);
        });
      } else {
        finish(buf);
      }
    });
  });
});

app.use((_req, res) => {
  res.status(404).send('Not found');
});

app.use((err, _req, res, _next) => {
  console.error('[server error]', err && err.message ? err.message : err);
  res.status(500).send('Internal server error');
});

app.listen(PORT, HOST, () => {
  console.log(`Docket Scanner server running at http://${HOST}:${PORT}`);
  ensureDistAsync();
});
