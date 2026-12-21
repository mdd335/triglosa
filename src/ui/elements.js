/* The few shapes the window is built from. Nothing here knows what the app
   does; it only knows what a section and a labelled field look like. */

import { icon } from "./icons.js";
import { onPhone } from "../system.js";

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/* A sentence of a label's parts — strings, and nodes such as a link to the
   settings (`settingsLink`). */
export function sentence(tag, className, parts) {
  const node = element(tag, className);
  node.append(...[].concat(parts));
  return node;
}

/* A fixed bar's hairline only while something scrolls behind it, on every
   bar alike: `top` gets the class `above` while something of `scroller`
   has gone up past its top edge, `foot` the class `below` while something
   lies under its foot. */
export function barEdges(scroller, { top = scroller, above = "", foot = scroller, below = "" } = {}) {
  if (above) top.classList.toggle(above, scroller.scrollTop > 2);
  if (below) foot.classList.toggle(below, scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 2);
}

/* The same, kept as `scroller` scrolls; the check is returned for whatever
   else moves the page. */
export function watchBarEdges(scroller, edges, { signal } = {}) {
  const edge = () => barEdges(scroller, edges);
  scroller.addEventListener("scroll", edge, { passive: true, signal });
  return edge;
}

/* A bar at a page's foot (`foot-bar`) has its line exactly while the page
   it stands under goes on below it: worked out from what stands just above
   the bar on the screen, not from which page or sheet is open, so that a
   card, a note or another bar laid over a page leaves no line between
   itself and the bar (author 2026-12-03). What stands there belongs to the
   page when the nearest part that scrolls holds it before anything fixed
   or stuck does. */
export function footBarLines(root = document) {
  for (const bar of root.querySelectorAll(".foot-bar")) {
    const box = bar.getBoundingClientRect();
    const hit = box.height ? root.elementFromPoint(box.left + box.width / 2, box.top - 2) : null;
    const scroller = hit && scrollerHolding(hit);
    const line = !!scroller && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 2;
    if (bar.classList.contains("bar-line") !== line) bar.classList.toggle("bar-line", line);
  }
}

function scrollerHolding(node) {
  for (let at = node; at && at !== document.body; at = at.parentElement) {
    /* A field scrolls its own text, not the page it stands in. */
    if (at.matches("textarea, input, select")) continue;
    const style = getComputedStyle(at);
    if (/auto|scroll/.test(style.overflowY)) return at;
    if (/fixed|sticky/.test(style.position)) return null;
  }
  return null;
}

/* The same, kept whatever moves the page: a scroll, a size, a sheet put
   in front or away. Returns the check, for anything else. */
export function watchFootBars() {
  let soon = 0;
  const check = () => {
    if (!soon) soon = requestAnimationFrame(() => { soon = 0; footBarLines(); });
  };
  document.addEventListener("scroll", check, { capture: true, passive: true });
  for (const name of ["transitionend", "animationend"]) document.addEventListener(name, check, true);
  addEventListener("resize", check);
  new MutationObserver(check).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "style"] });
  check();
  return check;
}

/* A way back: a word of text after its symbol, on a rounded ground under
   the pointer — the vocabulary's look, on every page and sheet. `way` is
   what a finger swept in from the screen's left edge does with it on a
   phone (edge-swipe.js): "step" back within the sheet, or "close" it; the
   first of these on a sheet is the one pressed. No `way`: a button of the
   same look that leads nowhere back (a card's paste). */
export function backButton(label, onBack, { way = "step", symbol = "previous" } = {}) {
  const back = element("button", "way-back");
  back.type = "button";
  if (way) back.dataset.back = way;
  back.append(icon(symbol), element("span", "", label));
  if (onBack) back.addEventListener("click", onBack);
  return back;
}

/* A section: its heading outside, the box under it.

   The heading stands above the box rather than inside it. Six sections nest
   otherwise — a frame inside a frame — and the eye has to work out which
   heading belongs to which content instead of reading down the column.

   status is the quiet word at the right end of the heading line, saying what
   this section is doing right now.

   plain is for the sections below the translations. Those hold a list and no
   box, so what they say while they work, and what they say when they found
   nothing, is a sentence and not a box either — a frame that appears only
   while a section is empty frames the one moment there is nothing to frame.

   name is how the window finds a section again once it is drawn. Only the one
   that has to be found carries it.

   bare is for the one section whose heading is not in the sheet at all: the
   original's heading line stands above the sheet, because it carries the
   window's own buttons and they may not scroll away with the text. */
export function pane({ title, status, body, rows, muted, plain, bare, name }) {
  const section = element("section", "pane");
  if (name) section.dataset.section = name;

  if (!bare) {
    const label = element("div", "label");
    label.append(element("span", "name", title));
    label.append(element("span", "status", status || ""));
    section.append(label);
  }

  const frame = element("div", "frame");
  const classes = ["box"];
  if (rows) classes.push("rows");
  if (plain) classes.push("plain");
  if (muted) classes.push("muted");
  const box = element("div", classes.join(" "));
  if (body !== undefined) box.textContent = body;
  frame.append(box);
  section.append(frame);
  return section;
}

