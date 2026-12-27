import assert from "node:assert/strict";
import test from "node:test";
import { ownsKey } from "./ownKeys.ts";

const on = (tagName: string, type?: string) => { const el = { tagName, type, closest: () => (/^(INPUT|TEXTAREA|SELECT)$/.test(tagName) ? el : null) }; return el as unknown as EventTarget; };

test("a field that is typed in has every key, a checkbox and a slider only the ones they use", () => {
  for (const key of ["a", "Delete", "ArrowUp", "z", " "]) { assert.ok(ownsKey(on("INPUT", "text"), key)); assert.ok(ownsKey(on("INPUT", "number"), key)); assert.ok(ownsKey(on("TEXTAREA"), key)); assert.ok(ownsKey(on("SELECT"), key)); }
  assert.ok(ownsKey(on("INPUT", "checkbox"), " "));
  assert.ok(!ownsKey(on("INPUT", "checkbox"), "Delete"));
  assert.ok(ownsKey(on("INPUT", "range"), "ArrowLeft"));
  assert.ok(!ownsKey(on("INPUT", "range"), "z"));
  assert.ok(!ownsKey(on("BUTTON"), "z"));
  assert.ok(!ownsKey(null, "z"));
});
