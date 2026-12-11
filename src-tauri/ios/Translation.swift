/* Apple's translation on the iPhone, inside the app.

   A computer's app asks a helper process over HTTP (sidecar/translator.swift);
   a phone's app cannot start one, so the same routes are answered here, in
   the app's own process, and the page reads the answers with the same code
   (src/platform/translation.js). The shell reaches this class by name
   through the Objective-C runtime (mobile.rs), the way it reaches the
   pasteboard — nothing is linked by symbol.

   Some routes are the phone's own: what was copied (`/pasteboard`), the
   text in a picture from the camera, the photo library, the Files app or
   the pasteboard (`/pick?from=…`, cut in Crop.swift, then `/recognize`,
   Recognition.swift), and Apple's dictionary: whether it holds a word
   (`/dictionary`) and its sheet for it (`/look-up`).

   Raise PROTOCOL together with translator.swift and translation.js whenever
   a route's answer changes shape. */

import AVFoundation
import Foundation
import NaturalLanguage
import PhotosUI
import SwiftUI
import Translation
import UIKit
import UniformTypeIdentifiers
import WebKit

private let PROTOCOL = 8

private func statusWord(_ status: LanguageAvailability.Status) -> String {
  switch status {
  case .installed: return "installed"
  case .supported: return "supported"
  default: return "unsupported"
  }
}

private func languages(_ from: String, _ to: String) -> (Locale.Language, Locale.Language) {
  (Locale.Language(identifier: from), Locale.Language(identifier: to))
}

/* Installed where either of Apple's two models is, because either will
   translate. Otherwise what the fast one says — that is the download worth
   asking for (see translator.swift for the measurement). */
@available(iOS 26.0, *)
private func pairStatus(_ from: String, _ to: String) async -> LanguageAvailability.Status {
  let (source, target) = languages(from, to)
  let careful = await LanguageAvailability().status(from: source, to: target)
  guard #available(iOS 26.4, *) else { return careful }
  let fast = await LanguageAvailability(preferredStrategy: .lowLatency).status(from: source, to: target)
  return careful == .installed ? .installed : fast
}

@available(iOS 26.0, *)
private func makeSession(_ from: String, _ to: String) async -> TranslationSession {
  let (source, target) = languages(from, to)
  if #available(iOS 26.4, *) {
    let fast = await LanguageAvailability(preferredStrategy: .lowLatency).status(from: source, to: target)
    if fast == .installed {
      return TranslationSession(installedSource: source, target: target, preferredStrategy: .lowLatency)
    }
  }
  return TranslationSession(installedSource: source, target: target)
}

/* The five likeliest languages, most likely first, one "code confidence"
   line each. */
private func hypothesisLines(of text: String) -> String {
  let recognizer = NLLanguageRecognizer()
  recognizer.processString(text)
  return recognizer.languageHypotheses(withMaximum: 5)
    .sorted { $0.value > $1.value }
    .map { "\($0.key.rawValue) \(String(format: "%.3f", $0.value))" }
    .joined(separator: "\n")
}

/* Every word of a text in a language, as Apple's tagger reads it in its
   sentence: one line each, "start\tend\tbase form\tword class", in UTF-16
   units — as the computer's helper answers (sidecar/translator.swift). */
private func wordLines(_ text: String, _ code: String) -> String {
  let tagger = NLTagger(tagSchemes: [.lemma, .lexicalClass])
  tagger.string = text
  let whole = text.startIndex..<text.endIndex
  tagger.setLanguage(NLLanguage(rawValue: code), range: whole)
  var lines: [String] = []
  tagger.enumerateTags(in: whole, unit: .word, scheme: .lexicalClass,
                       options: [.omitWhitespace, .omitPunctuation]) { tag, range in
    let base = tagger.tag(at: range.lowerBound, unit: .word, scheme: .lemma).0?.rawValue ?? ""
    let span = NSRange(range, in: text)
    lines.append("\(span.location)\t\(span.location + span.length)\t\(base)\t\(tag?.rawValue ?? "")")
    return true
  }
  return lines.joined(separator: "\n")
}

