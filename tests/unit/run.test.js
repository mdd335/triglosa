import test from "node:test";
import assert from "node:assert";
import { CHECK_WAIT_MS, runText, sentenceFor, untangle } from "../../src/run.js";
import { glanceAt } from "../../src/glance.js";
import { readWords } from "../../src/platform/translation.js";

/* A German reader learning English and Spanish. */
const SETTINGS = {
  languages: ["de", "en", "es"],
  levels: {},
  show: { verbs: "foreign", terms: "foreign" },
  endpoint: "https://example.invalid/v1",
  model: "a-model",
  /* Most of these tests are about what the device does, so it goes first
     here; the default is tested on its own below. */
  translator: "device",
};

/* Indonesian: none of the eight languages' function words appear in it, and
   the device will not name it either — the case a reader runs into on any
   page outside the languages they configured. */
const UNNAMED = "ialah gagasan tentang sesuatu masyarakat tertindas dan terkawal "
  + "yang seringnya bertopengkan utopia, sebagaimana diperihalkan dalam buku-buku.";

/* A device that answers everything with a refusal, which is what it does for
   a language it cannot name. */
const noDevice = {
  running: async () => true,
  detect: async () => "",
  translate: async () => "",
  pairStatus: async () => "",
  canTranslate: async () => false,
};

/* A model that names the language the way one does — in the reader's
   language, not as a code — and translates whatever it is given. The
   translation call is the long one; the detection asks for twelve tokens. */
function model(name = "Niederländisch") {
  const asked = [];
  return {
    asked,
    async chat({ system, user, maxTokens }) {
      asked.push({ system, user, maxTokens });
      if (maxTokens <= 12) return name;
      return `übersetzt: ${user.slice(0, 12)}`;
    },
  };
}

/* The last state a run reported. */
async function run(options) {
  let last = null;
  const state = await runText(UNNAMED, { ...options, onChange: (s) => { last = s; } });
  return { state, last };
}

test("a text in a language nobody can name is still translated by the model", async () => {
  const llm = model();
  const { state } = await run({ settings: SETTINGS, translation: noDevice, llm });

  assert.strictEqual(state.source.code, "");
  assert.strictEqual(state.source.name, "Niederländisch");
  /* Every panel but the original is filled — by the model, standing in for
     a device that could not. */
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "ready");
    assert.match(panel.text, /^übersetzt: /);
    assert.strictEqual(panel.fallback, true);
  }
});

test("an unnamed language takes a panel of its own and no more than three", async () => {
  /* Three configured languages plus a text in a fourth is four languages and
     three panels: the original and the first two. */
  const { state } = await run({ settings: SETTINGS, translation: noDevice, llm: model() });
  assert.strictEqual(state.panels.length, 3);
  assert.deepStrictEqual(state.panels.map((panel) => panel.code), ["", "de", "en"]);
});

test("a language there is no pack for gets its terms and no verb table", async () => {
  /* The verb table is made of what only a pack knows, so it is not asked for.
     The terms are: the name, one translation per panel, and the list. */
  const llm = model();
  await run({ settings: SETTINGS, translation: noDevice, llm });
  assert.strictEqual(llm.asked.length, 4);
  assert.strictEqual(llm.asked.filter((call) => call.maxTokens <= 12).length, 1);
  assert.strictEqual(llm.asked.filter((call) => call.maxTokens === 800).length, 1, "the term list");
});

test("switched to the reader's own languages only, a language there is no pack for asks nothing more", async () => {
  const llm = model();
  await run({ settings: { ...SETTINGS, show: { verbs: "foreign", terms: "second" } }, translation: noDevice, llm });
  assert.strictEqual(llm.asked.length, 3);
});

test("without an endpoint the panels say what is missing", async () => {
  const { state } = await run({ settings: SETTINGS, translation: noDevice, llm: null });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "unknown-source");
    assert.strictEqual(panel.text, "");
  }
});

test("a pair the device refuses goes to the model", async () => {
  /* The device names the language but will not translate the pair — a pair
     that is supported and not downloaded, which is every pair of a language
     the reader never configured. */
  const device = { ...noDevice, detect: async () => "ru" };
  const llm = model();
  const { state } = await run({
    settings: { ...SETTINGS, show: { verbs: "never", terms: "never" } },
    translation: device,
    llm,
  });

  assert.strictEqual(state.source.code, "ru");
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "ready");
    assert.match(panel.text, /^übersetzt: /);
  }
});

/* What a panel says when nothing came of it. The two causes are different in
   kind and only one of them is the reader's to fix, so they may not share a
   status: "missing" carries the sentence about the device's language
   downloads, and that sentence is only true where the device was the only
   engine there was. */
test("a pair nothing could translate says so, and blames nobody", async () => {
  const llm = {
    async chat({ maxTokens }) {
      if (maxTokens <= 12) return "Niederländisch";
      throw new Error("the endpoint answered 500");
    },
  };
  const { state } = await run({
    settings: { ...SETTINGS, show: { verbs: "never", terms: "never" } },
    translation: noDevice,
    llm,
  });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "no-answer");
  }
});

test("without an endpoint a refused pair stays the device's own gap", async () => {
  /* The device names the language and will not translate the pair, and there
     is nothing to take over: the language downloads are exactly what is
     missing here, so this is the one case that keeps "missing". */
  const device = { ...noDevice, detect: async () => "ru", pairStatus: async () => "supported" };
  const { state } = await run({ settings: SETTINGS, translation: device, llm: null });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "missing");
  }
});

test("without an endpoint a pack that is there, or a pair Apple did not answer about, is no missing pack", async () => {
  /* Author 2026-11-30: the phone said the packs were missing while the
     settings showed them loaded. */
  for (const pair of ["installed", ""]) {
    const device = { ...noDevice, detect: async () => "ru", pairStatus: async () => pair };
    const { state } = await run({ settings: SETTINGS, translation: device, llm: null });
    for (const panel of state.panels.slice(1)) assert.strictEqual(panel.status, "no-answer", pair || "unknown");
  }
});

test("without an endpoint a pair Apple cannot do at all is not a missing pack", async () => {
  /* Sending the reader after a pack that does not exist was the old way. */
  const device = { ...noDevice, detect: async () => "ru", pairStatus: async () => "unsupported" };
  const { state } = await run({ settings: SETTINGS, translation: device, llm: null });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "unsupported");
  }
});

test("a dictionary entry the model did not give is translated by the device", async () => {
  /* No internet: the model fails, and a word is still worth a plain
     translation. The panel says who made it, because the reader chose the
     model. */
  const llm = {
    async chat({ maxTokens }) {
      if (maxTokens <= 12) return "es";
      throw new Error("the endpoint answered 500");
    },
  };
  const device = { ...noDevice, translate: async (from, to, text) => `${to}:${text}` };
  const state = await runText("meter la pata", {
    settings: SETTINGS,
    translation: device,
    llm,
    onChange: () => {},
  });
  assert.strictEqual(state.short, true);
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "ready");
    assert.strictEqual(panel.text, `${panel.code}:meter la pata`);
    assert.strictEqual(panel.fallback, true);
  }
});

test("Apple's word alone is written as a dictionary writes it, as the model's lines are", async () => {
  /* author 2026-11-05: "Rug" for "tapis", "To improve" for "mejorar". */
  const device = { ...noDevice, detect: async () => "es", translate: async (from, to) => ({ de: "Gelangweilt", en: "To get bored" })[to] };
  const state = await runText("aburrirse", { settings: { ...SETTINGS, endpoint: "" }, translation: device, llm: null, language: "es", onChange: () => {} });
  const text = (code) => state.panels.find((panel) => panel.code === code).text;
  assert.strictEqual(text("en"), "to get bored");
  assert.strictEqual(text("de"), "Gelangweilt", "German writes its nouns with a capital: the pack keeps what came");
  const named = await runText("Madrid", { settings: { ...SETTINGS, endpoint: "" }, translation: { ...device, translate: async () => "Madrid" }, llm: null, language: "es", onChange: () => {} });
  assert.strictEqual(named.panels.find((panel) => panel.code === "en").text, "Madrid", "a capital looked up stays one");
});

test("looked up in its sentence without a model, the word there stands first and the word alone under it", async () => {
  /* author 2026-11-05: "Betrieben" alone is "Operated", in its sentence
     "businesses" — two words of which one may be wrong over one. */
  const sentence = "Wir finden Personen, die bei 3 Betrieben eingetragen sind.";
  const start = sentence.indexOf("Betrieben");
  const device = {
    ...noDevice,
    detect: async () => "de",
    translate: async (from, to, text) => (text === "Betrieben"
      ? { en: "Operated", es: "operado" }[to]
      : { en: "We find people who are registered with 3 businesses.", es: "Encontramos personas registradas en 3 empresas." }[to]),
  };
  /* The aligner puts "Betrieben" (word 6) on "businesses" (word 8) and on
     "empresas" (word 5). */
  const aligner = { ready: async () => true, align: async (pairs) => pairs.map(({ target }) => (target.startsWith("We") ? [[6, 8]] : [[6, 5]])) };
  const settings = { ...SETTINGS, languages: ["es", "de", "en"], endpoint: "" };
  const state = await runText("Betrieben", { settings, translation: device, llm: null, aligner, language: "de",
    sentence: { text: sentence, start, end: start + "Betrieben".length }, onChange: () => {} });
  const panel = (code) => state.panels.find((entry) => entry.code === code);
  assert.deepStrictEqual(panel("en").alternatives.map((line) => line.text), ["businesses", "operated"],
    "the German noun's capital says nothing about the English word: written as the sentence's word is");
  assert.strictEqual(panel("en").status, "alternatives");
  assert.strictEqual(panel("en").engine, "device");
  /* Where the two agree, one line, as before. */
  assert.deepStrictEqual(panel("es").alternatives.map((line) => line.text), ["empresas", "operado"]);
  const agreeing = await runText("Betrieben", { settings, translation: { ...device, translate: async (from, to, text) => (text === "Betrieben" ? "businesses" : "We find people who are registered with 3 businesses.") },
    llm: null, aligner, language: "de", sentence: { text: sentence, start, end: start + "Betrieben".length }, onChange: () => {} });
  assert.strictEqual(agreeing.panels.find((entry) => entry.code === "en").text, "businesses");
  assert.strictEqual(agreeing.panels.find((entry) => entry.code === "en").alternatives, undefined);
  /* The same word, written as the sentence has it. */
  const saving = await runText("save", { settings: { ...settings, languages: ["de", "en", "es"] }, language: "en", llm: null, aligner: { ready: async () => true, align: async (pairs) => pairs.map(() => [[3, 3]]) },
    translation: { ...device, detect: async () => "en", translate: async (from, to, text) => (text === "save" ? { de: "Sparen", es: "ahorrar" }[to] : { de: "Wir müssen Geld sparen.", es: "Tenemos que ahorrar dinero." }[to]) },
    sentence: { text: "We need to save money.", start: 11, end: 15 }, onChange: () => {} });
  assert.strictEqual(saving.panels.find((entry) => entry.code === "de").text, "sparen");
  /* No aligner (the phone): the word alone, as before. */
  const phone = await runText("Betrieben", { settings, translation: device, llm: null, language: "de",
    sentence: { text: sentence, start, end: start + "Betrieben".length }, onChange: () => {} });
  assert.strictEqual(phone.panels.find((entry) => entry.code === "en").text, "Operated");
});

