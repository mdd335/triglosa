/* The questions asked about the one word a reader clicked.

   One path for all eight languages. Every prompt names the language of the
   text and the language the reader gets their answer in, and every field
   carries a rule saying which of the two it is written in. No examples: the
   examples these four carried were Spanish with German answers, which is the
   mechanism behind the leak rather than a cure for it — measured
   on the word and verb prompts, and the same shape of fault here.

   Why the abbreviation gets a question of its own instead of a rule inside
   the meaning prompt: measured on "currando", the most sensitive case of
   that prompt, a rule about expanding abbreviations cost the infinitive 0 of
   3, and two examples for it likewise 0 of 3 — each of them ALONE, against 3
   of 3 without them. Anything that makes the enumeration in rule 2 heavier
   pulls the model away from the verb form. A separate question costs none of
   that, sees only the sentence and the abbreviation, and can be as long as
   it needs to be. */

import { languagePack } from "../languages/index.js";

/* What the term means. The one prompt everything else is measured against.

   inText says whether the term actually stands in the text that comes with
   it. It does for a word the reader clicked, and it does NOT for one reached
   through another word's synonyms — there is no text then, and every sentence
   about "here" is about a place the word never was.

   That distinction is also where the note's own rule comes from. Measured on
   41 words in eight languages: with the note asked for
   what the term means HERE, 46 % of the explanations of a clicked word talked
   about the sentence rather than the word — "bezieht sich hier auf eine
   formelle juristische Verzögerung im Verfahrensablauf" says nothing about
   the word at all — and for a word that came through a synonym it was 63 %,
   which is worse *and* every one of them wrong. The reader has the text in
   front of them; what they clicked a word for is the word. */
/* The reader's language said once more, as the last line of the input rather
   than as one more rule: between close languages the cloud model answers in
   the text's although the rules name the reader's. The terms' question always
   ends on it (run 189); a picked word's only when it is asked again because
   its note came back in the text's language (askedInReaderLanguage in
   ask.js, the twentieth run). */
export function writtenIn(reader, fields) {
  return `Write ${fields} in ${reader}.`;
}

