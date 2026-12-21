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
   `direction`, `newPerDay`, `reviewsPerDay` and `ownFirst`. Beside the
   reckoning:

   - **New cards come at most `newPerDay` a day**, the words that came first
     first; with `ownFirst`, every word made in Triglosa before any that
     came by an import (author 2026-12-18). A word's two ways are never
     both new on one day.
   - **Reviews come at most `reviewsPerDay` a day**, and new cards only
     within what that leaves, as Anki holds them: a day that cannot hold
     its reviews takes no new words on top. Steps of minutes are never held
     back.
   - **The two ways of one word are not asked on one day** (Anki's
     "siblings"): asked one way, it waits until tomorrow the other way —
     the answer to the second would only repeat the first.
   - **A word learned both ways begins from the language being learned**:
     the way into it waits until the word was known that way twice in a row
     on two days (`waitsForOther`).
   - **A card being learned comes back within the session**: its next step
     is minutes away, and one due within twenty minutes is asked early
     rather than sending the reader away. */

import { LEARNING, WAYS, hasCard, waysOf, withAnswerTakenBack, withWord, wordId } from "./memory.js";
import { EXTRA, GRADES, dayOf, isNew } from "./schedule.js";

export { WAYS, waysOf };
const AHEAD = 20 * 60000;
const RULES = { direction: "both", newPerDay: 3, reviewsPerDay: 30, ownFirst: true };

/* The order new words come in: the words made here before the imported
   ones where the rules say so, then the earlier first. */
const newOrder = (ownFirst) => (a, b) => (ownFirst ? !!a.imported - !!b.imported : 0) || a.added - b.added;


/* The id a word's card for one way is reckoned under: fuzz is drawn from
   it, so it must stay the same for as long as the card lives. */
export const cardId = (entry, way) => `${wordId(entry.language, entry.word)}:${way}`;

export const inLearning = (entry) => !entry.removed && entry.state === LEARNING && hasCard(entry);
const answeredOn = (card, day) => !!card && card.last !== null && card.last !== undefined && dayOf(card.last) === day;
const startedOn = (card, day) => !!card?.log?.length && dayOf(card.log[0][0]) === day;
/* A review beyond the day's queue (EXTRA) takes nothing off its reviews;
   a card begun so counts as begun all the same. */
const extra = (answer) => answer?.[2] === EXTRA;

/* A word learned both ways is understood before it is written (author
   2026-12-14): the way into the language being learned is new only once
   the other was known twice in a row, on two days — "with trouble" known
   too, a "not known" between starting the count again, an answer of a
   story or a reading counted as any other. A slow word waits until
   understanding it sits; one known at once takes about three days, where
   the next day followed before. A word asked only that way, or already
   begun that way, waits for nothing. */
const SECOND = "produce";
const FIRST = "recognize";
export function knownTwice(card) {
  const days = new Set();
  for (const [moment, grade] of card?.log || []) {
    if (grade === GRADES.wrong) days.clear();
    else days.add(dayOf(moment));
  }
  return days.size >= 2;
}
export const waitsForOther = (entry, way, preset = RULES.direction) => {
  const ways = waysOf(entry, preset);
  return way === SECOND && isNew(entry.cards?.[way]) && ways.includes(FIRST) && ways.includes(SECOND) && !knownTwice(entry.cards?.[FIRST]);
};

/* Which of the reviews whose day has come is asked first, where the day's
   share cannot hold them all: the one still likeliest known (author
   2026-12-14, after the makers' simulations of FSRS, which found the oldest
   date first among the worst orders and the likeliest forgotten first a
   loser too — a word still known is saved by one answer, one already gone
   loses little by a day more). FSRS-6's curve depends on the time since the
   last answer over the card's stability alone, so that ratio orders the
   reviews as its likelihood would, smallest first. */
const heldLeast = (item, now) => {
  const card = item.entry.cards?.[item.way];
  return card?.stability > 0 ? (now - card.last) / card.stability : Infinity;
};

