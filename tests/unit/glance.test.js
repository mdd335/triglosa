import test from "node:test";
import assert from "node:assert";
import { unitsFromLinks } from "../../src/parse/glance.js";
import { parseGlance } from "./hover-lines.js";
import { glanceAt, glanceGroups, glancePairs, glanceUnitsAt, placeUnits, unitsOver } from "../../src/glance.js";

const shown = (sentence, units) => units.map((unit) => `${sentence.slice(unit.start, unit.end)} → ${unit.gloss}`);

test("an article goes with its noun, a conjunction stands alone, a repeated word finds its own place", () => {
  const sentence = "El perro y el gato";
  const translation = "Der Hund und die Katze";
  const units = parseGlance("El | Der\nperro | Hund\ny | und\nel | die\ngato | Katze", sentence, translation, ["es", "de"]);
  assert.deepStrictEqual(shown(sentence, units), ["El perro → Der Hund", "y → und", "el gato → die Katze"]);
  assert.strictEqual(units[2].start, sentence.lastIndexOf("el"));
});

test("words that became one word of the translation are one unit", () => {
  const sentence = "El motor económico del país";
  const translation = "Der Wirtschaftsmotor des Landes";
  const units = parseGlance("El | Der\nmotor | Motor\neconómico | Wirtschafts\ndel | des\npaís | Landes",
    sentence, translation, ["es", "de"]);
  assert.deepStrictEqual(shown(sentence, units), ["El motor económico → Der Wirtschaftsmotor", "del país → des Landes"]);
});

test("a split stretch is found in its parts, with or without the ellipsis asked for", () => {
  const sentence = "Il governo ha approvato il decreto";
  const translation = "Die Regierung hat das Dekret gebilligt";
  const dotted = parseGlance("Il governo | Die Regierung\nha approvato | hat ... gebilligt\nil decreto | das Dekret",
    sentence, translation, ["it", "de"]);
  const plain = parseGlance("Il governo | Die Regierung\nha approvato | hat gebilligt\nil decreto | das Dekret",
    sentence, translation, ["it", "de"]);
  assert.strictEqual(dotted[1].gloss, "hat … gebilligt");
  assert.strictEqual(plain[1].gloss, "hat … gebilligt");
  assert.strictEqual(plain[1].to.length, 2);
});

test("a piece of a compound stands for the whole word it is in", () => {
  /* The cloud model answers "rate | Zins" where the translation says
     Zinserhöhungen, and "bank | bank" for Zentralbank. */
  const sentence = "The central bank delayed rate hikes";
  const translation = "Die Zentralbank verschob Zinserhöhungen";
  const units = parseGlance("The | Die\ncentral | Zentral\nbank | bank\ndelayed | verschob\nrate | Zins\nhikes | erhöhungen",
    sentence, translation, ["en", "de"]);
  assert.deepStrictEqual(shown(sentence, units),
    ["The central bank → Die Zentralbank", "delayed → verschob", "rate hikes → Zinserhöhungen"]);
});

test("a function word the translation leaves out goes with the word after it", () => {
  const sentence = "Le locataire est tenu de payer";
  const translation = "Der Mieter muss zahlen";
  const units = parseGlance("Le | Der\nlocataire | Mieter\nest tenu | muss\nde | -\npayer | zahlen", sentence, translation, ["fr", "de"]);
  assert.deepStrictEqual(shown(sentence, units), ["Le locataire → Der Mieter", "est tenu → muss", "de payer → zahlen"]);
});


test("a word written onto the next one, the way Arabic writes its conjunction, still finds its place", () => {
  const sentence = "ولا يحق للغير";
  const translation = "und Dritte dürfen nicht";
  const units = parseGlance("و | und\nلا | nicht\nيحق | dürfen\nلغير | Dritte", sentence, translation, ["ar", "de"]);
  assert.ok(units);
  assert.deepStrictEqual(shown(sentence, units), ["ولا → nicht", "يحق → dürfen", "للغير → Dritte"]);
});


test("sentences are paired one with one where both texts cut alike", () => {
  const pairs = glancePairs("Uno. Dos.", "Eins. Zwei.");
  assert.deepStrictEqual(pairs, [
    { start: 0, end: 4, to: { start: 0, end: 5 } },
    { start: 5, end: 9, to: { start: 6, end: 11 } },
  ]);
  assert.deepStrictEqual(glancePairs("Uno. Dos.", "Eins und zwei."),
    [{ start: 0, end: 9, to: { start: 0, end: 14 } }]);
});

/* The texts read where a translation cut otherwise than the original: each
   group as its three panels show it. */
