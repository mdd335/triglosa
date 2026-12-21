import test from "node:test";
import assert from "node:assert";
import {
  cleanLine,
  containsWord,
  sentenceWith,
  stripDiacritics,
  stripModelWrapping,
  stripQuotes,
  toTokens,
  wordCount,
  wordIndexOf,
} from "../../src/text.js";
import { sentencesOf } from "../../src/sentence.js";

/* A card's sentence, cut as the card cuts it. */
const sentenceIn = (text, word, at = null) => sentenceWith(text, word, at, sentencesOf);

test("tokenizing covers the text without gaps or overlap", () => {
  const t = "El fármaco mostró eficacia (n=120).";
  const pieces = toTokens(t);
  assert.strictEqual(pieces.map((p) => p.text).join(""), t);
  pieces.forEach((p, i) => {
    assert.strictEqual(p.start, i ? pieces[i - 1].end : 0);
    assert.strictEqual(t.slice(p.start, p.end), p.text);
  });
});

test("accented letters hold a word together, a hyphen splits it", () => {
  const words = (t) => toTokens(t).filter((p) => p.isWord).map((p) => p.text);
  assert.deepStrictEqual(words("fármaco"), ["fármaco"]);
  assert.deepStrictEqual(words("Learning-Agreement"), ["Learning", "Agreement"]);
  assert.deepStrictEqual(words("¿Cuánto?"), ["Cuánto"]);
});

test("an invisible mark inside a word holds it together, a zero-width space parts it", () => {
  const words = (t) => toTokens(t).filter((p) => p.isWord).map((p) => p.text);
  /* A model wrote "adviento" with a soft hyphen in it: drawn as one word,
     it was picked as "ento". */
  assert.deepStrictEqual(words("advi\u00ADento"), ["advi\u00ADento"]);
  assert.deepStrictEqual(words("می\u200Cخواهم"), ["می\u200Cخواهم"]);
  assert.deepStrictEqual(words("a\u2060b \uFEFFc"), ["a\u2060b", "c"]);
  assert.deepStrictEqual(words("ab\u00AD cd"), ["ab", "cd"]);
  assert.deepStrictEqual(words("ab\u200Bcd"), ["ab", "cd"]);
});

test("a match has to sit on word boundaries", () => {
  const t = "hicimos un ensayo clínico en el ensayo.";
  assert.strictEqual(wordIndexOf(t, "ensayo"), 11);
  /* "en" must not match inside "ensayo". */
  assert.strictEqual(wordIndexOf(t, "en"), 26);
  assert.strictEqual(wordIndexOf(t, "fármaco"), -1);
  assert.ok(containsWord(t, "clínico"));
  assert.ok(!containsWord(t, "sayo"));
});

test("diacritics are dropped for comparison only", () => {
  assert.strictEqual(stripDiacritics("habló"), "hablo");
  assert.strictEqual(stripDiacritics("¿Cuánto?"), "¿Cuanto?");
});

test("bullets and numbering in front of a line are dropped", () => {
  assert.strictEqual(cleanLine("- resolución | formale Lösung"), "resolución | formale Lösung");
  assert.strictEqual(cleanLine("  3) tercero"), "tercero");
  assert.strictEqual(cleanLine("• uno"), "uno");
  assert.strictEqual(cleanLine("1.tercero | dritte"), "tercero | dritte");
});

/* A term that is a number with a point in it is not a numbered line: the
   French 49.3 came back as "3" (run 80). */
test("a number with a point inside it is kept whole", () => {
  assert.strictEqual(cleanLine("49.3 | article 49, alinéa 3 | permet …"), "49.3 | article 49, alinéa 3 | permet …");
  assert.strictEqual(cleanLine("2. 49.3 | article"), "49.3 | article");
  assert.strictEqual(cleanLine("1,5-Grad-Ziel | Klimaziel"), "1,5-Grad-Ziel | Klimaziel");
});