/* The sessions kept, and one translation at a time: two callers must not be
   inside the same session at once. */
@available(iOS 26.0, *)
private actor Sessions {
  static let shared = Sessions()
  private var kept: [String: TranslationSession] = [:]

  func translate(_ from: String, _ to: String, _ text: String) async throws -> String {
    let key = "\(from)>\(to)"
    let session: TranslationSession
    if let known = kept[key] {
      session = known
    } else {
      session = await makeSession(from, to)
      kept[key] = session
    }
    do {
      return try await session.translate(text).targetText
    } catch {
      /* The app lives for days, and a session that failed once — opened
         before its pack was there, or across a change of Apple's models —
         would fail every reading after it. The next one opens a new one. */
      kept[key] = nil
      throw error
    }
  }

  /* A pack fetched since is picked up by a new session. */
  func forget() { kept = [:] }
}

/* ---- Asking for a language ---- */

/* The system's own sheet for fetching a language needs a view to hang
   from. This one is laid over the page, see-through, for as long as the
   reader is answering Apple's prompts, one per language. */
@available(iOS 26.0, *)
private struct PrepareView: View {
  let from: String
  let targets: [String]
  let finished: () -> Void
  @State private var index = 0
  @State private var config: TranslationSession.Configuration?

  var body: some View {
    Color.clear
      .task { ask() }
      .translationTask(config) { session in
        /* A refusal is an answer too: the next language is still worth
           asking about. */
        try? await session.prepareTranslation()
        await MainActor.run { next() }
      }
  }

  private func ask() {
    guard index < targets.count else { return finished() }
    let (source, target) = languages(from, targets[index])
    if #available(iOS 26.4, *) {
      config = TranslationSession.Configuration(source: source, target: target, preferredStrategy: .lowLatency)
    } else {
      config = TranslationSession.Configuration(source: source, target: target)
    }
  }

  private func next() {
    index += 1
    ask()
  }
}

@available(iOS 26.0, *)
@MainActor
private func prepare(from: String, targets: [String]) async -> Bool {
  let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
  guard let root = scenes.compactMap({ $0.keyWindow }).first?.rootViewController else { return false }
  await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
    var host: UIViewController?
    var over = false
    var held = 0
    let view = PrepareView(from: from, targets: targets) {
      guard !over else { return }
      over = true
      noLongerStanding(held)
      host?.dismiss(animated: false) { done.resume() }
    }
    held = whileStanding {
      guard !over else { return }
      over = true
      done.resume()
    }
    let holder = UIHostingController(rootView: view)
    holder.view.backgroundColor = .clear
    holder.modalPresentationStyle = .overFullScreen
    host = holder
    root.present(holder, animated: false)
  }
  await Sessions.shared.forget()
  return true
}

/* ---- What stands over the page ---- */

/* Everything presented over the page closed, each wait on it ended with
   nothing. */
@MainActor
private func putEverythingAway() async {
  giveUpEverything()
  let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
  guard let root = scenes.compactMap({ $0.keyWindow }).first?.rootViewController,
        root.presentedViewController != nil else { return }
  await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
    root.dismiss(animated: false) { done.resume() }
  }
}

/* ---- A picture's text ---- */

/* What lies on top of the page: the system's sheets are presented from it. */
@MainActor
private func uppermost() -> UIViewController? {
  let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
  var top = scenes.compactMap({ $0.keyWindow }).first?.rootViewController
  while let shown = top?.presentedViewController { top = shown }
  return top
}

/* A photograph taken with the camera; nothing where the reader cancels. */
@MainActor
private final class CameraTaking: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
  private var finish: ((CGImage?) -> Void)?
  init(_ finish: @escaping (CGImage?) -> Void) { self.finish = finish }

  private func end(_ picture: CGImage?) {
    finish?(picture)
    finish = nil
  }

  func giveUp() { end(nil) }

  func imagePickerController(_ picker: UIImagePickerController,
                             didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
    let picture = (info[.originalImage] as? UIImage).flatMap(uprightPicture)
    picker.dismiss(animated: true) { self.end(picture) }
  }

  func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
    picker.dismiss(animated: true) { self.end(nil) }
  }
}

