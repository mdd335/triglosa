/* Apple's translation, the routes the app and its translation sheet
   (src-tauri/ios/Sheet) answer alike — the same as a computer's helper
   (sidecar/translator.swift), read by the same page code
   (src/platform/translation.js). Nil for a route not among them.

   Raise PROTOCOL together with translator.swift and translation.js whenever
   a route's answer changes shape. */

import AVFoundation
import Foundation
import NaturalLanguage
import Translation

let PROTOCOL = 8

func statusWord(_ status: LanguageAvailability.Status) -> String {
  switch status {
  case .installed: return "installed"
  case .supported: return "supported"
  default: return "unsupported"
  }
}

func languages(_ from: String, _ to: String) -> (Locale.Language, Locale.Language) {
  (Locale.Language(identifier: from), Locale.Language(identifier: to))
}

/* Installed where either of Apple's two models is, because either will
   translate. Otherwise what the fast one says — that is the download worth
   asking for (see translator.swift for the measurement). */
@available(iOS 26.0, *)
func pairStatus(_ from: String, _ to: String) async -> LanguageAvailability.Status {
  let (source, target) = languages(from, to)
  let careful = await LanguageAvailability().status(from: source, to: target)
  guard #available(iOS 26.4, *) else { return careful }
  let fast = await LanguageAvailability(preferredStrategy: .lowLatency).status(from: source, to: target)
  return careful == .installed ? .installed : fast
}

@available(iOS 26.0, *)
func makeSession(_ from: String, _ to: String) async -> TranslationSession {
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
func hypothesisLines(of text: String) -> String {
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
func wordLines(_ text: String, _ code: String) -> String {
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
actor Sessions {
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

/* ---- The routes ---- */

func query(of route: String) -> (path: String, values: [String: String]) {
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

func translationAnswer(_ path: String, _ values: [String: String], _ body: String) async -> (Int32, String)? {
  /* Before a word is said: a button pressed to hear it is heard with the
     phone on silent, as Apple's own dictionary is; what a review says by
     itself keeps to the switch (author 2026-11-27). WebKit's voice speaks
     in the app's or the sheet's own audio session. */
  if path == "/audio" {
    let pressed = values["for"] == "press"
    await MainActor.run {
      let session = AVAudioSession.sharedInstance()
      try? session.setCategory(pressed ? .playback : .ambient, mode: .spokenAudio, options: [.mixWithOthers])
    }
    return (200, "ok")
  }
  if path == "/words" {
    guard let code = values["lang"] else { return (400, "lang missing") }
    return (200, wordLines(body, code))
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
  default:
    return nil
  }
}

