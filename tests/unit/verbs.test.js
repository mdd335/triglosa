import test from "node:test";
import assert from "node:assert";
import { parseVerbForms, parseVerbTable, knownPerson, selectVerbForms, withoutVerbs, meaningWordCount, grammarOf } from "../../src/parse/verbs.js";
import { annotateVerbs } from "../../src/ask.js";
import { languagePack } from "../../src/languages/index.js";

const es = languagePack("es").verbs;
const hard = (form) => es.difficulty(form);

/* Absolute scores are deliberately absent: the weights are adjusting screws.
   What is tested is what should hold — which form outweighs which. */

test("a periphrastic form outweighs a plain present tense", () => {
  assert.ok(hard("puede extrapolar") > hard("experimentan"));
});

test("a diphthongized stem counts, a regular one does not", () => {
  /* The same verb would be ideal but does not exist — so two equally rare
     ones: adquirir and experimentar are both off the frequency list. */
  assert.ok(hard("adquiere") > hard("experimentan"));
});

test("the accent tells present and indefinido apart", () => {
  assert.ok(hard("habló") > hard("hablo"));
});

test("the ie in escribiendo is not a stem change", () => {
  /* The ending is cut before the stem check, otherwise every gerund of an
     -ir verb would count as irregular. */
  assert.ok(hard("escribiendo") < hard("escribió"));
});

test("a present tense in -ara does not pass as subjuntivo", () => {
  assert.ok(hard("declara") < hard("declaró"));
  assert.strictEqual(hard("separan"), hard("separa"));
  /* The i-forms stay recognizable as subjuntivo, those are unambiguous. */
  assert.ok(hard("escribiera") > hard("escribe"));
});

test("an attached pronoun counts, an accidental word ending does not", () => {
  assert.ok(hard("transformarlos") > hard("transformar"));
  assert.ok(hard("cuéntame") > hard("cuenta"));
  assert.strictEqual(hard("sale"), hard("salen"));
});

test("a strong preterite weighs heavily despite its missing ending", () => {
  assert.ok(hard("puso") > hard("pone"));
  assert.ok(hard("dijo") > hard("dice"));
});

test("the silent u in quedado is not a stem change", () => {
  assert.ok(hard("quedan") < hard("quieren"));
  assert.strictEqual(hard("llegue"), hard("llega"));
});

test("a rare verb outweighs a common one in the same form", () => {
  assert.ok(hard("extrapolan") > hard("hablan"));
  assert.ok(hard("adquiere") > hard("vuelve"));
});

test("frequency recognizes the irregular stems too", () => {
  /* pued/pud belong to poder just as pod does — without them the hard form
     of all things would slip past the list. */
  assert.ok(es.isCommon("pod"));
  for (const f of ["puede", "pudo", "podrá", "dijo", "hizo", "tuvieron", "vuelve", "cuéntame"]) {
    assert.ok(es.isCommon(f), f);
  }
  for (const f of ["extrapolar", "adquiere", "experimentan", "sustituyen"]) {
    assert.ok(!es.isCommon(f), f);
  }
});

test("in a multipart form the last word decides", () => {
  /* puede is common, extrapolar is not — the verb carrying the meaning is
     the one that is weighed. */
  assert.ok(hard("puede extrapolar") > hard("puede hablar"));
});

test("the selection takes the hardest and returns them in text order", () => {
  const forms = ["habla", "puede extrapolar", "adquiere", "escribió", "sustituyeron"];
  assert.deepStrictEqual(selectVerbForms(forms, 3, "es"), [
    "puede extrapolar",
    "adquiere",
    "sustituyeron",
  ]);
});

test("a tie leaves the earlier form in front", () => {
  assert.deepStrictEqual(selectVerbForms(["hablan", "llevan", "toman"], 2, "es"), [
    "hablan",
    "llevan",
  ]);
});

