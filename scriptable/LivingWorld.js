// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-gray; icon-glyph: moon;

/* ============================================================================
 *  LIVING WORLD — dark fantasy PS1 widget for Scriptable (iOS)
 * ----------------------------------------------------------------------------
 *  Внутри — маленький программный 3D-движок в духе PlayStation 1:
 *    · полигоны с z-буфером, аффинные текстуры 64×64, вершины «дрожат» по сетке
 *    · плоское освещение граней + факельный свет по вершинам
 *    · туман по глубине и высоте, длинные проекционные тени
 *    · дизеринг Байера 4×4 и единая палитра из ~70 цветов
 *  Кадр собирается в индексированный PNG прямо в JS (это в десятки раз быстрее,
 *  чем рисовать каждый пиксель через DrawContext; DrawContext — запасной путь).
 *
 *  Параметр виджета (необязательно), пары через «;»:
 *    biome=kingdom|forest|cathedral|graveyard|frozen|crimson
 *    time=dawn|day|dusk|night     weather=clear|cloudy|fog|rain|storm|snow
 *  Пример:  biome=cathedral; time=dusk
 * ==========================================================================*/

const CONFIG = {
  place: { lat: 51.1694, lon: 71.4491, utcOffset: 5 * 3600 }, // Astana, Kazakhstan
  biomeHours: 24,        // как часто меняется локация: 24 — ежедневно, 6 — четыре раза в день
  weatherTTL: 45,        // минут: не чаще этого ходим в сеть
  retryAfter: 10,        // минут: пауза после неудачного запроса
  refreshMinutes: 20,    // желаемый интервал обновления (iOS может растянуть)
  pixelSize: 0,          // размер «игрового» пикселя в физических; 0 — авто
  fahrenheit: false,
};

/* ========================= 1. МАТЕМАТИКА И ШУМ ============================ */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Периодический value noise: p — период решётки
function vnoise(x, y, p) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % p) + p) % p, y0 = ((yi % p) + p) % p;
  const x1 = (x0 + 1) % p, y1 = (y0 + 1) % p;
  const a = hash2(x0, y0), b = hash2(x1, y0), c = hash2(x0, y1), d = hash2(x1, y1);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

// Заранее посчитанное поле fbm 64×64 — облака, туман, лужи
const FBM = new Float32Array(4096);
for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
  FBM[y * 64 + x] = vnoise(x / 16, y / 16, 4) * 0.5 + vnoise(x / 8 + 9, y / 8, 8) * 0.27 +
    vnoise(x / 4, y / 4 + 5, 16) * 0.15 + vnoise(x / 2, y / 2, 32) * 0.08;
}
function fbm(u, v) {
  const xi = Math.floor(u), yi = Math.floor(v), fx = u - xi, fy = v - yi;
  const x0 = xi & 63, x1 = (xi + 1) & 63, y0 = (yi & 63) << 6, y1 = ((yi + 1) & 63) << 6;
  const a = FBM[y0 + x0], c = FBM[y1 + x0];
  const p = a + (FBM[y0 + x1] - a) * fx;
  return p + (c + (FBM[y1 + x1] - c) * fx - p) * fy;
}

/* ============================== 2. ПАЛИТРА ================================ */

const PALETTE = (
  // холодный чёрный → серый
  "050507 0c0d11 14161b 1e2127 2a2e36 393e48 4c525d 636974 7e848c 9a9ea2 b6b8b7 " +
  // грязно-коричневый
  "100b08 1b130e 281d15 382a1e 4b3a2a 624e39 7d674d 9a8467 " +
  // тёмно-зелёный
  "080d0a 101811 1a251a 273525 384833 4e5d45 6a7659 " +
  // бордовый
  "100407 1e070b 310b10 480f15 63161a 811f1f a03428 bd5236 " +
  // холодный синий
  "060911 0b111d 121b2d 1c2940 2a3b56 3d5270 566e8b 768da5 9cafbf " +
  // огонь
  "35170a 5f2a0e 8f4414 bd6420 df8d38 f3c173 " +
  // кость и снег
  "c8b68c e6dab4 c2cbd3 e4e9ec " +
  // грозовой фиолет и болотная мгла
  "110f17 1f1c28 302d3b 4a4655 2e322c 44493f 5e6356 7b7f70 " +
  // пыльные розово-серые (закатная дымка)
  "4a2a2a 6b4440 8c625a 241a1c " +
  // тёплый свет на камне и снегу, раскалённый закат
  "a9764a d3a374 c4562b e27a3c 9c1f1c c8372a 734a30"
).trim().split(/\s+/).map((h) => [
  parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16),
]);

const PAL_LUT = new Int16Array(32768).fill(-1);
function palIndex(r, g, b) { // ближайший цвет палитры, с ленивой таблицей 15 бит
  r = r < 0 ? 0 : r > 255 ? 255 : r | 0;
  g = g < 0 ? 0 : g > 255 ? 255 : g | 0;
  b = b < 0 ? 0 : b > 255 ? 255 : b | 0;
  const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
  let k = PAL_LUT[key];
  if (k >= 0) return k;
  r = (r & 248) + 4; g = (g & 248) + 4; b = (b & 248) + 4;
  let best = 1e9;
  for (let i = 0; i < PALETTE.length; i++) {
    const c = PALETTE[i], dr = c[0] - r, dg = c[1] - g, db = c[2] - b;
    // яркость + цветность: оттенок важнее, чтобы сцена не «плыла» по цвету
    const dl = dr * 0.3 + dg * 0.55 + db * 0.15;
    const e = dl * dl * 1.6 + dr * dr * 0.45 + dg * dg * 0.5 + db * db * 0.4 +
      (dr - dg) * (dr - dg) * 0.35 + (dg - db) * (dg - db) * 0.25;
    if (e < best) { best = e; k = i; }
  }
  PAL_LUT[key] = k;
  return k;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

/* ============================== 3. ТЕКСТУРЫ =============================== */

const SNOW_RGB = [186, 196, 206];

// Каждая функция: (x, y) в 0..63 → [r, g, b] (или null — прозрачный тексель)
const TEX_FN = {
  stone(x, y) { // крупная кладка с потёками и мхом
    const row = y >> 3, off = (row & 1) * 8 + ((hash2(row, 3) * 4) | 0);
    const bx = ((x + off) & 63) >> 4, lx = (x + off) & 15, ly = y & 7;
    let k = 0.72 + hash2(bx + 11, row) * 0.42;
    if (ly === 0 || lx === 0) k *= 0.42;
    else if (ly === 1) k *= 1.18;
    else if (ly === 7 || lx === 15) k *= 0.82;
    k *= 0.8 + vnoise(x / 2, y / 2, 32) * 0.4;
    if (hash2(bx, row + 40) > 0.86) k *= 0.6;                 // выбитые блоки
    k *= 0.75 + vnoise(x / 6.4, y / 32, 10) * 0.45;           // потёки
    const moss = smooth(0.56, 0.8, vnoise(x / 10.667, y / 10.667, 6));
    return mix3([124 * k, 118 * k, 110 * k], [70 * k, 84 * k, 58 * k], moss * 0.7);
  },
  brick(x, y) { // мелкая тёмная кладка собора
    const row = y >> 2, off = (row & 1) * 4, lx = (x + off) & 7, ly = y & 3;
    let k = 0.72 + hash2(((x + off) & 63) >> 3, row + 7) * 0.4;
    if (ly === 0 || lx === 0) k *= 0.55;
    k *= 0.62 + vnoise(x / 8, y / 21.33, 8) * 0.62;
    k *= 0.86 + vnoise(x, y, 64) * 0.28;
    return [122 * k, 112 * k, 104 * k];
  },
  roof(x, y) {
    const row = y >> 3, off = (row & 1) * 4, lx = (x + off) & 7, ly = y & 7;
    let k = 0.6 + hash2(((x + off) & 63) >> 3, row + 19) * 0.5;
    if (ly > 5) k *= 0.5;
    if (lx === 0) k *= 0.6;
    return [70 * k, 72 * k, 84 * k];
  },
  rock(x, y) {
    const n = vnoise(x / 8, y / 5.333, 12) * 0.55 + vnoise(x / 3.2, y / 3.2, 20) * 0.45;
    const crack = Math.abs(vnoise(x / 10.667 + 3, y / 5.333, 12) - 0.5) < 0.035 ? 0.5 : 1;
    const k = (0.45 + n * 0.8) * crack;
    return [104 * k, 100 * k, 98 * k];
  },
  ground(x, y) { // грязь, камешки, мёртвая трава
    const n = vnoise(x / 8, y / 8, 8) * 0.6 + vnoise(x / 2, y / 2, 32) * 0.4;
    const h = hash2(x, y);
    let k = 0.5 + n * 0.75;
    if (h > 0.965) k *= 1.6; else if (h < 0.06) k *= 0.55;
    const g = smooth(0.45, 0.72, vnoise(x / 12.8, y / 12.8, 5));
    return mix3([88 * k, 74 * k, 60 * k], [66 * k, 74 * k, 50 * k], g);
  },
  paving(x, y) { // старая мостовая
    const row = y >> 3, off = ((hash2(row, 77) * 12) | 0), lx = (x + off) % 13, ly = y & 7;
    let k = 0.68 + hash2(((x + off) / 13) | 0, row + 60) * 0.5;
    if (ly === 0 || lx === 0) k *= 0.38;
    else if (ly === 1) k *= 1.15;
    k *= 0.8 + vnoise(x / 2, y / 2, 32) * 0.4;
    return [112 * k, 104 * k, 94 * k];
  },
  bark(x, y) {
    const n = vnoise(x / 2, y / 10.667, 32) * 0.7 + vnoise(x / 5.333, y / 5.333, 12) * 0.3;
    const k = 0.35 + n * 0.95;
    const g = smooth(0.55, 0.8, vnoise(x / 16, y / 16, 4)) * 0.6;
    return mix3([84 * k, 70 * k, 58 * k], [54 * k, 66 * k, 44 * k], g);
  },
  snow(x, y) {
    const k = 0.78 + vnoise(x / 10.667, y / 5.333, 12) * 0.24 + (hash2(x, y) > 0.95 ? 0.12 : 0);
    return [178 * k, 190 * k, 204 * k];
  },
  ice(x, y) {
    const n = vnoise((x + y) / 8, y / 16, 16);
    const k = 0.5 + n * 0.7 + (Math.abs(vnoise(x / 8, y / 8, 8) - 0.5) < 0.03 ? 0.35 : 0);
    return [96 * k, 124 * k, 150 * k];
  },
  statue(x, y) { // выветренный мрамор с чёрными потёками
    const drip = smooth(0.5, 0.75, vnoise(x / 4, y / 32 + 2, 16));
    const k = (0.7 + vnoise(x / 4, y / 4, 16) * 0.5) * (1 - drip * 0.5);
    return [126 * k, 126 * k, 120 * k];
  },
  crimson(x, y) { // слоистый красный камень каньона
    const s = vnoise(x / 16, y / 4, 16), n = vnoise(x / 4, y / 4, 16);
    const k = 0.4 + s * 0.55 + n * 0.35;
    return [120 * k, 74 * k, 64 * k];
  },
  rose(x, y) { // роза собора: каменный переплёт и витраж
    const dx = x - 31.5, dy = y - 31.5, r = Math.sqrt(dx * dx + dy * dy);
    const a = Math.atan2(dy, dx) / Math.PI * 6;
    const spoke = Math.abs(a - Math.round(a));
    if (r > 28 || Math.abs(r - 19) < 1.6 || Math.abs(r - 8) < 1.5) return [22, 18, 18];
    if (r > 8 && spoke < (r > 19 ? 0.12 : 0.17)) return [22, 18, 18];
    const c = hash2(Math.round(a * 0.5 + 20), r > 19 ? 1 : r > 8 ? 2 : 3);
    return r < 7 ? [230, 150, 60] : c < 0.45 ? [170, 40, 34] : c < 0.75 ? [214, 116, 44] : [58, 78, 122];
  },
  white() { return [255, 255, 255]; },
};

const texCache = {};
// Возвращает мип-уровни 64/32/16/8; snow 0..3 — степень заснеженности кладки
function texture(name, snow) {
  const key = name + snow;
  if (texCache[key]) return texCache[key];
  const base = new Uint8ClampedArray(64 * 64 * 3), fn = TEX_FN[name];
  for (let y = 0, o = 0; y < 64; y++) for (let x = 0; x < 64; x++, o += 3) {
    let c = fn(x, y);
    if (snow) {
      const n = vnoise(x / 5.333, y / 3.2, 20) + ((y & 7) === 7 ? 0.22 : 0) - 0.1;
      if (n > 0.86 - snow * 0.13) c = mix3(c, SNOW_RGB, 0.85);
    }
    base[o] = c[0]; base[o + 1] = c[1]; base[o + 2] = c[2];
  }
  const mips = [base];
  for (let s = 32; s >= 8; s >>= 1) {
    const p = mips[mips.length - 1], q = new Uint8ClampedArray(s * s * 3), w = s * 2;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) for (let k = 0; k < 3; k++) {
      const a = (y * 2 * w + x * 2) * 3 + k;
      q[(y * s + x) * 3 + k] = (p[a] + p[a + 3] + p[a + w * 3] + p[a + w * 3 + 3]) >> 2;
    }
    mips.push(q);
  }
  return (texCache[key] = mips);
}

/* ===================== 4. РАСТЕРИЗАТОР В СТИЛЕ PS1 ======================== */

const T_OBJ = 1, T_GROUND = 2, T_GLOW = 3, T_SPRITE = 4, T_WATER = 5;

let W = 0, H = 0, VH = 0;              // холст и высота окна сцены (ниже — HUD)
let zb, col, tag, shadowMask, frame;   // буферы
let env = null;                        // свет, туман, погода текущего кадра
let cam = null, model = null, lights = [];

function initBuffers(w, h, vh) {
  W = w; H = h; VH = vh;
  const n = w * vh;
  zb = new Float32Array(n);            // 1/z, 0 — небо
  col = new Uint8ClampedArray(n * 3);
  tag = new Uint8Array(n);
  shadowMask = new Uint8Array(n);
  frame = new Uint8Array(w * h);       // индексы палитры
}

function setCamera(eye, at, fovDeg) {
  let fx = at[0] - eye[0], fy = at[1] - eye[1], fz = at[2] - eye[2];
  const l = Math.sqrt(fx * fx + fy * fy + fz * fz); fx /= l; fy /= l; fz /= l;
  const rl = Math.sqrt(fx * fx + fz * fz), rx = fz / rl, rz = -fx / rl;
  cam = {
    ex: eye[0], ey: eye[1], ez: eye[2], fx, fy, fz, rx, rz,
    ux: fy * rz, uy: fz * rx - fx * rz, uz: -fy * rx,
    f: VH / 2 / Math.tan((fovDeg * Math.PI) / 360), cx: W / 2, cy: VH / 2,
  };
  cam.horizon = cam.cy + (cam.f * fy) / Math.max(0.05, rl);
}

function project(p) {
  const x = p[0] - cam.ex, y = p[1] - cam.ey, z = p[2] - cam.ez;
  const vz = x * cam.fx + y * cam.fy + z * cam.fz;
  if (vz < 0.2) return null;
  const k = cam.f / vz;
  return [cam.cx + (x * cam.rx + z * cam.rz) * k, cam.cy - (x * cam.ux + y * cam.uy + z * cam.uz) * k, vz];
}

function setModel(x, y, z, ry) {
  model = x === undefined ? null : { x, y, z, c: Math.cos(ry || 0), s: Math.sin(ry || 0) };
}
const toWorld = (p) => !model ? p : [
  model.x + p[0] * model.c + p[2] * model.s, model.y + p[1], model.z - p[0] * model.s + p[2] * model.c];

// Состояние текущего треугольника (модульные переменные быстрее аргументов без JIT)
let mips, LR, LG, LB, curTag, maxMip;
let zBias = 1; // проёмы чуть «ближе» стены, чтобы не мерцали с ней по глубине

function tri(A, B, C) { // вершина: [x, y, 1/z, u, v, shade, torch]
  let t;
  if (A[1] > B[1]) { t = A; A = B; B = t; }
  if (B[1] > C[1]) { t = B; B = C; C = t; }
  if (A[1] > B[1]) { t = A; A = B; B = t; }
  const y0 = A[1], y1 = B[1], y2 = C[1];
  if (y0 === y2 || y2 <= 0 || y0 >= VH) return;
  const bx = B[0] - A[0], cx = C[0] - A[0], by = y1 - y0, cy = y2 - y0;
  const det = bx * cy - cx * by;
  if (det === 0) return;
  const id = 1 / det;
  let a = B[2] - A[2], b = C[2] - A[2];
  const zx = (a * cy - b * by) * id, zy = (b * bx - a * cx) * id;
  a = B[3] - A[3]; b = C[3] - A[3];
  const ux = (a * cy - b * by) * id, uy = (b * bx - a * cx) * id;
  a = B[4] - A[4]; b = C[4] - A[4];
  const vx = (a * cy - b * by) * id, vy = (b * bx - a * cx) * id;
  a = B[5] - A[5]; b = C[5] - A[5];
  const sx = (a * cy - b * by) * id, sy = (b * bx - a * cx) * id;
  a = B[6] - A[6]; b = C[6] - A[6];
  const tx = (a * cy - b * by) * id, ty = (b * bx - a * cx) * id;
  // мип по плотности текселей — иначе дальняя кладка превращается в шум
  const den = Math.max(Math.abs(ux) + Math.abs(vx), Math.abs(uy) + Math.abs(vy));
  let lv = den > 6 ? 3 : den > 3 ? 2 : den > 1.5 ? 1 : 0;
  if (lv > maxMip) lv = maxMip;
  const tex = mips[lv], ls = 6 - lv, m = (1 << ls) - 1;
  const fr = env.fire[0], fg = env.fire[1], fb = env.fire[2];
  const ys = y0 < 0 ? 0 : y0, ye = y2 > VH ? VH : y2;
  const kAC = cx / cy, kAB = by ? bx / by : 0, kBC = y2 > y1 ? (C[0] - B[0]) / (y2 - y1) : 0;
  for (let y = ys; y < ye; y++) {
    let xa = A[0] + (y - y0) * kAC, xb = y < y1 ? A[0] + (y - y0) * kAB : B[0] + (y - y1) * kBC;
    if (xa > xb) { t = xa; xa = xb; xb = t; }
    let x = Math.ceil(xa); const xe = Math.min(W, Math.ceil(xb));
    if (x < 0) x = 0;
    if (x >= xe) continue;
    const dx = x - A[0], dy = y - y0;
    let z = A[2] + dx * zx + dy * zy, u = A[3] + dx * ux + dy * uy, v = A[4] + dx * vx + dy * vy;
    let s = A[5] + dx * sx + dy * sy, q = A[6] + dx * tx + dy * ty;
    for (let i = y * W + x, e = y * W + xe; i < e; i++) {
      if (z > zb[i]) {
        zb[i] = z; tag[i] = curTag;
        const o = ((((v | 0) >> lv) & m) << ls | (((u | 0) >> lv) & m)) * 3, k = i * 3;
        const tr = tex[o], tg = tex[o + 1], tb = tex[o + 2];
        col[k] = tr * (LR * s + fr * q);
        col[k + 1] = tg * (LG * s + fg * q);
        col[k + 2] = tb * (LB * s + fb * q);
      }
      z += zx; u += ux; v += vx; s += sx; q += tx;
    }
  }
}

