/* Pointing into a chart (growth-view.js, days-view.js) with the pointer
   or a finger. The pointer shows what is under it at once. A finger may
   mean the chart or the page (author 2026-12-03: a scroll begun on a chart
   flashed its mark, and a sweep that drifted up or down lost it): it is
   left to the page until it says otherwise — moved sideways first, or held
   still for a moment — and from then on it is the chart's alone, the page
   not scrolling under it until it is lifted. */

/* How far a finger moves before its way counts, and how long it is held
   still before it means the chart. */
const SLOP = 6;
const HOLD = 180;

export function scrubbing(target, show, hide) {
  let finger = null;
  const end = () => {
    if (!finger) return;
    clearTimeout(finger.timer);
    const shown = finger.mode === "chart";
    finger = null;
    if (shown) hide();
  };
  target.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") {
      show(event);
      return;
    }
    end();
    finger = { x: event.clientX, y: event.clientY, last: event, mode: null };
    finger.timer = setTimeout(() => {
      if (finger && !finger.mode) {
        finger.mode = "chart";
        show(finger.last);
      }
    }, HOLD);
  });
  target.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "touch") {
      show(event);
      return;
    }
    if (!finger) return;
    finger.last = event;
    if (finger.mode === "chart") show(event);
  });
  /* The way decided on the first move past the slop; the page's scroll
     held off from there on while the finger is the chart's. */
  target.addEventListener("touchmove", (event) => {
    if (!finger) return;
    const touch = event.touches[0];
    if (!finger.mode) {
      const across = Math.abs(touch.clientX - finger.x);
      const down = Math.abs(touch.clientY - finger.y);
      if (Math.max(across, down) < SLOP) return;
      clearTimeout(finger.timer);
      finger.mode = across >= down ? "chart" : "page";
      if (finger.mode === "chart") show(finger.last);
    }
    if (finger.mode === "chart" && event.cancelable) event.preventDefault();
  }, { passive: false });
  target.addEventListener("pointerup", (event) => { if (event.pointerType === "touch") end(); });
  target.addEventListener("pointercancel", () => { if (finger) end(); else hide(); });
  target.addEventListener("pointerleave", (event) => { if (event.pointerType !== "touch") hide(); });
}
