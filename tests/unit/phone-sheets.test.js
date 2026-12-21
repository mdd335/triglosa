/* The phone's two sheets over the reading: the first steps, and the
   question whether texts may go to the AI model, asked once for each
   address before the first one goes. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true, url: "http://localhost/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;
globalThis.localStorage = dom.window.localStorage;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.TRIGLOSA_SYSTEM = "ios";

const { askModelConsent, closePhoneSheets, leaveWelcome, openWelcomeSheet, offerPasteSetting, phoneWelcomeView } = await import("../../src/ui/phone-sheets.js");
const { INTERFACE_LANGUAGES, labels } = await import("../../src/ui/labels.js");
const { loadSettings, saveSettings } = await import("../../src/platform/store.js");
const { modelConsentFor, normalizeSettings } = await import("../../src/settings.js");

test("the phone's first steps show the example and say what the plus does", () => {
  for (const code of INTERFACE_LANGUAGES) {
    const text = labels(code, "ios");
    const view = phoneWelcomeView(text, code);
    const steps = [...view.querySelectorAll(".welcome-steps li")];
    assert.strictEqual(steps.length, 6, code);
    const setup = [...view.querySelectorAll("ol.welcome-steps li")];
    assert.strictEqual(setup.length, 3, `${code}: languages, model and getting started`);
    assert.strictEqual(setup[0].textContent, text.welcome.languages((word) => word).join(""), `${code}: the languages in a computer's words`);
    assert.deepStrictEqual(setup.slice(0, 2).map((item) => item.querySelectorAll(".text-link").length), [1, 1], `${code}: "settings" a link`);
    assert.ok(setup[2].textContent.startsWith(text.welcome.start.title), `${code}: getting started, as on a computer`);
    assert.ok(setup[2].textContent.includes(text.phoneAreas.learning), `${code}: where cards are practised`);
    assert.deepStrictEqual([...setup[2].querySelectorAll(".inline-icon")].map((node) => node.classList.contains("in-bar")),
      [false, true, true], `${code}: the card's symbol as a word has it, the vocabulary's and learning's as the bar has them`);
    assert.deepStrictEqual([...view.querySelectorAll(".label")].slice(0, 2).map((node) => node.textContent),
      [text.welcomePhone.setup, text.welcomePhone.start], `${code}: setting up first`);
    const ways = [...view.querySelectorAll("ul.welcome-steps li")];
    assert.strictEqual(ways.length, 3, `${code}: the ways in, unnumbered`);
    assert.strictEqual(ways.at(-1).textContent, text.welcomePhone.control, `${code}: the Control Center last`);
    assert.doesNotMatch(ways.map((node) => node.textContent).join("\n"), /^(Oder|Or|O|Ou|Oppure|Или) /m, `${code}: each way stands alone`);
    assert.ok(view.querySelector("ul li").querySelector(".inline-icon.in-bar svg"), `${code}: the plus drawn in its sentence, in the bar's colour`);
    assert.ok(!view.textContent.includes(text.pasteHint), `${code}: not before iOS has asked at all`);
    assert.ok(view.querySelector(".welcome-example .words"), `${code}: the example`);
    assert.doesNotMatch(view.textContent, /⌘|Ctrl|menu bar|Menüleiste/, code);
  }
});

test("how iOS stops asking is offered in a sheet that opens the iPhone's settings or goes away", () => {
  const text = labels("de", "ios");
  offerPasteSetting(normalizeSettings({ languages: ["de", "en"] }));
  const sheet = document.querySelector(".phone-sheet");
  assert.ok(sheet.textContent.includes(text.pasteHint));
  assert.deepStrictEqual([...sheet.querySelectorAll(".phone-consent button")].map((node) => node.textContent),
    [text.pasteOpen, text.pasteLater]);
  [...sheet.querySelectorAll(".phone-consent button")].at(-1).click();
  assert.strictEqual(document.querySelector(".phone-sheet"), null);
});

test("closing the first steps on a phone is having seen them", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "en"] }));
  await openWelcomeSheet();
  const sheet = document.querySelector(".phone-sheet");
  assert.ok(sheet);
  /* No line at the top: the way back is the page's first thing. */
  assert.strictEqual(sheet.querySelector(".settings-sheet-bar"), null);
  sheet.querySelector('.way-back[data-back="close"]').click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.strictEqual(document.querySelector(".phone-sheet"), null);
  assert.strictEqual((await loadSettings()).welcome, false);
});

/* At the first start there is nothing to go back to: the sheet is left by
   a button at its foot that gets started (author 2026-12-08). */
