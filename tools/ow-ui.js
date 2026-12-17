/**
 * Ops Workspace — Global UX, Command Palette (Cmd+K / Ctrl+K),
 * PWA Offline Service Worker & In-App Install Prompt, EN/HI Language Switcher,
 * Cursor-Tracking Magnetic Spotlight & Scroll-Reveal Controller.
 * Zero external dependencies · Strict prefers-reduced-motion support.
 */
import {
  TOOL_REGISTRY,
  getCategoryById,
  searchTools,
  getRecentTools,
  getFavoriteTools,
  recordRecentTool,
  getToolIconSvg,
  escapeHtml,
} from './tool-registry.js';
import { getSavedLanguage, setLanguage, applyPageTranslations, t } from './i18n.js';
import {
  NAV_BACK_FLAG_KEY,
  getPageFriendlyLabel,
  readNavTrail,
  writeNavTrail,
  recordPageVisit,
  resolveBackNavigation,
  FeatureHistoryStack,
} from './navigation-history.js';
import { evaluateCommandQuickAnswer } from './command-quick-answer.js';

let paletteEl = null;
let inputEl = null;
let listEl = null;
let statusEl = null;
let activeIdx = 0;
let currentItems = [];
let previouslyFocused = null;
let initialized = false;

// Smart Back Navigation State
const featureStack = new FeatureHistoryStack(30);
let backHeaderBtn = null;
let backDockBtn = null;
let cachedBackResolution = null;
let lastTrackedPdfToolId = '';

// PWA Install State
let deferredInstallPrompt = null;
let pwaInstallBtn = null;
let iosGuideModal = null;

function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true
  );
}

function isIosDevice() {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
}

const THEME_ACTION = {
  id: '__action_theme',
  isAction: true,
  name: 'Toggle Dark / Light Theme',
  shortDesc: 'Switch between Modern Utility Studio light mode and Deep Ink dark mode.',
  accent: 'prod',
  icon: 'sliders',
  categoryLabel: 'Appearance',
};

const LANG_ACTION = {
  id: '__action_lang',
  isAction: true,
  name: 'Switch Language (English / हिन्दी)',
  shortDesc: 'Toggle interface language between English and Hindi.',
  accent: 'qr',
  icon: 'type',
  categoryLabel: 'Language',
};

const PWA_ACTION = {
  id: '__action_install_pwa',
  isAction: true,
  name: 'Install Ops Workspace App (Offline PWA)',
  shortDesc: 'Install Ops Workspace on your device for instant offline tool access.',
  accent: 'image',
  icon: 'layers',
  categoryLabel: 'Offline App',
};

const SHORTCUTS_ACTION = {
  id: '__action_shortcuts',
  isAction: true,
  name: 'Keyboard Shortcuts & Power Tips (?)',
  shortDesc: 'View all global keyboard shortcuts, drag gestures, and local paste tips.',
  accent: 'dev',
  icon: 'terminal',
  categoryLabel: 'Shortcuts',
};

function getAllToolsAction() {
  return {
    id: '__action_all_tools',
    isAction: true,
    href: '/tools.html',
    name: 'Browse All Free Tools Directory',
    shortDesc: `Explore all ${TOOL_REGISTRY.length} browser-local tools across every category.`,
    accent: 'convert',
    icon: 'layout-grid',
    categoryLabel: 'Directory',
  };
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function buildPaletteDom() {
  if (paletteEl || typeof document === 'undefined') return paletteEl;

  const backdrop = document.createElement('div');
  backdrop.className = 'ow-cmdk-backdrop';
  backdrop.id = 'owCmdkBackdrop';
  backdrop.hidden = true;
  backdrop.innerHTML =
    `<div class="ow-cmdk-modal" role="dialog" aria-modal="true" aria-label="Quick Tool Launcher">` +
      `<div class="ow-cmdk-head">` +
        `<span class="ow-cmdk-ico" aria-hidden="true">` +
          `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>` +
        `</span>` +
        `<input type="search" class="ow-cmdk-input" id="owCmdkInput" placeholder="Search tools, or type = 1499 * 1.18, 50 kg to lb, #6258e8..." autocomplete="off" spellcheck="false" aria-label="Search all tools" />` +
        `<button type="button" class="ow-cmdk-esc" id="owCmdkClose" aria-label="Close command palette">ESC</button>` +
      `</div>` +
      `<div class="mus-cmdk-hints" id="owCmdkHints" aria-label="Example searches">` +
        `<span class="mus-cmdk-hint-lbl">Try</span>` +
        `<button type="button" class="mus-cmdk-hint" data-cmdk-hint="Reduce PDF size">Reduce PDF size</button>` +
        `<button type="button" class="mus-cmdk-hint" data-cmdk-hint="Remove Excel duplicates">Remove Excel duplicates</button>` +
        `<button type="button" class="mus-cmdk-hint" data-cmdk-hint="= 1499 * 1.18">= 1499 * 1.18</button>` +
        `<button type="button" class="mus-cmdk-hint" data-cmdk-hint="50 kg to lb">50 kg to lb</button>` +
        `<button type="button" class="mus-cmdk-hint" data-cmdk-hint="#6258e8">#6258e8</button>` +
      `</div>` +
      `<div class="ow-cmdk-body">` +
        `<div class="ow-cmdk-status" id="owCmdkStatus"></div>` +
        `<ul class="ow-cmdk-list" id="owCmdkList" role="listbox"></ul>` +
      `</div>` +
      `<div class="ow-cmdk-foot">` +
        `<span><kbd>&uarr;</kbd><kbd>&darr;</kbd> Navigate &middot; <kbd>Enter</kbd> Open &middot; <kbd>Esc</kbd> Close</span>` +
        `<span>${TOOL_REGISTRY.length} browser-local tools</span>` +
      `</div>` +
    `</div>`;

  document.body.appendChild(backdrop);
  paletteEl = backdrop;
  inputEl = backdrop.querySelector('#owCmdkInput');
  listEl = backdrop.querySelector('#owCmdkList');
  statusEl = backdrop.querySelector('#owCmdkStatus');

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      closeCommandPalette();
      return;
    }
    const hintBtn = e.target.closest('[data-cmdk-hint]');
    if (hintBtn && inputEl) {
      inputEl.value = hintBtn.dataset.cmdkHint || '';
      activeIdx = 0;
      renderPaletteItems(inputEl.value.trim());
      inputEl.focus();
    }
  });

  backdrop.querySelector('#owCmdkClose')?.addEventListener('click', closeCommandPalette);

  inputEl?.addEventListener('input', () => {
    activeIdx = 0;
    renderPaletteItems(inputEl.value.trim());
  });

  inputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandPalette();
      return;
    }
    if (!currentItems.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % currentItems.length;
      syncActiveRow();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + currentItems.length) % currentItems.length;
      syncActiveRow();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = currentItems[activeIdx] || currentItems[0];
      if (item) executeItem(item);
    }
  });

  listEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cmdk-idx]');
    if (!btn) return;
    const idx = Number(btn.dataset.cmdkIdx);
    const item = currentItems[idx];
    if (item) {
      e.preventDefault();
      executeItem(item);
    }
  });

  return backdrop;
}

