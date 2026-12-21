/* String primitives shared by parsing, matching and rendering.
   Pure functions only: no DOM, no settings, no I/O. */

/* Letters, digits and combining marks of any script, so that a word holds
   together whatever it is written in: "fármaco" is one word and not three,
   and so are ходатайства and الصيانة.

   Naming the Latin ranges outright would make every Cyrillic and Arabic
   character a separator. Word boundaries are what the whole of matching
   rests on, so under those two scripts nothing could be found at all except
   by accident. */
export function isWordChar(ch) {
  return !!ch && /[\p{L}\p{N}\p{M}]/u.test(ch);
}

/* Drops what a script treats as decoration, so two spellings of one word
   compare equal. Note that verb analysis deliberately does NOT use this:
   "hablo" and "habló" are different tenses.

   Decomposing everything and dropping every combining mark is right for
   Latin and wrong elsewhere: й comes apart into и plus a breve and loses the
   breve, so мой compares equal to мои — two different words. The mark is
   only dropped where a Latin letter carries it.

   What each script needs instead:

     Cyrillic  ё and е are written interchangeably in running text, so those
               fold; и and й are two letters and do not
     Arabic    the vowel marks are optional in writing, so a model may answer
               with them where the text has none. The alef variants and the
               alef maqsura are interchanged as freely, and the tatweel is
               a stretch mark carrying no sound at all */
const ARABIC_MARKS = /[\u064b-\u0652\u0670\u0640]/g;

export function stripDiacritics(s) {
  const x = String(s || "");
  if (!x.normalize) return x;
  return x
    .normalize("NFD")
    .replace(/([A-Za-z\u00c0-\u024f])[\u0300-\u036f]+/g, "$1")
    .normalize("NFC")
    .replace(/[ёЁ]/g, (c) => (c === "ё" ? "е" : "Е"))
    .replace(ARABIC_MARKS, "")
    .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627")
    .replace(/\u0649/g, "\u064a");
}

/* The scripts written without a space between words: Chinese, Japanese,
   Thai, Lao, Khmer, Burmese. A run of letters in one of them is a clause,
   not a word, and it is cut into words by the platform's own segmentation —
   the dictionary it carries for these scripts, the same on every system.
   A property of the script, not of a language: no word of any language is
   named here. Text holding none of these letters never reaches the
   segmentation, so everything written with spaces is cut exactly as it is
   without it. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

export function isUnspaced(s) {
  return UNSPACED.test(String(s || ""));
}

let segmenter;
function wordSegmenter() {
  if (segmenter === undefined) {
    segmenter = typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter("und", { granularity: "word" })
      : null;
  }
  return segmenter;
}

/* A run of letters cut into its words, as tokens placed at `offset`. */
function segmented(run, offset) {
  const words = wordSegmenter();
  if (!words || !UNSPACED.test(run)) return [{ text: run, start: offset, end: offset + run.length, isWord: true }];
  return [...words.segment(run)].map(({ segment, index }) => ({
    text: segment,
    start: offset + index,
    end: offset + index + segment.length,
    isWord: true,
  }));
}

/* Invisible marks that stand inside a word without parting it: the soft
   hyphen a model may write into a long word, the joiners some scripts need,
   the word joiner. Between two letters they belong to the word; the
   zero-width space is a space and parts it. */
const JOINING = /^(?:\u00AD|\u200C|\u200D|\u2060|\uFEFF)$/;

/* Splits text into alternating word and non-word runs covering it
   completely, so the pieces can be reassembled without loss. In a script
   without spaces two words may follow each other with nothing between. */
export function toTokens(text) {
  const s = String(text || "");
  const out = [];
  const unspaced = UNSPACED.test(s);
  let i = 0;
  while (i < s.length) {
    const isWord = isWordChar(s.charAt(i));
    let j = i;
    for (;;) {
      while (j < s.length && isWordChar(s.charAt(j)) === isWord) j++;
      if (!isWord) break;
      let k = j;
      while (k < s.length && JOINING.test(s.charAt(k))) k++;
      if (k === j || !isWordChar(s.charAt(k))) break;
      j = k;
    }
    if (isWord && unspaced) out.push(...segmented(s.slice(i, j), i));
    else out.push({ text: s.slice(i, j), start: i, end: j, isWord });
    i = j;
  }
  return out;
}

