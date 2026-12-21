/* The iPhone app, built and put on the phone that is connected.

     node scripts/ios.mjs            build, sign with the reader's own team, install
     node scripts/ios.mjs --build    build only
     node scripts/ios.mjs --store    build for release, for App Store Connect; installs nothing
     node scripts/ios.mjs --simulator   build for the simulator and install it in the one running
     node scripts/ios.mjs --device=<udid>   install on that phone, by cable or Wi-Fi
     node scripts/ios.mjs --install   install the last build again, without building

   Needs Xcode itself, not only the command line tools, signed in with an
   Apple ID (Settings → Accounts), and the phone in developer mode. The team
   is the Developer ID's where there is one, the paid team that holds the
   app's identifier, otherwise the one of the development certificate Xcode
   made for that account; APPLE_DEVELOPMENT_TEAM names another.

   The Mac's own build runs on the command line tools, and stays there: the
   active developer directory is not switched. Tauri starts `xcodebuild`
   without this process's environment, so the two tools it calls are put in
   front of the path as small scripts that name Xcode themselves. */

import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { signingIdentity, teamOf } from "./signing.mjs";
import { writeSymbols } from "./ios-symbols.mjs";
import { onnxRuntimeFor } from "./onnxruntime-ios.mjs";

/* The icon's looks besides the app's own, by the name each has in the
   asset catalogue (Translation.swift names them too). */
const ALTERNATE_ICONS = { "dark-warm": "AppIcon-DarkWarm", "light-warm": "AppIcon-LightWarm", "light-cool": "AppIcon-LightCool" };

/* The share menu's list under the apps. */
const ACTION = "com.apple.ui-services";
/* The App Group the app shares with the sheet: the settings, the word
   memory and the key (src-tauri/src/mobile.rs, GROUP). */
const GROUP = "group.de.mdd335.triglosa";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const xcode = process.env.XCODE_DEVELOPER_DIR || "/Applications/Xcode.app/Contents/Developer";
const store = process.argv.includes("--store");
const simulator = process.argv.includes("--simulator");
const buildOnly = store || simulator || process.argv.includes("--build");
const chosen = process.argv.find((arg) => arg.startsWith("--device="))?.slice("--device=".length) || "";

/* The build number, the app's and every extension's alike (the App Store
   wants them equal): the store's as set in tauri.ios.conf.json, raised for
   every upload; a phone's or the simulator's that number with the minute of
   the build after it, so that it rises with every build. iOS keeps what the
   Control Center shows of a control — down to where the app lay — until the
   extension's number changes: with the same number on every build the
   gallery looked in a folder long gone and drew empty circles. */
const { bundleVersion } = JSON.parse(readFileSync(join(root, "src-tauri/tauri.ios.conf.json"), "utf8")).bundle.iOS;
const buildNumber = store ? bundleVersion : `${bundleVersion}.${Math.floor(Date.now() / 60000)}`;
const numbered = store ? [] : ["--config", JSON.stringify({ bundle: { iOS: { bundleVersion: buildNumber } } })];

function stop(message) {
  console.error(message);
  process.exit(1);
}

if (!existsSync(xcode)) stop(`Xcode is not at ${xcode}. Install it, or name its developer directory in XCODE_DEVELOPER_DIR.`);

/* The word aligner's ONNX Runtime, the phone's or the simulator's. Named in
   the wrappers too: cargo runs in Xcode's build, which has their
   environment, not this one. */
const runtime = await onnxRuntimeFor(simulator ? "simulator" : "device", xcode);
const tools = mkdtempSync(join(tmpdir(), "triglosa-ios-"));
/* A phone the team has not seen yet is registered with it on the way, or
   there is no profile to sign for; and a capability the app newly asks
   for (iCloud's folder, for syncing) is added to the app's identifier and
   its profile made anew — by the developer account signed in to Xcode's
   settings (Accounts). */
