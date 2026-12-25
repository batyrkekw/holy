// Small pure helpers: text safety, local dates, money kept as integer tiyn (1 ₸ = 100 tiyn).

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const uid = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 12);

/* ---------- dates: always local calendar days as YYYY-MM-DD ---------- */
const p2 = n => String(n).padStart(2, '0');
export const toISO = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const todayISO = () => toISO(new Date());
export const fromISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
export const addDays = (iso, n) => { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
export const dayDiff = (a, b) => Math.round((fromISO(b) - fromISO(a)) / 864e5);
export const monthOf = iso => iso.slice(0, 7);
export const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); return toISO(new Date(y, m - 1 + n, 1)).slice(0, 7); };
export const daysInMonth = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const mondayOf = iso => addDays(iso, -((fromISO(iso).getDay() + 6) % 7));
export const isISODate = s => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const y = +s.slice(0, 4);
  return y >= 1990 && y <= 2200 && toISO(fromISO(s)) === s;
};

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const fmtDay = (iso, year = false) => { const d = fromISO(iso); return `${d.getDate()} ${MON[d.getMonth()]}${year ? ' ' + d.getFullYear() : ''}`; };
export const fmtDow = iso => DOW[fromISO(iso).getDay()];
export const fmtMonth = ym => { const [y, m] = ym.split('-').map(Number); return `${MONTH[m - 1]} ${y}`; };
export const fmtMonthShort = ym => MON[+ym.slice(5, 7) - 1];
export const fmtHeading = iso => {
  const t = todayISO();
  if (iso === t) return 'Today';
  if (iso === addDays(t, -1)) return 'Yesterday';
  return `${fmtDow(iso)}, ${fmtDay(iso, iso.slice(0, 4) !== t.slice(0, 4))}`;
};

/* ---------- money ---------- */
export const MAX_AMOUNT = 1e14; // 1 trillion ₸ in tiyn; far inside safe integers
const NB = '\u00a0';
const group = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NB);
let hidden = false;
export const setHidden = v => { hidden = !!v; };
export const isHidden = () => hidden;

/** Format tiyn as "1 234,50 ₸". sign: 'auto' shows − only; 'always' shows + too. */
export function money(t, { sign = 'auto' } = {}) {
  if (hidden) return `••••${NB}₸`;
  return plainMoney(t, sign);
}
export function plainMoney(t, sign = 'auto') {
  t = Math.round(t);
  const a = Math.abs(t), k = a % 100;
  const s = t < 0 ? '−' : sign === 'always' && t > 0 ? '+' : '';
  return `${s}${group(Math.floor(a / 100))}${k ? ',' + p2(k) : ''}${NB}₸`;
}
/** Compact axis label: 12K, 1.5M. */
export function compact(t) {
  if (hidden) return '';
  const v = t / 100, a = Math.abs(v);
  const f = (x, u) => `${+x.toFixed(x < 10 ? 1 : 0)}${u}`;
  return a >= 1e9 ? f(v / 1e9, 'B') : a >= 1e6 ? f(v / 1e6, 'M') : a >= 1e4 ? f(v / 1e3, 'K') : group(Math.round(v));
}
/** Value for an amount input: "1234,5" style without grouping. */
export const inputMoney = t => (t == null ? '' : String(t / 100));

/**
 * Parse a human or bank amount into signed tiyn, or null.
 * Accepts "1 500", "1 500,00 ₸", "- 1 500,00", "1,500.50", "(500)", "+20000 KZT".
 */
export function parseAmount(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw * 100) : null;
  let s = String(raw ?? '').replace(/[\s\u00a0\u2000-\u200b\u202f\ufeff']/g, '').replace(/[−–—]/g, '-');
  s = s.replace(/₸|KZT|тенге|тг\.?|tg/gi, '');
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  const m = /^([+-]?)([\d.,]+)([+-]?)$/.exec(s);
  if (!m || (m[1] && m[3])) return null;
  if ((m[1] || m[3]) === '-') neg = true;
  let n = m[2];
  const dots = (n.match(/\./g) || []).length, commas = (n.match(/,/g) || []).length;
  let dec = null;
  if (dots && commas) {
    dec = n.lastIndexOf('.') > n.lastIndexOf(',') ? '.' : ',';
    if ((dec === '.' ? dots : commas) > 1) return null;
  } else if (dots + commas === 1) {
    const c = dots ? '.' : ',', tail = n.length - n.indexOf(c) - 1;
    // "1,500" is a thousands group; "0,500" or "15,5" is a fraction
    dec = tail === 3 && !/^0?[.,]/.test(n) && n.indexOf(c) <= 3 ? null : c;
  }
  const [int, frac = ''] = dec ? [n.slice(0, n.lastIndexOf(dec)), n.slice(n.lastIndexOf(dec) + 1)] : [n];
  const digits = int.replace(/[.,]/g, '');
  if (!/^\d*$/.test(digits) || !/^\d*$/.test(frac) || (!digits && !frac)) return null;
  const v = Math.round(Number(`${digits || 0}.${frac || 0}`) * 100);
  if (!Number.isFinite(v) || v > MAX_AMOUNT) return null;
  return neg ? -v : v;
}

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const pct = (a, b) => (b > 0 ? (a / b) * 100 : 0);
