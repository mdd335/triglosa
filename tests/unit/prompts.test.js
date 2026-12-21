import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { shownInput, wordsPrompt } from "../../src/prompts/words.js";
import {
  abbreviationPrompt,
  baseFormPrompt,
  meaningPrompt,
  synonymPrompt,
  tenseNames,
  personNames,
  verbFormPrompt,
  wordClassPrompt,
} from "../../src/prompts/marked.js";
import { findVerbsPrompt, pickVerbsPrompt } from "../../src/prompts/verbs.js";
import { alternativesInput, alternativesPrompt, readerSpelling } from "../../src/prompts/translation.js";
import { detectPrompt } from "../../src/prompts/detect.js";
import { headwordPrompt } from "../../src/prompts/card.js";
import { SUPPORTED, languagePack } from "../../src/languages/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
/* The settings several of these prompts are asked with. */
const SETUP = {
  languages: ["de", "en", "es"],
  levels: { en: "C1", es: "B2" },
};

/* ---- the question about the difficult words ----

   Not the prompt character for character against a fixture, but the
   contract a measurement settled on — 18 texts in seven languages against
   five models, twice over: chiefly the two things the calibrated prompt got
   wrong and the one it got right. */

test("the question names both languages and the reader's level in the text's", () => {
  const text = wordsPrompt({ code: "fr", languages: ["de", "fr"], levels: { fr: "A2" } });
  assert.ok(text.includes("a German reader understand a French text"));
  assert.ok(text.includes("read French at level A2 on the CEFR scale"));
  assert.ok(text.includes("Judge difficulty against level A2"));
  /* An English reader, not a English reader. */
  const english = wordsPrompt({ code: "ru", languages: ["en", "ru"], levels: { ru: "C1" } });
  assert.ok(english.includes("an English reader understand a Russian text"));
});

test("an everyday word is an item for a beginner and for nobody else", () => {
  const everyday = "an everyday word that translation renders plainly is never an item";
  assert.ok(!wordsPrompt({ code: "fr", languages: ["de", "fr"], levels: { fr: "A2" } }).includes(everyday));
  assert.ok(wordsPrompt({ code: "fr", languages: ["de", "fr"], levels: { fr: "B2" } }).includes(everyday));
  assert.ok(wordsPrompt({ code: "de", languages: ["de", "fr"], levels: {} }).includes(everyday));
  /* Never the clause that held the local model to half its items. */
  assert.ok(!wordsPrompt({ code: "fr", languages: ["de", "fr"], levels: {} }).includes("ONLY when"));
});

test("the level is said out loud, and nothing has to fill the three places", () => {
  /* The level's name alone did not move the list: a native reader, one at
     C2 and one at A2 got the same three items for the same plain text. */
  assert.ok(wordsPrompt({ code: "fr", languages: ["de", "fr"], levels: { fr: "C2" } }).includes("At C2 they know the language nearly as a native speaker does"));
  assert.ok(wordsPrompt({ code: "fr", languages: ["de", "fr"], levels: { fr: "A2" } }).includes("At A2 they know the basic vocabulary"));
  for (const languages of [["de", "fr"], ["fr", "de"]]) {
    assert.ok(wordsPrompt({ code: "fr", languages, levels: {} }).includes("the whole answer is NONE"));
  }
});

test("a native reader gets a bar of their own and rates each term", () => {
  const own = wordsPrompt({ code: "de", languages: ["de", "en"], levels: {} });
  const learner = wordsPrompt({ code: "de", languages: ["en", "de"], levels: { de: "C2" } });
  assert.ok(own.includes("<term> | <meaning> | <note> | <known>"));
  assert.ok(own.includes("most, some or few"));
  assert.ok(!learner.includes("<known>"));
  /* The everyday domains are the best items for a learner and never one for
     a native reader. */
  assert.ok(learner.includes("very much including everyday domains"));
  assert.ok(!own.includes("very much including everyday domains"));
  assert.ok(own.includes("Rare, literary, old-fashioned or archaic words"));
});

