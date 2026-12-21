/* The reviews in sentences, drawn (src/practice.js; the round itself is
   practice-round.js): first a page to start from, with the reader's wish
   and the way; then a story a sentence at a time — in the language being
   learned to be understood, or in the reader's to be put into it — its
   words marked, a field for the reader's version and a letter more of a
   word on a click, either way; once the answer is shown, the sentence the
   other way round and each word with its three answers, one to be chosen;
   and at the end the story whole, in the language learned and then in the
   reader's, each word in its answer's colour. Once a sentence's answer is
   shown, and over the whole story, a word lights up its counterpart and
   says what it became, as in the reading window (glance-view.js, with the
   word aligner's links where it answered).

   Nothing here asks the model or writes the memory: `tools.practice`
   does, and the window draws again with what came of it. */

import { languageLabel, withoutArticle, writingDirection } from "../languages/index.js";
import { cardId, daysToNext, leftToday, queueOf } from "../review.js";
import { sharingAMeaning } from "../memory.js";
import { PRACTICE_SENTENCES, PRACTICE_SENTENCES_LEAST, PRACTICE_SENTENCES_MOST, feedbackMarks, hintForm, hintOf, markedParts, storyGlance, storyLength, storyText, yoursMarked } from "../practice.js";
import { spokenWord } from "../card.js";
import { backButton, button, buttonRow, element, nameButton, numberInput, pane, rowButton, sentence, voiceButton } from "./elements.js";
import { answerBar, answersHelp, heldLine, inDays, keyed, listName, namedWord, notThisChips, peeking, todayCounts, topLine } from "./learn-view.js";
import { MARKED, foldButton, pickedArea, pickedHeight } from "./reading-view.js";
import { onPhone } from "../system.js";
import { plainWhy } from "./labels.js";
import { watchSelection } from "./selection.js";
import { drawWords } from "./marking.js";
import { rangesAcross } from "../match/links.js";
import { settingsLink } from "./settings-link.js";

/* A line's practised words as a panel's marks (marking.js), counted on
   from `from`, each in its answer's colour where one is given. No shade of
   a reading's: the hover groups by those (glance-view.js), and the
   underline setting is not theirs. */
function practiceMarks(line, places, grades, from = 0) {
  const marks = [];
  let at = from;
  for (const part of markedParts(line, places)) {
    if (part.mark >= 0) {
      const grade = grades?.[part.mark];
      marks.push({ start: at, end: at + part.text.length, cls: "practice-mark", data: grade ? { grade: String(grade) } : null });
    }
    at += part.text.length;
  }
  return marks;
}

/* A panel's words drawn as a reading draws them (marking.js), and drawn
   again with a picked stretch set apart: framed where it was picked
   (`picked`), lifted off the ground alone where it went. */
function panelWords(box, text, marks) {
  box.practiceDraw = (selection = [], picked = false) => drawWords(box, text, marks, selection, picked);
  box.practiceDraw();
}

/* Words of the language learned picked as in a reading (author
   2026-11-18) — a click takes one, dragging several (selection.js) — only
   once its sentence's answer stands, and in the story at the end: `where`
   is the sentence or the story, `line` the panel's text, `sentenceAt` the
   sentence a place in it belongs to, `reading` its two panels and links
   (storyGlance). Where it went in the reader's language is the word
   aligner's (rangesAcross, as in a reading). Picked again, it is let go. */
function pickable(node, { where, line, sentenceAt, picked, tools, reading = null, other = null }) {
  if (!node || !tools.practice.pick) return;
  node.classList.add("practice-pickable");
  /* Its section folded away, a picked word is marked nowhere, as in a
     reading (author 2026-11-23). */
  const away = tools.practice.folded?.()?.has?.(MARKED);
  if (picked?.where === where && picked.start >= 0 && !away) {
    const range = { start: picked.start, end: picked.end };
    node.practiceDraw?.([range], true);
    const texts = reading?.panels.map((panel) => panel.text) || [];
    if (reading?.links) other?.practiceDraw?.(rangesAcross(reading.links, texts, 0, range, 1));
  }
  watchSelection(node, 0, ({ start, end, dragging }) => {
    if (dragging) {
      node.practiceDraw?.([{ start, end }], true);
      other?.practiceDraw?.();
      return;
    }
    tools.practice.pick({ where, start, end, term: line.slice(start, end), sentence: sentenceAt(start) });
  }, `practice:${where?.position ?? "story"}`);
  /* On a phone a tap on the reader's own side marks it and lights where it
     came from, and picks nothing, as a click there does nothing. */
  if (other) watchSelection(other, 1, null, `practice:${where?.position ?? "story"}:other`);
}

