import { wordsPrompt as termsPrompt } from "../../src/prompts/words.js";
import test from "node:test";
import assert from "node:assert";
import { MAX_WORDS, isOtherForm, namesTheLookup, parseMarkedWord, withBaseMeanings, withoutFormOpening, parseVerbGrammar, parseWordClass, parseWords, withoutNestedTerms } from "../../src/parse/words.js";
import {
  MAX_SYNONYMS,
  MAX_SYNONYM_WORDS,
  asksForSynonyms,
  parseSynonyms,
} from "../../src/parse/synonyms.js";
import { isBaseForm, isPartOfTerm, trimToBaseForm } from "../../src/parse/terms.js";
import { explainMarked, wordsFor } from "../../src/ask.js";

const RUN = ["de", "en", "es"];
const syn = (raw, term) => parseSynonyms(raw, term, RUN);
/* A German reader with a Spanish text. */
const marked = (meaningRaw, term, code, thirdRaw, grammarRaw) =>
  parseMarkedWord({ meaningRaw, term, code, thirdRaw, grammarRaw, lang: "de", codes: RUN });

test("three slots, and the parser reads in with reserve", () => {
  assert.strictEqual(MAX_WORDS, 3);
  /* Read in more generously, because the filters trim afterwards. The
     reserve must not lead to more than three being shown — the caller's
     slice does that. */
  const raw = Array.from({ length: 9 }, (_, i) => `w${i} | d${i} | e${i}`).join("\n");
  assert.strictEqual(parseWords(raw).length, MAX_WORDS + 3);
});

test("further pipes belong to the explanation, not to a fourth column", () => {
  const rows = parseWords("fianza | Kaution | Sicherheit beim Einzug | im Mietrecht");
  assert.strictEqual(rows[0].meaning, "Kaution");
  assert.strictEqual(rows[0].note, "Sicherheit beim Einzug | im Mietrecht");
});

test("a note written behind a semicolon instead of a pipe is still the note", () => {
  const rows = parseWords("Trial Day | Probetag; Sportveranstaltung");
  assert.strictEqual(rows[0].meaning, "Probetag");
  assert.strictEqual(rows[0].note, "Sportveranstaltung");
  /* With three fields a semicolon belongs to the note, as asked. */
  assert.strictEqual(parseWords("fianza | Kaution | Sicherheit; Mietrecht")[0].note, "Sicherheit; Mietrecht");
});

test("a note's sentence does not keep its full stop in front of the semicolon", () => {
  const note = (raw) => parseWords(raw)[0].note;
  assert.strictEqual(
    note("plus tôt | earlier | Refers to an earlier moment than the one being discussed. ; everyday"),
    "Refers to an earlier moment than the one being discussed; everyday");
  assert.strictEqual(note("fianza | Kaution | Sicherheit beim Einzug.  ;Mietrecht"), "Sicherheit beim Einzug; Mietrecht");
  /* A shortened word keeps its stop, and so does a note that only ends in one. */
  assert.strictEqual(note("x | y | Kosten usw.; Verwaltung"), "Kosten usw.; Verwaltung");
  assert.strictEqual(note("x | y | Lo que se paga al entrar... ; alquiler"), "Lo que se paga al entrar... ; alquiler");
  assert.strictEqual(note("x | y | Sicherheit beim Einzug."), "Sicherheit beim Einzug.");
});

/* ---- the synonym line ---- */

test("the synonym line is split and capped at three", () => {
  assert.deepStrictEqual(syn("depósito | garantía | aval", "fianza"), ["depósito", "garantía", "aval"]);
  assert.deepStrictEqual(syn("uno | dos | tres | cuatro | cinco", "fianza"), ["uno", "dos", "tres"]);
  assert.strictEqual(MAX_SYNONYMS, 3);
});

test("a single synonym has no pipe and still counts", () => {
  /* The difference from a field line: there a line without a pipe says
     nothing about the field boundaries and is discarded. Here it is the
     answer. */
  assert.deepStrictEqual(syn("Sicherheitsleistung", "Kaution"), ["Sicherheitsleistung"]);
  assert.deepStrictEqual(syn("- rendirse", "tirar la toalla"), ["rendirse"]);
});

test("the dash means 'there is none' and yields an empty line", () => {
  assert.deepStrictEqual(syn("-", "DeepSeek-R1"), []);
  assert.deepStrictEqual(syn("- | - | -", "DeepSeek-R1"), []);
  assert.deepStrictEqual(syn("", "DeepSeek-R1"), []);
  assert.deepStrictEqual(syn(null, "DeepSeek-R1"), []);
  /* Alone it stands for nothing — inside a word it is a hyphen like any
     other and must not cost the synonym. */
  assert.deepStrictEqual(syn("ad-hoc | spontan", "improvisiert"), ["ad-hoc", "spontan"]);
});

test("a word is no synonym of itself", () => {
  assert.deepStrictEqual(syn("fianza | depósito", "Fianza"), ["depósito"]);
  assert.deepStrictEqual(syn("credito | préstamo", "crédito"), ["préstamo"]);
  /* A part of a phrase falls for the same reason: "crédito" is no synonym of
     "línea de crédito", it is a piece of it. */
  assert.deepStrictEqual(syn("crédito | financiación", "línea de crédito"), ["financiación"]);
});

test("duplicates stand only once", () => {
  assert.deepStrictEqual(syn("garantía | Garantia | aval", "fianza"), ["garantía", "aval"]);
});

test("a paraphrase is no synonym", () => {
  assert.deepStrictEqual(
    syn("dejar de intentarlo porque ya no se puede | rendirse", "tirar la toalla"),
    ["rendirse"],
  );
  /* Two content words for a one-word term: allowed. */
  assert.deepStrictEqual(syn("entidad bancaria", "banco"), ["entidad bancaria"]);
  /* Three are not. */
  assert.deepStrictEqual(syn("gran entidad bancaria", "banco"), []);
  /* A phrase may carry correspondingly longer synonyms. */
  assert.deepStrictEqual(syn("darse por vencido | arrojar la esponja", "tiramos la toalla"), [
    "darse por vencido",
    "arrojar la esponja",
  ]);
});

test("synonyms are only asked for up to two words", () => {
  /* Above that the term is an expression or a term of art, and what the
     model delivers is a paraphrase rather than a replacement. The call is
     then dropped entirely — not asked is not paid for. */
  assert.strictEqual(MAX_SYNONYM_WORDS, 2);
  assert.strictEqual(asksForSynonyms("fianza"), true);
  assert.strictEqual(asksForSynonyms("ensayo clínico"), true);
  assert.strictEqual(asksForSynonyms("tirar la toalla"), false);
  assert.strictEqual(asksForSynonyms("  se negó  "), true, "edge whitespace does not count");
});

/* ---- the clicked word ---- */

test("what is shown is the clicked word, not the model's inflected one", () => {
  const m = marked("fianzas | Kaution | Erklärung dazu.", "fianza", "es");
  assert.strictEqual(m.text, "fianza");
});

test("an unknown word yields no entry rather than an invented one", () => {
  assert.strictEqual(marked("procaz | - | UNBEKANNT", "procaz", "es"), null);
  assert.strictEqual(marked("procaz | - | UNKNOWN", "procaz", "es"), null);
  assert.strictEqual(marked("", "procaz", "es"), null);
  assert.strictEqual(marked("no separator anywhere", "procaz", "es"), null);
});

test("the marker for an unknown word is no equivalent", () => {
  const m = marked("lloret | UNKNOWN | Ortsname an der Costa Brava, Teil der Gemeinde Lloret de Mar.", "lloret", "es");
  assert.strictEqual(m.meaning, "");
  assert.strictEqual(m.note, "Ortsname an der Costa Brava, Teil der Gemeinde Lloret de Mar.");
  /* In ordinary case it is what a word meaning "unknown" is in the reader's language. */
  assert.strictEqual(marked("desconocido | unbekannt | Nicht bekannt oder nicht identifiziert, allgemein gebräuchlich.", "desconocido", "es").meaning, "unbekannt");
});

test("the synonyms hang off the entry and are missing when the call fails", () => {
  const m = marked(
    "fianza | Kaution | Im Mietrecht die Sicherheitsleistung.",
    "fianza",
    "es",
    "depósito | garantía",
  );
  assert.deepStrictEqual(m.synonyms, ["depósito", "garantía"]);
  const o = marked("fianza | Kaution | Im Mietrecht die Sicherheitsleistung.", "fianza", "es", "");
  assert.deepStrictEqual(o.synonyms, []);
  assert.strictEqual(o.note, "Im Mietrecht die Sicherheitsleistung.");
});

test("a missing equivalent leaves the explanation — it stands at the back", () => {
  const m = marked("fianza | Im Mietrecht die Sicherheitsleistung.", "fianza", "es");
  assert.strictEqual(m.meaning, "");
  assert.strictEqual(m.note, "Im Mietrecht die Sicherheitsleistung.");
});

test("for an expression field 2 carries the base form, not the spot", () => {
  const m = marked(
    "tirar la toalla | das Handtuch werfen | Redewendung für aufgeben.",
    "tiramos la toalla",
    "es",
  );
  assert.strictEqual(m.meaning, "das Handtuch werfen");
  assert.strictEqual(m.note, "Redewendung für aufgeben.");
});

test("for an abbreviation the expansion replaces the equivalent", () => {
  const m = marked(
    "IVA | Mehrwertsteuer | Die Steuer auf Waren und Dienstleistungen; Steuerrecht",
    "IVA",
    "es",
    "Impuesto sobre el Valor Añadido | Mehrwertsteuer",
  );
  assert.strictEqual(m.meaning, "Impuesto sobre el Valor Añadido – Mehrwertsteuer");
  /* And the synonym line stays empty: the third question was the expansion. */
  assert.deepStrictEqual(m.synonyms, []);
  /* If that call delivers nothing, the equivalent stands. */
  const n = marked("IVA | Mehrwertsteuer | Die Steuer auf Waren; Steuerrecht", "IVA", "es", "-");
  assert.strictEqual(n.meaning, "Mehrwertsteuer");
});

test("for an ordinary word the third question stays the one about synonyms", () => {
  const m = marked(
    "fianza | Kaution | Die Sicherheitsleistung beim Einzug; Mietrecht",
    "fianza",
    "es",
    "depósito | garantía | aval",
  );
  assert.strictEqual(m.meaning, "Kaution");
  assert.deepStrictEqual(m.synonyms, ["depósito", "garantía", "aval"]);
});

