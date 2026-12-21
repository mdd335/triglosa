/* The vocabulary window's page: the list of a language's words and one word
   looked at or corrected, drawn into a jsdom document. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.Node = dom.window.Node;

const { answersHelp, dueText, learnView, languagesOf, levelOfEntry, listed, meaningCell, meaningsThatFit, removedNoteKept, showMeanings } = await import("../../src/ui/learn-view.js");
const { whenReaderMovesOn } = await import("../../src/ui/elements.js");
const element = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const { LEARNING, emptyMemory, entryFor, isHidden, withCard, withHiding, withWord } = await import("../../src/memory.js");
const { GRADES, createSchedule } = await import("../../src/schedule.js");
const { labels } = await import("../../src/ui/labels.js");
const { lineFromModel } = await import("../../src/card.js");
/* Meanings as a card keeps them, written here as "meaning (note)" lines. */
const lines = (field) => field.split(/;?\n/).filter(Boolean).map(lineFromModel);

const de = labels("de");
const DAY = 86400000;
const START = Date.UTC(2026, 10, 1, 12);

function memoryOf() {
  let memory = withHiding(emptyMemory(), { language: "es", word: "acuerdo", seen: "acuerdos", meanings: lines("Abkommen"), on: true, now: START });
  memory = withCard(memory, { language: "es", word: "la fianza", seen: ["fianzas"], now: START + DAY, card: {
    meanings: lines("die Kaution;\ndie Bürgschaft"),
    note: "Im Mietrecht üblich.",
    context: { sentence: "El casero no devolvió las fianzas.", translation: "Der Vermieter gab die Kautionen nicht zurück." },
    examples: [{ text: "Pagó la fianza.", translation: "Er zahlte die Kaution." }],
  } });
  memory = withCard(memory, { language: "es", word: "zanjar", now: START + 2 * DAY, card: { meanings: lines("beilegen"), note: "", verb: true } });
  return withHiding(memory, { language: "fr", word: "bail", meanings: lines("Mietvertrag"), on: true, now: START + 3 * DAY });
}

function draw(view = {}, tools = {}, memory = memoryOf()) {
  const shown = [];
  const page = learnView({ memory, view: { language: "es", filter: "all", query: "", word: "", ...view }, text: de, reader: "de", languages: ["en", "es", "fr"] },
    { show: (next) => shown.push(next), ...tools });
  return { page, shown };
}

const wordsIn = (page) => [...page.querySelectorAll(".learn-row .learn-word")].map((node) => node.textContent);

test("the list is a table: the word, its meaning, when it came, how well it sits", () => {
  const { page, shown } = draw();
  /* Every heading sorts, its arrow's place kept whether shown or not. */
  assert.deepStrictEqual([...page.querySelectorAll(".learn-column")].map((node) => [node.firstChild.textContent, node.querySelector(".learn-arrow.idle") ? "" : node.lastChild.textContent]),
    [[de.vocabularyWord, ""], [de.vocabularyMeaning, ""], [de.vocabularyAdded, "↓"], [de.vocabularyLevel, ""]]);
  /* The newest first, as it opens. */
  assert.deepStrictEqual(wordsIn(page), ["zanjar", "la fianza", "acuerdo"]);
  const rows = [...page.querySelectorAll(".learn-row")];
  /* Every meaning with commas while nothing says the column is too narrow;
     none counted, no list under the pointer. */
  assert.strictEqual(rows[1].querySelector(".learn-meaning-first").textContent, "die Kaution, die Bürgschaft");
  assert.ok(rows[1].querySelector(".learn-meaning-more").hidden);
  assert.strictEqual(rows[1].querySelector(".learn-meaning").title, "");
  assert.strictEqual(rows[1].querySelector(".learn-added").textContent, "2. Nov.");
  /* Being learned: four bars, none filled yet. Hidden: a crossed eye. */
  assert.strictEqual(rows[1].querySelectorAll(".learn-level span").length, 4);
  assert.strictEqual(rows[1].querySelector(".learn-level").getAttribute("aria-label"), de.levels[0]);
  assert.ok(!rows[1].querySelector(".learn-hidden"));
  /* Hidden and not learned: the eye alone, at the right end. */
  assert.deepStrictEqual([...rows[2].querySelector(".learn-mark").children].map((node) => node.className), ["learn-hidden"]);
  /* The languages with words, in the reader's order; the numbers per kind. */
  assert.deepStrictEqual([...page.querySelectorAll(".learn-languages .learn-segment")].map((tab) => [tab.textContent, tab.getAttribute("aria-pressed")]),
    [["Spanisch", "true"], ["Französisch", "false"]]);
  /* Beside the search how many words are listed and the filter, named by
     what it holds (author 2026-11-23). */
  const find = page.querySelector(".learn-find");
  assert.ok(find.contains(page.querySelector(".learn-search")));
  assert.strictEqual(find.querySelector(".learn-count-line").textContent, de.vocabularyCount(3));
  /* On a computer what it holds named beside the symbol. */
  assert.strictEqual(find.querySelector(".learn-filter-name").textContent, de.vocabularyAll);
  assert.ok(!find.querySelector(".learn-filter.on"));
  const filter = find.querySelector(".learn-filter select");
  assert.deepStrictEqual([...filter.options].map((one) => one.textContent),
    [de.vocabularyAll, de.vocabularyLearning, de.directionBoth, de.directionOnly("Spanisch", "Deutsch"), de.directionOnly("Deutsch", "Spanisch"),
      de.vocabularyWaiting, de.vocabularyForgotten, de.vocabularyNotLearning, de.vocabularyHiddenInTerms]);
  rows[1].click();
  assert.strictEqual(shown[0].word, "la fianza");
  filter.value = "hidden";
  filter.dispatchEvent(new dom.window.Event("change"));
  assert.strictEqual(shown[1].filter, "hidden");
  const hiddenOnes = draw({ filter: "hidden" }).page;
  assert.strictEqual(hiddenOnes.querySelector(".learn-filter.on .learn-filter-name").textContent, de.vocabularyHiddenInTerms);
  assert.strictEqual(hiddenOnes.querySelector(".learn-count-line").textContent, de.vocabularyCount(1));
  /* A heading sorts by its column; the one sorted by turns the list round. */
  page.querySelector(".learn-column.learn-word").click();
  assert.deepStrictEqual([shown[2].sort, shown[2].down], ["word", false]);
  page.querySelector(".learn-column.learn-added").click();
  assert.deepStrictEqual([shown[3].sort, shown[3].down], ["added", false]);
});

test("the list is narrowed and ordered: by kind, by what is typed, by word, day or level", () => {
  const memory = memoryOf();
  const words = (options) => listed(memory, "es", options).map((entry) => entry.word);
  assert.deepStrictEqual(words({ filter: "hidden" }), ["acuerdo"]);
  assert.deepStrictEqual(words({ filter: "learning" }), ["zanjar", "la fianza"]);
  assert.deepStrictEqual(words({ query: "FIANZAS" }), ["la fianza"]);
  assert.deepStrictEqual(words({ query: "abkom" }), ["acuerdo"]);
  assert.deepStrictEqual(words({ query: "xyz" }), []);
  /* By the word without its article; the oldest first; the least learned first, hidden ones last. */
  assert.deepStrictEqual(words({ sort: "word" }), ["acuerdo", "la fianza", "zanjar"]);
  assert.deepStrictEqual(words({ sort: "meaning" }), ["acuerdo", "zanjar", "la fianza"]);
  /* A meaning is sorted without its article, definite or not (author
     2026-11-23): "die Kaution" under K, "ein Abschluss" under A. */
  const articled = withCard(memory, { language: "es", word: "el cierre", now: START + 5 * DAY, card: { meanings: lines("ein Abschluss"), note: "" } });
  assert.deepStrictEqual(listed(articled, "es", { sort: "meaning", reader: "de" }).map((entry) => entry.word), ["acuerdo", "el cierre", "zanjar", "la fianza"]);
  /* Leading signs and a leading bracket do not count (author 2026-12-06):
     "¿qué tal?" under Q, "(la) mesa" under M, a meaning "(sich) einigen"
     under E — not all gathered at the top. */
  let signed = withCard(memory, { language: "es", word: "¿qué tal?", now: START + 5 * DAY, card: { meanings: lines("„wie geht's?“"), note: "" } });
  signed = withCard(signed, { language: "es", word: "(la) mesa", now: START + 6 * DAY, card: { meanings: lines("(sich) einigen"), note: "" } });
  assert.deepStrictEqual(listed(signed, "es", { sort: "word", reader: "de" }).map((entry) => entry.word), ["acuerdo", "la fianza", "(la) mesa", "¿qué tal?", "zanjar"]);
  assert.deepStrictEqual(listed(signed, "es", { sort: "meaning", reader: "de" }).map((entry) => entry.word), ["acuerdo", "zanjar", "(la) mesa", "la fianza", "¿qué tal?"]);
  /* Of those learned, the ones never asked yet, the ones often forgotten;
     those not learned. */
  assert.deepStrictEqual(words({ filter: "waiting" }), ["zanjar", "la fianza"]);
  assert.deepStrictEqual(words({ filter: "notLearning" }), ["acuerdo"]);
  assert.deepStrictEqual(words({ filter: "forgotten" }), []);
  /* The article greyed only while its column sorts (author 2026-11-23). */
  const greyed = (view) => [...draw(view, {}, articled).page.querySelectorAll(".learn-row .learn-article")].map((node) => node.textContent);
  assert.deepStrictEqual(greyed({ sort: "word" }), ["el ", "la "]);
  assert.deepStrictEqual(greyed({ sort: "meaning" }), ["ein ", "die ", "die "]);
  assert.deepStrictEqual(greyed({ sort: "added" }), []);
  assert.deepStrictEqual(words({ sort: "added", down: false }), ["acuerdo", "la fianza", "zanjar"]);
  assert.deepStrictEqual(words({ sort: "level" }), ["la fianza", "zanjar", "acuerdo"]);
  /* A word learned and hidden is of both kinds. */
  const both = withHiding(memory, { language: "es", word: "zanjar", on: true, now: START + 4 * DAY });
  assert.deepStrictEqual(listed(both, "es", { filter: "hidden" }).map((entry) => entry.word), ["zanjar", "acuerdo"]);
  assert.deepStrictEqual(listed(both, "es", { filter: "learning" }).length, 2);
  assert.deepStrictEqual(languagesOf(memory, ["fr", "es"]), ["fr", "es"]);
  assert.deepStrictEqual(languagesOf(emptyMemory(), ["es"]), []);
  /* Typed into the field, the rows follow in place. */
  const { page } = draw();
  const search = page.querySelector(".learn-search");
  search.value = "abk";
  search.dispatchEvent(new dom.window.Event("input"));
  assert.deepStrictEqual(wordsIn(page), ["acuerdo"]);
  search.value = "nichts";
  search.dispatchEvent(new dom.window.Event("input"));
  assert.strictEqual(page.querySelector(".learn-empty").textContent, de.vocabularyNone);
});

