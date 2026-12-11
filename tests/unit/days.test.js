/* The days a reader learned on: counted from the answers kept, and drawn
   under "Learning" as a bar that opens into a calendar. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;

const { answersByDay, daySpansOf, enoughDays, shadesOf } = await import("../../src/days.js");
const { daysPanel, percentsOf, STRIP } = await import("../../src/ui/days-view.js");
const { dayOf } = await import("../../src/schedule.js");
const { labels } = await import("../../src/ui/labels.js");

const de = labels("de");
const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 2, 12);

/* A memory whose words were answered on the given days before now, as
   many times as each says; a removed word's answers count nowhere. */
function memoryWith(daysAgo) {
  const words = {};
  daysAgo.forEach(([ago, times], at) => {
    const log = Array.from({ length: times }, (_, one) => [NOW - ago * DAY + one * 1000, 3]);
    words[`es:w${at}`] = { language: "es", word: `w${at}`, cards: { recognize: { log }, produce: { log: log.slice(0, 1) } } };
  });
  words["es:gone"] = { language: "es", word: "gone", removed: true, cards: { recognize: { log: [[NOW, 3]] } } };
  return { words };
}

test("answers are counted by the day they were given, every way of every word, a removed word's not", () => {
  const days = answersByDay(memoryWith([[0, 2], [0, 1], [3, 4]]));
  assert.deepStrictEqual([...days.entries()].sort(), [[dayOf(NOW - 3 * DAY), 5], [dayOf(NOW), 5]]);
  assert.ok(!enoughDays(days));
  assert.ok(enoughDays(answersByDay(memoryWith([[0, 1], [1, 1], [5, 1]]))));
});

test("a day's shade is its quarter among the days learned on; a day without answers none", () => {
  assert.deepStrictEqual(shadesOf([0, 1, 2, 3, 4, 40]), [0, 1, 1, 2, 3, 4]);
  assert.deepStrictEqual(shadesOf([0, 5, 5]), [0, 1, 1]);
});

test("half a year or a year, where the first answer lies further back than half a year", () => {
  const today = dayOf(NOW);
  assert.deepStrictEqual(daySpansOf(new Map([[today - 10, 1]]), today), []);
  assert.deepStrictEqual(daySpansOf(new Map([[today - 200, 1]]), today), ["half", "year"]);
});

test("under Learning, the last thirty days learned on or not and how many; tapped, the calendar", () => {
  const memory = memoryWith([[0, 3], [1, 1], [2, 1], [10, 2], [40, 1], [250, 1]]);
  const shown = [];
  const draw = (view = {}) => daysPanel({ memory, view, text: de, reader: "de", now: NOW }, { show: (next) => shown.push(next) });
  /* Two days: too few. */
  assert.strictEqual(daysPanel({ memory: memoryWith([[0, 1], [1, 1]]), view: {}, text: de, reader: "de", now: NOW }, {}), null);
  let panel = draw();
  const cells = [...panel.querySelectorAll(".days-strip .day-cell")];
  assert.strictEqual(cells.length, STRIP);
  assert.deepStrictEqual(cells.map((one) => one.dataset.shade).filter((shade) => shade !== "0").length, 4);
  assert.strictEqual(cells.at(-1).dataset.shade, "3", "today, learned on");
  assert.strictEqual(panel.querySelector(".days-count").textContent, `4 / ${STRIP}`);
  assert.strictEqual(panel.querySelector(".days-calendar"), null);
  const bar = panel.querySelector(".days-bar");
  assert.strictEqual(bar.title, de.growthShow);
  bar.click();
  /* One chart open at a time: the vocabulary's closes. */
  assert.deepStrictEqual([shown.at(-1).days, shown.at(-1).growth], [true, false]);

  panel = draw({ days: true });
  assert.ok(panel.classList.contains("open"));
  const calendar = [...panel.querySelectorAll(".days-calendar .day-cell")];
  /* Half a year of whole weeks, Monday first; the days after today kept
     free. */
  assert.strictEqual(calendar.length, 26 * 7);
  assert.strictEqual(new Date(Number(calendar[0].dataset.day) * DAY).getUTCDay(), 1);
  assert.strictEqual(calendar.filter((one) => one.classList.contains("later")).length, 6 - ((new Date(NOW).getUTCDay() + 6) % 7));
  /* More than half a year back: the dates switch to a year. */
  const axis = panel.querySelector("button.growth-axis");
  assert.match(axis.firstChild.textContent, /2026/);
  assert.strictEqual(axis.getAttribute("aria-label"), de.growthYear);
  axis.click();
  assert.deepStrictEqual([shown.at(-1).days, shown.at(-1).daysSpan], [true, "year"]);
  const year = draw({ days: true, daysSpan: "year" });
  assert.strictEqual(year.querySelectorAll(".days-calendar .day-cell").length, 53 * 7);
  /* As tall for a year as for half of one: its squares half as wide. */
  assert.strictEqual(year.querySelector(".days-calendar").dataset.span, "year");
  /* The weekdays' letters down the left, Monday first. */
  assert.deepStrictEqual([...panel.querySelectorAll(".days-weekdays span")].map((one) => one.textContent), ["M", "D", "M", "D", "F", "S", "S"]);
});

