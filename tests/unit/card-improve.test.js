import test from "node:test";
import assert from "node:assert";
import { parseCardNotes } from "../../src/parse/card.js";
import { cardNotesPrompt } from "../../src/prompts/card.js";
import { NOTES_THINKING, anotherMeaning, cardMeanings, cardNotes, makeCard, readAnotherMeaning } from "../../src/ask.js";
import { lineFromModel, meaningsText } from "../../src/card.js";

/* Meanings as a card keeps them, written here as "meaning (note)" lines;
   and back as that text. */
const lines = (field) => field.split(/;?\n/).filter(Boolean).map(lineFromModel);
const said = (card) => meaningsText(card.meanings);

const CARD = {
  term: "brazos",
  termLanguage: "es",
  meanings: lines("Arme"),
  meaningLanguage: "de",
  note: "",
  context: { sentence: "Me cogió en brazos.", translation: "Er nahm mich auf den Arm." },
};

/* A model standing in for every question a card is made of, each told by
   its prompt: the base form's (Q17), the headword's, the dictionary
   entry's (Q8), a translation, the notes and their check, one more
   example (Q14). `answers` overrides any of them. */
const QUESTIONS = {
  base: /dictionary lists it under/,
  headword: /as the headword of a/,
  dictionary: /bilingual dictionary/,
  translation: /precise translation engine/,
  notes: /experienced teacher who knows both languages/,
  check: /check the notes/,
  facts: /^You check a short explanation/,
  example: /Write one example sentence/,
};
const kindOf = (question) => Object.keys(QUESTIONS).find((kind) => QUESTIONS[kind].test(question.system)) || "other";
function model(answers = {}, record = []) {
  const examples = ["Me duele el brazo. | Mir tut der Arm weh.", "el brazo derecho | der rechte Arm", "Levanta el brazo. | Heb den Arm."];
  let example = 0;
  const plain = {
    base: () => "brazo",
    headword: (q) => ({ brazo: "el brazo", Arm: "der Arm", Zweig: "der Zweig" }[q.user] || q.user),
    dictionary: () => "Arm | Körperteil\nZweig | eines Flusses",
    translation: () => "Er nahm mich in die Arme.",
    notes: () => "NOTES:\nGeläufig.",
    check: (q) => q.user.split("\n").filter((line) => /^\d+\. /.test(line)).map((_, at) => `${at + 1}. TRUE NEW`).join("\n"),
    facts: () => "1. TRUE",
    example: () => `EXAMPLE: ${examples[example++ % examples.length].replace(" | ", "\nTRANSLATION: ")}`,
    other: () => "",
  };
  return {
    async chat(question) {
      const kind = kindOf(question);
      record.push({ kind, ...question });
      /* A meaning the card brought, asked for its base form, is in it
         already unless a test says otherwise (`meaningBase`). */
      const meaning = kind === "base" && /^Words \(German\): (.*)/.exec(question.user);
      if (meaning) return (answers.meaningBase || (() => meaning[1]))(question);
      return (answers[kind] || plain[kind])(question);
    },
  };
}

test("a card is made of the form's own questions: base form, headword and dictionary, and examples", async () => {
  const asked = [];
  const card = await makeCard(model({}, asked), CARD, { level: "A2" });
  assert.strictEqual(card.term, "el brazo");
  /* The dictionary's first line, as a headword: the sense in the sentence,
     whose note beside the sentence says only "here" and goes (run 115). */
  assert.strictEqual(said(card), "der Arm;\nder Zweig (eines Flusses)");
  assert.deepStrictEqual(card.context, { sentence: "Me cogió en brazos.", translation: "Er nahm mich auf den Arm." });
  assert.strictEqual(card.note, "", "no notes: they are asked on their own button (author 2026-11-29)");
  assert.deepStrictEqual(card.examples, [
    { text: "Me duele el brazo.", translation: "Mir tut der Arm weh." },
  ], "the examples' plus once: the text's sentence is the other");
  const kinds = asked.map((one) => one.kind);
  assert.strictEqual(kinds[0], "base");
  assert.strictEqual(asked[0].user, "Words (Spanish): brazos\nMeaning (German): Arme", "the base form with the meaning it brought");
  assert.ok(!kinds.includes("translation"), "a sentence with its translation needs none");
  assert.ok(!kinds.includes("other"), "no question of its own");
  const dictionary = asked.find((one) => one.kind === "dictionary");
  assert.match(dictionary.user, /Input: brazo/);
  assert.match(dictionary.user, /The input stands in this sentence: Me cogió en brazos\./, "the sense in the sentence first");
  assert.ok(!kinds.includes("notes"), "the notes are not asked");
  const [first, second] = asked.filter((one) => one.kind === "example");
  assert.doesNotMatch(first.user, /Me cogió en brazos/, "the text's sentence is not told (author 2026-11-29)");
  assert.match(first.user, /^Meaning: der Arm$/m, "nor counted for the meaning");
  assert.strictEqual(second, undefined);
});

