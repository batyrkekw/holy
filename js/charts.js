// One column chart, drawn as SVG at its real width, with a pointer/keyboard tooltip and a table twin.
import { compact, esc } from './util.js';

const ro = new ResizeObserver(es => { for (const e of es) e.target._draw?.(); });
const live = new Set();
export function clearCharts() { for (const h of live) ro.unobserve(h); live.clear(); }

const nice = max => { // clean tick step in whole tenge
  const raw = Math.max(max / 100, 4) / 3, m = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map(k => k * m).find(s => s >= raw) * 100;
};

/** spec: { keys, series:[{name,color,values}], axis(i)->label|'' , title(i), fmt, ref:{value,label} } */
export function columns(host, spec) {
  const { keys, series } = spec, tip = host.querySelector('.tip'), svg = host.querySelector('svg');
  let sel = -1, geo = null;
  const draw = () => {
    const W = host.clientWidth, H = 190; if (!W) return;
    const max = Math.max(1, ...series.flatMap(s => s.values), spec.ref?.value || 0), step = nice(max), n = Math.ceil(max / step) || 1, Y = n * step;
    const l = 46, r = 4, t = 14, b = 24, pw = W - l - r, ph = H - t - b, band = pw / keys.length;
    const y = v => t + ph - (v / Y) * ph;
    const gap = series.length > 1 ? 2 : 0, bw = Math.min(24, Math.max(2, (band * 0.66 - gap * (series.length - 1)) / series.length)), gw = bw * series.length + gap * (series.length - 1);
    let s = '';
    for (let i = 0; i <= n; i++) s += `<path d="M${l} ${y(i * step)}H${W - r}" class="grid"/><text x="${l - 8}" y="${y(i * step) + 4}" text-anchor="end">${compact(i * step)}</text>`;
    keys.forEach((_, i) => {
      const x0 = l + band * i;
      if (i === sel) s += `<rect x="${x0}" y="${t}" width="${band}" height="${ph}" class="hit"/>`;
      series.forEach((se, j) => {
        const v = se.values[i]; if (v <= 0) return;
        const x = x0 + (band - gw) / 2 + j * (bw + gap), h = Math.max(2, (v / Y) * ph), q = Math.min(4, bw / 2, h);
        s += `<path d="M${x} ${t + ph}v${-(h - q)}q0 ${-q} ${q} ${-q}h${bw - 2 * q}q${q} 0 ${q} ${q}v${h - q}z" fill="${se.color}"/>`;
      });
      const lab = spec.axis(i, W), mid = x0 + band / 2, edge = lab && mid + lab.length * 3.6 > W; // keep the last label inside
      if (lab) s += `<text x="${edge ? W - 1 : mid}" y="${H - 6}" text-anchor="${edge ? 'end' : 'middle'}">${esc(lab)}</text>`;
    });
    if (spec.ref?.value > 0) { const yy = y(spec.ref.value); s += `<path d="M${l} ${yy}H${W - r}" class="ref"/><text x="${W - r}" y="${yy - 5}" text-anchor="end" class="reft">${esc(spec.ref.label)}</text>`; }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H); svg.innerHTML = s;
    geo = { l, band, W };
  };
  const pick = i => {
    if (i === sel) return; sel = i; draw();
    if (i < 0) { tip.hidden = true; return; }
    tip.innerHTML = `<b>${esc(spec.title(i))}</b>${series.map(s => `<span><i style="background:${s.color}"></i>${series.length > 1 ? esc(s.name) + ' ' : ''}${esc(spec.fmt(s.values[i]))}</span>`).join('')}`;
    tip.hidden = false;
    const cx = geo.l + geo.band * (i + 0.5), w = tip.offsetWidth;
    tip.style.left = `${Math.max(0, Math.min(geo.W - w, cx - w / 2))}px`;
  };
  const at = e => { const i = Math.floor((e.clientX - svg.getBoundingClientRect().left - geo.l) / geo.band); pick(i >= 0 && i < keys.length ? i : -1); };
  svg.onpointermove = at; svg.onpointerdown = at;
  svg.onpointerleave = e => { if (e.pointerType === 'mouse') pick(-1); };
  svg.onblur = () => pick(-1);
  svg.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); pick(Math.max(0, Math.min(keys.length - 1, sel < 0 ? keys.length - 1 : sel + d))); } else if (e.key === 'Escape') pick(-1); };
  host._draw = draw; ro.observe(host); live.add(host); draw();
}
/** Markup for a chart plus its table view. */
export function chartBox(id, label, spec) {
  const legend = spec.series.length > 1 ? `<div class="legend">${spec.series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return `${legend}<div class="chart" id="${id}"><svg tabindex="0" role="img" aria-label="${esc(label)}. Use left and right arrow keys to read values."></svg><div class="tip" role="status" hidden></div></div>
<details class="astable"><summary>Show as table</summary><table><thead><tr><th>Period</th>${spec.series.map(s => `<th>${esc(s.name)}</th>`).join('')}</tr></thead><tbody>${spec.keys.map((_, i) => `<tr><td>${esc(spec.title(i))}</td>${spec.series.map(s => `<td>${esc(spec.fmt(s.values[i]))}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
}
