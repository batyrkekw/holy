const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const pin = (...kids) => ZStack({ align: "topLeading", ...FULL, frameAlign: "topLeading" }, kids);
const box = (x, y, w, h, ...kids) => ZStack({ align: "topLeading", width: w, height: h, frameAlign: "topLeading", offset: { x, y } }, kids);
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const draw = (d, w, h, paint) => Path({ d, width: w, height: h, ...paint });
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
// The main phases (Meeus, Astronomical Algorithms, chapter 49: right to about 3 minutes).
const moonPhase = k => {
  const T = k / 1236.85, E = 1 - 0.002516 * T, r = Math.PI / 180, q = Math.round((k % 1 + 1) % 1 * 4);
  const M = (2.5534 + 29.1053567 * k) * r, A = (201.5643 + 385.81693528 * k + 0.0107582 * T * T) * r, F = (160.7108 + 390.67050284 * k - 0.0016118 * T * T) * r, O = (124.7746 - 1.56375588 * k) * r, s = Math.sin, c = Math.cos;
  const fix = q % 2 === 0
    ? (q ? -0.40614 : -0.4072) * s(A) + (q ? 0.17302 : 0.17241) * E * s(M) + (q ? 0.01614 : 0.01608) * s(2 * A) + (q ? 0.01043 : 0.01039) * s(2 * F) + (q ? 0.00734 : 0.00739) * E * s(A - M) - (q ? 0.00515 : 0.00514) * E * s(A + M) + (q ? 0.00209 : 0.00208) * E * E * s(2 * M)
      - 0.00111 * s(A - 2 * F) - 0.00057 * s(A + 2 * F) + 0.00056 * E * s(2 * A + M) - 0.00042 * s(3 * A) + 0.00042 * E * s(M + 2 * F) + 0.00038 * E * s(M - 2 * F) - 0.00024 * E * s(2 * A - M) - 0.00017 * s(O)
    : -0.62801 * s(A) + 0.17172 * E * s(M) - 0.01183 * E * s(A + M) + 0.00862 * s(2 * A) + 0.00804 * s(2 * F) + 0.00454 * E * s(A - M) + 0.00204 * E * E * s(2 * M) - 0.0018 * s(A - 2 * F) - 0.0007 * s(A + 2 * F) - 0.0004 * s(3 * A)
      - 0.00034 * E * s(2 * A - M) + 0.00032 * E * s(M + 2 * F) + 0.00032 * E * s(M - 2 * F) - 0.00028 * E * E * s(A + 2 * M) + 0.00027 * E * s(2 * A + M) - 0.00017 * s(O)
      + (q === 1 ? 1 : -1) * (0.00306 - 0.00038 * E * c(M) + 0.00026 * c(A));
  return (2451550.09766 + 29.530588861 * k + 0.00015437 * T * T + fix - 2440587.5) * DAY - 70000;
};
const MOON_0 = 10962.76, MOON_MONTH = 29.530588861;
const MOON_NAMES = ["Новолуние", "Растущий серп", "Первая четверть", "Растущая Луна", "Полнолуние", "Убывающая Луна", "Последняя четверть", "Убывающий серп"];
const nextMoonPhases = (now, n = 4) => { let k = Math.floor((now / DAY - MOON_0) / MOON_MONTH * 4) / 4 - 0.5; while (moonPhase(k) <= now) k += 0.25; return Array.from({ length: n }, (_, i) => ({ at: moonPhase(k + i / 4), name: MOON_NAMES[Math.round(((k + i / 4) % 1 + 1) % 1 * 4) % 4 * 2] })); };
const moonAt = (now, zone) => {
  const next = nextMoonPhases(now, 1)[0], q = MOON_NAMES.indexOf(next.name) / 2, k = Math.round((next.at / DAY - MOON_0) / MOON_MONTH * 4) / 4, before = moonPhase(k - 0.25);
  const turn = (((q - 1 + (now - before) / (next.at - before)) / 4) % 1 + 1) % 1, today = dayOf(now, zone);
  const name = dayOf(next.at, zone) === today ? next.name : dayOf(before, zone) === today ? MOON_NAMES[(q + 3) % 4 * 2] : MOON_NAMES[Math.floor(turn * 4) * 2 + 1];
  return { turn, lit: (1 - Math.cos(turn * 2 * Math.PI)) / 2, waxing: turn < 0.5, name };
};
const moonAge = now => { let k = Math.floor((now / DAY - MOON_0) / MOON_MONTH) + 1; while (moonPhase(k) > now) k--; return (now - moonPhase(k)) / DAY; };
// The place of the moon (Meeus, chapters 25, 47, 48, cut to the main terms: 0.02 degrees). D, M, M', F, longitude, distance; then D, M, M', F, latitude.
const LR = [0,0,1,0,6288774,-20905355,2,0,-1,0,1274027,-3699111,2,0,0,0,658314,-2955968,0,0,2,0,213618,-569925,0,1,0,0,-185116,48888,0,0,0,2,-114332,-3149,2,0,-2,0,58793,246158,2,-1,-1,0,57066,-152138,2,0,1,0,53322,-170733,2,-1,0,0,45758,-204586,0,1,-1,0,-40923,-129620,1,0,0,0,-34720,108743,0,1,1,0,-30383,104755,2,0,0,-2,15327,10321,0,0,1,2,-12528,0,0,0,1,-2,10980,79661,4,0,-1,0,10675,-34782,0,0,3,0,10034,-23210,4,0,-2,0,8548,-21636,2,1,-1,0,-7888,24208,2,1,0,0,-6766,30824,1,0,-1,0,-5163,-8379,1,1,0,0,4987,-16675,2,-1,1,0,4036,-12831,2,0,2,0,3994,-10445,4,0,0,0,3861,-11650,2,0,-3,0,3665,14403];
const LB = [0,0,0,1,5128122,0,0,1,1,280602,0,0,1,-1,277693,2,0,0,-1,173237,2,0,-1,1,55413,2,0,-1,-1,46271,2,0,0,1,32573,0,0,2,1,17198,2,0,1,-1,9266,0,0,2,-1,8822,2,-1,0,-1,8216,2,0,-2,-1,4324,2,0,1,1,4200,2,1,0,-1,-3359];
const moonState = ms => {
  const R = Math.PI / 180, s = Math.sin, c = Math.cos, T = (ms / DAY + 2440587.5 + 69.2 / 86400 - 2451545) / 36525, E = 1 - 0.002516 * T, L = 218.3164477 + 481267.88123421 * T;
  const D = (297.8501921 + 445267.1114034 * T) * R, M = (357.5291092 + 35999.0502909 * T) * R, N = (134.9633964 + 477198.8675055 * T) * R, F = (93.272095 + 483202.0175233 * T) * R;
  let l = 3958 * s((119.75 + 131.849 * T) * R) + 1962 * s(L * R - F), r = 0, b = -2235 * s(L * R);
  for (let i = 0; i < LR.length; i += 6) { const a = LR[i] * D + LR[i + 1] * M + LR[i + 2] * N + LR[i + 3] * F, e = LR[i + 1] ? E : 1; l += e * LR[i + 4] * s(a); r += e * LR[i + 5] * c(a); }
  for (let i = 0; i < LB.length; i += 5) b += (LB[i + 1] ? E : 1) * LB[i + 4] * s(LB[i] * D + LB[i + 1] * M + LB[i + 2] * N + LB[i + 3] * F);
  const lon = L + l / 1e6, lat = b / 1e6, far = 385000.56 + r / 1000, sun = 280.46646 + 36000.76983 * T + 1.9146 * s(M) + 0.02 * s(2 * M) - 0.00569;
  const turn = ((lon - sun) % 360 + 360) % 360, psi = Math.acos(c(lat * R) * c(turn * R)), i = Math.atan2(149598023 * s(psi), far - 149598023 * c(psi));
  return { T, lon, lat, far, turn, lit: (1 + c(i)) / 2 };
};
const moonHeight = (ms, at) => {
  const R = Math.PI / 180, s = Math.sin, c = Math.cos, m = moonState(ms), e = (23.439291 - 0.0130042 * m.T) * R, l = m.lon * R, b = m.lat * R, p = at.lat * R;
  const ra = Math.atan2(s(l) * c(e) - Math.tan(b) * s(e), c(l)), dec = Math.asin(s(b) * c(e) + c(b) * s(e) * s(l)), h = (280.46061837 + 360.98564736629 * (ms / DAY + 2440587.5 - 2451545) + at.lon) * R - ra;
  return Math.asin(s(p) * s(dec) + c(p) * c(dec) * c(h)) / R - 0.7275 * Math.asin(6378.14 / m.far) / R + 0.5667;
};
// The first rise and the first set in the day from `from` on: undefined on a day that has none.
const moonTimes = (from, at) => { const out = {}, step = 1200000; let a = moonHeight(from, at); for (let t = from; t < from + DAY; t += step) { const b = moonHeight(t + step, at), key = a < 0 && b >= 0 ? "rise" : a >= 0 && b < 0 ? "set" : null; if (key && !out[key]) { let lo = t, hi = t + step; for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if ((moonHeight(mid, at) < 0) === (a < 0)) lo = mid; else hi = mid; } out[key] = hi; } a = b; } return out; };