test("a dictionary entry without a model is the device's translation, not a stand-in", async () => {
  const device = { ...noDevice, detect: async () => "es", translate: async (from, to, text) => `${to}:${text}` };
  const state = await runText("meter la pata", {
    settings: SETTINGS,
    translation: device,
    llm: null,
    onChange: () => {},
  });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "ready");
    assert.strictEqual(panel.fallback, false);
  }
});

test("a dictionary entry neither engine gave names no language pack while a model is set", async () => {
  /* With an endpoint the model has tried and failed too, so the downloads
     are not the thing to point at. */
  const llm = {
    async chat({ maxTokens }) {
      if (maxTokens <= 12) return "es";
      throw new Error("the endpoint answered 500");
    },
  };
  const state = await runText("meter la pata", {
    settings: SETTINGS,
    translation: noDevice,
    llm,
    onChange: () => {},
  });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "no-answer");
  }
});

test("a model that cannot be reached does not stop the device from translating", async () => {
  const llm = { async chat() { const e = new Error("Failed to fetch"); e.fault = { kind: "unreachable" }; throw e; } };
  const device = { ...noDevice, translate: async (from, to, text) => `${to}:${text}` };
  const state = await runText("soslayable", {
    settings: SETTINGS,
    translation: device,
    llm,
    onChange: () => {},
  });
  assert.strictEqual(state.fault.kind, "unreachable");
  assert.strictEqual(state.source.code, "");
});

test("a model out of reach and a pack not downloaded: the panel names the pack", async () => {
  /* Apple steps in for the model, but only with a pack on this device;
     offline the model fails, and the pack is what the reader can fix. */
  const llm = { async chat() { const e = new Error("Failed to fetch"); e.fault = { kind: "unreachable" }; throw e; } };
  const device = { ...noDevice, detect: async () => "ru", pairStatus: async () => "supported" };
  const { state } = await run({ settings: { ...SETTINGS, show: { verbs: "never", terms: "never" } }, translation: device, llm });
  for (const panel of state.panels.slice(1)) assert.strictEqual(panel.status, "missing");
  assert.strictEqual(state.fault.kind, "unreachable");
});

test("a model out of reach and a pack there: still only that nothing came", async () => {
  const llm = { async chat() { const e = new Error("Failed to fetch"); e.fault = { kind: "unreachable" }; throw e; } };
  for (const pair of ["installed", "unsupported"]) {
    const device = { ...noDevice, detect: async () => "ru", pairStatus: async () => pair };
    const { state } = await run({ settings: { ...SETTINGS, show: { verbs: "never", terms: "never" } }, translation: device, llm });
    for (const panel of state.panels.slice(1)) assert.strictEqual(panel.status, "no-answer", pair);
  }
});

test("a helper that is not there is not a language pack that is missing", async () => {
  /* Nothing to take over and nothing answering: the download the other
     message points at would not help, because there is nothing to download
     it into. */
  const away = { ...noDevice, running: async () => false, detect: async () => "ru" };
  const { state } = await run({ settings: SETTINGS, translation: away, llm: null });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "no-device");
  }
});

test("an iPhone too old for Apple's translation is told apart from one that does not answer", async () => {
  const old = { ...noDevice, running: async () => false, tooOld: () => true, detect: async () => "ru" };
  const { state } = await run({ settings: SETTINGS, translation: old, llm: null });
  for (const panel of state.panels.slice(1)) assert.strictEqual(panel.status, "old-system");
});

test("a panel that came to nothing says why, where the reason is known", async () => {
  /* "Nothing answers at this address" is worth more to the reader than "no
     answer came back", and by this point the seam has classified it. */
  const llm = {
    async chat({ maxTokens }) {
      if (maxTokens <= 12) return "Niederländisch";
      const error = new Error("Failed to fetch");
      error.fault = { kind: "unreachable" };
      throw error;
    },
  };
  const { state } = await run({
    settings: { ...SETTINGS, show: { verbs: "never", terms: "never" } },
    translation: noDevice,
    llm,
  });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "no-answer");
    assert.strictEqual(panel.fault.kind, "unreachable");
  }
});

test("a verb section whose question failed does not claim the text has no verbs", async () => {
  /* Measured by looking: with a dead endpoint the section said "keine Verben
     gefunden" about a sentence full of them. The first of the two verb stages
     had swallowed its own failure and answered with an empty list, which is
     an answer — and a wrong one. */
  const llm = {
    async chat({ maxTokens, system }) {
      if (maxTokens <= 12) return "es";
      if (/verb/i.test(system)) throw new Error("the endpoint answered 500");
      return "übersetzt";
    },
  };
  let state = null;
  await runText("Ayer el gobierno impugnó el acuerdo y provocó un revuelo.", {
    settings: { ...SETTINGS, show: { verbs: "foreign", terms: "never" } },
    translation: noDevice,
    llm,
    onChange: (s) => { state = s; },
  });
  assert.strictEqual(state.verbs, null, "no answer, rather than an empty one");
  assert.strictEqual(typeof state.status.verbs, "object", "and the section says why");
  assert.ok(state.fault, "the reason is recorded once for the whole run");
});

/* Who translates first is the reader's to decide, and the other engine steps
   in wherever the first one cannot. Where that happened the panel carries it,
   because the reader chose one of them for a reason. */
const RUSSIAN = { ...noDevice, detect: async () => "ru", translate: async () => "vom Gerät" };
const QUIET = { verbs: "never", terms: "never" };

test("handed to the device, the device translates first, and nothing is flagged", async () => {
  const llm = model();
  const { state } = await run({ settings: { ...SETTINGS, show: QUIET, glance: false, translator: "device" }, translation: RUSSIAN, llm });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.text, "vom Gerät");
    assert.strictEqual(panel.engine, "device");
    assert.strictEqual(panel.fallback, false);
  }
  assert.strictEqual(llm.asked.filter((call) => call.maxTokens > 12).length, 0);
});

test("by default the model translates and the device is not asked", async () => {
  let asked = 0;
  const device = { ...RUSSIAN, translate: async () => { asked += 1; return "vom Gerät"; } };
  const { state } = await run({
    settings: { ...SETTINGS, show: QUIET, translator: undefined },
    translation: device,
    llm: model(),
  });
  for (const panel of state.panels.slice(1)) {
    assert.match(panel.text, /^übersetzt: /);
    assert.strictEqual(panel.engine, "model");
    assert.strictEqual(panel.model, "a-model", "named as it was when written");
    assert.strictEqual(panel.fallback, false);
  }
  assert.strictEqual(asked, 0);
});

test("a model that fails hands the panel to the device, and the panel says so", async () => {
  const llm = {
    async chat({ maxTokens }) {
      if (maxTokens <= 12) return "ru";
      throw new Error("the endpoint answered 500");
    },
  };
  const { state } = await run({
    settings: { ...SETTINGS, show: QUIET, translator: "model" },
    translation: RUSSIAN,
    llm,
  });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "ready");
    assert.strictEqual(panel.text, "vom Gerät");
    assert.strictEqual(panel.engine, "device");
    assert.strictEqual(panel.fallback, true);
  }
});

test("a device that refuses hands the panel to the model, and the panel says so", async () => {
  const device = { ...noDevice, detect: async () => "ru" };
  const { state } = await run({ settings: { ...SETTINGS, show: QUIET, translator: "device" }, translation: device, llm: model() });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.engine, "model");
    assert.strictEqual(panel.fallback, true);
  }
});

test("handed to the model with no endpoint, the device translates and is not a stand-in", async () => {
  /* Without a model there was no choice to honour: the device is the only
     engine, and the line under the panels already says what a model adds. */
  const { state } = await run({
    settings: { ...SETTINGS, show: QUIET, translator: "model" },
    translation: RUSSIAN,
    llm: null,
  });
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.text, "vom Gerät");
    assert.strictEqual(panel.fallback, false);
  }
});

/* The hover's alignment: what each word of the original became in the
   reader's own panel. Asked last, one question per sentence, and never where
   there is nothing for it to say. */
const TWO_SENTENCES = "Он пришёл домой. Кошка спала.";
const TWO_TRANSLATED = {
  ...noDevice,
  detect: async () => "ru",
  translate: async (from, to) => (to === "de" ? "Er kam nach Hause. Die Katze schlief." : "He came home. The cat slept."),
};

