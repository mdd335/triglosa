/* Everything the user can decide, in one place.

   Every setting is a decision pushed onto someone, so this list stays short
   and every entry earns itself. Nothing in here has a value that only makes
   sense for one particular person.

   The file lives in the platform's own application-support directory, so no
   path is written down anywhere. The model key never lands in it: that goes
   to the system keychain. */

import { MAX_PANELS } from "./panels.js";
import { SUPPORTED, WITHOUT_PACK, isChoosable, isSupported, languageLabel } from "./languages/index.js";
import { defaultHotkey, isHotkey } from "./hotkey.js";
import { currentSystem } from "./system.js";
import { SEARCH_URLS, SYSTEM_SEARCH } from "./platform/search.js";
import { languageNamedIn } from "./card.js";
import { THINKING, WAYS, presetOf, setupOf } from "./setup.js";

/* The most sentences a story of the reviews in sentences has (practice.js):
   five unless the reader set another, between three and fifteen. */
export const PRACTICE_SENTENCES = 5;
export const PRACTICE_SENTENCES_LEAST = 3;
export const PRACTICE_SENTENCES_MOST = 15;
/* The time a daily reminder of due cards comes at, until the reader sets
   another (reminders.js). */
export const REMIND_AT = "18:00";

/* The languages explanations can be written in, and so the interface: each
   needs a table of its own in src/ui/labels/ and words for the parsers in
   src/strings.js. All of them are also learnable, so they appear in the
   other list too. Arabic is missing on purpose: an interface read from right
   to left needs the whole window mirrored, and that is a step of its own. */
export const FIRST_LANGUAGES = ["de", "en", "es", "fr", "it", "pt", "ru"];

/* What a first start reads: the system's own language where it is one of
   the first languages — the first of the system's list that is — with English
   beside it, or English with Spanish where there is none to go by. */
export function firstStartLanguages(systemLanguages) {
  const first = (Array.isArray(systemLanguages) ? systemLanguages : [])
    .map((tag) => String(tag || "").toLowerCase().split(/[-_]/)[0])
    .find((code) => FIRST_LANGUAGES.includes(code));
  return !first || first === "en" ? ["en", "es"] : [first, "en"];
}

/* The Council of Europe's scale, the one printed on every language course.
   Six steps is already more than most people want to think about, so the
   window puts a word next to each. */
export const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
export const DEFAULT_LEVEL = "B1";

/* For which languages a section is filled: none, the languages the reader
   learns, every foreign language, or — the terms only — every language
   including the reader's own, for somebody proofreading (author
   2026-11-28: no places in the list any more). Foreign is the default.
   What "every" reaches differs by section and is decided in showsSection. */
export const SHOW_MODES = ["never", "learned", "foreign", "all"];
/* The verbs of the reader's own language are never worth a table. */
export const VERB_MODES = ["never", "learned", "foreign"];

/* An older file's "always" is what "all" is now; its "second" or "third"
   named one of the languages learned. */
const showMode = (value, fallback, modes = SHOW_MODES) => {
  const mode = value === "always" ? "all" : value === "second" || value === "third" ? "learned" : value;
  return modes.includes(mode) ? mode : mode === "all" ? "foreign" : fallback;
};

/* Where the running app shows itself: in the menu bar, in the Dock, or both. */
export const APP_ICONS = ["menubar", "dock", "both"];

/* On a Mac the menu bar symbol alone: a window lying over another program's
   full screen should not bring a Dock icon and a Space along. On Windows
   the reading window also has a taskbar button while it is open (author
   2026-12-07): the symbol stands behind the notification area's arrow, and
   a window with no button is in no Alt+Tab either. */
export function defaultAppIcon(system = currentSystem()) {
  return system === "windows" ? "both" : "menubar";
}
/* The app icon's look (author 2026-12-19): a dark or a light ground, the
   rows in the terms' cold shades or the verbs' warm ones, each in the
   scheme of its ground (scripts/icon-looks.py). The dark and cold one is
   the icon the app ships with. The iPhone's Home Screen icon alone; the
   computers keep the app's own. */
export const ICON_LOOKS = ["dark-cool", "dark-warm", "light-cool", "light-warm"];
/* Light or dark: as the system is, or one of the two whatever it is
   (author 2026-11-19). */
export const SCHEMES = ["system", "light", "dark"];
/* What a phone shows when the app starts: a new translation, or the
   vocabulary over it (author 2026-11-19). */