const P = (light, dark) => ({ light, dark });
const BONE = "#EFE3C6", ASH = "#D3C8B2", GOLD = "#E0B354", BLOOD = "#DB4A3E", WALL = "#0B080C";
const PAGE = P("#DECFA8", "#261C16"), INK = P("#2B1A14", "#EBDDBD"), FADED = P("#5E4430", "#C2B08E"), RED = P("#8A1A1E", "#F0796A"), TAB = P("#C6B07C", "#46362A"), TAB_ON = P("#7A1518", "#A3282C"), ORB = P("#C4453A", "#FFB09A"), PUFF = P("#8E7152", "#E6D6B4");
const kindOf = c => (c <= 1 ? "clear" : c === 2 ? "partly" : c === 3 ? "cloud" : c <= 48 ? "fog" : c <= 57 ? "drizzle" : c <= 67 || (c >= 80 && c <= 82) ? "rain" : c <= 77 || c === 85 || c === 86 ? "snow" : "storm");
const skyKind = (c, day) => { const k = kindOf(c); return k === "clear" ? (day ? k : "clearNight") : k === "partly" || k === "cloud" ? (day ? "cloud" : "cloudNight") : k === "drizzle" ? "rain" : k; };
const WORDS = { 0: "Ясно", 1: "Почти ясно", 2: "Малооблачно", 3: "Пасмурно", 45: "Туман", 48: "Иней и туман", 51: "Слабая морось", 53: "Морось", 55: "Морось", 56: "Ледяная морось", 57: "Ледяная морось", 61: "Слабый дождь", 63: "Дождь", 65: "Сильный дождь", 66: "Ледяной дождь", 67: "Ледяной дождь", 71: "Слабый снег", 73: "Снег", 75: "Сильный снег", 77: "Снежная крупа", 80: "Ливень", 81: "Ливень", 82: "Сильный ливень", 85: "Снегопад", 86: "Снегопад", 95: "Гроза", 96: "Гроза, град", 99: "Гроза, град" };
const word = c => WORDS[c] ?? "Облачно";
const COMPASS = ["С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"];
const r3 = v => Math.round(v * 1000) / 1000;
const hex = c => "#" + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// The mood of each sky: 4 bands from the top down, the light from the front, the light of the moon from behind.
const MOODS = {
  clear: { sky: [[30, 12, 24], [58, 19, 30], [96, 32, 36], [140, 56, 44]], key: [150, 122, 128], rim: [250, 112, 78], amb: [44, 26, 38] },
  clearNight: { sky: [[11, 7, 17], [25, 10, 24], [50, 14, 28], [86, 22, 32]], key: [112, 104, 134], rim: [240, 76, 58], amb: [28, 18, 32] },
  cloud: { sky: [[32, 29, 36], [46, 42, 48], [64, 57, 60], [86, 76, 74]], key: [146, 138, 140], rim: [190, 92, 76], amb: [42, 38, 44] },
  cloudNight: { sky: [[16, 14, 21], [27, 23, 31], [42, 34, 42], [62, 46, 50]], key: [112, 106, 122], rim: [196, 78, 66], amb: [28, 24, 32] },
  rain: { sky: [[13, 17, 25], [23, 30, 41], [36, 46, 58], [54, 66, 78]], key: [112, 128, 148], rim: [170, 76, 72], amb: [24, 30, 40] },
  snow: { sky: [[30, 35, 46], [44, 51, 63], [62, 70, 82], [86, 94, 104]], key: [168, 178, 194], rim: [196, 110, 104], amb: [46, 52, 66] },
  storm: { sky: [[9, 7, 16], [20, 14, 32], [37, 25, 52], [62, 42, 76]], key: [140, 126, 176], rim: [200, 84, 92], amb: [24, 18, 36] },
  fog: { sky: [[44, 41, 42], [58, 54, 53], [75, 69, 66], [96, 88, 82]], key: [120, 112, 108], rim: [150, 92, 80], amb: [54, 50, 50] },
};
const BASE = [[0.78, 0.74, 0.8], [0.4, 0.2, 0.31], [0.54, 0.49, 0.54]];   // stone, roof, rock
const castle3d = (x, y, w, kind) => { const m = MOODS[kind], h = w * CASTLE_H / 1000, haze = kind === "fog" ? 0.5 : 0.06;
  return box(x, y, w, h, CASTLE.split("|").map(g => { const mat = +g[0], a = g[1] / (mat === 2 ? 7 : 5), b = g[2] / 3, d = [];
    for (const f of g.slice(4).split(",")) for (let i = 0; i < f.length; i += 4) { d.push([i ? "L" : "M", parseInt(f.slice(i, i + 2), 36) * 3 / 1000, r3(parseInt(f.slice(i + 2, i + 4), 36) * 3 / CASTLE_H)]); if (i + 4 >= f.length) d.push(["Z"]); }
    const snowy = kind === "snow" && g[3] === "1" && mat !== 3, base = snowy ? [1.05, 1.08, 1.12] : BASE[mat];
    return draw(d, w, h, { fill: mat === 3 ? "#F2B84B" : hex(blend(m.amb.map((v, i) => (v * 0.75 + m.key[i] * a * 1.15 + m.rim[i] * b * 0.85) * base[i]), m.sky[2], haze)) }); })); };
