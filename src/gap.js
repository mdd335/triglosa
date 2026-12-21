/* A word left out of a reading's translation for the reader to recall
   (author 2026-12-15): where the reader's own language stands beside a
   translation into a language being learned — as the other translation,
   or as the original (author 2026-12-16) — that translation may hide one
   word being learned in its language, recalled into it; and where the
   text is in a language being learned, the reader's own translation may
   hide what a word of it became, recalled from it (author 2026-12-16).
   Seen at a tap and answered as in the reviews. Off until turned on in
   the learning settings. How often the window offers one is its own
   business (app.js): this file says which word, where.

   Which word is the practice sentences' own question (practice.js): a
   word of the vocabulary standing in a sentence unasked — due, or half
   the time to its next review gone by, not answered today
   (spottableWords) — found by the forms the vocabulary knows and kept only
   where one of its card's meanings stands in the reader's own sentence
   beside it (withSpotted). The sentences are paired as the reading pairs
   them for its aligner; once the aligner answered, the word is cut as it
   cuts it (gapByAligner). In a dictionary entry, a whole line of it
   (entryGap). Never a word that cannot be answered from a reading that
   way (answerableInReading). Pure: no DOM, no model, no shell. */

import { meantWhereItWent, practiceWord, senseIn, spottableWords, withSpotted } from "./practice.js";
import { answerableInReading } from "./review.js";
import { folded, formsOf } from "./memory.js";
import { dayOf } from "./schedule.js";
import { toTokens } from "./text.js";
import { isFunctionWord } from "./vocabulary.js";

/* Into the language learned, where the word is covered in it; from it,
   where its meaning is covered in the reader's own language. */
const INTO = "produce";
const FROM = "recognize";

/* Fewer words than this in the panel, and a word covered hides too much
   of what was asked for (author 2026-12-16). */
export const GAP_MIN_WORDS = 6;

/* The one word left out of a reading's panel `panel` (heldPanels), or
   null: `{ panel, at, answer, meaning, reader, word, language, way, asked,
   forms }` — the panel it is left out of and where, what answers it in the
   other panel of the pair (the card's meaning in the reader's sentence, or
   the word in the sentence learned), the card's meanings as named and the
   reader's language they are in, the card's word and language, the way it is
   answered, whether the panel is one asked for (gapAbout) and the card's
   forms — as found,
   before the aligner cuts it (gapByAligner). Worked out as soon as the
   translations stand, so that the word is never seen before it is
   covered: `pairs` is how the reading pairs its sentences (`{ own, other,
   sentences: [{ own, other }] }`: the reader's panel, the panel in the
   language learned — `panel` itself, or the original where `panel` is
   the reader's own — and each sentence's place in both, run.js,
   gapPairs), `tagged` the words of the
   panel in the language learned with their base forms where the device's
   tagger gave them, so that a form never met ("sucios" of "sucio") is
   found too. `queue` is the reviews' queue of that language (review.js,
   queueOf), `rules` its learning rules; `resting` words of it not to be
   left out. */
export function readingGap(state, memory, { reader, panel, pairs, tagged = [], queue, rules, resting = [], now = Date.now() }) {
  if (!pairs || !memory || state?.short || !gapPanels(state, reader).includes(panel)) return null;
  const { own, other } = pairs;
  if (state.panels[own]?.code !== reader || other !== learnedPanel(state, reader, panel)) return null;
  const { language, way, asked } = gapAbout(state, reader, panel);
  const texts = state.panels.map((one) => one.text || "");
  if (wordsIn(texts[panel]) < GAP_MIN_WORDS) return null;
  const spottable = gapWords(memory, language, { queue, rules, resting, way, now })
    .map((item) => ({ ...withFormsMet(item.entry, tagged, texts[other], language), way, ways: [way] }));
  if (!spottable.length) return null;
  const sentences = pairs.sentences.filter((one) => one.own && one.other);
  const spotted = withSpotted(
    sentences.map((one) => ({ sentence: texts[other].slice(one.other.start, one.other.end),
                              translation: texts[own].slice(one.own.start, one.own.end), words: [] })),
    [], spottable, { language, reader },
  );
  const index = spotted.sentences.findIndex((one) => one.words.length);
  if (index === -1) return null;
  const [found] = spotted.sentences[index].words;
  const inOwn = panel === own;
  const placed = (side, [from, to]) => {
    const { start } = sentences[index][side];
    return { start: start + from, end: start + to };
  };
  const { entry } = spotted.items[found.index];
  return {
    panel,
    at: inOwn ? placed("own", found.meant) : placed("other", found.at),
    answer: { panel: inOwn ? other : own, ...(inOwn ? placed("other", found.at) : placed("own", found.meant)) },
    meaning: found.meaning,
    reader,
    word: entry.word,
    language,
    way,
    asked,
    forms: formsOf(entry),
  };
}

