import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DICTIONARY_FLOOR, IDENTIFIER_THRESHOLD, MIN_WORDS, agreedForeign, asConfigured, chosenLanguage, detectByModel, detectByStopwords, detectLanguage, keepsChosenLanguage, ownWhereAnotherIsNamed, readIdentified, sentenceInChosen } from "../../src/detect.js";
import { readLeader, readShares } from "../../src/platform/translation.js";
import { SUPPORTED, lettersInScriptOf } from "../../src/languages/index.js";
import { detectPrompt } from "../../src/prompts/detect.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const corpus = JSON.parse(fs.readFileSync(path.join(here, "..", "corpus.json"), "utf8"));

const labelled = [];
for (const set of Object.keys(corpus)) {
  for (const entry of corpus[set]) {
    if (entry.lang) labelled.push({ id: set + "/" + entry.id, lang: entry.lang, text: entry.text });
  }
}

/* What a user running German, English and Spanish would have configured. */
const CONFIGURED = ["de", "en", "es"];

test("across the whole corpus it is never wrong", () => {
  const wrong = [];
  for (const t of labelled) {
    const got = detectByStopwords(t.text, CONFIGURED);
    if (got && got !== t.lang) wrong.push(`${t.id}: is ${t.lang}, read as ${got}`);
  }
  assert.deepStrictEqual(wrong, []);
});

test("a language that is not configured is handed on", () => {
  /* French, Italian and Portuguese share too many function words with
     Spanish. That is what they sit in the stopword lists for — not to be
     chosen, but to be recognized and then refused. */
  const foreign = labelled.filter((t) => !CONFIGURED.includes(t.lang));
  assert.ok(foreign.length >= 4, `the corpus holds such texts: ${foreign.length}`);
  for (const t of foreign) {
    assert.strictEqual(detectByStopwords(t.text, CONFIGURED), "", `${t.id} (${t.lang}) was decided`);
  }
});

test("the same text is decided once the language is configured", () => {
  const french = labelled.find((t) => t.lang === "fr");
  assert.ok(french, "the corpus holds a French text");
  assert.strictEqual(detectByStopwords(french.text, ["de", "en", "fr"]), "fr");
});

/* Counted over the texts it can judge at all: a single word carries no
   function words, and short input is answered elsewhere. */
test("it decides enough texts to be worth having", () => {
  const long = labelled.filter((t) =>
    CONFIGURED.includes(t.lang) && (t.text.match(/\S+/g) || []).length >= MIN_WORDS);
  const decided = long.filter((t) => detectByStopwords(t.text, CONFIGURED)).length;
  const share = decided / long.length;
  assert.ok(share > 0.5, `coverage only ${(share * 100).toFixed(0)}% of ${long.length}`);
});

/* Where the app used to be wrong: a language it does not offer hits a few
   function words of one it does — Czech reads Portuguese on se, do, a and
   pro — and the whole page was then built for the wrong language. The corpus
   carries 26 such texts, in Latin, Cyrillic, Greek and three other scripts,
   including the two that were reported. */
test("a language the app does not offer is never named", () => {
  const foreign = corpus.unsupported || [];
  assert.ok(foreign.length >= 20, `the corpus holds such texts: ${foreign.length}`);
  const named = foreign
    .map((t) => ({ id: t.id, got: detectByStopwords(t.text, SUPPORTED) }))
    .filter((t) => t.got);
  assert.deepStrictEqual(named, []);
});

test("short input goes on to the model, where statistics do not help", () => {
  assert.strictEqual(detectByStopwords("soslayable", CONFIGURED), "");
  assert.strictEqual(detectByStopwords("echar de menos", CONFIGURED), "");
  assert.strictEqual(detectByStopwords("Fernweh", CONFIGURED), "");
  assert.strictEqual(detectByStopwords("", CONFIGURED), "");
});

test("a non-Latin script yields words rather than nothing", () => {
  /* Splitting on [^a-z0-9] would see an empty text here. */
  const ru = "Он сказал, что все уже было готово, и мы не стали ждать его ответа.";
  assert.strictEqual(detectByStopwords(ru, ["de", "en", "ru"]), "ru");
  assert.strictEqual(detectByStopwords(ru, CONFIGURED), "", "not configured, so no answer");
});

