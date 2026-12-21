/* The phone's settings sheet (src/ui/settings-sheet.js): it stays open as
   an area, so what the vocabulary changes — an import on its own page, a
   sync — is drawn anew in it, as the computer's settings window does. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true, url: "http://localhost/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;
globalThis.localStorage = dom.window.localStorage;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.KeyboardEvent = dom.window.KeyboardEvent;

const { emptyMemory, withCard } = await import("../../src/memory.js");
const { saveSettings } = await import("../../src/platform/store.js");
const { createMemoryStore } = await import("../../src/platform/memory.js");
const { normalizeSettings } = await import("../../src/settings.js");
const { labels } = await import("../../src/ui/labels.js");
const { settingsView, showSynced } = await import("../../src/ui/settings-view.js");
const { openSettingsSheet, closeSettingsSheet } = await import("../../src/ui/settings-sheet.js");

test("words imported while the sheet stands bring their language's switch for imported words", async () => {
  await saveSettings(normalizeSettings({ languages: ["de", "es"], welcome: false }));
  localStorage.setItem("triglosa.memory", JSON.stringify(withCard(emptyMemory(), { language: "es", word: "el cajón", card: { meaning: "Schublade", note: "" } })));
  await openSettingsSheet("learning");
  const own = labels("de").learnOwnFirst;
  const shows = () => document.body.textContent.includes(own);
  assert.ok(!shows(), "nothing imported yet");
  await createMemoryStore().change((memory) => {
    const next = withCard(memory, { language: "es", word: "la olla", card: { meaning: "Topf", note: "" } });
    const id = Object.keys(next.words).find((key) => next.words[key].word === "la olla");
    return { ...next, words: { ...next.words, [id]: { ...next.words[id], imported: true } } };
  });
  for (let tries = 0; tries < 50 && !shows(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(shows(), "drawn anew with the switch");
  closeSettingsSheet();
});

test("a sync says its time in the page that stands; only a lasting fault draws the sheet anew", async () => {
  const settings = normalizeSettings({ languages: ["de", "es"], sync: { on: true, place: "folder", folder: "/x" } });
  const at = new Date(2026, 0, 5, 9, 7).getTime();
  const view = settingsView({ settings, apiKey: "", synced: { at, ok: true } }, {});
  const page = view.querySelector('[data-page="sync"].settings-page');
  const before = [...page.children];
  assert.ok(showSynced({ at: at + 60000, ok: true, others: [{ system: "mac", written: at }] }));
  assert.ok(page.textContent.includes("09:08") && !page.textContent.includes("09:07 Uhr."), page.textContent);
  assert.deepStrictEqual([...page.children], before, "nothing drawn anew");
  assert.ok(showSynced({ at, ok: false, fault: "folder", troubled: 1 }), "one fault alone is only said");
  assert.ok(!showSynced({ at, ok: false, fault: "folder", troubled: 2 }), "the mark in the list takes a drawing");
});

test.after(() => dom.window.close());
