import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("./BilimClass.js", import.meta.url), "utf8");
// Берём только функции, без блока запуска, которому нужен Scriptable.
const library = source.slice(0, source.indexOf("// ---------- Запуск"));
const names = "currentLesson, nextRefresh, visibleLessons, formatPercent, parseWeek, pickDay, scheduleUrl";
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
  const week = lib.parseWeek(json, at(9, 0));
  const day = week["12.01.2026"];
  assert.deepEqual(day.lessons.map((l) => [l.start, l.name, l.room]), [["08:00", "Алгебра", "12"], ["9:45", "Физика", ""]]);
  assert.deepEqual(week["11.01.2026"], { lessons: [], holiday: true });
  assert.deepEqual(week["18.01.2026"], { lessons: [], holiday: false });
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

test("без входа: сегодняшний день, потом тот же день прошлых недель", () => {
  const lesson = (name) => ({ lessons: [{ name }], holiday: false });
  const empty = { lessons: [], holiday: true };
  assert.equal(lib.pickDay({ "12.01.2026": lesson("А"), "05.01.2026": lesson("Б") }, at(9, 0)).lessons[0].name, "А");
  assert.equal(lib.pickDay({ "12.01.2026": empty, "05.01.2026": lesson("Б") }, at(9, 0)).lessons.length, 0);
  const old = lib.pickDay({ "05.01.2026": empty, "29.12.2025": lesson("В") }, at(9, 0));
  assert.deepEqual([old.lessons[0].name, old.from], ["В", "29.12.2025"]);
  assert.equal(lib.pickDay({ "13.01.2026": lesson("Г") }, at(9, 0)), null);
});
