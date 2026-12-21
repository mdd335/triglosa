/* Drawing one reading: the panels, the verbs, the terms, the picked word.

   Called again for every piece that arrives, so it has to be cheap to run and
   must not lose a selection the reader made.

   Every section is a heading line with a box under it, and the order follows
   the original: the original text, the translations, then the picked word,
   verbs and terms. */

import { differsFromLookup, fragmentsForPanel, wholeText, fragmentsForSentence, selectionForPanel } from "../highlights.js";
import { explanationsAvailable, showsSection } from "../settings.js";
import { entryCard, markedCard, readingCard, termCard, verbCard } from "../card.js";
import { bareInfinitive, citationForm, languageLabel, languagePack, writingDirection } from "../languages/index.js";
import { addChoice, languageChoice, targetChoice } from "./language-choice.js";
import { canAddPanel, changeablePanels } from "../panels.js";
import { creditLine, faultText, labels, plainWhy } from "./labels.js";
import { actions, button, buttonRow, buttonsMenu, canVoice, closeRowMenu, element, lockedNote, menuOn, nameButton, pane, reportOn, rowButton, rowMenu, voiceButton } from "./elements.js";
import { GRADES } from "../schedule.js";
import { icon } from "./icons.js";
import { collectMarks, drawWords, markLine, markPanel, markGroups } from "./marking.js";
import { nameTouchPick, watchSelection, writeOnBlank } from "./selection.js";
import { roomForExample } from "../examples.js";
import { namedWord, showMeanings } from "./learn-view.js";
import { onPhone } from "../system.js";
import { gapRanges } from "../gap.js";
import { folded } from "../memory.js";
import { settingsLink } from "./settings-link.js";

/* An abbreviation is drawn like a verb form: word, arrow, then the expansion,
   with the caveat greyed out in between and the translation behind it.
   Without an expansion there is nothing to draw, and the ordinary equivalent
   stands instead. */
function showAbbreviation(main, abbreviation) {
  if (!abbreviation || !abbreviation.expansion) return false;
  main.append(element("span", "arrow", "→"));
  if (abbreviation.caveat) main.append(element("span", "arrow", abbreviation.caveat));
  main.append(element("span", "base", abbreviation.expansion));
  if (abbreviation.translation) {
    main.append(element("span", "equivalent", abbreviation.translation));
  }
  return true;
}

/* A verb's base form after an arrow, unless the form in the text already is
   it: "gehen → gehen" says nothing twice. A form compared by its letters,
   in either face of the base form — "go" and "to go" alike. */
function showBase(head, language, form, infinitive) {
  if (!infinitive) return;
  const bare = (value) => String(value || "").trim().toLocaleLowerCase();
  const base = citationForm(language, infinitive);
  if ([base, bareInfinitive(language, infinitive)].some((face) => bare(face) === bare(form))) return;
  head.append(element("span", "arrow", "→"));
  head.append(element("span", "base", base));
}

/* The italic equivalent beside a term, where it says something the term does
   not. A proper name, a product, a number are their own translation — "1978",
   "Terminal-Bench v2" — and repeating them in italics beside themselves reads
   as if the two were different words. */
function showEquivalent(head, terms, meaning) {
  const bare = (value) => String(value || "").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
  if (!meaning) return;
  if ([].concat(terms).some((term) => term && bare(term) === bare(meaning))) return;
  head.append(element("span", "equivalent", meaning));
}

/* A row's word with the line it has in the texts. The line lies on a span
   inside the word, not on the word: the word is an item of the first
   line's flex box, a block, and a block wrapped onto two lines took its
   line under its whole width at the foot (author 2026-12-09); inline, each
   line of the word has its own. */
function markedTerm(shade, words) {
  const term = element("span", "term");
  term.append(element("span", "mark " + shade, words));
  return term;
}

/* A row has two parts, and they answer to different widths. `head` is the
   first line — the form, its base, the equivalent, the grammar — and it is
   the only part that keeps clear of the buttons. Everything under it, the
   explanations and the examples, goes into `main` and runs the full width of
   the panel: the buttons are one line tall, and a column of white kept free
   beside eight lines of explanation costs a fifth of the sheet. */
function newRow(shade) {
  const line = element("div", "row");
  /* What the hover in the text hangs on. */
  if (shade) line.dataset.hl = shade;
  const main = element("div", "row-main");
  const head = element("div", "row-head");
  main.append(head);
  line.append(main);
  return { line, main, head };
}

/* The buttons of one row. They are squares of one size, so they sit side by
   side whatever the row holds — a verb with an explanation under it and a
   one-line dictionary entry take the same rail.

   They lie over the row rather than in it, so only the first line has to
   make room. How much room is arithmetic rather than a measurement: as many
   squares as there are buttons, with the gap between them. */
const BUTTON = 24;
const BUTTON_GAP = 4;
function actionsWidth(count) {
  return `${count * BUTTON + (count - 1) * BUTTON_GAP}px`;
}

function rowActions(line, buttons, menu = null) {
  const box = element("div", "row-actions");
  const all = buttons.filter(Boolean);
  /* A word hidden from the terms: its row steps back, and its marks with it. */
  const hidden = all.find((node) => node.dataset.icon === "hide" && node.getAttribute("aria-pressed") === "true");
  if (hidden) line.classList.add("hidden-term");
  if (menu && onPhone()) {
    box.append(...phoneRowActions(all, hidden, menu));
    line.classList.add("with-menu");
  } else {
    box.append(...all);
  }
  if (!box.children.length) return;
  line.style.setProperty("--actions", actionsWidth(box.children.length));
  line.append(box);
}

/* On a phone a row's first line holds one button and three dots, spaced
   as a dictionary entry's (author 2026-12-09): its card, which also says
   whether the word is kept — or, for a word hidden from the terms, its
   pressed eye, as on a computer only the eye says so. Everything else is
   behind the dots, in this order: saying it aloud, what is asked of the
   model, what opens the browser, the card and the eye. */
const MENU_ORDER = ["speak", "more", "example", "conjugation", "search", "card", "vocabulary", "hide"];
function phoneRowActions(all, hidden, { text, title }) {
  const kept = hidden || all.find((node) => node.dataset.icon === "card" || node.dataset.icon === "vocabulary");
  const shown = kept ? [kept] : [];
  const rest = all.filter((node) => !shown.includes(node))
    .sort((a, b) => MENU_ORDER.indexOf(a.dataset.icon) - MENU_ORDER.indexOf(b.dataset.icon));
  if (!rest.length) return shown;
  return [...shown, buttonsMenu(text.rowMenu, title, rest, text.exampleWorking)];
}

/* Putting a translation into whichever program is in front once the window
   is out of the way — where there is a selection there, it is replaced. Not
   offered outside the app, where there is no other program to reach. The
   window hides itself on the way — see app.js. */
function insertButton(tools, text, value) {
  if (!tools.insert || !value) return null;
  return button(text.insert, (node) =>
    reportOn(node, () => tools.insert(value), text.inserted), "insert");
}

/* The examples a row holds — asked for in the reading, and checked there —
   go onto its card as they stand. */
export function withRowExamples(card, holder) {
  const examples = (holder?.examples || []).filter((one) => one?.sentence)
    .map((one) => ({ text: one.sentence, translation: one.translation || "" }));
  return examples.length && card ? { ...card, examples } : card;
}

/* The way from a row to a flashcard. It opens the card rather than filing it
   anywhere: what the three fields say is worth seeing and correcting before
   it becomes a card, and it is worth having whether or not anything is
   installed to receive it.

   Not offered where the word is already in the reader's own language —
   nobody learns vocabulary they are reading the explanation in. Which
   language decides is the word's, not the text's. */
function cardButton(tools, text, wordLanguage, build, words = [], holder = null, hidden = false, kind = "", ask = READ) {
  if (!tools.card || !tools.cardFor(wordLanguage)) return null;
  /* A word with its card on the reader's list says so: the button pressed
     and in sight, and what it opens is the word in the vocabulary — but
     where the word is hidden from the terms, only its eye says so (author
     2026-11-23), and this one waits for the pointer as before. */
  /* With the class the reading named them, where it did: "el medio" is no
     form of "medio / media" kept (author 2026-12-06). */
  const carded = !!tools.words?.carded?.(wordLanguage, words, kind);
  /* The words it was asked about go along: what the button says, the
     press does (author 2026-11-25). */
  const by = { language: wordLanguage, words, ...(kind ? { kind } : {}) };
  const open = () => tools.card(withRowExamples(build(), holder), by);
  /* A word with a card: the button a menu, the same for every such word
     (author 2026-12-14) — the card's word and first meaning and where it
     stands in the reviews; the way to the vocabulary, and a card of its own
     where the word in the text is not the card's and may have been filed
     under it wrongly; then, set apart under the question they answer, the
     answers this place offers (`ask`, askFrom) where the word can be
     answered from here, today's given in a reading marked. A press on an
     answer leaves the menu open; another replaces it, the same one takes
     it back — unless the card was answered elsewhere since, when it
     stands. */
  const menu = carded ? wordMenu(tools, text, { language: wordLanguage, words, kind, ask, open,
    another: () => tools.card(withRowExamples(build(), holder), { ...by, fresh: true }) }) : null;
  if (menu) {
    const node = rowMenu(text.wordInVocabulary, menu.title, menu.entries, { symbol: "vocabulary", key: menu.key });
    node.classList.remove("row-menu-button");
    if (!hidden) node.setAttribute("aria-pressed", "true");
    return node;
  }
  const node = button(carded ? text.openInVocabulary : text.card, open, carded ? "vocabulary" : "card");
  if (carded && !hidden) node.setAttribute("aria-pressed", "true");
  return node;
}

/* What a word's menu holds, or null where its card is not found: its
   title, its entries and the key it stays open by when the reading is
   drawn anew (elements.js, menuOn) — the vocabulary button's and a word
   left out's alike. `open` shows it in the vocabulary, `another` makes a
   card of its own. */
function wordMenu(tools, text, { language, words, kind = "", ask, open, another = null }) {
  const menu = tools.words?.menu?.(language, words, kind, ask);
  if (!menu) return null;
  const answer = (grade) => tools.words.answer(language, words, kind, grade, ask.way);
  return {
    title: menuTitle(menu),
    entries: [
      { label: text.openInVocabulary, symbol: "vocabulary", act: open },
      ...(menu.other && another ? [{ label: text.cardAnother, symbol: "card", act: another }] : []),
      ...(menu.answers ? [readingAnswers(menu.answers, ask, text, answer)] : []),
    ],
    key: `vocabulary:${ask.way}:${language}:${words.join("|")}`,
  };
}

