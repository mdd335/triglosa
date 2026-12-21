import test from "node:test";
import assert from "node:assert";
import { deviceFile, fileName, laidOver, needsWriting, newDevice, readDeviceFile, stampedSettings } from "../../src/sync.js";
import { emptyMemory, withWord, withoutWord } from "../../src/memory.js";
import { normalizeSettings } from "../../src/settings.js";
import { syncNeedsAttention, syncOnce } from "../../src/platform/sync.js";
import { createMemoryStore } from "../../src/platform/memory.js";
import { createSchedule, GRADES } from "../../src/schedule.js";

const settingsOf = (raw = {}) => normalizeSettings({ languages: ["de", "es"], ...raw });
const file = (device, { memory = emptyMemory(), settings = settingsOf(), since = 1, now = 100 } = {}) =>
  ({ name: fileName(device), text: JSON.stringify(deviceFile({ device, system: "mac", since, memory, settings, now })) });

test("a device's file says who wrote it and is read back; anything else in the folder is passed over", () => {
  const memory = withWord(emptyMemory(), { language: "es", word: "fianza", now: 1 });
  const read = readDeviceFile(file("phone", { memory }).text);
  assert.strictEqual(read.device, "phone");
  assert.strictEqual(read.written, 100);
  assert.deepStrictEqual(read.memory, memory);
  for (const text of ["", "{", "{}", JSON.stringify({ app: "Triglosa", format: 0, device: "x" }), "[1,2]"]) {
    assert.strictEqual(readDeviceFile(text), null, text);
  }
  /* A newer version's file is not read, but known as such. */
  assert.deepStrictEqual(readDeviceFile(JSON.stringify({ app: "Triglosa", format: 99, device: "x" })), { newer: true });
  const result = laidOver({ memory: emptyMemory(), settings: settingsOf(),
    files: [{ name: "x.json", text: JSON.stringify({ app: "Triglosa", format: 99, device: "x" }) }], own: { device: "mac", since: 1, written: 0 } });
  assert.strictEqual(result.newer, true);
  assert.deepStrictEqual(result.others, []);
});

test("a device's name is random and says nothing about it", () => {
  const one = newDevice();
  assert.match(one, /^[a-z2-9]{12}$/);
  assert.notStrictEqual(one, newDevice());
});

test("the other devices' words are laid over this one's; its own file is passed over", () => {
  const mine = withWord(emptyMemory(), { language: "es", word: "fianza", now: 1 });
  const theirs = withWord(withoutWord(mine, "es", "fianza", 5), { language: "es", word: "aval", now: 6 });
  const result = laidOver({
    memory: mine,
    settings: settingsOf(),
    files: [file("mac", { memory: mine, now: 50 }), file("phone", { memory: theirs }), { name: "notes.txt", text: "hello" }],
    own: { device: "mac", since: 1, written: 50 },
  });
  assert.strictEqual(result.memory.words["es:fianza"].removed, true);
  assert.ok(result.memory.words["es:aval"]);
  assert.deepStrictEqual(result.others.map((one) => one.device), ["phone"]);
  assert.strictEqual(result.taken, false);
  assert.ok(result.mine);
});

test("a copy a service made of this device's file is laid over and named to take away", () => {
  const older = withWord(emptyMemory(), { language: "es", word: "aval", now: 3 });
  const result = laidOver({
    memory: emptyMemory(),
    settings: settingsOf(),
    files: [{ ...file("mac", { memory: older }), name: "mac (1).json" }],
    own: { device: "mac", since: 1, written: 50 },
  });
  assert.ok(result.memory.words["es:aval"]);
  assert.deepStrictEqual(result.strays, ["mac (1).json"]);
});

test("another device writing under this one's name is found, and its words kept", () => {
  const theirs = withWord(emptyMemory(), { language: "es", word: "aval", now: 3 });
  const result = laidOver({
    memory: emptyMemory(),
    settings: settingsOf(),
    files: [file("mac", { memory: theirs, now: 70 })],
    own: { device: "mac", since: 1, written: 50 },
  });
  assert.strictEqual(result.taken, true);
  assert.ok(result.memory.words["es:aval"]);
});

