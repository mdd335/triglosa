/* The flashcard: what goes in the three fields, and which field of a note
   type each of them belongs in. Nothing here touches a window or Anki. */

import test from "node:test";
import assert from "node:assert";
import {
  CARD_FIELDS,
  ankiFields,
  entryCard,
  guessFieldMap,
  bothSides,
  hasCard,
  markedCard,
  noteFields,
  readingCard,
  termCard,
  verbCard,
  hidingMeanings,
  meaningsText,
} from "../../src/card.js";
import { labels } from "../../src/ui/labels.js";

const de = labels("de");

/* The meanings with their notes, one under the other, and the note field,
   as Anki gets them. */
const said = (card) => meaningsText(card.meanings);
const backOf = (card) => ankiFields(card).note;

/* Four sentences, so a card that took the lot would take a paragraph. */
const SOURCE = "Ayer llovió. Anduvo por el parque toda la tarde. Nadie lo vio. Volvió tarde.";
const TARGET = "Gestern regnete es. Er ging den ganzen Nachmittag durch den Park. Niemand sah ihn. Er kam spät zurück.";
/* `spot` is where the run's alignment says the word went in the reader's own
   panel — how the sentence on the back is found. */
const READING = { text: de, sourceLanguage: "es", reader: "de", sentence: SOURCE,
                  translation: TARGET, spot: "ging" };

test("a verb goes into the deck in its base form", () => {
  const card = verbCard(
    { form: "anduvo", infinitive: "andar", meaning: "gehen, laufen", person: "3. Person Sg.", tense: "Indefinido" },
    READING,
  );
  /* "andar" is vocabulary, "anduvo" is a spot in one text — the same reason
     the row's two buttons look up the base form. */
  assert.strictEqual(card.term, "andar");
  assert.strictEqual(card.termLanguage, "es");
  assert.strictEqual(said(card), "gehen;\nlaufen", "two meanings one under the other");
  assert.strictEqual(card.meaningLanguage, "de");
  /* The form stands in the sentence; person and tense are no note
     (author 2026-11-27). */
  assert.strictEqual(card.note, "");
  /* One sentence, not the reading. A paragraph on the back of a card is not
     an example, it is the text the reader already had. Its translation
     follows in brackets, the way every example on an improved card is
     written. */
  assert.ok(backOf(card).includes("Anduvo por el parque toda la tarde.\n→ Er ging den ganzen Nachmittag durch den Park."));
  assert.deepStrictEqual(card.context, {
    sentence: "Anduvo por el parque toda la tarde.",
    translation: "Er ging den ganzen Nachmittag durch den Park.",
  });
  assert.ok(!backOf(card).includes("Ayer llovió"), "and nothing else from the reading");
  assert.ok(!backOf(card).includes("Niemand sah ihn"));
});

/* The form as it stands in the text, not the base form: the base form is what
   a dictionary is written about and is usually nowhere in the sentence. */
test("the example is found by the form in the text", () => {
  const card = verbCard({ form: "anduvo", infinitive: "andar", meaning: "gehen" }, READING);
  assert.ok(backOf(card).includes("Anduvo por el parque toda la tarde."));
});

/* The run works the spot out to colour the passage and the card cuts the
   sentence with it. Where it is not found — the equivalent one question
   answered need not be the word the translator chose — the sentence in the
   same *place* is taken, because a translation keeps a text sentence for
   sentence far more reliably than it keeps any one word.

   This was found on a real reading: the meaning question said "Raumproblem"
   where the panel said "Platzproblem", nothing was found, and the whole
   two-sentence translation went onto the card. */
test("an unfound spot falls back to the sentence in the same place", () => {
  const card = verbCard(
    { form: "anduvo", infinitive: "andar", meaning: "gehen" },
    { ...READING, spot: "einWortDasNichtVorkommt" },
  );
  assert.ok(backOf(card).includes("Anduvo por el parque toda la tarde.\n→ Er ging den ganzen Nachmittag durch den Park."));
});

/* Only where the two texts have the same number of sentences. That condition
   is what makes it safe rather than clever — without it the second sentence
   of one text would be handed back as the second of another that has three. */
test("a translation of another shape is left out rather than guessed", () => {
  const card = verbCard(
    { form: "anduvo", infinitive: "andar", meaning: "gehen" },
    { ...READING, translation: "Er ging. Lange. Durch den Park. Es regnete. Dann kam er.", spot: "" },
  );
  assert.ok(backOf(card).includes("Anduvo por el parque toda la tarde."));
  assert.ok(!backOf(card).includes("("), "a wrong sentence is worse than none");
});