export const PHONE_AREAS = ["translation", "vocabulary", "learning", "settings"];

/* How many readings stay behind the title bar's chevrons: five, ten, or none
   but the one on screen. */
export const KEPT_READINGS = [0, 5, 10, 20];

/* Who translates the panels first. The other one steps in where the first
   cannot — so both answers still translate without a model, where the
   device can. */
export const TRANSLATORS = ["model", "device"];

export const DEFAULTS = {
  /* Ordered: the first is the language explanations are written in, the rest
     are being learned. Two of them mean two panels, three mean three. A first
     start takes the system's language instead — see firstStartLanguages. */
  languages: ["en", "es"],
  /* Further languages being learned, after the three above: never a panel
     and never asked about in a reading's detection, only for cards, the
     vocabulary and a level of their own (author 2026-11-28). */
  moreLanguages: [],
  /* How far along the reader is in each language they are learning, on the
     scale the whole of Europe already uses. It decides what counts as hard,
     which is the one thing about the reader the prompt genuinely needs.

     Kept for every language, not only the two in use: someone who set
     Spanish to C1 and then reads French for a week should find Spanish at C1
     when they come back. */
  levels: {},
  /* Any endpoint that speaks the common interface. Empty means the
     translations still work and everything else is visibly locked. */
  endpoint: "",
  model: "",
  /* Which of the settings' three ways to a model is in use, and what each
     one holds (setup.js): endpoint and model above are always the chosen
     way's, so nothing that asks the model needs to know there are ways. */
  way: "",
  ways: {},
  /* What the servers under any provider held when another address was
     entered: each one's model and thinking (setup.js, withEndpoint). */
  servers: {},
  /* Whether the model thinks before it answers (setup.js, THINKING): the
     chosen way's too, as a model on one way may gain from it and the other
     way's not. */
  thinking: THINKING[0],
  /* The device by default, because it is the one engine every reader has.
     Measured, it is also wrong in sense about one translation in four, where
     a cloud model is wrong in one of three hundred — so the settings say so,
     and a reader with a model can hand the panels to it. */
  translator: "model",
  /* For which languages the two model-filled sections appear. A German
     reader pasting a German text wants a translation, not a verb table of
     their own language, so that is never one of the answers. */
  show: { verbs: "foreign", terms: "foreign" },
  /* The coloured line under a verb's or a term's words in the panels. Off
     takes the line away and nothing else: the rows keep their colour at the
     edge, and the pointer on a row still lights its words up. */
  underline: true,
  /* What a word of the original became in the reader's own translation,
     over the word while the pointer rests on it. On, because it is what a
     reader looks for most often and it costs one question per sentence,
     asked after everything else a reading asks for. Off, nothing is asked. */
  glance: true,
  /* A card out of a row, in three fields: the word being learned, the word
     in the reader's own language, an explanation. On, because it costs
     nothing to have — the card is shown, corrected and copied, and nothing
     leaves the machine.

     Anki underneath it is off, and stays off until somebody switches it on.
     Most readers have no Anki, switched on it would ask three questions they
     have no answer to, and a card can be copied out without it. */
  cards: {
    /* `decks` holds a deck, a note type and their fields per language,
       keyed by its code and not by its place, so a reordered list keeps its
       decks — see ankiTargets. `sync` asks Anki to synchronise after every
       card it took. Off: it is Anki's own sync button, and a reader not
       logged in to AnkiWeb gets Anki's login window with every card. */
    anki: { enabled: false, decks: {}, sync: false },
  },
  /* Learning in Triglosa: which way a new card is asked (both, or one of
     the two), how many new cards a day bring at most, and whether a word
     that sits leaves the terms by itself. */
  /* `languages` holds each learned language's own rules (LEARN_RULES's
     shape); a language without an entry follows LEARN_RULES. */
  learn: { languages: {}, autoHide: true, cardExamples: true, speak: true, gaps: false, trayCount: true, practiceSentences: PRACTICE_SENTENCES,
           badge: false, remind: false, remindAt: REMIND_AT },
  /* Preset, because a shortcut nobody has set is a feature nobody uses. What
     is stored is the physical key together with the label the reader saw —
     see hotkey.js for why those are two different things, and why this
     particular combination.

     Clearing the field is a decision too, and it is kept: a settings file
     that says hotkey is null holds no combination, and the default does not
     creep back in on the next start. */
  hotkey: defaultHotkey(),
  /* Two more combinations, for a blank reading and for a flashcard out of
     the selection. Empty until the reader sets them: the first one is the
     app, these two are for somebody who already uses it. */
  freshHotkey: null,
  cardHotkey: null,
  /* Text read off a piece of the screen the reader frames: empty until set,
     reached from the menu bar symbol's menu in any case. */
  screenHotkey: null,
  screenCopyHotkey: null,
  screenCardHotkey: null,
  /* Whether the Accessibility permission is used for the selection: read
     without copying, and a translation inserted. Null is a file that never
     said — read as "yes, where macOS allows it". */
  directSelection: null,
  /* The sentence around one to three looked-up words goes to the model with
     them (sentence.js). On, because a word without its sentence is the
     weakest answer the app gives (author 2026-10-07); it is more text than
     the reader selected, so the settings and the README say how much. Only
     where the permission reads it — the clipboard brings the selection and
     nothing around it. */
  withSentence: true,
  /* The sentence after the one read stands under the original, to be read
     on a click (the walk in app.js). On unless the reader switches it off
     (author 2026-11-29); where a program gives no text after the selection,
     nothing is drawn. */
  nextSentence: true,
  /* The reading window goes away when the focus leaves it, the way a menu
     does. Pinned, it stays standing above every other window, for a reader
     who reads beside something else — the pin in the window's title line. */
  pinned: false,
  /* The search engine behind a row's web search: the system's, or one the
     reader chose (src/platform/search.js). */
  search: SYSTEM_SEARCH,
  /* The reading window as tall as what it holds. Off, it keeps the size the
     reader gave it, and remembers that size as it always does. */
  fitWindow: true,
  scheme: "system",
  phoneArea: "translation",
  /* How many readings can be stepped back to (KEPT_READINGS). Five fits two
     chevrons rather than a list; zero keeps the one on screen and nothing
     before it, for a reader who wants what they read gone with the next. */
  kept: 5,
  appIcon: defaultAppIcon(),
  iconLook: "dark-cool",
  /* The first steps open at every start until the reader says not to. */
  welcome: true,
  /* Whether the reader folded the steps of the way to a model away: open
     until they do. */
  guideFolded: false,
  /* How often iOS was seen asking before a paste, up to the second, after
     which the app says once how to stop it. */
  pasteAsked: 0,
  /* Whether the app may count anonymously (stats.js): asked once, in the
     first steps, and null until the reader has answered. Nothing is counted
     before a yes. */
  stats: null,
  /* On a phone, whether texts may go to the AI model at the address in use:
     asked before the first one goes (App Review 5.1.2(i)), and asked again
     for another address. { host, allowed }, or null while nobody asked. */
  modelConsent: null,
};

