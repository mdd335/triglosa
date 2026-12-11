/* The vocabulary's file out and in (src/exchange.js): what is written, what
   reading one in would do, and that the instructions for a chatbot
   describe a file this app reads. */

import test from "node:test";
import assert from "node:assert";
import { exportName, exportInstructions, exportedVocabulary, importInstructions, importPlan } from "../../src/exchange.js";
import { createSchedule, GRADES } from "../../src/schedule.js";
import { emptyMemory, withCard, withoutWord, wordId } from "../../src/memory.js";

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

test("a word taken off here does not come back from an older file", () => {
  const file = JSON.stringify({ words: { a: { language: "es", word: "la mesa", state: "learning", added: START } } });
  const plan = importPlan(kept(), file, { replay });
  assert.strictEqual(plan.added.length, 0);
  assert.ok(plan.memory.words[wordId("es", "la mesa")].removed);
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

test("a word taken off here comes back from a file whose entry is newer than the removal", () => {
  const entry = (changed) => JSON.stringify({ words: { a: { language: "es", word: "la mesa", meanings: [{ text: "der Tisch" }], added: START, changed } } });
  /* kept() took it off at START + DAY. */
  const older = importPlan(kept(), entry(START + DAY - 1), { replay });
  assert.strictEqual(older.added.length, 0);
  assert.ok(older.memory.words[wordId("es", "la mesa")].removed);
  const newer = importPlan(kept(), entry(START + 2 * DAY), { replay });
  assert.deepStrictEqual(newer.added.map((one) => one.word), ["la mesa"]);
  const back = newer.memory.words[wordId("es", "la mesa")];
  assert.ok(!back.removed && !back.removedAt);
  assert.strictEqual(back.state, "learning");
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