/* ---- the infinitive in field 1 ---- */

test("a word out of the selection itself is no infinitive", () => {
  /* Dragging over "The defendant objected", the model answered "defendant" —
     in English no ending separates a noun from an infinitive, so the
     comparison has to. */
  assert.ok(isPartOfTerm("defendant", "The defendant objected"));
  assert.ok(isPartOfTerm("fianza", "fianza"));
  assert.ok(isPartOfTerm("", "fianza"));
  /* A real infinitive brings at least one word of its own. */
  assert.ok(!isPartOfTerm("object", "The defendant objected"));
  assert.ok(!isPartOfTerm("tirar la toalla", "tiramos la toalla"));
  assert.ok(!isPartOfTerm("negarse", "se negó"));
});

test("a subject named alongside is cut off in front", () => {
  assert.strictEqual(trimToBaseForm("demandado impugnar", "El demandado impugnó"), "impugnar");
  assert.strictEqual(trimToBaseForm("defendant object", "The defendant objected"), "object");
  /* An expression loses nothing — "tirar" does not stand in the term. */
  assert.strictEqual(trimToBaseForm("tirar la toalla", "tiramos la toalla"), "tirar la toalla");
  /* The last word always stays, even when it occurs in the term — otherwise
     nothing would be left, and isPartOfTerm decides then. */
  assert.strictEqual(trimToBaseForm("rasten", "wir rasten"), "rasten");
  assert.strictEqual(trimToBaseForm("negarse", "se negó"), "negarse");
});

test("field 1 carries the infinitive, but only for a verb form", () => {
  const line = (f1) => `${f1} | weigerte sich | Erklärung dazu.`;
  assert.strictEqual(marked(line("negarse"), "negó", "es").infinitive, "negarse");
  /* Not a verb: the model repeats the word instead of the required dash —
     then field 1 is empty, not "fianza → fianza". */
  assert.strictEqual(marked(line("fianza"), "fianza", "es").infinitive, "");
  assert.strictEqual(marked(line("-"), "fianza", "es").infinitive, "");
  assert.strictEqual(marked(line("Fianza"), "fianzá", "es").infinitive, "");
});

test("two words are a verb form only when both questions say so", () => {
  /* A verb form is at most two words, counted off the selection, and two
     words need TWO votes. The meaning question answers a phrase built around
     a verb with that verb's infinitive — which is right for what it is for
     and useless as a test — so the verb-form question, asked in parallel
     anyway, has to agree. Its rules make it answer a hyphen for anything
     that is not one form.

     None of this knows a language: the count is a fact about the selection,
     and the second vote comes from the one prompt all eight share. */
  const line = (f1) => `${f1} | weigerte sich | Erklärung dazu.`;
  const person = "él/ella/usted | indefinido";

  /* A form its language writes in two words, and both questions agree. */
  const two = marked(line("negarse"), "se negó", "es", "", person);
  assert.strictEqual(two.infinitive, "negarse");
  assert.strictEqual(two.person, "él/ella/usted");

  /* A verb standing next to a word that is not part of the form. The meaning
     question still names the verb; the verb-form question writes the hyphen
     its rule 6 asks for, and that settles it. */
  const apart = marked(line("negarse"), "la negó", "es", "", "-");
  assert.strictEqual(apart.infinitive, "");
  assert.strictEqual(apart.person, "");

  /* Nothing came back from the second question at all — a language with no
     grammar table, or a call that failed. One row too few, never a wrong one. */
  assert.strictEqual(marked(line("negarse"), "se negó", "es").infinitive, "");

  /* Three words are not a form anybody picks whole, whatever comes back. */
  assert.strictEqual(
    marked(line("negarse"), "se negó a", "es", "", person).infinitive, "");
});

test("one word keeps the single vote it was measured with", () => {
  /* The second question is not asked of a single word: field 1 alone was
     measured, and a verb-form call that fails must not cost a row that the
     meaning question answered correctly. */
  const line = (f1) => `${f1} | weigerte sich | Erklärung dazu.`;
  assert.strictEqual(
    marked(line("negarse"), "negó", "es").infinitive, "negarse");
});

test("the base form has to fit the source language", () => {
  /* Spanish: -ar/-er/-ir, an attached pronoun allowed. */
  assert.ok(isBaseForm("devolver", "es"));
  assert.ok(isBaseForm("negarse", "es"));
  assert.ok(!isBaseForm("fianzas", "es"));
  /* German: -en/-eln/-ern. */
  assert.ok(isBaseForm("nachlassen", "de"));
  assert.ok(isBaseForm("sammeln", "de"));
  assert.ok(!isBaseForm("Sperrklinke", "de"));
  /* English is formally unremarkable — there the prompt carries the load,
     and the comparison with the clicked word catches the repetition. */
  assert.ok(isBaseForm("adjourn", "en"));
  assert.ok(isBaseForm("to adjourn", "en"));
});

test("a language without an infinitive rule lets anything short through", () => {
  assert.ok(isBaseForm("отказаться", "ru"));
  assert.ok(!isBaseForm("это целое предложение вот здесь", "ru"), "a sentence is never a base form");
});

test("fields that fell out of role do not count as a base form", () => {
  assert.ok(!isBaseForm("ser (implícito)", "es"));
  assert.ok(!isBaseForm("-", "es"));
  assert.ok(!isBaseForm("", "es"));
  assert.ok(!isBaseForm("das ist ein ganzer Satz", "de"));
});

test("person and tense are read like in the verb table", () => {
  assert.deepStrictEqual(parseVerbGrammar("ellos/ustedes | pretérito pluscuamperfecto"), {
    person: "ellos/ustedes",
    tense: "pretérito pluscuamperfecto",
  });
  assert.deepStrictEqual(parseVerbGrammar("infinitivo | infinitivo"), {
    person: "infinitivo",
    tense: "infinitivo",
  });
});

test("half an answer is discarded, a dash means: not a verb", () => {
  assert.strictEqual(parseVerbGrammar("-"), null);
  assert.strictEqual(parseVerbGrammar(""), null);
  assert.strictEqual(parseVerbGrammar(null), null);
  /* A person without a tense would be half a statement in the row. */
  assert.strictEqual(parseVerbGrammar("yo"), null);
  assert.strictEqual(parseVerbGrammar("yo | -"), null);
  assert.strictEqual(parseVerbGrammar("- | presente"), null);
});

test("grammar reaches the row only where field 1 carries an infinitive", () => {
  /* If the meaning call says "not a verb" and the annotation says "1st
     person, present", the row would stand against itself. */
  const line = (f1) => `${f1} | weigerte sich | Erklärung dazu.`;
  const verb = marked(line("negarse"), "negó", "es", "", "él/ella/usted | indefinido");
  assert.strictEqual(verb.person, "él/ella/usted");
  assert.strictEqual(verb.tense, "indefinido");
  const noun = marked(line("fianza"), "fianza", "es", "", "él/ella/usted | presente");
  assert.strictEqual(noun.person, "");
  assert.strictEqual(noun.tense, "");
});

test("the two answer lines are merged into one entry", () => {
  const m = marked(
    "fianza | Kaution | Im Mietrecht die Sicherheitsleistung beim Einzug.",
    "fianza",
    "es",
  );
  assert.strictEqual(m.meaning, "Kaution");
  assert.match(m.note, /^Im Mietrecht/);
});

test("two meanings stay for a single word, as in the verb table", () => {
  const m = marked(
    "spring | Feder, Frühling | Das gewundene Bauteil, das unter Last nachgibt.",
    "spring",
    "en",
  );
  assert.strictEqual(m.meaning, "Feder, Frühling");
  const e = marked("planta | Etage, Pflanze | Das Stockwerk eines Gebäudes.", "planta", "es");
  assert.strictEqual(e.meaning, "Etage, Pflanze");
});

test("a phrase has its appended synonym struck", () => {
  /* The prompt rule does not hold throughout, one run in three appended one.
     A phrase is a term of art or an expression — it practically never has a
     second meaning. */
  const m = marked(
    "ferrocarril subterráneo | U-Bahn, unterirdische Eisenbahn | Das geheime Netzwerk zur Flucht.",
    "ferrocarril subterráneo",
    "es",
  );
  assert.strictEqual(m.meaning, "U-Bahn");
});

/* ---- a word that came through a synonym ---- */

test("a synonym is asked about without the text it never stood in", async () => {
  /* The one case where a reference to the text is always wrong: the word came
     out of another word's synonyms. So it is not sent — measured, sending it
     produced notes like "bezeichnet hier den Vermieter im Kontext eines
     Mietverhältnisses" for a word that was never there, and one that told the
     reader outright that the word was "hier nicht im Text". */
  const asked = [];
  const llm = {
    async chat({ system, user }) {
      asked.push({ system, user });
      return "flojera | Unlust | Umgangssprachliches Substantiv für Antriebslosigkeit";
    },
  };
  await explainMarked(llm, {
    term: "flojera",
    text: "Hoy me da pereza salir de casa.",
    source: "es",
    reader: "de",
    others: [{ code: "de", text: "Heute habe ich keine Lust rauszugehen." }],
    inText: false,
  });

  for (const call of asked) {
    assert.ok(!call.user.includes("pereza"), "the text is not sent at all");
    assert.ok(!call.user.startsWith("Text ("), "and it is not announced either");
  }
  /* And nothing is asked about where it stands, because it stands nowhere. */
  assert.ok(asked.every((call) => !call.system.includes("Locate it in both translations")));
});

test("a clicked word is still asked with its text", async () => {
  const asked = [];
  const llm = {
    async chat({ user }) {
      asked.push(user);
      return "pereza | Unlust | Umgangssprachlich für Antriebslosigkeit";
    },
  };
  await explainMarked(llm, {
    term: "pereza",
    text: "Hoy me da pereza salir de casa.",
    source: "es",
    reader: "de",
    others: [{ code: "de", text: "Heute habe ich keine Lust rauszugehen." }],
  });
  assert.ok(asked.some((user) => user.includes("Hoy me da pereza")));
});

