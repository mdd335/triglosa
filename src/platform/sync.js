/* Where the devices meet, and when they do (what a copy is, and how two
   become one: ../sync.js).

   The folder is reached through the shell on a computer — the app's own
   folder in iCloud Drive on the Mac, or one the reader chose — and through
   the Swift half on the iPhone, which has only the app's own folder in
   iCloud Drive (ios/Sync.swift). Either way a place lists its files,
   writes one of them whole and takes one away; where iCloud carries it,
   it also says whether iCloud holds this device's file back.

   One window does it: the reading window on a computer, which runs as long
   as the app does, and the one page on a phone. It syncs as it starts, a
   few seconds after the vocabulary or a shared setting changed, every
   minute while it runs (on a phone while it is in front, and as it comes
   to the front and leaves it), and when asked to. What it found is kept in a file of its own (`sync`) and announced,
   so the settings show it. */

import { createMemoryStore } from "./memory.js";
import { loadSettings, saveSettings } from "./store.js";
import { settingsChanged } from "./windows.js";
import { insideApp, noteJournal, onDesktop, shell } from "./env.js";
import { onPhone, onWindows } from "../system.js";
import { createSchedule } from "../schedule.js";
import { deviceFile, fileName, laidOver, needsWriting, newDevice, SHARED } from "../sync.js";

const STATE = "sync";
const RAN = "sync-ran";
const EVERY = 60000;
const AFTER_CHANGE = 3000;
/* A sync longer than this is noted as slow. */
const SLOW = 3000;
/* How long this device's file may wait for iCloud before the settings say
   so: every file is held a moment after it was written. */
const HELD_BACK = 10 * 60000;
/* How many syncs in a row must end in a fault, or in a file of another
   device not read, before the settings' list marks the syncing page: one
   alone is mostly a moment offline, gone at the next minute. */
const FAULT_RUNS = 2;
const UNREAD_RUNS = 5;

/* Whether the settings' list marks the syncing page: a fault or a warning
   that has lasted — iCloud full and a newer version at once, a file held
   back after its ten minutes, a fault from the second sync in a row, a
   file not read from the fifth. `troubled` counts the syncs in a row that
   ended in either. */
export function syncNeedsAttention(state = {}) {
  if (!state.at) return false;
  const runs = state.troubled || 0;
  if (!state.ok) return runs >= FAULT_RUNS;
  if (state.warning === "unread") return runs >= UNREAD_RUNS;
  return !!state.warning;
}

/* What went wrong, by kind, which the settings put into words: iCloud
   Drive off or no iCloud account; no folder chosen yet; the folder not
   there; the system refusing this app the folder; this device's file not
   written; anything else. */
export const SYNC_FAULTS = ["icloud", "nofolder", "folder", "denied", "write", "unknown"];

const systemName = () => (onPhone() ? "ios" : onWindows() ? "windows" : "mac");

/* A fault of the shell or the Swift half by its kind. */
function faultOf(error) {
  const text = String(error?.message || error || "");
  const kind = text.match(/^(icloud|nofolder|folder|denied|write):/)?.[1];
  const fault = new Error(text);
  fault.kind = kind || "unknown";
  /* What the system said, for the bracket after the fact. */
  fault.detail = text.replace(/^\w+:\s*/, "").slice(0, 80);
  return fault;
}

/* The iPhone's one place: the Swift half answers on the routes the
   translation uses. */
async function phoneRoute(route, body = "") {
  const answer = await shell("apple_translation", { route, body });
  if (answer?.status !== 200) throw faultOf(answer?.text || "unknown");
  return String(answer.text || "");
}

