/**
 * Ops Workspace — Lightweight English / Hindi (हिन्दी) Language Engine
 * Persists user preference in localStorage ('ops_ws_lang_v1') with zero layout shift.
 */

export const LANG_STORAGE_KEY = 'ops_ws_lang_v1';

export const DICTIONARY = {
  en: {
    nav_home: 'Home',
    nav_back: 'Back',
    nav_all_tools: 'All Tools',
    nav_ops_hub: 'Operations Hub',
    nav_guides: 'Guides',
    nav_sign_in: 'Sign In',
    hero_title: 'Find the Right Tool. Get Work Done.',
    hero_sub: 'Free online tools for PDFs, photos, GST invoices, QR codes, barcodes, calculators, and everyday productivity.',
    hero_search_placeholder: 'What do you want to do? Search tools...',
    hero_drop_cta: 'Drop any file here or browse to auto-match tools',
    sec_popular_title: 'Popular Tools',
    sec_popular_sub: 'Open any tool directly in your browser—no account required.',
    sec_flagship_title: 'Flagship Power Studios',
    sec_flagship_sub: 'Full multi-tool workspaces built for e-commerce, documents, spreadsheets, and media.',
    sec_categories_title: 'Browse by Category',
    sec_categories_sub: 'Every category lists only active, working tools available right now.',
    sec_open_dir: 'Open full directory →',
    trust_local_title: 'Processed Locally in Your Browser',
    trust_local_desc: 'PDFs, photos, GST invoices, barcodes, JSON, and files stay on your device—never uploaded to external servers.',
    trust_fast_title: 'Instant Access, Zero Clutter',
    trust_fast_desc: 'Launch any free utility directly or press Ctrl+K / ⌘K to jump across all tools in milliseconds.',
    trust_ops_title: 'Need Operations Hub?',
    dir_title: 'All Free Tools',
    dir_sub: 'Browser-local PDF, photo, GST invoice, QR, barcode, calculator, and file conversion utilities—ready to launch immediately.',
    dir_search_placeholder: 'Search tools by name, task, or format...',
    metric_tools: 'Active Free Tools',
    metric_studios: 'Dedicated Tool Studios',
    metric_client: 'Client-Side Processing',
    metric_uploads: 'Uploads or Accounts Needed',
    pwa_install: 'Install App',
    pwa_offline: 'Offline Mode — Cached tools work without internet.',
  },
  hi: {
    nav_home: 'होम',
    nav_back: 'वापस',
    nav_all_tools: 'सभी टूल्स',
    nav_ops_hub: 'ऑपरेशंस हब',
    nav_guides: 'गाइड्स',
    nav_sign_in: 'साइन इन',
    hero_title: 'सही टूल चुनें। काम तुरंत पूरा करें।',
    hero_sub: 'PDF, फोटो, पासपोर्ट साइज़, GST इनवॉइस, QR कोड, बारकोड, कैलकुलेटर और फ़ाइल कन्वर्ज़न के लिए मुफ़्त ब्राउज़र टूल्स।',
    hero_search_placeholder: 'आप क्या करना चाहते हैं? टूल खोजें...',
    hero_drop_cta: 'कोई भी फ़ाइल यहाँ ड्रॉप करें या चुनें — सही टूल अपने आप मिलेगा',
    sec_popular_title: 'लोकप्रिय टूल्स',
    sec_popular_sub: 'बिना अकाउंट या अपलोड के सीधे अपने ब्राउज़र में कोई भी टूल खोलें।',
    sec_flagship_title: 'फ़्लैगशिप पावर स्टूडियो',
    sec_flagship_sub: 'ई-कॉमर्स, PDF, स्प्रेडशीट, चार्ट और मीडिया के लिए संपूर्ण ब्राउज़र वर्कस्पेस।',
    sec_categories_title: 'कैटेगरी के अनुसार देखें',
    sec_categories_sub: 'हर कैटेगरी में केवल तुरंत काम करने वाले एक्टिव टूल्स शामिल हैं।',
    sec_open_dir: 'पूरी डायरेक्टरी देखें →',
    trust_local_title: '100% आपके ब्राउज़र में सुरक्षित प्रोसेसिंग',
    trust_local_desc: 'PDF, फोटो, GST बिल, बारकोड और फ़ाइलें आपके डिवाइस पर ही रहती हैं—कभी बाहरी सर्वर पर अपलोड नहीं होतीं।',
    trust_fast_title: 'तुरंत एक्सेस, कोई झंझट नहीं',
    trust_fast_desc: 'सीधे कोई भी मुफ़्त टूल खोलें या Ctrl+K / ⌘K दबाकर सभी टूल्स में तुरंत जाएँ।',
    trust_ops_title: 'क्या ऑपरेशंस हब चाहिए?',
    dir_title: 'सभी मुफ़्त टूल्स',
    dir_sub: 'PDF, पासपोर्ट फोटो, GST बिल, QR, बारकोड, कैलकुलेटर और फ़ाइल कन्वर्टर — बिना लॉगिन के तैयार।',
    dir_search_placeholder: 'नाम, काम या फ़ॉर्मेट से टूल खोजें...',
    metric_tools: 'एक्टिव मुफ़्त टूल्स',
    metric_studios: 'डेडिकेटेड टूल स्टूडियो',
    metric_client: 'डिवाइस पर सुरक्षित प्रोसेसिंग',
    metric_uploads: 'फ़ाइल अपलोड या लॉगिन ज़रूरी नहीं',
    pwa_install: 'ऐप इंस्टॉल करें',
    pwa_offline: 'ऑफ़लाइन मोड — कैश्ड टूल्स बिना इंटरनेट के चल रहे हैं।',
  },
};

export function getSavedLanguage(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return 'en';
  try {
    const val = storage.getItem(LANG_STORAGE_KEY);
    return val === 'hi' ? 'hi' : 'en';
  } catch {
    return 'en';
  }
}

export function setLanguage(lang, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  const safe = lang === 'hi' ? 'hi' : 'en';
  if (storage) {
    try { storage.setItem(LANG_STORAGE_KEY, safe); } catch { /* noop */ }
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = safe;
    applyPageTranslations(safe);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ow:lang-changed', { detail: { lang: safe } }));
  }
  return safe;
}

export function t(key, lang = getSavedLanguage()) {
  const dict = DICTIONARY[lang] || DICTIONARY.en;
  return dict[key] || DICTIONARY.en[key] || key;
}

export function applyPageTranslations(lang = getSavedLanguage()) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const val = t(key, lang);
    if (val && val !== key) el.textContent = val;
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    const val = t(key, lang);
    if (val && val !== key) el.setAttribute('placeholder', val);
  });
  document.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
    btn.textContent = lang === 'hi' ? 'EN' : 'हिं';
    btn.setAttribute('aria-label', lang === 'hi' ? 'Switch language to English' : 'भाषा हिन्दी में बदलें');
    btn.setAttribute('title', lang === 'hi' ? 'Switch to English' : 'हिन्दी में देखें');
  });
}
