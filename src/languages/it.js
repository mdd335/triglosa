/* Italian language pack. Function words only so far; see fr.js. */

import { conjugationAt } from "./conjugation.js";
import { stripDiacritics } from "../text.js";

/* Everyday vocabulary a learner past the first weeks already has. An entry
   whose words are all in here is not worth a slot, and the filter in
   vocabulary.js drops it. Nouns, adjectives and the words of daily life -
   never a verb, which the verb section answers for. Accents are written
   normally: the lookup folds both sides. */
const BASIC_WORDS =
  "appartamento appartamenti casa case strada strade macchina automobile tavolo sedia porta " +
  "finestra acqua cibo soldi settimana mese giorno giorni notte uomo donna bambino bambina ragazzo " +
  "ragazza cosa cose gente città paese spiaggia parco libro negozio terrazza pane frutta caffè " +
  "supermercato sorella fratello madre padre genitori amico amica campagna lavoro tempo vita mondo " +
  "luogo forma parte momento estate inverno sole caldo freddo pioggia vento neve festa famiglia " +
  "scuola prezzo nome cucina giardino albero fiore cane gatto film musica gioco sport vacanze " +
  "viaggio formaggio carne verdura vino birra importante facile difficile veloce lento bello buono " +
  "cattivo grande piccolo nuovo vecchio giovane collega quartiere chiave chiavi vestiti sera anno " +
  "oggi ieri domani appuntamento riunione telefono numero ora ore minuto zio zia";

export default {
  code: "it",
  englishName: "Italian",
  /* What this language calls its persons and its tenses.

     Written out of a grammar rather than measured: there is nothing in it to
     tune and no corpus behind it. It is what closes both leaks at once — the
     verb prompt naming a Spanish tense under a Portuguese text, and a bare
     prompt naming a German one. Kept apart from `verbs` below, which holds
     calibration; the two are different kinds of knowledge and the prompt
     measurements showed that only this one generalises. */
  grammar: {
    persons: ["io", "tu", "lui/lei/Lei", "noi", "voi", "loro"],
    tenses: [
      "presente", "passato prossimo", "imperfetto", "passato remoto",
      "trapassato prossimo", "futuro semplice", "condizionale", "congiuntivo presente",
      "congiuntivo imperfetto", "futuro anteriore", "condizionale passato",
      "congiuntivo passato", "congiuntivo trapassato", "imperativo", "infinito", "gerundio", "participio",
    ],
    /* The forms among them that carry no person, the infinitive first. */
    nonFinite: ["infinito", "gerundio", "participio"],
    /* The level each tense is first taught at, after the CILS level descriptions (Università per Stranieri di Siena). */
    tenseLevels: { "presente": "A1", "passato prossimo": "A1", "imperfetto": "B1", "passato remoto": "B2", "trapassato prossimo": "B2", "futuro semplice": "B2", "condizionale": "B1", "congiuntivo presente": "B2", "congiuntivo imperfetto": "B2", "futuro anteriore": "B2", "condizionale passato": "B2", "congiuntivo passato": "C1", "congiuntivo trapassato": "C1", "imperativo": "A1", "infinito": "A1", "gerundio": "C1", "participio": "A2" },
    genders: ["masculine", "feminine"],
  },
  /* Where a conjugation table for this language lives. A verb row offers it
     as a button; a language that names none simply does not offer one, and
     the web search beside it still does. */
  conjugationUrl: conjugationAt("italian"),
  /* Articles, prepositions, conjunctions, pronouns: words that carry no
     meaning worth highlighting on their own. */
  functionWords:
    "il lo la i gli le un uno una e ed o ma non anche gia dopo con di del al dal nel " +
    "per in che si questo questa questi queste suo sua loro piu molto sul della delle " +
    "nella nelle negli nei nello degli dello dei alla allo agli dalla dalle dagli sulla sulle sugli sui " +
    "tra fra quello quella quelli quelle cui",
  /* Forms of to be, to have and the modals. Frequent enough to matter for
     detection, but never bycatch: in a copula sentence the auxiliary is the
     only right spot to highlight. */
  auxiliaries:
    "sono sei siamo siete era erano fu furono sara saranno sia siano essere stato stata "
    + "ho hai ha abbiamo avete hanno avevo avevi aveva avevamo avevate avevano "
    + "avro avrai avra avremo avrete avranno avrei avresti avrebbe avremmo avreste avrebbero "
    + "abbia abbiate abbiano avessi avesse avessimo aveste avessero "
    + "ero eri eravamo eravate saro sarai saremo sarete sarei saresti sarebbe saremmo sareste sarebbero "
    + "siate fossi fosse fossimo foste fossero "
    + "sto stai sta stanno puo possono posso deve devono devo",
  /* The verbs a learner meets in the first weeks, in the form a dictionary
     lists them. A verb row whose base form stands here is left out for a
     reader from B1 up, and in their own language: a table explaining it
     explains nothing. */
  /* The definite articles, which put a noun on a flashcard the way a
     dictionary names it — with the gender a learner has to learn with it. */
  definiteArticles: "il lo la i gli le l'",
  /* The letters before which l' stands. */
  elidesBefore: "aeiouh",
  masculineArticles: "il lo",
  feminineArticles: "la",
  articles: "il lo la i gli le l' un uno una un'",
  conjunctions: "e ed o od ma però perché se quando mentre benché che come oppure",
  basicVerbs: "essere avere fare andare dire vedere venire sapere potere volere dare stare",
  basicWords: BASIC_WORDS,
  loanwordSuffixes: null,
  verbs: {
    /* An infinitive ends in -are, -ere, -ire or -rre, or without its e before a pronoun (accorgersi, andarsene, farcela): a grammar fact, not a calibration.
       Asked of one word of the form, any, so that "avoir lieu" and "dar-se
       conta" stand; it catches a noun's base form given for a verb (run
       eighty-five). */
    isInfinitive: (form) => stripDiacritics(String(form || "")).trim().toLowerCase()
      .split(/\s+/).some((word) => /(are|ere|ire|rre|(ar|er|ir|r)(si|ci|ne|la|le|sene|cela|sela))$/.test(word)),
  },
  /* How this language gives itself away in spelling — used by the
     detector prompt, where the input is often a single word. */
  spellingHints: "-zione, -mente, doubled consonants and words ending in a vowel point to Italian",
};