test("a row shows as many meanings as fit with room to spare, the rest counted", () => {
  /* A letter ten pixels wide; a margin of 15 %, at least 24. */
  const widthOf = (said) => said.length * 10;
  assert.strictEqual(meaningsThatFit(["Kaution", "Bürgschaft"], 300, widthOf), 2);
  /* 200 leaves 170: both (230) do not fit, one with "+1" (106) does. */
  assert.strictEqual(meaningsThatFit(["Kaution", "Bürgschaft"], 200, widthOf), 1);
  /* 76 left: "a, b" and "+2" just fit. */
  assert.strictEqual(meaningsThatFit(["a", "b", "c", "d"], 100, widthOf), 2);
  assert.strictEqual(meaningsThatFit(["sehr lange Bedeutung"], 50, widthOf), 1);
});

test("a cell of meanings shows the first of them and counts the rest, all of them under the pointer", () => {
  /* The vocabulary's list and a practised word alike; each says how its
     meanings are drawn and joined under the pointer. */
  const plain = meaningCell(["Kaution", "Bürgschaft", "Pfand"], "practice-word-meaning", "practice-word-senses");
  assert.deepStrictEqual([plain.firstChild.textContent, plain.lastChild.hidden, plain.title], ["Kaution, Bürgschaft, Pfand", true, ""]);
  showMeanings(plain, 1);
  assert.deepStrictEqual([plain.firstChild.textContent, plain.lastChild.textContent, plain.title], ["Kaution", "+2", "Kaution, Bürgschaft, Pfand"]);
  showMeanings(plain, 3);
  assert.strictEqual(plain.getAttribute("title"), null);
  const listed = meaningCell(["die Kaution", "das Pfand"], "learn-meaning", "learn-meaning-first", { write: (sense) => element("b", sense), tip: "; " });
  showMeanings(listed, 1);
  assert.deepStrictEqual([listed.firstChild.innerHTML, listed.title], ["<b>die Kaution</b>", "die Kaution; das Pfand"]);
});

test("the search finds a word on its card below the ones found by name or meaning, and its cross empties it", () => {
  const { page } = draw();
  const search = page.querySelector(".learn-search");
  const clear = page.querySelector(".learn-search-clear");
  assert.strictEqual(search.getAttribute("autocapitalize"), "none");
  assert.ok(clear.hidden);
  /* "kaution" is la fianza's meaning: found above, not again below. */
  search.value = "Kaution";
  search.dispatchEvent(new dom.window.Event("input"));
  assert.deepStrictEqual(wordsIn(page), ["la fianza"]);
  assert.ok(page.querySelector(".learn-rows-heading").hidden);
  assert.ok(!clear.hidden);
  /* Its note, its sentence and its example are on the card alone. */
  for (const typed of ["mietrecht", "casero", "pagó"]) {
    search.value = typed;
    search.dispatchEvent(new dom.window.Event("input"));
    assert.deepStrictEqual(wordsIn(page), ["la fianza"], typed);
    const heading = page.querySelector(".learn-rows-heading");
    assert.ok(!heading.hidden);
    assert.strictEqual(heading.textContent, de.vocabularyOnCard);
    /* On the page's grey between two tables, the found word in the second. */
    assert.ok(heading.previousElementSibling.matches(".learn-table") && heading.nextElementSibling.matches(".learn-table"));
    assert.strictEqual(heading.previousElementSibling.querySelector(".learn-empty").textContent, de.vocabularyNone);
    assert.ok(heading.nextElementSibling.querySelector(".learn-row"));
    assert.strictEqual(page.querySelector(".learn-count-line").textContent, de.vocabularyCount(1));
  }
  /* A language's code is no text on a card. */
  assert.deepStrictEqual(listed(memoryOf(), "es", { query: "es", onCard: true }).map((entry) => entry.word), []);
  /* A third language's meanings are found with the meanings, in any language, and not again below. */
  const withThird = withCard(emptyMemory(), { language: "es", word: "andar", now: START,
    card: { meanings: lines("gehen"), note: "", third: { language: "fr", meanings: lines("marcher") } } });
  assert.deepStrictEqual(listed(withThird, "es", { query: "Marcher" }).map((entry) => entry.word), ["andar"]);
  assert.deepStrictEqual(listed(withThird, "es", { query: "marcher", onCard: true }).map((entry) => entry.word), []);
  clear.dispatchEvent(new dom.window.MouseEvent("click"));
  assert.strictEqual(search.value, "");
  assert.ok(clear.hidden);
  assert.deepStrictEqual(wordsIn(page), ["zanjar", "la fianza", "acuerdo"]);
});

