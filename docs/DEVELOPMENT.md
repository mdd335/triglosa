# Developing Triglosa

What you need to know before changing the app. The files explain the details
in their own comments; this page says where things are and how they fit.

## Stack

Tauri 2 with Vite and plain JavaScript — no TypeScript, no framework. A Rust
shell holds the global shortcut, the menu bar or tray symbol, the key store,
the text capture, the connection to the AI model and the updater. On the Mac
a small Swift helper talks to Apple's on-device translation over HTTP on
`127.0.0.1:51737`. The iPhone app is the same page and the same shell, built
for iOS, with a few Swift files of its own in place of the helper. Two small models come with the app, one naming a text's
language and one matching words to their translations. Everything else the
app knows about language comes from an OpenAI-compatible model endpoint the
reader configures.

## What you need

- **Node 24.2 or newer** (`package.json` says so, and npm refuses an older one).
- **Rust** (stable) with `rustfmt`.
- **Mac:** macOS 26 or newer and Xcode's command line tools, which bring
  Swift. For the Intel build as well: `rustup target add x86_64-apple-darwin`.
- **Windows:** Visual Studio's C++ build tools. There is no Swift helper and no
  signing step.
- **iPhone:** Xcode itself, not only its command line tools, signed in with an
  Apple developer account (`scripts/ios.mjs` says what it needs where it stops).
- **Google Chrome**, only for `scripts/shot.mjs` and `npm run test:phone`.
- **cargo-audit** (`cargo install cargo-audit`), only for `npm run security`.

## Commands

```bash
npm install
npm run sidecar               # Mac: build the Swift helper (once, and after changing it)
npm run app                   # the window with live reload (does not rebuild the helper)
npm run dev                   # the page alone in the dev server, for shot.mjs
npm test                      # unit tests, a few seconds, no external services
npm run test:phone            # the phone's bars in a headless Chrome; the commit check runs it where src/ui/ changed
npm run lint                  # ESLint's recommended rules (eslint.config.js)
npm run check                 # links, rustfmt, ESLint, this page's completeness, every model question listed
npm run security              # known vulnerabilities in the npm and Rust dependencies (needs cargo-audit)
cd src-tauri && cargo test    # the shell's own tests
npm run bundle                # Mac: the signed Triglosa.app for this Mac's processor
npm run bundle:intel          # Mac: the same for Intel, under target/x86_64-apple-darwin/
npm run install-app           # Mac: the last bundle into /Applications; a running copy is quit first and started again quietly (scripts/install-app.mjs)
npm run release               # Mac: helpers, signed apps and a DMG each for Apple silicon and Intel
npm run ios                   # iPhone: build, sign with your own team, install on the connected phone (scripts/ios.mjs)
node scripts/ios.mjs --simulator   # the same for the simulator that is running
node scripts/ios.mjs --install     # the last build onto the phone again, tried again by itself where the copy breaks off
node scripts/shot.mjs out.png "some text"   # photograph the window's page (needs npm run dev)
```

`npm run check` (`scripts/check.mjs`) is meant as the pre-commit hook:
`git config core.hooksPath scripts/hooks`. In a cloud sandbox,
`scripts/cloud-setup.sh` installs the dependencies and sets the hook.

On Windows, `node scripts/aligner-fetch.mjs` and then
`npx tauri build --bundles nsis` build the installer.
`.github/workflows/windows.yml` does the same on a clean runner, runs both
test suites and keeps the installer as an artifact, with the package for the
Microsoft Store that `scripts/windows/store-package.ps1` makes of the same
program. `scripts/windows/store-try.sh` signs one with a test certificate and
installs it in the machine. `scripts/windows/` builds
and drives the app in a Windows virtual machine over SSH from a Mac.
`scripts/mac-vm/` does the same in a macOS one made with Tart: `vm.sh` runs a
command there or copies a file, `drive.sh` runs one in its logged-in session
through the helper that `driver.sh` puts there (`driver.swift`), which points
and presses keys; `install.sh` puts the built app there, and `shot.sh`
photographs the screen after `capture-approval.sh` has pushed macOS's monthly
question about screen recording out of the way. `tour.sh`, on either system,
tries each way once for real, a few minutes in all: the selection in a plain text editor, Insert, text from a
screenshot, the window over a full screen (`mac-vm/page.html`, selected
whole) and a card sent to Anki, with `scripts/tour-model.mjs` standing in
for the AI model. `scripts/windows/quick.sh` puts a build in the Windows
machine without its installer, minutes sooner than `install.sh`. `scripts/windows/mute.ps1`
silences the machine's sound, so a test is not heard on the Mac. Both tours
read what the window took from the file `TRIGLOSA_TRACE` names, which the
app writes only where it was started with it.

