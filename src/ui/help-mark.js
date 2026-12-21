/* A small round question mark whose answer floats over it in a card of
   its own, in the look of every hover label: shown under the pointer, or
   on a click or tap, which another tap anywhere else takes away (author
   2026-11-18). Where it floats, the stylesheet says by where it stands;
   a card that would hang below the window stands beside the mark instead
   (author 2026-12-03). Shown under the pointer, it stays while the pointer
   goes over into it, until the pointer leaves it (author 2026-12-03). */

import { element, sentence } from "./elements.js";
import { icon } from "./icons.js";
import { onPhone } from "../system.js";

/* What a help card is made of: parts under a title, paragraphs and lists
   of words and nodes as a label gives them, a symbol in a sentence. */

/* A symbol inside a sentence, in the colour it has where it stands: the
   bar's plus beside the area shown in ink (`inBar`), a word's buttons in
   their grey. */
export function inlineIcon(name, inBar = false) {
  const node = element("span", inBar ? "inline-icon in-bar" : "inline-icon");
  node.append(icon(name));
  return node;
}

export function helpText(parts) {
  return sentence("p", "help-text", parts);
}

/* A part of a card, under its title where it has one. */
export function helpPart(title, ...nodes) {
  const part = element("div", "help-part");
  if (title) part.append(element("p", "help-title", title));
  part.append(...nodes);
  return part;
}

/* A list, each line an item. */
export function lineList(lines, className = "help-list", tag = "ul") {
  const list = element(tag, className);
  for (const line of lines) {
    const item = element("li");
    item.append(...[].concat(line));
    list.append(item);
  }
  return list;
}

export function helpMark(label, ...content) {
  const holder = element("div", "learn-review-help");
  const mark = element("button", "learn-review-help-mark", "?");
  mark.type = "button";
  mark.setAttribute("aria-label", label);
  mark.setAttribute("aria-expanded", "false");
  const card = element("div", "learn-review-help-card");
  card.setAttribute("role", "note");
  card.append(...content);
  mark.addEventListener("click", () => {
    const open = mark.getAttribute("aria-expanded") !== "true";
    mark.setAttribute("aria-expanded", String(open));
    if (open && !holder.classList.contains("hover-open")) placed(mark, card);
  });
  heldUnderPointer(holder, mark, card);
  holder.append(card, mark);
  closedOutside(holder.ownerDocument);
  return holder;
}

/* Under the pointer the card comes after a short pause, and stays while
   the pointer is on the mark, on the card or in the margin around both
   (style.css), so that a link in it can be clicked; leaving, it goes after
   a moment, long enough for a pointer crossing a corner. */
const SHOW_AFTER = 200;
const LEAVE_AFTER = 150;
function heldUnderPointer(holder, mark, card) {
  let showing = 0;
  let leaving = 0;
  const byMouse = (event) => !event.pointerType || event.pointerType === "mouse";
  mark.addEventListener("pointerenter", (event) => {
    if (!byMouse(event)) return;
    clearTimeout(leaving);
    if (holder.classList.contains("hover-open")) return;
    clearTimeout(showing);
    showing = setTimeout(() => {
      /* The card is drawn only once opened, so it is measured after. */
      const opened = mark.getAttribute("aria-expanded") === "true";
      holder.classList.add("hover-open");
      if (!opened) placed(mark, card);
    }, SHOW_AFTER);
  });
  holder.addEventListener("pointerenter", (event) => { if (byMouse(event)) clearTimeout(leaving); });
  holder.addEventListener("pointerleave", (event) => {
    if (!byMouse(event)) return;
    clearTimeout(showing);
    clearTimeout(leaving);
    leaving = setTimeout(() => holder.classList.remove("hover-open"), LEAVE_AFTER);
  });
}

/* The part of the window the card can be seen in: below a phone's clock
   (the page itself starts there) and above its areas bar, within whatever
   scrolls it — a bar fixed above a scrolling list covers the list. */
function room(card) {
  const page = card.ownerDocument;
  const view = page.defaultView;
  let ceiling = Math.max(0, page.body.getBoundingClientRect().top);
  let floor = (onPhone() && page.querySelector(".phone-areas")?.getBoundingClientRect().top) || view.innerHeight;
  for (let node = card.parentElement; node && node !== page.body; node = node.parentElement) {
    if (!/auto|scroll|hidden|clip/.test(view.getComputedStyle(node).overflowY)) continue;
    const box = node.getBoundingClientRect();
    if (!box.height) continue;
    ceiling = Math.max(ceiling, box.top);
    floor = Math.min(floor, box.bottom);
  }
  return { ceiling, floor };
}