const EXTRA = { xcodebuild: " -allowProvisioningDeviceRegistration -allowProvisioningUpdates", xcrun: "" };
for (const tool of ["xcodebuild", "xcrun"]) {
  const file = join(tools, tool);
  writeFileSync(file, `#!/bin/sh\nDEVELOPER_DIR="${xcode}" ORT_LIB_LOCATION="${runtime}" exec /usr/bin/${tool} "$@"${EXTRA[tool]}\n`);
  chmodSync(file, 0o755);
}
const env = { ...process.env, DEVELOPER_DIR: xcode, ORT_LIB_LOCATION: runtime, PATH: `${tools}:${process.env.PATH}` };

function run(command, args, options = {}) {
  const done = spawnSync(command, args, { cwd: root, env, stdio: "inherit", ...options });
  if (done.status !== 0) {
    rmSync(tools, { recursive: true, force: true });
    process.exit(done.status || 1);
  }
}

/* The Developer ID's team, otherwise that of the first development
   certificate in the keychain: its organisational unit. */
function team() {
  if (process.env.APPLE_DEVELOPMENT_TEAM) return process.env.APPLE_DEVELOPMENT_TEAM;
  const paid = teamOf(signingIdentity());
  if (paid) return paid;
  try {
    const certificate = execFileSync("security", ["find-certificate", "-c", "Apple Development", "-p"], { encoding: "utf8" });
    const subject = execFileSync("openssl", ["x509", "-noout", "-subject"], { input: certificate, encoding: "utf8" });
    return subject.match(/OU\s*=\s*([A-Z0-9]{10})/)?.[1] || "";
  } catch {
    return "";
  }
}

/* A phone, never a simulator: one paired over Wi-Fi is listed as
   disconnected until something is asked of it, and devicectl connects it. */
function phone() {
  if (chosen) return chosen;
  const report = join(tools, "devices.json");
  spawnSync("xcrun", ["devicectl", "list", "devices", "--json-output", report], { env, stdio: "ignore" });
  try {
    const devices = JSON.parse(readFileSync(report, "utf8")).result?.devices || [];
    const found = devices.find((device) =>
      device.hardwareProperties?.platform === "iOS" && device.hardwareProperties?.reality !== "simulated"
      && device.connectionProperties?.tunnelState !== "unavailable");
    return found?.hardwareProperties?.udid || found?.identifier || "";
  } catch {
    return "";
  }
}

const signing = team();
if (!signing) {
  stop("No development certificate found. Sign in to Xcode with an Apple ID (Settings → Accounts) "
    + "and let it create one, or set APPLE_DEVELOPMENT_TEAM.");
}
env.APPLE_DEVELOPMENT_TEAM = signing;

if (!existsSync(join(root, "src-tauri/gen/apple"))) run("npx", ["tauri", "ios", "init"]);

/* The generated project starts out with Tauri's own symbol; the app's is
   kept under icons/ios, made from icons/ios-source.png by `tauri icon`. */
const icons = join(root, "src-tauri/icons/ios");
const iconSet = join(root, "src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset");
for (const name of readdirSync(icons)) copyFileSync(join(icons, name), join(iconSet, name));
/* The icons the reader can choose instead (`iconLook`, Translation.swift):
   alternate icons of one size each, named in the app's build settings below. */
for (const [look, name] of Object.entries(ALTERNATE_ICONS)) {
  const set = join(root, `src-tauri/gen/apple/Assets.xcassets/${name}.appiconset`);
  mkdirSync(set, { recursive: true });
  copyFileSync(join(root, `src-tauri/icons/looks/${look}/ios-source.png`), join(set, `${name}.png`));
  writeFileSync(join(set, "Contents.json"), `${JSON.stringify({
    images: [{ filename: `${name}.png`, idiom: "universal", platform: "ios", size: "1024x1024" }],
    info: { author: "xcode", version: 1 },
  }, null, 2)}\n`);
}
/* The app's own Swift — Apple's translation, which a phone's app has to
   carry inside itself — is kept under src-tauri/ios and belongs to the app's
   target. The project is written anew from its description when a file is
   added, so the target knows it. */
