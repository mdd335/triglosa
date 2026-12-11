/* The phone's four areas (author 2026-11-24; learning one of its own
   since 2026-12-03): the translation, the vocabulary, learning and the
   settings, side by side in a bar along the bottom as a
   phone's apps have them, each keeping where the reader was in it while
   another is shown. The area last shown is the one the app opens on, kept
   in the settings across a restart.

   Symbols alone (author 2026-11-24). Beside the translation's symbol, in
   one island with it, what is done rather than gone to there: a new
   translation — as grey as the areas, never marked as shown. A new card
   has its buttons over the vocabulary's list instead (author 2026-12-03),
   so that four areas have the room.

   The translation is the page itself; the others are sheets laid over it
   (learn-sheet.js, settings-sheet.js), built when first
   shown and then only hidden. Each says which area it is in
   `data-area-sheet`. */

import { loadSettings, saveSettings } from "../platform/store.js";
import { icon } from "./icons.js";
import { element } from "./elements.js";
import { letMarkGo } from "./selection.js";

export const AREAS = ["translation", "vocabulary", "learning", "settings"];
const SYMBOLS = { translation: "reading", vocabulary: "vocabulary", learning: "learn", settings: "settings" };

let bar = null;
let tabs = {};
let current = "translation";
let openers = {};

/* `open[area](again)` brings the area up — its sheet built if it is not
   there; `again` is a tap on the area already shown, which takes it back
   to its start, as a phone's apps do (author 2026-11-25): a card standing
   in it let go, unsaved. `actions[area]` is the button joined to
   an area, moved here from wherever it stood. */
export function phoneAreas({ text, actions = {}, open = {} }) {
  openers = open;
  bar = element("nav", "phone-areas foot-bar");
  const group = element("div", "phone-area-tabs");
  group.setAttribute("role", "tablist");
  tabs = {};
  for (const area of AREAS) {
    const tab = element("button", "phone-area");
    tab.type = "button";
    tab.dataset.area = area;
    tab.setAttribute("role", "tab");
    tab.append(icon(SYMBOLS[area]));
    tab.addEventListener("click", () => showArea(area));
    tabs[area] = tab;
    if (actions[area]) {
      const pair = element("div", "phone-area-pair");
      actions[area].classList.add("phone-area-action");
      pair.append(tab, actions[area]);
      group.append(pair);
    } else group.append(tab);
  }
  bar.append(group);
  nameAreas(text);
  mark();
  return bar;
}

export function nameAreas(text) {
  for (const area of AREAS) {
    if (!tabs[area]) continue;
    tabs[area].setAttribute("aria-label", text.phoneAreas[area]);
  }
}

export const areaShown = () => current;

function mark() {
  for (const area of AREAS) tabs[area]?.setAttribute("aria-selected", String(area === current));
  document.documentElement.dataset.area = current;
}

/* The sheets of the areas not shown are hidden, never closed: each keeps
   its page, its scroll and what is typed in it. */
function hideAllBut(area) {
  for (const sheet of document.querySelectorAll("[data-area-sheet]")) {
    sheet.hidden = sheet.dataset.areaSheet !== area;
  }
}

/* The sheets as the area shown has them again, after one was laid over a
   card from another. */
export const settleAreas = () => hideAllBut(current);

/* `remember` writes the area down for the next start: not for one the app
   was sent to from outside. Written, not told as a change of the settings:
   no area shows it, and told, every area built would draw itself anew at
   each switch — the vocabulary its whole list, measured as the switch
   lagging behind the tap (2026-12-02). */
export async function showArea(area, { remember = true } = {}) {
  if (!AREAS.includes(area)) area = "translation";
  const again = area === current;
  current = area;
  /* What was marked in the area left has no row to float over this one. */
  if (!again) letMarkGo();
  mark();
  await openers[area]?.(again);
  /* Another area asked for while this one was being built (its first
     tap takes a moment): the sheets stand as the last ask has them. */
  if (current !== area) {
    hideAllBut(current);
    return;
  }
  hideAllBut(area);
  if (again && area === "translation") document.getElementById("app")?.scrollTo?.({ top: 0, behavior: "smooth" });
  if (remember && !again) {
    const stored = await loadSettings();
    if (stored.phoneArea !== area) await saveSettings({ ...stored, phoneArea: area });
  }
}