/* A third panel whose translation does not come apart into as many sentences
   as the original: the sentences are paired in groups both agree on. */
const ONE_SENTENCE_ENGLISH = {
  ...TWO_TRANSLATED,
  translate: async (from, to) => (to === "de" ? "Er kam nach Hause. Die Katze schlief." : "He came home and the cat slept."),
};

function aligning(answer = (user) => {
  if (user.includes("Он пришёл")) return "Он | Er | He\nпришёл | kam | came\nдомой | nach Hause | home";
  return "Кошка | Die Katze | The cat\nспала | schlief | slept";
}) {
  const asked = [];
  return {
    asked,
    async chat({ system, user, maxTokens }) {
      asked.push({ system, user });
      if (maxTokens <= 12) return "ru";
      if (system.includes("hovering")) return answer(user);
      return "übersetzt";
    },
  };
}

/* The word aligner in the shell, as the run sees it: every word linked to
   the word in the same place, which is right for these two sentences. */
function aligner({ ready = true, fail = false } = {}) {
  const asked = [];
  return {
    asked,
    ready: async () => ready,
    async align(pairs) {
      asked.push(pairs);
      if (fail) throw new Error("the model would not load");
      return pairs.map(({ source }) => source.split(" ").map((_, index) => [index, index + (source.startsWith("Кошка") ? 1 : 0)]));
    },
  };
}

test("with the word aligner the hover asks the model nothing, and does not wait for the rest", async () => {
  const llm = aligning();
  const words = aligner();
  const state = await runText(TWO_SENTENCES, {
    settings: { ...SETTINGS, show: QUIET },
    translation: TWO_TRANSLATED,
    llm,
    aligner: words,
    onChange: () => {},
  });
  assert.strictEqual(llm.asked.filter((call) => call.system.includes("hovering")).length, 0);
  assert.strictEqual(words.asked.length, 1, "every sentence in one go");
  assert.strictEqual(words.asked[0].length, 6, "two sentences, each against both translations, and the other one against the reader's");
  assert.deepStrictEqual(words.asked[0][2], { source: "He came home.", target: "Er kam nach Hause." });
  assert.deepStrictEqual(state.glance.panels, [1, 2]);
  const cat = state.glance.sentences.flatMap((sentence) => sentence.units)
    .find((unit) => TWO_SENTENCES.slice(unit.start, unit.end) === "Кошка");
  assert.strictEqual(cat.gloss, "Die Katze");
  assert.strictEqual(cat.second.gloss, "The cat");
  assert.strictEqual(state.panels[1].text.slice(cat.to[0].start, cat.to[0].end), "Die Katze");
  /* Over the third panel, its own words grouped and laid over the reader's
     straight, with the words of the source text it renders. */
  const english = state.panels[2].text;
  const over = glanceAt(state.glance, "second", english.indexOf("came"));
  assert.ok(over.third);
  assert.strictEqual(over.gloss, "Er kam");
  assert.strictEqual(english.slice(over.start, over.end), "He came");
  assert.deepStrictEqual(over.source.map((range) => TWO_SENTENCES.slice(range.start, range.end)), ["Он пришёл"]);
});

test("a text in a language without a pack is aligned too: hover and marks", async () => {
  /* author 2026-11-15: every language is marked, not only the eight. */
  const words = aligner();
  const state = await runText(TWO_SENTENCES, {
    settings: { ...SETTINGS, show: QUIET },
    translation: TWO_TRANSLATED,
    llm: aligning(),
    aligner: words,
    language: "nl",
    onChange: () => {},
  });
  assert.strictEqual(state.source.code, "");
  assert.strictEqual(words.asked.length, 1);
  assert.ok(state.links, "the marks have their places");
  assert.ok(state.glance, "and the hover");
});

test("an aligner without its model, or one that fails, leaves no hover, and the model is not asked about it", async () => {
  /* author 2026-11-05: the hover is the aligner's alone. */
  for (const words of [aligner({ ready: false }), aligner({ fail: true })]) {
    const llm = aligning();
    const state = await runText(TWO_SENTENCES, {
      settings: { ...SETTINGS, show: QUIET },
      translation: TWO_TRANSLATED,
      llm,
      aligner: words,
      onChange: () => {},
    });
    assert.strictEqual(llm.asked.filter((call) => call.system.includes("hovering")).length, 0);
    assert.strictEqual(state.glance, null);
  }
  const without = await runText(TWO_SENTENCES, { settings: { ...SETTINGS, show: QUIET }, translation: TWO_TRANSLATED, llm: aligning(), onChange: () => {} });
  assert.strictEqual(without.glance, null, "no aligner at all, as on a phone");
});

test("with the word aligner the hover works without an AI model, and is not promised where it fails", async () => {
  const state = await runText(TWO_SENTENCES, {
    settings: { ...SETTINGS, show: QUIET, endpoint: "" },
    translation: TWO_TRANSLATED,
    llm: null,
    aligner: aligner(),
    onChange: () => {},
  });
  assert.ok(state.glance.sentences.every((sentence) => sentence.units.length));
  const failed = await runText(TWO_SENTENCES, {
    settings: { ...SETTINGS, show: QUIET, endpoint: "" },
    translation: TWO_TRANSLATED,
    llm: null,
    aligner: aligner({ fail: true }),
    onChange: () => {},
  });
  assert.strictEqual(failed.glance, null);
});

test("with the sign switched off the hover is worked out all the same: its places still light up", async () => {
  const off = aligner();
  const state = await runText(TWO_SENTENCES, { settings: { ...SETTINGS, show: QUIET, glance: false }, translation: TWO_TRANSLATED, llm: aligning(), aligner: off, onChange: () => {} });
  assert.strictEqual(off.asked.length, 1);
  assert.ok(state.glance?.sentences?.length, "the places are known");
  assert.deepStrictEqual(state.links.panels, [1, 2]);
  const short = aligner();
  await runText("Кошка", { settings: { ...SETTINGS, show: QUIET }, translation: TWO_TRANSLATED, llm: aligning(), aligner: short, onChange: () => {} });
  assert.strictEqual(short.asked.length, 0, "a single word has no sentences to align");
});

/* A model that names two terms — one of a single word, one of two — and
   says where a term went when asked. */
function withTerms(terms = "спала | schlief | im Schlaf liegen, ruhen\nпришёл домой | kam nach Hause | die Rückkehr in die eigene Wohnung") {
  const asked = [];
  return {
    asked,
    async chat({ system, user, maxTokens }) {
      asked.push({ system, user });
      if (maxTokens <= 12) return "ru";
      if (system.includes("You align words")) {
        /* For the single word it names the other occurrence's neighbour, so
           that a test can tell whose answer was taken. */
        return user.split("\n").filter((line) => line.startsWith("Words:")).join("").includes("спала")
          ? "пришёл домой | kam + nach + Hause | came + home\nспала | Katze | cat"
          : "пришёл домой | kam + nach + Hause | came + home";
      }
      if (system.includes("FORMAT - one line per item")) return terms;
      return "";
    },
  };
}
const TERMS_ONLY = { verbs: "never", terms: "foreign" };
const linking = (llm) => llm.asked.filter((call) => call.system.includes("You align words"));

test("every term, of one word or several, is placed by the aligner and the model is never asked where", async () => {
  /* Author 2026-11-13, run eighty-four: the places are the aligner's alone. */
  const llm = withTerms();
  const state = await runText(TWO_SENTENCES, {
    settings: { ...SETTINGS, show: TERMS_ONLY, levels: { ru: "A1" } },
    translation: TWO_TRANSLATED,
    llm,
    aligner: aligner(),
    onChange: () => {},
  });
  assert.deepStrictEqual(state.words.map((word) => word.text), ["пришёл домой", "спала"]);
  assert.strictEqual(linking(llm).length, 0);
  assert.deepStrictEqual(state.wordAlign.a, [["kam nach"], ["schlief"]]);
  assert.deepStrictEqual(state.wordAlign.b, [["came home"], ["slept"]]);
  assert.strictEqual(state.wordAlign.by, "aligner");
  /* Whereabouts each stands, for telling two occurrences of a word apart. */
  assert.deepStrictEqual(state.wordAlign.near.a, [state.panels[1].text.indexOf("kam"), state.panels[1].text.indexOf("schlief")]);
});

test("a term's mark grows by the neighbour whose strongest partner is inside it", async () => {
  /* "Hause" is linked to nothing, and holds on to "домой" most: it is the
     term's. "Er" holds on to "Он", outside it, and stays out. */
  const grown = {
    ready: async () => true,
    async align(pairs) {
      return pairs.map(({ source, target }) => ({
        links: source.split(" ").map((_, index) => [index, index + (source.startsWith("Кошка") ? 1 : 0)]),
        best: target.split(" ").map((_, index) => (source.startsWith("Кошка") ? Math.max(0, index - 1) : Math.min(index, 2))),
      }));
    },
  };
  const state = await runText(TWO_SENTENCES, {
    settings: { ...SETTINGS, show: TERMS_ONLY, levels: { ru: "A1" } },
    translation: TWO_TRANSLATED,
    llm: withTerms(),
    aligner: grown,
    onChange: () => {},
  });
  assert.deepStrictEqual(state.wordAlign.a[0], ["kam nach Hause"]);
});

test("without an aligner no term is marked in a translation, and the model is not asked where", async () => {
  for (const words of [null, aligner({ fail: true })]) {
    const llm = withTerms();
    const state = await runText(TWO_SENTENCES, {
      settings: { ...SETTINGS, show: TERMS_ONLY, levels: { ru: "A1" } },
      translation: TWO_TRANSLATED,
      llm,
      aligner: words,
      onChange: () => {},
    });
    assert.strictEqual(linking(llm).length, 0);
    assert.strictEqual(state.wordAlign, null);
    assert.strictEqual(state.words.length, 2, "the terms themselves are there");
  }
});

