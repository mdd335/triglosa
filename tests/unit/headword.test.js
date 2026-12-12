import test from "node:test";
import assert from "node:assert";
import { parseHeadword } from "../../src/parse/headword.js";
import { cardHeadword, makeCard, translateText, translationTokens } from "../../src/ask.js";
import { meaningsText } from "../../src/card.js";

test("a noun comes back with its article", () => {
  assert.strictEqual(parseHeadword("la caja", "caja", "es"), "la caja");
  assert.strictEqual(parseHeadword("die Kasse", "Kasse", "de"), "die Kasse");
  assert.strictEqual(parseHeadword("l'eau", "eau", "fr"), "l'eau");
  assert.strictEqual(parseHeadword("l’acqua", "acqua", "it"), "l’acqua");
});

test("a capital may change, and nothing else", () => {
  assert.strictEqual(parseHeadword("die Kasse", "kasse", "de"), "die Kasse");
  assert.strictEqual(parseHeadword("bezahlen", "Bezahlen", "de"), "bezahlen");
});

test("an article asked with the word is written small", () => {
  /* A dictionary line opening with a capital: "Die Häuser" for "las casas". */
  assert.strictEqual(parseHeadword("Die Häuser", "Die Häuser", "de"), "die Häuser");
  assert.strictEqual(parseHeadword("Las casas", "Las casas", "es"), "las casas");
  assert.strictEqual(parseHeadword("L'arbre", "L'arbre", "fr"), "l'arbre");
  assert.strictEqual(parseHeadword("die Häuser", "die Häuser", "de"), "die Häuser");
});

test("anything but an article of the word's own language is refused", () => {
  /* A different word, an explanation, an article of another language. */
  assert.strictEqual(parseHeadword("el cajón", "caja", "es"), "caja");
  assert.strictEqual(parseHeadword("la caja (noun, feminine)", "caja", "es"), "caja");
  assert.strictEqual(parseHeadword("the caja", "caja", "es"), "caja");
  assert.strictEqual(parseHeadword("", "caja", "es"), "caja");
  /* An article glued on without a space, where the language does not elide. */
  assert.strictEqual(parseHeadword("lacaja", "caja", "es"), "caja");
});

test("a capital at the start is the model's habit, not the word's", () => {
  assert.strictEqual(parseHeadword("La caja", "caja", "es"), "la caja");
  assert.strictEqual(parseHeadword("Pagar", "pagar", "pt"), "pagar");
  assert.strictEqual(parseHeadword("O problema", "problema", "pt"), "o problema");
  /* German decides a noun's capital, and its article is still small. */
  assert.strictEqual(parseHeadword("Die Kasse", "kasse", "de"), "die Kasse");
});

test("a person or an animal comes back in both forms, the woman second", () => {
  assert.strictEqual(parseHeadword("el profesor / la profesora", "profesor", "es"), "el profesor / la profesora");
  assert.strictEqual(parseHeadword("La profesora/El profesor", "profesora", "es"), "el profesor / la profesora");
  assert.strictEqual(parseHeadword("der Arzt / die Ärztin", "Arzt", "de"), "der Arzt / die Ärztin");
  assert.strictEqual(parseHeadword("l'acteur / l'actrice", "acteur", "fr"), "l'acteur / l'actrice");
  assert.strictEqual(parseHeadword("lo studente / la studentessa", "studente", "it"), "lo studente / la studentessa");
});

test("one word for both stands once under both articles", () => {
  assert.strictEqual(parseHeadword("el/la policía", "policía", "es"), "el/la policía");
  assert.strictEqual(parseHeadword("la policía/el policía", "policía", "es"), "el/la policía");
  assert.strictEqual(parseHeadword("O jornalista/A jornalista", "jornalista", "pt"), "o/a jornalista");
  assert.strictEqual(parseHeadword("der/die Angestellte", "Angestellte", "de"), "der/die Angestellte");
  /* The same article twice, or one cut short beside another, is one article. */
  assert.strictEqual(parseHeadword("la policía/la policía", "policía", "es"), "la policía");
  assert.strictEqual(parseHeadword("l'/la insegnante", "insegnante", "it"), "l'insegnante");
});

test("a second form that is no form of the word is dropped, and the word keeps its article", () => {
  /* Another word, a plural, two words under one article, an indefinite article. */
  assert.strictEqual(parseHeadword("der Vater / die Mutter", "Vater", "de"), "der Vater");
  assert.strictEqual(parseHeadword("A pessoa / As pessoas", "pessoa", "pt"), "a pessoa");
  assert.strictEqual(parseHeadword("die Giraffe / die Giraffin", "Giraffe", "de"), "die Giraffe");
  assert.strictEqual(parseHeadword("la souris/une souris", "souris", "fr"), "la souris");
  /* Neither form is the word asked about. */
  assert.strictEqual(parseHeadword("el maestro / la maestra", "profesor", "es"), "profesor");
});

test("an elided article stands only before a letter its language elides it in front of", () => {
  assert.strictEqual(parseHeadword("l'/la malade", "malade", "fr"), "malade");
  assert.strictEqual(parseHeadword("l' malade / la malade", "malade", "fr"), "malade");
  assert.strictEqual(parseHeadword("l'malade", "malade", "fr"), "malade");
  assert.strictEqual(parseHeadword("l'/la insegnante", "insegnante", "it"), "l'insegnante");
  assert.strictEqual(parseHeadword("l'homme", "homme", "fr"), "l'homme");
  assert.strictEqual(parseHeadword("l'école", "école", "fr"), "l'école");
  assert.strictEqual(parseHeadword("l’acqua", "acqua", "it"), "l’acqua");
  assert.strictEqual(parseHeadword("l'acteur / l'actrice", "acteur", "fr"), "l'acteur / l'actrice");
  assert.strictEqual(parseHeadword("le/la malade", "malade", "fr"), "le/la malade");
});

