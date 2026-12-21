import test from "node:test";
import assert from "node:assert";
import {
  DEFAULTS,
  DEFAULT_LEVEL,
  FIRST_LANGUAGES,
  ankiConfigured,
  ankiTarget,
  ankiTargets,
  withAnkiTarget,
  choosableLanguages,
  firstStartLanguages,
  collapsePairs,
  offersCard,
  explanationsAvailable,
  levelFor,
  learnedLanguages,
  readerLanguages,
  cardLanguages,
  normalizeSettings,
  showsSection,
} from "../../src/settings.js";
import { DEFAULT_HOTKEY, hotkeyFrom, hotkeyLabel, isHotkey } from "../../src/hotkey.js";
import { keyHint } from "../../src/platform/keychain.js";
import { changedOnto, phoneSettings } from "../../src/settings.js";

test("a fresh install starts on two languages and nothing else", () => {
  const s = normalizeSettings(undefined);
  assert.deepStrictEqual(s.languages, DEFAULTS.languages);
  assert.strictEqual(s.endpoint, "");
  assert.deepStrictEqual(s.levels, {}, "no level until someone sets one");
  assert.strictEqual(s.show.verbs, "foreign", "not for the reader's own language");
  assert.ok(!("mode" in s.cards), "a card is offered for every foreign word, with no setting");
  assert.strictEqual(s.cards.anki.enabled, false, "the export is a separate decision");
  assert.strictEqual(s.cards.anki.sync, false, "Anki's login window with every card for whoever has no AnkiWeb");
});

test("a settings file that was edited by hand cannot break the app", () => {
  const s = normalizeSettings({ languages: "de", endpoint: 7, cards: "yes", unknown: 1 });
  assert.deepStrictEqual(s.languages, DEFAULTS.languages);
  assert.strictEqual(s.endpoint, "");
  assert.strictEqual(s.cards.anki.enabled, false);
  assert.ok(!("unknown" in s), "unknown keys are dropped");
});

test("unsupported and repeated languages are dropped", () => {
  const s = normalizeSettings({ languages: ["de", "de", "xx", "es"] });
  assert.deepStrictEqual(s.languages, ["de", "es"]);
});

test("never more languages than there are panels", () => {
  const s = normalizeSettings({ languages: ["de", "en", "es", "fr"] });
  assert.strictEqual(s.languages.length, 3);
});

test("the first language has to be one explanations can be written in", () => {
  /* Arabic first would mean an interface read from right to left, which the
     window is not built for yet. */
  assert.deepStrictEqual(normalizeSettings({ languages: ["ar", "de"] }).languages, DEFAULTS.languages);
  assert.deepStrictEqual(normalizeSettings({ languages: ["es", "de"] }).languages, ["es", "de"]);
  assert.deepStrictEqual(normalizeSettings({ languages: ["ru", "en", "ar"] }).languages, ["ru", "en", "ar"]);
  assert.deepStrictEqual(FIRST_LANGUAGES, ["de", "en", "es", "fr", "it", "pt", "ru"]);
});

test("a first start reads in the system's language where it is a first language", () => {
  assert.deepStrictEqual(firstStartLanguages(["de-DE", "en-DE"]), ["de", "en"]);
  assert.deepStrictEqual(firstStartLanguages(["en-GB", "de-DE"]), ["en", "es"], "English keeps Spanish beside it");
  /* The first of the system's list that is a first language, not the first
     of the list: somebody with Dutch and then German reads German. */
  assert.deepStrictEqual(firstStartLanguages(["nl-NL", "de-AT"]), ["de", "en"]);
  assert.deepStrictEqual(firstStartLanguages(["ja-JP"]), ["en", "es"]);
  assert.deepStrictEqual(firstStartLanguages(["pt-BR"]), ["pt", "en"]);
  assert.deepStrictEqual(firstStartLanguages(["ar-SA", "fr-FR"]), ["fr", "en"], "Arabic is no first language yet");
  assert.deepStrictEqual(firstStartLanguages(undefined), DEFAULTS.languages);
  assert.deepStrictEqual(firstStartLanguages(["de_DE"]), ["de", "en"], "either separator");
});

test("the system's language is only what a missing choice falls back to", () => {
  const system = { systemLanguages: ["de-DE"] };
  assert.deepStrictEqual(normalizeSettings(undefined, system).languages, ["de", "en"]);
  assert.deepStrictEqual(normalizeSettings({ languages: ["en", "fr"] }, system).languages, ["en", "fr"]);
});

test("one language alone is not enough to show anything", () => {
  assert.deepStrictEqual(normalizeSettings({ languages: ["de"] }).languages, DEFAULTS.languages);
});