test("no question about where a picked word stands goes out: that is the aligner's", async () => {
  /* Run eighty-four: the places in the other panels come from the word
     aligner alone (app.js). */
  const asked = [];
  const llm = {
    async chat({ system }) {
      asked.push(system);
      return "pereza | Unlust | Umgangssprachlich für Antriebslosigkeit";
    },
  };
  const marked = await explainMarked(llm, {
    term: "pereza",
    text: "Hoy me da pereza salir de casa.",
    source: "es",
    reader: "de",
    others: [{ code: "de", text: "Heute habe ich keine Lust rauszugehen." }, { code: "en", text: "Today I can't be bothered to go out." }],
  });
  assert.ok(asked.every((system) => !/Locate it|Find the words that render it|You align/.test(system)));
  assert.strictEqual(marked.meaning, "Unlust");
  assert.ok(!("a" in marked) && !("b" in marked));
});

test("a clicked infinitive is a verb when the verb-form question calls it one", () => {
  /* The meaning question rightly repeats an infinitive as its own base form,
     which the repeat test used to take for "not a verb": tumbar, bosser,
     restituer, rachar and indemnify all lost their conjugation table. The
     verb-form question tells the two apart. */
  const line = (f1) => `${f1} | kippen | Erklärung dazu.`;
  const clicked = marked(line("tumbar"), "tumbar", "es", "", "infinitive | infinitivo");
  assert.strictEqual(clicked.infinitive, "tumbar");
  assert.strictEqual(marked(line("fianza"), "fianza", "es", "", "-").infinitive, "");
  /* A conjugated form the model merely repeated is not its own base form. */
  const ru = parseMarkedWord({
    meaningRaw: "забрёл | wandered into | note", term: "забрёл", code: "ru",
    thirdRaw: "", grammarRaw: "он/она/оно | прошедшее время", lang: "en", codes: ["en", "de", "ru"],
  });
  assert.strictEqual(ru.infinitive, "");
});

test("a suffix is no synonym", () => {
  assert.deepStrictEqual(syn("-tional", "Constitutional"), []);
});

test("an infinitive named in one field, or in the tense field, still counts", () => {
  const line = (f1) => `${f1} | beheben | Erklärung dazu.`;
  assert.strictEqual(marked(line("subsanar"), "subsanar", "es", "", "infinitivo").infinitive, "subsanar");
  const it = parseMarkedWord({ meaningRaw: "sgranare | enthülsen | note", term: "sgranare", code: "it", thirdRaw: "", grammarRaw: "infinito", lang: "de", codes: ["de", "en", "it"] });
  assert.strictEqual(it.infinitive, "sgranare");
  const en = parseMarkedWord({ meaningRaw: "rejig | umstellen | note", term: "rejig", code: "en", thirdRaw: "", grammarRaw: "they | infinitive", lang: "de", codes: ["de", "en", "es"] });
  assert.strictEqual(en.infinitive, "rejig");
});

test("a native reader's rating is a fourth column, and only a rating is", () => {
  const [rated] = parseWords("caution | dépôt de garantie | somme versée au bailleur | most");
  assert.strictEqual(rated.note, "somme versée au bailleur");
  assert.strictEqual(rated.known, "most");
  const [loud] = parseWords("écaillée | qui se détache | peinture ; bâtiment | Few.");
  assert.strictEqual(loud.known, "few");
  /* The local model's note behind a semicolon, and the rating after it. */
  const [short] = parseWords("bleed | release trapped air; plumbing | some");
  assert.strictEqual(short.meaning, "release trapped air");
  assert.strictEqual(short.note, "plumbing");
  assert.strictEqual(short.known, "some");
  const [plain] = parseWords("caution | Kaution | Sicherheit beim Einzug");
  assert.strictEqual(plain.known, undefined);
});

test("in the reader's own language a term most native speakers know is dropped", async () => {
  /* The cloud model listed Reisebüro to a German reader of a German holiday
     story, and rated it itself as known to most. */
  const text = "Sie geht in ein Reisebüro. Die Versicherung verweist auf die Gewährleistung.";
  const answer = "Reisebüro | Geschäft für Reisen | vermittelt Reisen; Tourismus | most\nGewährleistung | Haftung für Mängel | Pflicht, Fehler zu beheben; Recht | some";
  const llm = { chat: async () => answer };
  const own = await wordsFor(llm, { text, source: "de", languages: ["de", "en"], levels: {} });
  assert.deepStrictEqual(own.map((w) => w.text), ["Gewährleistung"]);
  /* Without a rating the item stays: the local model often leaves it out. */
  const unrated = { chat: async () => "Reisebüro | Geschäft für Reisen | vermittelt Reisen; Tourismus" };
  assert.deepStrictEqual((await wordsFor(unrated, { text, source: "de", languages: ["de", "en"], levels: {} })).map((w) => w.text), ["Reisebüro"]);
  /* A learner is never judged by what native speakers know. */
  const learner = await wordsFor(llm, { text, source: "de", languages: ["en", "de"], levels: { de: "C2" } });
  assert.deepStrictEqual(learner.map((w) => w.text), ["Reisebüro", "Gewährleistung"]);
});

test("half a sentence handed back as a term is no term", async () => {
  const { wordsFor } = await import("../../src/ask.js");
  const text = "Prima del reso, il prodotto sia integro; in caso contrario il rimborso potrebbe essere decurtato.";
  const llm = { chat: async () => "integro | unversehrt | Handel\nrimborso potrebbe essere decurtato | Rückerstattung könnte gekürzt werden | Finanzen\nin caso contrario | andernfalls | formell" };
  const list = await wordsFor(llm, { text, source: "it", languages: ["de", "en", "it"], levels: {} });
  assert.deepStrictEqual(list.map((w) => w.text), ["integro", "in caso contrario"]);
});

test("a line written as a table row or wrapped whole in brackets keeps its fields", () => {
  const row = marked("|rügen|anfechten|Juristendeutsch, formell|", "rügte", "de");
  assert.strictEqual(row.meaning, "anfechten");
  assert.strictEqual(row.note, "Juristendeutsch, formell");
  const wrapped = marked("<Zuständigkeit | Kompetenz | juristisch>", "Zuständigkeit", "de");
  assert.strictEqual(wrapped.meaning, "Kompetenz");
  assert.strictEqual(wrapped.note, "juristisch");
});

test("a field written as markup keeps its words and loses the tags", () => {
  /* Kept answers (run 136): every field opened as a tag, and the first
     tag's bracket left off — or taken off with the line's. */
  const opened = marked("base>adeguatamente | <meaning>angemessen, entsprechend | <note>Adverb im juristischen Kontext für ausreichende Begründung", "adeguatamente", "it");
  assert.strictEqual(opened.meaning, "angemessen, entsprechend");
  assert.strictEqual(opened.note, "Adverb im juristischen Kontext für ausreichende Begründung");
  const closed = marked("<base>adeguatamente</base> | <meaning>angemessen</meaning> | <note>Adverb im juristischen Kontext</note>", "adeguatamente", "it");
  assert.strictEqual(closed.meaning, "angemessen");
  assert.strictEqual(closed.note, "Adverb im juristischen Kontext");
  /* The cloud model's synonyms, each opened as a tag. */
  assert.deepStrictEqual(syn("<syn>papeles | <syn>escritos | <syn>expedientes", "documentos"), ["papeles", "escritos", "expedientes"]);
});

/* ---- a marked passage ---- */

import { isPassage, parsePassage, MAX_PHRASE_WORDS } from "../../src/parse/words.js";

test("a passage is counted off the selection: more than six words, and punctuation plays no part", () => {
  assert.strictEqual(MAX_PHRASE_WORDS, 6);
  /* Idioms of five and six words are expressions and keep their explanation. */
  assert.strictEqual(isPassage("kicked the can down the road"), false);
  assert.strictEqual(isPassage("deu com a língua nos dentes"), false);
  assert.strictEqual(isPassage("avant que la mairie ne se décide enfin"), true);
  assert.strictEqual(isPassage("قرر المنظمون إقامة الحفل في موعده المحدد"), true);
  /* A comma or a stop is as often a number, a title or an abbreviation. */
  for (const short of ["0.5 m", "Dr. Müller", "I, Robot", "z. B.", "usw. und so", "Obwohl sie kam, ging er"]) {
    assert.strictEqual(isPassage(short), false, short);
  }
});

test("a passage's answer is its translation, nothing else", () => {
  const row = parsePassage({
    translationRaw: "\"tat nichts, bis die Presse die Fotos veröffentlichte\"\n",
    term: "no hizo nada hasta que la prensa publicó las fotos",
    target: "de",
  });
  assert.strictEqual(row.passage, true);
  assert.strictEqual(row.meaning, "tat nichts, bis die Presse die Fotos veröffentlichte");
  assert.deepStrictEqual([row.infinitive, row.note, row.synonyms.length], ["", "", 0]);
  assert.strictEqual(parsePassage({ translationRaw: "  ", term: "x", target: "de" }), null);
});

test("a marked passage is asked one question with its text, not the four about a word", async () => {
  const asked = [];
  const llm = {
    async chat({ system, user }) {
      asked.push({ system, user });
      return "Gestern focht die Regierung das Abkommen an";
    },
  };
  const term = "Ayer el gobierno impugnó el acuerdo sin dudar";
  const row = await explainMarked(llm, {
    term,
    text: term + ".",
    source: "es",
    reader: "de",
    others: [{ code: "de", text: "Gestern focht die Regierung das Abkommen an." }, { code: "en", text: "Yesterday the government challenged the agreement." }],
  });
  assert.strictEqual(asked.length, 1);
  assert.ok(asked[0].user.startsWith("Text (Spanish): "), "the text goes with it");
  assert.ok(asked.some((call) => call.system.includes("German translation of the Passage")));
  assert.strictEqual(row.passage, true);
  assert.strictEqual(row.meaning, "Gestern focht die Regierung das Abkommen an");
});

test("a passage in the reader's own language is translated into the other panel's", async () => {
  const systems = [];
  const llm = { async chat({ system }) { systems.push(system); return "x | y"; } };
  await explainMarked(llm, {
    term: "Gestern focht die Regierung das Abkommen ohne Zögern an",
    text: "Gestern focht die Regierung das Abkommen ohne Zögern an.",
    source: "de",
    reader: "de",
    others: [{ code: "es", text: "Ayer el gobierno impugnó el acuerdo." }, { code: "en", text: "Yesterday." }],
  });
  assert.ok(systems.some((s) => s.includes("Spanish translation of the Passage")));
});