/* The top of a word's menu: the card's word and its meanings as a
   practised word shows them (author 2026-12-15; learn-view.js, namedWord)
   — on its one line here, as many meanings as fit, the count of the
   others after them, as the vocabulary's list does — and, under it, why it
   cannot be answered here where it cannot. The meanings are fitted once
   the menu stands (`fit`, elements.js). */
function menuTitle({ word, language, meanings = [], status }) {
  const title = element("div", "row-menu-title word-menu-title");
  const named = namedWord(word, language, meanings);
  named.classList.add("word-menu-named");
  const cell = named.querySelector(".practice-word-meaning");
  if (cell) {
    title.fit = () => {
      const [first] = cell.children;
      for (let count = meanings.length; count > 1 && first.scrollWidth > first.clientWidth; count--) showMeanings(cell, count - 1);
    };
  }
  title.append(named);
  if (status) title.append(element("div", "word-menu-status", status));
  return title;
}

/* A word's answers in its menu, set apart under the question they answer:
   the reviews' buttons side by side, the chosen one marked along its foot
   as in the practice sentences (practice-view.js, wordAnswers) — the three,
   or where the word was looked up only "not known" (askFrom). Pressed, one
   is marked at once and the others not; pressed again, none. A word left
   out is answered as in the reviews (author 2026-12-15): their buttons,
   and a press answers and closes the menu — opened again, another answer
   replaces it; the one given, pressed again, only closes it. */
function readingAnswers({ ask: question, grade, fixed }, ask, text, answer) {
  const gap = ask.quiz === "gap";
  const offered = ask.quiz === "forgot" ? [[GRADES.wrong, text.reviewWrong, "close"]]
    : [[GRADES.wrong, text.reviewWrong, "close"], [GRADES.hard, text.reviewHard, "unsure"], [GRADES.right, text.reviewRight, "done"]];
  const choices = offered.map(([value, label, symbol]) => {
    const choice = rowButton(label, symbol, () => {
      const on = choice.getAttribute("aria-pressed") !== "true";
      if (gap) {
        if (on) answer(value);
        closeRowMenu();
        return;
      }
      for (const other of choices) other.setAttribute("aria-pressed", String(on && other === choice));
      answer(value);
    });
    choice.setAttribute("aria-pressed", String(grade === value));
    choice.disabled = !!fixed;
    return choice;
  });
  const box = element("div", "word-menu-answers");
  /* A word left out asks no question: uncovering it was one (author
     2026-12-15). */
  if (question) box.append(element("div", "word-menu-ask", question));
  box.append(buttonRow(choices, gap ? "learn-review-answers" : "learn-review-answers practice-answers"));
  return box;
}

/* Which answers a place in the reading offers for a word being learned
   (author 2026-12-14): a word met in a text — a term, a word picked in the
   original or in a translation — was read, so its meaning can be said to
   have been known or not, the three answers from its language (`read`); a
   word looked up, the way to it was sought, so only that it was not known
   (`forgot`): the looked-up word itself from its language, a word of a
   dictionary entry of the reader's own word into its language. A word met
   as a translation of another language's word was neither read nor
   sought: none. */
const READ = { way: "recognize", quiz: "read" };
const LOOKED_UP = { way: "recognize", quiz: "forgot" };
const askFrom = (sourceLanguage, tools) =>
  (sourceLanguage && sourceLanguage === tools.reader ? { way: "produce", quiz: "forgot" } : { way: "recognize", quiz: "none" });

/* Hiding a word from the terms: it goes on the reader's list (memory.js)
   and is no term in any later reading — whether or not it has a card. The
   row stays, stepped back, its button pressed, and a second press shows
   the word again: what was done by mistake is undone where it was done.
   `word` is what the entry is filed under — the dictionary form where the
   model or Apple's tagger named one — `seen` the form in the text, `verb`
   whether the row is a verb's (hidingMeanings).
   Never in the reader's own language. */
function hideButton(tools, text, language, { word, seen = "", meaning = "", base = "", verb = false }) {
  if (!tools.words || !language || !word || language === tools.reader) return null;
  const on = tools.words.hidden(language, seen || word, [word]);
  const node = button(on ? text.showTerm : text.hideTerm, () => tools.words.hide(language, { word, seen, meaning, base, verb }, !on), "hide");
  node.setAttribute("aria-pressed", String(on));
  return node;
}

/* The looked-up words as a verb, where the term below them is that verb
   and nothing more: the entry's card is then a verb's. */
function lookedUpVerb(state) {
  const word = state.words?.[0];
  if (!word?.verb || differsFromLookup(state, word)) return null;
  return { ...word.verb, meaning: word.meaning, note: word.note };
}

/* A lookup's one term in the app's accent; a longer text's three apart. */
const termShade = (state) => (state.short ? "tmark" : "wmark");

/* One panel's text with the difficult words marked in it. The same for the
   original and for a translation — which fragments land where is the only
   difference, and highlights.js has already worked that out. */
function markSource(body, state, index, settings, codes) {
  const parts = fragmentsForPanel(state, index);
  /* A section folded away takes its markings with it: a line under a word
     points at a row, and a row that cannot be seen points nowhere. Left out
     rather than hidden, so a spot the other section gave way for is its own
     again. */
  const away = (key) => !!state.folded?.has(key);
  const fullText = state.panels[index].text;
  if (fullText) {
    const marks = collectMarks(fullText,
      markGroups(away("terms") ? [] : parts.words, termShade(state), parts.near?.words)
        .concat(markGroups(away("verbs") ? [] : parts.verbs, "vmark", parts.near?.verbs)), codes);
    drawWords(
      body,
      fullText,
      withGap(marks, settings.learn?.gaps ? state.gap : null, index),
      /* The picked word's frame and its spots in the other panels go with
         its area, like the terms' and the verbs' lines. */
      away(MARKED) ? null : selectionForPanel(state, index),
      state.selection?.panel === index && !state.selection.inSentence,
    );
  }
  /* A panel holds one language, so the direction is a property of the panel
     and not of anything inside it. Arabic marked up this way keeps its
     punctuation, its digits and a Latin word quoted in it in the right place
     - the browser's bidi algorithm does that once it is told which way round
     the paragraph runs, and left to guess it gets a sentence starting with a
     quotation mark wrong. The interface around the panel is never
     right-to-left: the first language is German or English. */
  body.dir = writingDirection(state.panels[index].code || state.panels[index].iso);
  /* Which panel this is, for the hover: the panels are rebuilt at any time,
     and what lies under the pointer is found again by it. */
  body.dataset.panel = String(index);
  /* The line off and nothing else: the spans stay, so a row under the
     pointer still lights its words up. */
  body.classList.toggle("unlined", settings.underline === false);
}

/* A word left out of a reading in its panel's marks. Inside a term or a
   verb, that mark is cut around it and the word carries its line too, so
   that the line runs on under the cover (author 2026-12-15). Nothing in
   the other panels: the pointer on it lights its counterparts up
   (glance-view.js). */
export function withGap(marks, gap, index) {
  if (gap?.panel !== index || !gap.at) return marks;
  let rest = marks;
  const words = gapRanges(gap).map((range, at) => {
    const word = { start: range.start, end: range.end, cls: "gap-word", data: { gap: at ? "also" : "word" } };
    const under = rest.find((one) => one.start < word.end && one.end > word.start);
    if (under) Object.assign(word, { cls: `gap-word ${under.cls}`, data: { ...under.data, ...word.data } });
    rest = rest.flatMap((one) => (one.end <= word.start || one.start >= word.end ? [one]
      : [{ ...one, end: word.start }, { ...one, start: word.end }].filter((part) => part.end > part.start)));
    return word;
  });
  return [...rest, ...words].sort((a, b) => a.start - b.start);
}

/* The word left out, in its panel, covered until a click or a tap shows
   it — the ground fading as the word comes through — with its menu hung
   under it, the vocabulary button's own (author 2026-12-15). Shown, it
   reads as any word of the text, and a click on it opens its menu again.
   The pieces of a stretch apart in the text ("findet … statt") are
   covered each, and shown together; the menu hangs under the first. */
function drawGap(sheet, state, { text, tools }) {
  const node = sheet.querySelector("[data-gap=word]");
  if (!node) return;
  const rows = [...sheet.querySelectorAll("[data-gap=row]")];
  for (const row of rows) row.classList.add("gap-field");
  coverGap(node, [node, ...sheet.querySelectorAll("[data-gap=also]"), ...rows], state.gap, { text, tools });
}

/* A row of the terms or the verbs that would give a word left out away is
   covered with it (author 2026-12-16): the row of one of the card's forms,
   which stands among them where the word is the text's and its meaning
   what is covered. */
function coversRow(line, gap, said) {
  const fold = (value) => folded(value || "", gap?.language);
  const forms = [gap?.word, ...(gap?.forms || [])].map(fold);
  if (gap && said.some((one) => one && forms.includes(fold(one)))) line.dataset.gap = "row";
}

/* Where the symbol stands: in the middle of the words left out — a word
   of a reading, a line's term, or a plain line's words, gathered for it
   (author 2026-12-17) — not of the field they are in. */
function symbolHolder(node) {
  if (node.matches(".mark")) return node;
  const term = node.querySelector(".row-head > .term");
  if (term) {
    term.classList.add("gap-words");
    return term;
  }
  const box = node.querySelector(".box.words");
  if (!box) return node;
  const words = element("span", "gap-words");
  words.append(...box.childNodes);
  box.append(words);
  return words;
}

/* `node` bears the reviews' symbol and the menu; `pieces` are covered
   with it — words of a reading, or a dictionary line's whole field
   (`gap-field`). A press on one is its own: it picks no word under it, on
   a phone none either. */
