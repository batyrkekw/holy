// ═══════════════════════════════════════════════════════════════════════════
//  07 · SCENES — сцены коллекций (256×144)
//
//  Всё строится из треугольников на устройстве: никаких загрузок картинок.
//  Каждая сцена рисуется один раз и сохраняется в кэш.
// ═══════════════════════════════════════════════════════════════════════════

const SCENE_W = 256;
const SCENE_H = 144;

// ── фигуры ───────────────────────────────────────────────────────────────

const Props = {
  knight(s, at, ry, o) {
    const p = o || {};
    const steel = p.steel || [104, 106, 112];
    const dark = p.dark || [58, 56, 58];
    const cloak = p.cloak || [92, 30, 34];
    s.group({ at, ry, scale: p.scale || 1 }, () => {
      const m = { tex: 'metal', color: steel };
      if (p.sitting) {
        s.group({ at: [-0.17, 0.42, 0.1], rx: 1.35 }, () => s.prism(0, 0, 0, 0.5, 0.12, 0.1, 5, m));
        s.group({ at: [0.17, 0.42, 0.1], rx: 1.1 }, () => s.prism(0, 0, 0, 0.5, 0.12, 0.1, 5, m));
        s.box(-0.17, 0, 0.56, 0.17, 0.46, 0.2, m);
        s.box(0.17, 0, 0.5, 0.17, 0.62, 0.2, m);
      } else {
        const step = p.step || 0;
        s.group({ at: [-0.15, 0.86, 0], rx: step }, () => s.prism(0, 0, -0.86, 0, 0.09, 0.15, 5, m));
        s.group({ at: [0.15, 0.86, 0], rx: -step }, () => s.prism(0, 0, -0.86, 0, 0.09, 0.15, 5, m));
      }
      const hip = p.sitting ? 0.32 : 0.8;
      s.group({ at: [0, hip, 0], rx: p.lean || 0 }, () => {
        s.prism(0, 0, 0, 0.2, 0.25, 0.2, 6, { tex: 'cloth', color: dark, squash: 0.7 });
        s.prism(0, 0, 0.18, 0.62, 0.2, 0.31, 6, { ...m, squash: 0.68 });
        s.box(-0.35, 0.44, 0, 0.27, 0.2, 0.32, { ...m, taper: 0.62 });
        s.box(0.35, 0.44, 0, 0.27, 0.2, 0.32, { ...m, taper: 0.62 });
        const arm = p.arm === undefined ? -0.2 : p.arm;
        s.group({ at: [-0.38, 0.5, 0], rx: p.armL === undefined ? -0.15 : p.armL, rz: -0.1 }, () => s.prism(0, 0, -0.56, 0, 0.07, 0.09, 5, m));
        s.group({ at: [0.38, 0.5, 0], rx: arm, rz: 0.1 }, () => {
          s.prism(0, 0, -0.56, 0, 0.07, 0.09, 5, m);
          if (p.sword) {
            const blade = p.sword;
            s.group({ at: [0, -0.56, 0.05], rx: p.swordTilt === undefined ? 0.5 : p.swordTilt }, () => {
              s.box(0, -blade, 0, 0.09, blade, 0.03, { tex: 'metal', color: [150, 152, 156], taper: 1 });
              s.box(0, 0, 0, 0.32, 0.05, 0.06, { tex: 'metal', color: [120, 96, 56] });
              s.box(0, 0.05, 0, 0.05, 0.2, 0.05, { tex: 'wood', color: [80, 56, 40] });
            });
          }
          if (p.torch) {
            s.group({ at: [0, -0.52, 0.05], rx: 1.7 }, () => s.box(0, 0, 0, 0.06, 0.46, 0.06, { tex: 'wood', color: [96, 66, 42] }));
          }
        });
        if (p.shield) s.group({ at: [-0.5, 0.1, 0.12], ry: -0.5 }, () => s.box(0, -0.3, 0, 0.5, 0.75, 0.06, { tex: 'metal', color: [92, 72, 50], taper: 1 }));
        s.prism(0, 0, 0.62, 0.7, 0.11, 0.1, 5, { tex: 'cloth', color: dark });
        s.group({ at: [0, 0.68, 0.02], rx: p.nod || 0 }, () => {
          s.prism(0, 0, 0, 0.2, 0.135, 0.15, 6, { ...m, turn: 0.5 });
          s.prism(0, 0, 0.2, 0.36, 0.15, 0.03, 6, { ...m, turn: 0.5 });
          s.box(0, 0.12, 0.125, 0.2, 0.035, 0.03, { color: [6, 5, 5] });
          s.box(0, 0.02, 0.13, 0.03, 0.12, 0.03, { color: [10, 9, 9] });
          if (p.plume) s.group({ at: [0, 0.32, -0.04], rx: -0.7 }, () => s.box(0, 0, 0, 0.05, 0.34, 0.1, { tex: 'cloth', color: cloak, taper: 0.4 }));
        });
        if (p.cloak !== false) {
          const len = p.sitting ? 0.36 : 0.74;
          const c = { tex: 'cloth', color: cloak, both: true, n: [2, 3] };
          s.quad([-0.44, -len, -0.34], [0, -len, -0.48], [0, 0.62, -0.18], [-0.34, 0.6, -0.12], c);
          s.quad([0, -len, -0.48], [0.44, -len, -0.34], [0.34, 0.6, -0.12], [0, 0.62, -0.18], c);
        }
      });
    });
  },

  /** Фигура в плаще с капюшоном: бард, странник, скорбящий. */
  hooded(s, at, ry, o) {
    const p = o || {};
    const robe = { tex: 'cloth', color: p.color || [84, 78, 74], n: [1, 3] };
    s.group({ at, ry, scale: p.scale || 1 }, () => {
      if (p.sitting) {
        s.prism(0, 0.12, 0, 0.55, 0.5, 0.34, 7, { ...robe, squash: 1.1 });
        s.prism(0, 0, 0.5, 1.02, 0.34, 0.22, 7, robe);
      } else {
        s.prism(0, 0, 0, 0.9, 0.4, 0.25, 7, robe);
        s.prism(0, 0, 0.9, 1.4, 0.26, 0.21, 7, robe);
      }
      const top = p.sitting ? 1.0 : 1.38;
      s.group({ at: [0, top, 0.02], rx: p.nod || 0.18 }, () => {
        s.prism(0, 0, 0, 0.22, 0.2, 0.17, 7, { ...robe, turn: 0.5 });
        s.prism(0, -0.02, 0.22, 0.42, 0.17, 0.02, 7, { ...robe, turn: 0.5 });
        s.box(0, 0.05, 0.15, 0.17, 0.2, 0.05, { color: [5, 4, 5] });
      });
      if (p.lute) {
        s.group({ at: [0.06, p.sitting ? 0.68 : 0.98, 0.32], rz: 1.05, ry: 0.1 }, () => {
          s.prism(0, 0, -0.26, 0.02, 0.05, 0.21, 7, { tex: 'wood', color: [168, 108, 60], squash: 0.45 });
          s.prism(0, 0, 0.02, 0.22, 0.21, 0.06, 7, { tex: 'wood', color: [168, 108, 60], squash: 0.45 });
          s.box(0, 0.18, 0, 0.055, 0.52, 0.05, { tex: 'wood', color: [96, 62, 40] });
          s.box(0, 0.68, -0.04, 0.09, 0.14, 0.05, { tex: 'wood', color: [70, 46, 32] });
          s.prism(0, 0.1, -0.05, 0.03, 0.05, 0.05, 6, { color: [22, 12, 8], squash: 0.3 });
        });
        s.group({ at: [-0.26, p.sitting ? 0.92 : 1.22, 0.02], rx: -0.9, rz: -0.3 }, () => s.prism(0, 0, -0.5, 0, 0.09, 0.1, 5, robe));
        s.group({ at: [0.26, p.sitting ? 0.92 : 1.22, 0.02], rx: -0.85, rz: 0.35 }, () => s.prism(0, 0, -0.5, 0, 0.09, 0.1, 5, robe));
      }
      if (p.staff) s.box(0.42, 0, 0.1, 0.05, 1.9, 0.05, { tex: 'wood', color: [110, 82, 54] });
      if (p.pack) s.box(0, 0.75, -0.3, 0.4, 0.5, 0.24, { tex: 'cloth', color: [94, 70, 46], taper: 0.8 });
    });
  },

  deadTree(s, x, z, h, seed, color) {
    const rand = rng(seed);
    const bark = { tex: 'bark', color: color || [70, 64, 60] };
    const branch = (at, rx, rz, len, r, depth) => {
      s.group({ at, rx, rz, ry: depth ? 0 : rand() * 6 }, () => {
        s.prism(0, 0, 0, len, r, r * 0.55, depth > 1 ? 3 : 5, bark);
        if (depth >= 3) return;
        const n = depth === 0 ? 4 : 2;
        for (let i = 0; i < n; i++) {
          const t = depth === 0 ? 0.5 + 0.5 * (i / (n - 1)) : 0.55 + rand() * 0.45;
          branch([0, len * t, 0], (rand() - 0.5) * 1.5, (i % 2 ? 1 : -1) * (0.45 + rand() * 0.6), len * (0.42 + rand() * 0.2), r * 0.5, depth + 1);
        }
      });
    };
    branch([x, 0, z], (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.16, h, h * 0.055, 0);
  },

  trunk(s, x, z, h, r, seed, color) {
    const rand = rng(seed);
    const bark = { tex: 'bark', color: color || [62, 56, 52], uv: [1, 3], n: [1, 5] };
    s.group({ at: [x, -0.1, z], rz: (rand() - 0.5) * 0.12, ry: rand() * 3 }, () => {
      s.prism(0, 0, 0, 0.5, r * 1.7, r, 6, bark);
      s.prism(0, 0, 0.5, h, r, r * 0.6, 6, bark);
      for (let i = 0; i < 5; i++) {
        const y = h * (0.35 + rand() * 0.55);
        s.group({ at: [0, y, 0], ry: rand() * 6, rx: 0.9 + rand() * 0.5 }, () => s.prism(0, 0, 0, 0.7 + rand() * 1.3, r * 0.3, r * 0.06, 3, bark));
      }
    });
  },

  tower(s, x, y, z, r, h, o) {
    const p = o || {};
    const wall = { tex: p.lit ? 'window' : 'brick', color: p.color || [86, 88, 92], uv: [1, p.vr || 3], n: [1, 3] };
    s.prism(x, z, y, y + h, r * 1.06, r, 8, { ...wall });
    s.prism(x, z, y + h, y + h + r * 0.35, r * 1.02, r * 1.3, 8, { ...wall, tex: 'brick', uv: [1, 1] });
    if (p.broken) {
      const rand = rng(p.broken);
      for (let i = 0; i < 6; i++) {
        const a = (i / 8) * Math.PI * 2;
        s.box(x + Math.sin(a) * r, y + h + r * 0.35, z + Math.cos(a) * r, r * 0.7, r * (0.3 + rand() * 1.3), r * 0.5, { ...wall, tex: 'brick', uv: [1, 1], taper: 0.7 });
      }
    } else {
      s.prism(x, z, y + h + r * 0.35, y + h + r * (p.spire || 3.4), r * 1.36, 0, 8, { tex: 'roof', color: p.roof || [58, 62, 72], uv: [1, 3], n: [1, 2] });
    }
  },

  pillar(s, x, z, h, r, color) {
    const o = { tex: 'rock', color: color || [96, 92, 88] };
    s.box(x, 0, z, r * 3, 0.3, r * 3, { ...o, tex: 'slab' });
    s.prism(x, z, 0.3, h - 0.4, r, r * 0.94, 8, { ...o, uv: [1, 4], n: [1, 7] });
    s.prism(x, z, h - 0.4, h, r, r * 1.6, 8, o);
  },

  candle(s, x, z, h, lights) {
    s.prism(x, z, 0, h, 0.055, 0.045, 5, { color: [196, 180, 140] });
    lights.push([x, h, z]);
  },

  grave(s, x, z, h, lean, color, cross) {
    const o = { tex: 'rock', color: color || [92, 100, 106] };
    s.group({ at: [x, -0.05, z], rz: lean, ry: lean * 2 }, () => {
      if (cross) {
        s.box(0, 0, 0, 0.16, h, 0.13, o);
        s.box(0, h * 0.62, 0, h * 0.55, 0.15, 0.13, o);
      } else {
        s.box(0, 0, 0, h * 0.62, h * 0.72, 0.16, o);
        s.box(0, h * 0.72, 0, h * 0.62, h * 0.2, 0.16, { ...o, taper: 0.5 });
      }
    });
  },
};

const ground = (s, size, n, tex, color, o) =>
  s.quad([-size, 0, size], [size, 0, size], [size, 0, -size], [-size, 0, -size], { tex, color, n: [n, n], uv: [size, size], ...(o || {}) });

/** Мягкий диск луны с тёмными морями. */
function moonColor(x, y, mx, my, r, base) {
  const d = Math.hypot(x - mx, y - my);
  if (d > r) return null;
  const sea = fbm(x / 7 + 3, y / 7, 41, 3);
  const k = 0.62 + sea * 0.5 - Math.pow(d / r, 4) * 0.2;
  return base.map((c) => c * k);
}

// ── сцены ────────────────────────────────────────────────────────────────

const SCENES = {
  melody: {
    label: 'Собор за туманом', focus: [0.5, 0.56], band: 0.56,
    draw() {
      const s = new Scene3D(SCENE_W, SCENE_H, {
        eye: [0, 1.5, 9.4], target: [0, 2.55, 0], fov: 50,
        ambient: [0.13, 0.13, 0.16],
        fog: { color: [30, 31, 36], near: 8, far: 30, max: 0.85 },
      });
      s.sky(() => [22, 23, 28]);
      s.point([0, 4.4, -6], [1.7, 1.6, 1.35], 17);
      s.point([-1.5, 0.7, 2.5], [1.5, 0.78, 0.32], 5);
      s.point([1.6, 0.7, 2.4], [1.5, 0.78, 0.32], 5);
      const stone = [112, 108, 104];
      s.quad([-8, 0, 10], [8, 0, 10], [8, 0, -12], [-8, 0, -12], { tex: 'slab', color: [104, 100, 96], n: [14, 18], uv: [8, 11] });
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const z = 6 - i * 3;
          Props.pillar(s, side * 3.3, z, 5.2, 0.36, stone);
          s.group({ at: [side * 3.3, 5, z - 1.5], ry: Math.PI / 2 }, () => s.arch(0, 0, 0, 2.4, 2, 0.4, 0.5, { tex: 'rock', color: stone, steps: 3 }));
        }
        s.quad([side * 5.6, 0, side < 0 ? 8 : -12], [side * 5.6, 0, side < 0 ? -12 : 8], [side * 5.6, 8, side < 0 ? -12 : 8], [side * 5.6, 8, side < 0 ? 8 : -12], { tex: 'brick', color: [82, 80, 82], n: [10, 4], uv: [12, 5], both: true });
      }
      for (let i = 0; i < 5; i++) s.arch(0, 3.4, 6 - i * 3, 6.4, 4.2, 0.35, 0.4, { tex: 'rock', color: stone, steps: 5 });
      // Торцевая стена и огромное окно, за которым стоит туман.
      s.quad([-8, 0, -11], [8, 0, -11], [8, 9, -11], [-8, 9, -11], { tex: 'brick', color: [78, 76, 78], n: [8, 6], uv: [9, 6] });
      s.arch(0, 0.9, -10.6, 3.9, 6.6, 0.45, 0.6, { tex: 'rock', color: [130, 126, 116], steps: 6 });
      const win = [0, 0.9, -10.8];
      const a = s.project([win[0] - 1.95, win[1], win[2]]);
      const b = s.project([win[0] + 1.95, win[1] + 6.6, win[2]]);
      const cx = (a[0] + b[0]) / 2;
      const W = b[0] - a[0];
      const H = a[1] - b[1];
      for (let y = Math.floor(b[1]); y <= a[1]; y++) {
        const v = (a[1] - y) / H;
        for (let x = Math.floor(a[0]); x <= b[0]; x++) {
          const u = Math.abs(x - cx) / (W / 2);
          const limit = v <= 0.55 ? 1 : 2 * Math.cos(Math.asin(clamp(((v - 0.55) / 0.45) * 0.866, 0, 1))) - 1;
          if (u > limit) continue;
          const i = y * SCENE_W + x;
          if (y < 0 || y >= SCENE_H || s.zb[i] > 1 / (a[2] - 0.9)) continue;
          const dx = x - cx;
          const ry = y - (b[1] + H * 0.36);
          const rd = Math.hypot(dx, ry);
          const R = W * 0.36;
          const rose = rd < R && (Math.abs(rd - R * 0.52) < 0.6 || Math.abs(rd - R + 0.4) < 0.7 || (rd > R * 0.2 && Math.abs(Math.sin(Math.atan2(ry, dx) * 4)) < 1.1 / Math.max(rd, 1)));
          const lead = rose || (rd > R && (Math.abs(dx) < 0.6 || Math.abs(Math.abs(dx) - W * 0.24) < 0.6 || (v < 0.5 && (y - Math.floor(b[1])) % 9 === 0)));
          const n = fbm(x / 9, y / 16, 5, 3);
          const k = lead ? 0.3 : 0.74 + n * 0.5;
          s.fb[i * 3] = 196 * k;
          s.fb[i * 3 + 1] = 184 * k;
          s.fb[i * 3 + 2] = 150 * k;
        }
      }
      // Ступени и бард.
      s.box(0, 0, 0.6, 3.6, 0.2, 2.6, { tex: 'slab', color: stone, n: [4, 2] });
      s.box(0, 0.2, 0.4, 2.6, 0.2, 1.8, { tex: 'slab', color: stone, n: [4, 2] });
      s.box(0, 0.4, 0.2, 0.9, 0.42, 0.6, { tex: 'rock', color: [120, 114, 106] });
      Props.hooded(s, [0, 0.42, 0.45], 0.25, { sitting: true, lute: true, color: [128, 50, 50], scale: 1.22 });
      const wicks = [];
      for (const [x, z, h] of [[-1.5, 2.2, 0.36], [-1.75, 1.8, 0.55], [-1.25, 2.6, 0.22], [1.55, 2.2, 0.4], [1.85, 1.7, 0.6], [1.25, 2.7, 0.24], [-2.2, 0.8, 0.5], [2.3, 0.9, 0.44]]) Props.candle(s, x, z, h, wicks);
      s.mist(66, 128, [120, 116, 108], 0.42, 3, 9);
      s.glow(cx, b[1] + H * 0.4, 74, [120, 108, 78], 0.62);
      for (let y = Math.floor(b[1] + 10); y < 128; y++) {
        const t = (y - b[1]) / 118;
        const half = W * 0.42 + t * 34;
        for (let x = Math.floor(cx - half); x < cx + half; x++) s.add(x, y, [92, 82, 58], 0.2 * (1 - t) * (1 - Math.abs(x - cx) / half));
      }
      wicks.forEach((p, i) => {
        const q = s.project([p[0], p[1] + 0.03, p[2]]);
        s.glow(q[0], q[1] - 2, 11, [255, 150, 60], 0.4);
        s.flame(Math.round(q[0]), Math.round(q[1]), 3, 5, i + 2);
      });
      s.sparks(128, 118, 170, 90, 34, 8, [190, 176, 140]);
      s.vignette(0.95);
      return s.toSurface();
    },
  },

  bonfire: {
    label: 'Костёр в лесу', focus: [0.47, 0.62], band: 0.66,
    draw() {
      const s = new Scene3D(SCENE_W, SCENE_H, {
        eye: [0.2, 1.35, 6.6], target: [0.1, 1.35, 0], fov: 46,
        ambient: [0.16, 0.19, 0.23],
        fog: { color: [20, 28, 33], near: 5, far: 21, max: 0.95 },
      });
      s.sky((x, y) => {
        const m = moonColor(x, y, 196, 24, 12, [150, 156, 150]);
        if (m) return m;
        const g = Math.max(0, 1 - Math.hypot(x - 196, y - 24) / 78);
        const n = fbm(x / 40, y / 16, 2, 3);
        return [14 + g * 34 + n * 12, 21 + g * 40 + n * 13, 27 + g * 40 + n * 14];
      });
      s.point([0, 0.95, 0.35], [2.7, 1.32, 0.52], 8.5);
      s.sun([-0.5, -0.7, 0.3], [0.1, 0.14, 0.18]);
      ground(s, 18, 26, 'earth', [92, 84, 70], { bump: 0.4 });
      const rand = rng(12);
      for (let i = 0; i < 30; i++) {
        const z = -2.6 - (i / 30) * 13;
        const x = (rand() - 0.5) * 24;
        if (Math.abs(x) < 1.1 && z > -6) continue;
        Props.trunk(s, x, z, 9 + rand() * 4, 0.16 + rand() * 0.16, i + 3);
      }
      Props.trunk(s, -4.1, 1.9, 9, 0.34, 91);
      Props.trunk(s, 4.6, 2.1, 9, 0.3, 95);
      // Руины.
      const ruin = { tex: 'brick', color: [112, 108, 102] };
      s.arch(2.9, 0, -2.3, 1.5, 2.9, 0.42, 0.6, { tex: 'brick', color: [118, 112, 104], steps: 3 });
      s.box(4.7, 0, -2.3, 1.5, 2.2, 0.6, { ...ruin, uv: [1, 2], n: [2, 3], taper: 0.85 });
      s.box(5.0, 2.1, -2.3, 0.7, 0.8, 0.55, { ...ruin, taper: 0.7 });
      s.box(1.5, 0, -2.2, 0.55, 0.8, 0.6, { ...ruin, taper: 0.7 });
      s.group({ at: [2.3, 0, -0.9], ry: 0.5 }, () => s.box(0, 0, 0, 0.7, 0.3, 0.45, ruin));
      s.box(-3.1, 0, -2.6, 1.6, 1.0, 0.5, { ...ruin, taper: 0.7 });
      // Костёр.
      s.prism(0, 0, 0, 0.2, 0.62, 0.3, 8, { tex: 'earth', color: [120, 108, 96] });
      for (let i = 0; i < 6; i++) s.group({ at: [Math.sin(i) * 0.34, 0.14, Math.cos(i * 1.3) * 0.3], ry: i * 1.1, rx: 1.35 }, () => s.box(0, -0.3, 0, 0.09, 0.62, 0.09, { tex: 'bark', color: [96, 74, 58] }));
      // Рыцарь у огня.
      s.box(-1.62, 0, 0.1, 0.85, 0.34, 0.6, { tex: 'rock', color: [104, 100, 94], taper: 0.85 });
      Props.knight(s, [-1.58, 0.02, 0.18], 1.15, { sitting: true, lean: 0.32, nod: 0.3, armL: -0.9, arm: -0.75, cloak: [120, 34, 36], steel: [124, 122, 122], scale: 1.12 });
      s.group({ at: [-2.42, 0, 0.75], rz: 0.24, rx: -0.12 }, () => {
        s.box(0, 0.02, 0, 0.1, 1.25, 0.04, { tex: 'metal', color: [140, 142, 146] });
        s.box(0, 1.24, 0, 0.36, 0.06, 0.07, { tex: 'metal', color: [120, 92, 54] });
        s.box(0, 1.3, 0, 0.06, 0.24, 0.06, { tex: 'wood', color: [80, 54, 38] });
      });
      s.mist(58, 108, [58, 74, 80], 0.5, 9, 7);
      const f = s.project([0, 0.16, 0.1]);
      s.glow(f[0], f[1] - 14, 62, [220, 100, 36], 0.42);
      s.flame(f[0] - 4, f[1], 11, 21, 4);
      s.flame(f[0] + 5, f[1], 11, 25, 9);
      s.flame(f[0], f[1] + 2, 15, 30, 2);
      s.sparks(f[0], f[1] - 16, 34, 74, 30, 5);
      s.vignette(0.9);
      return s.toSurface();
    },
  },

  dungeon: {
    label: 'Подземелье', focus: [0.5, 0.55], band: 0.6,
    draw() {
      const s = new Scene3D(SCENE_W, SCENE_H, {
        eye: [0.35, 1.65, 9], target: [-0.1, 1.72, 0], fov: 58,
        ambient: [0.07, 0.075, 0.09],
        fog: { color: [5, 6, 8], near: 6, far: 27 },
      });
      s.sky(() => [4, 5, 7]);
      const torches = [[-1.82, 2.35, 5.2], [1.82, 2.35, 1.4], [-1.82, 2.35, -2.6], [1.82, 2.35, -7], [-1.82, 2.35, -11.5]];
      for (const t of torches) s.point([t[0] * 0.8, t[1] + 0.15, t[2]], [2.3, 1.15, 0.44], 5.6);
      s.point([0, 1.5, -15], [0.3, 0.55, 0.6], 7);
      s.point([-0.9, 2.3, 5.4], [1.3, 0.8, 0.45], 3.4);
      const L = -17;
      const wall = { tex: 'brick', color: [128, 118, 106], n: [32, 5], uv: [17, 2.5] };
      s.quad([-2, 0, 10], [-2, 0, L], [-2, 3.1, L], [-2, 3.1, 10], wall);
      s.quad([2, 0, L], [2, 0, 10], [2, 3.1, 10], [2, 3.1, L], wall);
      s.quad([-2, 0, 10], [2, 0, 10], [2, 0, L], [-2, 0, L], { tex: 'slab', color: [122, 112, 100], n: [6, 32], uv: [2, 14] });
      const seg = 5;
      for (let i = 0; i < seg; i++) {
        const a0 = Math.PI * (1 - i / seg);
        const a1 = Math.PI * (1 - (i + 1) / seg);
        const p = (a) => [Math.cos(a) * 2, 3.1 + Math.sin(a) * 0.95];
        const [x0, y0] = p(a0);
        const [x1, y1] = p(a1);
        s.quad([x0, y0, 10], [x0, y0, L], [x1, y1, L], [x1, y1, 10], { tex: 'brick', color: [106, 98, 88], n: [24, 1], uv: [17, 0.75], both: true });
      }
      for (let i = 0; i < 6; i++) {
        const z = 7 - i * 4;
        for (const x of [-1.86, 1.86]) s.box(x, 0, z, 0.36, 3.1, 0.5, { tex: 'rock', color: [132, 122, 110], n: [1, 5], uv: [0.5, 3] });
        s.arch(0, 2.2, z, 3.4, 1.72, 0.32, 0.5, { tex: 'rock', color: [132, 122, 110], steps: 5 });
      }
      for (const t of torches) {
        s.box(t[0], t[1] - 0.45, t[2], 0.1, 0.42, 0.1, { tex: 'wood', color: [110, 74, 46] });
        s.box(t[0], t[1] - 0.08, t[2], 0.2, 0.1, 0.2, { tex: 'metal', color: [80, 74, 70], taper: 1.3 });
      }
      // Решётка в глубине.
      for (let i = -4; i <= 4; i++) s.box(i * 0.42, 0, -14.5, 0.07, 3.8, 0.07, { tex: 'metal', color: [120, 116, 112] });
      for (const y of [0.8, 1.9, 3]) s.box(0, y, -14.5, 4, 0.09, 0.08, { tex: 'metal', color: [120, 116, 112] });
      // Кости, цепи, рыцарь.
      for (const [x, z, a] of [[1.2, 6.1, 0.6], [1.35, 5.7, 2.1], [1.0, 5.8, 1.2]]) s.group({ at: [x, 0.05, z], ry: a, rz: 1.5 }, () => s.box(0, 0, 0, 0.05, 0.42, 0.05, { color: [170, 158, 130] }));
      s.prism(1.42, 6.05, 0, 0.17, 0.1, 0.09, 6, { color: [178, 166, 138] });
      for (let i = 0; i < 9; i++) s.box(-0.95, 3.75 - i * 0.16, 3.2, i % 2 ? 0.09 : 0.04, 0.13, i % 2 ? 0.04 : 0.09, { tex: 'metal', color: [120, 112, 104] });
      Props.knight(s, [0.1, 0, 3.9], Math.PI - 0.3, { sword: 1.05, swordTilt: 0.35, shield: true, cloak: [120, 34, 36], step: 0.28, arm: -0.1, steel: [168, 164, 160], plume: true });
      torches.forEach((t, i) => {
        const q = s.project([t[0] * 0.97, t[1], t[2]]);
        const k = 9 / q[2];
        s.glow(q[0], q[1] - 3 * k, Math.max(7, 22 * k), [255, 132, 48], 0.6);
        s.flame(q[0], q[1] + 1, Math.max(2, 5 * k), Math.max(3, 11 * k), i * 3 + 2);
      });
      s.mist(92, 144, [52, 50, 50], 0.4, 6, 5);
      s.vignette(1);
      return s.toSurface();
    },
  },

  boss: {
    label: 'Повелитель пепла', focus: [0.5, 0.42], band: 0.36,
    draw() {
      const s = new Scene3D(SCENE_W, SCENE_H, {
        eye: [0, 1.0, 10], target: [0, 3.5, 0], fov: 54,
        ambient: [0.13, 0.07, 0.075],
        fog: { color: [66, 14, 16], near: 9, far: 32, max: 0.9 },
      });
      const c0 = [128, 62];
      s.sky((x, y) => {
        const d = Math.hypot(x - c0[0], (y - c0[1]) * 1.05);
        const n = fbm(x / 30, y / 18, 3, 4);
        const ray = 0.5 + 0.5 * Math.sin(Math.atan2(y - c0[1], x - c0[0]) * 18 + n * 6);
        const k = Math.max(0, 1 - d / 150) * (0.72 + n * 0.5 + ray * 0.14);
        const ring = Math.exp(-Math.pow((d - 43) / 4.5, 2));
        return [26 + k * 128 + ring * 110, 6 + k * 22 + ring * 52, 9 + k * 20 + ring * 26];
      });
      s.point([0, 5, -8.5], [2.6, 0.55, 0.4], 16);
      s.point([0, 1.2, 1.5], [0.8, 0.34, 0.24], 7);
      ground(s, 20, 24, 'slab', [104, 80, 78], {});
      for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
        const z = 5 - i * 4;
        Props.pillar(s, side * (5 + (i === 0 ? 0.3 : 0)), z, i === 2 && side > 0 ? 4.2 : 9, 0.5, [106, 84, 82]);
      }
      // Владыка: крупная рогатая фигура.
      const body = { tex: 'metal', color: [46, 36, 38], n: [2, 3] };
      s.group({ at: [0, 0, -4.4] }, () => {
        s.prism(0, 0, 0, 3.4, 1.9, 0.9, 8, { tex: 'cloth', color: [38, 20, 22], squash: 0.7, n: [1, 4] });
        s.prism(0, 0, 3.1, 5.1, 0.85, 1.45, 8, { ...body, squash: 0.62 });
        for (const k of [-1, 1]) {
          s.group({ at: [k * 1.5, 4.7, 0], rz: k * -0.28 }, () => {
            s.prism(0, 0, -0.45, 0.5, 0.85, 0.35, 6, body);
            for (let i = 0; i < 3; i++) s.group({ at: [k * (0.1 + i * 0.24), 0.32 - i * 0.14, 0], rz: k * (-0.3 - i * 0.35) }, () => s.prism(0, 0, 0, 0.95 - i * 0.16, 0.13, 0, 4, body));
          });
          s.group({ at: [k * 1.85, 4.5, 0.1], rz: k * 0.2, rx: -0.12 }, () => {
            s.prism(0, 0, -1.5, 0, 0.28, 0.4, 6, body);
            s.group({ at: [0, -1.5, 0], rx: -0.5 }, () => s.prism(0, 0, -1.3, 0, 0.32, 0.27, 6, body));
          });
        }
        s.group({ at: [0, 5.05, 0.18], rx: 0.16 }, () => {
          s.prism(0, 0, 0, 0.7, 0.36, 0.46, 6, { ...body, turn: 0.5 });
          s.prism(0, 0, 0.7, 1.05, 0.46, 0.14, 6, { ...body, turn: 0.5 });
          for (const k of [-1, 1]) {
            s.group({ at: [k * 0.36, 0.66, -0.05], rz: k * -1.05 }, () => {
              s.prism(0, 0, 0, 0.62, 0.17, 0.13, 5, body);
              s.group({ at: [0, 0.6, 0], rz: k * 0.62 }, () => {
                s.prism(0, 0, 0, 0.6, 0.13, 0.09, 5, body);
                s.group({ at: [0, 0.58, 0], rz: k * 0.5 }, () => s.prism(0, 0, 0, 0.75, 0.09, 0, 5, body));
              });
            });
          }
        });
        s.group({ at: [2.35, 0, 1.0], rz: 0.05 }, () => {
          s.box(0, 0, 0, 0.55, 4.0, 0.12, { tex: 'metal', color: [120, 70, 64], n: [1, 5], uv: [1, 4] });
          s.box(0, 4.0, 0, 1.5, 0.2, 0.26, body);
          s.box(0, 4.2, 0, 0.16, 0.95, 0.16, body);
        });
      });
      s.point([-0.4, 2.4, 6.4], [2.9, 1.9, 1.6], 3.8);
      Props.knight(s, [-1.25, 0, 4.4], Math.PI - 0.45, { sword: 1.15, swordTilt: -0.2, arm: 0.55, shield: true, cloak: [150, 42, 42], steel: [168, 148, 142], plume: true, scale: 0.92 });
      for (const k of [-1, 1]) {
        const e = s.project([k * 0.17, 5.45, -3.72]);
        s.glow(e[0], e[1], 6, [255, 50, 24], 0.4);
        s.mix(e[0], e[1], [255, 220, 150], 1);
        s.mix(e[0] + k, e[1], [255, 128, 60], 0.95);
        s.mix(e[0] + k * 2, e[1] - 1, [210, 50, 30], 0.8);
      }
      s.mist(96, 140, [104, 30, 28], 0.55, 14, 9);
      s.sparks(128, 140, 250, 130, 64, 3, [240, 96, 44]);
      s.vignette(0.85);
      return s.toSurface();
    },
  },

  kingdom: {
    label: 'Забытое королевство', focus: [0.55, 0.45], band: 0.42,
    draw() {
      const s = new Scene3D(SCENE_W, SCENE_H, {
        eye: [0, 3.2, 14], target: [0.4, 5.6, -14], fov: 44,
        ambient: [0.3, 0.33, 0.37],
        fog: { color: [62, 82, 92], near: 14, far: 66, max: 0.94 },
      });
      s.sky((x, y) => {
        const m = moonColor(x, y, 170, 38, 27, [206, 202, 176]);
        if (m) return m;
        const g = Math.max(0, 1 - Math.hypot(x - 170, y - 38) / 130);
        const n = fbm(x / 52, y / 13, 8, 4);
        const t = y / SCENE_H;
        const cloud = smoothstep(0.46, 0.7, n) * 24;
        return [17 + t * 40 + g * 46 + cloud, 27 + t * 52 + g * 54 + cloud, 38 + t * 56 + g * 54 + cloud];
      });
      s.sun([0.55, -0.55, 0.45], [0.42, 0.43, 0.4]);
      s.sun([-0.9, -0.2, -0.4], [0.16, 0.18, 0.22]);
      const cliff = { tex: 'rock', color: [92, 94, 94], n: [2, 3], uv: [2, 3] };
      s.prism(1, -20, -14, 1.5, 15, 8.5, 9, cliff);
      s.prism(-11, -30, -14, -0.5, 12, 6, 7, cliff);
      s.prism(18, -34, -14, 1, 12, 5, 7, cliff);
      const w = [122, 122, 118];
      s.box(1, 1.4, -18, 12, 3.4, 3, { tex: 'brick', color: w, uv: [6, 2], n: [5, 2] });
      for (let i = 0; i < 10; i++) if (i % 4 !== 2) s.box(-4.4 + i * 1.2, 4.8, -16.7, 0.7, 0.7, 0.5, { tex: 'brick', color: w });
      s.box(2.2, 1.4, -22, 6.4, 7.4, 5, { tex: 'window', color: w, uv: [4, 3], n: [3, 3] });
      s.box(2.2, 8.8, -22, 6.8, 3.8, 5.4, { tex: 'roof', color: [86, 90, 102], uv: [5, 3], taper: 0.12, n: [2, 3] });
      s.box(1, 1.4, -16.2, 2.6, 4.2, 1, { tex: 'brick', color: [132, 130, 124], uv: [2, 3] });
      s.arch(1, 1.4, -15.6, 1.4, 2.8, 0.3, 0.3, { tex: 'rock', color: [160, 156, 146], steps: 3 });
      s.box(1, 1.4, -15.65, 1.4, 2.0, 0.05, { color: [8, 8, 10] });
      Props.tower(s, -5.3, 0.4, -17.5, 1.5, 8.2, { color: w, lit: true, roof: [84, 88, 100] });
      Props.tower(s, 7.3, 0.4, -17.5, 1.45, 6.0, { color: w, broken: 4 });
      Props.tower(s, -1.8, 2, -24, 1.35, 13.5, { color: w, lit: true, vr: 5, roof: [84, 88, 100], spire: 4.6 });
      Props.tower(s, 6.0, 2, -25, 1.1, 10, { color: w, roof: [84, 88, 100], vr: 4 });
      Props.tower(s, -11, -1, -31, 1.4, 7, { color: w, broken: 11 });
      Props.tower(s, 17.6, 0, -34, 1.3, 9, { color: w, roof: [84, 88, 100] });
      s.mist(80, 142, [98, 122, 132], 0.95, 4, 12);
      s.mist(66, 98, [88, 110, 120], 0.55, 19, 24);
      // Передний план: обрыв и страж.
      const near = { tex: 'rock', color: [52, 54, 54], nofog: true };
      s.group({ at: [-3.9, 0, 6.5] }, () => {
        s.prism(0, 0, -4, 1.55, 3.4, 1.9, 7, { ...near, uv: [2, 3] });
        s.prism(1.0, 0.2, 1.5, 2.4, 0.34, 0.32, 7, { ...near, color: [74, 74, 70] });
      });
      Props.knight(s, [-3.9, 1.55, 6.8], 2.5, { cloak: [96, 34, 36], sword: 1, swordTilt: 0.2, arm: -0.15, steel: [84, 88, 92], plume: true });
      s.group({ at: [5.4, 0, 7.4] }, () => s.prism(0, 0, -4, 1.3, 2.5, 1.0, 6, { ...near, uv: [2, 3] }));
      for (const [x, y] of [[92, 34], [98, 30], [105, 35], [84, 42]]) {
        for (const [dx, dy] of [[-2, -1], [-1, 0], [0, 1], [1, 0], [2, -1]]) s.mix(x + dx, y + dy, [20, 22, 26], 0.9);
      }
      s.vignette(0.8);
      return s.toSurface();
    },
  },

  melancholy: {
    label: 'Под дождём', focus: [0.52, 0.55], band: 0.6,
    draw() {
      const s = new Scene3D(SCENE_W, SCENE_H, {
        eye: [0, 1.5, 7.6], target: [0, 1.55, 0], fov: 46,
        ambient: [0.26, 0.31, 0.37],
        fog: { color: [50, 64, 74], near: 6, far: 27, max: 0.96 },
      });
      s.sky((x, y) => {
        const n = fbm(x / 60, y / 20, 6, 4);
        const g = Math.max(0, 1 - Math.hypot((x - 134) / 1.5, y - 62) / 74);
        return [24 + n * 26 + g * 48, 33 + n * 32 + g * 54, 42 + n * 34 + g * 56];
      });
      s.sun([0.2, -0.75, 0.6], [0.24, 0.3, 0.36]);
      s.sun([0, -0.3, 1], [0.12, 0.15, 0.18]);
      ground(s, 20, 26, 'earth', [88, 100, 102], { bump: 0.5 });
      const rand = rng(31);
      for (let i = 0; i < 26; i++) {
        const z = -1.5 - (i / 26) * 13;
        const x = (rand() - 0.5) * 20;
        if (Math.abs(x) < 1) continue;
        Props.grave(s, x, z, 0.75 + rand() * 0.6, (rand() - 0.5) * 0.36, [122, 136, 142], rand() > 0.55);
      }
      Props.grave(s, -2.5, 1.2, 1.15, -0.13, [132, 146, 152], false);
      Props.grave(s, 2.9, 2.0, 1.3, 0.1, [122, 136, 142], true);
      Props.deadTree(s, -3.6, -1.4, 3.1, 5, [60, 66, 70]);
      Props.deadTree(s, 5.4, -4.6, 3.4, 23, [60, 66, 70]);
      // Далёкая часовня.
      s.box(5.6, 0, -14, 3.4, 3, 3, { tex: 'brick', color: [84, 94, 100], uv: [2, 2] });
      s.box(5.6, 3, -14, 3.6, 2.4, 3.2, { tex: 'roof', color: [60, 68, 78], taper: 0.05 });
      Props.tower(s, 3.4, 0, -14, 0.8, 5, { color: [84, 94, 100], roof: [58, 66, 76] });
      s.box(0.75, 0, -0.35, 1.3, 0.14, 0.7, { tex: 'slab', color: [104, 114, 120] });
      Props.grave(s, 0.75, -0.5, 1.5, 0.03, [150, 164, 170], false);
      Props.hooded(s, [-0.35, 0.04, 1.2], Math.PI - 0.35, { color: [92, 74, 86], nod: 0.42, scale: 1.12 });
      s.group({ at: [1.45, 0.02, 0.35], rz: -0.55, rx: -0.45 }, () => {
        s.prism(0, 0, 0, 0.2, 0.1, 0.17, 7, { tex: 'wood', color: [196, 134, 84], squash: 0.45 });
        s.prism(0, 0, 0.2, 0.36, 0.17, 0.05, 7, { tex: 'wood', color: [196, 134, 84], squash: 0.45 });
        s.box(0, 0.32, 0, 0.05, 0.5, 0.04, { tex: 'wood', color: [92, 64, 46] });
      });
      s.mist(70, 124, [96, 114, 124], 0.6, 11, 9);
      for (let i = 0; i < 330; i++) {
        const x = rand() * 290 - 10;
        const y = rand() * 160 - 14;
        const near = rand();
        const len = 3 + near * 9;
        for (let k = 0; k < len; k++) s.add(x - k * 0.22, y + k, [124, 152, 166], 0.1 + near * 0.2);
      }
      for (let i = 0; i < 70; i++) {
        const x = rand() * 256;
        const y = 100 + rand() * 44;
        s.add(x - 1, y, [120, 146, 158], 0.3);
        s.add(x + 1, y, [120, 146, 158], 0.3);
        s.add(x, y - 1, [120, 146, 158], 0.4);
      }
      s.vignette(0.95);
      return s.toSurface();
    },
  },

  exploration: {
    label: 'Дорога странника', focus: [0.34, 0.52], band: 0.52,
    draw() {
      const s = new Scene3D(SCENE_W, SCENE_H, {
        eye: [0, 3.0, 10], target: [0.6, 3.1, -10], fov: 48,
        ambient: [0.36, 0.33, 0.3],
        fog: { color: [146, 122, 88], near: 10, far: 86, max: 0.95 },
      });
      const sun = [184, 58];
      s.sky((x, y) => {
        const d = Math.hypot(x - sun[0], y - sun[1]);
        const t = clamp(y / 84, 0, 1);
        const n = fbm(x / 58, y / 9, 12, 4);
        const g = Math.max(0, 1 - d / 120);
        const band = smoothstep(0.44, 0.64, n) * 0.3;
        const base = [lerp(52, 158, t), lerp(52, 128, t), lerp(56, 90, t)];
        const disc = d < 9 ? 1 : 0;
        return [base[0] * (1 - band) + g * g * 88 + disc * 60, base[1] * (1 - band) + g * g * 68 + disc * 60, base[2] * (1 - band) + g * g * 34 + disc * 50];
      });
      s.sun([-0.62, -0.42, 0.62], [0.98, 0.76, 0.46]);
      // Рельеф: цепи хребтов.
      const terrain = (z0, z1, amp, base, seed, color, nx, nz, half) => {
        const hgt = (x, z) => base + (fbm(x * 0.055 + 20, z * 0.055 + 40, seed, 4) - 0.38) * amp;
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
          const x0 = lerp(-half, half, i / nx);
          const x1 = lerp(-half, half, (i + 1) / nx);
          const za = lerp(z0, z1, j / nz);
          const zb = lerp(z0, z1, (j + 1) / nz);
          s.tri([x0, hgt(x0, za), za], [x1, hgt(x1, za), za], [x1, hgt(x1, zb), zb], { tex: 'rock', color, both: true });
          s.tri([x0, hgt(x0, za), za], [x1, hgt(x1, zb), zb], [x0, hgt(x0, zb), zb], { tex: 'rock', color, both: true });
        }
      };
      terrain(-46, -84, 42, -7, 5, [116, 104, 92], 20, 5, 72);
      terrain(-16, -46, 13, -6.5, 9, [98, 98, 72], 18, 8, 42);
      terrain(4, -16, 4.6, -3.4, 17, [92, 90, 58], 14, 7, 18);
      // Башня на дальнем холме.
      s.prism(7.5, -30, -9, -0.6, 6, 2.6, 7, { tex: 'rock', color: [104, 96, 76], n: [1, 2] });
      Props.tower(s, 7.5, -0.8, -30, 0.95, 6.8, { color: [116, 106, 92], roof: [92, 74, 66], vr: 3 });
      s.box(9.2, -0.8, -30, 2.2, 1.8, 1.4, { tex: 'brick', color: [116, 106, 92] });
      s.mist(72, 112, [172, 146, 104], 0.78, 7, 16);
      // Утёс со странником.
      const rock = { tex: 'rock', color: [128, 112, 86], uv: [2, 2], n: [1, 2] };
      s.prism(-3.3, 3.6, -6, 1.62, 3.4, 2.1, 7, rock);
      Props.hooded(s, [-2.15, 1.6, 3.8], 2.75, { color: [116, 58, 46], staff: true, pack: true, nod: 0.02, scale: 1.08 });
      s.group({ at: [-3.55, 1.55, 3.0], rz: 0.08 }, () => {
        s.box(0, 0, 0, 0.12, 1.6, 0.12, { tex: 'wood', color: [96, 74, 52] });
        s.box(0.22, 1.22, 0.06, 0.8, 0.2, 0.05, { tex: 'wood', color: [112, 86, 58] });
        s.box(-0.14, 0.92, 0.06, 0.7, 0.18, 0.05, { tex: 'wood', color: [112, 86, 58] });
      });
      Props.deadTree(s, 5.7, 2.6, 3.3, 14, [66, 56, 48]);
      for (const [x, y] of [[136, 30], [144, 26], [151, 31], [128, 37], [160, 24]]) for (const [dx, dy] of [[-2, -1], [-1, 0], [0, 0], [1, 0], [2, -1]]) s.mix(x + dx, y + dy, [44, 36, 34], 0.9);
      s.glow(sun[0], sun[1], 64, [170, 118, 56], 0.4);
      s.vignette(0.85);
      return s.toSurface();
    },
  },

  abyss: {
    label: 'Бездна', focus: [0.5, 0.5], band: 0.46,
    draw() {
      const s = new Scene3D(SCENE_W, SCENE_H, {
        eye: [0, 3.0, 9.5], target: [0, 2.05, 0], fov: 50,
        ambient: [0.07, 0.06, 0.1],
        fog: { color: [3, 2, 5], near: 7, far: 21 },
      });
      s.sky((x, y) => {
        const n = fbm(x / 34, y / 26, 9, 4);
        const d = Math.hypot(x - 128, (y - 56) * 1.2);
        const k = Math.max(0, 1 - d / 118) * smoothstep(0.26, 0.74, n);
        const star = hash2(x, y, 4) > 0.9975 ? 60 : 0;
        return [3 + k * 48 + star, 2 + k * 26 + star, 6 + k * 62 + star];
      });
      s.point([0, 1.6, -0.6], [1.15, 0.8, 1.7], 9.5);
      s.point([0, 4.6, -3.2], [0.7, 0.5, 1.05], 10);
      s.point([1.4, 2.6, 3.4], [1.0, 0.85, 1.3], 4.2);
      const stone = { tex: 'slab', color: [112, 104, 122] };
      s.prism(0, 0, -7, 0, 0.5, 3.5, 10, { ...stone, tex: 'rock', n: [1, 5], uv: [2, 4] });
      s.quad([-3.2, 0.01, 1.5], [3.2, 0.01, 1.5], [3.2, 0.01, -1.6], [-3.2, 0.01, -1.6], { ...stone, n: [8, 4], uv: [3, 1.5] });
      for (let i = 0; i < 7; i++) s.box(-0.1 + Math.sin(i * 0.5) * 0.3, -0.2 - i * 0.3, 3.6 + i * 0.62, 1.7, 0.18, 0.56, { ...stone, taper: 0.95 });
      // Врата, за которыми ничего нет.
      s.arch(0, 0, -1.9, 1.7, 4.1, 0.5, 0.6, { tex: 'rock', color: [124, 114, 136], steps: 4 });
      s.box(0, 0, -2.0, 1.7, 2.3, 0.05, { color: [0, 0, 0], nofog: true });
      s.tri([-0.85, 2.3, -1.97], [0.85, 2.3, -1.97], [0, 4.1, -1.97], { color: [0, 0, 0], nofog: true });
      const rand = rng(8);
      for (let i = 0; i < 16; i++) {
        const a = rand() * Math.PI * 2;
        const r = 3.6 + rand() * 4;
        s.group({ at: [Math.cos(a) * r, rand() * 6 - 1, Math.sin(a) * r * 0.55 - 1.6], rx: rand() * 3, rz: rand() * 3 }, () => s.box(0, 0, 0, 0.3 + rand() * 0.55, 0.3 + rand() * 0.6, 0.3, { tex: 'rock', color: [116, 106, 130] }));
      }
      for (const [x, z, h] of [[-2.5, -0.5, 2.6], [2.5, -0.5, 1.7], [-2.1, 1.3, 1.1], [2.1, 1.3, 2.1]]) s.box(x, 0, z, 0.42, h, 0.42, { tex: 'rock', color: [118, 110, 132], n: [1, 3], taper: 0.8, uv: [1, 3] });
      // Круг древних знаков на камне.
      const ring = (r, step, k) => {
        for (let a = 0; a < Math.PI * 2; a += step) {
          const q = s.project([Math.cos(a) * r, 0.03, 0.15 + Math.sin(a) * r * 0.86]);
          if (s.zb[Math.round(q[1]) * SCENE_W + Math.round(q[0])] <= 1 / q[2] + 0.004) s.mix(q[0], q[1], [186, 158, 214], k);
        }
      };
      ring(1.42, 0.012, 0.8);
      ring(1.0, 0.016, 0.7);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        for (let k = 0; k < 5; k++) {
          const r = 1.1 + (k % 3) * 0.09;
          const q = s.project([Math.cos(a + (rand() - 0.5) * 0.17) * r, 0.03, 0.15 + Math.sin(a) * r * 0.86]);
          s.mix(q[0], q[1], [214, 188, 232], 0.85);
        }
      }
      Props.hooded(s, [0, 0.02, 0.5], Math.PI, { color: [128, 58, 72], scale: 1.05, nod: 0 });
      const g = s.project([0, 0.1, 0.1]);
      s.glow(g[0], g[1], 64, [96, 60, 140], 0.34, 0.42);
      const eye = s.project([0, 3.0, -2.1]);
      s.glow(eye[0], eye[1], 15, [120, 80, 170], 0.45);
      for (let i = -5; i <= 5; i++) s.mix(eye[0] + i, eye[1] + (Math.abs(i) > 3 ? 0 : Math.abs(i) > 1 ? -1 : -2), [190, 166, 214], 0.9);
      for (let i = -4; i <= 4; i++) s.mix(eye[0] + i, eye[1] + (Math.abs(i) > 2 ? 1 : 2), [150, 120, 180], 0.9);
      s.mix(eye[0], eye[1], [240, 224, 240], 1);
      s.mix(eye[0], eye[1] - 1, [200, 170, 220], 1);
      s.sparks(128, 116, 130, 100, 44, 6, [142, 108, 186]);
      s.vignette(1.05);
      return s.toSurface();
    },
  },

  archive: {
    label: 'Архив мелодий', focus: [0.5, 0.55], band: 0.56,
    draw() {
      const s = new Scene3D(SCENE_W, SCENE_H, {
        eye: [0, 1.7, 8.4], target: [0, 2.0, 0], fov: 50,
        ambient: [0.12, 0.1, 0.09],
        fog: { color: [16, 12, 10], near: 8, far: 26 },
      });
      s.sky(() => [10, 8, 7]);
      s.point([0, 1.6, 2.2], [2.0, 1.12, 0.5], 7.5);
      s.point([0, 4.6, -6], [1.1, 0.98, 0.72], 10);
      s.quad([-7, 0, 10], [7, 0, 10], [7, 0, -10], [-7, 0, -10], { tex: 'slab', color: [104, 90, 76], n: [12, 14], uv: [7, 10] });
      const wood = { tex: 'wood', color: [116, 80, 54] };
      const tones = [[122, 40, 38], [92, 80, 54], [58, 70, 72], [110, 84, 48], [84, 48, 42], [70, 72, 50], [132, 112, 78]];
      const rand = rng(44);
      const shelf = (at, ry, broken) => s.group({ at, ry }, () => {
        s.box(-1.35, 0, 0, 0.14, 4.6, 0.6, { ...wood, n: [1, 4], uv: [1, 4] });
        s.box(1.35, 0, 0, 0.14, 4.6, 0.6, { ...wood, n: [1, 4], uv: [1, 4] });
        s.quad([-1.3, 0, -0.26], [1.3, 0, -0.26], [1.3, 4.6, -0.26], [-1.3, 4.6, -0.26], { ...wood, color: [52, 36, 26], n: [2, 4] });
        for (let j = 0; j < 6; j++) {
          s.box(0, j * 0.9, 0, 2.6, 0.09, 0.6, { ...wood, n: [3, 1] });
          if (j === 5) break;
          let x = -1.2;
          while (x < 1.15) {
            const w = 0.1 + rand() * 0.11;
            if (rand() > (broken ? 0.4 : 0.14)) s.box(x + w / 2, j * 0.9 + 0.09, 0.02, w, 0.46 + rand() * 0.27, 0.42, { tex: 'cloth', color: tones[Math.floor(rand() * tones.length)] });
            x += w + 0.012;
          }
        }
      });
      for (const z of [3.4, 0.2, -3, -6.2]) {
        shelf([-3.35, 0, z], Math.PI / 2, z === 0.2);
        shelf([3.35, 0, z], -Math.PI / 2, z === -3);
      }
      for (let i = 0; i < 4; i++) s.arch(0, 3.6, 4.9 - i * 3.2, 6.2, 3, 0.35, 0.4, { tex: 'rock', color: [116, 104, 90], steps: 5 });
      s.quad([-7, 0, -8.4], [7, 0, -8.4], [7, 8, -8.4], [-7, 8, -8.4], { tex: 'brick', color: [92, 82, 72], n: [6, 5], uv: [8, 5] });
      s.arch(0, 0.8, -8.1, 1.7, 4.6, 0.35, 0.4, { tex: 'rock', color: [130, 118, 98], steps: 4 });
      s.box(0, 0.8, -8.3, 1.7, 2.6, 0.02, { color: [206, 186, 138], glow: 0.95, nofog: true });
      s.tri([-0.85, 3.4, -8.28], [0.85, 3.4, -8.28], [0, 5.3, -8.28], { color: [206, 186, 138], glow: 0.95, nofog: true });
      for (const y of [1.6, 2.5, 3.4]) s.box(0, y, -8.2, 1.7, 0.06, 0.04, { color: [40, 32, 26], nofog: true });
      s.box(0, 0.8, -8.2, 0.06, 4.4, 0.04, { color: [40, 32, 26], nofog: true });
      // Пюпитр с открытой книгой нот.
      s.prism(0, 1.9, 0, 0.16, 0.5, 0.34, 6, { tex: 'rock', color: [124, 112, 96] });
      s.prism(0, 1.9, 0.16, 1.0, 0.13, 0.11, 6, { tex: 'rock', color: [124, 112, 96], n: [1, 3] });
      s.group({ at: [0, 1.0, 1.9], rx: 0.62 }, () => {
        s.box(0, 0, 0, 1.0, 0.07, 0.66, { tex: 'wood', color: [118, 78, 50] });
        s.box(-0.23, 0.07, 0, 0.44, 0.05, 0.56, { color: [206, 190, 148] });
        s.box(0.23, 0.07, 0, 0.44, 0.05, 0.56, { color: [196, 180, 138] });
        for (let i = 0; i < 4; i++) for (const k of [-0.23, 0.23]) s.box(k, 0.121, -0.19 + i * 0.13, 0.34, 0.004, 0.018, { color: [84, 60, 44] });
      });
      const wicks = [];
      for (const [x, z, h] of [[-0.95, 2.1, 0.7], [-1.2, 1.7, 0.95], [1.0, 2.1, 0.8], [1.3, 1.6, 0.6]]) Props.candle(s, x, z, h, wicks);
      const w = s.project([0, 3, -8.2]);
      s.glow(w[0], w[1], 58, [160, 128, 78], 0.45);
      wicks.forEach((p, i) => {
        const q = s.project([p[0], p[1] + 0.02, p[2]]);
        s.glow(q[0], q[1] - 2, 17, [255, 146, 58], 0.46);
        s.flame(Math.round(q[0]), Math.round(q[1]), 3, 6, i + 5);
      });
      s.sparks(128, 122, 180, 100, 40, 15, [200, 170, 118]);
      s.vignette(1);
      return s.toSurface();
    },
  },

  relic: {
    label: 'Алтарь реликвии', focus: [0.5, 0.52], band: 0.56,
    draw() {
      const s = new Scene3D(SCENE_W, SCENE_H, {
        eye: [0, 1.75, 5.6], target: [0, 1.5, 0], fov: 46,
        ambient: [0.11, 0.12, 0.13],
        fog: { color: [12, 14, 15], near: 6, far: 16 },
      });
      s.sky(() => [10, 11, 12]);
      s.point([-1.1, 1.75, 0.8], [1.6, 0.9, 0.4], 5);
      s.point([1.1, 1.75, 0.8], [1.6, 0.9, 0.4], 5);
      s.point([0, 4.2, 0.4], [0.7, 0.8, 0.8], 6);
      const st = [108, 108, 104];
      ground(s, 8, 14, 'slab', st, {});
      s.quad([-8, 0, -2.4], [8, 0, -2.4], [8, 7, -2.4], [-8, 7, -2.4], { tex: 'brick', color: [96, 96, 94], n: [12, 7], uv: [11, 5] });
      s.arch(0, 0.6, -2.1, 2.5, 3.5, 0.4, 0.6, { tex: 'rock', color: [128, 126, 118], steps: 5 });
      s.box(0, 0.6, -2.35, 2.5, 1.95, 0.02, { color: [26, 28, 30], n: [2, 2] });
      for (const x of [-2.6, 2.6]) Props.pillar(s, x, -1.5, 5.2, 0.32, st);
      s.box(0, 0, 0, 3.4, 0.24, 1.9, { tex: 'slab', color: st, n: [4, 2], uv: [2, 1] });
      s.box(0, 0.24, -0.1, 2.4, 0.86, 1.05, { tex: 'rock', color: [118, 116, 108], n: [4, 2], uv: [2, 1] });
      s.box(0, 1.1, -0.1, 2.75, 0.14, 1.25, { tex: 'slab', color: [128, 124, 116], n: [4, 1], uv: [2, 1] });
      s.quad([-0.45, 0.35, 0.55], [0.45, 0.35, 0.55], [0.45, 1.25, 0.54], [-0.45, 1.25, 0.54], { tex: 'cloth', color: [130, 36, 40], n: [2, 2] });
      // Лютня.
      s.group({ at: [0, 1.62, 0.06], rx: -0.16, rz: 0.12, scale: 1.75 }, () => {
        const lute = { tex: 'wood', color: [186, 122, 68] };
        s.prism(0, 0, -0.22, 0.02, 0.06, 0.2, 8, { ...lute, squash: 0.5 });
        s.prism(0, 0, 0.02, 0.24, 0.2, 0.05, 8, { ...lute, squash: 0.5 });
        s.prism(0, 0.1, -0.03, 0.035, 0.05, 0.05, 7, { color: [18, 10, 8], squash: 0.3 });
        s.box(0, 0.18, 0.02, 0.055, 0.46, 0.04, { tex: 'wood', color: [92, 58, 38] });
        s.group({ at: [0, 0.63, 0.02], rx: -0.9 }, () => s.box(0, 0, 0, 0.08, 0.16, 0.04, { tex: 'wood', color: [70, 44, 30] }));
        s.box(0, -0.16, 0.11, 0.012, 0.75, 0.004, { color: [214, 196, 150] });
      });
      const wicks = [];
      for (const [x, z, h] of [[-1.08, 0.1, 1.62], [-0.82, 0.32, 1.44], [1.1, 0.12, 1.56], [0.84, 0.32, 1.42]]) Props.candle(s, x, z, h, wicks);
      s.mist(100, 144, [74, 78, 78], 0.45, 12, 5);
      const c = s.project([0, 1.7, -2]);
      s.glow(c[0], c[1], 52, [104, 104, 84], 0.4);
      wicks.forEach((p, i) => {
        const q = s.project([p[0], p[1] + 0.02, p[2]]);
        s.glow(q[0], q[1] - 2, 18, [255, 146, 58], 0.44);
        s.flame(Math.round(q[0]), Math.round(q[1]), 4, 7, i + 11);
      });
      s.sparks(128, 110, 120, 90, 26, 21, [190, 180, 140]);
      s.vignette(1);
      return s.toSurface();
    },
  },
};

const SCENE_KEYS = Object.keys(SCENES);