/* A picture chosen in the photo library, which asks no permission; nothing
   where the reader cancels or swipes the sheet away. */
@MainActor
private final class LibraryPicking: NSObject, PHPickerViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
  private var finish: ((CGImage?) -> Void)?
  init(_ finish: @escaping (CGImage?) -> Void) { self.finish = finish }

  private func end(_ picture: CGImage?) {
    finish?(picture)
    finish = nil
  }

  func giveUp() { end(nil) }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    guard let provider = results.first?.itemProvider,
          provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) else { return end(nil) }
    provider.loadDataRepresentation(forTypeIdentifier: UTType.image.identifier) { data, _ in
      let picture = data.flatMap(uprightPicture)
      Task { @MainActor in self.end(picture) }
    }
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    end(nil)
  }
}

/* A picture chosen in the Files app, copied out of wherever it lies (iCloud
   Drive, the phone, a server); nothing where the reader cancels. */
@MainActor
private final class FilePicking: NSObject, UIDocumentPickerDelegate {
  private var finish: ((CGImage?) -> Void)?
  init(_ finish: @escaping (CGImage?) -> Void) { self.finish = finish }

  private func end(_ picture: CGImage?) {
    finish?(picture)
    finish = nil
  }

  func giveUp() { end(nil) }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    end(urls.first.flatMap { try? Data(contentsOf: $0) }.flatMap(uprightPicture))
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    end(nil)
  }
}

/* What the reader took or chose, held from the system's sheet closing until
   it is read. */
@MainActor private var pickedPicture: CGImage?

/* The page's view, for its colour behind the page. */
private func webView(in view: UIView) -> WKWebView? {
  if let found = view as? WKWebView { return found }
  for child in view.subviews {
    if let found = webView(in: child) { return found }
  }
  return nil
}

/* The edges of the screen the page does not reach, in the page's ground:
   everything behind it, as each of them shows at one edge or the other. */
@MainActor
private func paintGround(_ hex: String) {
  guard hex.count == 6, let value = Int(hex, radix: 16) else { return }
  let color = UIColor(red: CGFloat(value >> 16 & 255) / 255, green: CGFloat(value >> 8 & 255) / 255,
                      blue: CGFloat(value & 255) / 255, alpha: 1)
  let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
  guard let window = scenes.compactMap({ $0.keyWindow }).first else { return }
  window.backgroundColor = color
  window.rootViewController?.view.backgroundColor = color
  guard let page = webView(in: window) else { return }
  page.isOpaque = false
  page.backgroundColor = color
  page.scrollView.backgroundColor = color
  page.underPageBackgroundColor = color
  holdStill(page)
  watchStatusTap(page, in: window)
}

/* The page as a whole never moves (author 2026-11-18). Everything in it
   that scrolls scrolls in a part of its own (#app, each sheet), so the web
   view's own scroller has nothing to do — but where a field gets the caret
   low on the screen, WebKit pushes that scroller up out of the keyboard's
   way, the sheet's top line under the screen's edge and nothing drawn
   below the page. Held where it rests instead — at the origin, never at
   wherever the scroller happens to stand when this first runs: at a first
   start it still stands where the system's inset put it for a moment
   (-62 points), and held there every touch landed 62 points from where it
   was drawn. The page brings the field into sight in its own part
   (app.js). */
@MainActor private var stillHeld: NSKeyValueObservation?

@MainActor
private func holdStill(_ page: WKWebView) {
  guard stillHeld == nil else { return }
  let scroller = page.scrollView
  let rest = CGPoint.zero
  scroller.isScrollEnabled = false
  if scroller.contentOffset != rest { scroller.contentOffset = rest }
  stillHeld = scroller.observe(\.contentOffset, options: [.new]) { moved, _ in
    MainActor.assumeIsolated {
      if moved.contentOffset != rest { moved.contentOffset = rest }
    }
  }
}

