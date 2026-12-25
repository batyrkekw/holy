// All drawing is inline SVG: icons, the vault behind the balance, and the goal chest.

const I = {
  // navigation
  treasury: '<path d="M4 11c0-4 3.5-6 8-6s8 2 8 6"/><path d="M4 11h16v8H4zM8.5 11v8M15.5 11v8"/><path d="M12 12.500v3"/><circle cx="12" cy="12.5" r="1.2"/>',
  history: '<path d="M7 4h11v12.500M7 4a2 2 0 0 0-2 2v2h4V6a2 2 0 0 0-2-2zM9 8v10a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-1.500h-9V18a2 2 0 0 1-2 2"/><path d="M12 8h3.500M12 11.500h3.5"/>',
  analytics: '<path d="M4 20h16M5.5 20v-6h3v6M10.5 20V9h3v11M15.5 20V5.500L17 4l1.5 1.500V20"/>',
  goals: '<path d="M12 3v11M9.5 14h5M12 14v3M12 3l1.2 2v9h-2.400V5zM8 14c0 1 .5 1.5 1.5 1.500h5c1 0 1.5-.5 1.5-1.5"/><circle cx="12" cy="18.5" r="1.5"/>',
  settings: '<circle cx="8" cy="8" r="4"/><circle cx="8" cy="8" r="1.2"/><path d="m11 11 8.5 8.500M16 16l2-2M18.5 18.500l1.8-1.8"/>',
  // expense categories
  Food: '<path d="M6.5 4h11c0 5-2 8-5.5 8s-5.5-3-5.5-8zM12 12v6M8.5 20h7c0-1.5-1.5-2-3.5-2s-3.5.5-3.5 2zM7 7.500h10"/>',
  Transport: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 4v6M12 14v6M4 12h6M14 12h6M6.3 6.300l4.2 4.200M13.5 13.500l4.2 4.200M17.7 6.300l-4.2 4.200M10.5 13.500l-4.2 4.2"/>',
  Shopping: '<path d="M9 8C6 10 4.5 13 4.5 16c0 3 2.5 4 7.5 4s7.5-1 7.5-4c0-3-1.5-6-4.5-8M8.5 8h7M9.5 8 8 4.500c1.5.8 2.5.8 4 0 1.5.8 2.5.8 4 0L14.5 8"/>',
  Entertainment: '<path d="M5 5c4.5 1.5 9.5 1.5 14 0 .5 8-1.5 13-7 15.500C6.5 18 4.5 13 5 5z"/><path d="M8 10c1-.8 2-.8 3 0M13 10c1-.8 2-.8 3 0M9 14c2 1.8 4 1.8 6 0"/>',
  Subscriptions: '<path d="M7 4h10M7 20h10M8 4c0 4 1 6 4 8-3 2-4 4-4 8M16 4c0 4-1 6-4 8 3 2 4 4 4 8M10 18c.5-1.5 1-2 2-2.5 1 .5 1.5 1 2 2.5"/>',
  Education: '<path d="M12 6.500C10 5 7.5 4.5 4.5 4.700V18c3-.2 5.5.3 7.5 1.8 2-1.5 4.5-2 7.5-1.800V4.700C16.5 4.5 14 5 12 6.500zM12 6.500v13.300M7 8.500l2.5.5M7 11.500l2.5.5M17 8.500l-2.5.5M17 11.500l-2.5.5"/>',
  Health: '<path d="M10 4h4M10.5 4v5C7.5 10 6 12.3 6 15c0 3.2 2.5 5 6 5s6-1.8 6-5c0-2.7-1.5-5-4.5-6V4M6.3 14c2-1 3.7 1 5.7 0s3.7-1 5.7 0"/>',
  Other: '<path d="M12 3l3.5 5.500L21 12l-5.5 3.500L12 21l-3.5-5.500L3 12l5.5-3.500z"/><circle cx="12" cy="12" r="1.5"/>',
  // money in, transfers
  income: '<path d="M4 17.500h16M4.5 14.5 4 7l4.5 3.500L12 5l3.5 5.500L20 7l-.5 7.500z"/><circle cx="12" cy="12" r="1"/>',
  transfer: '<path d="M4 9h13M14 5.5 17.5 9 14 12.500M20 15.500H7M10 12l-3.5 3.500L10 19"/>',
  // actions
  plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>', left: '<path d="m14.5 5-7 7 7 7"/>', right: '<path d="m9.5 5 7 7-7 7"/>',
  eye: '<path d="M2.5 12C5 7.8 8.2 6 12 6s7 1.8 9.5 6c-2.5 4.2-5.7 6-9.5 6s-7-1.8-9.5-6z"/><circle cx="12" cy="12" r="2.8"/>',
  shut: '<path d="M2.5 10.500c2.5 4 5.7 5.5 9.5 5.500s7-1.5 9.5-5.500M5 14l-1.5 2.500M9 15.700l-.8 2.800M15 15.700l.8 2.800M19 14l1.5 2.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>', warn: '<path d="M12 4 3 19.500h18zM12 10v4.500M12 16.800v.4"/>', check: '<path d="m5 12.5 4.5 4.500L19 7"/>',
  file: '<path d="M7 3.500h7l4 4v13H7zM14 3.500v4h4M12.5 11v6M10 14.500l2.5 2.5 2.5-2.5"/>',
};
export const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[n] || I.Other}</svg>`;
export const txIcon = t => icon(t.type === 'expense' ? t.category : t.type);

/** A pointed arch: two arcs struck from opposite springing points. */
const arch = (cx, w, spring, base) => `M${cx - w / 2} ${base}V${spring}A${w} ${w} 0 0 1 ${cx} ${(spring - w * 0.866).toFixed(1)}A${w} ${w} 0 0 1 ${cx + w / 2} ${spring}V${base}Z`;

const candle = (x, y, h) => `<g transform="translate(${x} ${y})"><circle class="glow" cy="${-h - 12}" r="46" fill="url(#hc)"/><path d="M-13 0h26l-4-7H-9zM-2-7h4v-20h-4zM-10-27h20l-2-5H-8z" fill="#3a3027"/><path d="M-5-32h10V${-h}c-2 3-3-1-5 1s-3 2-5-2z" fill="#b7a888"/><path d="M-5-32h4V${-h + 1}h-4z" fill="#d8caa9"/><path class="flame" d="M0 ${-h - 2}c-6-5-4-11 0-18 4 7 6 13 0 18z" fill="#f0bd62"/><path d="M0 ${-h - 3}c-3-3-2-6 0-9 2 3 3 6 0 9z" fill="#fff0c4"/></g>`;

const coins = (pts, r = 9) => pts.map(([x, y, s = 1]) => `<ellipse cx="${x}" cy="${y + 2.5 * s}" rx="${r * s}" ry="${r * 0.42 * s}" fill="#5c431c"/><ellipse cx="${x}" cy="${y}" rx="${r * s}" ry="${r * 0.42 * s}" fill="#c49c50"/><ellipse cx="${x - 1}" cy="${y - 0.6}" rx="${r * 0.62 * s}" ry="${r * 0.22 * s}" fill="#e2c27c"/>`).join('');

/** The vault. Phones see the middle 400 units; wider screens see the arcade on both sides. */
export function vault() {
  const side = [90, 262, 938, 1110].map(x => `<path d="${arch(x, 150, 250, 420)}" fill="#1b1716"/><path d="${arch(x, 126, 254, 420)}" fill="#0c0a0a"/><path d="${arch(x, 126, 254, 420)}" fill="url(#hs)"/><path d="${arch(x, 150, 250, 420)}" fill="none" stroke="#a88748" stroke-opacity=".22"/>`).join('');
  const joints = [70, 130, 190, 250, 310].map((y, i) => `<path d="M0 ${y}H1200" /><path d="M${i % 2 ? 400 : 432} ${y}v60M${i % 2 ? 800 : 768} ${y}v60M${i % 2 ? 20 : 180} ${y}v60M${i % 2 ? 1180 : 1020} ${y}v60"/>`).join('');
  return `<svg class="vault" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>
