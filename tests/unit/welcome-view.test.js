/* The first steps, drawn into a document of their own: what a reader of each
   system is told, and what the box and the buttons do. */

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.CustomEvent = dom.window.CustomEvent;

const { welcomeView } = await import("../../src/ui/welcome-view.js");
const { INTERFACE_LANGUAGES, labels } = await import("../../src/ui/labels.js");
const { exampleView } = await import("../../src/ui/example-view.js");
const { exampleSettings, exampleState, exampleTools, linksFit } = await import("../../src/ui/example-reading.js");
const { renderReading } = await import("../../src/ui/reading-view.js");
const { glanceAnswer } = await import("../../src/ui/glance-view.js");
const { HOLD } = await import("../../src/ui/marking.js");

const draw = (code, system, more = {}, handlers = {}) => welcomeView(
  { text: labels(code, system), system, key: system === "windows" ? "Ctrl+Alt+T" : "⌃⌥T", permission: false, hidden: false, ...more },
  handlers,
);
const steps = (view) => [...view.querySelectorAll(".welcome-steps li")].map((item) => item.textContent);

test("Windows is told about the arrow and the right click, and nothing of the Mac's", () => {
  for (const code of INTERFACE_LANGUAGES) {
    const said = steps(draw(code, "windows"));
    assert.strictEqual(said.length, 4, code);
    assert.ok(said[0].includes("(^)"), code);
    assert.ok(said[3].includes("Ctrl+Alt+T"), code);
    assert.doesNotMatch(said.join(" "), /macOS|⌘|Apple/, code);
  }
});

test("a Mac without the permission is told to copy, and of the permission as a fifth step", () => {
  for (const code of INTERFACE_LANGUAGES) {
    const said = steps(draw(code, "mac"));
    assert.strictEqual(said.length, 5, code);
    assert.ok(!said[0].includes("(^)"), code);
    assert.ok(said[3].includes("⌘C") && said[3].includes("⌃⌥T"), code);
    assert.match(said[4], /macOS/, code);
  }
});

test("the permission's step names it as the reader's macOS does", () => {
  for (const code of INTERFACE_LANGUAGES) {
    const names = labels(code, "mac").permissionNames;
    for (const pane of Object.keys(names)) {
      const step = steps(draw(code, "mac", { pane }))[4];
      assert.ok(step.includes(names[pane]), `${code} ${pane}`);
      for (const other of Object.keys(names).filter((one) => one !== pane)) assert.ok(!step.includes(names[other]), `${code} ${pane}: not ${other}`);
    }
  }
});

test("with the permission the text is selected, and the permission is not mentioned", () => {
  const said = steps(draw("en", "mac", { permission: true }));
  assert.strictEqual(said.length, 4);
  assert.match(said[3], /^Get started\. Select text/);
  assert.match(said[0], /^Triglosa runs/);
  assert.doesNotMatch(said[3], /⌘C/);
  /* Where getting started leads: flashcards, and the vocabulary that the
     first steps give way to. */
  assert.match(said[3], /as flashcards and practice them in the vocabulary\.$/);
});

test("without a shortcut the step says where one is set", () => {
  const said = steps(draw("en", "mac", { key: "" }));
  assert.match(said[3], /press your shortcut\. You set it in the settings\./);
});

test("no sentence holds a semicolon", () => {
  for (const code of INTERFACE_LANGUAGES) {
    for (const system of ["windows", "mac"]) {
      assert.doesNotMatch(draw(code, system).textContent, /;/, `${code} ${system}`);
    }
  }
});

test("the box, the buttons and the links say what was done", () => {
  const done = [];
  const view = draw("en", "windows", { hidden: true, icon: "icon.png" }, {
    onHide: (hidden) => done.push(["hide", hidden]),
    onSettings: () => done.push("settings"),
    onClose: () => done.push("close"),
    onReadme: () => done.push("readme"),
  });
  assert.strictEqual(view.querySelector(".welcome-icon").getAttribute("src"), "icon.png");
  const box = view.querySelector(".welcome-hide input");
  assert.strictEqual(box.checked, true);
  box.checked = false;
  box.dispatchEvent(new dom.window.Event("change"));
  /* One way on, to the vocabulary: the settings through the steps' links,
     the window's own button closing the window. */
  const buttons = view.querySelectorAll(".welcome-foot button");
  assert.strictEqual(buttons.length, 1);
  const [onward] = buttons;
  assert.ok(view.querySelector(".welcome-foot > .button-row"));
  assert.strictEqual(onward.dataset.icon, "vocabulary");
  assert.strictEqual(onward.textContent, "Go to Vocabulary");
  assert.strictEqual(view.querySelector(".welcome-steps strong").textContent, "Ctrl+Alt+T");
  view.querySelector(".welcome-steps a").click();
  onward.click();
  for (const link of view.querySelectorAll(".welcome-more .text-link")) link.click();
  assert.deepStrictEqual(done, [["hide", false], "settings", "close", "readme"], "a step's link, the way on, the README");
});