test("a pick of several words is shown translated whole, a verb form keeps its infinitive", () => {
  const whole = parseMarkedWord({
    meaningRaw: "write | schreiben | bezieht sich auf das Aufzeichnen von Text",
    term: "The label itself is not written", code: "en", thirdRaw: "", grammarRaw: "-",
    wholeRaw: "Die Beschriftung selbst wird nicht geschrieben", lang: "de", codes: ["en", "de", "es"],
  });
  assert.strictEqual(whole.meaning, "Die Beschriftung selbst wird nicht geschrieben");

  const form = parseMarkedWord({
    meaningRaw: "backen | backen | Zubereiten im Ofen",
    term: "hat gebacken", code: "de", thirdRaw: "", grammarRaw: "3. Person Singular | Perfekt",
    wholeRaw: "has baked", lang: "en", codes: ["de", "en", "es"],
  });
  assert.ok(form.infinitive, "still a verb");
  assert.strictEqual(form.meaning, "backen");
});

test("several words are also asked for a whole translation, one word is not", async () => {
  const systems = (term) => {
    const asked = [];
    const llm = { async chat({ system }) { asked.push(system); return "x | y | z"; } };
    return explainMarked(llm, { term, text: "The label itself is not written here.", source: "en", reader: "de", others: [] })
      .then(() => asked.filter((s) => s.includes("translation of the Passage")).length);
  };
  assert.strictEqual(await systems("The label itself is not written"), 1);
  assert.strictEqual(await systems("label"), 0);
});

test("one more example is one plain question, unchecked, a little warmer than the rest", async () => {
  /* author 2026-11-29, run 139. */
  const { addExample } = await import("../../src/ask.js");
  const asked = [];
  const found = await addExample({ async chat(call) {
    asked.push(call);
    return "EXAMPLE: Il tempo si rattoppò.\nTRANSLATION: Die Zeit wurde geflickt.";
  } }, { term: "rattoppare", source: "it", reader: "de", level: "C1", meaning: "flicken", examples: [] });
  assert.deepStrictEqual(found, { sentence: "Il tempo si rattoppò.", translation: "Die Zeit wurde geflickt." });
  assert.strictEqual(asked.length, 1, "no check");
  assert.ok(asked[0].temperature > 0.3 && asked[0].temperature < 0.8);
  assert.ok(!asked[0].think, "asked without thinking");
  /* In the reader's own language nothing is translated. */
  const own = await addExample({ async chat() { return "EXAMPLE: Ich flicke die Hose.\nTRANSLATION: Ich flicke die Hose gerade."; } },
    { term: "flicken", source: "de", reader: "de", level: "C1", examples: [] });
  assert.strictEqual(own.translation, "");
});

test("an example in the reader's language with the term dropped in is asked again, once", async () => {
  /* author 2026-11-22: "Es war reine locura, so viel Geld auszugeben." */
  const { addExample } = await import("../../src/ask.js");
  const writes = [];
  const llm = (answers) => ({ async chat(call) {
    writes.push(call.user);
    return answers[writes.length - 1] || answers[answers.length - 1];
  } });
  const ask = { term: "la locura", source: "es", reader: "de", level: "B1", meaning: "der Wahnsinn", examples: [] };
  const found = await addExample(llm([
    "EXAMPLE: Es war reine locura, so viel Geld auszugeben.\nTRANSLATION: Es war reiner Wahnsinn, so viel Geld auszugeben.",
    "EXAMPLE: Fue una locura enamorarse tan rápido.\nTRANSLATION: Es war Wahnsinn, sich so schnell zu verlieben.",
  ]), ask);
  assert.strictEqual(found.sentence, "Fue una locura enamorarse tan rápido.");
  assert.match(writes[1], /- Es war reine locura/, "told the one set aside");
  assert.match(writes[1], /^Meaning: der Wahnsinn$/m, "still the same meaning");
  writes.length = 0;
  assert.strictEqual(await addExample(llm(["EXAMPLE: Es war reine locura, so viel Geld auszugeben.\nTRANSLATION: Es war reiner Wahnsinn, so viel Geld auszugeben."]), ask), null);
  assert.strictEqual(writes.length, 2);
});

test("a phrasal verb picked whole keeps its own base form", () => {
  /* English writes a phrasal verb's citation form exactly as the text has it,
     so field 1 repeating "hold off" is the right answer — and the trimming,
     which exists to cut a subject named along with the verb, left "off". */
  const marked = parseMarkedWord({
    meaningRaw: "hold off | abwarten, aufschieben | bedeutet, etwas bewusst hinauszuzögern",
    grammarRaw: "infinitive | infinitive",
    term: "hold off", code: "en", lang: "de", codes: ["en", "de"],
  });
  assert.strictEqual(marked.infinitive, "hold off");
  assert.strictEqual(marked.person, "");
  assert.strictEqual(marked.tense, "infinitive");
});

test("a word class stands only as far as it is on the list and fits the word", () => {
  assert.deepStrictEqual(parseWordClass("noun | plural | feminine", { term: "las casas", code: "es" }),
    { kind: "noun", number: "plural", gender: "feminine" });
  assert.strictEqual(parseWordClass("noun | plural | masculine", { term: "días hábiles", code: "es" }), null,
    "two words with no function word among them are a phrase");
  assert.deepStrictEqual(parseWordClass("adjective | plural | masculine", { term: "minoritarios", code: "es" }),
    { kind: "adjective", number: "", gender: "" }, "number is shown on a noun and a pronoun");
  assert.strictEqual(parseWordClass("-", { term: "casa", code: "es" }), null, "a hyphen is no class");
  assert.strictEqual(parseWordClass("Substantiv | Singular | -", { term: "casa", code: "es" }), null, "only the English names");
  assert.strictEqual(parseWordClass("verb | - | -", { term: "come", code: "es" }), null, "a verb is the verb line's");
  assert.strictEqual(parseWordClass("noun | singular | -", { term: "tirar la toalla", code: "es" }), null, "not above two words");
  assert.deepStrictEqual(parseWordClass("noun | singular | neuter", { term: "house", code: "en" }),
    { kind: "noun", number: "singular", gender: "" }, "a gender the language does not have");
  assert.deepStrictEqual(parseWordClass("adverb | plural | feminine", { term: "rápidamente", code: "es" }),
    { kind: "adverb", number: "", gender: "" }, "number and gender only where the class has them");
});

test("a clicked word keeps its class unless it turned out to be a verb", () => {
  const noun = parseMarkedWord({
    meaningRaw: "hogar | Haushalt, Zuhause | Wohneinheit",
    term: "hogar", code: "es", thirdRaw: "", grammarRaw: "-",
    kindRaw: "noun | singular | masculine", lang: "de", codes: ["es", "de"],
  });
  assert.deepStrictEqual(noun.wordClass, { kind: "noun", number: "singular", gender: "masculine" });
  assert.strictEqual(noun.meaning, "Haushalt, Zuhause");
  const verb = parseMarkedWord({
    meaningRaw: "impugnar | anfechten | Rechtssprache",
    term: "impugnó", code: "es", thirdRaw: "", grammarRaw: "él/ella/usted | pretérito indefinido",
    kindRaw: "noun | singular | masculine", lang: "de", codes: ["es", "de"],
  });
  assert.strictEqual(verb.wordClass, null);
});

test("for a picked word the reader's language is said once more only when its note is asked again", async () => {
  /* On the first question the line cost the local model its base forms; it
     goes only into the second, asked because the note came back in the
     text's language — and never into the synonym question, which answers in
     the text's language. */
  const asked = [];
  const italian = "sgranare | desgranar | Verbo della vita contadina: separare i chicchi dal baccello.";
  const llm = {
    async chat({ system, user }) {
      asked.push({ system, user });
      return system.includes("<note>") ? italian : "";
    },
  };
  await explainMarked(llm, {
    term: "sgranare", text: "La nonna stava a sgranare i piselli.", source: "it", reader: "es", others: [], withoutSpot: true,
  });
  const meanings = asked.filter((call) => call.system.includes("<note>"));
  assert.strictEqual(meanings.length, 2);
  assert.ok(!meanings[0].user.includes("Write "), "not on the first question");
  assert.ok(meanings[1].user.endsWith("Write <meaning> and <note> in Spanish."));
  assert.ok(asked.filter((call) => !call.system.includes("<note>")).every((call) => !call.user.includes("Write ")));
});

test("a note in the text's language is asked again once, and the better answer kept", async () => {
  const italian = "sgranare | desgranar | Verbo della vita contadina: separare i chicchi dal baccello.";
  const spanish = "sgranare | desgranar | Verbo del campo: separar los granos de la vaina o de la mazorca.";
  const run = async (answers) => {
    let asked = 0;
    const temperatures = [];
    const llm = {
      async chat({ system, temperature }) {
        if (!system.includes("<note>")) return "";
        temperatures.push(temperature);
        return answers[Math.min(asked++, answers.length - 1)];
      },
    };
    const marked = await explainMarked(llm, {
      term: "sgranare",
      text: "La nonna stava a sgranare i piselli sull'uscio.",
      source: "it",
      reader: "es",
      others: [],
      withoutSpot: true,
    });
    return { asked, temperatures, note: marked?.note || "" };
  };
  const fixed = await run([italian, spanish]);
  assert.strictEqual(fixed.asked, 2);
  assert.ok(fixed.temperatures[1] > 0.5, "asked warmer the second time, or the same answer comes back");
  assert.ok(fixed.note.startsWith("Verbo del campo"));

  const right = await run([spanish]);
  assert.strictEqual(right.asked, 1, "a note in the reader's language is not asked again");

  const stubborn = await run([italian, italian]);
  assert.strictEqual(stubborn.asked, 2, "asked again once, not more");
  assert.ok(stubborn.note.startsWith("Verbo della"), "and the first answer stands");
});

/* Terms as the cloud model really wrote them for a Portuguese reader. */
const SLANG = "Raga stasera non ce la faccio, sono distrutto. Che sfiga.";
const RAGA = "Raga | pessoal | Forma coloquial de se dirigir aos amigos; gíria jovem";
const SFIGA = 'Che sfiga | che sfortuna | "Sfiga" è la cattiva sorte; registro colloquiale.';
const SFIGA_RIGHT = "Che sfiga | que azar | Expressão coloquial de lamento por má sorte; tom leve entre amigos.";

async function slangTerms(single, options = {}) {
  const lists = [];
  const alone = [];
  const llm = {
    async chat({ system, user, temperature }) {
      if (system.includes("<term> |")) return lists.push(user), [RAGA, SFIGA].join("\n");
      if (system.includes("<base> | <meaning> | <note>")) return alone.push({ user, temperature }), single;
      return "";
    },
  };
  const list = await wordsFor(llm, { text: SLANG, source: "it", languages: ["pt", "it"], levels: {}, ...options });
  return { lists, alone, list };
}

