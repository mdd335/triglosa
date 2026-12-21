/* The drawing of one reading, in a document of its own.

   Why this file exists: everything under `src/ui/` was measured by
   photograph and by reading, and both are worth what the person doing them
   happened to think of. Every one of the faults found in the round of checks
   that produced these tests was invisible to the whole suite — a section that
   stood at "…" for ever, a click that asked the model four questions and drew
   nothing, a panel telling the reader to download a language pack that was
   already there. None of them could fail a test, because nothing here had
   one.

   `jsdom` is the one dependency this file needs, and it is a dev dependency:
   `renderReading` is handed a node and fills it, so a document is all it
   wants. The globals are set BEFORE the module is imported, because the
   module reaches for `document` while it is being evaluated. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

/* A label with the settings as a link, as plain text. */
const plain = (label) => label((word) => word).join("");

const dom = new JSDOM("<!doctype html><div id=\"app\"><div id=\"sheet\"></div></div>", {
  pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.Node = dom.window.Node;

const { MARKED, faultPlace, renderHeading, renderReading } = await import("../../src/ui/reading-view.js");
const { languageGroups } = await import("../../src/ui/language-choice.js");
const { closeRowMenu } = await import("../../src/ui/elements.js");
const { WITHOUT_PACK } = await import("../../src/languages/index.js");
const { creditLine, faultText, labels } = await import("../../src/ui/labels.js");
const { readingHelp, whoDid } = await import("../../src/ui/reading-help.js");
const { meaningsText } = await import("../../src/card.js");

const de = labels("de");

const SETTINGS = {
  languages: ["de", "es", "en"],
  levels: {},
  show: { verbs: "foreign", terms: "foreign" },
  endpoint: "http://model.invalid/v1",
  model: "a-model",
  cards: { anki: { enabled: false, decks: {} } },
};

const TOOLS = {
  reader: "de",
  copy: async () => {},
  open: async () => {},
  search: async () => {},
  card: null,
  cardFor: () => false,
  insert: null,
};

/* A finished Spanish reading with two translations. Every test starts from
   this and changes the one thing it is about. */
function reading(over = {}) {
  return {
    text: "Ayer el gobierno impugnó el acuerdo.",
    short: false,
    source: { code: "es", name: "Spanisch" },
    panels: [
      { code: "es", name: "Spanisch", status: "ready", text: "Ayer el gobierno impugnó el acuerdo." },
      { code: "de", name: "Deutsch", status: "ready", text: "Gestern focht die Regierung das Abkommen an." },
      { code: "en", name: "Englisch", status: "ready", text: "Yesterday the government challenged the agreement." },
    ],
    words: [],
    verbs: [],
    forms: [],
    wordAlign: null,
    verbAlign: null,
    status: { words: "", verbs: "", panels: "" },
    fault: null,
    busy: false,
    ...over,
  };
}

function draw(state, settings = SETTINGS, handlers = {}) {
  const sheet = document.createElement("div");
  const heading = renderReading(sheet, state, {
    settings,
    tools: handlers.tools || TOOLS,
    edit: {
      editing: false,
      draft: state?.panels?.[0]?.text || "",
      onDraft() {},
      onEdit() {},
      onTranslate() {},
    },
    onPick: handlers.onPick || (() => {}),
    onLookUp: handlers.onLookUp || (() => {}),
    onStep: handlers.onStep || (() => {}),
    onFold: handlers.onFold,
    onMore: handlers.onMore,
    onExample: handlers.onExample,
    onReadSentence: handlers.onReadSentence,
    sentences: handlers.sentences,
    onSentence: handlers.onSentence,
    onSpelling: handlers.onSpelling,
    onLookedUpIn: handlers.onLookedUpIn,
    onTarget: handlers.onTarget,
    onRemoveTarget: handlers.onRemoveTarget,
    recentTargets: handlers.recentTargets,
  });
  return { sheet, heading };
}

/* The sections, by the word in their heading line — and only those that have
   one. The original is drawn `bare`: its heading is the line above the sheet,
   because that line carries the window's own buttons and may not scroll away
   with the text. */
const sections = ({ sheet }) =>
  [...sheet.querySelectorAll(".pane")].filter((pane) => pane.querySelector(".label")).map((pane) => ({
    title: pane.querySelector(".label .name")?.textContent || "",
    status: pane.querySelector(".label .status")?.textContent || "",
    body: pane.querySelector(".box")?.textContent || "",
    rows: [...pane.querySelectorAll(".row")],
    node: pane,
  }));

const titles = (drawn) => sections(drawn).map((s) => s.title);
const sectionNamed = (drawn, title) => sections(drawn).find((s) => s.title === title);
/* The area for a picked word names the panel it was picked in, the way the
   first line names what the reading turned out to be. */
const markedIn = (name) => `${de.marked} · ${name}`;

const iconsOf = (row) => [...row.querySelectorAll(".row-actions .icon")].map((b) => b.dataset.icon);

/* ---- an area waiting for an answer nobody is bringing ---- */

test("a section the run never asked about is not drawn at all", () => {
  /* The everyday way in: the reader switches Verbs on while a reading made
     without it is on screen. Its answer is null for good, and the area used
     to stand at "…" for as long as the reading did. */
  const state = reading({ verbs: null, words: null });
  const drawn = draw(state, { ...SETTINGS, show: { verbs: "foreign", terms: "foreign" } });
  assert.ok(!titles(drawn).includes(de.verbs), "no verb section");
  assert.ok(!titles(drawn).includes(de.terms), "no term section");
});

test("but while the run is working it says so", () => {
  const state = reading({ verbs: null, words: null, busy: true });
  const node = sectionNamed(draw(state), de.verbs).node;
  assert.strictEqual(node.querySelector(".label .empty-note")?.textContent, "…", "on the heading's line");
  assert.ok(!node.querySelector(".box"), "one line, no box under it");
});

test("a section being searched is one line, like one that found nothing", () => {
  const state = reading({ verbs: null, words: null, busy: true });
  const drawn = draw({ ...state, status: { ...state.status, verbs: "working", words: "working" } });
  for (const title of [de.verbs, de.terms]) {
    const node = sectionNamed(drawn, title).node;
    assert.ok(node.querySelector(".label .empty-note")?.textContent, `${title}: the word on the heading's line`);
    assert.ok(!node.querySelector(".box"), `${title}: no box under it`);
  }
});

test("a section that found nothing says that, not …", () => {
  const drawn = draw(reading({ verbs: [], words: [] }));
  for (const [title, sentence] of [[de.verbs, de.noVerbs], [de.terms, de.noTerms]]) {
    const node = sectionNamed(drawn, title).node;
    assert.strictEqual(node.querySelector(".label .empty-note")?.textContent, sentence, "on the heading's line");
    assert.ok(!node.querySelector(".box"), "one line, no box under it");
    /* In one run of text with the heading's name, so the two share a
       baseline; side by side as boxes of their own, the larger italic stood
       lower than the capitals. */
    const together = node.querySelector(".label > .empty-line");
    assert.ok(together?.querySelector(":scope > .name + .empty-note"), `${title}: name and sentence in one line of text`);
  }
  const folding = draw(reading({ verbs: [], words: [] }), SETTINGS, { onFold() {} });
  assert.ok(!sectionNamed(folding, de.verbs).node.querySelector(".fold"), "nothing to fold");
});

test("a text in a language nobody could name gets no sections about a language", () => {
  /* The run skips both — they are about a language and there is none — so
     drawing them would leave two areas waiting for nothing. */
  const state = reading({
    source: { code: "", name: "Niederländisch" },
    verbs: null,
    words: null,
    panels: [
      { code: "", name: "Niederländisch", status: "ready", text: "ialah gagasan tentang sesuatu" },
      { code: "de", name: "Deutsch", status: "ready", text: "eine Vorstellung von etwas" },
    ],
  });
  const drawn = draw(state, { ...SETTINGS, show: { verbs: "foreign", terms: "foreign" } });
  assert.deepStrictEqual(titles(drawn), ["Deutsch"]);
});

test("a language with no pack gets its terms, and still no verb table", () => {
  const state = reading({
    source: { code: "", name: "Tschechisch" },
    verbs: null,
    words: [{ text: "podnebí", meaning: "Klima", note: "Langjähriges Wetter; Geografie.", spot: "podnebí" }],
    panels: [
      { code: "", name: "Tschechisch", status: "ready", text: "tropické podnebí" },
      { code: "de", name: "Deutsch", status: "ready", text: "tropisches Klima" },
    ],
  });
  const drawn = draw(state, { ...SETTINGS, show: { verbs: "all", terms: "foreign" } });
  assert.deepStrictEqual(titles(drawn), ["Deutsch", de.terms]);
});

/* ---- what an empty panel says, and where the reason stands ---- */

test("the language-pack sentence is only shown where the device was the only way", () => {
  const drawn = draw(reading({
    panels: [
      reading().panels[0],
      { code: "de", name: "Deutsch", status: "missing", text: "" },
      { code: "en", name: "Englisch", status: "ready", text: "Yesterday" },
    ],
  }));
  assert.match(sectionNamed(drawn, "Deutsch").body, /Sprachpaket .* fehlt/);
});

test("a missing pack has the way to the Translations page beside it, an impossible pair none", () => {
  /* author 2026-11-05: a missing pack said where it matters, with a button
     straight to "Übersetzungen". */
  const opened = [];
  const tools = { ...TOOLS, translations: () => opened.push("translation") };
  const panels = (status) => [reading().panels[0], { code: "de", name: "Deutsch", status, text: "" },
    { code: "en", name: "Englisch", status: "ready", text: "Yesterday" }];
  const missing = draw(reading({ panels: panels("missing") }), SETTINGS, { tools });
  const way = sectionNamed(missing, "Deutsch").node.querySelector(".to-translations button");
  /* author 2026-11-05: it says it opens the settings, with their symbol,
     and opens them at the page. */
  assert.strictEqual(way.textContent, de.settingsOpen);
  assert.strictEqual(way.dataset.icon, "settings");
  assert.ok(!way.closest(".box"), "beside the text, where a click picks no word");
  way.click();
  assert.deepStrictEqual(opened, ["translation"]);
  /* Two panels without their pack: the sentence in each, the button once,
     under the last. */
  const both = draw(reading({ panels: [reading().panels[0], { code: "de", name: "Deutsch", status: "missing", text: "" },
    { code: "en", name: "Englisch", status: "missing", text: "" }] }), SETTINGS, { tools });
  assert.match(sectionNamed(both, "Deutsch").body, /Sprachpaket .* fehlt/);
  assert.strictEqual(sectionNamed(both, "Deutsch").node.querySelector(".to-translations"), null);
  assert.ok(sectionNamed(both, "Englisch").node.querySelector(".to-translations button"));
  assert.strictEqual(both.sheet.querySelectorAll(".to-translations").length, 1);
  /* A model set up that could not answer: the pack alone, no model to set
     up (author 2026-11-15). */
  const failed = draw(reading({ panels: panels("missing") }), { ...SETTINGS, endpoint: "https://api.example.org/v1" }, { tools });
  assert.strictEqual(sectionNamed(failed, "Deutsch").body, de.packMissing("Spanisch", "Deutsch"));
  assert.ok(sectionNamed(failed, "Deutsch").node.querySelector(".to-translations button"));
  /* Apple cannot do the pair at all: no pack to load, the model to set up. */
  const impossible = draw(reading({ panels: panels("unsupported") }), SETTINGS, { tools });
  const area = sectionNamed(impossible, "Deutsch");
  assert.strictEqual(area.body, de.pairUnsupported("Spanisch", "Deutsch"));
  assert.strictEqual(area.node.querySelector(".to-translations"), null);
});

test("a panel the model failed on blames nobody and names no download", () => {
  const drawn = draw(reading({
    fault: { kind: "unreachable" },
    panels: [
      reading().panels[0],
      { code: "de", name: "Deutsch", status: "no-answer", fault: { kind: "unreachable" }, text: "" },
      { code: "en", name: "Englisch", status: "no-answer", fault: { kind: "unreachable" }, text: "" },
    ],
  }));
  /* The reason stands once, in the first empty panel (author 2026-12-06);
     the other says only that nothing came. */
  assert.strictEqual(sectionNamed(drawn, "Deutsch").body, faultText("de", { kind: "unreachable" }));
  assert.strictEqual(sectionNamed(drawn, "Englisch").body, de.noAnswer);
  assert.strictEqual(sections(drawn).filter((s) => /Keine Verbindung/.test(s.body)).length, 1);
  assert.deepStrictEqual(faultPlace(reading({ fault: { kind: "unreachable" }, panels: [reading().panels[0], { code: "de", name: "Deutsch", status: "no-answer", text: "" }] }), SETTINGS), { panel: 1 });
});

test("where Apple filled the panels, the reason goes to the first empty section", () => {
  const fault = { kind: "unreachable" };
  const state = reading({ fault, status: { words: fault, verbs: fault, panels: "" }, words: null, verbs: null });
  const drawn = draw(state);
  assert.strictEqual(sectionNamed(drawn, de.terms).body, faultText("de", fault));
  assert.strictEqual(sectionNamed(drawn, de.verbs).body, de.noAnswer);
  assert.deepStrictEqual(faultPlace(state, SETTINGS), { section: "terms" });
  /* Terms done: the verbs carry it. Nothing failed on the sheet: the line
     under the sheet does. */
  assert.deepStrictEqual(faultPlace({ ...state, status: { words: "", verbs: fault, panels: "" } }, SETTINGS), { section: "verbs" });
  assert.strictEqual(faultPlace({ ...state, status: { words: "", verbs: "", panels: "" } }, SETTINGS), null);
  assert.strictEqual(faultPlace(state, { ...SETTINGS, endpoint: "" }), null);
});

test("a helper that is not there is not a missing language pack", () => {
  const drawn = draw(reading({
    panels: [
      reading().panels[0],
      { code: "de", name: "Deutsch", status: "no-device", text: "" },
    ],
  }));
  assert.match(sectionNamed(drawn, "Deutsch").body, /Übersetzung antwortet nicht/);
});

test("a section that failed says that, and the picked word says why", () => {
  /* The one place a sentence about the reason belongs on the sheet: the
     answer to something the reader has just this moment done, in the only
     area that can say anything about it. */
  const drawn = draw(reading({
    status: { words: { kind: "key", status: 401 }, verbs: { kind: "key", status: 401 }, panels: "" },
    words: null,
    verbs: null,
    selection: { panel: 0, start: 0, end: 4, term: "Ayer" },
    marked: null,
    markedStatus: { kind: "key", status: 401 },
  }));
  assert.strictEqual(sectionNamed(drawn, de.verbs).body, de.noAnswer);
  assert.strictEqual(sectionNamed(drawn, de.terms).body, de.noAnswer);
  assert.match(sectionNamed(drawn, markedIn("Spanisch")).body, /Schlüssel fehlt oder wurde abgelehnt \(401\)/);
});

test("the picked word does not repeat the reason the line under the sheet already gives", () => {
  const drawn = draw(reading({
    fault: { kind: "unreachable" },
    status: { words: { kind: "unreachable" }, verbs: "", panels: "" },
    words: null,
    selection: { panel: 0, start: 0, end: 4, term: "Ayer" },
    marked: null,
    markedStatus: { kind: "unreachable" },
  }));
  assert.strictEqual(sectionNamed(drawn, markedIn("Spanisch")).body, de.noAnswer);
});

/* ---- locked, and switched off ---- */

test("without an endpoint nothing a model fills is drawn, and one line says how to have it", () => {
  const drawn = draw(reading(), { ...SETTINGS, endpoint: "" });
  assert.deepStrictEqual(titles(drawn), ["Deutsch", "Englisch"]);
  const notes = drawn.sheet.querySelectorAll(".locked-note");
  assert.strictEqual(notes.length, 1, "said once");
  assert.strictEqual(notes[0].textContent, plain(de.lockedHow));
  /* The settings it names are a way there, as elsewhere in the app (a test
     persona looked for one, 2026-12-20). */
  const link = notes[0].querySelector(".text-link");
  assert.strictEqual(link?.textContent, "Einstellungen");
});

test("without an endpoint a picked word is answered as far as the aligner and Apple go", () => {
  /* author 2026-11-05: no explanation, and still a card. */
  const cards = [];
  const state = reading({
    selection: { panel: 0, start: 8, end: 16, term: "gobierno" },
    marked: { text: "gobierno", meaning: "Regierung", note: "", synonyms: [], bare: true, meaningBy: "aligner", placedBy: "aligner",
              ranges: { 1: [{ start: 18, end: 27 }], 2: [{ start: 14, end: 24 }] } },
    markedStatus: "",
  });
  const tools = { ...TOOLS, card: (card) => cards.push(card), cardFor: (code) => code !== "de", speak() {}, canSpeak: () => true };
  const drawn = draw(state, { ...SETTINGS, endpoint: "" }, { tools });
  assert.deepStrictEqual(titles(drawn), ["Deutsch", "Englisch", markedIn("Spanisch")]);
  const area = sectionNamed(drawn, markedIn("Spanisch"));
  const [row] = area.rows;
  assert.strictEqual(row.querySelector(".term").textContent, "gobierno");
  assert.ok(row.textContent.includes("Regierung"), "what it became in the reader's language");
  assert.deepStrictEqual(iconsOf(row), ["speak", "search", "card"], "nothing that explains");
  assert.strictEqual(area.node.querySelector(".label .status").textContent, "", "who did what stands behind the window's question mark");
  assert.ok(!whoDid(state, { text: de, settings: SETTINGS }).some(([label]) => label === "Wörter zugeordnet"), "who placed is never said");
  row.querySelector("button[data-icon='card']").dispatchEvent(new window.MouseEvent("click"));
  assert.deepStrictEqual([cards[0].term, meaningsText(cards[0].meanings)], ["gobierno", "Regierung"]);
  /* Framed where it went, as the aligner found it. */
  const lit = [...drawn.sheet.querySelectorAll(".pane .box")].slice(1, 3).map((box) => box.querySelector(".sel")?.textContent);
  assert.deepStrictEqual(lit, ["Regierung", "government"]);
  assert.strictEqual(drawn.sheet.querySelectorAll(".locked-note").length, 1, "and the line about what a model adds");

  /* A pack Apple could load says so where the meaning would stand. */
  const opened = [];
  const packless = draw({ ...state, marked: { ...state.marked, meaning: "", meaningBy: "", ranges: {}, missingPair: ["es", "de"] } },
    { ...SETTINGS, endpoint: "" }, { tools: { ...tools, translations: () => opened.push(1) } });
  const unmeant = sectionNamed(packless, markedIn("Spanisch")).rows[0];
  assert.strictEqual(unmeant.querySelector(".note").textContent, de.packMissing("Spanisch", "Deutsch"));
  unmeant.querySelector(".to-translations button").click();
  assert.strictEqual(opened.length, 1);
  /* A panel above already shows the button: the word says it without one. */
  const underPanel = draw({ ...state, panels: state.panels.map((entry, index) => (index === 1 ? { ...entry, status: "missing", text: "" } : entry)),
    marked: { ...state.marked, meaning: "", meaningBy: "", ranges: {}, missingPair: ["es", "de"] } },
  { ...SETTINGS, endpoint: "" }, { tools: { ...tools, translations: () => opened.push(1) } });
  const plain = sectionNamed(underPanel, markedIn("Spanisch")).rows[0];
  assert.strictEqual(plain.querySelector(".note").textContent, de.packMissing("Spanisch", "Deutsch"));
  assert.strictEqual(plain.querySelector(".to-translations"), null);
  assert.strictEqual(underPanel.sheet.querySelectorAll(".to-translations").length, 1);

  /* Apple's word for it, where no panel said. */
  const device = draw({ ...state, marked: { ...state.marked, meaningBy: "device", placedBy: "", ranges: {} } }, { ...SETTINGS, endpoint: "" }, { tools });
  assert.deepStrictEqual(whoDid({ ...state, marked: { ...state.marked, meaningBy: "device", placedBy: "", ranges: {} } }, { text: de, settings: SETTINGS }).at(-1),
    ["„gobierno“ übersetzt", "Apple (auf diesem Gerät)"]);
  assert.ok(device);
  /* Both, where the aligner's word and Apple's differ (author 2026-11-05):
     the two words, and both named. */
  const both = draw({ ...state, marked: { ...state.marked, meaning: "Regierung, Staat", meaningBy: "both" } }, { ...SETTINGS, endpoint: "" }, { tools });
  const credit = whoDid({ ...state, marked: { ...state.marked, meaning: "Regierung, Staat", meaningBy: "both" } }, { text: de, settings: SETTINGS })
    .map((line) => line.join(": ")).join(" · ");
  assert.match(credit, /„gobierno“ übersetzt: Apple/);
  assert.doesNotMatch(credit, /Wörter zugeordnet/);
  assert.match(sectionNamed(both, markedIn("Spanisch")).rows[0].textContent, /Regierung, Staat/);
});

test("without an endpoint a picked verb shows its base form, and Apple's dictionary where the explanation would stand", () => {
  /* author 2026-11-12: as with a model, from another source — the base form
     by Apple's tagger, the conjugation for a verb, and in the explanation's
     place a button to Apple's dictionary, only where one holds the word. */
  const looked = [];
  const cards = [];
  const tools = { ...TOOLS, card: (card) => cards.push(card), cardFor: (code) => code !== "de", speak() {}, canSpeak: () => true,
                  dictionary: (term, at) => looked.push([term, at]) };
  const state = reading({
    selection: { panel: 0, start: 17, end: 23, term: "impugnó" },
    marked: { text: "impugnó", meaning: "anfechten", note: "", synonyms: [], bare: true, meaningBy: "aligner", placedBy: "aligner",
              infinitive: "impugnar", basedBy: "device", dictionary: "impugnó", ranges: {} },
    markedStatus: "",
  });
  const drawn = draw(state, { ...SETTINGS, endpoint: "" }, { tools });
  const area = sectionNamed(drawn, markedIn("Spanisch"));
  const [row] = area.rows;
  assert.strictEqual(row.querySelector(".row-head .base").textContent, "impugnar");
  assert.strictEqual(row.querySelector(".row-head .equivalent").textContent, "anfechten");
  assert.strictEqual(row.querySelector(".row-head .grammar"), null, "no class the tagger may have wrong");
  assert.deepStrictEqual(iconsOf(row), ["speak", "conjugation", "card"]);
  const way = row.querySelector(".dictionary-way button");
  assert.strictEqual(way.textContent, de.dictionary);
  way.click();
  assert.deepStrictEqual(looked.map(([term]) => term), ["impugnó"]);
  assert.deepStrictEqual(whoDid(state, { text: de, settings: SETTINGS }).find(([label]) => label.startsWith("Grundform")),
    ["Grundform bestimmt („impugnó“)", "Apple (auf diesem Gerät)"]);
  row.querySelector("button[data-icon='card']").dispatchEvent(new window.MouseEvent("click"));
  assert.strictEqual(cards[0].term, "impugnar", "a verb's card is its base form's");

  /* No dictionary holds it: no button, nothing said instead. */
  const none = draw({ ...state, marked: { ...state.marked, dictionary: "" } }, { ...SETTINGS, endpoint: "" }, { tools });
  assert.strictEqual(sectionNamed(none, markedIn("Spanisch")).rows[0].querySelector(".dictionary-way"), null);
  /* Nowhere to show one (Windows): no button either. */
  const windows = draw(state, { ...SETTINGS, endpoint: "" }, { tools: { ...tools, dictionary: undefined } });
  assert.strictEqual(sectionNamed(windows, markedIn("Spanisch")).rows[0].querySelector(".dictionary-way"), null);
});

test("without an endpoint a looked-up word stands under the entry as with a model, its dictionary in place of an explanation", () => {
  /* author 2026-11-12: the short mode's row is drawn from what the machine
     says; nothing that asks a model is offered on it. */
  const looked = [];
  const tools = { ...TOOLS, dictionary: (term) => looked.push(term), speak() {}, canSpeak: () => true };
  const state = { ...SHORT(), text: "corrieron", panels: [
    { code: "es", name: "Spanisch", status: "ready", text: "corrieron" },
    { code: "de", name: "Deutsch", status: "ready", text: "liefen", engine: "device" },
  ], words: [{ text: "corrieron", meaning: "laufen", note: "", device: true, dictionary: "corrieron",
               verb: { infinitive: "correr", form: "corrieron" } }] };
  const drawn = draw(state, { ...SETTINGS, endpoint: "" }, { tools, onMore: () => {}, onExample: () => {} });
  const area = sectionNamed(drawn, de.term);
  const [row] = area.rows;
  assert.strictEqual(row.querySelector(".row-head .base").textContent, "correr");
  assert.strictEqual(row.querySelector(".row-head .equivalent").textContent, "laufen");
  assert.deepStrictEqual(iconsOf(row), ["speak", "search"], "no longer explanation, no example: those are a model's");
  row.querySelector(".dictionary-way button").click();
  assert.deepStrictEqual(looked, ["corrieron"]);
  assert.deepStrictEqual(whoDid(state, { text: de, settings: SETTINGS }).at(-1), ["Grundform bestimmt („corrieron“)", "Apple (auf diesem Gerät)"]);
  assert.strictEqual(drawn.sheet.querySelectorAll(".locked-note").length, 1);
  /* Switched off, not there. */
  const off = draw(state, { ...SETTINGS, endpoint: "", show: { verbs: "foreign", terms: "never" } }, { tools });
  assert.ok(!titles(off).includes(de.term));
});

test("where Apple translated, the line says so before what a model adds", () => {
  /* author 2026-11-05: reminded, not nagged — one wording wherever Apple
     translated, and what a model adds at that place. */
  const device = reading();
  device.panels = device.panels.map((entry, index) => (index ? { ...entry, engine: "device" } : entry));
  const note = draw(device, { ...SETTINGS, endpoint: "" }).sheet.querySelectorAll(".locked-note");
  assert.strictEqual(note.length, 1);
  assert.strictEqual(note[0].textContent,
    "Übersetzt von Apple (auf diesem Gerät). Verbinde in den Einstellungen ein KI-Modell für genauere Übersetzungen, hervorgehobene Begriffe und Erklärungen zu jedem Wort.");
  /* Nothing translated by Apple, nothing said about it. */
  assert.strictEqual(draw(reading(), { ...SETTINGS, endpoint: "" }).sheet.querySelector(".locked-note").textContent, plain(de.lockedHow));
});

test("a blank sheet without an endpoint has the line and no empty areas", () => {
  const drawn = draw(null, { ...SETTINGS, endpoint: "" });
  assert.deepStrictEqual(titles(drawn), []);
  assert.strictEqual(drawn.sheet.querySelectorAll(".locked-note").length, 1);
});

test("a reader's own language keeps the translation and drops the verb table", () => {
  const state = reading({
    source: { code: "de", name: "Deutsch" },
    panels: [
      { code: "de", name: "Deutsch", status: "ready", text: "Gestern focht die Regierung das Abkommen an." },
      { code: "es", name: "Spanisch", status: "ready", text: "Ayer el gobierno impugnó el acuerdo." },
    ],
  });
  assert.deepStrictEqual(titles(draw(state)), ["Spanisch"]);
});

/* ---- short mode ---- */

const SHORT = () => ({
  text: "meter la pata",
  short: true,
  source: { code: "es", name: "Spanisch" },
  panels: [
    { code: "es", name: "Spanisch", status: "ready", text: "meter la pata" },
    {
      code: "de",
      name: "Deutsch",
      status: "alternatives",
      text: "",
      alternatives: [
        { text: "ins Fettnäpfchen treten", note: "umgangssprachlich" },
        { text: "einen Fehler machen", note: "neutral" },
      ],
    },
  ],
  words: null,
  verbs: null,
  forms: [],
  wordAlign: null,
  verbAlign: null,
  status: { words: "", verbs: "", panels: "" },
  fault: null,
  busy: false,
});

test("a word in the sentence under a short text can be picked, and is framed there", () => {
  const sentence = { text: "No quiero meter la pata otra vez.", start: 10, end: 23 };
  const picked = [];
  const drawn = draw({ ...SHORT(), sentence }, SETTINGS, { onPick: (choice) => picked.push(choice) });
  const line = drawn.sheet.querySelector(".looked-up-in");
  const word = [...line.querySelectorAll(".w")].find((node) => node.textContent === "quiero");
  word.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, button: 0 }));
  word.dispatchEvent(new window.MouseEvent("mouseup", { bubbles: true, button: 0 }));
  const last = picked[picked.length - 1];
  assert.deepStrictEqual([last.panel, last.start, last.end, last.inSentence], [0, 3, 9, true]);

  const state = { ...SHORT(), sentence, selection: { panel: 0, start: 3, end: 9, inSentence: true, term: "quiero" } };
  const framed = draw(state, SETTINGS).sheet;
  assert.strictEqual(framed.querySelector(".looked-up-in .sel.picked")?.textContent, "quiero");
  assert.ok(!framed.querySelector(".pane .box .sel"), "not in the original, where 3 to 9 is something else");
});