/* As in a question mark's card (author 2026-12-08): "settings" a link to
   the page, the page itself not named. */
test("every step that leads to the settings links the word to the page it is on", () => {
  for (const code of INTERFACE_LANGUAGES) {
    for (const system of ["windows", "mac"]) {
      const text = labels(code, system);
      const opened = [];
      const view = draw(code, system, { consent: null, asking: true }, { onSettings: (page) => opened.push(page) });
      const links = [...view.querySelectorAll(".welcome-steps a, .welcome-consent a")].filter((one) => !/privacy|Datenschutz|privacidad|confidentialité|privacy|privacidade|конфиденциальности/i.test(one.textContent) && one.closest("li, .welcome-consent-body"));
      for (const one of links) one.click();
      const pages = system === "mac" ? ["languages", "model", "shortcuts", "reading", "about"] : ["languages", "model", "shortcuts", "about"];
      assert.deepStrictEqual(opened, pages, `${code} ${system}`);
      const said = steps(view).join(" ");
      for (const name of [text.groupLanguages, text.groupShortcuts, text.groupReadingEntry]) {
        assert.ok(!said.includes(`${name}“`) && !said.includes(`${name}”`) && !said.includes(`${name}»`) && !said.includes(`${name} »`), `${code} ${system}: "${name}" not named`);
      }
    }
  }
});