test("at the first start the first steps end in a button that gets started, with no way back", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "en"] }));
  await openWelcomeSheet({ first: true });
  const sheet = document.querySelector(".phone-sheet");
  assert.strictEqual(sheet.querySelector(".way-back"), null);
  const go = sheet.querySelector(".phone-sheet-body > .phone-consent-buttons > .phone-consent-allow");
  assert.strictEqual(go.textContent, labels("de", "ios").welcomePhone.go);
  go.click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.strictEqual(document.querySelector(".phone-sheet"), null);
  assert.strictEqual((await loadSettings()).welcome, false);
  for (const code of INTERFACE_LANGUAGES) assert.ok(labels(code, "ios").welcomePhone.go, code);
});

/* The first steps say to tap the plus beside the translation: doing so
   leaves them as their own button does, so the field the plus opens is
   seen. Any other sheet is left standing. */
test("the bar's plus leaves the first steps as their button does", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "en"] }));
  await openWelcomeSheet({ first: true });
  assert.ok(document.querySelector(".phone-sheet"));
  await leaveWelcome();
  assert.strictEqual(document.querySelector(".phone-sheet"), null);
  assert.strictEqual((await loadSettings()).welcome, false);
  offerPasteSetting(await loadSettings());
  await leaveWelcome();
  assert.ok(document.querySelector(".phone-sheet"), "not another sheet");
  closePhoneSheets();
});

