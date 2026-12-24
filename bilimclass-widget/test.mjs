import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("./BilimClass.js", import.meta.url), "utf8");
// Берём только функции, без блока запуска, которому нужен Scriptable.
const library = source.slice(0, source.indexOf("// ---------- Запуск"));
const names = "currentLesson, nextRefresh, visibleLessons, formatPercent, pageRecorder, addToReport, demoDiary";
const lib = new Function(`${library}; return { ${names} };`)();

const at = (h, m) => new Date(2026, 0, 12, h, m);
const { lessons } = lib.demoDiary();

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
    localStorage: { length: 1, key: () => "auth", getItem: () => JSON.stringify(reply) },
    XMLHttpRequest: class { open() {} send() {} setRequestHeader() {} },
    fetch: async () => new Response(JSON.stringify(reply)),
  });
  context.window = context;
  const tick = () => vm.runInContext(
    `(${lib.pageRecorder})(); JSON.stringify({ records: __bcw.records.splice(0), storage: __bcw.storage() })`, context);
  tick();
  await context.fetch("https://api.bilimclass.kz/api/v4/school/12345/marks?quarter=2&login=Ivanov&studentId=1234", {
    method: "post",
    headers: { Authorization: "Bearer eyJabc" },
    body: JSON.stringify({ login: "Ivanov", password: "hunter2" }),
  });
  await new Promise((ok) => setTimeout(ok, 20));

  const report = { requests: {}, storage: {} };
  lib.addToReport(report, JSON.parse(tick()));
  const [r] = Object.values(report.requests);
  assert.equal(r.path, "/api/v4/school/{n}/marks");
  assert.equal(r.query.quarter, "2");
  assert.equal(r.query.studentId, "'число'");
  assert.equal(r.headers.authorization, "Bearer …");
  assert.deepEqual(r.response.byDate["{date}"]["[]"], { subject: "text", start: "HH:mm", percent: "float", mark: "int 0-5" });
  for (const s of secrets) assert.ok(!JSON.stringify(report).includes(s), `утечка: ${s}`);
});
