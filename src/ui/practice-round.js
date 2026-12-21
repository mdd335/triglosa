/* One round of practising sentences, while the vocabulary window shows
   it: one story, answered a sentence at a time, and at its end another only
   where the reader asks for one (author 2026-11-17). The answers are the
   memory's, written by the window as every answer is; a story under way is
   kept while Triglosa runs as `snapshot()` gives it, and a round made `from`
   one goes on where it stood.

   The model is asked through `ask` — `story(...)` and `grade(...)`, the
   suggester's (card-improver.js) — and `onChange` is called whenever a
   story or a judgement came back, for the window to draw again.
   `furtherOf(ready, skip)` gives the further words a story may take beside
   the cards ready (practice.js, furtherWords); `spottableOf(skip)` the
   words of the vocabulary a story may use unasked and still have asked
   (spottableWords). */

import { cardId, inLearning } from "../review.js";
import { wordId } from "../memory.js";
import { PRACTICE_SENTENCES, itemIds, practiceWord, sentenceOf, storyCards, suggestedGrade, withSpotted } from "../practice.js";
import { faultOf } from "../faults.js";

/* A card left out of two stories — the model found no place for it — is
   left for the cards at the end. */
const MISSES = 2;

/* A further word of a story no longer to be asked: its word removed or
   no longer learned meanwhile (author 2026-12-04), or answered since the
   story was written, as cards or on another device. */
export function furtherGone(memory, item) {
  const entry = memory.words[wordId(item.entry.language, item.entry.word)];
  if (!entry || !inLearning(entry)) return true;
  return (entry.cards?.[item.way]?.last || 0) > (item.entry.cards?.[item.way]?.last || 0);
}

/* A sentence's state while it is answered: shown, revealed, judged. Its
   words in the order they stand in the sentence shown, so that they are
   answered as they were read; a word with no place there last. */
function taskOf(story, position, way, items, one) {
  const place = (word) => (way === "recognize" ? word.at : word.meant)?.[0] ?? Infinity;
  const order = one.words.map((word, index) => index).sort((a, b) => place(one.words[a]) - place(one.words[b]) || a - b);
  items = order.map((index) => items[index]);
  one = { ...one, words: order.map((index) => one.words[index]) };
  return {
    story,
    position,
    way,
    items,
    ids: itemIds(items),
    status: "ready",
    sentence: one.sentence,
    translation: one.translation,
    words: one.words,
    hints: items.map(() => 0),
    typed: "",
    shown: false,
    judging: "",
    verdicts: [],
    /* Feedback on the reader's version, asked for on its button: its
       lines, and while it comes "working", or what went wrong. */
    feedback: null,
    feedbackPlain: null,
    feedbackStatus: "",
    grades: items.map(() => 0),
    touched: items.map(() => false),
    answered: false,
  };
}

/* What the reader is shown and what the model is told the solution is. */
function sidesOf(task) {
  const produce = task.way === "produce";
  return { shown: produce ? task.translation : task.sentence, solution: produce ? task.sentence : task.translation };
}