/* The words of a text, in any script. */
function wordsIn(text) {
  return toTokens(text).filter((token) => token.isWord).length;
}

/* The panels a word may be left out of, in order: the translations into
   a language neither the reader's nor the text's, where the reader's own
   language stands beside them — as a translation, or as the original
   (author 2026-12-16) — then, where the text is in another language, the
   reader's own translation (a reading only: in a dictionary entry it is
   what was looked up). The first of them with a word is chosen, never
   more. */
export function gapPanels(state, reader) {
  const original = state.panels[0]?.code;
  const own = state.panels.findIndex((one) => one.code === reader);
  if (own === -1) return [];
  const into = state.panels.flatMap((one, index) => (index > 0 && !!one.code && one.code !== reader && one.code !== original ? [index] : []));
  return own > 0 && !!original && !state.short ? [...into, own] : into;
}

/* The panels that wait while a word is looked for, in gapPanels' order:
   those with a word in their language that could be left out, but a
   panel asked for (gapAbout) only where `mayAsk`. All of them wait, as
   which one's text holds such a word is known only once the translations
   stand: the first that does is covered, the rest then shown (author
   2026-12-16: the other translation first, where it fits).
   `asking(language)` is what gapWords asks of a language besides its
   way: `{ queue, rules, resting }`. */
export function heldPanels(state, memory, reader, { asking, mayAsk = true }) {
  if (!memory) return [];
  return gapPanels(state, reader).filter((index) => {
    const { language, way, asked } = gapAbout(state, reader, index);
    return (mayAsk || !asked) && gapWords(memory, language, { ...asking(language), way }).length > 0;
  });
}

/* The panel in the language learned beside a panel a word is left out of
   — itself, or the original where it is the reader's own. */
function learnedPanel(state, reader, panel) {
  return state.panels[panel]?.code === reader ? 0 : panel;
}

/* What every direction asks of a panel a word is left out of: the
   language learned, the way it is answered — recalled into the panel's
   language, or from the text's into the reader's own — and whether the
   panel is one the reader asked for, not one read along: the translation
   of their own text (a first translation), or their own translation of
   another — offered less often (app.js). */
function gapAbout(state, reader, panel) {
  const learned = learnedPanel(state, reader, panel);
  return {
    language: state.panels[learned]?.code,
    way: learned === panel ? INTO : FROM,
    asked: firstTranslation(state, reader) || state.panels[panel]?.code === reader,
  };
}

/* The language learned of a panel a word is left out of. */
export function gapLanguage(state, reader, panel) {
  return gapAbout(state, reader, panel).language;
}

/* Whether the reader's own language is the text's: the translation is
   then what was asked for, and in a dictionary entry its first and only
   lines are never left out. */
function firstTranslation(state, reader) {
  return !!reader && state.panels[0]?.code === reader;
}

/* A line of a dictionary entry left out (author 2026-12-15): in short
   mode a line of the other language's entry that is wholly a word being
   learned, about due, covered whole — as the card button takes the whole
   line, never part of it (`{ panel, line, … }`; a panel of one plain line
   is line 0). The first such line, or null. In a first translation the
   entry is what was looked up: never its first line nor its only one
   (author 2026-12-16). Only where a meaning of the card stands in the
   reader's own lines or in the line's note, as a reading keeps a word
   only where its meaning stands in the reader's sentence (author
   2026-12-20): a word meant in another sense stays. `panel` is one of
   heldPanels. */
