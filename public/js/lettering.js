/**
 * A gothic hand, drawn rather than installed: each capital is a few strokes of a broad nib held
 * at a fixed angle, the way a scribe cut them. No font file or package is involved.
 * Units: capitals are 100 tall, y grows downwards.
 */
const NIB = { x: 6.6, y: -4.2 }; // Half of the nib's edge.

/** A stem with the diamond head and foot of textura script. */
const stem = (x, top = 0, bottom = 100) => [[x - 7, top + 5], [x, top + 13], [x, bottom - 13], [x + 7, bottom - 5]];

const GLYPHS = {
  A: [44, [[6, 14], [16, 5], [36, 14], [36, 87], [43, 95]], [[13, 20], [13, 86], [5, 96]], [[13, 55], [36, 49]]],
  B: [44, stem(10), [[10, 12], [24, 4], [36, 14], [36, 36], [24, 47], [11, 50]], [[24, 47], [38, 59], [38, 84], [24, 96], [10, 88]]],
  C: [39, [[36, 17], [25, 5], [10, 18], [10, 82], [24, 96], [37, 85]]],
  D: [45, stem(10), [[4, 10], [22, 4], [38, 20], [38, 80], [24, 96], [10, 88]]],
  E: [39, [[36, 15], [25, 5], [10, 18], [10, 82], [24, 96], [37, 85]], [[10, 53], [22, 46], [31, 52]]],
  F: [38, stem(11), [[4, 11], [18, 4], [28, 12], [38, 4]], [[11, 51], [22, 44], [31, 51]]],
  G: [44, [[37, 16], [25, 5], [10, 18], [10, 82], [23, 96], [37, 86], [37, 56], [27, 49]]],
  H: [45, stem(10), [[10, 50], [25, 41], [37, 51], [37, 86], [29, 98]], [[37, 51], [37, 14], [30, 5]]],
  I: [22, stem(11)],
  J: [28, [[10, 5], [18, 13], [18, 84], [6, 97]]],
  K: [43, stem(10), [[10, 52], [26, 34], [28, 14], [37, 6]], [[17, 47], [34, 62], [34, 87], [42, 95]]],
  L: [38, [[3, 5], [10, 13], [10, 87]], [[3, 90], [12, 84], [25, 95], [38, 84]]],
  M: [62, stem(10), [[10, 18], [22, 5], [32, 14], [32, 87], [39, 95]], [[32, 18], [44, 5], [54, 14], [54, 87], [61, 95]]],
  N: [45, stem(10), [[10, 18], [24, 5], [37, 15], [37, 87], [44, 95]]],
  O: [44, [[24, 5], [10, 18], [10, 82], [22, 95]], [[22, 5], [36, 18], [36, 82], [22, 95]]],
  P: [43, stem(10), [[10, 13], [24, 4], [37, 16], [37, 46], [24, 58], [10, 53]]],
  Q: [46, [[24, 5], [10, 18], [10, 82], [22, 95]], [[22, 5], [36, 18], [36, 82], [22, 95]], [[24, 80], [44, 104]]],
  R: [45, stem(10), [[10, 13], [24, 4], [37, 15], [37, 38], [22, 50]], [[22, 50], [36, 63], [36, 87], [44, 95]]],
  S: [40, [[35, 15], [22, 5], [9, 16], [9, 36], [35, 62], [35, 83], [22, 96], [6, 85]]],
  T: [44, [[1, 4], [15, 11], [24, 6], [44, 13]], [[23, 10], [23, 86], [30, 95], [40, 88]]],
  U: [45, [[3, 5], [10, 13], [10, 84], [22, 96], [37, 85]], stem(37)],
  V: [44, [[3, 5], [10, 13], [10, 72], [24, 97], [36, 74], [36, 16], [28, 5]]],
  W: [62, [[3, 5], [10, 13], [10, 84], [20, 96], [32, 84], [32, 8]], [[32, 84], [42, 96], [54, 80], [54, 16], [47, 5]]],
  X: [42, [[4, 7], [14, 14], [28, 86], [38, 94]], [[36, 5], [30, 16], [11, 84], [4, 95]], [[9, 52], [33, 47]]],
  Y: [44, [[3, 5], [10, 13], [10, 44], [22, 56], [36, 46]], [[36, 5], [36, 76], [20, 98]]],
  Z: [40, [[4, 12], [16, 5], [34, 12], [8, 88], [24, 95], [37, 86]], [[10, 52], [32, 48]]],
};
const SPACE = 24;

/** The area a nib edge sweeps along one straight run: a parallelogram, always wound the same way. */
function sweep([x0, y0], [x1, y1], dx) {
  const p = [[x0 - NIB.x, y0 - NIB.y], [x0 + NIB.x, y0 + NIB.y], [x1 + NIB.x, y1 + NIB.y], [x1 - NIB.x, y1 - NIB.y]];
  const clockwise = (x1 - x0) * NIB.y - (y1 - y0) * NIB.x < 0;
  const points = (clockwise ? p : p.reverse()).map(([x, y]) => `${(x + dx).toFixed(1)} ${y.toFixed(1)}`);
  return `M${points.join('L')}Z`;
}

/** Text as one SVG path. Characters without a glyph are treated as spaces. */
export function inscribe(text, tracking = 9) {
  let x = 0;
  let path = '';
  for (const letter of text.toUpperCase()) {
    const glyph = GLYPHS[letter];
    if (!glyph) {
      x += SPACE;
      continue;
    }
    const [width, ...strokes] = glyph;
    for (const stroke of strokes) {
      for (let i = 1; i < stroke.length; i++) path += sweep(stroke[i - 1], stroke[i], x);
    }
    x += width + tracking;
  }
  return { path, width: x - tracking };
}

/** Replace the visible text of [data-inscribe] elements; the text stays for assistive technology. */
export function inscribeAll(root = document) {
  for (const element of root.querySelectorAll('[data-inscribe]')) {
    const text = element.textContent.trim();
    const words = text.split(/\s+/).map((word) => {
      const { path, width } = inscribe(word);
      return `<svg class="word" viewBox="-6 -6 ${Math.ceil(width + 12)} 114" aria-hidden="true"><path d="${path}"/></svg>`;
    });
    element.innerHTML = `<span class="sr-only">${text}</span><span class="inscription" aria-hidden="true">${words.join('')}</span>`;
  }
}