test("a term whose note is in the text's language is asked about alone, the others stay", async () => {
  const { lists, alone, list } = await slangTerms(SFIGA_RIGHT);
  assert.strictEqual(lists.length, 1, "the list itself is asked once");
  assert.ok(lists[0].endsWith("\nWrite <meaning> and <note> in Portuguese."));
  assert.strictEqual(alone.length, 1, "only the wrong one");
  assert.ok(alone[0].user.includes("Word: Che sfiga\n") && alone[0].user.endsWith("Write <meaning> and <note> in Portuguese."));
  assert.ok(alone[0].temperature > 0.5);
  assert.deepStrictEqual(list.map((word) => word.meaning), ["pessoal", "que azar"]);
  assert.ok(list[1].note.startsWith("Expressão"));
});

test("a term's second answer is taken only where its note is right", async () => {
  for (const single of [SFIGA, "Che sfiga | que azar | UNKNOWN", ""]) {
    const { alone, list } = await slangTerms(single);
    assert.strictEqual(alone.length, 1, "once, not more");
    assert.strictEqual(list[1].meaning, "che sfortuna");
    assert.ok(list[1].note.includes("cattiva sorte"), "better than none");
  }
});

test("the identifier tells a note's language before the word lists do", async () => {
  /* No word of either list in it: the word lists let it pass. */
  const note = "apertura di casa, spesso con porta";
  const identifier = { identify: async (text) => (text === note ? [["it", 0.93], ["pt", 0.02]] : [["pt", 0.98]]) };
  const ask = async (given) => {
    let alone = 0;
    const llm = {
      async chat({ system }) {
        if (system.includes("<term> |")) return `uscio | soglia | ${note}`;
        if (system.includes("<base> | <meaning> | <note>")) return alone++, "uscio | soleira | Limiar da porta; literário";
        return "";
      },
    };
    const [word] = await wordsFor(llm, { text: "La nonna stava sull'uscio.", source: "it", languages: ["pt", "it"], levels: {}, identifier: given });
    return { alone, meaning: word.meaning };
  };
  assert.deepStrictEqual(await ask(identifier), { alone: 1, meaning: "soleira" });
  assert.strictEqual((await ask({ identify: async () => [["it", 0.55]] })).alone, 0, "not sure is not wrong");
});

test("a text in the reader's own language names no language again", async () => {
  const asked = [];
  await wordsFor({ chat: async (request) => (asked.push(request), "NONE") }, { text: "Die Fristenlösung gilt.", source: "de", languages: ["de"], levels: {} });
  assert.ok(!asked[0].user.includes("Write "));
  assert.ok(!asked[0].system.includes("never in any third language"));
});

test("a term standing inside another one is dropped, the longer one stays", () => {
  const list = [
    { text: "URL", spot: "URL" },
    { text: "query", spot: "query" },
    { text: "start a query", spot: "start a query" },
  ];
  assert.deepStrictEqual(withoutNestedTerms(list).map((w) => w.text), ["URL", "start a query"]);
});

test("a nested term is found by its spot, and only as a word of its own", () => {
  const list = [
    { text: "tirar la toalla", spot: "tiramos la toalla" },
    { text: "toalla", spot: "toalla" },
    { text: "ensayo", spot: "ensayo" },
    { text: "en", spot: "en" },
    { text: "Ensayo", spot: "ensayo" },
  ];
  assert.deepStrictEqual(withoutNestedTerms(list).map((w) => w.text), ["tirar la toalla", "ensayo", "en"]);
});

test("a verb's synonyms are asked about its base form, with the text", async () => {
  /* The question goes out after the meaning answer rather than beside it,
     because the base form is what that answer brings. A conjugated word asked
     about itself comes back with conjugated synonyms whatever the rules say:
     run twenty-five. */
  const asked = [];
  const llm = {
    async chat({ system, user }) {
      asked.push({ system, user });
      if (system.includes("<note>")) return "lograr | erreichen | Verb der Erfolgssphäre.";
      if (system.includes("<person>")) return "él/ella/usted | pretérito indefinido";
      if (system.includes("Name synonyms")) return "conseguir | obtener | alcanzar";
      return "";
    },
  };
  const text = "El equipo logró terminar el trabajo antes de la fecha.";
  const marked = await explainMarked(llm, {
    term: "logró", text, source: "es", reader: "de", others: [], withoutSpot: true,
  });
  const synonyms = asked.filter((call) => call.system.includes("Name synonyms"));
  assert.strictEqual(synonyms.length, 1);
  assert.ok(synonyms[0].user.endsWith("Word: lograr"));
  assert.ok(synonyms[0].user.includes(text), "the sense still comes from this sentence");
  assert.deepStrictEqual(marked.synonyms, ["conseguir", "obtener", "alcanzar"]);
});

test("a verb form's meanings are asked once more of its base form, and taken from there", async () => {
  /* Asked of "firmada", both models answer with the participle however
     plainly rule 3 asks for an infinitive (run 147). */
  const asked = [];
  const llm = {
    async chat({ system, user }) {
      asked.push({ system, user });
      if (system.includes("<note>")) {
        return user.endsWith("Word: firmar")
          ? "firmar | unterschreiben, signieren | Mit seinem Namen bestätigen."
          : "firmar | signiert, unterschrieben | Digital mit einer Signatur versehen.";
      }
      if (system.includes("<person>")) return "participio | -";
      return "";
    },
  };
  const text = "La app está compilada y firmada, ya puedes probarla.";
  const marked = await explainMarked(llm, { term: "firmada", text, source: "es", reader: "de", others: [] });
  const meanings = asked.filter((call) => call.system.includes("<note>"));
  assert.strictEqual(meanings.length, 2);
  assert.ok(meanings[1].user.endsWith("Word: firmar"));
  assert.ok(meanings[1].user.includes(text), "the sense still comes from this sentence");
  assert.strictEqual(marked.infinitive, "firmar");
  assert.strictEqual(marked.meaning, "unterschreiben, signieren");
  assert.strictEqual(marked.note, "Digital mit einer Signatur versehen.", "the note stays the picked word's");
});

test("a word that is its own base form is asked its meaning once", async () => {
  const asked = [];
  const llm = {
    async chat({ system, user }) {
      asked.push({ system, user });
      if (system.includes("<note>")) return user.endsWith("tumbar") ? "tumbar | umwerfen | Etwas zu Boden bringen." : "hogar | Haushalt | Wohneinheit einer Familie.";
      if (system.includes("<person>")) return user.endsWith("tumbar") ? "infinitivo | -" : "-";
      return "";
    },
  };
  await explainMarked(llm, { term: "tumbar", text: "Quiere tumbar la puerta.", source: "es", reader: "de", others: [] });
  await explainMarked(llm, { term: "hogar", text: "Cada hogar recibe una factura.", source: "es", reader: "de", others: [] });
  assert.strictEqual(asked.filter((call) => call.system.includes("<note>")).length, 2);
});

test("the base form's meanings stand in for the picked form's, where they are there to take", () => {
  const first = "firmar | signiert | Digital versehen.";
  assert.strictEqual(withBaseMeanings(first, "firmar | unterschreiben | Mit dem Namen bestätigen."), "firmar | unterschreiben | Digital versehen.");
  assert.strictEqual(withBaseMeanings(first, ""), first);
  assert.strictEqual(withBaseMeanings(first, "firmar |  | Mit dem Namen bestätigen."), first);
  assert.strictEqual(withBaseMeanings(first, "firmar | unterschreiben | UNKNOWN"), first);
  assert.strictEqual(withBaseMeanings(first, "firmar | unterschreiben"), first);
  assert.ok(isOtherForm("firmar", "firmada"));
  assert.ok(!isOtherForm("Tumbar", "tumbar"));
  assert.ok(!isOtherForm("", "hogar"));
});

test("a word that is no verb is still asked about as the reader clicked it", async () => {
  const asked = [];
  const llm = {
    async chat({ system, user }) {
      asked.push({ system, user });
      if (system.includes("<note>")) return "hogar | Haushalt | Wohneinheit einer Familie.";
      if (system.includes("Name synonyms")) return "vivienda | casa";
      return "-";
    },
  };
  await explainMarked(llm, {
    term: "hogar", text: "Cada hogar recibe una factura.", source: "es", reader: "de", others: [], withoutSpot: true,
  });
  const synonyms = asked.filter((call) => call.system.includes("Name synonyms"));
  assert.ok(synonyms[0].user.endsWith("Word: hogar"));
});

test("a synonym that is only the base form again is the word itself", () => {
  const marked = parseMarkedWord({
    meaningRaw: "lograr | erreichen | Verb der Erfolgssphäre.",
    term: "logró", code: "es", thirdRaw: "lograr | conseguir | obtener",
    grammarRaw: "él/ella/usted | pretérito indefinido", lang: "de", codes: ["es", "de"],
  });
  assert.deepStrictEqual(marked.synonyms, ["conseguir", "obtener"]);
});

test("a looked-up term is the words themselves give or take a function word", () => {
  assert.ok(namesTheLookup("meter la pata", "meter la pata", "es"));
  assert.ok(namesTheLookup("alfombra", "la alfombra", "es"), "an article looked up along changes nothing");
  assert.ok(namesTheLookup("Zascandil", "zascandil", "es"));
  assert.ok(!namesTheLookup("metí la pata", "pata", "es"), "reaching into the sentence is a term of its own");
  assert.ok(!namesTheLookup("cuenta atrás", "cuenta atrás final", "es"), "and so is a piece of the words");
});

test("a lookup's term is asked its word class, for its head line", async () => {
  const asked = [];
  const llm = {
    async chat({ system }) {
      asked.push(system);
      return system.includes("WHAT COUNTS:") ? "zascandil | Wichtigtuer | jemand, der sich überall einmischt" : "noun";
    },
  };
  const list = await wordsFor(llm, { text: "zascandil", source: "es", languages: ["de", "es"], levels: {},
    lookup: { words: "zascandil", start: 0, end: 9 } });
  assert.deepStrictEqual(list.map((word) => word.text), ["zascandil"]);
  assert.strictEqual(asked.length, 3, "the term's question, the word class, and whether it is a verb form");
  assert.strictEqual(list[0].verb, undefined, "not a verb: the table's question answered no line for it");
});