test("the other first-language option stays choosable as a foreign one", () => {
  const choices = choosableLanguages("de");
  assert.ok(choices.includes("en"), "reading German and learning English is ordinary");
  assert.ok(choices.includes("ar"));
  assert.ok(!choices.includes("de"));
});

test("switched on is not the same as set up", () => {
  /* Three answers to give, and a card has nowhere to go until all three are
     there — a note type without a field for the word itself would file an
     empty note. */
  const on = { languages: ["de", "es"], cards: { anki: { enabled: true, decks: { es: { deck: "Vokabeln", noteType: "Basic" } } } } };
  assert.strictEqual(normalizeSettings(on).cards.anki.enabled, true);
  assert.strictEqual(ankiConfigured(on, "es"), false, "no field for the word yet");
  const set = { ...on, cards: { anki: { enabled: true, decks: { es: { deck: "Vokabeln", noteType: "Basic", fields: { term: "Front", meaning: "Back" } } } } } };
  assert.strictEqual(ankiConfigured(set, "es"), true);
  assert.strictEqual(ankiConfigured(set, "it"), false, "no other language takes the one deck");
  assert.strictEqual(ankiConfigured({ ...set, cards: { anki: { ...set.cards.anki, enabled: false } } }, "es"), false);
});

/* One deck per language for whoever learns two, keyed by the language and
   not by its place, so a reordered list keeps its decks. A language never
   given one has none: a deck holds one language almost wherever Anki is
   used for languages, and one taken over would file a card unasked. */
test("each language a card is offered for has a deck of its own", () => {
  const three = { languages: ["de", "es", "fr"] };
  assert.deepStrictEqual(ankiTargets(three), ["es", "fr"], "both languages being learned");

  const spanish = { deck: "Spanisch", noteType: "Basic", fields: { term: "Front", meaning: "Back", note: "" } };
  const french = { deck: "Französisch", noteType: "Vokabel", fields: { term: "Französisch", meaning: "Deutsch", note: "" } };
  const one = { ...three, cards: { anki: { enabled: true, decks: { es: spanish } } } };
  assert.deepStrictEqual(ankiTarget(one, "es"), spanish);
  assert.strictEqual(ankiTarget(one, "fr").deck, "", "French has none until it is given one");
  assert.strictEqual(ankiTarget(one, "it").deck, "");
  const two = { ...one, cards: { ...one.cards, anki: { enabled: true, decks: { es: spanish, fr: french } } } };
  assert.deepStrictEqual(ankiTarget(two, "fr"), french);
  assert.deepStrictEqual(ankiTarget({ ...two, languages: ["de", "fr", "es"] }, "fr"), french, "a reordered list keeps its decks");
});

/* A card is made in any language, and the reader adds a deck
   for the ones they want in Anki — in the settings, or from the card's
   "choose a deck", which puts the language among them. */
test("a language without a place in the list is added with a deck of its own", () => {
  const italian = { deck: "Italienisch", noteType: "Basic", fields: { term: "Front", meaning: "Back", note: "" } };
  const wide = { languages: ["de", "es", "fr"], cards: { anki: { enabled: true, decks: { it: italian } } } };
  assert.deepStrictEqual(ankiTargets(wide), ["es", "fr", "it"]);
  assert.deepStrictEqual(ankiTarget(wide, "it"), italian);

  const added = withAnkiTarget(wide, "pt");
  assert.deepStrictEqual(ankiTargets(added), ["es", "fr", "it", "pt"]);
  assert.strictEqual(ankiConfigured(added, "pt"), false, "a deck still to be chosen");
  assert.deepStrictEqual(withAnkiTarget(wide, "it").cards.anki.decks.it, italian, "a deck already there is kept");
  assert.deepStrictEqual(ankiTargets(withAnkiTarget(wide, "de")), ["es", "fr", "it"], "never the reader's own");
});

test("the decks of a language taken off the list are kept for its return", () => {
  const french = { deck: "Französisch", noteType: "Basic", fields: { term: "Front", meaning: "Back", note: "" } };
  const s = normalizeSettings({ languages: ["de", "es"], cards: { anki: { decks: { fr: french, xx: french, other: french } } } });
  assert.deepStrictEqual(Object.keys(s.cards.anki.decks), ["fr"], "a code that is no language is dropped");
});

test("syncing after a card is kept only where it was switched on", () => {
  assert.strictEqual(normalizeSettings({ cards: { anki: { sync: true } } }).cards.anki.sync, true);
  assert.strictEqual(normalizeSettings({ cards: { anki: { sync: "yes" } } }).cards.anki.sync, false);
});

/* Every language but the reader's own, a text in one they never set
   included: no setting decides it (author 2026-11-28). */
