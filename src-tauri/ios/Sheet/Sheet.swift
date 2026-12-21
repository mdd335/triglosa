/* The translation sheet: Triglosa as the iPhone's translation app.

   Once the reader picks Triglosa under Settings → Apps → Default Apps →
   Translation, Translate on a selection in any app opens this sheet over
   it. It shows the app's own page — the same files, the same reading, the
   same look — in a web view, marked as the sheet (`TRIGLOSA_SHEET`, read in
   src/platform/env.js), and answers the page's questions:
   - those the app's shell answers in Rust (the settings and the word memory
     in the folder the two share, the key, the AI model, the word aligner,
     the language identifier, spelling) by the same Rust, linked from the
     app's library (src-tauri/src/sheet.rs);
   - Apple's translation by the same Swift as the app (TranslationCore.swift);
   - what only a sheet does here: copying, putting a translation back in
     place of the selection, pulling itself up, opening the app or another
     one (AnkiMobile), saying a word aloud (its web view's own voice is not
     heard). The sheet's name and its cross the system draws over it. */

import AVFoundation
import ExtensionKit
import SwiftUI
import TranslationUIProvider
import UIKit
import WebKit

@main
final class TriglosaSheet: TranslationUIProviderExtension {
  required init() {}

  var body: some TranslationUIProviderExtensionScene {
    TranslationUIProviderSelectedTextScene { context in
      SheetView(context: context)
    }
  }
}

struct SheetView: View {
  let context: any TranslationUIProviderContext
  @Environment(\.openURL) private var openURL
  @Environment(\.scenePhase) private var phase

  var body: some View {
    SheetPage(context: context, open: { address, done in
      guard let url = URL(string: address) else { return done(false) }
      openURL(url, completion: done)
    })
    .ignoresSafeArea(.container, edges: .bottom)
    .onChange(of: phase) { _, now in
      if now == .active { NotificationCenter.default.post(name: sheetBack, object: nil) }
    }
  }
}

/* The sheet shown again, back from another app (Bridge.checkPage). */
private let sheetBack = Notification.Name("TriglosaSheetBack")

/* The app's bundle, around this one: the aligner's and the identifier's
   files lie in its `assets`, and are not carried twice. */
private func appResources() -> String {
  Bundle.main.bundleURL
    .deletingLastPathComponent()
    .deletingLastPathComponent()
    .appendingPathComponent("assets")
    .path
}

/* ---- The Rust half ---- */

private final class Waiting {
  let resume: (Bool, String) -> Void
  init(_ resume: @escaping (Bool, String) -> Void) { self.resume = resume }
}

private let started: Void = appResources().withCString { triglosa_sheet_start($0) }

/* One of the shell's commands, its arguments as JSON: whether it answered,
   and the answer as JSON or what went wrong. */
private func askRust(_ command: String, _ args: String) async -> (Bool, String) {
  _ = started
  return await withCheckedContinuation { continuation in
    let waiting = Unmanaged.passRetained(Waiting { ok, text in
      continuation.resume(returning: (ok, text))
    }).toOpaque()
    command.withCString { command in
      args.withCString { args in
        triglosa_sheet_ask(command, args, waiting) { context, ok, answer in
          guard let context else { return }
          let waiting = Unmanaged<Waiting>.fromOpaque(context).takeRetainedValue()
          waiting.resume(ok == 1, answer.map { String(cString: $0) } ?? "")
        }
      }
    }
  }
}

/* ---- The page ---- */

/* The page's files, served from the sheet's bundle under an address of its
   own: a page from a file address may not load its own modules. */
private let SCHEME = "triglosa-sheet"

private final class PageFiles: NSObject, WKURLSchemeHandler {
  private let folder = Bundle.main.bundleURL.appendingPathComponent("dist")

  private static let types = [
    "html": "text/html", "js": "text/javascript", "mjs": "text/javascript", "css": "text/css",
    "json": "application/json", "svg": "image/svg+xml", "png": "image/png", "jpg": "image/jpeg",
    "woff2": "font/woff2", "woff": "font/woff", "wasm": "application/wasm", "ico": "image/x-icon",
  ]

