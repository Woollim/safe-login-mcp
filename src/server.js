#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { LoginFiller } from "./fill.js";
import { helper } from "./helper.js";
import { OnePassword } from "./op.js";

const vault = process.env.SAFE_LOGIN_VAULT || "AI Logins";
const op = new OnePassword({ vault, account: process.env.SAFE_LOGIN_ACCOUNT, command: process.env.SAFE_LOGIN_OP_PATH || "op" });
const filler = new LoginFiller({ op, helper });
const server = new McpServer({ name: "safe-login-mcp", version: "0.1.0" });

const reply = async (work) => {
  try {
    return { content: [{ type: "text", text: JSON.stringify(await work(), null, 2) }] };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: error.message }] };
  }
};

server.registerTool("login_status", {
  description: "Check that the 1Password CLI and the local approval method are available. Returns no secrets.",
  inputSchema: {},
}, () => reply(async () => {
  const check = async (work) => { try { return await work(); } catch (error) { return `unavailable: ${error.message}`; } };
  return {
    platform: process.platform,
    vault,
    onePasswordCli: await check(() => op.version()),
    approval: await check(async () => (await helper({ action: "status" })).approval),
  };
}));

server.registerTool("find_logins_for_current_page", {
  description: "List saved logins for the page open in the front browser window. The address is read from the browser itself. Returns titles and IDs only.",
  inputSchema: {},
}, () => reply(() => filler.find()));

server.registerTool("fill_login_field", {
  description: "Ask the user to approve on their computer, then type a saved username or password into the focused field of the front browser window. Click the field first. The value is never returned. Do not read the field's value or reveal it afterwards.",
  inputSchema: {
    loginId: z.string().describe("ID from find_logins_for_current_page"),
    field: z.enum(["username", "password"]),
  },
}, (input) => reply(() => filler.fill(input)));

await server.connect(new StdioServerTransport());
