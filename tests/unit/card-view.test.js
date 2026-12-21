/* The flashcard page: the three fields, what they say, and the three
   different endings the Anki button has. Drawn into a jsdom document, the way
   the reading is.

   It has a window to itself, and that is a reversal: a layer over the reading
   was the first answer and it made the card impossible to correct while
   looking something up in the text behind it. So nothing here closes
   anything — the window's own title bar does, and Escape and ⌘W are
   card-window.js's business. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

/* A label with the settings as a link, as plain text. */
const plain = (label) => label((word) => word).join("");

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.Node = dom.window.Node;

const { renderCard } = await import("../../src/ui/card-view.js");
const { labels } = await import("../../src/ui/labels.js");
const { icon } = await import("../../src/ui/icons.js");

const de = labels("de");
const { ankiFields, lineFromModel, meaningsText } = await import("../../src/card.js");

/* Meanings as a card keeps them, written here as "meaning (note)" lines;
   and back as that text. */
const lines = (field) => field.split(/;?\n/).filter(Boolean).map(lineFromModel);
const said = (card) => meaningsText(card.meanings);
const bare = (...texts) => texts.map((text) => ({ text, note: "" }));

const CARD = {
  term: "andar",
  termLanguage: "es",
  meanings: lines("gehen, laufen"),
  meaningLanguage: "de",
  note: "anduvo — 3. Person · Indefinido",
};

function show(card = CARD, over = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  renderCard(host, card, {
    text: de,
    reader: "de",
    anki: null,
    ...over,
  });
  const boxes = fieldsIn(host);
  return { host, boxes, sheet: host.querySelector(".card-sheet") };
}

/* The card's own fields, the memory hook's apart. */
/* The fields a card shows: not the memory hook's, nor those of a text's
   sentence the card did not bring (only its heading and a plus stand). */
const fieldsIn = (node) => [...node.querySelectorAll(".card-box")].filter((box) => !box.closest(".card-hook") && !box.closest(".card-context.empty"));
const headings = (host) => [...host.querySelectorAll(".card-field-head .name")].map((n) => n.textContent);
const words = (host) => [...host.querySelectorAll("button")].map((b) =>
  b.querySelector(".pill-label")?.textContent ?? b.textContent);

test("three fields, and each headed by the language in it", () => {
  const { host, boxes } = show();
  assert.strictEqual(boxes.length, 3);
  /* The languages are named from the packs, never from the code — and the
     explanation is the one of the three that is about no language. */
  assert.deepStrictEqual(headings(host), ["Lernen · Spanisch", "Deutsch", de.cardNote, de.cardContext, de.cardExamples, de.cardHook]);
  assert.deepStrictEqual(boxes.map((b) => b.value), [CARD.term, said(CARD), CARD.note]);
});

test("a language with no code keeps the generic words", () => {
  /* A text in a language the app cannot name still makes a card. */
  const { host } = show({ ...CARD, termLanguage: "" });
  assert.deepStrictEqual(headings(host), [de.cardTerm, "Deutsch", de.cardNote, de.cardContext, de.cardExamples, de.cardHook]);
});

test("the word being learned runs the way its language runs", () => {
  const { boxes } = show({ ...CARD, term: "مَشَى", termLanguage: "ar" });
  assert.strictEqual(boxes[0].dir, "rtl");
  /* The other two are the reader's own language and the explanation written
     in it, and the first language is German or English. */
  assert.strictEqual(boxes[1].dir, "ltr");
  assert.strictEqual(boxes[2].dir, "ltr");
});

/* ---- the Anki ending, which is three different buttons ---- */

test("without Anki switched on the card is simply a card", () => {
  const { host } = show();
  /* No advert for a program the reader did not ask about. */
  assert.ok(!host.querySelector("[data-icon='anki']"));
  assert.deepStrictEqual(words(host).filter((word) => ![de.cardAddMeaning, de.cardAddExample, de.cardAddNote, de.cardRemoveMeaning, de.cardRemoveExample, de.cardSwap, de.addLanguage, "?"].includes(word)),
    [de.cardRemoveNote, de.cardAddContext, de.cardAddHook, de.cardRemoveHook]);
});

test("switched on but not set up, it leads to the one place that question belongs", () => {
  let opened = 0;
  const { host } = show(CARD, {
    anki: { enabled: true, configured: false, fields: {}, openSettings: () => { opened++; } },
  });
  const button = [...host.querySelectorAll(".card-actions button")]
    .find((b) => b.textContent === de.cardAnkiSetup);
  assert.ok(button);
  button.dispatchEvent(new dom.window.MouseEvent("click"));
  assert.strictEqual(opened, 1);
});

const CONFIGURED = {
  enabled: true,
  configured: true,
  fields: { term: "Front", meaning: "Back", note: "Extra" },
};

const toAnki = (host) => [...host.querySelectorAll(".card-actions button")]
  .find((b) => b.textContent === de.cardToAnki);
const settled = () => new Promise((done) => setTimeout(done, 0));

test("set up, the card goes where the reader sent it — edits and all", async () => {
  const sent = [];
  const { host, boxes } = show(CARD, {
    anki: { ...CONFIGURED, add: async (card) => { sent.push(card); return { kind: "saved", deck: "Spanisch" }; },
            start: async () => true },
  });
  boxes[0].value = "andar (sich bewegen)";
  toAnki(host).dispatchEvent(new dom.window.MouseEvent("click"));
  await settled();
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].term, "andar (sich bewegen)");
  assert.strictEqual(host.querySelector(".card-status").textContent, "Die Karte liegt im Stapel „Spanisch“.",
    "named, since every language may have a deck of its own");
  const note = host.querySelector(".card-status > .foot-note");
  assert.ok(note, "a card filed is said as the window's notes at the foot are");
  assert.strictEqual(note.querySelector("svg") !== null, true);
});

/* "Not added" on the button, gone again after a second and a half, hid the
   cause: it was in Anki's own answer and was thrown away. So what came of it stands in a line that stays, in the reader's
   language, with Anki's words behind it where they are the explanation. */
test("a refusal says why, and does not take the reason away again", async () => {
  const { host } = show(CARD, {
    anki: {
      ...CONFIGURED,
      add: async () => ({ kind: "empty", detail: "cannot create note because it is empty" }),
      start: async () => true,
    },
  });
  const button = toAnki(host);
  button.dispatchEvent(new dom.window.MouseEvent("click"));
  await settled();

  const status = host.querySelector(".card-status");
  assert.ok(status.classList.contains("failed"));
  assert.ok(status.textContent.includes("erste Feld"), "what to do about it");
  assert.ok(status.textContent.includes("cannot create note because it is empty"),
    "and Anki's own words, which are the explanation here");

  /* The button goes back to being a button; the sentence does not go
     anywhere. */
  await new Promise((done) => setTimeout(done, 1600));
  assert.strictEqual(button.textContent, de.cardToAnki);
  assert.ok(status.textContent.includes("erste Feld"), "still there");
});

test("a fresh attempt clears the last answer first", async () => {
  const answers = [{ kind: "error", detail: "boom" }, { kind: "saved" }];
  const { host } = show(CARD, {
    anki: { ...CONFIGURED, add: async () => answers.shift(), start: async () => true },
  });
  const button = toAnki(host);
  button.dispatchEvent(new dom.window.MouseEvent("click"));
  await settled();
  assert.ok(host.querySelector(".card-status").classList.contains("failed"));
  button.dispatchEvent(new dom.window.MouseEvent("click"));
  await settled();
  const status = host.querySelector(".card-status");
  assert.strictEqual(status.textContent, de.ankiSaved());
  assert.ok(!status.classList.contains("failed"));
});

/* The export's last click, which nobody wants to make: the card is in the
   deck, so the window that was only ever the step between a row and that deck
   sees itself out. The sentence stands for a moment first, so the window
   going away does not read as something having gone wrong. */
test("a card that reached the deck closes its own window", async () => {
  let closed = 0;
  const { host } = show(CARD, {
    anki: { ...CONFIGURED, add: async () => ({ kind: "saved" }), start: async () => true,
            filed: () => { closed++; } },
  });
  toAnki(host).dispatchEvent(new dom.window.MouseEvent("click"));
  await settled();
  assert.strictEqual(closed, 0, "the sentence is readable first");
  assert.strictEqual(host.querySelector(".card-status").textContent,
    `${de.ankiSaved()} ${de.cardClosing}`, "and says what is about to happen");
  await new Promise((done) => setTimeout(done, 2400));
  assert.strictEqual(closed, 1);
});

/* Everything else keeps the window: a refusal has to stay readable, and a
   card already in the deck was not added, so it may be worth correcting and
   sending again. */
test("a refused or duplicate card keeps its window standing", async () => {
  for (const answer of [{ kind: "error", detail: "boom" }, { kind: "duplicate", detail: "duplicate" }]) {
    let closed = 0;
    const { host } = show(CARD, {
      anki: { ...CONFIGURED, add: async () => answer, start: async () => true,
              filed: () => { closed++; } },
    });
    toAnki(host).dispatchEvent(new dom.window.MouseEvent("click"));
    await settled();
    await new Promise((done) => setTimeout(done, 2400));
    assert.strictEqual(closed, 0, answer.kind);
  }
});

/* A duplicate is not a failure: the card is in the deck, which is what the
   reader wanted. It still says so, because "nothing happened" is the one
   thing a reader cannot tell from a button. */
test("a card already in the deck says so without turning red", async () => {
  const { host } = show(CARD, {
    anki: { ...CONFIGURED, add: async () => ({ kind: "duplicate", detail: "duplicate" }),
            start: async () => true },
  });
  toAnki(host).dispatchEvent(new dom.window.MouseEvent("click"));
  await settled();
  const status = host.querySelector(".card-status");
  assert.strictEqual(status.textContent, de.ankiDuplicate);
  assert.ok(!status.classList.contains("failed"));
});

/* Anki being closed is the ordinary state of a program nobody has opened
   today, not a refusal — so the card is not lost to it. */
test("a closed Anki is started and the card sent again", async () => {
  let started = 0;
  const results = [{ kind: "unreachable" }, { kind: "saved" }];
  const { host } = show(CARD, {
    anki: {
      enabled: true,
      configured: true,
      fields: { term: "Front", meaning: "Back", note: "Extra" },
      add: async () => results.shift(),
      start: async () => { started++; return true; },
    },
  });
  const button = [...host.querySelectorAll(".card-actions button")]
    .find((b) => b.textContent === de.cardToAnki);
  button.dispatchEvent(new dom.window.MouseEvent("click"));
  await new Promise((done) => setTimeout(done, 0));
  assert.strictEqual(started, 1);
  assert.strictEqual(results.length, 0, "and tried a second time");
  assert.ok(!host.querySelector(".card-status").classList.contains("failed"));
});

test("an explanation with nowhere to go says so", () => {
  const withField = show(CARD, {
    anki: { enabled: true, configured: true, fields: { term: "Front", note: "Extra" },
            add: async () => "saved", start: async () => true },
  });
  assert.strictEqual(withField.host.querySelectorAll(".card-field .hint").length, 0);

  /* Without it the lines the reader has just corrected would simply not
     arrive, and nothing would have said so. */
  const without = show(CARD, {
    anki: { enabled: true, configured: true, fields: { term: "Front", note: "" },
            add: async () => "saved", start: async () => true },
  });
  const hint = without.host.querySelector(".card-field .hint");
  assert.strictEqual(hint.textContent, plain(de.cardNoteUnmapped));
  assert.strictEqual(hint.querySelector(".text-link")?.textContent, "Einstellungen", "the way to the fields");
  assert.strictEqual(hint.closest(".card-field").querySelector(".name").textContent, de.cardNote);
});





/* CSS's own answer, `field-sizing: content`, is Chromium's and does nothing
   in the WKWebView this runs in — so the height is set from the code, and
   that is worth pinning. */
test("a field grows with what is written in it", () => {
  const { boxes } = show();
  /* jsdom reports no layout, so what is checked is that the height is being
     set at all and that it is capped rather than unbounded. */
  Object.defineProperty(boxes[2], "scrollHeight", { value: 4000, configurable: true });
  boxes[2].dispatchEvent(new dom.window.Event("input"));
  const set = Number.parseFloat(boxes[2].style.height);
  assert.ok(set > 0, "a height is set");
  assert.ok(set < 4000, "and it does not follow the content off the sheet");
});

test("an empty word draws nothing at all", () => {
  const { host } = show({ term: "  ", meanings: lines("gehen"), note: "" });
  assert.strictEqual(host.childElementCount, 0);
});

/* The page has a window to itself, so the card is the page and not a layer
   in one. Worth pinning: it was the other way round, and the reason it
   changed was that a layer cannot be left while a card is being corrected. */
test("the card is the page, with no layer and nothing to dismiss", () => {
  const { host, sheet } = show();
  assert.ok(sheet, "a sheet");
  assert.strictEqual(host.firstElementChild, sheet, "and nothing over it");
  assert.strictEqual(host.querySelectorAll(".card-layer").length, 0);
  /* No way out of its own: the window's is the one — two of them in one
     corner is one too many. */
  assert.strictEqual(host.querySelectorAll("button[data-icon='close']:not(.card-remove)").length, 0);
});

/* One card at a time: a second row's button fills the window that is already
   standing rather than opening another. */
test("a second card replaces the one on the page", () => {
  const host = document.createElement("div");
  renderCard(host, CARD, { text: de, reader: "de", anki: null });
  renderCard(host, { ...CARD, term: "correr", meanings: lines("laufen") },
    { text: de, reader: "de", anki: null });
  const boxes = fieldsIn(host);
  assert.strictEqual(boxes.length, 3, "three fields, not six");
  assert.strictEqual(boxes[0].value, "correr");
});

test("a line break at the end of a sentence, a translation or the notes is not kept as an empty line", async () => {
  /* author 2026-11-19: two lines stood in the room of three. */
  const { cardForm } = await import("../../src/ui/card-form.js");
  const form = cardForm({ ...CARD }, { term: "brazo", meanings: ["Arm"], note: "Eine Notiz.\n",
    context: { sentence: "Me rompí el brazo.\n", translation: "Ich brach mir den Arm.\n" }, examples: [] }, { text: de, reader: "de" });
  const host = form.node;
  assert.strictEqual(host.querySelector(".card-notes .card-box").value, "Eine Notiz.");
  const [sentence, translation] = host.querySelectorAll(".card-context .card-box");
  assert.strictEqual(sentence.value, "Me rompí el brazo.");
  assert.strictEqual(translation.value, "Ich brach mir den Arm.");
});