/* Whether the permission is to be used for the selection, where macOS
   grants it. Only an explicit no is no; see `directSelection`. */
export const usesPermission = (settings) => settings.directSelection !== false;

const isPlainObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/* What a page changed (`next`, made from the settings it was drawn with,
   `drawn`) laid onto the settings as they stand now (`now`): a field
   written in while a sync brought another device's settings keeps both,
   the reader's value and the rest the sync brought. */
export function changedOnto(now, drawn, next) {
  if (JSON.stringify(next) === JSON.stringify(drawn)) return now;
  if (!isPlainObject(now) || !isPlainObject(drawn) || !isPlainObject(next)) return next;
  const out = { ...now };
  for (const key of new Set([...Object.keys(drawn), ...Object.keys(next)])) {
    if (!(key in next)) delete out[key];
    else out[key] = changedOnto(now[key], drawn[key], next[key]);
  }
  return out;
}

/* The address and model in use, the way they belong to, and what the other
   ways hold. The address and model in use are what the file says at the
   top; the way that holds them is told them again, so the two never part.
   Online's address is OpenRouter's whatever the file says: the reader has no
   field for it, and an update that changes it reaches everyone. */
function normalizeWays(raw) {
  const text = (value) => (typeof value === "string" ? value.trim() : "");
  const model = text(raw.model);
  const thinkingIn = (entry) => (THINKING.includes(entry.thinking) ? entry.thinking : THINKING[0]);
  const thinking = thinkingIn(raw);
  const wayOf = (address, name, how) => ({ endpoint: address, model: name, ...(how === THINKING[0] ? {} : { thinking: how }) });
  const way = WAYS.includes(raw.way) ? raw.way : setupOf({ endpoint: text(raw.endpoint) });
  const fixed = (name, endpoint) => presetOf(name).endpoint || endpoint;
  const endpoint = fixed(way, text(raw.endpoint));
  const stored = isPlainObject(raw.ways) ? raw.ways : {};
  const ways = {};
  for (const name of WAYS) {
    const entry = isPlainObject(stored[name]) ? stored[name] : null;
    if (entry) ways[name] = wayOf(fixed(name, text(entry.endpoint)), text(entry.model), thinkingIn(entry));
  }
  if (way) ways[way] = wayOf(endpoint, model, thinking);
  const servers = {};
  for (const [server, entry] of Object.entries(isPlainObject(raw.servers) ? raw.servers : {})) {
    if (isPlainObject(entry)) servers[server] = { model: text(entry.model), thinking: thinkingIn(entry) };
  }
  return { endpoint, model, thinking, way, ways, servers };
}

