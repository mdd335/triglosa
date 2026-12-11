/* What a word of the original became in the reader's own translation, for
   the moment the pointer rests on it.

   Worked out once per reading, sentence by sentence, after everything else a
   reading asks for has come back — see run.js — and looked up on hover
   without asking anything. Pure: no DOM and no model. */

import { isWordChar } from "./text.js";
import { sentencesOf } from "./sentence.js";

/* Where each sentence stands in a text, or null where a piece cannot be found
   back in it. */
function sentenceRanges(whole) {
  const out = [];
  let from = 0;
  for (const piece of sentencesOf(whole)) {
    const at = whole.indexOf(piece, from);
    if (at === -1) return null;
    out.push({ start: at, end: at + piece.length });
    from = at + piece.length;
  }
  return out;
}

/* Which sentences of a text and of its translation belong together, as the
   indices on both sides where a group ends (the last one each side's
   count). A translation often cuts in other places than the text it came
   from — a semicolon that became a full stop, a sentence split in two — so the two sides are paired by length, the way a sentence
   aligner pairs them (Gale and Church): one with one, one with two, two
   with one, two with two, one with three, three with one, each weighed by
   how likely it is and by how far its lengths stray from the texts'
   overall ratio. Characters rather than words, so that a script without
   spaces is measured alike; the ratio between the two texts takes care of
   the difference between scripts. Null where nothing fits (one side with
   more than three times the other's sentences). */
const SHAPES = [[1, 1, 0.89], [1, 2, 0.089], [2, 1, 0.089], [2, 2, 0.011], [1, 3, 0.005], [3, 1, 0.005]];
const SPREAD = 6.8;

function groupCuts(sourceLengths, targetLengths) {
  const n = sourceLengths.length;
  const m = targetLengths.length;
  const ratio = targetLengths.reduce((a, b) => a + b, 0) / Math.max(1, sourceLengths.reduce((a, b) => a + b, 0));
  /* The chance of a standard normal value at least this far out on either
     side (Abramowitz and Stegun 26.2.17). */
  const tail = (z) => {
    const t = 1 / (1 + 0.2316419 * z);
    const p = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return 2 * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * p;
  };
  const sum = (lengths, from, count) => lengths.slice(from, from + count).reduce((a, b) => a + b, 0);
  const cost = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity));
  const back = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
  cost[0][0] = 0;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      if (cost[i][j] === Infinity) continue;
      for (const [x, y, prior] of SHAPES) {
        if (i + x > n || j + y > m) continue;
        const a = sum(sourceLengths, i, x);
        const b = sum(targetLengths, j, y);
        const mean = (a + b / ratio) / 2;
        const z = Math.abs((b - a * ratio) / Math.sqrt(Math.max(1, mean) * SPREAD * ratio));
        const step = -Math.log(prior) - Math.log(Math.max(1e-12, tail(z)));
        if (cost[i][j] + step < cost[i + x][j + y]) {
          cost[i + x][j + y] = cost[i][j] + step;
          back[i + x][j + y] = [i, j];
        }
      }
    }
  }
  if (cost[n][m] === Infinity) return null;
  const cuts = [];
  for (let at = [n, m]; at[0] > 0; at = back[at[0]][at[1]]) cuts.unshift(at);
  return cuts;
}

/* Where each group of sentences stands in the original and in each of its
   translations: `to` in the first, `second` in the second. Every
   translation is grouped with the original on its own, and the groups kept
   are those all of them agree on — a sentence the one translation joined
   to the next is joined in the other too, so no translation is left out.
   Where nothing can be paired, the texts are one group, and the question is
   asked about the whole of them. */
export function glanceGroups(text, translations) {
  const whole = [{ start: 0, end: text.length, to: { start: 0, end: translations[0].length },
    ...(translations.length > 1 ? { second: { start: 0, end: translations[1].length } } : {}) }];
  const source = sentenceRanges(text);
  const targets = translations.map(sentenceRanges);
  if (!source?.length || targets.some((ranges) => !ranges?.length)) return whole;
  const length = (range) => range.end - range.start;
  const cutsOf = targets.map((ranges) => groupCuts(source.map(length), ranges.map(length)));
  if (cutsOf.some((cuts) => !cuts)) return whole;
  /* The ends in the text that every translation also ends a group at. */
  const ends = cutsOf.map((cuts) => new Map(cuts.map(([i, j]) => [i, j])));
  const kept = cutsOf[0].map(([i]) => i).filter((i) => ends.every((map) => map.has(i)));
  let from = 0;
  const fromTarget = translations.map(() => 0);
  return kept.map((upTo) => {
    const [to, second] = targets.map((ranges, index) => {
      const range = { start: ranges[fromTarget[index]].start, end: ranges[ends[index].get(upTo) - 1].end };
      fromTarget[index] = ends[index].get(upTo);
      return range;
    });
    const group = { start: source[from].start, end: source[upTo - 1].end, to, ...(second ? { second } : {}) };
    from = upTo;
    return group;
  });
}

/* Where each group of sentences stands in both texts: see glanceGroups. */
export function glancePairs(text, translation) {
  return glanceGroups(text, [translation]);
}

/* The units of one answer moved from sentence positions to text positions.
   Each translation has a sentence of its own, so each carries its own
   offset. */
export function placeUnits(pair, units, second) {
  const moved = (ranges, from) => ranges.map((range) => ({ start: from + range.start, end: from + range.end }));
  return units.map((unit) => ({
    start: pair.start + unit.start,
    end: pair.start + unit.end,
    to: moved(unit.to, pair.to.start),
    gloss: unit.gloss,
    ...(unit.second && second
      ? { second: { to: moved(unit.second.to, second.to.start), gloss: unit.second.gloss } }
      : {}),
    ...(unit.parts
      ? {
          parts: unit.parts.map((part) => ({
            start: pair.start + part.start,
            end: pair.start + part.end,
            to: moved(part.to, pair.to.start),
            ...(part.second && second ? { second: moved(part.second, second.to.start) } : {}),
          })),
        }
      : {}),
  }));
}

