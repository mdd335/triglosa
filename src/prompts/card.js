import { translatePrompt } from "./translation.js";

/* The notes on a card, asked with thinking and never checked (author
   2026-11-29, run 138): what a teacher who knows both languages would
   tell a speaker of the reader's language about this one word - what such
   readers get wrong with it or easily miss. Asked without thinking, a list
   of kinds was a list to fill and the cloud model invented regions, so a
   check followed every note; thinking, the model tests each note before
   writing it, and the wording asks it to (a dictionary would confirm every
   detail, a learner would go wrong without it). Cloud: notes on 104 of 133
   cards, about 4 in 100 wrong or doubtful, against 30 of 110 truly useful
   ones before. Its remaining slips were false prohibitions ("not à la mer"),
   hence the line on warning only against what is wrong. Nothing that holds
   for every word of its kind: sound rules and a gender on every noun whose
   gender differs were filler; the gender stays where the word's form
   misleads (el problema). Asked of the word and its meaning alone, never of
   the text it came from (run 57), the level not named (it was written into
   the note). The two forms of a person are named only where the card shows
   both. */
export function cardNotesPrompt({ term, reader, spelling, articles, bothForms = false }) {
  return [
    `A reader whose own language is ${reader} is learning ${term} and has a flashcard with a ${term} word and its ${reader} meaning.`,
    "",
    ...(bothForms ? ["The card names a person in both forms: explain the word alike for both, never say which sex one form names."] : []),
    `Write what an experienced teacher who knows both languages well would tell this reader about this one word, so they use it right in ${term}: what ${reader} speakers typically get wrong with it, or what about it is easy to miss - in its meaning, the words and constructions it goes with, or where and how it is said. For most words there is nothing worth telling: then write NONE.`,
    "",
    "Before you write a note, test it: would a good dictionary confirm every detail, and would a learner really go wrong or miss something without it? Write it only if both are yes.",
    "",
    `Warn against a ${term} form only where it is wrong; where both are right, say which is more usual, or write nothing. A note that forbids something also says what is right instead.`,
    "",
    `At most two notes, each one sentence in ${reader} of at most 25 words. Not the meaning again. Nothing that holds for every word of its kind - a sound or spelling rule of ${term}, a rule of gender or agreement. ${articles ? "Its gender only where the word's own form would lead a learner to the wrong one. " : "Never its article. "}Not how it is conjugated or declined, no example sentence.`,
    ...(spelling ? ["", spelling] : []),
    "",
    "Answer in exactly this shape, plain text, no markdown:",
    "NOTES:",
    "<one note per line, or NONE>",
    "The angle brackets mark what to write. Do not write them.",
  ].join("\n");
}

export function cardNotesInput({ term, reader, word, meaning }) {
  return [`Word (${term}): ${word}`, `Meaning (${reader}): ${meaning}`].join("\n");
}

/* The word on a flashcard, the way a dictionary of its language names it —
   asked of each side of an improved card on its own, after the card is
   written.

   A noun learned without its article is learned without its gender, and
   gender is knowledge, not spelling. Asked inside the prompt above, both
   models put articles in front of verbs and phrases, and the local one turned
   verbs into nouns to have something to put one in front of; asked alone,
   measured, it is right for every noun and leaves everything else alone.

   A person with a feminine form of its own is listed with both, as a
   learner's dictionary does; an animal is not (author 2026-11-17). A
   language without articles whose nouns have a gender (Russian, Arabic) is
   asked only for that pair (`articles` false; author 2026-12-12, run 168). */
export function headwordPrompt({ language, articles = true }) {
  if (!articles) return headwordWithoutArticlesPrompt({ language });
  return [
    `You write one ${language} word or short phrase as the headword of a ${language} dictionary entry.`,
    "",
    "RULES:",
    `1. If it is a noun, put its definite article in front, in the singular, the way a ${language} dictionary or a learner's vocabulary list names the noun.`,
    `2. If the noun names a person and a ${language} dictionary lists it in a masculine and a feminine form - as it does for most professions and roles - write both forms in the singular, each with its definite article, the masculine first, also when the given word is the feminine form: <article> <masculine form> / <article> <feminine form>. If one and the same word serves for both, write it once with both articles: <article>/<article> <word>. Most nouns have one gender and stay as in rule 1, also when they name a person. An animal always stays as in rule 1, in the form given. Never make up a form.`,
    "3. If it is not a noun - a verb, an adjective, an adverb, a phrase - leave it exactly as it is.",
    `4. Capitalise it exactly as ${language} requires, and change nothing else: same word, same spelling.`,
    "5. Answer with the headword alone: no explanation, no quotation marks, no second line.",
  ].join("\n");
}