test("beside the sentence a word was looked up in: the word alone, or the whole sentence", () => {
  const sentence = { text: "No quiero meter la pata otra vez.", start: 10, end: 23 };
  const chosen = [];
  const drawn = draw({ ...SHORT(), sentence }, SETTINGS, { onLookedUpIn: (choice) => chosen.push(choice) });
  const buttons = [...drawn.sheet.querySelectorAll(".looked-up-choices button")];
  assert.deepStrictEqual(buttons.map((node) => node.getAttribute("aria-label")), [de.wholeSentence, de.withoutSentence]);
  buttons.forEach((node) => node.click());
  assert.deepStrictEqual(chosen, [{ whole: "No quiero meter la pata otra vez." }, { alone: "meter la pata" }]);
  assert.ok(!draw({ ...SHORT(), sentence }, SETTINGS).sheet.querySelector(".looked-up-choices"), "nothing to press without a way to go");
});

test("the sentence a word came with stays under its field while the word is unchanged", () => {
  const sentence = { text: "No quiero meter la pata otra vez.", start: 10, end: 23 };
  const sheet = document.createElement("div");
  const picked = [];
  renderReading(sheet, { ...SHORT(), sentence }, {
    settings: SETTINGS, tools: TOOLS,
    edit: { editing: true, draft: "meter la pata", onDraft() {}, onEdit() {}, onTranslate() {} },
    onPick: (choice) => picked.push(choice),
    onLookedUpIn: () => {},
  });
  const line = sheet.querySelector(".looked-up-in");
  const shown = () => !line.closest("[hidden]");
  assert.ok(line && shown(), "standing while the word is the same");
  assert.ok(line.querySelector(".looked-up"), "the word lifted out of it, as while read");
  const choices = sheet.querySelector(".looked-up-choices");
  assert.ok(choices?.classList.contains("resting") && choices.inert, "its buttons keep their room, not there to press");
  const word = [...line.querySelectorAll(".w")].find((node) => node.textContent === "quiero");
  word?.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, button: 0 }));
  word?.dispatchEvent(new window.MouseEvent("mouseup", { bubbles: true, button: 0 }));
  assert.deepStrictEqual(picked, [], "nothing picked in it while written in");

  const field = sheet.querySelector("#draft");
  field.value = "meter la patita";
  field.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.ok(!shown(), "changed, the word is a text of its own");
  field.value = "meter la pata ";
  field.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.ok(shown(), "the same word again");
});

test("the field stands in whole lines, not as tall as a rounded-up measurement", async () => {
  const scroll = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "scrollHeight");
  const computed = globalThis.getComputedStyle;
  /* Two lines of 18.85 px and 10.6 px above and below are 58.9 px; the
     phone's enlarged page measured 60. */
  Object.defineProperty(window.HTMLTextAreaElement.prototype, "scrollHeight", { configurable: true, get: () => 60 });
  globalThis.getComputedStyle = () => ({ lineHeight: "18.85px", paddingTop: "10.6px", paddingBottom: "10.6px" });
  try {
    const sheet = document.createElement("div");
    renderReading(sheet, reading(), {
      settings: SETTINGS, tools: TOOLS,
      edit: { editing: true, draft: "Ayer", onDraft() {}, onEdit() {}, onTranslate() {} },
    });
    await Promise.resolve();
    const height = parseFloat(sheet.querySelector("#draft").style.height);
    assert.ok(Math.abs(height - 58.9) < 0.01, `${height}`);
  } finally {
    if (scroll) Object.defineProperty(window.HTMLTextAreaElement.prototype, "scrollHeight", scroll);
    else delete window.HTMLTextAreaElement.prototype.scrollHeight;
    if (computed) globalThis.getComputedStyle = computed;
    else delete globalThis.getComputedStyle;
  }
});

/* The card and hiding stand last, where they stay when the pointer has
   left (author 2026-11-25). */
test("the card and hiding stand last in every box and row, copying before them", () => {
  const tools = { ...TOOLS, card: () => {}, cardFor: () => true };
  const drawn = draw(SHORT(), SETTINGS, { tools });
  let seen = 0;
  for (const rail of drawn.sheet.querySelectorAll(".actions, .row-actions")) {
    const names = [...rail.querySelectorAll("button")].map((node) => node.dataset.icon);
    const kept = names.filter((name) => ["card", "vocabulary", "hide"].includes(name));
    if (!kept.length) continue;
    seen++;
    assert.deepStrictEqual(names.slice(-kept.length), kept, names.join(" "));
  }
  assert.ok(seen > 0);
});

test("the field a text is written in capitalizes nothing by itself", () => {
  const sheet = document.createElement("div");
  renderReading(sheet, null, {
    settings: SETTINGS, tools: TOOLS,
    edit: { editing: true, draft: "", onDraft() {}, onEdit() {}, onTranslate() {} },
  });
  assert.strictEqual(sheet.querySelector("#draft").getAttribute("autocapitalize"), "off");
});

test("a panel Apple cannot translate on an older iPhone says so", () => {
  const state = reading();
  state.panels[1] = { ...state.panels[1], status: "old-system", text: "" };
  const drawn = draw(state, { ...SETTINGS, modelDeclined: true });
  assert.ok(drawn.sheet.textContent.includes(de.oldSystem), "named even where no model is wanted");
});

test("a term's line in its row lies on the words inside it, so a word wrapped onto two lines has it under each", () => {
  const row = sectionNamed(draw(reading({ verbs: [VERB] })), de.verbs).rows[0];
  const term = row.querySelector(".row-head > .term");
  assert.ok(!term.classList.contains("mark"), "not on the first line's item, a block");
  assert.strictEqual(term.firstElementChild.className, "mark vmark0");
  assert.strictEqual(term.textContent, VERB.form);
});

test("a term that is the whole text has no line in its row either", () => {
  const text = "Tomar el pelo a alguien.";
  const state = reading({ text, words: [{ text: "tomar el pelo a alguien", meaning: "jemanden veräppeln" }, { text: "pelo", meaning: "Haar" }] });
  state.panels[0] = { ...state.panels[0], text };
  const terms = [...draw(state).sheet.querySelectorAll(".row .term")];
  assert.deepStrictEqual(terms.map((node) => !!node.querySelector(".mark")), [false, true]);
});

test("a word corrected says so under it, and can be looked up as typed", () => {
  const chosen = [];
  const state = { ...SHORT(), text: "meter la pata", spelling: { typed: "meter la pta", meant: "meter la pata" } };
  const drawn = draw(state, SETTINGS, { onSpelling: (choice) => chosen.push(choice) });
  const line = drawn.sheet.querySelector(".spelled");
  assert.strictEqual(line.textContent, de.correctedFrom("meter la pta"));
  assert.strictEqual(line.querySelector("button.text-link").textContent, "meter la pta", "the typed words are the link");
  assert.ok(line.querySelector("svg"), "a tick in front of a correction");
  assert.strictEqual(drawn.sheet.querySelector(".pane .box").textContent, "meter la pata", "the original is the word meant");
  line.querySelector("button").click();
  assert.deepStrictEqual(chosen, [{ typed: "meter la pta" }]);
});

test("a word only offered is one press away, and nothing without one", () => {
  const chosen = [];
  const state = { ...SHORT(), spelling: { typed: "meter la pata", offer: "meter la pita" } };
  const drawn = draw(state, SETTINGS, { onSpelling: (choice) => chosen.push(choice) });
  const press = drawn.sheet.querySelector(".spelled button");
  assert.strictEqual(drawn.sheet.querySelector(".spelled").textContent, de.didYouMean("meter la pita"));
  assert.strictEqual(press.textContent, "meter la pita");
  press.click();
  assert.deepStrictEqual(chosen, [{ offer: "meter la pita" }]);
  assert.ok(drawn.sheet.querySelector(".spelled svg"), "ticked as a corrected word is (author 2026-11-23)");
  assert.ok(!draw(SHORT()).sheet.querySelector(".spelled"));
});

test("short mode holds a dictionary entry and nothing about a verb table", () => {
  const drawn = draw(SHORT());
  assert.deepStrictEqual(titles(drawn), ["Deutsch"]);
  const entries = drawn.sheet.querySelector(".box.rows.entries");
  assert.ok(entries, "the translations are a list of fields");
  assert.strictEqual(entries.querySelectorAll(".row").length, 2);
});

test("a word looked up in its sentence shows the sentence and marks the first line", () => {
  const sentence = { text: "No quiero meter la pata otra vez.", start: 10, end: 23 };
  const drawn = draw({ ...SHORT(), sentence });
  const line = drawn.sheet.querySelector(".looked-up-in");
  assert.strictEqual(line.textContent, sentence.text);
  assert.strictEqual([...line.querySelectorAll(".looked-up")].map((node) => node.textContent).join(""), "meter la pata");
  assert.ok(!line.querySelector("button"), "a line to read, nothing to press");
  const notes = [...drawn.sheet.querySelectorAll(".entries .row .grammar")].map((node) => node.textContent);
  assert.deepStrictEqual(notes, [de.inSentence, "neutral"], "the first line is the meaning there, instead of its note");

  const plain = draw(SHORT());
  assert.ok(!plain.sheet.querySelector(".looked-up-in"), "without a sentence, the entry as it was");
  assert.strictEqual(plain.sheet.querySelector(".entries .grammar").textContent, "umgangssprachlich");
});

test("a looked-up term that is the words themselves has its head line and all its buttons", () => {
  const state = { ...SHORT(), words: [{ text: "meter la pata", spot: "meter la pata", meaning: "sich blamieren",
    note: "einen peinlichen Fehler machen; umgangssprachlich" }] };
  const drawn = draw(state, SETTINGS, { onMore: () => {}, onExample: () => {}, onFold: () => {},
    tools: { ...TOOLS, speak: () => {}, canSpeak: () => true, card: () => {}, cardFor: () => true, search: () => {} } });
  const term = sectionNamed(drawn, de.term);
  assert.ok(term, "under the entry, headed in the singular");
  assert.deepStrictEqual(titles(drawn), ["Deutsch", de.term]);
  assert.strictEqual(term.rows.length, 1);
  assert.strictEqual(term.rows[0].querySelector(".term").textContent, "meter la pata", "a head line like every term's");
  assert.strictEqual(term.rows[0].querySelector(".explanation").textContent, "einen peinlichen Fehler machen; umgangssprachlich");
  assert.deepStrictEqual(iconsOf(term.rows[0]), ["speak", "more", "example", "search", "card"],
    "every button a term has, though the entry above has voice and card too");
  assert.ok(!term.rows[0].querySelector(".mark"), "no line under it and nothing to light up, as above");
  assert.ok(!drawn.sheet.querySelector(".pane:first-child .mark"), "nothing underlined: the term is what stands there");
  assert.ok(term.node.querySelector(".fold"), "it folds like every section");
});

test("a looked-up term reaching into its sentence is a row of its own, coloured in the sentence", () => {
  const sentence = { text: "Otra vez metí la pata delante de todos.", start: 17, end: 21 };
  const state = { ...SHORT(), text: "pata", sentence,
    words: [{ text: "metí la pata", spot: "metí la pata", meaning: "sich blamieren", note: "einen peinlichen Fehler machen" }] };
  state.panels[0] = { ...state.panels[0], text: "pata" };
  const drawn = draw(state);
  const row = sectionNamed(drawn, de.term).rows[0];
  assert.strictEqual(row.querySelector(".term").textContent, "metí la pata");
  const line = drawn.sheet.querySelector(".looked-up-in");
  assert.strictEqual(line.textContent, sentence.text, "the sentence reads as it did");
  const marks = [...line.querySelectorAll(".mark.tmark0")];
  assert.deepStrictEqual(marks.map((node) => node.textContent), ["metí la pata"], "one piece, so the pointer lights it as one");
  assert.deepStrictEqual([marks[0].dataset.markFrom, marks[0].dataset.markTo], ["9", "21"]);
  const lifted = line.querySelector(".looked-up");
  assert.strictEqual(lifted.textContent, "pata", "the looked-up word still stands out");
  assert.ok(lifted.closest(".tmark0"), "inside the term's mark");
  assert.ok(!drawn.sheet.querySelector(".pane:first-child .box .mark"), "with a sentence, marked there alone");
  assert.strictEqual(row.dataset.hl, "tmark0", "in the app's accent, row and line alike");

  const folded = draw({ ...state, folded: new Set(["terms"]) });
  assert.ok(!folded.sheet.querySelector(".looked-up-in .tmark0"), "folded away, the colour goes with it");
});

