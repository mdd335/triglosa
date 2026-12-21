/* Practising sentences: the cards due today asked in a short story the
   model writes round them, a sentence at a time (author 2026-11-17), and
   always to be had (author 2026-11-23): where the cards ready do not fill
   the sentences the reader asked for, further words of the vocabulary do.

   The cards ready are the queue's own (review.js), in its order and within
   its shares. The further words (`furtherWords`) come after them: those
   learned before, the likeliest forgotten first, then those never asked —
   only to be understood, a word never seen cannot be written — offered to
   the model to use where the story needs them, those fitting the reader's
   wish first. Every word of a sentence gets one of the three answers for
   its own card, as it would have alone; a further word's answer is the
   schedule's like any other (an early review moves a card known little
   way, a word forgotten comes back), but counts against no day's reviews
   (`EXTRA`, review.js); a word never asked begins in a story only within
   the day's new cards, unless the reader wished for a topic, and counts
   against them either way. A sentence where no word is left is asked
   all the same, with nothing to answer but the sentence.

   A story is written whole, in one question (ask.js, practiceStory): the
   model places the words where they fit, one or two to a sentence, and the
   sentences hold together — written one at a time round words chosen by
   the queue, they repeated each other and made no sense as a whole (the
   author's first round). Each sentence is then asked the way its cards are
   due: in the language being learned, to be understood (`recognize`), or
   in the reader's, to be put into the language being learned (`produce`). Nothing
   here asks the model or draws: this is what is asked, where its words stand
   in what came back, and what an answer proposes. */

import { meaningList } from "./card.js";
import { aheadOf, cardId, inLearning, readyOf, waysOf } from "./review.js";
import { formsOf, knownIn, ownMeaningsFirst } from "./memory.js";
import { withoutArticle } from "./languages/index.js";
import { EXTRA, STORY, dayOf, isNew } from "./schedule.js";
import { toTokens } from "./text.js";
import { PRACTICE_SENTENCES, PRACTICE_SENTENCES_LEAST, PRACTICE_SENTENCES_MOST } from "./settings.js";
import { isFunctionWord } from "./vocabulary.js";
import { placeUnits } from "./glance.js";
import { unitsFromLinks } from "./parse/glance.js";

/* How many sentences a story has, as the reader set it on the start page
   (author 2026-11-18, exactly so many since 2026-11-23;
   `learn.practiceSentences`, settings.js), and between which bounds. */
export { PRACTICE_SENTENCES, PRACTICE_SENTENCES_LEAST, PRACTICE_SENTENCES_MOST };

/* How many cards a story of `most` sentences holds: as many as fill it,
   at one or two words to a sentence (storyLength). */
export const storyCardsFor = (most = PRACTICE_SENTENCES) => Math.max(1, Math.round((most - 1) / 0.7));

/* The cards the next story holds: what the queue asks now, in its order,
   as many as a story of `most` sentences holds — steps still minutes away
   only where nothing else is left. `skip` leaves out cards left for the
   cards. */
export function storyCards(queue, { now = Date.now(), skip = [], most = PRACTICE_SENTENCES } = {}) {
  const free = (list) => list.filter((item) => !skip.includes(cardId(item.entry, item.way)));
  const ready = free(readyOf(queue, now));
  return (ready.length ? ready : free(aheadOf(queue, now))).slice(0, storyCardsFor(most));
}

export const itemIds = (items) => (items || []).map((item) => cardId(item.entry, item.way));

/* About how many sentences so many words fill: one or two words to a
   sentence, `most` at most — for the start page's hint. */
export const storyLength = (count, most = PRACTICE_SENTENCES) =>
  (count <= 2 ? Math.min(most, count) : Math.min(most, Math.round(count * 0.7) + 1));

/* How many further words are offered beside those ready: as many as the
   story still needs; with a wish the whole store up to FURTHER_MOST, every
   kind (words answered today too), for the model to take only those that
   fit it — the wish before the likeliest forgotten (author 2026-11-23:
   asked for "Tiere", a story got the two words answered longest ago and
   neither the bear nor the snail). */
const FURTHER_MOST = 24;

