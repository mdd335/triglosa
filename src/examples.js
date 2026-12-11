/* The example sentences under a row, and the one rule they follow: they
   arrive one at a time on their button, and are joined rather than
   replaced, oldest first, the ceiling counting them all. The longer
   explanation brings none (author 2026-11-22). */

/* How many example sentences one row, card or word may hold, whichever
   question brought them; and how many meanings a card (author 2026-11-17).
   More than this about one word is a dictionary. */
export const MAX_EXAMPLES = 3;
export const MAX_MEANINGS = 3;
/* How many examples a new card brings: two, one beside a sentence of its
   own (author 2026-11-25), whether made as it opens or on an arrow. */
export const EXAMPLES_MADE = 2;
export const EXAMPLES_WITH_SENTENCE = 1;

/* Letters and digits of any script. `\W` counts no Cyrillic and no Arabic
   character as a word character at all, so two different Russian sentences
   would both fold to nothing and read as the same one. */
const bare = (one) => String(one || "").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();

/* One list out of two: what is there, then what has arrived, without a
   sentence that already stands there and without more than the ceiling. */
export function withExamples(existing = [], arriving = []) {
  const kept = [...(existing || [])];
  for (const one of arriving || []) {
    if (!one?.sentence) continue;
    if (kept.some((there) => bare(there.sentence) === bare(one.sentence))) continue;
    kept.push(one);
  }
  return kept.slice(0, MAX_EXAMPLES);
}

/* Whether one more may be asked for. */
export function roomForExample(examples) {
  return (examples?.length || 0) < MAX_EXAMPLES;
}