/* In their own language the reader knows the word; what they lack is the
   thing it refers to (run 80). A learner's notes keep the field and register. */
test("an explanation in the reader's own language is about the thing, not the word", () => {
  const own = wordsPrompt({ code: "de", languages: ["de", "en"], levels: {} });
  const learner = wordsPrompt({ code: "de", languages: ["en", "de"], levels: { de: "C2" } });
  assert.ok(own.includes("Never its field, its register or how it differs from other words"));
  assert.ok(!own.includes("then the field or register after a semicolon"));
  assert.ok(learner.includes("then the field or register after a semicolon"));
  const ownClick = meaningPrompt({ source: "German", reader: "German" });
  const learnerClick = meaningPrompt({ source: "German", reader: "English" });
  assert.ok(ownClick.includes("Explain what the TERM refers to, not the word"));
  assert.ok(!ownClick.includes("its register, its connotation"));
  assert.ok(learnerClick.includes("its register, its connotation"));
  for (const text of [own, ownClick]) assert.ok(text.includes("Only facts you are sure of"));
});

test("a dictionary lookup asks the same question for one term", () => {
  const long = wordsPrompt({ code: "es", languages: ["de", "es"], levels: { es: "B2" } });
  const alone = wordsPrompt({ code: "es", languages: ["de", "es"], levels: { es: "B2" }, lookup: { inSentence: false } });
  const inSentence = wordsPrompt({ code: "es", languages: ["de", "es"], levels: { es: "B2" }, lookup: { inSentence: true } });
  for (const lookup of [alone, inSentence]) {
    assert.ok(lookup.includes("At most 1 item, the hardest"));
    assert.ok(!lookup.includes("At most 3 items"));
    assert.ok(lookup.includes("dictionary translations of the words they looked up"));
    assert.ok(!lookup.includes("a full translation"));
    assert.ok(lookup.includes("the whole answer is NONE"), "nothing is still an answer");
    assert.ok(lookup.includes("Judge difficulty against level B2"), "the same bar");
  }
  assert.ok(inSentence.includes("The item must contain at least one of them"));
  assert.ok(inSentence.includes("stand apart in the sentence, <term> is the whole expression in its dictionary form"));
  assert.ok(!alone.includes("stand apart") && alone.includes("Never a dictionary form"), "without a sentence nothing stands apart");
  for (const lookup of [alone, inSentence]) {
    assert.ok(lookup.includes("A verb form counts like any other word"), "no verb table beside a lookup");
  }
  assert.ok(long.includes("A verb counts like any other word"), "a verb new to the reader is a term");
  assert.ok(long.includes("never for its form alone"), "the form is the verb forms' section");
  assert.ok(!alone.includes("Looked up"), "without a sentence the text is the words");
  /* Everything else is the longer texts' question, line for line. */
  const others = (prompt) => prompt.split("\n").filter((line) =>
    !/At most|translation|Looked up|<known>|^<term>|A verb (form )?counts|stand apart in the sentence|one and the same sense/.test(line));
  assert.deepStrictEqual(others(alone), others(long));
  assert.deepStrictEqual(others(inSentence), others(long).filter((line) => !line.startsWith("- <term> is copied")));
  assert.ok(!long.includes("Looked up") && !long.includes("dictionary translations"), "a longer text's question is untouched");

  for (const lookup of [alone, inSentence]) {
    assert.ok(lookup.includes("<term> | <meaning> | <note> | <known>"), "a learner's lookup is rated");
    assert.ok(lookup.includes("how many Spanish learners at level B2 know the term"));
  }
  assert.ok(!long.includes("<known>"), "a learner's list is not");

  /* Meaning and note about one sense; where the entry in the reader's
     language stands already, about one of its lines (run 76). */
  for (const lookup of [alone, inSentence]) assert.ok(lookup.includes("<meaning> and <note> are about one and the same sense"));
  assert.ok(!long.includes("same sense") && !long.includes("Shown"), "a longer text has no entry beside it");
  const shown = wordsPrompt({ code: "es", languages: ["de", "es"], levels: { es: "B2" }, lookup: { inSentence: false, shown: true } });
  assert.ok(shown.includes('given as "Shown". The item explains one of them'));
  assert.ok(shown.includes("none of them is hard for this reader, the whole answer is NONE - never a sense they do not give"));
  assert.ok(!shown.includes("<meaning> and <note> are about one and the same sense"), "said once");
  assert.equal(shownInput([{ text: "zart", note: "häufigste Bedeutung" }, { text: "weich" }]), "Shown: zart (häufigste Bedeutung); weich");

  const beginner = wordsPrompt({ code: "es", languages: ["de", "es"], levels: { es: "A2" }, lookup: { inSentence: false } });
  assert.ok(!beginner.includes("never an item"), "a beginner is helped by an everyday word here too");
});

