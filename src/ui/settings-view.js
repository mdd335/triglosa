/* The settings.

   Kept short on purpose: every entry here is a decision pushed onto the user,
   so anything that can be worked out instead of asked is worked out. A few
   short groups, because nine unlabelled rows in a column is a list and not a
   form — the languages, who translates, what gets shown, the model, the one
   key combination and the flashcards.

   The key is the one field that is not part of the settings object. It goes
   to the system's key store, so it arrives and leaves through its own pair of
   callbacks rather than through onChange. */

import { currentSystem, onPhone, onWindows } from "../system.js";
import {
  DEFAULT_LEVEL,
  FIRST_LANGUAGES,
  LEVELS,
  APP_ICONS,
  ICON_LOOKS,
  SCHEMES,
  ankiConfigured,
  ankiTarget,
  ankiTargets,
  withAnkiTarget,
  HOTKEYS,
  KEPT_READINGS,
  SHOW_MODES,
  VERB_MODES,
  TRANSLATORS,
  choosableLanguages,
  collapsePairs,
  neededPairs,
  usesPermission,
  modelConsentFor,
  modelHostOf,
  LEARN_RULES,
  learnRules,
  SYNC_PLACES,
} from "../settings.js";
import { displayName, isSupported, languageLabel } from "../languages/index.js";
import { createLlmBackend } from "../platform/llm.js";
import {
  HELPER_URL,
  PAIR_DOWNLOADABLE,
  PAIR_INSTALLED,
  PAIR_UNSUPPORTED,
  createTranslationBackend,
} from "../platform/translation.js";
import {
  appFetch,
  translationFetch,
  appVersion,
  ensureTranslationHelper,
  insideApp,
  copyText,
  systemReport,
  modelFetch,
  openUrl,
  openLanguageSettings,
  prepareLanguages,
  openPhoneSettings,
  appleDictionary,
} from "../platform/env.js";
import {
  NO_ACCESS,
  accessibilityAccess,
  accessibilityGranted,
  keyLabels,
  openAccessibilitySettings,
  requestAccessibility,
  takenShortcuts,
} from "../platform/capture.js";
import { registerShortcuts } from "../platform/shortcut.js";
import { openScreenSettings, requestScreenPermission, screenPermitted } from "../platform/screen.js";
import { ANKICONNECT_CODE, createAnkiBackend } from "../platform/anki.js";
import { createAnkiMobile } from "../platform/anki-mobile.js";
import { CARD_FIELDS, guessFieldMap } from "../card.js";
import { hotkeyFrom, hotkeyLabel, shortcutTaken } from "../hotkey.js";
import { faultOf } from "../faults.js";
import { CAPTURE_CODE_URL, HELP_URL, INSTALL_URL, ISSUES_URL, MAIL_URL, PRIVACY_URL, PROJECT_URL, RATE_URLS, RELEASES_URL, checkForUpdate } from "../updates.js";
import { directionChoices, faultText, labels } from "./labels.js";
import { openLearn, setStartAtLogin, startsAtLogin } from "../platform/windows.js";
import { keyHint, loadApiKey } from "../platform/keychain.js";
import { fromStore, installUpdate } from "../platform/update.js";
import { diagnosticsText } from "../diagnostics.js";
import { SEARCH_NAMES, SYSTEM_SEARCH, WINDOWS_SEARCH } from "../platform/search.js";
import { choiceRow, element, field, joinedLines, group, loginField, numberInput, reportOn, select, secretInput, switchFor, textInput } from "./elements.js";
import { icon } from "./icons.js";
import { languageGroups, languageList } from "./language-choice.js";
import { modelSetup, recommendedModel } from "./model-setup.js";
import { exchangeFields, exchangeOnDisk } from "./vocabulary-exchange.js";
import { chooseFolder, syncNeedsAttention, syncNow as syncNowAsked } from "../platform/sync.js";
import { allowReminders } from "../platform/reminders.js";
import { CLOUD_SERVICES, LOCAL_SERVERS, THINKING, namesItsModel, presetOf, runsHere, serverOf, withEndpoint } from "../setup.js";

/* Asked once for the whole session rather than once per rendering. Changing a
   language redraws this view, and a pair that was asked about before must not
   be asked about again. */
let device = null;
/* Whether the system's download prompt has been asked for in this window's
   life. A download takes minutes and macOS shows nothing of it here, so once
   asked for, a pair still missing is said to be on its way — and how to ask
   again, for a reader who closed the system's prompt. */
let requested = false;

/* The keyboard as it is right now: what is written on each key, and what the
   system already holds. Asked once for the same reason, and filled in after
   the view is first drawn — a reader who swaps their keyboard layout while
   this window is open is not a case worth carrying state for. */
let keyboard = { layout: null, taken: [] };
/* What the connection test last said, and the line it stands on: kept past
   the redraw a change causes, as everything the reader set or was told. */
let testSaid = { words: "", about: "" };
let testLine = null;
const testedWith = ({ endpoint, model, apiKey, thinking }) => [endpoint, model, apiKey, thinking].join("\n");

/* Each look of the app icon as its picture; written out whole, so the page's
   build finds and carries each. */
const ICON_PICTURES = {
  "dark-cool": new URL("../../src-tauri/icons/flat.png", import.meta.url).href,
  "dark-warm": new URL("../../src-tauri/icons/looks/dark-warm/flat.png", import.meta.url).href,
  "light-warm": new URL("../../src-tauri/icons/looks/light-warm/flat.png", import.meta.url).href,
  "light-cool": new URL("../../src-tauri/icons/looks/light-cool/flat.png", import.meta.url).href,
};

/* The app icon's looks side by side, each its picture over its name, in
   the joined row the model's ways stand in (model-setup.js), the one in
   use pressed (author 2026-12-19). */
function iconLookChoice(settings, text, onChange) {
  const row = element("div", "setup-choices icon-looks");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", text.iconLook);
  for (const look of ICON_LOOKS) {
    const choice = element("button", "setup-choice");
    choice.type = "button";
    choice.dataset.look = look;
    choice.setAttribute("aria-pressed", String(settings.iconLook === look));
    /* The picture alone; its name is only spoken and, under the pointer,
       shown (author 2026-12-19). */
    choice.setAttribute("aria-label", text.iconLooks[look]);
    choice.title = text.iconLooks[look];
    const picture = element("img");
    picture.src = ICON_PICTURES[look];
    picture.alt = "";
    choice.append(picture);
    choice.addEventListener("click", () => {
      if (settings.iconLook !== look) onChange({ ...settings, iconLook: look });
    });
    row.append(choice);
  }
  return row;
}

