import { spawn } from "node:child_process";

// Runs a program without a shell. Output is never copied into error messages,
// because it could contain a secret.
export function run(command, args, { input = "", timeoutMs = 30_000, env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"], env, windowsHide: true });
    let stdout = "";
    let stderr = "";
    let failure;
    const fail = (message) => {
      failure ??= new Error(message);
      child.kill();
    };
    const timer = setTimeout(() => fail("Timed out waiting for a local program or approval."), timeoutMs);
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
      if (stdout.length > 8_000_000) fail("Local program returned too much output.");
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      if (stderr.length < 20_000) stderr += chunk;
    });
    child.stdin.on("error", () => {});
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new Error(error.code === "ENOENT" ? `Program not found: ${command}` : "Could not start a local program."));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (failure) return reject(failure);
      if (code !== 0) {
        const error = new Error(`Local program failed (exit ${code}).`);
        error.locked = /sign.?in|authoriz|authenticat|locked|connect/i.test(stderr);
        return reject(error);
      }
      resolve(stdout);
    });
    child.stdin.end(input);
  });
}
