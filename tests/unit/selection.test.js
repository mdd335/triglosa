/* Picking words: dragged across on a computer, marked by a finger and looked
   up on a button on a phone. In a document of its own, like the drawing's
   tests. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;

const { copiedText, letMarkGo, onTouchMark, watchSelection } = await import("../../src/ui/selection.js");
const { HOLD } = await import("../../src/ui/marking.js");

function panel(text) {
  const box = document.createElement("div");
  let at = 0;
  for (const piece of text.split(/(\s+)/)) {
    if (piece.trim()) {
      const word = document.createElement("span");
      word.className = "w";
      word.dataset.from = String(at);
      word.dataset.to = String(at + piece.length);
      word.textContent = piece;
      box.append(word);
    } else if (piece) box.append(document.createTextNode(piece));
    at += piece.length;
  }
  document.body.append(box);
  return box;
}

function select(from, fromOffset, to, toOffset) {
  const range = document.createRange();
  range.setStart(from.firstChild, fromOffset);
  range.setEnd(to.firstChild, toOffset);
  const selection = document.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new dom.window.Event("selectionchange"));
}

const button = () => document.querySelector(".touch-pick");
const press = () => button().dispatchEvent(new dom.window.Event("touchstart", { cancelable: true }));

/* A touch as the phone's web view sends it: one finger at a point. */
const touch = (type, target, x = 10, y = 10) => {
  const event = new dom.window.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [{ clientX: x, clientY: y, target }] });
  target.dispatchEvent(event);
  return event;
};
/* A finger swept from a word to another, or over one word alone: marked. */
const sweep = (word, to = word) => {
  const fromPoint = document.elementFromPoint;
  document.elementFromPoint = (x) => (x < 20 ? word : to);
  touch("touchstart", word, 10, 10);
  touch("touchmove", word, 40, 10);
  touch("touchend", word);
  document.elementFromPoint = fromPoint;
};
const marked = (box) => [...box.querySelectorAll(".w.touch-marked")].map((word) => word.textContent);

