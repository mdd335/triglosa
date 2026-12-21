import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CONFIDENCE_THRESHOLD,
  PAIR_DOWNLOADABLE,
  PAIR_INSTALLED,
  PAIR_UNSUPPORTED,
  createTranslationBackend,
  keepParagraphShape,
  readDetection,
  readPairStatus,
  readProtocol,
  readRecognized,
} from "../../src/platform/translation.js";
import { alternativesFor, annotateVerbs, findVerbForms, translateText } from "../../src/ask.js";
import { neededPairs } from "../../src/settings.js";
import {
  RETRIES,
  chatPayload,
  createLlmBackend,
  nextReasoningMode,
  pickModel,
  readAnswer,
  refusesReasoning,
  retryDelay,
} from "../../src/platform/llm.js";
import {
  accessibilityGranted,
  keyLabels,
  openAccessibilitySettings,
  insertText,
  requestAccessibility,
  takenShortcuts,
} from "../../src/platform/capture.js";
import {
  applyTray,
  hideWindow,
  fitTo,
  frameChromeOf,
  onSettingsChanged,
  openSettings,
  settingsChanged,
  showWindow,
} from "../../src/platform/windows.js";
import { onCapture, onCardCapture, registerShortcuts } from "../../src/platform/shortcut.js";
import { detectByStopwords, detectLanguage } from "../../src/detect.js";
import { SUPPORTED as SUPPORTED_CODES } from "../../src/languages/index.js";
import { SEARCH_URLS, searchLink, searchNameFor, searchUrlFor } from "../../src/platform/search.js";
import { createAnkiBackend, readAddResult } from "../../src/platform/anki.js";
import { languagesFromReport } from "../../src/platform/env.js";

/* Answers an Anki request from a table of canned results. The backend takes
   its transport rather than a fetch: inside the app the question goes through
   the shell, because Tauri's own fetch sets an Origin AnkiConnect refuses. */
function fakeAnki(answers) {
  return async (body) => {
    const { action } = JSON.parse(body);
    if (action === "version") return JSON.stringify({ result: 6 });
    return JSON.stringify({ result: answers[action] ?? null });
  };
}

const here = path.dirname(fileURLToPath(import.meta.url));
const corpus = JSON.parse(fs.readFileSync(path.join(here, "..", "corpus.json"), "utf8"));
/* The recorded values of the device's recognizer over the same corpus. They
   sit in a file so the measurement stays reproducible without the device. */
const recorded = JSON.parse(fs.readFileSync(path.join(here, "..", "recognizer.json"), "utf8"));

const labelled = [];
for (const set of Object.keys(corpus)) {
  for (const e of corpus[set]) {
    if (e.lang) labelled.push({ id: `${set}/${e.id}`, lang: e.lang, text: e.text });
  }
}
const CONFIGURED = ["de", "en", "es"];

/* ---- the device's recognizer: same promise, another stage ---- */

test("the second stage decides only above its threshold", () => {
  assert.strictEqual(readDetection("es 0.994", CONFIGURED), "es");
  assert.strictEqual(readDetection("es 0.899", CONFIGURED), "", "just below does not count");
});

test("a language that is not configured is handed on, however sure it is", () => {
  assert.strictEqual(readDetection("fr 1.000", CONFIGURED), "");
  assert.strictEqual(readDetection("pt 0.987", CONFIGURED), "");
});

test("a reader's own language close behind a leader they never configured is taken", () => {
  /* Measured answers of the recognizer, for words written that way in both. */
  const empresa = "pt 0.600\nes 0.280\nca 0.110";
  assert.strictEqual(readDetection(empresa, SUPPORTED_CODES, ["de", "es", "en"]), "es");
  assert.strictEqual(readDetection(empresa, SUPPORTED_CODES, ["en", "pt"]), "", "their own leads, unsure: handed on");
  assert.strictEqual(readDetection("ca 0.360\nes 0.320\nit 0.200", SUPPORTED_CODES, ["de", "es", "en"]), "es");
  assert.strictEqual(readDetection("ca 0.360\nes 0.320\nit 0.200", SUPPORTED_CODES, ["de", "it", "fr"]), "", "too far behind");
});

test("a sure leader stays, and an unsure one of the reader's own is not promoted", () => {
  assert.strictEqual(readDetection("pt 0.990\nes 0.010", SUPPORTED_CODES, ["de", "es", "en"]), "pt");
  /* A rare Spanish word the recognizer calls English. */
  assert.strictEqual(readDetection("en 0.470\nfr 0.110\nes 0.070", SUPPORTED_CODES, ["de", "es", "en"]), "");
  assert.strictEqual(readDetection("pt 0.990\nes 0.010", SUPPORTED_CODES), "pt", "without a preference, as before");
});

test("unusable output means silence, not guessing", () => {
  for (const answer of ["", "  ", "broken", "es", "0.99", "es 0.9 toomuch"]) {
    assert.strictEqual(readDetection(answer, CONFIGURED), "", JSON.stringify(answer));
  }
});

test("the two words the model itself fails on fall through", () => {
  /* One is Spanish and comes back as English at 0.47, the other as English
     at 0.40 — both far below the threshold. That is exactly what it is for:
     a single rare word must not be decided here. */
  for (const id of ["dev/01", "dev/21"]) {
    assert.ok(recorded[id].confidence < CONFIDENCE_THRESHOLD, `${id} sits at ${recorded[id].confidence}`);
  }
});

test("across the whole corpus the two early stages are never wrong", () => {
  const wrong = [];
  for (const t of labelled) {
    if (detectByStopwords(t.text, CONFIGURED)) continue;
    const n = recorded[t.id];
    if (!n || n.confidence < CONFIDENCE_THRESHOLD) continue;
    const got = readDetection(`${n.nl} ${n.confidence}`, CONFIGURED);
    if (got && got !== t.lang) wrong.push(`${t.id}: is ${t.lang}, read as ${got}`);
  }
  assert.deepStrictEqual(wrong, []);
});

test("the second stage decides enough to be worth the detour", () => {
  const open = labelled.filter((t) => !detectByStopwords(t.text, CONFIGURED));
  const taken = open.filter((t) => {
    const n = recorded[t.id];
    return n && readDetection(`${n.nl} ${n.confidence}`, CONFIGURED);
  });
  assert.ok(taken.length >= 12, `only ${taken.length} of ${open.length} decided on top`);
});

/* ---- the shape a translation comes back in ---- */

test("doubled line breaks are brought back to the shape of the source", () => {
  /* The device translates line by line and appends a blank line to each.
     Three bullet points would otherwise become six lines — and the same
     translation would look different depending on the engine. */
  assert.strictEqual(keepParagraphShape("- uno\n- dos", "- eins\n\n- zwei"), "- eins\n- zwei");
  assert.strictEqual(keepParagraphShape("a\nb\nc", "x\n\ny\n\nz"), "x\ny\nz");
});

test("real paragraphs in the source are left alone", () => {
  const source = "Erster Absatz.\n\nZweiter Absatz.";
  assert.strictEqual(keepParagraphShape(source, "One.\n\nTwo."), "One.\n\nTwo.");
});

test("single-line text comes back single-line", () => {
  assert.strictEqual(keepParagraphShape("Hola.", "Hallo."), "Hallo.");
});

/* ---- the three stages together ---- */

const silentDevice = { detect: async () => "" };

test("the free stage answers alone where it can", () => {
  assert.strictEqual(
    detectByStopwords("Der Beklagte rügte die örtliche Zuständigkeit und beantragte hilfsweise die Verweisung.", CONFIGURED),
    "de",
  );
  assert.strictEqual(
    detectByStopwords("The committee had spent months reviewing the proposal, yet the final vote was postponed.", CONFIGURED),
    "en",
  );
  assert.strictEqual(
    detectByStopwords("Cuando llegamos al pueblo, la niebla cubría los tejados y apenas se distinguían las siluetas de las casas.", CONFIGURED),
    "es",
  );
});

/* Its neighbours share too many short words for a clear lead, and a Spanish
   sentence carrying five of them against French's three is exactly the shape
   a Czech sentence had when it came back Portuguese. The stage behind this
   one answers it in a few milliseconds. */
test("a lead too narrow to be sure of is handed on", () => {
  assert.strictEqual(
    detectByStopwords("El contrato se firma ante notario y las arras se pierden si te echas atrás.", CONFIGURED),
    "",
  );
});

test("the model is only asked when both early stages refuse", async () => {
  let asked = 0;
  const llm = { chat: async () => { asked++; return "es"; } };
  const decided = await detectLanguage(
    "Cuando llegamos al pueblo, la niebla cubría los tejados y apenas se distinguían las siluetas de las casas.",
    { languages: CONFIGURED, reader: "de", translation: silentDevice, llm },
  );
  assert.strictEqual(decided.code, "es");
  assert.strictEqual(asked, 0, "the free stage had already decided");

  const rare = await detectLanguage("soslayable", {
    languages: CONFIGURED, reader: "de", translation: silentDevice, llm,
  });
  assert.strictEqual(rare.code, "es");
  assert.strictEqual(asked, 1);
});

test("a fourth language comes back named, not forced into a code", async () => {
  const llm = { chat: async () => "Niederländisch" };
  const decided = await detectLanguage("soslayable", {
    languages: CONFIGURED, reader: "de", translation: silentDevice, llm,
  });
  assert.strictEqual(decided.code, "");
  assert.strictEqual(decided.name, "Niederländisch");
});

test("a decided language is named in the reader's own language", async () => {
  const decided = await detectLanguage("soslayable", {
    languages: CONFIGURED, reader: "de", translation: { detect: async () => "es" }, llm: null,
  });
  assert.strictEqual(decided.code, "es");
  assert.strictEqual(decided.name, "Spanisch");
});

/* ---- talking to the model ---- */

test("an instruction-tuned model wins over an uncensored one", () => {
  /* A server lists alphabetically, so an uncensored variant sorts first. It
     answers technical vocabulary with slang and invents words. */
  assert.strictEqual(pickModel(["gemma-3-abliterated", "gemma-3-it"]), "gemma-3-it");
  assert.strictEqual(pickModel(["some-model-uncensored", "some-model-instruct"]), "some-model-instruct");
  assert.strictEqual(pickModel(["only-one"]), "only-one");
  assert.strictEqual(pickModel([]), "");
});

