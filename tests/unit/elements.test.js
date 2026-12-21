/* The two kinds of button, and what they say when they are done.

   `reportOn` is the only piece of the window with real branching in it: a
   written button swaps its word and pins its width, a symbol one has no room
   for a word at all and shows a tick instead, and a failure must not show a
   tick — it would say the opposite of what happened. Three shapes, no test
   until this file. */

import test from "node:test";
import assert from "node:assert";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;

const { backButton, balancedLines, button, buttonRow, choiceLines, choiceRow, closeOnKeys, drawnAfterPress, drawnWhenNotWriting, field, fitButtonRow, footNote, keepingField, labelPlace, nameButton, joinedLines, numberInput, quietContextMenu, relabel, replaceKeepingScroll, reportOn, rowButton, rowMenu, sayAtFoot, secretInput, textInput, voiceButton, watchBarEdges, watchButtonRows } = await import("../../src/ui/elements.js");

const label = (node) => node.querySelector(".pill-label")?.textContent ?? node.textContent;
const symbol = (node) => node.querySelector("svg")?.innerHTML || "";

test("a symbol button carries its word where it can be read and not seen", () => {
  /* The word is not dropped, it moves: it is the accessible name and the
     label that appears under the button on hover. And no `title` beside it —
     macOS draws a second label of its own, a second later, somewhere else. */
  const node = button("Kopieren", () => {}, "copy");
  assert.strictEqual(node.getAttribute("aria-label"), "Kopieren");
  assert.strictEqual(label(node), "Kopieren");
  assert.strictEqual(node.getAttribute("title"), null);
  assert.strictEqual(node.dataset.icon, "copy");
  assert.ok(node.classList.contains("icon"));
});

test("a symbol button answers with a tick and puts the word in its label", async () => {
  const node = button("Kopieren", () => {}, "copy");
  const before = symbol(node);
  await reportOn(node, async () => {}, "Kopiert");
  assert.strictEqual(label(node), "Kopiert");
  assert.strictEqual(node.getAttribute("aria-label"), "Kopiert");
  assert.notStrictEqual(symbol(node), before, "the symbol became a tick");
  /* Not pressable while it answers, and not faded either: what it is showing
     for this second and a half IS the answer, and the rule that dims a button
     with nothing to do would dim exactly that. */
  assert.ok(node.disabled);
  assert.ok(node.classList.contains("reporting"));
});

test("a failure keeps its own symbol and says why", async () => {
  const node = button("Ersetzen", () => {}, "replace");
  const before = symbol(node);
  await reportOn(node, async () => { throw new Error("Bedienungshilfen fehlen"); }, "Ersetzt");
  assert.strictEqual(label(node), "Bedienungshilfen fehlen");
  assert.strictEqual(symbol(node), before, "a tick would say the opposite of what happened");
  assert.ok(node.classList.contains("failed"));
});

test("a written button swaps its word, and its width is pinned first", async () => {
  /* The settings window builds its buttons by hand and hands them to the
     same function. A wider word there would make the row jump. */
  const node = document.createElement("button");
  node.textContent = "Verbindung prüfen";
  await reportOn(node, async () => {}, "Geprüft");
  assert.strictEqual(node.textContent, "Geprüft");
  assert.ok(node.style.minWidth, "pinned before the word changed");
  assert.ok(!node.classList.contains("icon"));
});

test("a button's label goes where the window has room for it", () => {
  /* A row in the middle of a reading: under the button. */
  assert.strictEqual(labelPlace({ top: 200, bottom: 224, label: 18, clipTop: 40, clipBottom: 700 }), "below");
  /* The last row of a window as tall as what it holds: above. */
  assert.strictEqual(labelPlace({ top: 670, bottom: 694, label: 18, clipTop: 40, clipBottom: 700 }), "above");
  /* A blank sheet, one field tall: neither fits, and above it stood under the
     title line with only its lower edge showing. */
  assert.strictEqual(labelPlace({ top: 48, bottom: 72, label: 18, clipTop: 40, clipBottom: 89 }), "beside");
});

