/* A card's parts as fields to write in: the word, its meanings one by one,
   the notes, the sentence it was read in, and its examples. One form for a
   card being made (card-view.js) and a card being corrected in the
   vocabulary (learn-view.js), so a card looks the same before it is kept
   and after.

   A meaning and an example are each a field of their own; a plus in the
   heading adds one — written by the model where there is one (`suggest`),
   the field waiting for it — a cross beside one takes it away, and one
   emptied is gone when the caret leaves it. A part with nothing in it is
   only its heading and its plus, so a card shows what it holds; while the
   card is being improved, the parts still to come wait in their places, so
   little moves when they arrive. Nothing here knows what becomes of the
   card. */

import { isSupported, languageLabel, withoutArticle, writingDirection } from "../languages/index.js";
import { addChoice, languageList, popupChoice, targetChoice } from "./language-choice.js";
import { button, element, nameButton, select, sentence } from "./elements.js";
import { EXAMPLES_MADE, EXAMPLES_WITH_SENTENCE, MAX_EXAMPLES, MAX_MEANINGS } from "../examples.js";
import { bareMeanings, lineOf } from "../card.js";
import { onPhone } from "../system.js";
import { allowKeyboard } from "../platform/env.js";
import { headwordOf, headwordsOf, separable } from "../memory.js";
import { helpMark } from "./help-mark.js";
import { icon } from "./icons.js";
import { plainWhy } from "./labels.js";

/* How long typing rests before the word's base form is asked: long
   enough that a word being typed is not asked about letter by letter,
   since every question goes to the model (author 2026-11-19); leaving the
   field asks at once. */
export const BASE_WAIT_MS = 1500;

/* How far a field may grow before it scrolls after all, in lines and in the
   line height the stylesheet gives it. */
const MOST_LINES = 12;

/* The arrow in a field's corner: as far in as a cross stands, and left of
   one where a cross stands in that corner already. */
const GO_INSET = 5;
const CROSS_ROOM = 28;
const LINE = 19;

/* The word side's heading, where the card may be in more than one language:
   the language names to choose from, in the heading's own place and look.
   The choice is written into the card, so everything reading the card
   afterwards — the questions the fields ask, Anki — takes the language shown. */
function languageChoice(card, { text, reader, box, onLanguage }) {
  /* The reader's own languages, then the others with a pack, then under a
     line and its heading those without, as every language list draws them. */
  const own = (card.ownChoices || []).filter((code) => card.choices.includes(code));
  const node = own.length
    ? languageList([own, card.choices.filter((code) => !own.includes(code) && isSupported(code)),
      card.choices.filter((code) => !own.includes(code) && !isSupported(code))], { current: card.termLanguage, reader, text })
    : select(card.choices.map((code) => ({ value: code, label: languageLabel(code, reader) })), card.termLanguage);
  node.value = card.termLanguage;
  const holder = element("span", "card-language");
  const shown = popupChoice(holder, { name: languageLabel(card.termLanguage, reader), list: node, label: text.cardLanguage });
  node.addEventListener("change", () => {
    card.termLanguage = node.value;
    shown.textContent = languageLabel(node.value, reader);
    box.dir = writingDirection(card.termLanguage);
    /* Remembered, so the next blank card starts there; the card is made
       anew in it where it was made (card-view.js). */
    onLanguage?.(node.value);
  });
  return holder;
}

/* The model's suggestions for a plus, told which languages the card's two
   sides are in now — the reader may switch the word side's. */
export const withSides = (suggest, card, worded = (error) => error?.message || "") => ({
  meaning: suggest.meaning && ((parts, language) => suggest.meaning(parts, card, language)),
  example: suggest.example && ((parts) => suggest.example(parts, card)),
  hook: suggest.hook && ((parts) => suggest.hook(parts, card)),
  /* The notes, on their AI button: a failure worded where it happens. */
  note: suggest.note && ((parts) => suggest.note(parts, card).catch((error) => {
    throw new Error(worded(error), { cause: error });
  })),
});

/* The third language a card is given on its globe (author 2026-11-22):
   the reader's third, else the first of theirs the card is not in; none
   where every language of theirs is on it. */
export function thirdLanguageFor(card, languages = []) {
  const taken = [card.termLanguage, card.meaningLanguage];
  return [languages[2], languages[1], ...languages.slice(3)].find((code) => code && !taken.includes(code)) || "";
}

/* How many words a field holds: a typo is looked for up to three, as in
   the dictionary mode. */
const SPELLED_WORDS = 3;
const wordsIn = (value) => String(value || "").trim().split(/\s+/).filter(Boolean).length;

/* `card` says which languages the two sides are in (and, for a blank card,
   which the word side may be switched between); `parts` is what the fields
   hold at first; `noteHint` is a line under the notes. `suggest`, where a
   model can be asked, writes a meaning (`meaning(parts)`, a line) or an
   example (`example(parts)`, a sentence and its translation) for a plus. */
/* `languages` are the reader's, for the third language; `correct` finds a
   typo in a word or meaning the reader wrote (card-improver.js,
   spellerFor). */
