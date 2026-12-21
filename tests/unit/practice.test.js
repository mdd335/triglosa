/* The reviews in sentences: which cards a story holds and which way each
   sentence is asked (src/practice.js), finding its words in what the model
   wrote, reading its answers back (parse/practice.js), the questions
   (prompts/practice.js, ask.js), the round (ui/practice-round.js) and the
   page (ui/practice-view.js). */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

/* A label with the settings as a link, as plain text. */
const plain = (label) => label((word) => word).join("");

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.Node = dom.window.Node;

const { answerMark, feedbackMarks, furtherWords, spottableWords, withSpotted, storyCardsFor, hintForm, storyGlance, hintOf, markedParts, placeOf, practiceWord, sentenceOf, sentenceWay, storyCards, storyLength, storySentences, suggestedGrade, verdictByShape, yoursMarked } = await import("../../src/practice.js");
const { parsePracticeFeedback, parsePracticeGrade, parsePracticeStory } = await import("../../src/parse/practice.js");
const { practiceFeedbackPrompt, practiceGradeInput, practiceGradePrompt, practiceLength, practiceStoryInput, practiceStoryPrompt } = await import("../../src/prompts/practice.js");
const { FEEDBACK_THINKING, STORY_THINKING, gradePractice, practiceFeedback, practiceStory } = await import("../../src/ask.js");
const { furtherGone, practiceRound } = await import("../../src/ui/practice-round.js");
const { practiceView } = await import("../../src/ui/practice-view.js");
const { learnView } = await import("../../src/ui/learn-view.js");
const { cardId, queueOf } = await import("../../src/review.js");
const { emptyMemory, withCard, withWord, wordId } = await import("../../src/memory.js");
const { EXTRA, GRADES, STORY: IN_STORY, createSchedule } = await import("../../src/schedule.js");
const { labels } = await import("../../src/ui/labels.js");

const de = labels("de");
const HOUR = 3600000;
const START = new Date(2026, 10, 2, 12).getTime();
const schedule = await createSchedule({ fuzz: false });

function words(list, now = START) {
  let memory = emptyMemory();
  list.forEach(([word, meaning], index) => {
    memory = withCard(memory, { language: "es", word, now: now + index, card: { meaning, note: "" } });
  });
  return memory;
}

function answered(memory, word, way, grade, now) {
  const entry = memory.words[wordId("es", word)];
  const card = entry.cards?.[way] || schedule.fresh(cardId(entry, way), now);
  return withWord(memory, { language: "es", word, cards: { ...entry.cards, [way]: schedule.answered(card, grade, now) }, now });
}

const FIVE = [["el cajón", "Schublade"], ["abrir", "öffnen"], ["la llave", "Schlüssel"], ["buscar", "suchen"], ["la escalera", "Treppe"]];
const queueAt = (memory, newPerDay = 20) => queueOf(memory, "es", { now: START + HOUR, rules: { newPerDay, reviewsPerDay: 100 } });

test("a story holds the cards the queue asks now, both ways, as many as its sentences hold", () => {
  const many = words(Array.from({ length: 14 }, (_, index) => [`palabra${index}`, `Wort ${index}`]));
  const cards = storyCards(queueAt(many), { now: START + HOUR });
  assert.strictEqual(cards.length, 6, "five sentences unless the reader set another");
  assert.strictEqual(storyCards(queueAt(many), { now: START + HOUR, skip: cards.map((item) => cardId(item.entry, item.way)) }).length, 6);
  assert.strictEqual(storyCards(queueAt(many), { now: START + HOUR, most: 10 }).length, 13);
  assert.strictEqual(storyCards(queueAt(many), { now: START + HOUR, most: 5 }).length, storyCardsFor(5));
  assert.deepStrictEqual([3, 5, 10, 15].map((most) => storyLength(storyCardsFor(most), most)), [3, 5, 10, 15], "the cards fill the sentences asked for");
  assert.deepStrictEqual(storyCards({ learning: [], due: [], fresh: [] }), []);
  /* One or two words to a sentence, eight sentences at most. */
  assert.deepStrictEqual([1, 2, 4, 6, 10].map((count) => storyLength(count, 10)), [1, 2, 4, 5, 8]);
});

test("a word not known comes back in a later story, a step minutes away only where nothing else is left", () => {
  let memory = words(FIVE.slice(0, 2));
  memory = answered(memory, "el cajón", "recognize", GRADES.wrong, START + HOUR);
  const now = START + HOUR + 1000;
  const queue = queueOf(memory, "es", { now, rules: { newPerDay: 5 } });
  assert.deepStrictEqual(storyCards(queue, { now }).map((item) => item.entry.word), ["abrir"]);
  const later = answered(memory, "abrir", "recognize", GRADES.right, START + HOUR + 2000);
  const last = storyCards(queueOf(later, "es", { now: now + 2000, rules: { newPerDay: 5 } }), { now: now + 2000 });
  assert.deepStrictEqual(last.map((item) => item.entry.word), ["el cajón"]);
});

test("a sentence is asked the way its cards are due, never the other", () => {
  const item = (way) => ({ way });
  assert.strictEqual(sentenceWay([item("recognize"), item("recognize")]), "recognize");
  assert.strictEqual(sentenceWay([item("produce")]), "produce");
  assert.strictEqual(sentenceWay([item("recognize"), item("produce")]), "produce");
  /* Due both ways: written, and the card due to be understood not asked in it. */
  const mixed = sentenceOf({ sentence: "s", words: [{ word: "a" }, { word: "b" }] }, [item("recognize"), item("produce")]);
  assert.strictEqual(mixed.way, "produce");
  assert.deepStrictEqual(mixed.items, [item("produce")]);
  assert.deepStrictEqual(mixed.one.words, [{ word: "b" }]);
});

test("a word is named to the model by its card's word and every sense, without notes", () => {
  assert.deepStrictEqual(practiceWord({ word: "la fianza", meanings: [{ text: "die Kaution", note: "Miete" }, { text: "die Bürgschaft", note: "" }, { text: "das Pfand", note: "" }] }),
    { word: "la fianza", meaning: "die Kaution; die Bürgschaft; das Pfand" });
});

test("a word whose meanings are written in another language than the reader's own is named without them", () => {
  const entry = { word: "la fianza", meanings: [{ text: "die Kaution", note: "" }], meaningLanguage: "de" };
  assert.deepStrictEqual(practiceWord(entry, "en"), { word: "la fianza", meaning: "" });
  assert.deepStrictEqual(practiceWord(entry, "de"), { word: "la fianza", meaning: "die Kaution" });
  assert.deepStrictEqual(practiceWord({ ...entry, meaningLanguage: undefined }, "en"), { word: "la fianza", meaning: "die Kaution" }, "unstamped: the reader's");
});

test("a word whose third language is the reader's own is named with those meanings", () => {
  const entry = { word: "la fianza", meanings: [{ text: "die Kaution", note: "" }], meaningLanguage: "de", third: { language: "en", meanings: [{ text: "the deposit", note: "" }, { text: "the bail", note: "" }] } };
  assert.deepStrictEqual(practiceWord(entry, "en"), { word: "la fianza", meaning: "the deposit; the bail" });
  assert.deepStrictEqual(practiceWord(entry, "de"), { word: "la fianza", meaning: "die Kaution" }, "the card's own language: its own meanings");
  assert.deepStrictEqual(practiceWord(entry, "fr"), { word: "la fianza", meaning: "" }, "neither the reader's: none");
});

test("a word is found as written, inside a longer word, or by the form most like it", () => {
  const at = (text, piece, others) => {
    const found = placeOf(text, piece, others);
    return found ? text.slice(...found) : null;
  };
  assert.strictEqual(at("Abre el cajón, por favor.", "cajón"), "cajón");
  assert.strictEqual(at("Abre el cajón, por favor.", "el cajón"), "el cajón");
  assert.strictEqual(at("Der Brief liegt im Briefkasten.", "Brief"), "Brief");
  assert.strictEqual(at("فتح أحمد الباب بالمفتاح.", "المفتاح"), "بالمفتاح");
  assert.strictEqual(at("Ayer abrió la puerta.", "abrir"), "abrió");
  assert.strictEqual(at("Marta öffnete die Schublade.", "", ["die Schublade"]), "Schublade");
  assert.strictEqual(at("Er sah die Katze.", "", ["die Tür"]), null);
  assert.strictEqual(at("我昨天打开了抽屉。", "抽屉"), "抽屉");
});

const STORY = [
  "**SENTENCE 1:** Ana abrió el cajón.",
  "TRANSLATION: Ana öffnete die Schublade.",
  "WORD 2: abrió = öffnete",
  "WORD 1: cajón = Schublade",
  "",
  "SENTENCE: Dentro había una carta.",
  "TRANSLATION: Darin lag ein Brief.",
  "",
  "SENTENCE: Buscó la llave en la escalera.",
  "TRANSLATION: Sie suchte den Schlüssel auf der Treppe.",
  "WORD 3: Schlüssel = llave",
  "WORD 1: cajón = Schublade",
].join("\n");
const GIVEN = [{ word: "el cajón", meaning: "Schublade" }, { word: "abrir", meaning: "öffnen" }, { word: "la llave", meaning: "Schlüssel" }];

test("a story is read block by block, and its words found in sentence and translation", () => {
  const blocks = parsePracticeStory(STORY, 3);
  assert.deepStrictEqual(blocks.map((one) => one.sentence), ["Ana abrió el cajón.", "Dentro había una carta.", "Buscó la llave en la escalera."]);
  const story = storySentences(blocks, GIVEN);
  assert.deepStrictEqual(story[0].words.map((one) => [one.word, one.form, one.counterpart]), [["abrir", "abrió", "öffnete"], ["el cajón", "cajón", "Schublade"]]);
  /* A sentence without a word stays, for the story. */
  assert.deepStrictEqual(story[1].words, []);
  /* A line turned round is turned back; a word already used is not used again. */
  assert.deepStrictEqual(story[2].words.map((one) => [one.word, one.form, one.counterpart]), [["la llave", "llave", "Schlüssel"]]);
  assert.deepStrictEqual(parsePracticeStory("SENTENCE: Hola.\nTRANSLATION: Hola.", 1), []);
  /* A sentence with a colon of its own stands whole, in any script; a
     label in markdown and numbered is still a label. */
  const colon = parsePracticeStory("SENTENCE: Она засмеялась: на работу она пришла вовремя.\nTRANSLATION: Sie lachte: Sie kam pünktlich zur Arbeit.\n**Sentence 2:** Водитель сказал: «У меня нет сдачи».\n**TRANSLATION 2**: Der Fahrer sagte: „Ich habe kein Wechselgeld.“", 0);
  assert.deepStrictEqual(colon.map((one) => [one.sentence, one.translation]), [
    ["Она засмеялась: на работу она пришла вовремя.", "Sie lachte: Sie kam pünktlich zur Arbeit."],
    ["Водитель сказал: «У меня нет сдачи».", "Der Fahrer sagte: „Ich habe kein Wechselgeld.“"],
  ]);
  /* A word line naming its word, as the local model writes it (run 119). */
  const named = parsePracticeStory("SENTENCE: Buscaban la llave.\nTRANSLATION: Sie suchten den Schlüssel.\nWORD buscar: suchen\nWORD la llave: den Schlüssel\nWORD el tren: Zug", 2, ["buscar", "la llave"]);
  assert.deepStrictEqual(named[0].words, [{ index: 0, form: "buscar", counterpart: "suchen" }, { index: 1, form: "la llave", counterpart: "den Schlüssel" }]);
  const stories = storySentences(named, [{ word: "buscar", meaning: "suchen" }, { word: "la llave", meaning: "Schlüssel" }]);
  assert.deepStrictEqual(stories[0].words.map((one) => [one.form, one.counterpart]), [["Buscaban", "suchten"], ["la llave", "den Schlüssel"]]);
});

test("a word line names its word, and a line put to the wrong word is not taken for it", () => {
  /* Named as the question asks, also without the article the list gave. */
  const named = parsePracticeStory("SENTENCE: Mi presti una chiave?\nTRANSLATION: Can you lend me a key?\nWORD prestare: presti = lend\nWORD chiave: chiave = key", 3, ["la chiave", "il vicino", "prestare"]);
  assert.deepStrictEqual(named[0].words.map((one) => one.index), [2, 0]);
  /* The local model's way: the name, then "=" and the translation's words. */
  const local = parsePracticeStory("SENTENCE: Buscó la llave.\nTRANSLATION: Sie suchte den Schlüssel.\nWORD llave = den Schlüssel", 1, ["la llave"]);
  assert.deepStrictEqual(local[0].words, [{ index: 0, form: "la llave", counterpart: "den Schlüssel" }]);
  /* Numbered in the model's own order (run 160): "prestò" is a form of
     prestare, used already, never of la scala; "gatto" goes to il gatto,
     not to la nebbia. */
  const words = [{ word: "la chiave", meaning: "key" }, { word: "il vicino", meaning: "neighbour" }, { word: "prestare", meaning: "to lend" }, { word: "la scala", meaning: "ladder" }, { word: "il gatto", meaning: "cat" }, { word: "la nebbia", meaning: "fog" }];
  const raw = [
    "SENTENCE: «Mi presti una chiave?» chiese al vicino.", "TRANSLATION: “Can you lend me a key?” she asked the neighbour.", "WORD 2: presti = lend", "WORD 3: vicino = neighbour",
    "SENTENCE: Lui le prestò quella di riserva.", "TRANSLATION: He lent her the spare one.", "WORD 4: prestò = lent",
    "SENTENCE: Il gatto uscì e le corse incontro.", "TRANSLATION: The cat came out and ran to meet her.", "WORD 6: gatto = cat",
  ].join("\n");
  const story = storySentences(parsePracticeStory(raw, words.length), words);
  assert.deepStrictEqual(story.map((one) => one.words.map((word) => word.word)), [["prestare", "il vicino"], [], ["il gatto"]]);
  /* A form like none of the given words stays with its own: an irregular one. */
  const irregular = storySentences(parsePracticeStory("SENTENCE: Ayer fui al mercado.\nTRANSLATION: Gestern ging ich auf den Markt.\nWORD 1: fui = ging", 2), [{ word: "ir", meaning: "gehen" }, { word: "el mercado", meaning: "Markt" }]);
  assert.deepStrictEqual(irregular[0].words.map((one) => one.form), ["fui"]);
});

