import test from "node:test";
import assert from "node:assert";
import { faultForStatus, faultForThrow, faultOf, keyStoreReadable } from "../../src/faults.js";
import { INTERFACE_LANGUAGES, faultText, labels } from "../../src/ui/labels.js";
import { createLlmBackend } from "../../src/platform/llm.js";

/* ---- which kind of failure it was ---- */

test("the numbers that mean different things to the reader are kept apart", () => {
  /* Every one of these is a different thing to do about it, which is the only
     reason to tell two failures apart. */
  assert.strictEqual(faultForStatus(401).kind, "key");
  assert.strictEqual(faultForStatus(403).kind, "key");
  assert.strictEqual(faultForStatus(404).kind, "notFound");
  assert.strictEqual(faultForStatus(400).kind, "refused");
  assert.strictEqual(faultForStatus(429).kind, "busy");
  assert.strictEqual(faultForStatus(503).kind, "server");
  assert.strictEqual(faultForStatus(418).kind, "status");
});

test("what the service said travels with the number", () => {
  const found = faultForStatus(400, "model not found");
  assert.strictEqual(found.status, 400);
  assert.strictEqual(found.detail, "model not found");
});

test("nothing reached is not the same as nothing in time", () => {
  const timeout = new Error("The operation timed out");
  timeout.name = "TimeoutError";
  assert.strictEqual(faultForThrow(timeout).kind, "timeout");
  assert.strictEqual(faultForThrow(new TypeError("Failed to fetch")).kind, "unreachable");
});

test("an unencrypted address is a fault of its own", () => {
  const plain = new Error("http://example.com/v1 is plain http outside the own network");
  plain.name = "InsecureAddressError";
  assert.strictEqual(faultForThrow(plain).kind, "insecure");
});

test("an error from nowhere in particular keeps its own words", () => {
  /* A sentence nobody wrote is worse than an English one somebody did. */
  const found = faultOf(new Error("something odd"));
  assert.strictEqual(found.kind, "unknown");
  assert.strictEqual(found.detail, "something odd");
});

/* ---- and what the window says about it ---- */

test("every kind has a sentence in both languages", () => {
  for (const code of ["de", "en"]) {
    for (const kind of Object.keys(labels(code).faults)) {
      const said = faultText(code, { kind, status: 500, model: "a-model", detail: "" });
      assert.ok(said.length > 10, `${code}/${kind}: ${said}`);
      /* No error code on its own, and no English left in the German one. */
      assert.ok(!/^[0-9]+$/.test(said.trim()), `${code}/${kind}`);
    }
  }
});

test("the sentence says what to do, not only what happened", () => {
  const said = faultText("de", { kind: "key", status: 401 });
  assert.match(said, /401/);
  assert.match(said, /Schlüssel/);
  assert.match(said, /Einstellungen|Cloud|Rechner/);
});

test("the service's own words follow the sentence where they explain something", () => {
  /* For a refusal they are often the whole of it — and for "nothing answered"
     they are "Failed to fetch", which explains nothing. */
  assert.match(
    faultText("de", { kind: "refused", status: 400, detail: "model not found" }),
    /\(400: model not found\)\. Bitte/,
  );
  assert.ok(!faultText("de", { kind: "unreachable", detail: "Failed to fetch" }).includes("fetch"));
});

test("a kind nobody wrote a sentence for still says something", () => {
  assert.strictEqual(faultText("de", { kind: "not-a-kind", detail: "boom" }), "boom");
  assert.ok(faultText("de", null).length > 5);
});

/* ---- and the seam that produces them ---- */

test("an endpoint's refusal arrives as a fault, not only as a number", async () => {
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, async () =>
    new Response(JSON.stringify({ error: { message: "model not found" } }), { status: 404 }));
  await assert.rejects(
    () => llm.chat({ system: "s", user: "u", maxTokens: 10 }),
    (error) => {
      assert.strictEqual(error.fault.kind, "notFound");
      assert.strictEqual(error.fault.detail, "model not found");
      return true;
    },
  );
});

test("a refusal naming an unknown path asks for the address, not the model name", async () => {
  /* LM Studio's answer to an address without its /v1: a 200 carrying the
     error as a string. */
  const llm = createLlmBackend({ endpoint: "http://127.0.0.1:1234", model: "m" }, async () =>
    new Response(JSON.stringify({ error: "Unexpected endpoint or method. (POST /chat/completions)" }), { status: 200 }));
  await assert.rejects(
    () => llm.chat({ system: "s", user: "u", maxTokens: 10 }),
    (error) => error.fault.kind === "notFound",
  );
  assert.strictEqual(faultForStatus(400, "Unknown route POST /chat/completions").kind, "notFound");
  assert.strictEqual(faultForStatus(400, "model not found").kind, "refused");
});

