// A helper for the test VM: run with no arguments it waits for command
// files in /tmp/drive and runs each in the logged-in session; run with
// arguments it moves the pointer, clicks, presses keys or types.
import AppKit
import Foundation
import CoreGraphics
import ApplicationServices
import ScreenCaptureKit

let keys: [String: CGKeyCode] = [
  "a":0,"s":1,"d":2,"f":3,"h":4,"g":5,"z":6,"x":7,"c":8,"v":9,"b":11,"q":12,"w":13,"e":14,"r":15,
  "y":16,"t":17,"1":18,"2":19,"3":20,"4":21,"6":22,"5":23,"=":24,"9":25,"7":26,"-":27,"8":28,"0":29,
  "]":30,"o":31,"u":32,"[":33,"i":34,"p":35,"return":36,"l":37,"j":38,"'":39,"k":40,";":41,"\\":42,
  ",":43,"/":44,"n":45,"m":46,".":47,"tab":48,"space":49,"`":50,"delete":51,"escape":53,
  "left":123,"right":124,"down":125,"up":126,
]

func post(_ e: CGEvent?) { e?.post(tap: .cghidEventTap); usleep(20000) }

func mouse(_ type: CGEventType, _ x: Double, _ y: Double, _ button: CGMouseButton = .left, clicks: Int64 = 1) {
  let e = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: button)
  e?.setIntegerValueField(.mouseEventClickState, value: clicks)
  post(e)
}

/* The pointer carried to a point the way a hand carries it, for recordings:
   along a slight arc, fast in the middle and slow at both ends, about sixty
   steps a second, a held button dragged along. */
func glide(_ x: Double, _ y: Double, _ ms: Double, dragging: Bool = false, bendAtMost: Double = 0.12) {
  let from = CGEvent(source: nil)?.location ?? .zero
  let dx = x - from.x, dy = y - from.y
  let length = (dx * dx + dy * dy).squareRoot()
  let bend = Double.random(in: -bendAtMost...bendAtMost) * length
  let cx = from.x + dx / 2 - dy / max(length, 1) * bend
  let cy = from.y + dy / 2 + dx / max(length, 1) * bend
  let steps = max(2, Int(ms / 16))
  for i in 1...steps {
    let t = Double(i) / Double(steps)
    let e = t < 0.5 ? 4 * t * t * t : 1 - pow(-2 * t + 2, 3) / 2
    let px = (1 - e) * (1 - e) * from.x + 2 * (1 - e) * e * cx + e * e * x
    let py = (1 - e) * (1 - e) * from.y + 2 * (1 - e) * e * cy + e * e * y
    let event = CGEvent(mouseEventSource: nil, mouseType: dragging ? .leftMouseDragged : .mouseMoved,
                        mouseCursorPosition: CGPoint(x: px, y: py), mouseButton: .left)
    event?.post(tap: .cghidEventTap)
    usleep(16000)
  }
}

/* A part of the screen recorded to a movie, pointer included, for the
   README's demonstrations: `screencapture -v` records nothing in the VM. */
final class Finished: NSObject, SCRecordingOutputDelegate {
  let done = DispatchSemaphore(value: 0)
  func recordingOutputDidFinishRecording(_ recordingOutput: SCRecordingOutput) { done.signal() }
  func recordingOutput(_ recordingOutput: SCRecordingOutput, didFailWithError error: Error) {
    print("recording failed: \(error)"); done.signal()
  }
}