test("a supported language the user did not configure is still recognised", async () => {
  /* The text takes a panel of its own, so detection may not be limited to the
     configured languages — a Spanish text with the default German/English
     setup came out as English otherwise. */
  const es = "Los totales del número de hablantes globales generalmente no son confiables.";
  const found = await detectLanguage(es, {
    languages: ["de", "en"],
    reader: "de",
    translation: null,
    llm: null,
  });
  assert.strictEqual(found.code, "es");
});

test("a supported language answered by its name is still that language", async () => {
  /* Measured: "Kummerspeck" came back as "Deutsch" and "sgranare" as
     "Italienisch" — the name the prompt asks for with an unsupported language.
     Read as unsupported, a German word got a German panel beside it. */
  for (const [answer, code] of [["Deutsch", "de"], ["Italienisch.", "it"], ["Italian", "it"], ["español", "es"]]) {
    const found = await detectLanguage("xx", {
      languages: ["de", "en", "es"],
      reader: "de",
      translation: null,
      llm: { chat: async () => answer },
    });
    assert.strictEqual(found.code, code, answer);
  }
  const other = await detectLanguage("xx", {
    languages: ["de", "en"], reader: "de", translation: null, llm: { chat: async () => "Niederländisch" },
  });
  assert.deepStrictEqual(other, { code: "", name: "Niederländisch", tag: "nl", guesses: [], by: "model" });
});

test("French with no article in front of its nouns is not taken for Spanish", () => {
  const fr = "Merci pour ton aide, la réunion a été reportée à demain.";
  assert.notStrictEqual(detectByStopwords(fr, ["de", "en", "es", "fr"]), "es");
});

test("what the recognizer thought likeliest travels with the answer", async () => {
  const translation = {
    detect: async (text, candidates, preferred, report) => {
      report({ guesses: ["pt", "es", "ca"], unsure: "pt" });
      return "";
    },
  };
  const found = await detectLanguage("sobremesa", {
    languages: ["de", "es", "en"], reader: "de", translation, llm: { chat: async () => "pt" },
  });
  assert.strictEqual(found.code, "pt");
  assert.deepStrictEqual(found.guesses, ["pt", "es", "ca"]);
});

test("a language the reader chose keeps its code apart where the app has no pack for it", () => {
  assert.deepStrictEqual(chosenLanguage("es", "de"), { code: "es", name: "Spanisch" });
  assert.deepStrictEqual(chosenLanguage("fa", "de"), { code: "", iso: "fa", name: "Persisch" });
});

test("a chosen language goes on with an edited text unless the function words are sure of another", () => {
  const hungarian = "Szeged az ország déli részén fekszik, a Tisza partján, és sokan szeretik.";
  assert.ok(keepsChosenLanguage(hungarian, "hu"), "nothing to say about Hungarian: the choice holds");
  const english = "The committee had spent months reviewing the proposal, yet the final vote was postponed again.";
  assert.ok(!keepsChosenLanguage(english, "hu"), "replaced by an English text: it no longer holds");
  assert.ok(keepsChosenLanguage(english, "en"));
});

test("with no model to ask, the recognizer's own best reading is taken", async () => {
  /* A single word carries no function words and the recognizer is rarely
     sure enough of one. The model is the stage that decides it — and where
     there is none, or it cannot be reached, a guess translates and nothing
     does not. */
  const translation = {
    detect: async (text, candidates, preferred, report) => {
      report({ guesses: ["es", "pt"], unsure: "es" });
      return "";
    },
  };
  const asked = { languages: ["de", "es", "en"], reader: "de", translation };
  const without = await detectLanguage("quebranto", { ...asked, llm: null });
  assert.strictEqual(without.code, "es");
  const unreachable = await detectLanguage("quebranto", {
    ...asked,
    llm: { chat: async () => { throw new Error("connect ECONNREFUSED"); } },
  });
  assert.strictEqual(unreachable.code, "es");
  /* A model that answers still decides. */
  const answered = await detectLanguage("quebranto", { ...asked, llm: { chat: async () => "pt" } });
  assert.strictEqual(answered.code, "pt");
});

test("a recognizer that says nothing at all leaves the language unnamed", async () => {
  const silent = {
    detect: async (text, candidates, preferred, report) => {
      report({ guesses: [], unsure: "" });
      return "";
    },
  };
  const found = await detectLanguage("quebranto", {
    languages: ["de", "es", "en"], reader: "de", translation: silent, llm: null,
  });
  assert.strictEqual(found.code, "");
  await assert.rejects(detectLanguage("quebranto", {
    languages: ["de", "es", "en"], reader: "de", translation: silent,
    llm: { chat: async () => { throw new Error("connect ECONNREFUSED"); } },
  }));
});