function shadowTri(A, B, C) {
  let t;
  if (A[1] > B[1]) { t = A; A = B; B = t; }
  if (B[1] > C[1]) { t = B; B = C; C = t; }
  if (A[1] > B[1]) { t = A; A = B; B = t; }
  const y0 = A[1], y1 = B[1], y2 = C[1];
  if (y0 === y2) return;
  const kAC = (C[0] - A[0]) / (y2 - y0), kAB = y1 > y0 ? (B[0] - A[0]) / (y1 - y0) : 0;
  const kBC = y2 > y1 ? (C[0] - B[0]) / (y2 - y1) : 0;
  for (let y = Math.max(0, y0), ye = Math.min(VH, y2); y < ye; y++) {
    let xa = A[0] + (y - y0) * kAC, xb = y < y1 ? A[0] + (y - y0) * kAB : B[0] + (y - y1) * kBC;
    if (xa > xb) { t = xa; xa = xb; xb = t; }
    xa = Math.max(0, Math.ceil(xa)); xb = Math.min(W, Math.ceil(xb));
    if (xa < xb) shadowMask.fill(1, y * W + xa, y * W + xb);
  }
}

const NEAR = 0.35;
function clipProject(V) { // отсечение ближней плоскостью + проекция со снэпом вершин
  const out = [], n = V.length;
  for (let i = 0; i < n; i++) {
    const a = V[i], b = V[(i + 1) % n], ia = a[2] > NEAR, ib = b[2] > NEAR;
    if (ia) out.push(a);
    if (ia !== ib) {
      const t = (NEAR - a[2]) / (b[2] - a[2]), c = [];
      for (let k = 0; k < a.length; k++) c.push(a[k] + (b[k] - a[k]) * t);
      out.push(c);
    }
  }
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < out.length; i++) {
    const v = out[i].slice(), k = cam.f / v[2];
    v[0] = Math.round(cam.cx + v[0] * k); v[1] = Math.round(cam.cy - v[1] * k); v[2] = 1 / v[2];
    if (v[0] < x0) x0 = v[0]; if (v[0] > x1) x1 = v[0];
    if (v[1] < y0) y0 = v[1]; if (v[1] > y1) y1 = v[1];
    out[i] = v;
  }
  return out.length < 3 || x1 < 0 || x0 > W || y1 < 0 || y0 > VH ? null : out;
}

function view(x, y, z) {
  x -= cam.ex; y -= cam.ey; z -= cam.ez;
  return [x * cam.rx + z * cam.rz, x * cam.ux + y * cam.uy + z * cam.uz, x * cam.fx + y * cam.fy + z * cam.fz];
}

function torchAt(p, nx, ny, nz) {
  let q = 0;
  for (const l of lights) {
    const dx = l.p[0] - p[0], dy = l.p[1] - p[1], dz = l.p[2] - p[2], d2 = dx * dx + dy * dy + dz * dz;
    const fall = 1 + d2 / (l.r * l.r), nd = (dx * nx + dy * ny + dz * nz) / Math.sqrt(d2 + 0.01);
    q += (l.i / (fall * fall)) * (nd > 0 ? 0.35 + 0.65 * nd : 0.12);
  }
  return q;
}

/* poly: выпуклый многоугольник.
 * P — точки, UV — текстурные координаты, mat — материал, sh — яркость вершин,
 * n — внешняя нормаль (если задана — задние грани отбрасываются).            */
function poly(P, UV, mat, sh, n) {
  const w = [];
  for (let i = 0; i < P.length; i++) w.push(toWorld(P[i]));
  let nx, ny, nz;
  const a = w[0];
  if (n) {
    nx = n[0]; ny = n[1]; nz = n[2];
    if (model) { nx = n[0] * model.c + n[2] * model.s; nz = -n[0] * model.s + n[2] * model.c; }
  } else {
    const b = w[1], c = w[2];
    const e1 = b[0] - a[0], e2 = b[1] - a[1], e3 = b[2] - a[2];
    const g1 = c[0] - a[0], g2 = c[1] - a[1], g3 = c[2] - a[2];
    nx = e2 * g3 - e3 * g2; ny = e3 * g1 - e1 * g3; nz = e1 * g2 - e2 * g1;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
  }
  const facing = nx * (a[0] - cam.ex) + ny * (a[1] - cam.ey) + nz * (a[2] - cam.ez);
  const isGround = mat.tag === T_GROUND;

  if (env.shadow > 0.05 && !isGround && !mat.noShadow) { // тень на плоскость y = 0
    const S = [], L = env.L;
    let ok = false;
    for (let i = 0; i < w.length; i++) {
      const p = w[i], h = Math.max(0, p[1] - env.floor) / L[1];
      if (p[1] > env.floor + 0.05) ok = true;
      S.push(view(p[0] - L[0] * h, env.floor, p[2] - L[2] * h));
    }
    const q = ok && clipProject(S);
    if (q) for (let i = 2; i < q.length; i++) shadowTri(q[0], q[i - 1], q[i]);
  }

  if (facing > 0) { if (n) return; nx = -nx; ny = -ny; nz = -nz; }

  let tint = mat.tint, fk = mat.fireK || 1, snowLv = 0, name = mat.tex;
  if (env.snow > 0.2 && !mat.noSnow) {
    if (ny > 0.42) { name = "snow"; tint = WHITE; fk = 0.42; } else snowLv = env.snow > 0.7 ? 3 : env.snow > 0.45 ? 2 : 1;
  }
  mips = texture(name, snowLv); maxMip = mat.maxMip === undefined ? 3 : mat.maxMip;
  curTag = mat.tag || T_OBJ;
  if (mat.glow) { LR = mat.glow * tint[0]; LG = mat.glow * tint[1]; LB = mat.glow * tint[2]; }
  else {
    const L = env.L, d = nx * L[0] + ny * L[1] + nz * L[2];
    const nl = isGround ? env.groundSun : d > 0 ? d * 0.85 + 0.15 : 0.15 * Math.max(0, 1 + d * 2), am = 0.78 + 0.3 * ny;
    LR = ((env.amb[0] * am + env.sun[0] * nl) * tint[0]) / 100;
    LG = ((env.amb[1] * am + env.sun[1] * nl) * tint[1]) / 100;
    LB = ((env.amb[2] * am + env.sun[2] * nl) * tint[2]) / 100;
  }
  const bias = zBias, V = [], lit = lights.length > 0 && !mat.glow;
  for (let i = 0; i < w.length; i++) {
    const p = w[i], v = view(p[0], p[1], p[2]);
    v.push(UV ? UV[i][0] : 0, UV ? UV[i][1] : 0, sh ? sh[i] : 1, lit ? torchAt(p, nx, ny, nz) * fk : 0);
    V.push(v);
  }
  const q = clipProject(V);
  if (q && bias !== 1) for (const v of q) v[2] *= bias;
  if (q) for (let i = 2; i < q.length; i++) tri(q[0], q[i - 1], q[i]);
}

const WHITE = [1, 1, 1];
const VOID = { tex: "white", tint: [0.012, 0.011, 0.014], glow: 1, noShadow: true, noSnow: true };
const mat = (tex, tint, extra) => Object.assign({ tex, tint: tint || WHITE }, extra || {});

/* ======================= 5. СТРОИТЕЛЬНЫЕ БЛОКИ ============================ */

// Локальная система координат с поворотами (для покосившихся надгробий и т.п.)
function local(x, y, z, ry, rz, rx) {
  const cy = Math.cos(ry || 0), sy = Math.sin(ry || 0), cz = Math.cos(rz || 0), sz = Math.sin(rz || 0);
  const cx = Math.cos(rx || 0), sx = Math.sin(rx || 0);
  const rot = (p) => {
    let a = p[0] * cz - p[1] * sz, b = p[0] * sz + p[1] * cz, c = p[2];
    const b2 = b * cx - c * sx; c = b * sx + c * cx;
    return [a * cy + c * sy, b2, -a * sy + c * cy];
  };
  return { p: (q) => { const r = rot(q); return [x + r[0], y + r[1], z + r[2]]; }, n: rot };
}
const IDENT = { p: (q) => q, n: (q) => q };

// Стена-прямоугольник, порезанная на сегменты (меньше искажений аффинной текстуры)
function wall(T, a, b, y0, y1, m, k, nrm, dark) {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.sqrt(dx * dx + dz * dz), h = y1 - y0;
  const nu = clamp(Math.ceil(len / 12), 1, 5), nv = clamp(Math.ceil(h / 12), 1, 5);
  const d0 = dark === undefined ? 0.55 : dark;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u0 = i / nu, u1 = (i + 1) / nu, v0 = j / nv, v1 = (j + 1) / nv;
    const A = [a[0] + dx * u0, y0 + h * v0, a[1] + dz * u0], B = [a[0] + dx * u1, y0 + h * v0, a[1] + dz * u1];
    const C = [B[0], y0 + h * v1, B[2]], D = [A[0], y0 + h * v1, A[2]];
    const uv = (u, v) => [u * len * k, (h - v * h) * k];
    const s0 = lerp(d0, 1, v0), s1 = lerp(d0, 1, v1);
    poly([T.p(A), T.p(B), T.p(C), T.p(D)], [uv(u0, v0), uv(u1, v0), uv(u1, v1), uv(u0, v1)], m, [s0, s0, s1, s1], nrm && T.n(nrm));
  }
}

function box(x0, y0, z0, x1, y1, z1, m, k, T, dark) {
  T = T || IDENT; k = k || 6;
  wall(T, [x0, z0], [x1, z0], y0, y1, m, k, [0, 0, -1], dark);
  wall(T, [x1, z1], [x0, z1], y0, y1, m, k, [0, 0, 1], dark);
  wall(T, [x0, z1], [x0, z0], y0, y1, m, k, [-1, 0, 0], dark);
  wall(T, [x1, z0], [x1, z1], y0, y1, m, k, [1, 0, 0], dark);
  const top = [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
  const uv = [[0, 0], [(x1 - x0) * k, 0], [(x1 - x0) * k, (z1 - z0) * k], [0, (z1 - z0) * k]];
  poly(top.map(T.p), uv, m, null, T.n([0, 1, 0]));
  poly(top.map((p) => T.p([p[0], y0, p[2]])), uv, m, [0.5, 0.5, 0.5, 0.5], T.n([0, -1, 0]));
}

// n-гранная башня: o = { k, rot, jag, dark, open, rng }. jag — рваный верх руины
function prism(cx, cz, r0, r1, y0, y1, n, m, o) {
  o = o || {};
  const k = o.k || 6, rot = o.rot === undefined ? Math.PI / n : o.rot, T = o.T || IDENT;
  const h = y1 - y0, nv = clamp(Math.ceil(h / 14), 1, 5), seg = 2 * Math.PI * Math.max(r0, r1) / n * k;
  const top = [];
  for (let i = 0; i < n; i++) top.push(o.jag ? y1 - o.rng() * o.jag : y1);
  const pt = (i, y) => {
    const a = rot + ((i % n) * 2 * Math.PI) / n, r = lerp(r0, r1, (y - y0) / h);
    return T.p([cx + Math.sin(a) * r, y, cz + Math.cos(a) * r]);
  };
  const d0 = o.dark === undefined ? 0.55 : o.dark;
  for (let i = 0; i < n; i++) {
    const a = rot + ((i + 0.5) * 2 * Math.PI) / n, sl = (r0 - r1) / h, l = 1 / Math.sqrt(1 + sl * sl);
    const nrm = T.n([Math.sin(a) * l, sl * l, Math.cos(a) * l]);
    const ta = top[i], tb = top[(i + 1) % n];
    for (let j = 0; j < nv; j++) {
      const v0 = j / nv, v1 = (j + 1) / nv;
      const ya = lerp(y0, ta, v0), yb = lerp(y0, tb, v0), yc = lerp(y0, tb, v1), yd = lerp(y0, ta, v1);
      const s0 = lerp(d0, 1, v0), s1 = lerp(d0, 1, v1);
      const P = r1 === 0 && j === nv - 1 && !o.jag
        ? [pt(i, ya), pt(i + 1, yb), pt(i, y1)] : [pt(i, ya), pt(i + 1, yb), pt(i + 1, yc), pt(i, yd)];
      const uv = [[i * seg, (y1 - ya) * k], [(i + 1) * seg, (y1 - yb) * k], [(i + 1) * seg, (y1 - yc) * k], [i * seg, (y1 - yd) * k]];
      if (P.length === 3) { uv[2][0] = (i + 0.5) * seg; uv.length = 3; }
      poly(P, uv, m, [s0, s0, s1, s1], o.jag ? null : nrm);
    }
  }
  if (r1 > 0 && !o.jag && !o.open) {
    const P = [], uv = [];
    for (let i = 0; i < n; i++) {
      const a = rot + (i * 2 * Math.PI) / n;
      P.push(T.p([cx + Math.sin(a) * r1, y1, cz + Math.cos(a) * r1])); uv.push([Math.sin(a) * r1 * k + 32, Math.cos(a) * r1 * k + 32]);
    }
    poly(P, uv, m, null, T.n([0, 1, 0]));
  }
}

// Зубцы по верху круглой башни
function crown(cx, cz, r, y, h, n, m, skip) {
  prism(cx, cz, r * 1.02, r * 1.2, y - h * 0.9, y, n, m, { dark: 0.4 });
  for (let i = 0; i < n * 2; i++) {
    if (skip && skip() < 0.22) continue;
    const a = (i * Math.PI) / n, w = (Math.PI * r * 1.15) / n / 2;
    const T = local(cx + Math.sin(a) * r * 1.08, y, cz + Math.cos(a) * r * 1.08, a);
    box(-w * 0.62, 0, -0.35, w * 0.62, h, 0.35, m, 6, T, 0.9);
  }
}

// Зубцы вдоль стены от (x0,z0) до (x1,z1)
function battlement(x0, z0, x1, z1, y, step, h, m, skip) {
  const dx = x1 - x0, dz = z1 - z0, l = Math.sqrt(dx * dx + dz * dz), n = Math.floor(l / step), ry = Math.atan2(-dz, dx);
  for (let i = 0; i < n; i++) {
    const hh = skip ? h * (skip() < 0.25 ? 0.25 : 1) : h, t = (i + 0.5) / n;
    box(-step * 0.29, 0, -0.45, step * 0.29, hh, 0.45, m, 6, local(x0 + dx * t, y, z0 + dz * t, ry), 0.9);
  }
}

// Стрельчатый проём: точки в плоскости стены; (x,y,z) — середина низа, ry — поворот стены
function lancet(x, y, z, w, h, m, ry, sh, uvMap) {
  const T = local(x, y, z, ry || 0), P = [[-w / 2, 0, 0], [w / 2, 0, 0]], sp = Math.max(h - w * 1.05, h * 0.35);
  const arc = [[1, 0], [0.93, 0.32], [0.74, 0.62], [0.42, 0.86], [0, 1]];
  for (const a of arc) P.push([(w / 2) * a[0], sp + (h - sp) * a[1], 0]);
  for (let i = 3; i >= 0; i--) P.push([(-w / 2) * arc[i][0], sp + (h - sp) * arc[i][1], 0]);
  const k = uvMap || 6;
  zBias = 1.008;
  poly(P.map(T.p), P.map((p) => [p[0] * k + 32, (h - p[1]) * k]), m, sh ? P.map((p) => lerp(sh[0], sh[1], p[1] / h)) : null);
  zBias = 1;
}

// Лента, всегда повёрнутая к камере: ветви, корни, перья, прутья. Тонкие — линией в 1 пиксель
function ribbon(p, q, w0, w1, m, sh) {
  p = toWorld(p); q = toWorld(q);
  const A = project(p), B = project(q);
  if (!A || !B) return;
  const pa = (w0 * cam.f) / A[2], pb = (w1 * cam.f) / B[2], s = sh || 1;
  if (pa < 1.6 && pb < 1.6) return line3(A, B, m, s, p, q);
  const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
  const vx = p[0] - cam.ex, vy = p[1] - cam.ey, vz = p[2] - cam.ez;
  let nx = dy * vz - dz * vy, ny = dz * vx - dx * vz, nz = dx * vy - dy * vx;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
  const ws = Math.max(w0, (1.3 * A[2]) / cam.f) / 2, we = Math.max(w1, (1.2 * B[2]) / cam.f) / 2;
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz) * 7, sv = model; model = null;
  const ov = (w1 * 0.3) / (len / 7 || 1); q = [q[0] + dx * ov, q[1] + dy * ov, q[2] + dz * ov]; // нахлёст стыков
  const a = [p[0] - nx * ws, p[1] - ny * ws, p[2] - nz * ws], b = [p[0] + nx * ws, p[1] + ny * ws, p[2] + nz * ws];
  const c = [q[0] + nx * we, q[1] + ny * we, q[2] + nz * we], d = [q[0] - nx * we, q[1] - ny * we, q[2] - nz * we];
  const lf = nx * env.L[0] + ny * env.L[1] > 0 ? 0.45 : 1.25, rt = 1.7 - lf;
  poly([a, b, c, d], [[0, 0], [w0 * 14, 0], [w1 * 14, len], [0, len]], m, [lf * s, rt * s, rt * s, lf * s]);
  model = sv;
}

function line3(A, B, m, s, p, q) {
  const n = Math.max(Math.abs(B[0] - A[0]), Math.abs(B[1] - A[1])) | 0;
  if (n > 600) return;
  const lum = m.glow ? 200 * m.glow : 70 * s, fq = lights.length && !m.glow ? torchAt(p, 0, 0, -1) * 60 : 0;
  const r = m.glow ? lum * m.tint[0] : lum * m.tint[0] * (env.amb[0] + env.sun[0] * 0.3) / 100 + fq * env.fire[0];
  const g = m.glow ? lum * m.tint[1] : lum * m.tint[1] * (env.amb[1] + env.sun[1] * 0.3) / 100 + fq * env.fire[1];
  const b = m.glow ? lum * m.tint[2] : lum * m.tint[2] * (env.amb[2] + env.sun[2] * 0.3) / 100 + fq * env.fire[2];
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0, x = Math.round(A[0] + (B[0] - A[0]) * t), y = Math.round(A[1] + (B[1] - A[1]) * t);
    if (x < 0 || y < 0 || x >= W || y >= VH) continue;
    const k = y * W + x, z = 1 / (A[2] + (B[2] - A[2]) * t);
    if (z > zb[k]) { zb[k] = z; tag[k] = m.tag || T_OBJ; col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = b; }
  }
  if (env.shadow > 0.05 && !m.noShadow) {
    const L = env.L, f = (P) => { const h = Math.max(0, P[1] - env.floor) / L[1]; return project([P[0] - L[0] * h, env.floor, P[2] - L[2] * h]); };
    const a = f(p), c = f(q);
    if (!a || !c) return;
    const k = Math.min(500, Math.max(Math.abs(c[0] - a[0]), Math.abs(c[1] - a[1])) | 0);
    for (let i = 0; i <= k; i++) {
      const t = k ? i / k : 0, x = Math.round(lerp(a[0], c[0], t)), y = Math.round(lerp(a[1], c[1], t));
      if (x >= 0 && y >= 0 && x < W && y < VH) shadowMask[y * W + x] = 1;
    }
  }
}

