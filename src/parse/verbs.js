/* Verb forms: reading them out of the model's answers, and choosing which
   ones to show.

   Two model calls sit around this. The first only finds forms, the second
   annotates them. The choice in between happens here, without a further
   call: it is on the critical path of the whole run, and a language pack
   answers it for free. Where a pack has no verb model, the forms are
   ranked by what every pack carries (`plainDifficulty`). */

import { cleanLine, containsWord, orderByTextPosition, stripDiacritics, stripQuotes, wordIndexOf } from "../text.js";
import { formInText } from "../match/positions.js";
import { bareInfinitive, languagePack, wordSet } from "../languages/index.js";
import { isFunctionWord } from "../vocabulary.js";

export const MAX_VERBS = 3;
/* How many forms the annotation is shown to choose its three from. A long
   text holds more; where a pack can rank them, the hardest go in. */
export const VERB_CANDIDATES = 10;

/* Step one: the bare list of forms the model found. */
export function parseVerbForms(raw, text, code) {
  const verbs = languagePack(code).verbs;
  const found = String(raw || "")
    .split(/\r?\n/)
    .map((line) => stripQuotes(cleanLine(line)))
    /* A line with a pipe or over 40 characters is the model explaining
       itself, not a verb form. */
    .filter((s) => s && !s.includes("|") && s.length < 40)
    /* Only forms the text really carries. The model otherwise hands back the
       infinitive instead of the conjugated form (respondió -> responder),
       and what is not in the text cannot be highlighted later.

       Not in one piece, though: a German separable verb and an auxiliary
       standing far from its participle are named correctly and stand apart.
       `formInText` writes those with a plus, which the highlighting already
       reads, and still refuses a form the text does not carry. */
    .map((s) => formInText(text, s))
    /* The m of "I'm" and the s of "Tom's": a clitic, and joined to the next
       form it became a row called "m swamped". */
    .filter((s) => s && !isClitic(text, s));

  /* Both classes, because neither is ever a verb and a pack keeps its
     conjunctions in a list of their own: French "comme" stands there and not
     among the function words. */
  const structural = wordSet(code, "functionWords", "conjunctions");
  const joined = joinAdjacent(found, text, code)
    /* A word standing in a text as a preposition, a conjunction or a pronoun
       is that word, whatever else it could be: "como general de división" is
       "as a major general", and the row said "como | comer | essen | yo |
       presente". Where such a word really is a verb it is a verb of the first
       weeks — comer, ser, ir — whose row is left out from B1 up anyway, so
       the rule costs almost nothing and takes the whole class of them out. */
    .filter((form) => !structural.has(stripDiacritics(form).toLowerCase()));

  /* Forms of "to be" carry no information worth a row. Only dropped where a
     pack knows which ones they are, and only while something else remains —
     a sentence made of nothing but copulas still gets its table. */
  const withoutCopula = verbs?.isCopula ? joined.filter((f) => !verbs.isCopula(f)) : joined;
  /* The same for an auxiliary standing alone, where the pack lists it: "hat |
     haben | have" took a row of three while "erhoben werden" was there. */
  const auxiliaries = wordSet(code, "auxiliaries");
  const meaningful = withoutCopula.filter((f) => !auxiliaries.has(stripDiacritics(f).toLowerCase()));
  const kept = meaningful.length ? meaningful : withoutCopula.length ? withoutCopula : joined;
  return orderByTextPosition(kept, text, "");
}

/* How many words of a form carry meaning, auxiliaries and function words
   aside. One verb form carries exactly one: "avons pris", "se indique",
   "will appeal" — and "encher linguiça" or "кот наплакал", which the local
   model took for verb forms, carry two. */
export function meaningWordCount(form, code) {
  const auxiliaries = wordSet(code, "auxiliaries");
  return String(form || "").split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((word) => word && !isFunctionWord(word, [code]) && !auxiliaries.has(stripDiacritics(word).toLowerCase()))
    .length;
}

