import { test } from "node:test";
import assert from "node:assert";
import { parseExample, parseMore, rightWayRound } from "../../src/parse/more.js";
import { exampleMeaning, explainMore } from "../../src/ask.js";
import { exampleSentenceInput, exampleSentencePrompt, explainMorePrompt } from "../../src/prompts/marked.js";
import { cardNotesPrompt } from "../../src/prompts/card.js";

test("a longer explanation comes back as its paragraph alone", () => {
  assert.deepStrictEqual(parseMore("**Anfechten** heißt,\n\netwas *förmlich* zu bestreiten."),
    { text: "Anfechten heißt, etwas förmlich zu bestreiten." });
  assert.deepStrictEqual(parseMore("## Erklärung\n- Ein Satz."), { text: "Erklärung Ein Satz." });
  assert.deepStrictEqual(parseMore("„Ein Absatz.“"), { text: "Ein Absatz." });
  assert.strictEqual(parseMore("  \n "), null);
});

test("an example a model writes after the paragraph although none was asked for is taken off", () => {
  assert.deepStrictEqual(parseMore("Ein Absatz über das Wort.\nEXAMPLE: Rechtssprache | Impugnó la sentencia. | Er focht das Urteil an."),
    { text: "Ein Absatz über das Wort." });
  /* Gemma 4 26B wrote the marker inside the paragraph, with the separator for a colon. */
  assert.deepStrictEqual(parseMore("It functions as a quick apology. EXAMPLE | Slang | sry, ich habe dein Handy vergessen. | sorry."),
    { text: "It functions as a quick apology." });
  assert.strictEqual(parseMore("EXAMPLE: | Voy a impugnar. | Ich werde Einspruch einlegen."), null);
});

test("the prompt names the level only for a language being learned", () => {
  assert.match(explainMorePrompt({ source: "Spanish", reader: "German", level: "A2" }), /level A2/);
  assert.doesNotMatch(explainMorePrompt({ source: "German", reader: "German", level: "B1" }), /level/);
  assert.match(explainMorePrompt({ source: "Spanish", reader: "German", level: "C1", inText: false }), /There is no text/);
});

test("one more example comes as its sentence and its translation, labelled or bare", () => {
  assert.deepStrictEqual(parseExample("EXAMPLE: Me cuesta madrugar.\nTRANSLATION: Mir fällt das Frühaufstehen schwer."),
    { sentence: "Me cuesta madrugar.", translation: "Mir fällt das Frühaufstehen schwer." });
  /* The local model leaves both labels off (run 139). */
  assert.deepStrictEqual(parseExample("Llevo chaqueta porque hace frío.\nI wear a jacket because it is cold."),
    { sentence: "Llevo chaqueta porque hace frío.", translation: "I wear a jacket because it is cold." });
  assert.deepStrictEqual(parseExample("**EXAMPLE:** „Nach Feierabend lese ich.“"), { sentence: "Nach Feierabend lese ich.", translation: "" });
  assert.strictEqual(parseExample("EXAMPLE: \nTRANSLATION: "), null);
  assert.deepStrictEqual(parseExample("EXAMPLE: Wir fahren. TRANSLATION: We drive."), { sentence: "Wir fahren.", translation: "We drive." });
  assert.strictEqual(parseExample(""), null);
  /* The translation written out as the sentence over again says nothing. */
  assert.strictEqual(parseExample("EXAMPLE: Terminal-Bench v2 misst Agenten.\nTRANSLATION: Terminal-Bench v2 misst Agenten.").translation, "");
});

test("one question writes every example: one meaning, unlike the ones there, naming no language", () => {
  const one = exampleSentencePrompt({ source: "Spanish", reader: "German", level: "B1" });
  assert.match(one, /EXAMPLE: <the sentence in Spanish>\nTRANSLATION: <its translation into German>/);
  assert.match(one, /level B1/);
  assert.match(one, /in the meaning given and never in another sense/);
  assert.match(one, /The same frame with other words filled in is the same sentence/);
  assert.match(one, /a question or a request where they are statements/);
  assert.match(one, /The translation is natural German, as a native speaker would say it\. Where it reads naturally, it renders the word with the meaning given\./);
  /* A word in the reader's own language is not translated back into it. */
  const own = exampleSentencePrompt({ source: "German", reader: "German", level: "B1" });
  assert.doesNotMatch(own, /TRANSLATION|level/);
  for (const reader of ["German", "Spanish"]) {
    const more = explainMorePrompt({ source: "Spanish", reader, level: "B1" });
    assert.match(more, /no example sentence/);
    assert.doesNotMatch(more, /EXAMPLE:/);
  }
  assert.doesNotMatch(cardNotesPrompt({ term: "Spanish", reader: "German" }), /EXAMPLES:/, "nor the card's notes");
});

test("the examples already there and the one meaning go with the question", () => {
  const input = exampleSentenceInput({ source: "Spanish", term: "impugnar", meaning: "anfechten", examples: [{ sentence: "Impugnó la sentencia." }] });
  assert.strictEqual(input, "Word (Spanish): impugnar\nMeaning: anfechten\nExamples already there:\n- Impugnó la sentencia.");
  assert.match(exampleSentenceInput({ source: "Spanish", term: "impugnar" }), /No example yet/);
});

test("each example shows the next of the word's meanings", () => {
  assert.strictEqual(exampleMeaning("halten; unterstützen", 0), "halten");
  assert.strictEqual(exampleMeaning("halten; unterstützen", 1), "unterstützen");
  assert.strictEqual(exampleMeaning("halten; unterstützen", 2), "halten");
  /* The reading window's two meanings, and a note in brackets with a comma. */
  assert.strictEqual(exampleMeaning("Bank, Sitzbank", 1), "Sitzbank");
  assert.strictEqual(exampleMeaning("Flur (im Haus, oben); Gang", 0), "Flur (im Haus, oben)");
  assert.strictEqual(exampleMeaning("", 1), "");
});