test("quotes are stripped even with whitespace behind them", () => {
  assert.strictEqual(stripQuotes('  "ensayo"  '), "ensayo");
  assert.strictEqual(stripQuotes("„Versuch“ "), "Versuch");
  assert.strictEqual(stripQuotes("«\u00a0essai\u00a0»"), "essai");
  assert.strictEqual(stripQuotes("«попытка»"), "попытка");
  assert.strictEqual(stripQuotes("gruppo «Rosa Bianca»"), "gruppo «Rosa Bianca»");
  assert.strictEqual(stripQuotes("keine Anführung"), "keine Anführung");
  /* A quotation inside the field keeps both its marks. */
  assert.strictEqual(stripQuotes('Widerstandsgruppe „Weiße Rose"'), 'Widerstandsgruppe „Weiße Rose"');
  assert.strictEqual(stripQuotes("l'arte"), "l'arte");
  /* So does a quotation at the field's start. */
  assert.strictEqual(stripQuotes("«let me know» — сленговое сокращение."), "«let me know» — сленговое сокращение.");
  assert.strictEqual(stripQuotes("„Weiße Rose“ war eine Widerstandsgruppe"), "„Weiße Rose“ war eine Widerstandsgruppe");
  assert.strictEqual(stripQuotes('"Hola", dijo'), '"Hola", dijo');
});

test("the angle brackets a prompt marks its fields with are stripped too", () => {
  assert.strictEqual(stripQuotes(" <bull caught> "), "bull caught");
  assert.strictEqual(stripQuotes('<"Kaution">'), "Kaution");
  assert.strictEqual(stripQuotes("a < b"), "a < b");
  assert.strictEqual(stripQuotes("können>"), "können");
  assert.strictEqual(stripQuotes("<Zuständigkeit"), "Zuständigkeit");
});

test("the answer's own markup in a field never reaches it, whole, half or cut short", () => {
  /* A card from what was copied (author 2026-11-29): the model opened a
     tag in the first field and closed it in the last. */
  assert.strictEqual(stripQuotes("<translation>ausschelten"), "ausschelten");
  assert.strictEqual(stripQuotes("veraltet, förmlich</translation>"), "veraltet, förmlich");
  assert.strictEqual(stripQuotes("<target>ungeduldig</target>"), "ungeduldig");
  /* Kept answers: one tag per field, the closing one cut short at the
     end, and one whose bracket the model left off. */
  assert.strictEqual(stripQuotes("<syn>papeles"), "papeles");
  assert.strictEqual(stripQuotes("<meaning> informer </meaning>"), "informer");
  assert.strictEqual(stripQuotes("<note> message, communication, domaine professionnel. </note"), "message, communication, domaine professionnel.");
  assert.strictEqual(stripQuotes("base> fahren </base>"), "fahren");
  assert.strictEqual(stripQuotes("base>adeguatamente"), "adeguatamente");
  assert.strictEqual(stripQuotes("teilen</A>"), "teilen");
  assert.strictEqual(stripQuotes("förmlich</transl"), "förmlich");
  /* A word in the brackets meant for a field is that word. */
  assert.strictEqual(stripQuotes("<caught>"), "caught");
  assert.strictEqual(stripQuotes("<work>"), "work");
  assert.strictEqual(stripQuotes("Präsens->Perfekt"), "Präsens->Perfekt");
  assert.strictEqual(stripQuotes("x > y"), "x > y");
});

test("a field that is the shape's own placeholder is no answer", () => {
  /* The cloud model, asked about a rare word it did not know, wrote the
     shape back: "<translation>" (run 136). */
  assert.strictEqual(stripQuotes("<translation>", ["translation", "note"]), "");
  assert.strictEqual(stripQuotes(" < note > ", ["translation", "note"]), "");
  assert.strictEqual(stripQuotes("<work>", ["translation", "note"]), "work");
  assert.strictEqual(stripQuotes("translation", ["translation", "note"]), "translation");
});

test("reasoning blocks and code fences around an answer are removed", () => {
  assert.strictEqual(stripModelWrapping("<think>hm</think>\nensayo"), "ensayo");
  assert.strictEqual(stripModelWrapping("```json\n{}\n```"), "{}");
});

