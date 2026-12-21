/* The vocabulary's way out and in, on the settings' vocabulary page: the
   export — on a computer into the Downloads folder, on the phone through
   the share sheet —, whole or one language's (under a row of the
   languages the vocabulary holds), the import with what it would do shown before
   anything is saved, the two instructions for a chatbot that turns
   another app's cards into the file and back, and the one that has a
   chatbot write a word pack (src/exchange.js). */

import { exportName, exportInstructions, exportedVocabulary, importInstructions, importPlan, packInstructions } from "../exchange.js";
import { createSchedule } from "../schedule.js";
import { createMemoryStore, chosenFileText, exportFile } from "../platform/memory.js";
import { loadSettings } from "../platform/store.js";
import { learnRules } from "../settings.js";
import { packName } from "../memory.js";
import { copyText } from "../platform/env.js";
import { languageLabel } from "../languages/index.js";
import { buttonRow, choiceRow, element, field, reportOn, sayAtFoot, select } from "./elements.js";

/* A failing step said in the app's own words: the system's text ("Access is
   denied. (os error 5)") is English, unwrapped and no help. */
const saying = (word) => (work) => work().catch(() => { throw new Error(word); });

/* The files and the memory, as the app has them; a test hands its own. */
export function exchangeOnDisk() {
  const store = createMemoryStore();
  let schedule = null;
  const replay = async () => (schedule ||= await createSchedule()).replayed;
  /* The way each language is asked, for the words ready today. */
  const rules = async () => {
    const settings = await loadSettings();
    return (language) => learnRules(settings, language);
  };
  return {
    /* False where the phone's share sheet was closed with nothing done. */
    save: async (language = "") => exportFile(exportName(language), JSON.stringify(exportedVocabulary(await store.load(), { language }))),
    choose: chosenFileText,
    plan: async (text, existing) => importPlan(await store.load(), text, { replay: await replay(), rulesOf: await rules(), existing }),
    /* Planned again on the memory as it stands when it is written: a
       window may have answered a card since the plan was shown. */
    apply: async (text, pack, existing) => {
      const replayed = await replay();
      await store.change((memory) => importPlan(memory, text, { replay: replayed, pack, existing })?.memory || memory, { merging: true });
    },
  };
}

/* The file chosen, what reading it in would do and the word pack's name
   as the reader left it, while this window stands: a redraw keeps it in
   view until it is taken or put aside. */
let chosen = null;

/* A dialog is open or its file is being planned: Choose file waits. */
let choosing = false;

/* The language whose export is shown, while this window stands. */
let exportShown = "";

/* The words of a list, the first few named and the rest counted. */
const SHOWN = 8;
const named = (entries, text) => {
  const words = entries.slice(0, SHOWN).map((entry) => entry.word).join(", ");
  return entries.length > SHOWN ? text.importMore(words, entries.length - SHOWN) : words;
};

/* What a chosen file would do, with the buttons that take it or put it
   aside — or why it cannot be read. */
function planBox({ text, exchange }, redraw) {
  const box = element("div", "import-plan");
  if (!chosen.plan) {
    box.append(element("p", "hint failed", text.importUnreadable));
    return box;
  }
  const { added, learned = [], fresh = added, kept = [], ready = 0, joined, same, skipped, twice, existing = [], existingAnswered = 0, held = [] } = chosen.plan;
  const line = (words, entries) => {
    if (!entries?.length) return element("p", "hint", words);
    const node = element("p", "hint");
    node.append(element("b", null, words), ` ${named(entries, text)}`);
    return node;
  };
  /* Words that bring their answers apart from those never learned: "new"
     for a year of reviews read as all of it lost. */
  if (learned.length) box.append(line(text.importLearned(learned.length, ready), learned));
  if (fresh.length) box.append(line(text.importFresh(fresh.length), fresh));
  /* Words kept are not asked: said apart, so a reader who chose to keep a
     course's first lessons sees they will not all be asked. */
  if (kept.length) box.append(line(text.importKept(kept.length), kept));
  /* The words the reader has already: theirs kept, the file's taken, or
     left out — the reader's choice (author 2026-12-18), planned anew. */
  const ownWay = chosen.existing || "mine";
  if (twice) box.append(line(text.importTwice(twice)));
  if (skipped) box.append(line(text.importSkipped(skipped)));
  /* Under a heading of its own, as the import's name: the choice is about
     these words alone (author 2026-12-18), a menu as other settings are,
     each way said in a line of its own. */
  if (existing.length) {
    const ways = [
      { value: "mine", label: text.importExistingMine },
      { value: "file", label: text.importExistingFile },
      { value: "skip", label: text.importExistingSkip },
    ];
    const way = select(ways, ownWay);
    way.className = "import-existing";
    way.addEventListener("change", async () => {
      chosen.existing = way.value;
      chosen.plan = await exchange.plan(chosen.text, way.value).catch(() => null);
      redraw();
    });
    const owned = field({ label: text.importExistingChoice, control: way });
    owned.append(line(text.importExisting(existing.length), existing));
    const told = element("ul", "import-ways hint");
    /* Each way's name as the menu has it, then what it does. */
    told.append(...text.importExistingWays.map((one) => {
      const item = element("li");
      const at = one.indexOf(":");
      item.append(element("b", null, one.slice(0, at + 1)), one.slice(at + 1));
      return item;
    }));
    owned.append(told, element("p", "hint", text.importExistingAnswers(existingAnswered)));
    box.append(owned);
  }
  /* Said by the choice where there is one: for a word only hidden the
     file brings its wording, not answers (tried in the Mac VM). */
  if (!existing.length && joined.length) box.append(line(text.importJoined(joined.length), joined));
  if (!existing.length && same) box.append(line(text.importSame(same)));
  if (!added.length && !joined.length) {
    box.append(element("p", "hint", text.importNothing));
    return box;
  }
  /* The words new here go into a word pack named as the file names it,
     or as the reader wrote it; none where the field is empty. */
  const packChosen = () => chosen.pack ?? chosen.plan.pack;
  if (added.length) {
    const name = element("input", "import-pack");
    name.type = "text";
    name.value = packChosen();
    name.spellcheck = false;
    name.setAttribute("aria-label", text.importPack);
    /* A name already given: its words join that import, said under the
       field while it stands (author 2026-12-18). */
    const heldNote = element("p", "hint");
    const sayHeld = () => {
      const given = packName(name.value);
      heldNote.textContent = held.includes(given) ? text.importPackHeld(given) : "";
      heldNote.hidden = !heldNote.textContent;
    };
    name.addEventListener("input", () => {
      chosen.pack = name.value;
      sayHeld();
    });
    sayHeld();
    const naming = field({ label: text.importPack, hint: text.importPackHint, control: name });
    naming.append(heldNote);
    box.append(naming);
  }
  const take = element("button", null, text.importTake);
  take.addEventListener("click", () => reportOn(take, () => saying(text.importFailed)(async () => {
    await exchange.apply(chosen.text, packChosen(), ownWay);
    chosen = null;
    redraw();
    /* The plan, with its button, is gone: what it did stands at the foot. */
    sayAtFoot(text.importSaid(added.length + joined.length), { symbol: "done", stays: true });
  }), text.importTaken));
  const aside = element("button", null, text.importAside);
  aside.addEventListener("click", () => {
    chosen = null;
    redraw();
  });
  box.append(buttonRow([aside, take]));
  return box;
}

