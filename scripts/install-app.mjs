/* The app last built by `npm run bundle` put into /Applications, where it is
   opened and used.

   A copy that is running when the new one goes in keeps the old program in
   memory and loads everything else from the new bundle on disk as it needs
   it; the two no longer fit, and pieces fail quietly (a menu that does not
   open). So a running copy is quit first and started again afterwards,
   quietly, as at login: nothing shown, the menu bar symbol and the
   shortcuts ready. One that was not running is not started.

   The translation helper is stopped as well: it outlives the app, and a
   new app finding one still serving uses it rather than its own.

   node scripts/install-app.mjs [target triple]   (Mac only) */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "darwin") {
  console.error("install-app: the Mac only.");
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = process.argv[2];
const BUILT = join(root, "src-tauri/target", ...(target ? [target] : []), "release/bundle/macos/Triglosa.app");
const INSTALLED = "/Applications/Triglosa.app";
const PROGRAMS = `${INSTALLED}/Contents/MacOS`;

if (!existsSync(BUILT)) {
  console.error(`install-app: no build at ${BUILT}; run npm run bundle first.`);
  process.exit(1);
}

/* What runs from /Applications, and only that: a build started from
   elsewhere is not the one being replaced. */
const running = (program = "Triglosa") => {
  const found = spawnSync("pgrep", ["-f", `^${PROGRAMS}/${program}( |$)`], { encoding: "utf8" });
  return found.stdout.split("\n").filter(Boolean);
};

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const waitGone = (seconds, program) => {
  for (let i = 0; i < seconds * 10; i++) {
    if (!running(program).length) return true;
    sleep(100);
  }
  return false;
};

const wasRunning = running().length > 0;
if (wasRunning) {
  /* Asked to quit as the menu's Quit does, so the window's place is kept;
     terminated only where it does not answer. */
  spawnSync("osascript", ["-e", 'tell application id "de.mdd335.triglosa" to quit'], { stdio: "ignore" });
  if (!waitGone(10)) {
    for (const pid of running()) spawnSync("kill", ["-TERM", pid]);
    if (!waitGone(5)) {
      console.error("install-app: Triglosa did not quit; nothing was replaced.");
      process.exit(1);
    }
  }
}

for (const pid of running("translator")) spawnSync("kill", ["-TERM", pid]);
waitGone(5, "translator");

rmSync(INSTALLED, { recursive: true, force: true });
/* ditto keeps the signature's extended attributes, as dmg.mjs does. */
execFileSync("ditto", [BUILT, INSTALLED]);

if (wasRunning) {
  /* Launch Services refuses a start (-600) while it still counts the quit
     copy as running; it lets go within a few seconds. */
  let started = false;
  for (let i = 0; i < 20 && !started; i++) {
    started = spawnSync("open", ["-g", INSTALLED, "--args", "--quiet"], { stdio: "ignore" }).status === 0;
    if (!started) sleep(500);
  }
  if (!started) {
    console.error("install-app: Triglosa replaced, but it did not start again; open it by hand.");
    process.exit(1);
  }
  console.log("install-app: Triglosa replaced and started again quietly.");
} else {
  console.log("install-app: Triglosa replaced; it was not running and was not started.");
}