test("a translation of a single sentence goes on whole", () => {
  const card = verbCard(
    { form: "anduvo", infinitive: "andar", meaning: "gehen" },
    { ...READING, sentence: "Anduvo por el parque.", translation: "Er ging durch den Park.", spot: "" },
  );
  assert.ok(backOf(card).includes("Anduvo por el parque.\n→ Er ging durch den Park."));
});

test("a verb with no base form still makes a card of the form that is there", () => {
  const card = verbCard({ form: "anduvo", meaning: "ging" }, READING);
  assert.strictEqual(card.term, "anduvo");
});

test("a difficult word goes in as it stands", () => {
  const card = termCard({ text: "parque", meaning: "Park", note: "Eine Grünfläche." }, READING);
  assert.strictEqual(card.term, "parque");
  assert.strictEqual(said(card), "Park");
  assert.ok(card.note.startsWith("Eine Grünfläche."));
  assert.ok(backOf(card).includes("Anduvo por el parque toda la tarde.\n→ Er ging den ganzen Nachmittag durch den Park."));
});

/* Without an equivalent the explanation is the meaning, and repeating it
   underneath would be the same sentence twice on one card. */
test("a word with no equivalent puts its explanation on the back once", () => {
  const card = termCard({ text: "parque", note: "Eine Grünfläche." }, READING);
  assert.strictEqual(said(card), "Eine Grünfläche.");
  assert.ok(!backOf(card).includes("Eine Grünfläche."));
  assert.ok(backOf(card).includes("Anduvo por el parque toda la tarde.\n→ Er ging den ganzen Nachmittag durch den Park."));
});

test("a picked word's and a term's two meanings stand one under the other, an explanation in their place as written", () => {
  const context = { wordLanguage: "es", reader: "de", sentence: SOURCE, translation: TARGET };
  assert.strictEqual(said(markedCard({ text: "parque", meaning: "Park, Grünanlage" }, context)), "Park;\nGrünanlage");
  assert.strictEqual(said(markedCard({ text: "parque", note: "Eine Grünfläche, mit Bäumen." }, context)), "Eine Grünfläche, mit Bäumen.");
  assert.strictEqual(said(termCard({ text: "parque", meaning: "Park, Grünanlage" }, { sourceLanguage: "es", reader: "de", sentence: SOURCE, translation: TARGET })), "Park;\nGrünanlage");
});

test("a word reached through a synonym gets no example sentence", () => {
  const context = { text: de, wordLanguage: "es", reader: "de", sentence: SOURCE, translation: TARGET };
  /* The marked word finds the other sentence by its equivalent, which is the
     answer to the meaning question and written in exactly that language. */
  const inText = markedCard({ text: "parque", meaning: "Park", note: "Sicherheit." }, context);
  assert.ok(backOf(inText).includes("Anduvo por el parque toda la tarde.\n→ Er ging den ganzen Nachmittag durch den Park."));

  /* It does not stand in the text, so the sentences around it would be an
     example without the vocabulary in it — worse on a card than none. */
  const viaSynonym = markedCard(
    { text: "jardín", meaning: "Garten", note: "Sicherheit.", back: { text: "parque" } },
    context,
  );
  assert.strictEqual(viaSynonym.note, "Sicherheit.");
});

test("a picked word that is a verb goes in as a verb", () => {
  const card = markedCard(
    { text: "anduvo", infinitive: "andar", meaning: "gehen" },
    { text: de, wordLanguage: "es", reader: "de", sentence: "", translation: "" },
  );
  assert.strictEqual(card.term, "andar");
});

/* Short mode. The reader typed a word of their own to find out how it is
   said, so the panel's word is the one being learned and the reading is the
   other side — read off the position it would be the wrong way round. */
test("a dictionary line puts the panel's word on the front", () => {
  const card = entryCard(
    { text: "aparcar", note: "Spanien" },
    { panelLanguage: "es", reader: "de", sentence: "parken" },
  );
  assert.strictEqual(card.term, "aparcar");
  assert.strictEqual(card.termLanguage, "es");
  assert.strictEqual(said(card), "parken");
  /* The line's note tells it from the other lines, not on the card. */
  assert.strictEqual(card.termNote, undefined);
  assert.strictEqual(card.note, "");
});

