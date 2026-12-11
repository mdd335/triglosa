/* The reader's vocabulary, drawn: the list of one language's words, and one
   word looked at.

   A list first — a word a line with what it means, when it came and how
   well it sits, nothing to scroll sideways: it is the page a phone shows
   too. A word opened takes the list's place, with the way back above it,
   and is drawn as a dictionary would have it: the word, its meanings, the
   notes, the sentence it was read in, its examples. What can be done with
   it stands beside the word as on a row of a reading; its card is
   corrected right there, in the fields a card is made in (card-form.js).
   And the reviews: one card at a time, its question side, then the whole
   word and the reader's three answers (review.js says which card).

   Nothing here reads or writes the memory: `tools` does, and the window
   draws again with what came of it (learn-window.js). */

import { bareInfinitive, languageLabel, languagePack, withoutArticle, writingDirection } from "../languages/index.js";
import { growthPanel, toneNames } from "./growth-view.js";
import { daysPanel } from "./days-view.js";
import { answersPanel } from "./answers-view.js";
import { growthKind } from "../growth.js";
import { DIRECTIONS, HIDDEN, LEARNING, entriesIn, folded, hasCard, headwordOf, isHidden, levelOfEntry, meaningLanguageOf, ownMeaningsFirst, storedParts } from "../memory.js";
import { GRADES, LEVELS, dayOf, isNew } from "../schedule.js";
import { cardId, daysToNext, forgotten, leftToday, nextOf, queueOf, standingOf, waysOf } from "../review.js";
import { MAX_EXAMPLES, MAX_MEANINGS } from "../examples.js";
import { bareMeanings, hookOf, meaningList, spokenWord, storedCard, thirdOf } from "../card.js";
import { faultOf } from "../faults.js";
import { cardForm, watchKept, withSides } from "./card-form.js";
import { onPhone } from "../system.js";
import { exampleHover } from "./example-hover.js";
import { icon } from "./icons.js";
import { helpMark, helpPart, helpText, inlineIcon, lineList } from "./help-mark.js";
import { directionChoices } from "./labels.js";
import { settingsLink } from "./settings-link.js";
import { backButton, button, buttonRow, buttonsMenu, choiceRow, element, footNote, nameButton, reportOn, rowButton, select, voiceButton } from "./elements.js";

export { levelOfEntry };

/* That moment in the reader's words — today, tomorrow, in twelve days — by
   the days as the reviews count them: a way due today while the other was
   asked today waits for tomorrow (review.js). */
export function dueText(entry, reader, now = Date.now(), preset = "both") {
  const days = dueDays(entry, now, preset);
  return days === null ? "" : inDays(reader, days);
}

/* A number of days from now in the reader's words: "tomorrow", "in 12 days". */
export const inDays = (reader, days) => new Intl.RelativeTimeFormat(reader, { numeric: "auto" }).format(days, "day");

/* In how many days a word's next review comes, of the ways it is asked
   now and has begun (a way to begin waits as a new card: standingOf). */
function dueDays(entry, now, preset) {
  const today = dayOf(now);
  const ways = new Set(waysOf(entry, preset));
  const cards = Object.entries(entry.cards || {})
    .filter(([way, card]) => ways.has(way) && !isNew(card) && Number.isFinite(card.due)).map(([, card]) => card);
  if (!cards.length) return null;
  const askedToday = cards.filter((card) => dayOf(card.last) === today);
  return Math.min(...cards.map((card) => {
    const left = Math.max(0, dayOf(card.due) - today);
    return !left && card.status === "review" && askedToday.length && !askedToday.includes(card) ? 1 : left;
  }));
}

/* The languages that have a list: those with a word in it, in the order
   the reader has their languages, then any other. */
export function languagesOf(memory, languages = []) {
  const held = new Set(Object.values(memory.words).filter((entry) => !entry.removed).map((entry) => entry.language));
  return [...languages.filter((code) => held.has(code)), ...[...held].filter((code) => !languages.includes(code)).sort()];
}

/* The meanings one by one, without their notes: the list's first one is
   what it shows and sorts by. */
const sensesOf = (entry, reader) => meaningList(ownMeaningsFirst(entry, reader).meanings).map((line) => line.text);

/* Which words a list holds (author 2026-11-23): all; those learned; of
   those, the ones still waiting to be asked a first time — the queue of
   new cards — and the ones often forgotten; those whose learning is off;
   those hidden from the terms. */
const learned = (entry) => entry.state === LEARNING && hasCard(entry);
const FILTER = {
  all: () => true,
  [LEARNING]: (entry) => entry.state === LEARNING,
  waiting: (entry) => learned(entry) && !Object.values(entry.cards || {}).some((card) => !isNew(card)),
  forgotten: (entry) => learned(entry) && !!forgotten(entry),
  notLearning: (entry) => entry.state !== LEARNING,
  [HIDDEN]: (entry, auto, preset) => isHidden(entry, auto, preset),
};
export const FILTERS = Object.keys(FILTER);
const inFilter = (entry, filter, auto = true, preset = "both") => (FILTER[filter] || FILTER.all)(entry, auto, preset);

/* What a list is sorted by: when a word came (the newest first, as it
   opens), the word itself, its first meaning, or how well it sits. Word
   and meaning are sorted without their article, definite or not, each by
   its own language's (author 2026-11-23), and without the signs and a
   bracketed part before their first letter, so "¿qué tal?" stands under
   Q and "(sich) einigen" under E (author 2026-12-06). */
export const SORTS = ["word", "meaning", "added", "level"];
const LEAD = /^(?:\([^)]*\)|\[[^\]]*\]|[\p{P}\p{S}\s])+/u;
const fromLetter = (text) => text.replace(LEAD, "") || text;
const sortedWord = (entry) => fromLetter(headwordOf(entry.language, fromLetter(entry.word)) || entry.word);
const firstMeaning = (entry, reader) => fromLetter(withoutArticle(meaningLanguageOf(ownMeaningsFirst(entry, reader), reader), fromLetter(sensesOf(entry, reader)[0] || ""))).toLowerCase();
const orderOf = (reader, preset = "both") => ({
  word: (a, b) => sortedWord(a).localeCompare(sortedWord(b), a.language),
  meaning: (a, b) => (!firstMeaning(a, reader) - !firstMeaning(b, reader)) || firstMeaning(a, reader).localeCompare(firstMeaning(b, reader), reader || undefined),
  added: (a, b) => a.added - b.added,
  level: (a, b) => (a.state === LEARNING ? levelOfEntry(a, preset) : LEVELS) - (b.state === LEARNING ? levelOfEntry(b, preset) : LEVELS),
});

/* The entries a list shows: of one kind or all, holding what was typed in
   the word, its base form, a form of it or its meaning, in the order asked
   for. `preset` is the language's way a word is asked unless it says
   otherwise, which decides how well it sits (memory.js, levelOfEntry). */
export function listed(memory, language, { filter = "all", query = "", sort = "added", down = sort === "added", auto = true, preset = "both", reader = "", onCard = false } = {}) {
  const asked = folded(query);
  if (onCard && !asked) return [];
  const ORDER = orderOf(reader, preset);
  const by = ORDER[sort] || ORDER.added;
  const holds = (parts) => parts.some((part) => folded(part).includes(asked));
  /* A third language's meanings are meanings too (author 2026-12-11). */
  const named = (entry) => holds([entry.word, entry.base, bareMeanings(entry.meanings), bareMeanings(thirdOf(entry)?.meanings), ...entry.forms]);
  return entriesIn(memory, language)
    .filter((entry) => inFilter(entry, filter, auto, preset)
      && (onCard ? !named(entry) && holds(cardTexts(entry)) : !asked || named(entry)))
    .sort((a, b) => (down ? by(b, a) : by(a, b)) || ORDER.word(a, b));
}

