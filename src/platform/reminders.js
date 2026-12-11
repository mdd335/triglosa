/* The phone's reminders of due cards, handed to the system
   (ios/Reminders.swift through the shell's route to the phone's Swift).
   What they say and when is worked out in ../reminders.js. Elsewhere
   nothing is reminded of: a computer has its menu bar and window. */

import { insideApp, onDesktop, shell } from "./env.js";

const onAPhone = () => insideApp() && !onDesktop();

async function ask(route, body = "") {
  if (!onAPhone()) return "";
  const answer = await shell("apple_translation", { route, body }).catch(() => null);
  return answer?.status === 200 ? String(answer.text || "") : "";
}

/* The plan laid down in place of the last: `{ badge, notes }`. `allow`:
   the reader has just turned a reminder on, and the system may ask them
   for leave. Answers "granted", "denied", "off", or "" where there is no
   phone. */
export function layReminders(plan, { allow = false } = {}) {
  return ask("/reminders", JSON.stringify({
    badge: plan.badge,
    notes: plan.notes.map((note) => ({ at: note.at, body: note.alert ? note.body || "" : "", badge: note.badge ?? null })),
    ask: allow,
  }));
}

/* Whether a reminder was tapped since this was last asked: the app then
   opens at the reviews. */
export async function wasReminded() {
  return (await ask("/reminded")) === "1";
}

/* The system asked for leave to remind, as a reminder is turned on: one
   question, for the symbol's number and the notes alike. Answers
   "granted" or "denied". */
export const allowReminders = () => layReminders({ badge: 0, notes: [] }, { allow: true });
