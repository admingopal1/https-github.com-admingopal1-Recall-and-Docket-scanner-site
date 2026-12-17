/**
 * DocketScanner Unified Theme & Accessibility Controller
 * - Zero external dependencies, zero FOUC, safe light/dark persistence via localStorage.
 * - Supports keyboard shortcut Alt+Shift+D and broadcasts theme changes cleanly.
 * - Automatically mounts an accessible toggle button inside any element carrying
 *   `[data-theme-toggle-host]` or binds existing `[data-theme-toggle]` buttons.
 */

const THEME_KEY = "phoenix_theme";
const LEGACY_THEME_KEY = "theme";

export function getSavedTheme() {
  try {
    const v = localStorage.getItem(THEME_KEY) || localStorage.getItem(LEGACY_THEME_KEY);
    if (v === "dark" || v === "light") return v;
  } catch {}
  return "light";
}

export function applyTheme(theme, { persist = true } = {}) {
  const next = theme === "dark" ? "dark" : "light";
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", next);
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.style.colorScheme = next;
  }
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, next);
      localStorage.setItem(LEGACY_THEME_KEY, next);
    } catch {}
  }
  if (typeof document !== "undefined") {
    updateAllToggleButtons(next);
    // Sync embedded same-origin iframes if present
    document.querySelectorAll("iframe").forEach((fr) => {
      try {
        if (fr.contentDocument && fr.contentDocument.documentElement) {
          fr.contentDocument.documentElement.setAttribute("data-theme", next);
          fr.contentDocument.documentElement.classList.toggle("dark", next === "dark");
          fr.contentDocument.documentElement.style.colorScheme = next;
        }
      } catch {}
    });
  }
  return next;
}

export function toggleTheme() {
  const current =
    typeof document !== "undefined"
      ? document.documentElement.getAttribute("data-theme") || getSavedTheme()
      : "light";
  if (typeof document !== "undefined" && typeof window !== "undefined") {
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduceMotion) {
      document.documentElement.classList.add("ow-theme-transition");
      window.clearTimeout(window.__owThemeTimer);
      window.__owThemeTimer = window.setTimeout(() => {
        document.documentElement.classList.remove("ow-theme-transition");
      }, 280);
    }
  }
  return applyTheme(current === "dark" ? "light" : "dark", { persist: true });
}

const SUN_SVG =
  '<svg class="ico ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
const MOON_SVG =
  '<svg class="ico ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';

function updateAllToggleButtons(theme) {
  const isDark = theme === "dark";
  document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(isDark));
    btn.setAttribute(
      "aria-label",
      isDark ? "Switch to light mode (Alt+Shift+D)" : "Switch to dark mode (Alt+Shift+D)"
    );
    btn.setAttribute("title", isDark ? "Light mode (Alt+Shift+D)" : "Dark mode (Alt+Shift+D)");
    btn.innerHTML = isDark ? SUN_SVG : MOON_SVG;
  });
}

function createToggleButton(extraClass = "") {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.setAttribute("data-theme-toggle", "1");
  btn.className = `theme-toggle-btn ${extraClass}`.trim();
  btn.addEventListener("click", () => toggleTheme());
  return btn;
}

export function initThemeUI() {
  if (typeof document === "undefined") return;
  const active = applyTheme(getSavedTheme(), { persist: false });

  // Bind any declarative toggle buttons already in HTML
  document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
    if (btn.dataset.themeBound === "1") return;
    btn.dataset.themeBound = "1";
    btn.addEventListener("click", () => toggleTheme());
  });

  // Auto-inject compact theme toggle in known topbars if no toggle exists yet
  if (!document.querySelector("[data-theme-toggle]")) {
    const pubAction = document.querySelector(".pub-header-inner > div:last-child");
    const suiteAction = document.querySelector(".suite-topbar-action");
    const appTopbar = document.querySelector(".topbar-actions");
    const recallToolbar = document.querySelector(".recall-head .toolbar");
    const reportActions = document.querySelector(".report-actions");

    if (pubAction) {
      pubAction.insertBefore(createToggleButton("pub-theme-btn"), pubAction.firstChild);
    } else if (suiteAction) {
      suiteAction.insertBefore(createToggleButton("btn btn-sm btn-icon"), suiteAction.firstChild);
    } else if (appTopbar) {
      appTopbar.insertBefore(createToggleButton("btn btn-sm btn-icon"), appTopbar.firstChild);
    } else if (recallToolbar) {
      recallToolbar.appendChild(createToggleButton("btn btn-sm btn-icon"));
    } else if (reportActions) {
      reportActions.appendChild(createToggleButton("btn btn-sm btn-icon"));
    }
  }

  updateAllToggleButtons(active);

  // Sync across tabs/iframes via storage event
  if (!window.__phoenixThemeListening) {
    window.__phoenixThemeListening = true;
    window.addEventListener("storage", (e) => {
      if (e.key === THEME_KEY && (e.newValue === "dark" || e.newValue === "light")) {
        applyTheme(e.newValue, { persist: false });
      }
    });
    window.addEventListener("keydown", (e) => {
      if (e.altKey && e.shiftKey && (e.key === "D" || e.key === "d")) {
        e.preventDefault();
        toggleTheme();
      }
    });
  }
}

if (typeof document !== "undefined") {
  // Apply immediately to minimize any flash before DOMContentLoaded
  applyTheme(getSavedTheme(), { persist: false });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initThemeUI, { once: true });
  } else {
    initThemeUI();
  }
}