test("the phone's page rules reach nothing in the example", () => {
  const fs = globalThis.process.getBuiltinModule("node:fs");
  const css = fs.readFileSync(new URL("../../src/ui/style.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap(([, list]) => list.split(","))
    .map((one) => one.trim()).filter((one) => /(^|\s)\.phone-welcome(\s|$)/.test(one));
  assert.ok(selectors.length > 1, "the page's rules found");
  const view = phoneWelcomeView(labels("de", "ios"), "de");
  document.body.append(view);
  for (const selector of selectors) {
    const inside = [...document.querySelectorAll(selector)].filter((node) => node.closest(".welcome-example"));
    assert.strictEqual(inside.length, 0, selector);
  }
  view.remove();
});

/* A link to the settings, or another area tapped, leaves the first steps
   standing in the translation's area, found again there (author
   2026-12-08). */
test("the first steps on a phone belong to the translation's area", async () => {
  const { areaShown, showArea } = await import("../../src/ui/phone-areas.js");
  await saveSettings(normalizeSettings({ languages: ["de", "en"] }));
  await showArea("settings", { remember: false });
  await openWelcomeSheet();
  assert.strictEqual(areaShown(), "translation", "shown where they belong");
  const sheet = document.querySelector(".phone-sheet");
  assert.strictEqual(sheet.dataset.areaSheet, "translation");
  assert.ok(!sheet.hidden);
  await showArea("settings", { remember: false });
  assert.ok(sheet.hidden, "out of the way in another area");
  await showArea("translation", { remember: false });
  assert.ok(!sheet.hidden, "and back on the translation's button");
  closePhoneSheets();
});

test("the answer about the model is kept with its address, and another address is asked again", async () => {
  const settings = await saveSettings(normalizeSettings({ languages: ["en", "es"], endpoint: "https://openrouter.ai/api/v1" }));
  assert.strictEqual(modelConsentFor(settings), null, "not asked yet");
  const asked = askModelConsent(settings);
  const sheet = document.querySelector(".phone-consent");
  assert.ok(sheet.textContent.includes("openrouter.ai"), "names where the texts go");
  assert.strictEqual(sheet.querySelector("h1"), null, "the title once, over the question");
  assert.strictEqual(document.querySelectorAll(".phone-sheet h1").length, 1);
  assert.strictEqual(document.querySelector(".phone-sheet .way-back"), null, "answered, not left");
  sheet.querySelector(".phone-consent-allow").click();
  assert.strictEqual(await asked, true);
  const after = await loadSettings();
  assert.deepStrictEqual(after.modelConsent, { host: "openrouter.ai", allowed: true });
  assert.strictEqual(modelConsentFor(after), true);
  assert.strictEqual(modelConsentFor({ ...after, endpoint: "https://api.example.com/v1" }), null, "another address, asked again");
  const declined = askModelConsent(after);
  [...document.querySelectorAll(".phone-consent button")].at(-1).click();
  assert.strictEqual(await declined, false);
  assert.strictEqual(modelConsentFor(await loadSettings()), false);
});

test("an answer about the model given while the settings stand open is not undone by the next change there", async () => {
  /* A text handed over from another app reaches the model's question while
     the settings sheet lies over the reading; the sheet had read the settings
     before the answer was written. */
  const { openSettingsSheet } = await import("../../src/ui/settings-sheet.js");
  await saveSettings(normalizeSettings({ languages: ["en", "es"], endpoint: "https://openrouter.ai/api/v1", underline: true }));
  await openSettingsSheet("translation");
  const asked = askModelConsent(await loadSettings());
  document.querySelector(".phone-consent-allow").click();
  assert.strictEqual(await asked, true);
  await new Promise((resolve) => setTimeout(resolve, 20));

  const sheet = document.querySelector(".settings-sheet:not(.phone-sheet)");
  const toggle = [...sheet.querySelectorAll("input[role=switch]")]
    .find((node) => node.closest(".field")?.textContent.includes(labels("en", "ios").underline));
  assert.ok(toggle, "the underline switch");
  toggle.checked = false;
  toggle.dispatchEvent(new window.Event("change"));
  await new Promise((resolve) => setTimeout(resolve, 20));

  const after = await loadSettings();
  assert.strictEqual(after.underline, false, "the change made in the sheet");
  assert.strictEqual(modelConsentFor(after), true, "the answer still there");
  /* On a page, the way back leads to the list, and the list, an area of
     its own, has none. */
  sheet.querySelector('.way-back[data-back="step"]').click();
  assert.strictEqual(sheet.querySelector(".way-back"), null);
  const { closeSettingsSheet } = await import("../../src/ui/settings-sheet.js");
  closeSettingsSheet();
});

test("a reading handed over from outside puts a standing card and the settings away", async () => {
  /* The share menu or a Control Center button hands a text over while a card
     or the settings lie over the reading; the reading would stand unseen. */
  const { openSettingsSheet, closeSettingsSheet } = await import("../../src/ui/settings-sheet.js");
  const { openCardLayer, closeCardLayer } = await import("../../src/ui/card-layer.js");
  await saveSettings(normalizeSettings({ languages: ["de", "en"] }));
  await openSettingsSheet();
  assert.ok(document.querySelector(".settings-sheet:not(.phone-sheet):not(.card-layer)"), "the settings");
  closeSettingsSheet();
  assert.strictEqual(document.querySelector(".settings-sheet:not(.phone-sheet):not(.card-layer)"), null, "the settings gone");
  closeSettingsSheet();

  await openCardLayer({ id: "a", free: true, termLanguage: "en", term: "", meaning: "", explanation: "", choices: ["en"], reader: "de" });
  assert.ok(document.querySelector(".card-layer"), "the card");
  closeCardLayer();
  assert.strictEqual(document.querySelector(".card-layer"), null, "the card gone");
  closeCardLayer();
  await openSettingsSheet();
  assert.ok(document.querySelector(".settings-sheet:not(.phone-sheet):not(.card-layer)"), "the settings open again");
  closeSettingsSheet();
});

test("a card opened over a card keeps the old one until the new one is drawn", async () => {
  /* The clipboard's button on a blank card: the reading must not show
     through while the new card is built. */
  const { openCardLayer, closeCardLayer } = await import("../../src/ui/card-layer.js");
  await saveSettings(normalizeSettings({ languages: ["de", "en"] }));
  const blank = { free: true, termLanguage: "en", term: "", meaning: "", explanation: "", choices: ["en"], reader: "de" };
  await openCardLayer({ ...blank, id: "a" });
  const opening = openCardLayer({ ...blank, id: "b", term: "copied" });
  assert.strictEqual(document.querySelectorAll(".card-layer").length, 1, "the old card still stands");
  await opening;
  const layers = document.querySelectorAll(".card-layer");
  assert.strictEqual(layers.length, 1, "one card");
  assert.strictEqual(layers[0].querySelector(".card-box").value, "copied", "the new one");
  closeCardLayer();
  assert.strictEqual(document.querySelector(".card-layer"), null);
});

test("on a phone the settings' list names the other apps' page in full, there being room", () => {
  for (const code of INTERFACE_LANGUAGES) {
    const text = labels(code, "ios");
    assert.strictEqual(text.groupReadingEntry, text.groupReading, code);
  }
});

test("a reading from outside puts the first steps and the note about pasting away, not as seen", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "en"], welcome: true }));
  await openWelcomeSheet();
  offerPasteSetting(normalizeSettings({ languages: ["de", "en"] }));
  assert.strictEqual(document.querySelectorAll(".phone-sheet").length, 2);
  closePhoneSheets();
  assert.strictEqual(document.querySelector(".phone-sheet"), null);
  assert.strictEqual((await loadSettings()).welcome, true, "the first steps come back at the next start");
  await openWelcomeSheet();
  assert.ok(document.querySelector(".phone-sheet"), "and can be opened again");
  closePhoneSheets();
});