/* The one line under the panels where there is no model, saying what one
   would add. The sections a model fills are not drawn at all then: a row of
   empty areas says three times over what one sentence says once.

   `device` where Apple translated what stands there: the note says so
   first, in the one wording every such note has, and then what a model
   adds at this place — a reading, or a word looked up (`short`) (author
   2026-11-05). `declined` where a model is set up and its reader did not
   let texts go to it (a phone): then the line says where to allow it. */
export function lockedNote(text, { device = false, short = false, declined = false, said = false, link = (word) => word } = {}) {
  /* `said`: a panel already carries the sentence about the refusal, and it
     does not stand twice in view. Null where nothing is left to say.
     `link` makes the word for the settings a way there. */
  const how = declined ? (said ? [] : [text.modelDeclined]) : (short ? text.lockedHowShort : text.lockedHow)(link);
  const parts = device ? [text.byApple, ...(how.length ? [" ", ...how] : [])] : how;
  return parts.length ? sentence("p", "hint locked-note", parts) : null;
}

/* A heading inside the settings, above the rows it belongs to. Nine rows in
   one column is a list, not a form; four short groups can be skimmed. */
export function group(title) {
  return element("h2", "group", title);
}

/* A settings row: label, control, and one line saying what the setting is
   for. Every setting is a decision pushed onto someone, so each one says why
   it is worth their attention. */
const BOXES = "input, select, textarea";

export function field({ label, intro, lead, hint, control, beside = true }) {
  const row = element("div", "field");
  const name = element("label", null, label);
  row.append(name);
  /* A switch stands beside its name, which names it and does not turn it:
     a click on the words is no click on the switch. */
  if (control.matches?.("input.toggle")) control.setAttribute("aria-label", label);
  /* A field or a list is named for a screen reader by the words above it,
     where it is the row's only one and has no name of its own. */
  const boxes = control.matches?.(BOXES) ? [control] : [...(control.querySelectorAll?.(BOXES) || [])];
  if (boxes.length === 1 && !boxes[0].hasAttribute("aria-label")) boxes[0].setAttribute("aria-label", label);
  /* A switch or a single list stands at the row's right end, where every
     other one stands; anything wider goes under the name. A list among
     others that stand under their names stays with them (`beside`). */
  if (beside && control.matches?.("input.toggle, select, input.count")) row.classList.add("beside");
  /* What the setting does, where it has to be read before the control is
     touched rather than after. */
  if (lead) row.append(element("p", "hint", lead));
  /* What the field is for as a whole, more than the button under it: in
     the window's ink, as the sentences above a button in About Triglosa. */
  if (intro) row.append(element("p", "hint standalone", intro));
  row.append(control);
  if (hint) row.append(element("p", "hint", hint));
  return row;
}

/* A menu. An entry with `group` is a heading over its own `options`, after
   a line where anything stands before it: an entry the system draws greyed
   and that cannot be chosen, the options under it not set in, as the
   reading window's language list draws its own. */
export function select(options, value) {
  const node = element("select");
  const add = (holder, option) => {
    const item = element("option", null, option.label);
    item.value = option.value;
    if (option.value === value) item.selected = true;
    holder.append(item);
  };
  for (const option of options) {
    if (!option.group) {
      add(node, option);
      continue;
    }
    if (node.children.length) node.append(element("hr"));
    const heading = element("option", null, option.group);
    heading.disabled = true;
    heading.value = "";
    node.append(heading);
    for (const inside of option.options) add(node, inside);
  }
  return node;
}

/* A whole number typed in, one look everywhere: its arrows a little apart
   from it, and on a phone the keyboard of digits alone. */
export function numberInput(value, { min = 0, max = 9999 } = {}) {
  const node = element("input", "count");
  /* On a phone a text field with the digits' keyboard: a number field
     takes no caret placed by the page (author 2026-12-01). */
  node.type = onPhone() ? "text" : "number";
  node.min = String(min);
  node.max = String(max);
  node.step = "1";
  node.inputMode = "numeric";
  node.pattern = "[0-9]*";
  node.value = String(value);
  if (onPhone()) caretAtEnd(node);
  return node;
}

/* A finger tapping into a short field lands with the caret at its end,
   wherever on the digits it touched: setting it there by hand was fiddly
   (author 2026-12-01). The tap sets its own caret after the focus, so the
   end is set again once the tap is over. */
function caretAtEnd(node) {
  let fresh = false;
  const toEnd = () => {
    const end = node.value.length;
    try { node.setSelectionRange(end, end); } catch { /* a field that takes none */ }
  };
  node.addEventListener("focus", () => {
    fresh = true;
    toEnd();
    setTimeout(toEnd, 0);
  });
  for (const kind of ["mouseup", "touchend", "click"]) {
    node.addEventListener(kind, () => {
      if (!fresh) return;
      setTimeout(toEnd, 0);
      if (kind === "click") fresh = false;
    });
  }
}

/* A note that comes and goes at the window's foot (author 2026-12-01: one
   look for all of them, the frame of the phone's lookup card): what it
   says, after a symbol where it has one, and under it a way back over its
   whole width — an ordinary button, one not pressed by default. Returned
   to be placed; `sayAtFoot` lays one over the phone's bar for a while. */
export function footNote(words, { symbol = "", way = null, className = "" } = {}) {
  const note = element("div", className ? `foot-note ${className}` : "foot-note");
  note.setAttribute("role", "status");
  if (symbol) note.append(icon(symbol));
  note.append(element("span", "", words));
  if (way) note.append(rowButton(way.label, way.symbol, way.act));
  return note;
}

