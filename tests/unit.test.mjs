import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from '../tools/stamp-sw.mjs';
import { parseAmount, plainMoney, addMonths, mondayOf, isISODate } from '../js/util.js';
import * as C from '../js/calc.js';
import * as I from '../js/import.js';
import { guessCategory } from '../js/categories.js';
import { cleanTx, cleanGoal } from '../js/store.js';
import { offlineStatus, adapters, connectionStatus } from '../js/bank.js';

const T = '2026-12-25';
const tx = (type, sum, date = T, x = {}) => ({ id: Math.random() + '', type, amount: sum * 100, date, title: 't', category: type === 'expense' ? 'Food' : type === 'income' ? 'Salary' : '', ...x });

test('amounts are read in every common notation', () => {
  const ok = { '1 500': 150000, '1 500,00 ₸': 150000, '- 1 500,50 ₸': -150050, '−700': -70000, '1,500.50': 150050, '1.500,50': 150050, '1,500': 150000, '15,5': 1550, '0,500': 50, '(500)': -50000, '+20000 KZT': 2000000, '1 234 567,89': 123456789, '1500.00': 150000, '1500.250': 150025, '1,234,567': 123456700 };
  for (const [k, v] of Object.entries(ok)) assert.equal(parseAmount(k), v, k);
  for (const k of ['', 'abc', '12 USD', '1.2.3,4,5', '-', '--5', '99999999999999999']) assert.equal(parseAmount(k), null, k);
});
test('money formatting', () => {
  assert.equal(plainMoney(123456750).replace(/\u00a0/g, ' '), '1 234 567,50 ₸');
  assert.equal(plainMoney(-5).replace(/\u00a0/g, ' '), '−0,05 ₸');
});
test('dates', () => {
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  assert.equal(isISODate('2026-02-30'), false);
});

test('balance, and transfers never count as income or expense', () => {
  const l = [tx('income', 1000), tx('expense', 300), tx('transfer', 200, T, { dir: 'out' }), tx('transfer', 50, T, { dir: 'in' }), tx('transfer', 999, T, { dir: 'neutral' })];
  assert.deepEqual(C.balances(l, 10000, T), { available: 65000, reserve: 15000 });
  const m = C.monthTotals(l, '2026-12', T);
  assert.deepEqual([m.income, m.expense, m.net], [100000, 30000, 70000]);
  assert.equal(C.daily(l, T, 7, T).reduce((a, b) => a + b.value, 0), 30000);
  assert.equal(C.byCategory(l, '2026-12-01', '2026-12-31', T).length, 1);
});
test('future operations wait for their day', () => {
  const l = [tx('expense', 100, '2026-12-26')];
  assert.equal(C.balances(l, 0, T).available, 0);
  assert.equal(C.balances(l, 0, '2026-12-26').available, -10000);
});
test('series cover days, weeks and months with zeros', () => {
  const l = [tx('expense', 5, '2026-12-21'), tx('expense', 7, '2026-12-20'), tx('expense', 9, '2026-11-30')];
  assert.deepEqual(C.weekly(l, T, 2, T).map(x => x.value), [700, 500]);
  assert.deepEqual(C.monthly(l, T, 3, T).map(x => x.value), [0, 900, 1200]);
  assert.equal(C.daily(l, T, 30, T).length, 30);
  assert.equal(C.averageDaily(l, '2026-12', T), 48);
  assert.equal(C.averageDaily(l, '2026-11', T), 30);
});
test('a running month is compared over the same days', () => {
  const l = [tx('expense', 10, '2026-12-05'), tx('expense', 20, '2026-11-05'), tx('expense', 99, '2026-11-28')];
  const c = C.compareMonths(l, '2026-12', '2026-11', T);
  assert.deepEqual([c.a, c.b, c.partial], [1000, 2000, 25]);
  assert.equal(C.compareMonths(l, '2026-11', '2026-10', T).a, 11900);
});
test('budgets: thresholds, and past months keep their own limits', () => {
  assert.deepEqual([74.9, 75, 90, 100, 130].map(C.level), [0, 75, 90, 100, 100]);
  const b = { '2026-10': { total: 10000, cats: { Food: 5000 } }, '2026-12': { total: 40000, cats: {} } };
  assert.equal(C.budgetFor(b, '2026-11').total, 10000);
  assert.equal(C.budgetFor(b, '2026-09').total, 0);
  const s = C.budgetStatus([tx('expense', 300), tx('transfer', 900, T, { dir: 'out' })], b, '2026-12', T);
  assert.equal(s.total.pct, 75);
  assert.equal(C.budgetAlerts(s).length, 1);
});
test('goals add base, entries and tagged transfers', () => {
  const g = { id: 'g', target: 100000, base: 10000, entries: [{ amount: 5000 }, { amount: -1000 }], deadline: '2027-01-25' };
  const s = C.goalStatus(g, [tx('transfer', 360, T, { dir: 'out', goalId: 'g' }), tx('transfer', 100, T, { dir: 'in', goalId: 'g' })], T);
  assert.equal(s.saved, 40000); assert.equal(s.pct, 40); assert.equal(s.daysLeft, 31); assert.ok(s.perMonth > 58000);
});

