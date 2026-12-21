/* A word left out of a reading's translation (src/gap.js): which word,
   where, and only where the reader's own language stands beside it — as
   the other translation or as the original; how often, as the window keeps
   it. */

import test from "node:test";
import assert from "node:assert";

const { ASKED_GAP_SPACING, askedGapDue, withReading, entryGap, gapByAligner, gapPanels, heldPanels, gapWords, noGapsShown, readingGap, restingWords, withGapShown } = await import("../../src/gap.js");
const { cardId, queueOf } = await import("../../src/review.js");
const { emptyMemory, withCard, withWord, wordId } = await import("../../src/memory.js");
const { createSchedule } = await import("../../src/schedule.js");

const DAY = 86400000;
const START = new Date(2026, 10, 2, 12).getTime();
const schedule = await createSchedule({ fuzz: false });
const RULES = { direction: "both", newPerDay: 20, reviewsPerDay: 100 };

/* A Spanish word asked on three days, then left over a month: due. */
function learned(memory, word, meaning, ways = ["produce"]) {
  let next = withCard(memory, { language: "es", word, now: START, card: { meanings: [{ text: meaning, note: "" }], note: "" } });
  for (const way of ways) {
    for (const day of [0, 1, 3]) {
      const entry = next.words[wordId("es", word)];
      const card = entry.cards?.[way] || schedule.fresh(cardId(entry, way), START + day * DAY);
      next = withWord(next, { language: "es", word, cards: { ...entry.cards, [way]: schedule.answered(card, 3, START + day * DAY) }, now: START + day * DAY });
    }
  }
  return next;
}

const ORIGINAL = "The bee looks for nectar in the garden.";
const OWN = "Die Biene sucht im Garten nach Nektar.";
const OTHER = "La abeja busca néctar en el jardín.";

/* An English text, its German and its Spanish translation, paired
   sentence by sentence as the reading pairs them, and aligned word by
   word as the aligner would. */
function reading(panels = [["en", ORIGINAL], ["de", OWN], ["es", OTHER]]) {
  return {
    panels: panels.map(([code, text]) => ({ code, text, status: "ready" })),
    links: {
      panels: [1, 2],
      sentences: [{
        start: 0, end: ORIGINAL.length,
        to: { start: 0, end: OWN.length },
        second: { start: 0, end: OTHER.length },
        links: [[[0, 0], [1, 1], [2, 2], [4, 3]], [[0, 0], [1, 1], [2, 2], [4, 3]]],
      }],
    },
  };
}

const PAIRS = { own: 1, other: 2, sentences: [{ own: { start: 0, end: OWN.length }, other: { start: 0, end: OTHER.length } }] };

const gapOf = (memory, state = reading(), { now = START + 40 * DAY, pairs = PAIRS, tagged = [], resting = [] } = {}) =>
  readingGap(state, memory, { reader: "de", panel: pairs.other === 0 ? pairs.own : pairs.other, pairs, tagged, resting, queue: queueOf(memory, "es", { now, rules: RULES }), rules: RULES, now });

test("a word being learned into its language is found in the second translation", () => {
  const memory = learned(emptyMemory(), "la abeja", "die Biene");
  assert.deepStrictEqual(gapOf(memory, reading()), {
    panel: 2,
    at: { start: 3, end: 8 },
    answer: { panel: 1, start: 4, end: 9 },
    meaning: "die Biene",
    reader: "de",
    word: "la abeja",
    language: "es",
    way: "produce",
    asked: false,
    forms: ["abeja"],
  });
});

test("where the text is in the reader's own language, a word may be left out of the first translation, beside the original", () => {
  const memory = learned(emptyMemory(), "la abeja", "die Biene");
  const fromGerman = reading([["de", OWN], ["es", OTHER]]);
  const pairs = { own: 0, other: 1, sentences: [{ own: { start: 0, end: OWN.length }, other: { start: 0, end: OTHER.length } }] };
  assert.deepStrictEqual(gapOf(memory, fromGerman, { pairs }), { panel: 1, at: { start: 3, end: 8 }, answer: { panel: 0, start: 4, end: 9 }, meaning: "die Biene", reader: "de", word: "la abeja", language: "es", way: "produce", asked: true, forms: ["abeja"] });
});

