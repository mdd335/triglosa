/* Wiring the window.

   Text arrives — out of another program through the shortcut, or typed into
   the original field — the language is recognised, the panels fill. Everything
   the model would add sits below and stays visibly empty until an endpoint is
   configured; that is the one thing this window says about a missing key.

   There is no entry field of its own. The original field is the entry
   field: reading and writing are two states of one box, and which of the two
   it is in is the only piece of interface state this file keeps. The settings
   have a window of their own and are not part of this one. */

import { watchEdgeSwipe, watchStatusTap } from "./edge-swipe.js";
import { onPhone, onWindows } from "../system.js";
import { SHORT_MAX_WORDS, runText, sentenceFor } from "../run.js";
import { wordCount } from "../text.js";
import { detectLanguage, keepsChosenLanguage, sentenceInChosen } from "../detect.js";
import { freeCard, hidingMeanings } from "../card.js";
import { addExample, explainMarked, explainMore } from "../ask.js";
import { answerKey, kept } from "../kept-answers.js";
import { chooseLanguage as choosePanel, configuredCount, otherPanels } from "../panels.js";
import { placeMarked, placesOfPick } from "../match/links.js";
import { HELPER_URL, PAIR_DOWNLOADABLE, createTranslationBackend } from "../platform/translation.js";
import { createLlmBackend } from "../platform/llm.js";
import { allowKeyboard, appleDictionary, soundFor, copyText, ensureTranslationHelper, feelHeld, hasShell, inSheet, languageIdentifier, modelFetch, noteFault, noteJournal, onOpenedWith, openUrl, paintGround, placeHandedOver, pasteHeld, pastedText, putAwayOverPage, searchName, searchUrl, shell, spellingChecker, textHandedOver, trace, translationFetch, wordAddress, wordAligner } from "../platform/env.js";
import { faultLine } from "../diagnostics.js";
import { NO_ACCESS, accessibilityAccess, insertText, keyLabels, useDirectSelection } from "../platform/capture.js";
import { hotkeyLabel, menuAccelerator } from "../hotkey.js";
import { countFault, countRead, countSeen } from "../platform/stats.js";
import { applyIconLook, applyPresence, applyScheme, applyTray, fitReadingWindow, showDueCount, hideWindow, onAppearAsked, onFreshAsked, onHandOverAsked, takenOver, unveilWindow, onSettingsChanged, onWindowShown, openCard, openLearn, openSettings, showNote, updateCard, showWindow } from "../platform/windows.js";
import { lightUp, onCapture, onCardCapture, registerShortcuts } from "../platform/shortcut.js";
import { HANDED_MOST, beginningOf, selectionSpan, sentenceAfter } from "../sentence.js";
import { rightToLeft, screenText } from "../screen-text.js";
import { copyRecognized, frameImage, onImageDropped, onScreen, readPicture, readScreen } from "../platform/screen.js";
import { searchLink } from "../platform/search.js";
import { sheetPuller } from "../platform/sheet-height.js";
import { createSpeech } from "../platform/speech.js";
import { sheetVoice } from "../platform/sheet-speech.js";
import { loadSettings, saveSettings } from "../platform/store.js";
import { createMemoryStore } from "../platform/memory.js";
import { HIDDEN, emptyMemory, entryWith, formsIn, hasCard, headwordOf, headwordsOf, cardNoun, keptAsCard, knownEntry, isOwnWord, nounAsMet, sensesOf, withFirstMeaning, withHiding, withWordRenamed, wordId } from "../memory.js";
import { baseFinder } from "./card-improver.js";
import { loadApiKey } from "../platform/keychain.js";
import { faultForCapture, faultOf } from "../faults.js";
import { faultText, labels, windowTitle } from "./labels.js";
import { MARKED, faultPlace, renderHeading, renderReading } from "./reading-view.js";
import { readingHelp } from "./reading-help.js";
import { helpMark } from "./help-mark.js";
import { readRecognized } from "../platform/translation.js";
import { barEdges, closeRowMenu, drawnWhenNotWriting, element, labelsInside, letMenusGrow, nameButton, placeRowMenu, quietContextMenu, rowButton, watchBarEdges, watchButtonRows, watchFootBars } from "./elements.js";
import { watchGlance } from "./glance-view.js";
import { glossOf } from "../glance.js";
import { casedLike } from "../parse/alternatives.js";
import { deviceBaseForm, deviceHeadword, verbInTranslation, verbMeaning } from "../base-form.js";
import { citationForm, isSupported, languageLabel } from "../languages/index.js";
import { answerableInReading, dueByLanguage, inLearning, queueOf, readingAnswerToday, whereInReviews, whyNotInReading, withReadingAnswer } from "../review.js";
import { whereText } from "./standing.js";
import { askedGapDue, entryGap, gapLanguage, heldPanels, noGapsShown, readingGap, restingWords, withGapShown, withReading } from "../gap.js";
import { createSchedule } from "../schedule.js";
import { iconPaths } from "./icons.js";
import { roomForExample, withExamples } from "../examples.js";
import { watchPaste } from "./paste-watch.js";
import { nameAreas, phoneAreas, settleAreas, showArea } from "./phone-areas.js";
import { stickyHeading } from "./sticky-heading.js";
import { cardLanguages, learnRules, learnedLanguages, levelFor, modelConsentFor, neededPairs, offersCard, phoneSettings, usesPermission } from "../settings.js";
import { carriedState, dropOldest, handOver, keptReading, lastPlace, orphanedLater, readingKey, readingsOf, settled as settledReading, takeOver } from "../history.js";

/* What a phone acts on of the settings (settings.js). */
const forSystem = (read) => (onPhone() ? phoneSettings(read) : read);

let settings = forSystem(await loadSettings());
/* The panels chosen in the window (chooseTarget), and the languages picked
   there, latest first. */
let panelChoice = null;
let recentTargets = [];

/* What a reading made now is an answer to: the settings and the panels
   chosen in the window. */
function keyNow() {
  return readingKey(settings, panelChoice);
}

/* Kept apart from the settings on purpose: the key lives in the system's own
   store and never travels with the settings file. */
let apiKey = await loadApiKey(settings);
let text = labels(settings.languages[0]);
/* The word memory as last read (below), and what of it is due as last put
   on the menu: here, before anything that may build the menu reads them. */
let memory = emptyMemory();
let dueShown = "";

/* The window has no bar of its own and no traffic lights: the shell hides
   them, and what would have stood in a strip of its own stands at the right
   end of the first heading line instead — the line that says what the box
   under it is. Its buttons belong to the window rather than to the
   text, so that line is the one thing in the sheet that does not scroll away.

   Drawn rather than written: a gear character arrives as an emoji in some
   fonts and as a missing glyph in others. */
const barIcon = (paths) =>
  `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor"
        stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
     ${paths}
   </svg>`;
const BACK = barIcon(iconPaths("previous"));
const FORWARD = barIcon(iconPaths("next"));
/* A plus: a reading that is not there yet. It stands before the gear, on the
   side the reading itself is on, because it is about the text and not about
   the app; the cross stands after it, where a window's own close button
   stands on every other window. */
const FRESH = barIcon(iconPaths("add"));
const CLOSE = barIcon(iconPaths("close"));
/* A pushpin, before the cross because it decides what the cross is for:
   pinned, the window stays above every other one until it is put away. Its
   body fills in while it is pinned. */
const PIN = barIcon(iconPaths("pin"));

const root = document.getElementById("app");
root.innerHTML = `
  <div class="topline" data-tauri-drag-region>
    <div class="heading" id="heading" data-tauri-drag-region></div>
    <div class="window-actions">
      <button id="back" class="icon">${BACK}<span class="pill-label"></span></button>
      <button id="forward" class="icon">${FORWARD}<span class="pill-label"></span></button>
      <button id="fresh" class="icon">${FRESH}<span class="pill-label"></span></button>
      <button id="pin" class="icon">${PIN}<span class="pill-label"></span></button>
      <button id="close" class="icon">${CLOSE}<span class="pill-label"></span></button>
    </div>
  </div>
  <div class="sheet" id="sheet"></div>
  <div class="status-line" id="status"></div>
`;

const freshButton = root.querySelector("#fresh");
/* A new card, on a phone alone: joined to the vocabulary, it needs no card
   in its symbol — the plus says it (author 2026-11-24, back in the bar
   since 2026-12-06). */
const cardButton = onPhone() && !inSheet() ? element("button", "icon") : null;
/* On a phone the areas' bar along the bottom (phone-areas.js), a plus
   joined to the translation and one to the vocabulary. The chevrons stay
   in the first line. In the translation sheet there are no areas: it shows
   the one text it was opened for. */
if (onPhone() && !inSheet()) {
  cardButton.type = "button";
  cardButton.innerHTML = `${FRESH}<span class="pill-label"></span>`;
  document.body.append(phoneAreas({
    text,
    actions: { translation: freshButton, vocabulary: cardButton },
    open: {
      translation: (again) => {
        pasteWatch.refresh();
        return again && toAreaStart("translation");
      },
      vocabulary: async (again) => {
        if (again) await toAreaStart("vocabulary");
        else await openVocabularyArea(null);
      },
      learning: async (again) => {
        if (again) await toAreaStart("learning");
        else await openLearningArea(null);
      },
      settings: async (again) => {
        if (again) await toAreaStart("settings");
        await openSettingsArea(again ? "" : null);
      },
    },
  }));
}
const closeButton = root.querySelector("#close");
const pinButton = root.querySelector("#pin");
/* What the reading window says about the reading on screen
   (reading-help.js): its sources and the hidden words it holds. On a phone
   behind a question mark before the pin, with how the translation is used
   and its buttons; on a computer under the word "Original" for a pointer
   resting on it, as the hints there always came (author 2026-11-27). */
const phoneHelp = onPhone() ? helpMark(text.readingHelp.label) : null;
if (phoneHelp) {
  phoneHelp.classList.add("window-help");
  pinButton.before(phoneHelp);
}
const helpMarkButton = phoneHelp?.querySelector(".learn-review-help-mark") || null;
const helpCard = phoneHelp?.querySelector(".learn-review-help-card") || element("div", "heading-sources");
helpCard.setAttribute("role", "note");
/* Shown, the card is part of the page's height: a short window grows for
   it (pageHeight). */
const helpShown = () => (phoneHelp
  ? helpMarkButton.getAttribute("aria-expanded") === "true"
  : helpCard.isConnected && parseFloat(getComputedStyle(helpCard).opacity) > 0.5);
if (phoneHelp) new MutationObserver(() => fitSoon()).observe(helpMarkButton, { attributes: true, attributeFilter: ["aria-expanded"] });
else {
  /* The card comes after a pause (style.css); the window grows once it
     stands, and shrinks back as the pointer leaves. */
  let waiting = 0;
  root.addEventListener("pointerover", (event) => {
    if (!event.target.closest?.(".topline .heading > .name")) return;
    clearTimeout(waiting);
    waiting = setTimeout(() => fitSoon(), 1000);
  });
  root.addEventListener("pointerout", (event) => {
    if (!event.target.closest?.(".topline .heading > .name")) return;
    clearTimeout(waiting);
    fitSoon();
  });
}
const backButton = root.querySelector("#back");
const forwardButton = root.querySelector("#forward");
const heading = root.querySelector("#heading");
/* The line names the section at the top (sticky-heading.js). */
const stuckHeading = stickyHeading({ band: root.querySelector(".topline"), heading, sheet: root.querySelector("#sheet") });
const sheet = root.querySelector("#sheet");
const statusLine = root.querySelector("#status");

labelsInside(root);

/* What a word of the original became in the reader's own panel, over the
   word while the pointer rests on it. Only over a reading, never over a text
   being written. */
const glance = watchGlance({
  sheet,
  layer: root,
  reading: () => (current && !editing ? { state: current, reader: settings.languages[0] } : null),
  signs: () => settings.glance !== false,
});

/* While the language is still being found, the translation sheet holds its
   buttons back and says so only after a moment (style.css): most texts are
   known at once, and a flash of both read as flicker. */
const say = (message) => {
  statusLine.textContent = message || "";
  document.documentElement.toggleAttribute("data-detecting", !!message && message === text.detecting);
  fitSoon();
};

/* The pending fit of the window to its page, and what watches the page for
   it — see pageHeight. */
let fitting = 0;
let fittingLate = 0;
let settling = Promise.resolve(false);
/* While a word is being picked the pointer is down and only its frame moves;
   the window keeps its size until the pointer is released. Fitted on the
   press and again on the release, the first pick of a reading — the one that
   adds the area for it — ran two animations to two different heights one
   after the other whenever the click was slower than a frame, and the window
   twitched. */
let pointerDown = false;
const letGo = () => {
  if (!pointerDown) return;
  /* After the pick has drawn what the release decided. */
  setTimeout(() => { pointerDown = false; fitSoon(); }, 0);
};
document.addEventListener("mouseup", letGo);
/* A button let go outside the window never reaches it as a mouseup, and the
   window would keep its size for good — through every reading after it. By
   the time another program has the focus, the press is over. */
window.addEventListener("blur", letGo);
const heightWatch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => fitSoon());

/* The program the current text was read out of, and the one a translation
   goes back into. Zero means there is none — the text was typed or pasted
   here, and then there is nothing to replace anywhere. */
let source = 0;

/* Whether the optional Accessibility permission is there (`trusted`), and
   whether the reader wants it used for the selection — the settings' switch
   (`granted`). Off, the shortcut reads
   what the reader copied, the menu bar's entry says so, and a translation
   has no Insert: that button is the permission's other half, and Copy stands
   beside it anyway. Insert also needs the whole Mac allowed (`insertable`):
   with only some programs chosen (macOS 27.3) the selection is read there,
   but no key reaches any program. Asked again whenever the window comes
   forward — the reader turns the switch in System Settings, which takes the
   window away, and comes back — rather than on a timer. */
let granted = false;
let trusted = false;
let insertable = false;

async function checkPermission() {
  const access = hasShell() ? await accessibilityAccess() : NO_ACCESS;
  const there = access.state !== "none";
  const now = there && usesPermission(settings);
  const inserts = now && access.state === "all";
  if (now === granted && there === trusted && inserts === insertable) return;
  trusted = there;
  granted = now;
  insertable = inserts;
  tools = makeTools();
  applyMenu();
  draw();
}

/* The one line that teaches copying before the shortcut, shown where the
   shortcut found nothing new copied. Once a copied text has come through in
   this session the reader knows, and a shortcut pressed only to bring the
   window back says nothing. */
let copiedOnce = false;

/* The original field's two states, and what stands in it. The text is kept
   here rather than read back out of the field, because the field only exists
   while it is being written in. */
let editing = true;
let draft = "";

/* The last state a run produced. The window keeps it so that picking a word
   redraws from it instead of starting over. Nothing means nothing has been
   read yet — or the last attempt came to nothing, which looks the same and
   should. */
let current = null;
/* What the last fold left folded away, for the next reading (see fold). */
let folds = new Set();
let currentLlm = null;
/* Whether a reading is being worked on. The warm-up asks, so that it never
   stands in front of the thing it exists to make faster. */
let reading = false;

/* The last few readings, whole — the panels, the verbs, the terms and every
   word that was explained. Going back to one therefore costs nothing at all:
   the answers are in it already and only have to be drawn again.

   In memory and nowhere else. The window hides rather than closes, so this
   outlives the way it is normally put away, and a reader's texts stay out of
   any file. How many is the reader's choice (`kept` in the settings); none
   still holds the one on screen, with no chevrons to step by.

   `place` is which of them is on screen. One past the end means a sheet that
   is not one of them yet: a blank one waiting to be written in, or a reading
   still being worked out. */
