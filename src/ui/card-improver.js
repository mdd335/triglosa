/* What makes a card as it opens, and what writes a field on a plus or an
   arrow, where there is a model to ask and a language to ask it about.
   Whoever shows the card reads the endpoint and the key for itself, the
   way it reads the settings. A fault is worded here, in the reader's
   language, so the card only has to show the sentence. */

import { ensureTranslationHelper, modelFetch, spellingChecker, translationFetch } from "../platform/env.js";
import { HELPER_URL, PAIR_DOWNLOADABLE, PAIR_UNSUPPORTED, createTranslationBackend } from "../platform/translation.js";
import { loadApiKey } from "../platform/keychain.js";
import { createLlmBackend } from "../platform/llm.js";
import { addExample, anotherMeaning, cardBaseFormAndKind, cardHeadwordBeside, cardMeanings, cardNotes, cardWordFor, explainMarked, explainMore, gradePractice, headwordBesideForms, makeCard, memoryHook, practiceFeedback, practiceStory, spellingFor, translateCardSentence, translateText } from "../ask.js";
import { answerKey, kept } from "../kept-answers.js";
import { bareMeanings, lineFromModel, meaningList, meaningsText, notedLines, startingSmall } from "../card.js";
import { deviceHeadword } from "../base-form.js";
import { faultOf } from "../faults.js";
import { isChoosable, isSupported, languageLabel, withoutArticle } from "../languages/index.js";
import { cardSlip, checkerOffer, mayBeMisspelled, spellingLanguages, spellingWords } from "../spelling.js";
import { levelFor, modelConsentFor } from "../settings.js";
import { onPhone, onWindows } from "../system.js";
import { faultText, labels } from "./labels.js";

const letters = (value) => (String(value || "").match(/\p{L}/gu) || []).length;

/* Without an AI model, Apple's translation writes the side a card is
   missing (author 2026-11-05): the word's meaning in the reader's language,
   or the word for a meaning they typed — and the translation behind the
   sentence a looked-up word brought along, as an improved card has it.
   Nothing more — no explanation, no better word — and only where one side
   stands and the other is empty, or the sentence stands untranslated.
   Windows has no such translation. `by` tells the card whose it is. A
   pack that can be downloaded and is not is said by name, with where to
   load it; `backend` stands in for Apple in a test. */
export function deviceCompleter(card, { reader = "", backend = null } = {}) {
  if (onWindows() || !card.termLanguage || !card.meaningLanguage || card.termLanguage === card.meaningLanguage) return null;
  const missing = (current) => {
    const said = bareMeanings(current.meanings);
    const term = letters(current.term) >= 2 && !said;
    const meaning = letters(said) >= 2 && !String(current.term || "").trim();
    return term ? "meaning" : meaning ? "term" : "";
  };
  /* The sentence as the card brought it, still without its translation. */
  const untranslated = (current) => !!current.context?.sentence && !current.context?.translation;
  /* The field's arrows without a model, side and sentence as they ask
     (deviceFiller): one way for Apple to write a card. */
  const fill = deviceFiller({ languages: [reader] }, card, { backend });
  const complete = async (current) => {
    const side = missing(current);
    const sentence = untranslated(current);
    if (!side && !sentence) return null;
    let next = current;
    let failure = null;
    const asked = (request) => fill(request).catch((error) => { failure ||= error; return ""; });
    if (side) {
      const value = await asked({ kind: side === "meaning" ? "meanings" : "word", to: side, text: side === "meaning" ? current.term : bareMeanings(current.meanings) });
      const found = Array.isArray(value) ? value[0] : value;
      if (found) next = side === "meaning" ? { ...next, meanings: meaningList(found) } : { ...next, term: String(found) };
    }
    if (sentence && (!side || next !== current)) {
      const { sentence: said } = current.context;
      const translated = await asked({ kind: "sentence", to: "meaning", text: said });
      if (translated) {
        next = { ...next, context: { ...current.context, translation: translated } };
      }
    }
    if (next !== current) return next;
    if (failure) throw failure;
    return null;
  };
  complete.by = "device";
  complete.ready = (current) => !!missing(current) || untranslated(current);
  return complete;
}

/* Where the model cannot be reached at all — no internet — Apple's
   translation steps in on a card as it does in the panels, on the Mac and
   the iPhone; the fault stays said, and says that Apple translated. */
const appleSteppingIn = (error) => !onWindows() && faultOf(error).kind === "unreachable";

