/* A word's last answers on its page: a square an answer, the newest at
   the right, a row a way it is asked. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;

const { answersPanel, LAST_ANSWERS } = await import("../../src/ui/answers-view.js");
const { labels } = await import("../../src/ui/labels.js");

const de = labels("de");
const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 2, 12);
const logOf = (grades) => grades.map((grade, at) => [NOW - (grades.length - at) * DAY, grade]);
const entryWith = (cards, direction) => ({ language: "es", word: "el desafío", ...(direction ? { direction } : {}), cards });
const tones = (row) => [...row.querySelectorAll(".word-answer")].map((one) => one.dataset.tone);

test("a row a way, named where there are two, the answers in order, the newest last", () => {
  const panel = answersPanel({ entry: entryWith({ recognize: { log: logOf([3, 3, 2]) }, produce: { log: logOf([1, 3]) } }), text: de, reader: "de" });
  assert.strictEqual(panel.querySelector(".name").textContent, "Letzte Antworten");
  const rows = [...panel.querySelectorAll(".word-answers-row")];
  assert.deepStrictEqual(rows.map((row) => row.querySelector(".word-answers-way").textContent), ["Spanisch → Deutsch", "Deutsch → Spanisch"]);
  assert.deepStrictEqual(rows.map(tones), [["right", "right", "hard"], ["wrong", "right"]]);
  /* Under the pointer a square names its day and answer. */
  assert.match(rows[1].querySelector(".word-answer").title, /Nicht gewusst$/);
});

test("only the last twenty; one way asked, one row without a name; nothing answered, nothing", () => {
  const many = Array.from({ length: 30 }, (_, at) => (at === 29 ? 1 : 3));
  const panel = answersPanel({ entry: entryWith({ recognize: { log: logOf(many) }, produce: { log: logOf([3]) } }, "recognize"), text: de, reader: "de" });
  const rows = [...panel.querySelectorAll(".word-answers-row")];
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].querySelector(".word-answers-way"), null);
  assert.strictEqual(tones(rows[0]).length, LAST_ANSWERS);
  assert.strictEqual(tones(rows[0]).at(-1), "wrong");
  assert.strictEqual(answersPanel({ entry: entryWith({}), text: de, reader: "de" }), null);
});

test("asked both ways with one not yet answered: its one row named all the same", () => {
  const panel = answersPanel({ entry: entryWith({ produce: { log: logOf([3, 3]) } }), text: de, reader: "de" });
  const rows = [...panel.querySelectorAll(".word-answers-row")];
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].querySelector(".word-answers-way").textContent, "Deutsch → Spanisch");
});
