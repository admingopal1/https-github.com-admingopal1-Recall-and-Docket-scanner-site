/**
 * Ops Workspace — Smart Cross-Page & In-Studio Back Navigation Engine
 * Pure browser-local trail + feature history stack (zero external telemetry, zero unsafe redirects).
 */
import { TOOL_REGISTRY } from './tool-registry.js';

export const NAV_TRAIL_KEY = 'ow_nav_trail_v1';
export const NAV_BACK_FLAG_KEY = 'ow_nav_going_back_v1';
export const MAX_NAV_TRAIL = 30;

const ROUTE_LABELS = new Map([
  ['/', 'Home'],
  ['/home.html', 'Home'],
  ['/tools.html', 'All Tools'],
  ['/workstation.html', 'Workstation OS'],
  ['/operations-hub.html', 'Operations Hub'],
  ['/pdf-tools.html', 'PDF Studio'],
  ['/bulk-pdf-fixer.html', 'Bulk PDF Fixer'],
  ['/image-studio.html', 'Image Studio'],
  ['/utility-tools.html', 'Text & Dev Suite'],
  ['/notepad-studio.html', 'Notepad++ Editor'],
  ['/qr-tools.html', 'QR & Barcode Studio'],
  ['/file-converter.html', 'File Converter'],
  ['/file-lab.html', 'File Lab & DNA'],
  ['/compare-studio.html', 'Compare Studio'],
  ['/data-studio.html', 'Data Studio'],
  ['/database-studio.html', 'Database Studio'],
  ['/business-tools.html', 'Business & GST'],
  ['/creative-studio.html', 'Creative Studio'],
  ['/shipping-studio.html', 'Shipping Cropper'],
  ['/media-studio.html', 'Media Studio'],
  ['/markup-studio.html', 'Markup Studio'],
  ['/pipelines.html', 'File Pipelines'],
  ['/app-builder.html', 'App Builder'],
  ['/automation-studio.html', 'Automation Studio'],
  ['/knowledge-vault.html', 'Knowledge Vault'],
  ['/about.html', 'About'],
  ['/faq.html', 'FAQ'],
  ['/contact.html', 'Contact'],
  ['/privacy.html', 'Privacy Policy'],
  ['/terms.html', 'Terms'],
  ['/guides/pdf-tools-guide.html', 'PDF Tools Guide'],
  ['/guides/file-converter-guide.html', 'File Converter Guide'],
  ['/guides/qr-barcode-guide.html', 'QR & Barcode Guide'],
  ['/guides/docket-scanning.html', 'Docket Scanning Guide'],
  ['/guides/recall-segregation.html', 'Box Segregation Guide'],
  ['/guides/warehouse-barcode-errors.html', 'Barcode Guide'],
]);

const PARENT_FALLBACKS = new Map([
  ['/bulk-pdf-fixer.html', { url: '/pdf-tools.html', label: 'PDF Studio' }],
  ['/tools.html', { url: '/', label: 'Home' }],
  ['/operations-hub.html', { url: '/', label: 'Home' }],
  ['/workstation.html', { url: '/', label: 'Home' }],
  ['/about.html', { url: '/', label: 'Home' }],
  ['/faq.html', { url: '/', label: 'Home' }],
  ['/contact.html', { url: '/', label: 'Home' }],
  ['/privacy.html', { url: '/', label: 'Home' }],
  ['/terms.html', { url: '/', label: 'Home' }],
]);

export function normalizePathname(rawUrlOrPath = '/') {
  const s = String(rawUrlOrPath || '/').trim();
  if (!s) return '/';
  try {
    const u = new URL(s, 'https://ops-workspace.local');
    let p = u.pathname || '/';
    if (p === '/home.html') p = '/';
    if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
    return p;
  } catch {
    return '/';
  }
}

export function isHomePathname(rawUrlOrPath = '/') {
  const p = normalizePathname(rawUrlOrPath);
  return p === '/' || p === '/home.html';
}

export function isSafeInternalUrl(rawUrl, expectedOrigin = '') {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return false;
  try {
    const base = expectedOrigin || 'https://ops-workspace.local';
    const parsed = new URL(trimmed, base);
    if (parsed.origin !== new URL(base).origin) return false;
    return parsed.pathname.startsWith('/');
  } catch {
    return false;
  }
}

export function toRelativeInternalUrl(rawUrl, expectedOrigin = '') {
  if (!isSafeInternalUrl(rawUrl, expectedOrigin)) return '/';
  const base = expectedOrigin || 'https://ops-workspace.local';
  const u = new URL(rawUrl, base);
  const p = u.pathname === '/home.html' ? '/' : u.pathname;
  return `${p}${u.search || ''}${u.hash || ''}`;
}