test("word count ignores runs of whitespace", () => {
  assert.strictEqual(wordCount("  el   ensayo clínico "), 3);
  assert.strictEqual(wordCount(""), 0);
  assert.strictEqual(wordCount(null), 0);
});

/* ---- one comparison form for four scripts ---- */

test("folding diacritics keeps the letters a script actually distinguishes", () => {
  /* Latin as before: the accent is decoration for a comparison. */
  assert.strictEqual(stripDiacritics("fármaco"), "farmaco");
  assert.strictEqual(stripDiacritics("récupère"), "recupere");
  /* Cyrillic: и and й are two letters, and folding one into the other made
     мой match мои. ё against е is the opposite case — Russian writes the
     two interchangeably in running text, so those do fold. */
  assert.strictEqual(stripDiacritics("мой"), "мой");
  assert.strictEqual(stripDiacritics("ходатайства"), "ходатайства");
  assert.strictEqual(stripDiacritics("ёлка"), "елка");
  /* Arabic: the vowel marks are optional in writing, so a model may answer
     with them where the text has none. Alef carries the same problem. */
  assert.strictEqual(stripDiacritics("غضّ"), "غض");
  assert.strictEqual(stripDiacritics("الْمُدَّعِي"), "المدعي");
  assert.strictEqual(stripDiacritics("أحمد"), "احمد");
});

/* ---- cutting a text into sentences ---- */

test("a text comes apart at the ends of its sentences", () => {
  assert.deepStrictEqual(
    sentencesOf("Ayer llovió. Anduvo por el parque. ¿Quién lo vio?"),
    ["Ayer llovió.", "Anduvo por el parque.", "¿Quién lo vio?"],
  );
});

/* Deliberately no list of abbreviations: that would be a language named
   outside a language pack, and it would cover the languages it was written in
   and no others. The rule that replaces it needs no words — a single letter
   before the stop is an abbreviation, and one-letter words end no sentence in
   any of the eight languages. */
test("an abbreviation is not the end of anything", () => {
  assert.deepStrictEqual(
    sentencesOf("Das war so. Und dann, z. B. am Montag, kam er."),
    ["Das war so.", "Und dann, z. B. am Montag, kam er."],
  );
  assert.deepStrictEqual(sentencesOf("See e. g. the note. Then stop."),
    ["See e. g. the note.", "Then stop."]);
});

test("a stop inside a number, a link or after a shortened word ends nothing", () => {
  assert.deepStrictEqual(sentencesOf("It costs 3.5 euros. Then more."), ["It costs 3.5 euros.", "Then more."]);
  assert.deepStrictEqual(sentencesOf("Visit example.com today. Yes."), ["Visit example.com today.", "Yes."]);
  assert.deepStrictEqual(sentencesOf("Mr. Smith left. Ok."), ["Mr. Smith left.", "Ok."]);
  assert.deepStrictEqual(sentencesOf("Am 1. Januar kam er. Gut."), ["Am 1. Januar kam er.", "Gut."]);
  assert.deepStrictEqual(sentencesOf("He said: \"Go!\" and left. Then."), ["He said: \"Go!\" and left.", "Then."]);
});

test("Arabic ends a sentence its own way", () => {
  assert.deepStrictEqual(sentencesOf("هل ذهبت؟ نعم ذهبت. ثم عدت."),
    ["هل ذهبت؟", "نعم ذهبت.", "ثم عدت."]);
});

test("nothing in is nothing out", () => {
  assert.deepStrictEqual(sentencesOf(""), []);
  assert.deepStrictEqual(sentencesOf("   "), []);
  assert.deepStrictEqual(sentencesOf("Kein Punkt am Ende"), ["Kein Punkt am Ende"]);
});

/* What belongs on a flashcard as its example. A whole reading does not: the
   card is about one word, and a paragraph on the back of it is the text the
   reader already had. */
test("the sentence a word stands in, and only that one", () => {
  const text = "Ayer llovió. Anduvo por el parque. Nadie lo vio.";
  assert.strictEqual(sentenceIn(text, "parque"), "Anduvo por el parque.");
  /* A word of its own, not a part of one: "en" is not in "ensayo". */
  assert.strictEqual(sentenceIn("El ensayo fue largo. Se fue.", "en"),
    "El ensayo fue largo.", "found as a fragment where it is no word");
});