/* A tap on the status bar takes the page on top back to its start, as in
   every app (author 2026-11-18). The system sends that tap to a scroller of
   its own kind, and the page's parts that scroll are WebKit's, which take
   no part in it: a scroller of our own, two empty points across the
   screen's top under the status bar, is the only one asked, says no to scrolling itself and
   tells the page instead (`triglosa-status-tap`, edge-swipe.js). */
@MainActor private var statusTap: StatusTap?

private final class StatusTap: NSObject, UIScrollViewDelegate {
  weak var page: WKWebView?
  let catcher = UIScrollView()

  init(_ page: WKWebView) {
    self.page = page
    super.init()
    catcher.delegate = self
    catcher.scrollsToTop = true
    catcher.showsVerticalScrollIndicator = false
  }

  func scrollViewShouldScrollToTop(_ scrollView: UIScrollView) -> Bool {
    page?.evaluateJavaScript("dispatchEvent(new Event('triglosa-status-tap'))", completionHandler: nil)
    return false
  }
}

@MainActor
private func watchStatusTap(_ page: WKWebView, in window: UIWindow) {
  guard statusTap == nil else { return }
  let tap = StatusTap(page)
  statusTap = tap
  page.scrollView.scrollsToTop = false
  let catcher = tap.catcher
  catcher.frame = CGRect(x: 0, y: 0, width: window.bounds.width, height: 2)
  catcher.autoresizingMask = [.flexibleWidth]
  /* Somewhere to go back to, or the system does not ask. */
  catcher.contentSize = CGSize(width: window.bounds.width, height: 4)
  catcher.contentOffset = CGPoint(x: 0, y: 1)
  window.addSubview(catcher)
}

/* The picture to read: taken with the camera, chosen in the library, held
   from then, or what was copied. Nothing where there is none — no camera,
   nothing chosen, no picture copied. */
@MainActor
private func picture(from source: String) async -> CGImage? {
  switch source {
  case "picked":
    defer { pickedPicture = nil }
    return pickedPicture
  case "pasteboard":
    return UIPasteboard.general.image.flatMap(uprightPicture)
  case "camera":
    guard UIImagePickerController.isSourceTypeAvailable(.camera), let top = uppermost() else { return nil }
    return await withCheckedContinuation { (done: CheckedContinuation<CGImage?, Never>) in
      /* Held by its own ending, the picker holding its delegate weakly. */
      var taking: CameraTaking?
      var held = 0
      taking = CameraTaking { picture in
        noLongerStanding(held)
        done.resume(returning: picture)
        taking = nil
      }
      held = whileStanding { taking?.giveUp() }
      let picker = UIImagePickerController()
      picker.sourceType = .camera
      picker.delegate = taking
      top.present(picker, animated: true)
    }
  case "library":
    guard let top = uppermost() else { return nil }
    return await withCheckedContinuation { (done: CheckedContinuation<CGImage?, Never>) in
      var picking: LibraryPicking?
      var held = 0
      picking = LibraryPicking { picture in
        noLongerStanding(held)
        done.resume(returning: picture)
        picking = nil
      }
      held = whileStanding { picking?.giveUp() }
      var configuration = PHPickerConfiguration()
      configuration.filter = .images
      configuration.selectionLimit = 1
      let picker = PHPickerViewController(configuration: configuration)
      picker.delegate = picking
      top.present(picker, animated: true)
      picker.presentationController?.delegate = picking
    }
  case "files":
    guard let top = uppermost() else { return nil }
    return await withCheckedContinuation { (done: CheckedContinuation<CGImage?, Never>) in
      var picking: FilePicking?
      var held = 0
      picking = FilePicking { picture in
        noLongerStanding(held)
        done.resume(returning: picture)
        picking = nil
      }
      held = whileStanding { picking?.giveUp() }
      let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.image], asCopy: true)
      picker.allowsMultipleSelection = false
      picker.delegate = picking
      top.present(picker, animated: true)
    }
  default:
    return nil
  }
}

