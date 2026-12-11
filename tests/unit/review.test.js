/* Which card is asked next (src/review.js), the reviews as the vocabulary
   window draws them, and a word that sits leaving the terms by itself. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.Node = dom.window.Node;

const { cardId, leftToday, nextOf, queueOf, waysOf } = await import("../../src/review.js");
const { emptyMemory, formsIn, isHidden, withCard, withHiding, withWord, wordId } = await import("../../src/memory.js");
const { GRADES, createSchedule, dayOf } = await import("../../src/schedule.js");
const { learnView } = await import("../../src/ui/learn-view.js");
const { labels } = await import("../../src/ui/labels.js");

const de = labels("de");
const HOUR = 3600000;
const DAY = 24 * HOUR;
/* Noon, local: well away from the day's turn at four. */
const START = new Date(2026, 10, 2, 12).getTime();
const schedule = await createSchedule({ fuzz: false });

function words(count, now = START) {
  let memory = emptyMemory();
  for (let index = 0; index < count; index++) {
    memory = withCard(memory, { language: "es", word: `palabra${index}`, now: now + index, card: { meanings: [{ text: `Wort ${index}`, note: "" }], note: "" } });
  }
  return memory;
}

/* The answer given to the card of that way, as the window writes it. */
function answered(memory, word, way, grade, now) {
  const entry = memory.words[wordId("es", word)];
  const card = entry.cards?.[way] || schedule.fresh(cardId(entry, way), now);
  return withWord(memory, { language: "es", word, cards: { ...entry.cards, [way]: schedule.answered(card, grade, now) }, now });
}

test("a word is asked both ways unless it or the reader says one", () => {
  assert.deepStrictEqual(waysOf({}, "both"), ["recognize", "produce"]);
  assert.deepStrictEqual(waysOf({}, "produce"), ["produce"]);
  assert.deepStrictEqual(waysOf({ direction: "recognize" }, "both"), ["recognize"]);
});

test("new cards come the oldest first, one way of a word a day, at most the day's share", () => {
  const memory = words(5);
  const queue = queueOf(memory, "es", { now: START + HOUR, rules: { newPerDay: 3 } });
  assert.deepStrictEqual(queue.fresh.map((item) => [item.entry.word, item.way]),
    [["palabra0", "recognize"], ["palabra1", "recognize"], ["palabra2", "recognize"]]);
  /* Begun today, a card counts against the share; not known, it is back
     within minutes; known, it waits for its day. */
  const after = answered(memory, "palabra0", "recognize", GRADES.wrong, START + HOUR);
  const next = queueOf(after, "es", { now: START + HOUR, rules: { newPerDay: 3 } });
  assert.deepStrictEqual(next.fresh.map((item) => item.entry.word), ["palabra1", "palabra2"]);
  assert.strictEqual(leftToday(next), 3, "two new ones and the first, minutes away");
  assert.strictEqual(next.learning[0].entry.word, "palabra0");
  const known = answered(memory, "palabra0", "recognize", GRADES.right, START + HOUR);
  const rest = queueOf(known, "es", { now: START + HOUR + 1000, rules: { newPerDay: 3 } });
  assert.strictEqual(leftToday(rest), 2, "known at once, it is not asked again today");
  assert.strictEqual(rest.learning.length, 0);
});

test("the two ways of a word are not asked on one day", () => {
  let memory = words(1);
  memory = withWord(memory, { language: "es", word: "palabra0", direction: "both" });
  /* Known one way at its first asking, the other way not begun. */
  memory = answered(memory, "palabra0", "recognize", GRADES.right, START);
  const today = queueOf(memory, "es", { now: START + HOUR });
  assert.strictEqual(today.fresh.length, 0, "the other way waits for another day");
  const tomorrow = queueOf(memory, "es", { now: START + DAY });
  assert.deepStrictEqual(tomorrow.fresh.map((item) => item.way), ["produce"]);
});

test("reviews a day at most, new cards only within what that leaves", () => {
  let memory = words(6);
  for (const word of ["palabra0", "palabra1", "palabra2"]) memory = answered(memory, word, "recognize", GRADES.right, START);
  for (const word of ["palabra0", "palabra1", "palabra2"]) memory = withWord(memory, { language: "es", word, direction: "recognize" });
  const later = START + 30 * DAY;
  const all = queueOf(memory, "es", { now: later, rules: { newPerDay: 5, reviewsPerDay: 200 } });
  assert.deepStrictEqual([all.due.length, all.fresh.length], [3, 3]);
  const held = queueOf(memory, "es", { now: later, rules: { newPerDay: 5, reviewsPerDay: 4 } });
  assert.deepStrictEqual([held.due.length, held.fresh.length], [3, 1], "four in all: three reviews, one new card");
  assert.strictEqual(queueOf(memory, "es", { now: later, rules: { reviewsPerDay: 2 } }).fresh.length, 0);
  /* What the shares keep back, and which share does. */
  assert.deepStrictEqual(all.held, { due: 0, fresh: 0 });
  assert.deepStrictEqual(held.held, { due: 0, fresh: 2 });
  assert.deepStrictEqual(queueOf(memory, "es", { now: later, rules: { reviewsPerDay: 2 } }).held, { due: 1, fresh: 3 });
  assert.deepStrictEqual(queueOf(memory, "es", { now: later, rules: { newPerDay: 1, reviewsPerDay: 200 } }).held, { due: 0, fresh: 2 });
});