export function entryGap(state, memory, { reader, panel, queue, rules, resting = [], now = Date.now() }) {
  if (!state?.short || !memory || !gapPanels(state, reader).includes(panel)) return null;
  const { status, alternatives, text } = state.panels[panel];
  const { language, way, asked } = gapAbout(state, reader, panel);
  const lines = status === "alternatives" ? alternatives.map((one) => one.text) : [text];
  const first = firstTranslation(state, reader);
  const notes = status === "alternatives" ? alternatives.map((one) => one.note || "") : [];
  const own = ownLines(state.panels.find((one) => one.code === reader));
  const words = gapWords(memory, language, { queue, rules, resting, way, now });
  for (const [line, said] of lines.entries()) {
    if (first && line === 0) continue;
    const found = words.find((item) => formsOf(item.entry).includes(folded(said || "", language))
      && !!senseIn([own, notes[line] || ""].join("\n"), practiceWord(item.entry, reader).meaning, reader));
    if (!found) continue;
    return { panel, line, word: found.entry.word, language, way, asked };
  }
  return null;
}

/* What a dictionary entry's panel says, its lines and their notes, one
   to a line. */
function ownLines(panel) {
  if (!panel) return "";
  if (panel.status !== "alternatives") return panel.text || "";
  return (panel.alternatives || []).flatMap((one) => [one.text || "", one.note || ""]).filter(Boolean).join("\n");
}

/* The words of a language that may be left out: those the practice
   sentences would ask unasked, that can be answered from a reading that
   way (into the language unless said), but those `resting` (words
   already left out today, app.js). None means a reading's panel need not
   wait for one. */
export function gapWords(memory, language, { queue, rules, resting = [], way = INTO, now = Date.now() }) {
  return spottableWords(memory, language, { queue, rules, now })
    .filter((item) => !resting.includes(item.entry.word) && answerableInReading(item.entry, rules, way, now));
}

/* An entry with the forms its word takes in this text added, where the
   tagger's base forms of a run of words are one of its own forms: what it
   is then found by in the sentence. The entry as it was where none is. */
function withFormsMet(entry, tagged, text, language) {
  if (!tagged?.length) return { entry };
  const bases = tagged.map((one) => folded(one.base || text.slice(one.start, one.end), language));
  const met = [];
  for (const form of formsOf(entry)) {
    const length = form.split(" ").length;
    for (let at = 0; at + length <= bases.length; at++) {
      if (bases.slice(at, at + length).join(" ") !== form) continue;
      const seen = folded(text.slice(tagged[at].start, tagged[at + length - 1].end), language);
      if (seen !== form && !met.includes(seen)) met.push(seen);
    }
  }
  return { entry: met.length ? { ...entry, forms: [...(entry.forms || []), ...met] } : entry };
}

/* The word left out as the aligner cut it (author 2026-12-15): the
   stretch that lights up with it under the pointer — the third panel's own
   units where the aligner made them, else the reading's — covered whole
   ("tendrá lugar", not "lugar"), its pieces apart in the text each
   (`also`). None where the aligner has no unit there: no gap then. The
   card's meaning is looked for only in what the word's stretch became in
   the reader's panel (author 2026-12-21: "con" of "mit, bei" stood in "con
   qué frecuencia", which became "wie häufig", while the "bei" found was
   another word of the sentence): none there, no gap. Leaving out the
   meaning, the stretch round the meaning found there is covered. None
   either where the card's word is not the stretch's own (withinStretch).
   The panel is the hover's second one or its
   first: the reader's own, or the first translation of the reader's own
   text. */
export function gapByAligner(gap, glance, texts) {
  if (!gap?.answer || !glance?.sentences || !glance.panels?.includes(gap.panel)) return null;
  const into = gap.way === INTO;
  const [learned, own] = into ? [gap.panel, gap.answer.panel] : [gap.answer.panel, gap.panel];
  const word = into ? gap.at : gap.answer;
  const all = (key) => glance.sentences.flatMap((one) => one[key] || []);
  const where = (units) => meantWhereItWent(units, word, {
    learnedOf: (unit) => rangesIn(unit, learned, glance), becameOf: (unit) => rangesIn(unit, own, glance),
    translation: texts[own] || "", meaning: gap.meaning, reader: gap.reader,
  });
  const third = learned === glance.panels[1] ? where(all("third")) : null;
  const { around, meant } = third?.around.length ? third : where(all("units"));
  if (!meant) return null;
  const units = into ? around : all("units").filter((unit) => rangesIn(unit, own, glance).some((range) => overlaps(range, meant)));
  if (!withinStretch(gap, word, units.flatMap((unit) => rangesIn(unit, learned, glance)), texts[learned] || "")) return null;
  const core = into ? gap.at : meant;
  const covered = joined([core, ...units.flatMap((unit) => rangesIn(unit, gap.panel, glance))], texts[gap.panel] || "");
  const main = covered.findIndex((range) => overlaps(range, core));
  const answer = into ? { panel: own, ...meant } : gap.answer;
  return { ...gap, at: covered[main], also: covered.filter((_, index) => index !== main), answer };
}