function showInstallGuideModal() {
  if (typeof document === 'undefined') return;
  if (!iosGuideModal) {
    iosGuideModal = document.createElement('div');
    iosGuideModal.className = 'ow-ios-modal-backdrop';
    iosGuideModal.id = 'owInstallGuideModal';
    iosGuideModal.innerHTML =
      `<div class="ow-ios-modal" role="dialog" aria-modal="true" aria-label="Install Ops Workspace App">` +
        `<h3>Install Ops Workspace App</h3>` +
        `<p id="owInstallGuideBody"></p>` +
        `<button type="button" class="ow-ios-close-btn" id="owInstallGuideClose">Got it</button>` +
      `</div>`;
    document.body.appendChild(iosGuideModal);
    iosGuideModal.addEventListener('click', (e) => {
      if (e.target === iosGuideModal) iosGuideModal.hidden = true;
    });
    iosGuideModal.querySelector('#owInstallGuideClose')?.addEventListener('click', () => {
      iosGuideModal.hidden = true;
    });
  }
  const body = iosGuideModal.querySelector('#owInstallGuideBody');
  if (body) {
    body.innerHTML = isIosDevice()
      ? '1. Tap the <strong>Share</strong> icon in Safari.<br>2. Scroll down and tap <strong>Add to Home Screen</strong>.<br>3. Launch Ops Workspace offline anytime like a native app.'
      : `Open your browser address bar or menu and click <strong>Install Ops Workspace</strong> (or <strong>Add to Home Screen</strong>) to launch all ${TOOL_REGISTRY.length} tools offline.`;
  }
  iosGuideModal.hidden = false;
}

async function triggerPwaInstall() {
  if (isRunningStandalone()) return false;
  if (deferredInstallPrompt) {
    await deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      deferredInstallPrompt = null;
      if (pwaInstallBtn) pwaInstallBtn.hidden = true;
      return true;
    }
    return false;
  }
  showInstallGuideModal();
  return false;
}

function executeItem(item) {
  if (item.id === '__action_theme') {
    const themeBtn = document.querySelector('.pub-theme-btn, [data-theme-toggle]');
    if (themeBtn) {
      themeBtn.click();
    } else {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { window.localStorage.setItem('ops_ws_theme_v1', next); } catch { /* noop */ }
    }
    closeCommandPalette();
    return;
  }

  if (item.id === '__action_lang') {
    const next = getSavedLanguage() === 'hi' ? 'en' : 'hi';
    setLanguage(next);
    closeCommandPalette();
    return;
  }

  if (item.id === '__action_install_pwa') {
    closeCommandPalette();
    triggerPwaInstall();
    return;
  }

  if (item.id === '__action_shortcuts') {
    closeCommandPalette();
    openShortcutsModal();
    return;
  }

  if (item.id === '__quick_answer' && item.copyValue) {
    copyTextWithFeedback(item.copyValue, null, `Copied ${item.copyValue}`);
    closeCommandPalette();
    return;
  }

  if (item.href) {
    if (!item.isAction && item.id) {
      recordRecentTool(item.id);
    }
    closeCommandPalette();
    window.location.href = item.href;
  }
}

function syncActiveRow() {
  if (!listEl) return;
  const rows = listEl.querySelectorAll('.ow-cmdk-item');
  rows.forEach((row, i) => {
    const isActive = i === activeIdx;
    row.classList.toggle('is-active', isActive);
    row.setAttribute('aria-selected', isActive ? 'true' : 'false');
    if (isActive) row.scrollIntoView({ block: 'nearest' });
  });
}

function renderPaletteItems(query) {
  if (!listEl || !statusEl) return;

  let items = [];
  if (!query) {
    const favs = getFavoriteTools().slice(0, 4).map((tItem) => ({ ...tItem, group: 'Saved Favorites' }));
    const favIds = new Set(favs.map((tItem) => tItem.id));
    const recents = getRecentTools()
      .filter((tItem) => !favIds.has(tItem.id))
      .slice(0, 4)
      .map((tItem) => ({ ...tItem, group: 'Recently Used' }));
    const usedIds = new Set([...favIds, ...recents.map((tItem) => tItem.id)]);
    const topPicks = TOOL_REGISTRY
      .filter((tItem) => tItem.popular && !usedIds.has(tItem.id))
      .sort((a, b) => a.popularOrder - b.popularOrder)
      .slice(0, 6)
      .map((tItem) => ({ ...tItem, group: 'Popular Tools' }));

    const quickActions = [
      { ...THEME_ACTION, group: 'Quick Actions' },
      { ...SHORTCUTS_ACTION, group: 'Quick Actions' },
      { ...LANG_ACTION, group: 'Quick Actions' },
    ];
    if (!isRunningStandalone()) {
      quickActions.push({ ...PWA_ACTION, group: 'Quick Actions' });
    }
    quickActions.push({ ...getAllToolsAction(), group: 'Quick Actions' });

    items = [...favs, ...recents, ...topPicks, ...quickActions];
    statusEl.textContent = favs.length
      ? `${favs.length} saved · Type to search all ${TOOL_REGISTRY.length} tools`
      : `Quick launch · Type to search all ${TOOL_REGISTRY.length} tools`;
  } else {
    const qL = query.toLowerCase();
    const quickAnswer = evaluateCommandQuickAnswer(query);
    const matches = searchTools(query, { limit: 10 });
    items = matches.map((tItem) => ({ ...tItem, group: 'Matching Tools' }));
    if (quickAnswer) {
      items.unshift({
        id: '__quick_answer',
        isQuickAnswer: true,
        isAction: quickAnswer.kind === 'copy',
        href: quickAnswer.href || '',
        name: quickAnswer.title,
        shortDesc: quickAnswer.subtitle,
        copyValue: quickAnswer.copyValue || '',
        swatchHex: quickAnswer.swatchHex || '',
        categoryLabel: quickAnswer.badge,
        icon: quickAnswer.icon || 'calculator',
        accent: quickAnswer.accent || 'prod',
        group: 'Instant Answer',
      });
    }
    if ('dark light theme mode'.includes(qL) || qL.includes('theme')) {
      items.push({ ...THEME_ACTION, group: 'Quick Actions' });
    }
    if ('hindi english language'.includes(qL) || qL.includes('hindi') || qL.includes('lang')) {
      items.push({ ...LANG_ACTION, group: 'Quick Actions' });
    }
    if (!isRunningStandalone() && ('install app pwa offline'.includes(qL) || qL.includes('install') || qL.includes('pwa'))) {
      items.push({ ...PWA_ACTION, group: 'Quick Actions' });
    }
    if ('keyboard shortcuts hotkeys help keys'.includes(qL) || qL.includes('shortcut') || qL.includes('hotkey')) {
      items.push({ ...SHORTCUTS_ACTION, group: 'Quick Actions' });
    }
    if (quickAnswer && !matches.length) {
      statusEl.textContent = `Instant answer for "${query}"`;
    } else if (quickAnswer) {
      statusEl.textContent = `Instant answer + ${matches.length} matching ${matches.length === 1 ? 'tool' : 'tools'}`;
    } else {
      statusEl.textContent = matches.length
        ? `${matches.length} matching ${matches.length === 1 ? 'tool' : 'tools'} for "${query}"`
        : `No tools matched "${query}"`;
    }
  }

  currentItems = items;
  if (activeIdx >= items.length) activeIdx = 0;

  if (!items.length) {
    listEl.innerHTML =
      `<li class="ow-cmdk-empty">No tools found for <strong>&ldquo;${escapeHtml(query)}&rdquo;</strong>. Try &ldquo;gst invoice&rdquo;, &ldquo;= 1499 * 1.18&rdquo;, &ldquo;50 kg to lb&rdquo;, or &ldquo;#6258e8&rdquo;.</li>`;
    return;
  }

  let lastGroup = '';
  const html = [];
  items.forEach((item, i) => {
    if (item.group && item.group !== lastGroup) {
      lastGroup = item.group;
      html.push(`<li class="ow-cmdk-group" role="presentation">${escapeHtml(item.group)}</li>`);
    }
    const cat = item.category ? getCategoryById(item.category) : null;
    const accent = item.accent || (cat ? cat.accent : 'pdf');
    const catLabel = item.categoryLabel || (cat ? cat.shortName : item.studioLabel || '');
    const hrefAttr = item.href ? `href="${escapeHtml(item.href)}"` : 'href="#action"';
    const qaClass = item.isQuickAnswer ? ' is-quick-answer' : '';
    const swatchHtml = item.swatchHex
      ? `<span class="ow-cmdk-swatch" style="background:${escapeHtml(item.swatchHex)}" aria-hidden="true"></span>`
      : '';
    const goLabel = item.copyValue ? 'Copy &rarr;' : (item.isAction ? 'Run &rarr;' : 'Open &rarr;');
    html.push(
      `<li role="option" aria-selected="${i === activeIdx ? 'true' : 'false'}">` +
        `<a class="ow-cmdk-item${qaClass}${i === activeIdx ? ' is-active' : ''}" ${hrefAttr} data-cmdk-idx="${i}">` +
          `<span class="tw-ico tw-ico-sm" data-accent="${escapeHtml(accent)}">${getToolIconSvg(item.icon)}</span>` +
          `<span class="ow-cmdk-item-body">` +
            `<span class="ow-cmdk-item-title">${swatchHtml}${escapeHtml(item.name)} <span class="ow-cmdk-item-cat">&middot; ${escapeHtml(catLabel)}</span></span>` +
            `<span class="ow-cmdk-item-desc">${escapeHtml(item.shortDesc)}</span>` +
          `</span>` +
          `<span class="ow-cmdk-item-go">${goLabel}</span>` +
        `</a>` +
      `</li>`
    );
  });

  listEl.innerHTML = html.join('');
}