/* `stays`: the note waits, past its time, for the reader to move on
   elsewhere — what a finished import says is missed in a glance away
   (two personas, 2026-12-18). */
export function sayAtFoot(words, options = {}, lasts = 4500) {
  const { stays = false, ...shown } = options;
  const note = footNote(words, shown);
  note.classList.add("passing");
  document.body.append(note);
  if (stays) {
    note.classList.add("staying");
    whenReaderMovesOn(document, { after: lasts, besides: ".foot-note", then: () => {
      note.classList.add("going");
      setTimeout(() => note.remove(), 200);
    } });
  }
  else setTimeout(() => note.remove(), lasts);
  return note;
}

/* Calls `then` once `after` ms have passed and the reader has tapped,
   scrolled or typed somewhere outside `besides` — whichever comes last: a
   reader who looks away comes back to it still there. What the page does
   itself (a scroll on a redraw) is no sign of anyone. Returns the way to
   stop watching. */
export function whenReaderMovesOn(document, { after, besides, then }) {
  const FELT = ["pointerdown", "wheel", "keydown"];
  let ripe = false;
  let touched = false;
  const stop = () => {
    clearTimeout(timer);
    for (const kind of FELT) document.removeEventListener(kind, felt, true);
  };
  const go = () => {
    stop();
    then();
  };
  const felt = (event) => {
    if (event.target?.closest?.(besides)) return;
    touched = true;
    if (ripe) go();
  };
  const timer = setTimeout(() => {
    ripe = true;
    if (touched) go();
  }, after);
  for (const kind of FELT) document.addEventListener(kind, felt, true);
  return stop;
}

export function textInput(value, placeholder) {
  const node = element("input");
  node.type = "text";
  node.value = value || "";
  node.spellcheck = false;
  /* What goes in these is an address, a model's name, a key combination:
     typed as it stands, never capitalised or corrected by a phone's keyboard. */
  node.setAttribute("autocapitalize", "off");
  node.setAttribute("autocorrect", "off");
  if (placeholder) node.placeholder = placeholder;
  return node;
}

/* A field for something that must not be read over a shoulder. It shows a
   placeholder rather than a value: what is stored is never put back into the
   window, so there is nothing here to read out. */
export function secretInput(placeholder) {
  const node = element("input");
  node.type = "password";
  node.value = "";
  node.spellcheck = false;
  node.autocomplete = "off";
  if (placeholder) node.placeholder = placeholder;
  return node;
}

/* The buttons that sit in a box's top right corner. They act on what the box
   holds, so they belong to it and not to the heading line. */
export function actions(buttons) {
  const box = element("div", "actions");
  for (const button of buttons) box.append(button);
  return box;
}

/* A button in a reading: a square with a symbol in it, and the word it stands
   for one hover away.

   The word is not dropped, it moves. It is the button's accessible name, and
   the page shows it under the button while the pointer rests there — so a
   symbol that says nothing to somebody is a question with an answer, not a
   guess. No `title` beside it: macOS draws one of its own, a second later and
   somewhere else, and one button may only give one answer. What that buys is room: a column of two written
   buttons would set the height of every verb and term row and take up to
   160 px of width away from the text beside it, while squares of one size
   always fit side by side.

   Called without a symbol it is an ordinary written button. */
export function button(label, onClick, name) {
  const node = element("button", "pill");
  if (name) {
    node.classList.add("icon");
    node.dataset.icon = name;
    /* The word is the label under the button and the name for anything
       reading the window rather than looking at it. */
    node.setAttribute("aria-label", label);
    node.append(icon(name));
    node.append(element("span", "pill-label", label));
  } else {
    node.textContent = label;
  }
  node.addEventListener("click", () => onClick(node));
  return node;
}

/* Whether `language` can be said aloud: where the window can speak and
   the system has a voice for it (platform/speech.js), and never in the
   reader's own language, which nobody needs read out to them (author
   2026-11-30: everywhere, as a reading had it). */
export const canVoice = (tools, language, reader = tools?.reader) =>
  !!tools?.speak && language !== reader && !!tools.canSpeak?.(language);

/* The loudspeaker: `words` said aloud in their `language`, where it can be
   (canVoice); null where it cannot. */
export function voiceButton(label, words, language, tools, reader = tools?.reader) {
  return canVoice(tools, language, reader) ? button(label, () => tools.speak(words, language), "speak") : null;
}

/* A row's further actions behind three dots, on a phone: the button, and
   on a press a menu hung from it — drawn as the phone's own menus are
   (style.css), coming in as a question mark's card does (help-mark.js)
   and closed the same way: a press anywhere else takes it away and does
   what it does there. `title` stands greyed at its top (or is the node
   drawn there), then each entry,
   its symbol before its word. `entries` is a list of
   { label, symbol, act, busy, stays, chosen } or a node shown as it is;
   an entry `busy` is shown and cannot be chosen, one
   that `stays` leaves the menu open — saying a word aloud, often asked for
   twice in a row; one `chosen` stands marked.
   The menu stands over the page, so the page moving under it closes
   it. `symbol` is the button's own (the dots unless given), `key` what
   finds the menu again on the button drawn anew (its title unless given). */
