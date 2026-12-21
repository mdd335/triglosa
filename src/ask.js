/* Asking the model, and cleaning up what comes back.

   Every function here is one question: the prompt modules hold the wording,
   the parse modules hold the reading, and this file is what sits between
   them — sending, filtering out what cannot be used, and putting the result
   in the order the text has.

   Nothing here decides what to ask for. That is run.js. */

import { orderByTextPosition, stripQuotes, wordCount } from "./text.js";
import { bareInfinitive, caseAsGiven, englishName, isSupported, languagePack, leadAsGiven, markedAsGiven, namesPersonsInBothForms, particledAlike, withoutArticle } from "./languages/index.js";
import { coversRange, longestRunInText, scatteredRunsInText } from "./match/positions.js";
import { contentWordCount, isBasicWord, isLoanword } from "./vocabulary.js";
import { MAX_VERBS, byFormLevel, grammarOf, isNonFinite, knownPerson, meaningWordCount, mergeSameVerb, parseVerbForms, parseVerbTable, withinLevel, withoutBasicVerbs, withoutInfinitives } from "./parse/verbs.js";
import { MAX_PHRASE_WORDS, MAX_WORDS, namesVerb, isOtherForm, meaningAndNote, isPassage, parseMarkedWord, withBaseMeanings, parsePassage, asksForWordClass, baseFormIn, cardBaseFormIn, dictionaryFormIn, parseWordClass, parseVerbGrammar, parseWords, namesTheLookup, withoutFormOpening, sharesContentWord, verbFormOf, withoutNestedTerms } from "./parse/words.js";
import { isBaseForm } from "./parse/terms.js";
import { asksForSynonyms } from "./parse/synonyms.js";
import { abbreviationParts, deniesAbbreviation, looksLikeAbbreviation, parseAbbreviation, spellsOut, withoutSecondMeaning } from "./parse/abbreviations.js";
import {
  findVerbsPrompt,
  pickVerbsPrompt,
} from "./prompts/verbs.js";
import { knownInput, lookupInput, shownInput, wordsPrompt } from "./prompts/words.js";
import { headwordsOf, knownEntry, knownIn, writtenAsNoun } from "./memory.js";
import {
  abbreviationPrompt,
  exampleSentenceInput,
  exampleSentencePrompt,
  explainMoreInput,
  explainMorePrompt,
  meaningPrompt,
  writtenIn,
  passagePrompt,
  synonymPrompt,
  tenseNames,
  personNames,
  verbFormPrompt,
  wordClassPrompt,
  baseFormPrompt,
} from "./prompts/marked.js";
import {
  translatePrompt,
  alternativesPrompt,
  readerSpelling,
  alternativesInput,
} from "./prompts/translation.js";
import { readTranslation } from "./parse/translation.js";
import { parseAlternatives } from "./parse/alternatives.js";
import { spellingPrompt } from "./prompts/spelling.js";
import { wordLanguageInput, wordLanguagePrompt } from "./prompts/word-language.js";
import { readSpelling, readWordLanguage } from "./spelling.js";
import { anotherMeaningInput, anotherMeaningPrompt, cardNotesInput, cardNotesPrompt, headwordPrompt, memoryHookInput, memoryHookPrompt, cardSentencePrompt } from "./prompts/card.js";
import { parseCardNotes } from "./parse/card.js";
import { bareMeanings, lineFromModel, meaningList, withNote } from "./card.js";
import { parseHeadword } from "./parse/headword.js";
import { parseExample, parseMore, readsAs, rightWayRound } from "./parse/more.js";
import { practiceFeedbackInput, practiceFeedbackPrompt, practiceGradeInput, practiceGradePrompt, practiceLength, practiceStoryInput, practiceStoryPrompt } from "./prompts/practice.js";
import { parsePracticeFeedback, parsePracticeGrade, parsePracticeStory } from "./parse/practice.js";
import { PRACTICE_SENTENCES, heldAsInSolution, storyCardsFor, storySentences, verdictByShape } from "./practice.js";
import { faultForThrow } from "./faults.js";
import { EXAMPLES_MADE, EXAMPLES_WITH_SENTENCE } from "./examples.js";


/* The room a translation gets grows with the text, or a long one is cut off
   silently. 2.5 tokens a character covers the scripts that cost most; the
   cap is what OpenAI-compatible servers commonly accept for one answer. */
export const TRANSLATION_TOKENS_MIN = 2000;
export const TRANSLATION_TOKENS_MAX = 8192;
export function translationTokens(text) {
  const wanted = Math.ceil(2.5 * String(text || "").length);
  return Math.min(TRANSLATION_TOKENS_MAX, Math.max(TRANSLATION_TOKENS_MIN, wanted));
}

/* An example sentence on a card, translated with the card's word in it
   where that reads naturally (author 2026-11-19): from the word's
   language, the word rendered by one of its meanings; into it (`toWord`),
   the word itself used. */
export async function translateCardSentence(llm, { text, termLanguage, meaningLanguage, word, meanings, toWord = false }) {
  const answer = await llm.chat({
    system: cardSentencePrompt({
      target: englishName(toWord ? termLanguage : meaningLanguage),
      word: lineFromModel(word).text,
      meanings: String(meanings || "").split(/;?[ \t]*\n/).map((line) => lineFromModel(line).text).join(";\n")
        .split(/\s*[;\n]\s*/).filter(Boolean),
      toWord,
    }),
    user: text,
    maxTokens: translationTokens(text),
  });
  return readTranslation(answer, text);
}

/* A whole text through the model — first or as the stand-in, whichever the
   reader chose. */
export async function translateText(llm, { text, target, onCut = null }) {
  const answer = await llm.chat({
    system: translatePrompt({ target: englishName(target) }),
    user: text,
    maxTokens: translationTokens(text),
    onCut,
  });
  return readTranslation(answer, text);
}

/* Up to three translations of one word, each with a note on register or
   region. Which of three words to use is exactly what a dictionary is for,
   and picking one for the reader throws that away. With the sentence the
   word stands in, the first is the one meant there (alternativesInput), and
   a note that begins with "=" is another meaning in the reader's language:
   a `gloss`, set like a translation. */
export async function alternativesFor(llm, { text, source, target, reader, sentence = "", written = "" }) {
  const raw = await llm.chat({
    system: alternativesPrompt({
      source: englishName(source),
      target: englishName(target),
      reader: englishName(reader),
      spelling: readerSpelling(reader),
      capitalisesNouns: !!languagePack(target).capitalisesNouns,
    }),
    user: alternativesInput({
      source: englishName(source),
      target: englishName(target),
      reader: englishName(reader),
      text,
      sentence,
      article: !!languagePack(target).articles && withoutArticle(source, text) !== String(text || "").trim(),
      written,
    }),
    maxTokens: 200,
    thorough: true,
  });
  const entries = parseAlternatives(raw, text, reader, target, source);
  if (!sentence) return entries;
  return entries.map((entry, i) => {
    if (!i || !entry.note) return entry;
    const gloss = MEANING_MARK.test(entry.note);
    const note = withoutLabel(entry.note.replace(MEANING_MARK, ""));
    return gloss && note && reader !== target ? { ...entry, note, gloss } : { ...entry, note };
  });
}

/* The language a word looked up in its sentence is in: the sentence's
   (`source`) or another of the reader's; "" where the answer names none.
   Asked only where the dictionaries cannot tell (src/spelling.js). */
export async function wordLanguageFor(llm, { words, sentence, source, languages }) {
  const others = (languages || []).filter((code) => code !== source && isSupported(code));
  const raw = await llm.chat({
    system: wordLanguagePrompt({ source, others }),
    user: wordLanguageInput({ sentence, words }),
    maxTokens: 8,
    temperature: 0,
  });
  return readWordLanguage(raw, [source, ...others]);
}

/* The word a looked-up text was meant to be, where it is misspelled; ""
   where it is spelled as it should be or the answer is no correction of it.
   Asked only where the spelling checker flagged it (src/spelling.js). */
export async function spellingFor(llm, { text, source }) {
  const raw = await llm.chat({
    system: spellingPrompt({ source: englishName(source) }),
    user: text,
    maxTokens: 20,
    temperature: 0,
  });
  return readSpelling(raw, text);
}

const MEANING_MARK = /^[=＝]\s*/;

/* A meaning written as "Meaning: edited", in whatever language: one word and
   a colon in front of the rest is a label, not part of it. */
function withoutLabel(note) {
  const bare = note.replace(/^[\p{L}\p{M}]+\s*[:：]\s*/u, "");
  return bare || note;
}

/* Step one of the verbs: the bare forms, nothing annotated.

   Only forms that stand in the text verbatim survive. The model otherwise
   answers with the infinitive instead of the conjugated form, and what is not
   in the text cannot be highlighted later. */
export async function findVerbForms(llm, { text, source }) {
  const raw = await llm.chat({
    system: findVerbsPrompt({ source: englishName(source) }),
    user: "Text: " + text,
    maxTokens: 200,
    thorough: true,
    temperature: 0,
  });

  return parseVerbForms(raw, text, source);
}

