import test from "node:test";
import assert from "node:assert";
import { createSchedule, GRADES } from "../../src/schedule.js";
import { KNOWN, LEARNING, cardAlreadyKept, nounAsMet, writtenAsNoun, stamped, withAnswerTakenBack, withWordRenamed, emptyMemory, entriesIn, entryFor, entryWith, formsIn, hasCard, headwordsOf, isHidden, knownEntry, knownIn, knows, merge, normalizeMemory,
         restored, storedParts, keptCard, withCard, withFirstMeaning, withHiding, withLearning, withWord, withoutWord, wordId } from "../../src/memory.js";
import { createMemoryStore } from "../../src/platform/memory.js";
import { lineFromModel, meaningsText } from "../../src/card.js";

/* Meanings as a card keeps them, written here as "meaning (note)" lines;
   and back as that text. */
const lines = (field) => field.split(/;?\n/).map(lineFromModel);
const said = (entry) => meaningsText(entry.meanings);

test("a word is filed under the word as written, its article with it", () => {
  assert.strictEqual(wordId("es", "La  Fianza"), "es:la fianza");
  assert.strictEqual(wordId("de", "Der Mietvertrag"), "de:der Mietvertrag");
  assert.strictEqual(wordId("fr", "l’échéance"), "fr:l'échéance");
  /* The article is part of the word as written (author 2026-12-06). */
  assert.notStrictEqual(wordId("es", "el gato"), wordId("es", "gato"));
  /* An accent is another word; a capital is not. */
  assert.notStrictEqual(wordId("es", "papá"), wordId("es", "papa"));
  /* A language without a pack has no articles to take off. */
  assert.strictEqual(wordId("nl", "Het Huis"), "nl:het huis");
});

test("a person in both forms is filed under each, a verb without its particle", () => {
  assert.deepStrictEqual(headwordsOf("de", "der Lehrer / die Lehrerin"), ["Lehrer", "Lehrerin"]);
  assert.deepStrictEqual(headwordsOf("es", "el/la colega"), ["colega"]);
  assert.deepStrictEqual(headwordsOf("en", "to take off"), ["take off"]);
  assert.deepStrictEqual(headwordsOf("fr", "l’œil"), ["œil"]);
  const memory = withCard(emptyMemory(), { language: "de", word: "der Lehrer / die Lehrerin", card: { meanings: lines("teacher") }, now: 1 });
  for (const form of ["Lehrer", "die Lehrerin"]) assert.strictEqual(entryWith(memory, "de", form)?.word, "der Lehrer / die Lehrerin", form);
  const learned = formsIn(memory, "de", LEARNING);
  assert.ok(knownEntry(null, "de", "Lehrerinnen", learned, ["Lehrerin"]));
});

test("a word written with its article is a noun, one written in two forms without it none", () => {
  assert.strictEqual(writtenAsNoun("es", "el medio"), true);
  assert.strictEqual(writtenAsNoun("es", "el/la colega"), true);
  assert.strictEqual(writtenAsNoun("de", "der Lehrer / die Lehrerin"), true);
  assert.strictEqual(writtenAsNoun("es", "medio / media"), false);
  assert.strictEqual(writtenAsNoun("es", "sucio, sucia"), false);
  assert.strictEqual(writtenAsNoun("es", "medio/a"), false);
  assert.strictEqual(writtenAsNoun("it", "bravo/-a"), false);
  assert.strictEqual(writtenAsNoun("pt", "direito/a"), false, "an ending that is also an article");
  /* A capital may be a noun's, where nouns have one. */
  assert.strictEqual(writtenAsNoun("de", "Lehrer, Lehrerin"), null);
  assert.strictEqual(writtenAsNoun("de", "Lehrer/in"), null);
  assert.strictEqual(writtenAsNoun("de", "der/die Lehrer/in"), true);
  /* One form alone, or an ending written apart, tells nothing. */
  assert.strictEqual(writtenAsNoun("es", "medio"), null);
  assert.strictEqual(writtenAsNoun("es", "profesor, -a"), null);
  /* Nor two forms where a headword names no article. */
  assert.strictEqual(writtenAsNoun("en", "go, went"), null);
  assert.strictEqual(writtenAsNoun("", "medio / media"), null);
});

test("an ending after a slash leaves the first form written out (author 2026-12-06)", () => {
  assert.deepStrictEqual(headwordsOf("es", "medio/a"), ["medio"]);
  assert.deepStrictEqual(headwordsOf("de", "der/die Lehrer/in"), ["Lehrer"]);
  /* Two words with a slash are two forms, or no ending at all. */
  assert.deepStrictEqual(headwordsOf("es", "y/o"), ["y/o"]);
  assert.deepStrictEqual(headwordsOf("de", "km/h"), ["km/h"]);
  const memory = withCard(emptyMemory(), { language: "es", word: "medio/a", card: { meanings: lines("halb") }, now: 1 });
  assert.strictEqual(entryWith(memory, "es", "medio")?.word, "medio/a");
  assert.strictEqual(entryWith(memory, "es", "media", ["medio"])?.word, "medio/a");
  assert.strictEqual(entryWith(memory, "es", "El Medio", [], { noun: true }), null);
});

test("a noun's card is not joined to an adjective's spelled alike (author 2026-12-06)", () => {
  const memory = withCard(emptyMemory(), { language: "es", word: "medio / media", card: { meanings: lines("halb") }, now: 1 });
  assert.strictEqual(cardAlreadyKept(memory, { language: "es", word: "el medio" }), null);
  assert.strictEqual(cardAlreadyKept(memory, { language: "es", word: "media" })?.word, "medio / media");
  assert.strictEqual(cardAlreadyKept(memory, { language: "es", word: "medio" })?.word, "medio / media");
});

test("a word as met is a noun by its article or its class, else unknown", () => {
  assert.strictEqual(nounAsMet("es", ["El Medio"]), true);
  assert.strictEqual(nounAsMet("es", ["medio", undefined], "noun"), true);
  assert.strictEqual(nounAsMet("es", ["Medio"], "proper noun"), true);
  assert.strictEqual(nounAsMet("es", ["medio"], "adjective"), false);
  assert.strictEqual(nounAsMet("es", ["medio"]), null);
});

test("an adjective's forms are not the noun spelled alike (author 2026-12-06)", () => {
  const memory = withCard(emptyMemory(), { language: "es", word: "medio / media", card: { meanings: lines("halb") }, now: 1 });
  assert.strictEqual(entryWith(memory, "es", "El Medio", [], { noun: true }), null);
  assert.strictEqual(entryWith(memory, "es", "media", [], { noun: false })?.word, "medio / media");
  assert.strictEqual(entryWith(memory, "es", "medio")?.word, "medio / media", "what is not known about the word decides nothing");
  /* Both kept: each found by its own. */
  const both = withCard(memory, { language: "es", word: "el medio", card: { meanings: lines("das Mittel") }, now: 2 });
  assert.strictEqual(entryWith(both, "es", "medio", [], { noun: true })?.word, "el medio");
  assert.strictEqual(entryWith(both, "es", "medio", [], { noun: false })?.word, "medio / media");
  /* A noun on the list is no adjective in the text. */
  const noun = withCard(emptyMemory(), { language: "es", word: "el medio", card: { meanings: lines("das Mittel") }, now: 1 });
  assert.strictEqual(entryWith(noun, "es", "medio", [], { noun: false }), null);
  assert.strictEqual(entryWith(noun, "es", "medio", [], { noun: true })?.word, "el medio");
});