/* How a language is asked, each learned language on its own (author
   2026-11-17, as Anki's options per deck): which way a new word is asked,
   how many new cards a day (any number), how many reviews a day at most.
   New cards come the oldest first; with `ownFirst` the words made in
   Triglosa before the imported ones (author 2026-12-18). */
export const LEARN_RULES = { direction: "both", newPerDay: 3, reviewsPerDay: 30, ownFirst: true };
/* How a new card is learned by default: both ways, one, or not at all
   ("off", the card window's preset only — a word being learned never takes
   it as its way, review.js). */
export const LEARN_DIRECTIONS = ["both", "recognize", "produce", "off"];
const MOST = 9999;
const count = (value, fallback) => (Number.isInteger(value) && value >= 0 ? Math.min(value, MOST) : fallback);

function normalizeRules(stored) {
  const raw = isPlainObject(stored) ? stored : {};
  return {
    direction: LEARN_DIRECTIONS.includes(raw.direction) ? raw.direction : LEARN_RULES.direction,
    newPerDay: count(raw.newPerDay, LEARN_RULES.newPerDay),
    reviewsPerDay: count(raw.reviewsPerDay, LEARN_RULES.reviewsPerDay),
    ownFirst: raw.ownFirst !== false,
  };
}

function normalizeLearn(stored) {
  const raw = isPlainObject(stored) ? stored : {};
  const languages = {};
  for (const [code, rules] of Object.entries(isPlainObject(raw.languages) ? raw.languages : {})) {
    if (code) languages[code] = normalizeRules(rules);
  }
  return {
    languages,
    autoHide: raw.autoHide !== false,
    /* Whether a card made as it comes in gets example sentences written
       by the model (author 2026-12-06). */
    cardExamples: raw.cardExamples !== false,
    speak: raw.speak !== false,
    /* A word being learned left out of a reading's second translation to
       be recalled (gap.js); off until the reader turns it on. */
    gaps: raw.gaps === true,
    trayCount: raw.trayCount !== false,
    /* The most sentences a story in the reviews in sentences has, as the
       reader last set it (practice.js). */
    practiceSentences: Number.isInteger(raw.practiceSentences)
      ? Math.min(PRACTICE_SENTENCES_MOST, Math.max(PRACTICE_SENTENCES_LEAST, raw.practiceSentences))
      : PRACTICE_SENTENCES,
    /* On a phone (reminders.js): the number of due cards on the app's
       symbol, and a note at `remindAt` ("HH:MM") on a day with cards left
       then. Off until the reader turns them on, which asks the system. */
    badge: raw.badge === true,
    remind: raw.remind === true,
    remindAt: typeof raw.remindAt === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.remindAt) ? raw.remindAt : REMIND_AT,
  };
}

/* The further learned languages: each choosable, none twice, none of the
   three above; and none while there is no third, since they follow it. */
function normalizeMore(stored, languages) {
  const out = [];
  if (languages.length < MAX_PANELS) return out;
  for (const code of Array.isArray(stored) ? stored : []) {
    const c = String(code || "").toLowerCase();
    if (isChoosable(c) && !languages.includes(c) && !out.includes(c)) out.push(c);
  }
  return out;
}

/* Every language the reader learns, in their order: the second and third,
   then the further ones. */
export function learnedLanguages(settings) {
  const clean = normalizeSettings(settings);
  return [...clean.languages.slice(1), ...clean.moreLanguages];
}

/* The reader's own language, then every one they learn. */
export function readerLanguages(settings) {
  const clean = normalizeSettings(settings);
  return [...clean.languages, ...clean.moreLanguages];
}

