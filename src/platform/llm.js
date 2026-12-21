/* Talking to a language model.

   One seam, one code path. Cloud providers and local servers speak the same
   interface, so the app holds an endpoint, a key and a model name and asks no
   further questions. Nothing above this file knows which of the two answered.

   Errors are thrown, never swallowed: a silent failure here reaches the
   reader as "no verbs found", which is worse than a message. */

import { stripModelWrapping } from "../text.js";
import { bareAddress, namesItsModel, quietFields } from "../setup.js";
import { inOwnNetwork } from "../stats.js";
import { fault, faultForRefusal, faultForStatus, faultForThrow, isRefusal } from "../faults.js";

/* Every error that leaves this file carries a fault: which kind of failure it
   was, in a form the window can put into the reader's own language. The
   English sentence stays on the error as well — it is what a log and a
   measurement run read, and it is the fall-back for anything unclassified. */
function throwing(message, kind, extra) {
  const error = new Error(message);
  error.fault = typeof kind === "string" ? fault(kind, extra) : kind;
  return error;
}

export const DEFAULT_TEMPERATURE = 0.2;
export const REQUEST_TIMEOUT_MS = 180000;
export const MODEL_LIST_TIMEOUT_MS = 6000;

/* A cloud endpoint rate-limits; a local server does not. Since the app holds
   one field for both, it has to survive the one that does. Measured over the
   everyday corpus against a shared cloud account, a third of the texts came
   back with nothing at all for want of this — and every one of them was a
   working request a second later.

   Only where waiting can help: too many requests, or the service being
   briefly away. A wrong key or a wrong address is answered at once, because
   asking again would only make the reader wait for the same answer. */
export const RETRY_STATUS = [429, 500, 502, 503, 504];
export const RETRIES = 2;
const BACKOFF_MS = 1200;

/* Servers that mean it say how long to wait. The header holds either seconds
   or a date; anything else, and the plain backoff applies. A server asking
   for longer is waited on only up to RETRY_AFTER_CAP_MS: the reader would
   rather have the fallback (Apple's panel, the fault said) than minutes of
   waiting. */
export const RETRY_AFTER_CAP_MS = 20000;
export function retryDelay(header, attempt) {
  const plain = BACKOFF_MS * Math.pow(2, attempt);
  const raw = String(header || "").trim();
  if (!raw) return plain;
  const seconds = Number(raw);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(raw) - Date.now();
  if (!Number.isFinite(ms) || ms < 0) return plain;
  return Math.max(Math.min(ms, RETRY_AFTER_CAP_MS), plain);
}

/* Pick a model out of what the endpoint offers. Not simply the first match:
   a server lists alphabetically, and an uncensored variant sorts before the
   instruction-tuned one. That variant answers technical vocabulary with
   slang and invents words. A model for embeddings answers nothing. */
export function pickModel(ids) {
  const list = (ids || []).filter((id) => id && !/embed/i.test(id));
  if (!list.length) return "";
  const usable = list.filter((id) => !/uncensor|abliterat|aggressive|nsfw|roleplay/i.test(id));
  const tuned = usable.filter((id) => /(^|[-_])it([-_.]|$)|instruct/i.test(id));
  return tuned[0] || usable[0] || list[0];
}

/* An answer's text. Most services send a string; some send a list of parts
   — Mistral, once a model thinks: a part of thinking, then parts of text.
   Only the text is the answer. */
function textOf(content) {
  if (!Array.isArray(content)) return content;
  return content.filter((part) => part?.type === "text").map((part) => part.text || "").join("");
}

/* Whether an answer shows thinking behind it: the reasoning a service sends
   beside the text, a part of thinking, or thinking tokens counted — by name,
   or only in the total, as Google does. Where a service hides it all
   (Anthropic), nothing can be said. */
export function thoughtIn(body) {
  const message = body?.choices?.[0]?.message || {};
  const { total_tokens: total, prompt_tokens: asked, completion_tokens: written } = body?.usage || {};
  return Boolean(
    String(message.reasoning_content || "").trim()
    || String(message.reasoning || "").trim()
    || (Array.isArray(message.content) && message.content.some((part) => part?.type === "thinking"))
    || (body?.usage?.completion_tokens_details?.reasoning_tokens || 0) > 0
    || total - asked - written > 0,
  );
}

/* What a well-formed answer looks like, and what to do with the two ways it
   can be malformed. */