test("a dictionary line of a word in a third language puts the reader's own words on the back", () => {
  /* A German reader looks up the English "checkout" and makes a card of the
     Spanish line: the back is German, never the English reading. */
  const card = entryCard(
    { text: "caja", note: "regional" },
    {
      panelLanguage: "es", reader: "de", sentence: "checkout", sourceLanguage: "en",
      readerAlternatives: [{ text: "Kasse" }, { text: "bezahlen" }],
    },
  );
  assert.strictEqual(said(card), "Kasse;\nbezahlen", "one under the other, as an improved card has two senses");
  assert.strictEqual(card.meaningLanguage, "de");
  /* The English reading stays off the card: nobody here learns it
     (author 2026-11-05, "lavado" in the notes). */
  assert.strictEqual(card.termNote, undefined);
  assert.strictEqual(card.note, "");
});

test("the word being learned is a card's first field", () => {
  /* That is the front of a card in every deck anybody has. */
  assert.deepStrictEqual(CARD_FIELDS, ["term", "meaning", "note"]);
});

test("an empty word is not a card", () => {
  assert.strictEqual(hasCard({ term: "andar" }), true);
  assert.strictEqual(hasCard({ term: "  ", meanings: [{ text: "gehen" }] }), false);
  assert.strictEqual(hasCard(null), false);
  assert.strictEqual(bothSides({ term: "andar" }), false, "half a card");
  assert.strictEqual(bothSides({ term: "andar", meanings: [{ text: " " }] }), false);
  assert.strictEqual(bothSides({ term: "andar", meanings: [{ text: "gehen" }] }), true);
});

/* ---- which field of a note type takes which line ---- */

test("Anki's own note type is guessed right", () => {
  assert.deepStrictEqual(guessFieldMap(["Front", "Back"], ["de", "es"]), {
    term: "Front", meaning: "Back", note: "",
  });
});

test("a field named after a language takes that language", () => {
  /* Which is what every vocabulary note type anybody builds looks like, and
     the reason there is no list of words like "front" and "back" anywhere:
     such a list would be a language named outside a pack. */
  assert.deepStrictEqual(guessFieldMap(["Spanisch", "Deutsch", "Beispiel"], ["de", "es"]), {
    term: "Spanisch", meaning: "Deutsch", note: "Beispiel",
  });
});

/* A note type of thirteen fields, and the reason the leftovers are counted from
   after the last language field rather than from the front: counted from the
   front, the explanation went into `ID` and `Beispiel` stayed empty. */
test("a note type with thirteen fields still lands on the right three", () => {
  const real = ["ID", "Deutsch", "Spanisch", "Beispiel", "Audio", "Lektion",
    "Thema", "Bild1", "Bild2", "Bild3", "Bild4", "Rang", "Nummer"];
  assert.deepStrictEqual(guessFieldMap(real, ["de", "en", "es"]), {
    term: "Spanisch", meaning: "Deutsch", note: "Beispiel",
  });
});

/* Anki judges emptiness and duplicates by the note type's first field, and it
   refuses a note whose first field is blank. On that same note type the field
   is called `ID` and means nothing to a reader, so nobody would map it — and
   every single card was refused. Writing the word into it as well is what
   makes the note go in at all, and it makes the duplicate check the wanted
   one: the same word twice. */
test("the note type's first field gets the word where nothing else claims it", () => {
  const real = ["ID", "Deutsch", "Spanisch", "Beispiel"];
  const written = noteFields(
    { term: "impugnar", meaning: "anfechten", note: "ein Satz" },
    { term: "Spanisch", meaning: "Deutsch", note: "Beispiel" },
    real,
  );
  assert.strictEqual(written.ID, "impugnar", "or Anki refuses the note as empty");
  assert.strictEqual(written.Spanisch, "impugnar");
  assert.strictEqual(written.Beispiel, "ein Satz");
});

test("a first field the reader did claim is left alone", () => {
  const written = noteFields(
    { term: "impugnar", meaning: "anfechten", note: "" },
    { term: "Front", meaning: "Back", note: "" },
    ["Front", "Back"],
  );
  assert.deepStrictEqual(written, { Front: "impugnar", Back: "anfechten" });
});

/* Without the order there is no first field to know about, and inventing one
   would write a field the note type may not have. */
test("with no field order nothing is added", () => {
  assert.deepStrictEqual(
    noteFields({ term: "x", meaning: "y", note: "" }, { term: "A", meaning: "B", note: "" }),
    { A: "x", B: "y" },
  );
});

