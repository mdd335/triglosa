/* Where the settings live.

   In the app that is a file the platform picks, so no path is written down
   anywhere and Windows needs no special case. Outside the app — in a plain
   browser, which is how the display gets checked — the browser's own storage
   stands in, so the same code runs in both places.

   Whatever comes back is put through normalizeSettings first: a file from a
   newer version, or one somebody edited by hand, must not be able to break
   the app. */

import { normalizeSettings } from "../settings.js";
import { stampedSettings } from "../sync.js";
import { hasShell, shell, systemLanguages } from "./env.js";

const BROWSER_KEY = "triglosa.settings";

async function readRaw() {
  if (!hasShell()) return localStorage.getItem(BROWSER_KEY) || "";
  return shell("read_settings");
}

/* A read that fails for a moment — another window's write, a virus scanner
   holding the file — is tried again before the file is taken for lost. */
async function readSteadily() {
  for (let tries = 0; ; tries += 1) {
    try {
      return await readRaw();
    } catch (error) {
      if (tries >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

async function writeRaw(contents) {
  if (!hasShell()) return localStorage.setItem(BROWSER_KEY, contents);
  return shell("write_settings", { contents });
}

export async function loadSettings() {
  let stored = null;
  try {
    const raw = await readSteadily();
    if (raw) stored = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    /* Unreadable settings mean the defaults, not a broken window. */
  }
  /* Only a first start asks the system: once there is a file, the
     languages in it are the reader's. */
  return normalizeSettings(stored, stored ? {} : { systemLanguages: await systemLanguages() });
}

/* A shared setting the reader changed is stamped with the moment, which is
   how another device knows it is newer (sync.js). Settings laid over from
   another device (`merging`) keep that device's moments, as in memory.js:
   a stamp of this one's from before it began syncing counts for nothing,
   and would otherwise hold its value against every sync. */
export async function saveSettings(settings, { merging = false } = {}) {
  let before = null;
  try {
    const raw = await readSteadily();
    if (raw) before = normalizeSettings(JSON.parse(raw));
  } catch {
    /* Nothing to compare with: nothing is stamped. */
  }
  const next = normalizeSettings(settings);
  const clean = merging ? next : normalizeSettings(stampedSettings(before, next));
  await writeRaw(JSON.stringify(clean, null, 2) + "\n");
  return clean;
}