test("a grade reads NEAR as a wrong form", () => {
  assert.deepStrictEqual(parsePracticeGrade("1: RIGHT\n2: NEAR", 2), { verdicts: ["right", "form"] });
  assert.deepStrictEqual(parsePracticeGrade("1: MISSING", 2), { verdicts: ["missing", ""] });
});

test("no answer is proposed where the reader wrote nothing; a hint caps a word at 'with difficulty'", () => {
  assert.strictEqual(suggestedGrade({}), 0);
  assert.strictEqual(suggestedGrade({ hints: 2 }), 0);
  assert.strictEqual(suggestedGrade({ verdict: "right" }), 3);
  assert.strictEqual(suggestedGrade({ verdict: "form" }), 2);
  assert.strictEqual(suggestedGrade({ verdict: "right", hints: 1 }), 2);
  assert.strictEqual(suggestedGrade({ verdict: "missing", hints: 1 }), 1);
  assert.strictEqual(hintOf("cajón", 1), "c…");
  assert.strictEqual(hintOf("cajón", 9), "cajó…");
  assert.strictEqual(verdictByShape("Abre el cajón", "cajón"), "right");
  assert.strictEqual(verdictByShape("Abre la cajones", "cajón"), "form");
  assert.strictEqual(verdictByShape("Abre la gaveta", "cajón"), "missing");
  assert.deepStrictEqual(markedParts("Abre el cajón.", [[8, 13], [0, 4]]),
    [{ text: "Abre", mark: 1 }, { text: " el ", mark: -1 }, { text: "cajón", mark: 0 }, { text: ".", mark: -1 }]);
});

test("the questions name no language but the two, hold no example, and fit the level", () => {
  const system = practiceStoryPrompt({ source: "Spanish", reader: "German", level: "A2", maxWords: practiceLength("A2"), sentences: 4, wish: true });
  assert.match(system, /short story in Spanish for a learner whose own language is German and who is learning Spanish at level A2/);
  assert.match(system, /Write exactly 4 sentences, and a natural German translation of each\./);
  assert.match(system, /at most 9 words/);
  assert.match(system, /very common everyday word/);
  assert.match(system, /wished for what the wish says/);
  assert.match(system, /Use every word marked MUST, each in one of the meanings given/);
  assert.match(system, /Before writing, plan/);
  assert.doesNotMatch(system, /French|English|Italian|e\.g\.|for example/i);
  assert.strictEqual(practiceLength("C1"), 16);
  assert.match(practiceStoryPrompt({ source: "Spanish", reader: "German", level: "A1", maxWords: 9, sentences: 3 }), /Tell it in the present tense\./);
  const user = practiceStoryInput({ source: "Spanish", reader: "German", words: GIVEN, wish: "Krimi" });
  assert.match(user, /The learner's words \(Spanish\), with their meanings in German:\n1\. el cajón - Schublade - MUST\n2\. abrir - öffnen - MUST/);
  assert.match(user, /Wish: Krimi/);
  assert.match(user.split("\n").pop(), /Write the story in Spanish and its translations in German\./);
  assert.match(practiceGradePrompt({ source: "Spanish", reader: "German" }), /RIGHT, FORM or MISSING/);
  assert.match(practiceGradePrompt({ source: "Spanish", reader: "German", way: "recognize" }), /RIGHT, NEAR or MISSING/);
  assert.match(practiceGradeInput({ source: "Spanish", reader: "German", way: "recognize", shown: "Abre.", solution: "Öffne.", words: [{ word: "abrir", meaning: "öffnen" }], attempt: "Mach auf." }),
    /Shown to the learner \(Spanish\): Abre\.\n.*\n.*\n1\. abrir - meaning: öffnen\nThe learner wrote \(German\): Mach auf\./);
});

test("further words come with how many the story may take: as many as fill it beside the words to be used", async () => {
  const system = practiceStoryPrompt({ source: "Spanish", reader: "German", level: "B1", maxWords: 12, sentences: 5, wish: true, may: true, mayMost: 2 });
  assert.match(system, /Use as many words marked MAY as fit the story naturally, up to 2 of them, those that fit the wish first\./);
  assert.doesNotMatch(practiceStoryPrompt({ source: "Spanish", reader: "German", level: "B1", maxWords: 12, sentences: 5 }), /MAY/);
  const llm = fakeModel([STORY]);
  await practiceStory(llm, { source: "es", reader: "de", level: "B1", words: GIVEN.slice(0, 1), further: GIVEN.slice(1), most: 5 });
  assert.match(llm.asked[0].system, new RegExp(`up to ${storyCardsFor(5) - 1} of them`));
});

/* A model answering from a list, every question kept. */
function fakeModel(answers) {
  const asked = [];
  return {
    asked,
    chat: async (request) => {
      asked.push(request);
      return answers.shift();
    },
  };
}

test("a story is one question, asked with thinking and room for it; its words go without their articles and with every meaning", async () => {
  const llm = fakeModel([STORY]);
  const story = await practiceStory(llm, { source: "es", reader: "de", level: "B1", words: [...GIVEN, { word: "el brazo", meaning: "der Arm; die Armlehne" }], most: 3 });
  assert.deepStrictEqual(story.map((one) => one.sentence), ["Ana abrió el cajón.", "Dentro había una carta.", "Buscó la llave en la escalera."]);
  assert.deepStrictEqual(story[0].words.map((one) => one.word), ["abrir", "el cajón"], "the card's own word comes back");
  assert.strictEqual(llm.asked.length, 1, "no check and no mending");
  assert.strictEqual(llm.asked[0].think, STORY_THINKING);
  assert.match(llm.asked[0].user, /1\. cajón - Schublade - MUST\n2\. abrir - öffnen - MUST\n3\. llave - Schlüssel - MUST\n4\. brazo - Arm; Armlehne - MUST/);
  /* Nothing usable: asked once more, then none. */
  const twice = fakeModel(["", STORY]);
  assert.strictEqual((await practiceStory(twice, { source: "es", reader: "de", level: "B1", words: GIVEN, most: 3 })).length, 3);
  assert.strictEqual(twice.asked.length, 2);
  assert.strictEqual(await practiceStory(fakeModel(["", ""]), { source: "es", reader: "de", level: "B1", words: GIVEN, most: 3 }), null);
});

test("a story written in the reader's language is set aside and asked once more", async () => {
  const german = "SENTENCE: Ana öffnete die Schublade und suchte den Schlüssel.\nTRANSLATION: Ana öffnete die Schublade und suchte den Schlüssel.\nWORD 1: Schublade = Schublade";
  const llm = fakeModel([german, STORY]);
  const story = await practiceStory(llm, { source: "es", reader: "de", level: "B1", words: GIVEN, most: 3 });
  assert.strictEqual(story.length, 3);
  assert.strictEqual(llm.asked.length, 2);
});

test("a word called missing that stands in the reader's sentence is in a wrong form; one without a line is judged by shape", async () => {
  const judged = await gradePractice(fakeModel(["1: MISSING\n2: MISSING"]), {
    source: "es", reader: "de", shown: "Sie beschloss, die Schublade zu öffnen.", solution: "Decidió abrir el cajón.",
    words: [{ word: "abrir", form: "abrir" }, { word: "el cajón", form: "cajón" }], attempt: "Ella abre la gaveta.",
  });
  assert.deepStrictEqual(judged.verdicts, ["form", "missing"]);
  const shaped = await gradePractice(fakeModel(["1: RIGHT"]), {
    source: "es", reader: "de", shown: "Öffne die Schublade.", solution: "Abre el cajón.",
    words: [{ word: "abrir", form: "Abre" }, { word: "el cajón", form: "cajón" }], attempt: "Abre la gaveta.",
  });
  assert.deepStrictEqual(shaped, { verdicts: ["right", "missing"] });
});

/* The round, its model writing a story of a sentence per word. */
function roundFor(memory, { fail = [] } = {}) {
  const asked = [];
  const ask = {
    story: async ({ words: given }) => {
      asked.push(given.map((one) => one.word));
      const kept = given.map((one, index) => ({ ...one, index })).filter((one) => !fail.includes(one.word));
      return kept.map((one) => ({
        sentence: `Frase con ${one.word}.`,
        translation: `Satz mit ${one.meaning}.`,
        words: [{ ...one, at: [10, 10 + one.word.length], meant: [9, 9 + one.meaning.length], form: one.word, counterpart: one.meaning }],
      }));
    },
    grade: async () => ({ verdicts: ["form"] }),
    feedback: async (given) => {
      asked.push(["feedback", given.attempt]);
      return { lines: ["„la cajón“ → „el cajón“: cajón ist männlich."], plain: null };
    },
  };
  const control = practiceRound({ language: "es", ask, onChange: () => {} });
  let current = memory;
  const queue = () => queueAt(current);
  return { control, asked, queue, set: (next) => { current = next; } };
}

const memoryIds = (memory) => [...queueAt(memory).fresh].map((item) => cardId(item.entry, item.way));
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a round tells one story a sentence at a time; another only when asked for, and taken back across them", async () => {
  const memory = words(Array.from({ length: 16 }, (_, index) => [`palabra${index}`, `Wort ${index}`]));
  const { control, asked, queue, set } = roundFor(memory);
  control.start(queue);
  await control.round.task.done;
  await settle();
  assert.strictEqual(asked.length, 1, "no story written ahead");
  assert.strictEqual(asked[0].length, 6);
  const story = control.round.stories[0];
  assert.strictEqual(story.tasks.length, 6);
  assert.strictEqual(control.round.task, story.tasks[0]);
  /* Through the story, answering every word known: then it ends. */
  let after = memory;
  for (let at = 0; at < 6; at++) {
    const task = control.round.task;
    control.reveal();
    control.set(0, 3);
    control.answered();
    after = answered(after, task.items[0].entry.word, task.items[0].way, GRADES.right, START + HOUR);
    set(after);
    control.next(queue);
  }
  assert.strictEqual(control.round.task, null, "the story told, nothing more asked of the reader");
  /* The next story is written ahead while the story is read whole, for
     what is open once every answer stands. */
  assert.strictEqual(asked.length, 2, "written ahead at the end");
  await control.round.ahead.done;
  await settle();
  control.another(queue);
  assert.deepStrictEqual(asked.map((one) => one.length), [6, 6], "the story written ahead is taken, none asked again");
  assert.strictEqual(control.round.stories.length, 2);
  assert.strictEqual(control.round.task, control.round.stories[1].tasks[0]);
  /* Taken back across the stories: the last sentence of the first, the
     second kept for when another is asked for. */
  control.restore(story.tasks[5]);
  assert.strictEqual(control.round.task, story.tasks[5]);
  assert.strictEqual(control.round.stories.length, 1);
  control.next(queue);
  control.another(queue);
  assert.strictEqual(asked.length, 2, "the story put back is taken");
  assert.strictEqual(control.round.stories.length, 2);
});

test("taken back while the next story is still being written, that story is kept for when another is asked for", async () => {
  const memory = words(Array.from({ length: 12 }, (_, index) => [`palabra${index}`, `Wort ${index}`]));
  const { control, asked, queue, set } = roundFor(memory);
  control.start(queue);
  await control.round.task.done;
  await settle();
  const story = control.round.stories[0];
  let after = memory;
  while (control.round.task) {
    const task = control.round.task;
    control.reveal();
    task.items.forEach((_, index) => control.set(index, 3));
    control.answered();
    task.items.forEach((item) => { after = answered(after, item.entry.word, item.way, GRADES.right, START + HOUR); });
    set(after);
    control.next(queue);
  }
  const ahead = control.round.ahead;
  control.another(queue);
  assert.strictEqual(control.round.task, ahead, "the story written ahead, still being written");
  control.restore(story.tasks.at(-1));
  assert.strictEqual(control.round.ahead, ahead, "kept, not thrown away");
  await ahead.done;
  await settle();
  control.next(queue);
  control.another(queue);
  assert.strictEqual(asked.length, 2);
});

test("a story continued after the round was left asks no word answered meanwhile; the sentences stay", async () => {
  const memory = words(Array.from({ length: 12 }, (_, index) => [`palabra${index}`, `Wort ${index}`]));
  const { control, queue, set } = roundFor(memory);
  control.start(queue);
  await control.round.task.done;
  await settle();
  const story = control.round.stories[0];
  /* One word of a later sentence answered as cards meanwhile. */
  const later = story.tasks[3].items[0];
  set(answered(memory, later.entry.word, later.way, GRADES.right, START + HOUR));
  control.resume(queue);
  assert.strictEqual(control.round.task, story.tasks[0], "where it stood");
  assert.strictEqual(story.tasks.length, 6, "the sentences stay");
  assert.deepStrictEqual([story.tasks[3].items.length, story.tasks[3].words.length, story.tasks[3].grades.length], [0, 0, 0]);
  assert.strictEqual(story.tasks[2].items.length, 1);
  /* A further word answered after the story was written. */
  const further = { entry: memory.words[wordId("es", "palabra0")], way: "recognize", extra: true };
  story.tasks[4].items = [further];
  story.tasks[4].words = [{ word: "palabra0" }];
  story.tasks[4].grades = [0];
  story.tasks[4].hints = [0];
  story.tasks[4].touched = [false];
  control.resume(queue, (item) => item === further);
  assert.strictEqual(story.tasks[4].items.length, 0);
});

