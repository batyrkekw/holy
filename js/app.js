// Start-up, navigation and actions.
import * as V from './views.js';
import * as S from './sheets.js';
import { icon } from './art.js';
import { connectionStatus } from './bank.js';
import { toCSV } from './import.js';
import { makeSample } from './sample.js';
import { commit, load, makeBackup, onExternalChange, state } from './store.js';
import { addDays, addMonths, daysInMonth, monthOf, plural, setHidden, todayISO, isHidden } from './util.js';

const $ = id => document.getElementById(id), { ui } = V;
const HASH = { settings: 'options' }; // claude.ai keeps #settings for itself
const hashOf = t => HASH[t] || t;

/* ---------- drawing ---------- */
function refresh() {
  setHidden(state.settings.hide);
  document.body.classList.toggle('hush', state.settings.hide);
  const h = $('hide'); h.innerHTML = icon(isHidden() ? 'shut' : 'eye'); h.setAttribute('aria-pressed', isHidden()); h.setAttribute('aria-label', isHidden() ? 'Show balance' : 'Hide balance'); h.title = h.getAttribute('aria-label');
  $('view').innerHTML = V.draw(); V.mount();
  $('nav').innerHTML = V.TABS.map(([k, l]) => `<a href="#${hashOf(k)}"${ui.tab === k ? ' aria-current="page"' : ''}>${icon(k)}<span>${l}</span></a>`).join('');
  $('fab').hidden = !state.tx.length || !['treasury', 'history'].includes(ui.tab);
  connectionStatus(state).then(s => { if (s !== ui.bank) { ui.bank = s; refresh(); } });
}
function go(tab) { ui.tab = tab; refresh(); scrollTo(0, 0); }
function route() { const t = V.TABS.find(([k]) => hashOf(k) === location.hash.slice(1))?.[0] || 'treasury'; if (t !== ui.tab) { go(t); $('view').focus({ preventScroll: true }); } }
const show = tab => { if (location.hash.slice(1) === hashOf(tab)) go(tab); else location.hash = hashOf(tab); };

let toastTimer;
function toast(msg, { act, id, label, bad } = {}) {
  document.querySelector('.toast')?.remove(); clearTimeout(toastTimer);
  const t = document.createElement('div'); t.className = `toast${bad ? ' bad' : ''}`; t.setAttribute('role', bad ? 'alert' : 'status');
  const s = document.createElement('span'); s.textContent = msg; t.append(s);
  if (act) { const b = document.createElement('button'); b.type = 'button'; b.className = 'link'; b.textContent = label; b.dataset.act = act; if (id) b.dataset.id = id; t.append(b); }
  ($('sheet').open ? $('sheet') : document.body).append(t);
  toastTimer = setTimeout(() => t.remove(), act ? 9000 : 4000);
}

/* ---------- saving files: Claude's own download, the iPhone share sheet, or a plain link ---------- */
let claudeSave = null;
/** true: saved or handed over. false: the person cancelled. null: impossible here. */
async function saveFile(filename, text, type) {
  if (V.inClaude()) {
    if (!claudeSave) return null;
    try { await claudeSave.save({ filename, data: new Blob([text], { type }) }); return true; } catch (e) { return /declin|cancel|denied|abort/i.test(`${e?.code} ${e?.name} ${e?.message}`) ? false : null; }
  }
  const file = new File([text], filename, { type });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = filename; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 6e4); return true;
}
async function exportFile(name, text, type, what) {
  const r = await saveFile(name, text, type);
  if (r === null) S.open('copy', { text, what }); else if (r) { if (what === 'backup') await backedUp(); toast(what === 'backup' ? 'Backup handed over' : 'CSV handed over'); }
}
const backedUp = async () => { if (await S.save({ settings: { lastBackup: Date.now() } })) refresh(); };

