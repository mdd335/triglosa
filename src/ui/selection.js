/* Picking a word out of a panel, by click or by dragging across several.

   Only panels drawn word by word take part; a panel still standing as plain
   text keeps the system's own selection. */

import { onPhone } from "../system.js";
import { icon } from "./icons.js";
import { HOLD, lightStretch } from "./marking.js";


const wordSpan = (node) => {
  while (node && node !== document) {
    if (node.nodeType === 1 && node.classList?.contains("w")) return node;
    node = node.parentNode;
  }
  return null;
};

const spanOf = (element) => ({
  start: Number(element.dataset.from),
  end: Number(element.dataset.to),
});

/* A click takes the word under the pointer, inside a coloured term too
   (author 2026-11-05, reversing the whole term): the term has its row
   already, and one of its words is what a reader clicking it wants to know
   about. Several words are picked by dragging across them, or on a phone
   by a finger swept across them and the button. */
function fromClick(target) {
  const word = wordSpan(target);
  return word ? spanOf(word) : null;
}

/* Whether a point lies on the text's own lines: a word, the space between
   two, a stop. A click a pixel beside a word looks nothing up and must not
   open the text either. Where the page cannot say (no layout), nothing is. */
function onTheText(box, x, y) {
  const range = document.createRange();
  range.selectNodeContents(box);
  const rects = typeof range.getClientRects === "function" ? range.getClientRects() : [];
  for (const rect of rects) {
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return true;
  }
  return false;
}

/* The original is a field: a click or a tap into the room beside its text
   opens it for writing (author 2026-11-25), the pencil it replaces gone. A
   drag, a sweep, a scroll or a selection made is no click; a word keeps its
   lookup, a button its own action. On the phone too it is the click that
   opens it, as a button's would: a field focused from the touch's own end
   left the keyboard down now and then. */
export function writeOnBlank(box, act) {
  box.classList.add("writes-on-blank");
  const blank = (target, x, y) =>
    !wordSpan(target) && !target.closest?.("button, a, input, textarea, select") && !onTheText(box, x, y);
  let down = false;
  box.addEventListener("mousedown", (event) => {
    down = event.button === 0 && blank(event.target, event.clientX, event.clientY);
  });
  box.addEventListener("click", (event) => {
    const was = down;
    down = false;
    if (!was || !blank(event.target, event.clientX, event.clientY)) return;
    if (window.getSelection?.()?.isCollapsed === false) return;
    act();
  });
}

/* panel is the index the panel has; onPick gets { panel, start, end } once the
   pointer is released. */
/* On a phone a tap looks a word up at once (author 2026-11-30), and a
   finger swept sideways marks several, over lines too (author 2026-11-11):
   the mark stays when the finger is lifted — its places lit in the others
   (glance-view.js), no sign over it — and the card over
   the bar looks up what is marked. Where nothing is looked up, a tap marks
   as a sweep does. A finger held still on a word marks it while still
   down, as the phone's own text does (author 2026-12-21), and looks
   nothing up when lifted; swept sideways from there it marks on, swept up
   or down the page scrolls and the mark goes. Otherwise, swept up or down,
   the page scrolls. A tap beside the words lets the mark go. The system's own
   selection plays no part in these boxes. */
let touchPick = null;
let touchLabel = "";
/* Copying, left of the lookup, a grey symbol as a field's (author
   2026-11-19, moved 2026-11-29): its name, the name once it is done, and
   how the text reaches the clipboard. */
let touchCopy = { label: "", done: "", copy: null };
/* What is marked: the box, its key, the words' place and text, and how it
   is picked. The boxes are drawn anew with every drawing; the mark goes
   with the box of the same key whose words are still the same. */
let touchMark = null;
const markListeners = new Set();
/* SLOP: how far a finger moves before it is a sweep or a scroll. */
const SLOP = 10;

/* What is marked, as { box, panel, start, end, touching }, or null: the
   hover hears of it to light the other panels and write the sign. */
