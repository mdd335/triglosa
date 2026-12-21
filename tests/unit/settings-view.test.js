/* The settings window's drawing, in a document of its own — the parts of it
   a reader has to be able to trust. Outside the app every platform call
   answers as it would with nothing granted and nothing installed, which is
   the state a first start is in. */

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=\"app\"></div>", { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;
/* Nothing on this machine answers either: a translation helper left running
   by the app would otherwise be asked for real. */
const unanswered = async () => { throw new TypeError("fetch failed"); };
let answering = unanswered;
globalThis.fetch = (...asked) => answering(...asked);

const { backToList, onPageList, openPage, settingsView } = await import("../../src/ui/settings-view.js");
const { normalizeSettings } = await import("../../src/settings.js");
const { INTERFACE_LANGUAGES, labels } = await import("../../src/ui/labels.js");
const { icon } = await import("../../src/ui/icons.js");
const { ONLINE } = await import("../../src/setup.js");

/* Whatever a test left standing goes, failed or not: a permission's box
   asks again every moment and a half while it stands in the page, which
   would keep this file from ever ending, and a view left over would be
   found by the next test's look into the document. */
test.afterEach(() => document.body.replaceChildren(Object.assign(document.createElement("div"), { id: "app" })));

/* The fields a settings view draws, found by their heading. */
const fieldNamed = (view, name) => [...view.querySelectorAll(".field")]
  .find((node) => node.querySelector("label")?.textContent === name);
const shown = (node) => node.style.display !== "none" && (!node.parentElement || shown(node.parentElement));
/* What macOS grants (see `accessibilityAccess`), on a system that names the
   permission `pane`. */
const access = (state, pane = "override") => async () => ({ state, pane });
/* macOS granting the permission, which outside the app it never does. */
const GRANTED = { permission: access("all") };

for (const code of ["de", "en"]) {
  test(`the Screen Recording permission has a box of its own on the Mac, after the other one and in its shape (${code})`, async (t) => {
    const text = labels(code);
    const draw = async (granted) => {
      const settings = normalizeSettings({ languages: [code, "es"] });
      const view = settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} },
        { permission: access("none"), screenPermission: async () => granted });
      document.body.append(view);
      t.after(() => view.remove());
      await new Promise((resolve) => setTimeout(resolve, 20));
      return view;
    };
    const view = await draw(false);
    let field = fieldNamed(view, text.screenPermissionTitle);
    assert.ok(field, "the box is there");
    assert.strictEqual(fieldNamed(view, text.permission).nextElementSibling, field, "right after the other permission");
    assert.match(text.screenPermissionLead, /^Optional/, "said to be optional, as the other one is");
    assert.ok(field.textContent.includes(text.screenPermissionLead), "what it is for");
    assert.strictEqual(field.querySelector("a.text-link"), null, "the way to the code is said once, in the first");
    assert.ok(!field.textContent.includes(text.permissionHave), "not said to be granted");
    assert.deepStrictEqual([...field.querySelectorAll("button")].map((node) => node.textContent), [text.permissionAsk, text.permissionOpen]);
    field = fieldNamed(await draw(true), text.screenPermissionTitle);
    assert.ok(field.textContent.includes(text.permissionHave), "said to be granted");
    assert.deepStrictEqual([...field.querySelectorAll("button")].map((node) => node.textContent), [text.permissionOpen]);
  });
}

