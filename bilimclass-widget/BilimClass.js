// Виджет BilimClass для iPhone (приложение Scriptable).
// Показывает уроки на сегодня. Умеет и колонку оценок, но данные для неё пока не подключены.
//
// Вход выполняется на самом сайте BilimClass. Ключ входа хранится только на этом
// телефоне (Keychain) и отправляется только на api.bilimclass.kz. Пароль не сохраняется.
//
// Вход у BilimClass живёт около 3 часов, поэтому при входе расписание сохраняется
// на несколько недель вперёд и дальше показывается без входа.

const SITE = "https://www.bilimclass.kz/login";
const SCHEDULE_URL = "https://api.bilimclass.kz/api/v4/os/clientoffice/schedule";
const SESSION_KEY = "bilimclass.session";
const CACHE_KEY = "bilimclass.days";
const WEEKS_AHEAD = 4;
const ROWS = { small: 5, medium: 5, large: 12, extraLarge: 12 };

// ---------- Данные ----------

const readSaved = (key) => (Keychain.contains(key) ? JSON.parse(Keychain.get(key)) : null);
const save = (key, value) => Keychain.set(key, JSON.stringify(value));

const two = (n) => String(n).padStart(2, "0");
const ruDate = (d) => `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;

// Тот же запрос, что делает сайт, но на нужную дату.
function scheduleUrl(session, date) {
  const params = { ...session.params, date };
  return SCHEDULE_URL + "?" + Object.keys(params)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`).join("&");
}

const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

function parseLessons(day) {
  const seen = new Set();
  return (day.schedule || [])
    .filter((l) => l.isVisible !== false && l.time && l.time.timeStart && l.time.timeEnd)
    .map((l) => ({
      start: l.time.timeStart,
      end: l.time.timeEnd,
      name: (l.subject && l.subject.label) || "Урок",
      room: String((l.cabinet && (l.cabinet.number || l.cabinet.name)) || ""),
    }))
    // Один урок может прийти дважды, по разу на подгруппу.
    .filter((l) => {
      const key = l.start + l.name;
      return !seen.has(key) && seen.add(key);
    })
    .sort((a, b) => minutes(a.start) - minutes(b.start));
}

// Ответ сайта за неделю: { "24.12.2026": { lessons, holiday }, … }.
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

// Что показать на дату, если свежего ответа нет.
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

// Скачивает недели начиная с текущей. Возвращает текст проблемы или null.
async function updateDays(now, weeks) {
  const session = readSaved(SESSION_KEY);
  if (!session) return "Открой Scriptable и войди в BilimClass";
  const saved = readSaved(CACHE_KEY) || { days: {} };
  let problem = null;
  for (let i = 0; i < weeks && !problem; i++) {
    const date = addDays(now, i * 7);
    try {
      const req = new Request(scheduleUrl(session, ruDate(date)));
      req.headers = session.headers;
      req.timeoutInterval = 15;
      const text = await req.loadString();
      const status = req.response.statusCode;
      if (status === 200) Object.assign(saved.days, parseWeek(JSON.parse(text), date));
      else if (status === 401) problem = "Вход устарел, войди заново";
      else if (status === 403) problem = "Нет доступа (403): выключи VPN или войди заново";
      else problem = `Ошибка BilimClass (${status})`;
    } catch (e) {
      problem = "Нет связи с BilimClass";
    }
    if (!problem && i === 0) saved.updated = ruDate(now).slice(0, 5);
  }
  // Старше 4 недель не храним.
  const keep = {};
  for (let i = -28; i <= 7 * WEEKS_AHEAD + 7; i++) {
    const key = ruDate(addDays(now, i));
    if (saved.days[key]) keep[key] = saved.days[key];
  }
  save(CACHE_KEY, { ...saved, days: keep });
  return problem;
}

async function loadDiary(now) {
  const problem = await updateDays(now, 1);
  const saved = readSaved(CACHE_KEY);
  const day = saved && pickDay(saved.days, now);
  if (!day) return { lessons: [], holiday: false, grades: null, failed: true, note: problem };
  const note = day.from ? `Как ${day.from.slice(0, 5)}. Войди заново, чтобы обновить`
    : problem ? `Обновлено ${saved.updated}` : null;
  return { ...day, grades: null, note };
}

// ---------- Виджет ----------

const minutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

// Урок, который идёт сейчас, а если его нет, то ближайший следующий. -1: уроки кончились.
function currentLesson(lessons, now) {
  const t = now.getHours() * 60 + now.getMinutes();
  return lessons.findIndex((l) => t < minutes(l.end));
}

// Когда перерисовать виджет: на конце текущего урока, но не позже чем через час.
function nextRefresh(lessons, now) {
  const hour = new Date(now.getTime() + 60 * 60 * 1000);
  const i = currentLesson(lessons, now);
  if (i < 0) return hour;
  const end = new Date(now);
  end.setHours(0, minutes(lessons[i].end), 0, 0);
  return end < hour ? end : hour;
}

