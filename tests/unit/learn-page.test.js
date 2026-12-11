/* The vocabulary page's ways (src/ui/learn-page.js): a language's line to
   its page, out of the reviews back to it, out of it to the list, a
   reminder to the list, and whether the list is what stands. */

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

const { emptyMemory, withCard } = await import("../../src/memory.js");
const { saveSettings } = await import("../../src/platform/store.js");
const { normalizeSettings } = await import("../../src/settings.js");
const { roundStore } = await import("../../src/platform/kept.js");
const { LIST_ASKED, REVIEW_ASKED, learnPage: openLearnPage } = await import("../../src/ui/learn-page.js");

/* Every page a test opens is stopped after it, failed or not: its reviews
   look again every half minute, which would keep this file from ending.
   One stopped already is not stopped twice. */
const started = [];
const learnPage = async (...args) => {
  const page = await openLearnPage(...args);
  const stop = page.stop;
  let stopped = false;
  page.stop = () => {
    if (!stopped) stop();
    stopped = true;
  };
  started.push(page);
  return page;
};
test.afterEach(() => {
  while (started.length) started.pop().stop();
});

test("a language's line leads to its page, the reviews back to it, the page to the list; a reminder to the list", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false }));
  let memory = emptyMemory();
  for (const [word, meaning] of [["el cajón", "Schublade"], ["la cocina", "Küche"]]) {
    memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning, note: "" } });
  }
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const root = document.createElement("div");
  document.body.append(root);
  const heard = [];
  const page = await learnPage({ root, makeCard: () => {}, inWindow: false, onList: (shown) => heard.push(shown) });
  assert.strictEqual(heard.at(-1), true);
  root.querySelector(".learn-today-row").click();
  assert.ok(root.querySelector(".learn-ways"));
  assert.strictEqual(heard.at(-1), false);
  root.querySelector(".learn-way button[data-icon=review]").click();
  assert.ok(root.querySelector(".learn-review-card"));
  root.querySelector(".way-back").click();
  assert.ok(root.querySelector(".learn-ways"), "out of the reviews to the language's page");
  root.querySelector(".way-back").click();
  assert.ok(root.querySelector(".learn-today-row"), "out of the page to the list");
  assert.strictEqual(heard.at(-1), true);
  /* The menu bar's line of a language: its page. */
  await page.open(`${REVIEW_ASKED}:es`);
  assert.ok(root.querySelector(".learn-ways"));
  /* …with nothing ready in it too: sentences are always to be had
     (author 2026-12-01). */
  await page.open(LIST_ASKED);
  await page.open(`${REVIEW_ASKED}:fr`);
  assert.ok(root.querySelector(".learn-ways"));
  /* A reminder: the list, whatever stood. */
  await page.open(LIST_ASKED);
  assert.ok(root.querySelector(".learn-today-row"));
  assert.strictEqual(root.querySelector(".learn-ways"), null);
});

test("back from a word, its card corrected or not, the list stands where it was left; the word's way back names the vocabulary", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false }));
  let memory = emptyMemory();
  for (const [word, meaning] of [["el cajón", "Schublade"], ["la cocina", "Küche"]]) {
    memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning, note: "" } });
  }
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const root = document.createElement("div");
  /* jsdom scrolls nothing: the place kept as a plain value. */
  let top = 0;
  Object.defineProperty(root, "scrollTop", { get: () => top, set: (value) => { top = value; } });
  document.body.append(root);
  await learnPage({ root, makeCard: () => {}, inWindow: false });
  top = 340;
  root.querySelector(".learn-row").click();
  assert.strictEqual(top, 0, "a word opens at its top");
  assert.strictEqual(root.querySelector(".way-back").textContent, "Vokabular");
  root.querySelector(".way-back").click();
  assert.ok(root.querySelector(".learn-row"));
  assert.strictEqual(top, 340, "back where the list was left");
  /* Its card corrected on the way. */
  root.querySelector(".learn-row").click();
  top = 120;
  root.querySelector(".learn-actions button[data-icon=edit]").click();
  root.querySelector(".learn-discard").click();
  assert.ok(root.querySelector(".learn-entry"));
  root.querySelector(".way-back").click();
  assert.strictEqual(top, 340, "back where the list was left, past a card corrected");
});

