import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("./BilimClass.js", import.meta.url), "utf8");
// Берём только функции, без блока запуска, которому нужен Scriptable.
const library = source.slice(0, source.indexOf("// ---------- Запуск"));
const names = "dayState, nextRefresh, visibleLessons, parseWeek, parseMarks, lessonsWithMarks, markText, pickDay, scheduleUrl, marksUrls, describeFailure, iconName";
const lib = new Function(`${library}; return { ${names} };`)();

const at = (h, m) => new Date(2026, 0, 12, h, m);
const lessons = [["08:00", "08:45"], ["08:50", "09:35"], ["09:45", "10:30"], ["10:45", "11:30"], ["11:35", "12:20"], ["12:25", "13:10"]]
  .map(([start, end], i) => ({ start, end, name: `Предмет ${i}`, room: "1" }));

test("урок, перемена, утро, конец дня", () => {
  assert.deepEqual(lib.dayState(lessons, at(7, 0)), { index: 0, kind: "next" });
  assert.deepEqual(lib.dayState(lessons, at(9, 0)), { index: 1, kind: "now" });
  assert.deepEqual(lib.dayState(lessons, at(9, 35)), { index: 2, kind: "next" });
  assert.deepEqual(lib.dayState(lessons, at(15, 0)), { index: -1, kind: "done" });
});

test("обновление к звонку, в школе не реже 15 минут", () => {
  assert.deepEqual(lib.nextRefresh(lessons, at(9, 30)), at(9, 35));
  assert.deepEqual(lib.nextRefresh(lessons, at(9, 0)), at(9, 15));
  assert.deepEqual(lib.nextRefresh(lessons, at(14, 0)), at(14, 15));
  assert.deepEqual(lib.nextRefresh(lessons, at(6, 0)), at(7, 0));
  assert.deepEqual(lib.nextRefresh([], at(9, 0)), at(10, 0));
});

test("текущий урок всегда попадает в видимые строки, вечером видны последние", () => {
  for (let i = 0; i < lessons.length; i++) {
    assert.equal(lib.visibleLessons(lessons, i, 4).filter((l) => l.current).length, 1);
  }
  assert.equal(lib.visibleLessons(lessons, -1, 4).at(-1).name, "Предмет 5");
  assert.equal(lib.visibleLessons(lessons, 3, 9).length, 6);
});

test("расписание: нужный день, подгруппы, скрытые уроки, порядок, пустой кабинет", () => {
  const item = (timeStart, label, id, extra) =>
    ({ subject: { label }, scheduleUuid: id, time: { timeStart, timeEnd: "23:00" }, cabinet: { number: 12 }, isVisible: true, ...extra });
  const json = { data: { days: [
    { dateFormat: "11.01.2026", isHoliday: true, schedule: [] },
    { dateFormat: "12.01.2026", isHoliday: false, schedule: [
      item("9:45", "Физика", "f", { cabinet: null }), item("08:00", "Алгебра", "a1"), item("08:00", "Алгебра", "a2"),
      item("10:00", "Скрытый", "h", { isVisible: false }), item("11:00", "Без времени", "n", { time: null }),
    ] },
  ] } };
  const week = lib.parseWeek(json, at(9, 0));
  assert.deepEqual(week["12.01.2026"].lessons.map((l) => [l.start, l.name, l.room, l.ids]),
    [["08:00", "Алгебра", "12", ["a1", "a2"]], ["9:45", "Физика", "", ["f"]]]);
  assert.deepEqual(week["11.01.2026"], { lessons: [], holiday: true });
  assert.deepEqual(week["18.01.2026"], { lessons: [], holiday: false });
});

test("оценки: разбор, пустые пропускаются, подписи", () => {
  const none = { mark: null, markMax: null };
  const marks = lib.parseMarks({ data: {
    a2: { scheduleUuid: "a2", formattedScore: { mark: 9, markMax: 10, subjectId: 7, date: "2026-01-12T08:00:00" }, sor: { mark: 0, markMax: 20 }, soch: none, po: none },
    f: { scheduleUuid: "f", formattedScore: none, sor: none, soch: none, po: null },
  } });
  assert.equal(marks.length, 1);
  assert.deepEqual([marks[0].id, marks[0].date, marks[0].subjectId], ["a2", "12.01.2026", 7]);
  assert.deepEqual(marks[0].marks.map((m) => lib.markText(m)), ["9", "СОР 0/20"]);
  assert.deepEqual(lib.parseMarks({ data: [] }), []);
  assert.equal(lib.markText({ label: "СОЧ", mark: 25, max: 30 }, true), "25/30");
  assert.equal(lib.markText({ label: "", mark: 4, max: 5 }), "4/5");
});