test("no word is left out of a translation of fewer than six words, nor one resting", () => {
  const memory = learned(emptyMemory(), "la abeja", "die Biene");
  const short = "La abeja busca néctar.";
  const state = reading([["en", "The bee looks for nectar."], ["de", "Die Biene sucht Nektar."], ["es", short]]);
  const pairs = { own: 1, other: 2, sentences: [{ own: { start: 0, end: 23 }, other: { start: 0, end: short.length } }] };
  assert.strictEqual(gapOf(memory, state, { pairs }), null, "four words");
  assert.strictEqual(gapOf(memory, reading(), { resting: ["la abeja"] }), null, "left out today already");
});

test("the word left out is cut as the aligner cut it, as the pointer lights it: whole, its pieces apart each; without a unit there, no gap", () => {
  const es = "El concierto tendrá lugar en el teatro.";
  const de = "Das Konzert findet im Theater statt.";
  const range = (text, word) => ({ start: text.indexOf(word), end: text.indexOf(word) + word.length });
  const texts = ["The concert will take place in the theatre.", de, es];
  const gap = { panel: 2, at: range(es, "lugar"), answer: { panel: 1, ...range(de, "findet") }, meaning: "findet statt", reader: "de", word: "tener lugar", language: "es", way: "produce" };
  const became = [range(de, "findet"), range(de, "statt")];
  const glance = (units, third) => ({ panels: [1, 2], sentences: [{ second: { start: 0, end: es.length }, units, ...(third ? { third } : {}) }] });
  const cut = (one) => [one.at, ...one.also].map((at) => es.slice(at.start, at.end));
  assert.deepStrictEqual(cut(gapByAligner(gap, glance([{ to: became, second: { to: [range(es, "tendrá"), range(es, "lugar")] } }]), texts)), ["tendrá lugar"]);
  assert.deepStrictEqual(cut(gapByAligner(gap, glance([], [{ ...range(es, "tendrá lugar"), third: true, to: became }]), texts)), ["tendrá lugar"], "the third panel's own units first");
  assert.deepStrictEqual(cut(gapByAligner(gap, glance([{ to: became, second: { to: [range(es, "lugar"), range(es, "teatro")] } }]), texts)), ["lugar", "teatro"], "apart, each");
  assert.strictEqual(gapByAligner(gap, glance([{ second: { to: [range(es, "teatro")] } }]), texts), null, "no unit there");
  assert.strictEqual(gapByAligner(gap, null, texts), null, "no aligner");
  assert.strictEqual(gapByAligner(gap, glance([{ to: [range(de, "Theater")], second: { to: [range(es, "tendrá"), range(es, "lugar")] } }]), texts), null,
    "what the stretch became is not where its answer was found");
});

test("a word is left out only where it is what its stretch is about: beside it small words, or the rest of the card (author 2026-12-21)", () => {
  const de = "Man könnte dazuschreiben, mit welcher Häufigkeit sie vorkommen.";
  const es = "Se podría añadir con qué frecuencia aparecen.";
  const range = (text, word) => ({ start: text.indexOf(word), end: text.indexOf(word) + word.length });
  const gap = { panel: 2, at: range(es, "con"), answer: { panel: 1, ...range(de, "mit") }, meaning: "mit, bei", reader: "de", word: "con", language: "es", way: "produce" };
  const glance = (from, to) => ({ panels: [1, 2], sentences: [{ second: { start: 0, end: es.length }, units: [{ to: [range(de, to)], second: { to: [range(es, from)] } }] }] });
  assert.strictEqual(gapByAligner(gap, glance("con qué frecuencia", "mit welcher Häufigkeit"), ["", de, es]), null, "three words for one");
  const two = gapByAligner(gap, glance("con qué", "mit welcher"), ["", de, es]);
  assert.strictEqual(es.slice(two.at.start, two.at.end), "con qué", "a small word beside it is kept");
  const en = "He was sitting on the doorstep shelling peas.";
  const ru = "Он сидел на пороге и лущил горох.";
  const onGap = { panel: 2, at: range(en, "on"), answer: { panel: 1, ...range(ru, "на") }, meaning: "на", reader: "ru", word: "on", language: "en", way: "produce" };
  const doorstep = { panels: [1, 2], sentences: [{ second: { start: 0, end: en.length }, units: [{ to: [range(ru, "на пороге")], second: { to: [range(en, "on the doorstep")] } }] }] };
  assert.strictEqual(gapByAligner(onGap, doorstep, ["", ru, en]), null, "\u201eon the doorstep\u201c is not about \u201eon\u201c");
  const threshold = { ...onGap, at: range(en, "doorstep"), meaning: "порог", word: "doorstep" };
  const atThreshold = gapByAligner(threshold, doorstep, ["", ru, en]);
  assert.strictEqual(en.slice(atThreshold.at.start, atThreshold.at.end), "on the doorstep", "but it is about \u201edoorstep\u201c");
});

