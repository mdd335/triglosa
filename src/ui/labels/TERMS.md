# The interface's words, in every language

One thing has one name in each interface language, in the labels here,
the iPhone's own strings (`src-tauri/ios/*/<lang>.lproj`) and the store entries.
Read this before writing or changing any text a reader sees, in any
language — a change to a term changes it in all seven, and here.
`tests/unit/terms.test.js` holds the table at the end against every file.

## The names

| Thing | en | de | fr | it | es | pt | ru |
|---|---|---|---|---|---|---|---|
| a flashcard before it is filed | flashcard | Lernkarte | fiche | flashcard | tarjeta | flashcard | карточка |
| a flashcard once filed | word | Vokabel | mot | parola | palabra | palavra | слово |
| the list of them | vocabulary | Vokabular | vocabulaire | vocabolario | vocabulario | vocabulário | словарь |
| the learning area | Learning | Lernen | Apprendre | Imparare | Aprender | Aprender | Учить |
| the settings' group on it | Learning | Lernen | Apprentissage | Apprendimento | Aprendizaje | Aprendizagem | Обучение |
| asking a word (the act, the button) | review | Abfrage, *Abfragen* | révision, *Réviser* | ripasso, *Ripassa* | repaso, *Repasar* | revisão, *Revisar* | повторение, *Повторить* |
| the count of known words beside *New* | Review | Wiederholen | À revoir | Da ripassare | Repasar | Revisar | Повторить |
| a word whose time has come | ready | bereit | prêt | pronta | lista | pronta | готовое |
| the three answers | Didn't know · Knew it with effort · Knew it | Nicht gewusst · Mit Mühe gewusst · Gewusst | Je ne savais pas · Su avec effort · Su | Non lo sapevo · Lo sapevo a fatica · Lo sapevo | No lo sabía · Lo sabía con esfuerzo · Lo sabía | Não sabia · Sabia com esforço · Sabia | Не знаю · Знаю с трудом · Знаю |
| practice sentences | Practice sentences | Sätze üben | Pratiquer des phrases | Esercitarsi con le frasi | Practicar frases | Praticar frases | Учить предложения |
| how far a word has come | level | Stand (in *Stufen*) | niveau | livello | nivel | nível | уровень |
| the reader's level in a language | level | Niveau | niveau | livello | nivel | nível | уровень |
| a word's dictionary form | base form | Grundform | forme de base | forma base | forma base | forma base | начальная форма |
| what a word means | meaning | Bedeutung | sens | significato | significado | significado | значение |
| taking a word off the list's view | hide | ausblenden | masquer | nascondere | ocultar | ocultar | скрыть |
| the settings | settings | Einstellungen | réglages | impostazioni | ajustes | ajustes | настройки |
| the model | AI model | KI-Modell | modèle d’IA | modello di IA | modelo de IA | modelo de IA | ИИ-модель |
| whether it thinks before it answers | Thinking: Fast · Thorough · Up to the model | Nachdenken: Schnell · Gründlich · Modell entscheidet | Réflexion : Rapide · Approfondie · Au choix du modèle | Ragionamento: Veloce · Approfondito · Decide il modello | Razonamiento: Rápido · A fondo · Decide el modelo | Raciocínio: Rápido · Aprofundado · O modelo decide | Обдумывание: Быстро · Тщательно · Решает модель |
| looking up one to three words | dictionary mode | Wörterbuchmodus | mode dictionnaire | modalità dizionario | modo diccionario | modo dicionário | словарный режим |
| its key | API key | API-Schlüssel | clé d’API | chiave API | clave de API | chave de API | API-ключ |
| Apple's translation's download | language pack | Sprachpaket | pack de langue | pacchetto lingua | paquete de idioma | pacote de idioma | языковой пакет |
| words imported together under one name | import | Import | import | importazione | importación | importação | импорт |
| the keyboard shortcut | shortcut | Tastenkürzel | raccourci | scorciatoia | atajo | atalho | сочетание клавиш |
| syncing | sync | synchronisieren | synchroniser | sincronizzare | sincronizar | sincronizar | синхронизировать |
| the opening tour | first steps | Erste Schritte | premiers pas | primi passi | primeros pasos | primeiros passos | первые шаги |
| Anki's own (only for Anki) | card, deck, note type | Karte, Stapel, Notiztyp | carte, paquet, type de note | flashcard, mazzo, tipo di nota | tarjeta, mazo, tipo de nota | cartão, baralho, tipo de nota | карточка, колода, тип записи |
| the app's icon in the menu bar or notification area | Triglosa icon | Triglosa-Symbol | icône de Triglosa | icona di Triglosa | icono de Triglosa | ícone do Triglosa | значок Triglosa |
| the app's own icon (Dock, taskbar, Home Screen) | app icon | App-Symbol | icône de l’app | icona dell’app | icono de la app | ícone da app | значок приложения |
| the app itself | app | App | app | app | app | app (*o app*) | приложение |
| what is done in the translation window (never "reading", author 2026-12-21) | translate, translation | übersetzen, Übersetzung | traduire, traduction | tradurre, traduzione | traducir, traducción | traduzir, tradução | переводить, перевод |

In Russian the app's name is neuter, as *приложение* is: "его код", "в нём".
The reader is never given a gender, in any language: no past tense,
adjective or "сам" that says *he* ("ты учился", "no estabas seguro") — the
sentence is turned ("были занятия", "dudabas").

Portuguese is Brazil's (author 2026-12-21): the system's own names from
macOS's `pt_BR` tables, the reader addressed with *você*, Brazil's informal
address. A name quoted from macOS keeps Apple's words, also where they
address the reader otherwise (fr: « Contrôler l’ensemble de votre Mac et
toutes les apps »). Spanish is Spain's. The reader is addressed informally in every
language (du, you, tu, tu, tú, você, ты; author 2026-12-17).