/* Step two: the five hardest forms annotated — form | infinitive | meaning |
   person | tense — and of them the rows the reader gets: forms hard enough
   for their level (withinLevel), the three hardest. `annotated` keeps all
   five, for measuring (tests/verb-levels.mjs).

   Sorted by text position again: the parser takes the model's line order. */
export async function chooseVerbs(llm, { text, source, reader, level, forms }) {
  const annotated = withoutInfinitives(await verbTable(llm, { text, source, reader, level, forms }), source);
  const chosen = byFormLevel(withinLevel(annotated, source, { level }), source, level).slice(0, MAX_VERBS);
  const verbs = orderByTextPosition(mergeSameVerb(chosen, text, source), text, "form");
  /* `below`: kept only by the level of grace — a form the reader has had,
     whose verb may be what is new; where the terms name it too, it is a term
     (run.js, untangle). */
  const atLevel = withinLevel(verbs, source, { level, grace: 0 });
  return { verbs: verbs.map((verb) => (atLevel.includes(verb) ? verb : { ...verb, below: true })), annotated };
}

export async function annotateVerbs(llm, options) {
  return (await chooseVerbs(llm, options)).verbs;
}

/* The verb question about the given forms, the five hardest, every line it
   answers kept: for the verb rows and for a looked-up verb form alike. */
async function verbTable(llm, { text, source, reader, level, forms }) {
  const raw = await llm.chat({
    system: pickVerbsPrompt({
      source: englishName(source),
      reader: englishName(reader),
      level,
      tenses: tenseNames(source),
      persons: personNames(source),
    }),
    user: ["Text: " + text, "Forms: " + forms.join(", ")].join("\n"),
    maxTokens: 600,
    thorough: true,
  });
  return parseVerbTable(raw, source, 5);
}

/* A lookup's term that is a verb form: the whole form, its base form,
   person and tense, and its meaning as infinitives.

   In its sentence the verb table's first question decides, the one that
   picks a text's verb forms: it names a compound tense whole with its
   auxiliary (*había llegado* for a looked-up *llegado*), and it leaves out a
   participle standing as an adjective (*muy angustiado*). The form holding
   the looked-up words is then asked about as a table row.

   Without a sentence there is no text to find forms in, and whether the term
   is one verb form at all is asked of the question a clicked word's person
   and tense come from, which answers a hyphen for anything else. Handed a
   noun straight away, the table's question makes up a verb for it
   (*fehaciente → fehacer*, *Fernweh → fernsehen*: nearly every rare word of
   run thirty-four). A participle looked up by itself is nearly always a noun
   or an adjective (*prise*, *tomada*) and is not taken for one.

   Either way a form carries one word of meaning (meaningWordCount): an
   idiom taken for a verb form reaches no question. `basic` where it is one
   of the verbs of the first weeks, which from B1 up is not worth a row
   (withoutBasicVerbs). Nothing where a question fails: the term stays as it
   came. */
async function lookupVerb(llm, { word, text, source, reader, level, lookup, inSentence }) {
  if (meaningWordCount(word.text, source) !== 1 || !languagePack(source).grammar) return {};
  let form = word.text;
  let said = null;
  if (inSentence) {
    const forms = await findVerbForms(llm, { text, source }).catch(() => []);
    form = forms.find((found) => found.split(/\s*\+\s*/).some((part) => coversRange(text, part, lookup, [source])));
    if (!form) return {};
  } else {
    said = parseVerbGrammar(await llm.chat({
      system: verbFormPrompt({ source: englishName(source), reader: englishName(reader), tenses: tenseNames(source), persons: personNames(source) }),
      user: [`Text (${englishName(source)}): ${text}`, "Word: " + word.text].join("\n"),
      maxTokens: 30,
    }).catch(() => ""));
    if (!said) return {};
  }
  const [verb] = await verbTable(llm, { text, source, reader, level, forms: [form] }).catch(() => []);
  if (!verb?.infinitive || !isBaseForm(verb.infinitive, source)) return {};
  /* Alone, a form that carries no person and is not the dictionary form
     itself is nearly always the noun or adjective it also is: *prise*,
     *tomada*, *empedernido* came back as participles. The dictionary form
     stays a verb (*madrugar*). */
  const tense = said ? said.tense : verb.tense;
  if (!inSentence && (knownPerson(said.person, source) === "participle" || isNonFinite(tense, source))
      && !namesTheLookup(verb.infinitive, word.text, source)) return {};
  /* Alone, person and tense from the question that judged the form: the
     table's gave a person to an infinitive — *madrugar*, "yo, presente". */
  const grammar = said ? grammarOf(said.person, said.tense, source) : { person: verb.person, tense: verb.tense };
  return { verb: { ...verb, ...grammar, form },
           basic: !withoutBasicVerbs([verb], source, { level, own: source === reader }).length };
}

/* An abbreviation in the word list gets its own question. Written out, it is
   worth more than any translation of the letters. Capitals only decide that
   the question is asked: where the model says the term is no abbreviation, it
   is an ordinary term, without arrow or caveat. */
export async function resolveAbbreviations(llm, { list, text, source, reader }) {
  const open = list.filter((word) => looksLikeAbbreviation(word.text));
  if (!open.length) return list;

  const plain = new Set();
  await Promise.all(open.map(async (word) => {
    try {
      const raw = await llm.chat({
        system: abbreviationPrompt({ source: englishName(source), reader: englishName(reader) }),
        user: `Text (${englishName(source)}): ${text}\nWord: ${word.text}`,
        maxTokens: 60,
      });
      if (deniesAbbreviation(raw, word.text) && !spellsOut(word.text, word.meaning)) plain.add(word);
      const expansion = parseAbbreviation(raw, word.text);
      if (expansion) word.meaning = expansion;
    } catch {
      /* No expansion is a fine answer; a confidently wrong one is not. */
    }
  }));

  for (const word of open) {
    if (plain.has(word)) continue;
    word.abbreviation = abbreviationParts(word.meaning, text, word.text, reader);
    word.meaning = word.abbreviation.text;
  }
  return list;
}

/* The word class beside a term of one word, or of a word with its article —
   asked of each at once, with the text; see asksForWordClass. A verb and a
   phrase keep the base form named for the row's arrow (`verb`,
   `phraseBase`); a noun's or an adjective's is only the vocabulary's, too
   often wrong to be shown (run 173). A question that fails leaves the class out and nothing else. */
async function classifyTerms(llm, { list, text, source }) {
  await Promise.all(list.map(async (word) => {
    if (asksPhraseBase(word.text, source)) {
      const headword = await phraseBase(llm, { term: word.text, text, source });
      if (headword) word.headword = word.phraseBase = headword;
      return;
    }
    if (!asksForWordClass(word.text, source)) return;
    try {
      const raw = await llm.chat({
        system: wordClassPrompt({ source: englishName(source), genders: languagePack(source).grammar?.genders }),
        user: `Text (${englishName(source)}): ${text}\nWord: ${word.text}`,
        maxTokens: 40,
      });
      const found = parseWordClass(raw, { term: word.text, code: source });
      if (found) word.wordClass = found;
      const headword = dictionaryFormIn(raw, { term: word.text, code: source });
      if (headword) {
        word.headword = headword;
        if (namesVerb(raw, { term: word.text, code: source })) word.verb = { infinitive: headword };
      }
    } catch {
      /* No class is an answer. */
    }
  }));
}

/* The looked-up words' base form, for finding them in the vocabulary
   ("los osos" under the card *el oso*): the same questions a term's
   base form comes from (classifyTerms). "" where none is named. */
export async function lookupBaseForm(llm, { term, text, source }) {
  const word = { text: term };
  await classifyTerms(llm, { list: [word], text: text || term, source });
  return word.headword || "";
}

/* A phrase's base form, which the word class question does not take: two
   words or more, a passage's six at most, no abbreviation, in a language
   with a pack (baseFormPrompt). Asked beside the other questions about a
   term, so nothing waits longer for it. */
const asksPhraseBase = (term, source) =>
  isSupported(source) && !asksForWordClass(term, source) && !looksLikeAbbreviation(term)
  && wordCount(term) > 1 && wordCount(term) <= MAX_PHRASE_WORDS;

async function phraseBase(llm, { term, text, source }) {
  try {
    const raw = await llm.chat({
      system: baseFormPrompt({ source: englishName(source) }),
      user: `Text (${englishName(source)}): ${text}\nWords: ${term}`,
      maxTokens: 40,
    });
    return baseFormIn(raw, { term, code: source });
  } catch {
    return "";
  }
}

/* The base form of a card's word as the reader wrote it (author
   2026-11-19): what the vocabulary finds the card by, whatever the word
   looks like — "sucio, sucia" sucio, "der/die Lehrer/in" Lehrer. "" where
   nothing came back that holds up. */
export async function cardBaseForm(llm, options) {
  return (await cardBaseFormAndKind(llm, options)).base;
}

/* The base form and, where the card names a person in both forms, whether
   it is a noun (`noun`: true, false, or null where nothing was said): the
   headword question is asked of a noun alone (author 2026-12-12, run 169). */