export function onTouchMark(listener) {
  markListeners.add(listener);
  return () => markListeners.delete(listener);
}

const tell = () => {
  const mark = touchMark && { box: touchMark.box, panel: touchMark.panel, start: touchMark.start, end: touchMark.end, touching: !!touchMark.touching };
  for (const listener of markListeners) listener(mark);
};

/* What the row says it does. */
export function nameTouchPick(label, copy = touchCopy) {
  touchLabel = String(label || "");
  touchCopy = copy;
  if (!touchPick) return;
  touchPick.querySelector(".touch-pick-label").textContent = touchLabel;
  const copying = touchPick.querySelector(".touch-pick-copy");
  copying.setAttribute("aria-label", touchCopy.label);
  copying.hidden = !touchCopy.copy || !touchCopy.label;
  touchPick.setAttribute("aria-label", `${touchLabel}: ${touchPick.querySelector(".touch-pick-text").textContent}`);
}

/* A card over the bar for as long as something is marked: what is marked
   and copying on its first line, the lookup over the whole width under
   them (author 2026-11-30). The whole card is the button. */
function touchPickButton() {
  if (touchPick?.isConnected) return touchPick;
  touchPick = document.createElement("button");
  touchPick.type = "button";
  touchPick.className = "touch-pick";
  touchPick.hidden = true;
  const marked = document.createElement("span");
  marked.className = "touch-pick-text";
  const label = document.createElement("span");
  label.className = "touch-pick-label";
  const action = document.createElement("span");
  action.className = "touch-pick-action";
  const copying = document.createElement("span");
  copying.className = "touch-pick-copy";
  copying.setAttribute("role", "button");
  copying.append(icon("copy"));
  /* The chevron of a section folded open: what is marked opens below
     (author 2026-11-30). */
  action.append(icon("open"), label);
  touchPick.append(marked, copying, action);
  nameTouchPick(touchLabel, touchCopy);
  /* On the press, not the click: the tap's own end would otherwise read as
     a tap beside the words. Copying waits for the finger's lift, which the
     clipboard takes as the reader's own doing; the row says so a moment,
     then goes with the mark. */
  let copyPressed = false;
  const press = (event) => {
    event.preventDefault();
    if (event.target.closest?.(".touch-pick-copy")) {
      copyPressed = true;
      return;
    }
    const mark = touchMark;
    unmark();
    mark?.act?.();
  };
  const lift = (event) => {
    if (!copyPressed) return;
    copyPressed = false;
    event.preventDefault();
    const mark = touchMark;
    if (!mark) return;
    Promise.resolve(touchCopy.copy?.(mark.copied || mark.text)).catch(() => {});
    copying.replaceChildren(icon("done"));
    copying.setAttribute("aria-label", touchCopy.done || touchCopy.label);
    setTimeout(() => {
      copying.replaceChildren(icon("copy"));
      copying.setAttribute("aria-label", touchCopy.label);
      if (touchMark === mark) unmark();
    }, 700);
  };
  touchPick.addEventListener("touchstart", press, { passive: false });
  touchPick.addEventListener("mousedown", press);
  touchPick.addEventListener("touchend", lift, { passive: false });
  touchPick.addEventListener("mouseup", lift);
  document.body.append(touchPick);
  return touchPick;
}

const wordsOf = (box) => [...box.querySelectorAll(".w")];

const MARKED = ["touch-marked", "touch-first", "touch-last"];
function clear(box) {
  for (const piece of box.querySelectorAll(".touch-marked")) piece.classList.remove(...MARKED);
}

/* The words and the spaces between them, one stretch as the hover lights
   one, its ends named: there it is rounded and reaches into the space
   beside it, a mark of its own laid over its group's (author 2026-11-12).
   The words are what is returned. */
function paint(box, start, end) {
  clear(box);
  return lightStretch([...box.querySelectorAll(".w, .g")], [{ start, end }], MARKED)
    .filter((piece) => piece.classList.contains("w"));
}

