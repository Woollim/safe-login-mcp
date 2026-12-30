import assert from "node:assert/strict";
import test from "node:test";
import { LoginFiller } from "../src/fill.js";

const SECRET = "made-up-secret";
function setup(overrides = {}, options = {}) {
  const calls = [];
  const state = { ok: true, window: "1", urls: ["https://example.com/login"], isPassword: true, isEditable: true, ...overrides };
  const helper = async (request) => {
    calls.push(request.action);
    if (request.action === "approve" && options.deny) throw new Error("The user did not approve.");
    if (request.action === "type") calls.typed = request;
    return state;
  };
  const op = {
    logins: async () => [{ id: "a", title: "Example", urls: ["https://example.com"] }, { id: "b", title: "Other", urls: ["https://other.test"] }, { id: "c", title: "No site", urls: [] }],
    read: async () => { calls.push("read"); return options.secret ?? SECRET; },
  };
  return { calls, filler: new LoginFiller({ op, helper }) };
}

test("approves before reading the secret and never returns it", async () => {
  const { calls, filler } = setup();
  const result = await filler.fill({ loginId: "a", field: "password" });
  assert.deepEqual([...calls], ["inspect", "approve", "read", "type"]);
  assert.equal(calls.typed.text, SECRET);
  assert.equal(calls.typed.requirePassword, true);
  assert.equal(JSON.stringify(result).includes(SECRET), false);
});

test("denied approval never reads the secret", async () => {
  const { calls, filler } = setup({}, { deny: true });
  await assert.rejects(filler.fill({ loginId: "a", field: "password" }), /not approve/);
  assert.equal(calls.includes("read"), false);
});

test("refuses unsafe pages and fields before asking", async () => {
  const cases = [
    [{ isPassword: false }, "a"], [{ isEditable: false }, "a"], [{}, "b"], [{}, "c"], [{}, "missing"],
    [{ urls: ["https://evil.test/", "https://example.com/"] }, "a"], [{ urls: ["https://example.com/", "https://evil.test/"] }, "a"],
    [{ urls: ["https://example.com/", "https://evil.test/", "https://example.com/"] }, "a"], [{ urls: [] }, "a"], [{ urls: undefined }, "a"],
    [{ urls: ["https://example.com.evil.test/"] }, "a"],
    [{ urls: ["http://example.com/"] }, "a"],
  ];
  for (const [state, loginId] of cases) {
    const { calls, filler } = setup(state);
    await assert.rejects(filler.fill({ loginId, field: "password" }));
    assert.deepEqual([...calls], ["inspect"]);
  }
});

test("control characters such as Enter are never typed", async () => {
  const { calls, filler } = setup({}, { secret: "abc\n" });
  await assert.rejects(filler.fill({ loginId: "a", field: "password" }), /control characters/);
  assert.equal(calls.includes("type"), false);
});

test("only one request can wait for approval", async () => {
  const { filler } = setup();
  const first = filler.fill({ loginId: "a", field: "password" });
  await assert.rejects(filler.fill({ loginId: "a", field: "password" }), /waiting/);
  await first;
});

test("find lists only logins for the open page", async () => {
  const { filler } = setup();
  assert.deepEqual(await filler.find(), { site: "example.com", logins: [{ id: "a", title: "Example" }] });
});
