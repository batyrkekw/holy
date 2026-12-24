// Виджет BilimClass для iPhone (приложение Scriptable).
// Уроки на сегодня: начало, конец, кабинет и оценки, выставленные за урок.
//
// Вход выполняется на самом сайте BilimClass. Ключ входа хранится только на этом
// телефоне (Keychain) и отправляется только на серверы bilimclass.kz.
// Пароль не сохраняется.
//
// Вход у BilimClass живёт около 3 часов. Поэтому расписание сохраняется на несколько
// недель вперёд, а для свежих оценок вход продлевается нажатием на виджет.

const SITE = "https://www.bilimclass.kz/login";
const SCHEDULE_URL = "https://api.bilimclass.kz/api/v4/os/clientoffice/schedule";
const MARKS_URL = "https://journal-service.bilimclass.kz/diary/quarter";
const SESSION_KEY = "bilimclass.signin";
const CACHE_KEY = "bilimclass.data";
const OLD_KEYS = ["bilimclass.session", "bilimclass.cache", "bilimclass.login", "bilimclass.days"];
const WEEKS_AHEAD = 4;

// ---------- Хранение и даты ----------

const readSaved = (key) => (Keychain.contains(key) ? JSON.parse(Keychain.get(key)) : null);
const save = (key, value) => Keychain.set(key, JSON.stringify(value));
const forget = (keys) => keys.forEach((k) => Keychain.contains(k) && Keychain.remove(k));

