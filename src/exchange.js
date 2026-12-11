/* The vocabulary as a file of the reader's own: written out whole or one
   language's, and read in again — from another copy of Triglosa, or from
   a file a chatbot wrote out of another app's cards.

   The file is the word memory's own shape (memory.js), so nothing here
   translates between two formats: a file is read as a copy of the memory
   and laid over it as syncing lays another device's over it (`merge`) —
   every answer of both kept, none written over. What another app means by
   its cards is a judgement this app does not make; the instructions below
   hand it, with the file's shape, to a chatbot the reader chooses. */

import { WAYS, cardId } from "./review.js";
import { storedCard } from "./card.js";
import { LEARNING, VERSION, merge, normalizeMemory } from "./memory.js";

/* The file's name for a word kept in the vocabulary and not asked (the
   memory's `KNOWN`): any state but "learning" reads as that. */
const KEPT = "kept";
import { englishName, isChoosable } from "./languages/index.js";
import { GRADES } from "./schedule.js";

/* The file written out: every word kept, or one language's, nothing taken
   off. */
export function exportedVocabulary(memory, { language = "", now = Date.now() } = {}) {
  const words = {};
  for (const [id, entry] of Object.entries(memory.words)) {
    if (entry.removed || (language && entry.language !== language)) continue;
    words[id] = entry.state === LEARNING ? entry : { ...entry, state: KEPT };
  }
  return { app: "Triglosa", version: VERSION, exported: now, words };
}

/* The file's name: the date, and the language where it holds one. */
export function exportName(language = "", now = new Date()) {
  const two = (n) => String(n).padStart(2, "0");
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  return `Triglosa-Vocabulary-${language ? `${language}-` : ""}${day}.json`;
}

const DAY = 86400000;
const ANSWERS = new Set(Object.values(GRADES));

/* One way's answers as the file gives them, those that are answers: none
   dated after the day it is read (a time in microseconds, or none a date
   can hold, would put the card out of any reach). */
const answersIn = (log, until) => (Array.isArray(log) ? log : [])
  .filter((one) => Array.isArray(one) && Number.isFinite(one[0]) && one[0] > 0 && one[0] <= until && ANSWERS.has(one[1]))
  .sort((a, b) => a[0] - b[0]);

/* An entry as this app keeps one, from the file: its parts read as a card
   reads them, every card worked out anew from its answers alone — so a
   file needs no more than the answers, and nothing in it can say a card
   stands otherwise than its answers lead to. An entry with no moment of
   its own is older than any word kept: a word already there keeps its
   card as the reader wrote it and gains the file's answers. */
function readEntry(entry, replay, until) {
  const parts = storedCard({ ...entry, term: entry.word });
  const next = { ...entry, note: parts.note, added: entry.added || 0, changed: entry.changed || entry.added || 0 };
  for (const name of ["meanings", "termNote", "context", "examples", "hook", "third"]) {
    const value = parts[name];
    if (value && (!Array.isArray(value) || value.length)) next[name] = value;
    else delete next[name];
  }
  delete next.cards;
  const cards = {};
  for (const way of WAYS) {
    const log = answersIn(entry.cards?.[way]?.log, until);
    if (log.length) cards[way] = replay(cardId(entry, way), log);
  }
  if (Object.keys(cards).length) next.cards = cards;
  return next;
}

/* What reading a file in would do, before anything is done: the memory it
   leads to, the words it brings (`added`), those it joins to a word kept
   (`joined`), how many it leaves as they are (`same`) and how many it
   cannot take (`skipped`: a language this app does not know). `null` where
   the text is no vocabulary at all. */
