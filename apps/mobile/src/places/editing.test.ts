import { test } from "node:test";
import assert from "node:assert/strict";
import { editorOf, lockedWhy, makeListed } from "./editing.ts";

test("a lock says who edits, and only while it holds", () => {
  const now = Date.parse("2026-12-26T10:00:00Z"), until = "2026-12-26T10:00:30Z";
  assert.equal(lockedWhy(null, "me", now), null);
  assert.equal(lockedWhy({ by: "me", until: "2026-12-26T09:59:59Z" }, "me", now), null);
  assert.match(lockedWhy({ by: "me", until }, "me", now)!, /^You are editing/);
  assert.match(lockedWhy({ by: "other", until }, "me", now)!, /^Someone is editing/);
  assert.match(lockedWhy({ by: null, until }, null, now)!, /^Someone is editing/);
});

test("who edits is said in words, never by an id", () => {
  assert.equal(editorOf("me", "me"), "You are");
  assert.equal(editorOf("dfef9f75", "me"), "Someone is");
  assert.equal(editorOf(undefined, null), "Someone is");
});

test("a file that could not be listed is removed again, and the refusal is passed on", async () => {
  const did: string[] = [];
  const step = (name: string, fails = false) => async () => { did.push(name); if (fails) throw new Error(name); return name; };
  assert.equal(await makeListed({ make: step("make"), list: step("list"), remove: step("remove") }), "make");
  assert.deepEqual(did.splice(0), ["make", "list"]);
  await assert.rejects(makeListed({ make: step("make"), list: step("list", true), remove: step("remove", true) }), /list/);
  assert.deepEqual(did.splice(0), ["make", "list", "remove"]);
  await assert.rejects(makeListed({ make: step("make", true), list: step("list"), remove: step("remove") }), /make/);
  assert.deepEqual(did, ["make"]);
});
