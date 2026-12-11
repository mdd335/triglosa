/* The phone's page in a real browser, for the tests that need a real
   layout and a real cascade — what jsdom has neither of: the page from a
   dev server of its own, in a headless Chrome made a phone (its width,
   touch, `TRIGLOSA_SYSTEM = "ios"`), with storage seeded before it loads.

   `null` where this machine has no Chrome (a cloud sandbox): the tests
   that need it are skipped there. */

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
export const hasChrome = () => existsSync(CHROME);

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export async function phonePage({ storage = {}, size = [393, 852] } = {}) {
  const { createServer } = await import("vite");
  const server = await createServer({ logLevel: "silent", server: { port: 0, strictPort: false, host: "127.0.0.1" } });
  await server.listen();
  const port = server.httpServer.address().port;

  const profile = mkdtempSync(join(tmpdir(), "triglosa-phone-"));
  const browser = spawn(CHROME, [
    "--headless", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
    `--user-data-dir=${profile}`, "--remote-debugging-port=0",
    `--window-size=${size.join(",")}`, "about:blank",
  ], { stdio: "ignore" });

  /* The port Chrome chose, written into its profile once it listens. */
  let debug = 0;
  for (let attempt = 0; attempt < 80 && !debug; attempt++) {
    try { debug = Number(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]); } catch { await sleep(100); }
  }
  if (!debug) throw new Error("the browser did not come up");
  let target = null;
  for (let attempt = 0; attempt < 40 && !target; attempt++) {
    try { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find((one) => one.type === "page"); } catch { /* not yet */ }
    if (!target) await sleep(100);
  }
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((open) => socket.addEventListener("open", open, { once: true }));

  let counter = 0;
  const pending = new Map();
  const errors = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    pending.get(message.id)?.(message);
    pending.delete(message.id);
    if (message.method === "Runtime.exceptionThrown") {
      errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++counter;
    pending.set(id, (message) => (message.error ? reject(new Error(message.error.message)) : resolve(message.result)));
    socket.send(JSON.stringify({ id, method, params }));
  });

  /* An expression in the page, awaited; what it throws is thrown here. */
  const run = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: size[0], height: size[1], deviceScaleFactor: 3, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: [
      `globalThis.TRIGLOSA_SYSTEM = "ios";`,
      ...Object.entries(storage).map(([key, value]) => `try { localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)}) } catch {}`),
    ].join("\n"),
  });
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
  /* Up once the areas' bar stands. */
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await run(`!!document.querySelector(".phone-areas")`).catch(() => false)) break;
    await sleep(100);
  }

  const close = async () => {
    socket.close();
    browser.kill();
    await server.close();
    await sleep(200);
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* a throwaway either way */ }
  };
  return { run, send, errors, close, sleep };
}