test("the hover's alignment is not asked where it has nothing to say", async () => {
  const hovering = async (settings, translation, text = TWO_SENTENCES) => {
    const words = aligner();
    const state = await runText(text, { settings, translation, llm: aligning(), aligner: words, onChange: () => {} });
    return { state, asked: words.asked.length };
  };
  const short = await hovering({ ...SETTINGS, show: QUIET }, TWO_TRANSLATED, "Кошка");
  assert.deepStrictEqual([short.state.glance, short.asked], [null, 0], "a single word");
});

test("a third panel that joins two sentences is aligned too, the reader's panel joined alike", async () => {
  const words = aligner();
  const state = await runText(TWO_SENTENCES, {
    settings: { ...SETTINGS, show: QUIET },
    translation: ONE_SENTENCE_ENGLISH,
    llm: aligning(),
    aligner: words,
    onChange: () => {},
  });
  assert.deepStrictEqual(state.glance.panels, [1, 2]);
  assert.strictEqual(words.asked[0].length, 3, "one group: against both panels, and the third against the reader's");
  assert.deepStrictEqual(words.asked[0].map((pair) => pair.target),
    ["Er kam nach Hause. Die Katze schlief.", "He came home and the cat slept.", "Er kam nach Hause. Die Katze schlief."]);
  assert.ok(state.glance.sentences.every((sentence) => sentence.units.length));
});

/* A text in the reader's own language: their language is the original, both
   panels are foreign, and the sign over either is the source text's own words. */
test("a text in the reader's own language is aligned with both translations", async () => {
  const german = {
    ...noDevice,
    detect: async () => "de",
    translate: async (from, to) => (to === "en" ? "He came home. The cat slept." : "Он пришёл домой. Кошка спала."),
  };
  const words = aligner();
  const state = await runText("Er kam nach Hause. Die Katze schlief.", {
    settings: { ...SETTINGS, show: QUIET, languages: ["de", "en", "ru"] },
    translation: german,
    llm: aligning(),
    aligner: words,
    onChange: () => {},
  });
  assert.strictEqual(state.glance.reader, 0, "the original itself holds the reader's language");
  assert.deepStrictEqual(state.glance.panels, [1, 2]);
  assert.strictEqual(words.asked[0].length, 4, "no third panel of its own: both are laid over the source text");
  const cat = state.glance.sentences[1].units.find((unit) => unit.gloss === "The cat");
  assert.ok(cat?.second?.to.length);
});