/* The fields of the vocabulary page: export, import, the instructions,
   then one language's export under a row of the languages the vocabulary
   holds (`languages`, in the order of the learning rules' row). */
export function exchangeFields(args) {
  const { text, reader, exchange, phone = false, languages = [], learning = [] } = args;
  const holder = element("div", "vocabulary-exchange");
  const redraw = () => holder.replaceWith(exchangeFields(args));
  /* An export button: the file written, or on the phone the share sheet
     shown; one closed with nothing done leaves the button as it was. */
  const exportButton = (language) => {
    const button = element("button", null, text.vocabularyExportDo);
    button.addEventListener("click", async () => {
      if (button.disabled) return;
      button.disabled = true;
      const done = await exchange.save(language).catch(() => null);
      button.disabled = false;
      if (done === false) return;
      reportOn(button, () => saying(phone ? text.exportFailedPhone : text.exportFailed)(async () => {
        if (done === null) throw new Error();
      }), phone ? text.vocabularyExportedPhone : text.vocabularyExported);
    });
    return button;
  };
  holder.append(field({ label: text.vocabularyExport, hint: phone ? text.vocabularyExportHintPhone : text.vocabularyExportHint, control: exportButton("") }));

  const pick = element("button", null, text.importChoose);
  pick.addEventListener("click", async () => {
    if (choosing) return;
    choosing = true;
    pick.disabled = true;
    try {
      await choose();
    } finally {
      choosing = false;
      pick.disabled = false;
    }
  });
  const choose = async () => {
    /* A file that cannot be read at all — too large, no text — is said
       like one that holds no vocabulary. */
    const file = await exchange.choose().catch(() => null);
    if (file === "") return;
    chosen = { text: file || "", plan: file ? await exchange.plan(file).catch(() => null) : null };
    redraw();
  };
  const importing = field({ label: text.vocabularyImport, hint: text.vocabularyImportHint, control: pick });
  if (chosen) importing.append(planBox({ text, exchange }, redraw));
  holder.append(importing);

  const copy = (label, instructions) => {
    const button = element("button", null, label);
    button.addEventListener("click", () => reportOn(button, () => copyText(instructions()), text.copied));
    return button;
  };
  holder.append(field({
    label: text.exchangeOther,
    intro: text.exchangeOtherHint,
    control: buttonRow([
      copy(text.exchangeImportCopy, () => importInstructions({
        language: reader,
        where: `${text.settings} → ${text.groupVocabulary} → ${text.vocabularyImport}`,
      })),
      copy(text.exchangeExportCopy, () => exportInstructions({ language: reader })),
    ], "stacked"),
  }));
  holder.append(field({
    label: text.packMake,
    intro: text.packMakeHint,
    control: copy(text.packCopy, () => packInstructions({ language: reader, learning })),
  }));

  if (!languages.length) return holder;
  const choices = languages.map((code) => ({ value: code, label: languageLabel(code, reader) || code }));
  if (!languages.includes(exportShown)) exportShown = languages[0];
  holder.append(element("h2", "group within", text.exportPerLanguage));
  if (languages.length > 1) {
    holder.append(choiceRow(choices, exportShown, text.exportPerLanguage, (code) => {
      exportShown = code;
      redraw();
    }));
  }
  const code = exportShown;
  const name = languageLabel(code, reader) || code;
  holder.append(field({
    label: text.vocabularyExportLanguage,
    hint: phone ? text.vocabularyExportLanguageHintPhone(name) : text.vocabularyExportLanguageHint(name),
    control: exportButton(code),
  }));
  return holder;
}