export async function cardBaseFormAndKind(llm, { word, source, meaning = "", meaningLanguage = "" }) {
  const term = String(word || "").trim();
  if (!term || !isSupported(source) || looksLikeAbbreviation(term)) return { base: "", noun: null };
  /* With the card's meaning, where it has one: it tells which of two words
     spelled alike is meant ("зубрил" beside "pauken" is "зубрить", not
     "зубрила"). The sentence told it too, but lost separable verbs and
     expressions as they stood in it ("brachte heraus", run 115). */
  const told = String(meaning || "").trim() && meaningLanguage && isSupported(meaningLanguage)
    ? `\nMeaning (${englishName(meaningLanguage)}): ${String(meaning).replace(/\s*;?\s*\n\s*/g, "; ").trim()}` : "";
  try {
    const raw = await llm.chat({
      system: baseFormPrompt({ source: englishName(source), inText: false, bothForms: namesPersonsInBothForms(source) }),
      user: `Words (${englishName(source)}): ${term}${told}`,
      maxTokens: 40,
    });
    /* Without the particle a dictionary writes before a verb, as the
       vocabulary compares it (memory.js) — but a word given with it keeps
       it: it is what says the word is the verb, and every question about
       the card is asked of its base form ("to bail", never the noun). */
    /* A reflexive written before the verb stays the same way ("sich
       ausruhen", run 145). */
    /* Nor a capital the word was not given with (caseAsGiven). */
    const { base, noun } = cardBaseFormIn(raw, { term, code: source });
    return { base: caseAsGiven(source, term, leadAsGiven(source, term, markedAsGiven(source, term, base))), noun: base ? noun : null };
  } catch {
    return { base: "", noun: null };
  }
}

const MAX_TERM_WORDS = 3;

/* A note written in the text's language rather than the reader's. Between
   close languages the cloud model does it although the question names the
   reader's language: of the notes under Italian and Spanish texts for a
   Portuguese reader most were Italian or Spanish (run 189). The identifier on
   this machine names the note's language: of 3,344 notes kept from earlier
   runs it caught the eight wrong ones and no other. Where it is missing or
   names nothing the packs' function words and everyday words tell, which miss
   a note in seven; a language without a pack has none and its note stands. A
   wrong catch costs one question, since an answer is taken only where it
   reads better, and a note in the neighbouring language is still more than
   none. */
const NOTE = {
  fields: ["functionWords", "auxiliaries", "conjunctions", "basicWords", "basicVerbs"],
  decisive: 1,
};
const NOTE_SURE = 0.7;

async function noteInTextLanguage(note, source, reader, identifier) {
  if (!note || !source || source === reader) return false;
  const [code, share] = ((await identifier?.identify(note).catch(() => null)) || [])[0] || [];
  if (code) return code === source && share >= NOTE_SURE;
  return isSupported(source) && readsAs(note, source, reader, NOTE) === source;
}

/* Asks once more where the answer's note is in the text's language, and keeps
   the second only where its note is not. The second question is asked warmer -
   at the usual temperature the same input came back word for word, Italian
   again - and ends on a line naming the reader's language once more
   (writtenIn). Only the second: on a picked word's first question that line
   cost the local model its base forms, which it then copied from the text
   (kündigte for kündigen, 5 of 45). */
const AGAIN = { temperature: 0.7, remind: true };

async function askedInReaderLanguage(ask, noteOf, source, reader, identifier = null) {
  const wrong = (raw) => noteInTextLanguage(noteOf(raw), source, reader, identifier);
  const first = await ask();
  if (!(await wrong(first))) return first;
  const second = await ask(AGAIN).catch(() => "");
  return noteOf(second) && !(await wrong(second)) ? second : first;
}

/* The meaning question about one word, `about` being the input that names
   it: base form, meaning and note on one line. */
function askMeaning(llm, { about, source, sourceName = "", reader, inText = true }, again = {}) {
  return llm.chat({
    temperature: again.temperature,
    system: meaningPrompt({ source: sourceName || englishName(source), reader: englishName(reader), inText }),
    user: again.remind ? [about, writtenIn(englishName(reader), "<meaning> and <note>")].join("\n") : about,
    maxTokens: 160,
  });
}

const meaningNote = (answer) => meaningAndNote(answer).note;

/* The terms whose notes came back in the text's language, each asked about
   again alone, as a picked word is. The whole list asked again was wrong as
   often as right, and put the terms that were right at stake with the rest
   (run 189). An abbreviation's meaning is resolveAbbreviations' to write. */
async function notesPutRight(llm, { list, text, source, sourceName, reader, identifier }) {
  await Promise.all(list.map(async (word) => {
    if (!(await noteInTextLanguage(word.note, source, reader, identifier))) return;
    const raw = await askMeaning(llm, { about: `Text (${sourceName}): ${text}\nWord: ${word.text}`, source, sourceName, reader }, AGAIN).catch(() => "");
    const { meaning, note } = meaningAndNote(raw);
    if (!note || (await noteInTextLanguage(note, source, reader, identifier))) return;
    word.note = note;
    if (meaning && !looksLikeAbbreviation(word.text)) word.meaning = withoutSecondMeaning(meaning, word.text);
  }));
}

/* In the reader's own language a term the model itself rates as known to
   most native speakers is no term, whatever it was listed for; in a lookup,
   one it rates as known to most learners at the reader's level. Only a
   rating given counts: a list without one keeps its items. */
export const knownToReader = (word, source, languages, lookup = null) =>
  (!!lookup || source === languages[0]) && word.known === "most";

/* The difficult words of a text.

   Invented words are dropped — highlighting works from the exact spot in the
   text, so what is not in it is useless. Basic vocabulary goes too: the ban in
   the prompt demonstrably does not hold on its own.

   A dictionary lookup asks for one term (`lookup`: the looked-up words and
   where they stand in `text`, which is their sentence where one came along
   and the words themselves otherwise; `shown`: the lines of the entry in
   the reader's language, where it stands already). A term from the sentence
   has to cover one of them.

   `known`: the forms of the words the reader said they know in this
   language (memory.js, formsIn). Those the text holds are named to the
   model, which then spends its three places on the rest, and one that
   comes back all the same is dropped. Not in a lookup: a word looked up is
   a word asked about. A form never met is found by its base form: in the
   text as Apple's tagger gives it (`based`, run.js; Mac and iPhone), and
   by the headword the word class's answer names, after it. `hidden`, where
   given, is filled with the words of the list passed over, as the list
   names them — for the window's question mark. */
