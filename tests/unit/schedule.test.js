import test from "node:test";
import assert from "node:assert";
import { EXTRA, GRADES, STORY, createSchedule, dayOf, isNew, levelOf } from "../../src/schedule.js";

const { wrong, hard, right } = GRADES;
const DAY = 86400000;
const START = Date.UTC(2026, 0, 1, 10);
const plain = await createSchedule({ fuzz: false });

/* Each answer given the moment the card comes due. */
function walk(schedule, grades, start = START, id = "es:fianza>") {
  let card = schedule.fresh(id, start);
  let now = start;
  const steps = [];
  for (const grade of grades) {
    card = schedule.answered(card, grade, now);
    steps.push([+card.stability.toFixed(4), +card.difficulty.toFixed(4), +((card.due - now) / DAY).toFixed(3)]);
    now = card.due;
  }
  return { card, steps, now };
}

/* The numbers FSRS-6 gives with its published weights at nine in ten and
   one learning step of ten minutes: the model's own the same from this
   library's version 5.4.2 and its 6.0.0, worked out apart (2026-11-16). A
   change in any of them is a change of the algorithm, never a detail. */
test("the reckoning is FSRS-6, to the fourth decimal", () => {
  assert.deepStrictEqual(walk(plain, [right, right, right, wrong, right, hard, right, right]).steps.slice(0, 7), [
    [2.3065, 2.1181, 2],
    [10.9643, 2.1112, 11],
    [46.2802, 2.1043, 46],
    [2.9326, 7.39, 0.007],
    [2.9326, 7.3778, 3],
    [5.8566, 8.2445, 6],
    [12.4459, 8.2315, 12],
  ]);
});

/* Known at its first asking, a new word goes to its first day: it was met
   in a text just before (author 2026-11-17). Not known, or known with
   trouble, it is asked once more within the quarter hour. */
test("a new word is due at once; known, it comes back in days, else within minutes", () => {
  const card = plain.fresh("a", START);
  assert.ok(isNew(card) && card.due <= START);
  assert.strictEqual(plain.recall(card, START), null);
  const once = plain.answered(card, right, START);
  assert.ok(!isNew(once) && once.due > START);
  assert.strictEqual(once.status, "review");
  assert.strictEqual(once.due - START, 2 * DAY);
  const missed = plain.answered(card, wrong, START);
  assert.strictEqual(missed.status, "learning");
  assert.strictEqual(missed.due - START, 10 * 60000);
  const unsure = plain.answered(card, hard, START);
  assert.strictEqual(unsure.due - START, 15 * 60000);
  for (const step of [missed, unsure]) {
    const then = plain.answered(step, right, step.due);
    assert.strictEqual(then.status, "review");
    assert.strictEqual(then.due - step.due, DAY);
  }
});

test("the three answers order the next date: wrong before unsure before right", () => {
  const { card, now } = walk(plain, [right, right, right, right]);
  const next = (grade) => plain.answered(card, grade, now).due - now;
  assert.ok(next(wrong) < next(hard));
  assert.ok(next(hard) < next(right));
  /* A forgotten word starts again within minutes, and is counted. */
  assert.strictEqual(next(wrong), 10 * 60000);
  assert.strictEqual(plain.answered(card, wrong, now).lapses, 1);
  assert.throws(() => plain.answered(card, 4, now), /no such answer/);
  assert.throws(() => plain.answered(card, 0, now), /no such answer/);
});

test("answered right every time, the dates run apart, and at each the word is nine in ten likely known", () => {
  const { steps, card, now } = walk(plain, Array(10).fill(right));
  const days = steps.map((step) => step[2]).slice(1);
  for (let i = 1; i < days.length; i++) assert.ok(days[i] > days[i - 1], `${days[i]} after ${days[i - 1]}`);
  assert.ok(days.at(-1) > 365);
  /* Days are whole, so the moment is a little off the nine in ten. */
  assert.ok(Math.abs(plain.recall(card, now) - 0.9) < 0.01, String(plain.recall(card, now)));
  assert.ok(plain.recall(card, card.last) > 0.999);
  assert.ok(plain.recall(card, now + 3 * card.days * DAY) < 0.82);
});

test("a word answered late and still known is trusted for longer than one answered on time", () => {
  const { card, now } = walk(plain, [right, right, right]);
  const onTime = plain.answered(card, right, now);
  const late = plain.answered(card, right, now + 30 * DAY);
  assert.ok(late.stability > onTime.stability);
});

test("a card goes through a file and comes back the same", () => {
  const { card, now } = walk(plain, [right, right, wrong, right, hard]);
  const back = JSON.parse(JSON.stringify(card));
  assert.deepStrictEqual(back, card);
  assert.deepStrictEqual(plain.answered(back, right, now), plain.answered(card, right, now));
});