/* Where a language's reviews are at 0 it is quiet: a card in a step of
   minutes is picked by no story (author 2026-12-04). */
const inStep = (card, rules) => rules.reviewsPerDay === 0 && !!card && !isNew(card) && card.status !== "review";

/* The mark a word's answer in a story carries in its card's log: every
   one is told apart from a card's (schedule.js), a further word's also
   from a word of the day's queue. */
export const answerMark = (item) => (item.extra ? EXTRA : STORY);

/* The further words a story of `most` sentences may take, beside `ready`
   (storyCards'): each `{ entry, way, ways, extra: true }`, `ways` the ways
   it may be asked in a sentence. Not a word in today's queue or in
   `skip`; a word whose learning is off never. Words learned before come
   first, the furthest through the time to their next review first (an
   overdue one past 1) — the likeliest forgotten — then the words never
   asked, in the order they came — only as many as the day's new cards
   leave (`queue.newLeft`), since each begins a card and its reviews of the
   weeks after (author 2026-11-26) — and last, where these do not fill the
   story, words answered today, the way they were asked, the longest ago
   first: a story with none of the reader's words lost its language for a
   German reader (run 119). With a wish, all of them in that order, up to
   FURTHER_MOST, words never asked beyond the day's share too: the reader
   asked for the topic, and those begun count against the share all the
   same (review.js). */
/* How far a card is through the time to its next review: 0 just
   answered, 1 due. */
function throughOf(card, now) {
  return (now - card.last) / Math.max(1, card.due - card.last);
}

function furthest(ways, cards, now) {
  return ways.reduce((best, one) => (throughOf(cards[one], now) > throughOf(cards[best], now) ? one : best));
}

/* A word the story used of its own accord is asked only once half the
   time to its next review has gone by: a small word in nearly every
   story would otherwise be asked nearly every day, each early answer
   moving it on only a little. */
export const SPOT_THROUGH = 0.5;

export function furtherWords(memory, language, { queue, ready = [], now = Date.now(), rules = {}, skip = [], most = PRACTICE_SENTENCES, wish = false } = {}) {
  const need = storyCardsFor(most) - ready.length;
  if (need <= 0) return [];
  const today = dayOf(now);
  const queued = new Set([...queue.learning, ...queue.due, ...queue.fresh, ...ready].map((item) => `${item.entry.language}\u0000${item.entry.word}`));
  const learned = [];
  const fresh = [];
  const again = [];
  for (const entry of Object.values(memory.words)) {
    if (entry.language !== language || !inLearning(entry)) continue;
    if (queued.has(`${entry.language}\u0000${entry.word}`)) continue;
    const cards = entry.cards || {};
    const ways = waysOf(entry, rules.direction || "both").filter((way) => !skip.includes(cardId(entry, way)) && !inStep(cards[way], rules));
    const todays = ways.filter((way) => cards[way]?.last && dayOf(cards[way].last) === today);
    if (todays.length) {
      const way = todays.reduce((best, one) => (cards[one].last < cards[best].last ? one : best));
      again.push({ entry, way, ways: [way], extra: true, last: cards[way].last });
      continue;
    }
    const asked = ways.filter((way) => !isNew(cards[way]));
    if (asked.length) {
      const way = furthest(asked, cards, now);
      learned.push({ entry, way, ways: asked, extra: true, through: throughOf(cards[way], now) });
    } else if (ways.includes("recognize")) {
      fresh.push({ entry, way: "recognize", ways: ["recognize"], extra: true });
    }
  }
  learned.sort((a, b) => b.through - a.through);
  fresh.sort((a, b) => (a.entry.added || 0) - (b.entry.added || 0));
  again.sort((a, b) => a.last - b.last);
  const begun = wish ? fresh : fresh.slice(0, queue.newLeft ?? 0);
  const first = [...learned, ...begun].slice(0, need);
  const offered = wish
    ? [...learned, ...begun, ...again].slice(0, FURTHER_MOST)
    : [...first, ...again.slice(0, Math.max(0, need - first.length))];
  return offered.map(({ entry, way, ways, extra }) => ({ entry, way, ways, extra }));
}

