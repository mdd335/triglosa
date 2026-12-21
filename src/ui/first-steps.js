/* The first steps, in the home's place on a computer (learn-window.js).

   Nothing on the screen says that the app runs once it is started — on
   Windows its symbol stands behind the notification area's arrow — so they
   stand in the home every time it opens until the reader says not to, and
   come back from the settings. They read the settings for themselves, as
   every window does, and write one of them. At the very first opening they
   also turn on starting with the computer, and show its switch. */

import { loadSettings, saveSettings } from "../platform/store.js";
import { NO_ACCESS, accessibilityAccess, keyLabels } from "../platform/capture.js";
import { openUrl } from "../platform/env.js";
import { onSettingsChanged, setStartAtLogin, settingsChanged, startsAtLogin } from "../platform/windows.js";
import { hotkeyLabel } from "../hotkey.js";
import { onWindows } from "../system.js";
import { HELP_URL, PRIVACY_URL } from "../updates.js";
import { labels } from "./labels.js";
import { openSettingsAt } from "./settings-link.js";
import { welcomeView } from "./welcome-view.js";
import { exampleView } from "./example-view.js";
/* The icon without the shadow the Mac's own carries under it. */
import icon from "../../src-tauri/icons/flat.png";

/* `onDone()` puts them away for the vocabulary, `onLanguage(code)` is told
   the reader's language whenever they draw. Answers `{ draw, wanted }`:
   `wanted()` is whether they stand when the home opens. */
export async function firstSteps(root, { onDone, onLanguage = () => {} }) {
  let settings = await loadSettings();
  /* The question about counting stands every time the first steps open,
     with no answer marked; `answered` says the answer in its place once
     given. Left unanswered the first time it is a no, written at once. A
     reader of an earlier version who said not to show the first steps sees
     them once more for it, their box for that unticked. */
  const first = settings.stats === null;
  let answered = false;
  let unhidden = first;
  if (first) {
    settings = await saveSettings({ ...settings, stats: false });
    settingsChanged();
    /* A new reader starts with the computer, the shortcut ready from the
       first login on; the switch for it stands in the steps, turned on, and
       in the settings (author 2026-12-07). */
    await setStartAtLogin(true).catch(() => {});
  }
  const wanted = settings.welcome || first;
  const layout = await keyLabels().catch(() => null);

  /* The example is built once per reader's language and kept through every
     redraw — a word picked in it would be gone. */
  let example = null;
  const exampleFor = (text, reader) => {
    if (example?.reader !== reader) example = { reader, node: exampleView(text.welcome.example, reader) };
    return example.node;
  };

  async function draw() {
    const reader = settings.languages[0];
    onLanguage(reader);
    const text = labels(reader);
    const access = onWindows() ? NO_ACCESS : await accessibilityAccess().catch(() => NO_ACCESS);
    const permission = access.state !== "none";
    root.replaceChildren(welcomeView({
      text,
      icon,
      system: onWindows() ? "windows" : "mac",
      key: settings.hotkey ? hotkeyLabel(settings.hotkey, layout) : "",
      permission,
      pane: access.pane,
      hidden: !settings.welcome && !unhidden,
      example: exampleFor(text, reader),
      consent: settings.stats,
      asking: true,
      answered,
      atLogin: { read: startsAtLogin, write: setStartAtLogin },
    }, {
      /* Read again first: another window may have written since. */
      onHide: async (hidden) => {
        unhidden = false;
        settings = await saveSettings({ ...(await loadSettings()), welcome: !hidden });
        settingsChanged();
      },
      onSettings: (page) => openSettingsAt(page, text.settings),
      onClose: () => onDone(),
      onReadme: () => openUrl(HELP_URL),
      onPrivacy: () => openUrl(PRIVACY_URL),
      /* The reading window hears of it and counts the day at once. */
      onConsent: async (yes) => {
        answered = true;
        settings = await saveSettings({ ...(await loadSettings()), stats: yes });
        settingsChanged();
        draw();
      },
    }));
  }

  /* The language, the shortcut and the permission are all set in the
     settings window this one sends the reader to. */
  await onSettingsChanged(async () => {
    settings = await loadSettings();
    if (!root.hidden) draw();
    else onLanguage(settings.languages[0]);
  });
  window.addEventListener("focus", () => {
    if (!root.hidden) draw();
  });

  return { draw, wanted: () => wanted };
}