test("the reviews' last page says what a day's share holds back, with the way to it and on to the sentences", () => {
  const shown = [];
  const draw = (rules, canPractice = true) => learnView({ memory: words(3), view: { language: "es", review: true }, text: de, reader: "de", now: START + HOUR, rulesOf: () => rules },
    { show: (next) => shown.push(next), canPractice: () => canPractice });
  const fresh = draw({ newPerDay: 0 });
  const line = [...fresh.querySelectorAll(".learn-review-done .learn-review-held")].find((one) => one.querySelector(".text-link"));
  assert.ok(line.textContent.includes("neue Vokabeln"), line.textContent);
  assert.ok(line.querySelector(".text-link"));
  assert.ok(fresh.textContent.includes(de.reviewPracticeOn(de.practiceStart)));
  assert.strictEqual(fresh.querySelector(".learn-review-done button:not(.text-link)"), null, "no button of its own");
  /* Nothing held, no model: only that all is done. */
  const done = learnView({ memory: emptyMemory(), view: { language: "es", review: true }, text: de, reader: "de", now: START + HOUR }, { show: () => {}, canPractice: () => false });
  assert.strictEqual(done.querySelector(".learn-review-held"), null);
});

test("a word due both ways counts once, so one answer takes one off what is left", () => {
  let memory = words(2);
  for (const word of ["palabra0", "palabra1"]) {
    memory = answered(memory, word, "recognize", GRADES.right, START);
    memory = answered(memory, word, "produce", GRADES.right, START + DAY);
  }
  const later = START + 30 * DAY;
  const before = queueOf(memory, "es", { now: later });
  assert.strictEqual(leftToday(before), 2, "two words, both ways due: two cards today");
  const first = nextOf(before, { now: later });
  const after = queueOf(answered(memory, first.entry.word, first.way, GRADES.right, later), "es", { now: later + 1000 });
  assert.strictEqual(leftToday(after), 1);
});

test("a review is due by its day, the day turning at four in the morning", () => {
  let memory = words(1);
  memory = answered(memory, "palabra0", "recognize", GRADES.right, START);
  const card = memory.words[wordId("es", "palabra0")].cards.recognize;
  assert.strictEqual(card.status, "review");
  const early = queueOf(memory, "es", { now: card.due - 2 * HOUR });
  const dueDay = dayOf(card.due);
  assert.strictEqual(early.due.length, dayOf(card.due - 2 * HOUR) === dueDay ? 1 : 0);
  assert.strictEqual(queueOf(memory, "es", { now: card.due + 1 }).due.length, 1);
});

test("the next card: a step that has come, then reviews, then new ones — not the one just answered", () => {
  const item = (word, way, due) => ({ entry: { language: "es", word }, way, due });
  const queue = { learning: [item("a", "recognize", 50), item("b", "recognize", 500)], due: [item("c", "recognize", 0)], fresh: [item("d", "recognize")] };
  assert.strictEqual(nextOf(queue, { now: 100 }).entry.word, "a");
  assert.strictEqual(nextOf(queue, { now: 100, last: cardId({ language: "es", word: "a" }, "recognize") }).entry.word, "c");
  assert.strictEqual(nextOf({ learning: [item("b", "recognize", 500)], due: [], fresh: [] }, { now: 100 }).entry.word, "b", "a step minutes away rather than nothing");
  assert.strictEqual(nextOf({ learning: [], due: [], fresh: [] }), null);
});

test("the reviews: the question, the answer shown, three answers", () => {
  const memory = words(1);
  const shown = [];
  const answers = [];
  const tools = { show: (next) => shown.push(next), answer: (...given) => answers.push(given) };
  const draw = (view) => learnView({ memory, view: { language: "es", review: true, ...view }, text: de, reader: "de", now: START + HOUR }, tools);
  let page = draw({});
  assert.strictEqual(page.querySelector(".learn-review-ask").textContent, de.reviewAskMeaning);
  assert.strictEqual(page.querySelector(".learn-headword").textContent, "palabra0");
  assert.ok(!page.querySelector(".learn-review-back"), "the answer waits");
  page.querySelector(".learn-review-answers button").click();
  assert.strictEqual(shown.at(-1).shown, true);
  page = draw({ shown: true });
  assert.strictEqual(page.querySelector(".learn-review-back .learn-meanings").textContent, "Wort 0");
  const buttons = [...page.querySelectorAll(".learn-review-answers button")];
  assert.deepStrictEqual(buttons.map((node) => node.querySelector(".row-button-label").firstChild.textContent), [de.reviewWrong, de.reviewHard, de.reviewRight]);
  buttons[2].click();
  assert.deepStrictEqual(answers[0].slice(0, 3).map((part) => part.word || part), [answers[0][0].word, "recognize", GRADES.right]);
  /* Asked the other way, the meaning is the question and the word the answer. */
  const back = learnView({ memory: withWord(memory, { language: "es", word: "palabra0", direction: "produce" }),
    view: { language: "es", review: true, shown: true }, text: de, reader: "de", now: START + HOUR }, tools);
  assert.strictEqual(back.querySelector(".learn-review-ask").textContent, de.reviewAskWord("Spanisch"));
  assert.strictEqual(back.querySelector(".learn-review-back .learn-headword").textContent, "palabra0");
  /* Nothing left: said so. */
  const done = learnView({ memory: emptyMemory(), view: { language: "es", review: true }, text: de, reader: "de" }, tools);
  assert.strictEqual(done.querySelector(".learn-review-done-title").textContent, de.reviewDone);
});