export function settingsView({ settings, apiKey, cardLanguages = [], importedLanguages = [], cardsWritten = {}, synced = {} }, { onChange, onKeyChange, onPlace }, { permission = accessibilityAccess, permissionActions = { request: requestAccessibility, open: openAccessibilitySettings }, screenPermission = screenPermitted, findUpdate = latestVersion, storeCopy = fromStore, exchange = exchangeOnDisk(), atLogin = { read: startsAtLogin, write: setStartAtLogin }, chooseSyncFolder = chooseFolder, syncNow = syncNowAsked } = {}) {
  const reader = settings.languages[0];
  const text = labels(reader);
  const view = element("div", "settings-layout");
  const nav = element("nav", "settings-nav");
  nav.setAttribute("aria-label", text.settings);
  const content = element("div", "settings");
  view.append(nav, content);

  /* One page per group, one entry for it in the list beside them. Every page
     is built at every drawing and only the one chosen is shown: what the
     others hold keeps watching and answering — the permission, the language
     packs — as it did when they stood one under the other. */
  const pages = [];
  let page = null;
  const phone = onPhone();
  /* Syncing that keeps failing marks its page's entry in the list. */
  const attention = !!settings.sync.on && syncNeedsAttention(synced);
  let sayStatus = null;
  /* A phone's list of pages is a page too, named as large as they are
     (author 2026-11-18). */
  if (phone) view.prepend(element("h2", "settings-list-title", text.settings));
  const placeOnPhone = () => view.classList.toggle("on-list", phone && onList);
  /* The list may name a page shorter than its heading does. */
  const startPage = (key, title, entryName = title) => {
    page = element("section", "settings-page");
    page.dataset.page = key;
    page.append(group(title));
    content.append(page);
    const entry = element("button", "settings-entry");
    entry.dataset.page = key;
    /* The name a second time, bold and unseen, so the list is as wide as its
       longest entry chosen and no name breaks or shifts when it is. */
    const name = element("span", null, entryName);
    name.dataset.name = entryName;
    entry.append(icon(phone && key === "window" ? "phone" : PAGE_ICONS[key]), name);
    /* On a phone the list is a screen of its own, each entry leading on to
       its page, as the system's own settings do. */
    if (key === "sync" && attention) entry.append(warningMark(text));
    if (phone) entry.append(icon("next"));
    entry.addEventListener("click", () => {
      showPage(key);
      if (!phone) return;
      onList = false;
      placeOnPhone();
      onPlace?.();
    });
    nav.append(entry);
    pages.push({ key, page, entry });
  };
  const showPage = (key) => {
    const known = pages.some((one) => one.key === key);
    const chosen = known ? key : pages[0].key;
    const moved = chosen !== pageShown;
    pageShown = chosen;
    remember(chosen);
    for (const one of pages) {
      one.page.hidden = one.key !== chosen;
      if (one.key === chosen) one.entry.setAttribute("aria-current", "page");
      else one.entry.removeAttribute("aria-current");
    }
    /* A redraw after a change keeps its place on the page; another page
       starts at its top. */
    if (moved) content.scrollTop = 0;
  };
  /* Up and down step through the list while it has the focus, as a list
     beside pages does everywhere else on both systems. */
  nav.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const at = pages.findIndex((one) => one.key === pageShown);
    const next = pages[Math.min(pages.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)))];
    showPage(next.key);
    next.entry.focus();
  });

  const named = (code) => ({ value: code, label: languageLabel(code, reader) || code });
  /* In the order of the names the reader sees, not of the codes. */
  const byName = new Intl.Collator(reader).compare;
  const alphabetical = (codes) => codes.map(named).sort((a, b) => byName(a.label, b.label));

  /* The list is ordered, and the order carries meaning: first the language
     explanations are written in, then the ones being learned.

     Choosing a language that already stands somewhere else swaps the two.
     Anything else silently throws one away — picking the second language as
     the first would leave a one-language list, which is not a setting the
     app can run on. */
  const change = (index, code) => {
    const next = settings.languages.slice();
    const more = (settings.moreLanguages || []).slice();
    const before = next[index];
    if (!code) {
      next.length = index;
      /* The third taken away, the first further language moves up into its
         place: those follow the third and are never without it. */
      if (index === 2 && more.length) next.push(more.shift());
    } else {
      const already = next.indexOf(code);
      if (already !== -1 && already !== index) next[already] = next[index];
      next[index] = code;
      /* A further language chosen up here trades places with the one it
         takes over, or simply leaves the list below. */
      const below = more.indexOf(code);
      if (below !== -1) {
        if (before && index) more[below] = before;
        else more.splice(below, 1);
      }
    }
    onChange({ ...settings, languages: next.filter(Boolean), moreLanguages: more.filter(Boolean) });
  };

  /* A further language: chosen in its place, or taken away, those below
     it moving up — so there is always exactly one empty choice at the end. */
  const changeMore = (index, code) => {
    const more = (settings.moreLanguages || []).slice();
    if (code) more[index] = code;
    else more.splice(index, 1);
    onChange({ ...settings, moreLanguages: more.filter(Boolean) });
  };

  /* How far along the reader is. Levels are kept for every language they
     ever set, so switching away and back finds the same answer. */
  const setLevel = (code, level) =>
    onChange({ ...settings, levels: { ...settings.levels, [code]: level } });

  const levelSelect = (code) => {
    const node = select(
      LEVELS.map((level) => ({ value: level, label: `${level} · ${text.levelNames[level]}` })),
      settings.levels[code] || DEFAULT_LEVEL,
    );
    node.className = "level short";
    if (code) node.setAttribute("aria-label", text.levelOf(languageLabel(code, reader) || code));
    node.addEventListener("change", () => setLevel(code, node.value));
    return node;
  };

  /* The level's place where no language is chosen yet: a level list
     nobody sees or reaches, so that it takes exactly the room one would. */
  const levelSpace = () => {
    const node = levelSelect("");
    node.classList.add("level-space");
    node.disabled = true;
    node.tabIndex = -1;
    node.setAttribute("aria-hidden", "true");
    return node;
  };

  /* A language and how far along the reader is in it belong on one line:
     the level is a property of that language, not a setting of its own. */
  const languageRow = (control, code, label) => {
    const row = element("div", "with-level");
    /* Two lists on the row: the field's words name the language's. */
    control.setAttribute("aria-label", label);
    /* Without a language the level's place is kept empty, so that choosing
       one moves nothing. */
    row.append(control, code ? levelSelect(code) : levelSpace());
    return row;
  };

  /* ---- the languages ---- */

  startPage("languages", text.groupLanguages);

  const first = select(alphabetical(FIRST_LANGUAGES), settings.languages[0]);
  first.classList.add("short");
  first.addEventListener("change", () => change(0, first.value));
  page.append(field({ label: text.firstLanguage, control: first, hint: [text.firstLanguageHint, cardsHint(settings, cardsWritten, text)].filter(Boolean).join("\n"), beside: false }));

  /* The languages the app is tuned for first, under a heading of their own,
     then the others under theirs: which kind a language is has to be seen
     where it is chosen. And said once more under the choice, with what it
     means, for as long as such a language stands there. */
  const grouped = (codes) => [
    { group: text.languagesTuned, options: alphabetical(codes.filter(isSupported)) },
    { group: text.languagesOther, options: alphabetical(codes.filter((code) => !isSupported(code))) },
  ];
  const hintFor = (code) => (code && !isSupported(code) ? text.otherLanguageHint : "");

  const second = select(grouped(choosableLanguages(settings.languages[0])), settings.languages[1]);
  second.classList.add("short");
  second.addEventListener("change", () => change(1, second.value));
  page.append(field({
    label: text.secondLanguage,
    control: languageRow(second, settings.languages[1], text.secondLanguage),
    hint: hintFor(settings.languages[1]),
  }));

  const thirdOptions = [{ value: "", label: text.noThird }].concat(
    grouped(choosableLanguages(settings.languages[0])
      .filter((code) => code !== settings.languages[1])),
  );
  const third = select(thirdOptions, settings.languages[2] || "");
  third.classList.add("short");
  third.addEventListener("change", () => change(2, third.value));
  page.append(field({
    label: text.thirdLanguage,
    control: languageRow(third, settings.languages[2], text.thirdLanguage),
    hint: hintFor(settings.languages[2]),
    beside: false,
  }));
  /* What the three above decide, what can still be changed for a while
     in the reading window itself, and what the levels decide. */
  const after = element("div", "languages-after");
  after.append(...[...text.languagesIntro(!!settings.languages[2]), text.languagesLevel].map((line) => element("p", "hint group-hint", line)));
  page.append(after);

  /* Further languages being learned, set apart below the three: no panel
     of their own, only cards, the vocabulary and their level. Offered once
     there is a third, one empty choice after the last one set. */
  if (settings.languages[2]) {
    page.append(element("h2", "group within", text.moreLanguagesHeading));
    const more = settings.moreLanguages || [];
    const rest = choosableLanguages(settings.languages[0])
      .filter((code) => !settings.languages.includes(code));
    for (let index = 0; index <= more.length; index++) {
      const current = more[index] || "";
      const free = rest.filter((code) => code === current || !more.includes(code));
      if (!current && !free.length) break;
      const node = select([{ value: "", label: text.noThird }].concat(grouped(free)), current);
      node.classList.add("short");
      node.addEventListener("change", () => changeMore(index, node.value));
      page.append(field({
        label: text.moreLanguage(4 + index),
        control: languageRow(node, current, text.moreLanguage(4 + index)),
        hint: hintFor(current),
        beside: false,
      }));
    }
  }

  /* ---- the model ---- */

  startPage("model", text.groupModel);

  /* A reader who never chose a way sees OpenRouter chosen, its model in the
     field; nothing is saved until they change something here, so no address
     is in use before a key is. */
  const modelSettings = settings.way || settings.endpoint ? settings : { ...settings, way: "online", ...presetOf("online") };

  /* What the whole group is for, then the two ways to a model
     (model-setup.js), which fill in the fields below them. */
  page.append(element("p", "hint group-hint", text.modelIntro));
  page.append(modelSetup({ text, settings: modelSettings, onChange, link: textLink }));

  /* Under each field only what matters on the way chosen: OpenRouter's
     address and models, or anyone's. */
  const hintOf = (hints) => hints[modelSettings.way] || hints.own;

  /* OpenRouter's address is fixed (settings.js), so Online has no field for
     it; any other provider's is typed in. */
  const endpoint = textInput(modelSettings.endpoint, "https://…/v1");
  endpoint.setAttribute("inputmode", "url");
  endpoint.addEventListener("change", () => onChange(withEndpoint(modelSettings, endpoint.value)));
  const endpointRow = element("div", "with-presets");
  endpointRow.append(endpoint);
  /* Under the field and its hint, buttons that fill in a known address: the
     cloud's everywhere, a computer's own servers on a computer. */
  if (modelSettings.way !== "online") {
    const endpointField = field({ label: text.endpoint, hint: text.endpointHints.own, control: endpointRow });
    if (modelSettings.way === "own") {
      endpointField.append(element("p", "hint standalone", text.endpointFill));
      const buttons = element("div", "with-presets address-fills");
      for (const { name, endpoint: address } of phone ? CLOUD_SERVICES : [...CLOUD_SERVICES, ...LOCAL_SERVERS]) {
        const fill = element("button", null, name);
        fill.addEventListener("click", () => onChange(withEndpoint(modelSettings, address)));
        buttons.append(fill);
      }
      endpointField.append(buttons);
    }
    page.append(endpointField);
  }

  const model = textInput(modelSettings.model);
  model.addEventListener("change", () => onChange({ ...modelSettings, model: model.value }));
  /* A service of hundreds of models wants one named (namesItsModel). */
  const modelHint = modelSettings.way === "own" && namesItsModel(modelSettings.endpoint) ? text.modelHints.named : hintOf(text.modelHints);
  const modelField = field({ label: text.model, hint: modelHint, control: model });
  if (modelSettings.way === "online") modelField.append(...recommendedModel(text, modelSettings, onChange));
  page.append(modelField);

  /* The key never reaches the settings file, and it is never shown back
     either. The field stands empty and its placeholder carries the last four
     characters of what is stored — enough to tell "saved" from "empty" and
     nothing more. Typing into it replaces the key; the button next to it
     forgets it. */
  const key = secretInput(apiKey ? keyHint(apiKey) : text.apiKeyEmpty);
  let typed = null;
  key.addEventListener("input", () => { typed = key.value.trim(); });
  /* A store that refuses says so under the field: a key that silently did
     not arrive is found only later, as a refusal from the model. */
  const keyFailed = element("p", "hint failed");
  key.addEventListener("change", async () => {
    if (typed === null) return;
    keyFailed.textContent = "";
    try {
      /* A key given to the way only shown chosen makes it the way in use,
         first, so the key is kept as that way's. */
      if (modelSettings !== settings && typed) await onChange(modelSettings);
      await onKeyChange(typed);
    } catch (error) {
      keyFailed.textContent = text.keySaveFailed(String(error?.message || error || ""));
    }
  });
  const keyRow = element("div", "with-presets");
  keyRow.append(key);
  if (apiKey) {
    const forget = element("button", null, text.forgetKey);
    forget.addEventListener("click", async () => {
      key.value = "";
      typed = null;
      await onKeyChange("");
    });
    keyRow.append(forget);
  }
  const keyField = field({ label: text.apiKey, hint: hintOf(text.apiKeyHints), control: keyRow });
  keyField.append(keyFailed);
  page.append(keyField);

  /* Whether the model thinks before it answers; under the choice what the
     one chosen brings and costs. */
  const thinking = select(THINKING.map((value) => ({ value, label: text.thinkingModes[value] })), modelSettings.thinking);
  thinking.addEventListener("change", () => onChange({ ...modelSettings, thinking: thinking.value }));
  /* Whether it pays on a local model is said where one may be set up. */
  const thinkingHint = text.thinkingHints[modelSettings.thinking]
    + (modelSettings.thinking === "thorough" && modelSettings.way !== "online" ? ` ${text.thinkingLocal}` : "");
  const thinkingField = field({ label: text.thinking, hint: thinkingHint, control: thinking });
  /* What leaving it to the model may cost stands out, for a reader who only
     tries it (author 2026-12-19). */
  if (modelSettings.thinking === "model") thinkingField.append(element("p", "hint failed", text.thinkingCosts));
  page.append(thinkingField);

  /* Saying what answered saves half the support traffic: "nothing happens" and
     "the address is right but no model is loaded" look identical otherwise.
     The test uses whatever stands in the fields right now, not what was last
     saved — otherwise a corrected address tests the old one. */
  const test = element("button", null, text.testConnection);
  /* What it last said stands while it is about what is set: a fault from
     before a new key was given is not the new key's. */
  const testedNow = testedWith({ ...modelSettings, apiKey });
  const result = element("p", "hint test-said", testSaid.about === testedNow ? testSaid.words : "");
  testLine = result;
  test.addEventListener("click", async () => {
    /* An address just typed may name another server: its own key and model
       are asked with, never the last one's. */
    const set = withEndpoint(modelSettings, endpoint.value);
    const stored = serverOf(set.endpoint) === serverOf(modelSettings.endpoint) ? apiKey : await loadApiKey(set);
    const typedModel = model.value.trim();
    const asked = {
      endpoint: set.endpoint,
      apiKey: typed === null ? stored : typed,
      model: typedModel === modelSettings.model ? set.model : typedModel,
      thinking: set.thinking,
    };
    /* Said on the line standing now: the page may have been drawn anew
       while the model was asked. */
    const say = (words) => {
      testSaid = { words, about: testedWith(asked) };
      testLine.textContent = words;
    };
    say(text.testing);
    /* The line stands under the button, below the window's edge in a short
       window: the answer was given unseen. */
    testLine.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    try {
      const backend = createLlmBackend(asked, await modelFetch());
      const { chosen, thinks } = await backend.test();
      /* A model that thinks although asked not to may pass this short question
         and leave longer ones cut off: the choice that gives it room is named. */
      say(text.testOk(chosen, thinks, runsHere(asked.endpoint, chosen), asked.thinking === "model"));
    } catch (error) {
      /* The whole point of this button is to say what is wrong, so it says it
         the way the rest of the window would: in the reader's language, with
         what to do about it. */
      say(faultText(reader, faultOf(error)));
    }
  });
  const testRow = element("div", "field");
  testRow.append(test, result);
  page.append(testRow);
  /* On a phone, whether texts go to the model at this address at all: asked
     before the first one goes (phone-sheets.js) and changed here. */
  if (phone && modelHostOf(settings.endpoint)) {
    const host = modelHostOf(settings.endpoint);
    page.append(element("div", "section-gap"), field({
      label: text.modelConsentSetting,
      hint: text.modelConsentHint(host),
      control: switchFor(modelConsentFor(settings) === true, (on) => onChange({ ...settings, modelConsent: { host, allowed: on } })),
    }));
  }

  /* ---- the translations ---- */

  startPage("translation", text.groupTranslation);
  /* On Windows there is no translation on the device: the model is the only
     translator, and the group holds nothing but the hover's sign and the
     kept readings. A phone has Apple's translation, and nothing of what
     follows that belongs to a window, a keyboard or another program. */
  const onDevice = !onWindows();
  /* How many readings the title bar's chevrons step back through. */
  const kept = select(
    KEPT_READINGS.map((count) => ({ value: String(count), label: count ? text.keptLast(count) : text.optionOff })),
    String(settings.kept),
  );
  kept.classList.add("short");
  kept.addEventListener("change", () => onChange({ ...settings, kept: Number(kept.value) }));
  /* Apple's translation is not set up anywhere: it is part of the system and
     wants nothing but a language pack per pair, which is what this list is
     about. The group says that first, then which packs are there, then who
     translates by default and that the other steps in. */
  /* What the device can translate, and what it cannot yet. The three answers
     are different in kind and only one of them is actionable: a pair that is
     merely not downloaded can be fetched from here, while a pair the device
     does not know never will be. Both fall back to the model, so neither is
     fatal — this only says which is which. */
  const pairs = element("p", "hint");
  const pairsOf = JSON.stringify(settings.languages);
  const pairsRow = element("div", "field pairs");
  pairsRow.append(element("label", null, text.devicePairs), element("p", "hint", text.deviceIntro), pairs);
  if (onDevice) page.append(pairsRow);
  /* Who goes first, and that the other steps in. */
  const translator = select(
    TRANSLATORS.map((value) => ({ value, label: text.translatorModes[value] })),
    settings.translator,
  );
  translator.addEventListener("change", () => onChange({ ...settings, translator: translator.value }));
  const translatorField = field({ label: text.translator, hint: text.translatorHint, control: translator });
  if (settings.translator === "model" && !settings.endpoint) {
    translatorField.append(element("p", "hint", text.translatorNoModel));
  }
  /* Short mode asks the model first whatever the choice (run.js): said
     where the choice would make one think otherwise. */
  if (settings.translator === "device" && settings.endpoint) {
    translatorField.append(element("p", "hint", text.translatorShort));
  }
  if (onDevice) page.append(translatorField);
  /* Last (author 2026-11-11): the sign over a word, saying what it became —
     its places light up either way — and how many readings stay to step
     back to. A phone has no sign (author 2026-12-09). */
  if (!phone) page.append(field({
    label: text.glance,
    hint: text.glanceHint,
    control: switchFor(settings.glance, (on) => onChange({ ...settings, glance: on })),
  }));
  page.append(field({ label: text.kept, hint: text.keptHint, control: kept }));
  let fetchButton = null;
  let gaps = false;
  if (onDevice) {
    /* As last answered until the device answers again: the line and its
       button coming a moment later would move the page under the reader. */
    if (pairsSaid?.of === pairsOf) sayPairs(pairsSaid);
    else pairs.textContent = text.pairsChecking;
    showPairs();
  }

  /* Asked again when the reader comes back to this window — from System
     Settings, or from the system's own prompt — and only while something was
     missing or nothing answered: that is when the answer can have changed.
     Not on a timer. */
  const recheck = () => {
    if (!pairs.isConnected) return window.removeEventListener("focus", recheck);
    if (!gaps) return;
    device = null;
    showPairs();
  };
  if (onDevice) window.addEventListener("focus", recheck);

  /* What the device answered: the line, and the button that goes with it. */
  function sayPairs(said) {
    pairsSaid = { ...said, of: pairsOf };
    pairs.textContent = said.line;
    gaps = said.silent || said.downloadable.length > 0;
    fetchButton?.remove();
    fetchButton = null;
    if (said.silent) offerRecheck();
    else if (gaps) offerDownload(said.downloadable);
  }

  async function showPairs() {
    device = device || createTranslationBackend({ helperUrl: HELPER_URL }, await translationFetch());
    /* Not a bare running() check: a helper left over from an older build
       holds the port and answers in a shape this window no longer reads.
       Retiring it is part of finding out whether the device is there. */
    if (!(await ensureTranslationHelper(device))) {
      if (!pairs.isConnected) return;
      sayPairs({ line: device.tooOld?.() ? text.pairsOldSystem : text.pairsNoDevice, silent: true });
      return;
    }
    const name = (code) => displayName(code, reader) || code;
    const missing = { downloadable: [], unsupported: [] };
    /* A pair nothing is known about is no pair known to be there. */
    let unknown = false;
    for (const pair of neededPairs(settings.languages)) {
      const status = await device.pairStatus(pair.from, pair.to);
      unknown = unknown || !status;
      if (status === PAIR_INSTALLED || !status) continue;
      if (status === PAIR_DOWNLOADABLE) missing.downloadable.push(pair);
      else if (status === PAIR_UNSUPPORTED) missing.unsupported.push(pair);
    }
    /* The view is thrown away and rebuilt on every change, so an answer that
       arrives after that belongs to a window nobody is looking at. */
    if (!pairs.isConnected) return;
    const written = (entries) =>
      collapsePairs(settings.languages, entries)
        .map((e) => (e.language ? name(e.language) : text.pairArrow(name(e.from), name(e.to))))
        .join(", ");
    const lines = [];
    if (missing.downloadable.length) {
      lines.push(text.pairsDownloadable(written(missing.downloadable)));
      if (requested) lines.push(text.pairsOnTheirWay);
    } else {
      requested = false;
    }
    if (missing.unsupported.length) lines.push(text.pairsUnsupported(written(missing.unsupported)));
    sayPairs({ line: lines.length ? lines.join(" ") : unknown ? "" : text.pairsAllInstalled, downloadable: missing.downloadable });
  }

  /* Nothing answered: the reader asks again from here, which also starts
     the helper once more. */
  function offerRecheck() {
    const button = element("button", null, text.pairsRecheck);
    fetchButton = button;
    button.addEventListener("click", () => {
      button.remove();
      pairs.textContent = text.pairsChecking;
      device = null;
      showPairs();
    });
    pairsRow.append(button);
  }

  /* The system's own download prompt, asked for by the app. One request per
     language rather than per direction: fetching German → Russian installs
     Russian in every direction it takes part in.

     Where the prompt cannot be shown — during development the app is not a
     bundle and macOS gives it no window — the settings pane is opened
     instead, with the sentence that says what to look for there. */
  function offerDownload(downloadable) {
    /* Both ends of every gap, minus the reader's own language, which is the
       one the request is made from. A language already installed costs
       nothing to ask for — the prompt does not appear for it. */
    const wanted = [...new Set(downloadable.flatMap((pair) => [pair.from, pair.to]))]
      .filter((code) => code !== settings.languages[0]);
    const button = element("button", null, requested ? text.pairsFetchAgain : text.pairsFetch);
    fetchButton = button;
    button.addEventListener("click", () =>
      reportOn(button, async () => {
        const shown = await prepareLanguages(settings.languages[0], wanted, text.pairsPrompt);
        if (!shown) {
          await openLanguageSettings();
          throw new Error(text.pairsBySettings);
        }
        requested = true;
        /* Whatever was fetched, the answers from before are stale. */
        device = null;
        showPairs();
      }, text.pairsFetched));
    pairsRow.append(button);
  }

  /* ---- what gets shown ---- */

  /* Part of the translations' page, under a heading of its own. */
  page.append(element("h2", "group within", text.groupSections));

  /* The same answers a card is offered by, and for the terms one more for
     proofreading the reader's own language. */
  const showRow = (section, label, hint) => {
    const names = section === "terms" ? text.termModes : text.showModes;
    const node = select(
      (section === "verbs" ? VERB_MODES : SHOW_MODES)
        .map((mode) => ({ value: mode, label: names[mode] })),
      settings.show[section],
    );
    node.addEventListener("change", () =>
      onChange({ ...settings, show: { ...settings.show, [section]: node.value } }));
    page.append(field({ label, hint, control: node }));
  };
  showRow("terms", text.showTerms, text.showTermsHint);
  showRow("verbs", text.showVerbs, text.showVerbsHint);
  page.append(field({
    label: text.underline,
    control: switchFor(settings.underline, (on) => onChange({ ...settings, underline: on })),
  }));
  /* On a Mac the system's own engine comes first; Windows has none, and its
     stand-in is shown as what it is. */
  const engines = Object.entries(SEARCH_NAMES).map(([value, label]) => ({ value, label }));
  const searchChoices = onWindows() ? engines : [{ value: SYSTEM_SEARCH, label: text.searchSystem }, ...engines];
  const search = select(searchChoices,
    onWindows() && settings.search === SYSTEM_SEARCH ? WINDOWS_SEARCH : settings.search);
  search.classList.add("short");
  search.addEventListener("change", () => onChange({ ...settings, search: search.value }));
  page.append(field({ label: text.searchEngine, hint: text.searchHint, control: search }));
  /* Apple's dictionary, which stands in for an explanation where no model
     gives one (author 2026-11-12): what it does, and the way to the
     dictionaries — the Mac's Dictionary app, the phone's own sheet. Not on
     Windows, which has none. */
  if (onDevice) {
    const manage = element("button", null, text.dictionaryManage);
    manage.addEventListener("click", async () => (await appleDictionary())?.manage());
    /* Where the dictionaries are chosen is said before the button, in the
       same paragraph (author 2026-11-13). */
    page.append(field({ label: text.dictionaryHeading, lead: [text.dictionaryIntro, text.dictionaryManageHint].filter(Boolean).join(" "), control: manage }));
  }

  /* ---- the vocabulary ---- */

  const learn = (change) => onChange({ ...settings, learn: { ...settings.learn, ...change } });
  /* The vocabulary as a whole: which words leave the terms by themselves,
     and, set apart below it, the vocabulary out and in. */
  startPage("vocabulary", text.groupVocabulary);
  page.append(field({
    label: text.learnAutoHide,
    hint: text.learnAutoHideHint,
    control: switchFor(settings.learn.autoHide, (on) => learn({ autoHide: on })),
  }));
  /* The example sentences the model writes on a card made as it comes in,
     which the reader may do without (author 2026-12-06). */
  page.append(field({
    label: text.learnCardExamples,
    hint: text.learnCardExamplesHint,
    control: switchFor(settings.learn.cardExamples, (on) => learn({ cardExamples: on })),
  }));
  page.append(element("div", "section-gap"), exchangeFields({
    text, reader, exchange, phone,
    languages: learnedLanguages(settings, cardLanguages).filter((code) => cardLanguages.includes(code)),
    learning: learnedLanguages(settings).map((code) => ({ code, level: settings.levels[code] || DEFAULT_LEVEL })),
  }));

  /* What holds for every language first — words covered in a reading, the
     signs of cards due — then each learned language's own rules (author
     2026-11-17, as Anki's options per deck) under a row of the languages
     where there are two. On a computer the number stands in the menu bar;
     on a phone it stands on the app's symbol and a reminder can come each
     day (author 2026-11-18), each asking the system for leave as it is
     turned on. */
  startPage("learning", text.groupLearning);
  {
    page.append(field({
      label: text.learnGaps,
      hint: text.learnGapsHint,
      control: switchFor(settings.learn.gaps, (on) => learn({ gaps: on })),
    }));
    if (!phone) {
      page.append(field({
        label: text.learnTrayCount,
        hint: text.learnTrayCountHint,
        control: switchFor(settings.learn.trayCount, (on) => learn({ trayCount: on })),
      }));
    } else {
      /* The flag on learning's symbol always lights up (author
         2026-12-06): a gap between the covered words and the system's signs. */
      page.append(element("div", "section-gap"));
      /* Turned on only where the system lets it; else off again, and why. */
      const allowed = (key) => async (on) => {
        if (on && (await allowReminders()) === "denied") {
          notificationsRefused = true;
          learn({});
          return;
        }
        notificationsRefused = false;
        learn({ [key]: on });
      };
      const refused = () => (notificationsRefused ? element("p", "hint failed", text.learnNotificationsOff) : null);
      const badge = field({ label: text.learnBadge, control: switchFor(settings.learn.badge, allowed("badge")) });
      page.append(badge);
      const remind = field({ label: text.learnRemind, hint: text.learnRemindHint, control: switchFor(settings.learn.remind, allowed("remind")) });
      page.append(remind);
      const why = refused();
      if (why) page.append(why);
      /* The time in the reminder's own box, a line of its own under it,
         its name in ordinary type. */
      if (settings.learn.remind) {
        const at = element("input", "count");
        at.type = "time";
        at.value = settings.learn.remindAt;
        at.setAttribute("aria-label", text.learnRemindAt);
        at.addEventListener("change", () => {
          if (/^\d\d:\d\d$/.test(at.value)) learn({ remindAt: at.value });
          else at.value = settings.learn.remindAt;
        });
        const line = element("div", "remind-at");
        line.append(element("span", null, text.learnRemindAt), at);
        remind.append(line);
      }
    }
    page.append(learnRulesFields(settings, text, learn, cardLanguages, importedLanguages));
  }

  /* ---- the appearance ---- */

  /* On every system (author 2026-11-19): light or dark; on the phone the
     app's icon; on a computer the
     reading window's height, where the app's symbol stands and whether it
     starts at login. */
  startPage("window", text.groupWindow);
  const schemes = select(SCHEMES.map((value) => ({ value, label: text.schemes[value] })), settings.scheme);
  schemes.classList.add("short");
  schemes.addEventListener("change", () => onChange({ ...settings, scheme: schemes.value }));
  page.append(field({ label: text.scheme, control: schemes }));
  /* The phone's Home Screen icon; a computer lets an app change only its
     running one, so there is no choice there. */
  if (phone) page.append(field({ label: text.iconLook, control: iconLookChoice(settings, text, onChange) }));

  if (!phone) {
    page.append(field({
      label: text.fitWindow,
      hint: text.fitWindowHint,
      control: switchFor(settings.fitWindow, (on) => onChange({ ...settings, fitWindow: on })),
    }));
    /* On a Mac the menu bar, the Dock or both. On Windows the symbol in the
       notification area always stays, and the question is whether the open
       window also has a taskbar button — the Dock's counterpart, "both". */
    const iconChoices = onWindows() ? APP_ICONS.filter((value) => value !== "dock") : APP_ICONS;
    const icons = select(
      iconChoices.map((value) => ({ value, label: text.appIcons[value] })),
      iconChoices.includes(settings.appIcon) ? settings.appIcon : "both",
    );
    icons.classList.add("short");
    icons.addEventListener("change", () => onChange({ ...settings, appIcon: icons.value }));
    page.append(field({ label: text.appIcon, control: icons }));
    /* A Store copy has it too, through its package's startup task
       (login.rs). */
    page.append(loginField(text, atLogin));

    /* ---- the shortcuts ---- */

    startPage("shortcuts", text.groupShortcuts);
    page.append(element("p", "hint group-hint", text.shortcutsLead));

    /* One field per combination, what it does said under it like every other
       row's hint. What pressing it takes along depends on the permission below
       them, so the two that read a selection have a second line for when there
       is none. */
    /* In the menu's order and its sections — translating, cards, copying —
       with a little room between the sections. The screenshot's three need
       a permission of their own on the Mac, in a box under "Text from other programs". */
    const shortcuts = [];
    const sections = [
      [
        { key: "hotkey", label: text.hotkey, lead: text.hotkeyLead, selected: text.hotkeyLeadSelected },
        { key: "screenHotkey", label: text.screenHotkey, lead: text.screenHotkeyLead },
        { key: "freshHotkey", label: text.freshHotkey },
      ],
      [
        { key: "cardHotkey", label: text.cardHotkey, lead: text.cardHotkeyLead, selected: text.cardHotkeyLeadSelected },
        { key: "screenCardHotkey", label: text.screenCardHotkey, lead: text.screenCardHotkeyLead },
      ],
      [{ key: "screenCopyHotkey", label: text.screenCopyHotkey, lead: text.screenCopyHotkeyLead }],
    ];
    sections.forEach((section, index) => {
      if (index) page.append(element("div", "section-gap"));
      for (const one of section) {
        Object.assign(one, shortcutField(one, { settings, text, onChange }));
        shortcuts.push(one);
        page.append(one.row);
      }
    });
    /* What becomes of the screenshots, said once under them. */
    page.append(element("p", "hint group-hint", text.screenPrivacy));

    /* Windows asks no permission for reading a selection, so there is nothing
       to explain and the shortcuts always take the selection along. */
    const leads = (direct) => {
      for (const one of shortcuts) if (one.selected) one.lead.textContent = direct ? one.selected : one.lead0;
    };

    /* ---- text from other programs ---- */

    /* What reads another program's text or writes into it, in a group of its
       own: on the Mac the system's permission first and, once it is granted,
       what it is used for; on Windows the same without anything to grant. */
    startPage("reading", text.groupReading, text.groupReadingEntry);
    const reading = readingFields({ settings, text, onChange });
    if (onWindows()) {
      leads(true);
      /* What becomes of what is read, said once under it: nothing asks a
         permission there to say it. */
      page.append(...reading, element("p", "hint group-hint", text.readingPrivacy));
    } else {
      /* The two permissions first, one after the other, and then what the
         first is used for. */
      const [box, ...uses] = permissionFields({ settings, text, onChange, onDirect: leads, reading, permission, actions: permissionActions });
      page.append(box, screenPermissionBox(text, screenPermission), ...uses);
    }

    /* Asked the first time this view is built, and the fields written again
       once the answers are in — a field would otherwise show a key by its
       American name until something else happened to redraw it. */
    if (!keyboard.layout) {
      Promise.all([keyLabels(), takenShortcuts()]).then(([layout, taken]) => {
        if (!layout) return;
        keyboard = { layout, taken: taken || [] };
        if (view.isConnected) for (const one of shortcuts) one.refresh();
      });
    }
  }

  /* A phone reads another app's text from what was copied or shared, and
     what it asks for is that iOS stops asking at every paste; and from a
     selection anywhere, once Triglosa is the phone's translation app (the
     translation sheet), which only the system's settings can make it. */
  if (phone) {
    startPage("reading", text.groupReading, text.groupReadingEntry);
    const defaults = element("button", null, text.pasteOpen);
    defaults.addEventListener("click", openPhoneSettings);
    page.append(field({ label: text.translateDefaultSetting, lead: text.translateDefaultHint, control: defaults }));
    const open = element("button", null, text.pasteOpen);
    open.addEventListener("click", openPhoneSettings);
    page.append(field({ label: text.pasteSetting, lead: text.pasteHint, control: open }));
  }

  /* ---- Anki ---- */

  /* A card is offered for every foreign word, with no setting (author
     2026-11-28): what is left to decide is where it goes besides — Anki,
     the page named for it, over syncing (author 2026-12-03). */
  startPage("cards", text.groupCards);
  page.append(element("p", "hint group-hint", `${text.ankiLead} ${text.ankiNeeds(ANKICONNECT_CODE)}`));
  /* Bringing Anki's cards in is the vocabulary's import, a page away
     (a reader moving from Anki looked for it here first). */
  {
    const elsewhere = element("p", "hint group-hint");
    elsewhere.append(...text.ankiImport((word) => {
      const link = element("button", "text-link", word);
      link.type = "button";
      link.addEventListener("click", () => showPage("vocabulary"));
      return link;
    }));
    page.append(elsewhere);
  }
  page.append(ankiFields(settings, text, onChange));

  /* ---- syncing ---- */

  /* What syncing does, then what it shares and what keeps it reliable
     where the files meet, each a list in a fold of its own, shut until opened (author 2026-11-25:
     short, what is not shared not named), then the switch; on a Mac where the files meet — iCloud Drive or a folder of the
     reader's — on Windows the folder alone, on the iPhone iCloud Drive
     alone; and what the last sync found, with a way to sync at once. */
  startPage("sync", text.groupSync);
  {
    const sync = (change) => onChange({ ...settings, sync: { ...settings.sync, ...change } });
    /* Through a folder of the reader's the tips are about that folder and
       its service, not about iCloud: always on Windows, on a Mac where it
       is chosen. */
    const ownFolder = !phone && (onWindows() || settings.sync.place === "folder");
    /* A fold stays as the reader left it past the redraw every change
       causes, while this window stands. */
    const fold = (name, title, lines, after) => {
      const box = element("details", "setup-help sync-fold");
      box.dataset.fold = name;
      box.open = syncFoldsOpen.has(name);
      box.addEventListener("toggle", () => {
        if (box.open) syncFoldsOpen.add(name);
        else syncFoldsOpen.delete(name);
      });
      const list = element("ul", "sync-list");
      list.append(...lines.map((one) => element("li", null, one)));
      box.append(element("summary", null, title), list);
      if (after) box.append(element("p", "hint", after));
      return box;
    };
    page.append(
      element("p", "hint group-hint", text.syncIntro),
      fold("shared", text.syncWhat, text.syncShared),
      ownFolder
        ? fold("tips", text.syncTipsHead, text.syncFolderTips, text.syncFolderTimes)
        : fold("tips", text.syncTipsHead, text.syncTips, text.syncTimes),
    );
    page.append(element("div", "section-gap"), field({ label: text.syncOn, control: switchFor(settings.sync.on, (on) => sync({ on })) }));
    if (settings.sync.on) {
      if (!phone && !onWindows()) {
        const place = select(SYNC_PLACES.map((value) => ({ value, label: text.syncPlaces[value] })), settings.sync.place);
        place.addEventListener("change", () => sync({ place: place.value }));
        page.append(field({ label: text.syncPlace, hint: text.syncPlaceHints[settings.sync.place], control: place }));
      }
      if (ownFolder) {
        const choose = element("button", null, text.syncFolderChoose);
        choose.addEventListener("click", async () => {
          const folder = await chooseSyncFolder().catch(() => "");
          if (folder) sync({ folder });
        });
        page.append(field({
          label: text.syncFolder,
          lead: settings.sync.folder || text.syncFolderNone,
          hint: onWindows() ? text.syncPlaceHints.folder : "",
          control: choose,
        }));
      }
      const now = element("button", null, text.syncNow);
      now.addEventListener("click", () => reportOn(now, syncNow, text.syncNowDone));
      const status = field({ label: text.syncStatus, lead: text.syncPending, control: now });
      let shown = [status.querySelector(".hint")];
      sayStatus = (state) => {
        const lines = syncStatusLines(text, reader, state).map(({ line, failed }) => element("p", failed ? "hint failed" : "hint", line));
        /* The same mark as the page's entry in the list, on the line that
           says what is wrong: shown together or not at all. */
        if (attention) lines.find((line) => line.classList.contains("failed"))?.prepend(warningMark(text));
        shown[0].before(...lines);
        for (const line of shown) line.remove();
        shown = lines;
      };
      sayStatus(synced);
      page.append(status);
    }
  }

  startPage("about", text.groupAbout);
  /* The anonymous count, asked in the first steps and changed here, under
     the help. Only a computer counts (stats.js). */
  const [versionRow, project, help, ...aboutRest] = aboutFields(text, { settings, apiKey, findUpdate, storeCopy });
  page.append(versionRow, project, help);
  if (!phone) {
    const stats = field({
      label: text.statsSetting,
      hint: `${text.statsHint} `,
      control: switchFor(settings.stats === true, (on) => onChange({ ...settings, stats: on })),
    });
    /* The same heart as the rating's box, and a sentence of its own in
       ordinary ink saying why a yes helps: both ask a favour of the reader. */
    stats.classList.add("about-stats");
    const statsTitle = stats.querySelector("label");
    statsTitle.prepend(icon("heart"));
    statsTitle.after(element("p", "about-links", text.statsWhy));
    stats.querySelector(".hint").append(...text.statsPrivacy((word) => textLink(word, PRIVACY_URL)));
    page.append(stats);
  }
  page.append(...aboutRest);

  showPage(pageShown);
  shownPage = showPage;
  shownView = {
    place: placeOnPhone,
    synced: (state) => {
      if ((!!settings.sync.on && syncNeedsAttention(state)) !== attention) return false;
      sayStatus?.(state);
      return true;
    },
  };
  placeOnPhone();
  return view;
}

