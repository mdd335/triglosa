/* The vocabulary's file out and in (src/exchange.js): what is written, what
   reading one in would do, and that the instructions for a chatbot
   describe a file this app reads. */

import test from "node:test";
import assert from "node:assert";
import { exportName, exportInstructions, exportedVocabulary, importInstructions, importPlan, packInstructions } from "../../src/exchange.js";
import { createSchedule, GRADES } from "../../src/schedule.js";
import { emptyMemory, merge, packName, packsIn, withCard, withHiding, withoutWord, wordId } from "../../src/memory.js";

const schedule = await createSchedule();
const replay = schedule.replayed;
const DAY = 86400000;
const START = Date.UTC(2026, 0, 5, 9);

/* A memory with a Spanish card answered twice and a French one. */
function kept() {
  let memory = withCard(emptyMemory(), { language: "es", word: "el ingenio", card: { meanings: [{ text: "der Einfallsreichtum" }] }, now: START });
  const id = wordId("es", "el ingenio");
  const card = replay(`${id}:recognize`, [[START, GRADES.right], [START + 2 * DAY, GRADES.right]]);
  memory = { ...memory, words: { ...memory.words, [id]: { ...memory.words[id], cards: { recognize: card } } } };
  memory = withCard(memory, { language: "fr", word: "le chat", card: { meanings: [{ text: "die Katze" }] }, now: START });
  return withoutWord(withCard(memory, { language: "es", word: "la mesa", now: START }), "es", "la mesa", START + DAY);
}

test("an export holds every word kept, or one language's, never one taken off", () => {
  const whole = exportedVocabulary(kept(), { now: START });
  assert.strictEqual(whole.app, "Triglosa");
  assert.deepStrictEqual(Object.values(whole.words).map((entry) => entry.word).sort(), ["el ingenio", "le chat"]);
  const spanish = exportedVocabulary(kept(), { language: "es" });
  assert.deepStrictEqual(Object.values(spanish.words).map((entry) => entry.word), ["el ingenio"]);
  assert.strictEqual(exportName("", new Date(2026, 10, 26)), "Triglosa-Vocabulary-2026-11-26.json");
  assert.strictEqual(exportName("es", new Date(2026, 10, 26)), "Triglosa-Vocabulary-es-2026-11-26.json");
});

test("an export read into an empty vocabulary brings every word as it was, and read again brings nothing", () => {
  const file = JSON.stringify(exportedVocabulary(kept()));
  const plan = importPlan(emptyMemory(), file, { replay });
  assert.deepStrictEqual(plan.added.map((entry) => entry.word).sort(), ["el ingenio", "le chat"]);
  const id = wordId("es", "el ingenio");
  assert.deepStrictEqual(plan.memory.words[id].cards, kept().words[id].cards, "the card worked out anew is the card that was kept");
  const again = importPlan(plan.memory, file, { replay });
  assert.strictEqual(again.added.length + again.joined.length, 0);
  assert.strictEqual(again.same, 2);
  assert.strictEqual(again.memory, plan.memory, "nothing to write");
});

/* An import is the reader's own wish (author 2026-12-18): a word taken off
   comes back from any file that holds it, with the answers it had. */
test("a word taken off here comes back from a file that holds it, however old, with its answers", () => {
  let memory = withCard(emptyMemory(), { language: "es", word: "la mesa", card: { meanings: [{ text: "der Tisch" }] }, now: START });
  const id = wordId("es", "la mesa");
  memory.words[id] = { ...memory.words[id], cards: { recognize: replay(`${id}:recognize`, [[START, GRADES.right]]) } };
  memory = withoutWord(memory, "es", "la mesa", START + DAY);
  const file = JSON.stringify({ words: { a: { language: "es", word: "la mesa", state: "learning", meanings: [{ text: "der Tisch" }], added: START - DAY } } });
  const plan = importPlan(memory, file, { replay, now: START + 2 * DAY });
  assert.deepStrictEqual(plan.added.map((one) => one.word), ["la mesa"]);
  const back = plan.memory.words[id];
  assert.ok(!back.removed && !back.removedAt);
  assert.deepStrictEqual(back.cards.recognize.log, [[START, GRADES.right]]);
});

