/* The questions behind the reviews in sentences (src/practice.js): a short
   story written round the learner's words, and the reader's own version of
   a sentence judged word by word.

   The story is always written in the language being learned, with a
   translation per sentence, whichever way a sentence is then asked: written
   the other way round, the words the reader is to find would be only the
   model's guess at a translation, and the sentence shown would not need
   them.

   Written whole, in one question asked with thinking (author 2026-11-29):
   the model plans the story round the words before it writes, and checks
   it itself. Asked without, the stories lacked a thread and needed a check
   and two mendings of their own, and still came with a sentence set aside
   in one of five (run 132); asked a sentence at a time, they repeated
   themselves (run 102). Each word comes back on a line of its own, as it
   stands in the sentence and in the translation, so that the window marks
   it without knowing how the language inflects — named, not numbered: a
   model numbered its lines in its own order rather than the list's (run
   160). */

/* How long a sentence may be at each level: short enough for a beginner to
   hold in mind, long enough at the top for a sentence a native speaker
   would write. Readers of a study of this kind found more than about ten
   words too much (Paddags and others, 2024). */
export function practiceLength(level) {
  const band = String(level || "B1").toUpperCase()[0];
  return band === "A" ? 9 : band === "C" ? 16 : 12;
}

/* `must`: whether there are words to be used (the cards ready); `may`
   whether there are further words beside them, and `mayMost` how many of
   those the story may take — as many as fill it. Without either, the story
   holds no word of the learner's. The sentence is named the learner's
   language's only in the translation: given meanings in the reader's
   language, a model wrote the sentence in it too (run 102). */
export function practiceStoryPrompt({ source, reader, level, maxWords, sentences, wish = false, spelling = "", must = true, may = false, mayMost = 0 }) {
  const beginner = String(level || "").toUpperCase().startsWith("A");
  const first = String(level || "").toUpperCase() === "A1";
  const words = must || may;
  const good = [
    "It is a real little story: the same one or two people, one place, something that happens, with a beginning, a turn and an end. Each sentence follows from the one before and moves the story on. Someone who knows nothing of the vocabulary behind it should find it coherent and a little interesting.",
    `Every sentence is natural ${source} a native speaker would write, correct in every detail. ${first ? "Tell it in the present tense." : "Tell it in the past, as a story is told; the present only in what people say."}`,
    `Each sentence has at most ${maxWords} words. Every word that is not one of the learner's is ${beginner ? "a very common everyday word, one a beginner has met in the first weeks" : `one a learner at ${level} knows well`}.`,
    ...(must ? [`The learner's words are the reason for the story. Use every word marked MUST, each in one of the meanings given: the ${reader} translation renders it with that meaning, so that a learner putting the translation back into ${source} reaches for exactly that word. Any form the sentence needs is fine: a verb in any tense or person, a noun in any number or case, with or without an article.`] : []),
    ...(may ? [`Use as many words marked MAY as fit the story naturally, up to ${Math.max(1, mayMost)} of them${wish ? ", those that fit the wish first" : ""}${must ? "" : `, each in one of the meanings given, so that the ${reader} translation renders it with that meaning; any form the sentence needs is fine`}.`] : []),
    ...(words ? ["One or two of the learner's words in a sentence, never more. A sentence may hold none."] : ["The story holds none of the learner's words."]),
    ...(wish ? ["The learner wished for what the wish says - a topic, a situation, a grammar point or a tone. Follow it wherever it can be done naturally."] : []),
    `Write exactly ${sentences} sentence${sentences === 1 ? "" : "s"}, and a natural ${reader} translation of ${sentences === 1 ? "it" : "each"}.`,
  ];
  return [
    `You write a short story in ${source} for a learner whose own language is ${reader} and who is learning ${source} at level ${level}. The learner reviews their vocabulary with it: each sentence is shown in one language and they put it into the other.`,
    "",
    "What makes the story good:",
    ...good.map((line) => `- ${line}`),
    ...(spelling ? [`- ${spelling}`] : []),
    "",
    words
      ? "Before writing, plan: find one situation in which the words belong naturally, then the plot, then the sentences. Check every sentence against these rules and mend what fails."
      : "Before writing, plan the plot, then the sentences. Check every sentence against these rules and mend what fails.",
    "",
    "Answer in exactly this shape and nothing else, one block per sentence, in order:",
    `SENTENCE: <the ${source} sentence>`,
    `TRANSLATION: <its ${reader} translation>`,
    ...(words ? [
      "WORD <the learner's word, as the list gives it>: <the word as it stands in the sentence> = <the words of the translation that render it>",
      "with one WORD line for each of the learner's words the sentence holds.",
    ] : []),
  ].join("\n");
}