test("a further word removed or no longer learned while the story is away is not asked in the sentences still to come", async () => {
  const { withLearning, withoutWord } = await import("../../src/memory.js");
  const memory = words(Array.from({ length: 4 }, (_, index) => [`palabra${index}`, `Wort ${index}`]));
  const item = { entry: memory.words[wordId("es", "palabra0")], way: "recognize", extra: true };
  assert.strictEqual(furtherGone(memory, item), false);
  assert.strictEqual(furtherGone(withoutWord(memory, "es", "palabra0"), item), true);
  assert.strictEqual(furtherGone(withLearning(memory, { language: "es", word: "palabra0", on: false }), item), true);
  const { control, queue } = roundFor(memory);
  control.start(queue);
  await control.round.task.done;
  await settle();
  const story = control.round.stories[0];
  const later = story.tasks[2];
  later.items = [item];
  later.words = [{ word: "palabra0" }];
  later.grades = [0];
  later.hints = [0];
  later.touched = [false];
  const gone = withoutWord(memory, "es", "palabra0");
  control.resume(queue, (one) => furtherGone(gone, one));
  assert.deepStrictEqual([later.items.length, later.grades.length], [0, 0], "no grade asked for it");
});

test("a story under way is kept as plain data and goes on from it where it stood", async () => {
  const memory = words(Array.from({ length: 12 }, (_, index) => [`palabra${index}`, `Wort ${index}`]));
  const { control, asked, queue } = roundFor(memory);
  control.start(queue);
  assert.strictEqual(control.snapshot(), null, "being written: nothing to go on with");
  await control.round.task.done;
  await settle();
  control.next(queue);
  control.typed("Frase con");
  /* The window's own mark that an answer is being written is no state to keep. */
  control.round.task.writing = true;
  const kept = JSON.parse(JSON.stringify(control.snapshot()));
  assert.ok(!("writing" in kept.story.tasks[1]));
  assert.strictEqual(kept.position, 1);
  assert.strictEqual(kept.story.tasks.length, 6);
  const again = practiceRound({ language: "es", ask: { story: async () => { throw new Error("not asked"); } }, from: kept });
  const task = again.round.task;
  assert.strictEqual(task.position, 1);
  assert.strictEqual(task.typed, "Frase con");
  assert.strictEqual(task.story, again.round.stories[0]);
  assert.strictEqual(task.story.tasks[0].sentence, control.round.stories[0].tasks[0].sentence);
  again.resume(queue);
  again.reveal();
  again.answered();
  again.next(queue);
  assert.strictEqual(again.round.task.position, 2, "on along the same story");
  assert.strictEqual(asked.length, 1, "no story written anew");
  /* Told to its end, there is nothing left to keep. */
  while (control.round.task) { control.reveal(); control.answered(); control.next(queue); }
  assert.strictEqual(control.snapshot(), null);
});

test("the language's page offers no story to continue: a story left is gone back into from the language's line", () => {
  const { page } = drawn(null, words(FIVE.slice(0, 2)));
  assert.strictEqual(page.querySelector(".practice-resume"), null);
  assert.ok([...page.querySelectorAll(".learn-way-go button")].some((node) => node.textContent === de.practiceStart));
});

test("with no card ready the round asks the further words, and a sentence holding none of them is asked with nothing to answer", async () => {
  const memory = words(FIVE.slice(0, 1));
  const asked = [];
  const ask = {
    story: async ({ words: given, further }) => {
      asked.push([given.length, further.map((one) => one.word)]);
      return [
        { sentence: `Frase con ${further[0].word}.`, translation: `Satz mit ${further[0].meaning}.`,
          words: [{ ...further[0], index: 0, at: [10, 10 + further[0].word.length], meant: [9, 9 + further[0].meaning.length], form: further[0].word, counterpart: further[0].meaning }] },
        { sentence: "Dentro hay una carta.", translation: "Darin liegt ein Brief.", words: [] },
      ];
    },
    grade: async () => { throw new Error("not asked"); },
  };
  const entry = memory.words[wordId("es", "el cajón")];
  const control = practiceRound({ language: "es", ask, furtherOf: () => [{ entry, way: "recognize", ways: ["recognize"], extra: true }] });
  control.start(() => ({ learning: [], due: [], fresh: [] }));
  await control.round.task.done;
  await settle();
  assert.deepStrictEqual(asked, [[0, ["el cajón"]]]);
  const story = control.round.stories[0];
  assert.deepStrictEqual(story.tasks.map((task) => [task.way, task.items.length, !!task.items[0]?.extra]), [["recognize", 1, true], ["recognize", 0, false]]);
  control.next(() => ({ learning: [], due: [], fresh: [] }));
  control.typed("Darin ist ein Brief.");
  control.reveal();
  assert.strictEqual(control.round.task.judging, "", "nothing to judge");
  assert.ok(control.answered());
});

test("a sentence's words are asked in the order they stand in the sentence shown", async () => {
  const memory = words(FIVE.slice(0, 2));
  const ask = {
    story: async ({ words: given }) => [{
      sentence: `${given[1].word} y ${given[0].word}`,
      translation: `${given[0].meaning} und ${given[1].meaning}`,
      words: [
        { ...given[0], index: 0, at: [given[1].word.length + 3, given[1].word.length + 3 + given[0].word.length], meant: [0, given[0].meaning.length], form: given[0].word, counterpart: given[0].meaning },
        { ...given[1], index: 1, at: [0, given[1].word.length], meant: [given[0].meaning.length + 5, given[0].meaning.length + 5 + given[1].meaning.length], form: given[1].word, counterpart: given[1].meaning },
      ],
    }],
    grade: async () => ({ verdicts: [], note: "" }),
  };
  const recognized = practiceRound({ language: "es", ask });
  recognized.start(() => queueAt(memory));
  await recognized.round.task.done;
  const task = recognized.round.task;
  assert.strictEqual(task.way, "recognize");
  assert.deepStrictEqual(task.words.map((one) => one.at[0]), [0, task.words[1].at[0]]);
  assert.strictEqual(task.items[0].entry.word, task.words[0].word);
  /* Cards due to be written: their sentence is written, its words in the
     order of the translation shown. */
  const toWrite = Object.values(memory.words).reduce((next, entry) =>
    withWord(next, { language: entry.language, word: entry.word, direction: "produce" }), memory);
  const written = practiceRound({ language: "es", ask });
  written.start(() => queueAt(toWrite));
  await written.round.task.done;
  assert.strictEqual(written.round.task.way, "produce");
  assert.deepStrictEqual(written.round.task.words.map((one) => one.meant[0]), [0, written.round.task.words[1].meant[0]]);
});

test("a card no story finds a place for, twice, is left for the cards", async () => {
  const memory = words(FIVE);
  const { control, queue } = roundFor(memory, { fail: ["la llave"] });
  control.start(queue);
  await control.round.task.done;
  await settle();
  assert.ok(!control.round.stories[0].tasks.some((task) => task.items[0].entry.word === "la llave"));
  /* The answers are not written here: at the story's end the same cards are
     still open, la llave among them, and the next story misses it again. */
  for (let at = 0; at < 4; at++) {
    control.reveal();
    control.set(0, 1);
    control.answered();
    control.next(queue);
  }
  assert.strictEqual(control.round.task, null);
  control.another(queue);
  await control.round.task?.done;
  await settle();
  assert.ok(control.round.skipped.includes(cardId(memory.words[wordId("es", "la llave")], "recognize")));
});

test("a story written ahead and thrown away has not made its cards miss", async () => {
  const memory = words(FIVE);
  const { control, queue, set } = roundFor(memory, { fail: ["la llave"] });
  const llave = cardId(memory.words[wordId("es", "la llave")], "recognize");
  control.start(queue);
  await control.round.task.done;
  await settle();
  let after = memory;
  for (const task of control.round.stories[0].tasks) {
    control.reveal();
    control.set(0, 3);
    control.answered();
    after = answered(after, task.items[0].entry.word, task.items[0].way, GRADES.right, START + HOUR);
    control.next(queue);
  }
  set(after);
  await control.round.ahead?.done;
  await settle();
  /* Every other card answered elsewhere meanwhile: the story ahead no longer fits. */
  const open = [...queueAt(after).fresh].filter((item) => cardId(item.entry, item.way) !== llave);
  for (const item of open) after = answered(after, item.entry.word, item.way, GRADES.right, START + HOUR);
  set(after);
  control.another(queue);
  assert.ok(!control.round.skipped.includes(llave), "one miss in a story the reader saw, none in the one thrown away");
  assert.ok(control.round.task?.ids?.includes(llave), "still asked for in the next story");
});

test("no answer is proposed without a version written; one written is judged, a hint caps, the reader's choice stays", async () => {
  const memory = words(FIVE.slice(0, 1));
  const { control, queue } = roundFor(memory);
  control.start(queue);
  await control.round.task.done;
  const task = control.round.task;
  control.reveal();
  assert.deepStrictEqual(task.grades, [0]);
  assert.strictEqual(task.judging, "");

  const second = roundFor(memory);
  second.control.start(second.queue);
  await second.control.round.task.done;
  const written = second.control.round.task;
  second.control.hint(0);
  second.control.typed("Frase con el cajón");
  second.control.reveal();
  assert.strictEqual(written.judging, "working");
  await settle();
  assert.deepStrictEqual(written.grades, [2], "the proposal after a hint is at most with difficulty");
  second.control.set(0, 1);
  assert.deepStrictEqual(written.grades, [1]);
});

function drawn(practice, memory = words(FIVE.slice(0, 2)), rulesOf = () => ({}), picked = null, folded = new Set(), more = {}) {
  const calls = [];
  const tools = {
    canPractice: () => true,
    show: (next) => calls.push(["show", next]),
    speak: () => {},
    canSpeak: () => true,
    search: () => {},
    open: () => {},
    faultText: () => "Keine Verbindung zum KI-Modell.",
    practice: new Proxy({}, { get: (_, name) => (name === "wishOf" ? () => "Küche" : name === "mostOf" ? () => 7
      : name === "folded" ? () => folded : (...args) => calls.push([name, ...args])) }),
    ...more,
  };
  const page = practiceView({ memory, view: { language: "es", practice: true }, text: more.text || de, reader: "de", now: START + HOUR, rulesOf, practice, picked }, tools);
  return { page, calls };
}

function readyTask(way, extra = {}) {
  const memory = words(FIVE.slice(0, 2));
  const items = queueOf(memory, "es", { now: START + HOUR }).fresh;
  const task = {
    way, items, ids: ["a", "b"], status: "ready",
    sentence: "Ana abre el cajón.", translation: "Ana öffnet die Schublade.",
    words: [
      { word: "el cajón", meaning: "Schublade", form: "el cajón", counterpart: "die Schublade", at: [9, 17], meant: [11, 24] },
      { word: "abrir", meaning: "öffnen", form: "abre", counterpart: "öffnet", at: [4, 8], meant: [4, 10] },
    ],
    hints: [0, 0], typed: "", shown: false, judging: "", note: "", grades: [0, 0], touched: [false, false],
    ...extra,
  };
  task.story = { tasks: [task, {}, {}], ...extra.story };
  return task;
}

test("a language's page: its counts, then the cards and the story as equals, the wish and the length kept; no way to choose", () => {
  const { page, calls } = drawn(null);
  assert.strictEqual(page.querySelector(".learn-ways-title").textContent, "Spanisch");
  assert.strictEqual(page.querySelector(".learn-today-counts").textContent, `${de.readyToday}2 Neu0 Wiederholen`);
  /* No dot on the language's own page: the list says it. */
  assert.strictEqual(page.querySelector(".learn-today-dot"), null);
  const ways = [...page.querySelectorAll(".learn-way")];
  assert.deepStrictEqual(ways.map((way) => [way.querySelector(".learn-way-name").textContent, way.querySelector(".learn-way-lead").textContent]),
    [[de.reviewStart, de.reviewLead], [de.practiceStart, de.practiceLead]]);
  /* Both ways alike, each with its symbol, no key on them (author 2026-11-25). */
  const buttons = [...page.querySelectorAll(".learn-way-go button")];
  assert.deepStrictEqual(buttons.map((node) => [node.textContent, node.dataset.icon, node.disabled, !!node.dataset.primary]),
    [[de.reviewStart, "review", false, false], [de.practiceStart, "story", false, false]]);
  assert.strictEqual(page.querySelector(".pill-key"), null);
  assert.strictEqual(page.querySelector(".practice-wish").value, "Küche");
  /* The wish's name says what it is for; no hint under it (author 2026-11-27). */
  assert.strictEqual(page.querySelector(".learn-way-field .hint"), null);
  assert.strictEqual(page.querySelector("select"), null);
  /* The story's length as last set, kept within its bounds. */
  const most = page.querySelector(".practice-most");
  assert.strictEqual(most.value, "7");
  /* The same number field as the settings' own on a computer. */
  assert.ok(most.classList.contains("count"));
  buttons[1].click();
  most.value = "40";
  buttons[1].click();
  buttons[0].click();
  assert.deepStrictEqual(calls.slice(0, 2), [["go", "Küche", 7], ["go", "Küche", 15]]);
  assert.deepStrictEqual([calls[2][0], calls[2][1].review, calls[2][1].practice], ["show", true, false]);
  /* Back to the list. */
  page.querySelector(".way-back").click();
  assert.deepStrictEqual(calls[3], ["end"]);
});