function coverGap(node, pieces, gap, { text, tools }) {
  if (!gap) return;
  const menu = wordMenu(tools, text, {
    language: gap.language, words: [gap.word], ask: { way: gap.way, quiz: "gap" },
    open: () => tools.card({ termLanguage: gap.language }, { language: gap.language, words: [gap.word] }),
  });
  if (!menu) return;
  const toggle = menuOn(node, menu.title, menu.entries, menu.key, { start: true });
  node.setAttribute("role", "button");
  node.setAttribute("tabindex", "0");
  if (!node.matches(".mark")) node.classList.add("gap-field");
  if (!gap.open) {
    for (const piece of pieces) piece.classList.add("gap-shut");
    const symbol = element("span", "gap-symbol");
    symbol.append(icon("review"));
    symbolHolder(node).append(symbol);
    node.setAttribute("aria-label", text.reviewUnveil);
  }
  const press = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!gap.open) {
      gap.open = true;
      node.removeAttribute("aria-label");
      for (const piece of pieces) piece.classList.remove("gap-shut");
      const symbol = node.querySelector(".gap-symbol");
      setTimeout(() => symbol?.remove(), 200);
    }
    toggle();
  };
  /* A field's buttons are its own once it is shown. */
  const own = (event) => !event.target.closest?.(".row-actions, .actions");
  for (const piece of pieces) {
    for (const kind of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend"]) {
      piece.addEventListener(kind, (event) => { if (own(event)) event.stopPropagation(); }, true);
    }
    piece.addEventListener("click", (event) => { if (own(event)) press(event); }, true);
  }
  node.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") press(event);
  });
}

/* A model as a person would name it: without the provider in front
   ("deepseek/deepseek-v4.1-flash" is "deepseek-v4.1-flash"). */
const modelName = (model) => String(model || "").split("/").pop();

/* The ones a credit names (labels.js, `creditLine`). */
export const theModel = (model) => ({ kind: "model", name: modelName(model) });

/* A panel's language as its heading names it: by its code where the app
   knows one — a language the reader chose has one even without a pack —
   and otherwise by the name the run found. */
export function panelName(entry, reader) {
  return (entry.code && languageLabel(entry.code, reader))
    || (entry.iso && languageLabel(entry.iso, reader))
    || entry.name || entry.code;
}

/* The line above the sheet, with the language as something to choose where
   the window can act on a choice. Rebuilt only when what it says changes: it
   is drawn again with every answer that arrives, and a list the reader has
   open, or a name they are typing, would go with it. */
export function renderHeading(node, state, { text, settings, editing, onLanguage, recent = [] }) {
  const reader = settings.languages[0];
  const first = state?.panels?.[0];
  const name = !editing && first ? panelName(first, reader) || text.unknownLanguage : "";
  const current = first ? (first.code || first.iso || "") : "";
  const guesses = state?.source?.guesses || [];
  const key = JSON.stringify([text.original, text.sourceLanguage, name, current, recent, guesses, settings.languages, !!onLanguage]);
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  if (!name) {
    node.replaceChildren(element("span", "name", text.original));
    return;
  }
  const original = element("span", "name", `${text.original} ·`);
  const language = onLanguage
    ? languageChoice({ name, current, recent, guesses, languages: settings.languages, reader, text, onChoose: onLanguage })
    : element("span", "name", name);
  node.replaceChildren(original, language);
}

function originalHeading(text, language, editing) {
  const name = editing ? "" : language;
  return name ? `${text.original} · ${name}` : text.original;
}

/* The original text, in the one place it ever stands.

   Reading and writing it are two states of the same box, never two boxes
   under one another: what the reader corrects has to be what gets translated,
   and a field above a panel showing something else invites exactly that
   mistake. Reading, the difficult words are marked in it and a word can be
   picked out of it. Writing, there is a caret in it and nothing else.

   The one button beside it, while it is being written, is the arrow that sends
   it; read, a click into the room beside the text opens it for writing. */
function originalPane({ text, tools, edit, fresh = false, entry, marked, onPick, card, cardWords = [], aloud, lookedUpIn, sentences, onSentence, spelling, onSpelling }) {
  /* Headless: this section's heading is the line above the sheet, which holds
     the window's buttons and therefore cannot scroll away with the text. */
  const section = pane({ bare: true });
  const frame = section.querySelector(".frame");
  const box = section.querySelector(".box");

  if (edit.editing) {
    box.classList.add("writing");
    const field = draftField(text, edit);
    box.append(field);
    /* The sentence the word came with stays under it while the word is
       being written in, for as long as it is the same word: sent unchanged,
       it is read in that sentence again; changed, it is a text of its own
       and the sentence is no longer its. Only shown here — a word picked in
       it, or its two buttons, would leave the field; the buttons keep their
       room, so nothing moves on the way between reading and writing. */
    if (lookedUpIn && entry?.text) {
      const line = sentenceLine(lookedUpIn, null, text);
      const choices = line.querySelector(".looked-up-choices");
      if (choices) {
        choices.classList.add("resting");
        choices.inert = true;
      }
      const same = () => field.value.trim() === entry.text.trim();
      line.hidden = !same();
      field.addEventListener("input", () => { line.hidden = !same(); });
      box.after(line);
    }
    /* Named, like the field, so scripts/shot.mjs can press it. */
    const go = button(text.translate, () => edit.onTranslate(), "translate");
    /* The key in grey after the word, as every hover names one. */
    nameButton(go, text.translate, text.enterKey);
    go.id = "translate";
    frame.append(actions([go]));
    /* The text wraps where it wraps while it is read: where the reading has
       more buttons than the copy button (a word said aloud, its card), the
       field keeps their room, though only the arrow stands in it. */
    const speaks = aloud && entry?.text && canVoice(tools, entry.code);
    if (speaks || card) frame.classList.add("room-for-more");
    /* On a phone a new text can come from elsewhere instead: what was
       copied, or a picture from the camera, the photo library or the Files
       app — each a button of its own, under the field. Not while a reading's own
       text is being changed: that text is already there. */
    if (fresh && tools.picture) section.append(...textSources(text, tools));
    return section;
  }

  marked(box);
  if (onPick) watchSelection(box, 0, onPick);
  /* Where the text may not be changed (the translation sheet), no onEdit. */
  if (edit.onEdit) writeOnBlank(box, () => edit.onEdit());
  if (lookedUpIn) box.after(sentenceLine(lookedUpIn, onPick, text));
  if (spelling && onSpelling) box.after(spellingLine(text, spelling, onSpelling));
  if (sentences?.back) section.prepend(neighbourLine(text.previousSentence, "↑", sentences.back, entry, () => onSentence(-1)));
  if (sentences?.next) section.append(neighbourLine(text.nextSentenceLine, "↓", sentences.next, entry, () => onSentence(1)));
  frame.append(actions([
    /* A looked-up word is said aloud like a row's; a longer text is read,
       not listened to. */
    aloud ? speakButton(tools, text, entry?.code, entry?.text) : null,
    /* In short mode the reading is a word, and a word in a language being
       learned is exactly the card worth keeping. Only there: a paragraph is
       not a vocabulary item, and the rows underneath are where its words
       are. */
    copyButton(tools, text, () => (entry ? entry.text : edit.draft)),
    /* The card last, where it stays when the pointer has left (author
       2026-11-25). */
    card ? cardButton(tools, text, entry?.code, card, [entry?.text, ...cardWords], null, false, "", LOOKED_UP) : null,
  ].filter(Boolean)));
  return section;
}

/* The four ways to a text other than typing it, as a row of buttons across
   the field's width (buttonRow), under a heading of their own that looks
   like the learning page's (author 2026-12-06). What was copied comes
   first (author 2026-11-13), greyed while nothing was copied. */
function textSources(text, tools) {
  const source = (name, symbol, words, onClick) => {
    const node = rowButton(words, symbol, onClick);
    node.dataset.source = name;
    return node;
  };
  const clipboard = source("clipboard", "paste", text.clipboard, () => tools.paste?.());
  clipboard.disabled = !(tools.copied?.() ?? true);
  return [element("h2", "learn-heading text-sources-title", text.textSourcesTitle), buttonRow([
    clipboard,
    source("camera", "camera", text.pictureCamera, () => tools.picture("camera")),
    source("library", "photos", text.pictureLibrary, () => tools.picture("library")),
    source("files", "files", text.pictureFiles, () => tools.picture("files")),
  ], "text-sources")];
}

/* A looked-up word found misspelled, right under it: corrected, what was
   typed, which looks it up as typed on a press; only offered, the word
   offered, to be read on a press. Each a link in the line, a tick before
   either (author 2026-11-23). On a faint
   ground in the accent and a step less faint than the sentence under it,
   so the two read as two things (author 2026-10-16, after both stood as
   grey lines). */
function spellingLine(text, { typed, meant, offer }, onSpelling) {
  const line = element("p", "spelled");
  line.dir = "auto";
  line.append(icon("done"));
  const said = meant ? text.correctedFrom(typed) : text.didYouMean(offer);
  const word = meant ? typed : offer;
  const at = said.indexOf(word);
  const press = element("button", "text-link", word);
  press.type = "button";
  press.addEventListener("click", () => onSpelling(meant ? { typed } : { offer }));
  const words = element("span");
  if (at < 0) words.append(press);
  else words.append(said.slice(0, at), press, said.slice(at + word.length));
  line.append(words);
  return line;
}

/* The sentence a short text was looked up in, under it, quieter than
   anything else on the sheet, the text itself lifted out: what the first
   line of the entry is the meaning in. */
/* Its words can be picked like a panel's, and a word picked there is asked
   about in the sentence; the pick says where it came from, or its place
   would be read in the original. */
/* Beside it, two small buttons (author 2026-11-25): the word read again
   without its sentence, and the whole sentence read in its place — each a
   reading of its own, as an offered spelling is. */
function sentenceLine({ text: sentence, start, end, selection, terms, codes, onAlone, onWhole }, onPick, text) {
  const line = element("p", "looked-up-in");
  line.dir = "auto";
  markLine(line, sentence, { start, end }, selection ? [selection] : null, terms, codes);
  if (onPick) watchSelection(line, 0, (choice) => onPick({ ...choice, inSentence: true }), "sentence");
  const choices = [
    onWhole ? button(text.wholeSentence, () => onWhole(), "translate") : null,
    onAlone ? button(text.withoutSentence, () => onAlone(), "close") : null,
  ].filter(Boolean);
  if (!choices.length) return line;
  const holder = element("div", "looked-up-line");
  holder.append(line, element("div", "looked-up-choices"));
  holder.lastChild.append(...choices);
  return holder;
}

/* The sentence before or after the one read, in the text it was read out
   of: outside the field, since it is not about the text in it, as small as
   the sentence a word was looked up in, and one line whatever its length.
   Pressed, it is read in the place of the one on screen. */
