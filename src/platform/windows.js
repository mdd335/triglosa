/* The app's own windows and its place in the menu bar.

   Kept apart from capture.js on purpose: that one is about text in *other*
   programs, this one about the two windows this program has and the symbol
   that outlives them both. They ended up in one file while there was only one
   window, and the settings growing a window of their own is what separated
   them.

   Outside the app — in a plain browser, which is how the display gets checked
   — there is no shell to ask, so every call answers false and the caller
   manages. The settings page can be photographed on its own address instead;
   see scripts/shot.mjs. */

import { insideApp, onDesktop, shell } from "./env.js";
import { onPhone } from "../system.js";

export async function hideWindow() {
  if (!onDesktop()) return false;
  await shell("hide_main_window");
  return true;
}

export async function showWindow({ veiled = false } = {}) {
  if (!onDesktop()) return false;
  await shell("show_main_window", { veiled });
  return true;
}

/* The shell building the reading window anew (rebuild_reading_window): the
   old page is asked for what it holds, and the new one takes it. A page that
   takes nothing over is the app's first. */
export async function onHandOverAsked(handler) {
  if (!onDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen("hand-over", async () => {
    await shell("hand_over", { readings: handler() }).catch(() => {});
  });
}

export async function takenOver() {
  if (!onDesktop()) return null;
  return (await shell("taken_over").catch(() => null)) ?? null;
}

/* A line said in a small window of its own that goes by itself, without
   the reading window: what went wrong where a screenshot's text was to be
   copied or put on a card. */
export async function showNote(text) {
  if (!onDesktop()) return false;
  await shell("show_note", { text });
  return true;
}

/* A window shown veiled made visible — see appear() in app.js. */
export async function unveilWindow() {
  if (!onDesktop()) return;
  await shell("unveil_main_window");
}

/* The settings, in a window of their own. It is opened rather than toggled:
   a second call brings the one that is already there to the front, so the
   gear and the menu bar entry cannot produce two of them.

   The title travels with the request for the same reason the menu bar entries
   do — the shell knows nothing about which language the reader set. A page
   named opens the window at it; none opens it where it was left. */
export async function openSettings(title, page = null) {
  if (!onDesktop()) return false;
  await shell("open_settings_window", { title, page });
  return true;
}

/* The way out of the settings window with the keyboard. There is no menu bar
   to hold ⌘W — an app without a dock icon gets none — so the window listens
   for the two keys itself and asks the shell to close it. */
export async function closeSettings() {
  if (!onDesktop()) return false;
  await shell("close_settings_window");
  return true;
}

/* The reader's vocabulary, in a window of its own; a second call brings the
   one already there to the front. `word` is the entry it opens at (its id
   in the memory); without one it opens where it was left. */
export async function openLearn(word = "") {
  if (!onDesktop()) return false;
  await shell("open_learn_window", { word: word || null });
  return true;
}

/* The entry the window was asked to open at, once; and being told of
   another while it stands open. */
export async function takeLearnWord() {
  if (!onDesktop()) return "";
  return (await shell("take_learn_word").catch(() => "")) || "";
}

export async function onLearnWord(handler) {
  if (!onDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen("learn-word", () => handler());
}

export async function closeLearn() {
  if (!onDesktop()) return false;
  await shell("close_learn_window");
  return true;
}

/* What the home's buttons ask of the reading window: a new translation
   ("fresh") or a blank card ("card"). */
export async function homeAction(what) {
  if (!onDesktop()) return false;
  await shell("home_action", { what });
  return true;
}

/* Whether the app starts as the reader logs in, quietly (login.rs). */
export async function startsAtLogin() {
  if (!onDesktop()) return false;
  return !!(await shell("start_at_login").catch(() => false));
}

export async function setStartAtLogin(on) {
  if (!onDesktop()) return false;
  await shell("set_start_at_login", { on });
  return true;
}

/* A flashcard, in a window of its own.

   A layer inside the reading window was the first answer and it was wrong for
   one reason: a card cannot be edited while looking something up in the
   reading, because a layer takes the whole window. Two windows switch, and
   the reading window stays standing — it asks every window this app has
   before it puts itself away.

   The card travels through the shell rather than through an event: there is no
   moment at which both ends are ready, so the page asks for it once it has
   loaded. */
export async function openCard(title, card) {
  if (!onDesktop()) return false;
  await shell("open_card_window", { title, card: JSON.stringify(card) });
  return true;
}

/* A card already standing, answered further: the same card with what was
   still being worked out. Taken only while that card is the one in the
   window — a card opened since is not overwritten by a late answer — and
   without bringing the window forward, which the reader may have left. */
export async function updateCard(card) {
  if (!onDesktop()) return false;
  await shell("update_card", { card: JSON.stringify(card) });
  return true;
}

/* What the card window asks for when it has loaded, and again when it is told
   the card changed. */
export async function takeCard() {
  if (!onDesktop()) return null;
  const raw = await shell("take_card");
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/* The card window shown once its page has fitted it. */
export async function showCard() {
  if (!onDesktop()) return;
  await shell("show_card_window");
}

export async function closeCard() {
  if (!onDesktop()) return false;
  await shell("close_card_window");
  return true;
}

/* The card window laid against what is in it.

   It holds a short form, and a fixed height left a hand's width of nothing
   under the buttons — most of it kept clear for a line that is only there
   when something went wrong. So the page measures itself and says how tall
   it needs to be.

   `grow` is the difference between a new card and a card that changed under
   the reader. A new one is fitted either way, up or down. A card already on
   screen only ever makes the window taller — a field being typed into, or a
   refusal arriving — because taking height away from somebody who has just
   dragged the corner is answering a question they did not ask.

   Answers the height it settled on, or 0 outside the app, where there is no
   window to measure against. */
export async function fitCardWindow(height, grow = false) {
  if (!onDesktop()) return 0;
  const { getCurrentWindow, LogicalSize } = await import("@tauri-apps/api/window");
  const self = getCurrentWindow();
  const scale = await self.scaleFactor();
  const inner = (await self.innerSize()).toLogical(scale);
  /* Measured against the page's own viewport and set as a difference, not as
     the number. What the window calls its inner size includes the title bar
     here, so a window set to exactly the page's height came out one title bar
     short and cut off the buttons — and how tall that bar is is the system's
     business, so it is read off rather than written in. */
  const page = window.innerHeight;
  const wanted = fitTo(height, page, grow);
  if (wanted === null) return page;
  await self.setSize(new LogicalSize(inner.width, inner.height + (wanted - page)));
  return wanted;
}

/* The reading window to the height its page wants — `page` is measured by
   the page, in points — with its top edge standing still. `grow` lets a
   reading still arriving only make it taller. The rest is the shell's
   (fit_reading_window).

   What the frame adds to the page is read once, while nothing is moving:
   measured during the window's own animation, the frame and the page are at
   two different moments of it. */
let frameChrome = null;

/* More than any frame adds. A page measured before its window was ever
   shown may not have its height yet, and the difference is then the whole
   window: kept, every fit of the session would ask for a window that much
   too tall (seen on Windows, once). */
const MOST_CHROME = 100;

/* What the frame adds, from the frame and the page's own height — or null
   where the two cannot be of the same moment. */
export function frameChromeOf(outerHeight, pageHeight) {
  const chrome = outerHeight - pageHeight;
  /* A page taller than its window is as much of another moment as one
     without a height: kept as no frame at all, every fit came out a frame
     too short and the page scrolled. */
  return pageHeight > 0 && chrome >= -2 && chrome <= MOST_CHROME ? Math.max(0, chrome) : null;
}

/* This window's title as the system shows it: the page's own title does not
   reach it, so an open window keeps the old words when the language changes. */
export async function setWindowTitle(title) {
  document.title = title;
  if (!onDesktop()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().setTitle(title).catch(() => {});
}

async function measureReadingFrame() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const self = getCurrentWindow();
  const scale = await self.scaleFactor();
  const outer = (await self.outerSize()).toLogical(scale);
  frameChrome = frameChromeOf(outer.height, window.innerHeight);
  if (frameChrome !== null) return frameChrome;
  /* For this once, what the window itself says of its frame; measured again
     at the next fit. */
  const inner = (await self.innerSize()).toLogical(scale);
  return Math.min(MOST_CHROME, Math.max(0, outer.height - inner.height));
}

export async function fitReadingWindow(page, grow = false) {
  if (!onDesktop()) return;
  const chrome = frameChrome === null ? await measureReadingFrame() : frameChrome;
  return shell("fit_reading_window", { height: page + chrome, grow });
}

/* Whether to resize at all, and to what — or null for leaving it alone.

   Kept apart from the resizing because it is the only part with a rule in it.
   A pixel or two either way is the measurement's own noise, and acting on
   that would make the window twitch on every keystroke in a field that grows
   with what is typed. */
export function fitTo(height, current, grow) {
  const enough = Math.abs(height - current) > 2;
  if (grow) return height > current + 2 ? height : null;
  return enough ? height : null;
}

/* A card sent again to a window already open — a card from the shortcut
   once its language is found — and the page is long past asking by then. */
export async function onCardChanged(handler) {
  if (!onDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen("card-changed", () => handler());
}

/* The window appearing again. It hides rather than closing, so this is the
   moment a session comes back to life — and the translation helper may have
   idled out in between and taken its open language pairs with it. */
/* The shell asking the page to bring the window forward — from the menu bar
   symbol or the Dock — so that it can be fitted before it is seen. */
export async function onAppearAsked(handler) {
  if (!onDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen("appear", (event) => handler(event.payload === true));
}

/* A blank sheet asked for from the menu bar while the window stands open. */
export async function onFreshAsked(handler) {
  if (!onDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen("fresh", () => handler());
}

export async function onWindowShown(handler) {
  if (!onDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen("shown", () => handler());
}

/* The menu bar symbol, named in the interface language. Built here rather
   than in the shell for that one reason. The settings entry is named here
   too and the shell keeps it, because the menu can be opened long after this
   window last said anything. */
/* Whether the reading window is pinned — kept above every other window
   instead of going away on a focus change — and where the app shows an
   icon; told to the shell, which acts on both. */
export async function applyPresence({ pinned, appIcon }) {
  if (!onDesktop()) return;
  await shell("apply_presence", { pinned, icon: appIcon });
}

/* The app icon's look (`iconLook`): the iPhone's Home Screen icon, which the
   app's Swift switches only where it differs. A computer keeps the app's
   own. */
export async function applyIconLook({ iconLook }) {
  if (!insideApp() || !onPhone()) return;
  await shell("apple_translation", { route: `/icon?look=${iconLook}`, body: "" }).catch(() => {});
}

/* Light or dark for the whole app, or as the system is (`scheme`, author
   2026-11-19). The system's own parts follow too — menus, pickers, the
   phone's clock — and the pages with them, through prefers-color-scheme:
   on a computer the app's theme, on a phone the windows' style. */
export async function applyScheme({ scheme }) {
  if (!insideApp()) return;
  const chosen = scheme === "light" || scheme === "dark" ? scheme : null;
  if (onPhone()) {
    await shell("apple_translation", { route: `/scheme?style=${chosen || "system"}`, body: "" }).catch(() => {});
    return;
  }
  const { setTheme } = await import("@tauri-apps/api/app");
  await setTheme(chosen).catch(() => {});
}

/* `shortcuts` names the combination beside each of the entries a shortcut
   sets off — capture, fresh, card and the three for a screenshot — and
   leaves out what is unset. */
export async function applyTray(words, shortcuts = {}) {
  if (!onDesktop()) return false;
  await shell("apply_tray", {
    words,
    shortcuts: {
      capture: shortcuts.capture || null,
      fresh: shortcuts.fresh || null,
      card: shortcuts.card || null,
      screen: shortcuts.screen || null,
      screenCopy: shortcuts.screenCopy || null,
      screenCard: shortcuts.screenCard || null,
    },
  });
  return true;
}

/* What is due today, beside the menu bar symbol (the shell's show_due):
   the number, whether the reader wants it there, and the words for it under
   the pointer where the symbol has no room for a number. */
export async function showDueCount(count, shown, name) {
  if (!onDesktop()) return;
  await shell("show_due", { count, shown, name });
}

/* Two windows now hold the same settings, so a change in one has to reach the
   other. The settings window says it saved; the shell says the window closed,
   which matters on its own — the recorder lets go of the shortcut while its
   field has focus, and closing the window that way would otherwise leave the
   app holding nothing. */
export async function settingsChanged() {
  if (onPhone()) {
    for (const handler of sameWindow) handler();
    return true;
  }
  if (!insideApp()) return false;
  const { emit } = await import("@tauri-apps/api/event");
  await emit("settings-changed");
  return true;
}

/* On a phone the settings lie over the reading in the same page, and the
   change is told from one to the other directly. */
const sameWindow = new Set();

export async function onSettingsChanged(handler) {
  if (onPhone()) {
    sameWindow.add(handler);
    return () => sameWindow.delete(handler);
  }
  if (!insideApp()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const stops = [
    await listen("settings-changed", () => handler()),
    await listen("settings-closed", () => handler()),
  ];
  return () => stops.forEach((stop) => stop());
}

/* The settings window asked to show one of its pages — the menu bar's entry
   for updates, a card's deck — where the window was already open. */
export async function onPageAsked(handler) {
  if (!onDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen("settings-page", (event) => handler(event.payload));
}
