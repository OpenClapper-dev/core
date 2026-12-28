import assert from "node:assert/strict";
import test from "node:test";
import { editorMessage } from "./editorMessage.ts";

test("the editor says that it is closed, or names a file to open", () => {
  const id = "0b8f7c1e-1111-4222-8333-444455556666";
  assert.deepEqual(editorMessage("closed"), { closed: true });
  assert.deepEqual(editorMessage(JSON.stringify({ open: id })), { open: id });
});

test("asked to go back it closed something of its own, or has nothing open", () => {
  assert.deepEqual([editorMessage("stepped"), editorMessage("back")], [{ back: "stepped" }, { back: "out" }]);
});

test("anything else is left alone", () => {
  for (const x of ["", "open", "null", "{}", '{"open":5}', '{"open":"../x"}']) assert.equal(editorMessage(x), null);
});