test("the reviews: how many meanings until the answer, the text's sentence by its line, and with nothing left the way out to the list", () => {
  const memory = withCard(emptyMemory(), { language: "es", word: "la fianza", now: START, card: {
    meanings: [{ text: "die Kaution", note: "" }, { text: "die Bürgschaft", note: "" }], note: "",
    context: { sentence: "Pagó la fianza.", translation: "Er zahlte die Kaution." },
  } });
  const shown = [];
  const tools = { show: (next) => shown.push(next), answer: () => {} };
  const draw = (view, held = memory) => learnView({ memory: held, view: { language: "es", review: true, ...view }, text: de, reader: "de", now: START + HOUR }, tools);
  /* Two meanings: said beside the word, quietly, until the answer stands
     (author 2026-11-27); one meaning says nothing. */
  assert.strictEqual(draw({}).querySelector(".learn-review-front > .learn-review-senses-line .learn-review-senses").textContent, de.reviewSenses(2));
  assert.strictEqual(draw({ shown: true }).querySelector(".learn-review-senses"), null);
  assert.strictEqual(learnView({ memory: words(1), view: { language: "es", review: true }, text: de, reader: "de", now: START + HOUR }, tools)
    .querySelector(".learn-review-senses"), null);
  /* Asked this way for the first time: said first on that line, in the
     same look (author 2026-12-02); once answered, no more. */
  const first = draw({}).querySelector(".learn-review-senses-line").children;
  assert.deepStrictEqual([...first].map((chip) => chip.textContent), [de.reviewFirstTime, de.reviewSenses(2)]);
  assert.ok(first[0].matches(".learn-meaning-more"));
  assert.strictEqual(draw({ shown: true }).querySelector(".learn-review-new"), null);
  const asked = ["recognize", "produce"].reduce((held, way) => answered(held, "la fianza", way, GRADES.right, START + HOUR), memory);
  const later = learnView({ memory: asked, view: { language: "es", review: true }, text: de, reader: "de", now: START + 30 * DAY }, tools);
  assert.ok(later.querySelector(".learn-review-card"));
  assert.strictEqual(learnView({ memory: asked, view: { language: "es", review: true }, text: de, reader: "de", now: START + 30 * DAY }, tools)
    .querySelector(".learn-review-new"), null);
  /* The text's sentence set apart by its line alone: no heading. */
  const more = draw({ shown: true, more: true });
  assert.ok(more.querySelector(".learn-example.learn-read"));
  assert.ok(!more.textContent.includes(de.cardContext));
  /* A card left: out to the language's page; none: out to the list. */
  draw({}).querySelector(".learn-top button").click();
  assert.strictEqual(shown.at(-1).practice, true);
  learnView({ memory: emptyMemory(), view: { language: "es", review: true }, text: de, reader: "de" }, tools).querySelector(".learn-top button").click();
  assert.deepStrictEqual([shown.at(-1).practice, shown.at(-1).review], [false, false]);
});

test("the list opens on what is left today, language by language, new and to review apart", () => {
  const shown = [];
  let memory = words(2);
  memory = withCard(memory, { language: "fr", word: "le bail", now: START, card: { meanings: [{ text: "Mietvertrag", note: "" }], note: "" } });
  const page = learnView({ memory, view: { language: "es" }, text: de, reader: "de", languages: ["es", "fr"], now: START + HOUR },
    { show: (next) => shown.push(next) });
  const rows = [...page.querySelectorAll(".learn-today-row")];
  assert.deepStrictEqual(rows.map((row) => [row.querySelector(".learn-today-language").textContent,
    ...[...row.querySelectorAll(".learn-today-number")].map((node) => node.textContent)]), [["Spanisch", "2", "0"], ["Französisch", "1", "0"]]);
  rows[1].click();
  assert.deepStrictEqual([shown[0].practice, shown[0].language], [true, "fr"]);
});

test("notes and examples wait behind a second space", () => {
  let memory = words(1);
  memory = withCard(memory, { language: "es", word: "palabra0", now: START, card: { meanings: [{ text: "Wort 0", note: "" }], note: "Eine Notiz." } });
  const draw = (more) => learnView({ memory, view: { language: "es", review: true, shown: true, more }, text: de, reader: "de", now: START + HOUR }, { show: () => {} });
  assert.ok(!draw(false).querySelector(".learn-note"));
  assert.ok(draw(false).querySelector(".learn-review-more"));
  assert.strictEqual(draw(true).querySelector(".learn-note").textContent, "Eine Notiz.");
});

