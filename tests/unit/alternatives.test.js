import test from "node:test";
import assert from "node:assert";
import { parseAlternatives, MAX_ALTERNATIVES } from "../../src/parse/alternatives.js";

test("translation and note are split at the first pipe", () => {
  const list = parseAlternatives("móvil | v.a. Spanien\ncelular | v.a. Lateinamerika", "Handy", "de");
  assert.deepStrictEqual(list, [
    { text: "móvil", note: "v.a. Spanien" },
    { text: "celular", note: "v.a. Lateinamerika" },
  ]);
});

test("a line without a note still counts", () => {
  assert.deepStrictEqual(parseAlternatives("Hola", "Hallo", "de"), [{ text: "Hola", note: "" }]);
});

test("the word itself is no translation of itself", () => {
  assert.deepStrictEqual(parseAlternatives("Handy | -\nmóvil | v.a. Spanien", "handy", "de"),
    [{ text: "móvil", note: "v.a. Spanien" }]);
});

test("the word itself is the first translation where the other language uses it too", () => {
  assert.deepStrictEqual(parseAlternatives("easy | umgangssprachlich\neinfach | = leicht", "easy", "de", "en", "de"),
    [{ text: "easy", note: "umgangssprachlich" }, { text: "einfach", note: "= leicht" }]);
  assert.deepStrictEqual(parseAlternatives("Wiedergabeliste | üblich\nPlaylist | Musik", "playlist", "de", "de", "es"),
    [{ text: "Wiedergabeliste", note: "üblich" }], "further down it is still the word again");
  assert.deepStrictEqual(parseAlternatives("easy | -\nfácil | -", "easy", "de", "de", "de"), [{ text: "fácil", note: "" }],
    "not where the list is in the word's own language");
});

test("the word itself stands where nobody could name its language", () => {
  const list = parseAlternatives("Lloret | Ortsname in Katalonien", "lloret", "de", "de", "");
  assert.deepStrictEqual(list, [{ text: "Lloret", note: "Ortsname in Katalonien" }]);
  assert.deepStrictEqual(parseAlternatives("ciudad | Stadt\nlloret | Ortsname", "lloret", "de", "es", "").map((e) => e.text), ["ciudad"]);
});

test("the same word twice is one entry", () => {
  const list = parseAlternatives("móvil | v.a. Spanien\nMóvil | noch mal", "Handy", "de");
  assert.strictEqual(list.length, 1);
});

test("a model saying it does not know is not a translation", () => {
  /* Printed as one it would be worse than a shorter list. */
  assert.deepStrictEqual(parseAlternatives("UNBEKANNT\nkeine", "soslayable", "de"), []);
});

test("never more than three", () => {
  const raw = ["a | x", "b | x", "c | x", "d | x"].join("\n");
  assert.strictEqual(parseAlternatives(raw, "z", "de").length, MAX_ALTERNATIVES);
});

test("an English note is put into the reader's language where the pack knows how", () => {
  assert.strictEqual(parseAlternatives("lift | mainly in Britain", "Aufzug", "de")[0].note,
    "v.a. Großbritannien");
  /* An English reader gets the notes in English and needs nothing. */
  assert.strictEqual(parseAlternatives("lift | mainly in Britain", "elevator", "en")[0].note,
    "mainly in Britain");
});

test("markup the model wraps around a field is not part of it", () => {
  const out = parseAlternatives("<target>ungeduldig</target> | <note>häufigste Entsprechung</note>", "بفارغ الصبر", "de");
  assert.deepStrictEqual(out, [{ text: "ungeduldig", note: "häufigste Entsprechung" }]);
});