/* Everything written on a word's card — the notes, the sentence it was met
   in, the examples, the hook — for the search's
   second part: the words found on their card but not by their name or
   meaning (author 2026-11-29). A language's code is not text on the card. */
function cardTexts(entry) {
  const found = [];
  const walk = (value) => {
    if (typeof value === "string") found.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") for (const [key, part] of Object.entries(value)) if (key !== "language") walk(part);
  };
  walk(storedCard(storedParts(entry)));
  return found;
}

/* Four bars, as many filled as the word has steps behind it. */
function levelMark(level, text) {
  const mark = element("span", "learn-level");
  mark.setAttribute("role", "img");
  mark.setAttribute("aria-label", text.levels[level] || "");
  mark.dataset.level = String(level);
  for (let step = 1; step < LEVELS; step++) mark.append(element("span", step <= level ? "on" : ""));
  return mark;
}

function forgottenMark(text) {
  const often = element("span", "learn-forgotten-mark");
  often.setAttribute("role", "img");
  often.setAttribute("aria-label", text.wordForgotten);
  often.title = text.wordForgotten;
  often.append(icon("forgotten"));
  return often;
}

/* A word's place in the last column: its bars while it is learned, a
   crossed eye where it is hidden from the terms — both for a word that is
   both. */
function stateMark(entry, text, auto, preset) {
  const mark = element("span", "learn-mark");
  /* Often forgotten: its mark left of the bars. */
  if (entry.state === LEARNING && forgotten(entry)) mark.append(forgottenMark(text));
  /* The eye left of the bars too, so the bars stand under one another; a
     hidden word not learned has it at the right end (author 2026-11-17). */
  if (isHidden(entry, auto, preset)) {
    const eye = element("span", "learn-hidden");
    eye.setAttribute("role", "img");
    eye.setAttribute("aria-label", text.vocabularyHidden);
    eye.append(icon("hide"));
    mark.append(eye);
  }
  if (entry.state === LEARNING) mark.append(levelMark(levelOfEntry(entry, preset), text));
  return mark;
}

/* The day a word came, short: day and month, the year only for another. */
function addedText(entry, reader, now = Date.now()) {
  if (!entry.added) return "";
  const then = new Date(entry.added);
  const sameYear = then.getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat(reader, sameYear ? { day: "numeric", month: "short" } : { month: "short", year: "2-digit" }).format(then);
}

/* A word or meaning with the article it is not sorted by greyed, while
   the list is sorted by its column (author 2026-11-23). */
function sortedText(node, said, language, greyed) {
  const rest = greyed ? withoutArticle(language, said) : said;
  const article = said.slice(0, said.length - rest.length);
  if (rest && article) node.append(element("span", "learn-article", article), rest);
  else node.append(said);
  return node;
}

function listRow(entry, { text, reader, auto, preset, sort, onOpen }) {
  const row = element("button", "learn-row");
  row.type = "button";
  const word = sortedText(element("span", "learn-word"), entry.word, entry.language, sort === "word");
  word.dir = writingDirection(entry.language);
  /* Every meaning, after one another with commas, as long as they fit
     with room to spare; where they do not, those that do and how many more
     there are (fitMeanings). Their notes are on the word's page. */
  const meaning = meaningCell(sensesOf(entry, reader), "learn-meaning", "learn-meaning-first", {
    write: (sense) => sortedText(element("span"), sense, reader, sort === "meaning"), tip: "; ",
  });
  row.append(word, meaning,
             element("span", "learn-added", addedText(entry, reader)), stateMark(entry, text, auto, preset));
  row.addEventListener("click", () => onOpen(entry));
  return row;
}

/* A cell of meanings, as the vocabulary's list and a practised word show
   them: every meaning after one another with commas, all of them to begin
   with (`senses`). How many fit is each page's to say (showMeanings): the
   list's column measures, practice tries the line itself. `write` draws a
   meaning, `tip` joins them under the pointer. */
export function meaningCell(senses, className, firstClass, { write = (sense) => sense, tip = ", " } = {}) {
  const cell = element("span", className);
  cell.append(element("span", firstClass), element("span", "learn-meaning-more"));
  cell.meanings = { senses, write, tip };
  showMeanings(cell, senses.length);
  return cell;
}

/* A meaning cell holding its first `count` meanings, the others counted
   after them; all of them under the pointer while any is left out. */
export function showMeanings(cell, count) {
  const { senses, write, tip } = cell.meanings;
  const [first, more] = cell.children;
  const shown = Math.max(1, count);
  first.replaceChildren();
  senses.slice(0, shown).forEach((sense, index) => {
    if (index) first.append(", ");
    first.append(write(sense));
  });
  const left = senses.length - shown;
  more.textContent = left > 0 ? `+${left}` : "";
  more.hidden = left <= 0;
  if (left > 0) cell.title = senses.join(tip);
  else cell.removeAttribute("title");
}

/* How many of each row's meanings are shown: as many as fit the column
   with a good margin left, so a line never looks full (author 2026-11-29).
   Widths come from the text's font rather than from laying out each try;
   where nothing can be measured (no layout yet), every meaning stands. */
const MEANING_ROOM = 0.15;
let measure = null;
function fitMeanings(holder) {
  const cells = [...holder.querySelectorAll(".learn-row .learn-meaning")].filter((cell) => cell.meanings);
  if (!cells.length) return;
  const width = cells[0].clientWidth;
  if (!width) return;
  if (!measure) {
    try { measure = holder.ownerDocument.createElement("canvas").getContext("2d"); } catch { measure = null; }
    if (!measure) return;
  }
  const style = getComputedStyle(cells[0]);
  measure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const widthOf = (said) => measure.measureText(said).width;
  for (const cell of cells) showMeanings(cell, meaningsThatFit(cell.meanings.senses, width, widthOf));
}

/* How many meanings fit a column `width` wide, by `widthOf` a text's width:
   joined by commas, the count of those left out after them (its digits, its
   padding and the gap before it), a margin of 15 % and at least 24 pixels
   kept free. One at the least. */
export function meaningsThatFit(senses, width, widthOf) {
  const room = width - Math.max(24, width * MEANING_ROOM);
  const counted = (left) => (left > 0 ? widthOf(`+${left}`) + 16 : 0);
  let count = senses.length;
  while (count > 1 && widthOf(senses.slice(0, count).join(", ")) + counted(senses.length - count) > room) count--;
  return count;
}

/* What is left to ask today, language by language — new cards and those
   to review apart, as Anki counts them. The first thing the window shows,
   so no language has to be opened to know. A whole line leads to its
   language's page, where the cards and the sentences start (author
   2026-11-25); a dot after the counts where cards are ready, as on the
   phone's bar, the counts themselves all in one grey. */
function todayPanel(view, { memory, text, reader, languages, rulesOf, now, tools }, { heading = true } = {}) {
  const rows = languagesOf(memory, languages)
    .filter((code) => entriesIn(memory, code).some(learned))
    .map((code) => ({ code, queue: queueOf(memory, code, { now, rules: rulesOf(code) }) }));
  if (!rows.length) return null;
  const section = element("section", "learn-section");
  if (heading) section.append(learningHelp(text));
  const panel = element("div", "learn-today");
  section.append(panel);
  for (const { code, queue } of rows) {
    const line = element("button", "learn-today-row");
    line.type = "button";
    line.addEventListener("click", () => (tools.toLanguage
      ? tools.toLanguage(code)
      : tools.show({ ...view, language: code, word: "", editing: false, review: false, practice: true })));
    line.append(element("span", "learn-today-language", languageLabel(code, reader)));
    line.append(todayCounts(queue, rulesOf(code), text, { dot: true }));
    line.append(icon("next"));
    panel.append(line);
  }
  /* The days learned on, every language's together (days-view.js), under
     the languages, named (author 2026-12-03). */
  const days = daysPanel({ memory, view, text, reader, now }, tools);
  if (days) section.append(element("h2", "learn-heading learn-days-title", text.learnDaysTitle), days);
  return section;
}

