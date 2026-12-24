// THE LAST MELODY. Пульт к Яндекс Музыке: волны под настроение, любимое, плейлисты. Звук играет в самом приложении Яндекс Музыка.
// Картинки: свой 3D-рендер в духе PS1 (art/build.cjs), взяты из репозитория по адресу коммита.
// Логотип на них: Jacquard 24, Copyright 2023 The Soft Type Project Authors, SIL OFL 1.1.
const ART = "https://raw.githubusercontent.com/batyrkekw/SANA/8564241f650133e5c3702af01192504fd92a2637/last-melody-widget/img/";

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
const indexOf = ctx => {
  const start = settingsOf(ctx).option, s = ctx.state.cur, at = s && s.key === start ? SOURCES.findIndex(c => c.id === s.id) : -1;
  return at >= 0 ? at : Math.max(0, SOURCES.findIndex(c => c.name === start));
};
const urlOf = c => SITE + c.path;

const t = (s, size, weight, color, o = {}) => Text(s, { font: size, weight, color, lineLimit: 1, ...o });
const picture = (name, w, h, label, o = {}) => Image(ART + name + ".png", { mode: "fill", media: true, width: w, height: h, label, ...o });
const plate = { cornerRadius: 3, border: { color: GOLD, width: 1 } };

// Стрелка меняет, какая музыка выбрана (не трек).
const step = by => Button({ action: "step", args: { by } }, Icon(by > 0 ? "caret-right" : "caret-left", { label: by > 0 ? "Следующая музыка" : "Предыдущая музыка", font: 17, weight: "bold", color: IVORY, width: 36, height: 36, background: STONE, ...plate, border: { color: EDGE, width: 1 } }));
const main = (c, o = {}) => Link(urlOf(c), HStack({ spacing: 8, height: 40, background: BLOOD, ...plate, ...o },
  Icon(c.play ? "play" : "music-note", { font: 17, style: "fill", color: IVORY }), t(c.play ? "Включить" : "Открыть", 15, "semibold", IVORY)));
const quick = (c, icon, o = {}) => Link(urlOf(c), HStack({ spacing: 8, height: 36, maxWidth: "infinity", background: STONE, ...plate, border: { color: EDGE, width: 1 }, ...o },
  Icon(icon, { font: 17, style: "fill", color: GOLD }), t(c.name, 15, "semibold", IVORY)));

// Кадр выбранной музыки: сцена справа, слева на тёмном название и запуск.
const stage = (c, w, h, kind, bottom = 16) => ZStack({ align: "topLeading", width: w, height: h },
  picture(c.art + "-" + kind, w, kind === "large" ? Math.min(h, w * 150 / 256) : h, c.mood, { id: c.id, transition: "opacity" }),
  VStack({ align: "leading", spacing: 8, width: w, height: h, padding: { top: 20, bottom, horizontal: 16 } },
    Spacer({ minLength: 0 }),
    t(c.name, 20, "bold", IVORY, { margin: { leading: 4 } }), t(c.mood, 15, "regular", ASH, { margin: { leading: 4 } }),
    HStack({ spacing: 8, margin: { top: 4 } }, main(c, { width: 128 }), Spacer({ minLength: 0 }), step(-1), step(1))));

// Плитки волн: одна картинка на всех, поверх неё ссылки с подписями. Каждая сразу запускает свою волну.
const menu = (cur, cols, w) => {
  const [tw, th, W0, H0] = cols === 4 ? [54, 51, 234, 108] : [114, 48, 234, 210], k = w / W0, rows = 8 / cols;
  const tile = c => Link(urlOf(c), VStack({ align: cols === 4 ? "center" : "leading", width: tw * k, height: th * k, border: { color: c.id === cur.id ? GOLD : "#2A2622", width: 1 }, cornerRadius: 3 },
    Spacer({ minLength: 0 }), t(cols === 4 ? c.short ?? c.name : c.name, cols === 4 ? 13 : 15, "semibold", c.id === cur.id ? "#E0C68C" : IVORY, { margin: cols === 4 ? { bottom: 5 } : { leading: 12 } }), cols === 4 ? null : Spacer({ minLength: 0 })));
  return ZStack({ width: w, height: H0 * k }, picture("menu-" + cols, w, H0 * k, "Волны"),
    VStack({ spacing: 6 * k, width: w, height: H0 * k }, Array.from({ length: rows }, (_, r) => HStack({ spacing: 6 * k }, WAVES.slice(r * cols, r * cols + cols).map(tile)))));
};

widget = {
  layout: 2,
  settings: {
    option: { title: "Показывать первым", type: "list", choices: SOURCES.map(c => c.name), default: "Моя волна" },
  },
  initialState: { cur: null },
  actions: {
    step(ctx, a) { const n = SOURCES.length; ctx.state.cur = { key: settingsOf(ctx).option, id: SOURCES[(indexOf(ctx) + (a?.by ?? 1) + n) % n].id }; },
  },
  extraWide: ctx => widget.render(ctx),
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.family, c = SOURCES[indexOf(ctx)];
    const root = { fullBleed: true, padding: 0, background: BG, containerBackground: { linear: [BG, BG] }, color: IVORY, tint: GOLD, design: "serif", ...FULL };

    if (f === "small") return ZStack({ ...root, align: "bottom" }, picture(c.art + "-small", W, H, c.mood, { id: c.id, transition: "opacity" }),
      VStack({ align: "leading", spacing: 8, width: W, padding: { horizontal: 16, bottom: 16 } },
        t(c.name, 17, "bold", IVORY, { margin: { leading: 4 } }),
        HStack({ spacing: 8 }, Link(urlOf(c), Icon(c.play ? "play" : "music-note", { label: (c.play ? "Включить: " : "Открыть: ") + c.name, font: 17, style: "fill", color: IVORY, width: W - 76, height: 36, background: BLOOD, ...plate })), step(1))));

    if (f === "medium") return ZStack(root, stage(c, W, H, "medium"));

    if (f === "large") {
      const w = W - 32, grid = w * 108 / 234;
      return VStack({ ...root, spacing: 0 }, stage(c, W, H - grid - 24, "large", 8), Spacer({ minLength: 8 }), menu(c, 4, w), Spacer({ minLength: 16 }));
    }

    const links = HStack({ spacing: 8 }, quick(LIKED, "heart"), quick(LISTS, "playlist"));
    if (f === "extraLarge") {
      const w = W - 32, grid = w * 210 / 234;
      return VStack({ ...root, spacing: 0 }, stage(c, W, H - grid - 72, "large", 8), Spacer({ minLength: 0 }), menu(c, 2, w), VStack({ width: w, padding: { top: 10, bottom: 16 } }, links));
    }
    const half = W / 2 + 10, w = Math.min(W - half - 16, (H - 78) * 234 / 210);
    return HStack({ ...root, spacing: 0 }, stage(c, half, H, "large"),
      VStack({ spacing: 10, maxWidth: "infinity", height: H }, menu(c, 2, w), VStack({ width: w }, links)));
  },
};
