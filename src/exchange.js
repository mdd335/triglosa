/* The vocabulary as a file of the reader's own: written out whole or one
   language's, and read in again — from another copy of Triglosa, or from
   a file a chatbot wrote out of another app's cards.

   The file is the word memory's own shape (memory.js), so nothing here
   translates between two formats: a file is read as a copy of the memory
   and laid over it as syncing lays another device's over it (`merge`) —
   every answer of both kept, none written over. What another app means by
   its cards is a judgement this app does not make; the instructions below
   hand it, with the file's shape, to a chatbot the reader chooses. */

import { WAYS, cardId, queueOf } from "./review.js";
import { storedCard } from "./card.js";
import { KNOWN, LEARNING, VERSION, entryWith, keptAsCard, merge, normalizeMemory, packName, packsIn, withWordRenamed, wordId } from "./memory.js";

/* The file's name for a word kept in the vocabulary and not asked (the
   memory's `KNOWN`): any state but "learning" reads as that. */
const KEPT = "kept";
import { englishName, isChoosable } from "./languages/index.js";
import { GRADES } from "./schedule.js";

/* A card's wording, which a file may bring in place of the reader's. */
const WORDING = ["meanings", "termNote", "context", "examples", "hook", "third"];

/* The file written out: every word kept, or one language's, nothing taken
   off. */
