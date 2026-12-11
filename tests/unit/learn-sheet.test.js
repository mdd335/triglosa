/* The vocabulary's area on a phone (src/ui/learn-sheet.js): built on the
   first tap, its list drawn from one reading of the word memory. Read twice,
   the first tap took twice as long (measured 2026-12-02). */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true, url: "http://localhost/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;
globalThis.localStorage = dom.window.localStorage;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.KeyboardEvent = dom.window.KeyboardEvent;
globalThis.TRIGLOSA_SYSTEM = "ios";
/* The sheet is never closed, so its page's look every half minute is let
   go of, or the test would not end. */
const every = globalThis.setInterval;
globalThis.setInterval = (...args) => every(...args).unref();

const { emptyMemory, everyWordACard, withCard, withMeaningLanguages, wordId } = await import("../../src/memory.js");
const { saveSettings } = await import("../../src/platform/store.js");
const { normalizeSettings } = await import("../../src/settings.js");
const { openLearnSheet } = await import("../../src/ui/learn-sheet.js");

test("the vocabulary's first tap reads the word memory once, and a word asked still opens", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false }));
  let memory = emptyMemory();
  for (const [word, meaning] of [["el cajón", "Schublade"], ["la cocina", "Küche"]]) {
    memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning, note: "" } });
  }
  /* As a memory once opened stands: every word a card, each card its
     meaning's language. */
  memory = withMeaningLanguages(everyWordACard(memory, "de"), "de");
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  /* jsdom's storage takes a property set on it for an item: the reads are
     counted on a stand-in. */
  let reads = 0;
  const storage = dom.window.localStorage;
  globalThis.localStorage = {
    getItem: (key) => {
      if (key === "triglosa.memory") reads += 1;
      return storage.getItem(key);
    },
    setItem: (key, value) => storage.setItem(key, value),
    removeItem: (key) => storage.removeItem(key),
  };

  await openLearnSheet("", { makeCard: () => {} });
  const sheet = document.querySelector('[data-area-sheet="vocabulary"]');
  assert.ok(sheet.querySelector(".learn-row"), "the list drawn");
  assert.strictEqual(reads, 1);

  await openLearnSheet(wordId("es", "el cajón"), { makeCard: () => {} });
  assert.strictEqual(sheet.querySelector(".learn-row"), null, "the list left");
  assert.match(sheet.textContent, /el cajón/, "the word asked shown");
  globalThis.localStorage = storage;
});

/* Learning is an area of its own (author 2026-12-03): a sheet beside the
   vocabulary's, built apart, its home what is ready today. */
test("learning's area is a sheet of its own beside the vocabulary's", async () => {
  const { learnSheetBuilt, learnSheetHome } = await import("../../src/ui/learn-sheet.js");
  await openLearnSheet("", { area: "learning", makeCard: () => {} });
  const sheet = document.querySelector('[data-area-sheet="learning"]');
  assert.ok(sheet && sheet !== document.querySelector('[data-area-sheet="vocabulary"]'));
  assert.ok(learnSheetBuilt("learning"));
  assert.ok(sheet.querySelector(".learn-title-row"), "learning's name over it");
  assert.strictEqual(sheet.querySelector(".learn-row"), null, "no list of words");
  assert.ok(sheet.querySelector(".learn-today-row"), "what is ready today");
  learnSheetHome("learning");
  assert.ok(sheet.querySelector(".learn-today-row"), "its start is the same page");
});

test("a second ask while an area's page is still being built waits for it", async () => {
  /* A module of its own, so that nothing of the area stands yet. */
  const fresh = await import("../../src/ui/learn-sheet.js?second-ask");
  const before = document.querySelectorAll('[data-area-sheet="learning"]').length;
  const first = fresh.openLearnSheet("", { area: "learning", makeCard: () => {} });
  const second = fresh.openLearnSheet("", { area: "learning", makeCard: () => {} });
  await Promise.all([first, second]);
  assert.strictEqual(document.querySelectorAll('[data-area-sheet="learning"]').length, before + 1);
});