const history = [];
let place = 0;
/* The selection the reading on screen was made from, for a page built in
   this one's place to read again while the reading is still being worked
   out (handOver). */
let lastSelection = null;
/* The text of an address as cut to HANDED_MOST, while it is the one read. */
let handedCut = null;
/* What was written on a blank sheet and not read yet, kept when the reader
   steps back from it (goTo) and given back by the step forward. A reading
   that starts, or the plus's blank sheet, lets it go. */
let unsent = "";

function remember(entry) {
  unsent = "";
  history.push(entry);
  dropOldest(history, settings, entry);
  place = history.length - 1;
}

/* A run that produced nothing at all leaves no entry behind: there would be
   nothing in it to come back to, and it would take a place
   from a translation that has something to show. */
function forget(entry) {
  const index = history.indexOf(entry);
  if (index === -1) return;
  history.splice(index, 1);
  if (place > index) place--;
  else if (place === index) place = history.length;
}

async function goTo(index) {
  if (index < 0 || index > lastPlace(history, unsent) || index === place) return;
  if (place === history.length && editing && !current) unsent = draft.trim() ? draft : "";
  if (index === history.length) return backToUnsent();
  place = index;
  edited = null;
  const entry = history[index];
  draft = entry.draft;
  source = entry.source;
  current = entry.state;
  editing = false;
  /* Rebuilt because the way back into another program hangs on which program
     this reading came out of, and that is different for every entry. */
  await modelForKept();
  tools = await makeTools();
  draw();
  toTop();
  /* A kept reading carries its own reason, and it is as true now as it was
     then: this is the only place it stands. */
  sayFor(current);
}

/* A kept reading shown, perhaps the first thing a page shows (one handed
   over by the translation sheet or by the window before): a word picked in
   it is asked about with the model configured now, as after a change of
   the settings — no reading of this page's own may have set one. */
async function modelForKept() {
  currentLlm = (await backends()).llm;
}

/* The blank sheet stepped back from, with what was written on it. */
function backToUnsent() {
  place = history.length;
  edited = null;
  source = 0;
  draft = unsent;
  current = null;
  editing = true;
  draw();
  toTop();
  focusDraft();
  say("");
}

/* Drawn from the state rather than kept alongside it: every path through this
   file ends in a drawing, and one that forgot to say so would leave a chevron
   pointing at nothing. */
function applyHistory() {
  backButton.disabled = place <= 0;
  forwardButton.disabled = place >= lastPlace(history, place < history.length ? unsent : "");
  for (const button of [backButton, forwardButton]) button.style.display = settings.kept ? "" : "none";
}

/* Which kept translation is on screen, and whether a run's answers still
   belong there. A run goes on filling its own entry wherever the reader has
   walked off to — that is the whole point of keeping unfinished ones — but it
   may only draw when it is the one being looked at, and not over a field
   somebody is typing in. */
const showing = () => history[place] || null;

function update(entry) {
  if (editing || showing() !== entry) return;
  current = entry.state;
  draw();
}

function applyLanguage() {
  /* Whatever stands in the status line was written in the language being left
     behind, and there is no way to write it again — it said what had just
     happened, and that is over. Better gone than half-translated. */
  if (text !== labels(settings.languages[0])) say("");
  text = labels(settings.languages[0]);
  nameTitleBar();
  if (onPhone()) nameAreas(text);
  showPin();
  /* The menu bar symbol is named in the same language as everything else,
     and it is the only piece of interface outside the two windows. */
  applyMenu();
}

/* The keys this window answers to itself, written the way each system
   writes them. */
const WINDOW_KEYS = onWindows()
  ? { close: "Esc", pin: "Ctrl+.", back: "Alt+←", forward: "Alt+→" }
  : { close: "esc", pin: "⌘.", back: "⌘←", forward: "⌘→" };

/* Named the way every other symbol button in the window is named: the word
   appears over the button while the pointer rests on it. The system's own
   tooltip is not asked for on top of it — one button, one answer. A button
   a key also reaches names the key beside the word; a new translation only
   where the reader set a combination for it. */
async function nameTitleBar() {
  nameButton(backButton, text.historyBack, onPhone() ? "" : WINDOW_KEYS.back);
  nameButton(forwardButton, text.historyForward, onPhone() ? "" : WINDOW_KEYS.forward);
  nameButton(closeButton, text.closeWindow, WINDOW_KEYS.close);
  nameButton(freshButton, text.newReading);
  if (cardButton) nameButton(cardButton, text.trayCardBlank);
  dueShown = "";
  if (!settings.freshHotkey || onPhone()) return;
  keyLayout = keyLayout || keyLabels();
  const layout = await keyLayout;
  /* Read again after the wait: the settings may have changed meanwhile. */
  nameButton(freshButton, text.newReading, hotkeyLabel(settings.freshHotkey, layout));
}

/* The menu bar symbol's entries, and the shortcut written beside the one that
   does what it does — in the characters of the reader's keyboard, which only
   the shell can read. Asked again after every settings change, because the
   shortcut may be what changed. */
let keyLayout = null;
async function applyMenu() {
  keyLayout = keyLayout || keyLabels();
  const words = {
    translating: text.trayTranslating,
    cards: text.trayCards,
    show: text.trayShow,
    capture: granted ? text.trayCapture : text.trayCaptureCopied,
    fresh: text.newReading,
    card: granted ? text.trayCard : text.trayCardCopied,
    blankCard: text.trayCardBlank,
    screen: text.trayScreen,
    screenCopy: text.trayScreenCopy,
    screenCard: text.trayScreenCard,
    learning: text.trayLearning,
    learn: text.trayOpenApp,
    /* A line per language, what is due at its right edge in grey where a
       shortcut stands on others: on the Mac AppKit's badge, on Windows
       after a tab, which its menus draw there; nothing where nothing is
       ready (author 2026-11-17). */
    reviews: dueNow().map(({ code, count }) => {
      const name = languageLabel(code, settings.languages[0]) || code;
      const due = count > 0 ? text.trayDue(count) : "";
      return onWindows()
        ? { code, label: due ? `${name}\t${due}` : name, badge: "" }
        : { code, label: name, badge: due };
    }),
    settings: text.settings,
    updates: text.trayUpdates,
    help: text.trayHelp,
    restart: text.trayRestart,
    quit: text.trayQuit,
    /* The Mac's menu bar, in the interface's language too, with the way to
       the settings where every Mac app has it (author 2026-11-25). */
    app: onWindows() ? null : { ...text.appMenu, quit: text.trayQuit },
  };
  const layout = await keyLayout;
  /* A Windows menu writes whatever follows a tab at the right edge of its
     entry, which is where the shortcut goes, named the way the settings name
     it. Handed over as an accelerator instead, it was drawn from the key's
     American name: Ctrl+Ä came out as Ctrl+'. */
  const entries = {
    capture: settings.hotkey, fresh: settings.freshHotkey, card: settings.cardHotkey,
    screen: settings.screenHotkey, screenCopy: settings.screenCopyHotkey, screenCard: settings.screenCardHotkey,
  };
  if (onWindows()) {
    for (const [entry, hotkey] of Object.entries(entries)) {
      const label = hotkeyLabel(hotkey, layout);
      if (label) words[entry] += `\t${label}`;
    }
    applyTray(words);
    return;
  }
  applyTray(words, Object.fromEntries(Object.entries(entries)
    .map(([entry, hotkey]) => [entry, menuAccelerator(hotkey, layout)])));
}

/* The combinations, handed to the shell. Done again after every change in the
   settings, so an old one is never left holding on. */
async function applyShortcut() {
  await useDirectSelection(usesPermission(settings));
  const failed = await registerShortcuts(settings);
  if (failed) say(text.hotkeyFailed(failed));
}

/* The answer a press asked for, while it is being written. */
const choosing = new Map();
let readingSchedule = null;

/* The first of these words, in this language, whose entry has a card —
   for the card button's look and its press alike. `noun` whether they are
   known to be a noun or none (nounAsMet). */
function cardedEntry(language, words, bases = [], noun = null) {
  for (const word of [words].flat().filter(Boolean)) {
    const entry = entryWith(memory, language, word, bases, { noun });
    if (entry && hasCard(entry)) return entry;
  }
  return null;
}

/* Everything a row's buttons can set off. Assembled once per run, because
   whether there is a program behind the text — and whether the flashcards are
   switched on — can have changed since the last one. */
function makeTools() {
  return {
    reader: settings.languages[0],
    copy: copyText,
    open: openUrl,
    /* Into the program the reader was last working in — they may have
       clicked into another field since the text was read, or typed the text
       here — and only where none is known into the one it was read out of;
       the shell brings that program in front. The window goes away first
       unless it is pinned, and comes back if the writing failed, or the
       reason for it would be announced to an empty screen. */
    insert: insertable
      ? async (value) => {
          const pinned = settings.pinned;
          if (!pinned) await hideWindow();
          try {
            await insertText(source, value);
          } catch (error) {
            if (!pinned) await showWindow();
            const unreadable = faultForCapture(String(error?.message ?? error));
            if (unreadable) showNote(faultText(settings.languages[0], unreadable));
            throw new Error(text.insertNoWay(error.message || String(error)), { cause: error });
          }
        }
      : null,
    /* The translation sheet offers inserting in copying's place. */
    insertOnly: inSheet(),
    search: async (term) => openUrl(searchLink(await searchUrl(settings.search), term)),
    /* Which service that is, for the button's hover. */
    searchName: () => searchEngine,
    /* Where a missing language pack is loaded. */
    translations: () => openSettingsWindow("translation"),
    /* The reading made again, where a panel came to nothing. */
    readAgain: () => readAgain(),
    /* Opens the card in a window of its own and files nothing. What happens
       to it afterwards is that window's business — copied out field by field,
       copied as one line, or handed to Anki where the reader set that up. */
    card: async (card, { language = card.termLanguage, words = [], kind = "", fresh = false } = {}) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      /* A word whose card is in the reader's vocabulary is shown there,
         where a card is corrected; this window only makes cards. Every
         word on the list has one, a hidden one too (author 2026-11-23).
         Looked for as the button looked (`words`, in `language`), and by
         the card's own term. `fresh`: a card of its own all the same, for a
         word the reader says was found under another one's. */
      const bases = [card.base].filter(Boolean);
      const noun = cardNoun(card, { language, kind });
      const carded = fresh ? null : cardedEntry(language, words, [], nounAsMet(language, words, kind))
        || cardedEntry(card.termLanguage, [card.seen, card.term], bases, noun);
      if (carded) {
        await showLearn(wordId(carded.language, carded.word));
        return;
      }
      const kept = fresh ? null : entryWith(memory, card.termLanguage, [card.seen, card.term].filter(Boolean), bases, { noun });
      await showCard(windowTitle(text.cardCreate), { ...card, stored: kept ? wordId(kept.language, kept.word) : "", id });
    },
    /* Which languages are worth a card is the reader's answer, by place in
       their own list. Asked per row, because the language is the word's and
       not the text's. */
    cardFor: (code) => offersCard(settings, code),
    /* Apple's dictionary for a word no model explains, where the word stands
       (`at`, in the window's points) — see platform/dictionary.js. */
    dictionary: async (term, at) => (await appleDictionary())?.show(term, at),
    /* The reader's word list: which words are hidden from the terms and
       which have a card, asked per row, and a word hidden or shown there. */
    words: {
      hidden: (language, term, bases = []) =>
        !!knownEntry(memory, language, term, formsIn(memory, language, HIDDEN, settings.learn.autoHide, learnRules(settings, language).direction), bases),
      hide: async (language, { word, seen, meaning, base, verb = false }, on) => {
        const reader = settings.languages[0];
        const meanings = hidingMeanings(meaning, { verb });
        await memoryStore.change((list) => withHiding(list, { language, word, seen, meanings, base, on, reader }));
        if (!on) return;
        /* Written anew as a dictionary writes it, where that is more than
           the word (author 2026-11-19): "Lehrerin" becomes "der Lehrer / die
           Lehrerin", which its page shows and which finds both. Its one
           meaning, beside it, in its base form: "Lehrerinnen" "Lehrerin" —
           but no expression, which alone would read word for word. */
        const find = baseFinder(settings);
        const first = verb ? "" : meanings[0]?.text || "";
        const [named, based] = await Promise.all([
          find(language, base || word).catch(() => ""),
          first && wordCount(first) <= SHORT_MAX_WORDS
            ? find(reader, first, { meaning: base || word, meaningLanguage: language, beside: false }).catch(() => "") : "",
        ]);
        if (!named && !based) return;
        await memoryStore.change((list) => {
          const entry = entryWith(list, language, [seen, word].filter(Boolean), base ? [base] : []);
          if (!entry || keptAsCard(entry)) return list;
          const next = withFirstMeaning(list, { language, word: entry.word, from: first, to: based });
          if (!named || headwordsOf(language, entry.word).includes(headwordOf(language, named))) return next;
          return withWordRenamed(next, { language, word: entry.word, to: named });
        });
      },
      /* Whether one of these words has a card in the vocabulary; `kind` the
         class the reading named them. */
      carded: (language, words, kind = "") => !!cardedEntry(language, words, [], nounAsMet(language, words, kind)),
      /* What the vocabulary button of a word with a card opens (author
         2026-12-14): the card's word and first meaning with how many more,
         where it stands in the reviews, and the reviews' three answers where
         it can be answered from this place in the reading (`quiz`, which
         answers the place offers: reading-view.js, askFrom; `answers`: the
         question they answer, today's
         answer from a reading, `fixed` once the card was answered elsewhere
         since);
         `other` where the word in the text is not the card's own, which may
         be another word filed under it. */
      menu: (language, words, kind = "", { way = "recognize", quiz = "read" } = {}) => {
        const entry = cardedEntry(language, words, [], nounAsMet(language, words, kind));
        if (!entry) return null;
        const reader = settings.languages[0];
        const rules = learnRules(settings, entry.language);
        const senses = sensesOf(entry, reader);
        const [from, to] = way === "produce" ? [reader, entry.language] : [entry.language, reader];
        const otherOnly = text.directionOnly(languageLabel(to, reader), languageLabel(from, reader));
        const learning = inLearning(entry);
        const given = readingAnswerToday(entry, way);
        /* Not when it is asked next (author 2026-12-15): only why there are
           no answers here — the other way alone learned or begun, said as
           the word page's switch says it — or that it is not learned; and
           where a word still waits in the queue of new words, its place
           there, as its page says it. */
        const other = quiz !== "none" && ["wayOff", "afterOther"].includes(whyNotInReading(entry, rules, way));
        const queued = learning && ["place", "first"].includes(whereInReviews(memory, entry, { rules })?.kind)
          ? whereText(memory, entry, { text, reader, rules }) : "";
        let reason = "";
        if (!learning) reason = text.wordNotLearning;
        else if (other) reason = otherOnly;
        const status = [reason, queued].filter(Boolean).join("\n");
        const asks = {
          read: () => text.readingAsk,
          gap: () => "",
          forgot: () => (way === "produce" ? text.readingAskForgotWord(languageLabel(entry.language, reader)) : text.readingAskForgotMeaning),
        };
        const ask = (asks[quiz] || asks.forgot)();
        return {
          word: entry.word, language: entry.language, meanings: senses,
          status,
          answers: quiz !== "none" && answerableInReading(entry, rules, way) ? { ask, fixed: !!given && !given.last,
                                                              grade: choosing.get(`${wordId(entry.language, entry.word)}:${way}`) ?? given?.grade ?? 0 } : null,
          other: !isOwnWord(entry, words),
        };
      },
      /* An answer from the reading, as in the reviews (withReadingAnswer):
         one a day, another replacing it, the same one taking it back. */
      answer: async (language, words, kind, grade, way = "recognize") => {
        const entry = cardedEntry(language, words, [], nounAsMet(language, words, kind));
        if (!entry) return;
        const word = wordId(entry.language, entry.word);
        const id = `${word}:${way}`;
        /* Marked as chosen at once: a reading drawn before the answer is
           written shows it so too. */
        choosing.set(id, readingAnswerToday(entry, way)?.grade === grade ? 0 : grade);
        let wrote = false;
        try {
          const schedule = await (readingSchedule ??= createSchedule());
          await memoryStore.change((list) => {
            const next = withReadingAnswer(list, { word, way, grade, rules: learnRules(settings, entry.language), schedule });
            wrote = next !== list;
            return next;
          });
        } catch (error) {
          wrote = false;
          noteJournal(`reading answer not written: ${error?.message ?? error}`);
        } finally {
          choosing.delete(id);
          /* Where nothing was written, no change redraws the reading: the
             menu is drawn anew from what stands, not from the press. */
          if (!wrote && current) drawForMemory();
        }
      },
    },
    speak: speech.speak,
    canSpeak: speech.canSpeak,
    /* On a phone, the buttons under a new translation's field: what was
       copied, greyed while nothing was, and a picture's text ("camera",
       "library" or "files"). */
    picture: onPhone() ? recognisePicture : null,
    paste: onPhone() ? pasteClipboard : null,
    copied: () => pasteWatch?.held() ?? true,
    /* On a computer a picture dropped on the window is read (onImageDropped). */
  };
}

