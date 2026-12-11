/* A story that failed is asked again with the model as the reader has set it
   since (src/ui/learn-page.js): on the phone the settings lie over the same
   page and tell it of their change directly. */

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
globalThis.TRIGLOSA_SYSTEM = "ios";

const { emptyMemory, withCard } = await import("../../src/memory.js");
const { saveSettings } = await import("../../src/platform/store.js");
const { normalizeSettings } = await import("../../src/settings.js");
const { settingsChanged } = await import("../../src/platform/windows.js");
const { learnPage: openLearnPage } = await import("../../src/ui/learn-page.js");

/* Every page a test opens is stopped after it, failed or not: its reviews
   look again every half minute, which would keep this file from ending.
   One stopped already is not stopped twice. */
const started = [];
const learnPage = async (...args) => {
  const page = await openLearnPage(...args);
  const stop = page.stop;
  let stopped = false;
  page.stop = () => {
    if (!stopped) stop();
    stopped = true;
  };
  started.push(page);
  return page;
};
test.afterEach(() => {
  while (started.length) started.pop().stop();
});

const withModel = (endpoint) => normalizeSettings({
  languages: ["de", "es"], welcome: false, endpoint, model: "m", modelConsent: { host: new URL(endpoint).host, allowed: true },
});

test("a story that failed is asked again from the model the reader set meanwhile", async () => {
  await saveSettings(withModel("http://old.test/v1"));
  let memory = emptyMemory();
  for (const [word, meaning] of [["el cajón", "Schublade"], ["la cocina", "Küche"]]) {
    memory = withCard(memory, { language: "es", word, now: Date.now() - 3600e3, card: { meaning, note: "" } });
  }
  localStorage.setItem("triglosa.memory", JSON.stringify(memory));
  const asked = [];
  const before = globalThis.fetch;
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    throw new Error("offline");
  };
  try {
    const root = document.createElement("div");
    document.body.append(root);
    await learnPage({ root, makeCard: () => {}, inWindow: false });
    root.querySelector(".learn-today-row").click();
    root.querySelector(".learn-way button[data-icon=story]").click();
    await new Promise((done) => setTimeout(done, 200));
    assert.ok(asked.length && asked.every((url) => url.startsWith("http://old.test")), "the first story asked the old address");
    const seen = asked.length;
    await saveSettings(withModel("http://new.test/v1"));
    await settingsChanged();
    await new Promise((done) => setTimeout(done, 50));
    const again = root.querySelector(".practice-fault ~ .learn-review-bar button, .learn-review-bar button[data-primary]");
    assert.ok(again, "the failed page offers another try");
    again.click();
    await new Promise((done) => setTimeout(done, 200));
    assert.ok(asked.slice(seen).length && asked.slice(seen).every((url) => url.startsWith("http://new.test")), "the second try asked the new address");
  } finally {
    globalThis.fetch = before;
  }
});