test("where nouns have capitals, case tells two words apart; a capital opening a sentence does not", () => {
  let memory = withCard(emptyMemory(), { language: "de", word: "essen", card: { meanings: lines("to eat") }, now: 1 });
  assert.strictEqual(entryWith(memory, "de", "das Essen"), null, "the noun is another word");
  assert.strictEqual(entryWith(memory, "de", "essen")?.word, "essen");
  memory = withCard(memory, { language: "de", word: "das Essen", card: { meanings: lines("food") }, now: 2 });
  assert.strictEqual(entryWith(memory, "de", "Essen")?.word, "das Essen");
  assert.strictEqual(entryWith(memory, "de", "essen")?.word, "essen");
  const forms = formsIn(memory, "de", LEARNING);
  assert.deepStrictEqual(knownIn(forms, "Wir essen spät.", "", "de"), ["essen"]);
  assert.deepStrictEqual(knownIn(forms, "Essen wir jetzt?", "", "de").sort(), ["Essen", "essen"], "a sentence's first word may be either");
  assert.deepStrictEqual(knownIn(forms, "Das Essen ist kalt.", "", "de"), ["Essen"], "within a sentence, as written");
  /* Elsewhere case says nothing. */
  const spanish = withCard(emptyMemory(), { language: "es", word: "casa", card: { meanings: lines("Haus") }, now: 1 });
  assert.strictEqual(entryWith(spanish, "es", "Casa")?.word, "casa");
});

test("a form never met is found by its base form, but never by an accent dropped", () => {
  let memory = withCard(emptyMemory(), { language: "es", word: "sucio", card: { meanings: lines("schmutzig") }, now: 1 });
  memory = withWord(memory, { language: "es", word: "cómo", now: 2 });
  const forms = formsIn(memory, "es", LEARNING);
  assert.strictEqual(knownEntry(null, "es", "sucia", forms), null, "nothing known of how Spanish inflects");
  assert.strictEqual(knownEntry(null, "es", "sucia", forms, ["sucio"])?.word, "sucio");
  assert.strictEqual(entryWith(memory, "es", "sucias", ["sucio"])?.word, "sucio");
  /* "como" is another word than "cómo", whatever a base form says. */
  assert.strictEqual(entryWith(memory, "es", "como", ["cómo"]), null);
  assert.strictEqual(entryWith(memory, "es", "Cómo")?.word, "cómo");
  /* In a text, by the text in base forms. */
  assert.deepStrictEqual(knownIn(forms, "La camisa está sucia.", "el camisa estar sucio ."), ["sucio"]);
  assert.deepStrictEqual(knownIn(forms, "La camisa está sucia."), []);
});

test("a known word is known in every form it was met in, and in no other", () => {
  let memory = withWord(emptyMemory(), { language: "es", word: "la fianza", seen: "fianzas", now: 1 });
  assert.ok(knows(memory, "es", "fianza"));
  assert.ok(knows(memory, "es", "La fianza"));
  assert.ok(knows(memory, "es", "Fianzas"));
  assert.ok(!knows(memory, "es", "fiador"));
  assert.ok(!knows(memory, "fr", "fianza"));
  memory = withWord(memory, { language: "es", word: "la fianza", seen: "fiancitas", now: 2 });
  assert.deepStrictEqual(entryWith(memory, "es", "fianza").forms, ["fianzas", "fiancitas"]);
  assert.strictEqual(entryWith(memory, "es", "fianza").word, "la fianza");
  assert.strictEqual(entryWith(memory, "es", "fianza").added, 1);
  assert.strictEqual(entryWith(memory, "es", "fianza").changed, 2);
});

test("a word being learned is not known, and meeting it again does not make it so", () => {
  let memory = withWord(emptyMemory(), { language: "es", word: "impugnar", state: LEARNING, meanings: lines("anfechten"), now: 1 });
  assert.ok(!knows(memory, "es", "impugnar"));
  memory = withWord(memory, { language: "es", word: "impugnar", seen: "impugnó", now: 2 });
  assert.strictEqual(entryWith(memory, "es", "impugnar").state, LEARNING);
  assert.strictEqual(said(entryWith(memory, "es", "impugnar")), "anfechten");
  assert.ok(formsIn(memory, "es", LEARNING).has("impugnó"));
  memory = withWord(memory, { language: "es", word: "impugnar", state: KNOWN, now: 3 });
  assert.ok(knows(memory, "es", "impugnó"));
});

test("a word taken off the list is gone for the reader and kept for another copy of the list", () => {
  let memory = withWord(emptyMemory(), { language: "es", word: "fianza", now: 1 });
  memory = withoutWord(memory, "es", "fianza", 2);
  assert.ok(!knows(memory, "es", "fianza"));
  assert.strictEqual(entryWith(memory, "es", "fianza"), null);
  assert.deepStrictEqual(entriesIn(memory, "es"), []);
  assert.strictEqual(memory.words["es:fianza"].removed, true);
  /* Put back, it starts over. */
  memory = withWord(memory, { language: "es", word: "fianza", now: 3 });
  assert.ok(knows(memory, "es", "fianza"));
  assert.strictEqual(entryWith(memory, "es", "fianza").added, 3);
});

test("nothing is changed in place", () => {
  const before = withWord(emptyMemory(), { language: "es", word: "fianza", now: 1 });
  const copy = JSON.parse(JSON.stringify(before));
  withWord(before, { language: "es", word: "fianza", seen: "fianzas", now: 2 });
  withoutWord(before, "es", "fianza", 3);
  assert.deepStrictEqual(before, copy);
});

test("the newest stands first", () => {
  let memory = withWord(emptyMemory(), { language: "es", word: "fianza", now: 1 });
  memory = withWord(memory, { language: "es", word: "aval", now: 2 });
  memory = withWord(memory, { language: "fr", word: "bail", now: 3 });
  assert.deepStrictEqual(entriesIn(memory, "es").map((entry) => entry.word), ["aval", "fianza"]);
});