/* A language's counts for today: new cards and those to review, or that
   its reviews are switched off (author 2026-11-23); with `dot`, the dot
   where cards are ready; with `lead`, "ready today" before them. */
export function todayCounts(queue, rules, text, { dot = false, lead = false } = {}) {
  const counts = element("span", "learn-today-counts");
  if (rules.reviewsPerDay === 0) {
    counts.append(element("span", "learn-today-count", text.reviewsOff));
    return counts;
  }
  if (lead) counts.append(element("span", "learn-today-lead", text.readyToday));
  const fresh = queue.fresh.length;
  const due = queue.learning.length + queue.due.length;
  const count = (label, number, kind) => {
    const part = element("span", `learn-today-count ${kind}`);
    part.append(element("span", "learn-today-number", String(number)), ` ${label}`);
    return part;
  };
  counts.append(count(text.reviewNew, fresh, "fresh"), count(text.reviewDueCount, due, "due"));
  if (dot && leftToday(queue)) counts.append(element("span", "learn-today-dot"));
  return counts;
}

/* How a first word comes in, the buttons drawn as they stand, the same
   lines in an empty vocabulary and behind its question mark (author
   2026-12-07): a translation, hiding a word there, on a computer the
   shortcut, the menu of the app's symbol and the button for a new card; on
   a phone the share menu, the plus in the bar held for what was copied
   (author 2026-12-06) and the controls for the Control Center or the Lock
   Screen (author 2026-12-03). */
function wayLines(text, selects = false, cardKey = "") {
  const ways = text.vocabularyWays;
  const symbol = inlineIcon;
  if (onPhone()) return [ways.read(symbol("card")), ways.hide(symbol("hide")), ways.share, ways.blank(symbol("add", true)), ways.control];
  return [
    ways.read(symbol("card")),
    ways.hide(symbol("hide")),
    text.vocabularyShortcut(text.cardHotkey, selects, settingsLink(text, "shortcuts"), cardKey),
    text.vocabularyMenu,
    ways.blank(text.trayCardBlank),
  ];
}

function emptyView(text, selects, cardKey) {
  const lines = wayLines(text, selects, cardKey);
  const view = element("div", "learn-empty");
  view.append(element("p", null, text.vocabularyEmpty), element("p", null, text.vocabularyHelpLead));
  const list = element("ul", "learn-empty-ways");
  for (const line of lines) {
    const item = element("li");
    item.append(...[].concat(line));
    list.append(item);
  }
  view.append(list);
  return view;
}

/* An area's name on a phone, as large as the settings' list's, its
   question mark at the line's end. */
const AREA_TITLE = "settings-list-title learn-list-title";

function areaTitle(row) {
  row.classList.add("learn-title-row");
  return row;
}

/* Learning as an area of its own on a phone (author 2026-12-03): its name,
   then what is ready today; nothing learned yet, a sentence. */
function learningList(view, context) {
  const { text } = context;
  const page = element("div", "learn-list learn-learning");
  const today = todayPanel(view, context, { heading: false }) || element("p", "learn-empty", text.learningEmpty);
  page.append(areaTitle(learningHelp(text, AREA_TITLE)), today);
  return page;
}

/* The vocabulary's two buttons for a new card, on a phone symbols alone
   in its title line before the question mark, as the reading's first line
   has its own (author 2026-12-06): a plus for a blank card, and one out of
   what was copied, greyed while nothing was. */
/* A way back to the list: in learning's area on a phone a plain "Back"
   (author 2026-12-03), elsewhere the vocabulary by its name. */
export const listName = (text, tools) => (tools.part === "learning" ? text.sheetBack : text.learn);

function listView(view, context) {
  const { memory, text, reader, languages, rulesOf, tools, auto } = context;
  if (tools.part === "learning") return learningList(view, context);
  const page = element("div", "learn-list");
  const codes = languagesOf(memory, languages);
  const language = codes.includes(view.language) ? view.language : codes[0];
  const help = (title, className) => vocabularyHelp(text, context,
    language ? growthKind(memory, language, { preset: rulesOf(language).direction }) : null, title, className);
  /* An area of its own on a phone (author 2026-11-24), the list named as
     large as the settings' list is, its question mark at the title's end
     as learning's, with no second heading under it (author 2026-12-03); a
     sheet over a reading leads back there (author 2026-11-18). */
  const area = tools.leaveFromList === false;
  if (area) {
    const title = areaTitle(help(text.learn, AREA_TITLE));
    page.append(title);
  } else if (tools.leave) page.append(topLine(backButton(text.sheetBack, tools.leave, { way: "close" })));
  if (!codes.length) {
    page.append(emptyView(text, context.selects, context.cardKey));
    return page;
  }
  const sort = SORTS.includes(view.sort) ? view.sort : "added";
  const down = view.down ?? sort === "added";

  /* What is left today, then the words themselves, each under a heading
     of its own, as a page of the settings has them. */
  const today = tools.part === "words" ? null : todayPanel(view, context);
  if (today) page.append(today);
  if (!area) page.append(help(text.vocabularyMine));

  /* The languages side by side, where there are two or more. */
  if (codes.length > 1) {
    page.append(choiceRow(codes.map((code) => ({ value: code, label: languageLabel(code, reader) })), language, text.ankiTargetChoice,
      (code) => tools.show({ ...view, language: code, query: "", word: "" }),
      { className: "learn-segments learn-languages", choiceClass: "learn-segment" }));
  }

  /* The language's words by how well they sit, opening into how they
     grew (growth-view.js). */
  const growth = growthPanel({ memory, language, preset: rulesOf(language).direction, auto, view, text, reader, now: context.now }, tools);
  if (growth) page.append(growth);

  const phone = onPhone();
  const search = element("input", "learn-search");
  search.type = "search";
  search.placeholder = text.vocabularySearch;
  search.setAttribute("aria-label", text.vocabularySearch);
  search.value = view.query || "";
  search.spellcheck = false;
  /* A search looks for a word as the list writes it, not a sentence: no
     capital the keyboard puts first, nothing it corrects (author 2026-11-29). */
  search.setAttribute("autocapitalize", "none");
  search.setAttribute("autocorrect", "off");
  /* The keyboard's return key puts it away: the list filters as it is
     typed (author 2026-11-18). */
  search.enterKeyHint = "done";
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) search.blur();
  });
  /* How many words are listed — found, while something is typed — and the
     filter stand beside the search, the filter in the app's colour while it
     holds anything but all (author 2026-11-18). A computer names what it
     filters by beside its symbol, and sorts by the table's headings
     (author 2026-11-23); a phone's list has no headings, so its order
     stands there too, by its symbol alone. */
  const counted = element("span", "learn-count-line");
  const line = element("div", "learn-find");
  /* A cross inside the field while it holds anything empties it, as a
     card's meaning has its cross in its corner (card-form.js), and leaves
     the caret there for the next word. */
  const field = element("div", "learn-search-field");
  const clear = button(text.vocabularySearchClear, () => {
    search.value = "";
    fill();
    /* A phone's keyboard stays away: the cross empties, nothing more
       (author 2026-11-29). */
    if (phone) search.blur();
    else search.focus();
  }, "close");
  clear.classList.add("learn-search-clear");
  /* The button must not take the caret from the field before it is pressed. */
  clear.addEventListener("mousedown", (event) => event.preventDefault());
  field.append(search, clear);
  line.append(field, counted, filterChoice(view, { language, text, tools, named: !phone }));
  if (phone) line.append(sortChoice(view, { language, sort, down, text, tools }));
  page.append(line);

  /* The list as a table on its own ground: a line of headings that sort,
     then a word a line, the columns shared by all of them. */
  const table = element("div", "learn-table");
  const columns = element("div", "learn-columns");
  const heading = (name, label, className) => {
    const cell = element("button", `learn-column ${className}`);
    cell.type = "button";
    /* The arrow has its place whether shown or not, so a column keeps its
       width when the order changes. */
    const arrow = element("span", "learn-arrow", sort === name && !down ? "↑" : "↓");
    if (sort === name) cell.setAttribute("aria-pressed", "true");
    else arrow.classList.add("idle");
    cell.append(element("span", "", label), arrow);
    /* The heading sorted by turns the list round; another starts the way
       that reads best for it. */
    cell.addEventListener("click", () => tools.show({ ...view, language, sort: name, down: sort === name ? !down : name === "added" }));
    return cell;
  };
  columns.append(heading("word", text.vocabularyWord, "learn-word"), heading("meaning", text.vocabularyMeaning, "learn-meaning"),
                 heading("added", text.vocabularyAdded, "learn-added"), heading("level", text.vocabularyLevel, "learn-mark"));
  const rows = element("div", "learn-rows");
  /* The words found elsewhere on their card stand apart: their heading on
     the page's grey, then a table of their own, the columns shared with the
     one above (author 2026-11-29). */
  const cardHeading = element("div", "learn-rows-heading", text.vocabularyOnCard);
  const cardRows = element("div", "learn-rows");
  const cardTable = element("div", "learn-table");
  cardTable.append(cardRows);
  const fill = () => {
    /* Kept where the window keeps its place, for the next drawing. */
    view.query = search.value;
    const preset = rulesOf(language).direction;
    const asked = { filter: view.filter, query: search.value, sort, down, auto, preset, reader };
    const shown = listed(memory, language, asked);
    const onCard = listed(memory, language, { ...asked, onCard: true });
    clear.hidden = !search.value;
    counted.textContent = text.vocabularyCount(shown.length + onCard.length);
    const row = (entry) => listRow(entry, { text, reader, auto, preset, sort, onOpen: (one) => tools.show({ ...view, language, query: search.value, word: one.word, editing: false }) });
    rows.replaceChildren(...(shown.length ? shown.map(row) : [element("p", "learn-empty", text.vocabularyNone)]));
    cardRows.replaceChildren(...onCard.map(row));
    cardHeading.hidden = cardTable.hidden = !onCard.length;
    fitMeanings(tables);
  };
  const tables = element("div", "learn-tables");
  if (phone) table.append(rows);
  else table.append(columns, rows);
  tables.append(table, cardHeading, cardTable);
  /* Typing filters in place: the field keeps its caret. */
  search.addEventListener("input", fill);
  fill();
  /* A row's meanings follow the column's width as the window changes. */
  if (globalThis.ResizeObserver) new ResizeObserver(() => fitMeanings(tables)).observe(rows);
  page.append(tables);
  return page;
}

