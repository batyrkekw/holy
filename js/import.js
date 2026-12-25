// Import assistant: reads bank statements (PDF text or pasted text) and CSV files,
// classifies each row, and marks duplicates. Pure functions: nothing here saves anything.
import { catOf, guessCategory, norm, EXPENSE, INCOME, TYPES } from './categories.js';
import { dayDiff, isISODate, parseAmount } from './util.js';

/* ---------- decoding ---------- */
export function decode(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1251').decode(b); }
}

/* ---------- dates ---------- */
export function parseDate(raw, monthFirst = false) {
  const s = String(raw ?? '').trim();
  let m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?=$|[T\s,])/.exec(s), y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4}|\d{2})(?=$|[T\s,])/.exec(s))) { [, d, mo, y] = m; if (monthFirst) [d, mo] = [mo, d]; if (y.length === 2) y = '20' + y; }
  else return null;
  const iso = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return isISODate(iso) ? iso : null;
}

/* ---------- operation words, as used in Russian, Kazakh and English statements ---------- */
const OPS = [
  ['purchase', /^(покупк[аи]|оплата|плат[её]ж[аи]?|(зат )?сатып алу|т[өо]лем|purchases?|payments?)(?=\s|$|[.,:;])/i],
  ['transfer', /^(перевод[ы]?|аударым(дар)?|аудару|transfers?)(?=\s|$|[.,:;])/i],
  ['topup', /^(пополнени[ея]|толы[қк]тыру|replenishments?|top[- ]?ups?|deposits?|зачислени[ея])(?=\s|$|[.,:;])/i],
  ['cash', /^(снятие|снятия|(қолма-қол )?ақша(ны)? алу|(cash )?withdrawals?)(?=\s|$|[.,:;])/i],
  ['misc', /^(разное|другое|басқа(лары)?|others?|miscellaneous)(?=\s|$|[.,:;])/i],
];
const opOf = s => { for (const [k, re] of OPS) { const m = re.exec(s); if (m) return [k, s.slice(m[0].length).trim()]; } return ['', s.trim()]; };
// Money that most likely stays with the same person.
const OWN = /депозит|deposit|другого банка|басқа банк|other bank|another bank|between (my|own)|own account|(?:^|\s)сво(й|его|им|ими|их|ему)(\s|$)|накоплен|savings/i;

/* ---------- statement text ---------- */
const LINE = /^(\d{1,2}[./]\d{1,2}[./]\d{2,4}|\d{4}-\d{2}-\d{2})(?:,?\s+\d{1,2}:\d{2}(?::\d{2})?)?\s+([+\-−–—]?\s*(?:\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d{1,3}(?:,\d{3})+|\d+)(?:[.,]\d{1,2})?)\s*(₸|KZT|тг\.?|тенге|〒)?(?=\s|$)\s*(.*)$/i;
const FOREIGN = /^(USD|EUR|RUB|GBP|CNY|TRY|AED|KGS|UZS|\$|€|₽|£|¥)(?=\s|$)/i;

export function parseStatement(text) {
  const rows = [], unread = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/[\t\u00a0\u202f]+/g, ' ').replace(/ {2,}/g, ' ').trim();
    if (!line) continue;
    const m = LINE.exec(line);
    if (m) {
      const date = parseDate(m[1]), amount = parseAmount(m[2]);
      if (date && amount && !FOREIGN.test(m[4])) {
        const [op, rest] = opOf(m[4]);
        rows.push({ date, amount, op, signed: /[+\-−–—]/.test(m[2]), title: (rest || m[4]).slice(0, 120), note: '' });
        continue;
      }
      unread.push(line);
    } else if (/^\(.*\)$/.test(line) && rows.length) rows[rows.length - 1].note = line.slice(1, -1).trim(); // original currency under the row
    else if (/^\d{1,2}[./]\d{1,2}[./]\d{2,4}\s/.test(line) && !/^\S+\s*[-–—]\s*\d{1,2}[./]\d{1,2}[./]\d/.test(line)) unread.push(line);
  }
  // A statement without signs: only the operation word tells direction.
  for (const r of rows) if (!r.signed) r.amount = (r.op === 'topup' ? 1 : -1) * Math.abs(r.amount);
  return { rows, unread };
}

/** Rebuild visual lines from pdf.js text items. */
export function linesFromItems(items) {
  const its = items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0, h: i.height || Math.abs(i.transform[3]) || 8 }));
  its.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const i of its) {
    const l = lines[lines.length - 1];
    if (l && Math.abs(l.y - i.y) < Math.min(l.h, i.h) * 0.5) l.items.push(i); else lines.push({ y: i.y, h: i.h, items: [i] });
  }
  return lines.map(l => {
    l.items.sort((a, b) => a.x - b.x);
    let out = '', end = null;
    for (const i of l.items) { if (end != null && i.x - end > i.h * 0.12) out += ' '; out += i.s; end = i.x + i.w; }
    return out;
  });
}

