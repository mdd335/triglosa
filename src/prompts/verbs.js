/* The two questions about the verbs of a whole text. Where they stand in
   the translations is the word aligner's (run.js, run eighty-four).

   The first two are written in English whatever the languages are, name both
   of them outright, and take the persons and the tense names from the
   language's own grammar table. They carry no examples: it was measured
   that a model imitates the language of an example more reliably than it
   follows a rule, and every case of a Spanish tense under a text that was
   not Spanish came from examples in this prompt — 20 of them over four
   models, against none without. Naming the tenses of the text's
   own language closes the mirror image, where a bare prompt answers in the
   reader's language instead.

   Step one only finds the forms, step two annotates the ones chosen in
   between. Splitting them was measured: the selection sits on the critical
   path, and a heavier single prompt pulls the model away from the forms. */

import { withArticle } from "../text.js";

/* Step one: the bare list of forms. */
export function findVerbsPrompt({ source }) {
  return [
    `You extract verb forms from a ${source} text. Nothing else.`,
    "",
    "RULES:",
    "1. Output ONLY the verb forms, one per line, in the exact order they appear in the text.",
    "2. Copy each form exactly as written, including capitalisation and accents.",
    "3. Include every verb form: conjugated verbs, infinitives, participles, gerunds, verbs with attached pronouns, and the forms of to be and to have.",
    "4. A compound or periphrastic form is ONE line and includes its auxiliary.",
    "5. Include a reflexive or object pronoun that belongs to the verb.",
    `6. Where ${source} pulls one verb apart - a separable particle, an auxiliary standing far from its participle - give the parts in the order the text has them, joined by a plus sign: "part + part". Never invent the contiguous form.`,
    "7. Only actual verb forms. A noun or an adjective derived from a verb is not a verb, however verbal it looks. If a word carries an article or a plural ending, it is a noun. Output nothing rather than invent a verb for it.",
    "8. Work through the sentence from beginning to end. Do not stop early, do not jump ahead.",
    "9. If the text holds no verb form at all, output nothing.",
    "10. No numbering, no translations, no explanations, no empty lines.",
  ].join("\n");
}

/* The verb forms worth a row, the five hardest with what each one is, and
   a looked-up verb form alone (run 176). Written short: which of the five
   the reader gets is decided after it, by the level each tense is taught
   at (`withinLevel`). */
export function pickVerbsPrompt({ source, reader, level, tenses, persons, count = 5 }) {
  return [
    `Pick the ${count} given ${source} verb forms that are hardest for ${withArticle(reader)} learner of ${source}${level ? ` at level ${level}` : ""}, hardest first. All of them if fewer are given.`,
    "One line per form:",
    "form | dictionary form | meaning | person | tense",
    "- form: as given",
    `- dictionary form: as ${withArticle(source)} dictionary lists the verb`,
    `- meaning: one or two ${reader} infinitives, as a dictionary gives the verb`,
    `- person: exactly one of ${persons}, the one meant here`,
    `- tense: one of ${tenses}`,
    "No other text.",
  ].join("\n");
}