function neighbourLine(label, arrow, sentence, entry, onStep) {
  const line = element("button", "neighbour");
  line.type = "button";
  line.setAttribute("aria-label", label);
  const words = element("span", "", sentence.replace(/\s+/g, " "));
  words.dir = entry?.code ? writingDirection(entry.code) : "auto";
  line.append(element("span", "", arrow), words);
  /* What a press does, under the pointer as a symbol button's word is —
     on a computer; a phone draws no labels. */
  line.append(element("span", "pill-label", label));
  line.addEventListener("click", onStep);
  return line;
}

/* The field itself. It grows with what is typed into it rather than scrolling
   inside a fixed height — the window scrolls as a whole, and a box that keeps
   its own scrollbar hides the end of a text the reader is about to send off.

   Its id is how the window finds it again to put the caret in it, and it is
   what scripts/shot.mjs types into. */
function draftField(text, edit) {
  const field = element("textarea");
  field.id = "draft";
  field.spellcheck = false;
  /* A text is pasted or typed as it stands: no capital the reader did not
     type (author 2026-11-25). */
  field.setAttribute("autocapitalize", "off");
  /* Typed text has no language yet - the language is a finding, and the
     finding comes after the translation. `auto` lets the first strong
     character decide, which is the same rule a reader applies. */
  field.dir = "auto";
  field.placeholder = text.placeholder;
  field.value = edit.draft;
  /* Zero first, not `auto`: a textarea's automatic height is two rows,
     whatever is in it, so the measurement came back 58 px for a one-line text
     and the box grew by a fifth of itself the moment Edit was pressed. Flat
     on the floor it can only report what its content needs, and the floor
     itself is the height the same line stands at while it is being read.
     Set in whole lines, not as the measurement comes: it is a whole number,
     rounded up, and in the phone's enlarged page by more than a pixel — the
     field stood taller than the box it took over the moment it was tapped. */
  const grow = () => {
    field.style.height = "0px";
    const needed = field.scrollHeight;
    const style = globalThis.getComputedStyle?.(field);
    const line = parseFloat(style?.lineHeight);
    const padding = (parseFloat(style?.paddingTop) || 0) + (parseFloat(style?.paddingBottom) || 0);
    const lines = line > 0 ? Math.max(1, Math.round((needed - padding) / line)) : 0;
    field.style.height = lines ? `${lines * line + padding}px` : `${needed}px`;
  };
  field.addEventListener("input", () => {
    edit.onDraft(field.value);
    grow();
  });
  /* The same combination the whole system uses to send a form off. On a
     phone the keyboard's own return key sends it, and says so: the button
     beside the field is far from the thumb, and a new line in a text typed
     on a phone is rarely wanted. A pasted text keeps its lines. */
  const phone = onPhone();
  if (phone) field.setAttribute("enterkeyhint", "go");
  let sent = false;
  field.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    if (!phone && !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    sent = true;
    if (phone) field.blur();
    edit.onTranslate();
  });
  /* Left by a click or tap elsewhere in the window: a reading's text left as
     it was goes back to being read, as the arrow would take it there
     (`onLeave` decides whether it was left as it was). Not when the window
     itself loses focus: the reader is elsewhere and comes back to the field. */
  field.addEventListener("blur", () => {
    if (sent || !edit.onLeave) return;
    setTimeout(() => {
      if (!sent && field.isConnected && document.hasFocus() && document.activeElement !== field) edit.onLeave(field.value);
    }, 0);
  });
  /* Once, after it is in the document: a height read before that is zero. */
  queueMicrotask(grow);
  return field;
}

/* The word said aloud, as it stands in the text and in its own language —
   the form the reader met, which is the one they want to hear — where
   there is something to say yet. */
const speakButton = (tools, text, language, words) => (words ? voiceButton(text.speak, words, language, tools) : null);

/* Copying what stands in a panel or a line; `value` is read at the press. */
function copyButton(tools, text, value) {
  return button(text.copy, (node) => reportOn(node, () => tools.copy(value()), text.copied), "copy");
}

/* Copying beside inserting, except in the iPhone's translation sheet
   (`insertOnly`): where the app it was opened from lets a translation take
   the selection's place, that is the row's one button (author 2026-12-17). */
function copyUnlessInserting(tools, text, value) {
  if (tools.insertOnly && tools.insert && value()) return null;
  return copyButton(tools, text, value);
}

/* Named after the service it opens where that is known — which also says
   that a page in the browser is what opens — and "in the browser" otherwise. */
function searchButton(tools, text, term) {
  const service = tools.searchName?.();
  return button(service ? text.searchWith(service) : text.search, (node) =>
    reportOn(node, () => tools.search(term), text.opened), "search");
}

/* One button to look a row's word up: a verb's conjugation table, anything
   else on the web — never both. Which language decides is the one the word
   is in, not the one the text is in: a verb clicked in a translation panel
   conjugates in that panel's language. A verb whose language names no
   conjugation site is searched for in its base form, the word a dictionary
   or a forum is written about. */
function lookUpButton(tools, text, language, infinitive, term) {
  if (!infinitive) return searchButton(tools, text, term);
  const bare = bareInfinitive(language, infinitive);
  const address = languagePack(language).conjugationUrl;
  if (!address) return searchButton(tools, text, bare || term);
  return button(text.conjugation, (node) =>
    reportOn(node, () => tools.open(address(bare)), text.opened), "conjugation");
}

function verbRow(verb, index, { text, tools, sourceLanguage, sentence, translation, spotOf, moreOf, onMore, onExample, reader, gap }) {
  const { line, main, head } = newRow("vmark" + (index % 3));
  coversRow(line, gap, [verb.form, verb.infinitive]);
  head.append(markedTerm("vmark" + (index % 3), verb.form));
  showBase(head, sourceLanguage, verb.form, verb.infinitive);
  showEquivalent(head, [verb.form, verb.infinitive], verb.meaning);
  const grammar = [verb.person, verb.tense].filter(Boolean).join(" · ");
  if (grammar) head.append(element("span", "grammar", grammar));
  const more = moreOf("verbs", index);
  moreText(main, more, { text, reader });

  rowActions(line, [
    speakButton(tools, text, sourceLanguage, verb.form),
    moreButton(text, more, onMore && (() => onMore({ kind: "verbs", index, item: verb }))),
    exampleButton(text, more, onExample && (() => onExample({ kind: "verbs", index, item: verb }))),
    lookUpButton(tools, text, sourceLanguage, verb.infinitive, verb.form),
    cardButton(tools, text, sourceLanguage, () =>
      verbCard(verb, { text, sourceLanguage, reader: tools.reader, sentence, translation,
                       spot: spotOf("verbs", index) }), [verb.form, verb.infinitive], more),
  ], { text, title: verb.form });
  return line;
}

/* The equivalent falls away where the word is already in the reader's own
   language: a translation would say nothing, and the explanation says it all.
   What decides is the language of the word, not of the source text. The
   exception is an abbreviation — there stands the expansion, and a reader
   needs that in their own language too. */
/* `entryAbove`: a lookup's term that is the looked-up words themselves,
   unmarked above and so unmarked here; its buttons stay. */
function termRow(word, index, { text, tools, sourceLanguage, sentence, translation, spotOf, moreOf, onMore, onExample, reader, gap },
                 { shade = "wmark" + (index % 3), entryAbove = false } = {}) {
  const { line, main, head } = newRow(shade);
  coversRow(line, gap, [word.text, word.verb?.infinitive, word.phraseBase, word.headword]);
  /* A lookup's term that is the looked-up words is marked nowhere above, so
     neither here: no line, and nothing for the pointer to light up. */
  head.append(entryAbove ? element("span", "term", word.text) : markedTerm(shade, word.text));
  /* A verb or a phrase among the terms has its base form after an arrow
     (ask.js, classifyTerms), a looked-up verb form person and tense for a
     class (lookupVerb); a noun or an adjective has none (run 173). */
  const verb = word.verb;
  if (verb) showBase(head, sourceLanguage, word.text, verb.infinitive);
  else if (word.phraseBase) showBase(head, "", word.text, word.phraseBase);
  /* Every term looks itself up on the web, a verb by its base form: the
     conjugation is the verb forms' (author 2026-12-13). */
  const searched = verb?.infinitive ? bareInfinitive(sourceLanguage, verb.infinitive) : word.phraseBase || word.text;
  if (!showAbbreviation(head, word.abbreviation) && sourceLanguage !== tools.reader) {
    showEquivalent(head, [word.text, verb?.infinitive].filter(Boolean), word.meaning);
  }
  const kind = verb ? [verb.person, verb.tense].filter(Boolean).join(" · ") : classLine(text, word.wordClass);
  if (kind) head.append(element("span", "grammar", kind));
  if (word.note) main.append(element("div", "explanation", word.note));
  /* The looked-up words without a model (run.js): Apple's dictionary in the
     explanation's place, and nothing that asks a model. */
  const way = word.device ? dictionaryWay(word.dictionary, { text, tools }) : null;
  if (way) main.append(way);
  const asks = !word.device;
  const more = moreOf("words", index);
  moreText(main, more, { text, reader });

  rowActions(line, [
    speakButton(tools, text, sourceLanguage, word.text),
    moreButton(text, more, asks && onMore && (() => onMore({ kind: "words", index, item: word }))),
    exampleButton(text, more, asks && onExample && (() => onExample({ kind: "words", index, item: word }))),
    searchButton(tools, text, searched),
    cardButton(tools, text, sourceLanguage, () => (verb
      ? verbCard({ ...verb, form: word.text, meaning: word.meaning }, { text, sourceLanguage, reader: tools.reader,
                                                                     sentence, translation, spot: spotOf("words", index) })
      : termCard(word, { text, sourceLanguage, reader: tools.reader, sentence, translation,
                         spot: spotOf("words", index) })), [word.text, verb?.infinitive, word.headword], more,
      !!tools.words?.hidden?.(sourceLanguage, word.text, [verb?.infinitive || word.headword || word.text]), word.wordClass?.kind),
    hideButton(tools, text, sourceLanguage, { word: verb?.infinitive || word.headword || word.text, seen: word.text, meaning: word.meaning,
                                              base: verb?.infinitive || word.headword || "", verb: !!verb }),
  ], { text, title: word.text });
  return line;
}

/* What kind of word it is, in the face person and tense have on a verb:
   "Substantiv · Singular · Femininum". Nothing where nothing was said. */
