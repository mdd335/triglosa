/* The question mark's card: where it opens, and how it stays under the
   pointer. jsdom lays nothing out, so the places are given to it. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;

const { helpMark } = await import("../../src/ui/help-mark.js");

const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });

/* A mark at the right end of a line 400px wide, its card hanging below it
   with its right edge at the mark's: `cardHeight` tall, in a window
   `windowHeight` tall. */
function laidOut({ markTop, cardHeight, windowHeight }) {
  const holder = helpMark("Erklärung", "Text");
  document.querySelector("#app").replaceChildren(holder);
  const mark = holder.querySelector(".learn-review-help-mark");
  const card = holder.querySelector(".learn-review-help-card");
  Object.defineProperty(window, "innerHeight", { value: windowHeight, configurable: true });
  const markRect = rect(378, markTop, 22, 22);
  const box = rect(378, markTop, 22, 22);
  Object.defineProperty(card, "offsetParent", { value: holder, configurable: true });
  Object.defineProperty(card, "offsetLeft", { get: () => (card.style.left ? parseFloat(card.style.left) : 60 - box.left), configurable: true });
  Object.defineProperty(mark, "offsetParent", { value: holder, configurable: true });
  Object.defineProperty(mark, "offsetLeft", { value: 0, configurable: true });
  holder.getBoundingClientRect = () => box;
  mark.getBoundingClientRect = () => markRect;
  card.getBoundingClientRect = () => {
    if (!card.classList.contains("beside")) return rect(60, markTop + 28, 344, cardHeight);
    const width = parseFloat(card.style.width);
    /* Narrower, it is taller. */
    const height = Math.round(cardHeight * 344 / width);
    const top = box.top + parseFloat(card.style.top || "0");
    return rect(box.left + parseFloat(card.style.left), top, width, height);
  };
  return { holder, mark, card };
}

test("a card that fits below its mark hangs below it", () => {
  const { mark, card } = laidOut({ markTop: 40, cardHeight: 200, windowHeight: 600 });
  mark.click();
  assert.strictEqual(mark.getAttribute("aria-expanded"), "true");
  assert.ok(!card.classList.contains("beside"));
  assert.strictEqual(card.style.top, "");
});

test("a card that would not fit below stands beside the mark, its left edge where it was", () => {
  const { mark, card } = laidOut({ markTop: 300, cardHeight: 200, windowHeight: 450 });
  mark.click();
  assert.ok(card.classList.contains("beside"));
  const placed = card.getBoundingClientRect();
  assert.strictEqual(placed.left, 60, "the left edge stays");
  assert.strictEqual(placed.right, 378 - 6, "the right edge just before the mark");
  assert.ok(placed.bottom <= 450 - 8, "whole above the window's foot");
  assert.ok(placed.top <= 300, "no lower than the mark");
});

test("beside the mark, the card's top is level with it where it fits from there", () => {
  const { mark, card } = laidOut({ markTop: 200, cardHeight: 220, windowHeight: 450 });
  mark.click();
  assert.ok(card.classList.contains("beside"));
  assert.strictEqual(card.getBoundingClientRect().top, 199);
});

test("opened again where there is room, the card is below its mark again", () => {
  const { mark, card } = laidOut({ markTop: 300, cardHeight: 200, windowHeight: 450 });
  mark.click();
  assert.ok(card.classList.contains("beside"));
  mark.click();
  Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
  mark.click();
  assert.ok(!card.classList.contains("beside"));
  assert.strictEqual(card.style.width, "");
});

const pointer = (type) => Object.assign(new window.Event(type), { pointerType: "mouse" });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

test("under the pointer the card stays while the pointer goes into it, and goes once it leaves", async () => {
  const { holder, mark } = laidOut({ markTop: 40, cardHeight: 200, windowHeight: 600 });
  mark.dispatchEvent(pointer("pointerenter"));
  assert.ok(!holder.classList.contains("hover-open"), "after a short pause");
  await wait(250);
  assert.ok(holder.classList.contains("hover-open"));
  /* From the mark across the gap into the card: the holder is never left. */
  await wait(300);
  assert.ok(holder.classList.contains("hover-open"), "still there while the pointer is in it");
  holder.dispatchEvent(pointer("pointerleave"));
  holder.dispatchEvent(pointer("pointerenter"));
  await wait(200);
  assert.ok(holder.classList.contains("hover-open"), "a pointer coming straight back keeps it");
  holder.dispatchEvent(pointer("pointerleave"));
  await wait(200);
  assert.ok(!holder.classList.contains("hover-open"), "gone once the pointer has left");
});

test("a pointer only passing over the mark shows no card", async () => {
  const { holder, mark } = laidOut({ markTop: 40, cardHeight: 200, windowHeight: 600 });
  mark.dispatchEvent(pointer("pointerenter"));
  holder.dispatchEvent(pointer("pointerleave"));
  await wait(250);
  assert.ok(!holder.classList.contains("hover-open"));
});

test("a finger never holds a card open by hovering", async () => {
  const { holder, mark } = laidOut({ markTop: 40, cardHeight: 200, windowHeight: 600 });
  mark.dispatchEvent(Object.assign(new window.Event("pointerenter"), { pointerType: "touch" }));
  await wait(250);
  assert.ok(!holder.classList.contains("hover-open"));
});

test("an open card is placed again when the window's room changes", async () => {
  const { mark, card } = laidOut({ markTop: 300, cardHeight: 200, windowHeight: 450 });
  mark.click();
  assert.ok(card.classList.contains("beside"));
  Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
  window.dispatchEvent(new window.Event("resize"));
  await new Promise((done) => setTimeout(done, 100));
  assert.ok(!card.classList.contains("beside"), "below again, now that it fits");
});

test("Escape closes an open card and goes no further: the window it stands in stays", async () => {
  const { closeOnKeys } = await import("../../src/ui/elements.js");
  const holder = helpMark("Erklärung", "Text");
  document.querySelector("#app").replaceChildren(holder);
  let closed = 0;
  closeOnKeys(document, () => closed++);
  const mark = holder.querySelector(".learn-review-help-mark");
  const escape = () => document.body.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  mark.click();
  assert.strictEqual(mark.getAttribute("aria-expanded"), "true");
  escape();
  assert.strictEqual(mark.getAttribute("aria-expanded"), "false", "the card closed");
  assert.strictEqual(closed, 0, "and the window stayed");
  /* Shown under the pointer alike. */
  holder.classList.add("hover-open");
  escape();
  assert.ok(!holder.classList.contains("hover-open"));
  assert.strictEqual(closed, 0);
  escape();
  assert.strictEqual(closed, 1, "with no card, Escape is the window's again");
});