**On the Mac, always build with `npm run bundle`, never `tauri build` alone.**
macOS binds the Accessibility permission to the app's signature, and
`scripts/sign.mjs` signs it so that the permission survives the next build:
with the maintainer's Developer ID where its certificate is in the keychain
(`scripts/signing.mjs` finds it), otherwise ad-hoc with the requirement
pinned to the identifier, which is enough on your own Mac.
The language download prompt and the helper's own window only exist in a
built app.

## How a reading goes

[behind-a-translation.md](behind-a-translation.md) draws all of it: every
question the model is asked, and who answers where it cannot.
[behind-the-learning.md](behind-the-learning.md) does the same for
flashcards, the vocabulary, reviews and practice sentences. A new prompt
gets its row and its box on one of them, and `npm run check` says so where
one is missing.

1. The global shortcut or the text field hands a text to `run.js`.
2. `detect.js` names its language — the function words first, then the
   language identifier, then Apple's recognizer on the Mac, then the model.
3. The panels are translated: by the model or by Apple's engine, whichever
   the reader put first, the other stepping in where the first cannot.
4. Beside that, `ask.js` asks the model for the difficult terms and the verb
   forms. Where each one stands in every panel is the word aligner's answer
   for a single word, and the model's for anything longer.
5. `run.js` keeps one state object and announces every change; `ui/` draws
   whatever is there. A click on a word asks about that word alone.

Three lines run through all of it:

- **`run.js` decides, `ask.js` sends, `ui/` draws.** None reaches into another.
- **Everything that leaves the process goes through `platform/`** and takes its
  own `fetch`, so the same code runs in the app, in a browser and in tests.
  `platform/env.js` is the only file that knows which.
- **A failure is classified where it happens and worded where the language
  is.** `platform/` throws a fault `{ kind, status, detail }` (`faults.js`);
  only `ui/labels.js` turns it into a sentence.

## Layout

