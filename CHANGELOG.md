# Changelog

## 1.1.0

### New
- iPhone: Triglosa can be the iPhone's translation app. *Translate* on selected text in any app opens Triglosa's reading over it, with both translations, the underlined terms and a tap on a word; copy the translation or put it in place of the selection, or make a flashcard. Choose it in the iPhone's settings under Triglosa, *Default Translation App*.
- Learning while translating: the vocabulary button of a word you know opens a menu with its meanings, where you can say whether you knew it, as in the reviews. Switched on in the learning settings, a translation now and then covers one of the words you are learning, or, where the text is in a language you learn, its meaning in your own; click or tap it to see it.
- Reviews: another word of your vocabulary with the same meaning is named after “≠”, so you know which one is meant; words written almost alike are named; and every second time, one of a word's several meanings is covered.
- Vocabulary: an AI chatbot can put together new words for you from a prompt in the settings. An import can be given a name, shown by the filter and removed at once with a way back; the filter also shows the words learned in one direction or both, and your own or imported ones. New words you created come before imported ones, so a large deck from Anki no longer holds back the words from your own reading.
- AI model: the new setting *Thinking* decides how far the model thinks before it answers. *Thorough* is more accurate for verb forms and dictionary mode, but slower and more expensive; *Up to the model* makes models usable whose thinking cannot be switched off.
- Windows and Mac: other programs can send a text to Triglosa with the link `triglosa://read?text=…`, which translates it as if you had selected it and pressed the shortcut.
- iPhone: the vocabulary can be exported and imported as on a computer, in the settings under *Vocabulary*.

### Changed
- A new app icon: the three lines of a translation. On the iPhone, the Home Screen icon can also be dark or light, under *Appearance* in the settings.
- *Verbs* is now *Verb forms* and shows only forms that are hard at your level; at level C2 the section is left out.
- Terms give a meaning as a dictionary lists it, with a verb's or an expression's base form after an arrow; in dictionary mode, a word with one common meaning mostly gets one line.
- Reviews: a new word is asked from the language you learn first, and where more are ready than the day's limit, those you most likely still know come first. A word counts as often forgotten once you have forgotten it eight times after learning it, as Anki counts. Speaking words aloud is switched by a loudspeaker in the reviews.
- Import: the preview tells words with learning history from new ones and lets you choose, for words you already have, whether to keep yours or take the file's; your learning history stays either way. The prompt for bringing cards from Anki asks what to do with cards you never studied.
- AI model: under *Any provider*, each provider keeps its own API key, model and *Thinking*; before, the last provider's key was sent to a newly chosen one. OpenRouter no longer offers a free model. *Test connection* says when a local model keeps every text on your computer.
- iPhone: touching and holding a word marks it, as elsewhere on the iPhone; slide sideways to mark more. A quick tap still looks a word up at once.
- Settings: syncing that keeps failing, or a full iCloud storage, puts a warning sign after *Syncing*.

### Fixed
- Translations: where the AI model could not be reached, *Try again* now always stands under the message, also where Apple translated in its place; pressed, only what is missing is asked again.
- Terms are explained in your own language far more reliably where it is close to the text's, such as an Italian text for a Portuguese reader.
- Practice sentences: your answer is no longer judged against a word of your vocabulary that only happens to appear elsewhere in the sentence.
- Reviews: after an answer the next flashcard comes at once, and a quick second tap no longer answers it too. The numbers of words ready are brought up to date when a new learning day begins, also with the app left open overnight.
- Import: a file no longer replaces the meanings, notes or learning state of words you already have unless you choose so, and words starting with a hyphen, such as *-jährig*, are no longer left out.
- AI model: Claude Sonnet 5.5 no longer returns empty or cut-off answers, a model OpenRouter does not offer under your privacy settings is said as such, and a missing or wrong API key is no longer blamed on the model name.
- Mac: on macOS 27.3 the settings name the permission as System Settings does and read selected text where you allowed only some apps. Windows opened from full screen take you to where they open, and quitting from the Dock or by shutting down also ends the translation helper.
- Paragraphs no longer run together when a text is taken from Word and similar programs, nor, on Windows, when a translation is inserted into a plain text field.
- Terms in a further language you learn beyond the third, such as Dutch as your fourth, now offer a flashcard and are explained at its level.
- Flashcards: one saved or closed takes you back to the window you opened it from, also to another program after the shortcut.
- iPhone: the vocabulary and the settings no longer jump while syncing, and a flashcard from the share menu or Control Center opens on the first try.

