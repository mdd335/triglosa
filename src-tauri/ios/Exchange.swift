/* The vocabulary out and in on the iPhone, as a computer has it in its
   Downloads folder and its file dialog (settings.rs, export_file and
   import_file): the file the page wrote handed to the system's share sheet
   (`/exchange/share?name=…`, the file's text as the body), and the text of
   a file chosen in the Files app (`/exchange/choose`). A 404 says the
   reader closed the sheet without doing anything. */

import Foundation
import UIKit
import UniformTypeIdentifiers

/* A file's name and nothing else, ending in ".json" — the computer's rule
   (settings.rs, exportable). */
private func exportable(_ name: String) -> Bool {
  name.hasSuffix(".json") && !name.hasPrefix(".")
    && name.allSatisfy { $0.isLetter || $0.isNumber || "-. _".contains($0) }
}

/* Nothing larger than a vocabulary can be is read. */
private let LARGEST = 200 * 1024 * 1024

/* A file's text: UTF-8, or UTF-16 where a byte order mark says so. */
private func decoded(_ data: Data) -> String? {
  if data.starts(with: [0xFF, 0xFE]) || data.starts(with: [0xFE, 0xFF]) {
    return String(data: data, encoding: .utf16)
  }
  return String(data: data, encoding: .utf8)
}

/* The file written where the share sheet can take it from, and the sheet
   shown over the page: saved to Files, sent by AirDrop or mail, or left. */
@MainActor
private func share(_ name: String, _ text: String) async -> (Int32, String) {
  guard exportable(name) else { return (400, "not exported") }
  let folder = FileManager.default.temporaryDirectory.appendingPathComponent("export", isDirectory: true)
  let file = folder.appendingPathComponent(name)
  do {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    try Data(text.utf8).write(to: file, options: .atomic)
  } catch {
    return (500, error.localizedDescription)
  }
  guard let top = uppermost() else { return (500, "no view") }
  return await withCheckedContinuation { (done: CheckedContinuation<(Int32, String), Never>) in
    var finished = false
    var held = 0
    let finish = { (answer: (Int32, String)) in
      guard !finished else { return }
      finished = true
      noLongerStanding(held)
      done.resume(returning: answer)
    }
    held = whileStanding { finish((404, "")) }
    let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
    sheet.completionWithItemsHandler = { _, completed, _, failure in
      MainActor.assumeIsolated {
        if let failure { return finish((500, failure.localizedDescription)) }
        finish(completed ? (200, "ok") : (404, ""))
      }
    }
    /* An iPad shows the sheet as a popover, which needs a place. */
    if let popover = sheet.popoverPresentationController {
      popover.sourceView = top.view
      popover.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.midY, width: 0, height: 0)
      popover.permittedArrowDirections = []
    }
    top.present(sheet, animated: true)
  }
}

/* A file chosen in the Files app, copied out of wherever it lies; nothing
   where the reader cancels. */
@MainActor
private final class TextPicking: NSObject, UIDocumentPickerDelegate {
  private var finish: ((URL?) -> Void)?
  init(_ finish: @escaping (URL?) -> Void) { self.finish = finish }

  private func end(_ file: URL?) {
    finish?(file)
    finish = nil
  }

  func giveUp() { end(nil) }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    end(urls.first)
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    end(nil)
  }
}

@MainActor
private func choose() async -> (Int32, String) {
  guard let top = uppermost() else { return (500, "no view") }
  let file: URL? = await withCheckedContinuation { (done: CheckedContinuation<URL?, Never>) in
    var picking: TextPicking?
    var held = 0
    picking = TextPicking { file in
      noLongerStanding(held)
      done.resume(returning: file)
      picking = nil
    }
    held = whileStanding { picking?.giveUp() }
    /* A chatbot's file may come as plain text; anything else is offered
       greyed out. */
    let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.json, .plainText], asCopy: true)
    picker.allowsMultipleSelection = false
    picker.delegate = picking
    top.present(picker, animated: true)
  }
  guard let file else { return (404, "") }
  defer { try? FileManager.default.removeItem(at: file) }
  let size = (try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
  if size > LARGEST { return (413, "too large") }
  guard let data = try? Data(contentsOf: file) else { return (500, "unreadable") }
  guard let text = decoded(data) else { return (415, "not text") }
  return (200, text)
}

/* One of the routes, or nil where `path` is none of them. */
func exchangeAnswer(_ path: String, _ values: [String: String], _ body: String) async -> (Int32, String)? {
  switch path {
  case "/exchange/share": return await share(values["name"] ?? "", body)
  case "/exchange/choose": return await choose()
  default: return nil
  }
}