/* What is folded away on the page, and the way to fold, for the reading's
   own fold (reading-view.js). */
function foldsOf(tools, text) {
  const folded = tools.practice.folded?.();
  return { state: { folded: folded instanceof Set ? folded : new Set() }, text, onFold: tools.practice.fold };
}

/* The picked word's area, under what it was picked in: the reading's own
   (pickedArea), with its buttons and its trail along the synonyms (author
   2026-11-18, 2026-11-30); a cross in place of the reading's fold, nothing
   else on these pages folding (author 2026-11-30). */
export function pickedBox(where, language, { text, reader, tools, picked }) {
  if (!picked || picked.where !== where || !tools.practice.rowTools) return null;
  const { lookUp, step, more, example } = tools.practice;
  const area = pickedArea({
    marked: picked.marked,
    status: picked.status,
    title: `${text.marked} · ${languageLabel(language, reader)}`,
    term: picked.term,
    text,
    tools: tools.practice.rowTools(),
    wordLanguage: language,
    sentence: picked.sentence,
    reader,
    onLookUp: lookUp || ((synonym) => tools.practice.pick({ where, start: -1, end: -1, term: synonym, sentence: "" })),
    onMore: more && (({ item }) => more(item)),
    onExample: example && (({ item }) => example(item)),
    onStep: step,
    trail: picked.trail,
    place: picked.place,
    heightBefore: pickedHeight(tools.practice.drawnInto?.()),
  });
  area?.classList.add("practice-picked-area");
  const label = area?.querySelector(".label");
  if (label && tools.practice.letGo) {
    const away = button(text.closeMarked, () => tools.practice.letGo(), "close");
    away.classList.add("fold");
    label.append(away);
  }
  return area;
}

/* A sentence with its words marked: underlined where they are asked,
   framed by the colour of their answer once it is shown. A mark that can be
   clicked gives a letter more of the word's start, written after it. As
   `panel`, its words are a panel's for the hover. */
function sentenceLine(line, places, { language, className = "", grades = null, onMark = null, panel = null }) {
  const node = element("p", `practice-sentence${className ? ` ${className}` : ""}`);
  node.dir = writingDirection(language);
  node.lang = language;
  if (panel !== null) {
    node.dataset.panel = String(panel);
    panelWords(node, line, practiceMarks(line, places, grades));
    return node;
  }
  for (const part of markedParts(line, places)) {
    if (part.mark < 0) {
      node.append(part.text);
      continue;
    }
    /* A span even where it can be pressed: a button stands in the line as
       a box of its own, and its line fell lower than a reading's. */
    const mark = element("span", "mark practice-mark", part.text);
    if (grades?.[part.mark]) mark.dataset.grade = String(grades[part.mark]);
    if (onMark) {
      mark.setAttribute("role", "button");
      mark.tabIndex = 0;
      mark.addEventListener("click", () => onMark(part.mark));
      mark.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onMark(part.mark);
      });
    }
    node.append(mark);
  }
  return node;
}

const said = (line, language, { text, tools, reader }) => voiceButton(text.speak, line, language, tools, reader);

/* Where the way out leads (learn-page.js, `practice.end`): out of a round
   to the language's page, out of that page to the list. */
const listOf = (view) => ({ ...view, practice: false, review: false, word: "" });
const pageOf = (view) => ({ ...view, practice: true, review: false, word: "" });

/* Written, for each practised word, the other words sharing a meaning
   with it (sharingAMeaning); understood, none. */
const sharedMeanings = (task, { memory, reader }) => (task.words || []).map((one, index) =>
  (task.way === "recognize" || !memory || !task.items?.[index] ? [] : sharingAMeaning(memory, task.items[index].entry, reader)));

/* The way out, what can be taken back, and where the story stands. */
function topBar(view, context) {
  const { text, tools } = context;
  const top = element("div", "learn-review-top learn-top");
  /* Always to the language's page, as out of the reviews (author
     2026-12-02): both ways stand there, and sentences can always be
     practised. On the story's last page nothing is left to end: the way
     out is the sheet's plain one (author 2026-12-01). */
  top.append(peeking(backButton(context.done ? text.sheetBack : text.practiceEnd, () => tools.practice.end()), tools, pageOf(view)));
  const right = element("span", "learn-review-right");
  if (tools.canUndo?.()) {
    const undo = button(text.undoLast, () => tools.undo(), "undo");
    undo.classList.add("learn-undo");
    nameButton(undo, text.undoLast, text.undoKey);
    right.append(undo);
  }
  const task = context.task;
  if (task?.story?.tasks?.length > 1) {
    right.append(element("span", "learn-review-left", text.practiceSentenceOf(task.story.tasks.indexOf(task) + 1, task.story.tasks.length)));
  }
  /* The sign's line in the question mark only while the sentence shows it. */
  if (!context.done) right.append(answersHelp(text, true, { sharing: !!task && !task.shown && sharedMeanings(task, context).some((one) => one.length) }));
  if (right.children.length) top.append(right);
  return top;
}

