/* The phone's four areas (author 2026-11-24, learning its own since
   2026-12-03): the translation, the vocabulary, learning and the settings
   side by side in a bar, each kept where the reader left it while another
   is shown, the one last shown kept for the next start; a plus beside the
   translation and one beside the vocabulary (author 2026-12-06). */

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

const { AREAS, areaShown, phoneAreas, showArea } = await import("../../src/ui/phone-areas.js");
const { INTERFACE_LANGUAGES, labels } = await import("../../src/ui/labels.js");
const { loadSettings, saveSettings } = await import("../../src/platform/store.js");
const { normalizeSettings } = await import("../../src/settings.js");
const { icon } = await import("../../src/ui/icons.js");

/* Two sheets standing in for the vocabulary's and the settings', built
   when first asked for as the real ones are. */
function setUp() {
  document.body.replaceChildren();
  const built = { vocabulary: 0, learning: 0, settings: 0 };
  const again = [];
  const open = Object.fromEntries(["vocabulary", "learning", "settings"].map((area) => [area, async (repeat) => {
    if (repeat) again.push(area);
    if (document.querySelector(`[data-area-sheet="${area}"]`)) return;
    built[area] += 1;
    const sheet = document.createElement("div");
    sheet.dataset.areaSheet = area;
    sheet.append(document.createElement("input"));
    document.body.append(sheet);
  }]));
  const plus = document.createElement("button");
  plus.id = "fresh";
  const card = document.createElement("button");
  card.id = "blank-card";
  const bar = phoneAreas({ text: labels("de", "ios"), actions: { translation: plus, vocabulary: card }, open });
  document.body.append(bar);
  return { bar, built, again };
}

test("every interface language names the four areas", () => {
  for (const code of INTERFACE_LANGUAGES) {
    const text = labels(code, "ios");
    for (const area of AREAS) assert.ok(text.phoneAreas?.[area], `${code}: ${area}`);
  }
});

test("an area shown keeps the others where they were, and is the one the app opens on", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"] }));
  const { bar, built, again } = setUp();
  assert.deepStrictEqual([...bar.querySelectorAll(".phone-area")].map((node) => node.getAttribute("aria-label")), ["Übersetzung", "Vokabular", "Lernen", "Einstellungen"]);
  assert.ok([...bar.querySelectorAll(".phone-area")].every((node) => !node.textContent.trim()), "symbols alone");
  const pairs = [...bar.querySelectorAll(".phone-area-pair")].map((pair) => [...pair.children].map((node) => node.dataset.area || node.id));
  assert.deepStrictEqual(pairs, [["translation", "fresh"], ["vocabulary", "blank-card"]], "a plus joined to the translation, one to the vocabulary");

  bar.querySelector('[data-area="vocabulary"]').click();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.strictEqual(areaShown(), "vocabulary");
  assert.strictEqual(bar.querySelector('[aria-selected="true"]').dataset.area, "vocabulary");
  const words = document.querySelector('[data-area-sheet="vocabulary"]');
  words.querySelector("input").value = "typed";

  await showArea("settings");
  assert.strictEqual(words.hidden, true, "hidden, not closed");
  assert.strictEqual(document.querySelector('[data-area-sheet="settings"]').hidden, false);
  await showArea("vocabulary");
  assert.strictEqual(words.hidden, false);
  assert.strictEqual(words.querySelector("input").value, "typed", "still where it was left");
  assert.deepStrictEqual(built, { vocabulary: 1, learning: 0, settings: 1 }, "each built once");
  await showArea("learning");
  assert.strictEqual(words.hidden, true);
  assert.strictEqual(document.querySelector('[data-area-sheet="learning"]').hidden, false);
  assert.strictEqual(bar.querySelector('.phone-area[data-area="learning"] svg').innerHTML, icon("learn").innerHTML, "learning's symbol");
  await showArea("vocabulary");
  assert.strictEqual((await loadSettings()).phoneArea, "vocabulary", "kept for the next start");

  /* A tap on the area shown takes it back to its start. */
  await showArea("vocabulary");
  assert.deepStrictEqual(again, ["vocabulary"]);

  /* A reading from outside shows the translation without changing what
     the app opens on. */
  await showArea("translation", { remember: false });
  assert.strictEqual(words.hidden, true);
  assert.strictEqual((await loadSettings()).phoneArea, "vocabulary");
});

/* Measured 2026-12-02: told as a change of the settings, every switch
   had each area built draw itself anew — the vocabulary its whole list —
   and the next tap waited for it. The area is written down, not told. */
test("switching areas tells no change of the settings", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"] }));
  const { onSettingsChanged } = await import("../../src/platform/windows.js");
  let told = 0;
  const stop = await onSettingsChanged(() => { told += 1; });
  setUp();
  await showArea("translation");
  await showArea("vocabulary");
  await showArea("settings");
  await showArea("translation");
  stop();
  assert.strictEqual(told, 0);
  assert.strictEqual((await loadSettings()).phoneArea, "translation", "still kept for the next start");
});

test("an area asked for while another is still being built does not come up over the one asked for last", async () => {
  document.body.replaceChildren();
  let release = null;
  const slow = new Promise((resolve) => { release = resolve; });
  const open = {
    vocabulary: async () => {
      await slow;
      if (document.querySelector('[data-area-sheet="vocabulary"]')) return;
      const sheet = document.createElement("div");
      sheet.dataset.areaSheet = "vocabulary";
      document.body.append(sheet);
    },
  };
  document.body.append(phoneAreas({ text: labels("de", "ios"), actions: {}, open }));
  await showArea("translation", { remember: false });
  const first = showArea("vocabulary", { remember: false });
  const second = showArea("translation", { remember: false });
  release();
  await Promise.all([first, second]);
  assert.strictEqual(areaShown(), "translation");
  assert.strictEqual(document.querySelector('[data-area-sheet="vocabulary"]').hidden, true, "the vocabulary stays away");
  assert.strictEqual(document.querySelector('.phone-area[aria-selected="true"]').dataset.area, "translation");
});