// Корявое мёртвое дерево
function tree(p, h, w, m, rng, o) {
  o = o || {};
  const grow = (a, dir, len, wd, depth) => {
    const n = depth === 0 ? 5 : 3;
    let q = a, d = dir;
    for (let i = 0; i < n; i++) {
      const bend = depth === 0 ? (o.bend || 0.28) : 0.5;
      d = [d[0] + (rng() - 0.5) * bend, d[1] + (rng() - 0.42) * bend * 0.6, d[2] + (rng() - 0.5) * bend * 0.6];
      const l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); d = d.map((v) => v / l);
      const e = [q[0] + (d[0] * len) / n, q[1] + (d[1] * len) / n, q[2] + (d[2] * len) / n];
      const wa = wd * (1 - (i / n) * 0.55), wb = wd * (1 - ((i + 1) / n) * 0.55);
      ribbon(q, e, wa, wb, m, o.shade);
      q = e;
      if (depth < (o.depth || 3) && (depth > 0 || i >= (o.first || 2) - 1)) {
        const cnt = depth === 0 ? 2 : 1;
        for (let c = 0; c < cnt; c++) {
          const side = c === 0 ? 1 : -1, sg = depth === 0 ? side : rng() < 0.5 ? -1 : 1;
          const nd = [d[0] * 0.45 + sg * (0.6 + rng() * 0.5), d[1] * 0.5 + 0.12 + rng() * 0.45, d[2] * 0.4 + (rng() - 0.5) * 0.8];
          grow(q, nd, len * (0.42 + rng() * 0.22), wb * 0.52, depth + 1);
        }
      }
    }
  };
  for (let i = 0; i < 5; i++) { // корни
    const a = (i / 5) * 6.283 + rng(), r = w * (0.9 + rng() * 0.9);
    ribbon([p[0], p[1] + w * 0.9, p[2]], [p[0] + Math.sin(a) * r, p[1] - 0.15, p[2] + Math.cos(a) * r * 0.6], w * 0.6, w * 0.15, m, 0.7 * (o.shade || 1));
  }
  grow(p, [o.lean || 0, 1, 0], h, w, 0);
}

// Земля: сетка, сгущённая к камере. hf(x,z) — высота
function terrain(hf, m, o) {
  const zs = o.zs, nx = o.nx || 14, k = o.k || 5, rows = [];
  for (const z of zs) {
    const row = [], half = o.half ? o.half(z) : 6 + (z - cam.ez) * (W / 2 / cam.f) * 1.25;
    for (let i = 0; i <= nx; i++) {
      const x = (o.cx || 0) + ((i / nx) * 2 - 1) * half;
      row.push([x, hf(x, z), z]);
    }
    rows.push(row);
  }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < nx; i++) {
    const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i + 1], d = rows[j + 1][i];
    const s = (p) => 0.72 + vnoise(p[0] * 0.21 + 40, p[2] * 0.21 + 40, 64) * 0.5;
    const uv = (p) => [p[0] * k + 6400, p[2] * k + 6400];
    poly([a, b, c], [uv(a), uv(b), uv(c)], m, [s(a), s(b), s(c)]);
    poly([a, c, d], [uv(a), uv(c), uv(d)], m, [s(a), s(c), s(d)]);
  }
}

// Низкополигональная горная гряда
function ridge(z, x0, x1, n, base, hf, m, rng) {
  const A = [], B = [], C = [];
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n), h = hf(i / n, i) * (0.8 + rng() * 0.4);
    A.push([x + (rng() - 0.5) * (x1 - x0) / n * 0.7, base + h, z]);
    B.push([x + (rng() - 0.5) * (x1 - x0) / n * 0.8, base + h * (0.35 + rng() * 0.25), z - 8 - rng() * 8]);
    C.push([x, base, z - 20]);
  }
  for (let i = 0; i < n; i++) {
    const f = (a, b, c) => poly([a, b, c], [a, b, c].map((p) => [p[0] * 1.6 + 640, p[1] * 1.6 + 640]), m);
    f(A[i], A[i + 1], B[i]); f(A[i + 1], B[i + 1], B[i]);
    f(B[i], B[i + 1], C[i]); f(B[i + 1], C[i + 1], C[i]);
  }
}

// Тело вращения с «складками» (мантии статуй)
function lathe(cx, cz, prof, n, m, o) {
  o = o || {};
  const pt = (i, r, y) => {
    const a = (i / n) * 2 * Math.PI, f = 1 + (i & 1 ? (o.flute || 0) : 0);
    return [cx + Math.sin(a) * r * f * (o.sx || 1), y, cz + Math.cos(a) * r * f * (o.sz || 1)];
  };
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < n; i++) {
    const [y0, r0] = prof[j], [y1, r1] = prof[j + 1], P = [pt(i, r0, y0), pt(i + 1, r0, y0), pt(i + 1, r1, y1), pt(i, r1, y1)];
    const u = 64 / n * 2, s = i & 1 ? 0.62 : 1;
    poly(P, [[i * u, -y0 * 5 + 640], [(i + 1) * u, -y0 * 5 + 640], [(i + 1) * u, -y1 * 5 + 640], [i * u, -y1 * 5 + 640]], m, [s, 1.62 - s, 1.62 - s, s]);
  }
}

/* ================= 6. СПРАЙТЫ: СТРАННИК, КОСТЁР, ВОРОНЫ =================== */

const SPR_PILGRIM = [
  "...............s.",
  ".....##.......sss",
  "....#dd#.......s.",
  "...#dmdd#......s.",
  "...#dmkd#......s.",
  "...#ddkd#......s.",
  "...##dkd#......s.",
  "..#mddkdd##....s.",
  ".#mmdkdddmd#...s.",
  ".#mddkddmdmd#..s.",
  ".#mddkddmddmd##s.",
  ".#mddkddmdddmdhh.",
  "..#mdkddmdd#dd#s.",
  "..#mdkdddmd#.#.s.",
  "..#mdkddmdd#...s.",
  "..#mddkdmdd#...s.",
  "..#mddkdmddd#..s.",
  ".#mdddkddmdd#..s.",
  ".#mddkdddmddd#.s.",
  ".#mddkddddmdd#.s.",
  ".#mddkddddmddd#s.",
  "#mdddkdddddmdd#s.",
  "#mddkddddddmddd#.",
  "#md#dkdd#ddmd#d#.",
  "##..#kd#.#dd#.##.",
  "....##....##.....",
];
const SPR_PILGRIM_S = [
  "..........s.",
  "...##....sss",
  "..#dd#....s.",
  "..#mk#....s.",
  "..##k##...s.",
  ".#mdkdm#..s.",
  ".#mdkdmd##s.",
  ".#mdkddmdhh.",
  "..#mkdmd#.s.",
  "..#mkddm#.s.",
  ".#mdkddmd#s.",
  ".#mdkdddm#s.",
  ".#mdkdddmd#.",
  "#md#kdd#dm#.",
  "##..#d#..##.",
];

function putPixel(x, y, z, r, g, b, t) {
  if (x < 0 || y < 0 || x >= W || y >= VH) return;
  const i = y * W + x;
  if (z < zb[i]) return;
  zb[i] = z; tag[i] = t || T_SPRITE; col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
}

// Одинокий странник. Тень отбрасывает силуэт плаща
function pilgrim(p) {
  const s = project(p);
  if (!s) return;
  const S = VH < 130 ? SPR_PILGRIM_S : SPR_PILGRIM, h = S.length, w = S[0].length;
  const x0 = Math.round(s[0] - w * 0.4), y0 = Math.round(s[1]) - h + 1, z = 1 / (s[2] - 0.4);
  const q = Math.min(1.1, torchAt([p[0], p[1] + 1, p[2]], 0, 0, -1) * 1.4);
  const fire = lights[0], fromRight = fire ? fire.p[0] > p[0] : env.L[0] > 0;
  const a = env.amb, u = env.sun, base = [8 + a[0] * 0.16 + u[0] * 0.05, 7 + a[1] * 0.15 + u[1] * 0.05, 8 + a[2] * 0.16 + u[2] * 0.05];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = S[y][x];
    if (c === ".") continue;
    let k = c === "#" ? 0.35 : c === "k" ? 0.25 : c === "d" ? 0.8 : c === "m" ? 1.5 : c === "h" ? 2 : 1.9;
    let r = base[0] * k, g = base[1] * k, b = base[2] * k;
    if (c !== "k") { // контровой свет костра / солнца по краю силуэта
      const e = fromRight ? S[y][x + 1] : S[y][x - 1], e2 = fromRight ? S[y][x + 2] : S[y][x - 2], rim = !e || e === "." ? 1.15 : !e2 || e2 === "." ? 0.75 : c === "#" ? 0.08 : 0.2;
      r += rim * (q * 190 + u[0] * 0.7 * env.rim); g += rim * (q * 92 + u[1] * 0.7 * env.rim); b += rim * (q * 32 + u[2] * 0.7 * env.rim);
    }
    putPixel(x0 + x, y0 + y, z, r, g, b);
  }
  if (env.shadow > 0.05) { // реальные мировые размеры берём из высоты спрайта на экране
    const H1 = ((h - 1) * s[2]) / cam.f, R = H1 * 0.3, L = env.L, S2 = [];
    const f = (dx, y) => { const t = y / L[1]; return view(p[0] + dx - L[0] * t, env.floor, p[2] - L[2] * t); };
    S2.push(f(-R, 0), f(R, 0), f(R * 0.8, H1 * 0.7), f(R * 0.2, H1), f(-R * 0.2, H1), f(-R * 0.8, H1 * 0.7));
    const c = clipProject(S2);
    if (c) for (let i = 2; i < c.length; i++) shadowTri(c[0], c[i - 1], c[i]);
  }
}

// Костёр: меч в груде пепла и костей, языки пламени каждый раз новые
let glows = [];
function bonfire(p, k, rng) {
  const s = project(p);
  if (!s) return;
  const u = Math.max(0.55, (VH < 130 ? 0.62 : 1) * (k || 1)), x0 = Math.round(s[0]), y0 = Math.round(s[1]), z = 1 / (s[2] - 0.2);
  const w = Math.round(6 * u), fh = Math.round(13 * u), str = env.fireLevel;
  for (let x = -w; x <= w; x++) {
    const hh = Math.round(3.2 * u * (1 - (x * x) / (w * w + 1)) + rng() * 0.8);
    for (let y = 0; y <= hh; y++) {
      const c = rng() < 0.18 ? 60 : 16;
      putPixel(x0 + x, y0 - y, z, c + 26 * str, c * 0.8 + 9 * str, c * 0.7);
    }
  }
  const sw = Math.round(16 * u);
  for (let y = 2; y <= sw; y++) putPixel(x0, y0 - y, z * 1.0001, 74, 60, 50);
  for (let x = -Math.round(2 * u); x <= Math.round(2 * u); x++) putPixel(x0 + x, y0 - Math.round(sw * 0.74), z * 1.0001, 82, 66, 52);
  for (let x = -w; x <= w; x++) {
    const n = Math.abs(x) / (w + 0.5), top = fh * (1 - n * n) * (0.45 + rng() * 0.6) * (0.55 + 0.45 * str);
    for (let y = 1; y < top; y++) {
      const t = y / fh + n * 0.5;
      const c = t < 0.3 ? [250, 204, 124] : t < 0.52 ? [228, 142, 54] : t < 0.78 ? [176, 80, 26] : [104, 34, 16];
      if (rng() < 0.93) putPixel(x0 + x, y0 - 1 - y, z * 1.0002, c[0], c[1], c[2], T_GLOW);
    }
  }
  for (let i = 0; i < 9 * u; i++) { // искры
    const y = rng() * fh * 2.6 + fh * 0.6;
    putPixel(x0 + Math.round((rng() - 0.5) * (6 + y * 0.7)), y0 - Math.round(y), z, 220, 120, 40, T_GLOW);
  }
  glows.push({ x: x0, y: y0 - fh * 0.4, z, r: Math.min(W, VH) * 0.3 * (0.5 + u * 0.5), c: [150, 66, 20], i: 0.75 * str });
}
// Далёкая жаровня: пара тлеющих пикселей, свет на стене и слабый ореол
const brazierLight = (p) => { const q = toWorld(p); lights.push({ p: [q[0], q[1] + 0.6, q[2] - 1], r: 4.5, i: 0.95 * env.fireLevel }); };
function brazier(p) {
  const s = project(toWorld(p));
  if (!s) return;
  const X = Math.round(s[0]), Y = Math.round(s[1]), z = 1 / (s[2] - 1.5), big = VH > 130;
  for (const [a, b, c] of big ? [[0, 0, 2], [1, 0, 2], [0, -1, 2], [1, -1, 1], [0, -2, 1], [-1, 0, 1], [0, -3, 0], [2, 0, 0]] : [[0, 0, 2], [0, -1, 1]])
    putPixel(X + a, Y + b, z, [140, 214, 246][c], [52, 118, 186][c], [18, 40, 98][c], T_GLOW);
  glows.push({ x: X, y: Y, z, r: Math.min(W, VH) * 0.085, c: [150, 62, 18], i: 0.62 * env.fireLevel });
}
const addFire = (p, r, i) => lights.push({ p: [p[0], p[1] + 1.4, p[2]], r: r || 7, i: (i || 1.5) * env.fireLevel });

// Ворон: силуэт в небе или на ветке
function crow(x, y, z, size, rng) {
  const s = project(toWorld([x, y, z]));
  if (!s) return;
  const X = Math.round(s[0]), Y = Math.round(s[1]), q = 1 / s[2], up = rng() < 0.5 ? -1 : 1;
  for (let i = -size; i <= size; i++) putPixel(X + i, Y + Math.round(Math.abs(i) * 0.55 * up) - (Math.abs(i) === size ? up : 0), q, 8, 8, 10);
  putPixel(X, Y + 1, q, 8, 8, 10); putPixel(X + 1, Y, q, 8, 8, 10);
}
function crowSit(p) {
  const s = project(toWorld(p));
  if (!s) return;
  const X = Math.round(s[0]), Y = Math.round(s[1]), z = 1 / (s[2] - 0.3);
  for (const [a, b] of [[0, 0], [1, 0], [-1, 1], [0, 1], [1, 1], [-1, 2], [0, 2], [-2, 3], [2, 0]]) putPixel(X + a, Y - 3 + b, z, 9, 9, 11);
}

/* ============================ 7. ШЕСТЬ МИРОВ ============================== */

const seq = (a, b, n, p) => { const r = []; for (let i = 0; i <= n; i++) r.push(a + (b - a) * Math.pow(i / n, p || 1)); return r; };
const winGlow = () => ({ tex: "white", tint: [0.86, 0.4, 0.13], glow: 0.9 * env.lampLevel, tag: T_GLOW, noShadow: true, noSnow: true });