function isClitic(text, form) {
  if (form.replace(/[^\p{L}]/gu, "").length > 1) return false;
  const at = wordIndexOf(text, form);
  return at > 0 && /['’]/.test(text.charAt(at - 1));
}

/* Forms that stand side by side in the text are one form — where one of them
   is an auxiliary.

   The prompt asks for a compound tense on one line and the cloud model hands
   back "ha" and "aprobado" as two — after which the table explained "ha |
   haber | haben" and the participle carrying the meaning was never chosen.
   Nothing but whitespace between two found forms makes them one: an
   auxiliary with its participle, a modal with its infinitive. A comma or a
   word between them is a boundary, and three words are as far as it goes.

   The auxiliary is what makes the two one, and without that condition any two
   verbs standing next to each other were welded together: "Retry hover" out
   of an English heading arrived as one form and was annotated "to retry
   hover", a verb of no language. Two full verbs side by side are two verbs,
   and the pack knows which words are auxiliaries. */
const MAX_JOINED_WORDS = 3;

/* Each form at its own place in the text first: the model lists "habría |
   habría | preparado | ido" for "no habría preparado … me habría ido", and
   read in its order the participles came after the second auxiliary and
   were never joined. A form the text holds twice takes its next free
   place. */
function placed(forms, text) {
  const taken = new Set();
  return forms.map((form, i) => {
    let start = -1;
    for (let from = 0; !form.includes("+");) {
      const at = wordIndexOf(text.slice(from), form);
      if (at === -1) break;
      if (!taken.has(from + at)) {
        start = from + at;
        break;
      }
      from += at + form.length;
    }
    if (start !== -1) taken.add(start);
    return { form, start, i };
  }).sort((a, b) => (a.start === -1) - (b.start === -1) || a.start - b.start || a.i - b.i);
}

function joinAdjacent(forms, text, code) {
  const auxiliaries = wordSet(code, "auxiliaries");
  /* An elided pronoun or negation is part of its word: "s'était", "n'avait". */
  const isAuxiliary = (form) => String(form || "")
    .split(/\s+/)
    .some((word) => auxiliaries.has(stripDiacritics(word.split(/['’]/).pop()).toLowerCase()));
  const out = [];
  let last = null;
  for (const { form, start } of placed(forms, text)) {
    if (start === -1) {
      out.push(form);
      last = null;
      continue;
    }
    const words = (s) => s.split(/\s+/).length;
    if (last && !/\S/.test(text.slice(last.end, start))
        && words(last.form) + words(form) <= MAX_JOINED_WORDS
        && (isAuxiliary(last.form) || isAuxiliary(form))) {
      last.form = text.slice(last.start, start + form.length);
      last.end = start + form.length;
      out[out.length - 1] = last.form;
    } else {
      last = { form, start, end: start + form.length };
      out.push(form);
    }
  }
  return out;
}

/* Step two: the annotated table. form | infinitive | meaning | person |
   tense. A line whose second field is not a base form is dropped: the
   conjugation link and the Anki entry are built from it, and the model
   writes things like "ser (implícito)" or a bare dash when it falls out of
   role.

   Three packs name their own infinitives; the other five have no such rule,
   and for Arabic there is nothing to write - its dictionaries list the third
   person of the perfect, not an infinitive. What all eight do carry is their
   function words, and a preposition is never a verb in any of them. Measured
   on the eight-language corpus that is exactly one row: "على" arrived as the
   base form of an Arabic verb and was drawn. */
export function parseVerbTable(raw, code, max = MAX_VERBS) {
  const verbs = languagePack(code).verbs;
  const out = [];
  for (const line of String(raw || "").split(/\r?\n/)) {
    const L = cleanLine(line);
    if (!L) continue;
    const parts = L.split("|");
    if (parts.length < 2) continue;
    const form = parts[0].trim();
    const infinitive = parts[1].trim();
    if (!form || !infinitive) continue;
    /* "m | m" for the m of "I'm": a clitic with nothing to say about it. */
    if (!(parts[2] || "").trim() || form.replace(/[^\p{L}]/gu, "").length < 2) continue;
    if (isFunctionWord(infinitive, [code])) continue;
    if (verbs?.isInfinitive && !verbs.isInfinitive(infinitive)) continue;
    out.push({
      form,
      infinitive,
      meaning: (parts[2] || "").trim(),
      ...grammarOf(parts[3], parts[4], code),
    });
    if (out.length >= max) break;
  }
  return out;
}

/* The person as the pack names it, or nothing. The local model writes the
   subject into the field — "El Gobierno", "los requisitos de acceso" — and a
   noun where a person belongs is worse than a gap. One of a label's slashed
   parts stands for the whole label: "elle" is "il/elle/on". Where a pack
   names no persons, whatever came back stays. */
const FORM_PERSONS = ["infinitive", "gerund", "participle", "impersonal"];

export function knownPerson(field, code) {
  const person = String(field || "").trim();
  const labels = languagePack(code).grammar?.persons;
  if (!person || !labels) return person;
  const fold = (s) => stripDiacritics(s).toLowerCase();
  const exact = labels.concat(FORM_PERSONS).find((label) => fold(label) === fold(person));
  if (exact) return exact;
  return labels.find((label) => fold(label).split("/").includes(fold(person))) || "";
}

/* The two grammar fields as they are shown, side by side.

   A form with no person says so twice over: asked for the person of an
   infinitive, both models answer "infinitive", and the row then read
   "infinitive · infinitive" — or, where the tense came back in the language of
   the text as it should, "infinitive · infinitivo", which reads like two
   different findings. The four form names are not persons at all; they stand
   in that field only because the question offers them for a form that has no
   person. So where the tense says what the form is, the person field goes.
   And where the tense is one of the forms the pack lists as carrying no
   person, whatever person came with it goes too: "él/ella/usted ·
   participio" for a participle standing as an adjective. */
export function grammarOf(personField, tenseField, code) {
  const person = knownPerson(personField, code);
  const tense = String(tenseField || "").trim();
  const noPerson = FORM_PERSONS.some((label) => fold(label) === fold(person)) || isNonFinite(tense, code);
  return { person: tense && (noPerson || fold(person) === fold(tense)) ? "" : person, tense };
}

const fold = (s) => stripDiacritics(String(s || "")).toLowerCase().trim();

/* Is this tense one of the forms the language's pack lists as carrying no
   person: its infinitive, participles, gerund? */
export function isNonFinite(tense, code) {
  const names = languagePack(code).grammar?.nonFinite || [];
  return !!tense && names.some((name) => fold(name) === fold(tense));
}

/* One verb, one row. A form the text splits — "hat sich … geeinigt" — can
   come back as two rows with the same base form, and the reader then read the
   same verb twice. Where both halves stand in one sentence in that order they
   become one form written with a plus, the notation the marking reads;
   otherwise the second is the same verb somewhere else and goes.

   Halves only where one of them carries no person: two forms that both do
   are two verbs of their own. "hayas … habrás", both "haber · tú", were
   written as one row "hayas + habrás" (author 2026-11-25). */
export function mergeSameVerb(rows, text, code) {
  const out = [];
  for (const row of rows || []) {
    const same = out.find((kept) => kept.infinitive === row.infinitive);
    if (!same) {
      out.push({ ...row });
      continue;
    }
    const finite = (verb) => !!verb.person && !isNonFinite(verb.tense, code);
    if (finite(same) && finite(row)) continue;
    const joined = formInText(text, `${same.form.replace(/\s*\+\s*/g, " ")} ${row.form.replace(/\s*\+\s*/g, " ")}`);
    if (joined.includes("+")) {
      same.form = joined;
      same.person = same.person || row.person;
    }
  }
  return out;
}

/* How hard a form is where its pack cannot say: the length of its longest
   word that is none of the pack's function words, auxiliaries or verbs of
   the first weeks — nothing where it holds no other. A rare verb tends to
   be a long one, and the three lists are what every pack carries. Taking
   the first forms of a long text instead left the annotation "to get",
   "come" and "to make" to choose from, with "had burned" and "hurried"
   further down (run forty-three). */
function plainDifficulty(form, code) {
  const plain = wordSet(code, "functionWords", "auxiliaries", "basicVerbs");
  return String(form || "")
    .split(/[\s+]+/)
    .map((word) => stripDiacritics(word).toLowerCase())
    .filter((word) => word && !plain.has(word))
    .reduce((longest, word) => Math.max(longest, [...word].length), 0);
}

/* Pick the hardest forms and put them back into the order of the text. A tie
   is decided by position, so the earlier one comes first. */
export function selectVerbForms(forms, count, code) {
  const difficulty = languagePack(code).verbs?.difficulty || ((form) => plainDifficulty(form, code));
  /* A form the text holds twice is one candidate. */
  const list = (forms || []).filter((form, i, all) => all.indexOf(form) === i);
  return list
    .map((form, i) => ({ form, i, score: difficulty(form) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, count)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.form);
}

/* Drop words that coincide with, or sit inside, a verb form already found.
   The prompt forbids verbs already, but verb detection occasionally takes an
   adjective for a verb — then the same spot in the text would stand in both
   lists, and the verb colour would win the highlighting. */
export function withoutVerbs(words, verbs, code = "") {
  const auxiliaries = wordSet(code, "auxiliaries");
  const compound = (form) => form.includes(" ") && form.split(/\s+/).some((word) => auxiliaries.has(word.split(/['’]/).pop()));
  const forms = (verbs || [])
    .map((v) => stripDiacritics(String(v.form || "")).toLowerCase().trim())
    .filter(Boolean);
  if (!forms.length) return words || [];
  return (words || []).filter((w) => {
    /* The spot, where there is one: the model shortens "subsanar" to
       "subsana", which the text does not hold, and the spot found for it is
       the verb itself. */
    const t = stripDiacritics(String(w.spot || w.text || "")).toLowerCase().trim();
    if (!t) return false;
    const single = !t.includes(" ");
    return !forms.some((f) => {
      if (f === t) return true;
      /* A compound tense and nothing but its pronouns in front: "me habría
         ido" against "habría ido" is the verb, hard by its form alone, and
         belongs in its table (author 2026-11-25). A pack's function words
         leave out the object pronouns of two letters — me, te, mi, ti —
         which stand alike in several languages. Only in front and only of
         a compound form: a particle after a verb ("bailing on") or a word
         around a single one ("dar uma de", "ci becchiamo") makes an
         expression, which stays a term. */
      if (!single && code && compound(f) && t.endsWith(` ${f}`)
          && t.slice(0, -f.length).trim().split(/\s+/)
            .every((word) => isFunctionWord(word, [code]) || [...word.replace(/[^\p{L}]/gu, "")].length <= 2)) return true;
      /* A single word sitting inside a multipart verb form: "exigido"
         against "habia exigido" — same word, so it goes.
         A multipart expression STAYS, even when a verb form occurs in it:
         "tiramos la toalla" is a different entry from the verb "tiramos".
         Dropped here, it would take exactly the kind of entry with it that
         is worth the most. The verb colour then wins the highlighting, but
         the row in the table stays. */
      return single && containsWord(f, t);
    });
  });
}

/* The verbs of the first weeks — be, have, go — are left out of the table for
   a reader from B1 up and in the reader's own language, whatever the model
   chose. Decided here rather than asked for: it is a list, and a list does
   not have to be trusted to follow an instruction. Below B1 they stay, because
   there they are still what is being learned. */
/* No row for an infinitive standing alone. The verb section teaches person
   and tense, and an infinitive has neither: its row only repeats the base
   form every other row already shows, and a hard verb in it belongs to the
   terms. A compound form built with one keeps its own tense and stays. The
   infinitive is the first of the pack's forms without a person; where the
   tense is missing, the person field saying "infinitive" decides
   (author 2026-12-01). */
export function withoutInfinitives(verbs, code) {
  const name = languagePack(code).grammar?.nonFinite?.[0];
  return verbs.filter((verb) => verb.tense
    ? !name || fold(verb.tense) !== fold(name)
    : fold(verb.person) !== "infinitive");
}

export function withoutBasicVerbs(verbs, code, { level, own } = {}) {
  if (!own && /^A/i.test(level || "B1")) return verbs;
  const basic = wordSet(code, "basicVerbs");
  if (!basic.size) return verbs;
  return verbs.filter((verb) => !basic.has(basicKey(verb, code)));
}

function basicKey(verb, code) {
  return stripDiacritics(bareInfinitive(code, verb.infinitive)).toLowerCase();
}

/* Which verb rows a reader past A2 still gets: a form at most one level
   below theirs. A form's level is the level its tense is first taught at
   (the pack's `tenseLevels`), one higher where the form is irregular and the
   verb no basic one: *verdross* is a B1 tense a C1 reader still trips over,
   *ging* is not. A row whose tense the pack does not know goes: it is most
   often no verb form at all (a noun, a bare infinitive with its tense left
   empty). A1 and A2 readers get every row. */
const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
const GRACE = 1;

function levelIndex(level) {
  return LEVELS.indexOf(String(level || "").toUpperCase());
}

export function formLevel(verb, code) {
  const levels = languagePack(code).grammar?.tenseLevels;
  if (!levels || !verb.tense) return -1;
  const name = Object.keys(levels).find((tense) => fold(tense) === fold(verb.tense));
  if (!name) return -1;
  const basic = wordSet(code, "basicVerbs").has(basicKey(verb, code));
  return LEVELS.indexOf(levels[name]) + (!basic && isIrregular(verb, code) ? 1 : 0);
}

export function withinLevel(verbs, code, { level, grace = GRACE } = {}) {
  const reader = levelIndex(level);
  if (reader < 2) return verbs;
  return verbs.filter((verb) => {
    const at = formLevel(verb, code);
    return at >= 0 && at + grace >= reader;
  });
}

/* The hardest first, by the level of their form; the model's order where
   two are alike or the reader is below B1. */
export function byFormLevel(verbs, code, level) {
  if (levelIndex(level) < 2) return verbs;
  return verbs.map((verb, i) => ({ verb, i, at: formLevel(verb, code) }))
    .sort((a, b) => b.at - a.at || a.i - b.i)
    .map((x) => x.verb);
}

/* Whether no word of the form carries the stem of its base form: the base
   form less up to four letters of ending, three letters at least, within
   the word's first four letters (a prefix such as ge- in front). A particle
   the form carries apart is taken off the base form first (*stellte … vor*,
   vorstellen), and so is a pronoun elided onto it (*s'excuser*). */
export function isIrregular(verb, code) {
  if (languagePack(code).grammar?.stemmed === false) return false;
  const words = fold(verb.form).split(/[\s+]+/).filter(Boolean);
  let base = fold(bareInfinitive(code, verb.infinitive)).split(/[\s'’]+/).sort((a, b) => b.length - a.length)[0] || "";
  const particle = words.find((word) => word.length >= 2 && base.length > word.length + 2 && base.startsWith(word));
  if (particle) base = base.slice(particle.length);
  const stems = [base];
  for (let cut = 1; cut <= 4 && base.length - cut >= 3; cut++) stems.push(base.slice(0, base.length - cut));
  /* A prefix the form leaves off (*kündigte*, ankündigen): the base form
     less up to four letters in front, its stem four letters at least. */
  const inner = [];
  for (let lead = 2; lead <= 4 && base.length - lead >= 6; lead++) {
    const tail = base.slice(lead);
    for (let cut = 2; cut <= 4 && tail.length - cut >= 4; cut++) inner.push(tail.slice(0, tail.length - cut));
  }
  if (words.some((word) => inner.some((stem) => word.includes(stem)))) return false;
  return !words.some((word) => stems.some((stem) => {
    const at = word.indexOf(stem);
    return (at >= 0 && at <= 3)
      /* A prefix that opens the word and a stem whose end stands later in
         it: *fertiggestellt*, fertigstellen. */
      || (stem.length >= 7 && word.startsWith(stem.slice(0, 3)) && word.includes(stem.slice(-4)));
  }));
}