/* ---- The routes ---- */

private func query(of route: String) -> (path: String, values: [String: String]) {
  let pieces = route.split(separator: "?", maxSplits: 1)
  var values: [String: String] = [:]
  if pieces.count > 1 {
    for pair in pieces[1].split(separator: "&") {
      let both = pair.split(separator: "=", maxSplits: 1)
      if both.count == 2 { values[String(both[0])] = String(both[1]).removingPercentEncoding ?? String(both[1]) }
    }
  }
  return (pieces.isEmpty ? "" : String(pieces[0]), values)
}

/* What the pasteboard holds, asked every moment while the app is in front
   (author 2026-12-01: a tap on the bar waited half a second now and then).
   Asked only once the pasteboard changed (its count costs nothing), and
   never on the main thread: with something copied on another device
   (Universal Clipboard), the question waits on that device, and every tap
   waited with it. */
private actor PasteboardWatch {
  private var count = -1
  private var held = ""
  func ask() -> String {
    let board = UIPasteboard.general
    let now = board.changeCount
    if now == count { return held }
    held = board.hasStrings ? "text" : board.hasImages ? "picture" : ""
    count = now
    return held
  }
}
private let pasteboardWatch = PasteboardWatch()
private func pasteboardHeld() async -> String { await pasteboardWatch.ask() }