test("a Chinese text with a few English words in it is not taken for English", () => {
  const text = "我们在会议上讨论了 the budget and the plan for the next year，大家都同意这个方案，但是还有很多细节需要进一步研究和确认。"
    + "经理说预算的问题比较复杂，因为今年的收入比去年少了很多，所以我们必须减少一些不太重要的开支，下周再开会讨论具体的办法。";
  assert.strictEqual(detectByStopwords(text, SUPPORTED), "");
});

test("the identifier decides only where it is sure, and of a language the app offers", () => {
  assert.deepStrictEqual(readIdentified([["it", 0.97], ["es", 0.02]]), { code: "it", foreign: false });
  assert.deepStrictEqual(readIdentified([["it", IDENTIFIER_THRESHOLD - 0.01], ["es", 0.1]]), { code: "", foreign: false });
  assert.deepStrictEqual(readIdentified([["fa", 0.99], ["ar", 0.01]]), { code: "", foreign: true, other: "fa" });
  for (const nothing of [[], null, undefined, [[]]]) {
    assert.deepStrictEqual(readIdentified(nothing), { code: "", foreign: false });
  }
});

test("a language the identifier is sure of is asked of nobody else", async () => {
  let asked = 0;
  const found = await detectLanguage("tramonto", {
    languages: ["de", "it"],
    reader: "de",
    identifier: { identify: async () => [["it", 0.99]] },
    translation: { detect: async () => { asked++; return "pt"; } },
    llm: { chat: async () => { asked++; return "pt"; } },
  });
  assert.deepStrictEqual(found, { code: "it", name: "Italienisch", guesses: [], by: "text" });
  assert.strictEqual(asked, 0);
});

test("a short input sure to be in a language the reader does not read goes on to the reader's", async () => {
  /* "cosa" is Spanish and Italian; the identifier is sure of Italian. */
  assert.deepStrictEqual(readIdentified([["it", 1]], { languages: ["de", "es", "en"], text: "cosa" }),
    { code: "", foreign: false, passed: "it" });
  assert.deepStrictEqual(readIdentified([["it", 1]], { languages: ["de", "it"], text: "cosa" }), { code: "it", foreign: false },
    "one of the reader's languages is taken");
  assert.deepStrictEqual(readIdentified([["it", 1]], { languages: ["de", "es"], text: "Che cosa fai stasera dopo cena?" }),
    { code: "it", foreign: false }, "a sentence is taken as before");
  const options = (llm, device = "") => ({
    languages: ["de", "es", "en"], reader: "de",
    identifier: { identify: async () => [["it", 1]] },
    translation: { detect: async () => device },
    llm,
  });
  const byModel = await detectLanguage("cosa", options({ chat: async () => "es" }));
  assert.strictEqual(byModel.code, "es");
  assert.strictEqual(byModel.by, "model");
  const byDevice = await detectLanguage("cosa", options(null, "es"));
  assert.strictEqual(byDevice.code, "es", "the recognizer weighs the reader's languages");
  const alone = await detectLanguage("cosa", options(null));
  assert.deepStrictEqual([alone.code, alone.by], ["it", "text"], "nobody else answering, the identifier's answer stands");
});

test("an identifier that is unsure, absent or failing leaves the question to the others", async () => {
  const device = { detect: async () => "pt" };
  for (const identifier of [
    { identify: async () => [["it", 0.6], ["pt", 0.3]] },
    { identify: async () => [] },
    { identify: async () => { throw new Error("absent"); } },
    null,
  ]) {
    const found = await detectLanguage("tramonto", { languages: ["de", "en"], reader: "de", identifier, translation: device, llm: null });
    assert.strictEqual(found.code, "pt");
    assert.strictEqual(found.by, "device");
  }
});

