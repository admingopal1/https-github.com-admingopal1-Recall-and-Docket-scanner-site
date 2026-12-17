/**
 * Ops Workspace — Knowledge Vault, Document Relationship Graph, Project Approval & Audit Log Engine
 * 100% browser-local IndexedDB persistence + optional WebCrypto AES-256-GCM note encryption
 * and SHA-256 tamper-evident audit chaining.
 */

import { sha256HexString } from './platform-engine.js';

const VAULT_DB = 'ops_workspace_knowledge_vault_v1';
const NOTES_STORE = 'notes';
const TASKS_STORE = 'tasks';
const AUDIT_STORE = 'audit_log';

export function getSeedKnowledgeNotes() {
  const now = new Date().toISOString();
  return [
    {
      id: 'note-sop-dispatch',
      title: 'Warehouse Dispatch & Label SOP',
      collection: 'Operations SOP',
      tags: ['dispatch', 'thermal-labels', 'barcode'],
      status: 'Approved',
      body: 'All outgoing marketplace shipments must pass [[Barcode Quality Checklist]] before handoff.\n\n1. Export daily A4 order PDF and crop to 4x6 in Shipping Studio.\n2. Run duplicate check against [[Recall Segregation Policy]].\n3. Archive daily batch report in File Lab Time Machine.',
      encrypted: false,
      cipherEnvelope: null,
      updatedAt: now,
    },
    {
      id: 'note-barcode-qc',
      title: 'Barcode Quality Checklist',
      collection: 'Quality Assurance',
      tags: ['barcode', 'qa', 'print'],
      status: 'Approved',
      body: 'Verify every printed Code128 and QR label maintains crisp vector bars at 300 DPI.\n\nLinked SOP: [[Warehouse Dispatch & Label SOP]]\nEscalation Guide: [[Courier SLA Escalation Matrix]]',
      encrypted: false,
      cipherEnvelope: null,
      updatedAt: now,
    },
    {
      id: 'note-recall-policy',
      title: 'Recall Segregation Policy',
      collection: 'Compliance',
      tags: ['recall', 'compliance', 'audit'],
      status: 'In Review',
      body: 'Quarantine flagged dockets immediately inside Operations Hub Recall Scanner.\n\nReference: [[Warehouse Dispatch & Label SOP]]\nAudit retention: export CSV & PDF reports weekly.',
      encrypted: false,
      cipherEnvelope: null,
      updatedAt: now,
    },
    {
      id: 'note-sla-matrix',
      title: 'Courier SLA Escalation Matrix',
      collection: 'Operations SOP',
      tags: ['dispatch', 'sla', 'courier'],
      status: 'Draft',
      body: 'Cutoff times: Delhivery 16:30 IST, BlueDart 17:00 IST, Ekart 17:30 IST.\n\nReview against [[Barcode Quality Checklist]] and Digital Twin throughput scenarios.',
      encrypted: false,
      cipherEnvelope: null,
      updatedAt: now,
    },
  ];
}

export function getSeedProjectTasks() {
  const now = new Date().toISOString();
  return [
    {
      id: 'task-1',
      title: 'Approve Q2 Thermal Label Template (4x6)',
      assigneeRole: 'Reviewer',
      status: 'Pending Review',
      priority: 'High',
      linkedNoteId: 'note-sop-dispatch',
      comments: [{ author: 'Operations Lead', text: 'Crop marks verified on 300 DPI A4 sheet.', at: now }],
      updatedAt: now,
    },
    {
      id: 'task-2',
      title: 'Audit Duplicate SKU Entries in Orders CSV',
      assigneeRole: 'Operator',
      status: 'In Progress',
      priority: 'Medium',
      linkedNoteId: 'note-recall-policy',
      comments: [],
      updatedAt: now,
    },
    {
      id: 'task-3',
      title: 'Publish Courier Cutoff Schedule v2',
      assigneeRole: 'Admin',
      status: 'Backlog',
      priority: 'Normal',
      linkedNoteId: 'note-sla-matrix',
      comments: [],
      updatedAt: now,
    },
    {
      id: 'task-4',
      title: 'Verify Offline PWA Cache For Dispatch Tablets',
      assigneeRole: 'Admin',
      status: 'Approved',
      priority: 'High',
      linkedNoteId: 'note-barcode-qc',
      comments: [{ author: 'Admin', text: 'Offline check passed across 15 studios.', at: now }],
      updatedAt: now,
    },
  ];
}

/**
 * Extract [[WikiLink]] references and compute nodes + directed/shared-tag edges
 * for the interactive Document Relationship Graph.
 */