test("Windows draws no box for a screen permission: it asks none", async (t) => {
  globalThis.TRIGLOSA_SYSTEM = "windows";
  t.after(() => { delete globalThis.TRIGLOSA_SYSTEM; });
  const text = labels("en", "windows");
  const view = settingsView({ settings: normalizeSettings({ languages: ["en", "es"] }), apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
  document.body.append(view);
  t.after(() => view.remove());
  assert.strictEqual(fieldNamed(view, text.screenPermissionTitle), undefined);
});

for (const code of ["de", "en"]) {
  test(`the Accessibility permission stands first, and what it is used for only once macOS grants it (${code})`, async (t) => {
    const text = labels(code);
    const changes = [];
    const draw = async (stored, granted) => {
      const settings = normalizeSettings({ languages: [code, "es"], ...stored });
      const view = settingsView({ settings, apiKey: "" }, { onChange: (next) => changes.push(next), onKeyChange: () => {} },
        { permission: access(granted ? "all" : "none") });
      document.body.append(view);
      t.after(() => view.remove());
      await new Promise((resolve) => setTimeout(resolve, 20));
      return view;
    };
    const groups = (view) => [...view.querySelectorAll("h2.group")].map((node) => node.textContent);

    /* Not granted: what it adds, where the code is, how to grant it — and
       nothing of what it is used for. */
    let view = await draw({}, false);
    assert.strictEqual(groups(view)[groups(view).indexOf(text.groupShortcuts) + 1], text.groupReading, "a group of its own");
    let field = fieldNamed(view, text.permission);
    assert.ok(field, "the field is there");
    const trust = text.permissionTrust(text.permissionNames.override);
    assert.match(trust, /^Optional/, "said to be optional");
    assert.ok(field.textContent.includes(trust), "what it does and what for, named as macOS 27.3 names it");
    assert.strictEqual(field.querySelector("select"), null, "no switch of its own");
    assert.ok(!field.textContent.includes(text.permissionHave), "not said to be granted");
    let buttons = [...field.querySelectorAll("button")].map((node) => node.textContent);
    const links = [...field.querySelectorAll("a.text-link")].map((node) => node.textContent);
    assert.deepStrictEqual(links, [text.permissionCode], "a way to the code that does it, as a link in the sentence");
    assert.ok(buttons.includes(text.permissionAsk) && buttons.includes(text.permissionOpen), "and to grant it");
    for (const name of [text.directSelection, text.withSentence, text.nextSentence]) {
      assert.ok(!shown(fieldNamed(view, name)), `${name} waits for the permission`);
    }
    assert.ok(!shown([...view.querySelectorAll(".hint")].find((node) => node.textContent === text.pointerUnreliable)));
    assert.strictEqual(fieldNamed(view, text.hotkey).querySelector(".hint").textContent, text.hotkeyLead, "without it, copying is the way");
    view.remove();

    /* Granted: said so, and each use with a switch or a field of its own. */
    view = await draw({}, true);
    field = fieldNamed(view, text.permission);
    assert.ok(field.textContent.includes(text.permissionHave));
    buttons = [...field.querySelectorAll("button")].map((node) => node.textContent);
    assert.deepStrictEqual(buttons, [text.permissionOpen]);
    const direct = fieldNamed(view, text.directSelection);
    assert.ok(shown(direct) && direct.textContent.includes(text.directSelectionLead));
    assert.strictEqual(direct.querySelector(".toggle").checked, true, "on once granted");
    assert.strictEqual(direct.nextElementSibling.textContent, text.pointerUnreliable, "what is unreliable comes after the selection");
    assert.ok(shown(direct.nextElementSibling));
    assert.strictEqual(fieldNamed(view, text.hotkey).querySelector(".hint").textContent, text.hotkeyLeadSelected);
    direct.querySelector(".toggle").click();
    assert.strictEqual(changes.at(-1).directSelection, false);
    view.remove();

    /* The selection's switch off: copying again, and nothing else changes. */
    view = await draw({ directSelection: false }, true);
    assert.strictEqual(fieldNamed(view, text.directSelection).querySelector(".toggle").checked, false);
    assert.strictEqual(fieldNamed(view, text.hotkey).querySelector(".hint").textContent, text.hotkeyLead);
    for (const name of [text.withSentence, text.nextSentence]) {
      assert.ok(shown(fieldNamed(view, name)), `${name} has nothing to do with it`);
    }
    view.remove();
  });
}

/* Since macOS 27.3 the reader may let the app control only some programs:
   the selection is read there, so its uses are offered, but no key reaches
   any program, so the state says Insert needs the whole Mac. */
for (const code of ["de", "en"]) {
  test(`the permission granted for some apps offers reading and says what Insert needs (${code})`, async (t) => {
    const text = labels(code);
    const view = settingsView({ settings: normalizeSettings({ languages: [code, "es"] }), apiKey: "" },
      { onChange: () => {}, onKeyChange: () => {} }, { permission: access("some") });
    document.body.append(view);
    t.after(() => view.remove());
    await new Promise((resolve) => setTimeout(resolve, 20));
    const field = fieldNamed(view, text.permission);
    assert.ok(field.textContent.includes(text.permissionSome), "said to be granted for some apps");
    assert.ok(!field.textContent.includes(text.permissionHave), "not said to be granted outright");
    assert.ok(shown(fieldNamed(view, text.directSelection)), "the selection read without copying is offered");
  });
}

/* Each system names the permission its own way, and only the name the
   reader finds in their System Settings is said; the note after "Allow …"
   says how the app gets into the list there. */
for (const code of ["de", "en", "fr", "it", "es", "pt", "ru"]) {
  test(`the permission is named as the reader's macOS names it (${code})`, async (t) => {
    const text = labels(code);
    const names = text.permissionNames;
    assert.deepStrictEqual(Object.keys(names), ["accessibility", "device", "override"]);
    assert.strictEqual(new Set(Object.values(names)).size, 3, "three different names");
    for (const pane of Object.keys(names)) {
      const view = settingsView({ settings: normalizeSettings({ languages: [code, code === "en" ? "de" : "en"] }), apiKey: "" },
        { onChange: () => {}, onKeyChange: () => {} }, { permission: access("none", pane) });
      document.body.append(view);
      t.after(() => view.remove());
      await new Promise((resolve) => setTimeout(resolve, 20));
      const said = fieldNamed(view, text.permission).textContent;
      assert.ok(said.includes(names[pane]), `${pane}: its own name`);
      for (const other of Object.keys(names).filter((one) => one !== pane)) {
        assert.ok(!said.includes(names[other]), `${pane}: not ${other}'s name`);
      }
      view.remove();
    }
    assert.notStrictEqual(text.permissionPending("override"), text.permissionPending("device"), "27.3 lists the app behind the plus");
    assert.strictEqual(text.permissionPending("device"), text.permissionPending("accessibility"));
  });
}

/* macOS 27.3 answers the request with no dialog of its own, so "Allow …"
   opens the list too; before, the system's dialog leads there itself. */
for (const [pane, opened] of [["override", true], ["device", false], ["accessibility", false]]) {
  test(`asking for the permission opens System Settings only where macOS shows nothing (${pane})`, async (t) => {
    const text = labels("en");
    const asked = [];
    const view = settingsView({ settings: normalizeSettings({ languages: ["en", "de"] }), apiKey: "" },
      { onChange: () => {}, onKeyChange: () => {} },
      { permission: access("none", pane), permissionActions: { request: async () => asked.push("request"), open: async () => asked.push("open") } });
    document.body.append(view);
    t.after(() => view.remove());
    await new Promise((resolve) => setTimeout(resolve, 20));
    [...fieldNamed(view, text.permission).querySelectorAll("button")].find((node) => node.textContent === text.permissionAsk).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepStrictEqual(asked, opened ? ["request", "open"] : ["request"]);
  });
}

test("the hint under the shortcut teaches copying, which needs no permission", () => {
  assert.ok(labels("de").hotkeyLead.includes("kopieren"));
  assert.ok(labels("en").hotkeyLead.includes("copy"));
  assert.ok(labels("de").copyFirst("⌃⌥T").includes("⌃⌥T"));
});

/* On Windows there is no Apple translation, no permission and no Dock, so
   none of the three is offered — and the shortcut always takes the selection
   along. `TRIGLOSA_SYSTEM` makes the page believe it runs there. */
for (const code of ["de", "en"]) {
  test(`the Windows settings offer nothing that only a Mac has (${code})`, async () => {
    globalThis.TRIGLOSA_SYSTEM = "windows";
    try {
      const text = labels(code);
      const settings = normalizeSettings({ languages: [code, "es"] });
      const view = settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
      document.body.append(view);
      await new Promise((resolve) => setTimeout(resolve, 20));
      const labelsShown = [...view.querySelectorAll(".field > label")].map((node) => node.textContent);
      for (const macOnly of [text.permission, text.directSelection, text.devicePairs, text.translator, text.dictionaryHeading]) {
        assert.ok(!labelsShown.includes(macOnly), `${macOnly} is not offered`);
      }
      /* The sentence that goes along and the next one need no permission
         there: offered as they are on the Mac, in the same order, after the
         shortcuts for text off the screen. */
      const order = [text.hotkey, text.screenHotkey, text.freshHotkey, text.cardHotkey, text.screenCardHotkey, text.screenCopyHotkey, text.withSentence, text.nextSentence].map((name) => labelsShown.indexOf(name));
      assert.ok(order.every((place, i) => place > -1 && (!i || place === order[i - 1] + 1)), `in order: ${order}`);
      assert.ok(view.textContent.includes(text.pointerUnreliable));
      /* What becomes of what is read, the screen's picture included, closes
         the page. */
      const reading = view.querySelector('.settings-page[data-page="reading"]');
      assert.strictEqual(reading.lastElementChild.textContent, text.readingPrivacy);
      assert.ok(reading.lastElementChild.classList.contains("group-hint"));
      /* The symbol in the notification area always stays; the taskbar button
         is the question. */
      const icon = [...view.querySelectorAll(".field")]
        .find((node) => node.querySelector("label")?.textContent === text.appIcon);
      assert.deepStrictEqual([...icon.querySelectorAll("option")].map((option) => option.value), ["menubar", "both"]);
      assert.deepStrictEqual([...icon.querySelectorAll("option")].map((option) => option.textContent),
        [text.appIcons.menubar, text.appIcons.both]);
      assert.ok(labelsShown.includes(text.glance), "the hover stays");
      /* No search engine of the system's to follow: DuckDuckGo stands in. */
      const search = [...view.querySelectorAll(".field")]
        .find((node) => node.querySelector("label")?.textContent === text.searchEngine).querySelector("select");
      assert.ok(![...search.options].some((option) => option.value === "system"));
      assert.strictEqual(search.value, "duckduckgo");
      const shortcut = [...view.querySelectorAll(".field")]
        .find((node) => node.querySelector("label")?.textContent === text.hotkey);
      assert.strictEqual(shortcut.querySelector(".hint").textContent, text.hotkeyLeadSelected);
      assert.doesNotMatch(view.textContent, /Apple|macOS|⌘/);
      view.remove();
    } finally {
      delete globalThis.TRIGLOSA_SYSTEM;
    }
  });
}

for (const code of ["de", "en"]) {
  test(`Apple's translation not answering comes with a button that asks again (${code})`, async () => {
    const text = labels(code);
    const view = settingsView({ settings: normalizeSettings({ languages: [code, "es"] }), apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
    document.body.append(view);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const row = fieldNamed(view, text.devicePairs);
    assert.ok(row.textContent.includes(text.pairsNoDevice));
    const button = [...row.querySelectorAll("button")].find((node) => node.textContent === text.pairsRecheck);
    assert.ok(button, "the way to ask again");
    button.click();
    assert.ok(row.textContent.includes(text.pairsChecking), "asked again");
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.strictEqual([...row.querySelectorAll("button")].filter((node) => node.textContent === text.pairsRecheck).length, 1, "and offered once");
    view.remove();
  });

  test(`how many readings are kept is a choice of none, five, ten or twenty, until the app quits (${code})`, async () => {
    const text = labels(code);
    const changes = [];
    const view = settingsView({ settings: normalizeSettings({ languages: [code, "es"] }), apiKey: "" },
      { onChange: (next) => changes.push(next), onKeyChange: () => {} });
    document.body.append(view);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const row = fieldNamed(view, text.kept);
    const names = [...view.querySelectorAll(".field")].map((node) => node.querySelector("label")?.textContent);
    assert.strictEqual(names.indexOf(text.kept), names.indexOf(text.glance) + 1, "with the translations");
    const control = row.querySelector("select");
    assert.deepStrictEqual([...control.options].map((option) => option.textContent),
      [text.optionOff, text.keptLast(5), text.keptLast(10), text.keptLast(20)], "off first");
    assert.strictEqual(row.querySelector(".hint")?.textContent, text.keptHint);
    assert.strictEqual(control.value, "5");
    control.value = "0";
    control.dispatchEvent(new window.Event("change"));
    assert.strictEqual(changes.at(-1).kept, 0);
    view.remove();
  });

  test(`the sentence that goes along is a switch under the selection's, on at first, saying how much (${code})`, async () => {
    const text = labels(code);
    const settings = normalizeSettings({ languages: [code, "es"] });
    const changes = [];
    const view = settingsView({ settings, apiKey: "" }, { onChange: (next) => changes.push(next), onKeyChange: () => {} }, GRANTED);
    document.body.append(view);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const names = [...view.querySelectorAll(".field")].map((node) => node.querySelector("label")?.textContent);
    assert.strictEqual(names.indexOf(text.withSentence), names.indexOf(text.directSelection) + 1);
    const row = fieldNamed(view, text.withSentence);
    assert.ok(shown(row) && row.textContent.includes(text.withSentenceLead));
    assert.match(text.withSentenceLead, /30/, "the most that goes along, in words");
    const control = row.querySelector(".toggle");
    assert.strictEqual(control.checked, true);
    control.click();
    assert.strictEqual(changes.at(-1).withSentence, false);
    view.remove();
  });

  test(`the next sentence is a switch under the one that goes along, on at first (${code})`, async () => {
    const text = labels(code);
    const settings = normalizeSettings({ languages: [code, "es"] });
    const changes = [];
    const view = settingsView({ settings, apiKey: "" }, { onChange: (next) => changes.push(next), onKeyChange: () => {} }, GRANTED);
    document.body.append(view);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const names = [...view.querySelectorAll(".field")].map((node) => node.querySelector("label")?.textContent);
    assert.strictEqual(names.indexOf(text.nextSentence), names.indexOf(text.withSentence) + 1);
    const row = fieldNamed(view, text.nextSentence);
    assert.ok(shown(row) && row.textContent.includes(text.nextSentenceLead));
    const control = row.querySelector(".toggle");
    assert.strictEqual(control.checked, true);
    control.click();
    assert.strictEqual(changes.at(-1).nextSentence, false);
    view.remove();
  });
}

for (const code of ["de", "en"]) {
  test(`three shortcuts in a group of their own, the two new ones empty, and none twice (${code})`, async () => {
    const text = labels(code);
    const settings = normalizeSettings({ languages: [code, "es"] });
    const changes = [];
    const view = settingsView({ settings, apiKey: "" }, { onChange: (next) => changes.push(next), onKeyChange: () => {} });
    document.body.append(view);

    const groups = [...view.querySelectorAll("h2.group")].map((node) => node.textContent);
    assert.strictEqual(groups[groups.indexOf(text.groupWindow) + 1], text.groupShortcuts, "right under the window group");
    const heading = [...view.querySelectorAll("h2.group")].find((node) => node.textContent === text.groupShortcuts);
    assert.strictEqual(heading.nextElementSibling.textContent, text.shortcutsLead);

    const rows = [text.hotkey, text.freshHotkey, text.cardHotkey].map((label) =>
      [...view.querySelectorAll(".field")].find((node) => node.querySelector("label")?.textContent === label));
    assert.ok(rows.every(Boolean), "all three are there");
    const inputs = rows.map((row) => row.querySelector("input"));
    assert.ok(inputs[0].value, "the first has its preset");
    assert.deepStrictEqual(inputs.slice(1).map((input) => input.value), ["", ""]);
    assert.ok(!rows[1].querySelector(".hint").textContent, "a blank reading needs no explaining");
    const hint = rows[0].querySelector(".hint");
    assert.ok(inputs[0].compareDocumentPosition(hint) & window.Node.DOCUMENT_POSITION_FOLLOWING,
      "the explanation stands under the field, as in every other group");

    /* The first one's combination pressed into the card's field. */
    inputs[2].dispatchEvent(new window.FocusEvent("focus"));
    inputs[2].dispatchEvent(new window.KeyboardEvent("keydown", { code: "KeyT", key: "t", ctrlKey: true, altKey: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(rows[2].textContent.includes(text.hotkeyTakenHere(text.hotkey)));
    assert.strictEqual(changes.length, 0, "not stored");

    inputs[2].dispatchEvent(new window.KeyboardEvent("keydown", { code: "KeyK", key: "k", ctrlKey: true, altKey: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.strictEqual(changes.at(-1).cardHotkey.accelerator, "Control+Alt+KeyK");
    view.remove();
  });
}

test("improving a card is no setting: every card that comes in is made by the model", () => {
  const text = labels("de");
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} });
  const names = [...view.querySelectorAll(".field > label")].map((node) => node.textContent);
  assert.ok(names.includes(text.ankiEnabled));
  assert.ok(!names.includes("Lernkarten anbieten"), "no setting for where a card is offered either");
  assert.ok(!names.some((name) => /verbessern/i.test(name)), "no switch for it");
  assert.strictEqual(text.cardsImprove, undefined);
});

test("the verbs and terms page ends with Apple's dictionary and the way to its dictionaries", async () => {
  /* author 2026-11-12: what stands in for an explanation without a model,
     and where the dictionaries are loaded — the Mac's Dictionary app, the
     phone's own sheet. */
  for (const system of ["mac", "ios"]) {
    globalThis.TRIGLOSA_SYSTEM = system;
    try {
      const text = labels("de", system);
      const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" },
        { onChange: () => {}, onKeyChange: () => {} });
      const box = [...view.querySelectorAll(".field")].find((node) => node.querySelector("label")?.textContent === text.dictionaryHeading);
      assert.ok(box, system);
      assert.strictEqual(box.querySelector("button").textContent, system === "ios" ? "Wörterbücher verwalten" : "Lexikon öffnen");
      assert.ok(box.textContent.includes(text.dictionaryIntro));
    } finally {
      delete globalThis.TRIGLOSA_SYSTEM;
    }
  }
});

test("the search engine is the Mac's own unless another is chosen", async () => {
  const text = labels("en");
  const draw = (stored) => {
    const view = settingsView({ settings: normalizeSettings({ languages: ["en", "es"], ...stored }), apiKey: "" },
      { onChange: () => {}, onKeyChange: () => {} });
    return [...view.querySelectorAll(".field")]
      .find((node) => node.querySelector("label")?.textContent === text.searchEngine).querySelector("select");
  };
  const search = draw({});
  assert.strictEqual(search.options[0].value, "system");
  assert.strictEqual(search.options[0].textContent, text.searchSystem);
  assert.strictEqual(search.value, "system");
  assert.strictEqual(draw({ search: "bing" }).value, "bing");
});

/* A menu's groups, by the greyed entries that head them: [heading, options]. */
function groupsOf(node) {
  const groups = [];
  for (const child of node.children) {
    if (child.tagName !== "OPTION") continue;
    if (child.disabled) groups.push([child.textContent, []]);
    else if (groups.length) groups.at(-1)[1].push(child);
  }
  return groups;
}

for (const code of ["de", "en", "fr"]) {
  test(`the languages are offered in the alphabetical order of their names (${code})`, () => {
    const settings = normalizeSettings({ languages: [code, code === "en" ? "es" : "en", "it"] });
    const view = settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
    const selects = [...view.querySelectorAll("select")].filter((node) => !node.classList.contains("level")).slice(0, 3);
    const sorted = (names) => names.slice().sort((a, b) => a.localeCompare(b, code));
    /* The reader's own language has one list; a learned one has two, each
       under its heading and each in its own order. */
    for (const node of selects) {
      const groups = groupsOf(node);
      const lists = groups.length
        ? groups.map(([, options]) => options)
        : [[...node.options].filter((option) => option.value)];
      for (const list of lists) {
        const names = list.map((option) => option.textContent);
        assert.ok(names.length > 1);
        assert.deepStrictEqual(names, sorted(names));
      }
    }
  });
}

test("a learned language is chosen under one of two headings, and one without a pack says what that means", () => {
  const text = labels("de");
  const draw = (languages) => {
    const view = settingsView({ settings: normalizeSettings({ languages }), apiKey: "" },
      { onChange: () => {}, onKeyChange: () => {} });
    const row = (label) => [...view.querySelectorAll(".field")]
      .find((node) => node.querySelector("label")?.textContent === label);
    return { view, second: row(text.secondLanguage), third: row(text.thirdLanguage), verbs: row(text.showVerbs), terms: row(text.showTerms) };
  };

  const tuned = draw(["de", "es"]);
  const list = tuned.second.querySelector("select");
  const headings = groupsOf(list).map(([heading]) => heading);
  assert.deepStrictEqual(headings, [text.languagesTuned, text.languagesOther]);
  assert.ok(!list.querySelector("optgroup"), "not set in");
  assert.strictEqual(list.querySelectorAll("hr").length, 1, "a line before the second heading");
  const [first, others] = groupsOf(list).map(([, options]) => options.map((option) => option.value));
  assert.ok(first.includes("en") && first.includes("ar") && !first.includes("de"));
  assert.ok(others.includes("nl") && others.includes("ja") && !others.includes("es"));
  assert.ok(!tuned.second.textContent.includes(text.otherLanguageHint), "nothing to say about Spanish");
  assert.strictEqual(tuned.first, undefined);

  const other = draw(["de", "nl", "es"]);
  assert.strictEqual(other.second.querySelector("select").value, "nl");
  assert.ok(other.second.textContent.includes(text.otherLanguageHint));
  assert.ok(!other.third.textContent.includes(text.otherLanguageHint));
  assert.ok(other.second.querySelector("select.level"), "a level like any learned language");
  /* No places any more, and no verb table of the reader's own. */
  const modes = (row) => [...row.querySelector("select").options].map((option) => option.value);
  assert.deepStrictEqual(modes(other.verbs), ["never", "learned", "foreign"]);
  assert.deepStrictEqual(modes(other.terms), ["never", "learned", "foreign", "all"]);
  /* The reader's own language is one of those the interface is written in. */
  const own = [...other.view.querySelectorAll("select")][0];
  assert.strictEqual(groupsOf(own).length, 0);
  assert.ok(![...own.options].some((option) => option.value === "nl"));
});

test("further languages are offered below the three once there is a third, one empty choice after the last", () => {
  const text = labels("de");
  const draw = (raw) => {
    const changes = [];
    const view = settingsView({ settings: normalizeSettings(raw), apiKey: "" },
      { onChange: (next) => changes.push(next), onKeyChange: () => {} });
    const page = view.querySelector('.settings-page[data-page="languages"]');
    const more = [...page.querySelectorAll(".field")].filter((node) => /^(Vierte|Fünfte|Sechste) Sprache$/.test(node.querySelector("label")?.textContent));
    return { page, more, changes };
  };
  const two = draw({ languages: ["de", "es"] });
  assert.strictEqual(two.more.length, 0, "nothing before a third");
  assert.ok(!two.page.textContent.includes(text.moreLanguagesHeading));

  const three = draw({ languages: ["de", "es", "en"] });
  assert.strictEqual(three.more.length, 1);
  assert.ok(three.page.textContent.includes(text.moreLanguagesHeading));
  const after = three.page.querySelector(".languages-after");
  assert.strictEqual(after.lastElementChild.textContent, text.languagesLevel, "the level under the three's own lines");
  assert.strictEqual(after.nextElementSibling.textContent, text.moreLanguagesHeading, "before the further languages");
  const empty = three.more[0].querySelector("select");
  assert.strictEqual(empty.value, "");
  assert.ok(!three.more[0].querySelector("select.level:not(.level-space)"), "no level while none is chosen, only its place");
  const offered = [...empty.options].map((option) => option.value);
  assert.ok(offered.includes("fr") && !offered.includes("es") && !offered.includes("en") && !offered.includes("de"));
  empty.value = "fr";
  empty.dispatchEvent(new window.Event("change"));
  assert.deepStrictEqual(three.changes.at(-1).moreLanguages, ["fr"]);
  assert.deepStrictEqual(three.changes.at(-1).languages, ["de", "es", "en"]);

  const five = draw({ languages: ["de", "es", "en"], moreLanguages: ["fr", "it"] });
  assert.strictEqual(five.more.length, 3, "one empty after the last");
  assert.deepStrictEqual(five.more.map((node) => node.querySelector("label").textContent), ["Vierte Sprache", "Fünfte Sprache", "Sechste Sprache"]);
  assert.ok(five.more[2].querySelector(".with-level > .level-space"), "the level's place kept while none is chosen");
  assert.ok(!five.more[2].classList.contains("beside"), "the list under its name, as where one is chosen");
  assert.ok(five.more[0].querySelector("select.level"));
  const second = [...five.more[1].querySelector("select").options].map((option) => option.value);
  assert.ok(second.includes("it") && !second.includes("fr"), "none twice");
  const first = five.more[0].querySelector("select");
  first.value = "";
  first.dispatchEvent(new window.Event("change"));
  assert.deepStrictEqual(five.changes.at(-1).moreLanguages, ["it"], "the ones below move up");
  /* The third taken away: the first further one takes its place. */
  const third = [...five.page.querySelectorAll(".field")].find((node) => node.querySelector("label")?.textContent === text.thirdLanguage).querySelector("select");
  third.value = "";
  third.dispatchEvent(new window.Event("change"));
  assert.deepStrictEqual(five.changes.at(-1).languages, ["de", "es", "fr"]);
  assert.deepStrictEqual(five.changes.at(-1).moreLanguages, ["it"]);
  /* A further one chosen as the second trades places with it. */
  const secondRow = [...five.page.querySelectorAll(".field")].find((node) => node.querySelector("label")?.textContent === text.secondLanguage).querySelector("select");
  secondRow.value = "it";
  secondRow.dispatchEvent(new window.Event("change"));
  assert.deepStrictEqual(five.changes.at(-1).languages, ["de", "it", "en"]);
  assert.deepStrictEqual(five.changes.at(-1).moreLanguages, ["fr", "es"]);
});

test("a hidden field is not drawn, whatever its own display says", () => {
  const css = fs.readFileSync(new URL("../../src/ui/style.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /(^|\n)\.field\[hidden\]\s*\{\s*display:\s*none;\s*\}/);
});

for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
  test(`a box asking for a rating in the store the app came from (${code})`, async (t) => {
    t.after(() => { delete globalThis.TRIGLOSA_SYSTEM; });
    const text = labels(code);
    const draw = (system, storeCopy) => {
      globalThis.TRIGLOSA_SYSTEM = system;
      const view = settingsView({ settings: normalizeSettings({ languages: [code, code === "en" ? "es" : "en"] }), apiKey: "" },
        { onChange: () => {}, onKeyChange: () => {} }, { storeCopy, findUpdate: async () => null });
      return view.querySelector('.settings-page[data-page="about"] .about-rate');
    };

    const phone = draw("ios", async () => false);
    assert.strictEqual(phone.hidden, false, "a phone's copy always came from the App Store");
    assert.strictEqual(phone.querySelector("label").textContent, text.groupRate);
    assert.ok(phone.querySelector("label svg"), "a heart before the name");
    const sentence = phone.querySelector(".about-links").textContent;
    assert.strictEqual(sentence, text.aboutRate("ios"));
    assert.match(sentence, /App Store/);
    assert.strictEqual(phone.querySelector("button").textContent, text.rateNow);

    const mac = draw("mac", async () => true);
    await Promise.resolve();
    assert.ok(mac.hidden, "the Mac's copy comes from no store with a rating");

    const direct = draw("windows", async () => false);
    await Promise.resolve();
    assert.ok(direct.hidden, "a direct download has no store to rate in");
    const store = draw("windows", async () => true);
    await Promise.resolve();
    assert.strictEqual(store.hidden, false);
    assert.match(store.querySelector(".about-links").textContent, /Microsoft Store/);
  });
}

test("the terms come before the verbs, as on the sheet", () => {
  const text = labels("de");
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} });
  const names = [...view.querySelectorAll(".field > label")].map((node) => node.textContent);
  assert.ok(names.indexOf(text.showTerms) > -1 && names.indexOf(text.showTerms) < names.indexOf(text.showVerbs));
});

for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
  test(`the way to the project, then a box named help and one named feedback (${code})`, () => {
    const text = labels(code);
    const view = settingsView({ settings: normalizeSettings({ languages: [code, code === "en" ? "es" : "en"] }), apiKey: "" },
      { onChange: () => {}, onKeyChange: () => {} });
    const about = view.querySelector('.settings-page[data-page="about"]');
    assert.deepStrictEqual([...about.querySelectorAll("h2.group")].map((node) => node.textContent), [text.groupAbout],
      "no heading inside the page: the boxes carry the names");
    const links = (node) => [...node.querySelectorAll("a")].map((link) => link.href);
    const help = about.querySelector(".about-help");
    const feedback = about.querySelector(".about-feedback");
    assert.strictEqual(help.firstElementChild.textContent, text.groupHelp);
    assert.strictEqual(feedback.firstElementChild.textContent, text.groupFeedback);
    assert.ok(feedback.querySelector("label svg"), "a heart before the feedback's name too");

    const project = help.previousElementSibling;
    assert.ok(links(project).includes("https://github.com/mdd335/triglosa"), "the project above the help");

    const again = help.querySelector(".welcome-again");
    const readme = [...help.querySelectorAll(".about-links")].at(-1);
    assert.strictEqual(again.textContent, text.welcome.open);
    assert.deepStrictEqual(links(readme), ["https://github.com/mdd335/triglosa#readme"]);
    assert.ok(again.compareDocumentPosition(readme) & window.Node.DOCUMENT_POSITION_FOLLOWING, "the first steps, the README under them");

    const rate = about.querySelector(".about-rate");
    const stats = about.querySelector(".about-stats");
    assert.strictEqual(help.nextElementSibling, stats, "the anonymous count right under the help");
    assert.strictEqual(stats.nextElementSibling, rate, "the rating between it and feedback");
    assert.strictEqual(rate.nextElementSibling, feedback);
    assert.ok(rate.hidden, "a Mac's copy has no store to rate in");
    assert.strictEqual(feedback, about.lastElementChild, "feedback last");
    const issues = feedback.querySelector(".about-links");
    assert.deepStrictEqual(links(issues), ["https://github.com/mdd335/triglosa/issues", "mailto:triglosa@posteo.de"]);
    assert.strictEqual(issues.querySelectorAll("button").length, 0);
    const diagnostics = [...feedback.querySelectorAll("button")].find((node) => node.textContent === text.diagnosticsCopy);
    assert.ok(issues.compareDocumentPosition(diagnostics) & window.Node.DOCUMENT_POSITION_FOLLOWING, "the diagnostics under the issues");
  });
}

test("with Apple first and a model set, the settings say a looked-up word still goes to the model", async () => {
  /* author 2026-11-05: short mode asks the model first whatever the choice. */
  const text = labels("de");
  const shown = (extra) => {
    const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"], ...extra }), apiKey: "" },
      { onChange: () => {}, onKeyChange: () => {} });
    return view.textContent.includes(text.translatorShort);
  };
  assert.ok(shown({ translator: "device", endpoint: "https://openrouter.ai/api/v1" }));
  assert.ok(!shown({ translator: "model", endpoint: "https://openrouter.ai/api/v1" }), "the model first: nothing to say");
  assert.ok(!shown({ translator: "device", endpoint: "" }), "no model: Apple does it all");
});

/* A phone has one page under a finger: no window to fit, no shortcut, no
   other program to read from, no pointer to hover with, and nothing to
   install from inside the app. Cards it has, and an Anki of its own. */
for (const code of ["de", "en", "fr"]) {
  test(`the phone's settings offer only what a phone has (${code})`, async () => {
    globalThis.TRIGLOSA_SYSTEM = "ios";
    try {
      const text = labels(code);
      const settings = normalizeSettings({ languages: [code, "es"] });
      const view = settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
      document.body.append(view);
      await new Promise((resolve) => setTimeout(resolve, 20));
      const labelsShown = [...view.querySelectorAll(".field > label")].map((node) => node.textContent);
      for (const absent of [text.permission, text.fitWindow,
        text.appIcon, text.hotkey, text.cardHotkey, text.withSentence, text.glance]) {
        assert.ok(!labelsShown.includes(absent), `${absent} is not offered`);
      }
      for (const kept of [text.devicePairs, text.translator, text.showTerms, text.showVerbs, text.underline, text.searchEngine, text.kept,
        text.ankiEnabled, text.scheme]) {
        assert.ok(labelsShown.includes(kept), `${kept} stays`);
      }
      const groups = [...view.querySelectorAll("h2, h3, .group")].map((node) => node.textContent);
      assert.ok(groups.includes(text.groupLanguages) && groups.includes(text.groupAbout));
      assert.ok(groups.includes(text.groupCards));
      assert.ok(!groups.includes(text.groupShortcuts), `no group ${text.groupShortcuts}`);
      /* The appearance on every system: light or dark, and the app icon.
         The area the phone opens on is the one last shown, nothing to set. */
      assert.ok(groups.includes(text.groupWindow));
      const appearance = view.querySelector('.settings-page[data-page="window"]');
      assert.deepStrictEqual([...appearance.querySelectorAll(".field > label")].map((node) => node.textContent), [text.scheme, text.iconLook]);
      /* Another app's text comes from a selection, once Triglosa is the
         phone's translation app, or copied or shared: its page holds how
         to make it that, and how iOS stops asking at every paste. */
      assert.strictEqual(text.groupReading, labels(code, "ios").groupReading);
      const reading = view.querySelector('.settings-page[data-page="reading"]');
      assert.deepStrictEqual([...reading.querySelectorAll(".field > label")].map((node) => node.textContent), [text.translateDefaultSetting, text.pasteSetting]);
      assert.ok(!view.querySelector('.settings-page[data-page="translation"]').textContent.includes(text.pasteHint));
      assert.ok(view.textContent.includes(text.modelIntro));
      assert.ok(!view.querySelector(".update-check"), "nothing to install from here");
      const offered = [...view.querySelectorAll(".setup-choice b")].map((node) => node.textContent);
      assert.deepStrictEqual(offered, [text.setupOnline, text.setupOwn], "no model on the phone itself to point at");
      /* The engine Safari is set to is the preset, as on the Mac. */
      const search = [...view.querySelectorAll(".field")]
        .find((node) => node.querySelector("label")?.textContent === text.searchEngine).querySelector("select");
      assert.strictEqual(search.value, "system");
      view.remove();
    } finally {
      delete globalThis.TRIGLOSA_SYSTEM;
    }
  });
}

test("syncing after every card is a switch under Anki's fields, off until set", async (t) => {
  const text = labels("en");
  const failing = globalThis.fetch;
  /* AnkiConnect answering, with one deck of one note type. */
  globalThis.fetch = async (url, { body }) => {
    if (!String(url).includes("8765")) throw new TypeError("fetch failed");
    const { action } = JSON.parse(body);
    const result = { version: 6, deckNames: ["Vokabeln"], modelNames: ["Basic"], findNotes: [],
      modelFieldNames: ["Front", "Back"] }[action] ?? null;
    return { ok: true, text: async () => JSON.stringify({ result, error: null }) };
  };
  t.after(() => { globalThis.fetch = failing; });
  const changes = [];
  const settings = normalizeSettings({ languages: ["en", "es"],
    cards: { anki: { enabled: true, decks: { es: { deck: "Vokabeln", noteType: "Basic", fields: { term: "Front" } } } } } });
  const view = settingsView({ settings, apiKey: "" }, { onChange: (next) => changes.push(next), onKeyChange: () => {} });
  document.body.append(view);
  t.after(() => view.remove());
  await new Promise((resolve) => setTimeout(resolve, 20));
  /* What Anki said is kept for the session; an earlier test's silence is
     asked again. */
  const again = [...view.querySelectorAll(".anki-body button")].find((node) => node.textContent === text.ankiRecheck);
  if (again) {
    again.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const row = fieldNamed(view, text.ankiSync);
  assert.ok(row, "offered once Anki answers");
  assert.ok(row.textContent.includes(text.ankiSyncHint));
  const toggle = row.querySelector(".toggle");
  assert.strictEqual(toggle.checked, false, "off until set");
  toggle.click();
  assert.strictEqual(changes.at(-1).cards.anki.sync, true);
});

test("the phone's Anki information is fetched anew from a button at the very end, under the fields", async (t) => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const stored = new Map([["triglosa.anki-info", JSON.stringify({
    decks: ["Spanisch"], notetypes: [{ name: "Basic", fields: ["Front", "Back"] }],
  })]]);
  globalThis.localStorage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
  t.after(() => {
    delete globalThis.TRIGLOSA_SYSTEM;
    delete globalThis.localStorage;
  });
  const text = labels("de");
  const settings = normalizeSettings({ languages: ["de", "es"], cards: { anki: { enabled: true,
    decks: { es: { deck: "Spanisch", noteType: "Basic", fields: { term: "Front", meaning: "Back", note: "" } } } } } });
  const view = settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
  document.body.append(view);
  t.after(() => view.remove());
  /* What an earlier test left of Anki's answer is asked again. */
  const again = () => [...view.querySelectorAll(".anki-body button")].find((node) => node.textContent === text.ankiRecheck);
  for (let tries = 0; tries < 20 && !again(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(again(), "offered");
  assert.strictEqual(text.ankiRecheck, "Anki-Informationen aktualisieren", "worded so");
  for (let tries = 0; tries < 20 && !fieldNamed(view, text.ankiFields); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  const body = view.querySelector(".anki-body");
  assert.strictEqual(body.lastElementChild, again().closest(".field"), "last of all");
  assert.ok(fieldNamed(view, text.ankiFields), "the fields stand above it");
});

test("Anki's word field is named by the deck's language, the meaning's by its role", async (t) => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  const stored = new Map([["triglosa.anki-info", JSON.stringify({
    decks: ["Spanisch"], notetypes: [{ name: "Basic", fields: ["Front", "Back"] }],
  })]]);
  globalThis.localStorage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
  t.after(() => {
    delete globalThis.TRIGLOSA_SYSTEM;
    delete globalThis.localStorage;
  });
  const text = labels("de");
  const settings = normalizeSettings({ languages: ["de", "es"], cards: { anki: { enabled: true,
    decks: { es: { deck: "Spanisch", noteType: "Basic", fields: { term: "Front", meaning: "Back", note: "" } } } } } });
  const view = settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
  document.body.append(view);
  t.after(() => view.remove());
  for (let tries = 0; tries < 20 && !view.querySelector(".mapping-row"); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  const names = [...view.querySelectorAll(".mapping-row .name")].map((node) => node.textContent);
  assert.deepStrictEqual(names, ["Spanisch", text.cardMeaning, text.ankiNoteField], "a deck keeps its mapping when the first language changes");
  assert.ok(!fieldNamed(view, text.ankiFields).textContent.includes("Zeilen"), "a note is no line");
  for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
    const said = labels(code).ankiFirstField("ID", "Xyz");
    assert.ok(said.includes("xyz") || said.includes("Xyz"), `${code}: the first field's line names the language`);
  }
  assert.strictEqual(text.ankiFirstField("ID", "Spanisch"),
    "Das erste Feld des Notiztyps („ID“) bekommt zusätzlich das Wort auf Spanisch. Anki nimmt Notizen mit leerem erstem Feld nicht an.");
});

/* What Anki needs is said once, in the page's opening lines, not under the switch. */
test("the computer's Anki page names the add-on and its code in its opening lines", () => {
  const text = labels("de");
  const settings = normalizeSettings({ languages: ["de", "es"] });
  const view = settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
  const anki = view.querySelector(".anki");
  const elsewhere = anki.previousElementSibling;
  const intro = elsewhere.previousElementSibling.textContent;
  assert.ok(intro.startsWith(text.ankiLead) && intro.includes("AnkiConnect") && intro.includes("2055492159"));
  assert.ok(!anki.textContent.includes("AnkiConnect"));
  assert.strictEqual(elsewhere.textContent, text.ankiImport((word) => word).join(""));
});

test("the phone's Anki is fetched from on a button, and names no add-on", async () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const text = labels("en");
    const settings = normalizeSettings({ languages: ["en", "es"] });
    settings.cards.anki.enabled = true;
    const view = settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
    document.body.append(view);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const anki = view.querySelector(".anki");
    const page = anki.parentElement.textContent;
    assert.ok(page.includes(text.ankiNeeds("")) && !page.includes("AnkiConnect"));
    assert.ok(anki.textContent.includes(text.ankiMissing));
    anki.previousElementSibling.querySelector(".text-link").click();
    assert.ok(!view.querySelector('[data-page="vocabulary"].settings-page').hidden, "the link leads to the vocabulary's page");
    const buttons = [...anki.querySelectorAll(".anki-body button")].map((node) => node.textContent);
    assert.deepStrictEqual(buttons, [text.ankiLaunch]);
    assert.ok(!fieldNamed(view, text.ankiSync), "AnkiMobile syncs by itself");
    assert.strictEqual(text.ankiFailed({ kind: "absent" }), text.ankiAbsent);
    view.remove();
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

/* One deck per language for whoever learns two: a button per language over
   the deck's questions, and where cards are made in every language a plus
   that adds one more, and a cross that takes an added one away. */
test("each language a card goes to Anki from gets its own deck", async (t) => {
  const text = labels("de");
  const failing = globalThis.fetch;
  globalThis.fetch = async (url, { body }) => {
    if (!String(url).includes("8765")) throw new TypeError("fetch failed");
    const { action } = JSON.parse(body);
    const result = { version: 6, deckNames: ["Spanisch", "Französisch"], modelNames: ["Basic"], findNotes: [],
      modelFieldNames: ["Front", "Back"] }[action] ?? null;
    return { ok: true, text: async () => JSON.stringify({ result, error: null }) };
  };
  t.after(() => { globalThis.fetch = failing; });
  const spanish = { deck: "Spanisch", noteType: "Basic", fields: { term: "Front", meaning: "Back", note: "" } };
  const changes = [];
  const open = async (stored) => {
    const settings = normalizeSettings({ languages: ["de", "es", "fr"], ...stored });
    const view = settingsView({ settings, apiKey: "" }, { onChange: (next) => changes.push(next), onKeyChange: () => {} });
    document.body.append(view);
    t.after(() => view.remove());
    await new Promise((resolve) => setTimeout(resolve, 20));
    const again = [...view.querySelectorAll(".anki-body button")].find((node) => node.textContent === text.ankiRecheck);
    if (again) {
      again.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return view;
  };
  const names = (view) => [...view.querySelectorAll(".anki-body .anki-targets button")].map((node) => node.textContent);
  const pressed = (view) => view.querySelector(".anki-body .anki-targets [aria-pressed=true]").textContent;
  const anki = { enabled: true, decks: { es: spanish } };

  const view = await open({ cards: { anki } });
  assert.deepStrictEqual(names(view), ["Spanisch", "Französisch"], "the default: the two languages being learned");
  assert.strictEqual(pressed(view), "Französisch", "opened on what is still missing");
  assert.ok(view.querySelector(".anki-add"), "a plus for any other language");
  assert.strictEqual(view.querySelector(".anki-body .anki-targets").previousElementSibling.textContent, text.ankiPerLanguage,
    "a line over the row says that what follows is per language");
  const deck = fieldNamed(view, text.ankiDeck).querySelector("select");
  assert.strictEqual(deck.value, "", "French takes no other language's deck");
  deck.value = "Französisch";
  deck.dispatchEvent(new window.Event("change"));
  const saved = changes.at(-1).cards.anki.decks;
  assert.strictEqual(saved.fr.deck, "Französisch");
  assert.deepStrictEqual(saved.es, spanish, "the Spanish deck is untouched");

  view.querySelector(".anki-body .anki-targets [data-target=es]").click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.strictEqual(pressed(view), "Spanisch");
  const spanishDeck = fieldNamed(view, text.ankiDeck).querySelector("select");
  assert.strictEqual(spanishDeck.value, "Spanisch");
  spanishDeck.value = "Französisch";
  spanishDeck.dispatchEvent(new window.Event("change"));
  assert.deepStrictEqual(changes.at(-1).cards.anki.decks.es,
    { deck: "Französisch", noteType: "", fields: { term: "", meaning: "", note: "" } },
    "another deck is asked its note type anew, the fields with it");

  const wide = await open({ cards: { anki } });
  const plus = wide.querySelector(".anki-add select");
  assert.ok(plus, "a plus for every other language");
  const offered = [...plus.options].map((o) => o.value).filter(Boolean);
  assert.ok(offered.includes("it") && !offered.includes("de") && !offered.includes("es"), "the rest, never the reader's own or one in the row");
  plus.value = "it";
  plus.dispatchEvent(new window.Event("change"));
  const added = changes.at(-1);
  assert.deepStrictEqual(Object.keys(added.cards.anki.decks), ["es", "it"]);

  const three = await open({ cards: { anki: added.cards.anki } });
  assert.deepStrictEqual(names(three), ["Spanisch", "Französisch", "Italienisch"]);
  three.querySelector(".anki-body .anki-targets [data-target=it]").click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(!three.querySelector("[data-target=es] .remove"), "a language of the reader's own has no cross");
  three.querySelector("[data-target=it] .remove").click();
  assert.deepStrictEqual(Object.keys(changes.at(-1).cards.anki.decks), ["es"], "the cross takes it away");

  const one = await open({ languages: ["de", "es"], cards: { anki } });
  assert.deepStrictEqual(names(one), ["Spanisch"], "one language: its button and the plus");
});

test("the settings lead back to the first steps, on a phone too", () => {
  const view = settingsView({ settings: normalizeSettings({ welcome: false }), apiKey: "" }, {});
  const again = view.querySelector(".welcome-again");
  assert.strictEqual(again.textContent, labels("en").welcome.open);
  assert.strictEqual(again.tagName, "BUTTON", "it opens a window of the app, so it is a button and no link");
  assert.ok(again.closest(".about-help"), "under the help");
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const phone = settingsView({ settings: normalizeSettings({}), apiKey: "" }, {});
    assert.ok(phone.querySelector(".welcome-again"), "a sheet there");
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("on a phone the model's page says whether texts go to the model at this address, and changes it", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const text = labels("en", "ios");
    const changes = [];
    const settings = normalizeSettings({ endpoint: "https://openrouter.ai/api/v1", way: "online" });
    const view = settingsView({ settings, apiKey: "" }, { onChange: (next) => changes.push(next.modelConsent) });
    const field = fieldNamed(view, text.modelConsentSetting);
    assert.ok(field, "the switch");
    assert.ok(field.textContent.includes("openrouter.ai"), "names the address");
    assert.ok(field.closest(".field:not(.field .field)").previousElementSibling.matches(".section-gap"), "set apart from the test above (author 2026-12-02)");
    const toggle = field.querySelector("input");
    assert.strictEqual(toggle.checked, false, "not allowed until asked");
    toggle.checked = true;
    toggle.dispatchEvent(new dom.window.Event("change"));
    assert.deepStrictEqual(changes, [{ host: "openrouter.ai", allowed: true }]);
    const without = settingsView({ settings: normalizeSettings({}), apiKey: "" }, {});
    assert.strictEqual(fieldNamed(without, text.modelConsentSetting), undefined, "no address, nothing to allow");
    const desktop = (delete globalThis.TRIGLOSA_SYSTEM, settingsView({ settings, apiKey: "" }, {}));
    assert.strictEqual(fieldNamed(desktop, labels("en").modelConsentSetting || "-"), undefined, "a computer does not ask");
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("the anonymous count is a switch under About on a computer, and not on a phone", () => {
  const text = labels("en");
  const changes = [];
  const view = settingsView({ settings: normalizeSettings({}), apiKey: "" }, { onChange: (next) => changes.push(next.stats) });
  const field = fieldNamed(view, text.statsSetting);
  assert.ok(field.closest('.settings-page[data-page="about"]'));
  assert.ok(field.querySelector("label svg"), "a heart before the name, as the rating's box has");
  assert.strictEqual(field.querySelector("label + .about-links").textContent, text.statsWhy, "why a yes helps, under the name in ordinary ink");
  const toggle = field.querySelector("input");
  assert.strictEqual(toggle.checked, false, "unanswered is off");
  toggle.checked = true;
  toggle.dispatchEvent(new dom.window.Event("change"));
  assert.deepStrictEqual(changes, [true]);
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    assert.strictEqual(fieldNamed(settingsView({ settings: normalizeSettings({}), apiKey: "" }, {}), text.statsSetting), undefined);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("the release notes are a link beside the version, without an update check", () => {
  const text = labels("en");
  const view = settingsView({ settings: normalizeSettings({}), apiKey: "" }, {});
  const link = [...view.querySelectorAll("a.text-link")].find((node) => node.textContent === text.aboutNotes);
  assert.ok(link, "there before any check");
  assert.strictEqual(link.href, "https://github.com/mdd335/triglosa/releases");
});

test("a copy from the Microsoft Store has no update check of its own", async () => {
  const text = labels("en");
  const view = settingsView({ settings: normalizeSettings({}), apiKey: "" }, {}, { storeCopy: async () => true });
  assert.ok(view.querySelector(".update-check"), "until the shell has answered");
  await new Promise((done) => setTimeout(done, 0));
  assert.ok(!view.querySelector(".update-check"));
  assert.ok(!view.textContent.includes(text.updatesHint));
  assert.ok([...view.querySelectorAll("a.text-link")].some((node) => node.textContent === text.aboutNotes));
});

test("a newer version's page is a link behind what was found, never a button", async () => {
  const text = labels("en");
  const url = "https://github.com/mdd335/triglosa/releases/tag/v99.0.0";
  const view = settingsView({ settings: normalizeSettings({}), apiKey: "" }, {},
    { findUpdate: async () => ({ newer: true, version: "99.0.0", url }) });
  document.body.append(view);
  try {
    view.querySelector(".update-check").click();
    await new Promise((done) => setTimeout(done, 20));
    const link = [...view.querySelectorAll("a.text-link")].find((node) => node.textContent === text.updatesDownload);
    assert.ok(link, "the way to the download page");
    assert.strictEqual(link.href, url);
    assert.ok(link.parentElement.textContent.startsWith(text.updatesFound("99.0.0")));
    assert.ok(![...view.querySelectorAll("button")].some((node) => node.textContent === text.updatesDownload));
  } finally {
    view.remove();
  }
});

test("what is about a whole group stands apart from the line under one control", () => {
  const text = labels("en");
  const view = settingsView({ settings: normalizeSettings({}), apiKey: "" }, {});
  const lead = [...view.querySelectorAll(".group-hint")].map((node) => node.textContent);
  assert.ok(lead.includes(text.shortcutsLead));
  assert.ok(lead.includes(text.pointerUnreliable));
  assert.ok(fieldNamed(view, text.permission).querySelector(".hint.standalone").textContent.startsWith(text.permissionTrust(text.permissionNames.override)));
  assert.ok(!fieldNamed(view, text.glance).querySelector(".standalone"), "a switch's own line stays as it is");
});

test("each group is a page of its own, one shown at a time, chosen in the list beside them", () => {
  const text = labels("de");
  const draw = () => settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} });
  openPage("languages");
  let view = draw();
  document.body.append(view);
  const entries = () => [...view.querySelectorAll(".settings-nav .settings-entry")];
  const pages = () => [...view.querySelectorAll(".settings-page")];
  assert.deepStrictEqual(entries().map((node) => node.textContent), [
    text.groupLanguages, text.groupModel, text.groupTranslation, text.groupVocabulary, text.groupLearning,
    text.groupWindow, text.groupShortcuts, text.groupReadingEntry, text.groupCards, text.groupSync, text.groupAbout,
  ]);
  assert.ok(entries().every((node) => node.querySelector("svg")), "each with its symbol");
  /* Anki's page holds nothing but Anki: named for it, with the symbol of
     saving in Anki, over syncing; the vocabulary and learning after the
     translations, which hold the terms and verbs (author 2026-12-06). */
  assert.strictEqual(text.groupCards, "Anki");
  assert.strictEqual(view.querySelector('.settings-entry[data-page="cards"] svg').innerHTML, icon("anki").innerHTML);
  assert.ok(entries().every((node) => node.querySelector("span").dataset.name === node.textContent),
    "each name held once more for its width in bold");
  assert.deepStrictEqual(pages().map((node) => node.querySelector("h2.group").textContent),
    entries().map((node) => node.textContent).map((name) => (name === text.groupReadingEntry ? text.groupReading : name)),
    "each page under its own name, the list naming one shorter");
  const showing = () => pages().filter((node) => !node.hidden).map((node) => node.dataset.page);
  assert.deepStrictEqual(showing(), ["languages"]);
  assert.strictEqual(entries()[0].getAttribute("aria-current"), "page");

  entries()[7].click();
  assert.deepStrictEqual(showing(), ["reading"], "a click shows that page alone");
  assert.ok(fieldNamed(view, text.permission), "with what stands in it");
  assert.strictEqual(entries()[0].getAttribute("aria-current"), null);

  /* A change redraws the window: it stays on the page. */
  view.remove();
  view = draw();
  document.body.append(view);
  assert.deepStrictEqual(showing(), ["reading"], "kept past a redraw");

  /* Up and down step through the list. */
  entries()[7].dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  assert.deepStrictEqual(showing(), ["cards"]);
  entries()[8].dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
  assert.deepStrictEqual(showing(), ["reading"]);

  /* Anki's page leads to the import, which is the vocabulary's. */
  const toImport = view.querySelector('.settings-page[data-page="cards"] .text-link');
  assert.strictEqual(toImport.textContent, text.groupVocabulary);
  toImport.click();
  assert.deepStrictEqual(showing(), ["vocabulary"]);
  entries()[7].click();

  /* Asked for from outside: the update entry, a card's deck. */
  openPage("about");
  assert.deepStrictEqual(showing(), ["about"], "shown at once where the window stands");
  openPage("nonsense");
  assert.deepStrictEqual(showing(), ["languages"], "a page that does not exist opens the first");
  view.remove();
  openPage("languages");
});

test("the languages' page says what the list decides; the hover and the kept readings stand last before the terms and verbs on the translations' page", () => {
  for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
    const text = labels(code);
    assert.ok(text.languagesIntro && text.showTerms && text.showVerbs, `${code} has the words`);
  }
  const text = labels("de");
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} });
  const languages = view.querySelector('.settings-page[data-page="languages"]');
  assert.deepStrictEqual([...languages.querySelector(".languages-after").querySelectorAll(".group-hint")].map((node) => node.textContent),
    [...text.languagesIntro(false), text.languagesLevel], "the two paragraphs and the level, under the rows");
  for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) assert.ok(labels(code).moreLanguage(4) && labels(code).moreLanguage(11) && labels(code).moreLanguagesHeading && labels(code).languagesLevel, code);
  const translation = view.querySelector('.settings-page[data-page="translation"]');
  const heading = translation.querySelector("h2.group.within");
  assert.strictEqual(heading.textContent, text.groupSections, "the terms and verbs under a heading of their own");
  const fields = [...translation.querySelectorAll(".field")];
  const before = fields.filter((node) => heading.compareDocumentPosition(node) & 2);
  const names = before.map((node) => node.querySelector(":scope > label").textContent);
  assert.deepStrictEqual(names.slice(-2), [text.glance, text.kept]);
  assert.ok(fields.some((node) => node.querySelector(":scope > label")?.textContent === text.showTerms && heading.compareDocumentPosition(node) & 4));
  assert.ok(names.indexOf(text.devicePairs) < names.indexOf(text.glance));
});

test("a setting with two answers is a switch beside its name, turned only by a click on itself", () => {
  const text = labels("en");
  const changes = [];
  const view = settingsView({ settings: normalizeSettings({ languages: ["en", "es"] }), apiKey: "" },
    { onChange: (next) => changes.push(next), onKeyChange: () => {} });
  document.body.append(view);
  const row = fieldNamed(view, text.glance);
  assert.ok(row.classList.contains("beside"), "at the row's right end");
  const toggle = row.querySelector("input.toggle");
  assert.strictEqual(toggle.type, "checkbox");
  assert.strictEqual(toggle.getAttribute("role"), "switch");
  assert.strictEqual(row.querySelector("select"), null, "no list of on and off");
  assert.strictEqual(toggle.getAttribute("aria-label"), text.glance);
  row.querySelector("label").click();
  assert.strictEqual(changes.length, 0, "the name does not turn it");
  toggle.click();
  assert.strictEqual(changes.at(-1).glance, !normalizeSettings({}).glance);
  view.remove();
});

/* The note type is asked about a deck: not shown before one is chosen, and
   once it is, one of Anki's own types is always set — no empty entry to go
   back to. */
test("the note type follows the deck and has no empty entry", async (t) => {
  const text = labels("en");
  const failing = globalThis.fetch;
  globalThis.fetch = async (url, { body }) => {
    if (!String(url).includes("8765")) throw new TypeError("fetch failed");
    const { action } = JSON.parse(body);
    const result = { version: 6, deckNames: ["Vokabeln"], modelNames: ["Basic", "Cloze"], findNotes: [],
      modelFieldNames: ["Front", "Back"] }[action] ?? null;
    return { ok: true, text: async () => JSON.stringify({ result, error: null }) };
  };
  t.after(() => { globalThis.fetch = failing; });
  const changes = [];
  const open = async (deck) => {
    const settings = normalizeSettings({ languages: ["en", "es"],
      cards: { anki: { enabled: true, decks: { es: { deck, noteType: "", fields: { term: "", meaning: "", note: "" } } } } } });
    const view = settingsView({ settings, apiKey: "" }, { onChange: (next) => changes.push(next), onKeyChange: () => {} });
    document.body.append(view);
    t.after(() => view.remove());
    await new Promise((resolve) => setTimeout(resolve, 20));
    const again = [...view.querySelectorAll(".anki-body button")].find((node) => node.textContent === text.ankiRecheck);
    if (again) {
      again.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return view;
  };

  const none = await open("");
  assert.ok(fieldNamed(none, text.ankiDeck), "the deck is asked");
  assert.ok(!fieldNamed(none, text.ankiNoteType), "the note type not before a deck");

  const chosen = await open("Vokabeln");
  const list = fieldNamed(chosen, text.ankiNoteType).querySelector("select");
  assert.deepStrictEqual([...list.options].map((o) => o.value), ["Basic", "Cloze"], "no empty entry");
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.strictEqual(changes.at(-1).cards.anki.decks.es.noteType, "Basic", "the first is set where none was");
});

test("the flashcard group's questions are worded so", () => {
  const text = labels("de");
  assert.strictEqual(text.ankiEnabled, "Speichern in Anki anbieten", "worded so: nothing goes to Anki by itself");
});

/* On a phone the list of pages is a screen of its own, as in the system's
   settings: an entry leads on to its page, the way back leads to the list,
   and the place survives the redraw every change causes. */
test("the phone's settings are a list that leads on to each page", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const text = labels("de");
    const settings = normalizeSettings({ languages: ["de", "es"] });
    let placed = 0;
    const handlers = { onChange: () => {}, onKeyChange: () => {}, onPlace: () => { placed += 1; } };
    backToList();
    let view = settingsView({ settings, apiKey: "" }, handlers);
    assert.ok(view.classList.contains("on-list"), "opened on the list");
    const entries = [...view.querySelectorAll(".settings-entry")];
    assert.ok(entries.every((entry) => entry.querySelectorAll("svg").length === 2), "a symbol and a chevron each");
    view.querySelector('.settings-entry[data-page="model"]').click();
    assert.ok(!view.classList.contains("on-list"));
    assert.strictEqual(placed, 1, "the sheet is told, to change its bar");
    assert.strictEqual(onPageList(), false);
    view = settingsView({ settings, apiKey: "" }, handlers);
    assert.ok(!view.classList.contains("on-list"), "a redraw stays on the page");
    assert.strictEqual(view.querySelector(".settings-page:not([hidden])").dataset.page, "model");
    backToList();
    assert.ok(view.classList.contains("on-list"), "and the way back leads to the list");
    openPage("cards");
    assert.ok(!view.classList.contains("on-list"), "a page asked for from outside is opened");
    assert.strictEqual(view.querySelector(".settings-page:not([hidden])").dataset.page, "cards");
    assert.ok(text.settings);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
    backToList();
  }
});

test("on a computer there is no list screen, whatever the phone left", () => {
  openPage("model");
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} });
  assert.ok(!view.classList.contains("on-list"));
  assert.ok([...view.querySelectorAll(".settings-entry")].every((entry) => entry.querySelectorAll("svg").length === 1));
});

