/* The flashcard, drawn into the window it has to itself.

   A card has a window of its own so that it can be corrected while
   something is looked up in the reading: the two windows switch, and the
   reading stays standing — it asks every window this app has before it puts
   itself away.

   What this is for is the step between a row and a deck. The three fields are
   shown before anything is kept, and they can be corrected. The vocabulary
   is the first way out, Anki beside it where the reader switched it on. */

import { ankiFields, bareMeanings, bothSides, cardOf, hasCard, notedLines, storedCard } from "../card.js";
import { keptCard } from "../memory.js";
import { onPhone } from "../system.js";
import { cardForm, watchKept, withSides } from "./card-form.js";
import { buttonRow, element, endingButton, footNote, relabel, rowButton, select } from "./elements.js";
import { languageLabel } from "../languages/index.js";
import { faultOf } from "../faults.js";
import { directionChoices, faultText } from "./labels.js";
import { settingsLink } from "./settings-link.js";

/* Whether the explanation has somewhere to go in Anki. Said under the field
   rather than swallowed: without it the lines the reader just corrected
   would simply not arrive, and nothing would have said so. */
const unmapped = (anki) => !!anki && anki.configured && !anki.fields.note;

/* The Anki ending, and it is three different buttons depending on what is
   there. Nothing at all where the reader has not switched Anki on: the card
   is then simply a card, and a button that would only lead into a settings
   window they never asked about is an advert.

   Switched on but not answering, it offers to start Anki — the one thing
   this app does to another program, and only on a button that says so.
   Switched on and answering but with no deck chosen, it leads to the one
   place that question belongs.

   What came of it goes in the line under the buttons and **stays there**,
   rather than onto the button for a second and a half. Two reasons: a sentence that explains does not fit on a button, and a
   sentence that goes away again cannot be read twice or copied into a
   question. `reportOn` is the right answer for a row in a reading, where the
   only thing to say is that it worked; it is the wrong one here.

   A card that reached the deck is finished, so the window closes itself
   rather than asking for one more click. It says so in the same breath and
   then stands long enough to be read: a window that vanished on its own
   without having announced it would read as something having gone wrong.
   Every other answer keeps the window — a refusal has to stay readable, and
   a card already in the deck was not added, so it may still be worth
   correcting and sending again. */
const FILED = 2200;

function ankiButton(current, { text, anki, say, empty }) {
  if (!anki || !anki.enabled) return null;
  if (!anki.configured) {
    return rowButton(text.cardAnkiSetup, "anki", () => anki.openSettings());
  }

  const label = text.cardToAnki;
  return endingButton(label, "anki", async (node) => {
    say("", false);
    node.disabled = true;
    node.dataset.busy = "true";
    relabel(node, text.ankiSending);
    try {
      let answer = await anki.add(current());
      /* Not running is not a refusal. The reader asked for this card to go
         into their deck, and Anki being closed is the ordinary state of a
         program nobody has opened today. */
      if (answer.kind === "unreachable") {
        relabel(node, text.ankiStarting);
        if (await anki.start()) answer = await anki.add(current());
      }
      if (answer.kind === "saved") {
        const saved = text.ankiSaved(answer.deck);
        say(anki.filed ? `${saved} ${text.cardClosing}`.trim() : saved, false, true);
        if (anki.filed) setTimeout(anki.filed, anki.filedAfter ?? FILED);
      } else if (answer.kind === "duplicate") say(text.ankiDuplicate, false);
      /* Anki said what it had to say on its own screen. */
      else if (answer.kind === "left") say("", false);
      else say(text.ankiFailed(answer), true);
    } catch (error) {
      say(text.ankiFailed({ kind: "error", detail: (error && error.message) || "" }), true);
    } finally {
      relabel(node, label);
      delete node.dataset.busy;
      node.disabled = empty();
    }
  });
}

/* What a card made as it came in says afterwards: nothing where the model
   made it; Apple's side says whose it is in the one wording every such
   note has, and what a model adds to a card — not where the reader has a
   model and did not let the text go to it (`declined`, a phone). */
const improveWords = (text, improve) => (improve?.by === "device"
  ? { nothing: text.cardCompleteNothing, done: [text.byApple, improve.declined ? "" : text.cardHow].filter(Boolean).join(" ") }
  : { nothing: text.cardImproveNothing, done: "" });
/* The card as the fields now hold it kept in the vocabulary, as both the
   card window and the phone's sheet do: under the word as the card names
   it, with the forms it was met in, in the place of a word only hidden.
   `store` is the memory's (platform/memory.js), `card` the card as it came,
   `edited` what the fields made of it and `parts` what they hold. Answers
   what came of it: "new", "added" or "same". */
