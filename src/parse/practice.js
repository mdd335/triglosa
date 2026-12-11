/* Reading back the answers behind the reviews in sentences
   (prompts/practice.js). Each reader is forgiving about what a model writes
   around a field — markdown, quotation marks, a label in another case — and
   strict about what the window builds on: a sentence and its translation,
   and a line for every word. */

/* Quotation marks taken off only where they wrap the whole field: a note
   that opens on a quoted word keeps it. */
const QUOTES = /["„“”«»‚‘’'‹›]/;
const INNER = /["„“”«»]/;
const unwrap = (value) => {
  const said = String(value || "").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();
  const inner = said.slice(1, -1);
  return said.length > 2 && QUOTES.test(said[0]) && QUOTES.test(said[said.length - 1]) && !INNER.test(inner)
    ? inner.trim()
    : said;
};

const linesOf = (raw) => String(raw || "")
  .replace(/```[a-z]*\n?/gi, "")
  .split(/\n+/)
  .map((line) => line.replace(/^\s*(?:[-*•]\s+)/, "").trim())
  .filter(Boolean);

/* A label, numbered or not: "SENTENCE:", "**Sentence 2:**". Up to the
   label's own colon only: a letter of any script ends what may stand
   around it, so "Анна сказала: …" keeps its first words. */
const LABELED = (name) => new RegExp(`^[^\\p{L}\\p{N}]*${name}(?:\\s*\\d+)?[^\\p{L}\\p{N}:：]*[:：]\\s*(.+)$`, "iu");

/* A story's blocks, in its order: `[{ sentence, translation, words: [{
   index, form, counterpart }] }]`, `index` counting the given words from 0.
   A block without its sentence or its translation, or with the two alike,
   is left out. A word line names its word, "WORD buscar: buscaban =
   suchten" (run 160), and goes to the given word of that name (`names`, in
   the order given); one naming no form — "WORD buscar: suchen", "WORD
   llave = den Schlüssel", the local model's ways (runs 119, 160) — has its
   form found in the sentence by the word's shape. A line numbered instead
   goes by its number. */
export function parsePracticeStory(raw, count, names = []) {
  const plainName = (value) => unwrap(value).toLowerCase();
  const known = names.map(plainName);
  /* The given word a line names: by its name, or the one name that holds
     the other whole, word by word — "scala" for "la scala", "la scala" for
     "scala" — or none. */
  const whole = (outer, inner) => (` ${outer} `).includes(` ${inner} `);
  const nameIndex = (value) => {
    const name = plainName(value);
    const exact = known.indexOf(name);
    if (exact >= 0 || !name) return exact;
    const near = known.flatMap((one, index) => (whole(one, name) || whole(name, one) ? [index] : []));
    return near.length === 1 ? near[0] : -1;
  };
  const blocks = [];
  let block = null;
  for (const line of linesOf(raw)) {
    const said = line.match(LABELED("SENTENCE"));
    if (said) {
      block = { sentence: unwrap(said[1]), translation: "", words: [] };
      blocks.push(block);
      continue;
    }
    if (!block) continue;
    const translated = line.match(LABELED("TRANSLATION"));
    if (translated && !block.translation) {
      block.translation = unwrap(translated[1]);
      continue;
    }
    const word = line.match(/^\W*(?:WORD\s*)?(\d+)\s*[.:)]\s*(.+?)\s*(?:=|→|->|—|–)\s*(.+)$/i);
    if (!word) {
      const named = line.match(/^\W*WORD\s+(.+?)\s*(?:[:：]|=|→|->)\s*(.+)$/i);
      const index = named ? nameIndex(named[1]) : -1;
      if (index < 0 || index >= count || block.words.some((one) => one.index === index)) continue;
      const parts = named[2].split(/\s*(?:=|→|->)\s*/);
      const [form, counterpart] = parts.length > 1 ? parts : [names[index], parts[0]];
      block.words.push({ index, form: unwrap(form), counterpart: unwrap(counterpart) });
      continue;
    }
    const index = Number(word[1]) - 1;
    if (index < 0 || index >= count || block.words.some((one) => one.index === index)) continue;
    block.words.push({ index, form: unwrap(word[2]), counterpart: unwrap(word[3]) });
  }
  return blocks.filter((one) => one.sentence && one.translation && one.sentence.toLowerCase() !== one.translation.toLowerCase());
}

/* NEAR — a meaning close but not quite it — weighs as a wrong form does. */
const VERDICTS = { RIGHT: "right", FORM: "form", NEAR: "form", MISSING: "missing" };

/* `{ verdicts, note }`: for each practised word "right", "form" (or
   near), "missing" or "" where no line said, and the one note or "". */
export function parsePracticeGrade(raw, count) {
  const verdicts = Array(count).fill("");
  for (const line of linesOf(raw)) {
    const one = line.match(/^\W*(\d+)\W+(RIGHT|FORM|NEAR|MISSING)\b/i);
    if (!one) continue;
    const at = Number(one[1]) - 1;
    if (at >= 0 && at < count && !verdicts[at]) verdicts[at] = VERDICTS[one[2].toUpperCase()];
  }
  return { verdicts };
}

/* The feedback on a reader's version (practiceFeedbackPrompt): its lines,
   three at most, each a point, with what a model wraps them in — a
   bullet, a number, markdown, quotation marks round the whole line —
   taken off. A heading of its own ("Feedback:") goes. Nothing, an empty
   list. */
export function parsePracticeFeedback(raw) {
  return linesOf(raw)
    .map((line) => unwrap(line.replace(/^\s*(?:\d+[.)]|#{1,6})\s+/, "").replace(/\*\*|__/g, "")
      .replace(/(^|[\s("„“«])\*(\S(?:[^*]*?\S)?)\*(?=[\s).,;:!?"“”»]|$)/g, "$1$2")))
    /* An arrow typed as two characters is drawn as one (author
       2026-12-01). */
    .map((line) => line.replace(/\s*(?:-+>|=>|–>|—>|\$?\\(?:to|rightarrow)\$?)\s*/g, " → "))
    .filter((line) => line && !/^\W*feedback\W*$/i.test(line))
    .slice(0, 3);
}