/* A language's page (author 2026-11-25): where its line in the vocabulary
   and its line in the menu bar lead. Its name and today's counts, then the
   two ways in as equals, each in a box of its own: the cards one after
   another, and a story — with the reader's wish for it and how many
   sentences. Which way each sentence is asked the round decides from the
   cards due (author 2026-11-18: no choice of direction). Compact enough
   for a phone's screen without scrolling. */
function startPage(view, { memory, text, reader, rulesOf, now, tools }) {
  const language = view.language;
  const rules = rulesOf(language);
  const queue = queueOf(memory, language, { now, rules });
  const page = element("div", "learn-review practice-start");
  page.append(topLine(peeking(backButton(listName(text, tools), () => tools.practice.end()), tools, listOf(view))));
  page.append(element("h2", "learn-ways-title", languageLabel(language, reader)));
  page.append(todayCounts(queue, rules, text, { lead: true }));
  const ways = element("div", "learn-ways");
  page.append(ways);

  /* The cards: greyed where none is left today or the reviews are off,
     and said so in place of what they are — off, with the setting that
     switched them off (author 2026-11-25). */
  const off = rules.reviewsPerDay === 0;
  const left = !off && leftToday(queue);
  const cards = element("section", "learn-way");
  cards.append(element("h3", "learn-way-name", text.reviewStart),
    element("p", "learn-way-lead", off ? text.reviewsOffWhy : left ? text.reviewLead : text.reviewDone));
  /* Done only because a day's share holds the rest: said, with the way to
     it, as the reviews' own end says it. */
  const held = !off && !left ? heldLine(queue.held, text) : null;
  if (held) cards.append(held);
  const review = rowButton(text.reviewStart, "review", () =>
    tools.show({ ...view, practice: false, word: "", editing: false, review: true, shown: false, more: false, last: "", card: "" }));
  review.disabled = !left;
  cards.append(buttonRow([review], "learn-way-go"));
  ways.append(cards);

  /* The story: always to be had where a model is set up (author
     2026-11-23); without one, greyed and said why. */
  const model = !!tools.canPractice?.();
  const story = element("section", "learn-way");
  story.append(element("h3", "learn-way-name", text.practiceStart),
    sentence("p", "learn-way-lead", model ? text.practiceLead : tools.modelDeclined?.() ? text.modelDeclined : text.practiceNoModel(settingsLink(text, "model"))));
  /* The wish as a field with its hint under it, whole at any width. */
  const wish = element("input", "practice-wish");
  wish.type = "text";
  wish.setAttribute("aria-label", text.practiceWish);
  wish.value = tools.practice.wishOf(language);
  wish.spellcheck = false;
  wish.disabled = !model;
  showIdeas(wish, text.practiceIdeas);
  const field = element("label", "learn-way-field");
  field.append(element("span", "name", text.practiceWish), wish);
  story.append(field);
  /* How long the story is, as the reader last set it (author 2026-11-18):
     a number field on a computer, a minus and a plus on a phone, with no
     keyboard (author 2026-11-25); under it how far the words ready reach,
     said only where they do not fill it (author 2026-11-23). */
  const length = element("div", "learn-way-count");
  const counted = sentenceCount(tools.practice.mostOf?.(language) || PRACTICE_SENTENCES, { text, disabled: !model });
  length.append(element("span", "name", text.practiceMost), counted.node);
  story.append(length);
  const reach = element("p", "learn-way-hint practice-reach");
  story.append(reach);
  const fills = storyLength(leftToday(queue), PRACTICE_SENTENCES_MOST);
  const sayReach = () => {
    const wanted = counted.value();
    const said = !model || !Number.isFinite(wanted) || fills >= wanted ? "" : fills ? text.practiceReadyFor(fills) : text.practiceNoneReady;
    reach.textContent = said;
    reach.hidden = !said;
  };
  sayReach();
  counted.onChange(sayReach);
  /* Kept as typed and set, for the page drawn again (author 2026-11-27:
     an area left and come back to stands as it was). */
  counted.onChange(() => tools.practice.drafted?.(language, { most: counted.value() }));
  wish.addEventListener("input", () => tools.practice.drafted?.(language, { wish: wish.value }));
  const go = () => {
    const count = counted.value();
    tools.practice.go(wish.value, Number.isFinite(count)
      ? Math.min(PRACTICE_SENTENCES_MOST, Math.max(PRACTICE_SENTENCES_LEAST, count))
      : tools.practice.mostOf?.(language) || PRACTICE_SENTENCES);
  };
  /* The return key in the wish starts the story on a computer; on a phone
     it is the keyboard's own key to put it away (author 2026-11-18). */
  wish.enterKeyHint = onPhone() ? "done" : "go";
  wish.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    if (onPhone()) wish.blur();
    else if (model) go();
  });
  const start = rowButton(text.practiceStart, "story", go);
  start.disabled = !model;
  story.append(buttonRow([start], "learn-way-go"));
  if (!model) story.classList.add("learn-way-off");
  ways.append(story);
  return page;
}