test("a language without a verb model ranks by what every pack carries", () => {
  const forms = ["parle", "aurait pu discuter", "vient"];
  assert.deepStrictEqual(selectVerbForms(forms, 2, "fr"), ["parle", "aurait pu discuter"]);
  /* A long text: the verbs of the first weeks and the short forms give way
     to the ones further down, in the text's order. */
  const long = ["pulled", "went", "to get", "stayed", "wanted", "to see", "come", "took", "began", "to make",
    "hurried", "seemed", "worried", "decided", "not to be", "appeared", "had burned", "had turned"];
  assert.deepStrictEqual(selectVerbForms(long, 10, "en"),
    ["pulled", "stayed", "wanted", "hurried", "seemed", "worried", "decided", "appeared", "had burned", "had turned"]);
  assert.deepStrictEqual(selectVerbForms(["ficámos", "ficámos", "amolava"], 2, "pt"), ["ficámos", "amolava"],
    "a form found twice is one candidate");
  /* Ten or fewer all go, as they stand. */
  assert.deepStrictEqual(selectVerbForms(long.slice(0, 10), 10, "en"), long.slice(0, 10));
});

test("only forms standing in the text survive", () => {
  /* The model hands back the infinitive instead of the conjugated form —
     and what is not in the text cannot be highlighted later. */
  const text = "El modelo adquiere el rendimiento que experimentan los grandes.";
  const raw = "adquiere\nexperimentan\nresponder\nHere are the verbs I found in your text, listed";
  assert.deepStrictEqual(parseVerbForms(raw, text, "es"), ["adquiere", "experimentan"]);
});

test("forms of to be are dropped where a language knows them", () => {
  const text = "El asunto es complejo y se trata de una época para disfrutar.";
  assert.deepStrictEqual(parseVerbForms("es\nse trata\ndisfrutar", text, "es"), [
    "se trata",
    "disfrutar",
  ]);
});

test("a sentence of nothing but copulas still gets its rows", () => {
  const text = "El asunto es complejo y hay tiempo.";
  assert.deepStrictEqual(parseVerbForms("es\nhay", text, "es"), ["es", "hay"]);
});

test("a language without a verb model keeps its copulas", () => {
  const text = "Le sujet est complexe et il y a du temps.";
  assert.deepStrictEqual(parseVerbForms("est", text, "fr"), ["est"]);
});

test("the annotated table needs a base form in field two", () => {
  /* The conjugation link and the Anki entry are built from it, so "ser
     (implícito)" or a bare dash is unusable. */
  const raw = [
    "adquiere | adquirir | erwirbt | 3. Sg. | Presente",
    "es | ser (implícito) | ist | 3. Sg. | Presente",
    "dijo | decir | sagte | 3. Sg. | Indefinido",
  ].join("\n");
  const rows = parseVerbTable(raw, "es");
  assert.deepStrictEqual(rows.map((r) => r.form), ["adquiere", "dijo"]);
  assert.strictEqual(rows[0].infinitive, "adquirir");
  assert.strictEqual(rows[0].meaning, "erwirbt");
  assert.strictEqual(rows[0].tense, "Presente");
});

test("without a pack to ask, any non-empty second field passes", () => {
  const rows = parseVerbTable("idzie | iść | geht | 3. Sg. | Presens", "pl");
  assert.deepStrictEqual(rows.map((r) => r.infinitive), ["iść"]);
});

test("a word coinciding with a verb form is dropped, an expression stays", () => {
  const verbs = [{ form: "tiramos" }, { form: "habia exigido" }];
  const words = [
    { text: "exigido" },
    { text: "tiramos la toalla" },
    { text: "rendimiento" },
  ];
  assert.deepStrictEqual(withoutVerbs(words, verbs).map((w) => w.text), [
    "tiramos la toalla",
    "rendimiento",
  ]);
});

/* Three packs name their own infinitives; Arabic can name none, because its
   dictionaries list the third person of the perfect rather than an
   infinitive. What all eight carry is their function words, and a preposition
   is a verb in none of them — measured, exactly one row on the eight-language
   corpus, where "على" arrived as an Arabic base form and was drawn. */