test("a lookup keeps one term, the first the model named", async () => {
  const llm = { async chat({ system }) {
    return system.includes("WHAT COUNTS:")
      ? "zascandil | Wichtigtuer | jemand, der sich überall einmischt\nentrometido | neugierig | mischt sich ein"
      : "-";
  } };
  const list = await wordsFor(llm, { text: "Ese zascandil entrometido", source: "es", languages: ["de", "es"], levels: {},
    lookup: { words: "Ese zascandil entrometido", start: 0, end: 25 } });
  assert.deepStrictEqual(list.map((word) => word.text), ["zascandil"]);
});

test("in its sentence a lookup keeps an idiom of six words, and one the model wrote in its dictionary form", async () => {
  const answering = (term) => ({ async chat({ system }) { return system.includes("WHAT COUNTS:") ? term : "-"; } });
  const ask = (term, sentence, word) => wordsFor(answering(term), {
    text: sentence, source: sentence.startsWith("Il") ? "it" : "de", languages: ["pt", "it", "de"], levels: {},
    lookup: { words: word, start: sentence.indexOf(word), end: sentence.indexOf(word) + word.length },
  });
  const idiom = await ask("fa acqua da tutte le parti | desmoronar | falha em todos os aspetos",
    "Il progetto ormai fa acqua da tutte le parti.", "acqua");
  assert.deepStrictEqual(idiom.map((word) => word.text), ["fa acqua da tutte le parti"]);
  const base = await ask("Daumen drücken | torcer | desejar boa sorte",
    "Ich drücke dir morgen die Daumen für die Prüfung.", "Daumen");
  assert.deepStrictEqual(base.map((word) => [word.text, word.spot]), [["Daumen drücken", "drücke + Daumen"]], "found where its words stand");
  const beside = await ask("für die Prüfung | para o exame | avaliação",
    "Ich drücke dir morgen die Daumen für die Prüfung.", "Daumen");
  assert.deepStrictEqual(beside, []);
});

test("in its sentence a lookup keeps an expression whose words stand apart there, and nothing made up around the word", async () => {
  const answering = (term) => ({ async chat({ system }) { return system.includes("WHAT COUNTS:") ? term : "-"; } });
  const ask = (term, sentence, word, source = "de") => wordsFor(answering(term), {
    text: sentence, source, languages: ["en", source], levels: {},
    lookup: { words: word, start: sentence.indexOf(word), end: sentence.indexOf(word) + word.length },
  });
  const spots = (list) => list.map((word) => [word.text, word.spot]);
  const kraft = "Die neue Regelung tritt im Januar in Kraft.";
  assert.deepStrictEqual(spots(await ask("in Kraft treten | come into force | a law or rule becomes valid", kraft, "Kraft")),
    [["in Kraft treten", "in Kraft"]], "tritt is treten in another form");
  assert.deepStrictEqual(await ask("Kraft schöpfen | gather strength | to recover one's energy", kraft, "Kraft"), [],
    "no word of the sentence could be schöpfen");
  assert.deepStrictEqual(await ask("in Kraft setzen lassen | enact | to make a law valid", kraft, "Kraft"), [],
    "two words that are not there");
  const frage = "Viele Fachleute stellen die Ergebnisse der Studie in Frage.";
  assert.deepStrictEqual(spots(await ask("in Frage stellen | call into question | to doubt something", frage, "Frage")),
    [["in Frage stellen", "stellen + in Frage"]]);
  const ru = "Он не обратил на это никакого внимания.";
  assert.deepStrictEqual(spots(await ask("обратить внимание | pay attention | to notice something", ru, "внимания", "ru")),
    [["обратить внимание", "обратил + внимания"]], "the looked-up word stands in another case");
  /* Alone, the words are the text, and the term is held to them. */
  const alone = await wordsFor(answering("in Kraft treten | come into force | a law or rule becomes valid"), {
    text: "Kraft", source: "de", languages: ["en", "de"], levels: {}, lookup: { words: "Kraft", start: 0, end: 5 } });
  assert.deepStrictEqual(alone, []);
});

test("a lookup drops a term the model rates as known to most readers at this level", async () => {
  const answering = (term) => ({ async chat({ system }) { return system.includes("WHAT COUNTS:") ? term : "-"; } });
  const ask = (term) => wordsFor(answering(term), { text: "alfombra", source: "es", languages: ["en", "es"],
    levels: { es: "C1" }, lookup: { words: "alfombra", start: 0, end: 8 } });
  assert.deepStrictEqual(await ask("alfombra | carpet | a floor covering | most"), []);
  assert.deepStrictEqual((await ask("alfombra | carpet | a floor covering | some")).map((word) => word.text), ["alfombra"]);
});

test("a lookup drops the looked-up words named back with nothing to say", async () => {
  const llm = { async chat({ system }) { return system.includes("WHAT COUNTS:") ? "zascandil | Wichtigtuer |" : "-"; } };
  const list = await wordsFor(llm, { text: "zascandil", source: "es", languages: ["de", "es"], levels: {},
    lookup: { words: "zascandil", start: 0, end: 9 } });
  assert.deepStrictEqual(list, []);
});

/* The term question, the word class and the verb table's question, each
   answered as given. */
const lookingUp = (term, table, form = "él/ella/usted | presente", forms = "") => ({
  async chat({ system }) {
    if (system.includes("WHAT COUNTS:")) return term;
    if (system.startsWith("Pick the")) return table;
    if (system.includes("Name its person and tense")) return form;
    if (system.includes("You extract verb forms")) return forms;
    return "verb";
  },
});

test("a looked-up verb form is drawn as a verb: base form, person and tense in place of a class", async () => {
  const llm = lookingUp("indique | angeben | etwas schriftlich nennen; Verwaltungssprache",
    "se indique | indicar | angeben | él/ella/usted | subjuntivo presente", "-", "Envía\nse indique");
  const sentence = "Envía un documento donde se indique la tarea.";
  const list = await wordsFor(llm, { text: sentence, source: "es", languages: ["de", "es"], levels: { es: "A2" },
    lookup: { words: "indique", start: sentence.indexOf("indique"), end: sentence.indexOf("indique") + 7 } });
  assert.deepStrictEqual(list.map((word) => word.verb),
    [{ infinitive: "indicar", person: "él/ella/usted", tense: "subjuntivo presente" }]);
  assert.strictEqual(list[0].text, "se indique", "the whole form the sentence's verb forms name");
  assert.strictEqual(list[0].wordClass, undefined);
  assert.strictEqual(list[0].note, "etwas schriftlich nennen; Verwaltungssprache", "the term's own explanation");
});

test("a looked-up verb of the first weeks is no term from B1 up", async () => {
  const llm = lookingUp("fuimos | gehen | sich an einen Ort begeben", "fuimos | ir | gehen | nosotros | pretérito indefinido");
  const ask = (level) => wordsFor(llm, { text: "fuimos", source: "es", languages: ["de", "es"], levels: { es: level },
    lookup: { words: "fuimos", start: 0, end: 6 } });
  assert.deepStrictEqual(await ask("B1"), []);
  assert.deepStrictEqual((await ask("A2")).map((word) => word.verb?.infinitive), ["ir"], "a beginner is helped by it");
});

test("a looked-up noun gets no verb made up for it", async () => {
  /* The verb table's question, handed a noun, answers with a verb anyway:
     fehaciente → fehacer. The verb-form question says it is none. */
  const llm = lookingUp("fehaciente | beweiskräftig | als Beweis ausreichend",
    "fehaciente | fehacer | beweisen | él/ella/usted | presente", "-");
  const list = await wordsFor(llm, { text: "fehaciente", source: "es", languages: ["de", "es"], levels: { es: "C1" },
    lookup: { words: "fehaciente", start: 0, end: 10 } });
  assert.deepStrictEqual(list.map((word) => [word.text, word.verb]), [["fehaciente", undefined]]);
});

test("a looked-up word whose class is not a verb stays as it came, though it is also a verb form", async () => {
  /* escala is a noun and a form of escalar: the term's answer explains the
     noun, and the verb's meaning beside that note stood against it. */
  const llm = { async chat({ system }) {
    if (system.includes("WHAT COUNTS:")) return "escala | Zwischenstopp | bei Flügen ein planmäßiger Halt zum Umsteigen";
    if (system.startsWith("Pick the")) return "escala | escalar | steigen, klettern | él/ella/usted | presente";
    if (system.includes("Name its person and tense")) return "él/ella/usted | presente";
    return "noun | singular | feminine";
  } };
  const [word] = await wordsFor(llm, { text: "escala", source: "es", languages: ["de", "en", "es"], levels: { es: "B1" },
    lookup: { words: "escala", start: 0, end: 6 } });
  assert.deepStrictEqual([word.text, word.verb, word.meaning, word.wordClass?.kind], ["escala", undefined, "Zwischenstopp", "noun"]);
});

test("a looked-up verb form the class calls an adjective stays a verb", async () => {
  /* The local model called a plain past tense an adjective; an adjective
     that is a verb form is a participle, and that has its own rule. */
  const llm = lookingUp("beschwichtigte | beruhigte | den Ärger eines anderen mindern",
    "beschwichtigte | beschwichtigen | beruhigen | er/sie/es | Präteritum", "er/sie/es | Präteritum");
  const ask = (kind) => wordsFor({ async chat(request) {
    return request.system.includes("Name its word class") ? `${kind} | - | -` : llm.chat(request);
  } }, { text: "beschwichtigte", source: "de", languages: ["en", "de"], levels: { de: "B1" },
    lookup: { words: "beschwichtigte", start: 0, end: 14 } });
  assert.strictEqual((await ask("adjective"))[0].verb?.infinitive, "beschwichtigen");
  assert.strictEqual((await ask("noun"))[0].verb, undefined);
});

test("an idiom is never taken for a looked-up verb form, and costs no verb question", async () => {
  const asked = [];
  const llm = { async chat({ system }) {
    asked.push(system);
    if (system.includes("WHAT COUNTS:")) return "encher linguiça | Zeit schinden | mit leeren Worten füllen";
    if (system.includes("Name its person and tense")) return "ele/ela/você | presente";
    return "encher linguiça | encher | füllen | ele/ela/você | presente";
  } };
  const list = await wordsFor(llm, { text: "encher linguiça", source: "pt", languages: ["de", "pt"], levels: {},
    lookup: { words: "encher linguiça", start: 0, end: 15 } });
  assert.strictEqual(list[0].verb, undefined);
  assert.ok(!asked.some((system) => system.includes("Name its person and tense") || system.startsWith("Pick the")));
});

