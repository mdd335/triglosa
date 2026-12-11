/* The vocabulary and learning on a phone: two areas (phone-areas.js), each
   a sheet over the reading in the same page.

   A phone's app has one window, so the vocabulary cannot have one of its
   own. Each area is the computer's window's page (learn-page.js), cut in
   two (author 2026-12-03): the vocabulary its list and a word's page, with
   the buttons for a new card over the list; learning what is ready today,
   a language's page, the reviews and the stories. Each is built the first
   time its area is shown and from then on only hidden, so that it stays
   where the reader left it. A card made in either is the card sheet, laid
   over it. A list has no way back: the areas' bar is the way elsewhere. A
   word asked from a reading or a card has one, back there (`leave`), and a
   word asked from a card lies over that card until it is left. */

import { learnPage } from "./learn-page.js";

/* The page each area shows of the whole (learn-view.js). */
const PARTS = { vocabulary: "words", learning: "learning" };

const open = {};

/* Back to the lists, out of a card one lay over: for a reading handed
   over from outside, which goes to the translation's area. */
export function closeLearnSheet() {
  for (const one of Object.values(open)) if (one.over) one.under();
}

export const learnSheetOpen = (area = "vocabulary") => !!open[area] && !open[area].sheet.hidden;
export const learnSheetBuilt = (area = "vocabulary") => !!open[area];

/* The area's list, from wherever it stood (phone-areas.js). */
export function learnSheetHome(area = "vocabulary") {
  const one = open[area];
  if (!one) return;
  one.sheet.classList.remove("learn-sheet-over");
  one.over = false;
  one.page?.home();
}

/* Back under a card about to be laid over it. */
export function underCards() {
  for (const one of Object.values(open)) one.sheet.classList.remove("learn-sheet-over");
}

/* `asked`: a word's id, the reviews (REVIEW_ASKED), or "" for the list.
   `area` which of the two; `makeCard(title, card)` lays a card over it;
   `over` lays it over a card standing, which shows again as it is left;
   `leave(over)` is the way back of a word asked from outside — to the card
   it lay over, or the reading. */
export async function openLearnSheet(asked = "", { area = "vocabulary", makeCard, over = false, leave = () => {} }) {
  /* Asked again while the page is still being built (a reminder's tap
     heard twice, a symbol tapped at the same time): it waits for it. */
  if (open[area]) await open[area].ready;
  const built = open[area];
  if (built) {
    built.sheet.classList.toggle("learn-sheet-over", over);
    built.over = over;
    await built.page.open(asked);
    return;
  }
  const sheet = document.createElement("div");
  sheet.className = `settings-sheet learn-sheet${over ? " learn-sheet-over" : ""}`;
  sheet.dataset.areaSheet = area;
  const body = document.createElement("div");
  sheet.append(body);

  const opening = { sheet, page: null, over, under: () => {}, ready: null };
  open[area] = opening;
  document.body.append(sheet);
  let pageBuilt = null;
  opening.ready = new Promise((resolve) => { pageBuilt = resolve; });
  let page;
  try {
    page = await learnPage({
      root: body,
      makeCard,
      inWindow: false,
      feet: sheet,
      leave: () => {
        const wasOver = opening.over;
        opening.under();
        leave(wasOver);
      },
      leaveFromList: false,
      part: PARTS[area],
    });
  } catch (error) {
    delete open[area];
    sheet.remove();
    pageBuilt();
    throw error;
  }
  opening.page = page;
  pageBuilt();
  opening.under = () => {
    /* A field still being written in saves as it loses the focus. */
    document.activeElement?.blur?.();
    sheet.classList.remove("learn-sheet-over");
    opening.over = false;
    page.open("");
  };
  /* Built, the page stands at its list, drawn from the memory just read:
     reading it again for the list alone doubled the first tap's wait. */
  if (asked) await page.open(asked);
}
