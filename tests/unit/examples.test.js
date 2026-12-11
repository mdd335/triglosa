import { test } from "node:test";
import assert from "node:assert";
import { MAX_EXAMPLES, roomForExample, withExamples } from "../../src/examples.js";

const one = (sentence) => ({ kind: "", sentence, translation: "" });

test("one more sentence joins the ones already there", () => {
  const asked = [one("Satz A."), one("Satz B.")];
  const arriving = [one("Satz C.")];
  assert.deepStrictEqual(withExamples(asked, arriving).map((e) => e.sentence),
    ["Satz A.", "Satz B.", "Satz C."]);
});

test("the same sentence is not kept twice, in any script", () => {
  const kept = withExamples([one("Мы живём на даче.")], [one("Мы живём на даче!"), one("Она живёт там.")]);
  assert.deepStrictEqual(kept.map((e) => e.sentence), ["Мы живём на даче.", "Она живёт там."]);
});

test("three is the ceiling, whichever question brought them", () => {
  assert.strictEqual(MAX_EXAMPLES, 3);
  const kept = withExamples([1, 2].map((n) => one(`Satz ${n}.`)), [one("Satz 3."), one("Satz 4.")]);
  assert.strictEqual(kept.length, MAX_EXAMPLES);
  assert.strictEqual(kept.at(-1).sentence, "Satz 3.");
  assert.ok(!roomForExample(kept));
  assert.ok(roomForExample(kept.slice(1)));
  assert.ok(roomForExample(undefined));
});

