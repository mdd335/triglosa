/* Whether every bar's hairline on the phone stands exactly while something
   of the page lies behind it (author 2026-11-13, 2026-11-18, 2026-11-25) —
   worked out from what the page shows, not from the classes that are meant
   to bring the line: a rule elsewhere that takes a line away, or a bar that
   was never given one, shows here as it shows to the reader.

   Runs in the page (`String(barLinesWrong)`); returns what is wrong, one
   sentence each, nothing where all is right.

   What is checked: each part of the page that scrolls and is in front (a
   sheet, the reading), as tall as a good part of the screen and as wide as
   it. Its two edges are where its content goes out of sight: its own top
   and foot, or the foot of a line stuck at its top inside it (a sheet's
   title line) and the top of a bar laid over its lower part (the areas'
   bar over the reading). A line at an edge is any 1-pixel border or
   1-pixel layer across most of the width that does not scroll with the
   content, drawn when its colour is not transparent and nothing covers it.
   At each edge: some line drawn exactly while content lies beyond it.
   And no such line anywhere else: one drawn where no part scrolls behind
   it — the areas' bar under a card's ways out — is as wrong as one
   missing (author 2026-12-03). */
export function barLinesWrong() {
  const NEAR = 2.5;
  const wrong = [];
  const alpha = (colour) => {
    if (!colour || colour === "transparent") return 0;
    const parts = colour.match(/\(([^)]*)\)/)?.[1].split(/[\s,/]+/).filter(Boolean) || [];
    return parts.length > 3 ? parseFloat(parts[3]) : 1;
  };
  const name = (node) => {
    const classes = typeof node.className === "string" ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join(".") : "";
    return `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ""}${classes ? `.${classes}` : ""}`;
  };
  const shown = (node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden";
  const all = [...document.querySelectorAll("body *")].filter(shown);

  /* Every possible line: [node it belongs to, y, left, right, drawn]. */
  const lines = [];
  for (const node of all) {
    const style = getComputedStyle(node);
    const box = node.getBoundingClientRect();
    for (const [side, y] of [["Top", box.top], ["Bottom", box.bottom - 1]]) {
      if (style[`border${side}Style`] !== "solid" || Math.abs(parseFloat(style[`border${side}Width`]) - 1) > 0.5) continue;
      lines.push({ node, y, left: box.left, right: box.right, drawn: alpha(style[`border${side}Color`]) > 0, what: `${name(node)} ${side.toLowerCase()} border` });
    }
    for (const pseudo of ["::before", "::after"]) {
      const layer = getComputedStyle(node, pseudo);
      if (layer.content === "none" || !/absolute|fixed/.test(layer.position)) continue;
      if (Math.abs(parseFloat(layer.height) - 1) > 0.5) continue;
      const y = layer.top !== "auto" ? box.top + parseFloat(layer.top) : box.bottom - parseFloat(layer.bottom) - 1;
      lines.push({ node, y, left: box.left, right: box.right, drawn: alpha(layer.backgroundColor) > 0, what: `${name(node)}${pseudo}`, layer: true });
    }
  }
  /* A line under something laid over it is not seen. */
  const seen = (line) => {
    const x = (Math.max(line.left, 0) + Math.min(line.right, innerWidth)) / 2;
    const hit = document.elementFromPoint(x, Math.min(Math.max(line.y + 0.5, 0), innerHeight - 1));
    return !!hit && (hit === line.node || line.node.contains(hit) || hit.contains(line.node));
  };
  const stuck = (node, scroller) => {
    for (let at = node; at && at !== scroller; at = at.parentElement) {
      if (/sticky|fixed/.test(getComputedStyle(at).position)) return true;
    }
    return false;
  };

  const scrollers = all.filter((node) => {
    const style = getComputedStyle(node);
    if (!/auto|scroll/.test(style.overflowY)) return false;
    const box = node.getBoundingClientRect();
    if (box.width < innerWidth * 0.8 || box.height < innerHeight * 0.3) return false;
    /* In front: what stands in its middle is its own. */
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return !!hit && node.contains(hit);
  });
  /* Of two nested, the inner one: the outer holds nothing to scroll. */
  const checked = scrollers.filter((node) => !scrollers.some((other) => other !== node && node.contains(other) && node.scrollHeight <= node.clientHeight + 2));

  const meant = new Set();
  for (const scroller of checked) {
    const box = scroller.getBoundingClientRect();
    /* From the box as drawn: under `zoom` the scroll sizes are not. */
    const style = getComputedStyle(scroller);
    const top = box.top + parseFloat(style.borderTopWidth);
    const foot = box.bottom - parseFloat(style.borderBottomWidth);
    const wide = (node) => {
      const own = node.getBoundingClientRect();
      return own.left <= box.left + box.width * 0.1 && own.right >= box.right - box.width * 0.1;
    };
    /* Where content goes out of sight above: under a line stuck at the top. */
    let above = top;
    let below = foot;
    for (const node of all) {
      if (node === scroller || !wide(node)) continue;
      const style = getComputedStyle(node);
      const own = node.getBoundingClientRect();
      if (own.height > box.height / 2 || own.height < 8) continue;
      const inside = scroller.contains(node);
      if (inside ? style.position !== "sticky" : style.position !== "fixed" || node.contains(scroller)) continue;
      if (own.top <= top + NEAR && own.bottom > top + NEAR) above = Math.max(above, own.bottom);
      if (own.bottom >= foot - NEAR && own.top < foot - NEAR && own.top > top + box.height / 2) below = Math.min(below, own.top);
    }
    const hidden = {
      above: scroller.scrollTop > 2,
      below: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 2,
    };
    for (const [edge, ys] of [["above", [top, above]], ["below", [foot, below]]]) {
      const near = lines.filter((line) => (!scroller.contains(line.node) || line.layer || stuck(line.node, scroller))
        && line.right - line.left >= box.width * 0.8
        && ys.some((y) => Math.abs(line.y - y) <= NEAR || Math.abs(line.y + 1 - y) <= NEAR));
      const drawn = near.filter((line) => line.drawn && seen(line));
      const where = `${name(scroller)} scrolled to ${Math.round(scroller.scrollTop)} of ${scroller.scrollHeight - scroller.clientHeight}`;
      if (hidden[edge]) for (const line of drawn) meant.add(line);
      if (hidden[edge] && !drawn.length) {
        wrong.push(`${where}: content lies ${edge === "above" ? "above its top" : "below its foot"}, but no line is drawn there (lines there: ${near.map((line) => line.what).join(", ") || "none"})`);
      }
      if (!hidden[edge] && drawn.length) {
        wrong.push(`${where}: nothing lies ${edge === "above" ? "above its top" : "below its foot"}, but a line is drawn there (${drawn.map((line) => line.what).join(", ")})`);
      }
    }
  }
  const scrolling = all.filter((node) => /auto|scroll/.test(getComputedStyle(node).overflowY));
  for (const line of lines) {
    if (meant.has(line) || !line.drawn || line.right - line.left < innerWidth * 0.8 || !seen(line)) continue;
    /* A box framed all round — a button, a help card — is no bar's line. */
    const sides = getComputedStyle(line.node);
    if (!line.layer && sides.borderLeftStyle !== "none" && alpha(sides.borderLeftColor) > 0) continue;
    if (scrolling.some((scroller) => scroller.contains(line.node) && scroller !== line.node && !line.layer && !stuck(line.node, scroller))) continue;
    wrong.push(`a line stands where nothing scrolls behind it (${line.what})`);
  }
  return wrong;
}

/* Every part that scrolls and is in front, to `where` of its way: 0 its
   top, 0.5 its middle, 1 its end — told as a scroll is. What lies covered
   stays where it was, as a finger leaves it. Returns the most room any
   part had to scroll. */
export function scrollFront(where) {
  let most = 0;
  for (const node of document.querySelectorAll("body *")) {
    if (!/auto|scroll/.test(getComputedStyle(node).overflowY) || !node.getClientRects().length) continue;
    const room = node.scrollHeight - node.clientHeight;
    if (room <= 0) continue;
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (!hit || !node.contains(hit)) continue;
    node.scrollTop = Math.round(room * where);
    node.dispatchEvent(new Event("scroll"));
    if (box.height > innerHeight * 0.3) most = Math.max(most, room);
  }
  return most;
}