test("the same field is found however the deck spells the language", () => {
  const wanted = { term: "Español", meaning: "Alemán", note: "Nota" };
  /* The reader's language, English, and the language's own name are all
     asked — so a deck built by a Spanish speaker is read by a German one. */
  assert.deepStrictEqual(guessFieldMap(["Español", "Alemán", "Nota"], ["de", "es"]), wanted);
  assert.deepStrictEqual(guessFieldMap(["Spanish", "German", "Example"], ["de", "es"]), {
    term: "Spanish", meaning: "German", note: "Example",
  });
});

test("a note type named after nothing in particular goes by position", () => {
  assert.deepStrictEqual(guessFieldMap(["Eins", "Zwei", "Drei", "Vier"], ["de", "es"]), {
    term: "Eins", meaning: "Zwei", note: "Drei",
  });
});

test("a note type with one field gets the word and nothing else", () => {
  assert.deepStrictEqual(guessFieldMap(["Text"], ["de", "es"]), {
    term: "Text", meaning: "", note: "",
  });
  assert.deepStrictEqual(guessFieldMap([], ["de", "es"]), { term: "", meaning: "", note: "" });
});

test("a third language is a candidate for the word's field too", () => {
  assert.deepStrictEqual(guessFieldMap(["Deutsch", "Russisch", "Notiz"], ["de", "es", "ru"]), {
    term: "Russisch", meaning: "Deutsch", note: "Notiz",
  });
});

test("only the fields the reader mapped are written", () => {
  const card = { term: "fianza", meaning: "Kaution", note: "El casero\nse negó." };
  assert.deepStrictEqual(noteFields(card, { term: "Front", meaning: "Back", note: "" }), {
    Front: "fianza", Back: "Kaution",
  });
  assert.deepStrictEqual(noteFields(card, { term: "Front", meaning: "", note: "Extra" }), {
    Front: "fianza", Extra: "El casero<br>se negó.",
  });
});

/* Short mode, from the original field. Up to three words in a language being
   learned is a vocabulary item and nothing else. */
test("the reading itself makes a card, with the entry on its back", () => {
  const card = readingCard({
    text: "aparcar",
    sourceLanguage: "es",
    reader: "de",
    alternatives: [
      { text: "parken" },
      { text: "abstellen", note: "eher schriftlich" },
      { text: "einparken", note: "in eine Lücke" },
    ],
  });
  assert.strictEqual(card.term, "aparcar");
  assert.strictEqual(card.termLanguage, "es");
  /* The translations are the back, each with its note beside it, as the
     entry shows it — which of three words to use is the question the entry
     answers. */
  assert.strictEqual(said(card), "parken;\nabstellen (eher schriftlich);\neinparken (in eine Lücke)");
  assert.strictEqual(card.note, "");
});

test("an entry with nothing but plain translations has an empty explanation", () => {
  const card = readingCard({
    text: "aparcar", sourceLanguage: "es", reader: "de",
    alternatives: [{ text: "parken" }],
  });
  assert.strictEqual(said(card), "parken");
  assert.strictEqual(card.note, "", "and nothing invented to fill it");
});

test("a reading whose panels have not answered yet still makes a card", () => {
  const card = readingCard({ text: "aparcar", sourceLanguage: "es", reader: "de" });
  assert.strictEqual(card.term, "aparcar");
  assert.strictEqual(said(card), "");
});

test("a passage that is its whole sentence is not written on the card twice", () => {
  const context = { text: de, wordLanguage: "es", reader: "de", sentence: SOURCE, translation: TARGET };
  const whole = markedCard({ text: "Anduvo por el parque toda la tarde", passage: true, meaning: "Er ging den ganzen Nachmittag durch den Park" }, context);
  assert.strictEqual(whole.term, "Anduvo por el parque toda la tarde");
  assert.strictEqual(said(whole), "Er ging den ganzen Nachmittag durch den Park");
  assert.strictEqual(whole.note, "");
  assert.strictEqual(whole.context, null, "nor once more as the text's sentence");
});