/* The note that a word was taken off, at the foot of whichever list the
   reader is left on: the words, the learning page, or the empty one. */
function withRemovedNote(page, view, { text, tools }) {
  if (view.removed) {
    page.append(footNote(text.wordRemoved(view.removed.word),
      { className: "learn-removed", way: { label: text.undo, symbol: "undo", act: () => tools.restore(view.removed) } }));
  }
  return page;
}

/* The page `next` with the note that a word was taken off only where it
   still belongs: on the list it stands on. Leaving the list lets it go,
   and a page drawn before it went does not bring it back. */
export function removedNoteKept(view, next) {
  const kept = !next.word && !next.review && !next.practice && next.removed === view.removed;
  return kept ? next : { ...next, removed: null };
}

/* Calls `then` once `after` ms have passed and the reader has tapped,
   scrolled or typed somewhere outside `besides` — whichever comes last: a
   reader who looks away comes back to it still there. What the page does
   itself (a scroll on a redraw) is no sign of anyone. Returns the way to
   stop watching. */
export function whenReaderMovesOn(document, { after, besides, then }) {
  const FELT = ["pointerdown", "wheel", "keydown"];
  let ripe = false;
  let touched = false;
  const stop = () => {
    clearTimeout(timer);
    for (const kind of FELT) document.removeEventListener(kind, felt, true);
  };
  const go = () => {
    stop();
    then();
  };
  const felt = (event) => {
    if (event.target?.closest?.(besides)) return;
    touched = true;
    if (ripe) go();
  };
  const timer = setTimeout(() => {
    ripe = true;
    if (touched) go();
  }, after);
  for (const kind of FELT) document.addEventListener(kind, felt, true);
  return stop;
}

/* The orders a phone's list offers, each a sort and its way. */
const PHONE_ORDERS = {
  word: { sort: "word", down: false },
  meaning: { sort: "meaning", down: false },
  newest: { sort: "added", down: true },
  oldest: { sort: "added", down: false },
  level: { sort: "level", down: false },
  levelHigh: { sort: "level", down: true },
};

function sortChoice(view, { language, sort, down, text, tools }) {
  const current = sort === "added" ? (down ? "newest" : "oldest") : sort === "level" && down ? "levelHigh" : sort;
  const list = select(Object.keys(PHONE_ORDERS).map((value) => ({ value, label: text.vocabularySorts[value] })), current);
  list.setAttribute("aria-label", text.vocabularySort);
  list.addEventListener("change", () => tools.show({ ...view, language, ...PHONE_ORDERS[list.value] }));
  const holder = element("label", "learn-sort");
  holder.append(icon("sort"), element("span", "learn-sort-name", text.vocabularySorts[current]), list);
  return holder;
}

/* Which words a list holds: the symbol, the system's own list over it,
   and on a computer the name of what it holds beside the symbol. */
function filterChoice(view, { language, text, tools, named }) {
  const current = FILTERS.includes(view.filter) ? view.filter : "all";
  /* The list names what the hidden are hidden from: it stands alone. */
  const names = {
    all: text.vocabularyAll, [LEARNING]: text.vocabularyLearning, waiting: text.vocabularyWaiting,
    forgotten: text.vocabularyForgotten, notLearning: text.vocabularyNotLearning, [HIDDEN]: text.vocabularyHiddenInTerms,
  };
  const list = select(FILTERS.map((value) => ({ value, label: names[value] })), current);
  list.setAttribute("aria-label", text.vocabularyFilter);
  list.addEventListener("change", () => tools.show({ ...view, language, filter: list.value }));
  /* On a computer what it holds is named beside the symbol (author
     2026-11-23). */
  const holder = element("label", `learn-sort learn-filter${current === "all" ? "" : " on"}${named ? " named" : ""}`);
  holder.append(icon("filter"));
  if (named) holder.append(element("span", "learn-filter-name", names[current]));
  holder.append(list);
  return holder;
}

/* Which way a word is asked, named by the two languages. Its learning is
   started and stopped by the cap among the buttons alone: while it is off
   the way stands greyed, kept for when it is learned again (author
   2026-11-23). */
function directionChoice(entry, { text, reader, rulesOf, tools, learning }) {
  /* A preset of "off" is the card window's alone: a word being learned
     is learned both ways unless it says otherwise (review.js). */
  const set = rulesOf(entry.language).direction;
  const preset = DIRECTIONS.includes(set) ? set : "both";
  const choices = directionChoices(text, languageLabel(entry.language, reader), languageLabel(reader, reader));
  const choice = select(choices, DIRECTIONS.includes(entry.direction) ? entry.direction : preset);
  choice.disabled = !learning;
  choice.addEventListener("change", () => tools.direction(entry, choice.value));
  const line = element("label", `learn-setting${learning ? "" : " learn-setting-off"}`);
  line.append(element("span", "name", text.wordDirection), choice);
  return line;
}

/* A sentence as it stands: the word in it is not set apart (author
   2026-11-19) — the reader finds it, and a form it was never met in would
   go unmarked. */
