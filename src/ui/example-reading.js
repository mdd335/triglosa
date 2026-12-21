/* The reading the first steps' example stands for, drawn by the reading
   window's own function (renderReading) each time it is shown: its look,
   its buttons and how a phone gathers them behind three dots follow the
   window by themselves (author 2026-12-13). Nothing is asked of a model or
   of the device: the texts, terms, verb and entries are the interface
   language's own (`welcome.example` in its label file), the hover's links
   the aligner's, made once by scripts/example-links.mjs.

   What the example does with it is example-view.js's: the reading
   window's selection, sweep and look-up bar are never handed in. */

import { renderReading } from "./reading-view.js";
import { element } from "./elements.js";
import { glancePairs, placeThird, placeUnits } from "../glance.js";
import { unitsFromLinks, unitsOfThird } from "../parse/glance.js";
import { languageLabel } from "../languages/index.js";
import { EXAMPLE_LINKS } from "./example-links.js";

/* Whether the aligner's links were made for the example's texts as they
   stand: a changed text needs node scripts/example-links.mjs. */
export function linksFit(example, reader) {
  const [mine, other] = example.panels;
  const linked = EXAMPLE_LINKS[reader];
  return !!linked && linked.texts.join("\n") === [example.text, mine.text, other.text].join("\n");
}

/* The hover over the example as a reading's: the aligner's links for its
   texts, laid out by the same functions. Without fitting links there is
   none, as in a reading the aligner could not answer. */
function exampleGlance(example, reader) {
  if (!linksFit(example, reader)) return null;
  const [mine, other] = example.panels;
  const linked = EXAMPLE_LINKS[reader];
  const codes = [example.source, mine.code, other.code];
  const [pair] = glancePairs(example.text, mine.text);
  const [second] = glancePairs(example.text, other.text);
  const sentence = { ...pair, second: second.to };
  const units = unitsFromLinks(example.text, mine.text, linked.own, [codes[0], codes[1]],
    { text: other.text, links: linked.other, codes: [codes[0], codes[2]] }, { fill: true });
  const third = unitsOfThird({ original: example.text, own: mine.text, other: other.text,
    links: { own: linked.own, other: linked.other, between: linked.between }, codes });
  return {
    panels: [1, 2],
    reader: 1,
    by: "aligner",
    sentences: [{ ...sentence, status: "done", units: placeUnits(sentence, units, { to: second.to }),
                  ...(third ? { third: placeThird(sentence, third) } : {}) }],
  };
}

/* The reading in the shape a finished run leaves. */
export function exampleState(example, reader) {
  const [mine, other] = example.panels;
  const named = (code) => languageLabel(code, reader) || code;
  const without = ({ in: _, ...rest }) => rest;
  return {
    text: example.text,
    short: false,
    sentence: null,
    source: { code: example.source, name: named(example.source) },
    panels: [
      { code: example.source, name: named(example.source), status: "ready", text: example.text },
      { code: mine.code, name: named(mine.code), status: "ready", text: mine.text },
      { code: other.code, name: named(other.code), status: "ready", text: other.text },
    ],
    words: example.terms.map(without),
    verbs: example.verbs.map(without),
    forms: example.verbs.map((verb) => verb.form),
    wordAlign: { a: example.terms.map((term) => [term.in[0]]), b: example.terms.map((term) => [term.in[1]]) },
    verbAlign: { a: example.verbs.map((verb) => [verb.in[0]]), b: example.verbs.map((verb) => [verb.in[1]]) },
    glance: exampleGlance(example, reader),
    links: null,
    status: { words: "", verbs: "", panels: "" },
    spelling: null,
    fault: null,
    busy: false,
    model: "",
  };
}

/* The reader's own language first, the other two after it, every section
   shown, and a model standing behind it — without one the reading window
   draws neither terms nor verbs. */
export const exampleSettings = (example, reader) => ({
  languages: [reader, example.source, example.panels[1].code],
  levels: {},
  show: { verbs: "foreign", terms: "foreign" },
  endpoint: "https://example.invalid/v1",
  model: "",
  glance: true,
  underline: true,
  cards: { mode: "learned", anki: { enabled: false, decks: {}, sync: false } },
});

const NOTHING = () => {};
/* What a reading in the app is handed, every button there to be drawn and
   none doing anything: the word not yet kept, nothing hidden. Inserting
   is left out, as in an app not yet allowed to (it never is on a first
   start). */
export const exampleTools = (reader) => ({
  reader, copy: NOTHING, open: NOTHING, search: NOTHING, searchName: () => "", card: NOTHING, cardFor: () => true,
  insert: null, insertOnly: false, speak: NOTHING, canSpeak: () => true,
  words: { hidden: () => false, carded: () => false, hide: NOTHING },
});

/* The sheet drawn by the reading window, with nothing to pick through it,
   no field to write in and nothing to fold. */
export function drawExample(sheet, state, example, reader) {
  renderReading(sheet, state, {
    settings: exampleSettings(example, reader),
    tools: exampleTools(reader),
    edit: { editing: false, draft: example.text, onDraft: NOTHING, onEdit: null, onTranslate: NOTHING },
    onPick: null, onLookUp: NOTHING, onStep: NOTHING, onFold: null, onMore: NOTHING, onExample: NOTHING,
  });
  /* The heading over the original stands over the sheet in the reading
     window, in its first line; here it is the first pane's own. */
  const original = sheet.querySelector(".pane");
  if (original && !original.querySelector(".label")) {
    const label = element("div", "label");
    label.append(element("span", "name", state.source.name), element("span", "status", ""));
    original.prepend(label);
  }
}

const folded = (words) => String(words || "").toLocaleLowerCase().replace(/\s+/g, " ").trim();

/* Where a spot stands in a translation: of several, the one whose place in
   its sentence is nearest to the picked word's place in the original. */
function placeOf(text, spot, near) {
  if (!spot) return null;
  const found = [];
  const lower = text.toLocaleLowerCase();
  const wanted = spot.toLocaleLowerCase();
  const letter = /[\p{L}\p{N}]/u;
  for (let at = lower.indexOf(wanted); at !== -1; at = lower.indexOf(wanted, at + 1)) {
    const end = at + wanted.length;
    if (letter.test(text[at - 1] || "") || letter.test(text[end] || "")) continue;
    found.push({ start: at, end });
  }
  if (!found.length) return null;
  const distance = (range) => Math.abs(range.start / text.length - near);
  return [found.reduce((best, range) => (distance(range) < distance(best) ? range : best))];
}

/* The reading with a word of the original picked. Every word has an entry
   of its own, as a click in a reading looks up the word under the pointer,
   never the whole term it stands in (author 2026-11-05). A word that
   stands twice with two meanings says by `at`, its first character, which
   place an entry is for; one without `at` serves every other place. */
export function pickedState(example, state, { start, end }) {
  const term = example.text.slice(start, end).trim();
  const same = (example.picks || []).filter((pick) => folded(pick.text) === folded(term));
  const entry = same.find((pick) => pick.at === start) || same.find((pick) => pick.at == null);
  if (!entry) return null;
  const { in: spots = [], at: _at, ...said } = entry;
  const near = start / example.text.length;
  const ranges = {};
  spots.forEach((spot, at) => { ranges[at + 1] = placeOf(state.panels[at + 1].text, spot, near); });
  return {
    ...state,
    selection: { panel: 0, start, end, term },
    marked: {
      infinitive: "", person: "", tense: "", note: "", synonyms: [], ...said,
      text: term, meaningLanguage: example.panels[0].code, ranges,
    },
    markedStatus: "",
    markedTrail: null,
  };
}
