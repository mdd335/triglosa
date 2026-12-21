/* The settings on a phone: their area (phone-areas.js), a sheet over the
   reading in the same page.

   A phone's app has one window, so the settings cannot have one of their
   own. They are the same view, read from and written to the same places,
   and a change is told to the reading the way the settings window tells it
   (platform/windows.js). Built the first time the area is shown and from
   then on only hidden, so that they stay at the page the reader left them
   on. */

import { loadSettings, saveSettings } from "../platform/store.js";
import { onSynced, syncState } from "../platform/sync.js";
import { loadApiKey, saveApiKey } from "../platform/keychain.js";
import { onSettingsChanged, settingsChanged } from "../platform/windows.js";
import { labels } from "./labels.js";
import { backToList, onPageList, openPage, settingsView, showSynced } from "./settings-view.js";
import { backButton, drawnAfterPress, drawnWhenNotWriting, element, keepingField } from "./elements.js";
import { createMemoryStore } from "../platform/memory.js";
import { cardLanguagesIn, importedLanguagesIn, meaningLanguagesIn, withMeaningLanguages } from "../memory.js";
import { changedOnto } from "../settings.js";

let open = null;
let shut = null;
let turnTo = null;

export const settingsSheetBuilt = () => !!open;

/* Taken away altogether: for the tests, and nothing else. */
export function closeSettingsSheet() {
  shut?.();
}

/* Opened on the list of pages, or on the page asked for: a card's "choose a
   deck" leads straight to the cards. Asked again while it stands, it turns
   to that page, or with none back to the list. */
export async function openSettingsSheet(page = "") {
  if (open) {
    turnTo?.(page);
    return;
  }
  let settings = await loadSettings();
  let apiKey = await loadApiKey(settings);
  /* The languages cards are kept in, for each one's rules, and the
     languages their meanings are written in, for the first language's
     hint. */
  const memoryStore = createMemoryStore();
  let kept = await memoryStore.load();
  let cardLanguages = cardLanguagesIn(kept);
  let importedLanguages = importedLanguagesIn(kept);

  const sheet = document.createElement("div");
  sheet.className = "settings-sheet";
  sheet.dataset.areaSheet = "settings";
  /* The top line and the part that scrolls under it, moved as one by a
     finger swept from the edge (edge-swipe.js). */
  const frame = element("div", "sheet-frame");
  const body = document.createElement("div");
  body.className = "settings-window";
  frame.append(body);
  sheet.append(frame);

  /* No line of its own at the top (author 2026-11-18): a page's way back
     leads to the list, as the system's own settings have it — and as a
     finger swept in from the left edge does (edge-swipe.js). The list has
     none: the areas' bar is the way elsewhere. */
  /* Above the part that scrolls, not in it: the scroll bar runs beside
     the page alone, never under the line (author 2026-11-24). */
  const top = element("div", "sheet-top");
  frame.prepend(top);
  const moved = () => {
    wayBack(labels(settings.languages[0]));
    body.scrollTop = 0;
  };
  function wayBack(text) {
    const listed = onPageList();
    top.hidden = listed;
    if (listed) {
      top.replaceChildren();
      return;
    }
    const back = backButton(text.settings, () => {
      backToList();
      moved();
    });
    /* Swept back with a finger, the list lies beneath as it will stand. */
    back.peek = () => {
      const copy = body.cloneNode(true);
      copy.querySelector(".settings-layout")?.classList.add("on-list");
      return [...copy.childNodes];
    };
    top.replaceChildren(back);
  }

  /* What the page changed itself, after a press under way, as in the
     settings window. */
  const drawOwn = drawnAfterPress(body, () => draw());

  function draw() {
    /* What the page is drawn from; what it changes is laid onto the
       settings as they stand when it does (a sync may have come in
       between). */
    const drawn = settings;
    const text = labels(settings.languages[0]);
    const at = body.scrollTop;
    wayBack(text);
    const view = settingsView({ settings, apiKey, cardLanguages, importedLanguages, cardsWritten: meaningLanguagesIn(kept, settings.languages[0]), synced }, {
      onPlace: moved,
      onChange: async (next) => {
        /* A card over the reading may have remembered its language since. */
        const stored = await loadSettings();
        const laid = changedOnto(stored, drawn, next);
        /* The cards kept say first in which language they were written. */
        if (laid.languages[0] !== stored.languages[0]) {
          kept = await memoryStore.change((list) => withMeaningLanguages(list, stored.languages[0]));
        }
        settings = await saveSettings({ ...laid, cards: { ...laid.cards, language: stored.cards.language } });
        /* Another way to the model has a key of its own. */
        apiKey = await loadApiKey(settings);
        drawOwn();
        settingsChanged();
      },
      onKeyChange: async (next) => {
        apiKey = await saveApiKey(next, settings);
        drawOwn();
        settingsChanged();
      },
    });
    keepingField(body, () => body.replaceChildren(view));
    body.scrollTop = at;
  }

  /* Written meanwhile by a sheet over this one — the answer about the
     model, the first steps put away — and told: read again, as the
     settings window does, or the next change here writes back what this
     sheet read when it opened. Its own saves come back here too, and
     change nothing. */
  /* What the last sync found, kept current while the sheet is open. */
  let synced = await syncState();
  /* Drawn once the reader is out of the field they are writing in. */
  const drawFromOutside = drawnWhenNotWriting(body, draw);
  const stopSynced = await onSynced((state) => {
    synced = state;
    if (!showSynced(state)) drawFromOutside();
  });
  /* The vocabulary changed — an import on this sheet's own page, a sync —
     drawn anew where it changes what the sheet shows, as the settings
     window does: a language's rules, the switch for imported words, a
     language's export. */
  const stopMemory = await memoryStore.onChanged((next) => {
    const fresh = cardLanguagesIn(next);
    const imported = importedLanguagesIn(next);
    const written = (list) => JSON.stringify(meaningLanguagesIn(list, settings.languages[0]));
    const same = fresh.join() === cardLanguages.join() && imported.join() === importedLanguages.join() && written(next) === written(kept);
    kept = next;
    if (same) return;
    cardLanguages = fresh;
    importedLanguages = imported;
    drawFromOutside();
  });
  const stop = await onSettingsChanged(async () => {
    const stored = await loadSettings();
    if (JSON.stringify(stored) === JSON.stringify(settings)) return;
    settings = stored;
    apiKey = await loadApiKey(settings);
    drawFromOutside();
  });

  turnTo = (asked) => {
    /* On the list already, back to its top, as a phone's apps do. */
    if (!asked && onPageList()) {
      body.scrollTo?.({ top: 0, behavior: "smooth" });
      return;
    }
    if (asked) openPage(asked);
    else backToList();
    draw();
    body.scrollTop = 0;
  };

  shut = () => {
    /* A field still being written in saves as it loses the focus. */
    document.activeElement?.blur?.();
    sheet.remove();
    open = null;
    shut = null;
    turnTo = null;
    stop();
    stopSynced();
    stopMemory();
    settingsChanged();
  };

  open = sheet;
  if (page) openPage(page);
  else backToList();
  draw();
  document.body.append(sheet);
}