// Если всё не влезает, показываем окно, в котором есть текущий урок.
function visibleLessons(lessons, current, rows) {
  const from = Math.max(0, Math.min(current, lessons.length - rows));
  return lessons.slice(from, from + rows).map((l, i) => ({ ...l, now: from + i === current }));
}

const formatPercent = (p) =>
  p == null ? "–" : String(Math.round(p * 10) / 10).replace(".", ",") + "%";

function buildWidget(diary, family, param, now) {
  const c = {
    bg: Color.dynamic(new Color("#ffffff"), new Color("#16181d")),
    text: Color.dynamic(new Color("#15171c"), new Color("#f2f3f5")),
    dim: Color.dynamic(new Color("#6b7280"), new Color("#9aa1ad")),
    accent: Color.dynamic(new Color("#1d5fd6"), new Color("#7db0ff")),
    marks: {
      5: Color.dynamic(new Color("#14804a"), new Color("#5fd598")),
      4: Color.dynamic(new Color("#1d5fd6"), new Color("#7db0ff")),
      3: Color.dynamic(new Color("#a35a00"), new Color("#ffb95c")),
      2: Color.dynamic(new Color("#c02626"), new Color("#ff8a8a")),
    },
  };

  const label = (stack, text, font, color) => {
    const t = stack.addText(text);
    t.font = font;
    t.textColor = color;
    t.lineLimit = 1;
    return t;
  };
  const line = (col) => {
    const row = col.addStack();
    row.layoutHorizontally();
    row.centerAlignContent();
    row.spacing = 5;
    return row;
  };

  // Ячейка постоянной ширины: длинное название предмета не должно сжимать цифры.
  const cell = (row, width, text, font, color, right) => {
    const box = row.addStack();
    box.size = new Size(width, 0);
    if (right) box.addSpacer();
    label(box, text, font, color);
    if (!right) box.addSpacer();
  };

  const rows = ROWS[family] || ROWS.medium;

  const drawTitle = (col) => {
    const title = now.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" });
    label(col, title, Font.semiboldSystemFont(12), c.dim);
    col.addSpacer(6);
  };

  const drawLessons = (col, lessons) => {
    if (!diary.lessons.length) {
      label(col, diary.failed ? "Нет данных" : diary.holiday ? "Выходной" : "Уроков нет", Font.systemFont(13), c.text);
    }
    for (const l of lessons) {
      const row = line(col);
      cell(row, 36, l.start, Font.regularMonospacedSystemFont(11), l.now ? c.accent : c.dim);
      label(row, l.name, l.now ? Font.semiboldSystemFont(13) : Font.systemFont(13), l.now ? c.accent : c.text);
      row.addSpacer();
      if (l.room && family !== "small") cell(row, 26, l.room, Font.systemFont(11), c.dim, true);
      col.addSpacer(4);
    }
  };

  const drawGrades = (col) => {
    label(col, diary.quarter ? `${diary.quarter} четверть` : "Четверть", Font.semiboldSystemFont(12), c.dim);
    col.addSpacer(6);
    if (!diary.grades.length) label(col, "Оценок пока нет", Font.systemFont(13), c.text);
    for (const g of diary.grades.slice(0, rows)) {
      const row = line(col);
      label(row, g.name, Font.systemFont(13), c.text);
      row.addSpacer();
      cell(row, 40, formatPercent(g.percent), Font.regularMonospacedSystemFont(11), c.dim, true);
      cell(row, 10, g.mark == null ? "–" : String(g.mark), Font.boldSystemFont(14), c.marks[g.mark] || c.dim, true);
      col.addSpacer(4);
    }
  };

  const w = new ListWidget();
  w.backgroundColor = c.bg;
  w.setPadding(12, 14, 10, 14);
  w.url = "https://www.bilimclass.kz/";
  w.refreshAfterDate = nextRefresh(diary.lessons, now);

  drawTitle(w);
  const body = w.addStack();
  body.layoutHorizontally();
  body.topAlignContent();
  const column = () => {
    const col = body.addStack();
    col.layoutVertically();
    return col;
  };
  // Без оценок средний виджет отдаёт вторую колонку под уроки, чтобы влез весь день.
  const wide = family === "medium" && !diary.grades && diary.lessons.length > rows;
  const lessons = visibleLessons(diary.lessons, currentLesson(diary.lessons, now), wide ? rows * 2 : rows);
  if (family === "small" && diary.grades && /оцен|grade/i.test(param || "")) {
    drawGrades(column());
  } else if (wide) {
    drawLessons(column(), lessons.slice(0, rows));
    body.addSpacer(16);
    drawLessons(column(), lessons.slice(rows));
  } else {
    drawLessons(column(), lessons);
    if (diary.grades && family !== "small") {
      body.addSpacer(16);
      drawGrades(column());
    }
  }
  w.addSpacer();
  if (diary.note) label(w, diary.note, Font.systemFont(9), c.dim).minimumScaleFactor = 0.7;
  return w;
}

// ---------- Вход ----------