## 1.0.1

### New
- Settings: under *Any provider*, buttons fill in the server address of OpenAI, Google Gemini, Mistral or Anthropic, and on a computer of LM Studio or Ollama.

### Changed
- At OpenRouter, OpenAI, Google Gemini, Mistral and Anthropic a model must be named; with the field left empty, Triglosa says so instead of taking whichever model the service lists first.
- Error messages about the AI model include what the provider said, and used-up credit is said as such instead of “overloaded”. The connection check in the settings says when a model thinks before it answers.

### Fixed
- Settings: the button that fills in the recommended OpenRouter model is there whenever another model stands in the field, not only after the free one.
- Flashcards: a word of its own for a woman, such as *sister* or *mother*, keeps its form instead of becoming the man's word. Russian and Arabic flashcards name a person in both forms, as German, Spanish, French, Italian and Portuguese ones do.
- Flashcards: a word that can be an adjective or a person, such as *rubio* or *velho*, stays an adjective when its meaning says so, instead of getting articles and both forms. Verbs, adjectives and expressions also come one question to the AI model sooner.
- The request to rate Triglosa no longer appears where there is no store to rate it in: on the Mac and in the Windows direct download.
- More AI services work as they are: those that turn a request down without saying why, such as Gemini at Google directly, Mistral's models when they think, and Claude models at Anthropic directly, which are now asked not to think. A model that cannot answer without thinking is now named as one, rather than left to think slowly and at more cost.

## 1.0.0

### New
- Your own vocabulary: save a flashcard, and Triglosa asks it again just before you would forget it, using FSRS, the scheduler Anki uses, in both directions with three answers. Started by hand, Triglosa opens with your vocabulary and buttons for a new translation, a new flashcard and the settings; started with the computer, it stays in the background (*Start at login*, on from the first start).
- *Practice sentences*: the AI model writes a short story from your words, those ready first; you translate it sentence by sentence, get feedback with your mistakes underlined, and say how well you knew each word.
- Sync: your vocabulary with its progress, your languages and levels and your learning settings stay the same on all your devices, on a Mac and an iPhone through iCloud Drive, on computers also through a folder that Dropbox, OneDrive or Google Drive syncs. Off until you switch it on under *Sync* in the settings.
- iPhone: translation, vocabulary, learning and settings sit side by side in a bar, each kept as you left it; learning's flag, the app's icon and a daily reminder say when words are ready.
- The vocabulary shows how well each word sits, the days you learned on and how your words grew; a word you keep forgetting is marked, with ideas that help. New words and reviews per day are set per language.
- Flashcards are written by the AI model as they open, with examples, a note for each meaning, a memory hook and meanings in a third language; an arrow in each field writes the other side for you. Windows and Mac: a flashcard from selected words brings their sentence, translated.
- Export and import on computers: your whole vocabulary or one language's, with your progress; the settings offer prompts for an AI chatbot to move flashcards from or to Anki or another app.
- More than three languages: further languages you learn, each with its level, get flashcards, vocabulary, explanations and example sentences at that level.
- Light or dark can be set under *Appearance*. Mac: the number of words ready can stand next to the menu bar symbol.