test("a shared setting changed is stamped; one laid over from another device keeps its stamp", () => {
  const before = settingsOf();
  const after = stampedSettings(before, { ...before, levels: { es: "C1" } }, 1000);
  assert.strictEqual(after.sync.stamps.languages, 1000);
  assert.strictEqual(after.sync.stamps.learning, undefined);
  /* What is not shared stamps nothing: the underline, a story's length,
     the sections a reading shows. */
  for (const other of [{ underline: false }, { learn: { ...before.learn, practiceSentences: 9 } }, { show: { verbs: "never", terms: "all" } }]) {
    assert.deepStrictEqual(stampedSettings(before, { ...before, ...other }, 1000).sync.stamps, {});
  }
  /* A clock behind still stamps after the last stamp. */
  assert.strictEqual(stampedSettings(after, { ...after, levels: { es: "C2" } }, 10).sync.stamps.languages, 1001);
  const laid = { ...after, levels: { es: "A2" }, sync: { ...after.sync, stamps: { ...after.sync.stamps, languages: 5000 } } };
  assert.strictEqual(stampedSettings(after, laid, 9000).sync.stamps.languages, 5000);
  /* A window that read the file before a sync laid that over, saving
     something else: what the sync wrote stays. */
  const stale = stampedSettings(laid, { ...after, underline: false }, 9500);
  assert.strictEqual(stale.levels.es, "A2");
  assert.strictEqual(stale.sync.stamps.languages, 5000);
  assert.strictEqual(stale.underline, false);
});

test("the shared settings changed last win, group by group, and only those", () => {
  const mine = stampedSettings(settingsOf(), settingsOf({ levels: { es: "B2" }, underline: false }), 200);
  const phone = stampedSettings(settingsOf(), settingsOf({ levels: { es: "C1" }, learn: { autoHide: false, cardExamples: false } }), 300);
  const result = laidOver({ memory: emptyMemory(), settings: mine, files: [file("phone", { settings: phone })], own: { device: "mac", since: 1, written: 0 } });
  assert.strictEqual(result.settings.levels.es, "C1");
  assert.strictEqual(result.settings.learn.autoHide, false);
  assert.strictEqual(result.settings.learn.cardExamples, false, "examples on new cards shared with the learning rules");
  assert.strictEqual(result.settings.underline, false);
  assert.strictEqual(result.settings.sync.stamps.languages, 300);
  /* Older on the phone: this device keeps its own. */
  const older = laidOver({ memory: emptyMemory(), settings: phone, files: [file("mac", { settings: mine })], own: { device: "phone", since: 1, written: 0 } });
  assert.strictEqual(older.settings.levels.es, "C1");
});

test("a device joining takes the reader's settings from the device that synced first", () => {
  const first = settingsOf({ languages: ["de", "es", "fr"], levels: { es: "C1" } });
  const joining = settingsOf({ languages: ["en", "es"] });
  const joined = laidOver({ memory: emptyMemory(), settings: joining, files: [file("mac", { settings: first, since: 10 })], own: { device: "phone", since: 20, written: 0 } });
  assert.deepStrictEqual(joined.settings.languages, ["de", "es", "fr"]);
  const kept = laidOver({ memory: emptyMemory(), settings: first, files: [file("phone", { settings: joining, since: 20 })], own: { device: "mac", since: 10, written: 0 } });
  assert.deepStrictEqual(kept.settings.languages, ["de", "es", "fr"]);
});

