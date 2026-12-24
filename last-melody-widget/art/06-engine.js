// ═══════════════════════════════════════════════════════════════════════════
//  06 · ENGINE — программный 3D-рендер в духе PlayStation
//
//  Low-poly, освещение по вершинам, аффинные текстуры 32×32, округление
//  вершин до целых пикселей, туман и дизеринг — настоящие, а не нарисованные.
// ═══════════════════════════════════════════════════════════════════════════

const TEX = 32;

const TEXTURES = (() => {
  const memo = {};
  const make = (fn) => {
    const t = new Float32Array(TEX * TEX);
    for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) t[y * TEX + x] = fn(x, y);
    return t;
  };
  const n = (x, y, f, s) => noise2((x / TEX) * f, (y / TEX) * f, s, f);
  const recipes = {
    brick: () => make((x, y) => {
      const row = y >> 3;
      const bx = (x + (row & 1) * 8) & 31;
      const joint = (y & 7) === 0 || (bx & 15) === 0;
      if (joint) return 0.34 + n(x, y, 16, 3) * 0.14;
      const edge = (y & 7) === 1 || (bx & 15) === 1 ? 0.16 : (y & 7) === 7 || (bx & 15) === 15 ? -0.16 : 0;
      return 0.6 + hash2(bx >> 4, row, 9) * 0.24 + n(x, y, 16, 5) * 0.3 + edge;
    }),
    slab: () => make((x, y) => {
      const bx = (x + (y >> 4) * 11) & 31;
      const joint = (y & 15) === 0 || bx === 0 || (bx === 17 && y > 16);
      const crack = Math.abs(n(x, y, 4, 21) - 0.5) < 0.022;
      if (joint || crack) return 0.38;
      return 0.62 + n(x, y, 8, 7) * 0.34 + n(x, y, 16, 8) * 0.16;
    }),
    rock: () => make((x, y) => 0.45 + n(x, y, 4, 11) * 0.45 + n(x, y, 16, 12) * 0.28),
    earth: () => make((x, y) => 0.5 + n(x, y, 8, 13) * 0.35 + (hash2(x, y, 14) > 0.86 ? 0.3 : 0) - (hash2(x, y, 15) > 0.88 ? 0.22 : 0)),
    bark: () => make((x, y) => 0.4 + n(x * 3, y, 24, 16) * 0.42 + n(x, y, 8, 17) * 0.26),
    cloth: () => make((x, y) => 0.68 + Math.sin((x / TEX) * Math.PI * 8) * 0.14 + n(x, y, 8, 18) * 0.24 - (y > 27 ? 0.14 : 0)),
    metal: () => make((x, y) => 0.62 + n(x, y, 8, 19) * 0.3 + ((x & 15) === 0 || (y & 15) === 0 ? -0.22 : 0) + (hash2(x, y, 20) > 0.95 ? 0.3 : 0)),
    wood: () => make((x, y) => ((x & 7) === 0 ? 0.36 : 0.55 + n(x * 4, y, 16, 22) * 0.36)),
    roof: () => make((x, y) => (((y & 7) === 0 || ((x + ((y >> 3) & 1) * 4) & 7) === 0) ? 0.4 : 0.72 + n(x, y, 16, 23) * 0.2 - (y & 7) * 0.03)),
    window: () => make((x, y) => {
      const inside = x > 11 && x < 20 && y > 9 && y < 25 && !(y < 13 && (x < 13 || x > 18));
      if (inside) return x === 15 || y === 17 ? 0.5 : 3.4;
      const row = y >> 3;
      return (y & 7) === 0 || ((x + (row & 1) * 8) & 15) === 0 ? 0.36 : 0.66 + n(x, y, 16, 24) * 0.26;
    }),
    plain: () => make(() => 1),
  };
  return (name) => memo[name] || (memo[name] = recipes[name]());
})();