test("a card from what was copied keeps no tag of the dictionary's answer in its meanings", async () => {
  /* "scold" for a German reader (author 2026-11-29): the entry came with
     every line wrapped in a tag, opened in its first field and closed in
     its last, and the card showed "translation>schimpfen" and
     "translation>ausschelten (veraltet, förmlich</translation)". */
  const card = await makeCard(model({
    base: () => "scold",
    headword: (q) => q.user,
    dictionary: () => "<translation>schimpfen | </translation>\n<translation>ausschelten | veraltet, förmlich</translation>\n<translation>rügen | förmlich, tadelnd</translation>",
  }), { term: "scold", termLanguage: "en", meanings: [], meaningLanguage: "de", note: "", context: null }, { level: "C1" });
  assert.strictEqual(said(card), "schimpfen;\nausschelten (veraltet, förmlich)");
  /* The shape written back is no meaning: the card takes the plain
     translation instead (the cloud model's answer for "sgridare", run 136). */
  const plain = await makeCard(model({
    base: () => "sgridare",
    headword: (q) => q.user,
    dictionary: () => "<translation> | <note>",
    translation: () => "ausschimpfen",
  }), { term: "sgridare", termLanguage: "it", meanings: [], meaningLanguage: "de", note: "", context: null }, { level: "B1" });
  assert.strictEqual(said(plain), "ausschimpfen");
});

test("an adjective written in two forms is no noun spelled alike (author 2026-12-06)", async () => {
  /* "medio / media" for a German reader: alone, "medio" was "el medio",
     the entry "das Mittel; die Hälfte". */
  for (const term of ["medio / media", "medio/a"]) {
    const asked = [];
    const card = await makeCard(model({
      base: () => "medio",
      headword: (q) => ({ medio: "el medio", halb: "halb" }[q.user] || q.user),
      dictionary: (q) => (/not a noun here/.test(q.user) ? "halb |\nmittlere | räumlich" : "das Mittel |\ndie Hälfte |"),
    }, asked), { term, termLanguage: "es", meanings: [], meaningLanguage: "de", note: "", free: true }, { level: "B1" });
    assert.strictEqual(card.term, "medio", term);
    assert.strictEqual(said(card), "halb;\nmittlere (räumlich)", term);
    assert.match(asked.find((one) => one.kind === "dictionary").user,
      new RegExp(`Input: medio\\nThe input is not a noun here: it was written in its masculine and feminine form, ${term.replace("/", "\\/")}\\.`));
  }
  /* A person's two forms stay a noun's, and the dictionary is told nothing. */
  const told = [];
  const person = await makeCard(model({
    base: () => "profesor",
    headword: (q) => ({ profesor: "el profesor / la profesora" }[q.user] || q.user),
    dictionary: () => "der Lehrer |\ndie Lehrerin |",
  }, told), { term: "profesor / profesora", termLanguage: "es", meanings: [], meaningLanguage: "de", note: "", free: true }, { level: "B1" });
  assert.strictEqual(person.term, "el profesor / la profesora");
  assert.doesNotMatch(told.find((one) => one.kind === "dictionary").user, /not a noun/);
  /* One form alone is told nothing. */
  const asked = [];
  await makeCard(model({ base: () => "medio", headword: (q) => q.user, dictionary: () => "das Mittel |" }, asked),
    { term: "medio", termLanguage: "es", meanings: [], meaningLanguage: "de", note: "", free: true }, { level: "B1" });
  assert.doesNotMatch(asked.find((one) => one.kind === "dictionary").user, /not a noun/);
});

test("a card's word the base form question calls no noun is asked no headword, and its meanings stay as they are (run 169)", async () => {
  const asked = [];
  const card = await makeCard(model({
    base: () => "rubio | other",
    headword: (q) => ({ rubio: "el rubio / la rubia", blond: "der/die Blonde" }[q.user] || q.user),
    dictionary: () => "blond |\nhellhaarig |",
  }, asked), { term: "rubia", termLanguage: "es", meanings: [], meaningLanguage: "de", note: "", free: true }, { level: "B1" });
  assert.strictEqual(card.term, "rubio");
  assert.ok(!asked.some((one) => one.kind === "headword"), "no headword question");
  assert.match(said(card), /^blond/);
  /* A noun, or nothing said, is asked as before. */
  for (const answer of ["profesor | noun", "profesor"]) {
    const person = await makeCard(model({
      base: () => answer,
      headword: (q) => ({ profesor: "el profesor / la profesora" }[q.user] || q.user),
      dictionary: () => "der Lehrer |\ndie Lehrerin |",
    }), { term: "profesora", termLanguage: "es", meanings: [], meaningLanguage: "de", note: "", free: true }, { level: "B1" });
    assert.strictEqual(person.term, "el profesor / la profesora", answer);
  }
});