let openMenu = null;
export function closeRowMenu() {
  openMenu?.shut();
  openMenu = null;
}

export function rowMenu(label, title, entries, { symbol = "ellipsis", key = title } = {}) {
  let toggle = null;
  const node = button(label, () => toggle(), symbol);
  node.classList.add("row-menu-button");
  toggle = menuOn(node, title, entries, key);
  return node;
}

/* The same menu hung under anything that opens it — a word left out of a
   reading (reading-view.js) — and the toggle that opens and closes it.
   The reading drawn anew under an open menu — an answer arriving: the
   menu stays, on the new anchor and with the new entries. */
export function menuOn(anchor, title, entries, key = title, { start = false } = {}) {
  anchor.setAttribute("aria-haspopup", "menu");
  anchor.setAttribute("aria-expanded", "false");
  if (openMenu?.key === key) {
    queueMicrotask(() => {
      if (anchor.isConnected && openMenu?.key === key) showRowMenu(anchor, title, entries, true, key, start);
    });
  }
  return () => {
    if (openMenu?.anchor === anchor) closeRowMenu();
    else showRowMenu(anchor, title, entries, false, key, start);
  };
}

/* The dots for a set of buttons drawn but not shown: each becomes an entry
   under its own word and symbol and does what its button does, in the
   order given; a button at work (an example being written) stands greyed
   under `busyLabel`. Saying aloud leaves the menu open. */
export function buttonsMenu(label, title, buttons, busyLabel = "") {
  return rowMenu(label, title, buttons.map((node) => {
    const busy = node.getAttribute("aria-busy") === "true";
    return { label: busy ? busyLabel : node.getAttribute("aria-label"), symbol: node.dataset.icon, busy,
             stays: node.dataset.icon === "speak", act: () => node.click() };
  }));
}

/* The reading window's part in a menu (app.js): whether it grows to hold
   one hung under a word, and what to tell it when one opens or closes. */
let menuRoom = null;
export function letMenusGrow(room) {
  menuRoom = room;
}

/* The open menu placed again, once the window has grown for it or could
   not: under its word where it now fits, else as the screen allows. */
export function placeRowMenu() {
  openMenu?.place(false, true);
}

/* The page scrolled by `need` pixels, where what holds the anchor can
   scroll that far: the moment until which the scroll is its own, or 0. */
function roomByScrolling(anchor, need) {
  if (need <= 0) return 0;
  const page = anchor.ownerDocument;
  let box = anchor.parentElement;
  while (box && box !== page.body && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(page.defaultView.getComputedStyle(box).overflowY))) {
    box = box.parentElement;
  }
  const scroller = box && box !== page.body ? box : page.scrollingElement;
  if (!scroller || scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < need) return 0;
  scroller.scrollTop += need;
  return performance.now() + 400;
}

