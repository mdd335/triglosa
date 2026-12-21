/* The first steps, drawn: an example of what a reading looks like, where the
   app is found, the two things to set, how to start, on a Mac the permission
   that is optional, and the one question the app asks once. Only what
   somebody who never read the README needs, in the wording of the system
   they are on. Each step that sends the reader to the settings says
   "settings" as a link to the page it is on, as a question mark's card does
   (author 2026-12-08); `onSettings(page)` opens it.

   `icon` is the address of the app's icon, which the window hands in; `key`
   is the shortcut as its field shows it, empty where none is set;
   `permission` is whether macOS has granted the one for reading text out of
   other programs, `pane` the name System Settings gives it on this system
   (see `accessibilityAccess`); `hidden` is whether the reader asked not to see this at
   every start; `example` the example's drawing, built by the window
   (example-view.js); `consent` whether the reader allowed the anonymous
   count, `asking` whether the question stands (in the first steps' own
   window, every time), and `answered` whether the reader answered here;
   `atLogin` (`{ read, write }`), where given, draws the switch for starting
   with the computer under the steps — turned on at the very first opening
   (first-steps.js), so that the reader sees it and can turn it off. */

import { buttonRow, element, loginField, rowButton } from "./elements.js";
import { icon as symbol } from "./icons.js";

function link(word, onClick) {
  const node = element("a", "text-link", word);
  node.href = "#";
  node.addEventListener("click", (event) => {
    event.preventDefault();
    onClick();
  });
  return node;
}

/* The last two open with what they are about: the others are short enough
   to say it themselves. */
function step(body, title) {
  const item = element("li");
  if (title) item.append(title, " ");
  item.append(...[].concat(body));
  return item;
}

/* The question about the anonymous count, in the window that asks it: what
   would be sent, in the words the settings use for it, and two answers of
   equal weight. Answered, one line says what now holds and where it is
   changed. */
function consentBox(text, { consent, asking, answered }, onConsent, onPrivacy, about) {
  const words = text.welcome.stats;
  if (answered) {
    const done = element("p", "welcome-consent-done");
    done.append(...(consent ? words.yesDone : words.noDone)(about));
    return done;
  }
  if (!asking) return null;
  const box = element("div", "welcome-consent");
  const body = element("p", "welcome-consent-body", `${text.statsHint} `);
  body.append(...words.change(about), " ", ...text.statsPrivacy((word) => link(word, onPrivacy)));
  /* The heart and the sentence why, as the settings have them. */
  const question = element("p", "welcome-consent-question", words.question);
  question.prepend(symbol("heart"));
  box.append(question, element("p", "welcome-consent-why", text.statsWhy), body);
  /* Side by side as one row, the yes last as on every other pair. */
  box.append(buttonRow([
    rowButton(words.no, "close", () => onConsent(false)),
    rowButton(words.yes, "done", () => onConsent(true)),
  ], "welcome-consent-buttons"));
  return box;
}

export function welcomeView({ text, system, icon, key, permission, pane = "override", hidden, example = null, consent = null, asking = false, answered = false, atLogin = null },
                            { onHide, onSettings, onClose, onReadme, onConsent = () => {}, onPrivacy = () => {} }) {
  const words = text.welcome;
  const at = (page) => (word) => link(word, () => onSettings(page));
  const sheet = element("div", "welcome-sheet");
  if (icon) {
    const picture = element("img", "welcome-icon");
    picture.src = icon;
    picture.alt = "";
    sheet.append(picture);
  }
  sheet.append(element("h1", null, words.heading));

  /* What it all comes to, before anything is set up: a reading, with the
     line saying what it is first. */
  if (example) sheet.append(element("p", "welcome-example-hint", words.exampleHint), example);

  sheet.append(element("p", "label", words.steps));

  /* Without the permission the shortcut reads what was copied, so that is
     what the step says to do. */
  const copies = system !== "windows" && !permission;
  const press = copies ? words.start.copy : words.start.select;
  const [pressed, shortcut] = key
    ? [element("strong", null, key), words.start.change]
    : [words.start.noKey, words.start.set];
  const start = [...press(pressed), " ", ...shortcut(at("shortcuts")), " ", words.start.cards];

  const steps = element("ol", "welcome-steps");
  steps.append(
    step(text.welcomeFind),
    step(words.languages(at("languages"))),
    step(text.welcomeModel(at("model"))),
    step(start, words.start.title),
  );
  if (copies) steps.append(step(words.permission.body(at("reading"), text.permissionNames[pane]), words.permission.title));

  const consentNode = consentBox(text, { consent, asking, answered }, onConsent, onPrivacy, at("about"));

  const more = element("p", "welcome-more");
  more.append(...words.more((word) => link(word, onReadme)));

  const hide = element("label", "welcome-hide");
  const box = element("input");
  box.type = "checkbox";
  box.checked = !!hidden;
  box.addEventListener("change", () => onHide(box.checked));
  hide.append(box, element("span", null, words.hide));

  /* The box on a line of its own, the way on to the vocabulary under it:
     the settings are reached through each step's link, and the window's
     own close button hides the window, first steps and all (author
     2026-12-08). */
  const foot = element("div", "welcome-foot");
  foot.append(hide, buttonRow([rowButton(words.vocabulary, "vocabulary", () => onClose())]));

  const login = atLogin ? [loginField(text, atLogin, { boxed: true })] : [];
  sheet.append(steps, ...login, ...(consentNode ? [consentNode] : []), more, foot);
  return sheet;
}
