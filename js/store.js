// Persistence. IndexedDB first; localStorage if IndexedDB is unavailable; memory only as a last,
// clearly announced resort. Memory state changes only after the write has succeeded.
import { catOf, TYPES } from './categories.js';
import { isISODate, MAX_AMOUNT, uid } from './util.js';

const DB = 'forgotten-treasury', LS = 'forgotten-treasury', VERSION = 1;
const STORES = ['tx', 'goals', 'imports', 'meta'];
export const SCHEMA = 1;
const defaults = () => ({ id: 'settings', opening: 0, hide: false, budgets: {}, lastBackup: 0 });

export const state = { tx: [], goals: [], imports: [], settings: defaults() };
export const info = { mode: 'indexeddb', error: '' };
let db = null;
const chan = 'BroadcastChannel' in globalThis ? new BroadcastChannel(DB) : null;
chan?.unref?.();

const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
function openDB() {
  return new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error('IndexedDB did not respond')), 5000);
    let r;
    try { r = indexedDB.open(DB, VERSION); } catch (e) { clearTimeout(timer); return no(e); }
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
    r.onsuccess = () => { clearTimeout(timer); r.result.onversionchange = () => { r.result.close(); db = null; }; ok(r.result); };
    r.onerror = () => { clearTimeout(timer); no(r.error); };
  });
}
async function readDB() {
  const t = db.transaction(STORES), all = await Promise.all(STORES.map(s => req(t.objectStore(s).getAll())));
  fill({ tx: all[0], goals: all[1], imports: all[2], settings: all[3].find(x => x.id === 'settings') });
}
function fill(d) {
  state.tx = d.tx || []; state.goals = d.goals || []; state.imports = d.imports || [];
  state.settings = { ...defaults(), ...(d.settings || {}) };
}
const readLS = () => { const s = localStorage.getItem(LS); return s ? JSON.parse(s) : null; };

export async function load() {
  let spare = null;
  try { spare = readLS(); } catch { /* blocked or damaged: IndexedDB decides */ }
  try {
    db = await openDB();
    await readDB();
    info.mode = 'indexeddb';
    // Data saved during a session when IndexedDB was unavailable moves in, then the spare copy goes.
    if (spare) { await commit({ put: { tx: spare.tx, goals: spare.goals, imports: spare.imports }, settings: state.tx.length ? {} : spare.settings }); localStorage.removeItem(LS); }
  } catch (e) {
    db = null; info.error = e?.message || String(e);
    try {
      localStorage.setItem(LS + ':probe', '1'); localStorage.removeItem(LS + ':probe');
      info.mode = 'localstorage'; fill(spare || {});
    } catch { info.mode = 'memory'; fill(spare || {}); }
  }
}

/**
 * Apply a change atomically: { put:{tx,goals,imports}, del:{tx,goals,imports}, settings, clear }.
 * Rejects, leaving everything as it was, if it cannot be saved.
 */
export async function commit({ put = {}, del = {}, settings, clear = false }) {
  const next = { settings: settings ? { ...(clear ? defaults() : state.settings), ...settings, id: 'settings' } : clear ? defaults() : state.settings };
  for (const s of ['tx', 'goals', 'imports']) {
    const m = new Map(clear ? [] : state[s].map(x => [x.id, x]));
    for (const id of del[s] || []) m.delete(id);
    for (const x of put[s] || []) m.set(x.id, x);
    next[s] = [...m.values()];
  }
  if (info.mode === 'indexeddb') {
    if (!db) db = await openDB();
    await new Promise((ok, no) => {
      const t = db.transaction(STORES, 'readwrite');
      t.oncomplete = ok; t.onabort = () => no(t.error || new Error('The browser refused to save')); t.onerror = () => {};
      try {
        if (clear) for (const s of STORES) t.objectStore(s).clear();
        for (const s of ['tx', 'goals', 'imports']) { const o = t.objectStore(s); for (const id of del[s] || []) o.delete(id); for (const x of put[s] || []) o.put(x); }
        if (settings || clear) t.objectStore('meta').put(next.settings);
      } catch (e) { try { t.abort(); } catch { /* already finished */ } no(e); }
    });
  } else if (info.mode === 'localstorage') localStorage.setItem(LS, JSON.stringify(next));
  Object.assign(state, next);
  chan?.postMessage('changed');
}
/** Another tab saved something: reload from disk. */
export function onExternalChange(f) {
  if (chan) chan.onmessage = async () => { try { if (info.mode === 'indexeddb') { if (!db) db = await openDB(); await readDB(); } else if (info.mode === 'localstorage') fill(readLS() || {}); f(); } catch { /* next load will read it */ } };
}