function classLine(text, wordClass) {
  if (!wordClass?.kind) return "";
  return [wordClass.kind, wordClass.number, wordClass.gender]
    .filter(Boolean)
    .map((name) => text.wordClasses[name] || "")
    .filter(Boolean)
    .join(" · ");
}

/* The card of a picked word, passage or looked-up entry. */
function markedCardButton(marked, { text, tools, wordLanguage, sentence, translation }, holder = null) {
  return cardButton(tools, text, wordLanguage, () =>
    markedCard(marked, { text, wordLanguage, reader: tools.reader, sentence, translation }),
  [marked.text, marked.infinitive, marked.headword], holder, false, marked.wordClass?.kind);
}

/* The picked word. It carries no hue in the text but the colourless frame, so
   the hover points at that instead. Hiding from the terms is for a term's
   row alone (author 2026-11-18). */
function markedRow(marked, { text, tools, wordLanguage, sentence, translation, onLookUp, onMore, onExample, reader, wayShown }) {
  /* Picked without an AI model, a word is drawn as far as Apple and the
     aligner answer it (bareRow). */
  if (marked.passage) return passageRow(marked, { text, tools, wordLanguage, sentence, translation, wayShown });
  if (marked.bare) return bareRow(marked, { text, tools, wordLanguage, sentence, translation, wayShown });
  const { line, main, head } = newRow("sel");
  head.append(element("span", "term", marked.text));
  showBase(head, wordLanguage, marked.text, marked.infinitive);
  if (!showAbbreviation(head, marked.abbreviation) && wordLanguage !== tools.reader) {
    showEquivalent(head, [marked.text, marked.infinitive], marked.meaning);
  }
  const grammar = [marked.person, marked.tense].filter(Boolean).join(" · ") || classLine(text, marked.wordClass);
  if (grammar) head.append(element("span", "grammar", grammar));
  if (marked.note) main.append(element("div", "explanation", marked.note));
  moreText(main, marked, { text, reader });

  if (marked.synonyms?.length) {
    const box = element("div", "synonyms");
    /* A sign, not the word: it saves a line's room (author 2026-11-27);
       the word stays its name for a screen reader and the pointer. */
    const sign = element("span", "label");
    sign.setAttribute("role", "img");
    sign.setAttribute("aria-label", text.synonyms);
    sign.title = text.synonyms;
    sign.append(icon("synonyms"));
    box.append(sign);
    for (const synonym of marked.synonyms) {
      const entry = element("button", "synonym", synonym);
      entry.addEventListener("click", () => onLookUp(synonym, marked));
      box.append(entry);
    }
    main.append(box);
  }

  rowActions(line, [
    speakButton(tools, text, wordLanguage, marked.text),
    moreButton(text, marked, onMore && (() => onMore({ kind: "marked", item: marked }))),
    exampleButton(text, marked, onExample && (() => onExample({ kind: "marked", item: marked }))),
    /* A marked word that is a verb is a verb: the row already says form,
       base, meaning, person and tense the way the verb table does, and it
       gets the same button. */
    lookUpButton(tools, text, wordLanguage, marked.infinitive, marked.text),
    markedCardButton(marked, { text, tools, wordLanguage, sentence, translation }, marked),
  ], { text, title: marked.text });
  return line;
}

/* The picked word's area, wherever it was picked — a reading's panel, or a
   sentence of the reviews in sentences (practice-view.js): its heading, the
   word's row once the model answered with the longer explanation and the
   examples on their buttons, "searching" while it does, the fault where it
   gave nothing, the chevrons along the synonyms looked up (`trail`, `place`)
   and the fold. */
export function pickedArea({ marked, status, title, term, text, tools, wordLanguage, sentence, translation = "", reader,
                             onLookUp, onMore, onExample, onStep, trail = null, place = 0, folds = null, runFault, busy, wayShown, heightBefore = 0 }) {
  const area = section({
    title,
    status,
    name: MARKED,
    text,
    reader,
    runFault,
    busy,
    rows: pickedRows({ marked, status, term, text, tools, wordLanguage, sentence, translation, onLookUp, onMore, onExample, reader, wayShown }),
    empty: text.nothingOn(term || ""),
  });
  if (!area) return area;
  if (status === "working") keepHeight(area, heightBefore);
  trailButtons(area, { trail, place }, text, onStep);
  if (folds) foldButton(area, MARKED, folds);
  return area;
}

/* The word's row once the model answered, the word alone while it is
   looked up, or nothing. */
function pickedRows({ marked, status, term, ...context }) {
  if (marked) return [markedRow(marked, context)];
  if ((status === "working" || status === "linking") && term) return [waitingRow(term)];
  return [];
}

/* The word being looked up, already where its row will put it: the first
   line's word, kept clear of the buttons a word's row has with a model —
   its card and the dots on a phone, five on a computer — and nothing else
   until the answer stands (author 2026-12-09). The heading says it is
   being looked up; the row reaches down the height the area keeps, its
   line at the edge with it (`waiting`). */
function waitingRow(term) {
  const { line, head } = newRow("sel");
  line.classList.add("waiting");
  head.append(element("span", "term", term));
  const phone = onPhone();
  if (phone) line.classList.add("with-menu");
  line.style.setProperty("--actions", actionsWidth(phone ? 2 : 5));
  return line;
}

/* While a new word or a synonym is being looked up, the area keeps the
   height the one before it had, so the page does not shrink to a line and
   grow again once the answer stands (author 2026-11-30). `height` is the
   box of the area drawn before on the same page (`heightBefore`), measured
   before the page is drawn anew — not another page's, as the reading's
   under the vocabulary. */
export const pickedHeight = (page) => page?.querySelector?.(`[data-section="${MARKED}"] .box`)?.offsetHeight || 0;
function keepHeight(area, height) {
  const box = area.querySelector(".box");
  if (!box || !height) return;
  box.style.boxSizing = "border-box";
  box.style.minHeight = `${height}px`;
}

/* A word picked without an AI model (author 2026-11-05, 2026-11-12): drawn
   as a word is, from what the machine says — what it became, a verb's base
   form by Apple's tagger, and where an explanation would stand the way to
   Apple's dictionary; said aloud, looked up, put on a card. Nothing that
   explains, rates or names a class. */
function bareRow(marked, { text, tools, wordLanguage, sentence, translation, wayShown }) {
  const { line, head, main } = newRow("sel");
  head.append(element("span", "term", marked.text));
  showBase(head, wordLanguage, marked.text, marked.infinitive);
  if (wordLanguage !== tools.reader) showEquivalent(head, [marked.text, marked.infinitive], marked.meaning);
  /* What is missing for the meaning first, where the meaning would stand. */
  missingPairNote(main, marked, { text, tools, wayShown });
  const way = dictionaryWay(marked.dictionary, { text, tools });
  if (way) main.append(way);
  rowActions(line, [
    speakButton(tools, text, wordLanguage, marked.text),
    lookUpButton(tools, text, wordLanguage, marked.infinitive, marked.text),
    markedCardButton(marked, { text, tools, wordLanguage, sentence, translation }),
  ], { text, title: marked.text });
  return line;
}

/* Where no AI model explains a word, the way to Apple's dictionary stands
   in the explanation's place (author 2026-11-12): a button, drawn only where
   a dictionary the reader has holds the word (`term`, the form or its base
   form). Apple's panel lays the word over the row's own on the Mac, as the
   system's Look Up does; the phone's sheet comes up from below. */
function dictionaryWay(term, { text, tools }) {
  if (!term || !tools?.dictionary) return null;
  /* One line, its words alone: no symbol stands for "Apple's dictionary"
     (author 2026-11-12). */
  const way = element("button", "row-button dictionary-button");
  way.type = "button";
  way.append(element("span", "row-button-label", text.dictionary));
  way.addEventListener("click", () => {
    const word = way.closest(".row")?.querySelector(".row-head .term");
    const box = word?.getBoundingClientRect?.();
    const size = word ? parseFloat(globalThis.getComputedStyle?.(word)?.fontSize) || 0 : 0;
    /* The word's baseline, about a third of its size under the middle. */
    const at = box ? { x: box.left, y: box.top + box.height / 2 + size * 0.33, size } : {};
    tools.dictionary(term, at);
  });
  return buttonRow([way], "dictionary-way");
}

/* A marked passage: the passage and its translation, drawn the way every
   row's first line is, and nothing else the reader did not mark. Saying it
   aloud, web search and card stay; conjugation, synonyms and the two explanation buttons are
   about a word. */
function passageRow(marked, { text, tools, wordLanguage, sentence, translation, wayShown }) {
  const { line, head, main } = newRow("sel");
  head.append(element("span", "term", marked.text));
  showEquivalent(head, [marked.text], marked.meaning);
  rowActions(line, [
    speakButton(tools, text, wordLanguage, marked.text),
    searchButton(tools, text, marked.text),
    markedCardButton(marked, { text, tools, wordLanguage, sentence, translation }),
  ], { text, title: marked.text });
  missingPairNote(main, marked, { text, tools, wayShown });
  return line;
}

/* Picked without a model where Apple has not got the pair: said where the
   meaning would have stood, with the way to the pack — unless a panel above
   already shows it (one button on a sheet, author 2026-11-05). */
function missingPairNote(main, marked, { text, tools, wayShown }) {
  if (!marked.missingPair || marked.meaning) return;
  const [from, to] = marked.missingPair.map((code) => languageLabel(code, tools.reader) || code);
  main.append(element("div", "note muted", text.packMissing(from, to)));
  const way = wayShown ? null : toTranslations({ text, tools });
  if (way) main.append(way);
}

/* The way to the settings' page where the language packs are loaded, under
   a sentence saying one is missing (author 2026-11-05) — where the window
   can open it. It says only that it opens the settings; it opens them at
   that page. */
function toTranslations({ text, tools }) {
  if (!tools?.translations) return null;
  return buttonRow([rowButton(text.settingsOpen, "settings", () => tools.translations())], "to-translations");
}

/* The last panel whose pack is missing: the one that carries the button,
   so that a sheet shows it once however many panels lack a pack. */
const lastWithStatus = (state, status) => state.panels.reduce((last, entry, index) => (entry.status === status ? index : last), -1);

/* A panel nothing came to is read again on a button (author 2026-11-30),
   once under the last such panel, as the settings' way under a missing
   pack: Apple's translation now and then refuses a text it takes a moment
   later. Where the reason a reading failed stands anywhere else — a section,
   or the line under the sheet — the button stands right after it, once
   (author 2026-12-21), and the reason stays until it is pressed. */
