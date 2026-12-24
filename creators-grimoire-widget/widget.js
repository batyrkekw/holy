// The Creator's Grimoire: статистика TikTok, которую человек присылает в чат. Данные приходят в data.json.
// Название видео в data.json: до 32 знаков, без хэштегов. Неизвестное число: null, на виджете N/A. history: до 30 записей.
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { textAlign: "leading", maxWidth: "infinity", frameAlign: "leading" };
const GROUND = "#0E0B10", INK = "#E8DFCF", SOFT = "#E8DFCFB3", GOLD = "#D3A94F", EMBER = "#E8806A", MOON = "#8E2F2A", STONE = "#5F545C", LIT = "#85777E", RUBBLE = "#352D35";
const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const second = (s, font = 13, o = {}) => t(s, font, "regular", { color: SOFT, ...o });

// Пиксельный шрифт 5 x 7: ряд пикселей на символ в base 32. Одна надпись = один Dots.
const GLYPHS = { A: "ehhvhhh", B: "uhhuhhu", C: "ehggghe", E: "vgguggv", G: "ehgnhhe", H: "hhhvhhh", I: "e44444e", K: "hikokih", M: "hrllhhh", N: "hhpljhh", O: "ehhhhhe", R: "uhhukih", S: "fgge11u", T: "v444444",
  0: "ehhhhhe", 1: "4c4444e", 2: "eh168gv", 3: "u11e11u", 4: "26aiv22", 5: "vgu11he", 6: "68guhhe", 7: "v124888", 8: "ehhehhe", 9: "ehhf12c", ".": "00000cc", "/": "11248gg", "'": "c480000" };
const glyph = c => {
  const rows = [...(GLYPHS[c] || "0000000")].map(r => parseInt(r, 32)), mask = rows.reduce((a, b) => a | b, 0), on = [0, 1, 2, 3, 4].filter(i => mask & (16 >> i));
  return on.length ? { rows, from: on[0], size: on[on.length - 1] - on[0] + 1 } : { rows, from: 0, size: 2 };
};
// Пиксельная картинка. Один Dots рисует верно не больше 100 столбцов, поэтому широкая складывается из частей.
const raster = (data, columns, cell, props) => {
  const rows = data.length / columns, part = (from, n, o) => Dots({ data: columns === n ? data : Array.from({ length: rows * n }, (_, i) => data[Math.floor(i / n) * columns + from + i % n]), columns: n, gap: 0, shape: "square", empty: "clear", width: n * cell, height: rows * cell, ...o });
  if (columns <= 90) return part(0, columns, props);
  const half = Math.ceil(columns / 2);
  return HStack({ spacing: 0, width: columns * cell, height: rows * cell, ...props }, part(0, half), part(half, columns - half));
};
const pixelCols = s => [...s].reduce((n, c) => n + glyph(c).size + 1, -1);
const pixelText = (s, cell, color, label, low = color) => {
  const columns = pixelCols(s), data = Array(columns * 7).fill(null);
  let x = 0;
  for (const c of s) {
    const g = glyph(c);
    g.rows.forEach((row, y) => { for (let i = 0; i < g.size; i++) if (row & (16 >> (i + g.from))) data[y * columns + x + i] = y > 3 ? low : color; });
    x += g.size + 1;
  }
  return raster(data, columns, cell, { label, accentable: true });
};

const num = v => (typeof v === "number" && isFinite(v) && v >= 0 ? Math.round(v) : null);
const text = v => (typeof v === "string" ? v.trim() : "");
const full = n => (n === null ? "N/A" : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " "));
const short = n => {
  if (n === null) return "N/A";
  if (n < 10000) return full(n);
  const [size, unit] = n >= 1e9 ? [1e9, "B"] : n >= 1e6 ? [1e6, "M"] : [1e3, "K"], tenths = Math.floor(n / (size / 10));
  return (tenths < 1000 && tenths % 10 ? (tenths / 10).toFixed(1) : Math.floor(tenths / 10)) + unit;
};
const tiny = n => (n === null || n < 1000 ? short(n) : n < 10000 ? Math.floor(n / 100) / 10 + "K" : n < 1e6 ? Math.floor(n / 1000) + "K" : short(n));
const gain = p => (p.now === null || p.was === null ? null : p.now - p.was);
const sayGain = d => (d === 0 ? "±0" : (d > 0 ? "+" : "−") + tiny(Math.abs(d)));
const gainText = (p, font = 13, o = {}) => { const d = gain(p); return d === null ? null : t(sayGain(d), font, "semibold", { color: d < 0 ? EMBER : d ? GOLD : SOFT, ...o }); };
const pair = v => ({ now: num(v?.now), was: num(v?.was) });
const stamp = (at, ctx, time) => new Intl.DateTimeFormat("ru-RU", { timeZone: ctx.timeZone, day: "2-digit", month: "2-digit", ...(time ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}) }).format(new Date(at)).replace(",", "");
const updated = (s, ctx, time) => (s.at ? "обн. " + stamp(s.at, ctx, time) : "ждёт данных");
const clipDay = day => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day); return m ? m[3] + "." + m[2] + "." + m[1].slice(2) : "N/A"; };

