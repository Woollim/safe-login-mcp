// Checks that the native helper starts, and refuses unknown or malformed requests.
import assert from "node:assert/strict";
import { helper } from "../src/helper.js";

const status = await helper({ action: "status" }, 60_000);
console.log(status.approval);
await assert.rejects(helper({ action: "nope" }, 60_000), /Unknown action/);
await assert.rejects(helper({ action: "type", text: "x", window: "0", origin: "https://example.com", requirePassword: true }, 60_000));
console.log("Helper OK");
