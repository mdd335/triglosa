# Triglosa

Triglosa is a translation and vocabulary app made for language learners. It is free and open source, with no account and no ads.

Quickly translate text from any app into one or two languages at the same time, get explanations for terms that are hard at your level, turn any word into a flashcard within seconds, and learn your words in Triglosa or save them to Anki with one click.

Powered by an AI model of your choice: from any AI provider with an API, or a local one on your computer.

**Download**

- **Windows:** [Get Triglosa from the Microsoft Store](https://apps.microsoft.com/store/detail/9MZFPHCD9TSM) (recommended), or download the [installer](https://github.com/mdd335/triglosa/releases/latest/download/Triglosa-Windows-Setup.exe) directly.
- **Mac:** Triglosa for [Macs with an M1 chip or newer](https://github.com/mdd335/triglosa/releases/latest/download/Triglosa-Apple-Silicon.dmg) or for [older Macs with an Intel chip](https://github.com/mdd335/triglosa/releases/latest/download/Triglosa-Intel.dmg).
- **iPhone:** [Get Triglosa from the App Store](https://apps.apple.com/app/id6829218889).

How to download and install, step by step: [see below](#installing).

<img src="docs/demo.gif" width="100%" alt="A Spanish text selected in Safari, the shortcut pressed, and Triglosa beside it with the text, its English and German translations, and the verb forms and terms found in it, lighting up in all three as the pointer moves over them">

To see what Triglosa looks like on the iPhone, have a look at its [App Store page](https://apps.apple.com/app/id6829218889).

**What makes Triglosa different from other translation apps**

- **No need to pick languages every time.** Triglosa recognizes the input language on its own and translates into the language(s) relevant for you, according to your settings.
- **Made for your level.** It highlights words that are hard at your level, from A1 to C2.
- **Translation on hover.** Point at any word to see what it became in your language.
- **Click any word** for explanations, base forms, synonyms and example sentences, or to turn it into a flashcard.
- **Your choice of AI model:** any AI provider with an API, or on Windows and Mac a local model so your texts never leave your computer. Without one, Apple's on-device translation is used on Mac and iPhone.

**What makes Triglosa different from other flashcard apps**

- **Create a flashcard from any word within seconds**, in Triglosa or straight from a word you select in any other app. The AI model writes the flashcard for you. Make changes if necessary and save it to your vocabulary in Triglosa or in [Anki](https://apps.ankiweb.net) with one click.
- **Practice sentences.** Besides reviewing your words with a spaced repetition system (FSRS), you can practice them in short stories the AI model writes from them, with detailed feedback on your answers. What you knew there counts toward your reviews.
- **Translating and learning work hand in hand.** When translating a text, see which of the words are already in your vocabulary, and say right there whether you knew them: it counts as a review. Terms you have learned well are no longer highlighted.
- **It knows your whole vocabulary.** When reviewing a word, Triglosa names the other words you keep for the same meaning. It warns you about look-alikes, and for words you keep forgetting it suggests what helps.

Full list of features: [see below](#what-triglosa-does).

**Supported languages**

Learn 50 languages, and translate from any language the AI model knows.

- **Optimized for eight:** English, Spanish, German, Portuguese, Russian, Italian, French, and Arabic. All of them except Arabic can also be your own language, which is the app's language too.
- **42 more with basic support**, among them Chinese, Japanese, Korean, Polish, Turkish, Greek and Hindi. You can learn them and translate into them, but mistakes are more frequent. The more capable the AI model, the better the result.

Is your language missing? [Open an issue](https://github.com/mdd335/triglosa/issues).


## Installing

### Windows

**You need Windows 11 on a PC with an Intel or AMD processor.** Windows 10 probably works, but has not been tested.

1. Open [Triglosa in the Microsoft Store](https://apps.microsoft.com/store/detail/9MZFPHCD9TSM) and click *Install*. The Store also brings every update.
2. Open Triglosa from the Start menu.

If you prefer the [installer](https://github.com/mdd335/triglosa/releases/latest/download/Triglosa-Windows-Setup.exe): open it after downloading. Windows warns the first time, because the installer is not signed. Click *More info*, then *Run anyway*.

### Mac

**You need macOS 26 or newer.**

1. Download Triglosa for [Macs with an M1 chip or newer](https://github.com/mdd335/triglosa/releases/latest/download/Triglosa-Apple-Silicon.dmg) or for [older Macs with an Intel chip](https://github.com/mdd335/triglosa/releases/latest/download/Triglosa-Intel.dmg). Which one you have is shown under  → *About This Mac*.
2. Open it and drag Triglosa into *Applications*.
3. Open Triglosa from *Applications*.

### iPhone

**You need iOS 18 or newer**, and iOS 26 or newer for Apple's translation on the iPhone.

1. Install [Triglosa from the App Store](https://apps.apple.com/app/id6829218889).
2. Open Triglosa and tap the plus + in the bar at the bottom to start a new translation. You can also select text in any app, tap *Share* and choose Triglosa, or [set Triglosa as your default translation app](#how-to-start-a-translation).

## First steps

When you first start Triglosa, it shows you a window with the first steps, made for your system. In short:

1. **Windows and Mac: find Triglosa.** It starts with your computer and keeps running in the notification area at the bottom right on Windows (behind the small arrow ^ next to the clock), or in the menu bar on a Mac. Click the Triglosa icon to open it. Its menu (on Windows with a right click) offers more, like starting a new translation.
2. **Set your languages** in the settings: your own language, which is also the interface language, and one or more you are learning.
3. **Connect an AI model**, [see below](#connecting-an-ai-model).
4. **You are all set!** You can start your first translation.

Optionally:

- **Mac only: the macOS permission.** With it, Triglosa can read selected text without you copying it first and insert translations straight into other programs. It is called *System & App Protection Override* (*Device Control and Data Access* in macOS 27.0 to 27.2, *Accessibility* up to macOS 26), and you can grant it in the Triglosa settings under *Text from other apps*. If you allow only some apps instead of your whole Mac, Triglosa reads selected text in those apps but cannot insert translations.
- **Mac and iPhone: language packs for Apple's on-device translation.** With them, Triglosa falls back to Apple when no AI model is connected or answering. Under *Translations* in the settings you can download the missing ones. Apple's on-device translation is fast, but often imprecise.
- **If you use Anki:** set up the connection in the Triglosa settings under *Anki*.

## Connecting an AI model

> You don't want to read all this, or still have questions after reading? No problem! In the settings under *AI model* → *Help with setup* you'll find a prompt you can paste into the AI chatbot of your choice. It tells the chatbot which system and Triglosa version you are using and asks it to walk you through setup step by step, in your language.

Triglosa's translations and other features come from an AI model: explanations, base forms, examples, related words and more.

Triglosa does not ship an AI model and downloads none. It sends its questions to one you choose, in the cloud or on your own computer. Quality and cost depend on the model. The settings offer two ways: *OpenRouter* and *Any provider*.

### OpenRouter

[OpenRouter](https://openrouter.ai) is an established, external provider, not affiliated with Triglosa. It routes Triglosa's requests to AI models. You create an account there, deposit a few dollars and generate an API key (a long string of characters, similar to a password). Billing is by use. $5 typically lasts many months (see the table below for prices).

Triglosa fills in the address and the recommended model for you. You just paste your API key into the settings. Click *Test connection* to see whether the model answers.

### Any provider

*Any provider* is for:

- All other AI providers with an OpenAI-compatible API, including Groq, Anthropic, Mistral, DeepSeek and OpenAI itself.
- A local model (Windows and Mac): the model runs on your own machine, provided that your computer has enough memory (at least 16 GB, 24 GB is better). A simple way is [LM Studio](https://lmstudio.ai/download): install the latest version and download [Gemma 4 E4B](https://lmstudio.ai/models/google/gemma-4-e4b) or another model. In LM Studio, switch on *Start server* in the *Developer* tab. That costs nothing, no text leaves your machine and no API key is needed. The trade-off: small models answer less precisely, and local models are often slower than cloud models.

Three things go into the settings:

- The *server address* is the provider's or local server's base URL, where Triglosa sends its questions. It almost always ends in `/v1`. Buttons fill it in for OpenAI, Google Gemini, Mistral and Anthropic, and for LM Studio and Ollama.
- The *model* is the provider's name for the model, for example `google/gemma-4-e4b`. At OpenAI, Google Gemini, Mistral and Anthropic it must be named; elsewhere, if left empty, Triglosa takes the first model offered at that address.
- The *API key* is needed for an AI provider, not for a local model.

Click *Test connection* to see whether the model answers.

### Which model should I choose?

What suits this app is a fast model whose thinking can be switched off: typically a "flash" or "mini" model in the cloud, or locally the largest model your computer runs quickly. The app asks every model not to think, except for a few questions that gain from it, such as a practice story or a flashcard's notes. Under *Thinking* in the settings, *Thorough* lets it think about verb forms and in dictionary mode too, which is more accurate, but slower and more expensive. For a model that cannot be kept from thinking, choose *Up to the model* (its answers may then take longer and cost more).

**These models were measured**

> TL;DR: Out of the measured models...
> - DeepSeek V4.1 Flash and GPT-6 Luna offer the best balance of quality, speed and cost.
> - GPT-6.1 Terra offers the best quality.
> - Gemma 4 E4B (run locally) and Apple's on-device translation are free alternatives, with noticeably more mistakes.

| Model | Runs on | Quality: translations | Translation appears after around | 100 translations cost around | Quality: explanations and learning | Flashcard appears after around | 100 flashcards cost around | Answer with thinking after around | 100 answers with thinking cost around |
|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.1-terra` | OpenRouter | 100 % | 2.5 s | $0.60 | 99 % | 2.9 s | $0.23 | 3 s | $0.10 |
| `deepseek/deepseek-v4.1-flash-1017` | OpenRouter | 99 % | 1.6 s | $0.06 | 94 % | 2.0 s | $0.02 | 6 s | $0.05 |
| `deepseek/deepseek-v4-pro-0813` | OpenRouter | 98 % | 0.9 s | $0.45 | 94 % | 1.5 s | $0.18 | 4 s | $0.32 |
| `openai/gpt-6-luna` | OpenRouter | 98 % | 2.3 s | $0.06 | 93 % | 3.5 s | $0.02 | 5 s | $0.01 |
| `google/gemma-4-26b-a4b-it` | OpenRouter | 99 % | 1.0 s | $0.05 | 87 % | 1.4 s | $0.02 | 73 s | $0.30 |
| `gemini-3.5-flash-lite` | Google's Gemini API | 96 % | 1.2 s | $0.18 | 89 % | 1.1 s | $0.07 | 2 s | $0.16 |
| `anthropic/claude-haiku-5.5` | OpenRouter | 95 % | 1.5 s | $0.09 | 85 % | 2.0 s | $0.04 | 2 s | $0.02 |
| `google/gemma-4-e4b` (MLX, 6-bit) | LM Studio on an M2 MacBook Pro | 95 % | 3.8 s | $0 | 84 % | 3.1 s | $0 | 19 s | $0 |
| `qwen/qwen3.5-9b` (MLX, 4-bit) | LM Studio on an M2 MacBook Pro | 78 % | 8.6 s | $0 | 53 % | 5.9 s | $0 | 3 min | $0 |
| Apple's on-device translation, without an AI model | The device | 71 % | 0.6 s | $0 | – | – | – | – | – |

All measurements were made in December 2026, with texts and readers of different languages. Models on OpenRouter were run with default routing, through [ZDR](https://openrouter.ai/docs/guides/features/zdr) providers only. Triglosa is not affiliated with any of these providers or programs; their own terms and prices apply.

All numbers were measured with *Thinking* set to *Fast*, the default.

Quality is the share of single answers in which a learner finds nothing false or misleading. Small flaws that leave the answer right, such as stiff wording, a missing article or a repeated meaning, are not counted.

Translation time and cost are an even mix of looking up a word or short phrase (dictionary mode) and translating a text of about 20 words into two languages. The time runs until the translations appear; terms and verb forms follow afterward. The cost includes terms and verb forms, plus one clicked word. A flashcard's time runs until it appears with its word and meanings; examples follow afterward. Its cost includes examples.

Gemma 4 26B thinks at length where the app lets a model think, often a minute or more. Qwen 3.5 9B thinks without end where the app lets it, so each such answer waits three minutes before the app asks again without thinking. Apple's on-device translation often translates idioms and slang word for word, and in dictionary mode gives only one word per language, sometimes a wrong one.

## What Triglosa does

### How to start a translation

There are several ways to quickly start a translation. You can find the ones that suit you best.

**Windows and Mac**
- **Select text in any app and press the shortcut** to translate it: Ctrl+Alt+T (Windows) or ⌃⌥T (Mac). You can change the shortcut in the settings. (On a Mac this needs the optional permission from [First steps](#first-steps).)
- **Start a new translation to type or paste a text** by clicking *New translation* in Triglosa's window or in the menu of the Triglosa icon. You can also set a shortcut for it.
- **Translate text from a screenshot.** Choose *Translate text from a screenshot* in the menu of the Triglosa icon, or set a shortcut for it, and draw a frame around any text on the screen.
- **Translate text from a picture file.** Select it and press the shortcut, or drop it on the pinned translation window.

**iPhone**
- **Tap the +** next to the translation symbol to start a new translation by typing text or adding a photo from your camera, library or files.
- **Tap and hold the +** to directly translate from your clipboard.
- **Make Triglosa your iPhone's default translation app** (iOS 18.4 or newer): choose it in the iPhone's settings under *Apps* → *Triglosa* → *Default Translation App*. Tapping *Translate* on text you select in any app then opens Triglosa's translation right over it.
- **Share text or a picture from any app** to Triglosa. In the share menu, under *Show More*, you can add Triglosa's actions to your favorites.
- **Add Triglosa's buttons** to your Control Center or lock screen.

### Translation mode

Given four words or more, Triglosa opens in translation mode.

- **Translations side by side**, in the languages configured in the settings, next to the original.
- **Point at a word** in a foreign language to see what it became in your language. The matching words light up in every translation. (On the iPhone, tap the word.)
- **Words and verb forms that are difficult at your level** are listed below the translations and highlighted in all of them. Words you already know can be hidden there with one click.
- **Click any word** for its meaning, dictionary form and related words. A longer explanation, example sentences or a web search are one click away. (On the iPhone, tap the word or sweep a finger across several and then tap *Look up selection*.)
- **Insert a translation** straight into the app you came from, replacing the text you selected there. (On a Mac this needs the optional permission from [First steps](#first-steps); on the iPhone, it works only in the translation that opens over another app when Triglosa is your *Default Translation App*.)
- **Go back to your last five translations.** They are kept until you quit Triglosa. You can change this in the settings.
- **Change a translation's language, or add a third one.** This stays until you quit Triglosa, as do folded sections.
- **Windows and Mac: read on sentence by sentence.** If the program you translate from allows it, the next sentence of the text is previewed under the original. Click it to translate it. (On a Mac this needs the optional permission from [First steps](#first-steps).)

<img src="docs/demo.gif" width="100%" alt="A Spanish text selected in Safari, the shortcut pressed, and Triglosa beside it with the text, its English and German translations, and the verb forms and terms found in it, lighting up in all three as the pointer moves over them">

### Dictionary mode

Given three words or fewer, Triglosa opens in dictionary mode.

- **Up to three translations** per language, with short notes on how their use differs.
- **Windows and Mac: the meaning that fits your text comes first.** If the program you translate from allows it, the sentence around the selected word(s) goes along to the AI model and is used for context. (On a Mac this needs the optional permission from [First steps](#first-steps).)
- **An explanation below the translations**, if the word or the expression it belongs to is hard at your level.
- **Typos are corrected:** a misspelled word is looked up as meant, and one click looks it up as typed.
- **Hear a word** spoken aloud with the loudspeaker button. This is also possible everywhere else in the app. (On Windows, add a voice for each language you learn under *Settings* → *Time & language* → *Speech*.)

<img src="docs/screenshot-dictionary-mode.png" width="100%" alt="One Spanish word selected in a text and looked up in Triglosa's dictionary mode, with its meanings in English and German and an explanation below them">

### Creating flashcards

Triglosa lets you create flashcards within seconds: from any word within Triglosa with the click of a button, or straight from text you select in any other app (set a shortcut for this on Windows and Mac or use the share menu on the iPhone).

- **Triglosa writes the flashcard for you:** the word in its dictionary form, its meanings and example sentences. A further meaning, notes on how to use the word or a suggestion for a memory hook are just one click away.
- **Edit the flashcard yourself** if necessary.
- **Save it to your vocabulary** to learn it in Triglosa.
- **Or send it straight to [Anki](https://apps.ankiweb.net).** You can choose a separate deck for each language. Switch this on in the settings. It requires the [AnkiConnect](https://ankiweb.net/shared/info/2055492159) add-on on a computer or [AnkiMobile](https://apps.apple.com/app/id373493387) on the iPhone.

<img src="docs/demo-flashcard.gif" width="100%" alt="An expression selected in a Spanish text, the flashcard shortcut pressed, and a flashcard written for it beside the text with its meaning, the sentence it came from and an example; a further example is added and the flashcard is saved to Anki">

### Vocabulary

Your vocabulary lists every word you saved, with how well you know it.

- **Open a word** to edit it, add notes, see your last answers, or choose how it is learned.
- **Track your learning habits:** *Learning days* shows on which of the last 30 days you learned and how your answers went week by week or month by month.
- **Watch your vocabulary grow:** a bar next to each word shows you how well you know it, in five levels from gray (*New*) to dark green (*Holds about half a year or more*). A chart per language shows how your vocabulary has grown over time (it appears once you have reviewed at least five words in that language).
- **Export and import** your vocabulary with your progress, on the iPhone through the share menu and the *Files* app. To bring your flashcards over from another app such as Anki, or to move them there, the settings offer prompts that let an AI chatbot convert them to the right format; another one has a chatbot put together new words on a topic of your choice.

<img src="docs/demo-vocabulary.gif" width="560" alt="Triglosa's vocabulary with Spanish and German apart: the calendar of learning days opened, swept week by week and closed, then the chart of how well the Spanish words are known, growing over half a year, alike">

### Reviewing your words

- **Reviews just before you would forget.** Triglosa uses a spaced repetition scheduler (FSRS, also used by Anki). It quizzes you on the words you are learning at growing intervals, each time roughly when you would otherwise forget the word. You can set the maximum number of new words and reviews per day for each language; if more reviews are ready than fit, the words you most likely still know come first.
- **One direction first.** New words are asked from the language you learn; the other direction joins once you knew a word on two days in a row.
- **Fewer cues now and then.** Every second time you are asked for a word with several meanings, one of them is hidden, so you recall the word from fewer cues. Click or tap it if you need it.
- **Never miss a review:** the Triglosa icon in the notification area or menu bar (Windows and Mac) or on the Home Screen (iPhone) shows when words are ready, and the iPhone can remind you once a day.

Because translating and learning live in one app, every text you translate can double as practice: you can answer for your words right in the translation window, and each answer counts as a review.

- **Answer while translating:** the vocabulary button on a word you are learning shows where it stands and lets you say whether you knew it.
- **Recall while translating:** switched on in the learning settings, a word that is due, or soon will be, is blurred now and then. Click or tap it, then say whether you knew it.

<img src="docs/screenshot-reviewing.png" width="560" alt="A Spanish word being reviewed: el barrio, its meanings neighborhood and district shown, and the three answers Didn't know, Knew it with effort and Knew it">

### Practice sentences

If you don't like reviewing your words the classic way, you can practice whole sentences.

- **The AI model writes a short story from your words.** Words ready for review today are used first. Optionally, give the story a topic or a grammar point you would like to practice.
- **You translate the story** sentence by sentence. Click on a word to show its first letter as a hint.
- **Triglosa automatically recognizes whether you knew each word.** Change this manually if necessary. Optionally, you can get detailed feedback on your translation.
- **Click any word** in a sentence for its meaning, dictionary form and related words, or to add it to your vocabulary.
- **Integrated into the reviewing system:** how well you knew each word counts toward your reviews.

<img src="docs/demo-practice.gif" width="560" alt="Practice sentences: a story begins with an English sentence, its first letter shown for one word, the Spanish translation typed with a mistake, the solution and feedback explaining the mistake, the answers for both words, and matching words lighting up in both languages">

### Syncing between your devices

If you switch on *Sync* in the settings, your vocabulary with your progress, your languages and levels and your learning settings stay the same on your devices:

- **Mac and iPhone** sync through iCloud Drive.
- **Windows and Mac** sync through a folder that Dropbox, OneDrive, Google Drive or a similar service keeps the same on your computers. A Mac syncing this way does not sync with an iPhone.
- **Windows and iPhone** cannot sync with each other yet.

### More features

- **Light or dark** theme, or following your system.
- **See where each translation came from.** The question mark in the translation window shows what the AI model, Apple and Triglosa itself each did, and on Windows and Mac which words are hidden because of your vocabulary.
- **Windows and Mac: keep the translation window on top**, so it stays beside the text you are reading.
- **Windows and Mac: let other programs or your own scripts send text to Triglosa.** Opening the link `triglosa://read?text=…` with URL-encoded text translates it in the Triglosa window. `context=…` can add the surrounding text, such as the whole sentence, and `source=…` names the sending program in Triglosa's diagnostics. Since any website can open such a link, Triglosa only shows the translation: nothing is inserted or saved, at most 5,000 characters are read, and a link that comes within two seconds of the previous one is ignored.

## How Triglosa works

Triglosa shares the work between small models that come with the app, your system's own tools, and the AI model you connect. Your texts leave your device only to go to the AI model.

| Task | Windows | Mac and iPhone |
|---|---|---|
| Recognizing the language | Triglosa, sometimes with the help of the AI model | Triglosa, sometimes with the help of Apple or the AI model |
| Translating | AI model | Your choice: AI model or Apple's translation; if one fails, the other steps in |
| Matching words between the original and the translations (hover and highlights) | Triglosa | Triglosa |
| Finding, translating and explaining words; writing example sentences | AI model | AI model |
| Recognizing text in pictures | Triglosa | Apple |
| Writing flashcards | AI model | AI model |
| Correcting a typo in a looked-up word | Your system's spelling checker notices it, the AI model corrects it | Your system's spelling checker notices it, the AI model corrects it |
| Reading aloud | Your system's voices | Your system's voices |
| Planning your reviews | Triglosa | Triglosa |
| Writing practice stories and feedback | AI model | AI model |
| Syncing | A folder you choose, kept the same by a service such as Dropbox | iCloud Drive, or on a Mac a folder you choose |

The AI model is asked not to think for almost everything, so answers come quickly. It thinks only where care matters more than speed: a longer explanation, a further meaning or notes on a flashcard, a practice story and the feedback on your translation in *Practice sentences*.

What happens behind the scenes, step by step, with every question Triglosa asks the AI model: during a translation in [behind-a-translation.md](docs/behind-a-translation.md), and for flashcards, the vocabulary, reviews and practice sentences in [behind-the-learning.md](docs/behind-the-learning.md).

## Privacy

Triglosa sends your texts to the AI model you connect, and nowhere else. Your translations are kept in memory, not written to any file. Your vocabulary is saved on your device and, if you switch on *Sync*, in your iCloud Drive or the folder you chose; Triglosa runs no server for it.

On Windows and Mac, a looked-up word (dictionary mode) takes along the sentence it stands in, at most 30 words, even though you did not select that sentence. If you create a flashcard from selected text, the sentence goes on the flashcard too, and is translated for it. Switch off *Send the sentence along* in the settings under *Text from other apps* if you do not want that.

Of a screenshot or picture, only the recognized text is sent to the AI model, never the picture.

The full privacy policy: [PRIVACY.md](PRIVACY.md).

If you use a cloud model from OpenRouter, you can limit your account to providers with [Zero Data Retention](https://openrouter.ai/docs/guides/features/zdr) in the [OpenRouter settings](https://openrouter.ai/settings/privacy). This works with most models.

## If you encounter a problem or have an idea

A newer version may already fix it. The stores install updates on their own; otherwise, *Check for updates* in the settings under *About Triglosa* finds one and installs it with one click.

If not, please [open an issue](https://github.com/mdd335/triglosa/issues) or write to [triglosa@posteo.de](mailto:triglosa@posteo.de), and paste what *Copy diagnostics*, in the same place, puts on the clipboard: version, system, languages, AI model, recent errors and the app's last steps, none of your texts. Note that many surprises may come from the model rather than from the app.

## Uninstalling

**Windows:** quit Triglosa from its icon in the notification area and uninstall it under *Settings* → *Apps*. To remove every trace, also delete the folder `%APPDATA%\de.mdd335.triglosa` and the entries starting with `Triglosa/` in the *Credential Manager*. If you used *Sync*, also delete Triglosa's files in the folder you chose.

**Mac:** quit Triglosa from its menu bar icon and move it to the *Trash*. To remove every trace, also delete the folder `~/Library/Application Support/de.mdd335.triglosa`, the keychain entries named `Triglosa` (in *Keychain Access*), and Triglosa's entry under *System Settings* → *Privacy & Security* → *System & App Protection Override* (*Device Control and Data Access* in macOS 27.0 to 27.2, *Accessibility* up to macOS 26). If you used *Sync*, also delete the folder *Triglosa* in iCloud Drive, or Triglosa's files in the folder you chose.

**iPhone:** delete the app. If you used *Sync*, also delete the folder *Triglosa* in iCloud Drive (in the *Files* app).

## Source code and license

Triglosa is licensed under AGPL-3.0; version 0.7.0 stays under GPL-3.0, versions up to 0.6.0 under MIT. How to build it yourself, and the licenses of the models it includes: [CONTRIBUTING.md](CONTRIBUTING.md).