test("in the phone's sheet the reviews' answers stand under the part that scrolls, one row at a time, and go with the reviews", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false }));
  let memory = emptyMemory();
  for (const [word, meaning] of [["el cajón", "Schublade"], ["la cocina", "Küche"]]) {
    memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning, note: "" } });
  }
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const sheet = document.createElement("div");
  const root = document.createElement("div");
  sheet.append(root);
  document.body.append(sheet);
  const page = await learnPage({ root, makeCard: () => {}, inWindow: false, feet: sheet });
  await page.open(`${REVIEW_ASKED}:es`);
  root.querySelector(".learn-way button[data-icon=review]").click();
  assert.ok(root.querySelector(".learn-review-card"));
  assert.strictEqual(root.querySelector(".learn-review-bar"), null, "not inside the scroller");
  assert.strictEqual(sheet.querySelectorAll(":scope > .learn-review-bar").length, 1);
  assert.ok(sheet.lastElementChild.classList.contains("learn-review-bar"));
  /* Shown: drawn anew, still one row. */
  sheet.querySelector(".learn-review-answers button").click();
  assert.strictEqual(sheet.querySelectorAll(".learn-review-bar").length, 1);
  root.querySelector(".way-back").click();
  assert.strictEqual(sheet.querySelector(".learn-review-bar"), null, "gone with the reviews");
  /* A word taken off: its note over the areas' bar, out of the sheet, one
     at a time, and gone with the list (author 2026-12-01). */
  await page.open(LIST_ASKED);
  await page.open(Object.keys(memory.words)[0]);
  root.querySelector("button[data-icon=remove]").click();
  for (let tries = 0; tries < 20 && !document.querySelector("body > .learn-removed"); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.strictEqual(document.querySelectorAll("body > .learn-removed").length, 1);
  assert.strictEqual(sheet.querySelector(".learn-removed"), null);
  root.querySelector(".learn-row")?.click();
  for (let tries = 0; tries < 20 && document.querySelector("body > .learn-removed"); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.strictEqual(document.querySelector("body > .learn-removed"), null, "gone once the list is left");
  sheet.remove();
});

test("a word taken off shows its note with the way back in the vocabulary's and learning's areas alike, and on the list that emptied", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false }));
  for (const part of ["words", "learning", ""]) {
    let memory = emptyMemory();
    memory = withCard(memory, { language: "es", word: "el cajón", now: Date.now() - 3600e3, card: { meaning: "Schublade", note: "" } });
    localStorage.setItem("triglosa.memory", JSON.stringify(memory));
    const sheet = document.createElement("div");
    const root = document.createElement("div");
    sheet.append(root);
    document.body.append(sheet);
    const page = await learnPage({ root, makeCard: () => {}, inWindow: part === "", feet: part ? sheet : null, part, leaveFromList: part === "" });
    try {
      await page.open(Object.keys(memory.words)[0]);
      root.querySelector("button[data-icon=remove]").click();
      for (let tries = 0; tries < 20 && !document.querySelector(".learn-removed"); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
      const note = document.querySelector(".learn-removed");
      assert.ok(note, `a note for part "${part}"`);
      assert.ok(note.querySelector("button"), "with its way back");
    } finally {
      page.stop();
    }
    sheet.remove();
    document.querySelector("body > .learn-removed")?.remove();
  }
});

test("reviews left without being ended are gone back into from the language's line, the answer shown and the last answer still to be taken back; ended, the line leads to the page", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false }));
  let memory = emptyMemory();
  for (const [word, meaning] of [["el cajón", "Schublade"], ["la cocina", "Küche"], ["la mesa", "Tisch"]]) {
    memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning, note: "" } });
  }
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const root = document.createElement("div");
  document.body.append(root);
  const page = await learnPage({ root, makeCard: () => {}, inWindow: false });
  const answers = () => root.querySelectorAll(".learn-review-answers button").length;
  const settle = async () => { for (let tries = 0; tries < 5; tries += 1) await new Promise((resolve) => setTimeout(resolve, 5)); };
  root.querySelector(".learn-today-row").click();
  root.querySelector(".learn-way button[data-icon=review]").click();
  root.querySelector(".learn-review-answers button").click();
  root.querySelectorAll(".learn-review-answers button")[2].click();
  await settle();
  assert.ok(root.querySelector(".learn-undo"), "the answer can be taken back");
  root.querySelector(".learn-review-answers button").click();
  assert.strictEqual(answers(), 3, "the next answer shown");
  const asked = root.querySelector(".learn-review-card").textContent;
  /* Out to the list, as the phone's area tapped again or a reminder. */
  await page.open(LIST_ASKED);
  assert.ok(root.querySelector(".learn-today-row"));
  root.querySelector(".learn-today-row").click();
  assert.ok(root.querySelector(".learn-review-card"), "back in the reviews");
  assert.strictEqual(root.querySelector(".learn-review-card").textContent, asked, "at the same card");
  assert.strictEqual(answers(), 3, "its answer still shown");
  assert.ok(root.querySelector(".learn-undo"), "the last answer still to be taken back");
  /* The menu bar's line of the language: the same. */
  await page.open(LIST_ASKED);
  await page.open(`${REVIEW_ASKED}:es`);
  assert.ok(root.querySelector(".learn-review-card"));
  /* Asked while they stand: they stay. */
  await page.open(`${REVIEW_ASKED}:es`);
  assert.strictEqual(answers(), 3);
  /* Ended on their way out: the line leads to the page. */
  root.querySelector(".way-back").click();
  assert.ok(root.querySelector(".learn-ways"));
  root.querySelector(".way-back").click();
  root.querySelector(".learn-today-row").click();
  assert.ok(root.querySelector(".learn-ways"), "ended: the language's page");
  root.remove();
});