function sentenceLine(sentence, entry) {
  const line = element("p", "learn-sentence", sentence);
  line.dir = writingDirection(entry.language);
  return line;
}

/* A loudspeaker on a sentence of the language learned, as on its word
   (author 2026-11-23). */
const speakSentence = (sentence, entry, { text, tools, reader } = {}) => voiceButton(text?.speak, sentence, entry.language, tools, reader);

/* An example's loudspeaker in its corner, after the sentence and its
   translation — beside the sentence, not in it, whose text the hover reads
   (example-hover.js). */
function withVoice(item, sentence, entry, speaking) {
  const voice = speakSentence(sentence, entry, speaking);
  if (voice) {
    voice.classList.add("learn-sentence-speak");
    item.classList.add("learn-spoken");
    item.append(voice);
  }
  return item;
}

function exampleOf(entry, { sentence, translation }, read = false, speaking) {
  const item = element("div", `learn-example${read ? " learn-read" : ""}`);
  if (sentence) item.append(sentenceLine(sentence, entry));
  if (translation) item.append(element("p", "learn-translation", translation));
  return sentence ? withVoice(item, sentence, entry, speaking) : item;
}

/* The web search, and for a verb its conjugation table beside it (author
   2026-11-17: in the vocabulary both, unlike a row of a reading). */
export function lookUp(entry, { text, tools }) {
  const found = [];
  if (tools.search) {
    const service = tools.searchName?.();
    found.push(button(service ? text.searchWith(service) : text.search, (node) =>
      reportOn(node, () => tools.search(entry.word), text.opened), "search"));
  }
  const address = entry.verb ? languagePack(entry.language).conjugationUrl : null;
  if (address && tools.open) {
    const bare = bareInfinitive(entry.language, entry.word);
    found.push(button(text.conjugation, (node) => reportOn(node, () => tools.open(address(bare)), text.opened), "conjugation"));
  }
  return found;
}

/* A page's line with its way back, staying at the top while the page
   scrolls under it (author 2026-11-18). */
export function topLine(...nodes) {
  const line = element("div", "learn-top");
  line.append(...nodes);
  return line;
}

/* A way back to `next`, drawn beneath while a finger sweeps it on a phone
   (edge-swipe.js), where the page can draw one (`tools.draft`). */
export const peeking = (back, tools, next) => {
  if (tools.draft) back.peek = () => tools.draft(next);
  if (tools.draftTop) back.peekTop = () => tools.draftTop(next);
  return back;
};

/* The card being corrected: the fields a card is made in, in the word's
   place, and two ways out of them above. */
function editView(entry, view, { text, reader, tools }) {
  /* No way back to the list here: the reader leaving a card being
     corrected means to save or cancel it, and says which above. */
  const page = element("div", "learn-entry learn-editing");
  const sides = { termLanguage: entry.language, meaningLanguage: meaningLanguageOf(entry, reader) };
  const asked = tools.suggest?.();
  /* The model's suggestions, a failure's reason said where none came. */
  const suggest = asked && withSides(asked, sides,
    (error) => tools.faultText?.(faultOf(error)) || text.noAnswer);
  /* Notes the model wrote before, still there: their AI button waits
     until they are emptied. */
  const explainedAt = entry.explained && String(entry.note || "").trim() ? entry.explained : 0;
  /* A field's arrow failing says so under the card. */
  const fault = element("p", "card-status failed");
  fault.hidden = true;
  const form = cardForm(sides, storedParts(entry), {
    text, reader, suggest, explainedAt, findBase: tools.findBase || null,
    fill: tools.fillFor?.(sides) || null,
    check: tools.check || null,
    correct: tools.correct || null,
    languages: tools.languages?.() || [],
    onFault: (message) => {
      fault.textContent = message;
      fault.hidden = !message;
    },
  });
  form.node.append(fault);
  const back = view.editFromReview
    ? { ...view, word: "", editing: false, editFromReview: false, fromReview: false, review: true, shown: true }
    : { ...view, editing: false };
  const leave = () => tools.show(back);
  /* A word corrected into one whose card is kept already: said under the
     word before saving, in the base form's place and look, and saving
     joins the two (author 2026-11-19). */
  /* Found only under its base form, another card is said in the base
     form's line, which suggests it (author 2026-11-19). */
  const watch = watchKept(form, {
    text, edit: true, className: "learn-joining", language: () => entry.language,
    existing: tools.existing ? (language, word) => tools.existing(entry, word) : null,
  });
  /* The ways out at the top, where the word's page has its way back: the
     changes kept on the way back, or let go (author 2026-11-17). */
  const save = peeking(backButton(text.editSaveBack, () => {
    if (save.disabled) return;
    const keep = () => { if (!save.disabled) tools.save(entry, { ...form.values(), ...(watch.apart() ? { apart: true } : {}) }); };
    if (!form.waiting()) return keep();
    watch.ready().then((go) => { if (go) keep(); });
  }), tools, back);
  const discard = peeking(backButton(text.editDiscard, leave, { symbol: "close" }), tools, back);
  discard.classList.add("learn-discard");
  const bar = element("div", "learn-edit-bar learn-top");
  bar.append(save, discard);
  const whole = () => {
    const now = form.values();
    save.disabled = !now.term.trim() || !now.meanings.length;
  };
  form.onInput(whole);
  page.append(bar, form.node);
  whole();
  /* Once the page is in the window: a field measured before is a line tall. */
  setTimeout(() => form.grow(), 0);
  return page;
}

/* A meaning with its note after it in grey, as the dictionary mode sets
   one (author 2026-11-17). */
function notedLine(line, className = "") {
  const { text: said, note } = line;
  const node = element("p", className, said);
  if (note) node.append(element("span", "learn-aside", note));
  return node;
}

/* The word as a heading, what stands beside it (the loudspeaker), then its
   note in grey. */
function headword(entry, beside = []) {
  const word = element("h1", "learn-headword", entry.word);
  word.dir = writingDirection(entry.language);
  return [word, ...beside.filter(Boolean), ...(entry.termNote ? [element("span", "learn-aside learn-word-aside", entry.termNote)] : [])];
}

/* A card's meanings, in the reviews: under the name of the language they
   are written in where that is not the reader's own any more — a card
   kept from before the reader changed their first language. */
function meaningsList(entry, meanings, reader, className = "learn-meanings") {
  const list = element("div", className);
  for (const line of meanings) list.append(notedLine(line));
  const written = meaningLanguageOf(entry, reader);
  if (!reader || written === reader) return [list];
  list.lang = written;
  return [element("p", "learn-hook-title learn-meanings-language", languageLabel(written, reader) || written), list];
}

/* What a word holds, as a dictionary has it: its meanings, the notes, then
   the sentence it was read in, first and apart — where the reader met it —
   and its other examples. */
/* `namedIn` names a third language where there is no reader to draw the
   fields for: in the reviews. */
function entryBody(entry, text, reader = "", namedIn = reader, speaking = null) {
  if (reader) return [entryFields(entry, text, reader, speaking)];
  const body = [];
  const meanings = meaningList(entry.meanings).slice(0, MAX_MEANINGS);
  if (meanings.length) body.push(...meaningsList(entry, meanings, namedIn));
  /* A third language's meanings under its name, after the card's own. */
  const third = thirdOf(entry);
  if (third) {
    const list = element("div", "learn-hook learn-third");
    list.dir = writingDirection(third.language);
    list.append(element("p", "learn-hook-title", languageLabel(third.language, namedIn) || third.language));
    for (const line of meaningList(third.meanings).slice(0, MAX_MEANINGS)) list.append(notedLine(line));
    body.push(list);
  }
  /* The notes under their heading, as the memory hook is. */
  const notes = element("div", "learn-hook learn-notes");
  for (const paragraph of String(entry.note || "").split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)) {
    notes.append(element("p", "learn-note", paragraph));
  }
  if (notes.children.length) {
    notes.prepend(element("p", "learn-hook-title", text.cardNote));
    body.push(notes);
  }
  const examples = element("div", "learn-examples");
  if (entry.context?.sentence || entry.context?.translation) examples.append(exampleOf(entry, entry.context, true, speaking));
  for (const example of (Array.isArray(entry.examples) ? entry.examples : []).slice(0, MAX_EXAMPLES)) {
    examples.append(exampleOf(entry, { sentence: example.text, translation: example.translation }, false, speaking));
  }
  if (examples.children.length) body.push(examples);
  /* The memory hook last, under its heading. */
  if (hookOf(entry.hook)) {
    const hook = element("div", "learn-hook");
    hook.append(element("p", "learn-hook-title", text.cardHook), element("p", "learn-note", hookOf(entry.hook)));
    body.push(hook);
  }
  return body;
}