export function readAnswer(body, onCut = null) {
  if (!body) throw throwing("The endpoint returned nothing.", "empty");
  if (body.error) {
    const detail = body.error.message || String(body.error);
    /* An answer of 200 with an error in it. The service took the request and
       then would not do it, which is the same thing for the reader as a
       refusal with a number on it. */
    throw throwing(detail, faultForRefusal({ detail }));
  }
  const choice = (body.choices && body.choices[0]) || {};
  const message = choice.message || {};
  const content = stripModelWrapping(textOf(message.content));
  /* An empty answer with thinking behind it means the model spent the budget
     before it began writing. An endpoint says so by the signs of `thoughtIn`,
     or by nothing at all but a request that ended on "length".
     The flag is what lets `chat` ask again with room instead of handing the
     reader an empty section. */
  if (!content) {
    if (thoughtIn(body) || choice.finish_reason === "length") {
      const error = throwing(
        "The model only reasoned — it never wrote an answer.",
        "thinking",
      );
      error.onlyReasoned = true;
      throw error;
    }
  }
  /* An answer that began and then ran out of room is still an answer; the
     caller is told it stops short, so that it is never shown as whole. */
  if (content && choice.finish_reason === "length") onCut?.();
  return content;
}

/* How to ask a model not to think, and why there are three answers.

   Measured across the models this app is likely to meet. They fall into four kinds and no single
   field covers them:

     never thinks      gemma-4-e4b-it, gemma-4-31b-it, unless asked to. Any
                       of the fields is harmless — except "minimal", which
                       switches thinking ON for gemma-4-31b-it, 201 tokens
                       where there were none; and LM Studio's gemma-4-e4b
                       thinks on "low" (458 tokens for two sentences,
                       2026-11-29)
     thinks unless told otherwise  deepseek-v4-flash, kimi-k3.
                       reasoning_effort "none" turns it off cleanly
     must think        the GLM family answers HTTP 400, "Reasoning is
                       mandatory for this endpoint and cannot be disabled",
                       to "none" — the request never happens at all.
                       "minimal" is accepted and spends no thinking tokens
     always thinks     minimax-m3 thinks whatever is sent. Nothing to switch

   So the app starts at "none", which is the OpenAI-standard field and right
   for the middle two kinds, and steps down only when a model says it cannot.
   "minimal" is never sent first, because for one whole kind it is the switch
   that turns thinking on.

   And it stops there. A third rung — no field at all and a flat allowance
   on top of the budget — would buy room for a model that thinks whatever is
   sent, and does worse than the failure it catches: the rung is remembered
   for the whole backend, so ONE awkward text puts every later question of
   that session into a thinking mode nobody asked for. Measured against
   gemini-3.8-flash, a three-word Arabic phrase did exactly that and the run
   cost 142,000 output tokens instead of about 5,000 — thirty times the money
   and the latency, on a reading that fires from a keystroke.

   A model that cannot be made to answer without thinking is therefore
   refused by name — unless the reader chose to leave thinking to the model
   (`OPEN`), knowing what it costs. Never reached from the ladder. */
export const REASONING_LADDER = ["none", "minimal"];
/* Nothing said about thinking, no field of the service's own either: what
   every question is asked with under "model" (setup.js, THINKING). */
export const OPEN = "open";
/* The room a question that may think is given beside its answer: thinking
   spends the same allowance. And the room where a service says the first is
   more than the model has. */
const THINKING_ROOM = 16000;
const SMALLER_ROOM = 4000;
/* How long a question of a reading may think ("thorough") before it is asked
   without: in the cloud nine in ten were done within 22 seconds (run 187),
   and a slow machine should not keep the reader for three minutes. */
const THOROUGH_TIMEOUT_MS = 60000;
/* A refusal of the room itself: "max_tokens must be at most 8192", "maximum
   context length is 8192 tokens". A number tells it from a field's name
   refused. */
const ROOM_REFUSED = /(max_(completion_)?tokens|output tokens|context)[\s\S]*\d{3}|\d{3}[\s\S]*(max_(completion_)?tokens|output tokens|context)/i;

/* Which rung to try next, or nothing when there is nothing left to try.

   Both kinds of failure climb the same ladder: a refusal that names
   reasoning, and an answer that was nothing but reasoning. "minimal" is the
   one field that quiets the models which refuse "none", so neither kind may
   jump past it. */