test("a field is as tall as its text in whole lines, borders included", () => {
  /* The height set is the border box and `scrollHeight` stops at the padding,
     so a field set to it alone was two pixels short of its own text — it
     scrolled inside itself, and the window it measured for came out short.
     On a phone the two were counted apart under the zoom, and three lines
     stood in the room of four: the fewest lines that hold the text. */
  const { boxes } = show();
  const box = boxes[2];
  box.style.border = "1px solid black";
  box.style.padding = "8px 10px";
  box.style.lineHeight = "19px";
  /* Three lines of text, counted a sixth larger than the height set. */
  Object.defineProperty(box, "scrollHeight", { configurable: true, get: () => Math.round((3 * 19 + 16) * 1.15) });
  Object.defineProperty(box, "clientHeight", { configurable: true, get: () => Math.round((parseFloat(box.style.height) - 2) * 1.15) });
  box.dispatchEvent(new window.Event("input"));
  assert.strictEqual(box.style.height, `${3 * 19 + 16 + 2}px`);
});

test("no usable answer leaves the card as it came and says so", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  renderCard(host,
    { term: "brazos", termLanguage: "es", meanings: lines("Arme"), meaningLanguage: "de", note: "alt" },
    { text: de, reader: "de", anki: null, improveNow: true, improve: async () => null });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(host.querySelector(".card-box").value, "brazos");
  assert.strictEqual(host.querySelector(".card-status").textContent, de.cardImproveNothing);
  assert.strictEqual(host.querySelector(".card-improve"), null, "no button to ask again");
});

test("a card that came in is made the moment it is shown, behind a plain preview, and is then the card", async () => {
  /* author 2026-11-19: no way back, no button to ask again. */
  const host = document.createElement("div");
  document.body.append(host);
  let asked = null;
  renderCard(host,
    { term: "brazos", termLanguage: "es", meanings: lines("Arme"), meaningLanguage: "de", note: "alt" },
    {
      text: de, reader: "de", anki: null, improveNow: true,
      improve: async (card) => { asked = card; return { term: "el brazo", meanings: lines("der Arm"), note: "neu" }; },
    });
  const sheet = host.querySelector(".card-sheet");
  const boxes = fieldsIn(host);
  /* While the model is asked: the word and meaning as they came, and the
     line saying the card is being made; the fields closed. */
  assert.ok(sheet.classList.contains("creating"));
  assert.strictEqual(sheet.querySelector(".card-preview-term").textContent, "brazos");
  assert.deepStrictEqual([...sheet.querySelectorAll(".card-preview-meaning")].map((p) => p.textContent), ["Arme"]);
  assert.strictEqual(sheet.querySelector(".card-preview-status").textContent, de.cardCreating);
  assert.strictEqual(de.cardCreating, "Lernkarte wird erstellt …", "worded so");
  assert.strictEqual(host.querySelector(".card-status").textContent, "");
  assert.ok(boxes.every((box) => box.readOnly));
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.strictEqual(asked.term, "brazos");
  assert.ok(!sheet.classList.contains("creating"));
  assert.deepStrictEqual(boxes.map((box) => box.value), ["el brazo", "der Arm", "neu"]);
  assert.strictEqual(host.querySelector(".card-improve"), null, "no way back and no second run");
});

test("where making a card that came in failed, it stands as it came, and says why", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  renderCard(host,
    { term: "brazos", termLanguage: "es", meanings: lines("Arme"), meaningLanguage: "de", note: "alt" },
    { text: de, reader: "de", anki: null, improveNow: true,
      improve: async () => { throw new Error("Keine Verbindung zum KI-Modell. Bitte versuche es noch einmal."); } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(!host.querySelector(".card-sheet").classList.contains("creating"));
  assert.strictEqual(host.querySelector(".card-box").value, "brazos");
  assert.match(host.querySelector(".card-status").textContent, /Keine Verbindung/);
  assert.ok(fieldsIn(host).every((box) => !box.readOnly), "the reader writes on");
});

test("a blank card has nothing to be made from, so nothing is asked, and it has no button", async () => {
  const host = document.createElement("div");
  let asked = 0;
  renderCard(host,
    { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es"], free: true },
    {
      text: de, reader: "de", anki: null, improveNow: true,
      improve: async () => { asked += 1; return null; },
    });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(asked, 0);
  assert.strictEqual(host.querySelector(".card-improve"), null);
});

test("without a model nothing is made and there is no button", () => {
  const host = document.createElement("div");
  renderCard(host, { term: "caja", termLanguage: "es", meanings: lines("Kasse"), meaningLanguage: "de" },
    { text: de, reader: "de", anki: null });
  assert.strictEqual(host.querySelector(".card-improve"), null);
});

test("without a model Apple writes the missing side, says so and what a model adds, and nothing else", async () => {
  /* author 2026-11-05: a new card without a model, with Apple. */
  const host = document.createElement("div");
  document.body.append(host);
  let asked = 0;
  const complete = async (card) => { asked += 1; return { ...card, meanings: lines("Besserwisser") }; };
  complete.by = "device";
  complete.ready = (card) => !!card.term && !card.meanings.length;
  renderCard(host,
    { term: "smart aleck", termLanguage: "en", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["en"], free: true },
    { text: de, reader: "de", anki: null, improveNow: true, improve: complete });
  assert.strictEqual(host.querySelector(".card-preview-status").textContent, de.cardCreating);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(asked, 1);
  assert.deepStrictEqual(fieldsIn(host).map((box) => box.value), ["smart aleck", "Besserwisser", ""]);
  assert.strictEqual(host.querySelector(".card-status").textContent,
    "Übersetzt von Apple (auf diesem Gerät). Verbinde in den Einstellungen ein KI-Modell für eine genauere Übersetzung, eine Erklärung und Beispielsätze.");
  assert.strictEqual(host.querySelector(".card-improve"), null, "made, for good");
  /* Both sides written: nothing left for Apple. */
  const full = document.createElement("div");
  renderCard(full, { term: "caja", termLanguage: "es", meanings: lines("Kasse"), meaningLanguage: "de" },
    { text: de, reader: "de", anki: null, improveNow: true, improve: complete });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(asked, 1, "not asked");
});

test("Apple translates the sentence a looked-up word brought, once, and writes a word as a dictionary does", async () => {
  /* author 2026-11-05: the card's sentence translated without a model too. */
  const { deviceCompleter } = await import("../../src/ui/card-improver.js");
  const asked = [];
  const backend = { running: async () => true, translate: async (from, to, text) => { asked.push(text); return text === "ranger" ? "Aufräumen" : "Du musst dein Zimmer aufräumen."; } };
  const card = { term: "ranger", termLanguage: "fr", meanings: lines(""), meaningLanguage: "de", note: "",
    context: { sentence: "Tu dois ranger ta chambre.", translation: "" } };
  const complete = deviceCompleter(card, { reader: "de", backend });
  assert.ok(complete.ready(card));
  const done = await complete(card);
  assert.strictEqual(said(done), "Aufräumen", "German keeps what Apple wrote: the pack cannot tell a noun");
  assert.deepStrictEqual(done.context, { sentence: "Tu dois ranger ta chambre.", translation: "Du musst dein Zimmer aufräumen." });
  /* Both sides written and the sentence translated: nothing left. */
  assert.ok(!complete.ready(done));
  const english = deviceCompleter({ ...card, meaningLanguage: "en" }, { reader: "de", backend: { ...backend, translate: async () => "To tidy up" } });
  assert.strictEqual(said(await english({ ...card, meaningLanguage: "en", note: "" })), "to tidy up");
});

test("Apple without the pack names it and where to load it, a pair it cannot do as the panel does", async () => {
  const { deviceCompleter } = await import("../../src/ui/card-improver.js");
  const backend = { translate: async () => "", pairStatus: async () => "supported", running: async () => true };
  const complete = deviceCompleter({ termLanguage: "en", meaningLanguage: "de" }, { reader: "de", backend });
  await assert.rejects(complete({ term: "smart aleck", termLanguage: "en", meanings: lines(""), meaningLanguage: "de" }),
    { message: de.packMissing("Englisch", "Deutsch") });
  /* A pair Apple cannot do: said as the reading's panel says it. */
  const never = deviceCompleter({ termLanguage: "en", meaningLanguage: "de" },
    { reader: "de", backend: { ...backend, pairStatus: async () => "unsupported" } });
  await assert.rejects(never({ term: "smart aleck", termLanguage: "en", meanings: lines(""), meaningLanguage: "de" }),
    { message: de.pairUnsupported("Englisch", "Deutsch") });
  /* Nothing known about the pair: the usual "nothing came". */
  const unknown = deviceCompleter({ termLanguage: "en", meaningLanguage: "de" },
    { reader: "de", backend: { ...backend, pairStatus: async () => "" } });
  assert.strictEqual(await unknown({ term: "smart aleck", termLanguage: "en", meanings: lines(""), meaningLanguage: "de" }), null);
});

test("a phone's reader who has a model and kept the text from it is not told to connect one", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const complete = async (card) => ({ ...card, meanings: lines("Besserwisser") });
  complete.by = "device";
  complete.declined = true;
  complete.ready = (card) => !!card.term && !card.meanings.length;
  renderCard(host,
    { term: "smart aleck", termLanguage: "en", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["en"], free: true },
    { text: de, reader: "de", anki: null, improveNow: true, improve: complete });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(host.querySelector(".card-status").textContent, de.byApple);
});

test("a blank card from the shortcut is still drawn, with its fields to fill in", () => {
  const blank = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es"], free: true };
  const { host, boxes } = show(blank, { improve: async () => null });
  assert.strictEqual(boxes.length, 3, "an empty card is a card to fill in");
  assert.deepStrictEqual(headings(host), ["Lernen · Spanisch", "Deutsch", de.cardNote, de.cardContext, de.cardExamples, de.cardHook], "one language to choose from is no choice");
});

test("an ordinary card that is not free stays undrawn when it is empty", () => {
  const { boxes } = show({ ...CARD, term: "" });
  assert.strictEqual(boxes.length, 0);
});

test("the word side's language is chosen in its heading, and the card takes the choice", async () => {
  const card = { term: "", termLanguage: "en", meanings: lines("Hund"), meaningLanguage: "de", note: "", choices: ["en", "es"], free: true };
  const remembered = [];
  const { host } = show(card, { onLanguage: (code) => remembered.push(code) });
  const choice = host.querySelector(".card-field-head .language-choice select");
  assert.ok(choice, "a choice stands where the language name stood");
  assert.strictEqual(host.querySelector(".card-field-head .language-name").textContent, "Englisch");
  assert.strictEqual(choice.getAttribute("aria-label"), labels("de").cardLanguage);
  assert.deepStrictEqual([...choice.options].map((o) => o.textContent), ["Englisch", "Spanisch"]);
  assert.strictEqual(choice.value, "en");
  choice.value = "es";
  choice.dispatchEvent(new window.Event("change"));
  assert.strictEqual(host.querySelector(".card-field-head .language-name").textContent, "Spanisch", "the name follows the choice");
  assert.deepStrictEqual(remembered, ["es"], "the choice is handed on, to be remembered for the next blank card");
  assert.strictEqual(card.termLanguage, "es", "what fills a field reads the card's language as shown");
});

test("the word side's list sets the reader's languages apart, then those with a pack, then the ones not optimised", () => {
  const card = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "",
    choices: ["en", "es", "fr", "it", "nl"], ownChoices: ["en", "es"], free: true };
  const { host } = show(card);
  const choice = host.querySelector(".card-field-head .language-choice select");
  const items = [...choice.children].map((node) => (node.tagName === "HR" ? "—" : node.textContent));
  assert.deepStrictEqual(items, ["Englisch", "Spanisch", "—", "Französisch", "Italienisch", "—", labels("de").languagesOther, "Niederländisch"]);
  assert.strictEqual(choice.value, "es");
});

