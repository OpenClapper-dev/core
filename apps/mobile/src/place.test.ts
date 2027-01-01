import { test } from "node:test";
import assert from "node:assert/strict";
import { HOME, isOwn, keyAt, placeOf, rootAt } from "./place.ts";

test("a place and its root are each other's", () => {
  for (const p of [HOME, "p1"]) assert.equal(placeOf(rootAt(p)), p);
  assert.equal(placeOf({ project_id: null }), HOME);
});

test("what is kept of a home is one account's, of a project everybody's", () => {
  assert.notEqual(keyAt(HOME, "a"), keyAt(HOME, "b"));
  assert.equal(keyAt("p1", "a"), keyAt("p1", "b"));
});

test("a photo taken at home goes to nobody else's home", () => {
  assert.equal(isOwn({ home: true, user: "a" }, "b"), false);
  assert.equal(isOwn({ home: true, user: "a" }, null), false);
  assert.equal(isOwn({ home: true, user: "a" }, "a"), true);
  assert.equal(isOwn({ home: true, user: null }, "b"), true);
  assert.equal(isOwn({ user: "a" }, "b"), true);
});