const swift = join(root, "src-tauri/ios");
const sources = join(root, "src-tauri/gen/apple/Sources/triglosa");
let added = false;
/* With it the privacy manifest the App Store asks for (PrivacyInfo.xcprivacy):
   nothing collected, no tracking, and why the app reads file dates, the
   time since start and its own defaults — the Rust half and the web view do. */
for (const name of readdirSync(swift).filter((file) => file.endsWith(".swift") || file.endsWith(".xcprivacy"))) {
  if (!existsSync(join(sources, name))) added = true;
  copyFileSync(join(swift, name), join(sources, name));
}
/* The words the system shows for the app, in the interface's languages:
   why the camera is asked for (NSCameraUsageDescription), one
   InfoPlist.strings a language under src-tauri/ios/Localized. */
if (copyTree(join(swift, "Localized"), sources)) added = true;
/* The share extensions (src-tauri/ios/Share), targets of their own beside the
   app's, written into the generated project's description once and kept
   there; their version and build number follow the app's, which the App
   Store requires. */
if (shareExtension()) added = true;
if (added) run("xcodegen", ["generate", "--spec", "project.yml"], { cwd: join(root, "src-tauri/gen/apple") });

/* Every file under `from` copied to the same place under `to`. Answers
   whether one was new or changed. */
function copyTree(from, to) {
  let changed = false;
  if (!existsSync(from)) return changed;
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) {
      if (copyTree(source, target)) changed = true;
    } else if (!existsSync(target) || !readFileSync(target).equals(readFileSync(source))) {
      copyFileSync(source, target);
      changed = true;
    }
  }
  return changed;
}

/* One share extension's description in project.yml. Both run the same
   Swift with the text recognition and the crop frame the app has too
   (Recognition.swift, Frame.swift, Crop.swift); what
   they open the app with is their Info.plist's `TriglosaOpens`. */
function shareTarget({ name, folder, sources, title, opens, product, identifier, version, build, point }) {
  return [
    `  ${name}:`,
    "    type: app-extension",
    "    platform: iOS",
    "    sources:",
    ...sources.map((path) => `      - path: ${path}`),
    "      - path: Sources/triglosa/Recognition.swift",
    "      - path: Sources/triglosa/Frame.swift",
    "      - path: Sources/triglosa/Crop.swift",
    "    info:",
    `      path: ${folder}/Info.plist`,
    "      properties:",
    `        CFBundleDisplayName: ${title}`,
    `        CFBundleShortVersionString: "${version}"`,
    `        CFBundleVersion: "${build}"`,
    `        TriglosaOpens: ${opens}`,
    "        NSExtension:",
    `          NSExtensionPointIdentifier: ${point}`,
    "          NSExtensionPrincipalClass: $(PRODUCT_MODULE_NAME).ShareViewController",
    "          NSExtensionAttributes:",
    "            NSExtensionActivationRule:",
    "              NSExtensionActivationSupportsText: true",
    "              NSExtensionActivationSupportsImageWithMaxCount: 1",
    "    settings:",
    "      groups: [app]",
    "      base:",
    `        PRODUCT_NAME: ${product}`,
    `        PRODUCT_BUNDLE_IDENTIFIER: ${identifier}`,
    "        SWIFT_VERSION: \"5.0\"",
    "        SKIP_INSTALL: true",
    "        CODE_SIGN_STYLE: Automatic",
    `        DEVELOPMENT_TEAM: ${signing}`,
    /* An action's symbol is the shape of its icon: see-through around it. */
    ...(point === ACTION ? ["        ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon"] : []),
    "",
  ].join("\n");
}

