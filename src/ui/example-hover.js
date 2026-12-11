/* The hover over a page's example sentences in the vocabulary window — a
   word's page and the reviews (author 2026-11-18): a word of a sentence
   lights up what it became in the translation under it, and the other way
   round, as in the reading window, with no sign over it.

   Every pair on the page is laid out as one reading of two panels — the
   sentences one after the other in the first, their translations in the
   second — so that glance-view.js answers for them as it does for a
   reading. Which words became which is the word aligner's, asked once for
   each pair while the window is open (`tools.exampleLinks`); until it has
   answered, and where there is no aligner, the sentences stay as they are.
   On a phone a finger swept sideways marks words, as in a reading, and
   their places light up. A word of a sentence in the language learned is
   looked up as in a sentence practised (author 2026-11-30) — a click or a
   tap, or the card over the bar after a sweep — its area under the last
   example; one of the reader's own translation only marks. */

import { storyGlance, storyText } from "../practice.js";
import { writeWords } from "./marking.js";
import { pickedBox } from "./practice-view.js";
import { rangesAcross } from "../match/links.js";
import { watchSelection } from "./selection.js";

/* A node's text as word spans that know their place, counted on from
   `from`; what sets a word apart inside it (the entry's own word, in
   bold) stays round its spans. */
function spanned(node, from) {
  let at = from;
  const walk = (parent) => {
    for (const child of [...parent.childNodes]) {
      if (child.nodeType === 1) {
        walk(child);
        continue;
      }
      if (child.nodeType !== 3) continue;
      const text = child.textContent;
      const pieces = node.ownerDocument.createDocumentFragment();
      writeWords(pieces, text, at);
      child.replaceWith(pieces);
      at += text.length;
    }
  };
  walk(node);
}

/* The picked word set apart as a reading sets it apart (author
   2026-11-30): framed where it was picked, the ground alone where it went;
   its words and the spaces between them in one `.sel`, a run of them that
   something set in bold breaks in two. */
function setApart(box, ranges, picked) {
  const pieces = [...box.querySelectorAll(".w, .g")].filter((piece) =>
    ranges.some((range) => Number(piece.dataset.from) >= range.start && Number(piece.dataset.to) <= range.end));
  let run = [];
  const close = () => {
    if (!run.length) return;
    const sel = box.ownerDocument.createElement("span");
    sel.className = picked ? "sel picked" : "sel";
    run[0].before(sel);
    sel.append(...run);
    run = [];
  };
  for (const piece of pieces) {
    if (run.length && run.at(-1).nextSibling !== piece) close();
    run.push(piece);
  }
  close();
}

/* `language` is the sentences', `reader` the translations'; `where` names
   the page for a word picked in a sentence, null where nothing is looked
   up. */
export function exampleHover(page, { language, reader, tools, text, where = null }) {
  if (!page || !tools?.exampleLinks || !tools?.pageReading) return;
  const pairs = [...page.querySelectorAll(".learn-example")]
    .map((item) => ({ said: item.querySelector(".learn-sentence"), meant: item.querySelector(".learn-translation") }))
    .filter((one) => one.said?.textContent.trim() && one.meant?.textContent.trim());
  if (!pairs.length) return;
  const texts = pairs.map((one) => ({ sentence: one.said.textContent, translation: one.meant.textContent }));
  const links = tools.exampleLinks(texts);
  if (!links) return;
  const source = storyText(texts.map((one) => one.sentence));
  const target = storyText(texts.map((one) => one.translation));
  const reading = storyGlance(texts.map((one, index) => ({ ...one, links: links[index] })), [language, reader]);
  const picked = tools.practice?.picked?.();
  pairs.forEach((one, index) => {
    one.said.classList.add("words");
    one.said.dataset.panel = "0";
    spanned(one.said, source.starts[index]);
    one.meant.classList.add("words");
    one.meant.dataset.panel = "1";
    spanned(one.meant, target.starts[index]);
    const sentence = texts[index].sentence;
    const from = source.starts[index];
    const here = where && `${where}:${index}`;
    const lookUp = here && tools.practice?.pick && tools.canPractice?.()
      ? ({ start, end, dragging }) => {
        if (dragging) return;
        tools.practice.pick({ where: here, start, end, term: sentence.slice(start - from, end - from), sentence });
      }
      : null;
    /* Picked as a sentence practised is: the hand, and the word under it
       set apart within its group. */
    if (lookUp) one.said.classList.add("practice-pickable");
    if (here && picked?.where === here && picked.start >= 0) {
      const range = { start: picked.start, end: picked.end };
      setApart(one.said, [range], true);
      if (reading.links) setApart(one.meant, rangesAcross(reading.links, reading.panels.map((panel) => panel.text), 0, range, 1), false);
    }
    watchSelection(one.said, 0, lookUp, `example:${index}:0`);
    watchSelection(one.meant, 1, null, `example:${index}:1`);
    const area = here && text && pickedBox(here, language, { text, reader, tools, picked });
    /* Under the last example, whichever was picked in (author 2026-11-30):
       a section of the page's own, after the field the examples stand in. */
    if (area) {
      const last = pairs.at(-1).said.closest(".learn-example");
      (last.closest(".card-field") || last).after(area);
    }
  });
  tools.pageReading(reading, { signs: false });
}
