/* Where the answers about picked words, and the vocabulary's stories under
   way, are kept while Triglosa runs: on a
   computer in the shell (kept.rs), which every window reaches and which
   outlives the vocabulary's window; on a phone and in a browser, where
   there is one page, in that page. The last few only, the latest first,
   the one looked at again among them again. */

import { onDesktop, shell } from "./env.js";

const HOW_MANY = 30;

export function pageStore(howMany = HOW_MANY) {
  const kept = new Map();
  return {
    read: async (key) => {
      if (!kept.has(key)) return null;
      const answer = kept.get(key);
      kept.delete(key);
      kept.set(key, answer);
      return answer;
    },
    write: async (key, answer) => {
      kept.delete(key);
      kept.set(key, answer);
      while (kept.size > howMany) kept.delete(kept.keys().next().value);
    },
  };
}

const inPage = pageStore();

export const keptStore = {
  read: (key) => (onDesktop() ? shell("kept_answer", { key }) : inPage.read(key)),
  write: (key, answer) => (onDesktop() ? shell("keep_answer", { key, answer }) : inPage.write(key, answer)),
};

/* The round under way, one per language — a story, or the reviews' place:
   `all()` gives them by language, `write(language, "")` lets one go. */
const storiesInPage = new Map();

export const roundStore = {
  all: async () => (onDesktop() ? (await shell("kept_stories")) || {} : Object.fromEntries(storiesInPage)),
  write: async (language, story) => {
    if (onDesktop()) return shell("keep_story", { language, story });
    if (story) storiesInPage.set(language, story);
    else storiesInPage.delete(language);
  },
};