test("an empty vocabulary names the ways a first word comes in, the lines its question mark has", () => {
  const lines = (page) => [...page.querySelectorAll(".learn-empty-ways li")];
  const helpedIn = (page) => [...page.querySelectorAll(".learn-review-help-card .help-list li")].map((line) => line.textContent);
  /* A computer: a translation, hiding, the shortcut, the symbol's menu,
     the button — each line short, without a comma at its end. */
  const { page } = draw({}, {}, emptyMemory());
  const paragraphs = [...page.querySelectorAll(".learn-empty > p")].map((node) => node.textContent);
  assert.deepStrictEqual(paragraphs, [de.vocabularyEmpty, de.vocabularyHelpLead]);
  assert.strictEqual(lines(page).length, 5);
  assert.match(lines(page)[0].textContent, /in einer Übersetzung/);
  assert.ok(lines(page)[0].querySelector(".inline-icon svg"));
  assert.match(lines(page)[1].textContent, /ausblendest$/);
  assert.match(lines(page)[2].textContent, /Tastenkürzel/);
  assert.strictEqual(lines(page)[3].textContent, de.vocabularyMenu);
  assert.match(lines(page)[4].textContent, /^oben auf/);
  assert.ok(lines(page).every((line) => !/[,.]$/.test(line.textContent)));
  /* Behind the question mark the very same lines. */
  const { page: full } = draw();
  assert.deepStrictEqual(helpedIn(full).slice(-5), lines(page).map((line) => line.textContent));
  /* Windows names its own place for the menu. */
  assert.match(labels("de", "windows").vocabularyMenu, /Infobereich/);
  /* A shortcut set is named by its keys, the settings where it changes. */
  const keyed = learnView({ memory: emptyMemory(), view: {}, text: de, reader: "de", cardKey: "⌃⌥K" }, { show: () => {} });
  assert.match(lines(keyed)[2].textContent, /Tastenkürzel ⌃⌥K drückst \(zu ändern in den Einstellungen\)$/);
  assert.match(lines(page)[2].textContent, /festzulegen in den Einstellungen\)$/);
  /* A phone: a translation, hiding, the share menu, the plus in the bar
     held for what was copied (author 2026-12-06), the controls for the
     Control Center or the Lock Screen (author 2026-12-03). */
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const phone = labels("de", "ios");
    const shown = learnView({ memory: emptyMemory(), view: { language: "es", filter: "all", query: "", word: "" }, text: phone, reader: "de", languages: ["en", "es"] }, { show: () => {} });
    assert.strictEqual(lines(shown).length, 5);
    assert.strictEqual(lines(shown)[2].textContent, phone.vocabularyWays.share);
    assert.ok(lines(shown)[3].querySelector(".inline-icon.in-bar svg"), "the plus as it stands in the bar");
    assert.strictEqual(lines(shown)[4].textContent, phone.vocabularyWays.control);
    const fullPhone = learnView({ memory: memoryOf(), view: { language: "es", filter: "all", query: "", word: "" }, text: phone, reader: "de", languages: ["en", "es"] }, { show: () => {} });
    assert.deepStrictEqual(helpedIn(fullPhone).slice(-5), lines(shown).map((line) => line.textContent));
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

/* On a phone the page is cut in two areas (author 2026-12-03): the
   vocabulary, no button for a new card in its title line (the plus is in
   the bar, author 2026-12-06); learning, what
   is ready today under its large name and its question mark, a sentence
   where nothing is learned yet. */
test("a phone's vocabulary and learning each draw their part of the list", () => {
  const { page: words } = draw({}, { part: "words", leaveFromList: false });
  assert.strictEqual(words.querySelector(".learn-today-row"), null, "nothing of learning in the vocabulary");
  assert.strictEqual(words.querySelector('.learn-title-row [data-icon="add"], .learn-title-row [data-icon="paste"]'), null,
    "no button for a new card in the title line");
  assert.strictEqual(words.querySelectorAll("h2").length, 1, "named once, no Mein Vokabular under it");
  assert.ok(wordsIn(words).length, "the words listed");
  const { page: empty } = draw({}, { part: "words", leaveFromList: false }, emptyMemory());
  assert.ok(empty.querySelector(".learn-empty"));

  const { page: learning } = draw({}, { part: "learning", leaveFromList: false });
  assert.strictEqual(learning.querySelector(".learn-title-row .learn-list-title").textContent, de.reviewToday);
  assert.ok(learning.querySelector(".learn-title-row .learn-heading-help"), "the question mark beside the name");
  assert.ok(learning.querySelector(".learn-today-row"), "what is ready today");
  assert.strictEqual(learning.querySelectorAll("h2").length, 1, "named once");
  assert.strictEqual(learning.querySelector(".learn-row"), null, "no list of words");
  const { page: none } = draw({}, { part: "learning", leaveFromList: false }, emptyMemory());
  assert.strictEqual(none.querySelector(".learn-empty").textContent, de.learningEmpty);
  assert.ok(none.querySelector(".learn-heading-help"), "the question mark even then");
});

test("a word of the reader's own language is said aloud nowhere, as in a reading", () => {
  /* author 2026-11-30. */
  const tools = { show: () => {}, speak: () => {}, canSpeak: () => true };
  const page = learnView({ memory: memoryOf(), view: { language: "es", filter: "all", query: "", word: "la fianza" }, text: de, reader: "es", languages: ["es"] }, tools);
  assert.strictEqual(page.querySelector(".learn-headword").textContent, "la fianza");
  assert.strictEqual(page.querySelector("button[data-icon='speak']"), null);
});

test("a word is drawn as a dictionary has it, the sentence it was read in first and apart", () => {
  const done = [];
  const tools = {
    speak: (...said) => done.push(["speak", ...said]), canSpeak: () => true,
    search: (term) => done.push(["search", term]), searchName: () => "DuckDuckGo",
    hide: (entry, on) => done.push(["hide", entry.word, on]),
    remove: (entry) => done.push(["remove", entry.word]),
    direction: (entry, value) => done.push(["direction", entry.word, value]),
  };
  const { page, shown } = draw({ word: "la fianza" }, tools);
  assert.strictEqual(page.querySelector(".learn-headword").textContent, "la fianza");
  assert.deepStrictEqual([...page.querySelectorAll(".learn-meanings p")].map((p) => p.textContent), ["die Kaution", "die Bürgschaft"]);
  assert.strictEqual(page.querySelector(".learn-note").textContent, "Im Mietrecht üblich.");
  const [read, example] = page.querySelectorAll(".learn-example");
  assert.ok(read.classList.contains("learn-read"));
  /* Under the headings the card's form gives its parts, in its order. */
  assert.deepStrictEqual([...page.querySelectorAll(".learn-fields .card-field-head .name")].map((name) => name.textContent),
    ["Deutsch", de.cardNote, de.cardContext, de.cardExamples]);
  assert.strictEqual(read.querySelector(".learn-sentence").textContent, "El casero no devolvió las fianzas.");
  /* The word in it not set apart (author 2026-11-19). */
  assert.strictEqual(page.querySelector(".learn-sentence strong"), null);
  assert.strictEqual(read.querySelector(".learn-translation").textContent, "Der Vermieter gab die Kautionen nicht zurück.");
  assert.ok(!example.classList.contains("learn-read"));
  assert.strictEqual(example.querySelector(".learn-sentence").textContent, "Pagó la fianza.");
  /* Nothing about the forms it was seen in, and no date before it was asked. */
  assert.ok(!page.textContent.includes("fianzas,"));
  /* Learned, and ready today. */
  assert.strictEqual(page.querySelector(".learn-state").textContent, [de.vocabularyLearning, de.standingReady].join(" · "));
  /* The loudspeaker beside the word, as in the reviews (author 2026-11-23). */
  const voice = page.querySelector(".learn-headword-group button[data-icon='speak']");
  assert.ok(voice && voice.previousElementSibling.matches(".learn-headword"));
  voice.click();
  const icons = [...page.querySelectorAll(".learn-actions button")];
  assert.deepStrictEqual(icons.map((node) => node.getAttribute("aria-label")), [de.searchWith("DuckDuckGo"), de.wordEdit, de.hideTerm, de.wordRemove]);
  for (const node of icons) node.click();
  /* A loudspeaker on every sentence, the text's and the examples', outside
     the sentence the hover reads. */
  const said = [...page.querySelectorAll(".learn-example")].map((item) => item.querySelector(".learn-sentence-speak"));
  assert.strictEqual(said.length, 2);
  assert.ok(said.every((node) => node && !node.closest(".learn-sentence")));
  said[1].click();
  /* Which way it is asked, named by the two languages; both by default. */
  const choice = page.querySelector(".learn-setting select");
  assert.deepStrictEqual([...choice.options].map((option) => option.textContent), [de.directionBoth, "Nur Spanisch → Deutsch", "Nur Deutsch → Spanisch"]);
  assert.strictEqual(choice.value, "both");
  assert.ok(!choice.disabled);
  choice.value = "produce";
  choice.dispatchEvent(new dom.window.Event("change"));
  assert.deepStrictEqual(done.filter(([what]) => what !== "search"),
    [["speak", "la fianza", "es"], ["hide", "la fianza", true], ["remove", "la fianza"], ["speak", "Pagó la fianza.", "es"], ["direction", "la fianza", "produce"]]);
  /* The pencil opens the card where it stands. */
  assert.strictEqual(shown[0].editing, true);
  page.querySelector(".way-back").click();
  assert.strictEqual(shown[1].word, "");
});

test("a verb has its conjugation beside the search", () => {
  const opened = [];
  const { page } = draw({ word: "zanjar" }, { open: (url) => opened.push(url), search: () => {}, hide: () => {}, remove: () => {} });
  const button = page.querySelector(".learn-actions button[data-icon='conjugation']");
  assert.strictEqual(button.getAttribute("aria-label"), de.conjugation);
  assert.ok(page.querySelector(".learn-actions button[data-icon='search']"));
  button.click();
  assert.ok(opened[0].includes("zanjar"));
});

test("a card is corrected where the word stands, in the fields it was made in", async () => {
  const saved = [];
  const { page, shown } = draw({ word: "la fianza", editing: true }, { save: (entry, parts) => saved.push([entry.word, parts]) });
  assert.ok(page.classList.contains("learn-editing"));
  const boxes = [...page.querySelectorAll(".card-box")].filter((box) => !box.closest(".card-hook"));
  assert.deepStrictEqual(boxes.map((box) => box.value), ["la fianza", "die Kaution", "die Bürgschaft", "Im Mietrecht üblich.",
    "El casero no devolvió las fianzas.", "Der Vermieter gab die Kautionen nicht zurück.", "Pagó la fianza.", "Er zahlte die Kaution."]);
  /* Both ways out at the top, where the word's page has its way back. */
  const [save, cancel] = page.querySelectorAll(".learn-edit-bar .way-back");
  assert.deepStrictEqual([save.textContent, cancel.textContent], [de.editSaveBack, de.editDiscard]);
  assert.ok(!page.querySelector(".card-actions"));
  /* Without its word there is nothing to save. */
  boxes[0].value = " ";
  boxes[0].dispatchEvent(new dom.window.Event("input"));
  assert.ok(save.disabled);
  boxes[0].value = "la fianza";
  boxes[1].value = "die Mietkaution";
  boxes[1].dispatchEvent(new dom.window.Event("input"));
  assert.ok(!save.disabled);
  save.click();
  assert.strictEqual(saved[0][0], "la fianza");
  assert.deepStrictEqual(saved[0][1].meanings, lines("die Mietkaution;\ndie Bürgschaft"));
  assert.deepStrictEqual(saved[0][1].examples, [{ text: "Pagó la fianza.", translation: "Er zahlte die Kaution." }]);
  cancel.click();
  assert.strictEqual(shown[0].editing, false);
});

test("a word corrected into a card written otherwise may be kept apart, and saving says so", () => {
  const saved = [];
  const { page } = draw({ word: "la fianza", editing: true }, {
    save: (entry, parts) => saved.push(parts),
    existing: (entry, word) => (word.trim() === "depósitos" ? { word: "el depósito" } : null),
  });
  const joining = page.querySelector(".learn-joining");
  const term = page.querySelector(".card-box");
  term.value = "depósitos";
  term.dispatchEvent(new dom.window.Event("input"));
  joining.querySelector(".card-known-apart").click();
  assert.strictEqual(joining.querySelector(".card-notice-text").textContent, `${de.cardApart} ${de.cardJoinAnyway}`);
  page.querySelector(".learn-edit-bar .way-back").click();
  assert.strictEqual(saved[0].apart, true);
});

test("a word corrected into one kept already says so under the word, and its base form stands under the word", async () => {
  const saved = [];
  const { page } = draw({ word: "la fianza", editing: true }, {
    save: (entry, parts) => saved.push(parts),
    existing: (entry, word) => (word.trim() === "el depósito" ? { word: "el depósito" } : null),
    findBase: async (language, word) => ({ "la fianza": "fianza", "el depósito": "depósito" }[word.trim()] || ""),
  });
  const joining = page.querySelector(".learn-joining");
  assert.ok(joining.hidden);
  assert.ok(joining.closest(".card-field"), "under the word, where the base form's line stands");
  const term = page.querySelector(".card-box");
  term.value = "el depósito";
  term.dispatchEvent(new dom.window.Event("input"));
  assert.ok(!joining.hidden, "said before saving");
  assert.strictEqual(joining.querySelector(".card-notice-text").textContent, de.cardKnown);
  assert.strictEqual(joining.querySelector(".learn-review-help-mark").getAttribute("aria-label"), de.cardJoinWhy);
  assert.strictEqual(joining.querySelector(".card-base-about").textContent, de.editJoinAbout);
  /* Asked once typing rests, or at once on leaving the field. */
  term.dispatchEvent(new dom.window.Event("blur"));
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(page.querySelector(".card-base-value").textContent, "depósito");
  page.querySelector(".learn-edit-bar .way-back").click();
  assert.strictEqual(saved[0].base, "depósito");
});

test("a word only hidden is a card with its learning off, nothing to make first (author 2026-11-23)", () => {
  const learned = [];
  const { page } = draw({ word: "acuerdo" }, { learning: (entry, on) => learned.push([entry.word, on]), hide: () => {}, remove: () => {} });
  const icons = [...page.querySelectorAll(".learn-actions button")];
  assert.deepStrictEqual(icons.map((node) => node.getAttribute("aria-label")), [de.wordEdit, de.wordLearn, de.showTerm, de.wordRemove]);
  assert.strictEqual(icons[1].getAttribute("aria-pressed"), "false");
  assert.strictEqual(icons[2].getAttribute("aria-pressed"), "true");
  icons[1].click();
  assert.deepStrictEqual(learned, [["acuerdo", true]]);
  /* Hidden from the terms, said on a line of its own (author 2026-11-18). */
  /* Not learned, said where the learning is, then hidden from the terms
     on a line of its own (author 2026-11-18, 2026-11-23). */
  assert.deepStrictEqual([...page.querySelectorAll(".learn-state")].map((node) => node.textContent), [de.wordNotLearning, de.wordHiddenInTerms]);
  assert.ok(page.querySelectorAll(".learn-state")[1].matches(".learn-state-hidden"));
  /* How it would be learned, greyed while its learning is off. */
  const way = page.querySelector(".learn-setting select");
  assert.ok(way.disabled && page.querySelector(".learn-setting").matches(".learn-setting-off"));
  assert.strictEqual(way.value, "both");
});

test("a word taken off is named under the list, with the way back on a button", () => {
  const memory = memoryOf();
  const gone = entryFor(memory, "es", "acuerdo");
  const back = [];
  const { page } = draw({ removed: gone }, { restore: (entry) => back.push(entry.word) });
  assert.ok(page.querySelector(".learn-removed").textContent.startsWith(de.wordRemoved("acuerdo")));
  const undo = page.querySelector(".learn-removed button");
  assert.strictEqual(undo.textContent, de.undo);
  undo.click();
  assert.deepStrictEqual(back, ["acuerdo"]);
});

test("the note of a word taken off goes once its seconds are past and the reader has moved on elsewhere, not before", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const document = dom.window.document;
  const note = document.createElement("div");
  note.className = "learn-removed";
  const elsewhere = document.createElement("p");
  document.body.append(note, elsewhere);
  const tap = (node) => node.dispatchEvent(new dom.window.Event("pointerdown", { bubbles: true }));
  let gone = 0;
  whenReaderMovesOn(document, { after: 4000, besides: ".learn-removed", then: () => gone++ });
  tap(elsewhere);
  context.mock.timers.tick(3999);
  assert.strictEqual(gone, 0, "not before its seconds");
  context.mock.timers.tick(1);
  assert.strictEqual(gone, 1, "a tap before them counts once they are past");
  /* Looked at only: it stays until a tap, and one on itself is no moving on. */
  let later = 0;
  whenReaderMovesOn(document, { after: 4000, besides: ".learn-removed", then: () => later++ });
  context.mock.timers.tick(10000);
  tap(note);
  assert.strictEqual(later, 0);
  tap(elsewhere);
  assert.strictEqual(later, 1);
  tap(elsewhere);
  assert.strictEqual(later, 1, "once");
  note.remove();
  elsewhere.remove();
});