function showRowMenu(anchor, title, entries, again = false, key = title, start = false) {
  /* Another taking its place: the window keeps its room for it. */
  openMenu?.shut(true);
  openMenu = null;
  const page = anchor.ownerDocument;
  const menu = element("div", again ? "row-menu again" : "row-menu");
  menu.setAttribute("role", "menu");
  if (title) menu.append(typeof title === "string" ? element("div", "row-menu-title", title) : title);
  /* An entry that is chosen is marked at once, the others of its kind
     not: the menu drawn anew when the answer is written says the same. */
  const choose = (entry, item) => {
    if (entry.chosen !== undefined) {
      const on = item.getAttribute("aria-pressed") !== "true";
      for (const other of menu.querySelectorAll(".row-menu-item[aria-pressed]")) other.setAttribute("aria-pressed", String(on && other === item));
    }
    if (!entry.stays) closeRowMenu();
    entry.act();
  };
  const itemOf = (entry) => {
    const item = element("button", "row-menu-item");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.dataset.icon = entry.symbol;
    item.append(icon(entry.symbol), element("span", "row-menu-label", entry.label));
    if (entry.busy) item.disabled = true;
    if (entry.chosen !== undefined) {
      item.setAttribute("aria-pressed", String(!!entry.chosen));
      /* Coloured from the touch on: a phone ends the press before its
         click, which would leave the entry plain in between. */
      item.addEventListener("pointerdown", () => item.classList.add("pressing"));
      item.addEventListener("pointercancel", () => item.classList.remove("pressing"));
      /* A finger lifted leaves the entry before its click; a mouse moved off
         it ends the press. */
      item.addEventListener("pointerleave", (event) => {
        if (event.pointerType === "mouse") item.classList.remove("pressing");
      });
    }
    item.addEventListener("click", () => {
      item.classList.remove("pressing");
      choose(entry, item);
    });
    return item;
  };
  /* An entry that is a node stands as it is: a word's answers. */
  for (const entry of entries) menu.append(entry instanceof page.defaultView.Node ? entry : itemOf(entry));
  anchor.setAttribute("aria-expanded", "true");
  page.body.append(menu);
  /* A title that fits itself to the menu's width (a word's meanings). */
  if (title?.fit) title.fit();

  /* Hung under the button, its right edge on the button's; above it where
     the screen has no room over the phone's areas bar. Worked out on the
     screen, then set in the menu's own pixels from the page's edges — on a
     phone the page starts under the clock and holds what is fixed in it —
     with the page's zoom read off the menu as drawn, as a question mark's
     card reads it (help-mark.js). Where the window grows to hold it (the
     reading window fitted to what it holds, `letMenusGrow`), always under:
     the line it is hung from stays readable (author 2026-12-15), and it
     is placed again once the window has its size. Where the page can
     scroll it up instead, it does, rather than cover the line above. */
  let scrolledFor = 0;
  const place = (grow, fitted = false) => {
    menu.classList.remove("upward");
    const shown = menu.getBoundingClientRect();
    const scale = (menu.offsetHeight && shown.height / menu.offsetHeight) || 1;
    const frame = page.body.getBoundingClientRect();
    const view = frame.right || page.documentElement.clientWidth;
    /* A window fitted to it holds it to within a few pixels of its edge. */
    const floor = (page.querySelector(".phone-areas")?.getBoundingClientRect?.().top || page.documentElement.clientHeight) - (fitted ? 2 : 8);
    if (!grow) scrolledFor = roomByScrolling(anchor, anchor.getBoundingClientRect().bottom + 6 + shown.height - floor) || scrolledFor;
    const at = anchor.getBoundingClientRect();
    const below = at.bottom + 6;
    const above = at.top - 6 - shown.height;
    const ceiling = frame.top + 8;
    let top = grow ? below : Math.min(below, Math.max(ceiling, floor - shown.height));
    if (!grow && below + shown.height > floor && above > ceiling) {
      top = above;
      menu.classList.add("upward");
    }
    /* Its right edge on the anchor's — or, hung from a word (`start`), its
       left edge on the word's — but never out past either edge. */
    const left = (frame.left || 0) + 8;
    const edge = start ? Math.min(view - 8, Math.max(left, at.left - 6) + shown.width) : Math.max(at.right, left + shown.width);
    menu.style.right = `${Math.max(8, view - edge) / scale}px`;
    menu.style.top = `${(top - frame.top) / scale}px`;
  };
  const grows = !!menuRoom?.grows(anchor);
  place(grows);

  /* A press on the dots themselves is theirs: they close the menu. */
  const onPress = (event) => {
    if (!menu.contains(event.target) && !anchor.contains(event.target)) closeRowMenu();
  };
  /* Its own scrolling, a moment ago, is not the page moving under it. */
  const onScroll = () => { if (performance.now() > scrolledFor) closeRowMenu(); };
  /* Escape is the menu's while it stands, before the window's own, which
     would close the window with it. */
  const onKey = (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    closeRowMenu();
  };
  const shut = (replaced = false) => {
    page.removeEventListener("pointerdown", onPress, true);
    page.removeEventListener("scroll", onScroll, true);
    page.removeEventListener("keydown", onKey, true);
    menu.remove();
    anchor.setAttribute("aria-expanded", "false");
    if (grows && !replaced) menuRoom.changed();
  };
  openMenu = { anchor, title, key, shut, place };
  if (grows) menuRoom.changed();
  page.addEventListener("pointerdown", onPress, true);
  page.addEventListener("scroll", onScroll, true);
  page.addEventListener("keydown", onKey, true);
}

/* A button of a row of them standing side by side — the card's ways out, a
   new phone translation's sources, and any row of the kind to come: a
   symbol and its word, in the window's one look for a button. The row
   (`buttonRow`) shares its width out equally; on a phone the symbol stands
   over the word, beside it three words across a phone are cut short. */
export function rowButton(label, symbol, onClick) {
  const node = element("button", "row-button");
  node.type = "button";
  node.dataset.icon = symbol;
  node.append(icon(symbol), element("span", "row-button-label", label));
  node.addEventListener("click", () => onClick(node));
  return node;
}

/* A row button that ends a card's writing (keep, file): pressed, the field
   keeps its focus until the click, which then leaves it. A field left on
   the press draws what it asks on leaving (a hint, a correction) and moves
   the button from under the pointer before the click lands, which is then
   lost. */
export function endingButton(label, symbol, onClick) {
  const node = rowButton(label, symbol, (pressed) => {
    const field = pressed.ownerDocument.activeElement;
    if (field && field !== pressed && field.matches?.(WRITING)) field.blur();
    return onClick(pressed);
  });
  node.addEventListener("mousedown", (event) => event.preventDefault());
  return node;
}

/* What a row button says, changed in place: its symbol stays. */
export function relabel(node, words) {
  const tag = node.querySelector(".row-button-label");
  if (tag) tag.textContent = words;
  else node.textContent = words;
}

export function buttonRow(buttons, className = "") {
  const row = element("div", `button-row${className ? ` ${className}` : ""}`);
  row.append(...buttons.filter(Boolean));
  return row;
}

/* A row of buttons stands with each symbol beside its word while every word
   fits on its line; where one does not, the whole row puts its symbols over
   their words (`symbols-over`) — never a symbol beside two lines, never one
   button so and its neighbour not (author 2026-11-18; on every system and
   in every window, 2026-12-06). Words alone, with no symbol shown, simply
   take a second line. A row whose words are not shown is left as it is and
   measured once it shows. A new translation's sources always stand over
   their words (style.css). */