// Руины: каждая башня = видео, высота = просмотры, золотая = новейшее. Пустые места лежат обломками.
const skyline = (w, h, cell, clips, slots) => {
  const cols = Math.floor(w / cell), rows = Math.floor(h / cell), data = Array(cols * rows).fill(null);
  const set = (x, y, c) => { if (x >= 0 && x < cols && y >= 0 && y < rows) data[y * cols + x] = c; };
  const r = Math.min(9, Math.floor(rows / 2) - 1), mx = Math.round(cols * 0.36), my = r;
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + 1) set(mx + x, my + y, MOON);
  const shown = clips.slice(0, slots).reverse(), top = Math.max(1, ...shown.map(c => c.views.now ?? 0)), pitch = cols / slots, tw = Math.max(3, Math.floor(pitch) - 2);
  for (let i = 0; i < slots; i++) {
    const clip = shown[i - (slots - shown.length)], x0 = Math.round(i * pitch + 1), views = clip ? clip.views.now : null, last = i === slots - 1;
    const th = views === null ? 2 : Math.max(2, Math.round(views / top * (rows - 1)));
    for (let x = 0; x < tw; x++) {
      const tall = views === null ? (x * 7 + i * 3) % 4 : th - (th > 4 && x % 2 ? 1 : 0);
      for (let y = 0; y < tall; y++) set(x0 + x, rows - 1 - y, views === null ? RUBBLE : last ? GOLD : x === 0 ? LIT : STONE);
    }
    if (th > 9 && tw > 4) for (let y = 0; y < 4; y++) for (let x = tw - 3 >> 1; x < tw - (tw - 3 >> 1); x++) if (y < 3 || Math.abs(x - (tw - 1) / 2) < 1) set(x0 + x, rows - 5 - (th - 9 >> 1) - y, null);
  }
  return raster(data, cols, cell, { label: "Просмотры последних видео" });
};

const hero = (s, room, cell = 3) => {
  const n = s.followers.now, long = full(n), say = pixelCols(long) * cell <= room ? long : short(n);
  return pixelText(say, cell, INK, "Followers");
};
const TITLE = pixelText("THE CREATOR'S GRIMOIRE", 2, GOLD, "The Creator's Grimoire", "#A8823A");
const END = { frameAlign: "trailing", textAlign: "trailing" };
const fact = (name, p) => HStack({ spacing: 4, height: 16 }, second(name, 13, LEFT), gainText(p, 13, { width: 40, ...END }) ?? second("+0", 13, { width: 40, hidden: true }), t(tiny(p.now), 13, "semibold", { width: 40, ...END }));
const summary = (s, w, h = 60) => HStack({ spacing: 14, align: "top", height: h },
  VStack({ align: "leading", spacing: 0, width: 112, height: h }, HStack({ spacing: 4 }, second("Followers", 13, LEFT), gainText(s.followers)), Spacer({ minLength: 0 }), hero(s, 112), Spacer({ minLength: 0 })),
  VStack({ spacing: h > 50 ? 6 : 8, width: w - 126, height: h }, fact("Total Likes", s.likes), fact("Following", s.following), h > 50 ? fact("Total Videos", s.videos) : null));

const KINDS = { views: ["eye", "Views"], likes: ["heart", "Likes"], comments: ["chat", "Comments"], shares: ["share", "Shares"] };
const mark = (c, key, o = {}, ...more) => HStack({ spacing: 4, frameAlign: "leading", ...o }, Icon(KINDS[key][0], { font: 17, color: SOFT, label: KINDS[key][1] }), t((key === "views" ? short : tiny)(c[key].now), 13, "semibold", { color: key === "views" ? GOLD : INK, fixedSize: true }), more);
const views = c => mark(c, "views", LEFT, gainText(c.views, 13, { fixedSize: true }));
const REST = ["likes", "comments", "shares"];
const open = (c, h, spacing, ...kids) => { const row = VStack({ align: "leading", spacing, height: h, ...LEFT }, kids); return c.url ? Link(c.url, { height: h, ...LEFT }, row) : row; };
const clipRow = (c, h) => open(c, h, 3, HStack({ spacing: 8 }, t(c.title, 13, "semibold", LEFT), second(clipDay(c.day), 13, { width: 60, frameAlign: "leading", monospacedDigit: true })), HStack({ spacing: 0 }, views(c), REST.map(k => mark(c, k, { width: 58 }))));
const list = (title, h, s, row, o = {}) => List({ id: "clips", spacing: 0 }, Header({ height: 32, ...o }, t(title, 13, "semibold", { minScale: 0.8, ...LEFT })), s.clips.map(c => row(c, h)));

