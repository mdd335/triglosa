import { why } from "./detail.js";

export default {
  placeholder: "Enter a text to translate",
  /* The button at the original field is named after what it sets off. It
     stands where "Edit" stands while reading — one field, two states, one
     button in one place. */
  translate: "Translate",
  enterKey: "⌘↩",
  undoKey: "⌘Z",
  undoLast: "Undo last answer",
  settings: "Settings",
  original: "Original",
  terms: "Terms",
  /* A dictionary lookup's one term. */
  term: "Term",
  verbs: "Verb forms",
  marked: "Selection",
  /* The phone's button over the bar that looks up the words marked. */
  lookUpMarked: "Look up selection",
  /* The first line of a dictionary entry looked up with its sentence: the
     meaning it has there. And the way from the entry to the whole
     sentence read. */
  inSentence: "here",
  previousSentence: "Translate the previous sentence",
  nextSentenceLine: "Translate the next sentence",
  withoutSentence: "Translate without the sentence",
  wholeSentence: "Translate the whole sentence",
  /* A looked-up word found misspelled: the line under it, the typed word
     in it a link that looks it up as typed. */
  correctedFrom: (typed) => `Corrected from ${typed}`,
  didYouMean: (word) => `Did you mean ${word}?`,
  synonyms: "related",
  wordClasses: {
    noun: "noun",
    "proper noun": "proper noun",
    adjective: "adjective",
    adverb: "adverb",
    pronoun: "pronoun",
    preposition: "preposition",
    conjunction: "conjunction",
    article: "article",
    numeral: "numeral",
    interjection: "interjection",
    singular: "singular",
    plural: "plural",
    masculine: "masculine",
    feminine: "feminine",
    neuter: "neuter",
  },
  copy: "Copy",
  insert: "Insert",
  copied: "Copied",
  paste: "Paste",
  /* Both say that they lead out of the window: what they open is a page in
     the browser and nothing that stands here. */
  search: "Search in the browser",
  searchWith: (name) => `Search with ${name}`,
  speak: "Say aloud",
  opened: "Opened",
  conjugation: "Show conjugation in the browser",
  dictionary: "Show in Apple’s dictionary",
  /* Named after what it shows rather than after a program: what it opens
     is a card to read, correct and copy out — with or without Anki on the
     machine. */
  card: "Create flashcard",
  hideTerm: "Hide from terms",
  showTerm: "Show in terms again",
  openInVocabulary: "Open in vocabulary",
  /* The vocabulary button of a word with a card: a menu of where it stands
     in the reviews, its answers where it can be answered there, and why not
     where it cannot. */
  wordInVocabulary: "In your vocabulary",
  /* Over the answers: what they say, and that they need not be given. */
  readingAsk: "Optional: Did you know the meaning before you read it?",
  /* Over the answers for a word left out of a reading, once shown. */
  /* Where the word was looked up: only whether it was forgotten, answered
     with the reviews' "not known". */
  readingAskForgotMeaning: "Optional: Had you forgotten the meaning?",
  readingAskForgotWord: (language) => `Optional: Had you forgotten how to say it in ${language}?`,
  /* A card of its own for a word found under another one's. */
  cardAnother: "Create new flashcard",
  rowMenu: "More actions",
  learn: "Vocabulary",
  cardLearn: "Save to vocabulary",
  cardSuggesting: "Writing a suggestion …",
  /* The same, short, in a field filled from its neighbour. */
  cardFilling: "Writing …",
  fromClipboard: "From clipboard",
  textSourcesTitle: "Translate from",
  clipboard: "Clipboard",
  cardRemoveMeaning: "Remove meaning",
  cardSwap: "Swap",
  cardRemoveExample: "Remove example",
  cardAddNote: "Add note",
  cardAskNote: "Let AI write it",
  cardNoteWriting: "AI is writing notes. This can take a moment …",
  cardNoteNone: "AI found nothing special to note about this word.",
  cardNotePlain: (why) => `These notes were written without thinking (${why}), so they may contain mistakes. Please choose another AI model in the settings or report it on GitHub.`,
  cardContext: "From the original text",
  cardRemoveNote: "Remove notes",
  cardAddContext: "Add the sentence from the original text",
  cardContextSentence: "Sentence",
  cardDirectionAnki: "Only for the vocabulary, not for Anki.",
  cardExamples: "Examples",
  cardAddMeaning: "Add a meaning",
  cardAddExample: "Add an example",
  cardSentence: "Example",
  cardTranslation: "Translation",
  editSaveBack: "Save and go back",
  editDiscard: "Discard changes",
  cardLearned: "Saved to your vocabulary.",
  cardKnown: "Already in your vocabulary. Both will be merged.",
  cardBase: "Suggested base form",
  cardBasedFrom: (met) => `Base form made from ${met}`,
  cardBaseWhy: "Why the base form?",
  cardBaseAbout: "Save the word in the suggested base form, so Triglosa recognizes it correctly in texts from now on and no word ends up in your vocabulary twice. For other forms or extra information, you can use the Note field.",
  cardKnownAs: (w) => `Already in your vocabulary as ${w}.`,
  cardKnownJoin: "Both will be merged.",
  cardBaseKept: "Already in your vocabulary.",
  cardKnownOpen: "Open",
  cardJoinWhy: "What happens when merging?",
  cardJoinAbout: "The word in your vocabulary stays as it is, with its progress. What it lacks comes from this flashcard: further meanings and examples (up to three) and, where it has none yet, notes, the sentence from the original text and the memory hook.",
  editJoinAbout: "This word is merged into the one already in your vocabulary, which keeps its form, its progress and everything in it. Further meanings and examples come from this one (up to three) and, where it has none yet, notes, the sentence from the original text and the memory hook. Of the two, the higher progress is kept for each direction.",
  cardKeepApart: "Don’t merge",
  cardApart: "Will be saved as a word of its own.",
  cardJoinAnyway: "Merge after all",
  cardLearnAdd: "Merge",
  cardAdded: "Merged into your vocabulary.",
  cardSame: "Already in your vocabulary as it is.",
  vocabularyEmpty: "You don’t have any words in your vocabulary yet.",
  /* Learning, its own area on a phone, while no word is being learned. */
  learningEmpty: "You’re not learning any words yet. Once you add some to your vocabulary, you can learn them here.",
  /* The ways a first word comes in, each a line under it. */
  vocabularyWays: {
    read: (card) => ["clicking ", card, " in a translation"],
    hide: (eye) => ["hiding a word you already know in a translation with ", eye],
    blank: (name) => ["clicking “", name, "” at the top"],
  },
  vocabularyMenu: "choosing one of the options for creating a flashcard in the menu of the Triglosa icon in the menu bar",
  learnAnswers: "Your answers",
  learnHelp: "How learning works",
  learnHelpAbout: "Triglosa asks you the words you are learning at growing intervals: first after a short while, then after days, weeks and finally months, each time roughly when you would otherwise forget the word. This system is called spaced repetition. A few minutes a day are enough to learn words for the long term.",
  learnHelpCounts: (fresh, due, settings) => [`“${fresh}” counts the words you see for the first time today, “${due}” those that are ready again today. You can set how many there are at most in the `, settings("settings"), "."],
  learnHelpDirection: "You learn a new word from the language you’re learning into yours first. The other way joins once you’ve known it twice in a row on two different days. A word comes up only one way a day.",
  /* Under a word's way, while the way into the language learned waits for the other. */
  wordWaitsForOther: (way) => `${way} joins once you’ve known the word the other way twice in a row on two different days.`,
  learnHelpDays: "The “Learning days” chart shows which of the last 30 days you learned on. Opened: the stronger a day’s color, the more answers.",
  vocabularyHelp: "How words get into the vocabulary",
  vocabularyHelpLead: "Add words to your vocabulary by:",
  /* The card shortcut, among the ways a word comes in (computers). */
  /* Selecting where the shortcut reads the selection (Windows, or the Mac
     with the permission granted and used), copying otherwise. */
  vocabularyShortcut: (name, selects, settings, key) => [selects ? "selecting" : "copying", ...(key ? [" text in any program and pressing ", key, " (change it in the ", settings("settings"), ")"] : [" text in any program and pressing the “", name, "” shortcut (set it in the ", settings("settings"), ")"])],
  vocabularyHelpWord: (learn, hide) => ["On each word’s page you can set whether you learn it ", learn, " and whether it is hidden in translations ", hide, "."],
  learnAnswersLead: "Answer honestly, and Triglosa knows best when to ask a word again.",
  reviewWrongHint: "Wrong, or it didn’t come to you – even if it was close.",
  reviewHardHint: "Right, but only after thinking, or you weren’t sure and guessed right.",
  reviewRightHint: "Right, and sure of it.",
  trayLearning: "Learning",
  trayDue: (count) => (count ? `${count} ready` : "all learned"),
  learnDue: (count) => (count === 1 ? "1 word ready" : `${count} words ready`),
  foreignLanguage: "Foreign language",
  reviewSpeak: "Say words aloud automatically",
  reviewSpeakStop: "Stop saying words aloud automatically",
  reviewSpeakSilent: "While the iPhone is set to silent, words are not said aloud automatically.",
  learnGaps: "Cover words you’re learning in translations",
  learnGapsHint: "Now and then one of your words, or its meaning, is covered in a translation. Click it to see it and answer as in your reviews.",
  learnTrayCount: "Show the number of words ready in the menu bar",
  learnTrayCountHint: "If the icon is hidden from the menu bar, the number appears in the Dock.",
  reviewToday: "Learning",
  readyToday: "Ready today:",
  vocabularyMine: "My vocabulary",
  reviewBack: "Back to review",
  practiceBack: "Back to the story",
  reviewNew: "New",
  reviewDueCount: "Review",
  reviewsOff: "Reviews switched off",
  reviewsOffWhy: "Switched off, as “Reviews per day” is set to 0 in the settings.",
  reviewMore: "Show notes and examples",
  directionOnly: (from, to) => `Only ${from} → ${to}`,
  ankiNoteField: "Notes and all other sections",
  reviewStart: "Review",
  reviewEnd: "End review",
  reviewFirstTime: "New",
  reviewNotThis: (words) => `Asked for is another word than ${words}, which shares a meaning`,
  reviewNotThisHelp: (sign) => ["After ", sign, " stands a word from your vocabulary that shares a meaning with the one asked for. So it is not that word but another one."],
  /* A meaning covered on a card asked for the word, and the way to see it. */
  reviewUnveil: "Reveal",
  reviewVeiledHelp: (tap) => `Sometimes one meaning is covered. Try to find the word without it, or ${tap ? "tap" : "click"} it to reveal it.`,
  reviewSenses: (count) => `${count} meanings`,
  reviewDone: "All done for today.",
  /* Why cards wait on the last page of the reviews: `kind` "due" or
     "fresh" (author 2026-12-01). */
  reviewHeld: (kind, settings) => [`${kind === "due" ? "Some words are still waiting for their review" : "Some new words are still waiting"}, but today’s maximum is reached. You can change it in the `, settings("settings"), "."],
  reviewPracticeOn: (name) => `You can keep learning any time with “${name}”.`,
  reviewAskMeaning: "What does it mean?",
  reviewShow: "Show answer",
  reviewWrong: "Didn’t know",
  reviewHard: "Knew it with effort",
  reviewRight: "Knew it",
  spaceKey: "Space",
  learnDirection: "Learning new words",
  learnDirectionHint: "What “Learn” is preset to when you create a flashcard. There and in the vocabulary you can also change it for each word.",
  learnNewPerDay: "New words per day",
  learnNewPerDayHint: "At most this many words never reviewed are added in one day.",
  learnOwnFirst: "Words you created before imported ones",
  learnOwnFirstHint: "Imported words are only added once none are waiting that you created yourself in Triglosa.",
  learnPerLanguage: "Learning settings per language",
  learnReviewsPerDay: "Reviews per day",
  learnReviewsPerDayHint: "At most this many reviews in one day. New words are only added while this limit has not been reached. At 0 nothing is reviewed; you can still practice sentences at any time.",
  learnReviewsTooFew: "Note: “Reviews per day” should be at least ten times “New words per day”. Otherwise reviews can pile up.",
  learnAutoHide: "Hide learned words automatically",
  learnAutoHideHint: "A word whose progress has reached the fourth level no longer appears among the terms of a translation.",
  learnCardExamples: "Automatically add examples to new flashcards",
  learnCardExamplesHint: "When a flashcard is created, the AI model adds two examples.",
  reviewLeft: (count) => `${count} left`,
  reviewAskWord: (language) => `How do you say it in ${language}?`,
  practiceStart: "Practice sentences",
  practiceLead: "The AI writes a short story from your words, and you translate it sentence by sentence.",
  reviewLead: "The words ready today, one after another.",
  practiceWish: "Optional: a topic or grammar point for the story",
  /* Ideas for the wish, one at a time in its empty field (author
     2026-11-27). */
  practiceIdeas: [
    "Mishap at the amusement park",
    "Past tenses",
    "Conditionals",
    "A missed train",
    "Cooking for guests",
    "A quarrel between neighbors",
    "The imperative",
    "The passive",
    "A job interview",
    "Lost in a strange city",
    "Asking questions",
    "A day at the beach",
    "Reflexive verbs",
    "If I were rich …",
    "At the doctor’s",
    "Plans for the future",
    "A strange noise at night",
    "Modal verbs",
    "Comparisons",
    "Moving house",
    "Shopping at the market",
    "A bike breakdown",
    "Giving advice",
    "Polite requests",
    "A runaway pet",
    "Reported speech",
    "A birthday gone wrong",
    "Sentences with because and although",
    "Holiday weather chaos",
    "A first date",
    "Negation",
    "A find in the attic",
    "Habits in the past",
    "An open-air concert",
    "Time expressions",
    "A mystery on the night train",
    "Complaining in a restaurant",
    "Regrets",
    "A contest among friends",
    "Describing feelings",
    "A day without electricity",
    "Relative clauses",
    "Telling things in order",
    "Trouble in the garden",
    "A hike in the fog",
    "A misunderstanding on the phone",
    "Where things are",
    "Pronouns",
    "A robot in the household",
    "Grandparents telling of the old days",
  ],
  practiceMost: "Sentences",
  practiceFewer: "One sentence fewer",
  practiceMore: "One sentence more",
  practiceShow: "Show translation",
  practiceTypeHere: "Optional: type your translation",
  practiceHintLine: "Click an underlined word to see its first letter.",
  practiceEnd: "End practice",
  practiceHelpThinking: "The AI model thinks while writing the story, so it takes a little longer. With small models, the quality of the stories can still vary. Then it can help to leave out a topic or grammar point for the story.",
  practicePlain: (why) => `This story was written without thinking (${why}), so it may make less sense. Please choose another AI model in the settings or report it on GitHub.`,
  practicePlainWhy: { refused: "refused", room: "ran out of room to think", time: "out of time" },
  practiceHelpHint: "If you needed the first letter or only worked the word out from the sentence, choose “Knew it with effort” at most.",
  practiceYours: "Your answer",
  practiceFeedback: "Get feedback on my answer",
  practiceFeedbackWorking: "Writing feedback. This can take a moment …",
  practiceFeedbackPlain: (why) => `This feedback was written without thinking (${why}), so it may contain mistakes. Please choose another AI model in the settings or report it on GitHub.`,
  practiceSolution: "Solution",
  practiceTranslation: "Translation",
  practiceWriting: "Writing the story. This can take a moment …",
  practiceGradesLine: (count) => (count === 1 ? "Did you know the word?" : "Did you know the words?"),
  practiceNext: "Next",
  practiceAnother: "Another story",
  practiceRest: (unused, again, more, another) => {
    const said = [
      unused ? `${unused === 1 ? "1 word" : `${unused} words`} didn’t make it into the story because the AI model found no good place for ${unused === 1 ? "it" : "them"}.` : "",
      again ? `${again === 1 ? "1 word comes" : `${again} words come`} up again today after your answers.` : "",
      more ? `${more === 1 ? "1 more word is" : `${more} more words are`} ready today.` : "",
    ].filter(Boolean).join(" ");
    const one = unused + again + more === 1;
    return `${said} Practice ${one ? "it" : "them"}${another ? " in another story or" : ""} ${one ? "on its own" : "one by one"}.`;
  },
  practiceStory: "Your story",
  practiceNone: "No suitable sentence received. Please try again.",
  tryAgain: "Try again",
  practiceAsCards: "Review one by one",
  practiceSentenceOf: (n, total) => `Sentence ${n} of ${total}`,
  practiceNoModel: (settings) => ["Connect an AI model in the ", settings("settings"), " to practice sentences."],
  practiceNoneReady: "No word is ready today. The sentences are made with words from your vocabulary, as far as there are fitting ones.",
  practiceReadyFor: (count) => `The words ready are enough for about ${count === 1 ? "one sentence" : `${count} sentences`}. The other sentences are made with further words from your vocabulary, as far as there are fitting ones.`,
  vocabularyNone: "No word found.",
  vocabularySearch: "Search",
  vocabularySearchClear: "Clear",
  vocabularyOnCard: "Found elsewhere",
  vocabularyAll: "All",
  vocabularyLearning: "Learning",
  vocabularyWaiting: "Never asked yet",
  vocabularyForgotten: "Often not known",
  vocabularyNotLearning: "Not learning",
  vocabularyCreated: "Created by you",
  vocabularyImported: "Imported",
  vocabularyHiddenInTerms: "Hidden in terms",
  vocabularyHidden: "Hidden",
  vocabularyExport: "Export vocabulary",
  vocabularyExportDo: "Export",
  vocabularyExported: "Saved to the Downloads folder.",
  levels: ["New", "Just learned", "Holds about a week", "Holds about a month", "Holds about half a year or more"],
  vocabularyWord: "Word",
  vocabularyMeaning: "Meaning",
  vocabularyAdded: "Added",
  vocabularyLevel: "Level",
  growthShow: "Expand",
  growthHide: "Collapse",
  growthHalfYear: "Last 6 months",
  growthYear: "Last year",
  growthAllTime: "All time",
  growthToday: "today",
  growthChart: "How your vocabulary grew",
  learnDaysTitle: "Learning days",
  learnDaysChart: "The days you learned on",
  learnDaysAverage: (count) => `⌀ ${count} ${count === 1 ? "answer" : "answers"} a day`,
  growthKept: "Still among the terms",
  vocabularyHelpBars: "The bars show how well you already know a word:",
  vocabularyHelpCollection: "The bar above the list counts your words:",
  wordHiddenInTerms: "Hidden from terms",
  sheetBack: "Back",
  /* A new card's way out: it leaves the card unsaved. */
  cardDiscard: "Discard",
  vocabularyFilter: "Filter",
  vocabularySort: "Sort",
  vocabularyCount: (count) => `${count} ${count === 1 ? "word" : "words"}`,
  vocabularySorts: { word: "By word", meaning: "By first meaning", newest: "Newest first", oldest: "Oldest first", level: "Lowest level first", levelHigh: "Highest level first" },
  wordEdit: "Edit word",
  wordDue: (when) => `Next review: ${when}`,
  standingReady: "Ready today",
  standingPlace: (n) => `Number ${n} in the queue`,
  standingFirst: (when) => `First review: ${when}`,
  standingHeld: "Ready, but today’s limit is reached",
  groupVocabulary: "Vocabulary",
  groupLearning: "Learning",
  exportPerLanguage: "Export per language",
  vocabularyExportHint: "Saves your whole vocabulary as a file in the Downloads folder, including your learning progress.",
  vocabularyExportLanguage: "Export this language",
  vocabularyExportLanguageHint: (name) => `Saves your words in ${name} as a file in the Downloads folder, including your learning progress.`,
  vocabularyImport: "Add to vocabulary",
  vocabularyImportHint: "Adds the words of a file that Triglosa exported or that an AI chatbot wrote with the prompts below. Before anything is saved, you see what it adds. Nothing is deleted: the words and learning progress you already have stay.",
  importChoose: "Choose file …",
  importLearned: (n, ready) => `${n === 1 ? "1 word" : `${n} words`} with learning history${ready ? (n === 1 ? ", ready today" : `, ${ready} of them ready today`) : ""}:`,
  importFresh: (n) => (n === 1 ? "1 word never learned:" : `${n} words never learned:`),
  importKept: (n) => (n === 1 ? "1 word under “Not learning”, not reviewed:" : `${n} words under “Not learning”, not reviewed:`),
  importSaid: (n) => (n === 1 ? "1 word imported." : `${n} words imported.`),
  importJoined: (n) => (n === 1 ? "1 word is already there and gets the file’s answers added:" : `${n} words are already there and get the file’s answers added:`),
  importSame: (n) => (n === 1 ? "1 word is already there and stays as you have it." : `${n} words are already there and stay as you have them.`),
  importExisting: (n) => (n === 1 ? "You already have 1 word:" : `You already have ${n} words:`),
  importExistingChoice: "Already in your vocabulary",
  importExistingMine: "Keep my version",
  importExistingFile: "Take the file’s version",
  importExistingSkip: "Don’t import",
  importExistingWays: [
    "Keep my version: meanings, notes and examples stay as you have them.",
    "Take the file’s version: meanings, notes and examples come from the file. Whatever the file doesn’t hold stays as it is.",
    "Don’t import: these words stay exactly as they are.",
  ],
  importExistingAnswers: (n) => (n ? `${n === 1 ? "1 of these words brings" : `${n} of these words bring`} learning history from the file. With the first two choices it’s added to yours; your own always stays.` : "The file brings no learning history for these words. Your own always stays."),
  importPackHeld: (name) => `This name exists already: the new words join the import “${name}”.`,
  importSkipped: (n) => (n === 1 ? "1 entry is left out: its language or word is missing, or Triglosa doesn’t know the language." : `${n} entries are left out: their language or word is missing, or Triglosa doesn’t know the language.`),
  importTwice: (n) => (n === 1 ? "1 word appears more than once in the file and is joined into one, keeping all its answers and meanings." : `${n} words appear more than once in the file and are each joined into one, keeping all their answers and meanings.`),
  importMore: (words, n) => `${words} and ${n} more`,
  importNothing: "Nothing new in this file.",
  importUnreadable: "This file is not a vocabulary. Please choose a file that Triglosa exported or that an AI chatbot wrote with the prompts below.",
  importTake: "Import",
  importTaken: "Imported",
  exportFailed: "The file could not be saved. Please check that the Downloads folder can be written to.",
  importFailed: "The words could not be imported. Please try again.",
  importAside: "Discard",
  exchangeOther: "Exchange with other apps",
  exchangeOtherHint: "An AI chatbot you trust can turn another app’s cards, for example Anki’s, into a file for Triglosa, and Triglosa’s export into cards for the other app, including your learning progress. Copy the matching prompt and give it to the AI chatbot with the file. The AI chatbot then sees every word in it and every past review with its date, time and your answer.\nNote: success is not guaranteed. Choose a capable AI chatbot, think along, and preferably convert each language and each deck on its own, not several at once.",
  exchangeImportCopy: "Copy prompt for importing",
  exchangeExportCopy: "Copy prompt for exporting",
  wordDirection: "Learn",
  wordAnswers: "Last answers",
  directionBoth: "In both directions",
  directionOff: "Off",
  wordRemove: "Remove from vocabulary",
  wordRemoved: (word) => `“${word}” removed.`,
  undo: "Undo",
  wordCreated: (date) => `Created on ${date}`,
  wordImported: (date) => `Imported on ${date}`,
  wordImportedFrom: (date, name, link) => [`Imported on ${date} from `, link(`“${name}”`)],
  vocabularyPacks: "Imports",
  packRemove: "Remove this import",
  packRemoved: (n, name, language) => `${n === 1 ? "1 word" : `${n} words`} from “${name}” removed (${language}).`,
  importPack: "Import name",
  importPackHint: "Under this name you can filter your vocabulary by the new words and remove them together later.",
  packMake: "Have words made",
  packMakeHint: "An AI chatbot you trust can put together words on a topic at your level. Copy the prompt, change the language, level, topic and number in it, and give it to the AI chatbot. Add the file it writes for you above with “Add to vocabulary”.\nNote: an AI chatbot can be wrong. Choose a capable AI chatbot, think along, and look over the words before you learn them. The words of one import can be removed together in your vocabulary.",
  packCopy: "Copy prompt for new words",
  /* What stands in the title bar of its own window. */
  cardCreate: "Create flashcard",
  cardLanguage: "Language of the flashcard",
  sourceLanguage: "Change the language",
  addLanguage: "Add a language",
  removeLanguage: "Remove the language",
  closeMarked: "Close the selection",
  unknownLanguage: "Unknown language",
  added: "Added",
  synonymBack: "Previous word",
  synonymForward: "Next word",
  /* The three field headings. The first two only stand where the language
     is unknown; otherwise the language's own name does, from its pack. */
  cardTerm: "Foreign language",
  cardMeaning: "Native language",
  cardNote: "Notes",
  cardAside: "Note",
  cardLearning: "Learning",
  cardHook: "Memory hook",
  cardAddHook: "Add a memory hook",
  cardRemoveHook: "Remove memory hook",
  /* The two lines under an explanation. Unlabelled they were two paragraphs
     of running text, and nothing said that one was an example or that the
     other was that example translated. */
  cardToAnki: "Save to Anki",
  cardAnkiSetup: "Choose an Anki deck",
  /* Without a field of its own the explanation would be lost in silence. */
  cardNoteUnmapped: (settings) => ["No field mapped — these lines will not go to Anki. Give them a field in the ", settings("settings"), " under “Anki fields”."],
  /* What came of the attempt, in a sentence that says what happened and
     what to do about it — and that stays. "Not added" on the button,
     vanishing after a second and a half, cost an afternoon: the actual
     cause was in Anki's answer and was being thrown away.

     Anki's own words follow in brackets where they are the explanation, and
     only there. The reader's own sentence comes first, because "cannot
     create note because it is empty" alone tells nobody what to do. */
  ankiSaved: (deck) => (deck ? `The card is in the deck "${deck}".` : "The card is in the deck."),
  cardClosing: "The window will close.",
  ankiDuplicate: "This card is already in the deck — Anki compares the note type’s first field.",
  ankiSending: "Adding …",
  ankiFailed: ({ kind, detail, lies, deck } = {}) => {
    const said = detail ? ` (${detail})` : "";
    if (kind === "unreachable") {
      return "Anki is not answering. Please start Anki and check that AnkiConnect is installed.";
    }
    if (kind === "unconfigured") {
      return "No deck chosen. Please choose one in the settings under \"Anki\".";
    }
    if (kind === "empty") {
      return "The note’s first field would be empty" + said
        + ". Please map it to one of the three parts of a card in the settings.";
    }
    if (kind === "no-deck") {
      return "Anki does not know this deck" + said + ". Please choose it again in the settings.";
    }
    if (kind === "no-note-type") {
      return "Anki does not know this note type" + said + ". Please choose it again in the settings.";
    }
    if (kind === "misplaced") {
      return `The card is in the deck "${lies}" in Anki instead of "${deck}". Please update the AnkiConnect add-on in Anki.`;
    }
    return "Anki did not add the card" + said + ". Please try again.";
  },
  detecting: "Recognizing the language…",
  onlyBeginning: "The text is very long, so only the beginning was read.",
  nothingOn: (word) => `No explanation received for “${word}”.`,
  searching: "searching…",
  cardDetecting: "Finding the language…",
  cardCreating: "Creating the flashcard…",
  cardSlipWord: (language) => `The word looks like ${language}.`,
  cardSlipMeaning: (language) => `The meaning looks like ${language}.`,
  cardSlipBoth: "The word and its meaning look swapped.",
  cardSlipSwap: "Swap",
  cardSlipAnyway: "Translate anyway",
  cardSlipChoose: (language) => `Choose ${language}`,
  cardStale: (language) => `The card is still in ${language}.`,
  cardRemake: (language) => `Make it again in ${language}`,
  cardImproveNothing: "No usable improvement received. The flashcard stays as it was.",
  /* Without a model: Apple writes the side a card is missing. */
  cardCompleteNothing: "No translation received from Apple. Please check the language packs in the settings.",
  cardHow: "Connect an AI model in the settings for a more accurate translation, an explanation and example sentences.",
  linking: "linking…",
  noTerms: "no difficult terms found",
  noTerm: "no difficult term found",
  noVerbs: "no difficult verb forms found",
  /* A section with nothing at or near the reader's level in the language. */
  noneAbove: (level) => `nothing above ${level} level found`,
  /* A locked area says what would stand in it — the same hint three times
     over reads as noise. How to open it stands once, underneath. */
  /* Said where Apple translated, before what a model adds there. */
  byApple: "Translated by Apple (on this device).",
  unreachableByApple: "No connection to the AI model, Apple translated instead. Please check your internet connection and the settings.",
  localUnreachableByApple: "No connection to the local AI model, Apple translated instead. Please start the program it runs in and check the settings.",
  lockedHow: (settings) =>
    ["Connect an AI model in the ", settings("settings"), " for more accurate translations, highlighted terms and explanations of every word."],
  lockedHowShort: (settings) =>
    ["Connect an AI model in the ", settings("settings"), " for more accurate translations, other meanings and explanations."],
  /* Both ways were tried and neither answered. What must not stand here is
     the note about language packs: that one is only true where the device
     was the only engine there was. */
  /* The fact alone. The reason stands once under the sheet, and advice
     repeated in four areas at once is the same noise as the message it
     replaced. */
  noAnswer: "No answer received.",
  /* What went wrong, in one sentence that needs no knowledge of error
     codes: what happened and what can be done about it. The number comes
     along because it helps in a support answer — but never on its own.
     Which kind it is, is decided in faults.js.
     Every message has the same shape: briefly what happened, then one sentence with "Please" saying what to do. */
  faults: {
    unreachable: (f) => f.local
      ? "No connection to the local AI model. Please start the program it runs in and check the settings."
      : "No connection to the AI model. Please check your internet connection and the settings.",
    insecure:
      "The server address is unencrypted (http). Please use https or an address in your own network, in the settings.",
    timeout: "The AI model took too long. Please try again.",
    key: (f) =>
      `The API key is missing or was rejected${why(f)}. Please check it in the settings.`,
    notFound: (f) =>
      `Address or model not found${why(f)}. Please check both in the settings`
      + (f.versioned ? "." : " – often “/v1” is missing at the end of the address."),
    policy: (f) =>
      `This AI model is not available under your privacy settings at the provider${why(f)}. Please choose another model in the settings or change the privacy settings at the provider.`,
    refused: (f) =>
      `The AI model rejected the request${why(f)}. Please check the settings.`,
    credit: (f) =>
      `The credit at the AI model’s provider is used up${why(f)}. Please top it up with the provider.`,
    busy: (f) =>
      `The AI model is overloaded right now${why(f)}. Please try again later.`,
    server: (f) =>
      `The AI model’s provider has a problem${why(f)}. Please try again shortly.`,
    status: (f) =>
      `Unexpected answer from the AI model${why(f)}. Please check the settings.`,
    empty: "The AI model sent an empty answer. Please try again.",
    thinking: (f) =>
      f.open
        ? `${f.model || "This AI model"} used up all the room for its answer on thinking${why(f)}. `
          + "Please choose another model in the settings."
        : `${f.model || "This AI model"} thinks before every answer${why(f)}. `
          + "Please choose another model in the settings, or “Up to the model” under “Thinking”.",
    noModel:
      "No model is loaded in the local server. Please load one or enter a model name in the settings.",
    unnamedModel:
      "No model is entered for this provider. Please enter a model’s name in the settings.",
    elevated: "The program in front is running as administrator, so Triglosa cannot read it. Please run Triglosa as administrator too or copy the text.",
    keyStore: "The API key could not be read from the system’s key store. Please try again or enter the key again in the settings.",
    unknown: (f) => f.detail || "Something went wrong. Please try again.",
  },
  /* Not the same as a missing language pack: here the helper is not there
     at all, and no download answers that. */
  noDevice:
    "Apple’s translation is not answering. Please set up an AI model in the settings.",
  oldSystem:
    "Apple’s translation needs iOS 26. Please update your iPhone or set up an AI model in the settings.",
  onlyKnownLanguages:
    "Apple’s translation does not know this language. Please set up an AI model in the settings.",
  pairMissing: (from, to) =>
    `The language pack ${from} → ${to} is missing. Please set up an AI model in the settings, or download the language pack there under Translations.`,
  /* Only where the pack can be downloaded; where Apple cannot translate the
     pair at all, `pairUnsupported`. */
  packMissing: (from, to) =>
    `The language pack ${from} → ${to} is missing. Please download it in the settings under Translations.`,
  pairUnsupported: (from, to) =>
    `Apple’s translation cannot translate ${from} → ${to}. Please set up an AI model in the settings.`,

  groupLanguages: "Languages",
  groupSections: "Terms and verb forms",
  groupModel: "AI model",
  groupTranslation: "Translations",
  groupWindow: "Appearance",
  groupShortcuts: "Shortcuts",
  groupReading: "Text from other apps",
  groupReadingEntry: "Text from other apps",
  groupCards: "Anki",
  ankiLead: "Anki is a widely used flashcard app with its own reviews. Here you can set up Triglosa so that you can save new flashcards straight into Anki.",
  ankiImport: (link) => ["You can find out how to import flashcards from Anki in the settings under ", link("Vocabulary"), "."],
  /* Syncing the reader's devices (platform/sync.js): the page, what is
     shared and what not, and what keeps it quick. */
  groupSync: "Sync",
  syncIntro: "Triglosa can keep your languages, your vocabulary and your progress the same across several devices. Between Macs and iPhones, this works through iCloud Drive, in the folder “Triglosa”. Between computers, it works through a folder of your choice that you sync yourself, for example with Dropbox.",
  syncWhat: "What is synced?",
  syncShared: [
    "your languages and levels",
    "your whole vocabulary in all languages, including your progress",
    "the “Learning settings per language”",
    "the setting “Hide learned words automatically”",
  ],
  syncTipsHead: "For syncing to work reliably",
  syncTips: [
    "Turn on iCloud Drive on your Mac and on an iPhone: in System Settings under your name › iCloud › iCloud Drive. On an iPhone, Triglosa must be turned on there as well.",
    "Let iCloud Drive use cellular data on an iPhone (Settings › Cellular › iCloud Drive).",
    "Make sure your iCloud storage isn’t full.",
  ],
  syncTimes: "On your Mac, Triglosa syncs every minute while it runs, even in the background. On an iPhone, it syncs when you open the app, every minute while it’s open, and when you leave it.",
  syncFolderTips: [
    "Choose a folder that Dropbox, OneDrive, Google Drive or a similar service syncs across all your computers.",
    "Choose the same folder on every computer.",
    "Keep the service running and signed in on every computer.",
    "An iPhone can’t use such a folder; it syncs with a Mac through iCloud Drive only.",
  ],
  syncFolderTimes: "Triglosa syncs every minute while it runs, even in the background.",
  syncOn: "Sync",
  syncPlace: "Location",
  syncPlaces: {
    icloud: "iCloud Drive",
    folder: "Your own folder",
  },
  syncPlaceHints: {
    icloud: "The folder “Triglosa” in your iCloud Drive, which the iPhone app uses too.",
    folder: "Choose a folder that Dropbox, OneDrive, Google Drive or a similar service syncs across all your computers, for example to sync with a Windows PC too. Choose the same folder on every computer and keep the service running there. An iPhone can’t use such a folder; it syncs through iCloud Drive only.",
  },
  syncFolder: "Folder",
  syncFolderChoose: "Choose folder…",
  syncFolderNone: "No folder chosen yet.",
  syncStatus: "Status",
  syncAttention: "Problem syncing",
  syncPending: "Syncing shortly…",
  syncNow: "Sync now",
  syncNowDone: "Synced",
  syncLast: (when) => `Last synced ${when}.`,
  syncWhen: ({ today, time, date }) => (today ? `today at ${time}` : `on ${date} at ${time}`),
  syncOthers: (list) => `Other devices: ${list}.`,
  syncDevice: (name, when) => `${name}, last change from there ${when}`,
  syncAlone: "No other device found yet.",
  syncDevices: {
    mac: "Mac",
    windows: "Windows PC",
    ios: "iPhone",
  },
  syncFaults: {
    icloud: "No access to iCloud Drive. Please turn on iCloud Drive in System Settings under your name › iCloud.",
    nofolder: "No folder chosen yet. Please choose one here.",
    folder: "The folder can’t be reached. Please choose it here again.",
    denied: "Triglosa isn’t allowed to access the folder. Please allow it in System Settings under Privacy & Security › Files & Folders.",
    write: (detail) => `The file in the folder wasn’t saved${detail ? ` (${detail})` : ""}. Please try again.`,
    unknown: (detail) => `Sync failed${detail ? ` (${detail})` : ""}. Please try again later.`,
  },
  syncWarnings: {
    quota: "Your iCloud storage is full. Please free up space in System Settings under your name › iCloud.",
    newer: "Another device uses a newer version of Triglosa. Please update Triglosa on this device.",
    unread: "One file from another device could not be read yet. Please try again later.",
    unsent: "This Mac hasn’t uploaded its latest changes to iCloud yet. Please keep Triglosa open and check in System Settings under your name › iCloud that iCloud Drive is turned on.",
  },
  groupAbout: "About Triglosa",
  aboutVersion: (version) => `Version ${version}`,
  aboutNotes: "Show release notes",
  /* The way to the project, then a box for help and one for feedback, each with a sentence with its link in it. */
  aboutProject: (link) => ["You’ll find everything about Triglosa, and its code, on ", link("GitHub"), "."],
  groupHelp: "Help",
  aboutHelp: (link) => ["More help is in the ", link("README"), "."],
  groupFeedback: "Feedback",
  aboutIssues: (link, mail) => ["If you run into a problem or would like a feature, feel free to open an ", link("issue"), " on GitHub or write an email to ", mail("triglosa@posteo.de"), "."],
  /* The way to rate the app in the store it came from: a phone, a Store copy on Windows. */
  groupRate: "Rate Triglosa",
  aboutRate: (system) => {
    const where = { ios: "on the App Store", windows: "in the Microsoft Store" }[system];
    return `Triglosa is free and open source. A rating ${where} helps other learners find it. Thank you!`;
  },
  rateNow: "Rate now",
  /* The other two systems Triglosa is made for, the link leading to the README's installing. */
  aboutElsewhere: (system, link) => ["Triglosa is also available for ", link({ mac: "Windows and iPhone", windows: "Mac and iPhone", ios: "Windows and Mac" }[system]), "."],
  updatesCheck: "Check for updates",
  updatesChecking: "Checking …",
  updatesHint: "Asks GitHub for the newest version. An update is downloaded only when you click “Install now”.",
  updatesNone: "You have the latest version.",
  updatesFound: (version) => `Version ${version} is available.`,
  updatesDownload: "Show download and release notes",
  updatesInstall: "Install now",
  updatesLoading: (percent) => `Downloading … ${percent} %`,
  updatesInstalling: "Installing … Triglosa will restart.",
  updatesInstallNone: "This version cannot be installed from here. Please download it yourself.",
  updatesInstallUnreachable: "The update could not be downloaded. Please try again later.",
  updatesInstallFailed: (detail) => `The update was not installed${detail ? ` (${detail})` : ""}. Please download it yourself.`,
  diagnosticsCopy: "Copy diagnostics",
  diagnosticsHint: "For a problem report: version, system, languages, who translates (AI model or device), which AI model, recent failures and the app’s last steps. Never your texts or your API key. Nothing is sent; you paste it yourself.",
  updatesFailed: (status) => `No answer from GitHub${status ? ` (${status})` : ""}. Please try again later.`,

  /* Two switches rather than one: the card itself never leaves the machine
     and is therefore on, while handing it to another program is a separate
     decision. */
  optionOff: "off",
  ankiEnabled: "Offer saving to Anki",
  ankiNeeds: (code) => `For this you need Anki with the current version of the AnkiConnect add-on. You install it in Anki under Tools → Add-ons with the code ${code}.`,
  ankiSync: "Sync Anki after every card",
  ankiSyncHint:
    "Works only where AnkiWeb is set up.",
  ankiSearching: "Looking …",
  ankiMissing:
    "Anki is not answering. Please start Anki and check that AnkiConnect is installed.",
  ankiRecheck: "Look again",
  ankiLaunch: "Start Anki",
  ankiStarting: "Starting Anki …",
  ankiDeck: "Anki deck",
  ankiAddLanguage: "Add a language",
  ankiRemoveLanguage: "Remove language",
  ankiTargetChoice: "Language",
  ankiPerLanguage: "Anki settings per language",
  ankiDeckHint:
    "Any deck Anki reports. A name that is not there yet is created the first time a card is saved.",
  ankiNewDeck: "New deck …",
  ankiDeckList: "From the list",
  ankiNoteType: "Anki note type",
  ankiNoteTypeHint: "The note type decides which fields a card has.",
  /* The note type is the question nobody has an answer to off the top of
     their head. Anki has one: which type the cards in this deck actually
     use. Where the deck is empty the choice is left to the reader: a tip
     about Anki's own screens was wrong, and its names are translated. */
  ankiNoteTypeUsed: (count) => `in this deck (${count})`,
  ankiNoteTypeFound: (name) =>
    `The cards in the selected deck use the note type "${name}".`,
  ankiNoteTypeLook:
    "The selected deck has no cards yet to read the note type from. Please choose it yourself.",
  ankiFields: "Anki fields",
  ankiFieldsHint: "Which field of the Anki note type gets which sections of Triglosa’s flashcard.",
  ankiNoField: "— do not write",
  /* Not magic: Anki decides at that one field whether a note is empty, and
     refuses it otherwise. On many note types it is called "ID"
     and means nothing to a reader, so nobody would have mapped it — and
     every card was refused. */
  ankiFirstField: (name, language) =>
    `The note type’s first field ("${name}") also gets the word in ${language}. Anki will not take a note whose first field is empty.`,

  languagesIntro: (three) => [three ? "Triglosa translates every text in one of these three languages into the other two. Texts in any other language are translated into your native language and your second language." : "Triglosa translates every text in one of these two languages into the other. Texts in any other language are translated into both.", "In the translation window you can change a translation’s language for a while or add a third. That holds until you quit Triglosa."],
  languagesLevel: "The levels you set decide which terms and verb forms get explained in each language, and how simply explanations, example sentences and stories are written: in the translation window, on flashcards and when you practice sentences.",
  moreLanguagesHeading: "More languages you learn",
  firstLanguage: "Native language",
  firstLanguageHint: "Also the app’s language.",
  firstLanguageKeeps: "Your words stay in the language they were written in.",
  firstLanguageCards: (count, written, now) => `${count === 1 ? "One word in your vocabulary is" : `${count} words in your vocabulary are`} written in ${written}. New ones will be written in ${now}.`,
  secondLanguage: "Second language",
  thirdLanguage: "Third language",
  moreLanguage: (n) => (["Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth"][n - 4] || `${n}th`) + " language",
  noThird: "none",
  languagesTuned: "Optimized",
  languagesOther: "Not optimized",
  otherLanguageHint:
    "Triglosa is not optimized for this language: mistakes are more frequent, and there is no “Verb forms” section, autocorrection or automatic base forms. The more capable the AI model, the better the result.",
  /* One word per step, for anyone the scale means nothing to. */
  levelOf: (language) => `Level in ${language}`,
  levelNames: {
    A1: "Beginner",
    A2: "Basics",
    B1: "Intermediate",
    B2: "Upper",
    C1: "Advanced",
    C2: "Near-native",
  },
  showModes: {
    never: "never",
    learned: "for every optimized language you learn",
    foreign: "for all optimized foreign languages",
  },
  /* Terms are found in languages the app does not support as well. */
  termModes: {
    never: "never",
    learned: "for every language you learn",
    foreign: "for all foreign languages",
    all: "for all languages",
  },
  showVerbsHint: "Base form, person and tense for up to three verb forms in the text that are hard at your level. Not at level C2.",
  showTermsHint: "Explanations for up to three words or idioms in the text that are hard at your level.",
  showTerms: "Show terms",
  showVerbs: "Show verb forms",
  underline: "Coloured underlines in the text",
  searchEngine: "Search engine",
  searchHint: "For looking up terms and selected words on the web.",
  searchSystem: "as set in Safari",
  glance: "Translation over the word",
  glanceHint: "Shows over words in foreign languages what they correspond to in your language while the mouse is over them.",
  /* What the three rows decide between them stands above them rather than
     in one row's hint: without a model half the app is gone, and that
     belongs at the head of the group. */
  modelIntro:
    "Without an AI model, only Apple’s translation on this device is available, where its language pack is downloaded. An AI model brings more accurate translations, explanations, verb forms, ready-filled flashcards and other features. Triglosa does not come with one.",
  modelQuestion: "Where should the AI model come from?",
  modelWays: "One option that works well is the established cloud provider OpenRouter. Alternatively, you can enter any provider or server.",
  setupOnline: "OpenRouter",
  setupOnlineLine: "A provider of its own with many models, where you top up credit. The recommended model is accurate, fast and inexpensive: depending on use, $5 of credit lasts about a year.",
  setupOwn: "Any provider",
  setupRecommended: (name, filled) => `Recommended model: ${name}${filled ? ", already filled in" : ""}`,
  setupOnlineSteps: (site, credits, key, privacy) => [
    ["Create an account at ", site("openrouter.ai"), "."],
    ["Add ", credits("credit"), "."],
    ["Create an ", key("API key"), " and paste it below."],
    ["Optional: turn on “Zero Data Retention” in the ", privacy("privacy settings"), "; OpenRouter then sends your texts only to providers that do not store them."],
  ],
  setupOnlinePaidTake: "Fill in the recommended model",
  setupKinds: "Triglosa works with AI models from cloud providers and with local models on your computer. A cloud model is usually faster and more accurate. A local one is free and no text leaves your computer, but it needs enough memory. A model whose thinking can be switched off works best. For one that always thinks, choose “Up to the model” under “Thinking”.",
  setupMore: (guide) => ["More on choosing a provider, and a comparison of models, in the ", guide("README"), "."],
  setupChatbot: "Tip: If you have questions, you can copy this prompt and send it to an AI chatbot you trust. It tells the chatbot which system and which version of Triglosa you use, and asks it to guide you through setup step by step.",
  setupPromptCopy: "Copy prompt for an AI chatbot",
  /* What the chatbot is told: only what holds for every reader of this
     system, never what is set — a reader asking may have clicked about. */
  setupPrompt: ({ app, system, computer, url, n }) => `I am setting up ${app} on ${system} and need help connecting an AI model. Help me step by step and answer in English. When you need to know what I see on the screen, suggest that I describe it or send you a screenshot. If you know that I already have an account with a suitable provider, tell me whether and how I can use it.

Please read the whole guide for this: ${url}

The essentials, in case you cannot open it: Triglosa needs an AI model through an OpenAI-compatible API, in the cloud${computer ? " or local" : ""}, preferably one that can answer without thinking. For a model that always thinks, there is the option “${n.open}” under “${n.thinking}”. The model is set up in the settings on the page “${n.page}”: under “${n.online}” only the “${n.apiKey}” is missing; under “${n.own}”, “${n.endpoint}”, “${n.model}” and “${n.apiKey}” are needed. “${n.test}” shows whether it works.`,
  setupGuide: "Setup guide",
  setupHelp: "Help with choosing and setup",
  endpoint: "Server address",
  endpointHints: {
    own: "The provider’s or local server’s base URL, usually ending in /v1.",
  },
  endpointFill: "Fill in the address for:",
  model: "Model",
  modelHints: {
    named: "The model’s name, exactly as the provider writes it.",
    online: "Preferably a model from OpenRouter whose thinking can be switched off.",
    own: "If left empty, the app takes the first model the server offers.",
  },
  apiKey: "API key",
  apiKeyEmpty: "none stored",
  apiKeyHints: {
    online: "Your API key from OpenRouter. Stored in the system’s key store, not in Triglosa’s settings file.",
    own: "Stored in the system’s key store, not in Triglosa’s settings file. A local model usually needs none.",
  },
  forgetKey: "Forget",
  keySaveFailed: (detail) =>
    `The API key was not saved${detail ? ` (${detail})` : ""}. Please try again.`,
  thinking: "Thinking",
  thinkingModes: { fast: "Fast", thorough: "Thorough", model: "Up to the model" },
  thinkingHints: {
    fast: "The AI model thinks only for a few tasks: practice stories, feedback on your answers, more detailed explanations, and notes and further meanings for flashcards. For everything else, Triglosa tells it not to think.",
    thorough: "The AI model also thinks about verb forms and when you translate one to three words (dictionary mode). These answers are more accurate, but take longer and cost more.",
    model: "Triglosa gives the AI model no instructions about thinking. Useful when a model’s thinking cannot be switched off, when Triglosa’s instructions cause problems with a model, or when you want to leave the decision to the model.",
  },
  thinkingCosts: "Answers can take much longer and cost much more.",
  thinkingLocal: "With local models it is usually not worth it.",
  testConnection: "Test connection",
  testing: "Testing…",
  testOk: (name, thinks, here, open) => `Answers, with “${name}”.` + (here ? " It runs on this computer, and no text leaves it." : "") + (!thinks ? "" : open ? " It thinks before it answers, so answers take longer and cost more." : " It always thinks, so answers may be missing or cut off. Please choose “Up to the model” under “Thinking”, or take another model."),

  translator: "Translation by",
  translatorModes: { model: "AI model", device: "Apple (on this device)" },
  /* Apple's translation is an extra: measured, it is wrong in sense about
     one translation in four, a cloud model in one of three hundred. What
     speaks for it is speed, and that it works offline. */
  dictionaryHeading: "Apple’s dictionary",
  dictionaryIntro:
    "Without an AI model, or when it doesn’t answer, a word shows the button “Show in Apple’s dictionary” instead of an explanation. It appears when a dictionary in the word’s language is loaded and the word is in one of the dictionaries.",
  dictionaryManage: "Open Dictionary",
  dictionaryManageHint: "Choose which dictionaries are used in the Dictionary app’s settings.",
  deviceIntro:
    "Apple’s translation is part of macOS: very fast and offline, but often imprecise. With the language pack downloaded, it steps in automatically whenever the AI model does not answer.",
  translatorHint: "If one of the two cannot translate, the other steps in automatically.",
  translatorNoModel: "No AI model is set up yet. Until then, Apple translates where its language packs are downloaded.",
  /* Under the choice where Apple goes first and a model is set: a word
     looked up is still the model's (author 2026-11-05). */
  translatorShort: "A lookup of one to three words is still answered by the AI model: Apple often gets rare words wrong.",
  /* Who did what, under the pointer on a heading: who wrote a panel (said
     outright where it was not the reader's choice), who named the language
     and matched the words, who explained and placed a section's rows. Put
     together in labels.js (`creditLine`): `by` answers the word in front of
     a name and the name. */
  /* The reading window's question mark (reading-help.js). */
  readingHelpGap: "One of your words, or its meaning, is covered so that you can recall it yourself. Then click it to uncover it and answer as in your reviews.",
  readingHelp: {
    label: "About this translation",
    whoTitle: "Sources of this translation",
    recognized: "Text recognized",
    detected: "Language detected",
    chosen: "chosen by you",
    translated: (name) => `Translation (${name})`,
    translatedAll: "Translation",
    explained: (what) => `Explained (${what})`,
    quoted: (word) => `“${word}”`,
    pickedTranslated: (word) => `“${word}” translated`,
    hiddenTitle: "Hidden because of your vocabulary",
    hidden: (terms) => `These words are hidden in your vocabulary, so they do not appear under “${terms}”:`,
    gapTitle: "Covered word",
    gapTip: "If you only worked it out from the sentence, choose “Knew it with effort” at most.",
  },
  credits: {
    verbs: { based: "base form found", translated: "translated", explained: "explained", assigned: "matched", detected: "language detected", words: "words matched", recognized: "text recognized" },
    and: "and",
    by: ({ kind, name }) => ({ device: ["by", "Apple (on this device)"], triglosa: ["by", "Triglosa"], triglosaDevice: ["by", "Triglosa (on this device)"] })[kind] || ["by", name || "the AI model"],
    line: (verbs, who) => `${verbs} ${who}`,
    chosen: "Language chosen by you",
  },
  foldPanel: "Fold away",
  unfoldPanel: "Unfold",
  more: "Explain in more detail",
  moreWorking: "Explaining in more detail. This can take a moment …",
  morePlain: (why) => `This explanation was written without thinking (${why}), so it may contain mistakes. Please choose another AI model in the settings or report it on GitHub.`,
  addExample: "Add an example",
  exampleWorking: "Writing an example…",
  wordForgotten: "Often not known",
  wordNotLearning: "Not learning",
  wordStopLearning: "Stop learning",
  wordLearn: "Learn",
  wordForgottenLine: (n, way) => `You didn’t know this word ${n} times${way ? `, mostly ${way}` : ""}.`,
  forgottenHookHint: "Under “Edit word” you can give it a memory hook.",
  /* What helps a word often not known, by the way it is mostly not known. */
  forgottenIdeasRecognize: "What often helps: a memory hook from the sound of the word to its meaning, reading the word in its example sentences, learning just one meaning.",
  forgottenIdeasProduce: "What often helps: a memory hook from the meaning to the sound of the word, saying it aloud or writing it down, writing it in sentences yourself in sentence practice.",
  /* Where a model is set up: examples it writes, beside the memory hook or alone. */
  forgottenHookExamplesHint: "Under “Edit word” you can give it a memory hook and have the AI model write more example sentences.",
  forgottenExamplesHint: "Under “Edit word” you can have the AI model write more example sentences.",
  /* Another word of the vocabulary written all but alike, under the answer. */
  wordNotToConfuse: (word, meaning) => ["Not to be confused with ", word, meaning ? ` · ${meaning}` : ""],
  forgottenDismiss: "Remove this note",
  hookLine: (cue, picture) => `“${cue}” – ${picture}`,
  devicePairs: "Apple’s translation on this device",
  pairsChecking: "Checking…",
  pairsAllInstalled: "Every language pack for your languages is downloaded.",
  pairsNoDevice:
    "Apple’s translation is not answering right now.",
  pairsOldSystem: "Apple’s translation needs iOS 26 or later.",
  pairsRecheck: "Check again",
  pairsDownloadable: (pairs) => `Not downloaded yet: ${pairs}.`,
  pairsUnsupported: (pairs) =>
    `Not possible with Apple’s translation: ${pairs}. That cannot be downloaded.`,
  pairsFetch: "Get the languages…",
  pairsFetchAgain: "Ask again…",
  pairsOnTheirWay:
    "The download runs in the background and can take a few minutes, and there is nothing more for you to do. While it runs, “Ask again” shows nothing. If the macOS window was closed, just ask again.",
  pairsPrompt: "Download languages for Apple’s translation",
  pairsFetched: "Requested",
  pairsBySettings:
    "Please add them under Language & Region, Translation Languages.",
  pairArrow: (from, to) => `${from} → ${to}`,

  fitWindow: "Fit the windows’ height to what they hold",
  fitWindowHint: "Applies to the translation window and the window for creating flashcards.",
  kept: "Remember past translations",
  keptHint: "Kept until you quit Triglosa.",
  keptLast: (n) => `the last ${n}`,
  appIcon: "Icon while Triglosa runs in the background",
  startAtLogin: "Start at login",
  startAtLoginHint: "Triglosa starts quietly with the computer, with no window.",
  startAtLoginFailed: "Start at login could not be changed. Please try again.",
  scheme: "Light or dark",
  schemes: { system: "like the system", light: "light", dark: "dark" },
  iconLook: "App icon",
  iconLooks: { "dark-cool": "dark, cool", "dark-warm": "dark, warm", "light-cool": "light, cool", "light-warm": "light, warm" },
  phoneAreas: { translation: "Translation", vocabulary: "Vocabulary", learning: "Learning", settings: "Settings" },
  appIcons: { menubar: "in the menu bar", dock: "in the Dock", both: "in the menu bar and the Dock" },
  shortcutsLead:
    "If nothing happens here in the window when you press a shortcut, it is already taken. Pick another one.",
  hotkey: "Start translation",
  hotkeyEmpty: "no shortcut set",
  hotkeyRecording: "Press a combination…",
  hotkeyClear: "Clear",
  hotkeyLead:
    "Translates text from any program: copy it (⌘C), then press the shortcut. Opens the last translation when nothing new was copied.",
  hotkeyLeadSelected:
    "Translates the selected text in any program. Opens the last translation when no text is selected.",
  freshHotkey: "New translation",
  cardHotkey: "Create flashcard",
  cardHotkeyLead:
    "Creates a flashcard from the copied text (⌘C). Opens a blank flashcard window when nothing new was copied.",
  cardHotkeyLeadSelected:
    "Creates a flashcard from the selected text. Opens a blank flashcard window when no text is selected.",
  hotkeyTakenHere: (name) => `This shortcut is already set for “${name}”. Please choose another one.`,
  /* What the shell says about it helps rarely, so the sentence that helps
     comes first and the shell's own words follow it in brackets. */
  hotkeyFailed: (reason) =>
    "The shortcut is probably taken already"
    + (reason ? ` (${reason})` : "") + ". Please choose another one.",
  hotkeyTakenSystem:
    "This shortcut is taken by macOS. Please choose another one.",
  hotkeyTakenEverywhere:
    "Every program uses this shortcut itself. Please choose another one.",

  pointerUnreliable: "The features below do not work reliably in every program.",
  /* The sentence around a looked-up word, which goes along unless this is
     switched off: it is more than the reader selected, so it says how much. */
  withSentence: "Send the sentence along",
  withSentenceLead:
    "When you look up three words or fewer, their sentence goes to the AI model with them (30 words at most). That improves language detection and translations.\nWhen you create a flashcard from selected text, the sentence goes on the flashcard too. It is translated for that.",
  nextSentence: "Offer the next sentence",
  nextSentenceLead:
    "Shows the sentence that follows in the source text under the original. A click translates it.",

  /* The permission is an extra, not a requirement. It is explained before
     the system dialog comes: what it adds, what Triglosa uses it for and
     what not, and where that can be checked. macOS describes it so
     broadly that without this sentence it sounds like far more than it
     does here. */
  permission: "macOS permission for reading and inserting",
  directSelection: "Read selected text and insert translations directly",
  directSelectionLead:
    "The shortcuts take the selected text without you copying it first, and translations can be inserted straight into other programs.",
  permissionHave: "The permission is granted in macOS.",
  permissionSome:
    "The permission is granted for some apps: there Triglosa reads selected text directly. To insert, Triglosa needs “Control Your Entire Mac and All Apps”.",
  /* The permission's name in System Settings, by the system (`pane`). */
  permissionNames: { accessibility: "Accessibility", device: "Device Control and Data Access", override: "System & App Protection Override" },
  permissionTrust: (name) =>
    `Optional: with the macOS permission “${name}” (under Privacy & Security), Triglosa can read selected text directly, and insert translations straight into other programs.`,
  permissionTrustUse:
    "Triglosa uses the permission only for these features and only when you switch them on. Triglosa is open source, so you can verify this:",
  permissionCode: "see the code",
  permissionAsk: "Allow…",
  permissionOpen: "Open System Settings",
  permissionPending: (pane) =>
    pane === "override"
      ? "Please click the plus there, choose Triglosa under “Recently Requested” and turn on “Control Your Entire Mac and All Apps” — this window notices by itself. macOS lists everything the permission allows; Triglosa uses only reading and inserting. If you allow only some apps, Triglosa reads selected text only there and inserts nothing."
      : "macOS has added Triglosa to the list there. Please switch Triglosa on in the list — this window notices by itself.",
  copyFirst: (key) => `Tip: copy some text in any program (⌘C), then press ${key}.`,
  captureFailed: "The selection could not be read. Please copy the text and paste it here.",

  inserted: "Inserted",
  insertNoWay: (reason) =>
    reason === "focus" ? "No program to insert into"
    : reason === "accessibility" ? "Permission missing"
    : "Not inserted",

  trayTranslating: "Translate",

  trayCards: "Create flashcard",

  trayCapture: "Translate selected text",
  trayCaptureCopied: "Translate copied text",
  trayCard: "Create flashcard from selected text",
  trayCardCopied: "Create flashcard from copied text",
  trayCardBlank: "New flashcard",
  trayScreen: "Translate text from a screenshot",
  trayScreenCopy: "Copy text from a screenshot",
  trayScreenCard: "Create flashcard from a screenshot",
  screenHotkey: "Translate text from a screenshot",
  screenHotkeyLead: "You draw a frame around text on the screen; Triglosa recognizes and translates it.",
  screenCopyHotkey: "Copy text from a screenshot",
  screenCopyHotkeyLead: "You draw a frame around text on the screen, and the recognized text goes to the clipboard. Triglosa stays closed.",
  screenCardHotkey: "Create flashcard from a screenshot",
  screenCardHotkeyLead: "You draw a frame around text on the screen, and the recognized text goes onto a new flashcard.",
  screenPrivacy: "Screenshots are processed on your device only. Only the recognized text goes to the AI model.",
  screenPermissionTitle: "macOS permission for screenshots",
  screenPermissionLead:
    "Optional: with the macOS permission “Screen & System Audio Recording” (under Privacy & Security), Triglosa can take a screenshot of text anywhere on the screen to translate it, copy it or put it on a flashcard.",
  screenPermissionUse:
    "Triglosa records the screen only when you use one of these features. Screenshots are processed on your device only. Only the recognized text goes to the AI model.",
  screenPermissionPending:
    "macOS has added Triglosa to the list there. Please switch Triglosa on in the list, then open Triglosa again.",
  screenHint: "Drag a frame around the text · Esc cancels",
  screenReading: "Recognizing the text…",
  screenNothing: "No text recognized. Please choose another part of the screen.",
  imageUnreadable: "The picture could not be opened. Please choose another one.",
  imageNothing: "No text recognized in the picture. Please choose another one.",
  dropImage: "Drop the picture here to translate it",
  /* Under a new translation's field on a computer, where a phone has its
     camera, photos and clipboard. */
  screenNoAnswer: "The text recognition did not answer. Please try again.",
  screenAbsent: "The text recognition is missing from this installation. Please reinstall Triglosa.",
  screenPermission: "Triglosa may not record the screen. Please allow it in System Settings under “Screen & System Audio Recording”.",
  screenFailed: "The screenshot did not work. Please try again.",
  /* On a phone: a text from the camera, the photo library or the
     clipboard (the buttons under a new translation); a picture's text. */
  pictureCamera: "Camera",
  pictureLibrary: "Photos",
  pictureFiles: "Picture from Files",
  pictureNothing: "No text recognized in the picture. Please try another picture.",
  /* The frame a picture is cut with: the way out without reading it. */
  cancel: "Cancel",
  trayOpenApp: "Open Triglosa",
  trayShow: "Show window",
  trayUpdates: "Check for updates",
  trayHelp: "Help",
  trayRestart: "Restart Triglosa",
  trayQuit: "Quit Triglosa",
  /* The Mac's menu bar while a window of the app is in front. */
  appMenu: {
    about: "About Triglosa",
    settings: "Settings…",
    services: "Services",
    hide: "Hide Triglosa",
    hideOthers: "Hide Others",
    showAll: "Show All",
    edit: "Edit",
    undo: "Undo",
    redo: "Redo",
    cut: "Cut",
    copy: "Copy",
    paste: "Paste",
    selectAll: "Select All",
    window: "Window",
    minimize: "Minimize",
    zoom: "Zoom",
    close: "Close Window",
  },
  /* The wording that stands nowhere: a button without a caption needs a
     name for everyone who cannot see the window. */
  settingsOpen: "Open settings",
  historyBack: "Previous translation",
  historyForward: "Next translation",
  newReading: "New translation",
  closeWindow: "Close window",
  /* The translation sheet's way into the app, with the text it shows
     (src-tauri/ios/Sheet). */
  openInApp: "Open in Triglosa",
  openInAppShort: "Open in Triglosa",
  sheetExpand: "Show more",
  pinWindow: "Keep on top",
  unpinWindow: "Stop keeping on top",
  welcomeFind:
    "Triglosa runs in the background. You will find the Triglosa icon at the top right, in the menu bar.",
  welcomeModel: (settings) => ["An AI model translates more accurately and explains terms, verb forms and every word you click, at your level. Connect one in the ", settings("settings"), ". Without one, Apple translates on this Mac."],
  statsSetting: "Anonymous usage statistics",
  statsHint: "Sends at most once a day that Triglosa was used: the version, the system, whether your AI model runs locally or online or none is set up, and whether it is one of the presets, but never which one. When something goes wrong, only the kind of error. Never your texts or anything that identifies you.",
  /* Why the count is worth a yes, thanked at its end, as the rating's sentence is. */
  statsWhy: "The anonymous statistics show which systems Triglosa runs on and where something goes wrong, which helps a lot in developing it further. Thank you!",
  statsPrivacy: (link) => ["More in the ", link("privacy policy"), "."],
  welcome: {
    heading: "Welcome to Triglosa",
    steps: "First steps",
    exampleHint: "An example. Point at a word to see what it became in your language. Click a Spanish word to have it explained.",
    example: {
      source: "es",
      text: "Aunque llovía a cántaros, salimos a pasear por el casco antiguo.",
      panels: [
        { code: "en", text: "Although it was raining cats and dogs, we went out for a walk in the old town." },
        { code: "fr", text: "Même s’il pleuvait à verse, nous sommes sortis nous promener dans la vieille ville." },
      ],
      terms: [
        { text: "llover a cántaros", spot: "llovía a cántaros", meaning: "rain cats and dogs", note: "To rain very heavily, said informally.", in: ["raining cats and dogs", "pleuvait à verse"] },
        { text: "casco antiguo", spot: "casco antiguo", meaning: "old town", note: "The historic center of a town.", in: ["old town", "vieille ville"] },
      ],
      verbs: [
        { form: "salimos", infinitive: "salir", tense: "Pretérito indefinido", meaning: "go out", person: "1st person plural", in: ["went out", "sommes sortis"] },
      ],
      /* What a word of the original says when it is picked. */
      picks: [
        { text: "Aunque", meaning: "although", note: "Introduces a contrast that does not change what follows.", wordClass: { kind: "conjunction" }, synonyms: ["si bien", "aun cuando"], in: ["Although", "Même s’il"] },
        { text: "llovía", infinitive: "llover", meaning: "rain", note: "Here together with “a cántaros”: it was pouring.", person: "3rd person singular", tense: "Pretérito imperfecto", in: ["raining", "pleuvait"] },
        { text: "a", at: 14, meaning: "by", note: "Forms the phrase “a cántaros” with “cántaros”: by the jugful, in torrents.", wordClass: { kind: "preposition" }, in: ["", "à"] },
        { text: "cántaros", meaning: "jugs", note: "Large clay jugs. The phrase “a cántaros” means in torrents.", wordClass: { kind: "noun", number: "plural", gender: "masculine" }, in: ["cats and dogs", "verse"] },
        { text: "salimos", infinitive: "salir", meaning: "go out", note: "To leave a place, here to take a walk.", person: "1st person plural", tense: "Pretérito indefinido", synonyms: ["irse", "marcharse"], in: ["went out", "sommes sortis"] },
        { text: "a", meaning: "to", note: "After a verb of motion, says what one sets out to do.", wordClass: { kind: "preposition" }, in: ["for", ""] },
        { text: "pasear", infinitive: "pasear", meaning: "go for a walk", note: "To go about on foot, unhurried and for pleasure.", synonyms: ["caminar", "andar"], in: ["walk", "promener"] },
        { text: "por", meaning: "through", note: "Names the space one moves about in.", wordClass: { kind: "preposition" }, synonyms: ["a través de"], in: ["in", "dans"] },
        { text: "el", meaning: "the", note: "The definite article before a masculine noun.", wordClass: { kind: "article", number: "singular", gender: "masculine" }, in: ["the", "la"] },
        { text: "casco", meaning: "center", note: "Literally “helmet”. With “antiguo”, the old core of a town.", wordClass: { kind: "noun", number: "singular", gender: "masculine" }, in: ["town", "ville"] },
        { text: "antiguo", meaning: "old", note: "From an earlier time. Here part of “casco antiguo”, the old town.", wordClass: { kind: "adjective", number: "singular", gender: "masculine" }, synonyms: ["viejo"], in: ["old", "vieille"] },
      ],
    },
    languages: (settings) => ["Choose your own language and the languages you are learning in the ", settings("settings"), "."],
    start: {
      title: "Get started.",
      select: (key) => ["Select text in any program and press ", key, "."],
      copy: (key) => ["Copy text in any program (⌘C) and press ", key, "."],
      change: (settings) => ["You can change the shortcut in the ", settings("settings"), "."],
      noKey: "your shortcut",
      set: (settings) => ["You set it in the ", settings("settings"), "."],
      cards: "Save the words you want to learn as flashcards and practice them in the vocabulary.",
    },
    permission: {
      title: "Optional: read text directly.",
      body: (settings, name) => [`With the macOS permission “${name}”, Triglosa reads selected text without copying and inserts translations into other apps. You grant it in the `, settings("settings"), "."],
    },
    stats: {
      question: "May Triglosa count anonymously?",
      yes: "Yes",
      no: "No",
      change: (settings) => ["You can change this at any time in the ", settings("settings"), "."],
      yesDone: (settings) => ["Thank you. You can change this in the ", settings("settings"), "."],
      noDone: (settings) => ["Nothing is counted. You can change this in the ", settings("settings"), "."],
    },
    more: (link) => ["You will find all information about Triglosa in the ", link("README"), " on GitHub."],
    hide: "Don’t show again",
    /* Leaves the first steps for the vocabulary, in the same window. */
    vocabulary: "Go to Vocabulary",
    open: "Show first steps",
  },
};