test("a word sits as well as its ways asked, on average and rounded down, and says when it is asked next", async () => {
  const schedule = await createSchedule({ fuzz: false });
  let strong = schedule.fresh("a", START);
  for (const at of [0, 3, 14, 50, 200]) strong = schedule.answered(strong, GRADES.right, START + at * DAY);
  const fresh = schedule.fresh("b", START);
  const weak = schedule.answered(schedule.fresh("c", START), GRADES.wrong, START);
  const high = levelOfEntry({ cards: { recognize: strong } }, "recognize");
  assert.strictEqual(high, 4);
  assert.strictEqual(levelOfEntry({ cards: { recognize: weak } }, "recognize"), 1);
  assert.strictEqual(levelOfEntry({ cards: { recognize: strong, produce: weak } }), 2, "(4 + 1) / 2, rounded down");
  /* A way switched on, not begun yet, counts as nothing: a word known one
     way is not known both. */
  assert.strictEqual(levelOfEntry({ cards: { recognize: strong, produce: fresh } }), 2, "(4 + 0) / 2");
  assert.strictEqual(levelOfEntry({ cards: { recognize: strong } }), 2, "no card yet the other way");
  /* Asked at all, one bar at least: a first answer is not drawn as nothing. */
  assert.strictEqual(levelOfEntry({ cards: { recognize: weak } }), 1, "(1 + 0) / 2, yet one bar");
  assert.strictEqual(levelOfEntry({ cards: { produce: fresh } }), 0, "never asked");
  assert.strictEqual(isHidden({ state: LEARNING, cards: { recognize: strong } }), false, "known one way, both asked: it does not sit");
  /* A way switched off keeps its card but no longer counts — by the word's
     own choice or by its language's preset. */
  assert.strictEqual(levelOfEntry({ direction: "recognize", cards: { recognize: strong, produce: weak } }), high);
  assert.strictEqual(levelOfEntry({ cards: { recognize: strong, produce: weak } }, "recognize"), high);
  assert.strictEqual(levelOfEntry({ cards: { recognize: strong, produce: weak } }, "produce"), 1);
  /* Four bars only where both ways sit: the word leaves the terms only then. */
  let almost = schedule.fresh("d", START);
  for (const at of [0, 3, 14]) almost = schedule.answered(almost, GRADES.right, START + at * DAY);
  assert.strictEqual(levelOfEntry({ cards: { recognize: strong, produce: almost } }), 3);
  const sitting = { state: LEARNING, cards: { recognize: strong, produce: almost } };
  assert.strictEqual(isHidden(sitting), false);
  assert.strictEqual(isHidden(sitting, true, "recognize"), true, "learned one way only, that way decides");
  assert.strictEqual(levelOfEntry({}), 0);
  /* The earliest of its cards, in the reader's words. */
  const entry = { cards: { recognize: { due: START + 5 * DAY }, produce: { due: START + DAY } } };
  assert.strictEqual(dueText(entry, "de", START), "morgen");
  assert.strictEqual(dueText({ cards: { recognize: { due: START + 12 * DAY } } }, "de", START), "in 12 Tagen");
  assert.strictEqual(dueText({ cards: { recognize: { due: START - DAY } } }, "de", START), "heute");
  assert.strictEqual(dueText({}, "de", START), "");
  /* On the word's page, behind how it stands. */
  let memory = memoryOf();
  memory = { ...memory, words: { ...memory.words, "es:zanjar": { ...memory.words["es:zanjar"], direction: "recognize", cards: { recognize: { ...strong, due: Date.now() + 3 * DAY } } } } };
  const { page } = draw({ word: "zanjar" }, { hide: () => {}, remove: () => {} }, memory);
  assert.ok(page.querySelector(".learn-state").textContent.includes(de.wordDue("in 3 Tagen")));
});