test("a reflexive written before the verb stays on the card's word and in every question", async () => {
  /* "sich ausruhen" came back "ausruhen" on the cloud model (run 145). */
  const asked = [];
  const card = await makeCard(model({
    base: () => "ausruhen",
    headword: (q) => q.user,
    dictionary: () => "descansar |\nreposar | formal",
  }, asked), { term: "sich ausruhen", termLanguage: "de", meanings: [], meaningLanguage: "es", note: "", free: true }, { level: "A2" });
  assert.strictEqual(card.term, "sich ausruhen");
  assert.match(asked.find((one) => one.kind === "dictionary")?.user || "", /Input: sich ausruhen$/m);
});

test("a verb copied with its particle stays the verb: the card's word and every question keep it", async () => {
  /* "to bail" for a Spanish reader (run 136): the base form came back
     "bail", the entry was asked of the bare word, and the card showed the
     noun "la fianza". */
  const asked = [];
  const card = await makeCard(model({
    base: () => "bail",
    headword: (q) => q.user,
    dictionary: (q) => (/Input: to bail$/m.test(q.user) ? "pagar la fianza |\nachicar | agua de un barco" : "la fianza |\nla caución | jurídico"),
  }, asked), { term: "to bail", termLanguage: "en", meanings: [], meaningLanguage: "es", note: "", free: true }, { level: "A2" });
  assert.strictEqual(card.term, "to bail");
  assert.strictEqual(said(card), "pagar la fianza;\nachicar (agua de un barco)");
  const examples = asked.filter((one) => one.kind === "example");
  assert.ok(examples.length && examples.every((one) => /^Word \(English\): to bail$/m.test(one.user)), "the examples are asked of the verb");
  /* Four words with the particle, three without: still looked up. */
  const longer = [];
  await makeCard(model({ base: () => "get rid of", headword: (q) => q.user }, longer),
    { term: "to get rid of", termLanguage: "en", meanings: [], meaningLanguage: "es", note: "", free: true }, { level: "B1" });
  assert.match(longer.find((one) => one.kind === "dictionary")?.user || "", /Input: to get rid of$/m);
});

test("a verb row's meanings keep their particle, and the row's second is no form of the entry's first", async () => {
  /* Every English verb opens with "to": compared by their first letters,
     the row's "to miss" was taken for a form of the entry's "to waste". */
  const card = await makeCard(model({
    base: (q) => (/^Words \(Spanish\)/.test(q.user) ? "desperdiciar" : /: (?:to )?(.*)/.exec(q.user)[1]),
    headword: (q) => q.user,
    dictionary: () => "to waste |\nto squander | formal",
  }), {
    term: "desperdiciaron", termLanguage: "es", meanings: lines("to waste;\nto miss"), meaningLanguage: "en", note: "",
    context: { sentence: "Desperdiciaron una ocasión única.", translation: "They wasted a unique opportunity." },
  }, { level: "C1" });
  assert.strictEqual(said(card), "to waste;\nto miss");
  /* The entry's line without its particle and the row's with it are one. */
  const once = await makeCard(model({
    base: (q) => (/^Words \(Spanish\)/.test(q.user) ? "desperdiciar" : /: (?:to )?(.*)/.exec(q.user)[1]),
    headword: (q) => q.user,
    dictionary: () => "waste |\nsquander | formal",
  }), {
    term: "desperdiciaron", termLanguage: "es", meanings: lines("to waste"), meaningLanguage: "en", note: "",
    context: { sentence: "Desperdiciaron una ocasión única.", translation: "They wasted a unique opportunity." },
  }, { level: "C1" });
  assert.strictEqual(said(once), "to waste;\nto squander (formal)", "the row's particle says the card is the verb: every meaning takes it");
});

test("a word that is a verb by its particle has meanings that are no nouns: none is given an article", async () => {
  /* "to stick" for a Portuguese reader: the headword question, asked of
     the meaning "colar" (to glue), wrote "o colar" (the necklace). */
  const nouns = { colar: "o colar", fixar: "fixar" };
  const asked = [];
  const card = await makeCard(model({
    base: () => "stick",
    headword: (q) => nouns[q.user] || q.user,
    dictionary: () => "colar |\nfixar | prender",
  }, asked), { term: "to stick", termLanguage: "en", meanings: [], meaningLanguage: "pt", note: "", free: true }, { level: "B1" });
  assert.strictEqual(card.term, "to stick");
  assert.strictEqual(said(card), "colar;\nfixar (prender)");
  assert.ok(!asked.some((one) => one.kind === "headword"), "the meanings are not asked as headwords");
  const arrow = [];
  const lines = await cardMeanings(model({ headword: (q) => nouns[q.user] || q.user, dictionary: () => "colar |\nfixar | prender" }, arrow),
    { word: "to stick", source: "en", target: "pt" });
  assert.deepStrictEqual(lines.map((one) => one.text), ["colar", "fixar"], "the word's arrow alike");
  assert.ok(!arrow.some((one) => one.kind === "headword"));
});