test("a card is offered for every word not in the reader's own language", () => {
  const three = { languages: ["de", "es", "en"] };
  assert.strictEqual(offersCard(three, "de"), false, "never the reader's own");
  for (const code of ["es", "en", "fr", "nl"]) assert.strictEqual(offersCard(three, code), true, code);
  assert.strictEqual(offersCard(three, ""), false, "nor a language nobody could name");
  /* An older file's answer, "never" included, decides nothing any more. */
  assert.strictEqual(offersCard({ ...three, cards: { mode: "never" } }, "es"), true);
  assert.ok(!("mode" in normalizeSettings({ ...three, cards: { mode: "second" } }).cards));
});



test("a settings file that only ever named Anki keeps its deck", () => {
  /* The note type and the mapping were not questions that file could answer;
     they are guessed the first time the settings are opened. */
  const s = normalizeSettings({ languages: ["de", "es", "fr"], anki: { enabled: true, deck: " Spanisch 5000 " } });
  assert.strictEqual(s.cards.anki.decks.es.deck, "Spanisch 5000");
  assert.strictEqual(s.cards.anki.enabled, true);
  assert.strictEqual(s.cards.anki.decks.es.noteType, "");
});

/* Whatever its place in the list: a reader of English and Spanish whose
   one deck was the Spanish one found it under English. */
test("the one deck of an older file goes to the language it names", () => {
  const older = (anki) => normalizeSettings({ languages: ["de", "en", "es"], cards: { anki: { enabled: true, ...anki } } });
  const spanishField = older({ deck: "Vokabeln", noteType: "Wortschatz", fields: { term: "Spanisch", meaning: "Deutsch" } });
  assert.deepStrictEqual(Object.keys(spanishField.cards.anki.decks), ["es"], "by the word's field");
  const spanishDeck = older({ deck: "Spanisch", noteType: "Basic", fields: { term: "Front" } });
  assert.deepStrictEqual(Object.keys(spanishDeck.cards.anki.decks), ["es"], "by the deck's name");
  const spanishType = older({ deck: "Vokabeln", noteType: "Spanisch (beidseitig, mit Erklärung)", fields: { term: "Front" } });
  assert.deepStrictEqual(Object.keys(spanishType.cards.anki.decks), ["es"], "by the note type's name");
  const nothing = older({ deck: "Vokabeln", noteType: "Basic", fields: { term: "Front" } });
  assert.deepStrictEqual(Object.keys(nothing.cards.anki.decks), ["en"], "else the first learned language");
  const english = older({ deck: "English words", noteType: "Basic", fields: { term: "Front" } });
  assert.deepStrictEqual(Object.keys(english.cards.anki.decks), ["en"], "a name in English counts");
});

test("the one deck of an older file is the first learned language's", () => {
  const older = {
    languages: ["de", "es", "fr"],
    cards: { anki: { enabled: true, deck: "Vokabeln", noteType: "Basic", fields: { term: "Front", meaning: "Back", note: "" } } },
  };
  const s = normalizeSettings(older);
  assert.deepStrictEqual(Object.keys(s.cards.anki.decks), ["es"]);
  assert.strictEqual(ankiConfigured(s, "es"), true);
  assert.strictEqual(ankiConfigured(s, "fr"), false, "the third is asked anew");
  assert.deepStrictEqual(normalizeSettings(s), s, "read again, nothing moves");
});

test("without an endpoint the explanations are locked, not broken", () => {
  assert.strictEqual(explanationsAvailable({}), false);
  assert.strictEqual(explanationsAvailable({ endpoint: "http://127.0.0.1:1234/v1" }), true);
});

/* The key is the one thing the user configures that must not travel with the
   settings file. Normalising drops it, so a key that reached the file by hand
   or by an older version does not get written back out again. */
test("a key never survives its way through the settings", () => {
  const s = normalizeSettings({ languages: ["de", "es"], apiKey: "sk-secret", key: "sk-secret" });
  assert.strictEqual(s.apiKey, undefined);
  assert.strictEqual(s.key, undefined);
  assert.ok(!JSON.stringify(s).includes("sk-secret"));
});

test("what the settings window shows of a stored key is not the key", () => {
  assert.strictEqual(keyHint(""), "");
  assert.strictEqual(keyHint("   "), "");
  assert.strictEqual(keyHint("sk-or-v1-0123456789abcdef"), "••••cdef");
  assert.strictEqual(keyHint("abc"), "•••", "a short key gives nothing away either");
  assert.ok(!keyHint("sk-or-v1-0123456789abcdef").includes("0123456789"));
});