export function buildDocumentRelationshipGraph(notes = []) {
  const titleToId = new Map();
  notes.forEach((n) => titleToId.set(String(n.title || '').trim().toLowerCase(), n.id));

  const nodes = notes.map((n, idx) => ({
    id: n.id,
    title: n.title,
    collection: n.collection || 'General',
    status: n.status || 'Draft',
    tags: Array.isArray(n.tags) ? n.tags : [],
    degree: 0,
    index: idx,
  }));

  const edges = [];
  const edgeKeys = new Set();

  for (const n of notes) {
    if (n.encrypted || !n.body) continue;
    const matches = String(n.body).matchAll(/\[\[([^\]]+)\]\]/g);
    for (const m of matches) {
      const targetTitle = m[1].trim().toLowerCase();
      const targetId = titleToId.get(targetTitle);
      if (targetId && targetId !== n.id) {
        const key = `wiki:${n.id}->${targetId}`;
        if (!edgeKeys.has(key)) {
          edgeKeys.add(key);
          edges.push({ source: n.id, target: targetId, kind: 'wikilink', label: 'Links to' });
        }
      }
    }
  }

  // Shared tag edges when not already linked
  for (let i = 0; i < notes.length; i++) {
    for (let j = i + 1; j < notes.length; j++) {
      const a = notes[i];
      const b = notes[j];
      const shared = (a.tags || []).filter((t) => (b.tags || []).includes(t));
      if (shared.length > 0) {
        const key = `tag:${a.id}<->${b.id}`;
        if (!edgeKeys.has(key)) {
          edgeKeys.add(key);
          edges.push({ source: a.id, target: b.id, kind: 'shared-tag', label: `#${shared[0]}` });
        }
      }
    }
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  edges.forEach((e) => {
    if (nodeMap.has(e.source)) nodeMap.get(e.source).degree++;
    if (nodeMap.has(e.target)) nodeMap.get(e.target).degree++;
  });

  return { nodes, edges };
}

/**
 * Cross-document full-text & tag search across notes and tasks.
 */
export function searchKnowledgeWorkspace(notes = [], tasks = [], query = '') {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return { notes, tasks };
  const matchedNotes = notes.filter((n) => {
    const hay = `${n.title} ${n.collection} ${(n.tags || []).join(' ')} ${n.encrypted ? '' : (n.body || '')}`.toLowerCase();
    return hay.includes(q);
  });
  const matchedTasks = tasks.filter((t) => {
    const hay = `${t.title} ${t.status} ${t.assigneeRole} ${(t.comments || []).map((c) => c.text).join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
  return { notes: matchedNotes, tasks: matchedTasks };
}

/**
 * Append a SHA-256 hash-chained audit entry for tamper-evident local activity history.
 */
export async function appendAuditEntry(existingLog = [], { actorRole = 'Operator', action = '', target = '', detail = '' } = {}) {
  const prevHash = existingLog.length ? existingLog[existingLog.length - 1].hash : 'GENESIS';
  const timestamp = new Date().toISOString();
  const payload = JSON.stringify({ prevHash, timestamp, actorRole, action, target, detail });
  const hash = await sha256HexString(payload);
  const entry = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp,
    actorRole,
    action,
    target,
    detail,
    prevHash,
    hash,
  };
  return [...existingLog, entry];
}

export async function verifyAuditChain(auditLog = []) {
  let expectedPrev = 'GENESIS';
  for (let i = 0; i < auditLog.length; i++) {
    const e = auditLog[i];
    if (e.prevHash !== expectedPrev) return { valid: false, brokenIndex: i };
    const payload = JSON.stringify({
      prevHash: e.prevHash,
      timestamp: e.timestamp,
      actorRole: e.actorRole,
      action: e.action,
      target: e.target,
      detail: e.detail,
    });
    const recomputed = await sha256HexString(payload);
    if (recomputed !== e.hash) return { valid: false, brokenIndex: i };
    expectedPrev = e.hash;
  }
  return { valid: true, brokenIndex: -1, entriesVerified: auditLog.length };
}

/**
 * IndexedDB Storage Helpers for Knowledge Vault
 */
function openVaultDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(VAULT_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(NOTES_STORE)) db.createObjectStore(NOTES_STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(TASKS_STORE)) db.createObjectStore(TASKS_STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(AUDIT_STORE)) db.createObjectStore(AUDIT_STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveVaultState({ notes = [], tasks = [], auditLog = [] }) {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([NOTES_STORE, TASKS_STORE, AUDIT_STORE], 'readwrite');
    tx.objectStore(NOTES_STORE).clear();
    notes.forEach((n) => tx.objectStore(NOTES_STORE).put(n));
    tx.objectStore(TASKS_STORE).clear();
    tasks.forEach((t) => tx.objectStore(TASKS_STORE).put(t));
    tx.objectStore(AUDIT_STORE).clear();
    auditLog.forEach((a) => tx.objectStore(AUDIT_STORE).put(a));
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function loadVaultState() {
  const db = await openVaultDb();
  const readStore = (storeName) => new Promise((res, rej) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => res(req.result || []);
    req.onerror = () => rej(req.error);
  });
  try {
    const [notes, tasks, auditLog] = await Promise.all([
      readStore(NOTES_STORE),
      readStore(TASKS_STORE),
      readStore(AUDIT_STORE),
    ]);
    db.close();
    auditLog.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
    return { notes, tasks, auditLog };
  } catch (err) {
    db.close();
    throw err;
  }
}