/* ---------- validation, shared by the forms and by backup restore ---------- */
const okId = v => typeof v === 'string' && v.length > 0 && v.length <= 80;
const okSum = (v, min = 0) => Number.isSafeInteger(v) && v >= min && v <= MAX_AMOUNT;
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

export function cleanTx(t) {
  if (!t || !TYPES.includes(t.type) || !okSum(t.amount, 1) || !isISODate(t.date)) return null;
  const o = { id: okId(t.id) ? t.id : uid(), type: t.type, amount: t.amount, title: str(t.title, 120).trim() || 'Untitled', category: catOf(t.type, t.category), date: t.date, note: str(t.note, 500), source: ['manual', 'import', 'sample'].includes(t.source) ? t.source : 'manual', createdAt: +t.createdAt || Date.now(), updatedAt: +t.updatedAt || Date.now() };
  if (t.type === 'transfer') { o.dir = ['in', 'out', 'neutral'].includes(t.dir) ? t.dir : 'out'; if (okId(t.goalId) && o.dir !== 'neutral') o.goalId = t.goalId; }
  if (okId(t.importId)) o.importId = t.importId;
  if (typeof t.fp === 'string') { o.fp = t.fp.slice(0, 200); o.srcTitle = str(t.srcTitle, 120); }
  return o;
}
export function cleanGoal(g) {
  if (!g || !str(g.name, 80).trim() || !okSum(g.target, 1)) return null;
  return {
    id: okId(g.id) ? g.id : uid(), name: str(g.name, 80).trim(), target: g.target, base: okSum(g.base) ? g.base : 0, deadline: isISODate(g.deadline) ? g.deadline : '',
    entries: (Array.isArray(g.entries) ? g.entries : []).filter(e => e && Number.isSafeInteger(e.amount) && Math.abs(e.amount) <= MAX_AMOUNT && isISODate(e.date)).map(e => ({ id: okId(e.id) ? e.id : uid(), amount: e.amount, date: e.date })),
    createdAt: +g.createdAt || Date.now(), ...(g.sample ? { sample: true } : {}),
  };
}
const cleanBudgets = b => {
  const out = {};
  for (const [k, v] of Object.entries(b && typeof b === 'object' ? b : {})) if (/^\d{4}-(0[1-9]|1[0-2])$/.test(k) && v)
    out[k] = { total: okSum(v.total) ? v.total : 0, cats: Object.fromEntries(Object.entries(v.cats || {}).filter(([c, l]) => catOf('expense', c) === c && okSum(l, 1))) };
  return out;
};

/* ---------- backup ---------- */
export function makeBackup() {
  const real = state.tx.filter(t => t.source !== 'sample');
  return JSON.stringify({ app: 'The Forgotten Treasury', schema: SCHEMA, exportedAt: new Date().toISOString(), tx: real, goals: state.goals.filter(g => !g.sample), imports: state.imports, settings: { opening: state.settings.opening, budgets: state.settings.budgets } }, null, 1);
}
/** Check a backup file and return clean records, or throw with a readable reason. */
export function readBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('This is not a valid JSON file.'); }
  if (!d || !Array.isArray(d.tx) || !Array.isArray(d.goals) || !d.schema) throw new Error('This file is not a Forgotten Treasury backup.');
  if (d.schema > SCHEMA) throw new Error('This backup was made by a newer version of the app. Update the app first.');
  const tx = d.tx.map(cleanTx).filter(Boolean), goals = d.goals.map(cleanGoal).filter(Boolean);
  const imports = (Array.isArray(d.imports) ? d.imports : []).filter(i => i && okId(i.id)).map(i => ({ id: i.id, name: str(i.name, 120) || 'Import', at: +i.at || 0, count: +i.count || 0 }));
  return { tx, goals, imports, dropped: d.tx.length - tx.length + d.goals.length - goals.length, exportedAt: str(d.exportedAt, 40), settings: { opening: Number.isSafeInteger(d.settings?.opening) ? d.settings.opening : 0, budgets: cleanBudgets(d.settings?.budgets) } };
}