test("under the pointer a whole week: its dates, its answers a day, and in the bar by how they went", () => {
  const memory = memoryWith([[0, 3], [1, 1], [2, 1], [10, 2], [40, 1]]);
  /* Today: the first answer not known (both ways share it), one with
     difficulty. */
  memory.words["es:w0"].cards.recognize.log[0][1] = 1;
  memory.words["es:w0"].cards.recognize.log[1][1] = 2;
  const panel = daysPanel({ memory, view: { days: true }, text: de, reader: "de", now: NOW }, { show() {} });
  document.body.append(panel);
  const calendar = panel.querySelector(".days-calendar");
  calendar.getBoundingClientRect = () => ({ left: 0, top: 0, width: 260, height: 70 });
  const frame = panel.querySelector(".days-frame");
  frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 260, height: 70 });
  const point = (x, y) => frame.dispatchEvent(Object.assign(new window.Event("pointermove"), { clientX: x, clientY: y }));
  /* Opened, the bar's days in the calendar's shades. */
  const strip = [...panel.querySelectorAll(".days-strip .day-cell")];
  const calendarShade = (day) => panel.querySelector(`.days-calendar .day-cell[data-day="${day}"]`).dataset.shade;
  assert.deepStrictEqual(strip.map((one) => one.dataset.shade), strip.map((one) => calendarShade(one.dataset.day)));
  /* This week, wherever in its column: Monday 30 November to today, the
     2nd — eight answers in three days. */
  point(259, 69);
  assert.match(panel.querySelector(".growth-caption").textContent, /^30.*6\. Dez\.$/);
  assert.strictEqual(panel.querySelector(".growth-words").textContent, de.learnDaysAverage(3));
  assert.ok(panel.querySelector(".days-strip").hidden);
  assert.notStrictEqual(panel.querySelector(".days-ring").style.display, "none");
  const parts = [...panel.querySelectorAll(".days-grades .growth-part")];
  /* Two wrong, one hard, five right: as shares of the eight, a hundred
     together. */
  assert.deepStrictEqual(parts.map((part) => part.hidden ? "" : part.textContent.replace(/\s/g, " ")), ["25 %", "13 %", "62 %"]);
  assert.deepStrictEqual(parts.map((part) => part.style.flexGrow), ["2", "1", "5"]);
  /* In the gap between two columns, a week all the same; away, the days
     again. */
  point(10, 35);
  assert.notStrictEqual(panel.querySelector(".growth-caption").textContent, "");
  frame.dispatchEvent(new window.Event("pointerleave"));
  assert.ok(!panel.querySelector(".days-strip").hidden);
  assert.strictEqual(panel.querySelector(".days-ring").style.display, "none");
  panel.remove();
});