test("the list's bars count the ways the language asks", async () => {
  const schedule = await createSchedule({ fuzz: false });
  let strong = schedule.fresh("a", START);
  for (const at of [0, 3, 14, 50, 200]) strong = schedule.answered(strong, GRADES.right, START + at * DAY);
  const weak = schedule.answered(schedule.fresh("c", START), GRADES.wrong, START);
  let memory = memoryOf();
  memory = { ...memory, words: { ...memory.words, "es:zanjar": { ...memory.words["es:zanjar"], cards: { recognize: strong, produce: weak } } } };
  const bars = (rulesOf) => {
    const page = learnView({ memory, view: { language: "es", filter: "all", query: "", word: "" }, text: de, reader: "de", languages: ["es"], rulesOf }, { show: () => {} });
    return [...page.querySelectorAll(".learn-row")].find((row) => row.textContent.includes("zanjar")).querySelector(".learn-level").dataset.level;
  };
  assert.strictEqual(bars(() => ({ direction: "both" })), "2");
  assert.strictEqual(bars(() => ({ direction: "recognize" })), "4");
});

test("a word's page shows a meaning's note and the word's in grey, and the memory hook under its heading", () => {
  const memory = withCard(emptyMemory(), { language: "es", word: "la planta", now: START,
    card: { meanings: lines("das Stockwerk (in Gebäuden);\ndie Pflanze"), termNote: "Gebäude", note: "", hook: "„Plan“ – ein Plan für jedes Stockwerk." } });
  const page = learnView({ memory, view: { language: "es", word: "la planta" }, text: de, reader: "de", now: START }, { show: () => {} });
  assert.deepStrictEqual([...page.querySelectorAll(".learn-meanings .learn-aside")].map((n) => n.textContent), ["in Gebäuden"]);
  assert.strictEqual(page.querySelector(".learn-word-aside").textContent, "Gebäude");
  assert.ok(page.textContent.includes("„Plan“ – ein Plan für jedes Stockwerk."));
});

test("a word's page lays its example sentences out for the hover once the aligner has answered", () => {
  const asked = [];
  const readings = [];
  let answer = null;
  const tools = {
    exampleLinks: (pairs) => { asked.push(pairs); return answer; },
    pageReading: (state, options) => readings.push([state, options]),
  };
  const before = draw({ word: "la fianza" }, tools).page;
  assert.deepStrictEqual(asked[0], [
    { sentence: "El casero no devolvió las fianzas.", translation: "Der Vermieter gab die Kautionen nicht zurück." },
    { sentence: "Pagó la fianza.", translation: "Er zahlte die Kaution." },
  ]);
  assert.strictEqual(before.querySelector(".words"), null, "nothing laid out before the answer");
  answer = [[[0, 0], [1, 1], [2, 4], [3, 3], [4, 5], [5, 5]], [[0, 1], [1, 3], [2, 4]]];
  const { page } = draw({ word: "la fianza" }, tools);
  const second = page.querySelectorAll(".words[data-panel=\"0\"]")[1];
  assert.deepStrictEqual([...second.querySelectorAll(".w")].map((word) => [word.textContent, word.dataset.from]),
    [["Pagó", "35"], ["la", "40"], ["fianza", "43"]], "places counted on through the page's sentences");
  const [state, options] = readings.at(-1);
  assert.deepStrictEqual(state.panels.map((panel) => panel.code), ["es", "de"]);
  assert.ok(state.glance.sentences.length === 2 && options.signs === false, "no sign over the words");
});

test("a word of a word's example is looked up as in a sentence practised, its area under the example", () => {
  /* author 2026-11-30. */
  const picks = [];
  let picked = null;
  const tools = {
    exampleLinks: () => [[[0, 0], [1, 1], [2, 4], [3, 3], [4, 5], [5, 5]], [[0, 0], [0, 1], [1, 2], [2, 3]]],
    pageReading: () => {},
    canPractice: () => true,
    practice: { pick: (asked) => picks.push(asked), picked: () => picked, rowTools: () => ({ reader: "de" }), folded: () => new Set() },
  };
  const { page } = draw({ word: "la fianza" }, tools);
  document.body.append(page);
  const fianza = [...page.querySelectorAll(".words[data-panel=\"0\"]")[1].querySelectorAll(".w")].at(-1);
  fianza.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, button: 0 }));
  fianza.dispatchEvent(new window.MouseEvent("mouseup", { bubbles: true, button: 0 }));
  assert.deepStrictEqual(picks.at(-1), { where: "word:es:la fianza:1", start: 43, end: 49, term: "fianza", sentence: "Pagó la fianza." });
  /* Its sentences are picked as a practised one is, with the hand and the
     word under the pointer set apart in its group; the translations not. */
  assert.ok(page.querySelectorAll(".words[data-panel=\"0\"]")[1].matches(".practice-pickable"));
  assert.strictEqual(page.querySelector(".words[data-panel=\"1\"].practice-pickable"), null);
  /* The reader's own translation looks nothing up. */
  const kaution = [...page.querySelectorAll(".words[data-panel=\"1\"]")[1].querySelectorAll(".w")].at(-1);
  kaution.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, button: 0 }));
  kaution.dispatchEvent(new window.MouseEvent("mouseup", { bubbles: true, button: 0 }));
  assert.strictEqual(picks.length, 1);
  page.remove();
  picked = { ...picks[0], status: "working", marked: null, trail: null, place: 0 };
  const again = draw({ word: "la fianza" }, tools).page;
  /* Framed where it was picked, the ground where it went. */
  assert.deepStrictEqual([...again.querySelectorAll(".words .sel")].map((sel) => [sel.textContent, sel.classList.contains("picked")]),
    [["fianza", true], ["Kaution", false]]);
  const area = again.querySelector(".practice-picked-area");
  assert.ok(area, "the picked word's area");
  assert.ok(area.previousElementSibling.matches(".card-examples") && area.previousElementSibling.textContent.includes("Pagó la fianza."), "under the examples");
  /* Another word's page does not show it. */
  assert.ok(!draw({ word: "zanjar" }, tools).page.querySelector(".practice-picked-area"));
});

/* On a phone a word's line holds the word, its pencil and three dots; the
   rest is behind the dots, in the menu a reading's rows have (author
   2026-12-10). */
test("on a phone a word's page has the pencil and three dots beside the word, the rest in their menu", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const menuItems = () => [...document.body.querySelectorAll(".row-menu .row-menu-item")];
  try {
    const done = [];
    const tools = {
      speak: (words) => done.push(["speak", words]), canSpeak: () => true,
      search: (term) => done.push(["search", term]), searchName: () => "DuckDuckGo",
      open: (url) => done.push(["open", url]),
      learning: (entry, on) => done.push(["learning", entry.word, on]),
      hide: (entry, on) => done.push(["hide", entry.word, on]),
      remove: (entry) => done.push(["remove", entry.word]),
    };
    const { page, shown } = draw({ word: "la fianza" }, tools);
    const head = page.querySelector(".learn-entry-head");
    const rail = head.querySelector(".learn-actions");
    assert.ok(rail, "in the word's line");
    assert.deepStrictEqual([...rail.children].map((node) => node.dataset.icon), ["edit", "ellipsis"]);
    /* The loudspeaker is in the menu, not beside the word. */
    assert.strictEqual(head.querySelector(".learn-headword-group button"), null);
    rail.querySelector("[data-icon='edit']").click();
    assert.strictEqual(shown.at(-1).editing, true);

    const dots = rail.querySelector("[data-icon='ellipsis']");
    assert.strictEqual(dots.getAttribute("aria-label"), de.rowMenu);
    dots.click();
    assert.strictEqual(document.body.querySelector(".row-menu-title").textContent, "la fianza");
    assert.deepStrictEqual(menuItems().map((item) => [item.dataset.icon, item.textContent]),
      [["speak", de.speak], ["learn", de.wordStopLearning], ["search", de.searchWith("DuckDuckGo")], ["hide", de.hideTerm], ["remove", de.wordRemove]]);
    /* Saying it aloud leaves the menu open; anything else closes it. */
    menuItems()[0].click();
    assert.ok(document.body.querySelector(".row-menu"));
    menuItems()[1].click();
    assert.ok(!document.body.querySelector(".row-menu"));
    for (const icon of ["search", "hide", "remove"]) {
      dots.click();
      document.body.querySelector(`.row-menu [data-icon='${icon}']`).click();
    }
    assert.deepStrictEqual(done.filter(([what]) => what !== "search"),
      [["speak", "la fianza"], ["learning", "la fianza", false], ["hide", "la fianza", true], ["remove", "la fianza"]]);
    assert.ok(!document.body.querySelector(".row-menu"));

    /* A verb has its conjugation before the search. */
    const verb = draw({ word: "zanjar" }, tools).page;
    verb.querySelector(".learn-entry-head [data-icon='ellipsis']").click();
    assert.deepStrictEqual(menuItems().map((item) => item.dataset.icon), ["speak", "learn", "conjugation", "search", "hide", "remove"]);
    dots.click();
    dots.click();

    /* A hidden word's eye says it shows the word again. */
    const shy = draw({ word: "acuerdo" }, tools).page;
    const shyRail = shy.querySelector(".learn-entry-head .learn-actions");
    assert.deepStrictEqual([...shyRail.children].map((node) => node.dataset.icon), ["edit", "ellipsis"]);
    shyRail.lastElementChild.click();
    assert.strictEqual(document.body.querySelector(".row-menu [data-icon='hide']").textContent, de.showTerm);
    shyRail.lastElementChild.click();
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
  /* On a computer nothing changes. */
  const { page } = draw({ word: "la fianza" }, { speak: () => {}, canSpeak: () => true, hide: () => {}, remove: () => {} });
  assert.ok(page.querySelector(".learn-headword-group button[data-icon='speak']"));
  assert.deepStrictEqual([...page.querySelectorAll(".learn-actions button")].map((node) => node.dataset.icon), ["edit", "hide", "remove"]);
});