### Changed
- Windows and Mac: the shortcuts for the word and the sentence under the pointer, and the Mac's Force Click, are taken out for now, as they did not work reliably enough. Select the text and press the shortcut instead.
- A word you look up again in the same text appears at once, without asking the AI model again.
- Words you know well leave the terms by themselves; you can switch this off.
- The original is edited by clicking next to its text, and the reading window can be narrower: its vocabulary and settings buttons moved to the main window.
- Mac: the main window and the settings are ordinary windows; while one is open, Triglosa is in the Dock and has its own menu bar in your language.
- iPhone: tapping a word looks it up at once; swipe across several words to mark them. Marked words light up where they went in the translations.
- The longer explanation and an added meaning are written with the AI model thinking first, so they get fewer facts wrong; example sentences come faster and differ from each other.
- When a reading fails, its first empty section says why.

### Fixed
- The third panel no longer stays without marks when its translation splits or joins sentences differently; numbers such as 3.5, links and abbreviations no longer split a sentence there.
- Without an internet connection the app notices within seconds that the AI model cannot be reached; on the Mac, Apple's translation then steps in.
- A language pack you have is no longer reported missing in the translation window.
- A settings file that could not be read is kept aside instead of being replaced by the defaults.
- Pieces of the AI model's markup no longer end up in a flashcard's fields.

## 0.9.0

### New
- iPhone: tap a word to see what it became in the translations, or sweep a finger sideways across several; *Select* on the row over the bar explains them.
- Mac and iPhone: without an AI model, a verb you pick or look up shows its base form, its flashcard takes the base form, and *Look up with Apple* opens Apple's dictionary where an explanation would stand.
- iPhone: the crop frame moves onto the text of a picture by itself, leaving out price stickers, barcodes and small print around it; drag the frame first and it stays where you put it.

### Changed
- Where terms, verbs and the words you pick stand in the translations is worked out on your device alone, for expressions of several words too: the marks appear with the translations, and a reading asks the AI model up to two questions fewer. The app is about 85 MB smaller.
- Longer explanations are checked line by line, and sentences or examples the AI model cannot confirm are left out. A word explained in your own language is explained by what it is, without example sentences.
- A word or short phrase written the same way in several languages is read as one of your languages more often; on the Mac and iPhone your dictionaries help decide.
- iPhone: touch and hold the plus in the bar, or tap *Clipboard*, now first under a new translation's field, to translate what you copied.
- *Translation over the word* now only switches the note over the word; the matching words in the other translations light up either way. The setting is on the iPhone too.

### Fixed
- Text read from a photo or a screenshot comes out in the right order even when the photo is far aslant; list items keep their own lines, and words from the next column caught at the edge are left out.
- Anthropic's newer Claude models and other providers that refuse part of a request now answer, and *Test connection* no longer fails where the model list cannot be read.
- When the AI model cannot be reached and Apple lacks the language pack, the translation says which pack is missing and where to download it.
- iPhone: a text, picture or copied text from the share menu or the Control Center always shows, closing an open camera, crop frame, flashcard or settings.
- The translation on hover names both halves of a separable verb (*zieht … ab*), figures such as *49.3* are no longer cut to their last digits, and a looked-up word keeps its sentence when you change the language of the original.

## 0.8.0

The license is now AGPL-3.0: a copy built on Triglosa has to stay open, also one offered as a web service. Version 0.7.0 stays under GPL-3.0, versions up to 0.6.0 under MIT.

### New
- iPhone: buttons for the Control Center, the Lock Screen and the Action button open Triglosa, translate what you copied, start a new translation, make a flashcard or translate a photo. Crop a picture before its text is read, also one you share, and read pictures from the Files app.
- Without an AI model, click a word to see what it became in the translations, with Apple's translation of the word beside it where the two differ; hear it, search for it and put it on a flashcard. Mac and iPhone: Apple also writes a flashcard's missing side.
- ⌘← and ⌘→ on the Mac, Alt+← and Alt+→ on Windows step to the previous and the next translation.
- In the first steps' example, click or tap a word of the original to have it explained.