/* What a sync found, said in the view that stands: only its own lines
   change, every minute, and the page is not drawn anew under the reader.
   Answers false where the list's mark comes or goes, which takes a
   drawing. */
export const showSynced = (state) => !!shownView?.synced(state);

/* The warning triangle, in the colour of a failure, named for a screen
   reader. */
function warningMark(text) {
  const mark = icon("warning");
  mark.classList.add("warning-mark");
  mark.removeAttribute("aria-hidden");
  mark.setAttribute("role", "img");
  mark.setAttribute("aria-label", text.syncAttention);
  return mark;
}

/* The syncing page's folds that stand open, in this window only. */
const syncFoldsOpen = new Set();

/* The symbol beside each page's name in the list. */
const PAGE_ICONS = {
  languages: "languages",
  model: "improve",
  translation: "reading",
  window: "window",
  shortcuts: "keyboard",
  reading: "insert",
  cards: "anki",
  vocabulary: "vocabulary",
  learning: "learn",
  sync: "sync",
  about: "about",
};

/* What the last sync found, a line each: when it last synced — or what
   went wrong — then the other devices with the last change each made, and
   what keeps the sync from being whole (iCloud full, a newer version). */
function syncStatusLines(text, reader, synced) {
  if (!synced.at) return [{ line: text.syncPending }];
  if (!synced.ok) {
    const fault = text.syncFaults[synced.fault] || text.syncFaults.unknown;
    return [{ line: typeof fault === "function" ? fault(synced.detail || "") : fault, failed: true }];
  }
  const when = (at) => {
    const moment = new Date(at);
    return text.syncWhen({
      today: moment.toDateString() === new Date().toDateString(),
      time: moment.toLocaleTimeString(reader, { hour: "2-digit", minute: "2-digit" }),
      date: moment.toLocaleDateString(reader, { day: "numeric", month: "long" }),
    });
  };
  const others = (synced.others || []).map((one) => text.syncDevice(text.syncDevices[one.system] || one.system, when(one.written)));
  return [
    { line: text.syncLast(when(synced.at)) },
    { line: others.length ? text.syncOthers(others.join("; ")) : text.syncAlone },
    ...(synced.warning && text.syncWarnings[synced.warning] ? [{ line: text.syncWarnings[synced.warning], failed: true }] : []),
  ];
}

