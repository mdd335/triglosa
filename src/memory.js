/* The word memory: what the reader said they know, and what they are
   learning, one list for every language.

   A word counts in its dictionary form, without the article a card puts in
   front of it, and is found by what its card says: each form it lists — a
   person's two ("der Lehrer / die Lehrerin"), forms the reader lists apart
   ("sucio, sucia") — and every form it was met in. Nothing is kept behind
   the reader's back (author 2026-11-19): a card's word is its base form
   where Triglosa wrote it, and where the reader wrote another the card
   says what the base form would be. A word met in a text is found by its
   own base form, which whoever asks hands over (`bases`). Letter case does
   not tell two words apart, accents do ("como", "cómo").

   Everything is plain data and every function hands back a new memory, so
   the file it lives in (platform/memory.js) is written from one value. Each
   entry carries when it last changed and is never removed, only marked
   removed: two copies of the list can then be laid over each other entry by
   entry (merge), which is what syncing two devices needs. */

import { bareInfinitive, languagePack, withoutArticle, wordSet } from "./languages/index.js";
import { containsWord, stripDiacritics } from "./text.js";
import { LEVELS, isNew, levelOf } from "./schedule.js";
import { cardOf, meaningList, thirdOf } from "./card.js";
import { MAX_EXAMPLES, MAX_MEANINGS } from "./examples.js";

export const VERSION = 1;

/* A word on the list is being learned — it has a card — or is only kept
   out of the terms of a reading, because the reader said so. A word being
   learned is still a term wherever it is met, unless it is hidden as well:
   the two are apart, and a word may be both. */
export const KNOWN = "known";
export const LEARNING = "learning";
/* Not a state of its own: every word kept out of the terms, with a card or
   without. */
export const HIDDEN = "hidden";

/* The two ways a word is asked: from the language being learned into the
   reader's own, and back. A word's own choice, else the reader's preset
   for its language (`preset`, settings.js's learnRules). */
export const WAYS = ["recognize", "produce"];
export function waysOf(entry, preset = "both") {
  const chosen = entry?.direction || preset;
  return chosen === "both" ? WAYS : WAYS.includes(chosen) ? [chosen] : WAYS;
}

/* How well a word sits: the ways it is asked now on average, rounded
   down, a way not begun yet as nothing (author 2026-11-26). A way switched
   off keeps its answers but no longer counts: never asked again, it would
   hold the bars where it stopped. One switched on counts at once: a word
   known one way is not known both. The average, not the weaker way: the
   bars only tell the reader where a word stands — each way is asked by
   its own schedule — and a word read with ease shows it while it is still
   hard to write; rounded down, the four bars still need both ways to sit.
   A word asked at all shows one bar at least, so its first answer, before
   its other way's turn has come, is not drawn as nothing. */
export function levelOfEntry(entry, preset = "both") {
  const cards = entry?.cards || {};
  const ways = waysOf(entry, preset).map((way) => cards[way]);
  if (!ways.some((card) => card && !isNew(card))) return 0;
  return Math.max(1, Math.floor(ways.reduce((sum, card) => sum + levelOf(card), 0) / ways.length));
}

/* A word being learned on the last of its steps, its four bars full (its
   memory holding half a year), sits, and leaves the terms by itself (author
   2026-11-16, the last step 2026-11-23) — unless the reader showed it
   again, which `hidden: false` keeps. `auto` is the setting that says
   whether this happens at all. */
export const SETTLED = LEVELS - 1;
export const settles = (entry, preset = "both") => !!entry && entry.state === LEARNING && levelOfEntry(entry, preset) >= SETTLED;
export const hiddenBySitting = (entry, auto = true, preset = "both") =>
  auto && !!entry && entry.state === LEARNING && entry.hidden === undefined && settles(entry, preset);
/* A word not learned is out of the terms unless the reader showed it
   (`hidden: false`, a word with a card no longer learned). */
export const isHidden = (entry, auto = true, preset = "both") =>
  !!entry && ((entry.state === KNOWN && entry.hidden !== false) || entry.hidden === true || hiddenBySitting(entry, auto, preset));

/* Which way a word is asked: from the language being learned into the
   reader's own, the other way round, or both. */
export const DIRECTIONS = ["both", "recognize", "produce"];

export const emptyMemory = () => ({ version: VERSION, words: {} });

/* A form as it is compared: the kind of space between two words says
   nothing about which word it is. Accents do. Letter case does only in a
   language that writes its nouns with a capital (author 2026-11-19:
   "Essen" and "essen" are two words); a capital opening a sentence there
   is undone by the base form, and by `sentenceStartsLowered` in a text. */
const capitalised = (language) => !!language && !!languagePack(language).capitalisesNouns;
export const folded = (text, language = "") => {
  const plain = String(text || "").normalize("NFC").replace(/[’‘ʼ]/g, "'").replace(/\s+/g, " ").trim();
  return capitalised(language) ? plain : plain.toLowerCase();
};

/* A text with the first letter of each sentence made small, beside it as
   it stands: where case counts, a known word opening a sentence is
   still found. */
