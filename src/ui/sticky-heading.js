/* The title line names the section that is at the top (author 2026-11-24).

   The line with the window's buttons stays where it is; its heading is the
   first section's while the page is at its start. Scrolled, it is the heading of
   the section whose own heading has gone up under the line, and the next
   heading coming up pushes it out of the line as it arrives, the way a
   phone's lists keep their section headings — one continuous movement with
   the page, no fade, no jump. A section's own buttons (its fold, its plus)
   are not taken along: the line holds the name alone, and the buttons are
   back on the heading when it is scrolled back down.

   The headings in the page are left alone; what stands in the line is a
   copy of each, laid in a layer over the heading's place and moved by the
   scroll. `band` is the line, `heading` the first section's heading in it,
   `sheet` what holds the sections. */

const GAP = 4;

/* A section's heading as the line shows it: its words, without its
   buttons, its choices or what appears under a pointer. */
function copyOf(label) {
  const copy = label.cloneNode(true);
  for (const node of copy.querySelectorAll("button, select, .status, .pill-label, .actions, .trail, svg, input")) node.remove();
  copy.removeAttribute("id");
  copy.classList.add("stuck-label");
  copy.setAttribute("aria-hidden", "true");
  return copy;
}

const visible = (node) => node.getClientRects().length > 0;

export function stickyHeading({ band, heading, sheet }) {
  const layer = document.createElement("div");
  layer.className = "heading-stuck";
  band.append(layer);
  const copies = new WeakMap();
  let scheduled = false;

  const copyFor = (label) => {
    const key = label.textContent;
    const kept = copies.get(label);
    if (kept && kept.key === key) return kept.node;
    const node = copyOf(label);
    copies.set(label, { key, node });
    return node;
  };

  function place() {
    scheduled = false;
    const box = band.getBoundingClientRect();
    if (!box.height) return;
    /* Measured as the screen shows it; set in the page's own lengths, which
       a phone enlarges (style.css, --zoom). */
    const zoom = band.offsetHeight ? box.height / band.offsetHeight : 1;
    const px = (length) => `${length / zoom}px`;
    /* Where the first section's heading stands at rest, in the line: its words'
       top, which every heading is lined up by. */
    heading.style.transform = "";
    heading.style.clipPath = "";
    heading.style.visibility = "";
    const rest = heading.getBoundingClientRect();
    const words = (node) => (node.querySelector(".name") || node).getBoundingClientRect();
    const restWords = words(heading);
    const restTop = restWords.top - box.top;
    const restHeight = restWords.height || 13;
    const labels = [...sheet.querySelectorAll("section > .label")].filter(visible);
    const tops = labels.map((label) => words(label).top - box.top);
    const inside = labels.map((label) => words(label).top - label.getBoundingClientRect().top);
    /* The last heading gone up into the line, and the next one coming. */
    let stuck = -1;
    for (let index = 0; index < labels.length; index++) if (tops[index] <= restTop) stuck = index;
    const next = stuck + 1 < labels.length && tops[stuck + 1] < box.height ? stuck + 1 : -1;
    const pushed = next >= 0 ? Math.min(restTop, tops[next] - restHeight - GAP) : restTop;
    const shown = [];
    if (stuck < 0) {
      /* The first section's own heading, its language choice and all, pushed. */
      const by = pushed - restTop;
      if (by) {
        heading.style.transform = `translateY(${px(by)})`;
        heading.style.clipPath = `inset(${px(Math.max(0, -(rest.top - box.top + by)))} -40px -60px -40px)`;
      }
    } else {
      heading.style.visibility = "hidden";
      shown.push([copyFor(labels[stuck]), pushed - inside[stuck]]);
    }
    if (next >= 0) shown.push([copyFor(labels[next]), tops[next] - inside[next]]);
    layer.style.left = px(rest.left - box.left);
    const buttons = band.querySelector(".window-actions")?.getBoundingClientRect();
    layer.style.right = px(buttons && buttons.width ? box.right - buttons.left + 8 : 0);
    layer.replaceChildren(...shown.map(([node]) => node));
    for (const [node, top] of shown) node.style.transform = `translateY(${px(top)})`;
  }

  const later = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(place);
  };
  /* Whatever scrolls the page: the sheet on a computer, the page itself on
     a phone. */
  document.addEventListener("scroll", later, { capture: true, passive: true });
  window.addEventListener("resize", later);
  return { refresh: later };
}