const two = (n) => String(n).padStart(2, "0");
const ruDate = (d) => `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
const clock = (d) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
const minutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

// ---------- Разбор ответов сайта ----------

function parseLessons(day) {
  const lessons = [];
  for (const l of day.schedule || []) {
    if (l.isVisible === false || !l.time || !l.time.timeStart || !l.time.timeEnd) continue;
    const lesson = {
      start: l.time.timeStart,
      end: l.time.timeEnd,
      name: (l.subject && l.subject.label) || "Урок",
      room: String((l.cabinet && (l.cabinet.number || l.cabinet.name)) || ""),
      subjectId: l.subject ? l.subject.subjectId : null,
      ids: [l.scheduleUuid],
    };
    // Один урок может прийти дважды, по разу на подгруппу. Оценка может быть у любой.
    const same = lessons.find((x) => x.start === lesson.start && x.name === lesson.name);
    if (same) same.ids.push(l.scheduleUuid);
    else lessons.push(lesson);
  }
  return lessons.sort((a, b) => minutes(a.start) - minutes(b.start));
}

// Неделя: { "24.12.2026": { lessons, holiday }, … }.
// Дни, которых в ответе нет (например, воскресенье), считаются пустыми.
function parseWeek(json, date) {
  const week = {};
  const monday = addDays(date, -((date.getDay() + 6) % 7));
  for (let i = 0; i < 7; i++) week[ruDate(addDays(monday, i))] = { lessons: [], holiday: false };
  for (const day of json.data.days) {
    week[day.dateFormat] = { lessons: parseLessons(day), holiday: Boolean(day.isHoliday) };
  }
  return week;
}

// Оценки: [{ id: код урока, date: "24.12.2026", subjectId, marks: [{ label, mark, max }] }].
function parseMarks(json) {
  const out = [];
  for (const [key, v] of Object.entries(json.data || {})) {
    const given = [["formattedScore", ""], ["sor", "СОР"], ["soch", "СОЧ"], ["po", "ПО"]]
      .filter(([field]) => v[field] && v[field].mark != null);
    if (!given.length) continue;
    const first = v[given[0][0]];
    out.push({
      id: v.scheduleUuid || key,
      date: first.date ? ruDate(new Date(first.date)) : null,
      subjectId: first.subjectId,
      marks: given.map(([field, label]) => ({ label, mark: v[field].mark, max: v[field].markMax })),
    });
  }
  return out;
}

// Ставит оценки к урокам дня: сначала по коду урока. Если код не нашёлся ни в одном
// сохранённом дне, то по дате и предмету (два урока подряд заполняются по порядку).
function lessonsWithMarks(days, date, marks) {
  const lessons = days[date].lessons.map((l) => ({
    ...l,
    marks: marks.filter((m) => (l.ids || []).includes(m.id)).flatMap((m) => m.marks),
  }));
  const known = new Set(Object.values(days).flatMap((d) => d.lessons.flatMap((l) => l.ids || [])));
  for (const m of marks) {
    if (known.has(m.id) || m.date !== date || m.subjectId == null) continue;
    const same = lessons.filter((l) => l.subjectId === m.subjectId);
    const target = same.find((l) => !l.marks.length) || same[same.length - 1];
    if (target) target.marks.push(...m.marks);
  }
  return lessons;
}

// Обычная оценка из 10 пишется одним числом, остальные вместе с максимумом.
function markText(m, short) {
  const value = m.max && (m.label || m.max !== 10) ? `${m.mark}/${m.max}` : String(m.mark);
  return m.label && !short ? `${m.label} ${value}` : value;
}

// ---------- Загрузка ----------

// Строку параметров берём у сайта как есть и меняем в ней только даты.
const setParam = (search, name, value) =>
  search.replace(new RegExp(`([?&]${name}=)[^&]*`), (_, start) => start + encodeURIComponent(value));
const getParam = (search, name) => {
  const found = new RegExp(`[?&]${name}=([^&]*)`).exec(search);
  return found ? decodeURIComponent(found[1]) : "";
};
const isoDay = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

const scheduleUrl = (saved, date) => SCHEDULE_URL + setParam(saved.search, "date", ruDate(date));

const coversDay = (search, day) =>
  getParam(search, "dateFrom").slice(0, 10) <= day && day <= getParam(search, "dateTo").slice(0, 10);

// Адреса запроса оценок по порядку попыток. Если сохранённая четверть уже не идёт,
// сначала просим две недели вокруг сегодня, а если сайт откажет, то саму четверть.
function marksUrls(saved, now) {
  const { search } = saved;
  if (coversDay(search, isoDay(now))) return [MARKS_URL + search];
  const near = (name, days) => isoDay(addDays(now, days)) + getParam(search, name).slice(10);
  const moved = setParam(setParam(search, "dateFrom", near("dateFrom", -7)), "dateTo", near("dateTo", 7));
  return [MARKS_URL + moved, MARKS_URL + search];
}

class SiteError extends Error {}

// Описание неудачного запроса без личных данных: буквы и цифры заменены на a и 9,
// настоящими остаются только даты и учебный год.
function describeFailure(url, saved, status, text) {
  const mask = (v) => String(v).replace(/\d/g, "9").replace(/\p{L}/gu, "a");
  const [address, search = ""] = url.split("?");
  const params = search.split("&").map((p) => {
    const [name, value = ""] = p.split("=");
    return `${name}=${/^(date|dateFrom|dateTo|eduYear)$/.test(name) ? value : mask(decodeURIComponent(value))}`;
  });
  const headers = Object.keys(saved.headers).map((k) => `${k}: ${mask(saved.headers[k])}`);
  let answer = "не JSON";
  try {
    const json = JSON.parse(text);
    answer = Object.keys(json).filter((k) => /^[a-z_]{2,30}$/i.test(k)).join(", ");
    const reason = json.message || json.error;
    if (typeof reason === "string") answer += ` | ${reason.slice(0, 200).replace(/\d/g, "9").replace(/[а-яёәғқңөұүһі]/gi, "a")}`;
  } catch (e) {
    // Ответ не JSON, его текст не нужен.
  }
  return { address, status, params, headers, answer };
}

async function getJson(url, saved, auth) {
  const req = new Request(url);
  req.headers = { ...saved.headers, authorization: auth };
  req.timeoutInterval = 15;
  let text;
  try {
    text = await req.loadString();
  } catch (e) {
    throw new SiteError("Нет связи с BilimClass");
  }
  const status = req.response.statusCode;
  if (status === 401) throw Object.assign(new SiteError("Вход устарел"), { expired: true });
  const details = status === 200 ? null : describeFailure(url, saved, status, text);
  if (status === 403) throw Object.assign(new SiteError("Нет доступа, выключи VPN"), { details });
  if (status !== 200) throw Object.assign(new SiteError(`Ошибка BilimClass (${status})`), { details });
  return JSON.parse(text);
}

// Обновляет сохранённые данные. Расписание и оценки независимы: если не пришло одно,
// другое всё равно сохраняется. problem: текст для человека или null.
async function update(now, weeks) {
  const session = readSaved(SESSION_KEY);
  if (!session) return { problem: "Нужен вход" };
  if (session.expired) return { problem: "Вход устарел" };
  const saved = readSaved(CACHE_KEY) || { days: {}, marks: [] };
  let problem = null;
  let details = null;
  const fail = (e, what) => {
    if (e.expired) save(SESSION_KEY, { ...session, expired: true });
    const known = e instanceof SiteError;
    // Эти слова проверяет refreshFlow, поэтому про вход пишем без уточнений.
    problem = e.expired ? e.message : `${what}: ${known ? e.message[0].toLowerCase() + e.message.slice(1) : "непонятный ответ"}`;
    details = e.details || (known ? null : { what, error: String(e.message) });
  };

  for (let i = 0; i < weeks && !problem; i++) {
    const date = addDays(now, i * 7);
    try {
      Object.assign(saved.days, parseWeek(await getJson(scheduleUrl(session.schedule, date), session.schedule, session.auth), date));
    } catch (e) {
      // Далёких недель на сайте может ещё не быть, это не ошибка.
      if (i > 0 && !e.expired) break;
      fail(e, "Расписание");
    }
  }
  if (session.marks && !session.expired && problem !== "Вход устарел") {
    const urls = marksUrls(session.marks, now);
    for (let i = 0; i < urls.length; i++) {
      try {
        saved.marks = parseMarks(await getJson(urls[i], session.marks, session.auth));
        saved.updated = { date: ruDate(now), time: clock(now) };
        break;
      } catch (e) {
        if (e.expired || i === urls.length - 1) {
          fail(e, "Оценки");
          break;
        }
      }
    }
  }

  // Дни старше 4 недель не храним.
  const days = {};
  for (let i = -28; i <= 7 * WEEKS_AHEAD + 7; i++) {
    const key = ruDate(addDays(now, i));
    if (saved.days[key]) days[key] = saved.days[key];
  }
  save(CACHE_KEY, { ...saved, days });
  return { problem, details };
}

// Что показать на дату по сохранённым данным.
function pickDay(days, now) {
  const today = days[ruDate(now)];
  if (today) return { ...today, from: null };
  // Запас кончился: берём тот же день недели из последних сохранённых недель.
  for (let back = 7; back <= 28; back += 7) {
    const from = ruDate(addDays(now, -back));
    if (days[from] && days[from].lessons.length) return { ...days[from], from };
  }
  return null;
}

async function loadDiary(now) {
  const { problem } = await update(now, 1);
  const saved = readSaved(CACHE_KEY);
  const day = saved && pickDay(saved.days, now);
  if (!day) return { lessons: [], failed: problem || "Нет данных" };
  const lessons = day.from ? day.lessons.map((l) => ({ ...l, marks: [] }))
    : lessonsWithMarks(saved.days, ruDate(now), saved.marks);
  const session = readSaved(SESSION_KEY);
  let note = null;
  if (day.from) note = `Как ${day.from.slice(0, 5)}. Нажми, чтобы обновить`;
  else if (problem && saved.updated) {
    const { date, time } = saved.updated;
    note = `Оценки от ${date === ruDate(now) ? time : date.slice(0, 5)}. Нажми, чтобы обновить`;
  } else if (session && !session.marks) note = "Оценки не подключены. Нажми, чтобы подключить";
  else if (problem) note = `${problem}. Нажми, чтобы обновить`;
  return { lessons, holiday: day.holiday, note };
}

// ---------- Состояние дня ----------

// now: урок идёт, next: перемена или утро, done: уроки кончились.
function dayState(lessons, now) {
  const t = now.getHours() * 60 + now.getMinutes();
  const index = lessons.findIndex((l) => t < minutes(l.end));
  if (index < 0) return { index: -1, kind: "done" };
  return { index, kind: t >= minutes(lessons[index].start) ? "now" : "next" };
}

// Просим iOS обновить виджет к ближайшему звонку. В учебное время не реже раза
// в 15 минут, чтобы поймать новые оценки. Точное время всё равно выбирает iOS.
function nextRefresh(lessons, now) {
  const t = now.getHours() * 60 + now.getMinutes();
  const bells = lessons.flatMap((l) => [minutes(l.start), minutes(l.end)]);
  const school = bells.length && t >= bells[0] && t <= bells[bells.length - 1] + 180;
  const bell = bells.find((b) => b > t);
  const wait = Math.min(school ? 15 : 60, bell === undefined ? 60 : bell - t);
  return new Date(now.getTime() + wait * 60 * 1000);
}

// Если всё не влезает, показываем окно, в котором есть текущий урок.
function visibleLessons(lessons, current, rows) {
  const at = current < 0 ? lessons.length : current - 1;
  const from = Math.max(0, Math.min(at, lessons.length - rows));
  return lessons.slice(from, from + rows).map((l, i) => ({ ...l, current: from + i === current }));
}

// ---------- Внешний вид ----------

const ICONS = [
  [/алгебр|algebra/i, "x.squareroot"],
  [/геометр|geometr/i, "triangle"],
  [/матем|math/i, "function"],
  [/физик|physics/i, "atom"],
  [/хими|chem/i, "flask.fill"],
  [/биол|естеств|жаратылыс|biolog/i, "leaf.fill"],
  [/геогр|geogr/i, "globe.asia.australia.fill"],
  [/информ|цифр|computer/i, "desktopcomputer"],
  [/истор|тарих|histor/i, "building.columns.fill"],
  [/прав|құқық|общество/i, "scalemass.fill"],
  [/англ|ағылшын|english|иностр|шетел/i, "character.bubble.fill"],
  [/литер|әдебиет/i, "books.vertical.fill"],
  [/язык|тіл/i, "text.book.closed.fill"],
  [/физ.*культ|дене|физра/i, "figure.run"],
  [/музык|music/i, "music.note"],
  [/худож|көркем|еңбек|технолог|труд/i, "paintbrush.fill"],
  [/военн|әскери/i, "shield.fill"],
  [/классн|сынып|тәрбие/i, "person.3.fill"],
];
const iconName = (subject) => (ICONS.find(([re]) => re.test(subject)) || [0, "book.fill"])[1];

function buildWidget(diary, family, now) {
  const pair = (light, dark) => Color.dynamic(new Color(light), new Color(dark));
  const white = (alpha) => new Color("#ffffff", alpha);
  const c = {
    text: pair("#10262e", "#eef6f6"),
    dim: pair("#5b727a", "#8fa7ad"),
    accent: pair("#0b7285", "#63cfdc"),
    row: pair("#d5ebec", "#17424c"),
    // По доле от максимума: 85, 65, 40 процентов.
    marks: [
      { min: 0.85, light: ["#d3f0dc", "#0f6b3a"], dark: ["#174a33", "#7be3a8"] },
      { min: 0.65, light: ["#d5e6fb", "#1a549c"], dark: ["#1b3f68", "#9cc8ff"] },
      { min: 0.4, light: ["#fbe8c6", "#80510a"], dark: ["#573f14", "#ffcf7d"] },
      { min: -1, light: ["#fbd9d6", "#a3281f"], dark: ["#5e2724", "#ffaaa3"] },
    ],
  };
  const gradient = (top, bottom) => {
    const g = new LinearGradient();
    g.colors = [top, bottom];
    g.locations = [0, 1];
    g.startPoint = new Point(0, 0);
    g.endPoint = new Point(1, 1);
    return g;
  };
  const hero = gradient(new Color("#12899a"), new Color("#0a4f6b"));

  const label = (stack, text, font, color, lines = 1) => {
    const t = stack.addText(text);
    t.font = font;
    t.textColor = color;
    t.lineLimit = lines;
    t.minimumScaleFactor = 0.85;
    return t;
  };
  const box = (parent, vertical) => {
    const s = parent.addStack();
    if (vertical) s.layoutVertically();
    else {
      s.layoutHorizontally();
      s.centerAlignContent();
    }
    return s;
  };
  // Постоянная ширина: длинное название предмета не должно сжимать время.
  const cell = (row, width, text, font, color) => {
    const s = box(row);
    s.size = new Size(width, 0);
    label(s, text, font, color);
    s.addSpacer();
  };
  const icon = (parent, subject, size, color) => {
    const symbol = SFSymbol.named(iconName(subject)) || SFSymbol.named("book.fill");
    if (!symbol) return;
    symbol.applyFont(Font.semiboldSystemFont(size));
    const img = parent.addImage(symbol.image);
    img.imageSize = new Size(size + 4, size + 4);
    img.tintColor = color;
  };
  // onHero: на цветном фоне оценка всегда светлая, иначе в тёмной теме её не видно.
  const chip = (row, mark, short, big, onHero) => {
    const text = markText(mark, short);
    const { light, dark } = c.marks.find((x) => mark.mark / (mark.max || 10) >= x.min);
    const [bg, fg] = [0, 1].map((i) => pair(light[i], onHero ? light[i] : dark[i]));
    const s = box(row);
    s.size = new Size(Math.max(big ? 30 : 24, text.length * (big ? 9 : 7.5) + 10), big ? 26 : 19);
    s.backgroundColor = bg;
    s.cornerRadius = big ? 9 : 7;
    s.addSpacer();
    label(s, text, Font.boldRoundedSystemFont(big ? 16 : 12), fg);
    s.addSpacer();
  };

  const { lessons } = diary;
  const state = dayState(lessons, now);
  const today = lessons.flatMap((l) => l.marks);
  const weekday = now.toLocaleDateString("ru-RU", { weekday: "long" });
  const title = weekday[0].toUpperCase() + weekday.slice(1);
  const date = now.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

  const w = new ListWidget();
  w.url = refreshLink();
  w.refreshAfterDate = nextRefresh(lessons, now);
  w.backgroundGradient = gradient(pair("#fbfdfd", "#0c1d24"), pair("#e9f3f3", "#0a161c"));

  // Крупно один урок: что идёт сейчас или будет следующим.
  const drawHero = (col) => {
    const lesson = lessons[state.index];
    const top = box(col);
    label(top, state.kind === "now" ? "Сейчас" : state.kind === "next" ? "Далее" : title,
      Font.semiboldRoundedSystemFont(12), white(0.8));
    top.addSpacer();
    if (lesson) icon(top, lesson.name, 14, white(0.8));
    col.addSpacer();
    if (!lesson) {
      const text = diary.failed ? "Нет данных" : lessons.length ? "Уроки кончились" : diary.holiday ? "Выходной" : "Уроков нет";
      label(col, text, Font.boldRoundedSystemFont(family === "medium" && lessons.length ? 16 : 18), white(1), 2);
      col.addSpacer(4);
      const sub = diary.failed ? `${diary.failed}. Нажми сюда` : lessons.length ? `Оценок: ${today.length}` : date;
      label(col, sub, Font.mediumRoundedSystemFont(12), white(0.8), 2);
      return;
    }
    label(col, lesson.name, Font.boldRoundedSystemFont(family === "medium" && lessons.length ? 16 : 18), white(1), 2);
    col.addSpacer(3);
    label(col, `${lesson.start} – ${lesson.end}`, Font.semiboldRoundedSystemFont(14), white(1));
    if (lesson.room) label(col, `каб. ${lesson.room}`, Font.mediumRoundedSystemFont(12), white(0.8));
    if (lesson.marks.length) {
      col.addSpacer(5);
      const row = box(col);
      row.spacing = 4;
      lesson.marks.slice(0, 2).forEach((m) => chip(row, m, true, true, true));
      row.addSpacer();
    }
  };

  // Одна строка: 08:00–08:45  Алгебра  9
  const drawLine = (col, l) => {
    const row = box(col);
    row.setPadding(3, 6, 3, 5);
    row.cornerRadius = 7;
    row.spacing = 4;
    if (l.current) row.backgroundColor = c.row;
    cell(row, family === "large" ? 72 : 61, `${l.start}–${l.end}`, Font.mediumRoundedSystemFont(family === "large" ? 11 : 10), l.current ? c.accent : c.dim);
    label(row, l.name, l.current ? Font.boldRoundedSystemFont(13) : Font.mediumRoundedSystemFont(13), c.text);
    row.addSpacer();
    // В среднем виджете оценки текущего урока уже показаны крупно слева.
    if (family === "large" || !l.current) l.marks.slice(0, 2).forEach((m) => chip(row, m, family !== "large"));
  };

  // Две строки: начало над концом, предмет над кабинетом, справа оценки.
  const drawCard = (col, l) => {
    const row = box(col);
    row.setPadding(4, 10, 4, 8);
    row.cornerRadius = 12;
    row.spacing = 8;
    if (l.current) row.backgroundGradient = hero;
    const main = l.current ? white(1) : c.text;
    const dim = l.current ? white(0.8) : c.dim;
    const time = box(row, true);
    time.size = new Size(40, 0);
    label(time, l.start, Font.boldRoundedSystemFont(13), main);
    label(time, l.end, Font.mediumRoundedSystemFont(12), dim);
    icon(row, l.name, 14, l.current ? white(1) : c.accent);
    const name = box(row, true);
    label(name, l.name, Font.semiboldRoundedSystemFont(14), main);
    if (l.room) label(name, `каб. ${l.room}`, Font.mediumRoundedSystemFont(11), dim);
    row.addSpacer();
    l.marks.slice(0, 2).forEach((m) => chip(row, m, false, false, l.current));
  };

  if (family === "small" || !lessons.length) {
    w.backgroundGradient = hero;
    w.setPadding(14, 14, 14, 14);
    drawHero(w);
    if (diary.note && family !== "small") {
      w.addSpacer(6);
      label(w, diary.note, Font.mediumRoundedSystemFont(10), white(0.8));
    }
    return w;
  }

  if (family === "medium") {
    w.setPadding(10, 10, 10, 10);
    const body = w.addStack();
    body.layoutHorizontally();
    body.spacing = 6;
    const left = box(body, true);
    left.size = new Size(114, 0);
    left.setPadding(11, 11, 11, 9);
    left.cornerRadius = 16;
    left.backgroundGradient = hero;
    drawHero(left);
    const right = box(body, true);
    right.addSpacer();
    visibleLessons(lessons, state.index, diary.note ? 5 : 6).forEach((l) => drawLine(right, l));
    right.addSpacer();
    if (diary.note) {
      const row = box(right);
      row.setPadding(0, 6, 0, 0);
      label(row, diary.note, Font.mediumRoundedSystemFont(9), c.dim);
    }
    return w;
  }

  w.setPadding(14, 8, 12, 8);
  const head = box(w);
  head.setPadding(0, 10, 0, 8);
  label(head, title, Font.boldRoundedSystemFont(22), c.text);
  head.addSpacer();
  label(head, date, Font.semiboldRoundedSystemFont(14), c.accent);
  w.addSpacer(6);
  const cards = lessons.length <= 7;
  visibleLessons(lessons, state.index, cards ? 7 : 11).forEach((l) => (cards ? drawCard : drawLine)(w, l));
  w.addSpacer();
  if (diary.note) {
    const row = box(w);
    row.setPadding(0, 10, 0, 8);
    label(row, diary.note, Font.mediumRoundedSystemFont(10), c.dim);
  }
  return w;
}

// Нажатие на виджет запускает этот скрипт и сразу обновляет данные.
function refreshLink() {
  const url = URLScheme.forRunningScript();
  return `${url}${url.includes("?") ? "&" : "?"}action=refresh`;
}

// ---------- Вход ----------

// Выполняется внутри страницы BilimClass. Ждёт, когда сайт сам запросит расписание и
// оценки, и запоминает параметры и ключ этих двух запросов. known: что уже известно.
function pageHook(known) {
  if (window.__bcw) return;
  const store = (window.__bcw = { schedule: null, marks: null, auth: null, page: null, student: null, renewal: null });

  const show = (text, color) => {
    const box = document.getElementById("bcw") || document.createElement("div");
    box.id = "bcw";
    box.textContent = text;
    box.style.cssText = "position:fixed;left:16px;right:16px;bottom:40px;z-index:2147483647;padding:16px;" +
      "border-radius:16px;color:#fff;font:600 17px -apple-system,sans-serif;text-align:center;pointer-events:none;background:" + color;
    document.body.append(box);
  };

  const keys = (v) => (v && typeof v === "object" ? Object.keys(v).filter((k) => /^[a-z_]{2,30}$/i.test(k)) : []);
  const parse = (text) => {
    try {
      return JSON.parse(text);
    } catch (e) {
      return null;
    }
  };

  const check = (method, url, sent, body, status, text) => {
    try {
      const u = new URL(url, location.href);
      if (status !== 200 || !u.host.endsWith(".bilimclass.kz")) return;
      // Как сайт продлевает вход: только адрес и названия полей, без значений.
      if (/refresh/i.test(u.pathname)) {
        store.renewal = {
          method, host: u.host, path: u.pathname.replace(/[^/]*\d{3}[^/]*/g, "{id}"),
          body: typeof body === "string" ? keys(parse(body)) : [], response: keys(parse(text())),
        };
      }
      const kind = u.host + u.pathname === "api.bilimclass.kz/api/v4/os/clientoffice/schedule" ? "schedule"
        : u.host + u.pathname === "journal-service.bilimclass.kz/diary/quarter" ? "marks" : null;
      if (!kind) return;
      const headers = {};
      for (const k of Object.keys(sent)) headers[k.toLowerCase()] = sent[k];
      store.auth = headers.authorization;
      delete headers.authorization;
      const day = (name) => (u.searchParams.get(name) || "").slice(0, 10);
      const today = kind === "marks" && day("dateFrom") <= known.today && known.today <= day("dateTo");
      // Из нескольких открытых четвертей нужна та, что идёт сейчас.
      if (kind === "schedule" || today || !store.marks || !store.marks.today) store[kind] = { search: u.search, headers, today };
      if (kind === "schedule") {
        store.page = location.href;
        store.student = u.searchParams.get("studentSchoolUuid");
      }

      if (!store.schedule) show("Теперь открой «Расписание»", "#0b7285");
      else if ((store.marks && store.marks.today) || (known.marks && known.student === store.student)) show("Готово! Нажми «Close» вверху", "#14804a");
      else if (store.marks) show("Выбери текущую четверть. Если уже каникулы, нажми «Close»", "#0b7285");
      else show("Расписание есть. Теперь открой «Оценки»", "#0b7285");
    } catch (e) {
      // Не мешаем сайту.
    }
  };

  const realFetch = window.fetch;
  window.fetch = function (input, init) {
    const result = realFetch.apply(this, arguments);
    result.then((res) => {
      const req = input instanceof Request ? input : null;
      const headers = {};
      new Headers((init && init.headers) || (req && req.headers) || {}).forEach((v, k) => (headers[k] = v));
      return res.clone().text().then((t) =>
        check((init && init.method) || (req && req.method) || "GET", req ? req.url : String(input), headers, init && init.body, res.status, () => t));
    }).catch(() => {});
    return result;
  };

  const X = XMLHttpRequest.prototype;
  const { open, send, setRequestHeader } = X;
  const info = new WeakMap();
  X.open = function (method, url) {
    info.set(this, { method, url: String(url), headers: {} });
    return open.apply(this, arguments);
  };
  X.setRequestHeader = function (k, v) {
    const i = info.get(this);
    if (i) i.headers[k] = String(v);
    return setRequestHeader.apply(this, arguments);
  };
  X.send = function (body) {
    const i = info.get(this);
    if (i) {
      this.addEventListener("load", () => check(i.method, i.url, i.headers, body, this.status, () =>
        this.responseType === "json" ? JSON.stringify(this.response) : this.responseText));
    }
    return send.apply(this, arguments);
  };
}

const sleep = (ms) => new Promise((ok) => Timer.schedule(ms, false, ok));

// Открывает сайт и собирает данные входа. show=false: тихо, без окна, до 12 секунд.
// Срабатывает, если сайт сам помнит вход.
async function openSite(old, show, today) {
  const student = old && old.student;
  const known = { marks: Boolean(old && old.marks && coversDay(old.marks.search, today)), student, today };
  const code = `(${pageHook.toString()})(${JSON.stringify(known)}); JSON.stringify(window.__bcw);`;
  const seen = {};
  const web = new WebView();
  let startedAt = 0;
  const tick = async () => {
    // Во время перехода между страницами ответ может не прийти, поэтому ждём не дольше 3 с.
    if (Date.now() - startedAt < 3000) return;
    startedAt = Date.now();
    try {
      const got = JSON.parse(await web.evaluateJavaScript(code));
      for (const k of Object.keys(got)) if (got[k]) seen[k] = got[k];
    } catch (e) {
      // Страница ещё не загрузилась, попробуем в следующий раз.
    }
    startedAt = 0;
  };
  web.loadURL((!show && old && old.page) || SITE).catch(() => {});
  const timer = Timer.schedule(400, true, tick);
  if (show) await web.present(true);
  else for (let i = 0; i < 24 && !seen.schedule; i++) await sleep(500);
  timer.invalidate();
  startedAt = 0;
  await Promise.race([tick(), sleep(3000)]);

  const same = old && (!seen.schedule || seen.student === student);
  const session = {
    auth: seen.auth,
    schedule: seen.schedule || (same ? old.schedule : null),
    marks: seen.marks || (same ? old.marks : null),
    page: seen.page || (same ? old.page : null),
    student: seen.student || student,
  };
  // Другой ученик: чужие сохранённые уроки и оценки не показываем.
  if (session.auth && session.schedule && old && !same) forget([CACHE_KEY]);
  return { session: session.auth && session.schedule ? session : null, renewal: seen.renewal };
}

async function message(title, text, buttons, cancel) {
  const a = new Alert();
  a.title = title;
  a.message = text;
  for (const b of buttons) a.addAction(b);
  if (cancel) a.addCancelAction(cancel);
  return a.presentAlert();
}

async function refreshFlow(now) {
  forget(OLD_KEYS);
  let old = readSaved(SESSION_KEY);
  let { problem, details } = await update(now, WEEKS_AHEAD);
  let renewal = null;

  // Вход кончился: сначала пробуем продлить его без окна.
  if (problem === "Вход устарел" && old.page) {
    const quiet = await openSite(old, false, isoDay(now));
    renewal = quiet.renewal;
    if (quiet.session) {
      save(SESSION_KEY, quiet.session);
      ({ problem, details } = await update(now, WEEKS_AHEAD));
    }
  }

  const current = readSaved(SESSION_KEY);
  const noMarks = !problem && !current.marks;
  if (noMarks || problem === "Нужен вход" || problem === "Вход устарел") {
    const go = await message(
      noMarks ? "Подключить оценки" : "Вход в BilimClass",
      "1. Войди в BilimClass.\n2. Открой «Расписание».\n3. Открой «Оценки», если попросит надпись внизу.\n4. Когда надпись станет зелёной, нажми «Close» вверху.",
      ["Начать"], "Отмена"
    );
    if (go !== 0) return;
    const opened = await openSite(old, true, isoDay(now));
    renewal = opened.renewal || renewal;
    if (!opened.session) {
      await message("Расписание не поймано", "Зайди ещё раз и после входа открой страницу расписания.", ["Понятно"]);
      return;
    }
    save(SESSION_KEY, opened.session);
    ({ problem, details } = await update(now, WEEKS_AHEAD));
  }

  const session = readSaved(SESSION_KEY);
  const { days, marks } = readSaved(CACHE_KEY) || { days: {}, marks: [] };
  const today = ruDate(now);
  const monday = addDays(now, -((now.getDay() + 6) % 7));
  let lessons = 0;
  let found = 0;
  for (let i = 0; i < 7; i++) {
    const date = ruDate(addDays(monday, i));
    if (!days[date]) continue;
    lessons += days[date].lessons.length;
    found += lessonsWithMarks(days, date, marks).filter((l) => l.marks.length).length;
  }
  const byDate = (a, b) => a.split(".").reverse().join().localeCompare(b.split(".").reverse().join());
  const last = marks.map((m) => m.date).filter(Boolean).sort(byDate).pop();
  const counts = {
    lessonsThisWeek: lessons,
    lessonsWithMarks: found,
    marksTotal: marks.length,
    marksToday: marks.filter((m) => m.date === today).length,
    lastMark: last || null,
    matchedById: marks.filter((m) => Object.values(days).some((d) => d.lessons.some((l) => (l.ids || []).includes(m.id)))).length,
  };
  const lines = [];
  if (session && session.marks) {
    lines.push(
      `Уроков на этой неделе: ${lessons}, с оценками: ${found}.`,
      `Оценки за четверть: сайт отдал ${marks.length}, за сегодня ${counts.marksToday}.`
    );
    if (last) lines.push(`Последняя оценка на сайте: ${last}.`);
  } else lines.push(`Уроков на этой неделе: ${lessons}.`, "Оценки не подключены: нажми ещё раз и открой страницу «Оценки».");
  if (problem) lines.unshift(`${problem}.`);
  // Оценок на неделе нет совсем: возможно, это ошибка привязки, поэтому даём отправить счётчики.
  const lost = session && session.marks && lessons > 0 && found === 0;
  const report = details || renewal || lost ? { details, renewal, counts } : null;
  if (report) lines.push("Нажми «Отправить отчёт» и перешли его разработчику виджета. Имени, пароля и ключа входа в нём нет.");
  const pick = await message(problem ? "Обновилось не всё" : "Готово", lines.join("\n"), report ? ["Понятно", "Отправить отчёт"] : ["Понятно"]);
  if (pick === 1) await ShareSheet.present([JSON.stringify(report, null, 1)]);
}

async function signOut() {
  forget([SESSION_KEY, CACHE_KEY, ...OLD_KEYS]);
  // Сайт внутри Scriptable тоже помнит вход.
  const web = new WebView();
  try {
    await Promise.race([web.loadURL(SITE), sleep(10000)]);
    await Promise.race([web.evaluateJavaScript("localStorage.clear(); sessionStorage.clear(); 1"), sleep(3000)]);
  } catch (e) {
    // Нет связи: данные скрипта всё равно уже удалены.
  }
  await message("Готово", "Ключ входа, расписание и оценки удалены из скрипта.", ["Понятно"]);
}

// ---------- Запуск ----------

const now = new Date();
if (config.runsInWidget) {
  Script.setWidget(buildWidget(await loadDiary(now), config.widgetFamily, now));
} else if (args.queryParameters.action === "refresh") {
  await refreshFlow(now);
} else {
  const pick = await message("BilimClass", "", ["Войти и обновить", "Показать средний виджет", "Показать большой виджет", "Выйти"], "Закрыть");
  if (pick === 0) await refreshFlow(now);
  if (pick === 1) await buildWidget(await loadDiary(now), "medium", now).presentMedium();
  if (pick === 2) await buildWidget(await loadDiary(now), "large", now).presentLarge();
  if (pick === 3) await signOut();
}
Script.complete();
