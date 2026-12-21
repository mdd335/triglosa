/* What went wrong, as something the window can put into words.

   Every failure the reader ever sees comes from outside the process — an
   endpoint that is not there, a key that was not accepted, a model that will
   not stop thinking. The words for it belong in labels.js, in the language
   the interface is in, and the code that meets the failure is in
   `platform/`, which has no language at all. So nothing is described where it
   happens: it is *classified* there, and the wording comes later.

   A fault is a small plain object and nothing more:

     kind    which of the cases below it is
     status  the HTTP number, where there was one — named in the sentence,
             because somebody reading a support answer needs it
     detail  what the service itself said, where it said anything. Kept
             even though it is English: for a refused request it is often
             the whole of the explanation, and it stands after the sentence
             rather than instead of it
     model   the model's name, where the fault is about the model

   Every kind is a different thing for the reader to *do*, which is the only
   reason to tell two failures apart. */

export const FAULTS = [
  /* Nothing answered at the address. A local server that is not running, an
     address with a typo in it. */
  "unreachable",
  /* Plain http to an address outside the reader's own network, which the
     app does not send to. The address is the thing to change. */
  "insecure",
  /* It answered, but not in time. */
  "timeout",
  /* 401, 403 — the key, or the lack of one. Google answers 400 to both,
     which stays "refused": its sentence points at the settings as a whole. */
  "key",
  /* 404 — the address is right as a host and wrong as a path, or the model
     name is not one this service has. */
  "notFound",
  /* 404 whose words are about the reader's privacy settings at the provider:
     OpenRouter with "Zero Data Retention" on, for a model no provider of
     which keeps nothing. The address and the name are right; another model,
     or other settings there, is the thing to change. */
  "policy",
  /* 400 or 422 — the service would not take the request: a model name it
     does not have, a key it does not know. */
  "refused",
  /* 402, or a 400, 429 or 403 whose words are about money — the credit at the
     provider is used up, and waiting changes nothing. */
  "credit",
  /* 429 — too many requests. The app has already waited twice by the time
     this arrives. */
  "busy",
  /* 5xx — the service's own fault, and a second attempt often works. */
  "server",
  /* Any other number. */
  "status",
  /* A well-formed answer with nothing in it. */
  "empty",
  /* The model spent its budget thinking and never wrote an answer, on every
     rung of the ladder. */
  "thinking",
  /* The endpoint is there and holds no model, which LM Studio does with
     nothing loaded. */
  "noModel",
  /* No model named for a service that lists hundreds (namesItsModel in
     setup.js), where the first listed would be no choice at all. */
  "unnamedModel",
  /* Windows: the program in front runs as administrator, which this app
     cannot read from. Said by the capture. */
  "elevated",
  /* The system's key store did not answer, so the key is missing for no
     fault of the reader's: a rejected request then says so (keychain.js). */
  "keyStore",
  /* Nothing here recognised it. The message goes through as it stands. */
  "unknown",
];

export function fault(kind, extra = {}) {
  return { kind, ...extra };
}

let keyStoreFailed = false;
/* Told by the key's loading: whether the system's key store could be read. */
export function keyStoreReadable(readable) {
  keyStoreFailed = !readable;
}

/* The words the shell gives for a capture that failed in a way the reader can
   do something about, as a fault of their own to be worded like the rest;
   every other word is the window's own business (app.js, `onFailed`). */
const CAPTURE_FAULTS = ["elevated"];

export function faultForCapture(reason) {
  return CAPTURE_FAULTS.includes(reason) ? fault(reason) : null;
}

/* A refusal whose words say the path was not one the service has, as LM
   Studio answers an address without its /v1: the address is the thing to
   change, not the model name. */
function pathUnknown(detail) {
  return /\b(unexpected|unknown|invalid)\s+(endpoint|route|path|url)\b/i.test(String(detail || ""));
}

/* What a refusal is, by its words: the address or, as nearly always, the
   request. */
export function faultForRefusal(extra = {}) {
  return fault(pathUnknown(extra.detail) ? "notFound" : "refused", extra);
}

/* The statuses a service refuses a request with: 400 nearly everywhere,
   422 where a validator answers (DeepSeek, Mistral). */
export const isRefusal = (status) => status === 400 || status === 422;

/* A refusal about money, by its words: OpenAI answers a used-up account with
   429 "You exceeded your current quota, please check your plan and billing
   details", which waiting would never cure; Anthropic 400 "Your credit
   balance is too low". */
function aboutCredit(detail) {
  return /billing|balance|credits?\b|insufficient[_ ]quota|payment/i.test(String(detail || ""));
}

/* A refusal about the reader's privacy settings at the provider, by its
   words: OpenRouter's "No endpoints available matching your guardrail
   restrictions and data policy". */
function aboutPolicy(detail) {
  return /data policy|guardrail|\bZDR\b|zero data retention/i.test(String(detail || ""));
}

/* Whether an address already ends in a version, as /v1, /api/v1 or
   /v1beta/openai: then a missing "/v1" is no likely reason for a 404, and
   the sentence does not suggest it. */
function versionedAddress(address) {
  return /\/v\d+[a-z]*(\/|$)/i.test(String(address || ""));
}

/* Which kind an HTTP answer is; `address` where the request went, so that a
   404 knows whether the address already carries its version. */
export function faultForStatus(status, detail, { address = "" } = {}) {
  if (status === 402 || ([400, 403, 429].includes(status) && aboutCredit(detail))) return fault("credit", { status, detail });
  if (status === 401 || status === 403) return fault(keyStoreFailed ? "keyStore" : "key", { status, detail });
  if (status === 404 && aboutPolicy(detail)) return fault("policy", { status, detail });
  if (status === 404) return fault("notFound", { status, detail, versioned: versionedAddress(address) });
  if ((isRefusal(status) || status === 405) && pathUnknown(detail)) return fault("notFound", { status, detail, versioned: versionedAddress(address) });
  if (isRefusal(status)) return fault("refused", { status, detail });
  if (status === 429) return fault("busy", { status, detail });
  if (status >= 500) return fault("server", { status, detail });
  return fault("status", { status, detail });
}

/* Which kind a thrown thing is, where it was thrown by something that does
   not know about any of this — a fetch that could not reach the address, or
   one that ran out of time. The two are told apart by name: `AbortSignal.timeout`
   rejects with a `TimeoutError`, and everything else at that level is the
   address not answering. `local`: the address is this computer's or one in
   the reader's own network, where a program not started is the cause and the
   internet connection is not. */
export function faultForThrow(error, { local = false } = {}) {
  const name = String(error?.name || "");
  const message = String(error?.message || error || "");
  if (name === "TimeoutError" || /timed? ?out/i.test(message)) return fault("timeout");
  if (name === "InsecureAddressError") return fault("insecure", { detail: message });
  return fault("unreachable", { detail: message, ...(local ? { local } : {}) });
}

/* The fault of an error, whatever it is. Anything that came through the model
   seam carries one; anything else is passed on with its own words, because a
   sentence nobody wrote is worse than an English one somebody did. */
export function faultOf(error) {
  if (error && typeof error === "object" && error.fault) return error.fault;
  return fault("unknown", { detail: String(error?.message || error || "") });
}