test("a file entry with no state is learned; one that says kept stays kept", () => {
  const file = JSON.stringify({ words: {
    a: { language: "es", word: "el perro", meanings: [{ text: "der Hund" }] },
    b: { language: "es", word: "el gato", state: "kept", meanings: [{ text: "die Katze" }] },
  } });
  const plan = importPlan(emptyMemory(), file, { replay });
  assert.strictEqual(plan.memory.words[wordId("es", "el perro")].state, "learning");
  assert.strictEqual(plan.memory.words[wordId("es", "el gato")].state, "known");
});

test("a word kept and not learned is written as kept, and the instructions say so", () => {
  const memory = emptyMemory();
  memory.words[wordId("es", "el gato")] = { language: "es", word: "el gato", state: "known", meanings: [{ text: "die Katze" }] };
  memory.words[wordId("es", "el perro")] = { language: "es", word: "el perro", state: "learning", meanings: [{ text: "der Hund" }] };
  const file = exportedVocabulary(memory);
  assert.strictEqual(file.words[wordId("es", "el gato")].state, "kept");
  assert.strictEqual(file.words[wordId("es", "el perro")].state, "learning");
  const back = importPlan(emptyMemory(), JSON.stringify(file), { replay });
  assert.strictEqual(back.memory.words[wordId("es", "el gato")].state, "known");
  assert.ok(!/"known"/.test(exportInstructions({ language: "de" })), "no state called known");
});

test("a file with answers alone gets its cards worked out from them, as a new word added now", () => {
  const log = [[START, 3], [START + DAY, 1], [START + 2 * DAY, 2]];
  const file = JSON.stringify({ words: { x: { language: "es", word: "el perro", state: "learning", meanings: [{ text: "der Hund" }], cards: { produce: { log, stability: 999 } } } } });
  const now = START + 10 * DAY;
  const plan = importPlan(emptyMemory(), file, { replay, now });
  const entry = plan.memory.words[wordId("es", "el perro")];
  assert.deepStrictEqual(entry.cards.produce, replay(`${wordId("es", "el perro")}:produce`, log), "the file's own stability is not taken");
  assert.strictEqual(entry.note, "", "a card");
  assert.strictEqual(entry.added, now);
  assert.deepStrictEqual(entry.meanings, [{ text: "der Hund", note: "" }]);
});

test("a word already kept keeps its card as written and gains the file's answers, losing none", () => {
  const memory = kept();
  const id = wordId("es", "el ingenio");
  const later = START + 5 * DAY;
  const file = JSON.stringify({ words: { x: { language: "es", word: "el ingenio", state: "learning", meanings: [{ text: "der Witz" }],
    cards: { recognize: { log: [[later, 1]] }, produce: { log: [[later, 3]] } } } } });
  const plan = importPlan(memory, file, { replay });
  assert.deepStrictEqual(plan.joined.map((entry) => entry.word), ["el ingenio"]);
  const entry = plan.memory.words[id];
  assert.deepStrictEqual(entry.meanings, memory.words[id].meanings, "the reader's own meanings stand");
  assert.deepStrictEqual(entry.cards.recognize.log.map((one) => one[0]), [START, START + 2 * DAY, later]);
  assert.deepStrictEqual(entry.cards.produce.log, [[later, 3]]);
});

test("what is no vocabulary, no language this app knows or no answer is left out", () => {
  assert.strictEqual(importPlan(emptyMemory(), "not json", { replay }), null);
  assert.strictEqual(importPlan(emptyMemory(), JSON.stringify({ hello: 1 }), { replay }), null);
  const file = "\uFEFF" + JSON.stringify({ words: {
    a: { language: "xx", word: "blub" },
    b: { language: "es", word: "" },
    c: { language: "es", word: "el gato", state: "learning", cards: { recognize: { log: [[START, 4], ["soon", 3], [START, 2]] }, sideways: { log: [[START, 3]] } } },
  } });
  const plan = importPlan(emptyMemory(), file, { replay });
  assert.strictEqual(plan.skipped, 2);
  const entry = plan.memory.words[wordId("es", "el gato")];
  assert.deepStrictEqual(Object.keys(entry.cards), ["recognize"]);
  assert.deepStrictEqual(entry.cards.recognize.log, [[START, 2]]);
});

