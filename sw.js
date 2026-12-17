/**
 * Ops Workspace — Offline-Ready Progressive Web App Service Worker
 * Caches public app shell, stylesheets, tool engines, and lazy vendor bundles
 * for reliable offline operation while strictly bypassing Firebase/auth/API traffic.
 */

const CACHE_VERSION = 'ops-workspace-pwa-v6';
const CORE_SHELL_URLS = [
  '/',
  '/tools.html',
  '/workstation.html',
  '/database-studio.html',
  '/automation-studio.html',
  '/app-builder.html',
  '/knowledge-vault.html',
  '/pdf-tools.html',
  '/bulk-pdf-fixer.html',
  '/image-studio.html',
  '/markup-studio.html',
  '/notepad-studio.html',
  '/utility-tools.html',
  '/business-tools.html',
  '/media-studio.html',
  '/pipelines.html',
  '/data-studio.html',
  '/shipping-studio.html',
  '/file-lab.html',
  '/compare-studio.html',
  '/creative-studio.html',
  '/qr-tools.html',
  '/file-converter.html',
  '/operations-hub.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

const BYPASS_HOSTS = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebase.googleapis.com',
  'pagead2.googlesyndication.com',
];

const PRIVATE_PATHS = new Set([
  '/index.html',
  '/login.html',
  '/recall.html',
  '/reports.html',
  '/health',
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      Promise.allSettled(
        CORE_SHELL_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('ops-workspace-pwa-') && key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin Firebase, Auth, or AdSense requests
  if (BYPASS_HOSTS.some((host) => url.hostname.includes(host))) return;

  // Cache Google Fonts with CacheFirst for crisp offline typography
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        try {
          const res = await fetch(request);
          if (res && (res.status === 200 || res.type === 'opaque')) {
            cache.put(request, res.clone());
          }
          return res;
        } catch {
          return hit || Response.error();
        }
      })
    );
    return;
  }

  // Only handle same-origin requests beyond fonts
  if (url.origin !== self.location.origin) return;

  // Never cache private team workspace / auth routes
  if (PRIVATE_PATHS.has(url.pathname)) return;

  // HTML Navigation: Network-first with offline cache fallback
  const isNav = request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html');
  if (isNav) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(request, copy));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_VERSION);
          return (await cache.match(request, { ignoreSearch: true })) || (await cache.match('/')) || Response.error();
        })
    );
    return;
  }

  // Immutable hashed assets & vendor bundles: Cache-first
  if (/\.[a-f0-9]{8}\.(css|js|mjs)$/i.test(url.pathname) || url.pathname.startsWith('/vendor/')) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const res = await fetch(request);
        if (res && res.ok) cache.put(request, res.clone());
        return res;
      })
    );
    return;
  }

  // Other same-origin static assets: Stale-While-Revalidate
  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const hit = await cache.match(request);
      const netPromise = fetch(request)
        .then((res) => {
          if (res && res.ok) cache.put(request, res.clone());
          return res;
        })
        .catch(() => null);
      return hit || (await netPromise) || Response.error();
    })
  );
});
