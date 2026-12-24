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
const PAGE = P("#DECFA8", "#261C16"), INK = P("#2B1A14", "#EBDDBD"), FADED = P("#5E4430", "#C2B08E"), RED = P("#8A1A1E", "#F0796A"), TAB = P("#C6B07C", "#46362A"), TAB_ON = P("#7A1518", "#A3282C");
// The sky for each kind of weather: at the top and over the walls.
const SKIES = { clear: ["#3A1A20", "#8A3A2C"], clearNight: ["#12090F", "#6A1B22"], cloud: ["#242126", "#57504F"], cloudNight: ["#1B191E", "#423C3E"], rain: ["#151A22", "#3C4653"], snow: ["#2A303A", "#525B66"], storm: ["#0F0B18", "#3F2C4C"], fog: ["#35312F", "#5A534D"] };
const kindOf = c => (c <= 1 ? "clear" : c === 2 ? "partly" : c === 3 ? "cloud" : c <= 48 ? "fog" : c <= 57 ? "drizzle" : c <= 67 || (c >= 80 && c <= 82) ? "rain" : c <= 77 || c === 85 || c === 86 ? "snow" : "storm");
const skyKind = (c, day) => { const k = kindOf(c); return k === "clear" ? (day ? k : "clearNight") : k === "partly" || k === "cloud" ? (day ? "cloud" : "cloudNight") : k === "drizzle" ? "rain" : k; };
const WORDS = { 0: "Ясно", 1: "Почти ясно", 2: "Малооблачно", 3: "Пасмурно", 45: "Туман", 48: "Иней и туман", 51: "Слабая морось", 53: "Морось", 55: "Морось", 56: "Ледяная морось", 57: "Ледяная морось", 61: "Слабый дождь", 63: "Дождь", 65: "Сильный дождь", 66: "Ледяной дождь", 67: "Ледяной дождь", 71: "Слабый снег", 73: "Снег", 75: "Сильный снег", 77: "Снежная крупа", 80: "Ливень", 81: "Ливень", 82: "Сильный ливень", 85: "Снегопад", 86: "Снегопад", 95: "Гроза", 96: "Гроза, град", 99: "Гроза, град" };
const word = c => WORDS[c] ?? "Облачно";
const COMPASS = ["С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"];
// Pixel icons on a grid of 10 x 10. #: cloud, o: sun, moon or bolt, ~: rain or snow.
const CLOUD = "...###......#####....########.##########.########...........";
const GLYPHS = {
  clear: "....oo.....o......o....oooo.....oooooo..o.oooooo.oo.oooooo.o..oooooo.....oooo....o......o.....oo....", clearNight: "...ooo......oo.......oo........oo.......ooo.......ooo......o.ooo....oo.oooooooo...oooooo.....oo.....",
  partly: "......ooo......ooooo..##.ooooo.####.oooo.#####.oo.#######...####################.########...........", cloud: "..........." + CLOUD.slice(1, 60) + "..............................",
  rain: CLOUD + ".~..~..~..~..~..~.....~..~..~..~..~..~..", drizzle: CLOUD + "..~....~.......~.......~....~...........", snow: CLOUD + ".~...~.......~...~...~...~.......~...~..", storm: CLOUD + "....oo.......ooo.......oo.......o.......",
  fog: "...........########...........###.######..........####.#####...........########.....................",
};
const glyph = (c, day, size = 20) => { const k = kindOf(c), ink = { "#": FADED, o: RED, "~": INK, ".": null }; return Dots({ data: GLYPHS[k === "clear" && !day ? "clearNight" : k].slice(0, 100).padEnd(100, ".").split("").map(p => ink[p]), columns: 10, gap: 0, shape: "square", empty: "clear", width: size, height: size, label: word(c) }); };
// The blood moon in pixels: the lit side as it stands in the sky now, its seas darker, the rest a shade. Turned over south of the equator.
const SEAS = [[0.22, 0.5, 0.3], [-0.24, 0.46, 0.2], [-0.5, 0.14, 0.22], [-0.8, 0.26, 0.12], [0.62, 0.1, 0.3], [0.25, -0.36, 0.2]];
const moon = (x, y, d, n, turn, south, label) => { const a = turn * Math.PI / 180, data = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let u = (i + 0.5) / n * 2 - 1, v = 1 - (j + 0.5) / n * 2; if (south) { u = -u; v = -v; } const r = u * u + v * v; if (r > 1) { data.push(null); continue; }
    const light = u * Math.sin(a) - Math.sqrt(1 - r) * Math.cos(a), on = light > 0.1 || (light > -0.06 && (i + j) % 2 === 0), sea = SEAS.some(([p, q, s]) => (u + p) ** 2 + (v - q) ** 2 < s * s); data.push(on ? (sea ? "#B0302E" : BLOOD) : "#DB4A3E38"); }
  return box(x, y, d, d, Dots({ data, columns: n, gap: 0, shape: "square", empty: "clear", width: d, height: d, label, accentable: true })); };