/* Which way a sentence of a story is asked: the way its cards are due,
   never the other (author 2026-11-19: held to what is due, a card due to
   be understood is never written). A sentence holding cards due both ways
   is written, for the cards due to be written; those due to be understood
   are not asked in it and count as left out (`sentenceOf`). A further
   word, due no way, follows the sentence's cards; a sentence of further
   words alone is written where one of them may be. A sentence with no
   word is understood. */
export function sentenceWay(items) {
  /* A word found in the sentence unasked (withSpotted) follows the words
     the story was given; it decides only where there are none. */
  const given = items.filter((item) => !item.spotted);
  const deciding = given.length ? given : items;
  const due = deciding.filter((item) => !item.extra);
  if (due.length) return due.some((item) => item.way === "produce") ? "produce" : "recognize";
  return deciding.some((item) => (item.ways || [item.way]).includes("produce")) ? "produce" : "recognize";
}

/* A sentence as it is asked: its way, and only the words asked that way —
   `items` the cards of `one.words`, in the same order; a further word
   takes the sentence's way where it may be asked so. */
export function sentenceOf(one, items) {
  const way = sentenceWay(items);
  const fits = (item) => (item.extra ? (item.ways || [item.way]).includes(way) : item.way === way);
  const keep = items.map((item, index) => (fits(item) ? index : -1)).filter((index) => index >= 0);
  return {
    way,
    items: keep.map((index) => (items[index].way === way ? items[index] : { ...items[index], way })),
    one: { ...one, words: keep.map((index) => one.words[index]) },
  };
}

/* A word as the question names it: the word as its card has it, and its
   senses without their notes — every one, so that the story uses one the
   reader learns — none where they are written in
   another language than the reader's own (`reader`): a card kept from
   before the reader changed their first language. Meanings in another
   language beside a translation asked in the reader's made the cloud
   model write the sentence in the wrong one (run 102); the model finds the
   sense from the word alone, as for a word whose card has no meaning.
   Where its third language is the reader's own, those are its meanings
   (ownMeaningsFirst). */
export function practiceWord(entry, reader = "") {
  const card = entry ? ownMeaningsFirst(entry, reader) : entry;
  const written = card?.meaningLanguage || reader;
  const senses = written !== reader ? []
    : meaningList(card?.meanings).flatMap((line) => line.text.split(";")).map((one) => one.trim()).filter(Boolean);
  return { word: String(entry?.word || "").trim(), meaning: senses.join("; ") };
}

const LETTER = /[\p{L}\p{M}\p{N}]/u;
/* A word with case and accents set aside, for telling forms apart by shape. */
const plain = (value) => String(value || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const TOKEN = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}]+)*/gu;

/* Where `piece` stands in `text`, as `[start, end]`, or null: as written,
   as a word of its own where the script spaces its words. */
function exactly(text, piece) {
  const want = String(piece || "").trim().toLowerCase();
  if (!want) return null;
  const low = text.toLowerCase();
  if (low.length !== text.length) return null;
  const bounded = !UNSPACED.test(want);
  for (let at = low.indexOf(want); at !== -1; at = low.indexOf(want, at + 1)) {
    const end = at + want.length;
    if (bounded && LETTER.test(want[0]) && LETTER.test(text[at - 1] || "")) continue;
    if (bounded && LETTER.test(want[want.length - 1]) && LETTER.test(text[end] || "")) continue;
    return [at, end];
  }
  return null;
}

const shared = (a, b) => {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
  return n;
};

/* The word of `text` that begins most like one of `words` — another form of
   it, told by shape alone: a start shared over at least half the shorter
   word and over three letters (four where both are longer than five). Of each of `words`
   only its longest word is looked for, so that an article finds nothing.
   Or null. */