```
index.html, settings.html, card.html, learn.html, screen.html, note.html   the windows' pages
src/
  run.js          one reading, start to finish — decides, draws nothing
  ask.js          every question the model is asked — sends, decides nothing
  detect.js       which language a text is in
  panels.js       which language stands in which panel
  highlights.js   which fragments are marked in which panel
  glance.js       what a word became in the reader's translation, for the hover
  examples.js     the example sentences under a row: joined, never replaced
  kept-answers.js a picked word's answer kept while the app runs, and what names it
  vocabulary.js   which entries are worth showing at all
  card.js         a flashcard's three fields, and which goes where
  history.js      whether a text has been read already
  memory.js       the word memory: the words a reader knows or is learning
  sync.js         syncing: a device's file in the shared folder, and how the copies become one
  exchange.js     the vocabulary as a file out and in, and the instructions for a chatbot that moves cards from and to another app
  schedule.js     when a word is asked again (FSRS-6, through ts-fsrs)
  review.js       which card is asked next, and what is left today
  growth.js       how a language's vocabulary grew, day by day, worked out from its answers
  days.js         the days learned on, counted from the answers kept
  reminders.js    a phone's reminders of due cards, worked out beforehand
  practice.js     practising sentences: which words a story holds, and where its words stand
  gap.js          the word left out of a reading's second translation, or a dictionary entry's line, for the reader to recall
  sentence.js     the sentence a looked-up word stands in
  screen-text.js  the lines read off the screen, put back in order as text
  spelling.js     whether a looked-up word may be misspelled, and as what
  base-form.js    a verb's base form by Apple's tagger, where no model says it
  settings.js     everything the reader can decide, normalised
  setup.js        the two ways to an AI model
  hotkey.js       recording a key combination
  faults.js       what went wrong, as { kind, status, detail } without words
  strings.js      the few words parsers read back, per first language
  text.js         string primitives shared by parsing, matching and drawing
  system.js       which system the page runs on
  updates.js      the project's addresses, and whether a newer version exists
  diagnostics.js  the text a reader copies into a problem report
  stats.js        the anonymous count: what is reported, and when — only after a yes
  languages/      one pack per language, behind a registry (index.js says what a pack may carry)
  prompts/        the prompt texts
  parse/          reading the model's answers back
  match/          finding a fragment's place in a text
  platform/       everything that leaves the process:
    llm.js          the model: one endpoint, retries, the reasoning ladder
    model-fetch.js  its requests, through the shell's kept connection
    aligner.js      the word aligner in the shell, for the hover and the marks
    identifier.js   the language identifier in the shell
    spelling.js     the system's spelling checker in the shell
    translation.js  Apple's translation through the helper (absent on Windows)
    dictionary.js   Apple's dictionary: whether it holds a word, and its panel for it
    capture.js      text from other programs, and back into them
    screen.js       text read off a piece of the screen, by Apple's recognition or the shell's
    shortcut.js     the global shortcuts
    windows.js      the app's own windows and its menu bar or tray entry
    store.js        the settings file
    memory.js       the word memory's file
    kept.js         where the picked words' answers and the stories under way are kept: the shell, or the page
    sync.js         the shared folder through the shell or the iPhone's Swift, and when a sync runs
    reminders.js    a phone's reminders, handed to the system
    keychain.js     the API key, in the keychain or Credential Manager
    anki.js         Anki, over AnkiConnect
    anki-mobile.js  Anki on a phone, through AnkiMobile's own addresses
    search.js       a word looked up on the web
    speech.js       a word said aloud with the system's voices
    sheet-speech.js the same in the iPhone's translation sheet, said by the sheet itself
    sheet-height.js the iPhone's translation sheet pulled up to its full height, asked again where it stayed
    update.js       installing a newer version
    stats.js        the anonymous count's file and its one address
    env.js          the one place that knows it runs inside the app
  ui/             the app's windows:
    app.js          the reading window, wired
    reading-view.js drawing one reading
    reading-help.js the reading window's question mark: who did what, the hidden words (computer), how it is used
    marking.js      a panel's text with its marks
    selection.js    picking a word out of a panel
    glance-view.js  the hover
    language-choice.js  correcting the source text's language
    settings-view.js, settings-window.js   the settings
    settings-sheet.js   the settings on a phone, over the reading in the same page
    model-setup.js  the settings' two ways to an AI model
    vocabulary-exchange.js  the settings' export, import and instructions for a chatbot
    card-view.js, card-window.js           the flashcard being made
    card-form.js                           a card's parts as fields to write in
    learn-view.js       the vocabulary: the list of words, and one word
    growth-view.js      the bar above the list, opening into how the words grew
    days-view.js        the bar under Learning, opening into a calendar of the days learned on
    answers-view.js     a word's page: its last answers, a square each
    standing.js         where a learned word stands in the reviews, in the reader's words
    scrub.js            pointing into a chart with the pointer or a finger, the page's scroll left alone
    learn-window.js     the home on a computer: three buttons over the vocabulary
    learn-page.js       the vocabulary's page, a computer's window and a phone's sheet alike
    learn-sheet.js      the vocabulary and learning on a phone, over the reading in the same page
    paste-watch.js      whether something was copied, asked while the phone's clipboard button is in sight
    phone-areas.js      the phone's bar: translation, vocabulary, learning and settings, a plus joined to the translation
    sticky-heading.js   the title line naming the section at the top
    edge-swipe.js       a phone's sheets: a finger swept in from the left edge goes one step back
    practice-view.js, practice-round.js    practising sentences: the page, and the round going on
    example-hover.js    the vocabulary's example sentences under the pointer: a word and what it became
    card-improver.js    a card made as it comes in, its empty fields filled, its pluses
    card-layer.js       the flashcard on a phone, over the reading in the same page
    phone-sheets.js     a phone's first steps, and its question before a text first goes to the AI model
    welcome-view.js, first-steps.js        the first steps, shown in the home until put away
    example-view.js     the first steps' example: a reading made beforehand, and what a pointer or a finger does in it
    example-reading.js  that reading, drawn by the reading window's own function
    example-links.js    its word aligner's links, written by scripts/example-links.mjs
    screen-window.js                       the frame drawn over a screen (Windows)
    note-window.js                         a note said without the reading window, which goes by itself
    elements.js, icons.js                  small shared pieces
    help-mark.js                           a question mark whose answer floats over it
    settings-link.js                       the settings named in a card's text: a link to their page
    labels.js       the interface, one file per language under labels/ (each with a
                    `windows` and a `phone` table laid over the Mac's wording;
                    detail.js the bracket after a fault, shared by all;
                    TERMS.md one name per thing in every language)
    style.css
src-tauri/
  src/            the Rust shell: lib.rs (which half is built), desktop.rs
                  (commands, tray, windows), mobile.rs (the iPhone's one
                  page), sheet.rs (the same commands for the iPhone's
                  translation sheet, which links this library), settings.rs (the settings file and the count's), capture.rs,
                  overlay.rs (window placement), highlight.rs (the
                  sentence stepped to, lit up), model.rs, align.rs (which word
                  became which, by a small model on this machine) with
                  pieces.rs (the pieces a word is cut into for it),
                  identify.rs (which language a text is in, by a small
                  model on this machine), spelling.rs (the system's
                  spelling checker), dictionary.rs (Apple's dictionary on
                  the Mac), screen.rs (the screens photographed
                  and framed), ocr.rs (the text in a frame, on Windows),
                  login.rs (starting at login, and telling such a
                  start from one by hand), sync.rs (the shared folder: its
                  files, iCloud Drive's, the folder chosen), keychain.rs, keyboard.rs,
                  kept.rs (the last picked words' answers and the stories under
                  way, until the app quits),
                  update.rs, diagnostics.rs,
                  journal.rs (the app's last steps, for a problem report), main.rs
  sidecar/        translator.swift, the Mac's translation helper, which also
                  reads text off the screen with Apple's recognition and
                  names words' base forms with Apple's tagger
  ios/            Translation.swift, what the iPhone's app does natively for the
                  page, and what was copied; TranslationCore.swift, Apple's
                  translation, the app's and the translation sheet's; Recognition.swift, the text in a picture
                  (the app's and both share extensions'); Frame.swift, where in a
                  picture its text is, for the frame to glide onto; Crop.swift,
                  the frame a picture is cut with before it is read; Keyboard.swift, the
                  keyboard for a field focused without a tap; Reminders.swift,
                  the number on the app's symbol and the daily reminder of due cards;
                  Sync.swift, the app's own folder in iCloud Drive for syncing;
                  Exchange.swift, the vocabulary out through the share sheet
                  and in from the Files app;
                  Share/ShareViewController.swift, Triglosa in the share menu,
                  which reads, and once more as a flashcard (targets of their
                  own, added to the project by scripts/ios.mjs); ShareCard/ and ShareRead/,
                  the two actions' names in each language and their symbols;
                  Controls/, the Control Center's buttons (a target of its own,
                  their names in each language; their symbols drawn at every
                  build by scripts/ios-symbols.mjs and ios-symbols.swift,
                  which --preview draws beside the system's, and the share
                  actions' icons from the same shapes) and ControlIntents.swift, what
                  they do, run in the app; Localized/, the
                  app's words for the system (why the camera is asked for);
                  Sheet/, Triglosa as the iPhone's translation app: the sheet
                  another app's Translate opens, showing the app's own page
                  (a target of its own, added by scripts/ios.mjs; Sheet.h the
                  Rust half it links);
                  PrivacyInfo.xcprivacy, the privacy manifest the App Store asks for
  capabilities/   what each window may reach — every window label must be listed
  Info.plist      the Mac app's own address, triglosa://, for a text handed over
  windows/        hooks.nsh, the installer's additions: the same address registered, and removed on uninstall
  resources/      the models the app carries: identifier/ (the language
                  identifier's, made by scripts/identifier-pack.py) and
                  aligner/ (the word aligner's, not in the repository:
                  fetched for a build by scripts/aligner-fetch.mjs, made
                  by scripts/aligner-pack.py) and ocr/ (the text recognition
                  for Windows: PaddleOCR's models, fetched by
                  scripts/ocr-fetch.mjs, packed into the Windows build only)
scripts/          build, sign, pack, check; windows/ and mac-vm/ drive the virtual machines;
                  icon-looks.py makes the iPhone's other app icons
counter/          the anonymous counter on Cloudflare's workers: worker.js (takes
                  a report, adds one to its day's sum, and shows the sums to
                  whoever holds the key), schema.sql (its one table),
                  wrangler.toml (where it runs; README.md says how to set it up)
tests/unit/       the tests; the ui tests draw into a jsdom document
tests/browser/    the checks that need a real layout, outside npm test: the
                  phone's page in a headless Chrome (phone.js), and every
                  bar's hairline checked on every page it reaches
                  (bar-lines.js, bar-lines.check.js — npm run test:phone,
                  run by the commit check where src/ui/ changed); skipped
                  where there is no Chrome
tests/fixtures/   data the tests read: untidy.json is text as programs really
                  give it (a list's line, a label), for the sentence a
                  looked-up word takes along; the others are prompts, answers
                  and forms the parsers and prompts are held to
```

