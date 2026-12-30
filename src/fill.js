import { parsePage, sameSite } from "./site.js";

// state.urls lists every page around the focused field, from the innermost frame to the tab.
// All of them must be on the same origin.
export function trustedPage(state) {
  const pages = (Array.isArray(state.urls) ? state.urls : []).map(parsePage);
  if (!pages.length || pages.includes(null)) throw new Error("The page address could not be verified, or it is not HTTPS.");
  const top = pages.at(-1);
  if (pages.some((page) => page.origin !== top.origin)) throw new Error("The field is inside a frame from another site. Refusing.");
  return top;
}

export class LoginFiller {
  #busy = false;
  constructor({ op, helper }) {
    Object.assign(this, { op, helper });
  }

  async find() {
    const page = trustedPage(await this.helper({ action: "inspect" }));
    const items = await this.op.logins();
    return {
      site: page.host,
      logins: items.filter((item) => item.urls.some((url) => sameSite(url, page))).map(({ id, title }) => ({ id, title })),
    };
  }

  async fill({ loginId, field }) {
    if (this.#busy) throw new Error("Another fill request is waiting for approval.");
    this.#busy = true;
    try {
      const state = await this.helper({ action: "inspect" });
      const page = trustedPage(state);
      if (field === "password" && !state.isPassword) throw new Error("The focused field is not a password field. Click the password field first.");
      if (!state.isEditable) throw new Error("No text field is focused. Click the field first.");

      const item = (await this.op.logins()).find((entry) => entry.id === loginId);
      if (!item || !item.urls.some((url) => sameSite(url, page))) throw new Error("That login is not saved for the site that is open.");

      await this.helper({
        action: "approve",
        message: `AI wants to fill the ${field} of "${clean(item.title)}" on ${page.host}`,
      }, 120_000);

      const secret = await this.op.read(item, field);
      if (!secret) throw new Error(`The saved login has no ${field}.`);
      if (/[\u0000-\u001f\u007f]/.test(secret)) throw new Error(`The saved ${field} contains control characters and can not be typed safely.`);

      // The helper checks the window, address and field again right before typing.
      await this.helper({
        action: "type",
        text: secret,
        window: state.window,
        origin: page.origin,
        requirePassword: field === "password",
      });
      return { filled: field, site: page.host };
    } finally {
      this.#busy = false;
    }
  }
}

function clean(text) {
  return text.replace(/[\p{C}"]/gu, " ").slice(0, 60);
}
