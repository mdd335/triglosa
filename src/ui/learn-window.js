/* The home on a computer: the window an opening by hand shows (author
   2026-11-24). Three ways into the app's other windows along the top — a
   new translation, a new card, the settings — and under them the
   vocabulary (learn-page.js), the word or the reviews it was asked for
   opened in it; Escape or ⌘W closing it from the list.

   Until the reader says not to show them again, the first steps stand in
   the vocabulary's place when the window opens (first-steps.js), and come
   back there from the settings. */

import { askSync } from "../platform/sync.js";
import { loadSettings } from "../platform/store.js";
import { closeLearn, homeAction, onLearnWord, openCard, openSettings, takeLearnWord } from "../platform/windows.js";
import { labels, windowTitle } from "./labels.js";
import { learnPage } from "./learn-page.js";
import { firstSteps } from "./first-steps.js";
import { barEdges, buttonRow, closeOnKeys, element, quietContextMenu, rowButton, watchBarEdges, watchButtonRows } from "./elements.js";

/* What the window is asked for to show the first steps. */
export const STEPS_ASKED = ":steps";

const root = document.getElementById("app");
root.className = "home-window";
const bar = element("div", "home-bar");
const body = element("div", "learn-window");
const steps = element("div", "welcome-window");
root.append(bar, body, steps);

let reader = (await loadSettings()).languages[0];
function drawBar() {
  const text = labels(reader);
  bar.replaceChildren(buttonRow([
    rowButton(text.newReading, "reading", () => homeAction("fresh")),
    rowButton(text.trayCardBlank, "card", () => homeAction("card")),
    rowButton(text.settings, "settings", () => openSettings(windowTitle(text.settings))),
  ], "home-buttons"));
}
drawBar();
/* The bar's hairline only while something lies behind it. */
const barEdge = { top: bar, above: "more-above" };
for (const scroller of [body, steps]) watchBarEdges(scroller, barEdge);
const edge = () => barEdges(steps.hidden ? body : steps, barEdge);


/* The three buttons stand over the list alone, not over a word, the
   reviews or a language's page (author 2026-11-25). */
let onList = true;
const page = await learnPage({ root: body, makeCard: openCard, onList: (shown) => {
  onList = shown;
  bar.hidden = !steps.hidden || !shown;
  edge();
} });
const guide = await firstSteps(steps, {
  onDone: () => showSteps(false),
  onLanguage: (code) => {
    reader = code;
    drawBar();
  },
});

function showSteps(shown) {
  steps.hidden = !shown;
  body.hidden = shown;
  /* The first steps have their own ways on (author 2026-11-25). */
  bar.hidden = shown || !onList;
  if (shown) guide.draw();
  edge();
}

async function open(asked) {
  if (asked === STEPS_ASKED) return showSteps(true);
  showSteps(false);
  await page.open(asked);
}

const asked = await takeLearnWord();
if (!asked && guide.wanted()) showSteps(true);
else await open(asked);
await onLearnWord(async () => open(await takeLearnWord()));

/* Brought forward, the vocabulary ask for a sync at once, not at the next minute:
   what another device just did is what the reader looks for here. */
window.addEventListener("focus", () => askSync());
askSync();

quietContextMenu(document);
watchButtonRows();
closeOnKeys(document, closeLearn);