test("a function word is not a base form in any language", () => {
  const table = parseVerbTable("غضّ | على | absehen | هو | ماضٍ\nرفع | رفع | einlegen | هو | ماضٍ", "ar");
  assert.deepStrictEqual(table.map((v) => v.infinitive), ["رفع"]);
  /* And nothing that is a verb falls with it. */
  assert.deepStrictEqual(
    parseVerbTable("a fait | faire | machen | il | passé composé", "fr").map((v) => v.infinitive),
    ["faire"],
  );
});

test("an auxiliary handed back apart from its participle is joined to it again", () => {
  /* Measured on the cloud model: "ha" and "aprobado" as two lines, and the
     table then explained "ha | haber | haben". */
  const es = "El Gobierno ha aprobado una prórroga, aunque amenazan con tumbarla.";
  assert.deepStrictEqual(parseVerbForms("ha\naprobado\namenazan", es, "es"), ["ha aprobado", "amenazan"]);
  const fr = "Le gouvernement a dégainé le budget, puis il est parti.";
  assert.deepStrictEqual(parseVerbForms("a\ndégainé\nest\nparti", fr, "fr"), ["a dégainé", "est parti"]);
  /* A comma between them is a boundary between two verbs. */
  const de = "Er kam, sah und siegte.";
  assert.deepStrictEqual(parseVerbForms("kam\nsah\nsiegte", de, "de"), ["kam", "sah", "siegte"]);
});

test("a row with no letters to it or no meaning is no verb", () => {
  const raw = "m | m |  |  | \nCan't | can | können | I | present simple";
  assert.deepStrictEqual(parseVerbTable(raw, "en").map((v) => v.form), ["Can't"]);
});

test("a person is one the pack names, never the subject of the sentence", () => {
  assert.strictEqual(knownPerson("El Gobierno", "es"), "");
  assert.strictEqual(knownPerson("ellos/ustedes", "es"), "ellos/ustedes");
  assert.strictEqual(knownPerson("elle", "fr"), "il/elle/on");
  assert.strictEqual(knownPerson("Infinitive", "de"), "infinitive");
  const raw = "ha aprobado | aprobar | genehmigen | El Gobierno | pretérito perfecto";
  assert.strictEqual(parseVerbTable(raw, "es")[0].person, "");
});

test("a term shortened by the model is still recognised as the verb its spot is", () => {
  const words = [{ text: "subsana", spot: "subsanar" }, { text: "días hábiles", spot: "días hábiles" }];
  assert.deepStrictEqual(withoutVerbs(words, [{ form: "subsanar" }]).map((w) => w.text), ["días hábiles"]);
});

test("a Russian noun is not taken for a verb's base form", () => {
  const raw = "ожидали | ожидать | expect | они | прошедшее время\nснижения | снижение | decline | он/она/оно | прошедшее время\nобязуется | обязываться | undertake | он/она/оно | настоящее время\nзабрёл | забрести | stray | он/она/оно | прошедшее время";
  assert.deepStrictEqual(parseVerbTable(raw, "ru").map((v) => v.form), ["ожидали", "обязуется", "забрёл"]);
});

test("a clitic is no form, and an auxiliary alone gives way to anything else", () => {
  const en = "I'm swamped at work and Tom's bailing on the trip.";
  assert.deepStrictEqual(parseVerbForms("m\nswamped\ns\nbailing", en, "en"), ["swamped", "bailing"]);
  /* The modal goes the same way as the auxiliary: what carries the meaning
     here is "erhoben werden", and a row for "kann" explains nothing. */
  const de = "Gegen den Bescheid kann Widerspruch erhoben werden. Er hat keine Wirkung.";
  assert.deepStrictEqual(parseVerbForms("kann\nerhoben werden\nhat", de, "de"), ["erhoben werden"]);
});