test("the instructions describe a file this app reads: their example comes in whole, both ways", () => {
  for (const instructions of [importInstructions({ language: "de", where: "Einstellungen → Vokabular → Zum Vokabular hinzufügen" }), exportInstructions({ language: "de" })]) {
    assert.match(instructions, /Talk to me in German/);
    const start = instructions.indexOf("{\n  \"app\"");
    const example = instructions.slice(start, instructions.indexOf("\n\nFields:"));
    const plan = importPlan(emptyMemory(), example, { replay });
    assert.ok(plan, "the example is a file");
    assert.strictEqual(plan.added.length, 1);
    const entry = plan.added[0];
    assert.deepStrictEqual(Object.keys(entry.cards).sort(), ["produce", "recognize"]);
    for (const name of ["meanings", "context", "examples", "direction"]) assert.ok(entry[name], name);
    for (const name of Object.keys(JSON.parse(example).words["<any unique key>"])) assert.match(instructions, new RegExp(`- "${name}"`), `${name} is described`);
  }
  assert.match(importInstructions({ where: "Settings → Vocabulary → Add to vocabulary" }), /open Settings → Vocabulary → Add to vocabulary/);
});

test("a word written twice in a file is one word with every answer of both, none counted as left out", () => {
  const file = JSON.stringify({ words: {
    a: { language: "fr", word: "le chat", state: "learning", cards: { recognize: { log: [[START, 3]] } } },
    b: { language: "fr", word: "Le chat", state: "learning", cards: { recognize: { log: [[START + 1000, 1], [START + DAY, 3]] }, produce: { log: [[START, 2]] } } },
  } });
  const plan = importPlan(emptyMemory(), file, { replay });
  assert.strictEqual(plan.skipped, 0);
  assert.strictEqual(plan.added.length, 1);
  /* And said: a reader counting the file's entries against the preview
     finds every one of them. */
  assert.strictEqual(plan.twice, 1);
  assert.strictEqual(importPlan(emptyMemory(), JSON.stringify({ words: { a: JSON.parse(file).words.a } }), { replay }).twice, 0);
  const entry = plan.added[0];
  assert.strictEqual(entry.cards.recognize.log.length, 3);
  assert.strictEqual(entry.cards.produce.log.length, 1);
});

test("an answer dated in the future, as microseconds or beyond any date would be, is no answer", () => {
  const file = (time) => JSON.stringify({ words: { a: { language: "fr", word: "le chat", state: "learning", cards: { recognize: { log: [[START, 3], [time, 3]] } } } } });
  for (const time of [START * 1000, 1e17]) {
    const plan = importPlan(emptyMemory(), file(time), { replay, now: START + DAY });
    assert.deepStrictEqual(plan.added[0].cards.recognize.log, [[START, 3]]);
  }
});

/* A reader moving from another app (a persona, 2026-12-17): words that bring
   their answers are told apart from those never learned, and how many of
   them the reviews hold ready today — the day's maximum aside. */
test("a plan tells the words with answers from those never learned, and how many are ready today", () => {
  const now = START + 60 * DAY;
  const file = JSON.stringify({ words: {
    a: { language: "de", word: "die Hilfe", cards: { recognize: { log: [[START, GRADES.right], [START + 3 * DAY, GRADES.right]] } } },
    b: { language: "de", word: "das Paar", cards: { recognize: { log: [[now - 3600000, GRADES.right]] } } },
    c: { language: "de", word: "ein" },
    d: { language: "es", word: "la mesa", cards: { produce: { log: [[START, GRADES.wrong]] } } },
  } });
  const plan = importPlan(emptyMemory(), file, { replay, now });
  assert.deepStrictEqual(plan.learned.map((entry) => entry.word).sort(), ["das Paar", "die Hilfe", "la mesa"]);
  assert.deepStrictEqual(plan.fresh.map((entry) => entry.word), ["ein"]);
  assert.strictEqual(plan.ready, 2, "the two answered long ago, in both languages; not the one answered an hour ago");
  assert.strictEqual(plan.learned.length + plan.fresh.length, plan.added.length);
});