export function importPlan(memory, text, { replay, now = Date.now() }) {
  let stored;
  try {
    stored = JSON.parse(String(text || "").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
  if (!stored || typeof stored !== "object" || !stored.words || typeof stored.words !== "object") return null;
  const given = Object.values(stored.words).filter((entry) => entry && typeof entry === "object" && !entry.removed);
  /* A word written twice is one word: its entries are joined as two copies
     are, not one written over the other. */
  const words = {};
  let skipped = 0;
  for (const entry of given) {
    /* An entry that says nothing of its state is a word to learn (author
       2026-12-04); only "kept" keeps one from being asked. */
    const [one] = Object.entries(normalizeMemory({ words: { one: entry.state === undefined || entry.state === null ? { ...entry, state: LEARNING } : entry } }).words);
    if (!one || !isChoosable(one[1].language)) {
      skipped++;
      continue;
    }
    const [id, clean] = one;
    const read = readEntry(clean, replay, now + DAY);
    words[id] = words[id] ? merge({ words: { [id]: words[id] } }, { words: { [id]: read } }, { replay }).words[id] : read;
  }
  const next = merge(memory, { version: VERSION, words }, { replay });
  /* A word new here with no moment of its own is added now. */
  for (const id of Object.keys(words)) {
    const after = next.words[id];
    if (!after.added) next.words[id] = { ...after, added: now, changed: Math.max(after.changed || 0, now) };
  }
  const added = [];
  const joined = [];
  let same = 0;
  for (const id of Object.keys(words)) {
    const own = memory.words[id];
    const after = next.words[id];
    if (!own || (own.removed && !after.removed)) added.push(after);
    else if (JSON.stringify(own) !== JSON.stringify(after)) joined.push(after);
    else same++;
  }
  return { memory: added.length || joined.length ? next : memory, added, joined, same, skipped };
}

/* ---- the instructions for a chatbot ----

   One text each way, in English for every reader — a chatbot reads it
   whatever the reader speaks, and is asked to talk to them in their own
   language. They describe the file as `importPlan` reads it; the tests
   hold the two together. */

const SHAPE = `## The Triglosa vocabulary file

A JSON file (UTF-8) of this shape:

{
  "app": "Triglosa",
  "version": ${VERSION},
  "words": {
    "<any unique key>": {
      "language": "fr",
      "word": "le tournant",
      "state": "learning",
      "direction": "both",
      "meanings": [{ "text": "the turning point", "note": "" }, { "text": "the bend", "note": "on a road" }],
      "termNote": "",
      "note": "",
      "context": { "sentence": "Ce fut un tournant dans sa vie.", "translation": "It was a turning point in her life." },
      "examples": [{ "text": "Ralentis avant le tournant.", "translation": "Slow down before the bend." }],
      "hook": "",
      "added": 1760442255000,
      "cards": {
        "recognize": { "log": [[1760442255000, 1], [1760620043000, 3]] },
        "produce": { "log": [[1760442421000, 2]] }
      }
    }
  }
}

Fields:
- "language": the language being learned, as a two-letter ISO 639-1 code ("es", "fr", "de", "en", "it", "pt", "ru", ...). Never the learner's own language.
- "word": the word or expression being learned, in its dictionary form — a noun in the singular with its article where the language has articles ("le tournant", "die Katze"), a verb in its infinitive, an expression whole. For a person, both forms: "der Lehrer / die Lehrerin".
- "state": "learning" for a card that is being learned; "kept" for a word kept in the vocabulary but not learned: one the learner knows or a card they no longer study (it is not asked).
- "direction" (optional): "both", "recognize" (from the learned language into the learner's own) or "produce" (the other way). Leave it out to follow the learner's setting.
- "meanings": the meanings in the learner's own language, the most common first, each with an optional short "note" (a field, a region, a register).
- "termNote" (optional): a short note on the word itself, e.g. "colloquial".
- "note" (optional): notes about the word — a false friend, a confusable word. Plain text, no HTML.
- "context" (optional): the sentence the word was met in, with its translation.
- "examples" (optional): example sentences with their translations.
- "hook" (optional): a memory aid, plain text.
- "added" (optional): when the card was created, in milliseconds since 1970 (UTC).
- "cards" (optional): the learning history, one entry per direction ("recognize", "produce"). "log" lists every answer as [time in milliseconds since 1970, answer], oldest first. Answers: 1 = not known, 2 = known with difficulty, 3 = known. Triglosa works out the learning state from these answers alone (FSRS-6), so nothing else is needed; a card without answers starts as a new card.

Any other field may be left out. Triglosa ignores the other fields its own exports contain (stability, difficulty, due and so on) when it reads a file; they follow from the answers.`;

const TALK = (language) => `Talk to me in ${language}, step by step, and ask before you decide anything that is a matter of judgement.`;

/* The instructions for bringing another app's cards into Triglosa. */
export function importInstructions({ language = "en", where = "" } = {}) {
  return `I want to move my flashcards from another app (for example Anki) into Triglosa, a language-learning app. Triglosa imports one JSON file, described below. Please write that file for me from my export of the other app. ${TALK(englishName(language) || "English")}

First ask me which app the cards come from and how to export them with their learning history (for Anki: File → Export, "Anki Deck Package (.apkg)" with scheduling information included; the file is a ZIP holding a SQLite database). Then, once I have sent you the export, look at it and ask me what you cannot tell from it, for example:
- Which cards are active and which are suspended or retired? Should those be left out, brought in as "kept" (in the vocabulary, but not asked), or learned on as the others?
- Which field holds the word being learned and which its meaning? Which language is the one I learn, which my own?
- What do my own marks, abbreviations, colours or tags mean?
- Which notes are single words or expressions, and which are whole sentences that are really examples of another word?
- Are some words there twice? Which meaning or card counts then?
- Should anything be translated, completed or left out?

Tell me as well what cannot come along as it is: Triglosa keeps no images and no audio, and has no cloze cards and no cards about anything but a word or an expression. Say which of my cards that concerns, and ask whether to leave them out, keep their text alone, or turn them into cards for the word they are about.

Then write the file. Carry the learning history over: every review the other app recorded, with its time and answer. For Anki, read the "revlog" table: its "id" is the time in milliseconds, its "ease" the answer — 1 (Again) becomes 1, 2 (Hard) becomes 2, 3 (Good) and 4 (Easy) become 3. A card asked in one direction there is one direction here ("recognize" from the learned language into mine, "produce" the other way); an Anki note with a reverse card has both. Leave out entries that are no answer: rescheduled or reset by hand (revlog type 4 or 5) and those with ease 0. Put each sentence with its translation where it belongs, strip HTML and the other app's formatting, and keep my notes as plain text.

Before you hand me the file, tell me how many words it holds, how many cards with history, and anything you left out and why. If the file is large, write it with code and give it to me to download.

In Triglosa I then open ${where || "Settings → Vocabulary → Add to vocabulary"} and choose the file. Triglosa shows what it will add before anything is saved, and never removes or overwrites an answer already there.

${SHAPE}`;
}

/* The instructions for taking Triglosa's cards to another app. */
export function exportInstructions({ language = "en" } = {}) {
  return `I want to move my flashcards from Triglosa, a language-learning app, into another app (for example Anki). I will send you Triglosa's export, a JSON file described below. Please turn it into something the other app imports, with my learning history wherever that app accepts one. ${TALK(englishName(language) || "English")}

First ask me which app it is for, and how the cards should look there — which field gets the word, which the meanings, the notes and the examples, and whether I want one card per direction. Then write the file and tell me exactly how to import it.

Carry the learning history over as far as the app allows: every answer in "cards" → "log", with its time. For Anki, write an "Anki Deck Package (.apkg)" with code (for example Python with sqlite3; the genanki package alone cannot write a history): notes and cards as usual, one card per direction that has answers (a word whose "direction" names one direction gets that card alone), and every answer as a row of the "revlog" table — "id" the time in milliseconds, "ease" the answer (1 stays 1, 2 stays 2, 3 becomes 3), the card's "type", "queue", "due" and "ivl" set to match its last answer, so the cards are not new there. Mark the collection as one of Anki's current scheduler ("schedVer": 2 in the conf of the "col" table): without it Anki takes the file for its oldest scheduler and, on import, turns the answers 2 and 3 of a card still in learning (revlog type 0) into 3 and 4, so "Good" becomes "Easy". Tell me to switch FSRS on in Anki's deck options and to press "Reschedule cards on change" / "Optimize", so Anki works the learning state out from the history itself. Cards with "state": "kept" are not studied in Triglosa: ask me whether to leave them out or bring them in suspended.

If the app cannot take a history, say so before you write the file, and ask me whether to bring the cards in as new ones.

${SHAPE}`;
}