export function meaningPrompt({ source, reader, inText = true }) {
  const own = source === reader;
  return [
    inText
      ? `A reader picked ONE word or phrase out of a ${source} text. Explain the term itself.`
      : `A reader asked about ONE ${source} word or phrase on its own. There is NO text: they reached it through another word's synonyms. Explain the term itself.`,
    "",
    "HARD RULES:",
    "1. Reply with EXACTLY ONE line, exactly: <base> | <meaning> | <note>",
    `2. <base>: ONLY for a verb form - a participle and a gerund count as one - its INFINITIVE in ${source}, in the plain form a ${source} dictionary lists it under. If the term is a whole phrase built around a verb, give the infinitive of THAT verb; keep the words belonging to the verb itself, drop subject and articles. For anything that is not a verb - a noun, an adjective, a name, an abbreviation - repeat the term EXACTLY as given, typos included. Never its singular, never any other base form: a plural noun stays plural, a misspelling stays misspelled.`,
    inText
      ? `3. <meaning>: its ${reader} equivalent AS USED HERE - the sense this text gives it, not the most common one. No article. The TERM ALONE: if it stands inside a longer expression, render only the term, never the whole expression. For a verb form, a ${reader} infinitive, never a conjugated form.`
      : `3. <meaning>: its ${reader} equivalent - the sense the word carries on its own, the one a dictionary names first. No article. The TERM ALONE: if it is part of a longer expression, render only the term, never the whole expression. For a verb form, a ${reader} infinitive, never a conjugated form.`,
    `3a. The reader is learning vocabulary, not only reading this text. Where the term has another common use that ${reader} renders with a DIFFERENT word, add that word too - two in all at most, separated by a comma.`,
    inText
      ? "3b. Order: the one fitting THIS text first, then the most common others."
      : "3b. Order: the most common first.",
    `3c. TEST every addition: does it name a use or sense of the term that the words before it do not cover? A ${reader} word meaning the same as one already given - a synonym, a stronger or weaker word, the same word for another gender - is padding: leave it out.`,
    "3d. A technical term, a proper name and a term of several words almost never carry a second meaning. Give ONE.",
    /* A word of the reader's own language: what it refers to, not the word
       (run 80). */
    own
      ? `4. <note>: the explanation, in ${reader}, 6 to 11 words. Explain what the TERM refers to, not the word: for a thing, a place, a person, an event or an institution, the facts that matter about it; for an action, a quality or an idea, what it means in plain words. Never its register, its field or how it differs from other words: the reader knows the language. Only facts you are sure of.`
      : `4. <note>: the explanation, in ${reader}, 6 to 11 words. Explain the TERM: what kind of thing it is, the domain it belongs to, its register, its connotation, how it differs from a plainer word - what <meaning> does not already say.`,
    inText
      ? "4a. NOT the sentence. The reader can read that themselves: no retelling of this text, no saying who or what it happens to be about here, and no \"here\" at all unless the term would be misread without it. Where the context genuinely decides the sense, ONE short clause at the end carries it."
      : "4a. There is no text and no situation. Never write \"here\", never put the word into a text, never invent a context for it.",
    "5. Explain the word you were given, not a similar-looking word in another language.",
    "6. If you genuinely do not know the word, write UNKNOWN as <note> and invent nothing.",
    own
      ? `7. All three fields are written in ${source}, and never in any other language.`
      : `7. <base> is written in ${source}. <meaning> and <note> are written in ${reader}, never in ${source} and never in any third language.`,
    /* Measured on the local model: as a rule of its own next to rule 4 this
       cost the base form in rule 2 seven items of 120; at the end of the list
       it costs three, and still takes the grammar labels out of the note —
       a third of the notes had been "Verb, past tense" and nothing else. */
    "7a. In <note>, never name the part of speech or the grammatical form - the reader is shown those already. Never open with \"this is\" or \"the word\": begin with the substance.",
    "8. The angle brackets mark the fields. Do not write them.",
    "9. No numbering, no bullets, no quotation marks, no extra text, no second line.",
  ].join("\n");
}

/* A passage — a clause or a sentence, see isPassage — is asked one question
   instead of four: what exactly it says (where it stands in the other panels
   is the word aligner's). The meaning prompt asks about ONE term, and handed a sentence it
   chooses a piece of it: "Se trata de ocho esculturas que representan a
   canes…" came back as "es handelt sich um" on the cloud model and as
   "darstellen" on the local one, with a note about that piece.

   The text goes with it, because a piece of a sentence translated on its own
   is a different piece: "stiegen die Mieten weiter an" became a question on
   both models, and the local one turned an idiom into its opposite. */
export function passagePrompt({ source, target }) {
  return [
    `A reader marked a PASSAGE - several words, a clause or a sentence - in a ${source} text and wants to know exactly what those words say.`,
    "",
    "HARD RULES:",
    `1. Reply with the ${target} translation of the Passage and nothing else, on ONE line.`,
    "2. Translate EXACTLY the Passage: every word of it, and nothing outside it. Never complete it into a full sentence, never add words from the text around it, never leave a part of it out.",
    "3. The Text is there so the Passage is understood as it is meant in it: keep its tense, its person and the sense its words have there. A piece of a sentence stays a piece, and a statement stays a statement. An idiom is rendered by what it means, not word for word.",
    `4. Written in ${target}, never in ${source} and never in any third language.`,
    "5. No quotation marks, no explanation, no note, no second line.",
  ].join("\n");
}

