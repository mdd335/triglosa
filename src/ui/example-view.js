/* The first steps' example: a reading made beforehand — the original,
   the translation into the reader's own language and one more, the terms
   and the verb marked in all three, what each word became, and an entry for
   every word of the original. Nothing is asked of a model or of the device,
   so it stands at once, on a first start with nothing set up, on every
   system.

   Drawn by the reading window's own function each time (example-reading.js,
   author 2026-12-13): it looks as a reading looks on this system, its
   buttons where the window has them. What it does is its own, all of it
   here, and none of the reading window's selection (author 2026-11-13): a
   word under the pointer gets the sign over it saying what it became and
   its places lit, the hover's own answer (glanceAnswer); a word of the
   original clicked brings its entry under the translations and its spots
   in them. On a phone a tap does both at once with no sign, as in a reading
   (author 2026-12-09) — one word at a time, no sweep over several (author
   2026-11-13) — and the word is marked as a reading's finger marks it: the
   stronger grey over its group's fainter, no frame (author 2026-12-08).
   The sign always stands over the word. Its buttons are there to be seen;
   none of them does anything, but the phone's three dots open their menu. */

import { element } from "./elements.js";
import { onPhone } from "../system.js";
import { glanceAnswer } from "./glance-view.js";
import { HOLD, lightStretch } from "./marking.js";

import { drawExample, exampleState, pickedState } from "./example-reading.js";

/* As in a reading: long enough that a pointer travelling across the text
   trails no signs, short enough to answer before the reader clicks; once a
   sign stands, the next word is answered at once. */
const DELAY = 150;
const LEAVE = 90;
/* How far a finger moves before a tap is a scroll. */
const SLOP = 10;