export async function improverFor(settings, card) {
  /* A phone's reader allowed texts to go to this model, or none go. */
  const model = !!settings.endpoint && !(onPhone() && modelConsentFor(settings) !== true);
  if (!model) {
    const completer = deviceCompleter(card, { reader: settings.languages?.[0] || "" });
    /* A model is set up, and the reader did not let the text go to it. */
    if (completer) completer.declined = !!settings.endpoint;
    return completer;
  }
  if (!isChoosable(card.termLanguage) || !isChoosable(card.meaningLanguage)) return null;
  const llm = createLlmBackend(
    { endpoint: settings.endpoint, apiKey: await loadApiKey(settings), model: settings.model },
    await modelFetch(),
  );
  /* Made of the card form's own questions, as if its buttons were pressed
     (makeCard in ask.js, author 2026-11-22). */
  const examples = settings.learn?.cardExamples !== false;
  const complete = async (given, { onFirst = null } = {}) => {
    const current = { ...given, term: await knowsSmall(given.term, given.termLanguage, given.context?.sentence) };
    try {
      return await makeCard(llm, current, { level: levelFor(settings, current.termLanguage), onFirst, examples });
    } catch (error) {
      const said = faultText(settings.languages[0], faultOf(error));
      if (appleSteppingIn(error)) {
        const apple = deviceCompleter(given, { reader: settings.languages?.[0] || "" });
        const made = apple ? await apple(given).catch(() => null) : null;
        if (made) return { ...made, said: labels(settings.languages[0]).unreachableByApple };
      }
      throw new Error(said, { cause: error });
    }
  };
  /* Whether examples will come: their faint lines wait only then. */
  complete.examples = examples;
  return complete;
}

/* What fills a card's empty field from its neighbour, as the reader
   leaves one (author 2026-11-19): the
   word's meanings — its dictionary entry, the first two lines with their
   notes, a plain translation where it is longer — or the word for a meaning, written as a card writes
   its word; a sentence or an example translated either way. The same
   questions make a card as it opens (ask.js: cardMeanings, cardWordFor).
   The model where there is one to ask, Apple on the Mac and the iPhone
   otherwise; null where neither can. Answers a
   list of lines for the meanings and one line otherwise, empty where
   nothing came; a fault is worded in the reader's language. */
export function fillerFor(settings, card, { backend = null } = {}) {
  const model = !!settings.endpoint && !(onPhone() && modelConsentFor(settings) !== true);
  const reader = settings.languages?.[0] || "";
  const usable = () => isChoosable(card.termLanguage) && isChoosable(card.meaningLanguage) && card.termLanguage !== card.meaningLanguage;
  if (model) {
    let llm = null;
    const ask = async () => (llm ||= createLlmBackend(
      { endpoint: settings.endpoint, apiKey: await loadApiKey(settings), model: settings.model }, await modelFetch()));
    let device = null;
    return async (request) => {
      const { kind, to, text, word: cardWord = "", meanings = "", language = "", sentence = "", own = [] } = request;
      if (!usable() || (to === "third" && !isChoosable(language))) return kind === "meanings" ? [] : "";
      const said = String(text || "").trim();
      try {
        const llm = await ask();
        /* A third language's meanings are written from the word as the
           card's own are (author 2026-11-22). */
        const [source, target] = to === "term" ? [card.meaningLanguage, card.termLanguage]
          : to === "third" ? [card.termLanguage, language] : [card.termLanguage, card.meaningLanguage];
        /* A sentence with the card's word in it where it reads naturally. */
        if (kind === "sentence") {
          const translated = cardWord.trim() && meanings.trim()
            ? await translateCardSentence(llm, { text: said, termLanguage: card.termLanguage, meaningLanguage: card.meaningLanguage, word: cardWord, meanings, toWord: to === "term" })
            : await translateText(llm, { text: said, target });
          return String(translated || "").trim();
        }
        /* The word's arrow without the card's sentence: the word may have
           been written anew since. A base form taken brings it (the
           card's own meanings only, never a third language's). */
        if (kind === "meanings") return await cardMeanings(llm, { word: said, source, target, reader: card.meaningLanguage, sentence: to === "meaning" ? sentence : "", own });
        return await cardWordFor(llm, { meaning: said, source: card.meaningLanguage, target: card.termLanguage });
      } catch (error) {
        if (appleSteppingIn(error)) {
          const value = await (device ||= deviceFiller(settings, card, { backend }))(request).catch(() => null);
          if (value?.length) return { value, said: labels(reader).unreachableByApple };
        }
        throw new Error(faultText(reader, faultOf(error)), { cause: error });
      }
    };
  }
  return deviceFiller(settings, card, { backend });
}