test("a language with no level set is asked about at B1", () => {
  /* The middle of the scale, and the point at which a text stops being an
     exercise and starts being reading. */
  const text = wordsPrompt({ code: "es", languages: ["de", "es"], levels: {} });
  assert.ok(text.includes("read Spanish at level B1"));
});

test("the reader's own language is not asked about as a foreign one", () => {
  /* Reachable through the "always" setting: a German text in front of a
     German reader. Asking it at a level produced "read German at level B1"
     and a rule saying the tense must be German and never German. */
  const text = wordsPrompt({ code: "de", languages: ["de", "es"], levels: {} });
  assert.ok(text.includes("German is their own language"));
  assert.ok(!text.includes("at level"));
  assert.ok(text.includes("Judge difficulty against a native speaker"));
});

test("no language gets another language's prompt, and none gets an example", () => {
  /* Examples are the mechanism that produced 20 Spanish tenses under texts
     that were not Spanish. There is one path for all eight languages now,
     and the only thing that varies in it is the two language names, the
     level, and the grammar table the verb prompts take from the pack. */
  const shape = (code) =>
    wordsPrompt({ code, languages: ["de", code], levels: {} })
      /* The article goes with the name: "an Arabic text", "a French text". */
      .replace(new RegExp(`\\b(a|an) ${languagePack(code).englishName}`, "g"), "<A LANG>")
      .replace(new RegExp(languagePack(code).englishName, "g"), "<LANG>");
  const french = shape("fr");
  for (const code of ["es", "it", "pt", "ru", "ar", "en"]) {
    assert.strictEqual(shape(code), french, `${code} is asked the same question as French`);
  }
  for (const code of ["fr", "ru", "ar", "es"]) {
    const text = wordsPrompt({ code, languages: ["de", code], levels: {} });
    assert.ok(!/\bExample\b/.test(text), `${code}: no example`);
  }
});


test("the second attempt appends its own instruction and nothing else", () => {
  const plain = wordsPrompt({ code: "es", ...SETUP });
  const retry = wordsPrompt({ code: "es", ...SETUP, retry: true });
  assert.ok(retry.startsWith(plain));
  assert.ok(retry.includes("SECOND ATTEMPT"));
});

/* ---- the questions about the clicked word ---- */

const TENSES = tenseNames("es");
const PERSONS = personNames("es");

/* The four questions about a clicked word were the last place Spanish
   examples with German answers stood. Measured across the eight
   language corpus with an English reader, they cost three of 34 meanings
   their language — two of them answered in German, which is the language of
   no one in that run. Without them: 34 of 34, and a German reader loses
   nothing. */