test("a fragment is found where a whole word is not", () => {
  /* A split verb arrives as "winkte + ab" and an alignment may give a form
     back in another shape. */
  assert.strictEqual(
    sentenceIn("Er kam an. Dann winkte er ab. Sie ging.", "winkte"),
    "Dann winkte er ab.",
  );
});

test("a word that is nowhere leaves a single sentence standing and no more", () => {
  assert.strictEqual(sentenceIn("Nur ein Satz.", "nichts"), "Nur ein Satz.");
  assert.strictEqual(sentenceIn("Eins. Zwei.", "nichts"), "",
    "a wrong sentence is worse on a card than none");
});

/* The other side of a card, where the word being searched for is an
   equivalent some other question answered and need not be the one the
   translator chose. Only where the two texts have the same number of
   sentences — that condition is what makes it safe rather than clever. */
test("the sentence in the same place, where both texts have as many", () => {
  const target = "Gestern regnete es. Er ging durch den Park. Niemand sah ihn.";
  assert.strictEqual(sentenceIn(target, "kommtNichtVor", { index: 1, total: 3 }),
    "Er ging durch den Park.");
  assert.strictEqual(sentenceIn(target, "kommtNichtVor", { index: 1, total: 4 }), "",
    "a text of another shape says nothing about where sentence two went");
});

test("the word wins over the place", () => {
  const target = "Gestern regnete es. Er ging durch den Park.";
  assert.strictEqual(sentenceIn(target, "Park", { index: 0, total: 2 }),
    "Er ging durch den Park.");
});

/* Chinese, Japanese and Thai put no space between words. The platform's own
   word segmentation cuts them; everything written with spaces is cut as
   before. */
const segmentedWords = (t) => toTokens(t).filter((p) => p.isWord).map((p) => p.text);

test("a script without spaces comes apart into its words, and the pieces still cover the text", () => {
  const t = "尽管经济形势严峻，政府仍然决定提高最低工资。";
  assert.deepStrictEqual(segmentedWords(t),
    ["尽管", "经济", "形势", "严峻", "政府", "仍然", "决定", "提高", "最低", "工资"]);
  assert.strictEqual(toTokens(t).map((p) => p.text).join(""), t);
  assert.deepStrictEqual(segmentedWords("Er sagte 我们明天见 und ging"), ["Er", "sagte", "我们", "明天", "见", "und", "ging"]);
  assert.deepStrictEqual(segmentedWords("東京は日本の首都です。"), ["東京", "は", "日本", "の", "首都", "です"]);
});

test("a word in a script without spaces is found where it stands as a word, not inside another", () => {
  const t = "政府仍然决定提高最低工资。";
  assert.strictEqual(wordIndexOf(t, "最低工资"), t.indexOf("最低工资"));
  assert.strictEqual(wordIndexOf(t, "工资"), t.indexOf("工资"));
  assert.strictEqual(wordIndexOf(t, "低工"), -1, "half of two words");
  assert.strictEqual(wordIndexOf(t, "资。"), -1, "half of a word and the stop");
  assert.ok(containsWord("我们明天见", "明天"));
});

test("words in a script without spaces are counted one by one", () => {
  assert.strictEqual(wordCount("工资"), 1);
  assert.strictEqual(wordCount("最低工资"), 2);
  assert.strictEqual(wordCount("尽管经济形势严峻，政府仍然决定提高最低工资。"), 10);
  assert.strictEqual(wordCount("Er sagte 我们明天见"), 5);
  assert.strictEqual(wordCount("（最低工资）"), 2);
});

test("a Chinese text comes apart at its own full stops, closing quotes kept", () => {
  assert.deepStrictEqual(sentencesOf("他说：“我们明天见。”然后他走了。你呢？！我很好。"),
    ["他说：“我们明天见。”", "然后他走了。", "你呢？！", "我很好。"]);
});

