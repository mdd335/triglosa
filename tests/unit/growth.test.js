import test from "node:test";
import assert from "node:assert";
import { createSchedule, GRADES, dayOf, levelOf } from "../../src/schedule.js";
import { emptyMemory, merge, restored, withCard, withHiding, withWord, withLearning, withoutWord, levelOfEntry } from "../../src/memory.js";
import { collectionOf, enoughToDraw, growthKind, growthOf, levelCounts, shownDays, spansOf } from "../../src/growth.js";
import { lineFromModel } from "../../src/card.js";

const DAY = 86400000;
const START = Date.UTC(2026, 5, 1, 12);

async function setup() {
  const schedule = await createSchedule({ fuzz: false });
  const add = (memory, word, now) => withCard(memory, { language: "es", word, card: { meanings: [lineFromModel("x")], note: "" }, now });
  const answer = (memory, word, way, grade, now) => {
    const entry = Object.values(memory.words).find((one) => one.word === word);
    const card = entry.cards?.[way] || schedule.fresh(`${word}:${way}`, now);
    return withWord(memory, { language: "es", word, cards: { ...entry.cards, [way]: schedule.answered(card, grade, now) }, now });
  };
  return { schedule, add, answer };
}

test("each answer's level is the card's level after it", async () => {
  const schedule = await createSchedule({ fuzz: false });
  let card = schedule.fresh("a", START);
  const log = [[START, GRADES.right], [START + 2 * DAY, GRADES.right], [START + 12 * DAY, GRADES.right], [START + 50 * DAY, GRADES.wrong]];
  const levels = [];
  for (const [time, grade] of log) {
    card = schedule.answered(card, grade, time);
    levels.push(levelOf(card));
  }
  assert.deepStrictEqual(schedule.levelsAlong("a", log).map(([, level]) => level), levels);
});

test("the days begin with the first answer, a word added before counting as new from there; today as the bars stand", async () => {
  const { schedule, add, answer } = await setup();
  let memory = add(emptyMemory(), "la fianza", START);
  memory = add(memory, "el desafío", START + 3 * DAY);
  memory = add(memory, "el acuerdo", START - 20 * DAY);
  memory = answer(memory, "la fianza", "recognize", GRADES.right, START + 1 * DAY);
  memory = answer(memory, "la fianza", "produce", GRADES.right, START + 1 * DAY + 60000);
  const now = START + 5 * DAY;
  const grown = growthOf(memory, "es", { levelsAlong: schedule.levelsAlong, now });
  /* The twenty days with words only added are left out. */
  assert.strictEqual(grown.days[0], dayOf(START + DAY));
  assert.strictEqual(grown.days.at(-1), dayOf(now));
  assert.deepStrictEqual(grown.counts[0], [1, 1, 0, 0, 0], "the first answer's day: answered both ways, fresh; the older word new");
  assert.deepStrictEqual(grown.counts[2], [2, 1, 0, 0, 0], "a third word came");
  assert.deepStrictEqual(grown.counts.at(-1), levelCounts(memory, "es"));
  const fianza = Object.values(memory.words).find((one) => one.word === "la fianza");
  assert.strictEqual(levelCounts(memory, "es")[levelOfEntry(fianza)], 1);
});

test("a word answered one way of two stands on the first step at least; a word not learned does not count", async () => {
  const { schedule, add } = await setup();
  let memory = add(emptyMemory(), "la fianza", START);
  let card = schedule.fresh("long", START);
  /* One way held for months; the other never asked: half of four, two. */
  for (const days of [0, 2, 10, 40, 120]) card = schedule.answered(card, GRADES.right, START + days * DAY);
  const entry = Object.values(memory.words)[0];
  memory = withWord(memory, { language: "es", word: entry.word, cards: { recognize: card }, now: START + 120 * DAY });
  memory = add(memory, "el desafío", START);
  memory = withLearning(memory, { language: "es", word: "el desafío", on: false, now: START });
  const grown = growthOf(memory, "es", { levelsAlong: schedule.levelsAlong, now: START + 130 * DAY });
  assert.strictEqual(grown.counts[0].reduce((a, b) => a + b), 1, "the word not learned is left out");
  assert.deepStrictEqual(grown.counts.at(-1), levelCounts(memory, "es"));
  assert.strictEqual(grown.counts.at(-1)[2], 1);
});