test("the right-click menu is kept only where text is written", () => {
  /* The web view's own menu offers Reload, which empties the window and
     throws its readings away. Inside a field it brings cut, copy and paste. */
  const root = new JSDOM("<!doctype html><p>text</p><textarea></textarea><input type=\"text\"><input type=\"checkbox\">").window.document;
  quietContextMenu(root);
  const opens = (node) => node.dispatchEvent(new root.defaultView.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  assert.strictEqual(opens(root.querySelector("p")), false);
  assert.strictEqual(opens(root.body), false);
  assert.strictEqual(opens(root.querySelector("input[type=checkbox]")), false);
  assert.strictEqual(opens(root.querySelector("textarea")), true);
  assert.strictEqual(opens(root.querySelector("input[type=text]")), true);
});

test("a key that also reaches a button stands after its word, apart and without brackets", () => {
  const node = button("Einstellungen", () => {}, "gear");
  nameButton(node, "Einstellungen öffnen", "⌘,");
  const label = node.querySelector(".pill-label");
  assert.strictEqual(label.firstChild.textContent, "Einstellungen öffnen");
  assert.strictEqual(label.querySelector(".pill-key").textContent, "⌘,");
  assert.ok(!label.textContent.includes("("));
  assert.strictEqual(node.getAttribute("aria-label"), "Einstellungen öffnen (⌘,)");
  nameButton(node, "Neue Übersetzung");
  assert.ok(!label.querySelector(".pill-key"), "no key, no grey part");
  assert.strictEqual(node.getAttribute("aria-label"), "Neue Übersetzung");
});

test("a page drawn again stays scrolled where the reader left it", () => {
  const { document } = dom.window;
  const root = document.createElement("div");
  document.body.append(root);
  const page = () => {
    const view = document.createElement("div");
    const content = document.createElement("div");
    content.className = "settings";
    let top = 0;
    Object.defineProperty(content, "scrollTop", { get: () => top, set: (value) => { top = value; } });
    view.append(content);
    return view;
  };
  root.append(page());
  root.querySelector(".settings").scrollTop = 420;
  replaceKeepingScroll(root, page(), ".settings");
  assert.strictEqual(root.querySelector(".settings").scrollTop, 420);
  root.remove();
});

test("a page drawn anew as a field is left keeps the cursor in the next one", () => {
  const root = document.createElement("div");
  document.body.append(root);
  const draw = () => root.replaceChildren(field({ label: "Address", control: textInput("a") }), field({ label: "Key", control: secretInput() }));
  const box = (name) => root.querySelector(`[aria-label="${name}"]`);
  draw();
  for (const name of ["Address", "Key"]) {
    const before = box(name);
    before.focus();
    keepingField(root, draw);
    assert.notStrictEqual(box(name), before);
    assert.strictEqual(document.activeElement, box(name));
  }
  root.remove();
});

test("a window of its own closes on Escape and ⌘W, leaving a field first", () => {
  const page = new JSDOM("<!doctype html><input id=\"field\"><input id=\"key\" readonly><input id=\"box\" type=\"checkbox\">").window.document;
  let closed = 0;
  closeOnKeys(page, () => { closed++; });
  const press = (key, more = {}) => page.dispatchEvent(new page.defaultView.KeyboardEvent("keydown", { key, cancelable: true, ...more }));

  page.getElementById("field").focus();
  press("Escape");
  assert.strictEqual(closed, 0, "the first Escape leaves the field");
  assert.notStrictEqual(page.activeElement, page.getElementById("field"));
  press("Escape");
  assert.strictEqual(closed, 1, "the second closes");

  page.getElementById("key").focus();
  press("Escape");
  assert.strictEqual(closed, 2, "a field that cannot be written in is not left first");

  page.getElementById("field").focus();
  press("w", { metaKey: true });
  press("W", { ctrlKey: true });
  assert.strictEqual(closed, 4, "⌘W and Ctrl+W close from inside a field too");
  press("w");
  assert.strictEqual(closed, 4, "a plain w is a letter");

  /* A press the page answered itself — the shortcut recorder's — is not one. */
  page.addEventListener("keydown", (event) => event.preventDefault(), { capture: true });
  press("Escape");
  assert.strictEqual(closed, 4);
});

test("a window with nothing to write in closes on the first Escape, wherever the focus is", () => {
  const page = new JSDOM("<!doctype html><input id=\"box\" type=\"checkbox\">").window.document;
  let closed = 0;
  closeOnKeys(page, () => { closed++; }, { fields: null });
  page.getElementById("box").focus();
  page.dispatchEvent(new page.defaultView.KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
  assert.strictEqual(closed, 1);
});

test("a row of buttons is each a symbol and its word, and keeps the symbol when it answers", async () => {
  let pressed = 0;
  const copy = rowButton("Alle drei kopieren", "copy", () => { pressed++; });
  const row = buttonRow([copy, null, rowButton("Direkt nach Anki", "anki", () => {})], "card-actions");
  assert.ok(row.classList.contains("button-row") && row.classList.contains("card-actions"));
  assert.strictEqual(row.children.length, 2, "what is not there takes no place");
  assert.strictEqual(copy.textContent, "Alle drei kopieren", "the word is all it says");
  assert.strictEqual(copy.dataset.icon, "copy");
  copy.click();
  assert.strictEqual(pressed, 1);

  /* Said in place, the symbol beside it stays. */
  relabel(copy, "Wird gesendet …");
  assert.strictEqual(copy.textContent, "Wird gesendet …");
  assert.ok(copy.querySelector("svg"));
  relabel(copy, "Alle drei kopieren");

  /* Done: a tick where the symbol stood and the answer as its word, both
     back after a moment; its name stays its word, not a label of its own. */
  const before = symbol(copy);
  await reportOn(copy, async () => {}, "Kopiert");
  assert.strictEqual(copy.textContent, "Kopiert");
  assert.notStrictEqual(symbol(copy), before);
  assert.strictEqual(copy.getAttribute("aria-label"), null);
  await new Promise((done) => setTimeout(done, 1500));
  assert.strictEqual(copy.textContent, "Alle drei kopieren");
  assert.strictEqual(symbol(copy), before);
});

test("a drawing from outside waits while a field is written in, and comes once it is left", async () => {
  const root = document.createElement("div");
  const field = document.createElement("input");
  field.type = "number";
  root.append(field);
  document.body.append(root);
  let drawn = 0;
  const later = drawnWhenNotWriting(root, () => drawn++);
  later();
  assert.strictEqual(drawn, 1, "nobody writing: at once");
  field.focus();
  later();
  later();
  assert.strictEqual(drawn, 1, "not under the reader's hands");
  field.blur();
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(drawn, 2, "once, after the field is left");
  root.remove();
});

test("a drawing from outside waits while a list is being chosen in", async () => {
  const root = document.createElement("div");
  const list = document.createElement("select");
  list.append(new window.Option("a", "a"), new window.Option("b", "b"));
  root.append(list);
  document.body.append(root);
  let drawn = 0;
  const later = drawnWhenNotWriting(root, () => drawn++);
  list.focus();
  later();
  assert.strictEqual(drawn, 0, "its menu is not shut by a sync");
  list.blur();
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(drawn, 1, "drawn once it is left");
  root.remove();
});

test("the page's own drawing waits for a press under way, so its click lands", async () => {
  /* A key field saved as it loses the focus to "Test connection": the save
     draws the page anew, and drawn under the press the button is gone
     before the click. */
  const root = document.createElement("div");
  const old = document.createElement("button");
  root.append(old);
  document.body.append(root);
  let drawn = 0;
  let clicked = 0;
  old.addEventListener("click", () => clicked++);
  const own = drawnAfterPress(root, () => {
    drawn++;
    root.replaceChildren(document.createElement("button"));
  });
  own();
  assert.strictEqual(drawn, 1, "no press: at once");
  const fresh = root.firstChild;
  fresh.addEventListener("click", () => clicked++);
  fresh.dispatchEvent(new window.Event("pointerdown", { bubbles: true }));
  own();
  own();
  assert.strictEqual(drawn, 1, "held while the pointer is down");
  fresh.dispatchEvent(new window.Event("pointerup", { bubbles: true }));
  fresh.click();
  assert.strictEqual(clicked, 1, "the click lands on the button pressed");
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(drawn, 2, "drawn once, after the click");
  root.remove();
});

test("a list chosen in with the pointer is drawn at once, though the Mac never says the press ended", async () => {
  /* The hint under "Thinking" changed only at the next click: the release
     that closes a list's menu does not reach the page. */
  const root = document.createElement("div");
  const list = document.createElement("select");
  list.append(new window.Option("a", "a"), new window.Option("b", "b"));
  root.append(list);
  document.body.append(root);
  let drawn = 0;
  const own = drawnAfterPress(root, () => drawn++);
  list.addEventListener("change", own);
  const press = () => list.dispatchEvent(new window.Event("pointerdown", { bubbles: true }));
  press();
  list.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.strictEqual(drawn, 1, "at once, with no release");

  /* A field saved as the list took the focus waits for the open menu, and
     leaves nothing behind for a later click. */
  press();
  own();
  assert.strictEqual(drawn, 1, "the open menu is not drawn away");
  list.dispatchEvent(new window.Event("change", { bubbles: true }));
  await new Promise((done) => setTimeout(done, 5));
  const settled = drawn;
  root.dispatchEvent(new window.Event("pointerdown", { bubbles: true }));
  root.dispatchEvent(new window.Event("pointerup", { bubbles: true }));
  await new Promise((done) => setTimeout(done, 5));
  assert.strictEqual(drawn, settled, "a later click draws nothing anew");
  root.remove();
});

test("Escape closes an open row menu and goes no further: the window it stands in stays", async () => {
  const dots = rowMenu("More", "Word", [{ label: "One", act: () => {} }]);
  document.body.append(dots);
  let closed = 0;
  closeOnKeys(document, () => closed++);
  dots.click();
  assert.ok(document.querySelector(".row-menu"), "a menu stands open");
  const escape = () => document.body.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  escape();
  assert.strictEqual(closed, 0, "the window stayed");
  escape();
  assert.strictEqual(closed, 1, "with no menu, Escape is the window's again");
  dots.remove();
});

test("a joined row's choices go into as few lines as hold them, spread evenly", () => {
  assert.deepStrictEqual(balancedLines(4, 4), [4], "all on one line where they fit");
  assert.deepStrictEqual(balancedLines(1, 3), [1]);
  assert.deepStrictEqual(balancedLines(4, 3), [2, 2], "not three and a lone one");
  assert.deepStrictEqual(balancedLines(5, 3), [3, 2]);
  assert.deepStrictEqual(balancedLines(7, 4), [4, 3]);
  assert.deepStrictEqual(balancedLines(7, 3), [3, 2, 2]);
  assert.deepStrictEqual(balancedLines(6, 4), [3, 3]);
  assert.deepStrictEqual(balancedLines(3, 1), [1, 1, 1]);
  assert.deepStrictEqual(balancedLines(3, 0), [1, 1, 1], "a choice wider than the row still gets a line");
  assert.deepStrictEqual(balancedLines(0, 3), []);
});

test("a joined row's lines are worked out from its widest choice and its room", () => {
  /* Shared equally, a line holds as many as its widest choice fits. */
  assert.deepStrictEqual(choiceLines([100, 120, 110], 400), [3]);
  assert.deepStrictEqual(choiceLines([100, 120, 110, 130], 400), [2, 2], "130 fits three times in 400, not four");
  assert.deepStrictEqual(choiceLines([96, 96, 96, 96, 96, 96, 96], 400), [4, 3]);
  /* The plus at the end of the last line needs its room too. */
  assert.deepStrictEqual(choiceLines([100, 100, 100], 330), [3]);
  assert.deepStrictEqual(choiceLines([100, 100, 100], 330, 40), [2, 1]);
  assert.deepStrictEqual(choiceLines([100, 100, 100, 100], 420, 40), [2, 2], "two and two leave the plus its room");
  /* Nothing measured yet, as when hidden: one line. */
  assert.deepStrictEqual(choiceLines([0, 0], 400), [2]);
  assert.deepStrictEqual(choiceLines([100, 100], 0), [2]);
  assert.deepStrictEqual(choiceLines([], 400), []);
});

test("a joined row is laid in balanced lines by its width, its group and order kept", () => {
  const watched = [];
  const was = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(heard) { this.heard = heard; }
    observe(target) { watched.push({ target, heard: this.heard }); }
  };
  try {
    const names = ["Englisch", "Spanisch", "Russisch", "Portugiesisch"];
    const row = choiceRow(names.map((name) => ({ value: name, label: name })), "Russisch", "Sprache", () => {});
    document.body.append(row);
    const lines = () => [...row.children].map((line) => [...line.children].map((one) => one.textContent));
    assert.deepStrictEqual(lines(), [names], "one line before it is measured");
    assert.strictEqual(row.getAttribute("role"), "group");
    assert.strictEqual(row.getAttribute("aria-label"), "Sprache");
    for (const one of row.querySelectorAll("button")) one.getBoundingClientRect = () => ({ width: 110 });
    const { heard } = watched.find(({ target }) => target === row);
    const resize = (width) => heard([{ target: row, contentRect: { width } }]);
    resize(360);
    assert.deepStrictEqual(lines(), [["Englisch", "Spanisch"], ["Russisch", "Portugiesisch"]], "three fit: two and two");
    assert.ok(!row.classList.contains("measuring"));
    assert.ok([...row.children].every((line) => line.className === "joined-line"));
    resize(480);
    assert.deepStrictEqual(lines(), [names], "wider, one line again");
    resize(0);
    assert.deepStrictEqual(lines(), [names], "hidden, left as it is");
    /* The chosen one keeps the focus across a new laying. */
    row.querySelector("[aria-pressed=true]").focus();
    resize(300);
    assert.deepStrictEqual(lines(), [["Englisch", "Spanisch"], ["Russisch", "Portugiesisch"]]);
    assert.strictEqual(document.activeElement.textContent, "Russisch");
    row.remove();
    /* The page drawn anew: as it stood, from the start. */
    const again = choiceRow(names.map((name) => ({ value: name, label: name })), "Spanisch", "Sprache", () => {});
    assert.strictEqual(again.children.length, 2, "no line gained after the page is drawn");

    /* What ends the row stays at the end of the last line. */
    const choices = ["a", "b", "c"].map((name) => {
      const one = document.createElement("button");
      one.textContent = name;
      one.getBoundingClientRect = () => ({ width: 100 });
      return one;
    });
    const plus = document.createElement("span");
    plus.getBoundingClientRect = () => ({ width: 40 });
    const tailed = joinedLines(document.createElement("div"), choices, plus);
    watched.find(({ target }) => target === tailed).heard([{ target: tailed, contentRect: { width: 330 } }]);
    assert.deepStrictEqual([...tailed.children].map((line) => [...line.children].map((one) => one.textContent)), [["a", "b"], ["c", ""]],
      "three and the plus do not fit on one line");
    assert.strictEqual(tailed.lastElementChild.lastElementChild, plus);
  } finally {
    globalThis.ResizeObserver = was;
  }
});

test("a bar's hairline stands only while something scrolls behind it", () => {
  const scroller = document.createElement("div");
  const bar = document.createElement("div");
  let top = 0;
  Object.defineProperty(scroller, "scrollTop", { get: () => top });
  Object.defineProperty(scroller, "scrollHeight", { get: () => 1000 });
  Object.defineProperty(scroller, "clientHeight", { get: () => 400 });
  const ends = new window.AbortController();
  const edge = watchBarEdges(scroller, { top: bar, above: "more-above", below: "more-below" }, { signal: ends.signal });
  edge();
  assert.deepStrictEqual([bar.classList.contains("more-above"), scroller.classList.contains("more-below")], [false, true], "at the top, the page going on under the foot");
  top = 600;
  scroller.dispatchEvent(new window.Event("scroll"));
  assert.deepStrictEqual([bar.classList.contains("more-above"), scroller.classList.contains("more-below")], [true, false], "scrolled to the end");
  ends.abort();
  top = 0;
  scroller.dispatchEvent(new window.Event("scroll"));
  assert.ok(bar.classList.contains("more-above"), "no longer watched once its page is gone");
});

test("a way back is a word after its symbol, and says what a finger's sweep does with it", () => {
  const pressed = [];
  const back = backButton("Vokabular", () => pressed.push("back"));
  assert.deepStrictEqual([back.className, back.type, back.dataset.back, back.textContent], ["way-back", "button", "step", "Vokabular"]);
  back.click();
  assert.deepStrictEqual(pressed, ["back"]);
  assert.strictEqual(backButton("Zurück", null, { way: "close" }).dataset.back, "close");
  /* Of the same look and leading nowhere back: no sweep presses it. */
  assert.strictEqual(backButton("Einfügen", null, { way: null, symbol: "paste" }).dataset.back, undefined);
});

test("a loudspeaker stands only where a voice can say it, and never in the reader's own language", () => {
  const said = [];
  const tools = { reader: "de", speak: (words, language) => said.push([words, language]), canSpeak: (language) => language !== "eo" };
  voiceButton("Vorlesen", "el cajón", "es", tools).click();
  assert.deepStrictEqual(said, [["el cajón", "es"]]);
  assert.strictEqual(voiceButton("Vorlesen", "la lingvo", "eo", tools), null, "no voice for it");
  assert.strictEqual(voiceButton("Vorlesen", "el cajón", "es", { ...tools, speak: null }), null, "nothing to speak with");
  /* author 2026-11-30: nowhere, as a reading had it. */
  assert.strictEqual(voiceButton("Vorlesen", "Schublade", "de", tools), null);
  assert.strictEqual(voiceButton("Vorlesen", "Schublade", "de", { ...tools, reader: undefined }, "de"), null, "the reader named where the tools do not");
});

test("on a phone a number field is text with the digits' keyboard, and a tap lands at its end", async (t) => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  t.after(() => delete globalThis.TRIGLOSA_SYSTEM);
  const field = numberInput(30);
  document.body.append(field);
  t.after(() => field.remove());
  assert.deepStrictEqual([field.type, field.inputMode], ["text", "numeric"]);
  field.focus();
  field.setSelectionRange(0, 0);
  field.dispatchEvent(new window.MouseEvent("click"));
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepStrictEqual([field.selectionStart, field.selectionEnd], [2, 2]);
  delete globalThis.TRIGLOSA_SYSTEM;
  assert.strictEqual(numberInput(3).type, "number", "a computer keeps its arrows");
});