export const windows = {
  vocabularyMenu: "choosing one of the options for creating a flashcard in the menu of the Triglosa icon in the notification area",
  learnTrayCount: "Show a dot on the notification area icon when words are ready",
  learnTrayCountHint: "",
  pointerUnreliable: "The features below read text out of other programs. That does not work reliably with every program.",
  readingPrivacy: "Triglosa reads text out of another program only when you press a shortcut, and sends it nowhere but to the AI model.",
  noDevice: "No AI model is set up. Please set one up in the settings.",
  onlyKnownLanguages: "No AI model is set up. Please set one up in the settings.",
  pairMissing: () => "No AI model is set up. Please set one up in the settings.",
  modelIntro:
    "Triglosa translates and explains with an AI model: translations, terms, verb forms, explanations, ready-filled flashcards and other features. It does not come with one.",
  lockedHow: (settings) =>
    ["Connect an AI model in the ", settings("settings"), " for translations, highlighted terms and explanations of every word."],
  lockedHowShort: (settings) =>
    ["Connect an AI model in the ", settings("settings"), " for translations, meanings and explanations."],
  apiKeyHints: {
    online: "Your API key from OpenRouter. Stored in the Windows Credential Manager, not in Triglosa’s settings file.",
    own: "Stored in the Windows Credential Manager, not in Triglosa’s settings file. A local model usually needs none.",
  },
  endpointHints: {
    own: "The provider’s or local server’s base URL, usually ending in /v1.",
  },
  hotkeyLead:
    "Translates the selected text in any program. Opens the last translation when no text is selected.",
  cardHotkeyLead:
    "Creates a flashcard from the selected text. Opens a blank flashcard window when no text is selected.",
  hotkeyTakenSystem: "This shortcut is taken by Windows. Please choose another one.",
  appIcons: { menubar: "only in the notification area", both: "also in the taskbar" },
  copyFirst: (key) => `Tip: select some text in any program, then press ${key}.`,
  enterKey: "Ctrl+Enter",
  undoKey: "Ctrl+Z",
  welcomeFind:
    "Triglosa runs in the background. You will find the Triglosa icon at the bottom right next to the clock, after clicking the small arrow (^) there. To keep it always in view, hold it down with the mouse and move it down, to the right of the arrow. A click on the icon opens the window, a right click the menu.",
  welcomeModel: (settings) => ["Triglosa translates with an AI model, which also explains terms, verb forms and every word you click, at your level. Connect one in the ", settings("settings"), "."],
  syncIntro: "Triglosa can keep your languages, your vocabulary and your progress the same across several computers. This works through a folder of your choice that you sync yourself, for example with Dropbox. Between Windows and iPhone, it is not possible yet.",
  syncPlaceHints: {
    icloud: "",
    folder: "A folder that Dropbox, OneDrive, Google Drive or a similar service syncs. Choose the same one on every computer.",
  },
  syncFaults: {
    icloud: "No access to iCloud Drive. Please choose a folder here.",
    nofolder: "No folder chosen yet. Please choose one here.",
    folder: "The folder can’t be reached. Please choose it here again.",
    denied: "Triglosa isn’t allowed to access the folder. Please choose another folder here.",
    write: (detail) => `The file in the folder wasn’t saved${detail ? ` (${detail})` : ""}. Please try again.`,
    unknown: (detail) => `Sync failed${detail ? ` (${detail})` : ""}. Please try again later.`,
  },
};

