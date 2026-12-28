import { test } from "node:test";
import assert from "node:assert/strict";
import { entriesIn, entryField, entryValue, entryValuesError, storedEntryValues } from "./entries.ts";
import { SHOT_ENTRIES } from "./shotlist.ts";
import "./types.ts";

test("entry values fit the fields the list's type declares", () => {
  assert.equal(entryValuesError(SHOT_ENTRIES, { minutes: 30, state: "skipped" }), null);
  assert.equal(entryValuesError(SHOT_ENTRIES, { minutes: null, state: "left" }, true), null);
  assert.match(entryValuesError(SHOT_ENTRIES, { minutes: 2.5 })!, /whole number from 0 to 720/);
  assert.match(entryValuesError(SHOT_ENTRIES, { state: "maybe" })!, /left, done, skipped/);
  assert.match(entryValuesError(SHOT_ENTRIES, { state: "skipped" }, true)!, /state of a block is one of: left, done$/);
  assert.match(entryValuesError(SHOT_ENTRIES, { done: true })!, /an entry of the list has no "done"/);
});

test("what an entry starts with is not stored", () => {
  assert.deepEqual(storedEntryValues(SHOT_ENTRIES, { state: "left", minutes: 0 }), { state: null, minutes: 0 });
  assert.deepEqual(storedEntryValues(SHOT_ENTRIES, { state: "done", minutes: null }), { state: "done", minutes: null });
  const f = entryField("entry:shotlist:state")!.field;
  assert.equal(entryValue(f, {}), "left");
  assert.equal(entryValue(f, { state: "done" }), "done");
  assert.equal(entryField("entry:shot:state"), null);
});

test("the lists a file is an entry of, without binned ones", () => {
  const of = entriesIn([
    { id: "l1", type: "shotlist", refs: [{ kind: "item", to: "a", data: { state: "done" } }, { kind: "target", to: "b" }] },
    { id: "l2", type: "shotlist", refs: [{ kind: "item", to: "a", data: null }] },
    { id: "l3", type: "shotlist", deleted_at: "2026-12-22", refs: [{ kind: "item", to: "a" }] },
    { id: "s", type: "shot", refs: [{ kind: "content", to: "a" }] },
  ]);
  assert.deepEqual(of("a"), [{ list: "l1", type: "shotlist", data: { state: "done" } }, { list: "l2", type: "shotlist", data: {} }]);
  assert.deepEqual(of("b"), []);
});