test("entering it yourself offers known addresses as buttons under the hint, a computer's own servers on a computer", () => {
  const text = labels("de");
  const draw = () => {
    const changes = [];
    const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"], way: "own", endpoint: "https://llm.example/v1" }), apiKey: "" },
      { onChange: (next) => changes.push(next), onKeyChange: () => {} });
    const box = fieldNamed(view, text.endpoint);
    return { box, buttons: [...box.querySelectorAll("button")], changes };
  };
  const { box, buttons, changes } = draw();
  assert.deepStrictEqual(buttons.map((button) => button.textContent), ["OpenAI", "Google Gemini", "Mistral", "Anthropic", "LM Studio", "Ollama"]);
  assert.deepStrictEqual([...box.querySelectorAll(".hint:not(.standalone)")].map((hint) => hint.textContent), [text.endpointHints.own]);
  assert.strictEqual(box.querySelector(".standalone").textContent, "Adresse eintragen für:", "ordinary text, no hint");
  assert.ok(!box.querySelector("select"), "an action, not a setting");
  buttons[1].click();
  assert.strictEqual(changes.at(-1).endpoint, "https://generativelanguage.googleapis.com/v1beta/openai");
  buttons[5].click();
  assert.strictEqual(changes.at(-1).endpoint, "http://127.0.0.1:11434/v1");
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    assert.deepStrictEqual(draw().buttons.map((button) => button.textContent), ["OpenAI", "Google Gemini", "Mistral", "Anthropic"], "a phone runs no server");
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("a cloud service's address asks for the model's name; any other leaves it to the server", () => {
  const text = labels("de");
  const hint = (endpoint) => fieldNamed(settingsView({ settings: normalizeSettings({ languages: ["de", "es"], way: "own", endpoint }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} }), text.model).querySelector(".hint").textContent;
  assert.strictEqual(hint("https://api.mistral.ai/v1"), text.modelHints.named);
  assert.strictEqual(hint("http://127.0.0.1:1234/v1"), text.modelHints.own);
  assert.strictEqual(hint("https://llm.example/v1"), text.modelHints.own);
});

for (const code of ["de", "en"]) {
  test(`under the fields only what matters on the way chosen (${code})`, () => {
    const text = labels(code);
    const hints = (view, name) => fieldNamed(view, name).querySelector(".hint").textContent;
    for (const [way, endpoint] of [["online", "https://openrouter.ai/api/v1"], ["own", "https://llm.example/v1"]]) {
      const view = settingsView({ settings: normalizeSettings({ languages: [code, "es"], way, endpoint }), apiKey: "" },
        { onChange: () => {}, onKeyChange: () => {} });
      if (way === "own") assert.strictEqual(hints(view, text.endpoint), text.endpointHints.own, way);
      assert.strictEqual(hints(view, text.model), text.modelHints[way], way);
      assert.strictEqual(hints(view, text.apiKey), text.apiKeyHints[way], way);
    }
  });

  test(`under Online's model field the recommended model, and a button back to it from any other (${code})`, () => {
    const text = labels(code);
    const draw = (model) => {
      const changes = [];
      const view = settingsView({ settings: normalizeSettings({ languages: [code, "es"], way: "online", endpoint: ONLINE.endpoint, model }), apiKey: "" },
        { onChange: (next) => changes.push(next), onKeyChange: () => {} });
      return { box: fieldNamed(view, text.model), view, changes };
    };
    const filled = draw(ONLINE.model);
    assert.strictEqual(filled.box.querySelector(".standalone").textContent, text.setupRecommended(ONLINE.title, true));
    assert.strictEqual(filled.box.querySelector("button"), null, "it stands there: no button");
    assert.ok(!filled.view.querySelector(".setup-steps").textContent.includes(ONLINE.title), "not under the steps");
    const other = draw("openai/gpt-6-luna");
    assert.strictEqual(other.box.querySelector(".standalone").textContent, text.setupRecommended(ONLINE.title, false));
    other.box.querySelector(".address-fills button").click();
    assert.strictEqual(other.changes.at(-1).model, ONLINE.model);
    const own = settingsView({ settings: normalizeSettings({ languages: [code, "es"], way: "own", endpoint: "https://llm.example/v1" }), apiKey: "" },
      { onChange: () => {}, onKeyChange: () => {} });
    assert.strictEqual(fieldNamed(own, text.model).querySelector(".standalone"), null, "not on any provider");
  });

  test(`a reader who never chose sees OpenRouter chosen, saved only once they act (${code})`, async () => {
    const text = labels(code);
    const changes = [];
    const keys = [];
    const view = settingsView({ settings: normalizeSettings({ languages: [code, "es"] }), apiKey: "" },
      { onChange: async (next) => changes.push(next), onKeyChange: async (next) => keys.push([next, changes.length]) });
    assert.strictEqual(view.querySelector(".setup-choice[aria-pressed=true]").dataset.way, "online");
    assert.ok(view.querySelector(".setup-steps"), "its steps shown");
    assert.strictEqual(fieldNamed(view, text.endpoint), undefined, "no address field");
    assert.strictEqual(fieldNamed(view, text.model).querySelector("input").value, ONLINE.model);
    assert.strictEqual(changes.length, 0, "nothing saved by drawing");
    const key = fieldNamed(view, text.apiKey).querySelector("input");
    key.value = "sk-test";
    key.dispatchEvent(new window.Event("input"));
    key.dispatchEvent(new window.Event("change"));
    await new Promise((done) => setTimeout(done));
    assert.deepStrictEqual({ way: changes[0].way, endpoint: changes[0].endpoint, model: changes[0].model },
      { way: "online", endpoint: ONLINE.endpoint, model: ONLINE.model }, "the way made the one in use");
    assert.deepStrictEqual(keys, [["sk-test", 1]], "before the key is kept, as that way's");
    const own = settingsView({ settings: normalizeSettings({ languages: [code, "es"], way: "own" }), apiKey: "" },
      { onChange: () => {}, onKeyChange: () => {} });
    assert.strictEqual(own.querySelector(".setup-choice[aria-pressed=true]").dataset.way, "own", "a way chosen stays chosen");
  });

  test(`Online has no address to change: it is OpenRouter's (${code})`, () => {
    const text = labels(code);
    const settings = normalizeSettings({ languages: [code, "es"], way: "online", endpoint: "https://openrouter.ai/api/v" });
    assert.strictEqual(settings.endpoint, ONLINE.endpoint, "whatever the file says");
    const view = settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
    assert.strictEqual(fieldNamed(view, text.endpoint), undefined, "no field for it");
  });
}

/* About names the two other systems, Windows first, and leads to where the
   README says how to install there. */
for (const [system, others] of [["mac", ["Windows", "iPhone"]], ["windows", ["Mac", "iPhone"]], ["ios", ["Windows", "Mac"]]]) {
  test(`About names where else Triglosa runs (${system})`, () => {
    globalThis.TRIGLOSA_SYSTEM = system;
    try {
      for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
        const text = labels(code);
        const view = settingsView({ settings: normalizeSettings({ languages: [code, "es"] }), apiKey: "" },
          { onChange: () => {}, onKeyChange: () => {} });
        const about = view.querySelector('.settings-page[data-page="about"]');
        const link = [...about.querySelectorAll("a")].find((node) => node.href.endsWith("#installing"));
        assert.ok(link, `${code} ${system}: a link to the README's installing`);
        const at = others.map((name) => link.textContent.indexOf(name));
        assert.ok(at[0] >= 0 && at[1] > at[0], `${code} ${system}: ${link.textContent}`);
        assert.ok(!link.textContent.includes(system === "mac" ? "Mac" : system === "windows" ? "Windows" : "iPhone"));
        assert.ok(text.aboutElsewhere);
      }
    } finally {
      delete globalThis.TRIGLOSA_SYSTEM;
    }
  });
}