// A ball of 320 flat faces. The true phase lights it, its seas are darker.
const BALL = (() => { const g = (1 + Math.sqrt(5)) / 2, u = v => { const l = Math.hypot(...v); return v.map(c => c / l); }, V = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(u);
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]].map(f => f.map(i => V[i]));
  for (let k = 0; k < 2; k++) F = F.flatMap(([a, b, c]) => { const m = (p, q) => u(p.map((v, i) => v + q[i])), d = m(a, b), e = m(b, c), f = m(c, a); return [[a, d, f], [b, e, d], [c, f, e], [d, e, f]]; });
  const s = 0.35, t = 0.2, turn = ([x, y, z]) => { const p = x * Math.cos(s) - z * Math.sin(s), q = x * Math.sin(s) + z * Math.cos(s); return [p, y * Math.cos(t) - q * Math.sin(t), y * Math.sin(t) + q * Math.cos(t)]; }; return F.map(f => f.map(turn)).filter(f => f[0][2] + f[1][2] + f[2][2] > 0.02); })();
const SEAS = [[-0.25, 0.48, 0.34], [0.26, 0.44, 0.24], [0.5, 0.12, 0.26], [0.8, 0.26, 0.13], [-0.62, 0.08, 0.34], [-0.25, -0.38, 0.24]];
const MOON = [[40, 12, 22], [62, 15, 24], [98, 20, 28], [134, 28, 32], [168, 40, 38], [198, 58, 46], [222, 84, 60], [240, 122, 84]];
const moon3d = (x, y, d, turn, south, kind) => { const a = turn * Math.PI / 180, L = [Math.sin(a), 0, -Math.cos(a)], paths = MOON.map(() => []), veil = { clear: 0, clearNight: 0, fog: 0.5, snow: 0.22, rain: 0.25, storm: 0.15 }[kind] ?? 0.18, r = dice(77);
  for (const f of BALL) { const [u, v, w] = [0, 1, 2].map(i => (f[0][i] + f[1][i] + f[2][i]) / 3), k = r(), light = u * L[0] + w * L[2], sea = SEAS.some(([p, q, s]) => (u - p) ** 2 + (v - q) ** 2 < s * s);
    const tone = light < -0.05 ? (k > 0.6 ? 1 : 0) : light < 0.12 ? 2 : Math.round(3.1 + Math.min(1, light * 1.6) * 1.2 + (-u * 0.55 + v * 0.75) * 1.4 + (w - 0.6) * 1.2 + (k - 0.5) * 2.1 - (sea ? 1.9 : 0));
    const p = paths[Math.min(7, Math.max(light < 0.12 ? 0 : 3, tone))], s = south ? -1 : 1; f.forEach((c, i) => p.push([i ? "L" : "M", r3(0.5 + s * c[0] / 2), r3(0.5 - s * c[1] / 2)])); p.push(["Z"]); }
  // Under the faces lies the lit part as one smooth shape, so that no gaps show. The dark part stays faint, also on a tinted screen.
  const wax = Math.sin(a) > 0, limb = [], edge = []; for (let i = 0; i <= 24; i++) { const e = (i / 24 - 0.5) * Math.PI, q = Math.cos(e) * 0.48, h = 0.5 + Math.sin(e) * 0.48, m = (wax ? 1 : -1) * (south ? -1 : 1); limb.push([r3(0.5 + m * q), r3(h)]); edge.unshift([r3(0.5 + m * Math.cos(a) * q), r3(h)]); }
  const lit = [...[...limb, ...edge].map((p, i) => [i ? "L" : "M", ...p]), ["Z"]];
  const color = i => hex(blend(MOON[i], MOODS[kind].sky[2], veil));
  return box(x, y, d, d, draw(lit, d, d, { fill: color(3) }), paths.flatMap((p, i) => Array.from({ length: Math.ceil(p.length / 196) }, (_, j) => draw(p.slice(j * 196, j * 196 + 196), d, d, { fill: color(i), opacity: i > 1 ? 1 : 0.5, accentable: i > 1 })))); };
// Far mountains: a lit and a dark side for each peak.
const peaks = (x, y, w, h, kind, seed, depth) => { const r = dice(seed), n = Math.max(3, Math.round(w / 34)), m = MOODS[kind], lit = [], dark = []; let px = 0, py = 1;
  for (let i = 0; i < n; i++) { const c = (i + 0.35 + r() * 0.35) / n, t = 0.08 + r() * 0.45, e = i === n - 1 ? 1.05 : (i + 0.95 + r() * 0.2) / n, b = 0.62 + r() * 0.25, k = c + (r() - 0.35) * 0.05, X = v => Math.min(1, Math.max(0, v));
    lit.push(["M", X(px), py], ["L", c, t], ["L", k, 1], ["L", X(px), 1], ["Z"]); dark.push(["M", c, t], ["L", X(e), b], ["L", X(e), 1], ["L", k, 1], ["Z"]); px = e; py = b; }
  const c = blend(m.sky[3], m.amb, depth); return box(x, y, w, h, draw(lit, w, h, { fill: hex(blend(c, m.key, 0.1)) }), draw(dark, w, h, { fill: hex(blend(c, [8, 6, 12], 0.28)) })); };
// What falls and flies in the sky: stars, clouds of flat faces, rain, snow, a bolt, banks of fog.
const cloud3d = (x, y, w, kind, lift) => { const m = MOODS[kind], h = w * 0.34, c = blend(m.sky[3], m.key, lift), P = pts => [...pts.map(([a, b], i) => [i ? "L" : "M", a / 100, b / 34]), ["Z"]];
  return box(x, y, w, h, draw([...P([[0, 27], [14, 15], [30, 12], [44, 1], [62, 6], [74, 14], [90, 17], [100, 27], [80, 33], [22, 34]])], w, h, { fill: hex(c) }), draw([...P([[14, 15], [30, 12], [24, 22]]), ...P([[30, 12], [44, 1], [48, 14]]), ...P([[62, 6], [74, 14], [66, 17]])], w, h, { fill: hex(blend(c, m.key, 0.28)) }), draw([...P([[0, 27], [24, 22], [48, 25], [22, 34]]), ...P([[48, 25], [66, 17], [100, 27], [80, 33], [22, 34]])], w, h, { fill: hex(blend(c, m.sky[1], 0.42)) })); };
