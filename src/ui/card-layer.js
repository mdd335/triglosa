/* A flashcard on a phone: a sheet over the reading, in the same page.

   A phone's app has one window, so the card cannot have one of its own.
   It is the same card (card-view.js), with the settings read for itself the
   way the card window reads them, kept in the vocabulary as there, and Anki
   asked the way a phone's Anki is (platform/anki-mobile.js). */

import { loadSettings, saveSettings } from "../platform/store.js";
import { createAnkiMobile } from "../platform/anki-mobile.js";
import { createSpeech } from "../platform/speech.js";
import { inSheet, openUrl, settingsAddress, soundFor } from "../platform/env.js";
import { onSettingsChanged, settingsChanged } from "../platform/windows.js";
import { ankiConfigured, ankiTarget, learnRules, readerLanguages, withAnkiTarget } from "../settings.js";
import { createMemoryStore } from "../platform/memory.js";
import { cardAlreadyKept, wordId } from "../memory.js";
import { labels } from "./labels.js";
import { keepLearned, renderCard } from "./card-view.js";
import { backButton, sayAtFoot } from "./elements.js";
import { areaShown, showArea } from "./phone-areas.js";
import { baseFinder, fillerFor, improverFor, slipChecker, spellerFor, suggesterFor } from "./card-improver.js";

/* How long the line saying that the card is in the deck stands. */
const SAID_FOR = 4500;

/* A field as tall as what is in it, far beyond a window's twelve lines: the
   sheet has the whole screen and scrolls as one. */
const MOST_LINES = 40;

/* A card that reached the deck closes its sheet at once (author), so that
   it did is said over the reading it gives way to: a note over the bar,
   gone by itself. A deck's name with its parents may break after each
   "::". */
const sayFiled = (message) => sayAtFoot(message.replaceAll("::", "::\u200b"), { symbol: "done" }, SAID_FOR);

let open = null;
let anki = null;
let memory = null;
let speech = null;
let listening = false;

/* A card already standing, answered further: taken only while that card
   is the one on the sheet. */
export async function updateCardLayer(card) {
  if (!open || !card.id || open.id !== card.id) return false;
  await open.replace(card);
  return true;
}

/* A reading handed over from outside (the share menu, a Control Center
   button, an address) is shown at once: a card standing over it goes,
   unsaved (author 2026-11-06). */
export function closeCardLayer() {
  open?.close();
}

/* The card standing in an area, let go, unsaved, as its way back does: the
   area's symbol tapped again goes to the area's start (phone-areas.js). */
export function closeCardLayerIn(area) {
  if (open?.layer.dataset.areaSheet === area) open.close();
}