test("the clicked word is asked in English and answered in the reader's language", () => {
  for (const code of ["fr", "ru", "ar", "es"]) {
    const source = languagePack(code).englishName;
    for (const text of [
      meaningPrompt({ source, reader: "English" }),
      abbreviationPrompt({ source, reader: "English" }),
      synonymPrompt({ source }),
    ]) {
      assert.ok(!/\bExamples?:/.test(text), `${code}: no example`);
      assert.ok(text.includes(source), `${code}: names the language of the text`);
    }
  }
  /* Which field is written in which language, said outright — the rule that
     closes the leak the examples opened. */
  assert.ok(meaningPrompt({ source: "Russian", reader: "German" })
    .includes("<meaning> and <note> are written in German, never in Russian"));
  assert.ok(synonymPrompt({ source: "Russian" })
    .includes("Answer in Russian, the language of the Word"));
  /* A reader reading their own language is told so instead of being told to
     avoid it. */
  assert.ok(meaningPrompt({ source: "German", reader: "German" })
    .includes("never in any other language"));
  assert.ok(abbreviationPrompt({ source: "German", reader: "German" })
    .includes("already in the reader's language"));
});

test("the clicked verb is asked the same way the table is", () => {
  /* This one used to be the original verbatim, five Spanish examples and all,
     and it asks exactly what the verb table asks — for one word instead of a
     list. So it follows the same measurement: no examples, the tenses of the
     text's own language, and the sentence saying which language the fields
     are written in. */
  for (const code of ["fr", "ru", "ar", "de"]) {
    const source = languagePack(code).englishName;
    const text = verbFormPrompt({ source, reader: "German", tenses: tenseNames(code), persons: personNames(code) });
    assert.ok(!/\bExamples?\b/.test(text), `${code}: no example`);
    assert.ok(text.includes(languagePack(code).grammar.tenses[0]));
  }
  const own = verbFormPrompt({ source: "German", reader: "German", tenses: TENSES, persons: PERSONS });
  assert.ok(own.includes("never in any other language"), "no rule saying German and never German");
});

/* Every pack carries a grammar table now, so the fallback is what a
   language the app does not support gets — not what a supported one that
   has not been calibrated gets. The names are written out of a grammar,
   and there is nothing in them to measure. */
test("the tense names come from the pack, with a plain fallback", () => {
  assert.ok(TENSES.startsWith("presente, pretérito indefinido"));
  assert.strictEqual(tenseNames("ru"), "настоящее время, прошедшее время, будущее время, " +
    "повелительное наклонение, сослагательное наклонение, инфинитив, причастие, деепричастие");
  assert.strictEqual(tenseNames("xx"), "usual name in that language");
});

/* Both verb prompts used to name the Spanish persons and tenses outright, so
   a German text came back as "tú | presente" and an English one as
   "ellos/ustedes | pretérito indefinido". Measured on the everyday corpus
   that was 23 of 26 severe findings — by a wide margin the largest single
   fault in the run. The names now come from the pack, the same way every
   other calibrated Spanish detail does. */
test("the persons come from the pack too, and say so where a language has none", () => {
  assert.ok(PERSONS.startsWith("yo, tú, él/ella/usted, nosotros, vosotros, ellos/ustedes"));
  assert.ok(PERSONS.endsWith("- or infinitive, gerund, participle, impersonal"),
    "the four form names are grammatical categories, not pronouns, and stay");
  /* They are English because the prompt around them is. Spanish names would
     put four Spanish words in the middle of a Russian question — in the very
     prompt whose leak was measured shut. */
  assert.ok(!PERSONS.includes("infinitivo"));
  assert.ok(personNames("ru").startsWith("я, ты, он/она/оно, мы, вы, они"));
  assert.ok(personNames("xx").startsWith("the pronouns of that language"));
});


test("an English reader gets the questions in their own terms", () => {
  const text = meaningPrompt({ source: "Spanish", reader: "English" });
  assert.ok(text.includes("A reader picked ONE word or phrase out of a Spanish text"));
  assert.ok(text.includes("the explanation, in English,"));
  assert.ok(text.includes("its English equivalent AS USED HERE"));
});

/* ---- the prompts built per run ---- */

const dynamic = JSON.parse(fs.readFileSync(path.join(here, "..", "fixtures", "prompts-dynamic.json"), "utf8"));