test("sure of a language the app does not offer, the identifier sends the text past the recognizer", async () => {
  /* Persian comes back from the recognizer as Arabic, sure of it. */
  const asked = {
    languages: ["de", "en"],
    reader: "de",
    identifier: { identify: async () => [["fa", 0.99]] },
    translation: {
      detect: async (text, candidates, preferred, report) => {
        report({ guesses: ["ar"], unsure: "ar" });
        return "ar";
      },
    },
  };
  const found = await detectLanguage("سلام", { ...asked, llm: { chat: async () => "Persisch" } });
  assert.deepStrictEqual(found, { code: "", name: "Persisch", tag: "fa", guesses: ["ar"], by: "model" });
  /* With no model to ask after it, what the identifier is sure of stands:
     the recognizer's neighbour would be translated as what it is not. */
  const alone = await detectLanguage("سلام", { ...asked, llm: null });
  assert.deepStrictEqual(alone, { code: "", name: "Persisch", tag: "fa", guesses: ["ar"], by: "text" });
  const unreachable = await detectLanguage("سلام", { ...asked, llm: { chat: async () => { throw new Error("offline"); } } });
  assert.strictEqual(unreachable.tag, "fa");
});

test("a language the app does not offer is named without the model where identifier and recognizer agree", async () => {
  assert.strictEqual(agreedForeign([["nl", 0.99]], { code: "nl", confidence: 0.4 }), "nl");
  assert.strictEqual(agreedForeign([["nl", 0.48]], { code: "nl", confidence: 1 }), "nl");
  /* Neither sure: a German word comes back Dutch from both. */
  assert.strictEqual(agreedForeign([["nl", 0.27]], { code: "nl", confidence: 0.47 }), "");
  assert.strictEqual(agreedForeign([["be", 0.99]], { code: "ru", confidence: 0.99 }), "");
  assert.strictEqual(agreedForeign([["es", 0.5]], { code: "es", confidence: 0.95 }), "", "one of the eight is not this rule's");
  assert.strictEqual(agreedForeign(null, null), "");
  assert.deepStrictEqual(readLeader("ca 0.795\nes 0.127"), { code: "ca", confidence: 0.795 });
  assert.deepStrictEqual(readLeader("zh-Hans 0.99\nja 0.01"), { code: "zh", confidence: 0.99 });
  assert.deepStrictEqual(readLeader(""), { code: "", confidence: 0 });

  let asked = 0;
  const setup = (top, lines) => ({
    languages: ["de", "en", "es"],
    reader: "de",
    identifier: { identify: async () => top },
    translation: {
      detect: async (text, candidates, preferred, report) => {
        report({ guesses: [], unsure: "", leader: readLeader(lines) });
        return "";
      },
    },
    llm: { chat: async () => { asked++; return "Portugiesisch"; } },
  });
  const found = await detectLanguage("lloret", setup([["ca", 0.96], ["ast", 0.01]], "ca 0.795\nes 0.127"));
  assert.deepStrictEqual(found, { code: "", name: "Katalanisch", tag: "ca", guesses: [], by: "text" });
  assert.strictEqual(asked, 0);
  /* Where they differ the model is asked as ever. */
  const differing = await detectLanguage("cykel", setup([["da", 0.9], ["cs", 0.07]], "sv 0.71\nda 0.18"));
  assert.strictEqual(differing.by, "model");
  assert.strictEqual(asked, 1);
});

test("a language the model names in words keeps its code where the platform knows the name", async () => {
  const asked = { languages: ["de", "es", "en"], reader: "de", translation: null };
  const found = await detectLanguage("lloret", { ...asked, llm: { chat: async () => "Katalanisch" } });
  assert.deepStrictEqual({ code: found.code, name: found.name, tag: found.tag }, { code: "", name: "Katalanisch", tag: "ca" });
  const english = await detectLanguage("fiets", { ...asked, llm: { chat: async () => "Dutch." } });
  assert.strictEqual(english.tag, "nl");
  const unheard = await detectLanguage("xx", { ...asked, llm: { chat: async () => "Klingonisch" } });
  assert.strictEqual(unheard.tag, undefined);
});

test("a text's letters are held against the script a language is written in", () => {
  assert.strictEqual(lettersInScriptOf("es", "逾期"), "none");
  assert.strictEqual(lettersInScriptOf("ja", "可決"), "all");
  assert.strictEqual(lettersInScriptOf("ja", "ヘトヘト"), "all");
  assert.strictEqual(lettersInScriptOf("ko", "눈치"), "all");
  assert.strictEqual(lettersInScriptOf("fa", "تعارف"), "all");
  assert.strictEqual(lettersInScriptOf("hi", "जुगाड़"), "all");
  assert.strictEqual(lettersInScriptOf("de", "Über 可"), "some");
  assert.strictEqual(lettersInScriptOf("de", "1984 !"), "");
  assert.strictEqual(lettersInScriptOf("", "word"), "");
});

