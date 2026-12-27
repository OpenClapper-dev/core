import { test } from "node:test";
import assert from "node:assert/strict";
import { History } from "./history.ts";

/** A document that is a number, with a clock set by hand. */
function doc() {
  let t = 0, v = 0;
  const h = new History<number>(3, 600, () => t);
  return { h, wait: (ms: number) => { t += ms; }, set: (n: number) => { h.record(v); v = n; }, undo: () => { v = h.undo(v) ?? v; return v; }, redo: () => { v = h.redo(v) ?? v; return v; }, cancel: () => { v = h.cancel() ?? v; return v; }, now: () => v };
}

test("changes in quick succession are one step, later ones another", () => {
  const d = doc();
  d.set(1); d.wait(100); d.set(2); d.wait(700); d.set(3);
  assert.equal(d.undo(), 2);
  assert.equal(d.undo(), 0);
  assert.equal(d.h.canUndo, false);
  assert.equal(d.redo(), 2);
  assert.equal(d.redo(), 3);
});

test("a drag is one step however long it rests, and never part of the one before", () => {
  const d = doc();
  d.set(1);
  d.h.begin(); d.set(2); d.wait(5000); d.set(3); d.h.end();
  d.set(4);
  assert.equal(d.undo(), 3);
  assert.equal(d.undo(), 1);
  assert.equal(d.undo(), 0);
});

test("a drag taken back leaves the document and what could be redone", () => {
  const d = doc();
  d.set(1); d.undo();
  d.h.begin(); d.set(2); d.set(3);
  assert.equal(d.cancel(), 0);
  assert.equal(d.redo(), 1);
  // One that changed nothing takes nothing back.
  d.h.begin();
  assert.equal(d.h.cancel(), undefined);
  assert.equal(d.now(), 1);
});

test("a new change ends what could be redone; only the last steps are kept; clear forgets all", () => {
  const d = doc();
  for (const n of [1, 2, 3, 4, 5]) { d.set(n); d.wait(1000); }
  assert.deepEqual([d.undo(), d.undo(), d.undo(), d.undo()], [4, 3, 2, 2]);
  d.set(9);
  assert.equal(d.h.canRedo, false);
  d.h.clear();
  assert.equal(d.h.canUndo, false);
});
