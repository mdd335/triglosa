/* Text that comes from another program, and text that goes back into one.

   Everything here needs the shell and the Accessibility permission behind it,
   so outside the app — in a plain browser, which is how the display gets
   checked — every call answers the same way it would with the permission
   refused. The window then shows exactly what a first-time reader sees,
   which is the state worth being able to look at.

   The shell answers with one word rather than a sentence: "accessibility",
   "empty", "focus". The wording belongs in labels.js, in the reader's own
   language, and not in the layer that only knows what happened. */

import { inSheet, onDesktop, shell } from "./env.js";

/* The answer where nothing is permitted, or nothing can be asked. */
export const NO_ACCESS = Object.freeze({ state: "none", pane: "override" });

/* What the app may do in other programs: `state` "all" (read and insert
   anywhere), "some" (read in the programs the reader chose, insert nowhere —
   macOS 27.3 and later) or "none"; and `pane`, the name System Settings gives
   the permission on this system ("accessibility" up to macOS 26, "device" in
   27.0–27.2, "override" since 27.3). Asked before every explanation the
   window shows about it, because the reader may have granted it in System
   Settings while the window sat there. */
export async function accessibilityAccess() {
  /* The translation sheet puts a translation back in place of the
     selection, where the app it was opened from allows it. */
  if (inSheet()) return globalThis.TRIGLOSA_SHEET.replaces ? { ...NO_ACCESS, state: "all" } : NO_ACCESS;
  if (!onDesktop()) return NO_ACCESS;
  return shell("accessibility_access");
}

/* Whether the selection can be read without copying, in some program at
   least. */
export async function accessibilityGranted() {
  return (await accessibilityAccess()).state !== "none";
}

/* Whether the permission is to be used at all — the settings' switch. The
   shell keeps it, because the shortcut reads before this page hears of it. */
export async function useDirectSelection(on) {
  if (!onDesktop()) return;
  await shell("set_direct_selection", { on: !!on });
}

/* The system's own consent dialog. It is asked for on a button press, after
   the window has said what it is for: an unexplained permission dialog costs
   half the users. Answers whether the permission is there now, which is
   normally false — macOS puts the app into the list and leaves the switch to
   the reader. */
export async function requestAccessibility() {
  if (!onDesktop()) return false;
  return shell("request_accessibility");
}

export async function openAccessibilitySettings() {
  if (!onDesktop()) return false;
  await shell("open_accessibility_settings");
  return true;
}

/* Into the program in front once the window is gone, and where none comes
   forward, into `source` — the program the text was read out of, or 0. The
   window has to hide itself first: while it is in front, it is the program a
   keystroke would reach. */
export async function insertText(source, text) {
  if (!onDesktop() && !inSheet()) throw new Error("accessibility");
  return shell("insert_text", { source, text });
}

/* What is written on each key in the layout being used right now, and which
   combinations the system already holds. Both come from the platform because
   neither can be seen from inside a page — see hotkey.js and
   src-tauri/src/keyboard.rs. Outside the app both are simply absent, and
   every caller manages without them. */
export async function keyLabels() {
  if (!onDesktop()) return null;
  return shell("key_labels");
}

export async function takenShortcuts() {
  if (!onDesktop()) return [];
  return shell("taken_shortcuts");
}