test("the word's arrow looks up a verb with its particle as one without", async () => {
  const asked = [];
  await cardMeanings(model({}, asked), { word: "to get rid of", source: "en", target: "es" });
  assert.match(asked.find((one) => one.kind === "dictionary")?.user || "", /Input: to get rid of$/m);
});

test("a card without a sentence from a text gets two examples, the second told the first", async () => {
  const asked = [];
  const card = await makeCard(model({}, asked), { ...CARD, context: null }, { level: "A2" });
  assert.deepStrictEqual(card.examples, [
    { text: "Me duele el brazo.", translation: "Mir tut der Arm weh." },
    { text: "el brazo derecho", translation: "der rechte Arm" },
  ]);
  const [first, second] = asked.filter((one) => one.kind === "example");
  assert.match(first.user, /^Meaning: der Arm$/m);
  assert.match(second.user, /- Me duele el brazo\./);
  assert.match(second.user, /^Meaning: der Zweig$/m, "the second sentence shows the second meaning");
});

test("examples switched off: no example is asked, the card's own still translated", async () => {
  /* author 2026-12-06. */
  const asked = [];
  const card = await makeCard(model({}, asked), { ...CARD, context: null, examples: [{ text: "Me duele el brazo.", translation: "" }] },
    { level: "A2", examples: false });
  assert.ok(!asked.some((one) => one.kind === "example"), "no example written");
  assert.strictEqual(card.examples.length, 1, "the card's own kept");
  assert.ok(card.examples[0].translation, "and translated");
  const withSentence = [];
  await makeCard(model({}, withSentence), CARD, { level: "A2", examples: false });
  assert.ok(!withSentence.some((one) => one.kind === "example"), "nor beside a text's sentence");
});

test("a further meaning the card brought stands second, before the entry's own", async () => {
  /* author 2026-11-22: "observación" came as "Anmerkung, Beobachtung" and
     the card kept "Anmerkung" alone. */
  const card = await makeCard(model({
    base: () => "observación",
    headword: (q) => ({ "observación": "la observación", Anmerkung: "die Anmerkung", Beobachtung: "die Beobachtung", Bemerkung: "die Bemerkung" }[q.user] || q.user),
    dictionary: () => "Anmerkung |\nBemerkung |\nBeobachtung | Wahrnehmung",
  }), { ...CARD, term: "observación", meanings: lines("Anmerkung;\nBeobachtung"), context: { sentence: "Escribió una observación al margen.", translation: "x" } }, { level: "B1" });
  assert.strictEqual(said(card), "die Anmerkung;\ndie Beobachtung");
  /* A form of the first line is no further meaning. */
  const arms = await makeCard(model(), { ...CARD, meanings: lines("Arme") }, { level: "B1" });
  assert.strictEqual(said(arms), "der Arm;\nder Zweig (eines Flusses)");
});

test("a further meaning the card brought goes into its base form, as the word does", async () => {
  /* author 2026-11-28: "conjuntas" came as "gemeinsame, zusammengefasste";
     the dictionary's "gemeinsam" stood first, the row's second line as the
     text had it. */
  const asked = [];
  const card = await makeCard(model({
    base: () => "conjunto",
    meaningBase: (q) => ({ gemeinsame: "gemeinsam", zusammengefasste: "zusammengefasst" }[/: (.*)/.exec(q.user)[1]]),
    headword: (q) => q.user,
    dictionary: () => "gemeinsam |\nvereint |",
  }, asked), { ...CARD, term: "conjuntas", meanings: lines("gemeinsame;\nzusammengefasste"), context: { sentence: "Gráficas comparativas conjuntas", translation: "x" } }, { level: "B1" });
  assert.strictEqual(said(card), "gemeinsam;\nzusammengefasst");
  assert.ok(asked.some((one) => one.user === "Words (German): zusammengefasste\nMeaning (Spanish): conjunto"), "asked with the card's word as its meaning");
});

test("the card is handed on once its word and meaning stand, before its examples", async () => {
  const asked = [];
  let firstAt = -1;
  const card = await makeCard(model({}, asked), CARD, { level: "B1", onFirst: (first) => {
    firstAt = asked.length;
    assert.strictEqual(first.term, "el brazo");
    assert.strictEqual(said(first), "der Arm;\nder Zweig (eines Flusses)");
    assert.strictEqual(first.context.sentence, "Me cogió en brazos.");
  } });
  assert.ok(firstAt > 0 && !asked.slice(0, firstAt).some((one) => one.kind === "example"));
  assert.strictEqual(card.note, "");
});

