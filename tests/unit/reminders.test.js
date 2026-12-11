/* The phone's reminders of due cards, worked out beforehand (src/reminders.js):
   a note only on a day with cards still due at its time, the symbol's
   number only where it changes. */

import test from "node:test";
import assert from "node:assert";

const { reminderPlan, REMIND_DAYS } = await import("../../src/reminders.js");
const { cardId } = await import("../../src/review.js");
const { emptyMemory, withCard, withWord, wordId } = await import("../../src/memory.js");
const { GRADES, createSchedule, dayOf } = await import("../../src/schedule.js");
const { normalizeSettings, REMIND_AT } = await import("../../src/settings.js");

const MINUTE = 60000;
/* Noon, local: well away from the day's turn at four. */
const START = new Date(2026, 10, 2, 12).getTime();
const RULES = { direction: "recognize", newPerDay: 3, reviewsPerDay: 30 };
const schedule = await createSchedule({ fuzz: false });

const oneWord = () => withCard(emptyMemory(), { language: "es", word: "pueblo", now: START, card: { meaning: "Dorf", note: "" } });

function answered(memory, grade, now) {
  const entry = memory.words[wordId("es", "pueblo")];
  const card = entry.cards?.recognize || schedule.fresh(cardId(entry, "recognize"), now);
  return withWord(memory, { language: "es", word: "pueblo", cards: { ...entry.cards, recognize: schedule.answered(card, grade, now) }, now });
}

/* Known twice: through its step of minutes, then waiting for its day. */
const learned = () => answered(answered(oneWord(), GRADES.right, START), GRADES.right, START + 11 * MINUTE);

const plan = (memory, options) => reminderPlan(memory, {
  languages: ["es"], rulesOf: () => RULES, now: START + 12 * MINUTE, text: (count) => `${count} due`, ...options,
});

test("nothing is laid down where neither reminder is on", () => {
  assert.deepStrictEqual(plan(oneWord(), {}), { badge: null, notes: [] });
});

test("a reminder comes only on days with a card still due at its time, at that time", () => {
  const memory = learned();
  const dueDay = dayOf(memory.words[wordId("es", "pueblo")].cards.recognize.due);
  assert.ok(dueDay > dayOf(START), "the card waits for a later day");
  const { notes } = plan(memory, { remind: true, remindAt: "18:30" });
  assert.ok(notes.length > 0);
  assert.ok(notes.every((note) => note.alert && note.count === 1 && note.body === "1 due" && note.badge === null));
  assert.ok(notes.every((note) => new Date(note.at).getHours() === 18 && new Date(note.at).getMinutes() === 30));
  assert.strictEqual(dayOf(notes[0].at), dueDay, "none before its day");
  /* Not answered, it stays due: every day after has its note, up to a month. */
  assert.strictEqual(notes.length, dayOf(START) + REMIND_DAYS - dueDay + 1);
});

test("a card new today is reminded of today, a time already past is not", () => {
  const today = plan(oneWord(), { remind: true, remindAt: "18:00" });
  assert.strictEqual(dayOf(today.notes[0].at), dayOf(START));
  const late = plan(oneWord(), { remind: true, remindAt: "09:00" });
  assert.strictEqual(dayOf(late.notes[0].at), dayOf(START) + 1, "09:00 is gone at noon");
});

test("the symbol's number is set now and changes only at a day's turn where the count does", () => {
  const memory = learned();
  const dueDay = dayOf(memory.words[wordId("es", "pueblo")].cards.recognize.due);
  const { badge, notes } = plan(memory, { badge: true });
  assert.strictEqual(badge, 0, "nothing left today");
  assert.strictEqual(notes.length, 1, "one change: the day the card comes");
  assert.deepStrictEqual({ alert: notes[0].alert, badge: notes[0].badge, hour: new Date(notes[0].at).getHours() },
    { alert: false, badge: 1, hour: 4 });
  assert.strictEqual(dayOf(notes[0].at), dueDay);
  /* With the reminders too, each note carries the number. */
  const both = plan(memory, { badge: true, remind: true });
  assert.ok(both.notes.filter((note) => note.alert).every((note) => note.badge === 1));
  assert.ok(both.notes.length <= 64, "iOS holds 64 notes of an app");
});

test("the reminders are off until turned on, and a time is kept only as hours and minutes", () => {
  const fresh = normalizeSettings({}).learn;
  assert.deepStrictEqual([fresh.badge, fresh.remind, fresh.remindAt], [false, false, REMIND_AT]);
  assert.strictEqual(normalizeSettings({ learn: { remindAt: "7:5" } }).learn.remindAt, REMIND_AT);
  assert.strictEqual(normalizeSettings({ learn: { remindAt: "07:45", remind: true } }).learn.remindAt, "07:45");
});