/* One language's rules for its reviews. */
export const learnRules = (settings, code) => ({ ...(settings?.learn?.languages?.[code] || LEARN_RULES) });

/* Bring anything that was read from disk into a shape the app can rely on.
   Unknown keys are dropped, bad values fall back to the default. A settings
   file from a newer version, or one edited by hand, must not be able to
   break the app. */
export function normalizeSettings(stored, { systemLanguages } = {}) {
  const raw = isPlainObject(stored) ? stored : {};

  const languages = [];
  for (const code of Array.isArray(raw.languages) ? raw.languages : []) {
    const c = String(code || "").toLowerCase();
    if (isChoosable(c) && !languages.includes(c)) languages.push(c);
    if (languages.length === MAX_PANELS) break;
  }
  /* The first entry has to be a language explanations can be written in, and
     there have to be at least two languages for the app to show anything. */
  const valid = languages.length >= 2 && FIRST_LANGUAGES.includes(languages[0]);
  const settled = valid ? languages : firstStartLanguages(systemLanguages);

  const show = isPlainObject(raw.show) ? raw.show : {};
  return {
    languages: settled,
    moreLanguages: valid ? normalizeMore(raw.moreLanguages, languages) : [],
    levels: normalizeLevels(raw.levels),
    show: {
      verbs: showMode(show.verbs, DEFAULTS.show.verbs, VERB_MODES),
      terms: showMode(show.terms, DEFAULTS.show.terms),
    },
    underline: raw.underline !== false,
    glance: raw.glance !== false,
    ...normalizeWays(raw),
    translator: TRANSLATORS.includes(raw.translator) ? raw.translator : DEFAULTS.translator,
    cards: normalizeCards(raw, settled),
    learn: normalizeLearn(raw.learn),
    /* Three states, not two. A combination is kept; an explicit null is the
       reader having cleared the field and stays cleared; a file that never
       mentioned a shortcut at all is a first start and gets the default.
       Anything else — the plain string an older version wrote, a hand-edited
       combination this app could not register — falls back to the default
       rather than to nothing, because nothing is a decision only the reader
       gets to make. */
    hotkey: normalizeHotkey(raw, "hotkey"),
    freshHotkey: normalizeHotkey(raw, "freshHotkey"),
    cardHotkey: normalizeHotkey(raw, "cardHotkey"),
    screenHotkey: normalizeHotkey(raw, "screenHotkey"),
    screenCopyHotkey: normalizeHotkey(raw, "screenCopyHotkey"),
    screenCardHotkey: normalizeHotkey(raw, "screenCardHotkey"),
    directSelection: typeof raw.directSelection === "boolean" ? raw.directSelection : null,
    withSentence: raw.withSentence !== false,
    nextSentence: raw.nextSentence !== false,
    /* Whoever switched off closing on a focus change wanted the window to
       stay: that is a pinned window now. */
    pinned: typeof raw.pinned === "boolean" ? raw.pinned : raw.closeOnBlur === false,
    welcome: raw.welcome !== false,
    guideFolded: raw.guideFolded === true,
    pasteAsked: Number.isInteger(raw.pasteAsked) && raw.pasteAsked > 0 ? Math.min(raw.pasteAsked, 2) : 0,
    stats: typeof raw.stats === "boolean" ? raw.stats : null,
    modelConsent: isPlainObject(raw.modelConsent) && typeof raw.modelConsent.host === "string"
      && typeof raw.modelConsent.allowed === "boolean"
      ? { host: raw.modelConsent.host, allowed: raw.modelConsent.allowed }
      : null,
    search: SEARCH_URLS[raw.search] ? raw.search : SYSTEM_SEARCH,
    fitWindow: raw.fitWindow !== false,
    scheme: SCHEMES.includes(raw.scheme) ? raw.scheme : DEFAULTS.scheme,
    /* The area the phone opens on: the one last shown (author 2026-11-24),
       at first the one an earlier version was set to open on. */
    phoneArea: [raw.phoneArea, raw.phoneStart].find((area) => PHONE_AREAS.includes(area)) || DEFAULTS.phoneArea,
    kept: KEPT_READINGS.includes(raw.kept) ? raw.kept : DEFAULTS.kept,
    appIcon: APP_ICONS.includes(raw.appIcon) ? raw.appIcon : defaultAppIcon(),
    iconLook: ICON_LOOKS.includes(raw.iconLook) ? raw.iconLook : DEFAULTS.iconLook,
    sync: normalizeSync(raw.sync),
  };
}

