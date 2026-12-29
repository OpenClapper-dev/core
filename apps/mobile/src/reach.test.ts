import { test } from "node:test";
import assert from "node:assert/strict";
import { askNow, isPing, isWebPage, QUIET_MS, RELEASE_MS } from "./reach.ts";

const api = "https://oc.example";
const json = { type: "application/json", url: `${api}/api/ping` };

test("only the server's own answer counts as reached", () => {
  assert.equal(isPing({ ...json, ok: true, body: { ok: true, version: "1" } }, api), true);
  assert.equal(isPing({ ...json, ok: false, body: { ok: true } }, api), false);
  assert.equal(isPing({ ...json, ok: true, body: null }, api), false);
  assert.equal(isPing({ type: "text/html; charset=utf-8", url: `${api}/api/ping`, ok: true, body: { ok: true } }, api), false);
});

test("a Wi-Fi login page is not the server, however it comes", () => {
  assert.equal(isWebPage({ type: "text/html" }, api), true);
  assert.equal(isWebPage({ type: "application/json", redirected: true }, api), true);
  assert.equal(isWebPage({ type: "application/json", url: "http://login.hotel/" }, api), true);
  assert.equal(isWebPage(json, api), false);
  // React Native leaves the address out at times.
  assert.equal(isWebPage({ type: "application/json", url: "" }, api), false);
});

test("the server is asked while it is away, and after a silence", () => {
  assert.equal(askNow(false, 1000, 1000, 1001), true);
  assert.equal(askNow(true, 1000, 1000, 1000 + QUIET_MS - 1), false);
  assert.equal(askNow(true, 1000, 1000, 1000 + QUIET_MS), true);
});

test("a server that keeps answering is asked all the same, for its release", () => {
  const now = 1_000_000;
  assert.equal(askNow(true, now - 1, now - RELEASE_MS + 1, now), false);
  assert.equal(askNow(true, now - 1, now - RELEASE_MS, now), true);
});