/* An idea for the wish in its empty field, pale enough that nobody takes
   it for something typed, and gone as the field is clicked (author
   2026-11-27): one chosen by chance as the page is opened, kept while it
   stays open — drawn again, the page still holds the last field. An idea
   is never taken as the wish. */
let idea = -1;
let lastWish = null;
function showIdeas(wish, ideas) {
  if (!Array.isArray(ideas) || !ideas.length) return;
  if (idea < 0 || !lastWish?.isConnected) idea = Math.floor(Math.random() * ideas.length);
  lastWish = wish;
  wish.placeholder = ideas[idea % ideas.length];
}

/* How many sentences: the shared number field on a computer; on a phone
   the number between a minus and a plus, which never brings up the
   keyboard (author 2026-11-25). `value()` reads it, `onChange` hears it. */
function sentenceCount(start, { text, disabled }) {
  const clamp = (number) => Math.min(PRACTICE_SENTENCES_MOST, Math.max(PRACTICE_SENTENCES_LEAST, number));
  if (!onPhone()) {
    const most = numberInput(start, { min: PRACTICE_SENTENCES_LEAST, max: PRACTICE_SENTENCES_MOST });
    most.classList.add("practice-most");
    most.setAttribute("aria-label", text.practiceMost);
    most.disabled = disabled;
    /* An emptied field is no number: the length kept stands. */
    return { node: most, value: () => (String(most.value).trim() ? Math.round(Number(most.value)) : NaN), onChange: (heard) => most.addEventListener("input", heard) };
  }
  let value = clamp(start);
  const heard = [];
  const node = element("span", "practice-stepper");
  const shown = element("span", "practice-stepper-value", String(value));
  shown.setAttribute("aria-live", "polite");
  const limits = () => {
    fewer.disabled = disabled || value <= PRACTICE_SENTENCES_LEAST;
    more.disabled = disabled || value >= PRACTICE_SENTENCES_MOST;
  };
  const step = (by, label, symbol) => {
    const one = button(label, () => {
      value = clamp(value + by);
      shown.textContent = String(value);
      limits();
      for (const each of heard) each();
    }, symbol);
    one.classList.add("practice-step");
    return one;
  };
  const fewer = step(-1, text.practiceFewer, "minus");
  const more = step(1, text.practiceMore, "add");
  limits();
  const steps = element("span", "practice-stepper-buttons");
  steps.append(fewer, more);
  node.append(shown, steps);
  return { node, value: () => value, onChange: (one) => heard.push(one) };
}

/* A word of the sentence on two lines: the word, its meaning, the voice
   and the ways to it in the vocabulary; under them its three answers, one to
   be chosen — none chosen for the reader where they wrote nothing (author
   2026-11-17) — and what they mean, as in the reviews. A word whose start
   was given away is left to the reader too: the hint's line says what to
   choose. */
function wordAnswers(item, word, task, index, { text, tools, reader }) {
  const row = element("div", "practice-word");
  row.dataset.grade = String(task.grades[index] || 0);
  const head = element("div", "practice-word-head");
  /* Every meaning, with commas, beside the word or on lines under it. */
  const named = namedWord(item.entry.word, item.entry.language,
                          String(word.meaning || "").split(";").map((one) => one.trim()).filter(Boolean));
  const ways = element("span", "learn-actions practice-word-tools");
  const voice = voiceButton(text.speak, spokenWord(item.entry.word), item.entry.language, tools, reader);
  if (voice) ways.append(voice);
  if (tools.practice.open) ways.append(button(text.openInVocabulary, () => tools.practice.open(item.entry), "vocabulary"));
  head.append(named, ways);
  const choices = [[1, text.reviewWrong, "close"], [2, text.reviewHard, "unsure"], [3, text.reviewRight, "done"]].map(([grade, label, symbol]) => {
    const choice = rowButton(label, symbol, () => tools.practice.set(index, grade));
    choice.classList.add("practice-choice");
    choice.dataset.grade = String(grade);
    choice.setAttribute("aria-pressed", String(task.grades[index] === grade));
    return choice;
  });
  const answers = element("div", "practice-word-answers");
  answers.append(buttonRow(choices, "learn-review-answers practice-answers"));
  row.append(head, answers);
  return row;
}