/* Apple's half of fillerFor: null on Windows. */
function deviceFiller(settings, card, { backend = null } = {}) {
  const reader = settings.languages?.[0] || "";
  const usable = () => isChoosable(card.termLanguage) && isChoosable(card.meaningLanguage) && card.termLanguage !== card.meaningLanguage;
  if (onWindows()) return null;
  let translation = backend;
  return async ({ kind, to, text, language = "" }) => {
    if (!usable() || (to === "third" && !isChoosable(language))) return kind === "meanings" ? [] : "";
    const said = String(text || "").trim();
    if (!translation) {
      translation = createTranslationBackend({ helperUrl: HELPER_URL }, await translationFetch());
      try {
        await ensureTranslationHelper(translation);
      } catch {
        /* Asked anyway: the reading window may have started it. */
      }
    }
    const [from, target] = to === "term" ? [card.meaningLanguage, card.termLanguage]
      : to === "third" ? [card.termLanguage, language] : [card.termLanguage, card.meaningLanguage];
    const answer = await Promise.resolve(translation.translate(from, target, said)).then((one) => String(one || "").trim(), () => "");
    if (!answer) {
      const pair = await Promise.resolve(translation.pairStatus?.(from, target)).catch(() => "");
      const named = [languageLabel(from, reader) || from, languageLabel(target, reader) || target];
      if (pair === PAIR_DOWNLOADABLE && reader) throw new Error(labels(reader).packMissing(...named));
      if (pair === PAIR_UNSUPPORTED && reader) throw new Error(labels(reader).pairUnsupported(...named));
      return kind === "meanings" ? [] : "";
    }
    if (kind === "sentence") return answer;
    const word = await deviceHeadword(answer, said, target, translation) || answer;
    return kind === "meanings" ? [word] : word;
  };
}

/* A card's word with a capital that has no reason to be there made small
   (card.js, startingSmall), where the system's dictionaries know it so;
   as it was where they do not, or there are none to ask. */
async function knowsSmall(word, code, sentence = "", speller = null) {
  const small = startingSmall(word, code, sentence);
  if (!small) return word;
  const checker = speller || await spellingChecker();
  if (!checker) return word;
  const words = spellingWords(withoutArticle(code, small));
  const verdicts = await checker.check(words, [code]).catch(() => ({}));
  return words.length && words.every((one) => verdicts?.[one]?.[code]?.there && verdicts[one][code].known) ? small : word;
}

/* A typo in a word or meaning the reader wrote on a card, found as in the
   dictionary mode (src/spelling.js, run fifty-one): only where no
   dictionary of the field's language nor of the reader's knows it, the
   model is asked the word meant (`{ meant }`); without one the checker's
   own word is only offered (`{ offer }`). Null where nothing is wrong, or
   there are no dictionaries to ask. `speller` stands in for them in a
   test, `llm` for the model. */
export async function spellerFor(settings, { speller = null, llm = null } = {}) {
  const checker = speller || await spellingChecker();
  if (!checker) return null;
  const model = !!settings.endpoint && !(onPhone() && modelConsentFor(settings) !== true);
  let asked = llm;
  const correct = async (text, language) => {
    if (!isSupported(language)) return null;
    const about = { source: language, languages: settings.languages || [] };
    const verdicts = await checker.check(spellingWords(text), spellingLanguages(language, about.languages), { full: !model }).catch(() => null);
    if (!verdicts || !mayBeMisspelled(text, verdicts, about)) return null;
    if (!model) {
      const offer = checkerOffer(text, verdicts, about);
      return offer ? { offer } : null;
    }
    asked ||= createLlmBackend({ endpoint: settings.endpoint, apiKey: await loadApiKey(settings), model: settings.model }, await modelFetch());
    const meant = await spellingFor(asked, { text, source: language }).catch(() => "");
    return meant ? { meant } : null;
  };
  /* The gate alone, the dictionaries' word and no model's: whether a typo
     may be there to ask about. */
  correct.suspect = async (text, language) => {
    if (!isSupported(language)) return false;
    const about = { source: language, languages: settings.languages || [] };
    const verdicts = await checker.check(spellingWords(text), spellingLanguages(language, about.languages)).catch(() => null);
    return !!verdicts && mayBeMisspelled(text, verdicts, about);
  };
  return correct;
}