/* Person and tense — and, since a reader may pick two words, whether the term
   is one verb form at all.

   That second job is new and it is the reason this question is worth its
   tokens twice over. The meaning prompt answers a phrase built around a verb
   with the infinitive of that verb, which is right for what THAT question is
   for and useless as a test: a verb standing next to a word it has nothing to
   do with answers just as confidently as a compound tense does. Rule 2 of the
   meaning prompt is also the one field measured to be ruined by any extra
   clause, so the test cannot live there. It lives here, in a question that is
   asked in parallel anyway, sees the same term, and already had to say when
   something is not a verb form.

   Rule 5 is the whole of it, and it is written in categories rather than in
   words of any one language: what counts as one form is a construction spread
   over several words, what does not is a verb plus anything that is not part
   of the form. Nothing in it is true of German or Spanish and false of
   Arabic. */
export function verbFormPrompt({ source, reader, tenses, persons }) {
  const own = source === reader;
  return [
    `A reader picked ONE ${source} verb form out of a text. Name its person and tense.`,
    "",
    "HARD RULES:",
    "1. Reply with EXACTLY ONE line, exactly: <person> | <tense>",
    `2. <person> = exactly one of: ${persons}. Never a name and never a noun.`,
    `3. <tense> = what ${source} grammar itself calls this tense, written in ${source}: ${tenses}`,
    "4. Judge the FORM, not the sentence around it: the person is the one the ending carries. Only where the form carries no person at all - a past tense marked for gender and number alone - does the subject in the text decide.",
    "5. The term has to be ONE verb form and nothing besides. A form spread over several words is still one form: an auxiliary with its participle or infinitive, a reflexive or other pronoun belonging to the verb, a particle or prefix written apart from its verb, a negation carried by the form itself. The tense is then the one of the whole construction.",
    "5a. A verb standing next to a word that is not part of the form is NOT one form: its subject, its object, an article, a preposition, an adverb, a second verb of its own. Neither is a term with no verb in it at all.",
    `6. In every case that is not one ${source} verb form, reply with a single hyphen and nothing else. Judge what you were given, not what a part of it could be on its own.`,
    own
      ? `7. Both fields are written in ${source}, and never in any other language.`
      : `7. Both fields are written in ${source}, never in ${reader} and never in any third language.`,
    "8. The angle brackets mark the fields. Do not write them.",
    "9. No numbering, no quotation marks, no extra text, no second line.",
  ].join("\n");
}

/* What kind of word it is — noun, adjective, and for a noun its number and
   gender — shown beside a clicked word and a term the way person and tense
   stand beside a verb.

   A question of its own rather than a field in the meaning prompt, whose base
   form is the field measured to suffer from any extra clause. The answer is
   chosen from fixed English names and put into the reader's language by the
   window, so no language can leak into it and anything off the list is
   thrown away: nothing at all is a better answer than a wrong one, and the
   rules say so. The genders come from the pack; a language without any is
   never asked for one.

   The headword is what the reader's vocabulary is looked up by (memory.js):
   a form met for the first time still finds the word kept under its
   dictionary form (author 2026-11-19). A person keeps the gender the text
   gives it — the reading never makes a man of a woman (author 2026-11-19);
   a card holds both forms, which is how one finds the other.
   Asked here, beside the class, and not in the meaning prompt, whose base
   form is kept as given for anything but a verb. */
export const WORD_CLASSES = [
  "noun", "proper noun", "adjective", "adverb", "pronoun", "preposition",
  "conjunction", "article", "numeral", "interjection", "verb",
];