export function cardForm(card, parts, { text, reader, onLanguage, noteHint = "", suggest = null, mostLines = MOST_LINES, explainedAt = 0, findBase = null, fill = null, onFault = null, check = null, languages = [], correct = null, examplesOnArrow = false, metAs = "" }) {
  const node = element("div", "card-form");
  const heard = new Set();
  const changed = () => { for (const handler of heard) handler(); };
  let locked = false;

  /* A field grows with what is written in it instead of scrolling inside a
     fixed height: a field that hides the end of its own line hides exactly
     what was just typed. Said here rather than in the stylesheet, because
     `field-sizing: content` does nothing in a WKWebView. Up to a point: the
     window scrolls as a whole. */
  const fit = (box, inRow) => {
    box.style.height = "auto";
    /* Measured on its own: beside a note in a row of two it would stretch
       to the row while it has no height, and a word made shorter stayed
       as tall as it had been (author 2026-11-19). Only there: in a column
       the same shrank it to a textarea's own narrow width, and its text,
       wrapped there, stood a line too tall (author 2026-11-19). */
    if (inRow) box.style.alignSelf = "start";
    /* The height set is the border box, and `scrollHeight` stops at the
       padding. */
    const style = box.ownerDocument.defaultView.getComputedStyle(box);
    const px = (value) => parseFloat(value) || 0;
    const borders = px(style.borderTopWidth) + px(style.borderBottomWidth);
    const padding = px(style.paddingTop) + px(style.paddingBottom);
    const line = px(style.lineHeight) || LINE;
    /* Counted in whole lines, the fewest that hold the text, so a field
       of one line is exactly one line tall: `scrollHeight` is rounded, and
       on a phone, under the sheet's zoom, it and the height set are not
       counted alike — an empty field twitched with its first letter, and
       three lines of notes stood in the room of four (author 2026-11-19).
       Whether the text fits is asked of the field itself, its two heights
       compared in one measure. */
    const tall = (lines) => `${lines * line + padding + borders}px`;
    let lines = 1;
    box.style.height = tall(1);
    /* Text that runs over runs over by a line; less is rounding. */
    while (lines < mostLines && box.scrollHeight > box.clientHeight + line / 2) box.style.height = tall(++lines);
    if (inRow) box.style.alignSelf = "";
    return parseFloat(box.style.height) || 0;
  };
  /* A word or meaning and its note are one field split in the middle
     (author 2026-11-22): both halves as tall as the taller one. A half
     not drawn — a note while its meaning is being written — is passed. */
  const grow = (box) => {
    const row = box.parentElement?.classList.contains("card-noted") ? box.parentElement : null;
    if (!row) return void fit(box, false);
    const halves = [...row.children].filter((one) => one.tagName === "TEXTAREA" && one.getClientRects().length);
    if (!halves.includes(box)) return void fit(box, true);
    const most = Math.max(...halves.map((one) => fit(one, true)));
    for (const one of halves) one.style.height = `${most}px`;
  };

  /* A field's height follows its own width: narrower, its lines wrap
     again, and wider, they unwrap — a field measured before its row had
     settled stood a line too tall (author 2026-11-19). */
  const widths = new WeakMap();
  const sized = typeof ResizeObserver === "function" ? new ResizeObserver((seen) => {
    for (const { target, contentRect } of seen) {
      const now = Math.round(contentRect.width);
      /* Hidden, it is measured again once it shows, at whatever width:
         notes written while their part was folded stood a line tall. */
      if (!now) {
        widths.delete(target);
        continue;
      }
      if (now === widths.get(target)) continue;
      widths.set(target, now);
      grow(target);
    }
  }) : null;

  /* Fields the reader typed into since they were last checked for a typo. */
  const typed = new WeakSet();
  function boxOf(value, { dir = "ltr", placeholder = "", kind = "", aside = false, word = false, arrow = false } = {}) {
    const box = element("textarea");
    /* A note beside a field is no field of the card's own. */
    box.className = aside ? "card-aside" : `card-box${kind ? ` ${kind}` : ""}`;
    /* A word, a meaning and a note start as a dictionary writes them, not
       as a sentence does: no capital put in by the keyboard (author
       2026-11-22). */
    if (word || aside) box.setAttribute("autocapitalize", "none");
    if (word) box.addEventListener("input", () => typed.add(box));
    /* On a phone a field with an arrow has it as the keyboard's return key
       too, and the key says so, as the reading's field does (author
       2026-11-22). */
    if (arrow && onPhone()) {
      box.enterKeyHint = "go";
      box.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || event.isComposing || event.shiftKey) return;
        event.preventDefault();
        if (box.value.trim() && goes(box)) translateFrom(box);
        box.blur();
      });
    }
    box.value = value || "";
    box.dir = dir;
    box.spellcheck = false;
    box.rows = 1;
    box.readOnly = locked;
    if (placeholder) box.placeholder = placeholder;
    sized?.observe(box);
    box.addEventListener("input", () => { grow(box); changed(); });
    /* Left, it settles to what it holds, its neighbour in the row too. */
    box.addEventListener("blur", () => grow(box));
    return box;
  }

  function section(kind = "") {
    const wrap = element("div", `card-field${kind ? ` ${kind}` : ""}`);
    const head = element("div", "card-field-head");
    wrap.append(head);
    return { wrap, head, name: (title) => head.append(element("span", "name", title)) };
  }

  const termDirection = () => writingDirection(card.termLanguage);

  /* The word. */
  const term = section();
  const termBox = boxOf(parts.term, { dir: termDirection(), placeholder: text.vocabularyWord, word: true, arrow: true });
  /* Beside the word and each meaning, a note of its own — a field, a
     region, a register — as the dictionary mode shows one in grey (author
     2026-11-17). */
  const asideOf = (value) => boxOf(value, { placeholder: text.cardAside, aside: true });
  const termAside = asideOf(parts.termNote);
  const termRow = element("div", "card-noted");
  termRow.append(termBox, termAside);
  const choosing = Array.isArray(card.choices) && card.choices.length > 1;
  /* The side being learned says so (author 2026-11-22): "Lernen ·
     Spanisch". */
  if (choosing) {
    const named = element("span", "name card-learning", `${text.cardLearning} · `);
    named.append(languageChoice(card, { text, reader, box: termBox, onLanguage }));
    term.head.append(named);
  }
  else term.name(card.termLanguage ? `${text.cardLearning} · ${languageLabel(card.termLanguage, reader)}` : text.cardTerm);
  term.wrap.append(termRow);

  /* The word is its base form (author 2026-11-19): what the vocabulary
     finds the card by. Where the reader wrote it in another form, a line
     under it suggests the base form, with a link that puts it in and a
     question mark saying why, in the look of a corrected word in a
     reading. Kept as the reader wrote it, the card is found by what it
     says, and nothing is kept beside it. Asked anew once typing rests, of
     the model or Apple (`findBase`); the base form also tells a card kept
     already while this one is written, and while one is, its line stands
     in this one's place (`quietBase`). */
  const hint = element("div", "card-base card-notice");
  const said = element("p", "card-notice-line");
  const words = element("span", "card-notice-text");
  /* The base form itself the link that puts it in (author 2026-12-13), as
     a corrected word's line has the word. */
  const take = element("button", "text-link card-base-take card-base-value");
  take.type = "button";
  /* Where a card is kept under the base form, said in the line: taken,
     the word is that card's, and saving joins the two. */
  const keptThere = element("span", "card-base-kept", text.cardBaseKept);
  const keptApart = element("span", "", ". ");
  keptThere.hidden = keptApart.hidden = true;
  words.append(element("span", "card-base-name", text.cardBase), ": ", take, keptApart, keptThere);
  /* Why, floating over the line as the reviews' answers are explained. */
  /* Where taking it joins a kept card, the question mark also says what
     joining does. */
  const joinAbout = element("p", "card-base-about card-join-about", text.cardJoinAbout);
  joinAbout.hidden = true;
  const why = helpMark(text.cardBaseWhy, element("p", "card-base-about", text.cardBaseAbout), joinAbout);
  why.classList.add("card-notice-why");
  said.append(icon("baseForm"), words, why);
  hint.append(said);
  hint.hidden = true;
  if (findBase) term.wrap.append(hint);
  /* The word put in its base form as the card opened, by the model or
     Apple, said under it as a corrected word is in a reading (author
     2026-12-13): the form it was met in a link that puts it back, an
     article put before it too, which can be wrong as well. Put back, the
     base form's line above offers it the other way. Gone once the word is
     written otherwise, or the card is in another language than it was met
     in. A card corrected was met nowhere here (`metAs` empty). */
  const met = String(metAs || "").trim();
  const metIn = card.termLanguage;
  let madeTerm = "";
  const based = element("div", "card-based card-notice");
  const basedLine = element("p", "card-notice-line");
  const basedWords = element("span", "card-notice-text");
  const putBack = element("button", "text-link card-based-back", met);
  putBack.type = "button";
  const basedSaid = text.cardBasedFrom(met);
  const metAt = basedSaid.indexOf(met);
  if (metAt < 0) basedWords.append(basedSaid, " ", putBack);
  else basedWords.append(basedSaid.slice(0, metAt), putBack, basedSaid.slice(metAt + met.length));
  /* The same question mark as the base form's line above. */
  const basedWhy = helpMark(text.cardBaseWhy, element("p", "card-base-about", text.cardBaseAbout));
  basedWhy.classList.add("card-notice-why");
  basedLine.append(icon("baseForm"), basedWords, basedWhy);
  based.append(basedLine);
  const sameWord = (one, other) => String(one || "").trim().toLowerCase() === String(other || "").trim().toLowerCase();
  const drawBased = () => {
    const changedFromMet = !!met && !!madeTerm && !sameWord(madeTerm, met);
    const stillAsMade = termBox.value === madeTerm && card.termLanguage === metIn;
    based.hidden = !(changedFromMet && stillAsMade);
    /* Under the word once there is something to say, the base form's line
       beside it. */
    if (based.hidden || based.isConnected) return;
    if (hint.isConnected) hint.after(based);
    else term.wrap.append(based);
  };
  termBox.addEventListener("input", drawBased);
  let quiet = false;
  const bare = (word) => headwordOf(card.termLanguage, word);
  let base = String(parts.base || "").trim();
  let baseFor = base ? bare(parts.term) : "";
  let asking = null;
  let timer = 0;
  /* The word the dictionaries saw no typo in, and the one being looked at. */
  let gated = "";
  let gating = "";
  /* While the word is said to be in another language, nobody is asked
     its base form: it is asked once the word is put right. */
  let wordSlipped = false;
  /* Whether the meanings are being filled from the word (below). */
  let meaningsFilling = () => false;
  const known = () => !!base && baseFor === bare(termBox.value);
  /* The word wants its base form where that is another word, where it
     brings an article the word lacks ("gato", "el gato"; author
     2026-11-22), or where it names a person's two forms and the word only
     one of them. */
  const articled = (word) => {
    const said = String(word || "").trim().replace(/^([^\s/]+)\/[^\s/]+\s+/, "$1 ");
    return withoutArticle(card.termLanguage, said) !== said;
  };
  const wantsBase = () => {
    const own = headwordsOf(card.termLanguage, termBox.value);
    if (!own.includes(bare(base))) return true;
    if (articled(base) && !articled(termBox.value)) return true;
    if (/\//.test(base) && !/\//.test(termBox.value)) return true;
    const both = headwordsOf(card.termLanguage, base);
    return both.length > own.length && own.every((one) => both.includes(one));
  };
  const drawBase = () => {
    hint.hidden = quiet || !findBase || !known() || !wantsBase();
    take.textContent = base;
  };
  const askBase = () => {
    clearTimeout(timer);
    timer = 0;
    const word = termBox.value.trim();
    if (!findBase || !word || !card.termLanguage || wordSlipped) {
      asking = null;
      return;
    }
    /* Meanings on their way from the word, or to come from it once the
       word is left, are waited for to be asked with: asked
       before them, "guanches" was "guanche", and once they stood, "el/la
       guanche" — two suggestions in a row (author 2026-11-19). */
    if (meaningsFilling() || (fill && !locked && !meaningsNow() && termBox.ownerDocument.activeElement === termBox)) {
      timer = setTimeout(askBase, BASE_WAIT_MS);
      return;
    }
    /* A word typed is first looked at for a typo, once it is left: its
       base form is asked of the word meant (author 2026-11-22). */
    if (correct && typed.has(termBox) && termBox.ownerDocument.activeElement === termBox && gated !== word) {
      /* Where the dictionaries alone (`correct.suspect`, no model) see no
         typo in it, it is asked while typing rests, the field not left
         (author 2026-11-23): the line then stands before the arrow's
         translation does. */
      if (correct.suspect && gating !== word) {
        gating = word;
        Promise.resolve().then(() => correct.suspect(word, card.termLanguage)).catch(() => true).then((suspect) => {
          if (gating === word) gating = "";
          if (suspect || termBox.value.trim() !== word) return;
          gated = word;
          if (timer) askBase();
        });
      }
      timer = setTimeout(askBase, BASE_WAIT_MS);
      return;
    }
    if (spelling.has(termBox)) {
      asking = spelling.get(termBox).then(() => {
        asking = null;
        if (!timer) askBase();
      });
      return;
    }
    const wanted = bare(word);
    /* Asked with the card's meanings, which tell an adjective that can
       name a person from a noun: "ingenua" is no "el ingenuo / la
       ingenua" where its meaning is "naiv" (author 2026-11-19). */
    askedWith = meaningsNow();
    const sides = { meaning: askedWith, meaningLanguage: card.meaningLanguage || "" };
    const one = asking = Promise.resolve(findBase(card.termLanguage, word, sides)).catch(() => "").then((found) => {
      if (one !== asking || bare(termBox.value) !== wanted) return;
      /* Nothing said: no base form of its own, and the word's own forms
         are what it is found by (memory.js). */
      base = String(found || "").trim();
      baseFor = wanted;
      asking = null;
      drawBase();
      changed();
    });
  };
  const termChanged = () => {
    if (baseFor === bare(termBox.value)) return drawBase();
    hint.hidden = true;
    clearTimeout(timer);
    asking = new Promise(() => {});
    timer = setTimeout(askBase, BASE_WAIT_MS);
  };
  termBox.addEventListener("input", termChanged);
  /* Another language for the word: its base form is that language's. */
  term.head.querySelector("select")?.addEventListener("change", () => {
    baseFor = "";
    termChanged();
  });
  /* The meanings written or changed by the reader, the base form is asked
     again once typing rests: what they say may make the word a noun or
     none. */
  let askedWith = null;
  const meaningsNow = () => bareMeanings(meaningText());
  const meaningsChanged = () => {
    if (!findBase || !termBox.value.trim() || meaningsNow() === askedWith) return;
    if (askedWith === null && !meaningsNow()) return;
    clearTimeout(timer);
    timer = setTimeout(askBase, BASE_WAIT_MS);
  };
  /* Taken, the base form's meanings are written anew, as the word's arrow
     writes them, the text's sentence telling the sense (author
     2026-11-23): those of another form may be wrong for it. Not where only
     an article or a person's other form came, the word being the same,
     nor where a kept card is joined, whose meanings it takes. */
  take.addEventListener("click", () => {
    if (locked || !base) return;
    const before = termBox.value;
    const joins = !keptThere.hidden;
    termBox.value = base;
    baseFor = bare(base);
    grow(termBox);
    drawBase();
    changed();
    drawBased();
    const same = headwordsOf(card.termLanguage, before).some((one) => headwordsOf(card.termLanguage, base).includes(one));
    if (!same && !joins) writeMeaningsFrom(base, { sentence: sentenceBox.value.trim() });
  });
  /* Put back, the meanings are written anew for the form met, as taking
     the base form writes them for it (author 2026-12-13); not where only an
     article went. */
  putBack.addEventListener("click", () => {
    if (locked) return;
    const same = headwordsOf(card.termLanguage, met).some((one) => headwordsOf(card.termLanguage, madeTerm).includes(one));
    termBox.value = met;
    base = madeTerm;
    baseFor = bare(met);
    grow(termBox);
    drawBase();
    drawBased();
    changed();
    if (!same) writeMeaningsFrom(met, { sentence: sentenceBox.value.trim() });
  });

  /* A list of fields that grows by a plus, and shrinks by a cross or by
     emptying one. `make` builds an item's fields, `write` puts a value into
     them; each item stands with its cross beside it. */
  function listOf(holder, { make, isEmpty, write, removeLabel, keepOne }) {
    const tidy = (item) => {
      if ((!keepOne || holder.children.length > 1) && isEmpty(item) && !item.contains(item.ownerDocument.activeElement)) {
        item.remove();
        changed();
      }
    };
    const add = (value) => {
      const item = element("div", "card-item");
      const fields = make(value);
      const gone = button(removeLabel, () => {
        if (keepOne && holder.children.length < 2) return;
        item.remove();
        changed();
      }, "close");
      gone.classList.add("card-remove");
      item.append(fields, gone);
      item.addEventListener("focusout", () => setTimeout(() => tidy(item), 0));
      holder.append(item);
      return item;
    };
    /* Filled into the fields already standing, as far as they go: a field
       being written in is not taken from under its caret. */
    const fill = (values) => {
      const standing = [...holder.children];
      values.forEach((value, index) => (standing[index] ? write(standing[index], value) : add(value)));
      for (const extra of standing.slice(values.length)) extra.remove();
    };
    return { add, fill, write };
  }
  /* While the card is being improved its pluses wait: what improving
     brings takes the fields over, a suggestion with them. */
  const pluses = [];
  const plus = (label, onAdd) => {
    const control = button(label, () => { if (!locked) onAdd(); }, "add");
    control.classList.add("card-add");
    pluses.push(control);
    return control;
  };

  /* Two meanings or two examples change places on a button left of the
     plus, drawn only while there are exactly two (author 2026-11-19): with
     one there is nothing to swap, with three a swap says not which. */
  const swaps = [];
  const swap = (label, holder) => {
    const control = button(label, () => {
      if (locked || holder.children.length !== 2) return;
      holder.insertBefore(holder.children[1], holder.children[0]);
      changed();
    }, "swap");
    control.classList.add("card-swap");
    const check = () => { control.hidden = holder.children.length !== 2; };
    new holder.ownerDocument.defaultView.MutationObserver(check).observe(holder, { childList: true });
    check();
    swaps.push(control);
    return control;
  };

  /* A plus that asks the model: the field it opened shows that a
     suggestion is being written, but stays the reader's to write in
     (author 2026-11-30) — a further meaning is asked with thinking, and
     nobody waits seconds to type their own. What came is written only
     where the reader wrote nothing meanwhile; nothing found leaves it
     empty for the reader. */
  async function suggested(boxes, ask, put) {
    const plainAgain = (box) => {
      if (!box.classList.contains("suggesting")) return;
      box.placeholder = box.dataset.placeholder || "";
      box.classList.remove("suggesting");
    };
    const typed = () => boxes.forEach(plainAgain);
    for (const box of boxes) {
      box.dataset.placeholder = box.placeholder;
      box.placeholder = text.cardSuggesting;
      box.classList.add("suggesting");
      box.addEventListener("input", typed);
    }
    /* The caret in it at once, to write without waiting — not on a phone,
       where the keyboard would come up over a field nobody touched. */
    if (!onPhone() && !locked) boxes[0].focus();
    const answer = await Promise.resolve().then(() => ask(values())).catch(() => null);
    for (const box of boxes) {
      box.removeEventListener("input", typed);
      plainAgain(box);
    }
    const written = !!answer && boxes.every((box) => !box.value.trim());
    if (written) put(answer);
    for (const box of boxes) grow(box);
    changed();
    if (!boxes[0].isConnected || locked) return;
    if (written && document.activeElement === boxes[0]) boxes[0].select();
    /* On a phone, nothing came: the reader writes it, the keyboard asked
       for now the tap is past. */
    else if (onPhone() && !boxes[0].value && !boxes.includes(document.activeElement)) {
      await allowKeyboard();
      boxes[0].focus();
    }
  }

  /* Its meanings, each a field. */
  const meaning = section();
  meaning.name((card.meaningLanguage && languageLabel(card.meaningLanguage, reader)) || text.cardMeaning);
  const meaningList = element("div", "card-list");
  /* A meaning and its note, one field split in two (author 2026-11-22). */
  const meaningPair = (item) => [item.querySelector(".card-noted > .card-box"), item.querySelector(".card-aside")];
  const meaningRows = (holder, kind, keepOne) => listOf(holder, {
    make: (value) => {
      const { text: said, note: aside } = lineOf(value);
      const row = element("div", "card-noted");
      /* Named as the vocabulary's columns are, beside a note that is named
         too (author 2026-12-17). */
      const placeholder = kind === "card-meaning" ? text.vocabularyMeaning : "";
      row.append(boxOf(said, { kind, placeholder, word: true, arrow: kind === "card-meaning" }), asideOf(aside));
      return row;
    },
    isEmpty: (item) => meaningPair(item).every((box) => !box.value.trim()),
    write: (item, value) => {
      const [said, aside] = meaningPair(item);
      const parts = lineOf(value);
      said.value = parts.text;
      aside.value = parts.note;
    },
    removeLabel: text.cardRemoveMeaning,
    keepOne,
  });
  const meanings = meaningRows(meaningList, "card-meaning", true);
  /* Each meaning with its note, `{ text, note }`, kept apart. */
  const linesOf = (holder) => [...holder.children].map((item) => {
    const [said, aside] = meaningPair(item);
    return lineOf({ text: said.value, note: aside.value });
  }).filter((line) => line.text);
  const meaningText = () => linesOf(meaningList);
  const meaningPlus = plus(text.cardAddMeaning, () => {
    const item = meanings.add("");
    const box = item.querySelector(".card-meaning");
    grow(box);
    if (suggest?.meaning && termBox.value.trim()) {
      suggested([box], suggest.meaning, (line) => meanings.write(item, line));
    } else box.focus();
  });
  meaning.head.append(swap(text.cardSwap, meaningList), meaningPlus);
  meaning.wrap.append(meaningList);

  /* A third language, added on the globe in the reader's own side's
     heading (author 2026-11-22): its meanings under its name, kept with
     the card and shown with its own, never asked as a way of their own.
     The reader's third language first; its heading changes it to any
     language not on the card, its cross takes it off. Added, its
     meanings are written from the word, as the word's arrow writes the
     card's own. */
  const third = section("card-third");
  const thirdList = element("div", "card-list");
  /* Each meaning goes by its own cross, the only one too, and the language
     with the last (author 2026-11-22: no cross in its heading). */
  const thirdItems = meaningRows(thirdList, "card-third-meaning", false);
  const thirdText = () => linesOf(thirdList);
  let thirdLanguage = "";
  const thirdName = element("span", "card-third-name");
  /* Its plus writes a further meaning as the card's own plus does, in the
     third language, told the ones it has (author 2026-11-25). */
  const thirdPlus = plus(text.cardAddMeaning, () => {
    const item = thirdItems.add("");
    const box = item.querySelector(".card-third-meaning");
    grow(box);
    if (suggest?.meaning && thirdLanguage && termBox.value.trim()) {
      const language = thirdLanguage;
      suggested([box], (parts) => suggest.meaning({ ...parts, meanings: thirdText() }, language), (line) => thirdItems.write(item, line));
    } else box.focus();
  });
  third.head.append(thirdName, swap(text.cardSwap, thirdList), thirdPlus);
  heard.add(() => { if (thirdLanguage && !thirdList.children.length) dropThird(); });
  third.wrap.append(thirdList);
  const taken = () => [card.termLanguage, card.meaningLanguage].filter(Boolean);
  const nameThird = () => {
    thirdName.replaceChildren(targetChoice({
      name: languageLabel(thirdLanguage, reader) || thirdLanguage, current: thirdLanguage, languages,
      taken: [...taken(), thirdLanguage], reader, text, label: text.sourceLanguage,
      onChoose: (code) => { if (!locked) showThird(code, { written: true }); },
    }));
  };
  /* Written from the word: anew where the language changed. */
  const fillThird = () => {
    const word = termBox.value.trim();
    const boxes = [...thirdList.querySelectorAll(".card-third-meaning")];
    if (!word || !fill) return Promise.resolve();
    return fillInto(boxes, { kind: "meanings", to: "third", language: thirdLanguage, text: word }, (lines) => {
      thirdItems.fill(lines.slice(0, MAX_MEANINGS));
      growAll();
    }, { over: true });
  };
  function showThird(code, { lines = null, written = false } = {}) {
    if (!code) return;
    const changedLanguage = code !== thirdLanguage;
    thirdLanguage = code;
    /* In the page only while it is the card's. */
    if (!third.wrap.isConnected) meaning.wrap.after(third.wrap);
    third.wrap.dir = writingDirection(code);
    showGlobe(false);
    nameThird();
    if (lines) thirdItems.fill(lines.length ? lines.slice(0, MAX_MEANINGS) : [""]);
    else if (!thirdList.children.length) thirdItems.add("");
    for (const box of thirdList.querySelectorAll("textarea")) box.dir = writingDirection(code);
    if (node.isConnected) growAll();
    changed();
    if (written && changedLanguage) {
      if (termBox.value.trim() && fill) fillThird();
      else if (!onPhone()) thirdList.querySelector(".card-third-meaning")?.focus();
    }
  }
  function dropThird() {
    thirdLanguage = "";
    thirdList.replaceChildren();
    third.wrap.remove();
    drawGlobe();
    showGlobe(true);
    changed();
  }
  /* The globe, left of the meanings' plus: the reader's third language at
     once where there is one, a list of every language otherwise. Made
     anew only where that changes, and otherwise shown and hidden as it
     stands — made anew as it came back, a phone drew only its room
     (author 2026-11-22). */
  let globe = null;
  let globeFor = null;
  const drawGlobe = () => {
    const preset = thirdLanguageFor(card, languages);
    const key = `${preset}|${taken().join(",")}`;
    if (globe && globeFor === key) return;
    globeFor = key;
    const control = preset
      ? button(text.addLanguage, () => { if (!locked) showThird(thirdLanguageFor(card, languages), { written: true }); }, "addPanel")
      : addChoice({ languages, taken: taken(), reader, text, onChoose: (code) => { if (!locked) showThird(code, { written: true }); } });
    /* The list's holder in the look of any symbol button: without it
       the symbol had no size, and a phone drew only its room (author
       2026-11-22). */
    control.classList.add("card-add-language", "icon");
    if (globe) {
      control.hidden = globe.hidden;
      globe.replaceWith(control);
    }
    globe = control;
  };
  const showGlobe = (on) => { if (globe) globe.hidden = !on; };
  drawGlobe();
  meaningPlus.before(globe);
  /* The word side moved into the third language: the third goes. */
  term.head.addEventListener("change", () => {
    if (thirdLanguage && thirdLanguage === card.termLanguage) dropThird();
    else if (thirdLanguage) nameThird();
    else drawGlobe();
  });
  meaningList.addEventListener("input", meaningsChanged);
  /* Leaving the word or a meaning asks at once what typing left waiting. */
  /* After the field's other listeners: leaving the word may first send
     for its meanings, which the question then waits for. */
  const askNow = () => { if (timer) setTimeout(() => { if (timer) askBase(); }, 0); };
  termBox.addEventListener("blur", askNow);
  meaningList.addEventListener("focusout", askNow);

  /* The notes: only their heading, a plus and the AI button while there
     are none. */
  const note = section("card-notes");
  note.name(text.cardNote);
  const noteBox = boxOf(parts.note);
  const noteEmpty = () => !noteBox.value.trim() && noteBox.ownerDocument.activeElement !== noteBox && !noting;
  /* Notes gone, the model may be asked again. */
  const showNote = () => {
    const empty = noteEmpty();
    note.wrap.classList.toggle("empty", empty);
    if (empty && !noteBox.value.trim()) noted = 0;
    drawAsk();
  };
  /* The plus opens the field for the reader's own note. The model's notes
     are on a button of their own beside it, the reader choosing to wait
     for them — the model thinks before it writes them (author
     2026-11-29). */
  const notePlus = plus(text.cardAddNote, () => {
    note.wrap.classList.remove("empty");
    grow(noteBox);
    noteBox.focus();
  });
  /* When the model last wrote the notes (kept with the card as
     `explained`): the button waits until they are emptied, and while no
     word stands to ask about. */
  let noted = explainedAt;
  let noting = false;
  let askButton = null;
  const drawAsk = () => {
    if (askButton) askButton.hidden = !noting && (!!noted || !termBox.value.trim());
  };
  heard.add(drawAsk);
  /* A line under the field while the model writes, the field still the
     reader's to write in: the answer joins what stands there then, as a
     paragraph of its own. Then the line says what came instead, where
     nothing came, or that it was written without thinking (as under a
     story). */
  const status = element("p", "card-explaining");
  status.hidden = true;
  const say = (words, kind = "") => {
    status.className = `card-explaining${kind ? ` ${kind}` : ""}`;
    status.textContent = words;
    status.hidden = !words;
  };
  askButton = suggest?.note ? button(text.cardAskNote, async () => {
    if (noting) return;
    noting = true;
    askButton.setAttribute("aria-busy", "true");
    note.wrap.classList.remove("empty");
    grow(noteBox);
    say(text.cardNoteWriting, "learn-waiting");
    let answer;
    try {
      answer = await suggest.note(values());
    } catch (error) {
      noting = false;
      askButton.removeAttribute("aria-busy");
      say(error?.message || text.noAnswer, "learn-fault");
      showNote();
      return;
    }
    noting = false;
    askButton.removeAttribute("aria-busy");
    const found = String(answer?.text || "").trim();
    noted = Date.now();
    if (found) {
      noteBox.value = [noteBox.value.trim(), found].filter(Boolean).join("\n\n");
      say(answer.plain ? text.cardNotePlain(plainWhy(text, answer.plain)) : "", "hint");
      growAll();
      changed();
    } else {
      say(text.cardNoteNone, "hint");
    }
    showNote();
  }, "improve") : null;
  askButton?.classList.add("card-explain");
  drawAsk();
  note.head.append(...[askButton].filter(Boolean), notePlus);
  noteBox.addEventListener("focusout", () => setTimeout(showNote, 0));
  noteBox.addEventListener("input", () => {
    if (!noteBox.value.trim() && noted && !noting) noted = 0;
    drawAsk();
  });
  /* Taken off by its cross, as the memory hook is (author 2026-11-17). */
  const noteItem = element("div", "card-item");
  const noteGone = button(text.cardRemoveNote, () => {
    noteBox.value = "";
    noted = 0;
    say("");
    note.wrap.classList.add("empty");
    drawAsk();
    changed();
  }, "close");
  noteGone.classList.add("card-remove");
  noteItem.append(noteBox, noteGone);
  note.wrap.append(noteItem, status);
  if (noteHint) note.wrap.append(sentence("p", "hint", noteHint));

  /* The sentence the word was read in, where the card brought one; on any
     other card only its heading and a plus, for a sentence the reader adds
     by hand, its arrow translating it (author 2026-11-17). */
  const read = section("card-context");
  read.name(text.cardContext);
  read.head.append(plus(text.cardAddContext, () => {
    readDropped = false;
    read.wrap.classList.remove("empty");
    grow(sentenceBox);
    grow(translationBox);
    sentenceBox.focus();
  }));
  const sentenceBox = boxOf("", { dir: termDirection(), placeholder: text.cardContextSentence, kind: "card-sentence", arrow: true });
  const translationBox = boxOf("", { placeholder: text.cardTranslation, kind: "card-translation", arrow: true });
  /* It goes by its cross like any example, back to its heading; what
     improving brings back does not refill it. */
  const readItem = element("div", "card-item");
  const readPair = element("div", "card-example");
  readPair.append(sentenceBox, translationBox);
  const readEmpty = () => !sentenceBox.value.trim() && !translationBox.value.trim()
    && ![sentenceBox, translationBox].includes(sentenceBox.ownerDocument.activeElement);
  const showRead = () => read.wrap.classList.toggle("empty", readEmpty());
  for (const box of [sentenceBox, translationBox]) box.addEventListener("focusout", () => setTimeout(showRead, 0));
  const readGone = button(text.cardRemoveExample, () => {
    readDropped = true;
    sentenceBox.value = "";
    translationBox.value = "";
    read.wrap.classList.add("empty");
    changed();
  }, "close");
  readGone.classList.add("card-remove");
  readItem.append(readPair, readGone);
  read.wrap.append(readItem);
  let readDropped = false;

  /* Further examples, each a sentence and its translation. */
  const examples = section("card-examples");
  examples.name(text.cardExamples);
  const exampleList = element("div", "card-list");
  const pairOf = (item) => [...item.querySelectorAll(".card-box")];
  const exampleItems = listOf(exampleList, {
    make: (value) => {
      const pair = element("div", "card-example");
      pair.append(boxOf(String(value?.text || "").trim(), { dir: termDirection(), placeholder: text.cardSentence, kind: "card-sentence", arrow: true }),
                  boxOf(String(value?.translation || "").trim(), { placeholder: text.cardTranslation, kind: "card-translation", arrow: true }));
      return pair;
    },
    isEmpty: (item) => pairOf(item).every((box) => !box.value.trim()),
    write: (item, value) => {
      const [sentence, translation] = pairOf(item);
      sentence.value = String(value?.text || "").trim();
      translation.value = String(value?.translation || "").trim();
    },
    removeLabel: text.cardRemoveExample,
    keepOne: false,
  });
  const examplePlus = plus(text.cardAddExample, () => {
    const item = exampleItems.add({ text: "", translation: "" });
    const pair = pairOf(item);
    for (const box of pair) grow(box);
    if (suggest?.example && termBox.value.trim()) {
      suggested(pair, suggest.example, (example) => {
        pair[0].value = String(example.text || "").trim();
        pair[1].value = String(example.translation || "").trim();
      });
    } else pair[0].focus();
  });
  examples.head.append(swap(text.cardSwap, exampleList), examplePlus);
  examples.wrap.append(exampleList);
  /* Two faint lines where examples will come. */
  const waitPairs = () => Array.from({ length: EXAMPLES_MADE }, () => {
    const line = element("div", "card-waiting card-waiting-pair");
    examples.wrap.append(line);
    return line;
  });

  /* A memory hook, under the examples: only its heading and a plus while
     there is none; the plus asks the model for one where there is a model,
     the improving never does (author 2026-11-17). */
  const hook = section("card-notes card-hook");
  hook.name(text.cardHook);
  const hookBox = boxOf(parts.hook);
  /* Empty and left, it folds back to its heading — not while the model is
     still writing into it. */
  const hookEmpty = () => !hookBox.value.trim() && hookBox.ownerDocument.activeElement !== hookBox
    && !hookBox.classList.contains("suggesting");
  const showHook = () => hook.wrap.classList.toggle("empty", hookEmpty());
  hook.head.append(plus(text.cardAddHook, () => {
    hook.wrap.classList.remove("empty");
    grow(hookBox);
    if (suggest?.hook && termBox.value.trim()) {
      suggested([hookBox], suggest.hook, (line) => { hookBox.value = String(line).trim(); }).then(showHook);
    } else hookBox.focus();
  }));
  hookBox.addEventListener("focusout", () => setTimeout(showHook, 0));
  /* Taken off by its cross, as an example is. */
  const hookItem = element("div", "card-item");
  const hookGone = button(text.cardRemoveHook, () => {
    hookBox.value = "";
    hook.wrap.classList.add("empty");
    changed();
  }, "close");
  hookGone.classList.add("card-remove");
  hookItem.append(hookBox, hookGone);
  hook.wrap.append(hookItem);

  /* Nothing is written into a field but on a button (author 2026-11-19):
     a plus, or a field's arrow (below), which writes its other side from
     it. What the reader writes in the meantime is never overwritten.
     `fill` is the model's or Apple's, null where neither can. */
  const filling = new Set();
  meaningsFilling = () => [...meaningList.querySelectorAll(".card-meaning")].some((box) => filling.has(box));
  /* `over`: the targets are written anew, whatever they hold; nothing
     found, it is put back. */
  const fillInto = (targets, request, put, { over = false } = {}) => {
    if (!fill || locked || targets.some((box) => filling.has(box) || (!over && box.value.trim()))) return Promise.resolve();
    const before = targets.map((box) => box.value);
    for (const box of targets) {
      filling.add(box);
      if (over) box.value = "";
      box.dataset.placeholder = box.placeholder;
      box.placeholder = text.cardFilling;
      box.classList.add("suggesting");
    }
    return Promise.resolve().then(() => fill(request)).then((given) => {
      /* An answer that has something to say besides — Apple stepped in. */
      const answer = given && typeof given === "object" && !Array.isArray(given) && "value" in given ? given.value : given;
      if (answer !== given && given.said) onFault?.(given.said);
      const got = Array.isArray(answer) ? answer.filter(Boolean) : String(answer || "").trim();
      if (got.length && targets.every((box) => !box.value.trim()) && !locked) put(got);
    }, (error) => onFault?.(error?.message || "")).finally(() => {
      targets.forEach((box, index) => {
        filling.delete(box);
        if (over && !box.value.trim()) box.value = before[index];
        box.placeholder = box.dataset.placeholder || "";
        box.classList.remove("suggesting");
        grow(box);
      });
      changed();
    });
  };
  /* What the card was made from — what came in, or the word or meaning
     whose arrow was pressed last — in which language, and whether the
     reader wrote in a field since. */
  let source = null;
  let madeIn = "";
  let byHand = false;
  function madeFrom(parts) {
    source = parts;
    madeIn = card.termLanguage;
    byHand = false;
  }
  node.addEventListener("input", (event) => { if (event.target?.tagName === "TEXTAREA") byHand = true; });
  node.addEventListener("click", (event) => {
    if (event.target?.closest?.(".card-add, .card-remove, .card-swap, .card-explain")) byHand = true;
  });
  /* A word or meaning plainly in another language than its side's — the
     dictionaries' word alone, no model asked (author 2026-11-19: rather
     too seldom than too often): a line under the word says so, with a
     link that swaps the two where that mends it, or one that chooses the
     language it looks like where the card offers it. While it stands,
     nothing is filled from the side that looks wrong. */
  const slip = element("div", "card-slip card-notice");
  const slipLine = element("p", "card-notice-line");
  slip.append(slipLine);
  slip.hidden = true;
  term.wrap.append(slip);
  const sidesNow = () => ({
    term: termBox.value,
    meaning: bareMeanings(meaningText(), "; "),
    termLanguage: card.termLanguage,
    meaningLanguage: card.meaningLanguage,
  });
  const link = (label, act) => {
    const control = element("button", "text-link", label);
    control.type = "button";
    control.addEventListener("click", () => { if (!locked) act(); });
    return control;
  };
  /* The field whose arrow found its side in another language: put right
     on the line's link, its arrow then does what it was pressed for. */
  let arrowed = null;
  /* The language the card is still in while the line says so, else "". */
  let staleIn = "";
  const forgetSlip = () => {
    slip.hidden = true;
    arrowed = null;
    wordSlipped = false;
    staleIn = "";
  };
  const chooseLanguage = (code) => {
    const select = term.head.querySelector("select");
    if (!select) return;
    select.value = code;
    select.dispatchEvent(new select.ownerDocument.defaultView.Event("change"));
  };
  /* The card made in one language, and another chosen since, where the
     reader changed it by hand meanwhile (author 2026-12-06): the same line
     says so, the dictionaries' asking nothing while it stands, and offers
     the card made anew or its language back. Nobody asks the old word's
     base form in the new language meanwhile. */
  const drawStale = (language, remake) => {
    forgetSlip();
    staleIn = language || "";
    if (!staleIn) return;
    slip.hidden = false;
    wordSlipped = true;
    const name = (code) => languageLabel(code, reader) || code;
    const words = element("span", "card-notice-text", `${text.cardStale(name(staleIn))} `);
    words.append(link(text.cardRemake(name(card.termLanguage)), () => { forgetSlip(); remake(); }), " · ",
                 link(text.cardSlipChoose(name(staleIn)), () => chooseLanguage(staleIn)));
    slipLine.replaceChildren(icon("languages"), words);
  };
  const swapSides = () => {
    const word = termBox.value.trim();
    const said = meaningText().map((line) => line.text);
    termBox.value = said.join("; ");
    meanings.fill([word]);
    slip.hidden = true;
    wordSlipped = false;
    termChanged();
    growAll();
    changed();
    const pressed = arrowed;
    arrowed = null;
    /* The word moved to the meanings: written from there, the word comes. */
    if (pressed === termBox && !termBox.value.trim()) translateFrom(meaningList.querySelector(".card-meaning"));
    else if (pressed && pressed !== termBox && !meaningText().length) translateFrom(termBox);
  };
  const drawSlip = (found) => {
    slip.hidden = !found;
    wordSlipped = !!found && found.side !== "meaning";
    if (!found) return;
    const name = languageLabel(found.language, reader) || found.language;
    const said = found.side === "both" ? text.cardSlipBoth : found.side === "meaning" ? text.cardSlipMeaning(name) : text.cardSlipWord(name);
    const ways = [];
    if (found.swap) ways.push(link(text.cardSlipSwap, swapSides));
    const select = term.head.querySelector("select");
    if (!found.swap && found.side === "word" && select && [...select.options].some((option) => option.value === found.language)) {
      ways.push(link(text.cardSlipChoose(name), () => {
        slip.hidden = true;
        wordSlipped = false;
        chooseLanguage(found.language);
        const pressed = arrowed;
        arrowed = null;
        checkSlip().then(() => { if (pressed === termBox && slip.hidden && termBox.isConnected) translateFrom(termBox); });
      }));
    }
    /* Where the arrow was pressed, the reader may know better than the
       dictionaries: a link translates anyway, nothing blocked (author
       2026-11-23). */
    if (arrowed && arrowed.isConnected) {
      const pressed = arrowed;
      ways.push(link(text.cardSlipAnyway, () => {
        forgetSlip();
        translateFrom(pressed, { anyway: true });
      }));
    }
    const words = element("span", "card-notice-text", `${said} `);
    ways.forEach((way, index) => words.append(index ? " · " : "", way));
    slipLine.replaceChildren(icon("languages"), words);
  };
  let slipAsked = null;
  const checkSlip = async () => {
    if (!check || staleIn) return null;
    const sides = sidesNow();
    const key = JSON.stringify(sides);
    slipAsked = key;
    const found = await Promise.resolve().then(() => check(sides)).catch(() => null);
    if (slipAsked !== key || JSON.stringify(sidesNow()) !== key) return null;
    drawSlip(found);
    return found;
  };
  termBox.addEventListener("input", forgetSlip);
  meaningList.addEventListener("input", forgetSlip);

  /* A typo in a word or meaning the reader wrote, found as in the
     dictionary mode (author 2026-11-22): the spelling checker gates, the
     model says the word meant, and the field takes it, a line under it
     leading back to what was typed; without a model the checker's word is
     only offered. Asked as the field is left, and before the word's base
     form, which is then asked of the word meant; the kept card and the
     language follow from the word as it then stands. */
  const spelling = new Map();
  const keptAsTyped = new Set();
  const languageOfBox = (box) => (box === termBox ? card.termLanguage
    : box.classList.contains("card-third-meaning") ? thirdLanguage : card.meaningLanguage);
  const spellingLine = (box) => {
    const holder = box === termBox ? term.wrap : box.closest(".card-item");
    let line = holder?.querySelector(":scope > .card-spelled");
    if (!line && holder) {
      line = element("div", "card-spelled card-notice");
      if (box === termBox) termRow.after(line);
      else holder.append(line);
    }
    return line;
  };
  const clearSpelling = (box) => {
    const holder = box === termBox ? term.wrap : box.closest(".card-item");
    holder?.querySelector(":scope > .card-spelled")?.remove();
  };
  const spellingChanged = (box) => {
    grow(box);
    if (box === termBox) {
      termChanged();
      checkSlip();
    } else meaningsChanged();
    changed();
  };
  const drawSpelling = (box, { typed: was, meant = "", offer = "" }) => {
    const line = spellingLine(box);
    if (!line) return;
    const said = meant ? text.correctedFrom(was) : text.didYouMean(offer);
    const word = meant ? was : offer;
    const press = element("button", "text-link", word);
    press.type = "button";
    press.addEventListener("click", () => {
      if (locked) return;
      if (meant) keptAsTyped.add(`${languageOfBox(box)}\n${was}`);
      box.value = meant ? was : offer;
      clearSpelling(box);
      spellingChanged(box);
    });
    const at = said.indexOf(word);
    const words = element("span", "card-notice-text");
    if (at < 0) words.append(press);
    else words.append(said.slice(0, at), press, said.slice(at + word.length));
    const sentence = element("p", "card-notice-line");
    /* The tick a looked-up word's line has in a reading, corrected or
       offered. */
    sentence.append(icon("corrected"), words);
    line.replaceChildren(sentence);
    if (meant) {
      box.value = meant;
      spellingChanged(box);
    }
  };
  const spell = (box) => {
    if (!correct || locked || !typed.has(box)) return null;
    typed.delete(box);
    clearSpelling(box);
    const language = languageOfBox(box);
    const word = box.value.trim();
    if (!word || !language || wordsIn(word) > SPELLED_WORDS || keptAsTyped.has(`${language}\n${word}`)) return null;
    const one = Promise.resolve().then(() => correct(word, language)).catch(() => null).then((found) => {
      if (spelling.get(box) === one) spelling.delete(box);
      if (!found || locked || !box.isConnected || box.value.trim() !== word) return;
      drawSpelling(box, { typed: word, ...found });
    });
    spelling.set(box, one);
    return one;
  };
  node.addEventListener("input", (event) => { if (typed.has(event.target)) clearSpelling(event.target); });
  node.addEventListener("focusout", (event) => {
    const box = event.target;
    if (box?.tagName === "TEXTAREA" && box.classList.contains("card-box") && !box.closest(".card-example")) spell(box);
  });

  /* A sentence and its translation written into each other's fields are
     put right by themselves (author 2026-11-22), told by the dictionaries
     alone as a word's language is: only where they are sure. */
  /* A pair swapped once and put back by the reader stays as they put it:
     the dictionaries may be wrong. */
  const swappedFrom = new WeakMap();
  const putRight = async (pair) => {
    if (!check || locked) return;
    const [sentence, translation] = [...pair.querySelectorAll(".card-box")];
    const sides = { term: sentence.value, meaning: translation.value, termLanguage: card.termLanguage, meaningLanguage: card.meaningLanguage };
    if (!sides.term.trim() && !sides.meaning.trim()) return;
    if (swappedFrom.get(pair) === `${sides.term.trim()}\n${sides.meaning.trim()}`) return;
    const found = await Promise.resolve().then(() => check(sides)).catch(() => null);
    if (!found?.swap || locked || sentence.value !== sides.term || translation.value !== sides.meaning) return;
    if ([sentence, translation].includes(sentence.ownerDocument.activeElement)) return;
    swappedFrom.set(pair, `${sentence.value.trim()}\n${translation.value.trim()}`);
    [sentence.value, translation.value] = [translation.value.trim(), sentence.value.trim()];
    grow(sentence);
    grow(translation);
    changed();
  };
  node.addEventListener("focusout", (event) => {
    const pair = event.target?.closest?.(".card-example");
    if (pair && !pair.contains(event.relatedTarget)) putRight(pair);
  });
  /* Left, the word or a meaning is checked for its language. */
  const leaving = (event, holder) => !holder.contains(event.relatedTarget);
  termBox.addEventListener("blur", checkSlip);
  meaningList.addEventListener("focusout", (event) => { if (leaving(event, meaningList)) checkSlip(); });

  /* A field with a side to translate it into — the word, a meaning, a
     sentence or either half of an example — has an arrow in its corner
     while the caret is in it, as the original has while it is edited
     (author 2026-11-19): it writes that other side anew, over what stands
     there — the word's every meaning, a meaning's word — and the field
     is left, the reader being done with it. Faded while the field is
     empty. */
  const goes = (box) => !!fill && !locked && !!box?.classList?.contains("card-box")
    && (box === termBox || box.classList.contains("card-meaning") || !!box.closest(".card-example"));
  /* The word's every meaning written anew from it, the third language's
     too: the word's arrow, and a base form taken. */
  function writeMeaningsFrom(word, { sentence = "" } = {}) {
    const filled = fillInto([...meaningList.querySelectorAll(".card-meaning")], { kind: "meanings", to: "meaning", text: word, ...(sentence ? { sentence } : {}) }, (lines) => {
      meanings.fill(lines.slice(0, MAX_MEANINGS));
      growAll();
      meaningsChanged();
    }, { over: true });
    if (thirdLanguage) fillThird();
    return filled;
  }
  /* On a new card where the switch *Neuen Lernkarten automatisch Beispiele
     hinzufügen* is on, the word's or a meaning's arrow brings the examples
     a card made as it opens brings (author 2026-12-06): two, one beside the
     card's own sentence, asked as the examples' plus asks them. Brought for
     another word, they are written anew while the reader has not touched
     them; never over the reader's own. */
  const brought = new Map();
  let broughtFor = "";
  const pairText = (item) => pairOf(item).map((box) => box.value.trim()).join("\n");
  const untouched = () => [...exampleList.children].every((item) => brought.get(item) === pairText(item));
  const willBring = (word = "") => examplesOnArrow && !!suggest?.example && !locked && untouched()
    && !(word && word === broughtFor && exampleList.children.length);
  const bringExamples = async (waiting) => {
    const word = bare(termBox.value);
    const ready = word && meaningText().length && !locked && untouched() && !(word === broughtFor && exampleList.children.length);
    if (!ready) return waiting.forEach((line) => line.remove());
    for (const item of [...exampleList.children]) item.remove();
    brought.clear();
    broughtFor = word;
    const most = sentenceBox.value.trim() ? EXAMPLES_WITH_SENTENCE : EXAMPLES_MADE;
    try {
      while (exampleList.children.length < most) {
        const found = await Promise.resolve().then(() => suggest.example(values()));
        if (!found?.text || locked || bare(termBox.value) !== word || !untouched()) break;
        waiting.pop()?.remove();
        brought.set(exampleItems.add(found), pairText(exampleList.lastElementChild));
        growAll();
        changed();
      }
    } catch (error) {
      onFault?.(error?.message || "");
    } finally {
      waiting.forEach((line) => line.remove());
    }
  };
  const translateFrom = async (box, { anyway = false } = {}) => {
    if (!box.value.trim() || !goes(box)) return;
    /* A typo in what the reader just wrote is put right first: translated
       as typed, a German meaning with a typo came back as the German word
       itself on the learned side (author 2026-11-22). */
    const checking = spell(box);
    if (checking) await checking;
    /* Nor is a word or meaning in another language translated: the line
       saying so comes first, and its link puts it right (author
       2026-11-23: "Wahnsinn" on the Spanish side came back as itself). */
    const side = box === termBox ? "word" : box.classList.contains("card-meaning") && !box.classList.contains("card-third-meaning") ? "meaning" : "";
    if (side && check && !anyway) {
      const found = await checkSlip();
      if (found && (found.side === side || found.side === "both")) {
        arrowed = box;
        drawSlip(found);
        return;
      }
    }
    const from = box.value.trim();
    if (!from || !goes(box)) return;
    /* The word or a meaning the reader translates is what the card is
       made from: made anew from it in another language. */
    if (side) madeFrom(side === "word" ? { term: from, meanings: [] } : { term: "", meanings: [{ text: from, note: "" }] });
    const bringing = box !== termBox && !box.classList.contains("card-meaning") ? false
      : willBring(box === termBox ? bare(from) : "");
    const waiting = bringing ? waitPairs() : [];
    if (box === termBox) {
      await writeMeaningsFrom(from);
      if (bringing) await bringExamples(waiting);
    } else if (box.classList.contains("card-meaning")) {
      /* The word, and the word's further meanings beside the one written,
         so it is a whole card (author 2026-11-19): in a field of their own,
         waiting as one, gone where none came that the card lacks. */
      const item = box.closest(".card-item");
      const before = bare(termBox.value);
      let extra = null;
      let extraBox = null;
      const waitIn = () => {
        extraBox = extra.querySelector(".card-meaning");
        extraBox.dataset.placeholder = extraBox.placeholder;
        extraBox.placeholder = text.cardFilling;
        extraBox.classList.add("suggesting");
        filling.add(extraBox);
      };
      if (meaningList.children.length < MAX_MEANINGS) {
        extra = meanings.add("");
        waitIn();
      }
      const release = () => {
        filling.delete(extraBox);
        extraBox.placeholder = extraBox.dataset.placeholder || "";
        extraBox.classList.remove("suggesting");
      };
      const done = () => {
        if (!extraBox) return;
        release();
        if (!extraBox.value.trim() && extra.isConnected) extra.remove();
        changed();
      };
      let found = "";
      await fillInto([termBox], { kind: "word", to: "term", text: from }, (word) => {
        termBox.value = word;
        found = word;
        termChanged();
      }, { over: true }).then(() => {
        if (!found) return done();
        /* Another word: the meanings standing beside the one written were
           the old word's, and go (author 2026-11-22); its third language's
           are written anew. */
        if (bare(found) !== before) {
          for (const other of [...meaningList.children]) if (other !== item && other !== extra) other.remove();
          if (!extra) {
            extra = meanings.add("");
            waitIn();
          }
          if (thirdLanguage) fillThird();
        }
        if (!extraBox) return done();
        release();
        return fillInto([extraBox], { kind: "meanings", to: "meaning", text: found, own: [from] }, (lines) => {
          const key = (line) => withoutArticle(card.meaningLanguage, lineOf(line).text).toLowerCase();
          /* The meaning written comes back as the card writes its
             meanings, its article added: so it stands. */
          const mine = box.value.trim() === from && lines.find((line) => key(line) === key(from) && lineOf(line).text !== from);
          if (mine) box.value = lineOf(mine).text;
          const standing = new Set(meaningText().map(key));
          const missing = lines.filter((line) => key(line) && !standing.has(key(line)));
          const room = MAX_MEANINGS - meaningList.children.length + 1;
          missing.slice(0, room).forEach((line, index) => (index ? meanings.add(line) : meanings.write(extra, line)));
          growAll();
          meaningsChanged();
        }).then(done);
      });
      if (bringing) await bringExamples(waiting);
    } else {
      const [sentence, translation] = box.closest(".card-example").querySelectorAll(".card-box");
      const target = box === sentence ? translation : sentence;
      /* With the card's word and meanings, to be built in where they fit. */
      fillInto([target], {
        kind: "sentence", to: box === sentence ? "meaning" : "term", text: from,
        word: termBox.value.trim(), meanings: bareMeanings(meaningText(), "; "),
      }, (found) => { target.value = found; }, { over: true });
    }
  };
  let goingFrom = null;
  const go = button(text.translate, () => {
    const box = goingFrom;
    if (!box) return;
    translateFrom(box);
    box.blur();
  }, "translate");
  if (!onPhone()) nameButton(go, text.translate, text.enterKey);
  go.classList.add("card-go");
  go.hidden = true;
  /* Pressed, the field keeps its caret until the arrow has read it. */
  go.addEventListener("mousedown", (event) => event.preventDefault());
  /* In the field's own corner, left of a cross standing there. */
  const placeGo = () => {
    const box = goingFrom;
    if (!box) return;
    const holder = box.parentElement;
    if (go.parentElement !== holder) holder.append(go);
    const cross = box.classList.contains("card-sentence") ? CROSS_ROOM : 0;
    go.style.top = `${box.offsetTop + GO_INSET}px`;
    go.style.right = `${holder.clientWidth - box.offsetLeft - box.offsetWidth + GO_INSET + cross}px`;
    go.disabled = !box.value.trim();
  };
  node.addEventListener("focusin", (event) => {
    if (!goes(event.target)) return;
    goingFrom?.classList.remove("card-going");
    goingFrom = event.target;
    goingFrom.classList.add("card-going");
    go.hidden = false;
    placeGo();
  });
  node.addEventListener("focusout", (event) => {
    if (event.target !== goingFrom) return;
    goingFrom.classList.remove("card-going");
    goingFrom = null;
    go.hidden = true;
  });
  node.addEventListener("input", placeGo);
  /* ⌘/Ctrl+Enter: in such a field, its arrow. */
  const fillAll = () => {
    const active = node.ownerDocument.activeElement;
    if (!goes(active) || !active.value.trim()) return;
    translateFrom(active);
    active.blur();
  };
  node.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.isComposing) return;
    event.preventDefault();
    fillAll();
  });

  node.append(term.wrap, meaning.wrap, note.wrap, read.wrap, examples.wrap, hook.wrap);

  /* Three meanings and three examples at most: the plus goes once they
     stand (author 2026-11-17). */
  const ceiling = (list, plusButton, most) => {
    const check = () => { plusButton.hidden = list.children.length >= most; };
    new list.ownerDocument.defaultView.MutationObserver(check).observe(list, { childList: true });
    check();
  };
  ceiling(meaningList, meaningPlus, MAX_MEANINGS);
  ceiling(thirdList, thirdPlus, MAX_MEANINGS);
  ceiling(exampleList, examplePlus, MAX_EXAMPLES);

  const boxes = () => [...node.querySelectorAll(".card-box, .card-aside")];
  const growAll = () => { for (const box of boxes()) grow(box); };

  function set(next) {
    termBox.value = next.term || "";
    if (next.base) {
      base = String(next.base).trim();
      baseFor = bare(termBox.value);
    }
    termAside.value = next.termNote || "";
    meanings.fill(next.meanings?.length ? next.meanings.slice(0, MAX_MEANINGS) : [""]);
    /* Without a line break at its end, which stood as an empty last line
       (author 2026-11-19). */
    noteBox.value = String(next.note || "").trim();
    showNote();
    const context = readDropped ? null : next.context;
    sentenceBox.value = String(context?.sentence || "").trim();
    translationBox.value = String(context?.translation || "").trim();
    showRead();
    exampleItems.fill((next.examples || []).slice(0, MAX_EXAMPLES));
    hookBox.value = String(next.hook || "").trim();
    showHook();
    if (next.third?.language) showThird(next.third.language, { lines: next.third.meanings || [] });
    madeTerm = termBox.value;
    drawBased();
    termChanged();
    say("");
    drawAsk();
    if (node.isConnected) growAll();
  }

  const values = () => ({
    term: termBox.value,
    ...(termAside.value.trim() ? { termNote: termAside.value.trim() } : {}),
    meanings: meaningText(),
    note: noteBox.value,
    context: sentenceBox.value.trim() || translationBox.value.trim()
      ? { sentence: sentenceBox.value.trim(), translation: translationBox.value.trim() }
      : null,
    examples: [...exampleList.children].map((item) => pairOf(item).map((box) => box.value.trim()))
      .filter(([sentence, translation]) => sentence || translation).map(([sentence, translation]) => ({ text: sentence, translation })),
    ...(hookBox.value.trim() ? { hook: hookBox.value.trim() } : {}),
    ...(thirdLanguage && thirdText().length ? { third: { language: thirdLanguage, meanings: thirdText() } } : {}),
    ...(noted ? { explained: noted } : {}),
    ...(known() ? { base } : {}),
  });
  set(parts);
  if (findBase && termBox.value.trim() && !known()) askBase();

  /* While the card is being improved, the parts it will most likely gain
     wait in their places, as faint lines: the notes a line, the examples
     two of them where examples will come. Gone once the answer is in,
     whatever it held. */
  const placeholders = [];
  function pending(on, { examples: comingExamples = true } = {}) {
    for (const one of placeholders.splice(0)) one.remove();
    node.classList.toggle("pending", !!on);
    if (!on) return;
    if (!noteBox.value.trim()) {
      const line = element("div", "card-waiting");
      note.wrap.append(line);
      placeholders.push(line);
    }
    if (comingExamples && !exampleList.children.length) placeholders.push(...waitPairs());
  }


  /* Tab goes from one field to the next and Shift-Tab back, round them all:
     the headings' buttons stand between them in the page, and a card is
     written field after field. A part shown only as its heading is passed,
     and so is an empty note beside a field: it is clicked into. */
  node.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || event.altKey || event.metaKey || event.ctrlKey) return;
    const order = boxes().filter((box) => !box.closest(".card-field.empty")
      && (!box.classList.contains("card-aside") || box.value.trim() || box === event.target));
    const at = order.indexOf(event.target);
    if (at < 0) return;
    event.preventDefault();
    const next = order[(at + (event.shiftKey ? order.length - 1 : 1)) % order.length];
    next.focus();
    next.select();
  });

  return {
    node,
    values,
    set,
    /* Run once the form is in the page: a height read off a node nothing
       has laid out is zero. */
    grow: growAll,
    onInput: (handler) => heard.add(handler),
    lock: (on) => {
      locked = !!on;
      if (locked) go.hidden = true;
      for (const box of boxes()) box.readOnly = locked;
      for (const control of [...pluses, ...swaps, askButton, globe, ...(globe?.querySelectorAll("select") || [])].filter(Boolean)) control.disabled = locked;
    },
    pending,
    /* The notes and examples of a card made, arriving after it was shown:
       the notes where the field is still empty, the examples after any
       the reader added meanwhile, none twice. */
    later: (next) => {
      if (!noteBox.value.trim() && String(next.note || "").trim()) {
        noteBox.value = String(next.note).trim();
        showNote();
      }
      const key = (one) => String(one || "").trim().toLowerCase();
      const standing = new Set([...exampleList.children].map((item) => key(pairOf(item)[0].value)));
      for (const example of next.examples || []) {
        if (exampleList.children.length >= MAX_EXAMPLES || !key(example.text) || standing.has(key(example.text))) continue;
        standing.add(key(example.text));
        exampleItems.add(example);
      }
      if (node.isConnected) growAll();
      changed();
    },
    term: termBox,
    boxes,
    /* What the card was made from, in which language, and whether the
       reader changed it by hand since (card-view.js). */
    madeFrom,
    source: () => source,
    madeIn: () => madeIn,
    byHand: () => byHand,
    /* The line saying the card is still in `language`, gone for "". */
    stale: drawStale,
    checkSlip,
    /* The third language's meanings written anew from the word. */
    rewriteThird: () => (thirdLanguage ? fillThird() : Promise.resolve()),
    /* Where a line about the word goes, under its field. */
    notices: term.wrap,
    /* Whether a card is kept under the base form suggested. */
    baseKept: (on, about = text.cardJoinAbout) => {
      keptThere.hidden = keptApart.hidden = !on;
      joinAbout.hidden = !on;
      joinAbout.textContent = about;
    },
    /* The base form's line held back while another stands in its place. */
    quietBase: (on) => {
      if (quiet === !!on) return;
      quiet = !!on;
      drawBase();
    },
    /* Once the word's base form is known, or a moment has passed: what
       saving waits for, so the vocabulary is asked by it. */
    waiting: () => !!findBase && !known() && !!termBox.value.trim() && (!!timer || !!asking),
    settled: (most = 2500) => {
      if (!findBase || known() || !termBox.value.trim()) return Promise.resolve();
      if (timer) askBase();
      return Promise.race([asking || Promise.resolve(), new Promise((done) => setTimeout(done, most))]);
    },
  };
}

