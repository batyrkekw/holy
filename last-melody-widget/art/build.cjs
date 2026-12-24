// Рисует сцены 3D-рендером (256x144), красит их в тёмную гамму и сохраняет PNG в ../img.
// Запуск: node build.cjs. Виджет берёт картинки из этого репозитория по адресу коммита (константа ART в widget.js).
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const src = ['01-core', '02-surface', '03-fonts', '04-codec', '05-text', '06-engine', '07-scenes'].map((f) => fs.readFileSync(path.join(__dirname, f + '.js'), 'utf8')).join('\n');
vm.runInThisContext(src + ';globalThis.X={SCENES,FONTS,Scene3D}');
const { SCENES, FONTS, Scene3D } = globalThis.X;
Scene3D.prototype.toSurface = function () { return { w: this.w, h: this.h, fb: this.fb }; };
const OUT = path.join(__dirname, '..', 'img'), UP = 4, BG = [6, 6, 6];
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), step = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// Главная картинка: фото рыцаря (knight.png, 208x370), прислал владелец виджета.
// gain: яркость, gamma: глубина теней, sat: насыщенность, tint: оттенок теней. fx, fy: где главный предмет сцены.
const LOOK = {
  knight: { gain: 1.12, gamma: 1.2, sat: 1.12, tint: [3, 3, 8], fx: 158, fy: 192, near: 106 },
  melody: { gain: 1.12, gamma: 1.22, sat: 1.0, tint: [4, 5, 9], fx: 128, fy: 84 },
  melancholy: { gain: 1.1, gamma: 1.3, sat: 0.9, tint: [2, 5, 9], fx: 124, fy: 86 },
  bonfire: { gain: 1.2, gamma: 1.2, sat: 1.05, tint: [3, 6, 10], fx: 112, fy: 88 },
  boss: { gain: 1.02, gamma: 1.38, sat: 1.0, tint: [5, 1, 2], fx: 126, fy: 74 },
  exploration: { gain: 0.86, gamma: 1.75, sat: 0.82, tint: [4, 4, 8], fx: 118, fy: 72, near: 88 },
  kingdom: { gain: 1.0, gamma: 1.4, sat: 0.95, tint: [2, 5, 10], fx: 146, fy: 60 },
  dungeon: { gain: 1.05, gamma: 1.3, sat: 0.95, tint: [3, 3, 6], fx: 126, fy: 82 },
  abyss: { gain: 1.5, gamma: 1.12, sat: 1.0, tint: [4, 2, 8], fx: 128, fy: 82 },
  relic: { gain: 1.15, gamma: 1.2, sat: 0.95, tint: [3, 4, 7], fx: 128, fy: 72 },
  archive: { gain: 1.08, gamma: 1.22, sat: 0.95, tint: [4, 3, 6], fx: 128, fy: 84 },
};
const GRID = ['knight', 'melancholy', 'bonfire', 'boss', 'exploration', 'kingdom', 'dungeon', 'abyss'];

