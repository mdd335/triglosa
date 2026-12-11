/* A language's vocabulary at a glance, above its list: one bar of its
   words by how well they sit, with no arrow or sign of its own (author
   2026-12-02: whoever is curious taps it), in the colours of the list's own bars, the
   numbers in the parts wide enough for them; tapped, it opens into the
   same parts stacked over time (author 2026-12-02). The same on every
   system; under the pointer or a finger the bar shows the day pointed at.
   A reader who keeps words without learning them gets the same in two
   parts: still among the terms, and hidden from them (growth.js,
   `growthKind`). What each colour means stands behind the vocabulary's
   question mark, not here (author 2026-12-02).

   It decides nothing and keeps nothing: the counts come from growth.js,
   whether it is open and which span it shows from the page's `view`. */

import { element } from "./elements.js";
import { scrubbing } from "./scrub.js";
import { icon } from "./icons.js";
import { LEVELS } from "../schedule.js";
import { collectionCounts, collectionOf, dateOfDay, growthKind, growthOf, levelCounts, shownDays, spansOf } from "../growth.js";

const SVG = "http://www.w3.org/2000/svg";
/* Each chart's parts by their colour (`data-tone`) and name, side by side
   from the new to what sits, as a word's bars fill (author 2026-12-02);
   over one another the last at the bottom, the first on top, where the
   words come in. */
const TONES = {
  learning: Array.from({ length: LEVELS }, (_, at) => String(at)),
  collection: ["kept", "hidden"],
};
export const toneNames = (kind, text) => (kind === "learning" ? text.levels : [text.growthKept, text.wordHiddenInTerms]);
const WIDTH = 1000;
const HEIGHT = 100;

const total = (counts) => counts.reduce((all, one) => all + one, 0);

/* The bar's parts, one per part that has words. */
function fillBar(parts, counts) {
  parts.forEach((part, at) => {
    const count = counts[at];
    part.hidden = !count;
    part.style.flexGrow = String(count);
    const number = part.querySelector(".growth-number");
    number.textContent = String(count);
    number.dataset.digits = String(String(count).length);
  });
}

const barLabel = (counts, names) => counts.map((count, at) => (count ? `${names[at]}: ${count}` : "")).filter(Boolean).join(", ");

/* The parts stacked over the days, each a path from the left edge to the
   right one; the whole as tall as the highest day. Each part reaches down
   to the bottom and lies over those above it, so that no seam of the
   ground shows between two parts (author 2026-12-03). */
function areaChart(shown, tones) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 0 ${WIDTH} ${HEIGHT}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const { counts } = shown;
  const days = counts.length > 1 ? counts : [counts[0], counts[0]];
  const highest = Math.max(1, ...days.map(total));
  const x = (at) => (at / (days.length - 1)) * WIDTH;
  const y = (value) => HEIGHT - (value / highest) * HEIGHT;
  const floor = `L${WIDTH},${HEIGHT}L0,${HEIGHT}Z`;
  for (let level = 0; level < tones.length; level++) {
    const top = days.map((day) => day.slice(level).reduce((all, one) => all + one, 0));
    if (!days.some((day) => day[level] > 0)) continue;
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", `M${top.map((value, at) => `${x(at).toFixed(1)},${y(value).toFixed(2)}`).join("L")}${floor}`);
    path.setAttribute("class", "growth-area");
    path.dataset.tone = tones[level];
    svg.append(path);
  }
  return svg;
}