/* The files and the memory as a test has them (ui/vocabulary-exchange.js). */
function fakeExchange(plan) {
  const done = { saved: [], applied: [] };
  return {
    done,
    save: async (language) => done.saved.push(language),
    choose: async () => "the file",
    plan: async () => plan,
    apply: async (file, pack) => done.applied.push(pack ? [file, pack] : file),
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const buttonNamed = (root, name) => [...root.querySelectorAll("button")].find((node) => node.textContent === name);

test("the vocabulary has a page of its own: auto-hiding, then on a computer the export whole and per language, the import, the instructions", async (t) => {
  const text = labels("de");
  const exchange = fakeExchange(null);
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "", cardLanguages: ["it", "es"] },
    { onChange: () => {}, onKeyChange: () => {} }, { exchange });
  document.body.append(view);
  t.after(() => view.remove());
  const page = view.querySelector('.settings-page[data-page="vocabulary"]');
  assert.strictEqual(page.querySelector("h2.group").textContent, text.groupVocabulary);
  assert.ok(page.contains(fieldNamed(view, text.learnAutoHide)), "hiding learned words belongs to the vocabulary");
  assert.ok(page.querySelector(".section-gap"), "set apart from the way out and in");
  const learning = view.querySelector('.settings-page[data-page="learning"]');
  assert.strictEqual(learning.querySelector("h2.group").textContent, text.groupLearning);
  assert.ok(!learning.querySelector(".vocabulary-exchange"), "nothing of the export under learning");
  const whole = fieldNamed(view, text.vocabularyExport).querySelector("button");
  whole.click();
  await settle();
  assert.deepStrictEqual(exchange.done.saved, [""]);
  assert.strictEqual(whole.textContent, text.vocabularyExported);
  const bar = () => [...page.querySelectorAll(".anki-targets button")];
  assert.deepStrictEqual(bar().map((node) => node.textContent), ["Spanisch", "Italienisch"], "the vocabulary's languages, in the learning rules' order");
  assert.strictEqual(bar()[0].getAttribute("aria-pressed"), "true", "the first one shown first");
  assert.strictEqual(page.querySelector(".anki-targets").previousElementSibling.textContent, text.exportPerLanguage);
  const language = fieldNamed(view, text.vocabularyExportLanguage);
  assert.match(language.textContent, /Vokabeln auf Spanisch/);
  assert.match(language.textContent, /Lernfortschritte/);
  language.querySelector("button").click();
  await settle();
  assert.deepStrictEqual(exchange.done.saved, ["", "es"]);
  const other = fieldNamed(view, text.exchangeOther);
  assert.ok(buttonNamed(other, text.exchangeImportCopy) && buttonNamed(other, text.exchangeExportCopy));
  assert.ok(buttonNamed(fieldNamed(view, text.packMake), text.packCopy), "the word pack's prompt in a field of its own");
  /* Both explain the field as a whole: in the window's ink, above the buttons. */
  for (const [name, words] of [[text.exchangeOther, text.exchangeOtherHint], [text.packMake, text.packMakeHint]]) {
    const intro = fieldNamed(view, name).querySelector("label + p");
    assert.ok(intro.matches(".hint.standalone") && intro.textContent === words, `${name}: its text right under the name`);
    assert.ok(intro.nextElementSibling.matches("button, .button-row") && !intro.nextElementSibling.nextElementSibling, `${name}: the buttons last`);
  }
  /* A file that is no vocabulary is said, and nothing is offered to take. */
  buttonNamed(page, text.importChoose).click();
  await settle();
  const said = fieldNamed(document, text.vocabularyImport);
  assert.match(said.textContent, /kein Vokabular/);
  assert.ok(!buttonNamed(said, text.importTake));
});

