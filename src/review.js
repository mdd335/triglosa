/* Which card is asked next, and what is left for today.

   A word being learned has a card for each way it is asked (`entry.cards`,
   keyed by direction, schedule.js's shape): from the language being learned
   into the reader's own (`recognize`), and back (`produce`). A way never
   asked has no card yet and counts as new.

   Nothing here is kept: the queue is worked out from the memory at the
   moment it is asked for, so an answer written by one window, or a day
   turning at four in the morning, changes it without anything having to be
   told. The day's new cards are counted off the answers themselves (a
   card's first answer today), a word begun in a story among them (author
   2026-11-26: the share is what holds the reviews of the weeks after); a
   review beyond the queue — a further word of a story (practice.js) —
   counts against no day's reviews.

   Each language is asked by its own rules (settings.js, learnRules):
   `direction`, `newPerDay` and `reviewsPerDay`. Beside the
   reckoning:

   - **New cards come at most `newPerDay` a day**, the words that came first
     first. A word's two ways are never both new on one day.
   - **Reviews come at most `reviewsPerDay` a day**, and new cards only
     within what that leaves, as Anki holds them: a day that cannot hold
     its reviews takes no new words on top. Steps of minutes are never held
     back.
   - **The two ways of one word are not asked on one day** (Anki's
     "siblings"): asked one way, it waits until tomorrow the other way —
     the answer to the second would only repeat the first.
   - **A card being learned comes back within the session**: its next step
     is minutes away, and one due within twenty minutes is asked early
     rather than sending the reader away. */

import { LEARNING, WAYS, hasCard, waysOf, wordId } from "./memory.js";
import { EXTRA, dayOf, isNew } from "./schedule.js";

export { WAYS, waysOf };
const AHEAD = 20 * 60000;
const RULES = { direction: "both", newPerDay: 3, reviewsPerDay: 30 };


/* The id a word's card for one way is reckoned under: fuzz is drawn from
   it, so it must stay the same for as long as the card lives. */
export const cardId = (entry, way) => `${wordId(entry.language, entry.word)}:${way}`;

export const inLearning = (entry) => !entry.removed && entry.state === LEARNING && hasCard(entry);
const answeredOn = (card, day) => !!card && card.last !== null && card.last !== undefined && dayOf(card.last) === day;
const startedOn = (card, day) => !!card?.log?.length && dayOf(card.log[0][0]) === day;
/* A review beyond the day's queue (EXTRA) takes nothing off its reviews;
   a card begun so counts as begun all the same. */
const extra = (answer) => answer?.[2] === EXTRA;

/* What one language has to ask at `now`: `learning` (steps of minutes, due
   now or within the session), `due` (reviews whose day has come, within the
   day's share) and `fresh` (new cards within theirs), each a list of
   `{ entry, way }`; `newLeft`, what of the day's new cards no card of the
   queue takes — room a story may begin words in (practice.js); `held`,
   what the day's shares keep back — `due` reviews beyond `reviewsPerDay`,
   `fresh` new cards beyond either share. With `reviewsPerDay` at 0 all
   is empty and `newLeft` 0 (author 2026-12-04): the language is quiet. */