const grouped = (text, first, second) => glanceGroups(text, [first, second].filter(Boolean)).map((group) => [
  text.slice(group.start, group.end),
  first.slice(group.to.start, group.to.end),
  ...(second ? [second.slice(group.second.start, group.second.end)] : []),
]);

test("a translation that cut a sentence in two keeps the other translation's panel aligned", () => {
  /* The semicolon became a full stop in German, not in Spanish: before,
     the Spanish panel was left without a single mark. */
  const english = "It is the first Haiku model with adjustable effort. Thinking is adaptive and on by default, with effort as the main lever for trading off depth, latency, and cost; it can be turned off at low, medium, and high effort.";
  const german = "Es ist das erste Haiku-Modell mit einstellbarem Aufwand. Das Denken ist adaptiv und standardmäßig aktiviert; der Aufwand ist der wichtigste Hebel, um Tiefe, Latenz und Kosten gegeneinander abzuwägen. Es kann bei niedrigem, mittlerem und hohem Aufwand deaktiviert werden.";
  const spanish = "Es el primer modelo Haiku con esfuerzo ajustable. El razonamiento es adaptativo y está activado por defecto, y el esfuerzo es la principal palanca para equilibrar profundidad, latencia y coste; puede desactivarse con esfuerzo bajo, medio y alto.";
  const groups = grouped(english, german, spanish);
  assert.strictEqual(groups.length, 2, "the first sentence still on its own");
  assert.deepStrictEqual(groups[0], [
    "It is the first Haiku model with adjustable effort.",
    "Es ist das erste Haiku-Modell mit einstellbarem Aufwand.",
    "Es el primer modelo Haiku con esfuerzo ajustable.",
  ]);
  assert.ok(groups[1][1].endsWith("deaktiviert werden.") && groups[1][2].endsWith("medio y alto."));
});

test("sentences cut apart differently are grouped where they belong, the rest stays one with one", () => {
  /* "3.5" is cut after its point, "3,5" is not. */
  assert.deepStrictEqual(grouped("It costs 3.5 euros a day. Then it gets dearer. And nobody says why.",
    "Es kostet 3,5 Euro am Tag. Dann wird es teurer. Und niemand sagt, warum."), [
    ["It costs 3.5 euros a day.", "Es kostet 3,5 Euro am Tag."],
    ["Then it gets dearer.", "Dann wird es teurer."],
    ["And nobody says why.", "Und niemand sagt, warum."],
  ]);
  /* The same number of sentences, cut in other places: by place they would
     be paired wrongly from the first one on. */
  assert.deepStrictEqual(grouped(
    "The committee met on Monday and, after a long and heated debate about the budget, approved the plan. It starts in May. Nobody objected.",
    "Der Ausschuss tagte am Montag. Nach einer langen und hitzigen Debatte über den Haushalt billigte er den Plan. Er beginnt im Mai, und niemand widersprach."), [
    ["The committee met on Monday and, after a long and heated debate about the budget, approved the plan.",
      "Der Ausschuss tagte am Montag. Nach einer langen und hitzigen Debatte über den Haushalt billigte er den Plan."],
    ["It starts in May. Nobody objected.", "Er beginnt im Mai, und niemand widersprach."],
  ]);
});

test("a text that cannot be cut into groups is one", () => {
  const groups = glanceGroups("Uno. Dos. Tres. Cuatro. Cinco. Seis. Siete.", ["Eins, zwei.", "One, two."]);
  assert.deepStrictEqual(groups, [{ start: 0, end: 43, to: { start: 0, end: 11 }, second: { start: 0, end: 9 } }]);
});

test("what stands under a position, on either side", () => {
  const text = "Uno. Dos tres.";
  const translation = "Eins. Zwei drei.";
  const [first, second] = glancePairs(text, translation);
  const glance = {
    panel: 1,
    sentences: [
      { ...first, status: "waiting", units: null },
      { ...second, status: "done",
        units: placeUnits(second, parseGlance("Dos | Zwei\ntres | drei", "Dos tres.", "Zwei drei.", ["es", "de"])) },
    ],
  };
  assert.deepStrictEqual(glanceAt(glance, "source", 1), { pending: true });
  assert.strictEqual(glanceAt(glance, "source", text.indexOf("tres")).gloss, "drei");
  assert.strictEqual(glanceAt(glance, "target", translation.indexOf("Zwei")).gloss, "Zwei");
  assert.strictEqual(glanceAt(glance, "source", text.length + 3), null);
  assert.deepStrictEqual(glanceAt({ pending: true, sentences: undefined }, "source", 0), { pending: true });
  assert.strictEqual(glanceAt(null, "source", 0), null);
  assert.deepStrictEqual(unitsOver(glance, text.indexOf("Dos"), text.indexOf("tres") + 1).map((unit) => unit.gloss),
    ["Zwei", "drei"]);
});

