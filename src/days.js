/* The days a reader learned on, and how much: every answer kept, of every
   word and way, in every language, counted by the day it was given
   (`dayOf`, which turns at four in the morning). An answer in a story
   counts as one on a card. Nothing is kept for it; the answers are. */

import { dayOf } from "./schedule.js";

/* Answers by day, as a Map from `dayOf` numbers to counts; and by day and
   answer, as a Map to [not known, with difficulty, known]. */
const kept = new WeakMap();
function counted(memory) {
  if (kept.has(memory)) return kept.get(memory);
  const days = new Map();
  const grades = new Map();
  for (const entry of Object.values(memory.words || {})) {
    if (entry.removed) continue;
    for (const card of Object.values(entry.cards || {})) {
      for (const [time, grade] of card?.log || []) {
        const day = dayOf(time);
        days.set(day, (days.get(day) || 0) + 1);
        if (!grades.has(day)) grades.set(day, [0, 0, 0]);
        if (grade >= 1 && grade <= 3) grades.get(day)[grade - 1]++;
      }
    }
  }
  const both = { days, grades };
  kept.set(memory, both);
  return both;
}
export const answersByDay = (memory) => counted(memory).days;
export const gradesByDay = (memory) => counted(memory).grades;

/* Shown from three days learned on: one or two squares say nothing
   (author 2026-12-03, first five). */
export const FEWEST_DAYS = 3;
export const enoughDays = (days) => days.size >= FEWEST_DAYS;

/* The spans the calendar takes in turn: the last half year, and the last
   year where the first answer lies further back. */
export const SPAN_DAYS = { half: 26 * 7, year: 53 * 7 };
export function daySpansOf(days, today) {
  const first = Math.min(...days.keys());
  return today - first >= SPAN_DAYS.half ? ["half", "year"] : [];
}

/* How dark a day is drawn, 0 for none to 4: by where its count stands
   among the days learned on in what is shown — a quarter each — so that
   neither one long day nor a habit of short ones makes all the rest look
   alike. */
export function shadesOf(counts) {
  const sorted = counts.filter((count) => count > 0).sort((a, b) => a - b);
  const at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] || 0;
  const bounds = [at(0.25), at(0.5), at(0.75)];
  return counts.map((count) => (count <= 0 ? 0 : 1 + bounds.filter((bound) => count > bound).length));
}