/* The word's page: the card's parts under the headings the card's form
   gives them, each in the place and shape of its field there, so that
   correcting the card changes little more than the fields' frames (author
   2026-11-17). A part with nothing in it is left out. */
function entryFields(entry, text, reader, speaking) {
  const form = element("div", "card-form learn-fields");
  const part = (name, kind = "") => {
    const wrap = element("div", `card-field${kind ? ` ${kind}` : ""}`);
    const head = element("div", "card-field-head");
    head.append(element("span", "name", name));
    wrap.append(head);
    form.append(wrap);
    return wrap;
  };
  const pair = (sentence, translation, className = "") => {
    const item = element("div", `learn-example learn-pair${className ? ` ${className}` : ""}`);
    if (sentence) {
      const said = sentenceLine(sentence, entry);
      said.classList.add("learn-box");
      item.append(said);
    }
    if (translation) item.append(element("p", "learn-translation learn-box", translation));
    return sentence ? withVoice(item, sentence, entry, speaking) : item;
  };
  const meanings = meaningList(entry.meanings).slice(0, MAX_MEANINGS);
  if (meanings.length) {
    const list = element("div", "card-list learn-meanings");
    for (const line of meanings) list.append(notedLine(line, "learn-box"));
    const written = meaningLanguageOf(entry, reader);
    if (written !== reader) list.lang = written;
    part(languageLabel(written, reader) || text.cardMeaning).append(list);
  }
  const third = thirdOf(entry);
  if (third) {
    const list = element("div", "card-list learn-meanings");
    list.dir = writingDirection(third.language);
    for (const line of meaningList(third.meanings).slice(0, MAX_MEANINGS)) list.append(notedLine(line, "learn-box"));
    part(languageLabel(third.language, reader) || third.language, "card-third").append(list);
  }
  const note = String(entry.note || "").trim();
  if (note) part(text.cardNote, "card-notes").append(element("p", "learn-note learn-box", note));
  if (entry.context?.sentence || entry.context?.translation) {
    part(text.cardContext, "card-context").append(pair(entry.context.sentence, entry.context.translation, "learn-read"));
  }
  const examples = (Array.isArray(entry.examples) ? entry.examples : []).slice(0, MAX_EXAMPLES);
  if (examples.length) {
    const list = element("div", "card-list");
    for (const example of examples) list.append(pair(example.text, example.translation));
    part(text.cardExamples, "card-examples").append(list);
  }
  if (hookOf(entry.hook)) part(text.cardHook, "card-hook").append(element("p", "learn-box learn-note", hookOf(entry.hook)));
  return form;
}

/* A word the reader keeps forgetting (Anki's "leech", author 2026-11-17):
   said so, with the way to set it aside and what helps. */
function forgottenBox(entry, { text, tools }) {
  const often = entry.state === LEARNING && hasCard(entry) ? forgotten(entry) : null;
  if (!often) return null;
  const box = element("div", "learn-forgotten");
  /* The line with the mark the list shows for such a word, every wrong
     answer counted; at its end the way to set it aside. */
  const line = element("p", "learn-forgotten-line");
  line.append(forgottenMark(text), element("span", "learn-forgotten-text", text.wordForgottenLine(often.times ?? often.lapses)));
  if (tools.dismissForgotten) {
    const away = button(text.forgottenDismiss, () => tools.dismissForgotten(entry), "close");
    away.classList.add("learn-forgotten-dismiss");
    line.append(away);
  }
  box.append(line);
  /* What helps any word; where the card has no memory hook yet, where one
     is added (author 2026-11-17). */
  box.append(element("p", "learn-forgotten-ideas", hookOf(entry.hook) ? text.forgottenIdeas : `${text.forgottenIdeas} ${text.forgottenHookHint}`));
  return box;
}

const speakWord = (entry, { text, tools, reader }) => voiceButton(text.speak, spokenWord(entry.word), entry.language, tools, reader);

/* A learned word's line: being learned, then where it is in the reviews
   (standingOf) — short: the bars say how well it sits (author 2026-11-23). */
function standingText(entry, { memory, text, reader, rulesOf, now }) {
  const rules = rulesOf(entry.language);
  const standing = standingOf(memory, entry, { now, rules });
  const when = (days) => inDays(reader, days);
  const due = dueDays(entry, now, rules.direction);
  /* A way switched on for a word asked already: whichever comes first,
     its first question or the other way's review. */
  if (standing.kind === "waiting" && !standing.fresh && (standing.days || due !== null)) {
    return [text.vocabularyLearning, text.wordDue(when(Math.min(standing.days ?? Infinity, due ?? Infinity)))];
  }
  const where = {
    ready: text.standingReady,
    waiting: standing.days ? text.standingFirst(when(standing.days)) : text.standingPlace(standing.place),
    held: text.standingHeld,
  }[standing.kind] ?? (due !== null ? text.wordDue(when(due)) : "");
  return [text.vocabularyLearning, where].filter(Boolean);
}