// Первый день: что нужно, чтобы страницы заполнились.
const STEPS = [["user", "Скриншот профиля", "Followers, Following, Total Likes"], ["eye", "Скриншоты видео", "Views, Likes, Comments, Shares"], ["chat", "В чат с Claude", "Цифры появятся здесь"]];
const steps = (h, title) => VStack({ align: "leading", spacing: 0, ...LEFT }, t(title, 13, "semibold", { height: 32 }), STEPS.map(([icon, a, b]) => HStack({ spacing: 12, height: h, ...LEFT },
  Icon(icon, { font: 28, color: GOLD, width: 36 }), VStack({ align: "leading", spacing: 4, ...LEFT }, t(a, 13, "semibold"), second(b, 13)))));

// Летопись подписчиков: точка на каждое обновление.
const chronicle = (s, h) => VStack({ align: "leading", spacing: 6, ...LEFT },
  HStack({ spacing: 8 }, t("Летопись Followers", 13, "semibold", LEFT), s.series.length > 1 ? second(s.from + " – " + s.to, 13, { fixedSize: true }) : null),
  s.series.length > 1
    ? Chart({ type: "line", data: s.series, color: GOLD, lineWidth: 2.5, mark: { at: -1, dot: 8 }, xAxis: false, yAxis: false, maxWidth: "infinity", height: h })
    : second("Линия начнётся со второго обновления", 13, { height: h, frameAlign: "topLeading", ...LEFT }));