func record(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ seconds: Double, _ path: String) {
  let started = DispatchSemaphore(value: 0)
  let finished = Finished()
  var stream: SCStream?
  Task {
    do {
      let content = try await SCShareableContent.current
      guard let display = content.displays.first else { print("no display"); exit(1) }
      let config = SCStreamConfiguration()
      config.sourceRect = CGRect(x: x, y: y, width: w, height: h)
      let scale = Double(NSScreen.main?.backingScaleFactor ?? 1)
      config.width = Int(w * scale)
      config.height = Int(h * scale)
      config.minimumFrameInterval = CMTime(value: 1, timescale: 60)
      config.showsCursor = true
      config.ignoreShadowsDisplay = true
      let made = SCStream(filter: SCContentFilter(display: display, excludingWindows: []), configuration: config, delegate: nil)
      let output = SCRecordingOutputConfiguration()
      output.outputURL = URL(fileURLWithPath: path)
      output.outputFileType = .mov
      try made.addRecordingOutput(SCRecordingOutput(configuration: output, delegate: finished))
      try await made.startCapture()
      stream = made
    } catch { print("recording failed: \(error)"); exit(1) }
    started.signal()
  }
  started.wait()
  usleep(useconds_t(seconds * 1_000_000))
  let stopped = DispatchSemaphore(value: 0)
  Task { try? await stream?.stopCapture(); stopped.signal() }
  stopped.wait()
  _ = finished.done.wait(timeout: .now() + 10)
}

/* Typed at a person's pace, a little uneven. */
func typeSlowly(_ text: String, _ perSecond: Double) {
  for ch in text.utf16 {
    var c = ch
    let down = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: true)
    down?.keyboardSetUnicodeString(stringLength: 1, unicodeString: &c); down?.post(tap: .cghidEventTap)
    let up = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: false)
    up?.keyboardSetUnicodeString(stringLength: 1, unicodeString: &c); up?.post(tap: .cghidEventTap)
    usleep(useconds_t(1_000_000 / perSecond * Double.random(in: 0.6...1.5)))
  }
}

func combo(_ spec: String) {
  var flags: CGEventFlags = []
  var key: CGKeyCode? = nil
  for part in spec.lowercased().split(separator: "+").map(String.init) {
    switch part {
    case "cmd": flags.insert(.maskCommand)
    case "ctrl": flags.insert(.maskControl)
    case "alt", "opt": flags.insert(.maskAlternate)
    case "shift": flags.insert(.maskShift)
    default: key = keys[part]
    }
  }
  guard let code = key else { print("unknown key \(spec)"); exit(2) }
  let down = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: true); down?.flags = flags; post(down)
  let up = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: false); up?.flags = flags; post(up)
  // Let go of the modifiers too, or the next click counts as held with them.
  let release = CGEvent(source: nil); release?.type = .flagsChanged; release?.flags = []; post(release)
}

/* A web view builds its tree only for a client that says it needs one. */
func root(_ app: NSRunningApplication) -> AXUIElement {
  let element = AXUIElementCreateApplication(app.processIdentifier)
  AXUIElementSetAttributeValue(element, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
  usleep(300000)
  return element
}

/* The pointer glided onto the middle of a program's button called what a
label says, wherever the window's content has moved it. */
func glideTo(_ program: String, _ label: String, _ ms: Double) {
  let button = findButton(program, label)
  var at: CFTypeRef?, size: CFTypeRef?
  var point = CGPoint.zero, extent = CGSize.zero
  AXUIElementCopyAttributeValue(button, kAXPositionAttribute as CFString, &at)
  AXUIElementCopyAttributeValue(button, kAXSizeAttribute as CFString, &size)
  AXValueGetValue(at as! AXValue, .cgPoint, &point)
  AXValueGetValue(size as! AXValue, .cgSize, &extent)
  glide(point.x + extent.width / 2, point.y + extent.height / 2, ms, bendAtMost: 0.12)
}

/* Every element of a program's windows, as far down as a web page goes. */
func elements(_ element: AXUIElement, _ depth: Int = 0) -> [AXUIElement] {
  var value: CFTypeRef?
  guard depth < 40,
        AXUIElementCopyAttributeValue(element, kAXChildrenAttribute as CFString, &value) == .success,
        let children = value as? [AXUIElement] else { return [element] }
  return [element] + children.flatMap { elements($0, depth + 1) }
}

func text(_ element: AXUIElement, _ attribute: String) -> String {
  var value: CFTypeRef?
  AXUIElementCopyAttributeValue(element, attribute as CFString, &value)
  return value as? String ?? ""
}

/* A program's button called what a label says; asked a few times, as a
web page's elements come late. */
func findButton(_ program: String, _ label: String) -> AXUIElement {
  guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: program).first else { print("no \(program)"); exit(1) }
  var found: AXUIElement? = nil
  for _ in 1...10 where found == nil {
    found = elements(root(app)).first { one in
      text(one, kAXRoleAttribute) == kAXButtonRole && [kAXDescriptionAttribute, kAXTitleAttribute].contains { text(one, $0) == label }
    }
  }
  guard let button = found else { print("no button \(label)"); exit(1) }
  return button
}