test("a language's page greys what cannot start, and says why in its place", () => {
  /* Nothing left today: the cards greyed, the story all the same. */
  const done = drawn(null, words(FIVE.slice(0, 2)), () => ({ newPerDay: 0 })).page;
  assert.deepStrictEqual([...done.querySelectorAll(".learn-way-go button")].map((node) => node.disabled), [true, false]);
  assert.strictEqual(done.querySelector(".learn-way-lead").textContent, de.reviewDone);
  /* Done only because the day's share holds the rest: said, as at the
     reviews' end, with the way to the setting. */
  assert.strictEqual(done.querySelector(".learn-way .learn-review-held")?.textContent, de.reviewHeld("fresh", (words) => words).join(""));
  /* No reviews a day: the cards off, with the setting that did it. */
  const off = drawn(null, words(FIVE), () => ({ newPerDay: 5, reviewsPerDay: 0 })).page;
  assert.strictEqual(off.querySelector(".learn-way-lead").textContent, de.reviewsOffWhy);
  assert.strictEqual(off.querySelector(".learn-today-counts").textContent, de.reviewsOff);
  assert.strictEqual(off.querySelector(".learn-way-go button").disabled, true);
  /* No model: the story's box greyed, said why in place of what it is. */
  const none = drawn(null, words(FIVE), () => ({}), null, new Set(), { canPractice: () => false }).page;
  const story = none.querySelectorAll(".learn-way")[1];
  assert.ok(story.classList.contains("learn-way-off"));
  assert.strictEqual(story.querySelector(".learn-way-lead").textContent, plain(de.practiceNoModel));
  assert.deepStrictEqual([story.querySelector(".practice-wish").disabled, story.querySelector("button[data-icon=story]").disabled], [true, true]);
  assert.ok(none.querySelector(".practice-reach").hidden);
  /* A model set up but not yet allowed to receive texts (a phone) says where to allow it. */
  const declined = drawn(null, words(FIVE), () => ({}), null, new Set(), { canPractice: () => false, modelDeclined: () => true, text: labels("de", "ios") }).page;
  const phone = labels("de", "ios");
  assert.strictEqual(declined.querySelectorAll(".learn-way")[1].querySelector(".learn-way-lead").textContent, phone.modelDeclined);
});