/* Where a word came from (author 2026-12-18): one new here came by the
   import and is dated to it, a millisecond apart in the file's order; the
   file's moment only orders. A word kept here stays made here, its day
   its own. */
test("a word new by an import is marked imported and dated to the import, in the file's order", () => {
  const now = START + 400 * DAY;
  const file = JSON.stringify({ words: {
    b: { language: "es", word: "la silla", added: Date.UTC(2020, 1, 2) },
    a: { language: "es", word: "la puerta", added: Date.UTC(2020, 1, 1) },
    c: { language: "es", word: "el ingenio", added: Date.UTC(2020, 1, 3) },
  } });
  const plan = importPlan(kept(), file, { replay, now });
  const silla = plan.memory.words[wordId("es", "la silla")];
  const puerta = plan.memory.words[wordId("es", "la puerta")];
  assert.deepStrictEqual([puerta.added, silla.added], [now, now + 1], "the import's day, in the order the file gives");
  assert.ok(puerta.imported && silla.imported);
  const ingenio = plan.memory.words[wordId("es", "el ingenio")];
  assert.ok(!ingenio.imported, "made here, it stays made here");
  assert.strictEqual(ingenio.added, START, "and keeps its own day");
  const again = importPlan(plan.memory, file, { replay, now: now + DAY });
  assert.strictEqual(again.added.length + again.joined.length, 0, "read again, nothing changes");
});

test("the words new by an import go into the word pack the file names, or the one the reader wrote, or none", () => {
  const now = START + 400 * DAY;
  const file = JSON.stringify({ pack: "  Küche \n und Kochen ", words: {
    a: { language: "es", word: "la sartén", meanings: [{ text: "die Pfanne" }] },
    b: { language: "es", word: "el ingenio", meanings: [{ text: "der Witz" }], pack: "Eigenes" },
  } });
  const plan = importPlan(kept(), file, { replay, now });
  assert.strictEqual(plan.pack, "Küche und Kochen", "the file's name, as one line");
  assert.strictEqual(plan.memory.words[wordId("es", "la sartén")].pack, "Küche und Kochen");
  assert.ok(!plan.memory.words[wordId("es", "el ingenio")].pack, "a word kept already is the reader's own, in no pack, whatever the word says");
  assert.deepStrictEqual(packsIn(plan.memory, "es"), ["Küche und Kochen"]);
  assert.strictEqual(importPlan(kept(), file, { replay, now, pack: "Kochen" }).memory.words[wordId("es", "la sartén")].pack, "Kochen");
  assert.ok(!importPlan(kept(), file, { replay, now, pack: " " }).memory.words[wordId("es", "la sartén")].pack, "an empty name is none");
  /* Read again into another pack, a word keeps the one it came in. */
  const again = importPlan(plan.memory, file, { replay, now: now + DAY, pack: "Anders" });
  assert.strictEqual(again.memory.words[wordId("es", "la sartén")].pack, "Küche und Kochen");
});

test("a word pack goes with its words through a sync, never onto a word made here, and is named only by the file that brings it", () => {
  const plan = importPlan(emptyMemory(), JSON.stringify({ pack: "Küche", words: { a: { language: "es", word: "la sartén" } } }), { replay, now: START });
  const id = wordId("es", "la sartén");
  assert.ok(!Object.values(exportedVocabulary(plan.memory).words)[0].pack, "an export names no pack: it may hold many");
  const made = withCard(emptyMemory(), { language: "es", word: "la sartén", now: START + DAY });
  assert.ok(!merge(plan.memory, made, { replay }).words[id].pack, "made on another device, it counts as made");
  const edited = { ...plan.memory, words: { [id]: { ...plan.memory.words[id], edited: START + DAY, pack: undefined } } };
  assert.strictEqual(merge(edited, plan.memory, { replay }).words[id].pack, "Küche", "a copy that does not name it keeps the other's");
});