test("a language the reader chose is not detected again, and the questions name it", async () => {
  const llm = model();
  const { state } = await run({ settings: SETTINGS, translation: noDevice, llm, language: "fa", guesses: ["ar", "ur"] });

  /* No twelve-token question: detection was not asked. */
  assert.ok(!llm.asked.some((a) => a.maxTokens <= 12));
  assert.strictEqual(state.source.code, "");
  assert.strictEqual(state.source.iso, "fa");
  assert.deepStrictEqual(state.source.guesses, ["ar", "ur"]);
  assert.strictEqual(state.panels[0].code, "");
  assert.strictEqual(state.panels[0].iso, "fa");
  /* The terms question says Persian, not "an unknown language". */
  const terms = llm.asked.find((a) => /^Text \(/.test(a.user));
  assert.ok(terms, "the terms were asked");
  assert.match(terms.user, /^Text \(Persian\)/);
  /* Nothing a pack would answer: no verb question. */
  assert.strictEqual(state.verbs, null);
});

test("a supported language the reader chose is that language, with its panels", async () => {
  const llm = model();
  const { state } = await run({ settings: SETTINGS, translation: noDevice, llm, language: "es" });

  assert.ok(!llm.asked.some((a) => a.maxTokens <= 12));
  assert.strictEqual(state.source.code, "es");
  assert.strictEqual(state.source.by, "reader", "the heading's hover says who named it");
  assert.deepStrictEqual(state.panels.map((p) => p.code), ["es", "de", "en"]);
  assert.strictEqual(state.panels[0].iso, undefined);

  /* Named by the sentence it was looked up in, it keeps who named that. */
  const found = await run({ settings: SETTINGS, translation: noDevice, llm: model(), language: "es", languageBy: "model" });
  assert.deepStrictEqual([found.state.source.by, found.state.source.model], ["model", "a-model"]);
});

test("a looked-up word takes its sentence along, named by the sentence's language", async () => {
  const paragraph = "El mercado abrió temprano. Los comerciantes del barrio dudaban de que llegaran clientes con una tormenta y un viento tan fuertes.";
  const found = await sentenceFor("comerciantes", { text: paragraph, at: paragraph.indexOf("comerciantes") },
    { settings: SETTINGS, translation: noDevice, llm: null });
  assert.strictEqual(found.detected.code, "es", "named by the sentence's function words, nobody asked");
  assert.strictEqual(found.detected.by, "text");
  assert.strictEqual(found.text, "Los comerciantes del barrio dudaban de que llegaran clientes con una tormenta y un viento tan fuertes.");
  assert.strictEqual(found.text.slice(found.start, found.end), "comerciantes");
});

test("a word of another of the reader's languages is looked up in that one, its sentence going along", async () => {
  const paragraph = "I tried to encender the stove, but it would not light at all.";
  const around = { text: paragraph, at: paragraph.indexOf("encender") };
  const verdicts = { encender: { de: { there: true, known: false }, en: { there: true, known: false }, es: { there: true, known: true } } };
  const found = await sentenceFor("encender", around, { settings: SETTINGS, translation: noDevice, llm: null, speller: speller(verdicts) });
  assert.strictEqual(found.code, "en", "the sentence is English");
  assert.deepStrictEqual([found.detected.code, found.detected.by], ["es", "text"]);
  assert.strictEqual(found.text, paragraph);

  /* A word the sentence's dictionaries know stays in the sentence's language. */
  const loan = { encender: { ...verdicts.encender, en: { there: true, known: true } } };
  const kept = await sentenceFor("encender", around, { settings: SETTINGS, translation: noDevice, llm: null, speller: speller(loan) });
  assert.strictEqual(kept.detected.code, "en");
  /* Where a dictionary that would tell is missing, the model is asked. */
  const missing = { encender: { de: { there: true, known: false }, en: { there: false, known: false }, es: { there: false, known: false } } };
  const asked = [];
  const llm = { async chat({ system, user }) { asked.push({ system, user }); return system.startsWith("You name the language of a word") ? "es" : "en"; } };
  const byModel = await sentenceFor("encender", around, { settings: SETTINGS, translation: null, llm, speller: speller(missing) });
  assert.deepStrictEqual([byModel.code, byModel.detected.code], ["en", "es"]);
  const question = asked.find((q) => q.system.startsWith("You name the language of a word"));
  assert.ok(question.user.includes(paragraph) && question.user.endsWith("Input: encender"));
  /* The dictionaries telling, the model is not asked. */
  asked.length = 0;
  await sentenceFor("encender", around, { settings: SETTINGS, translation: null, llm, speller: speller(verdicts) });
  assert.ok(!asked.some((q) => q.system.startsWith("You name the language of a word")));
  /* Nor without a checker. */
  const alone = await sentenceFor("encender", around, { settings: SETTINGS, translation: noDevice, llm: null });
  assert.strictEqual(alone.detected.code, "en");
});

test("a word in a sentence of another language gets its term asked about the word alone", async () => {
  const asked = [];
  const llm = {
    async chat({ system, user }) {
      asked.push({ system, user });
      if (system.startsWith("You help")) return "NONE";
      return "einschalten | ";
    },
  };
  const settings = { ...SETTINGS, translator: "model", show: { verbs: "off", terms: "all" } };
  const sentence = { text: "I tried to encender the stove.", start: 11, end: 19, code: "en" };
  const state = await runText("encender", { settings, translation: noDevice, llm, language: "es", languageBy: "text", sentence, onChange: () => {} });
  assert.strictEqual(state.sentence.apart, true);
  const term = asked.find((q) => q.system.startsWith("You help"));
  assert.ok(term && !term.user.includes("stove"), "the term is asked without the English sentence");
  const entry = asked.find((q) => q.user.startsWith("Source: Spanish"));
  assert.ok(entry.user.includes("I tried to encender the stove."), "the entry still has its sentence");

  const same = await runText("encender", { settings, translation: noDevice, llm, language: "es", languageBy: "text", sentence: { ...sentence, code: "es" }, onChange: () => {} });
  assert.ok(!same.sentence.apart);
});

test("a looked-up word with nothing around it goes alone", async () => {
  const options = { settings: SETTINGS, translation: noDevice, llm: null };
  assert.strictEqual(await sentenceFor("Einstellungen", null, options), null);
  assert.strictEqual(await sentenceFor("Einstellungen", { text: "Einstellungen", at: 0 }, options), null);
});

test("a dictionary entry is one question per panel, with the sentence where there is one", async () => {
  const llm = model();
  const sentence = { text: "Je cherche une prise pour mon ordinateur.", start: 14, end: 19 };
  const state = await runText("prise", {
    settings: { ...SETTINGS, translator: "model" },
    translation: noDevice,
    llm,
    language: "fr",
    sentence,
    onChange: () => {},
  });
  /* The word's base form, for the vocabulary, is a question of its own. */
  const entries = llm.asked.filter((call) => !isTermQuestion(call) && !call.system.includes("Name its word class"));
  assert.strictEqual(entries.length, 2, "no definition in front: one question per panel");
  assert.ok(entries.every((call) => call.user.includes("The input stands in this sentence: Je cherche une prise")));
  assert.deepStrictEqual(state.sentence, sentence);

  const alone = model();
  await runText("prise", { settings: SETTINGS, translation: noDevice, llm: alone, language: "fr", onChange: () => {} });
  assert.ok(alone.asked.every((call) => !call.user.includes("sentence")), "without one, the word alone");
});

/* ---- the one term under a dictionary entry ---- */

const isTermQuestion = (call) => call.system.includes("WHAT COUNTS:");

/* A model that gives every entry a line and answers the term question with
   `term`, recording what was asked in the order it was asked. */
function lookupModel(term) {
  const asked = [];
  return {
    asked,
    async chat(call) {
      asked.push(call);
      return isTermQuestion(call) ? term : "Steckdose | Stromnetz";
    },
  };
}

const lookUp = (word, llm, { sentence = null, settings = {} } = {}) => runText(word, {
  settings: { ...SETTINGS, translator: "model", ...settings },
  translation: noDevice,
  llm,
  language: "es",
  sentence,
  onChange: () => {},
});

test("a dictionary entry asks for one term, after the upper panel and beside the lower one", async () => {
  const llm = lookupModel("zascandil | Wichtigtuer | jemand, der sich überall einmischt; umgangssprachlich");
  const state = await lookUp("zascandil", llm);
  assert.deepStrictEqual(llm.asked.slice(0, 3).map(isTermQuestion), [false, false, true],
    "the upper panel alone, then the lower panel's question sent before the term's");
  const [term] = llm.asked.filter(isTermQuestion);
  assert.ok(term.system.includes("At most 1 item"));
  assert.ok(term.user.startsWith("Text (Spanish): zascandil"), "without a sentence the text is the word");
  assert.ok(!term.user.includes("Looked up"));
  assert.ok(term.user.endsWith(`\nShown: ${state.panels[1].alternatives.map((line) => (line.note ? `${line.text} (${line.note})` : line.text)).join("; ")}\nWrite <meaning> and <note> in German.`),
    "the entry in the reader's language goes along, as it stands (run 76)");
  assert.ok(term.system.includes('given as "Shown"'));
  assert.deepStrictEqual(state.words.map((word) => [word.text, word.meaning]), [["zascandil", "Wichtigtuer"]]);
  assert.strictEqual(state.status.words, "");
});

test("in its sentence the term may reach past the looked-up word, never beside it", async () => {
  const sentence = { text: "Otra vez metí la pata delante de todos.", start: 17, end: 21 };
  const reached = lookupModel("metí la pata | sich blamieren | einen peinlichen Fehler machen; umgangssprachlich");
  const state = await lookUp("pata", reached, { sentence });
  const [term] = reached.asked.filter(isTermQuestion);
  assert.ok(term.user.includes("Text (Spanish): Otra vez metí la pata delante de todos."));
  assert.ok(term.user.includes("Looked up: pata"));
  assert.ok(term.system.includes("The item must contain at least one of them"));
  assert.deepStrictEqual(state.words.map((word) => word.text), ["metí la pata"]);

  const beside = lookupModel("delante de todos | vor allen | in aller Öffentlichkeit");
  assert.deepStrictEqual((await lookUp("pata", beside, { sentence })).words, [],
    "a phrase next to the word is the sentence's, not the word's");
});

test("a looked-up word's base form is named for the vocabulary, by its term where that is the word, else asked", async () => {
  /* No term below the entry: the base form is asked as a term's is. */
  const asked = [];
  const classing = { asked, async chat(call) {
    asked.push(call);
    if (isTermQuestion(call)) return "NONE";
    if (call.system.includes("Name its word class")) return "noun | plural | masculine | oso";
    return "Bären | Bär";
  } };
  const state = await lookUp("los osos", classing);
  assert.strictEqual(state.lookupBase, "oso");

  /* The term below is the looked-up word: its base form serves, nothing more is asked. */
  const term = lookupModel("zascandil | Wichtigtuer | jemand");
  const kept = await lookUp("zascandil", term);
  assert.strictEqual(kept.words[0].text, "zascandil");
  const classQuestions = term.asked.filter((call) => call.system.includes("Name its word class")).length;
  assert.ok(classQuestions <= 1, "the term's own class question, none for the button");
});

test("a dictionary entry asks for no term where terms are off or there is no model", async () => {
  const off = lookupModel("zascandil | Wichtigtuer | jemand");
  const state = await lookUp("zascandil", off, { settings: { show: { verbs: "foreign", terms: "never" } } });
  assert.ok(!off.asked.some(isTermQuestion));
  assert.deepStrictEqual([state.words, state.status.words], [null, ""]);

  /* Without a model the looked-up word's row stands all the same, from what
     the machine says: its meaning from the reader's panel, nothing that
     explains, no base form where the tagger says nothing. */
  const device = { ...noDevice, translate: async (from, to, text) => `${to}:${text}` };
  const dictionary = { has: async () => false };
  const plain = await runText("zascandil", { settings: SETTINGS, translation: device, llm: null, language: "es", dictionary, onChange: () => {} });
  assert.deepStrictEqual([plain.words, plain.status.words],
    [[{ text: "zascandil", meaning: "de:zascandil", note: "", device: true, dictionary: "" }], ""]);
  const hidden = await runText("zascandil", { settings: { ...SETTINGS, show: { verbs: "foreign", terms: "never" } }, translation: device, llm: null, language: "es", dictionary, onChange: () => {} });
  assert.strictEqual(hidden.words, null);
  /* Without Apple's tools (Windows) nothing is drawn in its place. */
  const windows = await runText("zascandil", { settings: SETTINGS, translation: device, llm: null, language: "es", onChange: () => {} });
  assert.strictEqual(windows.words, null);
});

test("without a model a looked-up verb form gets the tagger's base form and Apple's dictionary", async () => {
  const words = {
    "gingen": "0\t6\tgehen\tVerb",
  };
  const device = {
    ...noDevice,
    translate: async (from, to, text) => (to === "en" ? "went" : `${to}:${text}`),
    words: async (code, text) => readWords(code === "de" ? words[text] || "" : text === "went" ? "0\t4\tgo\tVerb" : ""),
  };
  const speller = { check: async (list, languages) => Object.fromEntries(list.map((word) => [word, Object.fromEntries(languages.map((code) => [code, { there: true, known: true }]))])) };
  const dictionary = { has: async (term) => term === "gehen" };
  const settings = { ...SETTINGS, languages: ["en", "de"], levels: { de: "B1" } };
  const state = await runText("gingen", { settings, translation: device, llm: null, language: "de", speller, dictionary, onChange: () => {} });
  assert.deepStrictEqual(state.words,
    [{ text: "gingen", meaning: "to go", note: "", device: true, dictionary: "gehen", verb: { infinitive: "gehen", form: "gingen" } }]);
});

test("without a model a looked-up verb's meaning holds the panel's verb beside Apple's translation of its base form", async () => {
  const device = {
    ...noDevice,
    translate: async (from, to, text) => (text === "gehen" ? "to walk" : "went"),
    words: async (code, text) => readWords({ gingen: "0\t6\tgehen\tVerb", went: "0\t4\tgo\tVerb", walk: "0\t4\twalk\tVerb" }[text] || ""),
  };
  const speller = { check: async (list, languages) => Object.fromEntries(list.map((word) => [word, Object.fromEntries(languages.map((code) => [code, { there: true, known: true }]))])) };
  const settings = { ...SETTINGS, languages: ["en", "de"], levels: { de: "B1" } };
  const state = await runText("gingen", { settings, translation: device, llm: null, language: "de", speller, dictionary: { has: async () => false }, onChange: () => {} });
  assert.strictEqual(state.words[0].meaning, "to go, to walk");
});

test("a term question that failed says so, and the entry stands", async () => {
  const llm = {
    async chat(call) {
      if (isTermQuestion(call)) throw Object.assign(new Error("500"), { fault: { kind: "server", status: 500 } });
      return "Steckdose | Stromnetz";
    },
  };
  const state = await lookUp("zascandil", llm);
  assert.strictEqual(state.status.words.kind, "server");
  assert.strictEqual(state.panels[1].status, "alternatives");
});

test("with the sentence, a note marked as another meaning is that meaning in the reader's language, without a label", async () => {
  const answer = "Steckdose | \n= | Aktenmappe\nGriff | = Bedeutung: grip\nEinnahme | gehoben";
  const llm = { asked: [], async chat({ user }) { this.asked.push(user); return answer; } };
  const sentence = { text: "Je cherche une prise pour mon ordinateur.", start: 14, end: 19 };
  const state = await runText("prise", {
    settings: { ...SETTINGS, translator: "model" },
    translation: noDevice,
    llm,
    language: "fr",
    sentence,
    onChange: () => {},
  });
  const [german, english] = [state.panels[1].alternatives, state.panels[2].alternatives];
  assert.deepStrictEqual(german.map(({ note, gloss }) => [note, gloss]), [["", undefined], ["grip", undefined], ["gehoben", undefined]],
    "a list in the reader's own language says the meaning itself: its notes lose the label, and are no translation");
  assert.deepStrictEqual(english.slice(1).map(({ note, gloss }) => [note, gloss]), [["grip", true], ["gehoben", undefined]],
    "only a note marked as a meaning is one; a near-synonym's says how it is used; a line with the mark for a translation is dropped");
  assert.ok(!english[0].gloss, "the first line is the meaning in the sentence");
  assert.ok(llm.asked[1].includes("that meaning in German"));
  assert.ok(llm.asked[0].includes("names the field or situation"));
});

test("the device steps in for a language the app has no pack for, where its code is known", async () => {
  /* The model names the language and then fails; the device knows Dutch. */
  const failing = {
    async chat({ maxTokens }) {
      if (maxTokens <= 12) return "Niederländisch";
      throw new Error("the endpoint answered 500");
    },
  };
  const asked = [];
  const device = { ...noDevice, translate: async (from, to, text) => { asked.push(from); return `${to}:${text}`; } };
  const { state } = await run({ settings: { ...SETTINGS, translator: "model" }, translation: device, llm: failing });
  assert.strictEqual(state.source.code, "");
  assert.deepStrictEqual(asked, ["nl", "nl"]);
  for (const panel of state.panels.slice(1)) {
    assert.strictEqual(panel.status, "ready");
    assert.strictEqual(panel.engine, "device");
    assert.strictEqual(panel.fallback, true);
  }

  /* A word alone, the same. */
  const word = await runText("fiets", { settings: SETTINGS, translation: device, llm: failing, onChange: () => {} });
  for (const panel of word.panels.slice(1)) assert.strictEqual(panel.text, `${panel.code}:fiets`);

  /* Chosen by the reader, and no model at all. */
  const chosen = await runText(UNNAMED, { settings: SETTINGS, translation: device, llm: null, language: "id", onChange: () => {} });
  for (const panel of chosen.panels.slice(1)) assert.strictEqual(panel.status, "ready");
  /* Where the device has nothing either, no download is named. */
  const none = await runText(UNNAMED, { settings: SETTINGS, translation: noDevice, llm: null, language: "id", onChange: () => {} });
  for (const panel of none.panels.slice(1)) assert.strictEqual(panel.status, "unknown-source");
});

/* A word looked up with a typo (run fifty-one). A German word, a model that
   names it German, gives entries slowly, and says what was meant; a checker
   that knows the word in none of the reader's languages. */
function speller(verdicts) {
  const asked = [];
  return { asked, check: async (words, languages) => { asked.push({ words, languages }); return verdicts; } };
}
const UNKNOWN_EVERYWHERE = { Kollegge: Object.fromEntries(["de", "en", "es"].map((code) =>
  [code, { there: true, known: false, correction: code === "de" ? "Kollege" : null, guesses: [] }])) };

function spellingModel(meant = "Kollege") {
  const asked = [];
  return {
    asked,
    async chat({ system, user, maxTokens }) {
      asked.push({ system, user, maxTokens });
      if (maxTokens <= 12) return "de";
      if (system.startsWith("You check the spelling")) return meant;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return "Kollege | üblich";
    },
  };
}

const KEEP_QUIET = { ...SETTINGS, translator: "model", show: { verbs: "off", terms: "off" } };

test("a looked-up word no dictionary knows is corrected, and asked on about the word meant", async () => {
  const llm = spellingModel();
  const check = speller(UNKNOWN_EVERYWHERE);
  const state = await runText("Kollegge", { settings: KEEP_QUIET, translation: noDevice, llm, speller: check, onChange: () => {} });
  assert.deepStrictEqual(check.asked, [{ words: ["Kollegge"], languages: ["de", "en", "es"] }]);
  assert.deepStrictEqual(state.spelling, { typed: "Kollegge", meant: "Kollege" });
  assert.strictEqual(state.panels[0].text, "Kollege", "the original shows the word meant");
  assert.strictEqual(state.text, "Kollege");
  const entries = llm.asked.filter((q) => q.maxTokens === 200).map((q) => q.user.match(/Input: (\S+)/)[1]);
  assert.deepStrictEqual(entries, ["Kollege", "Kollege"], "every panel about the word meant");
});

test("a word a dictionary knows asks the model nothing about its spelling", async () => {
  const llm = spellingModel();
  const verdicts = { Kollegge: { ...UNKNOWN_EVERYWHERE.Kollegge, en: { there: true, known: true, guesses: [] } } };
  const state = await runText("Kollegge", { settings: KEEP_QUIET, translation: noDevice, llm, speller: speller(verdicts), onChange: () => {} });
  assert.strictEqual(state.spelling, null);
  assert.ok(!llm.asked.some((q) => q.system.startsWith("You check the spelling")));
});

test("a word spelled as it should be, or looked up as typed, stays as it is", async () => {
  const fine = await runText("Kollegge", { settings: KEEP_QUIET, translation: noDevice, llm: spellingModel("OK"), speller: speller(UNKNOWN_EVERYWHERE), onChange: () => {} });
  assert.strictEqual(fine.spelling, null);
  assert.strictEqual(fine.panels[0].text, "Kollegge");

  const check = speller(UNKNOWN_EVERYWHERE);
  const typed = await runText("Kollegge", { settings: KEEP_QUIET, translation: noDevice, llm: spellingModel(), speller: check, asTyped: true, onChange: () => {} });
  assert.strictEqual(typed.spelling, null);
  assert.ok(!check.asked.some((q) => q.words.includes("Kollegge")), "the typed word is not checked");
});

test("without a model the checker's word is only offered", async () => {
  const device = { ...noDevice, detect: async () => "de", translate: async (from, to, text) => `${to}:${text}` };
  const state = await runText("Kollegge", { settings: SETTINGS, translation: device, llm: null, speller: speller(UNKNOWN_EVERYWHERE), onChange: () => {} });
  assert.deepStrictEqual(state.spelling, { typed: "Kollegge", offer: "Kollege" });
  assert.strictEqual(state.panels[0].text, "Kollegge");
  assert.strictEqual(state.panels[1].text, "en:Kollegge");
});

test("where the checker is slow, the upper panel goes ahead as typed and the rest waits a moment", async () => {
  /* Its dictionaries load the first time they are asked. */
  const slow = { check: async () => { await new Promise((resolve) => setTimeout(resolve, 400)); return UNKNOWN_EVERYWHERE; } };
  const llm = {
    asked: [],
    async chat({ system, user, maxTokens }) {
      this.asked.push({ system, user, maxTokens });
      if (maxTokens <= 12) return "de";
      if (system.startsWith("You check the spelling")) {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return "Kollege";
      }
      return "Kollege | üblich";
    },
  };
  await runText("Kollegge", { settings: KEEP_QUIET, translation: noDevice, llm, speller: slow, onChange: () => {} });
  const entries = llm.asked.filter((q) => q.maxTokens === 200).map((q) => q.user.match(/Input: (\S+)/)[1]);
  assert.deepStrictEqual(entries, ["Kollegge", "Kollege"]);
});

test("a short text the model names Dutch is German where only German's dictionary knows it, and is corrected", async () => {
  const verdicts = {
    gläsrene: { de: { there: true, known: false, correction: "gläserne", guesses: [] }, en: { there: true, known: false }, es: { there: true, known: false } },
    Decke: { de: { there: true, known: true }, en: { there: true, known: false }, es: { there: true, known: false } },
  };
  const llm = {
    async chat({ system, maxTokens }) {
      if (maxTokens <= 12) return "Niederländisch";
      if (system.startsWith("You check the spelling")) return "gläserne Decke";
      return "glass ceiling | übertragen";
    },
  };
  const state = await runText("gläsrene Decke", { settings: KEEP_QUIET, translation: noDevice, llm, speller: speller(verdicts), onChange: () => {} });
  assert.deepStrictEqual([state.source.code, state.source.by], ["de", "text"]);
  assert.deepStrictEqual(state.spelling, { typed: "gläsrene Decke", meant: "gläserne Decke" });
});

test("a language the reader named is not overruled by the dictionaries", async () => {
  const verdicts = { Decke: { de: { there: true, known: true }, en: { there: true, known: false }, es: { there: true, known: false } } };
  const state = await runText("Decke", { settings: KEEP_QUIET, translation: noDevice, llm: spellingModel("OK"), speller: speller(verdicts), language: "nl", onChange: () => {} });
  assert.deepStrictEqual([state.source.code, state.source.iso], ["", "nl"]);
});

test("in its sentence, the term and the entries are asked with the word meant in the typo's place", async () => {
  const verdicts = { uncertian: { en: { there: true, known: false }, de: { there: true, known: false }, es: { there: true, known: false } } };
  const asked = [];
  const llm = {
    async chat({ system, user, maxTokens }) {
      asked.push({ system, user, maxTokens });
      if (maxTokens <= 12) return "en";
      if (system.startsWith("You check the spelling")) return "uncertain";
      return "unsicher | üblich";
    },
  };
  const sentence = { text: "The budget was still too uncertian.", start: 25, end: 34 };
  const settings = { ...SETTINGS, translator: "model", show: { verbs: "off", terms: "all" } };
  const state = await runText("uncertian", { settings, translation: noDevice, llm, speller: speller(verdicts), sentence, language: "en", onChange: () => {} });
  assert.deepStrictEqual(state.spelling, { typed: "uncertian", meant: "uncertain" });
  assert.strictEqual(state.sentence.text, sentence.text, "the window keeps the sentence as it came");
  const questions = asked.filter((q) => !q.system.startsWith("You check the spelling") && q.maxTokens > 12).map((q) => q.user);
  assert.ok(questions.length >= 3, "two entries and the term");
  for (const question of questions) assert.ok(!question.includes("uncertian"), `asked about the typo: ${question.slice(0, 120)}`);
});

test("another translation for a reading made asks for that panel alone", async () => {
  /* The original, its language and its terms are about the original: a
     panel in another language changes none of them. */
  const first = await run({ settings: SETTINGS, translation: noDevice, llm: model() });
  const llm = model();
  const state = await runText(UNNAMED, { settings: SETTINGS, translation: noDevice, llm, onChange: () => {},
                                         choice: { swaps: { en: "fr" } }, kept: first.state });
  assert.deepStrictEqual(state.panels.map((panel) => panel.code), ["", "de", "fr"]);
  assert.deepStrictEqual(state.source, first.state.source, "not named again");
  assert.strictEqual(state.panels[1].text, first.state.panels[1].text, "the German kept");
  assert.strictEqual(llm.asked.length, 1, "one question");
  assert.match(llm.asked[0].system, /French/);
  assert.match(state.panels[2].text, /^übersetzt: /);
  assert.deepStrictEqual(state.words, first.state.words);
});

test("another translation for a reading made shows the kept terms and verbs from its first state on", async () => {
  /* Nothing about them changes, so the window never draws them away while
     the new panel is asked for. */
  const made = await run({ settings: SETTINGS, translation: noDevice, llm: model() });
  const first = { state: { ...made.state, words: [{ text: "Wort", meaning: "n" }], verbs: [{ form: "ging" }], forms: [] } };
  const seen = [];
  await runText(UNNAMED, { settings: SETTINGS, translation: noDevice, llm: model(), choice: { swaps: { en: "fr" } }, kept: first.state,
                           onChange: (state) => seen.push(state) });
  /* A state without panels is not drawn (app.js). */
  for (const state of seen.filter((state) => state.panels.length)) {
    assert.deepStrictEqual(state.words, first.state.words);
    assert.deepStrictEqual(state.verbs, first.state.verbs);
  }
});

/* A dictionary entry with a line in another language than its panel's (run
   sixty-five): "lauter" into Spanish answered "puro, ehrlich, nur". */
function lauterModel(lines = "puro | ohne Beimischung\nehrlich | veraltend\nnur | nichts als") {
  return {
    async chat({ maxTokens, user }) {
      if (maxTokens <= 12) return "de";
      return user.includes("Target: Spanish") ? lines : "loud | Geräusch\nmere | nichts als";
    },
  };
}
const LAUTER_VERDICTS = {
  puro: { de: { there: true, known: false }, en: { there: true, known: false }, es: { there: true, known: true } },
  ehrlich: { de: { there: true, known: true }, en: { there: true, known: false }, es: { there: true, known: false } },
  nur: { de: { there: true, known: true }, en: { there: true, known: false }, es: { there: true, known: false } },
  loud: { de: { there: true, known: false }, en: { there: true, known: true }, es: { there: true, known: false } },
  mere: { de: { there: true, known: false }, en: { there: true, known: true }, es: { there: true, known: false } },
};

test("a line of a dictionary entry in another language than its panel's is left out", async () => {
  const check = speller(LAUTER_VERDICTS);
  const state = await runText("lauter", { settings: KEEP_QUIET, translation: noDevice, llm: lauterModel(), speller: check, onChange: () => {} });
  const es = state.panels.find((panel) => panel.code === "es");
  const en = state.panels.find((panel) => panel.code === "en");
  assert.deepStrictEqual(es.alternatives.map((entry) => entry.text), ["puro"]);
  assert.deepStrictEqual(en.alternatives.map((entry) => entry.text), ["loud", "mere"]);
  assert.ok(check.asked.some((q) => q.words.includes("ehrlich") && q.languages.includes("es") && q.languages.includes("de")));
});

test("where every line is in another language, the device steps in", async () => {
  const device = { ...noDevice, detect: async () => "de", translate: async (from, to, text) => `${to}:${text}` };
  const state = await runText("lauter", { settings: KEEP_QUIET, translation: device, llm: lauterModel("ehrlich | veraltend\nnur | nichts als"), speller: speller(LAUTER_VERDICTS), onChange: () => {} });
  const es = state.panels.find((panel) => panel.code === "es");
  assert.strictEqual(es.alternatives, undefined);
  assert.strictEqual(es.text, "es:lauter");
  assert.strictEqual(es.fallback, true);
});

test("where the checker cannot tell in time, or not at all, every line stays", async () => {
  const slow = { check: async () => { await new Promise((resolve) => setTimeout(resolve, CHECK_WAIT_MS + 200)); return LAUTER_VERDICTS; } };
  const late = await runText("lauter", { settings: KEEP_QUIET, translation: noDevice, llm: lauterModel(), speller: slow, onChange: () => {} });
  assert.deepStrictEqual(late.panels.find((panel) => panel.code === "es").alternatives.map((entry) => entry.text), ["puro", "ehrlich", "nur"]);
  const failing = { check: async () => { throw new Error("no checker"); } };
  const none = await runText("lauter", { settings: KEEP_QUIET, translation: noDevice, llm: lauterModel(), speller: failing, onChange: () => {} });
  assert.strictEqual(none.panels.find((panel) => panel.code === "es").alternatives.length, 3);
  const without = await runText("lauter", { settings: KEEP_QUIET, translation: noDevice, llm: lauterModel(), onChange: () => {} });
  assert.strictEqual(without.panels.find((panel) => panel.code === "es").alternatives.length, 3);
});

test("verbs and terms folded away are asked for once they are opened, and the rest does not wait for them", async () => {
  /* author 2026-11-05: a folded section is loaded when it is opened. */
  const asked = [];
  const llm = {
    async chat({ system, maxTokens }) {
      asked.push(system);
      if (maxTokens <= 12) return "ru";
      if (system.includes("You extract verb forms")) return "пришёл\nспала";
      if (system.includes("hovering")) return "";
      return "übersetzt";
    },
  };
  let open;
  const opened = new Promise((resolve) => { open = resolve; });
  const seen = [];
  const state = await runText(TWO_SENTENCES, {
    settings: { ...SETTINGS, show: { verbs: "foreign", terms: "never" }, glance: false },
    translation: TWO_TRANSLATED,
    llm,
    later: { folded: (key) => key === "verbs", unfolded: (key) => (key === "verbs" ? opened : new Promise(() => {})) },
    onChange: (s) => seen.push({ ...s, status: { ...s.status } }),
  });
  assert.strictEqual(state.busy, false, "the reading is done without them");
  assert.strictEqual(state.status.verbs, "later");
  assert.ok(!asked.some((system) => system.includes("You extract verb forms")), "not asked while folded");
  open();
  for (let i = 0; i < 20 && !seen.at(-1).verbs; i++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(asked.some((system) => system.includes("You extract verb forms")), "asked once opened");
  assert.ok(seen.some((s) => s.status.verbs === "working"), "said to be on its way");
  assert.ok(Array.isArray(seen.at(-1).verbs));

  /* A lookup's term is never held back: its card depends on it. */
  const short = [];
  await runText("Кошка", {
    settings: { ...SETTINGS, show: { verbs: "foreign", terms: "foreign" }, glance: false },
    translation: TWO_TRANSLATED,
    llm: { async chat({ system, maxTokens }) { short.push(system); return maxTokens <= 12 ? "ru" : "Кошка | Katze"; } },
    later: { folded: () => true, unfolded: () => new Promise(() => {}) },
    onChange: () => {},
  });
  assert.ok(short.length > 2, "asked as ever");
});

test("a translation the model could not finish is marked, and never stands as whole", async () => {
  const llm = {
    async chat({ maxTokens, onCut }) {
      if (maxTokens <= 12) return "Niederländisch";
      onCut?.();
      return "übersetzt bis zur Hälfte";
    },
  };
  const { state } = await run({ settings: SETTINGS, translation: noDevice, llm });
  assert.ok(state.panels.slice(1).every((panel) => panel.cut === true));
  assert.ok(!state.panels[0].cut);
});

test("a form one level below the reader that the terms name too is a term", () => {
  const regañaba = { form: "regañaba", infinitive: "regañar", meaning: "schimpfen", person: "él/ella/usted", tense: "pretérito imperfecto", below: true };
  const hubiera = { form: "hubiera sabido", infinitive: "saber", meaning: "wissen", person: "yo", tense: "subjuntivo pluscuamperfecto" };
  const state = {
    source: { code: "es" },
    words: [{ text: "regañaba", meaning: "schimpfen", verb: { infinitive: "regañar" } }, { text: "hubiera sabido", meaning: "hätte gewusst" }, { text: "nietos", meaning: "Enkel" }],
    verbs: [regañaba, hubiera],
  };
  untangle(state);
  assert.deepStrictEqual(state.verbs.map((verb) => verb.form), ["hubiera sabido"], "a form at the reader's level stays a row");
  assert.deepStrictEqual(state.words.map((word) => word.text), ["regañaba", "nietos"]);
});

/* A B1 reader of Spanish: "haya arreglado" is a subjuntivo perfecto, taught
   at B2, and the terms name it too. It is a verb row, whichever section
   comes first (author 2026-12-14). */
const BOILER = "No creo que el técnico haya arreglado la caldera todavía.";
function boilerModel({ pickAfter = 0 } = {}) {
  return {
    async chat({ system, maxTokens }) {
      if (maxTokens <= 12) return "es";
      if (system.includes("You extract verb forms")) return "creo\nhaya arreglado";
      if (system.startsWith("Pick the")) {
        await new Promise((resolve) => setTimeout(resolve, pickAfter));
        return "haya arreglado | arreglar | reparieren | él/ella/usted | subjuntivo perfecto\ncreo | creer | glauben | yo | presente";
      }
      if (system.includes("FORMAT - one line per item")) return "haya arreglado | repariert haben | Subjuntivo nach no creo que\ncaldera | Heizkessel | das Heizgerät";
      if (system.includes("hovering")) return "";
      return maxTokens > 200 ? "" : "übersetzt";
    },
  };
}
const BOILER_DEVICE = {
  ...noDevice,
  detect: async () => "es",
  translate: async (from, to) => (to === "de" ? "Ich glaube nicht, dass der Techniker den Boiler repariert hat." : "I don't think the technician has fixed the boiler yet."),
};
const BOILER_SETTINGS = { ...SETTINGS, levels: { es: "B1" }, show: { verbs: "foreign", terms: "foreign" }, glance: false };

test("a form above the reader's level that the terms name too is a verb row, though the rows are picked after the terms are in", async () => {
  const seen = [];
  const state = await runText(BOILER, { settings: BOILER_SETTINGS, translation: BOILER_DEVICE, llm: boilerModel({ pickAfter: 30 }), onChange: (s) => seen.push(s) });
  assert.deepStrictEqual(state.verbs.map((verb) => verb.form), ["haya arreglado"]);
  assert.deepStrictEqual(state.words.map((word) => word.text), ["caldera"]);
  assert.ok(!seen.some((s) => s.words?.some((word) => word.text === "haya arreglado")), "never drawn as a term first");
});

test("verb forms opened after the terms are drawn take over a term that is their row", async () => {
  let open;
  const opened = new Promise((resolve) => { open = resolve; });
  const seen = [];
  const state = await runText(BOILER, {
    settings: BOILER_SETTINGS,
    translation: BOILER_DEVICE,
    llm: boilerModel(),
    later: { folded: (key) => key === "verbs", unfolded: (key) => (key === "verbs" ? opened : new Promise(() => {})) },
    onChange: (s) => seen.push(s),
  });
  assert.deepStrictEqual(state.words.map((word) => word.text), ["haya arreglado", "caldera"], "a term while the verbs are folded");
  open();
  for (let i = 0; i < 40 && !seen.at(-1).verbs?.length; i++) await new Promise((resolve) => setTimeout(resolve, 5));
  const last = seen.at(-1);
  assert.deepStrictEqual(last.verbs.map((verb) => verb.form), ["haya arreglado"]);
  assert.deepStrictEqual(last.words.map((word) => word.text), ["caldera"]);
});

test("the translation a word may be left out of waits until that is decided, by the sentences as paired and the device's base forms, and for the aligner's cut", async () => {
  const seen = [];
  const asked = [];
  const gap = {
    held: (state) => (state.panels[2].code === "en" ? [2] : []),
    of: (state, { pairs, tagged }) => {
      asked.push({ pairs, tagged });
      return { panel: 2, at: { start: 18, end: 21 }, answer: { panel: 1, start: 23, end: 28 }, meaning: "die Katze", reader: "de", word: "the cat", language: "en", way: "produce" };
    },
  };
  const state = await runText(TWO_SENTENCES, {
    settings: { ...SETTINGS, show: QUIET },
    translation: { ...TWO_TRANSLATED, words: async (code, text) => [{ start: 0, end: 2, base: text.slice(0, 2) }] },
    llm: null,
    aligner: aligner(),
    gap,
    onChange: (now) => seen.push([now.panels[2]?.status, !!now.gap, !!now.glance]),
  });
  assert.ok(!seen.some(([status, decided]) => status === "ready" && !decided), "never shown before the word is covered");
  assert.ok(seen.find(([status]) => status === "ready")[2], "nor before the aligner's cut");
  assert.strictEqual(state.panels[2].status, "ready");
  assert.strictEqual(state.gap.word, "the cat");
  assert.strictEqual(asked.length, 1);
  assert.deepStrictEqual([asked[0].pairs.own, asked[0].pairs.other, asked[0].pairs.sentences.length], [1, 2, 2]);
  assert.deepStrictEqual(asked[0].tagged, [{ start: 0, end: 2, base: "He" }]);
  /* Nothing to leave out: the panel is shown as it comes. */
  const plain = await runText(TWO_SENTENCES, { settings: { ...SETTINGS, show: QUIET }, translation: TWO_TRANSLATED, llm: null, gap: { held: () => [], of: () => assert.fail() }, onChange: () => {} });
  assert.strictEqual(plain.gap, undefined);
});

test("where the text is in the reader's own language, a word may be left out of the first translation, paired with the text's own sentences", async () => {
  const asked = [];
  const shown = [];
  const original = "Er kam nach Hause. Die Katze schlief.";
  const english = "He came home. The cat slept.";
  const gap = {
    held: (state) => (state.panels[1].code === "en" ? [1] : []),
    of: (state, { pairs }) => {
      asked.push(pairs);
      return { panel: 1, at: { start: english.indexOf("cat"), end: english.indexOf("cat") + 3 }, answer: { panel: 0, start: original.indexOf("Katze"), end: original.indexOf("Katze") + 5 }, meaning: "die Katze", reader: "de", word: "the cat", language: "en", way: "produce", asked: true };
    },
    shown: (one) => shown.push(one),
  };
  const state = await runText(original, {
    settings: { ...SETTINGS, show: QUIET },
    translation: { ...noDevice, detect: async () => "de", translate: async (from, to) => (to === "en" ? english : "Llegó a casa. El gato dormía.") },
    llm: null,
    aligner: aligner(),
    gap,
    onChange: () => {},
  });
  assert.deepStrictEqual([asked[0].own, asked[0].other], [0, 1]);
  assert.deepStrictEqual(asked[0].sentences.map((one) => [original.slice(one.own.start, one.own.end), english.slice(one.other.start, one.other.end)]),
    [["Er kam nach Hause.", "He came home."], ["Die Katze schlief.", "The cat slept."]]);
  assert.strictEqual(state.gap?.panel, 1, "cut as the aligner cut it");
  assert.strictEqual(english.slice(state.gap.at.start, state.gap.at.end), "The cat", "as far as the aligner takes it");
  assert.deepStrictEqual(shown, [state.gap], "the window is told, once");
});

test("where the text is in a language learned, a word may be left out of the reader's own translation, found in the original and tagged there", async () => {
  const asked = [];
  const tagging = [];
  const original = "Llegó a casa. El gato dormía.";
  const german = "Er kam nach Hause. Die Katze schlief.";
  const gap = {
    held: (state) => (state.panels[1].code === "de" ? [1] : []),
    of: (state, { pairs }) => {
      asked.push(pairs);
      return { panel: 1, at: { start: german.indexOf("Katze"), end: german.indexOf("Katze") + 5 }, answer: { panel: 0, start: original.indexOf("gato"), end: original.indexOf("gato") + 4 }, meaning: "die Katze", reader: "de", word: "el gato", language: "es", way: "recognize", asked: true };
    },
  };
  const state = await runText(original, {
    settings: { ...SETTINGS, show: QUIET },
    translation: { ...noDevice, detect: async () => "es", words: async (code, text) => { tagging.push([code, text]); return []; },
                   translate: async (from, to) => (to === "de" ? german : "He came home. The cat slept.") },
    llm: null,
    aligner: aligner(),
    gap,
    onChange: () => {},
  });
  assert.deepStrictEqual([asked[0].own, asked[0].other], [1, 0]);
  assert.deepStrictEqual(asked[0].sentences.map((one) => [german.slice(one.own.start, one.own.end), original.slice(one.other.start, one.other.end)]),
    [["Er kam nach Hause.", "Llegó a casa."], ["Die Katze schlief.", "El gato dormía."]]);
  assert.deepStrictEqual(tagging, [["es", original]], "the text's own words, where the word is found");
  assert.strictEqual(state.gap?.panel, 1);
});

test("every panel that may have the word waits; the first in order with one has it, the rest are shown", async () => {
  const seen = [];
  const tried = [];
  const original = "Llegó a casa. El gato dormía.";
  const german = "Er kam nach Hause. Die Katze schlief.";
  const gap = {
    held: () => [2, 1],
    of: (state, { panel }) => {
      tried.push(panel);
      return panel === 2 ? null : { panel: 1, at: { start: german.indexOf("Katze"), end: german.indexOf("Katze") + 5 }, answer: { panel: 0, start: original.indexOf("gato"), end: original.indexOf("gato") + 4 }, meaning: "die Katze", reader: "de", word: "el gato", language: "es", way: "recognize", asked: true };
    },
  };
  const state = await runText(original, {
    settings: { ...SETTINGS, show: QUIET },
    translation: { ...noDevice, detect: async () => "es", translate: async (from, to) => (to === "de" ? german : "He came home. The cat slept.") },
    llm: null,
    aligner: aligner(),
    gap,
    onChange: (now) => seen.push([now.panels[1]?.status, now.panels[2]?.status, !!now.gap]),
  });
  assert.deepStrictEqual(tried, [2, 1], "the other translation first, then the reader's own");
  assert.strictEqual(state.gap?.panel, 1);
  assert.ok(!seen.some(([own, other, decided]) => (own === "ready" || other === "ready") && !decided), "neither shown before it is decided");
  assert.deepStrictEqual([state.panels[1].status, state.panels[2].status], ["ready", "ready"]);
});

test("a dictionary entry's line left out is chosen before the panel is first shown", async () => {
  const seen = [];
  const gap = { held: (state) => (state.short ? [2] : []), of: (state) => ({ panel: 2, at: { start: 0, end: state.panels[2].text.length }, word: "x", language: "es", way: "produce" }) };
  const device = { ...noDevice, detect: async () => "es", translate: async (from, to, text) => `${to}:${text}` };
  const state = await runText("meter la pata", {
    settings: { ...SETTINGS, endpoint: "" },
    translation: device, llm: null, gap,
    onChange: (now) => seen.push([now.panels[2]?.status, !!now.gap]),
  });
  assert.strictEqual(state.short, true);
  assert.ok(!seen.some(([status, decided]) => status === "ready" && !decided), "never shown first");
  assert.ok(state.gap);
});

test("a reading made again once the model answers asks again for what Apple wrote in its stead", async () => {
  /* The model could not be reached and Apple filled the panels; made again
     with what it kept (app.js, catchUp), those panels go back to the model,
     while one the model did answer stays. */
  const device = { ...noDevice, canTranslate: async () => true, translate: async (from, to, text) => `apple: ${text.slice(0, 8)}` };
  const down = {
    async chat({ maxTokens }) {
      if (maxTokens <= 12) return "Niederländisch";
      const error = new Error("Failed to fetch");
      error.fault = { kind: "unreachable" };
      throw error;
    },
  };
  const settings = { ...SETTINGS, translator: "model", show: { verbs: "never", terms: "never" } };
  const first = await run({ settings, translation: device, llm: down });
  assert.strictEqual(first.state.fault.kind, "unreachable");
  assert.ok(first.state.panels.slice(1).every((panel) => panel.fault), "Apple stood in for the model");
  const llm = model();
  const state = await runText(UNNAMED, { settings, translation: device, llm, onChange: () => {}, kept: first.state });
  assert.strictEqual(state.fault, null);
  for (const panel of state.panels.slice(1)) assert.match(panel.text, /^übersetzt: /);
  assert.deepStrictEqual(state.source, first.state.source, "not named again");
});