/* Spanish text, German reader, English as the third panel — the run the
   original was fixed to. */
const RUN = { source: "Spanish", reader: "German", target: "German", a: "German", b: "English" };

test("the verb prompts carry the text's own grammar and no example", () => {
  /* Every Spanish tense measured under a text that was not Spanish came from
     the examples these two prompts used to carry: 20 over four models,
     against none without them. And a prompt with the examples removed and
     nothing put back names the tense in the READER's language instead — the
     mirror image. Naming the tenses of the text's own language closes both,
     which is what the pack's grammar table is for. */
  for (const code of ["fr", "it", "pt", "ru", "ar", "de", "en"]) {
    const source = languagePack(code).englishName;
    const text = pickVerbsPrompt({
      source, reader: "German", level: "B1",
      tenses: tenseNames(code), persons: personNames(code),
    });
    assert.ok(!/\bExample\b/.test(text), `${code}: no example`);
    assert.ok(text.includes(languagePack(code).grammar.tenses[0]),
      `${code}: names its own first tense`);
  }
  /* The finding step says how a language that splits a verb should write it,
     because the app can place the halves and cannot place a form it never
     hears about. */
  assert.ok(findVerbsPrompt({ source: "German" }).includes("joined by a plus sign"));
  assert.ok(!/\bExample\b/.test(findVerbsPrompt({ source: "German" })));
});

test("a word looked up with its article is asked for translations with theirs, and no other is", async () => {
  const { withoutArticle } = await import("../../src/languages/index.js");
  assert.strictEqual(withoutArticle("de", "die Einrückung"), "Einrückung");
  assert.strictEqual(withoutArticle("fr", "l’échancrure"), "échancrure");
  assert.strictEqual(withoutArticle("it", "un'amica"), "amica");
  assert.strictEqual(withoutArticle("es", "las llaves"), "llaves");
  for (const [code, text] of [["de", "die"], ["de", "dienen"], ["en", "a"], ["pt", "à toa"], ["ru", "очень быстро"], ["", "the end"]]) {
    assert.strictEqual(withoutArticle(code, text), text, text);
  }
  const { alternativesFor } = await import("../../src/ask.js");
  const asked = [];
  const llm = { chat: async (question) => { asked.push(question.user); return "la sangría | Typografie"; } };
  await alternativesFor(llm, { text: "die Einrückung", source: "de", target: "es", reader: "de" });
  await alternativesFor(llm, { text: "rote Ampel", source: "de", target: "es", reader: "de" });
  assert.ok(asked[0].endsWith("\nThe input is a noun with its article. Give each translation with its article too."));
  await alternativesFor(llm, { text: "das Geländer", source: "de", target: "ru", reader: "de" });
  assert.strictEqual(asked[2], "Source: German | Target: Russian | Input: das Geländer", "nothing asked of a language without articles");
  assert.strictEqual(asked[1], "Source: German | Target: Spanish | Input: rote Ampel");
});

test("a card's word written in two forms tells the dictionary it is no noun (author 2026-12-06)", () => {
  const input = alternativesInput({ source: "Spanish", target: "German", text: "medio", written: "medio / media" });
  assert.strictEqual(input, "Source: Spanish | Target: German | Input: medio\nThe input is not a noun here: it was written in its masculine and feminine form, medio / media. Give only translations of it in that use, each once, in its base form. Never name its word class in <note>.");
});