function readAgainWay({ text, tools }) {
  if (!tools?.readAgain) return null;
  return buttonRow([rowButton(text.tryAgain, "undo", () => tools.readAgain())], "read-again");
}

/* The longer explanation of a row, asked for by the reader and never by
   itself: the short note is what most readers want, and the longer one is a
   call of its own. A button in the row's corner until it is asked for; the
   paragraph then reads on under the note. `holder` carries `more` and
   `moreStatus` — the picked word on itself, a verb or a term in the reading. */
function moreText(main, holder, { text, reader }) {
  if (!holder) return;
  if (holder.more) {
    main.append(element("div", "explanation more", holder.more));
    /* Written without thinking after all: said, as under a card's notes. */
    if (holder.morePlain) main.append(element("div", "explanation more more-plain", text.morePlain(plainWhy(text, holder.morePlain))));
  } else if (holder.moreStatus === "working") {
    main.append(element("div", "explanation more muted", text.moreWorking));
  } else if (holder.moreStatus && typeof holder.moreStatus !== "string") {
    main.append(element("div", "explanation more more-fault", faultText(reader, holder.moreStatus)));
  }
  exampleLines(main, holder, { text, reader });
}

/* The examples under a row, one to a line: they are read one against the
   other, and a paragraph of them reads as a single sentence. Each is the
   sentence itself and its translation behind it. */
function exampleLines(main, holder, { text, reader }) {
  const examples = holder.examples || [];
  const working = holder.exampleStatus === "working";
  const fault = holder.exampleStatus && typeof holder.exampleStatus !== "string"
    ? holder.exampleStatus
    : null;
  if (!examples.length && !working && !fault) return;
  const box = element("div", "examples");
  for (const one of examples) {
    const line = element("div", "example");
    line.append(element("span", "sentence", one.sentence));
    if (one.translation) line.append(element("span", "rendering", one.translation));
    box.append(line);
  }
  if (working) box.append(element("div", "example muted", text.exampleWorking));
  if (fault) box.append(element("div", "example example-fault", faultText(reader, fault)));
  main.append(box);
}

function moreButton(text, holder, ask) {
  if (!ask || holder?.more || holder?.moreStatus === "working") return null;
  return button(text.more, () => ask(), "more");
}

/* One more example, asked for and never written by itself. Offered whether or
   not the longer explanation stands there: a reader who wants to see the word
   in a sentence does not want a paragraph first.

   Four is the ceiling, and then the button goes: a reader who wants more
   than four sentences about one word wants a dictionary.

   While one is being written the button stays where it is and does nothing:
   a button that vanishes under the pointer on every press and comes back a
   second later looks like something broke. */
function exampleButton(text, holder, ask) {
  if (!ask || !roomForExample(holder?.examples)) return null;
  const working = holder?.exampleStatus === "working";
  const node = button(text.addExample, () => { if (!working) ask(); }, "example");
  if (working) node.setAttribute("aria-busy", "true");
  return node;
}

/* Short mode: the panels hold a dictionary entry instead of a sentence. Each
   line is one translation with a note on register or region, and it can be
   copied straight out — which of three words to use is the question, and the
   line the reader picks is the answer.

   Its words can be picked like those of a sentence: a translation of one
   word is as likely to be the word worth asking about as the word itself. */
function alternativeRow(item, { text, tools, panelLanguage, sentence, sourceLanguage, readerAlternatives, selection, onPick, here, key, gap }) {
  const { line, head } = newRow("");
  const term = element("span", "term");
  markPanel(term, item.text, [], selection, [panelLanguage].filter(Boolean));
  term.dir = writingDirection(panelLanguage);
  watchSelection(term, 0, onPick, key);
  head.append(term);
  /* The meaning there says what it is instead of its note, which beside
     the sentence says little more than "usual". */
  if (here) head.append(element("span", "grammar here", text.inSentence));
  else if (item.note) head.append(element("span", item.gloss ? "grammar gloss" : "grammar", item.note));
  rowActions(line, [
    speakButton(tools, text, panelLanguage, item.text),
    insertButton(tools, text, item.text),
    copyUnlessInserting(tools, text, () => item.text),
    /* Which language the card is worth making in is the panel's, not the
       text's: a reader who types a word of their own language to find out how
       to say it in Spanish is looking at exactly the card worth keeping, and
       judged by the text it would be refused as their own language. */
    cardButton(tools, text, panelLanguage, () =>
      entryCard(item, { panelLanguage, reader: tools.reader, sentence, sourceLanguage, readerAlternatives }), [item.text],
    null, false, "", askFrom(sourceLanguage, tools)),
  ]);
  /* A line left out (gap.js) is covered whole, its field with it (author
     2026-12-15); its note stays shown, the hint to the word (2026-12-16,
     style.css). */
  if (gap) coverGap(line, [line], gap, { text, tools });
  return line;
}

/* Stepping through the words one synonym led to another, the way the title
   bar steps through the kept readings — the same two chevrons, at the right
   end of the area's heading line. Not there until a synonym has been
   clicked: before that there is nowhere to step to. Going back costs no call,
   the entries are all still here. */
function trailButtons(area, { trail, place: at }, text, onStep) {
  if (!trail || !onStep) return;
  const back = button(text.synonymBack, () => onStep(-1), "previous");
  const forward = button(text.synonymForward, () => onStep(1), "next");
  back.disabled = at <= 0;
  forward.disabled = at >= trail.length - 1;
  const steps = element("div", "trail");
  steps.append(back, forward);
  area.querySelector(".label").append(steps);
}

/* The one section the window has to be able to find again after it is drawn:
   the answer to a clicked word, which the reader has to be shown. */
export const MARKED = "marked";

/* A translation, the verbs, the terms or the picked word folded away. A long
   text makes a long sheet, and a reader comparing it with one translation can
   put the rest out of the way. Kept with the reading (`state.folded`), so one
   stepped back to is as it was left; a new reading starts from the last fold
   and a new pick opens the picked word's area again (app.js). The
   window redraws on a fold, because the sections take their markings in the
   panels with them. */
export function foldButton(box, key, { state, text, onFold }) {
  /* Named by its key, for the rules that hold for one section alone. */
  box.dataset.section ||= key;
  const heading = box.querySelector(".label .name");
  if (!heading || !onFold || box.classList.contains("empty")) return;
  const away = !!state.folded?.has(key);
  box.classList.toggle("folded", away);
  const fold = button(away ? text.unfoldPanel : text.foldPanel, () => onFold(key),
    away ? "next" : "open");
  fold.classList.add("fold");
  /* At the far end of the heading, after whatever it says there: in one
     place whatever the name's length, and clear of a pop-up's chevrons. */
  heading.closest(".label").append(fold);
}

/* Where the one reason a reading failed stands, once, at the top of what is
   empty (author 2026-12-06): the first translation panel that has no answer,
   and where Apple's translation filled every panel, the first of the terms
   and the verbs that failed. null where nothing on the sheet can carry it —
   the line under the sheet then does. */
export function faultPlace(state, settings) {
  if (!state?.fault) return null;
  const panel = state.panels.findIndex((entry) => entry.status === "no-answer");
  if (panel !== -1) return { panel };
  if (!explanationsAvailable(settings)) return null;
  const language = state.panels[0]?.code;
  for (const [key, status] of state.short ? [["terms", "words"]] : [["terms", "words"], ["verbs", "verbs"]]) {
    if (showsSection(settings, key, language) && state.status?.[status] && typeof state.status[status] === "object") return { section: key };
  }
  return null;
}

/* One of the sections below the panels. It is visible in every state, because
   an area that disappears while it works reads as one that will never fill.

   The one state it is not visible in is the one where it was never asked
   for. Answers nothing then, and the caller draws no section at all — a
   reading made while the section was switched off has no answer in it and
   never will, so an area standing at "…" would be waiting for something
   nobody is working on. That happens the moment the reader switches a
   section on: the reading on screen was made without it. */
function section({ title, status, rows, empty, text, name, busy, reader, runFault, why = "" }) {
  const working = status === "working" || status === "linking";
  /* What the run put there is either one of its own words for a state or a
     fault — an object with no words in it at all.

     A fault says only that nothing came. The reason belongs to the run and
     not to this section: with a dead endpoint the panels, the verbs and the
     terms all fail on the same address, so it stands once, at the first
     empty place from the top (`why`, see faultPlace). The one exception is
     the picked word. That is the
     answer to something the reader has just this moment done, its area is the
     only place on the sheet that can say anything about it, and it belongs to
     no run — so it carries the whole sentence itself, unless the line under
     the sheet already says the same thing. */
  const sayWhy = name === MARKED && status?.kind !== runFault?.kind;
  const note = working
    ? (status === "linking" ? text.linking : text.searching)
    : status && typeof status !== "string"
    ? (sayWhy ? faultText(reader, status) : why || text.noAnswer)
    : status;

  /* Rows already found stay on screen while the assignment runs: the meanings
     are readable long before the colours arrive. */
  if (rows && rows.length) {
    const box = pane({ title, status: working ? note : "", rows: true, name });
    const body = box.querySelector(".box");
    for (const line of rows) body.append(line);
    return box;
  }

  /* Searching is one line too, the way nothing found is: the area has nothing
     in it yet either, and a box holding "…" under a heading that says it is
     searching said the same thing twice. The picked word keeps its box — it
     is the answer to a click and holds its place for it. */
  const waiting = name !== MARKED;
  if (working) {
    if (waiting) return oneLine(title, name, note);
    return pane({ title, status: note, body: "…", muted: true, plain: true, name });
  }
  /* Held back while folded away: the heading and its fold, nothing asked. */
  if (status === "later") return pane({ title, body: "", muted: true, plain: true, name });
  if (status) return pane({ title, body: note, muted: true, plain: true, name });
  if (!rows) {
    if (!busy) return null;
    if (waiting) return oneLine(title, name, "…");
    return pane({ title, body: "…", muted: true, plain: true, name });
  }
  /* Nothing found is one line, the sentence beside the heading, and nothing
     to fold: a section with nothing in it has nothing to put away. */
  return oneLine(title, name, empty);
}