/* The word memory as the file last had it: read once, and again whenever
   this window or another changes it. A reading on screen is drawn again,
   so that a row's button says what is now true. */
const memoryStore = createMemoryStore();
/* The reading's marks of kept words drawn anew, once the reader is out of
   the field they are writing in: a sync may bring words at any moment. */
const drawForMemory = drawnWhenNotWriting(document.body, () => {
  if (current) draw();
});
const memoryRead = (list) => {
  memory = list;
  memoryKnown = true;
  showDue();
  if (current) drawForMemory();
};

/* What is due today, language by language: on the menu bar's menu, a line
   each, and on the vocabulary's button in the title line, the whole of it
   — the reminder to learn stands where the reader already looks, and only
   where they learn in Triglosa at all. Looked at again whenever the memory
   changes and every few minutes, for a day turning or a step of minutes
   coming due; the menu is built anew only when something on it changed. */
const dueNow = () => dueByLanguage(memory, {
  languages: learnedLanguages(settings),
  rulesOf: (code) => learnRules(settings, code),
});
function showDue() {
  const due = dueNow();
  const total = due.reduce((sum, { count }) => sum + count, 0);
  /* On a phone learning's flag lights up while cards are ready, always
     (author 2026-12-06); a computer says it in the vocabulary itself. */
  const host = onPhone() ? document.querySelector('.phone-area[data-area="learning"]') : null;
  host?.classList.toggle("due", total > 0);
  showDueCount(total, settings.learn.trayCount, text.learnDue(total)).catch(() => {});
  remindLater();
  const key = JSON.stringify(due);
  if (key !== dueShown) {
    dueShown = key;
    applyMenu();
  }
}
setInterval(showDue, 5 * 60000);

/* On a phone, the reminders of due cards — the number on the app's symbol
   and the daily note — laid down anew with the system whenever what is
   due may have changed, a moment after, and at once as the app goes to
   the background (reminders.js). Not before the memory was read: an
   empty one would take the number off the symbol. */
let memoryKnown = false;
let reminding = 0;
function remindLater() {
  if (!onPhone() || !memoryKnown) return;
  clearTimeout(reminding);
  reminding = setTimeout(remindNow, 1500);
}
async function remindNow() {
  if (!onPhone() || !memoryKnown) return;
  clearTimeout(reminding);
  const [{ reminderPlan }, { layReminders }] = await Promise.all([import("../reminders.js"), import("../platform/reminders.js")]);
  await layReminders(reminderPlan(memory, {
    languages: learnedLanguages(settings),
    rulesOf: (code) => learnRules(settings, code),
    badge: settings.learn.badge,
    remind: settings.learn.remind,
    remindAt: settings.learn.remindAt,
    text: text.reminderText,
  })).catch(() => {});
}
/* A reminder tapped opens learning at its start (author 2026-11-25; its
   own area since 2026-12-03); heard as the app comes to the
   front, and once more a moment later, since iOS may tell of the tap only
   after it is in front. */
async function openIfReminded() {
  const { wasReminded } = await import("../platform/reminders.js");
  if (!(await wasReminded().catch(() => false))) return;
  const { LIST_ASKED } = await import("./learn-page.js");
  await showLearn(LIST_ASKED);
}
if (onPhone()) {
  document.addEventListener("visibilitychange", () => {
    noteJournal(document.hidden ? "page put away" : "page shown");
    if (document.hidden) {
      remindNow();
      return;
    }
    /* A day may have turned while the app was away, its timers stopped. */
    if (memoryKnown) showDue();
    openIfReminded();
    setTimeout(openIfReminded, 1000);
  });
  setTimeout(openIfReminded, 500);
  /* A page that did not get to run for a while though it was on screen is
     a line in the app's journal: busy with itself, or its process held up.
     A tick missed while the app was away proves nothing. */
  let ticked = Date.now();
  let seen = !document.hidden;
  document.addEventListener("visibilitychange", () => {
    ticked = Date.now();
    seen = !document.hidden;
  });
  setInterval(() => {
    const now = Date.now();
    if (seen && !document.hidden && now - ticked > 8000) noteJournal("page stalled");
    ticked = now;
    seen = !document.hidden;
  }, 2000);
}
memoryStore.load().then(memoryRead, () => {});
memoryStore.onChanged(memoryRead);

/* One for the window's life. Its voices can arrive after the first drawing,
   and a reading on screen then gets its loudspeakers. In the translation
   sheet the sheet itself speaks (sheet-speech.js). */
const voice = inSheet() ? sheetVoice(shell) : { synth: globalThis.speechSynthesis, Utterance: globalThis.SpeechSynthesisUtterance };
const speech = createSpeech(voice.synth, voice.Utterance, () => {
  if (current) draw();
}, soundFor);

/* The name of the service the search opens, once the shell has said which
   the Mac is set to; drawn again where it changed under a reading. */
let searchEngine = "";
function learnSearchEngine() {
  searchName(settings.search).then((name) => {
    if (name === searchEngine) return;
    searchEngine = name;
    if (current) draw();
  }, () => {});
}
learnSearchEngine();

/* Whether something was copied, for the button under a new translation's
   field on a phone. */
const pasteWatch = onPhone() ? watchPaste(pasteHeld) : null;

let tools = { reader: settings.languages[0], copy: copyText, open: openUrl,
              search: async (term) => openUrl(searchLink(await searchUrl(settings.search), term)),
              searchName: () => searchEngine,
              translations: () => openSettingsWindow("translation"),
              card: null, cardFor: () => false, insert: null,
              speak: speech.speak, canSpeak: speech.canSpeak, picture: onPhone() ? recognisePicture : null,
              paste: onPhone() ? pasteClipboard : null, copied: () => pasteWatch?.held() ?? true };

/* What the line under the sheet says while a reading is on screen: the one
   reason nothing came of it, or what the run is doing, or nothing at all.

   The reason stands once, at the first area that is empty because of it
   (faultPlace, author 2026-12-06): testers overlooked it down here. One
   endpoint and one model fail for all areas at once, so the others only say
   that they are empty. Only where no area can carry it does this line. */
function sayFor(state) {
  if (state?.fault && !faultPlace(state, settings)) return say(faultText(settings.languages[0], state.fault));
  say(state?.busy && !state.source ? text.detecting : showing()?.cut || state?.panels?.some((panel) => panel.cut) ? text.onlyBeginning : "");
}

/* Back to the top of the sheet. Only where the sheet becomes a different one
   — a reading that has just started, one stepped back to, a blank sheet. A
   reader scrolled halfway down one reading would otherwise arrive halfway
   down the next, at whatever happens to stand there. Never during a run: the
   sheet fills while it is being read, and a page that jumped to the top on
   every arriving piece would take the reading away from the reader. */
/* On a phone the whole page scrolls, the first line with it (style.css). */
const toTop = () => { sheet.scrollTop = 0; root.scrollTop = 0; };

watchButtonRows();

/* The top line is divided from the page only while something has gone
   up past it; every bar at a foot — the areas' bar, a card's ways out, the
   reviews' answers — only while the page goes on under it (footBarLines). */
if (onPhone()) {
  const footLines = watchFootBars();
  const edge = watchBarEdges(root, { above: "more-above" });
  new ResizeObserver(() => { edge(); footLines(); }).observe(sheet);
  /* The sheets over the reading — the settings, a card, the first steps —
     have their bar divided from the page the same way: only while
     something has gone up under it (author 2026-11-13). Each scrolls in
     the part under its bar. */
  document.addEventListener("scroll", (event) => {
    const scroller = event.target;
    /* The sheet itself, or the frame its top line shares (settings-sheet.js). */
    const parent = scroller?.parentElement;
    const over = parent?.classList?.contains("sheet-frame") ? parent.parentElement : parent;
    if (!over?.classList?.contains("settings-sheet")) return;
    barEdges(scroller, { top: over, above: "scrolled" });
  }, { capture: true, passive: true });

  /* Whatever the page holds changing, the bars at a foot are divided anew,
     after its rows of buttons are fitted (`watchButtonRows`, watching
     first). */
  const pageChanged = () => {
    footLines();
    /* A sheet's page changes height without a change of what it holds —
       a field growing to its text: measured again whenever it does. */
    for (const scroller of document.querySelectorAll(SHEET_SCROLLERS)) {
      for (const part of [scroller, ...scroller.children]) {
        if (watchedParts.has(part)) continue;
        watchedParts.add(part);
        partSizes.observe(part);
      }
    }
  };
  /* The part of each sheet that scrolls: the sheet's own child, or the one
     under the top line where the two share a frame (settings-sheet.js) —
     measured again as what it holds grows shorter, or the line over the
     bar stayed (author 2026-11-25). */
  const SHEET_SCROLLERS = ".settings-sheet > :not(.sheet-frame), .settings-sheet > .sheet-frame > :not(.sheet-top)";
  const watchedParts = new WeakSet();
  const partSizes = new ResizeObserver(() => footLines());
  let changing = 0;
  const pageChangedSoon = () => {
    if (!changing) changing = requestAnimationFrame(() => { changing = 0; pageChanged(); });
  };
  new MutationObserver(pageChangedSoon).observe(document.body, { childList: true, subtree: true });
  window.addEventListener("resize", pageChangedSoon);
  pageChangedSoon();

  watchEdgeSwipe(document);
  watchStatusTap(document);

  /* The keyboard covers the lower part of the page without making the page
     any shorter, so the system would let the whole of it be pushed up and
     the bar along the bottom float in the middle. The page is told how much
     is covered and ends above it (style.css); the bar has nothing to do
     while something is being written and goes. */
  const seen = window.visualViewport;
  if (seen) {
    const covered = () => {
      const keyboard = Math.max(0, window.innerHeight - seen.height);
      const up = keyboard > 80;
      document.documentElement.classList.toggle("keyboard", up);
      document.documentElement.style.setProperty("--keyboard", `${up ? keyboard : 0}px`);
      edge();
      if (up || inSheet()) toSight();
    };
    /* The page as a whole is held still (Translation.swift), so the field
       written in is brought into sight in the part that scrolls round it —
       once that part ends above the keyboard. */
    const intoSight = () => {
      const field = document.activeElement;
      if (!field?.matches?.("textarea, input:not([type=checkbox])")) return;
      /* A sentence and its translation are written as one: both shown,
         where they fit. */
      const pair = field.closest(".card-context, .card-example");
      const room = field.closest(".card-window")?.clientHeight || 0;
      (pair && pair.getBoundingClientRect().height < room * 0.6 ? pair : field).scrollIntoView({ block: "nearest" });
    };
    /* The translation sheet is made shorter by the keyboard instead of
       covered, on the phone only once the keyboard has come in: the field
       is brought into sight then too. */
    const toSight = () => {
      requestAnimationFrame(intoSight);
      if (inSheet()) setTimeout(intoSight, 450);
    };
    document.addEventListener("focusin", () => {
      if (document.documentElement.classList.contains("keyboard") || inSheet()) toSight();
    });
    seen.addEventListener("resize", covered);
    if (inSheet()) window.addEventListener("resize", toSight);
    /* What is left to push is the page as a whole, by a finger that drags
       where nothing scrolls. That drag is not taken up; pulling the page
       back afterwards would fight the system frame by frame. A field being
       written in keeps its own gestures. */
    document.addEventListener("touchmove", (event) => {
      if (!document.documentElement.classList.contains("keyboard")) return;
      if (event.target.closest?.("textarea, input")) return;
      const scroller = event.target.closest?.("#app, .settings-window, .card-window");
      if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 1) event.preventDefault();
    }, { passive: false });
  }
}

/* The question mark's card, rebuilt only when what it says changes. */
function drawHelp() {
  const parts = readingHelp(current, {
    text, settings, recognizedBy: showing()?.recognized || null, reading: !!current?.panels?.length && !editing,
  });
  const key = parts.map((part) => part.textContent).join("\n");
  helpMarkButton?.setAttribute("aria-label", text.readingHelp.label);
  if (!phoneHelp && helpCard.parentNode !== heading) heading.append(helpCard);
  if (helpCard.dataset.key === key) return;
  helpCard.dataset.key = key;
  helpCard.replaceChildren(...parts);
}

function draw() {
  /* The drawing answers with what the line above the sheet says — the
     original's heading, which lives up there because that line carries the
     window's buttons and they may not scroll away with the text. */
  drawReading();
  renderHeading(heading, current, {
    text, settings, editing, recent: recentChoices, onLanguage: current?.panels?.length ? chooseLanguage : null,
  });
  drawHelp();
  applyHistory();
  watchHeight();
  glance.refresh();
  stuckHeading.refresh();
  pasteWatch?.refresh();
  if (inSheet()) drawSheet();
}

/* What the translation sheet's half height cuts by (style.css): a word
   looked up keeps its entry's term in sight, and an original longer than
   two lines is cut to one, so that the translations, as long as it, show
   beneath it. Its lines are estimated from its length — a character half
   as wide as the text is tall — not measured. */
let sheetKept = null;
function drawSheet() {
  document.documentElement.toggleAttribute("data-sheet-waiting", !current && !draft);
  /* A reading once settled is kept where the app takes it (takeFromSheet):
     loaded anew, the sheet shows it rather than asking for it again. */
  const shown = history[place];
  if (shown && shown !== sheetKept && settledReading(shown)) {
    sheetKept = shown;
    shell("write_state", { name: "handed", contents: handOver(history, place) }).catch(() => {});
  }
  const sheet = root.querySelector("#sheet");
  sheet.toggleAttribute("data-short", !!current?.short);
  const box = sheet.querySelector(":scope > .pane:first-child .box");
  const size = box ? parseFloat(getComputedStyle(box).fontSize) : 0;
  const perLine = size ? box.clientWidth / (size / 2) : Infinity;
  sheet.toggleAttribute("data-long", (draft || "").length > 2 * perLine);
}