export async function keepLearned(store, card, edited, parts, text) {
  if (!edited.termLanguage) throw new Error(text.cardLanguage);
  let outcome = "new";
  await store.change((list) => {
    const kept = keptCard(list, {
      language: edited.termLanguage,
      word: edited.term,
      base: parts.base || "",
      card: { ...storedCard(parts), ...(edited.meaningLanguage ? { meaningLanguage: edited.meaningLanguage } : {}),
              ...(card.verb ? { verb: true } : {}), ...(parts.direction ? { direction: parts.direction } : {}), ...(parts.explained ? { explained: parts.explained } : {}) },
      seen: [card.seen, card.term].filter(Boolean),
      from: card.stored || "",
      ...(parts.learn === false ? { learn: false } : {}),
      ...(parts.apart ? { apart: true } : {}),
    });
    outcome = kept.outcome;
    return kept.memory;
  });
  return outcome;
}

/* Whether a card that came in has something to be made from: Apple's
   needs one side written and the other empty, the model's two letters on
   either. */
const readyFor = (improve, card) => (improve?.ready ? improve.ready(card) : enoughToImprove(card));

/* Draws the card into a host element. Nothing here closes the window: the
   window has a title bar with its own button, and Escape and ⌘W are the
   page's own business — see card-window.js. */
