/* A picked word's answer, kept while Triglosa runs (platform/kept.js): the
   same word picked again in the same text — in the reading, the
   vocabulary's sentences, after another word or after the window was closed
   — is answered from what came back the first time, with the longer
   explanation and the examples asked for since. Nothing is asked twice
   that would only cost the same answer again.

   What the answer depends on names it: the AI model, the reader's own
   language, the word's language, the word, the text it was picked in (none
   for a synonym, which is asked about on its own) and the languages of the
   other panels, whose names the answer is read back with. Another text is
   another question: a word means what it means there. A failure, or an
   empty answer, is not kept. */

import { keptStore } from "./platform/kept.js";

export const answerKey = ({ settings, reader, source, term, text = "", inText = true, others = [] }) =>
  JSON.stringify([
    settings?.endpoint || "", settings?.model || "", reader || "", source || "",
    inText ? text : "", term, others.map((other) => other.code || ""),
  ]);

/* What is kept of an answer: nothing of where it was shown — its places in
   the panels, who placed it, the word it was reached from — nor a question
   still under way or failed. */
function keptForm(marked) {
  const answer = { ...marked };
  for (const field of ["back", "ranges", "assignedBy", "kept"]) delete answer[field];
  if (answer.moreStatus !== "") for (const field of ["more", "morePlain", "moreStatus"]) delete answer[field];
  if (answer.exampleStatus !== "") delete answer.exampleStatus;
  return answer;
}

export function keptAnswers(store = keptStore) {
  return {
    /* The answer kept under `key`, carrying the key, or null. */
    async held(key) {
      try {
        const text = await store.read(key);
        return text ? { ...JSON.parse(text), kept: key } : null;
      } catch {
        return null;
      }
    },
    /* An answer just come back, or one a longer explanation or an example
       was added to: kept under the key it carries or is given. Returns it
       with the key. */
    keep(marked, key = marked?.kept) {
      if (!marked || !key) return marked;
      store.write(key, JSON.stringify(keptForm(marked))).catch?.(() => {});
      return { ...marked, kept: key };
    },
  };
}

export const kept = keptAnswers();