## Rules

- **English** in code, comments and commit messages. Comments say what the
  code does and why, not what it used to do.
- **Nothing language-specific outside a language pack.** No word list, no
  language name, no assumption about one language in a general path. Where a
  pack knows nothing, the generic path applies and shows one row too few
  rather than a wrong one.
- **The prompts are the product.** No prompt carries an example, and none
  names a language except out of a pack — examples leak their language into
  the answers. Changing a prompt, or how an answer is read back, is a
  behaviour change: try it on texts in several languages, for readers of
  several first languages, at a low and a high level, with a cloud and a
  small local model. `tests/unit/prompts.test.js` pins what each prompt must
  say; it cannot say whether the answers got better.
- **Every error message has one shape**, in every interface language: two
  sentences — what happened, as short as it goes, then what to do, starting
  with "Please" (the informal imperative in the Romance languages and
  Russian) and naming where to go. Technical detail in one bracket right after
  the fact: "The API key was rejected (401). Please check it in the
  settings." The same word for the same thing everywhere: *AI model*, *API
  key*, *settings*, *language pack*.
- **Three systems, one code base.** Platform code behind the seams above and
  behind `cfg` in the shell, paths out of the source. On the page, everything
  that differs on the phone hangs on `onPhone()` and `:root[data-system="ios"]`.
  Wording that differs lives in each label file's `windows` and `phone`
  tables, laid over the Mac's.