export function wordClassPrompt({ source, genders = [], inText = true }) {
  return [
    inText
      ? `A reader picked ONE ${source} word out of a text, possibly together with its article. Name its word class.`
      : `A reader asked about ONE ${source} word on its own, possibly together with its article. Name its word class.`,
    "",
    "HARD RULES:",
    "1. Reply with EXACTLY ONE line, exactly: <class> | <number> | <gender> | <headword>",
    `2. <class> = exactly one of: ${WORD_CLASSES.join(", ")}.${inText ? " Judge the word as it is used in THIS text." : ""}`,
    "3. <number> = singular or plural, only for a noun, a pronoun or an adjective whose form shows it. Otherwise a single hyphen.",
    genders.length
      ? `4. <gender> = only for a noun: its grammatical gender, exactly one of: ${genders.join(", ")} - for a plural, the gender of its singular. Otherwise a single hyphen.`
      : `4. <gender> = a single hyphen. ${source} nouns have no grammatical gender.`,
    "5. An article in front of the word, or a preposition or article written onto it, belongs to it: judge the word itself.",
    `5a. <headword> = the word as a ${source} dictionary lists it: a noun in the singular, an adjective in its basic form, a verb in its infinitive, without an article. A noun naming a person keeps the gender of the form given: its singular. Keep the accents and the spelling of the word; where it is already in that form, repeat it.`,
    "6. If the term is several words that are not one word with its article, or if you are not sure, reply with a single hyphen and nothing else. A wrong answer is far worse than none.",
    `7. <class>, <number> and <gender> only in the English names listed above; <headword> in ${source}. The angle brackets mark the fields. No quotation marks, no extra text, no second line.`,
  ].join("\n");
}

/* A card's animal, in the base form question below. */
const ANIMAL = " An animal: the general word a dictionary lists it under, in one form, whichever form was given.";

/* The base form of what the word class question does not take: a term or a
   picked phrase of two words or more, and a card's word as the reader wrote
   it (author 2026-11-19) — the form a dictionary lists it under, which the
   vocabulary compares (memory.js). A fixed expression stays whole ("estar
   de vuelta", never "estar"); words that only stand side by side come back
   as they are given; a card's word written in several forms ("sucio, sucia",
   "der/die Lehrer/in") its first, written out. In a text a person keeps
   its gender, as in the class question (5a above); a card's word is the
   masculine, from which the headword question writes both forms — only
   where the card writes both (`bothForms`), and only where the feminine is
   the masculine with another ending: a word of its own for a woman stays
   (author 2026-12-12, run 168: "сестра" had become "брат", "Mutter"
   "Vater"). There a card's word also says whether it is a noun
   (`<kind>`): the headword question is asked of a noun alone, and the
   meaning beside it decides what a word that is both is ("rubio" beside
   "blond", author 2026-12-12, run 169). */
export function baseFormPrompt({ source, inText = true, bothForms = false }) {
  const kind = !inText && bothForms;
  return [
    inText
      ? `A reader picked a ${source} word or phrase out of a text. Write the headword a ${source} dictionary lists it under.`
      : `A reader wrote a ${source} word or phrase on a flashcard. Write the headword a ${source} dictionary lists it under.`,
    "",
    "HARD RULES:",
    kind ? "1. Reply with EXACTLY ONE line, exactly: <headword> | <kind>" : "1. Reply with EXACTLY ONE line: the headword alone.",
    inText || !bothForms
      ? `2. One word: a noun in the singular, an adjective in its basic form, a verb in its infinitive. A noun naming a person keeps the gender of the form given: its singular.${inText ? "" : ANIMAL}`
      : `2. One word: a noun in the singular, an adjective in its basic form, a verb in its infinitive. A noun naming a person whose feminine is the masculine with another ending: ALWAYS the masculine singular, also when the word given is the feminine form. A noun that is a word of its own for a woman or a girl, not the masculine with another ending, stays as given.${ANIMAL}`,
    `3. A fixed expression - one a ${source} dictionary lists as an entry of its own: the whole expression in its dictionary form, its verb in the infinitive, a reflexive pronoun as the dictionary writes it, a subject or a pronoun that belongs to this one sentence left out or replaced the way the dictionary lists the expression. Never one word of it alone.`,
    "4. Words that only stand side by side, no fixed expression: repeat them exactly as given - but a noun with an adjective or a noun describing it goes into the singular, every word kept.",
    ...(inText ? [] : ["5. Written in more than one form - separated by a comma, a semicolon or a slash, or with an ending in brackets or after a slash: the first form, written out whole as rule 2 says."]),
    `${inText ? 5 : 6}. No article in front of it, and no particle a dictionary puts in front of a verb. Keep the accents and the spelling; where it is already in that form, repeat it.`,
    ...(kind ? ["7. <kind> = noun where the headword is a noun; other for every other word - an adjective, a verb, an adverb, an expression that is no noun. Where a meaning is given, it decides which of the two the word is. A word that is both, given without a meaning: the one its dictionary entry lists first. If you are not sure: noun."] : []),
    kind
      ? "8. If you are not sure of the headword, repeat the words exactly as given. The angle brackets mark the fields. No quotation marks, no explanation, no second line."
      : `${inText ? 6 : 7}. If you are not sure, repeat the words exactly as given. No quotation marks, no explanation, no second line.`,
  ].join("\n");
}