/* The Control Center's buttons (src-tauri/ios/Controls): a WidgetKit
   extension of their own, which opens the app at its addresses. */
function controlsTarget(version, build) {
  return [
    "  triglosa_Controls:",
    "    type: app-extension",
    "    platform: iOS",
    "    sources:",
    "      - path: Controls",
    "      - path: Sources/triglosa/ControlIntents.swift",
    /* Named, not only imported: the intents' metadata, without which the
       system finds no control's action, is extracted only from a target
       that links AppIntents itself. */
    "    dependencies:",
    "      - sdk: AppIntents.framework",
    "      - sdk: WidgetKit.framework",
    "      - sdk: SwiftUI.framework",
    "    info:",
    "      path: Controls/Info.plist",
    "      properties:",
    "        CFBundleDisplayName: Triglosa",
    `        CFBundleShortVersionString: "${version}"`,
    `        CFBundleVersion: "${build}"`,
    "        NSExtension:",
    "          NSExtensionPointIdentifier: com.apple.widgetkit-extension",
    "    settings:",
    "      groups: [app]",
    "      base:",
    "        PRODUCT_NAME: TriglosaControls",
    "        PRODUCT_BUNDLE_IDENTIFIER: de.mdd335.triglosa.controls",
    "        SWIFT_ACTIVE_COMPILATION_CONDITIONS: \"$(inherited) TRIGLOSA_CONTROLS\"",
    "        SWIFT_VERSION: \"5.0\"",
    "        SKIP_INSTALL: true",
    "        CODE_SIGN_STYLE: Automatic",
    `        DEVELOPMENT_TEAM: ${signing}`,
    "",
  ].join("\n");
}

/* The translation sheet (src-tauri/ios/Sheet): Triglosa as the iPhone's
   translation app, an ExtensionKit extension showing the app's own page
   (dist/, built before Xcode runs) and answering it with the app's own
   Rust, which it links as the app does and builds with the same step, and
   Apple's translation with the app's own Swift (TranslationCore.swift). */
function sheetTarget(version, build) {
  return [
    "  triglosa_Sheet:",
    "    type: extensionkit-extension",
    "    platform: iOS",
    "    deploymentTarget: \"18.4\"",
    "    sources:",
    "      - path: Sheet",
    "      - path: Sources/triglosa/TranslationCore.swift",
    "      - path: ../../../dist",
    "        type: folder",
    "        buildPhase: resources",
    "    entitlements:",
    "      path: Sheet/Sheet.entitlements",
    "      properties:",
    "        com.apple.developer.translation-app: true",
    `        com.apple.security.application-groups: [${GROUP}]`,
    "    info:",
    "      path: Sheet/Info.plist",
    "      properties:",
    "        CFBundleDisplayName: Triglosa",
    `        CFBundleShortVersionString: "${version}"`,
    `        CFBundleVersion: "${build}"`,
    "        EXAppExtensionAttributes:",
    "          EXExtensionPointIdentifier: com.apple.public.translation-ui-provider",
    "        com.apple.developer.translation-ui-provider.network-access: true",
    "    dependencies:",
    "      - framework: libapp.a",
    "        embed: false",
    ...["libc++.tbd", "CoreML.framework", "Security.framework", "UIKit.framework", "WebKit.framework",
      "CoreGraphics.framework", "Metal.framework", "MetalKit.framework", "QuartzCore.framework"]
      .map((sdk) => `      - sdk: ${sdk}`),
    "    preBuildScripts:",
    "      - script: npm run -- tauri ios xcode-script -v --platform ${PLATFORM_DISPLAY_NAME:?} --sdk-root ${SDKROOT:?} --framework-search-paths \"${FRAMEWORK_SEARCH_PATHS:?}\" --header-search-paths \"${HEADER_SEARCH_PATHS:?}\" --gcc-preprocessor-definitions \"${GCC_PREPROCESSOR_DEFINITIONS:-}\" --configuration ${CONFIGURATION:?} ${FORCE_COLOR} ${ARCHS:?}",
    "        name: Build Rust Code",
    /* The app's step names the library as its output; two steps naming
       the same file is refused, and the sheet's is built first. */
    "        basedOnDependencyAnalysis: false",
    "    settings:",
    "      groups: [app]",
    "      base:",
    "        PRODUCT_NAME: TriglosaSheet",
    "        PRODUCT_BUNDLE_IDENTIFIER: de.mdd335.triglosa.sheet",
    "        SWIFT_VERSION: \"5.0\"",
    "        SWIFT_OBJC_BRIDGING_HEADER: Sheet/Sheet.h",
    "        SKIP_INSTALL: true",
    "        CODE_SIGN_STYLE: Automatic",
    `        DEVELOPMENT_TEAM: ${signing}`,
    "        ENABLE_BITCODE: false",
    "        ARCHS: [arm64]",
    "        LIBRARY_SEARCH_PATHS[arch=arm64]: $(inherited) $(PROJECT_DIR)/Externals/arm64/$(CONFIGURATION) $(SDKROOT)/usr/lib/swift",
    "        EXCLUDED_ARCHS[sdk=iphoneos*]: x86_64",
    "",
  ].join("\n");
}

