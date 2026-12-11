/* The text a reader copies into a problem report.

   In English whatever the interface language: it is read by whoever answers
   the report. It says what the installation is — version, system, languages,
   which engines — and what went wrong lately, and nothing else: not the key,
   not the address's path, not a word of what was read. The reader sees the
   whole of it before pasting it anywhere. */

/* What the shell and the service say may carry the address that was asked,
   path and all; the report names the host and nothing after it. */
const withoutPaths = (detail) => String(detail).replace(/\bhttps?:\/\/[^\s/?#)]+[^\s)]*/gi, (url) => url.match(/^https?:\/\/[^\s/?#)]+/i)[0]);

/* One failure of the reading window, as the diagnostics keep it. */
export function faultLine(fault, when = new Date()) {
  const parts = [when.toISOString(), fault?.kind || "unknown", fault?.status || "", withoutPaths(fault?.detail || "")];
  return parts.filter((part) => part !== "").join(" ").slice(0, 300);
}

function hostOf(endpoint) {
  try {
    return new URL(endpoint).host;
  } catch {
    return endpoint ? "(not an address)" : "";
  }
}

export function diagnosticsText({ version, report, settings, keySet, permission, system }) {
  const levels = settings.levels || {};
  const languages = (settings.languages || [])
    .map((code, index) => (index && levels[code] ? `${code} (${levels[code]})` : code))
    .join(", ");
  const host = hostOf(settings.endpoint);
  const model = host
    ? [host, settings.model || "(first the endpoint offers)", keySet ? "key set" : "no key"].join(", ")
    : "none";
  const lines = [
    `Triglosa ${version || "(outside the app)"}`,
    `System: ${report?.system || system} (${report?.arch || "?"})`,
    `Languages: ${languages}`,
    `Translator: ${settings.translator || "model"}`,
    `AI model: ${model}`,
  ];
  if (system === "mac") {
    lines.push(`Accessibility: ${permission ? "granted" : "not granted"}, direct selection ${settings.directSelection === false ? "off" : "on"}`);
  }
  const faults = report?.faults || [];
  lines.push(`Recent failures: ${faults.length ? "" : "none"}`);
  for (const fault of faults) lines.push(`  ${fault}`);
  /* The app's last steps, as the shell noted them (journal.rs): started,
     the window asked for and shown, a shortcut — no text. */
  const journal = report?.journal || [];
  if (journal.length) {
    lines.push("Recent steps:");
    for (const step of journal) lines.push(`  ${step}`);
  }
  return lines.join("\n");
}
