// ═══════════════════════════════════════════════════════════════════════════
//  02 · SURFACE — палитра и индексное изображение
//
//  Как и на PS1, любое изображение хранится индексами в общей палитре (CLUT).
//  Поэтому сцены, обложки, рамки и текст складываются простым копированием.
// ═══════════════════════════════════════════════════════════════════════════

const PALETTE = []; // [[r, g, b], …], не более 256
const PALETTE_INDEX = {};

function paletteAdd(rgb) {
  const key = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
  if (PALETTE_INDEX[key] === undefined) {
    PALETTE_INDEX[key] = PALETTE.length;
    PALETTE.push(rgb);
  }
  return PALETTE_INDEX[key];
}

(function buildPalette() {
  const ramp = (stops, steps) => {
    const colors = stops.map(hexToRgb);
    for (let i = 0; i < steps; i++) {
      const p = (i / (steps - 1)) * (colors.length - 1);
      const k = Math.min(Math.floor(p), colors.length - 2);
      const t = p - k;
      paletteAdd([0, 1, 2].map((c) => Math.round(lerp(colors[k][c], colors[k + 1][c], t))));
    }
  };
  ramp(['#000000', '#090909', '#171717', '#252525', '#3e3c3a', '#5a5753', '#777777', '#a29c8c', '#c9c0a8', '#efe8d2'], 28);
  ramp(['#0b0806', '#1d1611', '#352a20', '#564532', '#7a6442', '#a58b58', '#d6bc82'], 22);
  ramp(['#0a0304', '#260a0d', '#4a1218', '#741e26', '#a2332f', '#d2604a'], 20);
  ramp(['#1a0b05', '#4a1d0a', '#8c3c10', '#cc6d1c', '#f0a640', '#ffdc8c', '#fff6d6'], 20);
  ramp(['#04070b', '#0c141d', '#182632', '#2b404f', '#4b6472', '#7c959d', '#b6c8ca'], 24);
  ramp(['#060805', '#12170f', '#252d1b', '#434c2c', '#6e7447', '#a3a274'], 16);
  ramp(['#07050a', '#160f1e', '#2b1d3a', '#4b355c', '#7a6086', '#ad98b0'], 16);
  ramp(['#140c08', '#3a2317', '#6d422b', '#a26f4a', '#d6a67a'], 12);
  ramp(['#041010', '#0f2a2a', '#26504e', '#588480'], 8);
})();

const nearest = (() => {
  // Ключ 5-5-5 с корневой шкалой: тёмным тонам достаётся больше точности.
  const key = new Uint8Array(256);
  for (let i = 0; i < 256; i++) key[i] = Math.min(31, Math.round(Math.sqrt(i / 255) * 31));
  const memo = new Int16Array(32768).fill(-1);
  return (r, g, b) => {
    const k = (key[r] << 10) | (key[g] << 5) | key[b];
    let hit = memo[k];
    if (hit >= 0) return hit;
    let best = Infinity;
    hit = 0;
    for (let i = 0; i < PALETTE.length; i++) {
      const p = PALETTE[i];
      const dr = p[0] - r;
      const dg = p[1] - g;
      const db = p[2] - b;
      const d = dr * dr * 3 + dg * dg * 4 + db * db * 2;
      if (d < best) {
        best = d;
        hit = i;
      }
    }
    memo[k] = hit;
    return hit;
  };
})();

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

/** Цвет → индекс палитры с упорядоченным дизерингом 4×4. */
function dithered(r, g, b, x, y) {
  const lum = (r * 3 + g * 5 + b) / 9;
  const d = BAYER[(y & 3) * 4 + (x & 3)] * (7 + lum * 0.13);
  const f = (v) => (v + d <= 0 ? 0 : v + d >= 255 ? 255 : (v + d) | 0);
  return nearest(f(r), f(g), f(b));
}

class Surface {
  constructor(w, h, fill) {
    this.w = w;
    this.h = h;
    this.px = new Uint8Array(w * h);
    if (fill) this.px.fill(fill);
  }

  set(x, y, c) {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c;
  }

  get(x, y) {
    return this.px[clamp(y, 0, this.h - 1) * this.w + clamp(x, 0, this.w - 1)];
  }