export function openCommandPalette(initialQuery = '') {
  const el = buildPaletteDom();
  if (!el) return;
  previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  el.hidden = false;
  document.documentElement.classList.add('ow-cmdk-open');
  if (inputEl) {
    inputEl.value = initialQuery;
    activeIdx = 0;
    renderPaletteItems(initialQuery);
    requestAnimationFrame(() => {
      inputEl?.focus();
      inputEl?.select();
    });
  }
}

export function closeCommandPalette() {
  if (!paletteEl || paletteEl.hidden) return;
  paletteEl.hidden = true;
  document.documentElement.classList.remove('ow-cmdk-open');
  if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
    previouslyFocused.focus();
  }
  previouslyFocused = null;
}

function initLanguageSwitcher() {
  if (typeof document === 'undefined') return;
  const currentLang = getSavedLanguage();
  applyPageTranslations(currentLang);

  // Mount compact EN / हिं button in the public header action group without disrupting Top Bar symmetry
  const headerActions = document.querySelector('.pub-header-inner > div:last-child');
  if (headerActions && !headerActions.querySelector('[data-lang-toggle]')) {
    const langBtn = document.createElement('button');
    langBtn.type = 'button';
    langBtn.className = 'ow-lang-btn';
    langBtn.setAttribute('data-lang-toggle', '1');
    langBtn.textContent = currentLang === 'hi' ? 'EN' : 'हिं';
    langBtn.setAttribute('aria-label', currentLang === 'hi' ? 'Switch language to English' : 'भाषा हिन्दी में बदलें');
    langBtn.setAttribute('title', currentLang === 'hi' ? 'Switch to English' : 'हिन्दी में देखें');
    langBtn.addEventListener('click', () => {
      setLanguage(getSavedLanguage() === 'hi' ? 'en' : 'hi');
    });
    headerActions.insertBefore(langBtn, headerActions.firstChild);
  }
}

function initPwaAndOfflineSupport() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // 1. Register Offline Service Worker
  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Ignore SW registration restrictions in sandboxed iframes
    });
  }

  // 2. Mount In-App Install Button (shows automatically on beforeinstallprompt or iOS Safari, hidden in standalone)
  if (!isRunningStandalone() && !document.getElementById('owPwaInstallBtn')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'owPwaInstallBtn';
    btn.className = 'ow-pwa-install-btn';
    btn.hidden = !isIosDevice();
    btn.innerHTML =
      `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>` +
      `<span data-i18n="pwa_install">${t('pwa_install')}</span>`;
    btn.addEventListener('click', triggerPwaInstall);
    document.body.appendChild(btn);
    pwaInstallBtn = btn;
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (pwaInstallBtn && !isRunningStandalone()) {
      pwaInstallBtn.hidden = false;
    }
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (pwaInstallBtn) pwaInstallBtn.hidden = true;
  });

  // 3. Offline Connectivity Indicator Banner
  let offlineBar = document.getElementById('owOfflineBanner');
  if (!offlineBar) {
    offlineBar = document.createElement('div');
    offlineBar.id = 'owOfflineBanner';
    offlineBar.className = 'ow-offline-banner';
    offlineBar.setAttribute('role', 'status');
    offlineBar.setAttribute('aria-live', 'polite');
    offlineBar.hidden = navigator.onLine !== false;
    offlineBar.innerHTML = `<span data-i18n="pwa_offline">${t('pwa_offline')}</span>`;
    document.body.appendChild(offlineBar);
  }
  const syncOnline = () => {
    if (offlineBar) offlineBar.hidden = navigator.onLine !== false;
  };
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);
}

function initSpotlightHover() {
  if (prefersReducedMotion()) return;
  if (typeof window === 'undefined' || !window.matchMedia('(pointer: fine)').matches) return;

  let activeCard = null;
  let rafId = 0;
  let latestX = 0;
  let latestY = 0;

  document.addEventListener('pointermove', (e) => {
    const card = e.target?.closest?.('.tw-card, .tw-cat-card');
    if (!card) {
      activeCard = null;
      return;
    }
    activeCard = card;
    latestX = e.clientX;
    latestY = e.clientY;
    if (!rafId) {
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (!activeCard) return;
        const rect = activeCard.getBoundingClientRect();
        const x = Math.round(latestX - rect.left);
        const y = Math.round(latestY - rect.top);
        activeCard.style.setProperty('--mx', `${x}px`);
        activeCard.style.setProperty('--my', `${y}px`);
      });
    }
  }, { passive: true });
}

function initStickyHeaderElevation() {
  const header = document.querySelector('.pub-header');
  if (!header) return;
  let ticking = false;
  const sync = () => {
    ticking = false;
    header.classList.toggle('is-scrolled', window.scrollY > 12);
  };
  sync();
  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(sync);
    }
  }, { passive: true });
}

function initScrollReveals() {
  const nodes = document.querySelectorAll('.ow-reveal');
  if (!nodes.length) return;
  if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
    nodes.forEach((n) => n.classList.add('is-visible'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        io.unobserve(entry.target);
      }
    }
  }, { threshold: 0.08, rootMargin: '0px 0px -24px 0px' });
  nodes.forEach((n) => io.observe(n));
}

/* ==========================================================================
   PROJECT INFINITY — WORKSPACE DRAWER, TOAST SYSTEM & OFFLINE POWER STATION
   ========================================================================== */