test("a note at the foot: what it says, a symbol where it has one, a way back as an ordinary button under it", () => {
  let undone = 0;
  const note = footNote("„x“ entfernt.", { className: "learn-removed", way: { label: "Rückgängig", symbol: "undo", act: () => undone++ } });
  assert.deepStrictEqual([...note.classList], ["foot-note", "learn-removed"]);
  assert.strictEqual(note.getAttribute("role"), "status");
  assert.strictEqual(note.querySelector("span").textContent, "„x“ entfernt.");
  const way = note.querySelector("button.row-button");
  assert.ok(way && !way.dataset.primary, "not the accent");
  way.click();
  assert.strictEqual(undone, 1);
  const said = sayAtFoot("Gespeichert.", { symbol: "done" }, 0);
  assert.ok(said.parentElement === document.body && said.classList.contains("passing") && said.querySelector("svg"));
});

/* jsdom lays nothing out: each word says how wide it is and how much room
   it has, measured as one line beside its symbol. */
globalThis.MutationObserver ??= dom.window.MutationObserver;
globalThis.requestAnimationFrame ??= dom.window.requestAnimationFrame.bind(dom.window);
globalThis.getComputedStyle ??= dom.window.getComputedStyle.bind(dom.window);
const sized = (node, needs, room, shown = true) => {
  const word = node.querySelector(".row-button-label");
  Object.defineProperty(word, "scrollWidth", { configurable: true, get: () => needs });
  Object.defineProperty(word, "clientWidth", { configurable: true, get: () => room });
  Object.defineProperty(word, "offsetParent", { configurable: true, get: () => (shown ? document.body : null) });
  return node;
};

