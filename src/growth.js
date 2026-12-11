/* How a language's vocabulary grew, day by day, and how well its words sat
   on each day: the five steps of `levelOf`, from new to sits, counted as
   the list's bars count them (`levelOfEntry`).

   Nothing is kept for it. Every answer is kept with its moment, so each
   day is worked out again from the answers alone (`levelsAlong`); a word
   counts from the day it was added, until the day it was taken off or no
   longer learned (`removedAt`, `stoppedAt`). Only words being learned count — those
   the list draws bars for. A word's ways are those it is asked now, as its
   bars take them: a way switched on or off changes its past as well.

   A reader who learns too little in Triglosa for that — who keeps words
   and hides them from the terms — gets the same chart of two parts instead
   (author 2026-12-02): the words still among the terms, and those hidden
   from them (`collectionOf`). */

import { LEARNING, entriesIn, hasCard, isHidden, levelOfEntry, waysOf } from "./memory.js";
import { LEVELS, dayOf } from "./schedule.js";

const learned = (entry) => entry.state === LEARNING && hasCard(entry);

/* What the past sees of a language's words: those on the list, and those
   taken off since (`removedAt`, kept from the moment they went), each with
   the moment it stopped counting, if it has. History is not rewritten: a
   word that was there on a day stays in that day's bar. A word taken off
   before the moment was kept is not known to have been there. */
function pastEntries(memory, language, { learning }) {
  const out = [];
  for (const entry of Object.values(memory.words)) {
    if (entry.language !== language) continue;
    if (entry.removed && !entry.removedAt) continue;
    if (learning && !(hasCard(entry) && (entry.state === LEARNING || entry.stoppedAt))) continue;
    const ends = [entry.removed ? entry.removedAt : 0, learning && entry.state !== LEARNING ? entry.stoppedAt : 0].filter(Boolean);
    out.push({ entry, end: ends.length ? Math.min(...ends) : 0 });
  }
  return out;
}

/* Today's counts by step, as the list's bars stand now. */
export function levelCounts(memory, language, preset = "both") {
  const counts = new Array(LEVELS).fill(0);
  for (const entry of entriesIn(memory, language)) if (learned(entry)) counts[levelOfEntry(entry, preset)]++;
  return counts;
}

/* A card's levels along its answers, kept by its answers: a card answered
   again, or a memory read anew from its file, works out only what changed
   (a large vocabulary takes half a second from nothing). The key holds
   every answer's moment and grade, so a merge that changes any one of them
   is worked out anew; the kept levels are let go past `KEPT`. */
const KEPT = 20000;
const along = new Map();
function logKey(log) {
  let hash = 2166136261;
  for (const [time, grade] of log) {
    for (const part of [time, grade]) hash = Math.imul(hash ^ (part % 4294967296), 16777619) >>> 0;
  }
  return `${log.length}|${hash}`;
}
function levelsOf(id, log, levelsAlong) {
  const key = `${id}|${logKey(log)}`;
  let levels = along.get(key);
  if (!levels) {
    if (along.size >= KEPT) along.clear();
    along.set(key, levels = levelsAlong(id, log));
  }
  return levels;
}

/* A word's level after each day it changed, as [day, level], from the day
   it was added: its ways' levels, averaged as `levelOfEntry` averages them. */
function stepsOf(entry, preset, levelsAlong) {
  const ways = waysOf(entry, preset);
  const events = [];
  ways.forEach((way, index) => {
    const card = entry.cards?.[way];
    if (card?.log?.length) for (const [time, level] of levelsOf(card.id || `${entry.word}:${way}`, card.log, levelsAlong)) events.push([time, index, level]);
  });
  events.sort((a, b) => a[0] - b[0]);
  const start = Math.min(entry.added || Infinity, events[0]?.[0] ?? Infinity);
  if (start === Infinity) return [];
  const levels = new Array(ways.length).fill(0);
  const steps = [[dayOf(start), 0]];
  for (const [time, index, level] of events) {
    levels[index] = level;
    const sum = levels.reduce((all, one) => all + one, 0);
    const now = sum ? Math.max(1, Math.floor(sum / ways.length)) : 0;
    const day = dayOf(time);
    if (steps.at(-1)[0] === day) steps.at(-1)[1] = now;
    else steps.push([day, now]);
  }
  return steps;
}

/* Every day from the first answer's to today, with its counts by step —
   the days before, with words only added, say nothing of learning (author
   2026-12-02); a word added before counts as new from that day:
   `{ days: [day…], counts: [[new, …, sits]…] }`, `day` as `dayOf` numbers
   them. Today stands as the list does, from the cards as they are. */