function unmark() {
  if (touchMark?.box) clear(touchMark.box);
  touchMark = null;
  document.documentElement.classList.remove("touch-marking");
  if (touchPick) touchPick.hidden = true;
  tell();
}

/* The mark let go from outside — an area changed by a reading, a reminder
   or a card, with no finger on the page — or its row would float over
   whatever is shown now. */
export const letMarkGo = () => { if (touchMark) unmark(); };

function mark(box, key, panel, onPick, start, end, touching) {
  /* Marked anew in another box: the old one's words let go. */
  if (touchMark?.box && touchMark.box !== box) clear(touchMark.box);
  const words = paint(box, start, end);
  if (!words.length) return unmark();
  const pick = { panel, start, end };
  touchMark = { box, key, panel, start, end, touching, text: words.map((word) => word.textContent).join(" "), act: onPick ? () => onPick(pick) : null };
  document.documentElement.classList.add("touch-marking");
  /* Words that light up what they became and are looked up nowhere (the
     vocabulary's example sentences, the reader's own side of a sentence
     practised): marked, with no row. */
  if (!onPick) {
    if (touchPick) touchPick.hidden = true;
    tell();
    return;
  }
  const row = touchPickButton();
  /* As it stands, the spaces and marks between the words included. */
  const stretch = document.createRange();
  stretch.setStartBefore(words[0]);
  stretch.setEndAfter(words[words.length - 1]);
  row.querySelector(".touch-pick-text").textContent = stretch.toString().replace(/\s+/g, " ").trim();
  touchMark.copied = copiedText(box, stretch);
  nameTouchPick(touchLabel);
  /* Already while a finger sweeps, saying what it has reached (author
     2026-11-30), and then the finger goes through it to the words under
     it: over the page's last lines it stood in the sweep's way. */
  row.hidden = false;
  row.classList.toggle("sweeping", !!touching);
  if (!touching) row.classList.remove("see-through");
  /* On the areas' bar along the bottom (phone-areas.js), wherever its top
     is; in the vocabulary's sheet on the bar at the page's foot where there
     is one, the reviews' answers — not the ways on at a story's end, which
     scroll with it and may lie far below. */
  const sheet = box.closest?.(".learn-sheet");
  row.classList.toggle("in-sheet", !!sheet);
  const answers = sheet?.querySelector(".learn-review-bar:not(.practice-end-bar)");
  const bar = answers?.getBoundingClientRect().height ? answers : document.querySelector(".phone-areas");
  const edge = bar?.getBoundingClientRect();
  const top = edge && edge.height > 0 ? edge.top : window.innerHeight;
  /* Rounded down: the row reaches into the bar rather than leave a hair
     of the page between them. */
  row.style.bottom = `${Math.max(0, Math.floor(window.innerHeight - top))}px`;
  /* A word tapped just above the bar would lie under the row now laid
     there: the page goes up by as much (the page ends with room for it,
     style.css). Not while a finger still sweeps. */
  if (!touching) uncover(words[words.length - 1], row);
  /* What was looked up before steps back while something new is marked
     (the class above): its spots beside the new mark's would read as two
     marks. */
  tell();
}

/* What copying the marked words puts on the clipboard: the stretch as it
   stands, the marks between the words included, and the marks that cling
   to its ends — the full stop after the last word, the "¿" before the
   first (author 2026-11-25). Lines inside it stay lines. */
export function copiedText(box, stretch) {
  const before = document.createRange();
  before.selectNodeContents(box);
  before.setEnd(stretch.startContainer, stretch.startOffset);
  const after = document.createRange();
  after.selectNodeContents(box);
  after.setStart(stretch.endContainer, stretch.endOffset);
  const lead = before.toString().match(/[\p{P}\p{S}]*$/u)[0];
  const tail = after.toString().match(/^[\p{P}\p{S}]*/u)[0];
  return (lead + stretch.toString() + tail).replace(/[^\S\n]+/g, " ").trim();
}

