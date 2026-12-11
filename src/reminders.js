/* What the phone reminds of, worked out beforehand (author 2026-11-18:
   better than Anki — the reminder must come for certain, and only where
   cards really are still due at its time).

   Nothing of the app runs when a reminder is due, so it is laid down in
   advance with the system (ios/Reminders.swift). That can be exact: what
   the reviews ask at a moment follows from the memory alone (review.js) —
   a card's day is fixed when it is answered, a day's share of new cards
   and reviews counted off the answers — and nothing changes it but another
   answer in the app, after which the plan is laid down anew. So each
   reminder is asked of the queue as it will stand at that moment: a day
   with nothing left then has none, and every other names how many.

   The number on the app's symbol changes only where a day turns (four in
   the morning) or an answer is given: it is set now and at each day's turn
   ahead. iOS holds 64 waiting notes of an app; a month of both fits. */

import { DAY_TURNS_AT } from "./schedule.js";
import { dueByLanguage } from "./review.js";

export const REMIND_DAYS = 30;
const MOST_NOTES = 64;

/* Everything due at `moment`, every language together. */
const dueAt = (memory, moment, languages, rulesOf) =>
  dueByLanguage(memory, { languages, now: moment, rulesOf }).reduce((sum, one) => sum + one.count, 0);

/* The moment `days` days after `now`'s date, at hour and minute, in local
   time — a day of 23 or 25 hours keeps its clock time. */
const onDay = (now, days, hour, minute) => {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, hour, minute, 0, 0).getTime();
};

/* `{ badge, notes }`: the number on the symbol now (null where it is not
   shown), and the notes to lay down, each `{ at, count, alert, badge }` —
   `alert` a reminder to read, else only the symbol's number changing.
   `text(count)` words a reminder. */
export function reminderPlan(memory, { languages = [], rulesOf, now = Date.now(), badge = false, remind = false, remindAt = "18:00", text = String } = {}) {
  const count = (moment) => dueAt(memory, moment, languages, rulesOf);
  const notes = [];
  if (badge) {
    let last = count(now);
    for (let day = 0; day <= REMIND_DAYS; day++) {
      /* A second after the turn, so that the moment counts as the new day. */
      const at = onDay(now, day, DAY_TURNS_AT, 0) + 1000;
      if (at <= now) continue;
      const due = count(at);
      if (due !== last) notes.push({ at, count: due, alert: false, badge: due });
      last = due;
    }
  }
  if (remind) {
    const [hour, minute] = String(remindAt).split(":").map(Number);
    for (let day = 0; day <= REMIND_DAYS; day++) {
      const at = onDay(now, day, hour, minute);
      if (at <= now) continue;
      const due = count(at);
      if (due) notes.push({ at, count: due, alert: true, badge: badge ? due : null, body: text(due) });
    }
  }
  notes.sort((one, other) => one.at - other.at);
  return { badge: badge ? count(now) : null, notes: notes.slice(0, MOST_NOTES) };
}