test("a file that cannot be read whole keeps what can be read", () => {
  assert.deepStrictEqual(normalizeMemory(null), emptyMemory());
  assert.deepStrictEqual(normalizeMemory("nonsense"), emptyMemory());
  const memory = normalizeMemory({ version: 9, words: {
    a: { language: "es", word: " Fianza ", forms: ["Fianzas", 3, ""], state: "odd", added: "5" },
    b: { language: "es" },
    c: null,
    d: { language: "es", word: "aval", state: LEARNING, removed: 1, added: 2, changed: 4, cards: { recognize: {} } },
  } });
  assert.deepStrictEqual(Object.keys(memory.words), ["es:fianza", "es:aval"]);
  assert.deepStrictEqual(memory.words["es:fianza"], { language: "es", word: "Fianza", forms: ["fianzas", "3"], state: KNOWN, added: 5, changed: 5 });
  /* What a later version wrote into an entry is carried along. */
  assert.deepStrictEqual(memory.words["es:aval"].cards, { recognize: {} });
  assert.strictEqual(memory.words["es:aval"].removed, true);
  /* What was written is read back the same. */
  assert.deepStrictEqual(normalizeMemory(JSON.parse(JSON.stringify(memory))), memory);
});

test("two copies of the list become one: the later change wins, entry by entry", () => {
  const base = withWord(emptyMemory(), { language: "es", word: "fianza", now: 1 });
  const mac = withWord(withWord(base, { language: "es", word: "fianza", seen: "fianzas", now: 5 }), { language: "es", word: "aval", now: 6 });
  const phone = withWord(withoutWord(base, "es", "fianza", 9), { language: "fr", word: "bail", state: LEARNING, now: 7 });
  const both = merge(mac, phone);
  assert.deepStrictEqual(merge(phone, mac), both);
  assert.deepStrictEqual(Object.keys(both.words).sort(), ["es:aval", "es:fianza", "fr:bail"]);
  /* Removed on the phone after the Mac's change: removed, the form kept. */
  assert.strictEqual(both.words["es:fianza"].removed, true);
  assert.deepStrictEqual(both.words["es:fianza"].forms, ["fianzas"]);
  assert.strictEqual(both.words["es:fianza"].added, 1);
  assert.strictEqual(both.words["fr:bail"].state, LEARNING);
  assert.deepStrictEqual(merge(both, both), both);
});

/* Two devices, each with the word and its card, answered apart. */
async function twoDevices() {
  const schedule = await createSchedule({ fuzz: false });
  const base = withCard(emptyMemory(), { language: "es", word: "la fianza", card: { meanings: lines("die Kaution"), note: "" }, now: 1 });
  const answer = (memory, grade, now) => {
    const entry = memory.words["es:la fianza"];
    const card = entry.cards?.recognize || schedule.fresh("es:fianza:recognize", now);
    return withWord(memory, { language: "es", word: entry.word, cards: { ...entry.cards, recognize: schedule.answered(card, grade, now) }, now });
  };
  return { schedule, base, answer, replay: schedule.replayed };
}

test("the same word answered on two devices keeps every answer, its card worked out from all", async () => {
  const { schedule, base, answer, replay } = await twoDevices();
  const DAY = 86400000;
  const mac = answer(base, GRADES.right, 10);
  const phone = answer(answer(mac, GRADES.wrong, 3 * DAY), GRADES.right, 3 * DAY + 600000);
  const later = answer(mac, GRADES.hard, 4 * DAY);
  const both = merge(phone, later, { replay });
  assert.deepStrictEqual(merge(later, phone, { replay }), both);
  const card = both.words["es:la fianza"].cards.recognize;
  assert.deepStrictEqual(card.log.map(([time]) => time), [10, 3 * DAY, 3 * DAY + 600000, 4 * DAY]);
  assert.deepStrictEqual(card, schedule.replayed("es:fianza:recognize", card.log));
  /* Nothing new on either side: the card as it is, not worked out anew. */
  assert.strictEqual(merge(phone, mac, { replay }).words["es:la fianza"].cards.recognize, phone.words["es:la fianza"].cards.recognize);
  assert.deepStrictEqual(merge(both, both, { replay }), both);
});

test("a card corrected on one device and answered on the other keeps both", async () => {
  const { base, answer, replay } = await twoDevices();
  const mac = withWord(base, { language: "es", word: "la fianza", meanings: lines("die Kaution\ndie Bürgschaft"), now: 20 });
  /* Answered later, on a phone that never saw the correction. */
  const phone = answer(base, GRADES.right, 30);
  const both = merge(mac, phone, { replay });
  assert.strictEqual(said(both.words["es:la fianza"]), "die Kaution;\ndie Bürgschaft");
  assert.strictEqual(both.words["es:la fianza"].cards.recognize.log.length, 1);
  assert.strictEqual(both.words["es:la fianza"].changed, 30);
  assert.deepStrictEqual(merge(phone, mac, { replay }), both);
});

test("an answer taken back stays taken back, though another device had it already", async () => {
  const { base, answer, replay } = await twoDevices();
  const first = answer(base, GRADES.right, 10);
  const phone = answer(first, GRADES.wrong, 20);
  /* The Mac had both answers, then took the second back. */
  const mac = withAnswerTakenBack(phone, { language: "es", word: "la fianza", way: "recognize", card: first.words["es:la fianza"].cards.recognize, now: 25 });
  const both = merge(phone, mac, { replay });
  assert.deepStrictEqual(both.words["es:la fianza"].cards.recognize, first.words["es:la fianza"].cards.recognize);
  /* The first answer taken back too: no card for that way at all. */
  const none = withAnswerTakenBack(first, { language: "es", word: "la fianza", way: "recognize", now: 15 });
  assert.deepStrictEqual(merge(first, none, { replay }).words["es:la fianza"].cards, {});
});

test("a word taken off stays off for an answer elsewhere, and comes back for a later correction", async () => {
  const { base, answer, replay } = await twoDevices();
  const mac = withoutWord(base, "es", "la fianza", 20);
  const answered = merge(mac, answer(base, GRADES.right, 30), { replay });
  assert.strictEqual(answered.words["es:la fianza"].removed, true);
  assert.strictEqual(answered.words["es:la fianza"].cards.recognize.log.length, 1);
  const corrected = merge(mac, withWord(base, { language: "es", word: "la fianza", meanings: lines("die Bürgschaft"), now: 30 }), { replay });
  assert.strictEqual(corrected.words["es:la fianza"].removed, undefined);
  assert.strictEqual(said(corrected.words["es:la fianza"]), "die Bürgschaft");
});

test("a change is stamped after what it changed, whatever the device's clock says", () => {
  const before = withWord(emptyMemory(), { language: "es", word: "fianza", meanings: lines("Kaution"), now: 1000 });
  /* A clock an hour behind. */
  const after = stamped(before, withWord(before, { language: "es", word: "fianza", meanings: lines("Bürgschaft"), now: 1000 - 3600000 }));
  assert.ok(after.words["es:fianza"].changed > 1000);
  assert.ok(after.words["es:fianza"].edited > 1000);
  assert.strictEqual(said(merge(before, after).words["es:fianza"]), "Bürgschaft");
  /* A clock that is right changes nothing. */
  const right = withWord(before, { language: "es", word: "fianza", meanings: lines("Bürgschaft"), now: 2000 });
  assert.strictEqual(stamped(before, right), right);
});