function uncover(word, row) {
  const covered = word.getBoundingClientRect().bottom - row.getBoundingClientRect().top;
  if (!(covered > 0)) return;
  for (let at = word.parentElement; at; at = at.parentElement) {
    if (!/(auto|scroll)/.test(window.getComputedStyle(at).overflowY) || at.scrollHeight <= at.clientHeight) continue;
    /* The system scrolls the word above the row, the row's room kept as
       the scroller's padding in its own measure, before the phone's
       enlargement: counted by hand, the enlargement was taken out once too
       often and the word stayed partly under the card (author 2026-11-30). */
    const frame = at.getBoundingClientRect();
    const zoom = at.clientHeight ? frame.height / at.clientHeight : 1;
    at.style.scrollPaddingBottom = `${Math.max(0, frame.bottom - row.getBoundingClientRect().top + 8) / zoom}px`;
    word.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    return;
  }
}

/* After a drawing: the mark found again in the box drawn in its box's place,
   or let go where there is none. */
let checking = 0;
function carry(box, key, panel, onPick) {
  if (touchMark && touchMark.key === key && touchMark.box !== box && !touchMark.box.isConnected) {
    const words = wordsOf(box).filter((word) => Number(word.dataset.from) >= touchMark.start && Number(word.dataset.to) <= touchMark.end);
    if (words.map((word) => word.textContent).join(" ") === touchMark.text) {
      mark(box, key, panel, onPick, touchMark.start, touchMark.end, touchMark.touching);
    }
  }
  clearTimeout(checking);
  checking = setTimeout(() => { if (touchMark && !touchMark.box.isConnected) unmark(); }, 0);
}

/* A tap anywhere but on words or the button lets the mark go; a finger
   that moved was scrolling and leaves it. */
let watchingBeside = false;
function watchBeside() {
  if (watchingBeside) return;
  watchingBeside = true;
  document.addEventListener("scroll", () => { scrolled = Date.now(); }, { passive: true, capture: true });
  let down = null;
  document.addEventListener("touchstart", (event) => {
    const touches = event.touches || [];
    const { clientX: x, clientY: y } = touches[0] || {};
    down = touches.length === 1 && !event.target.closest?.(".touch-pick") && !pickable(event.target) ? { x, y } : null;
  }, { passive: true, capture: true });
  document.addEventListener("touchmove", (event) => {
    const touch = event.touches?.[0];
    if (down && touch && Math.hypot(touch.clientX - down.x, touch.clientY - down.y) > SLOP) down = null;
  }, { passive: true, capture: true });
  document.addEventListener("touchend", () => {
    if (down && touchMark) unmark();
    down = null;
  }, { passive: true, capture: true });
}

const boxKeys = new WeakMap();
function pickable(node) {
  const word = wordSpan(node);
  if (!word) return null;
  for (let box = word.parentNode; box && box !== document; box = box.parentNode) {
    if (boxKeys.has(box)) return { word, box };
  }
  return null;
}

/* When the page last moved: a finger put down on a page still gliding
   stops it, and is no tap on the word it lands on. */
let scrolled = 0;
const STOPPING = 150;

/* A finger lands a little below where its owner aims (3a, author
   2026-11-30): the point is read a few pixels higher first. */
const LIFT = 4;
function wordAt(x, y) {
  return pickable(document.elementFromPoint(x, y - LIFT)) || pickable(document.elementFromPoint(x, y));
}

const rtl = (box) => window.getComputedStyle(box).direction === "rtl";

/* The word a sweep starts on: where the finger went down, or the next one
   the way it sweeps where it went down on the last sliver of a word, a
   quarter of it and at most 8 px. */