/* The page on show, kept past a redraw — every change rebuilds the view —
   and past closing the window, so the settings open where they were left.
   Kept in the window's own storage: it is a convenience, not a setting,
   and nothing breaks where that storage is refused. */
const PAGE_KEY = "triglosa.settingsPage";
let pageShown = recalled();
let shownPage = null;

function recalled() {
  try {
    return globalThis.localStorage?.getItem(PAGE_KEY) || "";
  } catch {
    return "";
  }
}

function remember(key) {
  try {
    globalThis.localStorage?.setItem(PAGE_KEY, key);
  } catch {
    /* Opened at the first page next time; nothing else is lost. */
  }
}

/* A page asked for from outside the view: the update entry in the menu bar,
   a card's "choose a deck". Shown at once where the view stands, and the
   one the next drawing opens on. */
export function openPage(key) {
  pageShown = key;
  onList = false;
  if (shownPage) shownPage(key);
  shownView?.place();
}

/* On a phone: whether the list of pages is on screen rather than a page,
   kept past the redraw every change causes. The settings open on the list. */
let onList = true;
let shownView = null;

export function backToList() {
  onList = true;
  shownView?.place();
}

export function onPageList() {
  return onList;
}

/* One combination's field. What is written down is the physical key rather
   than the character on it, so the combination survives a change of keyboard
   layout — see hotkey.js. Every change here is registered straight away; the
   window says so when the shell would not take it. */