export async function openCardLayer(first, { fromCopied = null, openKept = null, area = null } = {}) {
  let card = first;
  /* Whether it opened blank: the clipboard's button is for that alone. */
  const openedBlank = !String(first.term || "").trim();
  /* The card standing goes once the new one is drawn over it: closed
     first, the reading showed through while the new one was being built. */
  const before = open;
  let settings = await loadSettings();
  anki = anki || createAnkiMobile();
  memory = memory || createMemoryStore();
  speech = speech || createSpeech(undefined, undefined, undefined, soundFor);
  await speech.ready();

  /* No line of its own at the top (author 2026-11-18): a way back that
     lets the card go, unsaved, as a finger swept in from the left edge
     does (edge-swipe.js), and beside it a blank card's way to what was
     copied (author 2026-11-18, back since 2026-12-06). The
     ways the card leaves stay at the sheet's foot. */
  const layer = document.createElement("div");
  layer.className = "settings-sheet card-layer";
  /* Part of the area it was opened in (phone-areas.js): another area shown
     hides it, coming back shows it as it was left. */
  layer.dataset.areaSheet = area || areaShown();
  /* Unseen until it is drawn: what lies under it does not flash through. */
  layer.style.visibility = "hidden";
  const scroller = document.createElement("div");
  scroller.className = "card-window";
  const top = document.createElement("div");
  top.className = "sheet-top";
  const back = backButton("", null, { way: "close" });
  const backLabel = back.lastChild;
  const pasteSlot = document.createElement("span");
  pasteSlot.className = "card-top-action";
  top.append(back, pasteSlot);
  const body = document.createElement("div");
  body.className = "card-host";
  scroller.append(top, body);
  layer.append(scroller);

  const close = () => {
    document.activeElement?.blur?.();
    layer.remove();
    if (open && open.layer === layer) open = null;
  };

  /* The card as drawn: a change of the settings while it stands changes
     only its way to Anki, as in the card window (card-window.js) — drawn
     anew, it would be made anew over what the reader wrote, and the
     settings change with every area shown (phone-areas.js). */
  let drawn = null;

  /* The clipboard's button, gone once used or written past. */
  let pasteDone = false;
  body.addEventListener("input", (event) => {
    if (event.target.tagName !== "TEXTAREA") return;
    pasteDone = true;
    pasteSlot.replaceChildren();
  });

  /* The deck the last card went to, named once it is there. */
  let filedIn = "";

  /* Every language has a deck of its own, so where the card goes is
     asked of the language its word side shows. */
  const ankiFor = (text) => ({
    enabled: settings.cards.anki.enabled,
    configured: ankiConfigured(settings, card.termLanguage),
    fields: ankiTarget(settings, card.termLanguage).fields,
    /* The card's language joins the row of decks first, so the
       settings show the one question left: which deck. */
    openSettings: async () => {
      const now = await loadSettings();
      const code = card.termLanguage;
      const next = withAnkiTarget(now, code);
      if (!now.cards.anki.decks[code] && next.cards.anki.decks[code]) {
        await saveSettings(next);
        await settingsChanged();
      }
      /* The translation sheet has no settings: the app opens at them. */
      if (inSheet()) return openUrl(settingsAddress("cards"));
      (await import("./settings-sheet.js")).openSettingsSheet("cards").then(() => showArea("settings"));
    },
    add: async (edited) => {
      const target = ankiTarget(settings, edited.termLanguage);
      filedIn = target.deck;
      return { ...(await anki.add(edited, target)), deck: target.deck };
    },
    start: async () => false,
    filed: () => { close(); sayFiled(text.ankiSaved(filedIn)); },
    filedAfter: 0,
  });

  async function draw(first) {
    const text = labels(settings.languages[0]);
    /* The card is let go unsaved: said as what it does. */
    backLabel.textContent = text.cardDiscard;
    /* With its word, as the way back on the left is, and only until it is
       used or anything is written into the card (author 2026-11-19); only
       on a blank card: one that came with text has nothing to fetch
       (author 2026-11-24). */
    const paste = backButton(text.fromClipboard, () => {
      pasteDone = true;
      pasteSlot.replaceChildren();
      fromCopied();
    }, { way: null, symbol: "paste" });
    paste.classList.add("card-paste");
    pasteSlot.replaceChildren(...(card.free && openedBlank && !card.detecting && fromCopied && !pasteDone ? [paste] : []));
    /* Drawn again under the settings, the card takes no caret from them. */
    const writing = first ? null : document.activeElement;
    const known = await memory.load();
    drawn = renderCard(body, card, {
      text,
      reader: settings.languages[0],
      speak: speech.speak,
      canSpeak: speech.canSpeak,
      /* Kept for the next blank card, as on a computer (card-window.js). */
      onLanguage: async (code) => {
        /* The deck follows the word side's language, so the way out does. */
        drawn?.setAnki?.(ankiFor(text));
        const now = await loadSettings();
        if (now.cards.language !== code) settings = await saveSettings({ ...now, cards: { ...now.cards, language: code } });
      },
      improve: await improverFor(settings, card),
      improveNow: first,
      fill: fillerFor(settings, card),
      check: await slipChecker(settings),
      correct: await spellerFor(settings),
      languages: readerLanguages(settings),
      /* A plus asks the model for its meaning, example or memory hook, as
         in the card window. */
      suggest: await suggesterFor(settings),
      mostLines: MOST_LINES,
      /* Into the reader's vocabulary, as from the card window
         (card-window.js): under the word as the card now names it, with
         the forms it was met in, in the place of a word only hidden. The
         sheet closes at once, and what came of it is said over what it
         gives way to, as after Anki. */
      learn: {
        save: (edited, parts) => keepLearned(memory, card, edited, parts, text),
        /* A word whose card is kept already, as the fields now name it. */
        existing: (language, word) => cardAlreadyKept(known, { language, word, from: card.stored || "" }),
        /* The word's base form as it is written (author 2026-11-19). */
        findBase: baseFinder(settings),
        openKept: openKept ? (entry) => openKept(wordId(entry.language, entry.word)) : null,
        done: (said) => { close(); sayFiled(said || text.cardLearned); },
        doneAfter: 0,
        direction: card.termLanguage ? learnRules(settings, card.termLanguage).direction : "",
      },
      anki: ankiFor(text),
    });
    /* The ways out under the part that scrolls, not stuck to its foot
       inside it: there they moved with the card as it was scrolled
       (author 2026-11-25). */
    for (const old of layer.querySelectorAll(":scope > .card-actions")) old.remove();
    const feet = body.querySelector(".card-actions");
    if (feet) layer.append(Object.assign(feet, { className: `${feet.className} foot-bar` }));
    if (writing && writing !== document.body && !body.contains(writing)) writing.focus?.();
    else document.activeElement?.blur?.();
  }

  back.addEventListener("click", close);
  open = {
    layer,
    close,
    id: card.id,
    redraw: async () => {
      settings = await loadSettings();
      if (drawn?.setAnki) drawn.setAnki(ankiFor(labels(settings.languages[0])));
      else await draw(false);
    },
    replace: async (next) => { card = next; await draw(true); },
  };
  document.body.append(layer);
  await draw(true);
  layer.style.visibility = "";
  before?.layer.remove();
  /* Asked for from another area: that area comes up once the card stands
     over it, so its own page never shows between. */
  if (area && areaShown() !== area) await showArea(area);

  if (!listening) {
    listening = true;
    /* Anki switched on, or a deck chosen, in the settings over this card. */
    await onSettingsChanged(() => open?.redraw());
  }
}