test("a word with its card is being learned, under the word the card names", () => {
  let memory = withWord(emptyMemory(), { language: "es", word: "fianzas", meanings: lines("Kautionen"), now: 1 });
  assert.ok(!hasCard(entryWith(memory, "es", "fianzas")));
  /* The card was improved: the word is now the dictionary's, and the form
     in the text and the word it stood under are forms of it. */
  memory = withCard(memory, { language: "es", word: "la fianza", seen: ["Fianzas"], from: "es:fianzas",
                              card: { meanings: lines("die Kaution"), note: "Mietrecht.\n\nPagó la fianza. (Er zahlte die Kaution.)" }, now: 5 });
  const entry = entryWith(memory, "es", "fianza");
  assert.strictEqual(entry.state, LEARNING);
  assert.strictEqual(entry.word, "la fianza");
  assert.strictEqual(said(entry), "die Kaution");
  assert.strictEqual(entry.added, 1);
  assert.deepStrictEqual(entry.forms, ["fianzas"]);
  assert.ok(hasCard(entry));
  assert.strictEqual(entryFor(memory, "es", "fianzas"), null);
  assert.strictEqual(entryWith(memory, "es", "Fianzas"), entry);
  assert.strictEqual(entryWith(memory, "es", "fiador"), null);
  /* Saved again under the same word, it is the same entry. */
  memory = withCard(memory, { language: "es", word: "la fianza", from: "es:la fianza", card: { meanings: lines("die Kaution; die Bürgschaft"), note: "" }, now: 6 });
  assert.strictEqual(entriesIn(memory, "es").length, 1);
  assert.strictEqual(said(entryWith(memory, "es", "fianza")), "die Kaution; die Bürgschaft");
  /* In its parts, as the form takes it. */
  memory = withCard(memory, { language: "es", word: "la fianza", now: 7, card: {
    meanings: lines("die Kaution;\ndie Bürgschaft"), note: "Mietrecht.", context: { sentence: "Pagó la fianza.", translation: "Er zahlte die Kaution." },
    examples: [{ text: "Sin fianza.", translation: "Ohne Kaution." }] } });
  const parts = storedParts(entryWith(memory, "es", "fianza"));
  assert.deepStrictEqual([parts.term, parts.meanings, parts.note, parts.context, parts.examples], [
    "la fianza", [{ text: "die Kaution", note: "" }, { text: "die Bürgschaft", note: "" }], "Mietrecht.",
    { sentence: "Pagó la fianza.", translation: "Er zahlte die Kaution." },
    [{ text: "Sin fianza.", translation: "Ohne Kaution." }],
  ]);
});

test("hiding a word from the terms is apart from its card", () => {
  /* Without a card the word is on the list only for being hidden. */
  let memory = withHiding(emptyMemory(), { language: "es", word: "acuerdo", seen: "acuerdos", meanings: lines("Abkommen"), on: true, now: 1 });
  assert.strictEqual(entryWith(memory, "es", "acuerdo").state, KNOWN);
  assert.ok(isHidden(entryWith(memory, "es", "acuerdo")));
  assert.ok(knows(memory, "es", "acuerdos"));
  memory = withHiding(memory, { language: "es", word: "acuerdo", seen: "acuerdos", on: false, now: 2 });
  assert.strictEqual(entryWith(memory, "es", "acuerdo"), null);
  /* A word being learned is a term wherever it is met — until it is hidden
     as well; it keeps its card and goes on being learned either way. */
  memory = withCard(memory, { language: "es", word: "la fianza", seen: ["fianzas"], card: { meanings: lines("die Kaution"), note: "" }, now: 3 });
  assert.ok(!isHidden(entryWith(memory, "es", "fianza")));
  assert.ok(!knows(memory, "es", "fianzas"));
  assert.strictEqual(formsIn(memory, "es").size, 0);
  memory = withHiding(memory, { language: "es", word: "fianza", seen: "fianzas", on: true, now: 4 });
  const both = entryWith(memory, "es", "fianza");
  assert.strictEqual(both.state, LEARNING);
  assert.ok(hasCard(both) && isHidden(both));
  assert.ok(knows(memory, "es", "fianzas"));
  assert.deepStrictEqual([...formsIn(memory, "es").keys()], ["fianza", "fianzas"]);
  memory = withHiding(memory, { language: "es", word: "fianza", on: false, now: 5 });
  assert.strictEqual(entryWith(memory, "es", "fianza").state, LEARNING);
  assert.ok(!knows(memory, "es", "fianza"));
  /* A word that was only hidden and gets its card is then learned, and stays hidden. */
  memory = withHiding(memory, { language: "es", word: "plazo", on: true, now: 6 });
  memory = withCard(memory, { language: "es", word: "el plazo", from: "es:plazo", card: { meanings: lines("die Frist"), note: "" }, now: 7 });
  assert.strictEqual(entryWith(memory, "es", "plazo").state, LEARNING);
  assert.ok(knows(memory, "es", "plazo"));
});

test("a word taken off can be put back as it was", () => {
  let memory = withCard(emptyMemory(), { language: "es", word: "el aval", card: { meanings: lines("die Bürgschaft"), note: "" }, now: 1 });
  const entry = entryWith(memory, "es", "aval");
  memory = withoutWord(memory, "es", "el aval", 2);
  assert.strictEqual(entryWith(memory, "es", "aval"), null);
  memory = restored(memory, entry, 3);
  assert.deepStrictEqual(entryWith(memory, "es", "aval"), { ...entry, changed: 3, edited: 3 });
});

/* The file, with a pretend shell under it. */
function pretendStore(contents = "") {
  const file = { contents, writes: 0, told: 0 };
  const store = createMemoryStore({
    read: async () => file.contents,
    write: async (next) => {
      await new Promise((done) => setTimeout(done, 2));
      file.contents = next;
      file.writes++;
    },
    announce: async () => void file.told++,
    listen: async () => () => {},
  });
  return { file, store };
}

test("changes made at once are written one after the other, none lost", async () => {
  const { file, store } = pretendStore();
  const words = ["fianza", "aval", "bail", "plazo"];
  await Promise.all(words.map((word, i) => store.change((memory) => withWord(memory, { language: "es", word, now: i + 1 }))));
  assert.strictEqual(file.writes, 4);
  assert.strictEqual(file.told, 4);
  assert.deepStrictEqual(entriesIn(await store.load(), "es").map((entry) => entry.word).sort(), [...words].sort());
});

test("a change that changes nothing writes nothing, and a failed one does not stop the next", async () => {
  const { file, store } = pretendStore();
  await store.change((memory) => memory);
  assert.strictEqual(file.writes, 0);
  await assert.rejects(store.change(() => { throw new Error("no"); }));
  await store.change((memory) => withWord(memory, { language: "es", word: "fianza", now: 1 }));
  assert.ok(knows(await store.load(), "es", "fianza"));
});

