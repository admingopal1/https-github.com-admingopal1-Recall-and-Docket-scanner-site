// Project Phoenix — Document Intelligence & Local Pattern Detection Engine
// 100% browser-local, deterministic, zero external AI APIs.
// Provides:
// - Automatic heading outline extraction from PDF.js text items
// - Pattern detection (Emails, Phones, Dates/DOB, IDs, Account/Card sequences) with page evidence & normalized boxes
// - Cross-document keyword indexing & multi-document search with page references
// - Transparent local lexical/BM25-style Search-and-Extract Q&A assistant (no fake generative AI)
// - Structured JSON & CSV export formatters

import { extractStructuredBlocksFromPdfItems } from './pdf-conversion-engine.js';
import { neutralizeCsvCell } from '../../ops-utils.js';

// Simple Luhn check for distinguishing card-like numeric sequences
export function passesLuhnCheck(digits) {
  const clean = String(digits || '').replace(/\D/g, '');
  if (clean.length < 13 || clean.length > 19) return false;
  let sum = 0;
  let dbl = false;
  for (let i = clean.length - 1; i >= 0; i--) {
    let d = clean.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

// Extract automatic document outline from PDF.js page text items using font-size heuristics
export function extractDocumentOutlineFromHeadings(pagesData = []) {
  const outline = [];
  for (const pg of pagesData) {
    const pageNumber = pg.pageNumber || 1;
    const items = Array.isArray(pg.items) ? pg.items : [];
    if (!items.length) continue;
    const blocks = extractStructuredBlocksFromPdfItems(items);
    for (const blk of blocks) {
      if (blk.type === 'h1' || blk.type === 'h2') {
        const clean = String(blk.text || '').replace(/\s+/g, ' ').trim();
        if (clean.length >= 2 && clean.length <= 140) {
          outline.push({
            level: blk.type === 'h1' ? 1 : 2,
            title: clean,
            pageNumber,
            fontSize: Math.round((blk.fontSize || 14) * 10) / 10,
          });
        }
      }
    }
  }
  return outline;
}

const PATTERN_RULES = [
  {
    category: 'email',
    label: 'Email Address',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    category: 'phone',
    label: 'Phone Number',
    regex: /(?<!\d)(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])\d{3,4}[\s.-]?\d{3,4}(?!\d)/g,
    validate: (m) => {
      const digits = m.replace(/\D/g, '');
      // Avoid confusing plain YYYY-MM-DD dates with phone numbers
      if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(m.trim())) return false;
      if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(m.trim())) return false;
      return digits.length >= 10 && digits.length <= 15;
    },
  },
  {
    category: 'date',
    label: 'Date / DOB Candidate',
    regex: /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-](?:19|20)\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+(?:19|20)\d{2})\b/gi,
  },
  {
    category: 'id_number',
    label: 'ID / Tax Pattern',
    // Covers US SSN (###-##-####), India PAN (AAAAA9999A), India Aadhaar-like (#### #### ####), Passport/Gov ID codes
    regex: /\b(?:\d{3}-\d{2}-\d{4}|[A-Z]{5}\d{4}[A-Z]|\d{4}\s\d{4}\s\d{4}|(?:ID|SSN|TIN|PAN|EIN|DL|PASSPORT)[:#\s-]+[A-Z0-9-]{5,16})\b/g,
  },
  {
    category: 'account',
    label: 'Account / Card Sequence',
    regex: /(?<!\d)(?:\d{4}[\s-]?){3}\d{1,7}(?!\d)|\b(?:ACCT|ACCOUNT|IBAN|ROUTING|IFSC|A\/C)[:#\s-]+[A-Z0-9-]{6,22}\b/gi,
    validate: (m) => {
      const digits = m.replace(/\D/g, '');
      if (digits.length >= 13 && digits.length <= 19) return true;
      return /(?:ACCT|ACCOUNT|IBAN|ROUTING|IFSC|A\/C)/i.test(m);
    },
  },
];

// Find best matching normalized box [x, y, w, h] (top-left origin 0..1) from PDF.js text items for a detected value
function locatePatternBoxOnPage(value, items, pageWidth, pageHeight) {
  if (!Array.isArray(items) || !items.length || !pageWidth || !pageHeight) return null;
  const needle = String(value || '').trim().toLowerCase();
  const shortNeedle = needle.slice(0, Math.min(needle.length, 14));
  let best = null;

  for (const it of items) {
    const s = String(it.str || '');
    if (!s.trim()) continue;
    const low = s.toLowerCase();
    const idx = low.indexOf(needle);
    const partialIdx = idx >= 0 ? idx : (shortNeedle.length >= 4 ? low.indexOf(shortNeedle) : -1);
    if (partialIdx < 0) continue;

    const tx = Array.isArray(it.transform) ? it.transform : [12, 0, 0, 12, 0, 0];
    const fontH = Math.max(8, Math.hypot(tx[2] || 0, tx[3] || 0) || Math.abs(tx[0]) || 12);
    const itemW = Math.max(fontH, Number(it.width) || s.length * fontH * 0.55);
    const ratioStart = s.length > 0 ? partialIdx / s.length : 0;
    const ratioLen = s.length > 0 ? Math.min(1 - ratioStart, Math.max(0.15, value.length / s.length)) : 1;

    const xPt = (tx[4] || 0) + itemW * ratioStart;
    const yPdfBaseline = tx[5] || 0;
    const boxW = Math.max(18, itemW * ratioLen + 6);
    const boxH = Math.max(12, fontH * 1.35);
    const yTopPt = Math.max(0, pageHeight - yPdfBaseline - fontH * 1.05);

    best = {
      x: Math.max(0, Math.min(0.98, (xPt - 3) / pageWidth)),
      y: Math.max(0, Math.min(0.98, yTopPt / pageHeight)),
      w: Math.max(0.02, Math.min(1, boxW / pageWidth)),
      h: Math.max(0.015, Math.min(0.2, boxH / pageHeight)),
    };
    if (idx >= 0) break;
  }
  return best;
}

// Detect sensitive/structured patterns across extracted pages with source page evidence & bounding boxes
export function extractPatternsWithEvidence(pagesData = [], { categories = null } = {}) {
  const allowed = Array.isArray(categories) && categories.length ? new Set(categories) : null;
  const findings = [];
  let seq = 1;

  for (const pg of pagesData) {
    const pageNumber = pg.pageNumber || 1;
    const text = typeof pg.text === 'string'
      ? pg.text
      : (Array.isArray(pg.items) ? pg.items.map((i) => i.str || '').join(' ') : '');
    if (!text.trim()) continue;

    const pageSeen = new Set();
    for (const rule of PATTERN_RULES) {
      if (allowed && !allowed.has(rule.category)) continue;
      const re = new RegExp(rule.regex.source, rule.regex.flags);
      let m;
      while ((m = re.exec(text)) !== null) {
        const val = m[0].trim();
        if (!val) continue;
        if (rule.validate && !rule.validate(val)) continue;
        const dedupeKey = `${rule.category}::${val.toLowerCase()}`;
        if (pageSeen.has(dedupeKey)) continue;
        pageSeen.add(dedupeKey);

        const start = Math.max(0, m.index - 42);
        const end = Math.min(text.length, m.index + val.length + 42);
        const snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();
        const normBox = locatePatternBoxOnPage(val, pg.items, pg.widthPt || 595, pg.heightPt || 842);
        const luhnValid = rule.category === 'account' ? passesLuhnCheck(val) : false;

        findings.push({
          id: `pat_${seq++}`,
          category: rule.category,
          label: luhnValid ? 'Payment Card Sequence (Luhn)' : rule.label,
          value: val,
          pageNumber,
          pageIndex: pageNumber - 1,
          snippet: `${start > 0 ? '…' : ''}${snippet}${end < text.length ? '…' : ''}`,
          normBox,
          luhnValid,
        });
      }
    }
  }
  return findings;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were', 'have', 'has', 'had',
  'not', 'but', 'you', 'your', 'all', 'any', 'can', 'will', 'one', 'our', 'out', 'use', 'into',
  'about', 'what', 'when', 'where', 'which', 'who', 'how', 'why', 'does', 'did', 'been', 'being',
  'page', 'document', 'pdf', 'file', 'show', 'find', 'list', 'give', 'tell', 'there', 'their',
]);

// Build a structured keyword index across one or multiple loaded PDFs
export function buildDocumentIndex(docsData = [], { maxTerms = 40 } = {}) {
  const termMap = new Map();
  let totalWords = 0;

  for (const doc of docsData) {
    const docName = doc.name || 'Document.pdf';
    for (const pg of (doc.pages || [])) {
      const pageNumber = pg.pageNumber || 1;
      const text = String(pg.text || '');
      const words = text.toLowerCase().match(/[a-z0-9][a-z0-9_-]{2,}/g) || [];
      totalWords += words.length;
      for (const w of words) {
        if (STOP_WORDS.has(w) || /^\d+$/.test(w)) continue;
        let entry = termMap.get(w);
        if (!entry) {
          entry = { term: w, count: 0, refs: new Map() };
          termMap.set(w, entry);
        }
        entry.count++;
        const refKey = `${docName}#${pageNumber}`;
        entry.refs.set(refKey, { docName, pageNumber });
      }
    }
  }

  const terms = Array.from(termMap.values())
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term))
    .slice(0, maxTerms)
    .map((e) => ({
      term: e.term,
      count: e.count,
      pages: Array.from(e.refs.values()).slice(0, 10),
    }));

  return { totalWords, uniqueTerms: termMap.size, topTerms: terms };
}