/* A program's window whose title holds a text, moved so its top left
stands at x, y (points), and made as wide as width where that is not 0. */
func place(_ program: String, _ x: Double, _ y: Double, _ width: Double, _ title: String) {
  guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: program).first else { print("no \(program)"); exit(1) }
  var value: CFTypeRef?
  AXUIElementCopyAttributeValue(root(app), kAXWindowsAttribute as CFString, &value)
  guard let window = (value as? [AXUIElement] ?? []).first(where: { text($0, kAXTitleAttribute).contains(title) }) else { print("no window \(title)"); exit(1) }
  var point = CGPoint(x: x, y: y)
  if width > 0 {
    var size: CFTypeRef?
    var extent = CGSize.zero
    AXUIElementCopyAttributeValue(window, kAXSizeAttribute as CFString, &size)
    AXValueGetValue(size as! AXValue, .cgSize, &extent)
    extent.width = width
    AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &extent)!)
  }
  print(AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &point)!) == .success ? "placed" : "not placed")
}

/* The button of a program called what a label says, pressed. */
func press(_ program: String, _ label: String) {
  let button = findButton(program, label)
  print(AXUIElementPerformAction(button, kAXPressAction as CFString) == .success ? "pressed" : "not pressed")
}

/* A word in a program's text field: the field and where the word stands. */
func wordIn(_ program: String, _ word: String) -> (AXUIElement, NSRange)? {
  guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: program).first else { return nil }
  for one in elements(AXUIElementCreateApplication(app.processIdentifier)) where text(one, kAXRoleAttribute) == kAXTextAreaRole {
    let range = (text(one, kAXValueAttribute) as NSString).range(of: word)
    if range.location != NSNotFound { return (one, range) }
  }
  return nil
}

/* A program's text field, whole. */
func value(_ program: String) {
  guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: program).first else { exit(1) }
  let field = elements(AXUIElementCreateApplication(app.processIdentifier)).first { text($0, kAXRoleAttribute) == kAXTextAreaRole }
  print(field.map { text($0, kAXValueAttribute) } ?? "")
}

/* Every labelled element of a program, to find out what it is called. */
func list(_ program: String) {
  guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: program).first else { exit(1) }
  for one in elements(root(app)) {
    print(text(one, kAXRoleAttribute), "|", text(one, kAXDescriptionAttribute), "|", text(one, kAXTitleAttribute))
  }
}

/* Where a word stands: x, y, width, height. */
func bounds(_ program: String, _ word: String) {
  guard let (field, found) = wordIn(program, word) else { print("no \(word)"); exit(1) }
  var range = CFRange(location: found.location, length: found.length)
  var box: CFTypeRef?
  var rect = CGRect.zero
  guard let asked = AXValueCreate(.cfRange, &range),
        AXUIElementCopyParameterizedAttributeValue(field, kAXBoundsForRangeParameterizedAttribute as CFString, asked, &box) == .success,
        let value = box, AXValueGetValue(value as! AXValue, .cgRect, &rect) else { print("no box"); exit(1) }
  print(Int(rect.minX), Int(rect.minY), Int(rect.width), Int(rect.height))
}

func select(_ program: String, _ word: String) {
  guard let (field, found) = wordIn(program, word) else { print("no \(word)"); exit(1) }
  var range = CFRange(location: found.location, length: found.length)
  guard let asked = AXValueCreate(.cfRange, &range) else { exit(1) }
  print(AXUIElementSetAttributeValue(field, kAXSelectedTextRangeAttribute as CFString, asked) == .success ? "selected" : "not selected")
}

/* The windows on the screen, front first: owner and layer. */
func windows() {
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
  for one in list where (one[kCGWindowAlpha as String] as? Double ?? 0) > 0 {
    print(one[kCGWindowOwnerName as String] as? String ?? "?", one[kCGWindowLayer as String] as? Int ?? 0)
  }
}

