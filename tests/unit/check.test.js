import test from "node:test";
import assert from "node:assert/strict";
import { slug, anchorsOf, linksOf } from "../../scripts/check.mjs";

test("a heading's anchor is written the way GitHub writes it", () => {
  assert.equal(slug("Connecting an AI model"), "connecting-an-ai-model");
  assert.equal(slug('"Apple could not verify Triglosa"'), "apple-could-not-verify-triglosa");
  assert.equal(slug("Which model should I choose?"), "which-model-should-i-choose");
});

test("headings inside a code fence are not headings", () => {
  const anchors = anchorsOf("# Title\n```bash\n# a comment\n```\n## Next one\n");
  assert.deepEqual([...anchors], ["title", "next-one"]);
});

test("links are read outside code only", () => {
  const text = "See [a](a.md) and [b](guide/b.md#part).\n`[c](c.md)`\n```\n[d](d.md)\n```\n[e](https://x.org)";
  assert.deepEqual(linksOf(text), ["a.md", "guide/b.md#part", "https://x.org"]);
});

test("a file, a folder, a command or a script the developer page does not name is found", async () => {
  const { missingFromDevelopment } = await import("../../scripts/check.mjs");
  const page = "run.js ask.js languages/ npm run app llm.js lib.rs shot.mjs";
  const missing = missingFromDevelopment(page, {
    src: ["run.js", "ask.js", "detect.js"],
    dirs: ["languages", "parse"],
    platform: ["llm.js"],
    ui: [],
    shell: ["lib.rs", "update.rs"],
    npmScripts: ["app", "bundle"],
    scripts: ["shot.mjs", "updater.mjs"],
  });
  assert.deepEqual(missing, ["detect.js", "parse/", "update.rs", "npm run bundle", "updater.mjs"]);
});

test("a question to the model the page on a translation does not list is found", async () => {
  const { staleRequests } = await import("../../scripts/check.mjs");
  const page = "| Q1 | the language |\n| Q2 | the translation |\n| Q3 | gone since |\n";
  const requests = { detectPrompt: "Q1", translatePrompt: "Q2", wordsPrompt: "Q4", headwordPrompt: "" };
  const stale = staleRequests(page, ["detectPrompt", "translatePrompt", "wordsPrompt", "headwordPrompt", "newPrompt"], requests);
  assert.equal(stale.length, 3);
  assert.match(stale[0], /newPrompt/);
  assert.match(stale[1], /Q4.*wordsPrompt/);
  assert.match(stale[2], /Q3/);
  assert.deepEqual(staleRequests("| Q1 | x |\n| Q2 | y |\n", ["detectPrompt", "translatePrompt", "headwordPrompt"], requests), []);
});

test("every prompt has its place on the pages on a translation and on the learning", async () => {
  const { staleRequests, promptNames } = await import("../../scripts/check.mjs");
  const { readFileSync } = await import("node:fs");
  const pages = ["behind-a-translation.md", "behind-the-learning.md"]
    .map((name) => readFileSync(new URL(`../../docs/${name}`, import.meta.url), "utf8")).join("\n");
  assert.deepEqual(staleRequests(pages, promptNames()), []);
});

test("a staged change is held against the page that shows who it asks", async () => {
  const { pagesToReread } = await import("../../scripts/check.mjs");
  const pages = { "docs/behind-a-translation.md": "| Q2 | translate |\n", "docs/behind-the-learning.md": "| Q21 | notes |\n" };
  const requests = { translatePrompt: "Q2", cardNotesPrompt: "Q21" };
  const prompts = { "src/prompts/card.js": ["cardNotesPrompt"], "src/prompts/translation.js": ["translatePrompt"] };
  const reread = (diff) => Object.fromEntries([...pagesToReread(diff, { pages, requests, prompts })].map(([page, why]) => [page, [...why]]));
  const diff = (file, hunk, ...lines) => [`--- a/${file}`, `+++ b/${file}`, `@@ -1 +1 @@${hunk}`, ...lines].join("\n");

  assert.deepEqual(reread(diff("src/memory.js", "", "+  const due = card.due;")), {});
  assert.deepEqual(reread(diff("src/ask.js", " async function notes(", "+    system: cardNotesPrompt({")),
    { "docs/behind-the-learning.md": ["cardNotesPrompt"] });
  assert.deepEqual(reread(diff("src/prompts/translation.js", " export function translatePrompt({ target }) {", "+    Keep the paragraphs.")),
    { "docs/behind-a-translation.md": ["translatePrompt"] });
  assert.deepEqual(reread(diff("src/prompts/card.js", " function shared(", "+  const x = 1;")),
    { "docs/behind-the-learning.md": ["cardNotesPrompt"] });
  assert.deepEqual(reread(diff("src/run.js", "", "-  const plain = await translation.translate(text);")),
    { "docs/behind-a-translation.md": ["translation.translate"] });
  assert.deepEqual(reread(diff("src/practice.js", "", "+  const slices = translation.slice(story);")),
    { "docs/behind-the-learning.md": ["translation.slice"] });
});

test("the README holds the headings the app links to", async () => {
  const { readFileSync } = await import("node:fs");
  const { INSTALL_URL, MODEL_HELP_URL } = await import("../../src/updates.js");
  const anchors = anchorsOf(readFileSync(new URL("../../README.md", import.meta.url), "utf8"));
  for (const url of [INSTALL_URL, MODEL_HELP_URL]) assert.ok(anchors.has(url.split("#")[1]), url);
});