test("a word whose stretch became something else than its meaning is not left out (author 2026-12-21)", () => {
  const de = "Man könnte bei Wörtern dazuschreiben, wie häufig sie sind.";
  const en = "One could add to words how frequent they are.";
  const es = "Se podría añadir a las palabras con qué frecuencia aparecen.";
  const range = (text, word) => ({ start: text.indexOf(word), end: text.indexOf(word) + word.length });
  const memory = learned(emptyMemory(), "con", "mit, bei");
  const state = reading([["de", de], ["en", en], ["es", es]]);
  const pairs = { own: 0, other: 2, sentences: [{ own: { start: 0, end: de.length }, other: { start: 0, end: es.length } }] };
  const gap = gapOf(memory, state, { pairs });
  assert.strictEqual(es.slice(gap.at.start, gap.at.end), "con", "found by its form, and a meaning stands in the sentence");
  assert.strictEqual(de.slice(gap.answer.start, gap.answer.end), "bei", "but elsewhere in it");
  const glance = { panels: [1, 2], reader: 0, sentences: [{ to: { start: 0, end: en.length }, second: { start: 0, end: es.length }, units: [
    { ...range(de, "wie häufig"), to: [range(en, "how frequent")], second: { to: [range(es, "con qué frecuencia")] } },
    { ...range(de, "bei"), to: [range(en, "to")], second: { to: [range(es, "a")] } },
  ] }] };
  assert.strictEqual(gapByAligner(gap, glance, [de, en, es]), null);
});

test("a meaning standing twice in the reader's sentence is looked for where the word's stretch went", () => {
  const de = "Der Regen hörte auf und wir ruhten uns auf dem Sofa aus.";
  const es = "La lluvia paró y descansamos en el sofá.";
  const range = (text, word, from = 0) => ({ start: text.indexOf(word, from), end: text.indexOf(word, from) + word.length });
  const gap = { panel: 2, at: range(es, "en"), answer: { panel: 0, ...range(de, "auf") }, meaning: "in, auf", reader: "de", word: "en", language: "es", way: "produce" };
  const glance = { panels: [1, 2], reader: 0, sentences: [{ second: { start: 0, end: es.length }, units: [
    { ...range(de, "hörte auf"), to: [], second: { to: [range(es, "paró")] } },
    { ...range(de, "auf", 30), to: [], second: { to: [range(es, "en")] } },
  ] }] };
  const covered = gapByAligner(gap, glance, [de, "", es]);
  assert.strictEqual(es.slice(covered.at.start, covered.at.end), "en");
  assert.strictEqual(covered.answer.start, de.indexOf("auf", 30), "the second „auf“");
});

test("a word met in a form never seen is found by the device's base forms", () => {
  const text = "Mis zapatos están sucios después de la lluvia.";
  const own = "Meine Schuhe sind nach dem Regen schmutzig.";
  const state = reading([["en", "My shoes are dirty after the rain."], ["de", own], ["es", text]]);
  const pairs = { own: 1, other: 2, sentences: [{ own: { start: 0, end: own.length }, other: { start: 0, end: text.length } }] };
  const memory = learned(emptyMemory(), "sucio", "schmutzig");
  assert.strictEqual(gapOf(memory, state, { pairs }), null, "by the forms the vocabulary knows alone, none");
  const tagged = [["Mis", "mi"], ["zapatos", "zapato"], ["están", "estar"], ["sucios", "sucio"], ["después", "después"], ["de", "de"], ["la", "el"], ["lluvia", "lluvia"]].map(([word, base]) => ({ start: text.indexOf(word), end: text.indexOf(word) + word.length, base }));
  const gap = gapOf(memory, state, { pairs, tagged });
  assert.strictEqual(gap?.word, "sucio");
  assert.strictEqual(text.slice(gap.at.start, gap.at.end), "sucios");
});