const kept = new WeakMap();
export function growthOf(memory, language, { preset = "both", levelsAlong, now = Date.now() } = {}) {
  const today = dayOf(now);
  const key = `${language}|${preset}|${today}`;
  const known = kept.get(memory)?.get(key);
  if (known) return known;
  const all = pastEntries(memory, language, { learning: true })
    .map(({ entry, end }) => ({ steps: stepsOf(entry, preset, levelsAlong), end: end ? dayOf(end) : Infinity }))
    .filter(({ steps }) => steps.length);
  const first = Math.min(today, ...all.flatMap(({ steps }) => steps.filter(([, level]) => level > 0).slice(0, 1).map(([day]) => day)));
  const length = today - first + 1;
  /* Each word's level held from one change to the next: added where it
     begins, taken off where the next begins. */
  const change = Array.from({ length: LEVELS }, () => new Array(length + 1).fill(0));
  for (const { steps, end } of all) {
    steps.forEach(([day, level], index) => {
      const from = Math.max(0, day - first);
      const until = Math.min(length, (index + 1 < steps.length ? steps[index + 1][0] : Infinity) - first, end - first);
      if (until <= from) return;
      change[level][from]++;
      change[level][until]--;
    });
  }
  const running = new Array(LEVELS).fill(0);
  const counts = [];
  for (let at = 0; at < length; at++) {
    for (let level = 0; level < LEVELS; level++) running[level] += change[level][at];
    counts.push([...running]);
  }
  counts[length - 1] = levelCounts(memory, language, preset);
  const grown = { days: Array.from({ length }, (_, at) => first + at), counts };
  if (!kept.has(memory)) kept.set(memory, new Map());
  kept.get(memory).set(key, grown);
  return grown;
}

/* The spans offered, a tap on the dates going from one to the next: the
   last half year, the last year where there is more than a year, and all
   of it — nothing to switch where there is no more than half a year. */
export const SPANS = { half: 183, year: 365, all: Infinity };
export function spansOf(grown) {
  const length = grown.days.length;
  if (length <= SPANS.half) return [];
  return ["half", ...(length > SPANS.year ? ["year"] : []), "all"];
}
export function shownDays(grown, span = "half") {
  const length = Math.min(grown.days.length, SPANS[span] || SPANS.half);
  if (length === grown.days.length) return grown;
  return { days: grown.days.slice(-length), counts: grown.counts.slice(-length) };
}

/* Too few words to draw: below five asked at least once, a bar of two or
   three parts and a chart of a few days look like nothing; five, so that
   a new reader soon sees something (author 2026-12-02). */
export const FEWEST_ASKED = 5;
export const enoughToDraw = (counts) => counts.slice(1).reduce((all, one) => all + one, 0) >= FEWEST_ASKED;

/* The two parts of a collection: still among the terms, hidden from them. */
export function collectionCounts(memory, language, { auto = true, preset = "both" } = {}) {
  const counts = [0, 0];
  for (const entry of entriesIn(memory, language)) counts[isHidden(entry, auto, preset) ? 1 : 0]++;
  return counts;
}

/* Which chart a language gets: the steps of learning from five words
   asked — nothing changes for a learner — else the collection from five
   words kept; else none. */
export function growthKind(memory, language, { preset = "both" } = {}) {
  if (enoughToDraw(levelCounts(memory, language, preset))) return "learning";
  return entriesIn(memory, language).length >= FEWEST_ASKED ? "collection" : null;
}

/* A collection day by day, from the first word kept: each word counted
   from the day it was added, in the part it stands in now; a word with a
   card hidden later among the terms until the day it was hidden
   (`hiddenAt`, kept since 2026-12-03 — a word hidden before has none and
   counts as hidden from its first day, as most words are hidden as they
   are kept). */
export function collectionOf(memory, language, { auto = true, preset = "both", now = Date.now() } = {}) {
  const today = dayOf(now);
  const entries = pastEntries(memory, language, { learning: false });
  const first = Math.min(today, ...entries.filter(({ entry }) => entry.added).map(({ entry }) => dayOf(entry.added)));
  const length = today - first + 1;
  const change = [new Array(length + 1).fill(0), new Array(length + 1).fill(0)];
  for (const { entry, end } of entries) {
    const from = entry.added ? Math.max(0, dayOf(entry.added) - first) : length - 1;
    const gone = end ? Math.min(length, Math.max(from, dayOf(end) - first)) : length;
    if (!isHidden(entry, auto, preset)) {
      change[0][from]++;
      change[0][gone]--;
      continue;
    }
    const hidden = entry.hiddenAt ? Math.min(gone, Math.max(from, dayOf(entry.hiddenAt) - first)) : from;
    change[0][from]++;
    change[0][hidden]--;
    change[1][hidden]++;
    change[1][gone]--;
  }
  const running = [0, 0];
  const counts = [];
  for (let at = 0; at < length; at++) {
    running[0] += change[0][at];
    running[1] += change[1][at];
    counts.push([...running]);
  }
  return { days: Array.from({ length }, (_, at) => first + at), counts };
}

/* The date a day number stands for, for `Intl` with `timeZone: "UTC"`. */
export const dateOfDay = (day) => new Date(day * 86400000);