function shortcutField({ key, label, lead }, { settings, text, onChange }) {
  const input = textInput("", text.hotkeyEmpty);
  input.readOnly = true;
  const shown = () => hotkeyLabel(settings[key], keyboard.layout);
  input.value = shown();
  const conflict = element("p", "hint");

  /* The shortcuts have to be let go of while one is being recorded. They are
     held system-wide, which means they are caught before this window ever
     sees the key — pressing the combination that is already set did nothing
     at all, and looked like a field that refuses certain keys. */
  let recorded = false;
  /* Nothing is accepted until the shell has actually let go. Started and not
     waited for, the first press after a click could still be swallowed by the
     combination this field is trying to replace. */
  let released = null;
  input.addEventListener("focus", () => {
    recorded = false;
    input.value = "";
    input.placeholder = text.hotkeyRecording;
    conflict.textContent = "";
    released = registerShortcuts({});
  });
  input.addEventListener("blur", () => {
    input.value = shown();
    input.placeholder = text.hotkeyEmpty;
    /* Only where nothing was recorded: a new combination is registered by
       the window itself, and taking the old ones back first would be a
       moment of holding the wrong one. */
    if (!recorded) registerShortcuts(settings);
  });
  input.addEventListener("keydown", async (event) => {
    /* Every key press while this field has focus belongs to the recording,
       including the ones the window would otherwise act on. */
    event.preventDefault();
    const pressed = hotkeyFrom(event, keyboard.layout);
    if (!pressed) return;
    await released;

    /* A combination somebody else holds is refused rather than stored. Taken
       globally, ⌘C would stop the reader copying in every program they own,
       and nothing about that failure would point back at this window. One of
       this app's own other two is refused as well: the shell would hold only
       one of them. */
    const taken = shortcutTaken(pressed, keyboard.taken);
    const mine = HOTKEYS.find((other) =>
      other !== key && settings[other] && settings[other].accelerator === pressed.accelerator);
    if (taken || mine) {
      input.value = hotkeyLabel(pressed, keyboard.layout);
      conflict.textContent = mine ? text.hotkeyTakenHere(HOTKEY_NAMES(text)[mine])
        : taken === "system" ? text.hotkeyTakenSystem : text.hotkeyTakenEverywhere;
      return;
    }
    recorded = true;
    input.blur();
    onChange({ ...settings, [key]: pressed });
  });
  const line = element("div", "with-presets");
  line.append(input);
  if (settings[key]) {
    const clear = element("button", null, text.hotkeyClear);
    clear.addEventListener("click", () => onChange({ ...settings, [key]: null }));
    line.append(clear);
  }
  const row = field({ label, hint: lead, control: line });
  row.append(conflict);
  const refresh = () => {
    if (row.ownerDocument.activeElement !== input) input.value = shown();
  };
  return { row, lead0: lead, lead: row.querySelector(".hint"), refresh };
}