/* Whether the card's word is what a stretch in the language learned is
   about (author 2026-12-21): beside the word found, it holds only small
   words of that language ("el lugar", "sulla soglia"), or the rest of the
   card's own words ("tendrá lugar" for "tener lugar"), never another word
   of its own: "con qué frecuencia" is not about "con", nor "on the
   doorstep" about "on". Small words as the language's pack names them;
   without a pack every word counts. */
function withinStretch(gap, word, ranges, text) {
  const content = (piece) => toTokens(piece).filter((token) => token.isWord && !isFunctionWord(token.text, [gap.language])).length;
  const found = text.slice(word.start, word.end);
  const room = Math.max(0, content(gap.word) - content(found));
  const beside = joined(ranges, text).flatMap((range) => toTokens(text.slice(range.start, range.end))
    .filter((token) => token.isWord && !overlaps({ start: range.start + token.start, end: range.start + token.end }, word)));
  return beside.filter((token) => !isFunctionWord(token.text, [gap.language])).length <= room;
}

const overlaps = (a, b) => a.start < b.end && a.end > b.start;

/* Where a unit of the hover stands in a panel: in the original (panel
   0), in the hover's first panel, or in its second, the third panel's own
   units included (placeThird). */
function rangesIn(unit, panel, glance) {
  if (panel === 0) return unit.third ? unit.source || [] : unit.parts || [{ start: unit.start, end: unit.end }];
  if (panel === glance.panels?.[0]) return unit.to || [];
  if (panel === glance.panels?.[1]) return unit.third ? [{ start: unit.start, end: unit.end }] : unit.second?.to || [];
  return [];
}

/* What the window keeps of the words it left out (author 2026-12-16), in
   its memory only — lost when the app quits, which costs no more than a
   word left out once more: `{ day, words: [{ language, word }], askedAt,
   readings, askedIn }` — the readings counted (withReading) and the one a
   panel asked for last left a word out of. A word left out rests for the
   day, uncovered or not, answered or not; a panel asked for leaves one
   out at most every ASKED_GAP_SPACING, and never in two readings running
   (author 2026-12-16). */
export const ASKED_GAP_SPACING = 15 * 60000;

export function noGapsShown() {
  return { day: -1, words: [], askedAt: 0, readings: 0, askedIn: -2 };
}

/* Another reading begun. */
export function withReading(shown) {
  return { ...shown, readings: shown.readings + 1 };
}

export function withGapShown(shown, gap, now = Date.now()) {
  const day = dayOf(now);
  const words = shown.day === day ? shown.words : [];
  return {
    ...shown,
    day,
    words: [...words, { language: gap.language, word: gap.word }],
    askedAt: gap.asked ? now : shown.askedAt,
    askedIn: gap.asked ? shown.readings : shown.askedIn,
  };
}

/* The words of a language resting today. */
export function restingWords(shown, language, now = Date.now()) {
  return shown.day === dayOf(now) ? shown.words.filter((one) => one.language === language).map((one) => one.word) : [];
}

/* Whether a panel asked for may leave a word out now. */
export function askedGapDue(shown, now = Date.now()) {
  return (now - shown.askedAt >= ASKED_GAP_SPACING || now < shown.askedAt) && shown.readings - shown.askedIn >= 2;
}

/* The stretches a word left out covers in its panel: the word and its
   pieces apart, as gapByAligner cut it. None in a dictionary entry. */
export function gapRanges(gap) {
  return gap?.at ? [gap.at, ...(gap.also || [])] : [];
}

/* Ranges in order, those with nothing but spaces between them one. */
function joined(ranges, text) {
  const out = [];
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && (range.start <= last.end || /^\s*$/u.test(text.slice(last.end, range.start)))) last.end = Math.max(last.end, range.end);
    else out.push({ start: range.start, end: range.end });
  }
  return out;
}