  func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
    guard let url = task.request.url else { return }
    let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
    let file = folder.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
    guard file.path.hasPrefix(folder.standardizedFileURL.path), let data = try? Data(contentsOf: file) else {
      task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!)
      task.didFinish()
      return
    }
    let type = Self.types[file.pathExtension.lowercased()] ?? "application/octet-stream"
    task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil,
                                    headerFields: ["Content-Type": type, "Content-Length": "\(data.count)"])!)
    task.didReceive(data)
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}
}

@MainActor private final class Answered { var done = false }

/* A value for a script, as JSON. */
private func literal(_ value: Any) -> String {
  guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed]),
        let text = String(data: data, encoding: .utf8) else { return "null" }
  return text
}

struct SheetPage: UIViewRepresentable {
  let context: any TranslationUIProviderContext
  let open: (String, @escaping (Bool) -> Void) -> Void

  func makeCoordinator() -> Bridge { Bridge(context: context, open: open) }

  func makeUIView(context represented: Context) -> WKWebView {
    let selected = context.inputText.map { String($0.characters) } ?? ""
    var address = URLComponents(string: "triglosa://read")!
    address.queryItems = [URLQueryItem(name: "text", value: selected)]
    let configuration = WKWebViewConfiguration()
    configuration.setURLSchemeHandler(PageFiles(), forURLScheme: SCHEME)
    let page = WKUserContentController()
    page.addScriptMessageHandler(represented.coordinator, contentWorld: .page, name: "sheet")
    page.addUserScript(WKUserScript(source: """
      globalThis.TRIGLOSA_SYSTEM = "ios";
      globalThis.TRIGLOSA_SHEET = {
        address: \(literal(address.url?.absoluteString ?? "")),
        replaces: \(context.allowsReplacement ? "true" : "false"),
        invoke: (command, args) => window.webkit.messageHandlers.sheet.postMessage({ command, args }),
      };
      """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    configuration.userContentController = page
    let view = WKWebView(frame: .zero, configuration: configuration)
    view.navigationDelegate = represented.coordinator
    view.isOpaque = false
    view.backgroundColor = .clear
    view.scrollView.backgroundColor = .clear
    view.scrollView.contentInsetAdjustmentBehavior = .never
    view.load(URLRequest(url: URL(string: "\(SCHEME)://page/index.html")!))
    represented.coordinator.watch(view)
    return view
  }

  func updateUIView(_ view: WKWebView, context: Context) {}
}

/* The page's questions, as `TRIGLOSA_SHEET.invoke(command, args)`: the
   promise resolves with the answer or rejects with what went wrong, as a
   Tauri command's does. And the page itself drawn again where the system
   ended it, as it may while the reader is in another app: else the sheet
   came back empty. */
final class Bridge: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    webView.reload()
  }

  /* The system does not always say that it ended the page: one ended, or
     reloaded while the sheet lay behind another app, came back empty. So
     whenever the sheet is shown again the page is asked whether it stands
     — drawn, and answering within two seconds — and loaded again where it
     does not. */
  private weak var view: WKWebView?
  private var watching: [NSObjectProtocol] = []

  func watch(_ view: WKWebView) {
    self.view = view
    watching = [sheetBack, UIScene.willEnterForegroundNotification, UIScene.didActivateNotification].map {
      NotificationCenter.default.addObserver(forName: $0, object: nil, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { self?.checkPage() }
      }
    }
  }