// PNG 8 бит без чересстрочности, как его пишет canvas.
const readPng = (file) => {
  const b = fs.readFileSync(file), w = b.readUInt32BE(16), h = b.readUInt32BE(20), ch = b[25] === 6 ? 4 : 3, parts = [];
  for (let p = 8; p < b.length;) { const n = b.readUInt32BE(p); if (b.toString('latin1', p + 4, p + 8) === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + n)); p += n + 12; }
  const raw = zlib.inflateSync(Buffer.concat(parts)), row = w * ch, px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < row; x++) {
    const f = raw[y * (row + 1)], a = x >= ch ? px[y * row + x - ch] : 0, u = y ? px[(y - 1) * row + x] : 0, d = y && x >= ch ? px[(y - 1) * row + x - ch] : 0;
    const q = a + u - d, A = Math.abs(q - a), U = Math.abs(q - u), D = Math.abs(q - d), add = [0, a, u, (a + u) >> 1, A <= U && A <= D ? a : U <= D ? u : d][f];
    px[y * row + x] = raw[y * (row + 1) + 1 + x] + add;
  }
  return { w, h, get: (x, y, k) => px[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * ch + k] };
};
// Фото в грани: фильтр Кувахары сводит мелочь к плоским пятнам, часть исходника остаётся ради деталей шлема.
const photo = (cut) => {
  const im = readPng(path.join(__dirname, 'knight.png')), R = 2, flat = new Float32Array(im.w * im.h * 3);
  for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) {
    let best = Infinity, col = [0, 0, 0];
    for (const [a, b] of [[-R, -R], [0, -R], [-R, 0], [0, 0]]) {
      const m = [0, 0, 0]; let l = 0, l2 = 0; const n = (R + 1) ** 2;
      for (let j = 0; j <= R; j++) for (let i = 0; i <= R; i++) { const c = [0, 1, 2].map((k) => im.get(x + a + i, y + b + j, k)), L = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; l += L; l2 += L * L; for (let k = 0; k < 3; k++) m[k] += c[k]; }
      const v = l2 / n - (l / n) ** 2; if (v < best) { best = v; col = m.map((q) => q / n); }
    }
    for (let k = 0; k < 3; k++) flat[(y * im.w + x) * 3 + k] = col[k] * 0.6 + im.get(x, y, k) * 0.4;
  }
  if (!cut) return { w: im.w, h: im.h, fb: flat };
  // Убирает тёмный лес посередине, чтобы закат и рыцарь вошли в один низкий кадр.
  const [from, to, drop] = cut, h = im.h - drop, fb = new Float32Array(im.w * h * 3);
  for (let y = 0; y < h; y++) { const m = step(from, to, y); for (let i = 0; i < im.w * 3; i++) fb[y * im.w * 3 + i] = flat[y * im.w * 3 + i] * (1 - m) + flat[(y + drop) * im.w * 3 + i] * m; }
  return { w: im.w, h, fb };
};

const grade = (key, cut) => {
  const s = key === 'knight' ? photo(cut) : SCENES[key].draw(), o = LOOK[key], n = s.w * s.h, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = [0, 1, 2].map((k) => clamp01(s.fb[i * 3 + k] / 255)), l = p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11;
    const m = l > 0 ? (Math.pow(l, o.gamma) / l) * o.gain : 0;
    for (let k = 0; k < 3; k++) c[i * 3 + k] = Math.max(0, (l + (p[k] - l) * o.sat) * m * 255 + o.tint[k] * (1 - l));
  }
  // Свечение: яркие места мягко засвечивают соседей.
  let hot = c.map((v, i) => { const j = i - (i % 3); return Math.max(c[j], c[j + 1], c[j + 2]) > 130 ? v : 0; });
  for (const r of [2, 5]) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const out = new Float32Array(hot.length);
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) for (let k = 0; k < 3; k++) {
      let sum = 0; for (let d = -r; d <= r; d++) { const X = x + dx * d, Y = y + dy * d; if (X >= 0 && Y >= 0 && X < s.w && Y < s.h) sum += hot[(Y * s.w + X) * 3 + k]; }
      out[(y * s.w + x) * 3 + k] = sum / (2 * r + 1);
    }
    hot = out;
  }
  for (let i = 0; i < c.length; i++) c[i] += hot[i] * (key === 'knight' ? 0.12 : 0.4);
  return { w: s.w, h: s.h, c, get(x, y, k) { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= s.w || y >= s.h ? 0 : c[(y * s.w + x) * 3 + k]; } };
};

