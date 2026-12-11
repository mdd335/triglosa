import test from "node:test";
import assert from "node:assert";
import { answerKey, keptAnswers } from "../../src/kept-answers.js";
import { pageStore } from "../../src/platform/kept.js";

const settings = { endpoint: "https://example.test/v1", model: "m" };
const ask = { settings, reader: "de", source: "es", term: "fianza", text: "Pagó la fianza.", others: [{ code: "en" }] };

test("a picked word's answer is named by everything it depends on", () => {
  const key = answerKey(ask);
  assert.strictEqual(answerKey({ ...ask }), key);
  for (const other of [
    { settings: { ...settings, model: "n" } },
    { settings: { ...settings, endpoint: "http://localhost:1234/v1" } },
    { reader: "en" },
    { source: "pt" },
    { term: "fianzas" },
    { text: "La fianza era alta." },
    { others: [{ code: "fr" }] },
    { inText: false },
  ]) assert.notStrictEqual(answerKey({ ...ask, ...other }), key, JSON.stringify(other));
  /* A synonym is asked about on its own: whatever text it came from. */
  assert.strictEqual(answerKey({ ...ask, inText: false, text: "x" }), answerKey({ ...ask, inText: false, text: "y" }));
});

test("an answer is kept with what was added to it, and nothing of where it was shown", async () => {
  const kept = keptAnswers(pageStore());
  const key = answerKey(ask);
  assert.strictEqual(await kept.held(key), null);
  const marked = kept.keep({ text: "fianza", meaning: "Kaution" }, key);
  assert.strictEqual(marked.kept, key);
  assert.deepStrictEqual(await kept.held(key), { text: "fianza", meaning: "Kaution", kept: key });

  kept.keep({ ...marked, back: { text: "x" }, ranges: { 1: [] }, assignedBy: "aligner",
              more: "Länger.", morePlain: null, moreStatus: "", examples: [{ sentence: "s" }], exampleStatus: "working" });
  const held = await kept.held(key);
  assert.deepStrictEqual(held, { text: "fianza", meaning: "Kaution", more: "Länger.", morePlain: null, moreStatus: "",
                                 examples: [{ sentence: "s" }], kept: key });

  /* A longer explanation that failed or is under way is asked again. */
  kept.keep({ ...held, more: "", moreStatus: { kind: "empty" } });
  assert.strictEqual((await kept.held(key)).moreStatus, undefined);
  assert.strictEqual(kept.keep(null, key), null);
  assert.strictEqual(await kept.held(answerKey({ ...ask, term: "nada" })), null);
});

test("the last few are kept, the one looked at again among them", async () => {
  const store = pageStore(3);
  const kept = keptAnswers(store);
  for (const term of ["a", "b", "c"]) kept.keep({ text: term }, term);
  assert.ok(await kept.held("a"));
  kept.keep({ text: "d" }, "d");
  assert.ok(await kept.held("a"));
  assert.strictEqual(await kept.held("b"), null);
  assert.ok(await kept.held("c"));
  assert.ok(await kept.held("d"));
});
