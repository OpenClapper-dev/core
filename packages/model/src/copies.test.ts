import assert from "node:assert/strict";
import { test } from "node:test";
import { copyName, DEVICE_COPY, siblingNames } from "./copies.ts";

test("a copy gets a name none of its siblings has", () => {
  assert.equal(copyName("Viewfinder", ["Viewfinder"]), "Viewfinder copy");
  assert.equal(copyName("Viewfinder", ["Viewfinder", "Viewfinder copy"]), "Viewfinder copy 2");
  assert.equal(copyName("Viewfinder", ["viewfinder COPY", "Viewfinder copy 2"]), "Viewfinder copy 3", "case does not tell them apart");
  assert.equal(copyName("Viewfinder", ["Viewfinder copy 2"]), "Viewfinder copy", "a gap is filled");
});
test("a copy of a copy is another copy of the first", () => {
  assert.equal(copyName("Quay copy", ["Quay", "Quay copy"]), "Quay copy 2");
  assert.equal(copyName("Quay copy 2", ["Quay copy", "Quay copy 2"]), "Quay copy 3");
  assert.equal(copyName("Quay copyright", []), "Quay copyright copy");
  assert.equal(copyName("Day 2", ["Day 2"]), "Day 2 copy", "a number of its own stays");
});
test("what a device saves beside a file has its own mark", () => {
  assert.equal(copyName("Quay night", ["Quay night"], DEVICE_COPY), "Quay night (from this device)");
  assert.equal(copyName("Quay night", ["Quay night", "Quay night (from this device)"], DEVICE_COPY), "Quay night (from this device) 2");
  assert.equal(copyName("Quay night (from this device)", ["Quay night (from this device)"], DEVICE_COPY), "Quay night (from this device) 2");
});
test("a long name is cut before the mark", () => {
  const long = "x".repeat(120), first = copyName(long, [long]), second = copyName(long, [long, first]);
  assert.deepEqual([first.length, second.length, first.endsWith("x copy"), second.endsWith("x copy 2")], [120, 120, true, true]);
  assert.equal(copyName("Rooftop", ["Rooft copy"], undefined, 10), "Roo copy 2");
});
test("siblings: the same place, and every file of the type; a file's internal ones among themselves", () => {
  const f = (name: string, type: string, container: string | null = null, more = {}) => ({ name, type, container, ...more });
  const files = [f("A", "shot"), f("B", "folder"), f("C", "shot", "x"), f("D", "sketch", "x"), f("E", "shot", null, { deleted_at: "2026-01-01" }), f("F", "sketch", null, { internal_of: "s" })];
  assert.deepEqual(siblingNames(files, { type: "shot", container: null }), ["A", "B", "C"]);
  assert.deepEqual(siblingNames(files, { type: "sketch", container: "x" }), ["C", "D"]);
  assert.deepEqual(siblingNames(files, { type: "sketch", internal_of: "s" }), ["F"]);
});