test("a dictionary entry with its sentence asks for the sense there first, then the other senses", () => {
  const bare = alternativesInput({ source: "French", target: "German", text: "prise" });
  assert.strictEqual(bare, "Source: French | Target: German | Input: prise", "without a sentence, the input alone");
  const input = alternativesInput({ source: "French", target: "German", text: "prise", sentence: "Je cherche une prise pour mon ordinateur." });
  assert.ok(input.includes("The input stands in this sentence: Je cherche une prise pour mon ordinateur."));
  assert.ok(input.includes("First line: the translation that fits the input in that sentence."));
  assert.ok(input.includes("only where the input has OTHER common meanings"));
  assert.ok(input.includes("A near-synonym of the first line is not another meaning") && input.includes("One line is a good answer"), "no near-synonym but another region's word");
  assert.ok(input.includes("names the field"), "a list in the reader's language: the note names where the meaning belongs");
  const foreign = alternativesInput({ source: "French", target: "English", reader: "German", text: "prise", sentence: "Je cherche une prise." });
  assert.ok(foreign.includes("that meaning in German"), "any other list: the meaning in the reader's language");
  assert.ok(!/\bExample\b/.test(input) && !input.includes("Spanish"), "no example, no language but the ones asked about");
});

test("a dictionary entry has a line for each common meaning, one where there is one (author 2026-12-19, run 185)", () => {
  const prompt = alternativesPrompt({ source: "Spanish", target: "German", reader: "German" });
  assert.ok(prompt.includes("one line for each common meaning of the input") && prompt.includes("at most 3 lines"));
  assert.ok(prompt.includes("have one common meaning and get ONE line"));
  assert.ok(prompt.includes("Where the input does have two or three common meanings, give each its line"), "the other meanings are still wanted");
  assert.ok(!prompt.includes("Output only 2 lines"), "nothing asks for two lines at least");
});

test("the dictionary note is the reader's language, and its pack says how to write it", () => {
  /* Six examples, every one of them writing its note in German — under a
     Spanish word, under an English one, for a reader who may be neither. The
     rule about umlauts said "German" outright to everybody. */
  const german = alternativesPrompt({ ...RUN, spelling: readerSpelling("de") });
  assert.ok(german.includes("umlauts (ä, ö, ü) and ß"));
  assert.ok(german.includes("<note> is in German, at most four words"));
  assert.ok(german.includes("what sets this translation apart from the other lines"), "a note tells its line from the others");
  assert.ok(german.includes("Only the first line may be the usual one"));
  assert.ok(german.includes("leave <note> empty rather than write one"), "no note is better than one that fits any word");

  const english = alternativesPrompt({
    source: "Spanish", target: "Spanish", reader: "English",
    spelling: readerSpelling("en"),
  });
  assert.ok(english.includes("<note> is in English, at most four words"));
  /* English names no spelling rule, so none is added — and no German one
     survives anywhere. */
  assert.ok(!english.includes("umlauts"));
  for (const text of [german, english]) {
    assert.ok(!/\bExamples?:/.test(text), "no example");
  }
});

test("the detector may name every supported language, the user's first", () => {
  /* The original offered three codes, because it had three languages. It now
     offers all eight: a text in a language the user has not configured keeps a
     panel of its own, and that cannot happen if the language is never named.
     Their own languages stand first, being the likeliest answers. */
  const text = detectPrompt({ languages: ["de", "en", "es"], reader: "de" });
  assert.ok(text.includes("de (German), en (English), es (Spanish), ar (Arabic)"));
  for (const code of ["fr", "it", "pt", "ru"]) {
    assert.ok(text.includes(`${code} (`), code);
  }
});

test("a short input that fits several languages is answered with one of the reader's", () => {
  /* Measured in run fifteen: named, not pointed at by list order. A longer
     text keeps that sentence after the codes. */
  const long = detectPrompt({ languages: ["en", "pt"], reader: "en" });
  assert.ok(long.includes("If the input is a correct word or phrase in English, Portuguese, reply with that language"));
  assert.ok(!long.includes("Before judging its look"));
  /* Run 87: up to three words, the reader's languages are checked one by
     one after the hints, in place of that sentence, before the last line —
     closing with how a language outside the list is named, or the cloud
     model answered Ukrainian with the first example. */
  const short = detectPrompt({ languages: ["de", "es", "en"], reader: "de", short: true });
  assert.ok(!short.includes("reply with that language, even where"));
  assert.ok(short.endsWith("A rare or literary word is still judged the same way. " +
    "Before judging its look, check the reader's languages in this order: German, then Spanish, then English. " +
    "If the input is a correct word or phrase in one of them, reply with the first such language, even where another language writes it the same way. " +
    "Only where it is correct in none of them, judge by its look; a language outside the list is named by its own name as told above, " +
    "the examples there being examples only. No punctuation, no explanation."));
});