- **Tests stay green**: `npm test`, and `cargo test` when the shell changes.
  A change to what a window draws belongs in `tests/unit/reading-view.test.js`
  or its neighbours. Look at it as well: `scripts/shot.mjs` photographs the
  page, and `TRIGLOSA_HOVER` puts the pointer on something.
- **No new dependency** without a good reason.

## Common changes

- **A text in the interface**: add the key to `src/ui/labels/en.js` and to
  every other file there. `tests/unit/labels.test.js` fails until all seven
  have it. Name things as `src/ui/labels/TERMS.md` names them;
  `tests/unit/terms.test.js` fails on a word its list rules out.
- **A setting**: its default and its reading-back in `src/settings.js`
  (`DEFAULTS`, `normalizeSettings` — an unknown or old value must come back
  as something valid), its field in `ui/settings-view.js`, a test in
  `tests/unit/settings.test.js`.
- **A language the app reads**: a pack in `src/languages/`, registered in
  `index.js`, which documents every field a pack may carry. The generic
  prompts need nothing else. A language may also be learned without a pack
  (`WITHOUT_PACK` there): the settings list it as not optimised and it gets
  no verb section. A pack - the tense and person names, the auxiliaries, the
  verbs of the first weeks, the articles - is what moves it up.
- **A first language** (an interface language): a label file in
  `src/ui/labels/`, imported in `ui/labels.js`, an entry in `src/strings.js`,
  and its code in `FIRST_LANGUAGES` in `src/settings.js`.
- **A window**: its page as a Vite entry in `vite.config.js`, its label in
  `src-tauri/capabilities/default.json`, and a command that builds it in the
  shell — `async`, or it deadlocks on Windows.
- **The app icon**: `src-tauri/icons/source.png` (the Mac, on Apple's
  grid), `windows-source.png` (cut to the square) and `ios-source.png` (a
  full square) are the dark icon every size is made from by `tauri icon`.
  Its other looks, which the reader can choose on the iPhone under the
  appearance, are made from `source.png` and `ios-source.png` by
  `python scripts/icon-looks.py` (numpy, scipy and Pillow) into
  `src-tauri/icons/looks/<look>/`: the rows recoloured in the reading
  window's term or verb shades, the ground kept or made light.
  `ios-source.png` there is the alternate icon, added to the project by
  `scripts/ios.mjs`, `flat.png` the settings' picture, cut from
  `source.png`; `look.json` holds each look's colours. A changed dark icon
  means running it again.