test("a chosen file shows what it brings before anything is taken, and is taken on a button", async (t) => {
  const text = labels("de");
  const plan = { added: [{ word: "el perro" }, { word: "el gato" }], joined: [{ word: "el ingenio" }], same: 3, skipped: 1 };
  const exchange = fakeExchange(plan);
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} }, { exchange });
  document.body.append(view);
  t.after(() => view.remove());
  buttonNamed(view, text.importChoose).click();
  await settle();
  const box = document.querySelector(".import-plan");
  assert.match(box.textContent, /2 Vokabeln, noch nie gelernt: el perro, el gato/);
  assert.match(box.textContent, /1 Vokabel ist schon da/);
  assert.match(box.textContent, /3 Vokabeln sind schon da und bleiben, wie du sie hast/);
  assert.match(box.textContent, /1 Eintrag bleibt draußen/);
  assert.deepStrictEqual(exchange.done.applied, [], "nothing taken yet");
  buttonNamed(box, text.importTake).click();
  await settle();
  assert.deepStrictEqual(exchange.done.applied, ["the file"]);
  assert.ok(!document.querySelector(".import-plan"), "put away once taken");
  assert.strictEqual(document.querySelector(".foot-note")?.textContent, text.importSaid(3), "what it did said at the foot, the button being gone");
  document.querySelector(".foot-note")?.remove();
});