test("the window that asks puts the count as a question with two answers, and says the answer once", () => {
  const text = labels("en");
  const answers = [];
  const privacy = [];
  const asked = draw("en", "mac", { consent: false, asking: true }, {
    onConsent: (yes) => answers.push(yes), onPrivacy: () => privacy.push(true),
  });
  const box = asked.querySelector(".welcome-consent");
  assert.ok(box.textContent.includes(text.welcome.stats.question));
  assert.ok(box.textContent.includes(text.statsHint), "in the settings' words");
  assert.ok(box.textContent.includes("You can change this at any time in the settings."));
  assert.strictEqual(box.querySelector(".welcome-consent-why").textContent, text.statsWhy, "why a yes helps, in the settings' words");
  assert.match(text.statsWhy, /Thank you!$/, "thanked at its end");
  assert.ok(box.querySelector(".welcome-consent-question svg"), "a heart before the question");
  assert.strictEqual(box.querySelector("input"), null, "no box to tick");
  const [no, yes] = box.querySelectorAll(".button-row button");
  assert.deepStrictEqual([no.textContent, yes.textContent], [text.welcome.stats.no, text.welcome.stats.yes]);
  assert.deepStrictEqual([no.dataset.icon, yes.dataset.icon], ["close", "done"]);
  yes.click();
  no.click();
  assert.deepStrictEqual(answers, [true, false]);
  const linked = [...box.querySelectorAll("a")].at(-1);
  assert.strictEqual(linked.textContent, "privacy policy");
  linked.click();
  assert.strictEqual(privacy.length, 1);
  const opened = [];
  const done = draw("en", "mac", { consent: true, asking: true, answered: true }, { onSettings: (page) => opened.push(page) }).querySelector(".welcome-consent-done");
  assert.strictEqual(done.textContent, "Thank you. You can change this in the settings.");
  done.querySelector("a").click();
  assert.deepStrictEqual(opened, ["about"], "the link leads to where it is changed");
  assert.strictEqual(draw("en", "mac", { consent: false, asking: true, answered: true }).querySelector(".welcome-consent-done").textContent,
    "Nothing is counted. You can change this in the settings.");
  const later = draw("en", "mac", { consent: false });
  assert.strictEqual(later.querySelector(".welcome-consent, .welcome-consent-done"), null, "asked before, asked no more");
  for (const code of INTERFACE_LANGUAGES) {
    const words = labels(code).welcome.stats;
    for (const key of ["question", "yes", "no", "change", "yesDone", "noDone"]) assert.ok(words[key], `${code} ${key}`);
    for (const key of ["change", "yesDone", "noDone"]) assert.strictEqual(words[key]((word) => `[${word}]`).join("").match(/\[/g).length, 1, `${code} ${key}: the settings linked`);
    assert.strictEqual(labels(code).statsPrivacy((word) => word).length, 3, `${code}: the privacy policy linked`);
  }
});

test("the example is a reading: the original, the reader's own language and one more, the terms and the verb marked in all three", () => {
  for (const code of INTERFACE_LANGUAGES) {
    const example = labels(code).welcome.example;
    assert.notStrictEqual(example.source, code, `${code}: the original is foreign`);
    assert.strictEqual(example.panels[0].code, code, `${code}: the reader's own first`);
    const node = exampleView(example, code);
    document.body.append(node);
    for (const panel of [0, 1, 2]) {
      const marks = [...node.querySelectorAll(`.words[data-panel="${panel}"] .mark`)];
      const wanted = example.terms.length + example.verbs.length;
      assert.strictEqual(new Set(marks.map((mark) => mark.className)).size, wanted, `${code}: panel ${panel} marks every term and verb`);
    }
    /* Its buttons are there to be seen, and a press does nothing. */
    assert.ok(node.querySelectorAll(".row-actions button").length > 0, `${code}: buttons shown`);
    assert.strictEqual(node.querySelector(".fold"), null, `${code}: no fold`);
    assert.ok(node.querySelectorAll(".pane .label .name")[0].textContent, `${code}: the original is named`);
    node.remove();
  }
});

test("the aligner's links were made for the example's texts as they stand", () => {
  for (const code of INTERFACE_LANGUAGES) {
    assert.ok(linksFit(labels(code).welcome.example, code), `${code}: node scripts/example-links.mjs`);
  }
});

/* The example is the reading window's drawing (author 2026-12-13), its
   behaviour its own (author 2026-11-13): nothing of the window's selection,
   sweep or look-up bar. */
test("the example is drawn by the reading window, and nothing of its selection comes along", () => {
  const importsOf = (file) => [...fs.readFileSync(new URL(`../../src/ui/${file}`, import.meta.url), "utf8")
    .matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1]);
  assert.ok(importsOf("example-reading.js").includes("./reading-view.js"), "drawn by renderReading");
  for (const file of ["example-view.js", "example-reading.js"]) {
    assert.ok(!importsOf(file).includes("./selection.js"), `${file}: no selection of the window's`);
  }
  assert.ok(!fs.existsSync(new URL("../../src/ui/example-snapshot.js", import.meta.url)), "no frozen copy beside it");
});