export async function wordsFor(llm, { text, source, sourceName = "", languages, levels, retry, lookup = null, identifier = null, known = null, based = null, hidden = null }) {
  /* A language the app does not support has no pack and no English name; the
     name the detection found stands in for it. */
  const name = sourceName || englishName(source);
  const inSentence = !!lookup && lookup.words !== text;
  const shown = (lookup?.shown || []).filter((line) => line?.text);
  if (lookup || !known?.size) known = null;
  const knownHere = known ? knownIn(known, text, based?.text || "", source) : [];
  const passedOver = (entry, form) => {
    const word = entry?.word || form;
    if (hidden && word && !hidden.includes(word)) hidden.push(word);
  };
  for (const form of knownHere) passedOver(known.get(form), form);
  const reader = languages[0];
  const ask = (again = {}) => llm.chat({
    temperature: again.temperature,
    system: wordsPrompt({ code: source, name, languages, levels, retry, lookup: lookup && { inSentence, shown: shown.length > 0 },
                          known: knownHere.length > 0 }),
    user: [
      `Text (${name}): ${text}`,
      ...(knownHere.length ? [knownInput(knownHere)] : []),
      ...(inSentence ? [lookupInput(lookup.words)] : []),
      ...(shown.length ? [shownInput(shown)] : []),
      ...(source === reader ? [] : [writtenIn(englishName(reader), "<meaning> and <note>")]),
    ].join("\n"),
    maxTokens: 800,
  });
  /* A lookup's one term is asked again whole: its sense is held to the entry
     beside it (`shown`), which the question about a single word knows nothing
     of. */
  const raw = lookup
    ? await askedInReaderLanguage(ask, (answer) => parseWords(answer)[0]?.note, source, reader, identifier)
    : await ask();

  const dropped = [];
  let list = withoutNestedTerms(parseWords(raw)
    .filter((word) => {
      /* In its sentence a fixed expression may come in its dictionary form,
         its words standing apart there ("in Kraft treten"): found as they
         stand, all of them. */
      word.spot = (inSentence && scatteredRunsInText(text, word.text, [source])) || longestRunInText(text, word.text, [source]);
      let reason = "";
      if (!word.spot) reason = "not in the text";
      else if (isBasicWord(word.text, source)) reason = "basic vocabulary";
      else if (knownToReader(word, source, languages, lookup)) reason = "known to most readers like this one";
      else if (known && knownEntry(null, source, word.text, known, [based?.of(word.text)].filter(Boolean))) {
        reason = "known to this reader";
        passedOver(knownEntry(null, source, word.text, known, [based?.of(word.text)].filter(Boolean)), word.text);
      }
      else if (isLoanword(word.text, source)) reason = "a loanword";
      /* "rimborso potrebbe essere decurtato": half a sentence handed back as
         a term. A fixed expression carries three meaning words at most — in
         a longer text. Around a looked-up word the term is held to that
         word, and an idiom of five or six words is exactly what it is for
         ("fa acqua da tutte le parti"). */
      else if (lookup ? wordCount(word.text) > MAX_PHRASE_WORDS : contentWordCount(word.text, [source]) > MAX_TERM_WORDS) {
        reason = "a piece of a sentence";
      }
      /* Where it stands, or by its own words: a term found only in part
         still names the word. */
      /* The looked-up words named back without a note add nothing to the
         entry above them. */
      else if (lookup && !word.note && namesTheLookup(word.text, lookup.words, source)) reason = "the looked-up words, unexplained";
      else if (inSentence && !word.spot.split(/\s*\+\s*/).some((part) => coversRange(text, part, lookup, [source]))
               && !sharesContentWord(word.text, lookup.words, source)) reason = "beside the looked-up words";
      if (reason) dropped.push(`${word.text} (${reason})`);
      return !reason;
    }))
    .map((word) => ({ ...word, meaning: withoutSecondMeaning(word.meaning, word.text) }))
    .slice(0, lookup ? 1 : MAX_WORDS);

  /* Trim first, then sort: which three terms it becomes is a question of
     difficulty, and only the model knows that. The order they stand in is a
     question of the text. */
  list = orderByTextPosition(list, text, "spot");
  let found;
  [list, , found] = await Promise.all([
    resolveAbbreviations(llm, { list, text, source, reader }),
    classifyTerms(llm, { list, text, source }),
    lookup && list.length
      ? lookupVerb(llm, { word: list[0], text, source, reader, level: (levels || {})[source], lookup, inSentence })
      : {},
    lookup ? null : notesPutRight(llm, { list, text, source, sourceName: name, reader, identifier }),
  ]);
  /* A word the reader knows in another form, found by the headword now
     named: its place is lost, its row never drawn. */
  if (known) {
    list = list.filter((word) => {
      const there = word.headword && knownEntry(null, source, word.text, known, [word.headword]);
      if (there) {
        dropped.push(`${word.text} (known to this reader as ${there.word})`);
        passedOver(there, word.text);
      }
      return !there;
    });
  }
  /* A looked-up verb is drawn as one — base form, person and tense in place
     of a word class — or not at all where it is too plain for this reader.

     Not where the word class, asked beside it, names it anything but a verb:
     a word that is also a verb form (*escala*, of *escalar*) was then drawn
     as the verb, its meaning the verb's and its note, from the term's own
     answer, about the noun — a row standing against itself. The term stays
     as it came, and its class with it. An adjective does not count: one
     that is also a verb form is a participle, which has its rule above,
     and the local model called *beschwichtigte* one (run fifty-four). */
  if (found.verb && list[0].wordClass && list[0].wordClass.kind !== "adjective") found = {};
  if (found.basic) {
    dropped.push(`${list[0].text} (a basic verb)`);
    list = [];
  } else if (found.verb) {
    /* The whole form where the sentence has more of it, the meaning as the
       verb table gives it — infinitives, as on every verb row — and the
       note without an opening that names the form. */
    const { infinitive, person, tense, form, meaning } = found.verb;
    list = [{ ...list[0], text: form, spot: form.includes("+") ? list[0].spot : form,
              meaning: meaning || list[0].meaning, note: withoutFormOpening(list[0].note, infinitive, source),
              verb: { infinitive, person, tense }, wordClass: undefined }];
  } else if (lookup) {
    /* In a lookup the verb is lookupVerb's to judge, which turns away a
       participle standing alone (*prise*, *tomada*); the word class's
       verb does not stand in for it. */
    list = list.map(({ verb: _verb, ...word }) => word);
  }

  /* Nothing left after the loanword filter means the model only saw the
     foreign chunks — typical of university and government letters. A note in
     the prompt did not help, asking again pointedly did. Exactly once, and
     only in this case. */
  if (!list.length && !retry && dropped.some((entry) => entry.endsWith("(a loanword)"))) {
    return wordsFor(llm, { text, source, sourceName, languages, levels, retry: true, lookup, identifier, known, based });
  }
  return list;
}

/* Everything about the one word the reader picked out.

   The shape of the questions never changes — what rotates is which text goes
   in as "Text" and which as A and B. Picking a word inside a translation
   therefore costs not one line of prompt.

   others are the other panels in the order the prompts call A and B. A panel
   that is not there is a hyphen, which the prompts already expect.

   inText says whether the term stands in that text at all. It does for a word
   the reader clicked and it does NOT for one reached through another word's
   synonyms — and then the text is not sent at all, rather than sent along for
   the model to explain the word against. Measured, sending it is what
   produced explanations like "bezeichnet hier den Vermieter im Kontext eines
   Mietverhältnisses" for a word that was never in the text: 63 % of them.
   Without a text there is also nothing to locate, so the spot question falls
   away by itself.

   Three questions in parallel, plus a fourth. The extras catch their own
   errors: they are the additions, and an addition must not take the
   explanation down with it. */
export async function explainMarked(
  llm,
  { term, text, source, reader, others = [], inText = true, identifier = null },
) {
  const head = `Text (${englishName(source)}): ${text}`;
  if (inText && isPassage(term)) {
    return explainPassage(llm, { term, source, reader, others, head });
  }
  const meaningInput = inText
    ? [head, "Word: " + term].join("\n")
    : `Word (${englishName(source)}): ${term}`;
  const quiet = (promise) => promise.catch(() => "");
  const meaningOf = (about) => askedInReaderLanguage(
    (again) => askMeaning(llm, { about, source, reader, inText }, again), meaningNote, source, reader, identifier);

  /* An abbreviation has no synonyms, so the slot carries its expansion
     instead — a question that needs nothing but the term and goes out with
     the rest. */
  const expansion = looksLikeAbbreviation(term)
    ? quiet(llm.chat({ system: abbreviationPrompt({ source: englishName(source), reader: englishName(reader) }), user: meaningInput, maxTokens: 60 }))
    : Promise.resolve("");

  /* Person and tense go to exactly the prompt that fills the verb table — it
     answers the same question already. Whether the word is a verb at all
     nobody needs to know beforehand: the rules leave the line out if it is
     not.

     The gate is the pack's grammar table, which all eight carry. */
  const grammar = languagePack(source).grammar
    ? quiet(llm.chat({ system: verbFormPrompt({ source: englishName(source), reader: englishName(reader), tenses: tenseNames(source), persons: personNames(source) }), user: meaningInput, maxTokens: 30 }))
    : Promise.resolve("");

  /* The word class, for a word or a word with its article. Where the answers
     make it a verb, the verb's own line says more and the class is dropped. */
  const kind = asksForWordClass(term, source)
    ? quiet(llm.chat({ system: wordClassPrompt({ source: englishName(source), genders: languagePack(source).grammar?.genders, inText }), user: meaningInput, maxTokens: 40 }))
    : Promise.resolve("");

  /* A picked phrase's base form, what the vocabulary finds it by. */
  const phrase = inText && asksPhraseBase(term, source) ? phraseBase(llm, { term, text, source }) : Promise.resolve("");

  /* Several words are also translated whole, with the text: what the reader
     marked is what they want to read in their language. Not their own
     language, where the equivalent is not shown at all, and not a synonym,
     which has no text to translate it in. */
  const whole = inText && source !== reader && wordCount(term) > 1
    ? quiet(llm.chat({ system: passagePrompt({ source: englishName(source), target: englishName(reader) }), user: [head, "Passage: " + term].join("\n"), maxTokens: 200 }))
    : Promise.resolve("");

  const [meaningRaw, expansionRaw, grammarRaw, wholeRaw, kindRaw, phraseHead] = await Promise.all([
    meaningOf(meaningInput),
    expansion,
    grammar,
    whole,
    kind,
    phrase,
  ]);

  /* The one question that cannot go out with the others: a verb's synonyms
     belong to its base form, and the base form is what the meaning answer
     brings. Asked about the form in the text, the model answers in that same
     form however plainly the rules ask for a dictionary one — run
     twenty-five measured 9 % of them in the base form on the cloud model and
     22 % on the local one, against 95 % and 98 % when the base form is what
     goes in. Wording alone reached 48 % and 79 %, and on the cloud model it
     left German, Spanish and French exactly where they were.

     The text still goes with it: the sense the word carries in THIS sentence
     is what the rules pick a synonym for, and that is not the base form's
     most common one. It costs about half a second on the cloud model and a
     third of one locally, because this call waits for the meaning answer
     instead of running beside it. A word that is not a verb is asked about
     as the reader clicked it.

     Synonyms are asked for up to two words only. Above that the term is a
     phrase or a technical one, and what comes back is a paraphrase rather
     than a replacement. Not asked also means not paid for: the call is
     dropped entirely. */
  const base = verbFormOf({ meaningRaw, grammarRaw, term, code: source }).infinitive;
  const asked = base || term;
  const askedAbout = (word) => (inText ? [head, "Word: " + word].join("\n") : `Word (${englishName(source)}): ${word}`);

  /* A verb form's meanings, for the same reason: asked of "firmada", both
     models answered with the participle ("signiert") although rule 3 asks
     for an infinitive — the local model in 60 % of verb forms, the cloud
     model in 41 %; a rule naming participles moved the local model to 49 %
     and turned nouns into base forms. The same question asked once more of
     the base form, beside the synonyms, brought it to 6 % and 12 % (run
     147), at 0.6–0.9 s on the local model; its meanings are taken, the rest stays the first answer's
     (withBaseMeanings). Only where the base form is another word than the
     one picked. */
  const [thirdRaw, baseRaw] = await Promise.all([
    looksLikeAbbreviation(term)
      ? expansionRaw
      : asksForSynonyms(term)
        ? quiet(llm.chat({ system: synonymPrompt({ source: englishName(source), inText }), user: askedAbout(asked), maxTokens: 60 }))
        : "",
    isOtherForm(base, term)
      ? quiet(meaningOf(askedAbout(base)))
      : "",
  ]);

  /* Where it stands in the other panels is the word aligner's alone
     (app.js, run eighty-four): no question about it goes out. */
  return parseMarkedWord({
    meaningRaw: withBaseMeanings(meaningRaw, baseRaw),
    spotRaw: "",
    term,
    code: source,
    thirdRaw,
    grammarRaw,
    wholeRaw,
    kindRaw,
    phraseHead,
    codes: [source, ...others.map((o) => o.code)],
  });
}