const BIOMES = {

  /* 1. Замок на утёсе; к воротам ведёт каменный мост над туманной пропастью */
  kingdom: {
    name: "FORGOTTEN KINGDOM",
    cam: { tall: { eye: [-3.4, 4.6, -15], at: [2.5, 19, 50], fov: 62 }, wide: { eye: [-3, 3.3, -15], at: [2, 13.4, 50], fov: 50 } },
    disc: { dawn: [0.78, 0.2], day: [0.72, 0.18], dusk: [0.24, 0.42], night: [0.2, 0.2] },
    tint: [0.98, 1, 1.05], haze: [96, 100, 108], hazeK: 0.12, dens: 0.0085,
    mist: { y: -4, h: 7, a: 0.9 },
    lines: ["THE THRONE STANDS EMPTY", "NO KING REMAINS", "THE GATE WILL NOT OPEN", "THE BELLS FORGOT THEIR SONG", "THE AGE OF ASH"],
    build(rng, live) {
      const st = mat("stone", [0.92, 0.94, 1]), dk = mat("stone", [0.68, 0.7, 0.78]), rf = mat("roof", [0.95, 0.95, 1.1]);
      const rk = mat("rock", [0.72, 0.74, 0.8]), pv = mat("paving", [1, 0.98, 0.94], { tag: T_GROUND });
      const F = [2.7, 0, 0.4]; addFire(F, 7, 1.7); const br = [[-6, 5, 38], [6, 5, 38]]; br.forEach(brazierLight);
      ridge(230, -260, 260, 22, -20, (t) => 40 + 46 * Math.abs(Math.sin(t * 9 + 1)) + 26 * Math.sin(t * 3), mat("rock", [0.6, 0.62, 0.7]), rng);
      // полотно моста
      for (let z = -16; z < 40; z += 4) for (let x = -4; x < 4; x += 4) {
        if (z > 14 && z < 21 && x === 0) continue; // обвалившийся пролёт
        poly([[x, 0, z], [x + 4, 0, z], [x + 4, 0, z + 4], [x, 0, z + 4]], [[x * 8, z * 8], [x * 8 + 32, z * 8], [x * 8 + 32, z * 8 + 32], [x * 8, z * 8 + 32]], pv, [1, 0.94, 1.02, 0.9]);
      }
      box(-4.6, -3.2, -16, -4, 0.02, 40, st, 6); box(4, -3.2, -16, 4.6, 0.02, 14, st, 6); box(4, -3.2, 21, 4.6, 0.02, 40, st, 6);
      for (let z = -14; z < 40; z += 4.5) for (const s of [-1, 1]) { // разбитый парапет
        const h = rng() < 0.28 ? 0.35 : 1.15; if (s > 0 && z > 12 && z < 21) continue;
        box(s * 4.4 - 0.4, 0, z, s * 4.4 + 0.4, h, z + 3.4, st, 7);
        box(s * 4.4 - 0.6, 0, z + 3.4, s * 4.4 + 0.6, 1.9 * (rng() < 0.2 ? 0.5 : 1), z + 4.5, st, 7);
      }
      for (const z of [-2, 12, 26, 39]) box(-4.4, -40, z - 1.6, 4.4, -1, z + 1.6, dk, 4); // быки
      // утёс
      prism(2, 74, 52, 40, -46, 2, 11, rk, { k: 2.4, jag: 7, rng });
      prism(4, 80, 36, 25, -4, 13, 9, rk, { k: 2.6, jag: 4, rng });
      // надвратный замок
      box(-7, 0, 41, 7, 17, 49, st, 5); battlement(-7, 41, 7, 41, 17, 2, 1.7, st, rng);
      lancet(0, 0, 40.9, 8, 12.4, dk); lancet(0, 0, 40.8, 6.8, 11.2, st, 0, [0.6, 0.35]); lancet(0, 0, 40.7, 5.6, 10, VOID);
      for (let i = -2; i <= 2; i++) ribbon([i, 10 - Math.abs(i) * 1.1, 39.8], [i, 4 + (i & 1) * 1.6, 39.8], 0.22, 0.12, mat("stone", [0.35, 0.35, 0.4]));
      for (const s of [-1, 1]) {
        prism(s * 9.4, 43, 5, 4.3, -10, 23, 9, st, { k: 5 }); crown(s * 9.4, 43, 4.3, 23, 1.9, 9, st, rng);
        lancet(s * 9.4 - s * 0.6, 13, 38.3, 1, 3.4, VOID);
        // куртины уходят вбок и вглубь
        const T = local(s * 13, -8, 45, s * 0.42);
        box(s > 0 ? 0 : -72, 0, 0, s > 0 ? 72 : 0, 20, 4, dk, 5, T);
        for (let i = 1; i < 28; i++) if (rng() > 0.2) box(s * i * 2.5 - 0.7, 20, 0, s * i * 2.5 + 0.7, 21.8, 0.9, dk, 6, T, 0.9);
        prism(s * 38, 56, 5.4, 4.8, -20, 19 + s * 3, 8, dk, { k: 5 }); crown(s * 38, 56, 4.8, 19 + s * 3, 2, 8, dk, rng);
        prism(s * 66, 69, 6, 5.2, -20, 27, 8, dk, { k: 5, jag: 7, rng, open: true });
      }
      prism(-38, 56, 5.6, 0, 18, 30, 8, rf, { k: 4 });
      // донжон с угловыми башенками
      box(-9, 8, 66, 11, 45, 86, st, 4.4); battlement(-9, 66, 11, 66, 45, 2.4, 2, st, rng);
      for (const [x, z, h] of [[-9, 66, 52], [11, 66, 50], [-9, 86, 50], [11, 86, 54]]) {
        prism(x, z, 2.7, 2.5, 34, h, 7, dk, { k: 5 }); prism(x, z, 3.3, 0, h, h + 11, 7, rf, { k: 5 });
      }
      for (const x of [-5, 1, 7]) lancet(x, 32, 65.8, 2, 6.4, live() < 0.3 ? winGlow() : VOID);
      for (const x of [-3, 5]) lancet(x, 21, 65.8, 1.4, 4.4, VOID);
      // исполинская башня со шпилем
      prism(20, 84, 7.4, 6.2, 0, 66, 9, dk, { k: 4 }); prism(20, 84, 8, 7.8, 62, 67, 9, st, { k: 5 });
      for (let i = 0; i < 9; i += 1) { const a = Math.PI / 9 + (i / 9) * 6.283; prism(20 + Math.sin(a) * 7.6, 84 + Math.cos(a) * 7.6, 0.8, 0, 66, 73, 4, rf); }
      prism(20, 84, 6.6, 0, 67, 98, 9, rf, { k: 4 });
      for (const [y, o] of [[56, 0], [40, 1], [26, 0]]) lancet(18 - o * 3, y, 76.9 + o * 0.6, 1.8, 6, y === 56 ? winGlow() : VOID);
      // сломанная башня и висячая галерея
      prism(-22, 78, 6.2, 5.6, -4, 50, 8, st, { k: 4.4, jag: 15, rng, open: true });
      for (const [y, x] of [[34, -21], [20, -24]]) lancet(x, y, 71.4, 1.6, 5, VOID);
      box(-17, 27, 76, -9, 31, 80, dk, 5); for (const x of [-15.4, -12.6, -9.8]) lancet(x, 27.6, 75.8, 1.6, 2.6, VOID);
      // рваные знамёна
      for (const x of [-5.6, 5.6]) poly([[x - 0.9, 15.5, 40.7], [x + 0.9, 15.5, 40.7], [x + 0.8, 8.6, 40.7], [x + 0.1, 7.2, 40.7], [x - 0.5, 9.4, 40.7]], null, mat("white", [0.2, 0.045, 0.05], { noSnow: true }), [1, 1, 0.5, 0.5, 0.6]);
      for (let i = 0; i < 6; i++) crow(8 + live() * 30, 44 + live() * 26, 60, VH < 130 ? 1 : 2, live);
      br.forEach(brazier); bonfire(F, 0.9, live); pilgrim([-0.6, 0, 2.6]);
    },
  },

  /* 2. Чёрный лес: тропа к каменной арке, которую пожирает исполинское дерево */
  forest: {
    name: "THE BLACK FOREST",
    cam: { tall: { eye: [0.5, 2.9, -9], at: [0.2, 9.6, 26], fov: 60 }, wide: { eye: [0.5, 2.7, -9], at: [0.2, 7.4, 26], fov: 42 } },
    disc: { dawn: [0.66, 0.2], day: [0.6, 0.12], dusk: [0.6, 0.4], night: [0.74, 0.16] },
    tint: [0.9, 1.02, 0.94], haze: [64, 82, 70], hazeK: 0.3, dens: 0.02,
    mist: { y: 0.4, h: 2.8, a: 0.72 },
    lines: ["THE TREES ARE LISTENING", "DO NOT LEAVE THE PATH", "SOMETHING BREATHES HERE", "ROOTS DRINK OLD BLOOD", "NO BIRDS SING"],
    build(rng, live) {
      const bk = mat("bark", [0.72, 0.72, 0.72]), far = mat("bark", [0.6, 0.64, 0.62]), st = mat("stone", [0.9, 0.95, 0.86]);
      const F = [3, 0, 7.5]; addFire(F, 5.5, 1.25);
      const path = (z) => Math.sin(z * 0.16) * 1.3;
      terrain((x, z) => Math.max(0, Math.abs(x - path(z)) - 2.4) * 0.16 * (0.5 + vnoise(x * 0.3 + 30, z * 0.3 + 30, 64)), mat("ground", [0.86, 0.92, 0.78], { tag: T_GROUND }), { zs: seq(-8.5, 70, 17, 1.8), nx: 14 });
      for (let z = -7; z < 26; z += 1.5) for (let i = 0; i < 2; i++) { // плиты тропы
        if (rng() < 0.3) continue;
        const x = path(z) + (i - 0.5) * 1.6 + (rng() - 0.5) * 0.6, w = 0.55 + rng() * 0.35;
        poly([[x - w, 0.05, z - 0.55], [x + w, 0.05, z - 0.5], [x + w * 0.9, 0.05, z + 0.55], [x - w, 0.05, z + 0.5]], [[0, 0], [12, 0], [12, 8], [0, 8]], mat("stone", [1, 1, 0.92], { tag: T_GROUND }));
      }
      // дальние стволы — слоями тонут в тумане
      for (let i = 0; i < 46; i++) {
        const z = 30 + rng() * 46, x = (rng() - 0.5) * (40 + z * 1.6), w = 0.7 + rng() * 1.3;
        if (Math.abs(x) < 8 && z < 48) continue;
        const l = (rng() - 0.5) * 5, h = 30 + rng() * 16;
        ribbon([x, -0.5, z], [x + l * 0.4, h * 0.45, z], w, w * 0.8, far); ribbon([x + l * 0.4, h * 0.45, z], [x + l, h, z], w * 0.8, w * 0.5, far);
        for (let b = 0; b < 3; b++) { const y = h * (0.3 + rng() * 0.45), s = rng() < 0.5 ? -1 : 1; ribbon([x + l * 0.4, y, z], [x + l * 0.4 + s * (3 + rng() * 4), y + 2 + rng() * 4, z], w * 0.35, 0.1, far); }
      }
      // каменная арка
      const g = 31;
      for (const s of [-1, 1]) {
        box(s * 5.4 - 1.9, 0, g, s * 5.4 + 1.9, 13.5, g + 4, st, 5); box(s * 5.4 - 2.4, 0, g - 0.6, s * 5.4 + 2.4, 1.7, g + 4, st, 6);
        box(s * 5.4 - 2.3, 12.4, g - 0.5, s * 5.4 + 2.3, 13.8, g + 4, st, 6);
      }
      box(-3.6, 0, g + 1.2, 3.6, 13.5, g + 3.6, mat("stone", [0.6, 0.64, 0.6]), 5);
      lancet(0, 0, g + 1.1, 6.6, 12.6, mat("stone", [0.8, 0.84, 0.76])); lancet(0, 0, g + 1, 5.4, 11.2, VOID);
      box(-8.4, 13.8, g - 0.4, 7.4, 16.6, g + 4, st, 5, local(0, 0, 0, 0, 0.018)); box(-5, 16.8, g, 3.4, 18.4, g + 3.4, st, 5, local(0, 0, 0, 0, -0.03));
      for (let i = 0; i < 3; i++) { const x = (i - 1) * 3.4; lancet(x, 14.4, g - 0.55, 0.9, 1.7, Object.assign(winGlow(), { tint: [0.35, 0.55, 0.4], glow: 0.5 * env.lampLevel })); }
      // дерево-исполин за аркой, корни стекают по камню
      const big = mat("bark", [0.66, 0.66, 0.64]);
      prism(1, g + 9, 8, 5, 0, 30, 9, big, { k: 3 });
      tree([1, 24, g + 9], 30, 8.4, big, rng, { bend: 0.24, depth: 3, first: 1 });
      for (const [x0, y0, x1, y1, x2, w] of [[-4, 21, -6.6, 12, -8.8, 1.5], [4.6, 22, 6.8, 11, 9.4, 1.6], [-1.8, 20, -3.4, 10, -4.6, 0.8], [2.4, 20, 3.6, 13, 4.2, 0.7]]) {
        ribbon([x0, y0, g + 4], [x1, y1, g - 0.9], w * 1.3, w, big); ribbon([x1, y1, g - 0.9], [x2, -0.3, g - 2.6], w, w * 0.7, big);
        ribbon([x1, y1, g - 0.9], [x1 * 0.8, y1 * 0.35, g - 1], w * 0.5, w * 0.12, big);
      }
      // средний план и кулисы переднего плана
      for (const [x, z, h, w, l] of [[-9.5, 18, 22, 1.5, 0.12], [10.5, 20, 23, 1.6, -0.1], [-15, 25, 24, 1.6, 0], [16.5, 24, 24, 1.8, 0.05], [-7.6, 8.5, 17, 1.2, -0.12], [8.6, 10, 18, 1.3, 0.1]])
        tree([x, 0, z], h, w, bk, rng, { lean: l, bend: 0.36 });
      const blk = mat("bark", [0.42, 0.42, 0.42]);
      const e = W / VH > 1.8 ? 6.4 : 3.5;
      tree([-e - 0.4, -0.4, -1.4], 13, 1.5, blk, rng, { lean: 0.1, bend: 0.4 }); tree([e + 0.9, -0.4, -0.6], 14, 1.25, blk, rng, { lean: -0.1, bend: 0.4 });
      if (env.lampLevel > 0.3) for (let i = 0; i < 7; i++) { // глаза в темноте
        const s = live() < 0.5 ? -1 : 1, q = project([s * (5 + live() * 13), 0.8 + live() * 2.6, 12 + live() * 14]);
        if (!q) continue;
        const X = Math.round(q[0]), Y = Math.round(q[1]), z = 1 / q[2], d = VH < 130 ? 2 : 3;
        putPixel(X, Y, z, 176, 40, 26, T_GLOW); putPixel(X + d, Y, z, 176, 40, 26, T_GLOW);
      }
      bonfire(F, 0.85, live); pilgrim([-0.3, 0, 8.4]);
    },
  },

  /* 3. Пепельный собор: две башни, одна сломана, гаснущая роза, пепел в воздухе */
  cathedral: {
    name: "ASHEN CATHEDRAL",
    cam: { tall: { eye: [-6, 3.6, -15], at: [0.4, 21.5, 42], fov: 66 }, wide: { eye: [-7, 3.2, -13], at: [0.5, 15.6, 42], fov: 53 } },
    disc: { dawn: [0.86, 0.26], day: [0.84, 0.16], dusk: [0.83, 0.4], night: [0.84, 0.2] },
    tint: [1.04, 0.99, 0.93], haze: [112, 100, 88], hazeK: 0.25, dens: 0.0095,
    mist: { y: 0, h: 3.4, a: 0.6 }, ash: true,
    lines: ["ASH FALLS LIKE PRAYER", "THE CHOIR IS LONG DEAD", "THE AGE OF ASH", "GOD NO LONGER ANSWERS", "THE LAST CANDLE GUTTERS"],
    build(rng, live) {
      const br = mat("brick", [1, 0.96, 0.92]), dk = mat("brick", [0.7, 0.67, 0.66]), st = mat("stone", [1, 0.96, 0.9]), rf = mat("roof", [0.9, 0.86, 0.86]);
      const F = [2.6, 0, 6.5]; addFire(F, 7, 1.5);
      ridge(210, -240, 240, 18, -6, (t) => 20 + 26 * Math.abs(Math.sin(t * 7 + 2)), mat("rock", [0.62, 0.58, 0.56]), rng);
      terrain((x, z) => Math.max(0, Math.abs(x) - 9) * 0.05 * vnoise(x * 0.2 + 30, z * 0.2 + 30, 64), mat("ground", [1.02, 0.96, 0.94], { tag: T_GROUND }), { zs: seq(-9.4, 90, 15, 1.7), nx: 12 });
      for (let z = -9; z < 32; z += 3.4) for (let x = -5; x < 4; x += 3.4) if (rng() > 0.12)
        poly([[x, 0.04, z], [x + 3.3, 0.04, z], [x + 3.3, 0.04, z + 3.3], [x, 0.04, z + 3.3]], [[0, 0], [26, 0], [26, 26], [0, 26]], mat("paving", [0.95, 0.9, 0.86], { tag: T_GROUND }), [0.95, 0.85, 1, 0.9]);
      setModel(0, 0, 40, 0.16);
      const bz = [[-5.6, 4.6, -2.6], [5.6, 4.6, -2.6]]; bz.forEach(brazierLight);
      for (let i = 0; i < 5; i++) box(-13 + i * 0.6, 0, -9 + i * 1.5, 13 - i * 0.6, 0.5 + i * 0.55, 1, st, 6);
      const y0 = 2.7;
      // неф и контрфорсы
      box(-8, y0, 4, 8, 27, 64, dk, 4);
      poly([[-9, 27, 4], [0, 38, 4], [0, 38, 64], [-9, 27, 64]], [[0, 0], [0, 50], [200, 50], [200, 0]], rf); poly([[9, 27, 4], [0, 38, 4], [0, 38, 64], [9, 27, 64]], [[0, 0], [0, 50], [200, 50], [200, 0]], rf);
      for (let z = 16; z < 60; z += 11) for (const s of [-1, 1]) {
        box(s * 17 - 1.2, 0, z, s * 17 + 1.2, 19, z + 2.4, br, 4); prism(s * 17, z + 1.2, 1.7, 0, 19, 26, 4, br);
        for (let i = 0; i < 4; i++) { const a = i / 4, b = (i + 1) / 4, f = (t) => [s * lerp(16, 8, t), 15 + Math.sin(t * 1.57) * 9, z + 1.2]; ribbon(f(a), f(b), 1.5, 1.4, br); }
        lancet(s * 8.1, 9, z + 6, 2.6, 13, VOID, s * -1.5708);
      }
      // западный фасад
      box(-7.5, y0, 0, 7.5, 28, 5, br, 4.4);
      poly([[-8, 28, 0.2], [8, 28, 0.2], [0, 41, 0.2]], [[0, 70], [70, 70], [35, 12]], br, [0.85, 0.85, 1.05]);
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) prism(s * (8 - i * 1.35), 0, 0.42, 0, 28 + i * 2.2, 30.6 + i * 2.2, 4, br); // краббы фронтона
      ribbon([0, 41, 0.2], [0, 46, 0.2], 0.6, 0.4, br); ribbon([-1.5, 44, 0.2], [1.5, 44, 0.2], 0.6, 0.6, br);
      box(-7.6, 14, -0.5, 7.6, 14.9, 0.2, st, 6); box(-7.6, 27.4, -0.6, 7.6, 28.4, 0.2, st, 6);
      { // роза
        const N = 14, P = [], U = [], P2 = [];
        for (let i = 0; i < N; i++) { const a = (i / N) * 6.2832; P.push([Math.sin(a) * 4.9, 21.2 + Math.cos(a) * 4.9, -0.25]); P2.push([Math.sin(a) * 5.8, 21.2 + Math.cos(a) * 5.8, -0.12]); U.push([32 + Math.sin(a) * 31, 32 + Math.cos(a) * 31]); }
        poly(P2, P2.map((p) => [p[0] * 6 + 64, p[1] * 6]), mat("stone", [1.15, 1.1, 1.02], { noSnow: true }));
        const g = 0.14 + 0.86 * env.lampLevel; // витраж тлеет изнутри
        poly(P, U, { tex: "rose", tint: WHITE, glow: g * 0.8, tag: g > 0.4 ? T_GLOW : T_OBJ, noShadow: true, noSnow: true, maxMip: 1 });
      }
      for (let i = 0; i < 4; i++) lancet(0, y0, -0.3 - (3 - i) * 0.02 - i * 0.12, 8.4 - i * 1.35, 11 - i * 1.2, i === 3 ? VOID : mat("brick", [1.15 - i * 0.3, 1.1 - i * 0.3, 1.05 - i * 0.3], { noSnow: true })); // портал
      ribbon([0, y0, -1.4], [0, y0 + 6.2, -1.4], 0.5, 0.5, br);
      // башни: левая цела, правая обрушена
      for (const s of [-1, 1]) {
        const x = s * 12.4, h = s < 0 ? 47 : 33;
        if (s < 0) box(x - 5, 0, -1.6, x + 5, h, 8.4, br, 4.2); else prism(x, 3.4, 7.1, 6.8, 0, 42, 4, br, { k: 4.2, jag: 17, rng, open: true });
        for (const c of [-1, 1]) { // угловые контрфорсы с уступами
          box(x + c * 5 - 0.9, 0, -3.2, x + c * 5 + 0.9, 15, -1, br, 5); box(x + c * 5 - 0.75, 15, -2.6, x + c * 5 + 0.75, 28, -1, br, 5);
          prism(x + c * 5, -2, 1.1, 0, 28, 34, 4, br);
        }
        for (const y of [14, 28].concat(s < 0 ? [45.6] : [])) box(x - 5.5, y, -2, x + 5.5, y + 0.9, 8.6, st, 6);
        lancet(x, y0, -1.75, 4.2, 8, mat("brick", [0.8, 0.76, 0.72], { noSnow: true })); lancet(x, y0, -1.85, 3, 6.6, VOID);
        for (const c of [-1, 1]) { lancet(x + c * 1.9, 17, -1.75, 1.7, 8.6, VOID); if (s < 0) lancet(x + c * 1.9, 31, -1.75, 2, 12, c < 0 ? winGlow() : VOID); }
      }
      prism(-12.4, 3.4, 5.6, 0, 47, 80, 8, rf, { k: 4 });
      for (const [a, b] of [[-17.2, -1.4], [-7.6, -1.4], [-17.2, 8.2], [-7.6, 8.2]]) prism(a, b, 1.2, 0, 47, 57, 4, br);
      bz.forEach(brazier); setModel();
      // колоннада, от которой остались обломки
      for (const [x, z, h] of [[-8.6, 1, 2.2], [-9.4, 10, 7.6], [-10.4, 20, 9.4], [7.4, 3, 6.4], [8.6, 12.5, 1.6], [9.8, 21, 8.8]]) {
        box(x - 1.2, 0, z - 1.2, x + 1.2, 0.7, z + 1.2, st, 6); prism(x, z, 0.92, 0.82, 0.7, h, 8, st, { jag: h > 9 ? 0 : 1.3, rng });
        if (h > 9) box(x - 1.3, h, z - 1.3, x + 1.3, h + 1, z + 1.3, st, 6);
      }
      for (let i = 0; i < 16; i++) { const s = rng() < 0.5 ? -1 : 1, a = 0.25 + rng() * 0.6; box(-a, -0.1, -a * 0.7, a, a, a * 0.7, st, 7, local(s * (4 + rng() * 9), 0, -5 + rng() * 26, rng() * 3, rng() * 0.6)); }
      for (let i = 0; i < 5; i++) crow(-18 + live() * 14, 50 + live() * 22, 34, VH < 130 ? 1 : 2, live);
      bonfire(F, 0.95, live); pilgrim([-1.6, 0, 8]);
    },
  },

  /* 4. Кладбище у ног каменного ангела-палача с обломанным крылом */
  graveyard: {
    name: "THE GRAVEYARD",
    cam: { tall: { eye: [1.6, 3.2, -10], at: [0, 17.5, 40], fov: 60 }, wide: { eye: [1.6, 2.9, -13], at: [-1, 15.6, 40], fov: 52 } },
    disc: { dawn: [0.2, 0.24], day: [0.2, 0.16], dusk: [0.76, 0.42], night: [0.2, 0.22] },
    tint: [0.95, 1, 1.02], haze: [78, 88, 92], hazeK: 0.2, dens: 0.0115,
    mist: { y: 0, h: 2.6, a: 0.85 },
    lines: ["THE DEAD KEEP WATCH", "NO SOULS WERE FOUND", "NAMES WORN BY THE RAIN", "THE EARTH IS RESTLESS", "SHE WEEPS NO MORE"],
    build(rng, live) {
      const gv = mat("statue", [0.86, 0.88, 0.86]), sm = mat("statue", [1, 1.02, 1]), dk = mat("statue", [0.62, 0.64, 0.66]), st = mat("stone", [0.86, 0.9, 0.86]);
      const iron = mat("bark", [0.3, 0.3, 0.34]), bk = mat("bark", [0.5, 0.48, 0.48]);
      const F = [-3.1, 0, 5.8]; addFire(F, 6, 1.35); const br = [[-3, 5.2, 28.2], [3, 5.2, 28.2]]; br.forEach(brazierLight);
      const hf = (x, z) => Math.max(0, Math.abs(x) - 2) * 0.09 * (vnoise(x * 0.24 + 30, z * 0.24 + 30, 64)) * (z < 34 ? 1 : 0.2);
      terrain(hf, mat("ground", [0.84, 0.92, 0.8], { tag: T_GROUND }), { zs: seq(-9.4, 100, 16, 1.7), nx: 14 });
      ridge(170, -220, 220, 16, -4, (t) => 12 + 18 * Math.abs(Math.sin(t * 8)), mat("rock", [0.55, 0.6, 0.62]), rng);
      // исполин
      const Z = 42;
      for (let i = 0; i < 4; i++) box(-13 + i * 1.7, i * 1.5, Z - 11 + i * 1.6, 13 - i * 1.7, 1.5 + i * 1.5, Z + 10, st, 5);
      const o = { sz: 0.78, flute: -0.13 };
      lathe(0, Z, [[6, 8], [9, 7.2], [15, 6], [22, 5.1], [27, 5.4], [31, 5.9], [33.4, 4.6], [34.6, 2.4]], 16, sm, o);
      lathe(0, Z - 0.6, [[33.6, 2.9], [35.4, 3.4], [38, 3.35], [40.4, 2.5], [42, 1.2], [43, 0]], 10, sm, { sz: 1.05 }); // капюшон
      lancet(0, 34.6, Z - 4.35, 3.7, 5.8, VOID, 0); // вместо лица — пустота
      for (const s of [-1, 1]) { // рукава сходятся на рукояти меча
        ribbon([s * 5.4, 31.6, Z - 1], [s * 5.6, 25.5, Z - 4.4], 3.2, 3, sm); ribbon([s * 5.6, 25.6, Z - 4.4], [s * 0.9, 23.4, Z - 6.6], 3, 2, sm, 1.15);
      }
      const sw = mat("statue", [1.1, 1.14, 1.2]);
      box(-0.45, 21, Z - 7.6, 0.45, 27, Z - 6.9, dk, 6); box(-3.3, 20.2, Z - 7.7, 3.3, 21.4, Z - 6.7, sw, 6); prism(0, Z - 7.2, 0.7, 0.7, 26.6, 28, 6, sw);
      poly([[-0.95, 20.2, Z - 7.3], [0.95, 20.2, Z - 7.3], [0.8, 7.5, Z - 7.6], [0, 5.6, Z - 7.6], [-0.8, 7.5, Z - 7.6]], [[0, 0], [10, 0], [9, 60], [5, 64], [1, 60]], sw, [1.2, 0.8, 0.8, 1, 1.2]);
      const wing = (s, n, broken) => { // крыло: три яруса каменных перьев
        for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) {
          const t = i / 11, a = lerp(0.12, 2.35, t), len = (r === 0 ? 19 : r === 1 ? 12 : 7) * (0.72 + 0.5 * Math.sin(t * 2.6 + 0.35)) * (broken ? 0.34 + rng() * 0.16 : 1);
          const bx = s * (4 + t * 5 * (1 - r * 0.2)), by = 32 + Math.sin(t * 3) * 5;
          ribbon([bx, by, Z + 3.4 - r * 0.5], [bx + s * Math.sin(a) * len, by + Math.cos(a) * len, Z + 4.4 - r * 0.5], 1.4, broken ? 1.3 : 0.8, r === 1 ? dk : gv, 1.1 - (i & 1) * 0.25);
        }
      };
      wing(-1, 12, false); wing(1, 5, true);
      // надгробия: ряды, все покосились
      const grave = (x, z, k) => {
        const T = local(x, hf(x, z) - 0.15, z, (rng() - 0.5) * 0.7, (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.22), t = rng(), h = (1.5 + rng() * 0.9) * k, w = 0.62 * k;
        if (t < 0.42) { // крест
          box(-0.17 * k, 0, -0.14, 0.17 * k, h * 1.25, 0.14, gv, 8, T); box(-0.62 * k, h * 0.74, -0.14, 0.62 * k, h * 0.74 + 0.33 * k, 0.14, gv, 8, T, 1);
          if (t < 0.12) prism(0, 0, 0, 0, 0, 0.01, 3, gv, { T });
        } else if (t < 0.9) { // плита с закруглённым верхом
          const P = [[-w, 0], [w, 0], [w, h * 0.72], [w * 0.72, h * 0.93], [0, h], [-w * 0.72, h * 0.93], [-w, h * 0.72]];
          poly(P.map((p) => T.p([p[0], p[1], -0.17])), P.map((p) => [p[0] * 14 + 32, 40 - p[1] * 14]), gv, [0.5, 0.5, 1, 1.1, 1.15, 1.1, 1]);
          for (let i = 1; i < 6; i++) { const a = P[i], b = P[(i + 1) % 7]; poly([T.p([a[0], a[1], -0.17]), T.p([b[0], b[1], -0.17]), T.p([b[0], b[1], 0.17]), T.p([a[0], a[1], 0.17])], [[0, 0], [8, 0], [8, 4], [0, 4]], gv); }
          for (let i = 0; i < 2; i++) poly([T.p([-w * 0.55, h * (0.6 - i * 0.16), -0.19]), T.p([w * 0.5, h * (0.6 - i * 0.16), -0.19]), T.p([w * 0.5, h * (0.55 - i * 0.16), -0.19]), T.p([-w * 0.55, h * (0.55 - i * 0.16), -0.19])], null, mat("white", [0.1, 0.1, 0.1], { noShadow: true, noSnow: true }));
        } else { box(-w * 0.8, 0, -w * 0.8, w * 0.8, 0.5, w * 0.8, gv, 8, T); prism(0, 0, 0.42 * k, 0.2 * k, 0.5, h * 1.9, 4, gv, { T, k: 8 }); }
        if (rng() < 0.5) poly([[x - 0.7, hf(x, z) + 0.05, z - 0.4], [x + 0.7, hf(x, z) + 0.05, z - 0.4], [x + 0.6, hf(x, z) + 0.12, z - 2.2], [x - 0.6, hf(x, z) + 0.12, z - 2.2]], [[0, 0], [9, 0], [9, 14], [0, 14]], mat("ground", [0.5, 0.46, 0.42], { tag: T_GROUND }));
      };
      for (let r = 0; r < 7; r++) for (let i = -7; i <= 7; i++) {
        const z = 0.4 + r * 4.3 + (rng() - 0.5) * 1.4, x = i * 2.9 + (rng() - 0.5) * 1.3;
        if (Math.abs(x) < 2.5 + (r < 3 ? 0.5 : 0) || rng() < 0.17 || (x < -1 && x > -5 && r < 2)) continue;
        grave(x, z, 1 + rng() * 0.25);
      }
      grave(5, -4.2, 1.1); if (W / VH > 1.8) { grave(-8.4, -2, 1.3); grave(9.5, -1.4, 1.35); }
      // кованая ограда перед постаментом
      for (let x = -26; x <= 26; x += 0.95) { if (Math.abs(x) < 3 || rng() < 0.12) continue; const l = (rng() - 0.5) * 0.3; ribbon([x, 0, 29], [x + l, 2.7 + rng() * 0.3, 29], 0.12, 0.05, iron); }
      for (const s of [-1, 1]) { for (const y of [0.7, 2.1]) ribbon([s * 3, y, 29], [s * 26, y - 0.2, 29], 0.1, 0.1, iron); box(s * 3 - 0.55, 0, 28.4, s * 3 + 0.55, 3.8, 29.5, st, 7); prism(s * 3, 29, 0.85, 0, 3.8, 5, 4, st); }
      const tx = W / VH > 1.8 ? 11.5 : 6.1;
      tree([tx, 0, 4], 12.5, 1.05, bk, rng, { lean: -0.12, bend: 0.5 });
      for (let i = 0; i < 4; i++) crow(-16 + live() * 12, 24 + live() * 16, 30, VH < 130 ? 1 : 2, live);
      br.forEach(brazier); crowSit([3, 21.5, Z - 7.6]); crowSit([5, -4.2 + 6.1, -4.2]);
      bonfire(F, 0.8, live); pilgrim([0.3, 0, 7.4]);
    },
  },

  /* 5. Ледяные пустоши: расколотое кольцо древней цивилизации во льдах */
  frozen: {
    name: "THE FROZEN WASTES",
    cam: { tall: { eye: [-3, 3, -12], at: [0.5, 14.5, 44], fov: 58 }, wide: { eye: [-3, 2.9, -12], at: [0.5, 11.4, 44], fov: 45 } },
    disc: { dawn: [0.5, 0.4], day: [0.52, 0.36], dusk: [0.52, 0.45], night: [0.8, 0.15] },
    tint: [0.86, 0.98, 1.16], haze: [104, 122, 142], hazeK: 0.35, dens: 0.0095,
    mist: { y: 0, h: 3, a: 0.62 }, alwaysSnow: 0.75,
    lines: ["THE COLD HAS A VOICE", "NOTHING THAWS HERE", "THE RING SLEEPS IN ICE", "BREATH TURNS TO GLASS", "THE WORLD REMAINS SILENT"],
    build(rng, live) {
      const st = mat("stone", [0.74, 0.82, 0.94]), ice = mat("ice", [0.95, 1, 1.05], { noSnow: true }), rk = mat("rock", [0.62, 0.7, 0.84]);
      const F = [2.4, 0, 3.4]; addFire(F, 6, 1.2);
      ridge(190, -230, 230, 18, -8, (t, i) => 34 + 52 * Math.abs(Math.sin(t * 6 + 0.6)) * (i & 1 ? 1 : 0.62), rk, rng);
      ridge(120, -170, 170, 15, -6, (t, i) => 8 + 60 * Math.pow(Math.abs(t - 0.5) * 2, 1.4) * (i & 1 ? 1 : 0.6), rk, rng);
      terrain((x, z) => (vnoise(x * 0.09 + 20, z * 0.09 + 20, 64) - 0.45) * clamp((Math.abs(x + 0.5) - 2.5) * 0.4, 0, 2.8), mat("snow", [0.95, 0.98, 1], { tag: T_GROUND, fireK: 0.42 }), { zs: seq(-11.4, 125, 16, 1.7), nx: 14, k: 3 });
      // подножие и кольцо
      const Z = 46;
      for (let i = 0; i < 4; i++) box(-16 + i * 2.6, i * 1.2 - 0.2, Z - 9 + i * 1.7, 16 - i * 2.6, 1.2 + i * 1.2, Z + 9, st, 5);
      const N = 22, R = 15.5, cy = 17.4;
      for (let i = 0; i < N; i++) {
        if (i === 3 || i === 4 || i === 5) continue; // пролом
        const a = (i / N) * 6.2832, b = ((i + 0.94) / N) * 6.2832, ro = i === 2 || i === 6 ? R * 0.985 : R, ri = R - 4.4;
        const p = (t, r, z) => [Math.sin(t) * r, cy + Math.cos(t) * r, z], z0 = Z - 2, z1 = Z + 2.2;
        const q = [[i * 21, 0], [i * 21 + 20, 0], [i * 21 + 18, 24], [i * 21 + 2, 24]];
        poly([p(a, ro, z0), p(b, ro, z0), p(b, ri, z0), p(a, ri, z0)], q, st, [1.05, 1.05, 0.8, 0.8]);
        poly([p(a, ro, z0), p(b, ro, z0), p(b, ro, z1), p(a, ro, z1)], q, st); poly([p(a, ri, z0), p(b, ri, z0), p(b, ri, z1), p(a, ri, z1)], q, st, [0.7, 0.7, 0.5, 0.5]);
        poly([p(a, ro, z0), p(a, ri, z0), p(a, ri, z1), p(a, ro, z1)], q, st); poly([p(b, ro, z0), p(b, ri, z0), p(b, ri, z1), p(b, ro, z1)], q, st);
        const m = (a + b) / 2, d = 0.034, rm = R - 2.2, on = hash2(i, 9) > 0.35; // руны
        poly([p(m - d, rm + 0.9, z0 - 0.1), p(m + d, rm + 0.35, z0 - 0.1), p(m + d * 0.7, rm - 0.9, z0 - 0.1), p(m - d, rm - 0.4, z0 - 0.1)], null,
          { tex: "white", tint: [0.3, 0.56, 0.78], glow: on ? 0.22 + 0.62 * env.lampLevel : 0.05, tag: on ? T_GLOW : T_OBJ, noShadow: true, noSnow: true });
      }
      // упавшие сегменты кольца
      for (const [x, z, r, w] of [[13, 31, 0.5, 2.6], [18.5, 37, -0.35, 2.2], [9.5, 27, 1.1, 1.3]]) box(-w, -1, -w * 0.8, w, w * 1.3, w * 0.8, st, 5, local(x, 0, z, r, r * 0.5));
      // сталагмиты льда
      for (let i = 0; i < 30; i++) {
        const s = rng() < 0.5 ? -1 : 1, z = -2 + rng() * 44, x = s * (5.5 + rng() * (7 + z * 0.55)), h = 1.2 + rng() * rng() * 9;
        const T = local(x, -0.4, z, rng() * 3, (rng() - 0.5) * 0.5 - s * 0.12);
        prism(0, 0, 0.3 + h * 0.15, 0, 0, h, 5, ice, { T, k: 7, dark: 0.75 });
      }
      // мечи павших, вмёрзшие в снег
      const steel = mat("statue", [0.5, 0.56, 0.64], { noSnow: true });
      for (let i = 0; i < 9; i++) {
        const s = rng() < 0.5 ? -1 : 1, z = 1 + rng() * 24, x = s * (3 + rng() * 7), l = (rng() - 0.5) * 0.7, h = 1.7 + rng() * 0.8;
        ribbon([x, -0.1, z], [x + l, h, z], 0.16, 0.12, steel); ribbon([x + l * 0.74 - 0.42, h * 0.74 + l * 0.2, z], [x + l * 0.74 + 0.42, h * 0.74 - l * 0.2, z], 0.13, 0.13, steel);
      }
      for (let i = 0; i < 15; i++) { // цепочка следов
        const z = -9 + i * 1.05, x = -2.4 + (z + 9) * 0.11 + (i & 1 ? 0.24 : -0.24);
        poly([[x - 0.15, 0.06, z], [x + 0.15, 0.06, z], [x + 0.13, 0.06, z + 0.5], [x - 0.13, 0.06, z + 0.5]], null, mat("white", [0.17, 0.2, 0.27], { noShadow: true, noSnow: true }));
      }
      bonfire(F, 0.75, live); pilgrim([-0.4, 0, 6]);
    },
  },

  /* 6. Багровая долина: каньон, кровавая река, обрушенный виадук и чёрная цитадель */
  crimson: {
    name: "THE CRIMSON VALLEY",
    cam: { tall: { eye: [2.8, 5.6, -13], at: [0.5, 17, 60], fov: 66 }, wide: { eye: [2.8, 3.8, -15], at: [0.5, 14.6, 60], fov: 47 } },
    disc: { dawn: [0.3, 0.3], day: [0.3, 0.24], dusk: [0.3, 0.38], night: [0.3, 0.2] }, wideX: 0.45,
    tint: [1.16, 0.78, 0.76], haze: [122, 34, 28], hazeK: 0.5, dens: 0.0052, crimson: true,
    mist: { y: -6, h: 6, a: 0.6 },
    lines: ["THE SKY STILL BLEEDS", "THE RIVER RUNS RED", "THEY FELL BY THOUSANDS", "THE CITADEL WAITS", "NO DAWN CAN CLEANSE THIS"],
    build(rng, live) {
      const cl = mat("crimson", [0.86, 0.84, 0.84]), st = mat("stone", [0.82, 0.68, 0.64]), dk = mat("brick", [0.42, 0.34, 0.36]), wd = mat("bark", [0.6, 0.5, 0.48]);
      const F = [6.2, 0, 1.8]; addFire(F, 6.5, 1.35);
      ridge(260, -300, 300, 18, -10, (t, i) => 26 + 46 * Math.abs(Math.sin(t * 5 + 0.4)) * (i & 1 ? 1 : 0.7), mat("rock", [0.62, 0.42, 0.42]), rng);
      // дно и река
      terrain((x, z) => -13 + Math.abs(x) * 0.12, mat("ground", [0.86, 0.6, 0.54]), { zs: seq(6, 210, 12, 1.5), nx: 12, cx: 0, k: 2, half: (z) => 24 + z * 0.55 });
      const rv = (z) => Math.sin(z * 0.045 + 0.6) * 9 - 1, wt = mat("white", [0.5, 0.1, 0.09], { tag: T_WATER, noShadow: true, noSnow: true, glow: 0.8 });
      for (let i = 0, z = 6; i < 22; i++) { const e = z * 1.17 + 1.5, w0 = 4 + z * 0.025, w1 = 4 + e * 0.025; poly([[rv(z) - w0, -11.8, z], [rv(z) + w0, -11.8, z], [rv(e) + w1, -11.8, e], [rv(e) - w1, -11.8, e]], null, wt); z = e; }
      // стены каньона: уступы, уходящие вдаль
      for (const s of [-1, 1]) {
        const zs = seq(-6, 170, 10, 1.45), R = [];
        for (const z of zs) {
          const w = 15 + z * 0.13 + rng() * 5, h = 25 + rng() * 14 + z * 0.09;
          R.push([[w, -14], [w + 2.6, h * 0.3], [w + 5.5 + rng() * 2, h * 0.36], [w + 7.5, h * 0.78], [w + 11, h * 0.84], [w + 14, h + rng() * 5], [w + 60, h + 9]].map((p) => [s * (p[0] + (rng() - 0.5) * 1.6), p[1] + (rng() - 0.5) * 1.6, z + (rng() - 0.5) * 5]));
        }
        for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < 6; i++) {
          const a = R[j][i], b = R[j + 1][i], c = R[j + 1][i + 1], d = R[j][i + 1], uv = (p) => [p[2] * 2 + 640, -p[1] * 3 + 640], q = (p) => clamp(0.55 + (p[1] + 14) * 0.016, 0.5, 1.15);
          poly([a, b, c], [uv(a), uv(b), uv(c)], cl, [q(a), q(b), q(c)]); poly([a, c, d], [uv(a), uv(c), uv(d)], cl, [q(a), q(c), q(d)]);
        }
      }
      // виадук
      const Z = 74, dy = 25, bay = 15, B0 = -3;
      for (let b = -3; b <= 2; b++) {
        const x0 = b * bay + B0, x1 = x0 + bay; // пилоны
        box(x0 - 2, -14, Z - 2.6, x0 + 2, dy, Z + 2.6, st, 4); box(x0 - 2.6, 9, Z - 3, x0 + 2.6, 10, Z + 3, st, 5); box(x0 - 0.8, dy + 2.4, Z - 2.7, x0 + 0.8, dy + 5.4, Z - 1, st, 6);
        if (b === 1) { // рухнувший пролёт
          for (const [q, w] of [[0.1, 3], [0.88, 2.4]]) box(x0 + bay * q - w, dy - 4 + w, Z - 2.4, x0 + bay * q + w, dy + 2, Z + 2.4, st, 4);
          continue;
        }
        const K = 8, c = (x0 + x1) / 2, r = bay / 2 - 2;
        for (let i = 0; i < K; i++) {
          const f = (t) => [c - Math.cos(t * Math.PI) * r, dy - 9 + Math.pow(Math.sin(t * Math.PI), 0.8) * 7.6], a = f(i / K), e = f((i + 1) / K);
          poly([[a[0], a[1], Z - 2.5], [e[0], e[1], Z - 2.5], [e[0], dy, Z - 2.5], [a[0], dy, Z - 2.5]], [[a[0] * 4 + 640, -a[1] * 4 + 640], [e[0] * 4 + 640, -e[1] * 4 + 640], [e[0] * 4 + 640, -dy * 4 + 640], [a[0] * 4 + 640, -dy * 4 + 640]], st);
          poly([[a[0], a[1], Z - 2.5], [e[0], e[1], Z - 2.5], [e[0], e[1], Z + 2.5], [a[0], a[1], Z + 2.5]], null, st, [0.4, 0.4, 0.4, 0.4]);
        }
        box(x0, dy, Z - 3, x1, dy + 1.1, Z + 3, st, 5); battlement(x0, Z - 2.8, x1, Z - 2.8, dy + 1.1, 2.4, 1.6, st, rng);
      }
      // цитадель за виадуком
      for (const [x, z, r, h] of [[2, 158, 9, 78], [-9, 160, 6, 56], [13, 162, 6.4, 62], [-17, 166, 5, 38], [22, 166, 5.4, 44], [-3, 150, 4, 46], [8, 150, 4, 40]]) {
        prism(x, z, r * 1.25, r * 0.72, -14, h * 0.62, 6, dk, { k: 2.4 }); prism(x, z, r * 0.9, r * 0.78, h * 0.6, h * 0.66, 6, dk, { k: 3 }); prism(x, z, r * 0.7, 0, h * 0.66, h * 1.28, 6, dk, { k: 2.4 });
        for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4; prism(x + Math.sin(a) * r * 0.85, z + Math.cos(a) * r * 0.85, r * 0.16, 0, h * 0.6, h * 0.86, 4, dk); }
      }
      for (const [x, y, z] of [[1, 34, 150], [3.4, 26, 149], [-8, 25, 153]]) lancet(x, y, z, 1.7, 5, Object.assign(winGlow(), { glow: 0.35 + 0.6 * env.lampLevel }));
      // уступ, на котором стоит странник
      const half = (z) => (z < 0 ? 10.5 : 10.5 * Math.sqrt(Math.max(0.02, 1 - Math.pow(z / 8.6, 2)))) + Math.sin(z * 1.9) * 0.5, zs = seq(-13, 8.4, 11);
      terrain((x, z) => Math.max(0, Math.abs(x - 2.4) - 5) * 0.12 * vnoise(x * 0.5 + 30, z * 0.5 + 30, 64), mat("ground", [0.98, 0.72, 0.64], { tag: T_GROUND }), { zs, nx: 9, cx: 2.4, half });
      for (let i = 0; i < zs.length - 1; i++) for (const s of [-1, 1]) { // обрыв
        const a = 2.4 + s * half(zs[i]), b = 2.4 + s * half(zs[i + 1]);
        poly([[a, 0.1, zs[i]], [b, 0.1, zs[i + 1]], [b - s, -14, zs[i + 1]], [a - s, -14, zs[i]]], [[i * 14, 0], [i * 14 + 14, 0], [i * 14 + 14, 60], [i * 14, 60]], cl, [0.8, 0.8, 0.3, 0.3]);
      }
      // копья и знамёна разбитого войска
      const cloth = mat("white", [0.26, 0.05, 0.05], { noSnow: true });
      const poles = W / VH > 1.8 ? [[-6.2, -3, 6.4, 0.5], [-4.2, 1.6, 5.4, -0.3], [10.4, -1, 6.2, -0.6], [-3.4, 5.6, 4.6, 0.3], [-7, -6, 6.6, 0.2]] : [[-3.6, 1.4, 5.8, 0.4], [-2, 4.8, 4.6, -0.3], [8.2, 0.6, 5.6, -0.5], [-4.8, -2, 6.4, 0.3]];
      for (const [x, z, h, l] of poles) {
        ribbon([x, -0.2, z], [x + l, h, z], 0.15, 0.1, wd); ribbon([x + l, h, z], [x + l * 1.1, h + 0.6, z], 0.18, 0.03, mat("statue", [0.7, 0.66, 0.7]));
        const s = l > 0 ? 1 : -1, q = (a, y) => [x + l * y + s * a, h * y, z - 0.05];
        poly([q(0.05, 0.95), q(1.7, 0.9 - live() * 0.06), q(1.25, 0.74), q(1.75, 0.6), q(0.9, 0.62), q(0.05, 0.56)], null, cloth, [1, 0.7, 1.1, 0.6, 0.8, 1]);
      }
      for (let i = 0; i < 8; i++) crow(-24 + live() * 46, 30 + live() * 26, 66, VH < 130 ? 1 : 2, live);
      bonfire(F, 0.85, live); pilgrim([2.2, 0, 3.6]);
    },
  },
};
const BIOME_ORDER = ["kingdom", "forest", "cathedral", "graveyard", "frozen", "crimson"];

