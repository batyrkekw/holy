// The five tabs. Each function returns markup built from saved state; mount() then draws charts.
import * as C from './calc.js';
import { icon, txIcon, vault, chest } from './art.js';
import { STATUS, adapters } from './bank.js';
import { EXPENSE, INCOME, DIRS, norm } from './categories.js';
import { chartBox, clearCharts, columns } from './charts.js';
import { info, state } from './store.js';
import { addDays, addMonths, compact, esc, fmtDay, fmtHeading, fmtMonth, fmtMonthShort, fromISO, isHidden, money, monthOf, plural, todayISO } from './util.js';

export const TABS = [['treasury', 'Treasury'], ['history', 'History'], ['analytics', 'Analytics'], ['goals', 'Goals'], ['settings', 'Settings']];
const GOLD = '#a88748', RED = '#b0485a';

export const ui = {
  tab: 'treasury', days: 7,
  hist: { q: '', type: '', cat: '', from: '', to: '', sort: 'new', limit: 60 },
  an: { seg: 'spending', gran: 'day', month: '', cmp: '' },
  bank: 'none', persisted: null, usage: 0,
};
export const inClaude = () => !!globalThis.claude;
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let charts = [];
const chart = (id, label, spec) => { charts.push([id, spec]); return chartBox(id, label, spec); };
export function mount() { clearCharts(); for (const [id, spec] of charts) { const h = document.getElementById(id); if (h) columns(h, spec); } }
export function draw() { charts = []; return { treasury, history, analytics, goals, settings }[ui.tab](); }

/* ---------- shared pieces ---------- */
const signed = t => (t.dir === 'neutral' ? money(t.amount) : money(C.effect(t), { sign: 'always' }));
export function row(t, showDate) {
  const later = t.date > todayISO();
  const sub = [showDate ? fmtHeading(t.date) : '', t.type === 'transfer' ? DIRS[t.dir] : t.category, later ? 'scheduled' : '', t.note].filter(Boolean).join(' · ');
  return `<li><button type="button" class="row ${t.type}" data-act="edit" data-id="${esc(t.id)}"><span class="ico">${txIcon(t)}</span><span class="t"><b>${esc(t.title)}</b><small>${esc(sub)}</small></span><span class="a">${signed(t)}</span></button></li>`;
}
const whole = t => Math.round(t / 100) * 100; // averages read better without fractions
const byNew = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0));
const cls = v => (v < 0 ? 'neg' : v > 0 ? 'pos' : '');
const sampleOn = () => state.tx.some(t => t.source === 'sample') || state.goals.some(g => g.sample);
const sampleBar = (c = '') => (sampleOn() ? `<div class="alert soft ${c}">${icon('warn')}<span>You are looking at invented sample data.</span><button type="button" class="btn" data-act="clearSample">Clear it</button></div>` : '');
const storageBar = () => (info.mode === 'indexeddb' ? '' : `<div class="alert" role="alert">${icon('warn')}<span>${info.mode === 'memory' ? 'This browser blocks storage. Everything disappears when the page closes: save a backup before you leave.' : 'The main storage is unavailable, so a smaller backup storage is in use. Save a backup regularly.'}</span></div>`);

export function budgetBar(r) {
  const word = r.level === 100 ? (r.left < 0 ? `Over by ${money(-r.left)}` : 'Limit reached') : r.level ? `Past ${r.level}%, ${money(r.left)} left` : `${money(r.left)} left`;
  return `<div class="bar l${r.level}"><div class="l"><span>${r.name === 'Whole month' ? '' : icon(r.name)}${esc(r.name)}</span><span>${Math.floor(r.pct)}%</span></div><div class="track gold" role="img" aria-label="${Math.floor(r.pct)}% of budget used"><i style="width:${Math.min(100, r.pct)}%"></i></div><em>${r.level ? icon('warn') : ''}${word} of ${money(r.limit)}</em></div>`;
}