/* A word as the words it is: itself, unless it is a run of a script
   without spaces. */
export function unspacedWords(word) {
  if (!UNSPACED.test(word)) return [word];
  return toTokens(word).filter((token) => token.isWord).map((token) => token.text);
}

/* Where the words of a script without spaces meet, per text, kept for the
   few texts a reading asks about over and over. */
const seams = new Map();
const SEAMS_KEPT = 16;

/* Is text[i] the first letter of a word whose last letter is text[i - 1]?
   Only ever where a script without spaces is on either side; two letters of
   any other script are one word. */
export function segmentBreak(text, i) {
  const s = String(text || "");
  const before = s.charAt(i - 1);
  const after = s.charAt(i);
  if (!isWordChar(before) || !isWordChar(after)) return false;
  if (!UNSPACED.test(before) && !UNSPACED.test(after)) return false;
  let starts = seams.get(s);
  if (!starts) {
    starts = new Set(toTokens(s).map((token) => token.start));
    if (seams.size >= SEAMS_KEPT) seams.delete(seams.keys().next().value);
    seams.set(s, starts);
  }
  return starts.has(i);
}

/* Can a word that starts at text[i] stand there as a word of its own — is
   what stands before it no letter, or the end of another word? And can one
   that ends before text[i]? Only the letter outside is asked about: a
   caller finding a folded needle in a folded text holds positions that may
   sit a mark away from the letter the needle starts with. */
export function wordMayStart(text, i) {
  return !isWordChar(text.charAt(i - 1)) || segmentBreak(text, i);
}

export function wordMayEnd(text, i) {
  return !isWordChar(text.charAt(i)) || segmentBreak(text, i);
}

/* A piece of text as the words it holds, for counting. Written with spaces,
   a word is what stands between them, punctuation and all; a piece of a
   script without spaces is cut into its words, what stands between them
   going with the word before it. */
export function wordPieces(s) {
  const out = [];
  for (const chunk of String(s || "").matchAll(/\S+/g)) {
    if (!UNSPACED.test(chunk[0])) {
      out.push(chunk[0]);
      continue;
    }
    let current = "";
    let holdsWord = false;
    for (const token of toTokens(chunk[0])) {
      if (token.isWord && holdsWord) {
        out.push(current);
        current = "";
      }
      current += token.text;
      holdsWord = holdsWord || token.isWord;
    }
    if (current) out.push(current);
  }
  return out;
}

/* First occurrence of needle as a whole word, or -1. Word boundaries
   matter: "ser" must not match inside "conocerse". */
export function wordIndexOf(haystack, needle) {
  if (!haystack || !needle) return -1;
  let i = haystack.indexOf(needle);
  while (i !== -1) {
    const end = i + needle.length;
    const left = !isWordChar(needle.charAt(0)) || wordMayStart(haystack, i);
    const right = !isWordChar(needle.charAt(needle.length - 1)) || wordMayEnd(haystack, end);
    if (left && right) return i;
    i = haystack.indexOf(needle, i + 1);
  }
  return -1;
}

/* Does needle appear as a word of its own? "en" is not in "ensayo". */
export function containsWord(haystack, needle) {
  return wordIndexOf(haystack, needle) !== -1;
}

/* Strips list bullets and numbering the model puts in front of a line. A
   hyphen counts as a bullet only with a space behind it: "-tional" is a
   piece of a word, and read as a bullet it became a synonym. */
export function cleanLine(line) {
  return String(line || "")
    .trim()
    .replace(/^(?:[-*]\s+|•\s*)/, "")
    /* Not where a digit follows the point: "49.3" is a term, not item 49. */
    .replace(/^\d+[.)](?!\d)\s*/, "");
}

