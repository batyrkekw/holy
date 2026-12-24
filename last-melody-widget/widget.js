// THE LAST MELODY. Пульт к Яндекс Музыке: треки из чарта с названиями и ползунком, волны, любимое, плейлисты. Звук играет в самом приложении Яндекс Музыка.
// Картинки: свой 3D-рендер в духе PS1 (art/build.cjs), взяты из репозитория по адресу коммита.
// Логотип на них: Jacquard 24, Copyright 2023 The Soft Type Project Authors, SIL OFL 1.1.
const ART = "https://raw.githubusercontent.com/batyrkekw/SANA/760d6c8241bc74e3c6bc67f32d9c785823f0e4cf/last-melody-widget/img/";

// play-vibe запускает волну, seeds выбирает какую: эти имена стоят в открытом коде сайта Яндекс Музыки.
const SITE = "https://music.yandex.ru/", wave = seed => "play-vibe?seeds=" + seed + "&openPlayer=true";
const SOURCES = [
  { id: "wave", art: "melody", name: "Моя волна", short: "Волна", mood: "Мелодия для тебя", path: "play-vibe", play: true },
  { id: "sad", art: "melancholy", name: "Грусть", mood: "Под дождём", path: wave("mood:sad"), play: true },
  { id: "happy", art: "bonfire", name: "Радость", mood: "Тепло костра", path: wave("mood:happy"), play: true },
  { id: "energy", art: "boss", name: "Энергия", mood: "Битва с боссом", path: wave("mood:energetic"), play: true },
  { id: "road", art: "exploration", name: "В дорогу", mood: "Путь странника", path: wave("activity:road-trip"), play: true },
  { id: "sleep", art: "kingdom", name: "Сон", mood: "Ночь над замком", path: wave("activity:fall-asleep"), play: true },
  { id: "sport", art: "dungeon", name: "Спорт", mood: "Спуск во тьму", path: wave("activity:workout"), play: true },
  { id: "work", art: "abyss", name: "Работа", mood: "Погружение", path: wave("activity:work-background"), play: true },
  { id: "liked", art: "relic", name: "Любимое", mood: "Мне нравится", path: "mymusic/favorite_tracks" },
  { id: "lists", art: "archive", name: "Плейлисты", mood: "Твоя коллекция", path: "collection/playlists" },
];
const WAVES = SOURCES.filter(c => c.play), LIKED = SOURCES[8], LISTS = SOURCES[9];

const BG = "#060606", STONE = "#1D1B20", EDGE = "#4A4030", BLOOD = "#5E151C", GOLD = "#A58B58", IVORY = "#D9D0B8", ASH = "#9C9484";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };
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
  ...String(settingsOf(ctx).text ?? "").split(";").map(x => x.trim()).filter(Boolean).map(x => { const [name, ...by] = x.split(/\s+[—–-]\s+/); return { id: "own:" + x, name, by: by.join(" - ") || "Мой трек", q: x.replace(/\s+[—–-]\s+/, " "), mark: "Мой" }; }),
  ...(ctx.state.tracks ?? []).map((x, i) => ({ ...x, q: x.by + " " + x.name, mark: "Топ-" + (i + 1) })),
];
const indexOf = (ctx, list) => Math.max(0, list.findIndex(x => x.id === ctx.state.at));
const urlOf = c => SITE + c.path;

const t = (s, size, weight, color, o = {}) => Text(s, { font: size, weight, color, lineLimit: 1, ...o });
const picture = (name, w, h, label, o = {}) => Image(ART + name + ".png", { mode: "fill", media: true, width: w, height: h, label, ...o });
const plate = { cornerRadius: 3, border: { color: GOLD, width: 1 } };

const dark = { background: STONE, ...plate, border: { color: EDGE, width: 1 } };
const face = (icon, label, o = {}) => Icon(icon, { label, font: 17, weight: "bold", color: IVORY, width: 36, height: 36, ...dark, ...o });
const step = (by, now) => Button({ action: "go", args: { by }, hidden: !now.track }, face(by > 0 ? "caret-right" : "caret-left", (by > 0 ? "Следующий трек" : "Предыдущий трек") + (now.track ? ", сейчас " + now.name : "")));
const main = (now, o = {}) => Link(now.url, HStack({ spacing: 8, height: 36, background: BLOOD, ...plate, ...o },
  Icon("play", { font: 17, style: "fill", color: IVORY }), t(now.track ? "Слушать" : "Пуск", 15, "semibold", IVORY)));

