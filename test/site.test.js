import assert from "node:assert/strict";
import test from "node:test";
import { parsePage, sameSite } from "../src/site.js";

const page = (url) => parsePage(url);

test("matches the exact host, with or without www", () => {
  assert.equal(sameSite("https://example.com/login", page("https://example.com/other")), true);
  assert.equal(sameSite("example.com", page("https://www.example.com/")), true);
});

test("rejects look-alike hosts, other subdomains and ports", () => {
  for (const url of ["https://example.com.evil.test/", "https://evilexample.com/", "https://a.example.com/", "https://example.com:8443/"]) {
    assert.equal(sameSite("https://example.com", page(url)), false, url);
  }
});

test("rejects plain HTTP, odd schemes and embedded credentials", () => {
  for (const url of ["http://example.com/", "file:///c:/x.html", "javascript:1", "https://example.com@evil.test/", "about:blank", "", undefined]) {
    assert.equal(parsePage(url), null, String(url));
  }
  assert.ok(parsePage("http://localhost:3000/"));
});

test("empty or broken saved addresses never match", () => {
  for (const saved of ["", " ", "*", "https://", null, undefined]) assert.equal(sameSite(saved, page("https://example.com/")), false);
});
