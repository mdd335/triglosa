/* A finger swept in from the left edge goes one step back on the sheet on
   top (src/ui/edge-swipe.js). */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
const { document } = dom.window;
const { watchEdgeSwipe, watchStatusTap, STATUS_TAP } = await import("../../src/ui/edge-swipe.js");
watchEdgeSwipe(document);
watchStatusTap(document);

function sheet(z, way) {
  const node = document.createElement("div");
  node.className = "settings-sheet";
  node.style.zIndex = String(z);
  const pressed = [];
  if (way) {
    const back = document.createElement("button");
    back.dataset.back = way;
    back.addEventListener("click", () => pressed.push(way));
    node.append(back);
  }
  document.body.append(node);
  return { node, pressed };
}

/* jsdom lays nothing out: every button counts as shown, the screen as a
   phone's. */
Object.defineProperty(document.documentElement, "clientWidth", { value: 400 });
Object.defineProperty(dom.window.HTMLElement.prototype, "offsetParent", { get() { return this.parentNode; } });

function sweep(points, at = 0) {
  const touch = (x, y) => ({ clientX: x, clientY: y });
  const send = (type, x, y, time) => {
    const event = new dom.window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [touch(x, y)] });
    Object.defineProperty(event, "timeStamp", { value: time });
    document.body.dispatchEvent(event);
  };
  const [first, ...rest] = points;
  send("touchstart", first[0], first[1], at);
  rest.forEach(([x, y], index) => send("touchmove", x, y, at + 100 * (index + 1)));
  const last = points.at(-1);
  send("touchend", last[0], last[1], at + 100 * points.length);
}

const slid = () => new Promise((done) => setTimeout(done, 250));

test("a sweep from the edge presses the top sheet's way back; one from inside, or upward, does not", async () => {
  const under = sheet(18, "step");
  const top = sheet(19, "step");
  sweep([[5, 300], [60, 302], [400, 305]]);
  await slid();
  assert.deepStrictEqual([top.pressed, under.pressed], [["step"], []]);
  sweep([[80, 300], [200, 300], [400, 300]]);
  sweep([[5, 300], [8, 200], [10, 100]]);
  assert.deepStrictEqual(top.pressed, ["step"]);
  /* Not far and slow: back where it was. */
  sweep([[5, 300], [20, 300], [30, 300], [40, 300], [50, 300]]);
  await slid();
  assert.deepStrictEqual(top.pressed, ["step"]);
  top.node.remove();
  under.node.remove();
});

test("a sheet with no way back stays; one put away slides off first", async () => {
  const question = sheet(20, "");
  sweep([[5, 300], [60, 300], [400, 300]]);
  assert.strictEqual(question.node.style.transform, "");
  question.node.remove();
  const closing = sheet(20, "close");
  sweep([[5, 300], [60, 300], [400, 300]]);
  assert.strictEqual(closing.node.style.transform, "translateX(100%)");
  await new Promise((done) => setTimeout(done, 250));
  assert.deepStrictEqual(closing.pressed, ["close"]);
});

test("a step's way back that can draw where it leads has that page beneath while the finger moves, gone once let go", async () => {
  const node = document.createElement("div");
  node.className = "settings-sheet";
  node.style.zIndex = "20";
  const page = document.createElement("div");
  page.className = "learn-window scrolled";
  const back = document.createElement("button");
  back.dataset.back = "step";
  const pressed = [];
  back.addEventListener("click", () => pressed.push(true));
  back.peek = () => {
    const list = document.createElement("p");
    list.className = "the-list";
    return list;
  };
  page.append(back);
  node.append(page);
  document.body.append(node);
  const send = (type, x) => {
    const event = new dom.window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [{ clientX: x, clientY: 300 }] });
    Object.defineProperty(event, "timeStamp", { value: x });
    document.body.dispatchEvent(event);
  };
  send("touchstart", 5);
  send("touchmove", 60);
  const under = node.querySelector(".edge-underlay");
  assert.ok(under, "drawn beneath");
  assert.strictEqual(under.nextElementSibling, page);
  assert.ok(under.classList.contains("learn-window") && !under.classList.contains("scrolled"), "in the page's own kind of box, at its top");
  assert.ok(under.querySelector(".the-list"));
  send("touchmove", 300);
  send("touchend", 300);
  await slid();
  assert.deepStrictEqual(pressed, [true]);
  assert.ok(!node.querySelector(".edge-underlay"));
  assert.ok(!page.classList.contains("edge-moving"));
  node.remove();
});

test("a tap on the status bar takes the uppermost sheet's scrolling part back to its start", () => {
  for (const old of document.querySelectorAll(".settings-sheet")) old.remove();
  const under = sheet(20, "close");
  const over = sheet(30, "step");
  const scroller = (holder) => {
    const node = document.createElement("div");
    node.style.overflowY = "auto";
    Object.defineProperty(node, "scrollHeight", { value: 900 });
    Object.defineProperty(node, "clientHeight", { value: 500 });
    node.scrollTop = 0;
    const went = [];
    node.scrollTo = (to) => went.push(to.top);
    holder.append(node);
    return { node, went };
  };
  const low = scroller(under.node);
  const high = scroller(over.node);
  Object.defineProperty(high.node, "scrollTop", { value: 300, writable: true });
  dom.window.dispatchEvent(new dom.window.Event(STATUS_TAP));
  assert.deepStrictEqual(high.went, [0]);
  assert.deepStrictEqual(low.went, [], "the sheet under it stays");
  under.node.remove();
  over.node.remove();
});
