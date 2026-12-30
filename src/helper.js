import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import path from "node:path";
import { run } from "./run.js";

const native = fileURLToPath(new URL("../native/", import.meta.url));

function command() {
  if (process.platform === "win32") {
    const powershell = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    return [powershell, ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", path.join(native, "helper.ps1")]];
  }
  if (process.platform === "darwin") {
    const binary = path.join(native, "bin", "helper");
    if (!existsSync(binary)) throw new Error("macOS helper is not built. Run: npm run build:mac");
    return [binary, []];
  }
  throw new Error("Only macOS and Windows are supported.");
}

// The request, including any secret, goes through stdin and never through arguments.
export async function helper(request, timeoutMs = 30_000) {
  const [program, args] = command();
  const encoded = Buffer.from(JSON.stringify(request), "utf8").toString("base64");
  const output = await run(program, args, { input: `${encoded}\n`, timeoutMs });
  const result = JSON.parse(output.trim());
  if (!result.ok) throw new Error(String(result.error));
  return result;
}