test("a word that sits leaves the terms by itself, unless switched off or shown again", () => {
  let memory = words(1);
  const entry = () => memory.words[wordId("es", "palabra0")];
  const sitting = { status: "review", stability: 200, difficulty: 5, last: START, due: START + 200 * DAY, log: [[START, 3]] };
  memory = withWord(memory, { language: "es", word: "palabra0", cards: { recognize: sitting, produce: sitting } });
  assert.ok(isHidden(entry()));
  assert.ok(!isHidden(entry(), false), "the setting switched off");
  assert.ok(formsIn(memory, "es").has("palabra0"));
  memory = withHiding(memory, { language: "es", word: "palabra0", on: false });
  assert.ok(!isHidden(entry()), "the reader showed it again");
  /* Three months are not enough: the word sits on the last step alone. */
  const season = { ...sitting, stability: 100 };
  memory = withWord(memory, { language: "es", word: "palabra0", hidden: undefined, cards: { recognize: season, produce: season } });
  assert.ok(!isHidden(entry()));
  /* One way still young: the word does not sit yet. */
  const young = { ...sitting, stability: 3 };
  memory = withWord(memory, { language: "es", word: "palabra0", hidden: undefined, cards: { recognize: sitting, produce: young } });
  assert.ok(!isHidden(entry()));
});

test("what learning is waits beside Learning, what each answer means at the top of the reviews, none beside the answers", () => {
  const memory = words(1);
  const review = learnView({ memory, view: { language: "es", review: true, shown: true }, text: de, reader: "de", now: START + HOUR }, { show: () => {} });
  assert.strictEqual(review.querySelector(".learn-review-bar .learn-review-help"), null);
  assert.strictEqual(review.querySelectorAll(".learn-review-answers button").length, 3);
  const answers = review.querySelector(".learn-review-top .learn-review-right .learn-heading-help");
  assert.strictEqual(answers.querySelector(".learn-review-help-mark").getAttribute("aria-label"), de.learnAnswers);
  /* Where saying words aloud is set, a link to the settings (author
     2026-12-01). */
  assert.ok(answers.querySelector(".learn-review-help-card .text-link"));
  assert.ok(answers.textContent.includes("automatisch ausgesprochen"));
  for (const line of [de.learnAnswersLead, de.reviewWrongHint, de.reviewHardHint, de.reviewRightHint]) assert.ok(answers.textContent.includes(line), line);
  assert.ok(!answers.textContent.includes(de.practiceHelpHint), "the first letter belongs to the sentences");
  assert.ok(!answers.textContent.includes(de.practiceHelpThinking), "and so does the thinking");
  assert.ok(review.querySelector(".learn-review-left").textContent === de.reviewLeft(1));
  const list = learnView({ memory, view: {}, text: de, reader: "de", now: START + HOUR }, { show: () => {} });
  const [learning, vocabulary] = [...list.querySelectorAll(".learn-heading-row")];
  assert.strictEqual(learning.querySelector(".learn-heading").textContent, de.reviewToday);
  const help = learning.querySelector(".learn-heading-help");
  const said = help.querySelector(".learn-review-help-card").textContent;
  for (const line of [de.learnHelpAbout, de.learnHelpCounts(de.reviewNew, de.reviewDueCount, (word) => word).join(""), de.learnHelpDirection]) assert.ok(said.includes(line), line);
  const link = help.querySelector(".learn-review-help-card .text-link");
  assert.strictEqual(link?.textContent, de.settings, "the settings named are a link to them");
  assert.ok(!said.includes(de.learnAnswersLead), "the answers are explained where they are given");
  const mark = help.querySelector(".learn-review-help-mark");
  assert.strictEqual(mark.getAttribute("aria-label"), de.learnHelp);
  mark.click();
  assert.strictEqual(mark.getAttribute("aria-expanded"), "true");
  /* Beside "My vocabulary": what a word in it is, then how words come in. */
  assert.strictEqual(vocabulary.querySelector(".learn-heading").textContent, de.vocabularyMine);
  const ways = vocabulary.querySelector(".learn-review-help-card").textContent;
  /* Then what the bars' colours mean, a line each, then the ways in. */
  assert.ok(ways.startsWith(de.vocabularyHelpWord("", "").join("") + de.vocabularyHelpBars + de.levels.join("") + de.vocabularyHelpLead));
  assert.strictEqual(vocabulary.querySelectorAll(".help-list:not(.colour-key) li").length, 5, "a translation, hiding, the shortcut, the symbol's menu, a card by hand (author 2026-12-07)");
  assert.ok(ways.includes(de.cardHotkey), "the card shortcut, by its name in the settings");
  assert.ok(ways.includes(de.vocabularyHelpBars) && !ways.includes(`„${de.groupShortcuts}“`), "short lines: the settings named, not where in them");
  /* Copying, unless the shortcut reads the selection (Windows, or the Mac
     with the permission). */
  const shortcutLine = (selects) => [...learnView({ memory, view: {}, text: de, reader: "de", now: START + HOUR, selects }, { show: () => {} })
    .querySelectorAll(".learn-heading-row")][1].querySelectorAll(".help-list:not(.colour-key) li")[2].textContent;
  assert.match(shortcutLine(false), /kopierst/);
  assert.match(shortcutLine(true), /markierst/);
});