// The weather in the sky, in pixels of 5 pt, between x0 and W. It stays clear of the words.
const weather = (kind, x0, y0, W, h, seed) => { const c = 5, cols = Math.floor((W - x0) / c), rows = Math.floor(h / c), r = dice(seed), data = new Array(cols * rows).fill(0), put = (x, y, v) => { if (x >= 0 && x < cols && y >= 0 && y < rows) data[y * cols + x] = v; }, n = cols * rows;
  if (kind.startsWith("clear")) for (let i = 0; i < n / 26; i++) put(Math.floor(r() * cols), Math.floor(r() * rows), 0.35 + r() * 0.6);
  if (kind.startsWith("cloud") || kind === "storm" || kind === "rain") for (let i = 0; i < 3; i++) { const x = Math.floor(r() * cols * 0.8), y = 1 + i * 3, w = 7 + Math.floor(r() * 7); for (let j = 0; j < w; j++) { put(x + j, y + 1, 0.3); if (j > 1 && j < w - 2) put(x + j, y, 0.38); } }
  if (kind === "rain" || kind === "storm") for (let i = 0; i < n / 16; i++) { const x = Math.floor(r() * cols), y = Math.floor(r() * rows); put(x, y, 0.5); put(x, y + 1, 0.3); }
  if (kind === "storm") [1, 0, -1, 0, 1, 0, -1, -1, -2].forEach((k, y) => { put(cols - 3 + k, y, GOLD); if (y % 4 === 3) put(cols - 4 + k, y, GOLD); });
  if (kind === "snow") for (let i = 0; i < n / 14; i++) put(Math.floor(r() * cols), Math.floor(r() * rows), 0.5 + r() * 0.5);
  if (kind === "fog") for (let y = 2; y < rows; y += 3) { const s = Math.floor(r() * 5); for (let x = s; x < cols - Math.floor(r() * 5); x++) put(x, y, 0.22); }
  return box(x0, y0, cols * c, rows * c, Dots({ data, columns: cols, gap: 0, shape: "square", color: ASH, empty: "clear", width: cols * c, height: rows * c })); };