test("the word pack's prompt is short, filled with what the app knows, and its shape is a file this app reads", () => {
  const prompt = packInstructions({ language: "de", learning: [{ code: "es", level: "A2" }, { code: "fr", level: "B2" }] });
  assert.match(prompt, /Talk to me in German\./);
  assert.match(prompt, /Language I learn: Spanish\nMy level: A2\n/);
  assert.match(prompt, /Each in German, written as the word is/);
  assert.ok(prompt.split("\n").length < 50, "a few lines to change and the rules, not a manual");
  const shape = JSON.parse(prompt.slice(prompt.indexOf("{\n"), prompt.lastIndexOf("}") + 1));
  /* The language is changed in one place (a persona changed the code too,
     2026-12-18): the shape names none. */
  assert.match(shape.words[0].language, /^<.*ISO 639-1.*>$/);
  assert.doesNotMatch(prompt, /"(es|fr)"/);
  assert.match(prompt, /only a file ending in \.json/, "the file alone, as Triglosa reads it");
  assert.match(prompt, /a person \(a job, a role\) in German as "word" is written above/);
  assert.match(prompt, /first show me the words as a table, one row per word/);
  /* The shape filled in as a chatbot would: the pack named once, for every word. */
  const filled = { ...shape, pack: "Küche", words: [
    { language: "es", word: "la sartén", meanings: [{ text: "die Pfanne" }], examples: [{ text: "La sartén está caliente.", translation: "Die Pfanne ist heiß." }] },
    { language: "es", word: "hervir", termNote: "", meanings: [{ text: "kochen", note: "Wasser" }, { text: "sieden (von Flüssigkeiten)" }], note: "", pack: "Eigenes" },
  ] };
  const plan = importPlan(emptyMemory(), JSON.stringify(filled), { replay, now: START });
  assert.strictEqual(plan.pack, "Küche");
  assert.strictEqual(plan.memory.words[wordId("es", "la sartén")].pack, "Küche");
  assert.strictEqual(plan.memory.words[wordId("es", "hervir")].pack, "Küche", "the file names the pack, once for all");
  assert.deepStrictEqual(plan.memory.words[wordId("es", "hervir")].meanings, [{ text: "kochen", note: "Wasser" }, { text: "sieden (von Flüssigkeiten)", note: "" }], "a note in brackets stays where the file put it");
  const own = importPlan(emptyMemory(), JSON.stringify({ ...filled, exported: START }), { replay, now: START });
  assert.strictEqual(own.memory.words[wordId("es", "hervir")].meanings[1].text, "sieden (von Flüssigkeiten)", "an export of Triglosa's keeps what the reader typed");
  assert.deepStrictEqual(plan.memory.words[wordId("es", "la sartén")].examples, [{ text: "La sartén está caliente.", translation: "Die Pfanne ist heiß." }]);
  assert.match(packInstructions({ language: "en" }), /Language I learn: French\nMy level: B1/);
});

/* A file never writes over a word the reader keeps (review 2026-12-18): an
   Anki file's "added" — a card's first review — later than the reader's
   own last change made the file's wording win, the reader's meaning and
   note lost and a word being learned turned to kept. */