func type(_ text: String) {
  for ch in text.utf16 {
    var c = ch
    let down = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: true)
    down?.keyboardSetUnicodeString(stringLength: 1, unicodeString: &c); post(down)
    let up = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: false)
    up?.keyboardSetUnicodeString(stringLength: 1, unicodeString: &c); post(up)
  }
}

let args = Array(CommandLine.arguments.dropFirst())
if !args.isEmpty {
  let n = { (i: Int) in Double(args[i]) ?? 0 }
  switch args[0] {
  case "move": mouse(.mouseMoved, n(1), n(2))
  case "click": mouse(.mouseMoved, n(1), n(2)); mouse(.leftMouseDown, n(1), n(2)); mouse(.leftMouseUp, n(1), n(2))
  case "double":
    mouse(.leftMouseDown, n(1), n(2)); mouse(.leftMouseUp, n(1), n(2))
    mouse(.leftMouseDown, n(1), n(2), clicks: 2); mouse(.leftMouseUp, n(1), n(2), clicks: 2)
  case "drag":
    mouse(.leftMouseDown, n(1), n(2))
    for i in 1...10 { let t = Double(i) / 10; mouse(.leftMouseDragged, n(1) + (n(3) - n(1)) * t, n(2) + (n(4) - n(2)) * t) }
    mouse(.leftMouseUp, n(3), n(4))
  case "glide": glide(n(1), n(2), args.count > 3 ? n(3) : 700, bendAtMost: args.count > 4 ? n(4) : 0.12)
  case "glidedrag": glide(n(1), n(2), args.count > 3 ? n(3) : 900, dragging: true)
  case "record": record(n(1), n(2), n(3), n(4), n(5), args[6])
  case "slowtype": typeSlowly(args[2...].joined(separator: " "), n(1))
  case "down": mouse(.mouseMoved, n(1), n(2)); mouse(.leftMouseDown, n(1), n(2))
  case "up": mouse(.leftMouseUp, n(1), n(2))
  case "key": combo(args[1])
  case "type": type(args[1...].joined(separator: " "))
  case "bounds": bounds(args[1], args[2...].joined(separator: " "))
  case "select": select(args[1], args[2...].joined(separator: " "))
  case "windows": windows()
  case "value": value(args[1])
  case "list": list(args[1])
  case "place": place(args[1], n(2), n(3), n(4), args[5...].joined(separator: " "))
  case "press": press(args[1], args[2...].joined(separator: " "))
  case "glideto": glideTo(args[1], args[3...].joined(separator: " "), n(2))
  case "where": let p = CGEvent(source: nil)?.location ?? .zero; print(p.x, p.y)
  case "trusted": print(CGPreflightPostEventAccess(), CGPreflightScreenCaptureAccess())
  case "ask": print(CGRequestPostEventAccess(), CGRequestScreenCaptureAccess())
  default: print("unknown \(args[0])"); exit(2)
  }
  exit(0)
}

let dir = URL(fileURLWithPath: "/tmp/drive")
try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
let me = Bundle.main.executablePath ?? CommandLine.arguments[0]
while true {
  let files = (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
  for name in files.sorted() where name.hasSuffix(".cmd") {
    let file = dir.appendingPathComponent(name)
    guard let script = try? String(contentsOf: file, encoding: .utf8) else { continue }
    try? FileManager.default.removeItem(at: file)
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/bin/sh")
    p.arguments = ["-c", script]
    var env = ProcessInfo.processInfo.environment
    env["DRIVE"] = me
    env["LANG"] = "en_US.UTF-8"
    p.environment = env
    let out = dir.appendingPathComponent(name.replacingOccurrences(of: ".cmd", with: ".tmp"))
    FileManager.default.createFile(atPath: out.path, contents: nil)
    let handle = try? FileHandle(forWritingTo: out)
    p.standardOutput = handle; p.standardError = handle
    try? p.run(); p.waitUntilExit()
    try? handle?.close()
    try? FileManager.default.moveItem(at: out, to: dir.appendingPathComponent(name.replacingOccurrences(of: ".cmd", with: ".out")))
  }
  usleep(100000)
}
