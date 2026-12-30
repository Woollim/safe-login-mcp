# Security

## Protects against

- The server returning a password to the AI model, in results or error messages
- Look-alike sites and wrong addresses claimed by the agent
- Typing a password into a visible text field or a frame from another site
- Other programs reading the password from the clipboard
- Fills without a person: approval uses Windows Hello or macOS device authentication, and service-account, Connect and session tokens are removed from the CLI environment

## Does not protect against

- **An agent that reads the page after filling.** Browser tools that run JavaScript can read a filled field. Do not allow page scripts on login pages.
- **An agent or program with full access to your user account.** It could change this server's files, or ask the 1Password CLI itself. 1Password's own prompt is then the remaining barrier: never approve a 1Password prompt you did not expect.
- A compromised browser, extension, operating system, or website
- Approving a request without reading it. The prompt names the site, login and field.

Secrets exist briefly in the memory of the local processes and can not be reliably erased there.

## Reporting

Open an issue that asks for a private contact, without the details of the problem. Never include real passwords.
