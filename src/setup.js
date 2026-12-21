/* The two ways to an AI model the settings offer.

   Online is OpenRouter with the model the README recommends; any other
   provider, a model on this machine among them, is written into the fields by
   hand. Each way keeps its own address and model (settings.ways); under any
   provider each server keeps its own key, model and thinking (`serverOf`).
   Going from one to the other and back loses nothing, and a key never reaches
   a provider other than the one that issued it. Which way is in use is
   settings.way; a settings file from before there were ways takes the one its
   address names (setupOf). */

export const ONLINE = {
  provider: "OpenRouter",
  endpoint: "https://openrouter.ai/api/v1",
  model: "deepseek/deepseek-v4.1-flash-1017",
  /* The model as a reader would write it. */
  title: "DeepSeek V4.1 Flash",
};
/* Addresses for the reader who enters their own provider, filled in by a
   button under the field: the address is filled in, the rest is theirs. The
   cloud's are offered everywhere, the servers on this machine on a computer.

   `quiet` holds what a service needs besides reasoning_effort to answer
   without thinking, the first sent and another only where a refusal names
   it. Anthropic's compatible layer ignores that field, and its Claude 5
   models think unless told otherwise in its own: the thinking is hidden and
   eats the room of every short question. Sonnet 5.5 refuses "disabled" and
   asks for "between_tools". */
export const CLOUD_SERVICES = [
  { name: "OpenAI", endpoint: "https://api.openai.com/v1" },
  { name: "Google Gemini", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { name: "Mistral", endpoint: "https://api.mistral.ai/v1" },
  { name: "Anthropic", endpoint: "https://api.anthropic.com/v1", quiet: [{ thinking: { type: "disabled" } }, { thinking: { type: "between_tools" } }] },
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

/* Whether the model that answered runs on this very computer, so that no
   text leaves it: the address is this machine's own, not merely one in the
   reader's network, and the name is none of those Ollama passes on to its
   cloud from here ("gpt-oss:120b-cloud"). */
export function runsHere(endpoint, model) {
  const address = bareAddress(endpoint);
  if (!URL.canParse(address) || /[:-]cloud$/i.test(String(model || "").trim())) return false;
  return /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/.test(new URL(address).hostname);
}

/* The entries of `quiet` for this address, or none. */
export function quietFields(endpoint) {
  const address = bareAddress(endpoint);
  return CLOUD_SERVICES.find((service) => service.endpoint === address)?.quiet || [];
}

export const WAYS = ["online", "own"];

/* What a way fills in the first time it is chosen. */
export function presetOf(way) {
  if (way === "online") return { endpoint: ONLINE.endpoint, model: ONLINE.model };
  return { endpoint: "", model: "" };
}

/* The server an address names, with its port; "" where there is none yet. */
export function serverOf(endpoint) {
  const address = bareAddress(endpoint);
  return URL.canParse(address) ? new URL(address).host : "";
}

/* The entry in the system's store the key in use lives under: OpenRouter's
   own, or the server's at any other provider. `OWN_KEY` holds a key given
   before an address was, and the one from before each server had its own;
   the next server asked for takes it over (keychain.js). */
export const OWN_KEY = "model-own";
export function keyAccount(settings) {
  if ((settings.way || setupOf(settings)) === "online") return "model-online";
  const server = serverOf(settings.endpoint);
  return server ? `${OWN_KEY}:${server}` : OWN_KEY;
}

/* The settings with another address. Where it names another server, the
   model and thinking set for the old one are put by (settings.servers) and
   the new one's brought back, or left empty: they belong to a provider, as
   its key does. What was typed before there was an address stays. */
export function withEndpoint(settings, endpoint) {
  const next = { ...settings, endpoint: bareAddress(endpoint) };
  const from = serverOf(settings.endpoint);
  const to = serverOf(endpoint);
  if (from === to) return next;
  const held = settings.servers?.[to];
  if (!from) return settings.model || !held ? next : { ...next, ...held };
  return {
    ...next,
    servers: { ...settings.servers, [from]: { model: settings.model, thinking: settings.thinking } },
    model: held?.model || "",
    thinking: held?.thinking || THINKING[0],
  };
}

export function setupOf(settings) {
  const endpoint = bareAddress(settings.endpoint);
  if (!endpoint) return "";
  if (endpoint.startsWith("https://openrouter.ai/")) return "online";
  return "own";
}

/* How far the app decides whether the model thinks (author 2026-12-19), the
   settings' choice:

     fast      asked not to, but for the few questions worth the wait
               (`think` in ask.js)
     thorough  thinking for the dictionary entry and the verb forms too, the
               two whose mistakes it mended (runs 186 and 187; `thorough` in
               ask.js)
     model     nothing said about it at any question, and room for it at
               every one: the way in for a model that cannot stop thinking */
export const THINKING = ["fast", "thorough", "model"];