test("a shortcut has three states, and a cleared one stays cleared", () => {
  const kept = { accelerator: "Control+Alt+BracketLeft", label: "⌃⌥Ü" };
  assert.deepStrictEqual(normalizeSettings({ hotkey: kept }).hotkey, kept);

  /* A file that never mentioned a shortcut is a first start. */
  assert.deepStrictEqual(normalizeSettings({}).hotkey, DEFAULT_HOTKEY);

  /* Clearing the field is a decision, and the default must not creep back
     in on the next start. */
  assert.strictEqual(normalizeSettings({ hotkey: null }).hotkey, null, "a cleared field stays cleared");

  /* Anything the shell could not register falls back to the default rather
     than to nothing — nothing is a decision only the reader gets to make. */
  assert.deepStrictEqual(
    normalizeSettings({ hotkey: "Command+U" }).hotkey,
    DEFAULT_HOTKEY,
    "the plain string an older version wrote is not a combination",
  );
  assert.deepStrictEqual(normalizeSettings({ hotkey: { accelerator: "KeyL" } }).hotkey, DEFAULT_HOTKEY);
});

test("the preset combination is one the recorder itself would produce", () => {
  /* The default is written by hand, and a hand-written accelerator that the
     registration cannot parse would be a shortcut nobody ever notices is
     missing. */
  assert.ok(isHotkey(DEFAULT_HOTKEY));
  assert.strictEqual(hotkeyLabel(DEFAULT_HOTKEY, { KeyT: "T" }), "⌃⌥T");
  assert.deepStrictEqual(
    hotkeyFrom({ code: "KeyT", key: "t", ctrlKey: true, altKey: true }, { KeyT: "T" }),
    DEFAULT_HOTKEY,
    "pressing it records exactly what is preset",
  );
});

test("a language missing in every direction is named once, not four times", () => {
  /* A pair is downloaded as a language, so that is the ordinary case and the
     one the sentence has to read well for. */
  const missing = [
    { from: "de", to: "ru" }, { from: "es", to: "ru" },
    { from: "ru", to: "de" }, { from: "ru", to: "es" },
  ];
  assert.deepStrictEqual(collapsePairs(["de", "es", "ru"], missing), [{ language: "ru" }]);
});

test("a one-sided gap is spelled out next to the language that explains the rest", () => {
  const missing = [
    { from: "de", to: "ru" }, { from: "es", to: "ru" },
    { from: "ru", to: "de" }, { from: "ru", to: "es" },
    { from: "de", to: "es" },
  ];
  assert.deepStrictEqual(collapsePairs(["de", "es", "ru"], missing), [
    { language: "ru" },
    { from: "de", to: "es" },
  ]);
});

test("a single gap names no language, because none of them is the reason", () => {
  /* German is not missing: it translates into Spanish perfectly well. */
  assert.deepStrictEqual(
    collapsePairs(["de", "es", "ru"], [{ from: "de", to: "ru" }]),
    [{ from: "de", to: "ru" }],
  );
});

test("where two answers are equally true the directions are listed instead", () => {
  /* With only German and Russian configured, "German is missing" and "Russian
     is missing" say the same thing and neither helps. */
  const missing = [{ from: "de", to: "ru" }, { from: "ru", to: "de" }];
  assert.deepStrictEqual(collapsePairs(["de", "ru"], missing), missing);
});

test("a level is kept for a language that is not currently chosen", () => {
  /* The point of remembering one is that it survives a detour. Someone who
     set Spanish to C1 and then reads French for a week finds C1 again. */
  const s = normalizeSettings({ languages: ["de", "fr"], levels: { es: "C1", fr: "A2" } });
  assert.strictEqual(levelFor(s, "es"), "C1");
  assert.strictEqual(levelFor(s, "fr"), "A2");
});

test("a level that is not one is dropped, and B1 applies", () => {
  const s = normalizeSettings({ levels: { es: "Z9", xx: "B2" } });
  assert.deepStrictEqual(s.levels, {});
  assert.strictEqual(levelFor(s, "es"), DEFAULT_LEVEL);
});

test("a section is shown for a foreign text and not for the reader's own", () => {
  const s = normalizeSettings({ languages: ["de", "es"] });
  assert.strictEqual(showsSection(s, "verbs", "es"), true);
  assert.strictEqual(showsSection(s, "verbs", "de"), false, "not their own language");
  assert.strictEqual(showsSection(s, "terms", "fr"), true, "an unconfigured language is foreign too");
});

test("never shows nothing, and no answer shows the reader's own language", () => {
  const off = normalizeSettings({ languages: ["de", "es"], show: { verbs: "never", terms: "foreign" } });
  assert.strictEqual(showsSection(off, "verbs", "es"), false);
  assert.strictEqual(showsSection(off, "terms", "de"), false);
});