const SYSTEMS = ["mac", "windows", "ios"];
const onSystem = (system, run) => {
  globalThis.TRIGLOSA_SYSTEM = system;
  try {
    return run();
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
};

/* Every tool the reading window reads off what it is handed: a new one is
   handed to the example too, or named here as one a first start lacks. */
test("the example is handed every tool the reading window draws a button for", () => {
  const read = ["reading-view.js", "elements.js"].flatMap((file) =>
    [...fs.readFileSync(new URL(`../../src/ui/${file}`, import.meta.url), "utf8").matchAll(/\btools\??\.(\w+)/g)].map((match) => match[1]));
  /* Not on a first start: inserting needs the permission, which is never
     asked then; the rest belong to a fresh sheet or a panel that failed. */
  const lacking = new Set(["insert", "picture", "paste", "copied", "dictionary", "readAgain", "translations"]);
  const handed = exampleTools("de");
  for (const name of new Set(read)) {
    if (!lacking.has(name)) assert.ok(name in handed && handed[name] !== null, `tools.${name}`);
  }
});

/* What the example draws against the reading window drawing the same
   reading with real tools in the app: every section, row, button and menu
   alike, on every system — only the text being pickable differs. */
const skeleton = (node) => [...node.querySelectorAll("*")]
  .map((one) => `${one.tagName.toLowerCase()}.${[...one.classList].filter((name) => !/^touch-|^glance-|^writes-on-blank$/.test(name)).sort().join(".")}`
    + (one.dataset.icon ? `[${one.dataset.icon}]` : ""));
test("the example looks as the reading window draws its reading, on every system and in every language", () => {
  for (const system of SYSTEMS) {
    onSystem(system, () => {
      for (const code of INTERFACE_LANGUAGES) {
        const example = labels(code, system).welcome.example;
        const node = exampleView(example, code);
        const real = document.createElement("div");
        renderReading(real, exampleState(example, code), {
          settings: exampleSettings(example, code),
          tools: exampleTools(code),
          edit: { editing: false, draft: example.text, onDraft: () => {}, onEdit: () => {}, onTranslate: () => {} },
          onPick: () => {}, onLookUp: () => {}, onStep: () => {}, onFold: null, onMore: () => {}, onExample: () => {},
        });
        /* The heading the window keeps in its first line, the example over
           its original. */
        const unlabelled = (node) => skeleton(node).filter((one) => !/^div\.label$|^span\.(name|status)$/.test(one));
        assert.deepStrictEqual(unlabelled(node.querySelector(".sheet")), unlabelled(real), `${system} ${code}`);
      }
    });
  }
});

/* The phone gathers a row's buttons behind three dots (author 2026-12-09):
   the example shows them so, and a computer shows them in a row. */
test("on the phone the example's rows have their buttons behind three dots, on a computer in a row", () => {
  for (const system of SYSTEMS) {
    onSystem(system, () => {
      const node = exampleView(labels("de", system).welcome.example, "de");
      const rows = [...node.querySelectorAll(".row")].filter((row) => row.querySelector(".row-actions"));
      assert.ok(rows.length >= 3, system);
      for (const row of rows) {
        const shown = row.querySelectorAll(":scope > .row-actions > button").length;
        if (system === "ios") {
          assert.ok(row.classList.contains("with-menu"), `${system}: ${row.textContent}`);
          assert.ok(shown <= 2, `${system}: one button and the dots`);
        } else {
          assert.ok(!row.classList.contains("with-menu") && shown >= 3, `${system}: ${row.textContent}`);
        }
      }
    });
  }
});

/* What a row offers is to be seen (author 2026-12-13): the dots open their
   menu; an entry in it, like every button of the example, does nothing. */
test("on the phone the example's three dots open their menu, and its entries do nothing", () => {
  onSystem("ios", () => {
    const node = exampleView(labels("de", "ios").welcome.example, "de");
    document.body.append(node);
    const dots = node.querySelector(".row-menu-button");
    const pressed = [];
    for (const one of node.querySelectorAll(".row-actions button")) one.addEventListener("click", () => pressed.push(one.dataset.icon));
    dots.click();
    const menu = document.querySelector(".row-menu");
    assert.ok(menu, "the menu opened");
    assert.ok(menu.querySelectorAll(".row-menu-item").length >= 3, "its entries shown");
    const before = node.innerHTML;
    const speak = [...menu.querySelectorAll(".row-menu-item")].find((item) => item.dataset.icon === "speak");
    speak.click();
    assert.deepStrictEqual(pressed, ["ellipsis"], "only the dots answered");
    assert.strictEqual(node.innerHTML, before, "nothing changed in the example");
    document.querySelector(".row-menu .row-menu-item:not([data-icon=\"speak\"])").click();
    assert.strictEqual(document.querySelector(".row-menu"), null, "an entry closes the menu, as in a reading");
    node.remove();
  });
});

/* A word the reader's language has no word for ("it" in "it was raining",
   for a Spanish reader) only lights its places, as in a reading. */
test("every word of the example's original says what it became, or at least where it went, on every system", () => {
  for (const system of SYSTEMS) {
    onSystem(system, () => {
      for (const code of INTERFACE_LANGUAGES) {
        const example = labels(code, system).welcome.example;
        const node = exampleView(example, code);
        const sheet = node.querySelector(".sheet");
        const state = exampleState(example, code);
        for (const word of node.querySelectorAll('.words[data-panel="0"] .w')) {
          const found = glanceAnswer(sheet, state, code, 0, word);
          assert.ok(found, `${system} ${code}: "${word.textContent}" answered`);
          assert.ok(found.target.length || found.extra.length, `${system} ${code}: "${word.textContent}" lit in a translation`);
          if (found.sign) assert.ok(found.target.length, `${system} ${code}: "${word.textContent}" lit where its sign comes from`);
        }
      }
    });
  }
});

const pointAt = async (word) => {
  word.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 200));
};