/* Syncing (sync.js): off until the reader turns it on; then through the
   app's own folder in iCloud Drive, or a folder the reader chose
   (`folder`, its path — a computer's only). `stamps` say when each group of
   shared settings last changed. */
export const SYNC_PLACES = ["icloud", "folder"];
function normalizeSync(stored) {
  const raw = isPlainObject(stored) ? stored : {};
  const stamps = {};
  for (const [group, at] of Object.entries(isPlainObject(raw.stamps) ? raw.stamps : {})) {
    if (Number.isFinite(at) && at > 0) stamps[group] = at;
  }
  return {
    on: raw.on === true,
    place: SYNC_PLACES.includes(raw.place) ? raw.place : "icloud",
    folder: typeof raw.folder === "string" ? raw.folder : "",
    stamps,
  };
}

/* The flashcards, and Anki under them.

   Two switches rather than one: the card itself has no outside at all, so it
   is on, and the export to another program is a separate decision. An older
   settings file named one deck for every language — that one becomes the
   deck of the language its word field, its name or its note type's name
   names, else of the first language learned, and the others are asked
   anew: a deck holds one language almost wherever Anki is used for
   languages. */
function normalizeCards(raw, languages) {
  const cards = isPlainObject(raw.cards) ? raw.cards : {};
  /* Where an older file said `anki`, the deck it names is still the deck. */
  const stored = isPlainObject(cards.anki) ? cards.anki
    : isPlainObject(raw.anki) ? raw.anki : {};
  const decks = {};
  if (isPlainObject(stored.decks)) {
    for (const [key, target] of Object.entries(stored.decks)) {
      if (isChoosable(key) && isPlainObject(target)) {
        decks[key] = normalizeTarget(target);
      }
    }
  } else if (stored.deck || stored.noteType) {
    const target = normalizeTarget(stored);
    const learned = languages.slice(1);
    const named = [target.fields.term, target.deck, target.noteType]
      .map((name) => languageNamedIn(name, learned, languages[0])).find(Boolean);
    decks[named || languages[1]] = target;
  }
  return {
    /* The language the reader last chose on a card's word side, where a
       card offers several: a blank card starts there next time. */
    language: isChoosable(String(cards.language || "")) ? String(cards.language) : "",
    anki: {
      enabled: stored.enabled === true,
      decks,
      sync: stored.sync === true,
    },
  };
}

const EMPTY_TARGET = { deck: "", noteType: "", fields: { term: "", meaning: "", note: "" } };

function normalizeTarget(raw) {
  const fields = isPlainObject(raw.fields) ? raw.fields : {};
  const word = (value) => (typeof value === "string" ? value.trim() : "");
  return {
    deck: word(raw.deck),
    noteType: word(raw.noteType),
    fields: {
      term: word(fields.term),
      meaning: word(fields.meaning),
      note: word(fields.note),
    },
  };
}

function normalizeHotkey(raw, key) {
  if (isHotkey(raw[key])) {
    return { accelerator: raw[key].accelerator, label: String(raw[key].label || "") };
  }
  if (key in raw && raw[key] === null) return null;
  return DEFAULTS[key];
}

/* The combinations by what they do, in the order the settings show them
   and the shell registers them. */
export const HOTKEYS = ["hotkey", "screenHotkey", "freshHotkey", "cardHotkey", "screenCardHotkey", "screenCopyHotkey"];

/* Levels for languages nobody has selected are kept, not dropped: the point
   of remembering one is that it survives a detour through another language.
   Anything that is not a level, or not a language, goes. */
function normalizeLevels(stored) {
  const raw = isPlainObject(stored) ? stored : {};
  const out = {};
  for (const [code, level] of Object.entries(raw)) {
    const c = String(code || "").toLowerCase();
    if (isChoosable(c) && LEVELS.includes(level)) out[c] = level;
  }
  return out;
}

/* B1 unless the reader said otherwise — the middle of the scale, and the
   point at which a text stops being an exercise and starts being reading. */
export function levelFor(settings, code) {
  return normalizeSettings(settings).levels[code] || DEFAULT_LEVEL;
}

