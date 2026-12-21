/* The settings, in a window of their own.

   Inside the reading window a reader could not look at a setting and at what
   it did to the text at the same time, and leaving them would be a thing to
   remember rather than a thing to close. A window of its own costs one page
   and one event.

   Everything it knows it reads from the same places the other window does —
   the settings file and the system's key store — so the two cannot drift
   apart. What it does not do is touch the other window directly: it saves,
   and says that it saved. */

import { askSync } from "../platform/sync.js";
import { loadSettings, saveSettings } from "../platform/store.js";
import { loadApiKey, saveApiKey } from "../platform/keychain.js";
import { closeSettings, onPageAsked, onSettingsChanged, setWindowTitle, settingsChanged } from "../platform/windows.js";
import { labels, windowTitle } from "./labels.js";
import { openPage, settingsView, showSynced } from "./settings-view.js";
import { closeOnKeys, drawnAfterPress, drawnWhenNotWriting, quietContextMenu, replaceKeepingScroll, watchButtonRows } from "./elements.js";
import { createMemoryStore } from "../platform/memory.js";
import { cardLanguagesIn, importedLanguagesIn, meaningLanguagesIn, withMeaningLanguages } from "../memory.js";
import { changedOnto } from "../settings.js";
import { onSynced, syncState } from "../platform/sync.js";

let settings = await loadSettings();
let apiKey = await loadApiKey(settings);
/* The languages cards are kept in, for each one's rules. */
const memory = createMemoryStore();
let kept = await memory.load();
let cardLanguages = cardLanguagesIn(kept);
let importedLanguages = importedLanguagesIn(kept);
/* What the last sync found, which the reading window writes (sync.js). */
let synced = await syncState();

const root = document.getElementById("app");
root.className = "settings-window";

function draw() {
  /* What the page is drawn from; what it changes is laid onto the settings
     as they stand when it does (a sync may have come in between). */
  const drawn = settings;
  setWindowTitle(windowTitle(labels(settings.languages[0]).settings));
  replaceKeepingScroll(root, settingsView({ settings, apiKey, cardLanguages, importedLanguages, cardsWritten: meaningLanguagesIn(kept, settings.languages[0]), synced }, {
    onChange: async (next) => {
      /* The pin is set in the reading window, the first steps are put away
         in their own and a card remembers its language, any of which may
         have happened since this one read the file. */
      const stored = await loadSettings();
      const laid = changedOnto(stored, drawn, next);
      /* The cards kept say first in which language they were written. */
      if (laid.languages[0] !== stored.languages[0]) {
        kept = await memory.change((list) => withMeaningLanguages(list, stored.languages[0]));
      }
      /* What the last sync found belongs to the place it looked in: a new
         place has not been looked at yet, and its old fault stood there. */
      const { place, folder } = stored.sync || {};
      if (laid.sync?.place !== place || laid.sync?.folder !== folder) synced = {};
      settings = await saveSettings({ ...laid, pinned: stored.pinned, welcome: stored.welcome, cards: { ...laid.cards, language: stored.cards.language } });
      /* Another way to the model has a key of its own. */
      apiKey = await loadApiKey(settings);
      drawOwn();
      /* After the redraw, not before: the other window re-registers the
         shortcut when this arrives, and it has to be the one now standing in
         the field. */
      settingsChanged();
    },
    onKeyChange: async (next) => {
      apiKey = await saveApiKey(next, settings);
      drawOwn();
      /* The reading window holds the key it read when it last heard of a
         change; without this a key pasted last, with this window left open,
         is refused there as no key. */
      settingsChanged();
    },
  }), ".settings");
}

/* What the page changed itself is drawn at once, or after a press that
   is under way: the change may be a field saved as a button took the
   focus, and that button's click has to land. */
const drawOwn = drawnAfterPress(root, draw);

draw();

/* What changes from outside — a sync, another window — is drawn once the
   reader is out of the field they are writing in. */
const drawFromOutside = drawnWhenNotWriting(root, draw);

await memory.onChanged((next) => {
  const fresh = cardLanguagesIn(next);
  const written = (list) => JSON.stringify(meaningLanguagesIn(list, settings.languages[0]));
  const imported = importedLanguagesIn(next);
  const same = fresh.join() === cardLanguages.join() && imported.join() === importedLanguages.join() && written(next) === written(kept);
  kept = next;
  if (same) return;
  cardLanguages = fresh;
  importedLanguages = imported;
  drawFromOutside();
});

await onSynced((state) => {
  synced = state;
  if (!showSynced(state)) drawFromOutside();
});

/* A card's "choose a deck" adds its language to the settings and then opens
   this window, which may already stand open. Its own saves come back here
   too, and change nothing. */
await onSettingsChanged(async () => {
  const stored = await loadSettings();
  if (JSON.stringify(stored) === JSON.stringify(settings)) return;
  settings = stored;
  apiKey = await loadApiKey(settings);
  drawFromOutside();
});

/* A page asked for by whoever opened this window: read from the address when
   the window is new, heard as an event when it stood open. The menu bar's
   entry for updates opens the last page and checks straight away — that is
   what the entry says it does. */
function showPage(key) {
  if (!key) return;
  openPage(key);
  if (key === "about") document.querySelector(".update-check")?.click();
}
showPage(location.hash.slice(1));
await onPageAsked(showPage);

/* Brought forward, the settings ask for a sync at once, not at the next minute:
   what another device just did is what the reader looks for here. */
window.addEventListener("focus", () => askSync());
askSync();

quietContextMenu(document);
watchButtonRows();
closeOnKeys(document, closeSettings);
