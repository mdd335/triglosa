/* Up to three translations of one word, each with a short note.

   Used only in short mode, where a single word or phrase gets alternatives
   instead of one translation: which of three words to use is exactly what a
   dictionary is for, and picking one for the reader throws that away. */

import { cleanLine, stripQuotes } from "../text.js";
import { languagePack, withoutArticle } from "../languages/index.js";
import { saysNothing } from "../strings.js";

export const MAX_ALTERNATIVES = 3;

/* The most words a translation of up to three words runs to. An idiom's
   rendering reaches seven ("to have one's head in the clouds"); beyond this
   the line is a sentence about the word — a model saying it cannot translate
   it. */
const MOST_WORDS = 9;
const QUOTE = "[\"“”«»„‘’']";

/* The fields of the answer's shape (alternativesPrompt): either alone in
   its brackets is the shape written back, no translation and no note. */
const SHAPE = ["translation", "note"];


/* A dictionary writes its headwords in lower case, and the model writes them
   as though each began a sentence — "Pagar", "Caja" for a lookup of "pagar".
   Where the word that was looked up began with a small letter, so does every
   translation of it. Not where it began with a capital, which is where a
   name or a noun of a capitalising language was asked about; not in a script
   that has no capitals, where there is nothing to go by; not for a word
   written in capitals throughout, which is an abbreviation; and not in a
   target language that capitalises its nouns, where a capital may be the
   correct spelling and the pack is the only one who could say. Apple's
   translation of a word alone does the same as the model, and gets the same
   rule wherever it stands for a dictionary line (author 2026-11-05). */
export function asHeadword(text, input, target) {
  if (languagePack(target).capitalisesNouns) return text;
  const first = String(input || "").trim().charAt(0);
  if (!first || first === first.toUpperCase() || first !== first.toLowerCase()) return text;
  const lead = text.charAt(0);
  const next = text.charAt(1);
  if (next && next === next.toUpperCase() && next !== next.toLowerCase()) return text;
  return lead.toLowerCase() + text.slice(1);
}

/* Apple's word alone with a small first letter where the same reader's word
   found in a sentence has one — "Betrieben" is capitalised as a German noun,
   and that says nothing about "operated". Not in a language capitalising its
   nouns, where another word may well be one. */
export function casedLike(text, found, target) {
  if (!text || !found || languagePack(target).capitalisesNouns) return text;
  const first = found.charAt(0);
  if (first === first.toUpperCase() || first !== first.toLowerCase()) return text;
  const next = text.charAt(1);
  if (next && next === next.toUpperCase() && next !== next.toLowerCase()) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/* A note's length, and a model thinking aloud in it (run 161). The prompt
   asks for four words; Haiku writes up to ten and puts what sets a line
   apart first, so a note longer than six words keeps what stands before its
   first comma or semicolon, and goes where that is still longer. Not from
   five words on: that cut the cloud model's "in this sentence, a water
   source" to its first three. A question mark, an ellipsis, a spaced dash
   or a closing colon is a model deliberating ("… no, wait.", "Correct
   output:"): that note goes. Only the note — the line stays, the reader may
   have asked for anything, and a line plainly wrong tells them about their
   model (author 2026-12-03). Of the two measured models' 736 recorded
   notes it changed two. A script without spaces counts as one word and is
   never cut. */
const NOTE_MOST_WORDS = 6;
const THINKING = /[?？¿…]|\.\.|\s[—–]\s|[:：]\s*$/;
const words = (text) => text.split(/\s+/).filter(Boolean).length;

/* What stands before the first comma or semicolon outside brackets:
   "nehmen (take, grab), usual" keeps its bracket whole. */
function beforeFirstBreak(text) {
  let depth = 0;
  for (let at = 0; at < text.length; at++) {
    const one = text[at];
    if ("([（".includes(one)) depth++;
    else if (")]）".includes(one)) depth = Math.max(0, depth - 1);
    else if (!depth && ",;،，；".includes(one)) return text.slice(0, at).trim();
  }
  return text.trim();
}

export function trimNote(note) {
  const said = String(note || "").trim();
  if (!said || THINKING.test(said)) return "";
  if (words(said) <= NOTE_MOST_WORDS) return said;
  const head = beforeFirstBreak(said);
  return words(head) > NOTE_MOST_WORDS ? "" : head;
}

function quotesBack(key, asked) {
  const at = key.indexOf(asked);
  return at > 0 && new RegExp(QUOTE).test(key[at - 1]) && new RegExp(QUOTE).test(key[at + asked.length] || "");
}

export function parseAlternatives(raw, input, reader, target, source = target) {
  const normalize = languagePack(reader).normalizeNote;
  const asked = String(input || "").trim().toLowerCase();
  const seen = new Set();
  const out = [];
  let first = true;

  for (const line of String(raw || "").split(/\r?\n/)) {
    const L = cleanLine(line);
    if (!L) continue;
    const firstLine = first;
    first = false;
    const cut = L.indexOf("|");
    const text = asHeadword(stripQuotes(cut === -1 ? L : L.slice(0, cut), SHAPE), input, target);
    if (!text) continue;

    const key = text.trim().toLowerCase();
    /* The word itself is not a translation of itself, and the same word
       twice is one entry — except as the model's first answer in another
       language than the word's, where it is the word that language uses
       too: "easy" in a German sentence is "easy" in English, "playlist" in
       a Spanish one "playlist" (run thirty-one). A language nobody could
       name is another one as far as anyone knows: there the word again is
       mostly a name. Further down, the word again is a model going round in
       circles. */
    /* The same word under another article, or without one, is that word
       again: "le tournevis" and "un tournevis" are one entry. */
    const word = withoutArticle(target, key);
    const shared = key === asked && firstLine && target && source !== target;
    /* Where the model does not know a word it sometimes writes so into the
       list instead of leaving the line out. Printed as a translation that is
       worse than a shorter list. */
    /* A translation that begins with the mark of a meaning's note has its
       fields out of place: nothing on the line is what it says it is. */
    if (!key || (key === asked && !shared) || seen.has(key) || seen.has(word) || saysNothing(key) || /^[=＝]/.test(key)) continue;
    /* Nor is a sentence about the word: longer than any translation, or
       with the word quoted back in it. */
    if (key.split(/\s+/).length > MOST_WORDS || (asked && quotesBack(key, asked))) continue;
    seen.add(key);
    seen.add(word);

    /* A dash in front of a note is the model writing the field's place
       twice ("arc | - arme"), not part of what it says; a dash alone is a
       note left empty ("nuez | -"). */
    const note = stripQuotes(cut === -1 ? "" : L.slice(cut + 1), SHAPE).replace(/^[-–—]+(\s+|$)/, "");
    out.push({ text, note: trimNote(normalize ? normalize(note) : note) });
    if (out.length >= MAX_ALTERNATIVES) break;
  }
  return out;
}