test("pointing at a word of the example says what it became in the reader's language, over the word", async () => {
  const node = exampleView(labels("de").welcome.example, "de");
  document.body.append(node);
  const word = [...node.querySelectorAll('.words[data-panel="0"] .w')].find((one) => one.textContent === "salimos");
  await pointAt(word);
  assert.strictEqual(node.querySelector(".glance.shown").textContent, "gingen");
  assert.ok(node.querySelector('.words[data-panel="1"] .glance-lit'), "lit in the reader's panel");
  assert.strictEqual(node.querySelector(".glance").parentNode, node, "the sign stands in the example");
  /* Over a word of the reader's own panel: its places, no sign. */
  const own = node.querySelector('.words[data-panel="1"] .w');
  own.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: own }));
  await pointAt(own);
  assert.strictEqual(node.querySelector(".glance.shown"), null);
  node.remove();
});

test("the sign stands over the word, also in the first line", async () => {
  const node = exampleView(labels("de").welcome.example, "de");
  document.body.append(node);
  const word = node.querySelector('.words[data-panel="0"] .w');
  const at = (box) => () => box;
  node.getBoundingClientRect = at({ left: 0, top: 0, right: 400, bottom: 600, width: 400, height: 600 });
  word.getBoundingClientRect = at({ left: 20, top: 30, right: 70, bottom: 46, width: 50, height: 16 });
  const sign = node.querySelector(".glance");
  Object.defineProperty(sign, "offsetHeight", { value: 22 });
  await pointAt(word);
  assert.strictEqual(sign.style.top, "8px", "its foot on the word's top");
  node.remove();
});

/* A touch as the phone's web view sends it: one finger at a point. */
const touchEvent = (type, target, x = 10, y = 10) => {
  const event = new window.Event(type, { bubbles: true, cancelable: true });
  const touches = type === "touchend" ? [] : [{ clientX: x, clientY: y, target }];
  Object.defineProperty(event, "touches", { value: touches });
  return event;
};

test("on the phone a tap on a word looks it up at once and lights its places, with no sign; a sweep marks nothing", async () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const node = exampleView(labels("de").welcome.example, "de");
    document.body.append(node);
    const find = (text) => [...node.querySelectorAll('.words[data-panel="0"] .w')].find((one) => one.textContent === text);
    assert.ok(node.querySelector('.words[data-panel="0"]').classList.contains("touch-words"), "no system selection");
    /* No hover from the mouse events a tap brings. */
    await pointAt(find("salimos"));
    assert.strictEqual(node.querySelector(".glance.shown"), null);
    /* A sweep is a scroll: nothing marked, nothing looked up. */
    const pasear = find("pasear");
    pasear.dispatchEvent(touchEvent("touchstart", pasear, 10, 10));
    pasear.dispatchEvent(touchEvent("touchmove", pasear, 90, 12));
    pasear.dispatchEvent(touchEvent("touchend", pasear));
    assert.strictEqual(node.querySelector(".glance-lit, .glance.shown, .touch-marked"), null);
    assert.strictEqual(node.querySelector('.row[data-hl="sel"]'), null);
    /* A tap: the entry and its places, no sign over the word. */
    const salimos = find("salimos");
    salimos.dispatchEvent(touchEvent("touchstart", salimos));
    const lifted = touchEvent("touchend", salimos);
    salimos.dispatchEvent(lifted);
    assert.ok(lifted.defaultPrevented, "no click after the tap");
    assert.ok(node.querySelector('.row[data-hl="sel"]'), "looked up");
    assert.strictEqual(node.querySelector(".glance.shown"), null, "no sign under a finger");
    assert.ok(node.querySelector('.words[data-panel="1"] .glance-lit'));
    assert.ok(node.querySelector('.words[data-panel="0"]').classList.contains("touch-words"), "still after the pick");
    /* Another word: one entry, the new one. */
    const casco = find("casco");
    casco.dispatchEvent(touchEvent("touchstart", casco));
    casco.dispatchEvent(touchEvent("touchend", casco));
    assert.strictEqual(node.querySelectorAll('.row[data-hl="sel"]').length, 1);
    assert.strictEqual(node.querySelector('.row[data-hl="sel"] .term').textContent, "casco");
    /* Marked as a reading's finger marks it, the one word alone. */
    assert.deepStrictEqual([...node.querySelectorAll(".touch-marked")].map((one) => one.textContent), ["casco"]);
    assert.ok(node.querySelector(".touch-marked").classList.contains("touch-first") && node.querySelector(".touch-marked").classList.contains("touch-last"));
    /* A tap beside the words lets the lights go. */
    const beside = node.querySelector(".row");
    beside.dispatchEvent(touchEvent("touchstart", beside));
    beside.dispatchEvent(touchEvent("touchend", beside));
    assert.strictEqual(node.querySelector(".glance-lit"), null);
    assert.strictEqual(node.querySelector(".touch-marked"), null, "and the mark");
    node.remove();
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

/* Author 2026-12-21: a finger held on a word is answered while still
   down, as in a reading; scrolled after, the answer goes. */
test("on the phone a finger held on a word looks it up while down, and a scroll after lets it go", (t) => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const node = exampleView(labels("de").welcome.example, "de");
    document.body.append(node);
    const find = (text) => [...node.querySelectorAll('.words[data-panel="0"] .w')].find((one) => one.textContent === text);
    const casco = find("casco");
    casco.dispatchEvent(touchEvent("touchstart", casco));
    t.mock.timers.tick(HOLD - 50);
    assert.strictEqual(node.querySelector('.row[data-hl="sel"]'), null, "not yet");
    t.mock.timers.tick(50);
    assert.strictEqual(node.querySelector('.row[data-hl="sel"] .term').textContent, "casco", "looked up while down");
    assert.deepStrictEqual([...node.querySelectorAll(".touch-marked")].map((one) => one.textContent), ["casco"]);
    const lifted = touchEvent("touchend", casco);
    casco.dispatchEvent(lifted);
    assert.ok(lifted.defaultPrevented, "no click after it");
    assert.strictEqual(node.querySelectorAll('.row[data-hl="sel"]').length, 1, "not twice");
    /* Held, then scrolled: the lights go. */
    const salimos = find("salimos");
    salimos.dispatchEvent(touchEvent("touchstart", salimos, 10, 10));
    t.mock.timers.tick(HOLD);
    assert.ok(node.querySelector(".glance-lit"));
    salimos.dispatchEvent(touchEvent("touchmove", salimos, 12, 70));
    salimos.dispatchEvent(touchEvent("touchend", salimos));
    assert.strictEqual(node.querySelector(".glance-lit, .touch-marked"), null);
    node.remove();
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

const click = (word) => {
  word.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  word.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0 }));
  word.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
};