test("a web page answering as the endpoint leaves no page source in the fault", async () => {
  const page = '<!doctype html><html lang="en"><head><title>Example Domain</title></head></html>';
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, async () =>
    new Response(page, { status: 405 }));
  await assert.rejects(
    () => llm.chat({ system: "s", user: "u", maxTokens: 10 }),
    (error) => {
      assert.strictEqual(error.fault.status, 405);
      assert.strictEqual(error.fault.detail, "");
      return true;
    },
  );
});

test("an address that answers nothing arrives as one too", async () => {
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, async () => {
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(
    () => llm.chat({ system: "s", user: "u", maxTokens: 10 }),
    (error) => {
      assert.strictEqual(error.fault.kind, "unreachable");
      return true;
    },
  );
});

test("a model that will not stop thinking says so by name", async () => {
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "glm-5" }, async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: "", reasoning: "thinking about it" } }],
      }),
      { status: 200 },
    ));
  await assert.rejects(
    () => llm.chat({ system: "s", user: "u", maxTokens: 10 }),
    (error) => {
      assert.strictEqual(error.fault.kind, "thinking");
      assert.strictEqual(error.fault.model, "glm-5");
      assert.match(faultText("de", error.fault), /^glm-5/);
      return true;
    },
  );
});

test("an answer of 200 that is not JSON is a classified fault, not a parser's sentence", async () => {
  /* A wrong path that lands on a web page, a proxy's login page, an answer
     cut off midway: the reader gets the one sentence for an unexpected
     answer, never `Unexpected token '<'`. */
  for (const body of ["<!doctype html><html></html>", '{"choices":[{"message":{"content":"Hal']) {
    const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, async () =>
      new Response(body, { status: 200 }));
    await assert.rejects(
      () => llm.chat({ system: "s", user: "u", maxTokens: 10 }),
      (error) => {
        assert.strictEqual(error.fault.kind, "status");
        assert.strictEqual(error.fault.status, 200);
        assert.doesNotMatch(faultText("en", error.fault), /token|JSON/i);
        return true;
      },
    );
  }
});

test("a program that runs as administrator and a key store that will not answer have their sentences in every language", () => {
  const unknown = (code) => faultText(code, { kind: "unknown", detail: "" });
  for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
    for (const kind of ["elevated", "keyStore", "unnamedModel"]) {
      const said = faultText(code, { kind });
      assert.notStrictEqual(said, unknown(code), `${code}/${kind}`);
      assert.ok(said.length > 30, `${code}/${kind}`);
    }
  }
  assert.match(faultText("en", { kind: "elevated" }), /administrator.* Please /);
  assert.match(faultText("de", { kind: "keyStore" }), /Bitte /);
});

test("a rejected key is a key store fault while the store could not be read", () => {
  assert.strictEqual(faultForStatus(401).kind, "key");
  keyStoreReadable(false);
  try {
    assert.strictEqual(faultForStatus(401).kind, "keyStore");
    assert.strictEqual(faultForStatus(404).kind, "notFound");
  } finally {
    keyStoreReadable(true);
  }
  assert.strictEqual(faultForStatus(403).kind, "key");
});

/* ---- what a service says about money, about thinking, and in 422 ---- */

test("a refusal sent as 422 is a refusal like 400", () => {
  assert.strictEqual(faultForStatus(422, "Invalid Parameters").kind, "refused");
});

test("credit used up is said as such, not as busy", () => {
  assert.strictEqual(faultForStatus(402, "Insufficient Balance").kind, "credit");
  assert.strictEqual(
    faultForStatus(429, "You exceeded your current quota, please check your plan and billing details.").kind,
    "credit",
  );
  assert.strictEqual(faultForStatus(429, "Rate limit reached for requests per minute").kind, "busy");
  for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
    const said = faultText(code, { kind: "credit", status: 402, detail: "Insufficient Balance" });
    assert.match(said, /\(402: Insufficient Balance\)/, code);
  }
});

