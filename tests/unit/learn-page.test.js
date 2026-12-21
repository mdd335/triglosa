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
const { loadSettings, saveSettings } = await import("../../src/platform/store.js");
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

test("the reviews' loudspeaker says the word in sight as it is switched on, stops as it is switched off, and is kept", async () => {
  const heard = [];
  let stopped = 0;
  globalThis.speechSynthesis = { getVoices: () => [{ lang: "es-ES", localService: true }], speak: (one) => { heard.push(one.text); one.onend?.(); }, cancel: () => { stopped += 1; } };
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  try {
    await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false, learn: { speak: false } }));
    const memory = withCard(emptyMemory(), { language: "es", word: "la mesa", now: Date.now() - 3600e3, card: { meaning: "Tisch", note: "" } });
    localStorage.setItem("triglosa.memory", JSON.stringify(memory));
    const root = document.createElement("div");
    document.body.append(root);
    await learnPage({ root, makeCard: () => {}, inWindow: false });
    root.querySelector(".learn-today-row").click();
    root.querySelector(".learn-way button[data-icon=review]").click();
    const voice = () => root.querySelector(".learn-auto-speak");
    await settle();
    assert.deepStrictEqual(heard, []);
    voice().click();
    await settle();
    assert.strictEqual(voice().dataset.icon, "speak");
    assert.deepStrictEqual(heard, ["la mesa"]);
    assert.strictEqual((await loadSettings()).learn.speak, true);
    const before = stopped;
    voice().click();
    await settle();
    assert.ok(stopped > before);
    assert.deepStrictEqual(heard, ["la mesa"]);
    assert.strictEqual((await loadSettings()).learn.speak, false);
    /* Ended, or the next test's line would lead back into them. */
    root.querySelector(".way-back").click();
  } finally {
    delete globalThis.speechSynthesis;
    delete globalThis.SpeechSynthesisUtterance;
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

test("an answer in the reviews shows the next card at once, before the file is written, and the same card stands once it is", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false }));
  let memory = emptyMemory();
  for (const [word, meaning] of [["el cajón", "Schublade"], ["la cocina", "Küche"], ["la mesa", "Tisch"]]) {
    memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning, note: "" } });
  }
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const root = document.createElement("div");
  document.body.append(root);
  await learnPage({ root, makeCard: () => {}, inWindow: false });
  const settle = async () => { for (let tries = 0; tries < 5; tries += 1) await new Promise((resolve) => setTimeout(resolve, 5)); };
  root.querySelector(".learn-today-row").click();
  root.querySelector(".learn-way button[data-icon=review]").click();
  const first = root.querySelector(".learn-review-card").textContent;
  root.querySelector(".learn-review-answers button").click();
  const before = localStorage.getItem("triglosa.memory");
  root.querySelectorAll(".learn-review-answers button")[2].click();
  /* Nothing awaited: the file is still as it was. */
  assert.strictEqual(localStorage.getItem("triglosa.memory"), before, "not written yet");
  const next = root.querySelector(".learn-review-card").textContent;
  assert.notStrictEqual(next, first, "the next card at once");
  assert.strictEqual(root.querySelectorAll(".learn-review-answers button").length, 1, "its question side");
  assert.ok(root.querySelector(".learn-undo"), "the answer can be taken back at once");
  await settle();
  assert.notStrictEqual(localStorage.getItem("triglosa.memory"), before, "written after");
  assert.strictEqual(root.querySelector(".learn-review-card").textContent, next, "the same card once written");
  root.querySelector(".way-back").click();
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

test("a word picked in a review's example opens its page in the vocabulary, the way back leading to the card; in a word's page, back to that word", async () => {
  const { wordOpenedFrom } = await import("../../src/ui/learn-page.js");
  const review = { language: "ru", review: true, shown: true, card: "ru:можно", word: "", editing: false };
  const opened = wordOpenedFrom(review, "из");
  assert.strictEqual(opened.review, false, "the review gives way, or the page is never drawn");
  assert.strictEqual(opened.word, "из");
  assert.strictEqual(opened.fromReview, true);
  assert.strictEqual(opened.card, "ru:можно", "back at the same card");
  const story = { language: "ru", practice: true, review: false, word: "" };
  assert.deepStrictEqual(wordOpenedFrom(story, "из"), { language: "ru", practice: false, review: false, word: "из", editing: false, fromPractice: true, before: [] });
  /* Picked in a word's page: back to that word, its own way back kept
     for after it — not a story never begun (author 2026-12-17). */
  const page = { language: "ru", review: false, word: "можно", editing: false, fromReview: true };
  assert.deepStrictEqual(wordOpenedFrom(page, "из"), { ...page, word: "из", before: ["можно"] });
  assert.deepStrictEqual(wordOpenedFrom({ language: "ru", word: "из", before: ["можно"] }, "в"), { language: "ru", word: "в", editing: false, before: ["можно", "из"] });
});