/* The place the settings name, or a fault saying why there is none. */
export function placeOf(settings) {
  if (onPhone()) {
    return {
      list: async () => JSON.parse(await phoneRoute("/sync/list")),
      write: (name, text) => phoneRoute(`/sync/write?name=${encodeURIComponent(name)}`, text),
      remove: (name) => phoneRoute(`/sync/remove?name=${encodeURIComponent(name)}`),
      held: (name) => phoneRoute(`/sync/held?name=${encodeURIComponent(name)}`),
    };
  }
  const folder = async () => {
    if (settings.sync.place === "folder" || onWindows()) {
      if (!settings.sync.folder) throw faultOf("nofolder: none chosen");
      return settings.sync.folder;
    }
    return shell("sync_icloud_folder").catch((error) => {
      throw faultOf(error);
    });
  };
  const call = async (command, args) => shell(command, { folder: await folder(), ...args }).catch((error) => {
    throw faultOf(error);
  });
  return {
    list: () => call("sync_list"),
    write: (name, text) => call("sync_write", { name, text }),
    remove: (name) => call("sync_remove", { name }),
    held: (name) => call("sync_held", { name }),
  };
}

/* A folder chosen in the system's own dialog: its path, or "" where the
   reader closed it. */
export async function chooseFolder() {
  if (!onDesktop()) return "";
  return (await shell("sync_choose_folder")) || "";
}

/* What the last sync found: `at` and `ok`, the fault's kind, the other
   devices — and this device's name in the folder and since when it syncs. */
async function readState() {
  if (!insideApp()) return {};
  try {
    return JSON.parse((await shell("read_state", { name: STATE })) || "{}") || {};
  } catch {
    return {};
  }
}

const samePage = new Set();
async function writeState(state) {
  if (!insideApp()) return;
  await shell("write_state", { name: STATE, contents: JSON.stringify(state) });
  if (!onDesktop()) {
    for (const handler of [...samePage]) handler(state);
    return;
  }
  const { emit } = await import("@tauri-apps/api/event");
  await emit(RAN, state);
}

/* What the settings show of the last sync. */
export const syncState = readState;

/* Told each time a sync ran, in any window. */
export async function onSynced(handler) {
  if (!onDesktop()) {
    samePage.add(handler);
    return () => samePage.delete(handler);
  }
  const { listen } = await import("@tauri-apps/api/event");
  return listen(RAN, (event) => handler(event.payload || {}));
}

/* A sync asked for from another window: the settings' button. */
const ASKED = "sync-asked";
export async function askSync() {
  if (!onDesktop()) {
    for (const handler of [...askedHere]) handler();
    return;
  }
  const { emit } = await import("@tauri-apps/api/event");
  await emit(ASKED);
}
const askedHere = new Set();
async function onSyncAsked(handler) {
  if (!onDesktop()) {
    askedHere.add(handler);
    return;
  }
  const { listen } = await import("@tauri-apps/api/event");
  await listen(ASKED, () => handler());
}

/* A sync asked for and waited on: resolves once it ran, rejects where it
   failed or nothing answered within half a minute. */
export function syncNow() {
  return new Promise((resolve, reject) => {
    let stop = null;
    const timer = setTimeout(() => {
      stop?.();
      reject(new Error("no answer"));
    }, 30000);
    onSynced((state) => {
      clearTimeout(timer);
      stop?.();
      if (state.ok) resolve(state);
      else reject(new Error(state.fault || "unknown"));
    }).then((stopping) => {
      stop = stopping;
      return askSync();
    });
  });
}

/* One sync: the folder's files laid over this device's own, then its own
   file written where it holds something new. What it reads and writes
   besides the folder — the settings, its state, the other windows told —
   is handed in by a test. */