test("on a phone the length is a minus and a plus, with no keyboard", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const { page, calls } = drawn(null);
    assert.strictEqual(page.querySelector("input.count"), null);
    /* A phone has no keys to name: none is drawn. */
    const shown = drawn({ task: readyTask("recognize", { shown: true }), stories: [] }).page;
    assert.strictEqual(shown.querySelector(".pill-key"), null);
    const [fewer, more] = page.querySelectorAll(".practice-step");
    const value = page.querySelector(".practice-stepper-value");
    assert.strictEqual(value.textContent, "7");
    more.click();
    more.click();
    assert.strictEqual(value.textContent, "9");
    for (let i = 0; i < 20; i += 1) fewer.click();
    assert.deepStrictEqual([value.textContent, fewer.disabled, more.disabled], ["3", true, false]);
    page.querySelector("button[data-icon=story]").click();
    assert.deepStrictEqual(calls.filter(([kind]) => kind !== "drafted"), [["go", "Küche", 3]]);
    /* Kept as set, for the page drawn again after another area. */
    assert.deepStrictEqual(calls.filter(([kind]) => kind === "drafted").at(-1), ["drafted", "es", { most: 3 }]);
    /* The reach heard the change: two words ready for three sentences. */
    assert.strictEqual(page.querySelector(".practice-reach").textContent, de.practiceReadyFor(2));
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("a story written without thinking after all says so over its first sentence and at its end", async () => {
  const story = { plain: { kind: "room" }, tasks: [] };
  const first = drawn({ task: readyTask("recognize", { story, position: 0 }), stories: [] });
  assert.strictEqual(first.page.querySelector(".practice-plain").textContent, de.practicePlain(de.practicePlainWhy.room));
  assert.strictEqual(drawn({ task: readyTask("recognize", { story, position: 1 }), stories: [] }).page.querySelector(".practice-plain"), null, "once, not over every sentence");
  assert.strictEqual(drawn({ task: readyTask("recognize", { story: { tasks: [] }, position: 0 }), stories: [] }).page.querySelector(".practice-plain"), null);
  const refused = drawn({ task: readyTask("recognize", { story: { plain: { kind: "refused", status: 400, detail: "Provider returned error" } }, position: 0 }), stories: [] });
  assert.strictEqual(refused.page.querySelector(".practice-plain").textContent, de.practicePlain("400: Provider returned error"));
  /* The question says why, where it fell back. */
  const llm = { chat: async ({ onPlain }) => { onPlain({ kind: "time" }); return STORY; } };
  assert.deepStrictEqual((await practiceStory(llm, { source: "es", reader: "de", level: "B1", words: GIVEN, most: 3 })).plain, { kind: "time" });
  assert.strictEqual((await practiceStory(fakeModel([STORY]), { source: "es", reader: "de", level: "B1", words: GIVEN, most: 3 })).plain, null);
});

test("a sentence to understand: marked, said aloud, a field and hints in the reader's language", () => {
  const { page, calls } = drawn({ task: readyTask("recognize", { hints: [2, 0] }), stories: [] });
  /* No line asking what to do (author 2026-11-27); the button names what it shows. */
  assert.strictEqual(page.querySelector(".learn-review-ask"), null);
  assert.strictEqual(page.querySelector(".learn-review-bar [data-primary] .row-button-label").firstChild.textContent, de.practiceShow);
  assert.deepStrictEqual([...page.querySelectorAll(".learn-review-left")].map((node) => node.textContent), [de.practiceSentenceOf(1, 3)],
    "where the story stands, nothing else");
  /* The starts given away in a row under the sentence, the hint's line
     after it, then the field; the sentence itself unchanged. */
  const under = page.querySelector(".practice-front").nextElementSibling;
  assert.deepStrictEqual([under.className, under.textContent], ["practice-hints", "el cajón → Sc…"]);
  assert.ok(!page.querySelector(".practice-hint-line"), "the line saying how goes once a hint stands");
  assert.strictEqual(drawn({ task: readyTask("recognize"), stories: [] }).page.querySelector(".practice-hint-line").textContent, de.practiceHintLine);
  assert.strictEqual(page.querySelector(".practice-front .practice-sentence").textContent, "Ana abre el cajón.");
  assert.deepStrictEqual([...page.querySelectorAll(".practice-mark")].map((node) => node.textContent), ["abre", "el cajón"]);
  assert.ok(page.querySelector(".practice-front [data-icon=\"speak\"]"));
  /* The hint gives away the start of the word in the translation, without
     its article. */
  assert.strictEqual(page.querySelector(".practice-hint-start").textContent, "Sc…");
  const field = page.querySelector(".practice-input");
  assert.deepStrictEqual(["writingsuggestions", "autocorrect"].map((name) => field.getAttribute(name)), ["true", "on"],
    "put into the reader's own language, the system may help them type");
  const writing = drawn({ task: readyTask("produce"), stories: [] }).page.querySelector(".practice-input");
  assert.deepStrictEqual(["writingsuggestions", "autocorrect", "autocomplete"].map((name) => writing.getAttribute(name)), ["false", "off", "off"],
    "written in the language learned, the system finishes no word for the reader");
  page.querySelectorAll(".practice-mark")[1].click();
  page.querySelector("[data-primary]").click();
  assert.deepStrictEqual(calls, [["hint", 0], ["reveal"]]);
});

test("once shown, every word has its three answers, none chosen, and Next waits for all", () => {
  const { page, calls } = drawn({ task: readyTask("produce", { shown: true, typed: "Ana abre la cajón.", hints: [1, 0] }), stories: [] });
  assert.deepStrictEqual([...page.querySelectorAll(".practice-caption")].map((node) => node.textContent), [de.practiceYours, de.practiceSolution]);
  assert.strictEqual(page.querySelector(".practice-note"), null, "no note under the answer (author 2026-11-29)");
  assert.deepStrictEqual([...page.querySelectorAll(".practice-yours .practice-mark")].map((node) => node.textContent), ["abre", "cajón"],
    "the practised words underlined in the reader's version too");
  assert.strictEqual(page.querySelector(".practice-words .practice-grades-label .name").textContent, de.practiceGradesLine(2));
  const rows = [...page.querySelectorAll(".practice-word")];
  /* Two lines: the word, its meaning and the way to it; then the answers. */
  assert.deepStrictEqual(rows.map((row) => [...row.children].map((one) => one.className)), [["practice-word-head", "practice-word-answers"], ["practice-word-head", "practice-word-answers"]]);
  assert.strictEqual(rows[0].querySelector(".practice-word-word").textContent, "el cajón");
  /* Every meaning with commas, none counted: they wrap rather than being cut. */
  const meaning = rows[0].querySelector(".practice-word-meaning");
  assert.ok(!meaning.querySelector(".practice-word-senses").textContent.includes(";"));
  assert.ok(meaning.querySelector(".learn-meaning-more").hidden);
  /* No web search or conjugation beside a word: the vocabulary has them
     (author 2026-11-23). */
  assert.strictEqual(rows[0].querySelector(".practice-word-tools [data-icon='search'], .practice-word-tools [data-icon='conjugation']"), null);
  assert.strictEqual(rows[0].querySelector(".practice-word-answers .learn-review-help-mark"), null, "what they mean stands at the top");
  const help = page.querySelector(".learn-review-top .learn-review-right .learn-heading-help");
  assert.ok(help.textContent.includes(de.learnAnswersLead) && help.textContent.includes(de.practiceHelpHint));
  /* First why the story takes a moment, then the answers under their own heading. */
  const parts = [...help.querySelectorAll(".help-part")];
  assert.strictEqual(parts[0].textContent, de.practiceHelpThinking);
  assert.strictEqual(parts[1].querySelector(".help-title").textContent, de.learnAnswers);
  assert.strictEqual(help.querySelector("button").getAttribute("aria-label"), de.practiceStart);
  rows[0].querySelector("[data-icon=\"vocabulary\"]").click();
  assert.deepStrictEqual(calls.splice(0)[0][0], "open");
  assert.deepStrictEqual(rows.map((row) => [...row.querySelectorAll(".practice-choice")].map((one) => one.getAttribute("aria-pressed"))),
    [["false", "false", "false"], ["false", "false", "false"]]);
  /* Every answer on offer, also for a word whose start was given away:
     what to choose then stands beside Learning. */
  assert.ok(![...page.querySelectorAll(".practice-choice")].some((one) => one.disabled));
  assert.ok(rows[0].querySelector("[data-icon=\"speak\"]"), "the word said aloud");
  assert.ok(page.querySelector("[data-primary]").disabled);
  rows[1].querySelector(".practice-choice[data-grade=\"2\"]").click();
  assert.deepStrictEqual(calls, [["set", 1, 2]]);
  const chosen = drawn({ task: readyTask("produce", { shown: true, grades: [2, 3] }), stories: [] });
  assert.ok(!chosen.page.querySelector("[data-primary]").disabled);
  assert.strictEqual(chosen.page.querySelector(".practice-choice[data-grade=\"3\"][aria-pressed=\"true\"]").textContent, de.reviewRight);
});

test("while the story is written the page says so; a fault is said with the ways on", () => {
  const writing = drawn({ task: { status: "writing" }, stories: [] });
  assert.strictEqual(writing.page.querySelector(".practice-waiting").textContent, de.practiceWriting);
  assert.ok(writing.page.querySelector(".learn-review-bar button").disabled);
  const failed = drawn({ task: { status: "failed", fault: { kind: "network" } }, stories: [] });
  assert.strictEqual(failed.page.querySelector(".practice-fault").textContent, "Keine Verbindung zum KI-Modell.");
  [...failed.page.querySelectorAll(".learn-review-bar button")].forEach((node) => node.click());
  assert.deepStrictEqual(failed.calls, [["retry"], ["asCards"]]);
  /* No card ready: no way to ask them as cards. */
  const bare = drawn({ task: { status: "failed" }, stories: [] }, words([]));
  assert.strictEqual(bare.page.querySelector(".practice-fault").textContent, de.practiceNone);
  assert.deepStrictEqual([...bare.page.querySelectorAll(".learn-review-bar button")].map((node) => node.textContent), [de.tryAgain]);
});

test("at the end the story stands in both languages, each word in its answer's colour, and another is offered", () => {
  const task = { position: 0, answered: true, grades: [1] };
  const told = [{ tasks: [task], sentences: [
    { sentence: "Ana abre el cajón.", translation: "Ana öffnet die Schublade.", words: [{ at: [12, 17] }] },
    { sentence: "Dentro hay una carta.", translation: "Darin liegt ein Brief.", words: [] },
  ] }];
  const { page, calls } = drawn({ task: null, stories: told });
  /* The story whole in the language learned, then whole in the reader's,
     each under its name, its words spans a hover can read. */
  assert.deepStrictEqual([...page.querySelectorAll(".practice-panel-label .name")].map((node) => node.textContent), ["Spanisch", "Deutsch"]);
  assert.deepStrictEqual([...page.querySelectorAll(".practice-panel")].map((box) => [box.dataset.panel, box.textContent]),
    [["0", "Ana abre el cajón. Dentro hay una carta."], ["1", "Ana öffnet die Schublade. Darin liegt ein Brief."]]);
  const second = page.querySelector(".practice-panel[data-panel=\"0\"]").querySelectorAll(".w")[4];
  assert.deepStrictEqual([second.textContent, second.dataset.from], ["Dentro", "19"]);
  assert.strictEqual(page.querySelector(".practice-story .practice-mark").dataset.grade, "1");
  /* The reader's own language folds away, the story's own does not. */
  const folds = [...page.querySelectorAll(".practice-panel-pane")].map((pane) => pane.querySelector(".label .fold"));
  assert.ok(!folds[0] && folds[1]);
  folds[1].click();
  assert.deepStrictEqual(calls.splice(0), [["fold", "story:own"]]);
  assert.strictEqual(page.querySelector(".practice-plain"), null);
  assert.strictEqual(drawn({ task: null, stories: [{ ...told[0], plain: { kind: "time" } }] }).page.querySelector(".practice-plain").textContent,
    de.practicePlain(de.practicePlainWhy.time), "written without thinking: said at the end too");
  /* Two cards left, never given to the story: said so. */
  assert.strictEqual(page.querySelector(".practice-rest-line").textContent, de.practiceRest(0, 0, 2, true));
  /* Given to it but placed nowhere, or asked and still due: said why. */
  const given = drawn({ task: null, stories: [{ ...told[0], ids: memoryIds(words(FIVE.slice(0, 2))) }] });
  assert.strictEqual(given.page.querySelector(".practice-rest-line").textContent, de.practiceRest(2, 0, 0, true));
  /* Another story first, however few cards are left. */
  const more = drawn({ task: null, stories: told }, words(FIVE), () => ({ newPerDay: 20 }));
  const ways = [...more.page.querySelectorAll(".learn-review-bar button")];
  assert.deepStrictEqual(ways.map((node) => node.textContent), [de.practiceAnother, de.practiceAsCards]);
  ways[0].click();
  assert.deepStrictEqual(more.calls, [["another"]]);
  assert.strictEqual(calls.length, 0);
  /* Nothing left: done, and another story all the same (author
     2026-11-23: practising sentences always to be had). */
  const none = drawn({ task: null, stories: told }, words([]));
  assert.strictEqual(none.page.querySelector(".learn-review-done-title").textContent, de.reviewDone);
  /* Nothing left to end on the last page: the way out is plain "Zurück"
     (author 2026-12-01). */
  assert.strictEqual(none.page.querySelector(".learn-top button").textContent, de.sheetBack);
  assert.deepStrictEqual([...none.page.querySelectorAll(".learn-review-bar button")].map((node) => node.textContent), [de.practiceAnother]);
  assert.strictEqual(none.page.querySelector(".practice-rest-line"), null, "no cards to practise named");
  /* The ways on follow the story, not held at the window's foot. */
  assert.ok(none.page.querySelector(".learn-review-bar").classList.contains("practice-end-bar"));
});

test("today's line leads to its language's page, a dot where cards are ready; no reviews a day said in place of the counts", () => {
  const shown = [];
  const draw = (memory, rules = { newPerDay: 5 }) => learnView({ memory, view: { language: "es" }, text: de, reader: "de", languages: ["es"], now: START + HOUR, rulesOf: () => rules },
    { show: (next) => shown.push(next) });
  const page = draw(words(FIVE));
  const row = page.querySelector(".learn-today-row");
  assert.strictEqual(row.tagName, "BUTTON");
  assert.strictEqual(row.querySelector(".row-button"), null);
  assert.ok(row.querySelector(".learn-today-dot"));
  row.click();
  assert.deepStrictEqual([shown[0].practice, shown[0].review, shown[0].language], [true, false, "es"]);
  /* None ready: no dot. */
  assert.strictEqual(draw(words(FIVE.slice(0, 2)), { newPerDay: 0 }).querySelector(".learn-today-dot"), null);
  /* No reviews a day: said in place of the counts, no dot. */
  const off = draw(words(FIVE), { newPerDay: 5, reviewsPerDay: 0 });
  assert.strictEqual(off.querySelector(".learn-today-counts").textContent, de.reviewsOff);
  assert.strictEqual(off.querySelector(".learn-today-dot"), null);
});

/* A memory of words asked before, `through` each the share of the time to
   its next review gone by at `now`. */
function learnedAt(list, now) {
  let memory = words(list.map(([word]) => [word, `${word}-Bedeutung`]));
  list.forEach(([word, days]) => {
    const entry = memory.words[wordId("es", word)];
    const last = now - days * 86400000;
    const card = { ...schedule.fresh(cardId(entry, "recognize"), last), status: "review", last, due: last + 10 * 86400000, log: [[last, 3]] };
    memory = withWord(memory, { language: "es", word, cards: { recognize: card }, now: last });
  });
  return memory;
}

test("further words fill a story beside the cards ready: the likeliest forgotten first, then words never asked, to be understood, within the day's new cards", () => {
  const now = START + 30 * 86400000;
  /* Ten days to each next review: two, nine and five gone by. */
  let memory = learnedAt([["el pan", 2], ["la sal", 9], ["el vino", 5]], now);
  memory = withCard(memory, { language: "es", word: "la mesa", now: now - 1000, card: { meaning: "Tisch", note: "" } });
  const rules = { direction: "both", newPerDay: 0, reviewsPerDay: 30 };
  const queue = queueOf(memory, "es", { now, rules });
  assert.deepStrictEqual([...queue.learning, ...queue.due, ...queue.fresh], [], "nothing ready");
  const further = furtherWords(memory, "es", { queue, now, rules, most: 5 });
  assert.deepStrictEqual(further.map((item) => [item.entry.word, item.way, item.ways]), [
    ["la sal", "recognize", ["recognize"]], ["el vino", "recognize", ["recognize"]], ["el pan", "recognize", ["recognize"]],
  ], "no new card a day: no word begun in a story");
  assert.ok(further.every((item) => item.extra));
  /* Reviews off: the queue is quiet and no word is begun in a story. */
  const room = { direction: "both", newPerDay: 1, reviewsPerDay: 0 };
  const roomy = queueOf(memory, "es", { now, rules: room });
  assert.strictEqual(roomy.newLeft, 0);
  assert.ok(!furtherWords(memory, "es", { queue: roomy, now, rules: room, most: 5 }).some((item) => item.entry.word === "la mesa"));
  /* With a wish, beyond the share. */
  assert.ok(furtherWords(memory, "es", { queue, now, rules, most: 5, wish: true }).some((item) => item.entry.word === "la mesa"));
  /* As many as the story still needs; with a wish the whole store up to
     24, words answered today too, the wish before the likeliest forgotten. */
  const many = words(Array.from({ length: 40 }, (_, index) => [`palabra${index}`, `Wort ${index}`]));
  const none = queueOf(many, "es", { now: START + HOUR, rules: { newPerDay: 0 } });
  assert.deepStrictEqual(furtherWords(many, "es", { queue: none, now: START + HOUR, most: 5 }), []);
  assert.strictEqual(furtherWords(many, "es", { queue: none, now: START + HOUR, most: 5, wish: true }).length, 24);
  const open = queueOf(many, "es", { now: START + HOUR, rules: { newPerDay: 40, reviewsPerDay: 0 } });
  assert.deepStrictEqual(furtherWords(many, "es", { queue: open, now: START + HOUR, most: 5, rules: { newPerDay: 40, reviewsPerDay: 0 } }), []);
  assert.strictEqual(furtherWords(many, "es", { queue: { ...open, newLeft: 40 }, now: START + HOUR, most: 5 }).length, storyCardsFor(5));
  const ready = storyCards(queueAt(many), { now: START + HOUR, most: 5 });
  assert.deepStrictEqual(furtherWords(many, "es", { queue: queueAt(many), ready, now: START + HOUR, most: 5 }), [], "the cards ready fill it");
  /* A word answered today only where the others do not fill the story,
     the way it was asked. */
  /* Its first answer the other way begins a card: one new card more. */
  const wider = { ...room, newPerDay: 2, reviewsPerDay: 30 };
  const today = answered(memory, "la sal", "produce", GRADES.right, now - 1000);
  /* A queue that left the new card to the story (its reviews used up, as it were). */
  const aside = { ...queueOf(today, "es", { now, rules: wider }), fresh: [], newLeft: 1 };
  const after = furtherWords(today, "es", { queue: aside, now, rules: wider, most: 5 });
  assert.deepStrictEqual(after.map((item) => [item.entry.word, item.way]).slice(-1), [["la sal", "produce"]]);
  assert.ok(furtherWords(today, "es", { queue: aside, now, rules: wider, most: 3 }).every((item) => item.entry.word !== "la sal"),
    "not where the others fill it");
  assert.ok(furtherWords(today, "es", { queue: aside, now, rules: wider, most: 3, wish: true }).some((item) => item.entry.word === "la sal"),
    "with a wish, offered all the same");
});

test("a further word takes its sentence's way where it may; a sentence of none is understood", () => {
  const due = (word, way) => ({ entry: { word }, way });
  const extra = (word, ways) => ({ entry: { word }, way: ways[0], ways, extra: true });
  const one = { sentence: "s", translation: "t", words: [{ word: "a" }, { word: "b" }, { word: "c" }] };
  const asked = sentenceOf(one, [due("a", "produce"), extra("b", ["recognize", "produce"]), extra("c", ["recognize"])]);
  assert.strictEqual(asked.way, "produce");
  assert.deepStrictEqual(asked.items.map((item) => [item.entry.word, item.way]), [["a", "produce"], ["b", "produce"]]);
  assert.strictEqual(sentenceWay([extra("b", ["recognize", "produce"])]), "produce");
  assert.strictEqual(sentenceWay([extra("c", ["recognize"])]), "recognize");
  assert.strictEqual(sentenceWay([]), "recognize");
});

test("a word begun in a story counts against the day's new cards; a further word's review against no day's reviews", () => {
  const memory = words(FIVE.slice(0, 2));
  const now = START + HOUR;
  const entry = memory.words[wordId("es", "abrir")];
  const card = schedule.answered(schedule.fresh(cardId(entry, "recognize"), now), GRADES.right, now, { mark: EXTRA });
  assert.strictEqual(card.log[0][2], "extra");
  const after = withWord(memory, { language: "es", word: "abrir", cards: { recognize: card }, now });
  const queue = queueOf(after, "es", { now: now + 1000, rules: { newPerDay: 1, reviewsPerDay: 30 } });
  assert.deepStrictEqual([queue.fresh, queue.newLeft], [[], 0], "the day's one new card begun in the story");
  /* Asked again early the next day, beyond the queue: the day's one
     review still to come. */
  const later = now + 86400000;
  const again = withWord(after, { language: "es", word: "abrir", cards: { recognize: schedule.answered(card, GRADES.right, later, { mark: EXTRA }) }, now: later });
  const cajon = withWord(again, { language: "es", word: "el cajón", now: later,
    cards: { recognize: { ...schedule.answered(schedule.fresh(cardId(again.words[wordId("es", "el cajón")], "recognize"), now - 9 * 86400000), GRADES.right, now - 9 * 86400000), due: later - 1000 } } });
  assert.strictEqual(queueOf(cajon, "es", { now: later + 1000, rules: { newPerDay: 0, reviewsPerDay: 1 } }).due.length, 1);
});

test("every answer in a story is marked as one, a further word's apart from a word of the queue", () => {
  assert.strictEqual(answerMark({ entry: { word: "abrir" }, way: "recognize" }), IN_STORY);
  assert.strictEqual(answerMark({ entry: { word: "abrir" }, way: "recognize", ways: ["recognize"], extra: true }), EXTRA);
});

test("the question offers the further words beside those to be used, for the sentences they leave", () => {
  const both = practiceStoryPrompt({ source: "Spanish", reader: "German", level: "B1", maxWords: 12, sentences: 5, wish: true, must: true, may: true, mayMost: 3 });
  assert.match(both, /Use every word marked MUST/);
  assert.match(both, /up to 3 of them, those that fit the wish first\./);
  assert.doesNotMatch(practiceStoryPrompt({ source: "Spanish", reader: "German", level: "B1", maxWords: 12, sentences: 5, must: true, may: true }), /fit the wish/);
  const alone = practiceStoryPrompt({ source: "Spanish", reader: "German", level: "B1", maxWords: 12, sentences: 5, must: false, may: true, mayMost: 4 });
  assert.match(alone, /up to 4 of them, each in one of the meanings given/);
  assert.doesNotMatch(alone, /MUST/);
  const bare = practiceStoryPrompt({ source: "Spanish", reader: "German", level: "B1", maxWords: 12, sentences: 5, must: false, may: false });
  assert.match(bare, /holds none of the learner's words/);
  assert.doesNotMatch(bare, /WORD/);
  const user = practiceStoryInput({ source: "Spanish", reader: "German", words: GIVEN.slice(0, 1), further: GIVEN.slice(1, 3) });
  assert.match(user, /1\. el cajón - Schublade - MUST\n2\. abrir - öffnen - MAY\n3\. la llave - Schlüssel - MAY/);
});

test("a story of none of the reader's words is a story all the same, also where the words asked for found no place", async () => {
  const story = "SENTENCE: Ana abrió la puerta.\nTRANSLATION: Ana öffnete die Tür.";
  const told = await practiceStory(fakeModel([story]), { source: "es", reader: "de", level: "B1", words: [], most: 1 });
  assert.deepStrictEqual(told.map((one) => [one.sentence, one.words.length]), [["Ana abrió la puerta.", 0]]);
  const asked = fakeModel([story]);
  assert.deepStrictEqual((await practiceStory(asked, { source: "es", reader: "de", level: "B1", words: GIVEN, most: 1 })).map((one) => one.words.length), [0]);
  assert.match(asked.asked[0].system, /Write exactly 1 sentence, and a natural German translation of it\./);
  const two = "SENTENCE: Ana abrió la puerta.\nTRANSLATION: Ana öffnete die Tür.\nSENTENCE: Entró.\nTRANSLATION: Sie trat ein.";
  assert.strictEqual((await practiceStory(fakeModel([two]), { source: "es", reader: "de", level: "B1", words: [], most: 1 })).length, 1, "no more than asked for");
});

test("a word of the vocabulary a story uses unasked is asked too, where a meaning of its card stands in the translation", () => {
  let memory = emptyMemory();
  [["ahora", "jetzt"], ["el cajón", "die Schublade"], ["la hora", "die Stunde"], ["abrir", "öffnen"]].forEach(([word, text], index) => {
    memory = withCard(memory, { language: "es", word, now: START + index, card: { meanings: [{ text, note: "" }], note: "" } });
  });
  memory = answered(memory, "ahora", "recognize", 3, START);
  memory = answered(memory, "la hora", "recognize", 3, START);
  const entry = (word) => memory.words[wordId("es", word)];
  /* No new card is begun this way: the day's new cards decide that. */
  const spottable = spottableWords(memory, "es", { queue: queueAt(memory, 0), rules: { direction: "both" } });
  assert.deepStrictEqual(spottable.map((item) => item.entry.word).sort(), ["ahora", "la hora"]);
  const items = [{ entry: entry("el cajón"), way: "recognize" }];
  const story = [
    { sentence: "Ahora Ana abre el cajón.", translation: "Jetzt öffnet Ana die Schublade.", words: [{ index: 0, word: "el cajón", meaning: "Schublade", at: [19, 24], meant: [24, 33], form: "cajón", counterpart: "Schublade" }] },
    { sentence: "Son las tres, dice la hora.", translation: "Es ist drei Uhr.", words: [] },
  ];
  const marked = withSpotted(story, items, spottable, { language: "es", reader: "de" });
  assert.deepStrictEqual(marked.sentences[0].words.map((one) => [one.word, one.form, one.counterpart, one.index]), [["el cajón", "cajón", "Schublade", 0], ["ahora", "Ahora", "Jetzt", 1]]);
  assert.strictEqual(marked.items[1].entry.word, "ahora");
  assert.strictEqual(marked.items[1].extra, true, "answered as a further word is");
  assert.deepStrictEqual(marked.sentences[1].words, [], "„Stunde“ is not what the translation says: not asked");
  /* A word of the day's queue keeps its own card. */
  const queued = spottableWords(memory, "es", { queue: queueAt(memory, 20), rules: { direction: "both" } }).find((item) => item.entry.word === "abrir");
  assert.ok(queued && !queued.extra);
  /* A word the story was given and used without saying so is found under its own number. */
  const given = withSpotted(story, [...items, { entry: entry("ahora"), way: "recognize" }], spottable, { language: "es", reader: "de" });
  assert.deepStrictEqual(given.sentences[0].words.map((one) => [one.word, one.index]), [["el cajón", 0], ["ahora", 1]]);
  assert.strictEqual(given.items.length, 2, "not added twice");
  /* One placed already is not looked for again. */
  const placed = [{ ...story[0], words: [...story[0].words, { index: 1, word: "ahora", meaning: "jetzt", at: [0, 5], meant: [0, 5], form: "Ahora", counterpart: "Jetzt" }] }];
  assert.strictEqual(withSpotted(placed, given.items, spottable, { language: "es", reader: "de" }).sentences[0].words.length, 2);
  /* Answered today, a word is not asked again, nor the other way. */
  assert.ok(!spottableWords(memory, "es", { queue: queueAt(memory, 0), rules: { direction: "both" }, now: START + HOUR }).some((item) => item.entry.word === "ahora"));
  /* Not before half the time to its next review has gone by: „con“ in
     nearly every story is not asked nearly every day. */
  let known = memory;
  for (let card = known.words[wordId("es", "ahora")].cards.recognize; card.due - card.last <= 4 * 24 * HOUR; card = known.words[wordId("es", "ahora")].cards.recognize) {
    known = answered(known, "ahora", "recognize", 3, card.due);
  }
  const card = known.words[wordId("es", "ahora")].cards.recognize;
  const at = (share) => card.last + share * (card.due - card.last);
  const spots = (now) => spottableWords(known, "es", { queue: { learning: [], due: [], fresh: [] }, rules: { direction: "both" }, now }).some((item) => item.entry.word === "ahora");
  assert.ok(!spots(at(0.4)), "not yet half way");
  assert.ok(spots(at(0.6)), "past half way");
  /* A word found unasked never decides the sentence's way. */
  assert.strictEqual(sentenceWay([{ way: "recognize", ways: ["recognize"], extra: true }, { way: "produce", spotted: true }]), "recognize");
  assert.strictEqual(sentenceWay([{ way: "produce", spotted: true }]), "produce");
});

test("where the aligner answered, a word used unasked is asked only where its meaning is what it became (author 2026-12-21)", () => {
  const memory = withCard(emptyMemory(), { language: "es", word: "con", now: START, card: { meanings: [{ text: "mit, bei", note: "" }], note: "" } });
  const spottable = [{ entry: memory.words[wordId("es", "con")], way: "recognize", ways: ["recognize"], extra: true }];
  const elsewhere = { sentence: "Anoté con qué frecuencia aparecen.", translation: "Ich notierte bei jedem Wort, wie häufig sie vorkommen.", words: [] };
  const across = [[0, 1], [1, 5], [2, 5], [3, 6], [4, 8]];
  const found = (one) => withSpotted([one], [], spottable, { language: "es", reader: "de" }).sentences[0].words.map((word) => word.counterpart);
  assert.deepStrictEqual(found(elsewhere), ["bei"], "without the aligner, any meaning in the sentence");
  assert.deepStrictEqual(found({ ...elsewhere, links: across }), [], "the \u201ebei\u201c found is not what \u201econ\u201c became");
  assert.deepStrictEqual(found({ ...elsewhere, links: { links: across, best: null } }), [], "as the shell answers it too");
  const there = { sentence: "Ana habla con Luis.", translation: "Ana spricht mit Luis.", words: [] };
  assert.deepStrictEqual(found({ ...there, links: [[0, 0], [1, 1], [2, 2], [3, 3]] }), ["mit"]);
  /* The meaning twice in the translation: the one the word became, as the shell's aligner answered (2026-12-21). */
  const twice = withCard(emptyMemory(), { language: "es", word: "en", now: START, card: { meanings: [{ text: "in, auf", note: "" }], note: "" } });
  const sofa = { sentence: "La lluvia paró y descansamos en el sofá.", translation: "Der Regen hörte auf und wir ruhten uns auf dem Sofa aus.", words: [],
    links: [[0, 0], [1, 1], [2, 2], [2, 3], [3, 4], [4, 6], [5, 8], [6, 9], [7, 10]] };
  const [onSofa] = withSpotted([sofa], [], [{ entry: twice.words[wordId("es", "en")], way: "recognize", ways: ["recognize"], extra: true }], { language: "es", reader: "de" }).sentences[0].words;
  assert.deepStrictEqual(onSofa.meant, [sofa.translation.indexOf("auf dem"), sofa.translation.indexOf("auf dem") + 3], "the second „auf“");
});

test("the round asks a word of the vocabulary the story used unasked", async () => {
  let memory = emptyMemory();
  memory = withCard(memory, { language: "es", word: "una carta", now: START, card: { meanings: [{ text: "der Brief", note: "" }], note: "" } });
  memory = answered(memory, "una carta", "recognize", 3, START);
  const ask = {
    story: async () => [{ sentence: "Dentro hay una carta.", translation: "Darin liegt ein Brief.", words: [] }],
    grade: async () => { throw new Error("not asked"); },
  };
  const control = practiceRound({ language: "es", reader: "de", ask, spottableOf: () => spottableWords(memory, "es", { queue: { learning: [], due: [], fresh: [] } }) });
  control.start(() => ({ learning: [], due: [], fresh: [] }));
  await control.round.task.done;
  await settle();
  const task = control.round.stories[0].tasks[0];
  assert.deepStrictEqual(task.words.map((one) => [one.form, one.counterpart]), [["carta", "Brief"]]);
  assert.strictEqual(task.items[0].extra, true);
});

test("a story that came to nothing twice running is said, not asked for again and again", async () => {
  let asked = 0;
  const ask = { story: async () => { asked += 1; return null; }, grade: async () => null };
  const control = practiceRound({ language: "es", ask });
  const empty = () => ({ learning: [], due: [], fresh: [] });
  control.start(empty);
  for (let i = 0; i < 4; i++) {
    await control.round.task.done;
    await settle();
  }
  assert.strictEqual(asked, 2);
  assert.strictEqual(control.round.task.status, "failed");
  control.retry(empty);
  await control.round.task.done;
  await settle();
  assert.strictEqual(asked, 3, "asked again on the button");
});

test("the start page says how far the words ready reach, only where they do not fill the sentences", () => {
  const { page } = drawn(null, words(FIVE.slice(0, 2)), () => ({ newPerDay: 20 }));
  const reach = page.querySelector(".practice-reach");
  assert.strictEqual(reach.textContent, de.practiceReadyFor(2));
  const most = page.querySelector(".practice-most");
  most.value = "2";
  most.dispatchEvent(new window.Event("input"));
  assert.ok(reach.hidden);
  const { page: empty } = drawn(null, words([]));
  assert.strictEqual(empty.querySelector(".practice-reach").textContent, de.practiceNoneReady);
});

test("a hint gives away the word, not a small word the model rendered in front of it, unless the word begins with it", () => {
  assert.strictEqual(hintForm("Im Dorf", "de", "Dorf"), "Dorf");
  assert.strictEqual(hintForm("A menudo", "es", "a menudo"), "A menudo");
  assert.strictEqual(hintForm("vermissen", "de", "vermissen"), "vermissen");
});

test("a story's hover: both texts whole, and where the aligner answered, which word became which", () => {
  const pairs = [
    { sentence: "Ana abre el cajón.", translation: "Ana öffnet die Schublade.", links: [[0, 0], [1, 1], [2, 2], [3, 3]] },
    { sentence: "Hay una carta.", translation: "Da ist ein Brief.", links: { links: [[0, 1], [1, 2], [2, 3]] } },
  ];
  const { panels, glance } = storyGlance(pairs, ["es", "de"]);
  assert.deepStrictEqual(panels.map((one) => one.text), ["Ana abre el cajón. Hay una carta.", "Ana öffnet die Schublade. Da ist ein Brief."]);
  const carta = glance.sentences[1].units.find((unit) => panels[0].text.slice(unit.start, unit.end) === "una carta");
  assert.deepStrictEqual(carta.to.map((range) => panels[1].text.slice(range.start, range.end)), ["ein Brief"]);
  assert.strictEqual(storyGlance([{ ...pairs[0], links: null }], ["es", "de"]).glance, null, "no hover without the aligner");
});

test("once the answer stands, a word of the language learned is picked as in a reading; before, it is not", () => {
  const before = drawn({ task: readyTask("recognize"), stories: [] });
  assert.strictEqual(before.page.querySelector(".practice-pickable"), null, "nothing to pick before the answer");
  const task = readyTask("recognize", { shown: true, grades: [0, 0] });
  const { page, calls } = drawn({ task, stories: [] });
  const learned = page.querySelector(".practice-pickable");
  assert.strictEqual(learned.dataset.panel, "0");
  document.body.append(page);
  /* The word where it stands now: the frame is drawn anew under the
     pointer while it is down, as in a reading. */
  const press = (from, kind) => learned.querySelector(`.w[data-from="${from}"]`).dispatchEvent(new window.MouseEvent(kind, { bubbles: true, button: 0 }));
  press(0, "mousedown");
  assert.deepStrictEqual([...learned.querySelectorAll(".sel.picked")].map((sel) => sel.textContent), ["Ana"], "framed from the press on");
  press(0, "mouseup");
  assert.deepStrictEqual(calls.at(-1), ["pick", { where: task, start: 0, end: 3, term: "Ana", sentence: "Ana abre el cajón." }]);
  /* Several words, by dragging across them. */
  press(4, "mousedown");
  press(9, "mousemove");
  assert.deepStrictEqual([...learned.querySelectorAll(".sel.picked")].map((sel) => sel.textContent), ["abre el"]);
  press(9, "mouseup");
  assert.deepStrictEqual(calls.at(-1), ["pick", { where: task, start: 4, end: 11, term: "abre el", sentence: "Ana abre el cajón." }]);
  page.remove();
  assert.strictEqual(page.querySelector(".practice-pickable[data-panel=\"1\"]"), null, "the reader's own words are not picked");
  /* Picked: framed, its counterpart too where the aligner knows it, and
     its area under the sentence, searching meanwhile. */
  const linked = { ...task, story: { tasks: [task], sentences: [{ links: [[0, 0], [1, 1], [2, 2], [3, 3]] }] }, position: 0 };
  const shown = drawn({ task: linked, stories: [] }, undefined, undefined, { where: linked, start: 4, end: 8, term: "abre", sentence: "Ana abre el cajón.", status: "working" });
  /* As a reading draws a picked word (marking.js): one `.sel` round the
     stretch, framed (`picked`) only where it was picked. */
  const sels = (page, panel) => [...page.querySelectorAll(`.words[data-panel="${panel}"] .sel`)]
    .map((sel) => [sel.textContent, sel.classList.contains("picked")]);
  assert.deepStrictEqual([sels(shown.page, 0), sels(shown.page, 1)], [[["abre", true]], [["öffnet", false]]]);
  /* Several words: one stretch, the space between them in it, and the
     practised words' marks inside it. */
  const several = drawn({ task: linked, stories: [] }, undefined, undefined, { where: linked, start: 4, end: 11, term: "abre el", sentence: "Ana abre el cajón.", status: "working" });
  assert.deepStrictEqual([sels(several.page, 0), sels(several.page, 1)], [[["abre el", true]], [["öffnet die", false]]]);
  const group = several.page.querySelector(".words[data-panel=\"0\"] .sel");
  assert.deepStrictEqual([...group.children].map((piece) => [piece.className, piece.textContent]),
    [["mark practice-mark", "abre"], ["g", " "], ["mark practice-mark", "el"]]);
  assert.ok(shown.page.querySelector(".practice-picked-area .label").textContent.startsWith(`${de.marked} · Spanisch`));
  /* A cross closes it, where the reading folds (author 2026-11-30). */
  const label = shown.page.querySelector(".practice-picked-area .label");
  assert.ok(!label.querySelector('[data-icon="open"]'), "no fold");
  label.querySelector('[data-icon="close"]').click();
  assert.deepStrictEqual(shown.calls.at(-1), ["letGo"]);
});

test("a word picked in a sentence practised has the reading's own area: the longer explanation, an example and the steps along its synonyms", () => {
  const task = readyTask("recognize", { shown: true, grades: [3, 3] });
  const linked = { ...task, story: { tasks: [task], sentences: [{ links: [[0, 0], [1, 1], [2, 2], [3, 3]] }] }, position: 0 };
  const before = { text: "abre", infinitive: "abrir", meaning: "öffnen", note: "Er öffnet etwas.", synonyms: ["destapar"] };
  const marked = { text: "destapar", meaning: "aufdecken", note: "Etwas aufdecken.", more: "Länger erklärt.", examples: [{ sentence: "Destapa la olla.", translation: "Deck den Topf auf." }], back: before };
  const picked = { where: linked, start: 4, end: 8, term: "destapar", sentence: "Ana abre el cajón.", status: "", marked, trail: [before, marked], place: 1 };
  const calls = [];
  const rowTools = { reader: "de", speak: () => {}, canSpeak: () => true, search: () => {}, searchName: () => "", cardFor: () => true, card: () => {} };
  const practice = new Proxy({}, { get: (_, name) => (name === "folded" ? () => new Set() : name === "rowTools" ? () => rowTools : (...args) => calls.push([name, ...args])) });
  const page = practiceView({ memory: words(FIVE.slice(0, 2)), view: { language: "es", practice: true }, text: de, reader: "de", now: START + HOUR, practice: { task: linked, stories: [] }, picked },
    { canPractice: () => true, show: () => {}, speak: () => {}, canSpeak: () => true, faultText: () => "", practice });
  const area = page.querySelector(".practice-picked-area");
  assert.ok(area.querySelector(".explanation.more").textContent.includes("Länger erklärt."));
  assert.strictEqual(area.querySelector(".example .sentence").textContent, "Destapa la olla.");
  const icon = (name) => area.querySelector(`button[data-icon="${name}"]`);
  /* Asked for already: no button for the longer explanation any more. */
  assert.strictEqual(icon("more"), null);
  icon("example").click();
  assert.deepStrictEqual(calls.pop(), ["example", marked]);
  assert.strictEqual(icon("next").disabled, true);
  icon("previous").click();
  assert.deepStrictEqual(calls.pop(), ["step", -1]);
  /* The word before: its longer explanation on its button, its synonym
     looked up through the practice's own trail. */
  const first = practiceView({ memory: words(FIVE.slice(0, 2)), view: { language: "es", practice: true }, text: de, reader: "de", now: START + HOUR, practice: { task: linked, stories: [] },
    picked: { ...picked, marked: before, place: 0, term: "abre" } }, { canPractice: () => true, show: () => {}, speak: () => {}, canSpeak: () => true, faultText: () => "", practice });
  first.querySelector(`.practice-picked-area button[data-icon="more"]`).click();
  assert.deepStrictEqual(calls.pop(), ["more", before]);
  first.querySelector(".practice-picked-area .synonym").click();
  assert.deepStrictEqual(calls.pop(), ["lookUp", "destapar", before]);
});

test("on a phone a word of a sentence practised is looked up on a tap, or marked by a sweep and copied on the reading's row", async () => {
  const { nameTouchPick } = await import("../../src/ui/selection.js");
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const touch = (type, target, x = 10) => {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [{ clientX: x, clientY: 10, target }] });
    target.dispatchEvent(event);
  };
  const fromPoint = document.elementFromPoint;
  try {
    /* The row is named once, by the reading window (reading-view.js). */
    const copied = [];
    nameTouchPick(de.lookUpMarked, { label: de.copy, done: de.copied, copy: (words) => copied.push(words) });
    const task = readyTask("recognize", { shown: true, grades: [3, 2] });
    const { page, calls } = drawn({ task, stories: [] });
    document.body.append(page);
    const word = (from) => page.querySelector(`.practice-pickable .w[data-from="${from}"]`);
    /* Swept over: marked, the row standing. */
    document.elementFromPoint = () => word(4);
    touch("touchstart", word(4));
    touch("touchmove", word(4), 40);
    touch("touchend", word(4));
    document.elementFromPoint = fromPoint;
    const row = document.querySelector(".touch-pick");
    assert.strictEqual(row.hidden, false);
    assert.deepStrictEqual([row.querySelector(".touch-pick-label").textContent, row.querySelector(".touch-pick-text").textContent], [de.lookUpMarked, "abre"]);
    const copy = row.querySelector(".touch-pick-copy");
    assert.strictEqual(copy.hidden, false);
    touch("touchstart", copy);
    touch("touchend", copy);
    assert.deepStrictEqual(copied, ["abre"]);
    /* Tapped: looked up at once. */
    touch("touchstart", word(9));
    touch("touchend", word(9));
    assert.deepStrictEqual(calls.at(-1), ["pick", { where: task, start: 9, end: 11, term: "el", sentence: "Ana abre el cajón." }]);
    page.remove();
  } finally {
    nameTouchPick("", { label: "", done: "", copy: null });
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("the story at the end: one text a language, its words placed in it, each practised word in its answer's colour", () => {
  const w1 = [{ word: "abrir", at: [4, 9], meant: [4, 11] }];
  const w2 = [{ word: "la llave", at: [8, 16], meant: [6, 19] }];
  const sentences = [
    { sentence: "Ana abrió el cajón.", translation: "Ana öffnete die Schublade.", words: w1 },
    { sentence: "Dentro, la llave.", translation: "Darin der Schlüssel.", words: w2 },
  ];
  const story = { sentences, tasks: [{ position: 0, answered: true, words: w1, grades: [3] }, { position: 1, answered: true, words: w2, grades: [1] }], ids: [] };
  const picked = { where: story, start: 20, end: 26, term: "Dentro", sentence: sentences[1].sentence, status: "working" };
  const { page } = drawn({ task: null, stories: [story] }, undefined, undefined, picked);
  const box = page.querySelector(".words[data-panel=\"0\"]");
  assert.strictEqual(box.textContent, "Ana abrió el cajón. Dentro, la llave.");
  /* Every piece knows its place in the whole, the space between two
     sentences included. */
  assert.ok([...box.querySelectorAll(".w, .g")].every((piece) => box.textContent.slice(Number(piece.dataset.from), Number(piece.dataset.to)) === piece.textContent));
  assert.deepStrictEqual([...box.querySelectorAll(".practice-mark")].map((mark) => [mark.textContent, mark.dataset.grade]), [["abrió", "3"], ["la llave", "1"]]);
  assert.deepStrictEqual([...page.querySelectorAll(".words[data-panel=\"1\"] .practice-mark")].map((mark) => mark.textContent), ["öffnete", "der Schlüssel"]);
  assert.deepStrictEqual([...box.querySelectorAll(".sel.picked")].map((sel) => sel.textContent), ["Dentro"]);
});

test("the reader's version: practised words where they plainly stand, nothing else by shape", () => {
  const words = [{ word: "abrir", form: "abrió", counterpart: "öffnete", meaning: "öffnen" },
    { word: "el cajón", form: "el cajón", counterpart: "die Schublade", meaning: "die Schublade; die Lade" }];
  const cut = (line, places) => places.map((at) => at && line.slice(...at));
  const written = "Ana abría la cajón lentamente.";
  assert.deepStrictEqual(cut(written, yoursMarked(written, { words })), ["abría", "cajón"], "another word, a synonym or a short article is not pointed at");
  const near = "Ana abrió los cajones despacito.";
  assert.deepStrictEqual(cut(near, yoursMarked(near, { words })), ["abrió", "cajones"]);
  const understood = "Ana machte die Lade auf.";
  assert.deepStrictEqual(cut(understood, yoursMarked(understood, { words, way: "recognize" })), [null, "die Lade"],
    "put into the reader's own language: a meaning of the card counts, another wording is left unmarked");
});

test("a form wrong only in its accents is proposed as right, a wrong ending still as a wrong form", async () => {
  const asked = { source: "es", reader: "de", shown: "Sie öffnete die Schublade.", solution: "Abrió el cajón.", words: [{ word: "abrir", form: "Abrió" }] };
  assert.deepStrictEqual((await gradePractice(fakeModel(["1: FORM"]), { ...asked, attempt: "Abriò el cajón." })).verdicts, ["right"]);
  assert.deepStrictEqual((await gradePractice(fakeModel(["1: FORM"]), { ...asked, attempt: "Abría el cajón." })).verdicts, ["form"]);
  assert.strictEqual(verdictByShape("Abrio el cajon.", "Abrió"), "right");
});

test("a word called missing that stands in the reader's sentence as in the solution is proposed as right", async () => {
  const asked = {
    source: "es", reader: "de", shown: "Sie fand einen Schlüssel in der Schublade.", solution: "Encontró una llave en el cajón.",
    words: [{ word: "la llave", form: "llave" }, { word: "encontrar", form: "Encontró" }],
  };
  assert.deepStrictEqual((await gradePractice(fakeModel(["1: MISSING\n2: RIGHT"]), { ...asked, attempt: "Encontró una llave en el cajón" })).verdicts, ["right", "right"]);
  assert.deepStrictEqual((await gradePractice(fakeModel(["1: MISSING\n2: MISSING"]), { ...asked, attempt: "Encontraba una llavecita en el cajón" })).verdicts, ["form", "form"]);
  assert.deepStrictEqual((await gradePractice(fakeModel(["1: MISSING\n2: RIGHT"]), { ...asked, way: "recognize", attempt: "Encontró una llave en el cajón" })).verdicts, ["missing", "right"],
    "put into the reader's own language, a model's missing stays");
});

test("a form written right beside a wrong article or ending stays as the model judged it", async () => {
  const grade = async (raw, asked) => (await gradePractice(fakeModel([raw]), { source: "es", reader: "de", shown: "-", ...asked })).verdicts;
  const drawer = { solution: "Abre el cajón, por favor.", words: [{ word: "el cajón", form: "cajón" }] };
  assert.deepStrictEqual(await grade("1: FORM", { ...drawer, attempt: "Abre la cajón por favor" }), ["form"]);
  assert.deepStrictEqual(await grade("1: FORM", { ...drawer, attempt: "Abre el cajon, por favor" }), ["right"]);
  const strike = { source: "fr", solution: "Les trains ne circulent pas à cause de la grève.", words: [{ word: "la grève", form: "grève" }] };
  assert.deepStrictEqual(await grade("1: FORM", { ...strike, attempt: "Les trains ne roulent pas a cause du grève." }), ["form"]);
  const excuse = { source: "de", solution: "Das ist eine schlechte Ausrede.", words: [{ word: "die Ausrede", form: "Ausrede" }] };
  assert.deepStrictEqual(await grade("1: FORM", { ...excuse, attempt: "Das ist ein schlechter Ausrede." }), ["form"]);
  const first = { solution: "Abrió el cajón.", words: [{ word: "abrir", form: "Abrió" }] };
  assert.deepStrictEqual(await grade("1: MISSING", { ...first, attempt: "abrio el cajon" }), ["right"], "a form first in the sentence is held with the word after it");
});

test("a judged sentence is asked once, without a note", async () => {
  const asked = { source: "es", reader: "de", shown: "Er zweifelte.", solution: "Dudaba.", words: [{ word: "dudar", form: "Dudaba" }], attempt: "Dudó." };
  const model = fakeModel(["1: FORM"]);
  assert.deepStrictEqual(await gradePractice(model, asked), { verdicts: ["form"] });
  assert.strictEqual(model.asked.length, 1);
  assert.doesNotMatch(model.asked[0].system, /NOTE/);
});

test("a sentence asked: the story so far small above it, in the language of the side shown; nothing said while the answer is checked", () => {
  const first = readyTask("recognize");
  assert.strictEqual(drawn({ task: first, stories: [] }).page.querySelector(".practice-so-far"), null, "nothing before the first");
  const sentences = [
    { sentence: "Ana llega a casa.", translation: "Ana kommt nach Hause." },
    { sentence: "Busca la llave.", translation: "Sie sucht den Schlüssel." },
    { sentence: "Ana abre el cajón.", translation: "Ana öffnet die Schublade." },
  ];
  const later = (way) => {
    const task = readyTask(way);
    task.position = 2;
    task.story = { tasks: [{}, {}, task], sentences };
    return drawn({ task, stories: [] }).page;
  };
  const above = later("recognize").querySelector(".practice-so-far");
  assert.strictEqual(above.textContent, "Ana llega a casa. Busca la llave.");
  assert.ok(above.nextElementSibling.classList.contains("practice-card"), "over the sentence asked");
  assert.strictEqual(later("produce").querySelector(".practice-so-far").textContent, "Ana kommt nach Hause. Sie sucht den Schlüssel.");
  const checking = drawn({ task: readyTask("produce", { shown: true, typed: "Ana abre el cajón.", judging: "working" }), stories: [] });
  assert.strictEqual(checking.page.querySelector(".practice-note"), null);
  assert.ok(checking.page.querySelector(".practice-yours"));
});

test("the way out of a story leads to its language's page, cards ready or not", () => {
  const story = [{ tasks: [{ position: 0, answered: true, grades: [] }], sentences: [{ sentence: "Hola.", translation: "Hallo.", words: [] }] }];
  for (const memory of [undefined, words([])]) {
    const { page, calls } = drawn({ task: null, stories: story }, memory);
    page.querySelector(".learn-top button").click();
    assert.deepStrictEqual(calls.at(-1), ["end"]);
  }
});

test("the story's end: a word picked shows its area under the language learned; the wish shows an idea, not as typed", () => {
  const story = { tasks: [{ position: 0, answered: true, grades: [] }], sentences: [{ sentence: "Ana abre el cajón.", translation: "Ana öffnet die Schublade.", words: [] }] };
  const { page } = drawn({ task: null, stories: [story] }, undefined, undefined, { where: story, start: 4, end: 8, term: "abre", sentence: "Ana abre el cajón.", status: "working" },
    new Set(), { practice: new Proxy({}, { get: (_, name) => (name === "rowTools" ? () => ({}) : name === "folded" ? () => new Set() : () => {}) }) });
  const area = page.querySelector(".practice-picked-area");
  assert.ok(area.previousElementSibling.querySelector(".practice-panel[data-panel=\"0\"]"), "right under the language learned");
  const start = drawn(null, undefined, undefined, null, new Set(), {
    practice: new Proxy({}, { get: (_, name) => (name === "wishOf" ? () => "" : name === "mostOf" ? () => 5 : () => {}) }),
  }).page;
  const wish = start.querySelector(".practice-wish");
  assert.ok(de.practiceIdeas.includes(wish.placeholder));
  /* Drawn again while open, the same idea (author 2026-11-27). */
  let open = start;
  document.body.append(open);
  for (let again = 0; again < 5; again++) {
    const redrawn = drawn(null, undefined, undefined, null, new Set(), {
      practice: new Proxy({}, { get: (_, name) => (name === "wishOf" ? () => "" : name === "mostOf" ? () => 5 : () => {}) }),
    }).page;
    assert.strictEqual(redrawn.querySelector(".practice-wish").placeholder, wish.placeholder);
    open.replaceWith(redrawn);
    open = redrawn;
  }
  open.remove();
  assert.strictEqual(wish.value, "");
});

test("the wish is kept as it is typed, for the page drawn again after another area", () => {
  const { page, calls } = drawn(null);
  const wish = page.querySelector(".practice-wish");
  wish.value = "Küche und Markt";
  wish.dispatchEvent(new window.Event("input"));
  assert.deepStrictEqual(calls.at(-1), ["drafted", "es", { wish: "Küche und Markt" }]);
});

test("an explanation left open stays open when the page is drawn again by itself", async () => {
  const { helpMark, openHelpMarks, reopenHelpMarks } = await import("../../src/ui/help-mark.js");
  const root = document.createElement("div");
  root.append(helpMark("Erklärung", "Text"), helpMark("Andere", "Text"));
  root.querySelector(".learn-review-help-mark").click();
  const names = openHelpMarks(root);
  assert.deepStrictEqual(names, ["Erklärung"]);
  root.replaceChildren(helpMark("Erklärung", "Text"), helpMark("Andere", "Text"));
  reopenHelpMarks(root, names);
  assert.deepStrictEqual([...root.querySelectorAll(".learn-review-help-mark")].map((mark) => mark.getAttribute("aria-expanded")), ["true", "false"]);
});

test("feedback on the reader's version is one question asked with thinking, read a point to a line", async () => {
  const model = fakeModel(["Feedback:\n- **„la cajón“ → „el cajón“**: cajón ist männlich.\n2. Sonst ist der Satz richtig.\nDrei\nVier"]);
  const answer = await practiceFeedback(model, { source: "es", reader: "de", level: "B1", shown: "Öffne die Schublade.", solution: "Abre el cajón.", attempt: "Abre la cajón." });
  assert.deepStrictEqual(answer.lines, ["„la cajón“ → „el cajón“: cajón ist männlich.", "Sonst ist der Satz richtig.", "Drei"]);
  assert.strictEqual(answer.plain, null);
  assert.strictEqual(model.asked.length, 1, "never checked");
  assert.strictEqual(model.asked[0].think, FEEDBACK_THINKING);
  assert.match(model.asked[0].user, /The learner wrote \(Spanish\): Abre la cajón\./);
  assert.strictEqual(await practiceFeedback(fakeModel([""]), { source: "es", reader: "de", level: "B1", shown: "a", solution: "b", attempt: "c" }), null);
  assert.deepStrictEqual(parsePracticeFeedback(""), []);
  assert.deepStrictEqual(parsePracticeFeedback("\"allé\" -> *allée*: the participle agrees."), ["\"allé\" → allée: the participle agrees."], "emphasis taken off");
});

test("the feedback's question: the whole sentence written, only the meaning understood; never what is missing", () => {
  const written = practiceFeedbackPrompt({ source: "Spanish", reader: "German", level: "B1" });
  assert.match(written, /the whole sentence/);
  assert.match(written, /certain of/);
  assert.match(written, /Never say that something is missing/);
  assert.match(written, /depends on who speaks/);
  assert.match(written, /informally, as a friend would/);
  assert.match(written, /→/, "each mistake in the shape the marks are read from");
  assert.match(written, /slip of typing/);
  const understood = practiceFeedbackPrompt({ source: "Spanish", reader: "German", level: "B1", way: "recognize" });
  assert.match(understood, /Never correct the learner's German/);
  assert.match(understood, /never explain what their own German words mean/);
  assert.match(understood, /never named/, "a slip of typing in the reader's own language passed over");
  for (const prompt of [written, understood]) {
    assert.doesNotMatch(prompt, /English|French|Italian|Russian|Portuguese/, "no language named but the two");
    assert.doesNotMatch(prompt, /e\.g\.|for example/i, "no example");
  }
});

test("feedback comes only on its button, once a version was written and the answer shown", async () => {
  const memory = words(FIVE.slice(0, 1));
  const { control, asked } = roundFor(memory);
  control.start(() => queueAt(memory));
  await control.round.task.done;
  const task = control.round.task;
  control.feedback();
  assert.strictEqual(task.feedbackStatus, "", "not before the answer");
  control.typed("Abre la cajón.");
  control.reveal();
  await settle();
  assert.ok(!asked.some((one) => one[0] === "feedback"), "never by itself");
  control.feedback();
  assert.strictEqual(task.feedbackStatus, "working");
  control.feedback();
  await settle();
  assert.deepStrictEqual(asked.filter((one) => one[0] === "feedback"), [["feedback", "Abre la cajón."]], "asked once");
  assert.deepStrictEqual(task.feedback, ["„la cajón“ → „el cajón“: cajón ist männlich."]);
  assert.strictEqual(control.snapshot().story.tasks[0].feedback[0], task.feedback[0], "kept with the story");
});

test("the feedback's button stands beside the reader's version; the feedback under it, the button gone", () => {
  const asked = readyTask("produce", { shown: true, typed: "Ana abre la cajón." });
  const before = drawn({ round: {}, task: asked }).page;
  const pill = before.querySelector(".practice-caption-row .pill[data-icon=\"feedback\"]");
  assert.ok(pill);
  assert.strictEqual(pill.getAttribute("aria-label"), "Feedback zu meiner Antwort erhalten");
  const { page, calls } = drawn({ round: {}, task: asked });
  page.querySelector(".pill[data-icon=\"feedback\"]").click();
  assert.deepStrictEqual(calls.filter((one) => one[0] === "feedback"), [["feedback"]]);
  const working = drawn({ round: {}, task: { ...asked, feedbackStatus: "working" } }).page;
  assert.match(working.querySelector(".practice-feedback").textContent, /Feedback wird geschrieben/);
  const done = drawn({ round: {}, task: { ...asked, feedback: ["Eins.", "Zwei."], feedbackPlain: { kind: "room" } } }).page;
  assert.deepStrictEqual([...done.querySelectorAll(".practice-feedback-line")].map((one) => one.textContent), ["Eins.", "Zwei."]);
  assert.match(done.querySelector(".practice-feedback .practice-plain").textContent, /ohne Nachdenken/);
  assert.strictEqual(done.querySelector(".pill[data-icon=\"feedback\"]"), null);
  const unwritten = drawn({ round: {}, task: { ...asked, typed: "" } }).page;
  assert.strictEqual(unwritten.querySelector(".pill[data-icon=\"feedback\"]"), null, "nothing to give feedback on");
});

test("a typed arrow is drawn as one", () => {
  assert.deepStrictEqual(parsePracticeFeedback("\"man of god\" $\\rightarrow$ \"lord's man\": falsch."), ["\"man of god\" → \"lord's man\": falsch."], "a formula's arrow too");
  assert.deepStrictEqual(parsePracticeFeedback("\"tenía demora\" -> \"llegaba tarde\": so sagt man es."), ["\"tenía demora\" → \"llegaba tarde\": so sagt man es."]);
});

test("the words the feedback corrects are found in the reader's version; a quote not there, a word already marked, a right word are not", () => {
  const typed = "Ana manejaba el coche con gran prisa, porque tenía demora por el trabajo";
  const lines = ["„tenía demora por el trabajo“ → „llegaba tarde al trabajo“: so sagt man es nicht.", "„con gran prisa“ ist auch richtig.", "„llegó“ → „llegaba“: nicht in deiner Version."];
  assert.deepStrictEqual(feedbackMarks(typed, lines).map(([a, b]) => typed.slice(a, b)), ["tenía demora por el trabajo"]);
  assert.deepStrictEqual(feedbackMarks("Abre la cajón por favor", ["\"la cajón\" → \"el cajón\": männlich."], [[8, 13]]), [[5, 7]], "the practised word keeps its own mark");
  assert.deepStrictEqual(feedbackMarks("abc", []), []);
  const bare = "En su mensaje, Ana dijo que quizo fundar un club para leer";
  assert.deepStrictEqual(feedbackMarks(bare, ["que quizo fundar → quería fundar: Imperfekt.", "Sonst richtig: das ist gut → weiter so."]).map(([a, b]) => bare.slice(a, b)), ["que quizo fundar"], "unquoted, from the line's start to its arrow");
});

test("once feedback stands, the words it corrects are waved in the reader's version; nothing is waved before", () => {
  const asked = readyTask("produce", { shown: true, typed: "Ana abre la cajón." });
  const waved = (page) => [...page.querySelectorAll(".practice-yours .practice-wrong")].map((one) => one.textContent);
  assert.deepStrictEqual(waved(drawn({ round: {}, task: asked }).page), []);
  const done = drawn({ round: {}, task: { ...asked, feedback: ["„abre la“ → „abre el“: cajón ist männlich."] } }).page;
  assert.deepStrictEqual(waved(done), ["la"]);
  const near = drawn({ round: {}, task: { ...asked, typed: "Ana abre los cajones despacito." } }).page;
  assert.strictEqual(near.querySelectorAll(".practice-yours .practice-wrong, .practice-yours .practice-off").length, 0, "no wave by shape");
});

test("reviews a day at 0: the queue is quiet, a story picks no step of minutes and begins no word", () => {
  let memory = words(FIVE.slice(0, 3));
  memory = answered(memory, "el cajón", "recognize", GRADES.wrong, START);
  const rules = { direction: "both", newPerDay: 3, reviewsPerDay: 0 };
  const now = START + 3 * 86400000;
  const queue = queueOf(memory, "es", { now, rules });
  assert.deepStrictEqual([queue.learning.length, queue.due.length, queue.fresh.length, queue.newLeft], [0, 0, 0, 0]);
  assert.deepStrictEqual(storyCards(queue, { now, most: 5 }), []);
  const further = furtherWords(memory, "es", { queue, now, rules, most: 5 });
  assert.deepStrictEqual(further, [], "the word in a step and the new ones stay out");
  assert.deepStrictEqual(spottableWords(memory, "es", { queue, rules, now }), []);
});

test("a sentence to write: a practised word sharing a meaning with another names it after the sign, beside the hints", () => {
  const card = (text) => ({ meanings: [{ text, note: "" }], note: "" });
  let memory = withCard(emptyMemory(), { language: "es", word: "el cajón", now: START, card: card("die Schublade") });
  memory = withCard(memory, { language: "es", word: "abrir", now: START + 1, card: card("öffnen") });
  memory = withCard(memory, { language: "es", word: "la gaveta", now: START + 2, card: card("die Schublade") });
  const items = queueOf(memory, "es", { now: START + HOUR }).fresh.slice(0, 2);
  const draw = (way, extra = {}) => drawn({ task: readyTask(way, { items, ...extra }), stories: [] }, memory).page;
  /* In the sentence's order, each word's hint, then what it is not. */
  const page = draw("produce", { hints: [1, 1] });
  assert.deepStrictEqual([...page.querySelectorAll(".practice-hints .practice-hint")].map((chip) => chip.textContent),
    ["die Schublade → c…", "die Schubladela gaveta", "öffnet → a…"]);
  const other = page.querySelector(".practice-hint-other");
  assert.ok(other.querySelector("svg"));
  assert.strictEqual(other.getAttribute("aria-label"), de.reviewNotThis("la gaveta"));
  /* With no hint given, the line saying how stays above it. */
  const plain = draw("produce");
  assert.ok(plain.querySelector(".practice-hint-line") && plain.querySelector(".practice-hint-other"));
  /* Understood, nothing is named: the word stands in the sentence. */
  assert.strictEqual(draw("recognize").querySelector(".practice-hint-other"), null);
});