/* The markup a model writes round a field instead of the field alone,
   taken off: a closing tag wherever it stands, also one cut short at the
   field's end ("förmlich</transl"), and an opening tag with more of the
   field behind it ("<translation>ausschelten"), also one at the start
   whose bracket was left off ("base> fahren"). A tag opened in a line's
   first field and closed in its last leaves half in each, so each field
   is read alone (author 2026-11-29: a card's meanings came as
   "translation>ausschelten" with the note "veraltet,
   förmlich</translation", run 136). A word alone in brackets is no tag
   but the field: stripQuotes unwraps it. */
const TAG_NAME = "[A-Za-z](?:[\\w-]*\\w)?";
const CLOSING_TAG = new RegExp(`</${TAG_NAME}>|</[\\w-]*$`, "g");
const OPENING_TAG = new RegExp(`<${TAG_NAME}>(?=\\s*\\S)`, "g");
const OPENING_UNBRACKETED = new RegExp(`^${TAG_NAME}>(?=\\s*[^\\s<>])`);
function withoutTags(field) {
  return String(field || "")
    .trim()
    .replace(CLOSING_TAG, "")
    .replace(OPENING_TAG, "")
    .trim()
    .replace(OPENING_UNBRACKETED, "")
    .trim();
}

/* Trim first: otherwise the $ anchor misses a closing quote that has
   trailing whitespace behind it.

   A field wrapped whole in angle brackets goes the same way. Every prompt
   marks its fields as <term> and tells the model not to write the brackets;
   the local model writes them anyway, and a spot of "<caught me>" stands
   nowhere in the translation, so the word was never marked there. The cloud
   model once wrote the field as markup instead, <target>ungeduldig</target>
   (withoutTags). `fields` names the shape's own fields: one of them alone
   in its brackets is the shape written back, not an answer — the cloud
   model's whole answer for a rare word it did not know was "<translation>"
   (run 136). */