test("a failed write or take says it in the app's own words, not the system's", async (t) => {
  for (const code of ["de", "en", "ru"]) {
    const text = labels(code);
    const exchange = { ...fakeExchange({ added: [{ word: "el gato" }], joined: [], same: 0, skipped: 0 }),
      save: async () => { throw "Access is denied. (os error 5)"; },
      apply: async () => { throw new Error("os error 28"); } };
    const view = settingsView({ settings: normalizeSettings({ languages: [code, "es"] }), apiKey: "" },
      { onChange: () => {}, onKeyChange: () => {} }, { exchange });
    document.body.append(view);
    t.after(() => view.remove());
    const whole = fieldNamed(view, text.vocabularyExport).querySelector("button");
    whole.click();
    await settle();
    assert.strictEqual(whole.textContent, text.exportFailed);
    assert.ok(text.exportFailed && text.importFailed && !/os error|denied/.test(whole.textContent));
    buttonNamed(view, text.importChoose).click();
    await settle();
    const take = buttonNamed(view.querySelector(".import-plan"), text.importTake);
    take.click();
    await settle();
    assert.strictEqual(take.textContent, text.importFailed);
    view.remove();
  }
});

test("Choose file cannot open a second dialog while the first one is being answered", async (t) => {
  const text = labels("de");
  let release;
  const exchange = { ...fakeExchange(null), choose: () => { exchange.asked = (exchange.asked || 0) + 1; return new Promise((resolve) => { release = resolve; }); } };
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} }, { exchange });
  document.body.append(view);
  t.after(() => view.remove());
  const pick = buttonNamed(view, text.importChoose);
  pick.click();
  pick.click();
  await settle();
  assert.strictEqual(exchange.asked, 1);
  release("");
  await settle();
  buttonNamed(view, text.importChoose).click();
  await settle();
  assert.strictEqual(exchange.asked, 2, "pressable again once answered");
  release("");
});

test("every language cards are kept in has its learning rules, in the list of languages or not", async (t) => {
  const settings = normalizeSettings({ languages: ["de", "es"] });
  const changes = [];
  const view = settingsView({ settings, apiKey: "", cardLanguages: ["fr", "de"] }, { onChange: (next) => changes.push(next), onKeyChange: () => {} });
  document.body.append(view);
  t.after(() => view.remove());
  const names = [...view.querySelectorAll(".learn-rules .anki-targets button")].map((node) => node.textContent);
  assert.deepStrictEqual(names, ["Spanisch", "Französisch", "Deutsch"], "Spanish from the list, French from the cards, and the reader's own where cards were learned in it before it became theirs");
  view.querySelectorAll(".learn-rules .anki-targets button")[1].click();
  const rules = document.querySelector(".learn-rules");
  rules.querySelector("select").value = "produce";
  rules.querySelector("select").dispatchEvent(new window.Event("change"));
  assert.deepStrictEqual(Object.keys(changes.at(-1).learn.languages), ["fr"]);
});

test("the ratio warning for reviews per day is not shown at 0, which asks for no reviews at all", async (t) => {
  const warned = (reviewsPerDay) => {
    const settings = normalizeSettings({ languages: ["de", "es"], learn: { languages: { es: { newPerDay: 20, reviewsPerDay } } } });
    const view = settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
    document.body.append(view);
    t.after(() => view.remove());
    return !!view.querySelector(".learn-rules .hint.failed");
  };
  assert.strictEqual(warned(30), true, "30 reviews for 20 new words pile up");
  assert.strictEqual(warned(0), false, "0 is deliberate");
});

/* Starting at login is the system's to keep: read as the page is drawn,
   written on the switch — in a Store copy too, whose package declares a
   startup task for it (login.rs). */
test("starting at login is asked of the system and set there", async () => {
  const text = labels("de");
  const written = [];
  const atLogin = { read: async () => true, write: async (on) => { written.push(on); } };
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" }, { onChange: () => {} },
    { atLogin, storeCopy: async () => false });
  const toggle = fieldNamed(view, text.startAtLogin).querySelector("input");
  assert.strictEqual(toggle.disabled, true, "not to be turned before the system answered");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(toggle.checked, true);
  toggle.checked = false;
  toggle.dispatchEvent(new window.Event("change"));
  assert.deepStrictEqual(written, [false]);
  assert.strictEqual(fieldNamed(view, text.learnWindowButton ?? "-"), undefined, "the reading window's stack has no setting any more");

  const store = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" }, { onChange: () => {} },
    { atLogin, storeCopy: async () => true });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const kept = fieldNamed(store, text.startAtLogin).querySelector("input");
  assert.strictEqual(kept.checked, true, "a Store copy has the switch, and it shows the package's task");
  assert.strictEqual(kept.disabled, false);
});

