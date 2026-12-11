/* A flashcard, in the window it has to itself.

   It knows nothing about the reading it came from: the card arrives whole
   from the shell, and what happens to it afterwards — copied out, or handed
   to Anki — needs only the settings, which this page reads for itself the way
   the settings window does. So the two windows share no state, and switching
   between them takes nothing with it. */

import { onWindows } from "../system.js";
import { loadSettings, saveSettings } from "../platform/store.js";
import { createAnkiBackend } from "../platform/anki.js";
import { ankiConfigured, ankiTarget, learnRules, readerLanguages, withAnkiTarget } from "../settings.js";
import {
  closeCard,
  showCard,
  fitCardWindow,
  onCardChanged,
  onSettingsChanged,
  openLearn,
  openSettings,
  settingsChanged,
  takeCard,
} from "../platform/windows.js";
import { labels, windowTitle } from "./labels.js";
import { baseFinder, fillerFor, improverFor, slipChecker, spellerFor, suggesterFor } from "./card-improver.js";
import { keepLearned, renderCard } from "./card-view.js";
import { closeOnKeys, quietContextMenu, watchButtonRows } from "./elements.js";
import { createMemoryStore } from "../platform/memory.js";
import { cardAlreadyKept, wordId } from "../memory.js";

let settings = await loadSettings();

const root = document.getElementById("app");
root.className = "card-window";

/* The window's title line, drawn by the page: the system's own is an
   overlay here. Dragged by, like the reading window's first line. Windows
   keeps its own title bar over the card, with the title in it: the page's
   line has no title of its own there. */
const bar = document.createElement("div");
bar.className = "card-titlebar";
bar.setAttribute("data-tauri-drag-region", "");
const barTitle = onWindows() ? null : document.createElement("span");
if (barTitle) {
  barTitle.className = "card-title";
  barTitle.setAttribute("data-tauri-drag-region", "");
  bar.append(barTitle);
}
const body = document.createElement("div");
body.className = "card-body";
root.append(bar, body);

const anki = createAnkiBackend();
const memory = createMemoryStore();

/* The page's own height: the sheet, plus the air around it that the
   stylesheet puts there. Measured rather than counted up, because what is in
   the sheet decides it — three fields as tall as their text, and a line under
   the buttons that is not there at all until something has to be said. */
const AIR = 20;
/* On Windows a fractional display scale rounds the window a pixel or two
   short, which the fit leaves alone as noise — and Windows then draws a
   scroll bar where a Mac draws none. */
const SLACK = onWindows() ? 3 : 0;
/* And a ceiling, because an explanation somebody pasted a page into would
   otherwise ask for a window taller than the screen it is on. Past it the
   page scrolls, which is what a window is for. */
const ROOM = () => Math.max(220, (window.screen?.availHeight || 900) - 120);
const fit = async (grow) => {
  const sheet = root.querySelector(".card-sheet");
  /* The same switch as the reading window's (`fitWindow`). */
  if (!sheet || !settings.fitWindow) return;
  const wanted = Math.ceil(sheet.getBoundingClientRect().height + bar.getBoundingClientRect().height) + AIR + SLACK;
  await fitCardWindow(Math.min(wanted, ROOM()), grow);
};

/* Everything that can change the page's height once it is standing: a field
   growing under what is typed into it, and the line that says what came of
   Anki. Only ever taller from here — see fitCardWindow. */
const watch = new ResizeObserver(() => fit(true));

let shown = null;
let drawn = null;
let drawnCard = null;
/* The card as last drawn, to tell a change from a repeat. */
let drawnRaw = "";
/* One drawing at a time: a card sent again while the first is still being
   built would otherwise be drawn in either order, and the older one could
   stand over the newer. */
let drawing = Promise.resolve();
const redraw = () => (drawing = drawing.then(draw, draw));

/* The language the reader chose on the card's word side, kept for the next
   blank card (cardLanguages). Written without telling the other windows: the
   language is read where a card is made, and a card redrawn for it would
   lose what is being typed. */
async function rememberLanguage(code) {
  /* Where the card goes follows the word side's language, so the way out
     does too: its deck, or the choice of one. */
  if (drawn?.setAnki && drawnCard) drawn.setAnki(ankiFor(drawnCard, labels(settings.languages[0])));
  const now = await loadSettings();
  if (now.cards.language === code) return;
  settings = await saveSettings({ ...now, cards: { ...now.cards, language: code } });
}