/* Whether a card's word or meaning is plainly in another language than
   its side's, by the system's dictionaries alone (spelling.js, cardSlip);
   null where there are none to ask. `speller` stands in for them in a
   test. */
export async function slipChecker(settings, { speller = null } = {}) {
  const checker = speller || await spellingChecker();
  if (!checker) return null;
  const own = (settings.languages || []).filter(isSupported);
  return async (sides) => {
    const codes = [...new Set([sides.termLanguage, sides.meaningLanguage, ...own])].filter(isSupported);
    const words = [...new Set([...spellingWords(sides.term), ...spellingWords(sides.meaning)])];
    if (!words.length || codes.length < 2) return null;
    const verdicts = await checker.check(words, codes).catch(() => null);
    return verdicts ? cardSlip({ ...sides, languages: codes }, verdicts) : null;
  };
}


/* What the model writes for a plus on a card (card-form.js): a further
   meaning — a sense the card does not hold yet, or none — and one more example, asked as a
   reading's row asks for one, unlike those the card holds. And for a word
   in the vocabulary, its longer explanation, asked as a reading's row asks
   for one — about the word in the sentence it was read in, where it was. Every question is the reading's own,
   measured there. null without a model, or where the reader did not let
   texts go to it. */

/* The base form of a card's word as the reader wrote it (author
   2026-11-19), what the vocabulary finds the card by and what the card
   suggests where its word is in another form: the model's where there is
   one to ask — written as a card writes its word, a noun with its article,
   a person in both forms ("der Lehrer / die Lehrerin"), where it is not the
   word's own and the card's meanings, where it has any, are nouns too — Apple's tagger on the Mac and the iPhone for a word alone
   otherwise; "" where neither says. `beside: false` asks the base form
   alone, without the person's other form. `backend` stands in for Apple
   in a test. */
export function baseFinder(settings, { backend = null } = {}) {
  const usesModel = !!settings.endpoint && !(onPhone() && modelConsentFor(settings) !== true);
  let llm = null;
  let translation = backend;
  return async (language, word, { meaning = "", meaningLanguage = "", beside = true } = {}) => {
    const term = String(word || "").trim();
    if (!term || !isChoosable(language)) return "";
    if (usesModel) {
      llm ||= createLlmBackend({ endpoint: settings.endpoint, apiKey: await loadApiKey(settings), model: settings.model }, await modelFetch());
      const { base, noun } = await cardBaseFormAndKind(llm, { word: await knowsSmall(term, language), source: language, meaning: bareMeanings(meaning), meaningLanguage });
      /* No headword for a word the base form question called no noun. */
      if (!base || !beside || noun === false) return base;
      /* Also where the word is its base form already: a person's other
         form may be missing ("el profesor" for "el profesor / la
         profesora", author 2026-11-19). */
      return headwordBesideForms(language, term, await cardHeadwordBeside(llm, { word: base, source: language, meaning, meaningLanguage }), base);
    }
    if (onWindows()) return "";
    const alone = withoutArticle(language, term);
    if (/\s|[,;/()]/.test(alone)) return "";
    translation ||= createTranslationBackend({ helperUrl: HELPER_URL }, await translationFetch());
    const tagged = await Promise.resolve(translation.words(language, alone)).catch(() => []);
    return tagged?.length === 1 ? String(tagged[0].base || "").trim() : "";
  };
}

