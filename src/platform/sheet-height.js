/* Pulling the iPhone's translation sheet up to its full height.

   The sheet asks the system (`sheet_expand`), which does not always do it:
   on a phone it was seen taking the request and leaving the sheet where it
   was. So the sheet counts as pulled up only once the page has grown past
   the half height (style.css, `max-height: 560px`) — only then does *Mehr
   anzeigen* go — and where it has not grown after a moment, it asks once
   more. `ask` asks the sheet, `page` is the window whose height counts,
   `root` carries `data-sheet-expanded`. */

export const HALF_HEIGHT = 560;

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export function sheetPuller(ask, page, root, { tries = 2, settle = 700, wait = pause } = {}) {
  const tall = () => page.innerHeight > HALF_HEIGHT;
  let pulling = null;
  async function pull() {
    for (let tried = 0; tried < tries && !tall(); tried++) {
      await ask("sheet_expand").catch(() => {});
      await wait(settle);
    }
    if (tall()) root.toggleAttribute("data-sheet-expanded", true);
    return tall();
  }
  /* A word tapped while a card opens asks once, not twice. */
  return () => (pulling ??= pull().finally(() => (pulling = null)));
}
