/* Taking hold of a key combination for the whole system, and letting go.

   The combination itself is decided in hotkey.js; this only hands the
   accelerator to the shell and reports back what came of it. Registering
   needs no permission of its own — macOS grants a global shortcut without
   asking anybody. The permission comes one step later, when the selection is
   read.

   Outside the app nothing is registered and nothing pretends to be: the
   display can be checked in a browser, and a browser has no system-wide
   anything. */

import { onDesktop, shell } from "./env.js";

/* Register the combinations, or give up the ones held before — `hotkey`,
   `freshHotkey`, `cardHotkey`, the three for a screenshot
   (`screenHotkey`, `screenCopyHotkey`, `screenCardHotkey`) as the settings
   name them. A combination
   left out, or null, is not held: that is how a reader who cleared a field
   is honoured, and how the recorder lets go of all of them at once.

   Answers "" when it worked and the reason when it did not, so the window has
   something to say rather than a shortcut that silently is not there.

   One thing macOS will not tell us: whether the combination already belongs
   to something else. Registering one another program holds usually succeeds,
   and both then receive it or one of them quietly wins. So a combination that
   does nothing is not necessarily one that failed to register — which is why
   the field stays easy to change. */
export async function registerShortcuts(hotkeys = {}) {
  if (!onDesktop()) return "";
  const accelerator = (hotkey) => (hotkey ? hotkey.accelerator : null);
  try {
    await shell("set_shortcut", {
      shortcuts: {
        capture: accelerator(hotkeys.hotkey),
        fresh: accelerator(hotkeys.freshHotkey),
        card: accelerator(hotkeys.cardHotkey),
        screen: accelerator(hotkeys.screenHotkey),
        screenCopy: accelerator(hotkeys.screenCopyHotkey),
        screenCard: accelerator(hotkeys.screenCardHotkey),
      },
    });
    return "";
  } catch (error) {
    return (error && error.message) || String(error);
  }
}

/* A stretch of the text a selection came with — the sentence stepped to —
   lit up where it stands on the screen: [start, end) in that text. */
export async function lightUp(start, end) {
  if (!onDesktop()) return;
  await shell("light_up", { start, end }).catch(() => {});
}

/* A taken text with line feeds for line ends, whatever its program writes:
   Word ends a paragraph with a carriage return and a line broken by hand
   with a vertical tab, and the window draws neither. The text around it
   keeps its length, since a sentence is lit up by its place in it: a
   carriage return before a line feed stays. */
function withLineFeeds(selection) {
  const { text, context } = selection;
  return {
    ...selection,
    text: String(text || "").replace(/\r\n?|[\v\u2028\u2029]/g, "\n"),
    context: context && { ...context, text: String(context.text || "").replace(/\r(?!\n)|[\v\u2028\u2029]/g, "\n") },
  };
}

/* What the shell sends when the combination was pressed: either the selection
   it managed to read, or the word for why it could not. Both arrive with the
   window already in front, so the reader sees an answer either way. */
export async function onCapture(handlers) {
  if (!onDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const stops = [
    await listen("capture", (event) => handlers.onText(withLineFeeds(event.payload))),
    await listen("capture-failed", (event) => handlers.onFailed(String(event.payload || ""))),
  ];
  /* A text another program handed over in an address of the app's own
     (`triglosa://read?text=…`), held by the shell until taken: told of, and
     asked for once here, since an app started by the address had no page
     yet to tell. It comes as a selection with nowhere to write back to. */
  const takeHanded = async () => {
    const selection = await shell("take_handed").catch(() => null);
    if (selection) handlers.onText(withLineFeeds(selection));
  };
  stops.push(await listen("handed", takeHanded));
  await takeHanded();
  return () => stops.forEach((stop) => stop());
}

/* What the card shortcut, or the menu's card entry, took out of the program
   in front: the selection, or the word for why there was none — and the
   menu's entry for a blank card. */
export async function onCardCapture(handlers) {
  if (!onDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const stops = [
    await listen("capture-card", (event) => handlers.onText(withLineFeeds(event.payload))),
    await listen("capture-card-failed", (event) => handlers.onFailed(String(event.payload || ""))),
    await listen("card-blank", () => handlers.onBlank()),
  ];
  return () => stops.forEach((stop) => stop());
}