export function fitButtonRow(row) {
  if (row.closest(".text-sources")) return;
  const labels = [...row.querySelectorAll(":scope > .row-button .row-button-label")].filter((label) => label.offsetParent !== null);
  if (!labels.length) return;
  row.classList.remove("symbols-over");
  const symbols = [...row.querySelectorAll(":scope > .row-button > svg")].some((svg) => getComputedStyle(svg).display !== "none");
  if (!symbols) return;
  /* Measured as one line each, beside their symbols. */
  row.classList.add("measuring");
  const cut = labels.some((label) => label.scrollWidth > label.clientWidth + 1);
  row.classList.remove("measuring");
  row.classList.toggle("symbols-over", cut);
}

/* Every row of buttons in the page fitted, now and whenever the page gains
   one, and each again whenever its width changes — shown after standing
   hidden in another area, a window resized, a phone turned. */
export function watchButtonRows(doc = document) {
  const widths = new WeakMap();
  const sizes = typeof ResizeObserver === "function"
    ? new ResizeObserver((seen) => {
      for (const { target, contentRect } of seen) {
        const width = Math.round(contentRect.width);
        if (width === widths.get(target)) continue;
        widths.set(target, width);
        if (width) fitButtonRow(target);
      }
    })
    : null;
  const fit = () => {
    const rows = new Set([...doc.querySelectorAll(".row-button")].map((node) => node.parentElement).filter(Boolean));
    for (const row of rows) {
      if (sizes && !widths.has(row)) {
        widths.set(row, null);
        sizes.observe(row);
      }
      fitButtonRow(row);
    }
  };
  let soon = 0;
  const fitSoon = () => {
    if (!soon) soon = requestAnimationFrame(() => { soon = 0; fit(); });
  };
  new MutationObserver(fitSoon).observe(doc.body, { childList: true, subtree: true });
  fitSoon();
}

/* A row of choices joined into one bar, the one shown pressed and marked by
   the app's colour along its foot — the settings' rows of languages, the
   vocabulary's. `onPick` hears a choice not already shown. */
export function choiceRow(choices, shown, label, onPick, { className = "anki-targets", choiceClass = null } = {}) {
  const row = element("div", className);
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", label);
  const buttons = choices.map(({ value, label: name }) => {
    const choice = element("button", choiceClass, name);
    choice.type = "button";
    choice.setAttribute("aria-pressed", String(value === shown));
    choice.addEventListener("click", () => {
      if (value !== shown) onPick(value);
    });
    return choice;
  });
  return joinedLines(row, buttons);
}

/* How many choices each line of a joined row holds where `perLine` fit on
   one: as few lines as hold them all, the choices spread over them evenly,
   the fuller lines first — four where three fit go two and two, seven where
   four fit four and three. */
export function balancedLines(count, perLine) {
  if (count < 1) return [];
  const lines = Math.ceil(count / Math.max(1, Math.floor(perLine) || 1));
  const least = Math.floor(count / lines);
  return Array.from({ length: lines }, (_, at) => least + (at < count % lines ? 1 : 0));
}

/* The lines of a joined row, from widths alone. The choices on a line
   share it equally, so a line holds as many as the widest choice fits
   side by side; the last line keeps room for what ends the row (`tail`,
   a plus only as wide as itself). */
export function choiceLines(widths, room, tail = 0) {
  if (!widths.length) return [];
  const widest = Math.max(...widths);
  if (!(widest > 0) || !(room > 0)) return [widths.length];
  for (let perLine = Math.max(1, Math.floor(room / widest)); ; perLine--) {
    const lines = balancedLines(widths.length, perLine);
    if (perLine === 1 || lines.at(-1) * widest + tail <= room) return lines;
  }
}

/* A row of choices laid in lines, each line a bar of its own with rounded
   ends, a little air between them (`choiceLines`). Every choice measured at
   its own width, the row is laid again whenever its width changes — a
   window resized, a phone turned. Until it is measured it stands as a row
   of the same choices last did (`linesLaid`), or a page drawn anew would
   gain a line a moment later and move under the reader; the first time,
   and where nothing can be measured, on one line. `tail` stays at the end of the last line. The
   row itself keeps every choice in order, its group and its name. */
const linesLaid = new Map();
export function joinedLines(row, choices, tail = null) {
  row.classList.add("joined");
  const key = JSON.stringify([row.className, !!tail, ...choices.map((one) => one.textContent)]);
  let laid = "";
  const lay = (sizes) => {
    if (sizes.join() === laid) return;
    laid = sizes.join();
    const focused = row.contains(document.activeElement) ? document.activeElement : null;
    let from = 0;
    row.replaceChildren(...sizes.map((size, at) => {
      const line = element("div", "joined-line");
      line.append(...choices.slice(from, from += size));
      if (tail && at === sizes.length - 1) line.append(tail);
      return line;
    }));
    if (focused && document.activeElement !== focused) focused.focus({ preventScroll: true });
  };
  lay(linesLaid.get(key) || [choices.length]);
  if (typeof ResizeObserver !== "function") return row;
  let width = 0;
  new ResizeObserver(([seen]) => {
    const now = Math.round(seen.contentRect.width);
    /* Hidden, it is measured again once it shows. */
    if (!now || now === width) {
      width = now;
      return;
    }
    width = now;
    row.classList.add("measuring");
    const widths = choices.map((one) => one.getBoundingClientRect().width);
    const end = tail ? tail.getBoundingClientRect().width : 0;
    row.classList.remove("measuring");
    const lines = choiceLines(widths, seen.contentRect.width, end);
    linesLaid.set(key, lines);
    lay(lines);
  }).observe(row);
  return row;
}