/* The line under a card's word saying that its card is kept already
   (author 2026-11-18), in the base form's line's place and look: found by
   what the word shows, it is joined to it (author 2026-11-19), and where
   the kept card is written otherwise, the line names how — the joined
   card keeps its word. A question mark says what joining does. Where the
   kept card was found only by a form it was met in, not by a word it
   names, the reader may keep the two apart (`onApart`): Triglosa may have
   filed a form under the wrong word. `edit` is a word page's card
   corrected, `onOpen` opens the kept card. */
export function keptNotice(text, { edit = false, onOpen = null, onApart = null, className = "card-known" } = {}) {
  const node = element("div", `${className} card-notice`);
  const line = element("p", "card-notice-line");
  const words = element("span", "card-notice-text");
  const why = helpMark(text.cardJoinWhy, element("p", "card-base-about", edit ? text.editJoinAbout : text.cardJoinAbout));
  why.classList.add("card-notice-why");
  line.append(icon("vocabulary"), words, why);
  node.append(line);
  node.hidden = true;
  const press = (label, act, className = "") => {
    const control = element("button", `text-link ${className}`.trim(), label);
    control.type = "button";
    control.addEventListener("click", act);
    return control;
  };
  const show = (kept, word, { apart = false, separable = false } = {}) => {
    words.textContent = "";
    node.hidden = !kept;
    if (!kept) return;
    const typed = String(word || "").trim();
    why.hidden = apart;
    if (apart) {
      words.append(text.cardApart, " ", press(text.cardJoinAnyway, () => onApart?.(false), "card-known-join"));
      return;
    }
    /* One wording whether made or corrected; what joining does to the
       progress is the question mark's. */
    if (kept.word.trim() === typed) words.append(text.cardKnown);
    else {
      const said = text.cardKnownAs(kept.word);
      const at = said.indexOf(kept.word);
      words.append(said.slice(0, at), element("strong", "card-known-word", kept.word), said.slice(at + kept.word.length), " ",
                   text.cardKnownJoin);
    }
    /* Two links apart by a dot, never read as one. */
    const ways = [onOpen && press(text.cardKnownOpen, () => onOpen(kept), "card-known-open"),
                  separable && onApart && press(text.cardKeepApart, () => onApart(true), "card-known-apart")].filter(Boolean);
    ways.forEach((way, index) => words.append(index ? " · " : " ", way));
  };
  return { node, show };
}