test("a looked-up verb says no person where its form has none", async () => {
  const llm = lookingUp("ressasser | grübeln | immer wieder durchdenken", "ressasser | ressasser | grübeln | infinitive | infinitif",
    "infinitive | infinitif");
  const [word] = await wordsFor(llm, { text: "ressasser", source: "fr", languages: ["de", "fr"], levels: { fr: "A2" },
    lookup: { words: "ressasser", start: 0, end: 9 } });
  assert.deepStrictEqual(word.verb, { infinitive: "ressasser", person: "", tense: "infinitif" });
});

test("a participle looked up by itself is no verb row, in its sentence it may be", async () => {
  const llm = lookingUp("tomada | Steckdose | Anschluss für Strom", "foi tomada | tomar | treffen | ele/ela/você | particípio",
    "participle | particípio", "foi tomada");
  const alone = await wordsFor(llm, { text: "tomada", source: "pt", languages: ["de", "pt"], levels: { pt: "A2" },
    lookup: { words: "tomada", start: 0, end: 6 } });
  assert.strictEqual(alone[0].verb, undefined, "alone it is the noun");
  const sentence = "A decisão foi tomada ontem.";
  const within = await wordsFor(llm, { text: sentence, source: "pt", languages: ["de", "pt"], levels: { pt: "A2" },
    lookup: { words: "tomada", start: 13, end: 19 } });
  assert.strictEqual(within[0].verb?.infinitive, "tomar");
  assert.strictEqual(within[0].verb.person, "", "a participle carries no person, whatever came with it");
});

test("in its sentence a looked-up verb is the whole form, its meaning the infinitive, its note about the verb", async () => {
  const sentence = "No pudo explicar cómo había llegado a dicho estado.";
  const llm = lookingUp("llegado | gekommen | Partizip von llegar; an einen Ort oder Zustand gelangen",
    "había llegado | llegar | ankommen, gelangen | él/ella/usted | pretérito pluscuamperfecto", "-", "pudo\nexplicar\nhabía llegado");
  const [word] = await wordsFor(llm, { text: sentence, source: "es", languages: ["de", "es"], levels: { es: "A2" },
    lookup: { words: "llegado", start: sentence.indexOf("llegado"), end: sentence.indexOf("llegado") + 7 } });
  assert.strictEqual(word.text, "había llegado", "the auxiliary with it, as the verb table has it");
  assert.strictEqual(word.meaning, "ankommen, gelangen", "infinitives, as on every verb row");
  assert.strictEqual(word.note, "an einen Ort oder Zustand gelangen", "the explanation, without naming the form");
  assert.deepStrictEqual(word.verb, { infinitive: "llegar", person: "él/ella/usted", tense: "pretérito pluscuamperfecto" });
});

test("a participle standing as an adjective in its sentence stays a term", async () => {
  const sentence = "El escritor estaba muy angustiado.";
  const llm = lookingUp("angustiado | verzweifelt | in großer seelischer Not", "angustiado | angustiar | ängstigen | él/ella/usted | participio",
    "él/ella/usted | participio", "estaba");
  const [word] = await wordsFor(llm, { text: sentence, source: "es", languages: ["de", "es"], levels: { es: "B1" },
    lookup: { words: "angustiado", start: sentence.indexOf("angustiado"), end: sentence.indexOf("angustiado") + 10 } });
  assert.deepStrictEqual([word.text, word.verb, word.meaning], ["angustiado", undefined, "verzweifelt"]);
});

test("a note opening with the form and its base form loses the opening, in every language's words", () => {
  assert.strictEqual(withoutFormOpening("Form von inducir: jemanden zu etwas bringen; gehoben", "inducir", "es"),
    "jemanden zu etwas bringen; gehoben");
  assert.strictEqual(withoutFormOpening("Partizip von „ridurre“; kleiner machen", "ridurre", "it"), "kleiner machen");
  assert.strictEqual(withoutFormOpening("Participio de pedir; solicitar algo", "pedir", "es"), "solicitar algo");
  assert.strictEqual(withoutFormOpening("jemanden zu etwas bringen; gehoben", "inducir", "es"),
    "jemanden zu etwas bringen; gehoben", "nothing to take where the base form is not named");
  assert.strictEqual(withoutFormOpening("Eine lange Einleitung, die inducir erwähnt und noch weiter geht: Rest", "inducir", "es"),
    "Eine lange Einleitung, die inducir erwähnt und noch weiter geht: Rest", "only a short opening");
});

test("without a pack the identifier says whether a note is in the text's language", async () => {
  const turkish = "dönüşmek | превращаться | Bir şeyin başka bir şeye geçişini anlatan, değişim vurgulu fiil.";
  const russian = "dönüşmek | превращаться | Глагол о переходе одного в другое, с ударением на перемену.";
  const identifier = { identify: async (note) => (/[а-я]/i.test(note) ? [["ru", 0.99]] : [["tr", 0.99]]) };
  const run = async (answers, given) => {
    let asked = 0;
    const llm = {
      async chat({ system }) {
        if (!system.includes("<note>")) return "";
        return answers[Math.min(asked++, answers.length - 1)];
      },
    };
    const marked = await explainMarked(llm, {
      term: "dönüşmek", text: "Sokaklar göle dönmüştü.", source: "tr", reader: "ru", others: [], withoutSpot: true, identifier: given,
    });
    return { asked, note: marked?.note || "" };
  };
  const fixed = await run([turkish, russian], identifier);
  assert.strictEqual(fixed.asked, 2);
  assert.ok(fixed.note.startsWith("Глагол"));
  assert.strictEqual((await run([russian], identifier)).asked, 1);
  assert.strictEqual((await run([turkish, russian], null)).asked, 1, "nobody to ask: the note stands");
  const unsure = { identify: async () => [["tr", 0.6]] };
  assert.strictEqual((await run([turkish, russian], unsure)).asked, 1, "not sure is not wrong");
});

test("words the reader said they know are named to the model and never come back as terms", async () => {
  const { withWord, emptyMemory, formsIn } = await import("../../src/memory.js");
  const text = "El inquilino entregó la fianza y firmó el contrato de arrendamiento.";
  const answer = "fianza | Kaution | Geld als Sicherheit; Mietrecht\ncontrato de arrendamiento | Mietvertrag | Vertrag über eine Miete; Recht\nla Fianza | Kaution | Sicherheit; Recht";
  const asked = [];
  const llm = { chat: async (request) => (asked.push(request), answer) };
  const ask = (known) => wordsFor(llm, { text, source: "es", languages: ["de", "es"], levels: {}, known });
  /* Nothing known: the question is the one it always was. */
  const plain = await ask(null);
  assert.deepStrictEqual(plain.map((w) => w.text), ["la Fianza", "contrato de arrendamiento"]);
  const before = asked[0];
  let memory = withWord(emptyMemory(), { language: "es", word: "la fianza", now: 1 });
  memory = withWord(memory, { language: "es", word: "desahucio", now: 2 });
  asked.length = 0;
  const list = await ask(formsIn(memory, "es"));
  assert.deepStrictEqual(list.map((w) => w.text), ["contrato de arrendamiento"]);
  /* Only the known word the text holds is named, and the rule stands with it. */
  assert.match(asked[0].user, /\nKnown: fianza\n/);
  assert.match(asked[0].system, /given as "Known"/);
  /* Known words the text does not hold change nothing at all. */
  asked.length = 0;
  await ask(formsIn(withWord(emptyMemory(), { language: "es", word: "desahucio", now: 2 }), "es"));
  assert.deepStrictEqual(asked[0], before);
  /* A word looked up is a word asked about, known or not. */
  asked.length = 0;
  await wordsFor({ chat: async (request) => (asked.push(request), "fianza | Kaution | Geld als Sicherheit | few") },
    { text: "fianza", source: "es", languages: ["de", "es"], levels: {}, known: formsIn(memory, "es"),
      lookup: { words: "fianza", start: 0, end: 6 } });
  assert.doesNotMatch(asked[0].user, /Known:/);
});

test("a known word met in a new form is found by its base form, from Apple's tagger or the headword named with its class", async () => {
  const { withCard, emptyMemory, formsIn, LEARNING } = await import("../../src/memory.js");
  const memory = withCard(emptyMemory(), { language: "es", word: "sucio", card: { meaning: "schmutzig" }, now: 1 });
  const known = formsIn(memory, "es", LEARNING);
  const text = "La camisa sucia quedó en el lavadero junto al detergente.";
  const asked = [];
  const llm = { chat: async (request) => {
    asked.push(request);
    if (/Name its word class/.test(request.system)) return /Word: sucia/.test(request.user) ? "adjective | singular | - | sucio" : "noun | singular | masculine | lavadero";
    return "sucia | schmutzig | nicht sauber; Alltag\nlavadero | Waschküche | Raum zum Wäschewaschen; Haushalt";
  } };
  /* Without a tagger the model is not told, and the headword drops it after. */
  const plain = await wordsFor(llm, { text, source: "es", languages: ["de", "es"], levels: {}, known });
  assert.doesNotMatch(asked[0].user, /Known:/);
  assert.deepStrictEqual(plain.map((w) => [w.text, w.headword]), [["lavadero", "lavadero"]]);
  /* With the text in base forms the model is told beforehand. */
  asked.length = 0;
  const based = { text: "el camisa sucio quedar en el lavadero junto a el detergente", of: (term) => (term === "sucia" ? "sucio" : "") };
  const told = await wordsFor(llm, { text, source: "es", languages: ["de", "es"], levels: {}, known, based });
  assert.match(asked[0].user, /\nKnown: sucio\n/);
  assert.deepStrictEqual(told.map((w) => w.text), ["lavadero"]);
});

test("a memory hook is a sound-alike and a picture; its own translation is no sound-alike", async () => {
  const { memoryHook } = await import("../../src/ask.js");
  const said = (answer) => ({ chat: async () => answer });
  assert.deepStrictEqual(await memoryHook(said("HOOK: Exit | Du rennst zum Exit-Schild, draußen jubeln alle: Erfolg!"), { term: "el éxito", source: "es", reader: "de", meaning: "der Erfolg" }),
    { cue: "Exit", picture: "Du rennst zum Exit-Schild, draußen jubeln alle: Erfolg!" });
  assert.strictEqual(await memoryHook(said("HOOK: Erfolg | Ein Erfolg."), { term: "el éxito", source: "es", reader: "de", meaning: "der Erfolg; Erfolg" }), null);
  assert.strictEqual(await memoryHook(said("nothing here"), { term: "x", source: "es", reader: "de", meaning: "y" }), null);
});