/* ---------- CSV ---------- */
export function parseCSV(text) {
  text = text.replace(/^\ufeff/, '').replace(/^sep=(.)\r?\n/i, '');
  const head = text.split(/\r?\n/).slice(0, 30).join('\n');
  const delim = [';', '\t', ',', '|'].map(d => {
    const n = split(head, d).map(r => r.length).filter(x => x > 1);
    const mode = n.sort((a, b) => n.filter(v => v === b).length - n.filter(v => v === a).length)[0] || 0;
    return { d, score: n.filter(v => v === mode).length * 10 + mode };
  }).sort((a, b) => b.score - a.score)[0].d;
  return split(text, delim).filter(r => r.some(c => c.trim()));
}
function split(t, d) {
  const out = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { q = true; cell = ''; }
    else if (c === d) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}

export const FIELDS = { date: 'Date', amount: 'Amount', debit: 'Money out', credit: 'Money in', title: 'Title', op: 'Operation', type: 'Type', dir: 'Direction', category: 'Category', note: 'Comment', currency: 'Currency' };
const SYN = {
  date: /^(дата|күні|date|transaction date|posting date|booking date|дата операции|дата проводки|дата и время)/,
  debit: /^(расход|списани|дебет|debit|withdrawal|money out|paid out|шығыс)/,
  credit: /^(приход|поступлени|кредит|credit|money in|paid in|кіріс|зачислени)/,
  currency: /^(валюта|currency|ccy)/,
  amount: /^(сумма|amount|сома|sum|value)/,
  type: /^(type|тип$)/,
  dir: /^direction/,
  op: /^(операция|operation|вид операции|тип операции|transaction type|операция түрі)/,
  category: /^(категория|category|санат)/,
  title: /^(детали|details|описание|description|назначение|title|name|название|merchant|получатель|payee|контрагент|толығырақ|memo|наименование)/,
  note: /^(комментарий|comment|note|примечание|reference)/,
};
const cellText = r => (r ?? '').trim();

export function detectMapping(table) {
  let best = null;
  for (let i = 0; i < Math.min(30, table.length); i++) {
    const cols = {};
    table[i].forEach((c, j) => { const s = cellText(c).toLowerCase(); if (s) for (const k in SYN) if (cols[k] == null && SYN[k].test(s)) { cols[k] = j; break; } });
    if (cols.date != null && (cols.amount != null || cols.debit != null || cols.credit != null) && (!best || Object.keys(cols).length > Object.keys(best.cols).length)) best = { header: i, cols };
  }
  if (!best) { // no usable header: look at the values
    const w = Math.max(0, ...table.map(r => r.length)), body = table.slice(0, 60);
    const score = f => Array.from({ length: w }, (_, j) => body.filter(r => cellText(r[j]) && f(cellText(r[j]))).length);
    const top = (s, used) => { let b = -1; s.forEach((v, j) => { if (!used.includes(j) && v > 0 && (b < 0 || v > s[b])) b = j; }); return b; };
    const cols = {}, used = [];
    const put = (k, j) => { if (j >= 0) { cols[k] = j; used.push(j); } };
    put('date', top(score(s => parseDate(s) || parseDate(s, true)), used));
    put('amount', top(score(s => parseAmount(s) != null && !parseDate(s)), used));
    put('title', top(Array.from({ length: w }, (_, j) => body.reduce((n, r) => n + (/\p{L}/u.test(r[j] || '') ? cellText(r[j]).length : 0), 0)), used));
    best = { header: -1, cols };
  }
  return { ...best, unsigned: 'expense' };
}

