// THE LAST MELODY. Мини-плеер к Яндекс Музыке: картинка, трек, стрелки и запуск. Звук играет в самом приложении Яндекс Музыка.
// Картинки: рыцарь владельца и свой 3D-рендер в духе PS1 (art/build.cjs), взяты из репозитория по адресу коммита.
const ART = "https://raw.githubusercontent.com/batyrkekw/SANA/b2923bad65c4b04c6dd9f4ccc9bebf1916a6d34f/last-melody-widget/img/";

const SITE = "https://music.yandex.ru/";
const BG = "#060606", STONE = "#1D1B20", EDGE = "#4A4030", BLOOD = "#5E151C", GOLD = "#A58B58", IVORY = "#D9D0B8", ASH = "#9C9484";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
// Фон: картинка владельца, остальные на выбор в настройках.
const BACKS = { "Рыцарь в цветах": "knight", "Собор": "melody", "Костёр": "bonfire", "Замок": "kingdom", "Подземелье": "dungeon", "Владыка": "boss", "Дождь": "melancholy", "Дорога": "exploration", "Бездна": "abyss", "Лютня": "relic", "Архив": "archive" };
const backOf = ctx => { const name = settingsOf(ctx).option; return BACKS[name] ? [BACKS[name], name] : ["knight", "Рыцарь в цветах"]; };

// Открытый чарт Apple: только названия и исполнители. Казахстан по часовому поясу, иначе Россия.
const KZ = ["Almaty", "Qyzylorda", "Aqtobe", "Aqtau", "Atyrau", "Oral", "Qostanay"];
const chartOf = ctx => "https://rss.marketingtools.apple.com/api/v2/" + (KZ.some(z => ctx.timeZone === "Asia/" + z) ? "kz" : "ru") + "/music/most-played/10/songs.json";
const short = name => name.replace(/\s*[([].*$/, "").trim() || name;
const artist = name => { const all = name.split(/, | & /); return name.length > 18 && all.length > 1 ? all[0] + " и др." : name; };
// Свои треки из настройки «Текст» («Название — Исполнитель; ...») стоят перед чартом.
const listOf = ctx => [
  ...String(settingsOf(ctx).text ?? "").split(";").map(x => x.trim()).filter(Boolean).map(x => { const [name, ...by] = x.split(/\s+[—–-]\s+/); return { id: "own:" + x, name, by: by.join(" - ") || "Мой трек", q: x.replace(/\s+[—–-]\s+/, " ") }; }),
  ...(ctx.state.tracks ?? []).map(x => ({ ...x, q: x.by + " " + x.name })),
];
const indexOf = (ctx, list) => Math.max(0, list.findIndex(x => x.id === ctx.state.at));

const t = (s, size, weight, color, o = {}) => Text(s, { font: size, weight, color, lineLimit: 1, minScale: 0.7, ...o });
const picture = (name, w, h, label) => Image(ART + name + ".png", { mode: "fill", media: true, width: w, height: h, label });
const box = { cornerRadius: 3, border: { color: EDGE, width: 1 } };
const step = (by, now, h) => Button({ action: "go", args: { to: by > 0 ? now.next : now.prev }, hidden: !now.track }, Icon(by > 0 ? "skip-forward" : "skip-back", { label: (by > 0 ? "Следующий трек" : "Предыдущий трек") + (now.track ? ", сейчас " + now.name : ""), style: "fill", font: 17, color: IVORY, width: h + 12, height: h, background: STONE, ...box }));
const play = (now, h, word) => Link(now.url, HStack({ spacing: 8, height: h, maxWidth: "infinity", background: BLOOD, ...box, border: { color: GOLD, width: 1 } },
  Icon("play", { label: "Слушать: " + now.name, font: 17, style: "fill", color: IVORY }), word ? t("Слушать", 15, "semibold", IVORY) : null));
const names = (now, big, small, align) => VStack({ align, spacing: 7, maxWidth: "infinity", frameAlign: align, padding: { horizontal: 4 } },
  t(now.name, big, "bold", IVORY), t(now.by, small, "regular", ASH));
const player = (now, w, big, small, h) => VStack({ spacing: 12, width: w, padding: { horizontal: 16, bottom: 16 } },
  names(now, big, small, "center"),
  now.after ? t("Дальше: " + now.after, 15, "regular", "#C9A968", { padding: { horizontal: 4 } }) : null, HStack({ spacing: 8 }, step(-1, now, h), play(now, h, true), step(1, now, h)));

widget = {
  layout: 2,
  refreshMinutes: 360,
  settings: {
    option: { title: "Фон", type: "list", choices: Object.keys(BACKS), default: "Рыцарь в цветах" },
    text: { title: "Мои треки", type: "text", default: "" },
  },
  initialState: { tracks: null, at: null },
  async load(ctx) {
    const r = await fetch(chartOf(ctx));
    if (!r.ok) throw new Error("HTTP " + r.status + " for chart: " + (await r.text()).slice(0, 200));
    const list = (await r.json()).feed.results.filter(x => x.id && x.name && x.artistName);
    if (!list.length) throw new Error("chart is empty");
    ctx.state.tracks = list.map(x => ({ id: x.id, name: short(x.name), by: x.artistName }));
  },
  actions: {
    go(ctx, a) {
      const list = listOf(ctx), x = list[a?.to ?? 0] ?? list[0];
      if (x) ctx.state.at = x.id;
    },
  },
  extraWide: ctx => widget.render(ctx),
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.family, list = listOf(ctx), n = list.length, i = indexOf(ctx, list), x = list[i], [art, back] = backOf(ctx);
    // Пока списка нет, кнопка открывает плейлисты.
    const now = { track: !!x, next: (i + 1) % (n || 1), prev: (i + n - 1) % (n || 1), after: n > 1 ? list[(i + 1) % n].name : null, ...(x ? { name: x.name, by: artist(x.by), url: SITE + "search?text=" + encodeURIComponent(x.q) } : { name: "Мои плейлисты", by: "Яндекс Музыка", url: SITE + "collection/playlists" }) };
    const root = { fullBleed: true, padding: 0, background: BG, containerBackground: { linear: [BG, BG] }, color: IVORY, tint: GOLD, design: "serif", ...FULL };

    if (f === "small") return ZStack({ ...root, align: "bottom" }, picture(art + "-small", W, H, back),
      VStack({ align: "leading", spacing: 8, width: W, padding: { horizontal: 16, bottom: 16 } },
        names(now, 17, 15, "leading"), HStack({ spacing: 8 }, play(now, 36, false), step(1, now, 36))));

    // Средний и iPad: название слева, рыцарь справа, кнопки внизу.
    if (f === "medium" || W > H * 1.5) return ZStack({ ...root, align: "bottomLeading" }, picture(art + "-medium", W, H, back),
      VStack({ align: "leading", spacing: 12, width: W, padding: { horizontal: 16, bottom: 16 } },
        VStack({ width: W * 0.54 }, names(now, f === "medium" ? 20 : 34, f === "medium" ? 15 : 20, "leading")),
        HStack({ spacing: 8, width: Math.min(W - 32, 400) }, step(-1, now, 40), play(now, 40, true), step(1, now, 40))));

    const tall = H > W * 1.3, own = tall && art === "knight";
    return ZStack({ ...root, align: "bottom" }, VStack({ spacing: 0, width: W, height: H }, picture(art + (own ? "-tall" : "-full"), W, tall && !own ? W * 358 / 342 : H, back), Spacer({ minLength: 0 })), player(now, W, 28, 17, 44));
  },
};
