/* The vocabulary's way out and in, on the settings' vocabulary page
   (computers): the export, whole or one language's (under a row of the
   languages the vocabulary holds), the import with what it would do shown before
   anything is saved, and the two instructions for a chatbot that turns
   another app's cards into the file and back (src/exchange.js). */

import { exportName, exportInstructions, exportedVocabulary, importInstructions, importPlan } from "../exchange.js";
import { createSchedule } from "../schedule.js";
import { createMemoryStore, chosenFileText, exportFile } from "../platform/memory.js";
import { copyText } from "../platform/env.js";
import { languageLabel } from "../languages/index.js";
import { buttonRow, choiceRow, element, field, reportOn, sayAtFoot } from "./elements.js";

/* A failing step said in the app's own words: the system's text ("Access is
   denied. (os error 5)") is English, unwrapped and no help. */
const saying = (word) => (work) => work().catch(() => { throw new Error(word); });

/* The files and the memory, as the app has them; a test hands its own. */
export function exchangeOnDisk() {
  const store = createMemoryStore();
  let schedule = null;
  const replay = async () => (schedule ||= await createSchedule()).replayed;
  return {
    save: async (language = "") => exportFile(exportName(language), JSON.stringify(exportedVocabulary(await store.load(), { language }))),
    choose: chosenFileText,
    plan: async (text) => importPlan(await store.load(), text, { replay: await replay() }),
    /* Planned again on the memory as it stands when it is written: a
       window may have answered a card since the plan was shown. */
    apply: async (text) => {
      const replayed = await replay();
      await store.change((memory) => importPlan(memory, text, { replay: replayed })?.memory || memory, { merging: true });
    },
  };
}

/* The file chosen and what reading it in would do, while this window
   stands: a redraw keeps it in view until it is taken or put aside. */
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
  const { added, joined, same, skipped } = chosen.plan;
  const line = (words, entries) => {
    if (!entries?.length) return element("p", "hint", words);
    const node = element("p", "hint");
    node.append(element("b", null, words), ` ${named(entries, text)}`);
    return node;
  };
  if (added.length) box.append(line(text.importAdded(added.length), added));
  if (joined.length) box.append(line(text.importJoined(joined.length), joined));
  if (same) box.append(line(text.importSame(same)));
  if (skipped) box.append(line(text.importSkipped(skipped)));
  if (!added.length && !joined.length) {
    box.append(element("p", "hint", text.importNothing));
    return box;
  }
  const take = element("button", null, text.importTake);
  take.addEventListener("click", () => reportOn(take, () => saying(text.importFailed)(async () => {
    await exchange.apply(chosen.text);
    chosen = null;
    redraw();
    /* The plan, with its button, is gone: the answer stands at the foot. */
    sayAtFoot(text.importTaken, { symbol: "done" });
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
  const { text, reader, exchange, languages = [] } = args;
  const holder = element("div", "vocabulary-exchange");
  const redraw = () => holder.replaceWith(exchangeFields(args));
  const out = element("button", null, text.vocabularyExportDo);
  out.addEventListener("click", () => reportOn(out, () => saying(text.exportFailed)(() => exchange.save("")), text.vocabularyExported));
  holder.append(field({ label: text.vocabularyExport, hint: text.vocabularyExportHint, control: out }));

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
    hint: text.exchangeOtherHint,
    control: buttonRow([
      copy(text.exchangeImportCopy, () => importInstructions({
        language: reader,
        where: `${text.settings} → ${text.groupVocabulary} → ${text.vocabularyImport}`,
      })),
      copy(text.exchangeExportCopy, () => exportInstructions({ language: reader })),
    ], "stacked"),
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
  const one = element("button", null, text.vocabularyExportDo);
  one.addEventListener("click", () => reportOn(one, () => saying(text.exportFailed)(() => exchange.save(code)), text.vocabularyExported));
  holder.append(field({ label: text.vocabularyExportLanguage, hint: text.vocabularyExportLanguageHint(languageLabel(code, reader) || code), control: one }));
  return holder;
}