/* The window is as tall as what it holds, the way Spotlight is: a blank
   sheet is a field, a short reading a short window, and a long one grows to
   the bottom of the screen's free part and scrolls there. The top edge stands
   still and the change is animated (the shell's fit_reading_window).

   While answers are still arriving it only grows: a placeholder replaced by a
   shorter answer would otherwise make the window bob. Once they are in it
   fits exactly, and so on a fold, a step back or forward and a blank sheet.

   Measured rather than counted: the line above the sheet, the sheet down to
   the bottom of its last section and its own padding, and the line under it. */
function pageHeight() {
  const last = sheet.lastElementChild;
  const top = sheet.getBoundingClientRect().top;
  /* With the margin under it: the locked line's, measured, was six pixels
     the window could be scrolled by. */
  const margin = last ? parseFloat(getComputedStyle(last).marginBottom) || 0 : 0;
  const bottom = last ? last.getBoundingClientRect().bottom + margin + sheet.scrollTop : top;
  const padding = parseFloat(getComputedStyle(sheet).paddingBottom) || 0;
  const height = root.querySelector(".topline").offsetHeight + (bottom - top) + padding + statusLine.offsetHeight;
  /* The question mark's card where it is shown, with a little room under it. */
  const help = helpShown() ? helpCard.getBoundingClientRect().bottom - root.getBoundingClientRect().top + 10 : 0;
  /* A word's menu hung under it, the same (elements.js, letMenusGrow). */
  const menu = document.querySelector(".row-menu");
  const held = menu ? menu.getBoundingClientRect().bottom - root.getBoundingClientRect().top + 12 : 0;
  return Math.ceil(Math.max(height, help, held));
}

/* The window grows to hold a menu hung under a word, and is fitted again
   once it closes; the menu is placed again once the window has its size. */
letMenusGrow({
  grows: (anchor) => !onPhone() && !!settings?.fitWindow && sheet.contains(anchor),
  changed: () => {
    /* At once, not after the press ends: the window's answer, and its
       animation, before the menu is placed again. */
    fitNow().then((resized) => setTimeout(placeRowMenu, resized ? 240 : 0));
  },
});

const arriving = () =>
  !!current && (current.busy || current.markedStatus === "working" || current.markedStatus === "linking");

function fitSoon() {
  if (pointerDown || !settings.fitWindow) return;
  /* One measurement per burst: a run lands several pieces within a few
     milliseconds, and every one of them redraws. */
  cancelAnimationFrame(fitting);
  clearTimeout(fittingLate);
  const fit = () => {
    cancelAnimationFrame(fitting);
    clearTimeout(fittingLate);
    settling = fitReadingWindow(pageHeight(), arriving());
  };
  fitting = requestAnimationFrame(fit);
  /* A page the system gives no frames — a window behind another program's —
     is fitted all the same, a moment later. */
  fittingLate = setTimeout(fit, 250);
}

/* Now, without waiting for a frame — a hidden page is given none, and the
   shortcut fits the window before it shows it. */
function fitNow() {
  cancelAnimationFrame(fitting);
  clearTimeout(fittingLate);
  if (!settings.fitWindow) return settling = Promise.resolve(false);
  settling = fitReadingWindow(pageHeight(), false);
  return settling;
}

/* Once the window has the size the page last asked for: the answer from the
   shell, and the animation after it. */
async function settled() {
  /* Two frames: a fit asked for in this one is only sent in the next. */
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const resized = await settling;
  if (resized) await new Promise((resolve) => setTimeout(resolve, 220));
}

/* A field growing under what is typed, a longer explanation arriving — the
   sheet's sections change height without a redraw of the whole sheet. */
function watchHeight() {
  if (heightWatch) {
    heightWatch.disconnect();
    for (const section of sheet.children) heightWatch.observe(section);
    heightWatch.observe(statusLine);
  }
  fitSoon();
}

/* A word left out of a reading's translation, or a line of a dictionary
   entry (gap.js), where turned on: which panels wait for it — a
   translation beside the reader's own language, or their own beside a
   text in a language learned, with a word to leave out; a panel asked for
   only now and then — and the word, once the panels stand. A word left
   out rests for the day. */
let gapsShown = noGapsShown();
const readingGaps = {
  held(state) {
    if (!settings.learn.gaps) return [];
    return heldPanels(state, memory, settings.languages[0], { asking: gapAsked, mayAsk: askedGapDue(gapsShown) });
  },
  of(state, { panel, pairs, tagged } = {}) {
    const reader = settings.languages[0];
    const language = gapLanguage(state, reader, panel);
    if (!memory || !language) return null;
    const asked = { reader, panel, ...gapAsked(language) };
    return state.short ? entryGap(state, memory, asked) : readingGap(state, memory, { ...asked, pairs, tagged });
  },
  shown(gap) {
    gapsShown = withGapShown(gapsShown, gap);
  },
};

/* What gap.js asks of a language: its learning rules, its reviews' queue
   and the words resting today. */
function gapAsked(language) {
  return { ...gapRules(language), resting: restingWords(gapsShown, language) };
}

/* A language's learning rules and its reviews' queue, as gap.js asks for
   them. */
function gapRules(language) {
  const rules = learnRules(settings, language);
  return { rules, queue: queueOf(memory, language, { rules }) };
}

/* The reading a word's menu was opened over: another one drawn, the menu
   goes with the old (author 2026-12-15). */
let menuReading = null;

function drawReading() {
  if (current !== menuReading) closeRowMenu();
  menuReading = current;
  return renderReading(sheet, current, {
    settings,
    tools,
    edit: {
      editing,
      draft,
      /* A text that has been changed here is no longer the one standing over
         there, so that program is no longer where it belongs. */
      onDraft: (value) => { draft = value; source = 0; },
      /* The translation sheet reads the text it was opened for, as it
         stands over there: it is not changed here. */
      onEdit: inSheet() ? null : startEditing,
      onTranslate: translate,
      onLeave: leaveUnchanged,
    },
    onPick: pick,
    onLookUp: lookUp,
    onStep: stepTrail,
    sentences: neighbours(),
    onSentence: stepSentence,
    onSpelling: spellingChoice,
    onLookedUpIn: lookedUpInChoice,
    onFold: fold,
    onMore: more,
    onExample: example,
    onTarget: current && !current.busy && !editing ? chooseTarget : null,
    onRemoveTarget: current && !current.busy && !editing && current.panels.length > configuredCount(current.panels[0]?.code || "", settings.languages)
      ? () => chooseTarget(current.panels.length - 1, "")
      : null,
    recentTargets,
  });
}

/* The field is built fresh by every drawing, so the caret has to be put back
   into it afterwards rather than kept in it. At the end of the text: what
   somebody who pressed Edit wants is to carry on, not to overwrite. */
function focusDraft() {
  const field = sheet.querySelector("#draft");
  if (!field) return;
  field.focus();
  field.setSelectionRange(field.value.length, field.value.length);
}

/* A blank sheet: the plus, the menu's entry for it, or a selection that could
   not be had. What was read before is one chevron away. */
function startFresh() {
  lastSelection = null;
  unsent = "";
  edited = null;
  place = history.length;
  source = 0;
  draft = "";
  current = null;
  editing = true;
  draw();
  toTop();
  focusDraft();
}

function startEditing() {
  edited = chosen.get(showing()?.draft) || null;
  editedIn = showing()?.sentence ? { word: showing().draft, sentence: showing().sentence } : null;
  draft = current?.panels[0]?.text ?? draft;
  untouched = current ? { entry: showing(), draft } : null;
  editing = true;
  draw();
  focusDraft();
  say("");
}

/* The reading's text, as it stood when Edit was pressed; the field left
   with it unchanged goes back to that same reading, whatever state it is in
   — a failed one included, which only the arrow asks again. */
let untouched = null;

function leaveUnchanged(value) {
  const was = untouched;
  if (!was || !editing || !was.entry || showing() !== was.entry || value !== was.draft) return;
  edited = null;
  editedIn = null;
  editing = false;
  current = was.entry.state;
  draw();
  sayFor(current);
}

/* On the page asked for, or where the reader left them: "translation" is
   where a missing language pack is loaded. */
async function openSettingsWindow(page = "") {
  if (onPhone()) {
    await openSettingsArea(page);
    return showArea("settings");
  }
  if (await openSettings(windowTitle(text.settings), page || null)) return;
  /* Outside the app there is no second window to open; the settings are a
     page of their own and can be looked at as one. */
  window.location.href = "settings.html";
}

/* One for the whole session, where the LLM backend is built per run.

   Not a tidying: what it knows is worth keeping. Which pairs the device has
   is asked once instead of once per reading, and the warm-up below has
   somewhere to remember that it has already run. The helper's own sessions
   would survive a new object, but nothing on this side would. */
let device = null;

async function deviceBackend() {
  if (!device) device = createTranslationBackend({ helperUrl: HELPER_URL }, await translationFetch());
  return device;
}

async function backends() {
  const translation = await deviceBackend();
  const llm = settings.endpoint
    ? createLlmBackend(
        { endpoint: settings.endpoint, apiKey, model: settings.model, thinking: settings.thinking },
        await modelFetch(),
      )
    : null;
  return { translation, llm, identifier: await languageIdentifier(), speller: await spellingChecker() };
}

async function translate() {
  untouched = null;
  /* Past the most one reading takes only the beginning is read, and said. */
  const { text: body, cut: past } = beginningOf(draft.trim());
  const cut = past || body === handedCut;
  /* Nothing to read. The field is where that gets fixed, so the window goes
     into the state that has one — it may not be in it: the shortcut can
     arrive with a text that is nothing but spaces, and answering that with a
     caret nobody can see would leave the last reading standing over a window
     that has already forgotten it. */
  if (!body) {
    if (!editing) {
      draft = "";
      editing = true;
      draw();
    }
    focusDraft();
    return;
  }
  /* On a phone, before a text could first go to the AI model at this
     address, the reader is asked whether it may (phone-sheets.js). */
  if (onPhone()) {
    const stored = await loadSettings();
    if (stored.endpoint && modelConsentFor(stored) === null) {
      const { askModelConsent } = await import("./phone-sheets.js");
      await askModelConsent(stored);
      settings = forSystem(await loadSettings());
      apiKey = await loadApiKey(settings);
    }
  }

  /* Edited and not changed, a word looked up in its sentence is the same
     question: the sentence stays with it. Changed, it is a text of its own. */
  const lookedUp = lookup || (editing && editedIn?.word === body ? editedIn.sentence : null);
  lookup = null;
  editedIn = null;
  /* Read already — edited and not changed, or selected again in a program.
     A kept reading is the answer to exactly this text, so there is nothing to
     ask: it is shown again. Asked again it would pay for every call of a run —
     the translations, the verbs, the terms — for an answer that is there. A
     selection brings its own program to write back into; a text typed over
     and restored character for character is the one over there again, and
     `onDraft` had given up on it at the first keystroke. */
  const kept = keptReading(history, body, settings, lookedUp?.text || "", panelChoice);
  if (kept) {
    await modelForKept();
    const moved = history.indexOf(kept) !== place;
    place = history.indexOf(kept);
    draft = body;
    source = source || kept.source;
    kept.source = source;
    current = kept.state;
    editing = false;
    tools = makeTools();
    draw();
    if (moved) toTop();
    sayFor(current);
    return;
  }

  /* An edited text is the same text with a word changed, as a rule: the
     language the reader chose for it goes on with it, unless the function
     words are sure it is now another. */
  if (edited && !chosen.has(body) && keepsChosenLanguage(body, edited.code)) rememberChoice(body, edited);
  edited = null;

  draft = body;
  editing = false;
  current = null;
  /* A word whose language the reader corrected before is read in it again,
     and its sentence with it where the two were named alike. */
  const sentence = chosen.has(body) && lookedUp
    ? sentenceInChosen(lookedUp, chosen.get(body).code, lookedUp.code !== lookedUp.detected?.code)
    : lookedUp;
  const entry = { draft: body, source, state: null, key: keyNow(), sentence, cut,
    recognized: recognized?.text === body ? recognized.by : null };
  /* Kept from the first moment, not from the last. A reader who walks back
     while this is still being worked out has to be able to walk forward into
     it again — and it goes on filling itself in the meantime, so what they
     come back to is further along than what they left. */
  remember(entry);
  draw();
  toTop();
  say(chosen.has(body) || entry.sentence?.detected.code ? (cut ? text.onlyBeginning : "") : text.detecting);
  await read(entry);
}

/* The sentence a looked-up word came with, until its entry is asked for
   (onCapture). */
let lookup = null;

/* Text read off a piece of the screen, and by whom ("device" or
   "triglosa"), until its reading starts: the reading says it under the
   word "Original" for as long as the text is the one recognised. */
let recognized = null;

/* Stepping on through the text a sentence or a selection was read out of,
   a sentence at a time (author 2026-10-07): `around` is the text that came
   along with it, `spans` the sentences found in it so far, `at` the one on
   screen and `entries` their readings. Only forwards from where the reader
   started, and back as far as that; the next one is cut out of the text
   already here (sentenceAfter), so nothing is offered that is not there.

   The sentence stepped to takes the place of the one on screen among the
   kept readings — a walk is one reading there, not one per sentence — and
   the walk keeps its own, so a step back is drawn and not asked again. */
let walk = null;

function startWalk(selection, span) {
  walk = span && settings.nextSentence ? { around: selection.context, source: selection.source || 0, spans: [span], at: 0, entries: [] } : null;
}

const walked = () => (walk && settings.nextSentence && !editing && showing() && walk.entries[walk.at] === showing() ? walk : null);

/* The sentences before and after the one on screen, for the lines around
   the original — null where there is none to step to. */
function neighbours() {
  const here = walked();
  if (!here) return null;
  if (here.at === here.spans.length - 1 && !here.ended) {
    const next = sentenceAfter(here.around, here.spans[here.at].end);
    if (next) here.spans.push(next);
    else here.ended = true;
  }
  return { back: here.spans[here.at - 1]?.text || "", next: here.spans[here.at + 1]?.text || "" };
}

async function stepSentence(delta) {
  const here = walked();
  const span = here?.spans[here.at + delta];
  if (!span) return;
  const from = showing();
  here.at += delta;
  /* A text from an address stands nowhere on the screen. */
  if (lastSelection?.route !== "address") lightUp(span.start, span.end);
  /* The language the reader said the text is in goes on with it. */
  if (chosen.has(from.draft) && !chosen.has(span.text)) rememberChoice(span.text, chosen.get(from.draft));
  const kept = here.entries[here.at];
  const again = kept && kept.key === keyNow() && !kept.state?.fault;
  const entry = again ? kept : { draft: span.text, source: here.source, state: null, key: keyNow(), sentence: null };
  here.entries[here.at] = entry;
  history[history.indexOf(from)] = entry;
  edited = null;
  lookup = null;
  draft = entry.draft;
  source = entry.source;
  current = entry.state;
  tools = await makeTools();
  draw();
  toTop();
  if (again) return sayFor(current);
  say(chosen.has(entry.draft) ? "" : text.detecting);
  await read(entry);
}

/* The languages the reader said a text is in, by text, for as long as the app
   runs: selected again, it is read in that language and not detected anew.
   In memory only, like the readings themselves, and only the latest few. */
const chosen = new Map();
const MOST_CHOSEN = 50;
/* The languages picked by hand, latest first: the top of the list, for the
   next text in the same language that detection gets wrong again. */
let recentChoices = [];
const MOST_RECENT = 5;
/* The choice of the reading being edited, carried to the edited text. */
let edited = null;
/* The sentence the reading being edited was looked up in. */
let editedIn = null;

function rememberChoice(text, choice) {
  chosen.delete(text);
  chosen.set(text, choice);
  while (chosen.size > MOST_CHOSEN) chosen.delete(chosen.keys().next().value);
}