test("a device's changes made before it began syncing do not beat the device syncing longer", () => {
  const mac = stampedSettings(settingsOf(), settingsOf({ levels: { es: "B1" } }), 100);
  /* The iPhone chose A2 in its first steps at 5000, then turned sync on at 6000. */
  const phone = stampedSettings(settingsOf(), settingsOf({ levels: { es: "A2" } }), 5000);
  const joined = laidOver({ memory: emptyMemory(), settings: phone, files: [file("mac", { settings: mac, since: 50 })], own: { device: "phone", since: 6000, written: 0 } });
  assert.strictEqual(joined.settings.levels.es, "B1");
  const kept = laidOver({ memory: emptyMemory(), settings: mac, files: [file("phone", { settings: phone, since: 6000 })], own: { device: "mac", since: 50, written: 0 } });
  assert.strictEqual(kept.settings.levels.es, "B1");
  /* After sync is on, a change on the iPhone wins. */
  const changed = stampedSettings(joined.settings, { ...joined.settings, levels: { es: "B2" } }, 7000);
  const won = laidOver({ memory: emptyMemory(), settings: mac, files: [file("phone", { settings: changed, since: 6000 })], own: { device: "mac", since: 50, written: 0 } });
  assert.strictEqual(won.settings.levels.es, "B2");
  /* Turned off and on again: the device keeps its first moment, so what it
     changed since still counts, and what it changed before still does not. */
  const again = laidOver({ memory: emptyMemory(), settings: changed, files: [file("mac", { settings: mac, since: 50 })], own: { device: "phone", since: 6000, written: 0 } });
  assert.strictEqual(again.settings.levels.es, "B2");
  /* A device that never chose anything has no stamps and takes the other's. */
  const blank = laidOver({ memory: emptyMemory(), settings: settingsOf(), files: [file("mac", { settings: mac, since: 50 })], own: { device: "phone", since: 6000, written: 0 } });
  assert.strictEqual(blank.settings.levels.es, "B1");
});

test("a device's file is written only where it holds something else", () => {
  const memory = withWord(emptyMemory(), { language: "es", word: "fianza", now: 1 });
  const settings = settingsOf();
  const mine = readDeviceFile(file("mac", { memory, settings }).text);
  assert.strictEqual(needsWriting(null, memory, settings), true);
  assert.strictEqual(needsWriting(mine, memory, settings), false);
  assert.strictEqual(needsWriting(mine, withWord(memory, { language: "es", word: "aval", now: 2 }), settings), true);
  assert.strictEqual(needsWriting(mine, memory, stampedSettings(settings, { ...settings, levels: { es: "C2" } }, 5)), true);
});

/* Two devices through one folder, as the app syncs: each with its own
   vocabulary, settings and state, the folder a map of files. */

function folder() {
  const files = new Map();
  return {
    files,
    place: () => ({
      list: async () => [...files].map(([name, text]) => ({ name, text })),
      write: async (name, text) => void files.set(name, text),
      remove: async (name) => void files.delete(name),
    }),
  };
}

function device(settings) {
  let memoryText = "";
  let saved = normalizeSettings(settings);
  let state = {};
  let told = 0;
  const store = createMemoryStore({ read: async () => memoryText, write: async (text) => { memoryText = text; } });
  const app = {
    load: async () => saved,
    save: async (next, { merging } = {}) => (saved = merging ? normalizeSettings(next) : normalizeSettings(stampedSettings(saved, normalizeSettings(next)))),
    readState: async () => state,
    writeState: async (next) => { state = next; },
    told: async () => { told += 1; },
  };
  return { store, app, settings: () => saved, state: () => state, told: () => told };
}