export function queueOf(memory, language, { now = Date.now(), rules = RULES } = {}) {
  const { direction: preset, newPerDay, reviewsPerDay } = { ...RULES, ...rules };
  const today = dayOf(now);
  const entries = Object.values(memory.words).filter((entry) => entry.language === language && inLearning(entry));
  const learning = [];
  const due = [];
  const fresh = [];
  let started = 0;
  let reviewed = 0;
  for (const entry of entries) {
    const cards = entry.cards || {};
    for (const card of Object.values(cards)) {
      if (startedOn(card, today)) started += 1;
      else if (answeredOn(card, today) && !extra(card.log?.at(-1))) reviewed += 1;
    }
    const ways = waysOf(entry, preset);
    const touched = ways.filter((way) => answeredOn(cards[way], today));
    const here = { learning: [], due: [], fresh: [] };
    for (const way of ways) {
      const card = cards[way];
      const sibling = touched.some((other) => other !== way);
      if (!card || isNew(card)) {
        /* One new way of a word a day, and none beside a way asked today. */
        if (!here.fresh.length && !sibling) here.fresh.push({ entry, way });
        continue;
      }
      if (card.status !== "review") {
        if (card.due <= now + AHEAD && !(sibling && !answeredOn(card, today))) here.learning.push({ entry, way, due: card.due });
        continue;
      }
      if (dayOf(card.due) > today) continue;
      if (sibling && !answeredOn(card, today)) continue;
      here.due.push({ entry, way, due: card.due });
    }
    /* A word not asked yet today counts once: the way asked first sends the
       other to tomorrow, so counting both would make one answer take two
       off what is left. The way that comes first stays — a step that has
       come, then a review, then a new card, then a step still ahead. */
    if (!touched.length) {
      const first = here.learning.find((one) => one.due <= now) || here.due[0] || here.fresh[0] || here.learning[0];
      if (first) (here.learning.includes(first) ? learning : here.due.includes(first) ? due : fresh).push(first);
    } else {
      learning.push(...here.learning);
      due.push(...here.due);
      fresh.push(...here.fresh);
    }
  }
  learning.sort((a, b) => a.due - b.due);
  due.sort((a, b) => a.due - b.due);
  fresh.sort((a, b) => a.entry.added - b.entry.added || WAYS.indexOf(a.way) - WAYS.indexOf(b.way));
  /* Reviews at 0 is quiet: no step of minutes is counted or asked, and no
     new card is left for a story to begin. */
  const quiet = reviewsPerDay === 0;
  if (quiet) learning.length = 0;
  const reviewsLeft = Math.max(0, reviewsPerDay - reviewed);
  const asked = due.slice(0, reviewsLeft);
  const freshLeft = Math.min(Math.max(0, newPerDay - started), Math.max(0, reviewsLeft - asked.length));
  const taken = fresh.slice(0, freshLeft);
  const held = {
    due: due.length - asked.length,
    fresh: fresh.length - taken.length,
  };
  return { learning, due: asked, fresh: taken, newLeft: quiet ? 0 : Math.max(0, newPerDay - started - taken.length), held };
}

/* Where a word stands in the reviews, so its page can say why it is or is
   not asked (author 2026-11-23):
   - `off`: not learned, never asked;
   - `ready`: in today's queue (`fresh` while it was never asked);
   - `waiting`: a way still to begin and not today — `place` in the queue
     of new cards, the words that came first first, and in how many `days`
     it is asked first (null where no new card comes a day); `fresh` while
     the word was never asked, else a way switched on waits;
   - `sibling`: its day has come, but it was asked the other way today;
   - `held`: its day has come, but the day's reviews are used up;
   - `later`: its next review lies ahead (dueText says when). */
export function standingOf(memory, entry, { now = Date.now(), rules = RULES } = {}) {
  if (entry.state !== LEARNING || !hasCard(entry)) return { kind: "off" };
  const { direction: preset } = { ...RULES, ...rules };
  const queue = queueOf(memory, entry.language, { now, rules });
  const id = wordId(entry.language, entry.word);
  const today = [...queue.learning, ...queue.due, ...queue.fresh].map((one) => wordId(one.entry.language, one.entry.word));
  const neverAsked = (one) => !Object.values(one.cards || {}).some((card) => !isNew(card));
  /* A way still to begin — every way of a new word, or one switched on
     for a word asked the other way — waits in the queue of new cards. */
  const toBegin = (one) => waysOf(one, preset).some((way) => isNew((one.cards || {})[way]));
  const fresh = neverAsked(entry);
  if (today.includes(id)) return { kind: "ready", fresh };
  if (toBegin(entry)) {
    const waiting = Object.values(memory.words)
      .filter((one) => one.language === entry.language && inLearning(one)
        && toBegin(one) && !today.includes(wordId(one.language, one.word)))
      .sort((a, b) => a.added - b.added);
    /* Today's new cards are drawn, so a place comes on the days after,
       `newPerDay` a day — as far as the reviews leave room for them. */
    const place = waiting.findIndex((one) => wordId(one.language, one.word) === id) + 1;
    const { newPerDay } = { ...RULES, ...rules };
    return { kind: "waiting", place, days: newPerDay > 0 ? Math.ceil(place / newPerDay) : null, fresh };
  }
  const day = dayOf(now);
  const cards = entry.cards || {};
  const come = waysOf(entry, preset).some((way) => cards[way]?.status === "review" && !isNew(cards[way]) && dayOf(cards[way].due) <= day);
  if (!come) return { kind: "later" };
  return Object.values(cards).some((card) => answeredOn(card, day)) ? { kind: "sibling" } : { kind: "held" };
}