/* A new entry in the place of the one on screen: the walk through the text's
   sentences and the kept readings both hold it from now on. */
function swapEntry(old, entry) {
  if (walked()) walk.entries[walk.at] = entry;
  history[history.indexOf(old)] = entry;
}

/* The reader says the original is in another language. The reading is made
   again in it, in the place of the one that was wrong: every panel, row and
   marking hung on the language, so nothing of the old one carries over but
   the sentence a looked-up word came with. A run of the old one still under
   way fills an entry nobody is shown. */
async function chooseLanguage(code) {
  const old = showing();
  if (!old || editing) return;
  rememberChoice(old.draft, { code, guesses: old.state?.source?.guesses || [] });
  recentChoices = [code, ...recentChoices.filter((c) => c !== code)].slice(0, MOST_RECENT);
  const apart = old.state?.sentence ? Boolean(old.state.sentence.apart) : old.sentence?.code !== old.sentence?.detected?.code;
  const entry = { draft: old.draft, source: old.source, state: null, key: keyNow(),
                  sentence: sentenceInChosen(old.sentence, code, apart) };
  swapEntry(old, entry);
  draft = old.draft;
  current = null;
  draw();
  toTop();
  say("");
  await read(entry);
}

/* The reader adds a third panel, puts another language in place of a
   translation, or takes the added panel away (panels.js). The choice holds
   for every reading until the app quits or the settings' languages change,
   as the folds do. The reading on screen is made again with it: the
   original, its language, the terms and the verbs stay, and only a new
   panel is asked for. Offered once the reading stands, so there is all of
   it to keep. */
async function chooseTarget(index, code) {
  const old = showing();
  if (!old?.state || old.state.busy || editing) return;
  if (code) recentTargets = [code, ...recentTargets.filter((c) => c !== code)].slice(0, MOST_RECENT);
  const codes = old.state.panels.map((entry) => entry.code);
  panelChoice = choosePanel(panelChoice, { codes, configured: configuredCount(codes[0], settings.languages), index, code });
  const entry = { draft: old.draft, source: old.source, state: null, key: keyNow(), sentence: old.sentence,
                  kept: old.state, folded: old.state.folded };
  swapEntry(old, entry);
  /* The sheet stays as it is until the new one has its panels: the same
     reading with a panel changed, not a different sheet. */
  say("");
  await read(entry);
}

/* The reading on screen tried again, on the button beside the reason
   nothing came (author 2026-11-30; 2026-12-21: wherever the reason stands,
   and the reason stays until it is pressed — nothing is asked again by
   itself). Only what was lost is asked once more, in place: the panels that
   came to nothing or that Apple wrote in the model's stead, failed terms and
   verbs, and a picked word answered without the model; what did come stays,
   the picked word included, which the run carries over from the state it
   starts from. Without a language named there is nothing to keep but the
   text, and the reading is made anew. */
async function readAgain() {
  const old = showing();
  const state = old?.state;
  if (!old || editing || state?.busy) return;
  if (!state?.source?.code) return readAnew(old);
  const failed = (value) => Boolean(value) && typeof value === "object";
  const lost = state.panels.some((panel) => panel.fault || panel.status === "no-answer")
    || failed(state.status?.words) || failed(state.status?.verbs);
  const selection = state.selection;
  const pickAgain = Boolean(currentLlm && selection?.term && state.marked?.bare);
  if (!lost) {
    state.fault = null;
    sayFor(state);
    if (pickAgain) await pick(selection);
    else draw();
    return;
  }
  const entry = { draft: old.draft, source: old.source, state, key: keyNow(), sentence: old.sentence, cut: old.cut,
                  kept: state, folded: state.folded };
  swapEntry(old, entry);
  const run = read(entry);
  if (pickAgain) pick(selection);
  await run;
}

/* The reading on screen made again in its own place, from its text alone. */
async function readAnew(old) {
  const entry = { draft: old.draft, source: old.source, state: null, key: keyNow(), sentence: old.sentence, cut: old.cut };
  swapEntry(old, entry);
  current = null;
  draw();
  toTop();
  say("");
  await read(entry);
}

/* The texts the reader asked to have looked up as they typed them, not as
   corrected: for as long as the app runs, like the languages they chose. */
const asTyped = new Set();

/* The line under a word found misspelled. Corrected, the reader may want it
   as they typed it — read again in its place, like a language corrected; a
   word only offered is looked up as if typed. */
async function spellingChoice({ typed, offer }) {
  if (offer) {
    draft = offer;
    editing = false;
    lookup = null;
    await translate();
    return;
  }
  const old = showing();
  if (!old || editing || !typed) return;
  asTyped.add(old.draft);
  await readAnew(old);
}

/* The two buttons beside the sentence a word was looked up in: the word
   read alone, or the whole sentence read — each a reading of its own, as a
   word offered for a misspelling is, so going back returns to the word in
   its sentence. The sentence was not what the program selected, so nothing
   is written back into it. */
async function lookedUpInChoice({ alone, whole }) {
  const words = alone || whole;
  if (editing || !words) return;
  if (whole) source = 0;
  draft = words;
  lookup = null;
  await translate();
}

/* One reading, start to finish, into its entry. */
async function read(entry) {
  const choice = chosen.get(entry.draft);
  const { translation, llm, identifier, speller } = await backends();
  currentLlm = llm;
  tools = await makeTools();
  await ensureTranslationHelper(translation);

  reading = true;
  countRead(settings);
  gapsShown = withReading(gapsShown);
  try {
    await runText(entry.draft, {
      settings,
      translation,
      llm,
      aligner: await wordAligner(),
      identifier,
      speller,
      dictionary: llm ? null : await appleDictionary(),
      asTyped: asTyped.has(entry.draft),
      choice: panelChoice,
      kept: entry.kept || null,
      known: (language) => formsIn(memory, language, HIDDEN, settings.learn.autoHide, learnRules(settings, language).direction),
      gap: readingGaps,
      later: {
        folded: (key) => (entry.state?.folded ?? entry.folded ?? folds).has(key),
        unfolded: (key) => gateOf(entry, key).promise,
      },
      language: choice?.code || entry.sentence?.detected.code || "",
      languageBy: choice?.code ? "reader" : entry.sentence?.detected.by || "",
      guesses: choice?.guesses || entry.sentence?.detected.guesses || [],
      sentence: entry.sentence
        ? { text: entry.sentence.text, start: entry.sentence.start, end: entry.sentence.end, code: entry.sentence.code || "" }
        : null,
      onChange(state) {
        /* Kept for a problem report, once per run: the diagnostics in the
           settings list the last few. */
        if (state.fault && !entry.noted) {
          entry.noted = true;
          noteFault(faultLine(state.fault));
          countFault(settings, state.fault.kind);
        }
        if (showing() === entry && !editing) sayFor(state);
        if (!state.panels.length) return;
        /* The entry's own previous state, not the window's: while this runs,
           the window may be showing something else entirely. A word picked
           during the run keeps its place — the run knows nothing about it,
           and redrawing must not take it away. */
        const before = entry.state;
        entry.state = carriedState(state, before, entry.folded ?? new Set(folds));
        /* A word picked before the aligner's links came gets its places now. */
        if (entry.state.marked) entry.state.marked = placeMarked(entry.state);
        update(entry);
      },
    });
    settle(entry);
  } catch (error) {
    /* The original field has to survive this: it holds the only copy of what
       the reader was about to read, and a sheet wiped clean for an error
       message would take it away with it. The message goes to the status
       line, where every other passing word goes. */
    noteFault(faultLine(faultOf(error)));
    countFault(settings, faultOf(error).kind);
    if (settle(entry)) say(faultText(settings.languages[0], faultOf(error)));
  } finally {
    reading = false;
    /* The reading a translation was changed in is not held past its run. */
    delete entry.kept;
  }
}

/* Opening the device's language pairs before a reading needs them.

   The first translation through a pair pays for the session behind it —
   measured 0.70 s against 0.42 s once the pair has been used — and a reading
   fires on a keystroke, so that is paid here instead, while the reader is
   still looking at an empty field.

   Only the pairs the reader's own languages make. And never in front of a
   reading: the shortcut shows the window and starts a run in the same breath,
   and the helper works through translations singly, so warming up then would
   delay exactly the translation it is meant to speed up. A run is already
   opening the pairs it needs by using them. */
async function warmDevice() {
  /* Where the model translates first the device only steps in, and a
     stand-in is not worth keeping its sessions in memory for. Without a
     model it is the only engine there is. */
  if (reading || (settings.translator === "model" && settings.endpoint)) return;
  const translation = await deviceBackend();
  if (!(await ensureTranslationHelper(translation))) return;
  if (reading) return;
  await translation.warm(neededPairs(settings.languages));
}

/* A moment after the window appears, not at the moment: the shortcut's run
   starts in the same breath and has to be the one that gets there first. */
const WARM_DELAY_MS = 500;
let warmTimer = 0;

function warmSoon() {
  /* The spelling checker's dictionaries at once: they load on a thread of
     their own, and the first word looked up is the one that would wait. */
  spellingChecker().then((speller) => speller?.warm(settings.languages), () => {});
  clearTimeout(warmTimer);
  warmTimer = setTimeout(() => { warmDevice().catch(() => {}); }, WARM_DELAY_MS);
}

/* A run has stopped, well or badly. Whether anything came of it decides
   whether it keeps its place, and whether the reader is looking at it decides
   whether any of that shows. Answers that last question, because the one
   caller with something more to say only has somewhere to say it then. */
function settle(entry) {
  const watched = showing() === entry;
  if (!entry.state) forget(entry);
  applyHistory();
  if (!watched || editing) return false;
  current = entry.state;
  draw();
  sayFor(current);
  /* Once more when every animation of the run is over: one still running
     when the last answer landed can end on a height of its own. */
  setTimeout(fitSoon, 400);
  return true;
}

/* The row under the pointer and its spots in the panels belong together. The
   attribute sits on the whole window rather than on the spans: the panels are
   rebuilt at any time, and classes set there would be lost. Under a finger
   nothing is lit: a tap on a row lights nothing (author 2026-12-09). */
sheet.addEventListener("mouseover", (event) => {
  if (onPhone()) return;
  const row = event.target.closest?.(".row[data-hl]");
  if (row) root.dataset.hl = row.dataset.hl;
});
sheet.addEventListener("mouseout", (event) => {
  if (onPhone()) return;
  if (event.target.closest?.(".row[data-hl]")) delete root.dataset.hl;
});

/* A translation, the verbs, the terms or the picked word folded away or
   back. Kept with the reading, so one stepped back to is as it was left, and
   in `folds`, which a new reading starts from — until the app quits. The
   picked word is not carried over: a new pick opens it anyway. Redrawn
   rather than toggled, because the verbs and terms take their markings in
   the panels with them. */
function fold(key) {
  if (!current) return;
  const folded = (current.folded ||= new Set());
  if (folded.has(key)) folded.delete(key);
  else folded.add(key);
  folds = new Set([...folded].filter((name) => name !== MARKED));
  /* Opened, a section the run held back is asked for now (run.js). */
  if (!folded.has(key)) {
    const entry = showing();
    if (orphanedLater(entry, key)) resumeLater(entry);
    else entry?.gates?.[key]?.open();
  }
  draw();
}

/* A handed-over reading has no run behind a section it held back. Read again
   from what is kept — the translations, the original, the section already
   there — only what is missing is asked: the opened section, and the other
   one while it stays folded. */
function resumeLater(entry) {
  if (entry.resuming || reading) return;
  entry.resuming = true;
  entry.kept = entry.state;
  read(entry).finally(() => { delete entry.resuming; });
}

/* What a run waits on for a section held back while folded: settled once
   the reader opens it, kept with the reading. */
function gateOf(entry, key) {
  entry.gates ||= {};
  if (!entry.gates[key]) {
    let open;
    const promise = new Promise((resolve) => { open = resolve; });
    entry.gates[key] = { promise, open };
  }
  return entry.gates[key];
}

/* The paragraph a click showed first is replaced by the whole answer once
   the markings are in, so a longer explanation asked for in between belongs
   to both. */
function bothOf(marked, picked) {
  const targets = [marked];
  if (picked && current?.marked && current.marked !== marked && current.marked.text === marked.text) {
    targets.push(current.marked);
  }
  return targets;
}

/* A picked word's answer is kept again with what was added to it
   (kept-answers.js); a verb's or a term's row has no key and is not. */
function settleMore(marked, answer, status, picked) {
  for (const target of bothOf(marked, picked)) {
    target.more = answer?.text || "";
    target.morePlain = answer?.plain || null;
    target.moreStatus = status;
  }
  kept.keep(marked);
}

function settleExample(marked, example, status, picked) {
  for (const target of bothOf(marked, picked)) {
    if (example) target.examples = withExamples(target.examples, [example]);
    target.exampleStatus = status;
  }
  kept.keep(marked);
}

/* The language a question about a panel's words names. A language without a
   pack that the reader chose keeps its code apart from the panel's, which
   says only what the app can do with it. */
const askedLanguage = (panel) => panel.code || panel.iso || "";

/* What a row is asked about, and where its answer is kept: the picked word on
   itself, so the synonym trail finds it again; a verb or a term with the
   reading, by section and place, where a run still filling in cannot replace
   it. */
function askingFor({ kind, index, item }, shown) {
  if (kind === "marked") {
    const panel = shown.panels[shown.selection?.panel ?? 0];
    if (!panel) return null;
    const from = pickedText(shown.selection || {}, panel, shown);
    return {
      holder: item,
      ask: {
        term: item.text, base: item.infinitive, text: from || "", source: askedLanguage(panel),
        meaning: item.meaning, note: item.note,
        /* A word reached through a synonym does not stand in the text. */
        inText: !item.back && !!from,
      },
    };
  }
  const panel = shown.panels[0];
  if (!panel) return null;
  const holder = ((shown.more ||= {})[`${kind}:${index}`] ||= {});
  /* A looked-up word's term was found in its sentence, and may reach past
     the word into it. */
  const around = shown.sentence?.text || panel.text;
  const ask = kind === "verbs"
    ? { term: item.form, base: item.infinitive, text: around, source: askedLanguage(panel), meaning: item.meaning,
        note: [item.infinitive, item.person, item.tense].filter(Boolean).join(", ") }
    /* A looked-up verb form gets its examples by its base form, as a verb
       row and a picked verb do: written from the form, they kept its tense
       and person. Its note is an explanation, as a picked word's is. */
    : { term: item.text, base: item.verb?.infinitive, text: around, source: askedLanguage(panel), meaning: item.meaning,
        note: item.note };
  return { holder, ask };
}

/* The language and text of every panel but `panel`, which a question about
   a word in it takes along. */
const otherTexts = (panel) => otherPanels(panel, current.panels.map((entry) => entry.code), settings.languages[0])
  .map((index) => current.panels[index])
  .filter(Boolean)
  .map((entry) => ({ code: entry.code, text: entry.text }));

/* A row explained at more length, asked for on its own button: the picked
   word, a verb or a term. */
async function more(row) {
  if (!currentLlm || !current) return;
  const shown = current;
  const entry = showing();
  const asking = askingFor(row, shown);
  if (!asking) return;
  const { holder, ask } = asking;
  if (holder.moreStatus === "working") return;
  holder.moreStatus = "working";
  draw();
  try {
    const answer = await explainMore(currentLlm, { ...ask, reader: settings.languages[0], level: levelFor(settings, ask.source) });
    settleMore(holder, answer, answer ? "" : { kind: "empty" }, row.kind === "marked");
  } catch (error) {
    settleMore(holder, null, faultOf(error), row.kind === "marked");
  }
  /* The run may have drawn the reading anew while this was asked (its state
     is a new object each time): what counts is that the reading is still
     the one on screen. */
  update(entry);
}