test("on a phone a tap marks a word and a sideways sweep several; the button looks them up, a tap beside lets them go", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const fromPoint = document.elementFromPoint;
  try {
    const box = panel("el casco antiguo de la ciudad");
    const words = [...box.querySelectorAll(".w")];
    const picks = [];
    watchSelection(box, 1, (choice) => picks.push(choice));
    /* A tap looks the word up at once (author 2026-11-30): nothing
       marked, no row, and no click after it. */
    touch("touchstart", words[1]);
    const lifted = touch("touchend", words[1]);
    assert.ok(lifted.defaultPrevented, "no click picks it twice");
    assert.deepStrictEqual(picks, [{ panel: 1, start: 3, end: 8 }]);
    assert.deepStrictEqual(marked(box), []);
    assert.ok(!button() || button().hidden);
    picks.length = 0;
    /* Over one word alone, a sweep marks it, and the row stands. */
    sweep(words[1]);
    assert.deepStrictEqual(marked(box), ["casco"]);
    assert.deepStrictEqual(picks, []);
    assert.strictEqual(button().hidden, false);
    /* Swept sideways from "casco" to "de": those words, the finger not
       scrolling the page. */
    document.elementFromPoint = (x) => (x < 20 ? words[1] : words[3]);
    touch("touchstart", words[1], 10, 10);
    const swept = touch("touchmove", words[1], 60, 12);
    assert.ok(swept.defaultPrevented, "a sideways sweep does not scroll");
    touch("touchend", words[1]);
    assert.deepStrictEqual(marked(box), ["casco", "antiguo", "de"]);
    /* Its ends named, to be rounded: the first word and the last. */
    assert.deepStrictEqual([...box.querySelectorAll(".touch-first, .touch-last")].map((piece) => piece.textContent), ["casco", "de"]);
    /* The row over the bar says what is marked, as it stands. */
    assert.strictEqual(button().querySelector(".touch-pick-text").textContent, "casco antiguo de");
    /* Begun in the margin beside the words: from the first word reached. */
    document.elementFromPoint = (x) => (x < 20 ? box : words[2]);
    touch("touchstart", box, 2, 10);
    touch("touchmove", box, 40, 11);
    document.elementFromPoint = () => words[3];
    touch("touchmove", box, 70, 11);
    touch("touchend", box);
    assert.deepStrictEqual(marked(box), ["antiguo", "de"]);
    document.elementFromPoint = (x) => (x < 20 ? words[1] : words[3]);
    touch("touchstart", words[1], 10, 10);
    touch("touchmove", words[1], 60, 12);
    touch("touchend", words[1]);
    /* Swept up or down: the page scrolls, the mark stays as it was. */
    touch("touchstart", words[4], 10, 10);
    const scrolled = touch("touchmove", words[4], 12, 60);
    assert.ok(!scrolled.defaultPrevented);
    touch("touchend", words[4]);
    assert.deepStrictEqual(marked(box), ["casco", "antiguo", "de"]);
    /* However long it stands, nothing is picked by itself; the button picks. */
    press();
    assert.deepStrictEqual(picks, [{ panel: 1, start: 3, end: 19 }]);
    assert.strictEqual(button().hidden, true);
    assert.deepStrictEqual(marked(box), []);
    /* A tap beside the words lets a mark go; a finger scrolling there does not. */
    sweep(words[5]);
    const beside = document.createElement("p");
    document.body.append(beside);
    touch("touchstart", beside, 10, 10);
    touch("touchmove", beside, 10, 80);
    touch("touchend", beside);
    assert.deepStrictEqual(marked(box), ["ciudad"]);
    touch("touchstart", beside);
    touch("touchend", beside);
    assert.deepStrictEqual(marked(box), []);
    assert.strictEqual(button().hidden, true);
    beside.remove();
    box.remove();
  } finally {
    document.elementFromPoint = fromPoint;
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

/* Author 2026-11-30: a tap looks up at once, a sweep keeps the card; the
   sweep is read a little above the finger, a word further on joins only
   past its middle, and the card waits for the lift. */
test("on a phone a tap that stops the page looks nothing up, and a sweep steadies its ends", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const fromPoint = document.elementFromPoint;
  const rectOf = dom.window.HTMLElement.prototype.getBoundingClientRect;
  try {
    const box = panel("el casco antiguo de la ciudad");
    const words = [...box.querySelectorAll(".w")];
    /* One line, each word 50 px wide from x = 0, 20 px tall from y = 100. */
    dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
      const at = words.indexOf(this);
      return at < 0 ? { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }
        : { top: 100, bottom: 120, left: at * 50, right: at * 50 + 46, width: 46, height: 20 };
    };
    const asked = [];
    document.elementFromPoint = (x, y) => { asked.push(y); return y >= 100 && y <= 120 ? words[Math.floor(x / 50)] : document.body; };
    const picks = [];
    watchSelection(box, 1, (choice) => picks.push(choice));
    /* The page still gliding: the tap stops it, nothing more. */
    document.dispatchEvent(new dom.window.Event("scroll"));
    touch("touchstart", words[1], 70, 110);
    touch("touchend", words[1]);
    assert.deepStrictEqual(picks, []);
    assert.deepStrictEqual(marked(box), []);
    /* The finger read 4 px higher first. */
    asked.length = 0;
    touch("touchstart", words[1], 60, 110);
    touch("touchmove", words[1], 80, 110);
    assert.strictEqual(asked[0], 106);
    assert.deepStrictEqual(marked(box), ["casco"]);
    assert.ok(!button().hidden && button().classList.contains("sweeping"), "the card while the finger sweeps, the finger going through it");
    /* Into "antiguo" (100–146), short of its middle: not yet. */
    touch("touchmove", words[1], 115, 110);
    assert.deepStrictEqual(marked(box), ["casco"]);
    touch("touchmove", words[1], 130, 110);
    assert.deepStrictEqual(marked(box), ["casco", "antiguo"]);
    /* Back short of its middle but still on it: it stays. */
    touch("touchmove", words[1], 110, 110);
    assert.deepStrictEqual(marked(box), ["casco", "antiguo"]);
    /* Back on "casco": it goes. */
    touch("touchmove", words[1], 90, 110);
    assert.deepStrictEqual(marked(box), ["casco"]);
    touch("touchend", words[1]);
    assert.ok(!button().hidden && !button().classList.contains("sweeping"), "the card pressable once the finger is lifted");
    assert.ok(!button().classList.contains("see-through"));
    assert.deepStrictEqual(picks, []);
    /* Put down on the last sliver of "casco" and swept on: from "antiguo". */
    touch("touchstart", words[1], 92, 110);
    touch("touchmove", words[1], 140, 110);
    touch("touchend", words[1]);
    assert.deepStrictEqual(marked(box), ["antiguo"]);
    press();
    box.remove();
  } finally {
    document.elementFromPoint = fromPoint;
    dom.window.HTMLElement.prototype.getBoundingClientRect = rectOf;
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("on a phone a tap on what is marked lets it go, a word of a swept group too", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const fromPoint = document.elementFromPoint;
  try {
    const box = panel("el casco antiguo de la ciudad");
    const words = [...box.querySelectorAll(".w")];
    watchSelection(box, 1, () => {});
    sweep(words[1]);
    assert.deepStrictEqual(marked(box), ["casco"]);
    touch("touchstart", words[1]);
    touch("touchend", words[1]);
    assert.deepStrictEqual(marked(box), [], "tapped again, let go");
    assert.strictEqual(button().hidden, true);
    document.elementFromPoint = (x) => (x < 20 ? words[1] : words[3]);
    touch("touchstart", words[1], 10, 10);
    touch("touchmove", words[1], 60, 12);
    touch("touchend", words[1]);
    assert.deepStrictEqual(marked(box), ["casco", "antiguo", "de"]);
    touch("touchstart", words[2]);
    touch("touchend", words[2]);
    assert.deepStrictEqual(marked(box), []);
    sweep(words[5]);
    sweep(words[4]);
    assert.deepStrictEqual(marked(box), ["la"], "another word is marked in its place");
    box.remove();
  } finally {
    document.elementFromPoint = fromPoint;
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("on a phone a mark outlives the drawing that replaces its box, and only where its words are still there", async () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const heard = [];
  const stop = onTouchMark((mark) => heard.push(mark && { panel: mark.panel, start: mark.start, end: mark.end }));
  try {
    let box = panel("el casco antiguo");
    const picks = [];
    watchSelection(box, 2, (choice) => picks.push(choice));
    sweep(box.querySelectorAll(".w")[1]);
    assert.deepStrictEqual(heard.at(-1), { panel: 2, start: 3, end: 8 });
    /* Drawn anew, the text grown: still marked, and the button picks from the new box. */
    box.remove();
    box = panel("el casco antiguo de la ciudad");
    watchSelection(box, 2, (choice) => picks.push({ ...choice, fresh: true }));
    assert.deepStrictEqual(marked(box), ["casco"]);
    /* Another box's key takes nothing over. */
    const line = panel("el casco");
    watchSelection(line, 0, () => {}, "sentence");
    assert.deepStrictEqual(marked(line), []);
    line.remove();
    press();
    assert.deepStrictEqual(picks, [{ panel: 2, start: 3, end: 8, fresh: true }]);
    /* Another reading in its place: the mark goes. */
    sweep(box.querySelectorAll(".w")[1]);
    box.remove();
    box = panel("un texto nuevo");
    watchSelection(box, 2, () => assert.fail("nothing picked"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepStrictEqual(marked(box), []);
    assert.strictEqual(button().hidden, true);
    assert.strictEqual(heard.at(-1), null);
    box.remove();
  } finally {
    stop();
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("on a phone a word marked in another box lets the first box's words go", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const one = panel("Bitte kontaktieren Sie uns");
    const two = panel("Please contact us");
    watchSelection(one, 1, () => {});
    watchSelection(two, 0, () => {});
    sweep(one.querySelectorAll(".w")[1]);
    assert.deepStrictEqual(marked(one), ["kontaktieren"]);
    sweep(two.querySelectorAll(".w")[1]);
    assert.deepStrictEqual(marked(two), ["contact"]);
    assert.deepStrictEqual(marked(one), []);
    assert.strictEqual(button().querySelector(".touch-pick-text").textContent, "contact");
    /* What was looked up before steps back while a mark stands. */
    assert.ok(document.documentElement.classList.contains("touch-marking"));
    press();
    assert.ok(!document.documentElement.classList.contains("touch-marking"));
    one.remove();
    two.remove();
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("on a phone a word marked where the row comes to lie goes up above it", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const rectOf = dom.window.HTMLElement.prototype.getBoundingClientRect;
  const intoView = dom.window.HTMLElement.prototype.scrollIntoView;
  try {
    const page = document.createElement("div");
    page.style.overflowY = "auto";
    Object.defineProperty(page, "scrollHeight", { value: 2000 });
    Object.defineProperty(page, "clientHeight", { value: 800 });
    const scrolled = [];
    dom.window.HTMLElement.prototype.scrollIntoView = function (options) { scrolled.push([this.textContent, options.block]); };
    document.body.append(page);
    const box = panel("las nuevas normas");
    page.append(box);
    watchSelection(box, 1, () => {});
    /* The last line just above the bar: the row laid there covers it. */
    let word = { top: 770, bottom: 790, left: 0, right: 60, width: 60, height: 20 };
    dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
      if (this === page) return { top: 0, bottom: 800, left: 0, right: 400, width: 400, height: 800 };
      if (this.classList.contains("touch-pick")) return { top: 760, bottom: 804, left: 0, right: 400, width: 400, height: 44 };
      return word;
    };
    sweep(box.querySelectorAll(".w")[2]);
    assert.deepStrictEqual(scrolled, [["normas", "nearest"]], "the word brought into sight");
    assert.strictEqual(page.style.scrollPaddingBottom, "48px", "above the row, with a little air");
    /* Clear of the row: the page stays. */
    word = { top: 300, bottom: 320, left: 0, right: 60, width: 60, height: 20 };
    sweep(box.querySelectorAll(".w")[1]);
    assert.strictEqual(scrolled.length, 1);
    button().dispatchEvent(new dom.window.Event("touchstart", { cancelable: true }));
    page.remove();
  } finally {
    dom.window.HTMLElement.prototype.getBoundingClientRect = rectOf;
    dom.window.HTMLElement.prototype.scrollIntoView = intoView;
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("on a computer the system's selection offers nothing: words are dragged across", () => {
  const box = panel("hier kannst du upgraden");
  const before = button()?.hidden ?? true;
  watchSelection(box, 0, () => assert.fail("nothing is picked"));
  const words = box.querySelectorAll(".w");
  select(words[0], 0, words[2], 2);
  assert.strictEqual(button()?.hidden ?? true, before);
  box.remove();
});

test("a click on a word inside a coloured term picks that word, and a drag across the term picks the term", () => {
  /* author 2026-11-05: the term has its row; the word is what is asked. */
  const box = panel("salimos al casco antiguo hoy");
  const words = [...box.querySelectorAll(".w")];
  const mark = document.createElement("span");
  mark.className = "mark wmark0";
  mark.dataset.markFrom = "11";
  mark.dataset.markTo = "24";
  words[2].before(mark);
  mark.append(words[2], " ", words[3]);
  const picks = [];
  watchSelection(box, 0, (choice) => picks.push(choice));
  const click = (word) => {
    word.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0 }));
    word.dispatchEvent(new dom.window.MouseEvent("mouseup", { bubbles: true, button: 0 }));
  };
  click(words[3]);
  assert.deepStrictEqual(picks.at(-1), { panel: 0, start: 17, end: 24 });
  assert.deepStrictEqual(picks.find((pick) => pick.dragging), { panel: 0, start: 17, end: 24, dragging: true },
    "the frame stands on the word from the press on");
  words[2].dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0 }));
  words[3].dispatchEvent(new dom.window.MouseEvent("mousemove", { bubbles: true }));
  words[3].dispatchEvent(new dom.window.MouseEvent("mouseup", { bubbles: true, button: 0 }));
  assert.deepStrictEqual(picks.at(-1), { panel: 0, start: 11, end: 24 });
  box.remove();
});

test("on a phone the row copies what is marked beside looking it up, on the finger's lift", async () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const { nameTouchPick } = await import("../../src/ui/selection.js");
  try {
    const copied = [];
    nameTouchPick("Look up", { label: "Copy", done: "Copied", copy: (text) => copied.push(text) });
    const box = panel("la plaza mayor");
    const words = [...box.querySelectorAll(".w")];
    const picks = [];
    watchSelection(box, 1, (choice) => picks.push(choice));
    sweep(words[1]);
    const copy = button().querySelector(".touch-pick-copy");
    assert.strictEqual(copy.getAttribute("aria-label"), "Copy");
    assert.strictEqual(copy.hidden, false);
    assert.strictEqual(copy.nextElementSibling, button().lastElementChild, "left of the lookup, which ends the row under the thumb");
    touch("touchstart", copy);
    assert.deepStrictEqual(copied, [], "not on the press");
    touch("touchend", copy);
    assert.deepStrictEqual(copied, ["plaza"]);
    assert.deepStrictEqual(picks, [], "copying looks nothing up");
    assert.strictEqual(copy.getAttribute("aria-label"), "Copied");
    await new Promise((resolve) => setTimeout(resolve, 750));
    assert.strictEqual(button().hidden, true, "the mark goes after it");
    assert.strictEqual(copy.getAttribute("aria-label"), "Copy");
    box.remove();
  } finally {
    nameTouchPick("", { label: "", done: "", copy: null });
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

/* Author 2026-11-29: the row says what pressing it does — it looks up, it
   does not select — with the lookup's own symbol, not the web search's. */
test("on a phone the row reads what is marked, copying, then the lookup with its symbol and word", async () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const { nameTouchPick } = await import("../../src/ui/selection.js");
  const { labels } = await import("../../src/ui/labels.js");
  const { iconPaths } = await import("../../src/ui/icons.js");
  try {
    const de = labels("de");
    nameTouchPick(de.lookUpMarked, { label: de.copy, done: de.copied, copy: () => {} });
    const box = panel("la plaza mayor");
    const words = [...box.querySelectorAll(".w")];
    watchSelection(box, 1, () => {});
    sweep(words[2]);
    const row = button();
    assert.deepStrictEqual([...row.children].map((node) => node.className), ["touch-pick-text", "touch-pick-copy", "touch-pick-action"]);
    const action = row.querySelector(".touch-pick-action");
    assert.strictEqual(action.textContent, "Auswahl nachschlagen");
    assert.strictEqual(action.firstElementChild.tagName.toLowerCase(), "svg", "the symbol before the word");
    const drawn = action.firstElementChild.querySelector("path")?.getAttribute("d");
    assert.ok(drawn && iconPaths("open").includes(drawn), "an open section's chevron");
    assert.strictEqual(action.firstElementChild.getAttribute("aria-hidden"), "true");
    assert.strictEqual(row.getAttribute("aria-label"), "Auswahl nachschlagen: mayor");
    assert.strictEqual(labels("en").lookUpMarked, "Look up selection");
    box.remove();
  } finally {
    nameTouchPick("", { label: "", done: "", copy: null });
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("copying marked words takes the marks clinging to their ends along", () => {
  const box = document.createElement("div");
  const word = (text) => Object.assign(document.createElement("span"), { className: "w", textContent: text });
  const words = ["Con", "una", "relación"].map(word);
  box.append("¿", words[0], " ", words[1], ", ", words[2], "? Sí.");
  document.body.append(box);
  const stretch = document.createRange();
  stretch.setStartBefore(words[0]);
  stretch.setEndAfter(words[2]);
  assert.strictEqual(copiedText(box, stretch), "¿Con una, relación?");
  stretch.setEndAfter(words[1]);
  assert.strictEqual(copiedText(box, stretch), "¿Con una,");
  box.remove();
});

test("words written anywhere know their place, and a stretch of them lights as one with its ends named", async () => {
  const { drawWords, lightStretch, writeWords } = await import("../../src/ui/marking.js");
  /* Counted on from where the text begins in its panel, as the
     vocabulary's sentences are (example-hover.js). */
  const line = document.createElement("p");
  writeWords(line, "la plaza mayor", 20);
  assert.deepStrictEqual([...line.children].map((piece) => [piece.className, piece.dataset.from, piece.dataset.to]),
    [["w", "20", "22"], ["g", "22", "23"], ["w", "23", "28"], ["g", "28", "29"], ["w", "29", "34"]]);
  /* The hover and a finger's mark light the same stretch; only their
     names differ. */
  const lit = lightStretch([...line.children], [{ start: 23, end: 34 }], ["on", "first", "last"]);
  assert.deepStrictEqual(lit.map((piece) => piece.textContent), ["plaza", " ", "mayor"]);
  assert.deepStrictEqual([...line.children].map((piece) => piece.className), ["w", "g", "w on first", "g on", "w on last"]);
  /* A page's own marks drawn as a reading draws its rows': the class and
     what the mark brings along on its span, the selection round it. */
  const box = document.createElement("div");
  drawWords(box, "la plaza mayor", [{ start: 3, end: 8, cls: "practice-mark", data: { grade: "2" } }], [{ start: 3, end: 14 }], true);
  const sel = box.querySelector(".sel.picked");
  assert.strictEqual(sel.textContent, "plaza mayor");
  const mark = sel.querySelector(".mark");
  assert.deepStrictEqual([mark.className, mark.textContent, mark.dataset.grade], ["mark practice-mark", "plaza", "2"]);
  assert.ok(box.classList.contains("words"));
});

test("on a phone a mark let go from outside takes its row with it", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const box = panel("el casco antiguo de la ciudad");
  const words = [...box.querySelectorAll(".w")];
  watchSelection(box, 1, () => {});
  sweep(words[1]);
  assert.strictEqual(button().hidden, false);
  letMarkGo();
  assert.deepStrictEqual(marked(box), []);
  assert.strictEqual(button().hidden, true);
  letMarkGo();
});

/* Author 2026-12-21: a finger held on a word marks it while still down, as
   the phone's own text does, and looks nothing up; swept sideways from
   there it marks on, swept up or down the page scrolls and the mark goes. */
test("on a phone a finger held on a word marks it while down, and scrolled after lets it go", (t) => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const fromPoint = document.elementFromPoint;
  try {
    const box = panel("el casco antiguo de la ciudad");
    const words = [...box.querySelectorAll(".w")];
    const picks = [];
    const heard = [];
    const stop = onTouchMark((mark) => heard.push(mark && mark.touching));
    watchSelection(box, 1, (choice) => picks.push(choice));
    /* Not yet held: nothing marked. */
    touch("touchstart", words[1]);
    t.mock.timers.tick(HOLD - 50);
    assert.deepStrictEqual(marked(box), []);
    /* Held: marked while the finger is down, the row already standing. */
    t.mock.timers.tick(50);
    assert.deepStrictEqual(marked(box), ["casco"]);
    assert.strictEqual(heard.at(-1), true, "still touching");
    assert.strictEqual(button().hidden, false);
    /* Lifted: nothing looked up, the mark stays, no click after it. */
    const lifted = touch("touchend", words[1]);
    assert.ok(lifted.defaultPrevented);
    assert.deepStrictEqual(picks, []);
    assert.deepStrictEqual(marked(box), ["casco"]);
    assert.strictEqual(heard.at(-1), false, "lifted");
    /* Held, then swept sideways: marks on from the word held. */
    document.elementFromPoint = (x) => (x < 20 ? words[2] : words[4]);
    touch("touchstart", words[2], 10, 10);
    t.mock.timers.tick(HOLD);
    assert.deepStrictEqual(marked(box), ["antiguo"]);
    const swept = touch("touchmove", words[2], 60, 12);
    assert.ok(swept.defaultPrevented, "a sideways sweep does not scroll");
    touch("touchend", words[2]);
    assert.deepStrictEqual(marked(box), ["antiguo", "de", "la"]);
    assert.deepStrictEqual(picks, []);
    /* Held, then swept up or down: the page scrolls and the mark goes. */
    touch("touchstart", words[5], 10, 10);
    t.mock.timers.tick(HOLD);
    assert.deepStrictEqual(marked(box), ["ciudad"]);
    const scrolled = touch("touchmove", words[5], 12, 60);
    assert.ok(!scrolled.defaultPrevented);
    touch("touchend", words[5]);
    assert.deepStrictEqual(marked(box), []);
    assert.strictEqual(button().hidden, true);
    /* A finger that moves off before the time marks nothing when it would
       have been held. */
    touch("touchstart", words[0], 10, 10);
    touch("touchmove", words[0], 12, 60);
    t.mock.timers.tick(HOLD);
    touch("touchend", words[0]);
    assert.deepStrictEqual(marked(box), []);
    assert.deepStrictEqual(picks, []);
    /* A tap stays the lookup at once. */
    touch("touchstart", words[3]);
    touch("touchend", words[3]);
    t.mock.timers.tick(HOLD);
    assert.deepStrictEqual(picks, [{ panel: 1, start: 17, end: 19 }]);
    assert.deepStrictEqual(marked(box), []);
    stop();
    box.remove();
  } finally {
    document.elementFromPoint = fromPoint;
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});
