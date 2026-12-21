/* What the reading window says about the reading on screen (author
   2026-11-27): its sources — on a computer under the word "Original" for a
   pointer resting on it, with which of the reader's hidden words the text
   holds and a word left out of it; on a phone behind a question mark, with
   how the translation is used and the buttons beside a word, which no
   pointer names there. A line nobody did is left out. */

import { element } from "./elements.js";
import { helpPart, helpText, inlineIcon, lineList } from "./help-mark.js";
import { panelName, theModel } from "./reading-view.js";
import { onPhone } from "../system.js";
import { settingsLink } from "./settings-link.js";

const TRIGLOSA = { kind: "triglosa" };
const DEVICE = { kind: "device" };

/* One or more who's, named as the credits name them. */
function named(text, who) {
  const unique = who.filter((one, at) => who.findIndex((other) => JSON.stringify(other) === JSON.stringify(one)) === at);
  return unique.map((one) => text.credits.by(one)[1]).join(` ${text.credits.and} `);
}

/* The lines of who did what, as [label, who]. */
export function whoDid(state, { text, settings, recognizedBy = null }) {
  if (!state?.panels?.length) return [];
  const help = text.readingHelp;
  const reader = settings.languages[0];
  const lines = [];
  const recognized = { device: [DEVICE], triglosa: [{ kind: "triglosaDevice" }] }[recognizedBy];
  if (recognized) lines.push([help.recognized, named(text, recognized)]);
  const by = state.source?.by;
  if (by === "reader") lines.push([help.detected, help.chosen]);
  else {
    const detected = { text: [TRIGLOSA], device: [DEVICE], model: [theModel(state.source?.model)] }[by];
    if (detected) lines.push([help.detected, named(text, detected)]);
  }
  /* The translations, one line for those the same one made (author
     2026-11-27): "Übersetzung (Deutsch): Apple". */
  const translations = [];
  for (const entry of state.panels.slice(1)) {
    if (!entry.engine || !(entry.text || entry.alternatives?.length)) continue;
    const who = named(text, [entry.engine === "device" ? DEVICE : theModel(entry.model)]);
    const same = translations.find((one) => one.who === who);
    if (same) same.names.push(panelName(entry, reader));
    else translations.push({ who, names: [panelName(entry, reader)] });
  }
  /* All made by the same one: no languages named. */
  const all = translations.length === 1;
  for (const { who, names } of translations) lines.push([all ? help.translatedAll : help.translated(names.join(", ")), who]);
  /* Who placed the words is left out: always Triglosa, and to a reader a
     line that says nothing (author 2026-11-27). */
  const marked = state.marked;
  /* What a model explained, the sections named as they stand. */
  const explained = [];
  if (state.words?.length && !state.words[0].device) explained.push(state.short ? text.term : text.terms);
  if (state.verbs?.length) explained.push(text.verbs);
  if (marked && !marked.bare) explained.push(help.quoted(marked.text));
  if (explained.length) lines.push([help.explained(explained.join(", ")), named(text, [theModel(state.model)])]);
  /* Without a model, as far as Apple answered: a picked word's base form
     and meaning, a looked-up verb's base form. */
  const based = text.credits.verbs.based;
  const capital = based.charAt(0).toLocaleUpperCase() + based.slice(1);
  if (marked?.bare && marked.basedBy === "device") lines.push([`${capital} (${help.quoted(marked.text)})`, named(text, [DEVICE])]);
  if (marked?.bare && ["device", "both"].includes(marked.meaningBy)) lines.push([help.pickedTranslated(marked.text), named(text, [DEVICE])]);
  const lookedUp = state.short && state.words?.[0]?.device && state.words[0].verb ? state.words[0] : null;
  if (lookedUp) lines.push([`${capital} (${help.quoted(lookedUp.text)})`, named(text, [DEVICE])]);
  return lines;
}

/* The card's content: up to three parts, each under its title. */
export function readingHelp(state, { text, settings, recognizedBy = null, reading = true }) {
  const help = text.readingHelp;
  const parts = [];
  const part = (title, ...nodes) => parts.push(helpPart(title, ...nodes));
  if (reading) {
    const lines = whoDid(state, { text, settings, recognizedBy });
    if (lines.length) {
      const list = element("div", "help-lines");
      for (const [label, who] of lines) {
        const line = element("p", "help-line");
        line.append(element("span", "help-line-label", `${label}: `), who);
        list.append(line);
      }
      part(help.whoTitle, list);
    }
    /* The hidden words at a computer alone: on a phone the card, with how
       the translation is used, was taller than the screen (author
       2026-11-28). */
    const hidden = onPhone() ? [] : state?.hiddenWords || [];
    if (hidden.length) {
      part(help.hiddenTitle, helpText(help.hidden(text.terms)), element("p", "help-words", hidden.join(", ")));
    }
    /* A word left out of the reading (gap.js), while one is (author
       2026-12-16): what it is, and the practice sentences' rule for a word
       worked out from its sentence. */
    if (settings.learn?.gaps && state?.gap) part(help.gapTitle, helpText(text.readingHelpGap), helpText(help.gapTip));
  }
  /* How the translation is used, on a phone alone: at a computer the
     window explains itself (author 2026-11-27). */
  if (!onPhone()) return parts;
  /* How a translation begins, first (author 2026-12-13); then which
     languages it translates into, and that they can be changed for a while
     (author 2026-11-28). */
  /* "Look up" as the pill at the foot shows it, a little smaller in the
     line; the settings a link to their languages. */
  const pick = element("span", "inline-pill", text.lookUpMarked);
  const lines = [
    text.readingHelpHold(inlineIcon("add", true)),
    text.readingHelpLanguages(settingsLink(text, "languages"), inlineIcon("addPanel")),
    text.readingHelpPick(pick),
    /* No pointer names a word's buttons on a phone: the two worth knowing,
       the card and the way to the vocabulary, with their symbols (author
       2026-12-09); the rest stand in words behind the dots. */
    text.readingHelpKeep(inlineIcon("card"), inlineIcon("vocabulary")),
  ];
  part(text.readingHelpUse, lineList(lines));
  return parts;
}