async function draw() {
  const card = await takeCard();
  const text = labels(settings.languages[0]);
  document.title = windowTitle(text.cardCreate);
  if (barTitle) barTitle.textContent = document.title;
  if (!card) return;
  /* Heard while the first drawing was under way, a change may be the very
     card it took already: drawn again, it would be made anew. */
  const raw = JSON.stringify(card);
  if (raw === drawnRaw) return;
  drawnRaw = raw;
  /* The same card again is the answer to what it was still waiting for:
     the window keeps its height rather than being fitted anew. */
  const same = !!shown && !!card.id && shown.id === card.id;
  shown = { id: card.id };
  /* The vocabulary as it stands, to tell a card already kept. */
  const known = await memory.load();
  drawn = renderCard(body, card, {
    text,
    reader: settings.languages[0],
    onLanguage: rememberLanguage,
    suggest: await suggesterFor(settings),
    improve: await improverFor(settings, card),
    improveNow: true,
    fill: fillerFor(settings, card),
    check: await slipChecker(settings),
    correct: await spellerFor(settings),
    languages: readerLanguages(settings),
    /* Into the reader's vocabulary: under the word as the card now names
       it, in its parts, with the forms it was met in — and in the place of
       a word that was only hidden. */
    learn: {
      save: (edited, parts) => keepLearned(memory, card, edited, parts, text),
      existing: (language, word) => cardAlreadyKept(known, { language, word, from: card.stored || "" }),
      /* The word's base form as it is written (author 2026-11-19). */
      findBase: baseFinder(settings),
      /* The kept card, in the vocabulary's window beside this one. */
      openKept: (entry) => openLearn(wordId(entry.language, entry.word)),
      done: () => closeCard(),
      /* The language's preset way, which the card starts from. */
      direction: card.termLanguage ? learnRules(settings, card.termLanguage).direction : "",
    },
    anki: ankiFor(card, text),
  });
  drawnCard = card;

  /* A new card is fitted either way, up or down: it is a different card, and
     the height the last one needed says nothing about this one. */
  watch.disconnect();
  await fit(same).catch(() => {});
  const sheet = root.querySelector(".card-sheet");
  if (sheet) watch.observe(sheet);
}

/* Every language has a deck of its own, so where the card goes is asked
   of the language its word side shows — which the reader may change. */
function ankiFor(card, text) {
  return {
    enabled: settings.cards.anki.enabled,
    configured: ankiConfigured(settings, card.termLanguage),
    fields: ankiTarget(settings, card.termLanguage).fields,
    /* The card's language joins the row of decks, so the settings show
       the one question left: which deck. After the window opens, so that
       it hears the language join and turns to it. */
    openSettings: async () => {
      await openSettings(windowTitle(text.settings), "cards");
      const now = await loadSettings();
      const code = card.termLanguage;
      const next = withAnkiTarget(now, code);
      if (!now.cards.anki.decks[code] && next.cards.anki.decks[code]) {
        await saveSettings(next);
        await settingsChanged();
      }
    },
    add: async (edited) => {
      const target = ankiTarget(settings, edited.termLanguage);
      const answer = await anki.add(edited, target);
      if (answer.kind === "saved" && settings.cards.anki.sync) anki.sync();
      return { ...answer, deck: target.deck };
    },
    start: () => anki.start(),
    /* A card that reached the deck has nothing left to say, and this
       window is the last click of an export nobody wants to make. */
    filed: () => closeCard(),
  };
}

/* The card can change under a page that is already standing: a card from
   the shortcut is sent again once its language is found. Listened for
   before the first drawing: an answer that came during it was lost, and
   the card stood locked as it came. */
await onCardChanged(redraw);

/* Brought forward only now, fitted: built at a guessed height and shown at
   once, it jumped to its own a moment later. */
await redraw().finally(() => showCard().catch(() => {}));

/* Anki may have been switched on, or a deck chosen, in the window this page
   can open. The card itself is untouched by that — only the way out of it
   changes — but the reader has to see that it did. Never drawn again: a
   card drawn anew is made anew, over what the reader wrote. */
await onSettingsChanged(async () => {
  settings = await loadSettings();
  if (drawn?.setAnki && drawnCard) drawn.setAnki(ankiFor(drawnCard, labels(settings.languages[0])));
  else if (!drawn) await redraw();
});

/* ⌘/Ctrl+Enter fills every empty field from its neighbour. Escape out of a
   field leaves the field: these fields are the whole point of this page. */
quietContextMenu(document);
watchButtonRows();

closeOnKeys(document, closeCard);

