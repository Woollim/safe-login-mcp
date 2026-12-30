# Windows helper for safe-login-mcp. Reads one base64 JSON request from stdin.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Write-Result($value) { [Console]::Out.Write(($value | ConvertTo-Json -Compress)) }

try {
  $request = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadLine())) | ConvertFrom-Json
  [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false

  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Automation;

public class PageState {
  public long Window; public List<string> Urls = new List<string>(); public bool IsPassword; public bool IsEditable;
}

public static class SafeLogin {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);

  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk; public ushort scan; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx; public int dy; public uint data; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }

  static readonly HashSet<string> Browsers = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "chrome", "msedge", "brave" };

  static string DocumentUrl(AutomationElement e) {
    object p;
    return e.TryGetCurrentPattern(ValuePattern.Pattern, out p) ? ((ValuePattern)p).Current.Value : null;
  }

  // Chromium builds its page accessibility tree only after the first request, so ask and wait briefly.
  public static PageState Inspect() {
    for (int attempt = 0; ; attempt++) {
      try { return InspectOnce(); }
      catch (PageNotReady) {
        if (attempt == 10) throw new Exception("Click a field on the web page first.");
        AutomationElement.FromHandle(GetForegroundWindow()).FindFirst(TreeScope.Descendants,
          new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Document));
        Thread.Sleep(300);
      }
    }
  }

  class PageNotReady : Exception { }

  static PageState InspectOnce() {
    IntPtr window = GetForegroundWindow();
    uint pid; GetWindowThreadProcessId(window, out pid);
    if (!Browsers.Contains(Process.GetProcessById((int)pid).ProcessName))
      throw new Exception("The front window is not a supported browser (Chrome, Edge, Brave).");
    AutomationElement focused = AutomationElement.FocusedElement;
    if (focused == null || focused.Current.ProcessId != (int)pid) throw new Exception("No field is focused in the browser.");
    PageState s = new PageState { Window = window.ToInt64() };
    s.IsPassword = focused.Current.IsPassword;
    object vp;
    s.IsEditable = focused.Current.ControlType == ControlType.Edit && focused.Current.IsEnabled
      && focused.TryGetCurrentPattern(ValuePattern.Pattern, out vp) && !((ValuePattern)vp).Current.IsReadOnly;
    bool insideWindow = false;
    // Page addresses come from the documents around the focused field, not from the address bar text.
    for (AutomationElement e = focused; e != null; e = TreeWalker.RawViewWalker.GetParent(e)) {
      if (e.Current.ControlType == ControlType.Document) {
        // Every page around the field is reported. An <iframe> element itself has no address and is skipped.
        string url = DocumentUrl(e);
        if (!String.IsNullOrEmpty(url)) s.Urls.Add(url);
        else if (e.Current.AutomationId == "RootWebArea") throw new PageNotReady();
      }
      if (e.Current.NativeWindowHandle == window.ToInt32()) { insideWindow = true; break; }
    }
    if (!insideWindow || s.Urls.Count == 0) throw new PageNotReady();
    return s;
  }

  public static void Type(string text, long window, string origin, bool requirePassword) {
    IntPtr target = new IntPtr(window);
    if (GetForegroundWindow() != target) { SetForegroundWindow(target); Thread.Sleep(300); }
    foreach (int key in new[] { 0x10, 0x11, 0x12, 0x5B, 0x5C })
      if ((GetAsyncKeyState(key) & 0x8000) != 0) throw new Exception("A modifier key is held down. Release it and try again.");

    INPUT[] inputs = new INPUT[text.Length * 2];
    for (int i = 0; i < text.Length; i++) {
      inputs[i * 2].type = 1; inputs[i * 2].u.ki.scan = text[i]; inputs[i * 2].u.ki.flags = 4;
      inputs[i * 2 + 1].type = 1; inputs[i * 2 + 1].u.ki.scan = text[i]; inputs[i * 2 + 1].u.ki.flags = 6;
    }
    PageState s = Inspect();
    if (s.Window != window) throw new Exception("The browser window changed. Nothing was typed.");
    if (!s.Urls.TrueForAll(delegate(string url) { return SameOrigin(url, origin); })) throw new Exception("The page changed. Nothing was typed.");
    if (!s.IsEditable || (requirePassword && !s.IsPassword)) throw new Exception("The focused field changed. Nothing was typed.");
    // One SendInput call, so other input can not be mixed in.
    if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT))) != inputs.Length) throw new Exception("Windows blocked the typing.");
  }

  static bool SameOrigin(string url, string origin) {
    Uri a, b;
    return Uri.TryCreate(url, UriKind.Absolute, out a) && Uri.TryCreate(origin, UriKind.Absolute, out b)
      && a.Scheme == b.Scheme && a.Port == b.Port && String.Equals(a.IdnHost, b.IdnHost, StringComparison.OrdinalIgnoreCase);
  }
}
'@

  function Wait-WinRt($operation, [Type]$type, [int]$ms) {
    $method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    } | Select-Object -First 1
    $task = $method.MakeGenericMethod($type).Invoke($null, @($operation))
    if (-not $task.Wait($ms)) { throw 'Approval timed out.' }
    $task.Result
  }
  function Get-HelloStatus {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    [void][Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
    Wait-WinRt ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability]) 10000
  }

  switch ($request.action) {
    'status' { Write-Result @{ ok = $true; approval = "Windows Hello: $(Get-HelloStatus)" } }
    'inspect' {
      $s = [SafeLogin]::Inspect()
      Write-Result @{ ok = $true; window = "$($s.Window)"; urls = @($s.Urls); isPassword = $s.IsPassword; isEditable = $s.IsEditable }
    }
    'approve' {
      $status = Get-HelloStatus
      if ("$status" -ne 'Available') { throw "Windows Hello is not set up ($status). Add a PIN in Settings > Accounts > Sign-in options." }
      $answer = Wait-WinRt ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync([string]$request.message)) ([Windows.Security.Credentials.UI.UserConsentVerificationResult]) 100000
      if ("$answer" -ne 'Verified') { throw "The user did not approve ($answer)." }
      Write-Result @{ ok = $true }
    }
    'type' {
      [SafeLogin]::Type([string]$request.text, [long]$request.window, [string]$request.origin, [bool]$request.requirePassword)
      Write-Result @{ ok = $true }
    }
    default { throw 'Unknown action.' }
  }
} catch {
  $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }
  Write-Result @{ ok = $false; error = $e.Message }
}