/* A target's description put in, or put right where it differs, and the
   app's dependency on it. */
function withTarget(yml, name, target) {
  const old = yml.match(new RegExp(`\\n {2}${name}:\\n(?: {4}.*\\n|\\n)*`));
  if (!old) yml = `${yml.replace(/\n*$/, "\n")}${target}`;
  else if (old[0] !== `\n${target}`) yml = yml.replace(old[0], `\n${target}`);
  if (!new RegExp(`\\n {6}- target: ${name}\\n`).test(yml)) {
    yml = yml.replace(/(\n {2}triglosa_iOS:\n[\s\S]*?\n {4}dependencies:\n)/, `$1      - target: ${name}\n`);
  }
  return yml;
}

/* The share menu's Triglosas — one in the row of apps, and two actions in the
   list under it, one that reads and one that makes a card, named in the
   reader's language (their InfoPlist.strings) — and the Control Center's
   buttons: their Swift copied in, and
   the targets and the app's dependencies on them added to project.yml where
   they are missing. Answers whether the description changed. */
function shareExtension() {
  const apple = join(root, "src-tauri/gen/apple");
  let changed = copyTree(join(root, "src-tauri/ios/Share"), join(apple, "Share"));
  for (const folder of ["ShareCard", "ShareRead", "Controls", "Sheet"]) {
    if (copyTree(join(root, "src-tauri/ios", folder), join(apple, folder))) changed = true;
  }
  /* The controls' symbols and the share actions' icons (ios-symbols.mjs). */
  if (writeSymbols(apple)) changed = true;
  const spec = join(apple, "project.yml");
  let yml = readFileSync(spec, "utf8");
  const { version } = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8"));
  yml = withTarget(yml, "triglosa_Share", shareTarget({
    name: "triglosa_Share", folder: "Share", sources: ["Share"], title: "Triglosa", opens: "read",
    product: "TriglosaShare", identifier: "de.mdd335.triglosa.share", version, build: buildNumber,
    point: "com.apple.share-services",
  }));
  yml = withTarget(yml, "triglosa_ShareCard", shareTarget({
    name: "triglosa_ShareCard", folder: "ShareCard", sources: ["Share/ShareViewController.swift", "ShareCard"],
    title: "Create a flashcard with Triglosa", opens: "card",
    product: "TriglosaShareCard", identifier: "de.mdd335.triglosa.sharecard", version, build: buildNumber,
    /* An action: in the list under the apps, where it can be found, not a
       second Triglosa at the far end of their row. */
    point: ACTION,
  }));
  yml = withTarget(yml, "triglosa_ShareRead", shareTarget({
    name: "triglosa_ShareRead", folder: "ShareRead", sources: ["Share/ShareViewController.swift", "ShareRead"],
    title: "Translate with Triglosa", opens: "read",
    product: "TriglosaShareRead", identifier: "de.mdd335.triglosa.shareread", version, build: buildNumber,
    point: ACTION,
  }));
  yml = withTarget(yml, "triglosa_Controls", controlsTarget(version, buildNumber));
  yml = withTarget(yml, "triglosa_Sheet", sheetTarget(version, buildNumber));
  /* The controls' intents run in the app, whose own copy of them has its
     metadata extracted only where the app links AppIntents by name. */
  const app = yml.match(/\n {2}triglosa_iOS:\n(?: {4}.*\n|\n)*/)?.[0] || "";
  if (!/\n {6}- sdk: AppIntents\.framework\n/.test(app)) {
    yml = yml.replace(/(\n {2}triglosa_iOS:\n[\s\S]*?\n {4}dependencies:\n)/, "$1      - sdk: AppIntents.framework\n");
  }
  /* ONNX Runtime, inside the Rust library, wants Core ML and the C++
     library linked beside it. */
  for (const sdk of ["CoreML.framework", "libc++.tbd"]) {
    const target = yml.match(/\n {2}triglosa_iOS:\n(?: {4}.*\n|\n)*/)?.[0] || "";
    if (!target.includes(`      - sdk: ${sdk}\n`)) {
      yml = yml.replace(/(\n {2}triglosa_iOS:\n[\s\S]*?\n {4}dependencies:\n)/, `$1      - sdk: ${sdk}\n`);
    }
  }
  /* The Rust library is linked, never carried in the app: Apple refuses one
     lying in it, and a debug and a release one beside each other do not build. */
  yml = yml.replace(/( {6}- path: Externals\n)(?! {8}buildPhase)/, "$1        buildPhase: none\n");
  /* The iPhone only: on an iPad the app runs as the iPhone's, and the App
     Store asks no iPad screenshots of it. */
  if (!/\n {8}TARGETED_DEVICE_FAMILY:/.test(yml)) {
    yml = yml.replace(/(\n {2}triglosa_iOS:\n[\s\S]*?\n {4}settings:\n {6}base:\n)/, '$1        TARGETED_DEVICE_FAMILY: "1"\n');
  }
  /* The icon's other looks, alternate ones the app may switch to. */
  const alternates = `        ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES: "${Object.values(ALTERNATE_ICONS).join(" ")}"\n`;
  yml = yml.replace(/\n {8}ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES: .*\n/, "\n");
  yml = yml.replace(/(\n {2}triglosa_iOS:\n[\s\S]*?\n {4}settings:\n {6}base:\n)/, `$1${alternates}`);
  /* The app's own folder in iCloud Drive, where the devices sync
     (ios/Sync.swift): written into the app's entitlements, which XcodeGen
     makes from these lines. */
  if (!yml.includes("com.apple.developer.ubiquity-container-identifiers")) {
    yml = yml.replace(/(\n {4}entitlements:\n {6}path: triglosa_iOS\/triglosa_iOS\.entitlements\n)/, `$1${[
      "      properties:",
      "        com.apple.developer.icloud-container-identifiers: [iCloud.de.mdd335.triglosa]",
      "        com.apple.developer.icloud-services: [CloudDocuments]",
      "        com.apple.developer.ubiquity-container-identifiers: [iCloud.de.mdd335.triglosa]",
    ].join("\n")}\n`);
  }
  /* The translation app's right and the shared folder, in the app's
     entitlements; and the network for the sheet, which iOS reads from the
     app's Info.plist, not from the sheet's: without it every request the
     sheet makes fails as if offline. */
  for (const line of ["        com.apple.developer.translation-app: true", `        com.apple.security.application-groups: [${GROUP}]`]) {
    const target = yml.match(/\n {2}triglosa_iOS:\n(?: {4}.*\n|\n)*/)?.[0] || "";
    if (!target.includes(`${line}\n`)) {
      yml = yml.replace(/(\n {4}entitlements:\n {6}path: triglosa_iOS\/triglosa_iOS\.entitlements\n {6}properties:\n)/, `$1${line}\n`);
    }
  }
  if (!yml.includes("        com.apple.developer.translation-ui-provider.network-access: true\n        LSRequiresIPhoneOS")) {
    yml = yml.replace(/(\n {6}path: triglosa_iOS\/Info\.plist\n {6}properties:\n)/, "$1        com.apple.developer.translation-ui-provider.network-access: true\n");
  }
  /* Upright only (author 2026-11-19): the page is drawn for a phone held
     upright, and turned it would lose half its height to the bar. */
  yml = yml.replace(/(\n {8}UISupportedInterfaceOrientations:\n)(?: {10}- .*\n)+/, "$1          - UIInterfaceOrientationPortrait\n");
  if (yml !== readFileSync(spec, "utf8")) {
    writeFileSync(spec, yml);
    changed = true;
  }
  return changed;
}

