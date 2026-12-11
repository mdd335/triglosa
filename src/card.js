/* A flashcard, and everything that can be worked out about one without a
   window and without Anki.

   Three fields, always the same three: the word in the language being
   learned, the word in the reader's own language, and an explanation. That
   is the shape every flashcard program agrees on, so it is the shape the
   reader is shown and the shape that gets copied out. Whether it then goes
   into Anki, into a text file or into somebody else's program is not decided
   here.

   Which of the two words goes in which field is decided by the *language*
   and not by where it came from: the side written in the reader's first
   language is the reader's side. Read off the position it would be wrong in
   short mode, where the reader types a word of their own and the panels
   answer with the foreign ones. */

import { bareInfinitive, citationForm, displayName, languagePack, withoutArticle } from "./languages/index.js";
import { sentenceIndexOf, sentenceWith, stripDiacritics } from "./text.js";
import { sentencesOf } from "./sentence.js";
import { placeOf, senseIn } from "./practice.js";

/* The fields in the order they are shown and copied: the word being learned
   first, because that is the front of a card in every deck anybody has. */
export const CARD_FIELDS = ["term", "meaning", "note"];

/* A card, as it is shown, corrected, kept and synced — every part apart,
   so nothing typed into one part can be read back as another (author
   2026-11-26):

     term, termNote     the word being learned, and its note
     meanings           [{ text, note }], each meaning with its own note —
                        a field, a region, a register, as the dictionary
                        mode shows it in grey (author 2026-11-17)
     note               the notes about the word, nothing else
     context            { sentence, translation }: the sentence it was met in
     examples           [{ text, translation }]
     hook               the memory hook
     third              { language, meanings }: meanings in a third language

   A vocabulary entry keeps the same parts, the word as `word`. Only on the
   way out are they put together into text: the three fields Anki takes
   (`ankiFields`), and the lines a question to the model is asked with
   (`meaningsText`), word for word as those questions were measured. */

/* One meaning, from a line as a model or the device wrote it or from a
   meaning kept. */
export const lineOf = (value) => (value && typeof value === "object"
  ? { text: String(value.text || "").trim(), note: String(value.note || "").trim() }
  : { text: String(value || "").trim(), note: "" });
/* A model's line "meaning (note)" in its two parts — only a bracket that
   closes the line, after words of its own. Never what a reader typed:
   that stays as it was written. */
const NOTED = /^(.*?\S)\s*\(([^()]+)\)\s*$/u;
export function lineFromModel(line) {
  const found = String(line || "").trim().match(NOTED);
  return found ? { text: found[1].replace(/[;,]\s*$/, "").trim(), note: found[2].trim() } : lineOf(line);
}
export const meaningList = (list) => (Array.isArray(list) ? list : list ? [list] : []).map(lineOf).filter((line) => line.text);

/* A meaning and its note as text: "meaning (note)". */
export const withNote = (text, note) => {
  const said = String(text || "").trim();
  const aside = String(note || "").trim();
  return said && aside ? `${said} (${aside})` : said;
};
/* The meanings one under the other, the semicolon ending each but the
   last, each with its note — as Anki gets them and a question is asked
   with them; `bareMeanings` without the notes, for a question about the
   words themselves. */
export const notedLines = (list) => meaningList(list).map((line) => withNote(line.text, line.note));
export const meaningsText = (list, joiner = ";\n") => notedLines(list).join(joiner);
export const bareMeanings = (list, joiner = ";\n") => meaningList(list).map((line) => line.text).join(joiner);

/* A row's meaning as the model wrote it — two, at most, separated by a
   comma — as a card's meanings. */
export const rowMeanings = (meaning) => meaningList(String(meaning || "").split(/\s*[,;]\s*/));

/* What a word hidden from the terms keeps of its row's meanings (author
   2026-12-03): hiding says they matter little, so nothing is asked for
   them but the first one's base form. A verb's stand whole, written as
   infinitives already; any other row keeps its first and drops the rest. */
export const hidingMeanings = (meaning, { verb = false } = {}) => (verb ? rowMeanings(meaning) : rowMeanings(meaning).slice(0, 1));

