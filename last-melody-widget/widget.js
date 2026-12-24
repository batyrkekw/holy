// THE LAST MELODY. Картинка и запуск «Моей волны». Звук играет в самом приложении Яндекс Музыка.
// Картинки: рыцарь владельца и свой 3D-рендер в духе PS1 (art/build.cjs), взяты из репозитория по адресу коммита.
const ART = "https://raw.githubusercontent.com/batyrkekw/SANA/b2923bad65c4b04c6dd9f4ccc9bebf1916a6d34f/last-melody-widget/img/";
const WAVE = "https://music.yandex.ru/play-vibe";

const BG = "#060606", BLOOD = "#5E151C", GOLD = "#A58B58", IVORY = "#D9D0B8", ASH = "#9C9484";
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
// Фон: картинка владельца, остальные на выбор в настройках.
const BACKS = { "Рыцарь в цветах": "knight", "Собор": "melody", "Костёр": "bonfire", "Замок": "kingdom", "Подземелье": "dungeon", "Владыка": "boss", "Дождь": "melancholy", "Дорога": "exploration", "Бездна": "abyss", "Лютня": "relic", "Архив": "archive" };
const backOf = ctx => { const name = settingsOf(ctx).option; return BACKS[name] ? [BACKS[name], name] : ["knight", "Рыцарь в цветах"]; };

const t = (s, size, weight, color) => Text(s, { font: size, weight, color, lineLimit: 1, minScale: 0.7 });
const picture = (name, w, h, label) => Image(ART + name + ".png", { mode: "fill", media: true, width: w, height: h, label });
const play = (w, h) => Link(WAVE, HStack({ spacing: 8, width: w, height: h, background: BLOOD, cornerRadius: 3, border: { color: GOLD, width: 1 } },
  Icon("play", { font: 17, style: "fill", color: IVORY }), t("Включить", h > 40 ? 17 : 15, "semibold", IVORY)));
const names = (big, small, align) => VStack({ align, spacing: 7, padding: { horizontal: 4 } }, t("Моя волна", big, "bold", IVORY), small ? t("Яндекс Музыка", small, "regular", ASH) : null);

widget = {
  layout: 2,
  settings: {
    option: { title: "Фон", type: "list", choices: Object.keys(BACKS), default: "Рыцарь в цветах" },
  },
  initialState: {},
  extraWide: ctx => widget.render(ctx),
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.family, [art, back] = backOf(ctx);
    const root = { fullBleed: true, padding: 0, background: BG, containerBackground: { linear: [BG, BG] }, color: IVORY, tint: GOLD, design: "serif", maxWidth: "infinity", maxHeight: "infinity" };
    const pad = { horizontal: 16, bottom: 16 };

    if (f === "small") return ZStack({ ...root, align: "bottomLeading" }, picture(art + "-small", W, H, back),
      VStack({ align: "leading", spacing: 8, width: W, padding: pad }, names(20, 0, "leading"), play(W - 32, 36)));

    // Средний и iPad: название слева, рыцарь справа.
    if (f === "medium" || W > H * 1.5) return ZStack({ ...root, align: "bottomLeading" }, picture(art + "-medium", W, H, back),
      VStack({ align: "leading", spacing: 14, padding: pad }, f === "medium" ? names(28, 15, "leading") : names(48, 20, "leading"), play(f === "medium" ? 150 : 240, f === "medium" ? 40 : 48)));

    const tall = H > W * 1.3, own = tall && art === "knight";
    return ZStack({ ...root, align: "bottom" }, VStack({ spacing: 0, width: W, height: H }, picture(art + (own ? "-tall" : "-full"), W, tall && !own ? W * 358 / 342 : H, back), Spacer({ minLength: 0 })),
      VStack({ spacing: 14, width: W, padding: pad }, names(34, 17, "center"), play(W - 32, 48)));
  },
};