/* Whether a section is filled for a text in this language.

   The reader's own language only under "all". The verbs only for a language
   with a pack, because a verb table is made of what only a pack knows: the
   persons, the tense names, the auxiliaries, the verbs of the first weeks.
   Without one a third of its rows were pointless or wrong and the person
   column of a language without persons was filled all the same (run
   forty-nine) - so a language the reader set without a pack has none, and
   neither has a text in a language nobody could name. The terms are asked
   about any language: the question needs nothing from a pack that it cannot
   do without. A language the reader does not learn is named only by the two
   widest answers, the same rule as offersCard. */
export function showsSection(settings, section, sourceCode) {
  const clean = normalizeSettings(settings);
  const mode = clean.show[section];
  const wide = mode === "foreign" || mode === "all";
  if (mode === "never") return false;
  if (section === "verbs" && !isSupported(sourceCode)) return false;
  /* At C2 no tense of most languages is still worth a row (run 172). */
  if (section === "verbs" && sourceCode !== clean.languages[0] && clean.levels[sourceCode] === "C2") return false;
  if (!sourceCode) return section === "terms" && wide;
  if (sourceCode === clean.languages[0]) return mode === "all";
  if (learnedLanguages(clean).includes(sourceCode)) return true;
  return wide;
}

/* Which foreign languages may be offered next to a chosen first language:
   every one with a pack except that one, then the ones without. The other
   first-language option stays in the list — someone reading German may well
   be learning English. */
export function choosableLanguages(firstLanguage) {
  return SUPPORTED.filter((code) => code !== firstLanguage).concat(WITHOUT_PACK);
}

/* Every direction the device could be asked for. Any configured language may
   be the one a text arrives in, and the others are then its targets, so the
   pairs go both ways: two languages make two, three make six. */
export function neededPairs(languages) {
  const pairs = [];
  for (const from of languages) {
    for (const to of languages) if (from !== to) pairs.push({ from, to });
  }
  return pairs;
}

/* Naming the same gap four times over is not more precise, it is only
   longer. A pair is downloaded as a language and not as a direction, so
   normally one language explains every gap there is, and saying it once is
   the whole message: "Russian is not there".

   Which language that is, is a smallest-cover question — the fewest
   languages whose pairs account for every gap. Where two different smallest
   answers exist the question has no answer: with German and Russian
   configured and both directions missing, "German is missing" and "Russian is
   missing" are equally true and equally useless, so the directions are
   listed instead.

   Entries come back as { language } or as { from, to }. */
export function collapsePairs(languages, missing) {
  const key = (pair) => `${pair.from}>${pair.to}`;
  const gaps = new Set(missing.map(key));
  if (!gaps.size) return [];

  /* Only a language that is missing in every direction it takes part in can
     be the reason for one. A language with one gap and one working
     direction explains nothing — that gap is one-sided and gets spelled
     out. */
  const whole = languages.filter((code) => {
    const touching = neededPairs(languages).filter((p) => p.from === code || p.to === code);
    return touching.length && touching.every((p) => gaps.has(key(p)));
  });

  /* At most three languages, so every subset can simply be tried — smallest
     first. */
  const subsets = [];
  for (let mask = 1; mask < 1 << whole.length; mask++) {
    subsets.push(whole.filter((_, index) => mask & (1 << index)));
  }
  subsets.sort((a, b) => a.length - b.length);
  /* What is left over after a candidate set is named gets listed as pairs,
     so a set does not have to cover everything to be worth naming. The
     smallest set that leaves the least behind wins. */
  const left = (chosen) =>
    missing.filter((pair) => !chosen.includes(pair.from) && !chosen.includes(pair.to));
  const useful = subsets.filter((one) => left(one).length < missing.length);
  if (!useful.length) return missing.slice();
  const best = Math.min(...useful.map((one) => left(one).length + one.length));
  const smallest = useful.filter((one) => left(one).length + one.length === best);
  /* Several answers that disagree means the question has none: with two
     languages, "German is missing" and "Russian is missing" are equally true
     and equally useless. */
  if (smallest.length !== 1) return missing.slice();

  const named = smallest[0];
  return named.map((language) => ({ language })).concat(left(named));
}

/* The host of the AI model's address: what a phone's reader is asked about. */
export function modelHostOf(endpoint) {
  try {
    return new URL(String(endpoint || "")).host;
  } catch {
    return "";
  }
}

/* A phone's reader's answer about the address in use: true, false, or null
   where they have not been asked about it. */
export function modelConsentFor(settings) {
  const host = modelHostOf(settings?.endpoint);
  if (!host) return null;
  return settings.modelConsent?.host === host ? settings.modelConsent.allowed : null;
}