export function renderCard(host, card, { text, reader, languages = [], anki, learn, improve, improveNow, fill, check, correct, suggest, onLanguage, mostLines }) {
  host.textContent = "";
  if (!card || (!hasCard(card) && !card.free)) return null;

  const sheet = element("div", "card-sheet");

  /* The card in its parts, each a field of its own (card-form.js). They
     leave the window as they are for the vocabulary, as three fields for
     Anki. */
  const form = cardForm(card, { ...cardOf(card), ...(card.base ? { base: card.base } : {}) }, {
    text, reader, mostLines, onLanguage: (code) => { onLanguage?.(code); relanguaged(); }, suggest: suggest && withSides(suggest, card, (error) => faultText(reader, faultOf(error)) || text.noAnswer),
    noteHint: unmapped(anki) ? text.cardNoteUnmapped(settingsLink(text, "cards")) : "",
    findBase: learn?.findBase || null,
    fill: fill || null,
    check: check || null,
    languages,
    correct: correct || null,
    /* A new card's word or meaning arrow brings examples, as the switch says (author 2026-12-06). */
    examplesOnArrow: !!suggest?.example && suggest.cardExamples === true,
    /* The word as it came in: the form met in the text, or what was selected. */
    metAs: card.seen || card.term || "",
    onFault: (message) => { if (message) say(message, true); },
  });
  sheet.append(form.node);

  /* What the fields say right now, not what they said when the window was
     drawn — everything below this point works on the corrected card. The
     sentence from the text is the one now standing in its field. */
  const edited = () => {
    const { term, termNote, meanings, note, context, examples, hook, third } = cardOf(form.values());
    return { ...card, term, termNote, meanings, note, context, examples, hook, third };
  };
  /* What leaves for Anki: the three fields. */
  const filed = () => {
    const card = edited();
    return { ...card, ...ankiFields(card, { thirdName: languageLabel(card.third?.language, reader) || card.third?.language, hookHeading: text.cardHook }) };
  };
  /* The improved word may be one already kept. */
  const setParts = (parts) => {
    form.set(parts);
    watch?.refresh();
  };
  /* A card made put into the form. */
  const put = (values) => setParts({ ...cardOf({
    /* A note beside the word and the memory hook stay where the answer
       brings none: the improving never writes either. */
    termNote: form.values().termNote,
    hook: form.values().hook,
    ...values,
    context: values.context || form.values().context || card.context,
    examples: values.examples || card.examples,
  }), ...(values.base ? { base: values.base } : {}), ...(form.values().third ? { third: form.values().third } : {}) });
  /* What follows the card once it is shown: its notes and examples. */
  const putLater = (values) => form.later(cardOf({ ...values, context: form.values().context }));

  /* The ways a card leaves, side by side across the card (buttonRow). */
  const feet = buttonRow([], "card-actions");
  /* What came of the last attempt at Anki or at improving the card, and it
     stays until the next one. Outside the actions row, because a sentence is
     not a button. A card filed is said as the window's other notes at the
     foot are (footNote); on a phone the vocabulary says it after the sheet
     has closed (card-layer.js). */
  const status = element("div", "card-status");
  const say = (message, wrong, filed = false) => {
    if (filed && message && !onPhone()) status.replaceChildren(footNote(message, { symbol: "done" }));
    else status.textContent = message;
    status.classList.toggle("failed", !!wrong);
  };

  /* A card without its word or its meaning is nothing to keep or to file —
     half a card is nothing to learn from — so the ways out wait, greyed,
     like a field's buttons. */
  const empty = () => !bothSides(edited());
  /* Into the reader's own vocabulary, the first way out: the word is learned
     in Triglosa from now on, and corrected there. The window then closes,
     as after Anki. */
  const toLearn = learn ? endingButton(text.cardLearn, "vocabulary", async (node) => {
    say("", false);
    node.dataset.busy = "true";
    node.disabled = true;
    try {
      if (watch && !(await watch.ready())) return;
      const outcome = await learn.save(edited(), { ...form.values(), ...(learning() && direction?.value && direction.value !== learn.direction ? { direction: direction.value } : {}), ...(learning() ? {} : { learn: false }), ...(watch?.apart() ? { apart: true } : {}) });
      const said = { added: text.cardAdded, same: text.cardSame }[outcome] || text.cardLearned;
      say(learn.done ? `${said} ${text.cardClosing}`.trim() : said, false, true);
      if (learn.done) setTimeout(() => learn.done(said), learn.doneAfter ?? FILED);
    } catch (error) {
      say((error && error.message) || String(error), true);
    } finally {
      delete node.dataset.busy;
      node.disabled = empty();
    }
  }) : null;
  if (toLearn) feet.append(toLearn);
  /* A word whose card is kept already (author 2026-11-18): said as soon as
     the fields show it — by the forms the word lists or was met in — and
     kept by adding what this card brings to it, nothing there overwritten
     (memory.js, joinedCard). Found only under its base form, it is said in
     the base form's line, which suggests it: taken over, the two join;
     left, this card is a card of its own (author 2026-11-19). */
  let watch = null;
  const knowing = ({ kept, baseKept }) => {
    offered(!kept && !baseKept);
    if (toLearn) relabel(toLearn, kept ? text.cardLearnAdd : text.cardLearn);
  };
  /* How the word is learned, chosen as it is kept, as on its page in the
     vocabulary (author 2026-11-17): both ways, one of them, or not at all
     — kept in the vocabulary only, its learning stopped (author
     2026-11-19); the language's preset at first. Anki takes the card as
     ever. A card joining a kept one leaves that card's learning as it is,
     so "off" is not offered there. */
  const direction = learn?.direction ? directionChoice(card, { text, reader, preset: learn.direction }) : null;
  const offOption = direction?.querySelector('option[value="off"]') || null;
  if (direction) {
    const line = element("label", "learn-setting card-direction");
    line.append(element("span", "name", text.wordDirection), direction);
    if (anki?.enabled) line.append(element("p", "hint", text.cardDirectionAnki));
    sheet.append(line);
  }
  const learning = () => !direction || direction.value !== "off";
  const offered = (on) => {
    if (!offOption) return;
    offOption.disabled = !on;
    offOption.hidden = !on;
    if (!on && direction.value === "off") direction.value = "both";
  };
  let toAnki = ankiButton(filed, { text, anki, say, empty });
  if (toAnki) feet.append(toAnki);
  const leaving = [toLearn, toAnki].filter(Boolean);
  /* Anki switched on or a deck chosen in the settings while the card
     stands: only its way out changes, the card is not drawn again — that
     would make it anew over what the reader wrote. */
  const setAnki = (next) => {
    const button = ankiButton(filed, { text, anki: next, say, empty });
    if (toAnki) {
      leaving.splice(leaving.indexOf(toAnki), 1);
      if (button) toAnki.replaceWith(button);
      else toAnki.remove();
    } else if (button) feet.append(button);
    toAnki = button;
    if (button) {
      leaving.push(button);
      button.disabled = empty();
    }
  };
  const open = () => {
    for (const node of leaving) {
      if (!node.classList.contains("reporting") && !node.dataset.busy) node.disabled = empty();
    }
  };
  /* While a card that came in is being made: its word and meaning as they
     came, plain, and a line saying so — the form only once it is made. */
  const preview = element("div", "card-preview");
  const creating = (on) => {
    if (on) {
      const shown = edited();
      preview.replaceChildren(
        element("p", "card-preview-term", String(shown.term || "").trim()),
        ...notedLines(shown.meanings).map((line) => element("p", "card-preview-meaning", line)),
        element("p", "card-preview-status", text.cardCreating),
      );
    }
    sheet.classList.toggle("creating", on);
    /* Hidden behind the preview the fields had no width to grow to: they
       are measured once they show (author 2026-11-19: two lines of a
       sentence stood in one). */
    if (!on && sheet.isConnected) form.grow();
    if (!on && !onPhone() && sheet.isConnected) form.term.focus();
  };
  sheet.prepend(preview);
  /* On a phone the ways out stay at the sheet's foot while the card
     scrolls under them (author 2026-11-18): what came of them stands
     above. */
  if (onPhone()) sheet.append(status, feet);
  else sheet.append(feet, status);

  open();
  form.onInput(open);
  /* Under the word's field, where it is being written, on every system,
     the phone too (author 2026-11-19). */
  watch = watchKept(form, {
    text, language: () => card.termLanguage, existing: learn?.existing || null,
    onOpen: learn?.openKept ? (entry) => learn.openKept(entry) : null, onChange: knowing,
  });

  host.append(sheet);
  /* Now that there is something to measure: what arrived is already several
     lines in the notes, and one in each of the others. */
  form.grow();

  /* The word is what the reader came for, so the caret goes there and a
     correction is one keystroke away. Not on a phone: there a field with the
     caret means the keyboard, and a card is mostly written by improving it. */
  if (!onPhone()) {
    form.term.focus();
    form.term.select();
  }

  /* A card from the shortcut whose language is still being found: shown
     already, closed like a card being improved, and replaced by the window
     once the answer is in — which side the text belongs on may change. */
  if (card.detecting) {
    if (improve && improveNow) creating(true);
    else say(text.cardDetecting, false);
    form.lock(true);
    for (const node of leaving) node.disabled = true;
    return { sheet, setAnki };
  }

  /* One making at a time: what an earlier one still brings is let go. */
  let round = 0;
  const make = (shown) => {
    const mine = ++round;
    return made({ improve, edited, form, put, putLater, say, creating, words: improveWords(text, improve), alive: () => mine === round, shown });
  };
  /* Another language chosen for the word side (author 2026-12-06): a card
     made from what came in, or from a field's arrow, is made anew from
     that in the language now chosen, as it was made when it opened, the
     third language's meanings with it — everything else on it was the old
     word's. Changed by hand since, it is only said, with the way to make
     it anew or to choose its language back. Back in the language it was
     made in, nothing more is said. */
  const remake = () => {
    const from = form.source();
    form.set(from);
    form.madeFrom(from);
    watch?.refresh();
    if (readyFor(improve, edited())) make(() => form.rewriteThird());
  };
  function relanguaged() {
    if (card.termLanguage === form.madeIn()) form.stale("");
    else if (!form.source() || !improve) form.checkSlip();
    else if (form.byHand()) form.stale(form.madeIn(), remake);
    else remake();
  }

  /* A card that brought something along is made at once; a blank one is
     the reader's to write. */
  if (improve && improveNow && readyFor(improve, card)) {
    form.madeFrom(String(card.term || "").trim() ? { term: card.term, meanings: [] } : { term: "", meanings: card.meanings || [] });
    make();
  }
  return { sheet, setAnki };
}