test("a file entry dated after the reader's own word changes neither its wording nor its state, only adds answers", () => {
  const memory = withCard(emptyMemory(), { language: "fr", word: "le chat", card: { meanings: [{ text: "die Katze", note: "" }], note: "meine Notiz" }, now: START });
  const id = wordId("fr", "le chat");
  const later = START + 100 * DAY;
  const file = JSON.stringify({ words: { a: { language: "fr", word: "le chat", state: "kept", meanings: [{ text: "der Kater" }], note: "", added: later, changed: later,
    cards: { recognize: { log: [[later, 3]] } } } } });
  const plan = importPlan(memory, file, { replay, now: later + DAY });
  const entry = plan.memory.words[id];
  assert.deepStrictEqual(entry.meanings, [{ text: "die Katze", note: "" }]);
  assert.strictEqual(entry.note, "meine Notiz");
  assert.strictEqual(entry.state, "learning");
  assert.deepStrictEqual(entry.cards.recognize.log, [[later, 3]]);
  assert.deepStrictEqual(plan.joined.map((one) => one.word), ["le chat"]);
});

/* A word written twice with a meaning each (a persona's Anki deck, "overkomen":
   "wirken" and "passieren") keeps both meanings, and one being learned is
   learned. */
test("a word written twice in a file keeps the meanings and examples of both, and is learned where either is", () => {
  const file = JSON.stringify({ words: [
    { language: "nl", word: "overkomen", state: "kept", meanings: [{ text: "wirken" }], examples: [{ text: "Hij komt aardig over.", translation: "Er wirkt nett." }] },
    { language: "nl", word: "overkomen", state: "learning", meanings: [{ text: "passieren" }, { text: "wirken" }], examples: [{ text: "Dat kan iedereen overkomen.", translation: "Das kann jedem passieren." }] },
  ] });
  const plan = importPlan(emptyMemory(), file, { replay });
  const entry = plan.memory.words[wordId("nl", "overkomen")];
  assert.deepStrictEqual(entry.meanings.map((one) => one.text), ["wirken", "passieren"]);
  assert.deepStrictEqual(entry.examples.map((one) => one.translation), ["Er wirkt nett.", "Das kann jedem passieren."]);
  assert.strictEqual(entry.state, "learning");
  assert.strictEqual(plan.twice, 1);
});

/* Kept words are told apart from those to learn (a persona, 2026-12-18:
   1,412 kept words counted as "never learned"). */
test("a plan tells the words kept, not asked, apart from the new words to learn", () => {
  const file = JSON.stringify({ words: [
    { language: "nl", word: "de fiets", state: "kept" },
    { language: "nl", word: "het huis" },
    { language: "nl", word: "de bank", cards: { recognize: { log: [[START, 3]] } } },
  ] });
  const plan = importPlan(emptyMemory(), file, { replay, now: START + DAY });
  assert.deepStrictEqual(plan.kept.map((one) => one.word), ["de fiets"]);
  assert.deepStrictEqual(plan.fresh.map((one) => one.word), ["het huis"]);
  assert.strictEqual(plan.learned.length + plan.fresh.length + plan.kept.length, plan.added.length);
});

/* Ready today as the reviews count it: a language learned one way only is
   not ready the other way (review 2026-12-18). */
test("the plan's ready count follows the language's way", () => {
  const now = START + 60 * DAY;
  const file = JSON.stringify({ words: [{ language: "de", word: "die Hilfe", cards: { produce: { log: [[START, GRADES.right]] } } }] });
  assert.strictEqual(importPlan(emptyMemory(), file, { replay, now }).ready, 1);
  assert.strictEqual(importPlan(emptyMemory(), file, { replay, now, rulesOf: () => ({ direction: "recognize" }) }).ready, 0);
});

test("a word pack's name is cut where a list can show it, never inside a character", () => {
  assert.strictEqual(packName(`${"a".repeat(79)}🇮🇹 Verona`), `${"a".repeat(79)}🇮🇹`);
  assert.strictEqual(packName("  Küche \n und  Keller "), "Küche und Keller");
});

/* What becomes of the words a reader has already (author 2026-12-18): their
   own wording with the file's answers, the file's wording with both
   answers, or left out. */