/* The example on the back of a card: the one sentence the word stands in,
   followed by that sentence in the reader's own language in brackets — the
   way every further example on an improved card is written, so the first one
   does not look like a different kind of thing.

   `word` is how the sentence is found in the text and `spot` how it is found
   in the translation — the form as it actually stands there, which is what
   the run's alignment already worked out for the panels.

   Answered as its two parts, null where there is no sentence — a
   sentence that is the word alone, a word looked up or a passage picked
   whole, is none. The card carries them apart from the
   explanation as well, because a card has to keep that sentence word for
   word, and it cannot be trusted to be found again in a note. */
const bareText = (s) => String(s || "").replace(/[\s.,;:!?¡¿…،؛؟"«»“”]+/gu, " ").trim().toLowerCase();
function exampleOf({ sentence, translation, word, spot }) {
  const sentences = sentencesOf(sentence);
  const index = sentenceIndexOf(sentences, word);
  const found = index === -1 ? (sentences.length === 1 ? sentences[0] : "") : sentences[index];
  const one = bareText(found) === bareText(word) ? "" : found;
  /* Where the spot is not found over there, the sentence in the same place
     is — but only where the two texts have the same number of sentences. */
  if (!one) return null;
  return { sentence: one, translation: sentenceWith(translation, spot, { index, total: sentences.length }, sentencesOf) };
}

/* A card's word as it goes to the model, in a language that writes its
   nouns small, with a capital at its start that has no reason to be
   there: one that only opened the sentence the word came from, or one
   after a small article ("el Lema"). The model holds to the case it is
   given ("Fun", "el Lema" came back so, author 2026-11-19), and asked of
   a word made small it held to that too, a name included ("madrid") —
   so only these two, and only where the dictionaries know the word small
   (`knowsSmall`, card-improver.js). A word typed alone keeps its capital.
   "" where nothing speaks for a small letter. */
export function startingSmall(word, code, sentence = "") {
  const text = String(word || "");
  if (!text.trim() || !code || languagePack(code).capitalisesNouns) return "";
  const bare = withoutArticle(code, text);
  const lead = text.slice(0, text.length - bare.length);
  if (!/^\p{Lu}[\p{Ll}\p{M}'’-]*(?:\s+[\p{Ll}\p{M}'’-]+)*$/u.test(bare)) return "";
  const small = lead + bare[0].toLowerCase() + bare.slice(1);
  if (lead.trim() && lead === lead.toLowerCase()) return small;
  const said = String(sentence || "");
  let opened = false;
  for (let at = said.indexOf(bare); at !== -1; at = said.indexOf(bare, at + 1)) {
    const before = said.slice(0, at).trimEnd();
    if (before && !/[.!?…:;"„“«»¿¡\-–—]$/u.test(before)) return "";
    opened = true;
  }
  return opened ? small : "";
}

/* A card with every part in its shape, whatever it was handed: the
   sentence it was met in only where it has one, an example never twice
   nor once more as that sentence. What the card window, a word's page and
   the vocabulary work on. */
const exampleKey = (text) => String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
export function cardOf(card = {}) {
  const heldContext = card.context
    ? { sentence: String(card.context.sentence || "").trim(), translation: String(card.context.translation || "").trim() }
    : null;
  /* A half filled in is kept as it is: a translation with no sentence stays
     (author 2026-12-06). */
  const context = heldContext && (heldContext.sentence || heldContext.translation) ? heldContext : null;
  const seen = new Set(context?.sentence ? [exampleKey(context.sentence)] : []);
  const examples = (Array.isArray(card.examples) ? card.examples : [])
    .map((one) => ({ text: String(one?.text || "").trim(), translation: String(one?.translation || "").trim() }))
    .filter((one) => {
      const key = exampleKey(one.text) || (one.translation ? `\0${exampleKey(one.translation)}` : "");
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const third = thirdOf(card);
  return {
    ...card,
    term: String(card.term || ""),
    termNote: String(card.termNote || "").trim() || undefined,
    meanings: meaningList(card.meanings),
    note: String(card.note || "").trim(),
    context,
    examples,
    hook: hookOf(card.hook) || undefined,
    third: third ? { language: third.language, meanings: meaningList(third.meanings) } : undefined,
  };
}

/* What a card keeps in the vocabulary — the card window, the phone's
   sheet and a word's page keep it alike. */
export function storedCard(card) {
  const { meanings, termNote, note, context, examples, hook, third } = cardOf(card);
  return { meanings, termNote, note, context, examples, hook, third };
}

/* Meanings in a third language the reader added to a card (author
   2026-11-22): `{ language, meanings }`. Shown with the card's own
   meanings, never asked as a way of its own; null where there are none. */
export function thirdOf(card) {
  const third = card?.third;
  return third?.language && meaningList(third.meanings).length ? third : null;
}

/* A card's memory hook as the text it is written in. An earlier one kept
   apart as `{ cue, picture }` reads as one line. */
export function hookOf(hook) {
  if (!hook) return "";
  if (typeof hook === "string") return hook.trim();
  return hook.cue && hook.picture ? `„${hook.cue}“ – ${hook.picture}` : "";
}

/* The three fields Anki gets, in the card window's order (author
   2026-12-06): the word with its note; the meanings one to a line, each
   with its note; and the note field — the meanings in a third language
   under the language's name (`thirdName`), the notes, the text's sentence
   and the examples, each translation on a line of its own after an arrow,
   and the memory hook at the end under its heading (`hookHeading`).
   `noteHtml` is the note field as Anki takes it: the word bold where it
   stands in a sentence, its meaning where it stands in a translation, and
   nothing else marked up — how it looks is the note type's business. */
export function ankiFields(card, { thirdName = "", hookHeading = "" } = {}) {
  const made = cardOf(card);
  const third = made.third;
  const senses = bareMeanings(made.meanings, ";");
  const bold = (line, at) => (at
    ? [{ text: line.slice(0, at[0]) }, { text: line.slice(...at), bold: true }, { text: line.slice(at[1]) }]
    : [{ text: line }]);
  const pair = (sentence, translation) => [
    ...(sentence ? bold(sentence, placeOf(sentence, made.term, [made.seen].filter(Boolean))) : []),
    ...(translation ? [{ text: sentence ? "\n→ " : "" }, ...bold(translation, senseIn(translation, senses, made.meaningLanguage || ""))] : []),
  ];
  const paragraphs = [
    third ? [{ text: `${thirdName || third.language}: ${meaningsText(third.meanings, "; ")}` }] : [],
    [{ text: made.note }],
    made.context ? pair(made.context.sentence, made.context.translation) : [],
    ...made.examples.map((example) => pair(example.text, example.translation)),
    made.hook ? [{ text: `${hookHeading}: ${made.hook}` }] : [],
  ].filter((parts) => parts.some((part) => part.text));
  const plain = (parts) => parts.map((part) => part.text).join("");
  const html = (parts) => parts.map((part) => (part.bold ? `<b>${asHtml(part.text)}</b>` : asHtml(part.text))).join("");
  return {
    term: made.term.trim(),
    ...(made.termNote ? { termNote: made.termNote } : {}),
    meaning: meaningsText(made.meanings, "\n"),
    note: paragraphs.map(plain).join("\n\n"),
    noteHtml: paragraphs.map(html).join("<br><br>"),
  };
}

/* A card's word as it is said aloud: the stroke between two forms or two
   articles is a pause, not a word a voice should read out. */
export function spokenWord(word) {
  return String(word || "").replace(/\s*\/\s*/g, ", ").trim();
}

/* A verb goes into the deck in its base form. "andar" is vocabulary,
   "anduvo" is a spot in one text and nowhere else — the same reason the verb
   row's two buttons look up the base form. The inflected form stands in the
   card's sentence; its person and tense are no note (author 2026-11-27).
   Its meanings are infinitives, with the particle a dictionary of their
   language writes ("to rule"). */
export function verbCard(verb, { sourceLanguage, reader, sentence, translation, spot }) {
  const context = exampleOf({ sentence, translation, word: verb.form, spot });
  return {
    term: citationForm(sourceLanguage, verb.infinitive) || verb.form,
    termLanguage: sourceLanguage,
    meanings: verbMeanings(reader, rowMeanings(verb.meaning)),
    meaningLanguage: reader,
    /* The sentence found by the form that stands in the text, not by the
       base form: the base form is what a dictionary is written about and is
       usually nowhere in the sentence. The explanation where the row has
       one — a picked verb's, a looked-up one's. */
    note: String(verb.note || "").trim(),
    context,
    seen: verb.form,
    base: bareInfinitive(sourceLanguage, verb.infinitive),
    verb: true,
  };
}

/* A verb's meanings as a dictionary of their language names them. */
export function verbMeanings(code, meanings) {
  return meanings.map((meaning) => ({ ...meaning, text: citationForm(code, meaning.text) || meaning.text }));
}

/* A difficult word goes in under its base form where the model named one
   (author 2026-11-19: "sucias" is learned as "sucio"), as it stands
   otherwise; the form in the text stays as the one it was met in. */
export function termCard(word, { sourceLanguage, reader, sentence, translation, spot }) {
  const context = exampleOf({ sentence, translation, word: word.spot || word.text, spot });
  return {
    term: word.headword || word.text,
    termLanguage: sourceLanguage,
    meanings: word.meaning ? rowMeanings(word.meaning) : meaningList(word.note),
    meaningLanguage: reader,
    note: word.meaning ? String(word.note || "").trim() : "",
    context,
    seen: word.text,
    /* What the reader's vocabulary knows it by (memory.js). */
    ...(word.headword ? { base: word.headword } : {}),
  };
}

/* The picked word. A verb among them is treated as one, base form and all.

   Reached through a synonym it does not stand in the text, so the two
   sentences are left out: an example sentence without the vocabulary in it is
   worse on a card than no example at all. */
export function markedCard(marked, { wordLanguage, reader, sentence, translation }) {
  const inText = !marked.back;
  /* A verb as every verb: base form, the form with its person and tense,
     then the explanation. */
  if (marked.infinitive && !marked.passage) {
    return verbCard({ ...marked, form: marked.text },
                    { sourceLanguage: wordLanguage, reader, sentence: inText ? sentence : "", translation,
                      spot: marked.meaning });
  }
  /* Its equivalent is how the sentence is found on the other side: it is the
     answer to the meaning question, written in exactly that language, and it
     is what the reader would look for themselves. */
  const context = inText ? exampleOf({ sentence, translation, word: marked.text, spot: marked.meaning }) : null;
  return {
    term: citationForm(wordLanguage, marked.infinitive) || marked.headword || marked.text,
    termLanguage: wordLanguage,
    meanings: marked.meaning ? rowMeanings(marked.meaning) : meaningList(marked.note),
    meaningLanguage: reader,
    note: marked.meaning ? String(marked.note || "").trim() : "",
    context,
    seen: marked.text,
    ...(marked.headword ? { base: marked.headword } : {}),
  };
}

/* Short mode: one line of a dictionary entry. The panel's word is the one
   being learned, and the other side is always in the reader's own language.
   Where the reading was typed in that language it is the reading itself —
   the reader asked how their own word is said. Where it was in a third
   language ("checkout", looked up by a German reader learning Spanish) the
   reading is no side of this card at all: the reader's own panel holds the
   answer in their language, and that goes on the back, with the word that
   was looked up named in the explanation so the card still says where it
   came from. */
export function entryCard(item, { panelLanguage, reader, sentence, sourceLanguage, readerAlternatives }) {
  const own = !sourceLanguage || sourceLanguage === reader;
  const theirs = meaningList(readerAlternatives);
  return {
    /* The line's note tells it from the entry's other lines, which are not
       on the card: it stays behind (author 2026-11-17). */
    term: item.text,
    termLanguage: panelLanguage,
    meanings: own ? meaningList(sentence) : theirs,
    meaningLanguage: reader,
    /* The word looked up in a third language is not the reader's to learn
       here, and alone in the note it says nothing (author 2026-11-05). */
    note: "",
    /* The reader's own word, looked up, is what the card is about: kept
       first whatever the line's entry says (author 2026-11-23). */
    ...(own && String(sentence || "").trim() ? { askedFor: true } : {}),
  };
}

/* The reading itself, in short mode. Up to three words in a language being
   learned is a vocabulary item and nothing else — which is why the card is
   offered on the original field there and not on a paragraph.

   Its other side is the dictionary entry the panels already hold: the
   translations as the meaning, and the ones carrying a note on register or
   region named again underneath, because which of three words to use is the
   question the entry answers.

   Looked up in its sentence, that sentence goes along as the example — as it
   stands, without a translation: the panels hold the word's, not the
   sentence's. Improving the card adds one. */
export function readingCard({ text, sourceLanguage, reader, alternatives, verb = null, sentence = "", entry = false }) {
  /* A looked-up verb form the term below found to be one: its card is a
     verb's, base form first — the term's row has no card of its own then. */
  const list = (Array.isArray(alternatives) ? alternatives : []).filter((item) => item && item.text);
  if (verb) {
    const card = verbCard({ ...verb, form: text }, { sourceLanguage, reader, sentence, translation: "" });
    /* Looked up in its base form, the entry is the base form's own: its
       lines, notes and all, are the meaning, and a line naming the form
       would only repeat the word in front. */
    const asBase = [verb.infinitive, card.term, card.base].some((form) => form && fold(form) === fold(text));
    if (!asBase || !entry || !list.length) return card;
    return {
      ...card,
      meanings: verbMeanings(reader, meaningList(list)),
      note: String(verb.note || "").trim(),
      fromEntry: true,
    };
  }
  const context = exampleOf({ sentence, translation: "", word: text, spot: "" });
  return {
    term: text,
    termLanguage: sourceLanguage,
    /* Each translation with its note beside it, as the entry shows it. */
    meanings: meaningList(list),
    meaningLanguage: reader,
    note: "",
    context,
    /* The meanings are the dictionary entry itself, not a plain
       translation: a card made as it opens takes them (makeCard). */
    ...(entry && list.length ? { fromEntry: true } : {}),
  };
}

/* A card from the shortcut, or a blank one: whatever was selected, put on
   the side of its language, as it stands. Written in the reader's own
   language it is the meaning and the word is still to be found; anything
   else is the word. `choices` are the languages the word side may be
   switched between in the card window, and `free` is what tells that window
   a card with empty fields is still a card. `sentence` is the one the
   selection was read in, where it came along: it goes on with the word, and
   a card made as it opens takes the meaning there and translates it
   (makeCard). */
export function freeCard({ text = "", sentence = "", detected = "", reader, choices = [], own: ownChoices = [], preset = "" }) {
  const own = !!text && detected === reader;
  return {
    term: own ? "" : text,
    termLanguage: preset,
    meanings: own ? meaningList(text) : [],
    meaningLanguage: reader,
    note: "",
    context: !own && sentence ? { sentence, translation: "" } : null,
    choices,
    /* The reader's own among them, set apart in the list. */
    ownChoices,
    free: true,
  };
}

export const escapeHtml = (s) =>
  String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* A field on its way into a note: escaped, and its line breaks kept as the
   breaks a card template renders. */
export const asHtml = (s) => escapeHtml(s).replace(/\r?\n/g, "<br>");

/* Whether there is a card here at all. An empty word is nothing to learn. */
export const hasCard = (card) => !!(card && String(card.term || "").trim());

/* Whether the card can leave the window: a word without its meaning is half
   a card, and nobody can learn from its front alone. */
export const bothSides = (card) => hasCard(card) && meaningList(card.meanings).length > 0;

const fold = (s) => stripDiacritics(String(s || "")).toLowerCase().trim();

/* Which of these languages a name of Anki's is about — a field, a deck or a
   note type called "Spanisch", "Spanish vocabulary" or "Español (con
   ejemplos)" — by the languages' own names, asked as guessFieldMap asks
   them: in the reader's language, in English and in the language's own. A
   whole word of the name has to be one; "" where none is. */
export function languageNamedIn(name, codes, reader) {
  const words = ` ${fold(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ")} `;
  return (codes || []).find((code) => [reader, "en", code].filter(Boolean)
    .some((inLanguage) => {
      const named = fold(displayName(code, inLanguage));
      return named && words.includes(` ${named} `);
    })) || "";
}

/* Which of a note type's fields each of the three belongs in.

   Guessed rather than asked, because the reader can see and change the
   answer in three lists right underneath — and for Anki's own built-in note
   type the guess is simply right. Two rules, and neither of them knows a
   word of any language:

   A field named after a language takes that language. The names come from
   the packs, asked in three ways a deck might spell one — the reader's
   language, English, and the language's own — so "Spanisch", "Spanish" and
   "Español" all find the same field. This is what every vocabulary note type
   anybody builds looks like, and it is why there is no list of words like
   "front" and "back" here: such a list would be a language named outside a
   pack, and would cover the two languages it was written in and no others.

   Anything still unplaced goes by position, and where it starts counting from
   depends on what was matched. With nothing matched — Anki's `Basic`, whose
   fields are Front and Back — it counts from the first field, which is the
   right answer. With a language field found, it counts from **after** the
   last one: a note type's fields run front to back, so the explanation comes
   after the two words. Only if there is nothing after does it look at what
   came before.

   That is not a refinement, it is the difference between right and wrong on a
   real note type. On a note type with thirteen fields — `ID`, two
   language fields, `Beispiel`, then nine more — counting leftovers from
   the front put the explanation into `ID` and left `Beispiel` empty.

   The note type's **first field** is offered to the word alone. It is the
   front of the card and the field Anki judges duplicates and emptiness by, so
   it belongs to the word or to nothing — an explanation standing there is a
   card with its answer on the front. */
export function guessFieldMap(fieldNames, languages) {
  const fields = (Array.isArray(fieldNames) ? fieldNames : []).map(String);
  const [reader, ...learned] = Array.isArray(languages) ? languages : [];
  const map = { term: "", meaning: "", note: "" };

  const namesOf = (code) => {
    if (!code) return [];
    const asked = [reader, "en", code].filter(Boolean);
    return asked.map((inLanguage) => fold(displayName(code, inLanguage)));
  };
  const readerNames = namesOf(reader);
  /* Every language being learned may turn up as the word's own, and a deck
     names the field after one of them. The first match wins — a note type
     with a field per language is one deck per language anyway. */
  const learnedNames = learned.flatMap(namesOf);

  const taken = new Set();
  let lastMatch = -1;
  fields.forEach((field, index) => {
    const name = fold(field);
    if (!map.meaning && readerNames.includes(name)) {
      map.meaning = field;
      taken.add(field);
      lastMatch = index;
    } else if (!map.term && learnedNames.includes(name)) {
      map.term = field;
      taken.add(field);
      lastMatch = index;
    }
  });

  const free = (from, to) =>
    fields.slice(from, to).filter((field) => !taken.has(field));
  const left = lastMatch === -1
    ? free(0)
    : free(lastMatch + 1).concat(free(0, lastMatch));

  for (const role of CARD_FIELDS) {
    if (map[role]) continue;
    const next = left.findIndex((field) => role === "term" || field !== fields[0]);
    if (next === -1) continue;
    map[role] = left.splice(next, 1)[0];
  }
  return map;
}

/* The note Anki is handed. Only the fields the reader mapped are written —
   a role pointing at nothing is a role they said not to write, and a field of
   the note type nobody pointed at is left for whatever else fills it.

   With one exception, and it is the whole reason a card can be filed at all:
   **the note type's first field gets the word** where nothing else was mapped
   to it. Anki decides at that one field whether a note is empty and whether
   it is a duplicate, and it refuses a note whose first field is blank —
   `cannot create note because it is empty`. On a note type where
   that field is called `ID` and means nothing to a reader, so nobody would
   ever map it, and every card was refused.

   Doing it here rather than in the mapping keeps the three lists
   about the three fields a reader can see, and makes the duplicate check the
   one that is wanted: the same word twice. `order` is the note type's fields
   as Anki lists them; without it nothing is added, because the first field is
   then unknown. */
export function noteFields(card, mapping, order) {
  const fields = {};
  for (const role of CARD_FIELDS) {
    const name = mapping && mapping[role];
    if (!name) continue;
    if (role === "term") fields[name] = asHtml(withNote(card.term, card.termNote));
    else if (role === "note" && card.noteHtml !== undefined) fields[name] = card.noteHtml;
    else fields[name] = asHtml(card[role]);
  }
  const first = Array.isArray(order) ? order[0] : null;
  if (first && !(first in fields)) fields[first] = asHtml(withNote(card.term, card.termNote));
  return fields;
}