test("an example written in the reader's language is turned round or dropped", () => {
  const turn = (raw, source, reader) => rightWayRound(parseExample(raw), source, reader);
  /* Both models write the reader's own language under a term that is a name. */
  assert.strictEqual(turn("EXAMPLE: Terminal-Bench v2 ist viel zu schwer für uns.", "en", "de"), null);
  /* The local model writes the two the other way round. */
  const swapped = turn("EXAMPLE: Dein Fehlen bereitet mir eine große Sehnsucht.\nTRANSLATION: A tua falta causa-me uma grande saudade.", "pt", "de");
  assert.strictEqual(swapped.sentence, "A tua falta causa-me uma grande saudade.");
  assert.strictEqual(swapped.translation, "Dein Fehlen bereitet mir eine große Sehnsucht.");
  assert.strictEqual(turn("EXAMPLE: El abogado impugnó la decisión.\nTRANSLATION: Der Anwalt focht die Entscheidung an.", "es", "de").sentence,
    "El abogado impugnó la decisión.");
  /* The reader's sentence with the term dropped in (author 2026-11-22). */
  for (const [sentence, translation] of [
    ["Es war reine locura, so viel Geld auszugeben.", "Es war reiner Wahnsinn, so viel Geld auszugeben."],
    ["Es ist doch locura esperar que cambie.", "Es ist doch Wahnsinn zu erwarten, dass er sich ändert."],
    ["Es wäre eine locura dejar pasar esta oportunidad.", "Es wäre Wahnsinn, diese Gelegenheit verstreichen zu lassen."],
    ["Es wäre eine locura no intentarlo.", "Es wäre verrückt, es nicht zu versuchen."],
  ]) assert.strictEqual(turn(`EXAMPLE: ${sentence}\nTRANSLATION: ${translation}`, "es", "de"), null, sentence);
  for (const [sentence, translation, reader] of [
    ["Fue una locura enamorarse de él tan rápido.", "Es war Wahnsinn, sich so schnell in ihn zu verlieben.", "de"],
    ["La casa es grande.", "A casa é grande.", "pt"],
    ["El gato duerme en la cama de los niños.", "Il gatto dorme nel letto dei bambini.", "it"],
  ]) assert.ok(turn(`EXAMPLE: ${sentence}\nTRANSLATION: ${translation}`, "es", reader), sentence);
});

/* In the reader's own language the paragraph is about the thing and comes
   without an example; a learner's question stays as it was, numbered
   through (run 80). */
test("the longer explanation has no example, in any language", () => {
  const own = explainMorePrompt({ source: "German", reader: "German", level: "B1" });
  assert.doesNotMatch(own, /EXAMPLE/);
  assert.match(own, /no example sentence/);
  assert.match(own, /never the people, places or events of the text/);
  assert.doesNotMatch(own, /in which situations and registers it is used/);
  const learner = explainMorePrompt({ source: "Spanish", reader: "German", level: "B1" });
  assert.match(learner, /in which situations and registers it is used/);
  const numbers = (text) => text.split("\n").map((line) => line.match(/^(\d+)\. /)?.[1]).filter(Boolean).map(Number);
  for (const text of [own, learner]) {
    assert.deepStrictEqual(numbers(text), numbers(text).map((_, i) => i + 1));
  }
  assert.strictEqual(numbers(learner).length, 9);
  assert.match(learner, /no example sentence/);
});

/* Asked with thinking, the rules are followed to the letter: a learner's
   comparison names its word and is written in the language learnt, and
   the paragraph does not hang on the note (run 150). */
test("a learner's longer explanation names the word it compares with and stands on its own", () => {
  const learner = explainMorePrompt({ source: "Spanish", reader: "German", level: "B1" });
  assert.match(learner, /only where a learner would easily confuse it with another word, how the two differ, that word named/);
  assert.match(learner, /apart from the term itself and the word it is compared with/);
  assert.match(learner, /every word you refer to named/);
  const own = explainMorePrompt({ source: "German", reader: "German", level: "B1" });
  assert.doesNotMatch(own, /compared with/);
  for (const text of [learner, own]) {
    assert.match(text, /in a paragraph that stands on its own/);
    assert.doesNotMatch(text, /as its continuation/);
  }
});

/* The longer explanation is one question, asked with thinking and never
   checked (run 142); an example the model wrote anyway is taken off. */
test("a longer explanation is one question with thinking, its paragraph shown as written", async () => {
  const asked = [];
  const model = {
    async chat(question) {
      asked.push(question);
      return "Es klingt förmlich. Es heißt auch braten.\nEXAMPLE: | Un steak bien pressé. | Ein Steak.";
    },
  };
  const more = await explainMore(model, { term: "impugnó", text: "Impugnó el acuerdo.", source: "es", reader: "de", level: "B1", meaning: "", note: "" });
  assert.deepStrictEqual(more, { text: "Es klingt förmlich. Es heißt auch braten.", plain: null });
  assert.strictEqual(asked.length, 1);
  assert.strictEqual(asked[0].think, "low");
  assert.ok(asked[0].maxTokens > 400);
});

test("a longer explanation written without thinking after all says why", async () => {
  const model = { async chat({ onPlain }) { onPlain({ kind: "unsupported" }); return "Er tagt nicht öffentlich."; } };
  const own = await explainMore(model, { term: "Vermittlungsausschuss", text: "Der Bundesrat rief ihn an.", source: "de", reader: "de", meaning: "", note: "" });
  assert.deepStrictEqual(own, { text: "Er tagt nicht öffentlich.", plain: { kind: "unsupported" } });
});