function wordView(entry, view, context) {
  const { text, reader, rulesOf, auto, tools } = context;
  const page = element("div", "learn-entry");
  /* Opened from the reviews or a story, the way back leads there. */
  const back = view.fromReview ? { ...view, word: "", fromReview: false, review: true }
    : view.fromPractice ? { ...view, word: "", editing: false, fromPractice: false, practice: true }
      : { ...view, word: "" };
  /* Asked from a reading or a card on a phone, back there (learn-page.js). */
  if (view.fromOutside && tools.leave) page.append(topLine(backButton(text.sheetBack, tools.leave, { way: "close" })));
  else page.append(topLine(peeking(backButton(view.fromReview ? text.reviewBack : view.fromPractice ? text.practiceBack : listName(text, tools), () => tools.show(back)), tools, back)));

  const head = element("div", "learn-entry-head");
  const named = element("div", "learn-headword-group");
  const phone = onPhone();
  const voice = speakWord(entry, { text, tools, reader });
  /* The loudspeaker beside the word, as in the reviews (author 2026-11-23);
     on a phone in the menu. */
  named.append(...headword(entry, phone ? [] : [voice]));
  head.append(named);
  const preset = rulesOf(entry.language).direction;
  const hidden = isHidden(entry, auto, preset);
  const learning = entry.state === LEARNING && hasCard(entry);
  /* A card is corrected here, learned or not. */
  const edit = hasCard(entry) ? button(text.wordEdit, () => tools.show({ ...view, editing: true }), "edit") : null;
  /* A word with a card is learned or not, pressed while it is: not learned,
     it keeps its card and is out of the terms as every word not learned. */
  let hat = null;
  if (hasCard(entry) && tools.learning) {
    hat = button(learning ? text.wordStopLearning : text.wordLearn, () => tools.learning(entry, !learning), "learn");
    hat.setAttribute("aria-pressed", String(learning));
  }
  const eye = button(hidden ? text.showTerm : text.hideTerm, () => tools.hide(entry, !hidden), "hide");
  eye.setAttribute("aria-pressed", String(hidden));
  const remove = button(text.wordRemove, () => tools.remove(entry), "remove");
  const rail = element("div", "learn-actions");
  /* On a phone the word's line holds the pencil and three dots, the rest
     behind the dots in a reading's row's menu (author 2026-12-10): saying
     it, learning it, looking it up — the conjugation first, as in a
     reading's menu — hiding, removing. How it stands says the lines under
     the word. */
  const found = lookUp(entry, { text, tools });
  if (phone) {
    const behind = [voice, hat, ...found.reverse(), eye, remove].filter(Boolean);
    if (edit) rail.append(edit);
    rail.append(buttonsMenu(text.rowMenu, entry.word, behind));
  } else {
    rail.append(...[...found, edit, hat, eye, remove].filter(Boolean));
  }
  head.append(rail);
  page.append(head);

  /* How it stands: being learned, how well, and where it is in the
     reviews — so the reader sees why it is asked or not (author
     2026-11-23); under it, on a line of its own, whether it is hidden from
     the terms — by the reader, or because it sits (author 2026-11-18). */
  if (learning) {
    const state = element("p", "learn-state");
    state.append(levelMark(levelOfEntry(entry, preset), text), standingText(entry, context).join(" · "));
    page.append(state);
  } else {
    /* Not learned: said so, in the place the learning is (author 2026-11-23). */
    page.append(element("p", "learn-state learn-state-off", text.wordNotLearning));
  }
  if (hidden) page.append(element("p", "learn-state learn-state-hidden", text.wordHiddenInTerms));
  page.append(...entryBody(ownMeaningsFirst(entry, reader), text, reader, reader, { text, tools, reader }));

  if (learning || (hasCard(entry) && tools.learning)) page.append(directionChoice(entry, { text, reader, rulesOf, tools, learning }));
  /* Its last answers (answers-view.js). */
  const answers = answersPanel({ entry, preset, text, reader });
  if (answers) page.append(answers);
  /* Below how it is asked: what helps where it keeps being forgotten. */
  const often = forgottenBox(entry, { text, tools });
  if (often) page.append(often);
  if (entry.added) {
    const day = new Intl.DateTimeFormat(reader, { dateStyle: "long" }).format(new Date(entry.added));
    page.append(element("p", "learn-since", text.wordAdded(day)));
  }
  return page;
}

/* A key named after the word on a button of the reviews, in grey. */
export function keyed(node, key) {
  /* A phone has no keys to name. */
  if (onPhone()) return node;
  node.querySelector(".row-button-label")?.append(element("span", "pill-key", key));
  node.setAttribute("aria-keyshortcuts", key);
  return node;
}

/* A heading of the list's page with its question mark at the line's end
   (author 2026-11-27). */
function headingWithHelp(title, className, label, ...content) {
  const row = element("div", "learn-heading-row");
  const mark = helpMark(label, ...content);
  mark.classList.add("learn-heading-help");
  row.append(element("h2", className, title), mark);
  return row;
}

/* Beside "Learning": what spaced repetition is, what the counts say, and
   that a word comes up one way a day. */
function learningHelp(text, className = "learn-heading") {
  return headingWithHelp(text.reviewToday, className, text.learnHelp,
    helpPart("", helpText(text.learnHelpAbout), helpText(text.learnHelpCounts(text.reviewNew, text.reviewDueCount, settingsLink(text, "learning"))), helpText(text.learnHelpDirection),
      helpText(text.learnHelpDays)));
}

/* At the right end of the top line of the reviews and of the sentences:
   what each answer means — the reckoning is only as good as the answers it
   is given; in the sentences, also what a first letter needed means (author
   2026-11-27). */
export function answersHelp(text, sentences = false) {
  const meanings = element("div", "help-meanings");
  for (const [name, meaning] of [[text.reviewWrong, text.reviewWrongHint], [text.reviewHard, text.reviewHardHint], [text.reviewRight, text.reviewRightHint]]) {
    const one = element("p", "");
    one.append(element("strong", "", name), meaning);
    meanings.append(one);
  }
  /* Practising sentences: first why a story takes a moment to write — its
     question alone is asked with thinking (author 2026-11-29) — then the
     answers under their own heading. */
  const mark = helpMark(sentences ? text.practiceStart : text.learnAnswers,
    ...(sentences ? [helpPart("", helpText(text.practiceHelpThinking))] : []),
    helpPart(text.learnAnswers, helpText(text.learnAnswersLead), meanings,
      ...(sentences ? [helpText(text.practiceHelpHint)] : [])),
    /* The cards: where saying a word aloud is set (author 2026-12-01). */
    ...(sentences ? [] : [helpPart("", helpText(text.learnSpeakWhere(settingsLink(text, "learning"))))]));
  mark.classList.add("learn-heading-help");
  return mark;
}

/* What the colours mean, a dot and a name a line: the bars beside a word,
   and where the bar above the list counts a collection, its two parts
   (author 2026-12-02: the legend lives here, nowhere on the page). */
function colourKey(kind, text) {
  const tones = kind === "learning" ? ["0", "1", "2", "3", "4"] : ["kept", "hidden"];
  return lineList(toneNames(kind, text).map((name, at) => {
    const dot = element("span", "colour-dot");
    dot.dataset.tone = tones[at];
    return [dot, name];
  }), "help-list colour-key");
}

/* Beside "My vocabulary": what a word in it is and what its page decides,
   then how words come in, the ways the empty list names (author
   2026-11-28). */
function vocabularyHelp(text, { selects, cardKey }, kind, title, className = "learn-heading") {
  return headingWithHelp(title, className, text.vocabularyHelp,
    helpPart("", helpText(text.vocabularyHelpWord(inlineIcon("learn"), inlineIcon("hide"))),
      helpText(text.vocabularyHelpBars), colourKey("learning", text),
      ...(kind === "collection" ? [helpText(text.vocabularyHelpCollection), colourKey("collection", text)] : []),
      helpText(text.vocabularyHelpLead), lineList(wayLines(text, selects, cardKey))));
}

/* The row at the window's foot: the button that shows the answer, or the
   three answers. */
export function answerBar(buttons) {
  const bar = element("div", "learn-review-bar");
  bar.append(buttonRow(buttons, "learn-review-answers"));
  return bar;
}

/* The reviews: the card asked now, its question side and, once the reader
   has answered in their head, the whole word with the three answers. What
   is left today stands at the top, the way out beside it. */
