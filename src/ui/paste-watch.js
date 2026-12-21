/* On a phone the clipboard's button under a new translation's field is
   greyed while nothing was copied. The system is asked only while that
   button can be seen — the app in front, the translation the area shown, a
   new translation open: at once when it comes into sight, and every moment
   while it stays, since a text copied on another device arrives without
   the app leaving the front. Asked without reading what was copied, which
   iOS would answer with its question whether the app may. */

import { areaShown } from "./phone-areas.js";

const EVERY_MS = 1500;
const BUTTON = '[data-source="clipboard"]';

/* `ask` answers "text", "picture" or "" for nothing. `refresh` is called
   wherever the button may have come into sight; it goes out of sight by
   itself, at the next moment's look. */
export function watchPaste(ask) {
  /* Until the system has answered, as if something were copied. */
  let held = true;
  let timer = null;
  const inSight = () => !document.hidden && areaShown() === "translation" && !!document.querySelector(BUTTON);

  async function look() {
    if (!inSight()) {
      clearInterval(timer);
      timer = null;
      return;
    }
    held = Boolean(await ask().catch(() => "text"));
    for (const node of document.querySelectorAll(BUTTON)) node.disabled = !held;
  }

  function refresh() {
    if (timer || !inSight()) return;
    timer = setInterval(look, EVERY_MS);
    look();
  }

  document.addEventListener("visibilitychange", () => (document.hidden ? look() : refresh()));
  return { refresh, held: () => held };
}
