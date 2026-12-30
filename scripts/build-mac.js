// Compiles the macOS helper. Needs the Xcode Command Line Tools (xcode-select --install).
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

if (process.platform !== "darwin") {
  console.error("build:mac only runs on macOS.");
  process.exit(1);
}
const root = fileURLToPath(new URL("..", import.meta.url));
mkdirSync(`${root}native/bin`, { recursive: true });
execFileSync("swiftc", ["-O", `${root}native/helper.swift`, "-o", `${root}native/bin/helper`], { stdio: "inherit" });
console.log("Built native/bin/helper");