/* The three ways a word is learned, named by its two languages, and not
   at all. */
function directionChoice(card, { text, reader, preset }) {
  const [learned, own] = [languageLabel(card.termLanguage, reader) || card.termLanguage, languageLabel(reader, reader) || reader];
  const choice = select(directionChoices(text, learned, own, { off: true }), preset);
  choice.classList.add("card-direction-choice");
  return choice;
}

/* A card wants something to be made from: two letters on either side. A
   blank card from the shortcut has nothing yet, and an answer to an empty
   card would only be an error. */
const MIN_LETTERS = 2;
export const enoughToImprove = (card) =>
  [card.term, bareMeanings(card.meanings)].some((side) => (String(side || "").match(/\p{L}/gu) || []).length >= MIN_LETTERS);

/* A card that came in — from a reading, the shortcut, a picture, the
   share menu — is made by the model the moment it is shown (author
   2026-11-19): the word as a dictionary lists it, the meanings that
   matter, the notes worth having and examples, behind a plain preview
   that says the card is being made. It is then the card: there is no way
   back to what came in and nothing to ask again; the base form's line,
   the pluses and the fields' arrows do the rest. Where it failed, the
   card stands as it came, and the failure is said. The card is shown
   once its word and meaning stand; its notes and examples follow into
   their places, never over what the reader wrote there meanwhile
   (author 2026-11-19). */
async function made({ improve, edited, form, put, putLater, say, creating, words, alive = () => true, shown: onShown = null }) {
  creating(true);
  form.lock(true);
  const waiting = { examples: improve.examples !== false };
  form.pending(true, waiting);
  let shown = false;
  const show = (first) => {
    if (!alive()) return;
    put(first);
    shown = true;
    form.lock(false);
    form.pending(true, waiting);
    creating(false);
    onShown?.();
  };
  try {
    const before = form.values();
    const answer = await improve({ ...edited(), examples: before.examples }, { onFirst: show });
    /* Apple stepped in where the model could not be reached: said as the
       fault it is. */
    const { said = "", ...better } = answer || {};
    if (!alive()) return;
    if (answer) {
      if (shown) putLater(better);
      else {
        put(better);
        onShown?.();
      }
      say(said || words.done, !!said);
    } else say(words.nothing, true);
  } catch (error) {
    if (alive()) say((error && error.message) || words.nothing, true);
  } finally {
    if (alive()) {
      form.pending(false);
      form.lock(false);
      creating(false);
    }
  }
}
