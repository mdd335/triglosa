/* Where a learned word stands in the reviews, in the reader's words: the
   line under a word on its page in the vocabulary, and in a reading's menu
   for the word (review.js, whereInReviews, says where). */

import { whereInReviews } from "../review.js";

/* A number of days from now in the reader's words: "tomorrow", "in 12 days". */
export const inDays = (reader, days) => new Intl.RelativeTimeFormat(reader, { numeric: "auto" }).format(days, "day");

export function whereText(memory, entry, { text, reader, rules, now = Date.now() }) {
  const where = whereInReviews(memory, entry, { now, rules });
  if (!where) return "";
  const when = (days) => inDays(reader, days);
  return {
    ready: () => text.standingReady,
    held: () => text.standingHeld,
    first: () => text.standingFirst(when(where.days)),
    place: () => text.standingPlace(where.place),
    due: () => text.wordDue(when(where.days)),
  }[where.kind]();
}
