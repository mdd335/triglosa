/* Where the word memory lives: one file beside the settings, which the
   shell writes whole and keeps a copy of on each day it changes
   (settings.rs). Outside the app the browser's own storage stands in.

   Every window may change it, and none holds it: a change reads the file,
   applies itself and writes — one after the other within a window — and
   then says so, and whoever shows something of it reads it again. What a
   change is, is decided in ../memory.js. */

import { emptyMemory, normalizeMemory, stamped } from "../memory.js";
import { insideApp, onDesktop, shell } from "./env.js";

const FILE = "memory";
const BROWSER_KEY = "triglosa.memory";
const CHANGED = "memory-changed";

const appStore = {
  read: () => (insideApp() ? shell("read_state", { name: FILE }) : globalThis.localStorage?.getItem(BROWSER_KEY) || ""),
  write: (contents) => (insideApp() ? shell("write_state", { name: FILE, contents }) : globalThis.localStorage?.setItem(BROWSER_KEY, contents)),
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
      return () => samePage.delete(handler);
    }
    const { listen } = await import("@tauri-apps/api/event");
    return listen(CHANGED, () => handler());
  },
};
const samePage = new Set();

/* A file of the reader's own in their Downloads folder, shown there;
   answers false where there is no shell to write it. */
export async function exportFile(file, contents) {
  if (!onDesktop()) return false;
  await shell("export_file", { file, contents });
  return true;
}

/* The text of a file the reader chooses; "" where they chose none. */
export async function chosenFileText() {
  if (!onDesktop()) return "";
  return (await shell("import_file")) || "";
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
