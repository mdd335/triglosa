/* Syncing: the reader's devices meet in one folder — the app's own in
   iCloud Drive, or one the reader chose, which Dropbox, OneDrive or
   Syncthing keep alike — and each lays the others' copies over its own.

   Each device writes one file of its own there and only reads the others',
   so no two devices ever write the same file and no service has to choose
   between two versions of it. The file holds everything the device has,
   the others' answers included: whichever file a device reads last, it has
   them all. What a copy is and how two become one is decided here and in
   memory.js (`merge`); where the files lie and how they are read is the
   platform's (platform/sync.js), so a later way — a server of Triglosa's
   own — only takes the files elsewhere.

   Shared besides the vocabulary: the reader's languages and levels, the
   rules of each language's reviews, and whether learned words leave the
   terms. Nothing a reader may well want otherwise on another device — how
   long a practice story is, which sections a reading shows (author
   2026-11-25) — nor the AI model and its key, the shortcuts, the window. */

import { merge, normalizeMemory, withMeaningLanguages } from "./memory.js";
import { normalizeSettings } from "./settings.js";

export const FORMAT = 2;

/* The settings shared, in groups: a group is taken whole from the device
   that changed it last, so a language's level never arrives without the
   language. */
export const SHARED = {
  languages: {
    of: (settings) => ({ languages: settings.languages, moreLanguages: settings.moreLanguages || [], levels: settings.levels }),
    /* A device of an older version sends no further languages: they stay. */
    into: (settings, value) => ({ ...settings, languages: value.languages, levels: value.levels,
      moreLanguages: Array.isArray(value.moreLanguages) ? value.moreLanguages : settings.moreLanguages }),
  },
  learning: {
    of: (settings) => ({ languages: settings.learn.languages, autoHide: settings.learn.autoHide, cardExamples: settings.learn.cardExamples }),
    /* A device of an older version sends no `cardExamples`: it stays. */
    into: (settings, value) => ({ ...settings, learn: { ...settings.learn, languages: value.languages, autoHide: value.autoHide,
      cardExamples: typeof value.cardExamples === "boolean" ? value.cardExamples : settings.learn.cardExamples } }),
  },
};

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* The groups the reader changed between the settings as the file has them
   (`before`) and as they are saved (`after`), stamped with the moment —
   after the group's last stamp, so that a clock running behind still
   stamps it later. A group stamped later than the file was laid over from
   another device and keeps that device's stamp; one stamped earlier comes
   from a window that read the file before a sync changed it, and keeps
   what the sync wrote. */
export function stampedSettings(before, after, now = Date.now()) {
  if (!before) return after;
  const was = before.sync?.stamps || {};
  const stamps = { ...(after.sync?.stamps || {}) };
  let next = after;
  let moved = false;
  for (const [group, { of, into }] of Object.entries(SHARED)) {
    const given = stamps[group] || 0;
    const known = was[group] || 0;
    if (given > known) continue;
    if (given < known) {
      next = into(next, of(before));
      stamps[group] = known;
      moved = true;
    } else if (!same(of(before), of(next))) {
      stamps[group] = Math.max(now, known + 1);
      moved = true;
    }
  }
  return moved ? { ...next, sync: { ...next.sync, stamps } } : after;
}

/* The file a device writes: who it is, since when it syncs, and what it
   holds. */
export function deviceFile({ device, system, since, memory, settings, now = Date.now() }) {
  const shared = {};
  for (const [group, { of }] of Object.entries(SHARED)) shared[group] = { value: of(settings), at: settings.sync?.stamps?.[group] || 0 };
  return { app: "Triglosa", format: FORMAT, device, system, since, written: now, memory, settings: shared };
}

export const fileName = (device) => `${device}.json`;

/* A device's file by its name, also as a service copies it beside itself:
   "abc….json", "abc… (Conflicted copy …).json", "abc…-DESKTOP.json". */
const DEVICE_NAME = /^[a-km-np-z2-9]{12}(?![a-z0-9]).*\.json$/;

/* A file of the folder as a device's copy, or null: anything else lying
   there, a file of a newer format, one written half. */
