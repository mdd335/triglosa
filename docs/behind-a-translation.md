# What happens behind a translation

Who is asked what, from the moment a text arrives until the sheet is
complete — and who answers instead where the first one cannot. Sections 1 to
5 follow a reading with an AI model set up; [section 6](#6--without-an-ai-model)
gathers what the app does without one. The questions asked for flashcards,
the vocabulary and practice sentences are on a page of their own,
[behind-the-learning.md](behind-the-learning.md).

Three kinds of helper do the work, and every box below names its own:

| | Who | Where it runs |
|---|---|---|
| **Q1 … Q17** | the **AI model** set up in the settings | wherever its endpoint is — the only requests that leave the app |
| **Triglosa** | two small models that come with the app: the language identifier and the word aligner | on this machine |
| **Apple** | the system's recognizer, translation, tagger and dictionary | on this machine, Mac and iPhone |
| **System** | the spelling checker of Windows, macOS or iOS | on this machine |

Every request to the AI model has a number. The [table at the end](#every-request-to-the-ai-model)
lists them all.

## The whole way

```mermaid
flowchart TD
  IN["A text arrives"] --> SAME{"Same text as one of the last kept (five unless set otherwise)?"}
  SAME -->|yes| KEPT["Shown again, nothing asked"]
  SAME -->|no| LANG["1 · Name the language"]
  LANG --> LEN{"More than three words?"}
  LEN -->|yes| TRANS["2 · Translate"]
  LEN -->|no| SHORT["4 · Short mode: a dictionary entry"]
  TRANS --> BELOW["3 · Terms, verbs, marks, hover"]
  BELOW --> CLICK["5 · On request: a picked word"]
  SHORT --> CLICK
```

## 1 · Naming the language

Four stages, cheapest first. Each may stay silent, and only then is the next
one asked.

```mermaid
flowchart TD
  T["Text"] --> CH{"Language corrected by the reader?"}
  CH -->|yes| DONE(["Language named"])
  CH -->|no| FW["Function words, counted in the app"]
  FW -->|sure| DONE
  FW -->|silent| ID["Triglosa · language identifier"]
  ID -->|"sure, a language the app offers or one the reader learns"| DONE
  ID -->|"unsure, sure of a language the app does not offer, or a word or three of one the reader does not read"| AR["Apple · recognizer"]
  AR -->|"sure of a language the app offers, the identifier unsure"| DONE
  AR -->|"names the identifier's language, one of them sure"| DONE
  AR -->|"anything else"| DICT{"A word or three: the dictionaries of only one language the reader learns know it, and Apple gives that one some weight?"}
  DICT -->|yes| DONE
  DICT -->|no| Q1
  ID -->|"on Windows, anything else"| Q1["Q1 · AI model names the language"]
  Q1 -->|answers| DONE
  Q1 -->|"no AI model, or not reachable"| GUESS{"The identifier was sure, or Apple has a best guess?"}
  GUESS -->|yes| DONE
  GUESS -->|no| NONE(["Language not named"])

  classDef model stroke:#18daf1,stroke-width:3px
  classDef own stroke-dasharray:6 4
  class Q1 model
  class ID own
```

- A language the app has no pack for keeps its name and is still translated
  by the AI model; the terms are asked and the aligner places the marks and
  the hover as anywhere, only the verbs are not asked.
  Apple's translation steps in there as anywhere, for a language it has.
- Such a language is named without the AI model where the identifier and
  Apple's recognizer name the same one and at least one of them is sure.
- A word or three that the identifier is sure is in a language the reader
  does not read goes on where a language they learn is written in its
  letters: many words are written alike in two languages. On the Mac and
  the iPhone the system's dictionaries come next: where those of exactly one
  language the reader learns know every word, and Apple's recognizer gives
  that language some weight, it is that one. The AI model is otherwise asked
  to go through the reader's languages one by one, and to name the first in
  which the input is correct.
- A language the reader learns without the app being optimised for it has
  its own panel and level; its verbs are not asked. A word or two named as
  some other language outside the app's eight is read as that language where
  it is written in its script.

## 2 · Translating

One translation per panel. A setting decides who goes first; the other steps
in wherever the first comes back empty, and the panel's heading says so.
The AI model translates both panels side by side, Apple one after the other.
Apple, refusing a text at once, is asked once more a moment later. Where
both come back empty and Apple says a pack it could download is missing,
the panel names that pack; otherwise it says no answer came and offers to
try again.

```mermaid
flowchart TD
  P["One panel to fill"] --> WHO{"Who goes first?"}
  WHO -->|"AI model (preset; always on Windows)"| Q2A["Q2 · AI model translates"]
  WHO -->|"Apple (chosen, or no AI model)"| AP1["Apple · translation"]

  Q2A -->|answers| OK(["Panel filled"])
  Q2A -->|empty| AP2["Apple · translation"]
  AP2 -->|answers| OKF(["Panel filled, marked as a stand-in"])
  AP2 -->|"empty, or on Windows"| NA(["No answer received, or language pack missing"])

  AP1 -->|answers| OK
  AP1 -->|empty| HAS{"AI model set up?"}
  HAS -->|yes| Q2B["Q2 · AI model translates"]
  HAS -->|no| MISS(["Language pack missing where Apple says so, Apple's translation unavailable, or no answer received"])
  Q2B -->|answers| OKF
  Q2B -->|empty| NA

  classDef model stroke:#18daf1,stroke-width:3px
  class Q2A,Q2B model
```

Without an AI model the run ends here, but for the hover
([section 6](#6--without-an-ai-model)).

## 3 · Below the translations

Three strands start together with the translations and wait only on what
they need. The terms and verbs are asked of the AI model; where they ended up
in the translations is worked out on the machine, by the word aligner alone.

```mermaid
flowchart TD
  START(["Language named"]) --> Q3["Q3 · Find the terms"]
  START --> Q6["Q6 · Find the verb forms"]
  START --> TR["Translations (section 2)"]

  Q3 --> Q4["Q4 · Write out each abbreviation"]
  Q3 --> Q5["Q5 · Word class and headword of each single word"]
  Q3 --> Q17["Q17 · Headword of each phrase"]
  Q3 --> NL["Triglosa · language identifier reads each note"]
  NL -->|"a note in the text's language"| Q10T["Q10 · Meaning and note of that term alone"]
  NL -->|"the others"| MT
  Q10T --> MT
  Q6 --> Q7["Q7 · Explain the five hardest verb forms"]
  Q7 --> LV["Triglosa · keeps the three hardest, none far below the reader's level"]

  TR --> AL["Triglosa · word aligner"]

  Q4 --> MT(["Terms marked in the translations"])
  Q5 --> MT
  Q17 --> MT
  AL --> MT
  LV --> MV(["Verb forms marked in the translations"])
  LV -->|"waited for; a term that is one of the others"| MT
  AL --> MV

  AL --> HOV(["Hover ready"])

  classDef model stroke:#18daf1,stroke-width:3px
  classDef own stroke-dasharray:6 4
  class Q3,Q4,Q5,Q17,Q10T,Q6,Q7 model
  class AL,LV,NL own
```

- Of the five verb forms Q7 explains, a form is kept where it is at most
  one level below the reader's: each tense has the level it is first taught
  at in the language's curriculum, an irregular form one level more. Of
  those, the three of the highest level are rows; a reader at A1 or A2 gets
  the three the model put first. A section left empty says that nothing
  above the reader's level was found.
- A verb the reader does not know, in a form they do, stays among the
  terms, and so does a row kept only by the level of grace that Q3 named
  too (*escarbó* to a B1 reader: the verb is what is new). A term that
  coincides with another row goes; a row on a term already drawn goes
  instead.
- A term that Q5 calls a verb, and a phrase, has the base form Q5 or Q17
  named after an arrow (*stapfte → stapfen*, *fumbled for → fumble for*);
  a noun's or an adjective's base form is only the vocabulary's. Q3 gives
  every meaning in the form a dictionary lists it.
- A reader at C2 in the text's language is not asked about verb forms: Q6
  and Q7 are left out and the section is not drawn.
- Between close languages the AI model sometimes explains a term in the
  text's language instead of the reader's. The language identifier notices,
  and Q10 is asked about that term alone, beside Q4, Q5 and Q17; the other
  terms stay as they came.
- Terms or verbs switched off in the settings are neither asked nor drawn;
  folded away as a reading starts, they are asked for once opened.
- The terms are drawn once Q7 has picked the verb rows, so a form is in one
  section only: a row the terms name too leaves the terms (unless it is
  kept only by the level of grace), and a section opened late takes over
  its own from the one already drawn.
- Words the reader hid from the terms, or that left them by themselves once
  learned, are named after the text where it holds them, and Q3 is told to
  leave them out; a term among them that comes back all the same is dropped.
  A text holding none of them is asked as before.
- The aligner places every term and verb form, of one word or several: its
  links, and beside them the words of the translation that nothing outside
  the entry is linked to and that hold on to a word inside it most — "too"
  of "too lazy", "keine" of "keine Lust". Where it finds no place, the entry
  is not marked in that panel; the AI model is never asked where.
- With three panels the aligner also lays the translation that is not in
  the reader's own language over the one that is, so that the hover over it
  says the reader's words for its own words.
- The aligner cannot answer where a translation does not come apart into the
  same sentences as the source text, the two are aligned whole; where its
  model is not there, no panel has a hover or a mark below the original. The
  AI model is never asked about either.
- The hover never asks while the pointer rests on a word: it is worked out
  as soon as the translations stand.

## 4 · Short mode: up to three words

A dictionary entry per panel instead of a translation, and at most one term
below it. The AI model goes first here whatever the translator setting says.

```mermaid
flowchart TD
  W["One to three words"] --> S{"Looked up with their sentence?"}
  S -->|yes| LS["Language named from the sentence (section 1)"]
  S -->|no| LW["Language named from the words (section 1)"]
  LS --> WL["System · spelling checker: the words' own language, where the sentence's does not know them and one other of the reader's does"]
  WL -->|"a dictionary missing"| Q16["Q16 · The words' language in their sentence"]
  Q16 --> Q8
  WL --> Q8
  LW --> Q8["Q8 · Dictionary entry, upper panel"]
  WL --> SP
  LW --> SP["System · spelling checker"]
  SP -->|"no dictionary of the languages concerned knows a word"| Q15["Q15 · The word meant, or OK"]
  Q15 -->|"before the entries"| Q8
  Q15 -->|"a correction"| MEANT(["Shown corrected; asked on about the word meant"])
  Q8 --> Q8B["Q8 · Dictionary entry, lower panel"]
  Q8 -->|"its lines, where in the reader's language"| Q3S["Q3 · Find the one term"]
  Q8 --> WR["System · spelling checker: a line in another language than the panel's is left out"]
  Q8B --> WR

  WR -->|"empty, or every line left out"| APS["Apple · plain translation"]
  APS -->|empty| NAS(["No answer received, or language pack missing"])

  Q3S --> Q45["Q4 · Q5: abbreviation, word class"]
  Q3S --> VB{"With its sentence, in the same language?"}
  VB -->|yes| Q6S["Q6 · Find the sentence's verb forms"]
  VB -->|no| Q9["Q9 · Is it a verb form?"]
  Q6S -->|"a form holds the word"| Q7S["Q7 · Explain that one verb"]
  Q9 -->|"it is one"| Q7S
  Q7S -->|"Q5 names no class but verb or adjective"| ROW(["The term drawn as a verb"])
  Q45 -->|"a noun or the like"| KEEP(["The term as it came, with its class"])
  Q3S -->|"no term that is the looked-up words"| QB["Q5 · Q17: the looked-up words' headword, for the vocabulary"]

  classDef model stroke:#18daf1,stroke-width:3px
  class Q8,Q8B,Q3S,Q45,QB,Q6S,Q9,Q7S,Q15,Q16 model
```

The lower panel's entry and the term are asked side by side, after the upper
panel's entry has arrived. Where that entry is in the reader's language, the
term's question is given its lines, and the term explains one of them. Where no
term is the looked-up words themselves, their headword is asked after it (Q5,
or Q17 for several words), so that the card button can tell a word kept in
another form. A word that may be misspelled is asked about
(Q15) first, and every entry and the term are then asked about the word
meant; the reader can have the word looked up as typed. Where the spelling
checker is slow to answer, the upper panel's entry goes ahead as typed and
the rest waits a second at most for the word meant. Words the language
detection named as a language the app does not offer go to the reader's
language whose spelling checker knows them. Words of another language than
their sentence's — a Spanish word in an English sentence — are looked up in
their own where the spelling checker knows them in it and not in the
sentence's — where a dictionary that would tell is missing (Windows has
one only for a language added to the system), the AI model is asked which
(Q16); the entries still get the sentence, the term does not. A line of an
entry that the panel's spelling checker does not know and another
language's does — "ehrlich" in a Spanish entry — is left out; where every
line goes, Apple translates. Nothing is placed in the translations and no hover
is worked out: the panels hold lists, not sentences.

## 5 · On request

Nothing here is asked until the reader clicks.

```mermaid
flowchart LR
  PICK["Words picked in a panel"] --> LONG{"More than six words?"}

  LONG -->|"yes: a passage"| Q11P["Q11 · Translate the pick whole"]

  LONG -->|no| Q10["Q10 · Meaning and note"]
  LONG -->|no| Q9["Q9 · Person and tense"]
  LONG -->|no| Q5["Q5 · Word class and headword (a single word)"]
  LONG -->|no| Q17["Q17 · Headword (several words)"]
  LONG -->|no| Q4["Q4 · Write out an abbreviation"]
  LONG -->|no| Q11["Q11 · Translate the pick whole (several words)"]
  PICK --> SPA(["Triglosa · aligner marks it in the other panels"])

  Q10 --> Q12["Q12 · Synonyms (up to two words)"]
  Q9 --> Q12
  Q10 --> Q10B["Q10 · Meaning and note of the base form (a verb form)"]
  Q9 --> Q10B
  Q12 --> SYN["A synonym clicked"]
  SYN --> AGAIN["Q10 · Q9 · Q5 · Q12 about the synonym"]

  classDef model stroke:#18daf1,stroke-width:3px
  class Q11P,Q10,Q10B,Q9,Q5,Q17,Q4,Q11,Q12,AGAIN model
```

And on every row — a term, a verb, a picked word — two buttons:

```mermaid
flowchart LR
  ROWS["A row's buttons"] --> Q13["Q13 · A longer explanation"]
  ROWS --> Q14["Q14 · One more example (three at most)"]

  classDef model stroke:#18daf1,stroke-width:3px
  class Q13,Q14 model
```

The questions about a picked word go out together; only the synonyms wait,
for the base form the meaning's answer brings, and where that base form is
another word than the one picked, the meaning is asked once more about it,
beside the synonyms: its meanings are the base form's, not the form's.
Where the AI model fails, a picked word is answered as without one
([section 6](#6--without-an-ai-model)). A word picked again in the
same text, a synonym already looked up and a step back along the synonyms ask
nothing again: the last thirty answers are kept, with a longer explanation
and examples asked for since, in every window until the app quits.

### Another language, chosen in a heading

The language of the original can be corrected in its heading: the reading is
made again in that language, from step 2, without naming it again.

A reading of two panels can get a third in another language, and of three
panels a translation can be put into another language in its heading — any
but the one in the reader's own language; every reading after it gets the
same until the app quits. In the reading on screen the
original, its language, the terms and the verbs are about the original, so
they stay as they were; only the new panel is asked for.

```mermaid
flowchart LR
  CH["Another language for a translation"] --> NEW["Q2 · AI model translates (Q8 in short mode), or Apple"]
  NEW --> AL["Triglosa · the word aligner places the terms and verbs again"]
  AL --> HOV(["The hover again"])

  classDef model stroke:#18daf1,stroke-width:3px
  class NEW model
```

## 6 · Without an AI model

With no AI model set up — or on the iPhone, before the reader has allowed a
text to go to one — the machine answers as far as it can, and nothing rates
or explains. Where a model is set up but fails, the same steps stand in for a
translation (section 2), a dictionary entry and a picked word.

```mermaid
flowchart TD
  NO["No AI model"] --> LANG{"Language named? (section 1, without Q1)"}
  LANG -->|"no"| NONE(["The panels say so, and nothing else happens"])
  LANG -->|yes| LEN{"More than three words?"}

  LEN -->|yes| TR["Apple · translation, one panel after the other"]
  TR --> HOV["Triglosa · word aligner: the hover"]

  LEN -->|no| SP["System · spelling checker: a word no dictionary knows"]
  SP --> OFFER(["Offered: Did you mean …?"])
  LEN -->|no| APS["Apple · plain translation per panel"]
  APS --> TAG["Apple · tagger: a verb's base form, checked by the System · spelling checker"]
  TAG --> DIC["Apple · dictionary: does one hold the words?"]
  DIC --> ROW(["The words' row"])

  HOV --> PICK["A word picked"]
  PICK --> BARE(["Its row, built as in short mode"])

  classDef own stroke-dasharray:6 4
  class HOV own
```

- **Translation**: Apple's, on the Mac and the iPhone; Windows has none, so
  there the panels say what is missing. Terms and verbs are not drawn.
- **The words' row** in short mode, and a picked word's: a single word's base
  form where Apple's tagger calls it a verb in its sentence and alone, with
  no particle after it there, and the spelling checker knows the base form;
  its meaning from the reader's panel, a verb's from Apple's translation of
  its base form; the base form the vocabulary finds the words by from the
  tagger; and in place of an explanation a button to Apple's dictionary,
  where one the reader has holds the words. A picked word is also marked by
  the aligner in the other panels.
- **A typo** is only offered, never put right by itself: the spelling
  checker's own word, where it is close to the one typed.

## Every request to the AI model

| | Asks for | When | How many | Who answers otherwise |
|---|---|---|---|---|
| Q1 | the language of the text (its first 600 characters); up to three words, checked against the reader's languages one by one | function words, identifier and Apple's recognizer were all unsure — or one of them is sure of a language the app does not offer and the other names another, or the identifier is sure a word or three is in a language the reader does not read; on the Mac and iPhone a word or three also only where the dictionaries did not settle it | 1 | what the identifier was sure of, else Apple's best guess; else the language stays unnamed |
| Q2 | the translation of the whole text | the AI model goes first, or Apple came back empty | 1 per panel; 1 for a translation put into another language | Apple's translation (Mac and iPhone) |
| Q3 | the difficult terms, up to three, each with a meaning in its dictionary form and a note | terms switched on; in short mode held to one term; words hidden from the terms named after the text | 1; once more where only loanwords were found, or in short mode where the note came back in the text's language | nobody — the section is not drawn |
| Q4 | an abbreviation written out, or that it is none | a term or a picked word looks like an abbreviation | 1 each | nobody — the row stands without it |
| Q5 | the word class, and the headword the vocabulary finds the word by, for a verb also its row's arrow | a term or a picked word is a single word, or one with its article; in short mode the looked-up words where no term is them | 1 each | nobody |
| Q6 | every verb form in the text | verbs switched on, the reader below C2 in the text's language; in short mode on the looked-up word's sentence, where it is in the word's language | 1 | nobody — the section is not drawn |
| Q7 | base form, meaning, person and tense of the five hardest forms; of a looked-up verb form, of that one | Q6 found any | 1 | nobody |
| Q8 | a dictionary entry: up to three translations with notes | short mode | 1 per panel; 1 for a panel put into another language | Apple's plain translation (Mac and iPhone) |
| Q9 | person and tense, or that it is no verb form | a picked word; a looked-up word without its sentence | 1 | nobody |
| Q10 | meaning and note of a picked word, or of a term whose note came back in the text's language | a word is picked, or a synonym clicked; after Q3, for such a term | 1, and 1 more about the base form where a verb form was picked; once more where a picked word's note came back in the text's language (told by the identifier) | nobody |
| Q11 | the pick translated whole | several words picked, not in the reader's own language | 1 | nobody |
| Q12 | synonyms | a pick of up to two words | 1 | nobody |
| Q13 | a longer explanation, with no example, asked with thinking | its button | 1 | nobody — where thinking is refused, it is asked without |
| Q14 | one more example sentence, in the next of the word's meanings | its button; a card as it is made, and a new card's word or meaning arrow, unless switched off in the settings | 1; once more where it came in the reader's language | nobody |
| Q15 | the word a looked-up text was meant to be, or OK | short mode, and the system's spelling checker knows a word in none of the reader's languages nor in the one it was found to be in | 1 | the spelling checker's own word, only offered (Mac and iPhone without an AI model); else nobody |
| Q16 | the language of a looked-up word in its sentence: the sentence's or another of the reader's | short mode with the sentence, and the system's spelling checker lacks a dictionary that would tell | 1 | nobody — the sentence's language stands |
| Q17 | the headword the vocabulary finds a phrase by, and a term's arrow: a fixed expression whole in its dictionary form, a noun group in the singular; for a card's word in a language whose card names both forms, also whether it is a noun | a term or a picked word of two to six words that Q5 does not take; in short mode the looked-up words where no term is them; also a card's word as it is written, and each meaning a card brings as it was met — a row's, the reader's own looked-up word, one selected alone; a verb's are infinitives already and not asked | 1 each | nobody — the phrase is found as it stands |

For a text of a few sentences with everything switched on, that comes to
about eight requests: two translations, the terms with a word class or two,
and two for the verbs.

Every request of a reading asks the model not to think but Q13, the longer
explanation. That is *Fast*, the preset of *Thinking* in the settings. Under
*Thorough* Q6, Q7 and Q8 — the verb forms and the dictionary entry — are
asked with thinking too, and without it where it is refused, runs out of
room or takes over a minute — then for the rest of the reading too. Under *Up to the model* no request says
anything about thinking, and each has room for it. A rate limit or a server error is
waited out twice; a wrong key or address answers at once.