test("every pack names its conjunctions", async () => {
  const { SUPPORTED, wordSet } = await import("../../src/languages/index.js");
  for (const code of SUPPORTED) assert.ok(wordSet(code, "conjunctions").size >= 8, code);
});

test("a conjunction in another language is kept apart the same way", () => {
  const sentence = "and the dog";
  const translation = "und der Hund";
  const units = parseGlance("and | und\nthe | der\ndog | Hund", sentence, translation, ["en", "de"]);
  assert.deepStrictEqual(shown(sentence, units), ["and → und", "the dog → der Hund"]);
});

test("an article finds its noun across the words a translation puts between them", () => {
  const sentence = "Compró el coche rojo de su vecino";
  const translation = "Er kaufte das rote Auto seines Nachbarn";
  const units = parseGlance("Compró | kaufte\nel | das\ncoche | Auto\nrojo | rote\nde | -\nsu | seines\nvecino | Nachbarn",
    sentence, translation, ["es", "de"]);
  assert.deepStrictEqual(shown(sentence, units),
    ["Compró → kaufte", "el coche → das … Auto", "rojo → rote", "de → ", "su vecino → seines Nachbarn"]);
  /* Not a word the article's rendering came after. */
  const behind = parseGlance("el | das\ncoche | Auto", "el coche", "Auto das", ["es", "de"]);
  assert.deepStrictEqual(shown("el coche", behind), ["el → das", "coche → Auto"]);
});



test("the units of a sentence without spaces are laid over its words, however the model cut them", () => {
  const sentence = "政府决定提高最低工资";
  const translation = "Die Regierung beschloss, den Mindestlohn anzuheben";
  const units = parseGlance("政府 | Die Regierung\n决定 | beschloss\n提高 | anzuheben\n最低工资 | den Mindestlohn",
    sentence, translation, ["zh", "de"]);
  assert.deepStrictEqual(shown(sentence, units),
    ["政府 → Die Regierung", "决定 → beschloss", "提高 → anzuheben", "最低工资 → den Mindestlohn"]);
});

/* The word aligner's links: pairs of word numbers, the words carrying
   meaning linked and the small words of the translation left to nobody. */

test("links become units, and a small word nobody took goes to the word after it", () => {
  const sentence = "El Gobierno ha aprobado el decreto";
  const translation = "Die Regierung hat das Dekret gebilligt.";
  /* Gobierno–Regierung, aprobado–gebilligt, decreto–Dekret; "Die", "hat"
     and "das" linked to nothing. */
  const units = unitsFromLinks(sentence, translation, [[1, 1], [3, 5], [5, 4]], ["es", "de"]);
  assert.deepStrictEqual(shown(sentence, units),
    ["El Gobierno → Die Regierung", "ha → ", "aprobado → gebilligt", "el decreto → das Dekret"]);
  assert.strictEqual(translation.slice(units[0].to[0].start, units[0].to[0].end), "Die Regierung");
});

test("an auxiliary left at the end of a clause goes to the word before it", () => {
  const sentence = "porque me pilló";
  const translation = "weil mich die Arbeit erwischt hat.";
  const units = unitsFromLinks(sentence, translation, [[0, 0], [1, 1], [2, 4]], ["es", "de"]);
  assert.strictEqual(units.find((unit) => sentence.slice(unit.start, unit.end).endsWith("pilló")).gloss, "erwischt hat");
});

test("any other small word at the end of a clause goes to nobody: it is a verb's particle as often as not", () => {
  /* Run seventy: "le polemiche" was "Kontroversen an". */
  const sentence = "La crisi alimenta le polemiche";
  const translation = "Die Krise heizt die Kontroversen an.";
  const units = unitsFromLinks(sentence, translation, [[1, 1], [2, 2], [4, 4]], ["it", "de"]);
  assert.deepStrictEqual(shown(sentence, units), ["La crisi → Die Krise", "alimenta → heizt", "le polemiche → die Kontroversen"]);
});

test("a Portuguese small word nobody linked takes the links of the word after it", () => {
  /* Run seventy-one: "em" was missing from the pack's function words, and
     stood bare between "teimava" and "cair". */
  const sentence = "A chuva teimava em cair";
  const translation = "The rain kept falling";
  const units = unitsFromLinks(sentence, translation, [[1, 1], [2, 2], [4, 3]], ["pt", "en"], null, { fill: true });
  assert.ok(shown(sentence, units).includes("em cair → falling"), shown(sentence, units).join(" ; "));
});