test("My vocabulary keeps its heading and question mark where nothing is being learned", () => {
  const memory = words(1);
  const quiet = { ...memory, words: Object.fromEntries(Object.entries(memory.words).map(([id, entry]) => [id, { ...entry, state: "known" }])) };
  const list = learnView({ memory: quiet, view: {}, text: de, reader: "de", now: START + HOUR }, { show: () => {} });
  const rows = [...list.querySelectorAll(".learn-heading-row .learn-heading")].map((node) => node.textContent);
  assert.ok(rows.includes(de.vocabularyMine));
});

test("the reviews lead to the word's page and back, and to the card corrected", () => {
  let memory = words(1);
  memory = withCard(memory, { language: "es", word: "palabra0", now: START, card: { meanings: [{ text: "Wort 0", note: "" }], note: "Eine Notiz." } });
  const shown = [];
  const tools = { show: (next) => shown.push(next), search: () => {} };
  const draw = (view) => learnView({ memory, view: { language: "es", review: true, ...view }, text: de, reader: "de", now: START + HOUR }, tools);
  const labelsOf = (page) => [...page.querySelectorAll(".learn-review-tools button")].map((node) => node.getAttribute("aria-label"));
  /* No web search or conjugation here: those are on the word's page
     (author 2026-11-23). The buttons stand in the question's line. */
  assert.deepStrictEqual(labelsOf(draw({})), [de.openInVocabulary, de.wordEdit]);
  assert.deepStrictEqual(labelsOf(draw({ shown: true })), [de.openInVocabulary, de.wordEdit]);
  assert.deepStrictEqual(labelsOf(draw({ shown: true, more: true })), [de.openInVocabulary, de.wordEdit]);
  assert.ok(draw({}).querySelector(".learn-review-head > .learn-review-ask + .learn-review-tools"));
  draw({ card: "c" }).querySelector(`.learn-review-tools [aria-label="${de.openInVocabulary}"]`).click();
  const there = shown.at(-1);
  assert.deepStrictEqual([there.review, there.word, there.fromReview, there.card], [false, "palabra0", true, "c"]);
  const page = learnView({ memory, view: there, text: de, reader: "de", now: START + HOUR }, tools);
  assert.strictEqual(page.querySelector(".way-back").textContent, de.reviewBack);
  page.querySelector(".way-back").click();
  assert.deepStrictEqual([shown.at(-1).review, shown.at(-1).word, shown.at(-1).card], [true, "", "c"]);
  /* Corrected straight from the card, and back to it, its answer shown. */
  draw({ shown: true }).querySelector(`.learn-review-tools [aria-label="${de.wordEdit}"]`).click();
  const editing = shown.at(-1);
  assert.deepStrictEqual([editing.editing, editing.word, editing.editFromReview], [true, "palabra0", true]);
  const form = learnView({ memory, view: editing, text: de, reader: "de", now: START + HOUR }, tools);
  form.querySelector(".learn-discard").click();
  assert.deepStrictEqual([shown.at(-1).review, shown.at(-1).shown, shown.at(-1).word], [true, true, ""]);
});

test("what is due, language by language, in the reader's order", async () => {
  const { dueByLanguage } = await import("../../src/review.js");
  let memory = words(2);
  memory = withCard(memory, { language: "fr", word: "le bail", now: START, card: { meanings: [{ text: "Mietvertrag", note: "" }], note: "" } });
  memory = withHiding(memory, { language: "it", word: "affitto", on: true, now: START });
  assert.deepStrictEqual(dueByLanguage(memory, { languages: ["fr", "es"], now: START + HOUR }), [{ code: "fr", count: 1 }, { code: "es", count: 2 }]);
});

test("a language whose reviews are off has nothing ready for the menu bar, the badge or the reminders, a step left over from before included", async () => {
  const { dueByLanguage } = await import("../../src/review.js");
  let memory = words(2);
  memory = answered(memory, "palabra0", "recognize", GRADES.wrong, START);
  const rulesOf = (reviewsPerDay) => () => ({ direction: "both", newPerDay: 3, reviewsPerDay });
  assert.deepStrictEqual(dueByLanguage(memory, { languages: ["es"], now: START + 3 * DAY, rulesOf: rulesOf(30) }), [{ code: "es", count: 2 }]);
  assert.deepStrictEqual(dueByLanguage(memory, { languages: ["es"], now: START + 3 * DAY, rulesOf: rulesOf(0) }), [{ code: "es", count: 0 }]);
});

