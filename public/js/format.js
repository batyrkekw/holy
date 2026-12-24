export const NA = 'N/A';

const whole = new Intl.NumberFormat('en-US');
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const brief = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 });
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const orNA = (format) => (value) => (value === null || value === undefined ? NA : format(value));

export const full = orNA((n) => whole.format(n));
export const compact = orNA((n) => (n < 10_000 ? whole.format(n) : short.format(n)));
/** At most five characters, for places with no room to spare. */
export const glance = orNA((n) => brief.format(n));
export const usd = orNA((n) => money.format(n));
export const percent = orNA((n) => `${Number(n.toFixed(1))}%`);

const local = (options) => orNA((time) => new Date(time).toLocaleString('en-GB', options));
export const clock = local({ hour: '2-digit', minute: '2-digit' });
export const clockSeconds = local({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const dayMonth = local({ day: 'numeric', month: 'short' });
export const monthYear = local({ month: 'short', year: 'numeric' });
export const moment = local({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** 5d 3h · 2h 14m · 14m 05s */
export function duration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86_400);
  const h = Math.floor(s / 3_600) % 24;
  const m = Math.floor(s / 60) % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m ${String(s % 60).padStart(2, '0')}s`;
}

export const ago = (time, now) => (now - time < 60_000 ? 'just now' : `${duration(now - time).replace(/ \d+s$/, '')} ago`);