test("reasoning is switched off in every request", () => {
  /* Reasoning counts against the token budget: it eats the budget, the
     answer stays empty, and the request ends as "length". */
  const payload = chatPayload({ model: "m", system: "s", user: "u", maxTokens: 100 });
  assert.strictEqual(payload.reasoning_effort, "none");
  assert.strictEqual(payload.stream, false);
  assert.deepStrictEqual(payload.messages.map((m) => m.role), ["system", "user"]);
});

/* ---- and what to do with a model that will not switch it off ---- */

test("both rungs send a field, and neither buys room for thinking", () => {
  /* There is no rung that pays for thinking any more. It existed, and what
     it did was worse than the failure it caught: the rung is kept for the
     whole backend, so one awkward text put every later question of the
     session into a thinking mode nobody asked for — measured at thirty times
     the output tokens against gemini-3.8-flash. */
  for (const rung of ["none", "minimal"]) {
    const payload = chatPayload({ model: "m", system: "s", user: "u", maxTokens: 100, reasoning: rung });
    assert.strictEqual(payload.reasoning_effort, rung);
    assert.strictEqual(payload.max_tokens, 100, "the budget is the size of an answer");
  }
});

test("only a refusal that names reasoning is one to answer differently", () => {
  assert.ok(refusesReasoning(400, "Reasoning is mandatory for this endpoint and cannot be disabled."));
  assert.ok(refusesReasoning(400, "Thinking level MINIMAL is not supported for this model."), "Google's word for it");
  assert.ok(!refusesReasoning(400, "model not found"), "another 400 is a wrong request");
  assert.ok(!refusesReasoning(401, "Reasoning is mandatory"), "a wrong key is not this");
  assert.ok(!refusesReasoning(400, ""), "a refusal that says nothing says nothing");
});

test("the ladder is climbed one rung at a time, and only for its own failures", () => {
  const refused = Object.assign(new Error("400"), { reasoningRefused: true });
  assert.strictEqual(nextReasoningMode("none", refused), "minimal");
  assert.strictEqual(nextReasoningMode("minimal", refused), "", "nothing left to try");
  /* "minimal" is never the first rung: for gemma-4-31b-it it is the switch
     that turns thinking ON, 201 tokens where there were none. */
  assert.strictEqual(nextReasoningMode("none", new Error("401")), "");
  /* A model that thought anyway climbs the same ladder. It used to jump
     past "minimal" to a rung that merely paid for the thinking — and
     "minimal" is the one field that quiets the models refusing "none", so
     the jump skipped the only rung that could have helped. */
  const thought = Object.assign(new Error("empty"), { onlyReasoned: true });
  assert.strictEqual(nextReasoningMode("none", thought), "minimal");
  assert.strictEqual(nextReasoningMode("minimal", thought), "");
});

test("an answer that is all thinking is recognized however the endpoint says so", () => {
  for (const body of [
    { choices: [{ message: { content: "", reasoning_content: "hmm" } }] },
    { choices: [{ message: { content: "", reasoning: "hmm" } }] },
    { choices: [{ message: { content: "" } }], usage: { completion_tokens_details: { reasoning_tokens: 44 } } },
    { choices: [{ finish_reason: "length", message: { content: "" } }] },
  ]) {
    assert.throws(() => readAnswer(body), (error) => error.onlyReasoned);
  }
  /* An empty answer with nothing behind it is an empty answer, not a budget
     that ran out. Asking again with more room would only cost time. */
  assert.strictEqual(readAnswer({ choices: [{ message: { content: "" } }] }), "");
});

/* Answers a refusal carrying a message, then 200. The GLM family, in a
   test double: it refuses "none" and accepts "minimal". */
function picky(refuse) {
  const calls = [];
  const impl = async (_url, init) => {
    const sent = JSON.parse(init.body);
    calls.push(sent);
    if (refuse(sent)) {
      return {
        ok: false,
        status: impl.status || 400,
        statusText: "Bad Request",
        headers: { get: () => "" },
        text: async () => {
          const body = {
            error: { message: impl.refusal || "Reasoning is mandatory for this endpoint and cannot be disabled." },
          };
          return JSON.stringify(impl.listed ? [body] : body);
        },
      };
    }
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "fine" } }] }) };
  };
  impl.calls = calls;
  return impl;
}

test("a model that must think is asked again in a way it accepts", async () => {
  const impl = picky((sent) => sent.reasoning_effort === "none");
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
  assert.deepStrictEqual(
    impl.calls.map((c) => c.reasoning_effort),
    ["none", "minimal"],
    "the standard field first, then the one a mandatory-reasoning model takes",
  );
  /* Found once and kept: a reading asks eight questions and a model does not
     change its mind between two of them. */
  await llm.chat({ system: "s", user: "u", maxTokens: 100 });
  assert.strictEqual(impl.calls.length, 3, "the second question does not start at the top again");
  assert.strictEqual(llm.reasoning, "minimal");
});

test("a model that refuses every field is refused in turn, by name", async () => {
  /* The app asks models not to think. One that cannot be asked is one it
     does not use, and the message has to say that: "it never wrote an
     answer" is something the reader can do nothing with. */
  const impl = picky((sent) => "reasoning_effort" in sent);
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  await assert.rejects(
    llm.chat({ system: "s", user: "u", maxTokens: 100 }),
    /answers only by thinking first/,
  );
  assert.deepStrictEqual(impl.calls.map((c) => c.reasoning_effort), ["none", "minimal"],
    "both rungs tried, and no third that pays for the thinking");
});

test("a model that thinks anyway is asked once more on the quieter rung", async () => {
  const calls = [];
  const impl = async (_url, init) => {
    const sent = JSON.parse(init.body);
    calls.push(sent);
    return {
      ok: true,
      status: 200,
      json: async () =>
        "reasoning_effort" in sent
          ? { choices: [{ message: { content: "", reasoning: "thinking" } }] }
          : { choices: [{ message: { content: "fine" } }] },
    };
  };
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  await assert.rejects(llm.chat({ system: "s", user: "u", maxTokens: 100 }),
    /answers only by thinking first/);
  assert.deepStrictEqual(calls.map((c) => c.reasoning_effort), ["none", "minimal"],
    "one rung at a time, and no rung that accepts the thinking");
});

test("eight questions at once climb one ladder, not eight", async () => {
  /* A reading asks its questions in parallel. They all fail at the first rung
     together, and the one that catches last must not read a rung its
     neighbours have already climbed and conclude there is nothing left to
     try. That cost the verb list of a Russian text: it gave up at the top of
     the ladder without ever having asked from it. */
  const impl = picky((sent) => sent.reasoning_effort === "none");
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  const answers = await Promise.all(
    Array.from({ length: 8 }, () => llm.chat({ system: "s", user: "u", maxTokens: 100 })),
  );
  assert.deepStrictEqual(answers, Array(8).fill("fine"), "every one of them got an answer");
  assert.strictEqual(llm.reasoning, "minimal", "and the ladder moved exactly one rung");
  const minimal = impl.calls.filter((c) => c.reasoning_effort === "minimal");
  assert.strictEqual(minimal.length, 8, "each asked again on the rung that now applies");
});

test("the connection test asks a named model itself, not the endpoint's list", async () => {
  /* Anthropic answers the questions in the common shape but its model list
     only in its own, and refused the test with "anthropic-version: header is
     required" while every reading would have gone through. */
  const urls = [];
  const impl = async (url, init) => {
    urls.push(url);
    if (url.endsWith("/models")) {
      return { ok: false, status: 400, statusText: "Bad Request", headers: { get: () => "" },
        text: async () => JSON.stringify({ error: { message: "anthropic-version: header is required" } }) };
    }
    assert.strictEqual(JSON.parse(init.body).model, "m");
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "OK" } }] }) };
  };
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  assert.strictEqual((await llm.test()).chosen, "m");
  assert.deepStrictEqual(urls, ["http://x/v1/chat/completions"]);
});

test("without a model named, the connection test asks the one a reading would take", async () => {
  /* The list alone said "answers" of a model nobody had asked; LM Studio's
     own model for embeddings could be the first in it. */
  const urls = [];
  const impl = async (url, init) => {
    urls.push(url);
    if (init.body) assert.strictEqual(JSON.parse(init.body).model, "a-it");
    return { ok: true, status: 200, json: async () => (init.body
      ? { choices: [{ message: { content: "OK" } }] }
      : { data: [{ id: "a-embedding-it" }, { id: "a-uncensored" }, { id: "a-it" }] }) };
  };
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "" }, impl);
  assert.strictEqual((await llm.test()).chosen, "a-it");
  assert.deepStrictEqual(urls, ["http://x/v1/models", "http://x/v1/chat/completions"]);
});

test("a cloud service of hundreds of models is never asked for its first: a model must be named", async () => {
  const urls = [];
  const impl = async (url) => {
    urls.push(url);
    return { ok: true, status: 200, json: async () => ({ data: [{ id: "dall-e-3" }] }) };
  };
  for (const endpoint of ["https://api.openai.com/v1/", "https://openrouter.ai/api/v1"]) {
    const llm = createLlmBackend({ endpoint, model: "" }, impl);
    await assert.rejects(() => llm.test(), (error) => error.fault?.kind === "unnamedModel");
    await assert.rejects(() => llm.chat({ system: "s", user: "u" }), (error) => error.fault?.kind === "unnamedModel");
  }
  assert.deepStrictEqual(urls, [], "nothing asked");
});

test("a named model that fails the connection test fails it as a reading would", async () => {
  const impl = picky(() => true);
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  await assert.rejects(() => llm.test(), /Reasoning is mandatory/);
});

test("a model that refuses a temperature is asked without one, and only it", async () => {
  /* Reported from an iPhone with Anthropic's claude-haiku-5-5: "400:
     `temperature` is deprecated for this model." Every question failed. */
  const impl = picky((sent) => "temperature" in sent);
  impl.refusal = "`temperature` is deprecated for this model.";
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
  await llm.chat({ system: "s", user: "u", maxTokens: 100, temperature: 0.7 });
  assert.deepStrictEqual(impl.calls.map((c) => "temperature" in c), [true, false, false],
    "asked again without it once, and not offered it again");
  assert.deepStrictEqual(impl.calls.map((c) => c.reasoning_effort), ["none", "none", "none"], "the reasoning rung untouched");
});