export function exportedVocabulary(memory, { language = "", now = Date.now() } = {}) {
  const words = {};
  for (const [id, entry] of Object.entries(memory.words)) {
    if (entry.removed || (language && entry.language !== language)) continue;
    /* A word pack is named once, by the file that brings it: the export
       holds words of many packs, or none. */
    const { pack: _pack, ...word } = entry;
    words[id] = entry.state === LEARNING ? word : { ...word, state: KEPT };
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
   stands otherwise than its answers lead to. A meaning is taken as the
   file writes it (author 2026-12-18): a note a chatbot left in brackets
   stays for the reader to change. */
function readEntry(entry, replay, until) {
  const parts = storedCard({ ...entry, term: entry.word });
  const next = { ...entry, note: parts.note, added: entry.added || 0, changed: entry.changed || entry.added || 0 };
  for (const name of WORDING) {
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
   leads to, the words it brings (`added`; `learned`, those with answers,
   `ready` of them today, and `fresh`, those never answered), those it joins to a word kept
   (`joined`), how many it leaves as they are (`same`) and how many it
   cannot take (`skipped`: a language this app does not know), and the
   word pack the file names (`pack`, once beside its words). `null` where
   the text is no vocabulary at all. The words new here go into the word
   pack `pack` where it is given ("" for none), else into the file's.
   `rulesOf` gives a language's learning rules, for the way its words are
   asked when counting those ready. The words the reader has already
   (`existing`, listed) keep their wording and gain the file's answers
   ("mine"), take the file's wording with both's answers ("file"), or are
   left as they are ("skip") — the reader's choice (author 2026-12-18);
   `held` names the word packs already in the file's languages. */
export function importPlan(memory, text, { replay, now = Date.now(), pack, rulesOf = () => ({}), existing = "mine" }) {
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
  const order = new Map();
  let skipped = 0;
  const twice = new Set();
  for (const entry of given) {
    /* An entry that says nothing of its state is a word to learn (author
       2026-12-04); only "kept" keeps one from being asked. */
    const [one] = Object.entries(normalizeMemory({ words: { one: entry.state === undefined || entry.state === null ? { ...entry, state: LEARNING } : entry } }).words);
    if (!one || !isChoosable(one[1].language)) {
      skipped++;
      continue;
    }
    const [id, clean] = one;
    /* The file's moment only orders the words it brings (author
       2026-12-18): a word kept here keeps its own, and one new here is
       given the moment of the import below. */
    if (!order.has(id)) order.set(id, [clean.added || 0, order.size]);
    /* Imported, so a word kept here stays as it came (memory.js, merge). */
    const read = { ...readEntry(clean, replay, now + DAY), added: 0, imported: true };
    if (words[id]) twice.add(id);
    words[id] = words[id] ? joinedTwice(words[id], read, replay) : read;
  }
  /* A word only hidden under its bare form ("four", hidden from a reading)
     is the word the file writes in full ("le four"): one entry, written as
     the file writes it, as a card made for it would be (memory.js,
     withCard). */
  let base = memory;
  for (const [id, word] of Object.entries(words)) {
    if (base.words[id] && !base.words[id].removed) continue;
    const alone = entryWith(base, word.language, [word.word]);
    if (!alone || alone.removed || keptAsCard(alone) || wordId(alone.language, alone.word) === id) continue;
    if (existing === "skip") delete words[id];
    else base = withWordRenamed(base, { language: alone.language, word: alone.word, to: word.word, now });
  }
  const there = Object.keys(words).filter((id) => base.words[id] && !base.words[id].removed);
  const existingWords = there.map((id) => base.words[id]);
  /* Of those, the ones the file brings answers for: said in the plan. */
  const existingAnswered = there.filter((id) => words[id].cards).length;
  for (const id of there) {
    const own = base.words[id];
    const word = words[id];
    if (existing === "skip") delete words[id];
    /* The reader's own card stays as they wrote it, however late the file
       is dated (an Anki file's "added" is a card's first review): the file
       brings its answers alone. */
    else if (existing === "mine" && keptAsCard(own)) {
      const { edited: _edited, ...answersOnly } = word;
      words[id] = { ...answersOnly, changed: 0 };
    } else {
      /* The file's wording, over what it does not say, on a word that
         stays the reader's own, as kept or learned as it was. */
      const written = Object.fromEntries(WORDING.filter((name) => word[name] !== undefined).map((name) => [name, word[name]]));
      const { cards: _cards, removed: _removed, removedAt: _at, imported: _imported, pack: _pack, ...stays } = own;
      words[id] = { ...stays, ...written, note: word.note || own.note || "", ...(word.cards ? { cards: word.cards } : {}), changed: now, edited: now };
    }
  }
  /* A word taken off comes back from any file that holds it (author
     2026-12-18), with the answers it had: an import is the reader's wish. */
  for (const [id, word] of Object.entries(words)) {
    if (base.words[id]?.removed) words[id] = { ...word, changed: Math.max(word.changed || 0, now), edited: now };
  }
  const next = merge(base, { version: VERSION, words }, { replay });
  /* A word new here came by this import: it says so, and is added now, a
     millisecond apart in the file's order, so its new words come in the
     order the other app would have brought them (review.js). A word taken
     off and brought back is what it was: made here, or imported. */
  const isNewHere = (id) => !base.words[id] || (base.words[id].removed && !next.words[id].removed);
  const brought = Object.keys(words).filter((id) => !base.words[id] || (isNewHere(id) && base.words[id].imported))
    .sort((a, b) => order.get(a)[0] - order.get(b)[0] || order.get(a)[1] - order.get(b)[1]);
  const fromFile = packName(stored.pack);
  const into = pack === undefined ? fromFile : packName(pack);
  brought.forEach((id, rank) => {
    const { pack: _old, ...word } = next.words[id];
    next.words[id] = { ...word, added: now + rank, imported: true, ...(into ? { pack: into } : {}), changed: Math.max(word.changed || 0, now) };
  });
  const added = [];
  const joined = [];
  let same = 0;
  for (const id of Object.keys(words)) {
    const own = base.words[id];
    const after = next.words[id];
    if (isNewHere(id)) added.push(after);
    else if (JSON.stringify(own) !== JSON.stringify(after)) joined.push(after);
    else same++;
  }
  /* Kept words are not asked: told apart from the new words to learn. */
  const kept = added.filter((entry) => entry.state === KNOWN);
  const asked = added.filter((entry) => entry.state !== KNOWN);
  const learned = asked.filter((entry) => entry.cards);
  return {
    memory: added.length || joined.length || base !== memory ? next : memory,
    learned,
    fresh: asked.filter((entry) => !entry.cards),
    kept,
    ready: readyAmong(next, learned, now, rulesOf),
    added, joined, same, skipped, twice: twice.size,
    existing: existingWords,
    existingAnswered,
    held: [...new Set(given.map((entry) => entry.language))].flatMap((language) => packsIn(memory, language)),
    pack: fromFile,
  };
}

/* One word written twice in a file: its answers joined as two copies' are,
   and nothing either says lost — the meanings and examples of both, the
   first's first, and learned where either is learned. */
function joinedTwice(first, second, replay) {
  const both = merge({ words: { one: first } }, { words: { one: second } }, { replay }).words.one;
  const union = (list, key) => {
    const seen = new Set();
    return [...(first[list] || []), ...(second[list] || [])].filter((item) => {
      const name = String(item?.[key] || "").trim().toLowerCase();
      if (!name || seen.has(name)) return false;
      seen.add(name);
      return true;
    });
  };
  for (const [list, key] of [["meanings", "text"], ["examples", "text"]]) {
    const items = union(list, key);
    if (items.length) both[list] = items;
  }
  if (first.state === LEARNING || second.state === LEARNING) both.state = LEARNING;
  return both;
}

/* How many of these words the reviews hold ready today, as their queue
   counts them (one way a word, a step whose minutes have come) but before
   the day's maximum — which the reviews then say they hold back. */
function readyAmong(memory, entries, now, rulesOf) {
  const ids = new Set(entries.map((entry) => cardId(entry, "")));
  let ready = 0;
  for (const language of new Set(entries.map((entry) => entry.language))) {
    const queue = queueOf(memory, language, { now, rules: { ...rulesOf(language), newPerDay: 0, reviewsPerDay: Infinity } });
    ready += [...queue.learning.filter((item) => item.due <= now), ...queue.due]
      .filter((item) => ids.has(cardId(item.entry, ""))).length;
  }
  return ready;
}

/* ---- the instructions for a chatbot ----

   One text each way, in English for every reader — a chatbot reads it
   whatever the reader speaks, and is asked to talk to them in their own
   language. They describe the file as `importPlan` reads it; the tests
   hold the two together. */

/* A card's word as Triglosa writes it (settled.md, the vocabulary: base
   forms), told the same way to every chatbot that writes the file. */
const WORD_FORM = `A noun in the singular, with its definite article where the language has articles, capitalised as the language requires. A verb in its infinitive, with the infinitive marker, particle or reflexive pronoun a learner's dictionary writes with it (in English with "to"). An expression whole. A person (a job, a role) in both forms where a dictionary lists both, the masculine first: "<article> <masculine> / <article> <feminine>", or "<article>/<article> <word>" where one word serves both; without articles "<masculine> / <feminine>". Most nouns have one form for everybody, also when they name a person, and an animal or a word of its own for a woman stays as it is: never make up a form.`;

/* How the file reaches the app (author 2026-12-18): Triglosa reads a JSON
   file alone, nothing around it; a chatbot's reply holds a table and
   words besides. */
const FILE_ONLY = `Triglosa reads only a file ending in .json that holds the JSON alone, nothing before or after it: give it to me as a file to download. If you cannot, put the whole JSON in one code block and tell me to save exactly what is inside it as a file ending in .json.`;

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
- "word": the word or expression being learned, in its dictionary form. ${WORD_FORM}
- "state": "learning" for a card that is being learned; "kept" for a word kept in the vocabulary but not learned: one the learner knows or a card they no longer study (it is not asked).
- "direction" (optional): "both", "recognize" (from the learned language into the learner's own) or "produce" (the other way). Leave it out to follow the learner's setting.
- "meanings": the meanings in the learner's own language, the most common first, each written as the word is (a noun with its definite article, a verb in the infinitive), with an optional short "note" (a field, a region, a register).
- "termNote" (optional): a short note on the word itself, e.g. "colloquial".
- "note" (optional): notes about the word — a false friend, a confusable word. Plain text, no HTML.
- "context" (optional): the sentence the word was met in, with its translation.
- "examples" (optional): example sentences with their translations.
- "hook" (optional): a memory aid, plain text.
- "added" (optional): when the learner started the word, in milliseconds since 1970 (UTC); new words are brought in oldest first.
- "cards" (optional): the learning history, one entry per direction ("recognize", "produce"). "log" lists every answer as [time in milliseconds since 1970, answer], oldest first. Answers: 1 = not known, 2 = known with difficulty, 3 = known. Triglosa works out the learning state from these answers alone (FSRS-6), so nothing else is needed; a card without answers starts as a new card.

Beside "words", the file may name its word pack: "pack", a short name; the words a file brings can then be removed together.

Any other field may be left out. Triglosa ignores the other fields its own exports contain (stability, difficulty, due and so on) when it reads a file; they follow from the answers.`;

const TALK = (language) => `Talk to me in ${language}, step by step, and ask before you decide anything that is a matter of judgement.`;

/* The instructions for bringing another app's cards into Triglosa. */
export function importInstructions({ language = "en", where = "" } = {}) {
  return `I want to move my flashcards from another app (for example Anki) into Triglosa, a language-learning app. Triglosa imports one JSON file, described below. Please write that file for me from my export of the other app. ${TALK(englishName(language) || "English")}

First ask me which app the cards come from and how to export them with their learning history (for Anki: File → Export, "Anki Deck Package (.apkg)" with scheduling information included; the file is a ZIP holding a SQLite database). Then, once I have sent you the export, look at it and ask me what you cannot tell from it, for example:
- Which cards are active and which are suspended or retired? Should those be left out, brought in as "kept" (in the vocabulary, but not asked), or learned on as the others?
- Which cards have I never studied (no review yet)? A shared deck may hold thousands. Should they be left out, brought in as new words to learn, or as "kept"? Always ask this one, with their number, before you write anything.
- Which field holds the word being learned and which its meaning? Which language is the one I learn, which my own?
- What do my own marks, abbreviations, colours or tags mean?
- Which notes are single words or expressions, and which are whole sentences that are really examples of another word?
- Are some words there twice? Which meaning or card counts then?
- Should anything be translated, completed or left out?

Tell me as well what cannot come along as it is: Triglosa keeps no images and no audio, and has no cloze cards and no cards about anything but a word or an expression. Say which of my cards that concerns, and ask whether to leave them out, keep their text alone, or turn them into cards for the word they are about.

Then write the file. ${FILE_ONLY} Carry the learning history over: every review the other app recorded, with its time and answer. For Anki, read the "revlog" table: its "id" is the time in milliseconds, its "ease" the answer — 1 (Again) becomes 1, 2 (Hard) becomes 2, 3 (Good) and 4 (Easy) become 3. A card asked in one direction there is one direction here ("recognize" from the learned language into mine, "produce" the other way); an Anki note with a reverse card has both. Leave out entries that are no answer: rescheduled or reset by hand (revlog type 4 or 5) and those with ease 0. For "added", take the time of a card's first review, not when its note was created: a shared deck's notes carry the day its author made them. A card never studied gets the time of the export, one millisecond apart in the order the other app would have brought it in (for Anki, a new card's position, its "due"): Triglosa brings new words in by "added", oldest first. A cloze card kept as a card for its word asks for that word, so its direction is "produce", its sentence with the translation its "context". Put each sentence with its translation where it belongs, strip HTML and the other app's formatting, and keep my notes as plain text.

Before you hand me the file, tell me how many words it holds, how many cards with history, and anything you left out and why. If the file is large, write it with code and give it to me to download.

In Triglosa I then open ${where || "Settings → Vocabulary → Add to vocabulary"} and choose the file. Triglosa shows what it will add before anything is saved, and never removes or overwrites an answer already there.

${SHAPE}`;
}

/* The instructions for a word pack: a few lines the reader changes before
   sending it (language, level, topic, number; the first language learned
   and its level filled in, author 2026-12-18), then how the words are
   written as a card of Triglosa's has them — its base form, its meanings
   as the card's, an example for each meaning as a card's examples are
   asked, notes rarely, as the card's notes are asked — and the file's
   shape with placeholders, never a word that would steer the choice. */
export function packInstructions({ language = "en", learning = [] } = {}) {
  const own = englishName(language) || "English";
  const first = learning.find((one) => englishName(one.code));
  const code = first?.code || "fr";
  return `Please make me a word pack for Triglosa, a language-learning app: a JSON file to download, in the shape below. Talk to me in ${own}.

Language I learn: ${englishName(code)}
My level: ${first?.level || "B1"}
Topic: everyday words (or cooking, my job as a nurse, a trip to Lisbon, the verbs I keep mixing up)
Number of words: 50

How to write it:
- Choose words worth learning at my level, the most useful first: Triglosa brings them in that order. Each word once, and no word that is only a form of another.
- "word" is the dictionary form. ${WORD_FORM}
- "meanings": one for each sense the word really has that a learner meets in ordinary texts today, the most common first; no rare or specialist sense, so most words have one or two. Each in ${own}, written as the word is: a noun with its definite article, a verb in the infinitive, a person (a job, a role) in ${own} as "word" is written above, so both forms only where ${own} has two. Each a different ${own} word: two words for one sense are one meaning (give the more common), and one word for two senses is one meaning. The text is the meaning alone, nothing in brackets; what narrows it down goes into its "note".
- "examples": one for every meaning, in the order of the meanings. A sentence a native speaker would say, at most 10 words, words and sentence shapes my level can read, the word in the form the sentence needs; and its natural ${own} translation.
- Notes are for few words; for most there is nothing worth telling. A meaning's "note": a few words in ${own} for its field, region or register where the meaning alone would mislead. "termNote": a word or two for the word itself, such as colloquial or formal. "note": one sentence in ${own} on what ${own} speakers typically get wrong with this word or easily miss. Write a note only if a good dictionary would confirm every detail and a learner would really go wrong without it. Never the meaning again, nothing that holds for every word of its kind (a gender that differs from ${own}, a sound or spelling rule), nothing about how it is conjugated.
- Leave out what you are not sure of, and any field with nothing in it.

In your reply, first show me the words as a table, one row per word: the word and its meanings. Then the file. ${FILE_ONLY}

{
  "app": "Triglosa",
  "pack": "<a short name for this pack, in ${own}>",
  "words": [
    {
      "language": "<the two-letter ISO 639-1 code of the language I learn>",
      "word": "<the word>",
      "termNote": "<only where needed>",
      "meanings": [{ "text": "<a meaning>", "note": "<only where needed>" }],
      "note": "<only where needed>",
      "examples": [{ "text": "<a sentence>", "translation": "<its translation>" }]
    }
  ]
}`;
}

/* The instructions for taking Triglosa's cards to another app. */
export function exportInstructions({ language = "en" } = {}) {
  return `I want to move my flashcards from Triglosa, a language-learning app, into another app (for example Anki). I will send you Triglosa's export, a JSON file described below. Please turn it into something the other app imports, with my learning history wherever that app accepts one. ${TALK(englishName(language) || "English")}

First ask me which app it is for, and how the cards should look there — which field gets the word, which the meanings, the notes and the examples, and whether I want one card per direction. Then write the file and tell me exactly how to import it.

Carry the learning history over as far as the app allows: every answer in "cards" → "log", with its time. For Anki, write an "Anki Deck Package (.apkg)" with code (for example Python with sqlite3; the genanki package alone cannot write a history): notes and cards as usual, one card per direction that has answers (a word whose "direction" names one direction gets that card alone), and every answer as a row of the "revlog" table — "id" the time in milliseconds, "ease" the answer (1 stays 1, 2 stays 2, 3 becomes 3), the card's "type", "queue", "due" and "ivl" set to match its last answer, so the cards are not new there. Mark the collection as one of Anki's current scheduler ("schedVer": 2 in the conf of the "col" table): without it Anki takes the file for its oldest scheduler and, on import, turns the answers 2 and 3 of a card still in learning (revlog type 0) into 3 and 4, so "Good" becomes "Easy". Tell me to switch FSRS on in Anki's deck options and to press "Reschedule cards on change" / "Optimize", so Anki works the learning state out from the history itself. Cards with "state": "kept" are not studied in Triglosa: ask me whether to leave them out or bring them in suspended.

If the app cannot take a history, say so before you write the file, and ask me whether to bring the cards in as new ones.

${SHAPE}`;
}