test("a word already kept keeps the reader's wording, takes the file's, or is left out, as the reader chose", () => {
  const memory = withCard(emptyMemory(), { language: "fr", word: "le four", card: { meanings: [{ text: "der Ofen", note: "" }], note: "meine" }, now: START });
  const id = wordId("fr", "le four");
  const file = JSON.stringify({ words: [{ language: "fr", word: "le four", meanings: [{ text: "der Backofen" }], examples: [{ text: "Le four est chaud.", translation: "Der Ofen ist heiß." }],
    cards: { recognize: { log: [[START + DAY, 3]] } } }] });
  const now = START + 2 * DAY;
  const mine = importPlan(memory, file, { replay, now });
  assert.deepStrictEqual(mine.memory.words[id].meanings, [{ text: "der Ofen", note: "" }]);
  assert.strictEqual(mine.memory.words[id].note, "meine");
  assert.deepStrictEqual(mine.existing.map((one) => one.word), ["le four"]);
  assert.strictEqual(mine.existingAnswered, 1, "the file brings answers for it");
  const theirs = importPlan(memory, file, { replay, now, existing: "file" });
  const taken = theirs.memory.words[id];
  assert.deepStrictEqual(taken.meanings, [{ text: "der Backofen", note: "" }]);
  assert.strictEqual(taken.examples.length, 1);
  assert.strictEqual(taken.note, "meine", "what the file does not say stays");
  assert.deepStrictEqual(taken.cards.recognize.log, [[START + DAY, 3]], "answers joined either way");
  assert.ok(!taken.imported, "still made here");
  const left = importPlan(memory, file, { replay, now, existing: "skip" });
  assert.strictEqual(left.memory, memory, "nothing to write");
  assert.deepStrictEqual(left.existing.map((one) => one.word), ["le four"]);
});

/* A word hidden from a reading under its bare form ("four") is the word a
   pack brings as "le four" (author 2026-12-18): one entry, written as the
   pack writes it, with its meanings, still hidden and not asked. */
test("a pack's word joins the word hidden under its bare form, kept hidden and not asked", () => {
  const memory = withHiding(emptyMemory(), { language: "fr", word: "four", on: true, reader: "de", now: START });
  const file = JSON.stringify({ pack: "Küche", words: [{ language: "fr", word: "le four", meanings: [{ text: "der Ofen" }] }] });
  const plan = importPlan(memory, file, { replay, now: START + DAY });
  const alive = Object.values(plan.memory.words).filter((one) => !one.removed);
  assert.deepStrictEqual(alive.map((one) => one.word), ["le four"]);
  const entry = alive[0];
  assert.strictEqual(entry.state, "known");
  assert.ok(entry.hidden);
  assert.deepStrictEqual(entry.meanings, [{ text: "der Ofen", note: "" }]);
  assert.ok(!entry.imported && !entry.pack, "the reader's own word, in no import");
  assert.deepStrictEqual(plan.added.length, 0);
  assert.deepStrictEqual(plan.existing.map((one) => one.word), ["le four"]);
  assert.strictEqual(importPlan(memory, file, { replay, existing: "skip" }).memory, memory);
});

/* A meaning is taken as the file writes it (author 2026-12-18): a chatbot
   that put a note in brackets leaves it for the reader to change. */
test("a meaning with brackets is taken whole", () => {
  const file = JSON.stringify({ words: [{ language: "de", word: "das Auto", meanings: [{ text: "the car (automobile)" }, { text: "the Auto(mobil)" }] }] });
  const plan = importPlan(emptyMemory(), file, { replay });
  assert.deepStrictEqual(plan.added[0].meanings.map((one) => one.text), ["the car (automobile)", "the Auto(mobil)"]);
});

test("a plan names the word packs already held in the file's languages", () => {
  const first = importPlan(emptyMemory(), JSON.stringify({ pack: "Küche", words: [{ language: "fr", word: "le four" }] }), { replay });
  const second = importPlan(first.memory, JSON.stringify({ pack: "Küche", words: [{ language: "fr", word: "la casserole" }] }), { replay });
  assert.deepStrictEqual(second.held, ["Küche"]);
  assert.deepStrictEqual(importPlan(first.memory, JSON.stringify({ words: [{ language: "it", word: "il forno" }] }), { replay }).held, []);
});