test("Anthropic is told in its own field not to think, and nobody else is", async () => {
  /* Its compatible layer ignores reasoning_effort, and claude-haiku-5-5
     thought hidden before every answer: the short questions came back
     empty, said as a model that cannot stop thinking. */
  const off = { type: "disabled" };
  const anthropic = picky(() => false);
  const llm = createLlmBackend({ endpoint: "https://api.anthropic.com/v1/", model: "m" }, anthropic);
  await llm.chat({ system: "s", user: "u", maxTokens: 100 });
  await llm.chat({ system: "s", user: "u", maxTokens: 100, think: "low" });
  assert.deepStrictEqual(anthropic.calls.map((c) => c.thinking), [off, undefined],
    "a question asked with thinking is left to think");
  for (const endpoint of ["https://api.openai.com/v1", "https://openrouter.ai/api/v1", "http://127.0.0.1:1234/v1"]) {
    const other = picky(() => false);
    await createLlmBackend({ endpoint, model: "m" }, other).chat({ system: "s", user: "u", maxTokens: 100 });
    assert.ok(!("thinking" in other.calls[0]), endpoint);
  }
  /* Refused by name, it is left out, the rest of the request kept. */
  const refusing = picky((sent) => "thinking" in sent);
  refusing.refusal = "thinking.type: Input tag 'disabled' found is not supported for this model.";
  const second = createLlmBackend({ endpoint: "https://api.anthropic.com/v1", model: "m" }, refusing);
  assert.strictEqual(await second.chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
  await second.chat({ system: "s", user: "u", maxTokens: 100 });
  assert.deepStrictEqual(refusing.calls.map((c) => [c.reasoning_effort, "thinking" in c]),
    [["none", true], ["none", false], ["none", false]]);
});

test("a switch the refusal names is taken instead, and a model that refuses every one is said to think", async () => {
  /* Claude Sonnet 5.5 passed the connection test and then came back empty:
     without a switch it thinks unseen. Opus 5.5 has none at all. */
  const endpoint = "https://api.anthropic.com/v1";
  const sonnet = picky((sent) => sent.thinking?.type === "disabled");
  sonnet.refusal = 'To turn thinking off on this model, send "thinking": {"type": "between_tools"} instead of {"type": "disabled"}.';
  const first = createLlmBackend({ endpoint, model: "m" }, sonnet);
  assert.strictEqual((await first.test()).thinks, false);
  await first.chat({ system: "s", user: "u", maxTokens: 100 });
  assert.deepStrictEqual(sonnet.calls.map((c) => c.thinking.type), ["disabled", "between_tools", "between_tools"]);
  const opus = picky((sent) => "thinking" in sent);
  opus.refusal = '"thinking.type.disabled" is not supported for this model. Use "thinking.type.adaptive".';
  assert.strictEqual((await createLlmBackend({ endpoint, model: "m" }, opus).test()).thinks, true);
});

test("Google's refusal of both rungs is a model that must think, and credit in a 400 is credit", async () => {
  const gemini = picky((sent) => "reasoning_effort" in sent);
  gemini.refusal = "Thinking level MINIMAL is not supported for this model. Please retry with other thinking level.";
  await assert.rejects(() => createLlmBackend({ endpoint: "http://x/v1", model: "m" }, gemini).test(), (error) => error.fault.kind === "thinking");
  assert.deepStrictEqual(gemini.calls.map((c) => c.reasoning_effort), ["none", "minimal"]);
  const broke = picky(() => true);
  broke.refusal = "Your credit balance is too low to access the Anthropic API.";
  await assert.rejects(() => createLlmBackend({ endpoint: "http://x/v1", model: "m" }, broke).test(), (error) => error.fault.kind === "credit");
  assert.strictEqual(broke.calls.length, 1, "nothing else is tried");
});

test("a question asked with thinking keeps it to itself: nothing it meets is kept for the others", async () => {
  /* The practising story is the one question asked with thinking (author
     2026-11-29); every other goes on without. */
  const plain = picky(() => false);
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, plain);
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100, think: "low" }), "fine");
  await llm.chat({ system: "s", user: "u", maxTokens: 100 });
  assert.deepStrictEqual(plain.calls.map((c) => c.reasoning_effort), ["low", "none"]);
  /* A field refused by this question alone is left out of it, and only of it. */
  const warm = picky((sent) => sent.reasoning_effort === "low" && "temperature" in sent);
  warm.refusal = "`temperature` is not supported with reasoning.";
  const second = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, warm);
  assert.strictEqual(await second.chat({ system: "s", user: "u", maxTokens: 100, temperature: 0.8, think: "low" }), "fine");
  await second.chat({ system: "s", user: "u", maxTokens: 100, temperature: 0 });
  assert.deepStrictEqual(warm.calls.map((c) => [c.reasoning_effort, "temperature" in c]), [["low", true], ["low", false], ["none", true]]);
  /* A service that will not think on request: asked as every other question. */
  const cold = picky((sent) => sent.reasoning_effort === "low");
  cold.refusal = "Unsupported value: reasoning_effort 'low' is not supported.";
  const third = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, cold);
  assert.strictEqual(await third.chat({ system: "s", user: "u", maxTokens: 100, think: "low" }), "fine");
  assert.deepStrictEqual(cold.calls.map((c) => c.reasoning_effort), ["low", "none"]);
  assert.strictEqual(third.reasoning, "none", "the rung untouched");
});

test("a thinking question that fails in a way only it may cause is asked once without thinking", async () => {
  /* A provider that cannot think on request: 400 with no field named. */
  const vague = picky((sent) => sent.reasoning_effort === "low");
  vague.refusal = "Provider returned error";
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, vague);
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100, think: "low" }), "fine");
  assert.deepStrictEqual(vague.calls.map((c) => c.reasoning_effort), ["low", "none"]);
  /* A slow machine that thought past the time. */
  const calls = [];
  const slow = async (_url, init) => {
    const sent = JSON.parse(init.body);
    calls.push(sent.reasoning_effort);
    if (sent.reasoning_effort === "low") throw Object.assign(new Error("The operation timed out."), { name: "TimeoutError" });
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "fine" } }] }) };
  };
  assert.strictEqual(await createLlmBackend({ endpoint: "http://x/v1", model: "m" }, slow).chat({ system: "s", user: "u", maxTokens: 100, think: "low" }), "fine");
  assert.deepStrictEqual(calls, ["low", "none"]);
  /* A wrong key is said at once: the plain question would meet it too. */
  const locked = async () => ({ ok: false, status: 401, statusText: "Unauthorized", headers: { get: () => "" }, text: async () => "" });
  await assert.rejects(createLlmBackend({ endpoint: "http://x/v1", model: "m" }, locked).chat({ system: "s", user: "u", maxTokens: 100, think: "low" }), (error) => error.fault?.kind === "key");
});

/* The settings' choice (author 2026-12-19): setup.js, THINKING. */
test("the questions marked thorough think only where the reader chose it, with room of their own", async () => {
  const ask = async (thinking, impl) => {
    const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m", thinking }, impl);
    await llm.chat({ system: "s", user: "u", maxTokens: 100, thorough: true });
    await llm.chat({ system: "s", user: "u", maxTokens: 100 });
    await llm.chat({ system: "s", user: "u", maxTokens: 100, thorough: true });
    return impl.calls.map((c) => [c.reasoning_effort, c.max_tokens]);
  };
  assert.deepStrictEqual(await ask("fast", picky(() => false)), [["none", 100], ["none", 100], ["none", 100]]);
  assert.deepStrictEqual(await ask("thorough", picky(() => false)), [["low", 16100], ["none", 100], ["low", 16100]]);
  /* A model that will not think on request is found out once. */
  const cold = picky((sent) => sent.reasoning_effort === "low");
  cold.refusal = "Provider returned error";
  assert.deepStrictEqual(await ask("thorough", cold), [["low", 16100], ["none", 100], ["none", 100], ["none", 100]]);
});

test("the dictionary entry and both questions of the verb forms are the ones marked thorough", async () => {
  const asked = [];
  const llm = { chat: async (question) => { asked.push(question); return ""; } };
  await alternativesFor(llm, { text: "llave", source: "es", target: "de", reader: "de" });
  await findVerbForms(llm, { text: "Llegó tarde.", source: "es" });
  await annotateVerbs(llm, { text: "Llegó tarde.", source: "es", reader: "de", level: "B1", forms: ["Llegó"] });
  await translateText(llm, { text: "Llegó tarde.", target: "de" }).catch(() => "");
  assert.deepStrictEqual(asked.map((question) => !!question.thorough), [true, true, true, false]);
});

test("thinking that took too long once is not waited for again in the same reading", async () => {
  const calls = [];
  const slow = async (_url, init) => {
    const sent = JSON.parse(init.body);
    calls.push(sent.reasoning_effort);
    if (sent.reasoning_effort === "low") throw Object.assign(new Error("The operation timed out."), { name: "TimeoutError" });
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "fine" } }] }) };
  };
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m", thinking: "thorough" }, slow);
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100, thorough: true }), "fine");
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100, thorough: true }), "fine");
  assert.deepStrictEqual(calls, ["low", "none", "none"]);
  /* A story is worth its own try. */
  await llm.chat({ system: "s", user: "u", maxTokens: 100, think: "low" });
  assert.deepStrictEqual(calls.slice(3), ["low", "none"]);
});

test("left to the model, no question says anything about thinking, and each has room for it", async () => {
  const impl = picky((sent) => "reasoning_effort" in sent || "thinking" in sent);
  const llm = createLlmBackend({ endpoint: "https://api.anthropic.com/v1", model: "m", thinking: "model" }, impl);
  const plain = [];
  await llm.chat({ system: "s", user: "u", maxTokens: 100 });
  await llm.chat({ system: "s", user: "u", maxTokens: 100, thorough: true });
  await llm.chat({ system: "s", user: "u", maxTokens: 100, think: "low", onPlain: (why) => plain.push(why) });
  assert.deepStrictEqual(impl.calls.map((c) => c.max_tokens), [16100, 16100, 16100]);
  assert.deepStrictEqual(plain, [], "nobody is told it was written without thinking");
  /* More room than the model has: less, found once. */
  const small = picky((sent) => sent.max_tokens > 8192);
  small.refusal = "max_tokens: 16100 > 8192, which is the maximum allowed number of output tokens";
  const second = createLlmBackend({ endpoint: "http://x/v1", model: "m", thinking: "model" }, small);
  assert.strictEqual(await second.chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
  await second.chat({ system: "s", user: "u", maxTokens: 100 });
  assert.deepStrictEqual(small.calls.map((c) => c.max_tokens), [16100, 4100, 4100]);
  const never = picky(() => true);
  never.refusal = small.refusal;
  await assert.rejects(createLlmBackend({ endpoint: "http://x/v1", model: "m", thinking: "model" }, never).chat({ system: "s", user: "u", maxTokens: 100 }));
  assert.ok(never.calls.length <= 4, "and an end to the asking");
});

test("left to the model and still no answer: said as the room used up, without climbing the ladder", async () => {
  const calls = [];
  const impl = async (_url, init) => {
    calls.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "", reasoning: "hmm" } }] }) };
  };
  await assert.rejects(
    createLlmBackend({ endpoint: "http://x/v1", model: "m", thinking: "model" }, impl).chat({ system: "s", user: "u", maxTokens: 100 }),
    (error) => error.fault.kind === "thinking" && error.fault.open === true,
  );
  assert.strictEqual(calls.length, 1);
});

