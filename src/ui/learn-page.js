/* The reader's vocabulary: the list, a word's page, the reviews and the
   reviews in sentences, drawn into `root` — the window it has to itself on
   a computer (learn-window.js), a sheet over the reading on a phone
   (learn-sheet.js).

   It holds nothing: the words are the memory's (platform/memory.js), read
   when the page opens and again whenever this page or another changes
   them. What it keeps is only where the reader is in it. A card is
   corrected here; one is made where every card is made (`makeCard`), which
   writes for itself. */

import { loadSettings, saveSettings } from "../platform/store.js";
import { learnRules, learnedLanguages, modelConsentFor, readerLanguages, usesPermission } from "../settings.js";
import { insideApp, openUrl, searchName, searchUrl, soundFor, wordAligner } from "../platform/env.js";
import { searchLink } from "../platform/search.js";
import { createMemoryStore } from "../platform/memory.js";
import { createSpeech } from "../platform/speech.js";
import { onSettingsChanged, settingsChanged } from "../platform/windows.js";
import { accessibilityGranted, keyLabels } from "../platform/capture.js";
import { hotkeyLabel } from "../hotkey.js";
import { onPhone, onWindows } from "../system.js";
import { storedCard, spokenWord } from "../card.js";
import { cardAlreadyKept, cardNoun, entryWith, everyWordACard, hasCard, isHidden, keptCard, meaningLanguageOf, nounAsMet, onlyHidden, restored, withAnswerTakenBack, withHiding, withLearning, withMeaningLanguages, withWord, withoutWord, wordId } from "../memory.js";
import { faultOf } from "../faults.js";
import { createSchedule, dayOf } from "../schedule.js";
import { cardId, forgotten, leftToday, queueOf, wrongAnswers } from "../review.js";
import { faultText, labels, windowTitle } from "./labels.js";
import { languagesOf, learnView, packFilter, removedNoteKept, wordBack } from "./learn-view.js";
import { practiceView } from "./practice-view.js";
import { MARKED } from "./reading-view.js";
import { roomForExample, withExamples } from "../examples.js";
import { furtherGone, practiceRound } from "./practice-round.js";
import { roundStore } from "../platform/kept.js";
import { answerMark, furtherWords, spottableWords } from "../practice.js";
import { watchGlance } from "./glance-view.js";
import { baseFinder, fillerFor, slipChecker, spellerFor, suggesterFor } from "./card-improver.js";
import { drawnWhenNotWriting, labelsInside, watchBarEdges, whenReaderMovesOn } from "./elements.js";
import { openHelpMarks, reopenHelpMarks } from "./help-mark.js";

const REMOVED_SHOWN_MS = 4000;
const REMOVED_FADE_MS = 200;

/* What is asked for instead of a word: a language's page, of one language
   or of the first with something left (desktop.rs, the menu bar's entry). */
export const REVIEW_ASKED = ":review";
/* The list, whatever stood: a reminder tapped on a phone (author
   2026-11-25). */
export const LIST_ASKED = ":list";

/* The view a word picked in a sentence opens: its page, the way back
   leading to the story it was picked in, or to the card of a review, as
   the card's own button leads there. Picked in a word's page, the way back
   leads to that word (`before`, the words come through, last at the end),
   and from the first of them where its own leads (author 2026-12-17). */
export const wordOpenedFrom = (view, word) => (view.review
  ? { ...view, review: false, word, editing: false, fromReview: true, before: [] }
  : view.practice ? { ...view, practice: false, word, editing: false, fromPractice: true, before: [] }
    : { ...view, word, editing: false, before: view.word && view.word !== word ? [...(view.before || []), view.word] : view.before || [] });

/* `makeCard(title, card)` makes a card, `inWindow` says whether the page
   is a window's whole (and names it), `leave` puts away the sheet it is on
   a phone. Answers
   `{ open(asked), stop() }`: `open` shows a word by its id, a language's
   page (REVIEW_ASKED) or the list (LIST_ASKED), and `stop` lets go of
   everything the page listens to. `onList(shown)` hears, on every drawing,
   whether the list is what stands. `feet`, the phone's sheet `root` lies
   in, takes a page's answers under it. `part` is what of the list a
   phone's area shows ("words" or "learning", learn-view.js; the whole on a
   computer). */