export function growthPanel({ memory, language, preset, auto = true, view, text, reader, now = Date.now() }, tools) {
  const kind = growthKind(memory, language, { preset });
  if (!kind) return null;
  const tones = TONES[kind];
  const names = toneNames(kind, text);
  const learning = kind === "learning";
  const counts = learning ? levelCounts(memory, language, preset) : collectionCounts(memory, language, { auto, preset });
  /* The days, worked out where they are needed (the steps of learning
     only with the schedule at hand). */
  const canOpen = !learning || !!tools.levelsAlong;
  const history = () => (learning
    ? growthOf(memory, language, { preset, levelsAlong: tools.levelsAlong, now })
    : collectionOf(memory, language, { auto, preset, now }));
  const open = !!view.growth && canOpen;
  const section = element("section", "growth");
  section.dataset.kind = kind;
  section.classList.toggle("open", open);

  const bar = element("button", "growth-bar");
  bar.type = "button";
  const segments = element("span", "growth-parts");
  const parts = tones.map((tone) => {
    const part = element("span", "growth-part");
    part.dataset.tone = tone;
    /* The hidden part says what it is with the eye of the hide button
       before its number, where there is room (author 2026-12-03). */
    if (tone === "hidden") {
      const eye = icon("hide");
      eye.classList.add("growth-icon");
      part.append(eye);
    }
    part.append(element("span", "growth-number"));
    segments.append(part);
    return part;
  });
  bar.append(segments);
  fillBar(parts, counts);
  /* One line under the pointer for the whole bar, what a tap does (author
     2026-12-02); the parts' names are for a screen reader. */
  if (canOpen) {
    bar.setAttribute("aria-expanded", String(open));
    bar.title = open ? text.growthHide : text.growthShow;
    /* One chart open at a time, so the page stays calm (author 2026-12-03). */
    bar.addEventListener("click", () => tools.show({ ...view, growth: !open, days: false }));
  } else bar.disabled = true;
  bar.setAttribute("aria-label", `${barLabel(counts, names)}. ${open ? text.growthHide : text.growthShow}`);
  section.append(bar);
  if (!open) {
    /* Worked out while the reader looks at the list, so that the tap opens
       at once: half a second for a large vocabulary, the first time. */
    if (learning && canOpen) {
      const later = globalThis.requestIdleCallback || ((then) => setTimeout(then, 400));
      later(history);
    }
    return section;
  }

  const grown = history();
  const spans = spansOf(grown);
  const span = spans.includes(view.growthSpan) ? view.growthSpan : spans[0] || "all";
  const shown = shownDays(grown, span);
  /* Every date with its year (author 2026-12-02). */
  const date = new Intl.DateTimeFormat(reader || undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

  /* The day pointed at: its date at the left, its words at the right. */
  const head = element("div", "growth-head");
  const caption = element("span", "growth-caption");
  const words = element("span", "growth-words");
  head.append(caption, words);
  const chart = element("div", "growth-chart");
  chart.setAttribute("role", "img");
  chart.setAttribute("aria-label", text.growthChart);
  const cursor = element("span", "growth-cursor");
  cursor.hidden = true;
  chart.append(areaChart(shown, tones), cursor);

  /* The spans in turn, where there is more than half a year: a tap on the
     line of dates under the chart, its first date saying which (author
     2026-12-02: no choice drawn, nothing but the chart). */
  const axis = element(spans.length ? "button" : "div", "growth-axis");
  axis.append(element("span", null, date.format(dateOfDay(shown.days[0]))), element("span", null, text.growthToday));
  if (spans.length) {
    const next = spans[(spans.indexOf(span) + 1) % spans.length];
    axis.type = "button";
    axis.setAttribute("aria-label", { half: text.growthHalfYear, year: text.growthYear, all: text.growthAllTime }[next]);
    axis.addEventListener("click", () => tools.show({ ...view, growth: true, days: false, growthSpan: next }));
  }

  /* The day under the pointer or the finger: its counts in the bar, its
     date and its words over the chart; away, today again in the bar and
     nothing over the chart, as the count beside the search says it. */
  const pointAt = (event) => {
    const box = chart.getBoundingClientRect();
    if (!box.width) return;
    const last = shown.days.length - 1;
    const at = Math.max(0, Math.min(last, Math.round(((event.clientX - box.left) / box.width) * last)));
    cursor.hidden = false;
    cursor.style.left = `${last ? (at / last) * 100 : 100}%`;
    fillBar(parts, shown.counts[at]);
    caption.textContent = at === last ? text.growthToday : date.format(dateOfDay(shown.days[at]));
    words.textContent = text.vocabularyCount(total(shown.counts[at]));
  };
  const away = () => {
    cursor.hidden = true;
    fillBar(parts, counts);
    caption.textContent = "";
    words.textContent = "";
  };
  scrubbing(chart, pointAt, away);

  section.append(head, chart, axis);
  return section;
}