const HOTKEY_NAMES = (text) => Object.fromEntries(HOTKEYS.map((key) => [key, text[key]]));

/* What the device last said of the language packs, and for which
   languages (`of`), kept past a redraw. */
let pairsSaid = null;

/* What an update check found, kept past a redraw: every change in this window
   rebuilds the view, and the answer would otherwise vanish with it. */
let update = null;

const latestVersion = async () => checkForUpdate(await appVersion(), await appFetch());

/* Which version this is, whether there is a newer one, and the way to the
   project. The group the menu bar's update entry opens this window at — see
   showAbout in settings-window.js. */
function aboutFields(text, { settings, apiKey, findUpdate, storeCopy }) {
  /* The release notes are always a click away, not only behind a newer
     version found. */
  const version = element("p", "hint standalone");
  const notes = textLink(text.aboutNotes, RELEASES_URL);
  version.append(notes);
  appVersion().then((value) => { if (value) version.replaceChildren(text.aboutVersion(value), " · ", notes); });

  const result = element("p", "hint");
  const check = element("button", null, text.updatesCheck);
  check.className = "update-check";
  /* Installing is offered only inside the app, and the way to the download
     page stays behind what was found: a release made before the app could
     install itself has nothing to install from, and a reader may prefer the
     page anyway. */
  const install = element("button", null, text.updatesInstall);
  install.className = "update-check";
  const installed = () => {
    if (update.installing) return update.percent == null ? text.updatesInstalling : text.updatesLoading(update.percent);
    const fault = update.installFault;
    if (!fault) return text.updatesFound(update.version);
    if (fault.kind === "none") return text.updatesInstallNone;
    if (fault.kind === "unreachable") return text.updatesInstallUnreachable;
    return text.updatesInstallFailed(fault.detail);
  };
  const show = () => {
    install.remove();
    if (!update) return void (result.textContent = "");
    if (update.failed) return void (result.textContent = text.updatesFailed(update.status));
    if (!update.newer) return void (result.textContent = text.updatesNone);
    result.replaceChildren(installed(), " ", textLink(text.updatesDownload, update.url));
    if (insideApp() && update.installFault?.kind !== "none") {
      install.disabled = !!update.installing;
      buttons.append(install);
    }
  };
  install.addEventListener("click", async () => {
    Object.assign(update, { installing: true, percent: null, installFault: null });
    check.disabled = true;
    show();
    try {
      await installUpdate((percent) => {
        update.percent = percent === 100 ? null : percent;
        if (row.isConnected) show();
      });
    } catch (error) {
      Object.assign(update, { installing: false, installFault: error.fault || { kind: "failed", detail: "" } });
    }
    check.disabled = false;
    if (row.isConnected) show();
  });
  check.addEventListener("click", async () => {
    check.disabled = true;
    result.textContent = text.updatesChecking;
    try {
      update = await findUpdate();
    } catch (error) {
      /* The number where GitHub answered with one; "Failed to fetch"
         explains nothing, so a request that never arrived gets no bracket. */
      update = { failed: true, status: error?.status || 0 };
    }
    check.disabled = false;
    if (row.isConnected) show();
  });
  const buttons = element("div", "with-presets");
  buttons.append(check);
  const row = element("div", "field about-version");
  /* A phone's app is put there from a computer; there is nothing to check
     for or to install from here. */
  if (onPhone()) row.append(version);
  else {
    const hint = element("p", "hint", text.updatesHint);
    row.append(version, buttons, result, hint);
    /* The Store brings a Store copy's updates. */
    storeCopy().then((yes) => { if (yes) [buttons, result, hint].forEach((node) => node.remove()); });
  }
  show();

  /* The way to the project, then a box named help and one named feedback:
     each a sentence with its link in it — links in a row would read as
     things to do, and none of them is a setting. */
  const sentence = (words, url, second) => {
    const node = element("p", "about-links");
    node.append(...words((word) => textLink(word, url), (word) => textLink(word, second)));
    return node;
  };
  /* Where else the app runs, before the way to the project. */
  const elsewhere = element("p", "about-links about-elsewhere");
  elsewhere.append(...text.aboutElsewhere(currentSystem(), (word) => textLink(word, INSTALL_URL)));
  const project = element("div", "field");
  project.append(elsewhere, sentence(text.aboutProject, PROJECT_URL));

  /* The first steps again, for whoever said not to show them at a start,
     and the README for anything they leave open. */
  const again = element("button", "welcome-again", text.welcome.open);
  again.addEventListener("click", () => (onPhone()
    ? import("./phone-sheets.js").then((sheets) => sheets.openWelcomeSheet())
    : openLearn(":steps")));
  const steps = element("div", "with-presets");
  steps.append(again);
  const help = element("div", "field about-help");
  help.append(element("label", null, text.groupHelp), steps, sentence(text.aboutHelp, HELP_URL));

  /* What a problem report needs, copied for the reader to paste — nothing is
     sent from here. Under the sentence that leads to the issues. */
  const diagnostics = element("button", null, text.diagnosticsCopy);
  diagnostics.addEventListener("click", () => reportOn(diagnostics, async () => copyText(diagnosticsText({
    version: await appVersion(),
    report: await systemReport(),
    settings,
    keySet: !!apiKey,
    permission: onWindows() || onPhone() ? false : await accessibilityGranted(),
    system: currentSystem(),
  })), text.copied));
  const diagnosticsRow = element("div", "with-presets diagnostics");
  diagnosticsRow.append(diagnostics);
  const feedback = element("div", "field about-feedback");
  const feedbackTitle = element("label", null, text.groupFeedback);
  feedbackTitle.prepend(icon("heart"));
  feedback.append(feedbackTitle, sentence(text.aboutIssues, ISSUES_URL, MAIL_URL), diagnosticsRow, element("p", "hint", text.diagnosticsHint));

  /* A rating in the store the app came from, above the feedback: on a phone,
     and on Windows once the copy is known to be the Store's. A box of its
     own with a heart, but no note that comes by itself. */
  const rate = element("div", "field about-rate");
  const rateNow = element("button", null, text.rateNow);
  const store = onPhone() ? "ios" : "windows";
  rateNow.addEventListener("click", () => openUrl(RATE_URLS[store]));
  const rateButtons = element("div", "with-presets");
  rateButtons.append(rateNow);
  const rateTitle = element("label", null, text.groupRate);
  rateTitle.prepend(icon("heart"));
  rate.append(rateTitle, element("p", "about-links", text.aboutRate(store)), rateButtons);
  rate.hidden = !onPhone();
  if (onWindows()) storeCopy().then((yes) => { rate.hidden = !yes; });

  return [row, project, help, rate, feedback];
}

/* A link inside a sentence, opened in the browser rather than in this
   window. */
function textLink(word, url) {
  const link = element("a", "text-link", word);
  link.href = url;
  link.addEventListener("click", (event) => {
    event.preventDefault();
    openUrl(url);
  });
  return link;
}

/* A setting with two answers: a switch beside its name, which turns it too
   (field() ties the two together). */
/* What Anki reports about itself, asked once for the whole session rather
   than once per drawing: every change in this window redraws the view, and a
   deck list that is fetched again each time would flicker and could not hold
   a list open. Null means nobody has asked yet. */
let anki = null;

/* Anki, and the three questions it makes necessary — which deck, which note
   type, and which field of it takes which of the three lines.

   Nothing is asked until the reader switches the export on. Off, this is one
   line and one list: most readers have no Anki, and a card can be copied out
   without it. */
function ankiFields(settings, text, onChange) {
  const box = element("div", "anki");
  const ankiSettings = settings.cards.anki;
  const saveAnki = (next) =>
    onChange({ ...settings, cards: { ...settings.cards, anki: { ...ankiSettings, ...next } } });

  box.append(field({
    label: text.ankiEnabled,
    control: switchFor(ankiSettings.enabled, (on) => saveAnki({ enabled: on })),
  }));
  if (!ankiSettings.enabled) return box;

  /* One deck, note type and mapping per language a card is offered for —
     the questions below answer them for the language chosen in the row.
     The row ends in a plus that adds one more language. A language that just joined the row is the one shown;
     otherwise the first still without a deck, so the settings open on what
     is missing. */
  const targets = ankiTargets(settings);
  const joined = seenTargets && targets.find((code) => !seenTargets.includes(code));
  if (joined) {
    targetShown = joined;
    /* Added from a card, the language's questions may be far down the
       window; they are what the reader came for. */
    setTimeout(() => box.scrollIntoView?.({ block: "start", behavior: "smooth" }), 0);
  } else if (!targets.includes(targetShown)) {
    targetShown = targets.find((code) => !ankiConfigured(settings, code)) || targets[0] || "";
  }
  seenTargets = targets;
  const key = targetShown;
  const config = ankiTarget(settings, key);
  const save = (next) => saveAnki({ decks: { ...ankiSettings.decks, [key]: { ...config, ...next } } });
  /* Which languages a field named after one is looked for: the reader's and
     this one. */
  const named = [settings.languages[0], key];

  const body = element("div", "anki-body");
  box.append(body);

  /* A phone's Anki is asked another way and answers the same questions. */
  const phone = onPhone();
  const backend = phone ? createAnkiMobile() : createAnkiBackend();

  const ask = async () => {
    const answering = await backend.answering();
    anki = {
      answering,
      decks: answering ? await backend.decks() : [],
      noteTypes: answering ? await backend.noteTypes() : [],
      /* Which note types the chosen deck is already built out of — the answer
         to the one question nobody has off the top of their head. Asked of
         the deck that is set now; choosing another asks again. */
      forDeck: config.deck,
      used: answering && config.deck ? await backend.noteTypesIn(config.deck) : [],
    };
    if (body.isConnected) draw();
  };

  /* What a fetch from AnkiMobile came to, said under the lists once they
     are drawn again: back from Anki with nothing new would otherwise look
     like nothing having changed. */
  let told = "";
  const fetched = (came) => ({ absent: text.ankiAbsent, left: text.ankiLeft })[came] || "";
  const startAnki = async () => {
    told = fetched(await backend.start());
    anki = null;
    draw();
  };

  const toldLine = () => (told ? [element("p", "hint failed", told)] : []);

  function draw() {
    body.replaceChildren();
    if (!anki) {
      body.append(element("p", "hint", text.ankiSearching));
      ask();
      return;
    }
    if (!anki.answering) {
      body.append(element("p", "hint", text.ankiMissing));
      const buttons = element("div", "with-presets");
      const start = element("button", null, text.ankiLaunch);
      start.addEventListener("click", async () => {
        start.disabled = true;
        start.textContent = text.ankiStarting;
        await startAnki();
      });
      const again = element("button", null, text.ankiRecheck);
      again.addEventListener("click", () => { anki = null; draw(); });
      buttons.append(start);
      /* A phone has nothing to look for again: its lists are fetched. */
      if (!phone) buttons.append(again);
      body.append(buttons, ...toldLine());
      return;
    }
    /* Syncing is one answer for every deck, so where the row of languages
       stands it stands above that row and not among one language's
       questions. AnkiMobile syncs by itself. */
    const sync = phone ? null : field({
      label: text.ankiSync,
      hint: text.ankiSyncHint,
      control: switchFor(ankiSettings.sync, (on) => saveAnki({ sync: on })),
    });
    /* Another language's questions are other questions, asked anew. */
    const reopen = () => box.replaceWith(ankiFields(settings, text, onChange));
    /* What follows the row is asked per language, which the line over it
       says, set apart from the switches above that hold for every deck. */
    if (sync) body.append(sync);
    body.append(element("h2", "group within", text.ankiPerLanguage),
      targetChoice(targets, { settings, text, reopen, onChange, saveAnki }));
    if (!key) return;
    /* Another deck is asked its note type anew, and the fields with it: a
       deck per language is often a note type per language, and one carried
       over would put the word into the last language's field. */
    const saveDeck = (next) => (next.deck === config.deck ? save(next)
      : save({ ...next, noteType: "", fields: { term: "", meaning: "", note: "" } }));
    body.append(deckField(anki.decks, config, text, saveDeck, draw, phone));
    /* The lists are as Anki had them when they were fetched; fetching them
       again is one trip there, offered last, under everything it fills. */
    const refresh = () => {
      if (!phone) return [];
      const again = element("button", null, text.ankiRecheck);
      again.addEventListener("click", async () => {
        again.disabled = true;
        await startAnki();
      });
      const buttons = element("div", "with-presets");
      buttons.append(again);
      /* A field without a label: the line under the button in a button's
         grey, and what the last fetch came to under that. */
      const holder = element("div", "field");
      holder.append(buttons, element("p", "hint", text.ankiRecheckHint), ...toldLine());
      return [holder];
    };
    /* A deck was chosen since this was last asked, and what the deck is built
       out of is the answer to the next question. */
    if (anki.forDeck !== config.deck) {
      anki = null;
      ask();
      body.append(element("p", "hint", text.ankiSearching));
      return;
    }
    /* The note type is a question about a deck, asked once there is one. */
    if (config.deck) body.append(noteTypeField(anki, config, named, text, save, backend));
    if (config.deck && config.noteType) body.append(mappingField(config, named, text, save, backend));
    body.append(...refresh());
  }

  draw();
  return box;
}