const WORKSPACE_GROUPS = [
  {
    title: 'Workstation OS & Mission Control',
    items: [
      { label: 'Universal Workstation OS', href: '/workstation.html', badge: 'OS' },
      { label: 'Knowledge Vault & Graph', href: '/knowledge-vault.html', badge: 'New' },
    ],
  },
  {
    title: 'Core File & Comparison Labs',
    items: [
      { label: 'Universal File Lab & DNA', href: '/file-lab.html', badge: 'New' },
      { label: 'Bulk PDF Fixer', href: '/bulk-pdf-fixer.html', badge: 'Pro' },
      { label: 'Reality Compare Studio', href: '/compare-studio.html', badge: 'New' },
      { label: 'PDF Studio Pro', href: '/pdf-tools.html', badge: 'Pro' },
      { label: 'Universal File Converter', href: '/file-converter.html' },
    ],
  },
  {
    title: 'Data, SQL & Automation',
    items: [
      { label: 'SQL Database & Data Fusion', href: '/database-studio.html', badge: 'New' },
      { label: 'Automation, Twin & Mining', href: '/automation-studio.html', badge: 'New' },
      { label: 'Data Detective & Charts', href: '/data-studio.html' },
      { label: 'Multi-Step Pipelines', href: '/pipelines.html' },
    ],
  },
  {
    title: 'Design, Build & Media',
    items: [
      { label: 'App & Website Builder', href: '/app-builder.html', badge: 'New' },
      { label: 'Creative & Print Factory', href: '/creative-studio.html' },
      { label: 'Shipping Label Cropper', href: '/shipping-studio.html' },
      { label: 'QR & Barcode Studio', href: '/qr-tools.html' },
      { label: 'Business & GST Studio', href: '/business-tools.html' },
      { label: 'Express Photo Studio & BG Remover', href: '/image-studio.html?tool=editor', badge: 'Pro' },
      { label: 'Image Target-KB Compressor', href: '/image-studio.html' },
      { label: 'Screenshot Markup & Blur', href: '/markup-studio.html', badge: 'New' },
      { label: 'Passport Photo & Media', href: '/media-studio.html' },
      { label: 'Notepad++ Online Code Editor', href: '/notepad-studio.html', badge: 'New' },
      { label: 'JS Viewer, Beautifier & Sandbox', href: '/utility-tools.html?tool=js', badge: 'New' },
      { label: 'Text, Security & Dev Suite', href: '/utility-tools.html' },
    ],
  },
  {
    title: 'Workspace & Directory',
    items: [
      { label: 'All Free Tools Directory', href: '/tools.html' },
      { label: 'Operations Hub Overview', href: '/operations-hub.html' },
    ],
  },
];

let drawerBackdrop = null;

const TOAST_ICONS = {
  success: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/></svg>',
  error: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/></svg>',
  warning: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
};