test("a start-at-login switch the system refused flips back and says so under it", async () => {
  const text = labels("de");
  const atLogin = { read: async () => false, write: async () => { throw new Error("the Run key was not written"); } };
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" }, { onChange: () => {} },
    { atLogin, storeCopy: async () => false });
  const row = fieldNamed(view, text.startAtLogin);
  const toggle = row.querySelector("input");
  await new Promise((resolve) => setTimeout(resolve, 0));
  toggle.checked = true;
  toggle.dispatchEvent(new window.Event("change"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(toggle.checked, false);
  assert.ok(row.textContent.includes(text.startAtLoginFailed));
});

/* The reminder's time stands in the reminder's own box (author 2026-11-23). */
test("on a phone the reminder's time is in the reminder's box", () => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const view = settingsView({ settings: normalizeSettings({ learn: { remind: true } }), apiKey: "" }, {});
    const at = view.querySelector('input[type="time"]');
    assert.ok(at.closest(".remind-at"), "on a line of its own");
    assert.ok(at.closest(".field").querySelector(".toggle"), "in the box with the reminder's switch");
    assert.ok(!at.closest(".remind-at").querySelector("label"), "its name no heading of its own");
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

/* Syncing has a page of its own (author 2026-11-25): what it does, what it
   shares as a list and what keeps it quick, then the switch; where the files meet
   only once it is on — chosen on a Mac, a folder on Windows, nothing to
   choose on the iPhone — and what the last sync found. */
for (const system of ["mac", "windows", "ios"]) {
  test(`syncing's page says what it shares, and asks where only once it is on (${system})`, async () => {
    globalThis.TRIGLOSA_SYSTEM = system;
    try {
      const text = labels("de");
      const changes = [];
      const draw = (sync, synced = {}, chooseSyncFolder = async () => "") => settingsView(
        { settings: normalizeSettings({ languages: ["de", "es"], sync }), apiKey: "", synced },
        { onChange: (next) => changes.push(next), onKeyChange: () => {} }, { chooseSyncFolder });
      let page = draw({}).querySelector('.settings-page[data-page="sync"]');
      const lines = [...page.querySelectorAll("p.group-hint")].map((node) => node.textContent);
      assert.deepStrictEqual(lines, [text.syncIntro]);
      const folds = [...page.querySelectorAll("details.sync-fold")];
      assert.deepStrictEqual(folds.map((node) => node.querySelector("summary").textContent), [text.syncWhat, text.syncTipsHead]);
      assert.ok(folds.every((node) => !node.open), "both folds shut until opened");
      assert.ok(folds.every((node) => !node.querySelector("summary").textContent.endsWith(":")), "a title, not a lead-in");
      const [shared, tips] = folds.map((node) => [...node.querySelector(".sync-list").children].map((one) => one.textContent));
      assert.strictEqual(shared[0], text.syncShared[0]);
      assert.strictEqual(shared[0], "deine eingestellten Sprachen und Niveaus", "languages first");
      assert.deepStrictEqual(shared, text.syncShared);
      assert.ok(shared.includes("die Einstellung „Gelernte Vokabeln automatisch ausblenden“"));
      const windows = system === "windows";
      assert.deepStrictEqual(tips, windows ? text.syncFolderTips : text.syncTips);
      assert.strictEqual(folds[1].querySelector("p.hint").textContent, windows ? text.syncFolderTimes : text.syncTimes, "when it syncs, under the tips");
      assert.strictEqual(tips.some((one) => /Dropbox/.test(one)), windows, "a service named only where a folder syncs");
      assert.strictEqual(tips.some((one) => /Einstellungen/.test(one)), !windows, "iCloud's settings only where iCloud syncs");
      assert.ok(!tips.concat(text.syncTimes).some((one) => /\bdem iPhone|Das iPhone/.test(one)), "an iPhone, not the iPhone");
      assert.deepStrictEqual([...page.querySelectorAll(".field > label")].map((node) => node.textContent), [text.syncOn]);
      assert.ok(fieldNamed(page, text.syncOn).previousElementSibling.matches(".section-gap"), "set apart from the folds above (author 2026-12-02)");
      const toggle = fieldNamed(page, text.syncOn).querySelector("input");
      toggle.checked = true;
      toggle.dispatchEvent(new window.Event("change"));
      assert.strictEqual(changes.at(-1).sync.on, true);

      page = draw({ on: true, place: "folder", folder: "" }, {}, async () => "/Users/someone/Dropbox/Triglosa")
        .querySelector('.settings-page[data-page="sync"]');
      /* A Mac syncing through a folder of the reader's is told about that
         folder, not about iCloud. */
      const folderTips = [...page.querySelectorAll("details.sync-fold")][1].querySelectorAll("li");
      assert.deepStrictEqual([...folderTips].map((one) => one.textContent), system === "ios" ? text.syncTips : text.syncFolderTips);
      const named = [...page.querySelectorAll(".field > label")].map((node) => node.textContent);
      const expected = { mac: [text.syncOn, text.syncPlace, text.syncFolder, text.syncStatus],
        windows: [text.syncOn, text.syncFolder, text.syncStatus], ios: [text.syncOn, text.syncStatus] }[system];
      assert.deepStrictEqual(named, expected);
      assert.strictEqual(fieldNamed(page, text.syncStatus).querySelector(".hint").textContent, text.syncPending);
      if (system !== "ios") {
        assert.strictEqual(fieldNamed(page, text.syncFolder).querySelector(".hint").textContent, text.syncFolderNone);
        fieldNamed(page, text.syncFolder).querySelector("button").click();
        await new Promise((resolve) => setTimeout(resolve, 0));
        assert.strictEqual(changes.at(-1).sync.folder, "/Users/someone/Dropbox/Triglosa");
      }
    } finally {
      delete globalThis.TRIGLOSA_SYSTEM;
    }
  });
}

test("syncing's page says when it last synced and, a line below, the other devices — or what went wrong", () => {
  const text = labels("de");
  const now = Date.now();
  const status = (synced) => [...fieldNamed(settingsView(
    { settings: normalizeSettings({ languages: ["de", "es"], sync: { on: true } }), apiKey: "", synced },
    { onChange: () => {}, onKeyChange: () => {} }), text.syncStatus).querySelectorAll(".hint")];
  const time = new Date(now).toLocaleTimeString("de", { hour: "2-digit", minute: "2-digit" });
  const lines = status({ at: now, ok: true, others: [{ system: "ios", written: now }] });
  assert.deepStrictEqual(lines.map((node) => node.textContent), [
    `Zuletzt synchronisiert heute um ${time}.`,
    `Weitere Geräte: iPhone, letzte Änderung von dort heute um ${time}.`,
  ]);
  assert.ok(lines.every((node) => !node.classList.contains("failed")));
  assert.strictEqual(status({ at: now, ok: true, others: [] })[1].textContent, text.syncAlone);
  const full = status({ at: now, ok: true, others: [], warning: "quota" });
  assert.strictEqual(full[2].textContent, text.syncWarnings.quota);
  assert.ok(full[2].classList.contains("failed"));
  assert.strictEqual(status({ at: now, ok: true, others: [], warning: "unsent" })[2].textContent,
    "Dieser Mac hat seine letzten Änderungen noch nicht zu iCloud hochgeladen. Bitte lass Triglosa geöffnet und prüfe in den Systemeinstellungen unter deinem Namen › iCloud, ob iCloud Drive eingeschaltet ist.");
  const failed = status({ at: now, ok: false, fault: "icloud" });
  assert.deepStrictEqual(failed.map((node) => node.textContent), [text.syncFaults.icloud]);
  assert.ok(failed[0].classList.contains("failed"));
  assert.strictEqual(status({ at: now, ok: false, fault: "write", detail: "No space left on device" })[0].textContent,
    "Die Datei im Ordner wurde nicht gespeichert (No space left on device). Bitte versuche es noch einmal.");
  assert.strictEqual(status({ at: now, ok: false, fault: "nofolder" })[0].textContent, text.syncFaults.nofolder);
});

test("under the first language: what becomes of the cards kept, only where there are any", async () => {
  const { cardsHint } = await import("../../src/ui/settings-view.js");
  const de = labels("de");
  const settings = normalizeSettings({ languages: ["en", "es"] });
  assert.strictEqual(cardsHint(settings, {}, labels("en")), "");
  assert.strictEqual(cardsHint(settings, { en: 4 }, labels("en")), labels("en").firstLanguageKeeps);
  assert.strictEqual(cardsHint(settings, { en: 4, de: 312 }, labels("en")), "312 words in your vocabulary are written in German. New ones will be written in English.");
  assert.strictEqual(cardsHint(normalizeSettings({ languages: ["de", "es"] }), { en: 1 }, de), "Eine deiner Vokabeln ist auf Englisch geschrieben. Neue werden auf Deutsch geschrieben.");
  const view = settingsView({ settings, apiKey: "", cardsWritten: { de: 2 } }, { onChange: () => {}, onKeyChange: () => {} });
  assert.ok(view.textContent.includes("2 words in your vocabulary are written in German. New ones will be written in English."));
});

test("on a phone, the vocabulary goes out through the share sheet and comes in from a file, as on a computer", async (t) => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  t.after(() => delete globalThis.TRIGLOSA_SYSTEM);
  const text = labels("de");
  let shared = false;
  const exchange = { ...fakeExchange(null), save: async (language) => { exchange.done.saved.push(language); return shared; } };
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "", cardLanguages: ["es"] },
    { onChange: () => {}, onKeyChange: () => {} }, { exchange });
  document.body.append(view);
  t.after(() => view.remove());
  assert.ok(view.querySelector(".vocabulary-exchange"), "the same fields as on a computer");
  const whole = fieldNamed(view, text.vocabularyExport);
  assert.ok(whole.textContent.includes(text.vocabularyExportHintPhone), "the share sheet, not the Downloads folder");
  assert.ok(!view.textContent.includes("Downloads"));
  const button = whole.querySelector("button");
  button.click();
  await settle();
  assert.deepStrictEqual(exchange.done.saved, [""]);
  assert.strictEqual(button.textContent, text.vocabularyExportDo, "a sheet closed with nothing done says nothing");
  assert.strictEqual(button.disabled, false);
  shared = true;
  button.click();
  await settle();
  assert.strictEqual(button.textContent, text.vocabularyExportedPhone);
  assert.match(fieldNamed(view, text.vocabularyExportLanguage).textContent, /Vokabeln auf Spanisch/);
  assert.ok(buttonNamed(view, text.importChoose), "a file chosen in the Files app");
});

test("an export that fails says so in the phone's words, with the button's own name back after", async (t) => {
  globalThis.TRIGLOSA_SYSTEM = "ios";
  t.after(() => delete globalThis.TRIGLOSA_SYSTEM);
  const text = labels("de");
  const exchange = { ...fakeExchange(null), save: async () => { throw new Error("disk"); } };
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} }, { exchange });
  document.body.append(view);
  t.after(() => view.remove());
  const button = fieldNamed(view, text.vocabularyExport).querySelector("button");
  button.click();
  await settle();
  assert.strictEqual(button.textContent, text.exportFailedPhone);
  assert.ok(button.classList.contains("failed"));
});

test("the address and model fields are typed as they stand: no capital, no autocorrection, a URL keyboard for the address", () => {
  const text = labels("en");
  const view = settingsView({ settings: normalizeSettings({ languages: ["en", "es"], way: "own", endpoint: "" }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} });
  const address = fieldNamed(view, text.endpoint).querySelector("input");
  for (const input of [address, fieldNamed(view, text.model).querySelector("input")]) {
    assert.strictEqual(input.getAttribute("autocapitalize"), "off");
    assert.strictEqual(input.getAttribute("autocorrect"), "off");
    assert.strictEqual(input.spellcheck, false);
  }
  assert.strictEqual(address.getAttribute("inputmode"), "url");
});

for (const system of ["mac", "ios"]) {
  test(`syncing that keeps failing marks the list's entry and the line saying what is wrong, both or neither (${system})`, async (t) => {
    t.after(() => { delete globalThis.TRIGLOSA_SYSTEM; });
    globalThis.TRIGLOSA_SYSTEM = system;
    const text = labels("de");
    const draw = (synced, on = true) => settingsView({ settings: normalizeSettings({ languages: ["de", "es"], sync: { on, place: "icloud" } }), apiKey: "", synced },
      { onChange: () => {}, onKeyChange: () => {} }, { findUpdate: async () => null });
    const marks = (view) => ({
      entry: !!view.querySelector('.settings-entry[data-page="sync"] .warning-mark'),
      line: [...view.querySelectorAll('.settings-page[data-page="sync"] .hint.failed .warning-mark')].length,
    });
    const once = { at: 1, ok: false, fault: "icloud", troubled: 1 };
    assert.deepStrictEqual(marks(draw(once)), { entry: false, line: 0 }, "one fault: a red line, no mark");
    assert.strictEqual(draw(once).querySelector('.settings-page[data-page="sync"] .hint.failed')?.textContent, text.syncFaults.icloud);
    assert.deepStrictEqual(marks(draw({ ...once, troubled: 2 })), { entry: true, line: 1 });
    assert.deepStrictEqual(marks(draw({ at: 1, ok: true, others: [], warning: "quota", troubled: 1 })), { entry: true, line: 1 });
    assert.deepStrictEqual(marks(draw({ at: 1, ok: true, others: [] })), { entry: false, line: 0 });
    assert.deepStrictEqual(marks(draw({ ...once, troubled: 5 }, false)), { entry: false, line: 0 }, "syncing off: nothing marked");
    assert.strictEqual(draw({ ...once, troubled: 2 }).querySelector(".settings-entry .warning-mark").getAttribute("aria-label"), text.syncAttention);
  });
}

test("the connection test's answer outlives a redraw while it is about what is set", async () => {
  /* The key's field saves as the focus goes to the button, and the save
     draws the page anew: what the test then says must stand on the page
     standing, and once a new key is set, the old answer is not its. */
  const text = labels("en");
  const settings = normalizeSettings({ languages: ["en", "de"], way: "online", endpoint: ONLINE.endpoint, model: ONLINE.model });
  const draw = (apiKey) => {
    const view = settingsView({ settings, apiKey }, { onChange: () => {}, onKeyChange: () => {} });
    document.getElementById("app").replaceChildren(view);
    const button = [...view.querySelectorAll("button")].find((node) => node.textContent === text.testConnection);
    return { button, line: () => button.parentElement.querySelector(".hint") };
  };
  const first = draw("sk-one");
  first.button.click();
  const second = draw("sk-one");
  await new Promise((done) => setTimeout(done, 20));
  assert.notStrictEqual(second.line().textContent, "", "said on the page drawn meanwhile");
  assert.notStrictEqual(second.line().textContent, text.testing, "the answer, not the asking");
  assert.strictEqual(draw("sk-one").line().textContent, second.line().textContent, "and again after the next redraw");
  assert.strictEqual(draw("sk-two").line().textContent, "", "a new key: the old answer goes");
});

test("an address just typed is tested without the last server's key and model", async () => {
  const text = labels("en");
  const sent = [];
  const before = answering;
  answering = async (url, init) => {
    sent.push({ url, key: init.headers.Authorization, model: JSON.parse(init.body).model });
    return new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 });
  };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  try {
    const settings = normalizeSettings({ languages: ["en", "de"], way: "own", endpoint: "https://api.groq.com/openai/v1", model: "old" });
    const view = settingsView({ settings, apiKey: "gsk-old" }, { onChange: () => {}, onKeyChange: () => {} });
    document.getElementById("app").replaceChildren(view);
    fieldNamed(view, text.endpoint).querySelector("input").value = "https://llm.example/v1 ";
    fieldNamed(view, text.model).querySelector("input").value = "new";
    [...view.querySelectorAll("button")].find((node) => node.textContent === text.testConnection).click();
    await new Promise((done) => setTimeout(done, 20));
    assert.deepStrictEqual(sent, [{ url: "https://llm.example/v1/chat/completions", key: undefined, model: "new" }]);
  } finally {
    answering = before;
    delete globalThis.localStorage;
  }
});