/* ---------- actions ---------- */
let lastDeleted = null;
const find = id => state.tx.find(t => t.id === id);
const acts = {
  async hide() { const hide = !state.settings.hide; try { await commit({ settings: { hide } }); } catch { state.settings.hide = hide; } refresh(); },
  add: () => S.open('tx'), edit: d => S.open('tx', { id: d.id }), closeSheet: S.close, import: () => S.open('import'), opening: () => S.open('opening'), budget: () => S.open('budget'), restore: () => S.open('restore'),
  days(d) { ui.days = +d.n; refresh(); },
  toBudgets() { ui.an.seg = 'budgets'; ui.an.month = monthOf(todayISO()); show('analytics'); },
  toBank() { show('settings'); },
  async removeTx(d) {
    const t = find(d.id); if (!t || !await S.ask({ title: 'Delete this operation?', text: `“${t.title}” will be removed from every total.`, ok: 'Delete', danger: true })) return;
    if (!await S.save({ del: { tx: [t.id] } })) return;
    lastDeleted = t; S.close(); refresh(); toast('Operation deleted', { act: 'undelete', label: 'Undo' });
  },
  async undelete() { document.querySelector('.toast')?.remove(); if (lastDeleted && await S.save({ put: { tx: [lastDeleted] } })) { lastDeleted = null; refresh(); toast('Operation restored'); } },
  // history
  htype(d) { ui.hist.type = d.v; ui.hist.limit = 60; if (d.v && !['income', 'expense'].includes(d.v)) ui.hist.cat = ''; keepOpen(refresh); },
  more() { ui.hist.limit += 60; $('hist').innerHTML = V.historyList(); },
  resetFilters() { Object.assign(ui.hist, { q: '', type: '', cat: '', from: '', to: '', sort: 'new', limit: 60 }); keepOpen(refresh); },
  range(d) {
    const t = todayISO(), m = monthOf(t), p = addMonths(m, -1);
    [ui.hist.from, ui.hist.to] = d.v === 'month' ? [`${m}-01`, `${m}-${daysInMonth(m)}`] : d.v === 'prev' ? [`${p}-01`, `${p}-${daysInMonth(p)}`] : [addDays(t, -89), t]; ui.hist.limit = 60; keepOpen(refresh);
  },
  // analytics
  aseg(d) { ui.an.seg = d.v; refresh(); }, gran(d) { ui.an.gran = d.v; refresh(); }, month(d) { const m = addMonths(ui.an.month, +d.n); if (m <= monthOf(todayISO())) { ui.an.month = m; refresh(); } },
  // goals
  goal: d => S.open('goal', { id: d.id }), goalNew: d => S.open('goalEdit', { name: d.name || '' }), goalEdit: d => S.open('goalEdit', { id: d.id }),
  async goalDelete(d) {
    const g = state.goals.find(x => x.id === d.id), n = state.tx.filter(t => t.goalId === d.id);
    if (!g || !await S.ask({ title: `Delete “${g.name}”?`, text: n.length ? `The chest and its history go. ${plural(n.length, 'transfer')} into it stay in your operations.` : 'The chest and its history will be removed.', ok: 'Delete', danger: true })) return;
    if (await S.save({ del: { goals: [g.id] }, put: { tx: n.map(({ goalId, ...t }) => t) } })) { S.close(); refresh(); toast('Goal deleted'); }
  },
  async dropEntry(d) { const g = state.goals.find(x => x.id === d.goal); if (await S.save({ put: { goals: [{ ...g, entries: g.entries.filter(e => e.id !== d.id) }] } })) { refresh(); S.open('goal', { id: g.id }); } },
  // import
  ...S.importActs, readPaste: S.readPaste,
  async undoImport(d) {
    document.querySelector('.toast')?.remove();
    const i = state.imports.find(x => x.id === d.id), l = state.tx.filter(t => t.importId === d.id);
    if (!i || !await S.ask({ title: 'Undo this import?', text: `${plural(l.length, 'operation')} from “${i.name}” will be removed, including any you edited since.`, ok: 'Undo import', danger: true })) return;
    if (await S.save({ del: { tx: l.map(t => t.id), imports: [i.id] } })) { refresh(); toast('Import undone'); }
  },
  // backup
  backup: () => exportFile(`treasury-backup-${todayISO()}.json`, makeBackup(), 'application/json', 'backup'),
  csv: () => exportFile(`treasury-operations-${todayISO()}.csv`, toCSV(state.tx.filter(t => t.source !== 'sample')), 'text/csv', 'CSV'),
  async copyText(d) {
    const t = $('k-text');
    try { await navigator.clipboard.writeText(t.value); } catch { t.focus(); t.select(); if (!document.execCommand?.('copy')) { $('k-err').textContent = 'Copying was refused. The text is selected: copy it with the system menu.'; return; } }
    if (d.what === 'backup') await backedUp(); S.close(); toast('Copied');
  },
  readBackupText: () => S.readRestore($('r-text').value), restoreDo: d => S.restoreDo(d.how),
  async sample() { const s = makeSample(); if (await S.save({ put: s })) { refresh(); scrollTo(0, 0); } },
  async clearSample() { if (await S.save({ del: { tx: state.tx.filter(t => t.source === 'sample').map(t => t.id), goals: state.goals.filter(g => g.sample).map(g => g.id) } })) { refresh(); toast('Sample data cleared'); } },
  async erase() {
    if (!await S.ask({ title: 'Erase everything?', text: `${plural(state.tx.length, 'operation')}, ${plural(state.goals.length, 'goal')}, budgets and settings will be erased from this device. Only a backup file can bring them back.`, ok: 'Erase', danger: true })) return;
    if (await S.save({ clear: true })) { show('treasury'); toast('The treasury is empty'); }
  },
};
/** Redraw History without folding the filter panel the person has open. */
function keepOpen(f) { const o = $('h-more')?.open; f(); if ($('h-more')) $('h-more').open = !!o; }

