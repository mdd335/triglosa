/* The symbols on the buttons in a reading, and beside the settings' pages.

   Drawn rather than fetched: an icon font is a dependency and a network
   request, and six paths are smaller than either. All of them are strokes on
   a 16 px square in the current colour, so a button in either colour scheme
   needs no second version.

   The word each one stands for is not here — it comes from labels.js and
   reaches the button as its accessible name and as the label shown under it
   on hover, so a symbol nobody recognises is one hover away from saying what
   it does. */

const PATHS = {
  /* The translation's area on a phone and the translations' page in the
     settings: three lines, one a language, a chain down: the first
     reaching into the middle one on the left with a small rounded point,
     the middle one into the last on the right, each edge open where a point
     comes in (author 2026-11-25, drawn from their sketch). */
  reading: '<path d="M2.9 1.4H13.1a1.4 1.4 0 0 1 0 2.8H8.4Q7.8 4.2 7.54 4.74L6.72 6.44Q6.5 6.9 6.28 6.44L5.46 4.74Q5.2 4.2 4.6 4.2H2.9a1.4 1.4 0 0 1 0-2.8z"/>'
    + '<path d="M8.9 6.6H13.1a1.4 1.4 0 0 1 0 2.8H11.4Q10.8 9.4 10.54 9.94L9.72 11.64Q9.5 12.1 9.28 11.64L8.46 9.94Q8.2 9.4 7.6 9.4H2.9a1.4 1.4 0 0 1 0-2.8H4.1"/>'
    + '<path d="M11.9 11.8H13.1a1.4 1.4 0 0 1 0 2.8H2.9a1.4 1.4 0 0 1 0-2.8H7.1"/>',
  /* The arrow the rows use between a form and its base: this becomes that. */
  translate: '<path d="M2.5 8h10M9 4.5 12.5 8 9 11.5"/>',
  /* A pencil: changing what stands there. */
  edit: '<path d="M11.2 2.6 13.4 4.8 5.6 12.6 3 13l.4-2.6z"/>',
  /* Two sheets, the front one at the bottom left; of the one behind only
     its edges at the top and the right, as far from the front one on both
     sides, its corners whole and its edges cut off square where they end,
     short of it — drawn as the
     vocabulary's stack is (author 2026-11-23); a tenth smaller than it
     was, or it stood out among the symbols beside it (author 2026-11-25). */
  copy: '<rect x="2.51" y="5.57" width="7.92" height="7.92" rx="1.44"/>'
    + '<path stroke-linecap="butt" d="M5.48 4.04a1.44 1.44 0 0 1 1.44-1.44h5.04a1.44 1.44 0 0 1 1.44 1.44v5.04a1.44 1.44 0 0 1-1.44 1.44"/>',
  /* An arrow running into a text cursor: this text, where the cursor is. */
  insert: '<path d="M2.5 8h6.5M6.5 5.5 9 8l-2.5 2.5"/><path d="M12 3.5v9M10.8 3.5h2.4M10.8 12.5h2.4"/>',
  /* A person with a small clock at their side: what a conjugation changes,
     who and when (author 2026-11-12; a table said nothing on a phone, where
     no hover names it). */
  conjugation: '<circle cx="6.2" cy="4.6" r="2.3"/>'
    + '<path d="M1.8 13.6c0-2.6 2-4.4 4.4-4.4 1 0 1.9.3 2.6.8"/>'
    + '<circle cx="11.6" cy="11.4" r="3"/><path d="M11.6 9.9v1.5l1 .7"/>',
  /* A mountain of two peaks, every corner soft, a flag on the higher
     one: a summit reached word by word (author 2026-12-03, in place of a
     graduate's cap). The flag lights up while cards are ready
     (`learn-flag`). */
  learn: '<path d="M2.73 11.49L5.34 6.63Q6 5.4 6.67 6.63L7.93 8.95Q8.5 10 9.19 9.02L9.8 8.15Q10.6 7 11.3 8.21L13.2 11.52Q14.4 13.6 12 13.6H4Q1.6 13.6 2.73 11.49Z"/>'
    + '<path d="M6 6V1.6"/><path class="learn-flag" fill="currentColor" d="M6 1.6l2.6 1.2L6 4z"/>',
  /* A bin: off the list. */
  remove: '<path d="M3 4.5h10M6.3 4.5V3h3.4v1.5M4.4 4.5l.6 8.5h6l.6-8.5"/>',
  /* A loudspeaker with one wave in front of it: the word said aloud. */
  speak: '<path d="M2.5 6.2h2.2L8 3.5v9L4.7 9.8H2.5z"/><path d="M10.6 5.6a3.4 3.4 0 0 1 0 4.8M12.4 3.9a5.8 5.8 0 0 1 0 8.2"/>',
  /* The same loudspeaker with a cross in place of its waves (author
     2026-12-18, of five drafts): words not said by themselves in the
     reviews. */
  speakOff: '<path d="M2.5 6.2h2.2L8 3.5v9L4.7 9.8H2.5z"/><path d="m10.6 6.2 3.6 3.6M14.2 6.2l-3.6 3.6"/>',
  /* A magnifying glass: the web search. */
  search: '<circle cx="7" cy="7" r="4.3"/><path d="m10.2 10.2 3.3 3.3"/>',
  /* A clipboard, its clip across the board's top edge: what was copied, as
     the Control Center's controls badge it (author 2026-11-13). The board's
     edge stops at the clip, which would otherwise show it through. */
  paste: '<path d="M10.4 3h1a1.6 1.6 0 0 1 1.6 1.6v8.3a1.6 1.6 0 0 1-1.6 1.6H4.6A1.6 1.6 0 0 1 3 12.9V4.6A1.6 1.6 0 0 1 4.6 3h1"/>'
    + '<rect x="5.6" y="1.6" width="4.8" height="2.8" rx="0.9"/>',
  /* A card cut across the middle: a front and a back, which is what a
     flashcard is and what the layer it opens shows. It may not look like the
     copy symbol, which stands in the same row. */
  card: '<rect x="2.2" y="4" width="11.6" height="8" rx="1.6"/><path d="M2.2 8h11.6"/>',
  /* The vocabulary: the card with one more behind it, at the top right, as
     the copy symbol's sheets stand (author 2026-11-23) — a stack of the
     reader's cards. Also a reading's card button where the word's card is
     kept: it lies in the stack. */
  vocabulary: '<rect x="1.2" y="6" width="10" height="7.2" rx="1.6"/><path d="M1.2 9.6h10"/>'
    + '<path stroke-linecap="butt" d="M4.5 4.3a1.6 1.6 0 0 1 1.6-1.6h6.8a1.6 1.6 0 0 1 1.6 1.6v4a1.6 1.6 0 0 1-1.6 1.6"/>',
  /* The two chevrons the title bar steps through the kept readings with, and
     a look-up through the words one synonym led to another. */
  previous: '<path d="M10 3.5 5.5 8l4.5 4.5"/>',
  /* A translation's fold: pointing down while its text stands under it, and
     sideways — the "next" chevron — once it is folded away. */
  open: '<path d="M3.5 6 8 10.5 12.5 6"/>',
  next: '<path d="M6 3.5 10.5 8 6 12.5"/>',
  /* A cross: the way out of the card. It stands where a window's own close
     button stands, at the top right, and the two written buttons below are
     then only the two that do something. */
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  /* A wave, between the cross and the tick: known with trouble. */
  unsure: '<path d="M2 8.5c1.5-2.4 3-2.4 4 0s2.5 2.4 4 0 2.5-2.4 4 0"/>',
  /* Two arrows out to opposite corners, as the system draws "larger": the
     translation sheet pulled up to its full height. */
  expand: '<path d="M9.5 2.5h4v4M13.5 2.5 9.2 6.8M6.5 13.5h-4v-4M2.5 13.5l4.3-4.3"/>',
  /* A pushpin, its body a part of its own: pinned, it fills in. */
  pin: '<path class="pin-body" d="M5.5 2.5h5M6.6 2.5v3.8L4.5 9.5h7L9.4 6.3V2.5"/><path d="M8 9.5v4"/>',
  /* An eye struck through: a word no longer shown among the terms. */
  hide: '<path d="M1.8 8s2.3-4.1 6.2-4.1S14.2 8 14.2 8s-2.3 4.1-6.2 4.1S1.8 8 1.8 8z"/><circle cx="8" cy="8" r="1.7"/><path d="M3.2 13 12.8 3"/>',
  /* One less, beside the plus (a phone's count of sentences). */
  minus: '<path d="M3 8h10"/>',
  /* A plus: one more of something, where the row it ends holds them. */
  add: '<path d="M8 3v10M3 8h10"/>',
  /* Two four-pointed sparkles, a large one and a small one: the card
     rewritten by the model, in the sign most programs now use for that. */
  improve: '<path d="M6.2 4.4c1.2 3.7 1.2 3.7 4.9 4.9-3.7 1.2-3.7 1.2-4.9 4.9-1.2-3.7-1.2-3.7-4.9-4.9 3.7-1.2 3.7-1.2 4.9-4.9z"/>'
    + '<path d="M12.3 1.2c.65 1.95.65 1.95 2.6 2.6-1.95.65-1.95.65-2.6 2.6-.65-1.95-.65-1.95-2.6-2.6 1.95-.65 1.95-.65 2.6-2.6z"/>',
  /* An arrow turning back on itself: the card as it was before. */
  undo: '<path d="M5.5 3.8 2.6 6.7l2.9 2.9"/><path d="M2.6 6.7h7.2a3.4 3.4 0 0 1 0 6.8H7"/>',
  /* Lines of text with a plus: the longer explanation. */
  more: '<path d="M2.5 4h11M2.5 7.5h11M2.5 11h5.5"/><path d="M12 9.5v5M9.5 12h5"/>',
  /* A row's further actions on a phone: three dots across, as the system
     draws its own menu buttons. */
  ellipsis: '<g fill="currentColor" stroke="none"><circle cx="3.2" cy="8" r="1.25"/><circle cx="8" cy="8" r="1.25"/><circle cx="12.8" cy="8" r="1.25"/></g>',
  /* A speech bubble with a tick, its point the rounded one of the
     translation's lines: feedback on the reader's answer in practising
     sentences (author 2026-12-01). */
  feedback: '<path d="M3.8 2H12.2a2.4 2.4 0 0 1 2.4 2.4v4a2.4 2.4 0 0 1-2.4 2.4H7.2Q6.6 10.8 6.34 11.34L5.52 13.04Q5.3 13.5 5.08 13.04L4.26 11.34Q4 10.8 3.8 10.8a2.4 2.4 0 0 1-2.4-2.4v-4A2.4 2.4 0 0 1 3.8 2z"/><path d="M5.6 6.5l1.6 1.5 3.2-3.2"/>',
  /* The reviews in cards: a card, as the card symbol draws it, with a tick
     — asked and known (author 2026-11-17). */
  review: '<rect x="1.4" y="3.3" width="13.2" height="9.4" rx="1.8"/><path d="M5.2 8.1 7.1 9.9 10.6 6.3"/>',
  /* The reviews in sentences, a little story: an open book
     (author 2026-11-17). Drawn on its own 24-unit grid, scaled
     into the square, its stroke kept. */
  story: '<g transform="translate(-1 -1) scale(0.75)"><path vector-effect="non-scaling-stroke" d="M3.6 6.8Q3.6 4.6 5.69 5.3L11.24 7.15Q12 7.4 12.76 7.15L18.31 5.3Q20.4 4.6 20.4 6.8L20.4 14.4Q20.4 16.6 18.31 17.3L13.71 18.83Q12 19.4 10.29 18.83L5.69 17.3Q3.6 16.6 3.6 14.4Z"/><path vector-effect="non-scaling-stroke" d="M12 8.3 12 17.4"/></g>',
  /* A quotation mark with a plus: one more example sentence under the longer
     explanation. */
  example: '<path d="M2.5 9.2c0-3.1 1.4-4.8 3.4-5.4"/><rect x="2.5" y="8.8" width="3.2" height="3.4" rx="0.6"/>'
    /* The same plus as the longer explanation carries, in the same place:
       the two buttons stand side by side and both add something. */
    + '<path d="M12 9.5v5M9.5 12h5"/>',
  /* A chevron up over a chevron down: a list to choose from, the way the
     system draws a pop-up button. Two chevrons and not one, since a single
     one in a heading means a fold. */
  choose: '<path d="M5 6.2 8 3.4l3 2.8M5 9.8l3 2.8 3-2.8"/>',
  /* An arrow up beside an arrow down: the order of a list. */
  /* Three lines growing shorter downwards, as the phone's own filter. */
  filter: '<path d="M2.5 4.5h11M4.5 8h7M6.5 11.5h3"/>',
  /* Two arrows passing, as two rows change places. */
  /* Nearly equal, as a dictionary marks a word of like meaning: the
     related words' sign in place of their name (author 2026-11-27). */
  synonyms: '<path d="M3 6.4c1.6-1.4 3.4-1.4 5 0s3.4 1.4 5 0M3 10.6c1.6-1.4 3.4-1.4 5 0s3.4 1.4 5 0"/>',
  /* The sign for unequal: not this word, though its meaning is the same. */
  notThis: '<path d="M3 6h10M3 10h10M10.6 3.4 5.4 12.6"/>',
  /* Two arrows passing: a word easily mixed up with another written all
     but alike — apart from ≠, which names another word of the same
     meaning (author 2026-12-21). */
  mixedUp: '<path d="M3 5.5h10M10.5 3 13 5.5 10.5 8M13 10.5H3M5.5 8 3 10.5 5.5 13"/>',
  swap: '<path d="M5 3.5v9M2.8 10.3 5 12.5l2.2-2.2M11 12.5v-9M8.8 5.7 11 3.5l2.2 2.2"/>',
  sort: '<path d="M5 12.5v-9M2.8 5.7 5 3.5l2.2 2.2M11 3.5v9M8.8 10.3 11 12.5l2.2-2.2"/>',
  /* A globe with a plus: one more language — a reading's third panel, a
     card's third language (author 2026-11-22). The plus in the place the
     longer explanation's and an example's carry theirs; apart from the
     title bar's plus, which is a blank sheet. */
  /* The globe as large as the languages' page's, open where the plus
     stands in front of it, as the explanation's lines stop short of
     theirs. */
  addPanel: '<path d="M7.2 12.4A5.2 5.2 0 1 1 12.4 7.2"/><path d="M2 7.2h10.4M7.2 2c-2 2.9-2 7.5 0 10.4M7.2 2c2 2.9 2 7.5 0 10.4"/>'
    + '<path d="M12 9.5v5M9.5 12h5"/>',
  /* A camera, its body and the bump on it rounded as the photos' frame
     beside it: a photograph's text, taken now. */
  camera: '<path d="M3.6 4.6h1.6l1-1.6c.2-.3.5-.4.8-.4h2c.3 0 .6.1.8.4l1 1.6h1.6a1.8 1.8 0 0 1 1.8 1.8v5.2a1.8 1.8 0 0 1-1.8 1.8H3.6a1.8 1.8 0 0 1-1.8-1.8V6.4a1.8 1.8 0 0 1 1.8-1.8z"/>'
    + '<circle cx="8" cy="8.9" r="2.3"/>',
  /* A picture with a hill and a sun: one from the photo library. */
  photos: '<rect x="2.2" y="3" width="11.6" height="10" rx="1.6"/><path d="m2.6 11.4 3.4-3.4 2.6 2.6 1.6-1.6 3.2 3.2"/><circle cx="10.6" cy="6" r="1"/>',
  /* A folder: a picture from the Files app. */
  files: '<path d="M2 4.6c0-.7.5-1.2 1.2-1.2h3l1.4 1.6h5.2c.7 0 1.2.5 1.2 1.2v6c0 .7-.5 1.2-1.2 1.2H3.2c-.7 0-1.2-.5-1.2-1.2z"/>',
  /* A card with a star on it, as Anki's own symbol has one: the card into
     its deck, or the deck to choose. */
  anki: '<rect x="2" y="2" width="12" height="12" rx="2.6"/><path d="M8.00 4.35L9.03 7.03 11.90 7.18 9.66 8.99 10.41 11.77 8.00 10.20 5.59 11.77 6.34 8.99 4.10 7.18 6.97 7.03z"/>',
  /* A gear of eight teeth: the settings (author 2026-11-25: the spoked
     one read as a ship's wheel). */
  settings: '<path d="M6.71 3.17L6.85 1.5A6.6 6.6 0 0 1 9.15 1.5L9.29 3.17A5 5 0 0 1 10.5 3.67L11.79 2.59A6.6 6.6 0 0 1 13.41 4.21L12.33 5.5A5 5 0 0 1 12.83 6.71L14.5 6.85A6.6 6.6 0 0 1 14.5 9.15L12.83 9.29A5 5 0 0 1 12.33 10.5L13.41 11.79A6.6 6.6 0 0 1 11.79 13.41L10.5 12.33A5 5 0 0 1 9.29 12.83L9.15 14.5A6.6 6.6 0 0 1 6.85 14.5L6.71 12.83A5 5 0 0 1 5.5 12.33L4.21 13.41A6.6 6.6 0 0 1 2.59 11.79L3.67 10.5A5 5 0 0 1 3.17 9.29L1.5 9.15A6.6 6.6 0 0 1 1.5 6.85L3.17 6.71A5 5 0 0 1 3.67 5.5L2.59 4.21A6.6 6.6 0 0 1 4.21 2.59L5.5 3.67A5 5 0 0 1 6.71 3.17Z"/><circle cx="8" cy="8" r="2.1"/>',
  /* What a button shows for a moment once it has done its work. */
  done: '<path d="m3.5 8.4 3 3 6-6.8"/>',
  /* The root sign: the word's root, its base form (author 2026-11-23). */
  baseForm: '<path d="M1.8 8.6h1.8l2 4.6 2.7-10.4h5.9v2"/>',
  /* The tick of a corrected word, as wide as the other lines' symbols
     beside it under a card's word. */
  corrected: '<path d="m2.6 8.4 3.7 3.8 7.1-8.2"/>',
  /* A little ghost: a word that keeps coming back (author 2026-11-17). */
  forgotten: '<path d="M4 13.6V7.4a4 4 0 0 1 8 0v6.2l-1.4-1.1-1.3 1.1L8 12.5l-1.3 1.1-1.3-1.1z"/><path d="M6.6 7.3v.4M9.4 7.3v.4"/>',

  /* The settings' pages, in the list beside them. A globe: the languages. */
  languages: '<circle cx="8" cy="8" r="5.6"/>'
    + '<path d="M2.4 8h11.2M8 2.4c-2.1 3-2.1 8.2 0 11.2M8 2.4c2.1 3 2.1 8.2 0 11.2"/>',
  /* A list with its marks: the rows a reading lists. */
  sections: '<path d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5M2.6 4.5h.4M2.6 8h.4M2.6 11.5h.4"/>',
  /* A window with its title bar. */
  /* A phone with its home bar: how the app looks, on the iPhone, where
     the page has no window. */
  phone: '<rect x="4" y="1.8" width="8" height="12.4" rx="1.8"/><path d="M7 12.2h2"/>',
  window: '<rect x="2" y="3" width="12" height="10" rx="1.6"/><path d="M2 6h12"/>',
  /* A keyboard. */
  keyboard: '<rect x="1.6" y="4" width="12.8" height="8" rx="1.5"/>'
    + '<path d="M4.2 6.7h.4M6.7 6.7h.4M9.2 6.7h.4M11.7 6.7h.4M5.2 9.4h5.6"/>',
  /* Two arrows round each other: the devices kept alike. */
  sync: '<path d="M12.9 6.2A5.1 5.1 0 0 0 3.4 5.2"/><path d="M3.1 2.6v2.8h2.8"/><path d="M3.1 9.8a5.1 5.1 0 0 0 9.5 1"/><path d="M12.9 13.4v-2.8h-2.8"/>',
  /* A triangle with an exclamation mark, every corner soft: something
     here needs the reader (syncing that keeps failing). */
  warning: '<path d="M6.9 3.5Q8 1.7 9.1 3.5L14.3 12.4Q15.3 14.3 13.2 14.3H2.8Q0.7 14.3 1.7 12.4Z"/><path d="M8 6.9v3M8 12h.01"/>',
  /* A circled i: about the app. */
  about: '<circle cx="8" cy="8" r="5.6"/><path d="M8 7.4v3.6M8 5.1h.01"/>',
  /* A heart: the boxes asking a favour (rating, feedback, the anonymous count). */
  heart: '<path d="M8 13.4S2.4 10.1 2.4 6.1A2.8 2.8 0 0 1 8 4.9a2.8 2.8 0 0 1 5.6 1.2C13.6 10.1 8 13.4 8 13.4z"/>',
};

/* A symbol's drawing alone, for the title bar's buttons, which are written
   as markup with a stroke of their own (app.js). */
export const iconPaths = (name) => PATHS[name] || "";

/* One <svg>, built as a node rather than as a string: the button it goes into
   is a node too, and nothing here ever touches innerHTML with something that
   came from outside this file. */
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.4");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  /* The word beside it is the accessible name; the drawing is decoration. */
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = PATHS[name] || "";
  return svg;
}