test("no word is left out where its meaning is not in the reader's sentence, where it cannot be answered that way, or where the reader's language is not a translation", () => {
  assert.strictEqual(gapOf(learned(emptyMemory(), "la abeja", "die Wespe")), null, "the card means something else");
  assert.strictEqual(gapOf(learned(emptyMemory(), "la abeja", "die Biene", ["recognize"])), null, "never asked into Spanish");
  assert.strictEqual(gapOf(learned(emptyMemory(), "la abeja", "die Biene"), reading(), { now: START + 3 * DAY + 3600000 }), null, "answered today");
  const fresh = withCard(emptyMemory(), { language: "es", word: "la abeja", now: START, card: { meanings: [{ text: "die Biene", note: "" }], note: "" } });
  assert.strictEqual(gapOf(fresh), null, "a new word is never left out");
  const elsewhere = reading([["en", ORIGINAL], ["fr", "L'abeille cherche du nectar dans le jardin."], ["es", OTHER]]);
  assert.strictEqual(gapOf(learned(emptyMemory(), "la abeja", "die Biene"), elsewhere), null, "the reader's language nowhere");
  assert.strictEqual(gapOf(learned(emptyMemory(), "la abeja", "die Biene"), { ...reading(), short: true }), null, "a word looked up");
});

test("at most one word is left out of a translation", () => {
  let memory = learned(emptyMemory(), "la abeja", "die Biene");
  memory = learned(memory, "el néctar", "der Nektar");
  assert.strictEqual(gapWords(memory, "es", { queue: queueOf(memory, "es", { now: START + 40 * DAY, rules: RULES }), rules: RULES, now: START + 40 * DAY }).length, 2);
  const gap = gapOf(memory);
  assert.strictEqual(gap.word, "la abeja", "the first that stands in the text");
  assert.ok(!Array.isArray(gap.at));
});

test("a dictionary entry leaves out a whole line of the other language that is a word being learned, or its one plain line", () => {
  const memory = learned(emptyMemory(), "sucio", "schmutzig");
  const entry = (es) => ({ short: true, panels: [{ code: "en", text: "dirty" },
    { code: "de", status: "alternatives", alternatives: [{ text: "schmutzig" }] }, { code: "es", ...es }] });
  const given = { reader: "de", panel: 2, queue: queueOf(memory, "es", { now: START + 40 * DAY, rules: RULES }), rules: RULES, now: START + 40 * DAY };
  const lines = (...texts) => entry({ status: "alternatives", alternatives: texts.map((text) => ({ text, note: "ugs." })) });
  assert.deepStrictEqual(entryGap(lines("mugriento", "Sucio"), memory, given), { panel: 2, line: 1, word: "sucio", language: "es", way: "produce", asked: false });
  assert.strictEqual(entryGap(lines("sucio", "mugriento"), memory, given)?.line, 0, "a second translation's first line too");
  assert.strictEqual(entryGap(lines("sucio"), memory, { ...given, resting: ["sucio"] }), null, "resting");
  assert.strictEqual(entryGap(lines("muy sucio"), memory, given), null, "the whole line or nothing");
  assert.strictEqual(entryGap(entry({ status: "ready", text: "sucio" }), memory, given)?.line, 0, "a plain line's panel");
  assert.strictEqual(entryGap({ ...lines("sucio"), short: false }, memory, given), null, "a reading has its own");
});