/* A card being made and a card being corrected alike (card-view.js,
   learn-view.js): the line saying its word is kept already, under the word,
   and the base form's line told that a card is kept under the base form.
   `existing(language, word)` is the kept card or null; `onChange` hears
   what was found. `ready()` says whether saving may go on: where the base
   form, coming only now, shows a card kept, the click says so and saves
   nothing yet (author 2026-11-19). */
export function watchKept(form, { text, language, existing, edit = false, onOpen = null, className, onChange = () => {} }) {
  /* The kept card the reader chose to keep this one apart from: the word
     may still change, its base form taken say, without asking anew; another
     card found asks anew. */
  let apartFor = "";
  const notice = keptNotice(text, { edit, onOpen, className, onApart: (on) => {
    apartFor = on && found ? `${language()}\n${found.word}` : "";
    refresh();
  } });
  (form.notices || form.node).append(notice.node);
  let kept = null;
  let found = null;
  let baseKept = false;
  const refresh = () => {
    const now = form.values();
    const word = now.term.trim();
    const code = language();
    found = (existing && code && word && existing(code, word)) || null;
    const parted = !!found && separable(code, word, found);
    const apart = parted && apartFor === `${code}\n${found.word}`;
    if (!apart) apartFor = "";
    kept = apart ? null : found;
    const base = String(now.base || "").trim();
    baseKept = !found && !!existing && !!code && !!word && !!base && !writtenAsBase(code, word, base) && !!existing(code, base);
    notice.show(found, word, { apart, separable: parted });
    form.baseKept(baseKept, edit ? text.editJoinAbout : text.cardJoinAbout);
    /* Kept apart, the base form is suggested again as for a new word. */
    form.quietBase(!!kept);
    onChange({ kept, baseKept });
  };
  form.onInput(refresh);
  form.node.addEventListener("change", refresh);
  refresh();
  return {
    refresh,
    /* Whether saving keeps the card apart from the one it was found under. */
    apart: () => !!apartFor,
    ready: async () => {
      if (!form.waiting()) return true;
      const told = !!kept || baseKept;
      await form.settled();
      refresh();
      return told || !(kept || baseKept);
    },
  };
}

/* Whether a word is written as its base form: one of the forms it lists. */
export const writtenAsBase = (language, word, base) => !!String(base || "").trim()
  && headwordsOf(language, word).includes(headwordOf(language, base));