test("two rows of one verb in one sentence become one row", async () => {
  const text = "Die Koalition hat sich nach zähen Verhandlungen geeinigt; die Union kündigte an.";
  const llm = { chat: async () => [
    "hat sich | sich einigen | agree | er/sie/es | Perfekt",
    "geeinigt | sich einigen | agree |  | Partizip II",
    "kündigte | ankündigen | announce | er/sie/es | Präteritum",
  ].join("\n") };
  const rows = await annotateVerbs(llm, { text, source: "de", reader: "en", forms: ["hat sich", "geeinigt", "kündigte"] });
  assert.deepStrictEqual(rows.map((r) => r.form), ["hat + sich + geeinigt", "kündigte"]);
});

/* ---- the verbs of the first weeks ---- */

import { withoutBasicVerbs } from "../../src/parse/verbs.js";
import { SUPPORTED, bareInfinitive, caseAsGiven, citationForm, leadAsGiven, markedAsGiven, particledAlike, wordSet } from "../../src/languages/index.js";

const row = (form, infinitive) => ({ form, infinitive, meaning: "x", person: "", tense: "" });

test("every language names the verbs of its first weeks", () => {
  for (const code of SUPPORTED) {
    assert.ok(wordSet(code, "basicVerbs").size >= 10, code);
  }
});

test("a basic verb is left out from B1 up and kept below it", () => {
  const rows = [row("was", "be"), row("had", "have"), row("pondered", "ponder")];
  assert.deepStrictEqual(withoutBasicVerbs(rows, "en", { level: "B1" }).map((r) => r.infinitive), ["ponder"]);
  assert.deepStrictEqual(withoutBasicVerbs(rows, "en", { level: "C2" }).map((r) => r.infinitive), ["ponder"]);
  assert.deepStrictEqual(withoutBasicVerbs(rows, "en", { level: "A2" }).length, 3);
  /* No level set means the default, which is B1. */
  assert.deepStrictEqual(withoutBasicVerbs(rows, "en", {}).map((r) => r.infinitive), ["ponder"]);
});

test("in the reader's own language a basic verb is always left out", () => {
  const rows = [row("hatte", "haben"), row("erwog", "erwägen")];
  assert.deepStrictEqual(withoutBasicVerbs(rows, "de", { level: "A1", own: true }).map((r) => r.infinitive), ["erwägen"]);
});

test("a basic verb is found however its base form is written", () => {
  assert.strictEqual(withoutBasicVerbs([row("was", "to be")], "en", { level: "B2" }).length, 0);
  assert.strictEqual(withoutBasicVerbs([row("était", "etre")], "fr", { level: "B2" }).length, 0);
  assert.strictEqual(withoutBasicVerbs([row("قالت", "قال")], "ar", { level: "B2" }).length, 0);
  assert.strictEqual(withoutBasicVerbs([row("fue", "ir")], "es", { level: "B2" }).length, 0);
});

test("the annotation keeps the forms hard enough for the reader's level, the three of the highest", async () => {
  const llm = { chat: async () => [
    "habría ido | ir | gehen | yo | condicional compuesto",
    "dijo | decir | sagen | él/ella/usted | pretérito indefinido",
    "hubieran invitado | invitar | einladen | ellos/ustedes | subjuntivo pluscuamperfecto",
    "llegues | llegar | ankommen | tú | subjuntivo presente",
    "llega | llegar | ankommen | él/ella/usted | presente",
  ].join("\n") };
  const text = "Habría ido si me hubieran invitado, pero nadie me dijo nada; dime cuando llegues, si llega.";
  const forms = ["habría ido", "hubieran invitado", "dijo", "llegues", "llega"];
  const at = async (level) => (await annotateVerbs(llm, { text, source: "es", reader: "de", level, forms })).map((r) => r.form);
  assert.deepStrictEqual(await at("A2"), ["habría ido", "hubieran invitado", "dijo"], "below B1 the model's order");
  assert.deepStrictEqual(await at("B2"), ["habría ido", "hubieran invitado", "llegues"], "the highest levels, in the text's order");
  assert.deepStrictEqual(await at("C1"), ["habría ido", "hubieran invitado"], "a B1 form is too easy for C1");
  assert.deepStrictEqual(await at("C2"), [], "nothing past B2 in it");
  const { annotated } = await chooseVerbs(llm, { text, source: "es", reader: "de", level: "C2", forms });
  assert.strictEqual(annotated.length, 5, "all five kept");
  const { verbs } = await chooseVerbs(llm, { text, source: "es", reader: "de", level: "C1", forms });
  assert.deepStrictEqual(verbs.map((verb) => !!verb.below), [true, true], "two B2 forms at C1: rows by the level of grace only (ir is a basic verb, no level more)");
  const atB2 = (await chooseVerbs(llm, { text, source: "es", reader: "de", level: "B2", forms })).verbs;
  assert.deepStrictEqual(atB2.map((verb) => !!verb.below), [false, false, true], "llegues, a B1 form, is kept by grace at B2");
});