/* The expansion, asked in place of the synonyms when the word is an abbreviation. */
export function abbreviationPrompt({ source, reader }) {
  const own = source === reader;
  return [
    `A reader picked an ABBREVIATION out of a ${source} text. Spell it out.`,
    "",
    "HARD RULES:",
    "1. Reply with EXACTLY ONE line, exactly: <expansion> | <translation>",
    `2. <expansion>: the words the letters stand for, in ${source}, written out in full. Not a translation, not a description of the thing - the words behind the letters.`,
    own
      ? "3. <translation>: a single hyphen. The expansion is already in the reader's language."
      : `3. <translation>: the ${reader} rendering of <expansion>. If <expansion> is a name nobody translates, write a single hyphen there.`,
    "4. If you cannot place the letters, reply with a single hyphen and nothing else. A confidently wrong expansion is the worst possible answer, far worse than none.",
    "5. If the word is no abbreviation at all - a name, an ordinary word or a phrase that is merely written in capitals - reply with the single word NONE.",
    "6. Never repeat the abbreviation itself, never explain what the thing is, never add a second line.",
    "7. The angle brackets mark the fields. Do not write them.",
  ].join("\n");
}

/* Words that could stand in its place. Without a text — a synonym of a
   synonym — the two rules that test a candidate against "this sentence" have
   nothing to test against, so they ask the question they can answer. */
export function synonymPrompt({ source, inText = true }) {
  return [
    inText
      ? `A reader picked ONE word or phrase out of a ${source} text. Name synonyms for it.`
      : `A reader asked about ONE ${source} word or phrase on its own. Name synonyms for it.`,
    "",
    "HARD RULES:",
    "1. Reply with EXACTLY ONE line: <syn> | <syn> | <syn>",
    `2. Answer in ${source}, the language of the Word, always. Never translate it, and never answer in the reader's language. The language of these instructions means nothing here - only the language of the Word counts.`,
    "3. At most three, and fewer is better. One good synonym beats three weak ones. Never pad to reach three.",
    inText
      ? "4. The sense the Word carries in THIS text, not another sense it has elsewhere."
      : "4. The sense the Word carries on its own, the most common one.",
    inText
      ? "5. TEST every candidate: put it into this very sentence in place of the Word. Does the sentence still say the same thing? If not, drop it."
      : "5. TEST every candidate: could it stand in place of the Word in an ordinary sentence without changing what is said? If not, drop it.",
    "6. Never the Word itself and never an inflected form of it. Never a broader or a narrower term - a hypernym is not a synonym.",
    `7. Dictionary form: a verb as the ${source} infinitive, a noun in the singular, an expression in its citation form.`,
    "8. A synonym is a word or a fixed expression that could stand in the text. Never a definition, never a paraphrase, never an explanation.",
    "9. If there is no real synonym - a proper name, a number, a technical term without one - reply with a single hyphen and nothing else.",
    "10. The angle brackets mark the fields. Do not write them.",
    "11. No numbering, no bullets, no quotation marks, no extra text, no second line.",
  ].join("\n");
}