test("a row's symbols go over their words where one word does not fit beside its symbol, never one button alone", () => {
  const row = buttonRow([
    sized(rowButton("Weitere Geschichte", "story", () => {}), 140, 120),
    sized(rowButton("Einzeln abfragen", "review", () => {}), 110, 120),
  ]);
  document.body.append(row);
  let measured = null;
  const word = row.querySelector(".row-button-label");
  Object.defineProperty(word, "scrollWidth", { configurable: true, get: () => { measured = row.classList.contains("measuring"); return 140; } });
  fitButtonRow(row);
  assert.ok(row.classList.contains("symbols-over"), "one word too long: the whole row");
  assert.strictEqual(measured, true, "measured as one line");
  assert.ok(!row.classList.contains("measuring"));
  sized(row.children[0], 100, 120);
  fitButtonRow(row);
  assert.ok(!row.classList.contains("symbols-over"), "every word fits: beside again");
  row.remove();
});

test("a row whose words are not shown is left as it is, and a row of words alone never puts anything over", () => {
  const hidden = buttonRow([sized(rowButton("Weitere Geschichte", "story", () => {}), 140, 0, false)]);
  hidden.classList.add("symbols-over");
  document.body.append(hidden);
  fitButtonRow(hidden);
  assert.ok(hidden.classList.contains("symbols-over"), "hidden: left as it was");
  const plain = buttonRow([sized(rowButton("Gewusst", "done", () => {}), 140, 120)]);
  plain.querySelector("svg").style.display = "none";
  document.body.append(plain);
  fitButtonRow(plain);
  assert.ok(!plain.classList.contains("symbols-over"), "no symbol shown: the word takes a second line");
  /* A class of the settings' own on the row is not the measuring's. */
  const settings = buttonRow([sized(rowButton("Kopieren", "copy", () => {}), 140, 120)], "stacked");
  document.body.append(settings);
  fitButtonRow(settings);
  assert.ok(settings.classList.contains("stacked"));
  hidden.remove();
  plain.remove();
  settings.remove();
});