test("the identifier is not believed about a language none of whose script the text holds", () => {
  assert.deepStrictEqual(readIdentified([["es", 0.99]], { text: "逾期" }), { code: "", foreign: false });
  assert.deepStrictEqual(readIdentified([["es", 0.99]], { text: "plazo vencido" }), { code: "es", foreign: false });
});

test("a language without a pack that the reader set is named by the identifier like one of the eight", async () => {
  const languages = ["de", "nl"];
  assert.deepStrictEqual(readIdentified([["nl", 0.99]], { languages, text: "Het regent." }),
    { code: "", foreign: true, other: "nl", own: true });
  assert.deepStrictEqual(readIdentified([["nl", 0.99]], { languages: ["de", "es"], text: "Het regent." }),
    { code: "", foreign: true, other: "nl" });
  let asked = 0;
  const llm = { chat: async () => { asked += 1; return "nl"; } };
  const found = await detectLanguage("Het had de hele nacht geregend.", {
    languages, reader: "de", translation: null, llm, identifier: { identify: async () => [["nl", 0.99]] },
  });
  assert.strictEqual(found.code, "nl");
  assert.strictEqual(found.name, "Niederländisch");
  assert.strictEqual(found.by, "text");
  assert.strictEqual(asked, 0, "nobody else is asked");
});

test("a text named as a language the reader set takes that language, whoever named it", () => {
  const languages = ["de", "nl", "es"];
  assert.strictEqual(asConfigured({ code: "", name: "Niederländisch", tag: "nl" }, languages).code, "nl");
  assert.strictEqual(asConfigured({ code: "", iso: "nl", name: "Niederländisch" }, languages).code, "nl");
  assert.strictEqual(asConfigured({ code: "", name: "Dänisch", tag: "da" }, languages).code, "");
  assert.strictEqual(asConfigured({ code: "es", name: "Spanisch" }, languages).code, "es");
  /* Never the reader's own language by this way: it has a pack and a code. */
  assert.strictEqual(asConfigured({ code: "", tag: "de" }, languages).code, "");
});

test("a text named as a further learned language without a pack takes it too, so its terms get cards", () => {
  /* Jonas, 2026-12-21: Dutch as his fourth language, and the terms of a
     Dutch text had no card, no voice and no eye. */
  assert.strictEqual(asConfigured({ code: "", iso: "nl", name: "Niederländisch" }, ["de", "fr", "it"], ["nl"]).code, "nl");
  assert.strictEqual(asConfigured({ code: "", tag: "nl" }, ["de", "fr", "it"], ["nl"]).code, "nl");
  assert.strictEqual(asConfigured({ code: "", iso: "da" }, ["de", "fr", "it"], ["nl"]).code, "");
});

test("the model is offered the reader's language without a pack, and its code is an answer", async () => {
  const prompt = detectPrompt({ languages: ["de", "nl"], reader: "de" });
  assert.ok(prompt.includes("nl (Dutch)"));
  assert.ok(prompt.includes("a correct word or phrase in German, Dutch"));
  assert.strictEqual(detectPrompt({ languages: ["de", "es"], reader: "de" }).includes("Dutch)"), false);
  const answer = (said, languages) => detectByModel("gezellig", { languages, reader: "de", llm: { chat: async () => said } });
  assert.deepStrictEqual(await answer("nl", ["de", "nl"]), { code: "", name: "Niederländisch", tag: "nl" });
  assert.strictEqual((await answer("nl", ["de", "es"])).tag, undefined, "no answer for a reader who did not set it");
});

