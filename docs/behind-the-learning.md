# What happens behind the learning

Who is asked what once a word is worth keeping: as a flashcard is made, in
the vocabulary, in the reviews, in practice sentences and while devices
sync. What happens during a reading is on its own page,
[behind-a-translation.md](behind-a-translation.md); the questions it
numbers keep their numbers here.

The same helpers do the work:

| | Who | Where it runs |
|---|---|---|
| **Q2 … Q25** | the **AI model** set up in the settings | wherever its endpoint is — the only requests that leave the app |
| **Triglosa** | the word aligner, the review scheduler (FSRS) and the word memory | on this machine |
| **Apple** | the system's translation and tagger | on this machine, Mac and iPhone |
| **System** | the spelling checker of Windows, macOS or iOS | on this machine |

Every request to the AI model has a number. The
[table at the end](#every-request-to-the-ai-model) lists those asked only
here, and names the reading's that are asked here too.

## The whole way

```mermaid
flowchart TD
  W["A word worth keeping: a row, a picked word, a selection, a dictionary line, or typed"] --> CARD["1 · A flashcard is made"]
  CARD --> BTN["2 · Its buttons, on request"]
  CARD --> SAVE{"Saved where?"}
  SAVE -->|"Anki"| ANKI(["A note in the language's deck"])
  SAVE -->|"the vocabulary"| VOC["3 · The vocabulary"]
  HIDE["A term hidden in a reading"] --> VOC
  VOC --> REV["4 · Reviews"]
  VOC --> PRA["5 · Practice sentences"]
  VOC <--> SYNC["6 · Syncing with other devices"]
```

Only sections 1, 2 and 5 ask the AI model. The vocabulary, the reviews and
syncing work on the device alone.

## 1 · A flashcard is made

A flashcard that brings something along is written by the AI model as it
opens, out of the same questions its buttons ask (section 2), as if they
were pressed in turn. A blank one waits for the reader.

```mermaid
flowchart TD
  IN["A flashcard opens with something brought"] --> WHAT{"A word, or only a meaning?"}
  WHAT -->|"a word"| BF["Q17 · The word's base form"]
  WHAT -->|"only a meaning"| BFM["Q17 · The meaning's base form"]
  BFM --> WF["Q8 · The word for it, the other way (Q2 where no entry comes)"]
  WF --> ENTRY

  BF -->|"a noun"| HW["Q18 · The word as a headword: its article, a person's two forms"]
  BF --> ENTRY["Q8 · The word's dictionary entry, with its sentence: the sense there first"]
  BF --> BM["Q17 · The base form of each meaning it brought"]
  ENTRY --> MW["Q18 · Each meaning written as a headword"]

  HW --> SENT["Q19 · Its sentence translated, the word or a meaning in it"]
  MW --> SENT
  BM --> SENT
  SENT --> SHOWN(["The flashcard is shown"])
  SHOWN --> EX["Q14 · Examples, one after the other, up to two"]

  classDef model stroke:#18daf1,stroke-width:3px
  class BF,BFM,WF,HW,ENTRY,BM,MW,SENT,EX model
```

- Q18 is asked only in a language whose pack names its articles, or in
  Russian and Arabic, where it asks for a person's two forms alone, and of
  three words at most. Q17 makes a person's word masculine only in those
  languages and only where the feminine is the same word with another
  ending, so that Q18 can write both; a word of its own for a woman stays.
  There Q17 also says whether the word is a noun: Q18 is not asked of one
  it calls no noun, nor of its meanings.
- An expression too long to look up keeps the meaning it brought; a
  dictionary line of a word already in its base form keeps its entry. Q8 is
  then not asked.
- A meaning a model already wrote as a base form — a verb's infinitive, a
  dictionary entry's line — is not asked Q17 again.
- The examples follow unless *Automatically add examples to new
  flashcards* is off.
  Notes and a memory hook are never written as a card opens: they wait for
  their buttons.
- Choosing another language for a new card's word makes the card anew, the
  same way, from what it was made of.
- What the card's word shows as it is made — a card kept for the same word,
  a word or meaning plainly in another language — is told by the word
  memory and the spelling checker alone.

## 2 · A flashcard's buttons

Nothing is written into a field but on a button. Each asks one thing:

```mermaid
flowchart LR
  F["A flashcard"] --> WA["Word's arrow"] --> Q8A["Q8 · Its meanings, each through Q18"]
  F --> MA["A meaning's arrow"] --> Q8B["Q8 the other way, else Q2 · The word, and its further meanings"]
  F --> SA["A sentence's or example's arrow"] --> Q19["Q19 · The other half, the word in it"]
  F --> MP["Meanings' plus"] --> Q20["Q20 · One more meaning, thinking first"]
  F --> NA["Notes' AI button"] --> Q21["Q21 · Notes, thinking first"]
  F --> HP["Memory hook's plus"] --> Q22["Q22 · A memory hook"]
  F --> EP["Examples' plus"] --> Q14["Q14 · One more example (three at most)"]
  F --> TY["A word or meaning typed, field left"] --> SP["System · spelling checker"]
  SP -->|"no dictionary knows it"| Q15["Q15 · The word meant, or OK"]
  TY --> Q17["Q17 · Its base form, offered on a line"]

  classDef model stroke:#18daf1,stroke-width:3px
  class Q8A,Q8B,Q19,Q20,Q21,Q22,Q14,Q15,Q17 model
```

- On a new card, with examples switched on, the word's or a meaning's arrow
  also brings the examples (Q14).
- Q20 and Q21 are asked with thinking; where the model refuses it, they are
  asked without, and the card says so. Nothing on a card is checked by a
  second question.
- A card in the reviews or on a word's page is corrected with the same form
  and the same buttons.
- Saved, a card goes to the vocabulary or, where it is switched on, to Anki
  through AnkiConnect. A card for a word already kept joins it: nothing kept
  is overwritten, what it lacks is added.

## 3 · The vocabulary

Every word on the list is a flashcard, and the list is one word memory on
the device. A word is found by its base form, so it is known again in any
form a text uses.

```mermaid
flowchart TD
  T["A term hidden in a reading"] --> HC["Its card: the word, its first meaning, learning off"]
  HC --> Q17H["Q17 · Q18: the word and its meaning in their base forms"]
  AUTO["A word that sits: its memory holds half a year"] --> HID(["Hidden from the terms by itself (switchable)"])
  EXS["An example sentence on a word's page or in the reviews"] --> AL["Triglosa · word aligner: the hover between its two languages"]
  EXS --> PICK["A word in it clicked"] --> Q5["The reading's questions about a picked word (its section 5)"]

  classDef model stroke:#18daf1,stroke-width:3px
  classDef own stroke-dasharray:6 4
  class Q17H,Q5 model
  class AL own
```

- A word clicked in the reviews is looked up only once the answer is shown.
- The bars, the growth chart and the days learned on are worked out from the
  answers kept, each time they are drawn; nothing about them is asked.
- Export and import write and read the memory's own file, merged as a sync
  merges (section 6).

## 4 · Reviews

No AI model is asked. The scheduler on the device decides what comes up
and when.

```mermaid
flowchart TD
  M["The word memory"] --> Q["Today's queue, per language: new words and reviews up to their limits"]
  Q --> ONE["A word, one way: to understand or to write"]
  ONE --> ANS["The reader's answer: Didn't know · Knew it with effort · Knew it"]
  ANS --> FSRS["Triglosa · FSRS-6: when it comes up next"]
  FSRS --> M
  RD["A reading: the vocabulary button of a word being learned"] -->|"its menu"| ANS
  ANS -->|"eight times Didn't know"| GHOST(["Marked as often forgotten, with ideas that help"])
  FSRS -->|"iPhone"| BADGE(["The number on the app's symbol and the daily reminder, planned anew"])

  classDef own stroke-dasharray:6 4
  class FSRS own
```

- Every answer is kept, and the card's state is worked out from them; the
  last one can be taken back.
- The queue is worked out anew each time, never kept: never both ways of a
  word on one day; the way into the language learned once the other was
  known on two days in a row; where the day's reviews do not all fit, the
  ones likeliest still known first.
- Under an answer, the words of the vocabulary written all but alike are
  named; asked for the word, one of several meanings is covered every
  second time. Both are worked out on the device.
- A word being learned can be answered from a reading too, by its
  vocabulary button — a word read with the three answers, a word looked up
  (in a dictionary entry of the reader's own word, the way into the
  language) only as not known, a word met as another language's translation
  not at all: once that way was asked in the reviews, one answer a day,
  today's review where it is due, else one beyond.
- Turned on, a translation beside the reader's own language — the other
  translation, or the translation of a text in their own language — may
  hide one word being learned that is about due, and where the text is in
  a language being learned, the reader's own translation may hide what
  one of its words became (the hover silent over it, its row among the
  terms covered too), found as the practice
  sentences find a word used unasked, with the device's base forms of the
  words; once one is found, the panel waits for the word aligner and
  covers the stretch it cuts, the one the pointer lights — without it, no
  gap; none either where the card's meaning does not stand in what that
  stretch became, or where the stretch holds another word that is not
  small beside the card's own. One a reading, none in a panel of fewer than six words; a word
  left out rests for the day, and a translation asked for — of the
  reader's own text, or into their language — hides one at most every
  quarter of an hour, and never in two readings running. In a dictionary entry
  a whole line that is such a word is covered, its note left as a hint,
  where a meaning of its card stands in the reader's own lines or that
  note, chosen from the lines alone — in an entry of the reader's own word
  never the first line nor the only one. No model is asked. Uncovered, it
  is answered as from the vocabulary button.

## 5 · Practice sentences

The AI model writes a short story round the words ready; the reader
translates it sentence by sentence and answers for each word as in a review.

```mermaid
flowchart TD
  R["The words ready, then further words of the vocabulary that fit"] --> Q23["Q23 · A story, a translation per sentence, thinking first"]
  Q23 -->|"nothing usable"| Q23B["Q23 · Once more"]
  Q23 --> S["A sentence, asked the way its words are due"]
  Q23B --> S
  S --> V{"Did the reader write a version?"}
  V -->|yes| Q24["Q24 · Each word judged in it"]
  Q24 --> P(["An answer proposed per word"])
  V -->|no| SELF(["The reader answers per word"])
  P --> FSRS["Triglosa · FSRS-6, as a review"]
  SELF --> FSRS
  S -->|"on its button"| Q25["Q25 · Feedback on the version, thinking first"]
  S -->|"a word picked"| PK["The reading's questions about a picked word"]
  FSRS -->|"the story's end"| NEXT["Q23 · The next story, written ahead"]

  classDef model stroke:#18daf1,stroke-width:3px
  classDef own stroke-dasharray:6 4
  class Q23,Q23B,Q24,Q25,PK,NEXT model
  class FSRS own
```

- A word written as the solution has it, but for accents, is proposed as
  known whatever Q24 says; a word only worked out from the sentence is
  *Knew it with effort* at most. The reader has the last word.
- A word of the vocabulary the story uses unasked, with one of its meanings
  in the translation, is asked too: a word ready today always, any other
  only once half the time to its next review has gone by. The word aligner
  is asked about the story as soon as it is written, before its first
  sentence is shown; where it answered, the meaning counts only where it
  stands in what the word became.
- The hover between the story and its translation is the word aligner's,
  from that same answer.
- Q23 and Q25 are asked with thinking; where the model refuses it, they are
  asked without, and the story or the feedback says so.
- A story under way is kept per language while the app runs.
- That is so with *Thinking* in the settings at *Fast* and *Thorough*; at
  *Thorough* a card's meanings from the dictionary entry (Q8) think too. At
  *Up to the model* no request says anything about thinking.

## 6 · Syncing

No AI model and no server of Triglosa's: a folder that iCloud Drive or
another service keeps the same on every device.

```mermaid
flowchart LR
  A["This device"] -->|"writes its own file"| F[("The shared folder")]
  F -->|"reads the others' files"| A
  A --> MERGE["Triglosa · merge: every answer of every device kept, each card worked out anew from them"]
  MERGE --> MEM(["The word memory, the languages and levels, the learning rules"])

  classDef own stroke-dasharray:6 4
  class MERGE own
```

- Syncing runs at start, a few seconds after a change, every minute, and on
  *Sync now*.
- Nothing of one device alone is shared: not the number of practice
  sentences, nor which sections a reading shows.

## Without an AI model

- **A flashcard**: on the Mac and the iPhone Apple's translation writes its
  missing side and its sentence's translation, and its arrows do the same;
  the card says so. A typo is only offered. No examples, notes or memory
  hook. On Windows a card is written by hand.
- **The vocabulary, the reviews and syncing** work in full.
- **Practice sentences** need an AI model; without one they are not offered.

## Every request to the AI model

Asked here as in a reading: Q2 (a plain translation), Q8 (a dictionary
entry), Q14 (one more example), Q15 (the word meant), Q17 (a base form),
and in a word picked in a sentence the reading's questions about a picked
word. Their rows are in
[the reading's table](behind-a-translation.md#every-request-to-the-ai-model).

| | Asks for | When | How many | Who answers otherwise |
|---|---|---|---|---|
| Q18 | a word or short phrase written as a dictionary's headword: a noun with its article, a person in both forms | a card's word and each of its meanings, in a language whose pack names articles, and in Russian and Arabic for a person's pair alone; a word hidden from the terms | 1 each | nobody — the base form stands as it came |
| Q19 | a card's sentence or example translated, the card's word or one of its meanings in it where that reads naturally | a card as it opens, with a sentence; a sentence's or example's arrow | 1 | Apple's translation (Mac and iPhone) |
| Q20 | one more meaning, another sense or another word for it, or none; asked with thinking | the meanings' plus | 1 | nobody — the field stays the reader's |
| Q21 | at most two notes on using the word right; asked with thinking | the notes' AI button | 1; once more where they failed or came back empty | nobody |
| Q22 | a memory hook by the keyword method | the memory hook's plus | 1 | nobody |
| Q23 | a short story round the words, a translation per sentence; asked with thinking | practice sentences begin, and as a story's end page shows | 1; once more where nothing usable came | nobody — practice sentences need an AI model |
| Q24 | each practised word judged in the reader's version | the solution is shown after the reader wrote a version | 1 per sentence | the reader answers alone |
| Q25 | feedback on the reader's version, each mistake with its reason; asked with thinking | its button under the version | 1 | nobody |