const falls = (x, y, w, h, kind, seed, [mx, my, md] = [0, 0, 0]) => { const r = dice(seed), d = [], n = Math.min(kind === "snow" ? 38 : 60, Math.round(w * h / (kind.startsWith("clear") ? 420 : 210))), sq = (a, b, s) => d.push(["M", a, b], ["L", a + s / w, b], ["L", a + s / w, b + s / h], ["L", a, b + s / h], ["Z"]);
  if (kind.startsWith("clear")) { for (let i = 0; i < Math.min(38, n); i++) { const a = r() * 0.98, b = r() ** 1.4 * 0.95, s = r() > 0.75 ? 2.4 : 1.4; if (Math.hypot(x + a * w - mx - md / 2, y + b * h - my - md / 2) > md / 2 + 2) sq(a, b, s); }   // no star shines through the moon
    return box(x, y, w, h, draw(d, w, h, { fill: "#EFE3C6", opacity: 0.75 })); }
  if (kind === "snow") { for (let i = 0; i < n; i++) sq(r() * 0.97, r() * 0.96, 1.6 + r() * 2); return box(x, y, w, h, draw(d, w, h, { fill: "#F2F4F8", opacity: 0.85 })); }
  if (kind === "rain" || kind === "storm") { for (let i = 0; i < n; i++) { const a = 0.04 + r() * 0.95, b = r() * 0.88, l = 7 + r() * 8; d.push(["M", a, b], ["L", a - l * 0.28 / w, b + l / h]); } return box(x, y, w, h, draw(d, w, h, { stroke: "#B9C6D6", lineWidth: 1, opacity: 0.42 })); }
  return null; };
const bolt = (x, y, h) => { const w = h * 0.5; return box(x, y, w, h, draw([["M", 0.62, 0], ["L", 0.3, 0.42], ["L", 0.5, 0.44], ["L", 0.12, 1], ["L", 0.78, 0.36], ["L", 0.56, 0.34], ["L", 0.86, 0], ["Z"]], w, h, { fill: "#FFE9A8", shadow: { color: "#D9B8FF", radius: 8 } })); };

// The black ridge in front: it carries the words, or closes the picture at the bottom.
const ridge = (W, H, top, steps, kind) => { const m = MOODS[kind], pts = steps.map(([a, b]) => [a, (top - b) / H]), face = blend([12, 8, 13], m.sky[1], 0.2), d = [], e = [];
  pts.forEach(([a, b], i) => d.push([i ? "L" : "M", a, b])); d.push(["L", 1, 1], ["L", pts[0][0], 1], ["Z"]);
  for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = pts[i], [c, f] = pts[i + 1]; if (f < b) e.push(["M", a, b], ["L", c, f], ["L", c - (c - a) * 0.25, f + 11 / H], ["Z"]); else e.push(["M", a, b], ["L", c, f], ["L", a + (c - a) * 0.2, b + 9 / H], ["Z"]); }
  return [draw(d, W, H, { fill: WALL }), draw(e, W, H, { fill: hex(blend(face, m.key, 0.12)) })]; };
// The weather in small, of flat faces too. Points are shares of 20 in pairs.
const poly = (s, size, paint) => draw(s.split("|").flatMap(p => { const v = p.split(" ").map(Number), d = []; for (let i = 0; i < v.length; i += 2) d.push([i ? "L" : "M", r3(v[i] / 20), r3(v[i + 1] / 20)]); return paint.stroke ? d : [...d, ["Z"]]; }), size, size, paint);
const glyph = (c, day, size = 20) => { const k = kindOf(c), orb = (a, b, q) => { const p = Array.from({ length: 8 }, (_, i) => [a + q * Math.cos(i * Math.PI / 4 + 0.4), b + q * Math.sin(i * Math.PI / 4 + 0.4)]).map(v => v.map(r3)); return [poly(p.flat().join(" "), size, { fill: RED }), poly([0, 2, 4, 6].map(i => [a, b, ...p[i], ...p[i + 1]].join(" ")).join("|"), size, { fill: ORB })]; };
  const night = [poly("12 1 7 4 4 9 5 15 10 19 16 18 19 14 13 14 9 10 9 5", size, { fill: RED }), poly("12 1 7 4 9 5|4 9 9 10 5 15|10 19 13 14 16 18", size, { fill: ORB })];
  const cloud = y => [["0 9 3 5 7 4 10 0 14 2 16 5 20 8 17 11 4 11", FADED], ["3 5 7 4 6 8|7 4 10 0 11 5|14 2 16 5 13 6", PUFF]].map(([p, fill]) => poly(p.split("|").map(q => q.split(" ").map((v, i) => (i % 2 ? +v + y : +v)).join(" ")).join("|"), size, { fill }));
  const wet = (s, w = 1.4) => poly(s, size, { stroke: INK, lineWidth: w, lineCap: "round" });
  return ZStack({ width: size, height: size, label: word(c) }, k === "clear" ? (day ? [poly(Array.from({ length: 8 }, (_, i) => [[0.25, 6.6], [0, 10], [-0.25, 6.6]].flatMap(([a, q]) => [10 + q * Math.cos(i * Math.PI / 4 + a), 10 + q * Math.sin(i * Math.PI / 4 + a)]).map(r3).join(" ")).join("|"), size, { fill: RED }), orb(10, 10, 5.6)] : night) : k === "partly" ? [orb(13.5, 6.5, 6), cloud(8)] : k === "cloud" ? cloud(5) : k === "fog" ? wet("2 4 18 4|5 8 20 8|1 12 14 12|6 16 18 16", 1.8) : [cloud(k === "storm" ? 0 : 1), k === "storm" ? poly("11 9 6 15 9 15 8 20 14 13 11 13 13 9", size, { fill: RED }) : k === "snow" ? poly("4 14 5.5 15.5 4 17 2.5 15.5|10 15.5 11.5 17 10 18.5 8.5 17|16 14 17.5 15.5 16 17 14.5 15.5", size, { fill: INK }) : wet(k === "drizzle" ? "6 14.5 5 17|13 14.5 12 17" : "5 14 3 19|10.5 14 8.5 19|16 14 14 19")]); };