export function readDeviceFile(text) {
  let file;
  try {
    file = JSON.parse(String(text).replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
  if (!file || file.app !== "Triglosa" || typeof file.device !== "string" || !file.device) return null;
  /* Written by a newer version, in a shape this one does not know: not
     read, but said, so the reader can update. */
  if (file.format !== FORMAT) return Number(file.format) > FORMAT ? { newer: true } : null;
  return {
    device: file.device,
    system: typeof file.system === "string" ? file.system : "",
    since: Number(file.since) || 0,
    written: Number(file.written) || 0,
    memory: normalizeMemory(file.memory),
    settings: file.settings && typeof file.settings === "object" ? file.settings : {},
  };
}

/* A new device's name in the folder: random, so that nothing about the
   reader or the device is in it. */
export function newDevice(random = Math.random) {
  const letters = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from({ length: 12 }, () => letters[Math.floor(random() * letters.length)]).join("");
}

/* Everything the folder holds laid over this device's own: the memory, the
   shared settings, and what became of the files.

   `files` are the folder's ({ name, text }); `own` is this device —
   `device`, `since`, and `written`, the moment its own file was last
   written. Hands back the memory and settings to keep, the other devices
   seen, the copies of this device's file a service made beside it
   (`strays`, to take away once laid over), and `taken` where another
   device writes under this one's name — a computer restored from another's
   backup — which then needs a name of its own; `newer` where a device on a
   newer version wrote a file this one cannot read. */
export function laidOver({ memory, settings, files, own, replay }) {
  /* This device's cards say their meanings' language before another
     device's first language can come in, and those of a device on an older
     version, which says none, take the one shared after. */
  let next = withMeaningLanguages(memory, settings?.languages?.[0]);
  let shared = settings;
  const others = [];
  const strays = [];
  let taken = false;
  let newer = false;
  let unread = false;
  let mine = null;
  for (const { name, text } of files) {
    const file = readDeviceFile(text);
    /* Another device's file that does not read — written half, empty, not
       yet downloaded by the service — is that device for a while hidden,
       and said as unread; anything else lying in the folder is not ours. */
    if (!file && DEVICE_NAME.test(name) && !name.startsWith(own.device)) unread = true;
    if (!file) continue;
    if (file.newer) {
      newer = true;
      continue;
    }
    if (file.device === own.device) {
      if (name === fileName(own.device)) {
        mine = file;
        /* Newer than what this device wrote last: another one writes here.
           Older — the folder chosen again after another, a service that
           gave back an old version — is this device's own copy gone
           behind: laid over like any other, then written anew. */
        if (own.written && file.written > own.written) taken = true;
        else if (file.written === own.written || !own.written) continue;
      } else {
        strays.push(name);
      }
    } else {
      /* A service's copies of a device's file (a conflict, a copy made
         beside it) are one device: the newest says when it last changed. */
      const seen = others.findIndex((one) => one.device === file.device);
      const one = { device: file.device, system: file.system, since: file.since, written: file.written };
      if (seen < 0) others.push(one);
      else if (one.written > others[seen].written) others[seen] = one;
    }
    next = merge(next, file.memory, { replay });
    shared = withShared(shared, file, own);
  }
  next = withMeaningLanguages(next, shared?.languages?.[0]);
  /* Nothing new from the others: the memory as it was, so that nothing is
     written and no window draws again under the reader's hands. */
  if (same(next, memory)) next = memory;
  return { memory: next, settings: shared, others, strays, taken, mine, newer, unread };
}

/* A group's stamp counts only from the moment its device began syncing: a
   change made before, in the first steps of a new device, is older than
   any change of a device that has been syncing. */
const counted = (at, since) => ((Number(at) || 0) >= (Number(since) || 0) ? Number(at) || 0 : 0);

/* The shared settings of another device's file, group by group where they
   are newer. Where neither device changed a group since syncing began,
   the device that syncs longer keeps its own: a device joining takes the
   reader's languages from the one that was there first. */
function withShared(settings, file, own) {
  let next = settings;
  for (const [group, { of, into }] of Object.entries(SHARED)) {
    const theirs = file.settings[group];
    if (!theirs || typeof theirs.value !== "object" || !theirs.value) continue;
    const at = counted(theirs.at, file.since);
    const mine = counted(next.sync?.stamps?.[group], own.since);
    const first = (file.since || Infinity) < (own.since || Infinity);
    if (at < mine || (at === mine && !first)) continue;
    /* Compared as it would be kept here: another version's file leaves
       things out or has them in another shape, and would otherwise count
       as something new every time. */
    const laid = into(next, theirs.value);
    if (same(of(next), of(normalizeSettings(laid)))) continue;
    next = laid;
    next = { ...next, sync: { ...next.sync, stamps: { ...(next.sync?.stamps || {}), [group]: at } } };
  }
  return next;
}

/* Whether this device's file must be written: it is not there yet, or it
   holds something else than this device now has. */
export function needsWriting(mine, memory, settings) {
  if (!mine) return true;
  const shared = deviceFile({ device: "", memory, settings }).settings;
  return !same(mine.memory, normalizeMemory(memory)) || !same(mine.settings, shared);
}
