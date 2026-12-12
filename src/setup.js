/* The two ways to an AI model the settings offer.

   Online is OpenRouter with the model the README recommends; any other
   provider, a model on this machine among them, is written into the fields by
   hand. Each way keeps its own address, model and key (settings.ways, and a
   key of its own in the system's store), so going from one to the other and
   back loses nothing, and a key never reaches a provider other than the one
   that issued it. Which way is in use is settings.way; a settings file from
   before there were ways takes the one its address names (setupOf). */

export const ONLINE = {
  provider: "OpenRouter",
  endpoint: "https://openrouter.ai/api/v1",
  model: "deepseek/deepseek-v4.1-flash-1017",
  /* The model as a reader would write it. */
  title: "DeepSeek V4.1 Flash",
  /* Free of charge and without credit, but held to a few dozen questions a
     day: enough to try the app, not to read with it. */
  free: { model: "google/gemma-4-26b-a4b-it:free", title: "Gemma 4 26B" },
};
/* Addresses for the reader who enters their own provider, filled in by a
   button under the field: the address is filled in, the rest is theirs. The
   cloud's are offered everywhere, the servers on this machine on a computer.

   `quiet` holds what a service needs besides reasoning_effort to answer
   without thinking. Anthropic's compatible layer ignores that field, and its
   Claude 5 models think unless told otherwise in its own: the thinking is
   hidden and eats the room of every short question. */
export const CLOUD_SERVICES = [
  { name: "OpenAI", endpoint: "https://api.openai.com/v1" },
  { name: "Google Gemini", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { name: "Mistral", endpoint: "https://api.mistral.ai/v1" },
  { name: "Anthropic", endpoint: "https://api.anthropic.com/v1", quiet: { thinking: { type: "disabled" } } },
];
export const LOCAL_SERVERS = [
  { name: "LM Studio", endpoint: "http://127.0.0.1:1234/v1" },
  { name: "Ollama", endpoint: "http://127.0.0.1:11434/v1" },
];

/* An address as typed, without the spaces and slashes around it. */
export const bareAddress = (endpoint) => String(endpoint || "").trim().replace(/\/+$/, "");

/* Whether the address is a service that lists hundreds of models, where the
   first one listed is no choice at all: there a model must be named. A
   server on this machine lists the few the reader downloaded, and taking
   the first of those is what an empty field means. */
export function namesItsModel(endpoint) {
  const address = bareAddress(endpoint);
  return address.startsWith("https://openrouter.ai/")
    || CLOUD_SERVICES.some((service) => service.endpoint === address);
}

/* The fields of `quiet` for this address, or none. */
export function quietFields(endpoint) {
  const address = bareAddress(endpoint);
  return CLOUD_SERVICES.find((service) => service.endpoint === address)?.quiet || {};
}

export const WAYS = ["online", "own"];

/* What a way fills in the first time it is chosen. */
export function presetOf(way) {
  if (way === "online") return { endpoint: ONLINE.endpoint, model: ONLINE.model };
  return { endpoint: "", model: "" };
}

/* The entry in the system's store a way's key lives under; a hand-typed
   address with no way chosen counts as the reader's own provider. */
export function keyAccount(settings) {
  return `model-${settings.way || setupOf(settings) || "own"}`;
}

export function setupOf(settings) {
  const endpoint = bareAddress(settings.endpoint);
  if (!endpoint) return "";
  if (endpoint.startsWith("https://openrouter.ai/")) return "online";
  return "own";
}