const STATEMENT = `АО «Kaspi Bank»
ВЫПИСКА по Kaspi Gold за период с 01.12.26 по 25.12.26
Доступно на 25.12.26 + 100 000,00 ₸
Дата Сумма Операция Детали
25.12.26 - 1 500,00 ₸ Покупка MAGNUM E-COMMERCE
24.12.26 + 350 000,00 ₸ Пополнение Зарплата
24.12.26 - 50 000,00 ₸ Перевод На Kaspi Депозит
23.12.26 - 7 000,00 ₸ Перевод Асель К.
22.12.26 - 2 600,00 ₸ Покупка SPOTIFY
(- 4,99 USD)
21.12.26 - 10 000,00 ₸ Снятие Банкомат
21.12.26 + 5 000,00 ₸ Пополнение С карты другого банка
20.12.26 нечитаемая строка`;
test('statement text: rows, signs, original currency, unread lines', () => {
  const r = I.readText(STATEMENT);
  assert.equal(r.kind, 'statement'); assert.equal(r.rows.length, 7); assert.equal(r.unread.length, 1);
  assert.equal(r.rows[4].note, '- 4,99 USD');
  const p = I.prepare(r.rows, []);
  assert.deepEqual(p.map(x => [x.type, x.dir || x.category]), [['expense', 'Food'], ['income', 'Salary'], ['transfer', 'out'], ['expense', 'Other'], ['expense', 'Subscriptions'], ['transfer', 'out'], ['transfer', 'in']]);
});
test('Kazakh and English statements', () => {
  const r = I.parseStatement('25.12.26 - 1 500,00 ₸ Зат сатып алу Small\n25.12.26 - 9,500.00 KZT Purchases Wolt\n25.12.26 + 100 ₸ Толықтыру Асель');
  assert.deepEqual(r.rows.map(x => [x.amount, x.op, x.title]), [[-150000, 'purchase', 'Small'], [-950000, 'purchase', 'Wolt'], [10000, 'topup', 'Асель']]);
});
test('duplicates: exact by count, possible by amount and nearby day', () => {
  const rows = I.parseStatement('25.12.26 - 500,00 ₸ Покупка Кофе\n25.12.26 - 500,00 ₸ Покупка Кофе\n24.12.26 - 900,00 ₸ Покупка GLOVO').rows;
  const first = I.prepare(rows, []);
  assert.deepEqual(first.map(x => [x.include, x.repeat]), [[true, false], [true, true], [true, false]]);
  const saved = [{ ...tx('expense', 500), title: 'renamed later', fp: first[0].fp }, tx('expense', 900, '2026-12-25', { title: 'dinner' })];
  assert.deepEqual(I.prepare(rows, saved).map(x => x.dup), ['exact', '', 'possible']);
});
test('earlier choices are remembered for the same merchant', () => {
  const [r] = I.prepare(I.parseStatement('25.12.26 - 500,00 ₸ Покупка TOO KRUG').rows, [tx('expense', 1, '2026-01-01', { title: 'too krug', category: 'Health' })]);
  assert.equal(r.category, 'Health');
});
test('CSV: delimiters, headers, debit/credit, month-first, foreign currency', () => {
  let r = I.readText('Счет;123\nДата;Описание;Сумма\n01.12.2026;"Кафе ""Ёлка""; центр";-1 200,50\n02.12.2026;Зарплата;300 000,00');
  assert.deepEqual(r.rows.map(x => [x.date, x.amount, x.title]), [['2026-12-01', -120050, 'Кафе "Ёлка"; центр'], ['2026-12-02', 30000000, 'Зарплата']]);
  r = I.readText('Date,Description,Debit,Credit\n2026-12-01,Shop,100.00,\n2026-12-02,Pay,,200.00');
  assert.deepEqual(r.rows.map(x => x.amount), [-10000, 20000]);
  r = I.readText('Date,Amount,Title\n12/25/2026,-5,a\n12/01/2026,-6,b');
  assert.deepEqual(r.rows.map(x => x.date), ['2026-12-25', '2026-12-01']);
  r = I.readText('Date,Amount,Currency,Title\n25.12.2026,-5,USD,a\n25.12.2026,-6,KZT,b');
  assert.equal(r.rows.length, 1); assert.equal(r.unread.length, 1);
  r = I.readText('Date,Amount,Title\n25.12.2026,5,a');
  assert.equal(r.ambiguous, true); assert.equal(r.rows[0].amount, -500);
  r = I.readText('hello world\nnothing here');
  assert.equal(r.rows.length, 0);
});
test('Windows-1251 files decode', () => assert.equal(I.decode(new Uint8Array([0xc4, 0xe0, 0xf2, 0xe0]).buffer), 'Дата'));
test('our CSV export reads back unchanged, and formulas are defused', () => {
  const l = [tx('expense', 12.5, T, { title: '=HYPERLINK("x")', category: 'Health', note: 'a, "b"' }), tx('income', 7, T, { title: 'Pay', category: 'Gifts' }), tx('transfer', 9, T, { title: 'Move', dir: 'neutral' })];
  const csv = I.toCSV(l); assert.ok(csv.includes(`"'=HYPERLINK`));
  const p = I.prepare(I.readText(csv.slice(1)).rows, []);
  assert.deepEqual(p.map(x => [x.type, x.dir, x.category, Math.abs(x.amount), x.title]), [['expense', undefined, 'Health', 1250, '=HYPERLINK("x")'], ['income', undefined, 'Gifts', 700, 'Pay'], ['transfer', 'neutral', '', 900, 'Move']]);
  assert.ok(I.prepare(I.readText(csv).rows, l).every(x => x.dup === 'exact'));
});
test('category rules work in Cyrillic and do not misfire', () => {
  const g = t => guessCategory('expense', t);
  assert.deepEqual(['АЗС 24', 'Кино', 'Yandex.Go', 'Аптека №5', 'Kaspi Магазин', 'MacBook case', 'Бардак', 'ONAY'].map(g), ['Transport', 'Entertainment', 'Transport', 'Health', 'Shopping', 'Other', 'Other', 'Transport']);
});
test('restored records are validated', () => {
  assert.equal(cleanTx({ type: 'expense', amount: -5, date: T }), null);
  assert.equal(cleanTx({ type: 'expense', amount: 5, date: '2026-13-01' }), null);
  assert.equal(cleanTx({ type: 'expense', amount: 5, date: T, category: '<img>' }).category, 'Other');
  assert.equal(cleanGoal({ name: 'x', target: 0 }), null);
});
test('connection status is honest', async () => {
  assert.equal(offlineStatus({ tx: [] }), 'none');
  assert.equal(offlineStatus({ tx: [{ source: 'sample' }] }), 'none');
  assert.equal(await connectionStatus({ tx: [{ source: 'import' }] }, adapters.kaspi), 'manual');
  assert.equal(await connectionStatus({ tx: [] }, { official: true, verify: async () => { throw 1; } }), 'none');
});
test('service worker matches the shipped files (npm run stamp)', () => assert.equal(readFileSync('sw.js', 'utf8'), build()));
