/* On the phone every bar — a title line, the areas' bar, what stays at a
   sheet's foot — has its hairline exactly while something of the page lies
   behind it, and never otherwise (settled.md, *The iPhone*). Lost again
   and again as pages were added: each fix went into one page's classes or
   one rule, and another rule or a new page undid it elsewhere. So this
   looks at the page as drawn, in a real browser, on every page of the app
   it can reach, at rest, scrolled halfway and scrolled to the end
   (bar-lines.js says how).

   Too slow for every npm test: `npm run test:phone`, run by the commit
   check wherever the page's look or drawing changed. A page that is new
   to the phone gets its step below. Skipped where this machine has no
   Chrome. */

import test from "node:test";
import assert from "node:assert";
import { hasChrome, phonePage } from "./phone.js";
import { barLinesWrong, scrollFront } from "./bar-lines.js";
import { emptyMemory, withCard } from "../../src/memory.js";

const HOUR = 3600e3;

function memoryOf(count) {
  let memory = emptyMemory();
  for (let index = 0; index < count; index++) {
    memory = withCard(memory, { language: "es", word: `palabra ${index}`, now: Date.now() - 30 * HOUR, card: { meaning: `Wort ${index}`, note: "Eine Notiz, lang genug für eine zweite Zeile auf dem Telefon." } });
  }
  return memory;
}

/* The end of a story, as practising draws it: written by a model, which
   this test has none of, so it is drawn by the page's own view into
   learning's sheet, where the round draws it. */
const STORY_END = `(async () => {
  const { practiceView } = await import("/src/ui/practice-view.js");
  const { labels } = await import("/src/ui/labels.js");
  const memory = JSON.parse(localStorage.getItem("triglosa.memory"));
  const sentences = Array.from({ length: 14 }, (_, at) => ({
    sentence: "Ana abre el cajón y encuentra una carta antigua número " + at + ".",
    translation: "Ana öffnet die Schublade und findet einen alten Brief Nummer " + at + ".",
    words: [{ at: [4, 8], meant: [4, 10] }],
  }));
  const story = { tasks: [{ position: 0, answered: true, grades: [3] }], sentences };
  const tools = {
    canPractice: () => true, speak: () => {}, canSpeak: () => true, search: () => {}, open: () => {}, show: () => {},
    practice: new Proxy({}, { get: (_, name) => (name === "folded" ? () => new Set() : () => {}) }),
  };
  const page = practiceView({ memory, view: { language: "es", practice: true }, text: labels("de", "ios"), reader: "de",
    practice: { task: null, stories: [story] } }, tools);
  if (!page.querySelector(".practice-end-bar")) throw new Error("no ways on at the story's end");
  document.querySelector("[data-area-sheet=learning]:not([hidden]) .learn-window").replaceChildren(page);
})()`;

const click = (selector) => `(() => {
  const node = [...document.querySelectorAll(${JSON.stringify(selector)})].find((one) => one.getClientRects().length);
  if (!node) throw new Error("nothing to tap: " + ${JSON.stringify(selector)});
  node.click();
})()`;

/* Each page: its name and how it is reached from the one before. */
const PAGES = [
  ["the reading, empty", null],
  ["the reading with a long text", `(() => {
    const field = document.querySelector("#draft");
    field.value = ${JSON.stringify("Una frase bastante larga para llenar la pantalla del teléfono. ".repeat(40))};
    field.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector("#translate").click();
  })()`],
  ["the vocabulary's list", click(".phone-area[data-area=vocabulary]")],
  ["a word", click(".learn-sheet:not([hidden]) .learn-row")],
  ["the vocabulary's list again", click(".learn-sheet:not([hidden]) .way-back")],
  ["learning's start", click(".phone-area[data-area=learning]")],
  ["a language's page", click(".learn-sheet:not([hidden]) .learn-today-row")],
  ["the reviews", click(".learn-sheet:not([hidden]) .learn-way button[data-icon=review]")],
  ["the language's page again", click(".learn-sheet:not([hidden]) .way-back")],
  ["the story's end", STORY_END],
  ["the settings' list", click(".phone-area[data-area=settings]")],
  ...["languages", "model", "learning", "cards", "sync", "about"].flatMap((key) => [
    [`the settings' page ${key}`, click(`.settings-sheet:not([hidden]) .settings-entry[data-page=${key}]`)],
    [`the settings' list after ${key}`, click(".settings-sheet:not([hidden]) .way-back")],
  ]),
  ["the first steps", `${click(".settings-sheet:not([hidden]) .settings-entry[data-page=about]")}; ${click(".welcome-again")}`],
  ["the first steps put away", click(".phone-sheet [data-back]")],
  ["the vocabulary for a new card", click(".phone-area[data-area=vocabulary]")],
  ["a new card", click(".phone-area[data-area=vocabulary] + .phone-area-action")],
];

/* Pages too short to scroll on a phone: checked all the same, for a line
   that stands with nothing behind it. */
const SHORT = new Set(["the reading, empty", "a word", "learning's start", "the reviews", "the settings' page cards"]);

/* What the page threw, with where in the source it was thrown: the
   first line of the stack that names a file, the server's address left
   out. */
function thrown(error) {
  const [message, ...stack] = error.split("\n");
  const frame = stack.map((line) => line.match(/at (?:(\S+) \()?\S*?\/(src\/[^\s)]+?):(\d+):\d+/)).find(Boolean);
  return frame ? `${message} (${frame[1] ? `${frame[1]}, ` : ""}${frame[2]}:${frame[3]})` : message;
}

/* Walks every page at `size`; where `scrolls`, a page that does not scroll
   is a page not checked, so said. */
async function walk(size, scrolls) {
  const page = await phonePage({ size, storage: {
    "triglosa.settings": JSON.stringify({ languages: ["de", "es"], welcome: false, stats: false }),
    "triglosa.memory": JSON.stringify(memoryOf(30)),
  } });
  const wrong = [];
  try {
    for (const [name, step] of PAGES) {
      if (step) {
        try {
          await page.run(step);
        } catch (error) {
          wrong.push(`${name}: could not be reached (${error.message.split("\n")[0]})`);
          continue;
        }
        await page.sleep(350);
      }
      let room = 0;
      for (const where of [0, 0.5, 1, 0]) {
        room = Math.max(room, await page.run(`(${scrollFront})(${where})`));
        await page.sleep(80);
        for (const one of await page.run(`(${barLinesWrong})()`)) wrong.push(`${name}: ${one}`);
      }
      if (scrolls && !room && !SHORT.has(name)) wrong.push(`${name}: nothing scrolls, so nothing was checked`);
    }
    for (const error of page.errors) wrong.push(`the page threw: ${thrown(error)}`);
  } finally {
    await page.close();
  }
  return wrong.map((one) => `${size.join("×")}, ${one}`);
}

test("on the phone every bar has its line exactly while something lies behind it", { skip: !hasChrome() && "no Chrome here", timeout: 180e3 }, async () => {
  /* A phone so short that every page scrolls. */
  const wrong = await walk([375, 480], true);
  assert.deepStrictEqual(wrong, [], `\n${wrong.join("\n")}`);
});

test("on a phone of ordinary height no bar has a line where nothing scrolls behind it", { skip: !hasChrome() && "no Chrome here", timeout: 180e3 }, async () => {
  /* Most pages fit here: the lines a short page must not have. */
  const wrong = await walk([390, 844], false);
  assert.deepStrictEqual(wrong, [], `\n${wrong.join("\n")}`);
});