test("in a year's calendar a whole month is pointed at, by its name", () => {
  /* Answers today, and twice on 30 November — the same column as today —
     and one 300 days back, for the year to be offered. */
  const memory = memoryWith([[0, 2], [2, 2], [300, 1]]);
  const panel = daysPanel({ memory, view: { days: true, daysSpan: "year" }, text: de, reader: "de", now: NOW }, { show() {} });
  document.body.append(panel);
  assert.strictEqual(panel.querySelector(".days-calendar").dataset.span, "year");
  const frame = panel.querySelector(".days-frame");
  panel.querySelector(".days-calendar").getBoundingClientRect = () => ({ left: 0, top: 0, width: 530, height: 70 });
  const point = (x, y) => frame.dispatchEvent(Object.assign(new window.Event("pointermove"), { clientX: x, clientY: y }));
  /* The last column's Monday is 30 November: the month, thirty days. */
  point(529, 1);
  assert.strictEqual(panel.querySelector(".growth-caption").textContent, "November");
  assert.strictEqual(panel.querySelector(".growth-words").textContent, de.learnDaysAverage(1));
  /* Its Wednesday is today: December, two days so far, three answers. */
  point(529, 25);
  assert.strictEqual(panel.querySelector(".growth-caption").textContent, "Dezember");
  assert.strictEqual(panel.querySelector(".growth-words").textContent, de.learnDaysAverage(2));
  /* Sunday is still to come: December too. */
  point(529, 69);
  assert.strictEqual(panel.querySelector(".growth-caption").textContent, "Dezember");
  panel.remove();
});

test("the line round a month: stepped where it begins inside a week, round at every corner, just outside its days", () => {
  const memory = memoryWith([[0, 2], [2, 2], [300, 1]]);
  const panel = daysPanel({ memory, view: { days: true, daysSpan: "year" }, text: de, reader: "de", now: NOW }, { show() {} });
  document.body.append(panel);
  const calendar = panel.querySelector(".days-calendar");
  /* Squares 9 wide and tall, 1 apart, the calendar at (100, 50). */
  calendar.getBoundingClientRect = () => ({ left: 100, top: 50, right: 630, bottom: 120, width: 530, height: 70 });
  [...calendar.children].forEach((one, at) => {
    const left = 100 + Math.floor(at / 7) * 10;
    const top = 50 + (at % 7) * 10;
    one.getBoundingClientRect = () => ({ left, top, right: left + 9, bottom: top + 9, width: 9, height: 9 });
  });
  const ring = panel.querySelector(".days-ring");
  const point = (x, y) => panel.querySelector(".days-frame").dispatchEvent(Object.assign(new window.Event("pointermove"), { clientX: x, clientY: y }));
  /* November: Sunday the 1st alone in its column, then four whole weeks,
     then Monday the 30th. Eight corners, each rounded. */
  point(629, 51);
  assert.strictEqual(panel.querySelector(".growth-caption").textContent, "November");
  const d = ring.querySelector("path").getAttribute("d");
  assert.strictEqual((d.match(/Q/g) || []).length, 8);
  assert.strictEqual(ring.getAttribute("viewBox"), "0 0 530 70");
  const numbers = d.match(/-?\d+\.\d+/g).map(Number);
  const xs = numbers.filter((_, at) => at % 2 === 0);
  /* The last column's right edge 1.25 out of its squares (520 + 9). */
  assert.ok(Math.abs(Math.max(...xs) - 530.25) < 0.01);
  panel.remove();
});

test("answers a day are counted in every language", () => {
  assert.strictEqual(de.learnDaysAverage(1), "⌀ 1 Antwort am Tag");
  assert.strictEqual(de.learnDaysAverage(8), "⌀ 8 Antworten am Tag");
  assert.strictEqual(labels("ru").learnDaysAverage(3), "⌀ 3 ответа в день");
  assert.strictEqual(labels("ru").learnDaysAverage(11), "⌀ 11 ответов в день");
});

test("a week's answers as shares always add up to a hundred", () => {
  assert.deepStrictEqual(percentsOf([1, 1, 1]), [34, 33, 33]);
  assert.deepStrictEqual(percentsOf([0, 0, 7]), [0, 0, 100]);
  assert.deepStrictEqual(percentsOf([0, 0, 0]), [0, 0, 0]);
  assert.deepStrictEqual(percentsOf([1, 2, 997]), [0, 0, 100]);
});