test("an English base form is shown with to, and looked up without it", () => {
  assert.strictEqual(citationForm("en", "ponder"), "to ponder");
  assert.strictEqual(citationForm("en", "to ponder"), "to ponder");
  assert.strictEqual(bareInfinitive("en", "to ponder"), "ponder");
  /* No other language of the eight writes a particle in front of it. */
  for (const code of SUPPORTED.filter((c) => c !== "en")) {
    assert.strictEqual(citationForm(code, "x"), "x", code);
  }
});

test("a card's word keeps a small word written before its base form, never an article", () => {
  /* "sich ausruhen" came back "ausruhen" six times of six (run 145). */
  assert.strictEqual(leadAsGiven("de", "sich ausruhen", "ausruhen"), "sich ausruhen");
  assert.strictEqual(leadAsGiven("de", "Sich ausruhen", "ausruhen"), "sich ausruhen");
  assert.strictEqual(leadAsGiven("de", "sich ausruhen", "sich ausruhen"), "sich ausruhen", "never twice");
  assert.strictEqual(leadAsGiven("de", "die Lehrerin", "Lehrer"), "Lehrer");
  assert.strictEqual(leadAsGiven("de", "der Hund", "Hund"), "Hund", "an article goes");
  assert.strictEqual(leadAsGiven("fr", "se reposer", "reposer"), "se reposer");
  assert.strictEqual(leadAsGiven("de", "sich ausgeruht", "ausruhen"), "ausruhen", "only where the rest is the base form");
  assert.strictEqual(leadAsGiven("de", "ausruhen", "ausruhen"), "ausruhen");
  assert.strictEqual(leadAsGiven("de", "sich ausruhen", ""), "");
});

test("a card's base form gains no capital its word was given without", () => {
  /* "prueba" came back "Prueba" from one cloud model (author 2026-12-06). */
  assert.strictEqual(caseAsGiven("es", "prueba", "Prueba"), "prueba");
  assert.strictEqual(caseAsGiven("fr", "maison", "Maison"), "maison");
  assert.strictEqual(caseAsGiven("es", "pruebas", "Prueba"), "Prueba", "another word keeps the model's case");
  assert.strictEqual(caseAsGiven("es", "Madrid", "Madrid"), "Madrid");
  assert.strictEqual(caseAsGiven("de", "haus", "Haus"), "Haus", "a language that capitalises its nouns takes the model's");
  assert.strictEqual(caseAsGiven("es", "prueba", ""), "");
});

test("a card's meanings take the particle alike where one has it", () => {
  /* "squander; to waste": the entry's line without it, the row's with it
     (run 144). */
  assert.deepStrictEqual(particledAlike("en", ["squander", "to waste"]), ["to squander", "to waste"]);
  assert.deepStrictEqual(particledAlike("en", ["to have", "to hold"]), ["to have", "to hold"]);
  assert.deepStrictEqual(particledAlike("en", ["live", "reside"]), ["live", "reside"], "none has it: none gets it");
  assert.deepStrictEqual(particledAlike("en", ["to walk", "a walk"]), ["to walk", "a walk"], "a noun keeps its article");
  assert.deepStrictEqual(particledAlike("en", ["To waste", "squander"]), ["To waste", "to squander"]);
  assert.deepStrictEqual(particledAlike("en", ["waste", "squander"], ["to waste"]), ["to waste", "to squander"], "one let go as the same still counts");
  for (const code of SUPPORTED.filter((c) => c !== "en")) {
    assert.deepStrictEqual(particledAlike(code, ["x", "to y"]), ["x", "to y"], code);
  }
});

