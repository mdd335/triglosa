/* The head of the settings' model group: two ways to an AI model in a row of
   buttons, as the Anki decks have their languages, and what to do for the one
   chosen. It stands outside the settings' boxes, since it fills in every field
   under it.

   Online fills in OpenRouter and the recommended model and says how to get a
   key; any provider starts from empty fields. Each way keeps what was set in
   it (settings.ways) and its own key, so choosing one brings back what it
   held, or its preset the first time; the chosen one is settings.way.

   No card, no "recommended", no plus and minus: nothing here may look like
   something Triglosa sells. */

import { CLOUD_SERVICES, LOCAL_SERVERS, ONLINE, presetOf } from "../setup.js";
import { MODEL_HELP_URL } from "../updates.js";
import { currentSystem, onPhone } from "../system.js";
import { appVersion, copyText } from "../platform/env.js";
import { element, reportOn } from "./elements.js";

const OPENROUTER = "https://openrouter.ai";
const OPENROUTER_KEYS = "https://openrouter.ai/settings/keys";
const OPENROUTER_PRIVACY = "https://openrouter.ai/settings/privacy";

/* A way, by its name alone. */
function way(key, chosen, title, onPick) {
  const node = element("button", "setup-choice");
  node.type = "button";
  node.dataset.way = key;
  node.setAttribute("aria-pressed", String(chosen === key));
  node.append(element("b", null, title));
  node.addEventListener("click", () => onPick(key));
  return node;
}

/* What a way is good and bad at, always in view. */
const lineOf = (text) => element("p", "setup-line", text);

/* How a way is set up: the model it filled in and its steps, in a fold of
   its own, open until the reader folds it away, which is kept. The model
   comes after the steps, beside the free one to try. */
function guide(text, { title, model }, current, parts, folded, onFold) {
  const box = element("details", "setup-steps");
  box.open = !folded;
  /* The page's own opening announces itself too, and is no choice of the
     reader's. */
  box.addEventListener("toggle", () => {
    if (box.open === folded) onFold(!box.open);
  });
  box.append(element("summary", null, text.setupGuide));
  const list = element("ol");
  for (const step of parts) {
    const li = element("li");
    li.append(...step);
    list.append(li);
  }
  box.append(list, element("p", null, text.setupRecommended(title, current === model)));
  return box;
}

/* A model to put into the field: its button only while another stands
   there, whichever that is. */
function takeButton(label, model, settings, onChange) {
  if (settings.model === model) return [];
  const take = element("button", null, label);
  take.type = "button";
  take.addEventListener("click", () => onChange({ ...settings, model }));
  return [take];
}

/* Whether the help fold stands open, in this window only. */
let helpOpen = false;

export function modelSetup({ text, settings, onChange, link }) {
  const root = element("div", "model-setup");
  const chosen = settings.way;
  const foldGuide = (guideFolded) => onChange({ ...settings, guideFolded });
  const choices = element("div", "setup-choices");
  choices.setAttribute("role", "group");
  const below = element("div", "setup-below");
  const more = element("p", "hint");
  more.append(...text.setupMore((word) => link(word, MODEL_HELP_URL)));
  const chatbot = element("p", "hint", text.setupChatbot);
  /* The prompt is not shown: it is read where it is pasted. */
  const copy = element("button", null, text.setupPromptCopy);
  copy.type = "button";
  copy.addEventListener("click", () => reportOn(copy, async () => copyText(await helpPrompt(text)), text.copied));
  /* Where to read more, and the prompt's button right under the sentence
     that offers it: a fold above the ways, shut until opened, and open
     past the redraw every change causes while this window stands. */
  const help = element("details", "setup-help");
  help.open = helpOpen;
  help.addEventListener("toggle", () => { helpOpen = help.open; });
  const inside = element("div", "setup-prompt");
  /* First what kinds of model there are, what each is good at, and the
     one thing every model must allow — worded for the system. */
  inside.append(element("p", "hint", text.setupKinds), more, chatbot, copy);
  help.append(element("summary", null, text.setupHelp), inside);
  /* The question the two ways answer, between the help and the ways. */
  const question = element("p", "hint group-hint setup-question", `${text.modelQuestion} ${text.modelWays}`);
  root.append(help, question, choices, below);

  /* What the way in use holds is put by, and the chosen one's brought
     back: what it held, or its preset where it never held an address. */
  const pick = (key) => {
    if (key === chosen) return;
    const ways = { ...settings.ways };
    if (chosen) ways[chosen] = { endpoint: settings.endpoint, model: settings.model };
    const held = ways[key]?.endpoint ? ways[key] : presetOf(key);
    onChange({ ...settings, way: key, ways, endpoint: held.endpoint, model: held.model });
  };

  choices.append(
    way("online", chosen, text.setupOnline, pick),
    way("own", chosen, text.setupOwn, pick),
  );

  if (chosen === "online") {
    const box = guide(text, ONLINE, settings.model, text.setupOnlineSteps(
      (word) => link(word, OPENROUTER),
      (word) => link(word, OPENROUTER_KEYS),
      (word) => link(word, OPENROUTER_PRIVACY),
    ), settings.guideFolded, foldGuide);
    /* The recommended model back, from the free one or any other typed in,
       and the free model, for a try before any credit. */
    box.append(...takeButton(text.setupOnlinePaidTake, ONLINE.model, settings, onChange));
    const free = element("div", "setup-free");
    free.append(element("p", null, text.setupOnlineFree(ONLINE.free.title)),
      ...takeButton(text.setupOnlineFreeTake, ONLINE.free.model, settings, onChange));
    box.append(free);
    below.append(lineOf(text.setupOnlineLine), box);
  }

  return root;
}

const SYSTEM_NAMES = { mac: "macOS", windows: "Windows", ios: "iOS" };

/* What a chatbot needs to help with the fields: what holds for every reader
   of this system and version, with the fields named as this window names
   them. Nothing that is set — the address, the model, the key — goes along. */
export async function helpPrompt(text) {
  const computer = !onPhone();
  return text.setupPrompt({
    app: ["Triglosa", await appVersion()].filter(Boolean).join(" "),
    system: SYSTEM_NAMES[currentSystem()] || SYSTEM_NAMES.mac,
    computer,
    servers: (computer ? [...CLOUD_SERVICES, ...LOCAL_SERVERS] : CLOUD_SERVICES).map(({ name, endpoint }) => `${name} (${endpoint})`),
    url: MODEL_HELP_URL,
    n: {
      page: text.groupModel,
      online: text.setupOnline,
      own: text.setupOwn,
      endpoint: text.endpoint,
      model: text.model,
      apiKey: text.apiKey,
      test: text.testConnection,
    },
  });
}