/* A passage is translated and located, and nothing else: see passagePrompt.
   Translated into the reader's language — unless it already is in it, and
   then into the language of the first other panel, which is the original
   wherever the reader picked in a translation. */
async function explainPassage(llm, { term, source, reader, others, head }) {
  const target = source === reader ? others.find((o) => o.code && o.code !== reader)?.code : reader;
  if (!target) return null;
  const translationRaw = await llm.chat({
    system: passagePrompt({ source: englishName(source), target: englishName(target) }),
    user: [head, "Passage: " + term].join("\n"),
    maxTokens: 400,
  });
  return parsePassage({ translationRaw, spotRaw: "", term, target });
}

/* The longer explanation of a picked word, on the reader's request. One
   question, one paragraph, told what the short answer already said so that
   it goes past it. Asked with thinking and never checked (author
   2026-11-29, run 142): thinking, the cloud model wrote no wrong fact in 41
   and the local model no gross one, where the check of each sentence had
   dropped more right sentences than wrong ones and now and then the whole
   paragraph. `plain` says why it was written without thinking after all,
   where it was (llm.js). */
export async function explainMore(llm, { term, text, source, reader, level, meaning, note, inText = true, think = MORE_THINKING }) {
  let plain = null;
  const raw = await llm.chat({
    system: explainMorePrompt({
      source: englishName(source),
      reader: englishName(reader),
      level,
      inText,
      spelling: readerSpelling(reader),
    }),
    user: explainMoreInput({ source: englishName(source), term, text, meaning, note, inText }),
    maxTokens: MORE_TOKENS,
    ...(think ? { think, onPlain: (why) => { plain = why || { kind: "refused" }; } } : {}),
  });
  const answer = parseMore(raw);
  return answer?.text ? { text: answer.text, plain } : answer;
}

/* One more meaning for a card, in the reader's language, or "" where the
   word has none the model is sure of — the plus then leaves its field to
   the reader. A line the card already holds is none. Asked with thinking
   and never checked (author 2026-11-30, run 143): the notes' check let the
   local model's wrong meanings through and set the cloud model's right
   ones aside; thinking, the cloud model wrote no wrong one in 38 and the
   local model two or three. A failed question is none. Written as the
   card writes its meanings, a noun with its article: "Mitte" beside "la
   mitad" stood bare beside "die Hälfte". */
export async function anotherMeaning(llm, { term, source, reader, meanings, think = MEANING_THINKING }) {
  let found;
  try {
    const raw = await llm.chat({
      system: anotherMeaningPrompt({ term: englishName(source), reader: englishName(reader) }),
      user: anotherMeaningInput({ term: englishName(source), word: term, meanings }),
      maxTokens: MEANING_TOKENS,
      ...(think ? { think, onPlain: () => {} } : {}),
    });
    found = readAnotherMeaning(raw, meanings, term);
  } catch {
    return "";
  }
  if (!found) return "";
  const [line] = await asCardMeanings(llm, [lineFromModel(found)], { word: term, source, target: reader });
  /* Read again: with its article it may be a line the card holds. */
  return readAnotherMeaning(`MEANING: ${withNote(line.text, line.note)}`, meanings, term);
}

const sameLine = (line) => String(line || "").replace(/[;,.]+$/, "").trim().toLowerCase();
export function readAnotherMeaning(raw, meanings = [], term = "") {
  const line = String(raw || "").split(/\n+/).map((one) => one.replace(/\*\*/g, "").trim()).find(Boolean) || "";
  /* The local model often leaves the label off: a short line alone is the
     meaning too. */
  if (!/^MEANING\s*:/i.test(line) && (/:/.test(line) || line.split(/\s+/).length > 5)) return "";
  /* Its quotation marks, brackets and tags taken off as the entry's lines
     have theirs (stripQuotes). */
  const meaning = stripQuotes(line.replace(/^MEANING\s*:\s*/i, "")).replace(/[.;]+$/, "").trim();
  if (!meaning || /^NONE$/i.test(meaning)) return "";
  /* The same line, or the same line with another bracket, is nothing new. */
  const bare = (line) => sameLine(String(line).replace(/\([^)]*\)/g, " ")).replace(/\s+/g, " ").trim();
  const lastWord = (line) => bare(line).split(" ").pop() || "";
  const held = meanings.flatMap((one) => String(one).split(/[;,]/)).map(bare).filter(Boolean);
  const said = bare(meaning);
  if (held.includes(said)) return "";
  /* The word itself, with an article of the reader's language before it,
     is no meaning. */
  return term && lastWord(meaning) === lastWord(term) ? "" : meaning;
}

/* A memory hook for a word the reader keeps forgetting: `{ cue, picture }`,
   the word that sounds like it and the scene joining it to the meaning, or
   null. Made up on purpose and shown as made up, so not checked; one that
   names the word's own translation as its sound-alike is no hook. */