/* A card as it is made asks the headword question as the base form's line
   does (makeCard): only where a language names articles or a person's two
   forms, never of what is too long to be a headword. */
const asking = (answers, asked = []) => ({
  async chat(question) {
    if (/as the headword of a/.test(question.system)) { asked.push(question.user); return answers[question.user] || question.user; }
    if (/dictionary lists it under/.test(question.system)) return answers.base || question.user.replace(/^Words \([^)]*\): /, "");
    if (/bilingual dictionary/.test(question.system)) return answers.dictionary || "";
    return "";
  },
});

test("a card is asked about only on the sides whose language names articles or a person's two forms", async () => {
  const asked = [];
  const card = await makeCard(asking({ caja: "la caja", Kasse: "die Kasse", dictionary: "Kasse |" }, asked),
    { term: "caja", termLanguage: "es", meanings: [], meaningLanguage: "de", note: "" }, { level: "B1" });
  assert.deepStrictEqual([card.term, meaningsText(card.meanings)], ["la caja", "die Kasse"]);
  asked.length = 0;
  await makeCard(asking({ dictionary: "касса |" }, asked), { term: "checkout", termLanguage: "en", meanings: [], meaningLanguage: "ru", note: "" }, { level: "B1" });
  assert.deepStrictEqual(asked, ["касса"], "English names neither, Russian a person's two forms");
});

test("without articles only a person's two forms are taken, beginning alike", () => {
  assert.strictEqual(parseHeadword("учитель / учительница", "учитель", "ru"), "учитель / учительница");
  assert.strictEqual(parseHeadword("учитель / учительница", "учительница", "ru"), "учитель / учительница");
  assert.strictEqual(parseHeadword("معلم / معلمة", "معلم", "ar"), "معلم / معلمة");
  assert.strictEqual(parseHeadword("أخ / أخت", "أخ", "ar"), "أخ / أخت", "a word of two letters begins the other whole");
  assert.strictEqual(parseHeadword("مُعَلِّم / مُعَلِّمَة", "معلم", "ar"), "معلم / معلمة", "without vowel signs the word had none of");
  assert.strictEqual(parseHeadword("брат / сестра", "сестра", "ru"), "сестра", "a word of its own is no form of the other");
  assert.strictEqual(parseHeadword("المعلم / المعلمة", "معلم", "ar"), "معلم", "neither is the word asked about");
  assert.strictEqual(parseHeadword("учитель / учительница / учителя", "учитель", "ru"), "учитель");
  assert.strictEqual(parseHeadword("Сестра", "сестра", "ru"), "сестра");
  assert.strictEqual(parseHeadword("стол", "стол", "ru"), "стол");
});

test("a Russian card names a person in both forms", async () => {
  const card = await makeCard(asking({ base: "учитель", учитель: "учитель / учительница", Lehrer: "der Lehrer / die Lehrerin", dictionary: "Lehrer |" }),
    { term: "учительница", termLanguage: "ru", meanings: [], meaningLanguage: "de", note: "" }, { level: "B1" });
  assert.strictEqual(card.term, "учитель / учительница");
});

test("what is too long to be a headword is left alone", async () => {
  const llm = { chat: async () => { throw new Error("not asked"); } };
  assert.strictEqual(await cardHeadword(llm, { word: "estar en las nubes todo el día", source: "es" }), "estar en las nubes todo el día");
});

test("two meanings that come back as the same pair stand once", async () => {
  const card = await makeCard(asking({ base: "teacher", dictionary: "Lehrer |\nLehrerin |", Lehrer: "der Lehrer / die Lehrerin", Lehrerin: "der Lehrer / die Lehrerin" }),
    { term: "teacher", termLanguage: "en", meanings: [], meaningLanguage: "de", note: "" }, { level: "B1" });
  assert.strictEqual(meaningsText(card.meanings), "der Lehrer / die Lehrerin");
});

test("a side is a noun only where the other side is one too; meanings that tell nothing leave the headword whole", async () => {
  const answers = { moreno: "el moreno / la morena", braun: "braun", "dunkelhäutig": "dunkelhäutig", caja: "la caja", Kasse: "die Kasse" };
  const make = (term, dictionary, meaningLanguage = "de") => makeCard(asking({ ...answers, base: term, dictionary }),
    { term, termLanguage: "es", meanings: [], meaningLanguage, note: "" }, { level: "B1" });
  const brown = await make("moreno", "braun |\ndunkelhäutig |");
  assert.deepStrictEqual([brown.term, meaningsText(brown.meanings)], ["moreno", "braun;\ndunkelhäutig"]);
  const both = await make("caja", "Kasse |");
  assert.deepStrictEqual([both.term, meaningsText(both.meanings)], ["la caja", "die Kasse"]);
  /* A side whose language names no articles tells nothing: the headword
     stands, a person's two forms too (run 115: "el abogado / la abogada"
     beside "lawyer"). */
  assert.strictEqual((await make("moreno", "brown |", "en")).term, "el moreno / la morena");
});

test("a translation's room grows with the text, within what servers accept", async () => {
  assert.strictEqual(translationTokens("short"), 2000);
  assert.strictEqual(translationTokens("x".repeat(2000)), 5000);
  assert.strictEqual(translationTokens("x".repeat(100000)), 8192);
  let asked;
  const llm = { chat: async (request) => { asked = request; return "ok"; } };
  await translateText(llm, { text: "y".repeat(2000), target: "de" });
  assert.strictEqual(asked.maxTokens, 5000);
});