/* One more example sentence under a longer explanation, on the reader's
   request. The ones already there go with the question: what makes another
   one worth having is that it is unlike them. The text is not sent — an
   example is about the word and not about this passage. */
async function example(row) {
  if (!currentLlm || !current) return;
  const shown = current;
  const entry = showing();
  const asking = askingFor(row, shown);
  if (!asking) return;
  const { holder, ask } = asking;
  if (holder.exampleStatus === "working") return;
  if (!roomForExample(holder.examples)) return;
  holder.exampleStatus = "working";
  draw();
  try {
    const answer = await addExample(currentLlm, {
      /* A verb by its base form: given the form from the text, both models
         wrote every sentence in that one tense and person. */
      term: ask.base || ask.term, source: ask.source, reader: settings.languages[0],
      level: levelFor(settings, ask.source), meaning: ask.meaning,
      examples: holder.examples || [],
    });
    settleExample(holder, answer, answer ? "" : { kind: "empty" }, row.kind === "marked");
  } catch (error) {
    settleExample(holder, null, faultOf(error), row.kind === "marked");
  }
  /* The run may have drawn the reading anew while this was asked (its state
     is a new object each time): what counts is that the reading is still
     the one on screen. */
  update(entry);
}

/* Back and forth along the words one synonym led to another. Every entry is
   still here, so a step costs no call — only a redraw. Brought into view like
   every other change to this area: what comes back may be taller than what
   stood there a moment ago.

   `markedPlace` may stand one past the end, while a look-up is on its way or
   after it failed: back from there is the last entry that did arrive. */
function stepTrail(delta) {
  const trail = current?.markedTrail;
  if (!trail) return;
  const place = Math.min(Math.max(current.markedPlace + delta, 0), trail.length - 1);
  current.markedPlace = place;
  current.marked = trail[place];
  current.markedStatus = "";
  current.selection = { ...current.selection, term: trail[place].text };
  draw();
  revealMarked();
}

/* Looking a synonym up in turn. It does not stand in the text, so there is
   nothing to find there and the spot question is dropped. The entry it came
   from is kept on a trail the area's two chevrons step along, or the look-up
   would be a dead end: a synonym cannot be unpicked by clicking it again. */
async function lookUp(word, previous) {
  if (!currentLlm || !current) return;
  const panel = current.panels[current.selection?.panel ?? 0];
  /* A new word cuts off whatever stood ahead of the one it was clicked in,
     the way a browser forgets its forward pages. */
  const trail = current.markedTrail
    ? current.markedTrail.slice(0, current.markedPlace + 1)
    : [previous];
  current.markedTrail = trail;
  current.markedPlace = trail.length;
  current.selection = { ...current.selection, term: word };

  /* A synonym already looked up is answered from what came back the first
     time (kept-answers.js). Its answer does not depend on the text — the
     text is not even sent — only on the word and the language it is in. */
  const others = otherTexts(current.selection.panel);
  const question = { term: word, text: "", source: askedLanguage(panel), reader: settings.languages[0], others, inText: false };
  const key = answerKey({ settings, ...question });
  const held = await kept.held(key);
  if (current.selection?.term !== word) return;
  if (held) {
    current.marked = { ...held, back: previous };
    current.markedStatus = "";
    trail.push(current.marked);
    current.markedPlace = trail.length - 1;
    draw();
    revealMarked();
    return;
  }

  current.marked = null;
  current.markedStatus = "working";
  draw();
  /* The area shrinks to one line while it waits — the synonyms that were
     clicked are the first thing to go — and it grows past the bottom edge
     again when the answer arrives. Both times it is brought into view, for
     the same reason a picked word is: the reader pressed something and the
     result must not be below the fold. */
  revealMarked();

  const identifier = await languageIdentifier();
  try {
    /* It does not stand in the text — it came out of another word's
       synonyms — so the text is not sent and there is nothing to locate. */
    const marked = kept.keep(await explainMarked(currentLlm, { ...question, identifier }), key);
    if (current.selection?.term !== word) return;
    current.marked = marked ? { ...marked, back: previous } : null;
    current.markedStatus = "";
    if (current.marked) {
      trail.push(current.marked);
      current.markedPlace = trail.length - 1;
    }
  } catch (error) {
    current.marked = null;
    current.markedStatus = faultOf(error);
  }
  draw();
  revealMarked();
}

/* The answer to a clicked word is the last thing on the sheet, and on an
   ordinary reading it is below the fold — measured: three panels, the verbs
   and the terms come to some 890 px where the window has 732. The reader
   clicks a word and, as far as the screen is concerned, nothing happens.

   So the area is brought up, and only when it is not already standing there:
   on a short reading everything fits, and a page that jogs on every click
   would be answering a question nobody asked. */
/* After the window has grown to what it holds, not before: scrolled at once,
   the area lay below the edge the window was still growing past, the sheet
   scrolled to it and the growing window scrolled it straight back — a jolt,
   twice per pick. Once the window has its size the area is usually in view
   and nothing scrolls at all. */
async function revealMarked() {
  await settled();
  const area = sheet.querySelector(`[data-section="${MARKED}"]`);
  if (!area) return;
  if (onPhone()) return revealOnPhone(area);
  const box = area.getBoundingClientRect();
  const frame = sheet.getBoundingClientRect();
  /* A pixel of slack. Scrolled to the very bottom the area sits exactly on
     the edge, and measured against a sub-pixel it reads as one pixel short —
     which would send the window scrolling to where it already is. */
  if (box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1) return;
  /* Its end, which is the part that was below the fold — unless the answer is
     taller than the window has room for. Then there is no showing all of it,
     and what is worth showing is the beginning: the word and what it means.
     The rest is a scroll away, which the end of a long answer is not. */
  const block = box.height > frame.height ? "start" : "end";
  area.scrollIntoView({ block, behavior: "smooth" });
}

/* On a phone the page itself scrolls, and its lower end is the areas' bar
   along the bottom edge, which lies over it — or the keyboard, where one is
   up; its upper end the title line standing over it. The system scrolls
   the area into what is left between them (`scroll-padding`), in its own
   measure: counted by hand, the page's enlargement was taken out once too
   often, and the area stopped a seventh short, under the bar (author
   2026-11-30). */
function revealOnPhone(area) {
  const box = area.getBoundingClientRect();
  const frame = root.getBoundingClientRect();
  const bar = document.querySelector(".phone-areas")?.getBoundingClientRect();
  const air = 10;
  const top = frame.top + (heading.closest(".topline")?.getBoundingClientRect().height || 0);
  const bottom = (bar && bar.height ? bar.top : frame.bottom) - air;
  if (box.top >= top - 1 && box.bottom <= bottom + 1) return;
  /* The padding is in the page's own measure, before its enlargement. */
  const zoom = root.clientHeight ? frame.height / root.clientHeight : 1;
  root.style.scrollPaddingTop = `${Math.max(0, top - frame.top) / zoom}px`;
  root.style.scrollPaddingBottom = `${Math.max(0, frame.bottom - bottom) / zoom}px`;
  area.scrollIntoView({ block: box.height > bottom - top ? "start" : "end", behavior: "smooth" });
}

/* The text a word was picked out of: a panel's, a line of a dictionary
   entry, or the sentence a short text was looked up in. */
const pickedText = (choice, panel, reading) =>
  choice.inSentence ? reading.sentence?.text
  : choice.entry == null ? panel?.text
  : panel?.alternatives?.[choice.entry]?.text;

/* Picking a word. While the pointer is still down only the frame moves — the
   question is asked once, when it is released. */
async function pick(choice) {
  if (!current || !current.panels.length) return;
  /* A word tapped in the translation sheet pulls it up to its full height,
     where its entry has room. */
  if (inSheet() && !choice.dragging) expandSheet();
  const panel = current.panels[choice.panel];
  /* In short mode a translation panel holds lines rather than a text, and a
     word picked there is picked out of its line. */
  const from = pickedText(choice, panel, current);
  if (!from) return;

  /* Without the soft hyphen or word joiner a model may have written into
     the word: asked about and put on a card as it reads. */
  const term = from.slice(choice.start, choice.end).replace(/[\u00AD\u2060\uFEFF]/g, "").trim();
  /* Something new picked is something to read: its area opens again. */
  current.folded?.delete(MARKED);
  if (choice.dragging) {
    pointerDown = true;
    /* What was selected elsewhere before is not what ⌘C should copy now. */
    window.getSelection?.()?.removeAllRanges();
    /* A drag fires on every pointer move. Redrawing only when the range
       really changed keeps it from rebuilding the whole sheet dozens of
       times on the way. */
    const before = current.selection;
    if (before && before.panel === choice.panel && before.entry === choice.entry
        && !before.inSentence === !choice.inSentence && before.start === choice.start && before.end === choice.end) return;
    current.selection = { ...choice, term };
    current.markedTrail = null;
    current.marked = null;
    /* Already the state the release will put it in: said as "nothing found"
       for the moment between press and release, the area flashed a sentence
       that was about to be untrue. Where the release asks nothing — no model
       — it says so then. */
    current.markedStatus = term && currentLlm ? "working" : "";
    draw();
    return;
  }
  current.selection = { ...choice, term };
  current.markedTrail = null;
  if (!term) { draw(); revealMarked(); return; }
  if (!currentLlm) { await pickWithoutModel(choice, term, panel); return; }

  const others = otherTexts(choice.panel);
  const question = {
    term,
    text: from,
    source: choice.inSentence && current.sentence?.apart ? current.sentence.code : askedLanguage(panel),
    reader: settings.languages[0],
    others,
  };
  /* The same word in the same text picked before is answered as it was
     then, without the moment of waiting (kept-answers.js). */
  const key = answerKey({ settings, ...question });
  const held = await kept.held(key);
  if (current.selection?.term !== term) return;
  current.marked = null;
  if (!held) {
    current.markedStatus = "working";
    draw();
    revealMarked();
  }

  /* Where it went in the other panels is the word aligner's alone, one word
     or several (author 2026-11-13, run eighty-four): no model is asked. */
  try {
    const marked = held || kept.keep(await explainMarked(currentLlm, { ...question, identifier: await languageIdentifier() }), key);
    /* A slower answer to a word the reader has already left must not
       overwrite the newer one. */
    if (current.selection?.term !== term) return;
    const shown = current.marked;
    /* Looked up now: the links may have come while the model was thinking. */
    const ranges = placesOfPick(current, choice);
    /* Who explained it and who placed it in the other panels, for the
       heading's hint. */
    const credited = marked && { ...marked, ranges, model: settings.model || "", assignedBy: Object.values(ranges).some(Boolean) ? "aligner" : "" };
    current.marked = credited && shown?.moreStatus !== undefined
      ? { ...credited, more: shown.more, moreStatus: shown.moreStatus,
          examples: shown.examples, exampleStatus: shown.exampleStatus }
      : credited;
    current.markedStatus = "";
  } catch (error) {
    if (current.selection?.term !== term) return;
    /* The model gave nothing — offline, a wrong key, a server down: the word
       is answered as it is without a model (author 2026-11-05: "ohne
       Internet … kommt nichts"), and why the model gave nothing stands once,
       under the sheet. */
    current.fault = current.fault || faultOf(error);
    sayFor(current);
    await pickWithoutModel(choice, term, panel);
    return;
  }
  draw();
  /* Again, because the answer is taller than the word that stood in its
     place while it was being waited for. */
  revealMarked();
}

/* A word picked where no AI model is set up (author 2026-11-05): nothing
   explains it, and still the reader sees what it became — its places in
   the other panels where the word aligner knows them, what it is in their
   own language from their own panel, else Apple's translation of the word
   alone — and can hear it, look it up and put it on a card. */
async function pickWithoutModel(choice, term, panel) {
  const entry = showing();
  const reading = current;
  /* The run replaces the reading's state with a new object on every piece:
     what is written goes into the entry's present one. */
  const live = () => (entry?.state ?? reading);
  const reader = settings.languages[0];
  const fold = (value) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const language = choice.inSentence && reading.sentence?.apart ? reading.sentence.code : askedLanguage(panel);
  const texts = reading.panels.map((entry) => entry.text || "");
  const ranges = placesOfPick(reading, choice);
  let meaning = "";
  let meaningBy = "";
  let glossAt = null;
  reading.panels.forEach((entry, index) => {
    const found = ranges[index];
    if (found && entry.code === reader && !meaning) {
      meaning = glossOf(texts[index], found);
      meaningBy = "aligner";
      glossAt = { text: texts[index], found };
    }
  });
  reading.marked = { text: term, meaning, note: "", synonyms: [], bare: true, ranges, meaningBy,
                     placedBy: Object.values(ranges).some(Boolean) ? "aligner" : "" };
  reading.markedStatus = "";
  draw();
  revealMarked();
  const left = () => (entry ? showing() !== entry : current !== reading) || live().selection?.term !== term;
  const device = await deviceBackend();
  const speller = await spellingChecker();
  /* A verb's base form by Apple's tagger (base-form.js), its meaning as a
     base form too, and Apple's dictionary in place of an explanation where
     one the reader has holds the word (author 2026-11-12). */
  const base = language && !/\s/.test(term)
    ? await deviceBaseForm({ text: pickedText(choice, panel, reading) || term, start: choice.start, end: choice.end,
                             code: language, translation: device, speller })
    : "";
  /* What the aligner found in the reader's panel, where it holds up there
     as a verb (author 2026-11-12, run 86): read word by word, "es …
     verwenden" gives "verwenden", "sich bücken" "bücken", a separable "baut
     … auf" nothing, a noun nothing. */
  const found = base && glossAt
    ? await verbInTranslation({ text: glossAt.text, pieces: glossAt.found, code: reader, translation: device, speller })
    : "";
  if (base) meaning = found ? citationForm(reader, found) : "";
  const dictionary = await appleDictionary();
  const held = !dictionary ? ""
    : (await dictionary.has(term)) ? term
    : base && (await dictionary.has(base)) ? base : "";
  if (left()) return;
  live().marked = { ...live().marked, meaning, ...(base ? { infinitive: base } : {}), dictionary: held,
                     basedBy: base ? "device" : "" };
  draw();
  /* A second meaning beside the first, or the only one. */
  const addMeaning = (more) => {
    live().marked = meaning
      ? { ...live().marked, meaning: `${meaning}, ${more}`, meaningBy: "both" }
      : { ...live().marked, meaning: more, meaningBy: "device" };
    draw();
  };
  if (!language || language === reader) return;
  /* A verb's meaning is its base form's, as a model gives it (base-form.js):
     the reader's panel's verb where it holds up, then Apple's translation of
     the base form. */
  if (base) {
    const meant = await verbMeaning({ base, from: language, reader, translation: device, speller });
    if (left() || !meant || fold(meant) === fold(meaning)) return;
    addMeaning(meant);
    return;
  }
  /* Apple's translation of the word alone as well, where the aligner found
     it in the reader's panel: two words of which one may be wrong say more
     than one that may be (author 2026-11-05). */
  let translated = "";
  try {
    translated = await device.translate(language, reader, term);
  } catch {
    /* Nothing from Apple: the word stands without a meaning. */
  }
  if (left()) return;
  if (!translated && meaning) return;
  if (!translated) {
    /* A pack that can be downloaded is said where the meaning would stand,
       with the way to it; a pair Apple cannot do at all is left unsaid. */
    const pair = await Promise.resolve(device.pairStatus?.(language, reader)).catch(() => "");
    if (pair !== PAIR_DOWNLOADABLE || left()) return;
    live().marked = { ...live().marked, missingPair: [language, reader] };
    draw();
    return;
  }
  const alone = casedLike(await deviceHeadword(translated, term, reader, device), meaning, reader);
  if (left()) return;
  if (meaning && fold(meaning) === fold(alone)) return;
  addMeaning(alone);
}