function reviewView(view, context) {
  const { memory, text, reader, rulesOf, now, tools } = context;
  const language = view.language;
  const queue = queueOf(memory, language, { now, rules: rulesOf(language) });
  /* The card asked stays the card asked until it is answered: a step of
     minutes coming due, or a word saved in another window, must not put
     another card — or another card's answer — under the reader's eyes.
     The window is told which it is (`tools.asking`). */
  const held = view.card
    ? [...queue.learning, ...queue.due, ...queue.fresh].find((one) => cardId(one.entry, one.way) === view.card)
    : null;
  const item = held || nextOf(queue, { now, last: view.last || "" });
  const shown = !!view.shown && (!view.card || !!held);
  if (item) tools.asking?.(cardId(item.entry, item.way));
  const page = element("div", "learn-review");
  const top = element("div", "learn-review-top learn-top");
  /* Out to the language's page the reviews were started from (author
     2026-11-25); with everything learned today, straight to the list
     (author 2026-11-27). */
  const list = { ...view, review: false, practice: !!item, shown: false, more: false, last: "", card: "" };
  top.append(peeking(backButton(text.reviewEnd, () => tools.show(list)), tools, list));
  const left = leftToday(queue);
  const right = element("span", "learn-review-right");
  /* The last answer taken back: the card shown again with its answer. */
  if (tools.canUndo?.()) {
    const undo = button(text.undoLast, () => tools.undo(), "undo");
    undo.classList.add("learn-undo");
    nameButton(undo, text.undoLast, text.undoKey);
    right.append(undo);
  }
  if (left) right.append(element("span", "learn-review-left", text.reviewLeft(left)));
  if (item) right.append(answersHelp(text));
  if (right.children.length) top.append(right);
  page.append(top);

  if (!item) {
    const done = element("div", "learn-review-done");
    done.append(element("p", "learn-review-done-title", text.reviewDone));
    const days = daysToNext(memory, language, { now, rules: rulesOf(language) });
    if (days) done.append(element("p", "learn-review-held", text.wordDue(inDays(reader, days))));
    /* Why cards still wait, where a day's share holds them, with the way
       to it; then that sentences are always to be had, said without a
       button of its own (author 2026-12-01). */
    const held = heldLine(queue.held, text);
    if (held) done.append(held);
    if (tools.canPractice?.()) done.append(element("p", "learn-review-held", text.reviewPracticeOn(text.practiceStart)));
    page.append(done);
    return page;
  }

  const { entry, way } = item;
  /* Shown with the meanings in the reader's own language first, where a
     third language holds them (ownMeaningsFirst). */
  const shownCard = ownMeaningsFirst(entry, reader);
  const learned = languageLabel(entry.language, reader);
  const card = element("div", "learn-review-card");
  card.dataset.way = way;
  /* Where the word stands in sight, the window may say it aloud — once a
     card (learn-window.js). */
  if (way === "recognize" || shown) {
    card.dataset.say = cardId(entry, way);
    card.dataset.word = entry.word;
    card.dataset.language = entry.language;
  }
  /* The question: the word, to be understood, or what it means, to be said
     in the language being learned. */
  const ask = element("p", "learn-review-ask", way === "recognize" ? text.reviewAskMeaning : text.reviewAskWord(learned));
  /* The question and the buttons on one line, the buttons on the next
     where the question leaves them no room. */
  const heading = element("div", "learn-review-head");
  heading.append(ask);
  card.append(heading);
  const front = element("div", "learn-review-front");
  if (way === "recognize") {
    front.append(...headword(entry, [speakWord(entry, { text, tools, reader })]));
  } else {
    front.append(...meaningsList(shownCard, meaningList(shownCard.meanings).slice(0, MAX_MEANINGS), reader, "learn-meanings learn-review-meanings"));
  }
  /* Quietly on a line of its own under the question, only until the answer
     is shown: that the card is asked this way for the first time (author
     2026-12-02), and how many meanings the answer holds where there are
     several (author 2026-11-27) — the two in one look. */
  const chips = [];
  if (!shown && isNew(entry.cards?.[way])) chips.push(element("span", "learn-meaning-more learn-review-new", text.reviewFirstTime));
  const senses = shown || way !== "recognize" ? 0 : meaningList(shownCard.meanings).slice(0, MAX_MEANINGS).length;
  if (senses > 1) chips.push(element("span", "learn-meaning-more learn-review-senses", text.reviewSenses(senses)));
  if (chips.length) {
    const line = element("div", "learn-review-senses-line");
    line.append(...chips);
    front.append(line);
  }
  card.append(front);

  /* Beside the question from the start: the way to the word's page and
     the way to correct the card — back here after each. The web search
     and the conjugation are on the word's page (author 2026-11-23). What
     the model adds to a card is asked there, while it is corrected
     (author 2026-11-18). */
  /* The third language's meanings stand with the card's own where those
     are the answer, and with the rest where the word is. */
  const rest = entryBody({ ...shownCard, meanings: [], ...(way === "recognize" ? { third: undefined } : {}) }, text, "", reader, { text, tools, reader });
  const corner = element("div", "learn-actions learn-review-tools");
  corner.append(button(text.openInVocabulary, () =>
    tools.show({ ...view, review: false, word: entry.word, editing: false, fromReview: true }), "vocabulary"));
  /* Corrected in one click, and back here after (author 2026-11-17). */
  corner.append(button(text.wordEdit, () =>
    tools.show({ ...view, review: false, word: entry.word, editing: true, fromReview: true, editFromReview: true }), "edit"));
  heading.append(corner);

  if (!shown) {
    page.append(card);
    const show = keyed(rowButton(text.reviewShow, "open", () =>
      tools.show({ ...view, shown: true, more: false, card: cardId(entry, way) })), text.spaceKey);
    page.append(answerBar([show]));
    return page;
  }

  /* The answer: what was asked for — the meanings, or the word — and the
     notes and examples only on a second space, or the card is a page. */
  const back = element("div", "learn-review-back");
  const meaningsOnly = { ...shownCard, note: "", context: null, examples: [], hook: undefined };
  if (way === "produce") {
    const head = element("div", "learn-entry-head");
    head.append(...headword(entry, [speakWord(entry, { text, tools, reader })]));
    back.append(head);
  } else {
    back.append(...entryBody(meaningsOnly, text, "", reader));
  }
  if (rest.length && view.more) back.append(...rest);
  else if (rest.length) {
    const more = element("button", "learn-review-more");
    more.type = "button";
    more.append(icon("open"), element("span", "", text.reviewMore));
    if (!onPhone()) more.append(element("span", "pill-key", text.spaceKey));
    more.addEventListener("click", () => tools.show({ ...view, more: true }));
    back.append(more);
  }
  card.append(back);
  page.append(card);
  const often = forgottenBox(entry, { text, tools });
  if (often) page.append(often);
  const answer = (grade) => tools.answer(entry, way, grade, { ...view, shown: false, more: false, last: cardId(entry, way), card: "" });
  page.append(answerBar([
    keyed(rowButton(text.reviewWrong, "close", () => answer(GRADES.wrong)), "1"),
    keyed(rowButton(text.reviewHard, "unsure", () => answer(GRADES.hard)), "2"),
    keyed(rowButton(text.reviewRight, "done", () => answer(GRADES.right)), "3"),
  ]));
  return page;
}

/* What the day's shares keep back, with a link to the learning settings
   where they are set — or null where nothing waits. Reviews held say so
   first: they are what a raised share brings back first. */
function heldLine(held, text) {
  if (!held || (!held.due && !held.fresh)) return null;
  const line = element("p", "learn-review-held");
  line.append(...text.reviewHeld(held.due ? "due" : "fresh", settingsLink(text, "learning")));
  return line;
}

/* Draws the window's page. `view` is where the reader is in it: the
   language, the filter, the order, what was typed, the word opened, whether
   its card is being corrected, the reviews and how far into the card shown,
   and the word last taken off; `tools.show(view)` asks for another.
   `rulesOf(code)` is a language's rules for its reviews (settings.js,
   LEARN_RULES) — the way a word is asked unless it says otherwise, the
   day's shares; `autoHide` whether a word that sits leaves the terms. */
export function learnView({ memory, view = {}, text, reader, languages = [], rulesOf = () => ({}), autoHide = true, now = Date.now(), selects = false, cardKey = "" }, tools) {
  const context = { memory, text, reader, languages, rulesOf, auto: autoHide, now, tools, selects, cardKey };
  /* The example sentences of a word's page or a card asked: a word lights
     up its counterpart under the pointer. */
  /* `where` names the page for a word picked in its examples (author
     2026-11-30): the word's page, and a card asked once its answer is
     shown — before, the lookup could give the answer away. */
  const hovered = (page, where = null) => {
    exampleHover(page, { language: view.language, reader, tools, text, where });
    return page;
  };
  if (view.review && view.language) {
    return hovered(reviewView(view, context), view.shown && view.card ? `review:${view.language}:${view.card}` : null);
  }
  const entry = view.word
    ? entriesIn(memory, view.language).find((one) => one.word === view.word)
    : null;
  if (!entry) return withRemovedNote(listView(view, context), view, context);
  return view.editing && hasCard(entry)
    ? editView(entry, view, context)
    : hovered(wordView(entry, view, context), `word:${view.language}:${view.word}`);
}
