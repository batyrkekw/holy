// Виджет BilimClass для iPhone (приложение Scriptable).
// Показывает уроки на сегодня, проценты и оценки за четверть.
//
// Вход выполняется на самом сайте BilimClass. Ключ входа хранится только на этом
// телефоне (Keychain) и отправляется только на api.bilimclass.kz. Пароль не сохраняется.
//
// Четвертные оценки ещё не подключены: нужен отчёт о структуре их запроса.

const SITE = "https://www.bilimclass.kz/login";
const SCHEDULE_URL = "https://api.bilimclass.kz/api/v4/os/clientoffice/schedule";
const SESSION_KEY = "bilimclass.session";
const CACHE_KEY = "bilimclass.cache";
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

function parseLessons(json, date) {
  const day = json.data.days.find((d) => d.dateFormat === date);
  if (!day) return { lessons: [], holiday: false };
  const seen = new Set();
  const lessons = (day.schedule || [])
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
  return { lessons, holiday: Boolean(day.isHoliday) };
}

async function loadDiary(now) {
  const empty = { lessons: [], holiday: false, grades: null, failed: true };
  const session = readSaved(SESSION_KEY);
  if (!session) return { ...empty, note: "Открой Scriptable и войди в BilimClass" };

  const date = ruDate(now);
  let problem;
  try {
    const req = new Request(scheduleUrl(session, date));
    req.headers = session.headers;
    req.timeoutInterval = 15;
    const text = await req.loadString();
    const status = req.response.statusCode;
    if (status === 200) {
      const diary = { ...parseLessons(JSON.parse(text), date), grades: null };
      save(CACHE_KEY, { date, time: `${two(now.getHours())}:${two(now.getMinutes())}`, diary });
      return diary;
    }
    problem = status === 401 ? "Вход устарел, войди заново"
      : status === 403 ? "Нет доступа (403), выключи VPN"
      : `Ошибка BilimClass (${status})`;
  } catch (e) {
    problem = "Нет связи с BilimClass";
  }
  const cache = readSaved(CACHE_KEY);
  if (cache && cache.date === date) return { ...cache.diary, note: `${problem}. Данные от ${cache.time}` };
  return { ...empty, note: problem };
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

  const drawLessons = (col) => {
    const title = now.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" });
    label(col, title, Font.semiboldSystemFont(12), c.dim);
    col.addSpacer(6);
    if (!diary.lessons.length) {
      label(col, diary.failed ? "Нет данных" : diary.holiday ? "Выходной" : "Уроков нет", Font.systemFont(13), c.text);
    }
    const current = currentLesson(diary.lessons, now);
    for (const l of visibleLessons(diary.lessons, current, rows)) {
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
    if (!diary.grades) {
      label(col, "Ещё не подключено", Font.systemFont(13), c.dim);
      return;
    }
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

  const body = w.addStack();
  body.layoutHorizontally();
  body.topAlignContent();
  const column = () => {
    const col = body.addStack();
    col.layoutVertically();
    return col;
  };
  if (family === "small") {
    (/оцен|grade/i.test(param || "") ? drawGrades : drawLessons)(column());
  } else {
    drawLessons(column());
    body.addSpacer(16);
    drawGrades(column());
  }
  w.addSpacer();
  if (diary.note) label(w, diary.note, Font.systemFont(9), c.dim).minimumScaleFactor = 0.7;
  return w;
}

// ---------- Вход и отчёт о структуре запросов ----------

// Выполняется внутри страницы BilimClass.
// records: для отчёта, только адреса запросов, названия полей и типы, без значений.
// session: параметры и ключ входа из запроса расписания. В отчёт не попадает,
// остаётся в Keychain этого телефона.
function pageRecorder() {
  if (window.__bcw) return;
  const SECRET = /pass|token|secret|login|user|name|phone|mail|iin|code|otp|key|session|search/i;

  const shape = (v, key, depth) => {
    if (v === null || v === undefined) return "null";
    if (typeof v === "boolean") return "bool";
    if (typeof v === "number") {
      if (!Number.isInteger(v)) return "float";
      return v < 0 ? "int" : v <= 5 ? "int 0-5" : v <= 100 ? "int 0-100" : "int";
    }
    if (typeof v === "string") {
      if (SECRET.test(key || "")) return "text";
      if (/^\d{4}-\d\d-\d\d$/.test(v)) return "YYYY-MM-DD";
      if (/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(v)) return "YYYY-MM-DD" + v[10] + "HH:mm…";
      if (/^\d\d\.\d\d\.\d{4}$/.test(v)) return "DD.MM.YYYY";
      if (/^\d{1,2}:\d\d(:\d\d)?$/.test(v)) return v.length > 5 ? "HH:mm:ss" : "HH:mm";
      if (/^\d+([.,]\d+)?\s?%$/.test(v)) return "'NN%'";
      if (/^\d+([.,]\d+)?$/.test(v)) return "'число'";
      return v === "" ? "''" : "text";
    }
    if (depth > 8) return "…";
    if (Array.isArray(v)) {
      let item = null;
      for (const x of v.slice(0, 10)) item = merge(item, shape(x, key, depth + 1));
      return { "[]": v.length ? item : "пусто" };
    }
    const out = {};
    for (const k of Object.keys(v).slice(0, 80)) {
      // Ключ сам может быть данными: id, дата, имя.
      const safe = /^[A-Za-z_$][A-Za-z0-9_$-]{0,39}$/.test(k) && !/\d{4}/.test(k);
      const name = safe ? k : /^\d+$/.test(k) ? "{n}" : /^\d{4}-\d\d-\d\d$/.test(k) ? "{date}" : "{key}";
      out[name] = merge(out[name], shape(v[k], k, depth + 1));
    }
    return out;
  };

  const merge = (a, b) => {
    if (a === null || a === undefined || a === "null") return b;
    if (b === null || b === undefined || b === "null") return a;
    if (typeof a === "object" && typeof b === "object") {
      const out = { ...a };
      for (const k of Object.keys(b)) out[k] = merge(out[k], b[k]);
      return out;
    }
    if (a === b || typeof a === "object") return a;
    if (typeof b === "object") return b;
    return [...new Set([...a.split(" | "), ...b.split(" | ")])].join(" | ");
  };

  const cleanPath = (p) =>
    p.split("/").map((s) =>
      /^\d+$/.test(s) ? "{n}" : /^[A-Za-z][A-Za-z_.-]{0,39}$|^v\d{1,2}$|^$/.test(s) ? s : "{id}"
    ).join("/");

  // В параметрах оставляем только служебное: короткие числа (год, четверть) и слова-режимы.
  const cleanQuery = (params) => {
    const out = {};
    params.forEach((v, k) => {
      const key = /^[A-Za-z_][\w[\]-]{0,39}$/.test(k) ? k : "{key}";
      const keep = !SECRET.test(k) && /^(\d{1,4}|[a-z_]{1,16})$/.test(v) && !/id$/i.test(k);
      out[key] = keep ? v : shape(v, k, 0);
    });
    return out;
  };

  const parse = (text) => {
    try {
      const v = JSON.parse(text);
      return v && typeof v === "object" ? v : undefined;
    } catch (e) {
      return undefined;
    }
  };

  const bodyShape = (body) => {
    if (body == null) return undefined;
    if (typeof body === "string") {
      const v = parse(body);
      return v ? shape(v, "", 0) : "не JSON";
    }
    if (typeof body.forEach === "function") return cleanQuery(body);
    return "двоичные данные";
  };

  const store = (window.__bcw = { records: [], session: null });

  const record = (method, url, headers, body, status, text) => {
    try {
      const json = parse(text);
      if (!json) return;
      const u = new URL(url, location.href);
      if (status === 200 && u.host === "api.bilimclass.kz" && u.pathname === "/api/v4/os/clientoffice/schedule") {
        store.session = { params: Object.fromEntries(u.searchParams), headers };
      }
      const names = {};
      for (const k of Object.keys(headers)) {
        const low = k.toLowerCase();
        const scheme = low === "authorization" && /^(Bearer|Basic|Token) /i.exec(headers[k]);
        names[low] = scheme ? scheme[1] + " …" : "есть";
      }
      store.records.push({
        method: String(method).toUpperCase(),
        host: u.host,
        path: cleanPath(u.pathname),
        query: cleanQuery(u.searchParams),
        page: cleanPath(location.pathname),
        headers: names,
        body: bodyShape(body),
        status,
        response: shape(json, "", 0),
      });
    } catch (e) {
      // Запись не должна ломать сайт.
    }
  };

  const realFetch = window.fetch;
  window.fetch = function (input, init) {
    const result = realFetch.apply(this, arguments);
    result.then((res) => {
      const req = input instanceof Request ? input : null;
      const headers = {};
      new Headers((init && init.headers) || (req && req.headers) || {}).forEach((v, k) => (headers[k] = v));
      const method = (init && init.method) || (req && req.method) || "GET";
      const body = init && init.body;
      return res.clone().text().then((t) => record(method, req ? req.url : String(input), headers, body, res.status, t));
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
      this.addEventListener("load", () => {
        const type = this.responseType;
        const text = type === "" || type === "text" ? this.responseText
          : type === "json" ? JSON.stringify(this.response) : "";
        record(i.method, i.url, i.headers, body, this.status, text);
      });
    }
    return send.apply(this, arguments);
  };

  store.page = () => cleanPath(location.pathname);
}

const PAGE_TICK = `(${pageRecorder.toString()})();
JSON.stringify({
  records: window.__bcw.records.splice(0),
  session: window.__bcw.session,
  page: window.__bcw.page(),
});`;

// Уже изученное и счётчики посещений в отчёте не нужны.
const SKIP_HOSTS = /(^|\.)(yandex\.ru|sppopups\.com)$/;
const SKIP_PATHS = /\/(login|guest\/article|translate-hash|sendpulse|general-banners|static-modal|microservices|system\/settings|related-children|education-years|group-list|clientoffice\/schedule|client-app-survey\/.*|student_scores)$/;

function addToReport(report, chunk) {
  if (chunk.session) report.session = chunk.session;
  if (!report.pages.includes(chunk.page)) report.pages.push(chunk.page);
  for (const r of chunk.records) {
    if (SKIP_HOSTS.test(r.host) || SKIP_PATHS.test(r.path)) continue;
    const key = [r.method, r.host, r.path, Object.keys(r.query).sort().join(",")].join(" ");
    const old = report.requests[key];
    // Из повторов оставляем самый подробный ответ.
    if (!old || JSON.stringify(r).length > JSON.stringify(old).length) report.requests[key] = r;
  }
}

// Сколько часов живёт вход. Нужно, чтобы понять, как часто придётся входить.
function tokenHours(session) {
  try {
    const body = session.headers[Object.keys(session.headers).find((k) => /^authorization$/i.test(k))]
      .split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { iat, exp } = JSON.parse(Data.fromBase64String(body + "=".repeat((4 - (body.length % 4)) % 4)).toRawString());
    return Math.round((exp - iat) / 360) / 10;
  } catch (e) {
    return null;
  }
}

async function openSite() {
  const report = { requests: {}, pages: [], session: null };
  const web = new WebView();
  let startedAt = 0;
  const tick = async () => {
    // Во время перехода между страницами ответ может не прийти, поэтому ждём не дольше 3 с.
    if (Date.now() - startedAt < 3000) return;
    startedAt = Date.now();
    try {
      addToReport(report, JSON.parse(await web.evaluateJavaScript(PAGE_TICK)));
    } catch (e) {
      // Страница ещё не загрузилась, попробуем в следующий раз.
    }
    startedAt = 0;
  };
  const loading = web.loadURL(SITE).catch(() => {});
  const timer = Timer.schedule(400, true, tick);
  await web.present(true);
  timer.invalidate();
  startedAt = 0;
  await Promise.race([Promise.all([loading, tick()]), new Promise((ok) => Timer.schedule(3000, false, ok))]);
  return report;
}

async function message(title, text, buttons, cancel) {
  const a = new Alert();
  a.title = title;
  a.message = text;
  for (const b of buttons) a.addAction(b);
  if (cancel) a.addCancelAction(cancel);
  return a.presentAlert();
}

async function signInFlow() {
  const go = await message(
    "Вход в BilimClass",
    "1. Войди в BilimClass.\n2. Открой расписание и подожди, пока оно загрузится.\n3. Открой страницу, где видны четвертные оценки и проценты, и тоже подожди.\n4. Нажми «Close» вверху.",
    ["Начать"], "Отмена"
  );
  if (go !== 0) return;
  const seen = await openSite();
  if (seen.session) save(SESSION_KEY, seen.session);
  await message(
    seen.session ? "Расписание подключено" : "Расписание не поймано",
    seen.session ? "Виджет будет показывать настоящие уроки." : "Зайди ещё раз и после входа открой страницу расписания.",
    ["Дальше"]
  );

  const requests = Object.values(seen.requests);
  if (!requests.length) {
    await message("Оценки не записались", "Новых запросов не было. Зайди ещё раз и открой страницу с четвертными оценками.", ["Понятно"]);
    return;
  }
  const text = JSON.stringify({ tokenHours: tokenHours(seen.session), pages: seen.pages, requests }, null, 1);
  const send = await message(
    "Отчёт для оценок",
    `Новых запросов: ${requests.length}. В отчёте только адреса и названия полей, без имени, пароля и самих оценок.`,
    ["Отправить", "Сначала посмотреть"], "Не отправлять"
  );
  if (send === 1) await QuickLook.present(text);
  if (send === 0 || send === 1) await ShareSheet.present([text]);
}

// ---------- Запуск ----------

const now = new Date();
if (config.runsInWidget) {
  Script.setWidget(buildWidget(await loadDiary(now), config.widgetFamily, args.widgetParameter, now));
} else {
  const pick = await message("BilimClass", "", ["Войти и подключить", "Показать средний виджет", "Показать большой виджет", "Выйти"], "Закрыть");
  if (pick === 0) await signInFlow();
  if (pick === 1) await buildWidget(await loadDiary(now), "medium", null, now).presentMedium();
  if (pick === 2) await buildWidget(await loadDiary(now), "large", null, now).presentLarge();
  if (pick === 3) {
    for (const key of [SESSION_KEY, CACHE_KEY]) if (Keychain.contains(key)) Keychain.remove(key);
    await message("Готово", "Ключ входа удалён с телефона.", ["Понятно"]);
  }
}
Script.complete();