test("whoever listens hears what the memory became", async () => {
  const { store } = pretendStore();
  const heard = [];
  const stop = await store.onChanged((memory) => heard.push(Object.keys(memory.words)));
  await store.change((memory) => withWord(memory, { language: "es", word: "fianza", now: 1 }));
  stop();
  await store.change((memory) => withWord(memory, { language: "es", word: "aval", now: 2 }));
  assert.deepStrictEqual(heard, [["es:fianza"]]);
});

test("a file that cannot be read is an empty list, not a broken window", async () => {
  const { store } = pretendStore("{ half a fi");
  assert.deepStrictEqual(await store.load(), emptyMemory());
});

test("a word no longer learned keeps its card and answers, is out of the terms and not asked; learned again it goes on", async () => {
  const { withLearning, KNOWN, LEARNING } = await import("../../src/memory.js");
  const { queueOf } = await import("../../src/review.js");
  let memory = withCard(emptyMemory(), { language: "es", word: "la fianza", now: 1, card: { meanings: lines("die Kaution"), note: "" } });
  const cards = { recognize: { status: "review", due: 2, last: 1, lapses: 0, log: [[1, 3]] } };
  memory = withWord(memory, { language: "es", word: "la fianza", cards });
  const entry = () => memory.words[wordId("es", "la fianza")];
  /* Not learned, still a term as it was — and hidden or shown apart from it. */
  memory = withLearning(memory, { language: "es", word: "la fianza", on: false, shown: true });
  assert.strictEqual(entry().state, KNOWN);
  assert.deepStrictEqual([said(entry()), entry().cards], ["die Kaution", cards]);
  assert.ok(!isHidden(entry()));
  assert.strictEqual(queueOf(memory, "es", { now: 10 * 86400000 }).due.length, 0);
  memory = withHiding(memory, { language: "es", word: "la fianza", on: true });
  assert.ok(isHidden(entry()));
  assert.strictEqual(entry().state, KNOWN, "hiding does not make it learned");
  memory = withHiding(memory, { language: "es", word: "la fianza", on: false });
  assert.ok(!isHidden(entry()) && !entry().removed, "shown again, a word with a card stays on the list");
  /* Learned again, it goes on where it stood. */
  memory = withLearning(memory, { language: "es", word: "la fianza", on: true });
  assert.strictEqual(entry().state, LEARNING);
  assert.deepStrictEqual(entry().cards, cards);
  /* Stopped and taken up again untouched: the flag as it was. */
  memory = withLearning(memory, { language: "es", word: "la fianza", on: false, shown: true });
  memory = withLearning(memory, { language: "es", word: "la fianza", on: true });
  assert.strictEqual(entry().hidden, false, "shown by the reader before, shown still");
});

test("a card made again for a word whose card is kept joins it: nothing kept lost, a new meaning or example added, three at most", () => {
  let memory = withCard(emptyMemory(), { language: "es", word: "la llave", now: 1,
    card: { meanings: lines("der Schlüssel (Tür)"), note: "Auch: Schraubenschlüssel.", examples: [{ text: "Perdí la llave.", translation: "Ich habe den Schlüssel verloren." }] } });
  memory = { ...memory, words: { ...memory.words, "es:la llave": { ...memory.words["es:la llave"], cards: { recognize: { log: [1] } } } } };
  const again = keptCard(memory, { language: "es", word: "la llave", now: 2,
    card: { meanings: lines("der Schlüssel;\ndie Taste"), note: "", hook: "Llave wie Klavier", examples: [{ text: "perdí la llave", translation: "" }, { text: "Pulsa la llave.", translation: "Drück die Taste." }] } });
  assert.strictEqual(again.outcome, "added");
  const entry = again.memory.words["es:la llave"];
  assert.strictEqual(said(entry), "der Schlüssel (Tür);\ndie Taste", "the same meaning once, with its note as kept");
  assert.strictEqual(entry.note, "Auch: Schraubenschlüssel.");
  assert.strictEqual(entry.hook, "Llave wie Klavier", "a part it had none of is taken");
  assert.deepStrictEqual(entry.examples.map((one) => one.text), ["Perdí la llave.", "Pulsa la llave."]);
  assert.deepStrictEqual(entry.cards, { recognize: { log: [1] } }, "its answers stay");
  /* The same again brings nothing. */
  assert.strictEqual(keptCard(again.memory, { language: "es", word: "la llave", card: { meanings: lines("der Schlüssel"), note: "" } }).outcome, "same");
  /* A new word, and the card being corrected, are kept as they are. */
  assert.strictEqual(keptCard(memory, { language: "es", word: "la puerta", card: { meanings: lines("die Tür"), note: "" } }).outcome, "new");
  const corrected = keptCard(memory, { language: "es", word: "la llave", from: "es:la llave", card: { meanings: lines("der Schlüssel"), note: "" } });
  assert.strictEqual(corrected.outcome, "new");
  assert.strictEqual(said(corrected.memory.words["es:la llave"]), "der Schlüssel");
  /* Never more than three meanings. */
  const many = keptCard(again.memory, { language: "es", word: "la llave", card: { meanings: lines("die Klaue;\nder Hahn;\ndie Lösung"), note: "" } });
  assert.strictEqual(many.memory.words["es:la llave"].meanings.length, 3);
});

test("a card corrected into a kept one keeps, way by way, the further progress of the two, with its answers", () => {
  const card = (stability, reps) => ({ stability, reps, status: "review", state: 2, last: 1, due: 2, log: [[1, 3]] });
  let memory = withCard(emptyMemory(), { language: "es", word: "el depósito", now: 1, card: { meanings: lines("die Einlage"), note: "" } });
  memory = withCard(memory, { language: "es", word: "la fianza", now: 1, card: { meanings: lines("die Kaution"), note: "" } });
  memory.words["es:el depósito"].cards = { recognize: card(40, 6), produce: card(2, 2) };
  memory.words["es:la fianza"].cards = { recognize: card(3, 2), produce: card(30, 5) };
  const joined = keptCard(memory, { language: "es", word: "el depósito", from: "es:la fianza", card: { meanings: lines("die Kaution"), note: "" } });
  const cards = joined.memory.words["es:el depósito"].cards;
  assert.strictEqual(cards.recognize.stability, 40, "the kept card's, further on");
  assert.strictEqual(cards.produce.stability, 30, "the corrected card's, further on");
  assert.ok(joined.memory.words["es:la fianza"].removed);
  /* A card made anew brings no progress: the kept one's stays. */
  const again = keptCard(memory, { language: "es", word: "el depósito", card: { meanings: lines("die Kaution"), note: "" } });
  assert.deepStrictEqual(again.memory.words["es:el depósito"].cards, memory.words["es:el depósito"].cards);
});