### Changed
- Improving a flashcard with AI adds a few checked notes on how the word is used, where it is said differently, where it comes from or what it is easily confused with, and keeps what you wrote.
- Connecting an AI model: the two ways are now called *OpenRouter* and *Any provider*. If you get stuck, copy a prompt for an AI chatbot you trust that walks you through the steps.
- What a word became, under the pointer, is worked out on your computer alone, and more precisely; no AI model is asked for it any more.
- A click inside a marked term picks the word you clicked. Terms and verbs folded away are only asked for once you open them.
- The first steps ask each time whether Triglosa may count anonymously; the count says only whether the AI model runs locally or online.

### Fixed
- iPhone: a text shared to Triglosa while it was closed arrives on the first try, and is no longer hidden under an open flashcard or the settings.
- Mac: the window no longer stays out of sight after the Mac has slept for a long time.
- A word clicked while the AI model cannot be reached is still answered as far as possible, and the explanation under a looked-up word explains one of the translations shown above it.
- Portuguese and Italian texts are recognized more reliably, and text typed for a new translation is no longer lost when you step back.

## 0.7.0

### New
- Triglosa for the iPhone, in the App Store: copy a text and tap the paste button, take or choose a photo of a text, or share a text or a picture to Triglosa from Safari, Mail, Photos and other apps, also straight onto a flashcard. It asks before the first text goes to an AI model; without one, Apple translates on the iPhone.
- Windows: Triglosa is in the Microsoft Store, which brings its updates. The installer stays for a direct download.
- Text from a screenshot: from the menu or a shortcut of its own, mark a piece of the screen and Triglosa translates the text in it, copies it, or puts it on a flashcard. An image file selected in the Finder or in Explorer, or dropped on the window, is read the same way, and the word and the sentence under the pointer are read off the screen where a program hands over no text. The picture is read on your computer; only the text goes to the AI model. Mac: this needs the permission for screen recording, asked for in the settings.
- The settings help you connect an AI model: Online through OpenRouter (recommended for most), with its steps, or another provider you enter yourself, with a button each for the addresses of LM Studio and Ollama.
- The first steps show an example straight away and name the page of the settings for each step. A box there lets you allow counting anonymously how often Triglosa is used, not ticked at first; you can change it in the settings at any time.
- A reading can get a translation into another language: a symbol in a translation's heading adds a third, and with three a translation's language can be changed there. The choice holds until you quit Triglosa.
- Each language can send its flashcards to an Anki deck of its own.
- Seven further languages can be learned (not optimised): Albanian, Armenian, Esperanto, Filipino, Georgian, Irish and Welsh.

### Changed
- Mac: Triglosa is signed and checked by Apple, so it opens without a warning and without a detour through the system settings.
- The license is now GPL-3.0: a copy built on Triglosa has to stay open too. Versions up to 0.6.0 stay under MIT.
- The settings are split into pages, listed at the left, each setting in a box of its own. *Text from other programs* is now called *Other programs*.
- The preset shortcut is Ctrl+Alt+T on Windows and ⌃⌥T on the Mac. A shortcut you already set stays as it is.

### Fixed
- The sentence under the pointer in a search result in Chrome no longer runs the result's name and address into the sentence.
- The shortcuts for the word and the sentence under the pointer always bring the window up quickly and say what they are doing; where nothing could be read, the window says why instead of staying away.
- Mac: the shortcut shows the window over a program in full screen again, also after another program went into full screen or came out of it.
- The window no longer stays out of sight when the screen it last stood on is gone.
- A looked-up word's translations no longer list a word of another language: "lauter" in Spanish showed German "ehrlich" and "nur" beside "puro".
- An improved flashcard's explanation is written from the word and its meaning alone, and an adjective is no longer made a person: "moreno" stays "moreno", not "el moreno / la morena".
- Mac: after five minutes without use, Apple's translation and text recognition are started again when needed, instead of failing.
- Libraries with known security holes are updated: how secure connections check certificates, and on Windows how an update is unpacked.