export async function memoryHook(llm, { term, source, reader, meaning }) {
  const raw = await llm.chat({
    system: memoryHookPrompt({ source: englishName(source), reader: englishName(reader) }),
    user: memoryHookInput({ source: englishName(source), term, meaning }),
    maxTokens: 160,
    /* A hook is worth having for being unexpected. */
    temperature: 0.9,
  });
  const line = String(raw || "").split(/\n+/).map((one) => one.trim()).find((one) => one.includes("|")) || "";
  const [cue, ...rest] = line.replace(/^\s*(?:\*\*)?[\p{L} ]{2,12}:(?:\*\*)?\s*/u, "").split("|");
  const word = stripTip(cue).replace(/^["„“«']|["“”»']$/g, "").trim();
  const picture = stripTip(rest.join("|"));
  if (!word || !picture) return null;
  const said = (text) => String(text || "").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
  if (String(meaning || "").split(/[;,\n]/).some((one) => said(one) && said(one) === said(word))) return null;
  return { cue: word, picture };
}

/* What a model writes around its sentences — a label, a list's mark,
   quotation marks round the whole — taken off. */
function stripTip(raw) {
  return String(raw || "")
    .replace(/^\s*(?:\*\*)?[\p{L} ]{2,12}:(?:\*\*)?\s*/u, (label) => (/[.!?]/.test(label) ? label : ""))
    .split(/\n+/).map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean).join(" ")
    .replace(/^["„“«]([^"„“”«»]*)["“”»]$/su, "$1")
    .replace(/\*\*/g, "")
    .trim();
}

/* One more example sentence, on the reader's request or as a card is made:
   one plain question, unchecked (author 2026-11-29, run 139). The ones
   already shown go with it, because what makes another one worth asking for
   is that it is unlike them; and it shows the next of the word's meanings,
   so a second sentence takes the second meaning rather than the first again
   (exampleMeaning). One written in the reader's language is asked again,
   told it. */
export async function addExample(llm, { term, source, reader, level, meaning = "", examples = [] }) {
  const shown = (examples || []).filter((one) => one?.sentence);
  const system = exampleSentencePrompt({
    source: englishName(source),
    reader: englishName(reader),
    level,
    spelling: readerSpelling(reader),
  });
  const told = [...shown];
  for (let attempt = 0; attempt < EXAMPLE_TRIES; attempt++) {
    const written = parseExample(await llm.chat({
      system,
      user: exampleSentenceInput({ source: englishName(source), term, meaning: exampleMeaning(meaning, shown.length), examples: told }),
      maxTokens: 150,
      /* Raised, for a sentence unlike the ones before it; not as far as 0.8,
         where agreement broke now and then (run 139). */
      temperature: 0.5,
    }));
    if (!written?.sentence) continue;
    const found = rightWayRound(written, source, reader);
    if (found?.sentence) return source === reader ? { ...found, translation: "" } : found;
    told.push(written);
  }
  return null;
}

const EXAMPLE_TRIES = 2;

/* The meaning the next example shows: the word's meanings in turn, by how
   many examples are there already. A card joins its lines with semicolons,
   the reading window its two meanings with a comma; a comma inside brackets
   belongs to its meaning's note. */
export function exampleMeaning(meaning, count) {
  const all = String(meaning || "").split(/[;,\n](?![^()]*\))/).map((one) => one.trim()).filter(Boolean);
  return all.length ? all[count % all.length] : "";
}

/* What a card's arrows write and what a card is made of as it opens are
   the same questions (author 2026-11-22, run 115): the word's meanings, the
   word for a meaning, the sentence's translation. Each is asked here once,
   for the card form's arrows (src/ui/card-improver.js, fillerFor) and for
   `makeCard` below alike. */
const LOOKED_UP_WORDS = 3;
const FILLED_MEANINGS = 2;

/* How long a text is for being looked up: the particle before a verb is no
   word of its own ("to get rid of" is looked up as "get rid of" was). */
const lookedUpWords = (code, text) => wordCount(bareInfinitive(code, text));

/* The lines a dictionary gives a card's word: the entry short mode asks
   for, its first two lines with their notes, where the word is short
   enough to be looked up — with the sentence it came in, where there is
   one, so the sense there comes first, its note left off (beside a
   sentence it says only "here"); a plain translation otherwise.
   `[{ text, note }]`, empty where nothing came. */
async function dictionaryLines(llm, { word, source, target, reader = target, sentence = "", written = "" }) {
  const said = String(word || "").trim();
  if (!said) return [];
  const entries = lookedUpWords(source, said) <= LOOKED_UP_WORDS
    ? await alternativesFor(llm, { text: said, source, target, reader, sentence, written }).catch(() => [])
    : [];
  const lines = entries.filter((entry) => entry.text).slice(0, FILLED_MEANINGS)
    .map((entry, at) => ({ text: entry.text, note: sentence && !at ? "" : entry.note || "" }));
  if (lines.length) return lines;
  const plain = String(await translateText(llm, { text: said, target }) || "").trim();
  return plain ? [{ text: plain, note: "" }] : [];
}

/* Each line written as the card writes its word, in a language whose card
   names a person in both forms: a noun with its article where the pack
   names articles, a person in both forms (headwordPrompt); the note kept
   beside it. What is too long to be a headword stays as it is
   (cardHeadword). */
async function asHeadwords(llm, lines, code) {
  if (!namesPersonsInBothForms(code)) return lines;
  const written = await Promise.all(lines.map(async (line) => ({ ...line, text: await cardHeadword(llm, { word: line.text, source: code }) })));
  /* The man's and the woman's form come back as the same pair: it stands once. */
  return written.filter((line, at) => !written.slice(0, at).some((one) => one.text === line.text));
}

/* A word that opens with the particle its language writes before a verb
   is that verb, and its meanings are no nouns: "colar" beside "to stick"
   is "to glue", never "o colar", the necklace. */
const byItsParticle = (code, word) => bareInfinitive(code, word) !== String(word || "").trim();

const hasArticle = (code, text) => withoutArticle(code, String(text || "").replace(/^([^\s/]+)\/[^\s/]+\s+/, "$1 ")) !== String(text || "").trim();

/* A card's first meaning keeps no note. The dictionary entry is written
   for the dictionary mode, where a note on nearly every line is wanted, and
   the note most often empty of use — "usual", "Standard" — is the first
   line's, the one line the entry lets call itself the usual one; beside a
   sentence it says only "here". The lines after it keep theirs: what sets
   them apart from the first (author 2026-11-25, run 123). */
const firstBare = (lines) => lines.map((line, at) => (at ? line : { ...line, note: "" }));

/* A card's meanings written as the card writes its word: each as a
   headword — unless the word is plainly no noun (`noun` false): "braun"
   beside "moreno" is no "der Braune", nor where its particle makes it a
   verb. One rule for the card as it is made, the word's arrow and the
   meanings' plus. */
async function asCardMeanings(llm, lines, { word, source, target, noun = null }) {
  return noun === false || byItsParticle(source, word) ? lines : asHeadwords(llm, lines, target);
}

/* A card's word's meanings, as its arrow writes them: the dictionary's
   lines, each written as the card writes its meanings. `{ text, note }`
   each, the first without a note (firstBare). `own`, the meanings the
   reader wrote beside the word, come back after them written alike: a
   meaning typed takes its article as the others have theirs. */
export async function cardMeanings(llm, { word, source, target, reader = target, sentence = "", noun = null, own = [] }) {
  const lines = firstBare(await dictionaryLines(llm, { word, source, target, reader, sentence }));
  return meaningList(await asCardMeanings(llm, [...lines, ...meaningList(own)], { word, source, target, noun }));
}

/* The word for a meaning, as the meaning's arrow writes it: the
   dictionary's first line the other way, or a plain translation, written
   as the card writes its word where its meanings say what it is. */
export async function cardWordFor(llm, { meaning, source, target }) {
  const said = String(meaning || "").trim();
  if (!said) return "";
  const entries = wordCount(said) <= LOOKED_UP_WORDS
    ? await alternativesFor(llm, { text: said, source, target, reader: source }).catch(() => [])
    : [];
  const word = entries.find((entry) => entry.text)?.text || String(await translateText(llm, { text: said, target }) || "").trim();
  return word ? cardHeadwordBeside(llm, { word, source: target, meaning: said, meaningLanguage: source }) : "";
}

/* A card made as it opens (author 2026-11-19), out of the card form's own
   questions and nothing of its own (author 2026-11-22, run 115) — as if the
   reader pressed its buttons:

   1. the word's base form, as the base form's line asks it (Q17), with
      the meaning it brought, or,
      where only a meaning stands, the word for it, as the meaning's arrow;
   2. the base form as a headword, and the word's meaning as its arrow
      writes it, with the sentence it came in — the meanings it brought
      are written anew, the sense in the sentence first; where only a
      meaning stood, it stays and the word's further meanings join it;
   3. its sentence translated with the card's word in it, as the
      sentence's arrow; then the card is handed on (`onFirst`);
   4. its notes, as the notes' plus, and its examples, as the examples'
      plus, one after the other up to two, the card's own kept; none
      where the reader switched them off (`examples`, author 2026-12-06).

   Answers the card's fields, or null where nothing usable came back — the
   card on screen then stays as it is. */
export async function makeCard(llm, card, { level, onFirst = null, examples: writeExamples = true }) {
  const termLanguage = card.termLanguage;
  const meaningLanguage = card.meaningLanguage;
  const given = String(card.term || "").trim();
  let broughtList = meaningList(card.meanings);
  const brought = bareMeanings(broughtList).trim();
  const sentence = String(card.context?.sentence || "").trim();
  let word;
  let lines;
  /* Every meaning the card had on its way, for writing the kept ones alike. */
  let candidates = broughtList;
  if (given) {
    const formed = await cardBaseFormAndKind(llm, { word: given, source: termLanguage, meaning: brought, meaningLanguage });
    const base = formed.base || withoutArticle(termLanguage, given) || given;
    /* A word the base form question called no noun is asked no headword:
       "rubio" beside "blond" stays "rubio", and its meanings stay as they
       are (author 2026-12-12, run 169). */
    const notNoun = formed.noun === false;
    /* The sense in the sentence first, then a second (author 2026-11-22):
       a rare sense in the text ("observación", "Anmerkung") would otherwise
       leave the card without the usual one ("Beobachtung"). */
    /* An expression too long to be looked up keeps the meaning it brought:
       translated alone, out of its text, it read word for word ("Sabbern
       vor Verlangen" for "caérsele a alguien la baba", run 115). */
    const keptMeaning = lookedUpWords(termLanguage, base) > LOOKED_UP_WORDS && brought ? [{ text: broughtList[0].text, note: "" }] : null;
    /* The dictionary mode's entry, brought for a word already in its base
       form, is the answer the entry's question would give again (author
       2026-11-23): its lines are taken, notes and all, the first's note
       left beside a sentence as the question leaves it. */
    const bare = (text) => withoutArticle(termLanguage, String(text || "")).trim().toLowerCase();
    const entryLines = !keptMeaning && card.fromEntry && brought && bare(base) === bare(given)
      ? broughtList.slice(0, FILLED_MEANINGS).map((line, at) => (sentence && !at ? { ...line, note: "" } : line))
      : null;
    /* The meanings the row brought stand as the text has them
       ("zusammengefasste" beside "conjuntas"): each goes into its own base
       form, as the card's word does, asked beside the other questions so
       nothing waits longer for it. */
    /* One rule for what a card brings (author 2026-12-01): a meaning a model
       already wrote as a base form is taken — a verb's, which every verb
       row and picked verb writes as infinitives, and the entry above —
       anything standing as it was met is asked, the reader's own word
       looked up included ("Notizen" became "die Notizen"). */
    const rowed = !keptMeaning && !entryLines && !card.verb;
    /* Written in more than one form without an article ("medio / media"),
       the headword is asked first: where it names no person's pair, the
       dictionary is told the word is no noun (headwordBesideForms). */
    const namedFirst = !notNoun && writtenAsNoun(termLanguage, given) === false ? await cardHeadword(llm, { word: base, source: termLanguage }) : "";
    const noNoun = !!namedFirst && headwordBesideForms(termLanguage, given, namedFirst, base) === base;
    const [named, looked, broughtLines] = await Promise.all([
      notNoun ? base : namedFirst || cardHeadword(llm, { word: base, source: termLanguage }),
      keptMeaning || entryLines || dictionaryLines(llm, { word: base, source: termLanguage, target: meaningLanguage, sentence, written: noNoun ? given : "" }),
      Promise.all(broughtList.map(async (line) => ({
        text: (rowed && lookedUpWords(meaningLanguage, line.text) <= LOOKED_UP_WORDS
          && await cardBaseForm(llm, { word: line.text, source: meaningLanguage, meaning: base, meaningLanguage: termLanguage })) || line.text,
        note: "",
      }))),
    ]);
    /* A further meaning the card brought — the clicked word's row shows two
       — stands second, before the entry's own: the reader saw it there, and
       the entry's second line is now and then a near-synonym of the first
       ("Anmerkung; Bemerkung" where the row said "Anmerkung, Beobachtung",
       author 2026-11-22, run 118). */
    /* One opening as the entry's first line is taken for a form of it: a
       panel's word comes as the text has it ("Arme" beside "Arm"). Read
       without the particle before a verb, which every verb of its
       language opens with ("to miss" is no form of "to waste"). */
    const key = (text) => bareInfinitive(meaningLanguage, withoutArticle(meaningLanguage, text)).toLowerCase();
    const others = keptMeaning || entryLines || card.askedFor || !looked.length ? []
      : broughtLines.filter((line) => key(line.text).slice(0, 3) !== key(looked[0].text).slice(0, 3));
    /* The reader's own word looked up, a line of its entry made a card of:
       that word first, the line's own meanings after it. */
    const found = firstBare((card.askedFor && broughtLines.length ? [...broughtLines, ...looked] : [...looked.slice(0, 1), ...others, ...looked.slice(1)])
      .filter((line, at, all) => all.findIndex((one) => key(one.text) === key(line.text)) === at)
      .slice(0, FILLED_MEANINGS));
    const headword = noNoun || notNoun ? base : named;
    /* The word side tells whether the meanings are nouns, where its
       language names articles, and the meanings tell the word side. */
    let ownSays = null;
    if (notNoun) ownSays = false;
    else if (languagePack(termLanguage).definiteArticles && wordCount(base) <= 3) ownSays = headword !== base;
    const written = await asCardMeanings(llm, found, { word: base, source: termLanguage, target: meaningLanguage, noun: ownSays });
    const theirsSay = languagePack(meaningLanguage).definiteArticles && written.length
      ? written.some((line) => hasArticle(meaningLanguage, line.text)) : null;
    candidates = [...looked, ...broughtLines];
    word = besideItsMeanings(headword, base, theirsSay);
    lines = theirsSay === false && ownSays ? found : written;
  } else if (brought) {
    /* A meaning selected stands as it was met: in its base form first, so
       the word is found for that (author 2026-12-01). */
    broughtList = await Promise.all(broughtList.map(async (line) => ({
      ...line,
      text: (lookedUpWords(meaningLanguage, line.text) <= LOOKED_UP_WORDS
        && await cardBaseForm(llm, { word: line.text, source: meaningLanguage })) || line.text,
    })));
    word = await cardWordFor(llm, { meaning: bareMeanings(broughtList).trim(), source: meaningLanguage, target: termLanguage });
    if (!word) return null;
    /* The word is looked up as the other way does it, without its article
       or a person's second form: given "el niño / la niña", the entry
       mirrored them ("the boy / the girl", run 152). */
    const looked = withoutArticle(termLanguage, word.split(/\s+\/\s+/)[0].replace(/^([^\s/]+)\/[^\s/]+\s+/, "$1 ")).trim() || word;
    /* Whether the meanings are nouns, as the other way tells it: the word's
       article where its language names articles, else their own. The
       selected meaning is written as the further ones are ("Notiz; die
       Note", run 152). */
    const noun = languagePack(termLanguage).definiteArticles ? hasArticle(termLanguage, word) : null;
    const key = (line) => withoutArticle(meaningLanguage, line.text).toLowerCase();
    const [own, found] = await Promise.all([
      asCardMeanings(llm, broughtList, { word, source: termLanguage, target: meaningLanguage, noun }),
      cardMeanings(llm, { word: looked, source: termLanguage, target: meaningLanguage, noun }).catch(() => []),
    ]);
    const further = found.filter((line) => !own.some((one) => key(one) === key(line)));
    lines = [...own, ...further].slice(0, Math.max(FILLED_MEANINGS, own.length));
  } else {
    return null;
  }
  if (!word || !lines.length) return null;
  lines = meaningList(lines);
  const alike = particledAlike(meaningLanguage, lines.map((line) => line.text), candidates.map((line) => line.text));
  lines = lines.map((line, at) => ({ ...line, text: alike[at] }));
  const bareLines = bareMeanings(lines, "; ");

  const translation = sentence && !card.context?.translation
    ? String(await translateCardSentence(llm, { text: sentence, termLanguage, meaningLanguage, word, meanings: bareLines }).catch(() => "") || "").trim()
    : String(card.context?.translation || "").trim();
  const context = sentence ? { sentence, translation } : null;
  const had = (Array.isArray(card.examples) ? card.examples : []).filter((one) => String(one?.text || one?.translation || "").trim());
  onFirst?.({
    term: word,
    ...(card.termNote ? { termNote: card.termNote } : {}),
    meanings: lines,
    note: String(card.note || ""),
    context,
    examples: had,
    base: word,
  });

  /* The card's own examples translated, either way, with its word in them. */
  const translating = Promise.all(had.map(async (one) => {
    const text = String(one.text || "").trim();
    const given = String(one.translation || "").trim();
    if (text && given) return { text, translation: given };
    const found = String(await translateCardSentence(llm, {
      text: text || given, termLanguage, meaningLanguage, word, meanings: bareLines, toWord: !text,
    }).catch(() => "") || "").trim();
    return text ? { text, translation: found } : { text: found, translation: given };
  }));
  const kept = await translating;
  /* The examples' plus, asked as often as there is room, each told the
     examples already there. A card that brought its sentence from a text
     gets one more beside it, not two (author 2026-11-25); the text's
     sentence is not among those told, nor counted for the meaning: it may
     show a rare sense or an odd form (author 2026-11-29). */
  const examples = [...kept];
  const made = !writeExamples ? 0 : sentence ? EXAMPLES_WITH_SENTENCE : EXAMPLES_MADE;
  const shown = () => examples.map((one) => ({ sentence: one.text, translation: one.translation }));
  while (examples.length < made) {
    const found = await addExample(llm, {
      term: word, source: termLanguage, reader: meaningLanguage, level, meaning: bareLines, examples: shown(),
    }).catch(() => null);
    if (!found?.sentence) break;
    examples.push({ text: found.sentence, translation: found.translation || "" });
  }
  /* No notes: they are asked on their own button, the reader choosing to
     wait for them (author 2026-11-29). A note beside the word is the
     reader's and stays. */
  return {
    term: word,
    ...(card.termNote ? { termNote: card.termNote } : {}),
    meanings: lines,
    note: String(card.note || ""),
    context,
    examples,
    base: word,
  };
}

/* A card's notes, of the word and its meaning alone, on the notes' AI
   button (author 2026-11-29): asked with thinking and never checked —
   thinking, the model tests each note itself (cardNotesPrompt, run
   138). `{ text, plain }`: the notes as one paragraph, "" where the
   word needs none, and why they were written without thinking after all,
   where they were (llm.js) — the reader is told, as under a story. Asked
   once more where the question failed or came back empty — "NONE" is an
   answer — but not after a timeout: the reader has waited long enough. */
export async function cardNotes(llm, { termLanguage, meaningLanguage, word, meaning, think = NOTES_THINKING }) {
  const term = englishName(termLanguage);
  const reader = englishName(meaningLanguage);
  const articles = !!languagePack(termLanguage).definiteArticles;
  const asked = { term, reader, word, meaning: String(meaning || "").replace(/\n/g, " ") };
  let plain = null;
  let fault = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    plain = null;
    try {
      const answer = await llm.chat({
        system: cardNotesPrompt({
          term,
          reader,
          spelling: readerSpelling(meaningLanguage),
          articles,
          bothForms: namesPersonsInBothForms(termLanguage) && /\//.test(word),
        }),
        user: cardNotesInput(asked),
        maxTokens: NOTES_TOKENS,
        ...(think ? { think, onPlain: (why) => { plain = why || { kind: "refused" }; } } : {}),
      });
      if (String(answer || "").trim()) return { text: parseCardNotes(answer).notes.join(" "), plain };
    } catch (error) {
      fault = error;
      if ((error?.fault || faultForThrow(error)).kind === "timeout") break;
    }
  }
  if (fault) throw fault;
  return { text: "", plain };
}