- **A route of the Swift helper that answers differently**: raise `PROTOCOL`
  in `translator.swift` and in `src/platform/translation.js` together.

## The models the app carries

Which word of a text became which word of a translation is worked out on the
reader's machine by a small model, OmniAlign, read through ONNX Runtime
(`src-tauri/src/align.rs`). Which language a text is in is first asked of
fastText's language identification model, shrunk to 12 MB and read by the
shell's own code (`src-tauri/src/identify.rs`); it is distributed under the
Creative Commons Attribution-Share-Alike License 3.0, and so is the shrunk
file, with its notice beside it; it is in the repository
(`src-tauri/resources/identifier/`). The aligner's files are too large for
that, so they are attachments of the release `aligner-2`, and `npm run app`,
`npm run bundle` and the Windows workflow fetch them first
(`scripts/aligner-fetch.mjs`, by checksum, once). That release must never be
marked as the latest: the update check reads the latest release. The
iPhone runs the same aligner; `ort` brings ONNX Runtime for the Mac and
Windows only, so `scripts/onnxruntime-ios.mjs` fetches Microsoft's static
library for the phone and the simulator (by checksum, into
`src-tauri/gen/onnxruntime/`), and `scripts/ios.mjs` names it to the build.
`scripts/example-links.mjs` runs the aligner over the first steps' example in
every interface language, so that its hover is the aligner's own; run it
after changing an example's text (a test says so). The first steps draw the
example with the reading window's own function each time they are shown, so
it looks as a reading looks on each system; what a pointer or a finger does
in it is its own, and the tests hold its drawing to the window's.

Text read off the screen is recognised on the Mac by Apple's own
recognition, in the helper. On Windows it is read by PaddleOCR's PP-OCRv5
mobile models (a detector and a recogniser per script: Latin, Cyrillic,
Arabic, Chinese with Japanese; about 43 MB, Apache License 2.0, notice and
license in `src-tauri/resources/ocr/`), through the same ONNX Runtime
(`src-tauri/src/ocr.rs`). `scripts/ocr-fetch.mjs` fetches them from
RapidOCR's ONNX release by checksum; `scripts/aligner-fetch.mjs` runs it,
so every build that fetches the aligner has them too.

## Releases

Made by the maintainer, after `npm run security` finds nothing to fix. `npm run release` builds both Mac apps, signs them
with the Developer ID, has Apple check them (`scripts/notarize.mjs`, with a
keychain profile of notarytool's made once) and packs their DMGs, signed and
checked in turn (`scripts/dmg.mjs`, after signing — Tauri's own DMG is packed
before it); the Windows installer comes from the workflow. Then
`node scripts/updater.mjs --windows=<installer>` packs the Mac apps for the
updater, signs every update file with the updater's private key and writes
`latest.json`. All of them go up with the GitHub release, or no installed
app can update itself. The updater's public key is in
`src-tauri/tauri.conf.json`; the private key never enters the repository.

## Traps

- The helper outlives the app and keeps its port; see `PROTOCOL` above.
- It is a WKWebView on the Mac, not Chromium: `-webkit-app-region` and
  `field-sizing: content` do nothing. Dragging needs `data-tauri-drag-region`
  and `core:window:allow-start-dragging`.
- Subprocesses started from the Finder have no `LANG`; say the encoding, or
  `pbpaste` answers in Mac Roman.
- AnkiConnect refuses Tauri's `Origin` header, so Anki is reached through the
  shell (`anki_request`), not through `fetch`.
- Windows keeps a background program from taking the foreground, and a
  focused window is not a focused page: `overlay::bring_to_front` does both.
- A process started from an SSH session or a scheduled task has no logon
  session, and the Credential Manager refuses every key in it. Start the app
  through `explorer.exe` when testing remotely.
- A web view's voice list comes back empty for a moment while it reloads;
  `platform/speech.js` keeps the last full one.
- The app has no dock icon by default and therefore no menu bar of its own:
  Escape and ⌘W exist only because the pages listen for them.

## Contributing

Issues are welcome. The public repository receives one commit per release,
so a pull request is taken over by hand rather than merged.