test("half a year is shown first, then a year where there is more, then all; nothing to switch below half a year", () => {
  const span = (length) => ({ days: Array.from({ length }, (_, i) => i), counts: Array.from({ length }, () => [0, 0, 0, 0, 0]) });
  assert.deepStrictEqual(spansOf(span(183)), []);
  assert.deepStrictEqual(spansOf(span(300)), ["half", "all"]);
  assert.deepStrictEqual(spansOf(span(400)), ["half", "year", "all"]);
  const long = span(400);
  assert.strictEqual(shownDays(long, "half").days.length, 183);
  assert.strictEqual(shownDays(long, "year").days.length, 365);
  assert.strictEqual(shownDays(long, "all"), long);
  const short = span(2);
  assert.strictEqual(shownDays(short), short);
});

test("drawn from five words asked at least once", () => {
  assert.ok(!enoughToDraw([40, 2, 2, 0, 0]));
  assert.ok(enoughToDraw([0, 2, 1, 1, 1]));
});

test("a collection: every word from the day it came, in the part it stands in now; learning wins from five words asked", async () => {
  const { add, answer } = await setup();
  let memory = emptyMemory();
  for (let at = 0; at < 4; at++) memory = withHiding(memory, { language: "es", word: `oculta${at}`, meanings: [lineFromModel("x")], on: true, now: START + at * DAY });
  assert.strictEqual(growthKind(memory, "es"), null, "four words: too few");
  memory = add(memory, "la fianza", START + 2 * DAY);
  assert.strictEqual(growthKind(memory, "es"), "collection");
  const kept = collectionOf(memory, "es", { now: START + 10 * DAY });
  assert.strictEqual(kept.days[0], dayOf(START));
  assert.deepStrictEqual(kept.counts[0], [0, 1]);
  assert.deepStrictEqual(kept.counts[2], [1, 3]);
  assert.deepStrictEqual(kept.counts.at(-1), [1, 4]);
  /* A word with a card hidden later counts among the terms until that
     day; shown again, it is among them all along. */
  memory = withHiding(memory, { language: "es", word: "la fianza", on: true, now: START + 6 * DAY });
  const fianza = () => Object.values(memory.words).find((one) => one.word === "la fianza");
  assert.strictEqual(fianza().hiddenAt, START + 6 * DAY);
  const later = collectionOf(memory, "es", { now: START + 10 * DAY });
  assert.deepStrictEqual(later.counts[5], [1, 4]);
  assert.deepStrictEqual(later.counts[6], [0, 5]);
  memory = withHiding(memory, { language: "es", word: "la fianza", on: true, now: START + 8 * DAY });
  assert.deepStrictEqual(collectionOf(memory, "es", { now: START + 10 * DAY }).counts[6], [0, 5], "hidden again: the first moment stays");
  memory = withHiding(memory, { language: "es", word: "la fianza", on: false, now: START + 9 * DAY });
  assert.strictEqual(fianza().hiddenAt, undefined);
  assert.deepStrictEqual(collectionOf(memory, "es", { now: START + 10 * DAY }).counts.at(-1), [1, 4]);
  for (let at = 0; at < 5; at++) {
    memory = add(memory, `palabra${at}`, START);
    memory = answer(memory, `palabra${at}`, "recognize", GRADES.right, START + DAY);
  }
  assert.strictEqual(growthKind(memory, "es"), "learning");
});