test("the question before the model stays for a reading from outside, which waits on the same answer", async () => {
  const settings = await saveSettings(normalizeSettings({ languages: ["en", "es"], endpoint: "https://api.example.org/v1" }));
  const first = askModelConsent(settings);
  closePhoneSheets();
  const second = askModelConsent(settings);
  assert.strictEqual(document.querySelectorAll(".phone-consent").length, 1, "one question, not two");
  document.querySelector(".phone-consent-allow").click();
  assert.deepStrictEqual(await Promise.all([first, second]), [true, true]);
});

/* The clipboard's button only on a blank card, named, until it is used or
   anything is written into the card (author 2026-11-19, back since
   2026-12-06): one that came with text — copied, from the Control Center,
   the plus held — has nothing to fetch (author 2026-11-24). */
test("a blank card offers its clipboard button until it is used or written past", async () => {
  const { openCardLayer, closeCardLayer } = await import("../../src/ui/card-layer.js");
  await saveSettings(normalizeSettings({ languages: ["de", "en"] }));
  const blank = { free: true, termLanguage: "en", term: "", meaning: "", explanation: "", choices: ["en"], reader: "de" };
  const fetched = [];
  await openCardLayer({ ...blank, id: "a" }, { fromCopied: () => fetched.push("copied") });
  const paste = document.querySelector(".card-layer .sheet-top .card-paste");
  assert.ok(paste, "a blank card has it, at the top");
  assert.ok(INTERFACE_LANGUAGES.some((code) => labels(code, "ios").fromClipboard === paste.textContent), "with its word");
  assert.strictEqual(document.querySelector(".card-layer").style.visibility, "", "seen once drawn");
  paste.click();
  assert.deepStrictEqual(fetched, ["copied"]);
  assert.strictEqual(document.querySelector(".card-layer .card-paste"), null, "gone once used");
  closeCardLayer();

  await openCardLayer({ ...blank, id: "b" }, { fromCopied: () => {} });
  const field = document.querySelector(".card-layer textarea");
  field.value = "w";
  field.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.strictEqual(document.querySelector(".card-layer .card-paste"), null, "gone once written past");
  closeCardLayer();

  await openCardLayer({ ...blank, id: "c", term: "copied" }, { fromCopied: () => {} });
  assert.strictEqual(document.querySelector(".card-layer .card-paste"), null, "a card with text has not");
  closeCardLayer();
});

/* A new card's way out lets it go unsaved: it says so. */
test("a new card's way out is named as discarding it", async () => {
  const { openCardLayer, closeCardLayer } = await import("../../src/ui/card-layer.js");
  await saveSettings(normalizeSettings({ languages: ["de", "en"] }));
  await openCardLayer({ free: true, termLanguage: "en", term: "", meaning: "", explanation: "", choices: ["en"], reader: "de", id: "c" });
  const said = document.querySelector(".card-layer .sheet-top > .way-back").textContent;
  /* In whichever interface language the page is in. */
  assert.ok(INTERFACE_LANGUAGES.some((code) => labels(code, "ios").cardDiscard === said), said);
  assert.strictEqual(labels("de", "ios").cardDiscard, "Verwerfen");
  closeCardLayer();
});

test("on the phone a card stands over its area's page, whichever was built first", () => {
  const fs = globalThis.process.getBuiltinModule("node:fs");
  const css = fs.readFileSync(new URL("../../src/ui/style.css", import.meta.url), "utf8");
  const page = new JSDOM(`<!doctype html><html data-system="ios"><head><style>${css}</style></head><body>
    <div class="settings-sheet card-layer" data-area-sheet="vocabulary"></div>
    <div class="settings-sheet learn-sheet" data-area-sheet="vocabulary"></div>
    <div class="settings-sheet learn-sheet learn-sheet-over" data-area-sheet="vocabulary"></div>
  </body></html>`, { pretendToBeVisual: true });
  const [card, vocabulary, over] = [...page.window.document.body.children].map((node) => Number(page.window.getComputedStyle(node).zIndex));
  assert.ok(card > vocabulary, `card ${card}, vocabulary ${vocabulary}`);
  assert.ok(over > card, `vocabulary laid over ${over}, card ${card}`);
});