test("on a phone the list's order is chosen beside its search, and its first page leads back to the reading", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const left = [];
    const { page, shown } = draw({}, { leave: () => left.push(true) });
    const choice = page.querySelector(".learn-sort:not(.learn-filter) select");
    assert.ok(choice, "the order's list");
    assert.strictEqual(page.querySelector(".learn-sort-name").textContent, de.vocabularySorts.newest);
    assert.deepStrictEqual([...choice.options].map((one) => one.textContent), Object.values(de.vocabularySorts));
    choice.value = "oldest";
    choice.dispatchEvent(new window.Event("change"));
    assert.deepStrictEqual([shown.at(-1).sort, shown.at(-1).down], ["added", false]);
    choice.value = "level";
    choice.dispatchEvent(new window.Event("change"));
    assert.deepStrictEqual([shown.at(-1).sort, shown.at(-1).down], ["level", false]);
    const back = page.querySelector('.way-back[data-back="close"]');
    assert.ok(page.firstElementChild.matches(".learn-top") && page.firstElementChild.contains(back));
    /* Search, how many words are listed and the order on one line; no
       headings over the list. */
    const find = page.querySelector(".learn-find");
    assert.ok(find.contains(page.querySelector(".learn-search")) && find.contains(choice));
    assert.strictEqual(find.querySelector(".learn-count-line").textContent, de.vocabularyCount(3));
    assert.ok(!page.querySelector(".learn-columns"));
    /* The filter a symbol beside the order, in the app's colour once set. */
    assert.ok(!page.querySelector(".learn-filters"));
    const filter = find.querySelector(".learn-filter select");
    assert.strictEqual(filter.getAttribute("aria-label"), de.vocabularyFilter);
    assert.strictEqual(filter.options.length, 9);
    assert.ok(!find.querySelector(".learn-filter-name"), "the symbol alone");
    assert.ok(!find.querySelector(".learn-filter.on"));
    filter.value = "hidden";
    filter.dispatchEvent(new window.Event("change"));
    assert.strictEqual(shown.at(-1).filter, "hidden");
    assert.ok(draw({ filter: "hidden" }, { leave: () => {} }).page.querySelector(".learn-filter.on"));
    back.click();
    assert.strictEqual(left.length, 1);
    /* A word's page steps back to the list, not out. */
    assert.strictEqual(draw({ word: "zanjar" }, { leave: () => {} }).page.querySelector("[data-back]").dataset.back, "step");
    /* Asked from a reading or a card, it leads back there. */
    const out = [];
    const asked = draw({ word: "zanjar", fromOutside: true }, { leave: () => out.push(true) }).page.querySelector("[data-back]");
    assert.strictEqual(asked.dataset.back, "close");
    asked.click();
    assert.strictEqual(out.length, 1);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
  assert.ok(!draw().page.querySelector(".learn-sort:not(.learn-filter)"), "a computer's headings sort");
});

test("the note that a word was taken off stays on its list only, and an older page brings it back nowhere", () => {
  const gone = { word: "acuerdo", language: "es" };
  const list = { word: "", removed: gone, filter: "all" };
  assert.strictEqual(removedNoteKept(list, { ...list, filter: "learning" }).removed, gone, "the list itself, filtered");
  assert.strictEqual(removedNoteKept(list, { ...list, word: "zanjar" }).removed, null, "a word opened");
  assert.strictEqual(removedNoteKept({ ...list, removed: null }, { ...list }).removed, null, "a page drawn before the note went");
});

test("a card being corrected has the fields' arrows and ⌘/Ctrl+Enter, as a card being made", async () => {
  /* author 2026-11-19. */
  const asked = [];
  const fillFor = (sides) => async (request) => { asked.push([sides.termLanguage, request.kind, request.text, request.word || ""]); return "Er zahlte die Bürgschaft."; };
  const { page } = draw({ word: "la fianza", editing: true }, { save: () => {}, fillFor });
  dom.window.document.body.append(page);
  const sentence = [...page.querySelectorAll(".card-examples .card-sentence")].at(-1);
  sentence.focus();
  const go = page.querySelector(".card-go");
  assert.ok(!go.hidden);
  go.click();
  await new Promise((done) => setTimeout(done, 0));
  assert.deepStrictEqual(asked, [["es", "sentence", "Pagó la fianza.", "la fianza"]]);
  assert.strictEqual(sentence.closest(".card-example").querySelector(".card-translation").value, "Er zahlte die Bürgschaft.");
  sentence.focus();
  sentence.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", metaKey: true, bubbles: true }));
  await new Promise((done) => setTimeout(done, 0));
  assert.strictEqual(asked.length, 2);
  page.remove();

  /* The word's arrow brings no examples here, the switch on or not (author 2026-12-06). */
  const examples = [];
  const corrected = draw({ word: "la fianza", editing: true }, {
    save: () => {}, fillFor: () => async () => ["die Kaution"],
    suggest: () => ({ cardExamples: true, example: async () => { examples.push(1); return { text: "Pagó.", translation: "Er zahlte." }; } }),
  });
  dom.window.document.body.append(corrected.page);
  const term = corrected.page.querySelector(".card-noted > .card-box");
  term.focus();
  corrected.page.querySelector(".card-go").click();
  for (let count = 0; count < 6; count++) await new Promise((done) => setTimeout(done, 0));
  assert.deepStrictEqual(examples, []);
  corrected.page.remove();
});

test("the word page's way it is asked has no Aus: the cap stops its learning, and the way stands greyed until it starts again", async () => {
  /* author 2026-11-23. */
  const done = [];
  const tools = { learning: async (entry, on) => done.push(["learning", on]), direction: (entry, way) => done.push(["direction", way]) };
  const { page } = draw({ word: "la fianza" }, tools);
  assert.ok(![...page.querySelector(".learn-setting select").options].some((one) => one.value === "off"));
  page.querySelector(".learn-actions button[data-icon='learn']").click();
  assert.deepStrictEqual(done, [["learning", false]]);
  const { withLearning } = await import("../../src/memory.js");
  const stopped = draw({ word: "la fianza" }, tools, withLearning(memoryOf(), { language: "es", word: "la fianza", on: false }));
  assert.ok(stopped.page.querySelector(".learn-setting select").disabled);
});

/* A card's third language (author 2026-11-22): on its word's page under its
   name, and on the card being corrected as a part of its own. */
test("a word's page shows the card's third language under its name, and the card being corrected keeps it", () => {
  const memory = withCard(emptyMemory(), { language: "es", word: "andar", now: START,
    card: { meanings: lines("gehen"), note: "", third: { language: "fr", meanings: lines("marcher;\naller (fam.)") } } });
  const page = learnView({ memory, view: { language: "es", word: "andar" }, text: de, reader: "de", now: START }, { show: () => {} });
  const third = page.querySelector(".card-third");
  assert.strictEqual(third.querySelector(".name").textContent, "Französisch");
  assert.deepStrictEqual([...third.querySelectorAll(".learn-box")].map((n) => n.firstChild.textContent), ["marcher", "aller"]);
  const editing = learnView({ memory, view: { language: "es", word: "andar", editing: true }, text: de, reader: "de", now: START }, { show: () => {}, languages: () => ["de", "es", "fr"] });
  assert.deepStrictEqual([...editing.querySelectorAll(".card-third-meaning")].map((box) => box.value), ["marcher", "aller"]);
  assert.strictEqual(editing.querySelector(".card-field-head .name").textContent, "Lernen · Spanisch");
});