test("thinking whose opening mark the server kept is no part of the answer", () => {
  assert.strictEqual(readAnswer({ choices: [{ message: { content: "Let me see.\n</think>\nHola." } }] }), "Hola.");
});

test("a reasoning block never closed, the room run out, is thinking and not an answer", () => {
  assert.throws(() => readAnswer({ choices: [{ finish_reason: "length", message: { content: "<think>Let me plan the story. SENTENCE: draft" } }] }), (error) => error.onlyReasoned);
  assert.strictEqual(readAnswer({ choices: [{ message: { content: "<think>plan</think>SENTENCE: Hola." } }] }), "SENTENCE: Hola.");
});

test("a model that wants its length limit under the newer name gets it there", async () => {
  /* OpenAI's reasoning models: "Unsupported parameter: 'max_tokens' is not
     supported with this model. Use 'max_completion_tokens' instead." */
  const impl = picky((sent) => "max_tokens" in sent);
  impl.refusal = "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.";
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
  assert.deepStrictEqual(impl.calls.map((c) => [c.max_tokens, c.max_completion_tokens]), [[100, undefined], [undefined, 100]]);
  assert.ok("temperature" in impl.calls[1], "nothing else left out");
});

test("a model that refuses two fields loses both, one at a time", async () => {
  const impl = picky((sent) => "temperature" in sent || "max_tokens" in sent);
  impl.refusal = "";
  const refusals = [];
  const wrapped = async (url, init) => {
    const sent = JSON.parse(init.body);
    impl.refusal = "temperature" in sent ? "`temperature` is deprecated for this model." : "Unsupported parameter: 'max_tokens'.";
    refusals.push(impl.refusal);
    return impl(url, init);
  };
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, wrapped);
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
  assert.strictEqual(impl.calls.length, 3);
  assert.ok(!("temperature" in impl.calls[2]) && impl.calls[2].max_completion_tokens === 100);
});

test("a service that does not know the thinking field is asked without it", async () => {
  /* Not a model that must think: a service that has no such field at all.
     Left out, the request is the plain one every such service takes; a model
     that then thinks anyway still runs out of room and is refused by name. */
  const impl = picky((sent) => "reasoning_effort" in sent);
  impl.refusal = "Unrecognized request argument supplied: reasoning_effort";
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
  await llm.chat({ system: "s", user: "u", maxTokens: 100 });
  assert.deepStrictEqual(impl.calls.map((c) => "reasoning_effort" in c), [true, false, false]);
  assert.ok("temperature" in impl.calls[1] && impl.calls[1].max_tokens === 100, "nothing else left out, no room added");
});

test("a model that must think keeps its ladder, whatever field it names", async () => {
  const impl = picky((sent) => sent.reasoning_effort === "none");
  impl.refusal = "reasoning_effort 'none' is not supported: reasoning is mandatory for this model.";
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
  assert.deepStrictEqual(impl.calls.map((c) => c.reasoning_effort), ["none", "minimal"]);
});

test("a refusal that nothing helps is said as it was, and not tried again", async () => {
  const impl = picky(() => true);
  impl.refusal = "model not found";
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  await assert.rejects(() => llm.chat({ system: "s", user: "u", maxTokens: 100 }), /model not found/);
  assert.strictEqual(impl.calls.length, 4, "the request as measured, then each of the three changes once");
  assert.ok(impl.calls.every((c) => "reasoning_effort" in c), "the thinking field is never left out on a guess");
  await assert.rejects(() => llm.chat({ system: "s", user: "u", maxTokens: 100 }), /model not found/);
  assert.strictEqual(impl.calls.length, 5, "the next question is asked once, as measured");
  assert.ok("temperature" in impl.calls[4] && impl.calls[4].reasoning_effort === "none");
});

/* A refusal that names nothing: Google's own endpoint answers "none" with
   400 "Request contains an invalid argument.", inside a list. */
const SILENT = "Request contains an invalid argument.";

test("a model that refuses 'none' without saying why is asked with 'minimal'", async () => {
  const impl = picky((sent) => sent.reasoning_effort === "none");
  impl.refusal = SILENT;
  impl.listed = true;
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
  await llm.chat({ system: "s", user: "u", maxTokens: 100 });
  assert.deepStrictEqual(impl.calls.map((c) => c.reasoning_effort), ["none", "minimal", "minimal"]);
  assert.ok(impl.calls.every((c) => "temperature" in c && c.max_tokens === 100), "nothing else left out");
});

test("a field refused without a word is found by trying one change at a time", async () => {
  for (const [field, check] of [
    ["temperature", (c) => !("temperature" in c) && c.max_tokens === 100 && "reasoning_effort" in c],
    ["max_tokens", (c) => c.max_completion_tokens === 100 && "temperature" in c && "reasoning_effort" in c],
  ]) {
    const impl = picky((sent) => field in sent);
    impl.refusal = "Bad Request";
    const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
    assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100 }), "fine", field);
    await llm.chat({ system: "s", user: "u", maxTokens: 100 });
    const last = impl.calls.at(-1);
    assert.ok(check(last), `${field}: only that field changed, and kept`);
    assert.strictEqual(last.reasoning_effort, "none", `${field}: thinking stays off`);
  }
});

test("a reading's questions refused at once wait for one search", async () => {
  const impl = picky((sent) => sent.reasoning_effort === "none");
  impl.refusal = SILENT;
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  const answers = await Promise.all(
    Array.from({ length: 8 }, () => llm.chat({ system: "s", user: "u", maxTokens: 100 })),
  );
  assert.ok(answers.every((a) => a === "fine"));
  assert.strictEqual(impl.calls.length, 16, "each asked once as measured, once on the rung found");
  assert.ok(impl.calls.every((c) => "temperature" in c && "reasoning_effort" in c));
});

test("what the endpoint said reaches the reader when it comes inside a list", async () => {
  const impl = picky(() => true);
  impl.refusal = SILENT;
  impl.listed = true;
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  await assert.rejects(() => llm.chat({ system: "s", user: "u", maxTokens: 100 }), /invalid argument/);
});

test("what the endpoint said about a refusal reaches the reader", async () => {
  /* It used to arrive as "answered 400 Bad Request" with the reason thrown
     away, and the reason is sometimes the whole of it. */
  const impl = picky(() => true);
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  await assert.rejects(() => llm.chat({ system: "s", user: "u", maxTokens: 100 }), /Reasoning is mandatory/);
});

test("a failure is reported rather than passed on as an empty section", () => {
  assert.throws(() => readAnswer(null), /returned nothing/);
  assert.throws(() => readAnswer({ error: { message: "no model loaded" } }), /no model loaded/);
  assert.throws(
    () => readAnswer({ choices: [{ message: { content: "", reasoning_content: "hmm" } }] }),
    /only reasoned/,
  );
});

test("a good answer comes back stripped of what the model wraps around it", () => {
  assert.strictEqual(readAnswer({ choices: [{ message: { content: "```\nfianza\n```" } }] }), "fianza");
});

/* ---- looking a word up ---- */

test("the search button follows the system's own setting", () => {
  const report = (id) => `NSWebServicesProviderWebSearch = { NSProviderIdentifier = "${id}"; };`;
  assert.strictEqual(searchUrlFor(report("com.duckduckgo")), SEARCH_URLS.duckduckgo);
  /* The identifier is sometimes com.google and sometimes com.google.www. */
  assert.strictEqual(searchUrlFor(report("com.google.www")), SEARCH_URLS.google);
  assert.strictEqual(searchUrlFor(report("com.ecosia")), SEARCH_URLS.ecosia);
  /* No deviating setting and an unknown engine both fall back to the system
     default. */
  assert.strictEqual(searchUrlFor(""), SEARCH_URLS.google);
  assert.strictEqual(searchUrlFor(report("com.something")), SEARCH_URLS.google);
});