test("a model the reader's privacy settings at the provider rule out is said as such, not as a wrong address", () => {
  /* OpenRouter with "Zero Data Retention" on, for a model no provider of
     which keeps nothing: a 404 that the address and the name are not to
     blame for (a test persona, 2026-12-20). */
  const detail = "No endpoints available matching your guardrail restrictions and data policy. Configure: https://openrouter.ai/settings/privacy";
  assert.strictEqual(faultForStatus(404, detail).kind, "policy");
  assert.strictEqual(faultForStatus(404, "No endpoints found matching your data policy (Free model publication)").kind, "policy");
  assert.strictEqual(faultForStatus(404, "model not found").kind, "notFound");
  for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
    const said = faultText(code, { kind: "policy", status: 404, detail });
    assert.ok(said.includes(`(404: ${detail})`), code);
    assert.ok(!said.includes("/v1"), code);
    assert.ok(said.includes(labels(code).settings.toLowerCase()) || said.includes(labels(code).settings), code);
  }
});

test("a 404 suggests the missing /v1 only where the address has no version yet", () => {
  /* OpenRouter's address has one; the reader typed none there (a test
     persona, 2026-12-20). */
  for (const address of ["https://openrouter.ai/api/v1", "https://api.openai.com/v1", "https://generativelanguage.googleapis.com/v1beta/openai"]) {
    const found = faultForStatus(404, "model not found", { address });
    for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) assert.ok(!faultText(code, found).includes("/v1"), `${code} ${address}`);
  }
  const bare = faultForStatus(404, "", { address: "http://127.0.0.1:1234" });
  for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
    assert.ok(faultText(code, bare).includes("/v1"), code);
    assert.match(faultText(code, faultForStatus(404, "", { address: "https://openrouter.ai/api/v1" })), /\.$/, code);
  }
});

test("why a service is busy and why a model must think travel with the sentence", () => {
  assert.match(faultText("en", { kind: "busy", status: 429, detail: "tokens per day" }), /\(429: tokens per day\)/);
  assert.match(
    faultText("de", { kind: "thinking", model: "m", detail: "reasoning_effort 'none' is not supported" }),
    /^m denkt .*\(reasoning_effort 'none' is not supported\)\. Bitte/,
  );
});

test("a model that always thinks: the sentence names the choice that lets it, as the settings name it", () => {
  for (const code of ["de", "en", "es", "fr", "it", "pt", "ru"]) {
    const text = labels(code);
    const said = faultText(code, { kind: "thinking", model: "m" });
    assert.ok(said.includes(text.thinkingModes.model) && said.includes(text.thinking), code);
    assert.ok(text.setupKinds.includes(text.thinkingModes.model) && text.setupKinds.includes(text.thinking), code);
    assert.ok(text.testOk("m", true, false, false).includes(text.thinkingModes.model), code);
    assert.ok(!text.testOk("m", false, false, false).includes(text.thinkingModes.model), code);
    /* Chosen already, it is not offered again. */
    assert.ok(!text.testOk("m", true, false, true).includes(text.thinkingModes.model), code);
    assert.ok(!faultText(code, { kind: "thinking", model: "m", open: true }).includes(text.thinkingModes.model), code);
  }
});

test("a 429 about used-up credit is said at once, not waited out", async () => {
  let calls = 0;
  const llm = createLlmBackend({ endpoint: "http://x/v1", model: "m" }, async () => {
    calls++;
    return new Response(JSON.stringify({ error: { message: "You exceeded your current quota, please check your plan and billing details." } }), { status: 429 });
  });
  await assert.rejects(() => llm.chat({ system: "s", user: "u", maxTokens: 10 }), (error) => error.fault.kind === "credit");
  assert.strictEqual(calls, 1);
});

test("a local model out of reach sends nobody to their internet connection", async () => {
  /* LM Studio not started: the program is the thing to look at. */
  const gone = async () => { throw new TypeError("Failed to fetch"); };
  const ask = (endpoint) => createLlmBackend({ endpoint, model: "m" }, gone)
    .chat({ system: "s", user: "u", maxTokens: 10 }).then(() => null, (error) => error.fault);
  for (const endpoint of ["http://127.0.0.1:1234/v1", "http://localhost:11434/v1", "http://192.168.1.20:1234/v1"]) {
    const fault = await ask(endpoint);
    assert.strictEqual(fault.kind, "unreachable");
    for (const code of INTERFACE_LANGUAGES) {
      assert.doesNotMatch(faultText(code, fault), /internet|интернет/i, `${code}, ${endpoint}`);
      assert.doesNotMatch(labels(code).localUnreachableByApple, /internet|интернет/i, code);
    }
  }
  const online = await ask("https://openrouter.ai/api/v1");
  for (const code of INTERFACE_LANGUAGES) assert.match(faultText(code, online), /internet|интернет/i, code);
});