test("reviews left are gone back into after the window was closed and opened again, past another language's page; ended, they are not kept", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es", "ru"], welcome: false }));
  let memory = emptyMemory();
  for (const [word, meaning] of [["el cajón", "Schublade"], ["la cocina", "Küche"], ["la mesa", "Tisch"]]) {
    memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning, note: "" } });
  }
  memory = withCard(memory, { language: "ru", word: "стол", now: Date.now() - 3600e3, card: { meaning: "Tisch", note: "" } });
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const settle = async () => { for (let tries = 0; tries < 5; tries += 1) await new Promise((resolve) => setTimeout(resolve, 5)); };
  const answers = (root) => root.querySelectorAll(".learn-review-answers button").length;
  let root = document.createElement("div");
  document.body.append(root);
  let page = await learnPage({ root, makeCard: () => {}, inWindow: false });
  await page.open(`${REVIEW_ASKED}:es`);
  root.querySelector(".learn-way button[data-icon=review]").click();
  root.querySelector(".learn-review-answers button").click();
  root.querySelectorAll(".learn-review-answers button")[2].click();
  await settle();
  root.querySelector(".learn-review-answers button").click();
  const asked = root.querySelector(".learn-review-card").textContent;
  /* The window closed in the middle of them. */
  root.remove();
  root = document.createElement("div");
  document.body.append(root);
  page = await learnPage({ root, makeCard: () => {}, inWindow: false });
  await page.open(`${REVIEW_ASKED}:ru`);
  assert.ok(root.querySelector(".learn-ways"), "another language: its page");
  await page.open(`${REVIEW_ASKED}:es`);
  assert.strictEqual(root.querySelector(".learn-review-card")?.textContent, asked, "back at the same card");
  assert.strictEqual(answers(root), 3, "its answer still shown");
  assert.ok(root.querySelector(".learn-undo"), "the last answer still to be taken back");
  /* Ended, then the window closed: the page. */
  root.querySelector(".way-back").click();
  root.remove();
  root = document.createElement("div");
  document.body.append(root);
  page = await learnPage({ root, makeCard: () => {}, inWindow: false });
  await page.open(`${REVIEW_ASKED}:es`);
  assert.ok(root.querySelector(".learn-ways"), "ended: not kept");
  root.remove();
});

test("voices arriving while the page is still being set up break nothing", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false }));
  localStorage.setItem("triglosa.memory", JSON.stringify(emptyMemory()));
  /* A system that has no voices at first and announces them at once, while
     the page is still being set up. */
  let voices = [];
  const synth = {
    getVoices: () => voices,
    set onvoiceschanged(handler) {
      voices = [{ lang: "es-ES", name: "Mónica", localService: true }];
      handler();
    },
  };
  const before = { synth: globalThis.speechSynthesis, utterance: globalThis.SpeechSynthesisUtterance };
  globalThis.speechSynthesis = synth;
  globalThis.SpeechSynthesisUtterance = class {};
  try {
    const root = document.createElement("div");
    document.body.append(root);
    await learnPage({ root, makeCard: () => {}, inWindow: false });
    assert.ok(root.childElementCount > 0, "the page stands");
  } finally {
    globalThis.speechSynthesis = before.synth;
    globalThis.SpeechSynthesisUtterance = before.utterance;
  }
});