test("a row is measured again once its width changes — shown after standing hidden, a window resized", async () => {
  const heard = [];
  const was = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(target) { heard.push({ target, callback: this.callback }); }
  };
  try {
    const row = buttonRow([sized(rowButton("Weitere Geschichte", "story", () => {}), 140, 0, false)]);
    document.body.append(row);
    watchButtonRows(document);
    await new Promise((done) => requestAnimationFrame(() => done()));
    const seen = heard.find(({ target }) => target === row);
    assert.ok(seen, "the row is watched");
    assert.ok(!row.classList.contains("symbols-over"), "hidden: not measured");
    sized(row.children[0], 140, 120);
    seen.callback([{ target: row, contentRect: { width: 300 } }]);
    assert.ok(row.classList.contains("symbols-over"), "shown: measured, the symbol over its word");
    row.remove();
  } finally {
    globalThis.ResizeObserver = was;
  }
});

/* A foot bar's line is the page's: a field standing just above the bar —
   which scrolls its own text — is part of the page that goes on under it,
   so the line is there all the same. */
test("a foot bar keeps its line while a text field stands just above it", async () => {
  const { footBarLines } = await import("../../src/ui/elements.js");
  globalThis.getComputedStyle ??= window.getComputedStyle.bind(window);
  const page = document.createElement("div");
  page.style.overflowY = "auto";
  const box = document.createElement("textarea");
  box.style.overflowY = "auto";
  page.append(box);
  const bar = document.createElement("div");
  bar.className = "foot-bar";
  document.body.append(page, bar);
  Object.defineProperties(page, { scrollHeight: { value: 900 }, clientHeight: { value: 400 }, scrollTop: { value: 0 } });
  bar.getBoundingClientRect = () => ({ left: 0, top: 500, width: 300, height: 60 });
  const before = document.elementFromPoint;
  document.elementFromPoint = () => box;
  try {
    footBarLines(document);
    assert.ok(bar.classList.contains("bar-line"));
  } finally {
    document.elementFromPoint = before;
    page.remove();
    bar.remove();
  }
});

test("a settings row's field or list is named by the words above it", () => {
  /* A label beside a field names nothing for a screen reader unless told. */
  const list = document.createElement("select");
  field({ label: "Modell", control: list });
  assert.strictEqual(list.getAttribute("aria-label"), "Modell");
  const row = document.createElement("div");
  row.append(document.createElement("input"), document.createElement("button"));
  field({ label: "Server-Adresse", control: row });
  assert.strictEqual(row.firstChild.getAttribute("aria-label"), "Server-Adresse");
  const two = document.createElement("div");
  two.append(document.createElement("input"), document.createElement("input"));
  field({ label: "Felder", control: two });
  assert.strictEqual(two.firstChild.getAttribute("aria-label"), null);
});