export const phone = {
  readingHelpGap: "One of your words, or its meaning, is covered so that you can recall it yourself. Then tap it to uncover it and answer as in your reviews.",
  vocabularyWays: {
    read: (card) => ["tapping ", card, " in a translation"],
    share: "selecting text in any app, tapping “Share” and choosing “Create a flashcard with Triglosa”",
    hide: (eye) => ["hiding a word you already know in a translation with ", eye],
    blank: (plus) => ["tapping ", plus, " at the bottom, or touching and holding it to make a flashcard from the clipboard"],
    control: "adding the controls for new flashcards to the Control Center or the Lock Screen and tapping them there",
  },
  readingHelpUse: "How to use the translation",
  readingHelpLanguages: (settings, globe) => ["Triglosa detects the language on its own and translates into the languages you chose in the ", settings("settings"), ". You can change a translation’s language for a while or add a third one with ", globe, ". This lasts until you quit Triglosa."],
  readingHelpPick: (pick) => ["Tap a word to have it explained. Touch and hold a word or swipe across several, then tap ", pick, " at the bottom to look them up."],
  readingHelpKeep: (card, vocabulary) => ["Tap ", card, " to make a flashcard of a word. If it’s already in your vocabulary, ", vocabulary, " lets you say whether you knew it, or open it there."],
  readingHelpHold: (plus) => ["Tap ", plus, " at the bottom to start a new translation. Touch and hold it to translate what’s on the clipboard right away."],
  setupKinds: "Triglosa works with AI models from cloud providers and with local models on a computer in the same network. A cloud model is the simplest. A model whose thinking can be switched off works best. For one that always thinks, choose “Up to the model” under “Thinking”.",
  dictionaryManage: "Manage dictionaries",
  dictionaryManageHint: "",
  /* Before a text goes to an AI model, once for each address (App Review
     5.1.2(i)): asked in a sheet at the first reading, changed in the
     settings. */
  translateDefaultSetting: "Translate in any app",
  translateDefaultHint: "For “Translate” on selected text in any app to open Triglosa, set “Default Translation App” to Triglosa for Triglosa in the iPhone’s settings.",
  pasteSetting: "Paste without asking",
  pasteHint: "If iOS asks every time you paste, set “Paste from Other Apps” to “Allow” for Triglosa in the iPhone’s settings.",
  pasteLater: "Later",
  pasteOpen: "Open iPhone settings",
  /* A model set up and its reader's no to sending texts to it: a choice
     they made, so the way back is offered, not asked for. */
  modelDeclined: "Sending texts to the AI model is switched off. You can switch it on in the settings under “AI model”.",
  modelConsentSetting: "Send texts to the AI model",
  modelConsentHint: (host) => `Your texts go to ${host}. Without this, Apple translates on this iPhone and no text leaves it.`,
  modelConsent: {
    title: "Send texts to the AI model?",
    body: (host) => `To translate and explain, Triglosa sends your texts to the AI model you set up, at ${host}. Its provider’s own terms and privacy policy apply. Without your permission, Apple translates on this iPhone and no text leaves it.`,
    allow: "Allow",
    deny: "Don’t allow",
  },
  /* The first steps, as a sheet over the reading at the first start. */
  welcomePhone: {
    go: "Get started",
    setup: "Setup",
    start: "Start a translation",
    exampleHint: "An example. Tap a Spanish word to see what it became in your language and have it explained.",
    plus: (button) => ["Tap ", button, " at the bottom, next to translation, to type a text, or to translate one from the clipboard or a photo. Touch and hold it to translate what’s on the clipboard right away."],
    share: "Select text in any app, tap “Share” and choose Triglosa. Under “Show More” you can add Triglosa’s actions to your favorites.",
    /* The Control Center's controls, in iOS's own word, which the reader adds there. */
    control: "Add Triglosa’s controls to the Control Center or the Lock Screen to start it from anywhere.",
    model: (settings) => ["An AI model translates more accurately and explains terms, verb forms and every word you tap, at your level. Connect one in the ", settings("settings"), ". Without one, Apple translates on this iPhone."],
    /* What comes once it is set up; how a translation starts stands under it. */
    begin: (card, vocabulary, learning) => ["Start a translation as described below. Save the words you want to learn with ", card, " as flashcards in your vocabulary ", vocabulary, " and practice them under “Learning” ", learning, "."],
  },
  /* The phone runs no model of its own: one way is prepared there. */
  ankiNeeds: (_code) => "For this you need the AnkiMobile app.",
  ankiMissing: "Triglosa asks Anki for your decks and note types. Anki opens briefly for that.",
  ankiLaunch: "Load from Anki",
  ankiStarting: "Opening Anki …",
  ankiSending: "Opening Anki …",
  ankiRecheck: "Update Anki information",
  ankiRecheckHint: "Fetches your decks and note types from Anki again.",
  ankiAbsent: "AnkiMobile is not installed. Please install it from the App Store.",
  ankiLeft: "Anki sent no list. Please try again, and allow pasting if iOS asks.",
  ankiDeckHint: "Any deck Anki reported.",
  ankiNoteTypeLook: "You can see in Anki which note type a deck uses: when you add a card to that deck there, the note type is shown at the top.",
  cardClosing: "",
  /* The vocabulary's reminders: the dot on the bar's cap, the number on
     the app's symbol, a daily note (Reminders.swift). */
  /* Moving words in and out is on the computers (author 2026-12-01). */
  vocabularyExportHintPhone: "Saves your whole vocabulary as a file, including your learning progress. In the share menu you choose where, for example “Save to Files.”",
  vocabularyExportLanguageHintPhone: (name) => `Saves your words in ${name} as a file, including your learning progress. In the share menu you choose where, for example “Save to Files.”`,
  vocabularyExportedPhone: "Exported.",
  exportFailedPhone: "The file could not be created. Please try again.",
  practiceHintLine: "Tap an underlined word to see its first letter.",
  learnBadge: "Show the number of words ready on the app icon",
  learnRemind: "Remind me daily to learn",
  learnRemindHint: "By notification. Only when words are still ready at that time.",
  learnRemindAt: "Time",
  learnNotificationsOff: "Notifications are off for Triglosa. Please allow them in the iPhone’s Settings under Triglosa.",
  reminderText: (count) => (count === 1 ? "1 word is ready to learn." : `${count} words are ready to learn.`),
  syncIntro: "Triglosa can keep your languages, your vocabulary and your progress the same across several devices. Between iPhones and Macs, this works through iCloud Drive, in the folder “Triglosa”. Between Windows and iPhone, it is not possible yet.",
  syncTips: [
    "Turn on iCloud Drive and keep Triglosa turned on there: in Settings under your name › iCloud › iCloud Drive. On your Mac, iCloud Drive is in System Settings under your name › iCloud.",
    "Let iCloud Drive use cellular data (Settings › Cellular › iCloud Drive).",
    "Make sure your iCloud storage isn’t full.",
  ],
  syncTimes: "Triglosa syncs when you open it, every minute while it’s open, and when you leave it. While the app is closed, it doesn’t sync.",
  syncFaults: {
    icloud: "No access to iCloud Drive. Please sign in to iCloud in Settings and turn on iCloud Drive for Triglosa.",
    nofolder: "No folder chosen yet. Please choose one here.",
    folder: "The folder can’t be reached. Please choose it here again.",
    denied: "Triglosa isn’t allowed to access iCloud Drive. Please turn on iCloud Drive for Triglosa in Settings.",
    write: (detail) => `The file in the folder wasn’t saved${detail ? ` (${detail})` : ""}. Please try again.`,
    unknown: (detail) => `Sync failed${detail ? ` (${detail})` : ""}. Please try again later.`,
  },
  syncWarnings: {
    quota: "Your iCloud storage is full. Please free up space in Settings under your name › iCloud.",
    newer: "Another device uses a newer version of Triglosa. Please update Triglosa on this device.",
    unread: "One file from another device could not be read yet. Please try again later.",
    unsent: "This iPhone hasn’t uploaded its latest changes to iCloud yet. Please keep Triglosa open and check in Settings under your name › iCloud that iCloud Drive is turned on.",
  },
};