/* A press does one thing; on a phone a finger held on the button the
   other, felt as it starts (author 2026-11-13), and the press that ends the
   hold does nothing more. */
const HELD_MS = 500;
function holdable(node, onPress, onHeld) {
  let held = null;
  let wasHeld = false;
  if (onPhone()) {
    node.addEventListener("touchstart", () => {
      wasHeld = false;
      held = setTimeout(() => {
        wasHeld = true;
        feelHeld();
        onHeld();
      }, HELD_MS);
    }, { passive: true });
    for (const over of ["touchend", "touchcancel", "touchmove"]) {
      node.addEventListener(over, () => clearTimeout(held), { passive: true });
    }
    node.addEventListener("contextmenu", (event) => event.preventDefault());
  }
  node.addEventListener("click", () => {
    if (wasHeld) { wasHeld = false; return; }
    onPress();
  });
}

backButton.addEventListener("click", () => goTo(place - 1));
forwardButton.addEventListener("click", () => goTo(place + 1));
/* On a phone a finger held on the plus reads what was copied at once
   (holdable); either way into the translation's area, which the plus
   belongs to. */
const toReading = () => (onPhone() ? showArea("translation") : null);
const freshOnPhone = async () => {
  if (onPhone()) await (await import("./phone-sheets.js")).leaveWelcome();
  toReading();
};
/* A blank sheet to write in, which is what the shortcut pressed with nothing
   selected gives — reachable without the shortcut, because the window is
   often already in front. What stood there before is one chevron away. */
holdable(freshButton, async () => { await freshOnPhone(); startFresh(); say(""); }, async () => { await freshOnPhone(); pasteClipboard(); });
/* A press is a blank card, looked at before it is written: the keyboard
   comes when a field is touched (author 2026-11-18); a finger held on the
   button is a card out of what was copied (the card's own sheet has a
   button for the same). */
if (cardButton) holdable(cardButton, () => openFreeCard(""), () => cardFromCopied());
/* A card out of what was copied, as the card shortcut makes one out of
   what is selected. Nothing copied is a blank card. */
async function cardFromCopied() {
  let copied = "";
  try {
    copied = (await pastedText()).trim();
  } catch {
    /* Refused: a blank card. */
  }
  return openFreeCard(copied);
}

/* A text that arrives whole and is read at once: what was copied, or what
   another app handed over. */
function readAtOnce(arrived) {
  edited = null;
  place = history.length;
  source = 0;
  draft = arrived;
  current = null;
  editing = true;
  toTop();
  translate();
}
/* What was copied, read at once: on a phone the first button under a new
   translation's field, and a finger held on the plus. A picture copied rather than a text has
   its text read (recognisePicture). */
async function pasteClipboard() {
  if ((await pasteHeld().catch(() => "text")) === "picture") return recognisePicture("pasteboard");
  const asked = Date.now();
  const pasted = (await pastedText().catch(() => "")).trim();
  const waited = Date.now() - asked;
  if (pasted) readAtOnce(pasted);
  if (waited > IOS_ASKED_MS) noticeAsked();
}
/* Reading what was copied takes no time unless iOS put its question to the
   reader. The app cannot see the setting that stops it, only that wait: at
   the second one it says, once, how. */
const IOS_ASKED_MS = 500;
async function noticeAsked() {
  const stored = await loadSettings();
  if (stored.pasteAsked >= 2) return;
  const noted = await saveSettings({ ...stored, pasteAsked: stored.pasteAsked + 1 });
  if (noted.pasteAsked === 2) (await import("./phone-sheets.js")).offerPasteSetting(noted);
}

/* How often a reading from outside put away what stood over the page. */
let handedOver = 0;

/* A picture's text on the phone, read like a screenshot's: taken with the
   camera or chosen in the photo library or the Files app (the buttons under
   a new translation's field), or copied — each cut to the part to be read
   first, in a frame round all of it. Nothing chosen leaves the sheet as it
   was; what came of the rest stands under it. */
async function recognisePicture(source) {
  const asked = handedOver;
  const found = await readPicture(source, settings.languages.filter(Boolean), () => say(text.screenReading),
    { cancel: text.cancel, done: text.translate });
  /* A reading handed over meanwhile put the camera or the picker away. */
  if (asked !== handedOver) return undefined;
  if (found.none) return say("");
  if (found.failed) return say(text.screenNoAnswer);
  const read = textOfLines(found.lines);
  if (!read) return say(text.pictureNothing);
  say("");
  recognized = { text: read, by: found.by };
  readAtOnce(read);
}
if (onPhone()) {
  /* The edges of the screen the page does not reach — under the clock, over
     the home bar — in the page's own ground, light or dark. */
  paintGround();
  globalThis.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener?.("change", () => paintGround());
}
/* Whether something came from outside since the start: then the phone
   opens on it, not on the area last shown (phoneArea). */
let cameFromOutside = false;
/* On a phone another app can hand a text over in an address of this app's
   own (`triglosa://read?text=…`, or `card` for a flashcard out of it) —
   from the Shortcuts app, and through a shortcut from the share menu. Asked for at the start as well: an app
   started by such an address had no page yet to hear of it. The Control
   Center's buttons ask in the same addresses for what was copied, a
   photograph, a blank sheet or a blank card; what was copied, where nothing
   was, leaves the app as it was, or gives a blank card. */
if (onPhone()) {
  onOpenedWith(async (address) => {
    /* A word or a settings page the translation sheet sent the reader to. */
    const sentTo = !inSheet() && placeHandedOver(address);
    if (sentTo) {
      cameFromOutside = true;
      await putSheetsAway();
      if (sentTo.word) return showLearn(sentTo.word);
      await openSettingsArea(sentTo.settings);
      return showArea("settings");
    }
    const handed = textHandedOver(address);
    if (!handed) return;
    cameFromOutside = true;
    /* What comes from outside is shown, never under anything: whatever
       stands over the reading goes — the camera and every system sheet,
       the frame, a card, the settings, the first steps (author 2026-11-06,
       2026-11-14) — not where nothing was copied, which leaves the app as
       it was. A card asked for replaces the one standing. */
    if (handed.from === "clipboard") {
      const held = await pasteHeld().catch(() => "");
      if (handed.what === "card") {
        await putSheetsAway({ keepCard: true });
        return held === "text" ? cardFromCopied() : openFreeCard("");
      }
      if (!held) return undefined;
      await putSheetsAway();
      return pasteClipboard();
    }
    await putSheetsAway({ keepCard: handed.what === "card" });
    if (handed.from === "camera") return recognisePicture("camera");
    if (handed.blank && handed.what === "card") return openFreeCard("");
    /* The caret in the field and the keyboard up, as after the bar's plus. */
    if (handed.blank) {
      await allowKeyboard();
      startFresh();
      return say("");
    }
    /* A picture shared: its lines, recognised on the phone, put in order. */
    const read = handed.lines ? textOfLines(readRecognized(handed.lines)) : handed.text;
    if (!read) return say(text.pictureNothing);
    if (handed.what === "card") return openFreeCard(handed.lines ? read.replace(/\s+/g, " ") : read);
    if (handed.lines) recognized = { text: read, by: "device" };
    else await takeFromSheet(read);
    readAtOnce(read);
  });
}
/* What the translation sheet read of a text, handed over as it opened the
   app with it: kept here, so the reading is shown rather than asked for a
   second time. The app takes it once; the sheet itself, whose page the
   system may end behind another app and load anew, takes it back each
   time it is opened for that text (drawSheet keeps it). */
async function takeFromSheet(read) {
  const handed = await shell("read_state", { name: "handed" }).catch(() => "");
  if (!handed) return;
  if (!inSheet()) await shell("write_state", { name: "handed", contents: "" }).catch(() => {});
  history.push(...readingsOf(handed, read));
  dropOldest(history, settings);
}
/* The same as Escape and as the close button every other window has: the
   window goes away, the app stays. */
closeButton.addEventListener("click", () => { forgetPointer(); hideWindow(); });

/* The translation sheet pulled up to its full height. The system does it
   once: pulled down again by hand, the sheet stays where it is at every
   further call, and the way up is the handle — so the button for it goes
   (style.css), but only once the sheet has really grown (sheet-height.js). */
const expandSheet = sheetPuller(shell, window, document.documentElement);

/* The translation sheet's way into the app, with the text it was opened
   for and what was read of it (takeFromSheet), under the reading and the
   line under it; beside
   it, below the full height, the way up to it. */
if (inSheet()) {
  const openApp = rowButton(text.openInApp, "reading", async () => {
    await shell("write_state", { name: "handed", contents: handOver(history, place) }).catch(() => {});
    shell("sheet_open", { address: globalThis.TRIGLOSA_SHEET.address }).catch(() => {});
  });
  /* Below the full height, the way up to it before it, and its own name
     the shorter one (style.css). */
  openApp.querySelector(".row-button-label")
    .replaceChildren(element("span", "full", text.openInApp), element("span", "short", text.openInAppShort));
  const expand = rowButton(text.sheetExpand, "expand", expandSheet);
  expand.id = "sheet-expand";
  const ways = element("div", "button-row");
  ways.id = "sheet-ways";
  ways.append(expand, openApp);
  statusLine.after(ways);
}

/* The pin says what a click on it will do, and shows what it is. */
function showPin() {
  nameButton(pinButton, settings.pinned ? text.unpinWindow : text.pinWindow, WINDOW_KEYS.pin);
  pinButton.setAttribute("aria-pressed", String(settings.pinned));
}
/* Kept in the settings file so it outlasts the app. Written over what the
   file holds now, not over this window's copy, and the settings window
   leaves it alone in turn (settings-window.js). */
async function togglePin() {
  settings = await saveSettings({ ...(await loadSettings()), pinned: !settings.pinned });
  showPin();
  applyPresence(settings);
}
pinButton.addEventListener("click", togglePin);
quietContextMenu(document);

/* What every program on this system opens its settings with, and the key a
   window lying over somebody else's full screen has to answer to. Escape puts
   it away rather than ending anything: a reading still being worked out goes
   on, and the window comes back to it. */
document.addEventListener("keydown", (event) => {
  if (event.key === "," && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    openSettingsWindow();
    return;
  }
  if (event.key.toLowerCase() === "c" && (event.metaKey || event.ctrlKey) && copyPicked()) {
    event.preventDefault();
    return;
  }
  if (event.key === "." && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    togglePin();
    return;
  }
  /* The vocabulary, as its button in the title line opens it. */
  if (event.key.toLowerCase() === "l" && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && !onPhone()) {
    event.preventDefault();
    openLearn();
    return;
  }
  /* The previous and the next translation, with the keys a browser goes back
     and forward with on each system (author 2026-11-05) — not while a field
     is being written in, where the same keys move the cursor. */
  const step = historyStep(event);
  if (step) {
    event.preventDefault();
    goTo(place + step);
    return;
  }
  if (event.key === "Escape") {
    /* A card on screen takes the key itself and stops it there, so this is
       reached only when there is none. */
    event.preventDefault();
    hideWindow();
  }
});

function historyStep(event) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return 0;
  const held = onWindows()
    ? event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
    : event.metaKey && !event.altKey && !event.ctrlKey && !event.shiftKey;
  if (!held || !settings.kept) return 0;
  if (document.activeElement?.matches?.("textarea, input, [contenteditable]")) return 0;
  return event.key === "ArrowLeft" ? -1 : 1;
}

/* ⌘C on a word picked out of a panel. Picking is not the system's selection
   — the panels take the pointer for themselves — so the system has nothing
   to copy there. A selection of its own, in the field or in an explanation,
   stays the system's. */
function copyPicked() {
  const term = current?.selection?.term;
  if (!term) return false;
  const active = document.activeElement;
  if (active?.matches?.("textarea, input")) return false;
  if (String(window.getSelection?.() || "")) return false;
  copyText(term);
  return true;
}

/* The other window holds the same settings, so a change there has to arrive
   here. Closing it counts as a change: the recorder lets go of the shortcut
   while its field has focus, and a window closed at that moment would leave
   the app holding nothing. */
await onSettingsChanged(async () => {
  const before = JSON.stringify(settings.languages);
  settings = forSystem(await loadSettings());
  /* Other languages set: a panel chosen in the window over the old ones
     would stand over the new. */
  if (JSON.stringify(settings.languages) !== before) panelChoice = null;
  apiKey = await loadApiKey(settings);
  /* Fewer kept from now on: the oldest go at once, not with the next
     reading. */
  const shown = showing();
  dropOldest(history, settings, shown);
  place = shown ? history.indexOf(shown) : history.length;
  applyLanguage();
  applyPresence(settings);
  applyScheme(settings);
  applyIconLook(settings);
  await applyShortcut();
  /* The day's share, the preset way or the number beside the symbol may
     be what changed. */
  showDue();
  learnSearchEngine();
  tools = await makeTools();
  /* A word picked in a kept reading is asked about with the endpoint that is
     configured now, not the one that was configured when it was read. */
  currentLlm = (await backends()).llm;
  /* The field drawn anew keeps the caret: a phone's area shown writes the
     settings too, and the plus that shows the translation's area had its
     keyboard come up and go again at once (author 2026-11-25). */
  const writing = document.activeElement?.id === "draft";
  draw();
  if (writing) focusDraft();
  checkPermission();
  /* A yes in the first steps counts this day at once. */
  countSeen(settings);
});

/* The shortcut, and what arrives through it. The selection is read before
   the window comes forward — the shell sees to that, because by the time this
   code runs the window is already in front and the focused element would be
   the original field. */
await applyShortcut();
/* A selection read out of another program, or the text read off a piece of
   the screen: shown as a reading of its own. */
async function takeSelection(selection) {
  lastSelection = selection;
  if (selection.route !== "screen") recognized = null;
  if (selection.route === "copied") copiedOnce = true;
  source = selection.source || 0;
  edited = null;
  draft = selection.text;
  /* A text from an address is read to HANDED_MOST, and said where cut. */
  handedCut = null;
  if (selection.route === "address") {
    const begun = beginningOf(draft, HANDED_MOST);
    draft = begun.text;
    if (begun.cut) handedCut = draft.trim();
  }
  let stretch = null;
  if (selection.context && wordCount(selection.text) > SHORT_MAX_WORDS) {
    stretch = selectionSpan(selection.context, selection.text);
  }
  /* One to three words come with the text around them, and their sentence
     goes along where the reader switched that on (sentence.js). Naming the
     sentence's language may take the model a second: the window shows the
     word meanwhile rather than waiting for it, and what the program held is
     read already. */
  const withSentence = settings.withSentence && selection.context && wordCount(selection.text) <= SHORT_MAX_WORDS;
  if (withSentence) await showArriving();
  lookup = withSentence
    ? await sentenceFor(selection.text, selection.context, { settings, ...(await backends()) }).catch(() => null)
    : null;
  trace({
    route: selection.route,
    by: "program",
    text: draft,
    sentence: lookup?.text,
    /* The sentence the window offers to step on to, for the tours. */
    next: stretch ? sentenceAfter(selection.context, stretch.end)?.text : undefined,
  });
  editing = false;
  current = null;
  walk = null;
  translate();
  /* The reading it starts from is the one just put on screen. */
  startWalk(selection, stretch);
  if (walk && showing()?.draft === draft.trim()) {
    walk.entries[0] = showing();
    draw();
  } else {
    walk = null;
  }
  await appear();
}

