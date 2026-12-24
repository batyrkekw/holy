import { full, glance } from './format.js';
import { ember, h, tipOn } from './dom.js';
import { RUNES } from './runes.js';

const INNER = 106;
const TIP = 204;
const PANE = `M-11 -${INNER}L-19.5 -174Q-19 -190 0 -${TIP}Q19 -190 19.5 -174L11 -${INNER}Q0 -${INNER - 5} -11 -${INNER}Z`;

const two = (n) => String(n).padStart(2, '0');

/**
 * The rose window: 24 panes, one per hour of the day, filled outward in proportion to the tokens
 * spent in that hour. The fullest pane reaches the tip.
 */
export function renderRose(target, summary, spanLabel, now) {
  const hours = summary?.hours ?? Array(24).fill(0);
  const peak = Math.max(...hours);
  const currentHour = new Date(now).getHours();

  const panes = hours.map((tokens, hour) => {
    const reach = peak ? (tokens / peak) * (TIP - INNER) : 0;
    const height = tokens ? Math.max(3, reach) : 0;
    const label = `${two(hour)}:00 to ${two((hour + 1) % 24)}:00`;
    return h('g', {
      class: `pane${hour === currentHour ? ' now' : ''}`,
      transform: `rotate(${hour * 15 + 7.5})`,
      role: 'img',
      ...tipOn(label, [['Tokens', summary ? full(tokens) : 'N/A']]),
    },
    h('path', { class: 'glass', d: PANE }),
    height ? h('g', { 'clip-path': 'url(#pane)' },
      h('rect', { class: 'blood', x: -20, width: 40, y: -INNER - height, height: height + 6 }),
      h('rect', { class: 'meniscus', x: -20, width: 40, y: -INNER - height, height: 2 })) : null,
    h('path', { class: 'lead', d: PANE }),
    h('path', { class: 'rune', d: RUNES[hour], transform: 'translate(-4.5 -227) scale(.9)' }));
  });

  const quarters = [0, 6, 12, 18].map((hour) => {
    const angle = (hour * 15 * Math.PI) / 180;
    return h('text', { class: 'hour', x: 246 * Math.sin(angle), y: -246 * Math.cos(angle) + 4 }, `${hour}h`);
  });

  target.replaceChildren(
    h('div', { class: 'rose' },
      h('svg', { viewBox: '-262 -262 524 524', role: 'group', 'aria-label': 'Tokens by hour of the day' },
        h('defs', {}, h('clipPath', { id: 'pane' }, h('path', { d: PANE }))),
        h('circle', { class: 'ring', r: 234 }), h('circle', { class: 'ring thin', r: 210 }),
        h('circle', { class: 'ring', r: 100 }), h('circle', { class: 'ring thin', r: 94 }),
        panes, quarters),
      h('div', { class: 'heart' },
        ember(`rose-${spanLabel}`, glance(summary?.totals.total), { class: 'figure', title: full(summary?.totals.total) }),
        h('span', { class: 'unit' }, 'tokens'),
        h('span', { class: 'when' }, spanLabel))),
  );
  return peak;
}