test("a base form keeps the particle the word was given with, and gets none it was not", () => {
  /* "to bail" copied onto a card came back "bail", and the card was the
     noun's (run 136). */
  assert.strictEqual(markedAsGiven("en", "to bail", "bail"), "to bail");
  assert.strictEqual(markedAsGiven("en", "To bail", "bail"), "to bail");
  assert.strictEqual(markedAsGiven("en", "to bailed", "bail"), "to bail");
  assert.strictEqual(markedAsGiven("en", "to bail", "to bail"), "to bail", "never twice");
  assert.strictEqual(markedAsGiven("en", "bail", "bail"), "bail");
  assert.strictEqual(markedAsGiven("en", "to", "to"), "to", "the particle alone is no verb");
  assert.strictEqual(markedAsGiven("en", "to bail", ""), "");
  for (const code of SUPPORTED.filter((c) => c !== "en")) {
    assert.strictEqual(markedAsGiven(code, "to x", "x"), "x", code);
  }
});

test("two verbs side by side are two verbs, not one welded form", () => {
  /* Joining what stands next to each other is for a compound form — an
     auxiliary with its participle. Without that condition an English heading
     came back as one form, "Retry hover", which the annotation then made a
     base form out of: "to retry hover". */
  const en = "Retry hover photo with folded last section";
  assert.deepStrictEqual(parseVerbForms("Retry\nhover\nfolded", en, "en"),
    ["Retry", "hover", "folded"]);

  const es = "El Gobierno ha aprobado una prórroga de las ayudas.";
  assert.deepStrictEqual(parseVerbForms("ha\naprobado", es, "es"), ["ha aprobado"]);

  const de = "Die Koalition hat sich geeinigt und wird morgen abstimmen.";
  assert.deepStrictEqual(parseVerbForms("hat\ngeeinigt\nwird abstimmen", de, "de"), ["geeinigt", "wird + abstimmen"]);
});

test("a word used as a preposition is not a verb, in any of the eight", () => {
  /* Measured on a cloud model: "como general de división comandante militar
     de las Islas Canarias" holds no verb, and the table said
     "como | comer | essen | yo | presente". */
  const es = "como general de división comandante militar de las Islas Canarias";
  assert.deepStrictEqual(parseVerbForms("como", es, "es"), []);
  const fr = "Il travaille comme ingénieur depuis 2019.";
  assert.deepStrictEqual(parseVerbForms("comme\ntravaille", fr, "fr"), ["travaille"]);
});

test("a form and a tense saying the same word say it once", () => {
  const rows = parseVerbTable("hover | hover | schweben | infinitive | infinitive", "en");
  assert.deepStrictEqual(rows.map((v) => [v.person, v.tense]), [["", "infinitive"]]);
  /* And the same where the tense came back in the language of the text, so
     that the two fields are not even the same word: "infinitive · infinitivo". */
  const italian = parseVerbTable("decurtato | decurtare | kürzen | participle | participio", "it");
  assert.deepStrictEqual(italian.map((v) => [v.person, v.tense]), [["", "participio"]]);
  const kept = parseVerbTable("measures | measure | messen | he/she/it | present simple", "en");
  assert.deepStrictEqual(kept.map((v) => [v.person, v.tense]), [["he/she/it", "present simple"]]);
});

test("a verb form carries one word of meaning, its auxiliaries and pronouns aside", () => {
  assert.strictEqual(meaningWordCount("avons pris", "fr"), 1);
  assert.strictEqual(meaningWordCount("se indique", "es"), 1);
  assert.strictEqual(meaningWordCount("will appeal", "en"), 1);
  assert.strictEqual(meaningWordCount("будет выступать", "ru"), 1);
  assert.strictEqual(meaningWordCount("encher linguiça", "pt"), 2);
  assert.strictEqual(meaningWordCount("кот наплакал", "ru"), 2);
});