/* ---------- Treasury ---------- */
function treasury() {
  const today = todayISO(), ym = monthOf(today), { tx, settings: s } = state;
  const b = C.balances(tx, s.opening), m = C.monthTotals(tx, ym), st = STATUS[ui.bank];
  const recent = [...tx].filter(t => t.date <= today).sort(byNew).slice(0, 5);
  const alert = C.budgetAlerts(C.budgetStatus(tx, s.budgets, ym))[0];
  const real = tx.filter(t => t.source !== 'sample').length;
  const stale = real >= 15 && Date.now() - (s.lastBackup || 0) > 30 * 864e5;
  const bal = money(b.available), d = C.daily(tx, today, ui.days), sum = d.reduce((a, x) => a + x.value, 0), avg = whole(sum / ui.days);
  const figs = [money(m.income), money(m.expense), money(m.net, { sign: 'always' })];
  return `<section class="hero">${vault()}<div class="lab">Available balance</div><div class="big ${bal.length > 13 ? 'long' : ''}" id="balance">${bal}</div>${b.reserve ? `<small>${money(b.reserve)} set aside in reserve</small>` : ''}<div><a class="seal" href="#options" data-act="toBank"><i class="dot ${ui.bank}"></i>Kaspi: ${st.label}</a></div></section>
${storageBar()}
<section class="panel figs ${figs.some(f => f.length > 12) ? 'long' : ''}" aria-label="${fmtMonth(ym)}"><div><small>Income</small><b id="m-income">${figs[0]}</b></div><div><small>Expenses</small><b id="m-expense">${figs[1]}</b></div><div><small>Net flow</small><b id="m-net" class="${cls(m.net)}">${figs[2]}</b></div></section>
${sampleBar('after')}
${alert ? `<button type="button" class="alert" data-act="toBudgets">${icon('warn')}<span>${esc(alert.name === 'Whole month' ? 'Monthly' : alert.name)} budget: ${Math.floor(alert.pct)}% used</span>${icon('right')}</button>` : ''}
${stale ? `<button type="button" class="alert soft" data-act="backup">${icon('file')}<span>${s.lastBackup ? 'Your last backup is over a month old.' : `${plural(real, 'operation')} and no backup yet.`} Save one now.</span>${icon('right')}</button>` : ''}
${tx.length ? `<div class="stack cols" style="display:grid;gap:16px"><section class="panel"><div class="head"><h2>Spending</h2><div class="seg">${[7, 30].map(n => `<button type="button" data-act="days" data-n="${n}" aria-pressed="${ui.days === n}">${n} days</button>`).join('')}</div></div>
<p class="dim">${sum ? `${money(sum)} in total, ${money(avg)} a day` : `Nothing spent in the last ${ui.days} days`}</p>${chart('ch-days', `Spending over the last ${ui.days} days`, {
    keys: d.map(x => x.key), series: [{ name: 'Spent', color: RED, values: d.map(x => x.value) }], fmt: v => money(v), title: i => fmtHeading(d[i].key),
    axis: i => (ui.days === 7 ? `${'SMTWTFS'[fromISO(d[i].key).getDay()]} ${+d[i].key.slice(8)}` : (ui.days - 1 - i) % 7 === 0 ? fmtDay(d[i].key) : ''),
    ref: sum ? { value: avg, label: isHidden() ? 'average' : `average ${compact(avg)}` } : null })}</section>
<section class="panel"><div class="head"><h2>Latest operations</h2><a class="link" href="#history">See all</a></div><ul class="list" id="recent">${recent.map(t => row(t, true)).join('') || '<li class="empty">Only scheduled operations so far.</li>'}</ul></section></div>`
    : `<section class="panel empty"><h2>The vault stands empty</h2><p>Record your first operation, or bring in a Kaspi statement. Everything stays on this device.</p><div class="stack" style="width:min(100%,340px)"><button type="button" class="btn main" data-act="add">${icon('plus')}Add operation</button><button type="button" class="btn" data-act="import">${icon('file')}Import a statement</button><button type="button" class="btn" data-act="opening">Set my current balance</button><button type="button" class="link" style="text-align:center" data-act="sample">Look around with sample data</button></div></section>`}`;
}