/* Which learned language's rules the vocabulary page shows. Not a
   setting: it lasts as long as this window does. */
let rulesShown = "";

/* On a phone, whether the system refused the last reminder turned on:
   said under the switches until one is turned on. */
let notificationsRefused = false;

/* A whole number typed in, kept once it is one: anything else is put back
   to what was there. */
function countInput(value, onCount) {
  const node = numberInput(value);
  node.addEventListener("change", () => {
    const typed = Number(node.value);
    if (node.value.trim() !== "" && Number.isInteger(typed) && typed >= 0 && typed <= 9999) onCount(typed);
    else node.value = String(value);
  });
  return node;
}

/* The learned languages in the order both rows show them: the reader's
   list first, then any other a card is kept in — the reader's own too,
   where it was learned before it became theirs. */
function learnedLanguages(settings, cardLanguages = []) {
  const listed = [...settings.languages.slice(1), ...(settings.moreLanguages || [])];
  return [...listed, ...cardLanguages.filter((code) => !listed.includes(code))];
}

/* What becomes of the cards kept where the first language changes, under
   its choice, only where there are cards: they stay as they were written,
   and where some are written in another language than the present one,
   how many and in which (author 2026-11-28). */
export function cardsHint(settings, cardsWritten = {}, text) {
  const reader = settings.languages[0];
  const others = Object.entries(cardsWritten).filter(([code, count]) => code !== reader && count > 0)
    .sort((a, b) => b[1] - a[1]);
  if (!others.length) return Object.values(cardsWritten).some((count) => count > 0) ? text.firstLanguageKeeps : "";
  const names = others.map(([code]) => languageLabel(code, reader) || code);
  const written = new Intl.ListFormat(reader, { type: "conjunction" }).format(names);
  const count = others.reduce((sum, [, one]) => sum + one, 0);
  return text.firstLanguageCards(count, written, languageLabel(reader, reader) || reader);
}

/* Each learned language's rules for its reviews, under a row of the
   languages where there are two or more — drawn as the Anki decks'. A
   language with cards kept joins them, in the list or not. */
function learnRulesFields(settings, text, learn, cardLanguages = [], importedLanguages = []) {
  const codes = learnedLanguages(settings, cardLanguages);
  if (!codes.includes(rulesShown)) rulesShown = codes[0] || "";
  const code = rulesShown;
  const rules = learnRules(settings, code);
  const save = (change) => learn({ languages: { ...settings.learn.languages, [code]: { ...LEARN_RULES, ...rules, ...change } } });
  const holder = element("div", "learn-rules");
  if (codes.length > 1) {
    const choices = codes.map((one) => ({ value: one, label: languageLabel(one, settings.languages[0]) }));
    const row = choiceRow(choices, code, text.ankiTargetChoice, (one) => {
      rulesShown = one;
      holder.replaceWith(learnRulesFields(settings, text, learn, cardLanguages, importedLanguages));
    });
    holder.append(element("h2", "group within", text.learnPerLanguage), row);
  }
  const own = languageLabel(settings.languages[0], settings.languages[0]);
  const learned = code ? languageLabel(code, settings.languages[0]) : text.foreignLanguage;
  const way = select(directionChoices(text, learned, own, { off: true }), rules.direction);
  way.addEventListener("change", () => save({ direction: way.value }));
  holder.append(field({ label: text.learnDirection, hint: text.learnDirectionHint, control: way }));
  holder.append(field({ label: text.learnNewPerDay, hint: text.learnNewPerDayHint,
    control: countInput(rules.newPerDay, (count) => save({ newPerDay: count })) }));
  /* Only where the language holds imported words, which a large deck
     would otherwise put before every word met in a reading (author
     2026-12-18). */
  if (importedLanguages.includes(code)) {
    holder.append(field({ label: text.learnOwnFirst, hint: text.learnOwnFirstHint,
      control: switchFor(rules.ownFirst, (on) => save({ ownFirst: on })) }));
  }
  const reviews = field({ label: text.learnReviewsPerDay, hint: text.learnReviewsPerDayHint,
    control: countInput(rules.reviewsPerDay, (count) => save({ reviewsPerDay: count })) });
  /* As Anki warns: a day's reviews below ten times its new cards pile up.
     Nothing asked at all (0) is deliberate and warned of by nothing. */
  if (rules.reviewsPerDay > 0 && rules.reviewsPerDay < rules.newPerDay * 10) reviews.append(element("p", "hint failed", text.learnReviewsTooFew));
  holder.append(reviews);
  return holder;
}

/* Which language's deck the settings show, among ankiTargets, and the
   languages the row held when it was last drawn. Not settings, like the one
   below: they last as long as this window does. */
let targetShown = "";
let seenTargets = null;

/* The languages a card goes to Anki from, one button each, the one shown
   pressed. Choosing one draws its questions in place. A language the reader
   added — none of their own — carries a cross while it is shown, which
   takes it and its deck away again; the row ends in a plus offering the
   rest, listed as everywhere else. */
function targetChoice(targets, { settings, text, reopen, onChange, saveAnki }) {
  const row = element("div", "anki-targets");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", text.ankiTargetChoice);
  const reader = settings.languages[0];
  const choices = targets.map((code) => {
    const one = element("button", null, languageLabel(code, reader));
    one.type = "button";
    one.dataset.target = code;
    const shown = code === targetShown;
    one.setAttribute("aria-pressed", String(shown));
    const added = !settings.languages.includes(code) && !(settings.moreLanguages || []).includes(code);
    if (added && shown) {
      const remove = element("span", "remove");
      remove.setAttribute("role", "button");
      remove.setAttribute("aria-label", text.ankiRemoveLanguage);
      remove.append(icon("close"));
      one.append(remove);
    }
    one.addEventListener("click", (event) => {
      if (event.target.closest(".remove")) {
        const decks = { ...settings.cards.anki.decks };
        delete decks[code];
        saveAnki({ decks });
        return;
      }
      if (shown) return;
      targetShown = code;
      typingDeck = false;
      reopen();
    });
    return one;
  });
  const add = element("span", "anki-add");
  add.append(icon("add"));
  const groups = languageGroups({ reader, taken: [reader, ...targets] });
  const list = languageList(groups, { reader, text });
  /* Nothing chosen until a language is, and nothing in the list says so:
     chosen, the first language could never be the one changed to. */
  list.selectedIndex = -1;
  list.setAttribute("aria-label", text.ankiAddLanguage);
  list.addEventListener("change", () => {
    if (list.value) onChange(withAnkiTarget(settings, list.value));
  });
  add.append(list);
  return joinedLines(row, choices, add);
}

/* Whether the reader is typing a deck name rather than picking one. Not a
   setting: a half-typed name is not a deck, and a settings file has no use
   for the difference. It lasts as long as this window does. */
let typingDeck = false;

/* Any deck Anki reports, and a name that is not among them. A deck is created
   on first use, which saves a detour and takes nothing away — a note type
   never is, because that would reach into somebody's own card templates. */
function deckField(decks, config, text, save, redraw, listed = false) {
  const row = element("div", "with-presets");

  /* A name Anki does not know is a name being typed, whether the reader
     started typing it this minute or set it in an older version. Not where
     only a deck Anki has can be written to (`listed`). */
  if (!listed && (typingDeck || (config.deck && !decks.includes(config.deck)))) {
    const name = textInput(config.deck);
    /* Saved when the field is left, the way every other text field in this
       window is. */
    name.addEventListener("change", () => { typingDeck = false; save({ deck: name.value }); });
    row.append(name);
    const back = element("button", null, text.ankiDeckList);
    back.addEventListener("click", () => { typingDeck = false; save({ deck: "" }); });
    row.append(back);
    return field({ label: text.ankiDeck, hint: text.ankiDeckHint, control: row });
  }

  const list = select(
    [{ value: "", label: "—" }]
      .concat(decks.map((name) => ({ value: name, label: name })))
      .concat(listed ? [] : [{ value: NEW_DECK, label: text.ankiNewDeck }]),
    config.deck,
  );
  list.addEventListener("change", () => {
    if (list.value !== NEW_DECK) return save({ deck: list.value });
    /* Nothing to save yet — there is no name. The field simply becomes one
       to type in. */
    typingDeck = true;
    redraw();
  });
  row.append(list);
  return field({ label: text.ankiDeck, hint: text.ankiDeckHint, control: row });
}