test("on a phone the system's engine is Safari's own search address, and a chosen one still wins", async () => {
  const { searchUrl } = await import("../../src/platform/env.js");
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    assert.strictEqual(searchLink(await searchUrl("system"), "a mis espaldas"), "x-web-search://?a%20mis%20espaldas");
    assert.strictEqual(await searchUrl("duckduckgo"), SEARCH_URLS.duckduckgo);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("a chosen search engine wins, and Windows stands in with DuckDuckGo", async () => {
  const { searchUrl } = await import("../../src/platform/env.js");
  assert.strictEqual(await searchUrl("bing"), SEARCH_URLS.bing);
  globalThis.TRIGLOSA_SYSTEM = "windows";
  try {
    assert.strictEqual(await searchUrl("system"), SEARCH_URLS.duckduckgo);
    assert.strictEqual(await searchUrl("ecosia"), SEARCH_URLS.ecosia);
  } finally {
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("the term is escaped into the link", () => {
  assert.strictEqual(
    searchLink(SEARCH_URLS.duckduckgo, "tirar la toalla"),
    "https://duckduckgo.com/?q=tirar%20la%20toalla",
  );
});

/* ---- handing a card to Anki ---- */

const DECK = { deck: "Vokabeln", noteType: "Basic", fields: { term: "Front", meaning: "Back", note: "" } };

test("the settings are offered what Anki actually has", async () => {
  const anki = createAnkiBackend(fakeAnki({
    deckNames: ["Default", "Vokabeln"],
    modelNames: ["Basic", "Cloze"],
    modelFieldNames: ["Front", "Back"],
  }));
  assert.deepStrictEqual(await anki.decks(), ["Default", "Vokabeln"]);
  assert.deepStrictEqual(await anki.noteTypes(), ["Basic", "Cloze"]);
  assert.deepStrictEqual(await anki.fieldsOf("Basic"), ["Front", "Back"]);
});

test("a sync is Anki's own button pressed, and a failure is only false", async () => {
  const asked = [];
  const anki = createAnkiBackend(async (body) => {
    asked.push(JSON.parse(body).action);
    return JSON.stringify({ result: null, error: null });
  });
  assert.strictEqual(await anki.sync(), true);
  assert.deepStrictEqual(asked, ["sync"]);
  const refused = createAnkiBackend(async () => JSON.stringify({ result: null, error: "sync: auth not configured" }));
  assert.strictEqual(await refused.sync(), false);
  const gone = createAnkiBackend(async () => { throw new Error("connection refused"); });
  assert.strictEqual(await gone.sync(), false);
});

test("a deck's note types are counted over the whole deck, not the sample", async () => {
  /* The types are found in the first hundred notes; how many use each is
     asked of Anki for the whole deck, or a deck of 400 said "(100)". */
  const ids = Array.from({ length: 400 }, (_, i) => i);
  const anki = createAnkiBackend(async (body) => {
    const { action, params } = JSON.parse(body);
    if (action === "findNotes") {
      if (params.query.includes('note:"Basic"')) return JSON.stringify({ result: ids.slice(0, 300) });
      if (params.query.includes('note:"Cloze"')) return JSON.stringify({ result: ids.slice(0, 100) });
      return JSON.stringify({ result: ids });
    }
    if (action === "notesInfo") {
      assert.strictEqual(params.notes.length, 100, "only a sample is read");
      return JSON.stringify({ result: params.notes.map((id) => ({ modelName: id < 70 ? "Basic" : "Cloze" })) });
    }
    return JSON.stringify({ result: null });
  });
  assert.deepStrictEqual(await anki.noteTypesIn("Vokabeln"),
    [{ noteType: "Basic", cards: 300 }, { noteType: "Cloze", cards: 100 }]);
});

/* Anki's own words are kept beside the kind, not thrown away: a card that
   was refused said only "not added" before, and the reason — the note type's
   first field — was in the answer all along. */
test("what came of an attempt, and what Anki said about it", () => {
  assert.deepStrictEqual(readAddResult({ result: 1 }), { kind: "saved", detail: "" });
  assert.strictEqual(
    readAddResult({ error: "cannot create note because it is a duplicate" }).kind, "duplicate");
  assert.strictEqual(
    readAddResult({ error: "cannot create note because it is empty" }).kind, "empty");
  assert.strictEqual(readAddResult({ error: "deck was not found" }).kind, "no-deck");
  assert.strictEqual(readAddResult({ error: "model was not found" }).kind, "no-note-type");

  const odd = readAddResult({ error: "collection is not available" });
  assert.strictEqual(odd.kind, "error");
  assert.strictEqual(odd.detail, "collection is not available", "kept for the sentence");

  /* Neither a result nor an error is an answer this version cannot read, and
     saying nothing about it would claim the card was filed. */
  assert.strictEqual(readAddResult(null).kind, "error");
  assert.strictEqual(readAddResult({ result: null, error: null }).kind, "error");
});

test("nothing is saved when Anki is not running", async () => {
  const anki = createAnkiBackend(async () => { throw new Error("refused"); });
  assert.strictEqual(
    (await anki.add({ term: "x", meaning: "y", note: "" }, DECK)).kind, "unreachable");
});

/* Not the same answer as "not running": nothing was tried, and the reader has
   a question to answer rather than a program to start. */
test("a card goes nowhere while no deck has been chosen", async () => {
  let asked = false;
  const anki = createAnkiBackend(async (...args) => { asked = true; return fakeAnki({})(...args); });
  assert.strictEqual((await anki.add({ term: "x" }, { deck: "", noteType: "" })).kind, "unconfigured");
  assert.strictEqual(asked, false, "Anki is not even asked");
});

test("the note carries the reader's own mapping and nothing else", async () => {
  let sent = null;
  const anki = createAnkiBackend(async (raw) => {
    const asked = JSON.parse(raw);
    if (asked.action === "addNote") sent = asked.params.note;
    return JSON.stringify({ result: 1 });
  });
  const card = { term: "fianza", meaning: "Kaution", note: "El casero\nse negó." };
  await anki.add(card, {
    deck: "Vokabeln",
    noteType: "Eigener Typ",
    fields: { term: "Wort", meaning: "Bedeutung", note: "" },
  });
  assert.strictEqual(sent.deckName, "Vokabeln");
  assert.strictEqual(sent.modelName, "Eigener Typ");
  /* The explanation was mapped to nothing, so it is not written — and no
     field of the note type is invented to hold it. */
  assert.deepStrictEqual(sent.fields, { Wort: "fianza", Bedeutung: "Kaution" });
});

/* An AnkiConnect older than its rework of 2026 sets the deck in a way
   Anki 26 no longer reads: every note landed in "Default", whatever deck it
   named (author 2026-12-06). The card is looked for after it is added and
   moved where it belongs; only where it cannot be is that said. */
function deckOf(start, { moves = true } = {}) {
  const asked = [];
  let lies = start;
  const post = async (raw) => {
    const { action, params } = JSON.parse(raw);
    asked.push(action);
    if (action === "version") return JSON.stringify({ result: 6 });
    if (action === "addNote") return JSON.stringify({ result: 41 });
    if (action === "findCards") return JSON.stringify({ result: params.query === "nid:41" ? [42] : [] });
    if (action === "cardsInfo") return JSON.stringify({ result: params.cards.map((cardId) => ({ cardId, deckName: lies })) });
    if (action === "changeDeck") {
      if (moves) lies = params.deck;
      return JSON.stringify({ result: null, error: moves ? null : "refused" });
    }
    return JSON.stringify({ result: [] });
  };
  return { asked, post };
}
const TARGET = { deck: "Español::Verbos", noteType: "Basic", fields: { term: "Front", meaning: "Back", note: "" } };

test("a card Anki put into another deck is moved into the one chosen", async () => {
  const wrong = deckOf("Default");
  assert.deepStrictEqual(await createAnkiBackend(wrong.post).add({ term: "x", meaning: "y" }, TARGET), { kind: "saved", detail: "" });
  assert.ok(wrong.asked.includes("changeDeck"));
  const right = deckOf("Español::Verbos");
  assert.strictEqual((await createAnkiBackend(right.post).add({ term: "x", meaning: "y" }, TARGET)).kind, "saved");
  assert.ok(!right.asked.includes("changeDeck"), "a card where it belongs is left alone");
  const cased = deckOf("español::verbos");
  assert.strictEqual((await createAnkiBackend(cased.post).add({ term: "x", meaning: "y" }, TARGET)).kind, "saved");
  assert.ok(!cased.asked.includes("changeDeck"), "Anki's deck names know no case");
});

test("a card that cannot be moved says where it lies", async () => {
  const stuck = deckOf("Default", { moves: false });
  assert.deepStrictEqual(await createAnkiBackend(stuck.post).add({ term: "x", meaning: "y" }, TARGET), { kind: "misplaced", detail: "", lies: "Default" });
});

test("markup in a card is escaped and its line breaks survive", async () => {
  let sent = null;
  const anki = createAnkiBackend(async (raw) => {
    const asked = JSON.parse(raw);
    if (asked.action === "addNote") sent = asked.params.note;
    return JSON.stringify({ result: 1 });
  });
  await anki.add({ term: "a<b>", meaning: "x & y", note: "one\ntwo" }, {
    deck: "D", noteType: "Basic", fields: { term: "Front", meaning: "Back", note: "Extra" },
  });
  assert.strictEqual(sent.fields.Front, "a&lt;b&gt;");
  assert.strictEqual(sent.fields.Back, "x &amp; y");
  assert.strictEqual(sent.fields.Extra, "one<br>two");
});

/* ---- a cloud endpoint rate-limits, a local one does not ---- */

/* Answers with the given statuses in order, then 200. Records how often it
   was asked. */
function flaky(statuses, header) {
  const calls = [];
  const impl = async (_url, init) => {
    calls.push(init);
    const status = statuses[calls.length - 1];
    if (!status) {
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "fine" } }] }) };
    }
    return {
      ok: false,
      status,
      statusText: "nope",
      headers: { get: () => header || "" },
    };
  };
  impl.calls = calls;
  return impl;
}

test("too many requests is waited out, not handed to the reader", async () => {
  const impl = flaky([429]);
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  assert.strictEqual(await llm.chat({ system: "s", user: "u" }), "fine");
  assert.strictEqual(impl.calls.length, 2, "asked again once");
});

test("a wrong key is answered at once — asking again gives the same answer", async () => {
  const impl = flaky([401, 401, 401]);
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  await assert.rejects(() => llm.chat({ system: "s", user: "u" }), /401/);
  assert.strictEqual(impl.calls.length, 1, "not asked twice");
});

test("a server that keeps refusing is given up on rather than hung on", async () => {
  const impl = flaky([503, 503, 503, 503]);
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  await assert.rejects(() => llm.chat({ system: "s", user: "u" }), /503/);
  assert.strictEqual(impl.calls.length, RETRIES + 1);
});

/* OpenRouter answers a rate limit upstream with 200 and the 429 in the body.
   Answers with those bodies in order, then the real answer. */
function wrapped(codes) {
  const calls = [];
  const impl = async () => {
    calls.push(1);
    const code = codes[calls.length - 1];
    const body = code
      ? { error: { message: "temporarily rate-limited upstream", code } }
      : { choices: [{ message: { content: "fine" } }] };
    return { ok: true, status: 200, json: async () => body };
  };
  impl.calls = calls;
  return impl;
}

test("a rate limit inside a 200 answer is waited out like a real one", async () => {
  const impl = wrapped([429]);
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  assert.strictEqual(await llm.chat({ system: "s", user: "u" }), "fine");
  assert.strictEqual(impl.calls.length, 2, "asked again once");
});

test("a rate limit inside a 200 answer that persists is a busy service, not a refusal", async () => {
  const impl = wrapped([429, 429, 429, 429]);
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  await assert.rejects(
    () => llm.chat({ system: "s", user: "u" }),
    (error) => error.fault.kind === "busy" && error.fault.status === 429,
  );
  assert.strictEqual(impl.calls.length, RETRIES + 1);
});

test("an error inside a 200 answer that waiting cannot help is refused at once", async () => {
  const impl = wrapped([400, 400]);
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  await assert.rejects(() => llm.chat({ system: "s", user: "u" }), (error) => error.fault.kind === "refused");
  assert.strictEqual(impl.calls.length, 1, "not asked twice");
});