test("the card asked stays the card asked until it is answered", () => {
  let memory = words(2);
  memory = answered(memory, "palabra0", "recognize", GRADES.wrong, START);
  const asked = [];
  const tools = { show: () => {}, answer: () => {}, asking: (id) => asked.push(id) };
  const draw = (view, now) => learnView({ memory, view: { language: "es", review: true, ...view }, text: de, reader: "de", now }, tools);
  /* The step of ten minutes not come yet: the new word is asked. */
  assert.strictEqual(draw({}, START + 60000).querySelector(".learn-headword").textContent, "palabra1");
  const id = asked.at(-1);
  assert.strictEqual(id, cardId({ language: "es", word: "palabra1" }, "recognize"));
  /* Its step come while the reader thinks: still the card asked. */
  assert.strictEqual(draw({ card: id }, START + 11 * 60000).querySelector(".learn-headword").textContent, "palabra1");
  assert.strictEqual(draw({ card: id, shown: true }, START + 11 * 60000).querySelector(".learn-review-back .learn-meanings").textContent, "Wort 1");
  /* Without it, the step first. */
  assert.strictEqual(draw({}, START + 11 * 60000).querySelector(".learn-headword").textContent, "palabra0");
  /* The card gone in another window: no other card's answer is shown. */
  const gone = draw({ card: "es:nada>:recognize", shown: true }, START + 11 * 60000);
  assert.ok(!gone.querySelector(".learn-review-back"));
});

test("nothing left today: when the next card comes, never sooner than tomorrow", async () => {
  const { daysToNext } = await import("../../src/review.js");
  const { dueText } = await import("../../src/ui/learn-view.js");
  let memory = words(1);
  memory = withWord(memory, { language: "es", word: "palabra0", direction: "recognize" });
  memory = answered(memory, "palabra0", "recognize", GRADES.right, START);
  assert.strictEqual(daysToNext(memory, "es", { now: START + HOUR }), 2, "known at once: two days");
  assert.strictEqual(daysToNext(emptyMemory(), "es", { now: START }), null);
  /* A way still to begin comes tomorrow. */
  const both = withWord(memory, { language: "es", word: "palabra0", direction: "both" });
  assert.strictEqual(daysToNext(both, "es", { now: START + HOUR }), 1);
  const page = learnView({ memory, view: { language: "es", review: true }, text: de, reader: "de", now: START + HOUR }, { show: () => {} });
  assert.ok(page.querySelector(".learn-review-done-title"));
  assert.strictEqual(page.querySelector(".learn-review-done .learn-review-held").textContent, de.wordDue("übermorgen"));
  /* A way due today while the other was asked today: tomorrow. */
  const entry = memory.words[wordId("es", "palabra0")];
  const waiting = { ...entry.cards.recognize, due: START + 2 * HOUR, last: START - 3 * DAY };
  const asked = { ...entry.cards.recognize, last: START + HOUR, due: START + 5 * DAY };
  assert.strictEqual(dueText({ cards: { recognize: asked, produce: waiting } }, "de", START + 3 * HOUR), "morgen");
  assert.strictEqual(dueText({ cards: { produce: waiting } }, "de", START + 3 * HOUR), "heute");
});

test("a corrected card's notes are written on their AI button, once, kept with it; never the longer explanation", async () => {
  const memory = words(1);
  const asked = [];
  const model = {
    meaning: async () => "", example: async () => null, hook: async () => "",
    note: async (parts, sides) => { asked.push([parts.term, sides.termLanguage, sides.meaningLanguage]); return { text: "Eine kurze Notiz.", plain: null }; },
  };
  const saved = [];
  const tools = { show: () => {}, answer: () => {}, suggest: () => model, faultText: () => "Keine Antwort erhalten.",
    save: (entry, parts) => saved.push(parts) };
  const page = (view, at = memory) => learnView({ memory: at, view: { language: "es", ...view }, text: de, reader: "de", now: START + HOUR }, tools);
  const named = (node, label) => node.querySelector(`[aria-label="${label}"]`);
  /* The longer explanation is the reading window's alone (author 2026-11-29). */
  assert.ok(!named(page({ word: "palabra0", editing: true }), de.more));
  const edit = page({ word: "palabra0", editing: true });
  document.body.append(edit);
  named(edit, de.cardAskNote).click();
  await new Promise((done) => setTimeout(done, 0));
  assert.deepStrictEqual(asked, [["palabra0", "es", "de"]]);
  assert.strictEqual(edit.querySelector(".card-notes .card-box").value, "Eine kurze Notiz.");
  assert.ok(named(edit, de.cardAskNote).hidden);
  edit.querySelector(".learn-edit-bar .way-back").click();
  assert.ok(saved[0].explained > 0);
  edit.remove();
  /* Written once, not offered again while the notes stand; no model, no button. */
  const done = withWord(memory, { language: "es", word: "palabra0", explained: START, note: "Eine Notiz." });
  assert.ok(named(page({ word: "palabra0", editing: true }, done), de.cardAskNote).hidden);
  const cleared = withWord(memory, { language: "es", word: "palabra0", explained: START, note: "" });
  assert.ok(!named(page({ word: "palabra0", editing: true }, cleared), de.cardAskNote).hidden, "notes gone, asked again");
  tools.suggest = () => null;
  assert.ok(!named(page({ word: "palabra0", editing: true }), de.cardAskNote));
});