/* The learner's words, numbered, each with its meanings and whether it is
   to be used, and the wish in the reader's own words. `words` and
   `further` are `{ word, meaning }`, the word without its article. */
export function practiceStoryInput({ source, reader, words = [], further = [], wish = "" }) {
  const line = (one, index, mark) => `${index + 1}. ${one.word} - ${one.meaning || "-"} - ${mark}`;
  const all = [...words.map((one, index) => line(one, index, "MUST")), ...further.map((one, index) => line(one, words.length + index, "MAY"))];
  return [
    ...(all.length ? [`The learner's words (${source}), with their meanings in ${reader}:`, ...all] : []),
    ...(wish ? ["", `Wish: ${wish}`] : []),
    ...(all.length || wish ? [""] : []),
    `Write the story in ${source} and its translations in ${reader}.`,
  ].join("\n");
}

/* The reader's own version of a sentence, judged for each word they
   practise — either way round. What the window makes of it is only a
   proposal: the reader has the last word, as with every card. Written into
   the language learned, a synonym is not the word being learned, however
   right it is; put into the reader's own, any word that renders the meaning
   is. A letter's accent alone is a keyboard's trouble, not the word's. No
   note beside the verdicts: checked, too few were left to be worth the
   question (author 2026-11-29, runs 107 and 135). */
export function practiceGradePrompt({ source, reader, way = "produce" }) {
  if (way === "recognize") {
    return [
      `A learner of ${source} whose own language is ${reader} was shown a ${source} sentence and put it into ${reader}. Some words of the sentence are words they are practising; you judge whether they understood each of them.`,
      "",
      "RULES:",
      "1. Answer in exactly this shape and nothing else: one line for each practised word, in the order given:",
      "<its number>: RIGHT, NEAR or MISSING",
      `2. RIGHT: the learner's ${reader} renders the practised word's meaning correctly - any ${reader} word or phrase with that meaning will do, in any form.`,
      "3. NEAR: the learner rendered it with a meaning close to the right one, but not quite it.",
      "4. MISSING: the learner left it out, or rendered it with a wrong meaning.",
      "5. No heading, no markdown, no explanation.",
    ].join("\n");
  }
  return [
    `A learner of ${source} whose own language is ${reader} was shown a ${reader} sentence and wrote it in ${source}. Some words of the sentence are words they are practising; you judge how they wrote each of them.`,
    "",
    "RULES:",
    "1. Answer in exactly this shape and nothing else: one line for each practised word, in the order given:",
    "<its number>: RIGHT, FORM or MISSING",
    "2. RIGHT: the learner used the practised word, in a form that is correct in their own sentence. Another word order or other words around it do not matter, nor do capital letters or a missing accent mark.",
    "3. FORM: the learner used the practised word, but in a wrong form: a wrong ending, gender, article, tense, person, agreement or spelling.",
    "4. MISSING: the learner did not use the practised word - left it out, or wrote another word, even a correct one with the same meaning.",
    "5. No heading, no markdown, no explanation.",
  ].join("\n");
}