test("a section follows the languages the reader learns, further ones included", () => {
  const four = { languages: ["de", "es", "en"], moreLanguages: ["it"] };
  const at = (mode, code) => showsSection(normalizeSettings({ ...four, show: { verbs: mode } }), "verbs", code);
  for (const code of ["es", "en", "it"]) assert.strictEqual(at("learned", code), true, code);
  assert.strictEqual(at("learned", "de"), false);
  assert.strictEqual(at("learned", "fr"), false, "a language not learned is named only by the widest answer");
  assert.strictEqual(at("foreign", "fr"), true);
  /* An older file's places name the languages learned. */
  assert.strictEqual(normalizeSettings({ ...four, show: { verbs: "second", terms: "third" } }).show.verbs, "learned");
  assert.strictEqual(normalizeSettings({ ...four, show: { terms: "third" } }).show.terms, "learned");
});

test("an older always becomes every language for the terms, every foreign one for the verbs", () => {
  assert.strictEqual(normalizeSettings({ show: { terms: "always" } }).show.terms, "all");
  assert.strictEqual(normalizeSettings({ show: { verbs: "always" } }).show.verbs, "foreign");
  assert.strictEqual(normalizeSettings({ show: { verbs: "all" } }).show.verbs, "foreign", "no verb table of the reader's own");
});

test("all includes the reader's own language for the terms, and only the terms reach a language with no pack", () => {
  const s = (mode) => normalizeSettings({ languages: ["de", "es"], show: { verbs: mode, terms: mode } });
  assert.strictEqual(showsSection(s("all"), "terms", "de"), true);
  assert.strictEqual(showsSection(s("all"), "verbs", "de"), false);
  assert.strictEqual(showsSection(s("foreign"), "verbs", "de"), false);
  assert.strictEqual(showsSection(s("foreign"), "terms", ""), true);
  assert.strictEqual(showsSection(s("foreign"), "verbs", ""), false, "a verb table needs a pack");
  assert.strictEqual(showsSection(s("learned"), "terms", ""), false, "not a language learned"); 
});

test("the model translates first unless the reader hands the panels to the device", () => {
  assert.strictEqual(normalizeSettings({}).translator, "model");
  assert.strictEqual(normalizeSettings({ translator: "device" }).translator, "device");
  /* A value this version does not know is not a decision anybody made. */
  assert.strictEqual(normalizeSettings({ translator: "deepl" }).translator, "model");
});

test("the translation on hover is on unless switched off", () => {
  assert.strictEqual(normalizeSettings({}).glance, true);
  assert.strictEqual(normalizeSettings({ glance: false }).glance, false);
});

test("the underlines are on unless switched off", () => {
  assert.strictEqual(normalizeSettings({}).underline, true);
  assert.strictEqual(normalizeSettings({ underline: false }).underline, false);
  assert.strictEqual(normalizeSettings({ underline: "no" }).underline, true);
});