class Scene3D {
  constructor(w, h, options) {
    const o = options;
    this.w = w;
    this.h = h;
    this.fb = new Float32Array(w * h * 3);
    this.zb = new Float32Array(w * h); // 1/z, больше — ближе
    this.focal = (h / 2) / Math.tan(((o.fov || 50) * Math.PI) / 360);
    this.cx = w / 2;
    this.cy = h / 2 + (o.shift || 0);
    this.eye = o.eye;
    this.fog = o.fog || null; // {color, near, far, max}
    this.ambient = o.ambient || [0.1, 0.1, 0.1];
    this.lights = [];
    this.stack = [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]];
    const f = this.norm(this.sub(o.target, o.eye));
    const r = this.norm([-f[2], 0, f[0]]);
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    this.basis = [r, u, f];
  }

  sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }

  norm(a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }

  // ── свет и трансформации ────────────────────────────────────────────────

  point(pos, color, range) { this.lights.push({ pos, color, range }); }

  sun(dir, color) { this.lights.push({ dir: this.norm(dir), color }); }

  /** Вложенная система координат: сдвиг, затем повороты Y → X → Z, затем масштаб. */
  group(t, body) {
    const m = this.stack[this.stack.length - 1];
    const cy = Math.cos(t.ry || 0);
    const sy = Math.sin(t.ry || 0);
    const cx = Math.cos(t.rx || 0);
    const sx = Math.sin(t.rx || 0);
    const cz = Math.cos(t.rz || 0);
    const sz = Math.sin(t.rz || 0);
    const k = t.scale || 1;
    const r = [
      (cy * cz + sy * sx * sz) * k, (-cy * sz + sy * sx * cz) * k, sy * cx * k,
      cx * sz * k, cx * cz * k, -sx * k,
      (-sy * cz + cy * sx * sz) * k, (sy * sz + cy * sx * cz) * k, cy * cx * k,
    ];
    const at = t.at || [0, 0, 0];
    const out = [];
    for (let i = 0; i < 3; i++) {
      const a = m[i * 4];
      const b = m[i * 4 + 1];
      const c = m[i * 4 + 2];
      for (let j = 0; j < 3; j++) out.push(a * r[j] + b * r[3 + j] + c * r[6 + j]);
      out.push(a * at[0] + b * at[1] + c * at[2] + m[i * 4 + 3]);
    }
    this.stack.push(out);
    body();
    this.stack.pop();
  }

  world(p) {
    const m = this.stack[this.stack.length - 1];
    return [
      m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
      m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
      m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
    ];
  }

  view(p) {
    const d = this.sub(p, this.eye);
    return this.basis.map((b) => b[0] * d[0] + b[1] * d[1] + b[2] * d[2]);
  }

  /** Экранные координаты точки мира: [x, y, z]. */
  project(p) {
    const v = this.view(p);
    return [this.cx + (v[0] / v[2]) * this.focal, this.cy - (v[1] / v[2]) * this.focal, v[2]];
  }

  lit(p, n, color, glow) {
    if (glow) return [color[0] * glow, color[1] * glow, color[2] * glow];
    let r = this.ambient[0];
    let g = this.ambient[1];
    let b = this.ambient[2];
    for (const l of this.lights) {
      let k;
      if (l.dir) k = -(n[0] * l.dir[0] + n[1] * l.dir[1] + n[2] * l.dir[2]);
      else {
        const dx = l.pos[0] - p[0];
        const dy = l.pos[1] - p[1];
        const dz = l.pos[2] - p[2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.001;
        const fall = 1 - d / l.range;
        if (fall <= 0) continue;
        k = ((n[0] * dx + n[1] * dy + n[2] * dz) / d) * 0.8 + 0.2;
        k *= fall * fall;
      }
      if (k <= 0) continue;
      r += l.color[0] * k;
      g += l.color[1] * k;
      b += l.color[2] * k;
    }
    return [color[0] * r, color[1] * g, color[2] * b];
  }

  // ── примитивы ───────────────────────────────────────────────────────────

  /**
   * Четырёхугольник a-b-c-d (против часовой, если смотреть снаружи).
   * o: tex, color, n — дробление по сторонам, uv — повтор текстуры, glow, both.
   */
  quad(a, b, c, d, o) {
    const A = this.world(a);
    const B = this.world(b);
    const C = this.world(c);
    const D = this.world(d);
    const e1 = this.sub(C, A);
    const e2 = this.sub(D, B);
    let n = this.norm([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
    const toEye = this.sub(this.eye, A);
    const facing = n[0] * toEye[0] + n[1] * toEye[1] + n[2] * toEye[2];
    if (facing <= 0) {
      if (!o.both) return;
      n = [-n[0], -n[1], -n[2]];
    }
    const [nu, nv] = o.n || [1, 1];
    const [ru, rv] = o.uv || [1, 1];
    const tex = TEXTURES(o.tex || 'plain');
    const grid = [];
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const v = j / nv;
        const p = [0, 1, 2].map((k) => lerp(lerp(A[k], B[k], u), lerp(D[k], C[k], u), v));
        if (o.bump) p[1] += (noise2(p[0] * 0.7 + 50, p[2] * 0.7 + 50, 77) - 0.5) * o.bump;
        grid.push([...this.view(p), u * ru * TEX, (1 - v) * rv * TEX, ...this.lit(p, n, o.color, o.glow)]);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const k = j * (nu + 1) + i;
        this.poly([grid[k], grid[k + 1], grid[k + nu + 2]], tex, o);
        this.poly([grid[k], grid[k + nu + 2], grid[k + nu + 1]], tex, o);
      }
    }
  }

  tri(a, b, c, o) { this.quad(a, b, c, c, o); }

  /** Параллелепипед: центр основания (x, y, z), размеры, необязательное сужение кверху. */
  box(x, y, z, sx, sy, sz, o) {
    const t = o.taper === undefined ? 1 : o.taper;
    const hx = sx / 2;
    const hz = sz / 2;
    const q = (px, py, pz) => [x + px * hx * (py ? t : 1), y + py * sy, z + pz * hz * (py ? t : 1)];
    const face = (a, b, c, d) => this.quad(q(...a), q(...b), q(...c), q(...d), o);
    face([-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1]);
    face([1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1]);
    face([1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1]);
    face([-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1]);
    face([-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]);
    face([-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]);
  }

  /** Гранёный усечённый конус от y0 до y1. squash сплющивает его по Z. */
  prism(x, z, y0, y1, r0, r1, sides, o) {
    const s = o.squash || 1;
    const at = (i, r, y) => {
      const a = ((i + (o.turn || 0)) / sides) * Math.PI * 2;
      return [x + Math.sin(a) * r, y, z + Math.cos(a) * r * s];
    };
    for (let i = 0; i < sides; i++) {
      this.quad(at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1), o);
      if (r1 > 0.001) this.tri([x, y1, z], at(i, r1, y1), at(i + 1, r1, y1), o);
    }
  }

  /** Стрельчатая арка в плоскости XY: проём шириной w, высотой h, толщина рамы t. */
  arch(x, y, z, w, h, t, depth, o) {
    const spring = h * 0.55;
    const pts = [[-w / 2, 0], [-w / 2, spring]];
    const steps = o.steps || 4;
    for (let i = 1; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 3);
      pts.push([w / 2 - w * Math.cos(a), spring + (h - spring) * (Math.sin(a) / Math.sin(Math.PI / 3))]);
    }
    const full = pts.concat(pts.slice(0, -1).reverse().map((p) => [-p[0], p[1]]));
    const outer = full.map((p) => {
      const k = p[1] <= spring ? 0 : (p[1] - spring) / (h - spring);
      return [p[0] + (Math.sign(p[0]) || 0) * t * (1 - k * 0.6), p[1] + t * k * 1.25];
    });
    for (let i = 0; i < full.length - 1; i++) {
      const v = (p, dz) => [x + p[0], y + p[1], z + dz];
      const [a, b, c, d] = [full[i], full[i + 1], outer[i + 1], outer[i]];
      this.quad(v(d, depth / 2), v(a, depth / 2), v(b, depth / 2), v(c, depth / 2), { ...o, both: true });
      this.quad(v(a, depth / 2), v(a, -depth / 2), v(b, -depth / 2), v(b, depth / 2), { ...o, both: true });
      this.quad(v(d, -depth / 2), v(d, depth / 2), v(c, depth / 2), v(c, -depth / 2), { ...o, both: true });
    }
  }

  // ── растеризация ────────────────────────────────────────────────────────

  poly(vs, tex, o) {
    const NEAR = 0.15;
    if (vs.every((v) => v[2] < NEAR)) return;
    if (vs.some((v) => v[2] < NEAR)) {
      const out = [];
      for (let i = 0; i < vs.length; i++) {
        const a = vs[i];
        const b = vs[(i + 1) % vs.length];
        if (a[2] >= NEAR) out.push(a);
        if (a[2] >= NEAR !== b[2] >= NEAR) {
          const t = (NEAR - a[2]) / (b[2] - a[2]);
          out.push(a.map((v, k) => lerp(v, b[k], t)));
        }
      }
      vs = out;
    }
    const fog = this.fog;
    const pts = vs.map((v) => {
      const f = fog && !o.nofog ? clamp((v[2] - fog.near) / (fog.far - fog.near), 0, 1) * (fog.max || 1) : 0;
      // Округление экранных координат — та самая «дрожь» вершин PS1.
      return [Math.round(this.cx + (v[0] / v[2]) * this.focal), Math.round(this.cy - (v[1] / v[2]) * this.focal), 1 / v[2], v[3], v[4], v[5], v[6], v[7], f];
    });
    for (let i = 1; i < pts.length - 1; i++) this.fillTriangle(pts[0], pts[i], pts[i + 1], tex, o);
  }

  fillTriangle(a, b, c, tex, o) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (area === 0) return;
    const { w, h, fb, zb } = this;
    const y0 = Math.max(0, Math.min(a[1], b[1], c[1]));
    const y1 = Math.min(h - 1, Math.max(a[1], b[1], c[1]));
    if (y0 > y1) return;
    const inv = 1 / area;
    const n = 9;
    // Градиенты всех атрибутов по X и Y (аффинно, без перспективной поправки).
    const gx = new Array(n);
    const gy = new Array(n);
    for (let k = 2; k < n; k++) {
      const d1 = b[k] - a[k];
      const d2 = c[k] - a[k];
      gx[k] = (d1 * (c[1] - a[1]) - d2 * (b[1] - a[1])) * inv;
      gy[k] = (d2 * (b[0] - a[0]) - d1 * (c[0] - a[0])) * inv;
    }
    const fog = this.fog ? this.fog.color : [0, 0, 0];
    const edges = [[a, b], [b, c], [c, a]];
    const mask = TEX - 1;
    const alpha = o.alpha === undefined ? 1 : o.alpha;
    for (let y = y0; y <= y1; y++) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const [p, q] of edges) {
        const top = p[1] < q[1] ? p : q;
        const bot = p[1] < q[1] ? q : p;
        if (y < top[1] || y > bot[1]) continue;
        if (top[1] === bot[1]) {
          lo = Math.min(lo, p[0], q[0]);
          hi = Math.max(hi, p[0], q[0]);
        } else {
          const x = top[0] + ((bot[0] - top[0]) * (y - top[1])) / (bot[1] - top[1]);
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
        }
      }
      const x0 = Math.max(0, Math.round(lo));
      const x1 = Math.min(w - 1, Math.round(hi));
      if (x0 > x1) continue;
      const dx = x0 - a[0];
      const dy = y - a[1];
      let z = a[2] + gx[2] * dx + gy[2] * dy;
      let u = a[3] + gx[3] * dx + gy[3] * dy;
      let v = a[4] + gx[4] * dx + gy[4] * dy;
      let r = a[5] + gx[5] * dx + gy[5] * dy;
      let g = a[6] + gx[6] * dx + gy[6] * dy;
      let bl = a[7] + gx[7] * dx + gy[7] * dy;
      let f = a[8] + gx[8] * dx + gy[8] * dy;
      let i = y * w + x0;
      for (let x = x0; x <= x1; x++, i++) {
        if (z >= zb[i]) {
          const t = tex[((v | 0) & mask) * TEX + ((u | 0) & mask)];
          const k = f < 0 ? 0 : f > 1 ? 1 : f;
          const j = i * 3;
          const m = 1 - k;
          const lamp = t > 2; // тексель горящего окна светит сам
          const R = (lamp ? 250 : r * t > 0 ? r * t : 0) * m + fog[0] * k;
          const G = (lamp ? 172 : g * t > 0 ? g * t : 0) * m + fog[1] * k;
          const B = (lamp ? 74 : bl * t > 0 ? bl * t : 0) * m + fog[2] * k;
          if (alpha === 1) {
            zb[i] = z;
            fb[j] = R;
            fb[j + 1] = G;
            fb[j + 2] = B;
          } else {
            fb[j] += (R - fb[j]) * alpha;
            fb[j + 1] += (G - fb[j + 1]) * alpha;
            fb[j + 2] += (B - fb[j + 2]) * alpha;
          }
        }
        z += gx[2];
        u += gx[3];
        v += gx[4];
        r += gx[5];
        g += gx[6];
        bl += gx[7];
        f += gx[8];
      }
    }
  }

  // ── небо и эффекты поверх кадра ─────────────────────────────────────────

  /** fn(x, y) → [r, g, b] для каждого пикселя фона. Вызывается до геометрии. */
  sky(fn) {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const c = fn(x, y);
        const j = (y * this.w + x) * 3;
        this.fb[j] = c[0];
        this.fb[j + 1] = c[1];
        this.fb[j + 2] = c[2];
      }
    }
  }

  add(x, y, color, k) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const j = (y * this.w + x) * 3;
    this.fb[j] += color[0] * k;
    this.fb[j + 1] += color[1] * k;
    this.fb[j + 2] += color[2] * k;
  }

  mix(x, y, color, k) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const j = (y * this.w + x) * 3;
    this.fb[j] = lerp(this.fb[j], color[0], k);
    this.fb[j + 1] = lerp(this.fb[j + 1], color[1], k);
    this.fb[j + 2] = lerp(this.fb[j + 2], color[2], k);
  }

  glow(x, y, radius, color, strength, squash) {
    const s = squash || 1;
    for (let j = Math.floor(-radius * s); j <= radius * s; j++) {
      for (let i = -Math.floor(radius); i <= radius; i++) {
        const d = Math.hypot(i, j / s) / radius;
        if (d < 1) this.add(x + i, y + j, color, (1 - d) * (1 - d) * strength);
      }
    }
  }

  /** Слой тумана между строками y0…y1; depth — закрывать только то, что дальше. */
  mist(y0, y1, color, strength, seed, depth) {
    const mid = (y0 + y1) / 2;
    const half = (y1 - y0) / 2;
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.h, y1); y++) {
      const band = 1 - Math.abs(y - mid) / half;
      for (let x = 0; x < this.w; x++) {
        if (depth && this.zb[y * this.w + x] > 1 / depth) continue;
        const n = fbm(x / 46, y / 13, seed, 3);
        this.mix(x, y, color, clamp(band * 1.5, 0, 1) * smoothstep(0.32, 0.72, n) * strength);
      }
    }
  }

  vignette(strength) {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const dx = (x / this.w - 0.5) * 2;
        const dy = (y / this.h - 0.5) * 2;
        const k = 1 - clamp((dx * dx * 0.7 + dy * dy * 0.8 - 0.35) * strength, 0, 0.92);
        const j = (y * this.w + x) * 3;
        this.fb[j] *= k;
        this.fb[j + 1] *= k;
        this.fb[j + 2] *= k;
      }
    }
  }

  /** Пламя: язык из зерна, тёплый в центре, и искры над ним. */
  flame(x, y, w, h, seed) {
    const rand = rng(seed);
    for (let j = 0; j < h; j++) {
      const t = j / h;
      const half = (w / 2) * Math.pow(1 - t, 0.7) * (0.75 + 0.35 * Math.sin(t * 7 + seed));
      const drift = Math.sin(t * 5 + seed * 1.7) * w * 0.16 * t;
      for (let i = -Math.ceil(half); i <= half; i++) {
        const e = 1 - Math.abs(i) / (half + 0.6);
        const heat = clamp(e * 1.5 - t * 0.75 + (rand() - 0.5) * 0.25, 0, 1);
        if (heat <= 0.05) continue;
        const c = heat > 0.72 ? [255, 238, 176] : heat > 0.45 ? [246, 168, 62] : heat > 0.2 ? [206, 92, 26] : [118, 34, 16];
        this.mix(x + drift + i, y - j, c, 0.92);
      }
    }
  }

  sparks(x, y, w, h, count, seed, color) {
    const rand = rng(seed);
    for (let i = 0; i < count; i++) {
      const t = rand();
      this.mix(x + (rand() - 0.5) * w * (0.4 + t), y - t * h, color || [240, 150, 60], 0.9 - t * 0.6);
    }
  }

  toSurface() {
    const s = new Surface(this.w, this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const j = (y * this.w + x) * 3;
        s.px[y * this.w + x] = dithered(this.fb[j], this.fb[j + 1], this.fb[j + 2], x, y);
      }
    }
    return s;
  }
}
