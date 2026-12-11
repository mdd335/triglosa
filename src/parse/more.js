/* Reading back the longer explanation of a picked word — one paragraph of
   plain text — and one more example sentence. What a model writes around
   them anyway — markdown emphasis, a heading, a bullet, a line break, the
   paragraph in quotation marks — is taken off rather than held against it. */

import { wordSet } from "../languages/index.js";
import { stripDiacritics } from "../text.js";

/* A colon, a dash or a field separator after the marker. */
const MARKER = /^\s*(?:EXAMPLE|BEISPIEL)\s*[:\-–|]\s*/i;
/* The same word wherever it stands: a model asked for a paragraph and then
   example lines writes all of it on one line — measured, 19 of 19 on a local
   model — and the marker is then the only thing saying where the paragraph
   ends. */
const ANYWHERE = /(?:^|\s)(?:EXAMPLE|BEISPIEL)\s*[:\-–|]\s*/i;

function clean(value) {
  return String(value || "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/(^|[\s(])\*(\S(?:.*?\S)?)\*(?=[\s).,;:!?]|$)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["“„«»](.*)["”“«»]$/s, "$1")
    .trim();
}

/* The lines a model's answer is made of, with what it wrapped them in taken
   off: a heading's hashes, a bullet, a fence. */
function linesOf(raw) {
  return String(raw || "")
    .replace(/```[a-z]*\n?/gi, "")
    /* The marker begins a line wherever a model put it. */
    .replace(new RegExp(ANYWHERE.source, "gi"), "\nEXAMPLE: ")
    .split(/\n+/)
    .map((line) => line
      .replace(/^\s*#{1,6}\s+/, "")
      .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
      /* Bold marks come off before the marker is looked for, or an example a
         model set in bold — `**EXAMPLE:**` — would read as a paragraph. */
      .replace(/\*\*/g, "")
      .trim())
    .filter(Boolean);
}

/* Which of two languages a line reads as, by the function words it carries.
   An example sentence is nine words at most and may carry only one of them,
   so the question is not which language is likelier in general but which of
   these two it is — and that is decided where one of them is touched and the
   other is not at all, or where one leads by two. A sentence carrying none of
   either reads as neither. Nothing here knows a word of any language: both
   lists come from the packs.

   A note is asked the same question with more to go on and a lower bar — see
   noteInTextLanguage in ask.js: between Spanish, Italian and Portuguese the
   function words are shared so widely ("una", "del", "o") that two words'
   lead left four notes in ten undecided, and the everyday words tell them
   apart. */
const DECISIVE = 2;
const wordsIn = (line) => stripDiacritics(String(line || "")).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const SENTENCE = { fields: ["functionWords", "auxiliaries", "conjunctions"], decisive: DECISIVE };

export function readsAs(line, a, b, { fields, decisive } = SENTENCE) {
  const found = wordsIn(line);
  const score = (code) => {
    const words = wordSet(code, ...fields);
    return found.reduce((n, word) => n + (words.has(word) ? 1 : 0), 0);
  };
  const first = score(a);
  const second = score(b);
  const wins = (mine, theirs) => (mine && !theirs) || mine - theirs >= decisive;
  if (wins(first, second)) return a;
  if (wins(second, first)) return b;
  return "";
}

/* An example written in the wrong language, put right where it can be and
   dropped where it cannot.

   The question says which language the sentence is in, and both models still
   write the reader's own under a term that is a name — "Terminal-Bench v2 ist
   viel zu schwer", with the same sentence again as its translation. The local
   model does it the other way round and fills the two fields in swapped
   order, which is an answer with its labels crossed rather than a wrong
   answer: those are simply turned back. Where only the sentence is in the
   reader's language there is nothing to turn, and an example in the language
   the reader already speaks teaches nothing, so it goes. */
export function rightWayRound(example, source, reader) {
  if (!example || !source || !reader || source === reader) return example;
  const of = (line) => readsAs(line, source, reader);
  if (of(example.sentence) !== reader && !readerWritten(example, source, reader)) return example;
  if (example.translation && of(example.translation) === source) {
    return { ...example, sentence: example.translation, translation: example.sentence };
  }
  return null;
}

/* A sentence in the reader's language with the term dropped into it —
   "Es war reine locura, so viel Geld auszugeben." under "la locura"
   (author 2026-11-22): the cloud model writes it for a term that fits a
   frame of the reader's own, the term the one word of the language asked
   for. Told by two function words or more that only the reader's language
   has, and more than only the term's has — one alone is no sign: Spanish
   "come" is an Italian function word — or by a translation that repeats
   most of the sentence's words. */
function readerWritten(example, source, reader) {
  const own = wordsIn(example.sentence);
  const mine = wordSet(source, ...SENTENCE.fields);
  const theirs = wordSet(reader, ...SENTENCE.fields);
  const only = (set, other) => own.filter((word) => set.has(word) && !other.has(word)).length;
  const readers = only(theirs, mine);
  if (readers >= 2 && readers > only(mine, theirs)) return true;
  const translated = new Set(wordsIn(example.translation));
  const shared = own.filter((word) => translated.has(word)).length;
  return shared >= 3 && shared * 2 > own.length;
}

/* One example: `EXAMPLE: <sentence>` and `TRANSLATION: <translation>`, on
   lines of their own. The local model leaves both labels off and writes the
   two lines bare (run 139): then the first line is the sentence and the
   second its translation. Null where no sentence stands. */
const TRANSLATION = /^\s*(?:TRANSLATION|ÜBERSETZUNG)\s*[:\-–|]\s*/i;

export function parseExample(raw) {
  const lines = linesOf(raw);
  const said = (label) => {
    const line = lines.find((one) => label.test(one));
    return line === undefined ? null : line.replace(label, "");
  };
  let sentence = said(MARKER);
  let translation = said(TRANSLATION);
  /* Both on one line: the marker swallows the line break after an empty
     sentence, and a model now and then writes them so. */
  const joined = sentence?.split(/(?:^|\s)(?:TRANSLATION|ÜBERSETZUNG)\s*[:\-–|]\s*/i);
  if (joined?.length > 1) [sentence, translation] = [joined[0], translation || joined.slice(1).join(" ")];
  if (sentence === null) {
    const bare = lines.filter((one) => !TRANSLATION.test(one));
    sentence = bare[0] || "";
    translation ??= bare[1] || "";
  }
  sentence = clean(sentence);
  translation = clean(translation || "");
  if (!/\p{L}/u.test(sentence)) return null;
  /* The translation written out as the sentence over again says nothing. */
  const bare = (value) => value.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
  if (bare(translation) === bare(sentence)) translation = "";
  return { sentence, translation };
}

/* The paragraph alone: an example line a model writes after it although
   none was asked for is taken off, not held against it. */
export function parseMore(raw) {
  const text = clean(linesOf(raw).filter((line) => !MARKER.test(line)).join(" "));
  return text ? { text } : null;
}