function nearest(text, words) {
  /* The longest; of two as long, the later — an article comes first. */
  const wanted = words.map((one) => (plain(one).match(TOKEN) || [])
    .reduce((best, token) => ([...token].length >= [...(best || "")].length ? token : best), ""))
    .filter((one) => one && [...one].length >= 3);
  let best = null;
  for (const found of text.matchAll(TOKEN)) {
    const token = plain(found[0]);
    for (const one of wanted) {
      const length = shared([...token], [...one]);
      const shorter = Math.min([...token].length, [...one].length);
      if (length < (shorter > 5 ? 4 : 3) || length < shorter / 2) continue;
      if (!best || length > best.length) best = { length, at: [found.index, found.index + found[0].length] };
    }
  }
  return best?.at || null;
}

/* `piece` inside a longer word — a word with a particle grown onto its
   front, a compound — as the whole word it stands in. Only for a piece of
   four letters or more. */
function within(text, piece) {
  const want = String(piece || "").trim().toLowerCase();
  if ([...want].length < 4 || /\s/.test(want)) return null;
  const at = text.toLowerCase().indexOf(want);
  if (at < 0 || text.toLowerCase().length !== text.length) return null;
  let [start, end] = [at, at + want.length];
  while (start > 0 && LETTER.test(text[start - 1])) start -= 1;
  while (end < text.length && LETTER.test(text[end])) end += 1;
  return [start, end];
}

/* Where a word stands: as the model wrote it, else each of its words alone
   (the longest first), else inside a longer word, else the word most like
   it or like `others`. */
export function placeOf(text, piece, others = []) {
  const line = String(text || "");
  const found = exactly(line, piece);
  if (found) return found;
  const inside = within(line, piece);
  if (inside) return inside;
  const parts = (String(piece || "").match(TOKEN) || []).sort((a, b) => b.length - a.length);
  for (const part of parts.length > 1 ? parts : []) {
    const one = exactly(line, part);
    if (one && [...part].length >= 3) return one;
  }
  return nearest(line, [piece, ...others]);
}

/* Whether the reader's sentence holds the word's form but for its accents
   — missing, or the wrong ones: a slip of the keyboard, not of memory
   (author 2026-11-29: the word was recalled, and a "hard" would only
   shorten its next interval). */
export const heldButAccents = (attempt, form) => !!String(form || "").trim() && !!exactly(plain(attempt), plain(form));

/* Whether the reader's sentence holds the word's form together with its
   neighbour in the solution — the word before it, or after it where none
   stands before — but for accents: so a wrong article or ending around a
   form written right ("la cajón" for "el cajón") is not taken for right.
   A form the solution does not hold, or one with no neighbour, is looked
   for alone. */
export function heldAsInSolution(attempt, form, solution) {
  const line = plain(solution);
  const at = exactly(line, plain(form));
  if (!at) return heldButAccents(attempt, form);
  const tokens = [...line.matchAll(TOKEN)].map((found) => [found.index, found.index + found[0].length]);
  const before = tokens.filter(([, end]) => end <= at[0]).pop();
  const after = tokens.find(([start]) => start >= at[1]);
  const [start, end] = before ? [before[0], at[1]] : after ? [at[0], after[1]] : at;
  const words = (value) => (value.match(TOKEN) || []).join(" ");
  return !!exactly(words(plain(attempt)), words(line.slice(start, end)));
}

/* A verdict where the model gave none for a word: by whether the reader's
   sentence holds the word's form as written, or but for its accents
   ("right"), a word like it ("form") or neither ("missing"). Shape alone —
   the reader's tap decides. */
export function verdictByShape(attempt, form, word = "") {
  const line = String(attempt || "");
  if (exactly(line, form) || heldButAccents(line, form)) return "right";
  return nearest(line, [form, word]) ? "form" : "missing";
}

/* The reader's own version as shown under its answer: where each
   practised word stands in it. Fewer marks rather than a wrong one (author
   2026-11-29): a practised word is marked only as the solution has it or,
   written, where a word plainly like it stands; a synonym or another order
   is no mistake to point at. What else is wrong in it, the feedback says
   and marks (`feedbackMarks`; author 2026-12-01: the words nearly the
   solution's, faintly waved by shape, went with it). `words` are a task's
   (`form`, `counterpart`, `meaning`); each place a `[start, end]` or null. */