test("a dictionary entry leaves a line out only where a meaning of its card stands in the reader's own lines or the line's note", () => {
  const memory = learned(emptyMemory(), "sacar", "herausnehmen, bekommen");
  const entry = (own, note) => ({ short: true, panels: [{ code: "en", text: "extort" },
    { code: "de", status: "alternatives", alternatives: own.map((text) => ({ text, note: "" })) },
    { code: "es", status: "alternatives", alternatives: [{ text: "extorsionar", note: "" }, { text: "sacar", note }] }] });
  const given = { reader: "de", panel: 2, queue: queueOf(memory, "es", { now: START + 40 * DAY, rules: RULES }), rules: RULES, now: START + 40 * DAY };
  assert.strictEqual(entryGap(entry(["erpressen"], "durch Erpressung erlangen"), memory, given), null, "another sense of the word");
  assert.strictEqual(entryGap(entry(["erpressen", "herausnehmen"], ""), memory, given)?.line, 1, "a meaning among the reader's own lines");
  assert.strictEqual(entryGap(entry(["erpressen"], "etwas bekommen"), memory, given)?.line, 1, "a meaning in the line's note");
});

test("a dictionary entry of a word of the reader's own language never leaves out its first line, nor its only one", () => {
  const memory = learned(emptyMemory(), "sucio", "schmutzig");
  const entry = (es) => ({ short: true, panels: [{ code: "de", text: "schmutzig" }, { code: "es", ...es }] });
  const given = { reader: "de", panel: 1, queue: queueOf(memory, "es", { now: START + 40 * DAY, rules: RULES }), rules: RULES, now: START + 40 * DAY };
  const lines = (...texts) => entry({ status: "alternatives", alternatives: texts.map((text) => ({ text, note: "" })) });
  assert.deepStrictEqual(entryGap(lines("mugriento", "sucio"), memory, given), { panel: 1, line: 1, word: "sucio", language: "es", way: "produce", asked: true });
  assert.strictEqual(entryGap(lines("sucio", "mugriento"), memory, given), null, "the first line");
  assert.strictEqual(entryGap(entry({ status: "ready", text: "sucio" }), memory, given), null, "the only one");
});

test("the panels a word may be left out of: beside the reader's own language, as a translation or the original, never the text's language; the reader's own beside a text in another", () => {
  const panels = (...codes) => codes.map((code) => ({ code }));
  assert.deepStrictEqual(gapPanels({ panels: panels("en", "de", "es") }, "de"), [2, 1]);
  assert.deepStrictEqual(gapPanels({ panels: panels("de", "en", "es") }, "de"), [1, 2], "the reader's own text: its translations");
  assert.deepStrictEqual(gapPanels({ panels: panels("de", "es") }, "de"), [1], "of a reader with one language learned");
  assert.deepStrictEqual(gapPanels({ short: true, panels: panels("de", "es", "en") }, "de"), [1, 2]);
  assert.deepStrictEqual(gapPanels({ panels: panels("es", "de", "en") }, "de"), [2, 1], "the other translation first, then the reader's own");
  assert.deepStrictEqual(gapPanels({ panels: panels("es", "de") }, "de"), [1], "the reader's own translation of a text in a language learned");
  assert.deepStrictEqual(gapPanels({ short: true, panels: panels("es", "de") }, "de"), [], "never what was looked up");
  assert.deepStrictEqual(gapPanels({ panels: panels("en", "de", "en") }, "de"), [1]);
  assert.deepStrictEqual(gapPanels({ panels: panels("en", "fr", "es") }, "de"), [], "the reader's language nowhere");
});

test("a word left out rests for the day, uncovered or not; a panel asked for leaves one out at most every quarter of an hour, never in two readings running", () => {
  const now = new Date(2026, 11, 16, 14).getTime();
  let shown = withGapShown(noGapsShown(), { language: "es", word: "sucio", asked: false }, now);
  assert.deepStrictEqual(restingWords(shown, "es", now + 3600000), ["sucio"]);
  assert.deepStrictEqual(restingWords(shown, "fr", now), []);
  assert.deepStrictEqual(restingWords(shown, "es", now + DAY), [], "the next day");
  assert.ok(askedGapDue(shown, now), "a word of a translation read along holds none asked for back");
  shown = withGapShown(shown, { language: "es", word: "la abeja", asked: true }, now);
  assert.deepStrictEqual(restingWords(shown, "es", now), ["sucio", "la abeja"]);
  assert.ok(!askedGapDue(shown, now + ASKED_GAP_SPACING - 1));
  const later = (count) => Array.from({ length: count }).reduce(withReading, shown);
  assert.ok(!askedGapDue(later(1), now + ASKED_GAP_SPACING), "nor in the next reading, however late");
  assert.ok(askedGapDue(later(2), now + ASKED_GAP_SPACING), "one reading between");
  assert.ok(!askedGapDue(later(2), now + ASKED_GAP_SPACING - 1), "and the quarter of an hour gone");
  assert.deepStrictEqual(withGapShown(shown, { language: "es", word: "el néctar" }, now + DAY).words, [{ language: "es", word: "el néctar" }], "yesterday's forgotten");
});