test("a card kept apart from the one it was found under is a card of its own, and the form leaves the other", () => {
  let memory = withCard(emptyMemory(), { language: "es", word: "la banca", seen: ["banco"], now: 1, card: { meanings: lines("die Bank (Sitz)"), note: "" } });
  assert.strictEqual(keptCard(memory, { language: "es", word: "banco", card: { meanings: lines("das Geldinstitut"), note: "" } }).outcome, "added", "joined unless kept apart");
  const apart = keptCard(memory, { language: "es", word: "el banco", apart: true, card: { meanings: lines("die Bank (Geld)"), note: "" } });
  assert.strictEqual(apart.outcome, "new");
  assert.strictEqual(said(apart.memory.words["es:el banco"]), "die Bank (Geld)");
  assert.strictEqual(said(apart.memory.words["es:la banca"]), "die Bank (Sitz)", "the other card untouched");
  assert.ok(!apart.memory.words["es:la banca"].forms.includes("banco"), "the form no longer the other card's");
  /* Written otherwise, even by its article alone, it may be kept apart
     (author 2026-12-06); written alike, the two share their entry and
     apart means nothing. */
  memory = withCard(emptyMemory(), { language: "es", word: "el gato", now: 1, card: { meanings: lines("die Katze"), note: "" } });
  assert.strictEqual(keptCard(memory, { language: "es", word: "gato", apart: true, card: { meanings: lines("der Kater"), note: "" } }).outcome, "new");
  assert.strictEqual(keptCard(memory, { language: "es", word: "El gato", apart: true, card: { meanings: lines("der Kater"), note: "" } }).outcome, "added");
});

test("an entry is found by its base form; a card absorbs the word only hidden under another form, and a word corrected into a kept card joins it", () => {
  /* Hidden from a reading under its base form, the form in the text met. */
  let memory = withHiding(emptyMemory(), { language: "es", word: "sucio", seen: "sucia", on: true, now: 1 });
  assert.strictEqual(entryWith(memory, "es", "sucias", ["sucio"])?.word, "sucio");
  /* A card naming it among its forms takes the hidden word in: one entry, still hidden. */
  let other = withHiding(emptyMemory(), { language: "de", word: "Lehrerin", seen: "Lehrerinnen", on: true, now: 1 });
  other = withCard(other, { language: "de", word: "der Lehrer / die Lehrerin", card: { meanings: lines("teacher") }, now: 2 });
  assert.strictEqual(entriesIn(other, "de").length, 1);
  const person = entryWith(other, "de", "Lehrer");
  assert.ok(person.forms.includes("Lehrerinnen"));
  assert.ok(isHidden(person));
  memory = withCard(memory, { language: "es", word: "sucio", base: "sucio", card: { meanings: lines("schmutzig") }, now: 2 });
  assert.strictEqual(entriesIn(memory, "es").length, 1);
  /* A card written "sucio, sucia" is the kept one by the forms it shows;
     one written "sucias" only by its base form, which merges nothing. */
  assert.strictEqual(cardAlreadyKept(memory, { language: "es", word: "sucio, sucia" })?.word, "sucio");
  assert.strictEqual(cardAlreadyKept(memory, { language: "es", word: "sucias", base: "sucio" }), null);
  /* A word corrected into the kept one goes into it; the kept card keeps its answers. */
  memory = { ...memory, words: { ...memory.words, "es:sucio": { ...memory.words["es:sucio"], cards: { recognize: { due: 9 } } } } };
  memory = withCard(memory, { language: "es", word: "mugre", base: "mugre", card: { meanings: lines("Dreck") }, now: 3 });
  const joined = keptCard(memory, { language: "es", word: "sucio", seen: "sucios", card: { meanings: lines("dreckig") }, from: "es:mugre", now: 4 });
  assert.strictEqual(joined.outcome, "added");
  assert.strictEqual(entryFor(joined.memory, "es", "mugre"), null, "the corrected card went into the kept one");
  const into = entryWith(joined.memory, "es", "sucio");
  assert.deepStrictEqual(into.cards, { recognize: { due: 9 } });
  assert.strictEqual(said(into), "schmutzig;\ndreckig");
  assert.ok(into.forms.includes("sucios") && into.forms.includes("mugre"));
});

test("a card finds a word by the forms it lists, and a word only hidden is renamed where its page shows it, never behind the reader's back", () => {
  let memory = withCard(emptyMemory(), { language: "es", word: "sucio, sucia", card: { meanings: lines("schmutzig") }, now: 1 });
  assert.strictEqual(entryWith(memory, "es", "sucia")?.word, "sucio, sucia");
  assert.strictEqual(entryWith(memory, "es", "sucias", ["sucia"])?.word, "sucio, sucia");
  assert.deepStrictEqual(headwordsOf("es", "profesor, -a"), ["profesor"], "an ending alone is no form");
  /* A word that is an ending of its own — a suffix learned as one — is kept,
     with all it brings: brought in from another app, it was dropped. */
  assert.deepStrictEqual(headwordsOf("de", "-jährig"), ["-jährig"]);
  assert.ok(normalizeMemory({ words: { a: { language: "es", word: "-mente", state: "learning" } } }).words["es:-mente"]);
  /* Nothing is stored beside what the card says. */
  memory = withCard(memory, { language: "es", word: "limpio", base: "limpio", card: { meanings: lines("sauber") }, now: 2 });
  assert.strictEqual(entryWith(memory, "es", "limpio").base, undefined);
  assert.strictEqual(normalizeMemory({ words: { a: { language: "es", word: "x", base: "y" } } }).words["es:x"].base, undefined);
  /* Hidden as "Lehrerin", renamed as a dictionary writes it: found by both, and that is its word. */
  memory = withHiding(emptyMemory(), { language: "de", word: "Lehrerin", seen: "Lehrerinnen", on: true, now: 1 });
  memory = withWordRenamed(memory, { language: "de", word: "Lehrerin", to: "der Lehrer / die Lehrerin", now: 2 });
  const renamed = entryWith(memory, "de", "Lehrer");
  assert.strictEqual(renamed?.word, "der Lehrer / die Lehrerin");
  assert.strictEqual(entriesIn(memory, "de").length, 1);
  assert.ok(isHidden(renamed));
  assert.ok(renamed.forms.includes("Lehrerinnen"));
  /* A word with a card is the reader's: never renamed. */
  const carded = withCard(emptyMemory(), { language: "de", word: "Lehrerin", card: { meanings: lines("teacher") }, now: 1 });
  assert.strictEqual(withWordRenamed(carded, { language: "de", word: "Lehrerin", to: "der Lehrer / die Lehrerin" }), carded);
});

test("a card joined to one kept written otherwise keeps the kept word, and the new spelling finds it", async () => {
  const { keptCard: kept, withCard: card, emptyMemory: empty, entryWith: find } = await import("../../src/memory.js");
  const memory = card(empty(), { language: "de", word: "Lehrer", card: { meanings: lines("teacher") }, now: 1 });
  const joined = kept(memory, { language: "de", word: "der Lehrer / die Lehrerin", card: { meanings: lines("teacher") }, now: 2 });
  assert.strictEqual(find(joined.memory, "de", "Lehrer")?.word, "Lehrer");
  assert.strictEqual(Object.values(joined.memory.words).filter((one) => !one.removed).length, 1);
});

