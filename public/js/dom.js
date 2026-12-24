const SVG = new Set(['svg', 'g', 'path', 'rect', 'circle', 'line', 'text', 'defs', 'clipPath']);

/** Build an element. Strings become text nodes, so data can never inject markup. */
export function h(tag, attributes = {}, ...children) {
  const element = SVG.has(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return element;
}

/** Replace an element's contents, skipping absent parts (the DOM itself would print "null"). */
export function fill(target, ...children) {
  target.replaceChildren(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
}

const remembered = new Map();

/** A value that glows for a moment when it differs from the last one shown under the same key. */
export function ember(key, text, attributes = {}) {
  const changed = remembered.has(key) && remembered.get(key) !== text;
  remembered.set(key, text);
  return h('span', { ...attributes, class: `${attributes.class ?? ''}${changed ? ' kindled' : ''}` }, text);
}

const tooltip = document.getElementById('tooltip');

export function showTip(x, y, title, rows) {
  tooltip.replaceChildren(h('strong', {}, title), ...rows.map(([name, value]) => h('div', {}, h('span', {}, name), h('b', {}, value))));
  tooltip.hidden = false;
  const box = tooltip.getBoundingClientRect();
  tooltip.style.left = `${Math.max(8, Math.min(x + 14, innerWidth - box.width - 8))}px`;
  tooltip.style.top = `${y + 14 + box.height > innerHeight ? Math.max(8, y - box.height - 10) : y + 14}px`;
}

export function hideTip() {
  tooltip.hidden = true;
}

/** Tooltip on hover and on keyboard focus alike. */
export const tipOn = (title, rows) => ({
  tabindex: 0,
  'aria-label': `${title}: ${rows.map((r) => r.join(' ')).join(', ')}`,
  onpointermove: (e) => showTip(e.clientX, e.clientY, title, rows),
  onpointerleave: hideTip,
  onfocus: (e) => {
    if (!e.target.matches(':focus-visible')) return;
    const box = e.target.getBoundingClientRect();
    showTip(box.x + box.width / 2, box.y + box.height / 2, title, rows);
  },
  onblur: hideTip,
});
