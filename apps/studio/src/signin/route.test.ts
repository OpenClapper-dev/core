import test from "node:test";
import assert from "node:assert/strict";
import { clock, entryOf } from "./route.ts";

test("the pages before one is signed in, by their address; any other is the desktop's", () => {
  assert.deepEqual(entryOf("#/register"), { page: "register" });
  assert.deepEqual(entryOf("#/forgot"), { page: "forgot" });
  assert.deepEqual(entryOf("#/confirm/a-B_9"), { page: "confirm", token: "a-B_9" });
  assert.deepEqual(entryOf("#/reset"), { page: "reset", token: "" });
  assert.deepEqual(entryOf("#/open/a-B_9"), { page: "open", token: "a-B_9" });
  for (const h of ["", "#", "#/", "#/files/abc", "#/settings/account"]) assert.equal(entryOf(h), null, h);
});

test("a wait on the clock", () => {
  assert.deepEqual([0, 9, 60].map(clock), ["0:00", "0:09", "1:00"]);
});
