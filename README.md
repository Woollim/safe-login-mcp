# safe-login-mcp

[한국어](README.ko.md)

A small local MCP server that lets an AI agent ask for a saved 1Password login to be filled in your browser. The password is typed on your computer and is never returned to the AI by this server. macOS and Windows only.

> **Experimental and not independently audited.** Unofficial: not affiliated with 1Password. Start with low-risk accounts.

## How it works

1. The agent clicks a login field and calls `fill_login_field`.
2. The server reads the page address from the browser's accessibility tree. It does not trust an address given by the agent.
3. The login must be saved in 1Password for exactly that host (`www.` is ignored). HTTPS is required, except for localhost.
4. You approve **every fill** with Windows Hello or Touch ID. The Mac login password is not accepted.
5. The value is read with the 1Password CLI. The page and field are checked again, then it is typed directly. The clipboard is not used.

Passwords are typed only into password fields. Fields inside frames from another site are refused.

| Tool | Returns |
| --- | --- |
| `login_status` | Whether the CLI and approval method are ready |
| `find_logins_for_current_page` | Titles and IDs of logins saved for the open page |
| `fill_login_field` | Which field was filled, never its value |

## Requirements

- Node.js 20+
- 1Password desktop app and [1Password CLI](https://developer.1password.com/docs/cli/get-started/), with **Settings > Developer > Integrate with 1Password CLI** on
- Windows: Windows Hello (a PIN is enough) and Chrome, Edge or Brave
- macOS: a Mac or keyboard with Touch ID, Xcode Command Line Tools, and Chrome, Edge, Brave or Safari

## Install

```bash
git clone https://github.com/Woollim/safe-login-mcp.git
cd safe-login-mcp
npm ci
npm run build:mac   # macOS only
```

In 1Password, create a vault named `AI Logins` and put only the logins you want to use in it. Then add the server, for example in Claude Code:

```bash
claude mcp add safe-login -- node /full/path/to/safe-login-mcp/src/server.js
```

On macOS, also allow the app that runs the server under **System Settings > Privacy & Security > Accessibility**.

| Variable | Meaning |
| --- | --- |
| `SAFE_LOGIN_VAULT` | Vault to use (default `AI Logins`) |
| `SAFE_LOGIN_ACCOUNT` | 1Password account, if you have several |
| `SAFE_LOGIN_OP_PATH` | Full path to `op`, if it is not found |

## Limits

- **You must be at the computer, or connected to its screen, to approve.** Unattended access is deliberately not supported.
- No one-time codes, passkeys, cards or "Sign in with Google".
- An agent that can run page scripts can read a field after it is filled. See [SECURITY.md](SECURITY.md).

## Test status

| | Unit tests | Real browser typing | Full flow with 1Password |
| --- | --- | --- | --- |
| Windows | Yes | Chrome: password field, wrong field, wrong address, cross-site frame (made-up password) | **Not yet** |
| macOS | Yes (CI) | **Not yet** (CI only compiles the helper) | **Not yet** |

## License

MIT. See [NOTICE](NOTICE) for credits.