export async function learnPage({ root, makeCard, inWindow = true, leave = null, leaveFromList = true, onList = null, feet = null, part = "" }) {
  let settings = await loadSettings();
  let suggest = await suggesterFor(settings);
  let findBase = baseFinder(settings);
  let checkSlip = await slipChecker(settings);
  let correct = await spellerFor(settings);
  /* Whether the card shortcut reads the selection, for the way the
     vocabulary's question mark names it: always on Windows, on the Mac
     once the permission is granted and used. Asked again as the window
     comes forward, as the reading window asks. */
  const selection = async () => !onPhone() && (onWindows() || (usesPermission(settings) && await accessibilityGranted().catch(() => false)));
  let selects = await selection();
  /* The card shortcut as it is set, named by the keys under the reader's
     fingers, for the same lines. */
  const layout = onPhone() ? null : await keyLabels().catch(() => null);
  const cardKeyOf = () => (onPhone() ? "" : hotkeyLabel(settings.cardHotkey, layout));
  let cardKey = cardKeyOf();
  /* This page's own changes are drawn at once; those of others wait for the
     reader to leave a field (below). */
  const memoryStore = createMemoryStore();
  let changing = 0;
  const store = {
    ...memoryStore,
    change: (...args) => {
      changing++;
      return memoryStore.change(...args).finally(() => { changing--; });
    },
  };
  let memory = await store.load();
  /* Words hidden before every word had a card get theirs, learning off,
     and every card says which language its meanings are in. */
  const completed = (list) => withMeaningLanguages(everyWordACard(list, settings.languages[0]), settings.languages[0]);
  if (completed(memory) !== memory) memory = await store.change(completed);
  /* Voices can arrive while the page is still being set up, before
     anything it draws with exists: drawn then only once it stands. */
  let standing = false;
  const speech = createSpeech(globalThis.speechSynthesis, globalThis.SpeechSynthesisUtterance, () => { if (standing) draw(); }, soundFor);

  root.classList.add("learn-window");

  let view = { language: "", filter: "all", sort: "added", query: "", word: "", editing: false, removed: null, review: false, shown: false, last: "", card: "" };
  const schedule = await createSchedule();
  let said = "";
  /* The last answer given, to be taken back (tools.undo). */
  let undo = null;
  /* Where the list stood when a word was opened from it, so the way back
     comes to the same place (author 2026-11-26); `drawn` is the kind of
     page last drawn. */
  let listPlace = null;
  let drawn = "";
  let backToList = false;

  /* The reviews in sentences: the round going on (practice-round.js), null
     outside one, and the wish the reader last wrote for each language while
     the window is open. */
  let practice = null;
  let starting = false;
  /* A round left without being ended — for the list, another area, a
     word from outside — kept per language while Triglosa runs (author
     2026-12-02): the language's line leads back into it, the answer shown
     and the last answer still to be taken back. Only finishing it or its
     own way out ends it. A story under way (`keptStories`), the reviews'
     place (`leftReviews`), what could be taken back (`leftUndo`). */
  const keptStories = new Map();
  const leftReviews = new Map();
  const leftUndo = new Map();
  const reviewPlace = () => ({ shown: !!view.shown, card: view.card || "", last: view.last || "", more: !!view.more });
  const putAside = () => {
    if (practice?.round.task && practice.round.task.status !== "failed") keptStories.set(practice.round.language, practice);
    practice = null;
  };
  /* The round standing, kept to be gone back into. */
  const park = () => {
    if (practice) {
      const language = practice.round.language;
      const taken = undo;
      putAside();
      if (keptStories.has(language) && taken) leftUndo.set(language, taken);
    } else if (view.language && (view.review || view.fromReview)) {
      leftReviews.set(view.language, reviewPlace());
      if (undo) leftUndo.set(view.language, undo);
    }
    picked = null;
    undo = null;
  };
  /* A round for a language, new or `from` a story kept (practice-round.js). */
  const roundOf = ({ language, wish, most, model, aligner, from = null }) => practiceRound({
    language,
    reader: settings.languages[0],
    wish,
    most,
    from,
    /* The model as set now: a story that failed is asked again with the
       key or the address the reader has put right since. */
    ask: { story: (asked) => (suggest || model).story(asked), grade: (asked) => (suggest || model).grade(asked), feedback: (asked) => (suggest || model).feedback(asked), align: aligner ? (pairs) => aligner.align(pairs) : null },
    furtherOf: (ready, skip) => furtherWords(memory, language, {
      queue: queueNow(), ready, now: Date.now(), rules: learnRules(settings, language), skip, most, wish: !!wish,
    }),
    spottableOf: (skip) => spottableWords(memory, language, { queue: queueNow(), rules: learnRules(settings, language), skip }),
    onChange: () => { if (practice) draw(); },
  });
  /* The round under way in each language, kept in the shell too
     (platform/kept.js): the window is closed for good, and a round left
     there is found again when it opens. A story is written a moment after
     the page changes, so typing writes once a pause; the reviews' place
     as it is drawn, `{ reviews: { at, undo } }`. */
  let holding = null;
  let holdingNow = null;
  const holdStory = () => {
    const round = practice;
    if (!round) return;
    clearTimeout(holding);
    holdingNow = () => {
      holdingNow = null;
      const kept = round.snapshot();
      roundStore.write(round.round.language, kept ? JSON.stringify(kept) : "").catch(() => {});
    };
    holding = setTimeout(holdingNow, 400);
  };
  /* A window closed or hidden inside that moment would lose the last step:
     what waits is written at once. */
  const flushStory = () => {
    clearTimeout(holding);
    holdingNow?.();
  };
  const flushHidden = () => { if (root.ownerDocument.hidden) flushStory(); };
  root.ownerDocument.defaultView?.addEventListener("pagehide", flushStory);
  root.ownerDocument.addEventListener("visibilitychange", flushHidden);
  /* The reviews' place, written as they are drawn; what can be taken
     back only where it is an answer in them. */
  const holdReviews = () => {
    if (practice || !view.language || !(view.review || view.fromReview)) return;
    const taken = undo && !undo.practice ? { ...undo, view: { ...undo.view, removed: null } } : null;
    const at = reviewPlace();
    roundStore.write(view.language, JSON.stringify({ reviews: { at, undo: taken } })).catch(() => {});
  };
  const keptBefore = await roundStore.all().catch(() => ({}));
  const aligner = suggest && Object.keys(keptBefore).length ? await wordAligner().catch(() => null) : null;
  for (const [language, text] of Object.entries(keptBefore)) {
    try {
      const from = JSON.parse(text);
      if (from.reviews) {
        leftReviews.set(language, from.reviews.at);
        if (from.reviews.undo) leftUndo.set(language, from.reviews.undo);
        continue;
      }
      if (!suggest) continue;
      const round = roundOf({ language, wish: from.wish || "", most: from.most, model: suggest, aligner, from });
      if (round.round.task) keptStories.set(language, round);
    } catch { /* a round that cannot be read is no round */ }
  }
  const wishes = new Map();
  /* The story's length as set and not yet started, per language: kept,
     as the wish is, past a page drawn anew (author 2026-11-27). */
  const lengths = new Map();
  /* The sections of the reviews in sentences folded away, while the window
     is open: the picked word's, the story's own language. */
  const practiceFolded = new Set();
  const queueNow = () => queueOf(memory, view.language, { now: Date.now(), rules: learnRules(settings, view.language) });
  /* The hover over a story or a sentence's two sides, as in the reading
     window: what the page drawn says it is over (`tools.pageReading`). The
     sign is laid on the body, which drawing again does not empty. */
  let storyReading = null;
  let storySigns = true;
  /* The aligner's answers for example sentences, by pair. */
  const ASKING = "asking";
  const aligned = new Map();
  async function alignExamples(keys) {
    const aligner = await wordAligner().catch(() => null);
    let answers = null;
    if (aligner) {
      try {
        answers = await aligner.align(keys.map((key) => {
          const [source, target] = key.split("\u0000");
          return { source, target };
        }));
      } catch {
        answers = null;
      }
    }
    keys.forEach((key, index) => aligned.set(key, Array.isArray(answers) ? answers[index] ?? null : null));
    if (Array.isArray(answers)) draw();
  }
  const glance = watchGlance({
    sheet: root,
    layer: document.body,
    reading: () => (storyReading ? { state: storyReading, reader: settings.languages[0] } : null),
    signs: () => storySigns && settings.glance !== false,
    delay: 0,
    presses: (event) => !!event.target.closest?.(".practice-pickable"),
  });
  /* The story ended on its way out (author 2026-12-02): not kept, here or
     in the shell. */
  const endPractice = () => {
    const language = practice?.round.language;
    practice = null;
    clearTimeout(holding);
    if (!language) return;
    keptStories.delete(language);
    leftUndo.delete(language);
    roundStore.write(language, "").catch(() => {});
  };
  const leavePractice = (next) => {
    endPractice();
    picked = null;
    undo = null;
    tools.show(next);
  };

  /* A word the reader picked in a sentence of the round once its answer
     stood, or in the story at its end (author 2026-11-18), as a reading's
     picked word: `{ where, start, end, term, sentence, status, marked }`,
     `where` the sentence asked or the story it belongs to — shown only while
     that is on the page. */
  let picked = null;
  async function pickWord({ where, start, end, term, sentence }) {
    const model = suggest;
    if (!model?.pick || !term.trim()) return;
    /* Something picked opens its folded section again, as in a reading;
       picked again while it shows, it is let go. */
    const away = practiceFolded.delete(MARKED);
    if (picked && picked.where === where && picked.start === start && picked.end === end) {
      if (!away) picked = null;
      draw();
      return;
    }
    const asked = { where, start, end, term, sentence, status: "working", marked: null, trail: null, place: 0 };
    picked = asked;
    /* Picked before in the same sentence: shown at once, as it was. */
    const held = await model.heldPick?.({ term, text: sentence, source: view.language });
    if (picked !== asked) return;
    if (held) {
      asked.marked = held;
      asked.status = "";
      draw();
      return;
    }
    draw();
    try {
      const marked = await model.pick({ term, text: sentence, source: view.language });
      if (picked !== asked) return;
      asked.marked = marked;
      asked.status = marked ? "" : { kind: "empty" };
    } catch (error) {
      if (picked !== asked) return;
      asked.status = faultOf(error);
    }
    draw();
  }

  /* A synonym of the picked word looked up in turn, the word it came from
     kept on a trail its two chevrons step along — as in a reading (app.js,
     `lookUp` and `stepTrail`): a new word cuts off what stood ahead. */
  async function lookUpPicked(word, previous) {
    const model = suggest;
    const asked = picked;
    if (!model?.pick || !asked) return;
    const trail = asked.trail ? asked.trail.slice(0, asked.place + 1) : [previous];
    asked.trail = trail;
    asked.place = trail.length;
    asked.term = word;
    const held = await model.heldPick?.({ term: word, text: "", source: view.language });
    if (picked !== asked || asked.term !== word) return;
    if (held) {
      asked.marked = { ...held, back: previous };
      asked.status = "";
      trail.push(asked.marked);
      asked.place = trail.length - 1;
      draw();
      return;
    }
    asked.marked = null;
    asked.status = "working";
    draw();
    try {
      const marked = await model.pick({ term: word, text: "", source: view.language });
      if (picked !== asked || asked.term !== word) return;
      asked.marked = marked ? { ...marked, back: previous } : null;
      asked.status = marked ? "" : { kind: "empty" };
      if (asked.marked) {
        trail.push(asked.marked);
        asked.place = trail.length - 1;
      }
    } catch (error) {
      if (picked !== asked || asked.term !== word) return;
      asked.status = faultOf(error);
    }
    draw();
  }
  function stepPicked(delta) {
    const trail = picked?.trail;
    if (!trail) return;
    picked.place = Math.min(Math.max(picked.place + delta, 0), trail.length - 1);
    picked.marked = trail[picked.place];
    picked.term = picked.marked.text;
    picked.status = "";
    draw();
  }

  /* The picked word explained at more length, or one more example under
     it, on its buttons — kept on the word itself, so the trail finds them
     again, as in a reading. A word reached through a synonym does not stand
     in the sentence. */
  const pickedAsk = (marked) => ({
    term: marked.text, base: marked.infinitive, source: view.language, meaning: marked.meaning, note: marked.note,
    text: marked.back ? "" : picked?.sentence || "", inText: !marked.back && !!picked?.sentence,
  });
  async function askPicked(marked, kind) {
    const model = suggest;
    const [status, call] = kind === "more"
      ? ["moreStatus", () => model.pickedMore(pickedAsk(marked))]
      : ["exampleStatus", () => model.pickedExample(pickedAsk(marked), marked.examples || [])];
    if (!model || marked[status] === "working") return;
    if (kind === "example" && !roomForExample(marked.examples)) return;
    marked[status] = "working";
    draw();
    try {
      const answer = await call();
      if (kind === "more") {
        marked.more = answer?.text || "";
        marked.morePlain = answer?.plain || null;
      } else if (answer) marked.examples = withExamples(marked.examples, [answer]);
      marked[status] = answer ? "" : { kind: "empty" };
      model.keepPicked?.(marked);
    } catch (error) {
      marked[status] = faultOf(error);
    }
    draw();
  }

  /* The answers of a sentence, each word's card worked on by its own: as the
     reviews write one answer, for every word at once, and what they can be
     taken back to. */
  function answerSentence() {
    const task = practice?.round.task;
    if (!task?.shown || task.writing || task.grades.some((grade) => !grade)) return Promise.resolve();
    task.writing = true;
    return store.change((list) => {
      const now = Date.now();
      const taken = [];
      let next = list;
      task.items.forEach((item, index) => {
        const stored = next.words[wordId(item.entry.language, item.entry.word)];
        if (!stored || stored.removed) return;
        const card = stored.cards?.[item.way] || schedule.fresh(cardId(stored, item.way), now);
        const answered = schedule.answered(card, task.grades[index], now, { mark: answerMark(item) });
        taken.push({ language: stored.language, word: stored.word, way: item.way, card: stored.cards?.[item.way] || null, answers: answered.log.length });
        next = withWord(next, { language: stored.language, word: stored.word, cards: { ...stored.cards, [item.way]: answered }, now });
      });
      undo = { practice: true, list: taken, task };
      return next;
    }).catch((error) => {
      /* A write that failed leaves the sentence to be answered again. */
      task.writing = false;
      throw error;
    }).then((after) => {
      task.writing = false;
      if (after) memory = after;
      practice?.answered();
      picked = null;
      practice?.next(queueNow);
      draw();
      root.scrollTop = 0;
      return after;
    });
  }

  /* The name of the service the search opens, once the shell has said which. */
  let searchEngine = "";
  const learnSearch = () => searchName(settings.search).then((name) => {
    if (name === searchEngine) return;
    searchEngine = name;
    draw();
  }, () => {});

  /* What every page is drawn from, as the memory and settings stand now. */
  const pageInput = (shown, text) => ({
    memory, view: shown, text, reader: settings.languages[0], rulesOf: (code) => learnRules(settings, code), now: Date.now(),
  });
  const listInput = (shown, text) => ({
    ...pageInput(shown, text), languages: learnedLanguages(settings), autoHide: settings.learn.autoHide, selects, cardKey,
  });

  /* A learning setting changed on this page, laid onto the settings as
     stored: what is only written down (the phone's area last shown) is not
     told to this page. */
  const keepLearning = async (changed) => {
    const stored = await loadSettings();
    settings = await saveSettings({ ...stored, learn: { ...stored.learn, ...changed } });
    await settingsChanged().catch(() => {});
  };

  const tools = {
    /* Out of the vocabulary, where it is a sheet over the reading; from the
       list too unless it is an area of its own. */
    leave,
    leaveFromList,
    part,
    show: (next) => {
      /* Out of the reviews — not to a word opened from them — nothing is
         taken back any more. */
      if (!next.review && !next.fromReview && !(next.practice && practice) && !next.fromPractice) undo = null;
      /* The reviews ended on their way out, not left for a moment: not
         kept. */
      if ((view.review || view.fromReview) && !next.review && !next.fromReview && view.language && !leftReviews.has(view.language)) {
        roundStore.write(view.language, "").catch(() => {});
      }
      const moved = next.word !== view.word || !!next.editing !== !!view.editing;
      next = removedNoteKept(view, next);
      view = next.word ? next : { ...next, fromOutside: false };
      draw();
      if (moved && !backToList) root.scrollTop = 0;
    },
    /* A language's line: its round left unended, else its page. */
    toLanguage: (language) => toLanguage(language),
    /* Where the list `next` would stand, for the way back swept beneath. */
    draftTop: (next) => (pageKind(next) === "list" && listPlace?.language === next.language ? listPlace.top : 0),
    /* A page as `next` would show it, apart from the window, for a way back
       swept with a finger to draw beneath (edge-swipe.js): the list, a
       word or the reviews, from the memory as it now stands — nothing
       of it watched or said aloud. */
    draft: (next) => {
      const text = labels(settings.languages[0]);
      /* A language's page; a round under way is not drawn twice. */
      if (next.practice) {
        if (practice) return null;
        return practiceView(pageInput(next, text), { ...tools, pageReading: undefined, draft: undefined });
      }
      return learnView(listInput({ ...next, removed: null }, text), { ...tools, pageReading: undefined, exampleLinks: undefined, draft: undefined });
    },
    /* How well a word sat after each answer, for the growth above the list. */
    levelsAlong: schedule.levelsAlong,
    speak: speech.speak,
    canSpeak: speech.canSpeak,
    /* Words said by themselves in the reviews, on or off: switched on, the
       word in sight is said at once; off, what is being said stops. */
    autoSpeak: {
      on: () => settings.learn.speak,
      set: (on) => {
        settings = { ...settings, learn: { ...settings.learn, speak: on } };
        if (on) said = "";
        else speech.stop();
        draw();
        return keepLearning({ speak: on });
      },
    },
    open: openUrl,
    search: async (term) => openUrl(searchLink(await searchUrl(settings.search), term)),
    searchName: () => searchEngine,
    /* The model's meaning or example for a plus on a card being corrected. */
    suggest: () => suggest,
    faultText: (fault) => faultText(settings.languages[0], fault),
    /* The card as the fields now hold it, under the word they name: an entry
       whose word was corrected moves with all it holds. */
    save: (entry, parts) => {
      const word = parts.term.trim();
      /* Opened from the reviews, back to the card there, its answer shown. */
      view = view.editFromReview
        ? { ...view, word: "", editing: false, editFromReview: false, fromReview: false, review: true, shown: true }
        : { ...view, word, editing: false };
      /* Corrected into a word whose card is kept already, it goes into that
         card (author 2026-11-19), and the page shown is that card's. */
      const into = !parts.apart && cardAlreadyKept(memory, { language: entry.language, word, from: wordId(entry.language, entry.word) });
      if (into && !view.review) view = { ...view, word: into.word };
      return store.change((list) => keptCard(list, {
        language: entry.language,
        word,
        base: parts.base || "",
        card: { ...storedCard(parts), meaningLanguage: meaningLanguageOf(entry, settings.languages[0]),
                /* Its notes gone, the model may write them again. */
                ...(parts.explained ? { explained: parts.explained } : !String(parts.note || "").trim() ? { explained: undefined } : {}) },
        from: wordId(entry.language, entry.word),
        ...(parts.apart ? { apart: true } : {}),
      }).memory);
    },
    /* A word corrected into one whose card is kept already. */
    existing: (entry, word) => cardAlreadyKept(memory, { language: entry.language, word, from: wordId(entry.language, entry.word) }),
    /* The word's base form as it is written (author 2026-11-19). */
    findBase: (language, word, sides) => findBase(language, word, sides),
    /* What a field's arrow writes, and the check of a word's language, as
       on a card being made (author 2026-11-19). */
    fillFor: (sides) => fillerFor(settings, sides),
    check: (sides) => (checkSlip ? checkSlip(sides) : null),
    /* A typo in a word or meaning written, as on a card being made. */
    correct: Object.assign((word, language) => (correct ? correct(word, language) : null),
                           { suspect: (word, language) => (correct?.suspect ? correct.suspect(word, language) : true) }),
    /* The reader's languages, for a card's third language. */
    languages: () => readerLanguages(settings),
    /* Hidden from the terms or shown there again. A word on the list only
       for being hidden, shown again, leaves it, with the way back, as from
       the bin. */
    hide: (entry, on) => {
      if (!on && onlyHidden(entry)) view = { ...view, word: "", removed: entry };
      return store.change((list) => withHiding(list, { language: entry.language, word: entry.word, on, reader: settings.languages[0] }));
    },
    remove: (entry) => {
      view = { ...view, word: "", editing: false, removed: entry };
      return store.change((list) => withoutWord(list, entry.language, entry.word));
    },
    /* A word pack's words taken off together, the way back in the one note. */
    removePack: (language, pack) => {
      const entries = Object.values(memory.words).filter((entry) => !entry.removed && entry.language === language && entry.pack === pack);
      view = { ...view, filter: "all", word: "", editing: false, removed: { language, pack, entries } };
      return store.change((list) => entries.reduce((next, entry) => withoutWord(next, entry.language, entry.word), list));
    },
    restore: (removed) => {
      /* An import brought back lists its words again, where it was taken off. */
      view = { ...view, removed: null, ...(removed.pack ? { filter: packFilter(removed.pack) } : {}) };
      return store.change((list) => (removed.entries || [removed]).reduce((next, entry) => restored(next, entry), list));
    },
    learning: (entry, on) => store.change((list) => withLearning(list, {
      language: entry.language, word: entry.word, on, shown: !isHidden(entry, settings.learn.autoHide, learnRules(settings, entry.language).direction) })),
    /* The note that the word is often forgotten set aside: it comes back
       after eight more misses. The words written alike named with it are
       set aside for good. The card's memory hook stays. */
    dismissForgotten: (entry, { alike = [] } = {}) => store.change((list) => withWord(list, {
      language: entry.language, word: entry.word,
      ...(forgotten(entry) ? { forgottenDismissed: wrongAnswers(entry) } : {}),
      ...(alike.length ? { notConfused: [...new Set([...(entry.notConfused || []), ...alike])] } : {}),
      tip: undefined })),
    direction: (entry, direction) =>
      store.change((list) => withWord(list, { language: entry.language, word: entry.word, direction })),
    /* The last answer taken back (⌘Z, or the button over the reviews): the
       card as it was before it, and that card shown again with its answer —
       unless it was answered again since, or left the vocabulary. */
    canUndo: () => !!undo && (view.review || (view.practice && !!practice)),
    undo: () => {
      const taken = undo;
      if (taken?.practice) {
        if (!view.practice || !practice) return Promise.resolve();
        undo = null;
        /* Every word of the sentence back as it was, and the sentence shown
           again with its answers — a word answered again since keeps that. */
        return store.change((list) => {
          let next = list;
          for (const one of taken.list) {
            const stored = next.words[wordId(one.language, one.word)];
            if (!stored || stored.removed || stored.cards?.[one.way]?.log?.length !== one.answers) continue;
            next = withAnswerTakenBack(next, { language: stored.language, word: stored.word, way: one.way, card: one.card, now: Date.now() });
          }
          return next;
        }).then((after) => {
          if (after) memory = after;
          practice?.restore(taken.task);
          draw();
          return after;
        });
      }
      if (!taken || !view.review) return Promise.resolve();
      undo = null;
      return store.change((list) => {
        const stored = list.words[wordId(taken.language, taken.word)];
        if (!stored || stored.removed || stored.cards?.[taken.way]?.log?.length !== taken.answers) return list;
        view = taken.view;
        return withAnswerTakenBack(list, { language: stored.language, word: stored.word, way: taken.way, card: taken.card, now: Date.now() });
      }).then((after) => {
        draw();
        return after;
      });
    },
    /* The reviews in sentences, offered where there is a model to write
       them; what the round does on each click, drawn again after. */
    canPractice: () => !!suggest,
    /* A model is set up, but on a phone its reader has not yet allowed texts
       to go to it: the story's box says where to allow it, as a reading does. */
    modelDeclined: () => onPhone() && !!settings.endpoint && modelConsentFor(settings) !== true,
    pageReading: (state, { signs = true } = {}) => {
      storyReading = state;
      storySigns = signs;
    },
    /* Which words of an example became which of its translation: the word
       aligner's, asked once a pair while the window is open, all the pairs
       a page lacks in one question; drawn again once they are in. null
       until every pair asked has its answer. */
    exampleLinks: (pairs) => {
      const keys = pairs.map((one) => `${one.sentence}\u0000${one.translation}`);
      const missing = [...new Set(keys.filter((key) => !aligned.has(key)))];
      if (missing.length) {
        for (const key of missing) aligned.set(key, ASKING);
        alignExamples(missing);
        return null;
      }
      const found = keys.map((key) => aligned.get(key));
      return found.every((one) => one && one !== ASKING) ? found : null;
    },
    practice: {
      wishOf: (language) => wishes.get(language) || "",
      /* What is typed and set stays while the page is away and back. */
      drafted: (language, { wish, most } = {}) => {
        if (wish !== undefined) wishes.set(language, wish);
        if (most !== undefined) lengths.set(language, most);
      },
      mostOf: (language) => lengths.get(language) ?? settings.learn.practiceSentences,
      go: async (wish, most = settings.learn.practiceSentences) => {
        /* A second press while the first still waits for the aligner or the
           settings asked for no second story. */
        if (!suggest || starting) return;
        starting = true;
        try {
          const said = String(wish || "").trim();
          const language = view.language;
          wishes.set(language, said);
          const model = suggest;
          const aligner = await wordAligner().catch(() => null);
          /* The length kept for the next story, in the settings, as every
             window keeps what it changes there. */
          if (most !== settings.learn.practiceSentences) {
            await keepLearning({ practiceSentences: most });
          }
          /* Left for the list or another page while it waited: no story. */
          if (!view.practice || view.language !== language || practice) return;
          keptStories.delete(language);
          practice = roundOf({ language, wish: said, most, model, aligner });
          undo = null;
          practice.start(queueNow);
          draw();
        } finally {
          starting = false;
        }
      },
      /* Out of a story to its language's page, out of that page to the
         list (author 2026-11-25); `next` where the page says otherwise. */
      end: (next) => leavePractice(next || { ...view, practice: !!practice, review: false, word: "" }),
      /* Asked again as cards, where no sentence came: the same cards. */
      asCards: () => leavePractice({ ...view, practice: false, review: true, shown: false, more: false, last: "", card: "" }),
      retry: () => {
        practice?.retry(queueNow);
        draw();
      },
      /* Another story, at the end of one. */
      another: () => {
        picked = null;
        practice?.another(queueNow);
        draw();
        root.scrollTop = 0;
      },
      /* A word of the sentence opened in the vocabulary. */
      open: (entry) => tools.show(wordOpenedFrom(view, entry.word)),
      pick: (asked) => pickWord(asked),
      /* The word picked, for a page that draws its area: the word's page
         and a card shown in the reviews, under their examples. */
      picked: () => picked,
      /* The page drawn into, where the area drawn before it stands. */
      drawnInto: () => root,
      /* The picked word's area closed on its cross. */
      letGo: () => {
        picked = null;
        draw();
      },
      lookUp: (word, previous) => lookUpPicked(word, previous),
      step: (delta) => stepPicked(delta),
      more: (marked) => askPicked(marked, "more"),
      example: (marked) => askPicked(marked, "example"),
      folded: () => practiceFolded,
      fold: (key) => {
        if (practiceFolded.has(key)) practiceFolded.delete(key);
        else practiceFolded.add(key);
        draw();
      },
      /* What a picked word's row needs: its voice, the web search, and a
         card — made in the card window, or for a word already learned its
         page here, the way back leading to the sentence. */
      rowTools: () => ({
        reader: settings.languages[0],
        speak: speech.speak,
        canSpeak: speech.canSpeak,
        open: openUrl,
        search: tools.search,
        searchName: () => searchEngine,
        cardFor: (code) => code !== settings.languages[0],
        /* Whether the word has a card in the vocabulary: its button then
           opens it there, as in a reading. */
        words: {
          carded: (language, words, kind = "") => {
            const noun = nounAsMet(language, words, kind);
            return words.filter(Boolean).some((word) => hasCard(entryWith(memory, language, word, [], { noun })));
          },
          hidden: () => false,
          hide: () => {},
        },
        card: (card, by = {}) => {
          const noun = cardNoun(card, by);
          const kept = [card.seen, card.term].filter(Boolean).map((word) => entryWith(memory, card.termLanguage, word, [], { noun })).find(Boolean);
          if (kept && hasCard(kept)) {
            tools.practice.open(kept);
            return;
          }
          return makeCard(windowTitle(labels(settings.languages[0]).cardCreate), {
            ...card,
            stored: kept ? wordId(kept.language, kept.word) : "",
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          });
        },
      }),
      hint: (index) => {
        practice?.hint(index);
        draw();
      },
      typed: (value) => { practice?.typed(value); holdStory(); },
      reveal: () => {
        practice?.reveal();
        draw();
      },
      feedback: () => {
        practice?.feedback();
        draw();
      },
      set: (index, grade) => {
        practice?.set(index, grade);
        draw();
      },
      answer: () => answerSentence(),
    },
    /* The card the reviews show now, kept so that drawing again asks the
       same one; nothing is drawn for it. */
    asking: (id) => {
      if (view.review) view = { ...view, card: id };
    },
    /* An answer in the reviews: the card of that way worked on by it — a
       way never asked gets its card now — and the next one shown. Once: a
       second click before the next card stands answers nothing. The next
       card is drawn at once from the memory as this page holds it, the
       answer in it, and the file written after: reading and writing it
       whole took the phone half a second. */
    answer: (entry, way, grade, next) => {
      if (!view.review || !view.shown) return Promise.resolve();
      const before = view;
      const now = Date.now();
      const answering = (list) => {
        const stored = list.words[wordId(entry.language, entry.word)];
        if (!stored || stored.removed) return null;
        const card = stored.cards?.[way] || schedule.fresh(cardId(stored, way), now);
        const answered = schedule.answered(card, grade, now);
        return {
          list: withWord(list, { language: stored.language, word: stored.word, cards: { ...stored.cards, [way]: answered }, now }),
          /* What the answer can be taken back to: the card as it was, and
             the card shown with its answer, as it stood. */
          undo: { language: stored.language, word: stored.word, way, card: stored.cards?.[way] || null, answers: answered.log.length,
                  view: { ...before, shown: true } },
        };
      };
      view = next;
      said = "";
      const here = answering(memory);
      if (here) ({ list: memory, undo } = here);
      draw();
      let written = true;
      return store.change((list) => {
        const after = answering(list)?.list;
        written = !!after;
        return after || list;
      }).then((after) => {
        /* Nothing written — the word went in another window — is drawn too. */
        if (!written) draw();
        return after;
      });
    },
  };

  function draw() {
    holdStory();
    holdReviews();
    const text = labels(settings.languages[0]);
    if (inWindow) document.title = windowTitle(text.learn);
    /* A card being corrected is not drawn again under the reader's hands. */
    if (view.editing && root.querySelector(".learn-editing")) return;
    /* Drawn again where the reader had scrolled to: a word hidden in another
       window must not take the list from under them. */
    const top = root.scrollTop;
    const helped = openHelpMarks(root);
    /* Back from a word to the list it was opened from: where it stood. */
    const kind = pageKind(view);
    if (drawn === "list" && kind !== "list") listPlace = { language: view.language, top };
    backToList = drawn === "word" && kind === "list" && listPlace?.language === view.language;
    drawn = kind;
    /* No hover until the page drawn says what it is over. */
    storyReading = null;
    onList?.(!view.word && !view.review && !view.practice && !view.editing);
    /* A story of another language is never drawn under this one. */
    if (view.practice && practice && practice.round.language !== view.language) {
      putAside();
      picked = null;
      undo = null;
    }
    if (view.practice && view.language) {
      root.replaceChildren(practiceView({ ...pageInput(view, text), practice: practice ? practice.round : null, picked }, tools));
      reopenHelpMarks(root, helped);
      root.scrollTop = top;
      feetUnder();
      noteOverBar();
      return;
    }
    root.replaceChildren(learnView(listInput(view, text), tools));
    reopenHelpMarks(root, helped);
    root.scrollTop = backToList ? listPlace.top : top;
    feetUnder();
    noteOverBar();
    sayAloud();
    letRemovedGo();
  }

  /* In the phone's sheet the note that a word was taken off lies over the
     areas' bar, as the lookup's card does: inside the sheet, which lies
     under the bar, the bar cut its shadow off (author 2026-12-01). */
  function noteOverBar() {
    if (!feet) return;
    const area = feet.dataset.areaSheet || "vocabulary";
    for (const old of root.ownerDocument.querySelectorAll(`body > .learn-removed[data-for="${area}"]`)) old.remove();
    const note = root.querySelector(".learn-removed");
    if (!note) return;
    note.dataset.for = area;
    root.ownerDocument.body.append(note);
  }

  /* In the phone's sheet the answers stand under the part that scrolls, not
     stuck to its foot inside it, where WebKit moved them a pixel or two as
     the page was scrolled — as a card's ways out (card-layer.js). The ways
     on at a story's end scroll with it and stay. */
  const feetHost = () => feet || root;
  function feetUnder() {
    if (!feet) return;
    for (const old of feet.querySelectorAll(":scope > .learn-review-bar")) old.remove();
    const bar = root.querySelector(".learn-review-bar:not(.practice-end-bar)");
    if (!bar) return;
    bar.classList.add("foot-bar");
    root.after(bar);
  }

  /* The note that a word was taken off goes by itself (author 2026-11-18),
     once the reader has moved on. */
  let removedNote = null;
  function letRemovedGo() {
    const entry = view.removed;
    if (removedNote?.entry === entry) return;
    removedNote?.stop();
    removedNote = null;
    if (!entry) return;
    const stop = whenReaderMovesOn(root.ownerDocument, {
      after: REMOVED_SHOWN_MS,
      besides: ".learn-removed",
      then: () => {
        removedNote = null;
        if (view.removed !== entry) return;
        view = { ...view, removed: null };
        const note = root.querySelector(".learn-removed") || (feet ? root.ownerDocument.querySelector(`body > .learn-removed[data-for="${feet.dataset.areaSheet || "vocabulary"}"]`) : null);
        if (!note) return;
        note.classList.add("going");
        setTimeout(() => note.remove(), REMOVED_FADE_MS);
      },
    });
    removedNote = { entry, stop };
  }

  /* A word in sight in the reviews said aloud, once a card, where the reader
     asked for it (`learn.speak`); `said` is the card last said. */
  function sayAloud() {
    const card = root.querySelector(".learn-review-card[data-say]");
    if (!card || card.dataset.say === said) return;
    said = card.dataset.say;
    if (settings.learn.speak && speech.canSpeak(card.dataset.language)) {
      speech.speak(spokenWord(card.dataset.word), card.dataset.language, { pressed: false });
    }
  }

  /* The word a row of a reading asked for: its language's list, with the
     word opened. */
  async function openAsked(asked) {
    if (asked === LIST_ASKED) {
      home();
      return;
    }
    /* A language's page (author 2026-11-25): the one the menu names,
       always, ready cards or not — sentences can always be practised
       (author 2026-12-01); asked by a reminder, the first with something
       left today, or the list where nothing is. */
    if (asked === REVIEW_ASKED || asked?.startsWith(`${REVIEW_ASKED}:`)) {
      const now = Date.now();
      const named = asked.slice(REVIEW_ASKED.length + 1);
      const language = named || languagesOf(memory, learnedLanguages(settings)).find((code) =>
        leftToday(queueOf(memory, code, { now, rules: learnRules(settings, code) })));
      if (language) {
        toLanguage(language);
        return;
      }
      park();
      view = { ...view, word: "", editing: false, fromReview: false, fromPractice: false, review: false, practice: false, shown: false, more: false, last: "", card: "" };
      draw();
      root.scrollTop = 0;
      return;
    }
    const entry = memory.words[asked];
    if (!entry || entry.removed) return;
    /* On a sheet, asked from a reading or a card, the word's way back
       leads there, not to the list (author 2026-11-18). */
    /* During a story the word is shown, not the story; the story stays,
       and where the word is of its language, the way back leads to it. */
    const fromPractice = !!view.practice && !!practice && !leave && practice.round.language === entry.language;
    if (!fromPractice) park();
    view = { ...view, language: entry.language, word: entry.word, editing: false, review: false, practice: false, fromReview: false, fromPractice, fromOutside: !!leave, before: [] };
    draw();
    root.scrollTop = 0;
  }


  /* A language's line, in the list or the menu bar (author 2026-12-02):
     a round of it standing stays; one left without being ended is gone
     back into as it was left — a story where it stood, words answered
     meanwhile not asked again; the reviews at their card, the answer shown
     if it was, unless nothing is left in them today; otherwise the
     language's page. Whatever else stood is kept the same way. */
  function toLanguage(language) {
    if (!view.word && !view.editing && view.language === language && (view.review || (view.practice && practice))) {
      draw();
      return;
    }
    park();
    view = { ...view, word: "", editing: false, fromReview: false, fromPractice: false, fromOutside: false, review: false, practice: true, language, shown: false, more: false, last: "", card: "" };
    const taken = leftUndo.get(language) || null;
    leftUndo.delete(language);
    const story = suggest ? keptStories.get(language) : null;
    if (story) {
      keptStories.delete(language);
      leftReviews.delete(language);
      practice = story;
      /* A further word answered or removed after the story was written. */
      practice.resume(queueNow, (item) => furtherGone(memory, item));
      undo = taken;
    } else {
      const at = leftReviews.get(language);
      leftReviews.delete(language);
      if (at && leftToday(queueNow())) {
        view = { ...view, practice: false, review: true, ...at };
        undo = taken;
      } else if (at) roundStore.write(language, "").catch(() => {});
    }
    draw();
    root.scrollTop = 0;
  }

  /* The list, whatever stood: the area's symbol tapped again on a
     phone (phone-areas.js), as a phone's apps go back to their start.
     A field still being written in saves as it loses the focus. */
  function home() {
    document.activeElement?.blur?.();
    if (view.word || view.review || view.practice || view.editing) {
      park();
      tools.show({ ...view, word: "", editing: false, review: false, practice: false, fromReview: false,
                   fromPractice: false, fromOutside: false, shown: false, more: false, last: "", card: "" });
      root.scrollTop = 0;
    } else root.scrollTo?.({ top: 0, behavior: "smooth" });
  }

  /* The page's own kind: a listener takes no other's signal. */
  const ends = new (document.defaultView?.AbortController || AbortController)();
  const signal = ends.signal;
  /* The line at the top is divided from the page only while something has
     gone up under it (`scrolled`). */
  watchBarEdges(root, { above: "scrolled" }, { signal });
  const stops = [];

  await speech.ready();
  standing = true;
  draw();
  labelsInside(root);
  learnSearch();

  /* What changes from outside — a sync, another window — is drawn once the
     reader is out of the field they are writing in: a sentence being
     practised, the search, a number in the grey box. */
  const drawFromOutside = drawnWhenNotWriting(root, () => draw());
  (document.defaultView || window).addEventListener("focus", async () => {
    const now = await selection();
    if (now === selects) return;
    selects = now;
    drawFromOutside();
  }, { signal });
  stops.push(await store.onChanged((next) => {
    memory = next;
    if (changing) draw();
    else drawFromOutside();
  }));


  stops.push(await onSettingsChanged(async () => {
    settings = await loadSettings();
    suggest = await suggesterFor(settings);
    findBase = baseFinder(settings);
    checkSlip = await slipChecker(settings);
    correct = await spellerFor(settings);
    learnSearch();
    selects = await selection();
    cardKey = cardKeyOf();
    drawFromOutside();
  }));

  /* Escape leaves a card being corrected for the word, the word or the
     reviews for the list, and the list for good. */
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || (!view.word && !view.review && !view.practice)) return;
    /* Out of a field first, as in every window. */
    if (document.activeElement?.matches?.("textarea, input")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (view.practice) tools.practice.end();
    else if (view.review) {
      undo = null;
      tools.show({ ...view, review: false, practice: true, shown: false, more: false, last: "", card: "" });
    }
    else if (view.editing) tools.show({ ...view, editing: false });
    else if (view.fromOutside && leave && !view.before?.length) leave();
    else tools.show(wordBack(view));
  }, { capture: true, signal });

  /* The last answer taken back, with the key every program undoes with. */
  document.addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() !== "z" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
    if (!tools.canUndo() || document.activeElement?.matches?.("textarea, input")) return;
    event.preventDefault();
    tools.undo();
  }, { signal });

  /* The reviews by keys: the space shows the answer, 1, 2 and 3 give it —
     each the button of that name, pressed. */
  document.addEventListener("keydown", (event) => {
    if (!view.review || event.metaKey || event.ctrlKey || event.altKey) return;
    if (document.activeElement?.matches?.("textarea, input, select")) return;
    const key = event.key;
    const buttons = [...feetHost().querySelectorAll(".learn-review-answers button")];
    const more = root.querySelector(".learn-review-more");
    const pressed = !view.shown ? (key === " " || key === "Enter" ? buttons[0] : null)
      : key === " " ? more : buttons[["1", "2", "3"].indexOf(key)];
    if (!pressed) return;
    event.preventDefault();
    pressed.click();
  }, { signal });

  /* The reviews in sentences by keys: in the field the sentence is written
     into, the return key shows the answer — on a phone the keyboard's own —
     with ⌘ or Ctrl too; outside it 1, 2 and 3 answer the first word without
     an answer, and the space or the return key presses the button at the
     page's foot — shows the answer, goes on. */
  document.addEventListener("keydown", (event) => {
    if (!view.practice || !practice || event.isComposing) return;
    const field = document.activeElement?.matches?.("textarea, input");
    if (field) {
      if (event.key !== "Enter" || event.shiftKey || event.altKey || !document.activeElement.matches(".practice-input")) return;
    } else if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    } else {
      const task = practice.round.task;
      const grade = ["1", "2", "3"].indexOf(event.key) + 1;
      if (grade && task?.shown) {
        const open = task.grades.findIndex((one) => !one);
        if (open < 0) return;
        event.preventDefault();
        tools.practice.set(open, grade);
        return;
      }
      if (event.key !== " " && event.key !== "Enter") return;
    }
    const primary = feetHost().querySelector(".learn-review-bar [data-primary]:not(:disabled)");
    if (!primary) return;
    event.preventDefault();
    /* Out of the field: on a phone the keyboard goes with the answer. */
    if (field) document.activeElement.blur();
    primary.click();
  }, { signal });

  /* A card being learned comes back in minutes: the reviews look again now
     and then, so one whose minute has come is asked without a click. A new
     learning day (four in the morning) changes every page's numbers: drawn
     as the page looks again, and as it is shown again — a phone's app kept
     overnight runs no timer while it is away. */
  let drawnDay = dayOf(Date.now());
  const lookAgain = () => {
    const today = dayOf(Date.now());
    if (today !== drawnDay) {
      drawnDay = today;
      drawFromOutside();
    } else if (view.review && !view.shown) draw();
  };
  const looking = setInterval(lookAgain, 30000);
  const shownAgain = () => { if (!root.ownerDocument.hidden) lookAgain(); };
  root.ownerDocument.addEventListener("visibilitychange", shownAgain, { signal });
  if (insideApp()) {
    import("@tauri-apps/api/event").then(({ listen }) => listen("resumed", shownAgain)).then((stop) => {
      if (signal.aborted) stop();
      else stops.push(stop);
    }, () => {});
  }

  return {
    /* A word by its id, or the reviews: drawn from the memory as it now is. */
    open: async (asked) => {
      memory = await store.load();
      await openAsked(asked);
    },
    /* The list, whatever stood (`home` above). */
    home,
    stop: () => {
      ends.abort();
      clearInterval(looking);
      root.ownerDocument.defaultView?.removeEventListener("pagehide", flushStory);
      root.ownerDocument.removeEventListener("visibilitychange", flushHidden);
      glance.stop();
      for (const stop of stops) stop?.();
    },
  };
}

/* What a view shows: the list, a word (read or its card corrected), or
   another page (the reviews, a language's page). */
function pageKind(view) {
  if (view.review || view.practice) return "other";
  return view.word ? "word" : "list";
}