test("the answers alone give the card back", () => {
  const { card } = walk(plain, [right, right, wrong, right, hard, right, right]);
  assert.strictEqual(card.log.length, 7);
  assert.deepStrictEqual(plain.replayed(card.id, card.log), card);
});

test("an answer in a story is marked in the log, reckoned alike and kept through a replay", () => {
  const first = plain.answered(plain.fresh("es:abrir:recognize", START), right, START);
  const later = START + 3 * DAY;
  const onCard = plain.answered(first, right, later);
  const inStory = plain.answered(first, right, later, { mark: STORY });
  const { log: cardLog, ...cardRest } = onCard;
  const { log: storyLog, ...storyRest } = inStory;
  assert.deepStrictEqual(storyRest, cardRest, "the schedule takes it like any other");
  assert.deepStrictEqual(storyLog.map((answer) => answer[2] ?? null), [null, STORY]);
  assert.deepStrictEqual(cardLog.map((answer) => answer[2] ?? null), [null, null]);
  const further = plain.answered(inStory, hard, later + DAY, { mark: EXTRA });
  assert.deepStrictEqual(plain.replayed(further.id, further.log), further);
  assert.throws(() => plain.answered(first, right, later, { mark: "guess" }), /no such mark/);
});

test("how well a word sits: new, then a week, a month, half a year", () => {
  assert.strictEqual(levelOf(null), 0);
  assert.strictEqual(levelOf(plain.fresh("a", START)), 0);
  let card = plain.fresh("a", START);
  let now = START;
  const levels = [];
  for (let i = 0; i < 7; i++) {
    card = plain.answered(card, right, now);
    now = card.due;
    levels.push(levelOf(card));
  }
  assert.deepStrictEqual(levels, [1, 2, 3, 3, 4, 4, 4]);
  /* Forgotten, it is on the first step until it is learned again. */
  assert.strictEqual(levelOf(plain.answered(card, wrong, now)), 1);
});

test("with jitter the dates differ a little and the memory not at all", async () => {
  const jittered = await createSchedule();
  const grades = Array(6).fill(right);
  const a = walk(plain, grades).card;
  const dues = new Set();
  for (let i = 0; i < 12; i++) {
    let card = jittered.fresh(`word ${i}`, START);
    let now = START;
    /* The same moments as the plain walk, so that only the date can differ. */
    let twin = plain.fresh(`word ${i}`, START);
    for (const grade of grades) {
      card = jittered.answered(card, grade, now);
      twin = plain.answered(twin, grade, now);
      assert.strictEqual(card.stability, twin.stability);
      now = twin.due;
    }
    dues.add(card.due);
    assert.ok(Math.abs(card.due - a.due) < 0.15 * a.days * DAY);
  }
  assert.ok(dues.size > 6);
  /* The same card gets the same dates again: drawn from its id, not from the moment. */
  const again = walk(jittered, grades, START, "word 3").card;
  assert.deepStrictEqual(jittered.replayed("word 3", again.log), again);
});

/* A reader who forgets as the model says, over two years: what is promised
   is what they get. Seeded, so that it is the same reader every time. */
test("a simulated reader keeps about nine in ten of what comes due", () => {
  let seed = 20261116;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  let asked = 0;
  let knew = 0;
  let reviews = 0;
  for (let word = 0; word < 300; word++) {
    let card = plain.answered(plain.fresh(`word ${word}`, START), right, START);
    let now = card.due;
    while (now < START + 730 * DAY) {
      const p = plain.recall(card, now);
      const remembered = random() < p;
      if (card.status === "review") {
        asked++;
        if (remembered) knew++;
      }
      card = plain.answered(card, remembered ? (random() < 0.15 ? hard : right) : wrong, now);
      now = card.due;
      reviews++;
    }
  }
  const kept = knew / asked;
  assert.ok(kept > 0.88 && kept < 0.92, `kept ${kept.toFixed(3)} of ${asked}`);
  /* And it stays cheap: under twenty answers a word in two years, the
     first minutes and every forgotten word's way back counted. */
  assert.ok(reviews / 300 < 20, `${(reviews / 300).toFixed(1)} answers a word`);
});

test("a day turns at four in the morning", () => {
  const at = (hour, minute = 0) => new Date(2026, 5, 10, hour, minute).getTime();
  assert.strictEqual(dayOf(at(3, 59)), dayOf(at(-1)));
  assert.strictEqual(dayOf(at(4)), dayOf(at(23, 59)));
  assert.strictEqual(dayOf(at(4)) - dayOf(at(3, 59)), 1);
  assert.strictEqual(dayOf(at(28)), dayOf(at(4)) + 1);
});
