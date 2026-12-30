import { run } from "./run.js";

const ID = /^[a-z0-9]{26}$/i;

// Only 1Password desktop-app sign-in is supported. Tokens that would allow
// unattended access are removed so 1Password's own unlock prompt always applies.
function safeEnv() {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (/^OP_(SERVICE_ACCOUNT_TOKEN|CONNECT_|SESSION)/i.test(name)) delete env[name];
  }
  return env;
}

export class OnePassword {
  constructor({ vault, account, command = "op", runner = run }) {
    Object.assign(this, { vault, account, command, runner });
  }

  async #op(args) {
    const full = this.account ? [...args, "--account", this.account] : args;
    try {
      return await this.runner(this.command, full, { timeoutMs: 90_000, env: safeEnv() });
    } catch (error) {
      if (error.locked) throw new Error("1Password is locked or the CLI is not connected. Unlock the 1Password app and approve the request.");
      throw new Error(`1Password CLI: ${error.message}`);
    }
  }

  async version() {
    return (await this.#op(["--version"])).trim();
  }

  async logins() {
    const items = JSON.parse(await this.#op(["item", "list", "--vault", this.vault, "--categories", "Login", "--format", "json"]) || "[]");
    return items.filter((item) => ID.test(item.id) && ID.test(item.vault?.id)).map((item) => ({
      id: item.id,
      vaultId: item.vault.id,
      title: String(item.title ?? ""),
      urls: (item.urls ?? []).map((entry) => entry.href),
    }));
  }

  async read(item, field) {
    if (field !== "username" && field !== "password") throw new Error("Unsupported field.");
    return await this.#op(["read", "--no-newline", `op://${item.vaultId}/${item.id}/${field}`]);
  }
}
