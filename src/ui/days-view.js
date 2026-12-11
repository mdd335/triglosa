/* The days a reader learned on, under "Learning" (author 2026-12-02): one
   bar on a field's ground, as the vocabulary's growth has, of the last
   thirty days, learned on or not, in grey with how many of them — quiet
   while closed; tapped, it opens into a
   calendar of the last half year or year in the app's colour, a column a
   week, Monday at the top, and the bar in the calendar's shades. The same
   on every system; under the pointer or a finger a whole week (author
   2026-12-03): its answers in the bar by how they went, its dates and its
   answers a day over the calendar.

   It decides nothing and keeps nothing: the counts come from days.js,
   whether it is open and which span it shows from the page's `view`. */

import { element } from "./elements.js";
import { scrubbing } from "./scrub.js";
import { dateOfDay } from "../growth.js";
import { dayOf } from "../schedule.js";
import { SPAN_DAYS, answersByDay, daySpansOf, enoughDays, gradesByDay, shadesOf } from "../days.js";

/* The days in the bar. */
export const STRIP = 30;

const SVG = "http://www.w3.org/2000/svg";
const DAY = 86400000;

/* A closed line through corners at right angles, each corner rounded by
   `radius` or less where a side is short; corners that turn nowhere are
   left out. */
export function roundedPath(points, radius) {
  const same = (a, b) => Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01;
  let corners = points.filter((point, at) => !same(point, points[(at + 1) % points.length]));
  corners = corners.filter((point, at) => {
    const before = corners[(at + corners.length - 1) % corners.length];
    const after = corners[(at + 1) % corners.length];
    return Math.abs((point[0] - before[0]) * (after[1] - point[1]) - (point[1] - before[1]) * (after[0] - point[0])) > 0.01;
  });
  const toward = (from, to, length) => {
    const far = Math.hypot(to[0] - from[0], to[1] - from[1]);
    return [from[0] + ((to[0] - from[0]) / far) * length, from[1] + ((to[1] - from[1]) / far) * length];
  };
  if (corners.length < 4) return "";
  const parts = corners.map((point, at) => {
    const before = corners[(at + corners.length - 1) % corners.length];
    const after = corners[(at + 1) % corners.length];
    const round = Math.min(radius, Math.hypot(point[0] - before[0], point[1] - before[1]) / 2, Math.hypot(after[0] - point[0], after[1] - point[1]) / 2);
    return { into: toward(point, before, round), point, out: toward(point, after, round) };
  });
  const xy = ([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`;
  return `M${xy(parts[0].out)}${parts.slice(1).concat(parts[0]).map(({ into, point, out }) => `L${xy(into)}Q${xy(point)} ${xy(out)}`).join("")}Z`;
}

const weekday = (day) => (dateOfDay(day).getUTCDay() + 6) % 7;

function cell(day, count, shade) {
  const one = element("span", "day-cell");
  one.dataset.shade = String(shade);
  one.dataset.day = String(day);
  one.dataset.count = String(count);
  return one;
}

export function daysPanel({ memory, view, text, reader, now = Date.now() }, tools) {
  const days = answersByDay(memory);
  if (!enoughDays(days)) return null;
  const today = dayOf(now);
  const open = !!view.days;
  const section = element("section", "growth learn-days");
  section.classList.toggle("open", open);

  const bar = element("button", "growth-bar days-bar");
  bar.type = "button";
  /* Closed: the last thirty days, learned on or not, and how many of them
     (author 2026-12-02: the calmest of three drafts); opened, the same days
     in the calendar's shades (below). */
  const strip = element("span", "growth-parts days-strip");
  const recent = Array.from({ length: STRIP }, (_, at) => today - STRIP + 1 + at);
  const counts = recent.map((day) => days.get(day) || 0);
  const stripCells = recent.map((day, at) => cell(day, counts[at], counts[at] ? 3 : 0));
  strip.append(...stripCells);
  const learned = element("span", "days-count", `${counts.filter(Boolean).length} / ${STRIP}`);
  bar.append(strip, learned);
  bar.setAttribute("aria-expanded", String(open));
  bar.title = open ? text.growthHide : text.growthShow;
  bar.setAttribute("aria-label", `${text.learnDaysChart}. ${open ? text.growthHide : text.growthShow}`);
  /* One chart open at a time, so the page stays calm (author 2026-12-03). */
  bar.addEventListener("click", () => tools.show({ ...view, days: !open, growth: false }));
  section.append(bar);
  if (!open) return section;

  const spans = daySpansOf(days, today);
  const span = spans.includes(view.daysSpan) ? view.daysSpan : "half";
  /* Whole weeks, the last one today's. */
  const weeks = SPAN_DAYS[span] / 7;
  const last = today + (6 - weekday(today));
  const first = last - weeks * 7 + 1;
  const shown = Array.from({ length: weeks * 7 }, (_, at) => first + at);
  const shades = shadesOf(shown.map((day) => (day > today ? 0 : days.get(day) || 0)));
  const shadeOf = new Map(shown.map((day, at) => [day, shades[at]]));
  stripCells.forEach((one, at) => { one.dataset.shade = String(shadeOf.get(recent[at]) ?? 0); });
  /* The year on the line of dates only; a week pointed at without it
     (author 2026-12-03). */
  const date = new Intl.DateTimeFormat(reader || undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const week = new Intl.DateTimeFormat(reader || undefined, { day: "numeric", month: "short", timeZone: "UTC" });

  /* A week's answers by how they went, in the answer buttons' colours,
     in the bar while the week is pointed at, each part its share of them
     (author 2026-12-06). */
  const percent = new Intl.NumberFormat(reader || undefined, { style: "percent" });
  const grades = gradesByDay(memory);
  const graded = element("span", "growth-parts days-grades");
  graded.hidden = true;
  const parts = ["wrong", "hard", "right"].map((tone) => {
    const part = element("span", "growth-part");
    part.dataset.tone = tone;
    part.append(element("span", "growth-number"));
    graded.append(part);
    return part;
  });
  bar.insertBefore(graded, learned);

  const head = element("div", "growth-head");
  const caption = element("span", "growth-caption");
  const answers = element("span", "growth-words");
  head.append(caption, answers);

  /* The weekdays' first letters down the left, as the reader's language
     writes them; the calendar as tall for a year as for half of one, its
     squares half as wide (author 2026-12-03). */
  const weekdays = element("div", "days-weekdays");
  weekdays.setAttribute("aria-hidden", "true");
  const letter = new Intl.DateTimeFormat(reader || undefined, { weekday: "narrow", timeZone: "UTC" });
  for (let at = 0; at < 7; at++) weekdays.append(element("span", null, letter.format(dateOfDay(first + at))));
  const calendar = element("div", "days-calendar");
  calendar.dataset.span = span;
  calendar.setAttribute("role", "img");
  calendar.setAttribute("aria-label", text.learnDaysChart);
  calendar.style.setProperty("--weeks", String(weeks));
  shown.forEach((day, at) => {
    const one = cell(day, day > today ? 0 : days.get(day) || 0, shades[at]);
    if (day > today) one.classList.add("later");
    calendar.append(one);
  });
  const frame = element("div", "days-frame");
  const ring = document.createElementNS(SVG, "svg");
  ring.setAttribute("class", "days-ring");
  ring.setAttribute("aria-hidden", "true");
  const outline = document.createElementNS(SVG, "path");
  outline.setAttribute("vector-effect", "non-scaling-stroke");
  ring.append(outline);
  ring.style.display = "none";
  frame.append(calendar, ring);
  const grid = element("div", "days-grid");
  grid.append(weekdays, frame);

  /* The spans in turn on a tap on the dates, as the growth's. */
  const axis = element(spans.length ? "button" : "div", "growth-axis");
  axis.append(element("span", null, date.format(dateOfDay(first))), element("span", null, text.growthToday));
  if (spans.length) {
    const next = span === "half" ? "year" : "half";
    axis.type = "button";
    axis.setAttribute("aria-label", next === "year" ? text.growthYear : text.growthHalfYear);
    axis.addEventListener("click", () => tools.show({ ...view, days: true, growth: false, daysSpan: next }));
  }

  /* What is under the pointer or the finger, by where it is over the
     calendar, in the gaps too: in half a year a week, in a year the
     month, from its first day to its last (author 2026-12-03). Its name
     at the left, its answers a day at the right — over its days up to
     today, learned on or not — and in the bar by how they went. */
  const byMonth = span === "year";
  const month = new Intl.DateTimeFormat(reader || undefined, { month: "long", timeZone: "UTC" });
  const cells = [...calendar.children];
  const pointAt = (event) => {
    const box = calendar.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const column = Math.max(0, Math.min(weeks - 1, Math.floor(((event.clientX - box.left) / box.width) * weeks)));
    let from;
    let until;
    let name;
    if (byMonth) {
      const row = Math.max(0, Math.min(6, Math.floor(((event.clientY - box.top) / box.height) * 7)));
      const date = dateOfDay(Math.min(today, first + column * 7 + row));
      from = Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / DAY);
      until = Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) / DAY) - 1;
      name = month.format(date);
    } else {
      from = first + column * 7;
      until = from + 6;
      name = week.formatRange(dateOfDay(from), dateOfDay(until));
    }
    const sofar = Math.min(until, today) - from + 1;
    const total = [0, 0, 0];
    for (let day = from; day < from + sofar; day++) (grades.get(day) || [0, 0, 0]).forEach((count, grade) => { total[grade] += count; });
    const sum = total[0] + total[1] + total[2];
    const shares = percentsOf(total);
    parts.forEach((part, at) => {
      part.hidden = !total[at];
      part.style.flexGrow = String(total[at]);
      const said = percent.format(shares[at] / 100);
      part.firstChild.textContent = said;
      part.firstChild.dataset.digits = String(said.length);
    });
    strip.hidden = true;
    learned.hidden = true;
    graded.hidden = false;
    drawRing(Math.max(from, first), Math.min(until, today));
    caption.textContent = name;
    answers.textContent = text.learnDaysAverage(sum ? Math.max(1, Math.round(sum / sofar)) : 0);
  };
  /* One line around the days from one to the other as they stand, a step
     where a month begins or ends inside a week, its corners rounded as the
     squares' are. Measured from the days' own boxes against the
     calendar's, both in the screen's units, and drawn into a box of the
     calendar's measure: the phone's page is zoomed, and whole page pixels
     (offsets) or a mix of the two kinds land beside the days. */
  const drawRing = (from, until) => {
    const frameBox = calendar.getBoundingClientRect();
    if (!frameBox.width || !frameBox.height) return;
    const zoom = frameBox.width / (calendar.offsetWidth || frameBox.width);
    const box = (day) => {
      const one = cells[day - first].getBoundingClientRect();
      return { left: one.left - frameBox.left, right: one.right - frameBox.left, top: one.top - frameBox.top, bottom: one.bottom - frameBox.top };
    };
    /* The line's middle 1.25 px outside the squares, its corners 2.25 px
       round: the ring of a week as it was drawn before, a border of 1.5 px
       2 px out with 3 px corners. */
    const pad = 1.25 * zoom;
    const c0 = Math.floor((from - first) / 7);
    const c1 = Math.floor((until - first) / 7);
    const column = (at) => box(first + at * 7);
    const row = (at) => box(first + at);
    const top = (at) => (at ? (row(at - 1).bottom + row(at).top) / 2 : row(0).top - pad);
    const bottom = (at) => (at < 6 ? (row(at).bottom + row(at + 1).top) / 2 : row(6).bottom + pad);
    const leftOf = (at) => (at === c0 ? column(at).left - pad : (column(at - 1).right + column(at).left) / 2);
    const rightOf = (at) => (at === c1 ? column(at).right + pad : (column(at).right + column(at + 1).left) / 2);
    const points = [];
    for (let at = c0; at <= c1; at++) {
      const y = top(at === c0 ? (from - first) % 7 : 0);
      points.push([leftOf(at), y], [rightOf(at), y]);
    }
    for (let at = c1; at >= c0; at--) {
      const y = bottom(at === c1 ? (until - first) % 7 : 6);
      points.push([rightOf(at), y], [leftOf(at), y]);
    }
    ring.setAttribute("viewBox", `0 0 ${frameBox.width} ${frameBox.height}`);
    outline.setAttribute("d", roundedPath(points, 2.25 * zoom));
    ring.style.display = "";
  };
  const away = () => {
    ring.style.display = "none";
    strip.hidden = false;
    learned.hidden = false;
    graded.hidden = true;
    caption.textContent = answers.textContent = "";
  };
  scrubbing(frame, pointAt, away);

  section.append(head, grid, axis);
  return section;
}

/* Whole percents of counts that add up to a hundred: each rounded down,
   the points left over to the largest remainders. */
export function percentsOf(counts) {
  const sum = counts.reduce((all, count) => all + count, 0);
  if (!sum) return counts.map(() => 0);
  const exact = counts.map((count) => (count * 100) / sum);
  const shares = exact.map(Math.floor);
  let left = 100 - shares.reduce((all, share) => all + share, 0);
  const order = exact.map((value, at) => [value - shares[at], at]).sort((a, b) => b[0] - a[0]);
  for (const [, at] of order) {
    if (!left) break;
    shares[at] += 1;
    left -= 1;
  }
  return shares;
}