test("the last answer can be taken back from the reviews' top line", () => {
  const memory = words(1);
  let undone = 0;
  const tools = { show: () => {}, answer: () => {}, canUndo: () => true, undo: () => { undone += 1; } };
  const page = learnView({ memory, view: { language: "es", review: true }, text: de, reader: "de", now: START + HOUR }, tools);
  const button = page.querySelector(".learn-review-top .learn-undo");
  assert.strictEqual(button.getAttribute("aria-label"), `${de.undoLast} (${de.undoKey})`);
  button.click();
  assert.strictEqual(undone, 1);
  const none = learnView({ memory, view: { language: "es", review: true }, text: de, reader: "de", now: START + HOUR }, { show: () => {} });
  assert.ok(!none.querySelector(".learn-undo"));
});

test("a word forgotten eight times is said so, and where its card has no memory hook, where one is added", async () => {
  const { forgotten } = await import("../../src/review.js");
  let memory = words(1);
  const card = (wrong) => ({ status: "review", stability: 2, difficulty: 8, last: START, due: START + HOUR, lapses: 0,
    log: [[START - DAY, 3], ...Array.from({ length: wrong }, (_, at) => [START + at, 1])] });
  memory = withWord(memory, { language: "es", word: "palabra0", cards: { recognize: card(3), produce: card(5) } });
  const entry = () => memory.words[wordId("es", "palabra0")];
  assert.deepStrictEqual(forgotten(entry()), { lapses: 8, times: 8, failsAsked: "produce" });
  assert.strictEqual(forgotten({ cards: { recognize: card(7) } }), null);
  const tools = { show: () => {} };
  const page = (view) => learnView({ memory, view: { language: "es", ...view }, text: de, reader: "de", now: START + 2 * HOUR }, tools);
  assert.ok(page({}).querySelector(`.learn-forgotten-mark[aria-label="${de.wordForgotten}"]`));
  let word = page({ word: "palabra0" });
  assert.strictEqual(word.querySelector(".learn-forgotten-text").textContent, de.wordForgottenLine(8));
  /* The list's mark in its line; the box at the page's end, below how the
     word is asked; the ideas that hold for any word before the model's. */
  assert.ok(word.querySelector(".learn-forgotten-line .learn-forgotten-mark"));
  assert.ok(word.lastElementChild.matches(".learn-forgotten") || word.querySelector(".learn-forgotten").nextElementSibling?.matches(".learn-since"));
  /* No hook on the card: the ideas say where one is added; no model's
     button in the box any more. */
  assert.strictEqual(word.querySelector(".learn-forgotten-ideas").textContent, `${de.forgottenIdeas} ${de.forgottenHookHint}`);
  assert.ok(!word.querySelector(".learn-forgotten-ask"));
  /* With one (an earlier one kept apart too), the ideas alone; the hook
     stands with the card, under its heading. */
  memory = withWord(memory, { language: "es", word: "palabra0", note: "", tip: "Lerne es mit „la“.", hook: { cue: "Pala", picture: "Eine Schaufel spricht." } });
  word = page({ word: "palabra0" });
  assert.strictEqual(word.querySelector(".learn-forgotten-ideas").textContent, de.forgottenIdeas);
  assert.ok(word.textContent.includes("„Pala“ – Eine Schaufel spricht."));
  assert.ok(!word.textContent.includes("Lerne es mit"));
  /* In the reviews, under the card once its answer shows. */
  const back = page({ review: true, shown: true });
  assert.ok([...back.children].some((node) => node.matches(".learn-forgotten")));
  assert.ok(!page({ review: true }).querySelector(".learn-forgotten"));
  /* Set aside by hand, it is gone until eight more misses. */
  const away = [];
  learnView({ memory, view: { language: "es", word: "palabra0" }, text: de, reader: "de", now: START + 2 * HOUR },
    { ...tools, dismissForgotten: (one) => away.push(one.word) }).querySelector(".learn-forgotten-dismiss").click();
  assert.deepStrictEqual(away, ["palabra0"]);
  const { wrongAnswers } = await import("../../src/review.js");
  assert.strictEqual(wrongAnswers(entry()), 8);
  const set = { ...entry(), forgottenDismissed: 8 };
  assert.strictEqual(forgotten(set), null);
  const more = { ...set, cards: { ...set.cards, recognize: card(11) } };
  /* Back, it counts every miss since the start. */
  assert.deepStrictEqual(forgotten(more), { lapses: 8, times: 16, failsAsked: "recognize" });
});

test("a card's memory hook shows in the reviews only with its notes and examples", () => {
  let memory = words(1);
  memory = withCard(memory, { language: "es", word: "palabra0", now: START, card: { meanings: [{ text: "Wort 0", note: "" }], note: "", hook: "Ein Bild." } });
  const draw = (view) => learnView({ memory, view: { language: "es", review: true, ...view }, text: de, reader: "de", now: START + HOUR }, { show: () => {} });
  assert.ok(!draw({ shown: true }).textContent.includes("Ein Bild."));
  assert.ok(draw({ shown: true }).querySelector(".learn-review-more"), "a hook alone is reason enough for the button");
  assert.ok(draw({ shown: true, more: true }).textContent.includes("Ein Bild."));
});

