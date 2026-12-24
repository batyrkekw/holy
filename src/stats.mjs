/** Pure aggregation of ledger entries. Calendar boundaries use this machine's time zone. */

const HOUR = 3_600_000;
export const SPANS = ['session', 'today', 'week', 'month', 'all'];

const emptyTotals = () => ({ uncached: 0, cacheWrite: 0, cacheRead: 0, output: 0, requests: 0 });

function addTo(totals, e) {
  totals.uncached += e.i;
  totals.cacheWrite += e.w;
  totals.cacheRead += e.r;
  totals.output += e.o;
  totals.requests += 1;
}

/** Input is everything the model read: uncached + written to cache + read from cache. */
function finish(totals) {
  const input = totals.uncached + totals.cacheWrite + totals.cacheRead;
  const total = input + totals.output;
  return { ...totals, input, total, average: totals.requests ? Math.round(total / totals.requests) : null };
}

const startOfDay = (time, shift = 0) => {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + shift).getTime();
};
const startOfHour = (time) => new Date(time).setMinutes(0, 0, 0);
const startOfMonth = (time, shift = 0) => {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth() + shift, 1).getTime();
};

const UNITS = {
  hour: { floor: startOfHour, next: (t) => t + HOUR },
  day: { floor: startOfDay, next: (t) => startOfDay(t, 1) },
  month: { floor: startOfMonth, next: (t) => startOfMonth(t, 1) },
};

function unitFor(from, to) {
  if (to - from <= 48 * HOUR) return 'hour';
  return to - from <= 92 * 24 * HOUR ? 'day' : 'month';
}

function summarize(entries, from, to) {
  const unit = unitFor(from, to);
  const { floor, next } = UNITS[unit];
  const buckets = [];
  const index = new Map();
  for (let t = floor(from); t < to; t = next(t)) {
    index.set(t, buckets.length);
    buckets.push({ start: t, totals: emptyTotals() });
  }
  const totals = emptyTotals();
  const hours = Array(24).fill(0);
  const models = new Map();
  for (const e of entries) {
    addTo(totals, e);
    hours[new Date(e.t).getHours()] += e.i + e.w + e.r + e.o;
    if (!models.has(e.m)) models.set(e.m, emptyTotals());
    addTo(models.get(e.m), e);
    const at = index.get(floor(e.t));
    if (at !== undefined) addTo(buckets[at].totals, e);
  }
  return {
    from,
    unit,
    totals: finish(totals),
    hours,
    buckets: buckets.map((b) => ({ start: b.start, ...finish(b.totals) })),
    models: [...models]
      .map(([model, t]) => ({ model, ...finish(t) }))
      .sort((a, b) => b.total - a.total),
  };
}

/** Everything the interface shows about local tokens, or null while nothing is recorded. */
export function computeLocalStats(entries, now = Date.now(), sessionLimit = 6) {
  const all = [...entries].sort((a, b) => a.t - b.t);
  if (!all.length) return null;
  const end = now + 1;
  const last = all[all.length - 1];

  const sessions = new Map();
  for (const e of all) {
    let s = sessions.get(e.s);
    if (!s) sessions.set(e.s, (s = { id: e.s, startedAt: e.t, totals: emptyTotals() }));
    s.project = e.p;
    s.model = e.m;
    s.lastAt = e.t;
    addTo(s.totals, e);
  }
  const chronicle = [...sessions.values()]
    .sort((a, b) => b.lastAt - a.lastAt)
    .slice(0, sessionLimit)
    .map(({ totals, ...s }) => ({ ...s, ...finish(totals) }));

  const since = (from) => summarize(all.filter((e) => e.t >= from), from, end);
  const current = all.filter((e) => e.s === last.s);
  return {
    firstAt: all[0].t,
    lastAt: last.t,
    sessionCount: sessions.size,
    sessions: chronicle,
    spans: {
      session: summarize(current, current[0].t, end),
      today: since(startOfDay(now)),
      week: since(startOfDay(now, -6)),
      month: since(startOfDay(now, -29)),
      all: summarize(all, all[0].t, end),
    },
  };
}
