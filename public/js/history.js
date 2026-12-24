import { clock, compact, dayMonth, full, glance, monthYear } from './format.js';
import { h, hideTip, showTip } from './dom.js';

const PLOT = 78;
const LEFT = 48;
const RIGHT = 8;
const AXIS = 20;
const SERIES = [
  { key: 'input', name: 'Input' },
  { key: 'output', name: 'Output' },
];

const labelFor = {
  hour: (t) => clock(t),
  day: (t) => dayMonth(t),
  month: (t) => monthYear(t),
};

/** The smallest of 1, 2, 2.5, 5 × 10ⁿ that holds the value, so the axis ends on a clean number. */
export function niceCeiling(value) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((c) => c >= value);
}

/** A column with a rounded head and a square foot. */
function column(x, width, top, bottom) {
  const r = Math.min(4, width / 2, bottom - top);
  return `M${x} ${bottom}V${top + r}Q${x} ${top} ${x + r} ${top}H${x + width - r}Q${x + width} ${top} ${x + width} ${top + r}V${bottom}Z`;
}

/**
 * Input and output differ by orders of magnitude, so each has its own plot and scale over one
 * shared time axis, rather than two scales on one plot.
 */
export function renderHistory(target, tableTarget, summary) {
  if (!summary) {
    target.replaceChildren(h('p', { class: 'na' }, 'N/A'));
    tableTarget.replaceChildren();
    return;
  }
  const { buckets, unit } = summary;
  const label = labelFor[unit];
  const width = Math.max(260, target.clientWidth);
  const slot = (width - LEFT - RIGHT) / buckets.length;
  const bar = Math.max(1, Math.min(24, slot - 2));
  const every = Math.ceil(buckets.length / Math.max(2, Math.floor((width - LEFT) / 72)));

  const plots = SERIES.map(({ key, name }) => {
    const top = niceCeiling(Math.max(...buckets.map((b) => b[key])));
    const y = (value) => 6 + PLOT - (value / top) * PLOT;
    const svg = h('svg', { class: `plot ${key}`, width, height: PLOT + 8, role: 'img', 'aria-label': `${name} tokens per ${unit}. The table below holds every value.` },
      [0, top / 2, top].map((v) => [
        h('line', { class: v ? 'grid' : 'base', x1: LEFT, x2: width - RIGHT, y1: y(v), y2: y(v) }),
        h('text', { class: 'tick', x: LEFT - 7, y: y(v) + 4 }, glance(v)),
      ]).flat(),
      h('rect', { class: 'cursor', y: 0, width: slot, height: PLOT + 6, visibility: 'hidden' }),
      buckets.map((b, i) => (b[key]
        ? h('path', { class: 'bar', d: column(LEFT + i * slot + (slot - bar) / 2, bar, Math.min(y(b[key]), 6 + PLOT - 1.5), 6 + PLOT) })
        : null)));
    return h('figure', {}, h('figcaption', {}, h('i', { class: `key ${key}` }), `${name} tokens`), svg);
  });

  const axis = h('svg', { class: 'plot', width, height: AXIS, 'aria-hidden': 'true' },
    buckets.map((b, i) => (i % every ? null
      : h('text', { class: 'tick x', x: LEFT + (i + 0.5) * slot, y: 13 }, label(b.start)))));

  const cursors = plots.map((p) => p.querySelector('.cursor'));
  const area = h('div', {
    class: 'plots',
    onpointermove: (e) => {
      const i = Math.floor((e.clientX - area.getBoundingClientRect().x - LEFT) / slot);
      const b = buckets[i];
      if (!b) return leave();
      for (const c of cursors) {
        c.setAttribute('x', LEFT + i * slot);
        c.setAttribute('visibility', 'visible');
      }
      showTip(e.clientX, e.clientY, label(b.start), [['Input', full(b.input)], ['Output', full(b.output)], ['Requests', full(b.requests)]]);
    },
    onpointerleave: () => leave(),
  }, plots, axis);
  function leave() {
    hideTip();
    for (const c of cursors) c.setAttribute('visibility', 'hidden');
  }
  target.replaceChildren(area);

  const used = buckets.filter((b) => b.requests).reverse();
  tableTarget.replaceChildren(h('table', {},
    h('thead', {}, h('tr', {}, ['When', 'Input', 'Output', 'Total', 'Requests'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, used.map((b) => h('tr', {},
      h('th', { scope: 'row' }, unit === 'hour' ? `${dayMonth(b.start)}, ${clock(b.start)}` : label(b.start)),
      [b.input, b.output, b.total, b.requests].map((v) => h('td', { title: full(v) }, compact(v))))))));
}
