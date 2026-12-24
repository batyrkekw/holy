import { ago, clock, compact, duration, full, moment, NA, percent, usd } from './format.js';
import { ember, fill, h } from './dom.js';

export const WARN = 75;
export const DIRE = 90;
const LIMITS = {
  five_hour: { name: '5-hour window', short: '5-hour' },
  seven_day: { name: '7-day window', short: '7-day' },
  spend_limit: { name: 'Spend limit', short: 'spend' },
};

const level = (used) => (used === null || used === undefined ? 'unknown' : used >= DIRE ? 'dire' : used >= WARN ? 'warn' : 'calm');

/** Windows to show: both subscription windows always, the gateway spend limit only when reported. */
function shownWindows(limits) {
  return Object.entries(LIMITS)
    .map(([key, names]) => ({ key, ...names, data: limits.windows?.[key] ?? null }))
    .filter((w) => w.key !== 'spend_limit' || w.data);
}

export function renderAlerts(target, limits, now) {
  fill(target, ...shownWindows(limits)
    .filter((w) => ['warn', 'dire'].includes(level(w.data?.usedPercent)))
    .map((w) => h('p', { class: `alert ${level(w.data.usedPercent)}` },
      `${w.name}: ${percent(w.data.usedPercent)} used, ${percent(w.data.remainingPercent)} remains. Resets in ${duration(w.data.resetsAt - now)}.`)));
}

export function renderLimits(target, note, limits, now) {
  fill(target, ...shownWindows(limits).map(({ key, name, data }) => {
    const used = data?.usedPercent ?? null;
    const state = level(used);
    return h('div', { class: `limit ${state}` },
      h('div', { class: 'limit-head' }, h('h3', {}, name),
        ember(`used-${key}`, used === null ? NA : `${percent(used)} used`, { class: 'value' })),
      h('div', {
        class: 'vial', role: 'meter', 'aria-label': `${name} used`, 'aria-valuemin': 0, 'aria-valuemax': 100,
        'aria-valuenow': used ?? 0, 'aria-valuetext': used === null ? 'Not available' : `${percent(used)} used`,
      }, h('div', { class: 'vial-well' }, h('div', { class: 'vial-blood', style: `width:${Math.min(100, used ?? 0)}%` }), h('div', { class: 'vial-marks' }))),
      h('div', { class: 'limit-foot' },
        h('span', {}, data?.usedUsd != null ? `${usd(data.usedUsd)} of ${usd(data.limitUsd)}` : `${percent(data?.remainingPercent)} remains`),
        h('span', {}, data?.elapsed ? 'Window has reset' : data ? `read ${ago(data.observedAt, now)}` : '')));
  }));
  note.textContent = limits.status === 'ok'
    ? 'Anthropic reports percentages only, not token counts. Use on claude.ai counts too and shows here after the next Claude Code response.'
    : `${limits.detail}.`;
}

export function renderResets(target, limits, now) {
  fill(target, ...shownWindows(limits).map(({ name, data }) => {
    const live = data && !data.elapsed && data.resetsAt > now;
    return h('div', { class: 'reset' },
      h('h3', {}, name),
      h('span', { class: 'countdown' }, live ? duration(data.resetsAt - now) : NA),
      h('span', { class: 'at' }, live ? moment(data.resetsAt) : data ? 'Already reset. New time unknown until the next response' : 'Not reported yet'));
  }));
}

/** Candles burn down as the limit is spent: wax left = limit left. Unlit when unknown. */
export function renderCandle(target, key, limits) {
  const left = limits.windows?.[key]?.remainingPercent ?? null;
  const label = `${LIMITS[key].name}: ${left === null ? 'not available' : `${percent(left)} remains`}`;
  target.className = `candle ${left === null ? 'unlit' : level(100 - left)}`;
  target.setAttribute('aria-label', label);
  target.title = label;
  target.style.setProperty('--wax', `${14 + (left ?? 50) * 0.5}px`);
  if (!target.firstChild) {
    target.append(h('div', { class: 'flame' }), h('div', { class: 'wick' }), h('div', { class: 'wax' }), h('div', { class: 'holder' }));
  }
}

export function renderTiles(target, summary, limits, spanLabel) {
  const t = summary?.totals;
  const five = limits.windows?.five_hour;
  const tile = (key, name, value, notes, extra = '') => h('div', { class: `tile panel ${extra}` },
    h('h3', {}, name), ember(`${key}-${spanLabel}`, value, { class: 'figure' }), notes.map((n) => h('span', { class: 'tile-note' }, n)));
  const share = (part) => (t?.total ? `${percent((part / t.total) * 100)} of all tokens` : '');
  fill(
    target,
    tile('input', 'Input Tokens', full(t?.input), t ? [`${compact(t.uncached)} uncached`, `${compact(t.cacheWrite)} written to cache`, `${compact(t.cacheRead)} read from cache`] : [], 'input'),
    tile('output', 'Output Tokens', full(t?.output), t ? [share(t.output)] : [], 'output'),
    tile('total', 'Total Tokens', full(t?.total), t ? [spanLabel, `${full(t.requests)} requests`] : []),
    tile('remaining', 'Remaining Limit', percent(five?.remainingPercent),
      ['of the 5-hour subscription window', five?.elapsed ? 'Window has reset' : five ? `read at ${clock(five.observedAt)}` : 'Not reported yet'], level(five?.usedPercent)),
  );
}

