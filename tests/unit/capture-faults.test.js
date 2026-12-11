import test from "node:test";
import assert from "node:assert";
import { FAULTS, faultForCapture } from "../../src/faults.js";
import { faultText } from "../../src/ui/labels.js";

test("the shell's word for a program that cannot be read is a fault, and the other words are not", () => {
  assert.deepStrictEqual(faultForCapture("elevated"), { kind: "elevated" });
  assert.ok(FAULTS.includes(faultForCapture("elevated").kind));
  for (const word of ["empty", "nothing-copied", "focus", "accessibility", "", "unheard-of"]) {
    assert.strictEqual(faultForCapture(word), null, word);
  }
});

test("the shell's word for an administrator's program is said as a sentence in every language", () => {
  for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
    const said = faultText(code, faultForCapture("elevated"));
    assert.notStrictEqual(said, faultText(code, { kind: "unknown" }), code);
  }
});