// The castle: 1 outline of square steps, 4 pt each. A part is [cells, height, "wall" | "tower" | "spire"]. The windows are lit.
const castle = (W, H, base, parts) => { const c = 4, hs = parts.flatMap(([n, h, type]) => Array.from({ length: n }, (_, i) => h + (type === "spire" ? 2 * Math.min(i, n - 1 - i) : type === "tower" ? (i + 1) % 2 : i % 4 < 2 ? 1 : 0))), total = Math.ceil(W / c);
  while (hs.length < total) hs.push(hs.length % 4 < 2 ? 1 : 0);
  const d = [["M", 0, 1]], y = h => (base - h * c) / H; let last = null; hs.slice(0, total).forEach((h, i) => { if (h !== last) { if (last !== null) d.push(["L", i * c / W, y(last)]); d.push(["L", i * c / W, y(h)]); last = h; } }); d.push(["L", 1, y(last)], ["L", 1, 1], ["Z"]);
  const panes = []; let x = 0; for (const [n, h, type] of parts) { if (type !== "wall" && h > 4) { const a = (x + (n - 1) / 2) * c / W, b = (x + (n + 1) / 2) * c / W, t = y(h - 1.5), u = y(h - 3.5); panes.push(["M", a, t], ["L", b, t], ["L", b, u], ["L", a, u], ["Z"]); } x += n; }
  return [draw(d, W, H, { fill: WALL }), panes.length ? draw(panes, W, H, { fill: GOLD }) : null]; };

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
  timeline(ctx) { const next = Math.ceil((ctx.now + 1000) / 3600000) * 3600000; return Array.from({ length: 5 }, (_, i) => ({ at: next + i * 3600000, state: {} })); },
  render(ctx) {
    const v = view(ctx), f = ctx.family, W = ctx.width, H = ctx.height, wide = f === "extraWide", SW = wide ? Math.round(W / 2) : W, sky = SKIES[v.kind], big = f !== "small" && f !== "medium";
    const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: BONE, lineLimit: 1, ...o }), ash = (s, o = {}) => t(s, 13, "regular", { color: ASH, ...o });
    const root = { containerBackground: { linear: big ? [sky[0], sky[1], sky[1]] : sky }, tint: GOLD, color: BONE, design: "serif", fullBleed: true, padding: 0, align: "topLeading", ...FULL, frameAlign: "topLeading" };
    const wall = f === "small" ? 150 : f === "medium" ? 102 : wide ? H - 86 : f === "extraLarge" ? 152 : 134, sheet = wide ? H : wall + 52;   // where the castle's wall and the page start
    const scene = f === "small" ? [weather(v.kind, 112, 40, W, 40, 11), moon(104, 111, 42, 14, v.turn, v.south, "Луна"), castle(W, H, wall, [[3, 0, "wall"], [5, 3, "spire"], [3, 1, "wall"], [7, 1, "tower"], [40, 0, "wall"]])]
      : f === "medium" ? [weather(v.kind, 164, 44, W, 50, 11), moon(W - 102, 40, 66, 18, v.turn, v.south, "Луна"), castle(W, H, wall, [[40, 0, "wall"], [5, 5, "spire"], [3, 2, "wall"], [7, 7, "spire"], [3, 2, "wall"], [5, 4, "tower"], [40, 0, "wall"]])]
      : [weather(v.kind, 190, 48, SW, wall - 56, 11), moon(SW - (wide ? 150 : 108), wide ? 64 : 44, wide ? 120 : 84, 22, v.turn, v.south, "Луна"), castle(SW, wide ? H : sheet, wall, [[44, 0, "wall"], [5, 6, "spire"], [3, 3, "wall"], [9, 9, "spire"], [3, 3, "wall"], [6, 5, "tower"], [60, 0, "wall"]])];
    const again = Button({ action: "refresh" }, HStack({ spacing: 0, height: 32, align: "top" }, v.time ? ash(v.time, { padding: { top: 2 } }) : null, Icon("arrow-clockwise", { label: "Обновить", font: 17, color: ASH, width: 32, height: 32, frameAlign: "topTrailing" })));
    if (!v.w) return ZStack(root, scene, VStack({ align: "leading", spacing: 6, padding: 20, ...FULL, frameAlign: "topLeading" }, HStack({ align: "top", ...LEFT }, t("Погода", 15), Spacer({ minLength: 0 }), f === "small" ? null : again), t(v.err, f === "small" ? 17 : 20, "bold", { lineLimit: 2 })));
    const fact = (icon, label, s) => HStack({ spacing: 4 }, Icon(icon, { font: 17, style: "fill", color: GOLD, label }), t(s, 13, "semibold", { monospacedDigit: true }));
    const [city, land] = ctx.state.place.split(", "), named = (s, w, font) => t(s, font, "regular", { color: ASH, minScale: 0.7, width: w, frameAlign: "leading" });
    const now = VStack({ align: "leading", spacing: big ? 2 : 0 }, f === "small" ? [named(city, 122, 13), land ? named(land, 122, 13) : null] : named(ctx.state.place, 202, 15), HStack({ align: "baseline", spacing: 8 }, t(v.temp, 34, "bold", { contentTransition: "numericText", accentable: true }), big ? t(v.lo + "…" + v.hi, 15, "regular", { color: ASH }) : null), t(v.word, 15, "semibold", { minScale: 0.8, width: f === "small" ? 122 : 142, frameAlign: "leading" }));
    const facts = HStack({ spacing: 0, maxWidth: "infinity" }, fact("drop", "Влажность", v.damp), Spacer({ minLength: 0 }), fact("wind", "Ветер", v.wind), Spacer({ minLength: 0 }), fact("umbrella", "Вероятность осадков", v.rain));
    if (f === "small") return ZStack(root, scene, VStack({ align: "leading", spacing: 0, padding: 20, ...FULL, frameAlign: "topLeading" }, now));
    if (f === "medium") return ZStack(root, scene, VStack({ align: "leading", spacing: 0, padding: 20, ...FULL }, HStack({ align: "top", spacing: 0, height: 80, ...LEFT }, now, Spacer({ minLength: 0 }), again), Spacer({ minLength: 0 }), VStack({ align: "leading", spacing: 4, ...LEFT }, facts, ash(v.phase + ", освещена на " + v.lit))));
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
    const page = VStack({ spacing: 0, align: "leading", padding: { horizontal: 20, top: wide ? 20 : f === "large" ? 8 : 16, bottom: 20 }, width: wide ? W - SW : W, height: PH },
      f === "large" ? [HStack({ spacing: 8, margin: { horizontal: -4 }, maxWidth: "infinity" }, tab("days", "Дни", isDays ? "Дни, выбрано" : "Дни", isDays), tab("hours", "Часы", isHours ? "Часы, выбрано" : "Часы", isHours), tab("lore", "Небо", isLore ? "Небо, выбрано" : "Небо", isLore)), Spacer({ minLength: 0 }), VStack({ height: 104, maxWidth: "infinity" }, isHours ? hours : isLore ? lore : days)]
        : [days, Spacer({ minLength: 0 }), rule, Spacer({ minLength: 0 }), hours, Spacer({ minLength: 0 }), rule, Spacer({ minLength: 0 }), lore]);
    return ZStack(root, scene, box(wide ? SW : 0, wide ? 0 : sheet, wide ? W - SW : W, PH, Rectangle({ fill: PAGE, width: wide ? W - SW : W, height: PH }), page), box(0, 0, SW, sheet, words));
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