/* The tense names a language uses. All eight packs carry them; without a
   list the model is asked for the usual name in that language, which is what
   the rule already said in words. */
export function tenseNames(code) {
  const names = languagePack(code).grammar?.tenses;
  return names ? names.join(", ") : "usual name in that language";
}

/* The same question for the grammatical person. A fixed Spanish list in the
   two verb prompts puts "ellos/ustedes" under an English sentence and "tú"
   under a German one — measured on the everyday corpus, the single largest
   source of wrong output in the whole run.

   The four form names stay, because they are grammatical categories rather
   than pronouns and nothing in the code reads them. They are English because
   the prompt around them is: Spanish names would put four Spanish words in
   the middle of a Russian question, in the very prompt whose leak was
   measured shut. */
const FORM_PERSONS = "infinitive, gerund, participle, impersonal";

export function personNames(code) {
  const names = languagePack(code).grammar?.persons;
  const persons = names ? names.join(", ") : "the pronouns of that language";
  return `${persons} - or ${FORM_PERSONS}`;
}

/* The longer explanation of a picked word, asked for on a click and only
   then. The short note says what the term is in a line; this is the answer a
   reader would get from asking a knowledgeable person about the word — the
   idea behind it, where it is used, what it is not — in one paragraph.

   It is told what the short answer already said, so it goes past it rather
   than repeating it, and the reader's level decides how plain it is. The
   level is absent where the word is in the reader's own language.

   In the reader's own language the paragraph is about the thing, not the
   word: register, situations and the words nearest to it told a native
   reader what they knew (run 80). It brings no example sentence, in any
   language (author 2026-11-22, run 115): examples are written by one
   question alone, on their button.

   Asked with thinking, the model follows every rule to the letter: told to
   compare with the closest words yet to write nothing but the term in the
   language learnt, it wrote "the similar word" and named none; told to
   continue the note, it opened on "but". So a learner's paragraph names
   the word it compares with, compares only where a learner would confuse
   the two, and stands on its own (run 150). */
export function explainMorePrompt({ source, reader, level, inText = true, spelling }) {
  const own = source === reader;
  const rules = [
    `Write ONE paragraph of 40 to 70 words in ${reader}, on a single line. No heading, no list, no markdown.`,
    own
      ? "Explain what the TERM refers to, the way a knowledgeable person answers when asked about it. For a name - a place, a person, an event, an institution - or a thing or idea of a particular field: the facts and background worth knowing - what it is, where and when, how it works, why it matters. For an ordinary verb, adjective or noun: what it means and involves in general, never the people, places or events of the text. The main facts before details: a figure, a date or a rule only where it is well known. Not the word: never its register, the situations it is used in or how it differs from similar words - the reader knows the language."
      : "Explain the TERM itself, the way a knowledgeable person explains a word when asked: what it means, the idea or picture behind it, in which situations and registers it is used, and, only where a learner would easily confuse it with another word, how the two differ, that word named.",
    "Write the paragraph and nothing else: no example sentence.",
    "The paragraph is read straight after the short note and adds what the note leaves out, in a paragraph that stands on its own and never mentions the note. Never restate what the note or the meaning already says, not even in other words, and do not open by defining the term again.",
    own
      ? "Write for an adult reader of the language."
      : "Match the level: plain words for a beginner, nuance for an advanced reader. Either way, natural sentences that read easily, and every word you refer to named.",
    inText
      ? "The reader has the text in front of them: never retell it, never say what the term means in it, never write \"in your sentence\" or \"here\"."
      : "There is no text: never write \"here\" and never invent a context for the word.",
    "Never make the part of speech or the grammatical form the explanation.",
    own
      ? "If you do not know the term, say so in one sentence and invent nothing. State only facts you are sure of; leave out the rest."
      : "If you do not know the term, say so in one sentence and invent nothing.",
    own
      ? `Everything is written in ${reader}.`
      : `Everything is written in ${reader}, apart from the term itself and the word it is compared with.`,
  ];
  return [
    inText
      ? `A reader picked ONE word or phrase out of a ${source} text and has read a short note on it. They asked for more.`
      : `A reader asked about ONE ${source} word or phrase on its own and has read a short note on it. They asked for more.`,
    own
      ? `${source} is the reader's own language.`
      : `The reader's own language is ${reader}; they are learning ${source} at level ${level}.`,
    "",
    "RULES:",
    ...rules.map((rule, i) => `${i + 1}. ${rule}`),
    ...(spelling ? [spelling] : []),
  ].join("\n");
}