export function stripQuotes(s, fields = []) {
  const bare = withoutTags(s);
  const placeholder = bare.match(/^<\s*([^<>]*?)\s*>$/);
  if (placeholder && fields.some((name) => name.toLowerCase() === placeholder[1].toLowerCase())) return "";
  return bare
    .replace(/^<([^<>]*)>$/, "$1")
    /* And half of one, where the model opened a bracket in one field and
       closed it in the next: "<Zuständigkeit", "können>". */
    .replace(/^<(?=[^\s<>])|(?<=[^\s<>])>$/g, "")
    .trim()
    /* An opening quote whose closing one stands inside the field belongs to
       it too: «let me know» — сленговое сокращение. Apostrophes say
       nothing there: l'attente. */
    .replace(/^["„“‘’'«‹]+(?=([^]*))/, (lead, rest) => (/["“”«»‹›„]/.test(rest.replace(/["“”‘’'»›]+$/, "")) ? lead : ""))
    /* A closing quote whose opening one stands inside the field belongs to
       it: Widerstandsgruppe „Weiße Rose". Guillemets count too — a French,
       Italian or Russian reader's answers come in them, with a space inside
       in French. */
    .replace(/^([^"„“‘’'«‹]*?)["“”‘’'»›]+$/, "$1")
    .trim();
}

/* Removes what a model wraps around its answer: reasoning blocks — one
   never closed too, where the room ran out while it thought, and one whose
   opening mark a server kept to itself — and fenced code markers. */
export function stripModelWrapping(t) {
  return String(t || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/i, "")
    .replace(/^[\s\S]*<\/think>/i, "")
    .replace(/^\s*```[a-zA-Z]*\s*/, "")
    .replace(/```\s*$/, "")
    .trim();
}

/* Which sentence a word stands in, as an index, or -1.

   Two passes: the word as a word of its own first, then as a fragment
   anywhere — a split verb's "winkte + ab", or an inflected form the
   alignment gave back in another shape. */
export function sentenceIndexOf(sentences, word) {
  const needle = String(word || "").trim();
  if (!needle) return -1;
  const found = sentences.findIndex((sentence) => containsWord(sentence, needle));
  if (found !== -1) return found;
  const low = needle.toLowerCase();
  return sentences.findIndex((sentence) => sentence.toLowerCase().includes(low));
}

/* The one sentence a word stands in — what belongs on a card as its example.

   A whole reading does not: the card is about one word, and a paragraph on
   the back of it is not an example but the text the reader already had.
   Putting the lot on there is bearable while a reading is a sentence and is
   not once it is a page.

   `at` — `{ index, total }` — is a second way of finding it, for the side of
   a card where the word being searched for is not the word itself: the
   sentence in the *same place* as the one already picked out of the other
   text. It is tried after the word and only where both texts have the same
   number of sentences.

   That condition is what makes it safe rather than clever. A translation
   keeps a text's sentence for sentence far more reliably than it keeps any
   one word — the word being searched for over there is an equivalent some
   other question answered, and the translator may well have chosen a
   different one. Measured on a real reading: the meaning question answered
   "Raumproblem" where the panel said "Platzproblem", so nothing was found
   and the whole two-sentence translation went onto the card.

   Where neither finds anything: a single sentence is an example whether or
   not the lookup worked, and more than one is not — a wrong sentence is worse
   on a card than none.

   `split` cuts the text into its sentences: `sentencesOf` in sentence.js,
   where a stop inside "4.0" or after "Nr." ends nothing. */
export function sentenceWith(text, word, at, split) {
  const sentences = split(text);
  if (!sentences.length) return "";
  const found = sentenceIndexOf(sentences, word);
  if (found !== -1) return sentences[found];
  if (at && at.index >= 0 && at.total === sentences.length) return sentences[at.index];
  return sentences.length === 1 ? sentences[0] : "";
}

/* Up to this many words the run takes the short path: a dictionary entry
   instead of a translation. Above it a text has a context of its own, and one
   rendering of it is the answer. */
export const SHORT_MAX_WORDS = 3;

export function wordCount(s) {
  return wordPieces(s).length;
}

/* Bring a list into the order its entries appear in the text.

   Both sections are read alongside the sentence, so they have to stand in
   its order — the eye jumps between sentence and list, and a different order
   turns that into a search every time. The model does not deliver the order
   reliably: for words it sorts by difficulty, and for verbs it keeps "in the
   exact order they appear" often, but not always.

   field names the property holding the wording, empty for a list of plain
   strings. What is not found stays at the back; a tie keeps the order it
   had. */
export function orderByTextPosition(list, text, field) {
  const low = String(text || "").toLowerCase();
  return (list || [])
    .map((entry, i) => {
      const wording = String((field ? entry[field] : entry) || "").toLowerCase();
      /* A form the text splits, "winkte + ab", stands where its first part
         does — searched for whole it stood nowhere and went to the end. */
      const at = wordIndexOf(low, wording.includes("+") ? wording.split("+")[0].trim() : wording);
      return { entry, i, pos: at === -1 ? Infinity : at };
    })
    .sort((a, b) => (a.pos !== b.pos ? a.pos - b.pos : a.i - b.i))
    .map((x) => x.entry);
}

/* A field the model joined with a plus or an ellipsis, written as running
   text. "de + nuevo" stands in the text as "de nuevo", and then it is ONE
   spot rather than two side by side. */
export function flattenField(s) {
  return String(s || "")
    .replace(/\s*\+\s*/g, " ")
    .replace(/\s*(?:\.{2,}|…)\s*/g, " … ")
    .trim();
}

/* "a German reader", but "an English reader" — and "an Arabic dictionary".
   With eight languages in the same slot the article has to be chosen. */
export function withArticle(name) {
  return `${/^[aeiou]/i.test(String(name || "")) ? "an" : "a"} ${name}`;
}

/* Marks the term was written without — the vowel signs a model adds to
   Arabic — are not the word's: dropped. A letter with its accent is one
   character, written whole, and stays. */
export const unmarked = (answer, term) =>
  /\p{M}/u.test(String(term || "").normalize("NFC")) ? answer : answer.normalize("NFC").replace(/\p{M}/gu, "");