/* What one language has to ask at `now`: `learning` (steps of minutes, due
   now or within the session), `due` (reviews whose day has come, within the
   day's share) and `fresh` (new cards within theirs), each a list of
   `{ entry, way }`; `newLeft`, what of the day's new cards no card of the
   queue takes — room a story may begin words in (practice.js); `held`,
   what the day's shares keep back — `due` reviews beyond `reviewsPerDay`,
   `fresh` new cards beyond either share. With `reviewsPerDay` at 0 all
   is empty and `newLeft` 0 (author 2026-12-04): the language is quiet. */
export function queueOf(memory, language, { now = Date.now(), rules = RULES } = {}) {
  const { direction: preset, newPerDay, reviewsPerDay, ownFirst } = { ...RULES, ...rules };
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
        if (!here.fresh.length && !sibling && !waitsForOther(entry, way, preset)) here.fresh.push({ entry, way });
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
  due.sort((a, b) => heldLeast(a, now) - heldLeast(b, now) || a.due - b.due);
  const byNewOrder = newOrder(ownFirst);
  fresh.sort((a, b) => byNewOrder(a.entry, b.entry) || WAYS.indexOf(a.way) - WAYS.indexOf(b.way));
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

/* The answer a reading gave a word's card that way today, where there is
   one: the answers given in readings are listed on the entry (`read`,
   [way, moment] each, kept apart from the answers themselves so that an
   older version's copy, which knows no such mark, cannot spoil them).
   `grade`, and whether it is still the card's `last` answer — answered in
   the reviews or on another device since, it stands. */
export function readingAnswerToday(entry, way, now = Date.now()) {
  const log = entry?.cards?.[way]?.log || [];
  const read = new Set((entry?.read || []).filter((one) => one[0] === way).map((one) => one[1]));
  const today = dayOf(now);
  for (let at = log.length - 1; at >= 0 && dayOf(log[at][0]) === today; at--) {
    if (read.has(log[at][0])) return { grade: log[at][1], moment: log[at][0], last: at === log.length - 1 };
  }
  return null;
}

/* A word met in a reading can be answered there (author 2026-12-14): the
   way from the language learned, or into it where the reader looked up a
   word of their own (a dictionary entry); where the word is learned that
   way, and only once that way's card was asked in the reviews and has left
   its first steps — a word never asked, or just missed, is not yet one to
   say "known" of after reading its meaning; never in a language whose
   reviews a day are 0, which asks nothing. A card answered in a reading
   today stays answerable there, its answer to be changed. */
export function answerableInReading(entry, rules = RULES, way = FIRST, now = Date.now()) {
  const { direction: preset, reviewsPerDay } = { ...RULES, ...rules };
  if (!entry || reviewsPerDay <= 0 || !inLearning(entry) || !waysOf(entry, preset).includes(way)) return false;
  const card = entry.cards?.[way];
  return !isNew(card) && (card.status === "review" || !!readingAnswerToday(entry, way, now)?.last);
}

/* Why a word being learned cannot be answered in a reading that way, or
   null where it can: its language `quiet`, the way not learned (`wayOff`),
   waiting for the other (`afterOther`), never asked that way yet
   (`afterFirst`), or in its first steps or just missed (`inSteps`). */
export function whyNotInReading(entry, rules = RULES, way = FIRST, now = Date.now()) {
  const { direction: preset, reviewsPerDay } = { ...RULES, ...rules };
  if (!inLearning(entry) || answerableInReading(entry, rules, way, now)) return null;
  if (reviewsPerDay <= 0) return "quiet";
  if (!waysOf(entry, preset).includes(way)) return "wayOff";
  if (waitsForOther(entry, way, preset)) return "afterOther";
  return isNew(entry.cards?.[way]) ? "afterFirst" : "inSteps";
}

/* Such an answer is the day's review of the word where today's queue holds
   that way; otherwise it is one beyond the day's (EXTRA), taking nothing off
   what is left. */
export function readingMark(memory, entry, { now = Date.now(), rules = RULES, way = FIRST } = {}) {
  const queue = queueOf(memory, entry.language, { now, rules });
  const asked = [...queue.learning, ...queue.due, ...queue.fresh].some((item) => item.way === way && item.entry.word === entry.word);
  return asked ? null : EXTRA;
}

/* An answer from a reading written into `memory` (author 2026-12-14): one
   a day for a word's card that way. Today's answer from a reading, where
   it is still the card's last, is taken back first — the card worked out
   anew from the answers before it — and the same grade again only takes it
   back; where the card was answered since (the reviews, another device),
   it stands and nothing changes. Nothing for a word not answerable here
   (learning stopped, its way switched off, its language quiet).
   `schedule` is createSchedule's. */
export function withReadingAnswer(memory, { word, way, grade, now = Date.now(), rules = RULES, schedule }) {
  let stored = memory.words[word];
  if (!stored || !answerableInReading(stored, rules, way, now)) return memory;
  const given = readingAnswerToday(stored, way, now);
  if (given && !given.last) return memory;
  let next = memory;
  let read = stored.read || [];
  if (given) {
    const before = stored.cards[way].log.slice(0, -1);
    next = withAnswerTakenBack(memory, { language: stored.language, word: stored.word, way, now,
      card: before.length ? schedule.replayed(cardId(stored, way), before) : null });
    stored = next.words[word];
    read = read.filter((one) => !(one[0] === way && one[1] === given.moment));
    if (given.grade === grade) return withWord(next, { language: stored.language, word: stored.word, read, now });
  }
  const answered = schedule.answered(stored.cards[way], grade, now, { mark: readingMark(next, stored, { now, rules, way }) });
  return withWord(next, { language: stored.language, word: stored.word, cards: { ...stored.cards, [way]: answered },
    read: [...read, [way, now]], now });
}

/* Which of `count` meanings is covered on a card asked for the word, or -1
   (author 2026-12-14): every second time it is asked so, and only where two
   or more stand — the reader finds the word from fewer cues, or uncovers
   the meaning. Never in its first steps or after a miss (a card not in
   review): a word not yet known, or just not known, is hard enough. Which one changes from time to time; drawn
   from the card and how often it was asked, so the same card drawn again,
   or on another device, covers the same one. */
export function veiledMeaning(entry, way, count) {
  const card = entry.cards?.[way];
  const asked = card?.log?.length || 0;
  if (way !== SECOND || count < 2 || asked % 2 === 0 || card.status !== "review") return -1;
  let hash = 0;
  for (const letter of `${cardId(entry, way)}:${asked}`) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  return hash % count;
}

/* Whether a review of the word has come today. */
const comeToday = (entry, preset, now) => waysOf(entry, preset)
  .some((way) => entry.cards?.[way]?.status === "review" && !isNew(entry.cards[way]) && dayOf(entry.cards[way].due) <= dayOf(now));

/* In how many days a word's next review comes, of the ways it is asked
   now and has begun (a way to begin waits as a new card: standingOf), the
   days as the reviews count them: a way due today while the other was
   asked today waits for tomorrow. */
export function dueDays(entry, now, preset) {
  const today = dayOf(now);
  const ways = new Set(waysOf(entry, preset));
  const cards = Object.entries(entry.cards || {})
    .filter(([way, card]) => ways.has(way) && !isNew(card) && Number.isFinite(card.due)).map(([, card]) => card);
  if (!cards.length) return null;
  const askedToday = cards.filter((card) => dayOf(card.last) === today);
  return Math.min(...cards.map((card) => {
    const left = Math.max(0, dayOf(card.due) - today);
    return !left && card.status === "review" && askedToday.length && !askedToday.includes(card) ? 1 : left;
  }));
}

/* Where a learned word stands, in one line's worth (author 2026-11-23):
   `ready` today, its `first` question in `days`, a `place` in the queue of
   new cards, `held` by the day's share, or its next review `due` in
   `days`; null where nothing can be said. A way switched on for a word
   asked already says whichever comes first, its first question or the
   other way's review. */
export function whereInReviews(memory, entry, { now = Date.now(), rules = RULES } = {}) {
  const standing = standingOf(memory, entry, { now, rules });
  const due = dueDays(entry, now, rules.direction || RULES.direction);
  if (standing.kind === "waiting" && !standing.fresh && (standing.days || due !== null)) {
    return { kind: "due", days: Math.min(standing.days ?? Infinity, due ?? Infinity) };
  }
  if (standing.kind === "ready" || standing.kind === "held") return { kind: standing.kind };
  if (standing.kind === "waiting") return standing.days ? { kind: "first", days: standing.days } : { kind: "place", place: standing.place };
  return due !== null ? { kind: "due", days: due } : null;
}

/* Where a word stands in the reviews, so its page can say why it is or is
   not asked (author 2026-11-23):
   - `off`: not learned, never asked;
   - `ready`: in today's queue (`fresh` while it was never asked);
   - `afterOther`: nothing but the way into the language being learned
     left to begin, and it waits until the other was known twice in a
     row on two days (`waitsForOther`);
   - `waiting`: a way still to begin and not today — `place` in the queue
     of new cards, in the order they come (`newOrder`), and in how many `days`
     it is asked first (null where no new card comes a day); `fresh` while
     the word was never asked, else a way switched on waits;
   - `sibling`: its day has come, but it was asked the other way today;
   - `held`: its day has come, but the day's reviews are used up;
   - `later`: its next review lies ahead (dueText says when). */
export function standingOf(memory, entry, { now = Date.now(), rules = RULES } = {}) {
  if (entry.state !== LEARNING || !hasCard(entry)) return { kind: "off" };
  const { direction: preset, ownFirst } = { ...RULES, ...rules };
  const queue = queueOf(memory, entry.language, { now, rules });
  const id = wordId(entry.language, entry.word);
  const today = [...queue.learning, ...queue.due, ...queue.fresh].map((one) => wordId(one.entry.language, one.entry.word));
  const neverAsked = (one) => !Object.values(one.cards || {}).some((card) => !isNew(card));
  /* A way still to begin — every way of a new word, or one switched on
     for a word asked the other way — waits in the queue of new cards. */
  const toBegin = (one) => waysOf(one, preset).some((way) => isNew((one.cards || {})[way]) && !waitsForOther(one, way, preset));
  const fresh = neverAsked(entry);
  if (today.includes(id)) return { kind: "ready", fresh };
  if (toBegin(entry)) {
    const waiting = Object.values(memory.words)
      .filter((one) => one.language === entry.language && inLearning(one)
        && toBegin(one) && !today.includes(wordId(one.language, one.word)))
      .sort(newOrder(ownFirst));
    /* Today's new cards are drawn, so a place comes on the days after,
       `newPerDay` a day — as far as the reviews leave room for them. */
    const place = waiting.findIndex((one) => wordId(one.language, one.word) === id) + 1;
    const { newPerDay } = { ...RULES, ...rules };
    return { kind: "waiting", place, days: newPerDay > 0 ? Math.ceil(place / newPerDay) : null, fresh };
  }
  if (!comeToday(entry, preset, now)) {
    return waysOf(entry, preset).some((way) => waitsForOther(entry, way, preset)) ? { kind: "afterOther" } : { kind: "later" };
  }
  const day = dayOf(now);
  return Object.values(entry.cards || {}).some((card) => answeredOn(card, day)) ? { kind: "sibling" } : { kind: "held" };
}

/* A word the reader keeps forgetting (Anki's "leech"): forgotten eight
   times once learned — the card's lapses, as Anki counts them, not every
   "not known" (author 2026-12-21: a word failed on its first evening is not
   yet learned, so not forgotten). Set aside by the reader
   (`forgottenDismissed`, the count then), it comes back after eight more.
   How often, and the way it is forgotten most — or null. */
export const FORGOTTEN = 8;
const wrongBy = (entry) => WAYS.map((way) => entry?.cards?.[way]?.lapses || 0);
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