test("a new learning day redraws the numbers as the page is shown again, with nothing else changed", async (t) => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false }));
  const { createSchedule, dayOf } = await import("../../src/schedule.js");
  const { withWord } = await import("../../src/memory.js");
  const schedule = await createSchedule({ fuzz: false });
  const DAY = 86400e3;
  const start = Date.now() - 40 * DAY;
  let memory = withCard(emptyMemory(), { language: "es", word: "el cajón", now: start, card: { meaning: "Schublade", note: "" } });
  let card = schedule.fresh("el cajón", start);
  for (const day of [0, 1, 3, 8, 20]) card = schedule.answered(card, 3, start + day * DAY);
  /* Due tomorrow, at noon: nothing to review today. */
  const tomorrow = Date.now() + DAY;
  card = { ...card, due: tomorrow };
  memory = withWord(memory, { language: "es", word: "el cajón", cards: { recognize: card, produce: card }, now: start });
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const root = document.createElement("div");
  document.body.append(root);
  await learnPage({ root, makeCard: () => {}, inWindow: false });
  const before = root.querySelector(".learn-today-row").textContent;
  assert.notStrictEqual(dayOf(tomorrow), dayOf(Date.now()));
  t.mock.method(Date, "now", () => tomorrow + 3600e3);
  document.dispatchEvent(new window.Event("visibilitychange"));
  const after = root.querySelector(".learn-today-row").textContent;
  assert.notStrictEqual(after, before, "the word due today is counted");
});

test("a word pack taken off goes as a whole, its words alone, and comes back on the note's way back", async () => {
  let memory = emptyMemory();
  for (const word of ["la sartén", "el horno", "el cajón"]) memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning: word, note: "" } });
  for (const word of ["la sartén", "el horno"]) memory.words[`es:${word}`] = { ...memory.words[`es:${word}`], imported: true, pack: "Küche" };
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const root = document.createElement("div");
  document.body.append(root);
  const page = await learnPage({ root, makeCard: () => {}, inWindow: false });
  await page.open(LIST_ASKED);
  const filter = root.querySelector(".learn-filter select");
  filter.value = "pack:Küche";
  filter.dispatchEvent(new window.Event("change"));
  root.querySelector(".learn-pack-remove").click();
  const kept = () => JSON.parse(localStorage.getItem("triglosa.memory")).words;
  for (let tries = 0; tries < 20 && !kept()["es:el horno"].removed; tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepStrictEqual(Object.values(kept()).filter((entry) => entry.removed).map((entry) => entry.word).sort(), ["el horno", "la sartén"]);
  assert.ok(!root.querySelector(".learn-pack-remove"), "the list shows all again");
  const note = document.querySelector(".learn-removed");
  assert.match(note.textContent, /2 Vokabeln aus „Küche“ entfernt/);
  note.querySelector("button").click();
  for (let tries = 0; tries < 20 && kept()["es:el horno"].removed; tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(Object.values(kept()).every((entry) => !entry.removed && (entry.word === "el cajón" || entry.pack === "Küche")));
  root.remove();
});

/* An import taken off and its way back taken (a persona, 2026-12-18): the
   list stood on all words after it; it goes back to that import's words,
   as a word taken back goes back to where it stood. */
test("an import taken off and brought back by its way back lists that import's words again", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false }));
  let memory = emptyMemory();
  memory = withCard(memory, { language: "es", word: "el cajón", now: Date.now() - 3600e3, card: { meaning: "Schublade", note: "" } });
  for (const word of ["la olla", "el horno"]) {
    memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning: word, note: "" } });
    const id = Object.keys(memory.words).find((key) => memory.words[key].word === word);
    memory.words[id] = { ...memory.words[id], imported: true, pack: "Küche" };
  }
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const sheet = document.createElement("div");
  const root = document.createElement("div");
  sheet.append(root);
  document.body.append(sheet);
  const page = await learnPage({ root, makeCard: () => {}, inWindow: true, leaveFromList: true });
  const settle = async (done) => {
    for (let tries = 0; tries < 50 && !done(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  };
  try {
    await page.open(LIST_ASKED);
    const filter = () => root.querySelector(".learn-filter select");
    filter().value = "pack:Küche";
    filter().dispatchEvent(new window.Event("change"));
    await settle(() => root.querySelector(".learn-pack-remove"));
    root.querySelector(".learn-pack-remove").click();
    await settle(() => document.querySelector(".learn-removed"));
    assert.strictEqual(filter().value, "all");
    document.querySelector(".learn-removed button").click();
    await settle(() => filter().value === "pack:Küche");
    assert.strictEqual(filter().value, "pack:Küche");
    assert.strictEqual(root.querySelectorAll(".learn-rows .learn-row").length, 2);
  } finally {
    page.stop();
    sheet.remove();
    document.querySelector("body > .learn-removed")?.remove();
  }
});