test("a sentence without its translation is translated with the card's word in it", async () => {
  const asked = [];
  const card = await makeCard(model({}, asked), { ...CARD, context: { sentence: "Me cogió en brazos.", translation: "" } }, { level: "B1" });
  const translating = asked.find((one) => one.kind === "translation");
  assert.match(translating.system, /for the word "el brazo", which the card gives in German as "der Arm" or "der Zweig"\./);
  assert.deepStrictEqual(card.context, { sentence: "Me cogió en brazos.", translation: "Er nahm mich in die Arme." });
});

test("a word plainly no noun takes no articles, and its meanings none", async () => {
  const asked = [];
  const card = await makeCard(model({
    base: () => "moreno",
    dictionary: () => "braun |\ndunkelhäutig |",
  }, asked), { ...CARD, term: "morenos", meanings: lines("braun"), context: null }, { level: "B1" });
  assert.strictEqual(card.term, "moreno");
  assert.strictEqual(said(card), "braun;\ndunkelhäutig");
  assert.ok(!asked.some((one) => one.kind === "headword" && /braun/.test(one.user)), "the meanings are not asked as headwords");
});

test("a noun whose meanings take no article stays without one", async () => {
  /* "der Braune" beside "moreno" was the reason: a side is a noun only where the other is too. */
  const card = await makeCard(model({ dictionary: () => "braun |" , headword: (q) => (q.user === "brazo" ? "el brazo" : q.user) }),
    { ...CARD, meanings: lines("braun"), context: null }, { level: "B1" });
  assert.strictEqual(card.term, "brazo");
  assert.strictEqual(said(card), "braun");
});

test("with only a meaning, the word comes as the meaning's arrow writes it, the meaning kept first", async () => {
  const asked = [];
  const card = await makeCard(model({
    dictionary: (q) => (/Input: Hund/.test(q.user) ? "perro |\ncan | literary" : "Hund |\nKöter | abwertend"),
    headword: (q) => ({ perro: "el perro", Hund: "der Hund", Köter: "der Köter" }[q.user] || q.user),
  }, asked), { term: "", termLanguage: "es", meanings: lines("Hund"), meaningLanguage: "de", note: "", context: null }, { level: "B1" });
  assert.strictEqual(card.term, "el perro");
  assert.strictEqual(said(card), "der Hund;\nder Köter (abwertend)", "the meaning written as the further ones are (run 152)");
  assert.ok(asked.some((one) => one.kind === "base" && one.user === "Words (German): Hund"), "the meaning's base form is asked, nothing else of it");
});

test("a meaning selected in another form goes into its base form before its word is found", async () => {
  /* author 2026-12-01. */
  const asked = [];
  const card = await makeCard(model({
    meaningBase: (q) => ({ Hunde: "Hund" }[/: (.*)/.exec(q.user)[1]] || ""),
    dictionary: (q) => (/Input: Hund\b/.test(q.user) ? "perro |" : "Hund |"),
    headword: (q) => ({ perro: "el perro", Hund: "der Hund" }[q.user] || q.user),
  }, asked), { term: "", termLanguage: "es", meanings: lines("Hunde"), meaningLanguage: "de", note: "", context: null }, { level: "B1" });
  assert.strictEqual(card.term, "el perro");
  assert.strictEqual(said(card), "der Hund");
  assert.ok(asked.some((one) => one.kind === "dictionary" && /Input: Hund\b/.test(one.user)), "the word is found for the base form");
  assert.ok(asked.some((one) => one.kind === "dictionary" && /Input: perro\b/.test(one.user)), "its own entry looked up without the article");
});

test("a selected meaning's word, a person in both forms, is looked up without them", async () => {
  /* "el niño / la niña" looked up so came back "the boy / the girl" (run 152). */
  const asked = [];
  const card = await makeCard(model({
    base: (q) => /: (\S+)/.exec(q.user)[1],
    dictionary: (q) => (/Input: child\b/.test(q.user) ? "niño |" : "child |\nkid | informal"),
    headword: (q) => ({ "niño": "el niño / la niña" }[q.user] || q.user),
  }, asked), { term: "", termLanguage: "es", meanings: lines("child"), meaningLanguage: "en", note: "", context: null }, { level: "B1" });
  assert.strictEqual(card.term, "el niño / la niña");
  assert.ok(asked.some((one) => one.kind === "dictionary" && /Input: niño$/.test(one.user)), "looked up without its article and the second form");
  assert.strictEqual(said(card), "child;\nkid (informal)");
});

test("a card with neither side, or nothing usable back, is no card", async () => {
  assert.strictEqual(await makeCard(model(), { ...CARD, term: "", meanings: lines("") }, { level: "B1" }), null);
  assert.strictEqual(await makeCard(model({ dictionary: () => "", translation: () => "" }), { ...CARD, context: null }, { level: "B1" }), null);
});

const NOTED = { termLanguage: "es", meaningLanguage: "de", word: "el brazo", meaning: "der Arm; der Zweig (eines Flusses)" };