test("every word of the example's original can be picked: its entry, its synonyms and its spots in both translations", () => {
  for (const code of INTERFACE_LANGUAGES) {
    const example = labels(code).welcome.example;
    const node = exampleView(example, code);
    document.body.append(node);
    const count = node.querySelectorAll('.words[data-panel="0"] .w').length;
    assert.ok(count > 5, code);
    for (let at = 0; at < count; at++) {
      /* Each pick draws the texts anew. */
      const word = node.querySelectorAll('.words[data-panel="0"] .w')[at];
      click(word);
      assert.strictEqual(node.querySelectorAll('.row[data-hl="sel"]').length, 1, `${code}: "${word.textContent}" picked, once`);
      const row = node.querySelector('.row[data-hl="sel"]');
      const lit = node.querySelectorAll('.words:not([data-panel="0"]) .sel');
      const term = row.querySelector(".term").textContent;
      const same = example.picks.filter((pick) => pick.text === term);
      const entry = same.find((pick) => pick.at === Number(word.dataset.from)) || same.find((pick) => pick.at == null);
      assert.ok(entry, `${code}: "${word.textContent}" has its entry`);
      const wanted = entry.in.filter(Boolean).length;
      assert.strictEqual(lit.length, wanted, `${code}: "${entry.text}" marked in ${wanted} translations`);
      if (entry.synonyms?.length) assert.strictEqual(row.querySelectorAll(".synonym").length, entry.synonyms.length, `${code}: synonyms`);
      assert.ok(node.querySelector('.words[data-panel="0"] .sel'), `${code}: framed in the original`);
    }
    node.remove();
  }
});

/* As in a reading (author 2026-12-02): a click inside a marked term looks
   up the word under the pointer, never the whole term. */
