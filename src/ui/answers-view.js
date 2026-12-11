/* A word's last answers, on its page between how it is asked and when it
   came (author 2026-12-03, after a forgetting curve, bars and timelines
   were tried): a square an answer in the answer buttons' colours, the
   newest at the right, a row a way it is asked and answered, named
   whenever the word is asked both ways — also while one of them has no
   answer yet (author 2026-12-03). Under the pointer a square names its day and answer.

   It decides nothing and keeps nothing: the answers are the cards' own. */

import { element } from "./elements.js";
import { languageLabel } from "../languages/index.js";
import { waysOf } from "../memory.js";

/* The answers a row shows, the newest of them. */
export const LAST_ANSWERS = 20;
const TONES = { 1: "wrong", 2: "hard", 3: "right" };

export function answersPanel({ entry, preset = "both", text, reader }) {
  const ways = waysOf(entry, preset);
  const rows = ways
    .map((way) => ({ way, log: entry.cards?.[way]?.log || [] }))
    .filter(({ log }) => log.length);
  if (!rows.length) return null;
  const section = element("section", "word-answers");
  section.append(element("span", "name", text.wordAnswers));
  const date = new Intl.DateTimeFormat(reader || undefined, { dateStyle: "medium" });
  const names = { 1: text.reviewWrong, 2: text.reviewHard, 3: text.reviewRight };
  const learned = languageLabel(entry.language, reader);
  const own = languageLabel(reader, reader);
  for (const { way, log } of rows) {
    const row = element("div", "word-answers-row");
    row.dataset.way = way;
    if (ways.length > 1) row.append(element("span", "word-answers-way", way === "recognize" ? `${learned} → ${own}` : `${own} → ${learned}`));
    const chain = element("div", "word-answers-chain");
    for (const [time, grade] of log.slice(-LAST_ANSWERS)) {
      const one = element("span", "word-answer");
      one.dataset.tone = TONES[grade] || "right";
      one.title = `${date.format(new Date(time))} · ${names[grade] || names[3]}`;
      chain.append(one);
    }
    row.append(chain);
    section.append(row);
  }
  return section;
}