/* The settings as a phone acts on them. It has no other program to read the
   next sentence from, and it sends no text to an AI model its reader has
   not allowed (phone-sheets.js): without the yes
   the model is not there — and `modelDeclined` says one is set up, so the
   reading points at the switch rather than at setting a model up. */
export function phoneSettings(read) {
  const allowed = modelConsentFor(read) === true;
  return {
    ...read,
    nextSentence: false,
    ...(allowed ? {} : { endpoint: "", modelDeclined: !!read.endpoint }),
  };
}

/* Without an endpoint the translation panels still work and everything the
   model would add is visibly locked. This is the one question the interface
   asks about that state. */
export function explanationsAvailable(settings) {
  return !!normalizeSettings(settings).endpoint;
}

/* Whether a word in this language is worth a card.

   Never the reader's own: nobody learns vocabulary they are reading the
   explanation in. Any other, a text in one the reader never set included,
   with no setting (author 2026-11-28): detection may be wrong about a
   language, and a word worth keeping should never wait on the settings. */
export function offersCard(settings, code) {
  return !!code && code !== normalizeSettings(settings).languages[0];
}

/* Which languages a card made from the shortcut may be in, and which one it
   starts at. The reader's learned languages are the choices, and a detected
   language outside them joins them, since that is what the text is in;
   then every other one.

   The preset is the detected language where it is one the reader learns
   (author 2026-11-28): a word alone is easily named as a neighbour of the
   language meant, Catalan for Spanish, and a reader making Spanish cards
   should not find another language set. Anything else — a blank card, a
   text in the reader's own language or one they do not learn, one nothing
   could name — starts at the language the reader last chose on a card
   (author 2026-10-31), and at the first learned language before any was
   chosen. */
export function cardLanguages(settings, detected = "") {
  const clean = normalizeSettings(settings);
  const reader = clean.languages[0];
  const learned = learnedLanguages(clean);
  const foreign = isChoosable(detected) && detected !== reader ? detected : "";
  const own = foreign && !learned.includes(foreign) ? learned.concat(foreign) : learned;
  /* Every foreign language can be chosen, the reader's learned ones
     first (`own`), then the others by their names, those with a pack
     before those without (author 2026-11-25). */
  const byName = (a, b) => languageLabel(a, reader).localeCompare(languageLabel(b, reader), reader);
  const others = choosableLanguages(reader).filter((code) => !own.includes(code));
  const choices = own.concat(others.filter(isSupported).sort(byName), others.filter((code) => !isSupported(code)).sort(byName));
  const last = choices.includes(clean.cards.language) ? clean.cards.language : learned[0];
  return { choices, own, preset: learned.includes(foreign) ? foreign : last };
}

/* The languages a card can go to Anki from, in the order the settings show
   them: each one the reader learns, then those they added a deck for. */
export function ankiTargets(settings) {
  const clean = normalizeSettings(settings);
  const own = learnedLanguages(clean);
  const added = Object.keys(clean.cards.anki.decks)
    .filter((code) => code !== clean.languages[0] && !own.includes(code));
  return own.concat(added);
}

/* Where a card in this language goes: its own deck, note type and fields,
   or nothing. Never another language's — a deck holds one language almost
   wherever Anki is used for languages, and a deck taken over would file a
   card where the reader never said. */
export function ankiTarget(settings, code) {
  return normalizeSettings(settings).cards.anki.decks[code] || EMPTY_TARGET;
}

/* The settings with a deck to be chosen for this language: a language with
   no place in the reader's list gets an empty one, which puts it among
   ankiTargets until a deck is chosen. What the card's "choose a deck" does
   before it opens the settings. */
export function withAnkiTarget(settings, code) {
  const clean = normalizeSettings(settings);
  const { decks } = clean.cards.anki;
  if (!code || decks[code] || !isChoosable(code) || code === clean.languages[0]) return clean;
  const anki = { ...clean.cards.anki, decks: { ...decks, [code]: EMPTY_TARGET } };
  return { ...clean, cards: { ...clean.cards, anki } };
}

/* Configured, not merely switched on. A deck and a note type without a field
   for the word itself has nowhere to put the word, and Anki would take an
   empty note. */
export function ankiConfigured(settings, code) {
  const clean = normalizeSettings(settings);
  const { deck, noteType, fields } = ankiTarget(clean, code);
  return !!(clean.cards.anki.enabled && deck && noteType && fields.term);
}

