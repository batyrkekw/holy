import { clockSeconds, compact, dayMonth } from './format.js';
import { h } from './dom.js';
import { renderHistory } from './history.js';
import { inscribeAll } from './lettering.js';
import {
  renderAlerts, renderCandle, renderChronicle, renderLimits, renderOrganization, renderResets, renderStatus, renderTiles,
} from './panels.js';
import { renderRose } from './rose.js';
import { RUNES } from './runes.js';

const POLL = 5_000;
const SPANS = { session: 'this session', today: 'today', week: 'last 7 days', month: 'last 30 days', all: 'all recorded' };
const BUTTONS = { session: 'Session', today: 'Today', week: '7 days', month: '30 days', all: 'All' };
const $ = (id) => document.getElementById(id);

let state = null;
let failure = null;
let span = localStorage.getItem('span');
if (!Object.hasOwn(SPANS, span ?? '')) span = 'today';
const drawn = {};

/** Redraw a part only when its inputs changed, so hover, focus and scroll survive polling. */
function draw(part, inputs, render) {
  const key = JSON.stringify(inputs);
  if (drawn[part] === key) return;
  drawn[part] = key;
  render();
}

function render() {
  const now = Date.now();
  $('updated').textContent = failure
    ? `The archive does not answer. ${state ? `Figures are from ${clockSeconds(state.now)}` : 'Start it with npm start'}`
    : `Last updated ${clockSeconds(state?.local.readAt)}`;
  $('updated').classList.toggle('failed', Boolean(failure));
  if (!state) return;

  const { local, limits, organization } = state;
  const stats = local.stats;
  const summary = stats?.spans[span] ?? null;
  const label = SPANS[span];
  const minute = Math.floor(now / 60_000);
  const second = Math.floor(now / 1_000);

  draw('alerts', [limits.windows, minute], () => renderAlerts($('alerts'), limits, now));
  draw('limits', [limits.windows, limits.status, limits.detail, minute], () => renderLimits($('limit-bars'), $('limits-note'), limits, now));
  draw('candles', limits.windows, () => {
    renderCandle($('candle-five'), 'five_hour', limits);
    renderCandle($('candle-seven'), 'seven_day', limits);
  });
  draw('resets', [limits.windows, second], () => renderResets($('resets'), limits, now));
  draw('rose', [span, summary?.hours, summary?.totals, new Date(now).getHours()], () => {
    const peak = renderRose($('rose'), summary, label, now);
    $('rose-note').textContent = !summary ? local.detail
      : `Each pane is an hour of the day. ${peak ? `The fullest holds ${compact(peak)} tokens` : 'None were spent'}`;
  });
  draw('tiles', [span, summary?.totals, limits.windows], () => renderTiles($('tiles'), summary, limits, label));
  draw('chronicle', [stats?.sessions, stats?.spans.today.totals, minute], () => renderChronicle($('chronicle'), stats, now));
  draw('history', [span, summary?.buckets, $('history').clientWidth], () => {
    $('history-note').textContent = summary
      ? `Claude Code on this machine, ${label}, per ${summary.unit}. Recorded since ${dayMonth(stats.firstAt)}`
      : local.detail;
    renderHistory($('history'), $('history-table'), summary);
  });
  draw('organization', { ...organization, readAt: 0 }, () => renderOrganization($('organization'), organization));
  draw('status', [state.service, limits, organization, local.status, local.detail, stats?.sessions[0]?.model].map((s) => (s?.readAt ? { ...s, readAt: 0 } : s)),
    () => renderStatus($('status'), state));
}

async function consult(path, options) {
  try {
    const response = await fetch(path, options);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state = await response.json();
    failure = null;
  } catch (err) {
    failure = err;
  }
  render();
}

function drawSpans() {
  $('spans').replaceChildren(...Object.entries(BUTTONS).map(([key, name]) => h('button', {
    type: 'button', 'aria-pressed': String(key === span),
    onclick: () => {
      span = key;
      localStorage.setItem('span', span);
      drawSpans();
      $('spans').querySelector('[aria-pressed=true]').focus();
      render();
    },
  }, name)));
}

$('refresh').addEventListener('click', async () => {
  $('refresh').disabled = true;
  document.body.classList.remove('rekindled');
  await consult('/api/refresh', { method: 'POST', headers: { 'x-archive': '1' } });
  $('refresh').disabled = false;
  if (!failure) requestAnimationFrame(() => document.body.classList.add('rekindled'));
});

inscribeAll();
document.querySelector('.rune-band').append(...RUNES.map((d) => h('svg', { viewBox: '-1 -1 12 18' }, h('path', { d }))));
drawSpans();
new ResizeObserver(render).observe($('history'));
await consult('/api/state');
setInterval(() => consult('/api/state'), POLL);
setInterval(render, 1_000);