test("a form the pack lists as carrying no person shows none, in every section", () => {
  assert.deepStrictEqual(grammarOf("él/ella/usted", "participio", "es"), { person: "", tense: "participio" });
  assert.deepStrictEqual(grammarOf("er/sie/es", "Partizip II", "de"), { person: "", tense: "Partizip II" });
  assert.deepStrictEqual(grammarOf("él/ella/usted", "pretérito indefinido", "es"),
    { person: "él/ella/usted", tense: "pretérito indefinido" });
});

/* ---- compound forms the model hands back in pieces (author 2026-11-25) ---- */

test("a compound tense split into auxiliary and participle is one form again, whatever person of haber", () => {
  const text = "Te lo diré cuando hayas terminado los deberes, aunque ya lo habrás adivinado";
  assert.deepStrictEqual(parseVerbForms("diré\nhayas\nterminado\nhabrás\nadivinado", text, "es"),
    ["diré", "hayas terminado", "habrás adivinado"]);
  const it = "Se l'avessi saputo, sarei venuto.";
  assert.deepStrictEqual(parseVerbForms("avessi\nsaputo\nsarei\nvenuto", it, "it"), ["avessi saputo", "sarei venuto"]);
});

test("forms listed out of order are joined where they stand in the text", () => {
  const text = "Si hubiera sabido que llegarías tarde, no habría preparado la cena y me habría ido al cine.";
  assert.deepStrictEqual(parseVerbForms("hubiera sabido\nllegarías\nhabría\nhabría\npreparado\nido", text, "es"),
    ["hubiera sabido", "llegarías", "habría preparado", "habría ido"]);
});

test("two finite forms of one verb are never one row", async () => {
  const text = "Te lo diré cuando hayas terminado, aunque ya lo habrás adivinado";
  const llm = { chat: async () => [
    "hayas | haber | haben | tú | subjuntivo perfecto",
    "habrás | haber | haben | tú | futuro compuesto",
  ].join("\n") };
  const rows = await annotateVerbs(llm, { text, source: "es", reader: "de", level: "A1", forms: ["hayas", "habrás"] });
  assert.deepStrictEqual(rows.map((r) => r.form), ["hayas"]);
});

test("a term that is a verb form with its pronoun goes to the verbs; an expression around a verb stays", () => {
  const words = [{ text: "me habría ido" }, { text: "hubieran invitado" }, { text: "tiramos la toalla" }];
  const verbs = [{ form: "habría ido" }, { form: "hubieran invitado" }, { form: "tiramos" }];
  assert.deepStrictEqual(withoutVerbs(words, verbs, "es").map((w) => w.text), ["tiramos la toalla"]);
});

test("the Romance packs name their compound tenses", () => {
  const has = (code, name) => languagePack(code).grammar.tenses.includes(name);
  assert.ok(has("es", "futuro compuesto") && has("es", "subjuntivo pluscuamperfecto"));
  assert.ok(has("fr", "futur antérieur") && has("it", "condizionale passato") && has("pt", "conjuntivo futuro"));
});

test("an auxiliary behind an elided pronoun or negation joins its participle", () => {
  const text = "Elle s'était assoupie et crut que rien n'avait changé.";
  assert.deepStrictEqual(parseVerbForms("s'était\nassoupie\ncrut\nn'avait\nchangé", text, "fr"),
    ["s'était assoupie", "crut", "n'avait changé"]);
});

import { withoutInfinitives } from "../../src/parse/verbs.js";

