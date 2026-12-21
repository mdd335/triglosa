/* The phone asks whether something was copied only while the clipboard's
   button is in sight (author 2026-12-20). */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true, url: "http://localhost/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;
globalThis.localStorage = dom.window.localStorage;
globalThis.TRIGLOSA_SYSTEM = "ios";

const { showArea } = await import("../../src/ui/phone-areas.js");
const { watchPaste } = await import("../../src/ui/paste-watch.js");

const settled = () => new Promise((done) => setImmediate(done));

test("the clipboard is asked about only while its button is in sight", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let hidden = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  const toFront = (front) => {
    hidden = !front;
    document.dispatchEvent(new dom.window.Event("visibilitychange"));
  };
  let asked = 0;
  let copied = "";
  const watch = watchPaste(async () => { asked += 1; return copied; });
  const asks = async (during) => {
    const before = asked;
    await during();
    await settled();
    return asked - before;
  };
  const moments = () => t.mock.timers.tick(4500);

  assert.strictEqual(await asks(() => { watch.refresh(); moments(); }), 0, "no button, no question");

  const button = document.createElement("button");
  button.dataset.source = "clipboard";
  document.body.append(button);
  assert.strictEqual(await asks(() => watch.refresh()), 1, "asked at once");
  assert.strictEqual(button.disabled, true);
  assert.strictEqual(watch.held(), false);
  assert.strictEqual(await asks(() => watch.refresh()), 0, "a drawing more asks nothing more");

  copied = "text";
  assert.strictEqual(await asks(moments), 3, "asked again while it stands");
  assert.strictEqual(button.disabled, false);

  await showArea("settings", { remember: false });
  assert.strictEqual(await asks(moments), 0, "another area");
  await showArea("translation", { remember: false });
  assert.strictEqual(await asks(() => watch.refresh()), 1, "back at the translation");

  assert.strictEqual(await asks(() => { toFront(false); moments(); }), 0, "the app behind another");
  assert.strictEqual(await asks(() => toFront(true)), 1, "in front again");

  button.remove();
  assert.strictEqual(await asks(moments), 0, "a reading in its place");
});