function headwordWithoutArticlesPrompt({ language }) {
  return [
    `You write one ${language} word or short phrase as the headword of a ${language} dictionary entry.`,
    "",
    "RULES:",
    `1. If it is a noun that names a person and a ${language} dictionary lists it in a masculine and a feminine form - as it does for most professions and roles - write both forms in the singular, the masculine first, also when the given word is the feminine form: <masculine form> / <feminine form>. The feminine form is the masculine with another ending; a word of its own for a woman is no feminine form. Most nouns have one form for everybody and stay exactly as given, also when they name a person. An animal always stays as given. Never make up a form.`,
    "2. Anything else - another noun, a verb, an adjective, an adverb, a phrase - leave it exactly as it is.",
    "3. Change nothing else: same word, same spelling, no article.",
    "4. Answer with the headword alone: no explanation, no quotation marks, no second line.",
  ].join("\n");
}

/* One more meaning for a card, asked on the plus beside its meanings. The
   short mode's dictionary entry answered it before, and its next line was
   taken, right or not. Here the card's meanings are named and "none" is an
   answer; another word for the same sense is welcome, a wrong one is not
   (author 2026-11-17). */
export function anotherMeaningPrompt({ term, reader }) {
  return [
    `A flashcard teaches ONE ${term} word or phrase to a reader whose own language is ${reader}. It lists the meanings the reader has so far, in ${reader}, and the reader asked for one more.`,
    "",
    "RULES:",
    "1. Answer with ONE line and nothing else, either",
    `MEANING: <one more ${reader} meaning>`,
    "or",
    "NONE",
    `2. Best is another sense of the word: one a good bilingual dictionary lists, that a reader meets in ordinary texts today. Where it has none, another common ${reader} word for a sense already on the card will do.`,
    `3. It must be right: a ${reader} word a dictionary gives for this ${term} word. Never the ${term} word itself or a ${term} word, never a kind, part, cover or amount of the thing, never a related thing, never a sense of a longer phrase the word stands in.`,
    "4. Where nothing is both right and new to the card, or you are not sure, answer NONE.",
    `5. Write it as the card writes its meanings: a ${reader} word or short phrase, no explanation, no example, no quotation marks.`,
  ].join("\n");
}

export function anotherMeaningInput({ term, word, meanings }) {
  return [`Word (${term}): ${word}`, "Meanings on the card:", ...meanings.map((one) => `- ${one}`)].join("\n");
}

/* A memory hook for a word the reader keeps forgetting, by the keyword
   method (Atkinson and Raugh): a word of the reader's that sounds like it,
   and a picture joining that word to the meaning (author 2026-11-17).
   Invented on purpose and said to be — so it is not checked; what is kept
   out is what made the improved card's memory aids wrong (run 74 and the
   rounds before it): a claim about where the word comes from or what it is
   related to. */
export function memoryHookPrompt({ source, reader }) {
  return [
    `A reader whose own language is ${reader} keeps forgetting ONE ${source} word. Invent a memory hook for it by the keyword method.`,
    "",
    "RULES:",
    "1. Answer with ONE line and nothing else, in this shape:",
    "HOOK: <sound-alike> | <picture>",
    `2. <sound-alike> is a word or short phrase that sounds like the ${source} word, or like its stressed part: a ${reader} word, or one every ${reader} speaker knows from English, slang, brands or pop culture. The closer the sound the better; never far-fetched, and never the word's own translation.`,
    `3. <picture> is one or two short sentences in ${reader}, speaking to the reader informally: a vivid scene - odd, funny or a little over the top is good - in which the sound-alike and the meaning meet, so that thinking of one brings up the other. Something to see, hear or feel.`,
    "4. The scene's last words are the meaning, in words close to the meaning on the card, as something that happens or is said in it. Nothing after the scene: no closing phrase that sums up, names the word again or explains the hook (no \"that is...\", \"so...\", \"that's what it means\").",
    `5. It is a picture, never a claim: nothing about where the word comes from or what it is related to.`,
    `5a. Never a ${reader} word that looks or sounds like the ${source} word but means something else a reader could take it for: that is the trap to keep apart, not a hook.`,
    "6. No heading, no quotation marks around the whole, no markdown.",
  ].join("\n");
}

export function memoryHookInput({ source, term, meaning }) {
  return [`Word (${source}): ${term}`, `Meaning on the card: ${meaning || "-"}`].join("\n");
}

/* An example sentence on a card translated with the card's word in it
   (author 2026-11-19: a translation written for an example should show the
   word or one of its meanings where it can). The reading's translation,
   with one rule after it: from the word's language the word is rendered by
   one of the card's meanings, into it the word itself is used — only where
   that reads naturally, never by bending the sentence. */
export function cardSentencePrompt({ target, word, meanings = [], toWord = false }) {
  const rule = toWord
    ? `The text is an example sentence on a vocabulary flashcard for the ${target} word "${word}". Where it reads naturally, use that word for the idea it stands for, in the form the sentence needs.`
    : `The text is an example sentence on a vocabulary flashcard for the word "${word}", which the card gives in ${target} as ${meanings.map((one) => `"${one}"`).join(" or ")}. Where it reads naturally, render the word with one of these, in the form the sentence needs.`;
  return `${translatePrompt({ target })} ${rule} Never bend the translation to fit it in.`;
}