/* The story so far, small over the sentence asked, so that the reader can
   follow it (author 2026-11-27): the sentences before, in the language of
   the one asked now — the side shown before an answer, so that it gives
   none of this one's away. Only its last lines are in sight. */
function storySoFar(task, language, recognize) {
  const before = task.story?.sentences?.slice(0, task.position) || [];
  if (!before.length) return null;
  const node = element("div", "practice-so-far");
  const line = element("p", "", before.map((one) => (recognize ? one.sentence : one.translation)).join(" "));
  line.lang = language;
  line.dir = writingDirection(language);
  node.append(line);
  globalThis.requestAnimationFrame?.(() => node.classList.toggle("practice-so-far-cut", node.scrollHeight > node.clientHeight + 1));
  return node;
}

function taskPage(view, context, task) {
  const { text, reader, tools } = context;
  const language = view.language;
  const page = element("div", "learn-review practice");
  page.append(topBar(view, { ...context, task }));
  /* Over a story's first sentence. */
  const plain = task.position === 0 ? plainNotice(task.story, text) : null;
  if (plain) page.append(plain);
  const card = element("div", "learn-review-card practice-card");
  page.append(card);

  if (task.status === "writing") {
    card.append(element("p", "practice-waiting learn-waiting", text.practiceWriting));
    const show = keyed(rowButton(text.practiceShow, "open", () => {}), "↩");
    show.disabled = true;
    page.append(answerBar([show]));
    return page;
  }
  if (task.status === "failed") {
    card.append(element("p", "learn-fault practice-fault", task.fault ? tools.faultText(task.fault) : text.practiceNone));
    const again = rowButton(text.tryAgain, "undo", () => tools.practice.retry());
    again.dataset.primary = "true";
    /* As cards only where a card is ready. */
    const { memory, now, rulesOf } = context;
    const ready = !memory || leftToday(queueOf(memory, language, { now, rules: rulesOf(language) })) > 0;
    page.append(answerBar([again, ...(ready ? [rowButton(text.practiceAsCards, "review", () => tools.practice.asCards())] : [])]));
    return page;
  }

  const recognize = task.way === "recognize";
  const told = storySoFar(task, recognize ? language : reader, recognize);
  if (told) page.insertBefore(told, card);
  /* No line asking what to do: the sentence and the field say it (author
     2026-11-27). */
  /* What the reader is to write, and so what a hint gives away: the
     word's form in the sentence, or its rendering in the translation —
     from the word, not its article: the article is part of what is asked. */
  const [to, given, own] = recognize ? [reader, (one) => one.counterpart, (one) => one.meaning] : [language, (one) => one.form, (one) => one.word];
  const forms = task.words.map((one) => hintForm(withoutArticle(to, given(one)), to, withoutArticle(to, String(own(one) || "").split(/[;\n]/)[0])));
  /* Once the answer is shown, both sides are a reading's two panels for
     the hover: the sentence learned the first, its translation the second.
     Not before — it would give the answer away. */
  const both = task.shown;
  let taskReading = null;
  if (both) {
    const links = task.story?.sentences?.[task.position]?.links || null;
    /* Lit up together, but no sign over a word: under a sentence being
       answered it made the page restless (author 2026-11-17). */
    taskReading = storyGlance([{ sentence: task.sentence, translation: task.translation, links }], [language, reader]);
    tools.pageReading?.(taskReading, { signs: false });
  }
  /* The sentence in the language learned and its translation, each with
     where the practised words stand in it: the one asked first is shown,
     the other is the answer. */
  const learnedSide = { line: task.sentence, places: task.words.map((one) => one.at), language, panel: 0 };
  const ownSide = { line: task.translation, places: task.words.map((one) => one.meant), language: reader, panel: 1 };
  const [shownSide, solutionSide] = recognize ? [learnedSide, ownSide] : [ownSide, learnedSide];
  const front = element("div", "practice-front");
  front.append(sentenceLine(shownSide.line, shownSide.places, {
    language: shownSide.language, grades: task.shown ? task.grades : null,
    onMark: task.shown ? null : (index) => tools.practice.hint(index), panel: both ? shownSide.panel : null,
  }));
  if (recognize) {
    const voice = said(task.sentence, language, context);
    if (voice) front.append(voice);
  }
  card.append(front);


  if (!task.shown) {
    /* The starts given away, in a row of their own under the sentence, in
       the order of its words: the sentence stays as it is (author
       2026-11-17). */
    const given = task.words.map((one, index) => index).filter((index) => task.hints[index] > 0);
    /* Written, the other words sharing a meaning with a practised one,
       after the sign for "not this one", as the reviews name them (author
       2026-12-14). */
    const sharing = sharedMeanings(task, context);
    const markedWord = (index) => {
      const at = shownSide.places[index];
      const marked = element("span", "practice-hint-word", at ? shownSide.line.slice(at[0], at[1]) : task.words[index].word);
      marked.lang = shownSide.language;
      return marked;
    };
    /* Each the word marked, then the start of what is to be written:
       "pueblo → D…"; or the words it is not: "Zuhause ≠ la casa". Once a
       start stands, the line saying how is not needed. */
    const chips = [];
    task.words.forEach((one, index) => {
      if (given.includes(index)) {
        const chip = element("span", "practice-hint");
        const start = element("span", "practice-hint-start", hintOf(forms[index], task.hints[index]));
        start.lang = to;
        chip.append(markedWord(index), " → ", start);
        chips.push(chip);
      }
      if (sharing[index].length) {
        chips.push(...notThisChips(text, "practice-hint practice-hint-other", sharing[index],
          { before: () => [markedWord(index)], othersClass: "practice-hint-start", lang: to }));
      }
    });
    if (!given.length && task.words.length) card.append(element("p", "practice-help practice-hint-line", text.practiceHintLine));
    if (chips.length) {
      const row = element("p", "practice-hints");
      row.append(...chips);
      card.append(row);
    }
    const typed = element("textarea", "practice-input");
    typed.rows = 2;
    typed.lang = to;
    typed.dir = writingDirection(to);
    typed.placeholder = text.practiceTypeHere;
    typed.setAttribute("aria-label", text.practiceTypeHere);
    /* Written in the language learned, what the reader writes is the
       test: no word finished or corrected for them by the system (author
       2026-11-18, macOS's inline predictions). Put into their own, the test
       is understanding, and the system may help them type (author
       2026-11-29). */
    typed.spellcheck = recognize;
    typed.setAttribute("writingsuggestions", String(recognize));
    typed.setAttribute("autocorrect", recognize ? "on" : "off");
    typed.setAttribute("autocomplete", "off");
    typed.value = task.typed;
    typed.addEventListener("input", () => tools.practice.typed(typed.value));
    card.append(typed);
    setTimeout(() => { if (typed.isConnected && !typed.value) typed.focus(); }, 0);
    const show = keyed(rowButton(text.practiceShow, "open", () => tools.practice.reveal()), "↩");
    show.dataset.primary = "true";
    page.append(answerBar([show]));
    return page;
  }

  /* The answer: the reader's own version where they wrote one, the
     sentence the other way round. */
  const back = element("div", "learn-review-back practice-back");
  if (task.typed.trim()) {
    /* Feedback on it on a button at the end of its caption's line (author
       2026-12-01: the version as wide as the solution), asked for and never
       by itself; under it once it came. */
    const caption = element("div", "practice-caption-row");
    caption.append(element("p", "practice-caption", text.practiceYours));
    const ask = feedbackButton(task, context);
    if (ask) caption.append(ask);
    back.append(caption);
    /* Its practised words underlined as in the solution, in their
       answer's colour; once there is feedback, the words it corrects waved
       in the colour of a word not known. */
    const typed = task.typed.trim();
    const yours = element("p", "practice-sentence practice-yours");
    yours.dir = writingDirection(to);
    yours.lang = to;
    const places = yoursMarked(typed, { words: task.words, way: task.way });
    const corrected = task.feedback?.length ? feedbackMarks(typed, task.feedback, places) : [];
    for (const part of markedParts(typed, [...places, ...corrected])) {
      if (part.mark < 0) yours.append(part.text);
      else if (part.mark >= places.length) yours.append(element("span", "practice-wrong", part.text));
      else {
        const mark = element("span", "mark practice-mark", part.text);
        if (task.grades[part.mark]) mark.dataset.grade = String(task.grades[part.mark]);
        yours.append(mark);
      }
    }
    back.append(yours);
    const feedback = feedbackLines(task, context);
    if (feedback) back.append(feedback);
  }
  back.append(element("p", "practice-caption", recognize ? text.practiceTranslation : text.practiceSolution));
  const solution = element("div", "practice-front");
  solution.append(sentenceLine(solutionSide.line, solutionSide.places, {
    language: solutionSide.language, className: "practice-other", grades: task.grades, panel: solutionSide.panel,
  }));
  if (!recognize) {
    const voice = said(task.sentence, language, context);
    if (voice) solution.append(voice);
  }
  back.append(solution);
  /* While the answer is checked, nothing is said: the answers come chosen
     once it is (author 2026-11-27). */
  if (task.judging && typeof task.judging === "object") back.append(element("p", "practice-note learn-fault", tools.faultText(task.judging)));
  card.append(back);
  pickable(card.querySelector(".words[data-panel=\"0\"]"), {
    where: task, line: task.sentence, sentenceAt: () => task.sentence, picked: context.picked, tools,
    reading: taskReading, other: card.querySelector(".words[data-panel=\"1\"]"),
  });
  const area = pickedBox(task, language, context);
  if (area) page.append(area);

  /* A sentence of none of the reader's words has nothing to answer but
     itself. */
  if (task.items.length) {
    const words = element("div", "practice-words");
    const heading = element("div", "label practice-grades-label");
    heading.append(element("span", "name", text.practiceGradesLine(task.items.length)));
    words.append(heading);
    task.items.forEach((item, index) => words.append(wordAnswers(item, task.words[index] || {}, task, index, context)));
    page.append(words);
  }
  const next = keyed(rowButton(text.practiceNext, "next", () => tools.practice.answer()), text.spaceKey);
  next.dataset.primary = "true";
  next.disabled = task.grades.some((grade) => !grade);
  page.append(answerBar([next]));
  return page;
}

