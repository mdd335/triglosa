/* Syncing on the iPhone: the app's own folder in the reader's iCloud Drive
   (the container iCloud.de.mdd335.triglosa, shown as "Triglosa"), where
   each device writes a file of its own and reads the others'
   (src/sync.js). The Mac's app writes into the same folder from its side.

   Reached through the routes Translation.swift answers: `/sync/list` hands
   every device's file to the page as [{ name, text }], `/sync/write?name=`
   writes this device's whole, `/sync/remove?name=` takes away a copy iCloud
   made of it, `/sync/held?name=` says whether iCloud holds this device's
   file back. A file iCloud has not brought onto the phone yet, or
   of which it knows a newer version than the phone holds, is asked for and
   waited on a moment; one still on its way is read the next time.
   A fault names its kind first ("icloud:", "write:"), which the page puts
   into words. */

import Foundation

private let CONTAINER = "iCloud.de.mdd335.triglosa"
private let WAIT = 5.0

private struct Copy: Encodable {
  let name: String
  let text: String
}

/* The folder, made where it is not there yet; nil where the reader is not
   signed in to iCloud or iCloud Drive is off for the app. Never asked on
   the main thread: the first time it may take a while. */
private func folder() -> URL? {
  guard FileManager.default.ubiquityIdentityToken != nil,
        let root = FileManager.default.url(forUbiquityContainerIdentifier: CONTAINER) else { return nil }
  let documents = root.appendingPathComponent("Documents", isDirectory: true)
  try? FileManager.default.createDirectory(at: documents, withIntermediateDirectories: true)
  return documents
}

/* A file's name and nothing else. */
private func plainName(_ name: String) -> Bool {
  name.hasSuffix(".json") && !name.hasPrefix(".")
    && name.allSatisfy { $0.isLetter || $0.isNumber || "-. _()".contains($0) }
}

/* iCloud's stand-in for a file not yet here: ".name.json.icloud". */
private func awaited(_ name: String) -> String? {
  guard name.hasPrefix("."), name.hasSuffix(".icloud") else { return nil }
  let real = String(name.dropFirst().dropLast(".icloud".count))
  return plainName(real) ? real : nil
}

private func names(in documents: URL) -> [String] {
  (try? FileManager.default.contentsOfDirectory(atPath: documents.path)) ?? []
}

private func coordinatedRead(_ url: URL) -> String? {
  var text: String?
  var failure: NSError?
  NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &failure) { at in
    text = try? String(contentsOf: at, encoding: .utf8)
  }
  return text
}

/* Whether the phone holds the newest version iCloud knows of. A file
   brought once is not brought again by itself on the iPhone: iCloud only
   notes that a newer one exists until it is asked for. A fresh URL each
   time, as a URL keeps the values it read. */
private func current(_ documents: URL, _ name: String) -> Bool {
  let values = try? documents.appendingPathComponent(name).resourceValues(forKeys: [.ubiquitousItemDownloadingStatusKey])
  guard let status = values?.ubiquitousItemDownloadingStatus else { return true }
  return status == .current
}

private func list() async -> (Int32, String) {
  guard let documents = folder() else { return (503, "icloud: not signed in") }
  var waiting = Set<String>()
  for name in names(in: documents) {
    let real: String
    if let missing = awaited(name) {
      real = missing
    } else if plainName(name) && !current(documents, name) {
      real = name
    } else {
      continue
    }
    try? FileManager.default.startDownloadingUbiquitousItem(at: documents.appendingPathComponent(real))
    waiting.insert(real)
  }
  /* What iCloud was asked to bring, waited on a few seconds. */
  let until = Date().addingTimeInterval(WAIT)
  while !waiting.isEmpty && Date() < until {
    try? await Task.sleep(nanoseconds: 300_000_000)
    let here = Set(names(in: documents))
    waiting = waiting.filter { !here.contains($0) || here.contains(".\($0).icloud") || !current(documents, $0) }
  }
  var copies: [Copy] = []
  for name in names(in: documents).sorted() where plainName(name) {
    if let text = coordinatedRead(documents.appendingPathComponent(name)) {
      copies.append(Copy(name: name, text: text))
    }
  }
  guard let data = try? JSONEncoder().encode(copies), let out = String(data: data, encoding: .utf8) else {
    return (500, "unknown: not encoded")
  }
  return (200, out)
}

private func write(_ name: String, _ text: String) -> (Int32, String) {
  guard let documents = folder() else { return (503, "icloud: not signed in") }
  guard plainName(name) else { return (400, "write: not a file name") }
  var failure: NSError?
  var written = false
  NSFileCoordinator().coordinate(writingItemAt: documents.appendingPathComponent(name), options: .forReplacing, error: &failure) { at in
    written = (try? Data(text.utf8).write(to: at, options: .atomic)) != nil
  }
  return written ? (200, "ok") : (500, "write: \(failure?.localizedDescription ?? "not written")")
}

private func remove(_ name: String) -> (Int32, String) {
  guard let documents = folder() else { return (503, "icloud: not signed in") }
  guard plainName(name) else { return (400, "write: not a file name") }
  var failure: NSError?
  NSFileCoordinator().coordinate(writingItemAt: documents.appendingPathComponent(name), options: .forDeleting, error: &failure) { at in
    try? FileManager.default.removeItem(at: at)
  }
  return (200, "ok")
}

/* Whether iCloud holds this device's file back: "quota" for want of room
   — the reader's iCloud storage full —, "waiting" while it is not up yet
   for any other reason (the page says so only after a while: every file
   waits a moment after a write), "" once it is up. Asked after each sync;
   the write itself succeeds on the phone either way. */
private func held(_ name: String) -> (Int32, String) {
  guard let documents = folder(), plainName(name) else { return (200, "") }
  let keys: Set<URLResourceKey> = [.isUbiquitousItemKey, .ubiquitousItemIsUploadedKey, .ubiquitousItemUploadingErrorKey]
  guard let values = try? documents.appendingPathComponent(name).resourceValues(forKeys: keys),
        values.isUbiquitousItem == true else { return (200, "") }
  if values.ubiquitousItemUploadingError?.code == CocoaError.Code.ubiquitousFileNotUploadedDueToQuota.rawValue {
    return (200, "quota")
  }
  return (200, values.ubiquitousItemIsUploaded == false ? "waiting" : "")
}

/* One of the routes, or nil where `path` is none of them. */
func syncAnswer(_ path: String, _ values: [String: String], _ body: String) async -> (Int32, String)? {
  switch path {
  case "/sync/list": return await list()
  case "/sync/write": return write(values["name"] ?? "", body)
  case "/sync/remove": return remove(values["name"] ?? "")
  case "/sync/held": return held(values["name"] ?? "")
  default: return nil
  }
}