// Ползунок: место трека в чарте. Нажатие на часть полосы переходит к трекам этой части.
const slider = (now, w, taps) => {
  const n = now.count, at = n > 1 ? now.i / (n - 1) * w : 0, parts = taps ? 5 : 1, sw = w / parts, h = taps ? 32 : 12;
  const piece = z => {
    const x = Math.max(0, Math.min(sw, at - z * sw)), here = Math.min(parts - 1, Math.floor(at / sw)) === z;
    return ZStack({ align: "leading", width: sw, height: h },
      HStack({ spacing: 0, width: sw, height: 5 }, x > 0 ? Rectangle({ fill: "#8E2630", width: x, height: 5 }) : null, x < sw ? Rectangle({ fill: "#4A433A", width: sw - x, height: 5 }) : null),
      here ? Rectangle({ fill: "#D6BC82", width: 9, height: 9, rotation: 45, offset: { x: Math.max(2, Math.min(sw - 11, x - 4.5)) } }) : null);
  };
  if (!taps) return piece(0);
  return HStack({ spacing: 0, width: w, height: h }, Array.from({ length: parts }, (_, z) => {
    // Первое нажатие ставит первый трек своей части, следующие идут по ней дальше.
    const mine = Array.from({ length: n }, (_, i) => i).filter(i => Math.min(parts - 1, Math.floor(n > 1 ? i / (n - 1) * parts : 0)) === z);
    const to = mine.length ? mine[(mine.indexOf(now.i) + 1) % mine.length] : Math.round(z / (parts - 1) * (n - 1));
    return Button({ action: "go", args: { to }, label: "Трек " + (to + 1) + " из " + n + (to === now.i ? ", выбран" : "") }, piece(z));
  }));
};
const quick = (c, icon, o = {}) => Link(urlOf(c), HStack({ spacing: 8, height: 36, maxWidth: "infinity", background: STONE, ...plate, border: { color: EDGE, width: 1 }, ...o },
  Icon(icon, { font: 17, style: "fill", color: GOLD }), t(c.name, 15, "semibold", IVORY)));

// Кадр плеера: картинка, поверх неё трек, ползунок и кнопки.
const stage = (now, w, h, kind, extra, bottom = 16) => ZStack({ align: "topLeading", width: w, height: h },
  picture(now.art + "-" + kind, w, kind === "large" ? Math.min(h, w * 150 / 256) : h, now.back),
  w > 370 && kind === "large" ? Rectangle({ fill: { linear: ["#06060600", BG], from: "leading", to: "trailing" }, width: 70, height: h, offset: { x: w - 70 } }) : null,
  VStack({ align: "leading", spacing: 4, width: w, height: h, padding: { top: 12, bottom, horizontal: 16 } },
    Spacer({ minLength: 0 }),
    t(now.name, 20, "bold", IVORY, { minScale: 0.7, margin: { horizontal: 4 }, contentTransition: "interpolate" }), t(now.by, 15, "regular", ASH, { minScale: 0.8, margin: { horizontal: 4, top: 3 } }),
    now.track ? HStack({ spacing: 8, height: 32, padding: { leading: 4 } }, slider(now, w - 124, true), t(now.mark, 13, "semibold", "#D6BC82", { monospacedDigit: true, maxWidth: "infinity", frameAlign: "trailing", margin: { trailing: 4 } })) : null,
    HStack({ spacing: 8 }, main(now, { width: extra.width ?? 112 }), step(-1, now), step(1, now), Spacer({ minLength: 0 }), extra.nodes)));