function sweepStart(x0, y0, rightwards, key) {
  const found = wordAt(x0, y0);
  if (!found || boxKeys.get(found.box) !== key) return null;
  const words = wordsOf(found.box);
  const at = words.indexOf(found.word);
  const onward = rightwards !== rtl(found.box);
  const box = found.word.getBoundingClientRect();
  const sliver = Math.min(box.width / 4, 8);
  const left = rightwards ? box.right - x0 : x0 - box.left;
  const next = words[at + (onward ? 1 : -1)];
  if (next && left >= 0 && left < sliver) {
    const beside = next.getBoundingClientRect();
    if (Math.abs(beside.top - box.top) < box.height / 2) return spanOf(next);
  }
  return spanOf(found.word);
}

/* Where a sweep reaches with the finger over this word (3b, author
   2026-11-30): a word further on joins once the finger is past its middle,
   and one already in stays until the finger has left it, so the mark's end
   does not flicker between two words. */
function sweptTo({ box, word }, x, anchor, now) {
  const words = wordsOf(box);
  const at = words.indexOf(word);
  const from = words.findIndex((one) => Number(one.dataset.from) === anchor.start);
  if (from < 0 || at === from) return { start: Math.min(anchor.start, spanOf(word).start), end: Math.max(anchor.end, spanOf(word).end) };
  const onward = at > from;
  const reached = now ? words.findIndex((one) => Number(onward ? one.dataset.to : one.dataset.from) === (onward ? now.end : now.start)) : from;
  const rect = word.getBoundingClientRect();
  const middle = (rect.left + rect.right) / 2;
  const past = (x > middle) !== (onward === rtl(box));
  const further = onward ? at > reached : at < reached;
  const end = further && !past ? at + (onward ? -1 : 1) : at;
  const one = words[end];
  return onward
    ? { start: anchor.start, end: Math.max(anchor.end, Number(one.dataset.to)) }
    : { start: Math.min(anchor.start, Number(one.dataset.from)), end: anchor.end };
}