## Never

The test reads this table: in the language's labels and iPhone strings,
comments aside, the pattern (a JavaScript regular expression, whole
words, case ignored) must not occur.

| Language | Never | Instead |
|---|---|---|
| de | `Karteikarten?` | Lernkarte |
| de | `fällig\w*` | bereit |
| de | `Wiederholung(en)?` | Abfrage |
| de | `Flashcards?` | Lernkarte |
| de | `Buch-?Symbol` | Triglosa-Symbol |
| en | `book (symbol\|icon)` | Triglosa icon |
| en | `(are\|is\|words\|cards) due` | ready |
| fr | `flashcards?` | fiche |
| fr | `à revoir aujourd’hui\|mots à revoir` | prêts |
| fr | `symbole, un livre\|(icône\|symbole) (du\|en forme de) livre` | icône de Triglosa |
| it | `simbolo, un libro\|(icona\|simbolo) (del\|a forma di) libro` | icona di Triglosa |
| it | `schede?` | flashcard |
| it | `parole da ripassare\|niente da ripassare` | pronte |
| es | `símbolo, un libro\|(icono\|símbolo) del libro` | icono de Triglosa |
| es | `flashcards?` | tarjeta |
| es | `computadoras?\|celular(es)?\|ustedes` | Spain's words |
| pt | `símbolo dele, um livro\|(ícone\|símbolo) d[eo] livro` | ícone do Triglosa |
| pt | `tu\|teu\|tua\|teus\|tuas\|contigo\|podes\|tens\|queres\|conheces\|sabes\|estás\|estavas\|estiveres\|fores\|escolheste\|configuraste\|tocas\|clicas` | você, seu: Escolha, Toque, o seu … |
| pt | `ecrãs?` | tela |
| pt | `ficheiros?` | arquivo |
| pt | `descarregar\|descarregad[oa]s?` | baixar |
| pt | `definições` | ajustes |
| pt | `telemóve(l\|is)\|câmara\|utilizador(es)?\|rato\|fotografias?\|partilhar` | celular, câmera, usuário, mouse, foto, compartilhar |
| pt | `(a\|da\|na\|uma\|esta\|cada) app(?! Store)\|(as\|das\|nas\|outras\|algumas) apps` | o app, os apps |
| pt | `corre mal\|correu mal` | dá errado, deu errado |
| pt | `até ao` | até o |
| pt | `(está\|estou\|estão\|estar) a \p{L}+r` | está aprendendo |
| pt | `fornecedor(es)?\|ligação` | provedor, conexão |
| ru | `слов\w* к повторению\|К повторению:` | готовые |
| ru | `значок, книгу\|знач\w* книги` | значок Triglosa |
| ru | `набор\w*` | импорт |
| ru | `флешкарт\w*` | карточка |
| ru | `ты ([а-яё]+ ){0,3}(сам\|уверен\|готов\|должен\|согласен\|знаком\|рад\|прав\|[а-яё]+[аеиыоуя]л(ся)?(\(а\))?)\|[а-яё]+л(ся)? ли ты` | no gender for the reader: turn the sentence |
| ru | `Triglosa и её\|экспортировал Triglosa` | neuter: его; экспортированный из Triglosa |
| es | `(estás\|estabas\|estarás\|estés\|eres\|eras\|serás\|seas\|te (has\|habías) quedado)( (no\|ya\|muy\|más\|bien\|aún\|todavía))* (?!\p{L}+ndo(?!\p{L}))\p{L}{2,}[oa]` | no gender for the reader: dudabas |
| es | `usted\|(haga\|pulse\|seleccione\|compruebe\|introduzca\|elija\|copie\|inténtelo\|permita\|vuelva)` | tú: haz, pulsa, elige … |
| it | `(sei\|eri\|sarai)( (non\|già\|più\|molto\|ben\|ancora\|stat[oa]))* (?!\p{L}+ndo(?!\p{L}))\p{L}{2,}[oa]` | no gender for the reader: avevi un dubbio |
| it | `(clicchi\|scelga\|inserisca\|verifichi\|riprovi\|selezioni\|prema)` | tu: scegli, inserisci, verifica … |
| fr | `(tu (n’)?(es\|étais\|seras\|serais\|sois)\|tu (ne )?t’(es\|étais)\|sois)( (pas\|plus\|déjà\|encore\|bien\|très\|toujours))* (?!(pas\|plus\|déjà\|encore\|bien\|très\|toujours\|en\|à\|sur\|dans\|hors)(?!\p{L}))\p{L}+` | no gender for the reader: tu hésitais |
| fr | `et sûre? (et\|de toi)` | no gender for the reader |
| fr | `(?<!rendez-)vous\|votre(?! Mac et toutes les apps)\|vos\|(?!(assez\|chez\|rendez)(?!\p{L}))\p{L}+ez` | tu: choisis, ouvre … |
| pt | `você( (não\|já\|ainda\|mais))* (está\|estava\|estará\|esteja\|estiver\|é\|era\|será\|seja\|for\|ficou\|fica)( (não\|já\|mais\|muito\|bem\|ainda))* (?!(uma?\|umas\|uns)(?!\p{L}))(?!\p{L}+ndo(?!\p{L}))\p{L}{2,}[oa]` | no gender for the reader: você tinha dúvidas |
| ru | `вы\|вас\|вам\|вами\|ваш\p{L}*\|(?!сайте(?!\p{L}))\p{L}+(йте\|ьте\|ите)(сь)?` | ты: выбери, открой … |
| de | `(bitte \|dann )\p{L}+en sie` | du: öffne, wähle … |
| de | `beim Lesen` | beim Übersetzen |
| en | `while reading` | while translating |