test("a preset of off, the card window's alone, leaves a word being learned both ways", async () => {
  const { waysOf } = await import("../../src/review.js");
  assert.deepStrictEqual(waysOf({}, "off"), ["recognize", "produce"]);
  assert.deepStrictEqual(waysOf({ direction: "produce" }, "off"), ["produce"]);
});

test("a word's page says where it stands in the reviews, and why it is asked or not (author 2026-11-23)", async () => {
  const { standingOf } = await import("../../src/review.js");
  const { dueText } = await import("../../src/ui/learn-view.js");
  const { withLearning } = await import("../../src/memory.js");
  const stand = (memory, word, now = START + HOUR, rules = {}) => standingOf(memory, memory.words[wordId("es", word)], { now, rules });
  /* Seven new words, three a day: the first three today, the others wait their turn. */
  const memory = words(7);
  assert.deepStrictEqual(stand(memory, "palabra0"), { kind: "ready", fresh: true });
  assert.deepStrictEqual(stand(memory, "palabra3"), { kind: "waiting", place: 1, days: 1, fresh: true });
  assert.deepStrictEqual(stand(memory, "palabra6"), { kind: "waiting", place: 4, days: 2, fresh: true });
  assert.strictEqual(stand(memory, "palabra6", START + HOUR, { newPerDay: 0 }).days, null);
  assert.deepStrictEqual(stand(withLearning(memory, { language: "es", word: "palabra0", on: false }), "palabra0"), { kind: "off" });
  /* Asked one way and known: its next review lies ahead. */
  let one = withWord(words(1), { language: "es", word: "palabra0", direction: "recognize" });
  one = answered(one, "palabra0", "recognize", GRADES.right, START);
  assert.deepStrictEqual(stand(one, "palabra0", START + HOUR), { kind: "later" });
  /* Its day come, but the day's reviews used up. */
  const due = one.words[wordId("es", "palabra0")].cards.recognize.due;
  assert.deepStrictEqual(stand(one, "palabra0", due + HOUR, { reviewsPerDay: 0 }), { kind: "held" });
  assert.deepStrictEqual(stand(one, "palabra0", due + HOUR), { kind: "ready", fresh: false });
  /* Asked the other way today: the second waits for tomorrow. */
  let both = withWord(one, { language: "es", word: "palabra0", direction: "both" });
  const entry = both.words[wordId("es", "palabra0")];
  both = withWord(both, { language: "es", word: "palabra0", cards: { ...entry.cards, produce: { ...entry.cards.recognize, last: START - 3 * DAY } } });
  both = answered(both, "palabra0", "recognize", GRADES.right, due + HOUR);
  assert.deepStrictEqual(stand(both, "palabra0", due + 2 * HOUR), { kind: "sibling" });
  /* A way switched on for a word asked the other way waits as a new card,
     in the same queue: its page says when it comes, not the other way's
     review months ahead. */
  let switched = withWord(words(4), { language: "es", word: "palabra3", direction: "recognize" });
  switched = answered(switched, "palabra3", "recognize", GRADES.right, START);
  switched = withWord(switched, { language: "es", word: "palabra3", direction: "both" });
  assert.deepStrictEqual(stand(switched, "palabra3", START + DAY), { kind: "waiting", place: 1, days: 1, fresh: false });
  assert.deepStrictEqual(stand(switched, "palabra3", START + DAY, { newPerDay: 0 }), { kind: "waiting", place: 4, days: null, fresh: false });
  const line = (memory, word, now, rules = {}) => learnView({ memory, view: { language: "es", word }, text: de, reader: "de", now, rulesOf: () => rules }, { show: () => {} })
    .querySelector(".learn-state").textContent;
  assert.strictEqual(line(switched, "palabra3", START + DAY), [de.vocabularyLearning, de.wordDue("morgen")].join(" · "));
  const later = dueText(switched.words[wordId("es", "palabra3")], "de", START + DAY);
  assert.strictEqual(line(switched, "palabra3", START + DAY, { newPerDay: 0 }), [de.vocabularyLearning, de.wordDue(later)].join(" · "));
  /* Asked only the other way now: the way switched off no longer says when. */
  const turned = withWord(switched, { language: "es", word: "palabra3", direction: "produce" });
  assert.strictEqual(dueText(turned.words[wordId("es", "palabra3")], "de", START + DAY), "");
  /* Drawn on the word's page: the first review of a word waiting its turn. */
  const page = learnView({ memory, view: { language: "es", word: "palabra6" }, text: de, reader: "de", now: START + HOUR }, { show: () => {} });
  assert.strictEqual(page.querySelector(".learn-state").textContent, [de.vocabularyLearning, de.standingFirst("übermorgen")].join(" · "));
});