export function exampleView(example, reader, { onResize = () => {} } = {}) {
  const unpicked = exampleState(example, reader);
  let state = unpicked;
  const holder = element("div", "welcome-example");
  const sheet = element("div", "sheet welcome-example-sheet");
  const sign = element("div", "glance");
  sign.setAttribute("role", "tooltip");
  holder.append(sheet, sign);
  const phone = onPhone();

  function boxOf(panel) {
    return sheet.querySelector(`.words[data-panel="${panel}"]`);
  }
  const keyOf = (word) => `${word.closest(".words").dataset.panel}:${word.dataset.from}`;

  function draw() {
    drawExample(sheet, state, example, reader);
    /* No system selection under a finger, the page still scrolling. */
    if (phone) for (const panel of [0, 1, 2]) boxOf(panel)?.classList.add("touch-words");
  }
  draw();

  /* A word of the original picked: the reading drawn again with it, its
     entry under the three texts and its spots in them. */
  function pick(word) {
    const picked = pickedState(example, unpicked, { start: Number(word.dataset.from), end: Number(word.dataset.to) });
    if (!picked) return false;
    state = picked;
    draw();
    onResize();
    return true;
  }

  function unlight() {
    for (const node of sheet.querySelectorAll(".glance-lit")) node.classList.remove("glance-lit", "glance-start", "glance-end");
  }

  /* Words and the spaces between them, so that a group reads as one
     stretch the way a marked term does — its ends rounded, as the hover
     lights them. */
  function light(panel, ranges) {
    if (panel >= 0 && ranges.length) lightStretch([...boxOf(panel).querySelectorAll(".w, .g")], ranges, ["glance-lit", "glance-start", "glance-end"]);
  }

  /* The word a finger marked, as a reading marks one (selection.js). */
  const MARKED = ["touch-marked", "touch-first", "touch-last"];
  function unmark() {
    for (const node of sheet.querySelectorAll(".touch-marked")) node.classList.remove(...MARKED);
  }

  function hide() {
    sign.classList.remove("shown");
    unlight();
    unmark();
  }

  /* Over the middle of the word's lit stretch on its line — one place for a
     group, whichever of its words is pointed at — and always over it. */
  function place(word) {
    const pieces = [...word.closest(".words").querySelectorAll(".w, .g")];
    let first = pieces.indexOf(word);
    let last = first;
    if (word.classList.contains("glance-lit")) {
      while (first > 0 && !pieces[first].classList.contains("glance-start")) first--;
      while (last < pieces.length - 1 && !pieces[last].classList.contains("glance-end")) last++;
    }
    const own = word.getBoundingClientRect();
    const boxes = pieces.slice(first, last + 1).map((piece) => piece.getBoundingClientRect())
      .filter((box) => (box.width || box.height) && Math.abs(box.top - own.top) < 2);
    const left = Math.min(own.left, ...boxes.map((box) => box.left));
    const right = Math.max(own.right, ...boxes.map((box) => box.right));
    /* The page may be enlarged (a phone's sheet): boxes come in the
       screen's measure, the sign is placed in the holder's own. */
    const outer = holder.getBoundingClientRect();
    const scale = holder.offsetWidth ? outer.width / holder.offsetWidth : 1;
    const middle = ((left + right) / 2 - outer.left) / scale;
    const width = sign.offsetWidth;
    const x = Math.max(0, Math.min(middle - width / 2, holder.clientWidth - width));
    sign.style.left = `${Math.round(x)}px`;
    sign.style.top = `${Math.round((own.top - outer.top) / scale - sign.offsetHeight)}px`;
  }

  /* What the hover knows about a word: its sign and its places. */
  function answer(word) {
    hide();
    const found = glanceAnswer(sheet, state, reader, Number(word.closest(".words").dataset.panel), word);
    if (!found) return false;
    light(0, found.source);
    light(found.first, found.target);
    light(found.other, found.extra);
    /* No sign under a finger, as in a reading (author 2026-12-09). */
    if (!found.sign || phone) return !!found.sign || !!sheet.querySelector(".glance-lit");
    sign.textContent = found.sign;
    sign.classList.add("shown");
    place(word);
    return true;
  }

  const wordIn = (target) => target?.closest?.(".words[data-panel] .w") || null;

  if (phone) {
    /* A word tapped is answered when the finger lifts; one held, at once,
       while it is still down, as in a reading (selection.js). Held, then
       scrolled, the answer goes. */
    const tap = (touched) => {
      const key = keyOf(touched);
      if (key.startsWith("0:")) pick(touched);
      const [panel, from] = key.split(":");
      const word = boxOf(panel).querySelector(`.w[data-from="${from}"]`);
      if (!word) return;
      answer(word);
      word.classList.add(...MARKED);
    };
    sheet.addEventListener("touchstart", (event) => {
      const touch = event.touches?.[0];
      if (event.touches?.length !== 1 || !touch) return;
      const { clientX: x0, clientY: y0 } = touch;
      const word = wordIn(event.target);
      let moved = false;
      let held = false;
      const holding = word && setTimeout(() => { held = true; tap(word); }, HOLD);
      /* The rest of the touch goes to the node it began on, even where the
         answer to a hold drew the sheet anew and took it off the page. */
      const target = event.target;
      const move = (moving) => {
        const now = moving.touches?.[0];
        if (moved || !now || Math.hypot(now.clientX - x0, now.clientY - y0) <= SLOP) return;
        moved = true;
        clearTimeout(holding);
        if (held) hide();
      };
      const done = (ended) => {
        for (const [type, listener] of listeners) target.removeEventListener(type, listener);
        clearTimeout(holding);
        if (moved || ended.type === "touchcancel") return;
        if (!word) {
          hide();
          return;
        }
        /* A tap is the whole answer: no click after it. */
        ended.preventDefault();
        if (!held) tap(word);
      };
      const listeners = [["touchmove", move], ["touchend", done], ["touchcancel", done]];
      for (const [type, listener] of listeners) target.addEventListener(type, listener, { passive: false });
    }, { passive: true });
    /* A tap anywhere else on the page lets the lights go. */
    document.addEventListener("touchstart", (event) => {
      if (!sheet.contains(event.target)) hide();
    }, { passive: true, capture: true });
  } else {
    let spot = "";
    let timer = 0;
    let leaving = 0;
    sheet.addEventListener("mouseover", (event) => {
      const word = wordIn(event.target);
      if (!word) return;
      clearTimeout(leaving);
      const key = keyOf(word);
      if (key === spot) return;
      spot = key;
      clearTimeout(timer);
      if (sign.classList.contains("shown") || sheet.querySelector(".glance-lit")) answer(word);
      else timer = setTimeout(() => answer(word), DELAY);
    });
    /* The space between two words is still the text. */
    sheet.addEventListener("mouseout", (event) => {
      const piece = ".words[data-panel] .w, .words[data-panel] .g";
      if (!event.target.closest?.(piece) || event.relatedTarget?.closest?.(piece)) return;
      clearTimeout(leaving);
      leaving = setTimeout(() => {
        clearTimeout(timer);
        spot = "";
        hide();
      }, LEAVE);
    });
    sheet.addEventListener("mousedown", () => {
      clearTimeout(timer);
      spot = "";
      hide();
    });
    sheet.addEventListener("click", (event) => {
      const word = wordIn(event.target);
      if (word && word.closest(".words").dataset.panel === "0") pick(word);
    });
  }

  /* A press on a button says nothing, not even "copied" — but a phone's
     three dots open their menu, so that what a row offers can be seen
     (author 2026-12-13); an entry in it reaches its button here and does
     nothing either. */
  sheet.addEventListener("click", (event) => {
    const pressed = event.target.closest?.("button");
    if (!pressed || pressed.classList.contains("row-menu-button")) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  /* A row under the pointer lights its spots in the three texts, as in the
     reading window: the attribute on the window's own root, which the
     stylesheet reads. Not under a finger, as in a reading. */
  const root = () => holder.closest("#app");
  sheet.addEventListener("mouseover", (event) => {
    if (onPhone()) return;
    const row = event.target.closest?.(".row[data-hl]");
    if (row && root()) root().dataset.hl = row.dataset.hl;
  });
  sheet.addEventListener("mouseout", (event) => {
    if (onPhone()) return;
    if (event.target.closest?.(".row[data-hl]") && root()) delete root().dataset.hl;
  });
  return holder;
}