/* A symbol button named, with the key that also reaches it written after
   the word in grey, the way the system's own menus write one. Anything
   reading the window rather than looking at it hears both. */
export function nameButton(node, words, key) {
  node.querySelector(".pill-label").replaceChildren(words, ...(key ? [element("span", "pill-key", key)] : []));
  node.setAttribute("aria-label", key ? `${words} (${key})` : words);
}

/* Every symbol button in `root` shows its label above itself where the label
   would run past the bottom of what clips it — the sheet that scrolls, or the
   window. Asked as the pointer arrives or the focus does, because where a
   button stands changes with every scroll and every resize. */
export function labelsInside(root) {
  const place = (event) => {
    const node = event.target.closest?.(".icon, .neighbour");
    const label = node?.querySelector(".pill-label");
    if (!label) return;
    const sheet = node.closest(".sheet")?.getBoundingClientRect();
    const button = node.getBoundingClientRect();
    const where = labelPlace({
      top: button.top,
      bottom: button.bottom,
      label: label.offsetHeight,
      clipTop: Math.max(sheet?.top ?? 0, 0),
      clipBottom: Math.min(sheet?.bottom ?? window.innerHeight, window.innerHeight),
    });
    node.classList.toggle("label-above", where === "above");
    node.classList.toggle("label-beside", where === "beside");
    node.classList.toggle("label-start", where !== "beside"
      && button.right - label.offsetWidth < Math.max(sheet?.left ?? 0, 0) + 2);
  };
  root.addEventListener("mouseover", place);
  root.addEventListener("focusin", place);
}

/* Under the button where it fits, above it where it does not, and beside it
   where neither does: a blank sheet is a window one field tall, and a label
   put above its one button stood under the title line with only its lower
   edge showing — a bright bar in the dark scheme. */
export function labelPlace({ top, bottom, label, clipTop, clipBottom }) {
  if (bottom + 5 + label <= clipBottom - 2) return "below";
  if (top - 5 - label >= clipTop + 2) return "above";
  return "beside";
}

/* A button that says what happened and then goes back to its label.

   Two kinds of button end up here. A written one — the settings are full of
   them — swaps its word, and wider words would make the row jump, so the
   width is pinned before it changes. A symbol one has no room for a word at
   all: it shows a tick instead, and the word it would have shown goes into
   the label that appears on hover, where a reader who wants to know what just
   happened will look. */
export async function reportOn(node, work, done) {
  /* A symbol button and a row button keep their symbol's place and show a
     tick there; a written one only changes its word. */
  const told = (word, symbol) => {
    const tag = node.querySelector(".pill-label, .row-button-label");
    if (!tag) {
      node.textContent = word;
      return;
    }
    tag.textContent = word;
    if (node.classList.contains("icon")) node.setAttribute("aria-label", word);
    node.querySelector("svg")?.replaceWith(icon(symbol));
  };

  const label = node.querySelector(".pill-label, .row-button-label")?.textContent ?? node.textContent;
  const symbol = node.dataset.icon;
  if (!node.classList.contains("icon")) node.style.minWidth = `${node.offsetWidth}px`;
  /* Not pressable while it is answering, but not faded either: what it is
     showing for this moment and a half is the answer, and the rule that
     dims a button with nothing to do would dim exactly that. */
  node.classList.add("reporting");
  node.disabled = true;
  try {
    await work();
    told(done, "done");
  } catch (error) {
    /* A failure keeps the button's own symbol — a tick would say the opposite
       of what happened. What it gets instead is the reason, shown the way the
       label is shown, and a colour that does not need reading. */
    told((error && error.message) || String(error), symbol);
    node.classList.add("failed");
  }
  setTimeout(() => {
    told(label, symbol);
    node.classList.remove("failed", "reporting");
    node.disabled = false;
  }, 1400);
}

/* A drawing asked for from outside — a sync, another window — waits while
   the reader writes in a field inside `root`, and comes once they have left
   it, or what they typed would be drawn over. A press that took the focus
   from the field is let finish first, or it would land on a button drawn
   away under it. A list being chosen in counts as a field: drawn away, its
   open menu shut under the reader's finger. Hands back what asks for the
   drawing. */
const WRITING = "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=range]), textarea, select, [contenteditable=''], [contenteditable='true']";
const pressing = new WeakMap();
/* The pointer in `page`, watched from the first time it is asked about:
   whether it is held down, and what waits for it to be let go. The Mac
   keeps the release that closes a list's menu to itself, so a list that
   changed says it too: its menu is closed, and nothing is held any more. */
function pressIn(page) {
  if (!pressing.has(page)) {
    const press = { down: false, waiting: new Set() };
    const over = () => {
      press.down = false;
      for (const then of press.waiting) setTimeout(then);
      press.waiting.clear();
    };
    pressing.set(page, press);
    page.addEventListener("pointerdown", () => { press.down = true; }, true);
    page.addEventListener("pointerup", over, true);
    page.addEventListener("pointercancel", over, true);
    page.addEventListener("change", (event) => { if (event.target?.matches?.("select")) over(); }, true);
  }
  return pressing.get(page);
}
export function drawnWhenNotWriting(root, draw) {
  const page = root.ownerDocument;
  const press = pressIn(page);
  let waiting = false;
  const writing = () => {
    const active = page.activeElement;
    return !!active && root.contains(active) && active.matches?.(WRITING);
  };
  const attempt = () => {
    if (!waiting) return;
    if (writing()) return;
    if (press.down) {
      press.waiting.add(attempt);
      return;
    }
    waiting = false;
    draw();
  };
  root.addEventListener("focusout", () => setTimeout(attempt));
  return () => {
    if (writing()) waiting = true;
    else draw();
  };
}