/* A card's headword held against the word as the reader wrote it (author
   2026-12-06): written in more than one form without an article ("medio /
   media", "medio/a"), it is no noun but a person's, so a headword naming one
   noun alone ("el medio") is another word spelled alike, and the base form
   stands. */
export function headwordBesideForms(language, given, headword, base) {
  return writtenAsNoun(language, given) === false && headwordsOf(language, headword).length < 2 ? base : headword;
}

/* What is short enough to be a headword. */
const HEADWORD_MOST_WORDS = 3;
export const HEADWORD_TOKENS = 40;

/* A card's base form as the card writes its word (author 2026-11-19): a
   noun with its article, a person in both forms — the headword question
   asked of the base form alone; in Russian and Arabic, which name no
   articles, only the person's pair (author 2026-12-12). The base form as
   it came where the language has neither or the question fails. */
export async function cardHeadword(llm, { word, source }) {
  const term = String(word || "").trim();
  if (!term || !namesPersonsInBothForms(source) || term.split(/\s+/).length > HEADWORD_MOST_WORDS) return term;
  try {
    const articles = !!languagePack(source).definiteArticles;
    const raw = await llm.chat({ system: headwordPrompt({ language: englishName(source), articles }), user: term, maxTokens: HEADWORD_TOKENS });
    return parseHeadword(raw, term, source);
  } catch {
    return term;
  }
}