test("two devices through one folder end with the same words, every answer and the newer settings", async () => {
  const schedule = await createSchedule();
  const shared = folder();
  const sync = { on: true, place: "folder", folder: "/x" };
  const mac = device({ languages: ["de", "es"], levels: { es: "B2" }, sync });
  const phone = device({ languages: ["de", "es"], sync });
  const run = (one, at) => syncOnce({ store: one.store, place: shared.place, schedule, now: () => at, app: one.app });
  await mac.store.change((memory) => withWord(memory, { language: "es", word: "fianza", note: "", state: "learning", now: 10 }));
  assert.strictEqual((await run(mac, 100)).ok, true);
  assert.strictEqual(shared.files.size, 1);
  await run(phone, 200);
  assert.ok((await phone.store.load()).words["es:fianza"], "the Mac's word on the phone");
  assert.strictEqual(phone.settings().levels.es, "B2", "the phone takes the Mac's levels: the Mac syncs longer");
  /* Answered on both, apart. */
  const answer = (one, grade, at) => one.store.change((memory) => {
    const entry = memory.words["es:fianza"];
    const card = entry.cards?.recognize || schedule.fresh("es:fianza:recognize", at);
    return withWord(memory, { language: "es", word: entry.word, cards: { ...entry.cards, recognize: schedule.answered(card, grade, at) }, now: at });
  });
  await answer(mac, GRADES.right, 300);
  await answer(phone, GRADES.wrong, 310);
  await phone.app.save({ ...phone.settings(), learn: { ...phone.settings().learn, autoHide: false } });
  await run(mac, 400);
  await run(phone, 500);
  await run(mac, 600);
  const onMac = (await mac.store.load()).words["es:fianza"];
  const onPhone = (await phone.store.load()).words["es:fianza"];
  assert.deepStrictEqual(onMac.cards.recognize.log.map(([time]) => time), [300, 310]);
  assert.deepStrictEqual(onMac.cards, onPhone.cards);
  assert.strictEqual(mac.settings().learn.autoHide, false, "the phone's newer setting on the Mac");
  assert.strictEqual(shared.files.size, 2);
  assert.deepStrictEqual(mac.state().others.map((one) => one.device), [phone.state().device]);
  /* Nothing new: nothing written, in the folder or on the device, and no
     window told to draw again. */
  const before = new Map(shared.files);
  let told = 0;
  await phone.store.onChanged(() => told++);
  await run(phone, 700);
  await run(phone, 800);
  assert.deepStrictEqual(shared.files, before);
  assert.strictEqual(told, 0);
});

/* A sync with nothing new must leave the pages alone: told every minute,
   each drew itself anew under the reader's finger. */
test("devices that set a language's level apart before syncing settle on one, and no later sync tells the pages", async () => {
  const schedule = await createSchedule();
  const sync = { on: true, place: "folder", folder: "/x" };
  const older = (text) => {
    const file = JSON.parse(text);
    delete file.settings.languages.value.moreLanguages;
    delete file.settings.learning.value.cardExamples;
    file.settings.learning.value.languages = { es: { direction: "recognize" } };
    return JSON.stringify(file);
  };
  for (const [written, levels] of [[(text) => text, { es: "A2" }], [older, { es: "B2" }]]) {
    const shared = folder();
    const place = () => ({ ...shared.place(), write: async (name, text) => void shared.files.set(name, written(text)) });
    const mac = device({ languages: ["de", "es"], levels: { es: "B2" }, sync: { ...sync, stamps: { languages: 40 } } });
    const phone = device({ languages: ["de", "es"], levels, sync: { ...sync, stamps: { languages: 50 } } });
    const run = (one, at) => syncOnce({ store: one.store, place, schedule, now: () => at, app: one.app });
    await run(mac, 100);
    await run(phone, 200);
    assert.strictEqual(phone.settings().levels.es, "B2", "the Mac syncs longer");
    const told = phone.told();
    for (const at of [300, 400, 500]) {
      await run(mac, at);
      await run(phone, at + 50);
    }
    assert.strictEqual(phone.told(), told);
    assert.strictEqual(mac.told(), 0);
    /* A change made on either once both sync still reaches the other. */
    await phone.app.save({ ...phone.settings(), levels: { es: "C1" } });
    await run(phone, 600);
    await run(mac, 700);
    assert.strictEqual(mac.settings().levels.es, "C1");
  }
});

test("a folder that cannot be reached is a fault the settings can name, and nothing is lost", async () => {
  const schedule = await createSchedule();
  const one = device({ languages: ["de", "es"], sync: { on: true, place: "folder", folder: "" } });
  await one.store.change((memory) => withWord(memory, { language: "es", word: "aval", now: 1 }));
  const failing = () => ({ list: async () => { const error = new Error("folder: gone"); error.kind = "folder"; throw error; } });
  const state = await syncOnce({ store: one.store, place: failing, schedule, now: () => 5, app: one.app });
  assert.strictEqual(state.ok, false);
  assert.strictEqual(state.fault, "folder");
  /* No folder chosen yet is a fault of its own, named so. */
  const none = await syncOnce({ store: one.store, schedule, now: () => 6, app: one.app });
  assert.strictEqual(none.fault, "nofolder");
  assert.ok((await one.store.load()).words["es:aval"]);
});

