// macOS helper for safe-login-mcp. Reads one base64 JSON request from stdin.
import AppKit
import ApplicationServices
import Carbon
import Foundation
import LocalAuthentication

struct Failure: Error { let message: String }

let browsers: Set<String> = ["com.google.Chrome", "com.microsoft.edgemac", "com.brave.Browser", "com.apple.Safari"]

func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
  var value: CFTypeRef?
  return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
}

func element(_ value: CFTypeRef?) -> AXUIElement? {
  guard let value = value, CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
  return (value as! AXUIElement)
}

func address(_ value: CFTypeRef?) -> String? {
  if let url = value as? URL { return url.absoluteString }
  return value as? String
}

struct PageState { let pid: pid_t; let urls: [String]; let isPassword: Bool; let isEditable: Bool }

func inspect() throws -> PageState {
  guard AXIsProcessTrusted() else {
    throw Failure(message: "Allow Accessibility access for the app that runs this server: System Settings > Privacy & Security > Accessibility.")
  }
  guard let app = NSWorkspace.shared.frontmostApplication, browsers.contains(app.bundleIdentifier ?? "") else {
    throw Failure(message: "The front window is not a supported browser (Chrome, Edge, Brave, Safari).")
  }
  let root = AXUIElementCreateApplication(app.processIdentifier)
  var focused = element(attribute(root, kAXFocusedUIElementAttribute))
  if focused == nil {
    // Chromium turns on page accessibility only when asked.
    AXUIElementSetAttributeValue(root, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
    Thread.sleep(forTimeInterval: 1)
    focused = element(attribute(root, kAXFocusedUIElementAttribute))
  }
  guard let field = focused else { throw Failure(message: "No field is focused in the browser.") }
  let role = attribute(field, kAXRoleAttribute) as? String
  let subrole = attribute(field, kAXSubroleAttribute) as? String
  var urls: [String] = []
  var current: AXUIElement? = field
  var depth = 0
  while let item = current, depth < 500 {
    if attribute(item, kAXRoleAttribute) as? String == "AXWebArea" {
      guard let url = address(attribute(item, "AXURL")) else { throw Failure(message: "The page address could not be read.") }
      urls.append(url)
    }
    current = element(attribute(item, kAXParentAttribute))
    depth += 1
  }
  guard depth < 500, !urls.isEmpty else { throw Failure(message: "Click a field on the web page first.") }
  return PageState(pid: app.processIdentifier, urls: urls,
                   isPassword: subrole == kAXSecureTextFieldSubrole,
                   isEditable: role == kAXTextFieldRole || role == kAXComboBoxRole)
}

func sameOrigin(_ url: String, _ origin: String) -> Bool {
  guard let a = URLComponents(string: url), let b = URLComponents(string: origin) else { return false }
  func port(_ c: URLComponents) -> Int { c.port ?? (c.scheme == "https" ? 443 : 80) }
  return a.scheme == b.scheme && a.host != nil && a.host?.lowercased() == b.host?.lowercased() && port(a) == port(b)
}

func type(_ text: String, pid: pid_t, origin: String, requirePassword: Bool) throws {
  if NSWorkspace.shared.frontmostApplication?.processIdentifier != pid {
    NSRunningApplication(processIdentifier: pid)?.activate(options: [])
    Thread.sleep(forTimeInterval: 0.5)
  }
  let held = CGEventSource.flagsState(.combinedSessionState).intersection([.maskShift, .maskControl, .maskAlternate, .maskCommand])
  guard held.isEmpty else { throw Failure(message: "A modifier key is held down. Release it and try again.") }
  func verify() throws {
    let s = try inspect()
    guard s.pid == pid else { throw Failure(message: "The browser changed. Typing stopped.") }
    guard s.urls.allSatisfy({ sameOrigin($0, origin) }) else { throw Failure(message: "The page changed. Typing stopped.") }
    guard s.isEditable, !requirePassword || s.isPassword else { throw Failure(message: "The focused field changed. Typing stopped.") }
  }
  try verify()
  // Events go to the browser process only, so another app can not receive them.
  for character in text {
    let units = Array(String(character).utf16)
    for down in [true, false] {
      guard let event = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: down) else { throw Failure(message: "macOS blocked the typing.") }
      event.flags = []
      event.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
      event.postToPid(pid)
    }
    usleep(4000)
  }
}

func approve(_ message: String) throws {
  let context = LAContext()
  context.localizedFallbackTitle = ""  // Touch ID only: hide the password button.
  var problem: NSError?
  guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &problem) else {
    throw Failure(message: "Touch ID is required for approval. Set it up in System Settings, or unlock it if it is locked.")
  }
  let done = DispatchSemaphore(value: 0)
  var approved = false
  context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: message) { ok, _ in approved = ok; done.signal() }
  guard done.wait(timeout: .now() + 100) == .success else { context.invalidate(); throw Failure(message: "Approval timed out.") }
  guard approved else { throw Failure(message: "The user did not approve.") }
}

func reply(_ value: [String: Any]) {
  FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: value))
}

do {
  guard let line = readLine(), let data = Data(base64Encoded: line),
        let request = try JSONSerialization.jsonObject(with: data) as? [String: Any],
        let action = request["action"] as? String else { throw Failure(message: "Invalid request.") }
  switch action {
  case "status":
    let ready = LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
    reply(["ok": true, "approval": "Touch ID: \(ready ? "Available" : "Unavailable"), Accessibility: \(AXIsProcessTrusted() ? "Allowed" : "Not allowed")"])
  case "inspect":
    let s = try inspect()
    reply(["ok": true, "window": String(s.pid), "urls": s.urls, "isPassword": s.isPassword, "isEditable": s.isEditable])
  case "approve":
    try approve(request["message"] as? String ?? "")
    reply(["ok": true])
  case "type":
    guard let text = request["text"] as? String, let window = request["window"] as? String, let pid = pid_t(window),
          let origin = request["origin"] as? String, let requirePassword = request["requirePassword"] as? Bool else { throw Failure(message: "Invalid request.") }
    try type(text, pid: pid, origin: origin, requirePassword: requirePassword)
    reply(["ok": true])
  default: throw Failure(message: "Unknown action.")
  }
} catch let failure as Failure {
  reply(["ok": false, "error": failure.message])
} catch {
  reply(["ok": false, "error": "The helper failed."])
}