// The castle on its rock: a 3D model, lit and seen from below, kept as flat faces from back to front. Each group: material, light from the front, light from the moon, faces up, then the corners in base 36.
const CASTLE_H = 1195;
const CASTLE = "2701525k3i644m5q,2z5h3i5f3e5z|26013h5j2c5t2v5o,2w6p257m257b|27002c5t2o5m2j6q|22003e5z4a6t2j6q,257m337f3v8m,337f4p823v8m|2221745y7d5o7n6l|23105n6u6x6t7q7p|22206x6t7n6l7q7p|20307n6l7p717q7p|25012k741r8p1g7y|21004p826t7z7f8i|23011r8p06a3009a,2b8x3v8m24ah,3v8m46b224ah,1g7y1r8p009a,1r8p24ah06a3|20107f8i80838m9k,808382868m9k|2111828699928m9k|2411535e3i5f4j5f,535e4j5f5p5f|04003d4r3h4r3i4l3d4l,3m4q3r4q3r4k3m4l,3v4q404q404k3w4k,454p4a4p4a4j454k,2y4u384t39472z48,2w473846393z2w41,6t4f6z4e6z496s49,3c4n3k4m3l3m3e3n,3c3n3l3l3l3g3c3i,63466d456c3e633f,613f6d3d6c38613a,4j2h4x2e4x1x4j21,4f204x1w4x1n4g1s,5l3d5s3c5s2n5l2o,483m4e3m4e334834,47344e324e2z4730|03005c4p5h4p5h4k5c4j,5n4q5s4q5s4k5n4k,314h334h334d314e,6t5l765k75536t53,6q546t536t4m6q4o,704o734o734l704l,6n4o6q4m6q4f6n4i,6o4h6p4g6p4b6n4c,5y565z565z4f5y4g,5w4g5x4f5x4a5w4c,3b5o3j5o3k4m3c4n,634x6d4w6d456346,603i613f613a603d,4i2y4x2v4x2e4j2h,5j2r5k2o5k2k5j2n,47454d454e3m483m,4r264t264t234r23|01206e4r6i4s6i4m6e4m,684q6b4r6b4l674l|01103e5k3g5k3h5g3e5g,38463o473o41393z,7b5z7d5z7d5w7b5w,795d7b5d7b5a795a,784e7d4f7d497749,3j5o3u5o3u4n3k4m,3l3l3w3n3w3i3l3g,6d3d6m3f6m3a6c38,562c592d592a5629,5s425z425y3d5s3c,4d454k454k3n4e3m,3b4p3e4q3e4m3b4m,77637i627g5l765k,765k7g5l7f537553,4x2e5c2h5b214x1x,5s3c5y3d5x2o5s2n,384t3l4u3l483947|00203k633m633m5h3l5g,3l5y3m5y3m5v3l5u,3u5o3v5o3v4o3u4n|01002z4c394b38462w47,4f4b4m4a4m464c47,3e3r3l3p3l3l3c3n,625p635p634x624y,51565a565a535153,55565e565e535553|15012v4238403a3o333p|1400333p3a3o3d2v,3h383m373o2i,652y6c2x6a26,4n194x174y00|02006q626t626t5l6q5l,6u616x616x5x6u5x,6z5b725b72586z58,6r4r6s4q6s4n6r4o,5x5x5y5x5z565y56,635p6e5p6d4w634x,624y634x63466247,4g5i5r5i5q4r4h4r,584d5h4d5h4a584a,4w4a544a54474w47,583w5g3x5g3t583t,5b3p5j3p5j3m5b3m,583q5h3q5h3n583n,4h3f4x3d4x2v4i2y,4s384v384v354s35,4l2o4o2n4o2k4l2l,5k445l425l3d5l3f,395s4m5r4m583a59,6q5l6t5l6t536q54,4h4r5q4r5p414i41,534o5c4o5c4l534l,574m5g4m5g4j574j,2v633763375f2x5g,2x602z60305x2x5x|30006x537153714w6y4u6x4x,4g4p4j4p4j4i4i4g4g4j,663x693x693r673p663r,6g3x6i3x6i3r6h3p6g3r,4n2w4r2w4r2p4p2m4n2p,4o2f4r2f4r284p254o28,5n345p335p2y5o2w5n2y,493h4b3h4c3c4a3a493c,314s344s354k334h314k,3d4s3h4s3h4k3f4h3d4k,514l574l574c5449514c,532f572f572955255328,5u335w345w2y5v2w5u2y|00004f4c4f4b4c474d49,3l3p3u3r3w3n3l3l,623l633i613f603i,6c3h6k3j6m3f6d3d,4k3v4j3m4e3a4g3m,4k2c4j264f204g27,5l2t5l2r5k2o5j2r,4938483647344736,6r4s6t4r6q4m6n4o,5y4j5z4i5x4f5w4g,394b3l4c3o473846|15004c444m424m3t4h3u,3b3j3l3h3m373h38,603a6d396c2x652y,5j2l5s2j5r2a5n2b,46314e2z4e2q4a2r|14015v4d5w4b60425z43|12103m373t383o2i,4x17581a4y00,3a3o3j3p3d2v,4m3t4s3u4n37,3l3h3x3j3t383m37,6d396n3b6h2z6c2x|13006431652y6a26,5m2c5n2b5r1m|00105o3m5l3v5p3n5u3b,5x2r5x2t5y2r5z2o|25112z5h3e5z2o5m|2300257b257m1r8p,1r8p2b8x24ah|21206t7z7q7p7f8i|20207q7p7p718286,7q7p80837f8i|22117f8i959x78ad|03003a594m584m4p3b4r,5y4q634q634k5y4k,62476346633f623h,5l425s425s3c5l3d,4p4p4v4p4v4j4p4j,514p564p564j514j|01004m5r665s66594m58,633i6c3h6d3d613f,5a545j545j515a51,4j264x234x1w4f20,48364e354e324734|04004c474m464m424d43,5z566755674e5z4f,4f4p4k4p4k4j4f4j,6t537553754l6t4m,6q4m764l754e6q4f,5x4f674e67495x4a,5k2o5s2n5s2j5k2k|10303t383u3a3o2i|01106e5p6n5p6m4x6d4w,4x3d5d3g5c2y4x2v,3c563f563f533d53,6d4w6m4x6l466d45,513b543c54395138,4x2v5c2y5c2h4x2e,75537f537e4m754l,6d456l466k3f6c3e,532k562l562i532i,794v7b4v7b4s794s,37633k633l5g375f|12106c2x6h2z6a26|14005n2b5r2a5r1m,4a2r4e2q4f24,4h3u4m3t4n37|00304l344m364m334m30,3l5a3m5a3m573l56,3o473q4a3q443o41|27013i5f4j5f3e5z,4j5f515o3e5z|02004m586659664q4m4p,593j5i3k5i3g593g|0010665s735s735b6659|13005z436042653h|15015w4b674a66416042|3000614v644u644o624m614p,4p4p4s4p4s4j4r4g4p4i,532w572w572p552m532p,79537d537c4x7b4u794w|00004x235b265f204x1w,754q7e4r7i4m764l|00206659735b724u664q|01206l4s6o4s6o4n6l4m,6y4u714u714p6y4o|03005y5x685x67555z56,4n2v5a2w5a2j4n2j,2x5g375f384t2y4u|140060426641653h|121066416b42653h|01104x1w5f205f1s4x1n,4m5x4v5x4u524m51,375f3l5g3l4u384t|01005l2r5s2q5s2n5k2o,6t4r754q764l6q4m|22003e5z5n6u4a6t|30006a4u6c4v6c4p6b4m6a4o|00105b265a2c5e285f20|15004d1s4x1n4x174n19|00005s2q5x2r5z2o5s2n|23003e5z515o5n6u|26014a6t5n6u4p82|01206s4t6v4t6v4o6r4n|0110764l7i4m7h4f754e,5s2n5z2o5z2l5s2j|04004e524m514m474f48|12104x1n5i1t581a4x17,5s2j602l5w2b5r2a,5r2a5w2b5r1m|01104m514u524u484m47|00004m4a4u4b4w474m46|01104m464w474w434m42|00104u4b4u4c4w494w47|27002o5m3e5z2j6q|25002i6k2j6q257m|020033503550354x334x|24002j6q337f257m|00303l5g3m5h3m4v3l4u,3l4u3m4v3m4a3l48|25112j6q4a6t4p82|2300257m2b8x1r8p|25002j6q4p82337f|2400257m3v8m2b8x|00103l4c3m4e3q4a3o47|24105p5f6n5g6b64|0110685x6g5x6f566755,67556f566d4f674e|01005z4i674h674e5x4f|0000674h6e4i6g4f674e|0110674e6g4f6g4a6749|1311674a6h4b6b426641,38403p423j3p3a3o|23206n5g745y6b64|20206n5g755h7d5o|02006t627763765k6t5l|22216n5g7d5o745y|2411535e5p5f6n5g|03004z5r5u5s5u4v5f4g4z4u|3000555r5o5s5o565f4v5555|25004j5f5p5f6b64|2310515o6b645n6u,6b646x6t5n6u|24214j5f6b64515o|22206b64745y7n6l|25115n6u6t7z4p82|03004d5x4m5x4m514e52|23206b647n6l6x6t|23215n6u7q7p6t7z|20004p825l8k3v8m,4p827f8i5l8k|23013v8m5l8k78ad,3v8m78ad46b2|22015l8k7f8i78ad|10313p423r453k3r3j3p|10303j3p3k3r3d2v|13104m424x444s3u4m3t|01103k4m3u4n3u3n3l3m|00303u4n3v4o3v3p3u3n|00103u3r3v3t3y3q3w3n|00303w3n3y3q3y3l3w3i|03004i415p415o3c4j3c|01004j3m5o3m5u3b4e3a|3000513x573x573n543j513n|01104e3m4k3n4k344e33|00004e354k364l344e32|01104e324l344m304e2z|00104k364k384m364l34|12104e2z4m314j2r4e2q,4e2q4j2r4f24|03004e3a5u3b5u2w4e2v";