/* A value no deck can have, standing for "let me type one". */
const NEW_DECK = "\u0000new";

/* The note type decides which fields a card has, so choosing one has to bring
   its fields with it — and the mapping underneath is guessed from them right
   away. The reader sees the guess and changes it where it is wrong, which is
   the whole reason it is three lists and not a hidden rule.

   This is also the one question about Anki nobody has an answer to off the
   top of their head. Anki has one: whichever type the
   cards already in the deck use. So the types that deck is built out of are
   marked with how many of them there are, they stand at the top of the list,
   and where nothing is set yet the commonest is set — pick a deck and this
   question is answered without being asked. Where the deck is empty Anki
   cannot know either: the first of Anki's own types is set, and the line
   underneath says where to look in Anki itself rather than pretending. There
   is no empty entry — a card filed into a deck needs a note type, and an
   empty one only stopped Anki from taking it. */
function noteTypeField(anki, config, named, text, save, backend) {
  const used = anki.used || [];
  const counted = new Map(used.map((entry) => [entry.noteType, entry.cards]));
  /* What the deck uses first, then everything else in Anki's own order. */
  const ordered = used.map((entry) => entry.noteType)
    .concat(anki.noteTypes.filter((name) => !counted.has(name)));

  const choose = async (noteType) => {
    const names = await backend.fieldsOf(noteType);
    save({ noteType, fields: guessFieldMap(names, named) });
  };

  const list = select(
    ordered.map((name) => ({
      value: name,
      label: counted.has(name) ? `${name} — ${text.ankiNoteTypeUsed(counted.get(name))}` : name,
    })),
    config.noteType,
  );
  list.addEventListener("change", () => choose(list.value));

  /* Under its name, as the deck's list above it stands. */
  const row = field({ label: text.ankiNoteType, hint: text.ankiNoteTypeHint, control: list, beside: false });
  row.append(element("p", "hint",
    used.length ? text.ankiNoteTypeFound(used[0].noteType) : text.ankiNoteTypeLook));
  /* Answered rather than asked. Only where nothing is set: a reader who
     chose another type on purpose does not get it taken away. */
  if (!config.noteType && ordered.length) choose(ordered[0]);
  return row;
}

/* Three lists, one per field of a card. */
function mappingField(config, [reader, code], text, save, backend) {
  /* The word's line is named by its language: the mapping belongs to that
     language's deck. The meaning's is not — a deck is not the reader's, and
     a reader who changes their first language keeps deck and mapping. */
  const learned = languageLabel(code, reader) || text.cardTerm;
  const roles = [
    ["term", learned],
    ["meaning", text.cardMeaning],
    ["note", text.ankiNoteField],
  ];

  const draw = (names) => {
    row.replaceChildren();
    for (const [role, label] of roles) {
      const line = element("div", "mapping-row");
      line.append(element("span", "name", label));
      const list = select(
        [{ value: "", label: text.ankiNoField }]
          .concat(names.map((name) => ({ value: name, label: name }))),
        config.fields[role],
      );
      list.addEventListener("change", () =>
        save({ fields: { ...config.fields, [role]: list.value } }));
      line.append(list);
      row.append(line);
    }
  };

  const row = element("div", "mapping");
  const note = element("p", "hint");

  /* The names belong to the note type and are asked for once per drawing.
     Until they arrive the lists cannot be built at all — there is nothing to
     choose from — so the row stands empty for that moment. */
  draw([config.fields.term, config.fields.meaning, config.fields.note].filter(Boolean));
  backend.fieldsOf(config.noteType).then((names) => {
    if (!row.isConnected || !names.length) return;
    draw(names);
    /* Said rather than done quietly. The word is written into the note type's
       first field where no role points at it, because Anki judges emptiness
       there — and a reader who never mapped a field called "ID" should not
       have to work out why it filled itself. */
    const first = names[0];
    const claimed = CARD_FIELDS.some((role) => config.fields[role] === first);
    note.textContent = claimed ? "" : text.ankiFirstField(first, learned);
  });
  const box = field({ label: text.ankiFields, hint: text.ankiFieldsHint, control: row });
  box.append(note);
  return box;
}

/* What macOS grants, as last heard (see `accessibilityAccess`). Every change
   in this window rebuilds the view, and what hangs on the answer would
   otherwise go and come back each time. */
let permissionAccess = NO_ACCESS;

/* The one permission this app can ask for, and does not need.

   The permission stands first: what it adds, that Triglosa uses it for
   those things only and where the code is that shows it — the system's own
   description sounds like a great deal more — and the buttons that grant it.
   Nothing else until macOS grants it. Then what it is used for, each with a
   switch or a field of its own: the selection read without copying and the
   translation inserted (`directSelection`, on unless switched off), and
   under the line saying they do not work everywhere, what reads around a
   selection.

   It watches rather than asking once: the reader leaves for System Settings,
   turns the switch there and comes back, and the window should already know. */
function permissionFields({ settings, text, onChange, onDirect = () => {}, reading = [], permission, actions }) {
  const box = element("div", "field");
  box.append(element("label", null, text.permission));
  const trust = element("p", "hint standalone");
  const use = element("p", "hint standalone", `${text.permissionTrustUse} `);
  use.append(textLink(text.permissionCode, CAPTURE_CODE_URL));
  const buttons = element("div", "with-presets");
  /* Whether macOS grants it, under the buttons that change that. */
  const state = element("p", "hint");
  const note = element("p", "hint");
  box.append(trust, use, buttons, state, note);

  const direct = field({
    label: text.directSelection,
    hint: text.directSelectionLead,
    control: switchFor(usesPermission(settings), (on) => onChange({ ...settings, directSelection: on })),
  });
  const options = [direct, ...reading];

  /* Named as System Settings names it on this system. With only some
     programs chosen the uses are offered as with all of them — the selection
     is read there — and the state says what it leaves out. */
  const draw = (access, pending) => {
    const granted = access.state !== "none";
    trust.textContent = text.permissionTrust(text.permissionNames[access.pane]);
    /* Inline, because `.field` sets its own display and would show a
       hidden one all the same. */
    for (const row of options) row.style.display = granted ? "" : "none";
    onDirect(granted && usesPermission(settings));
    buttons.replaceChildren(...permissionButtons(text, granted, {
      /* Since macOS 27.3 asking shows no dialog: the app only appears under
         "Recently Requested" behind the list's plus, so the list is opened
         along with it, where the note says what to do. */
      request: async () => {
        await actions.request();
        if (access.pane === "override") await actions.open();
      },
      openSettings: actions.open,
      asked: () => draw({ ...access, state: "none" }, true),
    }));
    state.textContent = { all: text.permissionHave, some: text.permissionSome }[access.state] ?? "";
    state.hidden = !granted;
    note.textContent = pending ? text.permissionPending(access.pane) : "";
    note.hidden = !pending;
  };

  let current = permissionAccess;
  draw(current, false);

  /* Only redraw on a change: the two buttons must not lose a press to a
     rebuild happening underneath them. */
  const check = async () => {
    const now = await permission();
    permissionAccess = now;
    if (now.state === current.state && now.pane === current.pane) return;
    current = now;
    draw(now, false);
  };

  watchWhileShown(box, check);

  return [box, ...options];
}

/* The buttons under a permission's box: where to grant it and, until it is
   granted, the one that asks the system for it. */
function permissionButtons(text, granted, { request, openSettings, asked }) {
  const open = element("button", null, text.permissionOpen);
  open.addEventListener("click", () => openSettings());
  if (granted) return [open];
  const ask = element("button", null, text.permissionAsk);
  ask.addEventListener("click", async () => {
    await request();
    asked();
  });
  return [ask, open];
}

/* A permission's box asks again every moment and a half for as long as it
   stands in the page: the reader turns the switch in System Settings and
   comes back. The watcher asks whether it is still needed; the check itself
   only checks. Written the other way round, the first call — which happens
   before the box is in the document — would read "not connected" and switch
   the watcher off, so the answer would stay at "not granted" for good. */
function watchWhileShown(box, check) {
  const watch = setInterval(() => {
    if (!box.isConnected) return clearInterval(watch);
    check();
  }, 1500);
  check();
}

/* Whether macOS lets Triglosa record the screen, as last heard. */
let screenGranted = false;

/* The Mac's Screen Recording permission, for text read off the screen, in
   the same shape as the one above: what it adds, that the screen is
   recorded only for this and the picture never leaves the device, whether macOS
   grants it, and the buttons that change that — with nothing hanging on it.
   Watched the same way. macOS takes a change to it only once Triglosa is
   opened again, so after asking the box says so. */
function screenPermissionBox(text, permitted) {
  const box = element("div", "field");
  box.append(element("label", null, text.screenPermissionTitle));
  const lead = element("p", "hint standalone", text.screenPermissionLead);
  const use = element("p", "hint standalone", text.screenPermissionUse);
  const buttons = element("div", "with-presets");
  const state = element("p", "hint");
  box.append(lead, use, buttons, state);

  const draw = (granted, pending) => {
    buttons.replaceChildren(...permissionButtons(text, granted, {
      request: requestScreenPermission,
      openSettings: openScreenSettings,
      asked: () => draw(false, true),
    }));
    state.textContent = granted ? text.permissionHave : pending ? text.screenPermissionPending : "";
    state.hidden = !state.textContent;
  };

  let granted = screenGranted;
  draw(granted, false);
  const check = async () => {
    const now = await permitted();
    screenGranted = now;
    if (now === granted) return;
    granted = now;
    draw(now, false);
  };
  watchWhileShown(box, check);
  return box;
}

/* What reads another program's text around a selection: said once over all
   of it that it does not work in every program, whether the sentence goes
   along with a looked-up word, and whether the next sentence is offered. */
function readingFields({ settings, text, onChange }) {
  /* Said once over everything below it that reads another program's text
     around the selection; the selection itself, above it on the Mac, is
     read reliably. */
  const unreliable = element("p", "hint group-hint", text.pointerUnreliable);

  /* What goes to the model with a looked-up word: the switch says how much. */
  const withSentence = field({
    label: text.withSentence,
    control: switchFor(settings.withSentence, (on) => onChange({ ...settings, withSentence: on })),
    hint: text.withSentenceLead,
  });

  const nextSentence = field({
    label: text.nextSentence,
    control: switchFor(settings.nextSentence, (on) => onChange({ ...settings, nextSentence: on })),
    hint: text.nextSentenceLead,
  });

  return [unreliable, withSentence, nextSentence];
}