test("a device's own file held back by iCloud is said: at once for want of room, after ten minutes for anything else", async () => {
  const schedule = await createSchedule();
  const shared = folder();
  const one = device({ languages: ["de", "es"], sync: { on: true, place: "folder", folder: "/x" } });
  let held = "waiting";
  const place = (settings) => ({ ...shared.place(settings), held: async () => held });
  const run = (at) => syncOnce({ store: one.store, place, schedule, now: () => at, app: one.app });
  const minute = 60000;
  /* Just written, not up yet: as after every change, nothing said. */
  assert.strictEqual((await run(0)).warning, undefined);
  assert.strictEqual((await run(9 * minute)).warning, undefined);
  assert.strictEqual((await run(10 * minute)).warning, "unsent");
  /* Up at last: the warning and the moment it was first seen go. */
  held = "";
  const up = await run(11 * minute);
  assert.strictEqual(up.warning, undefined);
  assert.strictEqual(up.unsent, undefined);
  /* Held back again later: counted anew from then. */
  held = "waiting";
  assert.strictEqual((await run(20 * minute)).warning, undefined);
  assert.strictEqual((await run(29 * minute)).warning, undefined);
  held = "quota";
  assert.strictEqual((await run(30 * minute)).warning, "quota");
  /* A place that cannot tell, as a folder of the reader's on Windows. */
  const plain = await syncOnce({ store: one.store, place: shared.place, schedule, now: () => 60 * minute, app: one.app });
  assert.strictEqual(plain.warning, undefined);
});

test("further learned languages travel with the languages; a device that sends none leaves them", () => {
  const mine = settingsOf({ languages: ["de", "es", "en"], moreLanguages: ["fr"] });
  const phone = stampedSettings(mine, settingsOf({ languages: ["de", "es", "en"], moreLanguages: ["it", "fr"] }), 300);
  const result = laidOver({ memory: emptyMemory(), settings: mine, files: [file("phone", { settings: phone })], own: { device: "mac", since: 1, written: 0 } });
  assert.deepStrictEqual(result.settings.moreLanguages, ["it", "fr"]);
  const older = { ...phone, sync: phone.sync };
  const text = JSON.parse(file("phone", { settings: older }).text);
  delete text.settings.languages.value.moreLanguages;
  const kept = laidOver({ memory: emptyMemory(), settings: mine, files: [{ name: fileName("phone"), text: JSON.stringify(text) }], own: { device: "mac", since: 1, written: 0 } });
  assert.deepStrictEqual(kept.settings.moreLanguages, ["fr"]);
});

test("this device's cards say their meanings' language before another device's first language comes in", async () => {
  const { withCard } = await import("../../src/memory.js");
  const mine = withCard(emptyMemory(), { language: "es", word: "la fianza", card: { meanings: [{ text: "die Kaution", note: "" }] }, now: 1 });
  const theirs = withCard(emptyMemory(), { language: "es", word: "el cajón", card: { meanings: [{ text: "drawer", note: "" }] }, now: 2 });
  const english = { ...settingsOf({ languages: ["en", "es"] }), sync: { stamps: { languages: 50 } } };
  const result = laidOver({
    memory: mine,
    settings: settingsOf(),
    files: [file("phone", { memory: theirs, settings: english })],
    own: { device: "mac", since: 1, written: 0 },
  });
  assert.deepStrictEqual(result.settings.languages, ["en", "es"]);
  assert.strictEqual(result.memory.words["es:la fianza"].meaningLanguage, "de", "made here under German");
  assert.strictEqual(result.memory.words["es:el cajón"].meaningLanguage, "en", "from a device that says none: the language shared");
});

test("this device's own file found older than what it wrote is its own copy gone behind: laid over, not a new identity", () => {
  const older = withWord(emptyMemory(), { language: "es", word: "aval", now: 3 });
  const result = laidOver({
    memory: withWord(emptyMemory(), { language: "es", word: "fianza", now: 4 }),
    settings: settingsOf(),
    files: [file("mac", { memory: older, now: 40 })],
    own: { device: "mac", since: 1, written: 50 },
  });
  assert.strictEqual(result.taken, false);
  assert.ok(result.memory.words["es:aval"]);
  assert.strictEqual(needsWriting(result.mine, result.memory, result.settings), true);
});