let busy = false;
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b || !acts[b.dataset.act]) return;
  if (b.tagName === 'A') e.preventDefault();
  await acts[b.dataset.act](b.dataset);
});
document.addEventListener('submit', async e => { e.preventDefault(); if (busy) return; busy = true; try { await S.forms[e.target.id.slice(2)]?.(e.submitter); } finally { busy = false; } });
document.addEventListener('input', e => {
  const k = e.target.dataset?.hist; if (!k) return;
  ui.hist[k] = e.target.value; ui.hist.limit = 60;
  if (k === 'cat' && ui.hist.cat) ui.hist.type = '', document.querySelectorAll('[data-act=htype]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === ''));
  $('hist').innerHTML = V.historyList();
});
document.addEventListener('change', e => { if (e.target.id === 'an-cmp') { ui.an.cmp = e.target.value; refresh(); } });
addEventListener('hashchange', route);

/* ---------- start ---------- */
S.init({ refresh, toast });
$('fab').innerHTML = icon('plus');
let day = todayISO();
document.addEventListener('visibilitychange', () => { if (!document.hidden && todayISO() !== day) { day = todayISO(); if (ui.an.month === addMonths(monthOf(day), -1)) ui.an.month = ''; refresh(); } });
onExternalChange(refresh);

async function start(hot) {
  await load();
  route(); refresh();
  if (hot?.sheet) S.restoreDraft(hot.sheet); else S.restoreDraft();
  try {
    ui.persisted = await navigator.storage?.persisted?.() ?? null;
    if (ui.persisted === false && !V.inClaude()) ui.persisted = await navigator.storage.persist();
  } catch { /* not offered here */ }
  if (ui.tab === 'settings') refresh();
}
const hot = globalThis.claude?.hot;
hot?.snapshot?.(() => ({ sheet: S.draft() }));
if (hot?.ready) hot.ready(start); else start(hot?.data);
if (V.inClaude()) globalThis.claude.use?.('downloads').then(d => { claudeSave = d; }, () => {});
else if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => { /* works online without it */ });
