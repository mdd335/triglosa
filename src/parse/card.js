/* Reading a card's notes back. */

const unfenced = (raw) => String(raw || "")
  .replace(/^\s*```[a-z]*\s*$/gim, "")
  .replace(/\r/g, "");

/* The notes, one sentence each, under their heading or without one. An
   example a model writes after them although none was asked for — under a
   heading of its own — is taken off. "NONE", or a label alone, is no note;
   the angle brackets of the answer's shape around a note are taken off. */
export function parseCardNotes(raw) {
  const lines = unfenced(raw).split("\n")
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").replace(/\*\*/g, "").trim())
    .filter((line) => line && !/^-{3,}$/.test(line));
  const notes = [];
  let part = "notes";
  for (const line of lines) {
    const heading = line.match(/^(NOTES?|EXAMPLES?)\s*:\s*(.*)$/i);
    const text = (heading ? heading[2].trim() : line).replace(/^<\s*([^<>]*?)\s*>$/, "$1");
    if (heading) part = /^N/i.test(heading[1]) ? "notes" : "examples";
    if (part !== "notes" || !text || /^\W*none\W*$/i.test(text)) continue;
    if (/\p{L}{2}/u.test(text) && !/:$/.test(text)) notes.push(text);
  }
  return { notes };
}