  /* Not while it loads, the first time included. */
  private var loaded = false

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    loaded = true
  }

  @MainActor private func checkPage() {
    guard loaded, let view, !view.isLoading else { return }
    let answer = Answered()
    /* The page is told too: a trip to Anki waits for it (anki-mobile.js). */
    view.evaluateJavaScript("dispatchEvent(new Event('sheet-back')); document.querySelector('#app')?.childElementCount || 0") { [weak view] value, _ in
      answer.done = true
      if (value as? Int ?? 0) == 0 { view?.reload() }
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak view] in
      if !answer.done { view?.reload() }
    }
  }

  private let context: any TranslationUIProviderContext
  private let open: (String, @escaping (Bool) -> Void) -> Void

  init(context: any TranslationUIProviderContext, open: @escaping (String, @escaping (Bool) -> Void) -> Void) {
    self.context = context
    self.open = open
  }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                             replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
    guard let asked = message.body as? [String: Any], let command = asked["command"] as? String else {
      replyHandler(nil, "no command")
      return
    }
    let args = asked["args"] as? [String: Any] ?? [:]
    let text = args["text"] as? String ?? ""
    Task { @MainActor in
      switch command {
      case "apple_translation":
        let (status, answer) = await self.translation(args["route"] as? String ?? "", args["body"] as? String ?? "")
        replyHandler(["status": status, "text": answer], nil)
      case "copy_text":
        UIPasteboard.general.string = text
        replyHandler(nil, nil)
      case "insert_text":
        replyHandler(nil, nil)
        self.context.finish(translation: AttributedString(text))
      case "sheet_expand":
        self.context.expandSheet()
        replyHandler(nil, nil)
      case "speech_voices":
        replyHandler(speaker.voices(), nil)
      case "speech_speak":
        speaker.speak(text, voice: args["voice"] as? String ?? "", language: args["lang"] as? String ?? "") {
          replyHandler(nil, nil)
        }
      case "speech_stop":
        speaker.stop()
        replyHandler(nil, nil)
      case "sheet_open":
        /* Whether an app took the address: false where none is installed
           for it (AnkiMobile, platform/anki-mobile.js). */
        self.open(args["address"] as? String ?? "triglosa://open") { accepted in
          replyHandler(accepted, nil)
        }
      default:
        let (ok, answer) = await askRust(command, literal(args))
        if !ok {
          replyHandler(nil, answer)
          return
        }
        let value = answer.data(using: .utf8).flatMap {
          try? JSONSerialization.jsonObject(with: $0, options: [.fragmentsAllowed])
        }
        replyHandler(value is NSNull ? nil : value, nil)
      }
    }
  }

  /* Apple's translation, as the app answers it; of the app's other routes
     the one a reading asks on its way: the tap a held button gives. */
  private func translation(_ route: String, _ body: String) async -> (Int32, String) {
    let (path, values) = query(of: route)
    if path == "/held" {
      UIImpactFeedbackGenerator(style: .medium).impactOccurred()
      return (200, "ok")
    }
    return await translationAnswer(path, values, body) ?? (404, "unknown: " + path)
  }
}

/* A word said aloud, with the system's voices, in the shapes the page's
   speech takes (src/platform/sheet-speech.js): the voices as the web lists
   them, and an answer once a word has been said or stopped. A word pressed
   for is heard: the sound is the sheet's while it speaks, the other app's
   lowered meanwhile. */
@MainActor private let speaker = Speaker()

@MainActor
final class Speaker: NSObject, AVSpeechSynthesizerDelegate {
  private let synthesizer = AVSpeechSynthesizer()
  private var waiting: [ObjectIdentifier: () -> Void] = [:]

  override init() {
    super.init()
    synthesizer.delegate = self
  }

  func voices() -> [[String: Any]] {
    let all = AVSpeechSynthesisVoice.speechVoices()
    let preferred = Set(Set(all.map(\.language)).compactMap { AVSpeechSynthesisVoice(language: $0)?.identifier })
    return all.map { voice in
      ["name": voice.name, "lang": voice.language, "voiceURI": voice.identifier,
       "localService": true, "default": preferred.contains(voice.identifier)]
    }
  }

  func speak(_ text: String, voice: String, language: String, done: @escaping () -> Void) {
    synthesizer.stopSpeaking(at: .immediate)
    let session = AVAudioSession.sharedInstance()
    try? session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
    try? session.setActive(true)
    let utterance = AVSpeechUtterance(string: text)
    utterance.voice = AVSpeechSynthesisVoice(identifier: voice) ?? AVSpeechSynthesisVoice(language: language)
    waiting[ObjectIdentifier(utterance)] = done
    synthesizer.speak(utterance)
  }

  func stop() {
    synthesizer.stopSpeaking(at: .immediate)
  }

  nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
    let said = ObjectIdentifier(utterance)
    Task { @MainActor in self.ended(said) }
  }

  nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
    let said = ObjectIdentifier(utterance)
    Task { @MainActor in self.ended(said) }
  }

  private func ended(_ said: ObjectIdentifier) {
    waiting.removeValue(forKey: said)?()
    if waiting.isEmpty {
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
  }
}