test("a selection goes on the side of its language, as it stands", async () => {
  const { freeCard } = await import("../../src/card.js");
  const own = freeCard({ text: "Hund", detected: "de", reader: "de", choices: ["en", "es"], preset: "en" });
  assert.strictEqual(own.term, "");
  assert.strictEqual(said(own), "Hund");
  assert.strictEqual(own.termLanguage, "en");
  const foreign = freeCard({ text: "a whole sentence of English", detected: "en", reader: "de", choices: ["en"], preset: "en" });
  assert.strictEqual(foreign.term, "a whole sentence of English", "however long it is");
  assert.strictEqual(said(foreign), "");
  const unnamed = freeCard({ text: "hond", detected: "", reader: "en", choices: ["es"], preset: "es" });
  assert.strictEqual(unnamed.term, "hond", "a language nothing could name is the word side");
  const blank = freeCard({ reader: "de", choices: ["es"], preset: "es" });
  assert.ok(blank.free && !blank.term && !blank.meanings.length);
});

test("a selected word brings the sentence it was read in, on the word's side only", async () => {
  const { freeCard } = await import("../../src/card.js");
  const foreign = freeCard({ text: "perro", sentence: "El perro duerme.", detected: "es", reader: "de", choices: ["es"], preset: "es" });
  assert.deepStrictEqual(foreign.context, { sentence: "El perro duerme.", translation: "" });
  const own = freeCard({ text: "Hund", sentence: "Der Hund schläft.", detected: "de", reader: "de", choices: ["es"], preset: "es" });
  assert.strictEqual(own.context, null, "a sentence in the reader's own language is no sentence the word was met in");
  assert.strictEqual(freeCard({ text: "perro", detected: "es", reader: "de" }).context, null);
});

/* Three rows make a verb's card — the verb table's, a picked verb's and a
   looked-up one's — and all three read alike: base form, the form with its
   person and tense, the explanation where there is one, the example. */
test("every verb's card reads alike, with its explanation where the row has one", () => {
  const table = verbCard({ form: "anduvo", infinitive: "andar", meaning: "gehen", person: "él/ella/usted", tense: "pretérito indefinido" },
    READING);
  const picked = markedCard({ text: "anduvo", infinitive: "andar", meaning: "gehen", person: "él/ella/usted",
                              tense: "pretérito indefinido", note: "sich zu Fuß fortbewegen" },
    { wordLanguage: "es", reader: "de", sentence: SOURCE, translation: TARGET });
  assert.strictEqual(picked.term, table.term, "the base form in front");
  assert.strictEqual(picked.note, "sich zu Fuß fortbewegen", "the explanation alone, no form, person or tense");
  assert.ok(!backOf(table).includes("undefined"));

  const lookedUp = readingCard({ text: "anduvo", sourceLanguage: "es", reader: "de",
    alternatives: [{ text: "ging" }],
    verb: { infinitive: "andar", meaning: "gehen", person: "él/ella/usted", tense: "pretérito indefinido", note: "zu Fuß gehen" } });
  assert.deepStrictEqual([lookedUp.term, said(lookedUp)], ["andar", "gehen"], "a looked-up verb too, not the form");
  assert.strictEqual(lookedUp.note, "zu Fuß gehen");
  assert.strictEqual(readingCard({ text: "anduvo", sourceLanguage: "es", reader: "de", alternatives: [{ text: "ging" }] }).term,
    "anduvo", "where nothing says it is a verb, as it was looked up");
});

test("a word looked up in its sentence takes the sentence along, without a translation", () => {
  const card = readingCard({
    text: "corría", sourceLanguage: "es", reader: "de",
    alternatives: [{ text: "rannte" }, { text: "lief", note: "neutral" }],
    sentence: "El perro corría por el parque.",
  });
  assert.deepStrictEqual(card.context, { sentence: "El perro corría por el parque.", translation: "" });
  assert.strictEqual(said(card), "rannte;\nlief (neutral)");
  assert.strictEqual(card.note, "", "the sentence is its own part, not a note");
  const alone = readingCard({ text: "corría", sourceLanguage: "es", reader: "de", alternatives: [{ text: "rannte" }] });
  assert.strictEqual(alone.note, "", "without a sentence nothing is added");
});

test("a card's two forms are said with a pause between them, not a stroke", async () => {
  const { spokenWord } = await import("../../src/card.js");
  assert.strictEqual(spokenWord("der Lehrer / die Lehrerin"), "der Lehrer, die Lehrerin");
  assert.strictEqual(spokenWord("el/la policía"), "el, la policía");
  assert.strictEqual(spokenWord(" la caja "), "la caja");
});