export function nextReasoningMode(current, error) {
  if (current === OPEN || !error || !(error.reasoningRefused || error.onlyReasoned)) return "";
  return REASONING_LADDER[REASONING_LADDER.indexOf(current) + 1] || "";
}

/* A refusal naming reasoning, or thinking as Google does ("Thinking level
   MINIMAL is not supported for this model"), is the one worth answering
   differently. Any other refusal is a wrong request and asking again changes
   nothing. */
export function refusesReasoning(status, detail) {
  return isRefusal(status) && /reason|thinking/i.test(String(detail || ""));
}

/* Fields of the request a service may refuse by name, and what is sent
   instead: nothing, or the same value under the name it wants. Anthropic's
   newer models answer 400, "`temperature` is deprecated for this model";
   OpenAI's reasoning models "'max_tokens' is not supported with this model.
   Use 'max_completion_tokens' instead." A model that refuses one is asked
   again without it and never offered it again; every other model keeps it,
   since the prompts were measured with it.

   The thinking field goes only where the service does not know it at all
   (author 2026-11-10): a model that must think says so, and climbs the
   ladder above instead. Left out, nothing is added for thinking — a model
   that thinks anyway still runs out of room and is refused by name. So does
   a service's own switch (`quietFields`), where the service refuses it. */
export const REFUSABLE = {
  temperature: null,
  max_tokens: "max_completion_tokens",
  reasoning_effort: null,
  thinking: null,
};

const UNKNOWN_FIELD = /unrecognized|unknown|unsupported|not supported|not permitted|not allowed|extra (inputs|fields)|unexpected/i;
const MUST_THINK = /mandatory|required|cannot be disabled|must/i;
/* A refusal of the value rather than the field — OpenAI's "Unsupported
   value: 'reasoning_effort' does not support 'none' with this model.
   Supported values are: 'low', …" — is a model that cannot stop thinking,
   not a service that does not know the field. */