## 0.6.0

### New
- A word looked up with a typo is looked up as meant, with "Corrected from …" under it.
- 35 further languages can be learned, among them Polish, Turkish, Greek, Hindi, Chinese, Japanese and Korean. The settings list them as "Not optimised".
- A window with the first steps opens when Triglosa starts, until you tick "Don't show again".
- Anki can sync automatically after every card: a switch in the settings, off by default.
- An improved flashcard names a person or an animal in both forms: "der Lehrer / die Lehrerin", "el/la policía".

### Changed
- Mac: the Force Click is set with a button beside the shortcut for the word or the sentence under the pointer, and can now read the sentence too.

### Fixed
- A word of another of your languages - a Spanish word in an English sentence - is looked up in its own language.
- Mac: Apple's translation also steps in for a language outside Triglosa's eight where the AI model gives no answer.

## 0.5.0

### New
- Two new shortcuts look up the word under the pointer or translate the whole sentence under it, without selecting anything. On the Mac, a Force Click on the trackpad can look up a word, too. Set them up in the settings under "Text from other programs"; on the Mac they need the optional permission explained there.
- A word you look up takes the sentence it stands in along to the AI model, at most 30 words, so the meaning that fits your text comes first. You can switch this off in the settings.
- Looking up one to three words now explains them under the translations where they are hard at your level.
- Read on sentence by sentence: the next sentence of the text you read from can be shown under the original and translated with a click. Switch it on in the settings under "Text from other programs".
- Text to speech: press the loudspeaker to hear a word aloud, with a voice your system already has.
- An AI model on another computer in your own network can be used.
- The settings say how many past translations Triglosa remembers: the last 5, the last 10, or none.

### Changed
- The translation on hover is there as soon as the translations are, and where a word went in the translations is marked at once: a small model that comes with Triglosa works this out on your computer. The download is about 150 MB larger for it.
- Faster and cheaper: a dictionary entry arrives in about half the time, a text's language is mostly recognized on your own computer, and a translation asks the AI model fewer questions.
- The terms and verbs explained fit your language level better, and in a long text they are no longer taken from its first sentences only.

### Fixed
- Texts in Chinese, Japanese, Korean, Thai and other scripts written without spaces are now translated as text and their difficult terms are marked.
- When the AI model is briefly overloaded, Triglosa waits and asks again instead of leaving parts of the translation empty.

## 0.4.3

### New
- A newer version can be installed from the settings with one click, and Triglosa restarts on its own. It is downloaded only when you click.

### Fixed
- A security fix in the part that encrypts the connections to the AI model and to GitHub.

## 0.4.2

### New
- Mac: Triglosa now also runs on Macs with an Intel processor and macOS 26.

### Changed
- A flashcard from the shortcut opens at once. The card fills in when it is known.
- Every new flashcard opens a window of its own, so a card you are still writing stays open.

## 0.4.1

### New
- Ctrl+. (Windows) or Cmd+. (Mac) keeps the window in front, or stops keeping it there, like the pin.

### Changed
- The buttons at the top of the window name their shortcut on hover.
- "Explain more" no longer adds another example sentence under a word that already has one.
- Windows: Triglosa's symbols in the taskbar have the correct size.
- Flashcards are improved by the AI model as soon as they open. The undo button at the top takes it back, and the settings under Flashcards switch it off.

## 0.4.0

### New
- Spanish, French, Italian, Portuguese and Russian can now be your own language, and the interface follows it.
- A text recognised as the wrong language can be put right: click the language above the original and choose another, or type any other language. The translation is made again, and the choice holds until Triglosa quits, also when you edit the text.
- A pin in the translation window keeps it open and in front of all other windows. It replaces the setting that closed the window when clicking elsewhere.
- Choose which search engine is used for looking words up, in the settings under Verbs and terms.