export function practiceRound({ language, reader = "", wish = "", most = PRACTICE_SENTENCES, ask, furtherOf = () => [], spottableOf = () => [], onChange = () => {}, from = null }) {
  /* `stories` begun, in order; `task` the sentence asked now — or the story
     still being written, or one that failed, or null once a story is told;
     `ahead` a story put back by taking an answer back; `skipped` the cards
     left for the cards. */
  const round = { language, wish, stories: [], task: null, ahead: null, skipped: [] };
  const misses = new Map();
  let failures = 0;
  let queueNow = null;
  let story = null;
  let position = 0;
  if (from?.story?.tasks?.length) {
    story = { ...from.story };
    story.tasks = from.story.tasks.map((task) => ({ ...task, story }));
    position = Math.min(from.position || 0, story.tasks.length - 1);
    round.stories.push(story);
    round.task = story.tasks[position];
    round.skipped = [...(from.skipped || [])];
    for (const [id, count] of from.misses || []) misses.set(id, count);
  }

  const openIds = () => {
    const now = queueNow();
    return new Set([...now.learning, ...now.due, ...now.fresh].map((item) => cardId(item.entry, item.way)));
  };

  /* `ids` are the cards ready alone: what the story is for. */
  function write(items, further) {
    const told = { status: "writing", fault: null, items: [...items, ...further], ids: itemIds(items), sentences: [], tasks: [] };
    told.done = (async () => {
      try {
        const found = await ask.story({
          source: language,
          words: items.map(({ entry }) => practiceWord(entry, reader)),
          further: further.map(({ entry }) => practiceWord(entry, reader)),
          wish,
          most,
        });
        if (found?.length) {
          told.plain = found.plain || null;
          build(told, found, await alignedOf(found));
        } else told.status = "failed";
      } catch (error) {
        Object.assign(told, { status: "failed", fault: faultOf(error) });
      }
      settle(told);
      onChange();
    })();
    return told;
  }

  /* Which words became which, asked once for the story before it is
     built: a word the model used of its own accord is asked only where
     the aligner says what it became, and the hover once an answer is
     shown reads the same. None where there is no aligner or it failed. */
  async function alignedOf(found) {
    if (!ask.align) return null;
    try {
      const answers = await ask.align(found.map((one) => ({ source: one.sentence, target: one.translation })));
      return Array.isArray(answers) && answers.length === found.length ? answers : null;
    } catch {
      return null;
    }
  }

  /* The story's sentences, each asked the way its cards are due — a
     sentence holding none of the words too, with nothing but itself to
     answer: the reader asked for so many sentences. */
  function build(told, found, answers) {
    if (answers) found = found.map((one, at) => ({ ...one, links: answers[at] }));
    /* A word of the vocabulary the model used of its own accord is asked
       too, where a meaning of its card stands in the translation, as what
       the word became where the aligner answered. */
    const spotted = withSpotted(found, told.items, spottableOf(round.skipped) || [], { language, reader });
    told.items = spotted.items;
    found = spotted.sentences;
    const asked = found.map((one) => sentenceOf(one, one.words.map((word) => told.items[word.index])));
    found = asked.map(({ one }) => one);
    told.sentences = found;
    told.tasks = asked.map(({ way, items, one }, at) => taskOf(told, at, way, items, one));
    told.status = told.tasks.length ? "ready" : "failed";
  }

  /* Counted for a story the reader is given, not for one written ahead and
     thrown away. */
  function missed(told) {
    const used = new Set(told.tasks.flatMap((task) => task.ids));
    for (const id of told.ids) {
      if (used.has(id)) continue;
      const count = (misses.get(id) || 0) + 1;
      misses.set(id, count);
      if (count >= MISSES && !round.skipped.includes(id)) round.skipped.push(id);
    }
  }

  /* A card the story found no place for misses once; twice, it is left
     aside. A story ready while it is the one asked for begins; one that
     came to nothing makes way for the next. A fault — no connection —
     stays said, with the way to ask again. */
  function settle(told) {
    if (told.fault || round.task !== told) return;
    missed(told);
    if (told.status === "ready") {
      failures = 0;
      begin(told);
      return;
    }
    /* One that came to nothing twice running is said, with the ways on,
       rather than asked for again and again. */
    failures += 1;
    if (failures < 2) nextStory();
  }

  function begin(told) {
    story = told;
    position = 0;
    round.stories.push(told);
    round.task = told.tasks[0];
  }

  /* A story written for what the queue asks now: the cards ready, and
     where they do not fill it further words — where there are none,
     sentences alone. */
  function fresh() {
    const items = storyCards(queueNow(), { skip: round.skipped, most });
    return write(items, furtherOf(items, round.skipped) || []);
  }

  /* A story is always to be had: the one written ahead where it still
     fits what is open, else a new one. */
  function nextStory() {
    story = null;
    const ahead = round.ahead;
    round.ahead = null;
    const open = openIds();
    if (ahead && ahead.status !== "failed" && ahead.ids.every((id) => open.has(id))) {
      if (ahead.status === "ready") {
        missed(ahead);
        begin(ahead);
      } else round.task = ahead;
      return;
    }
    round.task = fresh();
  }

  return {
    round,
    /* The story under way as plain data, or null where there is none to go
       on with: being written, told to its end, or failed. A judgement still
       on its way is left out — the reader chooses the answers then. */
    snapshot() {
      if (!story || !round.task?.ids) return null;
      const told = { ...story };
      delete told.done;
      told.tasks = story.tasks.map((task) => {
        const kept = { ...task };
        delete kept.story;
        delete kept.writing;
        if (typeof kept.judging !== "string" || kept.judging === "working") kept.judging = "";
        if (kept.feedbackStatus) kept.feedbackStatus = "";
        return kept;
      });
      return { language, wish, most, position, skipped: [...round.skipped], misses: [...misses], story: told };
    },
    /* The round begins: the first story for what `queue()` has left. */
    start(queue) {
      queueNow = queue;
      nextStory();
    },
    /* The next sentence of the story, or its end. */
    next(queue) {
      queueNow = queue;
      if (story && position + 1 < story.tasks.length) {
        position += 1;
        round.task = story.tasks[position];
        return;
      }
      round.task = null;
      /* At the story's end every answer stands: the next story is written
         while the reader reads this one whole, there when it is asked for
         (author 2026-11-29: with thinking a story takes a while). */
      if (!round.ahead) round.ahead = fresh();
    },
    /* Another story, asked for at the end of one. */
    another(queue) {
      queueNow = queue;
      nextStory();
    },
    /* Asked again after a fault. */
    retry(queue) {
      queueNow = queue;
      /* Asked for on the button, a story that comes to nothing is said at once. */
      failures = 1;
      round.ahead = null;
      nextStory();
    },
    /* Continued after the round was left (learn-page.js keeps it): a word
       of the sentences still to come that was answered meanwhile — as
       cards, on another device — is not asked again (`answered(item)` says
       so of a further word, the queue of a card); the sentences stay, for
       the story's thread. A sentence already shown keeps its words: the
       reader has begun to answer it. */
    resume(queue, answered = () => false) {
      queueNow = queue;
      if (!story) return;
      const open = openIds();
      for (const task of story.tasks.slice(position)) {
        if (task.answered || task.shown) continue;
        const keep = task.items.map((item, index) => (item.extra ? !answered(item) : open.has(cardId(item.entry, item.way))) ? index : -1).filter((index) => index >= 0);
        if (keep.length === task.items.length) continue;
        const pick = (list) => keep.map((index) => list[index]);
        Object.assign(task, {
          items: pick(task.items), words: pick(task.words), hints: pick(task.hints),
          grades: pick(task.grades), touched: pick(task.touched),
        });
        task.ids = itemIds(task.items);
      }
    },
    /* A letter more of a word's start, before the answer is shown. */
    hint(index) {
      const task = round.task;
      if (!task?.ids || task.shown) return;
      task.hints[index] += 1;
    },
    typed(text) {
      if (round.task?.ids && !round.task.shown) round.task.typed = text;
    },
    /* The answer shown. Where the reader wrote the sentence, the model
       judges it and proposes each word's answer; where they did not, they
       choose every one themselves. */
    reveal() {
      const task = round.task;
      if (!task?.ids || task.shown) return;
      task.shown = true;
      const attempt = task.typed.trim();
      if (!attempt || !task.words.length) return;
      const produce = task.way === "produce";
      task.judging = "working";
      (async () => {
        try {
          const judged = await ask.grade({
            source: language,
            way: task.way,
            ...sidesOf(task),
            words: task.words.map((one) => ({ word: one.word, meaning: one.meaning, form: produce ? one.form : one.counterpart })),
            attempt,
          });
          task.verdicts = judged.verdicts;
          task.grades = task.grades.map((grade, index) => (task.touched[index]
            ? grade
            : suggestedGrade({ verdict: judged.verdicts[index], hints: task.hints[index] })));
          task.judging = "";
        } catch (error) {
          task.judging = faultOf(error);
        }
        onChange();
      })();
    },
    /* Feedback on the reader's version, asked for on its button: once, and
       again only after it failed. */
    feedback() {
      const task = round.task;
      const attempt = task?.typed?.trim();
      if (!task?.shown || !attempt || task.feedback || task.feedbackStatus === "working" || !ask.feedback) return;
      task.feedbackStatus = "working";
      (async () => {
        try {
          const answer = await ask.feedback({
            source: language,
            way: task.way,
            ...sidesOf(task),
            attempt,
          });
          task.feedback = answer?.lines || null;
          task.feedbackPlain = answer?.plain || null;
          task.feedbackStatus = answer ? "" : { kind: "empty" };
        } catch (error) {
          task.feedbackStatus = faultOf(error);
        }
        onChange();
      })();
    },
    /* A word's answer, chosen — the reader's, also where a hint was
       given: the hint's line says what to choose. */
    set(index, grade) {
      const task = round.task;
      if (!task?.shown) return;
      task.grades[index] = grade;
      task.touched[index] = true;
    },
    /* The sentence answered; the window writes the answers. */
    answered() {
      const task = round.task;
      if (!task?.ids) return null;
      task.answered = true;
      return task;
    },
    /* The last sentence back, with its answers as they were shown. A story
       begun after it is put back, to be begun again when another is asked
       for. */
    restore(task) {
      task.answered = false;
      if (story && story !== task.story) {
        round.stories.pop();
        round.ahead = story;
      } else if (!story && round.task?.tasks && round.task.status !== "failed") {
        /* A story still being written is kept for when another is asked for. */
        round.ahead = round.task;
      }
      story = task.story;
      position = story.tasks.indexOf(task);
      round.task = task;
    },
  };
}