/* =================== 8. СВЕТ: ВРЕМЯ СУТОК + ПОГОДА + МИР ================== */

// zen/hor — зенит и горизонт, glow — ореол светила, cd/cl — тень и свет облаков,
// amb/sun — рассеянный и направленный свет, fog — множитель тумана
const LIGHT = {
  dawn: { zen: [48, 54, 66], hor: [128, 132, 136], glow: [92, 86, 72], gk: 5, cd: [62, 68, 78], cl: [146, 148, 148], amb: [58, 63, 72], sun: [44, 42, 38], fog: 1.25, mist: 1.2, shadow: 0.3, lamp: 0.45, fire: 0.8, stars: 0, disc: "sun", cover: 0.62, rim: 0.5 },
  day: { zen: [62, 65, 70], hor: [124, 125, 120], glow: [44, 43, 38], gk: 5, cd: [52, 54, 60], cl: [128, 128, 124], amb: [60, 62, 64], sun: [62, 59, 52], fog: 1, mist: 0.8, shadow: 0.42, lamp: 0.2, fire: 0.62, stars: 0, disc: "sun", cover: 0.72, rim: 0.4 },
  dusk: { zen: [30, 7, 13], hor: [172, 38, 24], glow: [104, 46, 14], gk: 5.5, cd: [26, 7, 13], cl: [206, 62, 36], amb: [27, 16, 22], sun: [112, 40, 22], fog: 0.66, mist: 0.85, shadow: 0.85, lamp: 0.75, fire: 1, stars: 0.25, disc: "sun", cover: 0.86, rim: 1.2 },
  night: { zen: [5, 7, 13], hor: [40, 52, 74], glow: [44, 54, 68], gk: 8, cd: [8, 10, 17], cl: [56, 68, 90], amb: [25, 31, 45], sun: [72, 88, 114], fog: 1, mist: 1, shadow: 0.5, lamp: 1, fire: 1.05, stars: 1, disc: "moon", cover: 0.42, rim: 0.9 },
};
const COVER = { clear: 0.62, cloudy: 1.25, fog: 1, rain: 1.5, storm: 1.6, snow: 1.35 };