test("a card whose language is still being found shows the preview, and is not improved yet", async () => {
  const host = document.createElement("div");
  let asked = 0;
  renderCard(host,
    { term: "correr", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es"], free: true, detecting: true },
    {
      text: de, reader: "de", anki: null, improveNow: true,
      improve: async () => { asked += 1; return null; },
    });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(asked, 0);
  assert.ok(host.querySelector(".card-sheet").classList.contains("creating"));
  assert.strictEqual(host.querySelector(".card-preview-term").textContent, "correr", "the text stands already");
  assert.ok(fieldsIn(host).every((box) => box.readOnly));
});

/* Saying the word aloud is the reading's and the vocabulary's, not a card
   being written (author 2026-11-16). */
test("a card being written has no loudspeaker", () => {
  const { host } = show(CARD, { speak: () => {}, canSpeak: () => true });
  assert.strictEqual(host.querySelectorAll("button[data-icon='speak']").length, 0);
});

/* The caret goes to the word on a computer, selected; on a phone neither
   (author 2026-11-10: a selection there is handles and a menu, a caret
   means the keyboard, and the card is mostly written by improving it). */
test("the word is selected on a computer and not on a phone", () => {
  const mac = show().boxes[0];
  assert.strictEqual(document.activeElement, mac);
  assert.deepStrictEqual([mac.selectionStart, mac.selectionEnd], [0, mac.value.length]);
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    document.activeElement?.blur();
    const phone = show().boxes[0];
    assert.notStrictEqual(document.activeElement, phone, "no caret, so no keyboard");
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

/* Tab goes from field to field, past the buttons in their headings, and
   round; Shift-Tab back. */
test("Tab goes to the next field and Shift-Tab to the one before", () => {
  const { boxes } = show();
  const press = (node, shiftKey = false) => {
    const event = new window.KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
    node.dispatchEvent(event);
    return event.defaultPrevented;
  };
  boxes[0].focus();
  assert.ok(press(boxes[0]));
  assert.strictEqual(document.activeElement, boxes[1]);
  press(boxes[1]);
  assert.strictEqual(document.activeElement, boxes[2]);
  press(boxes[2]);
  assert.strictEqual(document.activeElement, boxes[0], "round to the word");
  press(boxes[0], true);
  assert.strictEqual(document.activeElement, boxes[2]);
});

test("the ways out stand side by side across the card, each with its symbol", () => {
  const { host } = show(CARD, { anki: { ...CONFIGURED, add: async () => ({ kind: "saved" }), start: async () => true } });
  const feet = [...host.querySelectorAll(".card-actions.button-row > .row-button")];
  assert.deepStrictEqual(feet.map((node) => node.textContent), [de.cardToAnki]);
  assert.deepStrictEqual(feet.map((node) => node.dataset.icon), ["anki"]);
  assert.ok(feet.every((node) => node.querySelector("svg")));
});

test("keeping the card and sending it to Anki wait for the word and its meaning", () => {
  const anki = { enabled: true, configured: true, fields: { note: "Back" } };
  const { host, boxes } = show({ ...CARD, term: "", meanings: lines(""), free: true }, { anki, learn: { save: async () => "new" } });
  const feet = () => [...host.querySelectorAll(".card-actions > button")];
  const type = (box, value) => {
    box.value = value;
    box.dispatchEvent(new window.Event("input"));
  };
  assert.strictEqual(feet().length, 2);
  assert.ok(feet().every((node) => node.disabled), "nothing to keep or to file yet");
  type(boxes[0], "andar");
  assert.ok(feet().every((node) => node.disabled), "the front alone is half a card");
  type(boxes[1], "gehen");
  assert.ok(feet().every((node) => !node.disabled));
  type(boxes[1], " ");
  assert.ok(feet().every((node) => node.disabled), "blanks are nothing");
  type(boxes[1], "gehen");
  type(boxes[0], "");
  assert.ok(feet().every((node) => node.disabled), "nor the back alone");
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const leave = (box) => box.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
const blur = (box) => { box.dispatchEvent(new window.FocusEvent("blur")); leave(box); };
/* A field's arrow, pressed while the caret is in the field. */
const arrow = (host, box) => { box.focus(); host.querySelector(".card-go").click(); };
const typeInto = (box, value) => { box.value = value; box.dispatchEvent(new window.Event("input", { bubbles: true })); };

test("the word's arrow fills its meanings, each with its note, a meaning's the word, and leaving a field fills nothing", async () => {
  /* author 2026-11-19: in the improve button's place. */
  const asked = [];
  const fill = async (request) => {
    asked.push(request);
    return request.kind === "meanings" ? [{ text: "der Arm", note: "" }, { text: "die Armlehne", note: "Möbel" }] : "el brazo";
  };
  const blank = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es"], free: true };
  const { host } = show(blank, { fill });
  const term = host.querySelector(".card-noted > .card-box");
  term.focus();
  typeInto(term, "brazo");
  term.blur();
  await settle();
  assert.deepStrictEqual(asked, [], "nothing without a button (author 2026-11-19)");
  arrow(host, term);
  const first = host.querySelector(".card-meaning");
  assert.strictEqual(first.placeholder, de.cardFilling, "the field says it is being written");
  await settle();
  assert.deepStrictEqual(asked, [{ kind: "meanings", to: "meaning", text: "brazo" }]);
  assert.deepStrictEqual([...host.querySelectorAll(".card-meaning")].map((box) => box.value), ["der Arm", "die Armlehne"]);
  assert.strictEqual(host.querySelectorAll(".card-list .card-aside")[1].value, "Möbel");

  const other = show(blank, { fill });
  const meaning = other.host.querySelector(".card-meaning");
  typeInto(meaning, "Arm");
  arrow(other.host, meaning);
  await settle();
  assert.deepStrictEqual(asked.at(-2), { kind: "word", to: "term", text: "Arm" });
  assert.strictEqual(other.host.querySelector(".card-noted > .card-box").value, "el brazo");
  /* And the word's further meanings beside it, none the card holds (author 2026-11-19);
     the meaning written comes back with its article, as the others have theirs. */
  assert.deepStrictEqual(asked.at(-1), { kind: "meanings", to: "meaning", text: "el brazo", own: ["Arm"] });
  await settle();
  assert.deepStrictEqual([...other.host.querySelectorAll(".card-meaning")].map((box) => box.value), ["der Arm", "die Armlehne"]);
  assert.strictEqual(other.host.querySelectorAll(".card-list .card-aside")[1].value, "Möbel");
});

test("what the reader writes while a field is being filled is not overwritten, and a fault is said", async () => {
  let answer;
  const fill = () => new Promise((resolve) => { answer = resolve; });
  const blank = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es"], free: true };
  const { host } = show(blank, { fill });
  const term = host.querySelector(".card-noted > .card-box");
  typeInto(term, "brazo");
  arrow(host, term);
  typeInto(host.querySelector(".card-meaning"), "Arm");
  await settle();
  answer(["der Arm"]);
  await settle();
  assert.strictEqual(host.querySelector(".card-meaning").value, "Arm");

  const failing = show(blank, { fill: async () => { throw new Error("Keine Verbindung zum KI-Modell. Bitte versuche es noch einmal."); } });
  const word = failing.host.querySelector(".card-noted > .card-box");
  typeInto(word, "brazo");
  arrow(failing.host, word);
  await settle();
  await settle();
  assert.match(failing.host.querySelector(".card-status").textContent, /Keine Verbindung/);
  assert.strictEqual(failing.host.querySelector(".card-meaning").placeholder, de.vocabularyMeaning, "the field is the reader's again");
});

test("a sentence and an example are translated either way, from whichever half is written", async () => {
  /* author 2026-11-19: examples both ways. */
  const asked = [];
  const fill = async (request) => { asked.push(request); return request.to === "meaning" ? "Ich habe mir den Arm gebrochen." : "Me rompí el brazo."; };
  const { host } = show({ ...CARD }, { fill });
  host.querySelector(".card-context .card-add").click();
  const [sentence, translation] = host.querySelectorAll(".card-context .card-box");
  typeInto(sentence, "Me rompí el brazo.");
  arrow(host, sentence);
  await settle();
  assert.strictEqual(translation.value, "Ich habe mir den Arm gebrochen.");
  host.querySelector(".card-examples .card-add").click();
  const [example, itsTranslation] = host.querySelectorAll(".card-examples .card-box");
  typeInto(itsTranslation, "Ich habe mir den Arm gebrochen.");
  arrow(host, itsTranslation);
  await settle();
  assert.strictEqual(example.value, "Me rompí el brazo.");
  assert.deepStrictEqual(asked.map((one) => [one.kind, one.to]), [["sentence", "meaning"], ["sentence", "term"]]);
});

test("a card joined to a kept word brings a translation-only example, once", async () => {
  const { joinedCard } = await import("../../src/memory.js");
  const one = { text: "", translation: "Wir laufen viel." };
  const first = joinedCard({ meanings: lines("gehen"), note: "" }, { meanings: lines("gehen"), examples: [one] }).card;
  assert.deepStrictEqual(first.examples, [one]);
  assert.deepStrictEqual(joinedCard(first, { meanings: lines("gehen"), examples: [one] }).card.examples, [one]);
});

test("an example with only its translation is saved with that translation alone", async () => {
  const { cardForm } = await import("../../src/ui/card-form.js");
  const form = cardForm({ termLanguage: "es", meaningLanguage: "de" }, { term: "andar", meanings: ["gehen"], note: "", examples: [{ text: "", translation: "Wir laufen viel." }] }, { text: de, reader: "de" });
  document.body.append(form.node);
  assert.deepStrictEqual(form.values().examples, [{ text: "", translation: "Wir laufen viel." }]);
  form.node.remove();
});

test("a field's arrow writes its other side anew, over what stands there, and leaving a field only fills an empty one", async () => {
  /* author 2026-11-19: an arrow in the field in place of translating again on leaving. */
  const asked = [];
  const fill = async (request) => {
    asked.push([request.kind, request.text]);
    if (request.kind === "meanings") return ["das Bein"];
    if (request.kind === "word") return "la pierna";
    return request.to === "meaning" ? "Ich habe mir das Bein gebrochen." : "Me rompí la pierna.";
  };
  const suggest = { example: async () => ({ text: "Me rompí el brazo.", translation: "Ich habe mir den Arm gebrochen." }) };
  const { host } = show({ ...CARD }, { fill, suggest });
  host.querySelector(".card-examples .card-add").click();
  await settle();
  const [example, translation] = host.querySelectorAll(".card-examples .card-box");
  const go = host.querySelector(".card-go");
  assert.strictEqual(document.activeElement, example, "a suggestion gives its field the caret, and the arrow with it");
  assert.ok(!go.hidden);
  example.blur();
  assert.ok(go.hidden, "no arrow while no field has the caret");
  example.focus();
  assert.ok(!go.hidden);
  assert.ok(example.closest(".card-example").contains(go), "in the field's own corner");
  typeInto(example, "Me rompí la pierna.");
  example.blur();
  await settle();
  assert.strictEqual(translation.value, "Ich habe mir den Arm gebrochen.", "leaving rewrites nothing");
  assert.deepStrictEqual(asked, []);
  example.focus();
  go.click();
  assert.notStrictEqual(host.ownerDocument.activeElement, example, "the field is left");
  assert.ok(go.hidden);
  await settle();
  assert.strictEqual(translation.value, "Ich habe mir das Bein gebrochen.");
  /* Either way, and from the word and a meaning too. */
  translation.focus();
  go.click();
  await settle();
  assert.strictEqual(example.value, "Me rompí la pierna.");
  const term = host.querySelector(".card-noted > .card-box");
  term.focus();
  assert.ok(term.parentElement.contains(go));
  go.click();
  await settle();
  assert.deepStrictEqual([...host.querySelectorAll(".card-meaning")].map((box) => box.value), ["das Bein"], "every meaning written anew");
  const meaning = host.querySelector(".card-meaning");
  meaning.focus();
  go.click();
  await settle();
  assert.strictEqual(term.value, "la pierna");
  /* Notes have nothing to be translated into; an empty field's arrow is faded. */
  host.querySelector(".card-context .card-add")?.click();
  const sentence = host.querySelector(".card-context .card-sentence");
  sentence.value = "";
  sentence.focus();
  assert.ok(go.disabled);
  assert.deepStrictEqual(asked.map(([kind]) => kind), ["sentence", "sentence", "meanings", "word", "meanings"]);
});

test("a word in the meaning's language is said under it, swapped on its link, and nothing is filled from it", async () => {
  const filled = [];
  const blank = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es", "fr"], free: true };
  const check = async (sides) => (sides.term === "Hund" ? { side: "word", language: "de", swap: true } : sides.term === "chien" ? { side: "word", language: "fr", swap: false } : null);
  const { host } = show(blank, { check, fill: async (request) => { filled.push(request); return request.kind === "word" ? "el perro" : ["der Hund"]; } });
  const term = host.querySelector(".card-noted > .card-box");
  const slip = host.querySelector(".card-slip");
  typeInto(term, "Hund");
  blur(term);
  await settle();
  assert.ok(!slip.hidden);
  assert.match(slip.textContent, /Das Wort sieht nach Deutsch aus\./);
  assert.deepStrictEqual(filled, [], "nothing filled from a word in the wrong language");
  slip.querySelector("button").click();
  assert.strictEqual(host.querySelector(".card-meaning").value, "Hund");
  assert.strictEqual(term.value, "");
  assert.ok(slip.hidden);
  /* A word in another language the card offers: chosen on its link. */
  typeInto(term, "chien");
  blur(term);
  await settle();
  assert.match(slip.textContent, /Französisch wählen/);
  slip.querySelector("button").click();
  assert.strictEqual(blank.termLanguage, "fr");
});

test("a word's arrow on a word in another language translates nothing, says so, and once swapped writes the word from it", async () => {
  /* author 2026-11-23: "Wahnsinn" on the Spanish side. */
  const filled = [];
  const blank = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es"], free: true };
  const check = async (sides) => (sides.term === "Wahnsinn" ? { side: "word", language: "de", swap: !sides.meaning } : null);
  const bases = [];
  const { host } = show(blank, { check, fill: async (request) => { filled.push(request); return request.kind === "word" ? "la locura" : ["der Wahnsinn"]; },
                                 learn: { save: async () => "new", findBase: async (language, word) => { bases.push(word); return ""; } } });
  const term = host.querySelector(".card-noted > .card-box");
  const slip = host.querySelector(".card-slip");
  typeInto(term, "Wahnsinn");
  arrow(host, term);
  await settle();
  await settle();
  assert.deepStrictEqual(filled, [], "nothing translated from it");
  await new Promise((resolve) => setTimeout(resolve, 1600));
  assert.deepStrictEqual(bases, [], "nor its base form asked");
  assert.ok(!slip.hidden);
  assert.match(slip.textContent, /Das Wort sieht nach Deutsch aus\./);
  assert.ok(slip.querySelector(".card-notice-line > svg"), "with the globe");
  slip.querySelector("button").click();
  await settle();
  await settle();
  /* Swapped to the meaning's side, with its article once the word's meanings came. */
  assert.strictEqual(host.querySelector(".card-meaning").value, "der Wahnsinn");
  assert.deepStrictEqual(filled[0], { kind: "word", to: "term", text: "Wahnsinn" }, "what the arrow was pressed for");
  assert.strictEqual(term.value, "la locura");
});

test("a line from the arrow about another language has a link that translates anyway: the dictionaries may be wrong", async () => {
  const filled = [];
  const blank = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es"], free: true };
  const check = async (sides) => (sides.term === "chiste" ? { side: "word", language: "de", swap: !sides.meaning } : null);
  const { host } = show(blank, { check, fill: async (request) => { filled.push(request.text); return ["der Witz"]; } });
  const term = host.querySelector(".card-noted > .card-box");
  typeInto(term, "chiste");
  arrow(host, term);
  await settle();
  await settle();
  assert.deepStrictEqual(filled, []);
  const anyway = [...host.querySelectorAll(".card-slip button")].find((one) => one.textContent === de.cardSlipAnyway);
  assert.ok(anyway);
  anyway.click();
  await settle();
  await settle();
  assert.deepStrictEqual(filled, ["chiste"]);
  assert.ok(host.querySelector(".card-slip").hidden);
});

test("what fills a field: Apple's translation without a model, a word as a dictionary writes it, and nobody on Windows", async () => {
  const { fillerFor } = await import("../../src/ui/card-improver.js");
  const asked = [];
  const backend = { running: async () => true, translate: async (from, to, text) => { asked.push([from, to, text]); return text === "Me rompí el brazo." ? "Ich habe mir den Arm gebrochen." : "To tidy up"; } };
  const card = { termLanguage: "en", meaningLanguage: "de" };
  const fill = fillerFor({ endpoint: "", languages: ["de", "en"] }, card, { backend });
  assert.deepStrictEqual(await fill({ kind: "word", to: "term", text: "aufräumen" }), "to tidy up");
  assert.deepStrictEqual(asked[0], ["de", "en", "aufräumen"]);
  const spanish = fillerFor({ endpoint: "", languages: ["de", "es"] }, { termLanguage: "es", meaningLanguage: "de" }, { backend });
  assert.strictEqual(await spanish({ kind: "sentence", to: "meaning", text: "Me rompí el brazo." }), "Ich habe mir den Arm gebrochen.");
  globalThis.TRIGLOSA_SYSTEM = "windows";
  try {
    assert.strictEqual(fillerFor({ endpoint: "", languages: ["de", "en"] }, card), null);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

/* ⌘/Ctrl+Enter where the caret is, as the reader presses it. */
const commandEnter = () => (document.activeElement || document.body).dispatchEvent(
  new window.KeyboardEvent("keydown", { key: "Enter", metaKey: true, bubbles: true, cancelable: true }));

test("⌘/Ctrl+Enter fills every empty field from its neighbour at once, and in a field does its arrow's work", async () => {
  const asked = [];
  const host = document.createElement("div");
  document.body.append(host);
  renderCard(host, { ...CARD, term: "", meanings: lines(""), free: true, choices: ["es"] }, {
    text: de, reader: "de", anki: null,
    fill: async (request) => { asked.push(request.kind); return ["der Arm"]; },
  });
  commandEnter();
  await settle();
  assert.deepStrictEqual(asked, [], "nothing written, nothing to fill from");
  host.querySelector(".card-noted > .card-box").value = "brazo";
  commandEnter();
  await settle();
  assert.deepStrictEqual(asked, ["meanings"]);
  assert.strictEqual(host.querySelector(".card-meaning").value, "der Arm");
  /* In a field with an arrow, the arrow's work: written over. */
  const term = host.querySelector(".card-noted > .card-box");
  term.value = "pierna";
  term.focus();
  commandEnter();
  await settle();
  assert.deepStrictEqual(asked, ["meanings", "meanings"]);
  assert.notStrictEqual(document.activeElement, term);
});

test("without a model a card that came in is made by Apple on a computer and a phone, and by nobody on Windows", async () => {
  const { improverFor } = await import("../../src/ui/card-improver.js");
  const card = { term: "smart aleck", termLanguage: "en", meanings: lines(""), meaningLanguage: "de" };
  const settings = { endpoint: "", languages: ["de", "en"], levels: {} };
  const mac = await improverFor(settings, card);
  assert.strictEqual(mac.by, "device");
  assert.ok(mac.ready(card));
  assert.ok(!mac.ready({ ...card, meanings: lines("Besserwisser") }), "both sides written");
  assert.ok(mac.ready({ ...card, term: "", meanings: lines("Besserwisser") }), "the word for a meaning");
  assert.strictEqual(await improverFor(settings, { ...card, meaningLanguage: "en" }), null, "one language on both sides");
  assert.ok(!mac.declined, "no model to connect: the note says to connect one");
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const kept = await improverFor({ ...settings, endpoint: "https://openrouter.ai/api/v1", modelConsent: { host: "openrouter.ai", allowed: false } }, card);
    assert.strictEqual(kept.by, "device", "a phone whose reader kept the text from the model");
    assert.ok(kept.declined);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
  globalThis.TRIGLOSA_SYSTEM = "windows";
  try {
    assert.strictEqual(await improverFor(settings, card), null);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("the ways out take a press without the field losing its focus first, so a hint drawn on blur cannot move them from under it", async () => {
  const saved = [];
  const learn = { save: async (card, parts) => saved.push([card, parts]), doneAfter: 0 };
  const anki = { enabled: true, configured: true, fields: { term: "Front", meaning: "Back", note: "Note" }, add: async () => ({ kind: "saved" }) };
  const { host, boxes } = show(CARD, { learn, anki });
  boxes[1].focus();
  for (const button of host.querySelectorAll(".card-actions .row-button")) {
    const down = new host.ownerDocument.defaultView.MouseEvent("mousedown", { bubbles: true, cancelable: true });
    button.dispatchEvent(down);
    assert.ok(down.defaultPrevented, `${button.textContent}: the press leaves the field its focus`);
  }
  assert.strictEqual(host.ownerDocument.activeElement, boxes[1]);
  host.querySelector(".card-actions .row-button").click();
  assert.notStrictEqual(host.ownerDocument.activeElement, boxes[1], "the click leaves the field, so what is asked on leaving is asked");
});

test("a card goes into Triglosa's vocabulary on its first button, as the fields now read, and the window closes", async () => {
  const saved = [];
  let closed = 0;
  const learn = { save: async (card, parts) => saved.push([card, parts]), done: () => closed++, doneAfter: 0 };
  const anki = { enabled: true, configured: true, fields: { term: "Front", meaning: "Back", note: "Note" }, add: async () => ({ kind: "saved" }) };
  const { host, boxes } = show(CARD, { learn, anki });
  /* Two ways out, each saying where the card goes. */
  assert.deepStrictEqual([...host.querySelectorAll(".card-actions .row-button")].map((node) => node.textContent), [de.cardLearn, de.cardToAnki]);
  const button = host.querySelector(".card-actions .row-button");
  assert.strictEqual(button.dataset.icon, "vocabulary");
  boxes[1].value = "gehen";
  button.click();
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(said(saved[0][0]), "gehen");
  assert.strictEqual(saved[0][0].termLanguage, "es");
  assert.deepStrictEqual(saved[0][1], { term: "andar", meanings: bare("gehen"), note: CARD.note, context: null, examples: [] });
  assert.ok(host.querySelector(".card-status").textContent.startsWith(de.cardLearned));
  assert.ok(host.querySelector(".card-status > .foot-note"));
  assert.strictEqual(closed, 1);
  /* A card without both sides is nothing to learn. */
  const half = show({ ...CARD, meanings: lines("") }, { learn });
  assert.ok(half.host.querySelector(".row-button[data-icon='vocabulary']").disabled);
});

test("how the word is learned is chosen on the card, the preset first, off keeping it unlearned, said not to reach Anki", async () => {
  const saved = [];
  const sent = [];
  const learn = { save: async (card, parts) => saved.push(parts), done: () => {}, doneAfter: 0, direction: "both" };
  const anki = { enabled: true, configured: true, fields: { term: "Front", meaning: "Back", note: "Note" }, add: async (card) => { sent.push(card); return { kind: "saved" }; } };
  const { host } = show(CARD, { learn, anki });
  const choice = host.querySelector(".card-direction select");
  assert.strictEqual(host.querySelector(".card-direction .name").textContent, de.wordDirection);
  assert.deepStrictEqual([...choice.options].map((one) => one.textContent), [de.directionBoth, de.directionOnly("Spanisch", "Deutsch"), de.directionOnly("Deutsch", "Spanisch"), de.directionOff]);
  assert.strictEqual(choice.value, "both");
  assert.deepStrictEqual([...host.querySelectorAll(".card-direction .hint")].map((one) => one.textContent), [de.cardDirectionAnki]);
  host.querySelector(".row-button[data-icon='vocabulary']").click();
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(saved[0].direction, undefined, "the preset is not written down");
  assert.strictEqual(saved[0].learn, undefined);
  choice.value = "produce";
  host.querySelector(".row-button[data-icon='vocabulary']").click();
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(saved[1].direction, "produce");
  choice.value = "off";
  host.querySelector(".row-button[data-icon='vocabulary']").click();
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(saved[2].learn, false);
  assert.strictEqual(saved[2].direction, undefined);
  host.querySelector(".row-button[data-icon='anki']").click();
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(sent[0].suspended, undefined, "Anki takes the card as ever");
  /* A preset of off starts there. */
  assert.strictEqual(show(CARD, { learn: { ...learn, direction: "off" } }).host.querySelector(".card-direction select").value, "off");
  /* Without Anki, no word about it. */
  assert.ok(!show(CARD, { learn }).host.querySelector(".card-direction .hint"));
});

test("a card is shown in its parts: each meaning a field, the text's sentence apart, each example a pair", async () => {
  const context = { sentence: "Ayer anduvo por el parque.", translation: "Gestern ging er durch den Park." };
  const card = { ...CARD, meanings: lines("gehen;\nlaufen"), context,
    note: "anduvo — 3. Person · Indefinido", examples: [{ text: "Andamos mucho.", translation: "Wir laufen viel." }] };
  const saved = [];
  const { host } = show(card, { learn: { save: async (fields, parts) => saved.push([fields, parts]) } });
  assert.deepStrictEqual(headings(host), ["Lernen · Spanisch", "Deutsch", de.cardNote, de.cardContext, de.cardExamples, de.cardHook]);
  const values = () => fieldsIn(host).map((box) => box.value);
  assert.deepStrictEqual(values(), ["andar", "gehen", "laufen", "anduvo — 3. Person · Indefinido",
    context.sentence, context.translation, "Andamos mucho.", "Wir laufen viel."]);
  /* A plus adds a meaning and an example; one left empty is gone again. */
  host.querySelector(`button[aria-label="${de.cardAddMeaning}"]`).click();
  host.querySelector(`button[aria-label="${de.cardAddExample}"]`).click();
  assert.strictEqual(values().length, 11);
  const added = host.querySelectorAll(".card-field:nth-child(2) .card-box")[2];
  added.value = "wandern";
  added.dispatchEvent(new window.Event("input"));
  const [, second] = host.querySelectorAll(".card-examples .card-example");
  second.querySelector(".card-box").focus();
  second.querySelector(".card-box").blur();
  second.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(host.querySelectorAll(".card-examples .card-example").length, 1);
  host.querySelector(".row-button[data-icon='vocabulary']").click();
  await new Promise((done) => setTimeout(done, 5));
  const [fields, parts] = saved[0];
  assert.deepStrictEqual(parts.meanings, bare("gehen", "laufen", "wandern"));
  assert.deepStrictEqual(parts.context, context);
  assert.deepStrictEqual(parts.examples, [{ text: "Andamos mucho.", translation: "Wir laufen viel." }]);
  /* What Anki takes: the three fields those parts make. */
  assert.strictEqual(ankiFields(fields).meaning, "gehen\nlaufen\nwandern");
  assert.ok(ankiFields(fields).note.startsWith("anduvo —"));
  assert.ok(ankiFields(fields).note.includes("\n\nAyer anduvo por el parque.\n→ Gestern ging er durch den Park."));
});

test("two meanings or two examples swap on a button left of the plus, shown only while there are two", async () => {
  const saved = [];
  const learn = { save: async (card, parts) => saved.push(parts), done: () => {}, doneAfter: 0 };
  const { host } = show({ ...CARD, meanings: lines("gehen;\nlaufen") }, { learn });
  const head = host.querySelectorAll(".card-field-head")[1];
  const swap = head.querySelector(".card-swap");
  await new Promise((done) => setTimeout(done, 0));
  assert.ok(!swap.hidden);
  assert.ok(swap.compareDocumentPosition(head.querySelector(".card-add")) & window.Node.DOCUMENT_POSITION_FOLLOWING, "left of the plus");
  swap.click();
  host.querySelector(".row-button[data-icon='vocabulary']").click();
  await new Promise((done) => setTimeout(done, 5));
  assert.deepStrictEqual(saved[0].meanings, bare("laufen", "gehen"));
  head.querySelector(".card-add").click();
  await new Promise((done) => setTimeout(done, 0));
  assert.ok(swap.hidden, "not with three");
  const one = show(CARD, { learn }).host.querySelectorAll(".card-field-head")[1].querySelector(".card-swap");
  await new Promise((done) => setTimeout(done, 0));
  assert.ok(one.hidden, "nor with one");
});

test("a word typed on a blank card is asked about with the meanings its arrow fills, not before them", async () => {
  /* author 2026-11-19: "guanches" was "guanche", then "el/la guanche". */
  const asked = [];
  const findBase = async (language, word, sides) => { asked.push([word, sides.meaning]); return sides.meaning ? "el/la guanche" : "guanche"; };
  const learn = { save: async () => "new", done: () => {}, doneAfter: 0, findBase };
  const fill = (request) => new Promise((done) => setTimeout(() => done(request.kind === "meanings" ? ["der Guanche"] : ""), 20));
  const blank = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", free: true };
  const { host } = show(blank, { learn, fill });
  const term = host.querySelector(".card-noted > .card-box");
  term.focus();
  typeInto(term, "guanches");
  arrow(host, term);
  await new Promise((done) => setTimeout(done, 60));
  assert.deepStrictEqual(asked, [], "not while the meanings are on their way");
  await new Promise((done) => setTimeout(done, 1600));
  assert.deepStrictEqual(asked, [["guanches", "der Guanche"]]);
});

test("the base form is asked with the card's meanings, and again once the reader changes them", async () => {
  const asked = [];
  const findBase = async (language, word, sides) => { asked.push([word, sides.meaning, sides.meaningLanguage]); return ""; };
  const learn = { save: async () => "new", done: () => {}, doneAfter: 0, findBase };
  const { host } = show({ ...CARD, term: "ingenua", meanings: lines("naiv (Person)") }, { learn });
  await new Promise((done) => setTimeout(done, 5));
  assert.deepStrictEqual(asked[0], ["ingenua", "naiv", "de"]);
  const box = host.querySelector(".card-meaning");
  box.value = "der Naive";
  box.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(asked.length, 1, "not while typing goes on");
  box.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
  await new Promise((done) => setTimeout(done, 5));
  assert.deepStrictEqual(asked[1], ["ingenua", "der Naive", "de"]);
});

test("the base form's line stands where a person's word names only one of its two forms", async () => {
  const findBase = async (language, word) => ({ "el profesor": "el profesor / la profesora", "el/la estudiante": "el/la estudiante", estudiante: "el/la estudiante", "la casa": "la casa", casa: "la casa", gato: "el gato" }[word.trim()] || "");
  const learn = { save: async () => "new", done: () => {}, doneAfter: 0, findBase };
  const line = async (term) => {
    const { host } = show({ ...CARD, term }, { learn });
    await new Promise((done) => setTimeout(done, 5));
    return !host.querySelector(".card-base").hidden;
  };
  assert.ok(await line("el profesor"), "one form of two");
  assert.ok(await line("estudiante"), "one word for both, without its articles");
  assert.ok(!(await line("el/la estudiante")), "both there");
  assert.ok(!(await line("la casa")), "its base form");
  assert.ok(await line("gato"), "a noun without its article");
  assert.ok(await line("casa"), "a noun without its article");
});

test("a base form taken writes the meanings anew, but not where only its article came", async () => {
  /* author 2026-11-23: the meanings of another form may be wrong for it. */
  const findBase = async (language, word) => ({ sucias: "sucio", gato: "el gato" }[word.trim()] || "");
  const take = async (term, meaning) => {
    const asked = [];
    const fill = async (request) => { asked.push(request); return ["schmutzig"]; };
    const learn = { save: async () => "new", done: () => {}, doneAfter: 0, findBase };
    const { host } = show({ ...CARD, term, meanings: lines(meaning), note: "", context: { sentence: `Las manos ${term}.`, translation: "" } }, { learn, fill });
    await new Promise((done) => setTimeout(done, 5));
    host.querySelector(".card-base-take").dispatchEvent(new window.MouseEvent("click"));
    await settle();
    return { asked, meanings: [...host.querySelectorAll(".card-meaning")].map((box) => box.value) };
  };
  const dirty = await take("sucias", "schmutzige");
  assert.deepStrictEqual(dirty.asked, [{ kind: "meanings", to: "meaning", text: "sucio", sentence: "Las manos sucias." }]);
  assert.deepStrictEqual(dirty.meanings, ["schmutzig"]);
  const cat = await take("gato", "Katze");
  assert.deepStrictEqual(cat.asked, [], "the same word with its article");
  assert.deepStrictEqual(cat.meanings, ["Katze"]);
});

/* ---- the card in parts (card-form.js) ---- */

test("a part with nothing in it is its heading and a plus", () => {
  const { host } = show({ ...CARD, note: "" });
  const notes = host.querySelector(".card-notes");
  assert.ok(notes.classList.contains("empty"));
  notes.querySelector(".card-add").dispatchEvent(new window.MouseEvent("click"));
  assert.ok(!notes.classList.contains("empty"));
});

test("a meaning goes by its cross, but never the last one", () => {
  const { host } = show({ ...CARD, meanings: lines("gehen;\nlaufen") });
  const items = () => [...host.querySelectorAll(".card-form > .card-field:nth-child(2) .card-item")];
  assert.strictEqual(items().length, 2);
  items()[1].querySelector(".card-remove").dispatchEvent(new window.MouseEvent("click"));
  assert.strictEqual(items().length, 1);
  items()[0].querySelector(".card-remove").dispatchEvent(new window.MouseEvent("click"));
  assert.strictEqual(items().length, 1, "a card keeps a meaning");
});

test("a plus asks the model for a meaning and an example, the field waiting for it", async () => {
  const asked = [];
  const { host } = show({ ...CARD, note: "" }, {
    suggest: {
      meaning: async (parts) => { asked.push(["meaning", parts.meanings]); return "schreiten"; },
      example: async () => ({ text: "Anduvo mucho.", translation: "Er ging viel." }),
    },
  });
  const [, meaningHead] = host.querySelectorAll(".card-field-head");
  meaningHead.querySelector(".card-add").dispatchEvent(new window.MouseEvent("click"));
  const waiting = host.querySelector(".card-box.suggesting");
  assert.ok(waiting && !waiting.readOnly, "the reader's to write in while the model writes");
  await new Promise((resolve) => setTimeout(resolve, 0));
  const meanings = [...host.querySelectorAll(".card-form > .card-field:nth-child(2) .card-box")].map((box) => box.value);
  assert.deepStrictEqual(meanings, ["gehen, laufen", "schreiten"]);
  assert.deepStrictEqual(asked, [["meaning", bare("gehen, laufen")]]);
  host.querySelector(".card-examples .card-add").dispatchEvent(new window.MouseEvent("click"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepStrictEqual([...host.querySelectorAll(".card-examples .card-box")].map((box) => box.value), ["Anduvo mucho.", "Er ging viel."]);
});

/* author 2026-11-30: a further meaning takes seconds with thinking. */
test("a meaning typed while the model suggests one stays, and what came is dropped", async () => {
  let answer;
  const { host } = show({ ...CARD, note: "" }, {
    suggest: { meaning: () => new Promise((resolve) => { answer = resolve; }) },
  });
  const [, meaningHead] = host.querySelectorAll(".card-field-head");
  meaningHead.querySelector(".card-add").dispatchEvent(new window.MouseEvent("click"));
  const box = host.querySelector(".card-box.suggesting");
  assert.strictEqual(document.activeElement, box, "the caret in it at once");
  box.value = "wandern";
  box.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.ok(!box.classList.contains("suggesting"), "no longer looks as if waiting");
  await new Promise((resolve) => setTimeout(resolve, 0));
  answer("schreiten");
  await new Promise((resolve) => setTimeout(resolve, 0));
  const meanings = [...host.querySelectorAll(".card-form > .card-field:nth-child(2) .card-box")].map((one) => one.value);
  assert.deepStrictEqual(meanings, ["gehen, laufen", "wandern"]);
});

test("while a card is improved, the parts it will gain wait in their places", async () => {
  let answer;
  const host = document.createElement("div");
  document.body.append(host);
  renderCard(host, { ...CARD, note: "" }, {
    text: de, reader: "de", anki: null, improveNow: true,
    improve: () => new Promise((resolve) => { answer = resolve; }),
  });
  assert.strictEqual(host.querySelectorAll(".card-notes .card-waiting").length, 1);
  assert.strictEqual(host.querySelectorAll(".card-examples .card-waiting").length, 2);
  answer({ term: "andar", meanings: lines("gehen"), note: "Ein Verb.", examples: [{ text: "Ando.", translation: "Ich gehe." }] });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(host.querySelectorAll(".card-waiting").length, 0);
  assert.strictEqual(host.querySelectorAll(".card-examples .card-example").length, 1);
});

test("with examples switched off, no examples wait while a card is made", () => {
  /* author 2026-12-06. */
  const host = document.createElement("div");
  document.body.append(host);
  const improve = () => new Promise(() => {});
  improve.examples = false;
  renderCard(host, { ...CARD, note: "" }, { text: de, reader: "de", anki: null, improveNow: true, improve });
  assert.strictEqual(host.querySelectorAll(".card-notes .card-waiting").length, 1);
  assert.strictEqual(host.querySelectorAll(".card-examples .card-waiting").length, 0);
});

test("the text's sentence goes by its cross, back to its heading and a plus, and improving does not bring it back", async () => {
  const context = { sentence: "Ayer anduvo por el parque.", translation: "Gestern ging er durch den Park." };
  const { cardForm } = await import("../../src/ui/card-form.js");
  const form = cardForm({ termLanguage: "es", meaningLanguage: "de" }, { term: "andar", meanings: ["gehen"], note: "", context }, { text: de, reader: "de" });
  document.body.append(form.node);
  form.node.querySelector(".card-context .card-remove").click();
  assert.ok(form.node.querySelector(".card-context").classList.contains("empty"));
  assert.strictEqual(form.values().context, null);
  form.set({ term: "andar", meanings: ["gehen"], note: "", context });
  assert.strictEqual(form.values().context, null, "improving brings it back, the reader took it off");
  form.node.remove();
});

test("a card without a sentence from a text gets one by hand on the plus", async () => {
  const { cardForm } = await import("../../src/ui/card-form.js");
  const form = cardForm({ termLanguage: "es", meaningLanguage: "de" }, { term: "andar", meanings: ["gehen"], note: "" }, { text: de, reader: "de" });
  document.body.append(form.node);
  const read = form.node.querySelector(".card-context");
  assert.ok(read.classList.contains("empty"));
  read.querySelector(".card-add").click();
  assert.ok(!read.classList.contains("empty"));
  const [sentence] = read.querySelectorAll(".card-box");
  assert.strictEqual(document.activeElement, sentence);
  sentence.value = "Anduve mucho.";
  sentence.dispatchEvent(new window.Event("input"));
  assert.deepStrictEqual(form.values().context, { sentence: "Anduve mucho.", translation: "" });
  form.node.remove();
});

test("the notes go by their cross", async () => {
  const { cardForm } = await import("../../src/ui/card-form.js");
  const form = cardForm({ termLanguage: "es", meaningLanguage: "de" }, { term: "andar", meanings: ["gehen"], note: "Ein Verb." }, { text: de, reader: "de" });
  form.node.querySelector(".card-notes .card-remove").click();
  assert.strictEqual(form.values().note, "");
  assert.ok(form.node.querySelector(".card-notes").classList.contains("empty"));
});

test("a card holds three meanings and three examples at most, and their plus goes at three", async () => {
  const { cardForm } = await import("../../src/ui/card-form.js");
  const form = cardForm(
    { termLanguage: "es", meaningLanguage: "de" },
    { term: "banco", meanings: ["Bank", "Bank (Sitz)", "Schwarm", "Werkbank"], note: "",
      examples: [1, 2, 3, 4].map((n) => ({ text: `Frase ${n}.`, translation: `Satz ${n}.` })) },
    { text: de, reader: "de" },
  );
  document.body.append(form.node);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const meaningPlus = form.node.querySelector(".card-add");
  const examplePlus = form.node.querySelector(".card-examples .card-add");
  assert.strictEqual(form.node.querySelectorAll(".card-list")[0].children.length, 3);
  assert.ok(meaningPlus.hidden);
  assert.ok(examplePlus.hidden);
  form.node.querySelector(".card-list .card-remove").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(!meaningPlus.hidden);
});

test("a memory hook is a field of its own under the examples, kept through improving and filed in the note", async () => {
  const sent = [];
  const anki = { enabled: true, configured: true, fields: { term: "Front", meaning: "Back", note: "Extra" },
    add: async (card) => { sent.push(card); return { kind: "saved" }; } };
  const improved = { term: "andar", meanings: lines("gehen"), note: "Neue Notiz." };
  const { host } = show({ ...CARD, hook: "„Anda“ – ein Andenken geht spazieren.", termNote: "Spanien" },
    { anki, improve: async () => improved, improveSlot: document.createElement("span") });
  const hookBox = host.querySelector(".card-hook .card-box");
  assert.strictEqual(hookBox.value, "„Anda“ – ein Andenken geht spazieren.");
  assert.ok(host.querySelector(".card-examples").compareDocumentPosition(host.querySelector(".card-hook")) & 4, "under the examples");
  [...host.querySelectorAll(".card-actions .row-button")].find((node) => node.dataset.icon === "anki").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(sent[0].note, `anduvo — 3. Person · Indefinido\n\n${de.cardHook}: „Anda“ – ein Andenken geht spazieren.`);
  assert.strictEqual(sent[0].termNote, "Spanien");
});

test("a meaning and its note stand side by side and are kept apart, brackets and all", async () => {
  const saved = [];
  const learn = { save: async (card, parts) => saved.push(parts), done: () => {}, doneAfter: 0 };
  const { host } = show({ ...CARD, meanings: lines("gehen;\nlaufen (eher sportlich)") }, { learn });
  const rows = [...host.querySelectorAll(".card-list .card-noted")];
  assert.deepStrictEqual(rows.map((row) => [row.querySelector(".card-meaning").value, row.querySelector(".card-aside").value]),
    [["gehen", ""], ["laufen", "eher sportlich"]]);
  /* author 2026-11-26: a bracket in a note broke its meaning in two. */
  typeInto(rows[0].querySelector(".card-meaning"), "die Bank (Möbel)");
  typeInto(rows[1].querySelector(".card-aside"), "Kontakte im Job (Spanien)");
  host.querySelector(".row-button[data-icon='vocabulary']").click();
  await new Promise((done) => setTimeout(done, 5));
  assert.deepStrictEqual(saved[0].meanings, [{ text: "die Bank (Möbel)", note: "" }, { text: "laufen", note: "Kontakte im Job (Spanien)" }]);
  /* Shown again, each part where it was written. */
  const again = show({ ...CARD, ...saved[0] }).host;
  assert.deepStrictEqual([...again.querySelectorAll(".card-list .card-noted")].map((row) => [row.querySelector(".card-meaning").value, row.querySelector(".card-aside").value]),
    [["die Bank (Möbel)", ""], ["laufen", "Kontakte im Job (Spanien)"]]);
});

test("a memory hook goes by its cross, and its plus asks the model, the field open while it writes", async () => {
  let answer;
  const asked = new Promise((resolve) => { answer = resolve; });
  const { host } = show({ ...CARD, hook: "Ein Bild." }, { suggest: { hook: () => asked } });
  const hook = host.querySelector(".card-hook");
  hook.querySelector(".card-remove").click();
  assert.ok(hook.classList.contains("empty"));
  assert.strictEqual(hook.querySelector(".card-box").value, "");
  hook.querySelector(".card-add").click();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(!hook.classList.contains("empty"), "open while the model writes");
  answer("„Anda“ – ein Bild.");
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.strictEqual(hook.querySelector(".card-box").value, "„Anda“ – ein Bild.");
  assert.ok(!hook.classList.contains("empty"));
});

test("a word whose card is kept already is said so as the fields name it; saving adds to it and says what came of it", async () => {
  const saved = [];
  const opened = [];
  const { host } = show(CARD, { learn: {
    existing: (language, word) => (language === CARD.termLanguage && word.trim() === CARD.term ? { word } : null),
    openKept: (entry) => opened.push(entry.word),
    save: async () => { saved.push(true); return "added"; },
  } });
  const known = host.querySelector(".card-known");
  const save = host.querySelector(".row-button[data-icon='vocabulary']");
  assert.ok(!known.hidden);
  assert.ok(known.textContent.startsWith(de.cardKnown), "written alike, nothing to choose");
  assert.strictEqual(known.querySelector(".card-notice-line > svg").innerHTML, icon("vocabulary").innerHTML, "the vocabulary's symbol");
  assert.ok(!known.querySelector(".card-known-switch"));
  known.querySelector(".card-known-open").click();
  assert.deepStrictEqual(opened, [CARD.term], "the kept card opens");
  assert.ok(known.parentNode.contains(fieldsIn(host)[0]), "under the word's field");
  assert.strictEqual(save.textContent, de.cardLearnAdd);
  const term = fieldsIn(host)[0];
  term.value = "caminar";
  term.dispatchEvent(new window.Event("input"));
  assert.ok(known.hidden, "another word is new");
  assert.strictEqual(save.textContent, de.cardLearn);
  term.value = CARD.term;
  term.dispatchEvent(new window.Event("input"));
  save.click();
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(saved.length, 1);
  assert.strictEqual(host.querySelector(".card-status").textContent, de.cardAdded);
});

test("a word written in another form than its base form gets a line suggesting it, a link to put it in and a question mark saying why", async () => {
  const asked = [];
  const saved = [];
  const { host } = show({ ...CARD, term: "sucias", meanings: lines("schmutzig") }, { learn: {
    findBase: async (language, word) => (asked.push(word), { sucias: "sucio", "la limpia": "limpio", sucio: "sucio" }[word.trim()] || ""),
    existing: () => null,
    save: async (edited, parts) => { saved.push([edited.term, parts.base]); return "new"; },
  } });
  const hint = host.querySelector(".card-base");
  await new Promise((done) => setTimeout(done, 5));
  assert.deepStrictEqual(asked, ["sucias"], "asked as the card opens");
  assert.ok(!hint.hidden);
  assert.strictEqual(hint.querySelector(".card-base-name").textContent, de.cardBase);
  assert.strictEqual(hint.querySelector(".card-base-value").textContent, "sucio");
  assert.ok(hint.querySelector(".card-base-kept").hidden, "no card kept under it");
  /* The question mark says why, floating as in the reviews. */
  const why = hint.querySelector(".learn-review-help-mark");
  assert.strictEqual(why.getAttribute("aria-label"), de.cardBaseWhy);
  why.click();
  assert.strictEqual(why.getAttribute("aria-expanded"), "true");
  assert.strictEqual(hint.querySelector(".learn-review-help-card .card-base-about").textContent, de.cardBaseAbout);
  /* Taken over: the word is its base form, and the line goes. */
  assert.ok(hint.querySelector(".card-base-take").matches(".text-link"));
  hint.querySelector(".card-base-take").click();
  const term = fieldsIn(host)[0];
  assert.strictEqual(term.value, "sucio");
  assert.ok(hint.hidden);
  /* Typed anew, nothing is said until typing rests; saved before that, the click waits for it. */
  term.value = "la limpia";
  term.dispatchEvent(new window.Event("input"));
  assert.ok(hint.hidden);
  host.querySelector(".row-button[data-icon='vocabulary']").click();
  await new Promise((done) => setTimeout(done, 20));
  assert.strictEqual(hint.querySelector(".card-base-value").textContent, "limpio");
  assert.deepStrictEqual(saved, [["la limpia", "limpio"]], "kept as written");
});

test("a card kept under the base form only is suggested in its line; taken over, the two join; left, the card is its own", async () => {
  const saved = [];
  const { host } = show({ ...CARD, term: "sucias", meanings: lines("schmutzig") }, { learn: {
    findBase: async () => "sucio",
    existing: (language, word) => (word.trim() === "sucio" ? { word: "sucio", language } : null),
    save: async (edited) => { saved.push(edited.term); return "added"; },
  } });
  await new Promise((done) => setTimeout(done, 5));
  const hint = host.querySelector(".card-base");
  const known = host.querySelector(".card-known");
  const save = host.querySelector(".row-button[data-icon='vocabulary']");
  assert.ok(!hint.hidden && known.hidden);
  assert.ok(!hint.querySelector(".card-base-kept").hidden);
  assert.strictEqual(hint.querySelector(".card-base-kept").textContent, de.cardBaseKept);
  assert.strictEqual(save.textContent, de.cardLearn, "left as written, a card of its own");
  hint.querySelector(".card-base-take").click();
  assert.ok(hint.hidden && !known.hidden);
  assert.ok(known.textContent.startsWith(de.cardKnown));
  assert.strictEqual(save.textContent, de.cardLearnAdd);
});

test("a kept card found by what the word shows but written otherwise is named, and keeps its word", () => {
  const { host } = show({ ...CARD, term: "sucia", meanings: lines("schmutzig") }, { learn: {
    existing: (language, word) => (word.trim() === "sucia" ? { word: "sucio, sucia", language } : null),
    save: async () => "added",
  } });
  const known = host.querySelector(".card-known");
  assert.ok(!known.hidden);
  assert.strictEqual(known.querySelector(".card-known-word").textContent, "sucio, sucia");
  assert.ok(known.textContent.includes(de.cardKnownJoin));
});

test("a kept card written otherwise may be kept apart, a question mark saying what joining does; one sharing its entry may not", async () => {
  const saved = [];
  const { host } = show({ ...CARD, term: "banco", meanings: lines("die Bank") }, { learn: {
    existing: (language, word) => (["banco", "gato", "el gato"].includes(word.trim()) ? { word: word.trim() === "banco" ? "la banca" : "el gato", language } : null),
    save: async (edited, parts) => { saved.push(!!parts.apart); return parts.apart ? "new" : "added"; },
  } });
  const known = host.querySelector(".card-known");
  const save = host.querySelector(".row-button[data-icon='vocabulary']");
  assert.strictEqual(known.querySelector(".learn-review-help-mark").getAttribute("aria-label"), de.cardJoinWhy);
  assert.strictEqual(known.querySelector(".card-base-about").textContent, de.cardJoinAbout);
  known.querySelector(".card-known-apart").click();
  assert.strictEqual(known.querySelector(".card-notice-text").textContent, `${de.cardApart} ${de.cardJoinAnyway}`);
  assert.ok(known.querySelector(".learn-review-help").hidden, "nothing joins, nothing to explain");
  assert.strictEqual(save.textContent, de.cardLearn);
  known.querySelector(".card-known-join").click();
  assert.strictEqual(save.textContent, de.cardLearnAdd, "joined after all");
  known.querySelector(".card-known-apart").click();
  save.click();
  await new Promise((done) => setTimeout(done, 5));
  assert.deepStrictEqual(saved, [true]);
  /* Found by a word the kept card names, but written otherwise ("medio",
     "medio / media"; author 2026-12-06): it may be kept apart too. */
  const { host: other } = show({ ...CARD, term: "el medio", meanings: lines("das Mittel") }, { learn: {
    existing: (language) => ({ word: "medio / media", language }),
    save: async () => "added",
  } });
  assert.ok(other.querySelector(".card-known .card-known-apart"));
  /* "gato" beside "el gato" may be kept apart too, by its article alone
     (author 2026-12-06); written alike, the two share their entry: never
     apart. */
  const term = fieldsIn(host)[0];
  term.value = "gato";
  term.dispatchEvent(new window.Event("input"));
  assert.ok(!known.hidden);
  assert.ok(known.querySelector(".card-known-apart"));
  term.value = "el gato";
  term.dispatchEvent(new window.Event("input"));
  assert.ok(!known.hidden);
  assert.ok(!known.querySelector(".card-known-apart"));
});

test("where taking the base form joins a kept card, its question mark also says what joining does", async () => {
  const { host } = show({ ...CARD, term: "sucias", meanings: lines("schmutzig") }, { learn: {
    findBase: async () => "sucio",
    existing: (language, word) => (word.trim() === "sucio" ? { word: "sucio", language } : null),
    save: async () => "added",
  } });
  await new Promise((done) => setTimeout(done, 5));
  const join = host.querySelector(".card-base .card-join-about");
  assert.ok(!join.hidden);
  assert.strictEqual(join.textContent, de.cardJoinAbout);
  assert.strictEqual(de.cardBaseKept, "Steht schon im Vokabular.");
});

test("a card whose base form shows only on saving a card kept under it says so first and saves nothing", async () => {
  const saved = [];
  const { host } = show({ ...CARD, term: "sucias", meanings: lines("schmutzig") }, { learn: {
    findBase: (language, word) => new Promise((done) => setTimeout(() => done(word === "sucias" ? "sucio" : ""), 10)),
    existing: (language, word) => (word === "sucio" ? { word: "sucio" } : null),
    save: async () => { saved.push(true); return "new"; },
  } });
  const hint = host.querySelector(".card-base");
  const save = host.querySelector(".row-button[data-icon='vocabulary']");
  save.click();
  await new Promise((done) => setTimeout(done, 30));
  assert.ok(!hint.hidden && !hint.querySelector(".card-base-kept").hidden);
  assert.strictEqual(saved.length, 0, "nothing saved by the click that brought the news");
  save.click();
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(saved.length, 1, "saved a second time, a card of its own");
});

test("a card made as it opens is shown once its word and meaning stand, its notes and examples following", async () => {
  /* author 2026-11-19. */
  let rest;
  const host = document.createElement("div");
  document.body.append(host);
  renderCard(host, { term: "brazos", termLanguage: "es", meanings: lines("Arme"), meaningLanguage: "de", note: "" }, {
    text: de, reader: "de", anki: null, improveNow: true,
    improve: async (_card, { onFirst }) => {
      onFirst({ term: "el brazo", meanings: lines("der Arm"), note: "", examples: [] });
      await new Promise((done) => { rest = done; });
      return { term: "el brazo", meanings: lines("der Arm"), note: "Geläufig.", examples: [{ text: "el brazo derecho", translation: "der rechte Arm" }] };
    },
  });
  await settle();
  const term = host.querySelector(".card-noted > .card-box");
  assert.strictEqual(term.value, "el brazo", "shown while the rest is asked");
  assert.ok(!term.readOnly);
  assert.ok(host.querySelector(".card-waiting"), "notes and examples wait in their places");
  term.value = "el brazo izquierdo";
  rest();
  await settle();
  await settle();
  assert.strictEqual(term.value, "el brazo izquierdo", "what the reader changed meanwhile stays");
  assert.match(host.querySelector(".card-notes .card-box").value, /Geläufig\./);
  assert.strictEqual(host.querySelector(".card-examples .card-sentence").value, "el brazo derecho");
  assert.ok(!host.querySelector(".card-waiting"));
});


test("the notes' plus opens the field; the AI button beside it asks the model, its notes joining what stands", async () => {
  /* author 2026-11-29: the model thinks before it writes them, so the
     reader chooses to wait. */
  const asked = [];
  let answer;
  const suggest = { note: (parts, card) => { asked.push([parts.term, card.termLanguage]); return new Promise((done) => { answer = done; }); } };
  const { host } = show({ ...CARD, note: "" }, { suggest });
  const box = host.querySelector(".card-notes .card-box");
  host.querySelector(`.card-notes [aria-label="${de.cardAddNote}"]`).click();
  await settle();
  assert.deepStrictEqual(asked, [], "the plus asks nobody");
  const ai = host.querySelector(`.card-notes [aria-label="${de.cardAskNote}"]`);
  assert.strictEqual(ai.dataset.icon, "improve");
  ai.click();
  const line = host.querySelector(".card-notes .card-explaining");
  assert.strictEqual(line.textContent, de.cardNoteWriting);
  assert.ok(!box.readOnly, "the field stays the reader's while the model writes");
  typeInto(box, "Meine Notiz.");
  answer({ text: "Oft mit de.", plain: null });
  await settle();
  assert.deepStrictEqual(asked, [[CARD.term, "es"]]);
  assert.strictEqual(box.value, "Meine Notiz.\n\nOft mit de.");
  assert.ok(line.hidden);
  assert.ok(ai.hidden, "once written, not offered again while they stand");
  host.querySelector(".card-notes .card-remove").click();
  assert.ok(!ai.hidden, "notes gone, offered again");
});

test("the AI button says where the model found nothing, where it failed, and where it wrote without thinking", async () => {
  const answers = [{ text: "", plain: null }, { text: "Oft mit de.", plain: { kind: "time" } }];
  const { host } = show({ ...CARD, note: "" }, { suggest: { note: async () => answers.shift() || Promise.reject(new Error("Keine Antwort erhalten.")) } });
  const ai = host.querySelector(`.card-notes [aria-label="${de.cardAskNote}"]`);
  const line = () => host.querySelector(".card-notes .card-explaining");
  ai.click();
  await settle();
  assert.strictEqual(line().textContent, de.cardNoteNone);
  ai.click();
  await settle();
  assert.strictEqual(line().textContent, de.cardNotePlain(de.practicePlainWhy.time));
  host.querySelector(".card-notes .card-remove").click();
  ai.click();
  await settle();
  assert.strictEqual(line().textContent, "Keine Antwort erhalten.");
  assert.ok(line().classList.contains("learn-fault"));
});

test("with no connection to the model, Apple fills the field and the fault says it translated", async () => {
  const { fillerFor } = await import("../../src/ui/card-improver.js");
  const backend = { running: async () => true, translate: async () => "to tidy up" };
  const fill = fillerFor({ endpoint: "http://127.0.0.1:9/v1", model: "m", languages: ["de", "en"] }, { termLanguage: "en", meaningLanguage: "de" }, { backend });
  const answer = await fill({ kind: "word", to: "term", text: "aufräumen" });
  assert.strictEqual(answer.value, "to tidy up");
  /* The address is this computer's own. */
  assert.strictEqual(answer.said, de.localUnreachableByApple);
  assert.match(answer.said, /^Keine Verbindung zum lokalen KI-Modell/);
});

test("a fill that came with something to say writes the field and says it", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  renderCard(host, { term: "aufräumen", termLanguage: "de", meanings: lines(""), meaningLanguage: "en", note: "" },
    { text: de, reader: "de", anki: null, fill: async () => ({ value: ["to tidy up"], said: de.unreachableByApple }) });
  commandEnter();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(fieldsIn(host)[1].value, "to tidy up");
  assert.strictEqual(host.querySelector(".card-status").textContent, de.unreachableByApple);
});

test("a card made by Apple where the model could not be reached says so, as a fault", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  renderCard(host, { term: "brazos", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "" },
    { text: de, reader: "de", anki: null, improveNow: true,
      improve: async (card) => ({ ...card, meanings: lines("Arme"), said: de.unreachableByApple }) });
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(fieldsIn(host)[1].value, "Arme");
  assert.strictEqual(host.querySelector(".card-status").textContent, de.unreachableByApple);
  assert.ok(host.querySelector(".card-status").classList.contains("failed"));
});

test("Anki switched on while a card stands changes only its way out: the fields stay as written", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const drawn = renderCard(host, CARD, { text: de, reader: "de", anki: null });
  const box = fieldsIn(host)[0];
  box.value = "andaba";
  drawn.setAnki({ ...CONFIGURED, add: async () => ({ kind: "saved" }) });
  assert.strictEqual(fieldsIn(host)[0], box);
  assert.strictEqual(box.value, "andaba");
  assert.ok(toAnki(host));
  drawn.setAnki(null);
  assert.ok(!toAnki(host));
});

/* A third language on a card (author 2026-11-22): added on the globe in the
   reader's own side's heading, the reader's third language first, its
   meanings written from the word; any other language on its heading, gone
   by its cross; kept with the card and sent to Anki after the card's own. */
test("the globe adds the reader's third language, its meanings written from the word, and its cross takes it off", async () => {
  const asked = [];
  const fill = async (request) => {
    asked.push(request);
    return request.to === "third" ? [`${request.language}:${request.text}`] : [];
  };
  const sent = [];
  const anki = { ...CONFIGURED, add: async (card) => { sent.push(card); return { kind: "saved", deck: "Spanisch" }; } };
  const suggestions = [];
  const suggest = { meaning: async (parts, card, language = card.meaningLanguage) => {
    suggestions.push([language, parts.meanings]);
    return `${language}:otro`;
  } };
  const { host } = show(CARD, { fill, languages: ["de", "es", "fr"], anki, suggest });
  assert.ok(!host.querySelector(".card-third"), "no third language until it is added");
  const globe = host.querySelector(".card-add-language");
  assert.ok(globe.closest(".card-field").contains(host.querySelector(".card-meaning")), "in the reader's own side's heading");
  globe.click();
  await settle();
  assert.deepStrictEqual(asked, [{ kind: "meanings", to: "third", language: "fr", text: "andar" }]);
  const third = host.querySelector(".card-third");
  assert.strictEqual(third.querySelector(".language-name").textContent, "Französisch");
  assert.deepStrictEqual([...third.querySelectorAll(".card-third-meaning")].map((box) => box.value), ["fr:andar"]);
  assert.ok(host.querySelector(".card-add-language").hidden, "one third language at most");
  /* Another language on its heading writes its meanings anew; never one on the card. */
  const list = third.querySelector("select");
  assert.ok(![...list.options].some((option) => ["es", "de"].includes(option.value) && option.textContent && option !== list.options[0]));
  list.value = "it";
  list.dispatchEvent(new window.Event("change"));
  await settle();
  assert.deepStrictEqual(asked.at(-1), { kind: "meanings", to: "third", language: "it", text: "andar" });
  assert.deepStrictEqual([...host.querySelectorAll(".card-third-meaning")].map((box) => box.value), ["it:andar"]);
  /* Its plus writes a further meaning in its language, told the ones it has. */
  host.querySelector(".card-third .card-add").click();
  await settle();
  assert.deepStrictEqual(suggestions, [["it", bare("it:andar")]]);
  assert.deepStrictEqual([...host.querySelectorAll(".card-third-meaning")].map((box) => box.value), ["it:andar", "it:otro"]);
  host.querySelectorAll(".card-third .card-remove")[1].click();
  host.querySelector(".card-actions [data-icon='anki']").click();
  await settle();
  assert.strictEqual(sent[0].meaning, "gehen, laufen");
  assert.ok(sent[0].note.startsWith("Italienisch: it:andar\n\n"), "Anki has the third language at the head of the notes");
  host.querySelector(".card-third .card-remove").click();
  assert.ok(!host.querySelector(".card-third"));
  assert.ok(!host.querySelector(".card-add-language").hidden);
});

test("a card's third language is kept with its parts and comes back on its word's page", async () => {
  const { storedCard } = await import("../../src/card.js");
  const { joinedCard, storedParts } = await import("../../src/memory.js");
  const parts = { term: "andar", meanings: bare("gehen"), note: "", context: null, examples: [], third: { language: "fr", meanings: [...bare("marcher"), { text: "aller", note: "fam." }] } };
  const kept = storedCard(parts);
  assert.deepStrictEqual(kept.third, parts.third);
  assert.deepStrictEqual(storedParts({ word: "andar", ...kept }).third, parts.third);
  /* In Anki a third language opens the note field, as it stands under the
     meanings only once asked for (author 2026-12-06). */
  assert.deepStrictEqual(ankiFields({ ...kept, term: "andar", note: "Oft draußen." }, { thirdName: "Französisch" }), {
    term: "andar", meaning: "gehen", note: "Französisch: marcher; aller (fam.)\n\nOft draußen.", noteHtml: "Französisch: marcher; aller (fam.)<br><br>Oft draußen.",
  });
  assert.strictEqual(storedCard({ ...parts, third: { language: "fr", meanings: [] } }).third, undefined, "no meanings, no third language");
  assert.deepStrictEqual(joinedCard({ meanings: lines("gehen"), note: "" }, { meanings: lines("laufen"), third: kept.third }).card.third, kept.third, "taken where the kept card has none");
  assert.deepStrictEqual(joinedCard({ meanings: lines("gehen"), note: "", third: { language: "it", meanings: lines("andare") } }, { meanings: lines(""), third: kept.third }).card.third.language, "it", "never overwritten");
});

/* A typo in what the reader wrote, as in the dictionary mode (author
   2026-11-22): corrected as the field is left, a line leading back. */
test("a word typed with a typo is corrected as it is left, its base form asked of the word meant, and a link puts it back", async () => {
  const bases = [];
  const correct = async (word, language) => (word === "andra" && language === "es" ? { meant: "andar" } : null);
  const findBase = async (language, word) => { bases.push(word); return word; };
  const blank = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es"], free: true };
  const { host } = show(blank, { correct, learn: { save: async () => "new", findBase } });
  const term = host.querySelector(".card-noted > .card-box");
  term.focus();
  typeInto(term, "andra");
  blur(term);
  await settle();
  await settle();
  assert.strictEqual(term.value, "andar");
  const line = host.querySelector(".card-spelled");
  assert.strictEqual(line.textContent, de.correctedFrom("andra"));
  await new Promise((resolve) => setTimeout(resolve, 1600));
  assert.deepStrictEqual(bases, ["andar"], "the base form is asked of the word meant, never of the typo");
  line.querySelector("button").click();
  assert.strictEqual(term.value, "andra");
  assert.ok(!host.querySelector(".card-spelled"));
  /* Kept as typed, it is not corrected again. */
  term.focus();
  typeInto(term, "andra");
  blur(term);
  await settle();
  assert.strictEqual(term.value, "andra");
});

test("a word the dictionaries see no typo in has its base form asked while typing rests, the field not left; one they doubt waits", async () => {
  const bases = [];
  const correct = Object.assign(async () => null, { suspect: async (word) => word === "andra" });
  const findBase = async (language, word) => { bases.push(word); return word === "anduvo" ? "andar" : word; };
  const { host } = show(CARD, { correct, learn: { save: async () => "new", findBase } });
  await settle();
  bases.length = 0;
  const term = host.querySelector(".card-noted > .card-box");
  term.focus();
  typeInto(term, "anduvo");
  await new Promise((resolve) => setTimeout(resolve, 1600));
  assert.deepStrictEqual(bases, ["anduvo"]);
  assert.ok(!host.querySelector(".card-base").hidden, "the line stands while the caret is still in the word");
  typeInto(term, "andra");
  await new Promise((resolve) => setTimeout(resolve, 1600));
  assert.deepStrictEqual(bases, ["anduvo"], "a word that may hold a typo is asked once it is left");
});

test("a meaning typed with a typo is corrected in its language, a model-written one is not asked about, and without a model a word is only offered", async () => {
  const asked = [];
  const correct = async (word, language) => {
    asked.push([word, language]);
    return word === "gehn" ? { meant: "gehen" } : word === "laufn" ? { offer: "laufen" } : null;
  };
  const { host } = show(CARD, { correct });
  const meaning = host.querySelector(".card-meaning");
  blur(meaning);
  await settle();
  assert.deepStrictEqual(asked, [], "what the reader did not write is not asked about");
  typeInto(meaning, "gehn");
  blur(meaning);
  await settle();
  await settle();
  assert.deepStrictEqual(asked, [["gehn", "de"]]);
  assert.strictEqual(meaning.value, "gehen");
  typeInto(meaning, "laufn");
  blur(meaning);
  await settle();
  await settle();
  assert.strictEqual(meaning.value, "laufn", "only offered");
  const offer = meaning.closest(".card-item").querySelector(".card-spelled");
  assert.strictEqual(offer.textContent, de.didYouMean("laufen"));
  offer.querySelector("button").click();
  assert.strictEqual(meaning.value, "laufen");
});

test("an example written into the wrong halves is swapped by itself, where the dictionaries are sure", async () => {
  const check = async ({ term, meaning }) => (term === "Ich gehe." && meaning === "Yo voy." ? { side: "both", language: "de", swap: true } : null);
  const { host } = show(CARD, { check });
  host.querySelector(".card-examples .card-add").click();
  const [sentence, translation] = host.querySelectorAll(".card-examples .card-box");
  typeInto(sentence, "Ich gehe.");
  typeInto(translation, "Yo voy.");
  document.activeElement.blur();
  leave(translation);
  await settle();
  await settle();
  assert.deepStrictEqual([sentence.value, translation.value], ["Yo voy.", "Ich gehe."]);
  /* Put back by the reader, it stays: the dictionaries may be wrong. */
  sentence.value = "Ich gehe.";
  translation.value = "Yo voy.";
  leave(translation);
  await settle();
  await settle();
  assert.deepStrictEqual([sentence.value, translation.value], ["Ich gehe.", "Yo voy."]);
});

test("a word and a meaning bring no capital from the keyboard, and on a phone their return key is the arrow", async () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const asked = [];
    const fill = async (request) => { asked.push(request); return ["gehen"]; };
    const { host } = show(CARD, { fill });
    const term = host.querySelector(".card-noted > .card-box");
    const meaning = host.querySelector(".card-meaning");
    for (const box of [term, meaning, ...host.querySelectorAll(".card-aside")]) assert.strictEqual(box.getAttribute("autocapitalize"), "none");
    assert.strictEqual(host.querySelector(".card-notes .card-box").getAttribute("autocapitalize"), null, "the notes are sentences");
    assert.strictEqual(term.enterKeyHint, "go");
    term.focus();
    term.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await settle();
    assert.deepStrictEqual(asked, [{ kind: "meanings", to: "meaning", text: "andar" }]);
    assert.notStrictEqual(document.activeElement, term);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("a meaning's arrow that finds another word takes the old word's other meanings away, and one finding the same word keeps them", async () => {
  const fill = async (request) => (request.kind === "word" ? (request.text === "rennen" ? "correr" : "andar") : ["rennen", "laufen"]);
  const { host } = show({ ...CARD, meanings: lines("gehen;\nspazieren;\nwandeln") }, { fill });
  const [first] = host.querySelectorAll(".card-meaning");
  typeInto(first, "rennen");
  arrow(host, first);
  await settle();
  await settle();
  await settle();
  assert.strictEqual(host.querySelector(".card-noted > .card-box").value, "correr");
  assert.deepStrictEqual([...host.querySelectorAll(".card-meaning")].map((box) => box.value), ["rennen", "laufen"]);
  const same = show({ ...CARD, meanings: lines("gehen;\nspazieren") }, { fill });
  const one = same.host.querySelector(".card-meaning");
  typeInto(one, "laufen");
  arrow(same.host, one);
  await settle();
  await settle();
  await settle();
  assert.deepStrictEqual([...same.host.querySelectorAll(".card-meaning")].map((box) => box.value), ["laufen", "spazieren", "rennen"]);
});

test("on a new card the word's or a meaning's arrow brings two examples where the switch is on, written anew for another word, never over the reader's", async () => {
  /* author 2026-12-06: Neuen Lernkarten automatisch Beispiele hinzufügen holds for the arrows too. */
  const blank = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es"], free: true };
  const fill = async (request) => (request.kind === "word" ? "el brazo" : [`Bedeutung von ${request.text}`]);
  const told = [];
  const example = async (parts) => {
    told.push([parts.term, parts.examples.length]);
    return { text: `${parts.term} ${parts.examples.length + 1}.`, translation: `Satz ${parts.examples.length + 1}.` };
  };
  const pairs = (host) => [...host.querySelectorAll(".card-examples .card-example")].map((pair) => [...pair.querySelectorAll(".card-box")].map((box) => box.value));
  const wait = async () => { for (let count = 0; count < 8; count++) await settle(); };

  const { host } = show(blank, { fill, suggest: { example, cardExamples: true } });
  const term = host.querySelector(".card-noted > .card-box");
  typeInto(term, "brazo");
  arrow(host, term);
  assert.strictEqual(host.querySelectorAll(".card-examples .card-waiting-pair").length, 2, "their faint lines wait");
  await wait();
  assert.deepStrictEqual(pairs(host), [["brazo 1.", "Satz 1."], ["brazo 2.", "Satz 2."]]);
  assert.deepStrictEqual(told, [["brazo", 0], ["brazo", 1]], "each told the ones before it");
  assert.strictEqual(host.querySelectorAll(".card-waiting-pair").length, 0);

  /* Another word: the examples it brought go, untouched, for new ones. */
  typeInto(term, "pierna");
  arrow(host, term);
  await wait();
  assert.deepStrictEqual(pairs(host), [["pierna 1.", "Satz 1."], ["pierna 2.", "Satz 2."]]);
  /* The same word again asks nothing. */
  told.length = 0;
  arrow(host, term);
  await wait();
  assert.deepStrictEqual(told, []);
  /* One the reader touched: the examples are theirs now. */
  typeInto(host.querySelector(".card-examples .card-example .card-box"), "Me duele la pierna.");
  typeInto(term, "mano");
  arrow(host, term);
  await wait();
  assert.deepStrictEqual(told, []);
  assert.strictEqual(pairs(host)[0][0], "Me duele la pierna.");

  /* A meaning's arrow too, once the word came. */
  const other = show(blank, { fill, suggest: { example, cardExamples: true } });
  typeInto(other.host.querySelector(".card-meaning"), "Arm");
  arrow(other.host, other.host.querySelector(".card-meaning"));
  await wait();
  assert.deepStrictEqual(pairs(other.host).map(([sentence]) => sentence), ["el brazo 1.", "el brazo 2."]);

  /* A sentence of its own on the card: one beside it, as a card made as it opens. */
  const read = show({ ...blank, context: { sentence: "Le duele el brazo.", translation: "" } }, { fill, suggest: { example, cardExamples: true } });
  const readTerm = read.host.querySelector(".card-noted > .card-box");
  typeInto(readTerm, "brazo");
  arrow(read.host, readTerm);
  await wait();
  assert.strictEqual(pairs(read.host).length, 1);

  /* The switch off: none. */
  const off = show(blank, { fill, suggest: { example, cardExamples: false } });
  const offTerm = off.host.querySelector(".card-noted > .card-box");
  typeInto(offTerm, "brazo");
  arrow(off.host, offTerm);
  await wait();
  assert.deepStrictEqual(pairs(off.host), []);
  assert.strictEqual(off.host.querySelectorAll(".card-waiting-pair").length, 0);
});

test("a typo is put right before a field's arrow translates it", async () => {
  const asked = [];
  const fill = async (request) => { asked.push(request.text); return request.kind === "word" ? "correr" : []; };
  const correct = async (word) => (word === "renen" ? { meant: "rennen" } : null);
  const { host } = show(CARD, { fill, correct });
  const meaning = host.querySelector(".card-meaning");
  typeInto(meaning, "renen");
  arrow(host, meaning);
  await settle();
  await settle();
  assert.deepStrictEqual(asked.slice(0, 1), ["rennen"], "never the typo");
  assert.strictEqual(meaning.value, "rennen");
});

test("on a phone every field with an arrow has it as its return key, the examples' and the text's sentence's too", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const { host } = show({ ...CARD, context: { sentence: "Anduvo.", translation: "Er ging." } }, { fill: async () => "" });
    host.querySelector(".card-examples .card-add").click();
    const arrowed = [...host.querySelectorAll(".card-form textarea")].filter((box) => box.enterKeyHint === "go");
    assert.ok(arrowed.includes(host.querySelector(".card-noted > .card-box")));
    for (const selector of [".card-meaning", ".card-context .card-sentence", ".card-context .card-translation", ".card-examples .card-sentence", ".card-examples .card-translation"]) {
      assert.ok(arrowed.includes(host.querySelector(selector)), selector);
    }
    assert.ok(!arrowed.some((box) => box.closest(".card-notes") || box.classList.contains("card-aside")), "a field without an arrow keeps its return key");
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("the globe stands left of the meanings' plus, and comes back as it was once the third language is taken off", () => {
  const { host } = show(CARD, { languages: ["de", "es", "fr"] });
  const globe = host.querySelector(".card-add-language");
  assert.strictEqual(globe.nextElementSibling, host.querySelector(".card-add"));
  globe.click();
  host.querySelector(".card-third .card-remove").click();
  assert.strictEqual(host.querySelector(".card-add-language"), globe, "the same globe, shown again");
  assert.ok(!globe.hidden);
});

test("the AI button is offered only once a word stands, and a third language goes with its last meaning", () => {
  const blank = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es"], free: true };
  const { host } = show(blank, { suggest: { note: async () => ({ text: "" }) }, languages: ["de", "es", "fr"] });
  const ai = host.querySelector(".card-explain");
  assert.ok(ai.hidden, "nothing to ask about yet");
  typeInto(host.querySelector(".card-meaning"), "gehen");
  assert.ok(ai.hidden, "a meaning alone is not enough");
  typeInto(fieldsIn(host)[0], "ir");
  assert.ok(!ai.hidden);
  /* No cross in the third language's heading: its meanings go one by one. */
  host.querySelector(".card-add-language").click();
  assert.ok(!host.querySelector(".card-third .card-field-head [data-icon='close']"));
  host.querySelector(".card-third .card-add").click();
  const crosses = () => host.querySelectorAll(".card-third .card-remove");
  assert.strictEqual(crosses().length, 2);
  crosses()[0].click();
  assert.ok(host.querySelector(".card-third"), "one meaning left, the language stays");
  crosses()[0].click();
  assert.ok(!host.querySelector(".card-third"), "the last meaning takes the language with it");
  assert.ok(!host.querySelector(".card-add-language").hidden);
});

test("a third language's plus is asked in that language, in the card window and the vocabulary alike", async () => {
  const { withSides } = await import("../../src/ui/card-form.js");
  const asked = [];
  const suggest = { meaning: async (parts, card, language = card.meaningLanguage) => { asked.push(language); return ""; } };
  const sides = { termLanguage: "es", meaningLanguage: "de" };
  const wired = withSides(suggest, sides);
  await wired.meaning({ term: "el dominio", meanings: [] }, "en");
  await wired.meaning({ term: "el dominio", meanings: [] });
  assert.deepStrictEqual(asked, ["en", "de"]);
});

/* A card made from the reader's own word, and another language chosen
   since (author 2026-12-06): made anew from that word in the new language,
   or — changed by hand meanwhile — said, with both ways out. */
const MADE = {
  en: { term: "the dog", meanings: lines("der Hund"), note: "englisch", examples: [{ text: "The dog barks.", translation: "Der Hund bellt." }] },
  es: { term: "el perro", meanings: lines("der Hund"), note: "spanisch", examples: [{ text: "El perro ladra.", translation: "Der Hund bellt." }] },
};
const ownWordCard = () => ({ term: "", termLanguage: "en", meanings: lines("Hund"), meaningLanguage: "de", note: "", choices: ["en", "es"], free: true });
const chooseIn = (host, code) => {
  const choice = host.querySelector(".card-field-head .language-choice select");
  choice.value = code;
  choice.dispatchEvent(new window.Event("change"));
};
const showMade = (card, asked) => show(card, {
  improveNow: true,
  improve: async (given) => { asked.push({ term: given.term, meanings: said(given), language: given.termLanguage, examples: given.examples.length }); return MADE[given.termLanguage]; },
});

test("another language chosen for a card made from the reader's own word makes it anew from that word", async () => {
  const asked = [];
  const card = ownWordCard();
  const { host } = showMade(card, asked);
  await settle();
  assert.strictEqual(host.querySelector(".card-noted > .card-box").value, "the dog");
  chooseIn(host, "es");
  assert.ok(host.querySelector(".card-sheet").classList.contains("creating"), "made as it was made when it opened");
  await settle();
  assert.deepStrictEqual(asked[1], { term: "", meanings: "Hund", language: "es", examples: 0 }, "from what came in, nothing of the old word");
  assert.deepStrictEqual(fieldsIn(host).slice(0, 3).map((box) => box.value), ["el perro", "der Hund", "spanisch"]);
  assert.deepStrictEqual([...host.querySelectorAll(".card-examples .card-sentence")].map((box) => box.value), ["El perro ladra."]);
  assert.ok(host.querySelector(".card-slip").hidden);
});

test("a card changed by hand since is not made anew on another language: a line says so and offers both ways", async () => {
  const asked = [];
  const card = ownWordCard();
  const { host } = showMade(card, asked);
  await settle();
  const term = host.querySelector(".card-noted > .card-box");
  typeInto(term, "the hound");
  chooseIn(host, "es");
  await settle();
  assert.strictEqual(asked.length, 1, "nothing made over the reader's own");
  const slip = host.querySelector(".card-slip");
  assert.ok(!slip.hidden);
  assert.match(slip.textContent, /Die Karte ist noch auf Englisch\. Auf Spanisch neu erstellen · Englisch wählen/);
  /* Its language back: the line goes, nothing is made. */
  [...slip.querySelectorAll("button")].find((one) => one.textContent === "Englisch wählen").click();
  await settle();
  assert.strictEqual(card.termLanguage, "en");
  assert.ok(slip.hidden);
  assert.strictEqual(term.value, "the hound");
  assert.strictEqual(asked.length, 1);
  /* Again, and made anew on the link. */
  chooseIn(host, "es");
  [...slip.querySelectorAll("button")].find((one) => one.textContent === "Auf Spanisch neu erstellen").click();
  await settle();
  assert.deepStrictEqual(asked[1], { term: "", meanings: "Hund", language: "es", examples: 0 });
  assert.strictEqual(term.value, "el perro");
  assert.ok(slip.hidden);
});

test("a blank card's meaning arrow is what it is made anew from in another language", async () => {
  const asked = [];
  const card = { term: "", termLanguage: "en", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["en", "es"], free: true };
  const { host } = show(card, {
    improve: async (given) => { asked.push([given.term, said(given), given.termLanguage]); return MADE[given.termLanguage]; },
    fill: async (request) => (request.kind === "word" ? "the dog" : []),
  });
  const meaning = host.querySelector(".card-meaning");
  typeInto(meaning, "Hund");
  arrow(host, meaning);
  await settle();
  await settle();
  assert.strictEqual(host.querySelector(".card-noted > .card-box").value, "the dog");
  chooseIn(host, "es");
  await settle();
  assert.deepStrictEqual(asked, [["", "Hund", "es"]]);
  assert.strictEqual(host.querySelector(".card-noted > .card-box").value, "el perro");
});

test("a card that came as a foreign word keeps that word in the language chosen, and is made anew from it", async () => {
  /* The language it was found in was most likely wrong: the word stays. */
  const asked = [];
  const card = { term: "casa", termLanguage: "es", meanings: [], meaningLanguage: "de", note: "", choices: ["es", "it"], free: true };
  const { host } = show(card, {
    improveNow: true,
    improve: async (given) => { asked.push([given.term, said(given), given.termLanguage]); return { term: given.termLanguage === "it" ? "la casa (it)" : "la casa", meanings: lines("das Haus"), note: "" }; },
  });
  await settle();
  chooseIn(host, "it");
  await settle();
  assert.deepStrictEqual(asked, [["casa", "", "es"], ["casa", "", "it"]]);
  assert.strictEqual(host.querySelector(".card-noted > .card-box").value, "la casa (it)");
});

test("the text's sentence is one at most: its plus goes once it stands, as the notes' and the hook's do", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../../src/ui/style.css", import.meta.url), "utf8");
  const rule = css.match(/\n\.card-field:not\(\.empty\) > \.card-field-head > \.card-add\[data-icon="add"\]:where\(([^)]*)\) \{([^}]*)\}/);
  assert.ok(rule, "the rule that hides a filled part's plus");
  assert.match(rule[1], /\.card-notes \*/);
  assert.match(rule[1], /\.card-context \*/);
  assert.match(rule[2], /display:\s*none/);
});

/* ---- the word put in its base form as the card opened (author 2026-12-13) ---- */

const undoLine = (host) => host.querySelector(".card-based");

test("a word put in its base form as the card opened says so under it, the form met a link that puts it back", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const written = [];
  renderCard(host,
    { term: "brazos", termLanguage: "es", meanings: lines("Arme"), meaningLanguage: "de", note: "" },
    { text: de, reader: "de", anki: null, improveNow: true,
      improve: async () => ({ term: "el brazo", meanings: lines("der Arm"), note: "" }),
      learn: { findBase: async () => "el brazo", existing: () => null, save: async () => "new" },
      fill: async (request) => { written.push(request.text); return [request.text === "brazos" ? "Arme" : "der Arm"]; } });
  await new Promise((done) => setTimeout(done, 5));
  const [term] = fieldsIn(host);
  const line = undoLine(host);
  assert.strictEqual(term.value, "el brazo");
  assert.ok(line && !line.hidden, "said under the word");
  assert.ok(line.textContent.startsWith(de.cardBasedFrom("brazos")));
  assert.strictEqual(line.querySelector(".learn-review-help-mark").getAttribute("aria-label"), de.cardBaseWhy, "the same question mark as the other way");
  const back = line.querySelector(".text-link");
  assert.strictEqual(back.textContent, "brazos", "the form met is the link, as a corrected word's in a reading");
  assert.ok(host.querySelector(".card-base").hidden, "no suggestion while the word is its base form");
  /* Put back: the word as met, its meanings written anew, and the
     suggestion's line takes it the other way. */
  back.click();
  assert.strictEqual(term.value, "brazos");
  await new Promise((done) => setTimeout(done, 0));
  assert.strictEqual(fieldsIn(host)[1].value, "Arme");
  assert.ok(line.hidden);
  const hint = host.querySelector(".card-base");
  assert.ok(!hint.hidden);
  assert.strictEqual(hint.querySelector(".card-base-value").textContent, "el brazo");
  const shown = [...hint.querySelector(".card-notice-text").childNodes].filter((node) => !node.hidden).map((node) => node.textContent).join("");
  assert.strictEqual(shown, `${de.cardBase}: el brazo`, "short, the base form the link");
  hint.querySelector(".card-base-take").click();
  assert.strictEqual(term.value, "el brazo");
  assert.ok(!line.hidden, "said again, as the card opened");
  await new Promise((done) => setTimeout(done, 0));
  assert.strictEqual(fieldsIn(host)[1].value, "der Arm");
  assert.deepStrictEqual(written, ["brazos", "el brazo"], "written anew each way");
});

test("an article put before the word is said as well: it can be wrong", () => {
  const { host } = show({ ...CARD, term: "el gato", seen: "gato", meanings: lines("Katze") });
  assert.ok(undoLine(host).textContent.startsWith(de.cardBasedFrom("gato")));
});

test("a verb's card from a reading says the form met; the word typed over, the line goes", () => {
  const { host, boxes } = show({ ...CARD, seen: "anduvo" });
  const line = undoLine(host);
  assert.ok(!line.hidden);
  assert.strictEqual(line.querySelector(".text-link").textContent, "anduvo");
  boxes[0].value = "caminar";
  boxes[0].dispatchEvent(new window.Event("input"));
  assert.ok(line.hidden);
});

test("a word as it was met, or a card corrected, says nothing about a base form", () => {
  assert.ok(undoLine(show({ ...CARD, seen: "andar" }).host)?.hidden ?? true, "met as it stands");
  assert.ok(undoLine(show({ ...CARD, seen: "Andar" }).host)?.hidden ?? true, "only its capital");
  assert.ok(undoLine(show(CARD).host)?.hidden ?? true, "nothing met");
});

/* A blank card says which field is the word and which its meaning: with
   only the note beside them named, a reader wrote the word into the note
   (the test persona Lúcia, 2026-12-16). The words are the vocabulary's
   own columns. */
test("a blank card names its word and meaning fields as the vocabulary does", () => {
  const blank = { term: "", termLanguage: "es", meanings: lines(""), meaningLanguage: "de", note: "", choices: ["es"], free: true };
  const { host } = show(blank);
  assert.strictEqual(host.querySelector(".card-noted > .card-box").placeholder, de.vocabularyWord);
  assert.strictEqual(host.querySelector(".card-meaning").placeholder, de.vocabularyMeaning);
  assert.strictEqual(host.querySelector(".card-aside").placeholder, de.cardAside, "the note keeps its own");
  host.remove();
});