export function yoursMarked(attempt, { words = [], way = "produce" } = {}) {
  const line = String(attempt || "");
  return words.map((one) => {
    if (way === "produce") return exactly(line, one.form) || nearest(line, [one.form, one.word]);
    const senses = String(one.meaning || "").split(";").map((sense) => sense.trim()).filter(Boolean);
    return exactly(line, one.counterpart) || senses.map((sense) => exactly(line, sense)).find(Boolean) || null;
  });
}

/* The words of the reader's version the feedback corrects, to be marked
   in it (author 2026-12-01): each mistake comes as "their words" →
   "corrected", and what stands left of an arrow is looked for in the
   version as it was written, letter case aside. A quote not found there is
   no mark — fewer marks rather than a wrong one; a part already marked as a
   practised word is left to that mark. `[start, end]` each. */
const QUOTED_BEFORE_ARROW = /["„“”«»‚‘’'‹›]([^"„“”«»‹›]+?)["“”«»‘’'‹›]\s*→/g;

export function feedbackMarks(attempt, lines = [], taken = []) {
  const line = String(attempt || "");
  const lower = line.toLowerCase();
  const marks = [];
  for (const said of lines || []) {
    /* Quoted, or — where a model left the quotation marks off — what
       opens the line up to its arrow. */
    const quoted = [...String(said).matchAll(QUOTED_BEFORE_ARROW)].map((found) => found[1]);
    const bare = quoted.length ? [] : [String(said).match(/^([^→:"„“”«»]{1,80}?)\s*→/)?.[1]].filter(Boolean);
    for (const quote of [...quoted, ...bare]) {
      const words = quote.trim().toLowerCase();
      if (!words) continue;
      const start = lower.indexOf(words);
      if (start < 0) continue;
      for (const piece of without([start, start + words.length], taken.filter(Boolean))) {
        if (/\p{L}/u.test(line.slice(piece[0], piece[1])) && !marks.some((one) => overlaps(one, piece))) marks.push(trimmed(line, piece));
      }
    }
  }
  return marks;
}

/* A range with the parts other ranges cover taken out. */
function without(range, others) {
  let pieces = [range];
  for (const other of others) {
    pieces = pieces.flatMap((piece) => (overlaps(piece, other)
      ? [[piece[0], other[0]], [other[1], piece[1]]].filter(([a, b]) => b > a)
      : [piece]));
  }
  return pieces;
}

/* A range without the spaces at its ends. */
function trimmed(line, [start, end]) {
  while (start < end && /\s/.test(line[start])) start += 1;
  while (end > start && /\s/.test(line[end - 1])) end -= 1;
  return [start, end];
}

const overlaps = (a, b) => !!a && !!b && a[0] < b[1] && b[0] < a[1];

/* A story's sentences once their words are found: each sentence and its
   translation, and the given words it holds — each with its place in both,
   and the form it takes in the sentence. A word stands in one sentence: the
   first that names it and holds it on both sides. A sentence holding none
   of them stays, for the story. `blocks` are parsePracticeStory's, `words`
   practiceWord's, in the order the question gave them. */
export function storySentences(blocks, words) {
  const used = new Set();
  /* A sentence written twice stands once: a model now and then wrote the
     story over again in one answer. */
  const seen = new Set();
  blocks = blocks.filter(({ sentence }) => {
    const key = sentence.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return blocks.map(({ sentence, translation, words: lines }) => {
    const found = [];
    for (const line of lines) {
      /* A line put to the wrong word — numbered by the model's own count
         rather than the list's (run 160), or simply wrong — goes to the
         word its form is plainly a form of, where its own word is not; to
         none where that word stands elsewhere already. A form like no given
         word's stays with its own: an irregular one ("fui" for "ir"). */
      const shapes = (at) => !!words[at] && !!(placeOf(line.form, words[at].word) || placeOf(line.counterpart, words[at].word));
      const others = shapes(line.index) ? [] : words.flatMap((_, at) => (at !== line.index && shapes(at) ? [at] : []));
      const free = others.find((at) => !used.has(at));
      if (others.length && free === undefined) continue;
      const index = free ?? line.index;
      const one = words[index];
      if (!one || used.has(index)) continue;
      /* A line written the other way round — the translation's words first
         — turned back. */
      const turned = !exactly(sentence, line.form) && exactly(sentence, line.counterpart) && !exactly(translation, line.counterpart);
      const [form, counterpart] = turned ? [line.counterpart, line.form] : [line.form, line.counterpart];
      const at = placeOf(sentence, form || one.word, [one.word]);
      const meant = placeOf(translation, counterpart || one.meaning, String(one.meaning || "").split(/[;,]/));
      if (!at || !meant || found.some((other) => overlaps(other.at, at) || overlaps(other.meant, meant))) continue;
      used.add(index);
      found.push({ ...one, index, at, meant, form: sentence.slice(...at), counterpart: translation.slice(...meant) });
    }
    return { sentence, translation, words: found };
  });
}

/* The words a story may use of its own accord and still have asked
   (author 2026-11-29: a word of the vocabulary standing in a sentence
   unmarked): the day's cards not in the story, as the queue has them, and
   the words being learned that were asked before, as further words are —
   never one not yet begun, which would pass the day's new cards by, nor
   one answered today, nor one less than SPOT_THROUGH through the time
   to its next review (author 2026-12-11). Each
   `{ entry, way, ways, extra }` as storyCards' and furtherWords' are;
   none whose card is in `skip`. */
export function spottableWords(memory, language, { queue, rules = {}, skip = [], now = Date.now() } = {}) {
  const today = dayOf(now);
  const queued = new Map();
  for (const item of [...queue.learning, ...queue.due, ...queue.fresh]) {
    if (item.entry.language !== language || skip.includes(cardId(item.entry, item.way))) continue;
    if (!queued.has(item.entry.word)) queued.set(item.entry.word, item);
  }
  const found = [];
  for (const entry of Object.values(memory.words)) {
    if (entry.language !== language || !inLearning(entry)) continue;
    if (queued.has(entry.word)) {
      found.push(queued.get(entry.word));
      continue;
    }
    const cards = entry.cards || {};
    /* A word answered today is not asked again, nor the other way: the
       siblings' rule, and the day's reviews counted right. */
    if (Object.values(cards).some((card) => card?.last && dayOf(card.last) === today)) continue;
    const ways = waysOf(entry, rules.direction || "both").filter((way) => !isNew(cards[way]) && !skip.includes(cardId(entry, way)) && !inStep(cards[way], rules) && throughOf(cards[way], now) >= SPOT_THROUGH);
    if (ways.length) found.push({ entry, way: furthest(ways, cards, now), ways, extra: true });
  }
  return found;
}

/* Where one of a word's meanings stands in a translation, or null: as
   written, inside a longer word, by one of its words, or — for a word of
   five letters or more — by the form most like it. Stricter than placeOf:
   a word the model used on its own is asked only in a sense its card
   has. */
export function senseIn(translation, meaning, reader) {
  const senses = String(meaning || "").split(/[;,]/).map((one) => withoutArticle(reader, one.trim())).filter((one) => one.length > 1);
  for (const sense of senses) {
    const found = exactly(translation, sense) || within(translation, sense);
    if (found) return found;
  }
  for (const sense of senses) {
    const words = (sense.match(TOKEN) || []).filter((one) => [...one].length >= 4).sort((a, b) => b.length - a.length);
    for (const word of words) {
      const found = exactly(translation, word);
      if (found) return found;
    }
  }
  const long = senses.filter((one) => !/\s/.test(one) && [...one].length >= 5);
  return long.length ? nearest(translation, long) : null;
}

/* Where a meaning of a card stands in a translation, as senseIn finds it,
   at a place that reaches into one of its stretches `ranges` (`{ start, end
   }`): what a word became, so that a meaning standing twice is found where
   the word went, and one of several words whole though the aligner cut it
   apart. `{ start, end }` in the translation; null where none does. */
function senseAmong(translation, ranges, meaning, reader) {
  for (let from = 0; ranges.length && from < translation.length;) {
    const found = senseIn(translation.slice(from), meaning, reader);
    if (!found || found[1] <= found[0]) return null;
    const at = { start: from + found[0], end: from + found[1] };
    if (ranges.some((range) => range.start < at.end && range.end > at.start)) return at;
    from = at.end;
  }
  return null;
}

/* Where a card's meaning stands in what its word became, as the word
   aligner cut them: one rule for a word left out of a reading (gap.js)
   and a word a story uses unasked (author 2026-12-21). `units` are the
   aligner's, `learnedOf(unit)` and `becameOf(unit)` their ranges in the
   language learned and in the translation, `at` the word's place in the
   former. `{ around, meant }`: the units round the word, and the meaning
   found in what they became (senseAmong), or null. */
export function meantWhereItWent(units, at, { learnedOf, becameOf, translation, meaning, reader }) {
  const around = units.filter((unit) => learnedOf(unit).some((range) => range.start < at.end && range.end > at.start));
  return { around, meant: around.length ? senseAmong(translation, around.flatMap(becameOf), meaning, reader) : null };
}

/* A story's sentences with the words of the vocabulary they hold unasked
   added to them, found by the forms the list knows (as a reading finds
   them) and kept only where a meaning of the card stands in the
   translation; `items` the story's, `spottable` spottableWords'. Where a
   sentence carries the word aligner's answer (`links`), the meaning is
   looked for only in what the word became (author 2026-12-21: "con",
   "mit, bei", was asked against a "bei" elsewhere in the sentence, while
   "con qué frecuencia" became "wie häufig"); none where the aligner has no
   unit there. Each word stands once in the story and never over another word's
   place. `{ sentences, items }`, the items with the words found after
   them. */
export function withSpotted(sentences, items, spottable, { language, reader }) {
  /* A word the story placed is not looked for again; one it was given
     and used without saying so is, under its own number. */
  const taken = new Set(sentences.flatMap((one) => one.words.map((word) => items[word.index]?.entry.word)).filter(Boolean));
  const offered = new Map(items.map((item, index) => [item.entry.word, index]));
  const byForm = new Map();
  for (const item of [...items, ...spottable.filter((one) => !offered.has(one.entry.word))]) {
    if (taken.has(item.entry.word)) continue;
    for (const form of formsOf(item.entry)) if (!byForm.has(form)) byForm.set(form, item);
  }
  if (!byForm.size) return { sentences, items };
  const entries = new Map([...byForm].map(([form, item]) => [form, item.entry]));
  const all = [...items];
  const marked = sentences.map((one) => {
    const words = [...one.words];
    const units = one.links ? unitsFromLinks(one.sentence, one.translation, linksOf(one), [language, reader], null, { fill: true }) || [] : null;
    const meantOf = (at, meaning) => {
      if (!units) return senseIn(one.translation, meaning, reader);
      const { meant } = meantWhereItWent(units, { start: at[0], end: at[1] }, {
        learnedOf: (unit) => unit.parts || [unit], becameOf: (unit) => unit.to, translation: one.translation, meaning, reader,
      });
      return meant && [meant.start, meant.end];
    };
    for (const form of knownIn(entries, one.sentence, "", language)) {
      const item = byForm.get(form);
      if (!item || taken.has(item.entry.word)) continue;
      const named = practiceWord(item.entry, reader);
      const at = placeOf(one.sentence, form, [named.word]);
      const meant = at && meantOf(at, named.meaning);
      if (!at || !meant || words.some((other) => overlaps(other.at, at) || overlaps(other.meant, meant))) continue;
      taken.add(item.entry.word);
      const index = offered.has(item.entry.word) ? offered.get(item.entry.word) : all.length;
      words.push({ ...named, index, at, meant, form: one.sentence.slice(...at), counterpart: one.translation.slice(...meant) });
      if (index === all.length) all.push({ ...item, spotted: true });
    }
    return words.length === one.words.length ? one : { ...one, words };
  });
  return { sentences: marked, items: all };
}

/* A line cut into what is marked and what is not: `[{ text, mark }]`, the
   mark a word's index or -1. */
export function markedParts(line, places) {
  const marks = places.map((at, index) => (at ? { at, index } : null)).filter(Boolean).sort((a, b) => a.at[0] - b.at[0]);
  const parts = [];
  let from = 0;
  for (const { at, index } of marks) {
    if (at[0] < from) continue;
    if (at[0] > from) parts.push({ text: line.slice(from, at[0]), mark: -1 });
    parts.push({ text: line.slice(at[0], at[1]), mark: index });
    from = at[1];
  }
  if (from < line.length) parts.push({ text: line.slice(from), mark: -1 });
  return parts;
}

/* What a hint gives away the start of: the words that render the word
   learned, without the small words the language's pack names in front of
   them — a preposition fused with its article ("Im Dorf" for "el pueblo")
   gave away the "I" of a word the reader did not have to find (the
   author's round). One word is always left, and a small word the word
   itself begins with stays: "a menudo" is given away from its "a". */
export function hintForm(form, code, word = "") {
  const words = toTokens(String(form || "")).filter((token) => token.isWord);
  const own = toTokens(String(word || "")).find((token) => token.isWord)?.text.toLowerCase() || "";
  let first = 0;
  while (first < words.length - 1 && words[first].text.toLowerCase() !== own && isFunctionWord(words[first].text, [code])) first += 1;
  return words.length ? String(form).slice(words[first].start).trim() : String(form || "");
}

/* A sentence's links as the aligner answered them: the pairs alone, or
   with the best word of each (platform/aligner.js). */
const linksOf = (one) => (Array.isArray(one.links) ? one.links : one.links?.links || []);

/* The story as one text a language, its sentences side by side, and where
   each begins: what the end of a round shows, and what the hover is worked
   out on. */
export function storyText(lines) {
  const starts = [];
  let text = "";
  for (const line of lines) {
    if (text) text += " ";
    starts.push(text.length);
    text += line;
  }
  return { text, starts };
}

/* The hover over a story or a sentence and its other side, as the reading
   window has it (glance-view.js): the two texts as panels — the language
   learned first, the reader's own second — and, where the word aligner
   answered every sentence (`links`), which words became which. */
export function storyGlance(pairs, codes) {
  const source = storyText(pairs.map((one) => one.sentence));
  const target = storyText(pairs.map((one) => one.translation));
  const panels = [{ text: source.text, code: codes[0] }, { text: target.text, code: codes[1] }];
  if (!pairs.length || pairs.some((one) => !one.links)) return { panels, glance: null, links: null };
  const sentences = pairs.map((one, index) => {
    const pair = {
      start: source.starts[index],
      end: source.starts[index] + one.sentence.length,
      to: { start: target.starts[index], end: target.starts[index] + one.translation.length },
    };
    const units = unitsFromLinks(one.sentence, one.translation, linksOf(one), codes, null, { fill: true });
    return { ...pair, second: null, status: "done", units: units ? placeUnits(pair, units, null) : null };
  });
  /* The links themselves too, as a reading keeps them (run.js): where a
     picked stretch went is worked out from them as there (rangesAcross). */
  const links = {
    panels: [1],
    codes,
    sentences: sentences.map((sentence, index) => ({
      start: sentence.start, end: sentence.end, to: sentence.to, second: null, links: [linksOf(pairs[index])],
    })),
  };
  return { panels, glance: { panels: [1], reader: 1, sentences, by: "aligner" }, links };
}

/* The start of a word given away, a letter more each time: never the whole
   word. */
export function hintOf(form, given) {
  const letters = [...String(form || "")];
  const shown = Math.min(given, Math.max(1, letters.length - 1));
  return shown > 0 ? `${letters.slice(0, shown).join("")}…` : "";
}

/* What an answer proposes for one word, the three answers' grades: as the
   model judged the reader's own version — the word right, in a wrong form
   or only near, not there — and at most "with difficulty" where its start
   was given away. Nothing (0) where the reader wrote nothing: then the
   reader chooses, every word, or "known" would be pressed by habit
   (author 2026-11-17). */
const BY_VERDICT = { right: 3, form: 2, missing: 1 };
export function suggestedGrade({ verdict = "", hints = 0 } = {}) {
  const grade = BY_VERDICT[verdict] || 0;
  return grade && hints > 0 ? Math.min(grade, 2) : grade;
}