export function practiceGradeInput({ source, reader, way = "produce", shown, solution, words, attempt }) {
  const [from, to] = way === "recognize" ? [source, reader] : [reader, source];
  return [
    `Shown to the learner (${from}): ${shown}`,
    `A correct ${to} version: ${solution}`,
    "Practised words:",
    ...words.map((one, index) => `${index + 1}. ${one.word}${way === "recognize"
      ? ` - meaning: ${one.meaning || "-"}`
      : one.form ? ` (in the correct version: ${one.form})` : ""}`),
    `The learner wrote (${to}): ${attempt}`,
  ].join("\n");
}

/* Feedback on the reader's own version of a sentence, asked for on a
   button and never by itself (author 2026-12-01): what a teacher would say
   about it, a point to a line. Asked with thinking and never checked: the
   note asked beside the verdicts without thinking named rules that do not
   hold (run 107), and the check it then needed left almost none (run 135).

   Written in the language learned, the whole sentence is judged, not only
   the practised words; put into the reader's own, only whether they
   understood it — their own language is theirs. What is missing is never
   pointed at, nor the correct version repeated: both stand above the
   feedback. */
export function practiceFeedbackPrompt({ source, reader, level, way = "produce", spelling }) {
  const recognize = way === "recognize";
  const rules = recognize
    ? [
      `Judge only whether the learner understood the ${source} sentence: name each place where their ${reader} version says something else than the ${source} sentence, quote the ${source} words concerned and say in a few words what they mean.`,
      `Never correct the learner's ${reader}, and never explain what their own ${reader} words mean: they know their language. A rendering that says the same in the context - in other words, with a synonym, a regional word or another construction - is right, and nothing in it is named.`,
      `A slip of typing in their version - a letter missing, added or wrong in a word that is plainly meant - is read as the word meant and never named.`,
      "Where their version renders the meaning, write one short line saying so.",
    ]
    : [
      `Judge the learner's ${source} sentence as a teacher would: grammar, word forms, word choice, word order and spelling - the whole sentence, not only one word.`,
      "Name only mistakes you are certain of. A word, tense, order or phrasing a native speaker could also choose is no mistake, even where the correct version has another one; nor is a form that depends on who speaks, such as a feminine ending.",
      "Write each mistake as: \"<the learner's words, exactly as written>\" → \"<corrected>\": the reason in a few words. Quote only the few words concerned. Give a rule as the reason only where it is the real one; where the correct version only fits the story better, say that.",
      "A slip of typing - a letter missing, added or swapped in a word that is plainly meant - is named as a slip, in the same shape, without a rule.",
      "Where their sentence is correct but differs from the correct version, say that it is correct too. Where it is correct but a native speaker would hardly put it so, say once how they would.",
      "Where there is no mistake, write one short line saying the sentence is correct.",
      "Never mention capital letters or punctuation.",
    ];
  return [
    recognize
      ? `A learner of ${source} at level ${level}, whose own language is ${reader}, was shown a ${source} sentence and put it into ${reader}. They see a correct ${reader} version beside their own and asked for feedback on theirs.`
      : `A learner of ${source} at level ${level}, whose own language is ${reader}, was shown a ${reader} sentence and wrote it in ${source}. They see a correct ${source} version beside their own and asked for feedback on theirs.`,
    "",
    "RULES:",
    ...[
      `Write in ${reader}, at most three short lines, one point to a line. No heading, no list marks, no markdown.`,
      ...rules,
      "The sentence shown comes from a story written by a machine and may be odd or open to another reading: a version that follows another sensible reading of it is no mistake.",
      "Never say that something is missing or left out, and never repeat the correct version whole: the learner sees both versions.",
      "Match the level: plain words for a beginner. Address the learner informally, as a friend would.",
      `Everything is written in ${reader}, apart from the words you quote.`,
    ].map((rule, i) => `${i + 1}. ${rule}`),
    ...(spelling ? [spelling] : []),
  ].join("\n");
}

export function practiceFeedbackInput({ source, reader, way = "produce", shown, solution, attempt }) {
  const [from, to] = way === "recognize" ? [source, reader] : [reader, source];
  return [
    `Shown to the learner (${from}): ${shown}`,
    `A correct ${to} version: ${solution}`,
    `The learner wrote (${to}): ${attempt}`,
  ].join("\n");
}
