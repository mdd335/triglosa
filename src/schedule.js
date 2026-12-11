/* When a word is asked again.

   The reckoning is FSRS-6, the model Anki itself runs, through the library
   of the people who made it (ts-fsrs) and with its published weights —
   nothing of it is written here, so nothing of it can be subtly wrong here.
   This file is the seam: what an answer is called, how a card is kept in a
   file, and what the window may ask about one.

   The answers are the truth and the card is what follows from them: every
   answer is kept with its moment (`log`), and `replayed` works a card out
   again from nothing but those. So weights fitted to one reader's own
   forgetting, or a later model, can be laid over everything already
   learned without losing a day. */

import { DefaultScheduler } from "ts-fsrs";

export const MODEL = "FSRS-6";

/* What the reader says happened. Three, not the four the model knows: its
   fourth, "easy", is a wish about the next date more than a report, and a
   date is not the reader's to choose. `hard` is a right answer the reader
   was not sure of or had to dig for — still right. */
export const GRADES = { wrong: 1, hard: 2, right: 3 };

/* The share of words meant to be still known when they come up again. Nine
   in ten is the model's own preset and the field's convention: higher, and
   the reviews multiply; lower, and too much is asked that is gone. */
export const RETENTION = 0.9;

const DAY = 86400000;

/* A card as the file holds it: the library's own fields, its two moments as
   numbers. */
const stored = (card) => ({
  id: card.cardId,
  stability: card.stability,
  difficulty: card.difficulty,
  state: card.state,
  status: card.scheduleStatus,
  due: +card.dueAt,
  last: card.lastReviewAt ? +card.lastReviewAt : null,
  reps: card.reps,
  lapses: card.lapses,
  days: card.scheduledDays,
  step: card.learningStep,
});

const revived = (card) => ({
  cardId: card.id,
  stability: card.stability,
  difficulty: card.difficulty,
  state: card.state,
  scheduleStatus: card.status,
  dueAt: new Date(card.due),
  lastReviewAt: card.last === null ? null : new Date(card.last),
  reps: card.reps,
  lapses: card.lapses,
  scheduledDays: card.days,
  learningStep: card.step,
});

/* The minutes a new card waits before it is asked once more, and a card
   just forgotten: one step, not Anki's two (a minute, then ten). A word
   comes from a text the reader has just read, so a new card known at its
   first asking is known — it goes to its first day (two, by the model's
   weights) and is not asked again the same quarter of an hour (author
   2026-11-17). Not known, it comes back in ten minutes; known with
   trouble, in fifteen (the library's half step more); then to its first
   day either way. */
export const LEARNING_STEPS = ["10m"];

/* Where an answer was given, marked in its log as a third element; an
   answer on a card has none. The schedule takes every answer alike. A
   word in a story's sentence (practice.js) is a test with the sentence as
   a cue, so its answers stay told apart from a card's: weights fitted to a
   reader later can weigh them on their own. `EXTRA` is a further word of
   a story, beyond the day's queue, which the day's shares do not count
   (review.js); `STORY` a word of the queue answered in a story. */
export const EXTRA = "extra";
export const STORY = "story";
const MARKS = [EXTRA, STORY];

/* `fuzz` moves a date of several days by a little, so that words learned
   on one day do not come back on one day for ever. How far is drawn from
   the card's `id`, so every card needs one of its own, and the same card
   gets the same dates when its answers are replayed. */
export async function createSchedule({ fuzz = true, retention = RETENTION } = {}) {
  const scheduler = await DefaultScheduler({
    version: MODEL,
    desiredRetention: retention,
    enableFuzz: fuzz,
    learningSteps: LEARNING_STEPS,
    relearningSteps: LEARNING_STEPS,
  });

  /* A word nobody was asked yet, due at once. */
  const fresh = (id, now = Date.now()) => ({ ...stored(scheduler.newCard({ now: new Date(now), cardId: String(id) })), log: [] });

  /* The card after an answer, the answer written behind the others. */
  function answered(card, grade, now = Date.now(), { mark = null } = {}) {
    if (!Object.values(GRADES).includes(grade)) throw new Error(`no such answer: ${grade}`);
    if (mark !== null && !MARKS.includes(mark)) throw new Error(`no such mark: ${mark}`);
    const next = scheduler.review({ card: revived(card), grade, now: new Date(now) }).card;
    return { ...stored(next), log: [...(card.log || []), mark ? [now, grade, mark] : [now, grade]] };
  }

  /* The card its answers alone lead to, their marks kept. */
  const replayed = (id, log) => log.reduce((card, [time, grade, mark]) => answered(card, grade, time, { mark: MARKS.includes(mark) ? mark : null }), fresh(id, log[0]?.[0] || 0));

  /* How well the word sat after each of its answers (`levelOf`), as
     [moment, level]: the steps its history went through, for the growth of
     a vocabulary (growth.js). The level depends on the answers alone, not
     on the dates drawn, so fuzz changes nothing here. */
  function levelsAlong(id, log) {
    let card = revived(fresh(id, log[0]?.[0] || 0));
    return log.map(([time, grade]) => {
      card = scheduler.review({ card, grade, now: new Date(time) }).card;
      return [time, levelOf(stored(card))];
    });
  }

  /* How likely the word is still known at this moment, from 0 to 1; a word
     never asked has no answer to that. */
  function recall(card, now = Date.now()) {
    if (card.last === null) return null;
    const elapsed = scheduler.chrono.difference(new Date(card.last), new Date(Math.max(now, card.last)));
    return scheduler.model.forgettingCurve({ stability: card.stability, difficulty: card.difficulty }, elapsed);
  }

  return { fresh, answered, replayed, recall, levelsAlong };
}

export const isNew = (card) => !card || card.last === null;

/* How well a word sits, in five steps from "new" to "sits": by how many
   days the memory of it holds (the model's stability) — a week, a month,
   half a year. A word still in its first minutes, or one just forgotten and
   being learned again, is on the first step whatever it held before. */
export const LEVELS = 5;
const HOLDS = [7, 30, 180];
export function levelOf(card) {
  if (isNew(card)) return 0;
  if (card.status !== "review") return 1;
  return 1 + HOLDS.filter((days) => card.stability >= days).length;
}

/* The day a moment belongs to, as a number that grows by one each day. A
   day turns at four in the morning, not at midnight: somebody learning at
   half past twelve is still in their evening. */
export const DAY_TURNS_AT = 4;
export function dayOf(moment, turnsAt = DAY_TURNS_AT) {
  const local = new Date(moment - turnsAt * 3600000);
  return Math.floor(Date.UTC(local.getFullYear(), local.getMonth(), local.getDate()) / DAY);
}