test("a looked-up term whose words stand apart in its sentence is drawn whole, and marked where they stand", () => {
  const text = "Viele Fachleute stellen die Ergebnisse der Studie in Frage.";
  const sentence = { text, start: text.indexOf("Frage"), end: text.indexOf("Frage") + 5 };
  const state = { ...SHORT(), text: "Frage", sentence,
    words: [{ text: "in Frage stellen", spot: "stellen + in Frage", meaning: "bezweifeln", note: "an etwas zweifeln" }] };
  state.panels[0] = { ...state.panels[0], text: "Frage" };
  const drawn = draw(state);
  assert.strictEqual(sectionNamed(drawn, de.term).rows[0].querySelector(".term").textContent, "in Frage stellen");
  const marks = [...drawn.sheet.querySelectorAll(".looked-up-in .mark.tmark0")].map((node) => node.textContent);
  assert.deepStrictEqual(marks, ["stellen", "Frage"], "both parts, the small word between left out");
  assert.ok(!drawn.sheet.querySelector(".pane:first-child .box .mark"), "with a sentence, marked there alone");
});

test("a lookup's term that is part of the words is marked among them, and is a row of its own", () => {
  const state = { ...SHORT(), text: "ese zascandil entrometido",
    words: [{ text: "zascandil", spot: "zascandil", meaning: "Wichtigtuer", note: "jemand, der sich überall einmischt" }] };
  state.panels[0] = { ...state.panels[0], text: "ese zascandil entrometido" };
  const tools = { ...TOOLS, speak: () => {}, canSpeak: () => true, card: () => {}, cardFor: () => true, search: () => {} };
  const drawn = draw(state, SETTINGS, { tools, onMore: () => {}, onExample: () => {} });
  const marked = drawn.sheet.querySelector(".pane:first-child .box .tmark0");
  assert.strictEqual(marked?.textContent, "zascandil", "without a sentence, in the words themselves");
  assert.deepStrictEqual(iconsOf(sectionNamed(drawn, de.term).rows[0]), ["speak", "more", "example", "search", "card"],
    "its own voice and card: the entry above is about all three words");
});

test("a lookup's term among the words is marked there, not in the sentence", () => {
  const sentence = { text: "Muchos años más tarde, sus restos fueron trasladados a un monumento.", start: 27, end: 52 };
  const state = { ...SHORT(), text: "restos fueron trasladados", sentence,
    words: [{ text: "fueron trasladados", spot: "fueron trasladados", meaning: "verlegen", note: "an einen anderen Ort bringen",
              verb: { infinitive: "trasladar", person: "ellos/ellas/ustedes", tense: "pretérito indefinido" } }] };
  state.panels[0] = { ...state.panels[0], text: "restos fueron trasladados" };
  const drawn = draw(state);
  assert.strictEqual(drawn.sheet.querySelector(".pane:first-child .box .tmark0")?.textContent, "fueron trasladados");
  assert.ok(!drawn.sheet.querySelector(".looked-up-in .tmark0"), "the sentence only lifts the looked-up words");
  assert.ok(sectionNamed(drawn, de.term).rows[0].querySelector(".term > .mark.tmark0"), "marked below as above");
});

test("in short mode the looked-up word and every foreign line can be said aloud", () => {
  const said = [];
  const tools = { ...TOOLS, reader: "de", speak: (word, code) => said.push([word, code]), canSpeak: () => true };
  const state = SHORT();
  state.panels.push({ code: "en", name: "Englisch", status: "alternatives", alternatives: [{ text: "to put one's foot in it" }] });
  const drawn = draw(state, SETTINGS, { tools });
  const original = drawn.sheet.querySelector(".pane:first-child .actions button[data-icon='speak']");
  assert.ok(original, "the word itself");
  original.dispatchEvent(new window.MouseEvent("click"));
  assert.deepStrictEqual(said[0], ["meter la pata", "es"]);
  const lines = [...drawn.sheet.querySelectorAll(".entries .row")];
  assert.deepStrictEqual(lines.map((row) => iconsOf(row).includes("speak")), [false, false, true],
    "the English line, never the reader's own German ones");
  assert.ok(!draw(reading(), SETTINGS, { tools }).sheet.querySelector(".pane:first-child .actions button[data-icon='speak']"),
    "a longer text is read, not listened to");
});

test("a looked-up verb form is a verb row under the term's heading", () => {
  const state = { ...SHORT(), text: "indique",
    words: [{ text: "indique", spot: "indique", meaning: "angeben", note: "etwas schriftlich nennen",
              verb: { infinitive: "indicar", person: "él/ella/usted", tense: "presente de subjuntivo" } }] };
  state.panels[0] = { ...state.panels[0], text: "indique" };
  const tools = { ...TOOLS, speak: () => {}, canSpeak: () => true, card: () => {}, cardFor: () => true, search: () => {} };
  const row = sectionNamed(draw(state, SETTINGS, { tools, onMore: () => {}, onExample: () => {} }), de.term).rows[0];
  assert.strictEqual(row.querySelector(".base").textContent, "indicar");
  assert.strictEqual(row.querySelector(".grammar").textContent, "él/ella/usted · presente de subjuntivo");
  assert.strictEqual(row.querySelector(".explanation").textContent, "etwas schriftlich nennen");
  assert.deepStrictEqual(iconsOf(row), ["speak", "more", "example", "search", "card"],
    "a term's buttons, a verb's too: the conjugation is the verb forms'");
});

test("a verb among the terms shows its base form without a class, and searches by it", () => {
  const searched = [];
  const state = reading();
  state.words = [{ text: "verpeilt", meaning: "rater", note: "ugs. für etwas versäumen", verb: { infinitive: "verpeilen" } }];
  const tools = { ...TOOLS, search: (term) => searched.push(term) };
  const row = sectionNamed(draw(state, SETTINGS, { tools }), de.terms).rows[0];
  assert.strictEqual(row.querySelector(".base").textContent, "verpeilen");
  assert.strictEqual(row.querySelector(".grammar"), null, "the word is what is new, not its form");
  assert.ok(iconsOf(row).includes("search") && !iconsOf(row).includes("conjugation"));
  row.querySelector("button[data-icon='search']").click();
  assert.deepStrictEqual(searched, ["verpeilen"]);
});

test("an empty section in a foreign text names the reader's level, in the reader's own text the old sentence", () => {
  const state = reading({ words: [], verbs: [] });
  const empty = (drawn, title) => [...drawn.sheet.querySelectorAll(".pane.empty")].find((pane) => pane.textContent.includes(title))?.querySelector(".empty-note")?.textContent;
  const foreign = draw(state, { ...SETTINGS, levels: { ...SETTINGS.levels, [state.source.code]: "B2" } });
  assert.strictEqual(empty(foreign, de.terms), "keine über B2-Niveau gefunden");
  assert.strictEqual(empty(foreign, de.verbs), "keine über B2-Niveau gefunden");
  assert.strictEqual(de.verbs, "Verbformen");
  const own = draw({ ...state, source: { ...state.source, code: SETTINGS.languages[0] } }, SETTINGS);
  assert.strictEqual(empty(own, de.terms), de.noTerms);
});

test("a phrase among the terms shows its base form after an arrow and searches by it; a noun shows none", () => {
  const searched = [];
  const state = reading();
  state.words = [{ text: "fumbled for", meaning: "nach etwas tasten", phraseBase: "fumble for", headword: "fumble for" },
                 { text: "Kellerräume", meaning: "Kellerraum", headword: "Kellerraum", wordClass: { kind: "noun", number: "plural" } }];
  const tools = { ...TOOLS, search: (term) => searched.push(term) };
  const [phrase, noun] = sectionNamed(draw(state, SETTINGS, { tools }), de.terms).rows;
  assert.strictEqual(phrase.querySelector(".base").textContent, "fumble for");
  phrase.querySelector("button[data-icon='search']").click();
  assert.deepStrictEqual(searched, ["fumble for"]);
  assert.strictEqual(noun.querySelector(".base"), null);
});

test("a lookup with nothing to explain says so in one line", () => {
  const drawn = draw({ ...SHORT(), words: [] });
  const term = sectionNamed(drawn, de.term);
  assert.ok(term.node.classList.contains("empty"));
  assert.strictEqual(term.node.querySelector(".empty-note").textContent, de.noTerm);
  assert.strictEqual(de.noTerm, "kein schwieriger Begriff gefunden");

  const off = draw({ ...SHORT(), words: [] }, { ...SETTINGS, show: { verbs: "foreign", terms: "never" } });
  assert.ok(!sectionNamed(off, de.term), "switched off, not drawn");
});

test("another meaning said in the reader's language stands like a translation", () => {
  const state = SHORT();
  state.panels[1].alternatives[1] = { text: "einen Fehler machen", note: "a mistake", gloss: true };
  const notes = draw(state).sheet.querySelectorAll(".entries .row .grammar");
  assert.ok(!notes[0].classList.contains("gloss"));
  assert.ok(notes[1].classList.contains("gloss"));
  assert.strictEqual(notes[1].textContent, "a mistake");
});

test("a marked word in short mode is drawn, because it is asked for", () => {
  /* It was not, and the click still went out: four questions asked and paid
     for, and nothing at all on screen. */
  const state = { ...SHORT(), selection: { panel: 0, start: 0, end: 5, term: "meter" },
    marked: { text: "meter", meaning: "stecken", note: "Alltagsverb.", synonyms: ["introducir"] },
    markedStatus: "" };
  const drawn = draw(state);
  assert.ok(titles(drawn).includes(markedIn("Spanisch")));
  assert.ok(drawn.sheet.querySelector(`[data-section="${MARKED}"]`), "and findable again");
  assert.strictEqual(drawn.sheet.querySelectorAll(".synonym").length, 1);
});

test("a word picked in a sentence of another language than the looked-up word's is in the sentence's", () => {
  const sentence = { text: "I always meter la pata at parties.", start: 9, end: 22, code: "en", apart: true };
  const state = { ...SHORT(), sentence, selection: { panel: 0, start: 2, end: 8, inSentence: true, term: "always" },
    marked: { text: "always", meaning: "immer", note: "", synonyms: [] }, markedStatus: "" };
  const drawn = draw(state);
  assert.ok(titles(drawn).includes(markedIn("Englisch")));
  assert.ok(!titles(drawn).includes(markedIn("Spanisch")));
});

test("in short mode a single word can be picked too", () => {
  const one = { ...SHORT(), text: "pereza", panels: [
    { code: "es", name: "Spanisch", status: "ready", text: "pereza" },
    SHORT().panels[1],
  ] };
  assert.ok(draw(one).sheet.querySelector(".box.words .w"), "the one word is pickable");
});

test("in short mode the words of a dictionary line can be picked", () => {
  const picks = [];
  const drawn = draw(SHORT(), SETTINGS, { onPick: (choice) => picks.push(choice) });
  const lines = drawn.sheet.querySelectorAll(".box.rows.entries .row");
  const words = lines[1].querySelectorAll(".term.words .w");
  assert.deepStrictEqual([...words].map((w) => w.textContent), ["einen", "Fehler", "machen"]);
  const word = words[1];
  word.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  const last = picks[picks.length - 1];
  assert.deepStrictEqual(
    { panel: last.panel, entry: last.entry, start: last.start, end: last.end },
    { panel: 1, entry: 1, start: 6, end: 12 },
  );
});

test("a word picked in a dictionary line is framed in that line alone", () => {
  const state = { ...SHORT(),
    selection: { panel: 1, entry: 1, start: 6, end: 12, term: "Fehler" },
    marked: { text: "Fehler", meaning: "error", note: "", synonyms: [] },
    markedStatus: "" };
  const drawn = draw(state);
  const lines = drawn.sheet.querySelectorAll(".box.rows.entries .row");
  assert.strictEqual(lines[0].querySelector(".sel"), null);
  assert.strictEqual(lines[1].querySelector(".sel.picked").textContent, "Fehler");
  assert.ok(titles(drawn).includes(markedIn("Deutsch")));
  /* Folded away, the area takes the frame with it, as in a panel. */
  const folded = draw({ ...state, folded: new Set(["marked"]) });
  assert.strictEqual(folded.sheet.querySelector(".box.rows.entries .sel"), null);
});

test("a word picked in the sentence of a short text loses its frame with its area folded", () => {
  const sentence = { text: "Otra vez metí la pata delante de todos.", start: 17, end: 21 };
  const state = { ...SHORT(), text: "pata", sentence,
    selection: { panel: 0, inSentence: true, start: 9, end: 13, term: "metí" },
    marked: { text: "metí", meaning: "steckte", note: "", synonyms: [] },
    markedStatus: "" };
  state.panels[0] = { ...state.panels[0], text: "pata" };
  assert.ok(draw(state).sheet.querySelector(".looked-up-in .sel"));
  assert.strictEqual(draw({ ...state, folded: new Set(["marked"]) }).sheet.querySelector(".looked-up-in .sel"), null);
});

/* author 2026-12-06: "prueba" picked in a dictionary line went onto its
   card with "prueba" as the sentence it was met in. In short mode a card
   has a sentence only where the word was looked up in one. */
test("in short mode a card's sentence is the one looked up in, never the word itself", () => {
  const cards = [];
  const tools = { ...TOOLS, card: (card) => cards.push(card), cardFor: (code) => code !== "de" };
  const press = (drawn, selector) => drawn.sheet.querySelector(`${selector} .row-actions [data-icon='card']`)
    .dispatchEvent(new window.MouseEvent("click"));
  const base = () => {
    const state = { ...SHORT(), text: "prueba",
      words: [{ text: "prueba", meaning: "Probe, Beweis", note: "Ein Test.", wordClass: { kind: "noun" } }],
      status: { words: "done", verbs: "", panels: "" } };
    state.panels = [
      { code: "es", name: "Spanisch", status: "ready", text: "prueba" },
      { code: "de", name: "Deutsch", status: "alternatives", text: "", alternatives: [{ text: "Test" }, { text: "Probe" }] },
      { code: "en", name: "Englisch", status: "alternatives", text: "", alternatives: [{ text: "test" }, { text: "proof" }] },
    ];
    return state;
  };
  const marked = (term) => ({ text: term, meaning: "Probe, Beweis", note: "", synonyms: [] });
  /* Picked in another panel's dictionary line. */
  press(draw({ ...base(), selection: { panel: 2, entry: 0, start: 0, end: 4, term: "test" }, marked: marked("test"), markedStatus: "" },
    SETTINGS, { tools }), `[data-section="${MARKED}"]`);
  /* Picked in the looked-up word itself, looked up alone. */
  press(draw({ ...base(), selection: { panel: 0, start: 0, end: 6, term: "prueba" }, marked: marked("prueba"), markedStatus: "" },
    SETTINGS, { tools }), `[data-section="${MARKED}"]`);
  /* The term below the entry. */
  press(draw(base(), SETTINGS, { tools }), ".row[data-hl='tmark0']");
  assert.deepStrictEqual(cards.map((card) => card.context ?? null), [null, null, null]);

  /* Looked up in a sentence: that sentence, without the word's translation
     as its own. */
  const sentence = { text: "Mañana tenemos una prueba de matemáticas.", start: 19, end: 25, code: "es" };
  press(draw({ ...base(), sentence, selection: { panel: 0, start: 0, end: 6, term: "prueba" }, marked: marked("prueba"), markedStatus: "" },
    SETTINGS, { tools }), `[data-section="${MARKED}"]`);
  press(draw({ ...base(), sentence }, SETTINGS, { tools }), ".row[data-hl='tmark0']");
  assert.deepStrictEqual(cards.slice(3).map((card) => card.context),
    [{ sentence: sentence.text, translation: "" }, { sentence: sentence.text, translation: "" }]);
});

test("short mode without a model shows the device's translation and the one line", () => {
  const state = SHORT();
  state.panels[1] = { code: "de", name: "Deutsch", status: "ready", text: "ins Fettnäpfchen treten", engine: "device" };
  const drawn = draw(state, { ...SETTINGS, endpoint: "" });
  assert.deepStrictEqual(titles(drawn), ["Deutsch"]);
  assert.strictEqual(sectionNamed(drawn, "Deutsch").body, "ins Fettnäpfchen treten");
  const notes = drawn.sheet.querySelectorAll(".locked-note");
  assert.strictEqual(notes.length, 1);
  /* What a model adds to a word looked up, not to a reading. */
  assert.strictEqual(notes[0].textContent, `${de.byApple} ${plain(de.lockedHowShort)}`);
  assert.match(plain(de.lockedHowShort), /Bedeutungen/);
});

/* ---- the buttons of a row ---- */

const VERB = { form: "impugnó", infinitive: "impugnar", meaning: "anfechten",
               person: "3. Person Singular", tense: "Indefinido" };

test("a verb offers its conjugation and no search", () => {
  const drawn = draw(reading({ verbs: [VERB] }));
  assert.deepStrictEqual(iconsOf(sectionNamed(drawn, de.verbs).rows[0]), ["conjugation"]);
});