test("a tag opened in the first field and closed in the last is taken off both", () => {
  /* A card made from what was copied, "scold" for a German reader (author
     2026-11-29): its meanings came as "translation>schimpfen" and
     "translation>ausschelten", the note "veraltet, förmlich</translation". */
  const raw = "<translation>schimpfen | </translation>\n<translation>ausschelten | veraltet, förmlich</translation>\n<translation>rügen | förmlich, tadelnd</translation>";
  assert.deepStrictEqual(parseAlternatives(raw, "scold", "de", "de", "en"), [
    { text: "schimpfen", note: "" },
    { text: "ausschelten", note: "veraltet, förmlich" },
    { text: "rügen", note: "förmlich, tadelnd" },
  ]);
  /* Opened only, or around lines of their own. */
  assert.deepStrictEqual(parseAlternatives("<translation>schimpfen |\n<translation>ausschelten | veraltet", "scold", "de", "de", "en"), [
    { text: "schimpfen", note: "" },
    { text: "ausschelten", note: "veraltet" },
  ]);
  assert.deepStrictEqual(parseAlternatives("<translation>\nschimpfen | <note></note>\n</translation>", "scold", "de", "de", "en"), [
    { text: "schimpfen", note: "" },
  ]);
  /* The cloud model's own answer for "sgridare" and a German reader
     (run 136), which made a card's meanings "translation>schimpfen;
     translation>ausschimpfen (/translation)". */
  const kept = "<translation>schimpfen | </translation>\n<translation>ausschimpfen | </translation>\n<translation>anbrüllen | umgangssprachlich</translation>";
  assert.deepStrictEqual(parseAlternatives(kept, "sgridare", "de", "de", "it"), [
    { text: "schimpfen", note: "" },
    { text: "ausschimpfen", note: "" },
    { text: "anbrüllen", note: "umgangssprachlich" },
  ]);
});

test("the shape written back is no translation and no note", () => {
  /* The cloud model's whole answer for a rare Russian word, and for
     "sgridare" and a German reader, whose card then had "translation" for
     its meaning (run 136). */
  assert.deepStrictEqual(parseAlternatives("<translation>", "сподручно", "de", "de", "ru"), []);
  assert.deepStrictEqual(parseAlternatives("<translation> | <note>", "sgridare", "de", "de", "it"), []);
  assert.deepStrictEqual(parseAlternatives("schelten | <note>", "scold", "de", "de", "en"), [{ text: "schelten", note: "" }]);
  /* A word in the field's brackets is still that word. */
  assert.deepStrictEqual(parseAlternatives("<Arbeit> | <Alltag>", "work", "de", "de", "en"), [{ text: "Arbeit", note: "Alltag" }]);
});

test("a translation of a word in lower case is written in lower case", () => {
  const list = parseAlternatives("Pagar | üblich\nCaja | regional", "bezahlen", "de", "es");
  assert.deepStrictEqual(list.map((e) => e.text), ["pagar", "caja"]);
});

test("a capital is kept where it may be the spelling", () => {
  /* A German noun. */
  assert.strictEqual(parseAlternatives("Kasse | üblich", "caja", "de", "de")[0].text, "Kasse");
  /* A word asked about with a capital: a name, or a noun of such a language. */
  assert.strictEqual(parseAlternatives("París | Stadt", "Paris", "de", "es")[0].text, "París");
  /* An abbreviation. */
  assert.strictEqual(parseAlternatives("UE | Politik", "eu", "de", "es")[0].text, "UE");
  /* A script with no capitals gives nothing to go by. */
  assert.strictEqual(parseAlternatives("Impatiently | common", "بفارغ الصبر", "en", "en")[0].text, "Impatiently");
});

test("a list that says it has nothing is empty in every first language", () => {
  for (const [raw, reader] of [["НЕИЗВЕСТНО\nнет", "ru"], ["aucune", "fr"], ["UNKNOWN", "it"], ["nenhuma", "pt"]]) {
    assert.deepStrictEqual(parseAlternatives(raw, "soslayable", reader), [], raw);
  }
});

test("a sentence about the word is not a translation of it", () => {
  /* A model that refuses writes a sentence, with the word quoted in it. */
  assert.deepStrictEqual(
    parseAlternatives('No puedo traducir "recieve": no es una palabra inglesa correcta.', "recieve", "de", "es", "en"), []);
  assert.deepStrictEqual(
    parseAlternatives("I am sorry, but this does not seem to be a word of any language I know.", "xqzt", "en", "en", "de"), []);
  /* An idiom's rendering may run to several words. */
  assert.strictEqual(
    parseAlternatives("essere con la testa fra le nuvole | colloquiale", "estar en babia", "it", "it", "es")[0].text,
    "essere con la testa fra le nuvole");
});

