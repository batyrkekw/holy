// ═══════════════════════════════════════════════════════════════════════════
//  01 · CORE
// ═══════════════════════════════════════════════════════════════════════════

const APP = {
  title: 'THE LAST MELODY',
  subtitle: 'MUSIC FROM BEYOND THE FOG',
  folder: 'TheLastMelody',
  schema: 1,
  // Увеличьте число, если меняете сцены: кэш картинок пересоберётся сам.
  artRevision: 1,
};

const WHISPERS = [
  'THE WORLD IS SILENT.',
  'ONLY MUSIC REMAINS.',
  'BEYOND THE LAST KINGDOM.',
  'LISTEN TO THE FORGOTTEN.',
  'THE LAST MELODY.',
];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const smoothstep = (a, b, v) => smooth(clamp((v - a) / (b - a), 0, 1));

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Генератор случайных чисел с зерном: одинаковый вход — одинаковая картинка. */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 69069)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Плавный шум. wrap > 0 делает его бесшовным с этим периодом. */
function noise2(x, y, seed, wrap) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const w = (n) => (wrap ? ((n % wrap) + wrap) % wrap : n);
  const a = hash2(w(xi), w(yi), seed);
  const b = hash2(w(xi + 1), w(yi), seed);
  const c = hash2(w(xi), w(yi + 1), seed);
  const d = hash2(w(xi + 1), w(yi + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, seed, octaves) {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x, y, seed + i * 17) * amp;
    total += amp;
    amp *= 0.5;
    x *= 2;
    y *= 2;
  }
  return sum / total;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function uid(prefix) {
  const time = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0x7fffffff).toString(36);
  return `${prefix}_${time}${rand}`;
}

function wait(ms) {
  return new Promise((resolve) => Timer.schedule(ms, false, resolve));
}

function plural(n, one, few, many) {
  const d10 = n % 10;
  const d100 = n % 100;
  if (d10 === 1 && d100 !== 11) return `${n} ${one}`;
  if (d10 >= 2 && d10 <= 4 && (d100 < 12 || d100 > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
}

const pluralTracks = (n) => plural(n, 'запись', 'записи', 'записей');

function formatDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

const fold = (text) => String(text || '').trim().toLowerCase().replace(/ё/g, 'е');

const compareText = (a, b) => fold(a).localeCompare(fold(b), 'ru');