export async function suggesterFor(settings) {
  if (!settings.endpoint || (onPhone() && modelConsentFor(settings) !== true)) return null;
  let llm = null;
  const model = async () => {
    llm ||= createLlmBackend(
      { endpoint: settings.endpoint, apiKey: await loadApiKey(settings), model: settings.model },
      await modelFetch(),
    );
    return llm;
  };
  const usable = (card) => isChoosable(card.termLanguage) && isChoosable(card.meaningLanguage)
    && card.termLanguage !== card.meaningLanguage;
  return {
    /* Whether a new card brings examples on its own: the vocabulary's
       switch *Neuen Lernkarten automatisch Beispiele hinzufügen*. */
    cardExamples: settings.learn?.cardExamples !== false,
    /* `language` a third one the card's meanings are added in, else its
       own side's. */
    async meaning(parts, card, language = card.meaningLanguage) {
      const usableIn = language === card.meaningLanguage ? usable(card)
        : isChoosable(card.termLanguage) && isChoosable(language) && card.termLanguage !== language;
      if (!usableIn || !parts.term.trim()) return "";
      /* Only a sense the card does not have yet; none, and the field the
         plus opened stays empty for the reader (author 2026-11-17). */
      const found = await anotherMeaning(await model(), {
        term: parts.term.trim(),
        source: card.termLanguage,
        reader: language,
        meanings: notedLines(parts.meanings),
      });
      return found ? lineFromModel(found) : "";
    },
    async example(parts, card) {
      if (!usable(card) || !parts.term.trim()) return null;
      /* The text's sentence is left out: it may show a rare sense or an
         odd form (author 2026-11-29). */
      const held = parts.examples.map((one) => ({ sentence: one.text, translation: one.translation })).filter((one) => one.sentence);
      const found = await addExample(await model(), {
        term: parts.term.trim(),
        source: card.termLanguage,
        reader: card.meaningLanguage,
        level: levelFor(settings, card.termLanguage),
        meaning: meaningsText(parts.meanings, "; "),
        examples: held,
      });
      return found?.sentence ? { text: found.sentence, translation: found.translation || "" } : null;
    },
    /* Practising sentences (src/practice.js): a story round the words
       ready and further ones, checked, or null; and the reader's own
       version of one of its sentences judged word by word. */
    async story({ source, words, further, wish, most }) {
      if (!usable({ termLanguage: source, meaningLanguage: settings.languages[0] })) return null;
      return practiceStory(await model(), { source, reader: settings.languages[0], level: levelFor(settings, source), words, further, wish, most });
    },
    /* A word of a story's sentence the reader picked, explained as a word
       picked in a reading is (explainMarked), in its sentence. */
    async pick({ term, text, source }) {
      const question = { term, text, source, reader: settings.languages[0], others: [], inText: !!text };
      const key = answerKey({ settings, ...question });
      return (await kept.held(key)) || kept.keep(await explainMarked(await model(), question), key);
    },
    /* The same word's answer where it is kept (kept-answers.js), else null:
       asked first, so a kept one is shown without a moment of waiting. */
    heldPick({ term, text, source }) {
      return kept.held(answerKey({ settings, term, text, source, reader: settings.languages[0], others: [], inText: !!text }));
    },
    /* A picked word's answer kept again once something was added to it. */
    keepPicked: (marked) => kept.keep(marked),
    /* Such a word explained at more length, and one more example under it,
       each on its button: asked as a reading's picked word is (app.js,
       `more` and `example`). `ask` is what the reading asks with. */
    async pickedMore(ask) {
      return explainMore(await model(), { ...ask, reader: settings.languages[0], level: levelFor(settings, ask.source) });
    },
    async pickedExample(ask, examples) {
      return addExample(await model(), {
        term: ask.base || ask.term, source: ask.source, reader: settings.languages[0],
        level: levelFor(settings, ask.source), meaning: ask.meaning, examples,
      });
    },
    async grade({ source, way, shown, solution, words, attempt }) {
      return gradePractice(await model(), { source, reader: settings.languages[0], way, shown, solution, words, attempt });
    },
    /* Feedback on the reader's version, on its button: `{ lines, plain }`
       (practiceFeedback), null where nothing usable came. */
    async feedback({ source, way, shown, solution, attempt }) {
      return practiceFeedback(await model(), { source, reader: settings.languages[0], level: levelFor(settings, source), way, shown, solution, attempt });
    },
    /* The card's notes, for the notes' AI button: `{ text, plain }`
       (cardNotes), text "" where the word needs none. */
    async note(parts, card) {
      if (!usable(card) || !parts.term.trim()) return { text: "", plain: null };
      return cardNotes(await model(), {
        termLanguage: card.termLanguage,
        meaningLanguage: card.meaningLanguage,
        word: parts.term.trim(),
        meaning: meaningsText(parts.meanings),
      });
    },
    /* A memory hook made up for the word, as the line the card keeps, or
       "" — the plus then opens an empty field. */
    async hook(parts, card) {
      if (!usable(card) || !parts.term.trim()) return "";
      const found = await memoryHook(await model(), {
        term: parts.term.trim(),
        source: card.termLanguage,
        reader: card.meaningLanguage,
        meaning: meaningsText(parts.meanings).replace(/\n/g, "; "),
      });
      return found ? labels(settings.languages[0]).hookLine(found.cue, found.picture) : "";
    },
  };
}