/* A card's word written as its headword where the card's meanings say what
   it is (author 2026-11-19): a word that is an adjective or a noun
   ("ingenuo") takes its articles only where its meanings are nouns too —
   a meaning with its article, or one the headword question gives one —
   and a person's two forms only where they plainly are: a meaning in a
   language without articles tells nothing, and without meanings there is
   no pair. Rather a pair too few than one too many. The meanings are asked
   about only where the word took something. */
const MEANINGS_ASKED = 3;
export async function cardHeadwordBeside(llm, { word, source, meaning = "", meaningLanguage = "" }) {
  const term = String(word || "").trim();
  const headword = await cardHeadword(llm, { word: term, source });
  if (headword === term) return term;
  const lines = String(meaning || "").split(/;?[ \t]*\n|;\s*/).map((line) => line.trim()).filter(Boolean).slice(0, MEANINGS_ASKED);
  const told = lines.length && meaningLanguage && meaningLanguage !== source && languagePack(meaningLanguage).definiteArticles;
  let noun = null;
  if (told) {
    /* "der/die Studierende": two articles with a stroke are one. */
    const articled = (line) => withoutArticle(meaningLanguage, line.replace(/^([^\s/]+)\/[^\s/]+\s+/, "$1 ")) !== line.replace(/^([^\s/]+)\/[^\s/]+\s+/, "$1 ");
    const nouns = await Promise.all(lines.map(async (line) => articled(line)
      || (await cardHeadword(llm, { word: line, source: meaningLanguage })) !== line));
    noun = nouns.some(Boolean);
  }
  return besideItsMeanings(headword, term, noun);
}

/* The word side's headword held against what the meanings say (`noun`:
   true, false, or null where their language names no articles, or there
   are none): no article and no pair where the meanings are plainly no
   nouns ("ingenuo" beside "naiv", run 111); otherwise the headword as it
   came, a person's two forms included — dropped where the meanings told
   nothing, a learner reading English meanings lost "el abogado / la
   abogada" and every article with it (author 2026-11-22, run 115). Shared
   by the base form's line, the meaning's arrow and the card as it is
   made. */
function besideItsMeanings(headword, term, noun) {
  return noun === false ? term : headword;
}

/* How hard the story's question thinks; the room for it is added where it is
   asked (llm.js). */
export const STORY_THINKING = "low";
/* The notes' question thinks as the story's does (author 2026-11-29). */
export const NOTES_THINKING = "low";
/* The longer explanation's too (author 2026-11-29, run 142). */
export const MORE_THINKING = "low";
const MORE_TOKENS = 400;
/* A card's further meaning's too (author 2026-11-30, run 143). */
export const MEANING_THINKING = "low";
const MEANING_TOKENS = 60;
/* The feedback on a sentence practised too (author 2026-12-01). */
export const FEEDBACK_THINKING = "low";
const FEEDBACK_TOKENS = 300;
const NOTES_TOKENS = 400;

/* A story for the reviews in sentences (src/practice.js): written round the
   learner's words, in the language being learned with a translation per
   sentence, the words found again in both — in one question, asked with
   thinking (author 2026-11-29: a story with a thread is worth the wait).
   `[{ sentence, translation, words }]` (storySentences), with `plain`
   saying why it was written without thinking where it was (llm.js), or
   null where nothing came through. Each word is `{ word, meaning }`: `words` to be
   used, `further` where the story needs them, numbered after them;
   exactly `most` sentences asked for. The model is given each word
   without its article and every meaning it has: given "el brazo", it
   reached for the article too, and two meanings of several left it free
   to use one the reader does not learn. */
export async function practiceStory(llm, { source, reader, level, words, further = [], wish = "", most = PRACTICE_SENTENCES, think = STORY_THINKING }) {
  const named = { source: englishName(source), reader: englishName(reader) };
  const bare = (one) => ({
    word: withoutArticle(source, one.word) || one.word,
    meaning: String(one.meaning || "").split(";").map((sense) => withoutArticle(reader, sense.trim())).filter(Boolean).join("; "),
  });
  const system = practiceStoryPrompt({
    ...named,
    level,
    maxWords: practiceLength(level),
    sentences: most,
    wish: !!String(wish).trim(),
    must: words.length > 0,
    may: further.length > 0,
    mayMost: Math.max(1, storyCardsFor(most) - words.length),
    spelling: readerSpelling(reader),
  });
  const user = practiceStoryInput({ ...named, words: words.map(bare), further: further.map(bare), wish: String(wish).trim() });
  const all = [...words, ...further];
  const names = all.map((one) => bare(one).word);
  /* Written the wrong way round, a sentence is turned back; written in the
     reader's language on both lines, it goes. No more sentences than asked
     for. */
  const read = (raw) => {
    const blocks = parsePracticeStory(raw, all.length, names)
      .filter((one) => /\p{L}/u.test(one.sentence))
      .map((one) => {
        const turned = rightWayRound(one, source, reader);
        return turned ? { ...one, sentence: turned.sentence, translation: turned.translation } : null;
      })
      .filter(Boolean);
    return storySentences(blocks, all).slice(0, most);
  };
  /* Why the story was written without thinking after all, where it was:
     the reader is told (author 2026-11-29), its quality may suffer. */
  let plain = null;
  const write = () => llm.chat({
    system,
    user,
    maxTokens: 120 + 110 * most,
    /* A story is worth reading for not being the same each time. */
    temperature: 0.8,
    think,
    onPlain: (why) => { plain = why || { kind: "refused" }; },
  });
  /* Written; where nothing came of it, written once more. */
  let story = read(await write());
  if (!story.length) {
    plain = null;
    story = read(await write());
  }
  return story.length ? Object.assign(story, { plain }) : null;
}

/* The reader's own version of a sentence, either way round, judged word by
   word: `{ verdicts }` (parse/practice.js). Each word is `{ word,
   meaning, form }`, the form it takes in the sentence the reader was to
   write. */
export async function gradePractice(llm, { source, reader, way = "produce", shown, solution, words, attempt }) {
  const named = { source: englishName(source), reader: englishName(reader) };
  const raw = await llm.chat({
    system: practiceGradePrompt({ ...named, way }),
    user: practiceGradeInput({ ...named, way, shown, solution, words, attempt }),
    maxTokens: 30 + 12 * words.length,
    temperature: 0,
  });
  const judged = parsePracticeGrade(raw, words.length);
  /* A word left without a line — the local model drops the last now and
     then — is judged by shape; and one called missing that stands in the
     reader's sentence all the same is no more than in a wrong form (the
     local model called "abre" missing where "abrir" was asked). */
  return {
    ...judged,
    verdicts: judged.verdicts.map((verdict, index) => {
      const shape = verdictByShape(attempt, words[index].form, words[index].word);
      if (!verdict) return shape;
      /* Only where the word itself was to be written: put into the reader's
         language, a word like the expected one may mean something else. The
         solution's form standing in the reader's sentence as in the
         solution, with its neighbour, but for accents, is right, whatever the
         model called it. */
      if (way === "produce" && verdict !== "right" && heldAsInSolution(attempt, words[index].form, solution)) return "right";
      return way === "produce" && verdict === "missing" && shape !== "missing" ? "form" : verdict;
    }),
  };
}

/* Feedback on the reader's own version of a sentence practised, on their
   request (practiceFeedbackPrompt): `{ lines, plain }`, `plain` saying why
   it was written without thinking where it was (llm.js), or null where
   nothing usable came back. Asked with thinking and never checked. */
export async function practiceFeedback(llm, { source, reader, level, way = "produce", shown, solution, attempt, think = FEEDBACK_THINKING }) {
  let plain = null;
  const named = { source: englishName(source), reader: englishName(reader) };
  const raw = await llm.chat({
    system: practiceFeedbackPrompt({ ...named, level, way, spelling: readerSpelling(reader) }),
    user: practiceFeedbackInput({ ...named, way, shown, solution, attempt }),
    maxTokens: FEEDBACK_TOKENS,
    ...(think ? { think, onPlain: (why) => { plain = why || { kind: "refused" }; } } : {}),
  });
  const lines = parsePracticeFeedback(raw);
  return lines.length ? { lines, plain } : null;
}