test("in a first translation the word left out is cut by the hover's own units of the original", () => {
  const en = "The concert will take place in the theatre.";
  const range = (word) => ({ start: en.indexOf(word), end: en.indexOf(word) + word.length });
  const gap = { panel: 1, at: range("place"), answer: { panel: 0, start: 12, end: 18 }, meaning: "findet statt", reader: "de", word: "take place", language: "en", way: "produce", asked: true };
  const glance = { panels: [1, 2], reader: 0, sentences: [{ to: { start: 0, end: en.length }, units: [{ start: 12, end: 18, to: [range("take"), range("place")] }] }] };
  const covered = gapByAligner(gap, glance, ["Das Konzert findet im Theater statt.", en]);
  assert.strictEqual(en.slice(covered.at.start, covered.at.end), "take place");
  assert.strictEqual(gapByAligner(gap, { ...glance, panels: [2, 1] }, ["", en]), null, "nowhere the hover pairs");
});

test("where the text is in a language learned, the reader's own translation may hide what a word of it became, recalled from it", () => {
  const memory = learned(emptyMemory(), "la abeja", "die Biene", ["recognize"]);
  const state = reading([["es", OTHER], ["de", OWN]]);
  const pairs = { own: 1, other: 0, sentences: [{ own: { start: 0, end: OWN.length }, other: { start: 0, end: OTHER.length } }] };
  const gap = gapOf(memory, state, { pairs });
  assert.deepStrictEqual({ ...gap, at: OWN.slice(gap.at.start, gap.at.end) },
    { panel: 1, at: "Biene", answer: { panel: 0, start: 3, end: 8 }, meaning: "die Biene", reader: "de", word: "la abeja", language: "es", way: "recognize", asked: true, forms: ["abeja"] });
  assert.strictEqual(gapOf(learned(emptyMemory(), "la abeja", "die Biene"), state, { pairs }), null, "never asked from Spanish");
  const cut = gapByAligner(gap, { panels: [1], reader: 1, sentences: [{ to: { start: 0, end: OWN.length }, units: [{ start: 0, end: 8, to: [{ start: 0, end: 9 }] }] }] }, [OTHER, OWN]);
  assert.strictEqual(OWN.slice(cut.at.start, cut.at.end), "Die Biene", "cut as the hover lights it");
});

test("the panels that wait for a word: those with a word to leave out, a panel asked for only when one may be", () => {
  const memory = learned(learned(emptyMemory(), "la abeja", "die Biene", ["produce", "recognize"]), "sucio", "schmutzig", ["recognize"]);
  const now = START + 40 * DAY;
  const asking = (language) => ({ queue: queueOf(memory, language, { now, rules: RULES }), rules: RULES, now });
  const panels = (...codes) => ({ panels: codes.map((code) => ({ code })) });
  assert.deepStrictEqual(heldPanels(panels("en", "de", "es"), memory, "de", { asking }), [2], "into Spanish beside the reader's");
  assert.deepStrictEqual(heldPanels(panels("es", "de", "fr"), memory, "de", { asking }), [1], "nothing into French: from Spanish into the reader's own");
  assert.deepStrictEqual(heldPanels(panels("es", "de", "fr"), memory, "de", { asking, mayAsk: false }), [], "the reader's own is asked for");
  assert.deepStrictEqual(heldPanels(panels("de", "es"), memory, "de", { asking, mayAsk: false }), [], "so is the translation of their own text");
  assert.deepStrictEqual(heldPanels(panels("de", "es"), memory, "de", { asking }), [1]);
  assert.deepStrictEqual(heldPanels(panels("de", "es"), null, "de", { asking }), []);
});