/* The third panel's units moved the same way: each stands in the third
   panel's sentence, renders words of the reader's and of the original. */
export function placeThird(pair, units) {
  const moved = (ranges, from) => ranges.map((range) => ({ start: from + range.start, end: from + range.end }));
  return units.map((unit) => ({
    start: pair.second.start + unit.start,
    end: pair.second.start + unit.end,
    to: moved(unit.to, pair.to.start),
    gloss: unit.gloss,
    source: moved(unit.source, pair.start),
    third: true,
  }));
}

/* What stands under a position. `side` is "source" for the original,
   "target" for the reader's panel and "second" for the other translation.
   A unit of the third panel's own carries `third`, `source` (its ranges in
   the original) and `to` (in the reader's panel), and its own place as
   `start` and `end`. Answers { pending } while that sentence
   is still being asked about, the unit where there is one, and null where
   nothing is known or ever will be. */
export function glanceAt(glance, side, position) {
  if (!glance) return null;
  if (glance.pending) return { pending: true };
  const inside = (range) => !!range && position >= range.start && position < range.end;
  const where = (entry) => (side === "source" ? entry : side === "second" ? entry.second : entry.to);
  const sentence = glance.sentences.find((entry) => inside(where(entry)));
  if (!sentence) return null;
  if (sentence.status === "waiting") return { pending: true };
  if (!sentence.units) return null;
  if (side === "source") return sentence.units.find(inside) || null;
  /* The third panel has units of its own where the aligner made them. */
  if (side === "second" && sentence.third) return sentence.third.find(inside) || null;
  if (side === "second") return sentence.units.find((unit) => (unit.second?.to || []).some(inside)) || null;
  return sentence.units.find((unit) => unit.to.some(inside)) || null;
}

/* Every unit of the original a word of a translation belongs to: two
   apart in the original can have become one stretch — "zieht" and "ab"
   both "se retira" — and that word is answered with both, as each of them
   is answered with it (author 2026-11-12). The third panel's own units and
   a word of the source text has one each. */
export function glanceUnitsAt(glance, side, position) {
  const one = glanceAt(glance, side, position);
  if (!one || one.pending || one.third || side === "source") return one ? [one] : [];
  const inside = (range) => position >= range.start && position < range.end;
  const sentence = glance.sentences.find((entry) => (side === "second" ? entry.second : entry.to) && inside(side === "second" ? entry.second : entry.to));
  const rendered = (unit) => (side === "second" ? unit.second?.to || [] : unit.to).some(inside);
  return sentence.units.filter(rendered);
}

/* Every unit touching a stretch of the original — for a verb or a term the
   run has already marked, whose words stand together however the units cut
   them. */
export function unitsOver(glance, start, end) {
  if (!glance?.sentences) return [];
  return glance.sentences
    .flatMap((sentence) => sentence.units || [])
    .filter((unit) => unit.start < end && unit.end > start);
}

/* What stands over a unit: its ranges as the text writes them. Two ranges
   with nothing but a space between them are one stretch of text and read as
   one; a real gap in between is an ellipsis. */
export function glossOf(text, ranges) {
  let out = "";
  ranges.forEach((range, i) => {
    if (i) {
      const between = text.slice(ranges[i - 1].end, range.start);
      out += /^[\s'’-]*$/.test(between) ? between : " … ";
    }
    out += text.slice(range.start, range.end);
  });
  return out;
}

/* A unit with the words of the original that lie in a hole taken out, and
   what each of them became with it: where a mark cuts "KI" out of "einem
   KI", the "de" that was the noun's in "a un chatbot de IA" goes with it.
   Null for a unit that does not know what each of its words became. */
export function withoutParts(unit, holes, texts) {
  if (!unit.parts) return null;
  const kept = unit.parts.filter((part) => !holes.some((hole) => hole.start < part.end && hole.end > part.start));
  /* Sorted, and closed where only a space parts two ranges: lit as one. */
  const closed = (text, ranges) => ranges
    .filter((range, at, all) => all.findIndex((other) => other.start === range.start) === at)
    .sort((x, y) => x.start - y.start)
    .reduce((out, range) => {
      const last = out[out.length - 1];
      if (last && /^[\s'’-]*$/.test(text.slice(last.end, range.start))) last.end = Math.max(last.end, range.end);
      else out.push({ ...range });
      return out;
    }, []);
  return {
    source: closed(texts.source, kept.map(({ start, end }) => ({ start, end }))),
    target: closed(texts.target, kept.flatMap((part) => part.to)),
    extra: closed(texts.extra, kept.flatMap((part) => part.second || [])),
  };
}

/* Ranges with the holes taken out of them, each cut back to the words it
   still holds. A unit of the hover that runs into a marked verb or term keeps
   what lies outside the mark: the mark is its own group. */
export function withoutHoles(text, ranges, holes) {
  let pieces = ranges.map((range) => ({ ...range }));
  for (const hole of holes) {
    pieces = pieces.flatMap((piece) => {
      if (hole.end <= piece.start || hole.start >= piece.end) return [piece];
      return [
        { start: piece.start, end: Math.max(piece.start, hole.start) },
        { start: Math.min(piece.end, hole.end), end: piece.end },
      ];
    });
  }
  return pieces
    .map(({ start, end }) => {
      while (start < end && !isWordChar(text.charAt(start))) start++;
      while (end > start && !isWordChar(text.charAt(end - 1))) end--;
      return { start, end };
    })
    .filter((piece) => piece.end > piece.start);
}
