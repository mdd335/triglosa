/* A finger swept in from the screen's left edge goes one step back on the
   sheet that lies on top, as everywhere on an iPhone (author 2026-11-18):
   the sheet follows the finger — its page alone where the way back is a
   step within it, with the page it leads back to drawn beneath where the
   way back can draw it (`peek`, author 2026-11-18), else the sheet's own
   ground — and once let go far enough, or quickly, the page slides off
   to the right and its first way back (`[data-back]`) is pressed. A sheet with no way back (a question to be answered) does
   not move. The reading under the sheets has no step back of this kind. */

const EDGE = 24;
const DECIDE = 10;
const FAR = 0.3;
const FAST = 0.5;
const SLIDE_MS = 200;
/* How far left the page beneath starts, a share of the width. */
const UNDER_SHIFT = 0.25;

/* The sheet on top: the one drawn over the others, the later of two at
   one height. */
function uppermost(document) {
  const view = document.defaultView;
  let top = null;
  let height = -Infinity;
  for (const sheet of document.querySelectorAll(".settings-sheet")) {
    /* An area not shown (phone-areas.js) is no sheet on top. */
    if (sheet.hidden) continue;
    const z = Number(view.getComputedStyle(sheet).zIndex) || 0;
    if (z >= height) {
      top = sheet;
      height = z;
    }
  }
  return top;
}

const firstBack = (sheet) => [...sheet.querySelectorAll("[data-back]")].find((node) => !node.disabled && node.offsetParent !== null) || null;

/* The page a step leads back to, beneath the one moved: in the moved
   page's own kind of box, so that it is drawn as it will stand. Nothing
   where the way back cannot draw it, or drawing fails. */
function underlayFor(moved, back) {
  if (typeof back.peek !== "function") return null;
  let drawn;
  try {
    drawn = back.peek();
  } catch {
    return null;
  }
  if (!drawn) return null;
  const under = moved.cloneNode(false);
  under.classList.remove("scrolled", "more-above", "more-below");
  under.classList.add("edge-underlay");
  under.removeAttribute("style");
  under.append(...[drawn].flat());
  moved.before(under);
  /* Scrolled as it will stand: the list where it was left. */
  const top = back.peekTop?.();
  if (top) under.scrollTop = top;
  return under;
}

export function watchEdgeSwipe(document) {
  let swipe = null;

  const settle = (done, away, then) => {
    const { moved, under } = done;
    moved.style.transition = `transform ${SLIDE_MS}ms ease-out`;
    moved.style.transform = away ? "translateX(100%)" : "";
    if (under) {
      under.style.transition = `transform ${SLIDE_MS}ms ease-out`;
      under.style.transform = away ? "" : `translateX(${-UNDER_SHIFT * 100}%)`;
    }
    setTimeout(() => {
      try {
        then?.();
      } finally {
        moved.style.transition = "";
        if (away) moved.style.transform = "";
        moved.classList.remove("edge-moving");
        under?.remove();
      }
    }, SLIDE_MS);
  };

  document.addEventListener("touchstart", (event) => {
    swipe = null;
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (touch.clientX > EDGE) return;
    const sheet = uppermost(document);
    const back = sheet && firstBack(sheet);
    if (!back) return;
    /* A sheet drawn larger (style.css) moves by its own lengths. */
    const zoom = parseFloat(document.defaultView.getComputedStyle(sheet).zoom) || 1;
    const moved = back.dataset.back === "close" ? sheet : sheet.firstElementChild || sheet;
    swipe = { sheet, moved, back, zoom, x: touch.clientX, y: touch.clientY, at: event.timeStamp, moving: false, dx: 0 };
  }, { capture: true, passive: true });

  document.addEventListener("touchmove", (event) => {
    if (!swipe || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = touch.clientX - swipe.x;
    const dy = touch.clientY - swipe.y;
    if (!swipe.moving) {
      if (Math.abs(dy) > DECIDE && Math.abs(dy) > Math.abs(dx)) {
        swipe = null;
        return;
      }
      if (dx < DECIDE) return;
      swipe.moving = true;
      document.activeElement?.blur?.();
      if (swipe.back.dataset.back !== "close") swipe.under = underlayFor(swipe.moved, swipe.back);
      swipe.moved.classList.add("edge-moving");
    }
    event.preventDefault();
    event.stopPropagation();
    swipe.dx = Math.max(0, dx);
    swipe.moved.style.transition = "";
    swipe.moved.style.transform = `translateX(${swipe.dx / swipe.zoom}px)`;
    /* The page beneath comes in from a little to the left, as the system's own. */
    if (swipe.under) {
      const width = document.documentElement.clientWidth || 1;
      swipe.under.style.transform = `translateX(${-Math.max(0, width - swipe.dx) * UNDER_SHIFT / swipe.zoom}px)`;
    }
  }, { capture: true, passive: false });

  const end = (event) => {
    const done = swipe;
    swipe = null;
    if (!done?.moving) return;
    event.stopPropagation();
    const width = document.documentElement.clientWidth || 1;
    const speed = done.dx / Math.max(1, event.timeStamp - done.at);
    const back = done.dx > width * FAR || speed > FAST;
    settle(done, back, back ? () => done.back.click() : null);
  };
  document.addEventListener("touchend", end, { capture: true });
  document.addEventListener("touchcancel", (event) => {
    const done = swipe;
    swipe = null;
    if (done?.moving) {
      event.stopPropagation();
      settle(done, false);
    }
  }, { capture: true });
}

/* A tap on the status bar takes what lies on top back to its start, as in
   every app (author 2026-11-18): the uppermost sheet's scrolling part, or
   the reading's where no sheet is open. Translation.swift hears the tap
   and says so (`triglosa-status-tap`). */
export const STATUS_TAP = "triglosa-status-tap";

function scrollerIn(document, within) {
  const view = document.defaultView;
  const scrolls = (node) => node.scrollHeight > node.clientHeight + 1
    && /auto|scroll/.test(view.getComputedStyle(node).overflowY);
  let node = document.elementFromPoint?.(view.innerWidth / 2, view.innerHeight / 2) || null;
  if (!within.contains(node)) node = within;
  for (; node && node !== document.documentElement; node = node.parentElement) {
    if (scrolls(node)) return node;
    if (node === within) break;
  }
  return [...within.querySelectorAll("*")].find(scrolls) || null;
}

export function watchStatusTap(document) {
  document.defaultView.addEventListener(STATUS_TAP, () => {
    const within = uppermost(document) || document.getElementById("app") || document.body;
    const scroller = scrollerIn(document, within);
    if (!scroller || scroller.scrollTop <= 0) return;
    scroller.scrollTo({ top: 0, behavior: "smooth" });
  });
}