test("a server that says how long to wait is believed, within reason", () => {
  assert.strictEqual(retryDelay("", 0), 1200, "no header means the plain backoff");
  assert.strictEqual(retryDelay("3", 0), 3000);
  assert.strictEqual(retryDelay("1", 0), 1200, "never shorter than the backoff");
  assert.strictEqual(retryDelay("99999", 0), 20000, "a long request is waited out only so far");
  assert.strictEqual(retryDelay("60", 0), 20000);
  assert.strictEqual(retryDelay("15", 0), 15000);
  assert.strictEqual(retryDelay("not a number", 1), 2400);
});

/* ---- what the device can translate ---- */

test("the device's three answers are kept apart", () => {
  /* Installed and installable are not the same thing, and the difference is
     the only one the reader can act on. */
  assert.strictEqual(readPairStatus("pl installed"), PAIR_INSTALLED);
  assert.strictEqual(readPairStatus("pl supported"), PAIR_DOWNLOADABLE);
  assert.strictEqual(readPairStatus("pl unsupported"), PAIR_UNSUPPORTED);
});

test("anything unexpected from the device means nothing is known", () => {
  /* Claiming a pair works and then silently falling back is bad; claiming
     it can never work is worse, because there is nothing to be done about
     it. An answer this version cannot read says neither. */
  assert.strictEqual(readPairStatus(""), "");
  assert.strictEqual(readPairStatus("pl nonsense"), "");
});

test("only an installed pair is one the run may use", async () => {
  const answers = { "de>es": "es installed", "de>pl": "es supported" };
  const backend = createTranslationBackend({ helperUrl: "http://h" }, async (url) => {
    if (String(url).endsWith("/ping")) return new Response("ok");
    const match = String(url).match(/from=(\w+)&to=(\w+)/);
    return new Response(answers[`${match[1]}>${match[2]}`] || "x unsupported");
  });
  assert.strictEqual(await backend.canTranslate("de", "es"), true);
  assert.strictEqual(await backend.canTranslate("de", "pl"), false, "installable is not installed");
  assert.strictEqual(await backend.pairStatus("de", "pl"), PAIR_DOWNLOADABLE);
});

test("a pair not yet installed is asked about again", async () => {
  /* A pack is fetched in the settings, a window of its own, while the reading
     window lives on — on the iPhone for days. An answer kept from before the
     download said the pack was missing long after it was there. */
  let answer = "es supported";
  let asked = 0;
  const backend = createTranslationBackend({ helperUrl: "http://h" }, async (url) => {
    if (String(url).endsWith("/ping")) return new Response("ok");
    asked++;
    return new Response(answer);
  });
  assert.strictEqual(await backend.pairStatus("de", "es"), PAIR_DOWNLOADABLE);
  answer = "es installed";
  assert.strictEqual(await backend.pairStatus("de", "es"), PAIR_INSTALLED);
  assert.strictEqual(await backend.pairStatus("de", "es"), PAIR_INSTALLED);
  assert.strictEqual(asked, 2, "an installed pair is kept");
});

test("a translation that failed has its pair asked about again", async () => {
  /* What stands in an empty panel is decided by this answer, and it must be
     the device's answer now, not one kept from before. */
  let answer = "es installed";
  const backend = createTranslationBackend({ helperUrl: "http://h" }, async (url) => {
    if (String(url).endsWith("/ping")) return new Response("ok");
    if (String(url).includes("/translate")) return new Response("failed", { status: 500 });
    return new Response(answer);
  });
  assert.strictEqual(await backend.pairStatus("de", "es"), PAIR_INSTALLED);
  answer = "es supported";
  assert.strictEqual(await backend.translate("de", "es", "Hallo"), "");
  assert.strictEqual(await backend.pairStatus("de", "es"), PAIR_DOWNLOADABLE);
});

test("the helper's recognition comes back as lines with their boxes", async () => {
  assert.deepStrictEqual(readRecognized("36 36 666 69\tWiderspruch einlegen\n39 85 775 103\tAls wir ankamen\n\nbroken line\n1 2 3 4\t  "),
    [{ t: "Widerspruch einlegen", b: [36, 36, 666, 69] }, { t: "Als wir ankamen", b: [39, 85, 775, 103] }]);
  assert.deepStrictEqual(readRecognized("0 0 300 40 -21\tschräg")[0], { t: "schräg", b: [0, 0, 300, 40], s: -21 },
    "and how the line slopes");
  assert.deepStrictEqual(readRecognized("640 480\n0 0 300 40 0\tganz").map((line) => line.f), [[640, 480]],
    "and how large the piece was");
  let asked = "";
  const backend = createTranslationBackend({ helperUrl: "http://h" }, async (url) => {
    if (String(url).endsWith("/ping")) return new Response("ok 6");
    asked = String(url);
    return new Response("0 0 10 10\tHola");
  });
  assert.deepStrictEqual(await backend.recognize("/tmp/a b.png", [1.4, 2, 30, 40], ["es", "de"]), [{ t: "Hola", b: [0, 0, 10, 10] }]);
  assert.ok(asked.includes("path=%2Ftmp%2Fa%20b.png&rect=1,2,30,40&langs=es,de"), asked);
  const silent = createTranslationBackend({ helperUrl: "http://h" }, async () => { throw new Error("nothing there"); });
  assert.strictEqual(await silent.recognize("/tmp/a.png", [0, 0, 1, 1]), null, "no helper, no answer — not an empty one");
});

test("without the helper nothing is known about a pair, which is not the same as no", async () => {
  const backend = createTranslationBackend({ helperUrl: "http://h" }, async () => {
    throw new Error("nothing there");
  });
  assert.strictEqual(await backend.pairStatus("de", "es"), "");
});

test("a translation refused at once is asked once more, and not a third time", async () => {
  let asked = 0;
  const backend = createTranslationBackend({ helperUrl: "http://h" }, async (url) => {
    if (String(url).endsWith("/ping")) return new Response("ok 2");
    asked++;
    return asked === 1 ? new Response("translation failed", { status: 500 }) : new Response("hola");
  });
  assert.strictEqual(await backend.translate("de", "es", "hallo"), "hola");
  assert.strictEqual(asked, 2);
  asked = 0;
  const never = createTranslationBackend({ helperUrl: "http://h" }, async (url) => {
    if (String(url).endsWith("/ping")) return new Response("ok 2");
    asked++;
    return new Response("translation failed", { status: 500 });
  });
  assert.strictEqual(await never.translate("de", "es", "hallo"), "");
  assert.strictEqual(asked, 2);
});

test("a question that ran out of time knows nothing either", async () => {
  /* The helper answers one client at a time, so this question can have been
     standing behind a long translation when the probe ran out. Reading that
     as "the device cannot do this pair" is the confident wrong answer, and it
     reached a reader once as exactly that sentence. */
  let asked = 0;
  const backend = createTranslationBackend({ helperUrl: "http://h" }, async (url) => {
    if (String(url).endsWith("/ping")) return new Response("ok 2");
    asked++;
    throw new Error("timed out");
  });
  assert.strictEqual(await backend.pairStatus("de", "es"), "");
  assert.strictEqual(await backend.canTranslate("de", "es"), false);
  assert.strictEqual(asked, 1, "and the answer is kept, however empty");
});

test("every direction the panels could need is asked about", () => {
  /* Any configured language may be the one a text arrives in, so the pairs
     go both ways. */
  assert.strictEqual(neededPairs(["de", "es"]).length, 2);
  assert.strictEqual(neededPairs(["de", "en", "es"]).length, 6);
  assert.ok(!neededPairs(["de", "es"]).some((p) => p.from === p.to));
});

/* The warm-up. Opening a pair costs the reading 280 ms it should not be
   paying, so the pairs are used once before anybody asks for anything. */
function warmingBackend(installed) {
  const asked = { available: [], translated: [] };
  const backend = createTranslationBackend({ helperUrl: "http://h" }, async (url, options) => {
    const address = String(url);
    if (address.endsWith("/ping")) return new Response("ok 2");
    const [, from, to] = address.match(/from=(\w+)&to=(\w+)/);
    if (address.includes("/available")) {
      asked.available.push(`${from}>${to}`);
      return new Response(installed.includes(`${from}>${to}`) ? "x installed" : "x unsupported");
    }
    asked.translated.push({ pair: `${from}>${to}`, body: options?.body });
    return new Response("·");
  });
  return { backend, asked };
}

test("the pairs of the reader's own languages are opened before a reading needs them", async () => {
  const { backend, asked } = warmingBackend(["de>es", "es>de"]);
  assert.strictEqual(await backend.warm(neededPairs(["de", "es"])), 2);
  assert.deepStrictEqual(asked.translated.map((t) => t.pair), ["de>es", "es>de"]);
  /* Anything opens a pair — measured, a full stop as well as a word — so it
     is a full stop: a word would have to be a word of some language. */
  assert.ok(asked.translated.every((t) => t.body === "."));
});

test("a pair the device does not have is not warmed", async () => {
  /* Opening a session for it would be asking for one that cannot exist. */
  const { backend, asked } = warmingBackend(["de>es"]);
  assert.strictEqual(await backend.warm(neededPairs(["de", "es"])), 1);
  assert.deepStrictEqual(asked.translated.map((t) => t.pair), ["de>es"]);
});

test("showing the window three times in a minute warms once", async () => {
  /* The helper closes down after five minutes idle and takes its open pairs
     with it, so coming back later is worth a fresh warm. Coming back at once
     is not. */
  const { backend } = warmingBackend(["de>es", "es>de"]);
  assert.strictEqual(await backend.warm(neededPairs(["de", "es"]), 1000), 2);
  assert.strictEqual(await backend.warm(neededPairs(["de", "es"]), 20000), 0);
  assert.strictEqual(await backend.warm(neededPairs(["de", "es"]), 1000 + 240001), 2);
});

test("without a helper there is nothing to warm", async () => {
  const backend = createTranslationBackend({ helperUrl: "http://h" }, async () => {
    throw new Error("nothing there");
  });
  assert.strictEqual(await backend.warm(neededPairs(["de", "es"])), 0);
});

test("a helper from an older build is recognised as one", () => {
  /* It keeps the port and goes on answering, so the window has to be able
     to tell. The first version said only "ok". */
  assert.strictEqual(readProtocol("ok 2"), 2);
  assert.strictEqual(readProtocol("ok"), 1, "the version that had no version");
  assert.strictEqual(readProtocol("something else"), 0);
});