// Выполняется внутри страницы BilimClass. Ждёт, когда сайт сам запросит расписание,
// и запоминает параметры и ключ этого запроса. Остальные запросы не трогает.
function pageHook() {
  if (window.__bcw) return;
  const store = (window.__bcw = { session: null });

  const check = (url, headers, status) => {
    try {
      const u = new URL(url, location.href);
      if (status !== 200 || u.host !== "api.bilimclass.kz" || u.pathname !== "/api/v4/os/clientoffice/schedule") return;
      store.session = { params: Object.fromEntries(u.searchParams), headers };
      if (document.getElementById("bcw-done")) return;
      const box = document.createElement("div");
      box.id = "bcw-done";
      box.textContent = "Готово! Нажми «Close» вверху экрана";
      box.style.cssText = "position:fixed;left:16px;right:16px;bottom:40px;z-index:2147483647;padding:16px;" +
        "border-radius:14px;background:#14804a;color:#fff;font:600 17px sans-serif;text-align:center";
      document.body.append(box);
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
      check(req ? req.url : String(input), headers, res.status);
    }).catch(() => {});
    return result;
  };

  const X = XMLHttpRequest.prototype;
  const { open, send, setRequestHeader } = X;
  const info = new WeakMap();
  X.open = function (method, url) {
    info.set(this, { url: String(url), headers: {} });
    return open.apply(this, arguments);
  };
  X.setRequestHeader = function (k, v) {
    const i = info.get(this);
    if (i) i.headers[k] = String(v);
    return setRequestHeader.apply(this, arguments);
  };
  X.send = function () {
    const i = info.get(this);
    if (i) this.addEventListener("load", () => check(i.url, i.headers, this.status));
    return send.apply(this, arguments);
  };
}

const PAGE_TICK = `(${pageHook.toString()})();
JSON.stringify(window.__bcw.session);`;

// Открывает сайт и возвращает данные входа или null.
async function openSite() {
  let session = null;
  const web = new WebView();
  let startedAt = 0;
  const tick = async () => {
    // Во время перехода между страницами ответ может не прийти, поэтому ждём не дольше 3 с.
    if (Date.now() - startedAt < 3000) return;
    startedAt = Date.now();
    try {
      session = JSON.parse(await web.evaluateJavaScript(PAGE_TICK)) || session;
    } catch (e) {
      // Страница ещё не загрузилась, попробуем в следующий раз.
    }
    startedAt = 0;
  };
  web.loadURL(SITE).catch(() => {});
  const timer = Timer.schedule(400, true, tick);
  await web.present(true);
  timer.invalidate();
  startedAt = 0;
  await Promise.race([tick(), new Promise((ok) => Timer.schedule(3000, false, ok))]);
  return session;
}

async function message(title, text, buttons, cancel) {
  const a = new Alert();
  a.title = title;
  a.message = text;
  for (const b of buttons) a.addAction(b);
  if (cancel) a.addCancelAction(cancel);
  return a.presentAlert();
}

async function signInFlow(now) {
  const go = await message(
    "Вход в BilimClass",
    "1. Войди в BilimClass.\n2. Открой расписание.\n3. Когда появится зелёная надпись «Готово», нажми «Close» вверху.",
    ["Начать"], "Отмена"
  );
  if (go !== 0) return;
  const session = await openSite();
  if (!session) {
    await message("Расписание не поймано", "Зайди ещё раз и после входа открой страницу расписания.", ["Понятно"]);
    return;
  }
  save(SESSION_KEY, session);
  const problem = await updateDays(now, WEEKS_AHEAD);
  const { days } = readSaved(CACHE_KEY);
  const last = Object.keys(days).filter((d) => days[d].lessons.length)
    .sort((a, b) => a.split(".").reverse().join().localeCompare(b.split(".").reverse().join())).pop();
  await message(
    problem ? "Скачалось не всё" : "Готово",
    [problem, last ? `Уроки сохранены до ${last}.` : "Уроков в ближайшие недели на сайте нет."].filter(Boolean).join("\n"),
    ["Понятно"]
  );
}

// ---------- Запуск ----------

const now = new Date();
if (config.runsInWidget) {
  Script.setWidget(buildWidget(await loadDiary(now), config.widgetFamily, args.widgetParameter, now));
} else {
  const pick = await message("BilimClass", "", ["Войти и обновить", "Показать средний виджет", "Показать большой виджет", "Выйти"], "Закрыть");
  if (pick === 0) await signInFlow(now);
  if (pick === 1) await buildWidget(await loadDiary(now), "medium", null, now).presentMedium();
  if (pick === 2) await buildWidget(await loadDiary(now), "large", null, now).presentLarge();
  if (pick === 3) {
    for (const key of [SESSION_KEY, CACHE_KEY, "bilimclass.cache"]) if (Keychain.contains(key)) Keychain.remove(key);
    await message("Готово", "Ключ входа и расписание удалены с телефона.", ["Понятно"]);
  }
}
Script.complete();