test("a card written in another language than the reader's own says so on its page, in the reviews and in its form", () => {
  const memory = withCard(emptyMemory(), { language: "es", word: "la fianza", now: START - DAY,
    card: { meanings: lines("die Kaution"), meaningLanguage: "de" } });
  const en = labels("en");
  const page = learnView({ memory, view: { language: "es", word: "la fianza" }, text: en, reader: "en", now: START }, { show: () => {} });
  assert.strictEqual(page.querySelector(".learn-fields .card-field-head .name").textContent, "German");
  assert.strictEqual(page.querySelector(".learn-fields .learn-meanings").lang, "de");
  const own = learnView({ memory, view: { language: "es", word: "la fianza" }, text: de, reader: "de", now: START }, { show: () => {} });
  assert.strictEqual(own.querySelector(".learn-fields .learn-meanings").lang, "", "the reader's own: no language set apart");
  const editing = learnView({ memory, view: { language: "es", word: "la fianza", editing: true }, text: en, reader: "en", now: START }, { show: () => {} });
  assert.ok([...editing.querySelectorAll(".card-field-head .name")].some((name) => name.textContent === "German"), "the form's meanings under German");
  const review = learnView({ memory, view: { language: "es", review: true, shown: true }, text: en, reader: "en", now: START }, { show: () => {} });
  const titles = [...review.querySelectorAll(".learn-meanings-language")].map((node) => node.textContent);
  assert.ok(titles.includes("German"), titles.join());
});

test("a card kept from before the first language changed, given the new one as its third, shows those meanings as its own", () => {
  const memory = withCard(emptyMemory(), { language: "es", word: "la fianza", now: START - DAY,
    card: { meanings: lines("die Kaution"), meaningLanguage: "de", third: { language: "en", meanings: lines("the deposit") } } });
  const en = labels("en");
  /* The word's page: the reader's meanings first, under the card's own heading; the written ones after, under their language. */
  const page = learnView({ memory, view: { language: "es", word: "la fianza" }, text: en, reader: "en", now: START }, { show: () => {} });
  const parts = [...page.querySelectorAll(".learn-fields .card-field")];
  assert.strictEqual(parts[0].querySelector(".learn-box").firstChild.textContent, "the deposit");
  assert.strictEqual(parts[0].querySelector(".learn-meanings").lang, "", "the reader's own: no language set apart");
  const third = page.querySelector(".card-third");
  assert.strictEqual(third.querySelector(".name").textContent, "German");
  assert.strictEqual(third.querySelector(".learn-box").firstChild.textContent, "die Kaution");
  /* The list shows them. */
  const list = learnView({ memory, view: { language: "es" }, text: en, reader: "en", now: START }, { show: () => {} });
  const cell = list.querySelector(".learn-row .learn-meaning").textContent;
  assert.ok(cell.includes("the deposit") && !cell.includes("Kaution"), cell);
  /* The reviews' answer: the reader's meanings without a language named, the written ones as the third. */
  const review = learnView({ memory, view: { language: "es", review: true, shown: true }, text: en, reader: "en", now: START }, { show: () => {} });
  assert.deepStrictEqual([...review.querySelectorAll(".learn-meanings-language")].map((node) => node.textContent), []);
  assert.ok(review.querySelector(".learn-review-back .learn-meanings").textContent.includes("the deposit"));
  assert.strictEqual(review.querySelector(".learn-review-back .learn-third .learn-hook-title").textContent, "German");
  /* Corrected, the card is as kept: German meanings, English third. */
  const editing = learnView({ memory, view: { language: "es", word: "la fianza", editing: true }, text: en, reader: "en", now: START }, { show: () => {} });
  assert.ok([...editing.querySelectorAll(".card-field-head .name")].some((name) => name.textContent === "German"), "the form's meanings under German");
  assert.deepStrictEqual([...editing.querySelectorAll(".card-third-meaning")].map((box) => box.value), ["the deposit"]);
});

/* The list's memory with a dozen Spanish words more, each answered once
   on its day: enough to draw the growth. */
async function grownMemory(schedule, { since = START } = {}) {
  let memory = memoryOf();
  for (let at = 0; at < 12; at++) {
    const word = `palabra${at}`;
    const now = since + at * DAY;
    memory = withCard(memory, { language: "es", word, now, card: { meanings: lines("Wort"), note: "" } });
    memory = withWord(memory, { language: "es", word, cards: { recognize: schedule.answered(schedule.fresh(`${word}:recognize`, now), GRADES.right, now) }, now });
  }
  return memory;
}

test("above the list one bar of the language's words by step, from the new to what sits; tapped, how they grew", async () => {
  const schedule = await createSchedule({ fuzz: false });
  /* Two words learned, neither asked: too few to draw. */
  assert.strictEqual(draw({}, {}, memoryOf()).page.querySelector(".growth[data-kind]"), null);
  const memory = await grownMemory(schedule);
  /* Without a way to work out the past, the bar alone, not to be opened. */
  let { page } = draw({}, {}, memory);
  let bar = page.querySelector("[data-kind] > .growth-bar");
  assert.ok(bar.disabled);
  let shown;
  /* The two new words first, the twelve asked once on the first step. */
  const parts = [...page.querySelectorAll(".growth-part")];
  assert.deepStrictEqual(parts.map((part) => part.dataset.tone), ["0", "1", "2", "3", "4"]);
  assert.deepStrictEqual(parts.map((part) => part.hidden), [false, false, true, true, true]);
  assert.deepStrictEqual(parts.slice(0, 2).map((part) => part.textContent), ["2", "12"]);
  /* No names under the pointer on the parts: what the colours mean is
     behind the question mark, a dot and a name a line. */
  assert.ok(parts.every((part) => !part.title));
  assert.deepStrictEqual([...page.querySelectorAll(".colour-key li")].map((line) => [line.firstChild.dataset.tone, line.textContent]),
    de.levels.map((name, at) => [String(at), name]));
  /* Another language has its own, and here too few. */
  assert.strictEqual(draw({ language: "fr" }, {}, memory).page.querySelector(".growth[data-kind]"), null);

  ({ page, shown } = draw({}, { levelsAlong: schedule.levelsAlong }, memory));
  bar = page.querySelector("[data-kind] > .growth-bar");
  assert.strictEqual(bar.getAttribute("aria-expanded"), "false");
  assert.strictEqual(bar.title, de.growthShow);
  assert.strictEqual(page.querySelector(".growth-chart"), null);
  bar.click();
  assert.strictEqual(shown.at(-1).growth, true);

  ({ page, shown } = draw({ growth: true }, { levelsAlong: schedule.levelsAlong }, memory));
  assert.strictEqual(page.querySelector("[data-kind] > .growth-bar").getAttribute("aria-expanded"), "true");
  /* What sits at the bottom, the new on top: the top drawn first, each
     part below over it. */
  assert.deepStrictEqual([...page.querySelectorAll(".growth-area")].map((path) => path.dataset.tone), ["0", "1"]);
  assert.strictEqual(page.querySelector("[data-kind] > .growth-bar").title, de.growthHide);
  const axis = page.querySelector("[data-kind] .growth-axis");
  /* The first date with its year; not half a year old, nothing to switch. */
  assert.match(axis.firstChild.textContent, /2026/);
  assert.strictEqual(axis.lastChild.textContent, de.growthToday);
  assert.strictEqual(axis.tagName, "DIV");
  page.querySelector("[data-kind] > .growth-bar").click();
  assert.strictEqual(shown.at(-1).growth, false);
  /* Opened, it closes the days learned on. */
  ({ page, shown } = draw({ days: true }, { levelsAlong: schedule.levelsAlong }, memory));
  page.querySelector("[data-kind] > .growth-bar").click();
  assert.deepStrictEqual([shown.at(-1).growth, shown.at(-1).days], [true, false]);
});

test("a vocabulary older than a year goes from half a year to a year to all of it on a tap on the dates", async () => {
  const schedule = await createSchedule({ fuzz: false });
  const old = await grownMemory(schedule, { since: Date.now() - 400 * DAY });
  const tapped = (view) => {
    const { page, shown } = draw({ growth: true, ...view }, { levelsAlong: schedule.levelsAlong }, old);
    const axis = page.querySelector("[data-kind] button.growth-axis");
    axis.click();
    return [axis.getAttribute("aria-label"), shown.at(-1).growthSpan];
  };
  assert.deepStrictEqual(tapped({}), [de.growthYear, "year"]);
  assert.deepStrictEqual(tapped({ growthSpan: "year" }), [de.growthAllTime, "all"]);
  assert.deepStrictEqual(tapped({ growthSpan: "all" }), [de.growthHalfYear, "half"]);
});