### Fixed
- Insert puts the translation into the program you last clicked into, not back into the one the text came from.
- Windows: starting Triglosa while it is already running opens its window instead of a second copy.
- Windows: the symbol in the notification area shows its name under the pointer.

## 0.3.1

### New
- Two more shortcuts, set in the settings under Shortcuts: one for a new translation and one that makes a flashcard from the selected text.
- Flashcards straight from the menu: from the selected text, or a new blank one.
- The window's automatic height can be switched off in the settings; it then keeps the size you give it.
- Ctrl+Enter (Windows) or Cmd+Enter (Mac) translates what you typed.
- Sections you fold away stay folded for the next translation, until Triglosa quits.
- Windows: Triglosa can also show a button in the taskbar while its window is open.

### Fixed
- Ctrl+C (Windows) or Cmd+C (Mac) now copies a word or passage marked in the translation window.
- Windows: translating selected text from the menu in the notification area now finds the selection.
- Windows: a window snapped to half the screen no longer shifts and shrinks a little when a new translation comes in.

## 0.3.0

- Triglosa now runs on Windows 11 (Intel and AMD). The shortcut there is Win+Shift+E, and an AI model is needed.

### Changed
- The Anki settings say more clearly which note type the deck uses.

### Fixed
- Button labels no longer hang out of a short window.
- Mac: without internet or an AI model, a single word is now translated by Apple's translation instead of not at all.
- Mac: the settings and the flashcard window no longer pull you onto another program's full screen when you switch to them.
- The button for another example sentence stays in place while it works.
- Anki's note types show how many notes in the whole deck use them, not at most 100.
- Mac: the optional permission is named the way System Settings names it on macOS 27, Device Control and Data Access.

## 0.2.0

- The app is now called Triglosa. Settings, the API key and the Accessibility permission have to be set up once more.
- Requires macOS 26 or newer.
- The AI model now translates by default. Apple's translation is optional: very fast and offline, but often imprecise.
- No permission needed any more: copy a text and press the shortcut. The Accessibility permission is optional — with it, selecting is enough, and Insert (formerly Replace) puts a translation wherever you are typing.

### New
- Rest the pointer on a word to see what it is in your language.
- Clicked words and terms show a second translation where one exists, and what kind of word they are.
- Longer explanations end in example sentences; a button adds more.
- Marking a longer passage translates it whole.
- The settings can check for a newer version.

### Changed
- The window starts hidden and is as tall as what it holds.
- Verbs, terms and flashcards share one set of language choices.
- Error messages are short: what happened, then what to do.
- Without an AI model, the window shows the translations and one line on what a model adds, instead of empty sections.

### Fixed
- Texts in languages Triglosa does not offer are no longer taken for one it does.
- Fewer wrong verbs: no more prepositions, or two verbs joined into one.
- The window stays open while Spotlight is in front.

## 0.1.0 — first release

The first version for anyone to try. Apple silicon and macOS 15 or newer.

- Select a text anywhere and press ⌃⌥E: it arrives next to its translations, in two or three panels for eight languages.
- Choose who translates: Apple's translation on your Mac, or your AI model, which is slower and more accurate. The other steps in when the first cannot.
- Difficult terms and verb forms explained and marked in every panel, at the level you set for each language.
- Click any word for its meaning, base form and related words; up to three words get a dictionary entry. Words, verbs and terms can be explained at greater length on request.
- Translations, verbs and terms fold away, and the underlines can be switched off.
- Flashcards you can edit, let the AI model improve, copy, or send to Anki.
- A translation can be written back into the program the text came from.
- Triglosa shows its icon in the menu bar, the Dock or both, and its window closes when you click elsewhere unless you switch that off.
- Works with any OpenAI-compatible AI model, in the cloud or local, with buttons for OpenRouter, LM Studio and Ollama. Without one, the translations still work.