test("history does not change: a word taken off, or no longer learned, stays in the days it was there", async () => {
  const { schedule, add, answer } = await setup();
  const along = { levelsAlong: schedule.levelsAlong };
  const now = START + 10 * DAY;
  /* A collection: hidden words and one with a card. */
  let memory = emptyMemory();
  for (let at = 0; at < 5; at++) memory = withHiding(memory, { language: "es", word: `oculta${at}`, meanings: [lineFromModel("x")], on: true, now: START + at * DAY });
  const before = collectionOf(memory, "es", { now });
  memory = withoutWord(memory, "es", "oculta1", START + 6 * DAY);
  const after = collectionOf(memory, "es", { now });
  assert.deepStrictEqual(after.counts.slice(0, 6), before.counts.slice(0, 6), "the days before the removal are as they were");
  assert.deepStrictEqual(after.counts[6], [0, 4]);
  assert.deepStrictEqual(after.counts.at(-1), [0, 4]);
  /* Taken back: it was there all along. */
  const gone = memory.words["es:oculta1"];
  assert.strictEqual(gone.removedAt, START + 6 * DAY);
  const back = restored(memory, gone, START + 7 * DAY);
  assert.strictEqual(back.words["es:oculta1"].removedAt, undefined);
  assert.deepStrictEqual(collectionOf(back, "es", { now }).counts, before.counts);
  /* A copy of the list that learned of the removal elsewhere shows the same. */
  const other = merge(withHiding(emptyMemory(), { language: "es", word: "oculta1", meanings: [lineFromModel("x")], on: true, now: START + DAY }), memory);
  assert.strictEqual(other.words["es:oculta1"].removedAt, START + 6 * DAY);

  /* Learning: three words answered; one taken off, one no longer learned. */
  memory = emptyMemory();
  for (const word of ["a", "b", "c"]) {
    memory = add(memory, word, START);
    memory = answer(memory, word, "recognize", GRADES.right, START + DAY);
  }
  const full = growthOf(memory, "es", { ...along, now });
  assert.strictEqual(full.counts[3].reduce((x, y) => x + y), 3);
  memory = withoutWord(memory, "es", "a", START + 6 * DAY);
  memory = withLearning(memory, { language: "es", word: "b", on: false, now: START + 8 * DAY });
  const grown = growthOf(memory, "es", { ...along, now });
  const total = (at) => grown.counts[at].reduce((x, y) => x + y, 0);
  /* The first day is the day after START, where the first answer was. */
  assert.strictEqual(total(4), 3, "the day before the removal");
  assert.strictEqual(total(5), 2, "from the day it was taken off");
  assert.strictEqual(total(6), 2);
  assert.strictEqual(total(7), 1, "from the day learning stopped");
  assert.strictEqual(total(9), 1);
  /* Learned again: there all along. */
  memory = withLearning(memory, { language: "es", word: "b", on: true, now: START + 9 * DAY });
  assert.strictEqual(memory.words["es:b"].stoppedAt, undefined);
  assert.strictEqual(growthOf(memory, "es", { ...along, now }).counts[7].reduce((x, y) => x + y, 0), 2);
});

test("the levels kept for a card follow every answer in its log, a middle one changed by a merge included", async () => {
  const { add } = await setup();
  const memoryWith = (grade) => {
    const memory = add(emptyMemory(), "la fianza", START);
    const id = Object.keys(memory.words)[0];
    const log = [[START, GRADES.right], [START + DAY, grade], [START + 5 * DAY, GRADES.right]];
    return { ...memory, words: { [id]: { ...memory.words[id], cards: { recognize: { id: "kept:recognize", log } } } } };
  };
  let calls = 0;
  const levelsAlong = (id, log) => {
    calls++;
    return log.map(([time, grade]) => [time, grade]);
  };
  const first = growthOf(memoryWith(GRADES.right), "es", { preset: "recognize", levelsAlong, now: START + 6 * DAY });
  growthOf(memoryWith(GRADES.right), "es", { preset: "recognize", levelsAlong, now: START + 6 * DAY });
  assert.strictEqual(calls, 1, "the same log is worked out once");
  growthOf(memoryWith(GRADES.wrong), "es", { preset: "recognize", levelsAlong, now: START + 6 * DAY });
  assert.strictEqual(calls, 2, "another middle answer is worked out anew");
  assert.ok(first);
});