test("a card kept but not learned is in the vocabulary, its learning stopped and the word in the terms as before", () => {
  const { memory, outcome } = keptCard(emptyMemory(), { language: "es", word: "andar", card: { meanings: lines("gehen"), note: "" }, learn: false, now: 1 });
  assert.strictEqual(outcome, "new");
  const entry = memory.words[wordId("es", "andar")];
  assert.strictEqual(entry.state, "known");
  assert.strictEqual(entry.hidden, false);
  assert.strictEqual(entry.note, "");
  const learned = keptCard(emptyMemory(), { language: "es", word: "andar", card: { meanings: lines("gehen"), note: "" }, now: 1 }).memory;
  assert.strictEqual(learned.words[wordId("es", "andar")].state, "learning");
});

test("the languages cards are kept in: with a card, not removed, not the reader's own", async () => {
  const { cardLanguagesIn, emptyMemory, withCard, withWord } = await import("../../src/memory.js");
  let memory = withCard(emptyMemory(), { language: "fr", word: "maison", card: { meanings: lines("Haus") } });
  memory = withCard(memory, { language: "de", word: "Haus", card: { meanings: lines("house") } });
  memory = withWord(memory, { language: "it", word: "casa" });
  assert.deepStrictEqual(cardLanguagesIn(memory, "de"), ["fr"]);
});

test("a word hidden anew is a card with its learning off, but never in the reader's own language (author 2026-11-23)", async () => {
  const { everyWordACard, keptAsCard, onlyHidden } = await import("../../src/memory.js");
  let memory = withHiding(emptyMemory(), { language: "es", word: "acuerdo", meanings: lines("Abkommen"), on: true, reader: "de" });
  const entry = entryWith(memory, "es", "acuerdo");
  assert.ok(hasCard(entry) && onlyHidden(entry) && !keptAsCard(entry));
  assert.strictEqual(entry.state, KNOWN);
  assert.ok(isHidden(entry));
  assert.strictEqual(said(entry), "Abkommen");
  const own = withHiding(emptyMemory(), { language: "de", word: "Abkommen", on: true, reader: "de" });
  assert.ok(!hasCard(entryWith(own, "de", "Abkommen")));
  /* Shown again, it leaves the list as before. */
  assert.strictEqual(entryWith(withHiding(memory, { language: "es", word: "acuerdo", on: false }), "es", "acuerdo"), null);
  /* Learned, it stays hidden: hiding said the word is known. */
  memory = withLearning(memory, { language: "es", word: "acuerdo", on: true });
  assert.strictEqual(entryWith(memory, "es", "acuerdo").state, LEARNING);
  assert.ok(isHidden(entryWith(memory, "es", "acuerdo")));
  assert.ok(keptAsCard(entryWith(memory, "es", "acuerdo")));
  /* A word hidden before every word had one gets its card on the way in. */
  const old = withWord(emptyMemory(), { language: "es", word: "casa", state: KNOWN });
  const carded = everyWordACard(old, "de");
  assert.ok(hasCard(entryWith(carded, "es", "casa")) && isHidden(entryWith(carded, "es", "casa")));
  assert.strictEqual(everyWordACard(carded, "de"), carded, "nothing to change, nothing written");
});

test("a card made for a word only hidden takes its place, as for a word without a card", () => {
  let memory = withHiding(emptyMemory(), { language: "es", word: "acuerdo", meanings: lines("Abkommen"), on: true, reader: "de" });
  assert.strictEqual(cardAlreadyKept(memory, { language: "es", word: "acuerdo" }), null);
  memory = withCard(memory, { language: "es", word: "acuerdo", card: { meanings: lines("Vereinbarung"), note: "" } });
  const entry = entryWith(memory, "es", "acuerdo");
  assert.strictEqual(entry.state, LEARNING);
  assert.strictEqual(said(entry), "Vereinbarung");
  assert.ok(isHidden(entry), "hidden it was, hidden it stays");
});

test("a merge redone where another window answered while it ran, the answer kept", async () => {
  const { file, store } = pretendStore();
  await store.change((memory) => withWord(memory, { language: "es", word: "fianza", now: 1 }));
  const theirs = withWord(emptyMemory(), { language: "es", word: "aval", now: 2 });
  let runs = 0;
  await store.change((memory) => {
    runs++;
    /* Another window writes the moment the first laying over is done. */
    if (runs === 1) file.contents = JSON.stringify(withWord(memory, { language: "es", word: "plazo", now: 3 }));
    return merge(memory, theirs);
  }, { merging: true });
  const words = entriesIn(await store.load(), "es").map((entry) => entry.word).sort();
  assert.deepStrictEqual(words, ["aval", "fianza", "plazo"]);
  assert.strictEqual(runs, 2);
});

test("a card's third language in the reader's own takes the meanings' place where those are in another, nothing stored changed", async () => {
  const { ownMeaningsFirst } = await import("../../src/memory.js");
  const entry = { word: "la fianza", note: "", meanings: lines("die Kaution"), meaningLanguage: "de", third: { language: "en", meanings: lines("the deposit") } };
  const shown = ownMeaningsFirst(entry, "en");
  assert.deepStrictEqual(shown.meanings.map((line) => line.text), ["the deposit"]);
  assert.strictEqual(shown.meaningLanguage, "en");
  assert.deepStrictEqual({ language: shown.third.language, said: shown.third.meanings.map((line) => line.text) }, { language: "de", said: ["die Kaution"] });
  assert.strictEqual(entry.meaningLanguage, "de", "the kept card untouched");
  assert.strictEqual(ownMeaningsFirst(entry, "de"), entry, "the card's own language");
  assert.strictEqual(ownMeaningsFirst(entry, "fr"), entry, "a third not the reader's");
  const unstamped = { ...entry, meaningLanguage: undefined };
  assert.strictEqual(ownMeaningsFirst(unstamped, "en"), unstamped, "unstamped: the reader's own already");
  assert.strictEqual(ownMeaningsFirst({ ...entry, third: undefined }, "en").meanings, entry.meanings, "no third: as it is");
  assert.strictEqual(ownMeaningsFirst({ ...entry, meanings: [] }, "en").third, undefined, "no written meanings: no third");
});