/* ---------- History ---------- */
export function filtered() {
  const h = ui.hist, q = norm(h.q), num = h.q.replace(/[^\d]/g, '');
  const l = state.tx.filter(t => (!h.type || t.type === h.type) && (!h.cat || t.category === h.cat) && (!h.from || t.date >= h.from) && (!h.to || t.date <= h.to) &&
    (!q || norm(`${t.title} ${t.note} ${t.category}`).includes(q) || (/^[\d\s.,₸]+$/.test(h.q.trim()) && num && String(Math.floor(t.amount / 100)).includes(num))));
  return l.sort({ new: byNew, old: (a, b) => -byNew(a, b), high: (a, b) => b.amount - a.amount || byNew(a, b), low: (a, b) => a.amount - b.amount || byNew(a, b), az: (a, b) => a.title.localeCompare(b.title, 'ru') || byNew(a, b) }[h.sort]);
}
export function historyList() {
  const h = ui.hist, all = filtered(), page = all.slice(0, h.limit), dated = h.sort === 'new' || h.sort === 'old';
  if (!state.tx.length) return `<div class="empty"><p>No operations yet.</p><button type="button" class="btn main" data-act="add">${icon('plus')}Add operation</button><button type="button" class="btn" data-act="import">${icon('file')}Import a statement</button></div>`;
  if (!all.length) return '<div class="empty"><p>Nothing matches these filters.</p><button type="button" class="btn" data-act="resetFilters">Reset filters</button></div>';
  let inc = 0, exp = 0; for (const t of all) if (t.type === 'income') inc += t.amount; else if (t.type === 'expense') exp += t.amount;
  let out = `<p class="dim" id="hist-sum">${plural(all.length, 'operation')} · in ${money(inc)} · out ${money(exp)}</p><ul class="list">`, day = '';
  for (const t of page) {
    if (dated && t.date !== day) { day = t.date; const e = all.reduce((s, x) => s + (x.date === day && x.type === 'expense' ? x.amount : 0), 0); out += `<li class="day"><span>${fmtHeading(day)}</span><span>${e ? money(-e) : ''}</span></li>`; }
    out += row(t, !dated);
  }
  return out + `</ul>${all.length > page.length ? `<button type="button" class="btn wide" data-act="more">Show ${Math.min(60, all.length - page.length)} more</button>` : ''}`;
}
const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
function history() {
  const h = ui.hist, on = !!(h.from || h.to || h.cat || h.sort !== 'new');
  return `${storageBar()}${sampleBar()}<section class="panel stack"><div class="searchbar">${icon('search')}<input type="search" id="h-q" data-hist="q" placeholder="Search title, comment or sum" aria-label="Search operations" value="${esc(h.q)}" autocomplete="off" enterkeyhint="search"></div>
<div class="seg" role="group" aria-label="Type">${[['', 'All'], ['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']].map(([v, l]) => `<button type="button" data-act="htype" data-v="${v}" aria-pressed="${h.type === v}" style="padding:6px 2px">${l}</button>`).join('')}</div>
<details id="h-more"${on ? ' open' : ''}><summary>Category, dates and sorting</summary><div class="stack" style="padding-top:6px">
<div class="two"><label class="field"><span>Category</span><select id="h-cat" data-hist="cat">${opt('', 'All', h.cat)}<optgroup label="Expenses">${EXPENSE.map(c => opt(c, c, h.cat)).join('')}</optgroup><optgroup label="Income">${INCOME.map(c => opt(c, c, h.cat)).join('')}</optgroup></select></label>
<label class="field"><span>Sort</span><select id="h-sort" data-hist="sort">${[['new', 'Newest first'], ['old', 'Oldest first'], ['high', 'Largest first'], ['low', 'Smallest first'], ['az', 'By title']].map(([v, l]) => opt(v, l, h.sort)).join('')}</select></label>
<label class="field"><span>From</span><input type="date" id="h-from" data-hist="from" value="${h.from}"></label><label class="field"><span>To</span><input type="date" id="h-to" data-hist="to" value="${h.to}"></label></div>
<div class="actions">${[['month', 'This month'], ['prev', 'Last month'], ['90', '90 days']].map(([v, l]) => `<button type="button" class="btn" data-act="range" data-v="${v}">${l}</button>`).join('')}<button type="button" class="btn" data-act="resetFilters">Reset</button></div></div></details></section>
<section class="panel" id="hist" aria-live="polite">${historyList()}</section>`;
}