function oneLine(title, name, words) {
  const line = pane({ title, name });
  line.classList.add("empty");
  line.querySelector(".frame").remove();
  /* The sentence runs on in the name's own line of text, so the two share a
     baseline and the name stands where every other heading does; as a box of
     its own beside it, centred, the larger italic stood lower than the
     capitals. */
  const heading = line.querySelector(".label .name");
  const together = element("span", "empty-line");
  heading.replaceWith(together);
  together.append(heading, element("span", "empty-note", words));
  return line;
}

/* A translation's heading as a choice of another language for this
   reading (panels.js), the name as it was until the pointer rests on it. */
function targetHeading(box, entry, index, { state, settings, text, onTarget, recentTargets, name }) {
  const holder = box.querySelector(".label .name");
  const taken = [...state.panels.map((panel) => panel.code), settings.languages[0]];
  holder.replaceChildren(targetChoice({
    name, current: entry.code, recent: recentTargets, languages: settings.languages, taken,
    reader: settings.languages[0], text, label: text.sourceLanguage, onChoose: (code) => onTarget(index, code),
  }));
}

/* Where there are two panels, the symbol in the translation's heading
   that adds a third, before the fold. */
function addPanelButton(box, state, { settings, text, onTarget, recentTargets }) {
  const label = box.querySelector(".label");
  const taken = [...state.panels.map((panel) => panel.code), settings.languages[0]];
  const add = addChoice({
    recent: recentTargets, languages: settings.languages, taken,
    reader: settings.languages[0], text, onChoose: (code) => onTarget(state.panels.length, code),
  });
  const fold = label.querySelector(".fold");
  if (fold) fold.before(add);
  else label.append(add);
}

/* Answers with what the line above the sheet has to say — the heading of the
   original, which is drawn there rather than here. */