test("a card keeps the language its meanings were written in; one made in another after a change of first language joins nothing", async () => {
  const { meaningLanguageOf, meaningLanguagesIn, withMeaningLanguages, everyWordACard } = await import("../../src/memory.js");
  /* Cards from before it was kept take the first language as it stands when they are stamped. */
  let memory = withCard(emptyMemory(), { language: "es", word: "la fianza", card: { meanings: lines("die Kaution") }, now: 1 });
  memory = withWord(memory, { language: "es", word: "acaso", now: 2 });
  assert.strictEqual(meaningLanguageOf(entryWith(memory, "es", "fianza"), "en"), "en", "unstamped: the present first language");
  const stampedDe = withMeaningLanguages(memory, "de");
  assert.strictEqual(entryWith(stampedDe, "es", "fianza").meaningLanguage, "de");
  assert.strictEqual(entryWith(stampedDe, "es", "acaso").meaningLanguage, undefined, "a word without a card says nothing");
  assert.strictEqual(withMeaningLanguages(stampedDe, "en"), stampedDe, "a stamped card keeps its language");
  /* The reader then reads English: a new card is English, the old one stays German. */
  let next = withCard(stampedDe, { language: "es", word: "el cajón", card: { meanings: lines("drawer"), meaningLanguage: "en" }, now: 3 });
  assert.deepStrictEqual(meaningLanguagesIn(next, "en"), { de: 1, en: 1 });
  const again = keptCard(next, { language: "es", word: "la fianza", card: { meanings: lines("the deposit"), note: "about rent", meaningLanguage: "en" }, now: 4 });
  assert.strictEqual(again.outcome, "added");
  const joinedThere = entryWith(again.memory, "es", "fianza");
  assert.strictEqual(said(joinedThere), "die Kaution", "no English meaning beside the German");
  assert.strictEqual(joinedThere.meaningLanguage, "de");
  assert.deepStrictEqual({ language: joinedThere.third.language, said: joinedThere.third.meanings.map((line) => line.text) }, { language: "en", said: ["the deposit"] }, "its meanings as the third language");
  assert.notStrictEqual(joinedThere.note, "about rent", "nothing else of it");
  assert.ok(hasCard(joinedThere), "still a card: its empty note kept");
  /* Again in English: joined into that third; the same meaning not twice. */
  const twice = keptCard(again.memory, { language: "es", word: "la fianza", card: { meanings: lines("the deposit\nthe bail"), meaningLanguage: "en" }, now: 5 });
  assert.deepStrictEqual(entryWith(twice.memory, "es", "fianza").third.meanings.map((line) => line.text), ["the deposit", "the bail"]);
  assert.strictEqual(keptCard(twice.memory, { language: "es", word: "la fianza", card: { meanings: lines("the bail"), meaningLanguage: "en" }, now: 6 }).outcome, "same");
  /* A third in yet another language is kept, and nothing comes. */
  const french = keptCard(stampedDe, { language: "es", word: "la fianza", card: { meanings: lines("la caution"), meaningLanguage: "fr" }, now: 4 });
  const frenchThere = entryWith(french.memory, "es", "fianza");
  const other = keptCard(french.memory, { language: "es", word: "la fianza", card: { meanings: lines("the deposit"), meaningLanguage: "en" }, now: 5 });
  assert.strictEqual(other.outcome, "same");
  assert.deepStrictEqual(entryWith(other.memory, "es", "fianza").third, frenchThere.third);
  /* In the same language it joins as before. */
  const joined = keptCard(next, { language: "es", word: "la fianza", card: { meanings: lines("die Bürgschaft"), meaningLanguage: "de" }, now: 5 });
  assert.strictEqual(joined.outcome, "added");
  assert.strictEqual(entryWith(joined.memory, "es", "fianza").meaningLanguage, "de");
  /* A word only hidden gets its card in the reader's language. */
  const hidden = withHiding(emptyMemory(), { language: "es", word: "acaso", on: true, reader: "de", now: 6 });
  assert.strictEqual(entryWith(hidden, "es", "acaso").meaningLanguage, "de");
  const whole = everyWordACard(withWord(emptyMemory(), { language: "es", word: "acaso", now: 7 }), "de", 8);
  assert.strictEqual(entryWith(whole, "es", "acaso").meaningLanguage, "de");
});

test("a copy from before the cards said their meanings' language does not take it away in a merge", () => {
  const old = withCard(emptyMemory(), { language: "es", word: "la fianza", card: { meanings: lines("die Kaution") }, now: 1 });
  const mine = { ...old, words: { "es:la fianza": { ...old.words["es:la fianza"], meaningLanguage: "de" } } };
  const theirs = { ...old, words: { "es:la fianza": { ...old.words["es:la fianza"], edited: 9, changed: 9 } } };
  assert.strictEqual(merge(mine, theirs).words["es:la fianza"].meaningLanguage, "de");
  assert.strictEqual(merge(theirs, mine).words["es:la fianza"].meaningLanguage, "de");
  /* Read from a file, only a language code stays. */
  const read = normalizeMemory({ words: { a: { ...mine.words["es:la fianza"], meaningLanguage: 3 } } });
  assert.strictEqual(read.words["es:la fianza"].meaningLanguage, undefined);
});

test("a hidden word's one meaning goes into its base form, a kept card's never", () => {
  let memory = withHiding(emptyMemory(), { language: "es", word: "acuerdo", seen: "acuerdos", meanings: lines("Abkommen"), on: true, reader: "de", now: 1 });
  memory = withHiding(memory, { language: "es", word: "profesora", seen: "profesoras", meanings: lines("Lehrerinnen"), on: true, reader: "de", now: 1 });
  memory = withFirstMeaning(memory, { language: "es", word: "profesora", from: "Lehrerinnen", to: "Lehrerin", now: 2 });
  assert.strictEqual(said(entryWith(memory, "es", "profesora")), "Lehrerin");
  /* Only the meaning it was hidden with: one the reader changed meanwhile stays. */
  assert.strictEqual(withFirstMeaning(memory, { language: "es", word: "acuerdo", from: "Abkommens", to: "Abkommen", now: 3 }), memory);
  /* A card the reader made keeps its meanings as they are. */
  const kept = withCard(emptyMemory(), { language: "es", word: "la fianza", card: { meanings: lines("Kautionen"), note: "Mietrecht." }, now: 1 });
  assert.strictEqual(withFirstMeaning(kept, { language: "es", word: "fianza", from: "Kautionen", to: "Kaution", now: 2 }), kept);
});

test("a word filed by the translation sheet, another process, is told to a phone's page once it is shown again", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true });
  let file = "";
  const was = { document: globalThis.document, sheet: globalThis.TRIGLOSA_SHEET, add: globalThis.addEventListener, system: globalThis.TRIGLOSA_SYSTEM };
  Object.assign(globalThis, {
    document: dom.window.document,
    addEventListener: dom.window.addEventListener.bind(dom.window),
    TRIGLOSA_SYSTEM: "ios",
    TRIGLOSA_SHEET: { invoke: async (command, args) => (command === "read_state" ? file : void (file = args.contents)) },
  });
  try {
    const store = createMemoryStore();
    let told = 0;
    await store.onChanged(() => void told++);
    await store.load();
    dom.window.dispatchEvent(new dom.window.Event("sheet-back"));
    await new Promise((done) => setTimeout(done, 5));
    assert.strictEqual(told, 0, "nothing changed, nothing told");
    file = JSON.stringify(withWord(emptyMemory(), { language: "es", word: "andar", now: 1 }));
    dom.window.document.dispatchEvent(new dom.window.Event("visibilitychange"));
    await new Promise((done) => setTimeout(done, 5));
    assert.strictEqual(told, 1);
  } finally {
    Object.assign(globalThis, { document: was.document, addEventListener: was.add, TRIGLOSA_SHEET: was.sheet, TRIGLOSA_SYSTEM: was.system });
  }
});