/* The button for feedback on the reader's version, at the end of the line
   naming it: gone once the feedback stands; while it comes, it stays and
   does nothing, as the example's button does (reading-view.js). */
function feedbackButton(task, { text, tools }) {
  if (!tools.practice?.feedback || task.feedback) return null;
  const working = task.feedbackStatus === "working";
  const node = button(text.practiceFeedback, () => { if (!working) tools.practice.feedback(); }, "feedback");
  if (working) node.setAttribute("aria-busy", "true");
  return node;
}

/* The feedback under the reader's version, a point to a line; while it
   comes, a line saying so; what went wrong, in the one shape. */
function feedbackLines(task, { text, tools }) {
  const box = element("div", "practice-feedback");
  if (task.feedback?.length) {
    for (const line of task.feedback) box.append(element("p", "practice-feedback-line", line));
    /* Written without thinking after all: said, as under a longer
       explanation. */
    if (task.feedbackPlain) box.append(element("p", "practice-help practice-plain", text.practiceFeedbackPlain(plainWhy(text, task.feedbackPlain))));
  } else if (task.feedbackStatus === "working") {
    box.append(element("p", "practice-feedback-line muted", text.practiceFeedbackWorking));
  } else if (task.feedbackStatus && typeof task.feedbackStatus === "object") {
    box.append(element("p", "practice-feedback-line learn-fault", tools.faultText(task.feedbackStatus)));
  } else return null;
  return box;
}

