// Bottom sheets: forms for operations, goals and budgets, the import assistant, backup and restore.
import * as C from './calc.js';
import * as Imp from './import.js';
import { icon, chest } from './art.js';
import { DIRS, EXPENSE, INCOME, catOf, guessCategory, norm } from './categories.js';
import { readPDF } from './pdf.js';
import { cleanGoal, cleanTx, commit, readBackup, state } from './store.js';
import { esc, fmtDay, fmtMonth, inputMoney, isISODate, money, monthOf, parseAmount, plural, todayISO, uid } from './util.js';
import { goalLine } from './views.js';

const $ = id => document.getElementById(id);
const sheet = $('sheet'), askBox = $('ask');
let app; // { refresh, toast, saveFile }
export const init = a => { app = a; };

/* ---------- open/close, and drafts that survive the phone closing the app ---------- */
const DRAFT = 'forgotten-treasury:draft';
let cur = null, opener = null;
const values = () => Object.fromEntries([...sheet.querySelectorAll('input[id],select[id],textarea[id]')].filter(e => e.type !== 'file').map(e => [e.id, /radio|checkbox/.test(e.type) ? e.checked : e.value]));
export const draft = () => (cur && KEEP.has(cur.name) ? { name: cur.name, args: cur.args, values: values(), at: Date.now() } : null);
const KEEP = new Set(['tx', 'goalEdit', 'budget', 'opening']);
let timer;
export function keepDraft() { clearTimeout(timer); timer = setTimeout(() => { try { const d = draft(); d ? localStorage.setItem(DRAFT, JSON.stringify(d)) : localStorage.removeItem(DRAFT); } catch { /* a draft is only a convenience */ } }, 150); }
const dropDraft = () => { clearTimeout(timer); try { localStorage.removeItem(DRAFT); } catch { /* same */ } };
export function restoreDraft(d) {
  try { d ||= JSON.parse(localStorage.getItem(DRAFT)); } catch { return; }
  if (!d || !KEEP.has(d.name) || Date.now() - d.at > 6 * 36e5) return dropDraft();
  if (d.name === 'tx' && d.args.id && !state.tx.some(t => t.id === d.args.id)) return dropDraft();
  if (d.name === 'goalEdit' && d.args.id && !state.goals.some(g => g.id === d.args.id)) return dropDraft();
  open(d.name, d.args);
  for (const [k, v] of Object.entries(d.values)) { const e = $(k); if (e && sheet.contains(e)) typeof v === 'boolean' ? (e.checked = v) : (e.value = v); }
  cur.after?.();
}
export function open(name, args = {}) {
  if (!sheet.open) opener = document.activeElement;
  const s = SHEETS[name](args);
  cur = { name, args, after: s.after };
  sheet.innerHTML = `<div class="sh"><h2 id="sheet-title">${esc(s.title)}</h2><button type="button" class="round" data-act="closeSheet" aria-label="Close">${icon('close')}</button></div>${s.form ? `<form class="sb" id="f-${name}" novalidate autocomplete="off">${s.body}</form>` : `<div class="sb">${s.body}</div>`}`;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0; document.documentElement.style.overflow = 'hidden';
  s.after?.(); if (s.focus && matchMedia('(pointer:fine)').matches) $(s.focus)?.focus();
}
export const close = () => sheet.close();
sheet.addEventListener('close', () => { cur = null; dropDraft(); sheet.innerHTML = ''; document.documentElement.style.overflow = ''; if (opener?.isConnected) opener.focus({ preventScroll: true }); });
sheet.addEventListener('click', e => { if (e.target === sheet && e.offsetY < 0) close(); });
sheet.addEventListener('input', keepDraft);

let answer = null;
export function ask({ title, text, ok, danger }) {
  askBox.innerHTML = `<div class="stack"><h2 id="ask-title">${esc(title)}</h2><p>${esc(text)}</p><div class="actions" style="margin-top:8px"><button type="button" class="btn" data-answer="0">Cancel</button><button type="button" class="btn ${danger ? 'danger' : 'main'}" data-answer="1">${esc(ok)}</button></div></div>`;
  askBox.showModal();
  return new Promise(r => { answer = r; });
}
askBox.addEventListener('click', e => { const b = e.target.closest('[data-answer]'); if (b) { const f = answer; answer = null; askBox.close(); f?.(b.dataset.answer === '1'); } });
askBox.addEventListener('close', () => { answer?.(false); answer = null; });