test("the headword beside the word class: letters only, no article, none for an adverb", async () => {
  const { dictionaryFormIn } = await import("../../src/parse/words.js");
  assert.strictEqual(dictionaryFormIn("adjective | singular | - | sucio", { term: "sucia", code: "es" }), "sucio");
  assert.strictEqual(dictionaryFormIn("noun | plural | neuter | das Haus", { term: "Häuser", code: "de" }), "Haus");
  assert.strictEqual(dictionaryFormIn("noun | singular | masculine | -", { term: "Haus", code: "de" }), "");
  assert.strictEqual(dictionaryFormIn("noun | singular | masculine", { term: "Haus", code: "de" }), "");
  assert.strictEqual(dictionaryFormIn("adverb | - | - | considerable", { term: "considerably", code: "en" }), "");
  assert.strictEqual(dictionaryFormIn("noun | plural | - | a long made-up phrase", { term: "mice", code: "en" }), "");
});

test("an answer about the article in front of the word is no answer about the word", async () => {
  const { dictionaryFormIn, parseWordClass } = await import("../../src/parse/words.js");
  const term = { term: "El surgimiento", code: "es" };
  assert.strictEqual(parseWordClass("article | singular | - | el", term), null);
  assert.strictEqual(dictionaryFormIn("article | singular | - | el", term), "");
  assert.strictEqual(dictionaryFormIn("noun | singular | masculine | el", term), "");
  assert.deepStrictEqual(parseWordClass("noun | singular | masculine | surgimiento", term), { kind: "noun", number: "singular", gender: "masculine" });
  assert.strictEqual(dictionaryFormIn("noun | plural | masculine | oso", { term: "los osos", code: "es" }), "oso");
  assert.strictEqual(parseWordClass("article | singular | - | el", { term: "el", code: "es" }).kind, "article");
});

test("a phrase's base form keeps its words: an expression whole, nothing cut to one word, no vowel signs the text did not have", async () => {
  const { baseFormIn } = await import("../../src/parse/words.js");
  assert.strictEqual(baseFormIn("estar de vuelta", { term: "estoy de vuelta", code: "es" }), "estar de vuelta");
  assert.strictEqual(baseFormIn("comer", { term: "comí una manzana", code: "es" }), "");
  assert.strictEqual(baseFormIn("Verhandlung", { term: "zähen Verhandlungen", code: "de" }), "");
  assert.strictEqual(baseFormIn("to give up", { term: "gave up", code: "en" }), "give up");
  assert.strictEqual(baseFormIn("أَخَذَ بِعَيْنِ الِاعْتِبَارِ", { term: "أخذ بعين الاعتبار", code: "ar" }), "أخذ بعين الاعتبار");
  /* A card's word written in several forms comes back as one. */
  assert.strictEqual(baseFormIn("el profesor", { term: "el profesor / la profesora", code: "es", inText: false }), "profesor");
  assert.strictEqual(baseFormIn("cómo", { term: "cómo", code: "es", inText: false }), "cómo");
});

test("a term of several words gets its base form from a question of its own", async () => {
  const asked = [];
  const llm = { chat: async (request) => {
    asked.push(request.system.split("\n")[0]);
    if (/headword a Spanish dictionary/.test(request.system)) return "estar de vuelta";
    return "estoy de vuelta | wieder da | zurückgekehrt; Alltag";
  } };
  const list = await wordsFor(llm, { text: "Por fin estoy de vuelta en casa.", source: "es", languages: ["de", "es"], levels: {} });
  assert.deepStrictEqual(list.map((w) => [w.text, w.headword]), [["estoy de vuelta", "estar de vuelta"]]);
  const { cardBaseForm } = await import("../../src/ask.js");
  assert.strictEqual(await cardBaseForm({ chat: async () => "Lehrer" }, { word: "der/die Lehrer/in", source: "de" }), "Lehrer");
});

test("a card's word given with the particle its dictionary writes before a verb keeps it in its base form", async () => {
  /* "to bail" came back "bail", and the card was the noun's (run 136). */
  const { cardBaseForm } = await import("../../src/ask.js");
  const answering = (answer) => ({ chat: async () => answer });
  assert.strictEqual(await cardBaseForm(answering("bail"), { word: "to bail", source: "en" }), "to bail");
  assert.strictEqual(await cardBaseForm(answering("to bail"), { word: "to bail", source: "en" }), "to bail");
  assert.strictEqual(await cardBaseForm(answering("bail out"), { word: "to bailed out", source: "en" }), "to bail out");
  assert.strictEqual(await cardBaseForm(answering("bail"), { word: "bailed", source: "en" }), "bail", "none where the word had none");
  /* A phrase that only opens with the particle's spelling keeps it too. */
  assert.strictEqual(await cardBaseForm(answering("to and fro"), { word: "to and fro", source: "en" }), "to and fro");
  assert.strictEqual(await cardBaseForm(answering("sich beeilen"), { word: "sich beeilen", source: "de" }), "sich beeilen");
});

/* A card's base form takes articles, or a person's two forms, only where
   the card's meanings are nouns too (author 2026-11-19): "ingenua" with
   "naiv" stays an adjective. */
test("a card's headword is held against its meanings: an adjective that can name a person gets no pair", async () => {
  const { cardHeadwordBeside } = await import("../../src/ask.js");
  const answers = { ingenuo: "el ingenuo / la ingenua", naiv: "naiv", profesor: "el profesor / la profesora", Lehrer: "der Lehrer / die Lehrerin" };
  const llm = { chat: async (request) => answers[request.user.trim()] ?? request.user };
  assert.strictEqual(await cardHeadwordBeside(llm, { word: "ingenuo", source: "es", meaning: "naiv", meaningLanguage: "de" }), "ingenuo");
  assert.strictEqual(await cardHeadwordBeside(llm, { word: "profesor", source: "es", meaning: "Lehrer", meaningLanguage: "de" }), "el profesor / la profesora");
  /* A meaning that tells nothing, or none: the headword stands (run 115). */
  assert.strictEqual(await cardHeadwordBeside(llm, { word: "profesor", source: "es", meaning: "teacher", meaningLanguage: "en" }), "el profesor / la profesora");
  assert.strictEqual(await cardHeadwordBeside(llm, { word: "profesor", source: "es" }), "el profesor / la profesora");
});

test("a meaning that has its article, two with a stroke too, is a noun without asking", async () => {
  const { cardHeadwordBeside } = await import("../../src/ask.js");
  const asked = [];
  const llm = { chat: async (request) => { asked.push(request.user.trim()); return { profesor: "el profesor / la profesora", estudiante: "el/la estudiante" }[request.user.trim()] ?? request.user; } };
  assert.strictEqual(await cardHeadwordBeside(llm, { word: "profesor", source: "es", meaning: "der Professor / die Professorin", meaningLanguage: "de" }), "el profesor / la profesora");
  assert.strictEqual(await cardHeadwordBeside(llm, { word: "estudiante", source: "es", meaning: "der/die Studierende", meaningLanguage: "de" }), "el/la estudiante");
  assert.deepStrictEqual(asked, ["profesor", "estudiante"], "only the word was asked");
});

test("a card's base form comes with whether it is a noun, and nothing said is null (run 169)", async () => {
  const { cardBaseFormIn } = await import("../../src/parse/words.js");
  assert.deepStrictEqual(cardBaseFormIn("rubio | other", { term: "rubia", code: "es" }), { base: "rubio", noun: false });
  assert.deepStrictEqual(cardBaseFormIn("profesor | Noun.", { term: "profesora", code: "es" }), { base: "profesor", noun: true });
  assert.deepStrictEqual(cardBaseFormIn("<casa> | <noun>", { term: "casas", code: "es" }), { base: "casa", noun: true });
  assert.deepStrictEqual(cardBaseFormIn("casa", { term: "casas", code: "es" }), { base: "casa", noun: null });
  assert.deepStrictEqual(cardBaseFormIn("rubio | Adjective", { term: "rubia", code: "es" }), { base: "rubio", noun: false });
  assert.deepStrictEqual(cardBaseFormIn("casa | thing", { term: "casas", code: "es" }), { base: "casa", noun: null });
  assert.deepStrictEqual(cardBaseFormIn("a lo mejor | expression", { term: "a lo mejor", code: "es" }), { base: "a lo mejor", noun: false });
  assert.deepStrictEqual(cardBaseFormIn("же | particle", { term: "же", code: "ru" }), { base: "же", noun: false });
  assert.deepStrictEqual(cardBaseFormIn("часто | наречие", { term: "часто", code: "ru" }), { base: "часто", noun: null });
  assert.deepStrictEqual(cardBaseFormIn("la casa | noun", { term: "casas", code: "es" }), { base: "casa", noun: true });
});

test("a verb and a phrase among the terms keep their base form for the arrow, a noun only for the vocabulary (run 173)", async () => {
  const text = "Er stapfte durch die Kellerräume und gab klein bei.";
  const llm = {
    async chat({ system, user }) {
      if (system.includes("WHAT COUNTS:")) {
        return "stapfte | trudge | walk with heavy steps\nKellerräume | cellar | rooms below ground\ngab klein bei | back down | give in after resisting";
      }
      if (/Words: gab klein bei/.test(user)) return "klein beigeben";
      if (/Word: stapfte/.test(user)) return "verb | - | - | stapfen";
      if (/Word: Kellerräume/.test(user)) return "noun | plural | masculine | Kellerraum";
      return "-";
    },
  };
  const [verb, noun, phrase] = await wordsFor(llm, { text, source: "de", languages: ["en", "de"], levels: { de: "B2" } });
  assert.deepStrictEqual(verb.verb, { infinitive: "stapfen" });
  assert.strictEqual(noun.verb, undefined);
  assert.strictEqual(noun.phraseBase, undefined, "a noun's headword is not shown");
  assert.strictEqual(noun.headword, "Kellerraum", "but found by in the vocabulary");
  assert.strictEqual(phrase.phraseBase, "klein beigeben");
});

test("the terms' meaning is asked in the form a dictionary lists it", () => {
  const prompt = termsPrompt({ code: "es", name: "Spanish", languages: ["de", "es"], levels: { es: "B1" } });
  assert.match(prompt, /a verb in the infinitive, a noun in the singular, an adjective in its basic form/);
});
