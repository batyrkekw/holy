// Рисует сцены 3D-рендером и вписывает их пиксели в строку «const ART» файла widget.js.
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = ['01-core', '02-surface', '03-fonts', '04-codec', '05-text', '06-engine', '07-scenes'].map((f) => fs.readFileSync(path.join(__dirname, f + '.js'), 'utf8')).join('\n');
vm.runInThisContext(src + ';globalThis.X={SCENES,PALETTE,FONTS}');
const { SCENES, PALETTE, FONTS } = globalThis.X;
const W = 114, H = 54, K = 44;
const CH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const GAIN = { abyss: 1.5, melancholy: 1.25, melody: 1.25, kingdom: 1.15, bonfire: 1.25, boss: 1.15 };
const TOP = { bonfire: 0.75, kingdom: 0.1, boss: 0.45, melancholy: 0.7, exploration: 0.45, dungeon: 0.7, melody: 0.8, abyss: 0.7 };
// Частые пары пикселей заменяются свободными знаками, иначе файл выходит за 64 КБ.
const SPARE = "!#$%&()*+,-./:;<=>?@[]^_{|}~'";
const squeeze = (text) => {
  let list = [...text]; const pairs = [];
  for (const mark of SPARE + CH.slice(K)) {
    const n = {}; for (let i = 0; i + 1 < list.length; i++) { const q = list[i] + list[i + 1]; n[q] = (n[q] || 0) + 1; }
    const best = Object.keys(n).sort((a, b) => n[b] - n[a])[0], out = [];
    for (let i = 0; i < list.length; i++) if (list[i] + list[i + 1] === best) { out.push(mark); i++; } else out.push(list[i]);
    list = out; pairs.push(mark + best);
  }
  return [list.join(''), pairs.reverse().join('')];
};
const art = {};
for (const key of ['melody', 'bonfire', 'dungeon', 'boss', 'kingdom', 'melancholy', 'exploration', 'abyss']) {
  const s = SCENES[key].draw(), k = s.w / W, y0 = (s.h - H * k) * TOP[key], g = GAIN[key] || 1.1, px = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = [0, 0, 0]; let n = 0;
    for (let j = Math.floor(y0 + y * k); j < Math.floor(y0 + (y + 1) * k); j++) for (let i = Math.floor(x * k); i < Math.floor((x + 1) * k); i++) { const p = PALETTE[s.get(i, j)]; for (let a = 0; a < 3; a++) c[a] += p[a]; n++; }
    px.push(c.map((v) => Math.min(255, (v / n) * g + 3)));
  }
  let pal = px.slice().sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]).filter((_, i) => i % Math.floor(px.length / K) === 0).slice(-K);
  const near = (c) => { let b = 0, bd = 1e9; pal.forEach((p, i) => { const d = (p[0] - c[0]) ** 2 * 2 + (p[1] - c[1]) ** 2 * 4 + (p[2] - c[2]) ** 2 * 3; if (d < bd) { bd = d; b = i; } }); return b; };
  for (let it = 0; it < 14; it++) {
    const sum = pal.map(() => [0, 0, 0, 0]);
    let far = null, fd = -1;
    for (const c of px) { const i = near(c), q = sum[i]; q[0] += c[0]; q[1] += c[1]; q[2] += c[2]; q[3]++; const p = pal[i], d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (d > fd) { fd = d; far = c; } }
    pal = sum.map((q, i) => (q[3] ? [q[0] / q[3], q[1] / q[3], q[2] / q[3]] : pal[i]));
    if (it < 10) pal[sum.reduce((m, q, i) => (q[3] < sum[m][3] ? i : m), 0)] = far;
  }
  art[key] = [pal.map((p) => p.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')).join(''), ...squeeze(px.map((c) => CH[near(c)]).join(''))];
}
// Логотип: слова готическим растровым шрифтом Jacquard 24 (OFL), строки бит.
const word = (text) => {
  const rows = Array.from({ length: 20 }, () => []); let x = 0;
  for (const ch of text) { const g = FONTS.logo.glyphs[ch]; for (let i = 0; i < g.dots.length; i += 2) rows[16 + g.dots[i + 1] - g.rise][x + g.left + g.dots[i]] = 1; x += g.advance; }
  const w = Math.max(...rows.map((r) => r.length)); return [w, rows.map((r) => Array.from({ length: w }, (_, i) => (r[i] ? 1 : 0)).join('')).join('')];
};
const logo = ['THE', 'LAST', 'MELODY'].map(word);
console.log('logo', logo.map((l) => l[0]));
const file = path.join(__dirname, '..', 'widget.js');
let code = fs.readFileSync(file, 'utf8');
code = code.replace(/^const ART = .*$/m, () => 'const ART = ' + JSON.stringify(art) + ';').replace(/^const LOGO = .*$/m, () => 'const LOGO = ' + JSON.stringify(logo) + ';');
fs.writeFileSync(file, code);
console.log('widget.js', code.length);