function blendLight(a, b, t) {
  const o = {};
  for (const k in a) o[k] = Array.isArray(a[k]) ? mix3(a[k], b[k], t) : typeof a[k] === "number" ? lerp(a[k], b[k], t) : t < 0.5 ? a[k] : b[k];
  return o;
}

function makeEnv(st) { // st: { phase, next, blend, weather, power, biome, moon, wind }
  const B = BIOMES[st.biome], w = st.weather, pw = st.power;
  const e = blendLight(LIGHT[st.phase], LIGHT[st.next || st.phase], st.next ? st.blend : 0);
  const night = st.phase === "night";
  const sky = ["zen", "hor", "glow", "cd", "cl", "amb", "sun"];
  for (const k of sky) for (let i = 0; i < 3; i++) e[k][i] *= lerp(1, B.tint[i], st.phase === "dusk" ? 0.3 : 1); // характер локации
  const hz = mul3(B.haze, (e.hor[0] + e.hor[1] + e.hor[2]) / (B.haze[0] + B.haze[1] + B.haze[2]));
  const dusk = st.phase === "dusk" ? 0.12 : 1;
  e.hor = mix3(e.hor, hz, B.hazeK * dusk); e.zen = mix3(e.zen, mul3(hz, 0.42), B.hazeK * 0.8 * dusk);
  e.cl = mix3(e.cl, hz, B.hazeK * 0.8 * dusk); e.cd = mix3(e.cd, mul3(hz, 0.38), B.hazeK * 0.8 * dusk);
  if (B.crimson) { // здесь небо кровоточит в любой час
    const k = night ? 0.62 : st.phase === "dusk" ? 1.05 : 0.86;
    e.zen = mul3([30, 7, 11], k); e.hor = mul3([150, 34, 25], k); e.cd = mul3([24, 6, 10], k); e.cl = mul3([186, 48, 32], k); e.cover = Math.max(e.cover, 0.72); e.glow = mul3([92, 40, 20], k);
  }
  e.dens = B.dens * e.fog; e.mistA = B.mist.a * e.mist; e.mistY = B.mist.y; e.mistH = B.mist.h;
  e.cover = clamp(e.cover * COVER[w], 0, 1); e.snow = B.alwaysSnow || 0;
  const dim = (k, d) => { for (const n of sky) e[n] = mul3(e[n], n === "hor" ? lerp(1, k, 0.8) : k); if (d !== undefined) { e.sun = mul3(e.sun, d); e.shadow *= d; e.discA = d < 0.3 ? 0 : d; } };
  const grade = (c, t) => { for (const n of sky) { const m = (e[n][0] + e[n][1] + e[n][2]) / (c[0] + c[1] + c[2]); e[n] = mix3(e[n], mul3(c, m), t); } };
  e.discA = 1;
  if (w === "cloudy") dim(0.88, 0.55);
  if (w === "fog") { dim(0.94, 0.35); e.dens *= 2.15; e.mistA = Math.min(1.35, e.mistA * 1.6); e.mistH *= 2.4; }
  if (w === "rain") { dim(night ? 0.92 : B.crimson ? 0.85 : 0.68 - pw * 0.12, 0.25); grade(B.crimson ? [128, 30, 32] : [84, 98, 116], night ? 0.35 : 0.3); e.dens *= 1.25 + pw * 0.4; }
  if (w === "storm") { dim(night ? 0.95 : 0.55, 0.12); grade(B.crimson ? [150, 40, 70] : [92, 106, 84], 0.55); e.zen = mix3(e.zen, [26, 18, 38], 0.6); e.dens *= 1.45; }
  if (w === "snow") { dim(0.9, 0.3); grade([112, 122, 136], 0.35); e.dens *= 1.15 + pw * 0.55; e.snow = Math.max(e.snow, 0.55 + pw * 0.45); }
  if (st.ground) e.snow = Math.max(e.snow, 0.5); // мороз: старый снег не тает
  e.lampLevel = clamp(e.lamp * (w === "storm" || w === "rain" || w === "fog" ? 1.25 : 1), 0, 1);
  e.fireLevel = clamp(e.fire * (w === "rain" ? 0.85 : w === "storm" ? 0.9 : 1), 0, 1.1);
  e.fire = [1.55, 0.74, 0.27];
  e.floor = 0; e.groundSun = st.phase === "dusk" ? 1 : 0.62; e.night = night;
  e.wet = w === "rain" || w === "storm" ? 0.7 + pw * 0.3 : 0;
  return e;
}

// Положение светила в кадре → направление света. На закате свет бьёт из-за руин
function placeSun(st, B) {
  let d = B.disc[st.phase];
  if (B.wideX && W / VH > 1.8) d = [B.wideX, d[1]];
  if (st.phase === "dusk") d = [d[0], d[1] + (st.prog - 0.5) * 0.12];
  if (st.phase === "dawn") d = [d[0], d[1] - (st.prog - 0.5) * 0.12];
  env.dx = d[0] * W; env.dy = d[1] * VH;
  const x = env.dx - cam.cx, y = cam.cy - env.dy, f = cam.f;
  let L = [cam.fx * f + cam.rx * x + cam.ux * y, cam.fy * f + cam.uy * y, cam.fz * f + cam.rz * x + cam.uz * y];
  const l = Math.sqrt(L[0] * L[0] + L[1] * L[1] + L[2] * L[2]); L = L.map((v) => v / l);
  const side = d[0] < 0.5 ? -1 : 1;
  if (st.phase === "dusk") L = [L[0] * 1.5, 0.2, L[2]];
  else if (st.phase === "dawn") L = [side * 0.85, 0.42, 0.3];
  else if (st.phase === "night") L = [side * 0.85, 0.55, -0.05];
  else L = [side * -0.62, 0.7, -0.36];
  const q = Math.sqrt(L[0] * L[0] + L[1] * L[1] + L[2] * L[2]);
  env.L = L.map((v) => v / q);
}

/* ================ 9. ПОСТОБРАБОТКА: НЕБО, ТУМАН, ПОГОДА =================== */

let bolt = null;
function makeBolt(rng) { // ветвистая молния: набор ярких точек неба
  let bx = 0, most = -1;
  for (let i = 0; i < 6; i++) { // бьёт там, где видно небо
    const x = ((0.1 + rng() * 0.8) * W) | 0; let n = 0;
    for (let y = 0; y < VH; y += 2) if (zb[y * W + x] === 0) n++;
    if (n > most) { most = n; bx = x; }
  }
  bolt = { x: bx, m: new Uint8Array(W * VH) };
  const walk = (x, y, y1, dir, pow) => {
    while (y < y1) {
      const n = 2 + (rng() * 5 | 0), s = (rng() - 0.5 + dir) * 1.9;
      for (let i = 0; i < n && y < y1; i++, y++) { x += s; const X = Math.round(x); if (X >= 0 && X < W && y >= 0) { bolt.m[y * W + X] = pow; if (pow > 1 && X + 1 < W) bolt.m[y * W + X + 1] = Math.max(bolt.m[y * W + X + 1], 1); } }
      if (pow > 1 && rng() < 0.24) walk(x, y, Math.min(y1, y + 10 + rng() * VH * 0.22), rng() < 0.5 ? -0.7 : 0.7, 1);
    }
  };
  walk(bolt.x, 0, Math.min(VH - 1, cam.horizon) | 0, 0, 2);
}

function compose(st, B) {
  const e = env, hz = cam.horizon, S = VH, gw = new Float32Array(S * 3);
  for (let y = 0; y < S; y++) { // вертикальный градиент неба, он же — цвет тумана
    const t = clamp((hz - y) / (S * 0.95), 0, 1), k = Math.pow(t, 0.62), c = mix3(e.hor, e.zen, k), dn = y > hz ? lerp(1, 0.82, clamp((y - hz) / (S * 0.4), 0, 1)) : 1;
    gw[y * 3] = c[0] * dn; gw[y * 3 + 1] = c[1] * dn; gw[y * 3 + 2] = c[2] * dn;
  }
  const drift = st.drift, cov = e.cover, moon = e.disc === "moon", big = B === BIOMES.graveyard ? 1.35 : 1;
  const sr = Math.max(7, Math.min(W, S) * (moon ? 0.066 * big : st.phase === "dusk" ? 0.085 : 0.05)), ph = st.moon * 6.2832;
  const flashR = bolt ? [96, 96, 122] : null, thr = 1 - cov, night = e.night;
  const starK = e.stars * (1 - smooth(0.3, 0.8, cov) * 0.9);
  const shade = e.shadow * 0.72;
  for (let y = 0, i = 0; y < S; y++) {
    const gr = gw[y * 3], gg = gw[y * 3 + 1], gb = gw[y * 3 + 2], el = (hz - y) / S, kk = 1 / (Math.max(0, el) + 0.13);
    const ky = cam.fy + ((cam.cy - y) / cam.f) * cam.uy, sdy = (y - e.dy) / S;
    for (let x = 0; x < W; x++, i++) {
      const sdx = (x - e.dx) / S, d2 = sdx * sdx + sdy * sdy;
      let g = 1 / (1 + d2 * e.gk * 3); g *= g;
      let hr = gr + e.glow[0] * g, hg = gg + e.glow[1] * g, hb = gb + e.glow[2] * g;
      if (flashR) { const q = (x - bolt.x) / S, f = 1 / (1 + q * q * 7 + (y / S) * 0.9); hr += flashR[0] * f; hg += flashR[1] * f; hb += flashR[2] * f; }
      const z = zb[i], k = i * 3;
      let r, gC, b;
      if (z === 0) { /* ---------------- небо ---------------- */
        r = hr; gC = hg; b = hb;
        const px = x - e.dx, py = y - e.dy, dd = Math.sqrt(px * px + py * py);
        let cu = ((x - W / 2) / S) * kk * 5 + drift, cv = kk * 9 + drift * 0.3;
        const n = (fbm(cu + 200, cv) * 0.6 + fbm(cu * 2.6 + 300, cv * 2.9) * 0.4 - 0.5) * 1.9 + 0.5;
        const c = smooth(thr * 0.8 - 0.12, thr * 0.8 + 0.2, n) * (0.55 + 0.45 * clamp(el * 5 + 0.4, 0, 1));
        if (starK > 0.05 && el > 0.06) {
          const h = hash2(x + 71, y + 13);
          if (h > 0.9962) { const t = starK * (h > 0.9988 ? 1 : 0.5) * (1 - c); r += 150 * t; gC += 158 * t; b += 175 * t; }
        }
        if (dd < sr && e.discA > 0.08) {
          let v = 1;
          if (moon) { // лунный диск с настоящей фазой и кратерами
            const nx = px / sr, ny = py / sr, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
            v = smooth(-0.04, 0.14, nx * Math.sin(ph) - nz * Math.cos(ph)) * 0.95 + 0.05;
            const cr = fbm(px * 0.55 + 50, py * 0.55 + 20); v *= cr < 0.42 ? 0.66 : cr < 0.5 ? 0.84 : 1;
            const m = v * e.discA; r = lerp(r, 196, m); gC = lerp(gC, 200, m); b = lerp(b, B.crimson ? 170 : 206, m);
            if (B.crimson) { gC *= 0.62; b *= 0.45; }
          } else {
            const m = e.discA * (dd > sr - 1 ? 0.6 : 0.92), t = (py / sr) * 0.5 + 0.5;
            if (st.phase === "dusk") { r = lerp(r, 238 - t * 60, m); gC = lerp(gC, 152 - t * 100, m); b = lerp(b, 70 - t * 34, m); }
            else { r = lerp(r, 208 * e.tr, m); gC = lerp(gC, 206 * e.tg, m); b = lerp(b, 194 * e.tb, m); }
          }
        }
        // подсвеченный край облака ближе к светилу
        const n2 = fbm(cu + 200.8, cv + 1.6), ed = clamp((n - n2) * 0.95 + 0.4, 0, 1), li = clamp(ed * (0.55 + (1 - c) * 0.5) + g * 0.55, 0, 1);
        const a = c * (dd < sr ? 0.72 : 0.94);
        let cr = lerp(e.cd[0], e.cl[0], li), cg = lerp(e.cd[1], e.cl[1], li), cb = lerp(e.cd[2], e.cl[2], li);
        if (flashR) { cr += (hr - gr) * 0.8; cg += (hg - gg) * 0.8; cb += (hb - gb) * 0.8; }
        const fade = clamp(1 - el * 7, 0, 0.75); // к горизонту облака тают в дымке
        cr = lerp(cr, hr, fade); cg = lerp(cg, hg, fade); cb = lerp(cb, hb, fade);
        r = lerp(r, cr, a); gC = lerp(gC, cg, a); b = lerp(b, cb, a);
        if (bolt && bolt.m[i]) { const v = bolt.m[i] > 1 ? 1 : 0.55; r = lerp(r, 236, v); gC = lerp(gC, 232, v); b = lerp(b, 244, v); }
      } else { /* ------------- геометрия ------------- */
        const T = tag[i], d = 1 / z, wy = cam.ey + d * ky;
        r = col[k]; gC = col[k + 1]; b = col[k + 2];
        const wn = fbm(x * 0.09 + d * 0.05 + drift, y * 0.24 + d * 0.11 + 70);
        if (T === T_GROUND) {
          if (shadowMask[i]) { const s = 1 - shade; r *= s; gC *= s; b *= s; }
          if (e.wet) { // лужи: отражение неба
            const wx = cam.ex + d * (cam.fx + ((x - cam.cx) / cam.f) * cam.rx + ((cam.cy - y) / cam.f) * cam.ux), wz = cam.ez + d * (cam.fz + ((x - cam.cx) / cam.f) * cam.rz + ((cam.cy - y) / cam.f) * cam.uz);
            const p = smooth(0.5, 0.56, fbm(wx * 2.4 + 640, wz * 1.6 + 640)) * e.wet; r = lerp(r * 0.8, hr * 0.78, p * 0.62); gC = lerp(gC * 0.8, hg * 0.78, p * 0.62); b = lerp(b * 0.8, hb * 0.82, p * 0.62);
          }
        } else if (T === T_WATER) {
          const w2 = fbm(x * 0.13 + 40, y * 0.9 + 30); r = r * 0.35 + hr * (0.42 + w2 * 0.6); gC = gC * 0.3 + hg * (0.2 + w2 * 0.3); b = b * 0.3 + hb * (0.2 + w2 * 0.3);
        }
        if (T !== T_GLOW) {
          // грубый контур: ближняя грань на фоне далёкой обводится тьмой
          const q = z * 0.86;
          let o = 0, sk = 0;
          if (x > 0) { const v = zb[i - 1]; if (v < q) { o = 1; if (v === 0) sk = sdx < 0 ? 0 : 1; } }
          if (x < W - 1) { const v = zb[i + 1]; if (v < q) { o = 1; if (v === 0) sk = sdx < 0 ? 1 : 0; } }
          if (y > 0) { const v = zb[i - W]; if (v < q) { o = 1; if (v === 0) sk = 1; } }
          if (o && T !== T_GROUND) { r *= 0.42; gC *= 0.42; b *= 0.42; }
          if (sk && T === T_OBJ && e.discA > 0.3) { const s = g * e.rim * 0.34 * e.discA; r += e.glow[0] * s; gC += e.glow[1] * s; b += e.glow[2] * s; }
        }
        let f = Math.exp(-e.dens * Math.max(0, d - 6));
        let m = e.mistA * Math.exp(-Math.max(0, wy - e.mistY) / e.mistH) * (1 - Math.exp(-d * 0.035)) * (0.45 + wn * 1.15);
        if (m > 0.94) m = 0.94;
        f = 1 - f * (1 - m);
        if (T === T_GLOW) f *= 0.45; else if (T === T_SPRITE) f *= 0.7;
        // туман чуть темнее неба — силуэты читаются и на полном тумане
        const dk = 0.86;
        r += (hr * dk - r) * f; gC += (hg * dk - gC) * f; b += (hb * dk - b) * f;
      }
      col[k] = r; col[k + 1] = gC; col[k + 2] = b;
    }
  }
}

