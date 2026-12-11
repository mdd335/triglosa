import test from "node:test";
import assert from "node:assert";

const files = new Map();
let failures = 0;
globalThis.localStorage = {
  getItem: (key) => {
    if (failures > 0) { failures -= 1; throw new Error("The process cannot access the file"); }
    return files.get(key) ?? null;
  },
  setItem: (key, value) => files.set(key, value),
};
const { loadSettings } = await import("../../src/platform/store.js");

test("a settings file that cannot be read for a moment is read again, not taken for a first start", async () => {
  files.set("triglosa.settings", JSON.stringify({ languages: ["fr", "en"], welcome: false }));
  failures = 2;
  const settings = await loadSettings();
  assert.deepStrictEqual(settings.languages.slice(0, 2), ["fr", "en"]);
});