test("оценки: сначала по коду урока, потом по дате и предмету", () => {
  const lesson = (subjectId, ...ids) => ({ subjectId, ids });
  const days = {
    "12.01.2026": { lessons: [lesson(1, "a1", "a2"), lesson(2, "g1"), lesson(2, "g2"), lesson(3, "h")] },
    "13.01.2026": { lessons: [lesson(1, "b")] },
  };
  const mark = (id, date, subjectId, value) => ({ id, date, subjectId, marks: [{ label: "", mark: value, max: 10 }] });
  const show = (date, marks) => lib.lessonsWithMarks(days, date, marks).map((l) => l.marks.map((m) => m.mark));
  assert.deepEqual(show("12.01.2026", [mark("a2", "12.01.2026", 1, 9), mark("g2", "15.01.2026", 2, 8)]), [[9], [], [8], []]);
  // Чужие коды: два урока подряд заполняются по порядку, другая дата не попадает.
  assert.deepEqual(show("12.01.2026", [mark("x", "12.01.2026", 2, 5), mark("y", "12.01.2026", 2, 6), mark("z", "13.01.2026", 3, 7)]), [[], [5], [6], []]);
  // Урок другого дня, оценённый сегодня, не переезжает на сегодня.
  assert.deepEqual(show("12.01.2026", [mark("b", "12.01.2026", 1, 4)]), [[], [], [], []]);
});

test("запросы: меняются только даты, остальное как у сайта", () => {
  assert.equal(lib.scheduleUrl({ search: "?schoolId=1&date=01.01.2020&x[]=a&x[]=b" }, at(9, 0)).split("?")[1],
    "schoolId=1&date=12.01.2026&x[]=a&x[]=b");
  const same = "?userId=u&dateFrom=2026-01-08T00:00:00.000Z&dateTo=2026-03-20T23:59:59.000Z";
  assert.deepEqual(lib.marksUrls({ search: same }, at(9, 0)).map((u) => "?" + u.split("?")[1]), [same]);
  const old = "?userId=u&dateFrom=2025-11-05T00:00:00%2B05:00&dateTo=2025-12-30T23:59:59%2B05:00";
  const [moved, quarter] = lib.marksUrls({ search: old }, at(9, 0));
  assert.deepEqual(Object.fromEntries(new URL(moved).searchParams),
    { userId: "u", dateFrom: "2026-01-05T00:00:00+05:00", dateTo: "2026-01-19T23:59:59+05:00" });
  assert.ok(quarter.endsWith(old));
});

test("описание ошибки не содержит личных данных", () => {
  const text = JSON.stringify(lib.describeFailure(
    "https://journal-service.bilimclass.kz/diary/quarter?userId=abc-123&dateFrom=2026-01-05",
    { headers: { "x-school-id": "55555", external: "true" } }, 500, JSON.stringify({ message: "Нет ученика Иван 030405", data: null })));
  for (const s of ["abc", "123", "55555", "Иван", "030405"]) assert.ok(!text.includes(s), s);
  for (const s of ["2026-01-05", "message, data", "500", "userId=aaa-999"]) assert.ok(text.includes(s), s);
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

test("значки предметов на русском и казахском", () => {
  assert.equal(lib.iconName("Физика"), "atom");
  assert.equal(lib.iconName("Физическая культура"), "figure.run");
  assert.equal(lib.iconName("Дене шынықтыру"), "figure.run");
  assert.equal(lib.iconName("Қазақстан тарихы"), "building.columns.fill");
  assert.equal(lib.iconName("Ағылшын тілі"), "character.bubble.fill");
  assert.equal(lib.iconName("Что-то новое"), "book.fill");
});