test("a card keeps its parts apart and goes to Anki as three fields", async () => {
  const { cardOf } = await import("../../src/card.js");
  const context = { sentence: "Ayer el gobierno impugnó el acuerdo.", translation: "Gestern focht die Regierung das Abkommen an." };
  const card = cardOf({
    term: "impugnar",
    meanings: [{ text: "anfechten", note: "" }, "bestreiten"],
    note: "impugnó — 3. Person Sg. · Indefinido\n\nFormell, vor allem im Recht (auch: anfechten).",
    context,
    examples: [
      { text: "Impugnaron la sentencia.", translation: "Sie fochten das Urteil an." },
      { text: "Ayer el gobierno impugnó el acuerdo.", translation: "" },
      { text: "¿Vas a impugnarlo?", translation: "Wirst du es anfechten?" },
      { text: "Impugnaron la sentencia.", translation: "" },
    ],
    hook: "„Impuls“ – ein Impuls, dagegen anzugehen.",
  });
  assert.deepStrictEqual(card.meanings, [{ text: "anfechten", note: "" }, { text: "bestreiten", note: "" }]);
  assert.deepStrictEqual(card.examples.map((one) => one.text), ["Impugnaron la sentencia.", "¿Vas a impugnarlo?"],
    "an example never twice, nor once more as the text's sentence");
  /* Anki, in the card window's order (author 2026-12-06): the notes, the
     text's sentence, the examples, each translation on a line of its own
     after an arrow, and the memory hook under its heading. */
  const fields = ankiFields(card, { hookHeading: "Eselsbrücke" });
  assert.strictEqual(fields.meaning, "anfechten\nbestreiten");
  assert.strictEqual(fields.note, [
    "impugnó — 3. Person Sg. · Indefinido\n\nFormell, vor allem im Recht (auch: anfechten).",
    "Ayer el gobierno impugnó el acuerdo.\n→ Gestern focht die Regierung das Abkommen an.",
    "Impugnaron la sentencia.\n→ Sie fochten das Urteil an.",
    "¿Vas a impugnarlo?\n→ Wirst du es anfechten?",
    "Eselsbrücke: „Impuls“ – ein Impuls, dagegen anzugehen.",
  ].join("\n\n"));
  /* The word bold where it stands in a sentence and its meaning where it
     stands in a translation; nowhere else, nothing else marked up. */
  assert.strictEqual(noteFields({ ...card, ...fields }, { term: "Front", meaning: "Back", note: "Extra" }).Extra, [
    "impugnó — 3. Person Sg. · Indefinido<br><br>Formell, vor allem im Recht (auch: anfechten).",
    "Ayer el gobierno <b>impugnó</b> el acuerdo.<br>→ Gestern focht die Regierung das Abkommen an.",
    "<b>Impugnaron</b> la sentencia.<br>→ Sie fochten das Urteil an.",
    "¿Vas a <b>impugnarlo</b>?<br>→ Wirst du es <b>anfechten</b>?",
    "Eselsbrücke: „Impuls“ – ein Impuls, dagegen anzugehen.",
  ].join("<br><br>"));
  assert.deepStrictEqual(ankiFields({}), { term: "", meaning: "", note: "", noteHtml: "" });
  assert.deepStrictEqual(cardOf({ context: { sentence: "", translation: "" } }).context, null);
});

test("an example or the text's sentence with only its translation is kept, and reads as one line", async () => {
  /* author 2026-12-06: it was dropped without a word. */
  const { cardOf } = await import("../../src/card.js");
  const card = cardOf({
    context: { sentence: "", translation: "Gestern ging er." },
    examples: [{ text: "", translation: "Wir laufen viel." }, { text: "", translation: "wir laufen viel." }, { text: "Ando.", translation: "" }, { text: "", translation: "" }],
  });
  assert.deepStrictEqual(card.context, { sentence: "", translation: "Gestern ging er." });
  assert.deepStrictEqual(card.examples, [{ text: "", translation: "Wir laufen viel." }, { text: "Ando.", translation: "" }]);
  assert.strictEqual(ankiFields(card).note, "Gestern ging er.\n\nWir laufen viel.\n\nAndo.");
});

/* A bracket the reader writes stays where it was written (author
   2026-11-26: a note "Kontakte im Job (Spanien)" broke its meaning in two). */