/* ---------- Analytics ---------- */
const GRAN = { day: ['Daily', 14], week: ['Weekly', 10], month: ['Monthly', 12] };
function trend() {
  const g = ui.an.gran, n = GRAN[g][1], today = todayISO();
  const d = { day: C.daily, week: C.weekly, month: C.monthly }[g](state.tx, today, n);
  const name = k => (g === 'day' ? fmtHeading(k) : g === 'week' ? `${fmtDay(k)} to ${fmtDay(addDays(k, 6))}` : fmtMonth(k));
  return chart('ch-trend', `${GRAN[g][0]} spending`, { keys: d.map(x => x.key), series: [{ name: 'Spent', color: RED, values: d.map(x => x.value) }], fmt: v => money(v), title: i => name(d[i].key),
    axis: (i, w) => { const k = d[i].key; return g === 'month' ? (w > 420 || i % 2 ? fmtMonthShort(k) : '') : g === 'week' ? ((n - 1 - i) % (w > 520 ? 2 : 3) === 0 ? fmtDay(k) : '') : (n - 1 - i) % (w > 520 ? 1 : 2) === 0 ? String(+k.slice(8)) : ''; } });
}
function analytics() {
  const today = todayISO(), cur = monthOf(today), a = ui.an; a.month ||= cur;
  const head = `<div class="seg">${[['spending', 'Spending'], ['budgets', 'Budgets']].map(([v, l]) => `<button type="button" data-act="aseg" data-v="${v}" aria-pressed="${a.seg === v}">${l}</button>`).join('')}</div>${sampleBar()}`;
  const nav = `<div class="month"><button type="button" class="round" data-act="month" data-n="-1" aria-label="Previous month">${icon('left')}</button><h2 id="an-month">${fmtMonth(a.month)}</h2><button type="button" class="round" data-act="month" data-n="1" aria-label="Next month"${a.month >= cur ? ' disabled style="visibility:hidden"' : ''}>${icon('right')}</button></div>`;
  if (a.seg === 'budgets') return head + nav + budgets(a.month, cur);
  if (!state.tx.length) return `${head}<section class="panel empty"><h2>No figures to read yet</h2><p>Charts appear here as soon as operations are saved.</p><button type="button" class="btn main" data-act="add">${icon('plus')}Add operation</button></section>`;
  const [f, t] = C.monthRange(a.month), m = C.monthTotals(state.tx, a.month), cats = C.byCategory(state.tx, f, t), top = cats.slice(0, 3);
  const fl = C.flows(state.tx, `${a.month}-01`, 6), max = cats[0]?.value || 1, days = C.elapsedDays(a.month);
  const cmp = a.cmp && a.cmp !== a.month ? a.cmp : addMonths(a.month, -1), c = C.compareMonths(state.tx, a.month, cmp);
  const months = Array.from({ length: 13 }, (_, i) => addMonths(cur, -i)).filter(x => x !== a.month); if (!months.includes(cmp)) months.push(cmp);
  const diff = (x, y) => (y ? `${x - y > 0 ? '+' : x < y ? '−' : ''}${Math.abs(Math.round(((x - y) / y) * 100))}%` : x ? 'new' : '0%');
  return `${head}<section class="panel"><div class="head"><h2>Spending over time</h2><div class="seg">${Object.entries(GRAN).map(([v, [l]]) => `<button type="button" data-act="gran" data-v="${v}" aria-pressed="${a.gran === v}" style="padding:6px 10px">${l}</button>`).join('')}</div></div>${trend()}</section>
${nav}<div class="cols" style="display:grid;gap:16px"><section class="panel"><div class="stats"><div><small>Spent</small><b>${money(m.expense)}</b></div><div><small>Average per day</small><b id="an-avg">${money(whole(C.averageDaily(state.tx, a.month)))}</b></div><div><small>Purchases</small><b>${m.count}</b></div><div><small>Days counted</small><b>${days}</b></div></div></section>
<section class="panel"><h2 style="margin-bottom:12px">Spending by category</h2>${cats.length ? `<p class="dim" style="margin-bottom:14px">${top.length > 1 ? `Top ${top.length}: ${top.map(x => x.category).join(', ')} make up ${Math.round(top.reduce((s, x) => s + x.share, 0))}%.` : `All of it went to ${top[0].category}.`}</p><div class="bars" id="cats">${cats.map(x => `<div class="bar"><div class="l"><span>${icon(x.category)}${esc(x.category)}</span><span>${money(x.value)} <small>${x.share < 1 ? '<1' : Math.round(x.share)}%</small></span></div><div class="track"><i style="width:${(x.value / max) * 100}%"></i></div></div>`).join('')}</div>` : '<p class="dim">Nothing was spent this month.</p>'}</section>
<section class="panel"><h2 style="margin-bottom:12px">Income and expenses</h2>${chart('ch-flow', 'Income and expenses by month', { keys: fl.map(x => x.key), series: [{ name: 'Income', color: GOLD, values: fl.map(x => x.income) }, { name: 'Expenses', color: RED, values: fl.map(x => x.expense) }], fmt: v => money(v), title: i => fmtMonth(fl[i].key), axis: i => fmtMonthShort(fl[i].key) })}<p class="dim">Transfers are left out of both.</p></section>
<section class="panel"><div class="head"><h2>Month against month</h2><label style="flex:0 1 190px"><span class="dim">Compare with</span><select id="an-cmp" aria-label="Compare with">${months.map(x => opt(x, fmtMonth(x), cmp)).join('')}</select></label></div>
${c.partial ? `<p class="dim">Days 1 to ${c.partial} of each month, so the comparison is fair.</p>` : ''}<table id="cmp"><thead><tr><th></th><th>${fmtMonthShort(cmp)}</th><th>${fmtMonthShort(a.month)}</th><th>Change</th></tr></thead><tbody>${c.rows.map(r => `<tr><td>${esc(r.category)}</td><td>${money(r.b)}</td><td>${money(r.a)}</td><td>${diff(r.a, r.b)}</td></tr>`).join('')}<tr><td><b>Total</b></td><td>${money(c.b)}</td><td>${money(c.a)}</td><td>${diff(c.a, c.b)}</td></tr></tbody></table></section></div>`;
}
function budgets(ym, cur) {
  const s = C.budgetStatus(state.tx, state.settings.budgets, ym), now = ym === cur, set = s.total || s.cats.length;
  const left = C.monthRange(ym)[1].slice(8) - (now ? +todayISO().slice(8) : 0) + 1;
  if (!set) return `<section class="panel empty"><h2>No limits set for this month</h2><p>Choose a limit for the whole month, for single categories, or both. You are warned at 75%, 90% and 100%.</p>${now ? '<button type="button" class="btn main" data-act="budget">Set a budget</button>' : ''}</section>`;
  return `<section class="panel stack" id="budgets">${s.total ? `${budgetBar(s.total)}${now && s.total.left > 0 ? `<p class="dim">${money(whole(s.total.left / left))} a day keeps you within it for the ${plural(left, 'day')} left, today included.</p>` : ''}` : `<p class="dim">No limit for the whole month. ${money(s.spent)} spent.</p>`}</section>
${s.cats.length ? `<section class="panel"><h2 style="margin-bottom:14px">By category</h2><div class="bars">${s.cats.map(budgetBar).join('')}</div></section>` : ''}
${now ? '<button type="button" class="btn main" data-act="budget">Change limits</button>' : '<p class="dim">Past months keep the limits they had.</p>'}`;
}