test("a term offers the search alone", () => {
  const drawn = draw(reading({
    words: [{ text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", spot: "acuerdo" }],
  }));
  assert.deepStrictEqual(iconsOf(sectionNamed(drawn, de.terms).rows[0]), ["search"]);
});

test("the search names the service it opens where that is known", () => {
  const state = () => reading({ words: [{ text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", spot: "acuerdo" }] });
  const label = (tools) => sectionNamed(draw(state(), SETTINGS, { tools }), de.terms).rows[0]
    .querySelector("button[data-icon='search']").getAttribute("aria-label");
  assert.strictEqual(label({ ...TOOLS, searchName: () => "DuckDuckGo" }), "Mit DuckDuckGo suchen");
  assert.strictEqual(label({ ...TOOLS, searchName: () => "" }), de.search, "a phone's: Safari decides");
});

test("a marked word that is a verb is treated as one", () => {
  /* The first line is the verb table's line, and the buttons are the verb
     row's buttons. */
  const drawn = draw(reading({
    selection: { panel: 0, start: 17, end: 24, term: "impugnó" },
    marked: { text: "impugnó", infinitive: "impugnar", meaning: "anfechten",
              person: "3. Person Singular", tense: "Indefinido", note: "Rechtssprache.", synonyms: [] },
    markedStatus: "",
  }));
  const row = sectionNamed(drawn, markedIn("Spanisch")).rows[0];
  assert.deepStrictEqual(iconsOf(row), ["conjugation"]);
  assert.deepStrictEqual(
    [...row.querySelectorAll(".row-head > span")].map((s) => s.className),
    ["term", "arrow", "base", "equivalent", "grammar"],
  );
});

test("the picked word is framed where it was picked and lifted everywhere else", () => {
  /* The frame is the reader's own doing. In the other panels the same word is
     a finding — the word aligner said where it went — and a frame there would
     say three words had been clicked. */
  const drawn = draw(reading({
    selection: { panel: 0, start: 28, end: 35, term: "acuerdo" },
    marked: { text: "acuerdo", meaning: "Abkommen", ranges: { 1: [{ start: 32, end: 40 }], 2: [{ start: 40, end: 49 }] },
              note: "Vertragsrecht.", synonyms: [] },
    markedStatus: "",
  }));
  const panels = [...drawn.sheet.querySelectorAll(".box.words")];
  assert.strictEqual(panels.length, 3);
  assert.strictEqual(panels[0].querySelectorAll(".sel.picked").length, 1, "framed in its own panel");
  assert.strictEqual(panels[1].querySelectorAll(".sel").length, 1, "found in the translation");
  assert.strictEqual(panels[1].querySelectorAll(".sel.picked").length, 0, "but not framed there");
  assert.strictEqual(panels[2].querySelectorAll(".sel.picked").length, 0);
});

test("the picked word's area says which panel it was picked in", () => {
  /* The same word is asked about differently in each of them, and nothing
     else on the sheet says which one was clicked. */
  const spanish = draw(reading({
    selection: { panel: 0, start: 28, end: 35, term: "acuerdo" },
    marked: null, markedStatus: "working",
  }));
  assert.ok(titles(spanish).includes(markedIn("Spanisch")));
  const english = draw(reading({
    selection: { panel: 2, start: 0, end: 9, term: "Yesterday" },
    marked: null, markedStatus: "working",
  }));
  assert.ok(titles(english).includes(markedIn("Englisch")));
});

test("panels nothing came to are read again on one button, under the last of them", () => {
  /* author 2026-11-30. */
  const asked = [];
  const tools = { ...TOOLS, readAgain: () => asked.push(true) };
  const state = reading({ panels: [reading().panels[0], { code: "de", name: "Deutsch", status: "no-answer", text: "" },
    { code: "en", name: "Englisch", status: "no-answer", text: "" }] });
  const { sheet } = draw(state, SETTINGS, { tools });
  const ways = sheet.querySelectorAll(".read-again button");
  assert.strictEqual(ways.length, 1);
  assert.strictEqual(ways[0].textContent, de.tryAgain);
  ways[0].click();
  assert.strictEqual(asked.length, 1);
  assert.ok(!draw({ ...state, busy: true }, SETTINGS, { tools }).sheet.querySelector(".read-again"), "not while it is read");
});

test("the reason a reading failed has the way to try again beside it, wherever it stands", () => {
  /* author 2026-12-21: Apple filled the panels, so no panel came to nothing
     and the reason stood without a button. It stays until pressed. */
  const fault = { kind: "unreachable" };
  const asked = [];
  const tools = { ...TOOLS, readAgain: () => asked.push(true) };
  const failed = reading({ fault, status: { words: fault, verbs: fault, panels: "" }, words: null, verbs: null });
  const { sheet } = draw(failed, SETTINGS, { tools });
  const ways = sheet.querySelectorAll(".read-again button");
  assert.strictEqual(ways.length, 1, "once");
  const terms = [...sheet.children].find((child) => child.contains([...sheet.querySelectorAll(".name")].find((name) => name.textContent === de.terms)));
  assert.strictEqual(terms.nextElementSibling, ways[0].closest(".read-again"), "right after the section that says why");
  ways[0].click();
  assert.strictEqual(asked.length, 1);
  /* Nothing on the sheet failed: the line under the sheet says why, and
     the button stands at the sheet's end, right above it. */
  const under = draw(reading({ fault }), SETTINGS, { tools }).sheet;
  assert.strictEqual(under.querySelectorAll(".read-again").length, 1);
  assert.strictEqual(under.lastElementChild, under.querySelector(".read-again"));
  assert.ok(!draw({ ...failed, busy: true }, SETTINGS, { tools }).sheet.querySelector(".read-again"), "not while it is read");
  assert.ok(!draw(reading(), SETTINGS, { tools }).sheet.querySelector(".read-again"), "not without a fault");
});

test("a word being looked up stands at once where its row will have it, the heading saying it is looked up", () => {
  const working = draw(reading({ selection: { panel: 0, start: 17, end: 24, term: "impugnó" }, marked: null, markedStatus: "working" }));
  const area = sectionNamed(working, markedIn("Spanisch"));
  assert.strictEqual(area.rows.length, 1);
  assert.strictEqual(area.rows[0].querySelector(".row-head > .term").textContent, "impugnó", "the first line's word");
  assert.strictEqual(area.rows[0].querySelector(".row-main").textContent, "impugnó", "and nothing else yet");
  assert.ok(area.rows[0].classList.contains("waiting") && area.rows[0].dataset.hl === "sel", "its line at the edge, through the height kept");
  assert.ok(area.status.includes(de.searching));
  const done = draw(reading({ selection: { panel: 0, start: 17, end: 24, term: "impugnó" },
    marked: { text: "impugnó", infinitive: "impugnar", meaning: "anfechten", synonyms: [] }, markedStatus: "" }));
  assert.strictEqual(sectionNamed(done, markedIn("Spanisch")).rows[0].querySelector(".row-head").firstElementChild.className, "term", "where the answer puts it");
});

test("a picked word's area keeps the height of the one before while the next is looked up", () => {
  /* author 2026-11-30: a synonym clicked shrank the area to a line, and it
     grew back once the answer stood. */
  const done = draw(reading({
    selection: { panel: 0, start: 17, end: 24, term: "impugnó" },
    marked: { text: "impugnar", infinitive: "impugnar", meaning: "anfechten", synonyms: ["recurrir"] },
    markedStatus: "",
  }));
  const before = done.sheet.querySelector(`[data-section="${MARKED}"] .box`);
  Object.defineProperty(before, "offsetHeight", { value: 180 });
  const working = { ...reading({ selection: { panel: 0, start: 17, end: 24, term: "impugnó" }, marked: null, markedStatus: "working" }) };
  renderReading(done.sheet, working, { settings: SETTINGS, tools: TOOLS,
    edit: { editing: false, draft: "", onDraft() {}, onEdit() {}, onTranslate() {} },
    onPick() {}, onLookUp() {}, onStep() {}, onFold() {}, onMore() {}, onExample() {} });
  assert.strictEqual(done.sheet.querySelector(`[data-section="${MARKED}"] .box`).style.minHeight, "180px");
  /* Another sheet's area is no measure for it. */
  const first = draw(working);
  assert.strictEqual(first.sheet.querySelector(`[data-section="${MARKED}"] .box`).style.minHeight, "", "nothing before it: its own height");
});

test("a verb already in its base form has no arrow", () => {
  /* "anfechten → anfechten" says nothing twice; the person and tense stay. */
  const heads = (row) => [...row.querySelectorAll(".row-head > span")].map((s) => s.className);
  const verbs = draw(reading({ verbs: [{ ...VERB, form: "Impugnar", tense: "Infinitivo", person: "" }] }));
  assert.deepStrictEqual(heads(sectionNamed(verbs, de.verbs).rows[0]), ["term", "equivalent", "grammar"]);
  const state = { ...SHORT(), text: "indicar",
    words: [{ text: "indicar", spot: "indicar", meaning: "angeben", verb: { infinitive: "indicar", tense: "infinitivo" } }] };
  assert.ok(!sectionNamed(draw(state), de.term).rows[0].querySelector(".arrow"), "a looked-up verb");
  const picked = draw(reading({
    selection: { panel: 0, start: 17, end: 24, term: "impugnó" },
    marked: { text: "impugnar", infinitive: "impugnar", meaning: "anfechten", synonyms: [] },
    markedStatus: "",
  }));
  assert.ok(!sectionNamed(picked, markedIn("Spanisch")).rows[0].querySelector(".arrow"), "a picked verb");
  assert.ok(sectionNamed(draw(reading({ verbs: [VERB] })), de.verbs).rows[0].querySelector(".arrow"),
    "a conjugated form keeps it");
});

test("a marked word that is not a verb has no conjugation to offer", () => {
  const drawn = draw(reading({
    selection: { panel: 0, start: 28, end: 35, term: "acuerdo" },
    marked: { text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", synonyms: [] },
    markedStatus: "",
  }));
  assert.deepStrictEqual(iconsOf(sectionNamed(drawn, markedIn("Spanisch")).rows[0]), ["search"]);
});

const trailOf = (drawn) =>
  [...drawn.sheet.querySelectorAll(`[data-section="${MARKED}"] .label .trail .icon`)];

test("the chevrons along the synonyms appear once a synonym has been clicked", () => {
  const first = { text: "impugnó", meaning: "anfechten", note: "…", synonyms: ["recurrir"] };
  const before = draw(reading({
    selection: { panel: 0, start: 0, end: 7, term: "impugnó" },
    marked: first,
    markedStatus: "",
  }));
  assert.strictEqual(trailOf(before).length, 0, "nowhere to step to yet");

  const second = { text: "recurrir", meaning: "zurückgreifen", note: "Rechtssprache.", synonyms: [], back: first };
  const steps = [];
  const after = draw(reading({
    selection: { panel: 0, start: 0, end: 7, term: "recurrir" },
    marked: second,
    markedTrail: [first, second],
    markedPlace: 1,
    markedStatus: "",
  }), SETTINGS, { onStep: (delta) => steps.push(delta) });
  const [back, forward] = trailOf(after);
  assert.deepStrictEqual([back.dataset.icon, forward.dataset.icon], ["previous", "next"]);
  assert.strictEqual(back.disabled, false);
  assert.strictEqual(forward.disabled, true, "nothing ahead of the last word");
  back.click();
  assert.deepStrictEqual(steps, [-1]);
  /* The row keeps only what is about the word itself. */
  assert.deepStrictEqual(iconsOf(sectionNamed(after, markedIn("Spanisch")).rows[0]), ["search"]);
});

test("stepped back to the first word, only forward is open", () => {
  const first = { text: "impugnó", meaning: "anfechten", note: "…", synonyms: ["recurrir"] };
  const second = { text: "recurrir", meaning: "zurückgreifen", note: "", synonyms: [], back: first };
  const [back, forward] = trailOf(draw(reading({
    selection: { panel: 0, start: 0, end: 7, term: "impugnó" },
    marked: first,
    markedTrail: [first, second],
    markedPlace: 0,
    markedStatus: "",
  })));
  assert.strictEqual(back.disabled, true);
  assert.strictEqual(forward.disabled, false);
});

test("a panel offers a copy, and an insert only inside the app", () => {
  const drawn = draw(reading());
  const buttons = (name) =>
    [...sectionNamed(drawn, name).node.querySelectorAll(".actions .icon")].map((b) => b.dataset.icon);
  assert.deepStrictEqual(buttons("Deutsch"), ["copy"]);
});

/* ---- the heading line above the sheet ---- */

test("the line above the sheet names the original and its language", () => {
  assert.strictEqual(draw(reading()).heading, `${de.original} · Spanisch`);
});

test("a language the app cannot name keeps the name the run found", () => {
  const state = reading({
    panels: [
      { code: "", name: "Niederländisch", status: "ready", text: "ialah gagasan" },
      { code: "de", name: "Deutsch", status: "ready", text: "eine Vorstellung" },
    ],
  });
  assert.strictEqual(draw(state).heading, `${de.original} · Niederländisch`);
});

test("while the original is being written in, no language is claimed for it", () => {
  const sheet = document.createElement("div");
  const heading = renderReading(sheet, reading(), {
    settings: SETTINGS,
    tools: TOOLS,
    edit: { editing: true, draft: "Ayer", onDraft() {}, onEdit() {}, onTranslate() {} },
    onPick() {},
    onLookUp() {},
    onBack() {},
  });
  assert.strictEqual(heading, de.original);
  assert.ok(sheet.querySelector("#draft"), "the field is the original box");
  assert.strictEqual(sheet.querySelector("#translate").dataset.icon, "translate");
  assert.strictEqual(sheet.querySelector("#translate").getAttribute("aria-label"), `${de.translate} (${de.enterKey})`);
  assert.strictEqual(sheet.querySelector("#translate .pill-key").textContent, de.enterKey, "the key in grey, not in brackets");
});

test("on a phone a new translation's field has the camera, the photo library, the Files app and the clipboard under it", () => {
  const draw = (tools, editing = true) => {
    const sheet = document.createElement("div");
    renderReading(sheet, editing ? null : reading(), {
      settings: SETTINGS,
      tools,
      edit: { editing, draft: "", onDraft() {}, onEdit() {}, onTranslate() {} },
      onPick() {},
      onLookUp() {},
      onBack() {},
    });
    return sheet;
  };
  const asked = [];
  const phone = { ...TOOLS, picture: (source) => asked.push(source), paste: () => asked.push("paste"), copied: () => true };
  const sheet = draw(phone);
  const sources = [...sheet.querySelectorAll(".text-sources button")];
  assert.deepStrictEqual(sources.map((node) => node.textContent), [de.clipboard, de.pictureCamera, de.pictureLibrary, de.pictureFiles]);
  /* Under a heading of their own, in the learning page's look. */
  const title = sheet.querySelector(".text-sources").previousElementSibling;
  assert.ok(title.matches("h2.learn-heading.text-sources-title"));
  assert.strictEqual(title.textContent, de.textSourcesTitle);
  assert.deepStrictEqual(sources.map((node) => node.querySelector("svg") && node.querySelector("svg").innerHTML.length > 0), [true, true, true, true],
    "each with its symbol");
  assert.ok(sheet.querySelector(".pane > .text-sources"), "under the field");
  sources.forEach((node) => node.click());
  assert.deepStrictEqual(asked, ["paste", "camera", "library", "files"]);
  /* Greyed while nothing was copied. */
  assert.strictEqual(draw({ ...phone, copied: () => false }).querySelector('[data-source="clipboard"]').disabled, true);
  assert.strictEqual(sources[0].disabled, false);
  /* A computer has no such buttons, and a reading none either. */
  assert.strictEqual(draw(TOOLS).querySelector(".text-sources"), null);
  assert.strictEqual(draw(phone, false).querySelector(".text-sources"), null);
  /* Nor a reading's own text being changed (author 2026-11-10). */
  const changing = document.createElement("div");
  renderReading(changing, reading(), {
    settings: SETTINGS,
    tools: phone,
    edit: { editing: true, draft: "Hola", onDraft() {}, onEdit() {}, onTranslate() {} },
    onPick() {},
    onLookUp() {},
    onBack() {},
  });
  assert.ok(changing.querySelector("#draft"), "the field is there");
  assert.strictEqual(changing.querySelector(".text-sources"), null);
});

test("a new translation's field on a computer says nothing about dropping a picture", () => {
  /* author 2026-11-05: the line under the empty field went. */
  const sheet = document.createElement("div");
  renderReading(sheet, null, {
    settings: SETTINGS,
    tools: TOOLS,
    edit: { editing: true, draft: "", onDraft() {}, onEdit() {}, onTranslate() {} },
    onPick() {},
    onLookUp() {},
    onBack() {},
  });
  assert.strictEqual(sheet.querySelector(".drop-hint"), null);
  assert.strictEqual(sheet.querySelector(".text-sources"), null);
});

test("⌘ or Ctrl with Enter in the field translates, Enter alone does not", () => {
  const sheet = document.createElement("div");
  let sent = 0;
  renderReading(sheet, reading(), {
    settings: SETTINGS,
    tools: TOOLS,
    edit: { editing: true, draft: "Ayer", onDraft() {}, onEdit() {}, onTranslate() { sent += 1; } },
    onPick() {},
    onLookUp() {},
    onBack() {},
  });
  const field = sheet.querySelector("#draft");
  const press = (options) => field.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", ...options }));
  press({});
  press({ metaKey: true });
  press({ ctrlKey: true });
  assert.strictEqual(sent, 2);
});

test("on a phone the keyboard's return key translates, and is labelled for it", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const sheet = document.createElement("div");
    let sent = 0;
    renderReading(sheet, reading(), {
      settings: SETTINGS,
      tools: TOOLS,
      edit: { editing: true, draft: "Ayer", onDraft() {}, onEdit() {}, onTranslate() { sent += 1; } },
      onPick() {},
      onLookUp() {},
      onBack() {},
    });
    const field = sheet.querySelector("#draft");
    assert.strictEqual(field.getAttribute("enterkeyhint"), "go");
    const press = (options) => field.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true, ...options }));
    press({ isComposing: true });
    assert.strictEqual(sent, 0, "not while a word is still being composed");
    assert.strictEqual(press({}), false, "no new line");
    assert.strictEqual(sent, 1);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("the field left by a click elsewhere hands its text on, not when the window loses focus", async () => {
  const sheet = document.createElement("div");
  document.body.append(sheet);
  const left = [];
  renderReading(sheet, reading(), {
    settings: SETTINGS,
    tools: TOOLS,
    edit: { editing: true, draft: "Ayer", onDraft() {}, onEdit() {}, onTranslate() {}, onLeave: (value) => left.push(value) },
    onPick() {},
    onLookUp() {},
    onBack() {},
  });
  const field = sheet.querySelector("#draft");
  const focused = document.hasFocus;
  try {
    document.hasFocus = () => false;
    field.focus();
    field.blur();
    await new Promise((done) => setTimeout(done, 5));
    assert.deepStrictEqual(left, [], "the window lost focus");
    document.hasFocus = () => true;
    field.focus();
    field.blur();
    await new Promise((done) => setTimeout(done, 5));
    assert.deepStrictEqual(left, ["Ayer"]);
  } finally {
    document.hasFocus = focused;
    sheet.remove();
  }
});

/* ---- the direction a panel is read in ---- */

test("an Arabic panel is right to left and the interface around it is not", () => {
  const state = reading({
    source: { code: "ar", name: "Arabisch" },
    panels: [
      { code: "ar", name: "Arabisch", status: "ready", text: "أعلنت الحكومة أمس" },
      { code: "de", name: "Deutsch", status: "ready", text: "Die Regierung kündigte gestern an" },
    ],
  });
  const drawn = draw(state);
  const boxes = [...drawn.sheet.querySelectorAll(".box")];
  assert.strictEqual(boxes[0].dir, "rtl");
  assert.strictEqual(boxes[1].dir, "ltr");
});

/* ---- the way from a row to a flashcard ---- */

/* Drawn on every row that has a word worth learning in it, and never mind
   whether anything is installed to receive one: what the button opens is a
   card to read and to copy out. */
test("every row with a foreign word offers a card", () => {
  const cards = [];
  const drawn = draw(reading({
    verbs: [{ form: "anduvo", infinitive: "andar", meaning: "gehen" }],
    words: [{ text: "fianza", meaning: "Kaution" }],
    status: { words: "", verbs: "", panels: "" },
  }), SETTINGS, { tools: { ...TOOLS, card: (card) => cards.push(card), cardFor: () => true } });

  const buttons = [...drawn.sheet.querySelectorAll("button[data-icon='card']")];
  assert.strictEqual(buttons.length, 2, "one on the term, one on the verb");
  buttons[1].dispatchEvent(new window.MouseEvent("click"));
  assert.strictEqual(cards.length, 1, "it opens a card rather than filing one");
  assert.strictEqual(cards[0].term, "andar", "the base form, not the one in the text");
  assert.strictEqual(cards[0].termLanguage, "es");
  assert.strictEqual(cards[0].meaningLanguage, "de");
});

test("a row in the reader's own language offers none", () => {
  /* Nobody learns vocabulary they are reading the explanation in. */
  const state = reading({
    verbs: [{ form: "ging", infinitive: "gehen", meaning: "gehen" }],
    status: { words: "", verbs: "", panels: "" },
  });
  state.panels[0].code = "de";
  const drawn = draw(state, { ...SETTINGS, show: { verbs: "foreign", terms: "foreign" } },
    { tools: { ...TOOLS, card: () => {}, cardFor: (code) => code !== "de" } });
  assert.strictEqual(drawn.sheet.querySelectorAll("button[data-icon='card']").length, 0);
});

test("switched off, no row offers one", () => {
  const drawn = draw(reading({
    verbs: [{ form: "anduvo", infinitive: "andar", meaning: "gehen" }],
    status: { words: "", verbs: "", panels: "" },
  }), SETTINGS, { tools: { ...TOOLS, card: null } });
  assert.strictEqual(drawn.sheet.querySelectorAll("button[data-icon='card']").length, 0);
});

test("in short mode the reading itself carries the card", () => {
  const cards = [];
  const short = reading({
    short: true,
    text: "aparcar",
    panels: [
      { code: "es", name: "Spanisch", status: "ready", text: "aparcar" },
      { code: "de", name: "Deutsch", status: "alternatives",
        alternatives: [{ text: "parken" }, { text: "abstellen", note: "eher schriftlich" }] },
    ],
    verbs: null,
    words: null,
  });
  const drawn = draw(short, SETTINGS, { tools: { ...TOOLS, card: (card) => cards.push(card), cardFor: () => true } });

  /* Up to three words in a language being learned is a vocabulary item, and
     the original field is where it stands. */
  const onOriginal = drawn.sheet.querySelector(".pane:first-child .actions button[data-icon='card']");
  assert.ok(onOriginal, "the original field offers one");
  onOriginal.dispatchEvent(new window.MouseEvent("click"));
  assert.strictEqual(cards[0].term, "aparcar");
  assert.strictEqual(meaningsText(cards[0].meanings), "parken;\nabstellen (eher schriftlich)");
});

test("in short mode the card button above finds the word in the vocabulary by its base form", () => {
  const asked = [];
  const short = reading({
    short: true,
    text: "los osos",
    lookupBase: "oso",
    panels: [
      { code: "es", name: "Spanisch", status: "ready", text: "los osos" },
      { code: "de", name: "Deutsch", status: "alternatives", alternatives: [{ text: "die Bären" }] },
    ],
    verbs: null,
    words: null,
  });
  const tools = { ...TOOLS, card: () => {}, cardFor: () => true, words: {
    hidden: () => false, hide: () => {},
    carded: (language, words) => { asked.push(words); return words.includes("oso"); },
  } };
  const drawn = draw(short, SETTINGS, { tools });
  const button = drawn.sheet.querySelector(".pane:first-child .actions button[data-icon='vocabulary']");
  assert.ok(button, "kept as *el oso*, the looked-up plural says so");
  assert.deepStrictEqual(asked[0], ["los osos", "oso"]);
});

test("in short mode a panel Apple translated plainly is a line of the entry: a card and a voice", () => {
  /* author 2026-11-05: what Apple wrote is worth a card too. */
  const cards = [];
  const short = reading({
    short: true,
    text: "Besserwisser",
    panels: [
      { code: "de", name: "Deutsch", status: "ready", text: "Besserwisser" },
      { code: "en", name: "Englisch", status: "ready", text: "know-it-all", engine: "device" },
      { code: "es", name: "Spanisch", status: "ready", text: "sabelotodo", engine: "device" },
    ],
    verbs: null,
    words: null,
  });
  const tools = { ...TOOLS, card: (card) => cards.push(card), cardFor: (code) => code !== "de",
                  speak() {}, canSpeak: () => true };
  const drawn = draw(short, SETTINGS, { tools });
  const english = sectionNamed(drawn, "Englisch").node;
  assert.ok(english.querySelector(".actions button[data-icon='speak']"), "said aloud");
  english.querySelector(".actions button[data-icon='card']").dispatchEvent(new window.MouseEvent("click"));
  assert.deepStrictEqual([cards[0].term, cards[0].termLanguage, meaningsText(cards[0].meanings)], ["know-it-all", "en", "Besserwisser"]);

  /* A foreign word: its card on the original takes Apple's German as the
     meaning, and the other panel's card too. */
  const foreign = reading({
    short: true,
    text: "smart aleck",
    panels: [
      { code: "en", name: "Englisch", status: "ready", text: "smart aleck" },
      { code: "de", name: "Deutsch", status: "ready", text: "Besserwisser", engine: "device" },
      { code: "es", name: "Spanisch", status: "ready", text: "sabelotodo", engine: "device" },
    ],
    verbs: null,
    words: null,
  });
  const again = draw(foreign, SETTINGS, { tools });
  again.sheet.querySelector(".pane:first-child .actions button[data-icon='card']").dispatchEvent(new window.MouseEvent("click"));
  assert.deepStrictEqual([cards[1].term, meaningsText(cards[1].meanings)], ["smart aleck", "Besserwisser"]);
  sectionNamed(again, "Spanisch").node.querySelector(".actions button[data-icon='card']").dispatchEvent(new window.MouseEvent("click"));
  assert.deepStrictEqual([cards[2].term, meaningsText(cards[2].meanings)], ["sabelotodo", "Besserwisser"]);
  assert.ok(!sectionNamed(again, "Deutsch").node.querySelector(".actions button[data-icon='card']"), "none in the reader's own");

  /* A paragraph's panels stay a translation's: copy and insert. */
  const long = draw(reading({ verbs: null, words: null }), SETTINGS, { tools });
  assert.ok(!sectionNamed(long, "Englisch").node.querySelector(".actions button[data-icon='card']"));
});

test("a paragraph does not, because it is no vocabulary item", () => {
  const drawn = draw(reading({ verbs: null, words: null }), SETTINGS,
    { tools: { ...TOOLS, card: () => {}, cardFor: (code) => code !== "de" } });
  assert.ok(!drawn.sheet.querySelector(".pane:first-child .actions button[data-icon='card']"));
});

test("a reading in the reader's own language offers none there either", () => {
  const short = reading({ short: true, text: "parken" });
  short.panels = [
    { code: "de", name: "Deutsch", status: "ready", text: "parken" },
    { code: "es", name: "Spanisch", status: "alternatives", alternatives: [{ text: "aparcar" }] },
  ];
  short.verbs = null;
  short.words = null;
  const drawn = draw(short, SETTINGS,
    { tools: { ...TOOLS, card: () => {}, cardFor: (code) => code !== "de" } });
  assert.ok(!drawn.sheet.querySelector(".pane:first-child .actions button[data-icon='card']"));
});

/* ---- which engine translated a panel ---- */

/* Who translated a panel stands at the far end of its heading: always where
   it was not the reader's choice, otherwise only for a pointer resting on
   the name. One place for both. */
const statusOf = (drawn, title) => sectionNamed(drawn, title).node.querySelector(".label .status");

test("a panel says who translated it outright only where that was not the reader's choice", () => {
  const state = reading();
  state.panels[1] = { ...state.panels[1], engine: "device", fallback: true };
  state.panels[2] = { ...state.panels[2], engine: "model", model: "gemma-4-e4b-it", fallback: false };
  const drawn = draw(state);
  assert.strictEqual(statusOf(drawn, "Deutsch").textContent, "übersetzt von Apple (auf diesem Gerät)");
  assert.ok(!statusOf(drawn, "Deutsch").classList.contains("on-hover"), "said outright");
  assert.strictEqual(statusOf(drawn, "Englisch").textContent, "", "the reader's choice: behind the question mark");
  assert.deepStrictEqual(whoDid(state, { text: de, settings: SETTINGS }).filter(([label]) => label.startsWith("Übersetzung")),
    [["Übersetzung (Deutsch)", "Apple (auf diesem Gerät)"], ["Übersetzung (Englisch)", "gemma-4-e4b-it"]]);
  /* The same one made both: one line. */
  const alike = { ...state, panels: [state.panels[0], state.panels[1], { ...state.panels[2], engine: "device" }] };
  assert.deepStrictEqual(whoDid(alike, { text: de, settings: SETTINGS }).filter(([label]) => label.startsWith("Übersetzung")),
    [["Übersetzung", "Apple (auf diesem Gerät)"]], "all by the same one: no languages named");
  /* The name itself stays the name. */
  assert.deepStrictEqual(titles(drawn).slice(0, 2), ["Deutsch", "Englisch"]);
  assert.strictEqual(creditLine(labels("en"), [["translated", [{ kind: "model", name: "" }]]]), "translated by the AI model");
  /* A model by the name a person would use, without its provider. */
  state.panels[2].model = "deepseek/deepseek-v4.1-flash";
  assert.ok(whoDid(state, { text: de, settings: SETTINGS }).some(([, who]) => who === "deepseek-v4.1-flash"));
});

test("the window's question mark says who explained the sections, not who placed their rows; no section says it", () => {
  const state = reading({
    words: [{ text: "impugnó", spot: "impugnó", meaning: "anfechten", note: "Rechtlich angreifen." }],
    verbs: [{ form: "impugnó", infinitive: "impugnar", meaning: "anfechten" }],
  });
  state.model = "deepseek/deepseek-v4.1-flash";
  const lines = (change) => Object.fromEntries(whoDid({ ...state, ...change }, { text: de, settings: SETTINGS }));
  const placed = (by) => ({ a: [], b: [], by });
  assert.strictEqual(lines({ wordAlign: placed("aligner") })["Erklärt (Begriffe, Verbformen)"], "deepseek-v4.1-flash");
  assert.strictEqual(lines({ wordAlign: placed("aligner") })["Wörter zugeordnet"], undefined, "always Triglosa, so never said");
  assert.strictEqual(statusOf(draw({ ...state, wordAlign: placed("aligner") }), "Begriffe").textContent, "");
  /* While the marks are being looked for the heading says that instead. */
  const busy = statusOf(draw({ ...state, status: { ...state.status, words: "linking" } }), "Begriffe");
  assert.strictEqual(busy.textContent, de.linking);
});

test("the reading's help says what a word left out is, and how to answer it, only while the reading has one", () => {
  const text = (parts) => parts.map((part) => part.textContent);
  const known = { source: { code: "es", by: "text" } };
  const gap = { panel: 1, at: { start: 0, end: 7 }, word: "el acuerdo", language: "es", way: "recognize" };
  const on = { ...SETTINGS, learn: { gaps: true } };
  const shown = text(readingHelp(reading({ ...known, gap }), { text: de, settings: on }));
  assert.ok(shown.at(-1).startsWith(de.readingHelp.gapTitle) && shown.at(-1).includes("„Mit Mühe gewusst“"));
  assert.strictEqual(text(readingHelp(reading(known), { text: de, settings: on })).length, 1, "none without one");
  assert.strictEqual(text(readingHelp(reading({ ...known, gap }), { text: de, settings: SETTINGS })).length, 1, "none switched off");
});

test("the sources name the hidden words the text holds at a computer; how it is used only on a phone, even without a reading", () => {
  const text = (parts) => parts.map((part) => part.textContent);
  const known = { source: { code: "es", by: "text" } };
  const state = reading({ ...known, hiddenWords: ["acuerdo", "gobierno"] });
  const shown = text(readingHelp(state, { text: de, settings: SETTINGS }));
  assert.strictEqual(shown.length, 2, "the sources and the hidden words; at a computer nothing on how it is used");
  assert.ok(shown[1].startsWith(de.readingHelp.hiddenTitle) && shown[1].endsWith("acuerdo, gobierno"));
  /* None hidden: no such part. Nothing read: nothing at all. */
  assert.strictEqual(text(readingHelp(reading(known), { text: de, settings: SETTINGS })).length, 1);
  assert.strictEqual(readingHelp(null, { text: de, settings: SETTINGS, reading: false }).length, 0);
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const phoneText = labels("de", "ios");
    const onPhoneShown = text(readingHelp(state, { text: phoneText, settings: SETTINGS }));
    assert.ok(!onPhoneShown.some((part) => part.startsWith(phoneText.readingHelp.hiddenTitle)), "no hidden words on a phone: the card was taller than the screen");
    const empty = text(readingHelp(null, { text: phoneText, settings: SETTINGS, reading: false }));
    const words = (line) => line((word) => word, "").join("");
    assert.ok(empty[0].startsWith(phoneText.readingHelpUse + phoneText.readingHelpHold("").join("")), "how a translation begins first (author 2026-12-13)");
    assert.ok(empty[0].includes(words(phoneText.readingHelpLanguages)) && empty[0].includes(phoneText.readingHelpPick(phoneText.lookUpMarked).join("")));
    const use = readingHelp(null, { text: phoneText, settings: SETTINGS, reading: false })[0];
    assert.ok(use.querySelector(".inline-icon.in-bar"), "the bar's plus in the colour it has there");
    assert.strictEqual(use.querySelector(".text-link").textContent, phoneText.settings, "the settings named are a link to them");
    assert.strictEqual(use.querySelector(".inline-pill").textContent, phoneText.lookUpMarked, "Select as the pill at the foot");
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("on a phone the question mark names a word's card and its way to the vocabulary, after the tap on a word", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const phoneText = labels("de", "ios");
    const parts = readingHelp(reading(), { text: phoneText, settings: SETTINGS });
    const lines = [...parts.at(-1).querySelectorAll("li")];
    const keep = lines.findIndex((line) => line.querySelector(".inline-icon [data-icon], .inline-icon svg") && line.textContent.startsWith(phoneText.readingHelpKeep("", "")[0]));
    assert.ok(keep > 0 && lines[keep - 1].textContent.startsWith(phoneText.readingHelpPick("")[0]), "right under the tap on a word");
    assert.strictEqual(lines[keep].querySelectorAll(".inline-icon").length, 2, "the card's and the vocabulary's symbols");
    assert.ok(!parts.some((part) => part.textContent.includes(phoneText.search)), "the other buttons are named in their menu");
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("who did what is said together where it was the same one, in every language", () => {
  const model = { kind: "model", name: "gemma" };
  const line = (code, parts) => creditLine(labels(code, "mac"), parts);
  assert.strictEqual(line("en", [["explained", [model]], ["assigned", [model]]]), "explained and matched by gemma");
  assert.strictEqual(line("pt", [["explained", [model]], ["assigned", [{ kind: "triglosa" }, model]]]),
    "explicado por gemma · associado pelo Triglosa e por gemma");
  assert.strictEqual(line("it", [["translated", [{ kind: "model", name: "" }]]]), "tradotto dal modello di IA");
  assert.strictEqual(line("ru", [["detected", [{ kind: "triglosa" }]], ["words", [{ kind: "triglosa" }]]]),
    "язык определён и слова сопоставлены: Triglosa");
  /* A part nobody did is left out. */
  assert.strictEqual(line("fr", [["explained", [model]], ["assigned", []]]), "expliqué par gemma");
  for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
    assert.ok(line(code, [["detected", [{ kind: "device" }]], ["words", [{ kind: "triglosa" }]]]).includes(" · "), code);
  }
});

test("a panel still waiting says nothing about an engine", () => {
  const state = reading({ busy: true });
  state.panels[1] = { ...state.panels[1], status: "waiting", text: "", engine: undefined, fallback: undefined };
  assert.strictEqual(sectionNamed(draw(state), "Deutsch").status, "");
});

test("the question mark names who found the language, not who matched the words; the heading says neither", () => {
  const lines = (source, glance = null, recognizedBy = null, text = de) =>
    whoDid({ ...reading(), source, glance, model: "deepseek/deepseek-v4.1-flash" }, { text, settings: SETTINGS, recognizedBy })
      .filter(([label]) => !label.startsWith(text.readingHelp.translated("")))
      .map((line) => line.join(": "));
  assert.deepStrictEqual(lines({ code: "es", by: "text" }), ["Sprache erkannt: Triglosa"]);
  assert.deepStrictEqual(lines({ code: "es", by: "device" }), ["Sprache erkannt: Apple (auf diesem Gerät)"]);
  assert.deepStrictEqual(lines({ code: "es", by: "model", model: "google/gemma-4-e4b-it" }), ["Sprache erkannt: gemma-4-e4b-it"]);
  assert.deepStrictEqual(lines({ code: "es", by: "reader" }), ["Sprache erkannt: von dir gewählt"]);
  assert.deepStrictEqual(lines({ code: "es", by: "text" }, { sentences: [], by: "aligner" }), ["Sprache erkannt: Triglosa"]);
  assert.deepStrictEqual(lines({ code: "es", by: "text" }, { sentences: [], by: "model" }), ["Sprache erkannt: Triglosa"]);
  assert.deepStrictEqual(lines({ code: "es", by: "text" }, { pending: true }), ["Sprache erkannt: Triglosa"]);
  assert.deepStrictEqual(lines({ code: "es" }), [], "nobody named, nobody said");
  /* Text read off the screen: who recognised it, first. */
  assert.deepStrictEqual(lines({ code: "es", by: "text" }, null, "triglosa"), ["Text erkannt: Triglosa (auf diesem Gerät)", "Sprache erkannt: Triglosa"]);
  assert.deepStrictEqual(lines({ code: "es", by: "text" }, null, "device", labels("en", "mac")),
    ["Text recognized: Apple (on this device)", "Language detected: Triglosa"]);
  const node = document.createElement("div");
  renderHeading(node, { ...reading(), source: { code: "es", by: "text" } }, { text: de, settings: SETTINGS, editing: false, onLanguage: () => {} });
  assert.strictEqual(node.querySelector(".heading-note"), null);
});

/* ---- folding a translation away ---- */

/* What the window does on a fold: the reading keeps it, the sheet is drawn
   again. */
function foldingDraw(state, settings = SETTINGS) {
  const box = { drawn: null };
  const onFold = (key) => {
    const folded = (state.folded ||= new Set());
    if (folded.has(key)) folded.delete(key);
    else folded.add(key);
    box.drawn = draw(state, settings, { onFold });
  };
  box.drawn = draw(state, settings, { onFold });
  return box;
}

const MARKED_READING = () => reading({
  verbs: [{ form: "impugnó", infinitive: "impugnar", meaning: "anfechten", person: "3. Sg.", tense: "Indefinido" }],
  words: [{ text: "acuerdo", meaning: "Abkommen", note: "Vertrag." }],
});

test("a translation folds away and stays folded when the sheet is drawn again", () => {
  const view = foldingDraw(reading());
  assert.ok(!sectionNamed(view.drawn, "Original · Spanisch"), "the original has no fold of its own");
  sectionNamed(view.drawn, "Englisch").node.querySelector(".label .fold").click();
  const english = sectionNamed(view.drawn, "Englisch").node;
  assert.ok(english.classList.contains("folded"));
  assert.strictEqual(english.querySelector(".label .fold").getAttribute("aria-label"), de.unfoldPanel);
  assert.ok(!sectionNamed(view.drawn, "Deutsch").node.classList.contains("folded"));
  english.querySelector(".label .fold").click();
  assert.ok(!sectionNamed(view.drawn, "Englisch").node.classList.contains("folded"));
});

test("a new reading starts with everything unfolded", () => {
  const view = foldingDraw(MARKED_READING());
  sectionNamed(view.drawn, de.verbs).node.querySelector(".label .fold").click();
  assert.ok(sectionNamed(view.drawn, de.verbs).node.classList.contains("folded"));
  const next = draw(MARKED_READING(), SETTINGS, { onFold() {} });
  assert.ok(!next.sheet.querySelector(".pane.folded"));
});

test("a section held back while folded keeps its heading and fold, and says it is coming once opened", () => {
  const state = reading({ verbs: null, status: { words: "", verbs: "later", panels: "" }, folded: new Set(["verbs"]) });
  const folded = sectionNamed(draw(state, SETTINGS, { onFold() {} }), de.verbs);
  assert.ok(folded.node.classList.contains("folded"));
  assert.ok(folded.node.querySelector(".label .fold"), "there to be opened");
  const open = sectionNamed(draw({ ...state, folded: new Set() }, SETTINGS, { onFold() {} }), de.verbs);
  assert.ok(open.node.textContent.includes(de.searching));
});

test("folding the verbs away takes their markings out of the panels", () => {
  const view = foldingDraw(MARKED_READING());
  const original = () => view.drawn.sheet.querySelector(".pane .box");
  assert.ok(original().querySelector(".vmark0"), "marked while open");
  assert.ok(original().querySelector(".wmark0"));
  sectionNamed(view.drawn, de.verbs).node.querySelector(".label .fold").click();
  assert.ok(!original().querySelector(".vmark0"), "gone once folded");
  assert.ok(original().querySelector(".wmark0"), "the terms keep theirs");
  sectionNamed(view.drawn, de.terms).node.querySelector(".label .fold").click();
  assert.ok(!original().querySelector(".wmark0"));
});

test("the picked word folds away and takes its frame and its spots with it", () => {
  const state = MARKED_READING();
  state.selection = { panel: 0, start: 28, end: 35, term: "acuerdo" };
  state.marked = { text: "acuerdo", meaning: "Abkommen", note: "Vertrag.", synonyms: [], ranges: { 1: [{ start: 32, end: 40 }], 2: null } };
  state.markedStatus = "";
  const view = foldingDraw(state);
  const framed = () => [...view.drawn.sheet.querySelectorAll(".pane .box")].slice(0, 3)
    .map((box) => !!box.querySelector(".sel"));
  assert.deepStrictEqual(framed(), [true, true, false], "the pick and its equivalent");
  sectionNamed(view.drawn, markedIn("Spanisch")).node.querySelector(".label .fold").click();
  assert.ok(sectionNamed(view.drawn, markedIn("Spanisch")).node.classList.contains("folded"));
  assert.deepStrictEqual(framed(), [false, false, false], "the frame where it was picked goes too");
});

test("underlines switched off keep the marked spans and lose only the line", () => {
  const drawn = draw(MARKED_READING(), { ...SETTINGS, underline: false });
  const original = drawn.sheet.querySelector(".pane .box");
  assert.ok(original.classList.contains("unlined"));
  assert.ok(original.querySelector(".vmark0"), "still there for the hover");
  assert.ok(!draw(MARKED_READING()).sheet.querySelector(".unlined"));
});

test("the picked word stands above the terms, and the terms above the verbs", () => {
  const state = MARKED_READING();
  state.selection = { panel: 0, start: 17, end: 24, term: "impugnó" };
  state.marked = { text: "impugnó", meaning: "anfechten", note: "Rechtssprache.", synonyms: [] };
  state.markedStatus = "";
  assert.deepStrictEqual(titles(draw(state)), ["Deutsch", "Englisch", markedIn("Spanisch"), de.terms, de.verbs]);
});

test("the picked word, a verb and a term offer a longer explanation and show it once it came", () => {
  const state = MARKED_READING();
  state.selection = { panel: 0, start: 17, end: 24, term: "impugnó" };
  state.marked = { text: "impugnó", meaning: "anfechten", note: "Rechtssprache.", synonyms: [] };
  state.markedStatus = "";
  const asked = [];
  const onMore = (target) => asked.push(target);
  const drawn = draw(state, SETTINGS, { onMore });
  for (const title of [markedIn("Spanisch"), de.verbs, de.terms]) {
    const row = sectionNamed(drawn, title).rows[0];
    assert.strictEqual(iconsOf(row)[0], "more", title);
    row.querySelector("[data-icon='more']").click();
  }
  assert.deepStrictEqual(asked.map((target) => target.kind), ["marked", "verbs", "words"]);
  assert.strictEqual(asked[0].item, state.marked);
  assert.strictEqual(asked[2].index, 0);

  state.marked.moreStatus = "working";
  state.more = { "verbs:0": { more: "Ein längerer Absatz." } };
  const later = draw(state, SETTINGS, { onMore });
  const marked = sectionNamed(later, markedIn("Spanisch")).rows[0];
  assert.strictEqual(marked.querySelector(".explanation.more").textContent, de.moreWorking);
  assert.ok(!marked.querySelector("[data-icon='more']"), "no second question while one is out");
  const verb = sectionNamed(later, de.verbs).rows[0];
  assert.strictEqual(verb.querySelector(".explanation.more").textContent, "Ein längerer Absatz.");
  assert.ok(!verb.querySelector("[data-icon='more']"));
  assert.ok(sectionNamed(later, de.terms).rows[0].querySelector("[data-icon='more']"));
});


test("a longer explanation written without thinking after all says so under it", () => {
  const state = MARKED_READING();
  state.more = { "verbs:0": { more: "Ein längerer Absatz.", morePlain: { kind: "time" } } };
  const verb = sectionNamed(draw(state, SETTINGS, {}), de.verbs).rows[0];
  assert.strictEqual(verb.querySelector(".more-plain").textContent, de.morePlain(de.practicePlainWhy.time));
  state.more["verbs:0"].morePlain = null;
  assert.ok(!sectionNamed(draw(state, SETTINGS, {}), de.verbs).rows[0].querySelector(".more-plain"));
});

test("the examples stand one to a line, each with its translation", () => {
  const state = MARKED_READING();
  state.more = { "verbs:0": { more: "Ein längerer Absatz.", examples: [
    { sentence: "Impugnó la sentencia.", translation: "Er focht das Urteil an." },
    { sentence: "Voy a impugnar.", translation: "Ich lege Einspruch ein." },
  ] } };
  const verb = sectionNamed(draw(state), de.verbs).rows[0];
  const lines = [...verb.querySelectorAll(".examples .example")];
  assert.strictEqual(lines.length, 2);
  assert.strictEqual(lines[0].querySelector(".sentence").textContent, "Impugnó la sentencia.");
  assert.strictEqual(lines[0].querySelector(".rendering").textContent, "Er focht das Urteil an.");
  assert.ok(!verb.querySelector(".examples .kind"), "no kind of use drawn");
});

test("one more example is offered on every row, and not past four", () => {
  const state = MARKED_READING();
  const asked = [];
  const onExample = (target) => asked.push(target);
  /* Offered with nothing above it: a sentence with the word in it is worth
     having without a paragraph first. */
  const bare = sectionNamed(draw(state, SETTINGS, { onExample }), de.verbs).rows[0];
  assert.ok(bare.querySelector("[data-icon='example']"));

  const example = (n) => ({ kind: "", sentence: `Satz ${n}.`, translation: "" });
  state.more = { "verbs:0": { more: "Ein längerer Absatz.", examples: [example(1)] } };
  const row = sectionNamed(draw(state, SETTINGS, { onExample }), de.verbs).rows[0];
  row.querySelector("[data-icon='example']").click();
  assert.deepStrictEqual(asked.map((target) => target.kind), ["verbs"]);

  state.more["verbs:0"].exampleStatus = "working";
  const working = sectionNamed(draw(state, SETTINGS, { onExample }), de.verbs).rows[0];
  assert.strictEqual(working.querySelector(".example.muted").textContent, de.exampleWorking);
  const waiting = working.querySelector("[data-icon='example']");
  assert.ok(waiting, "the button stays while one is out");
  waiting.click();
  assert.strictEqual(asked.length, 1, "and asks no second question");

  state.more["verbs:0"] = { more: "Ein längerer Absatz.", examples: [1, 2, 3, 4].map(example) };
  const full = sectionNamed(draw(state, SETTINGS, { onExample }), de.verbs).rows[0];
  assert.strictEqual(full.querySelectorAll(".examples .example").length, 4);
  assert.ok(!full.querySelector("[data-icon='example']"), "three is the ceiling");
});

test("a marked passage shows itself and its translation, and only the buttons that make sense for it", () => {
  const drawn = draw(reading({
    selection: { panel: 0, start: 0, end: 35, term: "Ayer el gobierno impugnó el acuerdo" },
    marked: { text: "Ayer el gobierno impugnó el acuerdo", passage: true,
              meaning: "Gestern focht die Regierung das Abkommen an", note: "", synonyms: [],
              ranges: { 1: [{ start: 0, end: 43 }], 2: null } },
    markedStatus: "",
  }), SETTINGS, { onMore: () => {}, onExample: () => {} });
  const row = sectionNamed(drawn, markedIn("Spanisch")).rows[0];
  assert.deepStrictEqual(
    [...row.querySelectorAll(".row-head > span")].map((s) => [s.className, s.textContent]),
    [["term", "Ayer el gobierno impugnó el acuerdo"], ["equivalent", "Gestern focht die Regierung das Abkommen an"]],
    "drawn the way every row's first line is",
  );
  assert.deepStrictEqual(iconsOf(row), ["search"], "no longer explanation, no examples, no conjugation");
  assert.strictEqual(row.querySelectorAll(".explanation, .synonyms").length, 0);
  const panels = [...drawn.sheet.querySelectorAll(".box.words")];
  assert.strictEqual(panels[1].querySelector(".sel")?.textContent, "Gestern focht die Regierung das Abkommen an", "found whole in the translation");
});

/* ---- a translation that is the word over again ---- */

test("an equivalent that repeats the term is not drawn beside it", () => {
  /* A name, a product, a number are their own translation, and the model
     answers with the term: "Terminal-Bench v2 — Terminal-Bench v2", the second
     one in italics as though it were a different word. */
  const drawn = draw(reading({
    words: [{ text: "Terminal-Bench v2", meaning: "Terminal-Bench v2", note: "Testverfahren für KI-Agenten." }],
    verbs: [{ form: "impugnó", infinitive: "impugnar", meaning: "anfechten", person: "él/ella/usted", tense: "pretérito indefinido" }],
  }), { ...SETTINGS, show: { verbs: "foreign", terms: "foreign" } });

  const term = sectionNamed(drawn, de.terms).rows[0];
  assert.strictEqual(term.querySelector(".equivalent"), null);
  assert.ok(term.textContent.includes("Testverfahren"), "the note still stands");

  const verb = sectionNamed(drawn, de.verbs).rows[0];
  assert.strictEqual(verb.querySelector(".equivalent")?.textContent, "anfechten");
});

test("a picked word and a term that are not verbs say what kind of word they are", () => {
  const kind = { kind: "noun", number: "singular", gender: "masculine" };
  const drawn = draw(reading({
    words: [{ text: "gobierno", meaning: "Regierung", note: "Politik.", spot: "gobierno", wordClass: kind }],
    selection: { panel: 0, start: 28, end: 35, term: "acuerdo" },
    marked: { text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", synonyms: [], wordClass: kind },
    markedStatus: "",
  }));
  const grammarOf = (row) => row.querySelector(".grammar")?.textContent;
  assert.strictEqual(grammarOf(sectionNamed(drawn, markedIn("Spanisch")).rows[0]), "Substantiv · Singular · Maskulinum");
  assert.strictEqual(grammarOf(sectionNamed(drawn, de.terms).rows[0]), "Substantiv · Singular · Maskulinum");
});

test("a word without a class says nothing about one", () => {
  const drawn = draw(reading({
    words: [{ text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", spot: "acuerdo" }],
  }));
  assert.strictEqual(sectionNamed(drawn, de.terms).rows[0].querySelector(".grammar"), null);
});


/* ---- the language in the heading, and choosing another ---- */

function heading(state, { editing = false, onLanguage = () => {}, settings = SETTINGS } = {}) {
  const node = document.createElement("div");
  renderHeading(node, state, { text: de, settings, editing, onLanguage });
  return node;
}

const optionsOf = (node) => [...node.querySelector("select").children]
  .map((child) => (child.tagName === "HR" ? "—" : child.disabled ? child.textContent : child.value));

test("the heading's language is a list: the recognizer's guesses, the reader's languages, the rest, the ones not optimised", () => {
  const state = reading({ source: { code: "es", name: "Spanisch", guesses: ["pt", "es", "ca"] } });
  const node = heading(state);
  assert.strictEqual(node.querySelector(".language-name").textContent, "Spanisch");
  assert.strictEqual(node.querySelector("select").getAttribute("aria-label"), de.sourceLanguage);
  assert.strictEqual(node.querySelector("select").value, "es");
  assert.deepStrictEqual(optionsOf(node).slice(0, 13),
    ["pt", "es", "ca", "—", "de", "en", "—", "ar", "fr", "it", "ru", "—", de.languagesOther]);
  const others = optionsOf(node).slice(13);
  assert.deepStrictEqual(others.slice().sort(), WITHOUT_PACK.filter((code) => code !== "ca").sort(), "every one the settings offer, once");
  assert.ok(!node.querySelector("optgroup"), "not set in");
  assert.strictEqual(node.querySelector(`option[value="${others[0]}"]`).textContent, "Albanisch", "alphabetical by the names shown");
});

test("without guesses the reader's languages come first", () => {
  const node = heading(reading());
  assert.deepStrictEqual(optionsOf(node).slice(0, 4), ["de", "es", "en", "—"]);
});

test("picking a language hands its code on, and the one standing there is no pick", () => {
  const picked = [];
  const node = heading(reading(), { onLanguage: (code) => picked.push(code) });
  const list = node.querySelector("select");
  list.value = "es";
  list.dispatchEvent(new window.Event("change"));
  list.value = "pt";
  list.dispatchEvent(new window.Event("change"));
  assert.deepStrictEqual(picked, ["pt"]);
  assert.strictEqual(list.value, "es", "the list shows what stands until the reading changes");
});

test("no field to type a language in: the list is all there is", () => {
  const node = heading(reading());
  assert.ok(!node.querySelector("input, datalist"));
  assert.ok(!optionsOf(node).includes("other"));
});

test("a language the reader chose without a pack is named and chosen in the list", () => {
  const state = reading({
    panels: [
      { code: "", iso: "fa", name: "Persisch", status: "ready", text: "کتاب" },
      { code: "de", name: "Deutsch", status: "ready", text: "Buch" },
    ],
  });
  const node = heading(state);
  assert.strictEqual(node.querySelector(".language-name").textContent, "Persisch");
  assert.strictEqual(node.querySelector("select").value, "fa");
  assert.ok(optionsOf(node).indexOf("fa") > optionsOf(node).indexOf(de.languagesOther), "among the ones not optimised");
});

test("a language nobody could name is called unknown in the reader's words, and can be chosen", () => {
  const state = reading({
    panels: [
      { code: "", name: "", status: "ready", text: "ialah gagasan" },
      { code: "de", name: "Deutsch", status: "ready", text: "eine Vorstellung" },
    ],
  });
  const node = heading(state);
  assert.strictEqual(node.querySelector(".language-name").textContent, de.unknownLanguage);
  assert.strictEqual(node.querySelector("select").value, "");
});

test("drawn again with nothing changed, the heading keeps its nodes — an open list stays open", () => {
  const node = document.createElement("div");
  const state = reading();
  const options = { text: de, settings: SETTINGS, editing: false, onLanguage: () => {} };
  renderHeading(node, state, options);
  const before = node.querySelector("select");
  renderHeading(node, { ...state, busy: true }, options);
  assert.strictEqual(node.querySelector("select"), before);
});

test("while the original is being written in, the heading is the word Original alone", () => {
  const node = heading(reading(), { editing: true });
  assert.strictEqual(node.textContent, de.original);
  assert.ok(!node.querySelector("select"));
});

test("the language standing there goes in front where no group holds it", () => {
  assert.deepStrictEqual(languageGroups({ current: "gl", languages: ["de", "en"], reader: "de" }).flat().slice(0, 1), ["gl"]);
});

test("languages chosen by hand before stand at the top of the list", () => {
  const node = document.createElement("div");
  renderHeading(node, reading({ source: { code: "es", guesses: ["pt", "es"] } }), {
    text: de, settings: SETTINGS, editing: false, onLanguage: () => {}, recent: ["hu", "pt"],
  });
  assert.deepStrictEqual(optionsOf(node).slice(0, 6), ["hu", "pt", "—", "es", "—", "de"]);
});

test("a language without a pack found by name alone stands in the list once", () => {
  const node = document.createElement("div");
  const chinese = reading({ source: { code: "", name: "Chinesisch", tag: "zh", guesses: ["zh"] } });
  chinese.panels = [{ code: "", name: "Chinesisch", status: "ready", text: "确定选择" }, ...chinese.panels.slice(1)];
  renderHeading(node, chinese, { text: de, settings: SETTINGS, editing: false, onLanguage: () => {}, recent: ["zh"] });
  const names = [...node.querySelectorAll("option")].map((option) => option.textContent);
  assert.strictEqual(names.filter((label) => label === "Chinesisch").length, 1);
  assert.strictEqual(node.querySelector("select").value, "zh");
});

test("a list opened with the pointer shows no ground once its menu is closed; a key brings it back", () => {
  const node = heading(reading());
  const holder = node.querySelector(".language-choice");
  const list = node.querySelector("select");
  list.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true }));
  assert.ok(holder.classList.contains("by-pointer"));
  list.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  assert.ok(!holder.classList.contains("by-pointer"));
});

/* ---- another language for a translation, for one reading ---- */

const panelChoices = ({ sheet }, count = 3) => [...sheet.querySelectorAll(".pane")].slice(1, count)
  .map((pane) => !!pane.querySelector(".label .name select"));

test("a translation's language can be changed, the reader's own cannot", () => {
  const chosen = [];
  const drawn = draw(reading(), SETTINGS, { onTarget: (index, code) => chosen.push([index, code]) });
  assert.deepStrictEqual(panelChoices(drawn), [false, true], "the German stays, the English is a choice");
  const list = drawn.sheet.querySelectorAll(".pane")[2].querySelector("select");
  assert.strictEqual(list.value, "en");
  const offered = [...list.querySelectorAll("option")].map((option) => option.value);
  assert.ok(!offered.includes("es") && !offered.includes("de"), "not the languages already standing there");
  assert.ok(offered.includes("fr") && offered.includes("cy"), "the others, the ones not optimised among them");
  list.value = "fr";
  list.dispatchEvent(new window.Event("change"));
  assert.deepStrictEqual(chosen, [[2, "fr"]]);
  assert.ok(!drawn.sheet.querySelector(".add-language"), "nothing to add to three panels");
});

test("two panels have a symbol that adds a third, also for a text in the reader's own language", () => {
  const german = reading({ panels: [
    { code: "de", name: "Deutsch", status: "ready", text: "Gestern focht die Regierung das Abkommen an." },
    { code: "es", name: "Spanisch", status: "ready", text: "Ayer el gobierno impugnó el acuerdo." },
  ] });
  const drawn = draw(german, { ...SETTINGS, languages: ["de", "es"] }, { onTarget: () => {} });
  assert.deepStrictEqual(panelChoices(drawn, 2), [false], "the Spanish is not changed");
  assert.ok(drawn.sheet.querySelectorAll(".pane")[1].querySelector(".label .add-language"));
});

test("the symbol in the translation's heading adds a third panel, its word on hover", () => {
  const chosen = [];
  const two = reading({ panels: reading().panels.slice(0, 2) });
  const drawn = draw(two, { ...SETTINGS, languages: ["de", "es"] }, { onTarget: (index, code) => chosen.push([index, code]), onFold: () => {} });
  assert.deepStrictEqual(panelChoices(drawn, 2), [false]);
  const label = drawn.sheet.querySelectorAll(".pane")[1].querySelector(".label");
  const add = label.querySelector(".add-language");
  assert.ok(label.querySelector(".fold"));
  assert.strictEqual(add.nextElementSibling, label.querySelector(".fold"), "just before the fold");
  assert.strictEqual(add.querySelector(".pill-label").textContent, de.addLanguage);
  assert.ok(add.querySelector("svg"), "a symbol, no words standing");
  const list = add.querySelector("select");
  assert.strictEqual(list.getAttribute("aria-label"), de.addLanguage);
  assert.strictEqual(list.selectedIndex, -1, "nothing chosen");
  list.value = "fr";
  list.dispatchEvent(new window.Event("change"));
  assert.deepStrictEqual(chosen, [[2, "fr"]]);
});

test("a panel the reader added can be taken away, beside its fold", () => {
  let removed = 0;
  const drawn = draw(reading(), SETTINGS, { onTarget: () => {}, onRemoveTarget: () => removed++, onFold: () => {} });
  const panes = drawn.sheet.querySelectorAll(".pane");
  assert.ok(!panes[1].querySelector("[data-icon='close']"));
  const away = panes[2].querySelector(".label [data-icon='close']");
  assert.strictEqual(away.getAttribute("aria-label"), de.removeLanguage);
  assert.strictEqual(away.nextElementSibling, panes[2].querySelector(".label").lastElementChild, "just before the fold");
  assert.ok(away.nextElementSibling.matches("[data-icon='open']"));
  away.click();
  assert.strictEqual(removed, 1);
});

test("without a way to act on it, no translation is a choice", () => {
  assert.deepStrictEqual(panelChoices(draw(reading())), [false, false]);
});

/* ---- saying a word aloud ---- */

test("a verb, a term and a picked word can be said aloud, in their own language, as they stand", () => {
  const said = [];
  const tools = { ...TOOLS, speak: (word, code) => said.push([word, code]), canSpeak: () => true };
  const state = reading({
    verbs: [{ form: "anduvo", infinitive: "andar", meaning: "gehen" }],
    words: [{ text: "fianza", meaning: "Kaution" }],
    selection: { panel: 0, start: 16, end: 23, term: "impugnó" },
    marked: { text: "impugnó", infinitive: "impugnar", meaning: "anfechten", note: "", synonyms: [] },
    markedStatus: "",
    status: { words: "", verbs: "", panels: "" },
  });
  const drawn = draw(state, SETTINGS, { tools });
  const buttons = [...drawn.sheet.querySelectorAll("button[data-icon='speak']")];
  assert.strictEqual(buttons.length, 3, "the picked word, the verb and the term");
  for (const node of buttons) node.dispatchEvent(new window.MouseEvent("click"));
  assert.deepStrictEqual(said.map(([word]) => word).sort(), ["anduvo", "fianza", "impugnó"]);
  assert.ok(said.every(([, code]) => code === "es"));
  assert.strictEqual(buttons[0].getAttribute("aria-label"), de.speak);
});

test("no loudspeaker where the system has no voice for the language", () => {
  const tools = { ...TOOLS, speak: () => {}, canSpeak: (code) => code !== "es" };
  const drawn = draw(reading({
    verbs: [{ form: "anduvo", infinitive: "andar", meaning: "gehen" }],
    status: { words: "", verbs: "", panels: "" },
  }), SETTINGS, { tools });
  assert.strictEqual(drawn.sheet.querySelectorAll("button[data-icon='speak']").length, 0);
});

test("a marked passage can be said aloud whole", () => {
  const said = [];
  const tools = { ...TOOLS, speak: (word) => said.push(word), canSpeak: () => true };
  const drawn = draw(reading({
    selection: { panel: 0, start: 0, end: 35, term: "Ayer el gobierno impugnó el acuerdo" },
    marked: { text: "Ayer el gobierno impugnó el acuerdo", passage: true, meaning: "Gestern focht die Regierung die Vereinbarung an" },
    markedStatus: "",
  }), SETTINGS, { tools });
  drawn.sheet.querySelector("button[data-icon='speak']").dispatchEvent(new window.MouseEvent("click"));
  assert.deepStrictEqual(said, ["Ayer el gobierno impugnó el acuerdo"]);
});

test("no loudspeaker for a word in the reader's own language", () => {
  /* A word picked in the German panel, for a German reader: nobody needs
     their own language read out to them. */
  const tools = { ...TOOLS, speak: () => {}, canSpeak: () => true };
  const drawn = draw(reading({
    selection: { panel: 1, start: 0, end: 7, term: "Gestern" },
    marked: { text: "Gestern", meaning: "", note: "Am Tag vor heute.", synonyms: [] },
    markedStatus: "",
  }), SETTINGS, { tools });
  assert.strictEqual(drawn.sheet.querySelectorAll("button[data-icon='speak']").length, 0);
});

/* ---- stepping on through the text a sentence was read out of ---- */

test("the next sentence stands under the original, the one before over it only once there is one", () => {
  const stepped = [];
  const first = draw(reading(), SETTINGS, { sentences: { back: "", next: "El Congreso\n lo debatirá mañana." }, onSentence: (delta) => stepped.push(delta) });
  const lines = [...first.sheet.querySelectorAll(".neighbour")];
  assert.strictEqual(lines.length, 1, "at the start, only the way on");
  assert.strictEqual(lines[0].getAttribute("aria-label"), de.nextSentenceLine);
  assert.strictEqual(lines[0].children[1].textContent, "El Congreso lo debatirá mañana.", "one line, whatever the text's own breaks");
  assert.strictEqual(lines[0].querySelector(".pill-label").textContent, de.nextSentenceLine, "named under the pointer");
  const pane = first.sheet.querySelector(".pane");
  assert.strictEqual(pane.lastElementChild, lines[0], "after the field");
  assert.ok(!pane.querySelector(".frame").contains(lines[0]), "and outside it");
  lines[0].click();
  assert.deepStrictEqual(stepped, [1]);

  const later = draw(reading(), SETTINGS, { sentences: { back: "Ayer llovió.", next: "" }, onSentence: (delta) => stepped.push(delta) });
  const back = [...later.sheet.querySelectorAll(".neighbour")];
  assert.strictEqual(back.length, 1);
  assert.strictEqual(back[0].getAttribute("aria-label"), de.previousSentence);
  assert.strictEqual(later.sheet.querySelector(".pane").firstElementChild, back[0], "before the field");
  back[0].click();
  assert.deepStrictEqual(stepped, [1, -1]);
});

test("the sentences around the original stand while the reading stepped to is still being found", () => {
  const sheet = document.createElement("div");
  const stepped = [];
  renderReading(sheet, null, {
    settings: SETTINGS,
    tools: TOOLS,
    edit: { editing: false, draft: "El Congreso lo debatirá mañana.", onDraft() {}, onEdit() {}, onTranslate() {} },
    sentences: { back: "Ayer llovió.", next: "Nadie espera un acuerdo." },
    onSentence: (delta) => stepped.push(delta),
  });
  const lines = [...sheet.querySelectorAll(".neighbour")];
  assert.deepStrictEqual(lines.map((line) => line.getAttribute("aria-label")), [de.previousSentence, de.nextSentenceLine]);
  lines[1].click();
  assert.deepStrictEqual(stepped, [1]);
});

test("a reading with no text to step through has no such line", () => {
  assert.strictEqual(draw(reading()).sheet.querySelector(".neighbour"), null);
  assert.strictEqual(draw(reading(), SETTINGS, { sentences: null }).sheet.querySelector(".neighbour"), null);
});

/* ---- a phone whose reader did not let texts go to the model ---- */

test("on a phone with the model set up but not allowed, the line says to allow it", () => {
  /* Reported from an iPhone: a reader who had answered the question before
     the first text with no was told to connect an AI model — one was
     connected, and nothing pointed at the switch. */
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const phoneDe = labels("de");
    const declined = { ...SETTINGS, endpoint: "", modelDeclined: true };
    const device = reading();
    device.panels = device.panels.map((entry, index) => (index ? { ...entry, engine: "device" } : entry));
    const notes = draw(device, declined).sheet.querySelectorAll(".locked-note");
    assert.strictEqual(notes.length, 1);
    assert.strictEqual(notes[0].textContent, `${phoneDe.byApple} ${phoneDe.modelDeclined}`);
    assert.ok(!notes[0].textContent.includes(plain(phoneDe.lockedHow)));

    /* The panels keep what Apple lacks, and leave the switch to the line. */
    const panels = reading();
    panels.panels = panels.panels.map((entry, index) => (index === 1 ? { ...entry, status: "missing", text: "" }
      : index === 2 ? { ...entry, status: "unknown-source", text: "" } : entry));
    const drawn = draw(panels, declined).sheet;
    const boxes = [...drawn.querySelectorAll(".pane .box")].map((box) => box.textContent);
    assert.ok(boxes.some((text) => text.startsWith(phoneDe.packMissing(panels.panels[0].name, panels.panels[1].name))), boxes.join(" | "));
    /* The first panel Apple could not fill says where to allow it; the
       line under the sheet leaves it out, so it stands once. */
    assert.ok(boxes.includes(phoneDe.modelDeclined), boxes.join(" | "));
    assert.strictEqual(boxes.filter((text) => /KI-Modell/.test(text)).length, 1);
    assert.strictEqual(drawn.querySelector(".locked-note"), null);

    /* Without a model set up at all, the old line stands. */
    assert.strictEqual(draw(reading(), { ...SETTINGS, endpoint: "" }).sheet.querySelector(".locked-note").textContent, plain(phoneDe.lockedHow));
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("every interface language says on a phone that the model is not allowed", () => {
  for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
    const line = labels(code, "ios").modelDeclined;
    assert.ok(line, code);
    assert.strictEqual(line.split(/(?<=[.!?])\s+/).length, 2, `${code}: fact, then what to do`);
    assert.ok(line.includes(labels(code, "ios").groupModel), `${code}: names where the switch is`);
  }
});

test("a term can be hidden from the terms, and shown again on the same button", () => {
  const said = [];
  const hidden = new Set();
  const tools = { ...TOOLS, words: {
    hidden: (language, term) => hidden.has(`${language}:${term}`),
    hide: (language, word, on) => said.push([language, word, on]),
  } };
  const state = () => reading({ words: [{ text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", spot: "acuerdo" }] });
  const buttonOf = () => sectionNamed(draw(state(), SETTINGS, { tools }), de.terms).rows[0].querySelector("button[data-icon='hide']");
  let button = buttonOf();
  assert.strictEqual(button.getAttribute("aria-label"), de.hideTerm);
  assert.strictEqual(button.getAttribute("aria-pressed"), "false");
  button.click();
  assert.deepStrictEqual(said, [["es", { word: "acuerdo", seen: "acuerdo", meaning: "Abkommen", base: "", verb: false }, true]]);
  assert.ok(!button.closest(".row").classList.contains("hidden-term"));
  /* Hidden, the row stays, stepped back, and its button says so. */
  hidden.add("es:acuerdo");
  button = buttonOf();
  assert.strictEqual(button.getAttribute("aria-label"), de.showTerm);
  assert.strictEqual(button.getAttribute("aria-pressed"), "true");
  assert.ok(button.closest(".row").classList.contains("hidden-term"));
  button.click();
  assert.strictEqual(said[1][2], false);
  /* Without a word memory there is no such button, and never in the reader's own language. */
  assert.deepStrictEqual(iconsOf(sectionNamed(draw(state()), de.terms).rows[0]), ["search"]);
  const own = { ...tools, reader: "es" };
  assert.ok(!sectionNamed(draw(state(), SETTINGS, { tools: own }), de.terms).rows[0].querySelector("button[data-icon='hide']"));
});

test("on a phone a row shows its card beside three dots, the rest in their menu, saying it aloud first", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const cards = [];
    const searched = [];
    const hidden = new Set();
    const spoken = [];
    const tools = { ...TOOLS, speak: (words) => spoken.push(words), canSpeak: () => true, card: (card) => cards.push(card), cardFor: () => true,
      search: async (term) => searched.push(term),
      words: { hidden: (language, term) => hidden.has(`${language}:${term}`), hide: () => {}, carded: () => false } };
    const state = (over = {}) => reading({ words: [{ text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", spot: "acuerdo" }], ...over });
    const rowOf = () => sectionNamed(draw(state(), SETTINGS, { tools, onMore: () => {}, onExample: () => {} }), de.terms).rows[0];
    let row = rowOf();
    assert.ok(row.classList.contains("with-menu"));
    assert.deepStrictEqual(iconsOf(row), ["card", "ellipsis"]);
    const dots = row.querySelector("[data-icon='ellipsis']");
    assert.strictEqual(dots.getAttribute("aria-label"), de.rowMenu);
    dots.click();
    const menu = document.body.querySelector(".row-menu");
    assert.ok(menu, "the menu opens");
    assert.strictEqual(menu.querySelector(".row-menu-title").textContent, "acuerdo");
    assert.deepStrictEqual([...menu.querySelectorAll(".row-menu-item")].map((item) => item.dataset.icon),
      ["speak", "more", "example", "search", "hide"], "saying it, the model, the browser, the eye");
    assert.strictEqual(menu.querySelector(".row-menu-item").firstElementChild.tagName.toLowerCase(), "svg", "the symbol before the word");
    menu.querySelector("[data-icon='speak']").click();
    menu.querySelector("[data-icon='speak']").click();
    assert.deepStrictEqual(spoken, ["acuerdo", "acuerdo"]);
    assert.ok(menu.isConnected, "saying it aloud leaves the menu open, to say it again");
    menu.querySelector("[data-icon='search']").click();
    assert.deepStrictEqual(searched, ["acuerdo"], "an entry does what its button did");
    assert.ok(!document.body.querySelector(".row-menu"), "and closes the menu");
    /* A press anywhere else closes it, as a question mark's card; the
       dots pressed again too. */
    dots.click();
    document.body.dispatchEvent(new document.defaultView.Event("pointerdown", { bubbles: true }));
    assert.ok(!document.body.querySelector(".row-menu"));
    assert.strictEqual(dots.getAttribute("aria-expanded"), "false");
    dots.click();
    dots.dispatchEvent(new document.defaultView.Event("pointerdown", { bubbles: true }));
    assert.ok(document.body.querySelector(".row-menu"), "a press on the dots is theirs");
    dots.click();
    assert.ok(!document.body.querySelector(".row-menu"));
    /* Hidden, the pressed eye stands in the card's place, the card in the menu. */
    hidden.add("es:acuerdo");
    row = rowOf();
    assert.deepStrictEqual(iconsOf(row), ["hide", "ellipsis"]);
    assert.strictEqual(row.querySelector("[data-icon='hide']").getAttribute("aria-pressed"), "true");
    row.querySelector("[data-icon='ellipsis']").click();
    document.body.querySelector(".row-menu [data-icon='card']").click();
    assert.strictEqual(cards.length, 1);
    /* On a computer nothing changes. */
    globalThis.TRIGLOSA_SYSTEM = "mac";
    assert.deepStrictEqual(iconsOf(rowOf()), ["speak", "more", "example", "search", "card", "hide"]);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("on a phone an example being written stands greyed in the menu", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const word = { text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", spot: "acuerdo" };
    const drawn = draw(reading({ words: [word], more: { "words:0": { exampleStatus: "working" } } }), SETTINGS,
      { tools: TOOLS, onMore: () => {}, onExample: () => {} });
    const row = sectionNamed(drawn, de.terms).rows[0];
    row.querySelector("[data-icon='ellipsis']").click();
    const entry = document.body.querySelector(".row-menu [data-icon='example']");
    assert.ok(entry.disabled);
    assert.strictEqual(entry.textContent, de.exampleWorking);
    closeRowMenu();
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("on a phone an open menu stays open when the reading is drawn anew, with what changed", async () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const word = { text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", spot: "acuerdo" };
    const drawnFor = (more) => {
      const drawn = draw(reading({ words: [word], more }), SETTINGS, { tools: TOOLS, onMore: () => {}, onExample: () => {} });
      document.body.append(drawn.sheet);
      return drawn;
    };
    const first = drawnFor({});
    sectionNamed(first, de.terms).rows[0].querySelector("[data-icon='ellipsis']").click();
    assert.ok(!document.body.querySelector(".row-menu [data-icon='example']").disabled);
    const second = drawnFor({ "words:0": { exampleStatus: "working" } });
    first.sheet.remove();
    await Promise.resolve();
    const menus = document.body.querySelectorAll(".row-menu");
    assert.strictEqual(menus.length, 1);
    assert.ok(menus[0].querySelector("[data-icon='example']").disabled, "the new entries");
    assert.strictEqual(sectionNamed(second, de.terms).rows[0].querySelector("[data-icon='ellipsis']").getAttribute("aria-expanded"), "true");
    closeRowMenu();
    second.sheet.remove();
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("on a phone a dictionary entry keeps its buttons beside its word, with no menu", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const tools = { ...TOOLS, speak: () => {}, canSpeak: () => true, card: () => {}, cardFor: () => true };
    const drawn = draw(reading({ short: true, panels: [
      { code: "es", name: "Spanisch", status: "ready", text: "acuerdo" },
      { code: "de", name: "Deutsch", status: "alternatives", alternatives: [{ text: "Abkommen" }] },
    ], verbs: null, words: null }), SETTINGS, { tools });
    const line = drawn.sheet.querySelector(".box.rows.entries .row");
    assert.ok(line && !line.classList.contains("with-menu"));
    assert.ok(!line.querySelector("[data-icon='ellipsis']"));
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("a word whose card is being learned shows it on its card button", () => {
  const asked = [];
  const tools = { ...TOOLS, card: () => {}, cardFor: () => true, words: {
    hidden: () => false,
    hide: () => {},
    carded: (language, words) => { asked.push([language, words]); return words.includes("acuerdo"); },
  } };
  const state = reading({ words: [
    { text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", spot: "acuerdo" },
    { text: "tribunales", meaning: "Gericht", note: "Justiz.", spot: "tribunales", headword: "tribunal" },
  ] });
  const rows = sectionNamed(draw(state, SETTINGS, { tools }), de.terms).rows;
  const [carded, plain] = rows.map((row) => row.querySelector("button[data-icon='card'], button[data-icon='vocabulary']"));
  assert.strictEqual(carded.getAttribute("aria-pressed"), "true");
  assert.strictEqual(carded.dataset.icon, "vocabulary", "kept, the card lies in the stack (author 2026-11-23)");
  assert.strictEqual(plain.dataset.icon, "card");
  assert.strictEqual(carded.getAttribute("aria-label"), de.openInVocabulary);
  assert.strictEqual(plain.getAttribute("aria-pressed"), null);
  assert.strictEqual(plain.getAttribute("aria-label"), de.card);
  assert.deepStrictEqual(asked[0], ["es", ["acuerdo", undefined, undefined]]);
  /* A form never met asks by its headword too (author 2026-11-19). */
  assert.deepStrictEqual(asked[1], ["es", ["tribunales", undefined, "tribunal"]]);
});

test("a word with a card: its vocabulary button opens a menu of the card's word, where it stands, the way to the vocabulary, then the reviews' answers in a box of their own where it can be answered here, or why not", () => {
  const answers = [];
  const opened = [];
  const asked = [];
  let shown = { word: "el acuerdo", language: "es", meanings: ["Abkommen", "Vereinbarung", "Einigung"], status: "Nur Deutsch → Spanisch",
                answers: { ask: de.readingAsk, grade: 0, fixed: false }, other: false };
  const tools = { ...TOOLS, card: (card, by) => opened.push(by.fresh ? "fresh" : "open"), cardFor: () => true, words: {
    hidden: () => false,
    hide: () => {},
    carded: () => true,
    menu: (language, words, kind, ask) => { asked.push(ask); return words.includes("acuerdo") ? shown : null; },
    answer: (language, words, kind, grade) => answers.push([language, words[0], grade]),
  } };
  const state = reading({ words: [
    { text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", spot: "acuerdo" },
    { text: "tribunales", meaning: "Gericht", note: "Justiz.", spot: "tribunales", headword: "tribunal" },
  ] });
  const buttons = () => sectionNamed(draw(state, SETTINGS, { tools }), de.terms).rows.map((row) => row.querySelector("button[data-icon='vocabulary']"));
  const [learned, kept] = buttons();
  /* A term of the text was read: the three answers from its language. */
  assert.deepStrictEqual(asked[0], { way: "recognize", quiz: "read" });
  assert.strictEqual(learned.getAttribute("aria-label"), de.wordInVocabulary);
  assert.strictEqual(learned.getAttribute("aria-pressed"), "true");
  assert.strictEqual(kept.getAttribute("aria-label"), de.openInVocabulary);
  const menu = () => document.querySelector(".row-menu");
  const labelsOf = () => [...menu().querySelectorAll(".row-menu-label")].map((one) => one.textContent);
  const boxed = () => [...menu().querySelectorAll(".word-menu-answers .row-button")];
  try {
    learned.click();
    assert.strictEqual(menu().querySelector(".practice-word-word").textContent, "el acuerdo");
    assert.strictEqual(menu().querySelector(".practice-word-word").lang, "es");
    assert.strictEqual(menu().querySelector(".practice-word-senses").textContent, "Abkommen, Vereinbarung, Einigung", "as a practised word shows them");
    assert.ok(menu().querySelector(".learn-meaning-more").hidden, "all of them, where they fit");
    assert.strictEqual(menu().querySelector(".word-menu-status").textContent, "Nur Deutsch → Spanisch");
    /* The way to the vocabulary first, then the reviews' answers set
       apart under their question. */
    assert.deepStrictEqual(labelsOf(), [de.openInVocabulary]);
    assert.strictEqual(menu().querySelector(".word-menu-ask").textContent, de.readingAsk);
    assert.deepStrictEqual(boxed().map((one) => one.textContent), [de.reviewWrong, de.reviewHard, de.reviewRight]);
    assert.deepStrictEqual(boxed().map((one) => one.dataset.icon), ["close", "unsure", "done"]);
    /* A press answers and the menu stays; a number key answers nothing
       here (author 2026-12-14). */
    boxed()[2].click();
    assert.ok(menu());
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "1" }));
    assert.deepStrictEqual(answers, [["es", "acuerdo", 3]]);
    /* Opened again, the answer given marked. */
    shown = { ...shown, answers: { ...shown.answers, grade: 1 } };
    closeRowMenu();
    buttons()[0].click();
    assert.deepStrictEqual(boxed().map((one) => one.getAttribute("aria-pressed")), ["true", "false", "false"]);
    menu().querySelector(".row-menu-item").click();
    assert.deepStrictEqual(opened, ["open"]);
    assert.strictEqual(menu(), null);
    /* Answered elsewhere since, the answer stands: shown, not to be changed. */
    shown = { ...shown, answers: { ...shown.answers, fixed: true } };
    buttons()[0].click();
    assert.deepStrictEqual(boxed().map((one) => one.disabled), [true, true, true]);
    /* Not to be answered here: no answers, its standing alone says why; a
       word in the text not the card's own may get a card of its own. */
    shown = { ...shown, status: "Platz 4 in der Warteschlange", answers: null, other: true };
    closeRowMenu();
    buttons()[0].click();
    assert.strictEqual(menu().querySelector(".word-menu-answers"), null);
    assert.deepStrictEqual(labelsOf(), [de.openInVocabulary, de.cardAnother]);
    menu().querySelectorAll(".row-menu-item")[1].click();
    assert.deepStrictEqual(opened, ["open", "fresh"]);
  } finally {
    closeRowMenu();
  }
});

test("a word looked up offers only that it was not known: a dictionary entry of the reader's own word into the language; a translation of another language's word nothing", () => {
  const asked = [];
  const tools = { ...TOOLS, reader: "de", card: () => {}, cardFor: (code) => code !== "de", words: {
    hidden: () => false, hide: () => {}, carded: () => true,
    menu: (language, words, kind, ask) => { asked.push([words[0], ask]); return { word: "el acuerdo", language: "es", meanings: ["Abkommen"], status: "", answers: { ask: de.readingAskForgotMeaning, grade: 0 }, other: false }; },
    answer: () => {},
  } };
  const { sheet } = draw(reading({ short: true, panels: [
    { code: "de", name: "Deutsch", status: "ready", text: "Abkommen" },
    { code: "es", name: "Spanisch", status: "alternatives", alternatives: [{ text: "el acuerdo" }] },
  ], verbs: null, words: null }), SETTINGS, { tools });
  assert.deepStrictEqual(asked, [["el acuerdo", { way: "produce", quiz: "forgot" }]]);
  try {
    sheet.querySelector("button[data-icon='vocabulary']").click();
    assert.deepStrictEqual([...document.querySelectorAll(".word-menu-answers .row-button")].map((one) => one.textContent), [de.reviewWrong]);
  } finally {
    closeRowMenu();
  }
  asked.length = 0;
  draw(reading({ short: true, panels: [
    { code: "en", name: "Englisch", status: "ready", text: "agreement" },
    { code: "es", name: "Spanisch", status: "alternatives", alternatives: [{ text: "el acuerdo" }] },
  ], verbs: null, words: null }), SETTINGS, { tools });
  assert.deepStrictEqual(asked.find(([word]) => word === "el acuerdo")?.[1], { way: "recognize", quiz: "none" });
});

test("the card button's press looks for the card by the words its look was asked about", () => {
  const pressed = [];
  const tools = { ...TOOLS, card: (card, by) => pressed.push(by), cardFor: () => true, words: {
    hidden: () => false, hide: () => {}, carded: (language, words) => words.includes("tribunal"),
  } };
  const state = reading({ words: [{ text: "tribunales", meaning: "Gericht", note: "Justiz.", spot: "tribunales", headword: "tribunal" }] });
  const row = sectionNamed(draw(state, SETTINGS, { tools }), de.terms).rows[0];
  row.querySelector("button[data-icon='vocabulary']").click();
  assert.deepStrictEqual(pressed, [{ language: "es", words: ["tribunales", undefined, "tribunal"] }]);
});

test("the card button asks with the class the reading named (author 2026-12-06)", () => {
  const asked = [];
  const pressed = [];
  const tools = { ...TOOLS, card: (card, by) => pressed.push(by), cardFor: () => true, words: {
    hidden: () => false, hide: () => {}, carded: (language, words, kind) => { asked.push(kind); return false; },
  } };
  const state = reading({ words: [{ text: "medio", meaning: "Mittel", note: "Weg.", spot: "medio",
                                    wordClass: { kind: "noun", number: "singular", gender: "masculine" } }] });
  const row = sectionNamed(draw(state, SETTINGS, { tools }), de.terms).rows[0];
  row.querySelector("button[data-icon='card']").click();
  assert.deepStrictEqual(asked, ["noun"]);
  assert.strictEqual(pressed[0].kind, "noun");
});

test("a hidden term with its card kept has only its eye pressed (author 2026-11-23)", () => {
  const tools = { ...TOOLS, card: () => {}, cardFor: () => true, words: {
    hidden: () => true, hide: () => {}, carded: () => true } };
  const state = reading({ words: [{ text: "acuerdo", meaning: "Abkommen", note: "Vertragsrecht.", spot: "acuerdo" }] });
  const row = sectionNamed(draw(state, SETTINGS, { tools }), de.terms).rows[0];
  assert.strictEqual(row.querySelector("button[data-icon='hide']").getAttribute("aria-pressed"), "true");
  const card = row.querySelector("button[data-icon='vocabulary']");
  assert.strictEqual(card.getAttribute("aria-label"), de.openInVocabulary);
  assert.strictEqual(card.getAttribute("aria-pressed"), null);
});

test("a row's examples go onto its card", async () => {
  const { withRowExamples } = await import("../../src/ui/reading-view.js");
  const card = withRowExamples({ term: "a" }, { examples: [{ kind: "x", sentence: "One.", translation: "Eins." }] });
  assert.deepStrictEqual(card.examples, [{ text: "One.", translation: "Eins." }]);
  assert.deepStrictEqual(withRowExamples({ term: "a" }, null), { term: "a" });
});

test("a term that is no verb shows no base form, but its card and hiding start there", () => {
  const made = [];
  const hidden = [];
  const tools = { ...TOOLS, card: (card) => made.push(card), cardFor: () => true, words: {
    hidden: () => false,
    hide: (language, word) => hidden.push(word),
    carded: () => false,
  } };
  const state = reading({ words: [
    { text: "sucias", meaning: "schmutzig", note: "Nicht sauber.", spot: "sucias", headword: "sucio" },
    { text: "la casa", meaning: "Haus", note: "Gebäude.", spot: "la casa", headword: "casa" },
    { text: "corrieron", meaning: "rennen, laufen", note: "Schnell gehen.", spot: "corrieron",
      verb: { infinitive: "correr", form: "corrieron" } },
  ] });
  const rows = sectionNamed(draw(state, SETTINGS, { tools }), de.terms).rows;
  assert.strictEqual(rows[0].querySelector(".base"), null, "only a verb shows its base form");
  assert.strictEqual(rows[1].querySelector(".base"), null);
  rows[0].querySelector("button[data-icon='card']").click();
  assert.deepStrictEqual([made[0].term, made[0].seen, made[0].base], ["sucio", "sucias", "sucio"]);
  rows[0].querySelector("button[data-icon='hide']").click();
  assert.deepStrictEqual(hidden[0], { word: "sucio", seen: "sucias", meaning: "schmutzig", base: "sucio", verb: false });
  /* A verb's row says it is one: its meanings, infinitives, are kept whole. */
  rows[2].querySelector("button[data-icon='hide']").click();
  assert.deepStrictEqual(hidden[1], { word: "correr", seen: "corrieron", meaning: "rennen, laufen", base: "correr", verb: true });
});

/* ---- the upper box opens for writing where it is clicked beside its text ---- */

function drawnForWriting() {
  const sheet = document.createElement("div");
  document.body.append(sheet);
  let opened = 0;
  renderReading(sheet, reading(), {
    settings: SETTINGS,
    tools: TOOLS,
    edit: { editing: false, draft: "", onDraft() {}, onEdit() { opened += 1; }, onTranslate() {} },
    onPick() {},
  });
  const box = sheet.querySelector('.words[data-panel="0"]');
  return { sheet, box, opened: () => opened };
}

test("the original has no pencil: a click beside its text opens it, a word keeps its lookup", () => {
  /* author 2026-11-25: the field is clicked into, as every field is. */
  const { sheet, box, opened } = drawnForWriting();
  try {
    assert.strictEqual(sheet.querySelector('[data-icon="edit"]'), null);
    assert.ok(box.classList.contains("writes-on-blank"));
    const click = (target) => {
      target.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0, clientX: 500, clientY: 500 }));
      target.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, button: 0, clientX: 500, clientY: 500 }));
    };
    click(box.querySelector(".w"));
    assert.strictEqual(opened(), 0, "a word is looked up, not written in");
    click(box);
    assert.strictEqual(opened(), 1);
    /* Pressed on a word and let go beside the text: a drag, no click. */
    box.querySelector(".w").dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0, clientX: 500, clientY: 500 }));
    box.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, button: 0, clientX: 500, clientY: 500 }));
    assert.strictEqual(opened(), 1);
  } finally {
    sheet.remove();
  }
});

test("on a phone a tap beside the text of the upper box keeps its click, which opens it; a word tapped does not", () => {
  /* The click, as a button's: a field focused from the touch's own end
     left the keyboard down now and then (author 2026-11-25). */
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const { sheet, box, opened } = drawnForWriting();
  try {
    const tap = (target) => {
      const start = new dom.window.Event("touchstart", { bubbles: true, cancelable: true });
      Object.defineProperty(start, "touches", { value: [{ clientX: 500, clientY: 500, target }] });
      target.dispatchEvent(start);
      const end = new dom.window.Event("touchend", { bubbles: true, cancelable: true });
      Object.defineProperty(end, "touches", { value: [] });
      target.dispatchEvent(end);
      if (end.defaultPrevented) return;
      target.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0, clientX: 500, clientY: 500 }));
      target.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, button: 0, clientX: 500, clientY: 500 }));
    };
    tap(box.querySelector(".w"));
    assert.strictEqual(opened(), 0, "a word is marked");
    tap(box);
    assert.strictEqual(opened(), 1);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
    sheet.remove();
  }
});

test("a looked-up word being written keeps the room of the buttons it has while read, so its text wraps the same", () => {
  const field = (state) => {
    const sheet = document.createElement("div");
    renderReading(sheet, state, {
      settings: SETTINGS,
      tools: TOOLS,
      edit: { editing: true, draft: state.panels[0].text, onDraft() {}, onEdit() {}, onTranslate() {} },
      onPick() {},
    });
    return sheet.querySelector("#draft").closest(".frame");
  };
  assert.ok(field(reading({ short: true })).classList.contains("room-for-more"), "a word has its card button besides copy");
  assert.ok(!field(reading()).classList.contains("room-for-more"), "a text has only the copy button");
});

test("a word left out of a translation stands covered, its pieces apart each, no line in the other panels; a click lets the cover fade and opens its menu with the answers, picking no word; it then reads as any word", async () => {
  const picked = [];
  const asked = [];
  const tools = { ...TOOLS, card: () => {}, cardFor: () => true, words: {
    hidden: () => false, hide: () => {}, carded: () => false,
    menu: (language, words, kind, ask) => { asked.push([words[0], ask]); return { word: "the agreement", language: "en", meanings: ["das Abkommen"], status: "", answers: { ask: "", grade: 0, fixed: false }, other: false }; },
    answer: () => {},
  } };
  const gaps = { ...SETTINGS, learn: { gaps: true } };
  const state = reading({ gap: { panel: 2, at: { start: 40, end: 49 }, also: [{ start: 0, end: 9 }], word: "the agreement", language: "en", way: "produce" } });
  const { sheet } = draw(state, gaps, { tools, onPick: (choice) => picked.push(choice) });
  document.body.append(sheet);
  try {
    const word = sheet.querySelector("[data-gap=word]");
    assert.strictEqual(word.textContent.trim(), "agreement");
    assert.ok(word.classList.contains("gap-shut"));
    assert.strictEqual(word.getAttribute("role"), "button");
    assert.ok(word.querySelector(".gap-symbol svg"), "the reviews' symbol on it");
    const also = sheet.querySelector("[data-gap=also]");
    assert.strictEqual(also.textContent.trim(), "Yesterday");
    assert.ok(also.classList.contains("gap-shut") && !also.querySelector(".gap-symbol"), "covered too, without the symbol");
    assert.deepStrictEqual(asked, [["the agreement", { way: "produce", quiz: "gap" }]]);
    word.click();
    assert.ok(!word.classList.contains("gap-shut"));
    assert.ok(!also.classList.contains("gap-shut"), "shown together");
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.strictEqual(word.querySelector(".gap-symbol"), null);
    assert.strictEqual(state.gap.open, true, "shown for the reading");
    assert.strictEqual(sheet.querySelector(".gap-lit, .mark.selected"), null, "not drawn as a picked word");
    assert.strictEqual(document.querySelectorAll(".row-menu .word-menu-answers .row-button").length, 3);
    assert.strictEqual(document.querySelector(".row-menu .word-menu-ask"), null, "no question: uncovering it was one");
    assert.deepStrictEqual(picked, []);
    /* Drawn anew, it stays shown. */
    closeRowMenu();
    const again = draw(state, gaps, { tools }).sheet;
    assert.ok(!again.querySelector("[data-gap=word]").classList.contains("gap-shut"));
    /* Turned off, nothing of it is drawn. */
    const off = draw({ ...state, gap: { ...state.gap, open: false } }, { ...SETTINGS, learn: { gaps: false } }, { tools }).sheet;
    assert.strictEqual(off.querySelector("[data-gap], .gap-symbol"), null);
  } finally {
    closeRowMenu();
    sheet.remove();
  }
});

test("a word's meaning left out of the reader's own panel covers its row among the terms too, shown with it", async () => {
  const tools = { ...TOOLS, card: () => {}, cardFor: () => true, words: {
    hidden: () => false, hide: () => {}, carded: () => false,
    menu: (language, words) => ({ word: words[0], language, meanings: ["das Abkommen"], status: "", answers: { ask: "", grade: 0, fixed: false }, other: false }),
    answer: () => {},
  } };
  const german = "Gestern focht die Regierung das Abkommen an.";
  const at = { start: german.indexOf("das Abkommen"), end: german.indexOf("das Abkommen") + 12 };
  const state = reading({
    words: [{ text: "acuerdo", meaning: "Abkommen" }, { text: "impugnó", meaning: "anfechten" }],
    gap: { panel: 1, at, also: [], word: "el acuerdo", language: "es", way: "recognize", forms: ["acuerdo"] },
  });
  const { sheet } = draw(state, { ...SETTINGS, learn: { gaps: true } }, { tools });
  document.body.append(sheet);
  try {
    const row = sheet.querySelector("[data-gap=row]");
    assert.ok(row?.matches(".row.gap-field.gap-shut"), "its row covered");
    assert.strictEqual(sheet.querySelectorAll("[data-gap=row]").length, 1, "the other terms shown");
    assert.ok(!row.querySelector(".gap-symbol"), "the symbol on the word alone");
    sheet.querySelector("[data-gap=word]").click();
    assert.ok(!row.classList.contains("gap-shut"), "shown with the word");
    const english = { panel: 2, at: { start: 40, end: 49 }, also: [], word: "the agreement", language: "en", way: "produce", forms: ["agreement"] };
    const plain = draw({ ...state, gap: english }, { ...SETTINGS, learn: { gaps: true } }, { tools }).sheet;
    assert.strictEqual(plain.querySelector("[data-gap=row]"), null, "a word of another language left out has no row there");
  } finally {
    closeRowMenu();
    sheet.remove();
  }
});

test("a covered word is still copied and inserted with its panel, and a covered dictionary line with its own buttons", async () => {
  const given = [];
  const tools = { ...TOOLS, copy: async (value) => given.push(["copy", value]), insert: async (value) => given.push(["insert", value]), card: () => {}, cardFor: () => true, words: {
    hidden: () => false, hide: () => {}, carded: () => false,
    menu: (language, words) => ({ word: words[0], language, meanings: [], status: "", answers: { ask: "", grade: 0, fixed: false }, other: false }),
    answer: () => {},
  } };
  const gaps = { ...SETTINGS, learn: { gaps: true } };
  const state = reading({ gap: { panel: 2, at: { start: 40, end: 49 }, word: "the agreement", language: "en", way: "produce" } });
  const { sheet } = draw(state, gaps, { tools });
  const frame = sheet.querySelector("[data-gap=word]").closest(".frame");
  frame.querySelector('[data-icon="copy"]').click();
  frame.querySelector('[data-icon="insert"]').click();
  const entry = { ...SHORT(), gap: { panel: 1, line: 1, word: "einen Fehler machen", language: "de", way: "produce" } };
  const field = draw(entry, gaps, { tools }).sheet.querySelector(".gap-field");
  field.querySelector('[data-icon="copy"]').click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const whole = state.panels[2].text;
  assert.deepStrictEqual(given, [["copy", whole], ["insert", whole], ["copy", "einen Fehler machen"]]);
  assert.strictEqual(state.gap.open, undefined, "still covered");
});

test("in the translation sheet inserting takes copying's place where the app allows it, and copying stays where it does not", () => {
  const panelButtons = (tools) => {
    const { sheet } = draw(reading(), SETTINGS, { tools });
    return [...sheet.querySelectorAll(".pane:not(:first-child) .frame > .actions [data-icon]")].map((node) => node.dataset.icon);
  };
  const insert = async () => {};
  const sheetWith = panelButtons({ ...TOOLS, insert, insertOnly: true });
  assert.ok(sheetWith.includes("insert") && !sheetWith.includes("copy"), sheetWith.join());
  const sheetWithout = panelButtons({ ...TOOLS, insert: null, insertOnly: true });
  assert.ok(sheetWithout.includes("copy") && !sheetWithout.includes("insert"), sheetWithout.join());
  const computer = panelButtons({ ...TOOLS, insert });
  assert.ok(computer.includes("insert") && computer.includes("copy"), computer.join());
});

test("a word left out inside a term cuts the term's mark around it and carries its line, which runs on under the cover; nothing is drawn in the other panels", async () => {
  const { withGap } = await import("../../src/ui/reading-view.js");
  const text = "mis zapatos quedaron completamente sucios hoy.";
  const at = { start: text.indexOf("sucios"), end: text.indexOf("sucios") + 6 };
  const term = { start: text.indexOf("quedaron"), end: at.end, cls: "wmark0" };
  const gap = { panel: 2, at };
  assert.deepStrictEqual(withGap([term], gap, 2, text).map((one) => [text.slice(one.start, one.end), one.cls]),
    [["quedaron completamente ", "wmark0"], ["sucios", "gap-word wmark0"]]);
  assert.deepStrictEqual(withGap([{ start: 10, end: 16, cls: "vmark" }], gap, 1).map((one) => one.cls), ["vmark"]);
  assert.deepStrictEqual(withGap([term], null, 2, text), [term]);
});

test("a dictionary line left out is covered whole, its field and buttons with it; a click shows it, its buttons are then its own", async () => {
  const asked = [];
  const tools = { ...TOOLS, card: () => {}, cardFor: () => true, words: {
    hidden: () => false, hide: () => {}, carded: () => false,
    menu: (language, words, kind, ask) => { asked.push([words[0], ask]); return { word: words[0], language, meanings: ["einen Fehler machen"], status: "", answers: { ask: "", grade: 0, fixed: false }, other: false }; },
    answer: () => {},
  } };
  const state = { ...SHORT(), gap: { panel: 1, line: 1, word: "einen Fehler machen", language: "de", way: "produce" } };
  const { sheet } = draw(state, { ...SETTINGS, learn: { gaps: true } }, { tools });
  document.body.append(sheet);
  try {
    const field = sheet.querySelector(".gap-field");
    assert.ok(field.matches(".row.gap-shut"));
    assert.strictEqual(field.querySelector(".term").textContent, "einen Fehler machen");
    assert.strictEqual(field.querySelector(".grammar").textContent, "neutral");
    assert.ok(field.querySelector(".gap-symbol svg"));
    assert.strictEqual(sheet.querySelectorAll(".gap-field").length, 1, "the other lines shown");
    assert.deepStrictEqual(asked, [["einen Fehler machen", { way: "produce", quiz: "gap" }]]);
    field.querySelector(".w").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.ok(!field.classList.contains("gap-shut"));
    const answers = document.querySelectorAll(".row-menu .word-menu-answers .row-button");
    assert.strictEqual(answers.length, 3);
    assert.ok(!answers[0].closest(".practice-answers"), "the reviews' buttons");
    answers[2].click();
    assert.strictEqual(document.querySelector(".row-menu"), null, "an answer closes the menu");
    assert.strictEqual(state.gap.open, true);
  } finally {
    closeRowMenu();
    sheet.remove();
  }
});

test("what is left out is blurred where it stands, with no ground of its own: the hover's ground shows on it as on any word, and the symbol stands in the middle of the words, not of the field", async () => {
  const { readFile } = await import("node:fs/promises");
  const tools = { ...TOOLS, card: () => {}, cardFor: () => true, words: {
    hidden: () => false, hide: () => {}, carded: () => false,
    menu: (language, words) => ({ word: words[0], language, meanings: [], status: "", answers: { ask: "", grade: 0, fixed: false }, other: false }),
    answer: () => {},
  } };
  const gaps = { ...SETTINGS, learn: { gaps: true } };
  const style = document.createElement("style");
  style.textContent = await readFile(new URL("../../src/ui/style.css", import.meta.url), "utf8");
  document.head.append(style);
  const app = document.getElementById("app");
  const word = draw(reading({ gap: { panel: 2, at: { start: 40, end: 49 }, word: "the agreement", language: "en", way: "produce" } }), gaps, { tools }).sheet;
  const line = draw({ ...SHORT(), gap: { panel: 1, line: 1, word: "einen Fehler machen", language: "de", way: "produce" } }, gaps, { tools }).sheet;
  const plainEntry = SHORT();
  plainEntry.panels[1] = { code: "de", name: "Deutsch", status: "ready", text: "ins Fettnäpfchen treten" };
  const plain = draw({ ...plainEntry, gap: { panel: 1, word: "ins Fettnäpfchen treten", language: "de", way: "produce" } }, gaps, { tools }).sheet;
  app.append(word, line, plain);
  try {
    const covered = word.querySelector("[data-gap=word] .w");
    const seen = window.getComputedStyle(covered);
    assert.strictEqual(seen.color, "rgba(0, 0, 0, 0)");
    assert.ok(seen.textShadow && seen.textShadow !== "none", "blurred");
    assert.ok(!/gap-ground/.test(seen.backgroundColor + seen.background), "no ground of its own");
    covered.classList.add("glance-lit");
    assert.ok(/lift-strong|rgba/.test(window.getComputedStyle(covered).background), "the hover's ground on it");
    assert.ok(word.querySelector("[data-gap=word] > .gap-symbol"), "the symbol over the word");
    const field = line.querySelector(".gap-field");
    assert.ok(field.querySelector(".row-head > .term.gap-words > .gap-symbol"), "the symbol in the middle of the line's term");
    assert.strictEqual(window.getComputedStyle(field.querySelector(".term .w")).color, "rgba(0, 0, 0, 0)");
    assert.notStrictEqual(window.getComputedStyle(field.querySelector(".grammar")).color, "rgba(0, 0, 0, 0)", "the note in sight");
    assert.notStrictEqual(window.getComputedStyle(field.querySelector(".gap-symbol")).color, "rgba(0, 0, 0, 0)", "the symbol not blurred away");
    const frame = plain.querySelector(".gap-field");
    const gathered = frame.querySelector(".box.words > .gap-words");
    assert.ok(gathered?.querySelector(".gap-symbol"), "a plain line's words gathered round the symbol");
    assert.strictEqual(gathered.textContent, "ins Fettnäpfchen treten");
  } finally {
    closeRowMenu();
    word.remove(); line.remove(); plain.remove(); style.remove();
  }
});