test("a bracket in a meaning, its note, a sentence or a translation stays where it was written", async () => {
  const { cardOf } = await import("../../src/card.js");
  const card = cardOf({
    term: "el enchufe",
    meanings: [{ text: "die Steckdose", note: "" }, { text: "die Beziehung", note: "Beziehungen/Kontakte im Job (Spanien)" }, { text: "die Bank (Möbel)", note: "" }],
    context: { sentence: "Tiene enchufe (mucho).", translation: "Er hat Vitamin B (viel)." },
    examples: [{ text: "Lo consiguió por enchufe.", translation: "Er bekam es über Beziehungen (Vitamin B)." }],
  });
  assert.deepStrictEqual(card.meanings[1], { text: "die Beziehung", note: "Beziehungen/Kontakte im Job (Spanien)" });
  assert.deepStrictEqual(card.meanings[2], { text: "die Bank (Möbel)", note: "" });
  assert.strictEqual(card.context.translation, "Er hat Vitamin B (viel).");
  assert.strictEqual(card.examples[0].translation, "Er bekam es über Beziehungen (Vitamin B).");
  /* Anki gets each meaning on a line of its own, its note in brackets after it, as written. */
  assert.strictEqual(ankiFields(card).meaning, "die Steckdose\ndie Beziehung (Beziehungen/Kontakte im Job (Spanien))\ndie Bank (Möbel)");
});

test("a model's line is read into a meaning and its note, a reader's never", async () => {
  const { lineFromModel, lineOf, withNote, bareMeanings, noteFields } = await import("../../src/card.js");
  assert.deepStrictEqual(lineFromModel("abstellen (eher schriftlich)"), { text: "abstellen", note: "eher schriftlich" });
  assert.deepStrictEqual(lineFromModel("(ugs.)"), { text: "(ugs.)", note: "" });
  assert.deepStrictEqual(lineOf("die Bank (Möbel)"), { text: "die Bank (Möbel)", note: "" });
  assert.strictEqual(withNote("Stockwerk", "bei Gebäuden"), "Stockwerk (bei Gebäuden)");
  assert.strictEqual(withNote("Stockwerk", " "), "Stockwerk");
  assert.strictEqual(bareMeanings([{ text: "parken" }, { text: "abstellen", note: "eher schriftlich" }]), "parken;\nabstellen");
  const card = { term: "la planta", termNote: "bei Gebäuden", ...ankiFields({ term: "la planta", meanings: [{ text: "das Stockwerk", note: "Gebäude" }] }) };
  assert.deepStrictEqual(noteFields(card, { term: "Front", meaning: "Back" }), { Front: "la planta (bei Gebäuden)", Back: "das Stockwerk (Gebäude)" });
});

test("a capital with no reason to be there is made small before a card's word is asked about", async () => {
  /* author 2026-11-19: "Fun" and "el Lema" came back as given. */
  const { startingSmall } = await import("../../src/card.js");
  assert.strictEqual(startingSmall("Fun", "en", "Fun is what we had."), "fun", "it only opened the sentence");
  assert.strictEqual(startingSmall("el Lema", "es"), "el lema", "after a small article");
  assert.strictEqual(startingSmall("l'Arbre", "fr"), "l'arbre");
  assert.strictEqual(startingSmall("Fun", "en"), "", "typed alone: nothing speaks for a small letter");
  assert.strictEqual(startingSmall("Madrid", "es", "Vivo en Madrid."), "", "a capital in the middle of its sentence");
  assert.strictEqual(startingSmall("NATO", "en", "NATO met."), "");
  assert.strictEqual(startingSmall("New York", "en", "New York is big."), "", "a name of several words");
  assert.strictEqual(startingSmall("Essen", "de", "Essen ist fertig."), "", "a language that writes its nouns with a capital");
});

/* Cut by the reading's own bounds: a stop inside a number or after a word
   it shortens ends no sentence (author 2026-11-22: "CC BY SA 4." stood on a
   card). */
test("a card's sentence is not cut at a stop that ends no sentence", () => {
  const card = termCard({ text: "Inhalt", spot: "Inhalt", meaning: "content" }, {
    sourceLanguage: "de", reader: "en",
    sentence: "Der Inhalt ist unter CC BY SA 4.0 verfügbar. Siehe Nr. 5 für mehr.",
    translation: "The content is available under CC BY SA 4.0. See no. 5 for more.",
    spot: "content",
  });
  assert.ok(backOf(card).includes("Der Inhalt ist unter CC BY SA 4.0 verfügbar.\n→ The content is available under CC BY SA 4.0."), backOf(card));
});

