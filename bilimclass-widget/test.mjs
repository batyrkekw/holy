import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("./BilimClass.js", import.meta.url), "utf8");
// Берём только функции, без блока запуска, которому нужен Scriptable.
const library = source.slice(0, source.indexOf("// ---------- Запуск"));
const names = "currentLesson, nextRefresh, visibleLessons, formatPercent, pageRecorder, addToReport, parseLessons, scheduleUrl";
const lib = new Function(`${library}; return { ${names} };`)();

const at = (h, m) => new Date(2026, 0, 12, h, m);
const lessons = [["08:00", "08:45"], ["08:50", "09:35"], ["09:45", "10:30"], ["10:45", "11:30"], ["11:35", "12:20"], ["12:25", "13:10"]]
  .map(([start, end], i) => ({ start, end, name: `Предмет ${i}`, room: "1" }));

test("текущий урок, перемена, конец дня", () => {
  assert.equal(lib.currentLesson(lessons, at(7, 0)), 0);
  assert.equal(lib.currentLesson(lessons, at(9, 0)), 1);
  assert.equal(lib.currentLesson(lessons, at(9, 40)), 2);
  assert.equal(lib.currentLesson(lessons, at(15, 0)), -1);
});

test("обновление на конце урока, но не позже часа", () => {
  assert.deepEqual(lib.nextRefresh(lessons, at(9, 0)), at(9, 35));
  assert.deepEqual(lib.nextRefresh(lessons, at(6, 0)), at(7, 0));
  assert.deepEqual(lib.nextRefresh([], at(9, 0)), at(10, 0));
});

test("текущий урок всегда попадает в видимые строки", () => {
  for (let i = 0; i < lessons.length; i++) {
    assert.equal(lib.visibleLessons(lessons, i, 5).filter((l) => l.now).length, 1);
  }
  assert.equal(lib.visibleLessons(lessons, -1, 5)[0].name, lessons[0].name);
});

test("расписание: нужный день, подгруппы, скрытые уроки, порядок, пустой кабинет", () => {
  const item = (timeStart, label, extra) =>
    ({ subject: { label }, time: { timeStart, timeEnd: "23:00" }, cabinet: { number: 12 }, isVisible: true, ...extra });
  const json = { data: { days: [
    { dateFormat: "11.01.2026", isHoliday: true, schedule: [] },
    { dateFormat: "12.01.2026", isHoliday: false, schedule: [
      item("9:45", "Физика", { cabinet: null }), item("08:00", "Алгебра"), item("08:00", "Алгебра"),
      item("10:00", "Скрытый", { isVisible: false }), item("11:00", "Без времени", { time: null }),
    ] },
  ] } };
  const day = lib.parseLessons(json, "12.01.2026");
  assert.deepEqual(day.lessons.map((l) => [l.start, l.name, l.room]), [["08:00", "Алгебра", "12"], ["9:45", "Физика", ""]]);
  assert.deepEqual(lib.parseLessons(json, "11.01.2026"), { lessons: [], holiday: true });
  assert.deepEqual(lib.parseLessons(json, "01.02.2026"), { lessons: [], holiday: false });
});

test("запрос расписания меняет только дату", () => {
  const url = new URL(lib.scheduleUrl({ params: { schoolId: "1", date: "01.01.2020", groupId: "7" } }, "12.01.2026"));
  assert.deepEqual(Object.fromEntries(url.searchParams), { schoolId: "1", date: "12.01.2026", groupId: "7" });
});

test("проценты", () => {
  assert.equal(lib.formatPercent(66.44), "66,4%");
  assert.equal(lib.formatPercent(0), "0%");
  assert.equal(lib.formatPercent(null), "–");
});

test("отчёт сохраняет структуру и не содержит личных данных", async () => {
  const secrets = ["Ivanov", "Иван", "hunter2", "eyJabc", "030405500123", "87.35", "7771234567", "Алгебра"];
  const reply = {
    token: "eyJabc.def.ghi",
    user: { name: "Иван", iin: "030405500123" },
    byDate: { "2026-01-12": [{ subject: "Алгебра", start: "08:00", percent: 87.35, mark: 5 }] },
    "Ivanov Иван": { phone: "7771234567" },
  };
  const context = vm.createContext({
    URL, URLSearchParams, Headers, Request, Response, setTimeout,
    location: new URL("https://www.bilimclass.kz/login"),
    XMLHttpRequest: class { open() {} send() {} setRequestHeader() {} },
    fetch: async () => new Response(JSON.stringify(reply)),
  });
  context.window = context;
  const tick = () => vm.runInContext(
    `(${lib.pageRecorder})(); JSON.stringify({ records: __bcw.records.splice(0), session: __bcw.session, page: __bcw.page() })`, context);
  tick();
  await context.fetch("https://api.bilimclass.kz/api/v4/school/12345/marks?quarter=2&login=Ivanov&studentId=1234", {
    method: "post",
    headers: { Authorization: "Bearer eyJabc" },
    body: JSON.stringify({ login: "Ivanov", password: "hunter2" }),
  });
  await new Promise((ok) => setTimeout(ok, 20));

  const report = { requests: {}, pages: [], session: null };
  lib.addToReport(report, JSON.parse(tick()));
  const [r] = Object.values(report.requests);
  assert.equal(r.path, "/api/v4/school/{n}/marks");
  assert.equal(r.query.quarter, "2");
  assert.equal(r.query.studentId, "'число'");
  assert.equal(r.headers.authorization, "Bearer …");
  assert.deepEqual(r.response.byDate["{date}"]["[]"], { subject: "text", start: "HH:mm", percent: "float", mark: "int 0-5" });
  for (const s of secrets) assert.ok(!JSON.stringify(report).includes(s), `утечка: ${s}`);
});