const APP = { load: loadSettings, save: saveSettings, readState, writeState, told: settingsChanged };
export async function syncOnce({ store, place = placeOf, schedule, now = Date.now, app = APP } = {}) {
  const settings = await app.load();
  const state = await app.readState();
  if (!settings.sync.on) return state;
  let own = { device: state.device || newDevice(), since: state.since || now(), written: state.written || 0 };
  try {
    const where = place(settings);
    const files = await where.list();
    let found = null;
    const memory = await store.change((local) => {
      found = laidOver({ memory: local, settings, files, own, replay: schedule.replayed });
      return found.memory;
    }, { merging: true });
    /* A computer restored from another's backup writes under that one's
       name from now on no more: it takes one of its own, keeping what both
       held. */
    if (found.taken) own = { device: newDevice(), since: own.since, written: 0 };
    let shared = settings;
    if (JSON.stringify(found.settings) !== JSON.stringify(settings)) {
      const fresh = await app.load();
      let next = fresh;
      for (const [group, { of, into }] of Object.entries(SHARED)) {
        const was = JSON.stringify(of(settings));
        /* Changed by the reader meanwhile: the next sync decides. */
        if (JSON.stringify(of(found.settings)) === was || JSON.stringify(of(fresh)) !== was) continue;
        next = into(next, of(found.settings));
        next = { ...next, sync: { ...next.sync, stamps: { ...next.sync.stamps, [group]: found.settings.sync.stamps[group] } } };
      }
      shared = await app.save(next, { merging: true });
      await app.told();
    }
    if (found.taken || needsWriting(found.mine, memory, shared)) {
      const file = deviceFile({ device: own.device, system: systemName(), since: own.since, memory, settings: shared, now: now() });
      await where.write(fileName(own.device), JSON.stringify(file));
      own.written = file.written;
    }
    for (const stray of found.strays) await where.remove(stray).catch(() => {});
    /* Synced, but not all of it: iCloud holding this device's file back —
       for want of room, or for longer than a file waits after a write —
       or another device on a newer version whose file this one cannot
       read, or a file that could not be read right now (`unread`: a cloud
       folder offline, a file locked). `unsent` keeps when the file was first seen held back. */
    const held = await where.held?.(fileName(own.device)).catch(() => "");
    const waiting = held === "waiting";
    const unsent = waiting ? state.unsent ?? now() : undefined;
    let warning;
    if (held === "quota") warning = "quota";
    else if (waiting && now() - unsent >= HELD_BACK) warning = "unsent";
    else if (found.newer) warning = "newer";
    else if (found.unread || files.some((file) => file.unread)) warning = "unread";
    const troubled = warning ? (state.troubled || 0) + 1 : undefined;
    const done = { ...own, at: now(), ok: true, others: found.others, ...(waiting ? { unsent } : {}), ...(warning ? { warning, troubled } : {}) };
    await app.writeState(done);
    return done;
  } catch (error) {
    const { warning: _gone, ...before } = state;
    const failed = { ...before, ...own, at: now(), ok: false, fault: error?.kind || "unknown", detail: error?.detail || String(error?.message || "").slice(0, 80), troubled: (state.troubled || 0) + 1 };
    await app.writeState(failed);
    return failed;
  }
}

/* The window that syncs: as it starts, after a change, every minute, and
   when asked — one sync at a time, a change during one bringing another
   after it. */
export async function startSyncing({ store = createMemoryStore(), onMemoryChanged } = {}) {
  if (!insideApp()) return;
  const schedule = await createSchedule();
  let running = null;
  let again = false;
  let merging = false;
  let timer = null;
  const run = () => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      merging = true;
      const began = Date.now();
      try {
        /* A sync that failed or took long is a line in the app's journal:
           the trace of a hang points at it or rules it out. */
        const done = await syncOnce({ store, schedule });
        if (done?.ok === false) noteJournal("sync failed");
        else if (Date.now() - began > SLOW) noteJournal("sync slow");
      } finally {
        merging = false;
        running = null;
      }
      if (again) {
        again = false;
        run();
      }
    })();
    return running;
  };
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(run, AFTER_CHANGE);
  };
  let before = await loadSettings();
  run();
  await store.onChanged((memory) => {
    onMemoryChanged?.(memory);
    if (!merging) soon();
  });
  const { onSettingsChanged } = await import("./windows.js");
  await onSettingsChanged(async () => {
    const now = await loadSettings();
    const moved = JSON.stringify(now.sync) !== JSON.stringify(before.sync)
      || Object.values(SHARED).some(({ of }) => JSON.stringify(of(now)) !== JSON.stringify(of(before)));
    before = now;
    if (moved && !merging) soon();
  });
  await onSyncAsked(run);
  setInterval(() => {
    if (onPhone() && document.hidden) return;
    run();
  }, EVERY);
  /* On a phone also as it goes to the background: what was just learned
     leaves with it, in the seconds iOS still gives. */
  if (onPhone()) document.addEventListener("visibilitychange", () => run());
}
