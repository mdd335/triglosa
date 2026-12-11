/* A finger on a chart: the page's until it moves sideways or is held. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"chart\"></div>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;

const { scrubbing } = await import("../../src/ui/scrub.js");

function setup() {
  const chart = document.createElement("div");
  const seen = [];
  scrubbing(chart, (event) => seen.push(["show", event.clientX]), () => seen.push(["hide"]));
  const pointer = (type, x, y, pointerType = "touch") => chart.dispatchEvent(Object.assign(new window.Event(type), { clientX: x, clientY: y, pointerType }));
  const touch = (x, y) => {
    const event = new window.Event("touchmove", { cancelable: true });
    event.touches = [{ clientX: x, clientY: y }];
    chart.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { seen, pointer, touch };
}

test("a pointer shows at once and hides on leaving", () => {
  const { seen, pointer } = setup();
  pointer("pointermove", 10, 5, "mouse");
  pointer("pointerleave", 10, 5, "mouse");
  assert.deepStrictEqual(seen, [["show", 10], ["hide"]]);
});

test("a finger moved up or down scrolls the page and shows nothing", () => {
  const { seen, pointer, touch } = setup();
  pointer("pointerdown", 10, 10);
  assert.strictEqual(touch(11, 30), false);
  pointer("pointermove", 11, 30);
  pointer("pointercancel", 11, 30);
  assert.deepStrictEqual(seen, []);
});

test("a finger moved sideways is the chart's, the page held still until it is lifted", () => {
  const { seen, pointer, touch } = setup();
  pointer("pointerdown", 10, 10);
  pointer("pointermove", 20, 11);
  assert.strictEqual(touch(20, 11), true);
  /* Drifting up or down afterwards keeps it. */
  pointer("pointermove", 24, 60);
  assert.strictEqual(touch(24, 60), true);
  pointer("pointerup", 24, 60);
  assert.deepStrictEqual(seen, [["show", 20], ["show", 24], ["hide"]]);
});

test("a finger held still means the chart", async () => {
  const { seen, pointer } = setup();
  pointer("pointerdown", 10, 10);
  assert.deepStrictEqual(seen, []);
  await new Promise((done) => setTimeout(done, 250));
  assert.deepStrictEqual(seen, [["show", 10]]);
  pointer("pointerup", 10, 10);
  assert.deepStrictEqual(seen.at(-1), ["hide"]);
});
