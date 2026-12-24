// A pixel bonfire that burns for the 5 hours of a Claude window, from the tap that lights it.
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const DAY = 86400000, HOUR = 3600000, SPAN = 5 * HOUR;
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
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const daysFrom = (first, n) => Array.from({ length: n }, (_, i) => first + i);
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });
const F35 = { 0: "75557", 1: "26227", 2: "71747", 3: "71717", 4: "55711", 5: "74717", 6: "74757", 7: "71111", 8: "75757", 9: "75717", ":": "02020", "-": "00700" };

const GROUND = "#120A0E", INK = "#F3E3C3", GRAY = "#F3E3C3B3", FLAME = "#FF9A3C";
const HEAT = ["#8E1B1B", "#E0502A", FLAME, "#FFE3A0"];

// Chunky 3 x 5 digits as one Dots, h points tall.
const digits = (text, h, label) => {
  const cs = text.split("").map(c => F35[c] || "00000"), columns = cs.length * 4 - 1, data = [];
  for (let y = 0; y < 5; y++) for (let x = 0; x < columns; x++) data.push(x % 4 < 3 && (+cs[Math.floor(x / 4)][y] >> (2 - x % 4) & 1) ? INK : null);
  return Dots({ data, columns, gap: 0, shape: "square", empty: "clear", width: h / 5 * columns, height: h, label, accentable: true });
};

// The fire: 19 x 23 cells. Its height is the hours left, 5 to 1; at 0 a dark shape of it stands over the embers.
const COLS = 19, ROWS = 23;
const inFlame = (x, y, height, shrink) => [[0, 1, 5.6], [-4.2, .62, 2.9], [4.4, .74, 2.9]].some(([dx, tall, wide]) => {
  const t = (ROWS - 3 - y) / (height * tall * shrink);
  return t >= 0 && t < 1 && Math.abs(x - 9 - dx - Math.sin(t * 4 + dx) * .9) < wide * (.55 + height / 42) * shrink * Math.sin(Math.PI * (.34 + .66 * t));
});
const fire = (level, px) => {
  const height = 5 + (level || 5) * 3, data = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const log = y === ROWS - 1 ? Math.abs(x - 9) < 9 && x % 5 !== 4 : y === ROWS - 2 ? Math.abs(x - 9) < 7 : y === ROWS - 3 && Math.abs(x - 9) < 4;
    const heat = [1, .76, .54, .32].filter(s => inFlame(x, y, height, s)).length;
    const spark = level > 1 && [[2, 7], [15, 4], [17, 10], [4, 2]].some(([sx, sy]) => x === sx && y === sy + (5 - level) * 2);
    const ember = !level && log && (x * 7 + y * 3) % 5 === 0;
    data.push(heat && level ? HEAT[heat - 1] : spark ? HEAT[1] : ember ? "#A8332A" : log ? (x + y) % 3 ? "#5A372A" : "#7A4C36" : heat ? "#4A1D27" : null);
  }
  return Dots({ data, columns: COLS, gap: 0, shape: "square", empty: "clear", width: COLS * px, height: ROWS * px, label: level ? "Костёр горит" : "Костёр погас" });
};

// The ruined castle and the moon far behind, in one faint tone.
const SKYLINE = [5, 5, 9, 8, 9, 5, 4, 4, 5, 4, 12, 11, 12, 11, 12, 6, 5, 5, 3, 3, 2, 3, 6, 7, 8, 7, 4, 4, 3, 2];
const castle = ctx => {
  const small = ctx.family === "small", cols = Math.round(ctx.width / ({ small: 7, medium: 7, large: 9, extraWide: 12.5 }[ctx.family] ?? 10.5));
  const px = ctx.width / cols, rows = Math.floor(ctx.height / px), data = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const wall = rows - y <= SKYLINE[(x + 27) % SKYLINE.length], moon = small ? Math.hypot(x - cols + 3.5, y - 3.5) < 2 : Math.hypot(x - (ctx.family === "extraWide" ? 28 : cols) + 6, y - 5) < 3.6;
    data.push(wall ? "#3A1A2699" : moon ? "#C2303A73" : null);
  }
  return VStack({ ...FULL, spacing: 0 }, Spacer({ minLength: 0 }), Dots({ data, columns: cols, gap: 0, shape: "square", empty: "clear", width: ctx.width, height: rows * px }));
};