export function renderChronicle(target, stats, now) {
  const session = stats?.sessions[0];
  const today = stats?.spans.today.totals;
  const row = (name, pick, format = full) => h('tr', {}, h('th', { scope: 'row' }, name),
    h('td', {}, ember(`s-${name}`, session ? format(pick(session)) : NA)), h('td', {}, ember(`d-${name}`, today ? format(pick(today)) : NA)));
  fill(
    target,
    h('p', { class: 'session-name' }, session ? h('b', {}, session.project) : NA,
      session ? h('span', {}, `begun ${moment(session.startedAt)}, last response ${ago(session.lastAt, now)}`) : null),
    h('table', { class: 'ledger' },
      h('thead', {}, h('tr', {}, h('td', {}), h('th', { scope: 'col' }, 'Session'), h('th', { scope: 'col' }, 'Today'))),
      h('tbody', {},
        row('Input', (s) => s.input, compact), row('Output', (s) => s.output, compact), row('Total', (s) => s.total, compact),
        row('Requests', (s) => s.requests), row('Tokens per request', (s) => s.average, compact))),
    stats && stats.sessions.length > 1 ? h('div', { class: 'earlier' }, h('h3', {}, 'Earlier sessions'),
      h('ul', {}, stats.sessions.slice(1, 5).map((s) => h('li', {}, h('span', { class: 'project' }, s.project), h('span', {}, moment(s.lastAt)), h('b', { title: full(s.total) }, compact(s.total)))))) : null,
  );
}

export function renderOrganization(target, api) {
  if (!api.month) {
    fill(target, h('p', { class: 'na' }, NA), h('p', { class: 'note' }, `${api.detail}.`));
    return;
  }
  const line = (name, data) => h('tr', {}, h('th', { scope: 'row' }, name),
    ['input', 'output', 'total'].map((k) => h('td', { title: full(data?.[k]) }, ember(`api-${name}-${k}`, compact(data?.[k])))));
  const perMinute = [['requests_per_minute', 'Req/min'], ['input_tokens_per_minute', 'In/min'], ['output_tokens_per_minute', 'Out/min']];
  fill(
    target,
    h('table', { class: 'ledger' },
      h('thead', {}, h('tr', {}, h('td', {}), ['Input', 'Output', 'Total'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, line('Today (UTC)', api.today), line('Past 30 days', api.month))),
    h('p', { class: 'cost' }, 'Cost, past 30 days', h('b', {}, usd(api.costUsd))),
    h('p', { class: 'note' }, `Tokens through ${moment(api.today?.through ?? api.month.through)}. Anthropic publishes them about 30 minutes late; cost ends at the last UTC midnight. Request counts are not in this report.`),
    api.rateLimits?.length ? h('details', {}, h('summary', {}, 'Configured rate limits'),
      h('div', { class: 'scroll', tabindex: 0 }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Models'), perMinute.map(([, n]) => h('th', { scope: 'col' }, n)))),
        h('tbody', {}, api.rateLimits.map((l) => h('tr', {}, h('th', { scope: 'row' }, l.name), perMinute.map(([k]) => h('td', {}, compact(l.limits[k]))))))))) : null,
  );
}

const WORDS = {
  ok: ['good', 'Active'], partial: ['warn', 'Partial'], waiting: ['idle', 'Waiting'], pending: ['idle', 'Waiting'],
  unconfigured: ['idle', 'Not set up'], absent: ['idle', 'Not found'], error: ['bad', 'Failed'],
};
const SERVICE_WORDS = {
  operational: ['good', 'Operational'], degraded_performance: ['warn', 'Degraded'], partial_outage: ['warn', 'Partial outage'],
  major_outage: ['bad', 'Major outage'], under_maintenance: ['warn', 'Maintenance'],
};

export function renderStatus(target, state) {
  const item = (name, [tone, word], detail) => h('li', { class: tone }, h('i', { class: 'seal' }), h('span', { class: 'name' }, name),
    h('span', { class: 'word' }, word), detail ? h('span', { class: 'detail' }, detail) : null);
  const { service, limits, local, organization } = state;
  const model = limits.model?.name ?? local.stats?.sessions[0]?.model;
  fill(
    target,
    h('div', {}, h('h3', {}, 'Claude services'), h('ul', { class: 'seals' },
      service.components?.length
        ? service.components.map((c) => item(c.name, service.status === 'error' ? ['idle', 'Unknown'] : SERVICE_WORDS[c.status] ?? ['warn', c.status]))
        : item('Claude services', ['idle', NA]),
      service.incidents?.map((i) => item(i.name, ['warn', i.status])),
      item('Last model used', ['idle', model ?? NA]),
      item('Limits per model', ['idle', NA], 'No documented source reports them. See /usage in Claude Code'))),
    h('div', {}, h('h3', {}, 'Archive sources'), h('ul', { class: 'seals' },
      item('Local transcripts', WORDS[local.status], local.detail),
      item('Subscription limits', WORDS[limits.status], limits.detail),
      item('API organization', WORDS[organization.status], organization.detail),
      item('Status page', WORDS[service.status], service.detail))));
}