test("a card's notes are asked of word and meaning alone, with thinking, and never checked", async () => {
  const asked = [];
  const found = await cardNotes(model({ notes: () => "NOTES:\nIn Südamerika heißt es Segel.\nOft in encender una vela." }, asked), NOTED);
  assert.deepStrictEqual(found, { text: "In Südamerika heißt es Segel. Oft in encender una vela.", plain: null });
  assert.deepStrictEqual(asked.map((one) => one.kind), ["notes"], "no check");
  assert.strictEqual(asked[0].user, "Word (Spanish): el brazo\nMeaning (German): der Arm; der Zweig (eines Flusses)");
  assert.strictEqual(asked[0].think, NOTES_THINKING);
  assert.ok(asked[0].maxTokens > 10000, "room to think beside the notes");
});

test("notes written without thinking after all say why", async () => {
  const llm = { async chat(question) { question.onPlain({ kind: "time" }); return "NOTES:\nOft mit de."; } };
  assert.deepStrictEqual(await cardNotes(llm, NOTED), { text: "Oft mit de.", plain: { kind: "time" } });
});

test("notes that failed or came back empty are asked once more; NONE and a timeout are not", async () => {
  for (const [first, times, note] of [[() => { throw new Error("down"); }, 2, "Common."], [() => "  ", 2, "Common."], [() => "NOTES:\nNONE", 1, ""]]) {
    let asked = 0;
    const found = await cardNotes(model({ notes: () => (++asked === 1 ? first() : "NOTES:\nCommon.") }), NOTED);
    assert.strictEqual(asked, times);
    assert.strictEqual(found.text, note);
  }
  let asked = 0;
  const timeout = Object.assign(new Error("The operation timed out."), { name: "TimeoutError" });
  await assert.rejects(cardNotes(model({ notes: () => { asked++; throw timeout; } }), NOTED), /timed out/);
  assert.strictEqual(asked, 1, "after a timeout the reader has waited long enough");
});

test("a card's own examples stay, given a translation either way, and the plus joins them up to two", async () => {
  const asked = [];
  const llm = model({ translation: (q) => (q.user === "Lo echo de menos." ? "Ich vermisse ihn." : "Me falta.") }, asked);
  const card = await makeCard(llm, { ...CARD, context: null, examples: [{ text: "Lo echo de menos.", translation: "" }] }, { level: "B1" });
  assert.deepStrictEqual(card.examples, [
    { text: "Lo echo de menos.", translation: "Ich vermisse ihn." },
    { text: "Me duele el brazo.", translation: "Mir tut der Arm weh." },
  ]);
  assert.strictEqual(asked.filter((one) => one.kind === "example").length, 1);
  const back = await makeCard(model({ translation: () => "Me falta." }), { ...CARD, context: null, examples: [{ text: "", translation: "Er fehlt mir." }] }, { level: "B1" });
  assert.deepStrictEqual(back.examples[0], { text: "Me falta.", translation: "Er fehlt mir." }, "the sentence from its translation");
});

test("the word's arrow and the card ask the dictionary alike, the arrow without the sentence", async () => {
  const asked = [];
  const lines = await cardMeanings(model({}, asked), { word: "el brazo", source: "es", target: "de" });
  assert.deepStrictEqual(lines, [{ text: "der Arm", note: "" }, { text: "der Zweig", note: "eines Flusses" }], "the first meaning without its note (run 123)");
  assert.doesNotMatch(asked.find((one) => one.kind === "dictionary").user, /sentence/);
});

test("the notes are read under their heading or without one, an example after them taken off", () => {
  assert.deepStrictEqual(parseCardNotes("NOTES:\nIn Mexiko sagt man eher carro.\n- Umgangssprachlich.\nEXAMPLES:\nVoy en coche. (Ich fahre mit dem Auto.)"),
    { notes: ["In Mexiko sagt man eher carro.", "Umgangssprachlich."] });
  assert.deepStrictEqual(parseCardNotes("NOTES: NONE"), { notes: [] });
  assert.deepStrictEqual(parseCardNotes("Oft mit de."), { notes: ["Oft mit de."] }, "without a heading");
  assert.deepStrictEqual(parseCardNotes("NOTES:\n<En anglais américain, on dit « sidewalk ».>"),
    { notes: ["En anglais américain, on dit « sidewalk »."] }, "the shape's angle brackets taken off");
});

