// Invented operations for looking around. Tagged 'sample': left out of backups, imports and bank status.
import { addDays, addMonths, daysInMonth, monthOf, todayISO, uid } from './util.js';

export function makeSample() {
  const today = todayISO(), cur = monthOf(today), tx = [], now = Date.now();
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const add = (date, type, category, title, sum, x = {}) => { if (date <= today) tx.push({ id: uid(), type, amount: Math.round(sum) * 100, title, category, date, note: '', source: 'sample', createdAt: now - tx.length, updatedAt: now, ...x }); };
  const goals = [{ id: uid(), name: 'New MacBook', target: 90000000, base: 20000000, deadline: addDays(today, 150), entries: [], createdAt: now, sample: true }, { id: uid(), name: 'Emergency Fund', target: 60000000, base: 52000000, deadline: '', entries: [], createdAt: now, sample: true }];
  const daily = [['Food', 'Groceries', 9000], ['Food', 'Coffee', 1600], ['Transport', 'Taxi', 1900], ['Food', 'Lunch', 3200], ['Shopping', 'Household goods', 11000], ['Entertainment', 'Cinema', 6500], ['Health', 'Pharmacy', 5200], ['Transport', 'Bus card', 2000], ['Education', 'Book', 7400], ['Other', 'Repairs', 8000]];
  for (let k = 5; k >= 0; k--) {
    const ym = addMonths(cur, -k), d = n => `${ym}-${String(Math.min(n, daysInMonth(ym))).padStart(2, '0')}`;
    add(d(1), 'income', 'Salary', 'Salary', 420000); if (k % 2) add(d(14), 'income', 'Freelance', 'Side project', 85000);
    add(d(2), 'transfer', '', 'New MacBook', 60000, { dir: 'out', goalId: goals[0].id }); add(d(3), 'expense', 'Subscriptions', 'Mobile plan', 6990); add(d(9), 'expense', 'Subscriptions', 'Music', 2590); add(d(5), 'expense', 'Education', 'Language course', 32000);
    for (let n = 1; n <= daysInMonth(ym); n++) for (let j = 0; j < 2; j++) if (rnd() < 0.62) { const [c, t, s] = daily[Math.floor(rnd() ** 1.7 * daily.length)]; add(d(n), 'expense', c, t, Math.round(s * (0.6 + rnd() * 0.9) / 10) * 10); }
  }
  return { tx, goals };
}