// Плитки волн: одна картинка на всех, поверх неё ссылки с подписями. Каждая сразу запускает свою волну.
const menu = (cols, w) => {
  const [tw, th, W0, H0] = cols === 4 ? [54, 51, 234, 108] : [114, 48, 234, 210], k = w / W0, rows = 8 / cols;
  const tile = c => Link(urlOf(c), VStack({ align: cols === 4 ? "center" : "leading", width: tw * k, height: th * k, border: { color: EDGE, width: 1 }, cornerRadius: 3 },
    Spacer({ minLength: 0 }), t(cols === 4 ? c.short ?? c.name : c.name, cols === 4 ? 13 : 15, "semibold", IVORY, { margin: cols === 4 ? { bottom: 5 } : { leading: 12 } }), cols === 4 ? null : Spacer({ minLength: 0 })));
  return ZStack({ width: w, height: H0 * k }, picture("menu-" + cols, w, H0 * k, "Волны"),
    VStack({ spacing: 6 * k, width: w, height: H0 * k }, Array.from({ length: rows }, (_, r) => HStack({ spacing: 6 * k }, WAVES.slice(r * cols, r * cols + cols).map(tile)))));
};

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
      const list = listOf(ctx), n = list.length;
      if (n) ctx.state.at = list[a?.to !== undefined ? Math.min(n - 1, a.to) : (indexOf(ctx, list) + (a?.by ?? 1) + n) % n].id;
    },
  },
  extraWide: ctx => widget.render(ctx),
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.family, list = listOf(ctx), i = indexOf(ctx, list), x = list[i], [art, back] = backOf(ctx);
    // Пока чарта нет, плеер запускает «Мою волну».
    const now = { art, back, i, count: list.length, track: !!x, ...(x ? { name: x.name, by: artist(x.by), mark: x.mark, url: SITE + "search?text=" + encodeURIComponent(x.q) } : { name: WAVES[0].name, by: WAVES[0].mood, url: urlOf(WAVES[0]) }) };
    const root = { fullBleed: true, padding: 0, background: BG, containerBackground: { linear: [BG, BG] }, color: IVORY, tint: GOLD, design: "serif", ...FULL };
    const wave = Link(urlOf(WAVES[0]), HStack({ spacing: 8, height: 36, width: 94, ...dark }, Icon("waveform", { font: 17, weight: "bold", color: GOLD }), t("Волна", 15, "semibold", IVORY)));

    if (f === "small") return ZStack({ ...root, align: "bottom" }, picture(art + "-small", W, H, back),
      VStack({ align: "leading", spacing: 4, width: W, padding: { horizontal: 16, bottom: 16 } },
        t(now.name, 17, "bold", IVORY, { minScale: 0.7, margin: { horizontal: 4 } }), t(now.by, 15, "regular", ASH, { minScale: 0.8, margin: { horizontal: 4 } }),
        now.track ? HStack({ margin: { horizontal: 4, bottom: 2 } }, slider(now, W - 40, false)) : null,
        HStack({ spacing: 8 }, Link(now.url, face("play", "Слушать: " + now.name, { style: "fill", width: W - 76, background: BLOOD, border: { color: GOLD, width: 1 } })), step(1, now))));

    if (f === "medium") return ZStack(root, stage(now, W, H, "medium", { nodes: wave }));

    if (f === "large") {
      const w = W - 32, grid = w * 108 / 234, own = [Link(urlOf(LIKED), face("heart", LIKED.name, { style: "fill", color: GOLD })), Link(urlOf(LISTS), face("playlist", LISTS.name, { color: GOLD }))];
      return VStack({ ...root, spacing: 0 }, stage(now, W, H - grid - 24, "large", { nodes: own }, 8), Spacer({ minLength: 8 }), menu(4, w), Spacer({ minLength: 16 }));
    }

    const links = HStack({ spacing: 8 }, quick(LIKED, "heart"), quick(LISTS, "playlist"));
    if (f === "extraLarge") {
      const w = W - 32, grid = w * 210 / 234;
      return VStack({ ...root, spacing: 0 }, stage(now, W, H - grid - 72, "large", { nodes: null }, 8), Spacer({ minLength: 0 }), menu(2, w), VStack({ width: w, padding: { top: 10, bottom: 16 } }, links));
    }
    const half = W / 2 + 10, w = Math.min(W - half - 16, (H - 78) * 234 / 210);
    return HStack({ ...root, spacing: 0 }, stage(now, half, H, "large", { nodes: null }),
      VStack({ spacing: 10, maxWidth: "infinity", height: H }, menu(2, w), VStack({ width: w }, links)));
  },
};
