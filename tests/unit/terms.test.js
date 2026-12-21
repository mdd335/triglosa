import test from "node:test";
import assert from "node:assert";
import { readFile, readdir } from "node:fs/promises";
import { INTERFACE_LANGUAGES } from "../../src/ui/labels.js";

const root = new URL("../../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

/* The "Never" table of src/ui/labels/TERMS.md: language, pattern, instead. */
async function never() {
  const terms = await read("src/ui/labels/TERMS.md");
  const table = terms.slice(terms.indexOf("## Never"));
  return [...table.matchAll(/^\| (\w\w) \| `(.+?)` \| (.+?) \|$/gm)].map(([, language, pattern, instead]) => ({
    language,
    pattern: new RegExp(`(?<![\\p{L}\\p{N}_])(?:${pattern.replaceAll("\\|", "|")})(?![\\p{L}\\p{N}_])`, "giu"),
    instead,
  }));
}

/* What a reader of one language reads: its labels and its iPhone strings, comments left out. */
async function readerText(language) {
  const parts = [await read(`src/ui/labels/${language}.js`)];
  for (const folder of await readdir(new URL("src-tauri/ios/", root), { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    const lproj = `src-tauri/ios/${folder.name}/${language}.lproj/`;
    for (const strings of await readdir(new URL(lproj, root)).catch(() => [])) {
      /* A strings file's keys are English: only its values are read. */
      const values = [...(await read(lproj + strings)).matchAll(/=\s*"((?:[^"\\]|\\.)*)"/g)];
      parts.push(values.map(([, value]) => value).join("\n"));
    }
  }
  return parts.join("\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

test("the list of words never used names only interface languages", async () => {
  const rows = await never();
  assert.ok(rows.length > 10);
  for (const { language } of rows) assert.ok(INTERFACE_LANGUAGES.includes(language), language);
});

test("no interface language uses a word the list of terms rules out", async () => {
  const rows = await never();
  for (const language of INTERFACE_LANGUAGES) {
    const text = await readerText(language);
    for (const row of rows.filter((one) => one.language === language)) {
      const found = [...new Set([...text.matchAll(row.pattern)].map(([word]) => word))];
      assert.deepStrictEqual(found, [], `${language}: ${found.join(", ")} — use ${row.instead} (src/ui/labels/TERMS.md)`);
    }
  }
});

/* The rows on how the reader is addressed go by the shape of a sentence,
   not by words met once, so each is held against sentences nobody wrote
   here: what it must catch, and its neighbors it must leave alone. */
const ADDRESSED = {
  de: { caught: ["Bitte wählen Sie ein Modell."], left: ["Bitte wähle ein Modell.", "Wörter: so lernen sie mehr."] },
  fr: { caught: ["Si tu es connecté", "Tu t’es trompé", "tu n’étais pas encore prête", "Veuillez choisir", "Ouvrez les réglages", "votre texte"],
    left: ["tu es en train d’apprendre", "assez de mémoire", "chez ton fournisseur"] },
  it: { caught: ["Se sei connesso", "Ti sei dimenticata", "non eri ancora pronto", "Scelga un modello"], left: ["Scegli un modello", "stai imparando", "circa sei mesi"] },
  es: { caught: ["Cuando estés conectado", "no estabas muy segura", "Seleccione un modelo"], left: ["estás aprendiendo", "Elige un modelo"] },
  pt: { caught: ["Se você estiver conectado", "você não estava bem seguro", "você já está pronta", "o teu texto", "Se estiveres ligado"], left: ["você está aprendendo", "é você que o envia", "você é uma"] },
  ru: { caught: ["ты должен выбрать", "если ты уже выбрал", "ты не уверен", "Выберите модель", "Откройте настройки", "ваши тексты"],
    left: ["которые ты учишь", "Выбери модель", "на сайте провайдера"] },
};

test("the reader is addressed as du and never given a gender: the list's shapes catch what they should", async () => {
  const rows = await never();
  for (const [language, { caught, left }] of Object.entries(ADDRESSED)) {
    const hit = (sentence) => rows.some((row) => row.language === language && sentence.match(row.pattern));
    for (const sentence of caught) assert.ok(hit(sentence), `${language}: let through: ${sentence}`);
    for (const sentence of left) assert.ok(!hit(sentence), `${language}: wrongly caught: ${sentence}`);
  }
});

test("an apostrophe in what a reader reads is the typographic one, in every language", async () => {
  /* Two kinds side by side on one screen ("Didn't know" under "didn’t")
     are seen at once; one kind everywhere. */
  for (const language of INTERFACE_LANGUAGES) {
    const found = [...new Set([...(await readerText(language)).matchAll(/\p{L}'\p{L}/gu)].map(([one]) => one))];
    assert.deepStrictEqual(found, [], `${language}: write ’, not '`);
  }
});