test("a reader who keeps words without learning them gets the same chart in two parts: still among the terms, hidden", () => {
  let memory = memoryOf();
  for (let at = 0; at < 12; at++) {
    memory = withHiding(memory, { language: "es", word: `oculta${at}`, meanings: lines("Wort"), on: true, now: START + at * DAY });
  }
  let { page, shown } = draw({}, {}, memory);
  const parts = [...page.querySelectorAll(".growth-part")];
  assert.strictEqual(page.querySelector(".growth[data-kind]").dataset.kind, "collection");
  /* The two words learned and not hidden; the thirteen hidden. */
  assert.deepStrictEqual(parts.map((part) => [part.dataset.tone, part.textContent]), [["kept", "2"], ["hidden", "13"]]);
  /* The hidden part with the hide button's eye before its number. */
  assert.deepStrictEqual(parts.map((part) => !!part.querySelector(".growth-icon")), [false, true]);
  /* It opens without the schedule: nothing to work out from answers. */
  page.querySelector("[data-kind] > .growth-bar").click();
  assert.strictEqual(shown.at(-1).growth, true);
  ({ page } = draw({ growth: true }, {}, memory));
  assert.deepStrictEqual([...page.querySelectorAll(".growth-area")].map((path) => path.dataset.tone), ["kept", "hidden"]);
  /* Its two colours named behind the question mark, after the bars'. */
  assert.deepStrictEqual([...page.querySelectorAll(".colour-key")].map((list) => list.children.length), [5, 2]);
  assert.deepStrictEqual([...page.querySelectorAll(".colour-key")[1].children].map((line) => line.textContent), [de.growthKept, de.wordHiddenInTerms]);
});

test("learning's days stand under the languages' rows, headed", () => {
  /* author 2026-12-03. */
  const memory = structuredClone(memoryOf());
  const DAY = 86400000;
  const learned = Object.values(memory.words).find((entry) => entry.word === "la fianza");
  learned.cards = { ...learned.cards, recognize: { ...learned.cards?.recognize, log: [0, 1, 5].map((ago) => [Date.now() - ago * DAY, 3]) } };
  const { page } = draw({}, { part: "learning", leaveFromList: false }, memory);
  const days = page.querySelector(".learn-days");
  assert.ok(days, "the days drawn");
  const title = days.previousElementSibling;
  assert.strictEqual(title.textContent, de.learnDaysTitle);
  assert.ok(title.previousElementSibling.classList.contains("learn-today"), "after the languages");
});

test("every way back is named after where it leads", () => {
  /* author 2026-12-03: in learning's area its pages lead back to
     learning, a word asked from a story back to the story. */
  const back = (page) => page.querySelector(".way-back").textContent;
  assert.strictEqual(back(draw({ word: "zanjar", fromPractice: true }).page), de.practiceBack);
  assert.strictEqual(back(draw({ word: "zanjar", fromReview: true }).page), de.reviewBack);
  assert.strictEqual(back(draw({ word: "zanjar" }).page), de.learn);
  assert.strictEqual(back(draw({ word: "zanjar" }, { part: "learning" }).page), de.sheetBack);
  /* Opened from another word's example: back to that word, step by step,
     the first leading where its own way back leads (author 2026-12-17). */
  const picked = draw({ word: "zanjar", fromReview: true, before: ["acuerdo", "la fianza"] });
  assert.strictEqual(back(picked.page), de.sheetBack);
  picked.page.querySelector(".way-back").click();
  assert.deepStrictEqual([picked.shown[0].word, picked.shown[0].before, picked.shown[0].fromReview], ["la fianza", ["acuerdo"], true]);
  /* Even asked from a reading on a phone. */
  const outside = draw({ word: "zanjar", fromOutside: true, before: ["la fianza"] }, { leave: () => assert.fail("left") });
  outside.page.querySelector(".way-back").click();
  assert.strictEqual(outside.shown[0].word, "la fianza");
});

test("the list's filter holds the ways a word is learned, named as its page names them", () => {
  const ways = (memory) => withWord(withWord(memory, { language: "es", word: "zanjar", direction: "recognize" }), { language: "es", word: "la fianza", direction: "produce" });
  const words = (filter) => wordsIn(draw({ filter }, {}, ways(memoryOf())).page);
  assert.deepStrictEqual(words("recognize"), ["zanjar"]);
  assert.deepStrictEqual(words("produce"), ["la fianza"]);
  assert.deepStrictEqual(words("both"), [], "a word not learned is in no way");
  assert.deepStrictEqual(wordsIn(draw({ filter: "both" }).page), ["zanjar", "la fianza"], "the language's rule where the word says nothing");
  const options = [...draw().page.querySelectorAll(".learn-filter option")].map((node) => node.textContent);
  /* Right under the words learned (author 2026-12-18). */
  assert.deepStrictEqual(options.slice(1, 5), [de.vocabularyLearning, de.directionBoth, de.directionOnly("Spanisch", "Deutsch"), de.directionOnly("Deutsch", "Spanisch")]);
});

test("the answers' question mark puts each answer behind the dot of its colour, for cards and sentences alike", () => {
  const de = labels("de");
  for (const sentences of [false, true]) {
    const mark = answersHelp(de, sentences);
    assert.deepStrictEqual([...mark.querySelectorAll(".help-meanings strong")].map((name) => [name.firstChild.dataset.tone, name.textContent]),
      [["wrong", de.reviewWrong], ["hard", de.reviewHard], ["right", de.reviewRight]]);
  }
});

/* Where a word came from (author 2026-12-18): its page says made or
   imported, and the list's filter offers both only where some came by an
   import. */
test("a word's page says when it was made or imported, and the list filters by it where words were imported", () => {
  const plain = draw({ word: "la fianza" }).page;
  assert.ok(plain.querySelector(".learn-since").textContent.startsWith("Erstellt am"));
  const options = (page) => [...page.querySelectorAll(".learn-filter option")].map((node) => node.textContent);
  assert.ok(!options(draw().page).includes(de.vocabularyImported), "no imported words, no filter for them");
  const memory = memoryOf();
  const id = "es:zanjar";
  const imported = { ...memory, words: { ...memory.words, [id]: { ...memory.words[id], imported: true } } };
  assert.ok(draw({ word: "zanjar" }, {}, imported).page.querySelector(".learn-since").textContent.startsWith("Importiert am"));
  assert.deepStrictEqual(options(draw({}, {}, imported).page).slice(-2), [de.vocabularyCreated, de.vocabularyImported]);
  assert.deepStrictEqual(wordsIn(draw({ filter: "imported" }, {}, imported).page), ["zanjar"]);
  assert.deepStrictEqual(wordsIn(draw({ filter: "created" }, {}, imported).page), ["la fianza", "acuerdo"]);
  assert.deepStrictEqual(wordsIn(draw({ filter: "imported" }).page), ["zanjar", "la fianza", "acuerdo"], "where none were imported the filter holds all");
});

/* A word pack (author 2026-12-18): its words under a heading of their own
   in the filter, its name on a word's page opening the pack, and the pack
   taken off as a whole with the way back in one note. */
test("a word pack is filtered by under its own heading, named on its words' page and taken off as a whole", () => {
  const memory = memoryOf();
  const packed = (id, pack, added) => ({ ...memory.words[id], imported: true, pack, added });
  const withPacks = { ...memory, words: { ...memory.words, "es:zanjar": packed("es:zanjar", "Küche", START + 5 * DAY), "es:la fianza": packed("es:la fianza", "Recht", START + 6 * DAY) } };
  const options = (page) => [...page.querySelectorAll(".learn-filter option")].map((node) => [node.textContent, node.disabled]);
  assert.deepStrictEqual(options(draw({}, {}, withPacks).page).slice(-3), [[de.vocabularyPacks, true], ["Recht", false], ["Küche", false]], "the last brought in first");
  assert.ok(!options(draw().page).some(([name]) => name === de.vocabularyPacks), "no packs, no heading");

  const { page, shown } = draw({ filter: "pack:Küche" }, { removePack: (language, pack) => shown.push({ removed: [language, pack] }) }, withPacks);
  assert.deepStrictEqual(wordsIn(page), ["zanjar"]);
  assert.strictEqual(page.querySelector(".learn-filter.on .learn-filter-name").textContent, "Küche");
  page.querySelector(".learn-pack-remove").click();
  assert.deepStrictEqual(shown.at(-1).removed, ["es", "Küche"]);
  assert.ok(!draw({}, {}, withPacks).page.querySelector(".learn-pack-remove"), "only a pack shown alone can go");
  assert.deepStrictEqual(wordsIn(draw({ filter: "pack:Weg" }, {}, withPacks).page).length, 3, "a pack no longer there filters nothing out");

  const word = draw({ word: "zanjar" }, {}, withPacks);
  const since = word.page.querySelector(".learn-since");
  assert.match(since.textContent, /^Importiert am .* aus „Küche“$/);
  assert.strictEqual(since.querySelector(".learn-pack-link").textContent, "„Küche“", "the marks go with the name");
  since.querySelector(".learn-pack-link").click();
  assert.strictEqual(word.shown.at(-1).filter, "pack:Küche");
  assert.strictEqual(word.shown.at(-1).word, "");

  const back = [];
  const gone = { language: "es", pack: "Küche", entries: [withPacks.words["es:zanjar"]] };
  const note = draw({ removed: gone }, { restore: (removed) => back.push(removed) }, memory).page.querySelector(".learn-removed");
  assert.ok(note.textContent.startsWith(de.packRemoved(1, "Küche", "Spanisch")));
  assert.match(note.textContent, /\(Spanisch\)/, "the language the import was taken off in");
  note.querySelector("button").click();
  assert.strictEqual(back[0], gone);
});