test("a looked-up word named as some third language goes to the reader's own without a pack", () => {
  const japanese = { languages: ["de", "ja"], reader: "de" };
  const taken = ownWhereAnotherIsNamed({ code: "", name: "Chinesisch", tag: "zh", by: "model" }, "可決", japanese);
  assert.strictEqual(taken.code, "ja");
  assert.strictEqual(taken.name, "Japanisch");
  const dutch = { languages: ["en", "nl"], reader: "en" };
  assert.strictEqual(ownWhereAnotherIsNamed({ code: "", name: "Danish", tag: "da" }, "opdagen", dutch).code, "nl");
  assert.strictEqual(ownWhereAnotherIsNamed({ code: "", name: "" }, "eline sağlık", { languages: ["de", "tr"], reader: "de" }).code, "tr");
  /* One of the eight stands, and so does a sentence, another script and a
     reader with nothing of the kind. */
  assert.strictEqual(ownWhereAnotherIsNamed({ code: "de", name: "German" }, "dringende", dutch).code, "de");
  assert.strictEqual(ownWhereAnotherIsNamed({ code: "", name: "Danish", tag: "da" }, "Jeg har ikke tid i dag", dutch).code, "");
  assert.strictEqual(ownWhereAnotherIsNamed({ code: "", name: "Chinese", tag: "zh" }, "可決", dutch).code, "");
  assert.strictEqual(ownWhereAnotherIsNamed({ code: "", name: "Danish", tag: "da" }, "opdagen", { languages: ["en", "es"], reader: "en" }).code, "");
  /* Two such languages: the one named stays where it is one of them. */
  const both = { languages: ["en", "zh", "ja"], reader: "en" };
  assert.strictEqual(ownWhereAnotherIsNamed({ code: "", name: "Japanese", tag: "ja" }, "可決", both).code, "");
});

test("a corrected language keeps the sentence the word came with", () => {
  const sentence = { text: "La empresa cerró ayer.", start: 3, end: 10, code: "it", detected: { code: "it" } };
  assert.deepStrictEqual(sentenceInChosen(sentence, "es", false), { ...sentence, code: "es" },
    "named in the sentence's language: the sentence takes the reader's language too");
  const apart = { text: "Please encender the light.", start: 7, end: 15, code: "en", detected: { code: "es" } };
  assert.strictEqual(sentenceInChosen(apart, "pt", true), apart, "a word apart from its sentence leaves it as it was");
  assert.strictEqual(sentenceInChosen(sentence, "fa", false).code, "", "a language without a pack names no code");
  assert.strictEqual(sentenceInChosen(null, "es", false), null);
});

test("the recognizer's weight for every language it names", () => {
  assert.deepStrictEqual(readShares("pt 0.600\nes 0.280\nzh-Hans 0.010"), { pt: 0.6, es: 0.28, zh: 0.01 });
  assert.deepStrictEqual(readShares(""), {});
});

test("a word or three only one learned language knows is theirs before the model is asked", async () => {
  let asked = 0;
  const llm = { chat: async () => { asked++; return "pt"; } };
  const speller = (known) => ({
    check: async (words, languages) => Object.fromEntries(words.map((word) => [word,
      Object.fromEntries(languages.map((code) => [code, { there: true, known: known.includes(code) }]))])),
  });
  /* Apple: Portuguese 0.60, Spanish 0.15 — not enough for its own rule. */
  const device = (answer) => ({
    detect: async (text, candidates, preferred, report) => { report({ guesses: [], unsure: "", leader: null, shares: readShares(answer) }); return ""; },
  });
  const options = (extra) => ({ languages: ["de", "es", "en"], reader: "de", identifier: null, llm, ...extra });
  const found = await detectLanguage("sobremesa", options({ translation: device("pt 0.60\nes 0.15"), speller: speller(["es", "pt"]) }));
  assert.deepStrictEqual([found.code, found.by, asked], ["es", "text", 0]);
  const faint = await detectLanguage("sobremesa", options({ translation: device(`pt 0.90\nes ${DICTIONARY_FLOOR / 2}`), speller: speller(["es"]) }));
  assert.deepStrictEqual([faint.code, faint.by], ["pt", "model"], "Apple gives Spanish next to nothing: the model decides");
  const both = await detectLanguage("fiesta", options({ translation: device("es 0.50\nen 0.30"), speller: speller(["es", "en"]) }));
  assert.strictEqual(both.by, "model", "two learned languages know it");
  const windows = await detectLanguage("sobremesa", options({ translation: { detect: async () => "" }, speller: speller(["es"]) }));
  assert.strictEqual(windows.by, "model", "no recognizer, no dictionary step");
  const alone = await detectLanguage("sobremesa", options({ llm: null, translation: device("pt 0.60\nes 0.15"), speller: speller(["es"]) }));
  assert.deepStrictEqual([alone.code, alone.by], ["es", "text"], "without a model it stands in for Apple's guess");
  const sentence = await detectLanguage("La sobremesa duró horas y nadie quería irse a casa todavía", options({ translation: device("pt 0.60\nes 0.15"), speller: speller(["es"]) }));
  assert.strictEqual(sentence.by, "model", "a sentence is not asked of the dictionaries");
});