export function showToast(message, type = 'info', durationMs = 2800) {
  if (typeof document === 'undefined' || !message) return;
  let host = document.getElementById('owToastHost');
  if (!host) {
    host = document.createElement('div');
    host.id = 'owToastHost';
    host.className = 'ow-toast-host';
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = `ow-toast is-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const icon = TOAST_ICONS[type] || TOAST_ICONS.info;
  el.innerHTML = `<span class="mus-toast-ico">${icon}</span><span>${escapeHtml(String(message))}</span>`;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-shown'));
  setTimeout(() => {
    el.classList.remove('is-shown');
    setTimeout(() => el.remove(), 220);
  }, durationMs);
}

function buildWorkspaceDrawer() {
  if (drawerBackdrop || typeof document === 'undefined') return drawerBackdrop;
  const currentPath = window.location.pathname || '/';
  const wrap = document.createElement('div');
  wrap.className = 'ow-drawer-backdrop';
  wrap.id = 'owWorkspaceDrawer';
  wrap.hidden = true;

  const groupsHtml = WORKSPACE_GROUPS.map((g) => (
    `<div class="ow-drawer-group">` +
      `<div class="ow-drawer-group-title">${escapeHtml(g.title)}</div>` +
      g.items.map((it) => {
        const active = currentPath === it.href ? ' is-current' : '';
        const tag = it.badge ? `<span class="ow-drawer-tag">${escapeHtml(it.badge)}</span>` : '';
        return `<a class="ow-drawer-link${active}" href="${escapeHtml(it.href)}"><span>${escapeHtml(it.label)}</span>${tag}</a>`;
      }).join('') +
    `</div>`
  )).join('');

  wrap.innerHTML =
    `<aside class="ow-drawer-panel" role="dialog" aria-modal="true" aria-label="Ops Workspace Studios Navigation">` +
      `<div class="ow-drawer-head">` +
        `<div><strong>Ops Workspace Studios</strong><span>${TOOL_REGISTRY.length} browser-local tools</span></div>` +
        `<button type="button" class="ow-drawer-close" id="owDrawerCloseBtn" aria-label="Close studios drawer">&times;</button>` +
      `</div>` +
      `<div class="ow-drawer-body">` +
        `<button type="button" class="ow-drawer-cmdk" id="owDrawerCmdkBtn">Search all ${TOOL_REGISTRY.length} tools... <kbd>⌘K</kbd></button>` +
        groupsHtml +
      `</div>` +
      `<div class="ow-drawer-foot">` +
        `<div class="ow-drawer-offline" id="owDrawerOfflineStatus"></div>` +
        `<div class="ow-drawer-note">All studios run 100% locally in your browser. Team Sign-In requires internet.</div>` +
      `</div>` +
    `</aside>`;

  document.body.appendChild(wrap);
  drawerBackdrop = wrap;

  const syncDrawerNet = () => {
    const el = wrap.querySelector('#owDrawerOfflineStatus');
    if (!el) return;
    const online = navigator.onLine !== false;
    el.innerHTML = online
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg><span>Online &middot; Offline PWA cache ready</span>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg><span>Offline Mode &middot; Local tools active</span>';
  };
  syncDrawerNet();
  window.addEventListener('online', syncDrawerNet);
  window.addEventListener('offline', syncDrawerNet);

  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) closeWorkspaceDrawer();
  });
  wrap.querySelector('#owDrawerCloseBtn')?.addEventListener('click', closeWorkspaceDrawer);
  wrap.querySelector('#owDrawerCmdkBtn')?.addEventListener('click', () => {
    closeWorkspaceDrawer();
    openCommandPalette();
  });
  return wrap;
}

export function openWorkspaceDrawer() {
  const el = buildWorkspaceDrawer();
  if (!el) return;
  el.hidden = false;
  document.documentElement.classList.add('ow-cmdk-open');
  el.querySelector('#owDrawerCloseBtn')?.focus();
}

export function closeWorkspaceDrawer() {
  if (!drawerBackdrop || drawerBackdrop.hidden) return;
  drawerBackdrop.hidden = true;
  document.documentElement.classList.remove('ow-cmdk-open');
}

function initWorkspaceDrawerButton() {
  if (typeof document === 'undefined') return;
  // Skip mounting topbar buttons inside embedded iframe views
  try {
    if (window.self !== window.top) return;
  } catch {
    return;
  }
  const pubActions = document.querySelector('.pub-header-inner > div:last-child');
  const suiteActions = document.querySelector('.suite-topbar-action');
  const headerActions = pubActions || suiteActions;
  if (!headerActions) return;

  if (suiteActions && !suiteActions.querySelector('[data-open-cmdk]')) {
    const cmdBtn = document.createElement('button');
    cmdBtn.type = 'button';
    cmdBtn.className = 'ow-cmdk-trigger';
    cmdBtn.setAttribute('data-open-cmdk', '1');
    cmdBtn.setAttribute('aria-label', 'Search all tools (Ctrl+K or Cmd+K)');
    cmdBtn.setAttribute('title', 'Quick Tool Launcher (Ctrl+K / ⌘K)');
    cmdBtn.innerHTML =
      `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>` +
      `<span>Tools</span><kbd>⌘K</kbd>`;
    suiteActions.insertBefore(cmdBtn, suiteActions.firstChild);
  }

  if (!headerActions.querySelector('[data-open-drawer]')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ow-studios-btn';
    btn.setAttribute('data-open-drawer', '1');
    btn.setAttribute('aria-label', 'Open Studios Workspace Drawer (Alt+M)');
    btn.setAttribute('title', 'Switch Studios (Alt+M)');
    btn.innerHTML =
      `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>` +
      `<span>Studios</span>`;
    btn.addEventListener('click', openWorkspaceDrawer);
    headerActions.insertBefore(btn, headerActions.firstChild);
  }
}

let shortcutsBackdrop = null;

function buildShortcutsModal() {
  if (shortcutsBackdrop || typeof document === 'undefined') return shortcutsBackdrop;
  const wrap = document.createElement('div');
  wrap.className = 'ow-kbd-backdrop';
  wrap.id = 'owShortcutsModal';
  wrap.hidden = true;
  wrap.innerHTML =
    `<div class="ow-kbd-modal" role="dialog" aria-modal="true" aria-label="Keyboard Shortcuts">` +
      `<div class="ow-kbd-head">` +
        `<div>` +
          `<h2>Keyboard Shortcuts &amp; Studio Controls</h2>` +
          `<p>Fast navigation across all ${TOOL_REGISTRY.length} browser-local tools</p>` +
        `</div>` +
        `<button type="button" class="ow-kbd-close" id="owShortcutsCloseBtn" aria-label="Close shortcuts">&times;</button>` +
      `</div>` +
      `<div class="ow-kbd-grid">` +
        `<div class="ow-kbd-row"><span>Open Quick Tool Search (Command Palette)</span><span class="ow-kbd-keys"><kbd>⌘</kbd><kbd>K</kbd> / <kbd>Ctrl</kbd><kbd>K</kbd></span></div>` +
        `<div class="ow-kbd-row"><span>Go Back to Previous Feature or Page</span><span class="ow-kbd-keys"><kbd>Alt</kbd><kbd>&larr;</kbd></span></div>` +
        `<div class="ow-kbd-row"><span>Open Studios Switcher Drawer</span><span class="ow-kbd-keys"><kbd>Alt</kbd><kbd>M</kbd></span></div>` +
        `<div class="ow-kbd-row"><span>Show / Hide Keyboard Shortcuts</span><span class="ow-kbd-keys"><kbd>?</kbd> or <kbd>Alt</kbd><kbd>/</kbd></span></div>` +
        `<div class="ow-kbd-row"><span>Toggle Dark / Light Studio Theme</span><span class="ow-kbd-keys"><kbd>Alt</kbd><kbd>Shift</kbd><kbd>D</kbd></span></div>` +
        `<div class="ow-kbd-row"><span>Paste Image or Screenshot directly into Studio</span><span class="ow-kbd-keys"><kbd>Ctrl</kbd><kbd>V</kbd></span></div>` +
        `<div class="ow-kbd-row"><span>Undo / Redo inside Photo, Markup &amp; PDF Editors</span><span class="ow-kbd-keys"><kbd>Ctrl</kbd><kbd>Z</kbd> / <kbd>Ctrl</kbd><kbd>Y</kbd></span></div>` +
        `<div class="ow-kbd-row"><span>Drop any file anywhere on screen to load immediately</span><span class="ow-kbd-keys"><kbd>Drag &amp; Drop</kbd></span></div>` +
        `<div class="ow-kbd-row"><span>Close active modal or dialog</span><span class="ow-kbd-keys"><kbd>Esc</kbd></span></div>` +
      `</div>` +
    `</div>`;
  document.body.appendChild(wrap);
  shortcutsBackdrop = wrap;
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) closeShortcutsModal();
  });
  wrap.querySelector('#owShortcutsCloseBtn')?.addEventListener('click', closeShortcutsModal);
  return wrap;
}

export function openShortcutsModal() {
  const el = buildShortcutsModal();
  if (!el) return;
  closeCommandPalette();
  closeWorkspaceDrawer();
  el.hidden = false;
  document.documentElement.classList.add('ow-cmdk-open');
  el.querySelector('#owShortcutsCloseBtn')?.focus();
}

export function closeShortcutsModal() {
  if (!shortcutsBackdrop || shortcutsBackdrop.hidden) return;
  shortcutsBackdrop.hidden = true;
  document.documentElement.classList.remove('ow-cmdk-open');
}

export async function copyTextWithFeedback(text, buttonEl = null, label = 'Copied to clipboard') {
  if (!text) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    if (buttonEl) {
      const prev = buttonEl.textContent;
      buttonEl.classList.add('is-copied');
      buttonEl.textContent = 'Copied ✓';
      setTimeout(() => {
        buttonEl.classList.remove('is-copied');
        buttonEl.textContent = prev;
      }, 1400);
    }
    showToast(label, 'success', 2000);
    return true;
  } catch {
    showToast('Copy failed — select text manually', 'warning');
    return false;
  }
}

export function startSafeViewTransition(updateFn) {
  if (typeof updateFn !== 'function') return;
  if (
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    !prefersReducedMotion()
  ) {
    try {
      return document.startViewTransition(() => {
        updateFn();
      });
    } catch {
      updateFn();
      return null;
    }
  }
  updateFn();
  return null;
}

let navProgressEl = null;
let navProgressTimer = 0;

function ensureNavProgressBar() {
  if (typeof document === 'undefined' || !document.body) return null;
  if (navProgressEl && navProgressEl.isConnected) return navProgressEl;
  const bar = document.createElement('div');
  bar.id = 'owNavProgress';
  bar.className = 'ow-nav-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  navProgressEl = bar;
  return bar;
}

function triggerNavProgress() {
  if (typeof document === 'undefined' || prefersReducedMotion()) return;
  try {
    if (window.self !== window.top) return;
  } catch {
    return;
  }
  const bar = ensureNavProgressBar();
  if (!bar) return;
  clearTimeout(navProgressTimer);
  bar.classList.remove('is-complete', 'is-active');
  void bar.offsetWidth;
  bar.classList.add('is-active');
  navProgressTimer = setTimeout(() => {
    bar.classList.remove('is-active');
  }, 4500);
}

function resetNavProgress() {
  clearTimeout(navProgressTimer);
  if (!navProgressEl) return;
  navProgressEl.classList.remove('is-active', 'is-complete');
}

function initNavigationTransitions() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target?.closest?.('a[href]');
    if (!link) return;
    if (link.hasAttribute('download')) return;
    const target = (link.getAttribute('target') || '').trim().toLowerCase();
    if (target && target !== '_self') return;
    const rawHref = (link.getAttribute('href') || '').trim();
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) return;
    try {
      const dest = new URL(rawHref, window.location.href);
      if (dest.origin !== window.location.origin) return;
      if (dest.pathname === window.location.pathname && dest.search === window.location.search) return;
      triggerNavProgress();
    } catch {
      // Ignore malformed href values
    }
  });

  window.addEventListener('pageshow', resetNavProgress);
  window.addEventListener('pagehide', resetNavProgress);
}

export function initSmoothTabTransitions() {
  if (typeof document === 'undefined' || prefersReducedMotion()) return;
  const TAB_TRIGGER_SELECTOR = [
    '[role="tab"]',
    '.tool-tab',
    '.mus-domain-tab',
    '.ims-tab-btn',
    '.pdf-nav-btn',
    '.ut-tab',
    '.ut-tab-btn',
    '.bz-tab',
    '.ds-tab',
    '.db-tab',
    '.au-tab',
    '.ab-tab',
    '.rc-tab',
    '.cf-tab',
    '.kv-tab',
    '.fl-tab',
    '.ms-tab',
    '.ow-view-btn',
    '[data-tool]',
    '[data-tab]',
  ].join(', ');
  const PANE_TARGET_SELECTOR = [
    '[role="tabpanel"]:not([hidden])',
    '.tool-pane:not([hidden]):not(.hidden)',
    '.ut-pane:not([hidden]):not(.hidden)',
    '.bz-pane:not([hidden]):not(.hidden)',
    '.ds-pane:not([hidden]):not(.hidden)',
    '.db-pane:not([hidden]):not(.hidden)',
    '.au-pane:not([hidden]):not(.hidden)',
    '.ab-pane:not([hidden]):not(.hidden)',
    '.rc-pane:not([hidden]):not(.hidden)',
    '.cf-pane:not([hidden]):not(.hidden)',
    '.kv-pane:not([hidden]):not(.hidden)',
    '.fl-pane:not([hidden]):not(.hidden)',
    '.ms-pane:not([hidden]):not(.hidden)',
    '.ims-pane:not([hidden]):not(.hidden)',
    '.pdf-tool-view:not(.hidden)',
    '[data-pane]:not([hidden]):not(.hidden)',
  ].join(', ');

  document.addEventListener('click', (e) => {
    const tab = e.target?.closest?.(TAB_TRIGGER_SELECTOR);
    if (!tab) return;
    requestAnimationFrame(() => {
      const candidates = document.querySelectorAll(PANE_TARGET_SELECTOR);
      candidates.forEach((pane) => {
        if (pane.offsetParent === null) return;
        pane.classList.remove('ow-pane-enter');
        void pane.offsetWidth;
        pane.classList.add('ow-pane-enter');
      });
    });
  });
}

function initMobileThumbDock() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (document.getElementById('owMobileDock')) return;
  // Never mount the bottom mobile dock inside embedded iframes (e.g., Workstation OS windows)
  try {
    if (window.self !== window.top) return;
  } catch {
    return;
  }
  const path = window.location.pathname || '/';
  const isHome = path === '/' || path === '/home.html';
  const isMarkup = path === '/markup-studio.html';
  const isTools = path === '/tools.html';

  const nav = document.createElement('nav');
  nav.id = 'owMobileDock';
  nav.className = 'ow-mobile-dock';
  nav.setAttribute('aria-label', 'Quick mobile navigation');
  nav.innerHTML =
    `<button type="button" class="ow-dock-item ow-dock-back" data-dock-back data-ow-back="1" aria-label="Go back" hidden>` +
      `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>` +
      `<span data-i18n="nav_back">${escapeHtml(t('nav_back'))}</span>` +
    `</button>` +
    `<a href="/" class="ow-dock-item${isHome ? ' is-active' : ''}" aria-label="Home">` +
      `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>` +
      `<span data-i18n="nav_home">${escapeHtml(t('nav_home'))}</span>` +
    `</a>` +
    `<button type="button" class="ow-dock-item" data-dock-cmdk aria-label="Search all tools">` +
      `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>` +
      `<span>Search</span>` +
    `</button>` +
    `<a href="/markup-studio.html" class="ow-dock-item${isMarkup ? ' is-active' : ''}" aria-label="Screenshot Markup & Blur">` +
      `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19 7-7 3 3-7 7-3-3z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/></svg>` +
      `<span>Markup</span>` +
    `</a>` +
    `<button type="button" class="ow-dock-item${isTools ? ' is-active' : ''}" data-dock-drawer aria-label="Open Studios drawer">` +
      `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>` +
      `<span>Studios</span>` +
    `</button>`;

  backDockBtn = nav.querySelector('[data-dock-back]');
  backDockBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    closeWorkspaceDrawer();
    closeCommandPalette();
    goBackSmart();
  });
  nav.querySelector('[data-dock-cmdk]')?.addEventListener('click', () => {
    closeWorkspaceDrawer();
    openCommandPalette();
  });
  nav.querySelector('[data-dock-drawer]')?.addEventListener('click', () => {
    closeCommandPalette();
    openWorkspaceDrawer();
  });

  document.body.appendChild(nav);
  syncBackButtons();
}

const IGNORED_TABLIST_IDS = new Set(['bfFilterTabs', 'pdfCatFilter', 'studioDocTabs', 'npTabStrip']);
const IGNORED_TAB_CLASSES = ['bf-filter-tab', 'pdf-cat-tab', 'mus-domain-tab', 'tw-filter-tab', 'st-doc-tab', 'np-tab', 'np-split-tab'];
const FEATURE_TAB_SELECTOR = '[role="tab"], .ut-tab, .ab-tab, .au-tab, .bz-tab, .rc-tab, .cf-tab, .ds-tab, .db-tab, .ims-tab-btn, .ms-tab, .tool-tab, .conv-cat-card, .kv-tab, .fl-tab';

function getCurrentUrlRelative() {
  if (typeof window === 'undefined') return '/';
  return `${window.location.pathname || '/'}${window.location.search || ''}`;
}

function getTabLabel(el) {
  if (!el) return 'Previous View';
  const titleEl = el.querySelector?.('.conv-cat-name, strong, span:not(.tw-count)');
  const raw = titleEl ? titleEl.textContent : el.textContent;
  return String(raw || 'Previous View').replace(/\s+/g, ' ').trim().slice(0, 48);
}

function getTabKey(tablist, el) {
  const listKey = tablist?.id || tablist?.getAttribute?.('aria-label') || 'tabs';
  const itemKey =
    el.dataset?.tool ||
    el.dataset?.view ||
    el.dataset?.mode ||
    el.dataset?.tab ||
    el.dataset?.section ||
    el.dataset?.ctab ||
    el.dataset?.catMode ||
    el.id ||
    getTabLabel(el);
  return `${listKey}::${itemKey}`;
}

function recordCurrentRouteVisit() {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  let isBack = false;
  try {
    isBack = window.sessionStorage.getItem(NAV_BACK_FLAG_KEY) === '1';
    window.sessionStorage.removeItem(NAV_BACK_FLAG_KEY);
  } catch {
    // Ignore storage restriction
  }
  const curUrl = getCurrentUrlRelative();
  const prevTrail = readNavTrail(window.sessionStorage);
  const nextTrail = recordPageVisit(
    prevTrail,
    { url: curUrl, label: getPageFriendlyLabel(curUrl) },
    { isBackNavigation: isBack }
  );
  writeNavTrail(window.sessionStorage, nextTrail);
  cachedBackResolution = resolveBackNavigation(nextTrail, {
    currentUrl: curUrl,
    referrerUrl: typeof document !== 'undefined' ? document.referrer : '',
    origin: window.location.origin,
  });
}

function syncBackButtons() {
  const topFeat = featureStack.peek();
  const inPdfToolMode = typeof document !== 'undefined' && document.body?.dataset?.pdfState === 'tool';
  let destLabel = '';

  if (topFeat && topFeat.label) {
    destLabel = topFeat.label;
  } else if (inPdfToolMode) {
    destLabel = 'PDF Home';
  } else if (cachedBackResolution && cachedBackResolution.label) {
    destLabel = cachedBackResolution.label;
  }

  const show = Boolean(destLabel);
  const btnText = t('nav_back');
  const fullAria = show ? `${btnText} to ${destLabel}` : btnText;

  if (backHeaderBtn) {
    backHeaderBtn.hidden = !show;
    backHeaderBtn.setAttribute('aria-label', fullAria);
    backHeaderBtn.setAttribute('title', show ? `${fullAria} (Alt+←)` : btnText);
    const lblSpan = backHeaderBtn.querySelector('[data-ow-back-label]');
    if (lblSpan) lblSpan.textContent = btnText;
  }

  if (backDockBtn) {
    backDockBtn.hidden = !show;
    backDockBtn.setAttribute('aria-label', fullAria);
    const dockSpan = backDockBtn.querySelector('span');
    if (dockSpan) dockSpan.textContent = btnText;
    const dock = backDockBtn.closest('#owMobileDock');
    if (dock) dock.classList.toggle('has-back', show);
  }
}

export function pushFeatureBackStep(label, restoreFn, key = '') {
  const cleanLabel = String(label || 'Previous View').trim();
  if (typeof restoreFn !== 'function') return;
  featureStack.push({
    type: 'fn',
    key: key || `fn::${cleanLabel}::${featureStack.size}`,
    label: cleanLabel,
    restore: restoreFn,
  });
  syncBackButtons();
}

export function goBackSmart() {
  const step = featureStack.pop();
  if (step) {
    if (step.type === 'tab' && step.el && step.el.isConnected) {
      step.el.click();
      if (typeof step.el.focus === 'function') {
        try { step.el.focus({ preventScroll: true }); } catch { /* noop */ }
      }
      syncBackButtons();
      return { mode: 'feature', label: step.label };
    }
    if (step.type === 'fn' && typeof step.restore === 'function') {
      step.restore();
      syncBackButtons();
      return { mode: 'feature', label: step.label };
    }
  }

  // If on PDF Studio's focused tool view, step back cleanly to PDF Home first
  if (typeof document !== 'undefined' && document.body?.dataset?.pdfState === 'tool') {
    const pdfHomeBtn = document.getElementById('toolBackHomeBtn');
    if (pdfHomeBtn) {
      pdfHomeBtn.click();
      syncBackButtons();
      return { mode: 'pdf-home', label: 'PDF Home' };
    }
  }

  // Cross-page navigation back to previous route or hierarchy parent
  if (typeof window === 'undefined') return { mode: 'none' };
  const trail = readNavTrail(window.sessionStorage);
  const res = resolveBackNavigation(trail, {
    currentUrl: getCurrentUrlRelative(),
    referrerUrl: typeof document !== 'undefined' ? document.referrer : '',
    origin: window.location.origin,
  });
  if (!res) return { mode: 'none' };

  try {
    writeNavTrail(window.sessionStorage, res.nextTrail);
    window.sessionStorage.setItem(NAV_BACK_FLAG_KEY, '1');
  } catch {
    // Ignore private-mode storage restrictions
  }
  triggerNavProgress();
  window.location.href = res.targetUrl;
  return { mode: 'route', targetUrl: res.targetUrl, label: res.label };
}

function initBackHeaderControl() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  try {
    if (window.self !== window.top) return;
  } catch {
    return;
  }

  const headerInner =
    document.querySelector('.pub-header-inner') ||
    document.querySelector('.suite-topbar-inner') ||
    document.querySelector('.os-topbar');
  if (!headerInner || headerInner.querySelector('[data-ow-back]')) return;

  const brandEl = headerInner.querySelector('.pub-brand, .suite-brand, .os-brand');
  if (!brandEl || !brandEl.parentElement) return;

  let group = brandEl.closest('.ow-brand-group');
  if (!group) {
    group = document.createElement('div');
    group.className = 'ow-brand-group';
    brandEl.parentElement.insertBefore(group, brandEl);
    group.appendChild(brandEl);
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'owBackBtn';
  btn.className = 'ow-back-btn';
  btn.setAttribute('data-ow-back', '1');
  btn.innerHTML =
    `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>` +
    `<span data-ow-back-label data-i18n="nav_back">${escapeHtml(t('nav_back'))}</span>`;
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    goBackSmart();
  });

  group.insertBefore(btn, brandEl);
  backHeaderBtn = btn;
  syncBackButtons();
}

function initInStudioFeatureTracking() {
  if (typeof document === 'undefined') return;

  // Track tab / sub-feature switches inside multi-tool studios on genuine user clicks
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    const tab = e.target?.closest?.(FEATURE_TAB_SELECTOR);
    if (!tab) return;
    if (IGNORED_TAB_CLASSES.some((cls) => tab.classList.contains(cls))) return;

    const tablist = tab.closest('[role="tablist"], .ut-tabs, .ab-tabs, .au-tabs, .bz-tabs, .rc-tabs, .cf-tabs, .ds-tabs, .db-tabs, .ims-top-tabs, .ms-tabs, .tool-tabs, .conv-cat-grid, .kv-tabs, .fl-tabs');
    if (!tablist || IGNORED_TABLIST_IDS.has(tablist.id)) return;
    if (tab.closest('[hidden], .hidden, .ow-drawer-backdrop, .ow-cmdk-backdrop')) return;

    const candidates = Array.from(tablist.querySelectorAll(FEATURE_TAB_SELECTOR));
    const currentActive = candidates.find(
      (c) => c !== tab && (c.getAttribute('aria-selected') === 'true' || c.classList.contains('is-active') || c.classList.contains('active'))
    );
    if (currentActive) {
      featureStack.push({
        type: 'tab',
        el: currentActive,
        label: getTabLabel(currentActive),
        key: getTabKey(tablist, currentActive),
      });
      requestAnimationFrame(syncBackButtons);
    }
  }, true);

  // Track PDF Studio's tool switcher dropdown (#pdfToolSwitcher) + tool/home transitions
  const pdfSwitcher = document.getElementById('pdfToolSwitcher');
  if (pdfSwitcher) {
    lastTrackedPdfToolId = pdfSwitcher.value || '';
    pdfSwitcher.addEventListener('focus', () => {
      lastTrackedPdfToolId = pdfSwitcher.value || lastTrackedPdfToolId;
    });
    pdfSwitcher.addEventListener('change', (e) => {
      if (!e.isTrusted) {
        lastTrackedPdfToolId = pdfSwitcher.value || '';
        return;
      }
      const prevId = lastTrackedPdfToolId;
      const nextId = pdfSwitcher.value || '';
      if (prevId && nextId && prevId !== nextId) {
        const prevOpt = Array.from(pdfSwitcher.options).find((o) => o.value === prevId);
        const prevLabel = prevOpt ? prevOpt.textContent.trim() : 'Previous PDF Tool';
        featureStack.push({
          type: 'fn',
          key: `pdf-tool::${prevId}`,
          label: prevLabel,
          restore: () => {
            if (typeof window.__owPdfSelectTool === 'function') {
              window.__owPdfSelectTool(prevId);
            } else {
              pdfSwitcher.value = prevId;
              pdfSwitcher.dispatchEvent(new Event('change', { bubbles: true }));
            }
          },
        });
      }
      lastTrackedPdfToolId = nextId;
      requestAnimationFrame(syncBackButtons);
    });
  }

  // Keep Back button in sync with PDF Studio state transitions (home <-> tool <-> studio)
  if (document.body && typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.attributeName === 'data-pdf-state') {
          if (document.body.dataset.pdfState === 'home') {
            featureStack.clear();
          } else if (pdfSwitcher) {
            lastTrackedPdfToolId = pdfSwitcher.value || '';
          }
          syncBackButtons();
        }
      }
    });
    obs.observe(document.body, { attributes: true, attributeFilter: ['data-pdf-state'] });
  }

  window.addEventListener('ow:lang-changed', () => syncBackButtons());
}

function initTactileTouchFeedback() {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return;
  if (typeof navigator.vibrate !== 'function') return;
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    const hit = e.target?.closest?.('button, .ow-btn, .pub-cta, .mus-domain-tab, .ow-dock-item, .mk-tool-btn, .btn');
    if (!hit || hit.disabled) return;
    try {
      navigator.vibrate(8);
    } catch {
      // Ignore browser haptic blocks
    }
  }, { passive: true });
}

function initGlobalViewportDropOverlay() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  // Skip embedded iframe windows and pages that explicitly manage their own full-page Smart Drop
  try {
    if (window.self !== window.top) return;
  } catch {
    return;
  }
  const path = window.location.pathname || '/';
  if (path === '/' || path === '/home.html' || path === '/workstation.html') return;

  let overlay = null;
  let dragDepth = 0;

  function findTargetFileInput() {
    const inputs = Array.from(document.querySelectorAll('input[type="file"]:not([disabled])'));
    if (!inputs.length) return null;
    // Prefer an input inside an active/visible panel
    const visible = inputs.find((inp) => {
      const parent = inp.closest('[hidden], .hidden');
      if (parent) return false;
      const rect = (inp.parentElement || inp).getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    });
    return visible || inputs[0];
  }

  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'owViewportDropOverlay';
    overlay.className = 'ow-viewport-drop';
    overlay.hidden = true;
    overlay.innerHTML =
      `<div class="ow-viewport-drop-card">` +
        `<div class="ow-viewport-drop-ico" aria-hidden="true">` +
          `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>` +
        `</div>` +
        `<h3 class="ow-viewport-drop-title">Drop files anywhere to load</h3>` +
        `<p class="ow-viewport-drop-sub">Processed 100% locally in your browser &mdash; instant, private, zero upload.</p>` +
      `</div>`;
    document.body.appendChild(overlay);
    return overlay;
  }

  function showOverlay() {
    if (!findTargetFileInput()) return;
    const el = ensureOverlay();
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('is-visible'));
  }

  function hideOverlay() {
    dragDepth = 0;
    if (!overlay) return;
    overlay.classList.remove('is-visible');
    setTimeout(() => {
      if (overlay && !overlay.classList.contains('is-visible')) overlay.hidden = true;
    }, 170);
  }

  function hasFilePayload(e) {
    const dt = e.dataTransfer;
    if (!dt || !dt.types) return false;
    return Array.from(dt.types).includes('Files');
  }

  window.addEventListener('dragenter', (e) => {
    if (!hasFilePayload(e)) return;
    if (!findTargetFileInput()) return;
    dragDepth += 1;
    showOverlay();
  });

  window.addEventListener('dragover', (e) => {
    if (!hasFilePayload(e)) return;
    if (!findTargetFileInput()) return;
    e.preventDefault();
  });

  window.addEventListener('dragleave', (e) => {
    if (!hasFilePayload(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0 || e.relatedTarget === null) hideOverlay();
  });

  window.addEventListener('drop', (e) => {
    if (!hasFilePayload(e)) {
      hideOverlay();
      return;
    }
    const alreadyHandledByDropzone = Boolean(e.target?.closest?.('.dropzone, .pdf-hero-dropzone, [data-dropzone], #mkDropZone, #imgDropZone'));
    hideOverlay();
    if (alreadyHandledByDropzone) return;
    const targetInput = findTargetFileInput();
    const files = e.dataTransfer?.files;
    if (!targetInput || !files || !files.length) return;
    e.preventDefault();
    try {
      const dt = new DataTransfer();
      const maxFiles = targetInput.multiple ? files.length : 1;
      for (let i = 0; i < maxFiles; i++) dt.items.add(files[i]);
      targetInput.files = dt.files;
      targetInput.dispatchEvent(new Event('change', { bubbles: true }));
      showToast(`Loaded ${maxFiles === 1 ? files[0].name : `${maxFiles} files`} into studio`, 'success');
    } catch {
      // Fallback gracefully if DataTransfer assignment is blocked
    }
  });
}

function initBackToTopButton() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  try {
    if (window.self !== window.top) return;
  } catch {
    return;
  }
  if (document.getElementById('owBackToTop')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'owBackToTop';
  btn.className = 'ow-back-to-top';
  btn.setAttribute('aria-label', 'Back to top');
  btn.setAttribute('title', 'Back to top');
  btn.hidden = true;
  btn.innerHTML =
    `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>`;
  document.body.appendChild(btn);

  let ticking = false;
  const sync = () => {
    ticking = false;
    btn.hidden = window.scrollY <= 520;
  };
  sync();
  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(sync);
    }
  }, { passive: true });

  btn.addEventListener('click', () => {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  });
}

export function initOpsWorkspaceUi() {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(e.target?.isContentEditable);

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (paletteEl && !paletteEl.hidden) {
        closeCommandPalette();
      } else {
        closeWorkspaceDrawer();
        closeShortcutsModal();
        openCommandPalette();
      }
    } else if (e.altKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      if (drawerBackdrop && !drawerBackdrop.hidden) {
        closeWorkspaceDrawer();
      } else {
        closeCommandPalette();
        closeShortcutsModal();
        openWorkspaceDrawer();
      }
    } else if ((e.altKey && e.key === '/') || (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?')) {
      e.preventDefault();
      if (shortcutsBackdrop && !shortcutsBackdrop.hidden) {
        closeShortcutsModal();
      } else {
        openShortcutsModal();
      }
    } else if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      const themeBtn = document.querySelector('.pub-theme-btn, [data-theme-toggle]');
      if (themeBtn) themeBtn.click();
    } else if (e.altKey && e.key === 'ArrowLeft' && (featureStack.size > 0 || document.body?.dataset?.pdfState === 'tool')) {
      e.preventDefault();
      goBackSmart();
    } else if (e.key === 'Escape') {
      if (shortcutsBackdrop && !shortcutsBackdrop.hidden) closeShortcutsModal();
      if (drawerBackdrop && !drawerBackdrop.hidden) closeWorkspaceDrawer();
    }
  });

  document.addEventListener('click', (e) => {
    const trigger = e.target?.closest?.('[data-open-cmdk]');
    if (trigger) {
      e.preventDefault();
      openCommandPalette();
    }
    const kbdTrigger = e.target?.closest?.('[data-open-shortcuts]');
    if (kbdTrigger) {
      e.preventDefault();
      openShortcutsModal();
    }
  });

  window.addEventListener('ow:favorites-changed', () => {
    if (paletteEl && !paletteEl.hidden && inputEl) {
      renderPaletteItems(inputEl.value.trim());
    }
  });

  window.__owOpenCommandPalette = openCommandPalette;
  window.__owOpenWorkspaceDrawer = openWorkspaceDrawer;
  window.__owOpenShortcutsModal = openShortcutsModal;
  window.__owTriggerPwaInstall = triggerPwaInstall;
  window.__owToast = showToast;
  window.__owCopy = copyTextWithFeedback;
  window.__owGoBack = goBackSmart;
  window.__owPushFeatureStep = pushFeatureBackStep;
  window.__owStartViewTransition = startSafeViewTransition;

  recordCurrentRouteVisit();
  initLanguageSwitcher();
  initBackHeaderControl();
  initInStudioFeatureTracking();
  initNavigationTransitions();
  initWorkspaceDrawerButton();
  initMobileThumbDock();
  initPwaAndOfflineSupport();
  initBackToTopButton();
  initSpotlightHover();
  initStickyHeaderElevation();
  initScrollReveals();
  initTactileTouchFeedback();
  initGlobalViewportDropOverlay();
  initSmoothTabTransitions();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initOpsWorkspaceUi, { once: true });
  } else {
    initOpsWorkspaceUi();
  }
}