export function getPageFriendlyLabel(urlOrPath = '/') {
  const p = normalizePathname(urlOrPath);
  if (ROUTE_LABELS.has(p)) return ROUTE_LABELS.get(p);
  const relWithSearch = toRelativeInternalUrl(urlOrPath);
  const exactTool = TOOL_REGISTRY.find((t) => t.href === relWithSearch);
  if (exactTool) return exactTool.name;
  const pathTool = TOOL_REGISTRY.find((t) => normalizePathname(t.href) === p);
  if (pathTool) return pathTool.studio || pathTool.name;
  const cleaned = p.replace(/^\/|(\.html)$/g, '').replace(/[-_/]+/g, ' ').trim();
  if (!cleaned) return 'Home';
  return cleaned.replace(/\b\w/g, (m) => m.toUpperCase());
}

export function readNavTrail(storage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(NAV_TRAIL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((it) => it && typeof it.url === 'string' && isSafeInternalUrl(it.url))
      .slice(-MAX_NAV_TRAIL);
  } catch {
    return [];
  }
}

export function writeNavTrail(storage, trail) {
  if (!storage) return;
  try {
    const safe = Array.isArray(trail) ? trail.slice(-MAX_NAV_TRAIL) : [];
    storage.setItem(NAV_TRAIL_KEY, JSON.stringify(safe));
  } catch {
    // Ignore private-mode storage quota limits
  }
}

export function recordPageVisit(existingTrail = [], currentEntry = {}, { isBackNavigation = false, maxEntries = MAX_NAV_TRAIL } = {}) {
  const url = toRelativeInternalUrl(currentEntry.url || '/');
  const pathname = normalizePathname(url);
  const label = String(currentEntry.label || getPageFriendlyLabel(url));
  const entry = { url, pathname, label };
  const list = Array.isArray(existingTrail) ? existingTrail.slice() : [];

  if (isBackNavigation) {
    // Trim forward entries back down to this destination if present in recent trail
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].url === url) {
        return list.slice(0, i + 1);
      }
    }
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].pathname === pathname) {
        return list.slice(0, i + 1);
      }
    }
    list.push(entry);
    return list.slice(-maxEntries);
  }

  const last = list[list.length - 1];
  if (last && last.url === entry.url) {
    return list;
  }
  list.push(entry);
  return list.slice(-maxEntries);
}

export function resolveBackNavigation(trail = [], { currentUrl = '/', referrerUrl = '', origin = '' } = {}) {
  const curUrl = toRelativeInternalUrl(currentUrl, origin);
  const curPath = normalizePathname(curUrl);
  const list = Array.isArray(trail) ? trail.slice() : [];

  // 1. Walk session trail backwards to find previous distinct page (ignoring same-page ?tool= query updates)
  for (let i = list.length - 1; i >= 0; i--) {
    const candidate = list[i];
    if (!candidate || !candidate.url) continue;
    const candPath = candidate.pathname || normalizePathname(candidate.url);
    if (candidate.url === curUrl || candPath === curPath) continue;
    return {
      targetUrl: candidate.url,
      label: candidate.label || getPageFriendlyLabel(candidate.url),
      source: 'trail',
      nextTrail: list.slice(0, i + 1),
    };
  }

  // 2. Check same-origin referrer if opened in tab directly from another page
  if (referrerUrl && isSafeInternalUrl(referrerUrl, origin)) {
    try {
      const refOrigin = new URL(referrerUrl).origin;
      const curOrigin = origin ? new URL(origin).origin : '';
      if (!curOrigin || refOrigin === curOrigin) {
        const refRel = toRelativeInternalUrl(referrerUrl, origin);
        if (refRel !== curUrl && normalizePathname(refRel) !== curPath) {
          return {
            targetUrl: refRel,
            label: getPageFriendlyLabel(refRel),
            source: 'referrer',
            nextTrail: [],
          };
        }
      }
    } catch {
      // Ignore malformed referrer
    }
  }

  // 3. Home has no parent page when trail and referrer are empty
  if (isHomePathname(curPath)) {
    return null;
  }

  // 4. Contextual hierarchy parent fallback
  if (PARENT_FALLBACKS.has(curPath)) {
    const parent = PARENT_FALLBACKS.get(curPath);
    return {
      targetUrl: parent.url,
      label: parent.label,
      source: 'parent',
      nextTrail: [],
    };
  }
  if (curPath.startsWith('/guides/')) {
    return {
      targetUrl: '/tools.html',
      label: 'All Tools',
      source: 'parent',
      nextTrail: [],
    };
  }
  return {
    targetUrl: '/tools.html',
    label: 'All Tools',
    source: 'parent',
    nextTrail: [],
  };
}

/**
 * Tracks in-page sub-feature / tab switches so Back first returns from sub-feature B -> A
 * before exiting back to the previous page.
 */
export class FeatureHistoryStack {
  constructor(maxDepth = 30) {
    this.maxDepth = Math.max(5, Number(maxDepth) || 30);
    this._items = [];
  }

  push(entry) {
    if (!entry || !entry.key) return;
    const prev = this._items[this._items.length - 1];
    if (prev && prev.key === entry.key) return;
    this._items.push(entry);
    if (this._items.length > this.maxDepth) {
      this._items.shift();
    }
  }

  pop() {
    return this._items.pop() || null;
  }

  peek() {
    return this._items.length ? this._items[this._items.length - 1] : null;
  }

  clear() {
    this._items.length = 0;
  }

  get size() {
    return this._items.length;
  }
}