export function rowsFromTable(table, map) {
  const { cols, header, unsigned } = map, get = (r, k) => (cols[k] == null ? '' : cellText(r[cols[k]]));
  const rows = [], unread = [];
  if (cols.date == null || (cols.amount == null && cols.debit == null && cols.credit == null)) return { rows, unread, incomplete: true, ambiguous: false };
  const body = table.slice(header + 1);
  const dates = body.map(r => get(r, 'date'));
  // 03/25/2026 can only be month-first; without such proof, day-first as in Kazakhstan.
  const monthFirst = !dates.some(d => /^(1[3-9]|2\d|3[01])[-./]/.test(d) && !/^\d{4}/.test(d)) && dates.some(d => /^\d{1,2}[-./](1[3-9]|2\d|3[01])[-./]/.test(d));
  let neg = false, known = false;
  for (const r of body) {
    const date = parseDate(get(r, 'date'), monthFirst);
    let amount = cols.amount != null ? parseAmount(get(r, 'amount')) : null;
    if (amount == null) { const c = parseAmount(get(r, 'credit')), d = parseAmount(get(r, 'debit')); if (c || d) { amount = Math.abs(c || 0) - Math.abs(d || 0); known = true; } }
    const cur = get(r, 'currency');
    if (!date || !amount || (cur && !/^(KZT|₸|тенге|тг|398)/i.test(cur))) { unread.push(r.join(' | ')); continue; }
    if (amount < 0) neg = true;
    const [op1] = opOf(get(r, 'op')), t0 = get(r, 'title').replace(/^'(?=[=+\-@])/, '');
    const [op2, rest] = op1 ? [op1, t0] : opOf(t0);
    const type = TYPES.includes(get(r, 'type').toLowerCase()) ? get(r, 'type').toLowerCase() : '';
    rows.push({ date, amount, op: op2, title: (rest || t0 || get(r, 'op') || 'Untitled').slice(0, 120), note: get(r, 'note').slice(0, 500), category: get(r, 'category'), type, dir: get(r, 'dir').toLowerCase() });
  }
  // With no minus anywhere, direction comes from the type or operation word, else from the user's choice.
  let ambiguous = false;
  if (!neg && !known) for (const r of rows) {
    const a = Math.abs(r.amount);
    if (r.type) r.amount = r.type === 'income' || r.dir === 'in' ? a : -a;
    else if (r.op && r.op !== 'misc') r.amount = r.op === 'topup' ? a : -a;
    else { ambiguous = true; r.amount = unsigned === 'income' ? a : -a; }
  }
  return { rows, unread, incomplete: false, ambiguous };
}

/* ---------- classification and duplicates ---------- */
export const fingerprint = (date, signed, title) => `${date}|${signed}|${norm(title)}`;
const signedOf = t => (t.type === 'income' || (t.type === 'transfer' && t.dir === 'in') ? t.amount : -t.amount);

/** Remember how the user filed the same title before. */
export function learn(existing) {
  const m = new Map();
  for (const t of [...existing].sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0))) {
    const k = (signedOf(t) < 0 ? '-' : '+') + norm(t.srcTitle || t.title);
    m.set(k, { type: t.type, dir: t.dir, category: t.category });
  }
  return m;
}

export function classify(row, learned) {
  const text = `${row.title} ${row.note || ''}`, plus = row.amount > 0;
  if (row.type) {
    const listed = (row.type === 'income' ? INCOME : EXPENSE).includes(row.category);
    return { type: row.type, dir: row.type === 'transfer' ? (['in', 'out', 'neutral'].includes(row.dir) ? row.dir : plus ? 'in' : 'out') : undefined, category: listed ? row.category : guessCategory(row.type, text) };
  }
  const known = learned?.get((plus ? '+' : '-') + norm(row.title));
  if (known) return { ...known, category: catOf(known.type, known.category) };
  if (row.op === 'cash' || (row.op !== 'purchase' && OWN.test(text))) return { type: 'transfer', dir: plus ? 'in' : 'out', category: '' };
  const type = plus ? 'income' : 'expense';
  if (plus && row.op === 'purchase') return { type, category: 'Refund' };
  if ((plus ? INCOME : EXPENSE).includes(row.category)) return { type, category: row.category };
  return { type, category: row.op === 'transfer' ? catOf(type, '') : guessCategory(type, text) };
}

export function prepare(rows, existing) {
  const learned = learn(existing);
  const pool = existing.map(t => ({ t, fp: t.fp || fingerprint(t.date, signedOf(t), t.title), used: false }));
  const byFp = new Map();
  for (const p of pool) byFp.has(p.fp) ? byFp.get(p.fp).push(p) : byFp.set(p.fp, [p]);
  const seen = new Set();
  const out = rows.map((r, i) => {
    const fp = fingerprint(r.date, r.amount, r.title);
    const repeat = seen.has(fp); seen.add(fp);
    const hit = byFp.get(fp)?.find(p => !p.used);
    if (hit) hit.used = true;
    return { i, ...r, ...classify(r, learned), fp, dup: hit ? 'exact' : '', repeat, include: !hit };
  });
  // Same amount within a day of something already recorded: probably the same purchase, typed by hand.
  const byAmt = new Map();
  for (const p of pool) if (!p.used) { const k = signedOf(p.t); byAmt.has(k) ? byAmt.get(k).push(p) : byAmt.set(k, [p]); }
  for (const r of out) if (!r.dup) {
    const hit = byAmt.get(r.amount)?.find(p => !p.used && Math.abs(dayDiff(p.t.date, r.date)) <= 1);
    if (hit) { hit.used = true; r.dup = 'possible'; r.dupOf = hit.t.title; r.include = false; }
  }
  return out;
}

/** Decide how to read a text file or pasted text. */
export function readText(text) {
  const st = parseStatement(text);
  const table = parseCSV(text), map = detectMapping(table);
  const t = rowsFromTable(table, map);
  if (st.rows.length && st.rows.length >= t.rows.length) return { kind: 'statement', ...st };
  return { kind: 'table', table, map, ...t };
}

/* ---------- CSV export ---------- */
export function toCSV(tx) {
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",;\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = 'Date,Type,Direction,Amount,Currency,Title,Category,Comment';
  const body = [...tx].sort((a, b) => (a.date < b.date ? -1 : 1)).map(t =>
    [t.date, t.type, t.dir || '', (signedOf(t) / 100).toFixed(2), 'KZT', q(t.title), q(t.category), q(t.note)].join(','));
  return '\ufeff' + [head, ...body].join('\r\n') + '\r\n';
}