const t = (s, font, weight = "regular", o = {}) => Text(s, { font, weight, color: INK, lineLimit: 1, ...o });
const clock = (ms, ctx) => {
  const p = {};
  for (const { type, value } of formatOf("en-GB", { timeZone: ctx.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms))) p[type] = value;
  return p.hour + ":" + p.minute;
};
const look = ctx => {
  const start = ctx.state.fires[ctx.state.fires.length - 1] ?? 0, end = start + SPAN, on = ctx.now < end;
  return { start, end, on, level: on ? Math.min(5, Math.max(1, Math.ceil((end - ctx.now) / HOUR))) : 0 };
};

const key = (on, o = {}, words = true) => Button({ action: on ? "douse" : "light", label: on ? "Погасить" : "Зажечь" },
  HStack({ spacing: 6, height: 36, padding: { horizontal: words ? 14 : 0 }, background: on ? "#5A3340" : FLAME, cornerRadius: 4, ...o },
    Icon(on ? "drop" : "fire", { font: 17, style: "fill", color: on ? INK : GROUND }),
    words ? t(on ? "Погасить" : "Зажечь", 15, "semibold", { color: on ? INK : GROUND, padding: { trailing: 4 } }) : null));

const left = (ctx, font, waits, out) => {
  const { start, end, on } = look(ctx);
  return on ? Text({ timerInterval: [start, end], countsDown: true, font, weight: "semibold", color: INK, monospacedDigit: true, lineLimit: 1, maxWidth: "infinity", frameAlign: "leading" })
    : t(start ? out : waits, font, "semibold");
};
const time = (ctx, h) => { const { end, on } = look(ctx); return on ? digits(clock(end, ctx), h, "До " + clock(end, ctx)) : digits("5:00", h, "5 часов"); };
const words = (ctx, h) => {
  const { on } = look(ctx);
  return VStack({ align: "leading", spacing: 6 }, t(on ? "Окно Claude горит до" : "Окно Claude", 15, "regular", { color: GRAY }), time(ctx, h),
    HStack({ spacing: 4 }, on ? t("Ещё", 15, "regular", { color: GRAY }) : null, left(ctx, 15, "Костёр ждёт", "Костёр погас")));
};

const week = ctx => {
  const today = dayOf(ctx.now, ctx.timeZone), days = ctx.state.fires.map(f => dayOf(f, ctx.timeZone));
  const countOn = day => Math.min(5, days.filter(d => d === day).length), rows = Math.max(2, ...daysFrom(today - 6, 7).map(countOn));
  return VStack({ align: "leading", spacing: 8, maxWidth: "infinity" }, t("Костры за неделю", 15, "semibold"),
    HStack({ spacing: 0, align: "bottom" }, daysFrom(today - 6, 7).map(day => {
      const n = countOn(day), name = sayDay(day, "ru", { weekday: "short" });
      return VStack({ spacing: 4, maxWidth: "infinity" },
        Dots({ data: daysFrom(1, rows).reverse().map(i => (i <= n ? FLAME : i === 1 ? "#F3E3C333" : null)), columns: 1, gap: 0.15, shape: "square", empty: "clear", width: 11, height: 11 * rows, label: name + ": " + n }),
        t(name, 13, day === today ? "semibold" : "regular", { color: day === today ? INK : GRAY }));
    })));
};

const past = ctx => {
  const today = dayOf(ctx.now, ctx.timeZone);
  const row = f => {
    const day = dayOf(f, ctx.timeZone), name = day === today ? "Сегодня" : day === today - 1 ? "Вчера" : sayDay(day, "ru", { day: "numeric", month: "long" });
    return HStack({ id: String(f), height: 32, maxWidth: "infinity", spacing: 8 }, t(name, 15, "regular", { maxWidth: "infinity", frameAlign: "leading" }),
      t(clock(f, ctx) + " – " + clock(f + SPAN, ctx), 15, "semibold", { monospacedDigit: true }));
  };
  return List({ id: "past", spacing: 0 }, Header({ height: 32 }, t("Все костры", 15, "semibold", { maxWidth: "infinity", frameAlign: "leading", minScale: 0.8 })), ctx.state.fires.slice(-40).reverse().map(row));
};