test("a card from the dictionary mode says its meanings are the entry, a plain translation does not", () => {
  const entry = readingCard({ text: "banco", sourceLanguage: "es", reader: "de", entry: true,
    alternatives: [{ text: "Bank", note: "Geld" }, { text: "Sitzbank", note: "zum Sitzen" }] });
  assert.strictEqual(entry.fromEntry, true);
  assert.strictEqual(said(entry), "Bank (Geld);\nSitzbank (zum Sitzen)");
  assert.strictEqual(readingCard({ text: "banco", sourceLanguage: "es", reader: "de", alternatives: [{ text: "Bank" }] }).fromEntry, undefined);
  assert.strictEqual(readingCard({ text: "banco", sourceLanguage: "es", reader: "de", entry: true }).fromEntry, undefined, "no lines, no entry");
});

test("a verb looked up in its base form takes the entry's lines, and no line naming its form", () => {
  const card = readingCard({ text: "almacenar", sourceLanguage: "es", reader: "de", entry: true,
    alternatives: [{ text: "lagern" }, { text: "speichern", note: "EDV" }, { text: "aufbewahren" }],
    verb: { infinitive: "almacenar", tense: "infinitivo", meaning: "lagern, speichern", note: "Daten dauerhaft ablegen" } });
  assert.strictEqual(card.term, "almacenar");
  assert.strictEqual(said(card), "lagern;\nspeichern (EDV);\naufbewahren");
  assert.strictEqual(card.fromEntry, true);
  assert.strictEqual(card.note, "Daten dauerhaft ablegen");
  assert.strictEqual(card.verb, true, "still a verb's card");
  const inflected = readingCard({ text: "almacenó", sourceLanguage: "es", reader: "de", entry: true,
    alternatives: [{ text: "lagerte" }],
    verb: { infinitive: "almacenar", person: "él", tense: "pretérito", meaning: "lagern", note: "" } });
  assert.strictEqual(said(inflected), "lagern", "an inflected form's entry is not the base form's");
  assert.strictEqual(inflected.note, "", "no line naming its form either");
  assert.strictEqual(inflected.fromEntry, undefined);
});

test("a card from one line of a dictionary entry brings no entry of its word: it is asked anew", () => {
  const card = entryCard({ text: "banco", note: "Geld" }, { panelLanguage: "es", reader: "de", sourceLanguage: "de",
    readerAlternatives: [{ text: "Bank", note: "Geld" }] });
  assert.strictEqual(card.fromEntry, undefined);
});

test("a line of the entry for the reader's own word says that word is what was asked for", () => {
  const card = entryCard({ text: "banco", note: "asiento" }, { panelLanguage: "es", reader: "de", sourceLanguage: "de", sentence: "Bank" });
  assert.strictEqual(said(card), "Bank");
  assert.strictEqual(card.askedFor, true);
});

test("a verb's meanings in English take the particle a dictionary writes; other languages none", () => {
  const english = verbCard({ form: "anduvo", infinitive: "andar", meaning: "walk, to stroll", person: "él", tense: "pretérito" },
    { sourceLanguage: "es", reader: "en", sentence: "", translation: "" });
  assert.strictEqual(said(english), "to walk;\nto stroll");
  const german = verbCard({ form: "anduvo", infinitive: "andar", meaning: "gehen", person: "él", tense: "pretérito" },
    { sourceLanguage: "es", reader: "de", sentence: "", translation: "" });
  assert.strictEqual(said(german), "gehen");
});

test("a word hidden from the terms keeps its row's first meaning, a verb all of its infinitives", () => {
  const texts = (list) => list.map((line) => line.text);
  assert.deepStrictEqual(texts(hidingMeanings("Abkommen, Vereinbarungen")), ["Abkommen"]);
  assert.deepStrictEqual(texts(hidingMeanings("gehen, laufen", { verb: true })), ["gehen", "laufen"]);
  assert.deepStrictEqual(hidingMeanings(""), []);
});

test("a card left in another deck names both decks and the add-on, in every language", async () => {
  const { INTERFACE_LANGUAGES } = await import("../../src/ui/labels.js");
  assert.ok(INTERFACE_LANGUAGES.length >= 7);
  for (const code of INTERFACE_LANGUAGES) {
    const said = labels(code, "mac").ankiFailed({ kind: "misplaced", detail: "", lies: "Default", deck: "Español" });
    assert.ok(said.includes("Default") && said.includes("Español") && said.includes("AnkiConnect"), code);
  }
});