test("a service's copies of another device's file show as one device, the newest change", () => {
  const result = laidOver({
    memory: emptyMemory(),
    settings: settingsOf(),
    files: [file("phone", { now: 90 }), { ...file("phone", { now: 20 }), name: "phone (conflicted copy).json" }, { ...file("phone", { now: 20 }), name: "phone-LAPTOP.json" }],
    own: { device: "mac", since: 1, written: 0 },
  });
  assert.deepStrictEqual(result.others.map((one) => [one.device, one.written]), [["phone", 90]]);
});

test("another device's file written half, empty or not yet downloaded is said as unread; a stranger's file is not", async () => {
  const schedule = await createSchedule();
  const shared = folder();
  const one = device({ languages: ["de", "es"], sync: { on: true, place: "folder", folder: "/x" } });
  let extra = [];
  const place = (settings) => {
    const base = shared.place(settings);
    return { ...base, list: async () => [...(await base.list()), ...extra] };
  };
  const run = (at) => syncOnce({ store: one.store, place, schedule, now: () => at, app: one.app });
  for (const broken of [
    { name: "abcdefghijkm.json", text: '{"app":"Triglosa","dev' },
    { name: "abcdefghijkm.json", text: "" },
    { name: "abcdefghijkm (Conflicted copy of DESKTOP 2026-12-06).json", text: "\u0000\u0000" },
    { name: "abcdefghijkm-DESKTOP.json", text: "not json" },
  ]) {
    extra = [{ ...broken, unread: false }];
    assert.strictEqual((await run(1)).warning, "unread", broken.name);
  }
  extra = [{ name: "notes.json", text: "", unread: false }, { name: "package-lock.json", text: "{", unread: false }];
  assert.strictEqual((await run(2)).warning, undefined);
  const own = (await one.app.readState()).device;
  extra = [{ name: `${own}.json`, text: "", unread: false }];
  assert.strictEqual((await run(3)).warning, undefined);
});

test("a device's file that cannot be read right now is said, and goes once it can", async () => {
  const schedule = await createSchedule();
  const shared = folder();
  const one = device({ languages: ["de", "es"], sync: { on: true, place: "folder", folder: "/x" } });
  let unread = true;
  const place = (settings) => {
    const base = shared.place(settings);
    return { ...base, list: async () => [...(await base.list()), { name: "other.json", text: "", unread }] };
  };
  const run = (at) => syncOnce({ store: one.store, place, schedule, now: () => at, app: one.app });
  const first = await run(1);
  assert.strictEqual(first.ok, true);
  assert.strictEqual(first.warning, "unread");
  unread = false;
  assert.strictEqual((await run(2)).warning, undefined);
});

test("syncing that keeps failing is marked: a fault from the second sync in a row, a file not read from the fifth, iCloud full at once; one good sync clears it", async () => {
  const schedule = await createSchedule();
  const shared = folder();
  const one = device({ languages: ["de", "es"], sync: { on: true, place: "folder", folder: "/x" } });
  let broken = true;
  let held = "";
  let unread = false;
  const place = (settings) => ({
    ...shared.place(settings),
    list: async () => {
      if (broken) throw Object.assign(new Error("folder: gone"), { kind: "folder" });
      const files = await shared.place(settings).list();
      return unread ? [...files, { name: "zzzzzzzz.json", unread: true }] : files;
    },
    held: async () => held,
  });
  const run = async (at) => syncNeedsAttention(await syncOnce({ store: one.store, place, schedule, now: () => at, app: one.app }));
  assert.strictEqual(syncNeedsAttention({}), false, "never synced yet");
  assert.strictEqual(await run(1), false, "one fault alone is a moment offline");
  assert.strictEqual(await run(2), true);
  broken = false;
  assert.strictEqual(await run(3), false, "a good sync clears it");
  unread = true;
  for (let at = 4; at < 8; at++) assert.strictEqual(await run(at), false, `a file not read, sync ${at - 3}`);
  assert.strictEqual(await run(8), true, "the fifth sync in a row with a file not read");
  unread = false;
  held = "quota";
  assert.strictEqual(await run(9), true, "iCloud full at once");
  held = "";
  assert.strictEqual(await run(10), false);
});
