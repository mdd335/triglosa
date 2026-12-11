import test from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("the Store package declares the startup task the app turns on, under the id the app asks for", () => {
  const manifest = read("scripts/windows/store-package.ps1");
  const login = read("src-tauri/src/login.rs");
  const asked = login.match(/const TASK: &str = "([^"]+)"/)[1];
  assert.match(manifest, new RegExp(`<uap5:StartupTask TaskId="${asked}" Enabled="false"`));
  assert.match(manifest, /Category="windows\.startupTask" Executable="Triglosa\.exe"/);
  assert.match(manifest, /xmlns:uap5="http:\/\/schemas\.microsoft\.com\/appx\/manifest\/uap\/windows10\/5"/);
});