/* ---------- Goals ---------- */
export function goalLine(g, s) {
  if (s.done) return 'The chest is full';
  if (!g.deadline) return `${money(s.left)} to go`;
  const when = fmtDay(g.deadline, true);
  return s.daysLeft < 0 ? `Deadline passed on ${when}` : `${plural(s.daysLeft, 'day')} left, until ${when}`;
}
function goals() {
  const l = state.goals.map(g => [g, C.goalStatus(g, state.tx)]).sort(([a, x], [b, y]) => x.done - y.done || (a.deadline || '9') .localeCompare(b.deadline || '9'));
  const saved = l.reduce((s, [, x]) => s + x.saved, 0);
  return `${storageBar()}${sampleBar()}<div class="head" style="margin:6px 0 0"><div><h2>Savings quests</h2>${l.length ? `<p class="dim">${money(saved)} gathered in ${plural(l.length, 'chest')}</p>` : ''}</div>${l.length ? '<button type="button" class="btn main" data-act="goalNew">New quest</button>' : ''}</div>
${l.length ? `<div class="goals">${l.map(([g, s]) => `<button type="button" class="panel goal" data-act="goal" data-id="${esc(g.id)}">${chest(s.pct)}<h3>${esc(g.name)}</h3><div class="big">${Math.floor(s.pct)}%</div><div>${money(s.saved)} of ${money(g.target)}</div><small class="${s.done ? 'done' : ''}">${goalLine(g, s)}</small></button>`).join('')}</div>`
    : `<section class="panel empty">${chest(0)}<h2>An empty chest awaits</h2><p>Name what you are saving for and watch the gold rise.</p><div class="actions" style="justify-content:center">${['New MacBook', 'Emergency Fund', 'Personal Savings'].map(n => `<button type="button" class="btn" data-act="goalNew" data-name="${n}">${n}</button>`).join('')}</div><button type="button" class="btn main" data-act="goalNew">Start a quest</button></section>`}`;
}

