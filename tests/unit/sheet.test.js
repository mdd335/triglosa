/* The iPhone's translation sheet: the page with no Tauri behind it, its
   commands answered by the sheet itself (src-tauri/ios/Sheet). */

import { test } from "node:test";
import assert from "node:assert/strict";
import { hasShell, inSheet, onOpenedWith, openUrl, shell } from "../../src/platform/env.js";
import { accessibilityGranted, insertText } from "../../src/platform/capture.js";
import { sheetVoice } from "../../src/platform/sheet-speech.js";
import { createSpeech } from "../../src/platform/speech.js";
import { sheetPuller } from "../../src/platform/sheet-height.js";

function asSheet(sheet, body) {
  globalThis.TRIGLOSA_SHEET = sheet;
  return Promise.resolve(body()).finally(() => delete globalThis.TRIGLOSA_SHEET);
}

test("outside the sheet there is no shell to ask in a browser", () => {
  assert.equal(inSheet(), false);
  assert.equal(hasShell(), false);
});

test("in the sheet every command goes to the sheet, with its arguments", () => {
  const asked = [];
  const invoke = async (command, args) => (asked.push([command, args]), "answer");
  return asSheet({ invoke }, async () => {
    assert.equal(hasShell(), true);
    assert.equal(await shell("read_settings"), "answer");
    await shell("align_words", { pairs: [] });
    assert.deepEqual(asked, [["read_settings", {}], ["align_words", { pairs: [] }]]);
  });
});

test("the sheet hands the selected text once, as an address", () =>
  asSheet({ address: "triglosa://read?text=hola", invoke: async () => {} }, async () => {
    const seen = [];
    await onOpenedWith((address) => seen.push(address));
    assert.deepEqual(seen, ["triglosa://read?text=hola"]);
  }));

test("putting a translation back is offered only where the other app allows it", async () => {
  await asSheet({ replaces: false, invoke: async () => {} }, async () =>
    assert.equal(await accessibilityGranted(), false));
  await asSheet({ replaces: true, invoke: async () => {} }, async () =>
    assert.equal(await accessibilityGranted(), true));
});

test("a translation put back goes to the sheet, which hands it to the other app", () => {
  const asked = [];
  return asSheet({ replaces: true, invoke: async (command, args) => asked.push([command, args]) }, async () => {
    await insertText("es", "Hola");
    assert.deepEqual(asked, [["insert_text", { source: "es", text: "Hola" }]]);
  });
});

test("an address opened from the sheet, a search in Safari included, is opened by the sheet", () => {
  const asked = [];
  return asSheet({ invoke: async (command, args) => asked.push([command, args]) }, async () => {
    await openUrl("x-web-search://?hola");
    await openUrl("https://example.org/");
    assert.deepEqual(asked, [
      ["sheet_open", { address: "x-web-search://?hola" }],
      ["sheet_open", { address: "https://example.org/" }],
    ]);
  });
});

test("a word said in the sheet is said by the sheet, with the voice speech.js chose", async () => {
  const asked = [];
  const voices = [{ name: "Mónica", lang: "es-ES", voiceURI: "monica", localService: true, default: true }];
  const invoke = async (command, args) => {
    asked.push([command, args]);
    return command === "speech_voices" ? voices : null;
  };
  const { synth, Utterance } = sheetVoice(invoke);
  await new Promise((done) => setTimeout(done, 0));
  const speech = createSpeech(synth, Utterance, () => {}, () => {}, { later: () => {} });
  assert.equal(speech.canSpeak("es"), true);
  assert.equal(speech.canSpeak("de"), false);
  await speech.speak("hola", "es");
  assert.deepEqual(asked.at(-1), ["speech_speak", { text: "hola", voice: "monica", lang: "es-ES" }]);
  assert.equal(synth.speaking, false);
});

/* The sheet pulled up: the system was seen taking the request and leaving
   the sheet at half height, so the button goes only once the page grew. */
function pulling(grows) {
  const asked = [];
  const page = { innerHeight: 355 };
  const root = { marked: false, toggleAttribute(_, on) { this.marked = on; } };
  const ask = async (command) => {
    asked.push(command);
    if (grows(asked.length)) page.innerHeight = 852;
  };
  const pull = sheetPuller(ask, page, root, { wait: async () => {} });
  return { asked, page, root, pull };
}

test("the sheet pulled up at once is marked, and asked once", async () => {
  const { asked, root, pull } = pulling(() => true);
  assert.equal(await pull(), true);
  assert.deepEqual(asked, ["sheet_expand"]);
  assert.equal(root.marked, true);
});

test("a sheet the system left where it was is asked once more", async () => {
  const { asked, root, pull } = pulling((count) => count === 2);
  assert.equal(await pull(), true);
  assert.deepEqual(asked, ["sheet_expand", "sheet_expand"]);
  assert.equal(root.marked, true);
});

test("a sheet that stays at half height keeps its button", async () => {
  const { asked, root, pull } = pulling(() => false);
  assert.equal(await pull(), false);
  assert.equal(asked.length, 2);
  assert.equal(root.marked, false);
});

test("a sheet already at full height is not asked", async () => {
  const { asked, page, root, pull } = pulling(() => true);
  page.innerHeight = 852;
  assert.equal(await pull(), true);
  assert.deepEqual(asked, []);
  assert.equal(root.marked, true);
});

test("two pulls at once ask the system once", async () => {
  const { asked, pull } = pulling(() => true);
  await Promise.all([pull(), pull()]);
  assert.deepEqual(asked, ["sheet_expand"]);
});