test("an answer this version does not know means nothing is known", () => {
  /* The older helper answered "pl yes". Reading that as "unsupported" put
     "the device cannot do German to English" in front of a reader once. */
  assert.strictEqual(readPairStatus("pl yes"), "");
  assert.strictEqual(readPairStatus(""), "");
});

test("a helper is retired only when it speaks another protocol", async () => {
  const asked = [];
  const backend = createTranslationBackend({ helperUrl: "http://h" }, async (url) => {
    asked.push(String(url));
    return new Response(String(url).endsWith("/ping") ? "ok 1" : "bye");
  });
  await backend.running();
  assert.strictEqual(backend.current(), false, "protocol 1 is not this one");
  await backend.retire();
  assert.ok(asked.some((url) => url.endsWith("/quit")));
});

/* Everything that reaches into another program goes through one seam, and
   outside the app there is nothing on the other side of it. That is not a
   corner case: it is how the display gets checked in a browser, and a call
   that reached for the shell there would throw where the window expects an
   answer. */
test("outside the app the capture seam answers instead of reaching for the shell", async () => {
  assert.strictEqual(await accessibilityGranted(), false);
  assert.strictEqual(await requestAccessibility(), false);
  assert.strictEqual(await openAccessibilitySettings(), false);
  /* Both are absent rather than wrong: the recorder then names the place on
     the keyboard instead of what is printed on it, and refuses nothing. */
  assert.strictEqual(await keyLabels(), null);
  assert.deepStrictEqual(await takenShortcuts(), []);
});

test("outside the app the window seam answers instead of reaching for the shell", async () => {
  /* The settings are a second window in the app and a page of their own
     outside it, so this one answering false is what tells app.js to go to
     that page rather than to wait for a window that will never open. */
  assert.strictEqual(await hideWindow(), false);
  assert.strictEqual(await showWindow(), false);
  assert.strictEqual(await openSettings("Settings"), false);
  assert.strictEqual(await applyTray({ show: "show", settings: "settings", quit: "quit" }, { capture: "Control+Alt+e" }), false);
  assert.strictEqual(await settingsChanged(), false);
  const stop = await onSettingsChanged(() => {});
  assert.strictEqual(typeof stop, "function");
  stop();
});

test("replacing refuses with the same word the shell would use", async () => {
  /* The window turns these words into sentences in the reader's own
     language, so they have to be the words and not descriptions of them. */
  await assert.rejects(insertText(0, "text"), /accessibility/);
});

test("a shortcut is not registered outside the app, and says nothing went wrong", async () => {
  /* "" means it worked. Outside the app there is nothing to hold, and
     reporting a failure here would put an error in a window that is only
     being looked at. */
  assert.strictEqual(await registerShortcuts({ hotkey: { accelerator: "Control+Alt+KeyD" }, cardHotkey: null }), "");
  assert.strictEqual(await registerShortcuts({}), "");
  const stop = await onCapture({ onText() {}, onFailed() {} });
  assert.strictEqual(typeof stop, "function");
  stop();
  const stopCard = await onCardCapture({ onText() {}, onFailed() {}, onBlank() {} });
  assert.strictEqual(typeof stopCard, "function");
  stopCard();
});

/* A text handed over in `triglosa://read?text=…` is held by the shell until
   the reading window takes it: once as the window starts listening — the
   app may have been started by the address — and again whenever it is told. */
