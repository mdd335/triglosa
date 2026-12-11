/* The vocabulary's reminders on the iPhone: the number on the app's symbol
   and a daily note that cards are due.

   Nothing runs at the moment a reminder comes, so the page works each one
   out beforehand (src/reminders.js) — a card's day is known the moment it
   is answered, and nothing changes it but another answer in the app — and
   hands the whole plan over whenever the vocabulary or the settings
   change, or the app goes to the background: every note of this app's
   still waiting is taken back and the plan laid down in its place. A day
   with nothing due at the reminder's time has no note at all; the symbol's
   number is set now and at each day's turn ahead.

   Reached through the routes Translation.swift answers (`/reminders`,
   `/reminded`), and told of the app's scene connecting by the shell
   (mobile.rs): from then on a note tapped while the app runs is heard
   here, and a note tapped to start it is among the scene's options. */

import Foundation
import UIKit
import UserNotifications

private let PREFIX = "triglosa.reminder."

private struct Note: Decodable {
  let at: Double
  let body: String
  let badge: Int?
}

private struct Plan: Decodable {
  /* The number on the symbol now, or nil where it is not shown. */
  let badge: Int?
  let notes: [Note]
  /* Whether the system may ask the reader for leave now: only on the
     reader's own switch, never by itself. */
  let ask: Bool
}

/* Whether a note was tapped since the page last asked. */
@MainActor private var tapped = false

@objc(TriglosaReminders)
final class TriglosaReminders: NSObject, UNUserNotificationCenterDelegate {
  static let shared = TriglosaReminders()

  /* A scene connecting: the delegate set before any note can be tapped in
     a running app, and a tap that started it kept. */
  @objc static func sceneConnecting(_ options: UIScene.ConnectionOptions?) {
    UNUserNotificationCenter.current().delegate = shared
    if options?.notificationResponse?.notification.request.identifier.hasPrefix(PREFIX) == true {
      MainActor.assumeIsolated { tapped = true }
    }
  }

  /* In front: no note over the app itself, only its number. The system's
     answer is handed back on the main thread and at once: the async form
     of these two hands it back from a thread of its own, and UIKit ends
     the app over it (a tapped reminder opened the home screen). */
  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([.badge])
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    let ours = response.notification.request.identifier.hasPrefix(PREFIX)
    DispatchQueue.main.async {
      if ours { MainActor.assumeIsolated { tapped = true } }
      completionHandler()
    }
  }
}

/* "1" once after a note was tapped, else "". */
func reminded() async -> (Int32, String) {
  await MainActor.run {
    let was = tapped
    tapped = false
    return (200, was ? "1" : "")
  }
}

/* The plan laid down; answers "off" where nothing is wanted, "granted" or
   "denied". */
func planReminders(_ body: String) async -> (Int32, String) {
  guard let data = body.data(using: .utf8), let plan = try? JSONDecoder().decode(Plan.self, from: data) else {
    return (400, "no plan")
  }
  let center = UNUserNotificationCenter.current()
  let waiting = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix(PREFIX) }
  center.removePendingNotificationRequests(withIdentifiers: waiting)
  if plan.badge == nil && plan.notes.isEmpty {
    try? await center.setBadgeCount(0)
    return (200, "off")
  }
  var settings = await center.notificationSettings()
  /* One question for all three: iOS asks once, and a second question for
     more is never shown. */
  if settings.authorizationStatus == .notDetermined && plan.ask {
    _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge])
    settings = await center.notificationSettings()
  }
  let allowed = settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional
  guard allowed else { return (200, "denied") }
  try? await center.setBadgeCount(plan.badge ?? 0)
  let now = Date()
  for (index, note) in plan.notes.enumerated() {
    let when = Date(timeIntervalSince1970: note.at / 1000)
    guard when > now else { continue }
    let content = UNMutableNotificationContent()
    if !note.body.isEmpty {
      content.body = note.body
      content.sound = .default
    }
    if let badge = note.badge { content.badge = NSNumber(value: badge) }
    let parts = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: when)
    let trigger = UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
    let request = UNNotificationRequest(identifier: "\(PREFIX)\(index)", content: content, trigger: trigger)
    try? await center.add(request)
  }
  return (200, "granted")
}