<linearGradient id="hw" x2="0" y2="1"><stop stop-color="#0d0b0b"/><stop offset="1" stop-color="#1d1817"/></linearGradient>
<linearGradient id="hi" x2="0" y2="1"><stop stop-color="#0b0909"/><stop offset=".55" stop-color="#15100d"/><stop offset="1" stop-color="#4a3216"/></linearGradient>
<radialGradient id="hg" cx=".5" cy="1" r=".75"><stop stop-color="#d8a54a" stop-opacity=".55"/><stop offset="1" stop-color="#d8a54a" stop-opacity="0"/></radialGradient>
<radialGradient id="hc"><stop stop-color="#f0bd62" stop-opacity=".34"/><stop offset="1" stop-color="#f0bd62" stop-opacity="0"/></radialGradient>
<linearGradient id="hs" x2="0" y2="1"><stop offset=".6" stop-color="#762b35" stop-opacity="0"/><stop offset="1" stop-color="#762b35" stop-opacity=".35"/></linearGradient>
<linearGradient id="hp" x2="0" y2="1"><stop stop-color="#b98f42"/><stop offset="1" stop-color="#4d3513"/></linearGradient>
<linearGradient id="hb" x2="1"><stop stop-color="#cfc8ba"/><stop offset=".5" stop-color="#8d877b"/><stop offset=".5" stop-color="#5c574f"/><stop offset="1" stop-color="#75706a"/></linearGradient>
<clipPath id="hk"><path d="${arch(600, 292, 292, 420)}"/></clipPath></defs>
<rect width="1200" height="420" fill="url(#hw)"/><g stroke="#000" stroke-opacity=".5" fill="none">${joints}</g>${side}
<path d="${arch(600, 356, 300, 420)}" fill="#26201d"/><path d="${arch(600, 356, 300, 420)}" fill="none" stroke="#a88748" stroke-opacity=".5"/>
<path d="${arch(600, 324, 296, 420)}" fill="#1a1514"/><path d="${arch(600, 292, 292, 420)}" fill="url(#hi)"/>
<g clip-path="url(#hk)"><g fill="none" stroke="#a88748" stroke-opacity=".2"><circle cx="600" cy="102" r="27"/><circle cx="600" cy="102" r="9"/>${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path d="M600 93c-6-5-5-12 0-16 5 4 6 11 0 16z" transform="rotate(${a} 600 102)"/>`).join('')}</g>
<rect x="440" y="140" width="320" height="280" fill="url(#hg)"/>
<path d="M430 420c20-34 50-30 74-46 30-20 60-10 92-22 34 14 62 4 88 20 26 14 60 14 86 48z" fill="#5d4119"/>
<g transform="translate(20 46) rotate(14 668 380)"><path d="M664 398V296l4-9 4 9v102z" fill="url(#hb)"/><path d="M650 296h36v5h-36z" fill="#a88748" transform="translate(0 -4)"/><path d="M665 270h6v22h-6z" fill="#4a2a20"/><circle cx="668" cy="267" r="5" fill="#c49c50"/></g>
<path d="M430 424c30-30 62-22 92-38 26-12 52-8 78-12 30 4 56 0 82 14 30 14 58 8 88 36z" fill="url(#hp)"/>
<g transform="translate(528 384) rotate(-9)"><path d="M-17-30h34c0 14-6 22-17 22s-17-8-17-22z" fill="#c49c50"/><path d="M-17-30h12c0 12 0 18 2 22-10-2-14-10-14-22z" fill="#e2c27c"/><path d="M-3-8h6V6h-6zM-12 6h24l-4-4H-8z" fill="#8a672c"/><ellipse cy="-30" rx="17" ry="4" fill="#5c431c"/><circle cx="4" cy="-20" r="3" fill="#762b35"/></g>
${coins([[470, 408], [490, 398, 0.9], [512, 402], [548, 392, 1.1], [574, 386, 0.9], [560, 406], [600, 384], [588, 400, 1.1], [628, 390], [616, 408], [648, 402, 1.1], [676, 398, 0.9], [700, 406], [724, 410, 0.9], [452, 416], [536, 416], [742, 417, 0.9]])}</g>
${candle(420, 420, 82)}${candle(780, 420, 70)}${candle(176, 420, 74)}${candle(1024, 420, 84)}</svg>
<div class="embers" aria-hidden="true">${[12, 24, 37, 46, 58, 67, 79, 88].map((x, i) => `<i style="left:${x}%;animation-delay:-${i * 1.7}s;animation-duration:${9 + (i % 4) * 2}s"></i>`).join('')}</div>`;
}