test("everything around the language list is the fixture's, word for word", () => {
  const text = detectPrompt({ languages: ["de", "en", "es"], reader: "de" });
  const want = dynamic.det.system;
  assert.ok(text.startsWith(want.slice(0, 62)), "identical up to the code list");
  assert.ok(text.endsWith("A rare or literary word is still judged the same way. " +
    "No punctuation, no explanation."), "and identical again at the end");
  assert.ok(text.includes(
    "The input is often a single word or a short phrase with no context. " +
    "Judge it by its spelling, accents and word endings, not by guessing:"));
  for (const hint of [
    "-ción, -dad, -able, ñ, ¿ and accented vowels point to Spanish",
    "-ung, -keit, -heit, umlauts and ß point to German",
    "-tion, -ness, -ly and th point to English",
  ]) {
    assert.ok(text.includes(hint), hint);
  }
  /* Three packs carried a hint and five did not, so the detector was told how
     to recognise German and left to guess at Portuguese — on an input that is
     often one word. All eight name theirs now. */
  for (const code of SUPPORTED) {
    assert.ok(text.includes(languagePack(code).spellingHints), code);
  }
});

test("the languages it names as examples are ones the app does not offer", () => {
  /* The list shows the shape of an answer for anything outside the eight. A
     supported language in it would contradict the code list above it. */
  const text = detectPrompt({ languages: ["de", "en", "es"], reader: "de" });
  assert.ok(text.includes("Niederländisch, Schwedisch, Dänisch"));
  assert.ok(text.includes("Niederländisch not Nederlands"));
  for (const name of ["Französisch,", "Italienisch,", "Russisch,"]) {
    assert.ok(!text.includes(name), name);
  }
  /* For an English reader the same sentence comes out in English, with no
     second list anywhere in the code. */
  const english = detectPrompt({ languages: ["en", "ru"], reader: "en" });
  assert.ok(english.includes("en (English), ru (Russian)"));
  assert.ok(english.includes("its English name"));
  assert.ok(english.includes("Dutch not Nederlands"));
});

/* ---- what an explanation is about ---- */

/* Measured over 41 words in eight languages, two models:
   asking the note for what the term means HERE is what produced explanations
   that retold the sentence instead of explaining the word. These tests hold the
   wording that moved them. */
test("the note is asked about the term, not about the sentence", () => {
  const text = meaningPrompt({ source: "Spanish", reader: "German" });
  assert.ok(text.includes("Explain the TERM: what kind of thing it is"));
  assert.ok(text.includes("NOT the sentence"));
  /* The context is not forbidden — sometimes it is the whole of the meaning.
     It is put at the end and made conditional. */
  assert.ok(text.includes("ONE short clause at the end"));
  assert.ok(!text.includes("Say what the TERM means HERE"));
  /* "Dies ist ein Substantiv" said nothing the row did not already show. */
  assert.ok(text.includes("never name the part of speech"));
});

test("a word reached through a synonym is not asked about any text", () => {
  /* It does not stand in the text, so every sentence about "here" is about a
     place the word never was — measured at 46 % of them on the cloud model
     and 68 % locally, including notes that told the reader the word was "hier
     nicht im Text". */
  const text = meaningPrompt({ source: "Spanish", reader: "German", inText: false });
  assert.ok(text.includes("There is NO text"));
  assert.ok(text.includes("There is no text and no situation"));
  assert.ok(!text.includes("AS USED HERE"));
  assert.ok(!text.includes("THIS text first"));
  assert.ok(text.includes("the most common first"));

  const synonyms = synonymPrompt({ source: "Spanish", inText: false });
  assert.ok(!synonyms.includes("in THIS text"));
  assert.ok(!synonyms.includes("this very sentence"));
  assert.ok(synonyms.includes("on its own"));
});