/* The simulator takes a debug build of its own, with the page inside, put
   into the one running. */
if (simulator) {
  run("npx", ["tauri", "ios", "build", "--debug", "--target", "aarch64-sim", ...numbered]);
  const products = join(root, "src-tauri/gen/apple/build");
  const app = findApp(products);
  if (!app) stop(`No simulator app under ${products}.`);
  run("xcrun", ["simctl", "install", "booted", app]);
  console.log(`installed ${app}`);
  rmSync(tools, { recursive: true, force: true });
  process.exit(0);
}

/* Over Wi-Fi the copy breaks off when the phone locks and its network
   sleeps ("Connection reset by peer"), and an attempt can hang without end.
   Each attempt is given four minutes, and a broken one is tried again after
   a pause, the phone woken first — never the build again. */
function install(device, file, attempts = 8) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const done = spawnSync("xcrun", ["devicectl", "device", "install", "app", "--device", device, file],
      { cwd: root, env, stdio: "inherit", timeout: 240000 });
    if (done.status === 0) return;
    console.log(`install attempt ${attempt} of ${attempts} failed${done.error ? ` (${done.error.code})` : ""}; trying again`);
    spawnSync("sleep", ["15"]);
    phone();
  }
  rmSync(tools, { recursive: true, force: true });
  stop("The app could not be installed. Unlock the phone, or connect it by cable, and run node scripts/ios.mjs --install.");
}

/* The newest .app built for the simulator under `folder`. */
function findApp(folder) {
  const found = [];
  const walk = (at) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      if (entry.isDirectory() && entry.name.endsWith(".app") && /-sim\b|simulator/.test(path)) found.push(path);
      else if (entry.isDirectory() && !entry.name.endsWith(".app")) walk(path);
    }
  };
  if (existsSync(folder)) walk(folder);
  return found.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0] || "";
}

/* A phone takes a debug build; the store a release build, signed by Xcode for distribution. */
const reinstall = process.argv.includes("--install");
if (!reinstall) {
  run("npx", ["tauri", "ios", "build", ...(store ? ["--export-method", "app-store-connect"] : ["--debug", "--export-method", "debugging", ...numbered])]);
}

const out = join(root, "src-tauri/gen/apple/build/arm64");
const ipa = existsSync(out) ? readdirSync(out).find((name) => name.endsWith(".ipa")) : "";
if (!ipa) stop(`No .ipa under ${out}.`);
console.log(`built ${join(out, ipa)}`);

if (!buildOnly) {
  const device = phone();
  if (!device) stop("No iPhone found. Connect it, unlock it and trust this computer.");
  install(device, join(out, ipa));
}

rmSync(tools, { recursive: true, force: true });