const blendPx = (x, y, r, g, b, a) => {
  if (x < 0 || y < 0 || x >= W || y >= VH) return;
  const k = (y * W + x) * 3;
  col[k] += (r - col[k]) * a; col[k + 1] += (g - col[k + 1]) * a; col[k + 2] += (b - col[k + 2]) * a;
};

function drawGlows() { // ореолы огня в тумане
  for (const g of glows) {
    const R = g.r, x0 = Math.max(0, (g.x - R) | 0), x1 = Math.min(W - 1, (g.x + R) | 0), y0 = Math.max(0, (g.y - R) | 0), y1 = Math.min(VH - 1, (g.y + R) | 0);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x - g.x) / R, dy = (y - g.y) / R, d = 1 - Math.sqrt(dx * dx + dy * dy);
      if (d <= 0) continue;
      const i = y * W + x, k = i * 3, a = d * d * g.i * (zb[i] > g.z * 1.25 ? 0.3 : 1);
      col[k] += g.c[0] * a; col[k + 1] += g.c[1] * a; col[k + 2] += g.c[2] * a;
    }
  }
}

function drawWeather(st, B, rng) {
  const area = W * VH, w = st.weather, pw = st.power, wind = clamp(st.wind / 40, 0, 1), hr = env.hor, lum = (hr[0] + hr[1] + hr[2]) / 3;
  if (w === "rain" || w === "storm") {
    const n = (area / 95) * (0.45 + pw * 0.75), sl = 0.16 + wind * 0.5, c = [lum * 0.7 + 62, lum * 0.74 + 70, lum * 0.78 + 84];
    if (B.crimson) { c[1] *= 0.62; c[2] *= 0.62; }
    for (let i = 0; i < n; i++) {
      const near = rng(), len = Math.round(3 + near * near * 11 * (VH < 130 ? 0.7 : 1)), a = 0.12 + near * 0.26;
      let x = rng() * (W + 40) - 20, y = (rng() * (VH + 14) - 14) | 0;
      for (let j = 0; j < len; j++) blendPx(Math.round(x - j * sl), y + j, c[0], c[1], c[2], a * (0.4 + 0.6 * j / len));
    }
    for (let i = 0; i < n * 0.5; i++) { // брызги на камне
      const x = (rng() * W) | 0, y = (VH * 0.6 + rng() * VH * 0.4) | 0;
      if (y < VH && tag[y * W + x] === T_GROUND) { blendPx(x, y, c[0], c[1], c[2], 0.55); blendPx(x - 1, y - 1, c[0], c[1], c[2], 0.25); blendPx(x + 1, y - 1, c[0], c[1], c[2], 0.25); }
    }
  }
  const snowing = w === "snow" ? 0.45 + pw * 0.75 : B.alwaysSnow && w !== "rain" && w !== "storm" ? 0.14 : 0;
  if (snowing) {
    const v = clamp(lum * 0.8 + 92, 105, 228), n = (area / 70) * snowing, sl = 0.4 + wind * 2.2;
    for (let i = 0; i < n; i++) {
      const x = (rng() * W) | 0, y = (rng() * VH) | 0, q = rng();
      if (q < 0.62) { if (zb[y * W + x] < 0.045) blendPx(x, y, v * 0.86, v * 0.9, v * 0.95, 0.5); }
      else if (q < 0.93) { blendPx(x, y, v, v, v, 0.75); if (wind > 0.3) blendPx(x - 1, y, v, v, v, 0.35); }
      else { blendPx(x, y, v, v, v, 0.9); blendPx(x + 1, y, v, v, v, 0.8); blendPx(x, y + 1, v, v, v, 0.8); blendPx(x + 1, y + 1, v, v, v, 0.6); for (let j = 1; j < sl * 2; j++) blendPx(x + 1 + j, y - (j >> 1), v, v, v, 0.25); }
    }
  }
  if (B.ash && !snowing) for (let i = 0; i < area / 420; i++) { // пепел
    const x = (rng() * W) | 0, y = (rng() * VH) | 0, q = rng(), v = q < 0.12 ? [200, 96, 34] : q < 0.6 ? [30, 27, 26] : [lum * 0.5 + 66, lum * 0.5 + 62, lum * 0.5 + 58];
    blendPx(x, y, v[0], v[1], v[2], 0.7); if (q > 0.85) blendPx(x + 1, y, v[0], v[1], v[2], 0.6);
  }
}

function quantize() { // виньетка, цветокоррекция, дизеринг Байера → индексы палитры
  for (let y = 0, i = 0; y < VH; y++) {
    const vy = (y / VH) * 2 - 1;
    for (let x = 0; x < W; x++, i++) {
      const vx = (x / W) * 2 - 1, k = i * 3, vg = 1 - 0.34 * (vx * vx * vx * vx * 0.8 + vy * vy * vy * vy * 0.6);
      let r = col[k] * vg, g = col[k + 1] * vg, b = col[k + 2] * vg;
      const l = r * 0.3 + g * 0.55 + b * 0.15, ct = 0.86 + l * 0.0016; // лёгкий контраст
      r *= ct; g *= ct; b *= ct;
      const d = BAYER[((y & 3) << 2) | (x & 3)] * (7 + l * 0.17);
      frame[y * W + x] = palIndex(r + d, g + d, b + d);
    }
  }
}

function renderScene(st) {
  const B = BIOMES[st.biome], wide = W / VH > 1.8, c = wide ? B.cam.wide : B.cam.tall;
  env = makeEnv(st); lights = []; glows = []; bolt = null; setModel();
  env.tr = B.tint[0]; env.tg = B.tint[1]; env.tb = B.tint[2];
  setCamera(c.eye, c.at, c.fov); placeSun(st, B);
  const live = makeRng(st.seed);
  B.build(makeRng(hash2(B.name.length, 77) * 1e9), live);
  if (st.weather === "storm" && (st.forced || live() < 0.7)) makeBolt(live);
  compose(st, B); drawGlows(); drawWeather(st, B, live); quantize();
}

/* ========================== 10. ИНТЕРФЕЙС СТАРОЙ RPG ====================== */

// Заголовочный шрифт 7 px с засечками. Строки разделены «/»
const FONT_T = {
  A: "..#../..#../.#.#./.#.#./#####/#...#/##.##", B: "####./.#..#/.#..#/.###./.#..#/.#..#/####.", C: ".###./#...#/#..../#..../#..../#...#/.###.",
  D: "####./.#..#/.#..#/.#..#/.#..#/.#..#/####.", E: "#####/.#..#/.#.../.###./.#.../.#..#/#####", F: "#####/.#..#/.#.../.###./.#.../.#.../###..",
  G: ".###./#...#/#..../#.###/#...#/#...#/.###.", H: "##.##/#...#/#...#/#####/#...#/#...#/##.##", I: "###/.#./.#./.#./.#./.#./###",
  J: "..###/...#./...#./...#./#..#./#..#./.##..", K: "##.##/.#.#./.##../.##../.#.#./.#.#./##.##", L: "###../.#.../.#.../.#.../.#.../.#..#/#####",
  M: "#...#/##.##/#.#.#/#.#.#/#...#/#...#/##.##", N: "##.##/##..#/##..#/#.#.#/#..##/#..##/##.##", O: ".###./#...#/#...#/#...#/#...#/#...#/.###.",
  P: "####./.#..#/.#..#/.###./.#.../.#.../###..", Q: ".###./#...#/#...#/#...#/#.#.#/#..#./.##.#", R: "####./.#..#/.#..#/.###./.#.#./.#..#/###.#",
  S: ".####/#...#/#..../.###./....#/#...#/####.", T: "#####/#.#.#/..#../..#../..#../..#../.###.", U: "##.##/#...#/#...#/#...#/#...#/#...#/.###.",
  V: "##.##/#...#/#...#/.#.#./.#.#./..#../..#..", W: "##.##/#...#/#...#/#.#.#/#.#.#/##.##/#...#", X: "##.##/#...#/.#.#./..#../.#.#./#...#/##.##",
  Y: "##.##/#...#/.#.#./..#../..#../..#../.###.", Z: "#####/#..#./...#./..#../.#.../.#..#/#####",
  0: ".##./#..#/#..#/#..#/#..#/#..#/.##.", 1: ".#./##./.#./.#./.#./.#./###", 2: ".##./#..#/...#/..#./.#../#..#/####", 3: "###./...#/...#/.##./...#/...#/###.",
  4: "..#./.##./#.#./#.#./####/..#./.###", 5: "####/#.../###./...#/...#/#..#/.##.", 6: ".##./#.../###./#..#/#..#/#..#/.##.", 7: "####/#..#/...#/..#./..#./.#../.#..",
  8: ".##./#..#/#..#/.##./#..#/#..#/.##.", 9: ".##./#..#/#..#/.###/...#/..#./.#..", "-": ".../.../.../###/.../.../...", "+": ".../.../.#./###/.#./.../...",
  "°": "##/##/../../../../..", " ": ".../.../.../.../.../.../...",
};
// Мелкий шрифт 5 px для описаний
const FONT_B = {
  A: ".##./#..#/####/#..#/#..#", B: "###./#..#/###./#..#/###.", C: ".###/#.../#.../#.../.###", D: "###./#..#/#..#/#..#/###.", E: "####/#.../###./#.../####", F: "####/#.../###./#.../#...",
  G: ".###/#.../#.##/#..#/.###", H: "#..#/#..#/####/#..#/#..#", I: "#/#/#/#/#", J: "...#/...#/...#/#..#/.##.", K: "#..#/#.#./##../#.#./#..#", L: "#.../#.../#.../#.../####",
  M: "#...#/##.##/#.#.#/#...#/#...#", N: "#..#/##.#/#.##/#..#/#..#", O: ".##./#..#/#..#/#..#/.##.", P: "###./#..#/###./#.../#...", Q: ".##./#..#/#..#/#.#./.#.#", R: "###./#..#/###./#.#./#..#",
  S: ".###/#.../.##./...#/###.", T: "###/.#./.#./.#./.#.", U: "#..#/#..#/#..#/#..#/.##.", V: "#..#/#..#/#..#/.##./.##.", W: "#...#/#...#/#.#.#/##.##/#...#", X: "#..#/#..#/.##./#..#/#..#",
  Y: "#.#/#.#/.#./.#./.#.", Z: "####/..#./.#../#.../####", " ": "../../../../..", "-": ".../.../###/.../...", "'": "#/#/./././.".slice(0, 9), ".": "././././#", "·": "././#/./.",
  0: ".##./#..#/#..#/#..#/.##.", 1: ".#/##/.#/.#/.#", 2: "###./...#/.##./#.../####", 3: "###./...#/.##./...#/###.", 4: "#..#/#..#/####/...#/...#", 5: "####/#.../###./...#/###.", 6: ".##./#.../###./#..#/.##.", 7: "####/...#/..#./.#../.#..", 8: ".##./#..#/.##./#..#/.##.", 9: ".##./#..#/.###/...#/.##.",
};

function textWidth(s, F) { let w = 0; for (const c of s) w += (F[c] || F[" "]).split("/")[0].length + 1; return w - 1; }
function drawText(s, x, y, F, ramp) { // ramp: цвета строк сверху вниз — «металлический» градиент
  const sh = palIndex(4, 4, 6), put = (X, Y, c) => { if (X >= 0 && Y >= 0 && X < W && Y < H) frame[Y * W + X] = c; };
  for (let pass = 0; pass < 2; pass++) {
    let cx = Math.round(x);
    for (const c of s) {
      const g = (F[c] || F[" "]).split("/");
      for (let j = 0; j < g.length; j++) for (let i = 0; i < g[j].length; i++) if (g[j][i] === "#") {
        if (pass === 0) put(cx + i + 1, y + j + 1, sh); else put(cx + i, y + j, ramp[Math.min(ramp.length - 1, j)]);
      }
      cx += g[0].length + 1;
    }
  }
}

const ROMAN = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
const PHASE_NAME = { dawn: "DAWN", day: "DAY", dusk: "DUSK", night: "NIGHT" };

const LINES = {
  dawn: ["A PALE SUN WITHOUT WARMTH", "THE NIGHT LETS GO SLOWLY", "ANOTHER GREY MORNING"],
  day: ["THE WORLD REMAINS SILENT", "NO SOULS WERE FOUND", "THE LIGHT GIVES NO COMFORT"],
  dusk: ["THE SUN DROWNS IN BLOOD", "SHADOWS REMEMBER YOU", "THE LAST LIGHT IS DYING"],
  night: ["KEEP CLOSE TO THE FIRE", "SOMETHING WALKS UNSEEN", "THE MOON IS WATCHING"],
  rain: ["RAIN WASHES OLD BLOOD", "THE STONES ARE WEEPING", "COLD RAIN WITHOUT END"],
  storm: ["THE SKY REMEMBERS WRATH", "THUNDER WAKES THE DEAD", "THE OLD GODS QUARREL"],
  snow: ["SNOW BURIES THE NAMELESS", "ALL TRACKS ARE LOST", "WHITE SILENCE DESCENDS"],
  fog: ["BEYOND THE FOG", "THE FOG HAS SWALLOWED ALL", "NOTHING LIES AHEAD"],
};
function pickLine(st, maxW) {
  const w = LINES[st.weather], r = hash2(st.hourId, 5), pool = w && r < 0.55 ? w : r < 0.78 || w ? BIOMES[st.biome].lines : LINES[st.phase];
  const fit = pool.filter((s) => textWidth(s, FONT_B) <= maxW), list = fit.length ? fit : ["NO SOULS WERE FOUND", "THE AGE OF ASH"].slice(textWidth("NO SOULS WERE FOUND", FONT_B) <= maxW ? 0 : 1);
  return list[(hash2(st.hourId, 11) * list.length) | 0];
}

function drawHUD(st, family) {
  const C = (h) => palIndex(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16));
  const bg = [C("050507"), C("0c0d11"), C("14161b"), C("100b08")], y0 = VH;
  for (let y = y0; y < H; y++) for (let x = 0; x < W; x++) { // каменная плита с дизерингом
    const n = vnoise(x * 0.13, y * 0.2, 64) * 1.5 + (1 - (y - y0) / (H - y0)) * 1.1 + BAYER[((y & 3) << 2) | (x & 3)] * 1.1;
    frame[y * W + x] = n > 1.75 ? bg[2] : n > 1.0 ? bg[1] : bg[0];
  }
  const row = (y, c) => frame.fill(C(c), y * W, y * W + W);
  row(y0, "050507"); row(y0 + 1, "624e39"); row(y0 + 2, "281d15"); row(y0 + 3, "050507");
  // шкала суток на бронзовом канте: отметины рассвета и заката, ромб — текущий час
  const m = Math.round(W * 0.075), X = (h) => Math.round(m + (W - 2 * m) * (h / 24));
  for (let h = 0; h <= 24; h += 6) frame[(y0 + 2) * W + X(h)] = C("7d674d");
  for (let x = X(st.riseH); x <= X(st.setH); x++) frame[(y0 + 1) * W + x] = C("9a8467");
  const gem = X(st.hourF), gc = { dawn: ["9cafbf", "566e8b"], day: ["c8b68c", "7d674d"], dusk: ["bd5236", "811f1f"], night: ["768da5", "2a3b56"] }[st.phase];
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
    const d = Math.abs(i) + Math.abs(j), y = y0 + 1 + j, x = gem + i;
    if (d > 3 || x < 0 || x >= W) continue;
    frame[y * W + x] = d === 3 ? C("050507") : d === 2 ? C("624e39") : i + j < 0 ? C(gc[0]) : C(gc[1]);
  }
  const bone = ["e6dab4", "e6dab4", "c8b68c", "c8b68c", "9a8467", "9a8467", "7d674d"].map(C), dim = [C("9a8467"), C("9a8467"), C("7d674d"), C("7d674d"), C("7d674d")];
  const cold = ["c2cbd3", "c2cbd3", "9cafbf", "9cafbf", "768da5", "768da5", "566e8b"].map(C), warm = ["f3c173", "f3c173", "df8d38", "df8d38", "bd6420", "bd6420", "8f4414"].map(C);
  const B = BIOMES[st.biome], T = st.temp;
  const tRaw = T === null ? null : Math.round(CONFIG.fahrenheit ? T * 1.8 + 32 : T);
  const temp = tRaw === null ? "--°" : (tRaw > 0 ? "+" : "") + tRaw + "°", tc = T === null ? bone : T <= 0 ? cold : T >= 18 ? warm : bone;
  const time = PHASE_NAME[st.phase] + " · " + ROMAN[st.hour % 12], small = family === "small", px = small ? 9 : 13, y1 = y0 + (small ? 6 : 8), line = pickLine(st, small ? W - 2 * px : W * 0.66);
  if (small) { // имя · описание · время и температура
    const name = textWidth(B.name, FONT_T) <= W - 2 * px ? B.name : B.name.replace(/^THE /, "");
    if (textWidth(name, FONT_T) <= W - 2 * px) drawText(name, (W - textWidth(name, FONT_T)) / 2, y1, FONT_T, bone);
    else drawText(name, (W - textWidth(name, FONT_B)) / 2, y1 + 1, FONT_B, bone);
    drawText(line, (W - textWidth(line, FONT_B)) / 2, y1 + 10, FONT_B, dim);
    drawText(time, px + 4, y1 + 19, FONT_B, bone.slice(2)); drawText(temp, W - px - 4 - textWidth(temp, FONT_T), y1 + 18, FONT_T, tc);
  } else {
    drawText(B.name, px, y1, FONT_T, bone); drawText(temp, W - px - textWidth(temp, FONT_T), y1, FONT_T, tc);
    drawText(line, px, y1 + 11, FONT_B, dim); drawText(time, W - px - textWidth(time, FONT_B), y1 + 11, FONT_B, dim);
  }
}