const canvas = (w, h) => { const c = new Float32Array(w * h * 3); for (let i = 0; i < c.length; i++) c[i] = BG[i % 3]; return { w, h, c }; };
// Кладёт в окно (x, y, w, h) кусок сцены от (sx, sy). keep(u, v): сколько картинки остаётся, остальное уходит в фон.
const put = (to, art, x, y, w, h, sx, sy, k, keep) => {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const X = sx + i * k, Y = sy + j * k, inside = step(0, 14, Math.min(X + 1, art.w - X)) * step(-1, 6, Math.min(Y + 1, art.h - Y)), m = keep(i, j) * inside;
    for (let a = 0; a < 3; a++) {
      let v = 0; const q = Math.max(1, Math.round(k)); for (let b = 0; b < q; b++) for (let d = 0; d < q; d++) v += art.get(Math.floor(X) + d, Math.floor(Y) + b, a);
      const t = ((y + j) * to.w + x + i) * 3 + a; to.c[t] = BG[a] + (Math.max(BG[a], v / q / q) - BG[a]) * m;
    }
  }
};
const logo = (to, x, y) => {
  const ink = [[214, 188, 130], [150, 118, 66]], cells = [];
  for (const ch of 'THE LAST MELODY') { if (ch === ' ') { x += 7; continue; } const g = FONTS.logo.glyphs[ch]; for (let i = 0; i < g.dots.length; i += 2) cells.push([x + g.left + g.dots[i], y + 16 + g.dots[i + 1] - g.rise]); x += g.advance; }
  const dot = (X, Y, c, m) => { if (X < 0 || Y < 0 || X >= to.w || Y >= to.h) return; const t = (Y * to.w + X) * 3; for (let a = 0; a < 3; a++) to.c[t + a] += (c[a] - to.c[t + a]) * m; };
  for (const [X, Y] of cells) for (const [i, j] of [[1, 0], [0, 1], [1, 1], [-1, 0], [0, -1], [2, 1], [1, 2]]) dot(X + i, Y + j, [2, 2, 3], 0.75);
  for (const [X, Y] of cells) { const v = clamp01((Y - y) / 18); dot(X, Y, ink[0].map((c, a) => c + (ink[1][a] - c) * v), 1); }
  return x;
};
// Дизеринг 4x4 и 5-битный цвет, как у PlayStation, затем увеличение без сглаживания.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);
const crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
const save = (name, im) => {
  const W = im.w * UP, H = im.h * UP, Q = 6, raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y / UP) | 0, j = (x / UP) | 0, d = BAYER[(i & 3) * 4 + (j & 3)] * 0.8;
    for (let a = 0; a < 3; a++) raw[y * (W * 3 + 1) + 1 + x * 3 + a] = Math.min(255, Math.max(0, Math.round(im.c[(i * im.w + j) * 3 + a] / Q + d) * Q));
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
  fs.writeFileSync(path.join(OUT, name + '.png'), png); return png.length;
};

fs.mkdirSync(OUT, { recursive: true });
const art = {}; let total = 0;
for (const key of Object.keys(LOOK)) {
  const a = (art[key] = grade(key)), o = LOOK[key];
  const me = key === 'knight', side = (a, b, i) => step(me ? a + 26 : a, me ? b + 4 : b, i);
  // Маленький: 122x122, предмет сверху, низ темнеет под надпись.
  const s = canvas(122, 122); put(s, a, 0, 0, 122, 122, me ? 44 : (o.near || o.fx) - 61, me ? 142 : o.fy - 38, 1, (i, j) => 1 - (me ? 0.93 : 0.9) * step(me ? 30 : 40, me ? 56 : 72, j)); total += save(key + '-small', s);
  // Средний: предмет справа, слева темно под название, внизу под ползунок и кнопки.
  const m = canvas(256, 122); put(m, me ? grade(key, [12, 26, 126]) : a, 0, 0, 256, 122, me ? -88 : o.fx - 186, me ? 0 : Math.max(0, Math.min(34, o.fy - 50)), 1, (i, j) => side(62, 146, i) * (1 - 0.82 * step(54, 82, j))); total += save(key + '-medium', m);
  // Большой: логотип сверху, низ растворяется в меню.
  const l = canvas(256, 150); put(l, me ? grade(key, [24, 40, 100]) : a, 0, 0, 256, 150, me ? -88 : o.fx - 178, me ? 0 : 6, 1, (i, j) => side(56, 146, i) * (1 - 0.78 * step(80, 118, j)) * (1 - step(128, 149, j)) * (me ? 0.75 + 0.25 * step(12, 40, j) : 0.35 + 0.65 * step(18, 44, j))); logo(l, 15, 13); total += save(key + '-large', l);
}
// Меню волн: 4x2 для большого, 2x4 для самого большого и iPad. Подпись стоит внизу плитки.
const menu = (name, cols, w, h, gap, k, dy) => {
  const rows = GRID.length / cols, g = canvas(cols * w + (cols - 1) * gap, rows * h + (rows - 1) * gap);
  GRID.forEach((key, q) => { const o = LOOK[key]; put(g, art[key], (q % cols) * (w + gap), Math.floor(q / cols) * (h + gap), w, h, (cols === 2 ? o.fx : o.near || o.fx) - (w * k) / 2 + (cols === 2 ? -32 * k : 0), o.fy - (h * k) * dy, k, cols === 2 ? (i) => step(34, 84, i) : (i, j) => 1 - 0.9 * step(h * 0.5, h * 0.86, j)); });
  total += save(name, g);
};
menu('menu-4', 4, 54, 51, 6, 2, 0.42);
menu('menu-2', 2, 114, 48, 6, 2, 0.5);
console.log('PNG, KB:', Math.round(total / 1024));