widget = {
  layout: 2,
  initialState: { fires: [] },
  refreshMinutes: 720,
  actions: {
    light(ctx) { if (!look(ctx).on) ctx.state.fires = [...ctx.state.fires, ctx.now].slice(-60); },
    douse(ctx) { if (look(ctx).on) ctx.state.fires = ctx.state.fires.slice(0, -1); },
  },
  timeline(ctx) {
    const { start, end, on } = look(ctx);
    const hours = on ? [1, 2, 3, 4, 4.5, 5, 5.25].map(h => start + h * HOUR + 1000) : [end + HOUR / 4 + 1000];
    return [...hours.filter(at => at > ctx.now).map(at => ({ at, state: {} })), ...midnights(ctx.now)].sort((a, b) => a.at - b.at);
  },
  relevantNow(ctx) { const { end } = look(ctx); return ctx.now > end - HOUR / 2 && ctx.now < end + HOUR / 4; },
  render(ctx) {
    const f = ctx.family, { on, level } = look(ctx), lived = ctx.state.fires.length > 0;
    const page = body => ZStack({ fullBleed: true, padding: 0, ...FULL, containerBackground: { linear: [GROUND, GROUND] }, tint: FLAME, color: INK, lineGap: 3 }, castle(ctx), body);
    const gap = Spacer({ minLength: 0 }), col = { ...FULL, align: "leading", spacing: 0 };
    const hero = (h, px, height, button) => HStack({ height, maxWidth: "infinity", spacing: 0, align: "bottom" },
      VStack({ align: "leading", spacing: 0, maxHeight: "infinity" }, words(ctx, h), gap, button), gap, fire(level, px));
    if (f === "small") return page(VStack({ ...col, padding: 20 }, t(on ? "Окно Claude до" : "Окно Claude", 13, "regular", { color: GRAY }), Spacer({ minLength: 6 }), time(ctx, 25), gap,
      HStack({ height: 69, maxWidth: "infinity", spacing: 0, align: "bottom" },
        VStack({ align: "leading", spacing: 0, ...FULL }, left(ctx, 13, "Ждёт", "Погас"), gap, key(on, { width: 40, height: 40, margin: { leading: -4, bottom: -4 } }, false)), fire(level, 3))));
    if (f === "medium") return page(VStack({ ...col, padding: 20 }, hero(30, 5, 122, key(on, { margin: { leading: -4, bottom: -4 } }))));
    const wide = key(on, { height: 44, maxWidth: "infinity", margin: { horizontal: -4, bottom: -4 } });
    if (f === "large") return page(VStack({ ...col, padding: 20 }, lived ? hero(35, 6, 150) : hero(35, 5, 122), gap, lived ? week(ctx) : plan(3), gap, wide));
    if (f === "extraWide") return page(HStack({ ...FULL, padding: 20, spacing: 32 }, VStack(col, hero(45, 8, 250), gap, wide),
      lived ? VStack({ ...col, spacing: 16 }, week(ctx), past(ctx)) : VStack(col, gap, plan(4), gap)));
    return page(VStack({ ...col, padding: 20 }, lived ? (ctx.state.fires.length < 4 ? hero(35, 7, 175) : hero(35, 6, 150)) : hero(45, 8, 240), Spacer({ minLength: 14 }), lived ? week(ctx) : plan(5), lived ? VStack({ height: 10 }) : gap, lived ? past(ctx) : null, wide));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const { on, level } = look(ctx); return Gauge({ value: level, max: 5, valueLabel: on ? level + " ч" : "0 ч", label: "Окно Claude", style: "circularCapacity" }); },
    rectangular: ctx => {
      const { start, end, on } = look(ctx);
      return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
        HStack({ spacing: 4 }, Icon("fire", { font: 14, style: "fill" }), t("Окно Claude", 15, "semibold", { color: "primary" })),
        t(on ? "Горит до " + clock(end, ctx) : start ? "Костёр погас" : "Костёр ждёт", 15, "regular", { color: "secondary" }),
        on ? Progress({ timerInterval: [start, end] }) : Progress({ value: 0, total: 1 }));
    },
    inline: ctx => { const { end, on } = look(ctx); return Text(on ? "Claude до " + clock(end, ctx) : "Костёр Claude погас"); },
  },
  control: ctx => { const { end, on } = look(ctx); return { title: "Зажечь", value: on ? "До " + clock(end, ctx) : "Не горит", icon: "fire", action: "light" }; },
};

// Before the first fire: what each stage of it means.
const plan = px => VStack({ align: "leading", spacing: 12, maxWidth: "infinity", frameAlign: "leading" }, t("Как горит костёр", 15, "semibold"),
  HStack({ spacing: 0, align: "bottom" }, [5, 3, 1].map(level => VStack({ spacing: 8, maxWidth: "infinity" }, fire(level, px), t(level === 5 ? "5 часов" : level === 3 ? "3 часа" : "1 час", 13, "regular", { color: GRAY })))));
