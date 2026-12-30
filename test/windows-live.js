// Manual test: node test/windows-live.js /password | /text | /framed
// Opens a temporary Chrome profile and uses a made-up password on local pages.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { trustedPage } from "../src/fill.js";
import { helper } from "../src/helper.js";
import { run } from "../src/run.js";

const SECRET = "Fake-비번-£9!'\"$`{}%~^+()";
let seen = "";
let last = 0;
const input = (type) => `<input id=i type=${type} autofocus><script>let n=0;i.focus();onfocus=()=>i.focus();i.oninput=()=>fetch('/seen?'+(++n),{method:'POST',body:i.value})</script>`;
const server = http.createServer((req, res) => {
  if (req.url.startsWith("/seen?")) {
    // Requests can arrive out of order, so keep only the newest value.
    const order = Number(req.url.slice(6));
    const parts = [];
    req.on("data", (part) => parts.push(part)).on("end", () => {
      if (order > last) { last = order; seen = Buffer.concat(parts).toString("utf8"); }
      res.end();
    });
    return;
  }
  res.setHeader("content-type", "text/html; charset=utf-8");
  const { port } = server.address();
  res.end(`<title>safe-login-test</title>` + ({
    "/password": input("password"), "/text": input("text"),
    "/framed": `<iframe src="http://127.0.0.1:${port}/password" allow="focus-without-user-activation"></iframe><script>onload=()=>frames[0].focus()</script>`,
  }[req.url] ?? ""));
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const origin = `http://localhost:${server.address().port}`;
const chrome = path.join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe");
const profile = mkdtempSync(path.join(os.tmpdir(), "safe-login-"));
const launch = (page) => spawn(chrome, [`--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-features=CalculateNativeWinOcclusion", "--new-window", origin + page], { stdio: "ignore" });

// Brings only this test's Chrome window to the front.
const activate = (pid) => run("powershell.exe", ["-NoProfile", "-Command", `
Add-Type -Namespace T -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);'
$h = (Get-Process -Id ${pid}).MainWindowHandle
[T.U]::keybd_event(0xE8,0,0,[UIntPtr]::Zero); [T.U]::keybd_event(0xE8,0,2,[UIntPtr]::Zero); [void][T.U]::SetForegroundWindow($h)`]);

const type = (state, extra = {}) => helper({ action: "type", text: SECRET, window: state.window, origin, requirePassword: true, ...extra });
const checks = {
  "/password": async (s) => {
    assert.equal(s.isPassword, true);
    assert.equal(trustedPage(s).origin, origin);
    await assert.rejects(type(s, { origin: "https://example.com" }), /page changed/);
    await type(s);
    await sleep(500);
    assert.equal(seen, SECRET);
  },
  "/text": async (s) => {
    assert.equal(s.isPassword, false);
    await assert.rejects(type(s), /field changed/);
    await sleep(300);
    assert.equal(seen, "");
  },
  "/framed": async (s) => assert.throws(() => trustedPage(s), /frame from another site/),
};
const page = process.argv[2];
const child = launch(page);
let state;
try {
  await sleep(3000);
  await activate(child.pid);
  for (let i = 0; i < 4; i++) {
    await sleep(500);
    state = await helper({ action: "inspect" }).catch((error) => ({ error: error.message }));
    if (state.urls?.at(-1) === origin + page && (page !== "/framed" || state.urls.length === 2)) break;
  }
  await checks[page](state);
  console.log("PASS", page);
} catch (error) {
  console.log("FAIL", page, error.message, JSON.stringify(state));
  process.exitCode = 1;
} finally {
  await run("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"]).catch(() => {});
  server.close();
  server.closeAllConnections();
  await sleep(1500);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { console.log("Could not remove", profile); }
}