/** A reliquary chest: gold rises behind three lancet openings, then heaps over the rim. */
let n = 0;
export function chest(percent) {
  const id = `c${++n}`, p = Math.max(0, Math.min(100, percent)), top = 178 - p * 0.72;
  const wins = [62, 120, 178].map(x => arch(x, 44, 142, 178)).join('');
  const heap = p >= 85 ? `<path d="M34 98c14-${p >= 100 ? 26 : 10} 40-${p >= 100 ? 24 : 8} 58-${p >= 100 ? 34 : 14} 26-6 40 2 60 0 22 2 40 ${p >= 100 ? 14 : 4} 54 ${p >= 100 ? 34 : 14}z" fill="url(#${id}g)"/>${coins(p >= 100 ? [[58, 82], [80, 72], [104, 64], [128, 66], [150, 70], [174, 80], [92, 84], [120, 78], [146, 86], [190, 91], [46, 92], [70, 93], [166, 93]] : [[70, 92], [100, 88], [130, 88], [160, 91], [116, 94]], 8)}` : '';
  return `<svg class="chest${p >= 100 ? ' full' : ''}" viewBox="0 0 240 200" role="img" aria-label="Chest ${Math.floor(percent)}% full"><defs>
<linearGradient id="${id}w" x2="0" y2="1"><stop stop-color="#4b3222"/><stop offset="1" stop-color="#281a13"/></linearGradient>
<linearGradient id="${id}m" x2="0" y2="1"><stop stop-color="#c2a263"/><stop offset=".5" stop-color="#8a6d38"/><stop offset="1" stop-color="#584420"/></linearGradient>
<linearGradient id="${id}g" x2="0" y2="1"><stop stop-color="#c49c50"/><stop offset="1" stop-color="#6b4c1d"/></linearGradient>
<radialGradient id="${id}r"><stop stop-color="#f0bd62" stop-opacity=".5"/><stop offset="1" stop-color="#f0bd62" stop-opacity="0"/></radialGradient>
<pattern id="${id}p" width="18" height="11" patternUnits="userSpaceOnUse"><g fill="#6b4c1d"><ellipse cx="4.5" cy="4" rx="8" ry="3.6"/><ellipse cx="13.5" cy="9.5" rx="8" ry="3.6"/></g><g fill="#c49c50"><ellipse cx="4.5" cy="3" rx="7" ry="2.8"/><ellipse cx="13.5" cy="8.5" rx="7" ry="2.8"/></g><path d="M0 2.500c2-1.5 5-1.5 7-.5M9 8c2-1.5 5-1.5 7-.5" stroke="#ecd08d" fill="none"/></pattern>
<clipPath id="${id}k"><path d="${wins}"/></clipPath></defs>
<ellipse cx="120" cy="188" rx="112" ry="8" fill="#000" opacity=".55"/>
<path d="M24 100V54C40 22 80 10 120 10s80 12 96 44v46z" fill="url(#${id}w)"/><path d="M34 100V58C48 32 84 22 120 22s72 10 86 36v42z" fill="#120d0b"/>
<path d="M24 54C40 22 80 10 120 10s80 12 96 44" fill="none" stroke="url(#${id}m)" stroke-width="5"/><path d="M76 17l8 9v74h-8zM164 17l-8 9v74h8z" fill="url(#${id}m)" opacity=".55"/>
${p > 0 ? `<ellipse cx="120" cy="${p >= 85 ? 84 : 98}" rx="${70 + p * 0.4}" ry="${20 + p * 0.4}" fill="url(#${id}r)"/>` : ''}${heap}
<path d="M20 98h200v86H20z" fill="url(#${id}w)"/><path d="M20 126h200M20 155h200" stroke="#1a100b" stroke-width="1.5"/>
<path d="${wins}" fill="#0b0808"/><g clip-path="url(#${id}k)"><g class="rise"><rect x="30" y="${top}" width="180" height="90" fill="url(#${id}p)"/>${p > 0 ? `<rect x="30" y="${top - 1}" width="180" height="3" fill="#ecd08d"/>` : ''}</g></g>
<path d="${wins}" fill="none" stroke="url(#${id}m)" stroke-width="3"/>
<path d="M16 94h208v9H16zM16 178h208v8H16z" fill="url(#${id}m)"/><path d="M16 94h12v92H16zM212 94h12v92h-12z" fill="url(#${id}m)"/>
<g fill="#3c2c12">${[98, 182].flatMap(y => [22, 62, 91, 149, 178, 218].map(x => `<circle cx="${x}" cy="${y}" r="1.8"/>`)).join('')}</g>
<path d="M109 92h22v16l-11 9-11-9z" fill="url(#${id}m)" stroke="#3c2c12"/><circle cx="120" cy="100" r="2.6" fill="#1a100b"/><path d="M119 101h2l1 7h-4z" fill="#1a100b"/></svg>`;
}