test("how far the model thinks is chosen under its key, with what the choice costs, in every language", () => {
  for (const language of INTERFACE_LANGUAGES) {
    const text = labels(language);
    for (const chosen of ["fast", "thorough", "model"]) {
      const changes = [];
      const settings = normalizeSettings({ languages: [language, "de", "en"], way: "own", endpoint: "http://x/v1", model: "m", thinking: chosen });
      const view = settingsView({ settings, apiKey: "" }, { onChange: (next) => changes.push(next), onKeyChange: () => {} });
      const node = [...view.querySelectorAll(".field")].find((one) => one.querySelector("label")?.textContent === text.thinking);
      assert.ok(node.textContent.includes(text.thinkingHints[chosen]), language);
      assert.strictEqual(node.textContent.includes(text.thinkingLocal), chosen === "thorough", "any provider: local ones too");
      const online = settingsView({ settings: normalizeSettings({ ...settings, way: "online" }), apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
      assert.ok(!online.textContent.includes(text.thinkingLocal), "OpenRouter has no local model");
      assert.strictEqual(node.querySelector(".hint.failed")?.textContent, chosen === "model" ? text.thinkingCosts : undefined, "the cost in red, only there");
      const choice = node.querySelector("select");
      assert.deepStrictEqual([...choice.options].map((one) => one.textContent), Object.values(text.thinkingModes));
      assert.strictEqual(choice.value, chosen);
      choice.value = "model";
      choice.dispatchEvent(new dom.window.Event("change"));
      assert.strictEqual(changes.at(-1).thinking, "model");
    }
  }
});

test("the connection test comes into view, and says of a model on this computer that no text leaves it", async (t) => {
  t.after(() => { answering = unanswered; delete dom.window.Element.prototype.scrollIntoView; });
  const seen = [];
  dom.window.Element.prototype.scrollIntoView = function scrolled(how) { seen.push([this.className, how.block]); };
  for (const language of INTERFACE_LANGUAGES) {
    const text = labels(language);
    for (const [endpoint, model, here] of [
      ["http://127.0.0.1:1234/v1", "gemma", true],
      ["http://localhost:11434/v1", "gpt-oss:120b-cloud", false],
      ["http://192.168.1.20:1234/v1", "gemma", false],
      ["https://api.mistral.ai/v1", "mistral-small", false],
    ]) {
      answering = async () => new Response(JSON.stringify({ model, data: [{ id: model }], choices: [{ message: { content: "ok" }, finish_reason: "stop" }] }), { headers: { "content-type": "application/json" } });
      const view = settingsView({ settings: normalizeSettings({ languages: [language, "de", "en"], way: "own", endpoint, model }), apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} });
      document.getElementById("app").replaceChildren(view);
      [...view.querySelectorAll("button")].find((node) => node.textContent === text.testConnection).click();
      await new Promise((done) => setTimeout(done, 20));
      assert.strictEqual(view.querySelector(".test-said").textContent, text.testOk(model, false, here), `${language}: ${endpoint}`);
    }
    assert.notStrictEqual(text.testOk("gemma", false, true), text.testOk("gemma", false, false), language);
  }
  assert.ok(seen.length && seen.every(([name, block]) => name.includes("test-said") && block === "nearest"));
});

test("the import's preview accounts for every entry of the file: a word written twice is said, not lost", async () => {
  const text = labels("en");
  const { importPlan } = await import("../../src/exchange.js");
  const { emptyMemory } = await import("../../src/memory.js");
  const file = JSON.stringify({ words: {
    a: { language: "de", word: "sein", state: "learning" },
    b: { language: "de", word: "sein", state: "learning", meanings: [{ text: "his" }] },
    c: { language: "de", word: "-jährig", state: "learning" },
    d: { language: "de", word: "das Haus", state: "kept" },
  } });
  const exchange = { choose: async () => file, plan: async (given) => importPlan(emptyMemory(), given, { replay: () => null }), save: async () => {}, apply: async () => {} };
  const settings = normalizeSettings({ languages: ["en", "de"] });
  const view = settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} }, { exchange });
  document.getElementById("app").replaceChildren(view);
  [...view.querySelectorAll("button")].find((node) => node.textContent === text.importChoose).click();
  await new Promise((done) => setTimeout(done, 20));
  const said = document.getElementById("app").textContent;
  assert.ok(said.includes(text.importFresh(2)), "both words, the suffix among them, never learned");
  assert.ok(!said.includes("with learning history"), "none brings answers");
  assert.ok(said.includes(text.importTwice(1)), "the word written twice is said");
  assert.ok(said.includes(`${text.importKept(1)} das Haus`), "a word kept, not asked, is said apart");
  assert.ok(!said.includes(text.importSkipped(1)));
  [...document.querySelectorAll("button")].find((node) => node.textContent === text.importAside)?.click();
});

test("Anki's page names the vocabulary page by its own name in every language", async () => {
  for (const code of INTERFACE_LANGUAGES) {
    const text = labels(code, "mac");
    const linked = [];
    text.ankiImport((word) => (linked.push(word), word));
    assert.deepStrictEqual(linked, [text.groupVocabulary], code);
  }
});

/* The switch that puts words made in Triglosa first stands only where the
   language holds imported words (author 2026-12-18). */
test("the switch for words made here before imported ones stands only where words were imported", async (t) => {
  const settings = normalizeSettings({ languages: ["de", "es"] });
  const changes = [];
  const switchIn = (importedLanguages) => {
    const view = settingsView({ settings, apiKey: "", importedLanguages }, { onChange: (next) => changes.push(next), onKeyChange: () => {} });
    document.body.append(view);
    t.after(() => view.remove());
    return [...view.querySelectorAll(".learn-rules .field")].find((node) => node.textContent.includes(labels("de").learnOwnFirst))?.querySelector("input");
  };
  assert.strictEqual(switchIn([]), undefined);
  const toggle = switchIn(["es"]);
  assert.strictEqual(toggle.checked, true, "on by default");
  toggle.checked = false;
  toggle.dispatchEvent(new window.Event("change"));
  assert.strictEqual(changes.at(-1).learn.languages.es.ownFirst, false);
});

test("a file's new words go into the word pack the file names, renamed or emptied by the reader", async (t) => {
  const text = labels("de");
  const exchange = fakeExchange({ added: [{ word: "la sartén" }], joined: [], same: 0, skipped: 0, pack: "Küche" });
  const view = settingsView({ settings: normalizeSettings({ languages: ["de", "es"] }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} }, { exchange });
  document.body.append(view);
  t.after(() => view.remove());
  buttonNamed(view, text.importChoose).click();
  await settle();
  const name = document.querySelector(".import-plan input.import-pack");
  assert.strictEqual(name.value, "Küche");
  name.value = "Kochen";
  name.dispatchEvent(new window.Event("input"));
  buttonNamed(document.querySelector(".import-plan"), text.importTake).click();
  await settle();
  assert.deepStrictEqual(exchange.done.applied, [["the file", "Kochen"]]);
  document.querySelector(".foot-note")?.remove();
  /* A plan that adds nothing new asks for no name. */
  exchange.plan = async () => ({ added: [], joined: [{ word: "el gato" }], same: 0, skipped: 0, pack: "Küche" });
  buttonNamed(view, text.importChoose).click();
  await settle();
  assert.ok(!document.querySelector(".import-plan input.import-pack"));
});

/* The words a reader has already (author 2026-12-18): their version kept,
   the file's taken, or left out — chosen in the preview, planned anew and
   taken as chosen; a name already given said under the field. */
test("the import's preview lets the reader choose what becomes of words they have, and says a name given already", async () => {
  const text = labels("de");
  const { importPlan } = await import("../../src/exchange.js");
  const { emptyMemory, withCard } = await import("../../src/memory.js");
  let memory = withCard(emptyMemory(), { language: "fr", word: "le four", card: { meanings: [{ text: "der Ofen", note: "" }] } });
  memory = importPlan(memory, JSON.stringify({ pack: "Küche", words: [{ language: "fr", word: "la poêle" }] }), { replay: () => null }).memory;
  const file = JSON.stringify({ pack: "Küche", words: [{ language: "fr", word: "le four", meanings: [{ text: "der Backofen" }] }, { language: "fr", word: "la casserole" }] });
  const asked = [];
  const applied = [];
  const exchange = { choose: async () => file, save: async () => {},
    plan: async (given, existing) => (asked.push(existing), importPlan(memory, given, { replay: () => null, existing })),
    apply: async (...args) => applied.push(args) };
  const settings = normalizeSettings({ languages: ["de", "fr"] });
  const app = document.getElementById("app");
  app.replaceChildren(settingsView({ settings, apiKey: "" }, { onChange: () => {}, onKeyChange: () => {} }, { exchange }));
  [...app.querySelectorAll("button")].find((node) => node.textContent === text.importChoose).click();
  await new Promise((done) => setTimeout(done, 20));
  assert.ok(app.textContent.includes(`${text.importExisting(1)} le four`));
  assert.ok(app.textContent.includes(text.importPackHeld("Küche")), "the name is held already");
  assert.ok(!app.textContent.includes(text.importJoined(1)), "the choice says what becomes of them");
  /* Under a heading of its own, a menu, each way said. */
  const owned = [...app.querySelectorAll(".field")].find((node) => node.querySelector(":scope > label")?.textContent === text.importExistingChoice);
  assert.ok(owned, "a heading for the words already there");
  assert.deepStrictEqual([...owned.querySelectorAll(".import-ways li")].map((node) => node.textContent), text.importExistingWays);
  assert.deepStrictEqual([...owned.querySelectorAll(".import-ways li b")].map((node) => node.textContent), [text.importExistingMine, text.importExistingFile, text.importExistingSkip].map((one) => `${one}:`), "named as the menu names them");
  assert.ok(owned.textContent.includes(text.importExistingAnswers(0)), "the file brings no answers for them");
  const menu = () => app.querySelector("select.import-existing");
  assert.strictEqual(menu().value, "mine");
  menu().value = "file";
  menu().dispatchEvent(new window.Event("change"));
  await new Promise((done) => setTimeout(done, 20));
  assert.strictEqual(asked.at(-1), "file");
  assert.strictEqual(menu().value, "file", "kept as chosen when drawn anew");
  const name = app.querySelector(".import-pack");
  name.value = "Küche 2";
  name.dispatchEvent(new window.Event("input"));
  assert.ok(!app.textContent.includes(text.importPackHeld("Küche")), "a new name holds nothing");
  [...app.querySelectorAll("button")].find((node) => node.textContent === text.importTake).click();
  await new Promise((done) => setTimeout(done, 20));
  assert.deepStrictEqual(applied[0], [file, "Küche 2", "file"]);
  const note = document.querySelector("body > .foot-note");
  assert.ok(note, "what the import did stands at the foot");
  note.remove();
});

/* The app icon's looks (author 2026-12-19): four pictures side by side
   under the appearance, the one in use pressed, a click on another saving
   it. On the iPhone alone: a computer changes only the running app's. */
for (const system of ["mac", "windows", "ios"]) {
  const title = system === "ios"
    ? "the iPhone's app icon is chosen from its four looks, each a picture named only for the ear"
    : `a computer offers no choice of the app icon (${system})`;
  test(title, async () => {
    globalThis.TRIGLOSA_SYSTEM = system;
    try {
      const text = labels("de", system);
      const changes = [];
      const settings = normalizeSettings({ languages: ["de", "es"] });
      const view = settingsView({ settings, apiKey: "" }, { onChange: (next) => changes.push(next), onKeyChange: () => {} });
      document.body.append(view);
      await new Promise((resolve) => setTimeout(resolve, 20));
      const field = [...view.querySelectorAll('.settings-page[data-page="window"] .field')]
        .find((node) => node.querySelector("label")?.textContent === text.iconLook);
      if (system !== "ios") {
        assert.strictEqual(field, undefined);
        view.remove();
        return;
      }
      assert.ok(field, "the app icon has its field");
      const choices = [...field.querySelectorAll(".icon-looks .setup-choice")];
      assert.deepStrictEqual(choices.map((node) => node.dataset.look), ["dark-cool", "dark-warm", "light-cool", "light-warm"]);
      assert.deepStrictEqual(choices.map((node) => node.getAttribute("aria-label")),
        ["dark-cool", "dark-warm", "light-cool", "light-warm"].map((look) => text.iconLooks[look]));
      for (const choice of choices) assert.match(choice.querySelector("img").src, /flat\.png$/);
      assert.ok(choices.every((node) => node.textContent === ""), "no caption under the pictures");
      assert.deepStrictEqual(choices.map((node) => node.getAttribute("aria-pressed")), ["true", "false", "false", "false"]);
      assert.strictEqual(field.querySelector("p.hint"), null, "no hint");
      choices[0].click();
      assert.deepStrictEqual(changes, [], "the look in use is no change");
      choices[3].click();
      assert.strictEqual(changes.at(-1).iconLook, "light-warm");
      view.remove();
    } finally {
      delete globalThis.TRIGLOSA_SYSTEM;
    }
  });
}

test("every language list and level list on the languages page has a name of its own for a screen reader", () => {
  const text = labels("en");
  const view = settingsView({ settings: normalizeSettings({ languages: ["en", "es", "fr"], moreLanguages: ["it"] }), apiKey: "" },
    { onChange: () => {}, onKeyChange: () => {} });
  document.body.append(view);
  const lists = [...view.querySelectorAll(".with-level select:not(.level-space)")];
  assert.ok(lists.length >= 6, "three rows of language and level at least");
  for (const list of lists) assert.ok(list.getAttribute("aria-label"), `named: ${list.outerHTML.slice(0, 60)}`);
  assert.ok(lists.some((list) => list.getAttribute("aria-label") === text.secondLanguage));
  assert.ok(lists.some((list) => list.getAttribute("aria-label") === text.levelOf("Spanish")));
  view.remove();
});