const VALUE_REFUSED = /\bvalues?\b|['"`]none['"`]/i;

/* Which of those a refusal names, or nothing. `thinking` is a field only
   where the service's own switch is sent (`switched`); elsewhere the word
   means the model's thinking. */
export function refusedField(status, detail, switched = false) {
  if (!isRefusal(status)) return "";
  const said = String(detail || "");
  return Object.keys(REFUSABLE).find((field) => (field !== "thinking" || switched) && new RegExp(`\\b${field}\\b`, "i").test(said)
    && (field !== "reasoning_effort"
      || (UNKNOWN_FIELD.test(said) && !MUST_THINK.test(said) && !VALUE_REFUSED.test(said)))) || "";
}

/* `quiet`: a service's own fields for answering without thinking
   (`quietFields`), sent on the ladder's rungs and never with a question
   asked with thinking or left open (OPEN). */
export function chatPayload({ model, system, user, maxTokens, temperature, reasoning, refused = new Set(), quiet = {} }) {
  const mode = reasoning || "none";
  const fields = {
    temperature: typeof temperature === "number" ? temperature : DEFAULT_TEMPERATURE,
    max_tokens: maxTokens,
    ...(mode === OPEN ? {} : { reasoning_effort: mode }),
    ...(REASONING_LADDER.includes(mode) ? quiet : {}),
  };
  const sent = {};
  for (const [field, value] of Object.entries(fields)) {
    if (!refused.has(field)) sent[field] = value;
    else if (REFUSABLE[field]) sent[REFUSABLE[field]] = value;
  }
  return {
    model,
    ...sent,
    stream: false,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  };
}

/* The message inside a refusal, where there is one. A test double and a
   server that answers plain text both have to survive this, so every step is
   allowed to fail and the caller simply gets nothing. */
async function errorDetail(response) {
  try {
    const raw = await response.text();
    if (!raw) return "";
    try {
      /* Google's own endpoint wraps its refusal in a list. */
      const parsed = JSON.parse(raw);
      const body = Array.isArray(parsed) ? parsed[0] : parsed;
      return String(body?.error?.message || body?.message || "").slice(0, 200);
    } catch {
      /* A web page is not a message anybody wrote for the reader. */
      return /^\s*</.test(raw) ? "" : raw.slice(0, 200);
    }
  } catch {
    return "";
  }
}

/* A 400 that names neither a field of REFUSABLE nor thinking: Google's own
   endpoint answers "none" with "Request contains an invalid argument.", and
   which part it means can only be found by asking again. */
function unexplained(error) {
  return error.fault?.kind === "refused" && isRefusal(error.status) && !error.refusedField && !error.reasoningRefused;
}

/* What may be changed to find out, one change at a time from the request
   that was refused: "minimal" first, the one change that keeps a model quiet
   that refuses "none"; then each other field of REFUSABLE left out or
   renamed. One change only, so that what was measured stays as it was
   wherever it is taken. The thinking field is never left out on a guess:
   a model that refuses both rungs without a word may be one that must
   think, and without the field it thinks as it likes — the cost the ladder
   above stops at. It goes only where a service names it as unknown. */
export function probes(reasoning, refused) {
  const changes = [];
  if (reasoning === REASONING_LADDER[0]) changes.push({ reasoning: REASONING_LADDER[1], refused });
  for (const field of Object.keys(REFUSABLE)) {
    if (field === "reasoning_effort" || field === "thinking" || refused.has(field)) continue;
    changes.push({ reasoning, refused: new Set([...refused, field]) });
  }
  return changes;
}

/* Whether the server is this computer's or one in the reader's own network. */
const runsNearby = (base) => URL.canParse(base) && inOwnNetwork(new URL(base).hostname);

/* settings: { endpoint, apiKey, model, thinking }. model may be empty, in
   which case the endpoint is asked what it has; thinking is the reader's
   choice (setup.js, THINKING). fetchImpl exists so tests can answer without
   a server. */
export function createLlmBackend({ endpoint, apiKey, model, thinking: choice = "fast" }, fetchImpl = fetch) {
  const base = bareAddress(endpoint);
  let chosen = String(model || "").trim();
  /* The service's own switches for answering without thinking, and the one
     in use: the first, until a refusal names another. */
  const switches = quietFields(endpoint);
  let quiet = switches[0] || {};
  const open = choice === "model";
  let reasoning = open ? OPEN : REASONING_LADDER[0];
  /* The room added to every question: some where thinking is left open,
     smaller once refused. */
  let room = open ? THINKING_ROOM : 0;
  /* Whether a question of "thorough" came to nothing with thinking —
     refused, or the time or the room used up: the rest are then asked
     without at once, rather than wait a minute each. Kept as long as the
     backend, for a reading. */
  let unthinking = false;
  /* The fields this endpoint refused (REFUSABLE), found once and kept. */
  let refused = new Set();
  /* The search after a refusal that named nothing (`probes`): one at a
     time, shared by the questions refused together, and made only once. */
  let probing = null;
  let probed = false;
  /* Whether an answer showed thinking behind it, for the connection test. */
  let thought = false;

  const headers = () => ({
    "Content-Type": "application/json",
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
  });

  /* One question asked with thinking (`think`, an effort such as "low"),
     the room for it added to `maxTokens`. Nothing it meets is kept for
     the backend — neither a rung nor a field refused — so that every other
     question goes on being asked without thinking. A field this question
     alone refuses is left out of it; where the service will not think on
     request, or the thinking used up the room or the time, `{ plain }` says
     why: the question is then asked as every other is. */
  async function thinking({ name, system, user, maxTokens, temperature, think, onCut, timeout = REQUEST_TIMEOUT_MS }) {
    let without = refused;
    for (;;) {
      try {
        const body = await request(
          "/chat/completions",
          {
            method: "POST",
            body: JSON.stringify(
              chatPayload({ model: name, system, user, maxTokens: maxTokens + THINKING_ROOM, temperature, reasoning: think, refused: without }),
            ),
          },
          timeout,
        );
        return readAnswer(body, onCut);
      } catch (error) {
        const field = error.refusedField;
        if (field && field !== "reasoning_effort" && !without.has(field)) {
          without = new Set([...without, field]);
          continue;
        }
        /* Anything else this question alone may have caused is asked once
           without thinking before it is said: a refusal that names no
           field (a provider that cannot think on request answers 400,
           "Provider returned error"), or the time running out on a slow
           machine that thought too long. Only a fault that the plain
           question would meet as well — no connection, a wrong key — is
           said at once. */
        const kind = error.fault?.kind;
        const why = { status: error.fault?.status, detail: error.fault?.detail || "" };
        if (error.onlyReasoned) return { plain: { ...why, kind: "room" } };
        if (kind === "timeout") return { plain: { ...why, kind: "time" } };
        if (field === "reasoning_effort" || error.reasoningRefused
          || kind === "refused" || kind === "status" || kind === "empty") return { plain: { ...why, kind: "refused" } };
        throw error;
      }
    }
  }

  async function request(path, init, timeout) {
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        response = await fetchImpl(base + path, {
          ...init,
          headers: headers(),
          signal: AbortSignal.timeout(timeout),
        });
      } catch (error) {
        /* Thrown by the fetch rather than answered by the service: nothing
           was reached, or nothing came back in time. Neither carries a
           status, and the two mean different things to do. */
        if (error && error.fault) throw error;
        throw throwing(String(error?.message || error), faultForThrow(error, { local: runsNearby(base) }));
      }
      if (response.ok) {
        let body;
        try {
          body = await response.json();
        } catch {
          /* Not JSON: a path that lands on a web page, a proxy's own page,
             an answer cut off midway. Said as an unexpected answer. */
          throw throwing(
            `The endpoint answered ${response.status}, but not in the expected form.`,
            "status",
            { status: response.status, detail: "" },
          );
        }
        /* A 200 that carries the failure inside it, the way OpenRouter
           answers when the provider behind it is rate-limited. The code in
           the body is the status that was meant, and where waiting can help
           it is waited out like one sent properly. Anything else goes on to
           `readAnswer`, which refuses it. */
        const code = Number(body?.error?.code);
        if (!RETRY_STATUS.includes(code)) return body;
        if (attempt < RETRIES) {
          await new Promise((done) => setTimeout(done, retryDelay("", attempt)));
          continue;
        }
        const detail = String(body.error.message || "").slice(0, 200);
        const error = throwing(`The endpoint answered ${code}. ${detail}`.trim(), faultForStatus(code, detail, { address: base }));
        error.status = code;
        throw error;
      }
      /* What the endpoint said, not only that it said no. "Answered 400 Bad
         Request" alone throws the reason away — and the reason is sometimes
         the whole of it: the GLM family refuses a request that asks it not
         to think, and there is a rung for that. Read before waiting, too: a
         429 about used-up credit is not waited out. */
      const detail = await errorDetail(response);
      const found = faultForStatus(response.status, detail, { address: base });
      if (attempt < RETRIES && RETRY_STATUS.includes(response.status) && found.kind !== "credit") {
        const wait = retryDelay(response.headers?.get?.("retry-after"), attempt);
        await new Promise((done) => setTimeout(done, wait));
        continue;
      }
      const error = throwing(
        `The endpoint answered ${response.status} ${response.statusText}.` +
          (detail ? ` ${detail}` : ""),
        found,
      );
      error.status = response.status;
      error.reasoningRefused = refusesReasoning(response.status, detail);
      error.refusedField = refusedField(response.status, detail, switches.length > 0);
      error.otherSwitch = switches.find((other) => other !== quiet && detail.includes(`"${other.thinking.type}"`));
      error.roomRefused = isRefusal(response.status) && ROOM_REFUSED.test(detail);
      throw error;
    }
  }

  /* Each change of `probes` in turn, until one is answered: that one is kept
     for every later question and its answer returned. A refusal again goes on
     to the next; anything else — no connection, the time run out — ends the
     search and is said. Nothing answered: null. */
  async function probe(ask) {
    for (const state of probes(reasoning, refused)) {
      try {
        const body = await ask(state);
        ({ reasoning, refused } = state);
        return body;
      } catch (error) {
        if (!isRefusal(error.status)) throw error;
      }
    }
    return null;
  }

  async function listModels() {
    const body = await request("/models", { method: "GET" }, MODEL_LIST_TIMEOUT_MS);
    return (body.data || []).map((m) => m.id).filter(Boolean);
  }

  async function modelName() {
    if (chosen) return chosen;
    if (namesItsModel(endpoint)) throw throwing("No model is named for this service.", "unnamedModel");
    const ids = await listModels();
    chosen = pickModel(ids);
    if (!chosen) throw throwing("The endpoint has no model loaded.", "noModel");
    return chosen;
  }

  const backend = {
    listModels,
    /* Used by the connection test in the settings window: it says what
       answered, which saves half the support traffic. A named model is asked
       a question of its own, the one route every reading takes: some
       services answer the common shape there and list their models only in
       their own (Anthropic, which wants a header of its own for the list).
       Without a name the endpoint is first asked what it has, and the model
       a reading would take is asked the same question. A model that refused
       every switch for its thinking thinks, though the service hides it. */
    async test() {
      thought = false;
      await backend.chat({ system: "Reply with OK.", user: "OK?", maxTokens: 32, temperature: 0 });
      return { chosen, thinks: thought || refused.has("thinking") };
    },
    /* Which rung of the reasoning ladder this endpoint turned out to want.
       Found once and kept: a model does not change its mind between two
       questions, and a reading asks eight of them. */
    get reasoning() {
      return reasoning;
    },
    /* `onPlain(why)` hears where a question asked with thinking was asked
       without it after all: `{ kind: "refused" | "room" | "time", status,
       detail }`. `onCut()` hears an answer that ended for want of room
       (finish_reason "length") with something written. `thorough`: a question
       of a reading that thinks only where the reader chose so. The room for
       thinking is added here; a question with `think` keeps it where it is
       asked without after all. */
    async chat({ system, user, maxTokens, temperature, think = "", thorough = false, onPlain = null, onCut = null }) {
      const name = await modelName();
      if (thorough && choice === "thorough" && !unthinking) {
        const said = await thinking({ name, system, user, maxTokens, temperature, think: "low", onCut, timeout: THOROUGH_TIMEOUT_MS });
        if (typeof said === "string") return said;
        unthinking = true;
      }
      if (think && !open) {
        const thought = await thinking({ name, system, user, maxTokens, temperature, think, onCut });
        if (typeof thought === "string") return thought;
        onPlain?.(thought.plain);
      }
      /* An answer the search brought, read on the next turn. */
      let found = null;
      for (;;) {
        /* Which rung this attempt is using. A reading asks eight questions at
           once, so by the time one of them fails another may already have
           moved the shared rung on — and then this one has nothing to decide:
           it simply asks again on the rung that now applies. Reading the
           shared value instead gives up at the top of the ladder because a
           neighbour climbed it first — measured, the verb list of a Russian
           text. */
        const used = reasoning;
        const without = refused;
        const switched = quiet;
        const given = room;
        const allowed = maxTokens + (think && !open ? THINKING_ROOM : given);
        const ask = (state) => request(
          "/chat/completions",
          {
            method: "POST",
            body: JSON.stringify(chatPayload({ model: name, system, user, maxTokens: allowed, temperature, quiet: switched, ...state })),
          },
          REQUEST_TIMEOUT_MS,
        );
        try {
          const body = found || await ask({ reasoning: used, refused: without });
          found = null;
          if (thoughtIn(body)) thought = true;
          return readAnswer(body, onCut);
        } catch (error) {
          if (reasoning !== used || refused !== without || quiet !== switched || room !== given) continue;
          if (open && error.roomRefused && room !== SMALLER_ROOM) {
            room = SMALLER_ROOM;
            continue;
          }
          if (error.refusedField === "thinking" && error.otherSwitch) {
            quiet = error.otherSwitch;
            continue;
          }
          if (error.refusedField && !without.has(error.refusedField)) {
            refused = new Set([...without, error.refusedField]);
            continue;
          }
          /* The one question that starts the search is answered by it, read
             as any answer is; the others refused meanwhile ask again on
             what it found. */
          if (unexplained(error) && !probed) {
            const own = !probing;
            if (own) probing = probe(ask);
            let body;
            try {
              body = await probing;
            } finally {
              probed = true;
            }
            if (!body) throw error;
            if (own) found = body;
            continue;
          }
          const next = nextReasoningMode(used, error);
          if (next) {
            reasoning = next;
            continue;
          }
          if (open && error.onlyReasoned) {
            throw throwing(`${name} spent all its room on thinking and never wrote an answer.`, "thinking", { model: name, detail: "", open: true });
          }
          /* The end of the ladder, and the failure was about thinking: this
             model cannot be made to answer without it. Say that, rather than
             hand on "it never wrote an answer" — the reader can act on the
             first and not on the second. */
          if (!open && (error.reasoningRefused || error.onlyReasoned)) {
            /* What the endpoint said is kept: for a refusal it is often the
               whole of the explanation, and without it the reader is left
               with "answered 400 Bad Request". */
            throw throwing(
              `${name} answers only by thinking first, and this app asks models not to. ` +
                `Choose a model whose thinking can be switched off. ${error.message}`,
              "thinking",
              { model: name, detail: error.fault?.detail || "" },
            );
          }
          throw error;
        }
      }
    },
  };
  return backend;
}