/* One more example sentence: the one question that writes an example
   anywhere in the app — a card as it is made, a card's plus, the reading
   window's button. Asked plainly and never checked (author 2026-11-29,
   run 139): written this short, the cloud model wrote no wrong sentence in
   87, against a check that set right ones aside and took twice as long.

   One meaning per sentence, chosen by the caller (`exampleMeaning`): told
   all of a word's meanings and asked to show another than the examples
   there, the cloud model wrote the second sentence in the same sense half
   the time; given one, nearly never. The examples already there go with the
   question, and the sentence differs from them in how it is built — told
   only "another situation", both models kept the frame and swapped the
   nouns (run 114). A slightly raised temperature for the same reason; at
   0.8 a sentence now and then broke agreement ("La cocina es acogedor").
   The translation natural, the meaning's word in it only where it reads so:
   told the meaning alone, the models bent the translation toward it ("Wie
   viel Verzögerung hat der Zug?", run 140), as a card's sentence is
   translated (cardSentencePrompt). */
export function exampleSentencePrompt({ source, reader, level, spelling }) {
  const own = source === reader;
  return [
    own
      ? `A reader is reading ${source}, their own language. Write one example sentence for a ${source} word, in the meaning given.`
      : `A reader whose own language is ${reader} is learning ${source} at level ${level}. Write one example sentence for a ${source} word, in the meaning given.`,
    "",
    "- The word itself stands in it, in the form the sentence needs, in the meaning given and never in another sense.",
    own
      ? "- A native speaker would say it so; at most 10 words."
      : "- A native speaker would say it so. Words and sentence shapes a reader at that level can read; at most 10 words.",
    "- It is unlike every example already there in how it is built, not only in its words: the word in another form or another place in the sentence, another tense or person, a question or a request where they are statements. The same frame with other words filled in is the same sentence.",
    "- Where the word very often goes with a particular word or preposition, the sentence shows it.",
    ...(own ? [] : [`- The translation is natural ${reader}, as a native speaker would say it. Where it reads naturally, it renders the word with the meaning given.`]),
    ...(spelling ? ["", spelling] : []),
    "",
    "Answer in exactly this shape, plain text, nothing else:",
    `EXAMPLE: <the sentence in ${source}>`,
    ...(own ? [] : [`TRANSLATION: <its translation into ${reader}>`]),
  ].join("\n");
}

export function exampleSentenceInput({ source, term, meaning, examples = [] }) {
  return [
    `Word (${source}): ${term}`,
    ...(meaning ? [`Meaning: ${meaning}`] : []),
    examples.length
      ? `Examples already there:\n${examples.map((one) => `- ${one.sentence}`).join("\n")}`
      : "No example yet.",
  ].join("\n");
}

export function explainMoreInput({ source, term, text, meaning, note, inText = true }) {
  return [
    inText ? `Text (${source}): ${text}` : null,
    `Term: ${term}`,
    `Short note already shown: ${[meaning, note].filter(Boolean).join(" - ") || "-"}`,
  ].filter(Boolean).join("\n");
}