/* ====================== 11. КАДР → PNG БЕЗ СТОРОННИХ БИБЛИОТЕК ============ */

const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();

/* Индексированный PNG, увеличенный в cell раз «ближайшим соседом».
 * Deflate пишется вручную: повтор пикселя — совпадение с дистанцией 1,
 * повтор строки — совпадение с дистанцией в строку. Файл выходит ~100–250 КБ. */
function encodePNG(pw, ph, cell) {
  let out = new Uint8Array(65536), n = 0, bits = 0, nb = 0;
  const byte = (b) => { if (n === out.length) { const q = new Uint8Array(n * 2); q.set(out); out = q; } out[n++] = b; };
  const u32 = (v) => { byte(v >>> 24); byte((v >>> 16) & 255); byte((v >>> 8) & 255); byte(v & 255); };
  const put = (v, l) => { bits |= v << nb; nb += l; while (nb >= 8) { byte(bits & 255); bits >>>= 8; nb -= 8; } };
  const rev = (v, l) => { let r = 0; while (l--) { r = (r << 1) | (v & 1); v >>= 1; } return r; };
  const chunk = (type, body) => {
    const at = n; u32(0);
    const st = n; for (const c of type) byte(c.charCodeAt(0));
    body();
    const len = n - st - 4; out[at] = len >>> 24; out[at + 1] = (len >>> 16) & 255; out[at + 2] = (len >>> 8) & 255; out[at + 3] = len & 255;
    let c = -1; for (let i = st; i < n; i++) c = CRC[(c ^ out[i]) & 255] ^ (c >>> 8);
    u32(~c >>> 0);
  };
  // таблицы фиксированных кодов Хаффмана
  const LIT = []; for (let i = 0; i < 144; i++) LIT.push(rev(0x30 + i, 8));
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const putLen = (l) => { let k = 28; while (LB[k] > l) k--; const s = 257 + k; if (s < 280) put(rev(s - 256, 7), 7); else put(rev(0xc0 + s - 280, 8), 8); if (LX[k]) put(l - LB[k], LX[k]); };
  const stride = pw + 1;
  let dk = 0, db = 1; while (true) { const ex = dk < 2 ? 0 : (dk >> 1) - 1; if (stride < db + (1 << ex)) break; db += 1 << ex; dk++; }
  const dex = dk < 2 ? 0 : (dk >> 1) - 1, dcode = rev(dk, 5), dval = stride - db;
  const run = (len, far) => { while (len > 0) { let l = Math.min(258, len); if (len - l > 0 && len - l < 3) l -= 3; putLen(l); if (far) { put(dcode, 5); if (dex) put(dval, dex); } else put(0, 5); len -= l; } };

  for (const b of [137, 80, 78, 71, 13, 10, 26, 10]) byte(b);
  chunk("IHDR", () => { u32(pw); u32(ph); byte(8); byte(3); byte(0); byte(0); byte(0); });
  chunk("PLTE", () => { for (const c of PALETTE) { byte(c[0]); byte(c[1]); byte(c[2]); } });
  chunk("IDAT", () => {
    byte(0x78); byte(0x01); put(1, 1); put(1, 2);
    let a = 1, b = 0; const M = 65521;
    for (let y = 0; y < H; y++) {
      const rep = Math.min(cell, ph - y * cell);
      if (rep <= 0) break;
      put(LIT[0], 8); // фильтр строки «None»
      let sa = 0, sb = 0, left = pw, x = 0;
      while (left > 0) {
        const c = frame[y * W + x]; let r = 1;
        while (x + r < W && frame[y * W + x + r] === c) r++;
        const len = Math.min(left, r * cell);
        put(LIT[c], 8);
        if (len > 3) run(len - 1, false); else for (let i = 1; i < len; i++) put(LIT[c], 8);
        sa += c * len; sb += c * (len * left - (len * (len - 1)) / 2);
        left -= len; x += r;
      }
      if (rep > 1) run(stride * (rep - 1), true);
      for (let i = 0; i < rep; i++) { b = (b + stride * a + sb) % M; a = (a + sa) % M; } // Adler-32 сразу целой строкой
    }
    put(0, 7); if (nb) { byte(bits & 255); bits = 0; nb = 0; }
    u32(((b << 16) | a) >>> 0);
  });
  chunk("IEND", () => {});
  return out.subarray(0, n);
}

function toBase64(u8) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", parts = [], n = u8.length;
  let s = "";
  for (let i = 0; i < n; i += 3) {
    const v = (u8[i] << 16) | ((i + 1 < n ? u8[i + 1] : 0) << 8) | (i + 2 < n ? u8[i + 2] : 0);
    s += A[v >> 18] + A[(v >> 12) & 63] + (i + 1 < n ? A[(v >> 6) & 63] : "=") + (i + 2 < n ? A[v & 63] : "=");
    if (s.length > 8000) { parts.push(s); s = ""; }
  }
  parts.push(s);
  return parts.join("");
}

function frameToImage(pw, ph, cell) {
  try {
    const d = Data.fromBase64String(toBase64(encodePNG(pw, ph, cell))), img = d && Image.fromData(d);
    if (img && img.size.width > 0) return img;
  } catch (e) { console.warn("PNG: " + e); }
  // запасной путь: DrawContext, горизонтальными полосами одного цвета
  const dc = new DrawContext(), colors = PALETTE.map((c) => new Color("#" + c.map((v) => ("0" + v.toString(16)).slice(-2)).join("")));
  dc.size = new Size(pw, ph); dc.respectScreenScale = false; dc.opaque = true;
  for (let y = 0; y < H; y++) for (let x = 0; x < W;) {
    const c = frame[y * W + x]; let r = 1;
    while (x + r < W && frame[y * W + x + r] === c) r++;
    dc.setFillColor(colors[c]); dc.fillRect(new Rect(x * cell, y * cell, r * cell, cell)); x += r;
  }
  return dc.getImage();
}

/* ================= 12. ДАННЫЕ: ПОГОДА, КЭШ, АСТРОНОМИЯ ==================== */

const fm = FileManager.local();
const DIR = fm.joinPath(fm.documentsDirectory(), "living-world");
const CACHE = fm.joinPath(DIR, "weather-v1.json");

function readCache() {
  try { if (fm.fileExists(CACHE)) { const c = JSON.parse(fm.readString(CACHE)); if (c && typeof c === "object") return c; } } catch (e) { console.warn("cache: " + e); }
  return {};
}
function writeCache(c) {
  try { if (!fm.fileExists(DIR)) fm.createDirectory(DIR, true); fm.writeString(CACHE, JSON.stringify(c)); } catch (e) { console.warn("cache write: " + e); }
}

/* Сеть трогаем не чаще weatherTTL. Вместе с текущей погодой берём почасовой
 * прогноз на 4 дня: без интернета мир продолжает жить по нему.            */
async function loadWeather(force) {
  const now = Date.now(), c = readCache(), min = 60000;
  const fresh = c.data && now - c.at < CONFIG.weatherTTL * min && now >= c.at;
  const cooling = c.failedAt && now - c.failedAt < CONFIG.retryAfter * min && now >= c.failedAt;
  if (!force && (fresh || cooling)) return c.data || null;
  const P = CONFIG.place;
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + P.lat + "&longitude=" + P.lon +
    "&current=temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m,snow_depth" +
    "&hourly=temperature_2m,weather_code,precipitation,wind_speed_10m,snow_depth&daily=sunrise,sunset" +
    "&timeformat=unixtime&timezone=auto&forecast_days=4";
  try {
    const r = new Request(url); r.timeoutInterval = 9;
    const j = await r.loadJSON();
    if (!j || j.error || !j.current || !j.hourly || typeof j.current.weather_code !== "number") throw new Error((j && j.reason) || "bad response");
    const h = j.hourly, n = (v) => (typeof v === "number" ? v : 0);
    const data = {
      offset: j.utc_offset_seconds,
      cur: { t: j.current.time, temp: j.current.temperature_2m, code: j.current.weather_code, rain: n(j.current.precipitation), wind: n(j.current.wind_speed_10m), depth: n(j.current.snow_depth) },
      hours: h.time.map((t, i) => [t, h.temperature_2m[i], h.weather_code[i], n(h.precipitation[i]), n(h.wind_speed_10m[i]), n((h.snow_depth || [])[i])]),
      sun: ((j.daily && j.daily.sunrise) || []).map((s, i) => [s, j.daily.sunset[i]]),
    };
    writeCache({ at: now, data });
    return data;
  } catch (e) {
    console.warn("weather: " + e);
    c.failedAt = now; writeCache(c);
    return c.data || null;
  }
}

function weatherNow(data, now) {
  if (!data) return null;
  const c = data.cur, age = now - c.t;
  if (age > -3600 && age < 5400) return c;
  let best = null, bd = 5400;
  for (const h of data.hours) { const d = Math.abs(h[0] - now); if (d < bd && typeof h[1] === "number") { bd = d; best = h; } }
  return best && { temp: best[1], code: best[2], rain: best[3], wind: best[4], depth: best[5] };
}

// Коды WMO → погода сцены и её сила 0..1
function classify(w) {
  if (!w) return { type: "cloudy", power: 0.5 };
  const c = w.code;
  if (c >= 95) return { type: "storm", power: c > 95 ? 1 : 0.75 };
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { type: "snow", power: { 71: 0.3, 73: 0.6, 75: 1, 77: 0.25, 85: 0.5, 86: 1 }[c] || 0.5 };
  if (c >= 51 && c <= 82) return { type: "rain", power: { 51: 0.1, 53: 0.25, 55: 0.4, 56: 0.2, 57: 0.4, 61: 0.35, 63: 0.65, 65: 1, 66: 0.4, 67: 0.9, 80: 0.45, 81: 0.75, 82: 1 }[c] || 0.5 };
  if (c === 45 || c === 48) return { type: "fog", power: 0.8 };
  return { type: c >= 2 ? "cloudy" : "clear", power: 0.5 };
}

// Восход и закат по формулам — если сети не было вовсе (секунды UTC)
function solar(dayStart) {
  const P = CONFIG.place, rad = Math.PI / 180, n = dayStart / 86400 - 10957; // дни от 2000-01-01
  const M = (357.529 + 0.98560028 * n) * rad, l = (280.459 + 0.98564736 * n) * rad + (1.915 * Math.sin(M) + 0.02 * Math.sin(2 * M)) * rad;
  const dec = Math.asin(Math.sin(23.439 * rad) * Math.sin(l)), y = Math.pow(Math.tan(11.72 * rad), 2), L0 = (280.459 + 0.98564736 * n) * rad;
  const eot = (y * Math.sin(2 * L0) - 0.0334 * Math.sin(M) + 4 * y * 0.0167 * Math.sin(M) * Math.cos(2 * L0)) / rad * 240;
  const ch = (Math.sin(-0.833 * rad) - Math.sin(P.lat * rad) * Math.sin(dec)) / (Math.cos(P.lat * rad) * Math.cos(dec));
  const H0 = (Math.acos(clamp(ch, -1, 1)) / rad) * 240, noon = dayStart + 43200 - P.lon * 240 - eot;
  return [noon - H0, noon + H0];
}

function parseParams(s) {
  const o = {};
  for (const p of String(s || "").toLowerCase().split(/[;,&\n]+/)) { const [k, v] = p.split("=").map((q) => (q || "").trim()); if (k && v) o[k] = v; else if (BIOMES[k]) o.biome = k; }
  if (!BIOMES[o.biome]) delete o.biome;
  if (!LIGHT[o.time]) delete o.time;
  if (!COVER[o.weather]) delete o.weather;
  return o;
}

// Собирает всё состояние мира на момент now (секунды UTC)
function worldState(data, now, over) {
  const off = data && typeof data.offset === "number" ? data.offset : CONFIG.place.utcOffset;
  const loc = now + off, day = Math.floor(loc / 86400), dayUTC = day * 86400 - off, hourF = (loc - day * 86400) / 3600;
  let sun = null;
  if (data) for (const s of data.sun) if (s[0] >= dayUTC && s[0] < dayUTC + 86400) sun = s;
  if (!sun) sun = solar(dayUTC + off);
  const [rise, set] = sun, len = set - rise;
  // границы фаз; короткий зимний день сжимает их пропорционально
  const d0 = rise - 2700, d1 = rise + Math.min(6000, len * 0.24), k0 = set - Math.min(4800, len * 0.2), k1 = set + 2700;
  let phase, a, b, next;
  if (now < d0) { phase = "night"; a = d0 - 21600; b = d0; next = "dawn"; } else if (now < d1) { phase = "dawn"; a = d0; b = d1; next = "day"; }
  else if (now < k0) { phase = "day"; a = d1; b = k0; next = "dusk"; } else if (now < k1) { phase = "dusk"; a = k0; b = k1; next = "night"; } else { phase = "night"; a = k1; b = dayUTC + 86400 + 25000; next = "dawn"; }
  let prog = clamp((now - a) / (b - a), 0, 1), blend = b - now < 1500 ? 0.5 * (1 - (b - now) / 1500) : 0; // мягкий переход к следующей фазе
  const w = weatherNow(data, now), c = classify(w), forced = !!(over.weather || over.time);
  if (over.time) { phase = over.time; prog = 0.5; blend = 0; }
  if (over.weather) { c.type = over.weather; c.power = 0.75; }
  const slot = Math.floor(loc / 3600 / Math.max(1, CONFIG.biomeHours));
  const bucket = Math.floor(now / 600), hour = Math.floor(hourF), moon = ((((now / 86400 - 10962.76) / 29.530588853) % 1) + 1) % 1; // новолуние 2000-01-06
  return {
    biome: over.biome || BIOME_ORDER[((slot % 6) + 6) % 6], phase, next: blend > 0 ? next : null, blend, prog, forced,
    weather: c.type, power: c.power, temp: w ? w.temp : null, wind: w ? w.wind : 12, ground: !over.weather && !!w && w.depth >= 0.03 && w.temp < 2,
    moon, seed: bucket ^ 0x5eed, drift: (now / 600) % 640 * 0.7, hour: over.time ? { dawn: 7, day: 12, dusk: 18, night: 23 }[over.time] : hour,
    hourF: over.time ? { dawn: 7, day: 12, dusk: 18, night: 23 }[over.time] : hourF, hourId: Math.floor(loc / 3600),
    riseH: clamp((rise + off) / 3600 - day * 24, 0, 24), setH: clamp((set + off) / 3600 - day * 24, 0, 24), phaseEnd: b,
  };
}

/* ============================= 13. ВИДЖЕТ ================================= */

// Размеры виджетов в пунктах: [ширина экрана, высота, small, medium ширина, large высота]
const SIZES = [
  [440, 956, 170, 364, 382], [430, 932, 170, 364, 382], [428, 926, 170, 364, 382], [420, 912, 162, 350, 368], [414, 896, 169, 360, 379], [414, 736, 159, 348, 357],
  [402, 874, 162, 344, 366], [393, 852, 158, 338, 354], [390, 844, 158, 338, 354], [375, 812, 155, 329, 345], [375, 667, 148, 321, 324], [360, 780, 155, 329, 345], [320, 568, 141, 292, 311],
];
function widgetPixels(family) {
  const s = Device.screenSize(), w = Math.min(s.width, s.height), h = Math.max(s.width, s.height), scale = Device.screenScale() || 3;
  let best = SIZES[7], bd = 1e9;
  for (const q of SIZES) { const d = Math.abs(q[0] - w) * 2 + Math.abs(q[1] - h); if (d < bd) { bd = d; best = q; } }
  const [, , sm, md, lg] = best;
  const pw = family === "small" ? sm : md, ph = family === "large" ? lg : sm;
  const cell = CONFIG.pixelSize || (scale >= 3 ? 4 : 3);
  return { pw: Math.round(pw * scale), ph: Math.round(ph * scale), cell };
}

function renderWidgetImage(st, family) {
  const { pw, ph, cell } = widgetPixels(family), w = Math.ceil(pw / cell), h = Math.ceil(ph / cell);
  initBuffers(w, h, h - (family === "small" ? 37 : family === "medium" ? 31 : 35));
  renderScene(st); drawHUD(st, family);
  return frameToImage(pw, ph, cell);
}

const normFamily = (f) => (f === "medium" || f === "large" ? f : /extra/i.test(f || "") ? "large" : "small");

async function buildWidget(family, over, force) {
  const now = Date.now() / 1000, widget = new ListWidget();
  widget.backgroundColor = new Color("#050507"); widget.setPadding(0, 0, 0, 0);
  const last = fm.joinPath(DIR, "last-" + family + ".png");
  let next = now + CONFIG.refreshMinutes * 60;
  try {
    const st = worldState(await loadWeather(force), now, over), t0 = Date.now(), img = renderWidgetImage(st, family);
    console.log(st.biome + " / " + st.phase + " / " + st.weather + " — " + (Date.now() - t0) + " ms");
    widget.backgroundImage = img;
    // обновиться к началу часа или смене времени суток, если они раньше
    for (const t of [(Math.floor(now / 3600) + 1) * 3600 + 5, st.phaseEnd + 5]) if (t > now + 240 && t < next) next = t;
    if (!over.biome && !over.time && !over.weather) { try { if (!fm.fileExists(DIR)) fm.createDirectory(DIR, true); fm.writeImage(last, img); } catch (e) { console.warn("save: " + e); } }
  } catch (e) { // последняя удачная картина лучше пустоты
    console.error(e);
    if (fm.fileExists(last)) widget.backgroundImage = fm.readImage(last);
    else { const t = widget.addText("THE WORLD IS LOST\n" + e); t.font = new Font("Menlo", 11); t.textColor = new Color("#c8b68c"); t.centerAlignText(); }
  }
  widget.refreshAfterDate = new Date(next * 1000);
  return widget;
}

async function choose(title, items) { // меню в приложении; null — отмена
  const a = new Alert(); a.title = title;
  for (const i of items) a.addAction(i);
  a.addCancelAction("Back");
  const r = await a.presentSheet();
  return r < 0 ? null : r;
}

async function present(family, over, force) {
  const w = await buildWidget(family, over, force);
  if (family === "small") await w.presentSmall(); else if (family === "medium") await w.presentMedium(); else await w.presentLarge();
}

async function appMenu() {
  const fam = ["small", "medium", "large"];
  const r = await choose("LIVING WORLD", ["Small", "Medium", "Large", "Choose biome / time / weather", "Refresh weather now"]);
  if (r === null) return;
  if (r < 3) return present(fam[r], {}, false);
  if (r === 4) return present("large", {}, true);
  const over = {}, times = ["dawn", "day", "dusk", "night"], ws = Object.keys(COVER);
  const b = await choose("LOCATION", BIOME_ORDER.map((k) => BIOMES[k].name)); if (b === null) return; over.biome = BIOME_ORDER[b];
  const t = await choose("TIME", ["NOW"].concat(times.map((s) => s.toUpperCase()))); if (t === null) return; if (t) over.time = times[t - 1];
  const w = await choose("WEATHER", ["NOW"].concat(ws.map((s) => s.toUpperCase()))); if (w === null) return; if (w) over.weather = ws[w - 1];
  const f = await choose("SIZE", ["Small", "Medium", "Large"]); if (f === null) return;
  return present(fam[f], over, false);
}

if (config.runsInWidget) Script.setWidget(await buildWidget(normFamily(config.widgetFamily), parseParams(args.widgetParameter), false));
else await appMenu();
Script.complete();