/* The story told: whole in the language learned, then whole in the
   reader's, under their names as a reading's panels are, each word in its
   answer's colour and the hover over both; then what is left today and why,
   and the ways on — another story where enough is left for one, or the
   cards (author 2026-11-17: a story is finished before another is
   offered). */
function donePage(view, context, stories) {
  const { memory, text, reader, now, rulesOf, tools } = context;
  const language = view.language;
  const page = element("div", "learn-review practice practice-end");
  page.append(topBar(view, { ...context, done: true }));
  const story = [...stories].reverse().find((one) => one.tasks?.some((task) => task.answered));
  if (story) {
    const plain = plainNotice(story, text);
    if (plain) page.append(plain);
    const tale = element("section", "practice-story");
    const head = element("div", "practice-story-head");
    head.append(element("h2", "learn-heading", text.practiceStory));
    tale.append(head);
    const gradesOf = (one, at) => {
      const task = story.tasks.find((each) => each.position === at);
      return task?.answered ? gradesInStory(task, one) : null;
    };
    const panel = (index, code, lines, places) => {
      const section = pane({ title: languageLabel(code, reader) || code });
      section.classList.add("practice-panel-pane");
      const label = section.querySelector(".label");
      label.classList.add("practice-panel-label");
      const voice = index === 0 ? said(story.sentences.map((one) => one.sentence).join(" "), code, context) : null;
      if (voice) label.append(voice);
      const box = section.querySelector(".box");
      box.classList.add("practice-panel");
      box.dataset.panel = String(index);
      box.dir = writingDirection(code);
      box.lang = code;
      const { text: whole, starts } = storyText(lines);
      panelWords(box, whole, lines.flatMap((line, at) => practiceMarks(line, places(at), gradesOf(story.sentences[at], at), starts[at])));
      tale.append(section);
      /* The reader's own language folds away as in a reading (author
         2026-11-18): the story is to be read in the language learned. */
      if (index === 1) foldButton(section, "story:own", foldsOf(tools, text));
      return box;
    };
    const learned = story.sentences.map((one) => one.sentence);
    const own = panel(0, language, learned, (at) => story.sentences[at].words.map((word) => word.at));
    const other = panel(1, reader, story.sentences.map((one) => one.translation), (at) => story.sentences[at].words.map((word) => word.meant));
    const reading = storyGlance(story.sentences, [language, reader]);
    tools.pageReading?.(reading);
    const { text: whole, starts } = storyText(learned);
    pickable(own, { where: story, line: whole, picked: context.picked, tools, reading, other,
      sentenceAt: (at) => learned[starts.filter((start) => start <= at).length - 1] || "" });
    page.append(tale);
    /* The picked word's area right under the language learned, where it
       was picked, not under the reader's own (author 2026-11-27). */
    const area = pickedBox(story, language, context);
    if (area) own.closest(".practice-panel-pane").after(area);
  }
  /* What is left today: the cards the story found no place for, and those
     its answers bring back — said in a sentence, the ways on below it. */
  const queue = queueOf(memory, language, { now, rules: rulesOf(language) });
  const open = [...queue.learning, ...queue.due, ...queue.fresh].map((item) => cardId(item.entry, item.way));
  /* Asked in the story; given to it but placed nowhere; never given to it
     (more than a story holds). */
  const placed = new Set(story ? story.tasks.flatMap((task) => task.ids || []) : []);
  const offered = new Set(story?.ids || []);
  const again = open.filter((id) => placed.has(id)).length;
  const unused = open.filter((id) => !placed.has(id) && offered.has(id)).length;
  const more = open.length - again - unused;
  const another = tools.canPractice?.() !== false;
  /* What is left stands at the window's foot, over the ways on (author
     2026-11-18); nothing left is said where the page says it otherwise. */
  if (!open.length) {
    const done = element("div", "learn-review-done practice-rest");
    done.append(element("p", "learn-review-done-title", text.reviewDone));
    const days = daysToNext(memory, language, { now, rules: rulesOf(language) });
    if (days) done.append(element("p", "learn-review-held", text.wordDue(inDays(reader, days))));
    page.append(done);
  }
  const ways = [];
  if (another) {
    const next = rowButton(text.practiceAnother, "story", () => tools.practice.another());
    next.dataset.primary = "true";
    ways.push(next);
  }
  if (open.length) ways.push(rowButton(text.practiceAsCards, "review", () => tools.practice.asCards()));
  if (ways.length) {
    const bar = answerBar(ways);
    bar.classList.add("practice-end-bar");
    /* Nothing left today: the line above says so, and there is nothing to practise as cards. */
    if (open.length) bar.prepend(element("p", "practice-rest-line", text.practiceRest(unused, again, more, another)));
    page.append(bar);
  }
  return page;
}

/* Said where a story was written without thinking after all (author
   2026-11-29): its quality may suffer, and the reader can tell someone. */
function plainNotice(story, text) {
  const why = story?.plain;
  if (!why) return null;
  return element("p", "practice-help practice-plain", text.practicePlain(plainWhy(text, why)));
}

/* A sentence's answers in the order its words came back from the model:
   the task holds them in the order of the sentence shown. */
function gradesInStory(task, one) {
  if (!task.words) return task.grades;
  return one.words.map((word) => task.grades[task.words.indexOf(word)] || 0);
}

/* Draws the reviews in sentences. `practice` is the round's state
   (practice-round.js), null before it started. */
export function practiceView({ memory, view, text, reader, rulesOf = () => ({}), now = Date.now(), practice = null, picked = null }, tools) {
  const context = { memory, text, reader, rulesOf, now, tools, picked };
  /* No hover unless a page below says what it is over. */
  tools.pageReading?.(null);
  if (!practice) return startPage(view, context);
  if (!practice.task) return donePage(view, context, practice.stories || []);
  return taskPage(view, context, practice.task);
}