// Search across multiple loaded documents with exact page references and highlighted context snippets
export function searchAcrossDocuments(docsData = [], query = '', { maxResults = 60 } = {}) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const results = [];

  for (const doc of docsData) {
    const docId = doc.id || doc.name || 'doc';
    const docName = doc.name || 'Document.pdf';
    for (const pg of (doc.pages || [])) {
      const text = String(pg.text || '');
      if (!text) continue;
      const low = text.toLowerCase();
      let from = 0;
      let idx;
      while ((idx = low.indexOf(q, from)) !== -1) {
        const start = Math.max(0, idx - 55);
        const end = Math.min(text.length, idx + q.length + 75);
        results.push({
          docId,
          docName,
          pageNumber: pg.pageNumber || 1,
          match: text.slice(idx, idx + q.length),
          snippet: `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '…' : ''}`,
        });
        from = idx + q.length;
        if (results.length >= maxResults) return results;
      }
    }
  }
  return results;
}

// Honest, transparent browser-local Search-and-Extract Q&A Assistant.
// Uses lexical TF-IDF / phrase scoring over extracted PDF sentences — NEVER sends data to external AI APIs.
export function answerLocalDocumentQuestion(docsData = [], question = '', { maxEvidence = 6 } = {}) {
  const rawQ = String(question || '').trim();
  if (!rawQ) {
    return {
      mode: 'local_search_extract',
      disclaimer: 'Local keyword & passage extraction only (no external AI API or LLM is used; documents never leave your browser).',
      queryTerms: [],
      summary: 'Enter a keyword, topic, or question to search across your loaded PDF pages.',
      evidence: [],
    };
  }

  const cleanQ = rawQ.toLowerCase();
  const tokens = (cleanQ.match(/[a-z0-9][a-z0-9_-]{1,}/g) || []).filter((t) => !STOP_WORDS.has(t));
  const queryTerms = Array.from(new Set(tokens.length ? tokens : (cleanQ.match(/[a-z0-9]+/g) || [])));

  // Collect candidate passages (sentences/lines) from every page of every loaded document
  const passages = [];
  const docFreq = new Map();

  for (const doc of docsData) {
    const docId = doc.id || doc.name || 'doc';
    const docName = doc.name || 'Document.pdf';
    for (const pg of (doc.pages || [])) {
      const rawText = String(pg.text || '').trim();
      if (!rawText) continue;
      const chunks = rawText
        .split(/(?<=[.!?])\s+|\r?\n+/)
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter((s) => s.length >= 6);

      for (const chunk of chunks) {
        const low = chunk.toLowerCase();
        passages.push({ docId, docName, pageNumber: pg.pageNumber || 1, text: chunk, low });
        for (const qt of queryTerms) {
          if (low.includes(qt)) docFreq.set(qt, (docFreq.get(qt) || 0) + 1);
        }
      }
    }
  }

  const N = Math.max(1, passages.length);
  const scored = [];
  for (const p of passages) {
    let score = 0;
    const matchedTerms = [];
    if (cleanQ.length >= 4 && p.low.includes(cleanQ)) score += 6;
    for (const qt of queryTerms) {
      if (p.low.includes(qt)) {
        const idf = Math.log(1 + N / (1 + (docFreq.get(qt) || 1)));
        score += 1 + idf;
        matchedTerms.push(qt);
      }
    }
    if (score > 0) {
      scored.push({
        docId: p.docId,
        docName: p.docName,
        pageNumber: p.pageNumber,
        text: p.text.slice(0, 320),
        score: Math.round(score * 100) / 100,
        matchedTerms,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || b.matchedTerms.length - a.matchedTerms.length);
  const evidence = scored.slice(0, maxEvidence);

  const summary = evidence.length
    ? `Found ${scored.length} matching local passage(s) across ${new Set(scored.map((e) => e.docName)).size} document(s) for "${rawQ}". Top evidence is shown below with exact page links.`
    : `No direct text matches found for "${rawQ}" in the loaded PDF text layers. If this PDF is scanned, run OCR first so text becomes searchable.`;

  return {
    mode: 'local_search_extract',
    disclaimer: 'Local deterministic search & passage retrieval (no generative LLM or external server is called; all data stays in your browser).',
    queryTerms,
    totalMatches: scored.length,
    summary,
    evidence,
  };
}

// Export detected patterns / intelligence findings as formula-safe RFC-4180 CSV
export function buildIntelligenceCsv(patterns = []) {
  const esc = (v) => `"${neutralizeCsvCell(v).replace(/"/g, '""')}"`;
  const header = ['ID', 'Category', 'Type', 'Value', 'Page', 'Evidence Snippet'].join(',');
  const rows = patterns.map((p) =>
    [esc(p.id), esc(p.category), esc(p.label), esc(p.value), p.pageNumber, esc(p.snippet)].join(',')
  );
  return [header, ...rows].join('\r\n');
}