const sentenceStartsLowered = (text) =>
  text.replace(/(^|[.!?…:]\s+|["„“«»(]\s*)(\p{Lu})/gu, (all, before, letter) => before + letter.toLowerCase());

/* Every form a word is found by: without the article, and without the
   particle a dictionary puts before a verb ("to"); each form it lists — a
   person in both ("der Lehrer / die Lehrerin", "el/la colega"), forms the
   reader listed apart by a comma or a semicolon ("sucio, sucia") — under
   each. An ending written after a word ("profesor, -a") is no form; one
   written first is the word itself, a suffix learned as one ("-jährig"). */
export function headwordsOf(language, word) {
  const heads = [];
  for (const { bare } of writtenForms(language, word)) {
    const head = folded(bareInfinitive(language, bare), language);
    if (head && !heads.includes(head)) heads.push(head);
  }
  return heads;
}

/* An ending written after a slash ("medio/a", "Lehrer/in"): the word
   before it is the first form, written out; how the ending joins it is the
   language's, so the second form is not made up here. */
const SLASHED_ENDING = /^([\p{L}\p{M}]{3,})\/-?(\p{Ll}{1,3})$/u;

/* The forms a word is written in, each without its article (`bare`),
   whether one stood before it, and whether an ending stood after it. */
function writtenForms(language, word) {
  const articles = language ? wordSet(language, "articles") : new Set();
  const isArticle = (one) => articles.has(stripDiacritics(one).toLowerCase());
  return String(word || "").split(/\s*[,;]\s+|\s+\/\s+/).map((part) => part.trim())
    .filter((part, index) => part && (index === 0 || !/^[-–]/.test(part)))
    .map((part) => {
      const shared = part.replace(/^(\S+)\/(\S+)\s+(?=\S)/, (all, one, other) => (isArticle(one) && isArticle(other) ? "" : all));
      const bare = withoutArticle(language, shared);
      const ending = bare.match(SLASHED_ENDING);
      return { bare: ending ? ending[1] : bare, articled: bare !== part, ended: !!ending };
    });
}

/* Whether a word as written names a noun (author 2026-12-06): yes where an
   article stands before it ("el medio", "el/la colega"); no where it is
   written in two forms or more without one, in a language whose headwords
   name a noun's article — an adjective's forms ("medio / media", "medio/a",
   "sucio, sucia"), since a person's two forms are written with theirs; null
   where the spelling cannot tell, and where a capital may be a noun's
   ("Lehrer, Lehrerin"). */
export function writtenAsNoun(language, word) {
  if (!language) return null;
  const forms = writtenForms(language, word);
  if (forms.some((form) => form.articled)) return true;
  const pack = languagePack(language);
  if (!pack.definiteArticles || (forms.length < 2 && !forms[0]?.ended)) return null;
  const lead = forms[0].bare.charAt(0);
  return pack.capitalisesNouns && lead !== lead.toLowerCase() ? null : false;
}

/* Whether a word met in a reading is a noun: by an article written before
   it, else by the class the reading named (`kind`); null where neither
   says. */
export function nounAsMet(language, words, kind = "") {
  if ([words].flat().some((word) => word && writtenAsNoun(language, word) === true)) return true;
  return kind ? kind === "noun" || kind === "proper noun" : null;
}

/* Whether a card on its way from a reading's row is a noun, as the row
   knew it: the class the row named (`kind`) belongs to the row's language
   (`language`), which may be another than the card's word's. */
export const cardNoun = (card, { language = card.termLanguage, kind = "" } = {}) =>
  nounAsMet(card.termLanguage, [card.seen, card.term], language === card.termLanguage ? kind : "");

/* The first of them: what a word is compared by where one form is wanted. */
export const headwordOf = (language, word) => headwordsOf(language, word)[0] || "";

/* Every form an entry is found by: the forms its word lists, the forms it
   was met in. */
export const formsOf = (entry) =>
  [...new Set([...headwordsOf(entry.language, entry.word), ...(entry.forms || [])].filter(Boolean))];

/* An entry's id: its word as written, whole, its article with it — "el
   gato" and "gato" are two entries the reader may keep apart (author
   2026-12-06); they are found by each other's forms all the same
   (entryWith). Folded as words are compared, the article small. */
export const wordId = (language, word) => {
  const whole = String(word || "").trim();
  const bare = withoutArticle(language, whole);
  return `${language}:${folded(whole.slice(0, whole.length - bare.length).toLowerCase() + bare, language)}`;
};

/* What a file holds, made safe: a file from a newer version, or one written
   half, must not break the window — an entry that cannot be read is left
   out, and the rest stands. */
export function normalizeMemory(stored) {
  const memory = emptyMemory();
  const words = stored && typeof stored === "object" && stored.words && typeof stored.words === "object" ? stored.words : {};
  for (const entry of Object.values(words)) {
    if (!entry || typeof entry !== "object") continue;
    const language = typeof entry.language === "string" ? entry.language : "";
    const word = typeof entry.word === "string" ? entry.word.trim() : "";
    if (!language || !headwordOf(language, word)) continue;
    const clean = {
      ...entry,
      language,
      word,
      state: entry.state === LEARNING ? LEARNING : KNOWN,
      forms: [...new Set((Array.isArray(entry.forms) ? entry.forms : []).map((one) => folded(one, language)).filter(Boolean))],
      added: Number(entry.added) || 0,
      changed: Number(entry.changed) || Number(entry.added) || 0,
    };
    if (Number(entry.edited)) clean.edited = Number(entry.edited);
    else delete clean.edited;
    const marks = (list) => (Array.isArray(list) ? list : [])
      .filter((one) => Array.isArray(one) && typeof one[0] === "string" && Number.isFinite(one[1]));
    const undone = marks(entry.undone);
    if (undone.length) clean.undone = undone;
    else delete clean.undone;
    const read = marks(entry.read);
    if (read.length) clean.read = read;
    else delete clean.read;
    if (entry.removed) clean.removed = true;
    else delete clean.removed;
    if (entry.imported === true) clean.imported = true;
    else delete clean.imported;
    /* The word pack an imported word came in: a name, nothing else. */
    const pack = clean.imported ? packName(entry.pack) : "";
    if (pack) clean.pack = pack;
    else delete clean.pack;
    if (!entry.removed || !Number(entry.removedAt)) delete clean.removedAt;
    if (typeof entry.meaningLanguage !== "string" || !entry.meaningLanguage) delete clean.meaningLanguage;
    delete clean.base;
    memory.words[wordId(language, word)] = clean;
  }
  return memory;
}

/* The entry a word has, removed ones not counted. */
export function entryFor(memory, language, word) {
  const entry = memory.words[wordId(language, word)];
  return entry && !entry.removed ? entry : null;
}

/* Every entry of one language still on the list, the newest first. */
export const entriesIn = (memory, language) =>
  Object.values(memory.words)
    .filter((entry) => !entry.removed && entry.language === language)
    .sort((a, b) => b.added - a.added || a.word.localeCompare(b.word));

/* What an answer changes of an entry: its cards and the answers taken
   back. Every other part is the word as the reader made it, and `edited`
   says when that last changed — `changed` says when anything did. Two
   copies of the list take the word from the copy edited last and the
   answers from both (merge). */
const ANSWER_PARTS = new Set(["cards", "undone", "read"]);
export const editedOf = (entry) => entry?.edited || entry?.changed || 0;

/* Puts a word on the list, or changes the one that is there: its state,
   and whatever else is handed over (`meanings`, later its card). `seen` is
   the form the reader met it in, kept beside the others. A word already
   being learned is not turned into a known one by being met again — only
   `state` given says so. */
export function withWord(memory, { language, word, seen = "", state, now = Date.now(), ...rest }) {
  const id = wordId(language, word);
  if (!language || id.endsWith(":")) return memory;
  const old = memory.words[id];
  const fresh = !old || old.removed;
  const heads = headwordsOf(language, fresh ? word : old.word);
  const forms = new Set(fresh ? [] : old.forms);
  for (const one of [seen].flat()) {
    const met = folded(one, language);
    if (met && !heads.includes(met) && !heads.includes(headwordOf(language, one))) forms.add(met);
  }
  const entry = {
    ...(fresh ? { added: now } : old),
    ...rest,
    language,
    word: fresh ? String(word).trim() : old.word,
    state: state || (fresh ? KNOWN : old.state),
    forms: [...forms],
    changed: now,
    ...(fresh || state || Object.keys(rest).some((key) => !ANSWER_PARTS.has(key)) ? { edited: now } : {}),
  };
  delete entry.removed;
  delete entry.removedAt;
  return { ...memory, words: { ...memory.words, [id]: entry } };
}

/* A word with its card: being learned from now on, under the word the card
   names. `card` is the card's parts (card.js) — `meanings`, `note`, `examples`, … — and
   `seen` the forms it was met in. A card that stood under another word
   (`from`, its entry's id) moves: the reader corrected the word, and what
   was learned of it stays with it. A word that was only hidden stays
   hidden. */
export function withCard(memory, { language, word, base, card = {}, seen = [], from = "", now = Date.now() }) {
  const id = wordId(language, word);
  if (!language || id.endsWith(":")) return memory;
  const moved = from && from !== id && memory.words[from] && !memory.words[from].removed ? memory.words[from] : null;
  let next = memory;
  /* A word only hidden under another form ("sucia", hidden from a reading)
     goes into the card's entry ("sucio"): one word, one entry. */
  const alone = entryWith(memory, language, [word], base ? [base] : []);
  const absorbed = alone && !keptAsCard(alone) && wordId(alone.language, alone.word) !== id && wordId(alone.language, alone.word) !== from ? alone : null;
  if (absorbed) {
    next = { ...next, words: { ...next.words, [wordId(absorbed.language, absorbed.word)]: { ...absorbed, removed: true, changed: now, edited: now } } };
  }
  if (moved) {
    const { language: _l, word: _w, added, changed: _c, ...kept } = moved;
    const there = next.words[id];
    next = { ...next, words: { ...next.words,
      [from]: { ...moved, removed: true, changed: now, edited: now },
      ...(!there || there.removed ? { [id]: { ...kept, language, word, added, changed: now, edited: now } } : {}) } };
  }
  /* A word the reader had hidden stays hidden with its card: making a card
     says the word is to be learned, not that it is to be shown again. */
  const was = next.words[id];
  const hidden = (was && !was.removed && was.state === KNOWN) || absorbed ? { hidden: true } : {};
  const met = [seen, moved?.word, moved?.forms, absorbed?.word, absorbed?.forms].flat().filter(Boolean);
  next = withWord(next, { language, word, seen: met, state: LEARNING, now, note: "", ...hidden, ...card });
  /* The card says how its word is written. */
  return { ...next, words: { ...next.words, [id]: { ...next.words[id], word: String(word).trim() } } };
}

/* A word only hidden written anew as a dictionary writes it (author
   2026-11-19): "Lehrerin", hidden from a reading, becomes "der Lehrer /
   die Lehrerin", which the reader sees on its page and which finds both.
   Nothing changes where another entry stands under that word already. */
export function withWordRenamed(memory, { language, word, to, now = Date.now() }) {
  const from = wordId(language, word);
  const id = wordId(language, to);
  const old = memory.words[from];
  const there = memory.words[id];
  if (!old || old.removed || keptAsCard(old) || !String(to || "").trim()) return memory;
  if (from === id) return { ...memory, words: { ...memory.words, [id]: { ...old, word: String(to).trim(), changed: now, edited: now } } };
  if (there && !there.removed) return memory;
  const forms = [...new Set([...old.forms, folded(withoutArticle(language, old.word), language)])]
    .filter((form) => !headwordsOf(language, to).includes(form));
  return { ...memory, words: { ...memory.words,
    [from]: { ...old, removed: true, changed: now, edited: now },
    [id]: { ...old, word: String(to).trim(), forms, added: old.added, changed: now, edited: now } } };
}

/* A card written in another language (`card.meaningLanguage`) than the
   kept one's (`language`), joined: its meanings, three at most with those
   already there, into the kept card's third language where that is the
   card's language or missing; nothing else of it. */
function joinedInThird(entry, card, language) {
  const kept = joinedCard(entry, { meaningLanguage: language });
  const third = thirdOf(entry);
  if (third && third.language !== card.meaningLanguage) return kept;
  const same = (one) => one.text.toLowerCase();
  const had = third ? meaningList(third.meanings) : [];
  const meanings = [...had];
  for (const line of meaningList(card.meanings)) {
    if (meanings.length < MAX_MEANINGS && !meanings.some((there) => same(there) === same(line))) meanings.push(line);
  }
  if (meanings.length === had.length) return kept;
  return { card: { ...kept.card, third: { language: card.meaningLanguage, meanings } }, added: true };
}

/* A card made anew for a word whose card is already kept (author
   2026-11-18) — not the one being corrected (`from`): the stored card,
   or null: by the forms the word shows and the forms it was met in, never
   by a base form alone (author 2026-11-19), which only suggests it. */
export function cardAlreadyKept(memory, { language, word, from = "" }) {
  /* "el medio" is no card kept as "medio / media" (writtenAsNoun). */
  const there = entryWith(memory, language, [word], [], { noun: writtenAsNoun(language, word) });
  return there && keptAsCard(there) && wordId(there.language, there.word) !== from ? there : null;
}

/* What a card made again brings, joined to the card that is kept: nothing
   kept is lost or changed — not its answers, notes or memory hook — a
   meaning or example it lacks is added, three of each at most, and what it
   has no part for yet is taken. `added` says whether anything came. A
   card written in another language than the kept one's meanings (the
   reader changed their first language in between) brings its meanings
   alone, as the kept card's third language — where it has none yet or
   has that one (author 2026-12-11); a third in another language is kept
   and nothing comes. */
export function joinedCard(entry, card) {
  const language = meaningLanguageOf(entry, card.meaningLanguage);
  if (card.meaningLanguage && language && card.meaningLanguage !== language) return joinedInThird(entry, card, language);
  const same = (one) => one.text.toLowerCase();
  const had = meaningList(entry.meanings);
  const meanings = [...had];
  for (const line of meaningList(card.meanings)) {
    if (meanings.length < MAX_MEANINGS && !meanings.some((there) => same(there) === same(line))) meanings.push(line);
  }
  const bare = (one) => String(one || "").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
  const context = entry.context?.sentence || entry.context?.translation ? entry.context : card.context;
  const examples = Array.isArray(entry.examples) ? [...entry.examples] : [];
  for (const one of Array.isArray(card.examples) ? card.examples : []) {
    if (!(one?.text || one?.translation) || examples.length >= MAX_EXAMPLES) continue;
    /* A translation with no sentence is told apart by its translation. */
    const which = (there) => bare(there?.text) || (there?.translation ? `\0${bare(there.translation)}` : "");
    if ([...examples, { text: context?.sentence }].some((there) => which(there) && which(there) === which(one))) continue;
    examples.push(one);
  }
  const kept = (name) => (String(entry[name] ?? "").trim() ? entry[name] : card[name]);
  const joined = {
    ...card,
    meanings,
    note: String(entry.note || "").trim() ? entry.note : String(card.note ?? entry.note ?? ""),
    termNote: kept("termNote"),
    hook: kept("hook"),
    third: thirdOf(entry) || card.third,
    context,
    examples,
    direction: entry.direction || card.direction,
    ...(language ? { meaningLanguage: language } : {}),
  };
  const added = meanings.length !== had.length || examples.length !== (entry.examples?.length || 0)
    || ["note", "termNote", "hook"].some((name) => !String(entry[name] ?? "").trim() && String(joined[name] ?? "").trim())
    || (!entry.context?.sentence && !entry.context?.translation && !!(context?.sentence || context?.translation))
    || (!thirdOf(entry) && !!thirdOf(card));
  return { card: joined, added };
}

/* Of two words' cards, way by way, the one further on: the higher level,
   then the longer memory, then the one answered more often. */
export function furtherCards(kept = {}, other = {}) {
  const rank = (card) => [card ? levelOf(card) : -1, card?.stability || 0, card?.reps || 0];
  const ahead = (a, b) => {
    const [x, y] = [rank(a), rank(b)];
    const at = x.findIndex((value, index) => value !== y[index]);
    return at >= 0 && x[at] > y[at];
  };
  const cards = { ...kept };
  for (const [way, card] of Object.entries(other || {})) if (ahead(card, kept?.[way])) cards[way] = card;
  return cards;
}

/* A card kept as the card window and the phone's sheet keep one: a new
   word's as it is, a word's already kept joined to it. `outcome` says
   which: "new", "added", or "same" where it brought nothing. */
/* Whether a word may be kept apart from the card it was found under:
   wherever it is written otherwise, its article included (author
   2026-12-06: Triglosa may join two words spelled alike, "el medio" and
   "medio / media", "gato" and "el gato"), so that its own entry is
   another's. Never where the two share their entry ("el gato", "El gato").
   Joining stays what happens unless the reader says. */
export const separable = (language, word, kept) =>
  !!headwordOf(language, word) && wordId(language, word) !== wordId(language, kept.word);

export function keptCard(memory, args) {
  const found = cardAlreadyKept(memory, args);
  /* Kept apart by the reader (`apart`): a card of its own, and its forms
     no longer met by the kept card. */
  const apart = !!found && !!args.apart && separable(args.language, args.word, found);
  const there = apart ? null : found;
  if (apart) {
    const gone = new Set(lookupForms(args.language, args.word));
    const id = wordId(found.language, found.word);
    memory = { ...memory, words: { ...memory.words, [id]: { ...found, forms: (found.forms || []).filter((form) => !gone.has(form)) } } };
  }
  if (!there) {
    const made = withCard(memory, args);
    /* Kept but not learned (`learn: false`): in the vocabulary as a word
       whose learning stopped, in the terms as it was before. */
    if (args.learn !== false) return { memory: made, outcome: "new" };
    const entry = made.words[wordId(args.language, args.word)];
    return { memory: withLearning(made, { language: args.language, word: args.word, on: false, shown: entry?.hidden !== true, now: args.now }), outcome: "new" };
  }
  /* Joined under the kept card's own word and base form, whatever this one
     wrote: the word a card was corrected into (`from`) goes into it, and
     of the two cards' progress the further one is kept, way by way
     (author 2026-11-23), with its answers. */
  const joined = joinedCard(there, args.card || {});
  const added = joined.added;
  const before = args.from && args.from !== wordId(there.language, there.word) ? memory.words[args.from] : null;
  const card = before?.cards ? { ...joined.card, cards: furtherCards(there.cards, before.cards) } : joined.card;
  const kept = withCard(memory, { ...args, word: there.word, base: undefined, card,
                                  seen: [args.seen, args.word].flat().filter(Boolean) });
  return { memory: kept, outcome: added || args.from ? "added" : "same" };
}

/* Whether a word has a card: it is being learned, or was. A word only said
   to be known has none. */
export const hasCard = (entry) => !!entry && typeof entry.note === "string";

/* A word on the list only for being hidden: never learned, nothing on its
   card but its word and meaning. Every word on the list has a card (author
   2026-11-23), a hidden one with its learning off, so a hidden word is
   learned from its page alone; but a card made for it takes its place
   without a word, as it took a word without a card, and shown again it
   leaves the list. Words from before, without a card, are such words too. */
export const onlyHidden = (entry) => !!entry && entry.state === KNOWN && !entry.cards
  && !["note", "termNote", "hook"].some((name) => String(entry[name] ?? "").trim())
  && !entry.examples?.length && !entry.context?.sentence && !entry.context?.translation && !thirdOf(entry);

/* A card the reader made or learned: not one a hidden word has alone. */
export const keptAsCard = (entry) => hasCard(entry) && !onlyHidden(entry);

/* Every word on the list a card, its learning off where it has none — but
   never in the reader's own language, which no card is in. Handed back
   unchanged where every word has one. */
export function everyWordACard(memory, reader, now = Date.now()) {
  let words = null;
  for (const [id, entry] of Object.entries(memory.words)) {
    if (entry.removed || hasCard(entry) || entry.language === reader) continue;
    words = words || { ...memory.words };
    words[id] = { ...entry, note: "", meaningLanguage: entry.meaningLanguage || reader, ...(entry.state === KNOWN && entry.hidden === undefined ? { hidden: true } : {}), changed: now, edited: now };
  }
  return words ? { ...memory, words } : memory;
}

/* The language a card's meanings, notes and translated examples are
   written in: the reader's first language when it was made, kept with it,
   so that a reader who changes theirs keeps cards that can still be read
   and asked — and new ones come in the new language. A card from before
   it was kept is in the reader's present one (`reader`). */
export const meaningLanguageOf = (entry, reader = "") => entry?.meaningLanguage || reader;

/* A card's meanings as lines, the reader's own first: what the vocabulary's
   list shows of a word, and a reading's menu for answering it. */
export const sensesOf = (entry, reader) => meaningList(ownMeaningsFirst(entry, reader).meanings).map((line) => line.text);

/* A card as it is shown and asked: where its meanings are in another
   language than the reader's own and its third language is the reader's
   own — a card kept from before the first language changed, given the new
   one's meanings since — those are its meanings, and the written ones its
   third language. Nothing stored changes: the form, Anki and sync go by
   the card as kept. Otherwise the card as it is. */
export function ownMeaningsFirst(entry, reader = "") {
  const third = thirdOf(entry);
  const written = meaningLanguageOf(entry, reader);
  if (!reader || !third || third.language !== reader || written === reader) return entry;
  const had = meaningList(entry.meanings);
  return {
    ...entry,
    meanings: meaningList(third.meanings),
    meaningLanguage: reader,
    third: had.length && written ? { language: written, meanings: had } : undefined,
  };
}

/* The other words of the entry's language that share a meaning with it, as
   the reviews show their meanings — asked for the word, the reader cannot
   tell which of them is meant.
   Meanings are the same written alike but for spacing and closing
   punctuation, and for case where their language does not write its nouns
   with a capital ("Essen" and "essen" are two words, as in the
   vocabulary); only in one language. The newest first. */
export function sharingAMeaning(memory, entry, reader = "") {
  const own = ownMeaningsFirst(entry, reader);
  const language = meaningLanguageOf(own, reader);
  const plain = (line) => folded(line.text.replace(/[\s;,.!?…]+$/u, ""), language);
  const senses = new Set(meaningList(own.meanings).map(plain).filter(Boolean));
  if (!senses.size) return [];
  return entriesIn(memory, entry.language)
    .filter((other) => {
      const card = ownMeaningsFirst(other, reader);
      return other.word !== entry.word && meaningLanguageOf(card, reader) === language
        && meaningList(card.meanings).some((line) => senses.has(plain(line)));
    })
    .map((other) => other.word);
}

/* Whether two words are written all but alike (author 2026-12-14): one
   letter changed, put in or left out, inside the word — not its first
   (Baum, Raum: heard apart at once) and not in its last two, where a
   language's endings make kin of every word (hijo, hija). The shorter at
   least four letters. Measured on invented vocabularies of 500 to 1000
   words in seven languages: about one word in twenty-five gets a line, a
   German one in eleven (llegar/llevar, Gesicht/Gewicht, рука/река). */
export function writtenAlike(one, other) {
  let [a, b] = one.length <= other.length ? [one, other] : [other, one];
  if (a.length < 4 || b.length - a.length > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  if (start === a.length || start === 0 || /\s/u.test(b[start - 1])) return false;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && a[endA] === b[endB]) {
    endA--;
    endB--;
  }
  return endA <= start && endB <= start && start < b.length - 2;
}

/* The other words of the vocabulary written all but alike to `entry`'s,
   leaving out those the reader set aside for it (`notConfused`). */
export function confusableWith(memory, entry) {
  const bare = (one) => [...withoutArticle(one.language, one.word).normalize("NFC").toLowerCase()];
  const own = bare(entry);
  const aside = new Set(entry.notConfused || []);
  return entriesIn(memory, entry.language)
    .filter((other) => other.word !== entry.word && !aside.has(other.word) && writtenAlike(own, bare(other)));
}

/* Every card that does not yet say which language its meanings are in
   takes `reader`'s — on a start, before the first language changes, and
   before a sync lays another device's choice over this one's. Handed back
   unchanged where every card says it. */
export function withMeaningLanguages(memory, reader) {
  if (!reader) return memory;
  let words = null;
  for (const [id, entry] of Object.entries(memory.words)) {
    if (entry.removed || !hasCard(entry) || entry.meaningLanguage) continue;
    words = words || { ...memory.words };
    words[id] = { ...entry, meaningLanguage: reader };
  }
  return words ? { ...memory, words } : memory;
}

/* How many cards there are of each language their meanings are written
   in, the reader's own included: `{ de: 412, en: 3 }`. */
export function meaningLanguagesIn(memory, reader = "") {
  const counts = {};
  for (const entry of Object.values(memory?.words || {})) {
    if (entry.removed || !keptAsCard(entry)) continue;
    const code = meaningLanguageOf(entry, reader);
    if (code) counts[code] = (counts[code] || 0) + 1;
  }
  return counts;
}

/* Every language a card is kept in but the reader's own, alphabetical by
   code: the settings give each its rules, whether or not it is still in
   the reader's list of languages. */
export const cardLanguagesIn = (memory, own = "") =>
  [...new Set(Object.values(memory?.words || {}).filter((entry) => !entry.removed && hasCard(entry)).map((entry) => entry.language))]
    .filter((code) => code && code !== own).sort();

/* A word pack's name as kept: one line, trimmed, of a length a list can
   show, cut between characters as a reader sees them (a flag is one);
   "" for none. */
const LETTERS = new Intl.Segmenter(undefined, { granularity: "grapheme" });
export const packName = (name) => {
  if (typeof name !== "string") return "";
  const one = name.replace(/\s+/g, " ").trim();
  return [...LETTERS.segment(one)].slice(0, 80).map((part) => part.segment).join("").trim();
};

/* The word packs of a language, the one last brought in first. */
export function packsIn(memory, language) {
  const latest = new Map();
  for (const entry of Object.values(memory?.words || {})) {
    if (entry.removed || entry.language !== language || !entry.pack) continue;
    latest.set(entry.pack, Math.max(latest.get(entry.pack) || 0, entry.added || 0));
  }
  return [...latest].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}

/* Every language holding a word that came by an import (`imported`,
   exchange.js), for the settings' switch that puts the others first. */
export const importedLanguagesIn = (memory) =>
  [...new Set(Object.values(memory?.words || {}).filter((entry) => !entry.removed && entry.imported).map((entry) => entry.language))].sort();

/* A word's card in its parts, as the form takes it (ui/card-form.js). */
export const storedParts = (entry) => cardOf({ ...entry, term: entry.word });

/* A word with a card no longer learned, or learned again (author
   2026-11-17): it stays on the list with its card and all its answers and
   is not asked; learned again, it goes on where it stood. Whether it is a
   term is apart from it (withHiding): it stays as it was, `hidden` saying
   so for the word not learned (`shown`, whether it was in the terms when
   learning stopped), and what the flag was before (`heldHidden`) put back
   once it is learned again, unless the reader changed it in between. */
export function withLearning(memory, { language, word, on, shown = false, now = Date.now() }) {
  const entry = entryWith(memory, language, word);
  if (!entry || !hasCard(entry)) return memory;
  if (!on) {
    if (entry.state !== LEARNING) return memory;
    return withWord(memory, { language, word: entry.word, state: KNOWN, hidden: !shown, heldHidden: entry.hidden ?? null, hiddenAt: hiddenSince(entry, !shown, now), stoppedAt: now, now });
  }
  const back = entry.heldHidden !== undefined
    ? { stoppedAt: undefined, hidden: entry.heldHidden ?? undefined, heldHidden: undefined, ...(entry.heldHidden === true ? {} : { hiddenAt: undefined }) } : {};
  return withWord(memory, { language, word: entry.word, state: LEARNING, ...back, now });
}

/* When a word with a card was hidden from the terms (`hiddenAt`), for the
   growth of a collection (growth.js): kept from the moment it is hidden,
   dropped when it is shown again. A word kept only for being hidden was
   hidden as it came; a word hidden before this was kept has none (author
   2026-12-03: from now on, nothing guessed). */
const hiddenSince = (entry, on, now) => (!on ? undefined
  : entry.hidden === true || (entry.state === KNOWN && entry.hidden !== false) ? entry.hiddenAt : now);

/* A word hidden from the terms, or shown there again. A word with a card
   of its own keeps it and goes on being learned either way; one on the
   list only for being hidden (`onlyHidden`) leaves it when it is shown
   again. A word hidden anew gets its card, its learning off and its word
   and meaning alone on it — not in the reader's own language (`reader`).
   `seen` is the form it was met in. */
export function withHiding(memory, { language, word, seen = "", meanings = [], base = "", on, reader = "", now = Date.now() }) {
  const entry = entryWith(memory, language, [seen, word].filter(Boolean), base ? [base] : []);
  if (!on && entry && onlyHidden(entry)) return withoutWord(memory, language, entry.word, now);
  if (entry && hasCard(entry)) {
    return withWord(memory, { language, word: entry.word, seen, hidden: !!on, heldHidden: undefined, hiddenAt: hiddenSince(entry, !!on, now), now });
  }
  if (!on) return memory;
  const card = language !== reader ? { note: "", hidden: true, ...(reader ? { meaningLanguage: reader } : {}) } : {};
  const said = meaningList(meanings);
  return withWord(memory, { language, word, seen, state: KNOWN, now, ...card, ...(said.length ? { meanings: said } : {}) });
}

/* A word only hidden, its one meaning written anew in its base form
   (hidingMeanings) — and only while that meaning is still the one it was
   hidden with (`from`). */
export function withFirstMeaning(memory, { language, word, from, to, now = Date.now() }) {
  const entry = entryWith(memory, language, [word]);
  const had = meaningList(entry?.meanings);
  const next = String(to || "").trim();
  if (!onlyHidden(entry) || had.length !== 1 || had[0].text !== from || !next || next === from) return memory;
  return withWord(memory, { language, word: entry.word, meanings: [{ ...had[0], text: next }], now });
}

/* An entry put back as it was — the way back from taking a word off. */
export function restored(memory, entry, now = Date.now()) {
  if (!entry?.language || !entry.word) return memory;
  const { removed: _r, removedAt: _a, ...kept } = entry;
  return { ...memory, words: { ...memory.words, [wordId(entry.language, entry.word)]: { ...kept, changed: now, edited: now } } };
}

/* Takes a word off the list. The entry stays, marked, so that another copy
   of the list learns of it. */
export function withoutWord(memory, language, word, now = Date.now()) {
  const id = wordId(language, word);
  const old = memory.words[id];
  if (!old || old.removed) return memory;
  return { ...memory, words: { ...memory.words, [id]: { ...old, removed: true, removedAt: now, changed: now, edited: now } } };
}

/* What a term is looked up by: as it stands, without its article, and its
   base forms (`bases`) — but never a base form that differs from the word
   by its accents alone: "cómo" is not "como", and a tagger that dropped
   the accent would join them. */
export function lookupForms(language, term, bases = []) {
  const forms = [];
  const add = (one) => one && !forms.includes(one) && forms.push(one);
  add(folded(term, language));
  for (const head of headwordsOf(language, term)) add(head);
  const plain = stripDiacritics(folded(term, language));
  for (const base of [bases].flat()) {
    const one = folded(base, language);
    if (!one || (one !== folded(term, language) && stripDiacritics(one) === plain)) continue;
    add(one);
    for (const head of headwordsOf(language, base)) add(head);
  }
  return forms;
}

/* The entry a term belongs to, whatever its state: under its own word, as
   a form one was met in, or by its base form. `term` may be several — the
   form in the text and the word it is filed under. */
export function entryWith(memory, language, term, bases = [], { noun = null } = {}) {
  const wanted = [term].flat().filter(Boolean).flatMap((one) => lookupForms(language, one, bases));
  if (!wanted.length) return null;
  /* Where the term is known to be a noun or none, an entry plainly the
     other is another word spelled alike: "el medio" is no form of "medio /
     media" (nounAsMet, writtenAsNoun). */
  const fits = (entry) => noun === null || writtenAsNoun(language, entry.word) !== !noun;
  for (const form of wanted) {
    const direct = entryFor(memory, language, form);
    if (direct && fits(direct)) return direct;
  }
  const entries = Object.values(memory.words).filter((entry) => !entry.removed && entry.language === language && fits(entry));
  for (const form of wanted) {
    const found = entries.find((entry) => formsOf(entry).includes(form));
    if (found) return found;
  }
  return null;
}

/* Whether one of these words, as met, is the entry's own word — not only
   a form it was met in or another word found under it. */
export const isOwnWord = (entry, words) => {
  const own = headwordsOf(entry.language, entry.word);
  return [words].flat().filter(Boolean).some((one) => lookupForms(entry.language, one).some((form) => own.includes(form)));
};

/* Every form of a language's words in one state, each pointing at its
   entry: what a text's terms are looked up in. */
export function formsIn(memory, language, state = HIDDEN, auto = true, preset = "both") {
  const forms = new Map();
  for (const entry of Object.values(memory.words)) {
    if (entry.removed || entry.language !== language) continue;
    if (state === HIDDEN ? !isHidden(entry, auto, preset) : entry.state !== state) continue;
    for (const form of formsOf(entry)) forms.set(form, entry);
  }
  return forms;
}

/* The entry by which the reader knows this term — as it stands, without
   its article, or by a base form of it (`bases`) — or null. `forms` where
   they are at hand already. */
export function knownEntry(memory, language, term, forms = formsIn(memory, language, HIDDEN), bases = []) {
  for (const form of lookupForms(language, term, bases)) {
    if (forms.has(form)) return forms.get(form);
  }
  return null;
}

export const knows = (memory, language, term, bases = []) => !!knownEntry(memory, language, term, undefined, bases);

/* The known words a text holds, as the list has them (one per entry, the
   form found): what a question about the text's terms is told to pass
   over. `based` is the text with every word in its base form, where
   Apple's tagger gave them: a word met in a form never seen before is
   found there. */
export function knownIn(forms, text, based = "", language = "") {
  const whole = folded(text, language);
  const opened = capitalised(language) ? sentenceStartsLowered(whole) : whole;
  const bases = folded(based, language);
  const found = new Map();
  for (const [form, entry] of forms) {
    if (!found.has(entry) && (containsWord(whole, form) || (opened !== whole && containsWord(opened, form)) || (bases && containsWord(bases, form)))) {
      found.set(entry, form);
    }
  }
  return [...found.values()];
}

/* An answer taken back (the reviews' ⌘Z): the card as it was before it —
   none where it was the first — and the answer's moment kept, so that a
   copy of the list that already had the answer does not bring it back. */
export function withAnswerTakenBack(memory, { language, word, way, card = null, now = Date.now() }) {
  const stored = memory.words[wordId(language, word)];
  const last = stored?.cards?.[way]?.log?.at(-1);
  if (!stored || stored.removed || !last) return memory;
  const cards = { ...stored.cards };
  if (card) cards[way] = card;
  else delete cards[way];
  return withWord(memory, { language: stored.language, word: stored.word, cards, undone: [...(stored.undone || []), [way, last[0]]], now });
}

/* Two copies of the list laid over each other, entry by entry: the word as
   the copy edited last has it, the forms of both, and the answers of both —
   none lost where both devices were asked the same word, none brought back
   that one of them took back. Where the two copies' answers differ, the
   card is worked out anew from all of them (`replay`, the schedule's);
   without it, the card with more answers stands. The same either way
   round, and laying a copy over itself changes nothing. */
export function merge(mine, theirs, { replay } = {}) {
  const words = { ...mine.words };
  for (const [id, other] of Object.entries(theirs.words)) {
    const own = words[id];
    words[id] = own ? mergedEntry(own, other, replay) : other;
  }
  return { version: VERSION, words };
}

/* Of two things, always the same one, whichever is handed first. */
const settled = (a, b) => (JSON.stringify(a) <= JSON.stringify(b) ? a : b);

function mergedEntry(own, other, replay) {
  if (own === other) return own;
  const later = editedOf(other) - editedOf(own) || (other.changed || 0) - (own.changed || 0);
  const word = later > 0 ? other : later < 0 ? own : settled(own, other);
  const rest = word === own ? other : own;
  const undone = [...new Map([...(own.undone || []), ...(rest.undone || []), ...(other.undone || [])]
    .map((one) => [`${one[0]}:${one[1]}`, one])).values()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  const entry = {
    ...word,
    forms: [...new Set([...(word.forms || []), ...(rest.forms || [])])],
    added: Math.min(own.added || Infinity, other.added || Infinity) || word.added || 0,
    changed: Math.max(own.changed || 0, other.changed || 0),
  };
  if (own.edited || other.edited) entry.edited = Math.max(editedOf(own), editedOf(other));
  if (!Number.isFinite(entry.added)) entry.added = 0;
  /* Imported only where every copy came by an import: made on one device,
     it counts as made. */
  if (own.imported && other.imported) {
    entry.imported = true;
    /* Its word pack goes with it: the copy that wins names it, else the other. */
    if (!entry.pack && rest.pack) entry.pack = rest.pack;
  } else {
    delete entry.imported;
    delete entry.pack;
  }
  /* A copy from before the cards said their meanings' language does not
     take it away. */
  if (!entry.meaningLanguage && rest.meaningLanguage) entry.meaningLanguage = rest.meaningLanguage;
  if (undone.length) entry.undone = undone;
  /* The answers given in a reading (review.js, readingAnswerToday), from
     both copies. */
  const read = [...new Map([...(own.read || []), ...(other.read || [])].map((one) => [`${one[0]}:${one[1]}`, one])).values()]
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  if (read.length) entry.read = read;
  else delete entry.read;
  if (own.cards || other.cards) {
    const cards = {};
    for (const way of new Set([...Object.keys(own.cards || {}), ...Object.keys(other.cards || {})])) {
      const card = mergedCard(own.cards?.[way], other.cards?.[way], undone.filter((one) => one[0] === way).map((one) => one[1]), replay);
      if (card) cards[way] = card;
    }
    entry.cards = cards;
  }
  return entry;
}

/* One way's card from two copies: every answer either holds, in the order
   given, but those taken back. */
function mergedCard(own, other, takenBack, replay) {
  const gone = new Set(takenBack);
  const answers = new Map();
  for (const card of [own, other]) {
    for (const answer of card?.log || []) if (!gone.has(answer[0])) answers.set(answer.join(":"), answer);
  }
  const log = [...answers.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const holds = (card) => !!card && (card.log || []).length === log.length && card.log.every((answer, at) => answer.join(":") === log[at].join(":"));
  const whole = [own, other].filter(holds);
  if (whole.length) return whole.length === 2 ? settled(...whole) : whole[0];
  /* A card left with no answer but those taken back is none. */
  if (!log.length) return null;
  if (replay) return replay(own?.id || other.id, log);
  const more = [own, other].filter(Boolean).sort((a, b) => (b.log || []).length - (a.log || []).length);
  return more[0];
}

/* A change written as the reader made it, stamped after what it changed:
   an entry's moments never go backwards, so a device whose clock runs
   behind still wins with a change made after another device's — it has
   seen that one. Not for a merge, which keeps the copies' own moments. */
export function stamped(before, after) {
  let words = null;
  for (const [id, entry] of Object.entries(after.words)) {
    const old = before.words[id];
    if (!old || entry === old) continue;
    const changed = entry.changed > old.changed ? entry.changed : old.changed + 1;
    const edited = entry.edited === undefined || entry.edited === old.edited || entry.edited > editedOf(old) ? entry.edited : editedOf(old) + 1;
    if (changed === entry.changed && edited === entry.edited) continue;
    words = words || { ...after.words };
    words[id] = { ...entry, changed, ...(edited === undefined ? {} : { edited }) };
  }
  return words ? { ...after, words } : after;
}