const fail = (id, msg, field) => { const e = $(id); if (e) e.textContent = msg; if (field) $(field)?.focus(); return false; };
/** Save, and report honestly if the browser refuses. */
export async function save(change, errId) {
  try { await commit(change); return true; } catch (e) {
    const msg = e?.name === 'QuotaExceededError' ? 'Not saved: this browser has run out of storage.' : `Not saved: ${e?.message || 'the browser refused to write'}.`;
    if (errId && $(errId)) fail(errId, msg); else app.toast(msg, { bad: true }); return false;
  }
}
const sumField = (id, label, v, extra = '') => `<label class="field"><span>${label}</span><div class="sum"><input id="${id}" data-money inputmode="decimal" enterkeyhint="done" placeholder="0" value="${esc(v)}" ${extra}></div></label>`;
const smallSum = (id, label, v) => `<label class="field"><span>${label}</span><input id="${id}" data-money inputmode="decimal" placeholder="No limit" value="${esc(v)}"></label>`;

/* ---------- sheets ---------- */
const SHEETS = {
  tx({ id, type = 'expense', goalId }) {
    const t = state.tx.find(x => x.id === id), k = t?.type || type, titles = [...new Set([...state.tx].sort((a, b) => b.createdAt - a.createdAt).map(x => x.title))].slice(0, 60);
    const chips = (list, name, on) => list.map(c => `<label><input type="radio" id="${name}-${norm(c).replace(/ /g, '-')}" name="${name}" value="${esc(c)}"${c === on ? ' checked' : ''}>${name === 'x-cat' ? icon(c) : ''}${esc(c)}</label>`).join('');
    return {
      title: t ? 'Edit operation' : 'New operation', form: true, focus: 'x-sum', after: () => syncTx(true), body: `
<div class="seg" role="radiogroup" aria-label="Type">${[['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']].map(([v, l]) => `<label><input type="radio" id="x-${v}" name="x-type" value="${v}"${k === v ? ' checked' : ''}>${l}</label>`).join('')}</div>
${sumField('x-sum', 'Amount', inputMoney(t?.amount))}
<label class="field"><span>Title</span><input id="x-title" list="x-titles" maxlength="120" value="${esc(t?.title)}" placeholder="For example, Magnum"><datalist id="x-titles">${titles.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
<fieldset id="x-cats"><legend>Category</legend><div class="chips">${chips(EXPENSE, 'x-cat', t?.type === 'expense' ? t.category : '')}</div></fieldset>
<fieldset id="x-incs"><legend>Category</legend><div class="chips" style="grid-template-columns:repeat(3,minmax(0,1fr))">${chips(INCOME, 'x-inc', t?.type === 'income' ? t.category : '')}</div></fieldset>
<fieldset id="x-dirs"><legend>Direction</legend><div class="seg">${Object.entries(DIRS).map(([v, l]) => `<label style="padding:6px 4px"><input type="radio" id="x-dir-${v}" name="x-dir" value="${v}"${(t?.dir || 'out') === v ? ' checked' : ''}>${l}</label>`).join('')}</div><small id="x-dirhint"></small>
${state.goals.length ? `<label class="field" id="x-goalbox"><span>Savings goal</span><select id="x-goal"><option value="">None</option>${state.goals.map(g => `<option value="${esc(g.id)}"${(t?.goalId || goalId) === g.id ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>` : ''}</fieldset>
<label class="field"><span>Date</span><input type="date" id="x-date" value="${t?.date || todayISO()}" min="1990-01-01" max="2200-12-31" required></label>
<label class="field"><span>Comment</span><textarea id="x-note" maxlength="500" rows="2" placeholder="Optional">${esc(t?.note)}</textarea></label>
<div class="sf"><p class="err" id="x-err" role="alert"></p><button class="btn main wide" id="x-save">${t ? 'Save changes' : 'Add operation'}</button>${t ? `<button type="button" class="btn wide" data-act="removeTx" data-id="${esc(id)}">Delete operation</button>` : ''}</div>` };
  },

  goal({ id }) {
    const g = state.goals.find(x => x.id === id); if (!g) return { title: 'Goal', body: '<p>This goal no longer exists.</p>' };
    const s = C.goalStatus(g, state.tx), log = [...(g.entries || []).map(e => ({ ...e, entry: true })), ...state.tx.filter(t => t.goalId === id).map(t => ({ id: t.id, amount: -C.effect(t), date: t.date }))].sort((a, b) => (a.date < b.date ? 1 : -1));
    return { title: g.name, form: true, body: `<div style="text-align:center">${chest(s.pct)}<div class="big" style="font-size:32px;color:var(--gold2)">${Math.floor(s.pct)}%</div><p>${money(s.saved)} of ${money(g.target)}</p><p class="dim">${goalLine(g, s)}</p>${s.perMonth ? `<p>About ${money(s.perMonth)} a month gets you there in time.</p>` : ''}</div>
${sumField('g-sum', 'Amount', '')}
<label class="check"><input type="checkbox" id="g-move" checked><span>Also move it between my available balance and reserve<br><small>Recorded as a transfer, so it is neither income nor expense.</small></span></label>
<p class="err" id="g-err" role="alert"></p><div class="two"><button class="btn main" value="in">Add to chest</button><button class="btn" value="out">Take out</button></div>
${log.length || g.base ? `<details><summary>Contributions</summary>${log.slice(0, 50).map(e => `<div class="kv"><span>${fmtDay(e.date, true)}<br><small>${e.entry ? 'Recorded in the chest only' : 'Transfer'}</small></span><span>${money(e.amount, { sign: 'always' })}<br><button type="button" class="link" data-act="${e.entry ? 'dropEntry' : 'edit'}" data-id="${esc(e.id)}" data-goal="${esc(id)}">${e.entry ? 'Remove' : 'Edit'}</button></span></div>`).join('')}${g.base ? `<div class="kv"><span>Starting sum</span><span>${money(g.base)}</span></div>` : ''}</details>` : ''}
<div class="two"><button type="button" class="btn" data-act="goalEdit" data-id="${esc(id)}">Edit goal</button><button type="button" class="btn" data-act="goalDelete" data-id="${esc(id)}">Delete goal</button></div>` };
  },
  goalEdit({ id, name = '' }) {
    const g = state.goals.find(x => x.id === id);
    return { title: g ? 'Edit goal' : 'New savings quest', form: true, focus: 'e-name', body: `
<label class="field"><span>Name</span><input id="e-name" maxlength="80" value="${esc(g?.name ?? name)}" placeholder="For example, Emergency Fund"></label>
${sumField('e-target', 'Target amount', inputMoney(g?.target))}
<label class="field"><span>Already saved at the start</span><input id="e-base" data-money inputmode="decimal" placeholder="0" value="${g?.base ? inputMoney(g.base) : ''}"></label>
<label class="field"><span>Deadline (optional)</span><input type="date" id="e-date" value="${g?.deadline || ''}"></label>
<div class="sf"><p class="err" id="e-err" role="alert"></p><button class="btn main wide">${g ? 'Save changes' : 'Begin the quest'}</button></div>` };
  },

  budget() {
    const ym = monthOf(todayISO()), b = C.budgetFor(state.settings.budgets, ym);
    return { title: 'Monthly limits', form: true, body: `<p class="dim">In force from ${fmtMonth(ym)} until you change them. Leave a field empty for no limit.</p>
${sumField('b-total', 'Whole month', b.total ? inputMoney(b.total) : '')}
<div class="two">${EXPENSE.map(c => smallSum(`b-${c}`, c, b.cats?.[c] ? inputMoney(b.cats[c]) : '')).join('')}</div>
<div class="sf"><p class="err" id="b-err" role="alert"></p><button class="btn main wide">Save limits</button></div>` };
  },
  opening() {
    const b = C.balances(state.tx, state.settings.opening).available;
    return { title: 'Current balance', form: true, focus: 'o-sum', body: `<p>Enter what your account shows right now. The starting balance is adjusted so the treasury matches; your operations stay as they are.</p>${sumField('o-sum', 'Balance now', b ? inputMoney(b) : '')}<div class="sf"><p class="err" id="o-err" role="alert"></p><button class="btn main wide">Set balance</button></div>` };
  },

  import() {
    return { title: 'Import assistant', body: `<p>Choose a Kaspi Gold statement (PDF), a CSV or a text file. You check every row before anything is saved.</p>
<label class="btn main wide">${icon('file')}<span id="i-label">Choose a file</span><input type="file" id="i-file" accept=".pdf,.csv,.tsv,.txt,application/pdf,text/csv,text/plain" style="position:absolute;opacity:0;width:1px;height:1px"></label>
<p class="err" id="i-err" role="alert"></p>
<details><summary>How to get the file from Kaspi</summary><ol><li>In the Kaspi.kz app, open your Kaspi Gold card.</li><li>Open its statement and choose the period.</li><li>Save it as PDF to Files, then choose it here.</li></ol></details>
<details><summary>Paste text instead</summary><div class="stack"><textarea id="i-text" rows="6" aria-label="Statement text" placeholder="25.12.26  - 1 500,00 ₸  Покупка  Magnum"></textarea><button type="button" class="btn" data-act="readPaste">Read text</button></div></details>
<p class="dim">The file is read on this device and is not uploaded. Never paste passwords, SMS codes or card numbers here.</p>` };
  },
  preview: () => ({ title: 'Check before saving', body: '<div id="i-body" class="stack"></div>', after: drawPreview }),

  restore() {
    return { title: 'Restore from backup', body: `<label class="btn main wide">${icon('file')}Choose a backup file<input type="file" id="r-file" accept=".json,application/json,text/plain" style="position:absolute;opacity:0;width:1px;height:1px"></label>
<details><summary>Paste backup text instead</summary><div class="stack"><textarea id="r-text" rows="5" aria-label="Backup text"></textarea><button type="button" class="btn" data-act="readBackupText">Read text</button></div></details><p class="err" id="r-err" role="alert"></p><div id="r-body" class="stack"></div>` };
  },
  copy({ text, what }) {
    return { title: `Copy ${what}`, body: `<p>This page could not save a file here. Copy the text and keep it in Notes or Files. You can paste it back when restoring.</p><textarea id="k-text" rows="8" readonly aria-label="${esc(what)}">${esc(text)}</textarea><button type="button" class="btn main wide" data-act="copyText" data-what="${esc(what)}">Copy text</button><p class="err" id="k-err" role="alert"></p>` };
  },
};

/* ---------- operation form ---------- */
let touched = false;
const radio = n => sheet.querySelector(`input[name="${n}"]:checked`)?.value;
function syncTx(first) {
  if (first) { touched = !!(cur?.args.id || radio('x-cat') || radio('x-inc')); }
  const k = radio('x-type'), d = radio('x-dir');
  $('x-cats').hidden = k !== 'expense'; $('x-incs').hidden = k !== 'income'; $('x-dirs').hidden = k !== 'transfer';
  $('x-dirhint').textContent = { out: 'Leaves the available balance and joins your reserve: a deposit, savings, cash.', in: 'Comes back from your reserve to the available balance.', neutral: 'Moves between your own cards. The balance stays the same.' }[d];
  if ($('x-goalbox')) $('x-goalbox').hidden = d === 'neutral';
}
function suggest() { // file it the way the same title was filed before, or by keyword
  if (touched) return;
  const k = radio('x-type'), t = $('x-title').value; if (k === 'transfer') return;
  const past = [...state.tx].sort((a, b) => b.updatedAt - a.updatedAt).find(x => x.type === k && norm(x.title) === norm(t));
  const c = t.trim() ? past?.category || guessCategory(k, t) : '';
  sheet.querySelectorAll(k === 'expense' ? '[name=x-cat]' : '[name=x-inc]').forEach(r => { r.checked = r.value === c && (past || c !== catOf(k, '')); });
}
sheet.addEventListener('input', e => {
  if (cur?.name === 'tx') { if (/^x-(cat|inc)$/.test(e.target.name)) touched = true; if (e.target.name === 'x-type' || e.target.name === 'x-dir') syncTx(); if (e.target.id === 'x-title' || e.target.name === 'x-type') suggest(); if (e.target.id === 'x-date') e.target.dataset.set = '1'; }
});
const alertsNow = () => new Map(C.budgetAlerts(C.budgetStatus(state.tx, state.settings.budgets, monthOf(todayISO()))).map(r => [r.name, r]));
function budgetNews(before) {
  for (const [n, r] of alertsNow()) if (r.level > (before.get(n)?.level || 0)) return `${n === 'Whole month' ? 'Monthly' : n} budget: ${Math.floor(r.pct)}% used`;
  return '';
}

export const forms = {
  async tx() {
    const { id } = cur.args, old = state.tx.find(t => t.id === id), type = radio('x-type'), v = parseAmount($('x-sum').value);
    if (!v || v < 0) return fail('x-err', 'Enter an amount greater than zero.', 'x-sum');
    const de = $('x-date'), date = !old && !de.dataset.set && de.value === de.defaultValue ? todayISO() : de.value;
    if (!isISODate(date)) return fail('x-err', 'Choose a valid date.', 'x-date');
    const category = catOf(type, radio(type === 'expense' ? 'x-cat' : 'x-inc'));
    const t = cleanTx({ ...old, id: old?.id || uid(), type, amount: v, title: $('x-title').value.trim() || (type === 'transfer' ? 'Transfer' : category), category, date, note: $('x-note').value.trim(), dir: radio('x-dir'), goalId: type === 'transfer' ? $('x-goal')?.value : '', source: old?.source || 'manual', updatedAt: Date.now() });
    const before = alertsNow();
    if (!await save({ put: { tx: [t] } }, 'x-err')) return;
    close(); app.refresh(); app.toast(budgetNews(before) || (old ? 'Changes saved' : date > todayISO() ? 'Added. It counts from its date' : 'Operation added'));
  },
  async goal(btn) {
    const g = state.goals.find(x => x.id === cur.args.id), v = parseAmount($('g-sum').value), sign = btn?.value === 'out' ? -1 : 1, today = todayISO();
    if (!v || v < 0) return fail('g-err', 'Enter an amount greater than zero.', 'g-sum');
    const s = C.goalStatus(g, state.tx);
    if (sign < 0 && v > s.saved) return fail('g-err', `The chest holds only ${money(s.saved)}.`, 'g-sum');
    const change = $('g-move').checked
      ? { put: { tx: [cleanTx({ type: 'transfer', dir: sign > 0 ? 'out' : 'in', amount: v, title: g.name, date: today, goalId: g.id, source: g.sample ? 'sample' : 'manual' })] } }
      : { put: { goals: [{ ...g, entries: [...(g.entries || []), { id: uid(), amount: v * sign, date: today }] }] } };
    if (!await save(change, 'g-err')) return;
    app.refresh(); open('goal', { id: g.id });
    app.toast(!s.done && C.goalStatus(state.goals.find(x => x.id === g.id), state.tx).done ? 'The chest is full. Quest complete' : sign > 0 ? 'Gold added' : 'Gold taken out');
  },
  async goalEdit() {
    const old = state.goals.find(x => x.id === cur.args.id), target = parseAmount($('e-target').value), base = $('e-base').value.trim() ? parseAmount($('e-base').value) : 0, dl = $('e-date').value;
    if (!$('e-name').value.trim()) return fail('e-err', 'Give the goal a name.', 'e-name');
    if (!target || target < 0) return fail('e-err', 'Enter a target greater than zero.', 'e-target');
    if (base == null || base < 0) return fail('e-err', 'The starting sum is not a valid amount.', 'e-base');
    if (!old && dl && dl < todayISO()) return fail('e-err', 'The deadline is in the past.', 'e-date');
    const g = cleanGoal({ ...old, name: $('e-name').value, target, base, deadline: dl });
    if (!await save({ put: { goals: [g] } }, 'e-err')) return;
    close(); app.refresh(); app.toast(old ? 'Goal saved' : 'The quest begins');
  },
  async budget() {
    const read = id => { const s = $(id).value.trim(); return s ? parseAmount(s) : 0; };
    const total = read('b-total'), cats = {};
    if (total == null || total < 0) return fail('b-err', 'The monthly limit is not a valid amount.', 'b-total');
    for (const c of EXPENSE) { const v = read(`b-${c}`); if (v == null || v < 0) return fail('b-err', `The ${c} limit is not a valid amount.`, `b-${c}`); if (v) cats[c] = v; }
    if (!await save({ settings: { budgets: { ...state.settings.budgets, [monthOf(todayISO())]: { total, cats } } } }, 'b-err')) return;
    const sum = Object.values(cats).reduce((a, b) => a + b, 0);
    close(); app.refresh(); app.toast(total && sum > total ? 'Saved. Category limits add up to more than the month' : 'Limits saved');
  },
  async opening() {
    const v = parseAmount($('o-sum').value); if (v == null) return fail('o-err', 'Enter the balance as a number.', 'o-sum');
    const b = C.balances(state.tx, state.settings.opening).available;
    if (!await save({ settings: { opening: state.settings.opening + v - b } }, 'o-err')) return;
    close(); app.refresh(); app.toast('Balance set');
  },
};

/* ---------- import assistant ---------- */
let imp = null; // { name, kind, rows, unread, table, map, limit, show }
function begin(name, r) {
  imp = { name, limit: 60, show: 'all', ...r };
  imp.rows = Imp.prepare(r.rows, state.tx.filter(t => t.source !== 'sample'));
  if (!imp.rows.length && !(imp.kind === 'table' && imp.table[0]?.length > 1)) { imp = null; return fail('i-err', 'No operations were found. The file needs a date and an amount on each line.'); }
  open('preview'); return true;
}
export async function readImport(file) {
  fail('i-err', ''); $('i-label').textContent = 'Reading…';
  try {
    if (file.size > 25e6) throw new Error('This file is larger than 25 MB.');
    const buf = await file.arrayBuffer(), head = new TextDecoder('latin1').decode(buf.slice(0, 1024));
    if (head.startsWith('PK') || /\.(xlsx?|numbers)$/i.test(file.name)) throw new Error('Spreadsheets are not supported. Export the sheet as CSV and choose that file.');
    if (head.includes('%PDF-')) {
      const text = await readPDF(buf);
      if (!text.trim()) throw new Error('This PDF holds only images, so there is no text to read.');
      begin(file.name, { kind: 'statement', ...Imp.parseStatement(text) });
    } else begin(file.name, Imp.readText(Imp.decode(buf)));
  } catch (e) { fail('i-err', e?.name === 'PasswordException' ? 'This PDF is locked with a password. Save it without one and try again.' : e?.message || 'The file could not be read.'); }
  if ($('i-label')) $('i-label').textContent = 'Choose a file';
}
export function readPaste() { const t = $('i-text').value; if (!t.trim()) return fail('i-err', 'Paste some text first.', 'i-text'); begin('Pasted text', Imp.readText(t)); }

const val = r => (r.type === 'transfer' ? `transfer:${r.dir}` : `${r.type}:${r.category}`);
function options(r) {
  const o = (v, l) => `<option value="${v}"${v === val(r) ? ' selected' : ''}>${l}</option>`, plus = r.amount > 0;
  return `<optgroup label="${plus ? 'Income' : 'Expense'}">${(plus ? INCOME : EXPENSE).map(c => o(`${plus ? 'income' : 'expense'}:${c}`, c)).join('')}</optgroup><optgroup label="Transfer, not counted">${o(`transfer:${plus ? 'in' : 'out'}`, plus ? DIRS.in : DIRS.out)}${o('transfer:neutral', DIRS.neutral)}</optgroup>`;
}
function drawPreview() {
  const box = $('i-body'); if (!box || !imp) return;
  const { rows } = imp, on = rows.filter(r => r.include), dup = rows.filter(r => r.dup), inc = on.filter(r => r.type === 'income'), exp = on.filter(r => r.type === 'expense'), total = l => l.reduce((s, r) => s + Math.abs(r.amount), 0);
  const list = imp.show === 'dup' ? dup : imp.show === 'new' ? rows.filter(r => !r.dup) : rows;
  const cols = imp.kind === 'table' ? Math.max(...imp.table.slice(0, 50).map(r => r.length)) : 0, head = cols ? imp.table[Math.max(0, imp.map.header)] : [];
  box.innerHTML = `<p style="overflow-wrap:anywhere">${esc(imp.name)}: ${plural(rows.length, 'operation')} found${dup.length ? `, ${dup.length} already recorded or likely so` : ''}.</p>
${imp.unread.length ? `<details><summary>${plural(imp.unread.length, 'line')} could not be read</summary><p class="dim" style="overflow-wrap:anywhere">${imp.unread.slice(0, 20).map(esc).join('<br>')}</p><small>Add these by hand if they matter. Amounts in other currencies are skipped.</small></details>` : ''}
${imp.ambiguous ? `<div class="alert soft">${icon('warn')}<span>The file does not say which sums are income. Treat them all as</span><select id="i-unsigned" style="width:130px" aria-label="Treat unsigned sums as"><option value="expense"${imp.map.unsigned === 'expense' ? ' selected' : ''}>Expense</option><option value="income"${imp.map.unsigned === 'income' ? ' selected' : ''}>Income</option></select></div>` : ''}
${cols ? `<details${rows.length ? '' : ' open'}><summary>Columns</summary><div class="map">${Object.entries(Imp.FIELDS).filter(([k]) => !['type', 'dir'].includes(k)).map(([k, l]) => `<label class="field"><span>${l}</span><select data-col="${k}" id="i-col-${k}"><option value="">None</option>${Array.from({ length: cols }, (_, j) => `<option value="${j}"${imp.map.cols[k] === j ? ' selected' : ''}>${esc((head[j] || '').trim().slice(0, 30) || `Column ${j + 1}`)}</option>`).join('')}</select></label>`).join('')}</div></details>` : ''}
${rows.length ? `<div class="seg">${[['all', `All ${rows.length}`], ['new', `New ${rows.length - dup.length}`], ['dup', `Duplicates ${dup.length}`]].map(([v, l]) => `<button type="button" data-act="impShow" data-v="${v}" aria-pressed="${imp.show === v}" style="padding:6px 4px">${l}</button>`).join('')}</div>
<label class="check"><input type="checkbox" id="i-all"${list.length && list.every(r => r.include) ? ' checked' : ''}><span>Select everything in this list</span></label>
<div>${list.slice(0, imp.limit).map(r => `<div class="imp ${r.include ? '' : 'off'}"><input type="checkbox" data-row="${r.i}" id="i-row-${r.i}" aria-label="Import ${esc(r.title)}"${r.include ? ' checked' : ''}><b>${esc(r.title)}</b><span class="m">${money(r.amount, { sign: 'always' })}</span><small>${fmtDay(r.date, true)}${r.note ? ` · ${esc(r.note)}` : ''}</small>${r.dup || r.repeat ? `<span class="tag">${r.dup === 'exact' ? 'Already recorded' : r.dup === 'possible' ? `Looks like “${esc(r.dupOf)}”` : 'Appears twice in this file'}</span>` : ''}<select data-cat="${r.i}" id="i-cat-${r.i}" aria-label="Category for ${esc(r.title)}">${options(r)}</select></div>`).join('') || '<p class="dim">Nothing in this list.</p>'}</div>
${list.length > imp.limit ? `<button type="button" class="btn wide" data-act="impMore">Show ${Math.min(100, list.length - imp.limit)} more</button>` : ''}
<p class="dim">Changing a category changes every row with the same title. It is remembered for the next import.</p>
<div class="sf"><p>${plural(on.length, 'operation')} selected: income ${money(total(inc))}, expenses ${money(total(exp))}</p><p class="err" id="i-err2" role="alert"></p><button type="button" class="btn main wide" data-act="impSave"${on.length ? '' : ' disabled'}>Import ${on.length}</button></div>` : '<p>Point out which columns hold the date and the amount.</p>'}`;
}
const redraw = () => { const y = sheet.scrollTop, f = document.activeElement?.id; drawPreview(); sheet.scrollTop = y; if (f) $(f)?.focus({ preventScroll: true }); };
const remap = () => { const r = Imp.rowsFromTable(imp.table, imp.map); Object.assign(imp, r, { rows: Imp.prepare(r.rows, state.tx.filter(t => t.source !== 'sample')), limit: 60 }); redraw(); };
sheet.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'i-file') { if (t.files[0]) readImport(t.files[0]); t.value = ''; }
  else if (t.id === 'r-file') { if (t.files[0]) t.files[0].text().then(readRestore, () => fail('r-err', 'The file could not be read.')); t.value = ''; }
  else if (!imp || cur?.name !== 'preview') return;
  else if (t.dataset.row) { imp.rows[t.dataset.row].include = t.checked; redraw(); }
  else if (t.dataset.cat) {
    const r = imp.rows[t.dataset.cat], [type, c] = t.value.split(':');
    for (const x of imp.rows) if (x === r || (norm(x.title) === norm(r.title) && x.amount > 0 === r.amount > 0)) { x.type = type; x.dir = type === 'transfer' ? c : undefined; x.category = type === 'transfer' ? '' : c; }
    redraw();
  } else if (t.id === 'i-all') { for (const r of imp.rows) if (imp.show === 'all' || !!r.dup === (imp.show === 'dup')) r.include = t.checked; redraw(); }
  else if (t.id === 'i-unsigned') { imp.map.unsigned = t.value; remap(); }
  else if (t.dataset.col) { if (t.value === '') delete imp.map.cols[t.dataset.col]; else imp.map.cols[t.dataset.col] = +t.value; remap(); }
});
let saving = false;
export const importActs = {
  impShow(d) { imp.show = d.v; imp.limit = 60; redraw(); },
  impMore() { imp.limit += 100; redraw(); },
  async impSave() {
    if (saving) return; saving = true;
    try {
      const id = uid(), at = Date.now(), before = alertsNow();
      const tx = imp.rows.filter(r => r.include).map((r, i) => cleanTx({ type: r.type, dir: r.dir, category: r.category, amount: Math.abs(r.amount), title: r.title, note: r.note, date: r.date, source: 'import', importId: id, fp: r.fp, srcTitle: r.title, createdAt: at - i, updatedAt: at })).filter(Boolean);
      if (!await save({ put: { tx, imports: [{ id, name: imp.name.slice(0, 120), at, count: tx.length }] } }, 'i-err2')) return;
      imp = null; close(); app.refresh();
      app.toast(`${plural(tx.length, 'operation')} imported. ${budgetNews(before)}`.trim(), { act: 'undoImport', id, label: 'Undo' });
    } finally { saving = false; }
  },
};

/* ---------- restore ---------- */
let back = null;
export function readRestore(text) {
  fail('r-err', ''); $('r-body').innerHTML = '';
  try { back = readBackup(text); } catch (e) { return fail('r-err', e.message); }
  $('r-body').innerHTML = `<p>The backup${back.exportedAt ? ` from ${esc(back.exportedAt.slice(0, 10))}` : ''} holds ${plural(back.tx.length, 'operation')} and ${plural(back.goals.length, 'goal')}.${back.dropped ? ` ${plural(back.dropped, 'damaged record')} will be skipped.` : ''}</p><button type="button" class="btn main wide" data-act="restoreDo" data-how="replace">Replace everything here</button><button type="button" class="btn wide" data-act="restoreDo" data-how="merge">Merge with what is here</button><small>Merging keeps your current starting balance and limits, and updates operations found in both.</small>`;
}
export async function restoreDo(how) {
  if (!back) return;
  if (how === 'replace' && state.tx.length + state.goals.length && !await ask({ title: 'Replace everything?', text: `${plural(state.tx.length, 'operation')} and ${plural(state.goals.length, 'goal')} on this device will be erased and replaced by the backup.`, ok: 'Replace', danger: true })) return;
  const { tx, goals, imports, settings } = back;
  if (!await save(how === 'replace' ? { clear: true, put: { tx, goals, imports }, settings: { ...settings, hide: state.settings.hide, lastBackup: Date.now() } } : { put: { tx, goals, imports } }, 'r-err')) return;
  back = null; close(); app.refresh(); app.toast('Backup restored');
}