test("the same word under another article, or without one, is one entry", () => {
  assert.deepStrictEqual(
    parseAlternatives("le tournevis | üblich\nun tournevis | unbestimmt\nl’outil | allgemein", "der Schraubenzieher", "de", "fr", "de").map((e) => e.text),
    ["le tournevis", "l’outil"]);
  assert.deepStrictEqual(
    parseAlternatives("the screwdriver | tool\nscrewdriver | general\nThe turnscrew | dated", "el destornillador", "en", "en", "es").map((e) => e.text),
    ["the screwdriver", "the turnscrew"]);
  assert.deepStrictEqual(
    parseAlternatives("pasarse por | umgangssprachlich\npasar por | neutral", "swing by", "de", "es", "en").map((e) => e.text),
    ["pasarse por", "pasar por"]);
});

test("a dash in front of a note is taken off, a hyphenated note kept", () => {
  assert.deepStrictEqual(parseAlternatives("arc | - arme\noignon | – légume", "лук", "fr"), [
    { text: "arc", note: "arme" }, { text: "oignon", note: "légume" },
  ]);
  assert.strictEqual(parseAlternatives("e-mail | E-Mail-Sprache", "Mail", "de")[0].note, "E-Mail-Sprache");
});

test("a dash alone is a note left empty", () => {
  /* "nuez | -" brought a card's meaning a note of one dash. */
  assert.deepStrictEqual(parseAlternatives("nuez | -\nnueces | – \ncoco | — tropical", "Nuss", "de", "es", "de"),
    [{ text: "nuez", note: "" }, { text: "nueces", note: "" }, { text: "coco", note: "tropical" }]);
});

test("a note of up to six words stays whole, its comma included", () => {
  assert.deepStrictEqual(parseAlternatives("guay | familier, Espagne\nspring | in this sentence, a water source", "cool", "fr", "es", "en"),
    [{ text: "guay", note: "familier, Espagne" }, { text: "spring", note: "in this sentence, a water source" }]);
});

test("a longer note keeps what stands before its first comma or semicolon", () => {
  assert.deepStrictEqual(parseAlternatives(
    "prophecy | förmlicher, religious or eher schriftlich, a divinely inspired foretelling\n"
    + "la cuenta | en restaurantes y bares, la cuenta a pagar\nbonito | eher für Sichtbares, Schönes; in Lateinamerika häufig",
    "Vorhersage", "de", "en", "de"),
  [{ text: "prophecy", note: "förmlicher" }, { text: "la cuenta", note: "en restaurantes y bares" },
    { text: "bonito", note: "eher für Sichtbares" }]);
});

test("a comma inside a bracket does not cut a note", () => {
  assert.deepStrictEqual(parseAlternatives("diriger | to manage (a business, a team), more formal", "run", "en", "fr", "en"),
    [{ text: "diriger", note: "to manage (a business, a team)" }]);
});

test("a note still longer than six words goes, the line stays", () => {
  assert.deepStrictEqual(parseAlternatives(
    "forecast | usually used for weather or economic predictions, neutral\nthe nut | the usual word for the fruit or kernel",
    "Vorhersage", "en", "en", "de"),
  [{ text: "forecast", note: "" }, { text: "the nut", note: "" }]);
});

test("a note where the model thinks aloud goes, the line stays", () => {
  const raw = [
    "legal | Spanish-Portuguese? No — the input is Portuguese",
    "la banco | banco de dinero o entidad financiera... no, wait.",
    "the nuisance | … no",
    "el coche | Correct output:",
    "auto | sí — en América",
  ].join("\n");
  assert.deepStrictEqual(parseAlternatives(raw, "x", "es", "es", "pt").map((one) => one.note), ["", "", ""]);
  assert.deepStrictEqual(parseAlternatives("el coche | Correct output:\nauto | sí — en América", "x", "es", "es", "pt"),
    [{ text: "el coche", note: "" }, { text: "auto", note: "" }]);
});