test("the card's notes ask what the reader's own language gets wrong, not the level, and forbid only what is wrong", () => {
  const prompt = cardNotesPrompt({ term: "Spanish", reader: "German", articles: true });
  assert.match(prompt, /what German speakers typically get wrong with it/);
  assert.match(prompt, /For most words there is nothing worth telling: then write NONE/);
  assert.match(prompt, /Warn against a Spanish form only where it is wrong/);
  assert.match(prompt, /Its gender only where the word's own form would lead a learner to the wrong one/);
  assert.doesNotMatch(prompt, /\b(A1|A2|B1|B2|C1|C2|level)\b/);
  assert.match(cardNotesPrompt({ term: "Russian", reader: "English", articles: false }), /Never its article/);
});

test("one more meaning is a line the card lacks, never the word itself, and none is an answer", () => {
  assert.strictEqual(readAnotherMeaning("MEANING: das Handgelenk", ["die Puppe"], "la muñeca"), "das Handgelenk");
  assert.strictEqual(readAnotherMeaning("**MEANING:** übrig bleiben.", ["bleiben"], "quedar"), "übrig bleiben");
  /* The local model leaves the label off. */
  assert.strictEqual(readAnotherMeaning("work stoppage", ["strike"], "la grève"), "work stoppage");
  assert.strictEqual(readAnotherMeaning("NONE", ["die Gurke"], "the cucumber"), "");
  assert.strictEqual(readAnotherMeaning("MEANING: NONE", ["die Gurke"], "the cucumber"), "");
  assert.strictEqual(readAnotherMeaning("MEANING: die Puppe", ["die Puppe"], "la muñeca"), "");
  assert.strictEqual(readAnotherMeaning("MEANING: banco (asiento)", ["banco (entidad)", "orilla"], "bank"), "");
  /* The word itself under an article of the reader's language. */
  assert.strictEqual(readAnotherMeaning("MEANING: der Caracol", ["die Schnecke"], "el caracol"), "");
  assert.strictEqual(readAnotherMeaning("The word has no other meaning: it is a snail.", ["die Schnecke"], "el caracol"), "");
  /* The field's brackets, or a tag round it, are not part of the meaning,
     as in the entry the card's meanings come from. */
  assert.strictEqual(readAnotherMeaning("MEANING: <ausschelten>", ["schimpfen"], "scold"), "ausschelten");
  assert.strictEqual(readAnotherMeaning("MEANING: <meaning>ausschelten</meaning>", ["schimpfen"], "scold"), "ausschelten");
  assert.strictEqual(readAnotherMeaning("MEANING: „ausschelten“", ["schimpfen"], "scold"), "ausschelten");
});

/* One question with thinking, never checked (run 143); a failed one is none. */
test("one more meaning is one question with thinking, and a failed one is none", async () => {
  const asked = [];
  const llm = { chat: async (question) => { asked.push(question); return "MEANING: das Handgelenk"; } };
  const card = { term: "la muñeca", source: "es", reader: "de", meanings: ["die Puppe"] };
  assert.strictEqual(await anotherMeaning(llm, card), "das Handgelenk");
  assert.strictEqual(asked.filter((one) => kindOf(one) !== "headword").length, 1);
  assert.strictEqual(asked[0].think, "low");
  assert.ok(asked[0].maxTokens > 60);
  const failing = { chat: async () => { throw new Error("timeout"); } };
  assert.strictEqual(await anotherMeaning(failing, card), "");
});

/* The plus writes its meaning as the card writes its meanings: a noun
   with its article, a verb's meanings as they are, and one the card
   holds once it has its article is none. */
test("one more meaning is written with its article, as the card's own are", async () => {
  const asked = [];
  const answers = { dictionary: () => "MEANING: Mitte (Ort)", headword: (q) => ({ Mitte: "die Mitte" }[q.user] || q.user) };
  const card = { term: "la mitad", source: "es", reader: "de", meanings: ["die Hälfte"] };
  assert.strictEqual(await anotherMeaning(model(answers, asked), card), "die Mitte (Ort)");
  assert.strictEqual(asked.find((one) => one.kind === "headword")?.user, "Mitte");
  assert.strictEqual(await anotherMeaning(model(answers), { ...card, meanings: ["die Hälfte", "die Mitte"] }), "");
  const verb = [];
  const glued = await anotherMeaning(model({ dictionary: () => "MEANING: colar" }, verb), { term: "to stick", source: "en", reader: "pt", meanings: ["fixar"] });
  assert.strictEqual(glued, "colar");
  assert.ok(!verb.some((one) => one.kind === "headword"), "a verb's meaning is not asked as a headword");
});

test("an example on a card is translated with the card's word in it where it reads naturally", async () => {
  /* author 2026-11-19. */
  const { translateCardSentence } = await import("../../src/ask.js");
  const asked = [];
  const llm = { async chat(question) { asked.push(question); return "Ich habe mir den Arm gebrochen."; } };
  await translateCardSentence(llm, { text: "Me rompí el brazo.", termLanguage: "es", meaningLanguage: "de", word: "el brazo", meanings: "der Arm (Körper);\ndie Armlehne" });
  assert.match(asked[0].system, /Translate the user text into German/);
  assert.match(asked[0].system, /for the word "el brazo", which the card gives in German as "der Arm" or "die Armlehne"/);
  await translateCardSentence(llm, { text: "Ich habe mir den Arm gebrochen.", termLanguage: "es", meaningLanguage: "de", word: "el brazo", meanings: "der Arm", toWord: true });
  assert.match(asked[1].system, /into Spanish/);
  assert.match(asked[1].system, /for the Spanish word "el brazo"\. Where it reads naturally, use that word/);
});

test("the dictionary mode's entry for a word in its base form is taken, not asked again", async () => {
  const asked = [];
  const card = await makeCard(model({ base: () => "brazo" }, asked),
    { ...CARD, term: "brazo", meanings: lines("Arm (Körperteil);\nZweig (eines Flusses);\nLehne (eines Sessels)"), fromEntry: true, context: null },
    { level: "B1" });
  assert.ok(!asked.some((one) => one.kind === "dictionary"), "the entry is not asked again");
  assert.strictEqual(said(card), "der Arm;\nder Zweig (eines Flusses)", "two lines written as headwords, the second's note kept (run 123)");
});

test("beside its sentence the entry's first line keeps no note, as the question leaves it", async () => {
  const card = await makeCard(model({ base: () => "brazo" }),
    { ...CARD, term: "brazo", meanings: lines("Arm (hier);\nZweig (eines Flusses)"), fromEntry: true }, { level: "B1" });
  assert.strictEqual(said(card), "der Arm;\nder Zweig (eines Flusses)");
});

test("an entry brought for a form of the word is asked anew under its base form", async () => {
  const asked = [];
  await makeCard(model({}, asked), { ...CARD, meanings: lines("Arme;\nZweige"), fromEntry: true }, { level: "B1" });
  assert.ok(asked.some((one) => one.kind === "dictionary" && /Input: brazo/.test(one.user)));
});

test("the reader's own word, looked up, stays first on a card made of a line of its entry", async () => {
  const asked = [];
  const card = await makeCard(model({ base: () => "brazo", dictionary: () => "Zweig | eines Flusses\nArm | Körperteil" }, asked),
    { ...CARD, term: "brazo", meanings: lines("Arm"), askedFor: true, context: null }, { level: "B1" });
  assert.ok(asked.some((one) => one.kind === "dictionary"), "the line's word is asked about: it may have more meanings");
  assert.strictEqual(said(card), "der Arm;\nder Zweig (eines Flusses)");
});

test("the reader's own word, looked up in another form, goes on the card in its base form, still first", async () => {
  /* author 2026-12-01: "Notizen" looked up, the line "apuntes" made a card
     of, stood as "die Notizen" beside "die Notiz". */
  const asked = [];
  const card = await makeCard(model({
    base: () => "apunte",
    meaningBase: (q) => ({ Notizen: "Notiz" }[/: (.*)/.exec(q.user.split("\n")[0])[1]] || ""),
    headword: (q) => ({ apunte: "el apunte", Notiz: "die Notiz", Aufzeichnung: "die Aufzeichnung" }[q.user] || q.user),
    dictionary: () => "Aufzeichnung |\nNotiz |",
  }, asked), { ...CARD, term: "apuntes", meanings: lines("Notizen"), askedFor: true, context: null }, { level: "B1" });
  assert.strictEqual(card.term, "el apunte");
  assert.strictEqual(said(card), "die Notiz;\ndie Aufzeichnung");
  assert.ok(asked.some((one) => one.user === "Words (German): Notizen\nMeaning (Spanish): apunte"));
});

test("a verb's meanings are infinitives already: not asked for their base form", async () => {
  const asked = [];
  await makeCard(model({ base: () => "andar", dictionary: () => "gehen |" }, asked),
    { ...CARD, term: "andar", meanings: lines("gehen;\nlaufen"), verb: true, context: null }, { level: "B1" });
  assert.ok(!asked.some((one) => one.kind === "base" && /^Words \(German\)/.test(one.user)));
});

test("a card's third example shows its third meaning, the reading's third its first again", async () => {
  /* author 2026-12-01: the examples' plus takes the meanings in turn. */
  const { exampleMeaning } = await import("../../src/ask.js");
  assert.strictEqual(exampleMeaning("Notiz;\nAufzeichnung;\nVermerk", 2), "Vermerk");
  assert.strictEqual(exampleMeaning("halten, unterstützen", 2), "halten");
});

test("the word's arrow writes the reader's own meaning as it writes the others, its article added", async () => {
  const asked = [];
  const lines = await cardMeanings(model({ headword: (q) => ({ Mitte: "die Mitte", Hälfte: "die Hälfte", Häuser: "das Haus" }[q.user] || q.user), dictionary: () => "Hälfte |" }, asked),
    { word: "la mitad", source: "es", target: "de", own: ["Mitte", "Häuser"] });
  /* A plural stays as it was typed: the headword is the singular, another word. */
  assert.deepStrictEqual(lines.map((one) => one.text), ["die Hälfte", "die Mitte", "Häuser"]);
});