test("pressing the story's start twice asks for one story", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false, endpoint: "http://localhost:9/v1", model: "m" }));
  let memory = emptyMemory();
  for (const [word, meaning] of [["el cajón", "Schublade"], ["la cocina", "Küche"]]) {
    memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning, note: "" } });
  }
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const asked = [];
  const before = globalThis.fetch;
  globalThis.fetch = async (url) => {
    asked.push(url);
    throw new Error("offline");
  };
  try {
    const root = document.createElement("div");
    document.body.append(root);
    await learnPage({ root, makeCard: () => {}, inWindow: false });
    root.querySelector(".learn-today-row").click();
    const start = root.querySelector(".learn-way button[data-icon=story]");
    assert.ok(start && !start.disabled);
    start.click();
    start.click();
    await new Promise((done) => setTimeout(done, 100));
    assert.ok(root.querySelector(".practice-fault, .practice-waiting"), "the story's page stands");
    assert.strictEqual(asked.length, 1, "one story asked for, not two");
  } finally {
    globalThis.fetch = before;
  }
});

test("closing the window inside the moment before the story is kept writes it at once", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false, endpoint: "http://localhost:9/v1", model: "m" }));
  let memory = emptyMemory();
  for (const [word, meaning] of [["el cajón", "Schublade"], ["la cocina", "Küche"]]) {
    memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning, note: "" } });
  }
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const before = { fetch: globalThis.fetch, write: roundStore.write };
  globalThis.fetch = async () => { throw new Error("offline"); };
  const written = [];
  roundStore.write = async (language) => { written.push(language); };
  try {
    const root = document.createElement("div");
    document.body.append(root);
    await learnPage({ root, makeCard: () => {}, inWindow: false });
    root.querySelector(".learn-today-row").click();
    root.querySelector(".learn-way button[data-icon=story]").click();
    await new Promise((done) => setTimeout(done, 20));
    const early = written.length;
    window.dispatchEvent(new window.Event("pagehide"));
    assert.ok(written.length > early, "written without waiting out the pause");
  } finally {
    globalThis.fetch = before.fetch;
    roundStore.write = before.write;
  }
});

test("on a computer the note that a word was taken off is fixed at the window's foot, not placed under the list", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../../src/ui/style.css", import.meta.url), "utf8");
  const rule = css.match(/:root:not\(\[data-system="ios"\]\) \.learn-removed \{([^}]*)\}/);
  assert.ok(rule, "a rule of its own for computers");
  assert.match(rule[1], /position:\s*fixed/);
  assert.match(rule[1], /bottom:/);
  assert.doesNotMatch(css.replace(rule[0], ""), /\n\.learn-removed \{[^}]*position:\s*sticky/);
});

test("a help card that is closed takes no room: not drawn at all, so a card below its mark cannot make the page scroll", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../../src/ui/style.css", import.meta.url), "utf8");
  const base = css.match(/\n\.learn-review-help-card \{([^}]*)\}/);
  assert.ok(base, "the card's own rule");
  assert.match(base[1], /display:\s*none/);
  for (const open of [
    /\n\.learn-review-help:has\(\.learn-review-help-mark\[aria-expanded="true"\]\) \.learn-review-help-card \{([^}]*)\}/,
    /\n\s*\.learn-review-help\.hover-open \.learn-review-help-card \{([^}]*)\}/,
  ]) {
    const rule = css.match(open);
    assert.ok(rule, `a rule that opens it: ${open}`);
    assert.match(rule[1], /display:\s*block/);
  }
});

test("a word picked in a review's example opens its page in the vocabulary, the way back leading to the card; in a word's page, that page's way back", async () => {
  const { wordOpenedFrom } = await import("../../src/ui/learn-page.js");
  const review = { language: "ru", review: true, shown: true, card: "ru:можно", word: "", editing: false };
  const opened = wordOpenedFrom(review, "из");
  assert.strictEqual(opened.review, false, "the review gives way, or the page is never drawn");
  assert.strictEqual(opened.word, "из");
  assert.strictEqual(opened.fromReview, true);
  assert.strictEqual(opened.card, "ru:можно", "back at the same card");
  const story = { language: "ru", practice: true, review: false, word: "" };
  assert.deepStrictEqual(wordOpenedFrom(story, "из"), { language: "ru", practice: false, review: false, word: "из", editing: false, fromPractice: true });
  /* Picked in a word's page: its way back, not a story never begun. */
  const page = { language: "ru", review: false, word: "можно", editing: false, fromReview: true };
  assert.deepStrictEqual(wordOpenedFrom(page, "из"), { ...page, word: "из" });
  assert.deepStrictEqual(wordOpenedFrom({ language: "ru", word: "можно" }, "из"), { language: "ru", word: "из", editing: false });
});
