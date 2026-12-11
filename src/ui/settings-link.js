/* The settings named in a question mark's card: a link to the page they
   are about (author 2026-11-28) — on a computer the settings window at that
   page, on a phone the settings area. */

import { element } from "./elements.js";
import { windowTitle } from "./labels.js";
import { openSettings } from "../platform/windows.js";
import { onPhone } from "../system.js";

export async function openSettingsAt(page, title) {
  if (onPhone()) {
    const [{ openSettingsSheet }, { showArea }] = await Promise.all([import("./settings-sheet.js"), import("./phone-areas.js")]);
    return openSettingsSheet(page).then(() => showArea("settings"));
  }
  return openSettings(windowTitle(title), page);
}

/* `settingsLink(text, page)` gives what a label wants for its mention of
   the settings: the word in, the link out. */
export const settingsLink = (text, page) => (word) => {
  const link = element("button", "text-link", word);
  link.type = "button";
  link.addEventListener("click", () => openSettingsAt(page, text.settings));
  return link;
};