private func answer(_ route: String, _ body: String) async -> (Int32, String) {
  let (path, values) = query(of: route)
  /* What was copied, without reading it: asking does not make iOS ask the
     reader, reading does. Text where there is any, else a picture. */
  if path == "/pasteboard" { return (200, await pasteboardHeld()) }
  /* The vocabulary's reminders laid down, and whether one was tapped
     (Reminders.swift). */
  if path == "/reminders" { return await planReminders(body) }
  if path == "/reminded" { return await reminded() }
  /* The devices' files in iCloud Drive (Sync.swift). */
  if let synced = await syncAnswer(path, values, body) { return synced }
  /* A field focused next brings the keyboard up without a tap (Keyboard.swift). */
  if path == "/keyboard" {
    await MainActor.run { allowKeyboard() }
    return (200, "ok")
  }
  /* Before a word is said: a button pressed to hear it is heard with the
     phone on silent, as Apple's own dictionary is; what a review says by
     itself keeps to the switch (author 2026-11-27). WebKit's voice speaks
     in the app's own audio session. */
  if path == "/audio" {
    let pressed = values["for"] == "press"
    await MainActor.run {
      let session = AVAudioSession.sharedInstance()
      try? session.setCategory(pressed ? .playback : .ambient, mode: .spokenAudio, options: [.mixWithOthers])
    }
    return (200, "ok")
  }
  if path == "/put-away" {
    await putEverythingAway()
    return (200, "ok")
  }
  /* Light, dark, or as the system is: every window's style, which the
     page follows through prefers-color-scheme and the clock with it. */
  if path == "/scheme" {
    await MainActor.run {
      let style: UIUserInterfaceStyle = switch values["style"] {
      case "light": .light
      case "dark": .dark
      default: .unspecified
      }
      for scene in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }) {
        for window in scene.windows { window.overrideUserInterfaceStyle = style }
      }
    }
    return (200, "ok")
  }
  if path == "/ground" {
    await paintGround(values["color"] ?? "")
    return (200, "ok")
  }
  /* A finger held long enough on a button to do its other thing: the light
     tap a held thing gets everywhere on the system. */
  if path == "/held" {
    await MainActor.run { UIImpactFeedbackGenerator(style: .medium).impactOccurred() }
    return (200, "ok")
  }
  if path == "/settings" {
    await MainActor.run {
      if let page = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(page) }
    }
    return (200, "ok")
  }
  /* A picture from the system's sheet or what was copied, cut to the part
     to be read where the page names the buttons for it (Crop.swift); 404
     where none came of it or the reader cancelled. */
  if path == "/pick" {
    let began = await MainActor.run { putAways }
    var found = await picture(from: values["from"] ?? "")
    if let whole = found, let done = values["done"], !done.isEmpty {
      found = await cropped(whole, over: { uppermost() }, cancel: values["cancel"] ?? "", done: done)
    }
    if await MainActor.run(body: { putAways }) != began { found = nil }
    let kept = found
    await MainActor.run { pickedPicture = kept }
    return kept == nil ? (404, "no picture") : (200, "ok")
  }
  /* The text in a picture; 404 where there is no picture. Apple's
     recognition came before iOS 26, and is asked on any. */
  if path == "/recognize" {
    guard let found = await picture(from: values["from"] ?? "") else { return (404, "no picture") }
    let wanted = (values["langs"] ?? "").split(separator: ",").map(String.init)
    do {
      return (200, try await recognizedLines(found, wanted))
    } catch {
      return (500, "recognition failed: \(error)")
    }
  }
  if path == "/words" {
    guard let code = values["lang"] else { return (400, "lang missing") }
    return (200, wordLines(body, code))
  }
  /* Whether a dictionary the reader loaded in the system's settings holds
     the word; then the system's own sheet for it. */
  if path == "/dictionary" {
    let term = body.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !term.isEmpty else { return (400, "empty term") }
    let held = await MainActor.run { UIReferenceLibraryViewController.dictionaryHasDefinition(forTerm: term) }
    return (200, held ? "yes" : "no")
  }
  if path == "/look-up" {
    let term = body.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !term.isEmpty else { return (400, "empty term") }
    let shown = await MainActor.run { () -> Bool in
      guard let top = uppermost() else { return false }
      top.present(UIReferenceLibraryViewController(term: term), animated: true)
      return true
    }
    return shown ? (200, "shown") : (500, "no window")
  }
  if path == "/detect" {
    let text = body.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { return (400, "empty text") }
    let lines = hypothesisLines(of: text)
    return lines.isEmpty ? (500, "no hypothesis") : (200, lines)
  }
  /* Translating without a view to hang a session from came with iOS 26. */
  guard #available(iOS 26.0, *) else { return (503, "not on this system") }
  switch path {
  case "/ping":
    return (200, "ok \(PROTOCOL)")
  case "/quit":
    return (200, "bye")
  case "/available":
    guard let from = values["from"], let to = values["to"] else { return (400, "from/to missing") }
    var out = ""
    for target in to.split(separator: ",") {
      out += "\(target) \(statusWord(await pairStatus(from, String(target))))\n"
    }
    return (200, out)
  case "/translate":
    guard let from = values["from"], let to = values["to"] else { return (400, "from/to missing") }
    guard !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return (400, "empty text") }
    do {
      return (200, try await Sessions.shared.translate(from, to, body))
    } catch {
      return (500, "translation failed: \(error)")
    }
  case "/prepare":
    guard let from = values["from"], let to = values["targets"] else { return (400, "from/targets missing") }
    let targets = to.split(separator: ",").map(String.init)
    guard !targets.isEmpty else { return (200, "nothing") }
    return await prepare(from: from, targets: targets) ? (200, "shown") : (500, "no window")
  default:
    return (404, "unknown: " + path)
  }
}

@objc(TriglosaTranslation)
final class TriglosaTranslation: NSObject {
  /* One question; `done` is called once, on whatever thread the answer is
     ready on, with what the shell handed in as `context`. */
  @objc static func ask(
    _ route: String,
    body: String,
    context: UnsafeMutableRawPointer,
    done: @convention(c) (UnsafeMutableRawPointer, Int32, UnsafePointer<CChar>) -> Void
  ) {
    Task {
      let (status, text) = await answer(route, body)
      text.withCString { done(context, status, $0) }
    }
  }
}
