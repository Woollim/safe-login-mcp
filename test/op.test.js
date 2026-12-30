import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { OnePassword } from "../src/op.js";
import { run } from "../src/run.js";

const ID = "abcdefghijklmnopqrstuvwxyz";

test("unattended tokens are removed from the CLI environment", async () => {
  process.env.OP_SERVICE_ACCOUNT_TOKEN = "fake";
  process.env.OP_CONNECT_TOKEN = "fake";
  let seen;
  await new OnePassword({ vault: "v", runner: async (_c, _a, o) => { seen = o.env; return "2"; } }).version();
  delete process.env.OP_SERVICE_ACCOUNT_TOKEN;
  delete process.env.OP_CONNECT_TOKEN;
  assert.equal(Object.keys(seen).some((name) => /^OP_(SERVICE|CONNECT)/.test(name)), false);
});

test("items with unexpected IDs are ignored and other fields can not be read", async () => {
  const op = new OnePassword({ vault: "v", runner: async () => JSON.stringify([{ id: "../x", vault: { id: ID } }, { id: ID, title: "T", vault: { id: ID } }]) });
  assert.equal((await op.logins()).length, 1);
  await assert.rejects(op.read({ id: ID, vaultId: ID }, "notes"));
});

test("program output is not copied into errors", async () => {
  await assert.rejects(run(process.execPath, ["-e", "console.error('leak-me'); process.exit(3)"]), (error) => !/leak-me/.test(error.message + error.stack));
});

test("server starts and exposes exactly three tools", async () => {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["src/server.js"] }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ["fill_login_field", "find_logins_for_current_page", "login_status"]);
  await client.close();
});