/* A drawing the page's own change asks for, held while a pointer is down
   until the click it makes has landed: a field saved as it loses the focus
   to a button would otherwise draw that button away under the press, and
   the click would be lost — a key pasted and "Test connection" clicked at
   once. Asked for again while held, it is drawn once. Hands back what asks
   for the drawing; `root` is watched for presses from now on. */
export function drawnAfterPress(root, draw) {
  const press = pressIn(root.ownerDocument);
  return () => {
    if (press.down) press.waiting.add(draw);
    else draw();
  };
}

/* `draw` draws `root` anew with the cursor left in the field the reader went
   on to: a field saved as they left it draws the page, and the next one had
   lost it. The field is found again by its page and name. */
export function keepingField(root, draw) {
  const box = root.ownerDocument.activeElement;
  const name = root.contains(box) && box.matches("input[type=text]:not([readonly]), input[type=password]")
    && box.getAttribute("aria-label");
  const pageOf = (node) => node.closest(".settings-page")?.dataset.page;
  const page = name && pageOf(box);
  const [start, end] = name ? [box.selectionStart, box.selectionEnd] : [];
  draw();
  const again = name && [...root.querySelectorAll("input")].find((node) => node.getAttribute("aria-label") === name && pageOf(node) === page);
  if (!again || again === box) return;
  again.focus({ preventScroll: true });
  again.setSelectionRange(start, end);
}

/* `root`'s content swapped for `view`, with the part that scrolls (found by
   `scroller`) left where the reader had scrolled it: a change in the
   settings draws the whole page again, and the new page began at its top,
   away from the field just set. */
export function replaceKeepingScroll(root, view, scroller) {
  const top = root.querySelector(scroller)?.scrollTop ?? 0;
  keepingField(root, () => root.replaceChildren(view));
  const now = root.querySelector(scroller);
  if (now) now.scrollTop = top;
}

/* The web view's own right-click menu is kept only where text is written.
   Anywhere else it offers Reload, which throws away the window's readings
   and state, and nothing on it the window does not do better itself. */
export function quietContextMenu(root) {
  root.addEventListener("contextmenu", (event) => {
    const target = event.target;
    const writable = target instanceof root.defaultView.Element
      && target.closest("textarea, input[type=text], input[type=password], input[type=search]");
    if (!writable) event.preventDefault();
  });
}

/* The two keys a window of its own closes with, Escape and ⌘W / Ctrl+W.
   The app has no menu bar of its own — an Accessory app gets none — so
   neither of them exists until it is written down here.

   A press the page has already answered is not one of them: the shortcut
   recorder takes every key while its field has focus — Escape included,
   which is a combination somebody may well be trying to record — and says
   so by preventing the default. Escape out of a field being written in
   (`fields`) leaves the field, not the window, so that what was just typed
   is not thrown away with it; the second press then closes. */
export function closeOnKeys(root, close, { fields = "input:not([readonly]), textarea" } = {}) {
  root.addEventListener("keydown", (event) => {
    if (event.defaultPrevented) return;
    const closing = event.key === "Escape"
      || (event.key.toLowerCase() === "w" && (event.metaKey || event.ctrlKey));
    if (!closing) return;
    event.preventDefault();
    const writing = root.activeElement;
    if (event.key === "Escape" && fields && writing?.matches?.(fields)) {
      writing.blur();
      return;
    }
    close();
  });
}

/* A switch, named by the field it stands in. */
export function switchFor(on, apply) {
  const node = element("input", "toggle");
  node.type = "checkbox";
  node.setAttribute("role", "switch");
  node.checked = !!on;
  node.addEventListener("change", () => apply(node.checked));
  return node;
}

/* Starting with the computer: kept by the system, not in the settings, so
   asked as the field is drawn and greyed until the answer comes; a change
   that does not take is turned back and said under it. The settings draw it
   as one of their fields; outside them (`boxed`, the first steps) it stands
   in the grey box every setting outside the settings has (.learn-setting).
   `atLogin` is `{ read, write }`. */
export function loginField(text, atLogin, { boxed = false } = {}) {
  const failed = element(boxed ? "span" : "p", "hint failed");
  const control = switchFor(false, (on) => {
    failed.textContent = "";
    return atLogin.write(on).catch(() => {
      control.checked = !on;
      failed.textContent = text.startAtLoginFailed;
    });
  });
  control.disabled = true;
  atLogin.read().then((on) => { control.checked = on; control.disabled = false; }).catch(() => {});
  if (boxed) {
    control.setAttribute("aria-label", text.startAtLogin);
    const box = element("label", "learn-setting");
    box.append(element("span", "name", text.startAtLogin), control, element("span", "hint", text.startAtLoginHint), failed);
    return box;
  }
  const row = field({ label: text.startAtLogin, hint: text.startAtLoginHint, control });
  row.append(failed);
  return row;
}