widget = {
  layout: 2,
  initialState: { at: 0, followers: { now: null, was: null }, following: { now: null, was: null }, likes: { now: null, was: null }, videos: { now: null, was: null }, clips: [], series: [], from: "", to: "", back: false },
  refreshMinutes: 60,
  async load(ctx) {
    const d = storage.get("data", null), at = Date.parse(text(d?.at)), s = ctx.state;
    s.at = isNaN(at) || d?.empty === true ? 0 : at;
    for (const key of ["followers", "following", "likes", "videos"]) s[key] = pair(d?.[key]);
    s.clips = (Array.isArray(d?.clips) ? d.clips : []).filter(c => c && typeof c === "object").slice(0, 20).map(c => ({
      title: text(c.title) || "Без описания", day: text(c.day), url: /^https:\/\/(www\.)?tiktok\.com\/\S+$/.test(text(c.url)) ? text(c.url) : "",
      views: pair(c.views), likes: pair(c.likes), comments: pair(c.comments), shares: pair(c.shares) })).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
    const log = (Array.isArray(d?.history) ? d.history : []).filter(p => num(p?.followers) !== null && !isNaN(Date.parse(text(p.at)))).slice(-30);
    s.series = log.map(p => num(p.followers));
    [s.from, s.to] = log.length ? [log[0], log[log.length - 1]].map(p => stamp(Date.parse(p.at), ctx)) : ["", ""];
  },
  actions: { async flip(ctx) { ctx.state.back = !ctx.state.back; } },
  leftOut: { medium: ["flip"], large: ["flip"], extraLarge: ["flip"] },
  render(ctx) {
    const { state: s, family: f, width: W, height: H } = ctx, w = W - 40, full4 = { containerBackground: { linear: [GROUND, GROUND] }, tint: GOLD, color: INK, lineGap: 3, ...FULL };
    const page = (...kids) => VStack({ ...full4, padding: 4, spacing: 0, align: "leading" }, kids), some = s.clips.length > 0;

    if (f === "small") {
      const turn = some ? Button({ action: "flip" }, Icon(s.back ? "users" : "eye", { font: 17, color: SOFT, label: s.back ? "Аккаунт" : "Последние видео", width: 32, height: 32, frameAlign: "topTrailing" })) : null;
      if (s.back && some) return ZStack({ ...full4, padding: 4, align: "topTrailing" }, list("Видео", H - 72, s, (c, h) => VStack({ align: "leading", spacing: 0, height: h, ...LEFT }, t(c.title, 13, "semibold", { lineLimit: 3, minScale: 0.85, ...LEFT }), Spacer(), views(c)), { padding: { trailing: 32 } }), turn);
      return ZStack({ ...full4, fullBleed: true, padding: 0, align: "bottom" }, VStack({ padding: { bottom: 14 } }, skyline(w, 33, 3, s.clips, 6)),
        ZStack({ align: "topTrailing", padding: 20, ...FULL }, VStack({ align: "leading", spacing: 0, ...FULL, frameAlign: "topLeading" }, second("Followers"), VStack({ padding: { top: 6, bottom: 10 } }, hero(s, w)),
          HStack({ spacing: 6 }, second("Total Likes"), t(short(s.likes.now), 13, "semibold")), second(updated(s, ctx), 13, { padding: { top: 6 } })), turn));
    }

    if (f === "medium") {
      const a = 100, b = w - a - 16;
      return HStack({ ...full4, padding: 4, spacing: 16, align: "top" },
        VStack({ align: "leading", spacing: 0, width: a, height: H - 40 }, HStack({ spacing: 4 }, second("Followers", 13, LEFT)), VStack({ padding: { top: 6, bottom: 6 } }, hero(s, a)), gainText(s.followers), Spacer(), skyline(a, 28, 2, s.clips, 6),
          second(updated(s, ctx), 13, { padding: { top: 6 } })),
        VStack({ width: b, height: H - 40 }, some ? list("Видео", H - 72, s, (c, h) => open(c, h, 0, t(c.title, 13, "semibold", { lineLimit: 2, ...LEFT }), Spacer(), HStack({ spacing: 4 }, views(c), second(clipDay(c.day).slice(0, 5), 13, { width: 40, frameAlign: "trailing" })), HStack({ spacing: 0 }, REST.map(k => mark(c, k, LEFT)))))
          : VStack({ align: "leading", spacing: 6, ...FULL, frameAlign: "topLeading" }, t(STEPS[0][1], 15, "semibold"), second("Followers, Following, Total Likes", 13, { lineLimit: 2, ...LEFT }), Spacer(), t(STEPS[2][1], 15, "semibold"), second(STEPS[2][2], 13))));
    }

    const news = "Видео, " + updated(s, ctx, true);
    if (f === "large") {
      const room = H - 40 - 86 - 32, stock = s.videos.now === null ? news : short(s.videos.now) + " видео, " + updated(s, ctx, true);
      return page(TITLE, VStack({ padding: { top: 6, bottom: 4 } }, summary(s, w, 40)), skyline(w, 22, 2, s.clips, 8), some ? list(stock, room / 4, s, clipRow) : steps(room / 3, "Total Videos " + short(s.videos.now)));
    }
    if (f === "extraLarge") {
      const room = H - 40 - 14 - 12 - 60 - 8 - 60 - 32 - 78;
      return page(TITLE, VStack({ padding: { top: 12, bottom: 8 } }, summary(s, w)), skyline(w, 60, 4, s.clips, 8), some ? VStack({ height: room + 32 }, list(news, room / 5, s, clipRow)) : steps(room / 3, "Первая запись"), VStack({ padding: { top: 8 } }, chronicle(s, 48)));
    }
    const half = (w - 32) / 2;
    return HStack({ ...full4, padding: 4, spacing: 32, align: "top" },
      VStack({ align: "leading", spacing: 0, width: half, height: H - 40 }, TITLE, VStack({ padding: { top: 16 } }, summary(s, half)), Spacer(), skyline(half, 100, 5, s.clips, 8), Spacer(), chronicle(s, 72)),
      VStack({ width: half, height: H - 40 }, some ? list(news, (H - 72) / 5, s, clipRow) : steps((H - 72) / 3, "Первая запись")));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => VStack({ spacing: 1 }, Icon("users", { font: 15, label: "Followers" }), Text(short(ctx.state.followers.now), { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6 })),
    rectangular: ctx => { const { followers, likes } = ctx.state, d = gain(followers); return VStack({ align: "leading", spacing: 0, ...LEFT }, Text("Followers", { font: 15, weight: "semibold", lineLimit: 1 }), Text(short(followers.now) + (d === null ? "" : "  " + sayGain(d)), { font: 15, lineLimit: 1 }), Text("Likes " + short(likes.now), { font: 15, lineLimit: 1, color: "secondary" })); },
    inline: ctx => Text(short(ctx.state.followers.now) + " followers"),
  },
};
