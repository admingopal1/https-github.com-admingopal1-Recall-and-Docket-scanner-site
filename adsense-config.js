/**
 * Centralized Google AdSense Configuration & Policy-Safe Loader
 *
 * IMPORTANT POLICY CONTROLS:
 * 1. Keep `enabled: false` and `publisherId: ""` until Google AdSense has
 *    officially approved your domain and issued a real `ca-pub-...` ID.
 * 2. Never use fake, test, or placeholder publisher IDs in production.
 * 3. Ads are strictly restricted to rich informational public pages listed in
 *    `allowedPaths` and are NEVER permitted on authentication, operational,
 *    or interactive utility-only workspaces (`blockedPaths`).
 * 4. No artificial ad refresh, no popups, no click incentives, and reserved
 *    dimensions to prevent Cumulative Layout Shift (CLS).
 */

export const ADSENSE_CONFIG = Object.freeze({
  // Toggle to `true` ONLY after Google AdSense approval AND setting a real publisherId.
  enabled: false,

  // Real Google AdSense publisher ID format: "ca-pub-1234567890123456"
  publisherId: "",

  // Optional: map semantic slot names to real Google AdSense numeric slot IDs after approval.
  slots: Object.freeze({
    homeMidContent: "",
    toolsDirectoryBottom: "",
    faqMidContent: "",
    guideArticleMid: "",
    guideArticleFooter: "",
  }),

  // Strictly allowlisted public informational pages eligible for editorial ad placements.
  allowedPaths: Object.freeze([
    "/",
    "/home.html",
    "/tools.html",
    "/faq.html",
    "/guides/docket-scanning.html",
    "/guides/recall-segregation.html",
    "/guides/qr-barcode-guide.html",
    "/guides/pdf-tools-guide.html",
    "/guides/file-converter-guide.html",
    "/guides/warehouse-barcode-errors.html",
  ]),

  // Hard deny list: operational, authentication, private data, and pure tool workspaces.
  blockedPaths: Object.freeze([
    "/index.html",
    "/login.html",
    "/recall.html",
    "/reports.html",
    "/qr-tools.html",
    "/pdf-tools.html",
    "/file-converter.html",
  ]),
});

const PUBLISHER_ID_RE = /^ca-pub-\d{16}$/;
const SLOT_ID_RE = /^\d{6,20}$/;

export function normalizePathname(pathname = "/") {
  let p = String(pathname || "/").split("?")[0].split("#")[0].trim();
  if (!p.startsWith("/")) p = "/" + p;
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return p.toLowerCase();
}

export function isValidPublisherId(id) {
  return PUBLISHER_ID_RE.test(String(id || "").trim());
}

export function isPathEligibleForAds(pathname) {
  const norm = normalizePathname(pathname);
  if (ADSENSE_CONFIG.blockedPaths.includes(norm)) return false;
  if (ADSENSE_CONFIG.allowedPaths.includes(norm)) return true;
  // Support extensionless routes matching allowed .html paths (e.g. /faq -> /faq.html)
  if (!norm.endsWith(".html") && ADSENSE_CONFIG.allowedPaths.includes(norm + ".html")) return true;
  return false;
}

export function isAdSenseActive(pathname) {
  return Boolean(
    ADSENSE_CONFIG.enabled === true &&
      isValidPublisherId(ADSENSE_CONFIG.publisherId) &&
      isPathEligibleForAds(pathname)
  );
}

function isLocalPreviewRequested() {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  const isLocal = host === "localhost" || host === "127.0.0.1";
  if (!isLocal) return false;
  try {
    return new URLSearchParams(window.location.search).get("adsPreview") === "1";
  } catch {
    return false;
  }
}

let scriptInjected = false;

function ensureAdSenseScript(publisherId) {
  if (scriptInjected || typeof document === "undefined") return;
  if (!isValidPublisherId(publisherId)) return;
  const existing = document.querySelector('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]');
  if (existing) {
    scriptInjected = true;
    return;
  }
  const s = document.createElement("script");
  s.async = true;
  s.crossOrigin = "anonymous";
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(publisherId)}`;
  document.head.appendChild(s);
  scriptInjected = true;
}

/**
 * Mounts AdSense containers ONLY on eligible public informational pages when
 * `ADSENSE_CONFIG.enabled === true` and a valid real `publisherId` is configured.
 * Otherwise keeps slots completely hidden in production (zero visual clutter, zero CLS).
 */
export function initPublicAdSlots() {
  if (typeof document === "undefined" || typeof window === "undefined") return { active: false, rendered: 0 };
  const containers = [...document.querySelectorAll("[data-ad-slot]")];
  if (!containers.length) return { active: false, rendered: 0 };

  const pathname = window.location.pathname;
  const eligible = isPathEligibleForAds(pathname);

  if (!eligible) {
    for (const el of containers) {
      el.hidden = true;
      el.innerHTML = "";
    }
    return { active: false, rendered: 0, reason: "ineligible_path" };
  }

  // Live approved AdSense mode
  if (isAdSenseActive(pathname)) {
    ensureAdSenseScript(ADSENSE_CONFIG.publisherId);
    let rendered = 0;
    for (const el of containers) {
      const slotKey = el.getAttribute("data-ad-slot") || "";
      const slotId = ADSENSE_CONFIG.slots[slotKey] || "";
      if (!SLOT_ID_RE.test(slotId)) {
        el.hidden = true;
        continue;
      }
      el.hidden = false;
      el.classList.add("ad-slot-active");
      el.innerHTML = "";

      const label = document.createElement("div");
      label.className = "ad-slot-label";
      label.textContent = "Advertisement";

      const ins = document.createElement("ins");
      ins.className = "adsbygoogle";
      ins.style.display = "block";
      ins.setAttribute("data-ad-client", ADSENSE_CONFIG.publisherId);
      ins.setAttribute("data-ad-slot", slotId);
      ins.setAttribute("data-ad-format", "auto");
      ins.setAttribute("data-full-width-responsive", "true");

      el.appendChild(label);
      el.appendChild(ins);

      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
        rendered++;
      } catch {
        // AdSense script not yet ready or blocked by browser extension
      }
    }
    return { active: true, rendered };
  }

  // Local development visual layout check only (?adsPreview=1 on localhost)
  if (isLocalPreviewRequested()) {
    for (const el of containers) {
      const slotKey = el.getAttribute("data-ad-slot") || "editorial";
      el.hidden = false;
      el.classList.add("ad-slot-dev-preview");
      el.innerHTML = "";
      const box = document.createElement("div");
      box.className = "ad-slot-preview-inner";
      box.textContent = `Reserved editorial ad slot (${slotKey}) — disabled until Google AdSense approval`;
      el.appendChild(box);
    }
    return { active: false, preview: true, rendered: containers.length };
  }

  // Default production state before approval: collapsed cleanly with zero layout shift
  for (const el of containers) {
    el.hidden = true;
    el.innerHTML = "";
  }
  return { active: false, rendered: 0, reason: "disabled_pending_approval" };
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPublicAdSlots, { once: true });
  } else {
    initPublicAdSlots();
  }
}