test("the window is not pinned and the app sits in the menu bar unless told otherwise", () => {
  assert.strictEqual(normalizeSettings({}).pinned, false);
  assert.strictEqual(normalizeSettings({ pinned: true }).pinned, true);
  assert.strictEqual(normalizeSettings({ closeOnBlur: false }).pinned, true);
  assert.strictEqual(normalizeSettings({ closeOnBlur: true }).pinned, false);
  assert.strictEqual(normalizeSettings({ closeOnBlur: false, pinned: false }).pinned, false);
  assert.strictEqual("closeOnBlur" in normalizeSettings({ closeOnBlur: false }), false);
  assert.strictEqual(normalizeSettings({}).fitWindow, true);
  assert.strictEqual(normalizeSettings({}).search, "system");
  assert.strictEqual(normalizeSettings({ search: "ecosia" }).search, "ecosia");
  assert.strictEqual(normalizeSettings({ search: "altavista" }).search, "system");
  assert.strictEqual(normalizeSettings({ fitWindow: false }).fitWindow, false);
  assert.strictEqual(normalizeSettings({ fitWindow: "no" }).fitWindow, true);
  /* Light, dark or as the system is; a phone's start. */
  assert.strictEqual(normalizeSettings({}).scheme, "system");
  assert.strictEqual(normalizeSettings({ scheme: "dark" }).scheme, "dark");
  assert.strictEqual(normalizeSettings({ scheme: "blue" }).scheme, "system");
  assert.strictEqual(normalizeSettings({}).phoneArea, "translation");
  assert.strictEqual(normalizeSettings({ phoneArea: "settings" }).phoneArea, "settings");
  assert.strictEqual(normalizeSettings({ phoneArea: "cards" }).phoneArea, "translation");
  /* What an earlier version was set to open on, until an area is shown. */
  assert.strictEqual(normalizeSettings({ phoneStart: "vocabulary" }).phoneArea, "vocabulary");
  assert.strictEqual(normalizeSettings({}).kept, 5);
  assert.strictEqual(normalizeSettings({ kept: 10 }).kept, 10);
  assert.strictEqual(normalizeSettings({ kept: 20 }).kept, 20);
  assert.strictEqual(normalizeSettings({ kept: 0 }).kept, 0);
  assert.strictEqual(normalizeSettings({ kept: 7 }).kept, 5);
  assert.strictEqual(normalizeSettings({ kept: "10" }).kept, 5);
  assert.strictEqual(normalizeSettings({}).withSentence, true);
  assert.strictEqual(normalizeSettings({ withSentence: false }).withSentence, false);
  assert.strictEqual(normalizeSettings({ withSentence: 0 }).withSentence, true);
  assert.strictEqual(normalizeSettings({}).nextSentence, true);
  assert.strictEqual(normalizeSettings({ nextSentence: false }).nextSentence, false);
  assert.strictEqual(normalizeSettings({ nextSentence: "no" }).nextSentence, true);
  /* A file from before the switch says nothing, and that is kept apart
     from an explicit no. */
  assert.strictEqual(normalizeSettings({}).directSelection, null);
  assert.strictEqual(normalizeSettings({ directSelection: false }).directSelection, false);
  assert.strictEqual(normalizeSettings({ directSelection: "yes" }).directSelection, null);
  assert.strictEqual(normalizeSettings({}).appIcon, "menubar");
  assert.strictEqual(normalizeSettings({ appIcon: "both" }).appIcon, "both");
  assert.strictEqual(normalizeSettings({ appIcon: "taskbar" }).appIcon, "menubar");
  /* The app icon's look: the dark, cold one the app ships with until
     another is chosen. */
  assert.strictEqual(normalizeSettings({}).iconLook, "dark-cool");
  assert.strictEqual(normalizeSettings({ iconLook: "light-warm" }).iconLook, "light-warm");
  assert.strictEqual(normalizeSettings({ iconLook: "light" }).iconLook, "dark-cool");
  globalThis.TRIGLOSA_SYSTEM = "windows";
  try {
    assert.strictEqual(normalizeSettings({}).appIcon, "both", "Windows: a taskbar button too");
    assert.strictEqual(normalizeSettings({ appIcon: "menubar" }).appIcon, "menubar", "a choice made is kept");
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("a first start reads English with Spanish and no third language", () => {
  assert.deepStrictEqual(normalizeSettings({}).languages, ["en", "es"]);
});

test("the further shortcuts start empty, and are kept or cleared like the first", async () => {
  const { HOTKEYS } = await import("../../src/settings.js");
  assert.deepStrictEqual(HOTKEYS, ["hotkey", "screenHotkey", "freshHotkey", "cardHotkey", "screenCardHotkey", "screenCopyHotkey"]);
  const first = normalizeSettings({});
  for (const key of HOTKEYS.slice(1)) assert.strictEqual(first[key], null, key);
  const kept = { accelerator: "Control+Alt+KeyK", label: "⌃⌥K" };
  assert.deepStrictEqual(normalizeSettings({ cardHotkey: kept }).cardHotkey, kept);
  assert.strictEqual(normalizeSettings({ cardHotkey: "junk" }).cardHotkey, null);
  assert.deepStrictEqual(normalizeSettings({ screenCopyHotkey: kept }).screenCopyHotkey, kept);
  assert.deepStrictEqual(normalizeSettings({ freshHotkey: null }).hotkey, DEFAULT_HOTKEY, "the first keeps its preset");
});

test("a card from the shortcut is offered in the learned languages first, starting at the one last chosen on a card", async () => {
  const { cardLanguages } = await import("../../src/settings.js");
  const three = { languages: ["de", "en", "es"] };
  const first = (one) => ({ choices: one.choices.slice(0, 2), preset: one.preset });
  assert.deepStrictEqual(first(cardLanguages(three, "de")), { choices: ["en", "es"], preset: "en" }, "own language: the first learned");
  assert.deepStrictEqual(first(cardLanguages(three, "es")), { choices: ["en", "es"], preset: "es" }, "a learned language: that one");
  assert.deepStrictEqual(cardLanguages({ ...three, cards: { language: "es" } }, "").preset, "es", "a blank card: the language last chosen");
  assert.deepStrictEqual(cardLanguages({ ...three, cards: { language: "es" } }, "de").preset, "es", "the reader's own text: likewise");
  assert.deepStrictEqual(cardLanguages({ ...three, cards: { language: "es" } }, "en").preset, "en", "a text found in a language: that one");
  const found = cardLanguages({ ...three, cards: { language: "es" } }, "fr");
  assert.deepStrictEqual({ choices: found.choices.slice(0, 3), preset: found.preset }, { choices: ["en", "es", "fr"], preset: "es" },
    "what the text is in comes next, but sets nothing where it is not learned");
  assert.strictEqual(normalizeSettings({ cards: { language: "xx-nonsense" } }).cards.language, "");
  assert.strictEqual(cardLanguages(three, "ca").preset, "en", "a neighbour of a learned one named for a word: nothing set");
  assert.strictEqual(cardLanguages({ ...three, moreLanguages: ["nl"], languages: ["de", "en", "es"] }, "nl").preset, "nl", "a learned language without a pack: that one");
  assert.strictEqual(cardLanguages({ ...three, cards: { language: "es" } }, "xx").preset, "es", "no language at all: the last chosen");
  const every = cardLanguages({ ...three, cards: { language: "fr" } }, "");
  assert.deepStrictEqual(every.choices.slice(0, 2), ["en", "es"], "every foreign language, the reader's learned first");
  assert.ok(every.choices.includes("fr") && every.choices.includes("nl") && !every.choices.includes("de"), "then all the others, never the reader's own");
  assert.strictEqual(every.preset, "fr", "and the last chosen is kept though not learned");
});

test("a language without a pack can be set as a learned one, never as the reader's own", () => {
  const set = normalizeSettings({ languages: ["de", "nl", "ja"], levels: { nl: "A2", xx: "A2" } });
  assert.deepStrictEqual(set.languages, ["de", "nl", "ja"]);
  assert.deepStrictEqual(set.levels, { nl: "A2" });
  assert.deepStrictEqual(normalizeSettings({ languages: ["nl", "de"] }).languages, DEFAULTS.languages);
  const choices = choosableLanguages("de");
  assert.ok(choices.includes("nl") && choices.includes("zh"));
  assert.ok(choices.indexOf("ar") < choices.indexOf("nl"), "the ones with a pack first");
  assert.ok(!FIRST_LANGUAGES.includes("nl"));
});

test("a language without a pack gets terms and cards by its place, and never the verbs", () => {
  const s = normalizeSettings({ languages: ["de", "nl", "es"] });
  assert.strictEqual(showsSection(s, "terms", "nl"), true);
  assert.strictEqual(showsSection(s, "verbs", "nl"), false);
  assert.strictEqual(showsSection({ ...s, show: { ...s.show, verbs: "all" } }, "verbs", "nl"), false);
  assert.strictEqual(showsSection(s, "verbs", "es"), true);
  assert.strictEqual(showsSection(s, "verbs", ""), false);
  assert.strictEqual(offersCard(s, "nl"), true);
  assert.strictEqual(levelFor({ ...s, levels: { nl: "C1" } }, "nl"), "C1");
});

test("the first steps are shown until the reader says not to", () => {
  assert.strictEqual(normalizeSettings({}).welcome, true);
  assert.strictEqual(normalizeSettings({ welcome: "no" }).welcome, true);
  assert.strictEqual(normalizeSettings({ welcome: false }).welcome, false);
});

test("a phone uses the model only with its reader's yes, and says when it was a no", () => {
  const set = { endpoint: "https://api.anthropic.com/v1", model: "m", glance: false, nextSentence: true };
  const host = "api.anthropic.com";
  const allowed = phoneSettings({ ...set, modelConsent: { host, allowed: true } });
  assert.strictEqual(allowed.endpoint, set.endpoint);
  assert.ok(!allowed.modelDeclined);
  /* The hover is a finger held on a word there, always on. */
  assert.deepStrictEqual([allowed.glance, allowed.nextSentence], [false, false]);
  for (const modelConsent of [{ host, allowed: false }, { host: "openrouter.ai", allowed: true }, undefined]) {
    const withheld = phoneSettings({ ...set, modelConsent });
    assert.strictEqual(withheld.endpoint, "", JSON.stringify(modelConsent));
    assert.strictEqual(withheld.modelDeclined, true, "a model is set up, and not allowed");
  }
  const none = phoneSettings({ ...set, endpoint: "" });
  assert.ok(!none.modelDeclined, "nothing set up is nothing declined");
});

test("each learned language has its own rules for its reviews, any whole number a day", async () => {
  const { LEARN_RULES, learnRules } = await import("../../src/settings.js");
  const s = normalizeSettings({ learn: { languages: { es: { newPerDay: 12, reviewsPerDay: 150, direction: "produce" },
    fr: { newPerDay: -3, reviewsPerDay: 2.5, direction: "up" } } } });
  assert.deepStrictEqual(learnRules(s, "es"), { direction: "produce", newPerDay: 12, reviewsPerDay: 150, ownFirst: true });
  assert.strictEqual(learnRules(normalizeSettings({ learn: { languages: { es: { ownFirst: false } } } }), "es").ownFirst, false);
  assert.deepStrictEqual(learnRules(s, "fr"), LEARN_RULES, "what is no rule falls back");
  assert.deepStrictEqual(learnRules(normalizeSettings({}), "it"), LEARN_RULES);
  assert.deepStrictEqual([LEARN_RULES.newPerDay, LEARN_RULES.reviewsPerDay], [3, 30]);
  /* New cards may be preset not to be learned at all (author 2026-11-19). */
  assert.strictEqual(learnRules(normalizeSettings({ learn: { languages: { es: { direction: "off" } } } }), "es").direction, "off");
});

test("the vocabulary's reminders are on unless switched off, each on its own", () => {
  const fresh = normalizeSettings({});
  assert.strictEqual(fresh.learn.trayCount, true);
  /* Example sentences on a card made as it comes in (author 2026-12-06). */
  assert.strictEqual(fresh.learn.cardExamples, true);
  assert.strictEqual(normalizeSettings({ learn: { cardExamples: false } }).learn.cardExamples, false);
  const off = normalizeSettings({ learn: { trayCount: false } });
  assert.strictEqual(off.learn.trayCount, false);
  /* Words said aloud in the reviews (author 2026-11-23), on unless
     switched off. */
  assert.strictEqual(fresh.learn.speak, true);
  assert.strictEqual(normalizeSettings({ learn: { speak: false } }).learn.speak, false);
});

test("a field written in while a sync came keeps the reader's value and what the sync brought", () => {
  const drawn = { learn: { autoHide: true, languages: { es: { fresh: 10, reviews: 100 } } }, scheme: "auto" };
  const now = { learn: { autoHide: false, languages: { es: { fresh: 10, reviews: 100 } } }, scheme: "auto", sync: { stamps: { learning: 9 } } };
  const next = { learn: { autoHide: true, languages: { es: { fresh: 25, reviews: 100 } } }, scheme: "auto" };
  assert.deepStrictEqual(changedOnto(now, drawn, next),
    { learn: { autoHide: false, languages: { es: { fresh: 25, reviews: 100 } } }, scheme: "auto", sync: { stamps: { learning: 9 } } });
  /* Nothing changed on the page: the settings as they stand. */
  assert.strictEqual(changedOnto(now, drawn, drawn), now);
  /* A list is one value. */
  assert.deepStrictEqual(changedOnto({ languages: ["de", "es"] }, { languages: ["de", "en"] }, { languages: ["de", "fr"] }), { languages: ["de", "fr"] });
});

/* Further languages (author 2026-11-28): learned, never a panel. */
test("further learned languages follow the third, are never one of the three, and get cards where every learned one does", () => {
  const four = normalizeSettings({ languages: ["de", "es", "en"], moreLanguages: ["fr", "EN", "fr", "xx", "it", "de"] });
  assert.deepStrictEqual(four.languages, ["de", "es", "en"], "the panels as before");
  assert.deepStrictEqual(four.moreLanguages, ["fr", "it"]);
  assert.deepStrictEqual(learnedLanguages(four), ["es", "en", "fr", "it"]);
  assert.deepStrictEqual(readerLanguages(four), ["de", "es", "en", "fr", "it"]);
  assert.deepStrictEqual(normalizeSettings({ languages: ["de", "es"], moreLanguages: ["fr"] }).moreLanguages, [], "not without a third");
  assert.deepStrictEqual(normalizeSettings(undefined).moreLanguages, []);
  assert.strictEqual(offersCard(four, "fr"), true);
  assert.deepStrictEqual(cardLanguages(four).choices.slice(0, 4), ["es", "en", "fr", "it"], "a blank card offers them first");
  assert.deepStrictEqual(ankiTargets(four), ["es", "en", "fr", "it"]);
  assert.strictEqual(levelFor({ ...four, levels: { fr: "A2" } }, "fr"), "A2");
});

test("at C2 the verb forms are neither asked nor drawn", () => {
  const s = { languages: ["de", "es", "en"], levels: { es: "C2", en: "C1" }, show: { verbs: "foreign", terms: "foreign" } };
  assert.strictEqual(showsSection(s, "verbs", "es"), false);
  assert.strictEqual(showsSection(s, "verbs", "en"), true);
  assert.strictEqual(showsSection(s, "terms", "es"), true, "the terms still");
});