/* The text that arrived, on a sheet that is not one of the kept readings
   yet, while what goes along with it is still being found. */
async function showArriving() {
  place = history.length;
  edited = null;
  editing = false;
  current = null;
  draw();
  toTop();
  say(text.detecting);
  await appear();
}

await onCapture({
  /* A selected image file, from the Finder or Explorer, is read as a
     picture. */
  onText: (selection) => (selection.route === "image" ? readImageFile(selection.text, selection.source) : takeSelection(selection)),
  /* Nothing came back. Nothing selected, or nothing new copied, brings back
     what was on screen when the window was put away: a reader pressing the
     shortcut without a selection wants the window back, and a blank sheet is
     one button away. Anything else leaves the window ready for the text to
     be pasted in. */
  async onFailed(reason) {
    /* A blank sheet's line says only why the last try left no reading — a
       screenshot unread. That try is over: the window comes back without it. */
    if (editing && !current && !draft.trim()) say("");
    if (reason === "empty") return appear();
    /* A program the app is not let read (Windows, run as administrator): said
       in its own words, not the general one. */
    const unreadable = faultForCapture(reason);
    if (unreadable) {
      source = 0;
      startFresh();
      say(faultText(settings.languages[0], unreadable));
      return appear();
    }
    if (reason === "nothing-copied") {
      if (!copiedOnce && settings.hotkey) say(text.copyFirst(hotkeyLabel(settings.hotkey, await keyLayout)));
      return appear();
    }
    source = 0;
    startFresh();
    say(text.captureFailed);
    await appear();
  },
});

/* A frame drawn over the screen (the screen shortcut, or the menu's entry):
   the window comes forward saying the text is being recognised, and the
   text read becomes a reading like a selection — Insert writes it where
   the reader was last working. Nothing found, or nothing to read with,
   leaves a blank sheet and the reason. */
await onScreen({
  async onChosen({ purpose, shown }) {
    /* Copied, or put on a card: the reading window stays as it was, and
       what went wrong is said in a note of its own. */
    if (purpose !== "read") {
      const found = await readFramed();
      if (found.failed) return showNote(failedSaying(found.failed));
      if (purpose === "copy") await copyRecognized(found.text);
      else await openFreeCard(found.text.replace(/\s+/g, " "));
      if (shown) await appear();
      return;
    }
    startFresh();
    say(text.screenReading);
    await appear();
    const found = await readFramed();
    if (found.failed) {
      say(failedSaying(found.failed));
      return;
    }
    say("");
    recognized = { text: found.text, by: found.by };
    await takeSelection({ text: found.text, source: 0, route: "screen", context: null });
  },
  async onFailed({ reason, purpose }) {
    const saying = reason === "permission" ? text.screenPermission : text.screenFailed;
    if (purpose !== "read") return showNote(saying);
    startFresh();
    say(saying);
    await appear();
  },
});

/* An image file's text, read as a frame drawn on the screen is: from a
   file selected in the Finder or Explorer, or dropped on the window. */
async function readImageFile(path, from = 0) {
  startFresh();
  say(text.screenReading);
  await appear();
  if (!(await frameImage(path))) {
    say(text.imageUnreadable);
    return;
  }
  const found = await readFramed();
  if (found.failed) {
    say(found.failed === "nothing" ? text.imageNothing : failedSaying(found.failed));
    return;
  }
  say("");
  recognized = { text: found.text, by: found.by };
  await takeSelection({ text: found.text, source: from, route: "screen", context: null });
}

/* A picture over the window is shown where it will land. */
await onImageDropped({
  onDrop: (path) => readImageFile(path),
  onOver: (image) => {
    document.body.dataset.drop = text.dropImage;
    document.body.classList.toggle("drop-target", image);
  },
});

/* The text in the frame just drawn, put in reading order: { text, by }, or
   { failed } — "absent", "helper" or "nothing". */
async function readFramed() {
  const languages = settings.languages.filter(Boolean);
  const translation = await deviceBackend();
  await ensureTranslationHelper(translation);
  const found = await readScreen({ translation, languages });
  if (found.failed) return found;
  const read = textOfLines(found.lines);
  return read ? { text: read, by: found.by } : { failed: "nothing" };
}

/* Recognised lines as the text they were, in reading order. Declared, not
   assigned: an address another app opened this one with is answered while
   the page is still being set up. */
function textOfLines(lines) {
  return screenText(lines, { rtl: rightToLeft(lines), frame: lines[0]?.f }).trim();
}

const failedSaying = (failed) => ({ absent: text.screenAbsent, nothing: text.screenNothing })[failed] || text.screenNoAnswer;

/* The vocabulary, at a word or the reviews where asked: its window on a
   computer, a sheet over the reading on a phone, a card made there laid
   over it. On a phone the reviews and the list a reminder asks for are
   learning's area (author 2026-12-03). */
async function showLearn(asked = "", { over = false } = {}) {
  if (!onPhone()) return openLearn(asked);
  /* The translation sheet has no vocabulary: the app opens at the word,
     the sheet left behind (author 2026-12-13). */
  if (inSheet()) return openUrl(wordAddress(asked));
  const { LIST_ASKED, REVIEW_ASKED } = await import("./learn-page.js");
  if (asked === LIST_ASKED || asked.startsWith(REVIEW_ASKED)) {
    await openLearningArea(asked);
    await showArea("learning");
    return;
  }
  await openVocabularyArea(asked, { over });
  /* Laid over a card, the area it lies in stays the one shown under it. */
  if (!over) await showArea("vocabulary");
  else document.querySelector('[data-area-sheet="vocabulary"]')?.removeAttribute("hidden");
}

function leaveArea(wasOver) {
  return wasOver ? settleAreas() : showArea("translation");
}

/* The phone's areas of the vocabulary and of learning over the reading,
   built when first asked for: `asked` null leaves them where they stand,
   "" takes them to their start, anything else to that word or page. A
   word asked from outside the area leads back where it was asked from. */
async function openVocabularyArea(asked, { over = false } = {}) {
  const { openLearnSheet, learnSheetBuilt } = await import("./learn-sheet.js");
  if (asked === null && learnSheetBuilt()) return;
  await openLearnSheet(asked || "", {
    makeCard: showCard,
    over,
    leave: leaveArea,
  });
}

async function openLearningArea(asked) {
  const { openLearnSheet, learnSheetBuilt } = await import("./learn-sheet.js");
  if (asked === null && learnSheetBuilt("learning")) return;
  await openLearnSheet(asked || "", {
    area: "learning",
    makeCard: showCard,
    leave: leaveArea,
  });
}

/* An area's symbol tapped while it is shown: its start, as a phone's apps
   have it — a card standing in it let go, the vocabulary and learning at
   their lists, the settings at theirs (author 2026-11-25). */
async function toAreaStart(area) {
  const [{ closeCardLayerIn }, { learnSheetHome }] = await Promise.all([import("./card-layer.js"), import("./learn-sheet.js")]);
  closeCardLayerIn(area);
  if (area === "vocabulary" || area === "learning") learnSheetHome(area);
}

async function openSettingsArea(page) {
  const { openSettingsSheet, settingsSheetBuilt } = await import("./settings-sheet.js");
  if (page === null && settingsSheetBuilt()) return;
  await openSettingsSheet(page || "");
}

async function showCard(title, card, { area = null } = {}) {
  if (!onPhone()) return openCard(title, card);
  /* In the translation sheet the card wants the full height: pulled up
     where the system still lets it, else the reader pulls it up. */
  if (inSheet()) expandSheet();
  /* One window: the card lies over the reading, in the same page. */
  const [{ openCardLayer }, { learnSheetOpen, underCards }] = await Promise.all([import("./card-layer.js"), import("./learn-sheet.js")]);
  underCards();
  /* A kept card opened from a new one for the same word: the vocabulary
     laid over the card, back to it by its way back — where the vocabulary
     is not open under the card already. */
  const openKept = learnSheetOpen() ? null : (id) => showLearn(id, { over: true });
  return openCardLayer(card, { fromCopied: cardFromCopied, openKept, area });
}

/* What lies over the reading goes — the card too, unless it is kept — and the
   translation's area is shown. */
async function putSheetsAway({ keepCard = false } = {}) {
  handedOver += 1;
  const [{ closeCardLayer }, { closePhoneSheets }, { closeLearnSheet }] = await Promise.all([
    import("./card-layer.js"), import("./phone-sheets.js"), import("./learn-sheet.js"),
  ]);
  /* A language list open in a pop-up closes with its focus. */
  document.activeElement?.blur?.();
  closeRowMenu();
  await putAwayOverPage();
  if (!keepCard) closeCardLayer();
  /* The areas stay as they were, the translation's shown. */
  closePhoneSheets();
  closeLearnSheet();
  await showArea("translation", { remember: false });
}

/* A card already standing, answered further (see updateCard). */
async function refreshCard(card) {
  if (!onPhone()) return updateCard(card);
  const { updateCardLayer } = await import("./card-layer.js");
  return updateCardLayer(card);
}

/* The card shortcut, and the menu's card entry. What was selected goes on
   the side of its language — found the way a reading finds it — and the
   card window opens with it; with nothing selected, blank. The reading
   window is not brought forward: the card is what was asked for.

   The window opens at once, with the text on the word side and a line
   saying the language is being found: finding it may take the model a
   second, and a card that waits for that is a shortcut that seems not to
   have been heard. The answer then replaces the card, unless another card
   has taken the window in the meantime.

   One to three words bring the sentence they were read in, found and named
   as a reading's are (takeSelection): it goes on the card, and the word's
   language is the one named there, as a reading names it. */
async function openFreeCard(selected, around = null) {
  /* On a phone a new card is made in the vocabulary, wherever it was asked
     for (author 2026-11-25): it is kept there, the area brought up once
     the card stands (card-layer.js). */
  const reader = settings.languages[0];
  const title = windowTitle(text.cardCreate);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  /* The language a card last remembered, read fresh: the card window keeps
     it without telling this one. */
  const { cards } = await loadSettings();
  let sentence = "";
  const build = (detected) => {
    const { choices, own, preset } = cardLanguages({ ...settings, cards: { ...settings.cards, language: cards.language } }, detected);
    return { ...freeCard({ text: selected, sentence, detected, reader, choices, own, preset }), id };
  };
  if (!selected) return showCard(title, build(""), { area: "vocabulary" });

  await showCard(title, { ...build(""), detecting: true }, { area: "vocabulary" });
  let detected = "";
  let base = "";
  try {
    const tools = await backends();
    const { translation, llm, identifier, speller } = tools;
    const lookup = settings.withSentence && around && wordCount(selected) <= SHORT_MAX_WORDS
      ? await sentenceFor(selected, around, { settings, ...tools }).catch(() => null)
      : null;
    sentence = lookup?.text || "";
    const found = lookup?.detected?.code ? lookup.detected : await detectLanguage(selected, {
      languages: settings.languages, moreLanguages: settings.moreLanguages, reader, translation, llm, identifier, speller,
    });
    /* A language without a pack is named apart from `code`; the card is in
       it all the same. */
    detected = found.code || found.iso || found.tag || "";
    /* Without a model a verb goes on the card as its base form, as a card
       from a reading's row does (author 2026-11-13): by Apple's tagger, the
       word taken alone (base-form.js). With a model the card is improved by
       it instead. */
    if (!llm && isSupported(detected) && detected !== reader && !/\s/.test(selected) && (await appleDictionary())) {
      base = await deviceBaseForm({ text: selected, start: 0, end: selected.length, code: detected, translation, speller });
    }
  } catch {
    /* Not named: the text goes on the word side, as any foreign word. */
  }
  const card = build(detected);
  await refreshCard(base ? { ...card, term: citationForm(detected, base), seen: selected } : card);
}

await onCardCapture({
  onText: (selection) => openFreeCard(String(selection.text || "").trim(), selection.context),
  onFailed: (reason) => {
    const unreadable = faultForCapture(reason);
    if (unreadable) showNote(faultText(settings.languages[0], unreadable));
    return openFreeCard("");
  },
  onBlank: () => openFreeCard(""),
});

/* Where the pointer last was over this page. A window shown again is sent a
   move at that same place before the real pointer has said anything — which
   is what kept the close button's label up when the close button was what
   put the window away. Only a move somewhere else is the pointer. */
let lastPointer = null;
window.addEventListener("pointermove", (event) => {
  const moved = !lastPointer
    || Math.abs(event.clientX - lastPointer.x) > 2
    || Math.abs(event.clientY - lastPointer.y) > 2;
  lastPointer = { x: event.clientX, y: event.clientY };
  if (moved) document.documentElement.classList.remove("pointer-stale");
}, true);

function forgetPointer() {
  /* And a symbol button keeps the focus its click gave it. Shown again by a
     key press, with no text field to take the focus instead, that button
     counts as focused from the keyboard and shows its label. */
  if (document.activeElement?.closest?.(".icon")) document.activeElement.blur();
  document.documentElement.classList.add("pointer-stale");
}

/* The window shown once the page has drawn what it holds and the window has
   its size — after the shortcut (set_shortcut in the shell), and when the
   menu bar symbol or the Dock asks for it (ask_to_show). */
async function appear(fresh = false) {
  forgetPointer();
  if (fresh) { startFresh(); say(""); }
  try {
    await fitNow();
  } finally {
    /* Shown transparent, and made visible once the page has painted: hidden,
       it paints nothing, and the first frame would be the reading it was put
       away with. Two frames — the first is the one being laid out. */
    await showWindow({ veiled: true });
    focusDraft();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await unveilWindow();
    /* Once more now that it can be seen: hidden, the window's frame may not
       have been measurable (platform/windows.js). */
    fitSoon();
  }
}

/* The window comes back rather than being built again — it hides instead of
   closing — so the pairs are warmed every time it appears, and once now for
   the time it was started. The helper takes its sessions with it when it
   idles out, which is what makes the second and later times worth anything. */
await onWindowShown(() => { forgetPointer(); warmSoon(); checkPermission(); countSeen(settings); });
await onAppearAsked(appear);
await onFreshAsked(() => { startFresh(); say(""); });
await onHandOverAsked(() => handOver(history, place, lastSelection));
warmSoon();
checkPermission();

applyLanguage();
applyPresence(settings);
applyScheme(settings);
applyIconLook(settings);
draw();
focusDraft();

/* Built in the place of a window macOS would no longer show, rather than
   started: the readings of the page before, and the window brought forward
   with them — the reader was asking for it. */
const handed = await takenOver();
if (handed !== null) {
  const taken = takeOver(handed);
  history.push(...taken.readings);
  place = history.length;
  if (taken.pending) takeSelection(taken.pending);
  else if (taken.place < history.length) goTo(taken.place).then(() => appear());
  else appear();
}
/* On a phone, once, as a sheet over the reading. */
if (settings.welcome && onPhone() && !inSheet()) import("./phone-sheets.js").then((sheets) => sheets.openWelcomeSheet({ first: true }));
/* The area the reader last had open (author 2026-11-24) — not over what
   came from outside. */
if (onPhone() && !cameFromOutside) showArea(settings.phoneArea, { remember: false });
/* The day the app was started on, where the reader allowed it. */
countSeen(settings);
/* The reader's devices kept alike, where syncing is on: this window does
   it for the whole app (platform/sync.js). */
import("../platform/sync.js").then(({ startSyncing }) => startSyncing({ store: memoryStore })).catch(() => {});
/* The page has come this far: everything that answers the shortcut and the
   menu is listening. A journal without this line after a start says why
   nothing came. */
noteJournal("page ready");