/* ---------- Settings ---------- */
function settings() {
  const s = state.settings, st = STATUS[ui.bank], b = C.balances(state.tx, s.opening);
  const where = { indexeddb: 'IndexedDB in this browser', localstorage: 'localStorage in this browser', memory: 'Nowhere: this browser blocks storage' }[info.mode];
  const imps = [...state.imports].sort((a, b) => b.at - a.at).map(i => ({ ...i, live: state.tx.filter(t => t.importId === i.id).length }));
  const advice = inClaude() ? 'This page runs inside Claude, and its storage belongs to this browser or app. Clearing app or browser data erases it, so keep a backup.'
    : isInstalled() ? 'Installed on the Home Screen. Deleting the app icon erases the data, so keep a backup.'
      : 'Safari may erase a site’s data after seven days without a visit. On iPhone, use Share, then Add to Home Screen, and keep a backup.';
  return `${storageBar()}${sampleBar()}<div class="cols" style="display:grid;gap:16px"><section class="panel stack" id="bank"><h2>Kaspi connection</h2><div class="kv"><span><i class="dot ${ui.bank}" style="display:inline-block;margin-right:10px"></i><b id="bank-status">${st.label}</b></span></div><p>${st.text}</p><p class="dim">${esc(adapters.kaspi.official ? '' : adapters.kaspi.reason)} This app never asks for a login, password, SMS code or card details.</p><button type="button" class="btn main" data-act="import">${icon('file')}Import a statement or CSV</button>
${imps.length ? `<details${imps.length < 4 ? ' open' : ''}><summary>Past imports</summary>${imps.map(i => `<div class="kv"><span>${esc(i.name)}<br><small>${fmtDay(new Date(i.at).toLocaleDateString('sv'), true)} · ${i.live === i.count ? plural(i.count, 'operation') : `${i.live} of ${i.count} remain`}</small></span><button type="button" class="link" data-act="undoImport" data-id="${esc(i.id)}">Undo</button></div>`).join('')}</details>` : ''}</section>
<section class="panel stack"><h2>Balance and budget</h2><p>Available now: <b>${money(b.available)}</b></p><p class="dim">If this differs from your bank, enter the real figure and the starting balance is corrected.</p><button type="button" class="btn" data-act="opening">Set my current balance</button><button type="button" class="btn" data-act="toBudgets">Monthly budgets</button></section>
<section class="panel stack" id="backup"><h2>Backup</h2><p>${s.lastBackup ? `Last saved ${fmtHeading(new Date(s.lastBackup).toLocaleDateString('sv')).toLowerCase()}.` : 'No backup saved yet.'} <span class="dim">A backup file is plain text: anyone who opens it can read it.</span></p><button type="button" class="btn main" data-act="backup">Save backup (JSON)</button><button type="button" class="btn" data-act="restore">Restore from backup</button><button type="button" class="btn" data-act="csv"${state.tx.length ? '' : ' disabled'}>Export operations (CSV)</button></section>
<section class="panel stack"><h2>Where your data lives</h2><div><div class="kv"><span>Storage</span><span id="where">${where}</span></div><div class="kv"><span>Records</span><span>${plural(state.tx.length, 'operation')}, ${plural(state.goals.length, 'goal')}</span></div>${ui.persisted != null ? `<div class="kv"><span>Protected from cleanup</span><span>${ui.persisted ? 'Yes' : 'Not guaranteed'}</span></div>` : ''}<div class="kv"><span>Sent to servers</span><span>Nothing</span></div></div><p class="dim">${advice}</p>
<p class="dim">No accounts, no analytics, no trackers. Hide Balance masks figures on screen only; it does not lock the app.</p></section>
<section class="panel stack"><h2>Start over</h2>${sampleOn() || state.tx.length ? '' : '<button type="button" class="btn" data-act="sample">Load sample data</button>'}<button type="button" class="btn danger" data-act="erase">Erase everything</button></section></div>`;
}
