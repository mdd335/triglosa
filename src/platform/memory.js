/* Where the word memory lives: one file beside the settings, which the
   shell writes whole and keeps a copy of on each day it changes
   (settings.rs). Outside the app the browser's own storage stands in.

   Every window may change it, and none holds it: a change reads the file,
   applies itself and writes — one after the other within a window — and
   then says so, and whoever shows something of it reads it again. What a
   change is, is decided in ../memory.js. */

import { emptyMemory, normalizeMemory, stamped } from "../memory.js";
import { hasShell, insideApp, onDesktop, shell } from "./env.js";
import { onPhone } from "../system.js";

const FILE = "memory";
const BROWSER_KEY = "triglosa.memory";
const CHANGED = "memory-changed";

/* The file as this page last read or wrote it: what the translation sheet,
   another process, wrote meanwhile is told when the page is shown again. */
let seen = null;
const readFile = async () => (hasShell() ? shell("read_state", { name: FILE }) : globalThis.localStorage?.getItem(BROWSER_KEY) || "");

const appStore = {
  read: async () => (seen = await readFile()),
  write: async (contents) => {
    seen = contents;
    return hasShell() ? shell("write_state", { name: FILE, contents }) : globalThis.localStorage?.setItem(BROWSER_KEY, contents);
  },
  /* On a phone and in a browser there is one page, holding the reading,
     the card and the vocabulary at once: they are told within it. */
  announce: async () => {
    if (!onDesktop()) {
      for (const handler of [...samePage]) handler();
      return;
    }
    const { emit } = await import("@tauri-apps/api/event");
    await emit(CHANGED);
  },
  listen: async (handler) => {
    if (!onDesktop()) {
      samePage.add(handler);
      watchShown();
      return () => samePage.delete(handler);
    }
    const { listen } = await import("@tauri-apps/api/event");
    return listen(CHANGED, () => handler());
  },
};
const samePage = new Set();

/* On a phone the app and the translation sheet share the file: a word
   filed in the sheet is read here once the app is shown again, and every
   page showing the memory is told, as after a change of its own. */
let watching = false;
function watchShown() {
  if (watching || !hasShell() || !globalThis.document) return;
  watching = true;
  const check = async () => {
    if (document.visibilityState !== "visible" || seen === null) return;
    const now = await readFile().catch(() => seen);
    if (now === seen) return;
    seen = now;
    for (const handler of [...samePage]) handler();
  };
  /* The page does not always hear that it is shown: the app's own word
     for it (`resumed`) and the sheet's (`sheet-back`) count too. */
  document.addEventListener("visibilitychange", check);
  globalThis.addEventListener?.("sheet-back", check);
  if (insideApp()) import("@tauri-apps/api/event").then(({ listen }) => listen("resumed", check)).catch(() => {});
}

/* The phone's sheets for a file (Exchange.swift): the answer's text, null
   where the reader closed the sheet with nothing done. */
async function phoneExchange(route, body, failed) {
  const answer = await shell("apple_translation", { route, body });
  if (answer?.status === 404) return null;
  if (answer?.status !== 200) throw new Error(answer?.text || failed);
  return answer.text;
}

/* A file of the reader's own: on a computer in their Downloads folder,
   shown there; on the phone handed to the share sheet. Answers false where
   nothing was done with it — the sheet closed, or no shell to write it. */
export async function exportFile(file, contents) {
  if (onDesktop()) {
    await shell("export_file", { file, contents });
    return true;
  }
  if (!(insideApp() && onPhone())) return false;
  return (await phoneExchange(`/exchange/share?name=${encodeURIComponent(file)}`, contents, "not shared")) !== null;
}

/* The text of a file the reader chooses — the system's dialog, the
   phone's Files app; "" where they chose none. */
export async function chosenFileText() {
  if (onDesktop()) return (await shell("import_file")) || "";
  if (!(insideApp() && onPhone())) return "";
  return (await phoneExchange("/exchange/choose", "", "not read")) ?? "";
}

export function createMemoryStore({ read, write, announce, listen } = appStore) {
  const handlers = new Set();
  let last = Promise.resolve();

  const parsed = (text) => {
    try {
      return normalizeMemory(JSON.parse(text || "null"));
    } catch {
      /* Unreadable is empty, not a broken window; the shell keeps a copy of
         the file before anything is written over it. */
      return emptyMemory();
    }
  };
  const load = async () => parsed(await read());

  /* `change` takes the memory as the file has it and hands back the new
     one; handed back unchanged, nothing is written. A change the reader
     made is stamped after what it changed (memory.js, `stamped`); one laid
     over from another device (`merging`) keeps that device's moments. */
  function change(apply, { merging = false } = {}) {
    const done = last.then(async () => {
      let text = await read();
      let before = parsed(text);
      let applied = apply(before);
      /* Laying the other devices' words over takes a moment, in which
         another window may answer a card: that answer is in the file now,
         and the laying over is done again on it rather than written over
         it. */
      for (let tries = 0; merging && applied !== before && tries < 3; tries++) {
        const again = await read();
        if (again === text) break;
        text = again;
        before = parsed(text);
        applied = apply(before);
      }
      const after = merging || applied === before ? applied : stamped(before, applied);
      if (after === before) return before;
      await write(JSON.stringify(after));
      for (const handler of handlers) handler(after);
      await announce?.();
      return after;
    });
    last = done.catch(() => {});
    return done;
  }

  /* Told of every change, this window's and another's, with the memory as
     it then stands. */
  async function onChanged(handler) {
    handlers.add(handler);
    const stop = await listen?.(async () => handler(await load()));
    return () => {
      handlers.delete(handler);
      stop?.();
    };
  }

  return { load, change, onChanged };
}
