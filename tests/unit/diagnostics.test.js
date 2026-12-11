import test from "node:test";
import assert from "node:assert/strict";
import { diagnosticsText, faultLine } from "../../src/diagnostics.js";

const SETTINGS = {
  languages: ["de", "en", "es"],
  levels: { en: "C1", es: "B1" },
  translator: "model",
  endpoint: "https://openrouter.ai/api/v1",
  model: "deepseek/deepseek-v4.1-flash",
  directSelection: true,
  glance: true,
};

test("a problem report says what the installation is, in English, and nothing of the key or what was read", () => {
  const text = diagnosticsText({
    version: "0.4.3",
    report: { system: "macOS 26.1", arch: "aarch64", faults: ["2026-09-24T01:00:00Z busy 429"] },
    settings: SETTINGS,
    keySet: true,
    permission: true,
    system: "mac",
  });
  assert.match(text, /^Triglosa 0\.4\.3/);
  assert.match(text, /macOS 26\.1 \(aarch64\)/);
  assert.match(text, /Languages: de, en \(C1\), es \(B1\)/);
  assert.match(text, /AI model: openrouter\.ai, deepseek\/deepseek-v4\.1-flash, key set/);
  assert.match(text, /busy 429/);
  assert.doesNotMatch(text, /api\/v1/, "the address's path is not needed and not given");
});

test("an endpoint that is no address and a missing model are said as such", () => {
  const text = diagnosticsText({
    version: "0.4.3",
    report: { system: "Windows 11", arch: "x86_64", faults: [] },
    settings: { ...SETTINGS, endpoint: "", model: "" },
    keySet: false,
    permission: false,
    system: "windows",
  });
  assert.match(text, /AI model: none/);
  assert.match(text, /Recent failures: none/);
  assert.doesNotMatch(text, /Accessibility/, "Windows has no such permission");
});

test("a failure is one line: when, what kind, the number, what the service said", () => {
  const line = faultLine({ kind: "refused", status: 400, detail: "model not found" }, new Date("2026-09-24T01:00:00Z"));
  assert.equal(line, "2026-09-24T01:00:00.000Z refused 400 model not found");
});

test("a failure's words never carry an address's path or query, only its host", () => {
  const detail = "error sending request for url (https://llm.example.org:8443/team/secret-route/v1/chat/completions?key=abc): connection refused; no connection to http://127.0.0.1:1234/v1/chat/completions";
  const line = faultLine({ kind: "unreachable", detail }, new Date("2026-09-24T01:00:00Z"));
  assert.doesNotMatch(line, /secret-route|chat\/completions|key=abc/);
  assert.match(line, /https:\/\/llm\.example\.org:8443/);
  assert.match(line, /connection refused/);
  assert.match(line, /http:\/\/127\.0\.0\.1:1234\b/);
});

test("the app's last steps close the report, where the shell kept any", () => {
  const steps = ["2026-10-31T07:58:01Z started 0.7.0 on macos aarch64", "2026-10-31T07:58:03Z page ready", "2026-10-31T08:01:10Z window shown at 820,120, 420×600, on a screen: no"];
  const text = diagnosticsText({
    version: "0.7.0",
    report: { system: "macOS 26.1", arch: "aarch64", faults: [], journal: steps },
    settings: SETTINGS,
    keySet: true,
    permission: true,
    system: "mac",
  });
  const lines = text.split("\n");
  assert.equal(lines.at(-4), "Recent steps:");
  assert.deepEqual(lines.slice(-3), steps.map((step) => `  ${step}`));
  assert.doesNotMatch(diagnosticsText({ version: "0.7.0", report: { faults: [] }, settings: SETTINGS, system: "mac" }), /Recent steps/,
    "nothing kept, nothing said");
});