widget = {
  layout: 2,
  settings: {
    location: { title: "Геопозиция", type: "text", default: "", reload: true },
    temperatureUnit: { title: "Единица температуры", type: "list", choices: ["Авто", "°C", "°F"], default: "Авто" },
  },
  perSettings: ["w", "place", "err"],
  initialState: { w: null, place: "", err: "", view: "days" },
  refreshMinutes: 30,
  async load(ctx) {
    const { location: typed } = settingsOf(ctx), s = ctx.state, lang = (ctx.locale || "ru").slice(0, 2);
    const get = async (name, url) => { const r = await fetch(url); if (!r.ok) throw new Error("HTTP " + r.status + " for " + name + ": " + (await r.text()).slice(0, 200)); return r.json(); };
    let at, place;
    if (typed.trim()) {
      const text = typed.trim(), find = async q => (await get("city", "https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(q) + "&count=1&language=" + lang)).results?.[0], cut = text.split(/\s+/);
      let hit = await find(text);
      if (!hit && !text.includes(",") && cut.length > 1) hit = (await Promise.all([1, 2].filter(n => cut.length > n).map(n => find(cut.slice(0, -n).join(" ") + ", " + cut.slice(-n).join(" "))))).find(Boolean);
      if (!hit) { s.w = null; s.place = ""; s.err = "Город не найден"; return; }
      at = { lat: hit.latitude, lon: hit.longitude }; place = [hit.name, ["US", "CA", "AU"].includes(hit.country_code) ? hit.admin1 : hit.country].filter(Boolean).join(", ");
    } else {
      try { const here = await location.current({ maxAge: 600, place: true }); at = { lat: here.latitude, lon: here.longitude }; place = here.place?.city ?? here.place?.name ?? "Здесь"; } catch (e) { s.w = null; s.place = ""; s.err = "Добавьте город"; return; }
    }
    const d = await get("forecast", "https://api.open-meteo.com/v1/forecast?latitude=" + at.lat.toFixed(2) + "&longitude=" + at.lon.toFixed(2)
      + "&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,precipitation_probability,weather_code,is_day"
      + "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,daylight_duration&forecast_days=8&forecast_hours=36&timezone=auto&timeformat=unixtime&wind_speed_unit=ms");
    const c = d.current, h = d.hourly, y = d.daily, from = Math.max(0, h.time.findIndex(t => t * 1000 > ctx.now) - 1);
    if (typeof c?.temperature_2m !== "number") throw new Error("No temperature");
    s.w = { at: ctx.now, lat: +at.lat.toFixed(2), lon: +at.lon.toFixed(2), zone: d.timezone, temp: c.temperature_2m, feels: c.apparent_temperature, damp: c.relative_humidity_2m, day: c.is_day === 1, code: c.weather_code, wind: c.wind_speed_10m, from: c.wind_direction_10m,
      hours: h.time.slice(from, from + 40).map((t, i) => [t * 1000, h.temperature_2m[from + i], h.weather_code[from + i], h.is_day[from + i], h.precipitation_probability[from + i]]),
      days: y.time.map((t, i) => [t * 1000, y.temperature_2m_max[i], y.temperature_2m_min[i], y.weather_code[i], y.precipitation_probability_max[i], y.sunrise[i] * 1000, y.sunset[i] * 1000, y.daylight_duration[i]]) };
    s.place = place; s.err = "";
  },
  actions: { async refresh(ctx) { await widget.load(ctx); }, async show(ctx, args) { ctx.state.view = args.view; } },
  leftOut: { small: ["refresh", "show"], medium: ["show"], large: ["show"], extraLarge: ["show"] },
  timeline(ctx) { const next = Math.ceil((ctx.now + 1000) / 3600000) * 3600000; return Array.from({ length: 3 }, (_, i) => ({ at: next + i * 3600000, state: {} })); },
  render(ctx) {
    const v = view(ctx), f = ctx.family, W = ctx.width, H = ctx.height, wide = f === "extraWide", SW = wide ? Math.round(W / 2) : W, sky = MOODS[v.kind].sky.map(hex), big = f !== "small" && f !== "medium";
    const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: BONE, lineLimit: 1, ...o }), ash = (s, o = {}) => t(s, 13, "regular", { color: ASH, ...o });
    const root = { containerBackground: { linear: big && !wide ? [...sky, sky[3], sky[3], sky[3]] : sky }, tint: GOLD, color: BONE, design: "serif", fullBleed: true, padding: 0, align: "topLeading", ...FULL, frameAlign: "topLeading" };
    const k = v.kind, dry = k.startsWith("clear"), cloudy = !dry && k !== "fog", twoLines = ctx.state.place.includes(", ");
    const wall = f === "extraLarge" ? 152 : wide ? H - 86 : 134, sheet = wide ? H : wall + 52;   // where the black ridge and the page start
    // A picture: x and y of the castle, its width, the moon, and from where on the sky is free of words.
    const paint = (x, y, w, mx, my, d, from, ground, low) => [dry ? falls(from, 42, SW - from, low - 60, k, 5, [mx, my, d]) : null, moon3d(mx, my, d, v.turn, v.south, k), cloudy ? [cloud3d(from, y + w * 0.06, w * 0.8, k, 0.12), cloud3d(SW - w * 0.62, y + w * 0.42, w * 0.6, k, 0.05)] : null, peaks(ground, low - w * 0.42, SW - ground, w * 0.42 + 6, k, 31, 0.25), k === "storm" ? bolt(from + 4, y + 2, w * 0.5) : null, castle3d(x, y, w, k), dry || k === "fog" ? null : falls(ground, 42, SW - ground, low - 46, k, 9)];
    const top = twoLines ? 108 : 93, cw = (186 - top) / (CASTLE_H / 1000);
    const scene = f === "small" ? [dry ? falls(114, 42, 40, 34, k, 5) : cloudy ? cloud3d(112, 46, 46, k, 0.12) : null, moon3d(W - cw - 8, top + 4, cw * 0.95, v.turn, v.south, k), peaks(0, H - 42, W, 42, k, 31, 0.25), castle3d(W - cw * 1.45, top, cw, k), dry || k === "fog" ? null : falls(0, top + 14, W, H - top - 22, k, 9), ridge(W, H, H - 10, [[0, 4], [0.18, 12], [0.34, 3], [0.5, 7], [0.7, 2], [0.86, 13], [1, 6]], k)]
      : f === "medium" ? [paint(W - 144, 43, 108, W - 106, 44, 88, 184, 212, H - 14), ridge(W, H, H - 14, [[0.46, -14], [0.55, 4], [0.66, 1], [0.79, 10], [0.92, 4], [1, 15]], k)]
      : [paint(...(wide ? [168, 62, 186, 206, 64, 142, 176, 176, wall] : f === "extraLarge" ? [190, 44, 108, 226, 44, 98, 180, 180, wall] : [196, 44, 94, 230, 43, 86, 180, 180, wall])), ridge(SW, sheet, wall, [[0, 2], [0.12, -3], [0.3, 1], [0.47, -3], [0.58, 6], [0.7, 1], [0.84, 8], [0.93, 3], [1, 10]], k)];
    const again = Button({ action: "refresh" }, HStack({ spacing: 0, height: 32, align: "top" }, v.time ? ash(v.time, { padding: { top: 2 } }) : null, Icon("arrow-clockwise", { label: "Обновить", font: 17, color: ASH, width: 32, height: 32, frameAlign: "topTrailing" })));
    if (!v.w) return ZStack(root, scene, VStack({ align: "leading", spacing: 6, padding: 20, ...FULL, frameAlign: "topLeading" }, HStack({ align: "top", ...LEFT }, t("Погода", 15), Spacer({ minLength: 0 }), f === "small" ? null : again), t(v.err, f === "small" ? 17 : 20, "bold", { lineLimit: 2 })));
    const fact = (icon, label, s) => HStack({ spacing: 4 }, Icon(icon, { font: 17, style: "fill", color: GOLD, label }), t(s, 13, "semibold", { monospacedDigit: true }));
    const [city, land] = ctx.state.place.split(", "), named = (s, w, font) => t(s, font, "regular", { color: ASH, minScale: 0.7, width: w, frameAlign: "leading" });
    const now = VStack({ align: "leading", spacing: big ? 2 : 0 }, f === "small" ? [named(city, 122, 13), land ? named(land, 122, 13) : null] : named(ctx.state.place, 202, 15), HStack({ align: "baseline", spacing: 8 }, t(v.temp, f === "small" ? 28 : 34, "bold", { contentTransition: "numericText", accentable: true }), big ? t(v.lo + "…" + v.hi, 15, "regular", { color: ASH }) : f === "medium" ? fact("umbrella", "Вероятность осадков", v.rain) : null), t(v.word, 15, "semibold", { minScale: 0.8, width: f === "small" ? 122 : 142, frameAlign: "leading" }));
    const facts = HStack({ spacing: 0, maxWidth: "infinity" }, fact("drop", "Влажность", v.damp), Spacer({ minLength: 0 }), fact("wind", "Ветер", v.wind), Spacer({ minLength: 0 }), fact("umbrella", "Вероятность осадков", v.rain));
    if (f === "small") return ZStack(root, scene, VStack({ align: "leading", spacing: 0, padding: 20, ...FULL, frameAlign: "topLeading" }, now));
    if (f === "medium") return ZStack(root, scene, VStack({ align: "leading", spacing: 0, padding: 20, ...FULL }, HStack({ align: "top", spacing: 0, height: 80, ...LEFT }, now, Spacer({ minLength: 0 }), again), Spacer({ minLength: 0 }), VStack({ align: "leading", spacing: 4, ...LEFT }, HStack({ spacing: 12 }, fact("drop", "Влажность", v.damp), fact("wind", "Ветер", v.wind)), named(v.phase + ", " + v.litShort, 158, 13))));
    const words = VStack({ align: "leading", spacing: 0, padding: { top: 20, horizontal: 20, bottom: 4 }, width: SW, height: sheet, frameAlign: "topLeading" },
      HStack({ align: "top", spacing: 0, ...LEFT }, VStack({ align: "leading", spacing: 7 }, now, ash("Ощущается " + v.feels)), Spacer({ minLength: 0 }), again), Spacer({ minLength: 0 }),
      VStack({ align: "leading", spacing: 4, padding: { bottom: wide ? 16 : 0 }, ...LEFT }, facts, HStack({ spacing: 0, maxWidth: "infinity" }, ash(v.phase + ", " + v.litShort), Spacer({ minLength: 0 }), HStack({ spacing: 4 }, Icon("sun-horizon", { font: 17, style: "fill", color: GOLD, label: "Восход и закат" }), ash(v.rise + "–" + v.set)))));
    const ink = (s, weight = "regular", o = {}) => t(s, 13, weight, { color: INK, monospacedDigit: true, ...o });
    const column = (head, c, day, a, b, rain, first) => VStack({ align: "leading", spacing: 5, ...LEFT }, ink(head, "regular", { color: first ? RED : INK, fixedSize: true }), glyph(c, day), ink(a, "bold"), b === null ? null : ink(b, "regular", { color: FADED }), ink(rain, "regular", { color: FADED }));
    const days = HStack({ spacing: 0, align: "top", maxWidth: "infinity" }, v.days.map((d, i) => column(d.name, d.code, true, d.hi, d.lo, d.rain, i === 0))), hours = HStack({ spacing: 0, align: "top", maxWidth: "infinity" }, v.hours.map((h, i) => column(h.name, h.code, h.day, h.temp, null, h.rain, i === 0)));
    const cell = (label, value) => VStack({ align: "leading", spacing: 2, width: Math.floor(((wide ? W - SW : W) - 56) / 3), frameAlign: "leading" }, ink(label, "regular", { color: FADED }), t(value, 15, "semibold", { color: INK }));
    const lore = VStack({ spacing: 10, maxWidth: "infinity" }, HStack({ spacing: 8, maxWidth: "infinity" }, cell("Возраст", v.age), cell("Восход Луны", v.moonrise), cell("Заход Луны", v.moonset)), HStack({ spacing: 8, maxWidth: "infinity" }, cell("День", v.light), cell("Ночь", v.dark), cell(v.next.name, v.next.day)));
    const tab = (id, name, label, on) => Button({ action: "show", args: { view: id }, label, maxWidth: "infinity" }, t(name, 13, "semibold", { color: on ? "#F3E8CC" : INK, height: 32, maxWidth: "infinity", background: on ? TAB_ON : TAB, cornerRadius: 4, ...(on ? { border: { color: GOLD, width: 2 } } : {}) }));
    const isDays = ctx.state.view === "days", isHours = ctx.state.view === "hours", isLore = ctx.state.view === "lore";
    const rule = Rectangle({ fill: { color: INK, opacity: 0.2 }, height: 1, maxWidth: "infinity" }), PH = H - (wide ? 0 : sheet);
    const page = VStack({ spacing: 0, align: "leading", padding: { horizontal: 20, top: wide ? 20 : f === "large" ? 8 : 16, bottom: 20 }, width: wide ? W - SW : W, height: PH, background: PAGE },
      f === "large" ? [HStack({ spacing: 8, margin: { horizontal: -4 }, maxWidth: "infinity" }, tab("days", "Дни", isDays ? "Дни, выбрано" : "Дни", isDays), tab("hours", "Часы", isHours ? "Часы, выбрано" : "Часы", isHours), tab("lore", "Небо", isLore ? "Небо, выбрано" : "Небо", isLore)), Spacer({ minLength: 0 }), VStack({ height: 104, maxWidth: "infinity" }, isHours ? hours : isLore ? lore : days)]
        : [days, Spacer({ minLength: 0 }), rule, Spacer({ minLength: 0 }), hours, Spacer({ minLength: 0 }), rule, Spacer({ minLength: 0 }), lore]);
    return ZStack(root, scene, box(wide ? SW : 0, wide ? 0 : sheet, wide ? W - SW : W, PH, page), box(0, 0, SW, sheet, words));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const v = view(ctx); return v.w ? Gauge({ value: Math.min(Math.max(v.raw[0], v.raw[1]), v.raw[2]), min: v.raw[1], max: Math.max(v.raw[2], v.raw[1] + 1), valueLabel: v.short, label: "Температура", style: "circular" }) : Icon("moon", { font: 28, style: "fill", label: "Погода" }); },
    rectangular: ctx => { const v = view(ctx); return VStack({ align: "leading", spacing: 0, ...LEFT }, Text(v.w ? v.temp + ", осадки " + v.rain : "Погода", { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.8 }), Text(v.w ? v.word : v.err, { font: 15, lineLimit: 1 }), Text(v.phase, { font: 15, lineLimit: 1, color: "secondary" })); },
    inline: ctx => { const v = view(ctx); return Text(v.w ? v.temp + ", " + v.word : "Погода: нет данных"); },
  },
};
// All that the pictures say, worked out once for each of them.
function view(ctx) {
  const w = ctx.state.w, now = ctx.now, zone = w?.zone ?? ctx.timeZone, unit = settingsOf(ctx).temperatureUnit, F = unit === "°F" || (unit !== "°C" && ctx.units.temperature === "fahrenheit"), m = moonState(now), phase = moonAt(now, zone).name;
  const lit = (m.lit * 100).toFixed(1).replace(".", ",") + "%", base = { w, turn: m.turn, phase, lit, litShort: Math.round(m.lit * 100) + "%", south: (w?.lat ?? 0) < 0 };
  if (!w) return { ...base, kind: "clearNight", err: ctx.state.err || (ctx.loadError ? "Нет связи" : "Ищу место") };
  const num = c => { const n = Math.round(F ? c * 1.8 + 32 : c); return n === 0 ? 0 : n; }, deg = c => (typeof c === "number" ? String(num(c)).replace("-", "−") + "°" : "–"), pct = p => (typeof p === "number" ? Math.round(p) + "%" : "–");
  const h12 = ctx.units.hours === 12, clock = ms => (ms ? formatOf(h12 ? "en-US" : "en-GB", { hour: "numeric", minute: "2-digit", hourCycle: h12 ? "h12" : "h23", timeZone: zone }).format(new Date(ms)) : "–"), hour = ms => (h12 ? formatOf("en-US", { hour: "numeric", hour12: true, timeZone: zone }).format(new Date(ms)).replace(/\s/, "") : clock(ms));
  const at = w.hours.filter(h => h[0] <= now).pop() ?? w.hours[0], fresh = now - w.at < 3600000 || !at, temp = fresh ? w.temp : at[1], code = fresh ? w.code : at[2], day = fresh ? w.day : at[3] === 1;
  const today = w.days.filter(d => d[0] <= now).pop() ?? w.days[0], days = w.days.filter(d => d[0] >= today[0]).slice(0, 7), span = s => { const n = Math.round(s / 60); return Math.floor(n / 60) + " ч " + n % 60 + " мин"; }, times = moonTimes(today[0], w), next = nextMoonPhases(now, 4).find(p => p.name === "Полнолуние" || p.name === "Новолуние");
  const metric = ctx.units.system === "metric", sun = today[7] > 60 && today[7] < 86340, date = d => formatOf("ru", { day: "numeric", month: "short", timeZone: zone }).format(new Date(d)).replace(".", "");
  return { ...base, kind: skyKind(code, day), word: word(code), temp: deg(temp) + (F ? "F" : "C"), short: deg(temp), raw: [temp, today[2], today[1]], feels: deg(w.feels), hi: deg(today[1]), lo: deg(today[2]), damp: pct(w.damp), rain: pct(today[4]), time: clock(w.at),
    wind: typeof w.wind === "number" ? Math.round(metric ? w.wind : w.wind * 2.23694) + (metric ? " м/с " : " миль/ч ") + (typeof w.from === "number" ? COMPASS[Math.round(w.from / 45) % 8] : "") : "–",
    rise: sun ? clock(today[5]) : "–", set: sun ? clock(today[6]) : "–", light: span(today[7]), dark: span(86400 - Math.round(today[7] / 60) * 60), age: moonAge(now).toFixed(1).replace(".", ",") + " дн.", moonrise: clock(times.rise), moonset: clock(times.set), next: { name: next.name, day: date(next.at) },
    days: days.map(d => { const p = partsOf(dayOf(d[0] + 43200000, zone)); return { name: ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"][p.weekday] + " " + p.n, code: d[3], hi: deg(d[1]), lo: deg(d[2]), rain: pct(d[4]) }; }),
    hours: w.hours.filter(h => h[0] > now - 3600000).slice(0, 7).map(h => ({ name: hour(h[0]), code: h[2], day: h[3] === 1, temp: deg(h[1]), rain: pct(h[4]) })) };
}