export function renderReading(sheet, state, { settings, tools, edit, onPick, onLookUp, onStep, onFold, onMore, onExample, sentences, onSentence, onSpelling,
                                          onLookedUpIn = null, onTarget = null, onRemoveTarget = null, recentTargets = [] }) {
  const text = labels(settings.languages[0]);
  const heightBefore = pickedHeight(sheet);
  sheet.textContent = "";
  /* The finger's bar is the reading's own: a sheet drawn where nothing is
     picked through it (the first steps' example) leaves it as it is. */
  if (onPick) nameTouchPick(text.lookUpMarked, { label: text.copy, done: text.copied, copy: tools.copy });

  /* Nothing read yet: a first start, a text still being typed, or a run that
     came to nothing. The original field stands either way — it is the field
     the reader writes in — and under it the areas a model would fill, so that
     what is missing can be missed. */
  if (!state || !state.panels.length) {
    /* The sentences around it stand from the first moment of a step: gone
       while the language is being found, they came back a second later
       under a pointer that had meant to press again. */
    sheet.append(originalPane({ text, tools, edit, fresh: true, sentences, onSentence, marked: (box) => {
      box.textContent = edit.draft;
      if (!edit.draft) box.classList.add("muted");
    } }));
    if (!explanationsAvailable(settings)) sheet.append(lockedNote(text, { declined: !!settings.modelDeclined, link: settingsLink(text, "model") }));
    return originalHeading(text, "", edit.editing);
  }

  /* Named here rather than taken from the run. The run wrote the names down
     when it happened, in the interface language of that moment — and a reader
     who changes their first language afterwards gets the new labels around
     panels still headed in the old one. The name a run does carry is worth
     keeping for exactly one case: a language the app does not support, where
     the model supplied the name and there is no code to ask about. */
  const named = (entry) => panelName(entry, settings.languages[0]);

  /* The reason for what is empty, said once (faultPlace); a reader who
     refused sending texts is told where to allow it by the first panel Apple
     could not fill, and the line under the sheet then leaves it out. */
  const reasonAt = faultPlace(state, settings) || {};
  let tryAgainShown = false;
  const declinedAt = settings.modelDeclined
    ? state.panels.findIndex((entry) => ["unsupported", "no-device", "unknown-source"].includes(entry.status))
    : -1;
  const declinedSays = (index) => (index === declinedAt ? text.modelDeclined : text.noAnswer);

  const heading = originalHeading(text, named(state.panels[0]), edit.editing);
  const codes = state.panels.map((entry) => entry.code).filter(Boolean);
  const sourceLanguage = state.panels[0]?.code;
  const sentence = state.panels[0]?.text || "";
  /* The reader's own translation, for the back of a card. */
  const readerIndex = state.panels.findIndex((entry) => entry.code === settings.languages[0]);
  const readerPanel = state.panels[readerIndex];
  const translation = readerPanel?.text || "";
  /* The reader's own entry in short mode, as the back of a card: the
     model's lines, or Apple's translation as one line where it translated
     the words plainly. */
  const readerLines = readerPanel?.alternatives || (state.short && translation ? [{ text: translation }] : undefined);
  /* The sentence a row's card was met in. In short mode the reading is the
     looked-up word, no sentence: the one it was looked up in, where that is
     in its language, or none — and the reader's panel is the word's
     translation, not that sentence's (a card made as it opens asks for
     it). */
  const lookedUpSentence = state.short && state.sentence && !state.sentence.apart ? state.sentence.text || "" : "";
  const rowSentence = state.short ? lookedUpSentence : sentence;
  const rowTranslation = state.short ? "" : translation;

  /* Where a row's word went in the reader's own panel. The run worked this
     out to colour the passage, and a card wants the same answer for another
     reason: it is how the sentence on the back is found. Nothing known means
     no spot — which the card reads as "this translation cannot be cut", and
     a translation of one or two sentences then goes on whole. */
  const column = readerIndex === 1 ? "a" : readerIndex === 2 ? "b" : null;
  const spotOf = (kind, index) => {
    const align = kind === "verbs" ? state.verbAlign : state.wordAlign;
    if (!column || !align) return "";
    const fragments = (align[column] || [])[index];
    if (Array.isArray(fragments)) return fragments.find(Boolean) || "";
    return fragments || "";
  };

  const panelCodes = state.panels.map((entry) => entry.code);
  const changeable = onTarget ? changeablePanels(panelCodes, settings.languages[0]) : [];
  state.panels.forEach((entry, index) => {
    /* The first panel says both what it is and which language it turned out
       to be — the language is a finding, not a setting — and it is the one
       the reader may write in. */
    if (index === 0) {
      sheet.append(originalPane({
        text, tools, edit, entry,
        marked: (body) => markSource(body, state, 0, settings, codes),
        onPick,
        aloud: state.short,
        sentences,
        onSentence,
        spelling: state.short ? state.spelling : null,
        onSpelling,
        lookedUpIn: state.short && state.sentence
          ? {
              ...state.sentence,
              /* The picked word's frame goes with its area, as in a panel. */
              selection: state.selection?.inSentence && !state.folded?.has(MARKED) ? state.selection : null,
              /* Folded away, the term takes its colour with it, as in a panel. */
              terms: state.folded?.has("terms") ? [] : markGroups(fragmentsForSentence(state), "tmark"),
              codes,
              onAlone: onLookedUpIn ? () => onLookedUpIn({ alone: entry.text }) : null,
              onWhole: onLookedUpIn ? () => onLookedUpIn({ whole: state.sentence.text }) : null,
            }
          : null,
        cardWords: state.short && state.lookupBase ? [state.lookupBase] : [],
        card: state.short
          ? () => readingCard({
              text: entry.text,
              sourceLanguage: entry.code,
              reader: tools.reader,
              alternatives: readerLines,
              entry: !!readerPanel?.alternatives,
              verb: lookedUpVerb(state),
              sentence: state.sentence?.apart ? "" : state.sentence?.text || "",
            })
          : null,
      }));
      return;
    }

    /* Who translated it, said outright where it was not the one the reader
       chose — they chose for a reason, and a panel that came from the other
       one would otherwise be read as theirs. Otherwise the window's question
       mark says it (reading-help.js). Quiet, at the far end of the heading,
       where a section says what it is doing. */
    const written = entry.engine && (entry.text || entry.alternatives?.length);
    const box = pane({
      title: named(entry),
      status: written && entry.fallback ? creditLine(text, [["translated", [entry.engine === "device" ? { kind: "device" } : theModel(entry.model)]]]) : "",
    });
    if (changeable.includes(index)) targetHeading(box, entry, index, { state, settings, text, onTarget, recentTargets, name: named(entry) });
    foldButton(box, `panel:${entry.code || entry.name || index}`, { state, text, onFold });
    if (onTarget && index === 1 && canAddPanel(panelCodes)) addPanelButton(box, state, { settings, text, onTarget, recentTargets });
    /* The panel the reader added can be taken away again, before the fold. */
    if (onRemoveTarget && index === state.panels.length - 1) {
      const away = button(text.removeLanguage, () => onRemoveTarget(), "close");
      away.classList.add("fold");
      const fold = box.querySelector(".label .fold");
      if (fold) fold.before(away);
      else box.querySelector(".label").append(away);
    }
    const body = box.querySelector(".box");

    if (entry.status === "waiting") {
      body.textContent = "…";
      body.classList.add("muted");
    } else if (entry.status === "missing") {
      /* A model set up — failed (the reason under the sheet) or not allowed
         on a phone: the pack is the one thing to point at here. Without one,
         the model is named beside it. */
      body.textContent = (settings.modelDeclined || settings.endpoint ? text.packMissing : text.pairMissing)(named(state.panels[0]), named(entry));
      body.classList.add("muted");
      /* Beside the text, not in it: a click in a panel picks a word. Once,
         under the last panel that lacks a pack. */
      const way = index === lastWithStatus(state, "missing") ? toTranslations({ text, tools }) : null;
      if (way) body.after(way);
    } else if (entry.status === "unsupported") {
      /* Apple cannot do this pair at all: no pack to point at. */
      body.textContent = settings.modelDeclined ? declinedSays(index) : text.pairUnsupported(named(state.panels[0]), named(entry));
      body.classList.add("muted");
    } else if (entry.status === "no-answer") {
      /* Why is a state of the run rather than of this panel — one endpoint,
         one model — so the first empty place says it and the others only
         that nothing came (faultPlace). */
      body.textContent = reasonAt.panel === index ? faultText(settings.languages[0], state.fault) : text.noAnswer;
      body.classList.add("muted");
      const way = index === lastWithStatus(state, "no-answer") && !state.busy ? readAgainWay({ text, tools }) : null;
      if (way) { body.after(way); tryAgainShown = true; }
    } else if (entry.status === "old-system") {
      /* The one cause worth naming even to a reader who declined a model:
         nothing but an update helps (author 2026-11-25). */
      body.textContent = text.oldSystem;
      body.classList.add("muted");
    } else if (entry.status === "no-device") {
      body.textContent = settings.modelDeclined ? declinedSays(index) : text.noDevice;
      body.classList.add("muted");
    } else if (entry.status === "unknown-source") {
      body.textContent = settings.modelDeclined ? declinedSays(index) : text.onlyKnownLanguages;
      body.classList.add("muted");
    } else if (entry.status === "alternatives") {
      /* A dictionary entry is still a translation, so it stays in the sheet a
         sentence would have been in — `entries` keeps the field the list of
         rows would otherwise have given up. */
      body.classList.add("rows", "entries");
      body.classList.remove("muted");
      entry.alternatives.forEach((item, line) => {
        /* Folded away, the picked word's area takes its frame with it. */
        const chosen = state.selection?.panel === index && state.selection.entry === line && !state.folded?.has(MARKED);
        body.append(alternativeRow(item, {
          text, tools, panelLanguage: entry.code, sentence: state.panels[0].text,
          /* Looked up in its sentence, the first line is the meaning there. */
          here: line === 0 && !!state.sentence,
          sourceLanguage: state.panels[0].code,
          readerAlternatives: readerLines,
          selection: chosen ? [{ start: state.selection.start, end: state.selection.end }] : null,
          onPick: (choice) => onPick({ ...choice, panel: index, entry: line }),
          key: `entry:${index}:${line}`,
          gap: settings.learn?.gaps && state.gap?.panel === index && state.gap.line === line ? state.gap : null,
        }));
      });
    } else {
      markSource(body, state, index, settings, codes);
      watchSelection(body, index, onPick);
      /* A dictionary entry of one plain line left out: its whole field. */
      if (settings.learn?.gaps && state.short && state.gap?.panel === index) {
        const field = box.querySelector(".frame");
        coverGap(field, [field], state.gap, { text, tools });
      }
      /* In short mode a panel Apple translated plainly is the one line of
         an entry: said aloud and made a card of as a line is. Replacing is
         offered on a translation and not on the original: the original is
         what stands there already. */
      const line = state.short ? { text: entry.text } : null;
      box.querySelector(".frame").append(actions([
        line ? speakButton(tools, text, entry.code, entry.text) : null,
        insertButton(tools, text, entry.text),
        copyUnlessInserting(tools, text, () => entry.text),
        line ? cardButton(tools, text, entry.code, () => entryCard(line, {
          panelLanguage: entry.code, reader: tools.reader, sentence: state.panels[0].text,
          sourceLanguage: state.panels[0].code, readerAlternatives: readerLines,
        }), [line.text], null, false, "", askFrom(state.panels[0].code, tools)) : null,
      ].filter(Boolean)));
    }
    sheet.append(box);
  });

  const locked = !explanationsAvailable(settings);
  /* Whether Apple wrote what stands in the panels: the one line under them
     then says how far to trust it. */
  const byDevice = state.panels.some((entry) => entry.engine === "device");
  /* The longer explanations of verbs and terms, kept with the reading by
     section and place. */
  const moreOf = (kind, index) => state.more?.[`${kind}:${index}`] || null;
  const context = { text, tools, sourceLanguage, sentence: rowSentence, translation: rowTranslation, spotOf, moreOf, onMore,
                    gap: settings.learn?.gaps && !state.short ? state.gap : null,
                    onExample, reader: settings.languages[0] };

  /* A section the reader switched off is not there at all — not empty, not
     locked. The middle setting, and the default, leaves it out for a text in
     their own language: somebody reading German as a German wants the
     translation, not a verb table of words they have known since they were
     four.

     And nothing at all without a language: a verb table and a list of
     difficult words are about one, so the run does not ask for either. Drawn
     all the same they would stand at "…" for as long as the reading does. */
  const reasonSaid = (key) => (reasonAt.section === key ? faultText(settings.languages[0], state.fault) : "");
  /* The way to try again, once, after the reason (readAgainWay). */
  const tryAgainAfter = (drawn) => {
    if (tryAgainShown || state.busy || !state.fault || !drawn) return drawn;
    const way = readAgainWay({ text, tools });
    if (way) { drawn.after(way); tryAgainShown = true; }
    return drawn;
  };
  const appendLocked = ({ short = false }) => {
    const note = lockedNote(text, { device: byDevice, short, declined: !!settings.modelDeclined, said: declinedAt !== -1, link: settingsLink(text, "model") });
    if (note) sheet.append(note);
  };
  const about = (section) => showsSection(settings, section, sourceLanguage);
  const appendSection = (options) => {
    const drawn = section(options);
    if (drawn) sheet.append(drawn);
    if (options.why) tryAgainAfter(drawn);
    return drawn;
  };
  /* Where no area carries the reason, the line under the sheet does, and
     the way to try again stands at the sheet's end, right above it. */
  const tryAgainAtEnd = () => {
    if (!tryAgainShown && !state.busy && state.fault) {
      const way = readAgainWay({ text, tools });
      if (way) { sheet.append(way); tryAgainShown = true; }
    }
    return heading;
  };

  /* The word the reader picked, wherever they picked it. The heading says
     which panel that was, the way the first one says what language the
     reading turned out to be: the same word is asked about differently in
     each of them, and nothing else on the sheet says which one was clicked. */
  const appendMarked = () => {
    const marked = state.marked;
    const panel = state.panels[state.selection.panel];
    /* Picked in a sentence of another language than the looked-up word. */
    const ownSentence = state.selection.inSentence && state.sentence?.apart ? { code: state.sentence.code } : null;
    const wordLanguage = (ownSentence || panel)?.code;
    /* A word picked out of a dictionary line stands in that line, not in a
       sentence of the panel's. */
    const picked = state.selection.entry;
    /* In short mode a word picked in a panel or a dictionary line stands
       in no sentence of its own: the looked-up word's sentence where it
       was picked among the looked-up words, none otherwise. */
    const pickedFrom = state.selection.inSentence
      ? state.sentence?.text
      : state.short ? (state.selection.panel === 0 && picked == null ? lookedUpSentence : "")
        : picked == null ? panel?.text : panel?.alternatives?.[picked]?.text;
    const named_ = ownSentence || panel ? named(ownSentence || panel) : "";
    const area = pickedArea({
      marked,
      title: named_ ? `${text.marked} · ${named_}` : text.marked,
      status: state.markedStatus,
      runFault: state.fault,
      term: state.selection.term,
      text, tools, wordLanguage,
      sentence: pickedFrom || "",
      translation: state.selection.inSentence ? "" : rowTranslation, onLookUp, onMore, onExample, onStep,
      reader: settings.languages[0],
      wayShown: lastWithStatus(state, "missing") !== -1 && !!tools?.translations,
      busy: state.busy,
      trail: state.markedTrail, place: state.markedPlace,
      folds: { state, text, onFold },
      heightBefore,
    });
    if (area) sheet.append(area);
  };

  const fold = (drawn, key) => {
    if (drawn) foldButton(drawn, key, { state, text, onFold });
  };

  /* Short mode: no verb table, and one term at most — the looked-up words,
     or the fixed expression in their sentence they belong to, explained
     where they are hard enough for this reader. A word picked out of the
     reading or out of the entry's lines is still worth asking about, and
     that area is drawn here like anywhere else. Locked, the panels hold the
     device's plain translation, and the one line says what a model adds. */
  if (state.short) {
    if (locked) {
      /* The looked-up words' row, as far as Apple answers it (run.js). */
      if (about("terms") && state.words?.[0]?.device) {
        const [word] = state.words;
        fold(appendSection({
          title: text.term,
          status: "",
          rows: [termRow(word, 0, context, { shade: "tmark0", entryAbove: true })],
          empty: text.noTerm,
          text,
          reader: settings.languages[0],
          busy: state.busy,
        }), "terms");
      }
      /* A word picked without a model is answered as far as that goes. */
      if (state.selection && state.marked?.bare) appendMarked();
      appendLocked({ short: true });
      return heading;
    }
    if (about("terms")) {
      fold(appendSection({
        title: text.term,
        status: state.status.words,
        rows: state.words && state.words.map((word, index) =>
          termRow(word, index, context, { shade: "tmark0", entryAbove: !differsFromLookup(state, word) })),
        empty: text.noTerm,
        why: reasonSaid("terms"),
        text,
        reader: settings.languages[0],
        busy: state.busy,
      }), "terms");
    }
    if (state.selection) appendMarked();
    return tryAgainAtEnd();
  }

  /* Without a model the verbs and the terms are not drawn: they come from
     one. A picked word is, as far as the aligner and Apple answer it. One
     line under the panels says what a model adds. */
  if (locked) {
    if (state.selection && state.marked?.bare) appendMarked();
    appendLocked({});
    if (settings.learn?.gaps) drawGap(sheet, state, { text, tools });
    return heading;
  }
  /* First of the three, because it answers what the reader has just done. */
  if (state.selection) appendMarked();

  /* A section held back while folded is asked for once it is opened: open,
     it is on its way. */
  const held = (status, key) => (status === "later" && !state.folded?.has(key) ? "working" : status);

  /* Both sections are chosen by the reader's level in a foreign text, and
     an empty one says so: "keine über B2-Niveau gefunden". */
  const source = state.source?.code;
  const level = source && source !== settings.languages[0] ? (settings.levels || {})[source] : "";

  if (about("terms")) {
    fold(appendSection({
      title: text.terms,
      status: held(state.status.words, "terms"),
      rows: state.words && state.words.map((word, index) => termRow(word, index, context, { entryAbove: wholeText(state, word) })),
      empty: level ? text.noneAbove(level) : text.noTerms,
      why: reasonSaid("terms"),
      text,
      reader: settings.languages[0],
      busy: state.busy,
    }), "terms");
  }

  if (about("verbs")) {
    fold(appendSection({
      title: text.verbs,
      status: held(state.status.verbs, "verbs"),
      rows: state.verbs && state.verbs.map((verb, index) => verbRow(verb, index, context)),
      empty: level ? text.noneAbove(level) : text.noVerbs,
      why: reasonSaid("verbs"),
      text,
      reader: settings.languages[0],
      busy: state.busy,
    }), "verbs");
  }

  if (settings.learn?.gaps) drawGap(sheet, state, { text, tools });
  return tryAgainAtEnd();
}