  rect(x, y, w, h, c) {
    const x0 = Math.max(0, x);
    const x1 = Math.min(this.w, x + w);
    const y1 = Math.min(this.h, y + h);
    if (x1 <= x0) return;
    for (let j = Math.max(0, y); j < y1; j++) this.px.fill(c, j * this.w + x0, j * this.w + x1);
  }

  frame(x, y, w, h, c) {
    this.rect(x, y, w, 1, c);
    this.rect(x, y + h - 1, w, 1, c);
    this.rect(x, y, 1, h, c);
    this.rect(x + w - 1, y, 1, h, c);
  }

  blit(src, dx, dy) {
    this.blitPart(src, 0, 0, src.w, src.h, dx, dy);
  }

  blitPart(src, sx, sy, w, h, dx, dy) {
    for (let j = 0; j < h; j++) {
      const ty = dy + j;
      const fy = sy + j;
      if (ty < 0 || ty >= this.h || fy < 0 || fy >= src.h) continue;
      for (let i = 0; i < w; i++) {
        const tx = dx + i;
        const fx = sx + i;
        if (tx < 0 || tx >= this.w || fx < 0 || fx >= src.w) continue;
        this.px[ty * this.w + tx] = src.px[fy * src.w + fx];
      }
    }
  }

  /** Умножает яркость области на коэффициент f(x, y) ∈ [0…1]. */
  shade(x, y, w, h, f) {
    for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++) {
      for (let i = Math.max(0, x); i < Math.min(this.w, x + w); i++) {
        const k = f(i - x, j - y);
        if (k >= 1) continue;
        const p = PALETTE[this.px[j * this.w + i]];
        this.px[j * this.w + i] = dithered(p[0] * k, p[1] * k, p[2] * k, i, j);
      }
    }
  }

  crop(x, y, w, h) {
    const out = new Surface(w, h);
    out.blitPart(this, x, y, w, h, 0, 0);
    return out;
  }

  /** Уменьшение с усреднением и повторным дизерингом, увеличение — ближайшим соседом. */
  scaled(w, h) {
    if (w === this.w && h === this.h) return this;
    const out = new Surface(w, h);
    const kx = this.w / w;
    const ky = this.h / h;
    for (let y = 0; y < h; y++) {
      const y0 = Math.floor(y * ky);
      const y1 = Math.max(y0 + 1, Math.floor((y + 1) * ky));
      for (let x = 0; x < w; x++) {
        const x0 = Math.floor(x * kx);
        const x1 = Math.max(x0 + 1, Math.floor((x + 1) * kx));
        if (x1 - x0 === 1 && y1 - y0 === 1) {
          out.px[y * w + x] = this.px[y0 * this.w + x0];
          continue;
        }
        let r = 0;
        let g = 0;
        let b = 0;
        for (let j = y0; j < y1; j++) {
          for (let i = x0; i < x1; i++) {
            const p = PALETTE[this.px[j * this.w + i]];
            r += p[0];
            g += p[1];
            b += p[2];
          }
        }
        const n = (y1 - y0) * (x1 - x0);
        out.px[y * w + x] = dithered(r / n, g / n, b / n, x, y);
      }
    }
    return out;
  }

  /** Кадрирует под пропорции w×h вокруг точки (fx, fy) ∈ [0…1] и масштабирует. */
  cover(w, h, fx, fy) {
    const k = Math.min(this.w / w, this.h / h);
    const cw = Math.min(this.w, Math.round(w * k));
    const ch = Math.min(this.h, Math.round(h * k));
    const x = clamp(Math.round(this.w * (fx === undefined ? 0.5 : fx) - cw / 2), 0, this.w - cw);
    const y = clamp(Math.round(this.h * (fy === undefined ? 0.5 : fy) - ch / 2), 0, this.h - ch);
    return this.crop(x, y, cw, ch).scaled(w, h);
  }

  toImage(scale) {
    return Image.fromData(Data.fromBase64String(bytesToBase64(encodePng(this, scale))));
  }

  serialize() {
    return `${this.w}x${this.h}:${bytesToBase64(this.px)}`;
  }

  static deserialize(text) {
    const m = /^(\d+)x(\d+):/.exec(text);
    if (!m) return null;
    const s = new Surface(Number(m[1]), Number(m[2]));
    const bytes = base64ToBytes(text.slice(m[0].length));
    if (bytes.length !== s.px.length) return null;
    for (let i = 0; i < bytes.length; i++) if (bytes[i] >= PALETTE.length) return null;
    s.px = bytes;
    return s;
  }
}
