/* Two sheets over the reading that only a phone has: the first steps, which
   a computer shows in a window of its own, and the question whether texts
   may go to the AI model, which App Review asks to be put before the first
   one goes (5.1.2(i)) — once for each address, the answer changed in the
   settings. Each is the settings sheet's shape. */

import { loadSettings, saveSettings } from "../platform/store.js";
import { settingsChanged } from "../platform/windows.js";
import { openPhoneSettings } from "../platform/env.js";
import { modelHostOf } from "../settings.js";
import { labels } from "./labels.js";
import { backButton, element } from "./elements.js";
import { inlineIcon, lineList } from "./help-mark.js";
import { exampleView } from "./example-view.js";
import { settingsLink } from "./settings-link.js";

/* A sheet of the settings sheet's shape, with no line of its own at the
   top (author 2026-11-18): its title the page's heading, and, where it can
   be left, a way back above it that a finger swept in from the left edge
   presses too (edge-swipe.js). */
function sheetWith(title, backLabel = "") {
  const sheet = element("div", "settings-sheet phone-sheet");
  const body = element("div", "phone-sheet-body");
  let done = null;
  if (backLabel) {
    done = backButton(backLabel, null, { way: "close" });
    const top = element("div", "sheet-top");
    top.append(done);
    body.append(top);
  }
  if (title) body.append(element("h1", "phone-sheet-title", title));
  sheet.append(body);
  return { sheet, body, done };
}

/* What the first steps say on a phone, drawn: what to set up once and how
   to get started, as a computer's steps say it, then the ways a text gets
   in, the plus first (what was copied and a photograph are behind it), then
   the example. On a screen this small the steps come first: the example is
   what they lead to. The plus in its sentence has the bar's colour, and so
   have the vocabulary's and learning's symbols beside a word's card button
   in getting started (author 2026-12-13); the settings named are a link to their page
   (author 2026-12-08). */
export function phoneWelcomeView(text, reader) {
  const words = text.welcomePhone;
  const view = element("div", "phone-welcome");
  view.append(element("h1", null, text.welcome.heading));
  const list = (kind, lines) => lineList(lines, "welcome-steps", kind);
  view.append(
    element("p", "label", words.setup),
    list("ol", [
      text.welcome.languages(settingsLink(text, "languages")),
      words.model(settingsLink(text, "model")),
      [text.welcome.start.title, " ", ...words.begin(inlineIcon("card"), inlineIcon("vocabulary", true), inlineIcon("learn", true))],
    ]),
    element("p", "label", words.start),
    list("ul", [words.plus(inlineIcon("add", true)), words.share, words.control]),
    element("p", "welcome-example-hint", words.exampleHint),
    exampleView(text.welcome.example, reader),
  );
  return view;
}

let shown = null;
let pasteSheet = null;
let consent = null;

/* The first steps and the note about pasting put away for a reading handed
   over from outside — not as seen: the first steps come back at the next
   start. The question before the model stays: the reading coming in waits
   on the same answer. */
export function closePhoneSheets() {
  shown?.remove();
  shown = null;
  pasteSheet?.remove();
  pasteSheet = null;
}

/* At the first start, and from the settings' "show first steps". Closing
   it is the reader having seen it: it does not come back by itself. At the
   first start there is nothing to go back to: no way back at the top, a
   button at the foot that gets started, as the question before the model
   ends (author 2026-12-08). It belongs to the translation's area (author
   2026-12-08): a link to the settings, or a tap on another area, leaves it
   standing there, found again on the translation's button. */
export async function openWelcomeSheet({ first = false } = {}) {
  const { areaShown, showArea } = await import("./phone-areas.js");
  if (areaShown() !== "translation") await showArea("translation");
  if (shown) return;
  const settings = await loadSettings();
  const text = labels(settings.languages[0]);
  const { sheet, body, done } = sheetWith("", first ? "" : text.sheetBack);
  sheet.dataset.areaSheet = "translation";
  body.append(phoneWelcomeView(text, settings.languages[0]));
  let leave = done;
  if (first) {
    leave = element("button", "phone-consent-allow", text.welcomePhone.go);
    const buttons = element("div", "phone-consent-buttons");
    buttons.append(leave);
    body.append(buttons);
  }
  const seen = async () => {
    sheet.remove();
    if (shown === sheet) shown = null;
    if (welcome === sheet) welcome = null;
    if ((await loadSettings()).welcome) {
      await saveSettings({ ...(await loadSettings()), welcome: false });
      settingsChanged();
    }
  };
  leave.addEventListener("click", seen);
  welcome = sheet;
  welcomeSeen = seen;
  shown = sheet;
  document.body.append(sheet);
}

/* The first steps tell the reader to tap the plus beside the translation:
   doing so is leaving them as their own button does, and the field it
   opens is seen. Nothing else that stands is touched. */
let welcome = null;
let welcomeSeen = null;
export async function leaveWelcome() {
  if (welcome && welcome === shown) await welcomeSeen();
}

/* What to do about iOS asking at every paste, once, after it has asked
   twice: the app cannot see how that is set, only that it took a moment. */
export function offerPasteSetting(settings) {
  const text = labels(settings.languages[0]);
  const { sheet, body } = sheetWith(text.pasteSetting);
  pasteSheet?.remove();
  pasteSheet = sheet;
  const view = element("div", "phone-consent");
  view.append(element("p", null, text.pasteHint));
  const open = element("button", "phone-consent-allow", text.pasteOpen);
  open.addEventListener("click", () => {
    sheet.remove();
    openPhoneSettings();
  });
  const later = element("button", null, text.pasteLater);
  later.addEventListener("click", () => sheet.remove());
  const buttons = element("div", "phone-consent-buttons");
  buttons.append(open, later);
  view.append(buttons);
  body.append(view);
  document.body.append(sheet);
}

/* Whether texts may go to the AI model at the address in use, answered in a
   sheet and kept with the address. Resolves with the answer once it is
   written; a reading asking while the sheet stands waits on the same. */
export function askModelConsent(settings) {
  if (consent) return consent;
  const host = modelHostOf(settings.endpoint);
  const text = labels(settings.languages[0]);
  const words = text.modelConsent;
  consent = new Promise((resolve) => {
    const { sheet, body } = sheetWith(words.title);
    const view = element("div", "phone-consent");
    view.append(element("p", null, words.body(host)));
    const answer = async (allowed) => {
      await saveSettings({ ...(await loadSettings()), modelConsent: { host, allowed } });
      sheet.remove();
      consent = null;
      settingsChanged();
      resolve(allowed);
    };
    const allow = element("button", "phone-consent-allow", words.allow);
    allow.addEventListener("click", () => answer(true));
    const deny = element("button", null, words.deny);
    deny.addEventListener("click", () => answer(false));
    const buttons = element("div", "phone-consent-buttons");
    buttons.append(allow, deny);
    view.append(buttons);
    body.append(view);
    document.body.append(sheet);
  });
  return consent;
}