/* How far from `holder`'s left edge `node` is laid out. */
function offsetIn(node, holder) {
  let left = 0;
  for (let at = node; at && at !== holder; at = at.offsetParent) left += at.offsetLeft;
  return left;
}

const BESIDE_GAP = 6;
const MARGIN = 8;
/* Where the card opens. One that hangs below its mark and would not fit
   whole above the window's foot — or the phone's areas bar — stands
   beside the mark instead, its left edge where it was, its right edge
   just before the mark, its top level with the mark's or as much higher
   as it needs. What still does not fit scrolls inside it on a phone. */
function placed(mark, card) {
  card.classList.remove("beside");
  for (const side of ["top", "right", "bottom", "left", "width", "maxHeight"]) card.style[side] = "";
  card.scrollTop = 0;
  const { ceiling, floor } = room(card);
  const rect = card.getBoundingClientRect();
  const markRect = mark.getBoundingClientRect();
  /* The page is enlarged on a phone: the room measured on screen, the
     card's place set in its own pixels. */
  const scale = card.offsetHeight ? rect.height / card.offsetHeight : 1;
  const below = rect.top >= markRect.bottom - 6;
  const holder = card.offsetParent;
  if (below && holder && rect.bottom + MARGIN > floor) {
    const box = holder.getBoundingClientRect();
    /* Across in the page's own pixels, from where the card and the mark
       are laid out: on a phone's enlarged page what is measured on screen
       does not always meet what is set. */
    const left = card.offsetLeft;
    const end = offsetIn(mark, holder) - BESIDE_GAP / scale;
    if (end - left > 160) {
      card.classList.add("beside");
      card.style.bottom = "auto";
      card.style.right = "auto";
      card.style.left = `${left}px`;
      card.style.width = `${end - left}px`;
      const height = card.getBoundingClientRect().height;
      const top = Math.max(ceiling + MARGIN, Math.min(markRect.top - 1, floor - MARGIN - height));
      card.style.top = `${(top - box.top) / scale}px`;
    }
  }
  if (onPhone()) {
    const top = card.getBoundingClientRect().top;
    card.style.maxHeight = `${Math.max(120, (floor - top - MARGIN) / (scale || 1))}px`;
  }
}

/* The marks open in `root`, by their names, and the same opened again once
   it is drawn anew: a page drawn again by itself — a story arriving under
   an open explanation — leaves it open (author 2026-11-29). Only a press
   elsewhere closes one. */
export function openHelpMarks(root) {
  return [...root.querySelectorAll('.learn-review-help-mark[aria-expanded="true"]')].map((mark) => mark.getAttribute("aria-label"));
}

export function reopenHelpMarks(root, names) {
  if (!names.length) return;
  for (const mark of root.querySelectorAll(".learn-review-help-mark")) {
    if (!names.includes(mark.getAttribute("aria-label"))) continue;
    mark.setAttribute("aria-expanded", "true");
    const card = mark.parentElement.querySelector(".learn-review-help-card");
    if (card) placed(mark, card);
  }
}

/* Heard once a page: a press elsewhere closes a card, a change of room places it again. */
const watchedPages = new WeakSet();
function closedOutside(page) {
  if (!page || watchedPages.has(page)) return;
  watchedPages.add(page);
  /* The room changes under an open card — a keyboard going away, a
     window made taller: placed again in what there is now. */
  const view = page.defaultView;
  const again = () => {
    for (const mark of page.querySelectorAll('.learn-review-help-mark[aria-expanded="true"]')) {
      const card = mark.parentElement.querySelector(".learn-review-help-card");
      if (card) placed(mark, card);
    }
  };
  /* After the page has taken in the change itself: the end above a
     keyboard is set on the same event (app.js). */
  const soon = () => view.requestAnimationFrame(() => view.requestAnimationFrame(again));
  view?.addEventListener("resize", soon);
  view?.visualViewport?.addEventListener("resize", soon);
  page.addEventListener("pointerdown", (event) => {
    for (const mark of page.querySelectorAll('.learn-review-help-mark[aria-expanded="true"]')) {
      if (!mark.parentElement.contains(event.target)) mark.setAttribute("aria-expanded", "false");
    }
  }, true);
  /* Escape closes a card standing open, and only that: the window's own
     Escape, which would close the window, waits for the next press. */
  page.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const open = [...page.querySelectorAll('.learn-review-help-mark[aria-expanded="true"]')];
    const hovered = [...page.querySelectorAll(".learn-review-help.hover-open")];
    if (!open.length && !hovered.length) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    for (const mark of open) mark.setAttribute("aria-expanded", "false");
    for (const holder of hovered) holder.classList.remove("hover-open");
  }, true);
}