test("a word of a marked term in the example looks up that word alone", () => {
  for (const code of INTERFACE_LANGUAGES) {
    const example = labels(code).welcome.example;
    const node = exampleView(example, code);
    document.body.append(node);
    const words = () => [...node.querySelectorAll('.words[data-panel="0"] .w')];
    for (const at of words().keys()) {
      const word = words()[at];
      click(word);
      assert.strictEqual(node.querySelector('.row[data-hl="sel"] .term').textContent, word.textContent, `${code}: "${word.textContent}" alone`);
      assert.strictEqual(node.querySelector('.words[data-panel="0"] .sel').textContent, word.textContent, `${code}: "${word.textContent}" framed alone`);
    }
    node.remove();
  }
});

/* "a" stands twice in the Spanish original, once inside "a cántaros":
   each is explained where it stands. */
test("a word that stands twice in the example's original has an entry for each place", () => {
  const node = exampleView(labels("de").welcome.example, "de");
  document.body.append(node);
  const notes = [];
  for (const from of ["14", "34"]) {
    click(node.querySelector(`.words[data-panel="0"] .w[data-from="${from}"]`));
    notes.push(node.querySelector('.row[data-hl="sel"]').textContent);
  }
  assert.notStrictEqual(notes[0], notes[1]);
  assert.match(notes[0], /cántaros/);
  node.remove();
});

test("a word of a translation in the example is not picked", () => {
  const node = exampleView(labels("de").welcome.example, "de");
  document.body.append(node);
  click(node.querySelector('.words[data-panel="1"] .w'));
  assert.strictEqual(node.querySelector('.row[data-hl="sel"]'), null);
  node.remove();
});

test("a word that stands twice in a translation is marked where it belongs", () => {
  const node = exampleView(labels("de").welcome.example, "de");
  document.body.append(node);
  click([...node.querySelectorAll('.words[data-panel="0"] .w')].find((word) => word.textContent === "por"));
  const lit = node.querySelector('.words[data-panel="1"] .sel');
  assert.strictEqual(lit.textContent, "in");
  const text = node.querySelector('.words[data-panel="1"]').textContent;
  assert.strictEqual(text.indexOf("in der"), [...lit.parentNode.childNodes].slice(0, [...lit.parentNode.childNodes].indexOf(lit))
    .reduce((n, child) => n + child.textContent.length, 0), "the second \"in\", before \"der\"");
  node.remove();
});

test("the switch for starting with the computer stands under the steps where it is handed in", async () => {
  assert.strictEqual(draw("en", "mac").querySelector("input.toggle"), null);
  const written = [];
  const view = draw("en", "mac", { atLogin: { read: async () => true, write: async (on) => { written.push(on); } } });
  const control = view.querySelector(".welcome-steps + .learn-setting input.toggle");
  assert.ok(control, "the switch follows the steps");
  assert.match(view.querySelector(".welcome-steps + .learn-setting").textContent, /Start at login/);
  assert.ok(control.disabled, "greyed until the system answers");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(control.checked && !control.disabled);
  control.checked = false;
  control.dispatchEvent(new dom.window.Event("change"));
  assert.deepStrictEqual(written, [false]);
});

test("a switch that does not take is turned back and says so", async () => {
  const view = draw("en", "windows", { atLogin: { read: async () => false, write: async () => { throw new Error("no"); } } });
  const control = view.querySelector("input.toggle");
  await new Promise((resolve) => setTimeout(resolve, 0));
  control.checked = true;
  control.dispatchEvent(new dom.window.Event("change"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(control.checked, false);
  assert.match(view.querySelector(".hint.failed").textContent, /could not be changed/);
});

/* The example is drawn with the reading window's stylesheet alone: a rule of
   the page around it that reaches into it moves its parts from where the
   window has them (an ≈ six pixels low, author 2026-12-08). */
test("no rule of the first steps' page reaches into the example", () => {
  const css = fs.readFileSync(new URL("../../src/ui/style.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const page = /(^|\s)\.(welcome-sheet|phone-welcome)(\s|$)/;
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap(([, list]) => list.split(","))
    .map((one) => one.trim()).filter((one) => page.test(one));
  assert.ok(selectors.length > 3, "the page's rules found");
  for (const system of ["mac", "windows"]) {
    const view = draw("de", system, { example: exampleView(labels("de", system).welcome.example, "de") });
    document.body.append(view);
    assert.ok(view.querySelector(".welcome-example .label"), "the example's own labels there to be reached");
    for (const selector of selectors) {
      const inside = [...document.querySelectorAll(selector)].filter((node) => node.closest(".welcome-example"));
      assert.strictEqual(inside.length, 0, `${system}: ${selector}`);
    }
    view.remove();
  }
});