/* A word the reader keeps forgetting (Anki's "leech"): eight answers
   "not known", every one counted — Anki counts only those after a card had
   left its first steps, and a word failed ten times on its first day is the
   reader's trouble as much (author 2026-11-17). Set aside by the reader
   (`forgottenDismissed`, the count then), it comes back after eight more.
   How often, and the way it is forgotten most — or null. */
export const FORGOTTEN = 8;
const WRONG = 1;
const wrongBy = (entry) => WAYS.map((way) => ((entry?.cards || {})[way]?.log || []).filter(([, grade]) => grade === WRONG).length);
export const wrongAnswers = (entry) => wrongBy(entry).reduce((sum, one) => sum + one, 0);
export function forgotten(entry) {
  const lapses = wrongBy(entry);
  const total = lapses[0] + lapses[1] - (entry?.forgottenDismissed || 0);
  if (total < FORGOTTEN) return null;
  return { lapses: total, times: lapses[0] + lapses[1], failsAsked: lapses[1] > lapses[0] ? "produce" : "recognize" };
}

/* How many cards are left today, as a number for a button. */
export const leftToday = (queue) => queue.learning.length + queue.due.length + queue.fresh.length;

/* The card to ask now: a step of minutes that has come, then the reviews,
   then the new ones, then a step still minutes away — and not the card
   just answered while another is there. */
export function nextOf(queue, { now = Date.now(), last = "" } = {}) {
  const order = [...readyOf(queue, now), ...aheadOf(queue, now)];
  return order.find((item) => cardId(item.entry, item.way) !== last) || order[0] || null;
}

/* What can be asked now, in the order it is asked — and the steps still
   minutes away, asked early only where nothing else is left. */
export const readyOf = (queue, now = Date.now()) =>
  [...queue.learning.filter((item) => item.due <= now), ...queue.due, ...queue.fresh];
export const aheadOf = (queue, now = Date.now()) => queue.learning.filter((item) => item.due > now);

/* In how many days the next card of a language comes, once nothing is
   left today: at least tomorrow — a card due today and still held back is
   a word asked the other way today, a new one beyond the day's share —
   and tomorrow wherever a way of a word is still to begin. Null where the
   language has nothing being learned. */
export function daysToNext(memory, language, { now = Date.now(), rules = RULES } = {}) {
  const preset = rules.direction || RULES.direction;
  const today = dayOf(now);
  const entries = Object.values(memory.words).filter((entry) => entry.language === language && inLearning(entry));
  if (!entries.length) return null;
  const ways = entries.flatMap((entry) => waysOf(entry, preset).map((way) => (entry.cards || {})[way]));
  if (ways.some((card) => !card || isNew(card))) return 1;
  return Math.max(1, Math.min(...ways.map((card) => dayOf(card.due))) - today);
}

/* What is left today in each language being learned, in the reader's
   order of languages and then any other: `{ code, count }`. A language
   with nothing being learned is not named. `rulesOf(code)` is a language's
   rules. */
export function dueByLanguage(memory, { languages = [], now = Date.now(), rulesOf = () => RULES } = {}) {
  const held = new Set(Object.values(memory.words).filter(inLearning).map((entry) => entry.language));
  const codes = [...languages.filter((code) => held.has(code)), ...[...held].filter((code) => !languages.includes(code)).sort()];
  return codes.map((code) => ({ code, count: leftToday(queueOf(memory, code, { now, rules: rulesOf(code) })) }));
}