function watchTouch(box, panel, onPick, key) {
  boxKeys.set(box, key);
  box.classList.add("touch-words");
  /* Words that look nothing up are marked in one grey, the group's
     (author 2026-11-18): the stronger says what a lookup would take. */
  box.classList.toggle("touch-plain", !onPick);
  carry(box, key, panel, onPick);
  watchBeside();
  box.addEventListener("touchstart", (event) => {
    if (event.touches?.length !== 1) return;
    /* Begun in the margin beside the words, a sweep starts at the first
       word it reaches; a tap there is a tap beside them. */
    const word = wordSpan(event.target);
    if (word && !box.contains(word)) return;
    const { clientX: x0, clientY: y0 } = event.touches[0];
    let anchor = word ? spanOf(word) : null;
    let sweeping = false;
    let gone = false;
    let held = false;
    const stopping = Date.now() - scrolled < STOPPING;
    const holding = anchor && setTimeout(() => {
      if (gone || sweeping || !box.isConnected) return;
      held = true;
      mark(box, key, panel, onPick, anchor.start, anchor.end, true);
    }, HOLD);
    /* The rest of a touch goes to the node it began on, even where a
       drawing in the meantime took it off the page: heard there. */
    const target = event.target;
    const move = (moved) => {
      if (gone || !moved.touches?.[0]) return;
      const { clientX: x, clientY: y } = moved.touches[0];
      if (!sweeping) {
        if (Math.hypot(x - x0, y - y0) <= SLOP) return;
        clearTimeout(holding);
        if (Math.abs(y - y0) > Math.abs(x - x0)) {
          gone = true;
          /* Held, then scrolled: the finger meant the page. */
          if (held) unmark();
          return;
        }
        sweeping = true;
        if (!held) anchor = sweepStart(x0, y0, x > x0, key) || anchor;
      }
      if (moved.cancelable) moved.preventDefault();
      const found = wordAt(x, y);
      if (!found || boxKeys.get(found.box) !== key) return;
      anchor ||= spanOf(found.word);
      const stretch = sweptTo(found, x, anchor, touchMark?.key === key && touchMark.touching ? touchMark : null);
      mark(found.box, key, panel, onPick, stretch.start, stretch.end, true);
      /* The finger down where the card lies: the card all but clears, so
         the words under it are seen as they are marked. */
      if (touchPick && !touchPick.hidden) touchPick.classList.toggle("see-through", y > touchPick.getBoundingClientRect().top - 12);
    };
    const done = (ended) => {
      for (const [type, listener] of listeners) target.removeEventListener(type, listener);
      clearTimeout(holding);
      if (gone) return;
      /* No click after it: a word touched is marked, not picked. A tap
         beside the words keeps its click, which opens the field
         (writeOnBlank). */
      if (ended.cancelable && (sweeping || anchor)) ended.preventDefault();
      if (ended.type === "touchcancel" && !held) return;
      if ((sweeping || held) && touchMark?.key === key) {
        /* The card comes once the finger is lifted, and the words under
           it go up above it. */
        mark(touchMark.box, key, panel, onPick, touchMark.start, touchMark.end, false);
      } else if (!sweeping && anchor && touchMark?.key === key && !touchMark.touching
                 && anchor.start >= touchMark.start && anchor.end <= touchMark.end) {
        /* A tap on what is marked lets it go (author 2026-11-27). */
        unmark();
      } else if (!sweeping && anchor && onPick) {
        /* A word tapped is looked up at once (author 2026-11-30): one word
           is mostly hit right, and one hit wrong costs a tap either way. A
           tap that stopped the page scrolling looks nothing up. */
        if (stopping) return;
        unmark();
        onPick({ panel, start: anchor.start, end: anchor.end });
      } else if (!sweeping && anchor) {
        /* Drawn anew under the finger: the box now in its place. */
        const point = ended.changedTouches?.[0];
        const found = !box.isConnected && point ? pickable(document.elementFromPoint(point.clientX, point.clientY)) : null;
        const into = box.isConnected ? box : found && boxKeys.get(found.box) === key ? found.box : null;
        if (into) mark(into, key, panel, onPick, anchor.start, anchor.end, false);
      }
    };
    const listeners = [["touchmove", move], ["touchend", done], ["touchcancel", done]];
    for (const [type, listener] of listeners) target.addEventListener(type, listener, { passive: false });
  }, { passive: true });
}

/* key names the box among those of a reading, so that a mark outlives
   the drawing that replaces it. */
/* `onPick` null: on a phone the words are marked and their places lit, and
   nothing is looked up; elsewhere nothing happens. */
export function watchSelection(box, panel, onPick, key = `panel:${panel}`) {
  let anchor = null;
  if (onPhone()) {
    watchTouch(box, panel, onPick, key);
    return;
  }
  if (!onPick) return;

  const extend = (target) => {
    const word = wordSpan(target);
    if (!word || !anchor) return;
    const here = spanOf(word);
    onPick({
      panel,
      start: Math.min(anchor.start, here.start),
      end: Math.max(anchor.end, here.end),
      dragging: true,
    });
  };

  box.addEventListener("mousedown", (event) => {
    if (event.button !== 0) return;
    const word = wordSpan(event.target);
    if (!word) return;
    event.preventDefault();
    anchor = spanOf(word);
    const range = fromClick(event.target);
    if (range) onPick({ panel, ...range, dragging: true });

    const move = (moved) => extend(moved.target);
    const up = (released) => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      const word = wordSpan(released.target);
      /* Released on the word it started on: that is a click. */
      const range = word && word !== box && anchor.start === spanOf(word).start
        ? fromClick(released.target)
        : null;
      if (range) onPick({ panel, ...range });
      else if (word) {
        const here = spanOf(word);
        onPick({
          panel,
          start: Math.min(anchor.start, here.start),
          end: Math.max(anchor.end, here.end),
        });
      } else onPick({ panel, ...anchor });
      anchor = null;
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  });
}