test("the term list explains the term rather than the passage", () => {
  const text = wordsPrompt({ code: "es", languages: ["de", "es"], levels: {} });
  assert.ok(text.includes("what the term actually means or refers to"));
  /* The local model's labels: "Soziale Politik; Konzeptbeschreibung" under a
     term nobody could learn from it. */
  assert.ok(text.includes("A field or a category alone is not a note"));
  assert.ok(text.includes("never the part of speech"));
  assert.ok(text.includes("explains the TERM, not the sentence"));
  assert.ok(!text.includes("what the thing is here"));
});

test("a dictionary entry is told the capitals of its target language, from the pack", () => {
  const german = alternativesPrompt({ source: "Spanish", target: "German", reader: "English", capitalisesNouns: true });
  assert.ok(german.includes("Write a noun with a capital first letter and every other word in lower case."));
  const spanish = alternativesPrompt({ source: "German", target: "Spanish", reader: "English", capitalisesNouns: false });
  assert.ok(spanish.includes("Write it in lower case unless it is a proper name."));
  assert.ok(!spanish.includes("noun with a capital"));
});

test("the word-class question offers the genders the pack names, and none where it names none", async () => {
  const { languagePack } = await import("../../src/languages/index.js");
  const spanish = wordClassPrompt({ source: "Spanish", genders: languagePack("es").grammar.genders });
  assert.ok(spanish.includes("exactly one of: masculine, feminine - for a plural"));
  /* The headword the vocabulary is looked up by, last (author 2026-11-19). */
  assert.ok(spanish.includes("<class> | <number> | <gender> | <headword>"));
  assert.ok(!spanish.includes("neuter"));
  const english = wordClassPrompt({ source: "English", genders: languagePack("en").grammar.genders });
  assert.ok(english.includes("English nouns have no grammatical gender"));
  assert.ok(!wordClassPrompt({ source: "Spanish", inText: false }).includes("THIS text"));
  for (const code of ["ar", "de", "en", "es", "fr", "it", "pt", "ru"]) {
    assert.ok(Array.isArray(languagePack(code).grammar.genders), `${code} names its genders`);
  }
});

test("a card's person goes to the masculine only where the card writes both forms, and a word of its own stays (run 168)", () => {
  const both = baseFormPrompt({ source: "Russian", inText: false, bothForms: true });
  assert.match(both, /ALWAYS the masculine singular/);
  assert.match(both, /word of its own for a woman or a girl, not the masculine with another ending, stays as given/);
  assert.doesNotMatch(both, /relation/);
  const english = baseFormPrompt({ source: "English", inText: false });
  assert.doesNotMatch(english, /masculine/, "a card that writes one form keeps the one given");
  assert.match(english, /keeps the gender of the form given/);
  assert.match(english, /An animal/);
  assert.doesNotMatch(baseFormPrompt({ source: "German" }), /An animal/);
  const russian = headwordPrompt({ language: "Russian", articles: false });
  assert.match(russian, /<masculine form> \/ <feminine form>/);
  assert.doesNotMatch(russian, /definite article in front/);
  assert.match(headwordPrompt({ language: "German" }), /definite article in front/);
});

test("a card's word says whether it is a noun only where the card names both forms (run 169)", () => {
  const both = baseFormPrompt({ source: "Spanish", inText: false, bothForms: true });
  assert.match(both, /<headword> \| <kind>/);
  assert.match(both, /Where a meaning is given, it decides/);
  assert.match(both, /If you are not sure: noun/);
  for (const plain of [baseFormPrompt({ source: "English", inText: false }), baseFormPrompt({ source: "Spanish", bothForms: true })]) {
    assert.doesNotMatch(plain, /<kind>/);
    assert.match(plain, /the headword alone/);
  }
});
