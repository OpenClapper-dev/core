import test from "node:test";
import assert from "node:assert/strict";
import { clock, entryOf, inWords } from "./route.ts";

test("the pages before one is signed in, by their address; any other is the desktop's", () => {
  assert.deepEqual(entryOf("#/register"), { page: "register" });
  assert.deepEqual(entryOf("#/forgot"), { page: "forgot" });
  assert.deepEqual(entryOf("#/confirm/a-B_9"), { page: "confirm", token: "a-B_9" });
  assert.deepEqual(entryOf("#/reset"), { page: "reset", token: "" });
  for (const h of ["", "#", "#/", "#/files/abc", "#/settings/account"]) assert.equal(entryOf(h), null, h);
});

test("a wait in words and on the clock", () => {
  assert.deepEqual([1, 60, 61, 5399, 5401, 86_400].map(inWords), ["in 1 minute", "in 1 minute", "in 2 minutes", "in 2 hours", "in 2 hours", "in 24 hours"]);
  assert.deepEqual([0, 9, 60].map(clock), ["0:00", "0:09", "1:00"]);
});