test("a small word of the translation that is linked takes only the one small word right in front of it", () => {
  /* Run seventy-five: "send it to an AI chatbot" gave "it to an" for
     "einem". A word carrying meaning still takes all of them. */
  const sentence = "Schick ihn einem Freund";
  const translation = "Send it to a friend";
  const units = unitsFromLinks(sentence, translation, [[0, 0], [2, 3], [3, 4]], ["de", "en"], null, { fill: true });
  assert.ok(shown(sentence, units).includes("einem Freund → to a friend"), shown(sentence, units).join(" ; "));
  const city = unitsFromLinks("Vive cerca", "Er wohnt in der Nähe von der Stadt", [[0, 1], [1, 4]], ["es", "de"], null, { fill: true });
  assert.ok(shown("Vive cerca", city).includes("cerca → in der Nähe"), shown("Vive cerca", city).join(" ; "));
});

test("two words with only an apostrophe between them are one unit", () => {
  const sentence = "J'ai faim";
  const translation = "Ich habe Hunger";
  const units = unitsFromLinks(sentence, translation, [[0, 0], [1, 1], [2, 2]], ["fr", "de"]);
  assert.deepStrictEqual(shown(sentence, units), ["J'ai → Ich habe", "faim → Hunger"]);
});

test("a word linked to words apart shows them with the gap between", () => {
  const sentence = "Il governo ha approvato il decreto";
  const translation = "Die Regierung hat das Dekret gebilligt";
  const units = unitsFromLinks(sentence, translation, [[1, 1], [3, 2], [3, 5], [5, 4]], ["it", "de"]);
  const verb = units.find((unit) => sentence.slice(unit.start, unit.end).includes("approvato"));
  assert.strictEqual(verb.gloss, "hat … gebilligt");
  assert.strictEqual(verb.to.length, 2);
});

test("the second translation gets its own ranges under the same grouping", () => {
  const sentence = "Кошка спала";
  const units = unitsFromLinks(sentence, "Die Katze schlief", [[0, 1], [1, 2]], ["ru", "de"],
    { text: "The cat slept", links: [[0, 1], [1, 2]], codes: ["ru", "en"] });
  assert.deepStrictEqual(units.map((unit) => [unit.gloss, unit.second.gloss]), [["Die Katze", "The cat"], ["schlief", "slept"]]);
  /* A second column that came to nothing is null throughout, as in a model's answer. */
  const bare = unitsFromLinks(sentence, "Die Katze schlief", [[0, 1], [1, 2]], ["ru", "de"],
    { text: "The cat slept", links: [], codes: ["ru", "en"] });
  assert.ok(bare.every((unit) => unit.second === null));
});

test("links to words that are not there are left out, and no words is no answer", () => {
  assert.strictEqual(unitsFromLinks("…", "nichts", [], ["es", "de"]), null);
  const units = unitsFromLinks("Hola mundo", "Hallo Welt", [[0, 0], [1, 1], [7, 0], [0, 9]], ["es", "de"]);
  assert.deepStrictEqual(shown("Hola mundo", units), ["Hola → Hallo", "mundo → Welt"]);
});


test("a word of a translation rendering two units of the original stands under both", () => {
  /* author 2026-11-12: "ab" lit "se retira", "se retira" lit only "zieht". */
  const text = "zieht die Front ab";
  const translation = "el frente se retira";
  const at = (whole, part) => ({ start: whole.indexOf(part), end: whole.indexOf(part) + part.length });
  const unit = (part, ...to) => ({ ...at(text, part), to: to.map((one) => at(translation, one)) });
  const glance = {
    panel: 1,
    sentences: [{ start: 0, end: text.length, to: { start: 0, end: translation.length }, status: "done",
      units: [unit("zieht", "se retira"), unit("die Front", "el frente"), unit("ab", "se retira")] }],
  };
  const retira = translation.indexOf("retira");
  assert.deepStrictEqual(glanceUnitsAt(glance, "target", retira).map((one) => text.slice(one.start, one.end)), ["zieht", "ab"]);
  assert.deepStrictEqual(glanceUnitsAt(glance, "target", translation.indexOf("frente")).map((one) => text.slice(one.start, one.end)), ["die Front"]);
  assert.deepStrictEqual(glanceUnitsAt(glance, "source", text.indexOf("ab")).map((one) => text.slice(one.start, one.end)), ["ab"]);
  assert.deepStrictEqual(glanceUnitsAt(glance, "target", translation.length + 4), []);
});