test("a text handed over in an address is taken as the window starts and when told", async () => {
  const held = [{ text: "Hola", source: 0, route: "address", context: null }, null, { text: "Adiós", source: 0, route: "address", context: null }];
  const told = {};
  const internals = {
    transformCallback: (callback) => callback,
    invoke: async (command, args) => {
      if (command === "plugin:event|listen") {
        told[args.event] = args.handler;
        return 1;
      }
      if (command === "take_handed") return held.shift() ?? null;
      return null;
    },
  };
  globalThis.__TAURI_INTERNALS__ = internals;
  globalThis.window = { __TAURI_INTERNALS__: internals };
  globalThis.TRIGLOSA_SYSTEM = "macos";
  try {
    const read = [];
    await onCapture({ onText: (selection) => read.push(selection.text), onFailed() {} });
    assert.deepStrictEqual(read, ["Hola"], "held from before the page listened");
    await told.handed({ event: "handed", payload: null });
    assert.deepStrictEqual(read, ["Hola"], "nothing held, nothing read");
    await told.handed({ event: "handed", payload: null });
    assert.deepStrictEqual(read, ["Hola", "Adiós"]);
  } finally {
    delete globalThis.__TAURI_INTERNALS__;
    delete globalThis.window;
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

/* Word ends a paragraph with a bare carriage return and a line broken by
   hand with a vertical tab, which the window draws as nothing: the
   paragraphs of a letter ran together. */
test("a taken text's line ends are line feeds, and the text around it keeps its places", async () => {
  const told = {};
  const internals = {
    transformCallback: (callback) => callback,
    invoke: async (command, args) => {
      if (command === "plugin:event|listen") told[args.event] = args.handler;
      return null;
    },
  };
  globalThis.__TAURI_INTERNALS__ = internals;
  globalThis.window = { __TAURI_INTERNALS__: internals };
  globalThis.TRIGLOSA_SYSTEM = "windows";
  try {
    const read = [];
    const onText = (selection) => read.push(selection);
    await onCapture({ onText, onFailed() {} });
    await onCardCapture({ onText, onFailed() {}, onBlank() {} });
    const around = "Vor.\r2025.\rÀ défaut\vde\r\npaiement.";
    const payload = { text: "2025.\rÀ défaut\vde\r\npaiement.", source: 7, route: "automation", context: { text: around, at: 5, more: true } };
    for (const event of ["capture", "capture-card"]) await told[event]({ event, payload });
    assert.strictEqual(read.length, 2);
    for (const selection of read) {
      assert.strictEqual(selection.text, "2025.\nÀ défaut\nde\npaiement.");
      assert.strictEqual(selection.source, 7);
      /* A sentence is lit up by its place in this text (lightUp). */
      assert.strictEqual(selection.context.text, "Vor.\n2025.\nÀ défaut\nde\r\npaiement.");
      assert.strictEqual(selection.context.text.length, around.length);
      assert.strictEqual(selection.context.at, 5);
      assert.strictEqual(selection.context.more, true);
    }
    await told.capture({ event: "capture", payload: { text: "Haus", source: 0, route: "copied", context: null } });
    assert.deepStrictEqual(read[2], { text: "Haus", source: 0, route: "copied", context: null });
  } finally {
    delete globalThis.__TAURI_INTERNALS__;
    delete globalThis.window;
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

/* AnkiConnect always answers something. An empty reply is a helper that went
   away mid-question, and reading it as JSON would throw where the caller
   expects a state it can report. */
test("an empty reply from Anki is not an answer", async () => {
  const anki = createAnkiBackend(async () => "");
  assert.strictEqual(await anki.answering(), false);
  assert.deepStrictEqual(await anki.decks(), []);
});

/* ---- the card window laid against what is in it ---- */

/* It holds a short form, and a fixed height left a hand's width of nothing
   under the buttons — most of it kept clear for a line that is only there
   when something went wrong. */
test("a new card fits the window either way, a changed one only grows it", () => {
  /* A new card: the height the last one needed says nothing about this one. */
  assert.strictEqual(fitTo(300, 500, false), 300, "shrinks to the content");
  assert.strictEqual(fitTo(600, 500, false), 600);

  /* A card already on screen: a field being typed into, or a refusal
     arriving. Taking height away from somebody who has just dragged the
     corner is answering a question they did not ask. */
  assert.strictEqual(fitTo(300, 500, true), null, "leaves it alone");
  assert.strictEqual(fitTo(600, 500, true), 600);
});

/* Acting on the measurement's own noise would make the window twitch on
   every keystroke in a field that grows with what is typed. */
test("a pixel or two is not a resize", () => {
  assert.strictEqual(fitTo(501, 500, true), null);
  assert.strictEqual(fitTo(502, 500, false), null);
  assert.strictEqual(fitTo(498, 500, false), null);
  assert.strictEqual(fitTo(503, 500, true), 503);
});

test("the Mac's language list is read the way defaults prints it", () => {
  /* A tag with a hyphen comes quoted, a bare code does not. */
  const report = '(\n    "de-DE",\n    en,\n    "fr-CA"\n)\n';
  assert.deepStrictEqual(languagesFromReport(report), ["de-DE", "en", "fr-CA"]);
  assert.deepStrictEqual(languagesFromReport(""), []);
});

test("a frame measured against a page without its height yet is not kept", () => {
  assert.strictEqual(frameChromeOf(455, 455), 0, "no frame");
  assert.strictEqual(frameChromeOf(483, 455), 28, "a title bar");
  assert.strictEqual(frameChromeOf(455, 0), null, "the page has no height yet");
  assert.strictEqual(frameChromeOf(455, 120), null, "nor the window's");
  assert.strictEqual(frameChromeOf(455, 457), 0, "a pixel of noise");
  assert.strictEqual(frameChromeOf(455, 700), null, "a page still as tall as the window was");
});

test("a text handed over in the app's own address is taken, and nothing else is", async () => {
  const { textHandedOver } = await import("../../src/platform/env.js");
  assert.deepStrictEqual(textHandedOver("triglosa://read?text=hola%20mundo"), { what: "read", text: "hola mundo" });
  assert.deepStrictEqual(textHandedOver("triglosa://card?text=a%26b%3Dc%0Ad"), { what: "card", text: "a&b=c\nd" });
  assert.strictEqual(textHandedOver("triglosa://anki/added"), null);
  assert.strictEqual(textHandedOver("https://read?text=x"), null);
  /* The Control Center's buttons: what was copied, a photograph, a blank sheet or card. */
  assert.deepStrictEqual(textHandedOver("triglosa://read"), { what: "read", blank: true });
  assert.deepStrictEqual(textHandedOver("triglosa://card"), { what: "card", blank: true });
  assert.deepStrictEqual(textHandedOver("triglosa://read?from=clipboard"), { what: "read", from: "clipboard" });
  assert.deepStrictEqual(textHandedOver("triglosa://card?from=clipboard"), { what: "card", from: "clipboard" });
  assert.deepStrictEqual(textHandedOver("triglosa://read?from=camera"), { what: "read", from: "camera" });
  assert.strictEqual(textHandedOver("triglosa://card?from=camera"), null);
  assert.strictEqual(textHandedOver("triglosa://read?from=elsewhere"), null);
  assert.strictEqual(textHandedOver("triglosa://read?text=%20"), null, "an empty text is not a blank sheet");
  assert.strictEqual(textHandedOver("triglosa://open"), null);
  assert.strictEqual(textHandedOver(""), null);
  /* A picture shared: the lines recognised in it, put in order by the window. */
  const lines = "10 20 200 40\tDas Ziel ist es,\t\n10 50 180 70\tdie Lücke zu füllen.\t";
  assert.deepStrictEqual(textHandedOver(`triglosa://card?lines=${encodeURIComponent(lines)}`), { what: "card", lines });
  assert.strictEqual(textHandedOver("triglosa://read?lines=%20"), null);
});

test("the translation sheet sends the reader to a word or a settings page by addresses of the app's own", async () => {
  const { placeHandedOver, settingsAddress, textHandedOver, wordAddress } = await import("../../src/platform/env.js");
  assert.deepStrictEqual(placeHandedOver(wordAddress("es:andar")), { word: "es:andar" });
  assert.deepStrictEqual(placeHandedOver(wordAddress("de:Straße & Weg")), { word: "de:Straße & Weg" });
  assert.deepStrictEqual(placeHandedOver(settingsAddress("cards")), { settings: "cards" });
  assert.strictEqual(textHandedOver(wordAddress("es:andar")), null, "no text to read");
  assert.strictEqual(placeHandedOver("triglosa://word"), null);
  assert.strictEqual(placeHandedOver("triglosa://read?text=hola"), null);
  assert.strictEqual(placeHandedOver("https://word?id=x"), null);
  assert.strictEqual(placeHandedOver(""), null);
});

test("on a phone a picture's text is asked of the app itself, and a cancelled picture is no failure", async () => {
  const asked = [];
  let answer = { status: 200, text: "10 20 200 40\tHola mundo\t" };
  const internals = {
    transformCallback: (callback) => callback,
    invoke: async (command, args) => {
      asked.push({ command, ...args });
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
  globalThis.__TAURI_INTERNALS__ = internals;
  globalThis.window = { __TAURI_INTERNALS__: internals };
  globalThis.TRIGLOSA_SYSTEM = "ios";
  try {
    const { readPicture } = await import("../../src/platform/screen.js");
    const { pasteHeld } = await import("../../src/platform/env.js");
    let chosen = 0;
    assert.deepStrictEqual(await readPicture("camera", ["de", "es"], () => chosen++),
      { lines: [{ t: "Hola mundo", b: [10, 20, 200, 40] }], by: "device" });
    assert.deepStrictEqual(asked.at(-1), { command: "apple_translation", route: "/recognize?from=picked&langs=de,es", body: "" });
    assert.strictEqual(asked.at(-2).route, "/pick?from=camera", "the system's sheet first");
    await readPicture("files", ["de"], () => chosen++, { cancel: "Abbrechen", done: "Übersetzen" });
    assert.strictEqual(asked.at(-2).route, "/pick?from=files&cancel=Abbrechen&done=%C3%9Cbersetzen",
      "the frame's buttons in the interface's language");
    chosen--;
    assert.strictEqual(chosen, 1);
    answer = { status: 404, text: "no picture" };
    assert.deepStrictEqual(await readPicture("library", [], () => chosen++), { none: true });
    assert.strictEqual(chosen, 1, "nothing being recognised while nothing was chosen");
    answer = { status: 500, text: "recognition failed" };
    assert.deepStrictEqual(await readPicture("pasteboard"), { failed: "helper" });
    assert.strictEqual(asked.at(-1).route, "/pick?from=pasteboard", "a copied picture is cut like a chosen one");
    answer = new Error("no shell");
    assert.deepStrictEqual(await readPicture("camera"), { failed: "helper" });

    /* What was copied, without reading it. */
    answer = { status: 200, text: "picture" };
    assert.strictEqual(await pasteHeld(), "picture");
    assert.deepStrictEqual(asked.at(-1), { command: "apple_translation", route: "/pasteboard", body: "" });
    answer = { status: 200, text: "" };
    assert.strictEqual(await pasteHeld(), "");
    answer = { status: 503, text: "not on this system" };
    assert.strictEqual(await pasteHeld(), "text", "an app that cannot say greys nothing");
  } finally {
    delete globalThis.__TAURI_INTERNALS__;
    delete globalThis.window;
    delete globalThis.TRIGLOSA_SYSTEM;
  }
});

test("a helper that quit in the meantime is asked after again", async () => {
  /* It leaves after five minutes without a question; the screenshot then
     found it gone and said the recognition had not answered. */
  let asked = 0;
  const backend = createTranslationBackend({ helperUrl: "http://127.0.0.1:1", system: "mac" }, async () => {
    asked++;
    return { ok: true, text: async () => "ok 6" };
  });
  await backend.running();
  await backend.running();
  assert.strictEqual(asked, 1);
  backend.forget();
  await backend.running();
  assert.strictEqual(asked, 2);
});

test("the search's service is named as the settings name it, and a phone's is not", () => {
  assert.strictEqual(searchNameFor(SEARCH_URLS.google), "Google");
  assert.strictEqual(searchNameFor(SEARCH_URLS.brave), "Brave Search");
  assert.strictEqual(searchNameFor("x-web-search://?"), "");
});

test("Anki that cannot even be started is given two seconds, not fourteen", async () => {
  const anki = createAnkiBackend(async () => { throw new Error("down"); });
  const waited = [];
  const wait = async (ms) => { waited.push(ms); };
  const refused = async () => { throw new Error("Anki is not installed."); };
  assert.strictEqual(await anki.start(wait, refused), false);
  assert.strictEqual(waited.length, 3);
  waited.length = 0;
  assert.strictEqual(await anki.start(wait, async () => {}), false);
  assert.strictEqual(waited.length, 20, "a start that took still gets the long wait");
});

test("an answer that ran out of room with something written is handed over and said to be cut", async () => {
  const answer = (content, finish_reason) => async () => ({
    ok: true, status: 200, json: async () => ({ choices: [{ message: { content }, finish_reason }] }),
  });
  let cut = 0;
  const llm = (reply) => createLlmBackend({ endpoint: "http://x/v1", model: "m" }, answer(...reply));
  assert.strictEqual(await llm(["Der alte Hund ging über den", "length"]).chat({ system: "s", user: "u", maxTokens: 10, onCut: () => cut++ }),
    "Der alte Hund ging über den");
  assert.strictEqual(cut, 1);
  await llm(["Der Hund.", "stop"]).chat({ system: "s", user: "u", maxTokens: 10, onCut: () => cut++ });
  assert.strictEqual(cut, 1, "a whole answer is not reported");
});

test("two windows' worth of callers asking for the app's fetch at once both get the shell's", async () => {
  /* The second caller once left with the page's own fetch while the
     shell's module was still loading — and the card window kept it, so
     Apple's translation could not be reached from it at all. */
  globalThis.__TAURI_INTERNALS__ = {};
  try {
    const { appFetch } = await import("../../src/platform/env.js?concurrent-fetch");
    const [first, second] = await Promise.all([appFetch(), appFetch()]);
    assert.strictEqual(first, second);
    assert.notStrictEqual(second, globalThis.fetch);
  } finally {
    delete globalThis.__TAURI_INTERNALS__;
  }
});

test("a model that refuses the value 'none' climbs the ladder instead of losing the field", async () => {
  /* OpenAI's wording for a model that cannot stop thinking. Read as "field
     unknown", the field would go and the model think as it likes. */
  const impl = picky((sent) => "reasoning_effort" in sent);
  impl.refusal = "Unsupported value: 'reasoning_effort' does not support 'none' with this model. Supported values are: 'low', 'medium', and 'high'.";
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  await assert.rejects(
    () => llm.chat({ system: "s", user: "u", maxTokens: 100 }),
    (error) => error.fault.kind === "thinking" && /Supported values/.test(error.fault.detail),
  );
  assert.ok(impl.calls.every((c) => "reasoning_effort" in c), "the field is never left out");
});

test("an unknown thinking field is still left out where it is named as a parameter", async () => {
  const impl = picky((sent) => "reasoning_effort" in sent);
  impl.refusal = "Unsupported parameter: 'reasoning_effort' is not supported with this model.";
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, impl);
  assert.strictEqual(await llm.chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
});

test("a refusal sent as 422 is read like one sent as 400", async () => {
  const named = picky((sent) => "temperature" in sent);
  named.refusal = "`temperature` is deprecated for this model.";
  named.status = 422;
  assert.strictEqual(await createLlmBackend({ endpoint: "http://x/v1", model: "m" }, named)
    .chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
  const silent = picky((sent) => sent.reasoning_effort === "none");
  silent.refusal = "Invalid Parameters";
  silent.status = 422;
  assert.strictEqual(await createLlmBackend({ endpoint: "http://x/v1", model: "m" }, silent)
    .chat({ system: "s", user: "u", maxTokens: 100 }), "fine");
  assert.deepStrictEqual(silent.calls.map((c) => c.reasoning_effort), ["none", "minimal"]);
});

test("an answer in parts keeps its text and leaves the thinking out", () => {
  assert.strictEqual(readAnswer({ choices: [{ message: { content: [
    { type: "thinking", thinking: [{ type: "text", text: "plan" }] },
    { type: "text", text: "Hola." },
    { type: "text", text: " Adiós." },
  ] } }] }), "Hola. Adiós.");
  assert.throws(
    () => readAnswer({ choices: [{ message: { content: [{ type: "thinking", thinking: [{ type: "text", text: "plan" }] }] } }] }),
    (error) => error.onlyReasoned,
  );
});

test("the connection check says where the model thought before answering", async () => {
  const answer = (usage) => async () => new Response(JSON.stringify({
    choices: [{ message: { content: "OK" } }], usage,
  }), { status: 200 });
  const thinks = createLlmBackend({ endpoint: "http://x/v1", model: "m" },
    answer({ completion_tokens: 40, completion_tokens_details: { reasoning_tokens: 38 } }));
  assert.strictEqual((await thinks.test()).thinks, true);
  const hidden = createLlmBackend({ endpoint: "http://x/v1", model: "m" },
    answer({ prompt_tokens: 104, completion_tokens: 179, total_tokens: 1414 }));
  assert.strictEqual((await hidden.test()).thinks, true, "Google counts it in the total alone");
  const quiet = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, answer({ prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 }));
  assert.strictEqual((await quiet.test()).thinks, false);
});