test("an infinitive standing alone gets no row; a form built with one keeps its own", () => {
  const de = parseVerbTable([
    "abzuwägen | abwägen | weigh up | infinitive | Infinitiv",
    "wird entscheiden | entscheiden | decide | er/sie/es | Futur I",
    "erwogen | erwägen | consider | participle | Partizip II",
  ].join("\n"), "de");
  assert.deepStrictEqual(withoutInfinitives(de, "de").map((v) => v.form), ["wird entscheiden", "erwogen"]);
  const es = parseVerbTable("subsanar | subsanar | beheben | infinitive | infinitivo\nvoy a comer | comer | essen | yo | perífrasis de futuro", "es");
  assert.deepStrictEqual(withoutInfinitives(es, "es").map((v) => v.form), ["voy a comer"]);
  /* Without a tense the person field decides. */
  assert.deepStrictEqual(withoutInfinitives([{ form: "go", person: "infinitive", tense: "" }], "en"), []);
});

import { formLevel, isIrregular, withinLevel } from "../../src/parse/verbs.js";
import { chooseVerbs } from "../../src/ask.js";

test("every pack gives each of its tenses a level, and nothing else", () => {
  for (const code of ["de", "en", "fr", "it", "es", "pt", "ru", "ar"]) {
    const { tenses, tenseLevels } = languagePack(code).grammar;
    assert.deepStrictEqual(Object.keys(tenseLevels).sort(), [...tenses].sort(), code);
    for (const level of Object.values(tenseLevels)) assert.match(level, /^[ABC][12]$/, code);
  }
});

test("a form is irregular where no word of it carries its base form's stem", () => {
  const irregular = (code, form, infinitive) => isIrregular({ form, infinitive }, code);
  assert.ok(irregular("de", "ging", "gehen"));
  assert.ok(irregular("de", "verdross", "verdrießen"));
  assert.ok(irregular("es", "tuvo", "tener"));
  assert.ok(irregular("es", "había hecho", "hacer"));
  assert.ok(irregular("en", "went", "to go"));
  assert.ok(!irregular("de", "machte", "machen"));
  assert.ok(!irregular("de", "hat gemacht", "machen"));
  assert.ok(!irregular("de", "stellte + vor", "vorstellen"));
  assert.ok(!irregular("es", "comieron", "comer"));
  assert.ok(!irregular("fr", "se soit excusé", "s'excuser"));
  assert.ok(!irregular("de", "fertiggestellt haben", "fertigstellen"));
  assert.ok(irregular("de", "sprach", "sprechen"));
  assert.ok(irregular("de", "schwoll", "schwellen"));
  assert.ok(!irregular("de", "kündigte", "ankündigen"), "a separable prefix the form leaves off");
  assert.ok(irregular("de", "bekam", "bekommen"));
  assert.ok(!irregular("es", "se marchó", "marcharse"));
  assert.ok(!irregular("en", "walked", "to walk"));
  assert.ok(!irregular("ar", "يذهب", "ذهب"), "Arabic is built around roots: never irregular by spelling");
});

test("a reader past A2 gets the forms at most one level below theirs", () => {
  const row = (form, infinitive, tense) => ({ form, infinitive, tense });
  const rows = [
    row("verdross", "verdrießen", "Präteritum"),
    row("ging", "gehen", "Präteritum"),
    row("machte", "machen", "Präteritum"),
    row("sagt", "sagen", "Präsens"),
    row("hätte", "haben", "Konjunktiv II"),
    row("seien", "sein", "Konjunktiv I"),
    row("wurscht", "wurschteln", "kein Name"),
  ];
  const forms = (level) => withinLevel(rows, "de", { level }).map((r) => r.form);
  assert.deepStrictEqual(forms("A2"), rows.map((r) => r.form), "A1 and A2 keep every row");
  assert.deepStrictEqual(forms("B1"), ["verdross", "ging", "machte", "hätte", "seien"], "no present for B1; a tense the pack does not know goes");
  assert.deepStrictEqual(forms("B2"), ["verdross", "ging", "machte", "hätte", "seien"], "a B1 form one level below the reader still shown");
  assert.deepStrictEqual(forms("C1"), ["verdross", "seien"], "an irregular form of a basic verb gets no level more");
  assert.deepStrictEqual(forms("C2"), []);
  assert.strictEqual(formLevel(row("verdross", "verdrießen", "präteritum"), "de"), 3, "the tense is matched without case");
});
