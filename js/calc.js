// Every figure on screen comes from these pure functions over saved operations.
import { addDays, addMonths, daysInMonth, mondayOf, monthOf, pct, todayISO } from './util.js';

/** Operations dated in the future are kept but do not count until their day comes. */
export const posted = (tx, today = todayISO()) => tx.filter(t => t.date <= today);

/** Signed effect of one operation on the available balance. */
export const effect = t =>
  t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : t.dir === 'in' ? t.amount : t.dir === 'out' ? -t.amount : 0;

export function balances(tx, opening = 0, today) {
  let available = opening, reserve = 0;
  for (const t of posted(tx, today)) {
    available += effect(t);
    if (t.type === 'transfer') reserve -= effect(t);
  }
  return { available, reserve };
}

/** Income, expense and net between two dates inclusive. Transfers are excluded. */
export function totals(tx, from, to, today) {
  let income = 0, expense = 0, count = 0;
  for (const t of posted(tx, today)) {
    if (t.date < from || t.date > to) continue;
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') { expense += t.amount; count++; }
  }
  return { income, expense, net: income - expense, count };
}
export const monthRange = ym => [`${ym}-01`, `${ym}-${daysInMonth(ym)}`];
export const monthTotals = (tx, ym, today) => totals(tx, ...monthRange(ym), today);

function bucket(tx, keys, keyOf, today) {
  const m = new Map(keys.map(k => [k, 0]));
  for (const t of posted(tx, today)) if (t.type === 'expense') { const k = keyOf(t.date); if (m.has(k)) m.set(k, m.get(k) + t.amount); }
  return keys.map(k => ({ key: k, value: m.get(k) }));
}
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i));
export const daily = (tx, end, n, today) => bucket(tx, seq(n, i => addDays(end, i - n + 1)), d => d, today);
export const weekly = (tx, end, n, today) => bucket(tx, seq(n, i => addDays(mondayOf(end), 7 * (i - n + 1))), mondayOf, today);
export const monthly = (tx, end, n, today) => bucket(tx, seq(n, i => addMonths(monthOf(end), i - n + 1)), monthOf, today);
export const flows = (tx, end, n, today) => seq(n, i => { const ym = addMonths(monthOf(end), i - n + 1); return { key: ym, ...monthTotals(tx, ym, today) }; });

export function byCategory(tx, from, to, today) {
  const m = new Map();
  for (const t of posted(tx, today)) if (t.type === 'expense' && t.date >= from && t.date <= to) m.set(t.category, (m.get(t.category) || 0) + t.amount);
  const sum = [...m.values()].reduce((a, b) => a + b, 0);
  return [...m].map(([category, value]) => ({ category, value, share: pct(value, sum) })).sort((a, b) => b.value - a.value);
}

/** Days of a month that have passed: today's day number now, the full length for past months. */
export const elapsedDays = (ym, today = todayISO()) => (ym === monthOf(today) ? +today.slice(8) : ym < monthOf(today) ? daysInMonth(ym) : 0);
export const averageDaily = (tx, ym, today = todayISO()) => { const d = elapsedDays(ym, today); return d ? Math.round(monthTotals(tx, ym, today).expense / d) : 0; };

/** Compare two months by category. A month still running is compared over the same number of days. */
export function compareMonths(tx, a, b, today = todayISO()) {
  const cur = monthOf(today);
  const span = a === cur || b === cur ? +today.slice(8) : 31;
  const range = ym => [`${ym}-01`, `${ym}-${String(Math.min(span, daysInMonth(ym))).padStart(2, '0')}`];
  const A = new Map(byCategory(tx, ...range(a), today).map(x => [x.category, x.value]));
  const B = new Map(byCategory(tx, ...range(b), today).map(x => [x.category, x.value]));
  const rows = [...new Set([...A.keys(), ...B.keys()])].map(c => ({ category: c, a: A.get(c) || 0, b: B.get(c) || 0 })).sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b));
  const sum = k => rows.reduce((s, r) => s + r[k], 0);
  return { rows, a: sum('a'), b: sum('b'), partial: span < 31 ? span : 0 };
}

/* ---------- budgets: { 'YYYY-MM': { total, cats } }, each entry valid from its month onward ---------- */
export function budgetFor(budgets, ym) {
  const k = Object.keys(budgets || {}).filter(x => x <= ym).sort().pop();
  return k ? budgets[k] : { total: 0, cats: {} };
}
export const level = p => (p >= 100 ? 100 : p >= 90 ? 90 : p >= 75 ? 75 : 0);
export function budgetStatus(tx, budgets, ym, today) {
  const b = budgetFor(budgets, ym);
  const spent = new Map(byCategory(tx, ...monthRange(ym), today).map(x => [x.category, x.value]));
  const all = [...spent.values()].reduce((a, c) => a + c, 0);
  const row = (name, limit, used) => { const p = pct(used, limit); return { name, limit, used, left: limit - used, pct: p, level: level(p) }; };
  const list = Object.entries(b.cats || {}).filter(([, l]) => l > 0).map(([c, l]) => row(c, l, spent.get(c) || 0)).sort((x, y) => y.pct - x.pct);
  return { total: b.total > 0 ? row('Whole month', b.total, all) : null, cats: list, spent: all };
}
export const budgetAlerts = s => [s.total, ...s.cats].filter(r => r && r.level).sort((a, b) => b.pct - a.pct);

/* ---------- goals: starting sum + direct entries + transfers tagged with the goal ---------- */
export function goalStatus(goal, tx, today = todayISO()) {
  let saved = goal.base || 0;
  for (const e of goal.entries || []) saved += e.amount;
  for (const t of posted(tx, today)) if (t.goalId === goal.id && t.type === 'transfer') saved -= effect(t);
  const p = pct(Math.max(0, saved), goal.target);
  const left = Math.max(0, goal.target - saved);
  let perMonth = 0, daysLeft = null;
  if (goal.deadline) {
    daysLeft = Math.round((Date.parse(goal.deadline) - Date.parse(today)) / 864e5);
    if (left && daysLeft > 0) perMonth = Math.ceil(left / Math.max(1, daysLeft / 30.44) / 100) * 100;
  }
  return { saved, pct: p, left, daysLeft, perMonth, done: saved >= goal.target };
}
